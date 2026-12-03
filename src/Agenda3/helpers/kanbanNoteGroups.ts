import type { Dayjs } from 'dayjs'

import type { AgendaProject } from '@/types/project'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import { canMoveTaskWithGroup } from './noteGroupMove'
import { getNoteGroupKey, getSourceNoteId, getSourceTaskId } from './sourceNote'
import { sortKanbanTasks } from './taskPriority'

type KanbanNoteGroup = {
  id: string
  project: AgendaProject
  taskCount: number
  memberTaskIds: string[]
  canMove: boolean
}

export type KanbanDayRow = KanbanNoteGroup | { id: string; task: AgendaTaskWithStartOrDeadline; groupId?: string }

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
        canMove: note.members.every(canMoveTaskWithGroup),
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
  const groups = new Map(rows.filter((row): row is KanbanNoteGroup => 'project' in row).map((row) => [row.id, row]))
  const previewRows =
    compact && ranked.length > KANBAN_MONTH_CARD_LIMIT
      ? getDayRows(date, ranked.slice(0, KANBAN_MONTH_CARD_LIMIT)).map((row) => groups.get(row.id) ?? row)
      : rows
  return { day, date, tasks, rows, previewRows, groups }
}

export type KanbanDay = ReturnType<typeof projectKanbanDay>
