import { useEffect, useState } from 'react'
import { dayKey } from './operations'

type View = 'list' | 'grid'

function readAgenda(key: string) {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    const date = stored?.savedOn === dayKey() && typeof stored.date === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(stored.date)
      && dayKey(stored.date + 'T12:00:00-03:00') === stored.date ? stored.date as string : null
    return {
      date,
      professional: typeof stored?.professional === 'string' ? stored.professional as string : '',
      selected: Array.isArray(stored?.selected) && stored.selected.every((id: unknown) => typeof id === 'string')
        ? stored.selected as string[] : null,
      view: stored?.view === 'grid' ? 'grid' : 'list',
    } as const
  } catch {
    return null
  }
}

// Layouts remount on account changes. Keep dialogs, searches and customer data out of storage.
export function useAgendaView(scope: string) {
  const key = 'machado:agenda:v1:' + scope
  const [saved] = useState(() => readAgenda(key))
  const [date, setDate] = useState<string | null>(saved?.date ?? null)
  const [professional, setProfessional] = useState(saved?.professional ?? '')
  const [selected, setSelected] = useState<string[] | null>(saved?.selected ?? null)
  const [view, setView] = useState<View>(saved?.view ?? 'list')
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ savedOn: dayKey(), date, professional, selected, view }))
    } catch {
      // Navigation still preserves the in-memory selection when storage is unavailable.
    }
  }, [key, date, professional, selected, view])
  return { date: date || dayKey(), setDate, professional, setProfessional, selected, setSelected, view, setView }
}

export type AgendaView = ReturnType<typeof useAgendaView>
