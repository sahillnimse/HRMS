import { useState, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import type {
  CandidateFilters,
  CandidateResponse,
  CandidateSearchItem,
  CandidateSearchResponse,
  CandidateStats,
  CandidateUpdate,
  PaginatedCandidates,
} from '@/types'

export interface HybridSearchMeta {
  active: boolean
  semantic_enabled: boolean
  semantic_used: boolean
  normalized_skills_filter: string[]
}

export function useCandidates() {
  const qc = useQueryClient()
  const [candidates, setCandidates] = useState<CandidateSearchItem[]>([])
  const [stats, setStats] = useState<CandidateStats | null>(null)
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    page_size: 20,
    pages: 0,
  })
  const [searchMeta, setSearchMeta] = useState<HybridSearchMeta>({
    active: false,
    semantic_enabled: false,
    semantic_used: false,
    normalized_skills_filter: [],
  })
  const [loading, setLoading] = useState(false)
  const [statsLoading, setStatsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<CandidateResponse | null>(null)

  const fetchCandidates = useCallback(
    async (params?: CandidateFilters) => {
      setLoading(true)
      setError(null)
      try {
        const data = await qc.fetchQuery({
          queryKey: queryKeys.candidates.list(params as Record<string, unknown> | undefined),
          queryFn: async () => (await api.get<PaginatedCandidates>('/candidates/', { params })).data,
        })
        setCandidates(data.items)
        setPagination({
          total: data.total,
          page: data.page,
          page_size: data.page_size,
          pages: data.pages,
        })
        setSearchMeta({
          active: false,
          semantic_enabled: false,
          semantic_used: false,
          normalized_skills_filter: [],
        })
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load candidates'))
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const searchCandidates = useCallback(
    async (params: {
      q?: string
      page?: number
      page_size?: number
      primary_domain?: string
      skills?: string
      min_years?: number
      max_years?: number
    }) => {
      setLoading(true)
      setError(null)
      try {
        const data = await qc.fetchQuery({
          queryKey: queryKeys.candidates.search(params as Record<string, unknown>),
          queryFn: async () =>
            (await api.get<CandidateSearchResponse>('/candidates/search', { params })).data,
        })
        setCandidates(data.items)
        setPagination({
          total: data.total,
          page: data.page,
          page_size: data.page_size,
          pages: data.pages,
        })
        setSearchMeta({
          active: true,
          semantic_enabled: data.semantic_enabled,
          semantic_used: data.semantic_used,
          normalized_skills_filter: data.normalized_skills_filter || [],
        })
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to search candidates'))
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const fetchStats = useCallback(async () => {
    setStatsLoading(true)
    try {
      const data = await qc.fetchQuery({
        queryKey: queryKeys.candidates.stats(),
        queryFn: async () => (await api.get<CandidateStats>('/candidates/stats')).data,
      })
      setStats(data)
      return data
    } catch {
      return null
    } finally {
      setStatsLoading(false)
    }
  }, [qc])

  const createCandidate = useCallback(
    async (
      payload: CandidateUpdate & { resume_file_id?: string | null },
    ): Promise<CandidateResponse | null> => {
      setLoading(true)
      setError(null)
      try {
        const response = await api.post<CandidateResponse>('/candidates/', payload)
        setSelected(response.data)
        await invalidateAfterMutation(qc, 'candidate.create', { candidateId: response.data.id })
        return response.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to save candidate'))
        return null
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const updateCandidate = useCallback(
    async (id: string, payload: CandidateUpdate): Promise<CandidateResponse | null> => {
      setLoading(true)
      setError(null)
      try {
        const response = await api.put<CandidateResponse>(`/candidates/${id}`, payload)
        setSelected(response.data)
        await invalidateAfterMutation(qc, 'candidate.update', { candidateId: id })
        return response.data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to update candidate'))
        return null
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const getCandidate = useCallback(
    async (id: string, opts?: { blind?: boolean }): Promise<CandidateResponse | null> => {
      setLoading(true)
      setError(null)
      try {
        const blind = Boolean(opts?.blind)
        const data = await qc.fetchQuery({
          queryKey: queryKeys.candidates.detail(id, blind),
          queryFn: async () =>
            (
              await api.get<CandidateResponse>(`/candidates/${id}`, {
                params: blind ? { blind: true } : undefined,
              })
            ).data,
        })
        setSelected(data)
        return data
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load candidate'))
        return null
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  const deleteCandidate = useCallback(
    async (id: string): Promise<boolean> => {
      setLoading(true)
      setError(null)
      try {
        await api.delete(`/candidates/${id}`)
        await invalidateAfterMutation(qc, 'candidate.delete', { candidateId: id })
        return true
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to delete candidate'))
        return false
      } finally {
        setLoading(false)
      }
    },
    [qc],
  )

  return {
    candidates,
    stats,
    pagination,
    searchMeta,
    loading,
    statsLoading,
    error,
    selected,
    fetchCandidates,
    searchCandidates,
    fetchStats,
    createCandidate,
    updateCandidate,
    getCandidate,
    deleteCandidate,
    setSelected,
  }
}
