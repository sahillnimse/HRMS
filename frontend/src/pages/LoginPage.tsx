import { useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Network,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  const resetToken = searchParams.get('reset_token') || ''
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>(resetToken ? 'reset' : 'login')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [needs2fa, setNeeds2fa] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (user) {
    return <Navigate to={from} replace />
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setSubmitting(true)
    try {
      await login(email.trim(), password, needs2fa ? totpCode : undefined)
      navigate(from, { replace: true })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed'
      if (msg === '2FA_REQUIRED') {
        setNeeds2fa(true)
        setNotice('Enter the 6-digit code from your authenticator app or a recovery code.')
      } else {
        setError(msg)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setSubmitting(true)
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', {
        email: email.trim(),
      })
      setNotice(res.data.message)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not request password reset'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.post<{ message: string }>('/auth/reset-password', {
        token: resetToken,
        new_password: newPassword,
      })
      setNotice(res.data.message)
      setNewPassword('')
      searchParams.delete('reset_token')
      setSearchParams(searchParams, { replace: true })
      setMode('login')
    } catch (err) {
      setError(getErrorMessage(err, 'Reset link is invalid or expired'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-12">
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brand-200/40 blur-3xl animate-float dark:bg-brand-500/15" />
      <div
        className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-coral-200/40 blur-3xl animate-float dark:bg-sky-500/15"
        style={{ animationDelay: '2s' }}
      />

      <div className="relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-3xl border border-border bg-surface shadow-card-hover lg:grid-cols-12 animate-scale-in">
        <div className="hidden flex-col justify-between mesh-hero border-r border-border p-10 lg:col-span-5 lg:flex">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-800 text-white shadow-glow">
              <Sparkles size={20} />
            </div>
            <div>
              <p className="font-display text-base font-bold text-foreground">HRMS AI</p>
              <p className="text-xs font-medium text-brand-700 dark:text-brand-300">
                Talent Intelligence
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-foreground">
              Hire faster with structured CVs, deterministic scoring &amp; blind review.
            </h2>
            <ul className="space-y-3 text-xs text-muted-foreground">
              {[
                {
                  icon: Network,
                  text: 'Interactive skill-to-role knowledge graphs for every candidate',
                },
                {
                  icon: CheckCircle2,
                  text: 'Hybrid semantic search & explainable 0–100 JD match breakdowns',
                },
                {
                  icon: ShieldCheck,
                  text: 'Role-based privacy controls, blind screening & audited exports',
                },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.text} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                      <Icon size={12} />
                    </span>
                    <span className="leading-5">{item.text}</span>
                  </li>
                )
              })}
            </ul>
          </div>

          <p className="text-[11px] font-medium text-muted-foreground">
            Protected by rotating HttpOnly refresh sessions &amp; RBAC
          </p>
        </div>

        <div className="p-8 sm:p-10 lg:col-span-7">
          <div className="mb-7 lg:mb-8">
            <div className="mb-4 flex items-center gap-2.5 lg:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-teal-800 text-white shadow-glow">
                <Sparkles size={18} />
              </div>
              <span className="font-display text-base font-bold text-foreground">HRMS AI</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              {mode === 'forgot'
                ? 'Reset your password'
                : mode === 'reset'
                  ? 'Set a new password'
                  : 'Welcome back'}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {mode === 'forgot'
                ? 'Enter your work email and we will send a single-use 30-minute reset link.'
                : mode === 'reset'
                  ? 'Choose a strong password (min 8 characters). All prior sessions will be signed out.'
                  : 'Sign in with your workspace credentials to continue.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-coral-200 bg-coral-50 px-3.5 py-3 text-xs font-medium text-coral-700 animate-fade-in dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-800 animate-fade-in dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'forgot' ? (
            <form onSubmit={handleForgot} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="forgot-email">Work Email</Label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="h-11 rounded-xl pl-10"
                  />
                </div>
              </div>
              <Button type="submit" size="lg" loading={submitting} className="h-11 w-full shadow-glow">
                <KeyRound size={15} />
                Send Reset Link
              </Button>
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError(null)
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300"
              >
                <ArrowLeft size={13} />
                Back to Sign In
              </button>
            </form>
          ) : mode === 'reset' ? (
            <form onSubmit={handleReset} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="reset-pwd">New Password (min 8 characters)</Label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="reset-pwd"
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 rounded-xl pl-10 pr-10"
                  />
                </div>
              </div>
              <Button type="submit" size="lg" loading={submitting} className="h-11 w-full shadow-glow">
                Update Password
              </Button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Work Email</Label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="h-11 rounded-xl pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="login-password">Password</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot')
                      setError(null)
                      setNotice(null)
                    }}
                    className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 rounded-xl pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition hover:bg-surface-raised hover:text-foreground"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {needs2fa && (
                <div className="space-y-1.5 animate-fade-in">
                  <Label htmlFor="login-2fa">Authenticator / Recovery Code</Label>
                  <Input
                    id="login-2fa"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456 or XXXX-XXXX"
                    autoFocus
                    required
                    className="h-11 rounded-xl font-mono tracking-widest"
                  />
                </div>
              )}

              <Button type="submit" size="lg" loading={submitting} className="h-11 w-full shadow-glow">
                {needs2fa ? 'Verify & Sign In' : 'Sign In to Workspace'}
                {!submitting && <ArrowRight size={16} />}
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Protected workspace · Contact an administrator for account access
          </p>
        </div>
      </div>
    </div>
  )
}
