import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider } from 'jotai'
import React from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { agendaEntitiesAtom } from '@/Agenda3/models/entities/entities'
import { reviewDayAtom } from '@/Agenda3/models/entities/needsReview'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaEntity } from '@/types/entity'

import NeedsReview from './NeedsReview'
import EditDialogHost from './modals/EditDialogHost'

const { updateEntity } = vi.hoisted(() => ({ updateEntity: vi.fn() }))
vi.mock('@/Agenda3/hooks/useAgendaEntities', () => ({ default: () => ({ updateEntity }) }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (value: string) => value }) }))
vi.mock('./modals/TaskModal', () => ({ default: ({ onCancel }) => <button onClick={onCancel}>Cancel editor</button> }))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const task = (id: string, props: Partial<AgendaEntity> = {}) =>
  ({
    id,
    title: id,
    showTitle: id,
    status: 'todo',
    allDay: true,
    project: { id: 'work', originalName: 'Work' },
    ...props,
    rawBlock: { scheduled: props.start && Number(props.start.format('YYYYMMDD')), ...props.rawBlock },
  } as AgendaEntity)

test('shows only overdue tasks once, routes recurring edits to Logseq, and retains failed saves', async () => {
  const tasks = [
    task('Old task', { start: dayjs('2025-01-01'), deadline: { value: dayjs('2025-01-02'), allDay: true } }),
    task('Unscheduled task'),
    task('Deadline task', { deadline: { value: dayjs('2026-11-01'), allDay: true } }),
    task('Recurring task', {
      start: dayjs('2026-10-01'),
      rawBlock: {
        repeated: true,
        content: 'TODO Recurring task\nSCHEDULED: <2026-10-01 Thu +1d>',
      } as AgendaEntity['rawBlock'],
    }),
    task('Done task', { status: 'done' }),
    task('Canceled task', { status: 'canceled', start: dayjs('2025-01-01') }),
  ]
  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [reviewDayAtom, '2026-11-23'],
        [settingsAtom, { isInitialized: true, selectedFilters: ['work'] }],
      ]}
    >
      <NeedsReview />
      <EditDialogHost />
    </Provider>,
  )
  expect(screen.getByRole('region', { name: 'Needs review' })).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Rescheduling (3)', selected: true })).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Overload (0)' })).toBeVisible()
  expect(screen.queryByText('Unscheduled task')).toBeNull()
  expect(screen.queryByText(/Unscheduled \(/)).toBeNull()
  expect(screen.getAllByText('Old task')).toHaveLength(1)
  expect(screen.queryByText('Done task')).toBeNull()
  expect(screen.queryByText('Canceled task')).toBeNull()
  expect(screen.getByText('Active Agenda filters apply')).toBeVisible()
  const recurring = screen.getByText('Recurring task').closest('article')!
  const ordinary = screen.getByText('Old task').closest('article')!
  expect(within(ordinary).getByLabelText('Status: TODO')).toBeVisible()
  expect(within(ordinary).queryByRole('button', { name: 'Mark done' })).toBeNull()
  expect(within(recurring).queryByRole('button', { name: 'Reschedule' })).toBeNull()
  expect(within(recurring).getByRole('button', { name: 'Open in Logseq' })).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: 'Schedule' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel editor' }))
  expect(updateEntity).not.toHaveBeenCalled()
  let rejectSave: (reason: Error) => void = () => {}
  updateEntity.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectSave = reject
      }),
  )
  const completeOccurrence = within(recurring).getByRole('button', { name: 'Complete occurrence' })
  fireEvent.click(completeOccurrence)
  expect(updateEntity).toHaveBeenLastCalledWith({
    type: 'task-status',
    id: 'Recurring task',
    data: 'DONE',
    completionSource: completeOccurrence,
    nativeOccurrence: {
      start: dayjs('2026-10-01'),
      expectedContent: 'TODO Recurring task\nSCHEDULED: <2026-10-01 Thu +1d>',
    },
  })
  await act(async () => rejectSave(new Error('offline')))
  await waitFor(() => expect(screen.getByText('offline')).toBeVisible())
  expect(screen.getByText('Recurring task')).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Rescheduling (3)', selected: true })).toBeVisible()

  fireEvent.click(screen.getByRole('tab', { name: 'Estimation (3)' }))
  const estimation = within(screen.getByRole('tabpanel', { name: 'Estimation (3)' }))
  expect(estimation.getByText('Deadline task')).toBeVisible()
  expect(estimation.queryByText('Unscheduled task')).toBeNull()
})

test('each review category shows its own tasks and reasons when a task qualifies for both', () => {
  const past = dayjs('2026-11-21')
  const future = dayjs('2026-11-25')
  const tasks = [
    task('Overdue only', { start: past, priority: 'high' }),
    task('Both categories', { start: past }),
    task('Within limit', { start: future, priority: 'high' }),
    task('Overload only', { start: future }),
    task('Canceled on a full day', { start: future, status: 'canceled', priority: 'blocker' }),
  ]
  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [reviewDayAtom, '2026-11-23'],
        [settingsAtom, { isInitialized: true, general: { dailyTaskLimitEnabled: true, dailyTaskLimit: 1 } }],
      ]}
    >
      <NeedsReview />
      <EditDialogHost />
    </Provider>,
  )

  expect(screen.getByRole('tab', { name: 'Rescheduling (2)', selected: true })).toBeVisible()
  const rescheduling = within(screen.getByRole('tabpanel', { name: 'Rescheduling (2)' }))
  expect(rescheduling.getByText('Overdue only')).toBeVisible()
  expect(rescheduling.getByText('Both categories')).toBeVisible()
  expect(rescheduling.queryByText('Daily task limit exceeded')).toBeNull()
  expect(rescheduling.queryByText('Overload only')).toBeNull()

  fireEvent.click(screen.getByRole('tab', { name: 'Overload (2)' }))
  const overload = within(screen.getByRole('tabpanel', { name: 'Overload (2)' }))
  expect(overload.getByText('Both categories')).toBeVisible()
  expect(overload.getByText('Overload only')).toBeVisible()
  expect(overload.getAllByText('Daily task limit exceeded')).toHaveLength(2)
  expect(overload.queryByText('Scheduled period ended')).toBeNull()
  expect(overload.queryByText('Overdue only')).toBeNull()
})
