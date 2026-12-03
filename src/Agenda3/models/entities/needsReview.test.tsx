import { act, renderHook } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider, useAtomValue, useSetAtom } from 'jotai'
import React from 'react'
import { expect, test, vi } from 'vitest'

import { transformBlockToAgendaEntity, type BlockFromQuery } from '@/Agenda3/helpers/task'
import type { AgendaEntity } from '@/types/entity'

import { settingsAtom } from '../settings'
import { agendaEntitiesAtom, invalidateEntitiesAtom, refreshEntitiesAtom } from './entities'
import { dailyTaskOverflowAtom, needsReviewAtom, reviewDayAtom, timeBoxDayAtom } from './needsReview'
import { overdueTasksAtom } from './tasks'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('@/Agenda3/helpers/task', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/Agenda3/helpers/task')>()),
  getAgendaEntities: query,
}))
const task: AgendaEntity = {
  id: 'one',
  title: 'Task',
  showTitle: 'Task',
  status: 'todo',
  allDay: true,
  start: dayjs('2025-01-01'),
  project: { id: 'page', originalName: 'Work', isJournal: false },
  rawBlock: { scheduled: 20250101 } as unknown as BlockFromQuery,
}

test('refresh uses active filters and discards obsolete query results', async () => {
  const initialSettings = { isInitialized: true, selectedFilters: ['work'] }
  const { result } = renderHook(
    () => ({
      planning: useAtomValue(needsReviewAtom),
      refresh: useSetAtom(refreshEntitiesAtom),
      setSettings: useSetAtom(settingsAtom),
      invalidate: useSetAtom(invalidateEntitiesAtom),
    }),
    { wrapper: ({ children }) => <Provider initialValues={[[settingsAtom, initialSettings]]}>{children}</Provider> },
  )
  let oldResult: (tasks: AgendaEntity[]) => void = () => {}
  query.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        oldResult = resolve
      }),
  )
  let oldRequest: Promise<void>
  act(() => {
    oldRequest = result.current.refresh()
  })
  expect(query).toHaveBeenLastCalledWith(initialSettings)
  act(() => result.current.setSettings({ isInitialized: true, selectedFilters: ['personal'] }))
  query.mockResolvedValueOnce([])
  await act(async () => {
    await result.current.refresh()
  })
  expect(query).toHaveBeenLastCalledWith({ isInitialized: true, selectedFilters: ['personal'] })
  await act(async () => {
    oldResult([task])
    await oldRequest
  })
  expect(result.current.planning.count).toBe(0)

  query.mockResolvedValueOnce([task])
  await act(async () => {
    await result.current.refresh()
  })
  expect(result.current.planning.count).toBe(1)
  query.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        oldResult = resolve
      }),
  )
  act(() => {
    oldRequest = result.current.refresh()
    result.current.invalidate()
  })
  await act(async () => {
    oldResult([])
    await oldRequest
  })
  expect(result.current.planning.count).toBe(1)
})

test('counts tasks across all review categories once and recalculates from filtered results', async () => {
  const other = { ...task, id: 'two', priority: 'high' as const }
  const unscheduled = { ...task, id: 'three', start: undefined, rawBlock: { ...task.rawBlock, scheduled: undefined } }
  const initialSettings = { isInitialized: true, general: { dailyTaskLimitEnabled: true, dailyTaskLimit: 1 } }
  const { result } = renderHook(
    () => ({
      review: useAtomValue(needsReviewAtom),
      refresh: useSetAtom(refreshEntitiesAtom),
      setSettings: useSetAtom(settingsAtom),
    }),
    {
      wrapper: ({ children }) => (
        <Provider
          initialValues={[
            [settingsAtom, initialSettings],
            [reviewDayAtom, '2025-01-02'],
          ]}
        >
          {children}
        </Provider>
      ),
    },
  )
  query.mockResolvedValueOnce([task, other, unscheduled])
  await act(() => result.current.refresh())
  expect(result.current.review).toMatchObject({
    count: 2,
    overLimit: [{ task, dates: ['2025-01-01'] }],
    estimation: [task, other],
  })
  expect(result.current.review.overdue.find((item) => item.task.id === task.id)?.reasons).toEqual(['schedule'])

  const filtered = { ...initialSettings, selectedFilters: ['personal'] }
  act(() => result.current.setSettings(filtered))
  query.mockResolvedValueOnce([task])
  await act(() => result.current.refresh())
  expect(query).toHaveBeenLastCalledWith(filtered)
  expect(result.current.review).toMatchObject({ count: 1, overLimit: [], estimation: [task] })
})

