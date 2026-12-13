import type { EventInput } from '@fullcalendar/core'

import type { getWorkingHours } from '@/Agenda3/helpers/workingHours'

import s from './blockedPeriod.module.less'

export function getBlockedPeriodEvents(hours: ReturnType<typeof getWorkingHours>): EventInput[] {
  return (hours?.blockedPeriods ?? []).map(({ day, start, end, label }) => ({
    title: label,
    daysOfWeek: [day],
    startTime: start,
    endTime: end,
    display: 'background',
    backgroundColor: 'transparent',
    classNames: [s.blockedPeriod],
    editable: false,
  }))
}

export function BlockedPeriodLabel({ title }: { title: string }) {
  if (!title) return null
  return (
    <span className="block truncate px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{title}</span>
  )
}
