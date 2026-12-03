import { ThirdPartyDraggable } from '@fullcalendar/interaction'
import { message } from 'antd'
import type { Dayjs } from 'dayjs'
import { useAtomValue } from 'jotai'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ReactSortable } from 'react-sortablejs'
import type { SortableEvent } from 'sortablejs'

import { getSourceNoteId, getSourceNoteLabel, getSourceTaskId } from '@/Agenda3/helpers/sourceNote'
import { sortKanbanTasks } from '@/Agenda3/helpers/taskPriority'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { dailyTaskOverflowAtom } from '@/Agenda3/models/entities/needsReview'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaProject } from '@/types/project'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'
import { cn, replaceDateInfo } from '@/util/util'

import TaskCard from './taskCard/TaskCard'

type TaskDropEvent = SortableEvent & { originalEvent?: MouseEvent | TouchEvent }

function getDropPointer({ originalEvent }: TaskDropEvent) {
  return originalEvent && ('changedTouches' in originalEvent ? originalEvent.changedTouches[0] : originalEvent)
}

type DayRow =
  | { id: string; project: AgendaProject }
  | { id: string; task: AgendaTaskWithStartOrDeadline; underNoteHeading?: boolean }

function getDayRows(tasks: AgendaTaskWithStartOrDeadline[]): DayRow[] {
  const tasksByNote = new Map<string, { members: AgendaTaskWithStartOrDeadline[]; sourceTaskIds: Set<string> }>()
  for (const task of tasks) {
    const noteId = getSourceNoteId(task.project)
    if (!noteId) continue
    const note = tasksByNote.get(noteId) ?? { members: [], sourceTaskIds: new Set<string>() }
    note.members.push(task)
    note.sourceTaskIds.add(getSourceTaskId(task))
    tasksByNote.set(noteId, note)
  }

  const emitted = new Set<string>()
  return tasks.flatMap((task): DayRow[] => {
    const noteId = getSourceNoteId(task.project)
    const note = noteId ? tasksByNote.get(noteId) : undefined
    if (!noteId || !note || note.sourceTaskIds.size < 2) return [{ id: task.id, task }]
    if (emitted.has(noteId)) return []
    emitted.add(noteId)
    return [
      { id: `note:${noteId}`, project: task.project },
      ...note.members.map((member) => ({ id: member.id, task: member, underNoteHeading: true })),
    ]
  })
}

export default function TaskDayList({
  day,
  tasks,
  compact = false,
  limit,
}: {
  day: Dayjs
  tasks: AgendaTaskWithStartOrDeadline[]
  compact?: boolean
  limit?: number
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const { entities, updateEntity } = useAgendaEntities()
  const overflow = useAtomValue(dailyTaskOverflowAtom)
  const useJournalDayAsSchedule = useAtomValue(settingsAtom).general?.useJournalDayAsSchedule
  const date = day.format('YYYY-MM-DD')
  // Keep one list item per DOM child so Sortable's indices include headings.
  const rows = getDayRows(sortKanbanTasks(tasks).slice(0, limit))
  useEffect(() => {
    if (!container.current) return
    const draggable = new ThirdPartyDraggable(container.current, {
      itemSelector: '.droppable-task-element',
      mirrorSelector: '.dragged-mirror-element',
    })
    return () => draggable.destroy()
  }, [])
  const onAdd = async (event: TaskDropEvent) => {
    // Sortable can report its last hovered list when the actual drop is in FullCalendar.
    const pointer = getDropPointer(event)
    const bounds = container.current?.getBoundingClientRect()
    // A scrolled month cell can geometrically sit beneath the sidebar or a popover.
    const hit = pointer && document.elementFromPoint?.(pointer.clientX, pointer.clientY)
    if (
      pointer &&
      bounds &&
      (pointer.clientX < bounds.left ||
        pointer.clientX > bounds.right ||
        pointer.clientY < bounds.top ||
        pointer.clientY > bounds.bottom ||
        (hit && !container.current?.contains(hit)))
    ) {
      return
    }
    const id = event.item.dataset.id
    const sourceDay = event.item.dataset.sessionDay
    const task = entities.find((item) => item.id === id)
    try {
      if (!id || !task) throw new Error('Task not found. Refresh Agenda and try again.')
      if (sourceDay) {
        if (sourceDay === day.format('YYYY-MM-DD')) return
        await updateEntity({
          type: 'task-session',
          id,
          data: { type: 'move-day', from: sourceDay, to: day.format('YYYY-MM-DD') },
        })
      } else if (!task.start && task.sessions !== undefined) {
        await updateEntity({
          type: 'task-session',
          id,
          data: { type: 'add', id: crypto.randomUUID(), start: day },
        })
      } else {
        await updateEntity({
          type: 'task-date',
          id,
          data: {
            start: task.start && !task.allDay ? replaceDateInfo(task.start, day) : day,
            allDay: !task.start || task.allDay,
          },
        })
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not move task. Please try again.')
    }
  }

  // Check where the card was released so the Backlog panel also works when empty.
  const dropInBacklog = async (event: TaskDropEvent) => {
    const release = event.originalEvent
    const pointer = getDropPointer(event)
    if (
      !release ||
      !pointer ||
      !['mouseup', 'pointerup', 'touchend'].includes(release.type) ||
      !document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('[data-kanban-backlog]')
    ) {
      return
    }

    const id = event.item.dataset.id
    const task = entities.find((item) => item.id === id)
    try {
      if (!id || !task) throw new Error('Task not found. Refresh Agenda and try again.')
      if (useJournalDayAsSchedule && task.project.isJournal && task.sessions === undefined) {
        throw new Error('This task is scheduled by its journal page.')
      }
      await updateEntity({ type: 'task-remove-date', id, data: { day: day.format('YYYY-MM-DD') } })
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not move task to Backlog. Please try again.')
    }
  }

  return (
    <div ref={container} className="flex min-h-[48px] min-w-0 flex-1 flex-col">
      <ReactSortable
        sort={false}
        forceFallback
        fallbackTolerance={4}
        className={cn('flex min-h-[48px] flex-1 flex-col gap-2', { 'overflow-y-auto': !compact })}
        group="kanban"
        dragClass="dragged-mirror-element"
        draggable=".droppable-task-element"
        list={rows}
        setList={() => {}}
        onAdd={(event) => {
          void onAdd(event)
        }}
        onEnd={(event) => {
          void dropInBacklog(event)
        }}
      >
        {rows.map((row) => {
          if ('project' in row) {
            const label = getSourceNoteLabel(row.project, t('Journal'))
            return (
              <h3 key={row.id} className="min-w-0 truncate px-1 text-xs font-semibold" title={label}>
                {label}
              </h3>
            )
          }
          return (
            <TaskCard
              key={row.id}
              task={row.task}
              compact={compact}
              sourceNote={row.underNoteHeading ? 'heading' : 'card'}
              overDailyLimit={overflow.get(row.id)?.includes(date)}
            />
          )
        })}
      </ReactSortable>
    </div>
  )
}
