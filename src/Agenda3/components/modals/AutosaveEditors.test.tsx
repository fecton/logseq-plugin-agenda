import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider, useAtomValue } from 'jotai'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { genAgendaDrawerText } from '@/Agenda3/helpers/block'
import { agendaEntitiesAtom } from '@/Agenda3/models/entities/entities'
import { reviewDayAtom } from '@/Agenda3/models/entities/needsReview'
import type { Filter } from '@/Agenda3/models/settings'
import '@/register/dayjs'
import type { AgendaEntity } from '@/types/entity'
import type { AgendaObjective, AgendaObjectiveWithTasks } from '@/types/objective'
import type { AgendaTaskWithStart } from '@/types/task'
import { getOS } from '@/util/util'

import NeedsReview, { ReviewTask } from '../NeedsReview'
import ObjectiveCard from '../kanban/taskCard/ObjectiveCard'
import TaskCard from '../kanban/taskCard/TaskCard'
import EditDialogHost from './EditDialogHost'
import EditFilterModal from './EditFilterModal'
import Sessions from './TaskModal/Sessions'
import TimeLog from './TaskModal/TimeLog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function mockBlock(task: AgendaEntity, content: string, marker = 'TODO') {
  const block = {
    uuid: task.id,
    marker,
    content,
    page: { id: 1 },
    format: 'markdown',
    scheduled: task.start ? Number(task.start.format('YYYYMMDD')) : undefined,
  }
  const updateBlock = vi.fn(async (_id: string, updated: string) => {
    block.content = updated
    block.marker = updated.split(' ')[0]
  })
  vi.stubGlobal('logseq', {
    App: { getCurrentGraphFavorites: async () => [] },
    Editor: {
      getBlock: async () => ({ ...block }),
      getPage: async () => ({ uuid: 'page', originalName: 'Work' }),
      updateBlock,
    },
  })
  return { updateBlock, block }
}

const task = {
  id: 'one',
  title: 'Before',
  showTitle: 'Before',
  start: dayjs('2026-11-24'),
  allDay: true,
  status: 'todo',
  project: { id: 'page', originalName: 'Work' },
  rawBlock: {},
} as AgendaTaskWithStart

