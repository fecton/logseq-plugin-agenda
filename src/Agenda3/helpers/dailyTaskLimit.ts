import type { EventApi } from '@fullcalendar/core'
import dayjs, { type Dayjs } from 'dayjs'

import type { AgendaEntity } from '@/types/entity'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import { transformTasksToKanbanTasks } from './task'
import { sortKanbanTasks } from './taskPriority'
import type { SessionRange } from './taskRecurrence'

const DAY_FORMAT = 'YYYY-MM-DD'
const REVIEW_DAYS = 30

export type DailyTaskOverflow = ReadonlyMap<string, readonly string[]>
export const DAILY_LIMIT_EVENT_CLASS = '!border-red-900 !bg-red-900 !text-white task-over-daily-limit'

function consecutiveRanges(days: Set<string>) {
  const ranges: SessionRange[] = []
  for (const date of [...days].sort()) {
    const day = dayjs(date)
    const previous = ranges[ranges.length - 1]
    if (previous?.end.isSame(day, 'day')) previous.end = day.add(1, 'day')
    else ranges.push({ start: day, end: day.add(1, 'day') })
  }
  return ranges
}

/** Each date uses the same task projections and priority order as the Tasks view. */
export function getDailyTaskOverflow(
  entities: readonly AgendaEntity[],
  limit: number,
  today: Dayjs,
  visibleDays: readonly Dayjs[],
  showFirstEventInCycleOnly?: boolean,
): DailyTaskOverflow {
  const fixed: AgendaTaskWithStartOrDeadline[] = []
  const repeating: AgendaTaskWithStartOrDeadline[] = []
  const sourceOrder = new Map<string, number>()
  for (const task of entities) {
    if (task.status !== 'todo' || task.objective || task.recurringPast || !(task.start || task.deadline)) continue
    if (sourceOrder.has(task.id)) continue
    sourceOrder.set(task.id, sourceOrder.size)
    const group = task.recurrence || task.rrule ? repeating : fixed
    group.push(task as AgendaTaskWithStartOrDeadline)
  }
  if (sourceOrder.size <= limit) return new Map()

  const tasksByDay = new Map<string, Map<string, AgendaEntity>>()
  const collect = (tasks: AgendaTaskWithStartOrDeadline[], range?: SessionRange) => {
    for (const task of transformTasksToKanbanTasks(tasks, { today, range, showFirstEventInCycleOnly })) {
      const day = task.sessionDay ? dayjs(task.sessionDay) : task.start ?? task.deadline?.value
      if (task.status !== 'todo' || !day?.isValid()) continue
      const date = day.format(DAY_FORMAT)
      const daily = tasksByDay.get(date) ?? new Map<string, AgendaEntity>()
      daily.set(task.id, task)
      tasksByDay.set(date, daily)
    }
  }
  collect(fixed)
  if (repeating.length) {
    const days = new Set([...tasksByDay.keys(), ...visibleDays.map((day) => day.format(DAY_FORMAT))])
    for (let offset = 0; offset < REVIEW_DAYS; offset++) days.add(today.add(offset, 'day').format(DAY_FORMAT))
    for (const range of consecutiveRanges(days)) collect(repeating, range)
  }

  const overflow = new Map<string, string[]>()
  for (const date of [...tasksByDay.keys()].sort()) {
    const daily = tasksByDay.get(date)!
    if (daily.size <= limit) continue
    const tasks = [...daily.values()].sort((a, b) => sourceOrder.get(a.id)! - sourceOrder.get(b.id)!)
    for (const task of sortKanbanTasks(tasks).slice(limit)) {
      const dates = overflow.get(task.id) ?? []
      dates.push(date)
      overflow.set(task.id, dates)
    }
  }
  return overflow
}

export function isCalendarEventOverDailyLimit(event: EventApi, overflow: DailyTaskOverflow, range: SessionRange) {
  const task = event.extendedProps
  if (!event.start || task.eventKind === 'time-log') return false
  const dates = overflow.get(task.id)
  if (!dates) return false

  const start = dayjs(event.start).format(DAY_FORMAT)
  // An all-day span renders as a single bar. Highlight it when a visible day of that span exceeds the limit.
  if (event.allDay && task.end && event.end) {
    const end = dayjs(event.end).format(DAY_FORMAT)
    const visibleStart = range.start.format(DAY_FORMAT)
    const visibleEnd = range.end.format(DAY_FORMAT)
    return dates.some((date) => date >= start && date < end && date >= visibleStart && date < visibleEnd)
  }
  return dates.includes(start)
}
