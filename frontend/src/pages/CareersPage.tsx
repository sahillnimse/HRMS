import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Briefcase, CheckCircle2, MapPin, Send, Sparkles, Upload } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Badge } from '@/components/ui/Badge'

interface PublicJob {
  id: string
  title: string
  department: string
  location: string
  description: string
  required_skills: string[]
  nice_to_have_skills: string[]
  min_years: number | null
  max_years: number | null
  posted_at: string | null
}

interface PublicCareersPayload {
  consent_text: string
  consent_notice_version: number
  jobs: PublicJob[]
}

export default function CareersPage() {
  const [selectedJob, setSelectedJob] = useState<PublicJob | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [referrerName, setReferrerName] = useState('')
  const [website, setWebsite] = useState('') // Honeypot
  const [consent, setConsent] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null)

  const careersQuery = useQuery({
    queryKey: ['public-careers', 'jobs'],
    queryFn: async () => (await api.get<PublicCareersPayload>('/public/careers/jobs')).data,
    retry: false,
  })

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedJob || !file) return
    setError(null)
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('full_name', fullName.trim())
      fd.append('email', email.trim())
      fd.append('phone', phone.trim())
      fd.append('referrer_name', referrerName.trim())
      fd.append('consent_accepted', String(consent))
      fd.append('website', website)
      fd.append('file', file)
      const res = await api.post<{ message: string }>(
        `/public/careers/jobs/${selectedJob.id}/apply`,
        fd,
      )
      setSubmittedMsg(res.data.message)
      setFullName('')
      setEmail('')
      setPhone('')
      setReferrerName('')
      setConsent(false)
      setFile(null)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not submit application'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-teal-800 text-white shadow-glow">
              <Sparkles size={18} />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold">Careers</h1>
              <p className="text-xs text-muted-foreground">Open positions &amp; direct application</p>
            </div>
          </div>
          <a href="/login" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">
            Internal Recruiter Sign In →
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {careersQuery.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
        ) : careersQuery.error ? (
          <Card>
            <CardContent className="p-10 text-center">
              <Briefcase size={28} className="mx-auto mb-3 text-muted-foreground" />
              <h2 className="text-base font-semibold">Careers portal unavailable</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Public job listings are currently disabled by the workspace administrator.
              </p>
            </CardContent>
          </Card>
        ) : careersQuery.data?.jobs.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center">
              <Briefcase size={28} className="mx-auto mb-3 text-muted-foreground" />
              <h2 className="text-base font-semibold">No public openings right now</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Check back soon for new opportunities.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              {careersQuery.data?.jobs.map((job) => (
                <Card
                  key={job.id}
                  className={selectedJob?.id === job.id ? 'border-brand-500 ring-1 ring-brand-500/30' : ''}
                >
                  <CardContent className="space-y-3 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-foreground">{job.title}</h2>
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                          {job.department && <span>{job.department}</span>}
                          {job.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={11} /> {job.location}
                            </span>
                          )}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={selectedJob?.id === job.id ? 'default' : 'outline'}
                        onClick={() => {
                          setSelectedJob(job)
                          setSubmittedMsg(null)
                          setError(null)
                        }}
                      >
                        Apply
                      </Button>
                    </div>
                    {job.description && (
                      <p className="line-clamp-3 text-xs leading-5 text-muted-foreground">
                        {job.description}
                      </p>
                    )}
                    {job.required_skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {job.required_skills.slice(0, 6).map((s) => (
                          <Badge key={s} variant="secondary">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="lg:col-span-5">
              <Card className="sticky top-6">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">
                    {selectedJob ? `Apply for ${selectedJob.title}` : 'Select a role to apply'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {submittedMsg ? (
                    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                      <div className="flex items-center gap-2 font-semibold">
                        <CheckCircle2 size={16} /> Application submitted
                      </div>
                      <p>{submittedMsg}</p>
                    </div>
                  ) : !selectedJob ? (
                    <p className="text-xs text-muted-foreground">
                      Choose any open role on the left to submit your resume directly.
                    </p>
                  ) : (
                    <form onSubmit={(e) => void handleApply(e)} className="space-y-3">
                      {error && (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                          {error}
                        </div>
                      )}
                      <div>
                        <Label htmlFor="careers-name">Full Name *</Label>
                        <Input
                          id="careers-name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor="careers-email">Email *</Label>
                        <Input
                          id="careers-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor="careers-phone">Phone</Label>
                        <Input
                          id="careers-phone"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label htmlFor="careers-ref">Referred by (optional)</Label>
                        <Input
                          id="careers-ref"
                          value={referrerName}
                          onChange={(e) => setReferrerName(e.target.value)}
                          placeholder="Employee name if referred"
                        />
                      </div>
                      {/* Honeypot field hidden from human users */}
                      <input
                        type="text"
                        name="website"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        tabIndex={-1}
                        autoComplete="off"
                        className="hidden"
                        aria-hidden="true"
                      />
                      <div>
                        <Label htmlFor="careers-cv">Resume (PDF or DOCX) *</Label>
                        <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface-raised px-3 py-2.5 text-xs text-muted-foreground hover:border-brand-400">
                          <Upload size={14} />
                          <span className="truncate">{file ? file.name : 'Choose PDF or DOCX file…'}</span>
                          <input
                            id="careers-cv"
                            type="file"
                            accept=".pdf,.docx"
                            className="hidden"
                            onChange={(e) => setFile(e.target.files?.[0] || null)}
                            required
                          />
                        </label>
                      </div>
                      <label className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised/60 p-3 text-[11px] leading-4 text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={consent}
                          onChange={(e) => setConsent(e.target.checked)}
                          required
                          className="mt-0.5"
                        />
                        <span>
                          {careersQuery.data?.consent_text ||
                            'I consent to my resume and contact information being processed for recruitment purposes.'}
                        </span>
                      </label>
                      <Button type="submit" className="w-full" loading={submitting} disabled={!file || !consent}>
                        <Send size={14} /> Submit Application
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
