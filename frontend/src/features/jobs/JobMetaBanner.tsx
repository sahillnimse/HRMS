import { Building2, MapPin } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import type { JobDetail } from '@/types'

export function JobMetaBanner({ jobDetail }: { jobDetail: JobDetail }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-card space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {jobDetail.department && (
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Building2 size={14} className="text-muted-foreground" />
            {jobDetail.department}
          </span>
        )}
        {jobDetail.location && (
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <MapPin size={14} className="text-muted-foreground" />
            {jobDetail.location}
          </span>
        )}
        {(jobDetail.min_years != null || jobDetail.max_years != null) && (
          <Badge variant="secondary">
            Experience: {jobDetail.min_years ?? 0}–{jobDetail.max_years ?? '15+'} yrs
          </Badge>
        )}
        <Badge variant="brand">
          {jobDetail.applications.length} candidate
          {jobDetail.applications.length === 1 ? '' : 's'} in pipeline
        </Badge>
      </div>

      {(jobDetail.required_skills.length > 0 || jobDetail.nice_to_have_skills.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          {jobDetail.required_skills.map((sk) => (
            <span
              key={`req-${sk}`}
              className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-300"
            >
              {sk}
            </span>
          ))}
          {jobDetail.nice_to_have_skills.map((sk) => (
            <span
              key={`nice-${sk}`}
              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              {sk} (nice to have)
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
