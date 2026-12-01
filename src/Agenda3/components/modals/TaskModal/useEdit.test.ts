import { act, renderHook, waitFor } from '@testing-library/react'
import dayjs from 'dayjs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { ScheduleValidationError } from '@/Agenda3/helpers/workingHours'
import type { AgendaEntity } from '@/types/entity'

import useEdit from './useEdit'

const { updateEntity } = vi.hoisted(() => ({ updateEntity: vi.fn() }))
vi.mock('@/Agenda3/hooks/useAgendaEntities', () => ({ default: () => ({ updateEntity }) }))

const initial = {
  id: 'task',
  title: 'Task',
  status: 'todo',
  allDay: true,
  project: { id: 'page', originalName: 'Work' },
  rawBlock: {},
} as AgendaEntity
const firstStart = dayjs('2026-11-24T13:00')
const first = { id: 'one', start: firstStart, end: firstStart.add(1, 'hour') }

beforeEach(() => {
  updateEntity.mockReset().mockImplementation(async ({ data }) => data)
})
afterEach(() => {
  vi.useRealTimers()
})

test('does not save on open and coalesces rapid typing before autosaving', async () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => useEdit(initial))

  await act(() => vi.advanceTimersByTimeAsync(500))
  expect(updateEntity).not.toHaveBeenCalled()
  act(() => {
    result.current.updateFormData({ title: 'D' })
    result.current.updateFormData({ title: 'Draft' })
  })
  await act(() => vi.advanceTimersByTimeAsync(399))
  expect(updateEntity).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(updateEntity).toHaveBeenCalledTimes(1)
  expect(updateEntity.mock.lastCall?.[0].data.title).toBe('Draft')
})

test('flushes valid edits before close and saves independent fields alongside an invalid draft', async () => {
  const { result } = renderHook(() => useEdit(initial))
  act(() => {
    result.current.updateFormData({ title: '' })
    result.current.updateFormData({ priority: 'highest', size: 'XL' })
    result.current.updateFormData({ estimatedTime: '2h' })
  })
  await act(async () => expect(await result.current.autosave.flush()).toBe(true))
  expect(result.current.autosave.errors).toContain('Title cannot be empty')
  expect(result.current.getSaved()).toMatchObject({
    title: 'Task',
    priority: 'highest',
    size: 'XL',
    estimatedTime: 120,
  })
  expect(updateEntity.mock.calls.every(([{ data }]) => data.start === undefined)).toBe(true)
  act(() => result.current.updateFormData({ priority: undefined, size: undefined, estimatedTime: '' }))
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(result.current.getSaved()).toMatchObject({ priority: undefined, size: undefined, estimatedTime: undefined })
})

test('retains failed edits for retry and uses the returned baseline for the next field', async () => {
  const task = { ...initial, start: first.start, allDay: false, sessions: [first], estimatedTime: 90 }
  const { result } = renderHook(() => useEdit(task))
  updateEntity.mockRejectedValueOnce(new Error('offline'))
  act(() => result.current.updateFormData({ sessions: [] }))
  await act(async () => expect(await result.current.autosave.flush()).toBe(false))
  expect(result.current.autosave.errors).toContain('offline')
  expect(result.current.formData.sessions).toEqual([])
  expect(result.current.timeTotals.actualMinutes).toBe(0)
  expect(result.current.getSaved()).toBe(task)

  act(() => result.current.autosave.retry())
  await act(async () => expect(await result.current.autosave.flush()).toBe(true))
  expect(result.current.getSaved()).toMatchObject({ sessions: [], estimatedTime: 90 })
  expect(task.sessions).toEqual([first])
})

