import { Button, DatePicker, InputNumber } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { validateSessions, type PlannedSession } from '@/Agenda3/helpers/taskSessions'
import TimeSelect from '@/components/TaskModal/components/TimeSelect'

export default function Sessions({
  value,
  onChange,
  duration = 30,
  disabled,
  repeating,
  selectedId,
  open,
}: {
  value: PlannedSession[]
  onChange: (value: PlannedSession[], typing?: boolean) => void
  duration?: number
  disabled?: boolean
  repeating?: boolean
  selectedId?: string
  open?: boolean
}) {
  const { t } = useTranslation()
  const selected = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) selected.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open, selectedId])
  let error: string | undefined
  try {
    validateSessions(value)
  } catch (err) {
    error = (err as Error).message
  }
  const change = (id: string, update: Partial<PlannedSession>, typing?: boolean) =>
    onChange(
      value.map((session) => (session.id === id ? { ...session, ...update } : session)),
      typing,
    )
  const add = () => {
    const last = [...value].sort((a, b) => b.start.valueOf() - a.start.valueOf())[0]
    const start = last
      ? last.end.add(1, 'hour')
      : dayjs()
          .second(0)
          .millisecond(0)
          .add(15 - (dayjs().minute() % 15), 'minute')
    const minutes = last ? last.end.diff(last.start, 'minute') : duration
    onChange([...value, { id: crypto.randomUUID(), start, end: start.add(minutes, 'minute') }])
  }
  return (
    <section className="my-3" aria-label={t('Sessions')}>
      <div className="mb-1 flex items-center justify-between">
        <span>{t('Sessions')}</span>
        <Button size="small" disabled={disabled} onClick={add}>
          {t('Add session')}
        </Button>
      </div>
      <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
        {t(
          repeating
            ? 'Each session repeats as part of this task’s schedule.'
            : 'Sessions manage this task’s schedule. Each box can be moved separately.',
        )}
      </p>
      {value.map((session, index) => (
        <div
          key={session.id}
          ref={session.id === selectedId ? selected : undefined}
          className={`my-2 flex flex-wrap items-center gap-2 rounded p-1 ${
            session.id === selectedId ? 'ring-1 ring-blue-500' : ''
          }`}
        >
          <DatePicker
            aria-label={`${t('Session start')} ${index + 1}`}
            format="YYYY-MM-DD"
            value={session.start}
            allowClear={false}
            disabled={disabled}
            onChange={(date) => {
              if (!date) return
              const start = date
                .hour(session.start.hour())
                .minute(session.start.minute())
                .second(session.start.second())
                .millisecond(session.start.millisecond())
              change(session.id, { start, end: start.add(session.end.diff(session.start, 'minute'), 'minute') })
            }}
          />
          <TimeSelect
            aria-label={`${t('Session time')} ${index + 1}`}
            style={{ width: 90 }}
            value={session.start.format('HH:mm')}
            allowClear={false}
            disabled={disabled}
            onChange={(time) => {
              if (!time) return
              const [hours, minutes] = time.split(':').map(Number)
              const start = session.start.hour(hours).minute(minutes)
              change(session.id, { start, end: start.add(session.end.diff(session.start, 'minute'), 'minute') })
            }}
          />
          <InputNumber
            aria-label={`${t('Session duration')} ${index + 1}`}
            className="w-[110px]"
            min={1}
            precision={0}
            addonAfter="min"
            value={session.end.diff(session.start, 'minute')}
            disabled={disabled}
            onChange={(minutes) => {
              change(session.id, { end: session.start.add(minutes ?? 0, 'minute') }, true)
            }}
          />
          <Button
            size="small"
            danger
            disabled={disabled}
            onClick={() => onChange(value.filter((entry) => entry.id !== session.id))}
          >
            {t('Remove session')}
          </Button>
          {!session.end.isSame(session.start, 'day') ? (
            <span className="text-xs text-gray-500">{session.end.format('→ MMM D HH:mm')}</span>
          ) : null}
        </div>
      ))}
      {error ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {value.length ? (
        <p className="text-xs text-gray-500">
          {t('Planned time')}: {value.reduce((total, session) => total + session.end.diff(session.start, 'minute'), 0)}{' '}
          min
        </p>
      ) : null}
    </section>
  )
}
