import type { DateSelectArg, EventClickArg } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import FullCalendar from '@fullcalendar/react'
import rrulePlugin from '@fullcalendar/rrule'
import timeGridPlugin from '@fullcalendar/timegrid'
import clsx from 'clsx'
import dayjs from 'dayjs'
import { useAtomValue, useSetAtom } from 'jotai'
import { ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTheme } from '@/Agenda3/components/ThemeProvider'
import {
  type CalendarNoteGroup,
  calendarNoteDayKey,
  indexCalendarNoteGroups,
} from '@/Agenda3/helpers/calendarNoteGroups'
import { DAILY_LIMIT_EVENT_CLASS, isCalendarEventOverDailyLimit } from '@/Agenda3/helpers/dailyTaskLimit'
import { CALENDAR_VIEW_IDS } from '@/Agenda3/helpers/dateViews'
import { transformAgendaTaskToCalendarEvent } from '@/Agenda3/helpers/fullCalendar'
import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import { getSourceNoteId, getSourceNoteLabel } from '@/Agenda3/helpers/sourceNote'
import { track } from '@/Agenda3/helpers/umami'
import useSessionScheduling, { captureSessionLeave } from '@/Agenda3/hooks/useSessionScheduling'
import { appAtom } from '@/Agenda3/models/app'
import { dateViewAtom } from '@/Agenda3/models/dateView'
import { openEditDialogAtom } from '@/Agenda3/models/editDialog'
import { dailyTaskOverflowAtom } from '@/Agenda3/models/entities/needsReview'
import { calendarTasksAtom } from '@/Agenda3/models/entities/tasks'
import { logseqAtom } from '@/Agenda3/models/logseq'
import { settingsAtom } from '@/Agenda3/models/settings'
// import useTheme from '@/hooks/useTheme'
import type { AgendaEntity } from '@/types/entity'
import { cn } from '@/util/util'

import TaskModal from '../modals/TaskModal'
import { type CreateTaskForm } from '../modals/TaskModal/useCreate'
import TheCalendarEvent from './TheCalendarEvent'
import WeekNumber from './WeekNumber'
import s from './calendar.module.less'

const FULL_CALENDAR_24HOUR_FORMAT = {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
} as const
type OrderedEvent = { id: string; title: string; start: number; duration: number; allDay: number }

