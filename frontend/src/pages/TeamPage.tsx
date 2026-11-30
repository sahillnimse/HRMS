import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, KeyRound, RefreshCw, UserPlus, Users } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'
import { useAuth } from '@/contexts/AuthContext'
import { useAddToast } from '@/components/ui/Toast'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import type { User, UserRole } from '@/types'

export default function TeamPage() {
  const { user: currentUser } = useAuth()
  const qc = useQueryClient()
  const addToast = useAddToast()

  const [showAdd, setShowAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<UserRole>('recruiter')
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [reassignWarning, setReassignWarning] = useState<{
    name: string
    count: number
  } | null>(null)

  const usersQuery = useQuery({
    queryKey: queryKeys.auth.users(),
    queryFn: async () => (await api.get<User[]>('/auth/users')).data,
  })

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    try {
      await api.post('/auth/users', {
        full_name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        is_active: true,
      })
      await invalidateAfterMutation(qc, 'user.change')
      setNewName('')
      setNewEmail('')
      setNewPassword('')
      setNewRole('recruiter')
      setShowAdd(false)
      addToast('Workspace team member created.', 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to create user'), 'error')
    } finally {
      setCreating(false)
    }
  }

  const handlePatchUser = async (
    target: User,
    patch: { role?: UserRole; is_active?: boolean },
  ) => {
    setBusyId(target.id)
    try {
      const res = await api.patch<{
        user: User
        tokens_revoked: boolean
        upcoming_interviews_count: number
      }>(`/auth/users/${target.id}`, patch)
      await invalidateAfterMutation(qc, 'user.change')
      const extra = res.data.tokens_revoked ? ' Active sessions revoked.' : ''
      addToast(`Updated ${target.full_name || target.email}.${extra}`, 'success')
      if (res.data.upcoming_interviews_count > 0) {
        setReassignWarning({
          name: target.full_name || target.email,
          count: res.data.upcoming_interviews_count,
        })
      }
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to update user'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleSendResetLink = async (target: User) => {
    setBusyId(target.id)
    try {
      const res = await api.post<{ message: string }>(`/auth/users/${target.id}/reset-link`)
      addToast(res.data.message, 'success')
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to send reset link'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const users = usersQuery.data ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Access Control"
        title="Workspace Team"
        description="Invite or manage users, change roles, deactivate accounts, and send password reset links. Role changes and deactivations immediately revoke active sessions."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={usersQuery.isFetching}
              onClick={() => void usersQuery.refetch()}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
              <UserPlus size={14} />
              {showAdd ? 'Close Form' : 'Add Member'}
            </Button>
          </div>
        }
      />

      {reassignWarning && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertTriangle size={15} />
            <strong>{reassignWarning.name}</strong> has {reassignWarning.count} upcoming scheduled
            interview(s). Please reassign them in the Interviews schedule.
          </span>
          <Button size="sm" variant="outline" onClick={() => setReassignWarning(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {showAdd && (
        <Card className="border-brand-300">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Add Team Member</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleCreate}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 sm:items-end"
            >
              <div className="space-y-1">
                <Label htmlFor="tm-name" className="text-xs">Full Name *</Label>
                <Input
                  id="tm-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tm-email" className="text-xs">Work Email *</Label>
                <Input
                  id="tm-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tm-pass" className="text-xs">Temp Password *</Label>
                <Input
                  id="tm-pass"
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tm-role" className="text-xs">Role</Label>
                <Select
                  id="tm-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                >
                  <option value="recruiter">Recruiter</option>
                  <option value="viewer">Viewer (read-only)</option>
                  <option value="admin">Admin</option>
                </Select>
              </div>
              <Button type="submit" size="sm" loading={creating}>
                Create Account
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Users size={17} className="text-brand-600 dark:text-brand-400" />
            <CardTitle>Members ({users.length})</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id
                  return (
                    <tr key={u.id}>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-foreground">
                          {u.full_name || 'Unnamed'}
                          {isSelf && (
                            <Badge variant="outline" className="ml-2 text-[10px]">
                              You
                            </Badge>
                          )}
                        </p>
                        <p className="text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          aria-label={`Role for ${u.email}`}
                          disabled={isSelf || busyId === u.id}
                          value={u.role}
                          onChange={(e) =>
                            void handlePatchUser(u, { role: e.target.value as UserRole })
                          }
                          className="h-8 w-32 text-xs capitalize"
                        >
                          <option value="admin">Admin</option>
                          <option value="recruiter">Recruiter</option>
                          <option value="viewer">Viewer</option>
                        </Select>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={u.is_active ? 'success' : 'warning'}>
                          {u.is_active ? 'Active' : 'Deactivated'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-metric">
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.is_active && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id}
                              onClick={() => void handleSendResetLink(u)}
                              className="h-7 px-2 text-[11px]"
                            >
                              <KeyRound size={12} />
                              Reset Link
                            </Button>
                          )}
                          {!isSelf && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id}
                              onClick={() => void handlePatchUser(u, { is_active: !u.is_active })}
                              className="h-7 px-2 text-[11px]"
                            >
                              {u.is_active ? 'Deactivate' : 'Reactivate'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
