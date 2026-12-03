import { useAtomValue } from 'jotai'
import { useEffect, useMemo, useState } from 'react'

import type { App } from '@/Agenda3/models/app'
import { dateViewAtom } from '@/Agenda3/models/dateView'
import { calendarNoteGroupIdsAtom, kanbanNoteGroupIdsAtom } from '@/Agenda3/models/noteGroups'

const EMPTY_EXCEPTIONS: ReadonlySet<string> = new Set()

export function useNoteGroupExpansion(groupIds: string[], scope: string, defaultExpanded: boolean) {
  const [state, setState] = useState({ scope, exceptions: EMPTY_EXCEPTIONS })
  const exceptions = state.scope === scope ? state.exceptions : EMPTY_EXCEPTIONS
  const expandedIds = useMemo(
    () => new Set(groupIds.filter((id) => defaultExpanded !== exceptions.has(id))),
    [groupIds, defaultExpanded, exceptions],
  )
  const hasGroups = groupIds.length > 0
  const allExpanded = hasGroups && expandedIds.size === groupIds.length

  useEffect(() => {
    setState((current) => {
      if (current.scope !== scope) return { scope, exceptions: EMPTY_EXCEPTIONS }
      if (!current.exceptions.size) return current

      const visibleIds = new Set(groupIds)
      const retained = [...current.exceptions].filter((id) => visibleIds.has(id))
      return retained.length === current.exceptions.size ? current : { scope, exceptions: new Set(retained) }
    })
  }, [scope, groupIds])

  const toggleGroup = (id: string) => {
    setState((current) => {
      const next = new Set(current.scope === scope ? current.exceptions : EMPTY_EXCEPTIONS)
      if (!next.delete(id)) next.add(id)
      return { scope, exceptions: next }
    })
  }
  const toggleAll = () => {
    const expand = !allExpanded
    setState({ scope, exceptions: expand === defaultExpanded ? EMPTY_EXCEPTIONS : new Set(groupIds) })
  }
  return { expandedIds, hasGroups, allExpanded, toggleGroup, toggleAll }
}

export type NoteGroupExpansion = ReturnType<typeof useNoteGroupExpansion>

export function useDatedNoteGroupExpansion(view: App['view']) {
  const range = useAtomValue(dateViewAtom)
  const groupIds = useAtomValue(view === 'calendar' ? calendarNoteGroupIdsAtom : kanbanNoteGroupIdsAtom)
  const scope = `${view}:${range.view}:${range.visibleStart.valueOf()}:${range.visibleEnd.valueOf()}`
  return useNoteGroupExpansion(groupIds, scope, view === 'tasks')
}
