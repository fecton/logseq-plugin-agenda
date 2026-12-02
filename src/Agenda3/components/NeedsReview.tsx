import { Button, Empty, message, Tabs } from 'antd'
import { useAtomValue, useSetAtom } from 'jotai'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { getNativeOccurrence, isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import type { OverdueTask } from '@/Agenda3/helpers/needsReview'
import { getTaskMarker } from '@/Agenda3/helpers/taskStatus'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { openEditDialogAtom } from '@/Agenda3/models/editDialog'
import { needsReviewAtom } from '@/Agenda3/models/entities/needsReview'
import { logseqAtom } from '@/Agenda3/models/logseq'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaEntity } from '@/types/entity'

import EstimationTask from './EstimationTask'
import TaskPriorityBadge from './TaskPriorityBadge'
import TaskSizeBadge from './TaskSizeBadge'
import TaskStatusBadge from './TaskStatusBadge'

export function ReviewTask({
  task,
  reasons = [],
  overflowDates,
}: {
  task: AgendaEntity
  reasons?: OverdueTask['reasons']
  overflowDates?: readonly string[]
}) {
  const { t } = useTranslation()
  const { currentGraph } = useAtomValue(logseqAtom)
  const { updateEntity } = useAgendaEntities()
  const openEditDialog = useSetAtom(openEditDialogAtom)
  const [saving, setSaving] = useState(false)
  const recurring = isLogseqRepeating(task)
  const nativeOccurrence =
    reasons.length || overflowDates?.includes(task.start?.format('YYYY-MM-DD') ?? '')
      ? getNativeOccurrence(task, task.start)
      : undefined
  const openInLogseq = () => navToLogseqBlock(task, currentGraph)
  const complete = async (event: React.MouseEvent<HTMLElement>) => {
    if (!nativeOccurrence) return
    setSaving(true)
    try {
      await updateEntity({
        type: 'task-status',
        id: task.id,
        data: 'DONE',
        completionSource: event.currentTarget,
        nativeOccurrence,
      })
    } catch (error) {
      message.error(t(error instanceof Error ? error.message : 'Could not save task. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="rounded border border-gray-200 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="break-words font-medium">{task.showTitle || task.title}</div>
      <TaskStatusBadge marker={getTaskMarker(task)} className="mr-1 mt-1" />
      <TaskSizeBadge size={task.size} className="mt-1 text-gray-500 dark:text-gray-300" />
      <TaskPriorityBadge priority={task.priority} className="ml-1 mt-1" />
      <div className="mt-1 break-words text-xs text-gray-500">{task.project.originalName}</div>
      <div className="my-2 space-y-1 text-xs">
        {task.start ? (
          <div>
            {t('Scheduled')}: {task.start.format(task.allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm')}
            {task.end ? ` – ${task.end.format('YYYY-MM-DD')}` : ''}
          </div>
        ) : (
          <div>{t('No scheduled date')}</div>
        )}
        {task.deadline ? (
          <div>
            {t('Deadline')}: {task.deadline.value.format(task.deadline.allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm')}
          </div>
        ) : null}
        {reasons.length ? (
          <div className="text-amber-700 dark:text-amber-400">
            {reasons
              .map((reason) => t(reason === 'schedule' ? 'Scheduled period ended' : 'Deadline passed'))
              .join(' · ')}
          </div>
        ) : null}
        {overflowDates?.length ? (
          <div className="rounded bg-red-900 px-1.5 py-1 text-white">
            <div className="font-medium">{t('Daily task limit exceeded')}</div>
            <div>{overflowDates.join(', ')}</div>
          </div>
        ) : null}
        {recurring ? <div className="text-gray-500">{t('Edit recurring tasks in Logseq')}</div> : null}
      </div>
      <div className="flex flex-wrap gap-1">
        {!recurring ? (
          <Button
            size="small"
            onClick={() => openEditDialog({ kind: 'task', info: { type: 'edit', initialTaskData: task } })}
            disabled={saving}
          >
            {t(task.start ? 'Reschedule' : 'Schedule')}
          </Button>
        ) : null}
        {nativeOccurrence ? (
          <Button size="small" onClick={complete} loading={saving}>
            {t('Complete occurrence')}
          </Button>
        ) : null}
        <Button size="small" type="link" className="!px-0" onClick={openInLogseq}>
          {t('Open in Logseq')}
        </Button>
      </div>
    </article>
  )
}

export default function NeedsReview() {
  const { t } = useTranslation()
  const { overdue, overLimit, estimation, count } = useAtomValue(needsReviewAtom)
  const settings = useAtomValue(settingsAtom)
  const [selectedCategory, setSelectedCategory] = useState<string>()
  const defaultCategory = overdue.length
    ? 'rescheduling'
    : overLimit.length
    ? 'overload'
    : estimation.length
    ? 'estimation'
    : 'rescheduling'
  const emptyCategory = (description: string) => (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t(count ? description : 'No tasks need review')} />
  )
  const tabLabel = (label: string, count: number) => (
    <span className="text-xs">
      {t(label)} ({count})
    </span>
  )

  return (
    <section aria-label={t('Needs review')} className="h-full overflow-y-auto bg-gray-50 p-2 dark:bg-zinc-900">
      {settings.selectedFilters?.length ? (
        <p className="mb-2 text-xs text-gray-500">{t('Active Agenda filters apply')}</p>
      ) : null}
      <Tabs
        size="small"
        tabBarGutter={8}
        activeKey={selectedCategory ?? defaultCategory}
        onChange={setSelectedCategory}
        items={[
          {
            key: 'rescheduling',
            label: tabLabel('Rescheduling', overdue.length),
            children: overdue.length ? (
              <div className="space-y-2">
                {overdue.map(({ task, reasons }) => (
                  <ReviewTask key={task.id} task={task} reasons={reasons} />
                ))}
              </div>
            ) : (
              emptyCategory('No tasks need rescheduling')
            ),
          },
          {
            key: 'overload',
            label: tabLabel('Overload', overLimit.length),
            children: overLimit.length ? (
              <div className="space-y-2">
                {overLimit.map(({ task, dates }) => (
                  <ReviewTask key={task.id} task={task} overflowDates={dates} />
                ))}
              </div>
            ) : (
              emptyCategory('No overloaded tasks')
            ),
          },
          {
            key: 'estimation',
            label: tabLabel('Estimation', estimation.length),
            children: estimation.length ? (
              <div className="space-y-2">
                {estimation.map((task) => (
                  <EstimationTask key={task.id} task={task} onSaveStart={() => setSelectedCategory('estimation')} />
                ))}
              </div>
            ) : (
              emptyCategory('No tasks need estimation')
            ),
          },
        ]}
      />
    </section>
  )
}
