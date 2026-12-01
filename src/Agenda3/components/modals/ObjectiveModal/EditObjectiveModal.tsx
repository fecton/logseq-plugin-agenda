import { isEqual } from 'lodash-es'
import { useRef, useState } from 'react'

import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import useAutosave, { AUTOSAVE_DELAY } from '@/Agenda3/hooks/useAutosave'
import type { AgendaObjective } from '@/types/objective'

import { BaseObjectiveModal } from './BaseObjectiveModal'

export type EditObjectiveForm = Pick<AgendaObjective, 'title' | 'objective'>

export default function EditObjectiveModal({
  initialData,
  onClose,
  canWrite,
}: {
  initialData: AgendaObjective
  onClose: () => void
  canWrite: () => boolean
}) {
  const [formData, setFormData] = useState({ title: initialData.title, objective: initialData.objective })
  const saved = useRef(initialData)
  const { updateEntity, deleteEntity } = useAgendaEntities()
  const autosave = useAutosave()

  const updateFormData = (patch: Partial<EditObjectiveForm>) => {
    setFormData((previous) => ({ ...previous, ...patch }))
    for (const field of ['title', 'objective'] as const) {
      if (!(field in patch)) continue
      const value = field === 'title' ? patch.title?.trim() : patch.objective
      if (!value) {
        autosave.reject(field, 'Title cannot be empty')
        continue
      }
      autosave.change(
        field,
        async () => {
          if (!canWrite() || isEqual(saved.current[field], value)) return
          const updated = await updateEntity({
            type: 'objective',
            id: initialData.id,
            data: { [field]: value },
            canWrite,
          })
          const { objective, status } = updated
          if (objective && status !== 'canceled') saved.current = { ...updated, objective, status }
        },
        field === 'title' ? AUTOSAVE_DELAY : 0,
      )
    }
  }

  return (
    <BaseObjectiveModal
      type="edit"
      initialObjective={saved.current}
      formData={formData}
      updateFormData={updateFormData}
      autosave={autosave}
      onClose={onClose}
      onDelete={() => {
        if (canWrite()) deleteEntity(initialData.id)
      }}
      onSwitchObjectiveStatus={async (status) => {
        if (canWrite()) {
          await updateEntity({
            type: 'objective-status',
            id: initialData.id,
            data: status,
            originalEntity: saved.current,
            canWrite,
          })
        }
      }}
    />
  )
}
