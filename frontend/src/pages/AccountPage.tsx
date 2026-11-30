import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, KeyRound, Laptop, Palette, Save, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Badge } from '@/components/ui/Badge'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import type { ActiveSessionItem, User } from '@/types'

const NOTIF_OPTIONS = [
  { key: 'interview_scheduled', label: 'Interview scheduled / rescheduled' },
  { key: 'scorecard_submitted', label: 'Scorecard submitted' },
  { key: 'parse_job_finished', label: 'Bulk CV parse job finished / failed' },
  { key: 'offer_status_changed', label: 'Offer status updates' },
  { key: 'stuck_digest', label: 'Daily stuck-candidates digest' },
]

export default function AccountPage() {
  const { user, updateUserLocal } = useAuth()
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [fullName, setFullName] = useState(user?.full_name || '')
  const [savingProfile, setSavingProfile] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [changingPwd, setChangingPwd] = useState(false)

  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>(
    () => ({ ...(user?.preferences?.notifications || {}) }),
  )
  const [savingNotifs, setSavingNotifs] = useState(false)

  // Phase D7: TOTP 2FA state
  const [totpSetup, setTotpSetup] = useState<{
    secret: string
    otpauth_uri: string
    recovery_codes: string[]
  } | null>(null)
  const [totpVerifyCode, setTotpVerifyCode] = useState('')
  const [disable2faPwd, setDisable2faPwd] = useState('')
  const [busy2fa, setBusy2fa] = useState(false)

  const handleStart2fa = async () => {
    setBusy2fa(true)
    try {
      const res = await api.post<{ secret: string; otpauth_uri: string; recovery_codes: string[] }>(
        '/auth/2fa/setup',
      )
      setTotpSetup(res.data)
    } catch (err) {
      addToast(getErrorMessage(err, '2FA setup unavailable (ENABLE_TOTP_2FA may be disabled)'), 'error')
    } finally {
      setBusy2fa(false)
    }
  }

  const handleEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!totpVerifyCode.trim()) return
    setBusy2fa(true)
    try {
      await api.post('/auth/2fa/verify-enable', { code: totpVerifyCode.trim() })
      if (user) updateUserLocal({ ...user, totp_enabled: true })
      setTotpSetup(null)
      setTotpVerifyCode('')
      addToast('Two-factor authentication enabled.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Invalid 6-digit code'), 'error')
    } finally {
      setBusy2fa(false)
    }
  }

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!disable2faPwd) return
    setBusy2fa(true)
    try {
      await api.post('/auth/2fa/disable', { password: disable2faPwd })
      if (user) updateUserLocal({ ...user, totp_enabled: false })
      setDisable2faPwd('')
      addToast('Two-factor authentication disabled.', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not disable 2FA'), 'error')
    } finally {
      setBusy2fa(false)
    }
  }

  const sessionsQuery = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: async () => (await api.get<ActiveSessionItem[]>('/auth/me/sessions')).data,
  })

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fullName.trim()) return
    setSavingProfile(true)
    try {
      const res = await api.patch<User>('/auth/me', { full_name: fullName.trim() })
      updateUserLocal(res.data)
      await invalidateAfterMutation(qc, 'preferences.update')
      addToast('Display name updated.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to update profile'), 'error')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword.length < 8) {
      addToast('New password must be at least 8 characters.', 'error')
      return
    }
    setChangingPwd(true)
    try {
      const res = await api.post<{ message: string }>('/auth/me/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      void sessionsQuery.refetch()
      addToast(res.data.message, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to change password'), 'error')
    } finally {
      setChangingPwd(false)
    }
  }

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.delete(`/auth/me/sessions/${sessionId}`)
      void sessionsQuery.refetch()
      addToast('Session revoked.', 'info')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not revoke session'), 'error')
    }
  }

  const handleSaveNotifs = async () => {
    setSavingNotifs(true)
    try {
      const res = await api.patch<User>('/auth/me/preferences', { notifications: notifPrefs })
      updateUserLocal(res.data)
      addToast('Notification preferences saved.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not save notification preferences'), 'error')
    } finally {
      setSavingNotifs(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personal Settings"
        title="My Account"
        description="Manage your profile, password, active browser sessions, appearance theme/density, and notification preferences."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <UserIcon size={17} className="text-brand-600 dark:text-brand-400" />
              <CardTitle>Profile Details</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveName} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="acct-email">Email</Label>
                <Input id="acct-email" value={user?.email || ''} disabled />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acct-name">Display Name</Label>
                <Input
                  id="acct-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="flex items-center justify-between">
                <Badge variant="brand" className="capitalize">
                  Role: {user?.role}
                </Badge>
                <Button type="submit" size="sm" loading={savingProfile}>
                  <Save size={14} />
                  Save Name
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Appearance */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Palette size={17} className="text-brand-600 dark:text-brand-400" />
              <CardTitle>Appearance &amp; Density</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Changes apply instantly, sync across open tabs, and persist to your user profile.
            </p>
            <ThemeToggle showDensity />
            <div className="space-y-3 rounded-xl border border-border bg-surface-raised/60 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <ShieldCheck size={14} className="text-brand-600 dark:text-brand-400" />
                  Two-Factor Authentication (TOTP 2FA)
                </div>
                <Badge variant={user?.totp_enabled ? 'success' : 'secondary'}>
                  {user?.totp_enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              {user?.totp_enabled ? (
                <form onSubmit={(e) => void handleDisable2fa(e)} className="flex flex-wrap items-center gap-2">
                  <Input
                    type="password"
                    value={disable2faPwd}
                    onChange={(e) => setDisable2faPwd(e.target.value)}
                    placeholder="Current password to disable 2FA"
                    className="h-8 flex-1 text-xs"
                    required
                  />
                  <Button type="submit" size="sm" variant="outline" loading={busy2fa}>
                    Disable 2FA
                  </Button>
                </form>
              ) : totpSetup ? (
                <form onSubmit={(e) => void handleEnable2fa(e)} className="space-y-2.5">
                  <p className="text-muted-foreground">
                    Add this secret to Google Authenticator / 1Password, save your recovery codes, then verify with a 6-digit code:
                  </p>
                  <div className="rounded-lg border border-border bg-surface p-2 font-mono text-[11px] break-all">
                    <div><strong>Secret:</strong> {totpSetup.secret}</div>
                  </div>
                  <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                    {totpSetup.recovery_codes.map((c) => (
                      <span key={c} className="rounded border border-border bg-surface px-1.5 py-0.5 text-center">
                        {c}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={totpVerifyCode}
                      onChange={(e) => setTotpVerifyCode(e.target.value)}
                      placeholder="6-digit code"
                      className="h-8 flex-1 font-mono text-xs"
                      required
                    />
                    <Button type="submit" size="sm" loading={busy2fa}>
                      Verify &amp; Enable
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-muted-foreground">
                    Protect your account with an authenticator app and 8 single-use recovery codes.
                  </p>
                  <Button size="sm" variant="outline" loading={busy2fa} onClick={() => void handleStart2fa()}>
                    Set up 2FA
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <KeyRound size={17} className="text-amber-600 dark:text-amber-400" />
              <CardTitle>Change Password</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Changing your password immediately signs out all other active devices and browser sessions.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="curr-pwd">Current Password</Label>
                <Input
                  id="curr-pwd"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pwd">New Password (min 8 chars)</Label>
                <Input
                  id="new-pwd"
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="sm" loading={changingPwd}>
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Notification Preferences */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Bell size={17} className="text-brand-600 dark:text-brand-400" />
              <CardTitle>Notification Preferences</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {NOTIF_OPTIONS.map((opt) => {
              const checked = notifPrefs[opt.key] !== false
              return (
                <label
                  key={opt.key}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised/50 px-3 py-2.5 text-xs"
                >
                  <span className="font-medium text-foreground">{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setNotifPrefs((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-input accent-brand-600"
                  />
                </label>
              )
            })}
            <Button size="sm" loading={savingNotifs} onClick={() => void handleSaveNotifs()}>
              <Save size={14} />
              Save Preferences
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Active Sessions */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Laptop size={17} className="text-sky-600 dark:text-sky-400" />
            <CardTitle>Active Sessions ({(sessionsQuery.data ?? []).length})</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {(sessionsQuery.data ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No active refresh sessions recorded.</p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border">
              {(sessionsQuery.data ?? []).map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {s.ip_address || 'Unknown IP'}
                      </span>
                      {s.is_current && <Badge variant="success">Current device</Badge>}
                    </div>
                    <p className="max-w-xl truncate text-muted-foreground">
                      {s.user_agent || 'Browser session'} · Started{' '}
                      {new Date(s.created_at).toLocaleString()}
                    </p>
                  </div>
                  {!s.is_current && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="text-red-600 dark:text-red-400"
                    >
                      <Trash2 size={13} />
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
