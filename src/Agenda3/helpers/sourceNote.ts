import type { AgendaEntity } from '@/types/entity'
import type { AgendaProject } from '@/types/project'

export function getNoteGroupKey(date: string, noteId: string) {
  return `agenda-note:${date}:${noteId}`
}

export function getSourceNoteId(project: AgendaProject | undefined) {
  return getSourceNoteLabel(project) ? project?.id : undefined
}

export function getSourceNoteLabel(project: AgendaProject | undefined, journalLabel = 'Journal') {
  return project?.isJournal ? journalLabel : project?.originalName
}

export function getSourceTaskId(task: AgendaEntity) {
  return task.rawBlock?.uuid || task.id
}
