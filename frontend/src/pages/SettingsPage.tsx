import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  Bell,
  ClipboardList,
  Clock,
  Code2,
  Mail,
  Plug,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/Textarea'
import { Badge } from '@/components/ui/Badge'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { cn } from '@/lib/utils'
import type {
  EmailTemplate,
  EmailTemplateVersion,
  InboundEmailLog,
  IntegrationStatus,
  ScorecardTemplate,
  SettingItem,
  SettingPreviewResponse,
  SettingsRegistryResponse,
  SkillNormalization,
  UnmappedSkillItem,
} from '@/types'

type SectionKey =
  | 'hiring_checks'
  | 'pipeline_emails'
  | 'scorecards'
  | 'skills'
  | 'privacy'
  | 'integrations'
  | 'notifications'

const SECTIONS: { id: SectionKey; label: string; icon: typeof Sliders }[] = [
  { id: 'hiring_checks', label: 'Hiring Checks', icon: Sliders },
  { id: 'pipeline_emails', label: 'Pipeline & Emails', icon: Mail },
  { id: 'scorecards', label: 'Scorecards', icon: ClipboardList },
  { id: 'skills', label: 'Skills & Aliases', icon: Code2 },
  { id: 'privacy', label: 'Privacy & Retention', icon: Shield },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'notifications', label: 'Notifications & General', icon: Bell },
]

const EFFECT_BADGE: Record<string, { label: string; variant: 'success' | 'brand' | 'secondary' }> = {
  live: { label: 'Live immediately', variant: 'success' },
  recompute: { label: 'Recomputes lazily', variant: 'brand' },
  new_only: { label: 'Future items only', variant: 'secondary' },
}