test('a change back to the original value waits for an in-flight write and then saves the reversal', async () => {
  const task = { ...initial, priority: 'low' as const }
  let finish!: () => void
  updateEntity.mockImplementationOnce(
    ({ data }) =>
      new Promise((resolve) => {
        finish = () => resolve(data)
      }),
  )
  const { result } = renderHook(() => useEdit(task))
  act(() => result.current.updateFormData({ priority: 'high' }))
  await waitFor(() => expect(updateEntity).toHaveBeenCalledTimes(1))
  act(() => result.current.updateFormData({ priority: 'low' }))
  expect(updateEntity).toHaveBeenCalledTimes(1)
  await act(async () => {
    finish()
    await result.current.autosave.flush()
  })
  expect(updateEntity.mock.lastCall?.[0].originalTask.priority).toBe('high')
  expect(result.current.getSaved()?.priority).toBe('low')
})

test('estimate edits keep legacy boxes the same length and manual logs add to Actual', async () => {
  const task = { ...initial, allDay: false, start: first.start, estimatedTime: 60 }
  const { result } = renderHook(() => useEdit(task))
  act(() =>
    result.current.updateFormData({
      estimatedTime: '2h',
      timeLogs: [{ start: task.start, end: task.start.add(15, 'minute'), amount: 15 }],
    }),
  )
  expect(result.current.timeTotals).toEqual({ sessionMinutes: 60, manualLogMinutes: 15, actualMinutes: 75 })
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(result.current.getSaved()).toMatchObject({ estimatedTime: 120 })
})

test('overlapping sessions and working hours violations do not block unrelated changes', async () => {
  const task = { ...initial, start: first.start, allDay: false, sessions: [first] }
  const { result } = renderHook(() => useEdit(task))
  act(() => result.current.updateFormData({ sessions: [first, { ...first, id: 'two' }], size: 'M' }))
  await act(async () => expect(await result.current.autosave.flush()).toBe(true))
  expect(result.current.autosave.errors[0]).toMatch(/overlap/)
  expect(result.current.getSaved()).toMatchObject({ sessions: [first], size: 'M' })

  updateEntity.mockRejectedValueOnce(new ScheduleValidationError('Session falls outside working hours.'))
  act(() =>
    result.current.updateFormData({
      sessions: [{ ...first, start: first.start.add(1, 'hour'), end: first.end.add(1, 'hour') }],
    }),
  )
  await act(async () => expect(await result.current.autosave.flush()).toBe(true))
  expect(result.current.autosave.errors).toContain('Session falls outside working hours.')
  expect(result.current.getSaved()).toMatchObject({ sessions: [first] })
})

test('clears a repeat rule without replacing its existing sessions', async () => {
  const recurrence = { frequency: 'day', interval: 1, end: { type: 'never' } } as const
  const task = { ...initial, start: first.start, allDay: false, sessions: [first], recurrence }
  const { result } = renderHook(() => useEdit(task))
  act(() => result.current.updateFormData({ recurrence: undefined }))
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(updateEntity.mock.lastCall?.[0].data).toHaveProperty('recurrence', undefined)
  expect(updateEntity.mock.lastCall?.[0].data.sessions).toBe(task.sessions)
})

test('moves ranges by their span, rejects reversed ranges, and can clear the last date', async () => {
  const start = dayjs('2026-11-01')
  const task = { ...initial, start, end: start.add(2, 'day'), estimatedTime: 90 }
  const { result } = renderHook(() => useEdit(task))
  act(() => result.current.updateFormData({ startDateVal: dayjs('2026-11-24') }))
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(result.current.getSaved()?.end?.format('YYYY-MM-DD')).toBe('2026-11-26')
  act(() => result.current.updateFormData({ endDateVal: dayjs('2026-11-23') }))
  await act(async () => expect(await result.current.autosave.flush()).toBe(true))
  expect(result.current.autosave.errors).toContain('End date must not precede start date')
  act(() => result.current.updateFormData({ startDateVal: undefined, endDateVal: undefined }))
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(result.current.getSaved()).toMatchObject({ start: undefined, end: undefined, estimatedTime: 90 })
})

test('does not send a queued write after the graph changes', async () => {
  let active = true
  const { result } = renderHook(() => useEdit(initial, undefined, () => active))
  act(() => result.current.updateFormData({ title: 'New title' }))
  active = false
  await act(async () => {
    await result.current.autosave.flush()
  })
  expect(updateEntity).not.toHaveBeenCalled()
})