test('task card and review open the same persistent editor across a source card disappearing', async () => {
  const { updateBlock, block } = mockBlock(task, 'TODO Before\nSCHEDULED: <2026-11-24 Tue>')
  function Sources() {
    const [current] = useAtomValue(agendaEntitiesAtom) as AgendaTaskWithStart[]
    return (
      <>
        {current.title === 'Before' && <TaskCard task={current} />}
        <ReviewTask task={current} />
      </>
    )
  }
  render(
    <Provider initialValues={[[agendaEntitiesAtom, [task]]]}>
      <Sources />
      <EditDialogHost />
    </Provider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Before' }))
  const dialog = screen.getByRole('dialog')
  const title = within(dialog).getByPlaceholderText('Title')
  expect(updateBlock).not.toHaveBeenCalled()
  fireEvent.change(title, { target: { value: 'After' } })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Before' })).not.toBeInTheDocument())
  expect(dialog).toBeVisible()
  expect(block.content).toContain('TODO After')
  fireEvent.change(title, { target: { value: 'Saved on close' } })
  fireEvent.click(within(dialog).getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(block.content).toContain('TODO Saved on close')

  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
  expect(screen.getByPlaceholderText('Title')).toHaveValue('Saved on close')
})

test.each(['1h30m', ''])(
  'saves estimation together and clears the card with estimated time set to %j',
  async (duration) => {
    const scheduled = { ...task, rawBlock: { ...task.rawBlock, scheduled: 20261124 }, priority: 'high' as const }
    const { updateBlock, block } = mockBlock(
      scheduled,
      'TODO Before\nSCHEDULED: <2026-11-24 Tue>\n:AGENDA:\npriority: high\n:END:\nKeep the notes.',
    )
    render(
      <Provider
        initialValues={[
          [agendaEntitiesAtom, [scheduled]],
          [reviewDayAtom, '2026-11-24'],
        ]}
      >
        <NeedsReview />
      </Provider>,
    )

    expect(screen.getByRole('tab', { name: 'Estimation (1)', selected: true })).toBeVisible()
    const card = screen.getByText('Before').closest('article')!
    const save = within(card).getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    expect(within(card).getByText('High')).toBeVisible()
    fireEvent.mouseDown(within(card).getByRole('combobox', { name: 'Size' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Size: M' }))
    expect(save).toBeEnabled()
    expect(updateBlock).not.toHaveBeenCalled()

    const input = within(card).getByRole('combobox', { name: 'Estimated Time' })
    if (duration) {
      for (const invalid of ['tomorrow', '0m']) {
        fireEvent.change(input, { target: { value: invalid } })
        fireEvent.click(save)
        expect(within(card).getByRole('alert')).toHaveTextContent('Enter a duration such as 30m or 1h30m.')
        expect(updateBlock).not.toHaveBeenCalled()
      }
      fireEvent.change(input, { target: { value: duration } })
      updateBlock.mockRejectedValueOnce(new Error('offline'))
      fireEvent.click(save)
      expect(await within(card).findByRole('alert')).toHaveTextContent('offline')
      expect(input).toHaveValue(duration)
      expect(save).toBeEnabled()
    }

    fireEvent.click(save)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Estimation (0)', selected: true })).toBeVisible())
    expect(card).not.toBeInTheDocument()
    expect(block.content).toContain(duration ? 'estimated: 1h30m' : 'estimateSkipped: true')
    expect(block.content).toContain('size: M')
    expect(block.content).toContain('priority: high')
    expect(block.content).toContain('SCHEDULED: <2026-11-24 Tue>')
    expect(block.content).toContain('Keep the notes.')
  },
)

test('objective title autosaves while keeping the current Logseq workflow marker', async () => {
  const objective = {
    ...task,
    id: 'goal',
    status: 'todo',
    title: 'Goal',
    showTitle: 'Goal',
    start: undefined,
    objective: { type: 'month', year: 2026, number: 11 },
  } satisfies AgendaObjective
  const drawer = genAgendaDrawerText({ objective: objective.objective })
  const { updateBlock, block } = mockBlock(objective, 'DOING Goal\n' + drawer + '\nKeep the notes.', 'DOING')
  function Objective() {
    const [current] = useAtomValue(agendaEntitiesAtom) as AgendaObjectiveWithTasks[]
    return <ObjectiveCard objective={current} />
  }
  render(
    <Provider initialValues={[[agendaEntitiesAtom, [objective]]]}>
      <Objective />
      <EditDialogHost />
    </Provider>,
  )
  fireEvent.click(screen.getByText('Goal'))
  expect(updateBlock).not.toHaveBeenCalled()
  fireEvent.change(screen.getByPlaceholderText('Objective Title'), { target: { value: 'Changed goal' } })
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(block.content).toBe('DOING Changed goal\n' + drawer + '\nKeep the notes.')
  fireEvent.click(screen.getByText('Changed goal'))
  expect(screen.getByPlaceholderText('Objective Title')).toHaveValue('Changed goal')
})

test('the status shortcut opens the menu and status autosaves without closing or losing a pending title', async () => {
  const content = 'TODO Before\nSCHEDULED: <2026-11-24 Tue>\nnotes:: keep'
  const { updateBlock, block } = mockBlock(task, content)
  function Card() {
    const [current] = useAtomValue(agendaEntitiesAtom) as AgendaTaskWithStart[]
    return <TaskCard task={current} />
  }
  render(
    <Provider initialValues={[[agendaEntitiesAtom, [task]]]}>
      <Card />
      <EditDialogHost />
    </Provider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Before' }))
  const dialog = within(screen.getByRole('dialog'))
  const title = dialog.getByPlaceholderText('Title')
  fireEvent.change(title, { target: { value: 'Debounced title' } })
  updateBlock.mockRejectedValueOnce(new Error('offline'))
  fireEvent.keyDown(title, { code: 'Enter', key: 'Enter', [getOS() === 'mac' ? 'metaKey' : 'ctrlKey']: true })
  const menu = within(await dialog.findByRole('menu'))
  expect(menu.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
    'TODO',
    'DOING',
    'LATER',
    'NOW',
    'WAITING',
    'DONE',
    'CANCELED',
  ])
  const choice = menu.getByRole('menuitemradio', { name: 'DOING' })
  expect(getComputedStyle(choice).pointerEvents).toBe('auto')
  fireEvent.click(choice)
  expect(await dialog.findByRole('alert')).toHaveTextContent('offline')
  expect(dialog.getByRole('button', { name: 'Change status: TODO' })).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Retry save' }))
  expect(await dialog.findByRole('button', { name: 'Change status: DOING' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Change status: DOING' })).toHaveLength(2)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(block.content).toBe(content.replace('TODO Before', 'DOING Debounced title'))
})

test('filter closes with independent edits saved and an invalid query restored on reopen', async () => {
  const invalidQuery = vi.fn().mockRejectedValue(new Error('Invalid query'))
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {} }))
  vi.stubGlobal('logseq', { DB: { datascriptQuery: invalidQuery } })
  const initial: Filter = { id: 'filter', name: 'Personal', color: '#334455', query: '(task TODO)' }
  function Filters() {
    const [filter, setFilter] = useState(initial)
    return (
      <EditFilterModal
        type="edit"
        initialValues={filter}
        onChange={(patch) => setFilter((current) => ({ ...current, ...patch }))}
      >
        <button>{filter.name}</button>
      </EditFilterModal>
    )
  }
  render(<Filters />)
  fireEvent.click(screen.getByRole('button', { name: 'Personal' }))
  expect(invalidQuery).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('textbox', { name: 'Filter Name' }), { target: { value: 'Updated' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Query' }), { target: { value: '[' } })
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(invalidQuery).toHaveBeenCalledWith('[')
  fireEvent.click(screen.getByRole('button', { name: 'Updated' }))
  expect(screen.getByRole('textbox', { name: 'Filter Name' })).toHaveValue('Updated')
  expect(screen.getByRole('textbox', { name: 'Query' })).toHaveValue(initial.query)
})

test('choosing a session time applies immediately and keeps its duration', () => {
  const onChange = vi.fn()
  const start = dayjs('2026-11-24T13:00')
  render(<Sessions value={[{ id: 'one', start, end: start.add(60, 'minute') }]} onChange={onChange} />)
  const time = screen.getByRole('combobox', { name: 'Session time 1' })
  fireEvent.mouseDown(time)
  fireEvent.change(time, { target: { value: '14:30' } })
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('14:30', { selector: '.ant-select-item-option-content' }))
  expect(onChange.mock.lastCall?.[0]).toEqual([
    { id: 'one', start: start.add(90, 'minute'), end: start.add(150, 'minute') },
  ])
})

test('changing a manual log date moves both timestamps and keeps an overnight duration', () => {
  const onChange = vi.fn()
  const start = dayjs('2026-11-24T23:00:15')
  const end = start.add(90, 'minute')
  render(<TimeLog value={{ start, end, amount: 90 }} onChange={onChange} />)
  fireEvent.click(screen.getByText(/11-24 23:00-00:30/))
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTitle('2026-11-25'))
  expect(onChange).toHaveBeenCalledWith({ start: start.add(1, 'day'), end: end.add(1, 'day'), amount: 90 })
})
