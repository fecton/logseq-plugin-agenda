import { Dropdown } from 'antd'
import { ChevronDown } from 'lucide-react'
import { forwardRef, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { getTaskMarkerOptions } from '@/Agenda3/helpers/taskStatus'
import { isTaskMarker, type TaskMarker } from '@/types/taskStatus'

import TaskStatusBadge from './TaskStatusBadge'

const TaskStatusMenu = forwardRef<
  HTMLButtonElement,
  {
    marker: TaskMarker
    disabled?: boolean
    onChange: (marker: TaskMarker, source: HTMLButtonElement) => void
  }
>(({ marker, disabled = false, onChange }, ref) => {
  const { t } = useTranslation()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)

  return (
    <Dropdown
      trigger={['click']}
      autoFocus
      disabled={disabled}
      getPopupContainer={(button) => button.closest<HTMLElement>('[role="dialog"]') ?? document.body}
      open={open}
      onOpenChange={setOpen}
      menu={{
        selectable: true,
        selectedKeys: [marker],
        items: getTaskMarkerOptions().map((option) => ({
          key: option,
          role: 'menuitemradio',
          'aria-label': t(option),
          'aria-checked': option === marker,
          label: <TaskStatusBadge marker={option} />,
        })),
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation()
          setOpen(false)
          const button = trigger.current
          button?.focus()
          if (button && !disabled && isTaskMarker(key) && key !== marker) onChange(key, button)
        },
      }}
    >
      <button
        ref={(button) => {
          trigger.current = button
          if (typeof ref === 'function') ref(button)
          else if (ref) ref.current = button
        }}
        type="button"
        className="inline-flex h-6 items-center gap-0.5 rounded px-0.5 hover:bg-black/10 focus-visible:outline focus-visible:outline-2
          dark:hover:bg-white/10"
        aria-label={`${t('Change status')}: ${t(marker)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
      >
        <TaskStatusBadge marker={marker} />
        <ChevronDown size={12} aria-hidden="true" />
      </button>
    </Dropdown>
  )
})

TaskStatusMenu.displayName = 'TaskStatusMenu'
export default TaskStatusMenu
