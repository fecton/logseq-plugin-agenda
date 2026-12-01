import { Button, Form, Input, Modal } from 'antd'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { execQuery } from '@/Agenda3/helpers/task'
import useAutosave, { AUTOSAVE_DELAY, InvalidAutosaveValue } from '@/Agenda3/hooks/useAutosave'
import type { Filter } from '@/Agenda3/models/settings'
import { BACKGROUND_COLOR, DEFAULT_BG_COLOR_NAME } from '@/constants/agenda'
import { genRandomString } from '@/util/util'

import ColorPickerCom from '../forms/ColorPickerCom'
import AutosaveFeedback from './AutosaveFeedback'

type FilterFields = Omit<Filter, 'id'>

const EditFilterModal = (
  props: {
    children: React.ReactNode
  } & (
    | { type: 'create'; onOk: (filter: Filter) => void }
    | { type: 'edit'; initialValues: Filter; onChange: (patch: Partial<FilterFields>) => void }
  ),
) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [formRef] = Form.useForm<FilterFields>()
  const autosave = useAutosave()
  const saved = useRef<FilterFields>()
  const handleClickOk = async () => {
    if (props.type !== 'create') return
    const values = await formRef.validateFields()
    props.onOk({ ...values, id: genRandomString() })
    setOpen(false)
  }
  const close = async () => {
    if (props.type === 'create' || (await autosave.flush())) {
      setOpen(false)
      autosave.clear()
    }
  }
  const saveChanges = (changes: Partial<FilterFields>, delay = AUTOSAVE_DELAY) => {
    if (props.type !== 'edit') return
    for (const field of ['color', 'name', 'query'] as const) {
      if (!(field in changes)) continue
      const value = changes[field]?.trim()
      if (!value) {
        autosave.reject(field, field === 'query' ? 'Enter a filter query.' : 'Enter a filter name.')
        continue
      }
      autosave.change(
        field,
        async (isCurrent) => {
          if (saved.current?.[field] === value) return
          if (field === 'query') {
            try {
              await execQuery(value)
            } catch {
              throw new InvalidAutosaveValue('Enter a valid filter query.')
            }
          }
          if (!isCurrent()) return
          props.onChange({ [field]: value })
          if (saved.current) saved.current = { ...saved.current, [field]: value }
        },
        delay,
      )
    }
  }
  return (
    <>
      <span
        onClick={() => {
          if (props.type === 'edit') saved.current = props.initialValues
          setOpen(true)
        }}
      >
        {props.children}
      </span>
      <Modal
        destroyOnClose
        open={open}
        title={props.type === 'create' ? t('Create Filter') : t('Edit Filter')}
        onCancel={close}
        onOk={handleClickOk}
        footer={props.type === 'edit' ? <Button onClick={close}>{t('Close')}</Button> : undefined}
      >
        <Form<FilterFields>
          form={formRef}
          layout="vertical"
          initialValues={
            props.type === 'edit' ? props.initialValues : { color: BACKGROUND_COLOR[DEFAULT_BG_COLOR_NAME] }
          }
          onValuesChange={({ color, ...changes }) => saveChanges(changes)}
          preserve={false}
          className="mt-8"
        >
          <Form.Item label={t('Filter Color')} name="color" rules={[{ required: true }]}>
            <ColorPickerCom onCommit={(color) => saveChanges({ color }, 0)} />
          </Form.Item>
          <Form.Item label={t('Filter Name')} name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Query" name="query" rules={[{ required: true }]}>
            <Input.TextArea autoSize />
          </Form.Item>
        </Form>
        {props.type === 'edit' && <AutosaveFeedback autosave={autosave} onDiscard={close} />}
      </Modal>
    </>
  )
}

export default EditFilterModal
