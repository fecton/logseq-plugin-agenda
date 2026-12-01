import { Dropdown, message } from 'antd'
import { useAtomValue, useSetAtom } from 'jotai'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BsArchive } from 'react-icons/bs'
import { IoIosCheckmarkCircleOutline } from 'react-icons/io'
import { RiDeleteBin4Line } from 'react-icons/ri'
import { VscDebugConsole } from 'react-icons/vsc'

import { minutesToHHmm } from '@/Agenda3/helpers/fullCalendar'
import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { getNativeOccurrence, isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import { nextSessionDuration } from '@/Agenda3/helpers/taskSessions'
import { getTaskMarker } from '@/Agenda3/helpers/taskStatus'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { openEditDialogAtom } from '@/Agenda3/models/editDialog'
import { logseqAtom } from '@/Agenda3/models/logseq'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'
import type { TaskMarker } from '@/types/taskStatus'
import { cn } from '@/util/util'

import Group from '../../Group'
import TaskStatusBadge from '../../TaskStatusBadge'
import TaskStatusMenu from '../../TaskStatusMenu'
import Toolbar from './Toolbar'
import styles from './taskCard.module.less'

const TaskCard = ({
  task,
  compact = false,
  overDailyLimit = false,
}: {
  task: AgendaTaskWithStartOrDeadline
  compact?: boolean
  overDailyLimit?: boolean
}) => {
  const { t } = useTranslation()
  const currentGraph = useAtomValue(logseqAtom).currentGraph
  const settings = useAtomValue(settingsAtom)
  const groupType = settings.selectedFilters?.length ? 'filter' : 'page'

  const openEditDialog = useSetAtom(openEditDialogAtom)

  const marker = getTaskMarker(task)
  const isLogseqRepeat = isLogseqRepeating(task)
  const canMove = !isLogseqRepeat && !task.recurringPast && !task.recurrence && !task.recurrenceError
  const isMultipleDays = task.allDay && task.end
  const noStart = !task.start
  const estimatedTime = nextSessionDuration(task)
  const nativeOccurrence = getNativeOccurrence(task, task.start)
  const readOnlyOccurrence = task.recurringPast || (isLogseqRepeat && !nativeOccurrence)
  const [savingStatus, setSavingStatus] = useState(false)

  const { updateEntity, deleteEntity } = useAgendaEntities()

  const changeStatus = async (status: TaskMarker, source: HTMLButtonElement) => {
    setSavingStatus(true)
    try {
      await updateEntity({
        type: 'task-status',
        id: task.id,
        data: status,
        completionSource: source,
        ...(nativeOccurrence && { nativeOccurrence }),
      })
    } catch (error) {
      message.error(t(error instanceof Error ? error.message : 'Could not update task. Please try again.'))
    } finally {
      setSavingStatus(false)
    }
  }
  const statusControl =
    isLogseqRepeat || readOnlyOccurrence ? (
      <>
        <TaskStatusBadge marker={marker} />
        {nativeOccurrence && (
          <button
            type="button"
            aria-label={t('Complete occurrence')}
            title={t('Complete occurrence')}
            className={cn('text-xl', overDailyLimit ? 'text-red-100' : 'text-gray-500 dark:text-gray-300')}
            disabled={savingStatus}
            onClick={(event) => {
              event.stopPropagation()
              void changeStatus('DONE', event.currentTarget)
            }}
          >
            <IoIosCheckmarkCircleOutline />
          </button>
        )}
      </>
    ) : (
      <TaskStatusMenu marker={marker} disabled={savingStatus} onChange={changeStatus} />
    )
  const onDeleteTask = async (taskId: string) => {
    deleteEntity(taskId)
  }
  const onRemoveDate = async (taskId: string) => {
    updateEntity({ type: 'task-remove-date', id: taskId, data: null })
  }
  const onClickTask = (e: React.MouseEvent, task: AgendaTaskWithStartOrDeadline) => {
    if (e.ctrlKey) {
      navToLogseqBlock(task, currentGraph)
      console.log(task)
    } else {
      openEditDialog({ kind: 'task', info: { type: 'edit', initialTaskData: task } })
    }
    e.stopPropagation()
  }

  return (
    <div
      className={cn(
        'group/card cursor-pointer whitespace-pre-wrap rounded-md bg-white p-2 hover:shadow dark:bg-zinc-700',
        {
          'bg-[#edeef0] opacity-80 dark:bg-[#2f2f33]': task.status === 'done',
          'task-over-daily-limit bg-red-900 text-white dark:bg-red-900': overDailyLimit,
          'p-1.5 text-xs': compact,
          // 循环任务及多天任务不能拖拽
          'droppable-task-element': canMove && !isMultipleDays && !noStart,
        },
        overDailyLimit && styles.dailyLimitCrosshatch,
      )}
      data-event={JSON.stringify({
        id: task.id,
        title: task.showTitle,
        duration: minutesToHHmm(estimatedTime),
        color: groupType === 'page' ? task.project.bgColor : task?.filters?.[0]?.color,
      })}
      data-id={task.id}
      data-session-day={task.sessionDay}
    >
      <Dropdown
        trigger={['contextMenu']}
        menu={{
          items: [
            import.meta.env.DEV
              ? {
                  key: 'console',
                  label: 'Console task',
                  icon: <VscDebugConsole className="!text-base" />,
                }
              : null,
            !canMove || marker === 'CANCELED' || task.project.isJournal
              ? null
              : {
                  key: 'backlog',
                  label: 'Move to backlog',
                  icon: <BsArchive className="!text-sm" />,
                },
            readOnlyOccurrence
              ? null
              : {
                  key: 'delete',
                  label: 'Delete task',
                  danger: true,
                  icon: <RiDeleteBin4Line className="!text-base" />,
                },
          ],
          onClick: ({ key }) => {
            if (key === 'delete') onDeleteTask(task.id)
            if (key === 'backlog') onRemoveDate(task.id)
            if (key === 'console') console.log(task)
          },
        }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label={overDailyLimit ? `${task.title} · ${t('Daily task limit exceeded')}` : task.title}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault()
              openEditDialog({ kind: 'task', info: { type: 'edit', initialTaskData: task } })
            }
          }}
          onClick={(e) => {
            onClickTask(e, task)
          }}
        >
          {/* ========= Toolbar ========= */}
          <Toolbar
            task={task}
            groupType={groupType}
            statusControl={statusControl}
            compact={compact}
            overDailyLimit={overDailyLimit}
          />

          {/* ========= Title ========= */}
          <div
            className={cn('my-0.5 select-none break-words text-gray-600 dark:text-gray-100', {
              'line-through': marker === 'DONE' || marker === 'CANCELED',
              'line-clamp-2': compact,
              'text-white dark:text-white': overDailyLimit,
            })}
          >
            {task.showTitle}
          </div>

          {/* ========= Group(page or filter) Name ========= */}
          {!compact && <Group task={task} type={groupType} className={overDailyLimit ? 'text-red-100' : undefined} />}
        </div>
      </Dropdown>
    </div>
  )
}

export default TaskCard
