import { useAtom, type ExtractAtomValue } from 'jotai'
import { useCallback, useEffect, useRef } from 'react'

import { editDialogAtom } from '@/Agenda3/models/editDialog'

import EditObjectiveModal from './ObjectiveModal/EditObjectiveModal'
import TaskModal from './TaskModal'

function EditDialog({
  editor,
  close,
}: {
  editor: NonNullable<ExtractAtomValue<typeof editDialogAtom>>
  close: () => void
}) {
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    const off =
      import.meta.env.VITE_MODE === 'plugin'
        ? logseq.App.onCurrentGraphChanged(() => {
            active.current = false
            close()
          })
        : undefined
    return () => {
      off?.()
    }
  }, [close])

  const { dialog } = editor
  const canWrite = () => active.current
  return dialog.kind === 'task' ? (
    <TaskModal
      open
      info={dialog.info}
      canWrite={canWrite}
      validateSchedule={dialog.validateSchedule}
      onCancel={close}
      onOk={close}
      onDelete={close}
    />
  ) : (
    <EditObjectiveModal initialData={dialog.objective} canWrite={canWrite} onClose={close} />
  )
}

export default function EditDialogHost() {
  const [editor, setEditor] = useAtom(editDialogAtom)
  const close = useCallback(() => setEditor((current) => (current === editor ? null : current)), [editor, setEditor])
  return editor ? <EditDialog key={editor.key} editor={editor} close={close} /> : null
}
