import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { cn } from '@/lib/utils'
import type { CandidateStats } from '@/types'

interface DashboardTalentBreakdownProps {
  stats: CandidateStats | null
  activeDomain: string
  selectedSkills: string[]
  onToggleDomain: (domainName: string) => void
  onToggleSkill: (skill: string) => void
}

export function DashboardTalentBreakdown({
  stats,
  activeDomain,
  selectedSkills,
  onToggleDomain,
  onToggleSkill,
}: DashboardTalentBreakdownProps) {
  if (!stats || stats.total <= 0) return null

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-5">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Domain Distribution</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {stats.domains.slice(0, 4).map((d) => {
            const pct = Math.round((d.count / Math.max(1, stats.total)) * 100)
            const active = activeDomain === d.name
            return (
              <button
                key={d.name}
                type="button"
                onClick={() => onToggleDomain(d.name)}
                className="group block w-full text-left"
              >
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span
                    className={cn(
                      'font-medium transition',
                      active
                        ? 'text-brand-700 dark:text-brand-300'
                        : 'text-foreground group-hover:text-brand-600',
                    )}
                  >
                    {d.name}
                  </span>
                  <span className="tabular-metric text-muted-foreground">
                    {d.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      'h-full rounded-full animate-bar-grow transition-all',
                      active
                        ? 'bg-gradient-to-r from-brand-600 to-teal-500'
                        : 'bg-gradient-to-r from-brand-400 to-teal-400 group-hover:from-brand-500 group-hover:to-coral-400',
                    )}
                    style={{ width: `${Math.max(6, pct)}%` }}
                  />
                </div>
              </button>
            )
          })}
        </CardContent>
      </Card>

      <Card className="lg:col-span-7">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Top Skills in Talent Pool</CardTitle>
            <span className="text-xs text-muted-foreground">Click any skill to filter</span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {stats.top_skills.slice(0, 14).map((s) => {
              const active = selectedSkills.includes(s.name)
              return (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onToggleSkill(s.name)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                    active
                      ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                      : 'border-border bg-surface-raised text-foreground hover:border-brand-300 hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <span>{s.name}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10px] font-semibold tabular-metric',
                      active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {s.count}
                  </span>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