const Calendar = () => {
  const { t } = useTranslation()
  const calendarRef = useRef<FullCalendar>(null)
  const { currentTheme: theme } = useTheme()
  const app = useAtomValue(appAtom)
  const onEventScheduleUpdate = useSessionScheduling()
  const tasksWithStartOrDeadline = useAtomValue(calendarTasksAtom)
  const settings = useAtomValue(settingsAtom)
  const { currentGraph } = useAtomValue(logseqAtom)
  const dateView = useAtomValue(dateViewAtom)
  const overflow = useAtomValue(dailyTaskOverflowAtom)
  const range = { start: dateView.visibleStart, end: dateView.visibleEnd }
  const calendarView = CALENDAR_VIEW_IDS[dateView.view]
  const displayStart = dateView.start.format('YYYY-MM-DD')
  const startingDay = dateView.view === 'workWeek' ? 1 : dateView.firstDay
  const groupType = settings.selectedFilters?.length ? 'filter' : 'page'
  const { hideCompleted, showFirstEventInCycleOnly, showTimeLog } = settings.viewOptions ?? {}
  const notes = useMemo(() => {
    const visibleRange = { start: dateView.visibleStart, end: dateView.visibleEnd }
    const events = tasksWithStartOrDeadline
      .filter((task) => !hideCompleted || task.status === 'todo')
      .flatMap((task) =>
        transformAgendaTaskToCalendarEvent(task, {
          showFirstEventInCycleOnly,
          showTimeLog,
          groupType,
          range: visibleRange,
        }),
      )
    return indexCalendarNoteGroups(events, visibleRange)
  }, [tasksWithStartOrDeadline, hideCompleted, showFirstEventInCycleOnly, showTimeLog, groupType, dateView])
  const [expandedNote, setExpandedNote] = useState<string>()
  const expandedGroup = expandedNote && notes.groups.has(expandedNote) ? expandedNote : undefined
  useEffect(() => setExpandedNote(undefined), [calendarView, displayStart, startingDay])
  useEffect(() => {
    if (expandedNote && !expandedGroup) setExpandedNote(undefined)
  }, [expandedNote, expandedGroup])
  const calendarEvents = useMemo(
    () => [
      ...notes.entries
        .filter(({ groupKey }) => !groupKey || groupKey === expandedGroup || !notes.groups.has(groupKey))
        .map(({ event }) => event),
      ...Array.from(notes.groups.values(), ({ event }) => event),
    ],
    [notes, expandedGroup],
  )
  const eventOrder = useMemo(() => {
    const group = expandedGroup ? notes.groups.get(expandedGroup) : undefined
    if (!group) return 'start,-duration,allDay,title'
    const members = new Set(
      notes.entries.filter(({ groupKey }) => groupKey === expandedGroup).map(({ event }) => event.id),
    )
    const rank = (event: OrderedEvent) => (event.id === expandedGroup ? 0 : members.has(event.id) ? 1 : 2)
    const title = (event: OrderedEvent) => (rank(event) < 2 ? group.event.title ?? '' : event.title)
    return (first: unknown, second: unknown) => {
      const a = first as OrderedEvent
      const b = second as OrderedEvent
      return (
        a.start - b.start ||
        b.duration - a.duration ||
        a.allDay - b.allDay ||
        title(a).localeCompare(title(b)) ||
        rank(a) - rank(b) ||
        a.title.localeCompare(b.title)
      )
    }
  }, [notes, expandedGroup])
  const groupOverDailyLimit = (group: CalendarNoteGroup) =>
    expandedGroup !== group.event.id && group.memberTaskIds.some((id) => overflow.get(id)?.includes(group.date))

  const openEditDialog = useSetAtom(openEditDialogAtom)
  const [createTaskModal, setCreateTaskModal] = useState<
    | { open: false }
    | {
        open: true
        initialData: Partial<CreateTaskForm>
      }
  >({
    open: false,
  })

  const onEventClick = (info: EventClickArg) => {
    const task = info.event.extendedProps as AgendaEntity
    openEditDialog({
      kind: 'task',
      info: {
        type: 'edit',
        initialTaskData: task,
        sessionId: info.event.extendedProps.sessionId,
        ...(isLogseqRepeating(task) && {
          occurrenceStart:
            info.event.start && info.event.extendedProps.eventKind !== 'time-log' ? dayjs(info.event.start) : null,
        }),
      },
    })
  }
  const onEventCtrlClick = (info: EventClickArg) => {
    navToLogseqBlock(info.event.extendedProps as AgendaEntity, currentGraph)
  }
  const onSelect = (info: DateSelectArg) => {
    if (info.allDay) {
      const endDay = dayjs(info.end).subtract(1, 'day')
      const startDay = dayjs(info.start)
      const isMultipleDay = info.end ? !endDay.isSame(startDay, 'day') : false
      return setCreateTaskModal({
        open: true,
        initialData: {
          startDateVal: startDay,
          endDateVal: isMultipleDay ? endDay : undefined,
        },
      })
    }
    setCreateTaskModal({
      open: true,
      initialData: {
        startDateVal: dayjs(info.start),
        startTime: dayjs(info.start).format('HH:mm'),
        sessions: [{ id: crypto.randomUUID(), start: dayjs(info.start), end: dayjs(info.end) }],
      },
    })
  }

  useEffect(() => {
    calendarRef.current?.getApi().changeView(calendarView, displayStart)
  }, [calendarView, displayStart, startingDay])

  useEffect(() => {
    if (calendarRef.current) {
      const calendarApi = calendarRef.current?.getApi()
      const timer = setTimeout(() => {
        calendarApi.updateSize()
      }, 300) // Wait for the sidebar animation.
      return () => clearTimeout(timer)
    }
  }, [app.rightSidebarFolded])

  return (
    <div
      className={cn('flex h-full flex-col', s.fullCalendar)}
      style={{
        // @ts-expect-error define fullcalendar css variables
        '--fc-today-bg-color': 'transparent',
        '--fc-border-color': theme === 'dark' ? '#444' : '#e5e5e5',
        '--fc-highlight-color': theme === 'dark' ? 'rgba(188,232,241,.1)' : 'rgba(188,232,241,.3)',
        '--fc-page-bg-color': theme === 'dark' ? '#444' : '#fff',
      }}
    >
      <FullCalendar
        slotEventOverlap={false}
        eventLeave={captureSessionLeave}
        droppable
        editable
        selectable
        dayMaxEventRows={!expandedGroup}
        weekNumbers
        weekNumberContent={({ num, date }) => <WeekNumber weekNumber={num} date={date} />}
        defaultTimedEventDuration="00:30"
        firstDay={Number(startingDay)}
        fixedWeekCount={false}
        ref={calendarRef}
        height="100%"
        // locales={[esLocale]}
        // locale={enLocale}
        events={calendarEvents}
        eventOrder={eventOrder}
        headerToolbar={false}
        // headerToolbar={{
        //   left: 'prev,next',
        //   center: 'title',
        //   right: 'dayGridMonth,timeGridWeek',
        // }}
        initialView={calendarView}
        initialDate={displayStart}
        dayHeaderClassNames="!border-x-0"
        plugins={[timeGridPlugin, interactionPlugin, dayGridPlugin, rrulePlugin]}
        eventTimeFormat={FULL_CALENDAR_24HOUR_FORMAT}
        slotLabelFormat={FULL_CALENDAR_24HOUR_FORMAT}
        // drag external kanban element to calendar
        eventReceive={(info) => {
          void onEventScheduleUpdate(info, true)
          track('Calendar: Receive Event', { calendarView: info.view.type })
        }}
        // resize duration
        eventResize={(info) => {
          void onEventScheduleUpdate(info)
          track('Calendar: Resize Event', { calendarView: info.view.type })
        }}
        // drag move
        eventDrop={(info) => {
          void onEventScheduleUpdate(info)
          track('Calendar: Move Event', { calendarView: info.view.type })
        }}
        // click event
        eventClick={(info) => {
          if (notes.groups.has(info.event.id)) return
          if (info.jsEvent?.ctrlKey) {
            onEventCtrlClick(info)
          } else {
            onEventClick(info)
          }
          track('Calendar: Click Event', { calendarView: info.view.type })
        }}
        select={(info) => {
          // prevent click week number to create task
          // @ts-expect-error type correctly
          if (info.jsEvent?.target?.className?.includes('faiz-week-number')) return
          track('Calendar: Select Event', { calendarView: info.view.type })
          onSelect(info)
        }}
        eventClassNames={({ event }) => {
          const group = notes.groups.get(event.id)
          const overDailyLimit = group
            ? groupOverDailyLimit(group)
            : isCalendarEventOverDailyLimit(event, overflow, range)
          return overDailyLimit ? DAILY_LIMIT_EVENT_CLASS : ''
        }}
        eventContent={(info) => {
          const { event } = info
          const group = notes.groups.get(event.id)
          if (group) {
            const expanded = expandedGroup === event.id
            const label = getSourceNoteLabel(group.project, t('Journal'))
            const groupLabel = t('{{note}} ({{count}} tasks)', { note: label, count: group.taskCount })
            const accessibleLabel = groupOverDailyLimit(group)
              ? `${groupLabel} · ${t('Daily task limit exceeded')}`
              : groupLabel
            return (
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={accessibleLabel}
                title={label}
                className="flex w-full min-w-0 items-center gap-1 px-0.5 text-left font-semibold focus-visible:outline focus-visible:outline-1
                  focus-visible:-outline-offset-1"
                onClick={(click) => {
                  click.stopPropagation()
                  setExpandedNote((current) => (current === event.id ? undefined : event.id))
                }}
              >
                <ChevronRight className={cn('h-3 w-3 shrink-0', { 'rotate-90': expanded })} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span>{group.taskCount}</span>
              </button>
            )
          }
          const { project, eventKind } = event.extendedProps
          const noteId = getSourceNoteId(project)
          const related = event.allDay
            ? notes.relatedAllDayEvents.has(event.id)
            : event.start && noteId && notes.matchingNoteDays.has(calendarNoteDayKey(dayjs(event.start), noteId))
          const noteLabel =
            eventKind !== 'time-log' && (project?.isJournal || related)
              ? getSourceNoteLabel(project, t('Journal'))
              : undefined
          return (
            <TheCalendarEvent
              info={info}
              noteLabel={noteLabel}
              overDailyLimit={isCalendarEventOverDailyLimit(event, overflow, range)}
            />
          )
        }}
        views={{
          timeGridThreeDays: {
            type: 'timeGrid',
            duration: { days: 3 },
            dateAlignment: 'day',
            dateIncrement: { days: 3 },
          },
          timeGridWorkWeek: { type: 'timeGrid', duration: { weeks: 1 }, firstDay: 1, hiddenDays: [0, 6] },
          timeGrid: {
            nowIndicator: true,
            scrollTime: dayjs().subtract(1, 'hour').format('HH:mm:ss'),
            dayHeaderContent: (date) => {
              const day = dayjs(date.date)
              const isWeekend = day.day() === 6 || day.day() === 0
              return (
                <div
                  className={clsx(
                    'flex h-[34px] items-center gap-1',
                    isWeekend ? 'text-gray-400 dark:text-gray-400' : 'text-gray-700 dark:text-gray-300',
                  )}
                >
                  {day.format('ddd')}
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center',
                      date.isToday ? 'rounded bg-blue-400 text-white' : '',
                    )}
                  >
                    {day.format('DD')}
                  </span>
                </div>
              )
            },
          },
        }}
      />
      {createTaskModal.open ? (
        <TaskModal
          open={createTaskModal.open}
          onOk={() => {
            setCreateTaskModal({ open: false })
          }}
          onCancel={() => setCreateTaskModal({ open: false })}
          info={{ type: 'create', initialData: createTaskModal.initialData }}
        />
      ) : null}
    </div>
  )
}

export default Calendar
