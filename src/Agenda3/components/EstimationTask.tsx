import { Button } from 'antd'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ESTIMATED_DURATION_PATTERN, genDurationString, parseDurationString } from '@/Agenda3/helpers/block'
import { getTaskMarker } from '@/Agenda3/helpers/taskStatus'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import DurationSelect from '@/components/TaskModal/components/DurationSelect'
import type { AgendaEntity } from '@/types/entity'

import TaskStatusBadge from './TaskStatusBadge'
import TaskPrioritySelect from './forms/TaskPrioritySelect'
import TaskSizeSelect from './forms/TaskSizeSelect'

type Draft = Partial<Pick<AgendaEntity, 'size' | 'priority'> & { estimatedTime: string }>
const invalidDuration = 'Enter a duration such as 30m or 1h30m.'

export default function EstimationTask({ task, onSaveStart }: { task: AgendaEntity; onSaveStart: () => void }) {
  const { t } = useTranslation()
  const { updateEntity } = useAgendaEntities()
  const durationId = useId()
  const sizeId = useId()
  const priorityId = useId()
  const hintId = useId()
  const [draft, setDraft] = useState<Draft>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const values = {
    estimatedTime: task.estimatedTime ? genDurationString(task.estimatedTime) : '',
    size: task.size,
    priority: task.priority,
    ...draft,
  }

  const change = (patch: Draft) => {
    setDraft((current) => ({ ...current, ...patch }))
    setError(undefined)
  }

  const save = async () => {
    if (saving || !values.size || !values.priority) return
    const duration = values.estimatedTime.trim()
    const estimatedTime = duration ? parseDurationString(duration) : undefined
    if (
      duration &&
      (!ESTIMATED_DURATION_PATTERN.test(duration) || !estimatedTime || !Number.isSafeInteger(estimatedTime))
    ) {
      setError(invalidDuration)
      return
    }

    onSaveStart()
    setError(undefined)
    setSaving(true)
    let activeGraph = true
    const offGraph =
      import.meta.env.VITE_MODE === 'plugin'
        ? logseq.App.onCurrentGraphChanged(() => {
            activeGraph = false
          })
        : undefined
    try {
      await updateEntity({
        type: 'task',
        id: task.id,
        originalTask: task,
        data: {
          ...task,
          projectId: task.project.id,
          estimatedTime,
          size: values.size,
          priority: values.priority,
          estimateSkipped: estimatedTime === undefined ? true : undefined,
        },
        canWrite: () => activeGraph,
      })
      setDraft({})
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save task. Please try again.')
    } finally {
      offGraph?.()
      setSaving(false)
    }
  }

  return (
    <article className="rounded border border-gray-200 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="break-words font-medium">{task.showTitle || task.title}</div>
      <TaskStatusBadge marker={getTaskMarker(task)} className="mt-1" />
      <div className="mt-1 break-words text-xs text-gray-500">{task.project.originalName}</div>
      <div className="my-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 text-xs">
        <label htmlFor={durationId}>{t('Estimated Time')}</label>
        <DurationSelect
          id={durationId}
          aria-describedby={hintId}
          aria-invalid={error === invalidDuration}
          value={values.estimatedTime}
          disabled={saving}
          onChange={(value) => change({ estimatedTime: value ?? '' })}
        />
        <label htmlFor={sizeId}>{t('Size')}</label>
        <TaskSizeSelect id={sizeId} value={values.size} disabled={saving} onChange={(size) => change({ size })} />
        <label htmlFor={priorityId}>{t('Priority')}</label>
        <TaskPrioritySelect
          id={priorityId}
          value={values.priority}
          disabled={saving}
          onChange={(priority) => change({ priority })}
        />
      </div>
      <p id={hintId} className="mb-2 text-xs text-gray-500">
        {t('Leave estimated time blank to skip it.')}
      </p>
      {error ? (
        <p role="alert" className="mb-2 text-xs text-red-700 dark:text-red-400">
          {t(error)}
        </p>
      ) : null}
      <Button size="small" type="primary" loading={saving} disabled={!values.size || !values.priority} onClick={save}>
        {t('Save')}
      </Button>
    </article>
  )
}
