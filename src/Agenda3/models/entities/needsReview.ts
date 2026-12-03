import dayjs from 'dayjs'
import { atom, type Getter } from 'jotai'

import { getDailyTaskOverflow, type DailyTaskOverflow } from '@/Agenda3/helpers/dailyTaskLimit'
import { classifyNeedsReview } from '@/Agenda3/helpers/needsReview'
import type { AgendaEntity } from '@/types/entity'

import { dateViewAtom } from '../dateView'
import { getDailyTaskLimit, settingsAtom } from '../settings'
import { agendaEntitiesAtom } from './entities'

export const reviewDayAtom = atom(dayjs().format('YYYY-MM-DD'))
export const timeBoxDayAtom = atom<string | undefined>(undefined)

const noOverflow: DailyTaskOverflow = new Map()
function createDailyTaskOverflowAtom(getTasks: (get: Getter) => readonly AgendaEntity[]) {
  return atom((get) => {
    const settings = get(settingsAtom)
    if (settings.general?.dailyTaskLimitEnabled !== true) return noOverflow

    const timeBoxDay = get(timeBoxDayAtom)
    const { days } = get(dateViewAtom)
    return getDailyTaskOverflow(
      getTasks(get),
      getDailyTaskLimit(settings.general.dailyTaskLimit),
      dayjs(get(reviewDayAtom)),
      timeBoxDay ? [...days, dayjs(timeBoxDay)] : days,
      settings.viewOptions?.showFirstEventInCycleOnly,
    )
  })
}

export const dailyTaskOverflowAtom = createDailyTaskOverflowAtom((get) => get(agendaEntitiesAtom))
const reviewCategoriesAtom = atom((get) => classifyNeedsReview(get(agendaEntitiesAtom), dayjs(get(reviewDayAtom))))
const reviewOverflowAtom = createDailyTaskOverflowAtom((get) => get(reviewCategoriesAtom).plannedTasks)

export const needsReviewAtom = atom((get) => {
  const { overdue, estimation, plannedTasks } = get(reviewCategoriesAtom)
  const overflow = get(reviewOverflowAtom)

  const overLimit = overflow.size
    ? plannedTasks
        .flatMap((task) => {
          const dates = overflow.get(task.id)
          return dates ? [{ task, dates }] : []
        })
        .sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.task.id.localeCompare(b.task.id))
    : []
  const count = new Set([...overdue.map(({ task }) => task.id), ...overflow.keys(), ...estimation.map(({ id }) => id)])
    .size
  return { overdue, overLimit, estimation, count }
})
