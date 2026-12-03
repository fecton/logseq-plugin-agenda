import type { EventContentArg } from '@fullcalendar/core'
import dayjs from 'dayjs'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { CgSandClock } from 'react-icons/cg'

import { getTaskMarker } from '@/Agenda3/helpers/taskStatus'
import { getDaysBetween } from '@/Agenda3/helpers/util'
import type { AgendaEntity } from '@/types/entity'
import { cn } from '@/util/util'

import TaskPriorityBadge from '../TaskPriorityBadge'
import TaskSizeBadge from '../TaskSizeBadge'
import TaskStatusBadge from '../TaskStatusBadge'

const TheCalendarEvent = ({
  info,
  noteLabel,
  overDailyLimit = false,
}: {
  info: EventContentArg
  noteLabel?: string
  overDailyLimit?: boolean
}) => {
  const { t } = useTranslation()
  const taskData = info.event.extendedProps
  const showTitle = `${taskData.eventKind === 'time-log' ? 'Actual · ' : ''}${
    taskData?.id ? taskData.showTitle : info.event.title
  }`
  const overflowLabel = overDailyLimit ? t('Daily task limit exceeded') : undefined
  const tooltip = [showTitle, noteLabel, overflowLabel].filter(Boolean).join(' · ')
  const sourceNote = noteLabel && (
    <span className="max-w-[35%] truncate rounded bg-black/10 px-0.5 text-[0.85em] font-normal">{noteLabel}</span>
  )
  const isShowTimeText = info.event.allDay === false && dayjs(info.event.end).diff(info.event.start, 'minute') > 50
  const isSmallHeight = info.event.allDay === false && dayjs(info.event.end).diff(info.event.start, 'minute') <= 20
  const marker = taskData.status ? getTaskMarker(taskData as AgendaEntity) : undefined
  const isClosed = marker === 'DONE' || marker === 'CANCELED'
  // 是否有截止时间
  const isHasDeadline = taskData?.deadline
  // 距离截止时间还剩多少天, 正数正常显示，负数显示为0
  const daysToDeadline = getDaysBetween(dayjs(), dayjs(taskData?.deadline?.value))
  // 是否显示距离截止时间剩余天数
  const isShowDeadline = isHasDeadline && !isClosed
  let element: React.ReactNode | null = null
  switch (info.view.type) {
    case 'dayGridMonth':
    case 'dayGridWeek':
      element = (
        <div
          className={cn('relative flex w-full cursor-pointer items-center gap-1 px-0.5', {
            'font-semibold': !isClosed,
          })}
          title={tooltip}
        >
          {info.event.allDay ? null : (
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: overDailyLimit ? 'currentColor' : info.event.backgroundColor }}
            />
          )}
          {marker && <TaskStatusBadge marker={marker} compact />}
          <span className={cn('flex-1 truncate', isClosed && 'line-through opacity-60')}>{showTitle}</span>
          {sourceNote}
          {overflowLabel && <span className="sr-only">{overflowLabel}</span>}
          <TaskPriorityBadge priority={taskData?.priority} compact />
          <TaskSizeBadge size={taskData?.size} />
          {isShowDeadline ? (
            <DeadlineNumber
              daysToDeadline={daysToDeadline}
              className={cn({ 'text-zinc-100': !info.event.allDay })}
              style={info.event.allDay ? {} : { backgroundColor: info.event.backgroundColor }}
            />
          ) : null}
        </div>
      )
      break
    case 'timeGridWeek':
    case 'timeGridDay':
    case 'timeGridThreeDays':
    case 'timeGridWorkWeek':
      element = (
        <div
          className={cn('relative h-full cursor-pointer', { 'pr-6': isShowDeadline })}
          title={noteLabel || overflowLabel ? tooltip : undefined}
        >
          <div
            className={cn('flex items-center gap-1', {
              'font-semibold': !isClosed,
              'text-[10px]': isSmallHeight,
            })}
          >
            {marker && <TaskStatusBadge marker={marker} compact />}
            <span className={cn('min-w-0 flex-1 truncate', isClosed && 'line-through opacity-70')}>{showTitle}</span>
            {sourceNote}
            <TaskSizeBadge size={taskData?.size} />
            <TaskPriorityBadge priority={taskData?.priority} compact />
            {overflowLabel && <span className="sr-only">{overflowLabel}</span>}
          </div>
          {isShowTimeText ? <div className="text-xs text-gray-200">{info.timeText}</div> : null}
          {isShowDeadline ? (
            <DeadlineNumber daysToDeadline={daysToDeadline} className="absolute right-0 top-0.5" />
          ) : null}
        </div>
      )
      break
    default:
      element = null
  }
  return element
}

function DeadlineNumber({
  daysToDeadline,
  className,
  style,
}: {
  daysToDeadline: number
  className?: string
  style?: CSSProperties
}) {
  return (
    <div className={cn('flex items-center rounded bg-white/30 px-0.5 text-xs font-normal', className)} style={style}>
      <CgSandClock className="text-xs" />
      <span className="italic">{daysToDeadline}</span>
    </div>
  )
}

export default TheCalendarEvent
