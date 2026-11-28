import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Shield, Sparkles, Trash2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation } from '@/lib/queryClient'
import { useAddToast } from '@/components/ui/Toast'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import type { PrivacySettings, RetentionPurgeResponse } from '@/types'

interface SectionRemapResponse {
  dry_run: boolean
  scanned: number
  would_update: number
  updated: number
  skipped_hand_edited: number
}

interface PrivacyMaintenanceGridProps {
  settings: PrivacySettings | null
  daysInput: string
  setDaysInput: (val: string) => void
  onSettingsChanged: () => void
}

export function PrivacyMaintenanceGrid({
  settings,
  daysInput,
  setDaysInput,
  onSettingsChanged,
}: PrivacyMaintenanceGridProps) {
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [preview, setPreview] = useState<RetentionPurgeResponse | null>(null)
  const [running, setRunning] = useState(false)
  const [confirmPurge, setConfirmPurge] = useState(false)
  const [cleaningOrphans, setCleaningOrphans] = useState(false)

  const [remapPreview, setRemapPreview] = useState<SectionRemapResponse | null>(null)
  const [remapping, setRemapping] = useState(false)
  const [confirmRemap, setConfirmRemap] = useState(false)

  const runDryRun = async () => {
    const days = Math.max(0, parseInt(daysInput, 10) || 0)
    setRunning(true)
    try {
      const res = await api.post<RetentionPurgeResponse>('/privacy/purge-expired', null, {
        params: { retention_days: days, dry_run: true },
      })
      setPreview(res.data)
      addToast(
        `Dry run complete: ${res.data.matched_count} candidate${res.data.matched_count === 1 ? '' : 's'} eligible for purge`,
        'info',
      )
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
      addToast(
        `Purged ${res.data.purged_count} expired candidate${res.data.purged_count === 1 ? '' : 's'} and their stored resume files`,
        'success',
      )
      onSettingsChanged()
    } catch (err) {
      addToast(getErrorMessage(err, 'Retention purge failed'), 'error')
    } finally {
      setRunning(false)
    }
  }

  const runOrphanCleanup = async () => {
    setCleaningOrphans(true)
    try {
      const res = await api.post<{ deleted: number; max_age_hours: number }>(
        '/resumes/cleanup',
        null,
        { params: { max_age_hours: settings?.orphan_max_age_hours ?? 24 } },
      )
      await invalidateAfterMutation(qc, 'resume.change')
      addToast(`Cleaned up ${res.data.deleted} orphan pending resume file(s)`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Orphan cleanup failed'), 'error')
    } finally {
      setCleaningOrphans(false)
    }
  }

  const runSectionRemap = async (dryRun: boolean) => {
    setRemapping(true)
    try {
      const res = await api.post<SectionRemapResponse>('/candidates/admin/remap-sections', null, {
        params: { dry_run: dryRun, limit: 200 },
      })
      setRemapPreview(res.data)
      if (!dryRun) {
        setConfirmRemap(false)
        await invalidateAfterMutation(qc, 'privacy.remap')
      }
      addToast(
        dryRun
          ? `Remap preview: ${res.data.would_update} of ${res.data.scanned} profile(s) can be enriched`
          : `Re-mapped ${res.data.updated} legacy profile(s) (${res.data.skipped_hand_edited} hand-edited skipped)`,
        dryRun ? 'info' : 'success',
      )
    } catch (err) {
      addToast(getErrorMessage(err, 'Legacy section re-mapping failed'), 'error')
    } finally {
      setRemapping(false)
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Shield size={17} className="text-brand-600 dark:text-brand-400" />
              <CardTitle>Candidate Retention Purge</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Removes candidate records whose consent/creation date exceeds the retention window,
              permanently deleting stored files and raw resume text while keeping PII-free audit
              logs.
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
                  Matched: <span className="font-semibold text-foreground">{preview.matched_count}</span> ·
                  Purged: <span className="font-semibold text-foreground">{preview.purged_count}</span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Sparkles size={17} className="text-sky-600 dark:text-sky-400" />
              <CardTitle>Re-map Legacy CV Sections</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Deterministically backfills <code className="font-mono">employment_type</code>,
              education start/end years, and <code className="font-mono">projects</code> on older
              candidates from their saved resume files. Automatically skips hand-edited sections.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                loading={remapping}
                onClick={() => void runSectionRemap(true)}
              >
                <Clock size={14} />
                Dry Run Preview
              </Button>
              <Button
                size="sm"
                variant="soft"
                disabled={remapping}
                onClick={() => setConfirmRemap(true)}
              >
                <Sparkles size={14} />
                Apply Re-map
              </Button>
            </div>
            {remapPreview && (
              <div className="rounded-xl border border-border bg-surface-raised p-3 text-xs">
                <p className="font-semibold text-foreground">
                  {remapPreview.dry_run ? 'Dry Run Preview' : 'Re-map Applied'}
                </p>
                <p className="mt-1 text-muted-foreground tabular-metric">
                  Scanned: <b>{remapPreview.scanned}</b> · Eligible:{' '}
                  <b>{remapPreview.would_update}</b> · Updated: <b>{remapPreview.updated}</b> ·
                  Skipped (hand-edited): <b>{remapPreview.skipped_hand_edited}</b>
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
              Immediately purge uploaded resume files that were never saved to a candidate profile
              and exceed the configured pending TTL ({settings?.orphan_max_age_hours ?? 24} hours).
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

      <ConfirmDialog
        open={confirmRemap}
        title="Apply section re-mapping to legacy candidates?"
        description="Updates education dates, work employment_type, and empty projects from stored resume files. Any section previously edited by hand via Edit Details will be skipped."
        confirmLabel="Apply Re-map"
        loading={remapping}
        onConfirm={() => void runSectionRemap(false)}
        onCancel={() => setConfirmRemap(false)}
      />
    </>
  )
}
