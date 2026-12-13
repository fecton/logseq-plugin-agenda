import { Badge, Checkbox, Dropdown } from 'antd'
import { type ComponentRef, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FiFilter } from 'react-icons/fi'
import { IoMdCheckmark } from 'react-icons/io'

import useSettings from '@/Agenda3/hooks/useSettings'
import { type Filter as IFilter } from '@/Agenda3/models/settings'
import { cn } from '@/util/util'

import SettingsModal from './modals/SettingsModal'

const Filter = () => {
  const { t } = useTranslation()
  const { settings, setSettings } = useSettings()
  const [open, setOpen] = useState(false)
  const hideDoneCheckbox = useRef<ComponentRef<typeof Checkbox>>(null)
  const hideCompleted = settings.viewOptions?.hideCompleted ?? false
  const activeCount = (settings.selectedFilters?.length ?? 0) + Number(hideCompleted)

  const onClickItem = (filter: IFilter) => {
    const { id } = filter
    if (settings.selectedFilters?.includes(id)) {
      setSettings(
        'selectedFilters',
        settings.selectedFilters?.filter((item) => item !== id),
      )
      return
    }
    const selectedKeys = [...new Set([...(settings.selectedFilters || []), id])]
    setSettings('selectedFilters', selectedKeys)
  }

  return (
    <Dropdown
      autoFocus
      trigger={['click']}
      placement="bottomRight"
      open={open}
      onOpenChange={setOpen}
      dropdownRender={() => {
        return (
          <div
            className="rounded-md bg-white shadow-lg dark:bg-[#333]"
            tabIndex={-1}
            onFocus={(event) => {
              if (event.target === event.currentTarget) hideDoneCheckbox.current?.focus()
            }}
          >
            <div className="border-b px-4 py-2" title={t('Hide completed and canceled tasks')}>
              <Checkbox
                ref={hideDoneCheckbox}
                checked={hideCompleted}
                onChange={(event) => setSettings('viewOptions.hideCompleted', event.target.checked)}
              >
                {t('Hide done')}
              </Checkbox>
            </div>
            {settings.filters?.length ? (
              <div className="flex flex-col gap-1 border-b px-2 py-2">
                {settings.filters.map((filter) => {
                  const isSelected = settings.selectedFilters?.includes(filter.id)
                  return (
                    <div
                      key={filter.id}
                      className={cn(
                        `flex min-w-[120px] cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 hover:bg-gray-300 dark:bg-[#333]
                        dark:hover:bg-[#555]`,
                        {
                          'bg-gray-200 dark:bg-[#444]': isSelected,
                        },
                      )}
                      onClick={() => onClickItem(filter)}
                    >
                      <div className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: filter.color }}></span>
                        {filter.name}
                      </div>
                      <IoMdCheckmark className={cn('invisible', { visible: isSelected })} />
                    </div>
                  )
                })}
              </div>
            ) : null}
            <SettingsModal initialTab="filters">
              <div
                onClick={() => setOpen(false)}
                className="cursor-pointer px-4 py-2 text-blue-400 hover:text-blue-500"
              >
                Edit Filters
              </div>
            </SettingsModal>
          </div>
        )
      }}
    >
      <button
        type="button"
        className="flex !appearance-none items-center border-0 !bg-transparent p-0"
        aria-label={t('Filters')}
        aria-expanded={open}
      >
        <Badge count={activeCount} size="small" color="#60A5FA">
          <FiFilter aria-hidden="true" className="text-lg" />
        </Badge>
      </button>
    </Dropdown>
  )
}

export default Filter
