import type { AgendaEntity } from '@/types/entity'
import { parseTaskPriority, TASK_PRIORITIES } from '@/types/taskPriority'
import type { TaskMarker } from '@/types/taskStatus'

import { getTaskMarker } from './taskStatus'

const PROGRESS_RANK: Record<TaskMarker, number> = {
  NOW: 0,
  DOING: 1,
  TODO: 2,
  LATER: 3,
  WAITING: 4,
  DONE: 5,
  CANCELED: 6,
}

/** Sort by priority, then progress, preserving source order for ties. */
export function sortKanbanTasks<T extends Pick<AgendaEntity, 'status' | 'priority' | 'rawBlock' | 'recurringPast'>>(
  tasks: readonly T[],
): T[] {
  const priorityRank = (task: T) => TASK_PRIORITIES.indexOf(parseTaskPriority(task.priority) ?? 'medium')
  const progressRank = (task: T) => {
    // A projected card can be complete while its source block is still open.
    if (task.status === 'done') return PROGRESS_RANK.DONE
    if (task.status === 'canceled') return PROGRESS_RANK.CANCELED
    return PROGRESS_RANK[getTaskMarker(task)]
  }
  return [...tasks].sort((a, b) => priorityRank(a) - priorityRank(b) || progressRank(a) - progressRank(b))
}
