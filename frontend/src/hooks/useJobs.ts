import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import type {
  ApplicationItem,
  ApplicationStage,
  JobDetail,
  JobItem,
  JobMatchItem,
  JobPayload,
  JobStatus,
} from '@/types'

export function useJobs() {
  const qc = useQueryClient()
  const [jobs, setJobs] = useState<JobItem[]>([])
  const [jobDetail, setJobDetail] = useState<JobDetail | null>(null)
  const [matches, setMatches] = useState<JobMatchItem[]>([])
  const [matchesLoading, setMatchesLoading] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchJobs = useCallback(
    async (params?: { status?: JobStatus; department?: string; search?: string }) => {
      setLoading(true)
      setError(null)
      try {
        const data = await qc.fetchQuery({
          queryKey: queryKeys.jobs.list(params as Record<string, unknown> | undefined),
          queryFn: async () => (await api.get<JobItem[]>('/jobs/', { params })).data,
        })
        setJobs(data)
        return data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load jobs'))
        return []
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const fetchJobDetail = useCallback(
    async (jobId: string) => {
      setLoading(true)
      setError(null)
      try {
        const data = await qc.fetchQuery({
          queryKey: queryKeys.jobs.detail(jobId),
          queryFn: async () => (await api.get<JobDetail>(`/jobs/${jobId}`)).data,
        })
        setJobDetail(data)
        return data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load job'))
        return null
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const createJob = useCallback(
    async (payload: JobPayload): Promise<JobItem | null> => {
      setError(null)
      try {
        const res = await api.post<JobItem>('/jobs/', payload)
        await invalidateAfterMutation(qc, 'job.create', { jobId: res.data.id })
        return res.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to create job'))
        return null
      }
    },
    [qc],
  )

  const updateJob = useCallback(
    async (jobId: string, payload: Partial<JobPayload>): Promise<JobItem | null> => {
      setError(null)
      try {
        const res = await api.put<JobItem>(`/jobs/${jobId}`, payload)
        await invalidateAfterMutation(qc, 'job.update', { jobId })
        return res.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to update job'))
        return null
      }
    },
    [qc],
  )

  const deleteJob = useCallback(
    async (jobId: string): Promise<boolean> => {
      setError(null)
      try {
        await api.delete(`/jobs/${jobId}`)
        await invalidateAfterMutation(qc, 'job.delete', { jobId })
        return true
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to delete job'))
        return false
      }
    },
    [qc],
  )

  const addApplication = useCallback(
    async (candidateId: string, jobId: string, stage: ApplicationStage = 'applied') => {
      setError(null)
      try {
        const res = await api.post<ApplicationItem>('/applications/', {
          candidate_id: candidateId,
          job_id: jobId,
          stage,
        })
        await invalidateAfterMutation(qc, 'application.change', { candidateId, jobId })
        return res.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to add candidate to job'))
        return null
      }
    },
    [qc],
  )

  const moveStage = useCallback(
    async (
      applicationId: string,
      stage: ApplicationStage,
      opts?: { rejection_reason?: string; reason?: string },
    ) => {
      setError(null)
      try {
        const res = await api.patch<ApplicationItem>(`/applications/${applicationId}/stage`, {
          stage,
          ...opts,
        })
        await invalidateAfterMutation(qc, 'application.change', {
          candidateId: res.data.candidate_id,
          jobId: res.data.job_id,
        })
        return res.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to update stage'))
        return null
      }
    },
    [qc],
  )

  const removeApplication = useCallback(
    async (applicationId: string): Promise<boolean> => {
      setError(null)
      try {
        await api.delete(`/applications/${applicationId}`)
        await invalidateAfterMutation(qc, 'application.change')
        return true
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to remove candidate from job'))
        return false
      }
    },
    [qc],
  )

  const fetchJobMatches = useCallback(
    async (jobId: string): Promise<JobMatchItem[]> => {
      setMatchesLoading(true)
      setError(null)
      try {
        const data = await qc.fetchQuery({
          queryKey: queryKeys.jobs.matches(jobId),
          queryFn: async () => (await api.get<JobMatchItem[]>(`/jobs/${jobId}/matches`)).data,
        })
        setMatches(data)
        return data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load match scores'))
        return []
      } finally {
        setMatchesLoading(false)
      }
    },
    [qc],
  )

  const runJobMatch = useCallback(
    async (
      jobId: string,
      opts?: { candidate_ids?: string[]; include_explanations?: boolean },
    ): Promise<JobMatchItem[] | null> => {
      setScoring(true)
      setError(null)
      try {
        const res = await api.post<JobMatchItem[]>(`/jobs/${jobId}/match`, {
          candidate_ids: opts?.candidate_ids ?? null,
          include_explanations: opts?.include_explanations ?? true,
        })
        setMatches(res.data)
        qc.setQueryData(queryKeys.jobs.matches(jobId), res.data)
        await invalidateAfterMutation(qc, 'job.match', { jobId })
        return res.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to run match scoring'))
        return null
      } finally {
        setScoring(false)
      }
    },
    [qc],
  )

  return {
    jobs,
    jobDetail,
    setJobDetail,
    matches,
    setMatches,
    matchesLoading,
    scoring,
    loading,
    error,
    fetchJobs,
    fetchJobDetail,
    createJob,
    updateJob,
    deleteJob,
    addApplication,
    moveStage,
    removeApplication,
    fetchJobMatches,
    runJobMatch,
  }
}
