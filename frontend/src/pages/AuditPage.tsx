import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Filter, RefreshCw, ScrollText } from 'lucide-react'
import { api, downloadBlobFile } from '@/lib/api'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import type { PaginatedAuditLogs } from '@/types'

function entityDeepLink(entity: string, entityId: string | null): string | null {
  if (!entityId) return null
  if (entity === 'candidate') return `/candidates/${entityId}`
  if (entity === 'job') return `/jobs/${entityId}`
  if (entity === 'app_setting') return '/settings'
  if (entity === 'user') return '/team'
  return null
}

export default function AuditPage() {
  const addToast = useAddToast()
  const [entity, setEntity] = useState('')
  const [action, setAction] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)

  const params: Record<string, string | number> = { page, page_size: 40 }
  if (entity.trim()) params.entity = entity.trim()
  if (action.trim()) params.action = action.trim()
  if (startDate) params.start_date = startDate
  if (endDate) params.end_date = endDate

  const auditQuery = useQuery({
    queryKey: ['audit-logs', 'paginated', params],
    queryFn: async () => (await api.get<PaginatedAuditLogs>('/audit-logs/paginated', { params })).data,
  })

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      const exportParams: Record<string, string> = {}
      if (entity.trim()) exportParams.entity = entity.trim()
      if (action.trim()) exportParams.action = action.trim()
      if (startDate) exportParams.start_date = startDate
      if (endDate) exportParams.end_date = endDate
      await downloadBlobFile('/audit-logs/export/csv', exportParams, 'hrms-audit-logs.csv')
      addToast('Audit CSV exported (this export was also audit-logged).', 'success')
      void auditQuery.refetch()
    } catch {
      addToast('Failed to export audit CSV', 'error')
    } finally {
      setExporting(false)
    }
  }

  const data = auditQuery.data

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Governance"
        title="Audit Log Explorer"
        description="Read-only, immutable trail of workspace actions (actor, entity, action, timestamp, and non-PII summaries)."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={auditQuery.isFetching}
              onClick={() => void auditQuery.refetch()}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
            <Button size="sm" loading={exporting} onClick={() => void handleExportCsv()}>
              <Download size={14} />
              Export CSV
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              value={entity}
              onChange={(e) => {
                setEntity(e.target.value)
                setPage(1)
              }}
              placeholder="Filter entity (e.g. candidate, app_setting)"
            />
            <Input
              value={action}
              onChange={(e) => {
                setAction(e.target.value)
                setPage(1)
              }}
              placeholder="Filter action (e.g. update, delete)"
            />
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value)
                setPage(1)
              }}
              aria-label="Start date"
            />
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value)
                setPage(1)
              }}
              aria-label="End date"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEntity('')
                setAction('')
                setStartDate('')
                setEndDate('')
                setPage(1)
              }}
              className="h-10"
            >
              <Filter size={14} />
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {auditQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="skeleton h-9 rounded-xl" />
              ))}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              <ScrollText size={24} className="mx-auto mb-2 opacity-50" />
              No audit entries match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border text-xs">
                <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {data.items.map((row) => {
                    const link = entityDeepLink(row.entity, row.entity_id)
                    return (
                      <tr key={row.id} className="hover:bg-surface-raised/60">
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular-metric">
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-foreground">{row.actor_name}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant="brand" className="font-mono text-[10px]">
                            {row.action}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          {link ? (
                            <Link to={link} className="font-semibold text-brand-700 hover:underline dark:text-brand-300">
                              {row.entity}
                              {row.entity_id ? ` #${row.entity_id.slice(0, 8)}` : ''}
                            </Link>
                          ) : (
                            <span className="text-foreground">
                              {row.entity}
                              {row.entity_id ? ` #${row.entity_id.slice(0, 8)}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="max-w-md truncate px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {Object.keys(row.metadata || {}).length > 0
                            ? JSON.stringify(row.metadata)
                            : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-border bg-surface px-5 py-3 shadow-card">
          <p className="text-xs text-muted-foreground tabular-metric">
            Page <b>{data.page}</b> of <b>{data.pages}</b> ({data.total} entries)
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={data.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} />
              Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={data.page >= data.pages}
              onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
            >
              Next
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
