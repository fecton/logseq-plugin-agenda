import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'jotai'
import { afterEach, expect, test, vi } from 'vitest'

import useSettings from '@/Agenda3/hooks/useSettings'

import GeneralSettingsForm from './GeneralSettingsForm'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (value: string) => value }) }))

const storage = vi.hoisted(() => {
  const values = new Map<string, string>()
  const local = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
  vi.stubGlobal('localStorage', local)
  return local
})

function Settings() {
  const { initializeSettings } = useSettings()
  return (
    <>
      <button onClick={initializeSettings}>Load settings</button>
      <GeneralSettingsForm />
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('opts in independently and restores the last valid saved limit on reload', async () => {
  const load = () =>
    render(
      <Provider>
        <Settings />
      </Provider>,
    )
  const initial = load()
  fireEvent.click(screen.getByRole('button', { name: 'Load settings' }))
  const toggle = screen.getByRole('checkbox', { name: 'Enable daily task limit' })
  const limit = screen.getByRole('textbox', { name: 'Tasks per day' })
  expect(toggle).not.toBeChecked()
  expect(limit).toBeDisabled()
  expect(limit).toHaveValue('5')

  fireEvent.click(toggle)
  expect(limit).toBeEnabled()
  fireEvent.change(limit, { target: { value: '8' } })
  await waitFor(() =>
    expect(JSON.parse(storage.getItem('settings') ?? '{}')).toMatchObject({ general: { dailyTaskLimit: 8 } }),
  )
  for (const invalid of ['', '0', '-3', '2.5', '9007199254740992']) {
    fireEvent.change(limit, { target: { value: invalid } })
    fireEvent.blur(limit)
    await waitFor(() => expect(limit).toHaveValue('8'))
  }
  fireEvent.click(toggle)
  expect(limit).toBeDisabled()
  expect(JSON.parse(storage.getItem('settings') ?? '{}')).toMatchObject({
    general: { dailyTaskLimitEnabled: false, dailyTaskLimit: 8 },
  })
  initial.unmount()

  load()
  fireEvent.click(screen.getByRole('button', { name: 'Load settings' }))
  expect(screen.getByRole('checkbox', { name: 'Enable daily task limit' })).not.toBeChecked()
  expect(screen.getByRole('textbox', { name: 'Tasks per day' })).toHaveValue('8')
})
