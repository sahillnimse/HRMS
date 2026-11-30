import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react'
import { useCandidates } from '@/hooks/useCandidates'
import { useAuth } from '@/contexts/AuthContext'
import { useBlindMode } from '@/contexts/BlindModeContext'
import { useAddToast } from '@/components/ui/Toast'
import { api, downloadBlobFile, getErrorMessage } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { PageHeader } from '@/components/layout/PageHeader'
import { CandidateCard } from '@/components/CandidateCard'
import { CandidateTable } from '@/components/CandidateTable'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { DashboardKpiRow } from '@/features/dashboard/DashboardKpiRow'
import { DashboardBentoPanel } from '@/features/dashboard/DashboardBentoPanel'
import { DashboardActionStrip } from '@/features/dashboard/DashboardActionStrip'
import { DashboardTalentBreakdown } from '@/features/dashboard/DashboardTalentBreakdown'
import { DashboardSearchPanel } from '@/features/dashboard/DashboardSearchPanel'
import { DashboardEmptyOnboarding } from '@/features/dashboard/DashboardEmptyOnboarding'
import { cn } from '@/lib/utils'
import type {
  CandidateSearchItem,
  InterviewItem,
  NLSearchResponse,
  StuckCandidatesAnalytics,
} from '@/types'

const PRESET_DOMAINS = [
  'Software Engineering',
  'Data Science',
  'Product Management',
  'Digital Marketing',
  'Operations',
  'Design',
  'Sales',
  'Finance',
  'Human Resources',
]

