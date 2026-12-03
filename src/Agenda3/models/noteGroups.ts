import dayjs from 'dayjs'
import { atom } from 'jotai'

import { indexCalendarNoteGroups } from '@/Agenda3/helpers/calendarNoteGroups'
import { transformAgendaTaskToCalendarEvent } from '@/Agenda3/helpers/fullCalendar'
import { projectKanbanDay } from '@/Agenda3/helpers/kanbanNoteGroups'
import { DATE_FORMATTER_FOR_KEY, separateTasksInDay, transformTasksToKanbanTasks } from '@/Agenda3/helpers/task'

import { dateViewAtom } from './dateView'
import { reviewDayAtom } from './entities/needsReview'
import { calendarTasksAtom, tasksWithStartOrDeadlineAtom } from './entities/tasks'
import { settingsAtom } from './settings'

export const calendarNoteGroupsAtom = atom((get) => {
  const { visibleStart: start, visibleEnd: end } = get(dateViewAtom)
  const range = { start, end }
  const settings = get(settingsAtom)
  const { hideCompleted, showFirstEventInCycleOnly, showTimeLog } = settings.viewOptions ?? {}
  const groupType = settings.selectedFilters?.length ? 'filter' : 'page'
  const events = get(calendarTasksAtom)
    .filter((task) => !hideCompleted || task.status === 'todo')
    .flatMap((task) =>
      transformAgendaTaskToCalendarEvent(task, { showFirstEventInCycleOnly, showTimeLog, groupType, range }),
    )
  return indexCalendarNoteGroups(events, range)
})

export const kanbanDaysAtom = atom((get) => {
  const range = get(dateViewAtom)
  const { hideCompleted, showFirstEventInCycleOnly } = get(settingsAtom).viewOptions ?? {}
  const tasks = transformTasksToKanbanTasks(get(tasksWithStartOrDeadlineAtom), {
    showFirstEventInCycleOnly,
    range: { start: range.visibleStart, end: range.visibleEnd },
    today: dayjs(get(reviewDayAtom)),
  }).filter((task) => !hideCompleted || task.status === 'todo')
  const tasksInDay = separateTasksInDay(tasks)
  return range.days.map((day) =>
    projectKanbanDay(day, tasksInDay.get(day.format(DATE_FORMATTER_FOR_KEY)) ?? [], range.view === 'month'),
  )
})

export const calendarNoteGroupIdsAtom = atom((get) => [...get(calendarNoteGroupsAtom).groups.keys()])
export const kanbanNoteGroupIdsAtom = atom((get) =>
  get(kanbanDaysAtom).flatMap(({ rows }) => rows.filter((row) => 'project' in row).map((row) => row.id)),
)