export default function SettingsPage() {
  const { isAdmin } = useAuth()
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [section, setSection] = useState<SectionKey>('hiring_checks')
  const [drafts, setDrafts] = useState<Record<string, unknown>>({})
  const [previews, setPreviews] = useState<Record<string, SettingPreviewResponse>>({})
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [previewingKey, setPreviewingKey] = useState<string | null>(null)

  // Email templates state
  const [editingTpl, setEditingTpl] = useState<EmailTemplate | null>(null)
  const [tplSubject, setTplSubject] = useState('')
  const [tplBody, setTplBody] = useState('')
  const [tplVersions, setTplVersions] = useState<EmailTemplateVersion[]>([])

  // Skills alias state
  const [newAlias, setNewAlias] = useState('')
  const [newCanonical, setNewCanonical] = useState('')
  const [csvText, setCsvText] = useState('')
  const [aliasPreview, setAliasPreview] = useState<{
    alias: string
    candidates_affected: number
    jobs_affected: number
  } | null>(null)

  // Integrations health / test email
  const [healthItems, setHealthItems] = useState<IntegrationStatus[] | null>(null)
  const [checkingHealth, setCheckingHealth] = useState(false)
  const [sendingTestEmail, setSendingTestEmail] = useState(false)

  // Legacy CV Section Remap (moved from Privacy per B5)
  const [remapPreview, setRemapPreview] = useState<{
    dry_run: boolean
    scanned: number
    would_update: number
    updated: number
    skipped_hand_edited: number
  } | null>(null)
  const [remapping, setRemapping] = useState(false)
  const [confirmRemap, setConfirmRemap] = useState(false)

  const registryQuery = useQuery({
    queryKey: queryKeys.settings.registry(),
    queryFn: async () => (await api.get<SettingsRegistryResponse>('/settings/registry')).data,
  })

  const templatesQuery = useQuery({
    queryKey: ['email-templates', 'list'],
    queryFn: async () => (await api.get<EmailTemplate[]>('/email-templates/')).data,
    enabled: section === 'pipeline_emails',
  })

  const scorecardsQuery = useQuery({
    queryKey: ['scorecard-templates', 'list'],
    queryFn: async () => (await api.get<ScorecardTemplate[]>('/scorecard-templates/')).data,
    enabled: section === 'scorecards',
  })

  const skillsQuery = useQuery({
    queryKey: ['skills', 'normalizations'],
    queryFn: async () => (await api.get<SkillNormalization[]>('/skills/normalizations')).data,
    enabled: section === 'skills',
  })

  const unmappedQuery = useQuery({
    queryKey: ['skills', 'unmapped'],
    queryFn: async () => (await api.get<UnmappedSkillItem[]>('/settings/skills/unmapped')).data,
    enabled: section === 'skills',
  })

  const inboundLogsQuery = useQuery({
    queryKey: queryKeys.resumes.inboundLogs(),
    queryFn: async () => (await api.get<InboundEmailLog[]>('/resumes/inbound-logs')).data,
    enabled: section === 'integrations',
  })

  const itemsBySection = useMemo(() => {
    const all = registryQuery.data?.items ?? []
    if (section === 'notifications') {
      return all.filter((i) => i.category === 'notifications' || i.category === 'general')
    }
    return all.filter((i) => i.category === section)
  }, [registryQuery.data, section])

  const dirtyKeys = Object.keys(drafts)

  const setDraft = (key: string, val: unknown) => {
    setDrafts((prev) => ({ ...prev, [key]: val }))
  }

  const clearDraft = (key: string) => {
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setPreviews((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const handlePreview = async (item: SettingItem) => {
    const val = keyValue(item)
    setPreviewingKey(item.key)
    try {
      const res = await api.post<SettingPreviewResponse>(`/settings/${item.key}/preview`, {
        value: val,
      })
      setPreviews((prev) => ({ ...prev, [item.key]: res.data }))
    } catch (err) {
      addToast(getErrorMessage(err, 'Preview failed'), 'error')
    } finally {
      setPreviewingKey(null)
    }
  }

  const handleSaveSetting = async (item: SettingItem) => {
    const val = keyValue(item)
    setSavingKey(item.key)
    try {
      const res = await api.put<SettingItem>(`/settings/${item.key}`, { value: val })
      clearDraft(item.key)
      await invalidateAfterMutation(qc, 'settings.update')
      addToast(`Saved "${res.data.label}". ${res.data.effect_note}`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not save setting'), 'error')
    } finally {
      setSavingKey(null)
    }
  }

  const handleResetSetting = async (item: SettingItem) => {
    setSavingKey(item.key)
    try {
      const res = await api.post<SettingItem>(`/settings/${item.key}/reset`)
      clearDraft(item.key)
      await invalidateAfterMutation(qc, 'settings.update')
      addToast(`Reset "${res.data.label}" to default (${String(res.data.default_value)}).`, 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not reset setting'), 'error')
    } finally {
      setSavingKey(null)
    }
  }

  const keyValue = (item: SettingItem) => (item.key in drafts ? drafts[item.key] : item.value)

  const openTemplateEditor = async (tpl: EmailTemplate) => {
    setEditingTpl(tpl)
    setTplSubject(tpl.subject)
    setTplBody(tpl.body)
    try {
      const res = await api.get<EmailTemplateVersion[]>(`/email-templates/${tpl.id}/versions`)
      setTplVersions(res.data || [])
    } catch {
      setTplVersions([])
    }
  }

  const saveTemplate = async () => {
    if (!editingTpl) return
    try {
      await api.put(`/email-templates/${editingTpl.id}`, {
        subject: tplSubject,
        body: tplBody,
      })
      addToast('Email template updated (new version saved; past email logs unchanged).', 'success')
      setEditingTpl(null)
      void templatesQuery.refetch()
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to save template'), 'error')
    }
  }

  const restoreTemplateVersion = async (versionId: string) => {
    if (!editingTpl) return
    try {
      const res = await api.post<EmailTemplate>(
        `/email-templates/${editingTpl.id}/restore/${versionId}`,
      )
      setTplSubject(res.data.subject)
      setTplBody(res.data.body)
      addToast('Template version restored.', 'success')
      void templatesQuery.refetch()
      void openTemplateEditor(res.data)
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to restore template version'), 'error')
    }
  }

  const handleAddAlias = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newAlias.trim() || !newCanonical.trim()) return
    try {
      const existing = (skillsQuery.data ?? []).find(
        (s) => s.canonical_name.toLowerCase() === newCanonical.trim().toLowerCase(),
      )
      const merged = Array.from(
        new Set([...(existing?.aliases ?? []), ...newAlias.split(',').map((a) => a.trim()).filter(Boolean)]),
      )
      await api.post('/skills/normalizations', {
        canonical_name: newCanonical.trim(),
        aliases: merged,
      })
      setNewAlias('')
      setNewCanonical('')
      setAliasPreview(null)
      await invalidateAfterMutation(qc, 'settings.update')
      void skillsQuery.refetch()
      void unmappedQuery.refetch()
      addToast('Skill alias saved; search, filters, and evidence will use the canonical name.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not add skill alias'), 'error')
    }
  }

  const handlePreviewAlias = async (aliasVal: string) => {
    if (!aliasVal.trim()) return
    try {
      const res = await api.get('/skills/normalizations/preview', { params: { alias: aliasVal.trim() } })
      setAliasPreview(res.data)
    } catch {
      setAliasPreview(null)
    }
  }

  const handleCsvImport = async () => {
    if (!csvText.trim()) return
    try {
      const res = await api.post<{ imported: number; skipped: number }>(
        '/skills/normalizations/import-csv',
        { csv_text: csvText },
      )
      setCsvText('')
      await invalidateAfterMutation(qc, 'settings.update')
      void skillsQuery.refetch()
      void unmappedQuery.refetch()
      addToast(`Imported ${res.data.imported} alias(es) (${res.data.skipped} skipped).`, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'CSV import failed'), 'error')
    }
  }

  const handleDeleteAlias = async (id: string) => {
    try {
      await api.delete(`/skills/normalizations/${id}`)
      await invalidateAfterMutation(qc, 'settings.update')
      void skillsQuery.refetch()
      addToast('Alias removed.', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not delete alias'), 'error')
    }
  }

  const runLiveHealth = async () => {
    setCheckingHealth(true)
    try {
      const res = await api.get<IntegrationStatus[]>('/settings/integrations/health')
      setHealthItems(res.data)
      addToast('Live integration health check complete.', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Health check failed'), 'error')
    } finally {
      setCheckingHealth(false)
    }
  }

  const sendTestEmail = async () => {
    setSendingTestEmail(true)
    try {
      const res = await api.post<{ sent: boolean; recipient: string; error: string | null }>(
        '/settings/integrations/test-email',
      )
      if (res.data.sent) {
        addToast(`Test email dispatched to ${res.data.recipient}`, 'success')
      } else {
        addToast(`Test email failed: ${res.data.error || 'unknown error'}`, 'error')
      }
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not send test email'), 'error')
    } finally {
      setSendingTestEmail(false)
    }
  }

  const runSectionRemap = async (dryRun: boolean) => {
    setRemapping(true)
    try {
      const res = await api.post('/candidates/admin/remap-sections', null, {
        params: { dry_run: dryRun, limit: 200 },
      })
      setRemapPreview(res.data)
      if (!dryRun) {
        setConfirmRemap(false)
        await invalidateAfterMutation(qc, 'privacy.remap')
      }
      addToast(
        dryRun
          ? `Preview: ${res.data.would_update} of ${res.data.scanned} legacy profile(s) can be enriched`
          : `Re-mapped ${res.data.updated} legacy profile(s) (${res.data.skipped_hand_edited} hand-edited skipped)`,
        dryRun ? 'info' : 'success',
      )
    } catch (err) {
      addToast(getErrorMessage(err, 'Legacy section re-mapping failed'), 'error')
    } finally {
      setRemapping(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Configuration"
        title="Settings Hub"
        description={
          isAdmin
            ? 'Configure hiring checks, pipeline automations, templates, skill aliases, retention policies, and integrations. Every change shows its exact reflection scope and is audited.'
            : 'Read-only view of active workspace rules and thresholds (contact an admin to change settings).'
        }
        actions={
          <div className="flex items-center gap-2">
            {dirtyKeys.length > 0 && (
              <Badge variant="warning">{dirtyKeys.length} unsaved change(s)</Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void registryQuery.refetch()}
              loading={registryQuery.isFetching}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left navigation rail */}
        <nav aria-label="Settings sections" className="lg:col-span-3">
          <div className="rounded-2xl border border-border bg-surface p-2 shadow-card space-y-1">
            {SECTIONS.map((s) => {
              const Icon = s.icon
              const active = section === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition',
                    active
                      ? 'bg-accent text-accent-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-surface-raised hover:text-foreground',
                  )}
                >
                  <Icon size={16} className="shrink-0" />
                  <span className="truncate">{s.label}</span>
                </button>
              )
            })}
          </div>
        </nav>

        {/* Main section content */}
        <div className="space-y-5 lg:col-span-9">
          {/* Typed Settings Cards for current section */}
          {itemsBySection.length > 0 && (
            <div className="space-y-4">
              {itemsBySection.map((item) => {
                const isDirty = item.key in drafts
                const val = keyValue(item)
                const eff = EFFECT_BADGE[item.effect] || EFFECT_BADGE.live
                const preview = previews[item.key]

                return (
                  <Card key={item.key} className={cn(isDirty && 'border-brand-400')}>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-foreground">{item.label}</h3>
                            <Badge variant={eff.variant}>{eff.label}</Badge>
                            {item.is_overridden && <Badge variant="outline">Customized</Badge>}
                          </div>
                          <p className="text-xs text-muted-foreground">{item.description}</p>
                        </div>
                        {item.updated_at && (
                          <span className="text-[11px] text-muted-foreground">
                            Last changed by {item.updated_by_name || 'Admin'} on{' '}
                            {new Date(item.updated_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {item.value_type === 'bool' ? (
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                            <input
                              type="checkbox"
                              disabled={!isAdmin}
                              checked={Boolean(val)}
                              onChange={(e) => setDraft(item.key, e.target.checked)}
                              className="h-4 w-4 rounded border-input accent-brand-600"
                            />
                            <span>{val ? 'Enabled' : 'Disabled'}</span>
                          </label>
                        ) : item.value_type === 'int' || item.value_type === 'float' ? (
                          <Input
                            type="number"
                            disabled={!isAdmin}
                            step={item.value_type === 'float' ? '0.1' : '1'}
                            min={item.min_value ?? undefined}
                            max={item.max_value ?? undefined}
                            value={String(val ?? '')}
                            onChange={(e) =>
                              setDraft(
                                item.key,
                                item.value_type === 'float'
                                  ? parseFloat(e.target.value)
                                  : parseInt(e.target.value, 10),
                              )
                            }
                            className="w-36"
                          />
                        ) : item.value_type === 'string_list' ? (
                          <Input
                            disabled={!isAdmin}
                            value={Array.isArray(val) ? val.join(', ') : String(val ?? '')}
                            onChange={(e) =>
                              setDraft(
                                item.key,
                                e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              )
                            }
                            placeholder="Comma-separated values"
                            className="max-w-xl"
                          />
                        ) : item.value_type === 'json' ? (
                          <Textarea
                            disabled={!isAdmin}
                            rows={4}
                            value={
                              typeof val === 'string' ? val : JSON.stringify(val ?? {}, null, 2)
                            }
                            onChange={(e) => {
                              try {
                                setDraft(item.key, JSON.parse(e.target.value))
                              } catch {
                                setDraft(item.key, e.target.value)
                              }
                            }}
                            className="font-mono text-xs"
                          />
                        ) : (
                          <Textarea
                            disabled={!isAdmin}
                            rows={3}
                            value={String(val ?? '')}
                            onChange={(e) => setDraft(item.key, e.target.value)}
                          />
                        )}
                      </div>

                      <p className="text-[11px] text-muted-foreground">
                        <strong>Effect:</strong> {item.effect_note} (Default:{' '}
                        <code className="font-mono">
                          {typeof item.default_value === 'object'
                            ? JSON.stringify(item.default_value).slice(0, 60)
                            : String(item.default_value)}
                        </code>
                        )
                      </p>

                      {preview && (
                        <div className="rounded-xl border border-brand-200/80 bg-brand-50/40 px-3 py-2 text-xs text-foreground dark:border-brand-400/30 dark:bg-brand-500/10">
                          <strong>Impact Preview:</strong> {preview.summary}
                        </div>
                      )}

                      {isAdmin && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            disabled={!isDirty}
                            loading={savingKey === item.key}
                            onClick={() => void handleSaveSetting(item)}
                          >
                            <Save size={13} />
                            Save
                          </Button>
                          {isDirty && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => clearDraft(item.key)}
                            >
                              Cancel
                            </Button>
                          )}
                          {(item.category === 'hiring_checks' || item.key === 'retention_days') && (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={previewingKey === item.key}
                              onClick={() => void handlePreview(item)}
                            >
                              Preview Impact
                            </Button>
                          )}
                          {item.is_overridden && (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={savingKey === item.key}
                              onClick={() => void handleResetSetting(item)}
                            >
                              <RotateCcw size={13} />
                              Reset to default
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}

          {/* Pipeline & Emails: Email Template Editor + Version History */}
          {section === 'pipeline_emails' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Email Templates &amp; Version History</CardTitle>
                <p className="text-xs text-muted-foreground">
                  New sends use the latest version; previously sent emails keep their rendered snapshot.
                  Placeholders: <code className="font-mono">{'{{candidate_name}} {{job_title}} {{stage}}'}</code>
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {(templatesQuery.data ?? []).map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised/50 p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{tpl.key}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        Subject: {tpl.subject}
                        {tpl.stage_trigger ? ` · Trigger: ${tpl.stage_trigger}` : ''}
                      </p>
                    </div>
                    {isAdmin && (
                      <Button size="sm" variant="outline" onClick={() => void openTemplateEditor(tpl)}>
                        Edit &amp; History
                      </Button>
                    )}
                  </div>
                ))}

                {editingTpl && (
                  <div className="mt-4 space-y-3 rounded-2xl border border-brand-300 bg-surface p-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-foreground">
                        Editing: {editingTpl.key}
                      </h4>
                      <Button size="sm" variant="ghost" onClick={() => setEditingTpl(null)}>
                        Close
                      </Button>
                    </div>
                    <Input
                      value={tplSubject}
                      onChange={(e) => setTplSubject(e.target.value)}
                      placeholder="Email subject"
                    />
                    <Textarea
                      rows={5}
                      value={tplBody}
                      onChange={(e) => setTplBody(e.target.value)}
                      placeholder="Email body"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void saveTemplate()}>
                        <Save size={13} />
                        Save New Version
                      </Button>
                    </div>

                    {tplVersions.length > 0 && (
                      <div className="border-t border-border pt-3 space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Version History ({tplVersions.length})
                        </p>
                        {tplVersions.slice(0, 6).map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-xs"
                          >
                            <span className="truncate">
                              <strong>v{v.version}</strong> — {v.subject} (
                              {new Date(v.created_at).toLocaleString()})
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void restoreTemplateVersion(v.id)}
                            >
                              Restore
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Scorecards Section */}
          {section === 'scorecards' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Interview Scorecard Templates</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Effect: <strong>Future interviews only</strong> — submitted scorecards keep their immutable competency snapshot.
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {(scorecardsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No scorecard templates configured yet.</p>
                ) : (
                  (scorecardsQuery.data ?? []).map((sc) => (
                    <div
                      key={sc.id}
                      className="rounded-xl border border-border bg-surface-raised/50 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-foreground">{sc.name}</p>
                        <Badge variant="brand">{sc.competencies.length} competencies</Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sc.competencies.map((c) => (
                          <Badge key={c.name} variant="secondary">
                            {c.name} (wt {c.weight})
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* Skills & Aliases Section */}
          {section === 'skills' && (
            <div className="space-y-5">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Skill Normalization Aliases</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Map variant labels (e.g. <code>k8s</code> → <code>Kubernetes</code>) used across search, filters, skill evidence, and NL search.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  {isAdmin && (
                    <form onSubmit={handleAddAlias} className="flex flex-wrap items-end gap-2">
                      <Input
                        value={newAlias}
                        onChange={(e) => setNewAlias(e.target.value)}
                        placeholder="Alias (e.g. reactjs)"
                        className="w-48"
                      />
                      <Input
                        value={newCanonical}
                        onChange={(e) => setNewCanonical(e.target.value)}
                        placeholder="Canonical name (e.g. React)"
                        className="w-48"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handlePreviewAlias(newAlias)}
                      >
                        Preview Impact
                      </Button>
                      <Button type="submit" size="sm">
                        Add / Merge
                      </Button>
                    </form>
                  )}

                  {aliasPreview && (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-2 text-xs">
                      Alias <strong>{aliasPreview.alias}</strong> currently matches{' '}
                      <strong>{aliasPreview.candidates_affected}</strong> candidate(s) and{' '}
                      <strong>{aliasPreview.jobs_affected}</strong> job(s).
                    </div>
                  )}

                  <div className="max-h-64 overflow-y-auto rounded-xl border border-border">
                    <table className="min-w-full divide-y divide-border text-xs">
                      <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2">Alias</th>
                          <th className="px-4 py-2">Canonical Name</th>
                          {isAdmin && <th className="px-4 py-2 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-surface">
                        {(skillsQuery.data ?? []).map((row) => (
                          <tr key={row.id}>
                            <td className="px-4 py-2 font-mono">{row.aliases.join(', ')}</td>
                            <td className="px-4 py-2 font-semibold">{row.canonical_name}</td>
                            {isAdmin && (
                              <td className="px-4 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAlias(row.id)}
                                  aria-label={`Delete normalization ${row.canonical_name}`}
                                  className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {isAdmin && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <p className="text-xs font-semibold text-foreground">Bulk CSV Import (alias,canonical_name)</p>
                      <Textarea
                        rows={3}
                        value={csvText}
                        onChange={(e) => setCsvText(e.target.value)}
                        placeholder={'alias,canonical_name\npy3,Python\npostgres,PostgreSQL'}
                        className="font-mono text-xs"
                      />
                      <Button size="sm" variant="outline" onClick={() => void handleCsvImport()}>
                        Import CSV Aliases
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Unmapped Skills Queue</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Most frequent candidate &amp; job skills not yet present in the normalization table.
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {(unmappedQuery.data ?? []).slice(0, 20).map((u) => (
                      <button
                        key={u.skill}
                        type="button"
                        onClick={() => {
                          setNewAlias(u.skill)
                          void handlePreviewAlias(u.skill)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1 text-xs font-medium text-foreground hover:border-brand-300"
                      >
                        <span>{u.skill}</span>
                        <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground tabular-metric">
                          {u.total_count}
                        </span>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Privacy section: Legacy CV Section Remap (moved here per B5) */}
          {section === 'privacy' && isAdmin && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={17} className="text-sky-600 dark:text-sky-400" />
                  <CardTitle className="text-base">Re-map Legacy CV Sections</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-5 text-muted-foreground">
                  Deterministically backfills <code>employment_type</code>, education start/end
                  years, and <code>projects</code> on older profiles from stored resume files while
                  skipping hand-edited sections.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    loading={remapping}
                    onClick={() => void runSectionRemap(true)}
                  >
                    <Clock size={14} />
                    Dry Run Preview
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={remapping}
                    onClick={() => setConfirmRemap(true)}
                  >
                    <Sparkles size={14} />
                    Apply Re-map
                  </Button>
                </div>
                {remapPreview && (
                  <div className="rounded-xl border border-border bg-surface-raised p-3 text-xs tabular-metric">
                    <strong>{remapPreview.dry_run ? 'Dry Run Preview' : 'Re-map Applied'}:</strong>{' '}
                    Scanned {remapPreview.scanned} · Eligible {remapPreview.would_update} · Updated{' '}
                    {remapPreview.updated} · Skipped (hand-edited){' '}
                    {remapPreview.skipped_hand_edited}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Integrations Section */}
          {section === 'integrations' && (
            <div className="space-y-5">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Integrations &amp; Live Health</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        Secrets stay env-only and are never stored in the database or displayed here.
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          loading={sendingTestEmail}
                          onClick={() => void sendTestEmail()}
                        >
                          <Mail size={14} />
                          Send Test Email
                        </Button>
                        <Button
                          size="sm"
                          loading={checkingHealth}
                          onClick={() => void runLiveHealth()}
                        >
                          <Activity size={14} />
                          Run Health Check
                        </Button>
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(healthItems ?? registryQuery.data?.integrations ?? []).map((integ) => (
                    <div
                      key={integ.key}
                      className="rounded-xl border border-border bg-surface-raised/60 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">{integ.label}</span>
                        <StatusBadge
                          status={integ.status === 'healthy' ? 'completed' : integ.status === 'degraded' ? 'rejected' : 'pending'}
                          label={integ.configured ? integ.status : 'Not configured'}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">{integ.summary}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Recent Inbound Email CV Logs (Last 50)</CardTitle>
                </CardHeader>
                <CardContent>
                  {(inboundLogsQuery.data ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No inbound CV webhooks received yet.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="min-w-full divide-y divide-border text-xs">
                        <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2">Domain</th>
                            <th className="px-3 py-2">Subject</th>
                            <th className="px-3 py-2 text-right">Attachments</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2">Received</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border bg-surface">
                          {(inboundLogsQuery.data ?? []).map((log) => (
                            <tr key={log.id}>
                              <td className="px-3 py-2 font-mono">{log.from_domain}</td>
                              <td className="max-w-xs truncate px-3 py-2">{log.subject || '—'}</td>
                              <td className="px-3 py-2 text-right tabular-metric">
                                {log.attachment_count}
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant={log.status === 'processed' ? 'success' : 'secondary'}>
                                  {log.status}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                {new Date(log.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemap}
        title="Apply section re-mapping to legacy candidates?"
        description="Updates education dates, work employment_type, and empty projects from stored resume files. Hand-edited sections are automatically skipped."
        confirmLabel="Apply Re-map"
        loading={remapping}
        onConfirm={() => void runSectionRemap(false)}
        onCancel={() => setConfirmRemap(false)}
      />
    </div>
  )
}
