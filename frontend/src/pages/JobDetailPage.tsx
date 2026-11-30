import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Award,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Kanban,
  Mail,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { useJobs } from '@/hooks/useJobs'
import { useCandidates } from '@/hooks/useCandidates'
import { useAuth } from '@/contexts/AuthContext'
import { blindCandidateLabel, useBlindMode } from '@/contexts/BlindModeContext'
import { api, downloadBlobFile } from '@/lib/api'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { KanbanBoard } from '@/components/KanbanBoard'
import { ScheduleInterviewModal } from '@/components/ScheduleInterviewModal'
import { JobMetaBanner } from '@/features/jobs/JobMetaBanner'
import { JobMatchesList } from '@/features/jobs/JobMatchesList'
import { JobSilverMedalistsTab } from '@/features/jobs/JobSilverMedalistsTab'
import { AddCandidateToJobModal } from '@/features/jobs/AddCandidateToJobModal'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Select } from '@/components/ui/Select'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { cn } from '@/lib/utils'
import type {
  ApplicationStage,
  JobStatus,
  ResurfacedCandidateItem,
  ResurfaceResponse,
} from '@/types'

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { canWrite } = useAuth()
  const { blindMode } = useBlindMode()
  const addToast = useAddToast()

  const {
    jobDetail,
    setJobDetail,
    matches,
    setMatches,
    matchesLoading,
    scoring,
    loading,
    error,
    fetchJobDetail,
    updateJob,
    deleteJob,
    addApplication,
    moveStage,
    removeApplication,
    fetchJobMatches,
    runJobMatch,
  } = useJobs()
  const { candidates, fetchCandidates } = useCandidates()

  const [activeTab, setActiveTab] = useState<'kanban' | 'matches' | 'resurface'>('kanban')
  const [resurfaced, setResurfaced] = useState<ResurfacedCandidateItem[]>([])
  const [resurfaceLoading, setResurfaceLoading] = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [showAddModal, setShowAddModal] = useState(false)
  const [candSearch, setCandSearch] = useState('')
  const [addingId, setAddingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [exportingXlsx, setExportingXlsx] = useState(false)
  const [exportingPack, setExportingPack] = useState(false)
  const [schedulePromptApp, setSchedulePromptApp] = useState<{
    applicationId: string
    candidateLabel: string
  } | null>(null)
  const [undoMove, setUndoMove] = useState<{
    applicationId: string
    fromStage: ApplicationStage
    toStage: ApplicationStage
    candidateLabel: string
  } | null>(null)
  const undoTimerRef = useRef<number | null>(null)

  const { data: settingsRegistry } = useQuery({
    queryKey: ['settings', 'registry'],
    queryFn: async () =>
      (await api.get<{ settings: Array<{ key: string; value: unknown }> }>('/settings/registry')).data,
  })

  const autoEmailStages = useMemo(() => {
    const list = settingsRegistry?.settings ?? []
    return list
      .filter((s) => s.key.startsWith('auto_email_stage_') && s.value === true)
      .map((s) => s.key.replace('auto_email_stage_', ''))
  }, [settingsRegistry])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (id) {
      void fetchJobDetail(id)
      void fetchJobMatches(id)
    }
  }, [id, fetchJobDetail, fetchJobMatches])

  useEffect(() => {
    if (!id) return
    let active = true
    setResurfaceLoading(true)
    api
      .get<ResurfaceResponse>(`/jobs/${id}/resurface`, {
        params: blindMode ? { blind: true } : undefined,
      })
      .then((res) => {
        if (active) setResurfaced(res.data.candidates || [])
      })
      .catch(() => {
        if (active) setResurfaced([])
      })
      .finally(() => {
        if (active) setResurfaceLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, blindMode])

  useEffect(() => {
    if (showAddModal) {
      void fetchCandidates({ page: 1, page_size: 50, search: candSearch.trim() || undefined })
    }
  }, [showAddModal, candSearch, fetchCandidates])

  const existingCandidateIds = useMemo(
    () => new Set((jobDetail?.applications ?? []).map((a) => a.candidate_id)),
    [jobDetail],
  )

  const toggleCompare = (candidateId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(candidateId)) return prev.filter((item) => item !== candidateId)
      if (prev.length >= 3) return prev
      return [...prev, candidateId]
    })
  }

  const handleExportPackPdf = async () => {
    if (!id || !jobDetail) return
    try {
      setExportingPack(true)
      await downloadBlobFile(
        `/jobs/${id}/shortlist/export/pdf`,
        {
          blind: blindMode,
          candidate_ids: compareIds.length > 0 ? compareIds.join(',') : undefined,
        },
        `${jobDetail.title.toLowerCase().replace(/\s+/g, '-')}-shortlist-pack.pdf`,
      )
      addToast(
        blindMode ? 'Blind Shortlist Pack PDF exported' : 'Shortlist Pack PDF exported',
        'success',
      )
    } catch {
      addToast('Failed to export Shortlist Pack PDF', 'error')
    } finally {
      setExportingPack(false)
    }
  }

  const handleExportXlsx = async () => {
    if (!id || !jobDetail) return
    try {
      setExportingXlsx(true)
      await downloadBlobFile(
        `/jobs/${id}/export/xlsx`,
        { blind: blindMode },
        `${jobDetail.title.toLowerCase().replace(/\s+/g, '-')}-shortlist.xlsx`,
      )
      addToast('Job shortlist XLSX exported', 'success')
    } catch {
      addToast('Failed to export job shortlist', 'error')
    } finally {
      setExportingXlsx(false)
    }
  }

  const handleStatusChange = async (nextStatus: JobStatus) => {
    if (!id || !jobDetail) return
    const updated = await updateJob(id, { status: nextStatus })
    if (updated) {
      setJobDetail((prev) => (prev ? { ...prev, status: updated.status } : prev))
      addToast(`Job marked as ${nextStatus}`, 'success')
    }
  }

  const handleMoveStage = async (
    applicationId: string,
    toStage: ApplicationStage,
    rejectionReason?: string,
  ) => {
    if (!jobDetail) return
    const prevApp = jobDetail.applications.find((a) => a.id === applicationId)
    const previousStage = prevApp?.stage
    const previous = jobDetail.applications
    setJobDetail({
      ...jobDetail,
      applications: jobDetail.applications.map((a) =>
        a.id === applicationId
          ? {
              ...a,
              stage: toStage,
              rejection_reason:
                toStage === 'rejected'
                  ? (rejectionReason ?? a.rejection_reason)
                  : a.rejection_reason,
              stage_changed_at: new Date().toISOString(),
            }
          : a,
      ),
    })

    const updated = await moveStage(applicationId, toStage, { rejection_reason: rejectionReason })
    if (!updated) {
      setJobDetail((prev) => (prev ? { ...prev, applications: previous } : prev))
      addToast('Could not move candidate stage', 'error')
      return
    }
    setJobDetail((prev) =>
      prev
        ? {
            ...prev,
            applications: prev.applications.map((a) => (a.id === updated.id ? updated : a)),
          }
        : prev,
    )
    setMatches((prev) =>
      prev.map((m) =>
        m.candidate_id === updated.candidate_id
          ? { ...m, in_pipeline: true, application_stage: updated.stage }
          : m,
      ),
    )
    addToast(`Moved to ${toStage}`, 'success')
    if (previousStage && previousStage !== toStage) {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      setUndoMove({
        applicationId: updated.id,
        fromStage: previousStage,
        toStage,
        candidateLabel: blindMode
          ? blindCandidateLabel(updated.candidate_id)
          : updated.candidate?.full_name || 'Candidate',
      })
      undoTimerRef.current = window.setTimeout(() => setUndoMove(null), 10_000)
    }
    if (toStage === 'interview') {
      setSchedulePromptApp({
        applicationId: updated.id,
        candidateLabel: blindMode
          ? blindCandidateLabel(updated.candidate_id)
          : updated.candidate?.full_name || 'Candidate',
      })
    }
  }

  const handleAddCandidate = async (candidateId: string) => {
    if (!id) return
    setAddingId(candidateId)
    const created = await addApplication(candidateId, id, 'applied')
    setAddingId(null)
    if (created) {
      setJobDetail((prev) =>
        prev
          ? {
              ...prev,
              application_count: prev.application_count + 1,
              applications: [created, ...prev.applications],
            }
          : prev,
      )
      setMatches((prev) =>
        prev.map((m) =>
          m.candidate_id === candidateId
            ? { ...m, in_pipeline: true, application_stage: created.stage }
            : m,
        ),
      )
      setResurfaced((prev) => prev.filter((c) => c.candidate_id !== candidateId))
      addToast(`Added ${created.candidate?.full_name || 'candidate'} to pipeline`, 'success')
    } else {
      addToast('Candidate could not be added (may already be in this job)', 'error')
    }
  }

  const handleRemoveApplication = async (applicationId: string) => {
    const removedApp = jobDetail?.applications.find((a) => a.id === applicationId)
    const ok = await removeApplication(applicationId)
    if (ok) {
      setJobDetail((prev) =>
        prev
          ? {
              ...prev,
              application_count: Math.max(0, prev.application_count - 1),
              applications: prev.applications.filter((a) => a.id !== applicationId),
            }
          : prev,
      )
      if (removedApp) {
        setMatches((prev) =>
          prev.map((m) =>
            m.candidate_id === removedApp.candidate_id
              ? { ...m, in_pipeline: false, application_stage: null }
              : m,
          ),
        )
      }
      addToast('Removed candidate from job', 'info')
    }
  }

  const handleRunMatch = async () => {
    if (!id) return
    const result = await runJobMatch(id, { include_explanations: true })
    if (result) {
      setActiveTab('matches')
      addToast(`Scored ${result.length} candidate${result.length === 1 ? '' : 's'}`, 'success')
    } else {
      addToast('Failed to score candidates', 'error')
    }
  }

  const handleDeleteJob = async () => {
    if (!id) return
    setDeleting(true)
    const ok = await deleteJob(id)
    setDeleting(false)
    if (ok) {
      addToast('Job deleted', 'success')
      navigate('/jobs')
    } else {
      addToast('Failed to delete job', 'error')
      setConfirmDelete(false)
    }
  }

  if (loading && !jobDetail) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-12 w-72" />
        <div className="skeleton h-32 w-full rounded-2xl" />
        <div className="skeleton h-96 w-full rounded-2xl" />
      </div>
    )
  }

  if (!jobDetail) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-10 text-center shadow-card">
        <AlertTriangle size={24} className="mx-auto mb-3 text-red-500" />
        <h2 className="text-lg font-semibold text-foreground">Job not found</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {error || 'This requisition does not exist.'}
        </p>
        <Button className="mt-5" onClick={() => navigate('/jobs')}>
          Back to Jobs
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Jobs', to: '/jobs' }, { label: jobDetail.title }]}
        eyebrow="Job Pipeline"
        title={jobDetail.title}
        description={
          jobDetail.description || 'Drag candidates across stages to track hiring progress.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={exportingPack}
              onClick={() => void handleExportPackPdf()}
            >
              <FileText size={15} />
              {compareIds.length > 0 ? `Pack PDF (${compareIds.length})` : 'Shortlist Pack PDF'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={exportingXlsx}
              onClick={() => void handleExportXlsx()}
            >
              <FileSpreadsheet size={15} />
              Export XLSX
            </Button>
            {canWrite ? (
              <>
                <Select
                  value={jobDetail.status}
                  onChange={(e) => void handleStatusChange(e.target.value as JobStatus)}
                  className="h-9 w-28 text-xs capitalize"
                  aria-label="Job status"
                >
                  <option value="open">Open</option>
                  <option value="paused">Paused</option>
                  <option value="closed">Closed</option>
                </Select>
                <Button
                  variant="soft"
                  size="sm"
                  loading={scoring}
                  onClick={() => void handleRunMatch()}
                >
                  <Sparkles size={15} />
                  Score Candidates
                </Button>
                <Button size="sm" onClick={() => setShowAddModal(true)} className="shadow-glow">
                  <UserPlus size={15} />
                  Add Candidate
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  className="text-red-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:text-red-400"
                >
                  <Trash2 size={14} />
                  Delete
                </Button>
              </>
            ) : (
              <Badge variant="brand" className="capitalize">
                {jobDetail.status}
              </Badge>
            )}
          </div>
        }
      />

      <JobMetaBanner jobDetail={jobDetail} />

      {autoEmailStages.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/60 px-3.5 py-2 text-xs text-brand-900 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200">
          <Mail size={13} className="text-brand-600 dark:text-brand-400" />
          <span>
            Auto-email is <strong>ON</strong> for stage{autoEmailStages.length === 1 ? '' : 's'}:{' '}
            <span className="capitalize">{autoEmailStages.join(', ')}</span>. Moving a candidate into these stages will trigger an automated email.
          </span>
        </div>
      )}

      {undoMove && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
          <span>
            Moved <strong>{undoMove.candidateLabel}</strong> from <strong className="capitalize">{undoMove.fromStage}</strong> to <strong className="capitalize">{undoMove.toStage}</strong>.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const target = undoMove
              setUndoMove(null)
              void handleMoveStage(target.applicationId, target.fromStage)
            }}
          >
            <RotateCcw size={13} /> Undo move
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-sm">
          {[
            { id: 'kanban' as const, label: 'Kanban Board', icon: Kanban, count: jobDetail.applications.length },
            { id: 'matches' as const, label: 'Ranked Matches', icon: Sparkles, count: matches.length },
            { id: 'resurface' as const, label: 'Silver Medalists', icon: Award, count: resurfaced.length },
          ].map((t) => {
            const Icon = t.icon
            const active = activeTab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
                  active
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon size={14} />
                {t.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] tabular-metric',
                    active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {t.count}
                </span>
              </button>
            )
          })}
        </div>

        {activeTab === 'matches' && compareIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {compareIds.length}/3 selected
            </span>
            <Button variant="ghost" size="sm" onClick={() => setCompareIds([])}>
              Clear
            </Button>
            <Button
              size="sm"
              disabled={compareIds.length < 2}
              onClick={() => navigate(`/compare?ids=${compareIds.join(',')}&jobId=${jobDetail.id}`)}
            >
              <GitCompareArrows size={14} />
              Compare ({compareIds.length})
            </Button>
          </div>
        )}
      </div>

      {activeTab === 'kanban' && (
        <KanbanBoard
          applications={jobDetail.applications}
          canWrite={canWrite}
          onMoveStage={handleMoveStage}
          onRemoveApplication={handleRemoveApplication}
        />
      )}

      {activeTab === 'matches' && (
        <JobMatchesList
          matches={matches}
          loading={matchesLoading}
          scoring={scoring}
          blindMode={blindMode}
          canWrite={canWrite}
          compareIds={compareIds}
          addingId={addingId}
          onToggleCompare={toggleCompare}
          onRunMatch={() => void handleRunMatch()}
          onAddCandidate={(cid) => void handleAddCandidate(cid)}
        />
      )}

      {activeTab === 'resurface' && (
        <JobSilverMedalistsTab
          resurfaced={resurfaced}
          loading={resurfaceLoading}
          blindMode={blindMode}
          canWrite={canWrite}
          addingId={addingId}
          onAddCandidate={(cid) => void handleAddCandidate(cid)}
        />
      )}

      <AddCandidateToJobModal
        open={showAddModal}
        jobTitle={jobDetail.title}
        candidates={candidates}
        existingCandidateIds={existingCandidateIds}
        candSearch={candSearch}
        setCandSearch={setCandSearch}
        addingId={addingId}
        onAddCandidate={(cid) => void handleAddCandidate(cid)}
        onClose={() => setShowAddModal(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete "${jobDetail.title}"?`}
        description="This permanently deletes the job requisition and its pipeline applications."
        confirmLabel="Delete Job"
        loading={deleting}
        onConfirm={handleDeleteJob}
        onCancel={() => setConfirmDelete(false)}
      />

      {schedulePromptApp && (
        <ScheduleInterviewModal
          open
          applicationId={schedulePromptApp.applicationId}
          candidateLabel={schedulePromptApp.candidateLabel}
          jobTitle={jobDetail.title}
          onClose={() => setSchedulePromptApp(null)}
        />
      )}
    </div>
  )
}
