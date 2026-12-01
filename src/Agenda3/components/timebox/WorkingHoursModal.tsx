import { Button, Checkbox, Input, Modal, Select } from 'antd'
import { isEqual } from 'lodash-es'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { minutesToHHmm } from '@/Agenda3/helpers/fullCalendar'
import {
  ACTIVITY_PRESETS,
  WORKING_HOURS_PRESETS,
  blockedActivityError,
  workingHoursError,
  type BlockedActivity,
  type WorkingHoursSettings,
} from '@/Agenda3/helpers/workingHours'
import useAutosave, { AUTOSAVE_DELAY } from '@/Agenda3/hooks/useAutosave'

import AutosaveFeedback from '../modals/AutosaveFeedback'

const presetLabels = { daily: 'Daily', workdays: 'Workdays', weekends: 'Weekends', custom: 'Custom' } as const
const weekdays = [1, 2, 3, 4, 5, 6, 0]
const times = Array.from({ length: 97 }, (_, index) => {
  const time = minutesToHHmm(index * 15)
  return { value: time, label: time }
})
const startTimes = times.slice(0, -1)

function PeriodTimes({
  start,
  end,
  startLabel,
  endLabel,
  onChange,
}: {
  start: string
  end: string
  startLabel: string
  endLabel: string
  onChange: (field: 'start' | 'end', value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Select
        showSearch
        aria-label={startLabel}
        className="w-28"
        placeholder={t('Start time')}
        value={start || undefined}
        options={startTimes}
        onChange={(value) => onChange('start', value)}
      />
      <span aria-hidden>–</span>
      <Select
        showSearch
        aria-label={endLabel}
        className="w-28"
        placeholder={t('End time')}
        value={end || undefined}
        options={times}
        onChange={(value) => onChange('end', value)}
      />
      {end && end < start && <span className="text-xs text-gray-500 dark:text-gray-400">{t('Ends next day')}</span>}
    </>
  )
}

export default function WorkingHoursModal({
  initial,
  onSave,
  onClose,
}: {
  initial: WorkingHoursSettings
  onSave: (settings: WorkingHoursSettings) => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const [work, setWork] = useState(() => {
    const { blockedActivities, ...periods } = initial
    return periods
  })
  const [activities, setActivities] = useState(() => initial.blockedActivities.map((value, id) => ({ id, value })))
  const nextId = useRef(activities.length)
  const saved = useRef({
    work,
    activities: new Map(activities.map(({ id, value }) => [id, value])),
  })
  const autosave = useAutosave()
  const workError = work.enabled ? workingHoursError({ ...work, blockedActivities: [] }) : undefined

  const persist = (next: typeof saved.current) => {
    if (isEqual(saved.current, next)) return
    onSave({ ...next.work, blockedActivities: [...next.activities.values()] })
    saved.current = next
  }

  const updateWork = (next: typeof work) => {
    setWork(next)
    if (next.enabled && workingHoursError({ ...next, blockedActivities: [] })) {
      autosave.clear('work')
      return
    }
    autosave.change('work', () => {
      const last = saved.current
      persist({
        ...last,
        work: next.enabled ? next : { ...last.work, enabled: false },
      })
    })
  }
  const weekdayFormat = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'UTC' })
  const weekdayOptions = weekdays.map((value, index) => ({
    label: weekdayFormat.format(new Date(Date.UTC(2024, 0, index + 1))),
    value,
  }))
  const updateRange = (index: number, field: 'start' | 'end', value: string) =>
    updateWork({
      ...work,
      ranges: work.ranges.map((range, row) => (row === index ? { ...range, [field]: value } : range)),
    })

  const updateActivity = (id: number, update: Partial<BlockedActivity>, delay = 0) => {
    const previous = activities.find((row) => row.id === id)
    if (!previous) return
    const value = { ...previous.value, ...update }
    setActivities(activities.map((row) => (row.id === id ? { id, value } : row)))
    const key = String(id)
    if (blockedActivityError(value)) {
      autosave.clear(key)
      return
    }
    saveActivity(id, { ...value, name: value.name.trim() }, delay)
  }
  const saveActivity = (id: number, value?: BlockedActivity, delay = 0) => {
    autosave.change(
      String(id),
      () => {
        const next = new Map(saved.current.activities)
        if (value) next.set(id, value)
        else next.delete(id)
        const ordered = new Map([...next].sort(([first], [second]) => first - second))
        persist({ ...saved.current, activities: ordered })
      },
      delay,
    )
  }
  const close = async () => {
    if (await autosave.flush()) onClose()
  }

  return (
    <Modal
      open
      title={t('Working hours')}
      width={580}
      footer={<Button onClick={close}>{t('Close')}</Button>}
      onCancel={close}
    >
      <div className="max-h-[64vh] overflow-y-auto px-1">
        <Checkbox checked={work.enabled} onChange={(event) => updateWork({ ...work, enabled: event.target.checked })}>
          {t('Limit scheduling to work periods')}
        </Checkbox>
        {work.enabled && (
          <section aria-label={t('Work periods')} className="mt-4 space-y-4">
            {workError && (
              <p role="alert" className="text-red-600 dark:text-red-400">
                {t(workError)}
              </p>
            )}
            <div>
              <Select
                aria-label={t('Working days')}
                className="w-full"
                value={work.preset}
                options={WORKING_HOURS_PRESETS.map((value) => ({ value, label: t(presetLabels[value]) }))}
                onChange={(preset) => updateWork({ ...work, preset })}
              />
              {work.preset === 'custom' && (
                <Checkbox.Group
                  className="mt-3"
                  aria-label={t('Working days')}
                  value={work.customDays}
                  options={weekdayOptions}
                  onChange={(days) => updateWork({ ...work, customDays: days.map(Number) })}
                />
              )}
            </div>
            <div className="space-y-2">
              {work.ranges.map(({ start, end }, index) => (
                <div className="flex flex-wrap items-center gap-2" key={index}>
                  <PeriodTimes
                    start={start}
                    end={end}
                    startLabel={t('Start of work period {{position}}', { position: index + 1 })}
                    endLabel={t('End of work period {{position}}', { position: index + 1 })}
                    onChange={(field, value) => updateRange(index, field, value)}
                  />
                  <Button
                    type="text"
                    disabled={work.ranges.length === 1}
                    aria-label={t('Remove work period {{position}}', { position: index + 1 })}
                    onClick={() => updateWork({ ...work, ranges: work.ranges.filter((_, row) => row !== index) })}
                  >
                    {t('Remove')}
                  </Button>
                </div>
              ))}
              <Button onClick={() => updateWork({ ...work, ranges: [...work.ranges, { start: '', end: '' }] })}>
                {t('Add work period')}
              </Button>
            </div>
          </section>
        )}
        <section
          className="mt-4 space-y-3 border-t border-gray-200 pt-3 dark:border-zinc-700"
          aria-label={t('Blocked activities')}
        >
          <h3 className="font-medium">{t('Blocked activities')}</h3>
          {activities.map(({ id, value: activity }, index) => (
            <div key={id} className="space-y-2 rounded-md border border-gray-200 p-2 dark:border-zinc-700">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="min-w-36 flex-1"
                  aria-label={t('Activity {{position}} name', { position: index + 1 })}
                  placeholder={t('Activity name')}
                  value={activity.name}
                  onChange={(event) => updateActivity(id, { name: event.target.value }, AUTOSAVE_DELAY)}
                />
                <Select
                  aria-label={t('Activity {{position}} repeat days', { position: index + 1 })}
                  className="w-36"
                  value={activity.preset}
                  options={ACTIVITY_PRESETS.map((value) => ({ value, label: t(presetLabels[value]) }))}
                  onChange={(preset) => updateActivity(id, { preset })}
                />
                <Button
                  type="text"
                  aria-label={t('Remove activity {{position}}', { position: index + 1 })}
                  onClick={() => {
                    setActivities(activities.filter((row) => row.id !== id))
                    saveActivity(id)
                  }}
                >
                  {t('Remove')}
                </Button>
              </div>
              {activity.preset === 'custom' && (
                <Checkbox.Group
                  aria-label={t('Activity {{position}} repeat days', { position: index + 1 })}
                  value={activity.customDays}
                  options={weekdayOptions}
                  onChange={(days) => updateActivity(id, { customDays: days.map(Number) })}
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <PeriodTimes
                  start={activity.start}
                  end={activity.end}
                  startLabel={t('Activity {{position}} start', { position: index + 1 })}
                  endLabel={t('Activity {{position}} end', { position: index + 1 })}
                  onChange={(field, value) => updateActivity(id, { [field]: value })}
                />
              </div>
              {blockedActivityError(activity) && (
                <p role="alert" className="text-red-600 dark:text-red-400">
                  {t(blockedActivityError(activity)!)}
                </p>
              )}
            </div>
          ))}
          <Button
            onClick={() => {
              const id = nextId.current++
              setActivities([
                ...activities,
                { id, value: { name: '', preset: 'daily', customDays: [], start: '', end: '' } },
              ])
            }}
          >
            {t('Add blocked activity')}
          </Button>
        </section>
      </div>
      <AutosaveFeedback autosave={autosave} onDiscard={close} />
    </Modal>
  )
}
