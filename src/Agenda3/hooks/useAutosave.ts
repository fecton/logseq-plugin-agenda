import { useEffect, useRef, useState } from 'react'

export class InvalidAutosaveValue extends Error {}

type Save = (isCurrent: () => boolean) => void | Promise<void>

function createAutosave(notify: () => void) {
  type Edit = { key: string; save: Save; timer?: ReturnType<typeof setTimeout> }
  const pending = new Map<string, Edit>()
  const latest = new Map<string, Edit>()
  const invalid = new Map<string, string>()
  const failed = new Map<string, { edit: Edit; message: string }>()
  let running: Promise<void> | undefined

  const run = () => {
    if (running) return running
    running = Promise.resolve()
      .then(async () => {
        let edit = [...pending.values()].find((entry) => !entry.timer)
        while (edit) {
          const current = edit
          const isCurrent = () => latest.get(current.key) === current
          pending.delete(current.key)
          try {
            await current.save(isCurrent)
          } catch (error) {
            if (isCurrent()) {
              const message = error instanceof Error ? error.message : 'Could not save changes. Please try again.'
              if (error instanceof InvalidAutosaveValue) invalid.set(current.key, message)
              else failed.set(current.key, { edit: current, message })
            }
          }
          edit = [...pending.values()].find((entry) => !entry.timer)
        }
      })
      .finally(() => {
        running = undefined
        if ([...pending.values()].some((entry) => !entry.timer)) void run()
        notify()
      })
    return running
  }

  const replace = (key: string) => {
    clearTimeout(pending.get(key)?.timer)
    pending.delete(key)
    latest.delete(key)
    invalid.delete(key)
    failed.delete(key)
  }

  const change = (key: string, save: Save, delay = 0) => {
    replace(key)
    const edit: Edit = { key, save }
    latest.set(key, edit)
    pending.set(key, edit)
    if (delay) {
      edit.timer = setTimeout(() => {
        edit.timer = undefined
        void run()
      }, delay)
    } else {
      void run()
    }
    notify()
  }

  return {
    change,
    reject(key: string, message: string) {
      replace(key)
      invalid.set(key, message)
      notify()
    },
    clear(key?: string) {
      if (key !== undefined) replace(key)
      else for (const entry of [...latest.keys(), ...invalid.keys()]) replace(entry)
      notify()
    },
    async flush() {
      while (pending.size || running) {
        for (const edit of pending.values()) {
          clearTimeout(edit.timer)
          edit.timer = undefined
        }
        await run()
      }
      return failed.size === 0
    },
    retry() {
      for (const { edit } of [...failed.values()]) change(edit.key, edit.save)
    },
    get saving() {
      return pending.size > 0 || Boolean(running)
    },
    get errors() {
      return [...invalid.values(), ...[...failed.values()].map(({ message }) => message)]
    },
    get failed() {
      return failed.size > 0
    },
  }
}

export const AUTOSAVE_DELAY = 400

export default function useAutosave() {
  const [, refresh] = useState(0)
  const mounted = useRef(false)
  const [autosave] = useState(() =>
    createAutosave(() => {
      if (mounted.current) refresh((version) => version + 1)
    }),
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void autosave.flush()
    }
  }, [autosave])

  return autosave
}
