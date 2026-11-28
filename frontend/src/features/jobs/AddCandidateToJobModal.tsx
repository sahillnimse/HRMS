import { Search, X } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { CandidateSearchItem } from '@/types'

interface AddCandidateToJobModalProps {
  open: boolean
  jobTitle: string
  candidates: CandidateSearchItem[]
  existingCandidateIds: Set<string>
  candSearch: string
  setCandSearch: (v: string) => void
  addingId: string | null
  onAddCandidate: (candidateId: string) => void
  onClose: () => void
}

export function AddCandidateToJobModal({
  open,
  jobTitle,
  candidates,
  existingCandidateIds,
  candSearch,
  setCandSearch,
  addingId,
  onAddCandidate,
  onClose,
}: AddCandidateToJobModalProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Add Candidate to ${jobTitle}`}
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-border bg-surface p-6 shadow-2xl animate-scale-in"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h3 className="text-base font-semibold text-foreground">Add Candidate to {jobTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-muted-foreground hover:bg-surface-raised hover:text-foreground"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative mt-4">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={candSearch}
            onChange={(e) => setCandSearch(e.target.value)}
            placeholder="Search saved candidates…"
            className="pl-9"
          />
        </div>

        <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
          {candidates.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No candidates found.</p>
          ) : (
            candidates.map((c) => {
              const alreadyIn = existingCandidateIds.has(c.id)
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised/40 p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={c.full_name} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{c.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.primary_domain} · {c.years_experience} yrs
                      </p>
                    </div>
                  </div>
                  {alreadyIn ? (
                    <Badge variant="secondary">In pipeline</Badge>
                  ) : (
                    <Button
                      size="sm"
                      loading={addingId === c.id}
                      onClick={() => onAddCandidate(c.id)}
                    >
                      Add
                    </Button>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
