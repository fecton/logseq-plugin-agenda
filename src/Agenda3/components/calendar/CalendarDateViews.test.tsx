import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider, useSetAtom } from 'jotai'
import { afterEach, expect, test, vi } from 'vitest'

import { DATE_VIEWS, getDateView } from '@/Agenda3/helpers/dateViews'
import { DEFAULT_WORKING_HOURS } from '@/Agenda3/helpers/workingHours'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { useDatedNoteGroupExpansion } from '@/Agenda3/hooks/useNoteGroupExpansion'
import { appAtom } from '@/Agenda3/models/app'
import { agendaEntitiesAtom } from '@/Agenda3/models/entities/entities'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaEntity } from '@/types/entity'
import { TASK_MARKERS } from '@/types/taskStatus'

import Backlog from '../Backlog'
import Filter from '../Filter'
import MainArea from '../MainArea'
import NeedsReview from '../NeedsReview'
import TaskStatusBadge from '../TaskStatusBadge'
import KanbanView from '../kanban/KanBan'
import taskCardStyles from '../kanban/taskCard/taskCard.module.less'
import EditDialogHost from '../modals/EditDialogHost'
import TimeBox from '../timebox/TimeBox'
import WorkingHoursModal from '../timebox/WorkingHoursModal'
import CalendarView from './Calendar'

vi.mock('@/Agenda3/components/ThemeProvider', () => ({ useTheme: () => ({ currentTheme: 'light' }) }))
vi.mock('@/Agenda3/hooks/useSessionScheduling', () => ({ default: () => vi.fn(), captureSessionLeave: vi.fn() }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      key.replace(/{{(\w+)}}/g, (_, name) => String(values[name])),
    i18n: { language: 'en' },
  }),
}))
const { modalOpened } = vi.hoisted(() => ({ modalOpened: vi.fn() }))
vi.mock('../modals/TaskModal', () => ({
  default: ({ open, info, children }: { open?: boolean; info: unknown; children?: React.ReactNode }) => {
    if (open) modalOpened(info)
    return children ? <span onClick={() => modalOpened(info)}>{children}</span> : null
  },
}))
vi.mock('./WeekNumber', () => ({ default: () => null }))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  modalOpened.mockClear()
})

const workNote = { id: 'work', originalName: 'Work note', isJournal: false }

function Calendar() {
  return <CalendarView noteGroups={useDatedNoteGroupExpansion('calendar')} />
}

function KanBan() {
  return <KanbanView noteGroups={useDatedNoteGroupExpansion('tasks')} />
}

function scheduledTask(id: string, start: dayjs.Dayjs, overrides: Partial<AgendaEntity> = {}): AgendaEntity {
  return {
    id,
    title: id,
    showTitle: id,
    status: 'todo',
    allDay: true,
    start,
    project: workNote,
    rawBlock: { uuid: id } as AgendaEntity['rawBlock'],
    ...overrides,
  }
}

