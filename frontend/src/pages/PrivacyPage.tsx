import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Clock, RefreshCw, Shield, Sparkles, Trash2 } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { WorkspaceTeamCard } from '@/features/privacy/WorkspaceTeamCard'
import { DpdpErasureCard } from '@/features/privacy/DpdpErasureCard'
import { PrivacyMaintenanceGrid } from '@/features/privacy/PrivacyMaintenanceGrid'
import type { ErasureRequest, PrivacySettings, User } from '@/types'

export default function PrivacyPage() {
  const [daysInput, setDaysInput] = useState('365')

  const settingsQuery = useQuery({
    queryKey: queryKeys.privacy.settings(),
    queryFn: async () => (await api.get<PrivacySettings>('/privacy/settings')).data,
  })

  const usersQuery = useQuery({
    queryKey: queryKeys.auth.users(),
    queryFn: async () => (await api.get<User[]>('/auth/users')).data,
  })

  const erasureQuery = useQuery({
    queryKey: queryKeys.privacy.erasureRequests(),
    queryFn: async () => (await api.get<ErasureRequest[]>('/privacy/erasure-requests')).data || [],
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setDaysInput(String(settingsQuery.data.retention_days))
    }
  }, [settingsQuery.data])

  const settings = settingsQuery.data ?? null
  const refreshAll = () => {
    void settingsQuery.refetch()
    void usersQuery.refetch()
    void erasureQuery.refetch()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin & Governance"
        title="Privacy, Retention & Admin Tools"
        description="Manage workspace team accounts, India DPDP Act erasure requests, legacy CV section re-mapping, data retention, and orphan resume cleanup."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={refreshAll}
            loading={settingsQuery.isFetching || usersQuery.isFetching || erasureQuery.isFetching}
          >
            <RefreshCw size={14} />
            Refresh
          </Button>
        }
      />

      {settingsQuery.error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
          {getErrorMessage(settingsQuery.error, 'Failed to load privacy settings')}
        </div>
      )}

      {settings && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Configured Retention"
            value={settings.retention_days > 0 ? `${settings.retention_days} days` : 'Disabled'}
            badge="RETENTION_DAYS env var"
            badgeTone="brand"
            icon={Shield}
          />
          <StatCard
            label="Past Retention Window"
            value={settings.expired_candidates_count}
            badge={
              settings.expired_candidates_count > 0 ? 'Eligible for purge' : 'All within policy'
            }
            badgeTone={settings.expired_candidates_count > 0 ? 'warning' : 'success'}
            icon={Trash2}
          />
          <StatCard
            label="Orphan Pending TTL"
            value={`${settings.orphan_max_age_hours} hrs`}
            badge="Scheduled auto-cleanup"
            badgeTone="secondary"
            icon={Clock}
          />
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                OCR &amp; Semantic Flags
              </p>
              <Sparkles size={17} className="text-brand-600 dark:text-brand-400" />
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <Badge variant={settings.ocr_fallback_enabled ? 'success' : 'secondary'}>
                OCR: {settings.ocr_fallback_enabled ? 'ON' : 'OFF'}
              </Badge>
              <Badge variant={settings.semantic_search_enabled ? 'success' : 'secondary'}>
                Semantic: {settings.semantic_search_enabled ? 'ON' : 'OFF'}
              </Badge>
            </div>
          </div>
        </div>
      )}

      <WorkspaceTeamCard
        users={usersQuery.data ?? []}
        loading={usersQuery.isLoading}
        onRefresh={() => void usersQuery.refetch()}
      />

      <DpdpErasureCard
        requests={erasureQuery.data ?? []}
        loading={erasureQuery.isLoading}
        onRefresh={() => {
          void erasureQuery.refetch()
          void settingsQuery.refetch()
        }}
      />

      <PrivacyMaintenanceGrid
        settings={settings}
        daysInput={daysInput}
        setDaysInput={setDaysInput}
        onSettingsChanged={() => void settingsQuery.refetch()}
      />
    </div>
  )
}
