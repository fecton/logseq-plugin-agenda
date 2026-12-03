import type { Dayjs } from 'dayjs'

import { DEFAULT_ESTIMATED_TIME } from '@/constants/agenda'
import type { AgendaEntity } from '@/types/entity'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import { getTaskSessions } from './taskSessions'

export type OverdueTask = {
  task: AgendaTaskWithStartOrDeadline
  reasons: ('schedule' | 'deadline')[]
  overdueSince: Dayjs
}

const isUnfinishedSourceTask = (task: AgendaEntity) => task.status === 'todo' && !task.objective && !task.recurringPast

/** Review uses dates on the task itself, excluding starts inferred from the journal page. */
function getExplicitlyPlannedTask(task: AgendaEntity): AgendaEntity | undefined {
  const firstSession = task.sessions?.length ? getTaskSessions(task)[0] : undefined
  if (firstSession) return task.start === firstSession.start ? task : { ...task, start: firstSession.start }
  if (task.rawBlock?.scheduled && task.start?.isValid()) return task
  if (task.deadline?.value.isValid()) {
    return task.start || task.end ? { ...task, start: undefined, end: undefined } : task
  }
}

export function getOverdueTasks(entities: readonly AgendaEntity[], now: Dayjs) {
  const overdue: OverdueTask[] = []
  const seen = new Set<string>()
  const today = now.startOf('day')

  for (const task of entities) {
    if (!isUnfinishedSourceTask(task) || seen.has(task.id)) continue
    seen.add(task.id)
    const sessions = getTaskSessions(task)
    const scheduledEnd = sessions.length
      ? sessions.reduce((end, session) => (session.end.isAfter(end) ? session.end : end), sessions[0].end)
      : task.start
      ? task.end ?? (task.allDay ? task.start : task.start.add(task.estimatedTime ?? DEFAULT_ESTIMATED_TIME, 'minute'))
      : undefined
    const missedSchedule = !task.recurrence && scheduledEnd?.isValid() && scheduledEnd.isBefore(today, 'day')
    const missedDeadline = task.deadline?.value.isValid() && task.deadline.value.isBefore(today, 'day')
    if (missedSchedule || missedDeadline) {
      const reasons: OverdueTask['reasons'] = []
      if (missedSchedule) reasons.push('schedule')
      if (missedDeadline) reasons.push('deadline')
      const dates = [missedSchedule ? scheduledEnd : undefined, missedDeadline ? task.deadline?.value : undefined]
        .filter((date): date is Dayjs => Boolean(date))
        .sort((a, b) => a.valueOf() - b.valueOf())
      overdue.push({ task: task as AgendaTaskWithStartOrDeadline, reasons, overdueSince: dates[0] })
    }
  }

  overdue.sort((a, b) => a.overdueSince.valueOf() - b.overdueSince.valueOf() || a.task.id.localeCompare(b.task.id))
  return overdue
}

export function classifyNeedsReview(entities: readonly AgendaEntity[], now: Dayjs) {
  const plannedById = new Map<string, AgendaEntity>()
  for (const task of entities) {
    if (!isUnfinishedSourceTask(task) || plannedById.has(task.id)) continue
    const planned = getExplicitlyPlannedTask(task)
    if (planned) plannedById.set(task.id, planned)
  }

  const plannedTasks = [...plannedById.values()]
  const estimation = plannedTasks.filter(
    (task) => !task.size || !task.priority || (!task.estimatedTime && !task.estimateSkipped),
  )
  return { overdue: getOverdueTasks(plannedTasks, now), estimation, plannedTasks }
}
