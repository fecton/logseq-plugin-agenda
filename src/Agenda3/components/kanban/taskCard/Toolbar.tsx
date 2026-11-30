import { Tooltip } from 'antd'
import dayjs from 'dayjs'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { CgSandClock } from 'react-icons/cg'
import { GoGoal } from 'react-icons/go'
import { IoIosCheckmarkCircle, IoIosCheckmarkCircleOutline } from 'react-icons/io'
import { IoRepeatOutline } from 'react-icons/io5'

import { minutesToHHmm } from '@/Agenda3/helpers/fullCalendar'
import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { getTaskTimeTotals } from '@/Agenda3/helpers/taskTime'
import { getDaysBetween } from '@/Agenda3/helpers/util'
import { logseqAtom } from '@/Agenda3/models/logseq'
import type { AgendaEntity } from '@/types/entity'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'
import { cn } from '@/util/util'

import TaskPriorityBadge from '../../TaskPriorityBadge'
import TaskSizeBadge from '../../TaskSizeBadge'
import TaskTimeBadges from '../../TaskTimeBadges'
import LogseqLogo from '../../icons/LogseqLogo'

const Toolbar = ({
  task,
  groupType,
  onClickMark,
  completeOccurrence = false,
  compact = false,
  overDailyLimit = false,
}: {
  task: AgendaTaskWithStartOrDeadline
  groupType: 'page' | 'filter'
  compact?: boolean
  onClickMark?: (event: React.MouseEvent<HTMLButtonElement>, task: AgendaEntity, status: AgendaEntity['status']) => void
  completeOccurrence?: boolean
  overDailyLimit?: boolean
}) => {
  const { currentGraph } = useAtomValue(logseqAtom)
  const { t } = useTranslation()
  const displayedStart = task.daySessionStart ?? task.start

  return (
    <div className="flex flex-wrap items-center justify-between gap-1">
      <div className="flex items-center gap-1">
        {/* Check Marker */}
        {onClickMark ? (
          <button
            type="button"
            aria-label={t(
              completeOccurrence ? 'Complete occurrence' : task.status === 'done' ? 'Mark unfinished' : 'Mark done',
            )}
            className={cn('text-xl', overDailyLimit ? 'text-red-100' : 'text-gray-500 dark:text-gray-300')}
            onClick={(e) => onClickMark(e, task, task.status === 'done' ? 'todo' : 'done')}
          >
            {task.status === 'done' ? <IoIosCheckmarkCircle /> : <IoIosCheckmarkCircleOutline />}
          </button>
        ) : task.status === 'done' ? (
          <IoIosCheckmarkCircle className="text-xl text-gray-500 dark:text-gray-300" aria-hidden />
        ) : null}
        {/* Timer */}
        {task.allDay || !task.start ? null : (
          <span
            className="rounded px-1 py-0.5 text-[10px] text-white opacity-70"
            style={{
              backgroundColor: groupType === 'page' ? task.project.bgColor : task?.filters?.[0]?.color,
            }}
          >
            {displayedStart?.format('HH:mm')}
          </span>
        )}
        {/* Recurring icon */}
        {task.rrule || task.recurrence || task.recurringPast ? <IoRepeatOutline className="text-gray-300" /> : null}
        {/* Objective icon */}
        {task.bindObjective ? (
          <Tooltip title={task.bindObjective.title}>
            <GoGoal className="text-gray-300" />
          </Tooltip>
        ) : null}
        {/* Deadline icon */}
        {task.deadline ? (
          <div
            className={cn(
              'flex items-center rounded bg-zinc-500/10 px-1 py-0.5 text-[10px] font-normal text-zinc-400 dark:bg-white/20',
              overDailyLimit && 'bg-white/20 text-red-100',
            )}
          >
            <CgSandClock className="text-[10px]" />
            <span>{getDaysBetween(dayjs(), task.deadline.value)}</span>
          </div>
        ) : null}
        {/* Logseq icon */}
        <div
          className="cursor-pointer text-gray-300 opacity-0 transition-opacity group-hover/card:opacity-100 dark:text-gray-400"
          onClick={(e) => {
            e.stopPropagation()
            navToLogseqBlock(task, currentGraph)
          }}
        >
          <LogseqLogo />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {task.daySessionCount ? (
          <span className={cn('text-[10px]', overDailyLimit ? 'text-red-100' : 'text-gray-500 dark:text-gray-300')}>
            {task.daySessionCount} {task.daySessionCount === 1 ? 'session' : 'sessions'}
            {' · '}
            {minutesToHHmm(task.dayPlannedMinutes)}
          </span>
        ) : null}
        <TaskPriorityBadge priority={task.priority} showEmpty compact={compact} />
        <TaskSizeBadge
          size={task.size}
          showEmpty
          className="rounded bg-gray-100 px-1 py-0.5 text-gray-600 dark:bg-zinc-800 dark:text-gray-200"
        />
        <TaskTimeBadges
          estimatedTime={task.estimatedTime}
          actualTime={getTaskTimeTotals(task).actualMinutes}
          repeating={Boolean(task.recurrence)}
        />
      </div>
    </div>
  )
}

export default Toolbar
