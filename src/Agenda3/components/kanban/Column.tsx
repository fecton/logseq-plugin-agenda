import { Popover, Progress } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { KANBAN_MONTH_CARD_LIMIT, type KanbanDay } from '@/Agenda3/helpers/kanbanNoteGroups'
import { getDailyTimeTotals } from '@/Agenda3/helpers/taskTime'
import type { NoteGroupExpansion } from '@/Agenda3/hooks/useNoteGroupExpansion'
import type { AgendaEntity } from '@/types/entity'
import { cn } from '@/util/util'

import AddTaskCard from './AddTaskCard'
import ColumnTitle from './ColumnTitle'
import TaskDayList from './TaskDayList'

export type ColumnProps = {
  column: KanbanDay
  noteGroups: NoteGroupExpansion
  onMoveGroup?: (id: string, date: string) => Promise<void>
  accountingTasks?: AgendaEntity[]
  compact?: boolean
  muted?: boolean
}
export default function Column({
  column,
  noteGroups,
  onMoveGroup,
  accountingTasks = column.tasks,
  compact = false,
  muted = false,
}: ColumnProps) {
  const { t } = useTranslation()
  const { day, date, tasks, rows, previewRows } = column
  const [overflowOpen, setOverflowOpen] = useState(false)
  const overflowContent = useRef<HTMLElement>(null)
  const overflowButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (overflowOpen) overflowContent.current?.focus()
  }, [overflowOpen])
  const isToday = day.isSame(dayjs(), 'day')
  const doneCount = tasks.filter((task) => task.status === 'done').length
  const progressCount = tasks.filter((task) => task.status !== 'canceled').length
  const totals = getDailyTimeTotals(accountingTasks, date)
  const hiddenCount = tasks.length - KANBAN_MONTH_CARD_LIMIT
  return (
    <section
      aria-label={date}
      className={cn(
        'flex min-w-0 flex-col',
        compact ? 'min-h-[190px] border border-gray-200 p-2 dark:border-zinc-700' : 'h-full pt-2',
        { 'bg-gray-200/50 dark:bg-zinc-900/50': muted },
      )}
    >
      {compact ? (
        <div className="flex items-center justify-between text-sm">
          <time
            dateTime={date}
            className={cn('rounded px-1.5 py-0.5', {
              'bg-blue-600 text-white': isToday,
              'text-gray-500': muted && !isToday,
            })}
          >
            {day.format(day.date() === 1 ? 'MMM D' : 'D')}
          </time>
          <span className="text-xs text-gray-500">{tasks.length || ''}</span>
        </div>
      ) : (
        <>
          <ColumnTitle day={day} />
          {isToday ? (
            <Progress
              size="small"
              status="success"
              className="!m-0"
              showInfo={false}
              percent={progressCount ? (doneCount / progressCount) * 100 : 0}
            />
          ) : (
            <div className="h-[24px]" />
          )}
        </>
      )}
      <AddTaskCard
        isGray={doneCount === progressCount}
        day={day}
        actualTime={totals.actualMinutes}
        estimatedTime={totals.estimatedMinutes}
        compact={compact}
      />
      <TaskDayList
        day={day}
        rows={compact ? previewRows : rows}
        compact={compact}
        noteGroups={noteGroups}
        onMoveGroup={onMoveGroup}
      />
      {compact && hiddenCount > 0 ? (
        <Popover
          trigger="click"
          open={overflowOpen}
          onOpenChange={setOverflowOpen}
          destroyTooltipOnHide
          placement="right"
          title={day.format('ddd, D MMM YYYY')}
          content={
            <section
              ref={overflowContent}
              tabIndex={-1}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation()
                  setOverflowOpen(false)
                  overflowButton.current?.focus()
                }
              }}
              aria-label={t('All tasks for {{date}}', { date })}
              className="flex max-h-[60vh] w-[300px] flex-col overflow-y-auto"
            >
              <TaskDayList day={day} rows={rows} noteGroups={noteGroups} onMoveGroup={onMoveGroup} />
            </section>
          }
        >
          <button
            ref={overflowButton}
            type="button"
            aria-expanded={overflowOpen}
            className="mt-2 rounded px-1 text-left text-xs text-blue-700 hover:underline dark:text-blue-300"
          >
            {t('+{{count}} more', { count: hiddenCount })}
          </button>
        </Popover>
      ) : null}
    </section>
  )
}
