import { atom } from 'jotai'

import type { TaskEditInfo } from '@/Agenda3/components/modals/TaskModal'
import type { ScheduleValidator } from '@/Agenda3/helpers/workingHours'
import type { AgendaObjective } from '@/types/objective'

type EditDialog =
  | { kind: 'task'; info: TaskEditInfo; validateSchedule?: ScheduleValidator }
  | { kind: 'objective'; objective: AgendaObjective }

export const editDialogAtom = atom<{ dialog: EditDialog; key: number } | null>(null)
let nextKey = 0

export const openEditDialogAtom = atom(null, (_get, set, dialog: EditDialog) => {
  set(editDialogAtom, { dialog, key: ++nextKey })
})
