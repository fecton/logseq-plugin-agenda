import { Ban, CalendarDays, CheckCircle2, Circle, Hourglass, PlayCircle, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TaskMarker } from '@/types/taskStatus'
import { cn } from '@/util/util'

export const STATUS_STYLES = {
  TODO: { icon: Circle, color: 'bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300' },
  DOING: { icon: PlayCircle, color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' },
  LATER: { icon: CalendarDays, color: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300' },
  NOW: { icon: Zap, color: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300' },
  WAITING: { icon: Hourglass, color: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  DONE: { icon: CheckCircle2, color: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300' },
  CANCELED: { icon: Ban, color: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
}

export default function TaskStatusBadge({
  marker,
  compact = false,
  inheritColor = false,
  className,
}: {
  marker: TaskMarker
  compact?: boolean
  inheritColor?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { icon: Icon, color } = STATUS_STYLES[marker]
  const label = `${t('Status')}: ${t(marker)}`
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1 text-[10px] font-medium leading-4 no-underline',
        !inheritColor && color,
        className,
      )}
      role={compact ? 'img' : undefined}
      aria-label={label}
      title={label}
    >
      <Icon size={12} strokeWidth={2} aria-hidden="true" focusable="false" />
      {!compact && t(marker)}
    </span>
  )
}
