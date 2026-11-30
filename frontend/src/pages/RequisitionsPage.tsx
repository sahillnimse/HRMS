import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ClipboardCheck, ExternalLink, Plus, XCircle } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'
import { Badge } from '@/components/ui/Badge'

interface RequisitionItem {
  id: string
  title: string
  department: string
  location: string
  headcount: number
  justification: string
  budget_range: string
  status: 'pending' | 'approved' | 'rejected'
  review_note: string | null
  created_job_id: string | null
  created_at: string
}

export default function RequisitionsPage() {
  const { canWrite, isAdmin } = useAuth()
  const addToast = useAddToast()
  const qc = useQueryClient()

  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [location, setLocation] = useState('')
  const [headcount, setHeadcount] = useState('1')
  const [budgetRange, setBudgetRange] = useState('')
  const [justification, setJustification] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [noteById, setNoteById] = useState<Record<string, string>>({})
  const [decidingId, setDecidingId] = useState<string | null>(null)

  const reqQuery = useQuery({
    queryKey: ['requisitions', 'list'],
    queryFn: async () => (await api.get<RequisitionItem[]>('/requisitions/')).data,
    retry: false,
  })

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await api.post('/requisitions/', {
        title: title.trim(),
        department: department.trim(),
        location: location.trim(),
        headcount: Math.max(1, Number(headcount) || 1),
        budget_range: budgetRange.trim(),
        justification: justification.trim(),
      })
      setTitle('')
      setDepartment('')
      setLocation('')
      setHeadcount('1')
      setBudgetRange('')
      setJustification('')
      await reqQuery.refetch()
      addToast('Requisition submitted for approval', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to submit requisition'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDecide = async (id: string, decision: 'approved' | 'rejected') => {
    setDecidingId(id)
    try {
      await api.post(`/requisitions/${id}/decision`, {
        decision,
        review_note: noteById[id] || '',
      })
      await reqQuery.refetch()
      if (decision === 'approved') {
        await invalidateAfterMutation(qc, 'job.create')
      }
      addToast(
        decision === 'approved'
          ? 'Requisition approved and draft Job created'
          : 'Requisition rejected',
        decision === 'approved' ? 'success' : 'info',
      )
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to record decision'), 'error')
    } finally {
      setDecidingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hiring Approvals"
        title="Job Requisitions"
        description="Submit headcount requests for admin approval. Approved requisitions automatically create a draft Job."
      />

      {reqQuery.error ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            <ClipboardCheck size={24} className="mx-auto mb-2 text-muted-foreground" />
            Requisitions workflow is currently disabled. Set <code className="font-mono">ENABLE_REQUISITIONS=true</code> on the backend to enable it.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {canWrite && (
            <Card className="lg:col-span-4 h-fit">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">New Requisition Request</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
                  <div>
                    <Label htmlFor="req-title">Role Title *</Label>
                    <Input id="req-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="req-dept">Department</Label>
                      <Input id="req-dept" value={department} onChange={(e) => setDepartment(e.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="req-hc">Headcount</Label>
                      <Input
                        id="req-hc"
                        type="number"
                        min={1}
                        max={100}
                        value={headcount}
                        onChange={(e) => setHeadcount(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="req-loc">Location</Label>
                      <Input id="req-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="req-budget">Budget Range</Label>
                      <Input id="req-budget" value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)} placeholder="e.g. 20-28 LPA" />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="req-just">Business Justification</Label>
                    <Textarea id="req-just" rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} />
                  </div>
                  <Button type="submit" size="sm" loading={submitting} className="w-full">
                    <Plus size={14} /> Submit Request
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className={canWrite ? 'space-y-3 lg:col-span-8' : 'space-y-3 lg:col-span-12'}>
            {(reqQuery.data || []).length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-muted-foreground">
                  No requisitions submitted yet.
                </CardContent>
              </Card>
            ) : (
              (reqQuery.data || []).map((r) => (
                <Card key={r.id}>
                  <CardContent className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-foreground">{r.title}</h3>
                        <p className="text-xs text-muted-foreground">
                          {[r.department, r.location, `${r.headcount} seat(s)`, r.budget_range]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <Badge
                        variant={
                          r.status === 'approved'
                            ? 'success'
                            : r.status === 'rejected'
                              ? 'destructive'
                              : 'warning'
                        }
                        className="capitalize"
                      >
                        {r.status}
                      </Badge>
                    </div>
                    {r.justification && (
                      <p className="text-xs text-muted-foreground">{r.justification}</p>
                    )}
                    {r.review_note && (
                      <p className="rounded-lg bg-surface-raised px-3 py-2 text-xs text-foreground">
                        <strong>Review note:</strong> {r.review_note}
                      </p>
                    )}
                    {r.created_job_id && (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/jobs/${r.created_job_id}`}>
                          <ExternalLink size={13} /> Open Auto-Created Draft Job
                        </Link>
                      </Button>
                    )}
                    {isAdmin && r.status === 'pending' && (
                      <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center">
                        <Input
                          value={noteById[r.id] || ''}
                          onChange={(e) =>
                            setNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder="Optional review note…"
                          className="h-8 text-xs"
                        />
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            size="sm"
                            loading={decidingId === r.id}
                            onClick={() => void handleDecide(r.id, 'approved')}
                          >
                            <CheckCircle2 size={13} /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={decidingId === r.id}
                            onClick={() => void handleDecide(r.id, 'rejected')}
                            className="text-red-600 dark:text-red-400"
                          >
                            <XCircle size={13} /> Reject
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
