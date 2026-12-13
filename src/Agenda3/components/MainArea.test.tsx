import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import dayjs from 'dayjs'
import { Provider, useAtomValue } from 'jotai'
import { afterEach, expect, test, vi } from 'vitest'

import type { DateView } from '../helpers/dateViews'
import { appAtom } from '../models/app'
import { dateViewAtom } from '../models/dateView'
import { type Settings, settingsAtom } from '../models/settings'
import MainArea from './MainArea'

vi.mock('./kanban/KanBan', () => ({ default: () => <div>Task board</div> }))
vi.mock('./calendar/Calendar', () => ({ default: () => <div>Calendar grid</div> }))
vi.mock('./modals/SettingsModal', () => ({ default: () => null }))
vi.mock('./UploadIcs', () => ({ default: () => null }))
vi.mock('@/Agenda3/helpers/umami', () => ({ track: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

function State() {
  const app = useAtomValue(appAtom)
  const range = useAtomValue(dateViewAtom)
  return (
    <output data-testid="state">
      {app.view}:{app.anchorDate}:{range.view}:{range.days.length}
    </output>
  )
}
function mount(dateRange?: DateView, initialSettings?: Partial<Settings>) {
  return render(
    <Provider
      initialValues={[
        [appAtom, { view: 'tasks', anchorDate: '2026-11-29', rightSidebarFolded: false, sidebarType: 'timebox' }],
        [
          settingsAtom,
          { isInitialized: true, general: { startOfWeek: 0 }, viewOptions: { dateRange }, ...initialSettings },
        ],
      ]}
    >
      <MainArea />
      <State />
    </Provider>,
  )
}
afterEach(() => {
  cleanup()
  localStorage.clear()
})
const key = (code: string) => fireEvent.keyDown(document, { code })

test('shared controls retain the anchor across modes and persist only the range preference', async () => {
  mount()
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-11-29:workWeek:5')
  expect(screen.getByRole('heading')).toHaveTextContent('23 Nov – 27 Nov 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Date range' }))
  fireEvent.click(await screen.findByRole('menuitemradio', { name: '3 days' }))
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-11-29:threeDays:3')
  fireEvent.click(screen.getByRole('radio', { name: /Calendar/ }))
  expect(screen.getByTestId('state')).toHaveTextContent('calendar:2026-11-29:threeDays:3')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByTestId('state')).toHaveTextContent('calendar:2026-12-02:threeDays:3')
  key('KeyT')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-12-02:threeDays:3')
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem('settings')!)).toMatchObject({ viewOptions: { dateRange: 'threeDays' } }),
  )
  expect(localStorage.getItem('settings')).not.toContain('anchorDate')
  fireEvent.click(screen.getByRole('button', { name: 'Today' }))
  expect(screen.getByTestId('state')).toHaveTextContent(`tasks:${dayjs().format('YYYY-MM-DD')}:threeDays:3`)
})

test('Hide done works without custom filters and shares the saved Date range setting', async () => {
  mount('day')
  const filters = screen.getByRole('button', { name: 'Filters' })
  fireEvent.click(filters)
  const hideDone = await screen.findByRole('checkbox', { name: 'Hide done' })
  expect(hideDone).not.toBeChecked()
  await waitFor(() => expect(hideDone).toHaveFocus())
  fireEvent.click(hideDone)
  expect(hideDone).toBeChecked()
  expect(within(filters).getByTitle('1')).toBeVisible()
  expect(JSON.parse(localStorage.getItem('settings')!)).toMatchObject({ viewOptions: { hideCompleted: true } })
  fireEvent.keyDown(hideDone, { key: 'Escape', keyCode: 27 })
  expect(filters).toHaveAttribute('aria-expanded', 'false')
  expect(filters).toHaveFocus()

  fireEvent.click(screen.getByRole('radio', { name: /Calendar/ }))
  const dateRange = screen.getByRole('button', { name: 'Date range' })
  fireEvent.click(dateRange)
  const hideClosed = await screen.findByRole('switch', { name: 'Hide completed and canceled tasks' })
  expect(hideClosed).toBeChecked()
  fireEvent.click(hideClosed)
  fireEvent.click(dateRange)
  fireEvent.click(filters)
  expect(await screen.findByRole('checkbox', { name: 'Hide done' })).not.toBeChecked()
  expect(JSON.parse(localStorage.getItem('settings')!)).toMatchObject({ viewOptions: { hideCompleted: false } })
})

test('Hide done contributes to the badge without changing selected custom filters', async () => {
  const filter = { id: 'work', name: 'Work', query: '{{query [[Work]]}}', color: '#6495ed' }
  mount('day', {
    filters: [filter],
    selectedFilters: [filter.id],
    viewOptions: { dateRange: 'day', hideCompleted: true },
  })
  const filters = screen.getByRole('button', { name: 'Filters' })
  expect(within(filters).getByTitle('2')).toBeVisible()
  fireEvent.click(filters)
  const hideDone = await screen.findByRole('checkbox', { name: 'Hide done' })
  expect(hideDone).toBeChecked()
  fireEvent.click(hideDone)
  expect(within(filters).getByTitle('1')).toBeVisible()
  expect(JSON.parse(localStorage.getItem('settings')!)).toMatchObject({
    filters: [filter],
    selectedFilters: [filter.id],
    viewOptions: { hideCompleted: false },
  })
})

test('shortcuts toggle month/week and navigate once; typing and visible dialogs suppress them', () => {
  mount('day')
  key('KeyW')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-11-29:month:35')
  key('BracketRight')
  key('BracketRight')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-12-29:month:35')
  key('KeyW')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-12-29:week:7')
  const input = document.createElement('input')
  document.body.append(input)
  input.focus()
  key('KeyT')
  key('KeyW')
  key('BracketLeft')
  key('BracketLeft')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-12-29:week:7')
  input.remove()
  const dialog = document.createElement('div')
  dialog.setAttribute('role', 'dialog')
  document.body.append(dialog)
  key('KeyT')
  expect(screen.getByTestId('state')).toHaveTextContent('tasks:2026-12-29:week:7')
  dialog.style.display = 'none'
  key('KeyT')
  expect(screen.getByTestId('state')).toHaveTextContent('calendar:2026-12-29:week:7')
  dialog.remove()
})
