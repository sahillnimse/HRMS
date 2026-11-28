import { Briefcase, Code2, Layers, Users } from 'lucide-react'
import { StatCard } from '@/components/ui/StatCard'
import { formatYears } from '@/lib/utils'
import type { CandidateStats } from '@/types'

interface DashboardKpiRowProps {
  stats: CandidateStats | null
  loading: boolean
}

export function DashboardKpiRow({ stats, loading }: DashboardKpiRowProps) {
  const topDomain = stats?.domains[0]
  const topSkill = stats?.top_skills[0]

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total Candidates"
        value={stats ? String(stats.total) : '0'}
        badge={
          stats && stats.added_this_week > 0
            ? `+${stats.added_this_week} this week`
            : 'Ready to grow'
        }
        badgeTone={stats && stats.added_this_week > 0 ? 'success' : 'secondary'}
        icon={Users}
        iconTint="bg-brand-50 text-brand-600 ring-1 ring-brand-100 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-400/20"
        accentBar="from-brand-500 to-teal-400"
        to="/candidates"
        loading={loading && !stats}
        className="animate-fade-up stagger-1"
      />
      <StatCard
        label="Avg. Experience"
        value={stats ? formatYears(stats.avg_years_experience) : '0 yrs'}
        badge="Across saved pool"
        badgeTone="secondary"
        icon={Briefcase}
        iconTint="bg-coral-50 text-coral-600 ring-1 ring-coral-100 dark:bg-coral-500/15 dark:text-coral-300 dark:ring-coral-400/20"
        accentBar="from-coral-400 to-amber-400"
        loading={loading && !stats}
        className="animate-fade-up stagger-2"
      />
      <StatCard
        label="Active Domains"
        value={stats ? String(stats.domains.length) : '0'}
        badge={topDomain ? `Top: ${topDomain.name}` : 'No domains yet'}
        badgeTone={topDomain ? 'brand' : 'secondary'}
        icon={Layers}
        iconTint="bg-amber-50 text-amber-600 ring-1 ring-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20"
        accentBar="from-amber-400 to-orange-400"
        loading={loading && !stats}
        className="animate-fade-up stagger-3"
      />
      <StatCard
        label="Most Common Skill"
        value={topSkill ? topSkill.name : '—'}
        badge={
          topSkill
            ? `${topSkill.count} candidate${topSkill.count === 1 ? '' : 's'}`
            : 'Upload CV to map'
        }
        badgeTone={topSkill ? 'brand' : 'secondary'}
        icon={Code2}
        iconTint="bg-sky-50 text-sky-600 ring-1 ring-sky-100 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/20"
        accentBar="from-sky-500 to-brand-400"
        loading={loading && !stats}
        className="animate-fade-up stagger-4"
      />
    </div>
  )
}
