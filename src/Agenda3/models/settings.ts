import { atom } from 'jotai'

import type { DateView } from '@/Agenda3/helpers/dateViews'

export type Language = 'en' | 'zh-CN'
export type Settings = {
  isInitialized: boolean
  general?: {
    notifyOnTaskEnd?: boolean
    useJournalDayAsSchedule?: boolean
    dailyTaskLimitEnabled?: boolean
    dailyTaskLimit?: number
    language?: Language
    startOfWeek?: number
  }
  ics?: {
    repo?: string
    token?: string
  }
  viewOptions?: {
    dateRange?: DateView
    hideCompleted?: boolean
    showFirstEventInCycleOnly?: boolean
    showTimeLog?: boolean
  }
  timeBoxWorkingHours?: string
  filters?: Filter[]
  selectedFilters?: string[]
  experimental?: {
    objective?: boolean
  }
}
export const DEFAULT_DAILY_TASK_LIMIT = 5
export const DEFAULT_SETTINGS = {
  isInitialized: false,
  general: {
    language: 'en',
    startOfWeek: 1,
    notifyOnTaskEnd: false,
    dailyTaskLimitEnabled: false,
    dailyTaskLimit: DEFAULT_DAILY_TASK_LIMIT,
  },
  viewOptions: { showTimeLog: false },
} satisfies Settings
export const settingsAtom = atom<Settings>(DEFAULT_SETTINGS)

export const isValidDailyTaskLimit = (value?: number): value is number =>
  value !== undefined && Number.isSafeInteger(value) && value > 0

export const getDailyTaskLimit = (value?: number) => (isValidDailyTaskLimit(value) ? value : DEFAULT_DAILY_TASK_LIMIT)

export type Filter = {
  id: string
  name: string
  query: string
  color: string
}
