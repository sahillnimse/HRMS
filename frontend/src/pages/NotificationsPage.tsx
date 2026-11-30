import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'

interface NotifItem {
  id: string
  type: string
  title: string
  body: string
  link: string | null
  read_at: string | null
  created_at: string
}

interface NotifsPayload {
  unread_count: number
  items: NotifItem[]
}

export default function NotificationsPage() {
  const qc = useQueryClient()
  const addToast = useAddToast()

  const query = useQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: async () => (await api.get<NotifsPayload>('/notifications/')).data,
    refetchInterval: 60_000,
  })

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
      addToast('All notifications marked as read.', 'info')
    } catch {
      addToast('Could not mark notifications read', 'error')
    }
  }

  const items = query.data?.items ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Activity & Reminders"
        title="Notifications"
        description="Interview reminders, stuck-candidate SLA digests, parse job alerts, and DPDP compliance reminders."
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
            {(query.data?.unread_count ?? 0) > 0 && (
              <Button size="sm" onClick={() => void markAllRead()}>
                <CheckCheck size={14} />
                Mark all read
              </Button>
            )}
          </div>
        }
      />

      {query.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-16 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          illustration="shield"
          title="All caught up"
          description="You have no notifications yet. Upcoming interview reminders and daily stuck-candidate digests will appear here."
        />
      ) : (
        <Card>
          <CardContent className="divide-y divide-border p-0">
            {items.map((n) => {
              const unread = !n.read_at
              return (
                <div
                  key={n.id}
                  className={cn(
                    'flex flex-wrap items-start justify-between gap-3 p-4 transition',
                    unread ? 'bg-brand-50/40 dark:bg-brand-500/10' : 'bg-surface',
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-raised text-brand-600 dark:text-brand-400">
                      <Bell size={15} />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{n.title}</p>
                        {unread && <Badge variant="brand">Unread</Badge>}
                      </div>
                      {n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}
                      <p className="text-[11px] text-muted-foreground tabular-metric">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {n.link && (
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        onClick={() => {
                          if (unread) void markRead(n.id)
                        }}
                      >
                        <Link to={n.link}>Open</Link>
                      </Button>
                    )}
                    {unread && (
                      <Button size="sm" variant="ghost" onClick={() => void markRead(n.id)}>
                        Mark read
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
