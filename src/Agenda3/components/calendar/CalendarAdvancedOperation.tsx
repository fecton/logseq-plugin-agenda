import { Button, Dropdown, Switch } from 'antd'
import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IoMdCheckmark } from 'react-icons/io'

import { DATE_VIEWS, DATE_VIEW_LABELS, type DateView } from '@/Agenda3/helpers/dateViews'
import useSettings from '@/Agenda3/hooks/useSettings'
import { cn } from '@/util/util'

const CalendarOperation = ({ value, onChange }: { value: DateView; onChange: (view: DateView) => void }) => {
  const { t } = useTranslation()
  const hideClosedLabel = t('Hide completed and canceled tasks')

  const CALENDAR_OPTIONS = DATE_VIEWS.map((view) => ({ value: view, label: t(DATE_VIEW_LABELS[view]) }))

  const { settings, setSettings } = useSettings()
  const [open, setOpen] = useState(false)

  const onClickItem = (view: DateView) => {
    onChange(view)
    setOpen(false)
  }

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      open={open}
      onOpenChange={setOpen}
      dropdownRender={() => {
        return (
          <div className="rounded-md bg-white shadow-lg dark:bg-[#333]">
            <div role="menu" aria-label={t('Date range')} className="flex flex-col gap-1 border-b px-2 py-2">
              {CALENDAR_OPTIONS.map((view) => {
                const isSelected = value === view.value
                return (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    key={view.value}
                    className={cn(
                      `flex min-w-[120px] cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 hover:bg-gray-300
                      hover:dark:bg-[#444]`,
                      {
                        'bg-gray-200 dark:bg-[#555]': isSelected,
                      },
                    )}
                    onClick={() => onClickItem(view.value)}
                  >
                    {view.label}
                    <IoMdCheckmark className={cn('invisible', { visible: isSelected })} />
                  </button>
                )
              })}
            </div>
            <div className="px-4 py-2">
              <span>{hideClosedLabel}</span>
              <Switch
                aria-label={hideClosedLabel}
                size="small"
                className="ml-3"
                checked={settings.viewOptions?.hideCompleted}
                onChange={(checked) => setSettings('viewOptions.hideCompleted', checked)}
              />
            </div>
            {/* <SettingsModal initialTab="filters">
              <div
                onClick={() => setOpen(false)}
                className="text-blue-400 py-2 px-4 cursor-pointer hover:text-blue-500"
              >
                Edit Filters
              </div>
            </SettingsModal> */}
          </div>
        )
      }}
    >
      <Button aria-label={t('Date range')} className="!bg-transparent">
        {CALENDAR_OPTIONS.find((view) => view.value === value)?.label}
      </Button>
    </Dropdown>
  )
}

export default CalendarOperation
