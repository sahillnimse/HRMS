import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3,
  Briefcase,
  Calendar,
  Clock,
  EyeOff,
  LayoutDashboard,
  Moon,
  Rows3,
  Search,
  Shield,
  Sparkles,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useBlindMode } from '@/contexts/BlindModeContext'
import { useTheme } from '@/contexts/ThemeContext'
import { cn } from '@/lib/utils'
import type { CandidateSearchResponse, JobItem } from '@/types'

const RECENT_KEY = 'hrms_cmd_recent'

interface RecentEntry {
  id: string
  label: string
  sublabel: string
  to: string
  kind: 'candidate' | 'job' | 'page'
}

interface PaletteItem {
  id: string
  group: 'Natural Language' | 'Candidates' | 'Jobs' | 'Quick Actions' | 'Recent'
  label: string
  sublabel?: string
  icon: typeof Search
  onSelect: () => void
}

export function recordRecentItem(entry: RecentEntry) {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    const list: RecentEntry[] = raw ? JSON.parse(raw) : []
    const next = [entry, ...list.filter((i) => i.to !== entry.to)].slice(0, 6)
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage issues
  }
}

function readRecentItems(): RecentEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    return raw ? (JSON.parse(raw) as RecentEntry[]) : []
  } catch {
    return []
  }
}

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate()
  const { canWrite, isAdmin } = useAuth()
  const { blindMode, toggleBlindMode } = useBlindMode()
  const { cycleTheme, toggleDensity, resolvedTheme, density } = useTheme()

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 180)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setDebouncedQuery('')
      setActiveIndex(0)
      window.setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  // Live candidate search (staleTime <= 30s per A6)
  const { data: candData } = useQuery({
    queryKey: queryKeys.candidates.search({ q: debouncedQuery, page_size: 5, scope: 'palette' }),
    queryFn: async () => {
      if (debouncedQuery) {
        return (
          await api.get<CandidateSearchResponse>('/candidates/search', {
            params: { q: debouncedQuery, page_size: 5 },
          })
        ).data.items
      }
      return (await api.get<{ items: CandidateSearchResponse['items'] }>('/candidates/', { params: { page_size: 4 } })).data.items
    },
    enabled: open,
    staleTime: 30_000,
  })

  // Live jobs list (staleTime <= 30s per A6)
  const { data: jobsData = [] } = useQuery({
    queryKey: queryKeys.jobs.list({ search: debouncedQuery || undefined, scope: 'palette' }),
    queryFn: async () =>
      (
        await api.get<JobItem[]>('/jobs/', {
          params: debouncedQuery ? { search: debouncedQuery } : undefined,
        })
      ).data.slice(0, 5),
    enabled: open,
    staleTime: 30_000,
  })

  const go = (to: string, recent?: RecentEntry) => {
    if (recent) recordRecentItem(recent)
    onClose()
    navigate(to)
  }

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = []
    const q = query.trim()

    if (q.length >= 2) {
      list.push({
        id: 'nl-handoff',
        group: 'Natural Language',
        label: `Search naturally: "${q}"`,
        sublabel: 'Parse skills, years, city & notice period on Dashboard',
        icon: Wand2,
        onSelect: () => {
          onClose()
          navigate(`/?nl=${encodeURIComponent(q)}`)
        },
      })
    }

    ;(candData || []).forEach((c) => {
      const label = blindMode ? `Candidate #${c.id.slice(0, 6)}` : c.full_name
      list.push({
        id: `cand-${c.id}`,
        group: 'Candidates',
        label,
        sublabel: `${c.primary_domain} · ${c.years_experience} yrs`,
        icon: Users,
        onSelect: () =>
          go(`/candidates/${c.id}`, {
            id: c.id,
            label,
            sublabel: c.primary_domain,
            to: `/candidates/${c.id}`,
            kind: 'candidate',
          }),
      })
    })

    jobsData.forEach((j) => {
      list.push({
        id: `job-${j.id}`,
        group: 'Jobs',
        label: j.title,
        sublabel: `${j.department || 'General'} · ${j.status}`,
        icon: Briefcase,
        onSelect: () =>
          go(`/jobs/${j.id}`, {
            id: j.id,
            label: j.title,
            sublabel: j.department || 'Job',
            to: `/jobs/${j.id}`,
            kind: 'job',
          }),
      })
    })

    if (!q) {
      readRecentItems().forEach((rec) => {
        list.push({
          id: `recent-${rec.to}`,
          group: 'Recent',
          label: rec.label,
          sublabel: rec.sublabel,
          icon: Clock,
          onSelect: () => go(rec.to),
        })
      })
    }

    const actions: PaletteItem[] = [
      {
        id: 'act-dashboard',
        group: 'Quick Actions',
        label: 'Go to Dashboard',
        sublabel: 'KPI overview & search',
        icon: LayoutDashboard,
        onSelect: () => go('/'),
      },
      {
        id: 'act-candidates',
        group: 'Quick Actions',
        label: 'Browse All Candidates',
        icon: Users,
        onSelect: () => go('/candidates'),
      },
      {
        id: 'act-jobs',
        group: 'Quick Actions',
        label: 'Open Jobs & Kanban Pipelines',
        icon: Briefcase,
        onSelect: () => go('/jobs'),
      },
      {
        id: 'act-interviews',
        group: 'Quick Actions',
        label: 'Interviews & Scorecards',
        icon: Calendar,
        onSelect: () => go('/interviews'),
      },
      {
        id: 'act-analytics',
        group: 'Quick Actions',
        label: 'Hiring Analytics',
        icon: BarChart3,
        onSelect: () => go('/analytics'),
      },
      ...(canWrite
        ? [
            {
              id: 'act-upload',
              group: 'Quick Actions' as const,
              label: 'Upload Resume (PDF / DOCX)',
              sublabel: 'Parse & review new candidate CV',
              icon: Upload,
              onSelect: () => go('/upload'),
            },
          ]
        : []),
      ...(isAdmin
        ? [
            {
              id: 'act-privacy',
              group: 'Quick Actions' as const,
              label: 'Privacy, Retention & Admin Tools',
              icon: Shield,
              onSelect: () => go('/privacy'),
            },
          ]
        : []),
      {
        id: 'act-blind',
        group: 'Quick Actions',
        label: `Toggle Blind Screening (currently ${blindMode ? 'ON' : 'OFF'})`,
        icon: EyeOff,
        onSelect: () => {
          toggleBlindMode()
          onClose()
        },
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        label: `Switch Color Theme (currently ${resolvedTheme})`,
        icon: Moon,
        onSelect: () => {
          cycleTheme()
          onClose()
        },
      },
      {
        id: 'act-density',
        group: 'Quick Actions',
        label: `Toggle Density (currently ${density})`,
        icon: Rows3,
        onSelect: () => {
          toggleDensity()
          onClose()
        },
      },
    ]

    const qLow = q.toLowerCase()
    actions
      .filter((a) => !qLow || a.label.toLowerCase().includes(qLow) || (a.sublabel || '').toLowerCase().includes(qLow))
      .forEach((a) => list.push(a))

    return list
  }, [
    query,
    candData,
    jobsData,
    blindMode,
    canWrite,
    isAdmin,
    resolvedTheme,
    density,
    toggleBlindMode,
    cycleTheme,
    toggleDensity,
  ])

  useEffect(() => {
    setActiveIndex(0)
  }, [items.length])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault()
        items[activeIndex].onSelect()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, items, activeIndex, onClose])

  if (!open) return null

  const groups = Array.from(new Set(items.map((i) => i.group)))

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl animate-scale-in"
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search size={17} className="shrink-0 text-brand-600 dark:text-brand-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search candidates, jobs, actions, or type a natural query…"
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear command query"
              className="rounded p-1 text-muted-foreground hover:bg-surface-raised hover:text-foreground"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden rounded border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            ESC
          </kbd>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No matching candidates, jobs, or actions.
            </div>
          ) : (
            groups.map((grp) => (
              <div key={grp} className="mb-2 last:mb-0">
                <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {grp}
                </p>
                {items
                  .filter((i) => i.group === grp)
                  .map((item) => {
                    const idx = items.indexOf(item)
                    const active = idx === activeIndex
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={item.onSelect}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition',
                          active
                            ? 'bg-accent text-accent-foreground'
                            : 'text-foreground hover:bg-surface-raised',
                        )}
                      >
                        <Icon size={15} className="shrink-0 opacity-75" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{item.label}</p>
                          {item.sublabel && (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.sublabel}
                            </p>
                          )}
                        </div>
                        {item.group === 'Natural Language' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-semibold text-brand-600 dark:text-brand-300">
                            <Sparkles size={10} /> NL Search
                          </span>
                        )}
                      </button>
                    )
                  })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-surface-raised/70 px-4 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ navigate · Enter select · Esc close</span>
          <span>Live cache (≤30s)</span>
        </div>
      </div>
    </div>
  )
}
