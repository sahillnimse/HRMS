import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // Never staler than 30s (R3 & A6)
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
})

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: () => ['auth', 'me'] as const,
    users: () => ['auth', 'users'] as const,
  },
  candidates: {
    all: ['candidates'] as const,
    list: (filters?: Record<string, unknown>) => ['candidates', 'list', filters ?? {}] as const,
    search: (params?: Record<string, unknown>) => ['candidates', 'search', params ?? {}] as const,
    nlSearch: (query: string, page = 1, blind = false) =>
      ['candidates', 'nl-search', query, page, blind] as const,
    stats: () => ['candidates', 'stats'] as const,
    detail: (id: string, blind = false) => ['candidates', 'detail', id, blind] as const,
    timeline: (id: string, blind = false) => ['candidates', 'timeline', id, blind] as const,
    brief: (id: string, blind = false) => ['candidates', 'brief', id, blind] as const,
    notes: (id: string) => ['candidates', 'notes', id] as const,
    activity: (id: string) => ['candidates', 'activity', id] as const,
    pools: (id: string) => ['candidates', 'pools', id] as const,
    applications: (id: string) => ['candidates', 'applications', id] as const,
  },
  jobs: {
    all: ['jobs'] as const,
    list: (filters?: Record<string, unknown>) => ['jobs', 'list', filters ?? {}] as const,
    detail: (jobId: string) => ['jobs', 'detail', jobId] as const,
    matches: (jobId: string) => ['jobs', 'matches', jobId] as const,
    resurface: (jobId: string, blind = false) => ['jobs', 'resurface', jobId, blind] as const,
  },
  interviews: {
    all: ['interviews'] as const,
    mine: (blind = false) => ['interviews', 'mine', blind] as const,
    list: (params?: Record<string, unknown>) => ['interviews', 'list', params ?? {}] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    funnel: (params?: Record<string, unknown>) => ['analytics', 'funnel', params ?? {}] as const,
    timeInStage: (params?: Record<string, unknown>) =>
      ['analytics', 'time-in-stage', params ?? {}] as const,
    timeToHire: (params?: Record<string, unknown>) =>
      ['analytics', 'time-to-hire', params ?? {}] as const,
    sources: (params?: Record<string, unknown>) => ['analytics', 'sources', params ?? {}] as const,
    stuck: (params?: Record<string, unknown>) => ['analytics', 'stuck', params ?? {}] as const,
  },
  talentPools: {
    all: ['talent-pools'] as const,
    list: () => ['talent-pools', 'list'] as const,
    members: (poolId: string, blind = false) => ['talent-pools', 'members', poolId, blind] as const,
  },
  privacy: {
    all: ['privacy'] as const,
    settings: () => ['privacy', 'settings'] as const,
    erasureRequests: () => ['privacy', 'erasure-requests'] as const,
  },
  resumes: {
    all: ['resumes'] as const,
    pending: () => ['resumes', 'pending'] as const,
    parseJobs: (batchId?: string) => ['resumes', 'parse-jobs', batchId ?? 'all'] as const,
    inboundLogs: () => ['resumes', 'inbound-logs'] as const,
  },
  settings: {
    all: ['settings'] as const,
    registry: () => ['settings', 'registry'] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    list: () => ['notifications', 'list'] as const,
    unreadCount: () => ['notifications', 'unread-count'] as const,
  },
} as const

export type MutationDomain =
  | 'candidate.create'
  | 'candidate.update'
  | 'candidate.delete'
  | 'candidate.note'
  | 'job.create'
  | 'job.update'
  | 'job.delete'
  | 'job.match'
  | 'application.change'
  | 'interview.change'
  | 'email.send'
  | 'offer.change'
  | 'talentPool.change'
  | 'privacy.erasure'
  | 'privacy.remap'
  | 'resume.change'
  | 'user.change'
  | 'preferences.update'
  | 'settings.update'

/**
 * Rule R3/R10 central invalidation helper.
 * Ensures every screen displaying affected entities or aggregates refreshes automatically.
 */
export async function invalidateAfterMutation(
  qc: QueryClient,
  domain: MutationDomain,
  ctx?: { candidateId?: string; jobId?: string },
): Promise<void> {
  const keys: readonly (readonly unknown[])[] = (() => {
    switch (domain) {
      case 'candidate.create':
        return [
          queryKeys.candidates.all,
          queryKeys.analytics.all,
          queryKeys.jobs.all,
          queryKeys.resumes.all,
        ]
      case 'candidate.update':
        return [
          queryKeys.candidates.all,
          queryKeys.jobs.all,
          queryKeys.analytics.all,
        ]
      case 'candidate.delete':
      case 'privacy.erasure':
        return [
          queryKeys.candidates.all,
          queryKeys.jobs.all,
          queryKeys.interviews.all,
          queryKeys.analytics.all,
          queryKeys.talentPools.all,
          queryKeys.privacy.all,
        ]
      case 'candidate.note':
        return ctx?.candidateId
          ? [queryKeys.candidates.notes(ctx.candidateId), queryKeys.candidates.activity(ctx.candidateId)]
          : [queryKeys.candidates.all]
      case 'job.create':
      case 'job.update':
      case 'job.delete':
        return [queryKeys.jobs.all, queryKeys.analytics.all, queryKeys.interviews.all]
      case 'job.match':
        return ctx?.jobId
          ? [queryKeys.jobs.matches(ctx.jobId), queryKeys.jobs.detail(ctx.jobId)]
          : [queryKeys.jobs.all]
      case 'application.change':
        return [
          queryKeys.jobs.all,
          queryKeys.candidates.all,
          queryKeys.analytics.all,
          queryKeys.interviews.all,
        ]
      case 'interview.change':
        return [queryKeys.interviews.all, queryKeys.candidates.all, queryKeys.jobs.all, queryKeys.analytics.all]
      case 'email.send':
        return ctx?.candidateId ? [queryKeys.candidates.activity(ctx.candidateId)] : [queryKeys.candidates.all]
      case 'offer.change':
        return [queryKeys.jobs.all, queryKeys.candidates.all, queryKeys.analytics.all]
      case 'talentPool.change':
        return [queryKeys.talentPools.all, queryKeys.candidates.all, queryKeys.jobs.all]
      case 'privacy.remap':
        return [queryKeys.candidates.all, queryKeys.privacy.all]
      case 'resume.change':
        return [queryKeys.resumes.all, queryKeys.candidates.all]
      case 'user.change':
        return [queryKeys.auth.users(), queryKeys.auth.me()]
      case 'preferences.update':
        return [queryKeys.auth.me()]
      case 'settings.update':
        return [queryKeys.settings.all, queryKeys.candidates.all, queryKeys.analytics.all, queryKeys.privacy.all]
    }
  })()

  await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
}
