import { ChevronRight, GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { getSourceNoteLabel } from '@/Agenda3/helpers/sourceNote'
import type { AgendaProject } from '@/types/project'
import { cn } from '@/util/util'

export default function NoteGroupButton({
  project,
  taskCount,
  expanded,
  overDailyLimit,
  canDrag = false,
  onToggle,
  className,
}: {
  project: AgendaProject
  taskCount: number
  expanded: boolean
  overDailyLimit: boolean
  canDrag?: boolean
  onToggle: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const label = getSourceNoteLabel(project, t('Journal'))
  const groupLabel = t('{{note}} ({{count}} tasks)', { note: label, count: taskCount })
  const accessibleLabel = overDailyLimit ? `${groupLabel} · ${t('Daily task limit exceeded')}` : groupLabel
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={accessibleLabel}
      title={canDrag ? `${accessibleLabel} · ${t('Drag to move group')}` : overDailyLimit ? accessibleLabel : label}
      className={cn(
        `flex w-full min-w-0 items-center gap-1 text-left font-semibold focus-visible:outline focus-visible:outline-1
        focus-visible:-outline-offset-1`,
        canDrag && 'cursor-grab select-none active:cursor-grabbing',
        className,
      )}
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
    >
      <ChevronRight className={cn('h-3 w-3 shrink-0', { 'rotate-90': expanded })} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span>{taskCount}</span>
      {canDrag && <GripVertical className="h-3 w-3 shrink-0" aria-hidden />}
    </button>
  )
}
