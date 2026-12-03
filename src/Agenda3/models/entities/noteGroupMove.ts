import { atom } from 'jotai'

import { moveNoteGroupBlocks, type NoteGroupMove } from '@/Agenda3/helpers/noteGroupMove'
import { serializeTaskWrites } from '@/Agenda3/helpers/taskSessions'

import { logseqAtom } from '../logseq'
import { settingsAtom } from '../settings'
import { agendaEntitiesAtom, invalidateEntitiesAtom, refreshEntitiesAtom } from './entities'

export const moveNoteGroupAtom = atom(null, async (get, set, move: NoteGroupMove) => {
  if (move.from === move.to) return
  const graphPath = get(logseqAtom).currentGraph?.path
  const isSameGraph = () => get(logseqAtom).currentGraph?.path === graphPath
  const settings = get(settingsAtom)

  await serializeTaskWrites(move.memberTaskIds, async () => {
    if (!isSameGraph()) throw new Error('The active graph changed.')
    set(invalidateEntitiesAtom)
    try {
      const tasks = await moveNoteGroupBlocks(move, settings, isSameGraph)
      if (!isSameGraph()) return
      set(invalidateEntitiesAtom)
      if (get(settingsAtom) !== settings) {
        await set(refreshEntitiesAtom).catch(() => undefined)
        return
      }
      const updates = new Map(tasks.map((task) => [task.id, task]))
      const filtered = Boolean(settings.selectedFilters?.length)
      set(agendaEntitiesAtom, (entities) =>
        entities.flatMap((task) => {
          const updated = updates.get(task.id)
          if (!updated) return [task]
          return !filtered || updated.filters?.length ? [{ ...task, ...updated }] : []
        }),
      )
    } catch (error) {
      if (isSameGraph()) {
        set(invalidateEntitiesAtom)
        await set(refreshEntitiesAtom).catch(() => undefined)
      }
      throw error
    }
  })
})