export default function DashboardPage() {
  const { canWrite } = useAuth()
  const { blindMode } = useBlindMode()
  const addToast = useAddToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const {
    candidates,
    stats,
    pagination,
    searchMeta,
    loading,
    statsLoading,
    error,
    fetchCandidates,
    searchCandidates,
    fetchStats,
    deleteCandidate,
  } = useCandidates()

  const [view, setView] = useState<'grid' | 'table'>('grid')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [domain, setDomain] = useState('')
  const [skills, setSkills] = useState<string[]>([])
  const [minYears, setMinYears] = useState('')
  const [maxYears, setMaxYears] = useState('')
  const [showSkillDrawer, setShowSkillDrawer] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CandidateSearchItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [exportingXlsx, setExportingXlsx] = useState(false)

  // Natural-language search mode
  const [nlMode, setNlMode] = useState(false)
  const [nlQuery, setNlQuery] = useState('')
  const [nlLoading, setNlLoading] = useState(false)
  const [nlError, setNlError] = useState<string | null>(null)
  const [nlResult, setNlResult] = useState<NLSearchResponse | null>(null)

  // Live 60s polled alerts via React Query (R3)
  const { data: upcomingInterviews = [] } = useQuery({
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

  const { data: stuckSummary = null } = useQuery({
    queryKey: queryKeys.analytics.stuck({ blind: blindMode, scope: 'dashboard' }),
    queryFn: async () => {
      const res = await api.get<StuckCandidatesAnalytics>('/analytics/stuck', {
        params: blindMode ? { blind: true } : undefined,
      })
      return res.data
    },
    refetchInterval: 60_000,
  })

  const runNlSearch = useCallback(
    async (queryText: string, targetPage = 1) => {
      const trimmed = queryText.trim()
      if (!trimmed) {
        setNlResult(null)
        setNlError(null)
        return
      }
      setNlLoading(true)
      setNlError(null)
      try {
        const res = await api.post<NLSearchResponse>('/candidates/nl-search', {
          query: trimmed,
          page: targetPage,
          page_size: 18,
          blind: blindMode,
        })
        setNlResult(res.data)
      } catch (err) {
        setNlError(getErrorMessage(err, 'Natural-language search failed'))
      } finally {
        setNlLoading(false)
      }
    },
    [blindMode],
  )

  // Command Palette "Search naturally..." hand-off (`/?nl=...`)
  useEffect(() => {
    const nlParam = searchParams.get('nl')
    if (nlParam && nlParam.trim()) {
      setNlMode(true)
      setNlQuery(nlParam.trim())
      void runNlSearch(nlParam.trim(), 1)
      searchParams.delete('nl')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, setSearchParams, runNlSearch])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 260)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    void fetchStats()
    const id = window.setInterval(() => void fetchStats(), 60_000)
    return () => window.clearInterval(id)
  }, [fetchStats])

  const loadPage = useCallback(() => {
    const trimmed = debouncedSearch.trim()
    const common = {
      page,
      page_size: 18,
      primary_domain: domain || undefined,
      skills: skills.length ? skills.join(',') : undefined,
      min_years: minYears !== '' ? parseFloat(minYears) : undefined,
      max_years: maxYears !== '' ? parseFloat(maxYears) : undefined,
    }
    if (trimmed) {
      void searchCandidates({ ...common, q: trimmed })
    } else {
      void fetchCandidates(common)
    }
  }, [fetchCandidates, searchCandidates, page, debouncedSearch, domain, skills, minYears, maxYears])

  useEffect(() => {
    loadPage()
  }, [loadPage])

  useEffect(() => {
    if (nlMode && nlResult?.original_query) {
      void runNlSearch(nlResult.original_query, nlResult.page)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blindMode])

  const allDomains = useMemo(() => {
    const set = new Set<string>(PRESET_DOMAINS)
    stats?.domains.forEach((d) => set.add(d.name))
    candidates.forEach((c) => c.primary_domain && set.add(c.primary_domain))
    return Array.from(set).sort()
  }, [stats, candidates])

  const availableSkills = useMemo(() => {
    const set = new Set<string>(skills)
    stats?.top_skills.forEach((s) => set.add(s.name))
    candidates.forEach((c) => c.technical_skills.forEach((s) => set.add(s)))
    return Array.from(set).sort()
  }, [stats, candidates, skills])

  const activeFilterCount =
    (debouncedSearch.trim() ? 1 : 0) +
    (domain ? 1 : 0) +
    skills.length +
    (minYears !== '' ? 1 : 0) +
    (maxYears !== '' ? 1 : 0)

  const clearAllFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setDomain('')
    setSkills([])
    setMinYears('')
    setMaxYears('')
    setNlQuery('')
    setNlResult(null)
    setNlError(null)
    setPage(1)
  }

  const toggleSkill = (skill: string) => {
    setPage(1)
    setSkills((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]))
  }

  const displayedCandidates = nlMode && nlResult ? nlResult.items : candidates
  const displayedTotal = nlMode && nlResult ? nlResult.total : pagination.total
  const displayedPage = nlMode && nlResult ? nlResult.page : pagination.page
  const displayedPages = nlMode && nlResult ? nlResult.pages : pagination.pages
  const isBusy = nlMode ? nlLoading : loading
  const activeError = nlMode ? nlError : error

  const isEmptyDatabase =
    !isBusy && !statsLoading && (stats?.total ?? 0) === 0 && activeFilterCount === 0 && !nlResult

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const ok = await deleteCandidate(deleteTarget.id)
    setDeleting(false)
    if (ok) {
      addToast('Candidate deleted', 'success')
      setDeleteTarget(null)
      loadPage()
      void fetchStats()
    } else {
      addToast('Failed to delete candidate', 'error')
    }
  }

  const handleExportXlsx = async () => {
    try {
      setExportingXlsx(true)
      await downloadBlobFile(
        '/candidates/export/xlsx',
        { blind: blindMode },
        blindMode ? 'candidates-blind-shortlist.xlsx' : 'candidates-shortlist.xlsx',
      )
      addToast('Shortlist XLSX exported', 'success')
    } catch {
      addToast('Failed to export XLSX', 'error')
    } finally {
      setExportingXlsx(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Talent Intelligence"
        title="Candidate Dashboard"
        description="Search structured candidate dossiers, inspect career networks, and filter your talent pool by skills, domain, and seniority."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" loading={exportingXlsx} onClick={() => void handleExportXlsx()}>
              <FileSpreadsheet size={15} />
              Export XLSX
            </Button>
            {canWrite && (
              <Button asChild size="lg" className="shadow-glow">
                <Link to="/upload">
                  <Upload size={17} />
                  Upload Resume
                </Link>
              </Button>
            )}
          </div>
        }
      />

      <DashboardKpiRow stats={stats} loading={statsLoading} />

      <DashboardBentoPanel />

      <DashboardActionStrip upcomingInterviews={upcomingInterviews} stuckSummary={stuckSummary} />

      <DashboardTalentBreakdown
        stats={stats}
        activeDomain={domain}
        selectedSkills={skills}
        onToggleDomain={(name) => {
          setPage(1)
          setDomain((prev) => (prev === name ? '' : name))
        }}
        onToggleSkill={toggleSkill}
      />

      <DashboardSearchPanel
        nlMode={nlMode}
        setNlMode={(v) => {
          setNlMode(v)
          if (!v) setNlError(null)
        }}
        nlQuery={nlQuery}
        setNlQuery={setNlQuery}
        nlLoading={nlLoading}
        nlResult={nlResult}
        onRunNlSearch={(q) => void runNlSearch(q, 1)}
        onClearNl={() => {
          setNlQuery('')
          setNlResult(null)
          setNlError(null)
        }}
        search={search}
        setSearch={setSearch}
        domain={domain}
        setDomain={(v) => {
          setDomain(v)
          setPage(1)
        }}
        allDomains={allDomains}
        minYears={minYears}
        setMinYears={(v) => {
          setMinYears(v)
          setPage(1)
        }}
        maxYears={maxYears}
        setMaxYears={(v) => {
          setMaxYears(v)
          setPage(1)
        }}
        skills={skills}
        availableSkills={availableSkills}
        showSkillDrawer={showSkillDrawer}
        setShowSkillDrawer={setShowSkillDrawer}
        onToggleSkill={toggleSkill}
        onClearSkills={() => {
          setSkills([])
          setPage(1)
        }}
        activeFilterCount={activeFilterCount}
        onResetAll={clearAllFilters}
      />

      {/* Results Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="font-semibold tabular-metric text-foreground">{displayedTotal}</span>
          <span>candidate{displayedTotal === 1 ? '' : 's'}</span>
          {(activeFilterCount > 0 || (nlMode && nlResult)) && (
            <span className="text-muted-foreground">matching filters</span>
          )}
          {nlMode && nlResult ? (
            <Badge variant="brand" className="ml-1">
              <Wand2 size={11} />
              {nlResult.semantic_used ? 'NL + Semantic Hybrid' : 'NL Structured Search'}
            </Badge>
          ) : searchMeta.active ? (
            <Badge variant="brand" className="ml-1">
              <Sparkles size={11} />
              {searchMeta.semantic_used ? 'Hybrid Semantic + FTS' : 'Hybrid FTS + Fuzzy'}
            </Badge>
          ) : null}
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView('grid')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              view === 'grid'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <LayoutGrid size={14} />
            Cards
          </button>
          <button
            type="button"
            onClick={() => setView('table')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              view === 'table'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <List size={14} />
            Table
          </button>
        </div>
      </div>

      {activeError && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
          {activeError}
        </div>
      )}

      {isBusy && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center gap-3">
                <div className="skeleton h-11 w-11 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-36" />
                  <div className="skeleton h-3 w-48" />
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <div className="skeleton h-5 w-24 rounded-full" />
                <div className="skeleton h-5 w-20 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      )}

      {isEmptyDatabase && <DashboardEmptyOnboarding />}

      {!isBusy && !isEmptyDatabase && displayedCandidates.length === 0 && (
        <EmptyState
          illustration="search"
          title="No matching candidates"
          description="Try widening your search query, domain, or skill filters."
          action={
            <Button variant="outline" size="sm" onClick={clearAllFilters}>
              Reset all filters
            </Button>
          }
        />
      )}

      {!isBusy && displayedCandidates.length > 0 && view === 'grid' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {displayedCandidates.map((c) => (
            <CandidateCard
              key={c.id}
              candidate={c}
              onDelete={canWrite ? setDeleteTarget : undefined}
            />
          ))}
        </div>
      )}

      {!isBusy && displayedCandidates.length > 0 && view === 'table' && (
        <CandidateTable
          candidates={displayedCandidates}
          onDelete={canWrite ? setDeleteTarget : undefined}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.full_name || 'candidate'}?`}
        description="This permanently removes the candidate profile, parsed data, and stored resume file while retaining a PII-free audit entry."
        confirmLabel="Delete Candidate"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {!isBusy && displayedPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-border bg-surface px-5 py-3 shadow-card">
          <p className="text-xs text-muted-foreground tabular-metric">
            Page <span className="font-semibold text-foreground">{displayedPage}</span> of{' '}
            <span className="font-semibold text-foreground">{displayedPages}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={displayedPage <= 1}
              onClick={() => {
                if (nlMode && nlResult) {
                  void runNlSearch(nlResult.original_query, Math.max(1, displayedPage - 1))
                } else {
                  setPage((p) => Math.max(1, p - 1))
                }
              }}
            >
              <ChevronLeft size={15} />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={displayedPage >= displayedPages}
              onClick={() => {
                if (nlMode && nlResult) {
                  void runNlSearch(
                    nlResult.original_query,
                    Math.min(displayedPages, displayedPage + 1),
                  )
                } else {
                  setPage((p) => Math.min(displayedPages, p + 1))
                }
              }}
            >
              Next
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
