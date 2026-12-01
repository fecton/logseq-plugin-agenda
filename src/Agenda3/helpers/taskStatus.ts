import type { AgendaEntity } from '@/types/entity'
import { isTaskMarker, TASK_MARKERS, type TaskMarker } from '@/types/taskStatus'

export function getTaskMarker(task: Pick<AgendaEntity, 'rawBlock' | 'status' | 'recurringPast'>): TaskMarker {
  if (task.recurringPast) return 'DONE'
  const marker = task.rawBlock?.marker
  if (isTaskMarker(marker)) return marker
  if (task.status === 'done') return 'DONE'
  if (task.status === 'canceled') return 'CANCELED'
  return getTodoTag()
}

export function getTaskMarkerOptions(): readonly TaskMarker[] {
  return getTodoTag() === 'LATER' ? ['LATER', 'NOW', 'TODO', 'DOING', 'WAITING', 'DONE', 'CANCELED'] : TASK_MARKERS
}

export function getTodoTag() {
  return window.logseqAppUserConfigs?.preferredWorkflow === 'now' ? 'LATER' : 'TODO'
}
