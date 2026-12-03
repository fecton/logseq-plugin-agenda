import type { EventInput } from '@fullcalendar/core'
import dayjs, { type Dayjs } from 'dayjs'

import type { CalendarEvent } from '@/types/fullcalendar'
import type { AgendaProject } from '@/types/project'

import { canMoveTaskWithGroup } from './noteGroupMove'
import { getNoteGroupKey, getSourceNoteId, getSourceNoteLabel, getSourceTaskId } from './sourceNote'
import { getNativeRepeatStarts } from './task'
import type { SessionRange } from './taskRecurrence'

const DATE_FORMAT = 'YYYY-MM-DD'

export type CalendarNoteGroup = {
  event: EventInput & { id: string }
  date: string
  project: AgendaProject
  taskCount: number
  memberTaskIds: string[]
}

export function indexCalendarNoteGroups(events: CalendarEvent[], range: SessionRange) {
  const taskIdsByNoteDay = new Map<string, Set<string>>()
  const candidates = new Map<string, CalendarEvent[]>()
  const allDayKeysByEvent = new Map<string, string[]>()
  const entries: { event: CalendarEvent; groupKey?: string }[] = []

  const inRange = (start: Dayjs) => start.valueOf() >= range.start.valueOf() && start.valueOf() < range.end.valueOf()

  for (const event of events) {
    const task = event.extendedProps
    const noteId = getSourceNoteId(task.project)
    if (!noteId || task.eventKind === 'time-log') {
      entries.push({ event })
      continue
    }

    const repeatStarts = event.rrule && getNativeRepeatStarts(event.rrule, range)
    // A concrete all-day occurrence can be hidden on one day while the rest of the series stays visible.
    const displayedEvents =
      event.allDay && repeatStarts
        ? repeatStarts.map(
            (start, index): CalendarEvent => ({
              ...event,
              id: `${event.id}:occurrence:${start.format(DATE_FORMAT)}:${index}`,
              start: start.startOf('day').toDate(),
              end: start.startOf('day').add(1, 'day').toDate(),
              rrule: undefined,
            }),
          )
        : [event]

    for (const displayed of displayedEvents) {
      let groupKey: string | undefined
      const keys: string[] = []
      if (displayed.allDay) {
        const start = dayjs(displayed.start).startOf('day')
        const end = dayjs(displayed.end).startOf('day')
        const nextDay = start.add(1, 'day')
        const exclusiveEnd = end.isAfter(start) ? end : nextDay
        for (
          let date = start.isBefore(range.start) ? range.start : start;
          inRange(date) && date.isBefore(exclusiveEnd);
          date = date.add(1, 'day')
        ) {
          keys.push(getNoteGroupKey(date.format(DATE_FORMAT), noteId))
        }
        allDayKeysByEvent.set(displayed.id, keys)
        if (exclusiveEnd.isSame(nextDay) && keys.length) {
          groupKey = keys[0]
          const members = candidates.get(groupKey) ?? []
          members.push(displayed)
          candidates.set(groupKey, members)
        }
      } else {
        for (const start of repeatStarts || [dayjs(displayed.start)]) {
          if (inRange(start)) keys.push(getNoteGroupKey(start.format(DATE_FORMAT), noteId))
        }
      }

      for (const key of keys) {
        const taskIds = taskIdsByNoteDay.get(key) ?? new Set<string>()
        taskIds.add(getSourceTaskId(task))
        taskIdsByNoteDay.set(key, taskIds)
      }
      entries.push({ event: displayed, groupKey })
    }
  }

  const groups = new Map<string, CalendarNoteGroup>()
  for (const [key, members] of candidates) {
    const taskCount = new Set(members.map(({ extendedProps }) => getSourceTaskId(extendedProps))).size
    if (taskCount < 2) continue
    const first = members[0]
    const date = dayjs(first.start).format(DATE_FORMAT)
    const project = first.extendedProps.project
    groups.set(key, {
      event: {
        id: key,
        title: getSourceNoteLabel(project),
        start: date,
        allDay: true,
        editable: members.every((member) => member.editable && canMoveTaskWithGroup(member.extendedProps)),
        durationEditable: false,
        interactive: false,
        extendedProps: { agendaNoteGroup: true },
      },
      date,
      project,
      taskCount,
      memberTaskIds: members.map(({ extendedProps }) => extendedProps.id),
    })
  }

  const matchingNoteDays = new Set([...taskIdsByNoteDay].filter(([, ids]) => ids.size > 1).map(([key]) => key))
  const relatedAllDayEvents = new Set(
    [...allDayKeysByEvent].filter(([, keys]) => keys.some((key) => matchingNoteDays.has(key))).map(([id]) => id),
  )
  return { entries, groups, matchingNoteDays, relatedAllDayEvents }
}
