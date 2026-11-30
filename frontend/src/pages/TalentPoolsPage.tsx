import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Edit3, GitMerge, Plus, Tag, Trash2, Users, X } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useBlindMode } from '@/contexts/BlindModeContext'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { cn } from '@/lib/utils'
import type { TalentPool } from '@/types'

interface PoolMember {
  candidate_id: string
  full_name: string
  primary_domain: string
  years_experience: number
  notes: string
  added_at: string
}

export default function TalentPoolsPage() {
  const { canWrite } = useAuth()
  const { blindMode } = useBlindMode()
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<TalentPool | null>(null)

  const poolsQuery = useQuery({
    queryKey: queryKeys.talentPools.list(),
    queryFn: async () => (await api.get<TalentPool[]>('/talent-pools/')).data,
  })

  const pools = poolsQuery.data ?? []
  const activePool = pools.find((p) => p.id === selectedPoolId) ?? pools[0] ?? null

  const membersQuery = useQuery({
    queryKey: queryKeys.talentPools.members(activePool?.id || '', blindMode),
    queryFn: async () =>
      (
        await api.get<PoolMember[]>(`/talent-pools/${activePool!.id}/members`, {
          params: blindMode ? { blind: true } : undefined,
        })
      ).data,
    enabled: Boolean(activePool?.id),
  })

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setCreating(true)
    try {
      const res = await api.post<TalentPool>('/talent-pools/', {
        name: newName.trim(),
        description: newDesc.trim(),
      })
      await invalidateAfterMutation(qc, 'talentPool.change')
      setSelectedPoolId(res.data.id)
      setNewName('')
      setNewDesc('')
      addToast(`Created talent pool "${res.data.name}"`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to create pool'), 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleRename = async (pool: TalentPool) => {
    if (!renameVal.trim()) return
    try {
      await api.patch(`/talent-pools/${pool.id}`, { name: renameVal.trim() })
      await invalidateAfterMutation(qc, 'talentPool.change')
      setRenamingId(null)
      addToast('Talent pool renamed.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to rename pool'), 'error')
    }
  }

  const handleMerge = async (sourcePool: TalentPool) => {
    if (!mergeTargetId) return
    try {
      const res = await api.post<{ moved_members: number }>(`/talent-pools/${sourcePool.id}/merge`, {
        target_pool_id: mergeTargetId,
      })
      await invalidateAfterMutation(qc, 'talentPool.change')
      setSelectedPoolId(mergeTargetId)
      setMergeTargetId('')
      addToast(`Merged ${res.data.moved_members} member(s) into target pool.`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to merge pools'), 'error')
    }
  }

  const handleDeletePool = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/talent-pools/${deleteTarget.id}`)
      await invalidateAfterMutation(qc, 'talentPool.change')
      setDeleteTarget(null)
      setSelectedPoolId(null)
      addToast('Talent pool deleted (all candidates remain intact).', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to delete pool'), 'error')
    }
  }

  const handleRemoveMember = async (candidateId: string) => {
    if (!activePool) return
    try {
      await api.delete(`/talent-pools/${activePool.id}/members/${candidateId}`)
      await invalidateAfterMutation(qc, 'talentPool.change')
      void membersQuery.refetch()
      addToast('Removed from talent pool.', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to remove member'), 'error')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Talent Sourcing"
        title="Talent Pools"
        description="Organize high-potential candidates and silver medalists into reusable curated pools. Deleting or merging a pool never deletes candidates."
      />

      {canWrite && (
        <Card>
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2.5">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New pool name (e.g. Senior Backend Silver Medalists)"
                className="max-w-xs"
                required
              />
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional description"
                className="max-w-sm"
              />
              <Button type="submit" size="sm" loading={creating}>
                <Plus size={14} />
                Create Pool
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {pools.length === 0 ? (
        <EmptyState
          illustration="candidates"
          title="No talent pools yet"
          description="Create a pool above or tag candidates directly from any candidate profile."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {pools.map((p) => {
              const selected = activePool?.id === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPoolId(p.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition',
                    selected
                      ? 'border-brand-400 bg-accent/60 shadow-sm'
                      : 'border-border bg-surface hover:border-brand-300/60',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Tag size={14} className="shrink-0 text-brand-600 dark:text-brand-400" />
                      <p className="truncate text-sm font-bold text-foreground">{p.name}</p>
                    </div>
                    {p.description && (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{p.description}</p>
                    )}
                  </div>
                  <Badge variant="brand" className="tabular-metric">
                    {p.member_count}
                  </Badge>
                </button>
              )
            })}
          </div>

          <div className="lg:col-span-8">
            {activePool && (
              <Card>
                <CardHeader className="border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {renamingId === activePool.id ? (
                      <div className="flex items-center gap-2">
                        <Input
                          value={renameVal}
                          onChange={(e) => setRenameVal(e.target.value)}
                          className="h-8 w-56 text-sm"
                        />
                        <Button size="sm" onClick={() => void handleRename(activePool)}>
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRenamingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <Users size={17} className="text-brand-600 dark:text-brand-400" />
                          {activePool.name}
                        </CardTitle>
                        {activePool.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {activePool.description}
                          </p>
                        )}
                      </div>
                    )}

                    {canWrite && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRenamingId(activePool.id)
                            setRenameVal(activePool.name)
                          }}
                        >
                          <Edit3 size={13} />
                          Rename
                        </Button>
                        {pools.length > 1 && (
                          <div className="inline-flex items-center gap-1.5">
                            <Select
                              value={mergeTargetId}
                              onChange={(e) => setMergeTargetId(e.target.value)}
                              className="h-8 w-40 text-xs"
                              aria-label="Merge into target pool"
                            >
                              <option value="">Merge into…</option>
                              {pools
                                .filter((other) => other.id !== activePool.id)
                                .map((other) => (
                                  <option key={other.id} value={other.id}>
                                    {other.name}
                                  </option>
                                ))}
                            </Select>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!mergeTargetId}
                              onClick={() => void handleMerge(activePool)}
                            >
                              <GitMerge size={13} />
                              Merge
                            </Button>
                          </div>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDeleteTarget(activePool)}
                          className="text-red-600 dark:text-red-400"
                        >
                          <Trash2 size={13} />
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-0">
                  {(membersQuery.data ?? []).length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">
                      No candidates tagged in this pool yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-border">
                      {(membersQuery.data ?? []).map((m) => (
                        <div
                          key={m.candidate_id}
                          className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              to={`/candidates/${m.candidate_id}`}
                              className="font-semibold text-foreground hover:text-brand-600 hover:underline dark:hover:text-brand-300"
                            >
                              {m.full_name}
                            </Link>
                            <p className="text-muted-foreground">
                              {m.primary_domain} · {m.years_experience} yrs
                              {m.notes ? ` · ${m.notes}` : ''}
                            </p>
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveMember(m.candidate_id)}
                              aria-label={`Remove ${m.full_name} from pool`}
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-raised hover:text-red-600"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete talent pool "${deleteTarget?.name || ''}"?`}
        description="Only the pool and its tags are removed. All candidate profiles remain intact."
        confirmLabel="Delete Pool"
        onConfirm={() => void handleDeletePool()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
