import type { BlockEntity } from '@logseq/libs/dist/LSPlugin'
import dayjs from 'dayjs'
import { afterEach, expect, test, vi } from 'vitest'

import { moveNoteGroupBlocks } from '../noteGroupMove'
import { serializeSessions, type PlannedSession } from '../taskSessions'

const move = { from: '2026-12-03', to: '2026-12-04', noteId: 'page', memberTaskIds: ['all-day', 'timed'] }
const settings = { isInitialized: true }
const sameGraph = () => true

function session(id: string, start: string, duration: number): PlannedSession {
  const date = dayjs(start)
  return { id, start: date, end: date.add(duration, 'minute') }
}

function setup(sessions: PlannedSession[], failAfterWriting?: string) {
  const contents = new Map([
    ['all-day', 'TODO All-day task\nSCHEDULED: <2026-12-03 Thu>\nDEADLINE: <2026-12-08 Tue>\nnotes:: keep'],
    [
      'timed',
      `DOING Timed task\nSCHEDULED: <2026-12-03 Thu 10:00>\n:AGENDA:\nsessions: ${serializeSessions(sessions)}\n:END:`,
    ],
  ])
  const getBlock = async (id: string) => {
    const content = contents.get(id)
    if (!content) return null
    const scheduled = /^SCHEDULED: <(\d{4}-\d{2}-\d{2})/m.exec(content)?.[1]
    const deadline = /^DEADLINE: <(\d{4}-\d{2}-\d{2})/m.exec(content)?.[1]
    return {
      id: id === 'all-day' ? 2 : 3,
      uuid: id,
      left: { id: id === 'all-day' ? 1 : 2 },
      parent: { id: 1 },
      unordered: true,
      content,
      scheduled: scheduled ? Number(scheduled.replaceAll('-', '')) : undefined,
      deadline: deadline ? Number(deadline.replaceAll('-', '')) : undefined,
      marker: content.split(' ')[0],
      format: 'markdown',
      page: { id: 1 },
    } satisfies BlockEntity
  }
  const updateBlock = vi.fn(async (id: string, content: string) => {
    contents.set(id, content)
    if (failAfterWriting === id) {
      failAfterWriting = undefined
      throw new Error('Logseq write was interrupted')
    }
  })
  vi.stubGlobal('logseq', {
    App: { getCurrentGraphFavorites: async () => [] },
    Editor: { getBlock, updateBlock, getPage: async () => ({ uuid: 'page', originalName: 'Work note' }) },
  })
  return { contents, updateBlock }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('moves the group while preserving timed durations, other days, deadlines and notes', async () => {
  const source = session('move', '2026-12-03T10:00', 60)
  const later = session('keep', '2026-12-06T14:00', 30)
  const { contents, updateBlock } = setup([source, later])

  const [wholeDay, timed] = await moveNoteGroupBlocks(move, settings, sameGraph)

  expect(wholeDay.start?.format('YYYY-MM-DD')).toBe('2026-12-04')
  expect(wholeDay.deadline?.value.format('YYYY-MM-DD')).toBe('2026-12-08')
  expect(contents.get('all-day')).toContain('notes:: keep')
  expect(timed.sessions).toEqual([
    { ...source, start: source.start.add(1, 'day'), end: source.end.add(1, 'day') },
    later,
  ])
  expect(timed.status).toBe('todo')
  expect(updateBlock).toHaveBeenCalledTimes(2)
})

test('rejects a conflicting destination session before moving any task', async () => {
  const { contents, updateBlock } = setup([
    session('move', '2026-12-03T10:00', 60),
    session('overlap', '2026-12-04T10:30', 20),
  ])
  const before = new Map(contents)
  await expect(moveNoteGroupBlocks(move, settings, sameGraph)).rejects.toThrow('cannot overlap')
  expect(contents).toEqual(before)
  expect(updateBlock).not.toHaveBeenCalled()
})

test('restores all writes when a drop is interrupted after a member was saved', async () => {
  const { contents, updateBlock } = setup([session('move', '2026-12-03T10:00', 60)], 'timed')
  const before = new Map(contents)
  await expect(moveNoteGroupBlocks(move, settings, sameGraph)).rejects.toThrow('Logseq write was interrupted')
  expect(contents).toEqual(before)
  expect(updateBlock).toHaveBeenCalledTimes(4)
})
