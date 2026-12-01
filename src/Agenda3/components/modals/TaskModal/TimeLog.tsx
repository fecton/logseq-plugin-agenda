import { Calendar, Popover } from 'antd'
import dayjs from 'dayjs'

import { genDurationString } from '@/Agenda3/helpers/block'
import EndTimeSelect from '@/components/TaskModal/components/EndTimeSelect'
import TimeSelect from '@/components/TaskModal/components/TimeSelect'
import { TIME_FORMATTER } from '@/constants/agenda'
import type { TimeLog } from '@/types/task'
import { replaceTimeInfo } from '@/util/util'

const TimeLogComponent = ({
  value,
  onChange,
  disabled,
}: {
  value: TimeLog
  onChange: (value: TimeLog) => void
  disabled?: boolean
}) => {
  const { start, end, amount } = value
  const startVal = start.format(TIME_FORMATTER)
  const endVal = end.format(TIME_FORMATTER)
  const updateStart = (val?: string) => {
    if (!val) return
    const _start = replaceTimeInfo(start, dayjs(val, TIME_FORMATTER))
    onChange({
      ...value,
      start: _start,
      end: _start.add(amount, 'minute'),
      amount,
    })
  }
  const updateEnd = (val?: string) => {
    if (!val) return
    const _end = replaceTimeInfo(start, dayjs(val, TIME_FORMATTER))
    if (!_end.isAfter(start)) return
    onChange({
      ...value,
      end: _end,
      amount: _end.diff(start, 'minute'),
    })
  }
  return (
    <Popover
      trigger={['click']}
      open={disabled ? false : undefined}
      destroyTooltipOnHide
      arrow={false}
      placement="bottomLeft"
      content={
        <div className="w-[300px] p-2">
          <Calendar
            fullscreen={false}
            defaultValue={start}
            onSelect={(date, { source }) => {
              if (source !== 'date') return
              const movedStart = replaceTimeInfo(date, start).second(start.second()).millisecond(start.millisecond())
              onChange({ ...value, start: movedStart, end: movedStart.add(end.diff(start), 'millisecond') })
            }}
          />
          <div className="mt-2 flex items-center gap-1 rounded-md border">
            <TimeSelect allowClear={false} placeholder="Start Time" value={startVal} onChange={updateStart} />
            {'-'}
            <EndTimeSelect
              allowClear={false}
              disabled={!start}
              placeholder="End Time"
              value={endVal}
              startTime={startVal}
              onChange={updateEnd}
            />
          </div>
        </div>
      }
    >
      <div className="cursor-pointer rounded px-3 py-1 text-xs text-gray-400 hover:bg-gray-100">
        {`${start.format('MM-DD')} ${start.format('HH:mm')}-${end.format('HH:mm')} (${genDurationString(amount)})`}
      </div>
    </Popover>
  )
}

export default TimeLogComponent
