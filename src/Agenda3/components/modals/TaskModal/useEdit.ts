import { isEqual } from 'lodash-es'
import { useRef, useState } from 'react'

import { ESTIMATED_DURATION_PATTERN, genDurationString, parseDurationString } from '@/Agenda3/helpers/block'
import { validateRecurringSchedule } from '@/Agenda3/helpers/taskRecurrence'
import { getTaskSessions, serializeSessions, validateSessions } from '@/Agenda3/helpers/taskSessions'
import { getTaskTimeTotals } from '@/Agenda3/helpers/taskTime'
import { ScheduleValidationError, type ScheduleValidator } from '@/Agenda3/helpers/workingHours'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import useAutosave, { AUTOSAVE_DELAY, InvalidAutosaveValue } from '@/Agenda3/hooks/useAutosave'
import type { AgendaEntity } from '@/types/entity'
import type { TimeLog } from '@/types/task'
import type { TaskMarker } from '@/types/taskStatus'

import { genStart, type CreateTaskForm } from './useCreate'

type TaskForm = Partial<CreateTaskForm> & { timeLogs?: TimeLog[] }
type TaskUpdate = AgendaEntity & { projectId?: string }

const toForm = (task: AgendaEntity | null): TaskForm => {
  const sessions = task ? getTaskSessions(task) : []
  return {
    title: task?.title ?? '',
    startDateVal: task?.start,
    startTime: task?.start && !task.allDay ? task.start.format('HH:mm') : undefined,
    endDateVal: task?.end,
    deadlineDateVal: task?.deadline?.value,
    deadlineTime: task?.deadline && !task.deadline.allDay ? task.deadline.value.format('HH:mm') : undefined,
    estimatedTime: task?.estimatedTime ? genDurationString(task.estimatedTime) : undefined,
    timeLogs: task?.timeLogs ?? [],
    projectId: task?.project.id,
    size: task?.size,
    priority: task?.priority,
    recurrence: task?.recurrence,
    sessions: sessions.length || task?.sessions !== undefined ? sessions : undefined,
  }
}

const formStart = (form: TaskForm) =>
  form.startDateVal ? genStart(!form.startTime, form.startDateVal, form.startTime) : undefined

const formDeadline = (form: TaskForm) =>
  form.deadlineDateVal
    ? { value: genStart(!form.deadlineTime, form.deadlineDateVal, form.deadlineTime), allDay: !form.deadlineTime }
    : undefined

const scheduleFields = ({ startDateVal, startTime, endDateVal, sessions, recurrence }: TaskForm) => ({
  startDateVal,
  startTime,
  endDateVal,
  sessions,
  recurrence,
})

function schedulePatch(form: TaskForm, task: AgendaEntity): Partial<TaskUpdate> {
  const start = formStart(form)
  if (form.endDateVal && (!start || form.endDateVal.isBefore(start, 'day'))) {
    throw new InvalidAutosaveValue('End date must not precede start date')
  }
  try {
    if (form.sessions) validateSessions(form.sessions)
    if (form.recurrence) validateRecurringSchedule(form.sessions ?? [], form.recurrence)
  } catch (error) {
    throw new InvalidAutosaveValue((error as Error).message)
  }
  const sessionsChanged =
    form.sessions !== undefined && serializeSessions(form.sessions) !== serializeSessions(getTaskSessions(task))
  return {
    ...(form.sessions === undefined && { start, allDay: !form.startTime }),
    end: form.endDateVal,
    sessions: sessionsChanged ? form.sessions : task.sessions,
    ...(form.recurrence || task.recurrence ? { recurrence: form.recurrence } : {}),
  }
}

