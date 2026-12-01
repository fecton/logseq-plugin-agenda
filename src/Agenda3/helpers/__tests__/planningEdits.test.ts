import dayjs from 'dayjs'
import { afterEach, describe, expect, test, vi } from 'vitest'

import type { AgendaEntity } from '@/types/entity'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import { updateBlockAgendaDrawer, updateBlockDateInfo, updateBlockTaskStatus, updateTaskBlock } from '../block'

function mockBlock(content: string) {
  const block = {
    uuid: 'task',
    marker: 'DOING',
    content,
    scheduled: 20261001,
    page: { id: 1 },
    propertiesTextValues: {},
  }
  const update = vi.fn(async (_id, newContent) => {
    block.content = newContent
    block.marker = /^(?:[ \t]*(?:(?:#+|\*+)[ \t]+)?)([A-Z]+)\b/.exec(newContent)?.[1] ?? ''
  })
  const move = vi.fn()
  vi.stubGlobal('logseq', {
    Editor: {
      getBlock: vi.fn(async () => block),
      updateBlock: update,
      getPage: vi.fn(async () => ({ uuid: 'page' })),
      moveBlock: move,
    },
  })
  return { block, update, move }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('planning edits preserve task data', () => {
  test('patches only supplied drawer keys, preserving unknown values and bindings', () => {
    const content =
      'DOING Test\n:AGENDA:\nestimated: 45m\nbindObjectiveId: goal\ncustom: https://host:42/a\n:END:\nnotes:: stay'
    expect(updateBlockAgendaDrawer(content, { estimated: 60 })).toBe(content.replace('estimated: 45m', 'estimated: 1h'))
    expect(updateBlockAgendaDrawer(content, {})).toBe(content)
    expect(updateBlockAgendaDrawer(content, { estimated: undefined })).toBe(content.replace('estimated: 45m\n', ''))
  })

  test('date-only rescheduling preserves duration, deadline and multi-day span', async () => {
    const content =
      'DOING Test\nSCHEDULED: <2026-10-01 Thu>\nDEADLINE: <2026-10-08 Thu>\n:AGENDA:\nestimated: 45m\nend: 2026-10-03\nbindObjectiveId: goal\nsize: XL\npriority: high\ncustom: leave me\n:END:\nSome notes'
    const { block } = mockBlock(content)
    await updateBlockDateInfo({ uuid: 'task', start: dayjs('2026-11-23'), allDay: true })
    expect(block.content).toBe(
      content
        .replace('SCHEDULED: <2026-10-01 Thu>', 'SCHEDULED: <2026-11-23 Mon>')
        .replace('end: 2026-10-03', 'end: 2026-11-25'),
    )
  })

  test('task editor changes only requested fields on the latest block', async () => {
    const content =
      'DOING Updated outside Agenda\nSCHEDULED: <2026-10-01 Thu 09:00>\nDEADLINE: <2026-12-01 Tue +1m>\n:AGENDA:\nestimated: 45m\ncustom: keep:all\n:END:\n:LOGBOOK:\nCLOCK: [2026-10-01 Thu 09:00:00]--[2026-10-01 Thu 09:15:00] =>  00:15:00\n:END:\nnotes:: preserved'
    const { block, move } = mockBlock(content)
    const initial = {
      id: 'task',
      title: 'Old title',
      status: 'todo',
      start: dayjs('2026-10-01T09:00'),
      allDay: false,
      deadline: { value: dayjs('2026-12-01'), allDay: true },
      estimatedTime: 45,
      project: { id: 'page' },
    } as AgendaEntity
    await updateTaskBlock(
      { ...initial, start: dayjs('2026-11-23T09:00'), projectId: 'page' } as AgendaTaskWithStartOrDeadline,
      initial,
    )
    expect(block.content).toBe(
      content.replace('SCHEDULED: <2026-10-01 Thu 09:00>', 'SCHEDULED: <2026-11-23 Mon 09:00>'),
    )
    expect(move).not.toHaveBeenCalled()
  })

  test('Time Box scheduling preserves priority, size and native markers', async () => {
    const content =
      'DOING [#A] Task\nSCHEDULED: <2026-10-01 Thu 09:00>\n:AGENDA:\nestimated: 1h\nsize: XL\npriority: highest\n:END:'
    const { block } = mockBlock(content)
    await updateBlockDateInfo({ uuid: 'task', start: dayjs('2026-11-24T14:00'), allDay: false })
    expect(block.content).toBe(content.replace('2026-10-01 Thu 09:00', '2026-11-24 Tue 14:00'))
  })

  test('scheduling a backlog task preserves blank lines in its notes', async () => {
    const content = 'DOING Task\n\nParagraph one\n\nParagraph two'
    const { block } = mockBlock(content)
    const initial = { id: 'task', title: 'Task', status: 'todo', allDay: true, project: { id: 'page' } } as AgendaEntity
    await updateTaskBlock({ ...initial, start: dayjs('2026-11-24'), projectId: 'page' }, initial)
    expect(block.content).toBe(content + '\nSCHEDULED: <2026-11-24 Tue>')
    await updateTaskBlock(
      { ...initial, start: dayjs('2026-11-25'), projectId: 'page' },
      { ...initial, start: dayjs('2026-11-24') },
    )
    expect(block.content).toBe(content + '\nSCHEDULED: <2026-11-25 Wed>')
  })

  test('completing reads the latest block and a failed write rejects without changing it', async () => {
    const { block, update } = mockBlock('DOING Latest title\nnotes:: new')
    const task = { id: 'task', rawBlock: { content: 'TODO Stale title', marker: 'TODO' } } as AgendaEntity
    update.mockRejectedValueOnce(new Error('offline'))
    await expect(updateBlockTaskStatus(task, 'DONE')).rejects.toThrow('offline')
    expect(block.content).toBe('DOING Latest title\nnotes:: new')
    await updateBlockTaskStatus(task, 'DONE')
    expect(block.content).toBe('DONE Latest title\nnotes:: new')
  })

  test('changes only the current marker and rejects an unverified write', async () => {
    const content =
      '  ** DOING [#A] DOING review\r\nSCHEDULED: <2026-10-01 Thu>\r\nDEADLINE: <2026-10-08 Thu>\r\n:AGENDA:\r\nsize: XL\r\n:END:\r\n:LOGBOOK:\r\nCLOCK: [2026-10-01 Thu 09:00:00]\r\n:END:\r\nnotes:: stay'
    const { block, update } = mockBlock(content)
    const task = { id: 'task' } as AgendaEntity
    update.mockResolvedValueOnce(undefined)
    await expect(updateBlockTaskStatus(task, 'CANCELED')).rejects.toThrow('Could not verify')
    expect(block.content).toBe(content)
    await updateBlockTaskStatus(task, 'CANCELED')
    await updateBlockTaskStatus(task, 'WAITING')
    await updateBlockTaskStatus(task, 'WAITING')
    expect(update).toHaveBeenCalledTimes(3)
    expect(block.content).toBe(content.replace('** DOING', '** WAITING'))
  })

  test('sets, changes and clears size without rewriting dates, logs or unrelated metadata', async () => {
    const content =
      'DOING Task\nSCHEDULED: <2026-10-01 Thu>\nDEADLINE: <2026-10-08 Thu +1m>\n:AGENDA:\nestimated: 45m\nend: 2026-10-03\nbindObjectiveId: goal\ncustom: https://host:42/a\n:END:\n:LOGBOOK:\nCLOCK: [2026-10-01 Thu 09:00:00]--[2026-10-01 Thu 09:15:00] =>  00:15:00\n:END:\n\nnotes:: stay'
    const { block } = mockBlock(content)
    const initial = {
      id: 'task',
      title: 'Task',
      status: 'todo',
      start: dayjs('2026-10-01'),
      end: dayjs('2026-10-03'),
      deadline: { value: dayjs('2026-10-08'), allDay: true },
      allDay: true,
      estimatedTime: 45,
      bindObjectiveId: 'goal',
      project: { id: 'page' },
    } as AgendaTaskWithStartOrDeadline
    const large = { ...initial, projectId: 'page', size: 'L' as const }
    await updateTaskBlock(large, initial)
    expect(block.content).toBe(
      content.replace('custom: https://host:42/a\n:END:', 'custom: https://host:42/a\nsize: L\n:END:'),
    )
    const small = { ...large, size: 'S' as const }
    await updateTaskBlock(small, large)
    expect(block.content).toContain('size: S')
    await updateTaskBlock({ ...small, size: undefined }, small)
    expect(block.content).toBe(content)
  })

  test('callers that omit size preserve it, including newer edits made outside Agenda', async () => {
    const content = 'DOING Task\nSCHEDULED: <2026-10-01 Thu>\n:AGENDA:\nsize: XXL\n:END:'
    const { block, update } = mockBlock(content)
    const initial = {
      id: 'task',
      title: 'Task',
      status: 'todo',
      start: dayjs('2026-10-01'),
      allDay: true,
      project: { id: 'page' },
      size: 'L',
    } as AgendaTaskWithStartOrDeadline
    await updateTaskBlock({ ...initial, projectId: 'page' }, initial)
    expect(block.content).toBe(content)
    const { size: _size, ...withoutSize } = initial
    await updateTaskBlock({ ...withoutSize, projectId: 'page' }, initial)
    expect(block.content).toBe(content)
    update.mockRejectedValueOnce(new Error('offline'))
    await expect(updateTaskBlock({ ...initial, size: 'S', projectId: 'page' }, initial)).rejects.toThrow('offline')
    expect(block.content).toBe(content)
  })
})
