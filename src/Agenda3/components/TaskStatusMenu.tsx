import { Dropdown } from 'antd'
import { ChevronDown } from 'lucide-react'
import { forwardRef, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { getTaskMarkerOptions } from '@/Agenda3/helpers/taskStatus'
import { isTaskMarker, type TaskMarker } from '@/types/taskStatus'
import { cn } from '@/util/util'

import TaskStatusBadge, { STATUS_STYLES } from './TaskStatusBadge'

const DRAG_START_EVENTS = ['pointerdown', 'mousedown', 'touchstart'] as const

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
  const label = `${t('Change status')}: ${t(marker)}`

  useLayoutEffect(() => {
    const button = trigger.current
    if (!button) return

    // The Kanban drag libraries listen on native ancestors before React handles the event.
    const stopDragStart = (event: Event) => event.stopPropagation()
    for (const type of DRAG_START_EVENTS) button.addEventListener(type, stopDragStart)
    return () => {
      for (const type of DRAG_START_EVENTS) button.removeEventListener(type, stopDragStart)
    }
  }, [])

  return (
    <Dropdown
      trigger={['click']}
      autoFocus
      disabled={disabled}
      getPopupContainer={(button) => button.closest<HTMLElement>('[role="dialog"]') ?? document.body}
      // Ant Design's dialog wrapper disables pointer events outside its content panel.
      overlayStyle={{ pointerEvents: 'auto' }}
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
        className={cn(
          `inline-flex h-6 items-center gap-1 rounded px-1.5 hover:brightness-95 focus-visible:outline focus-visible:outline-2
          dark:hover:brightness-110`,
          STATUS_STYLES[marker].color,
        )}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <TaskStatusBadge marker={marker} inheritColor className="pointer-events-none px-0" />
        <ChevronDown size={12} className="pointer-events-none" aria-hidden="true" />
      </button>
    </Dropdown>
  )
})

TaskStatusMenu.displayName = 'TaskStatusMenu'
export default TaskStatusMenu
