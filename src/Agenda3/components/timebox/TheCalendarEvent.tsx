import type { EventContentArg } from '@fullcalendar/core'
import { Dropdown, message } from 'antd'
import dayjs from 'dayjs'
import { useSetAtom } from 'jotai'
import { useTranslation } from 'react-i18next'
import { RiDeleteBin4Line, RiInboxUnarchiveLine } from 'react-icons/ri'

import { getNativeOccurrence, isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import { getTaskMarker } from '@/Agenda3/helpers/taskStatus'
import type { ScheduleValidator } from '@/Agenda3/helpers/workingHours'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { openEditDialogAtom } from '@/Agenda3/models/editDialog'
import type { CalendarEvent } from '@/types/fullcalendar'
import { cn } from '@/util/util'

import TaskPriorityBadge from '../TaskPriorityBadge'
import TaskSizeBadge from '../TaskSizeBadge'
import TaskStatusBadge from '../TaskStatusBadge'

const TheCalendarEvent = ({
  info,
  validateSchedule,
  overDailyLimit = false,
}: {
  info: EventContentArg
  validateSchedule?: ScheduleValidator
  overDailyLimit?: boolean
}) => {
  const { t } = useTranslation()
  const openEditDialog = useSetAtom(openEditDialogAtom)
  const { updateEntity, deleteEntity, entities } = useAgendaEntities()
  const onDeleteTask = async (taskId: string) => {
    deleteEntity(taskId)
  }
  const onRemoveTime = async () => {
    try {
      await updateEntity({
        type: 'task-session',
        id: savedTask.id,
        data: { type: 'remove', id: savedTask.sessionId! },
        ...(validateSchedule && { validateSchedule }),
      })
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not remove session.')
    }
  }
  const savedTask = info.event.extendedProps as CalendarEvent['extendedProps']
  // External drops render before the scheduled task is saved and reloaded.
  // Use the loaded entity for badges, but wait for full event data before editing.
  const taskData = savedTask.rawBlock ? savedTask : entities?.find((task) => task.id === info.event.id)
  const showTitle = `${savedTask.eventKind === 'time-log' ? 'Actual · ' : ''}${taskData?.showTitle ?? info.event.title}`
  const overflowLabel = overDailyLimit ? t('Daily task limit exceeded') : undefined
  const isShowTimeText = info.event.allDay === false && dayjs(info.event.end).diff(info.event.start, 'minute') > 20
  const isSmallHeight = info.event.allDay === false && dayjs(info.event.end).diff(info.event.start, 'minute') <= 10
  const marker = taskData && getTaskMarker(taskData)
  const isClosed = marker === 'DONE' || marker === 'CANCELED'
  const content = (
    <div className="h-full">
      <div
        className={cn('flex items-center gap-1', {
          'font-semibold': !isClosed,
          'text-[10px]': isSmallHeight,
        })}
        title={overflowLabel ? `${showTitle} · ${overflowLabel}` : showTitle}
      >
        {marker && <TaskStatusBadge marker={marker} compact />}
        <span className={cn('min-w-0 flex-1 truncate', isClosed && 'line-through opacity-60')}>{showTitle}</span>
        {overflowLabel && <span className="sr-only">{overflowLabel}</span>}
        <TaskPriorityBadge priority={taskData?.priority} compact showEmpty />
        <TaskSizeBadge size={taskData?.size} showEmpty className="rounded bg-black/20 px-1 text-white" />
      </div>
      {isShowTimeText ? <div className="text-xs text-gray-100">{info.timeText}</div> : null}
    </div>
  )
  if (!savedTask.rawBlock) return content
  const nativeSeries = isLogseqRepeating(savedTask)
  const occurrenceStart = info.event.start && savedTask.eventKind !== 'time-log' ? dayjs(info.event.start) : null
  const readOnlyOccurrence =
    savedTask.recurringPast || (nativeSeries && !getNativeOccurrence(savedTask, occurrenceStart))
  return (
    <span
      onClick={() =>
        openEditDialog({
          kind: 'task',
          validateSchedule,
          info: {
            type: 'edit',
            initialTaskData: savedTask,
            sessionId: savedTask.sessionId,
            ...(nativeSeries && { occurrenceStart }),
          },
        })
      }
    >
      <Dropdown
        trigger={['contextMenu']}
        menu={{
          items: [
            savedTask.eventKind === 'session'
              ? {
                  key: 'remove',
                  label: t(savedTask.recurrence ? 'Remove session from series' : 'Remove session'),
                  icon: <RiInboxUnarchiveLine className="!text-base" />,
                }
              : null,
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
            if (key === 'delete') onDeleteTask(savedTask.id)
            if (key === 'remove') void onRemoveTime()
          },
        }}
      >
        {content}
      </Dropdown>
    </span>
  )
}

export default TheCalendarEvent