test('includes the last Time Box day for repeating tasks beyond the rolling window', async () => {
  const start = dayjs('2025-01-01T09:00')
  const series = {
    ...task,
    start,
    allDay: false,
    sessions: [{ id: 's1', start, end: start.add(1, 'hour') }],
    recurrence: { frequency: 'day', interval: 1, end: { type: 'never' } },
  } satisfies AgendaEntity
  const { result } = renderHook(
    () => ({
      review: useAtomValue(needsReviewAtom),
      refresh: useSetAtom(refreshEntitiesAtom),
      setTimeBoxDay: useSetAtom(timeBoxDayAtom),
    }),
    {
      wrapper: ({ children }) => (
        <Provider
          initialValues={[
            [settingsAtom, { isInitialized: true, general: { dailyTaskLimitEnabled: true, dailyTaskLimit: 1 } }],
            [reviewDayAtom, '2025-01-02'],
          ]}
        >
          {children}
        </Provider>
      ),
    },
  )
  query.mockResolvedValueOnce([series, { ...series, id: 'two', priority: 'high' }])
  await act(() => result.current.refresh())
  const boxDate = '2025-04-01'
  expect(result.current.review.overLimit[0]?.dates).not.toContain(boxDate)
  act(() => result.current.setTimeBoxDay(boxDate))
  expect(result.current.review.overLimit[0]?.dates).toContain(boxDate)
})

test('review uses explicit dates even when other views use the journal day', async () => {
  const settings = {
    isInitialized: true,
    general: { useJournalDayAsSchedule: true, dailyTaskLimitEnabled: true, dailyTaskLimit: 1 },
  }
  const page = { id: 1, uuid: 'journal', originalName: '2025-01-01', isJournal: true, journalDay: 20250101 }
  const load = (id: string, fields: Partial<BlockFromQuery> = {}) =>
    transformBlockToAgendaEntity(
      { uuid: id, marker: 'TODO', content: `TODO ${id}`, format: 'markdown', page, ...fields } as BlockFromQuery,
      settings,
      [],
    )
  const journal = await load('journal', { content: 'TODO Journal\n:AGENDA:\npriority: blocker\n:END:' })
  const deadline = await load('deadline', { deadline: 20250103, content: 'TODO Deadline\nDEADLINE: <2025-01-03 Fri>' })
  const scheduled = await load('scheduled', {
    scheduled: 20250101,
    content: 'TODO Scheduled\nSCHEDULED: <2025-01-01 Wed>',
  })
  const sessions = JSON.stringify([{ id: 's1', start: '2025-01-03T10:00:00', end: '2025-01-03T11:00:00' }])
  const sessionTask = await load('session', {
    content: `TODO Session\n:AGENDA:\nsessions: ${sessions}\npriority: high\n:END:`,
  })
  const workPage = { id: 2, uuid: 'work', originalName: 'Work', isJournal: false }
  const plain = await load('plain', { page: workPage })
  const { result } = renderHook(
    () => ({
      review: useAtomValue(needsReviewAtom),
      viewOverflow: useAtomValue(dailyTaskOverflowAtom),
      plannerOverdue: useAtomValue(overdueTasksAtom),
      setTasks: useSetAtom(agendaEntitiesAtom),
    }),
    {
      wrapper: ({ children }) => (
        <Provider
          initialValues={[
            [agendaEntitiesAtom, [journal, deadline, scheduled, sessionTask, plain]],
            [settingsAtom, settings],
            [reviewDayAtom, '2025-01-02'],
          ]}
        >
          {children}
        </Provider>
      ),
    },
  )

  expect(result.current.review.estimation.map(({ id }) => id)).toEqual(['deadline', 'scheduled', 'session'])
  expect(result.current.review.overdue.map(({ task: { id }, reasons }) => [id, reasons])).toEqual([
    ['scheduled', ['schedule']],
  ])
  expect(result.current.review.overLimit.map(({ task: { id }, dates }) => [id, dates])).toEqual([
    ['deadline', ['2025-01-03']],
  ])
  expect(result.current.review.overLimit[0].task.start).toBeUndefined()
  expect(result.current.review.count).toBe(3)
  expect(result.current.viewOverflow.get('scheduled')).toEqual(['2025-01-01'])
  expect(result.current.plannerOverdue.map(({ id }) => id)).toContain('journal')

  const dated = await load('plain', {
    page: workPage,
    scheduled: 20241231,
    content: 'TODO Plain\nSCHEDULED: <2024-12-31 Tue>',
  })
  act(() => result.current.setTasks([journal, deadline, scheduled, sessionTask, dated]))
  expect(result.current.review.count).toBe(4)
  expect(result.current.review.overdue[0].task.id).toBe('plain')
  act(() => result.current.setTasks([journal, deadline, scheduled, sessionTask, plain]))
  expect(result.current.review.count).toBe(3)
  expect(result.current.review.overdue.map(({ task }) => task.id)).toEqual(['scheduled'])
})
