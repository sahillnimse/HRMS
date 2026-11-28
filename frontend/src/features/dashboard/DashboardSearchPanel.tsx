import { Code2, Filter, Search, Wand2, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { SkillFilters } from '@/components/SkillFilters'
import { cn } from '@/lib/utils'
import type { NLSearchResponse } from '@/types'

interface DashboardSearchPanelProps {
  nlMode: boolean
  setNlMode: (v: boolean) => void
  nlQuery: string
  setNlQuery: (v: string) => void
  nlLoading: boolean
  nlResult: NLSearchResponse | null
  onRunNlSearch: (q: string) => void
  onClearNl: () => void
  search: string
  setSearch: (v: string) => void
  domain: string
  setDomain: (v: string) => void
  allDomains: string[]
  minYears: string
  setMinYears: (v: string) => void
  maxYears: string
  setMaxYears: (v: string) => void
  skills: string[]
  availableSkills: string[]
  showSkillDrawer: boolean
  setShowSkillDrawer: (fn: (v: boolean) => boolean) => void
  onToggleSkill: (skill: string) => void
  onClearSkills: () => void
  activeFilterCount: number
  onResetAll: () => void
}

export function DashboardSearchPanel({
  nlMode,
  setNlMode,
  nlQuery,
  setNlQuery,
  nlLoading,
  nlResult,
  onRunNlSearch,
  onClearNl,
  search,
  setSearch,
  domain,
  setDomain,
  allDomains,
  minYears,
  setMinYears,
  maxYears,
  setMaxYears,
  skills,
  availableSkills,
  showSkillDrawer,
  setShowSkillDrawer,
  onToggleSkill,
  onClearSkills,
  activeFilterCount,
  onResetAll,
}: DashboardSearchPanelProps) {
  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-brand-600 dark:text-brand-400" />
            <CardTitle className="text-sm">Search &amp; Filters</CardTitle>
            {activeFilterCount > 0 && <Badge variant="brand">{activeFilterCount} active</Badge>}
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface-raised p-0.5">
              <button
                type="button"
                onClick={() => setNlMode(false)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-semibold transition',
                  !nlMode
                    ? 'bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Filters
              </button>
              <button
                type="button"
                onClick={() => setNlMode(true)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition',
                  nlMode
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Wand2 size={12} />
                Natural Language
              </button>
            </div>
            {!nlMode && availableSkills.length > 0 && (
              <Button
                type="button"
                variant={showSkillDrawer || skills.length > 0 ? 'soft' : 'outline'}
                size="sm"
                onClick={() => setShowSkillDrawer((v) => !v)}
              >
                <Code2 size={14} />
                Skills{skills.length ? ` (${skills.length})` : ''}
              </Button>
            )}
            {(activeFilterCount > 0 || nlResult) && (
              <Button type="button" variant="ghost" size="sm" onClick={onResetAll}>
                <X size={14} />
                Reset
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {nlMode ? (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                onRunNlSearch(nlQuery)
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <div className="relative flex-1">
                <Wand2
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-500"
                />
                <Input
                  value={nlQuery}
                  onChange={(e) => setNlQuery(e.target.value)}
                  placeholder='Try: "Python, 3+ yrs, Pune, notice < 30 days" or "React 2-5 years Bangalore"'
                  className="pl-9 pr-8"
                />
                {nlQuery && (
                  <button
                    type="button"
                    onClick={onClearNl}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                    aria-label="Clear natural language query"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <Button type="submit" loading={nlLoading} disabled={!nlQuery.trim()}>
                <Search size={14} />
                Search
              </Button>
            </form>

            {nlResult && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-brand-200/70 bg-brand-50/40 px-3 py-2 text-xs dark:border-brand-400/30 dark:bg-brand-500/10">
                <span className="font-semibold text-brand-800 dark:text-brand-300">Parsed filters:</span>
                {nlResult.parsed_filters.skills.map((sk) => (
                  <Badge key={`nl-sk-${sk}`} variant="brand">
                    Skill: {sk}
                  </Badge>
                ))}
                {nlResult.parsed_filters.min_years != null && (
                  <Badge variant="secondary">≥ {nlResult.parsed_filters.min_years} yrs</Badge>
                )}
                {nlResult.parsed_filters.max_years != null && (
                  <Badge variant="secondary">≤ {nlResult.parsed_filters.max_years} yrs</Badge>
                )}
                {nlResult.parsed_filters.city && (
                  <Badge variant="secondary">City: {nlResult.parsed_filters.city}</Badge>
                )}
                {nlResult.parsed_filters.max_notice_days != null && (
                  <Badge variant="secondary">
                    Notice ≤ {nlResult.parsed_filters.max_notice_days}d
                  </Badge>
                )}
                {nlResult.parsed_filters.primary_domain && (
                  <Badge variant="secondary">
                    Domain: {nlResult.parsed_filters.primary_domain}
                  </Badge>
                )}
                {nlResult.parsed_filters.semantic_query && (
                  <Badge variant="outline">Query: {nlResult.parsed_filters.semantic_query}</Badge>
                )}
                <span className="ml-auto text-[11px] text-muted-foreground">
                  via {nlResult.parser_mode === 'gemini' ? 'Gemini NL' : 'Deterministic NL'}
                </span>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Hybrid search by name, skills, role, summary, or domain…"
                  className="pl-9 pr-8"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="md:col-span-3">
                <Select value={domain} onChange={(e) => setDomain(e.target.value)}>
                  <option value="">All domains</option>
                  {allDomains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-2">
                <Input
                  type="number"
                  min={0}
                  value={minYears}
                  onChange={(e) => setMinYears(e.target.value)}
                  placeholder="Min yrs"
                />
              </div>

              <div className="md:col-span-2">
                <Input
                  type="number"
                  min={0}
                  value={maxYears}
                  onChange={(e) => setMaxYears(e.target.value)}
                  placeholder="Max yrs"
                />
              </div>
            </div>

            {showSkillDrawer && availableSkills.length > 0 && (
              <SkillFilters
                availableSkills={availableSkills}
                selectedSkills={skills}
                onToggleSkill={onToggleSkill}
                onClearSkills={onClearSkills}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
