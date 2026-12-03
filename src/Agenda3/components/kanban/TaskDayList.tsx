import { ThirdPartyDraggable } from '@fullcalendar/interaction'
import { message } from 'antd'
import type { Dayjs } from 'dayjs'
import { useAtomValue } from 'jotai'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ReactSortable } from 'react-sortablejs'
import type { SortableEvent } from 'sortablejs'

import type { KanbanDayRow } from '@/Agenda3/helpers/kanbanNoteGroups'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import type { NoteGroupExpansion } from '@/Agenda3/hooks/useNoteGroupExpansion'
import { dailyTaskOverflowAtom } from '@/Agenda3/models/entities/needsReview'
import { settingsAtom } from '@/Agenda3/models/settings'
import { cn, replaceDateInfo } from '@/util/util'

import NoteGroupButton from '../NoteGroupButton'
import TaskCard from './taskCard/TaskCard'

type TaskDropEvent = SortableEvent & { originalEvent?: MouseEvent | TouchEvent }

function getDropPointer({ originalEvent }: TaskDropEvent) {
  return originalEvent && ('changedTouches' in originalEvent ? originalEvent.changedTouches[0] : originalEvent)
}

export default function TaskDayList({
  day,
  rows,
  compact = false,
  noteGroups,
  onMoveGroup,
}: {
  day: Dayjs
  rows: KanbanDayRow[]
  compact?: boolean
  noteGroups: NoteGroupExpansion
  onMoveGroup?: (id: string, date: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const { expandedIds, toggleGroup } = noteGroups
  const container = useRef<HTMLDivElement>(null)
  const { entities, updateEntity } = useAgendaEntities()
  const overflow = useAtomValue(dailyTaskOverflowAtom)
  const useJournalDayAsSchedule = useAtomValue(settingsAtom).general?.useJournalDayAsSchedule
  const date = day.format('YYYY-MM-DD')
  const visibleRows = rows.filter((row) => 'project' in row || !row.groupId || expandedIds.has(row.groupId))
  // Sortable mutates item metadata and expects an entry for every rendered child.
  const sortableItems = visibleRows.map(({ id }) => ({ id }))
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
      if (event.item.dataset.noteGroup && onMoveGroup) {
        await onMoveGroup(event.item.dataset.noteGroup, date)
        return
      }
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
      message.error(t(error instanceof Error ? error.message : 'Could not move task. Please try again.'))
    }
  }

  // Check where the card was released so the Backlog panel also works when empty.
  const dropInBacklog = async (event: TaskDropEvent) => {
    if (event.item.dataset.noteGroup) return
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
        draggable=".droppable-task-element, .droppable-note-group"
        list={sortableItems}
        setList={() => {}}
        onAdd={(event) => {
          void onAdd(event)
        }}
        onEnd={(event) => {
          void dropInBacklog(event)
        }}
      >
        {visibleRows.map((row) => {
          if ('project' in row) {
            const expanded = expandedIds.has(row.id)
            const overDailyLimit = !expanded && row.memberTaskIds.some((id) => overflow.get(id)?.includes(date))
            const canDrag = Boolean(onMoveGroup && row.canMove)
            return (
              <h3
                key={row.id}
                data-note-group={canDrag ? row.id : undefined}
                className={cn('min-w-0', { 'droppable-note-group': canDrag })}
              >
                <NoteGroupButton
                  project={row.project}
                  taskCount={row.taskCount}
                  expanded={expanded}
                  overDailyLimit={overDailyLimit}
                  canDrag={canDrag}
                  onToggle={() => toggleGroup(row.id)}
                  className={cn('rounded px-1 py-0.5 text-xs hover:bg-gray-200 dark:hover:bg-zinc-800', {
                    'task-over-daily-limit bg-red-900 text-white hover:bg-red-800 dark:hover:bg-red-800':
                      overDailyLimit,
                  })}
                />
              </h3>
            )
          }
          return (
            <TaskCard
              key={row.id}
              task={row.task}
              compact={compact}
              sourceNote={row.groupId ? 'heading' : 'card'}
              overDailyLimit={overflow.get(row.id)?.includes(date)}
            />
          )
        })}
      </ReactSortable>
    </div>
  )
}
