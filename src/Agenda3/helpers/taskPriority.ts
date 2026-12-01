import type { AgendaEntity } from '@/types/entity'
import { parseTaskPriority, TASK_PRIORITIES } from '@/types/taskPriority'

/** Keep closed tasks last and preserve source order for equal priorities. */
export function sortKanbanTasks<T extends Pick<AgendaEntity, 'status' | 'priority'>>(tasks: readonly T[]): T[] {
  const rank = (task: T) => TASK_PRIORITIES.indexOf(parseTaskPriority(task.priority) ?? 'medium')
  return [...tasks].sort((a, b) => Number(a.status !== 'todo') - Number(b.status !== 'todo') || rank(a) - rank(b))
}
