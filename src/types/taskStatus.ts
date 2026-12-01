export const TASK_MARKERS = ['TODO', 'DOING', 'LATER', 'NOW', 'WAITING', 'DONE', 'CANCELED'] as const

export type TaskMarker = (typeof TASK_MARKERS)[number]

export function isTaskMarker(value: unknown): value is TaskMarker {
  return TASK_MARKERS.some((marker) => marker === value)
}
