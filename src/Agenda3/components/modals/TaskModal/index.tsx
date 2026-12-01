import { Button, Calendar, Modal, Popover, Popconfirm, DatePicker, message, Mentions } from 'antd'
import type { MentionsRef } from 'antd/es/mentions'
import dayjs, { type Dayjs } from 'dayjs'
import { useAtomValue } from 'jotai'
import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BsCalendar4Event, BsCalendar4Range, BsCalendarCheck, BsClock, BsClockHistory } from 'react-icons/bs'
import { CgSandClock } from 'react-icons/cg'
import { IoIosCheckmarkCircleOutline, IoMdCloseCircle } from 'react-icons/io'
import { RiCheckboxBlankCircleLine, RiDeleteBin4Line } from 'react-icons/ri'

import { parseDurationString } from '@/Agenda3/helpers/block'
import { minutesToHHmm } from '@/Agenda3/helpers/fullCalendar'
import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import { getNativeOccurrence, isLogseqRepeating } from '@/Agenda3/helpers/nativeRepeat'
import { getTaskSessions } from '@/Agenda3/helpers/taskSessions'
import { track } from '@/Agenda3/helpers/umami'
import { getDaysBetween } from '@/Agenda3/helpers/util'
import type { ScheduleValidator } from '@/Agenda3/helpers/workingHours'
import useAgendaEntities from '@/Agenda3/hooks/useAgendaEntities'
import { AUTOSAVE_DELAY } from '@/Agenda3/hooks/useAutosave'
import usePages from '@/Agenda3/hooks/usePages'
import { logseqAtom } from '@/Agenda3/models/logseq'
import { settingsAtom } from '@/Agenda3/models/settings'
import DurationSelect from '@/components/TaskModal/components/DurationSelect'
import TimeSelect from '@/components/TaskModal/components/TimeSelect'
import { SHOW_DATETIME_FORMATTER, SHOW_DATE_FORMATTER } from '@/constants/agenda'
import type { AgendaEntity } from '@/types/entity'
import type { TimeLog } from '@/types/task'
import { getOS } from '@/util/util'

import PageSelect from '../../forms/PageSelect'
import TaskPrioritySelect from '../../forms/TaskPrioritySelect'
import TaskSizeSelect from '../../forms/TaskSizeSelect'
import LogseqLogo from '../../icons/LogseqLogo'
import PageIcon from '../../icons/PageIcon'
import AutosaveFeedback from '../AutosaveFeedback'
import Repeat from './Repeat'
import Sessions from './Sessions'
import TimeLogComponent from './TimeLog'
import useCreate, { type CreateTaskForm } from './useCreate'
import useEdit from './useEdit'

export type TaskEditInfo = {
  type: 'edit'
  initialTaskData: AgendaEntity
  sessionId?: string
  occurrenceStart?: Dayjs | null
}

