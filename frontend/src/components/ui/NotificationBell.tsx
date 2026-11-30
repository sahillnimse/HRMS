import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, Calendar, CheckCheck, CheckCircle2 } from 'lucide-react'
import { api } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { useBlindMode } from '@/contexts/BlindModeContext'
import type { InterviewItem, StuckCandidatesAnalytics } from '@/types'

interface PersistedNotif {
  id: string
  title: string
  body: string
  link: string | null
  read_at: string | null
  created_at: string
}

export function NotificationBell() {
  const { blindMode } = useBlindMode()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const { data: persisted } = useQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: async () =>
      (await api.get<{ unread_count: number; items: PersistedNotif[] }>('/notifications/')).data,
    refetchInterval: 60_000,
  })

  const { data: interviews = [] } = useQuery({
    queryKey: queryKeys.interviews.mine(blindMode),
    queryFn: async () => {
      const res = await api.get<InterviewItem[]>('/interviews/mine', {
        params: blindMode ? { blind: true } : undefined,
      })
      const now = Date.now()
      return (res.data || []).filter(
        (iv) => iv.status === 'scheduled' && new Date(iv.scheduled_at).getTime() >= now - 3_600_000,
      )
    },
    refetchInterval: 60_000,
  })

  const { data: stuck } = useQuery({
    queryKey: queryKeys.analytics.stuck({ blind: blindMode, scope: 'bell' }),
    queryFn: async () => {
      const res = await api.get<StuckCandidatesAnalytics>('/analytics/stuck', {
        params: blindMode ? { blind: true } : undefined,
      })
      return res.data
    },
    refetchInterval: 60_000,
  })

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const unreadNotifs = persisted?.unread_count ?? 0
  const stuckCount = stuck?.total_stuck ?? 0
  const totalCount = unreadNotifs > 0 ? unreadNotifs : interviews.length + stuckCount

  const markRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`)
      await qc.invalidateQueries({ queryKey: queryKeys.notifications.all })
    } catch {
      // ignore
    }
  }

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read-all')
      await qc.invalidateQueries({ queryKey: queryKeys.notifications.all })
    } catch {
      // ignore
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${totalCount} items)`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground transition hover:border-brand-300 hover:bg-accent hover:text-foreground"
      >
        <Bell size={16} />
        {totalCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-coral-500 px-1 text-[10px] font-bold text-white tabular-metric">
            {totalCount > 99 ? '99+' : totalCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-full z-50 mt-2 w-80 rounded-2xl border border-border bg-surface p-3 shadow-xl animate-scale-in"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Notifications
            </span>
            <div className="flex items-center gap-2">
              {unreadNotifs > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline dark:text-brand-300"
                >
                  <CheckCheck size={12} />
                  Mark all
                </button>
              )}
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
              >
                View all
              </Link>
            </div>
          </div>

          <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto">
            {(persisted?.items ?? []).slice(0, 4).map((n) => (
              <Link
                key={n.id}
                to={n.link || '/notifications'}
                onClick={() => {
                  if (!n.read_at) void markRead(n.id)
                  setOpen(false)
                }}
                className="block rounded-xl border border-border bg-surface-raised p-2.5 text-xs transition hover:border-brand-300"
              >
                <p className="truncate font-semibold text-foreground">{n.title}</p>
                {n.body && <p className="truncate text-[11px] text-muted-foreground">{n.body}</p>}
              </Link>
            ))}

            {stuckCount > 0 && (
              <Link
                to="/analytics"
                onClick={() => setOpen(false)}
                className="flex items-start gap-2.5 rounded-xl border border-coral-200/70 bg-coral-50/60 p-2.5 text-xs transition hover:border-coral-300 dark:border-red-500/30 dark:bg-red-500/10"
              >
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-coral-600 dark:text-red-400" />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">
                    {stuckCount} candidate{stuckCount === 1 ? '' : 's'} past stage SLA
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    Longest: {stuck?.items[0]?.candidate_name} ({stuck?.items[0]?.days_in_stage.toFixed(0)}d)
                  </p>
                </div>
              </Link>
            )}

            {interviews.slice(0, 3).map((iv) => (
              <Link
                key={iv.id}
                to="/interviews"
                onClick={() => setOpen(false)}
                className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-raised p-2.5 text-xs transition hover:border-brand-300"
              >
                <Calendar size={15} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{iv.round_name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {iv.candidate_name || 'Candidate'} ·{' '}
                    {new Date(iv.scheduled_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </Link>
            ))}

            {totalCount === 0 && (persisted?.items ?? []).length === 0 && (
              <div className="flex flex-col items-center py-6 text-center">
                <CheckCircle2 size={22} className="text-emerald-500" />
                <p className="mt-2 text-xs font-semibold text-foreground">All caught up</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