const useEdit = (initialTask: AgendaEntity | null, validateSchedule?: ScheduleValidator, canWrite?: () => boolean) => {
  const { updateEntity } = useAgendaEntities()
  const autosave = useAutosave()
  const saved = useRef(initialTask)
  const [formData, setFormData] = useState(() => toForm(initialTask))
  const draft = useRef(formData)

  const saveStatus = (marker: TaskMarker, completionSource: HTMLButtonElement) => {
    autosave.change('status', async (isCurrent) => {
      const previous = saved.current
      if (!previous || !isCurrent() || canWrite?.() === false) return
      saved.current = await updateEntity({
        type: 'task-status',
        id: previous.id,
        data: marker,
        originalEntity: previous,
        completionSource,
        canWrite,
      })
    })
  }

  const save = (key: string, patchFor: (task: AgendaEntity) => Partial<TaskUpdate>, delay = 0) => {
    autosave.change(
      key,
      async (isCurrent) => {
        const previous = saved.current
        if (!previous || !isCurrent() || canWrite?.() === false) return
        const patch = patchFor(previous)
        const baseline = { ...previous, projectId: previous.project.id }
        if (Object.entries(patch).every(([field, value]) => isEqual(value, baseline[field]))) return
        try {
          const result = await updateEntity({
            type: 'task',
            id: previous.id,
            data: { ...baseline, ...patch },
            originalTask: previous,
            ...(key === 'schedule' && { validateSchedule }),
            canWrite,
          })
          saved.current = result
          const currentSchedule = scheduleFields(draft.current)
          if (
            canWrite?.() !== false &&
            (key === 'schedule' ? isCurrent() : isEqual(currentSchedule, scheduleFields(toForm(previous))))
          ) {
            const savedSchedule = scheduleFields(toForm(result))
            if (!isEqual(currentSchedule, savedSchedule)) {
              draft.current = { ...draft.current, ...savedSchedule }
              setFormData(draft.current)
            }
          }
        } catch (error) {
          if (error instanceof ScheduleValidationError) throw new InvalidAutosaveValue(error.message)
          throw error
        }
      },
      delay,
    )
  }

  const updateFormData = (data: TaskForm, delay?: number) => {
    const current = draft.current
    const next = { ...current, ...data }
    if (data.startDateVal && !('endDateVal' in data) && current.startDateVal && current.endDateVal) {
      next.endDateVal = data.startDateVal.add(current.endDateVal.diff(current.startDateVal, 'day'), 'day')
    }
    draft.current = next
    setFormData(next)

    if ('title' in data) {
      if (!next.title?.trim()) autosave.reject('title', 'Title cannot be empty')
      else save('title', () => ({ title: next.title!.trim() }), AUTOSAVE_DELAY)
    }
    if ('estimatedTime' in data) {
      const value = next.estimatedTime?.trim()
      if (value && !ESTIMATED_DURATION_PATTERN.test(value)) {
        autosave.reject('estimatedTime', 'Enter a duration such as 30m or 1h30m.')
      } else {
        const estimatedTime = value ? parseDurationString(value) || undefined : undefined
        save('estimatedTime', () => ({ estimatedTime }), delay ?? AUTOSAVE_DELAY)
      }
    }
    for (const field of ['size', 'priority', 'projectId', 'timeLogs'] as const) {
      if (field in data) save(field, () => ({ [field]: next[field] }))
    }
    if ('deadlineDateVal' in data || 'deadlineTime' in data) {
      save('deadline', () => ({ deadline: formDeadline(next) }))
    }
    if (Object.keys(scheduleFields(next)).some((field) => field in data)) {
      save('schedule', (task) => schedulePatch(next, task), delay)
    }
  }

  const start = formStart(formData)
  const allDay = !formData.startTime
  return {
    autosave,
    getSaved: () => saved.current,
    saveStatus,
    timeTotals: getTaskTimeTotals({
      allDay,
      start,
      end: formData.endDateVal,
      estimatedTime: formData.estimatedTime ? parseDurationString(formData.estimatedTime) : undefined,
      sessions: formData.sessions,
      timeLogs: formData.timeLogs,
    }),
    formData,
    updateFormData,
    allDay,
    start,
    deadline: formDeadline(formData),
  }
}

export default useEdit
