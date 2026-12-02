import dayjs from 'dayjs'
import { expect, test } from 'vitest'

import '@/register/dayjs'
import type { AgendaEntity } from '@/types/entity'

import { getDailyTaskOverflow } from '../dailyTaskLimit'

const today = dayjs('2026-11-30')
const date = (offset: number) => today.add(offset, 'day').format('YYYY-MM-DD')
const task = (id: string, fields: Partial<AgendaEntity> = {}) =>
  ({ id, status: 'todo', allDay: true, title: id, showTitle: id, ...fields } as AgendaEntity)
const session = (id: string, day: number, hour: number) => ({
  id,
  start: today.add(day, 'day').hour(hour),
  end: today.add(day, 'day').hour(hour + 1),
})

test('keeps the highest priorities and source-order ties, one slot per unfinished dated task per day', () => {
  const first = session('am', 0, 9)
  const entities = [
    task('sessions', { allDay: false, start: first.start, sessions: [first, session('pm', 0, 14)] }),
    task('same priority', { start: today, priority: 'medium' }),
    task('deadline only', { deadline: { value: today, allDay: true }, priority: 'high' }),
    task('range', { start: today.add(1, 'day'), end: today.add(2, 'day') }),
    task('last day', { start: today.add(2, 'day'), priority: 'low' }),
    task('unassigned', { priority: 'blocker' }),
    task('done', { start: today, status: 'done', priority: 'blocker' }),
    task('history', { start: today, recurringPast: true, priority: 'blocker' }),
    task('objective', { start: today, objective: { type: 'week', year: 2026, number: 49 } }),
    task('sessions', { start: today, priority: 'blocker' }),
  ]

  expect([...getDailyTaskOverflow(entities, 2, today, [])]).toEqual([['same priority', [date(0)]]])
  expect([...getDailyTaskOverflow(entities, 1, today, [])]).toEqual([
    ['sessions', [date(0)]],
    ['same priority', [date(0)]],
    ['last day', [date(2)]],
  ])
  expect(getDailyTaskOverflow(entities, 3, today, []).size).toBe(0)
})

test('uses progress to break priority ties when assigning daily slots', () => {
  const entities = [
    task('medium-todo', { start: today, priority: 'medium' }),
    task('medium-doing', { start: today, rawBlock: { marker: 'DOING' } as AgendaEntity['rawBlock'] }),
    task('high-todo', { start: today, priority: 'high' }),
  ]

  expect([...getDailyTaskOverflow(entities, 2, today, [])]).toEqual([['medium-todo', [date(0)]]])
})

test('checks recurring assignments within the rolling, one-time and visible dates', () => {
  const base = session('series', -3, 9)
  const series = task('series', {
    start: base.start,
    allDay: false,
    sessions: [base],
    recurrence: { frequency: 'day', interval: 1, end: { type: 'never' } },
  })
  const native = task('native', {
    start: base.start,
    allDay: false,
    rrule: { freq: 'daily', interval: 1, dtstart: base.start.format() },
  })
  const entities = [native, series, task('one-time', { start: today.add(45, 'day'), priority: 'blocker' })]
  const visible = [today.add(60, 'day')]
  const overflow = getDailyTaskOverflow(entities, 1, today, visible)
  expect(overflow.get('series')).toEqual([...Array.from({ length: 30 }, (_, day) => date(day)), date(45), date(60)])
  expect(overflow.get('native')).toEqual([date(45)])
  expect(getDailyTaskOverflow(entities, 1, today, visible, true).size).toBe(0)
})

test('all-day native repeats stay on their calendar dates after a daylight-saving transition', () => {
  const recurring = task('native', {
    start: dayjs('2026-10-20'),
    rrule: { freq: 'daily', interval: 2, dtstart: '2026-10-20' },
  })
  const scheduled = task('one-time', { start: dayjs('2026-10-26'), priority: 'high' })
  const overflow = getDailyTaskOverflow([recurring, scheduled], 1, dayjs('2026-10-25'), [])
  expect(overflow.get('native')).toEqual(['2026-10-26'])
})
