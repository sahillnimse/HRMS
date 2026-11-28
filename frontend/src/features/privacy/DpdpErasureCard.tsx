import { useState } from 'react'
import { FileWarning, Plus, Trash2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useAddToast } from '@/components/ui/Toast'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Select } from '@/components/ui/Select'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import type { ErasureRequest } from '@/types'

interface DpdpErasureCardProps {
  requests: ErasureRequest[]
  loading: boolean
  onRefresh: () => void
}

export function DpdpErasureCard({ requests, loading, onRefresh }: DpdpErasureCardProps) {
  const { isAdmin } = useAuth()
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [showNew, setShowNew] = useState(false)
  const [candidateId, setCandidateId] = useState('')
  const [requestType, setRequestType] = useState<'erasure' | 'consent_withdrawal' | 'data_export'>('erasure')
  const [reason, setReason] = useState('')
  const [creating, setCreating] = useState(false)
  const [executeTarget, setExecuteTarget] = useState<ErasureRequest | null>(null)
  const [executing, setExecuting] = useState(false)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!candidateId.trim()) {
      addToast('Enter the candidate UUID to log an erasure request.', 'error')
      return
    }
    setCreating(true)
    try {
      await api.post<ErasureRequest>('/privacy/erasure-requests', {
        candidate_id: candidateId.trim(),
        request_type: requestType,
        reason: reason.trim(),
      })
      addToast('DPDP erasure / consent request logged', 'success')
      setCandidateId('')
      setReason('')
      setShowNew(false)
      onRefresh()
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to log DPDP request'), 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleExecute = async () => {
    if (!executeTarget) return
    setExecuting(true)
    try {
      await api.post<ErasureRequest>(`/privacy/erasure-requests/${executeTarget.id}/execute`)
      await invalidateAfterMutation(qc, 'privacy.erasure')
      addToast('Candidate PII & resume deleted; PII-free DPDP compliance proof retained.', 'success')
      setExecuteTarget(null)
      onRefresh()
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to execute erasure request'), 'error')
    } finally {
      setExecuting(false)
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileWarning size={17} className="text-coral-600 dark:text-red-400" />
              <CardTitle>
                India DPDP Act — Erasure &amp; Consent Requests ({requests.length})
              </CardTitle>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowNew((v) => !v)}>
              <Plus size={14} />
              {showNew ? 'Close Form' : 'Log Request'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs leading-5 text-muted-foreground">
            Track candidate data erasure or consent-withdrawal requests. Executing a request
            permanently deletes the candidate profile, parsed text, and stored CV file while keeping
            a PII-free SHA-256 compliance proof (<code className="font-mono">candidate_ref_hash</code>).
          </p>

          {showNew && (
            <form
              onSubmit={handleCreate}
              className="grid grid-cols-1 gap-3 rounded-xl border border-coral-200/80 bg-coral-50/30 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:items-end animate-fade-in"
            >
              <div className="space-y-1">
                <Label htmlFor="dpdp-cand-id" className="text-xs">Candidate ID (UUID) *</Label>
                <Input
                  id="dpdp-cand-id"
                  value={candidateId}
                  onChange={(e) => setCandidateId(e.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dpdp-type" className="text-xs">Request Type</Label>
                <Select
                  id="dpdp-type"
                  value={requestType}
                  onChange={(e) =>
                    setRequestType(e.target.value as 'erasure' | 'consent_withdrawal' | 'data_export')
                  }
                >
                  <option value="erasure">Data Erasure (Right to be Forgotten)</option>
                  <option value="consent_withdrawal">Consent Withdrawal</option>
                  <option value="data_export">Data Access / Export</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="dpdp-reason" className="text-xs">Reason / Ticket Ref</Label>
                <Input
                  id="dpdp-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Candidate requested via email"
                />
              </div>
              <Button type="submit" size="sm" loading={creating}>
                Log Request
              </Button>
            </form>
          )}

          {loading && requests.length === 0 ? (
            <div className="skeleton h-20 rounded-xl" />
          ) : requests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
              No DPDP erasure or consent-withdrawal requests logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="min-w-full divide-y divide-border text-xs">
                <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Ref Hash (PII-free)</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Created</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {requests.map((req) => (
                    <tr key={req.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-foreground">
                        {req.candidate_ref_hash.slice(0, 12)}…
                      </td>
                      <td className="px-4 py-2.5 capitalize text-foreground">
                        {req.request_type.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 text-muted-foreground">
                        {req.reason || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground tabular-metric">
                        {new Date(req.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {req.status === 'pending' && isAdmin ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setExecuteTarget(req)}
                            className="h-7 border-red-200 px-2.5 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-500/30 dark:text-red-400"
                          >
                            <Trash2 size={12} />
                            Execute Erasure
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {req.processed_at
                              ? `Done ${new Date(req.processed_at).toLocaleDateString()}`
                              : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(executeTarget)}
        title="Execute DPDP Erasure Request?"
        description={`This permanently deletes the candidate profile, parsed text, and stored resume file for ref ${executeTarget?.candidate_ref_hash.slice(0, 12) ?? ''}… while retaining a PII-free compliance proof. This cannot be undone.`}
        confirmLabel="Execute Erasure"
        loading={executing}
        onConfirm={() => void handleExecute()}
        onCancel={() => setExecuteTarget(null)}
      />
    </>
  )
}