const TaskModal = ({
  open,
  info,
  children,
  onOk,
  onCancel,
  onDelete,
  triggerClassName,
  validateSchedule,
  canWrite,
}: {
  open?: boolean
  onCancel?: () => void
  onOk?: () => void
  onDelete?: (taskId: string) => void
  children?: React.ReactNode
  triggerClassName?: string
  validateSchedule?: ScheduleValidator
  canWrite?: () => boolean
  info:
    | {
        type: 'create'
        initialData: Partial<CreateTaskForm>
      }
    | TaskEditInfo
}) => {
  const { t } = useTranslation()
  const [messageApi, contextHolder] = message.useMessage()
  const [internalOpen, setInternalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const _open = children ? internalOpen : open
  const [mode, setMode] = useState<'Normal' | 'Advanced'>('Normal')
  const titleInputRef = React.useRef<MentionsRef>(null)
  const completeButtonRef = React.useRef<HTMLElement>(null)
  const sizeSelectId = React.useId()
  const prioritySelectId = React.useId()
  const [titleTagSearchText, setTitleTagSearchText] = useState('')
  const settings = useAtomValue(settingsAtom)
  const { currentGraph } = useAtomValue(logseqAtom)
  const { allPages: pages, refreshPages } = usePages()

  const groupType = settings.selectedFilters?.length ? 'filter' : 'page'

  const { deleteEntity, updateEntity } = useAgendaEntities()

  const createHookResult = useCreate(info.type === 'create' ? info.initialData : null, messageApi, validateSchedule)
  const editHookResult = useEdit(info.type === 'edit' ? info.initialTaskData : null, validateSchedule, canWrite)
  const { autosave } = editHookResult
  const { formData, allDay, start, deadline, timeTotals } = info.type === 'create' ? createHookResult : editHookResult
  const { create } = createHookResult
  useEffect(() => {
    if (_open && info.type === 'create') createHookResult.reset()
  }, [_open])
  const editDisabled =
    info.type === 'edit' && (info.initialTaskData.recurringPast || isLogseqRepeating(info.initialTaskData))
  const updateFormData = (data: Parameters<typeof editHookResult.updateFormData>[0], delay?: number) => {
    if (editDisabled) return
    if (info.type === 'edit') editHookResult.updateFormData(data, delay)
    else createHookResult.updateFormData(data)
  }
  const nativeOccurrence =
    info.type === 'edit'
      ? getNativeOccurrence(
          info.initialTaskData,
          info.occurrenceStart === undefined ? info.initialTaskData.start : info.occurrenceStart,
        )
      : undefined
  const occurrenceReadOnly = editDisabled && !nativeOccurrence
  const taskStatus = info.type === 'edit' ? (editHookResult.getSaved() ?? info.initialTaskData).status : undefined
  const sessionError = info.type === 'edit' ? info.initialTaskData.sessionsError : undefined
  const recurrenceError = info.type === 'edit' ? info.initialTaskData.recurrenceError : undefined
  const sessionDuration = formData.estimatedTime ? parseDurationString(formData.estimatedTime) : undefined
  const sessions = getTaskSessions({
    sessions: formData.sessions,
    estimatedTime: sessionDuration,
    start,
    allDay,
    end: formData.endDateVal,
  })

  const showStartTimeFormatter = allDay ? SHOW_DATE_FORMATTER : SHOW_DATETIME_FORMATTER
  const showDeadlineTimeFormatter = deadline?.allDay ? SHOW_DATE_FORMATTER : SHOW_DATETIME_FORMATTER

  const handleCancel = async () => {
    if (saving) return
    if (info.type === 'edit' && !(await autosave.flush())) return
    setInternalOpen(false)
    onCancel?.()
  }
  const handleOk = async () => {
    if (info.type === 'edit') {
      await handleCancel()
      return
    }
    if (saving) return
    track(`Task Modal: Ok Button`, { type: info.type })
    setSaving(true)
    try {
      const task = await create()
      if (!task) throw new Error('Failed to save task')
      onOk?.()
      setInternalOpen(false)
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : t('Could not save task. Please try again.'))
    } finally {
      setSaving(false)
    }
  }
  const handleDelete = () => {
    if (info.type === 'edit' && !occurrenceReadOnly && !autosave.saving && canWrite?.() !== false) {
      deleteEntity(info.initialTaskData.id)
      onDelete?.(info.initialTaskData.id)
      setInternalOpen(false)
    }
  }
  const handleSwitchRangeMode = (mode: 'range' | 'date') => {
    const start = formData.startDateVal ?? dayjs()
    const end = mode === 'range' ? start.add(1, 'day') : undefined
    updateFormData({ startDateVal: start, endDateVal: end })
  }
  const reset = () => {
    if (info.type === 'create') createHookResult.reset()
    setMode('Normal')
    titleInputRef.current?.blur()
  }
  const addDefaultTimeLog = () => {
    const curTimeLogs = editHookResult.formData.timeLogs ?? []
    const lastTimeLog = curTimeLogs[curTimeLogs.length - 1]
    const DEFAULT_DURATION = 30
    let logStart = start && allDay === false ? start : dayjs().subtract(DEFAULT_DURATION, 'minute')
    if (lastTimeLog) logStart = lastTimeLog.end.add(DEFAULT_DURATION, 'minute')
    const logEnd = logStart.add(DEFAULT_DURATION, 'minute')
    updateFormData({ timeLogs: [...curTimeLogs, { start: logStart, end: logEnd, amount: DEFAULT_DURATION }] })
  }
  const deleteTimeLog = (index: number) => {
    const curTimeLogs = editHookResult.formData.timeLogs ?? []
    const newTimeLogs = curTimeLogs.filter((_, i) => index !== i)
    updateFormData({ timeLogs: newTimeLogs })
  }
  const updateTimeLog = (index: number, data: TimeLog) => {
    const curTimeLogs = editHookResult.formData.timeLogs ?? []
    const newTimeLogs = curTimeLogs.map((log, i) => {
      if (index === i) return data
      return log
    })
    updateFormData({ timeLogs: newTimeLogs })
  }
  const createPage = async () => {
    await logseq.Editor.createPage(titleTagSearchText)
    refreshPages()
    messageApi.success('Page created')
  }
  const onSwitchTaskStatus = async (status: AgendaEntity['status'], completionSource?: HTMLElement) => {
    if (info.type !== 'edit' || occurrenceReadOnly || saving) return
    setSaving(true)
    try {
      if ((autosave.saving && !(await autosave.flush())) || autosave.failed || canWrite?.() === false) return
      await updateEntity({
        type: 'task-status',
        id: info.initialTaskData.id,
        data: status,
        completionSource,
        originalEntity: editHookResult.getSaved() ?? info.initialTaskData,
        canWrite,
        ...(nativeOccurrence && { nativeOccurrence }),
      })
      onOk?.()
      setInternalOpen(false)
    } catch (error) {
      messageApi.error(
        t(nativeOccurrence && error instanceof Error ? error.message : 'Could not save task. Please try again.'),
      )
    } finally {
      setSaving(false)
    }
  }
  // Add keyboard event listener
  useEffect(() => {
    if (!_open) return
    function handleKeyDown(event) {
      const isMac = getOS() === 'mac'
      const mainModifierKey = isMac ? event.metaKey : event.ctrlKey

      if (event.code === 'KeyW' && mainModifierKey) {
        // Close the modal on pressing ctrl+q (or cmd+q on Mac)
        handleCancel()
        event.stopPropagation()
      } else if (event.code === 'KeyS' && mainModifierKey) {
        // Save and close the modal on pressing ctrl+s (or cmd+s on Mac)
        event.preventDefault()
        void handleOk()
        event.stopPropagation()
      } else if (event.code === 'Enter' && mainModifierKey) {
        // toggle TODO status on pressing ctrl+Enter (or cmd+Enter on Mac)
        if (info.type === 'edit' && taskStatus === 'done') {
          onSwitchTaskStatus('todo')
        }
        if (info.type === 'edit' && taskStatus === 'todo') {
          onSwitchTaskStatus('done', completeButtonRef.current ?? undefined)
        }
        event.stopPropagation()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  })

  useEffect(() => {
    // 增加延时，否则二次打开无法自动聚焦
    if (_open) setTimeout(() => titleInputRef.current?.focus(), 0)
  }, [_open])
  return (
    <>
      {children ? (
        <span className={triggerClassName} onClick={() => setInternalOpen(true)}>
          {children}
        </span>
      ) : null}
      <Modal
        className="!w-[620px]"
        open={_open}
        closeIcon={false}
        keyboard={false}
        maskClosable={false}
        onCancel={handleCancel}
        afterClose={reset}
        footer={
          <div className="flex items-center justify-between">
            <div>
              {info.type === 'edit' && taskStatus === 'todo' && !occurrenceReadOnly ? (
                <Button
                  ref={completeButtonRef}
                  className="inline-flex items-center px-2"
                  icon={<IoIosCheckmarkCircleOutline className="text-base" />}
                  disabled={saving}
                  onClick={(event) => onSwitchTaskStatus('done', event.currentTarget)}
                >
                  {t(nativeOccurrence ? 'Complete occurrence' : 'Complete')}
                </Button>
              ) : null}
              {info.type === 'edit' && taskStatus === 'done' && !occurrenceReadOnly ? (
                <Button
                  className="inline-flex items-center px-2"
                  disabled={saving}
                  icon={<RiCheckboxBlankCircleLine />}
                  onClick={() => onSwitchTaskStatus('todo')}
                >
                  {t('Incomplete')}
                </Button>
              ) : null}
              {info.type === 'edit' && !occurrenceReadOnly ? (
                <Popconfirm
                  key="delete"
                  title="Delete the task"
                  description="Are you sure to delete this task?"
                  onConfirm={handleDelete}
                >
                  <Button
                    className="inline-flex items-center px-2 hover:!border-red-500 hover:!text-red-500"
                    disabled={saving || autosave.saving}
                    icon={<RiDeleteBin4Line />}
                  >
                    {t('Delete task')}
                  </Button>
                </Popconfirm>
              ) : null}
              {info.type === 'edit' ? (
                <Button
                  className="inline-flex items-center justify-center text-gray-400"
                  shape="circle"
                  icon={<LogseqLogo />}
                  onClick={async () => {
                    if (!(await autosave.flush()) || canWrite?.() === false) return
                    navToLogseqBlock(editHookResult.getSaved() ?? info.initialTaskData, currentGraph)
                    onCancel?.()
                    setInternalOpen(false)
                  }}
                />
              ) : null}
            </div>
            <div>
              <Button key="cancel" onClick={handleCancel} disabled={saving}>
                {t(info.type === 'create' ? 'Cancel' : 'Close')}
              </Button>
              {info.type === 'create' && (
                <Button key="ok" type="primary" onClick={handleOk} loading={saving}>
                  {t('Add Task')}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <Mentions
          autoFocus
          ref={titleInputRef}
          className="!border-0 !px-0 !text-2xl !shadow-none"
          placeholder="Title"
          prefix="#"
          options={pages.map((page) => ({ value: page.originalName, label: page.originalName, key: page.id }))}
          value={formData.title}
          disabled={editDisabled}
          onChange={(val) => updateFormData({ title: val.replace(/\n/, '') })}
          notFoundContent={
            <Button type="link" size="small" onClick={createPage}>
              {t('New Page')}: {titleTagSearchText}
            </Button>
          }
          onSearch={(text) => setTitleTagSearchText(text)}
        />
        {/* ========== Start Date Start ========= */}
        {formData.sessions !== undefined ? null : formData.endDateVal ? (
          <div className="my-2 flex">
            <div className="flex w-[160px] items-center gap-1 text-gray-400">
              <BsCalendar4Range /> {t('Date Range')}
            </div>
            <div className="group flex items-center gap-1">
              <DatePicker.RangePicker
                bordered={false}
                suffixIcon={null}
                value={[formData.startDateVal ?? dayjs(), formData.endDateVal]}
                disabled={editDisabled}
                onChange={(val) => {
                  if (val?.[0] && val[1]) updateFormData({ startDateVal: val[0], endDateVal: val[1] })
                  else if (!val)
                    updateFormData({ startDateVal: undefined, endDateVal: undefined, startTime: undefined })
                }}
              />
              <BsCalendar4Event
                className="invisible cursor-pointer text-gray-400 group-hover:visible"
                onClick={() => handleSwitchRangeMode('date')}
              />
            </div>
          </div>
        ) : (
          <div className="my-2 flex">
            <div className="flex w-[160px] items-center gap-1 text-gray-400">
              <BsCalendar4Event /> {t('Start Date')}
            </div>
            <div className="group flex items-center gap-1">
              <Popover
                trigger={['click']}
                open={editDisabled ? false : undefined}
                destroyTooltipOnHide
                arrow={false}
                placement="bottomLeft"
                content={
                  <div className="w-[300px] p-2">
                    <Calendar
                      fullscreen={false}
                      defaultValue={formData.startDateVal ?? dayjs()}
                      onSelect={(val, { source }) => source === 'date' && updateFormData({ startDateVal: val })}
                    />
                    <TimeSelect
                      bordered
                      placeholder="Time"
                      value={formData.startTime}
                      disabled={editDisabled}
                      onChange={(val) =>
                        updateFormData({
                          startTime: val,
                          ...(val && !formData.startDateVal && { startDateVal: dayjs() }),
                        })
                      }
                    />
                  </div>
                }
              >
                <div className="group cursor-pointer rounded px-3 py-1 hover:bg-gray-100 dark:hover:bg-zinc-800">
                  {formData.startDateVal && start ? (
                    <div className="flex items-center gap-1">
                      <span>{start.format(showStartTimeFormatter)}</span>
                      <IoMdCloseCircle
                        className="invisible text-zinc-400 group-hover:visible"
                        onClick={(e) => {
                          e.stopPropagation()
                          updateFormData({ startDateVal: undefined, startTime: undefined })
                        }}
                      />
                    </div>
                  ) : (
                    <span className="text-gray-400">{t('Select start Date')}</span>
                  )}
                </div>
              </Popover>
              <BsCalendar4Range
                className="invisible cursor-pointer text-gray-400 group-hover:visible"
                onClick={() => handleSwitchRangeMode('range')}
              />
            </div>
          </div>
        )}
        {/* ========= Start Date End ========= */}
        {sessionError || recurrenceError ? (
          <p role="alert" className="text-red-600 dark:text-red-400">
            {t(sessionError ?? recurrenceError ?? '')}
          </p>
        ) : null}
        {!formData.endDateVal && !editDisabled ? (
          <>
            <Sessions
              value={sessions}
              duration={sessionDuration}
              disabled={saving || Boolean(sessionError || recurrenceError)}
              repeating={Boolean(formData.recurrence)}
              selectedId={info.type === 'edit' ? info.sessionId : undefined}
              open={Boolean(_open)}
              onChange={(sessions, typing) =>
                updateFormData(
                  { sessions, recurrence: sessions.length ? formData.recurrence : undefined },
                  typing ? AUTOSAVE_DELAY : 0,
                )
              }
            />
            {_open && sessions.length > 0 && !sessionError && !recurrenceError ? (
              <Repeat
                sessions={sessions}
                value={formData.recurrence}
                disabled={saving}
                onChange={(recurrence, typing) => updateFormData({ recurrence }, typing ? AUTOSAVE_DELAY : 0)}
              />
            ) : null}
          </>
        ) : null}

        {/* ========= Estimated Time Start ========= */}
        <div className="my-2 flex">
          <div className="flex w-[160px] items-center gap-1 text-gray-400">
            <BsClock /> {t('Estimated Time')}
          </div>
          <DurationSelect
            bordered={false}
            className="w-[100px]"
            value={formData.estimatedTime}
            aria-label={t('Estimated Time')}
            placeholder="—"
            disabled={editDisabled || saving}
            onChange={(val) => updateFormData({ estimatedTime: val }, val ? AUTOSAVE_DELAY : 0)}
            onSelect={(val) => updateFormData({ estimatedTime: val }, 0)}
          />
        </div>
        {/* ========= Estimated Time End ========= */}

        <div className="my-2 flex flex-wrap items-center gap-y-2">
          <label htmlFor={sizeSelectId} className="w-[160px] text-gray-400">
            {t('Size')}
          </label>
          <TaskSizeSelect
            id={sizeSelectId}
            value={formData.size}
            onChange={(size) => updateFormData({ size })}
            disabled={editDisabled || saving}
          />
          <label htmlFor={prioritySelectId} className="ml-3 text-gray-400">
            {t('Priority')}
          </label>
          <TaskPrioritySelect
            id={prioritySelectId}
            value={formData.priority}
            onChange={(priority) => updateFormData({ priority })}
            disabled={editDisabled || saving}
          />
        </div>

        {/* ========= Actual Time Start ========= */}
        <>
          <div className="flex items-start">
            <div className="flex h-[32px] w-[160px] items-center gap-1 text-gray-400">
              <BsClockHistory /> {t('Actual Time')}
            </div>
            <div>
              <div className="flex min-h-[32px] items-center gap-2 px-3 py-1">
                <span aria-label={t('Actual Time')}>
                  {timeTotals.actualMinutes === undefined ? '—' : minutesToHHmm(timeTotals.actualMinutes)}
                </span>
                {info.type === 'edit' ? (
                  <button
                    type="button"
                    disabled={editDisabled || saving}
                    className="text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                    onClick={addDefaultTimeLog}
                  >
                    ({t('Add a log')})
                  </button>
                ) : null}
              </div>
              <div className="px-3 text-xs text-gray-500 dark:text-gray-400">
                {t('Time boxes')}:{' '}
                {timeTotals.sessionMinutes === undefined ? '—' : minutesToHHmm(timeTotals.sessionMinutes)}
                {' + '}
                {t('Manual logs')}: {minutesToHHmm(timeTotals.manualLogMinutes)}
              </div>
              <p className="max-w-[320px] px-3 py-1 text-xs text-gray-500 dark:text-gray-400">
                {t(
                  formData.recurrence
                    ? 'Actual Time counts each base session once. Manual logs are added even when they overlap a time box.'
                    : 'Actual Time includes future time boxes in full. Manual logs are added even when they overlap a time box.',
                )}
              </p>
              {editHookResult.formData.timeLogs?.map((timeLog, index) => (
                <div key={index} className="group flex w-[220px] items-center justify-between">
                  <TimeLogComponent
                    disabled={editDisabled}
                    value={{ start: timeLog.start, end: timeLog.end, amount: timeLog.amount }}
                    onChange={(newTimeLog) => updateTimeLog(index, newTimeLog)}
                  />
                  <RiDeleteBin4Line
                    className="hidden cursor-pointer text-red-300 hover:text-red-500 group-hover:block"
                    onClick={() => deleteTimeLog(index)}
                  />
                </div>
              ))}
            </div>
          </div>
        </>
        {/* ========= Actual Time End ========= */}

        {/* ========= Objective Start ========= */}
        {/* <div className="my-2 flex">
          <div className="flex w-[160px] items-center gap-1 text-gray-400">
            <GoGoal /> Objective
          </div>
          <ObjectiveSelect
            date={formData.startDateVal ?? dayjs()}
            value={formData.bindObjectiveId}
            onChange={(val) => updateFormData({ bindObjectiveId: val })}
          />
        </div> */}
        {/* ========= Objective End ========= */}

        {/* ========= Due Date Start ========= */}
        <div className="my-2 flex">
          <div className="flex w-[160px] items-center gap-1 text-gray-400">
            <BsCalendarCheck /> {t('Due Date')}
          </div>
          <div className="group flex items-center gap-1">
            <Popover
              trigger={['click']}
              open={editDisabled ? false : undefined}
              destroyTooltipOnHide
              arrow={false}
              placement="bottomLeft"
              content={
                <div className="w-[300px] p-2">
                  <Calendar
                    fullscreen={false}
                    defaultValue={formData.deadlineDateVal ?? dayjs().add(1, 'day')}
                    onSelect={(val, { source }) => source === 'date' && updateFormData({ deadlineDateVal: val })}
                  />
                  <TimeSelect
                    bordered
                    placeholder="Time"
                    value={formData.deadlineTime}
                    disabled={editDisabled}
                    onChange={(val) =>
                      updateFormData({
                        deadlineTime: val,
                        ...(val && !formData.deadlineDateVal && { deadlineDateVal: dayjs().add(1, 'day') }),
                      })
                    }
                  />
                </div>
              }
            >
              <div className="group cursor-pointer rounded px-3 py-1 hover:bg-gray-100 dark:hover:bg-zinc-800">
                {formData.deadlineDateVal && deadline ? (
                  <div className="flex items-center gap-1">
                    <span>{deadline.value.format(showDeadlineTimeFormatter)}</span>
                    {info.type === 'create' || (info.type === 'edit' && taskStatus !== 'done') ? (
                      <div className="flex items-center rounded bg-zinc-500/10 px-1 text-xs font-normal text-zinc-400 dark:bg-white/20">
                        <CgSandClock className="text-xs" />
                        <span className="italic">{getDaysBetween(dayjs(), deadline.value)}</span>
                      </div>
                    ) : null}
                    <IoMdCloseCircle
                      className="invisible text-zinc-400 group-hover:visible"
                      onClick={(e) => {
                        e.stopPropagation()
                        updateFormData({ deadlineDateVal: undefined, deadlineTime: undefined })
                      }}
                    />
                  </div>
                ) : (
                  <span className="text-gray-400">{t('Select Due Date')}</span>
                )}
              </div>
            </Popover>
          </div>
        </div>
        {/* ========= Due Date End ========= */}

        {/* ========= Page Start ========= */}
        <div className="my-2 flex">
          <div className="flex w-[160px] items-center gap-1 text-gray-400">
            <PageIcon /> {t('Page')}
          </div>
          <PageSelect
            showPageColor={groupType === 'page'}
            disabled={editDisabled}
            value={formData.projectId}
            onChange={(val) => updateFormData({ projectId: val })}
          />
        </div>
        {/* ========= Page End ========= */}
        {info.type === 'edit' && <AutosaveFeedback autosave={autosave} onDiscard={handleCancel} />}

        {/* <Divider className="!m-0" orientation="center" orientationMargin={0} dashed>
          <Button
            className="!p-0 !text-gray-400"
            type="link"
            onClick={() => setMode((_mode) => (_mode === 'Normal' ? 'Advanced' : 'Normal'))}
          >
            {mode === 'Normal' ? 'Normal' : 'Advanced'}
          </Button>
        </Divider> */}

        {mode === 'Advanced' ? (
          <div>
            {/* <div className="flex">
                <div className="w-[160px] text-gray-400 flex gap-1 items-center">
                  <LuCalendar /> Label
                </div>
                <TimeSelect className="w-[100px]" value={plannedTime} onChange={setPlannedTime} />
              </div>
              <div className="flex">
                <div className="w-[160px] text-gray-400 flex gap-1 items-center">
                  <LuCalendar /> Due
                </div>
                <TimeSelect className="w-[100px]" value={plannedTime} onChange={setPlannedTime} />
              </div>
              <div className="flex">
                <div className="w-[160px] text-gray-400 flex gap-1 items-center">
                  <LuCalendar /> Repeat
                </div>
                <TimeSelect className="w-[100px]" value={plannedTime} onChange={setPlannedTime} />
              </div> */}
          </div>
        ) : null}
      </Modal>
      {contextHolder}
    </>
  )
}

export default TaskModal
