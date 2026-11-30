import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ScrollText,
  Shield,
  Sliders,
  Trash2,
  Users,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DpdpErasureCard } from '@/features/privacy/DpdpErasureCard'
import type { ErasureRequest, PrivacySettings, RetentionPurgeResponse } from '@/types'

export default function PrivacyPage() {
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [daysInput, setDaysInput] = useState('365')
  const [preview, setPreview] = useState<RetentionPurgeResponse | null>(null)
  const [running, setRunning] = useState(false)
  const [confirmPurge, setConfirmPurge] = useState(false)
  const [cleaningOrphans, setCleaningOrphans] = useState(false)

  const settingsQuery = useQuery({
    queryKey: queryKeys.privacy.settings(),
    queryFn: async () => (await api.get<PrivacySettings>('/privacy/settings')).data,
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

  const runDryRun = async () => {
    const days = Math.max(0, parseInt(daysInput, 10) || 0)
    setRunning(true)
    try {
      const res = await api.post<RetentionPurgeResponse>('/privacy/purge-expired', null, {
        params: { retention_days: days, dry_run: true },
      })
      setPreview(res.data)
      addToast(`Dry run: ${res.data.matched_count} candidate(s) eligible for purge`, 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Dry run failed'), 'error')
    } finally {
      setRunning(false)
    }
  }

  const runPurge = async () => {
    const days = Math.max(0, parseInt(daysInput, 10) || 0)
    setRunning(true)
    try {
      const res = await api.post<RetentionPurgeResponse>('/privacy/purge-expired', null, {
        params: { retention_days: days, dry_run: false },
      })
      setPreview(res.data)
      setConfirmPurge(false)
      await invalidateAfterMutation(qc, 'privacy.erasure')
      addToast(`Purged ${res.data.purged_count} expired candidate(s).`, 'success')
      void settingsQuery.refetch()
    } catch (err) {
      addToast(getErrorMessage(err, 'Retention purge failed'), 'error')
    } finally {
      setRunning(false)
    }
  }

  const runOrphanCleanup = async () => {
    setCleaningOrphans(true)
    try {
      const res = await api.post<{ deleted: number }>('/resumes/cleanup', null, {
        params: { max_age_hours: settings?.orphan_max_age_hours ?? 24 },
      })
      await invalidateAfterMutation(qc, 'resume.change')
      addToast(`Cleaned up ${res.data.deleted} orphan pending resume file(s).`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Orphan cleanup failed'), 'error')
    } finally {
      setCleaningOrphans(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Privacy Operations"
        title="Privacy, DPDP & Data Retention"
        description="Execute India DPDP Act erasure requests, preview/run candidate retention purges, and clean up orphaned pending resume files."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/team">
                <Users size={14} />
                Team
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/audit">
                <ScrollText size={14} />
                Audit Logs
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/settings">
                <Sliders size={14} />
                Settings &amp; Remap
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void settingsQuery.refetch()
                void erasureQuery.refetch()
              }}
              loading={settingsQuery.isFetching || erasureQuery.isFetching}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
          </div>
        }
      />

      {settings && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Active Retention Policy"
            value={settings.retention_days > 0 ? `${settings.retention_days} days` : 'Disabled'}
            badge="Managed in Settings"
            badgeTone="brand"
            icon={Shield}
            to="/settings"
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
        </div>
      )}

      <DpdpErasureCard
        requests={erasureQuery.data ?? []}
        loading={erasureQuery.isLoading}
        onRefresh={() => {
          void erasureQuery.refetch()
          void settingsQuery.refetch()
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Shield size={17} className="text-brand-600 dark:text-brand-400" />
              <CardTitle>Candidate Retention Purge</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Permanently deletes candidates older than the retention window along with stored files
              and parsed text, keeping PII-free audit records.
            </p>
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="retention-days">Retention Window (days)</Label>
              <Input
                id="retention-days"
                type="number"
                min={0}
                value={daysInput}
                onChange={(e) => setDaysInput(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" loading={running} onClick={() => void runDryRun()}>
                <Clock size={14} />
                Dry Run
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={running || (parseInt(daysInput, 10) || 0) <= 0}
                onClick={() => setConfirmPurge(true)}
                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-500/30 dark:text-red-400"
              >
                <Trash2 size={14} />
                Purge Now
              </Button>
            </div>
            {preview && (
              <div className="rounded-xl border border-border bg-surface-raised p-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  {preview.dry_run ? (
                    <AlertTriangle size={14} className="text-amber-500" />
                  ) : (
                    <CheckCircle2 size={14} className="text-emerald-500" />
                  )}
                  {preview.dry_run ? 'Dry Run Preview' : 'Purge Complete'} ({preview.retention_days}d)
                </div>
                <p className="mt-1 text-muted-foreground tabular-metric">
                  Matched: <b>{preview.matched_count}</b> · Purged: <b>{preview.purged_count}</b>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Trash2 size={17} className="text-amber-600 dark:text-amber-400" />
              <CardTitle>Orphan Resume Cleanup</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Immediately purge uploaded resume files never attached to a candidate profile past the
              pending TTL ({settings?.orphan_max_age_hours ?? 24} hours).
            </p>
            <Button
              variant="outline"
              size="sm"
              loading={cleaningOrphans}
              onClick={() => void runOrphanCleanup()}
            >
              <Trash2 size={14} />
              Clean Up Orphan Files
            </Button>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmPurge}
        title={`Purge candidates older than ${daysInput} days?`}
        description="This permanently deletes all expired candidate profiles, raw resume text, and stored resume files. PII-free audit records will be retained."
        confirmLabel="Confirm Purge"
        loading={running}
        onConfirm={runPurge}
        onCancel={() => setConfirmPurge(false)}
      />
    </div>
  )
}
