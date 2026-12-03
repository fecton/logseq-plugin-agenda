import type { BlockEntity } from '@logseq/libs/dist/LSPlugin'
import dayjs, { type Dayjs } from 'dayjs'

import type { Settings } from '@/Agenda3/models/settings'
import type { AgendaEntity } from '@/types/entity'
import { replaceDateInfo } from '@/util/util'

import { buildBlockDateUpdate, buildBlockSessionsUpdate, transformBlockToBlockFromQuery } from './block'
import { isLogseqRepeating } from './nativeRepeat'
import { transformBlockToAgendaEntity } from './task'

const DATE_FORMAT = 'YYYY-MM-DD'
const CHANGED_GROUP = 'A task in this group changed. Refresh Agenda and try again.'

export type NoteGroupMove = {
  from: string
  to: string
  noteId: string
  memberTaskIds: readonly string[]
}

export function canMoveTaskWithGroup(task: AgendaEntity): task is AgendaEntity & { start: Dayjs } {
  return Boolean(
    task.start?.isValid() &&
      !(task.allDay && task.end) &&
      !task.recurringPast &&
      !isLogseqRepeating(task) &&
      !task.recurrence &&
      !task.recurrenceError &&
      !task.sessionsError,
  )
}

type BlockChange = { id: string; before: string; after: string }

async function prepareMove(block: BlockEntity, move: NoteGroupMove, settings: Settings): Promise<BlockChange> {
  const original = await transformBlockToBlockFromQuery(block)
  if (!original || original.page.uuid !== move.noteId) throw new Error(CHANGED_GROUP)
  const task = await transformBlockToAgendaEntity(original, { ...settings, selectedFilters: [] }, [])
  if (!canMoveTaskWithGroup(task)) throw new Error('Every task in this group must be movable.')
  const to = dayjs(move.to)
  let after: string
  if (task.sessions !== undefined) {
    if (!task.sessions.some(({ start }) => start.format(DATE_FORMAT) === move.from)) throw new Error(CHANGED_GROUP)
    after = buildBlockSessionsUpdate(block, { type: 'move-day', from: move.from, to: move.to }).content
  } else {
    if (task.start.format(DATE_FORMAT) !== move.from) throw new Error(CHANGED_GROUP)
    const start = task.allDay ? to : replaceDateInfo(task.start, to)
    after = buildBlockDateUpdate(block, { start, allDay: task.allDay })
  }
  return { id: block.uuid, before: block.content, after }
}

export async function moveNoteGroupBlocks(move: NoteGroupMove, settings: Settings, isSameGraph: () => boolean) {
  const ids = [...new Set(move.memberTaskIds)]
  const to = dayjs(move.to)
  if (ids.length < 2 || !to.isValid() || to.format(DATE_FORMAT) !== move.to) throw new Error(CHANGED_GROUP)
  const ensureGraph = () => {
    if (!isSameGraph()) throw new Error('The active graph changed.')
  }
  ensureGraph()
  // Validate every member before writing, including session overlaps on the destination day.
  const changes = await Promise.all(
    ids.map(async (id) => {
      const block = await logseq.Editor.getBlock(id)
      if (!block || block.uuid !== id) throw new Error(CHANGED_GROUP)
      return prepareMove(block, move, settings)
    }),
  )

  const attempted: BlockChange[] = []
  try {
    for (const change of changes) {
      ensureGraph()
      const current = await logseq.Editor.getBlock(change.id)
      if (current?.content !== change.before) throw new Error(CHANGED_GROUP)
      ensureGraph()
      attempted.push(change)
      await logseq.Editor.updateBlock(change.id, change.after)
    }
    ensureGraph()
    const updated = await Promise.all(
      changes.map(async (change) => {
        const block = await logseq.Editor.getBlock(change.id)
        if (block?.content !== change.after) throw new Error(CHANGED_GROUP)
        const updatedBlock = await transformBlockToBlockFromQuery(block)
        if (!updatedBlock) throw new Error(CHANGED_GROUP)
        return transformBlockToAgendaEntity(updatedBlock, settings)
      }),
    )
    ensureGraph()
    return updated
  } catch (error) {
    // Restore only content this move wrote. Leave concurrent changes intact.
    let restored = true
    for (const change of attempted.reverse()) {
      try {
        ensureGraph()
        const current = await logseq.Editor.getBlock(change.id)
        if (current?.content === change.before) continue
        if (current?.content !== change.after) throw new Error(CHANGED_GROUP)
        ensureGraph()
        await logseq.Editor.updateBlock(change.id, change.before)
        if ((await logseq.Editor.getBlock(change.id))?.content !== change.before) throw new Error(CHANGED_GROUP)
      } catch {
        restored = false
      }
    }
    if (!restored) throw new Error('Could not restore every task after the group move. Review their dates in Logseq.')
    throw error
  }
}
