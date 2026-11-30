import dayjs from 'dayjs'
import { atom } from 'jotai'

import { getDailyTaskOverflow, type DailyTaskOverflow } from '@/Agenda3/helpers/dailyTaskLimit'
import { classifyNeedsReview } from '@/Agenda3/helpers/needsReview'
import type { AgendaEntity } from '@/types/entity'

import { dateViewAtom } from '../dateView'
import { getDailyTaskLimit, settingsAtom } from '../settings'
import { agendaEntitiesAtom } from './entities'

export const reviewDayAtom = atom(dayjs().format('YYYY-MM-DD'))
export const timeBoxDayAtom = atom<string | undefined>(undefined)

const noOverflow: DailyTaskOverflow = new Map()
export const dailyTaskOverflowAtom = atom((get) => {
  const settings = get(settingsAtom)
  if (settings.general?.dailyTaskLimitEnabled !== true) return noOverflow

  const timeBoxDay = get(timeBoxDayAtom)
  const { days } = get(dateViewAtom)
  return getDailyTaskOverflow(
    get(agendaEntitiesAtom),
    getDailyTaskLimit(settings.general.dailyTaskLimit),
    dayjs(get(reviewDayAtom)),
    timeBoxDay ? [...days, dayjs(timeBoxDay)] : days,
    settings.viewOptions?.showFirstEventInCycleOnly,
  )
})

const overdueReviewAtom = atom((get) => classifyNeedsReview(get(agendaEntitiesAtom), dayjs(get(reviewDayAtom))))

export const needsReviewAtom = atom((get) => {
  const { overdue } = get(overdueReviewAtom)
  const overflow = get(dailyTaskOverflowAtom)
  const seen = new Set(overdue.map(({ task }) => task.id))
  const overLimit: { task: AgendaEntity; dates: readonly string[] }[] = []
  if (overflow.size) {
    for (const task of get(agendaEntitiesAtom)) {
      const dates = overflow.get(task.id)
      if (!dates || seen.has(task.id) || task.status !== 'todo' || task.objective || task.recurringPast) continue
      seen.add(task.id)
      overLimit.push({ task, dates })
    }
    overLimit.sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.task.id.localeCompare(b.task.id))
  }
  return { overdue, overflow, overLimit, count: seen.size }
})
