import { act, renderHook } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider, useAtomValue, useSetAtom } from 'jotai'
import React from 'react'
import { expect, test, vi } from 'vitest'

import type { AgendaEntity } from '@/types/entity'

import { settingsAtom } from '../settings'
import { invalidateEntitiesAtom, refreshEntitiesAtom } from './entities'
import { needsReviewAtom, reviewDayAtom, timeBoxDayAtom } from './needsReview'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('@/Agenda3/helpers/task', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/Agenda3/helpers/task')>()),
  getAgendaEntities: query,
}))
const task = {
  id: 'one',
  title: 'Task',
  status: 'todo',
  start: dayjs('2025-01-01'),
  project: { id: 'page', originalName: 'Work' },
} as AgendaEntity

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
  const unscheduled = { ...task, id: 'three', start: undefined }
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
    count: 3,
    overLimit: [{ task, dates: ['2025-01-01'] }],
    estimation: [task, other, unscheduled],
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
