import { useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useRef } from 'react'

import type { NoteGroupExpansion } from '@/Agenda3/hooks/useNoteGroupExpansion'
import { dateViewAtom } from '@/Agenda3/models/dateView'
import { moveNoteGroupAtom } from '@/Agenda3/models/entities/noteGroupMove'
import { calendarTasksAtom } from '@/Agenda3/models/entities/tasks'
import { kanbanDaysAtom } from '@/Agenda3/models/noteGroups'
import { settingsAtom } from '@/Agenda3/models/settings'
import type { AgendaTaskWithStartOrDeadline } from '@/types/task'

import Column from './Column'

export default function KanBan({ noteGroups }: { noteGroups: NoteGroupExpansion }) {
  const settings = useAtomValue(settingsAtom)
  const range = useAtomValue(dateViewAtom)
  const days = useAtomValue(kanbanDaysAtom)
  const moveNoteGroup = useSetAtom(moveNoteGroupAtom)
  const allTasks = useAtomValue(calendarTasksAtom)
  const container = useRef<HTMLDivElement>(null)
  const hideCompleted = settings.viewOptions?.hideCompleted
  const accountingTasks = allTasks.filter((task) => !hideCompleted || task.status === 'todo')
  const month = range.view === 'month'
  const visibleStart = range.visibleStart.valueOf()
  const onMoveGroup = async (id: string, to: string) => {
    const source = days.find(({ groups }) => groups.has(id))
    const group = source?.groups.get(id)
    if (!source || !group?.canMove) throw new Error('A task in this group changed. Refresh Agenda and try again.')
    await moveNoteGroup({ from: source.date, to, noteId: group.project.id, memberTaskIds: group.memberTaskIds })
  }
  useEffect(() => {
    container.current?.scrollTo?.({ left: 0, top: 0 })
  }, [range.view, visibleStart])
  return (
    <div ref={container} className="h-full overflow-auto pr-2" aria-label="Tasks date range">
      <div
        className={month ? 'grid min-w-[1120px] grid-cols-7' : 'grid h-full gap-4'}
        style={month ? undefined : { gridTemplateColumns: `repeat(${range.days.length}, minmax(265px, 1fr))` }}
      >
        {month &&
          range.days.slice(0, 7).map((day) => (
            <div
              key={day.day()}
              className="sticky top-0 z-10 border-b border-gray-200 bg-gray-100 px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
            >
              {day.format('ddd')}
            </div>
          ))}
        {days.map((column) => (
          <Column
            key={column.date}
            column={column}
            accountingTasks={accountingTasks}
            compact={month}
            muted={month && !column.day.isSame(range.start, 'month')}
            noteGroups={noteGroups}
            onMoveGroup={onMoveGroup}
          />
        ))}
      </div>
    </div>
  )
}
export type KanBanItem = AgendaTaskWithStartOrDeadline & { filtered?: boolean }
