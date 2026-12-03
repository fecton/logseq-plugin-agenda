import type { Dayjs } from 'dayjs'

import type { AgendaProject } from '@/types/project'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import { getNoteGroupKey, getSourceNoteId, getSourceTaskId } from './sourceNote'
import { sortKanbanTasks } from './taskPriority'

export type KanbanDayRow =
  | { id: string; project: AgendaProject; taskCount: number; memberTaskIds: string[] }
  | { id: string; task: AgendaTaskWithStartOrDeadline; groupId?: string }

function getDayRows(date: string, tasks: AgendaTaskWithStartOrDeadline[]): KanbanDayRow[] {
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
  return tasks.flatMap((task): KanbanDayRow[] => {
    const noteId = getSourceNoteId(task.project)
    const note = noteId ? tasksByNote.get(noteId) : undefined
    if (!noteId || !note || note.sourceTaskIds.size < 2) return [{ id: task.id, task }]
    if (emitted.has(noteId)) return []
    emitted.add(noteId)
    const groupId = getNoteGroupKey(date, noteId)
    return [
      {
        id: groupId,
        project: task.project,
        taskCount: note.sourceTaskIds.size,
        memberTaskIds: note.members.map((member) => member.id),
      },
      ...note.members.map((member) => ({ id: member.id, task: member, groupId })),
    ]
  })
}

export const KANBAN_MONTH_CARD_LIMIT = 3

export function projectKanbanDay(day: Dayjs, tasks: AgendaTaskWithStartOrDeadline[], compact = false) {
  const date = day.format('YYYY-MM-DD')
  const ranked = sortKanbanTasks(tasks)
  const rows = getDayRows(date, ranked)
  const previewRows =
    compact && ranked.length > KANBAN_MONTH_CARD_LIMIT
      ? getDayRows(date, ranked.slice(0, KANBAN_MONTH_CARD_LIMIT))
      : rows
  return { day, date, tasks, rows, previewRows }
}

export type KanbanDay = ReturnType<typeof projectKanbanDay>
