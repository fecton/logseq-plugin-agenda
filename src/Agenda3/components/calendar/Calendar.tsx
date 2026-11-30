import type { DateSelectArg, EventClickArg } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import FullCalendar from '@fullcalendar/react'
import rrulePlugin from '@fullcalendar/rrule'
import timeGridPlugin from '@fullcalendar/timegrid'
import clsx from 'clsx'
import dayjs, { type Dayjs } from 'dayjs'
import { useAtomValue } from 'jotai'
import React, { useEffect, useRef, useState } from 'react'

import { useTheme } from '@/Agenda3/components/ThemeProvider'
import { DAILY_LIMIT_EVENT_CLASS, isCalendarEventOverDailyLimit } from '@/Agenda3/helpers/dailyTaskLimit'
import { CALENDAR_VIEW_IDS } from '@/Agenda3/helpers/dateViews'
import { transformAgendaTaskToCalendarEvent } from '@/Agenda3/helpers/fullCalendar'
import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import { track } from '@/Agenda3/helpers/umami'
import useSessionScheduling, { captureSessionLeave } from '@/Agenda3/hooks/useSessionScheduling'
import { appAtom } from '@/Agenda3/models/app'
import { dateViewAtom } from '@/Agenda3/models/dateView'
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
const Calendar = () => {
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
  const showTasks = tasksWithStartOrDeadline?.filter((task) =>
    settings.viewOptions?.hideCompleted ? task.status === 'todo' : true,
  )
  // const now = dayjs()
  const calendarEvents = showTasks
    ?.map((task) =>
      transformAgendaTaskToCalendarEvent(task, {
        showFirstEventInCycleOnly: settings.viewOptions?.showFirstEventInCycleOnly,
        showTimeLog: settings.viewOptions?.showTimeLog,
        groupType,
        range,
      }),
    )
    .flat()

  const [editTaskModal, setEditTaskModal] = useState<{
    open: boolean
    task?: AgendaEntity
    sessionId?: string
    occurrenceStart?: Dayjs | null
  }>({
    open: false,
  })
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
    setEditTaskModal({
      open: true,
      task,
      sessionId: info.event.extendedProps.sessionId,
      ...(isLogseqRepeating(task) && {
        occurrenceStart:
          info.event.start && info.event.extendedProps.eventKind !== 'time-log' ? dayjs(info.event.start) : null,
      }),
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
        dayMaxEventRows // allow "more" link when too many events
        weekNumbers
        weekNumberContent={({ num, date }) => <WeekNumber weekNumber={num} date={date} />}
        defaultTimedEventDuration="00:30"
        firstDay={Number(startingDay)}
        fixedWeekCount={false}
        ref={calendarRef}
        height="100%"
        // locales={[esLocale]}
        // locale={enLocale}
        events={[
          ...calendarEvents,
          // {
          //   title: 'test background',
          //   start: '2023-09-22T10:30:00+08:00',
          //   end: '2023-09-22T12:00:00+08:00',
          //   display: 'background',
          // },
        ]}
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
        eventClassNames={({ event }) =>
          isCalendarEventOverDailyLimit(event, overflow, range) ? DAILY_LIMIT_EVENT_CLASS : ''
        }
        eventContent={(info) => (
          <TheCalendarEvent info={info} overDailyLimit={isCalendarEventOverDailyLimit(info.event, overflow, range)} />
        )}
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
      {editTaskModal.task ? (
        <TaskModal
          key={editTaskModal.task.id}
          open={editTaskModal.open}
          onCancel={() => setEditTaskModal({ open: false })}
          info={{
            type: 'edit',
            initialTaskData: editTaskModal.task,
            sessionId: editTaskModal.sessionId,
            ...(editTaskModal.occurrenceStart !== undefined && { occurrenceStart: editTaskModal.occurrenceStart }),
          }}
          onOk={() => {
            setEditTaskModal({ open: false })
          }}
          onDelete={() => {
            setEditTaskModal({ open: false })
          }}
        />
      ) : null}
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
