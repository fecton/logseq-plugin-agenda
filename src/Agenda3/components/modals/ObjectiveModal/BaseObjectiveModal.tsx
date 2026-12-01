import { Button, Input, Modal, Popconfirm, message } from 'antd'
import { useAtomValue } from 'jotai'
import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BsCalendar4Event } from 'react-icons/bs'
import { IoIosCheckmarkCircleOutline } from 'react-icons/io'
import { RiCheckboxBlankCircleLine, RiDeleteBin4Line } from 'react-icons/ri'

import { navToLogseqBlock } from '@/Agenda3/helpers/logseq'
import type useAutosave from '@/Agenda3/hooks/useAutosave'
import { logseqAtom } from '@/Agenda3/models/logseq'
import type { AgendaObjective } from '@/types/objective'

import LogseqLogo from '../../icons/LogseqLogo'
import AutosaveFeedback from '../AutosaveFeedback'
import { type CreateObjectiveForm } from './CreateObjectiveModal'
import { type EditObjectiveForm } from './EditObjectiveModal'
import PeriodPicker from './PeriodPicker'

type ObjectiveModalProps =
  | {
      type: 'create'
      children: React.ReactNode
      formData: Partial<CreateObjectiveForm>
      updateFormData: (data: Partial<CreateObjectiveForm>) => void
      action: () => void
    }
  | {
      type: 'edit'
      formData: EditObjectiveForm
      initialObjective: AgendaObjective
      updateFormData: (data: Partial<EditObjectiveForm>) => void
      autosave: ReturnType<typeof useAutosave>
      onClose: () => void
      onDelete: () => void
      onSwitchObjectiveStatus: (status: 'todo' | 'done') => Promise<void>
    }

export const BaseObjectiveModal = (props: ObjectiveModalProps) => {
  const { formData, updateFormData, type } = props
  const { t } = useTranslation()
  const { currentGraph } = useAtomValue(logseqAtom)
  const [open, setOpen] = useState(false)
  const [switchingStatus, setSwitchingStatus] = useState(false)

  const handleCancel = async () => {
    if (type === 'create') setOpen(false)
    else if (!switchingStatus && (await props.autosave.flush())) props.onClose()
  }
  const handleOk = async () => {
    if (type !== 'create') return
    await props.action()
    setOpen(false)
  }
  const handleDelete = () => {
    if (type === 'edit' && !props.autosave.saving && !switchingStatus) {
      props.onDelete()
      props.onClose()
    }
  }
  const handleSwitchObjectiveStatus = async (status: 'todo' | 'done') => {
    if (type !== 'edit' || switchingStatus) return
    setSwitchingStatus(true)
    try {
      if (!(await props.autosave.flush())) return
      await props.onSwitchObjectiveStatus(status)
      props.onClose()
    } catch (error) {
      message.error(error instanceof Error ? error.message : t('Could not save changes. Please try again.'))
    } finally {
      setSwitchingStatus(false)
    }
  }

  return (
    <>
      {type === 'create' && <span onClick={() => setOpen(true)}>{props.children}</span>}
      <Modal
        className="!w-[620px]"
        open={type === 'edit' || open}
        onCancel={handleCancel}
        onOk={handleOk}
        footer={
          <div className="flex items-center justify-between">
            <div>
              {type === 'edit' && props.initialObjective.status === 'todo' ? (
                <Button
                  className="inline-flex items-center px-2"
                  icon={<IoIosCheckmarkCircleOutline className="text-base" />}
                  onClick={() => handleSwitchObjectiveStatus('done')}
                >
                  Complete
                </Button>
              ) : null}
              {type === 'edit' && props.initialObjective.status === 'done' ? (
                <Button
                  className="inline-flex items-center px-2"
                  icon={<RiCheckboxBlankCircleLine />}
                  onClick={() => handleSwitchObjectiveStatus('todo')}
                >
                  Incomplete
                </Button>
              ) : null}
              {type === 'edit' ? (
                <Popconfirm
                  key="delete"
                  title="Delete the task"
                  description="Are you sure to delete this task?"
                  onConfirm={handleDelete}
                >
                  <Button
                    className="inline-flex items-center px-2 hover:!border-red-500 hover:!text-red-500"
                    disabled={props.autosave.saving || switchingStatus}
                    icon={<RiDeleteBin4Line />}
                  >
                    Delete
                  </Button>
                </Popconfirm>
              ) : null}
              {type === 'edit' ? (
                <Button
                  className="inline-flex items-center justify-center text-gray-400"
                  shape="circle"
                  icon={<LogseqLogo />}
                  onClick={async () => {
                    if (!(await props.autosave.flush())) return
                    navToLogseqBlock(props.initialObjective, currentGraph)
                    props.onClose()
                  }}
                />
              ) : null}
            </div>
            <div>
              <Button key="cancel" onClick={handleCancel}>
                {t(type === 'create' ? 'Cancel' : 'Close')}
              </Button>
              {type === 'create' && (
                <Button key="ok" type="primary" onClick={handleOk}>
                  {t('Add Objective')}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <Input
          className="!border-0 !px-0 !text-2xl !shadow-none"
          placeholder="Objective Title"
          value={formData?.title}
          onChange={(e) => updateFormData({ title: e.target.value })}
        />
        <div className="my-2 flex">
          <div className="flex w-[160px] items-center gap-1 text-gray-400">
            <BsCalendar4Event /> Period
          </div>
          <div className="flex items-center gap-1">
            <PeriodPicker initialValue={formData?.objective} onChange={(o) => updateFormData({ objective: o })} />
          </div>
        </div>
        {type === 'edit' && <AutosaveFeedback autosave={props.autosave} onDiscard={handleCancel} />}
      </Modal>
    </>
  )
}

export default BaseObjectiveModal