test('the toolbar and individual controls share expansion state and reset to each view’s defaults', () => {
  const day = dayjs().startOf('day')
  const tasks = [
    scheduledTask('Work one', day),
    scheduledTask('Work two', day),
    ...['Home one', 'Home two'].map((title) =>
      scheduledTask(title, day, {
        project: { id: 'home', originalName: 'Home note', isJournal: false },
      }),
    ),
  ]
  function RefreshTasks() {
    const setTasks = useSetAtom(agendaEntitiesAtom)
    return (
      <>
        <button onClick={() => setTasks(tasks.slice(1))}>Remove group member</button>
        <button onClick={() => setTasks(tasks)}>Restore group member</button>
      </>
    )
  }
  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [
          appAtom,
          { view: 'calendar', anchorDate: day.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [
          settingsAtom,
          {
            isInitialized: true,
            viewOptions: { dateRange: 'day' },
            general: { dailyTaskLimit: 1, dailyTaskLimitEnabled: true },
          },
        ],
      ]}
    >
      <RefreshTasks />
      <MainArea />
    </Provider>,
  )

  const group = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} note`) })
  const clickToolbar = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  expect(group('Work')).toHaveAttribute('aria-expanded', 'false')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(group('Work'))
  fireEvent.click(group('Home'))
  expect(group('Work')).toHaveAttribute('aria-expanded', 'true')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')
  clickToolbar('Collapse all')
  expect(screen.queryByText('Work one')).toBeNull()
  expect(screen.queryByText('Home one')).toBeNull()
  fireEvent.click(group('Work'))
  clickToolbar('Expand all')
  expect(screen.getByText('Work one').closest('.fc-event')).toHaveClass('fc-event-draggable')
  expect(screen.getByText('Home one')).toBeVisible()
  clickToolbar('Remove group member')
  expect(screen.queryByRole('button', { name: /^Work note/ })).toBeNull()
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')
  clickToolbar('Restore group member')
  expect(group('Work')).toHaveAttribute('aria-expanded', 'false')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')

  fireEvent.click(screen.getByRole('radio', { name: 'Tasks' }))
  expect(group('Work')).toHaveAttribute('aria-expanded', 'true')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')
  group('Home').focus()
  expect(group('Home')).toHaveFocus()
  fireEvent.click(group('Home'))
  expect(group('Home')).toHaveAttribute('aria-expanded', 'false')
  expect(group('Home')).toHaveClass('task-over-daily-limit')
  expect(group('Work')).toHaveAttribute('aria-expanded', 'true')
  expect(screen.queryByRole('button', { name: /^Home one\b/ })).toBeNull()
  clickToolbar('Expand all')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')
  clickToolbar('Collapse all')
  expect(group('Work')).toHaveAttribute('aria-expanded', 'false')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'false')
  clickToolbar('Next')
  expect(screen.queryByRole('button', { name: /^(Expand|Collapse) all$/ })).toBeNull()
  clickToolbar('Previous')
  expect(group('Work')).toHaveAttribute('aria-expanded', 'true')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'true')

  fireEvent.click(screen.getByRole('radio', { name: 'Calendar' }))
  expect(group('Work')).toHaveAttribute('aria-expanded', 'false')
  expect(group('Home')).toHaveAttribute('aria-expanded', 'false')
})

test('Kanban month shares group state with overflow and includes overflow-only groups in the toolbar action', async () => {
  const day = dayjs('2026-11-25')
  const backlog = { id: 'later', originalName: 'Later note', isJournal: false }
  const tasks = [
    scheduledTask('Primary work', day, { priority: 'highest' }),
    scheduledTask('Secondary work', day, { priority: 'high' }),
    scheduledTask('Standalone', day, { project: { ...workNote, id: 'solo' } }),
    scheduledTask('Deferred one', day, { project: backlog, priority: 'low' }),
    scheduledTask('Deferred two', day, { project: backlog, priority: 'lowest' }),
  ]
  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [
          appAtom,
          { view: 'tasks', anchorDate: day.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [settingsAtom, { isInitialized: true, viewOptions: { dateRange: 'month' } }],
      ]}
    >
      <MainArea />
    </Provider>,
  )

  const compact = within(screen.getByRole('region', { name: day.format('YYYY-MM-DD') }))
  const workGroup = { name: 'Work note (2 tasks)' }
  const laterGroup = { name: 'Later note (2 tasks)' }
  const openOverflow = () => fireEvent.click(compact.getByRole('button', { name: '+2 more' }))
  expect(compact.queryByRole('button', laterGroup)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
  expect(compact.getByRole('button', workGroup)).toHaveAttribute('aria-expanded', 'false')
  expect(compact.getByRole('button', { name: 'Standalone' })).toBeVisible()
  openOverflow()
  const fullDay = within(await screen.findByRole('region', { name: 'All tasks for 2026-11-25' }))
  expect(fullDay.getByRole('button', laterGroup)).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(fullDay.getByRole('button', workGroup))
  expect(compact.getByRole('button', workGroup)).toHaveAttribute('aria-expanded', 'true')
  expect(compact.getByRole('button', { name: 'Primary work' })).toBeVisible()
  fireEvent.click(compact.getByRole('button', workGroup))
  expect(compact.getByRole('button', workGroup)).toHaveAttribute('aria-expanded', 'false')
  expect(compact.getByRole('button', { name: '+2 more' })).toHaveAttribute('aria-expanded', 'false')
  openOverflow()
  const reopened = within(await screen.findByRole('region', { name: 'All tasks for 2026-11-25' }))
  expect(reopened.getByRole('button', workGroup)).toHaveAttribute('aria-expanded', 'false')
})

test('Calendar expands same-note all-day tasks, keeps timed events in place, and refreshes the group after edits', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(2400)
  const computedStyle = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element))
  const day = dayjs().startOf('day')
  const filter = { id: 'filtered', name: 'Selected filter', color: '#6495ed', query: '' }
  const settings = { isInitialized: true, selectedFilters: [filter.id], viewOptions: { dateRange: 'day' as const } }
  const recurring = scheduledTask('Repeating task', day.subtract(2, 'day'), {
    rrule: { dtstart: day.subtract(2, 'day').format('YYYY-MM-DD'), interval: 1, freq: 'daily' },
  })
  const allDay = scheduledTask('One-time task', day)
  const timed = scheduledTask('Timed task', day.hour(10), { allDay: false })
  const later = scheduledTask('Later task', day.add(1, 'day'))
  const standalone = scheduledTask('Other note task', day, {
    project: { ...workNote, id: 'other', originalName: 'Other note' },
  })
  const tasks = [allDay, recurring, timed, later, standalone].map((task) => ({ ...task, filters: [filter] }))

  function RefreshTasks() {
    const setTasks = useSetAtom(agendaEntitiesAtom)
    const setSettings = useSetAtom(settingsAtom)
    return (
      <>
        <button
          onClick={() => setTasks(tasks.map((task) => (task.id === allDay.id ? { ...task, status: 'done' } : task)))}
        >
          Complete task
        </button>
        <button
          onClick={() => setSettings({ ...settings, viewOptions: { ...settings.viewOptions, hideCompleted: true } })}
        >
          Hide completed
        </button>
        <button
          onClick={() =>
            setTasks(tasks.map((task) => (task.id === allDay.id ? { ...task, start: day.add(1, 'day') } : task)))
          }
        >
          Move task
        </button>
      </>
    )
  }

  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [
          appAtom,
          { view: 'calendar', anchorDate: day.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [settingsAtom, settings],
      ]}
    >
      <RefreshTasks />
      <Calendar />
      <EditDialogHost />
    </Provider>,
  )

  const toggle = () => screen.getByRole('button', { name: 'Work note (2 tasks)' })
  expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  expect(toggle().closest('.fc-event')).not.toHaveClass('fc-event-draggable')
  expect(screen.queryByText(allDay.title)).toBeNull()
  expect(screen.queryByText(recurring.title)).toBeNull()
  expect(screen.getByText(standalone.title)).toBeVisible()
  const timedEvent = screen.getByText(timed.title).closest<HTMLElement>('.fc-timegrid-event')!
  expect(within(timedEvent).getByText(workNote.originalName)).toBeVisible()
  expect(timedEvent).toHaveClass('fc-event-draggable')

  toggle().focus()
  expect(toggle()).toHaveFocus()
  fireEvent.click(toggle())
  expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText(allDay.title).closest('.fc-event')).toHaveClass('fc-event-draggable')
  fireEvent.click(screen.getByText(recurring.title))
  expect(modalOpened).toHaveBeenLastCalledWith(
    expect.objectContaining({
      type: 'edit',
      initialTaskData: expect.objectContaining({ id: recurring.id }),
      occurrenceStart: day,
    }),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Complete task' }))
  expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Hide completed' }))
  expect(screen.queryByRole('button', { name: 'Work note (2 tasks)' })).toBeNull()
  expect(screen.getByText(recurring.title)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Move task' }))
  expect(screen.queryByText(allDay.title)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Work note (2 tasks)' })).toBeNull()
})

test('Calendar keeps multi-day bars, marks overloaded collapsed groups, and counts timed sessions by task', () => {
  const day = dayjs().startOf('day')
  const span = scheduledTask('Spanning task', day.subtract(1, 'day'), { end: day.add(1, 'day') })
  const timedNote = { id: 'timed', originalName: 'Timed note', isJournal: false }
  const timed = scheduledTask('Two sessions', day.hour(9), {
    allDay: false,
    project: timedNote,
    sessions: [9, 11].map((hour) => ({
      id: `at-${hour}`,
      start: day.hour(hour),
      end: day.hour(hour).add(30, 'minute'),
    })),
  })
  const log = scheduledTask('Logged work', day, {
    start: undefined,
    project: timedNote,
    timeLogs: [{ start: day.hour(10), end: day.hour(10).add(30, 'minute'), amount: 30 }],
  })
  const { container } = render(
    <Provider
      initialValues={[
        [
          agendaEntitiesAtom,
          [
            span,
            timed,
            log,
            scheduledTask('High priority', day, { priority: 'highest' }),
            scheduledTask('Low priority', day, { priority: 'low' }),
          ],
        ],
        [
          appAtom,
          { view: 'calendar', anchorDate: day.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [
          settingsAtom,
          {
            isInitialized: true,
            general: { dailyTaskLimit: 1, dailyTaskLimitEnabled: true },
            viewOptions: { dateRange: 'threeDays', showTimeLog: true },
          },
        ],
      ]}
    >
      <Calendar />
    </Provider>,
  )

  const group = screen.getByRole('button', { name: 'Work note (2 tasks) · Daily task limit exceeded' })
  expect(group.closest('.fc-event')).toHaveClass('task-over-daily-limit')
  const spanEvent = screen.getByText(span.title).closest<HTMLElement>('.fc-daygrid-event')!
  expect(within(spanEvent).getByText(workNote.originalName)).toBeVisible()
  expect(spanEvent).not.toHaveClass('fc-event-start')
  expect(spanEvent).toHaveClass('fc-event-end')
  expect(container.querySelectorAll('.fc-timegrid-event')).toHaveLength(3)
  expect(screen.queryByText(timedNote.originalName)).toBeNull()
  fireEvent.click(group)
  expect(screen.getByRole('button', { name: 'Work note (2 tasks)' }).closest('.fc-event')).not.toHaveClass(
    'task-over-daily-limit',
  )
  expect(screen.getByText('Low priority').closest('.fc-event')).toHaveClass('task-over-daily-limit')
})

test('both views label journal tasks even after a date move and keep different journal pages apart', () => {
  const day = dayjs().startOf('day')
  const journal = (id: string) => ({ id, originalName: `Original ${id}`, isJournal: true })
  const tasks = [
    scheduledTask('First journal task', day, { project: journal('a') }),
    scheduledTask('Second journal task', day, { project: journal('a') }),
    scheduledTask('Third journal task', day, { project: journal('b') }),
    scheduledTask('Fourth journal task', day, { project: journal('b') }),
    scheduledTask('Standalone journal task', day, { project: journal('c') }),
  ]
  const moved = tasks[4]
  function MoveTask() {
    const setTasks = useSetAtom(agendaEntitiesAtom)
    return (
      <button onClick={() => setTasks([...tasks.slice(0, 4), { ...moved, start: day.add(1, 'day') }])}>
        Move Journal task
      </button>
    )
  }

  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, tasks],
        [
          appAtom,
          { view: 'tasks', anchorDate: day.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [settingsAtom, { isInitialized: true, viewOptions: { dateRange: 'threeDays' } }],
      ]}
    >
      <MoveTask />
      <section aria-label="Kanban">
        <KanBan />
      </section>
      <section aria-label="Calendar">
        <Calendar />
      </section>
    </Provider>,
  )

  const calendar = within(screen.getByRole('region', { name: 'Calendar' }))
  const kanban = within(screen.getByRole('region', { name: 'Kanban' }))
  const dayColumn = within(kanban.getByRole('region', { name: day.format('YYYY-MM-DD') }))
  expect(calendar.getAllByRole('button', { name: 'Journal (2 tasks)' })).toHaveLength(2)
  const headings = dayColumn
    .getAllByRole('button', { name: 'Journal (2 tasks)' })
    .map((button) => button.closest('h3')!)
  expect(headings).toHaveLength(2)
  for (const [index, heading] of headings.entries()) {
    expect(heading.nextElementSibling).toHaveAttribute('data-id', tasks[index * 2].id)
    expect(heading.nextElementSibling?.nextElementSibling).toHaveAttribute('data-id', tasks[index * 2 + 1].id)
    expect(heading.nextElementSibling).toHaveClass('droppable-task-element')
  }
  expect(within(dayColumn.getByRole('button', { name: moved.title })).getByText('Journal')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Move Journal task' }))
  const nextColumn = within(kanban.getByRole('region', { name: day.add(1, 'day').format('YYYY-MM-DD') }))
  expect(within(nextColumn.getByRole('button', { name: moved.title })).getByText('Journal')).toBeVisible()
  expect(calendar.getByText(moved.title).closest('.fc-event')).toHaveTextContent('Journal')
  expect(screen.queryByText(/^Original /)).toBeNull()
})

test('all seven status badges use distinct colors and icon shapes with readable labels', () => {
  render(
    <>
      {TASK_MARKERS.map((marker) => (
        <TaskStatusBadge key={marker} marker={marker} />
      ))}
    </>,
  )
  const badges = TASK_MARKERS.map((marker) => screen.getByLabelText(`Status: ${marker}`))
  expect(new Set(badges.map((badge) => badge.className)).size).toBe(TASK_MARKERS.length)
  expect(new Set(badges.map((badge) => badge.querySelector('svg')?.innerHTML)).size).toBe(TASK_MARKERS.length)
  expect(badges.map((badge) => badge.textContent)).toEqual([...TASK_MARKERS])
})

test('Kanban changes the saved status across dated views, and Hide done filters closed tasks', async () => {
  const today = dayjs().hour(11).startOf('hour')
  const content = `DOING Dated task\nSCHEDULED: <${today.format('YYYY-MM-DD ddd HH:mm')}>\nnotes:: keep`
  const block = {
    uuid: 'dated',
    marker: 'DOING',
    content,
    scheduled: Number(today.format('YYYYMMDD')),
    format: 'markdown',
    page: { id: 1 },
  }
  vi.stubGlobal('logseqAppUserConfigs', { preferredWorkflow: 'now' })
  vi.stubGlobal('logseq', {
    App: { getCurrentGraphFavorites: async () => [] },
    Editor: {
      getBlock: async () => ({ ...block }),
      getPage: async () => ({ uuid: 'page', originalName: 'Work' }),
      updateBlock: async (_id: string, value: string) => {
        block.content = value
        block.marker = value.split(' ')[0]
      },
    },
  })
  const task = {
    id: 'dated',
    title: 'Dated task',
    showTitle: 'Dated task',
    status: 'todo',
    rawBlock: { marker: 'DOING' } as AgendaEntity['rawBlock'],
    project: { id: 'page', originalName: 'Work', bgColor: '#6495ed', isJournal: false },
    start: today,
    allDay: false,
  } satisfies AgendaEntity
  const unscheduled: AgendaEntity = {
    ...task,
    id: 'unscheduled',
    start: undefined,
    showTitle: 'Canceled backlog task',
    status: 'canceled',
    rawBlock: { ...task.rawBlock, marker: 'CANCELED' },
  }
  const pending: AgendaEntity = {
    ...task,
    id: 'pending',
    start: undefined,
    showTitle: 'Backlog task',
    rawBlock: { ...task.rawBlock, marker: 'WAITING' },
  }
  const done = scheduledTask('Done task', today.add(2, 'hour'), {
    allDay: false,
    status: 'done',
    rawBlock: { ...task.rawBlock, uuid: 'done', marker: 'DONE' },
  })
  const todo = scheduledTask('Open task', today.subtract(2, 'hour'), {
    allDay: false,
    rawBlock: { ...task.rawBlock, uuid: 'open', marker: 'TODO' },
    project: { ...workNote, id: 'another-note', originalName: 'Another note' },
  })
  const settings = { isInitialized: true, viewOptions: { dateRange: 'day' as const } }
  const { container } = render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, [task, unscheduled, pending, done, todo]],
        [settingsAtom, settings],
      ]}
    >
      <Filter />
      <KanBan />
      <Calendar />
      <TimeBox />
      <Backlog bindCalendar={false} />
      <EditDialogHost />
    </Provider>,
  )
  const boards = within(container)
  expect(boards.getAllByLabelText('Status: DOING')).toHaveLength(3)
  expect(boards.getByLabelText('Status: WAITING')).toBeVisible()
  expect(boards.queryByText('Canceled backlog task')).toBeNull()
  const trigger = boards.getByRole('button', { name: 'Change status: DOING' })
  expect(trigger).toHaveClass('bg-blue-100', 'text-blue-800', 'dark:bg-blue-950', 'dark:text-blue-300')
  const badge = within(trigger).getByLabelText('Status: DOING')
  expect(badge.className).not.toMatch(/(?:bg|text)-blue-/)
  const card = trigger.closest<HTMLElement>('.droppable-task-element')!
  expect(card).toHaveClass('bg-blue-100', 'dark:bg-blue-950')
  const dragStart = vi.fn()
  const chevron = trigger.querySelector(':scope > svg')!
  for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
    card.addEventListener(type, dragStart)
    for (const part of [trigger, badge, chevron]) {
      const down = new Event(type, { bubbles: true, cancelable: true })
      expect(fireEvent(part, down)).toBe(true)
    }
  }
  expect(dragStart).not.toHaveBeenCalled()

  // A small movement on a draggable card must leave the following click available to the menu.
  fireEvent.mouseDown(within(card).getByText('Dated task'), { clientX: 20, clientY: 20 })
  fireEvent.mouseMove(document, { clientX: 23, clientY: 20 })
  fireEvent.mouseUp(document, { clientX: 23, clientY: 20 })
  fireEvent.click(trigger)
  const menu = await screen.findByRole('menu')
  expect(
    within(menu)
      .getAllByRole('menuitemradio')
      .map((item) => item.textContent),
  ).toEqual(['LATER', 'NOW', 'TODO', 'DOING', 'WAITING', 'DONE', 'CANCELED'])
  expect(within(menu).getByRole('menuitemradio', { name: 'DOING', checked: true })).toBeInTheDocument()
  const firstOption = within(menu).getByRole('menuitemradio', { name: 'LATER' })
  const cancel = within(menu).getByRole('menuitemradio', { name: 'CANCELED' })
  // Ant Design uses element bounds to skip hidden menu items during keyboard navigation.
  for (const item of within(menu).getAllByRole('menuitemradio')) {
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 24))
  }
  await waitFor(() => expect(firstOption).toHaveFocus())
  fireEvent.keyDown(firstOption, { key: 'End', keyCode: 35, which: 35 })
  await waitFor(() => expect(cancel).toHaveFocus())
  fireEvent.keyDown(cancel, { key: 'Enter', keyCode: 13, which: 13 })
  await waitFor(() => expect(boards.getAllByLabelText('Status: CANCELED')).toHaveLength(3))
  expect(card).toHaveClass('bg-red-100', 'dark:bg-red-950')
  expect(card).not.toHaveClass('bg-blue-100')
  expect(block.content).toBe(content.replace('DOING', 'CANCELED'))
  expect(modalOpened).not.toHaveBeenCalled()
  expect(boards.getAllByLabelText('Status: DONE')).toHaveLength(3)
  fireEvent.click(boards.getByRole('button', { name: 'Filters' }))
  const hideDone = await screen.findByRole('checkbox', { name: 'Hide done' })
  fireEvent.click(hideDone)
  expect(boards.queryByLabelText('Status: CANCELED')).toBeNull()
  expect(boards.queryByLabelText('Status: DONE')).toBeNull()
  expect(boards.getAllByLabelText('Status: TODO')).toHaveLength(3)
  fireEvent.click(hideDone)
  expect(boards.getAllByLabelText('Status: CANCELED')).toHaveLength(3)
  expect(boards.getAllByLabelText('Status: DONE')).toHaveLength(3)
})

test('a saved move onto a full day updates every view and turning the limit off clears overflow', async () => {
  const today = dayjs().startOf('day')
  const tomorrow = today.add(1, 'day')
  const block = {
    uuid: 'moved',
    marker: 'TODO',
    content: `TODO Moved task\nSCHEDULED: <${tomorrow.format(
      'YYYY-MM-DD ddd',
    )} 14:00>\n:AGENDA:\nestimated: 30m\nsize: M\npriority: medium\n:END:`,
    page: { id: 1 },
    format: 'markdown',
    scheduled: Number(tomorrow.format('YYYYMMDD')),
  }
  const updateBlock = vi.fn(async (_id: string, content: string) => {
    block.content = content
    block.scheduled = Number(today.format('YYYYMMDD'))
  })
  vi.stubGlobal('logseq', {
    App: { getCurrentGraphFavorites: async () => [] },
    Editor: {
      getBlock: async () => ({ ...block }),
      getPage: async () => ({ uuid: 'page', originalName: 'Work' }),
      updateBlock,
    },
  })
  const tasks = [
    { id: 'high', title: 'Higher priority', showTitle: 'Higher priority', start: today.hour(11), priority: 'high' },
    { id: 'moved', title: 'Moved task', showTitle: 'Moved task', start: tomorrow.hour(14), priority: 'medium' },
  ].map(
    (task) =>
      ({
        ...task,
        status: 'todo',
        allDay: false,
        estimatedTime: 30,
        size: 'M',
        project: { id: 'page', originalName: 'Work', bgColor: '#6495ed', isJournal: false },
        rawBlock: { scheduled: Number(task.start.format('YYYYMMDD')) } as unknown as AgendaEntity['rawBlock'],
      } as AgendaEntity),
  )
  const settings = {
    isInitialized: true,
    general: { dailyTaskLimitEnabled: true, dailyTaskLimit: 1 },
    viewOptions: { dateRange: 'day' as const },
  }
  function EditSchedule() {
    const { updateEntity } = useAgendaEntities()
    const setSettings = useSetAtom(settingsAtom)
    return (
      <>
        <button
          onClick={() =>
            void updateEntity({ type: 'task-date', id: 'moved', data: { start: today.hour(14), allDay: false } })
          }
        >
          Move task to today
        </button>
        <button onClick={() => setSettings({ ...settings, general: { ...settings.general, dailyTaskLimit: 2 } })}>
          Increase limit
        </button>
        <button
          onClick={() => setSettings({ ...settings, general: { ...settings.general, dailyTaskLimitEnabled: false } })}
        >
          Disable limit
        </button>
        <button onClick={() => setSettings(settings)}>Restore limit</button>
      </>
    )
  }
  const { container } = render(
    <Provider
      initialValues={[
        [
          appAtom,
          { view: 'tasks', anchorDate: today.format('YYYY-MM-DD'), rightSidebarFolded: false, sidebarType: 'timebox' },
        ],
        [agendaEntitiesAtom, tasks],
        [settingsAtom, settings],
      ]}
    >
      <EditSchedule />
      <KanBan />
      <Calendar />
      <TimeBox />
      <NeedsReview />
    </Provider>,
  )
  const highlighted = () => container.querySelectorAll('.task-over-daily-limit')
  const crosshatched = () => container.querySelectorAll(`.${taskCardStyles.dailyLimitCrosshatch}`)
  const review = within(screen.getByRole('region', { name: 'Needs review' }))
  expect(highlighted()).toHaveLength(0)
  expect(crosshatched()).toHaveLength(0)

  fireEvent.click(screen.getByRole('button', { name: 'Move task to today' }))
  await waitFor(() => expect(highlighted()).toHaveLength(3))
  expect(updateBlock).toHaveBeenCalledWith('moved', expect.stringContaining(today.format('YYYY-MM-DD')))
  expect(highlighted()[0]).toHaveClass('bg-slate-100', 'dark:bg-slate-900', 'ring-red-900')
  expect(highlighted()[0]).toHaveClass(taskCardStyles.dailyLimitCrosshatch)
  expect(crosshatched()).toHaveLength(1)
  expect(highlighted()[1]).toHaveClass('!bg-red-900')
  expect(highlighted()[2]).toHaveClass('!bg-red-900')
  expect(screen.getByRole('button', { name: 'Moved task · Daily task limit exceeded' })).toBeVisible()
  expect(review.getByRole('tab', { name: 'Overload (1)', selected: true })).toBeVisible()
  expect(review.getByText('Moved task')).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: 'Increase limit' }))
  expect(highlighted()).toHaveLength(0)
  expect(within(review.getByRole('tabpanel')).getByText('No tasks need review')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Restore limit' }))
  expect(highlighted()).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: 'Disable limit' }))
  expect(highlighted()).toHaveLength(0)
  expect(within(review.getByRole('tabpanel')).getByText('No tasks need review')).toBeVisible()
})

function Controls() {
  const setSettings = useSetAtom(settingsAtom)
  return (
    <>
      {DATE_VIEWS.map((view) => (
        <button
          key={view}
          onClick={() =>
            setSettings((settings) => ({ ...settings, viewOptions: { ...settings.viewOptions, dateRange: view } }))
          }
        >
          {view}
        </button>
      ))}
    </>
  )
}
test('installed Calendar engine shows the same dates as Tasks in every range after repeated switches', () => {
  const anchor = '2026-11-29'
  const { container } = render(
    <Provider
      initialValues={[
        [appAtom, { view: 'calendar', anchorDate: anchor, rightSidebarFolded: false, sidebarType: 'timebox' }],
        [settingsAtom, { isInitialized: true, general: { startOfWeek: 0 }, viewOptions: { dateRange: 'workWeek' } }],
      ]}
    >
      <Controls />
      <Calendar />
    </Provider>,
  )
  for (const view of ['workWeek', 'day', 'threeDays', 'week', 'month', 'workWeek', 'week'] as const) {
    fireEvent.click(screen.getByRole('button', { name: view }))
    const selector = view === 'month' ? '.fc-daygrid-day[data-date]' : '.fc-col-header-cell[data-date]'
    const actual = Array.from(container.querySelectorAll(selector)).map((el) => el.getAttribute('data-date'))
    expect(actual).toEqual(getDateView(view, anchor, 0).days.map((day) => day.format('YYYY-MM-DD')))
  }
})

test('Calendar shows Time Box blocked periods across hourly views without blocking task editing', () => {
  // FullCalendar measures the time grid before it renders background events.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(2400)
  const friday = '2026-11-27'
  const saturday = '2026-11-28'
  const work = { name: 'Work', preset: 'workdays' as const, customDays: [], start: '09:00', end: '12:00' }
  const sleep = { name: 'Sleep', preset: 'custom' as const, customDays: [5], start: '22:00', end: '06:00' }
  const hours = {
    ...DEFAULT_WORKING_HOURS,
    enabled: true,
    ranges: [{ start: '08:00', end: '18:00' }],
    blockedActivities: [work, sleep],
  }
  const task = scheduledTask('Existing session', dayjs(`${friday}T10:00`), { allDay: false })

  function HoursControls() {
    const setSettings = useSetAtom(settingsAtom)
    return (
      <button
        onClick={() =>
          setSettings((settings) => ({
            ...settings,
            timeBoxWorkingHours: JSON.stringify({
              ...hours,
              enabled: false,
              blockedActivities: [{ ...work, name: 'Office' }, sleep],
            }),
          }))
        }
      >
        Update working hours
      </button>
    )
  }

  const { container } = render(
    <Provider
      initialValues={[
        [appAtom, { view: 'calendar', anchorDate: friday, rightSidebarFolded: true, sidebarType: 'backlog' }],
        [agendaEntitiesAtom, [task]],
        [
          settingsAtom,
          {
            isInitialized: true,
            general: { startOfWeek: 1 },
            viewOptions: { dateRange: 'day' },
            timeBoxWorkingHours: JSON.stringify(hours),
          },
        ],
      ]}
    >
      <Controls />
      <HoursControls />
      <Calendar />
      <EditDialogHost />
    </Provider>,
  )
  const blockedLabels = (date: string) =>
    Array.from(container.querySelectorAll(`.fc-timegrid-col[data-date="${date}"] .fc-bg-event`), (event) =>
      event.textContent?.trim(),
    ).sort()

  expect(blockedLabels(friday)).toEqual(['', '', 'Sleep', 'Work'])
  expect(container.querySelector('.fc-timegrid-slot[data-time="00:00:00"]')).toBeInTheDocument()
  expect(container.querySelector('.fc-timegrid-slot[data-time="23:30:00"]')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Work'))
  expect(modalOpened).not.toHaveBeenCalled()
  const existingSession = screen.getByText('Existing session')
  expect(existingSession.closest('.fc-timegrid-event')).toHaveClass('fc-event-draggable')
  fireEvent.click(existingSession)
  expect(modalOpened).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'edit', initialTaskData: expect.objectContaining({ id: task.id }) }),
  )

  for (const view of ['threeDays', 'workWeek', 'week'] as const) {
    fireEvent.click(screen.getByRole('button', { name: view }))
    expect(blockedLabels(friday)).toEqual(['', '', 'Sleep', 'Work'])
    expect(blockedLabels(saturday)).toEqual(view === 'workWeek' ? [] : ['', 'Sleep'])
  }
  fireEvent.click(screen.getByRole('button', { name: 'month' }))
  expect(container.querySelector('.fc-bg-event')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'day' }))
  fireEvent.click(screen.getByRole('button', { name: 'Update working hours' }))
  expect(blockedLabels(friday)).toEqual(['Office', 'Sleep'])
})

test('Calendar and Time Box open the source series from later occurrences as their dates change', () => {
  const today = dayjs().startOf('day')
  const start = today.subtract(10, 'day').hour(9)
  const task = {
    id: 'series',
    title: 'Focus',
    showTitle: 'Focus',
    status: 'todo',
    allDay: false,
    start,
    sessions: [{ id: 'a', start, end: start.add(1, 'hour') }],
    recurrence: { frequency: 'day', interval: 1, end: { type: 'never' } },
    project: { id: 'page', bgColor: '#6495ed' },
    rawBlock: {},
  } as AgendaEntity
  render(
    <Provider
      initialValues={[
        [agendaEntitiesAtom, [task]],
        [
          appAtom,
          {
            view: 'calendar',
            anchorDate: today.format('YYYY-MM-DD'),
            rightSidebarFolded: false,
            sidebarType: 'timebox',
          },
        ],
        [settingsAtom, { isInitialized: true, viewOptions: { dateRange: 'day' } }],
      ]}
    >
      <section aria-label="Main calendar">
        <Calendar />
      </section>
      <section aria-label="Time Box sidebar">
        <TimeBox />
      </section>
      <EditDialogHost />
    </Provider>,
  )
  const calendar = screen.getByRole('region', { name: 'Main calendar' })
  const sidebar = screen.getByRole('region', { name: 'Time Box sidebar' })
  const clickToday = (region: Element) => {
    const event = region.querySelector('.fc-event')!
    expect(event).not.toHaveClass('fc-event-draggable')
    fireEvent.click(event.querySelector('[title="Focus"]') ?? event.firstElementChild ?? event)
    expect(modalOpened).toHaveBeenLastCalledWith({
      type: 'edit',
      initialTaskData: expect.objectContaining({ id: 'series', start, sessions: task.sessions }),
      sessionId: 'a',
    })
    modalOpened.mockClear()
  }
  clickToday(calendar)
  clickToday(sidebar)
  fireEvent.click(screen.getByRole('button', { name: 'Next Time Box day' }))
  expect(sidebar.querySelector('.fc-col-header-cell')).toHaveAttribute(
    'data-date',
    today.add(1, 'day').format('YYYY-MM-DD'),
  )
  clickToday(sidebar)
})

test('Time Box renders named blocks on their repeat days and applies activity edits', async () => {
  // FullCalendar measures the time grid before it renders background events.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(2400)
  const computedStyle = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element))
  const today = dayjs()
  const workingHours = {
    ...DEFAULT_WORKING_HOURS,
    blockedActivities: [
      { name: 'Sleep', preset: 'daily', customDays: [], start: '22:00', end: '06:00' },
      { name: 'Work', preset: 'custom', customDays: [today.day()], start: '09:00', end: '17:00' },
    ],
  }
  const { container } = render(
    <Provider
      initialValues={[[settingsAtom, { isInitialized: true, timeBoxWorkingHours: JSON.stringify(workingHours) }]]}
    >
      <TimeBox />
    </Provider>,
  )

  expect(container.querySelectorAll('.fc-bg-event')).toHaveLength(3)
  expect(screen.getAllByText('Sleep')).toHaveLength(2)
  expect(screen.getByText('Work')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Working hours' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Activity 2 name' }), { target: { value: 'Office' } })
  await waitFor(() => expect(screen.getByText('Office')).toBeInTheDocument())
  expect(screen.getByRole('dialog')).toBeVisible()
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Next Time Box day' }))
  expect(screen.getAllByText('Sleep')).toHaveLength(2)
  expect(screen.queryByText('Office')).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Working hours' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add blocked activity' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Activity 3 name' }), { target: { value: 'Dinner' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Each blocked activity needs different start and end times.')
  for (const [field, time] of [
    ['start', '18:00'],
    ['end', '19:00'],
  ]) {
    const input = screen.getByRole('combobox', { name: `Activity 3 ${field}` })
    fireEvent.mouseDown(input)
    fireEvent.change(input, { target: { value: time } })
    fireEvent.click(screen.getByText(time, { selector: '.ant-select-item-option-content' }))
  }
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.getByText('Dinner')).toBeInTheDocument())
})

test('invalid working periods do not block saving independent activities or closing', async () => {
  const computedStyle = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element))
  const onSave = vi.fn()
  const initial = {
    ...DEFAULT_WORKING_HOURS,
    enabled: true,
    ranges: [{ start: '11:00', end: '07:00' }],
    blockedActivities: [{ name: 'Sleep', preset: 'daily' as const, customDays: [], start: '22:00', end: '06:00' }],
  }
  const onClose = vi.fn()
  render(<WorkingHoursModal initial={initial} onSave={onSave} onClose={onClose} />)

  const work = within(screen.getByRole('region', { name: 'Work periods' }))
  const blocked = within(screen.getByRole('region', { name: 'Blocked activities' }))
  expect(work.getByText('Ends next day')).toBeInTheDocument()
  expect(blocked.getByText('Ends next day')).toBeInTheDocument()
  fireEvent.click(work.getByRole('button', { name: 'Add work period' }))
  expect(work.getByRole('alert')).toHaveTextContent('Each work period needs different start and end times.')
  expect(blocked.queryByRole('alert')).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Add blocked activity' }))
  fireEvent.change(blocked.getByRole('textbox', { name: 'Activity 1 name' }), { target: { value: 'Rest' } })
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(onSave).toHaveBeenCalledWith({
    ...initial,
    blockedActivities: [{ ...initial.blockedActivities[0], name: 'Rest' }],
  })
})
