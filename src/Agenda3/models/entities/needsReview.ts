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

const reviewCategoriesAtom = atom((get) => classifyNeedsReview(get(agendaEntitiesAtom), dayjs(get(reviewDayAtom))))

export const needsReviewAtom = atom((get) => {
  const { overdue, estimation } = get(reviewCategoriesAtom)
  const overflow = get(dailyTaskOverflowAtom)

  const overLimitById = new Map<string, { task: AgendaEntity; dates: readonly string[] }>()
  if (overflow.size) {
    for (const task of get(agendaEntitiesAtom)) {
      const dates = overflow.get(task.id)
      if (!dates || overLimitById.has(task.id) || task.status !== 'todo' || task.objective || task.recurringPast)
        continue
      overLimitById.set(task.id, { task, dates })
    }
  }
  const overLimit = [...overLimitById.values()].sort(
    (a, b) => a.dates[0].localeCompare(b.dates[0]) || a.task.id.localeCompare(b.task.id),
  )
  const count = new Set([
    ...overdue.map(({ task }) => task.id),
    ...overLimitById.keys(),
    ...estimation.map(({ id }) => id),
  ]).size
  return { overdue, overLimit, estimation, count }
})
