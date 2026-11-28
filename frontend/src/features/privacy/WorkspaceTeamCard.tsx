import { useState } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { api, getErrorMessage } from '@/lib/api'
import { invalidateAfterMutation } from '@/lib/queryClient'
import { useAddToast } from '@/components/ui/Toast'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import type { User, UserRole } from '@/types'

interface WorkspaceTeamCardProps {
  users: User[]
  loading: boolean
  onRefresh: () => void
}

export function WorkspaceTeamCard({ users, loading, onRefresh }: WorkspaceTeamCardProps) {
  const qc = useQueryClient()
  const addToast = useAddToast()
  const [showAddUser, setShowAddUser] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<UserRole>('recruiter')
  const [creatingUser, setCreatingUser] = useState(false)

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 8) {
      addToast('Enter name, valid email, and a password (min 8 chars).', 'error')
      return
    }
    setCreatingUser(true)
    try {
      await api.post<User>('/auth/users', {
        full_name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        is_active: true,
      })
      await invalidateAfterMutation(qc, 'user.change')
      addToast(`Created ${newRole} account for ${newName.trim()}`, 'success')
      setNewName('')
      setNewEmail('')
      setNewPassword('')
      setNewRole('recruiter')
      setShowAddUser(false)
      onRefresh()
    } catch (err) {
      addToast(getErrorMessage(err, 'Failed to create user'), 'error')
    } finally {
      setCreatingUser(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users size={17} className="text-brand-600 dark:text-brand-400" />
            <CardTitle>Workspace Team ({users.length})</CardTitle>
          </div>
          <Button size="sm" variant="soft" onClick={() => setShowAddUser((v) => !v)}>
            <UserPlus size={14} />
            {showAddUser ? 'Close Form' : 'Add Team Member'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {showAddUser && (
          <form
            onSubmit={handleCreateUser}
            className="grid grid-cols-1 gap-3 rounded-xl border border-brand-200/80 bg-brand-50/40 p-4 sm:grid-cols-2 lg:grid-cols-5 sm:items-end animate-fade-in"
          >
            <div className="space-y-1">
              <Label htmlFor="new-user-name" className="text-xs">Full Name *</Label>
              <Input
                id="new-user-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Priya Mehta"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-email" className="text-xs">Email *</Label>
              <Input
                id="new-user-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="priya@company.com"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-pass" className="text-xs">Temporary Password *</Label>
              <Input
                id="new-user-pass"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-role" className="text-xs">Role</Label>
              <Select
                id="new-user-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
              >
                <option value="recruiter">Recruiter</option>
                <option value="viewer">Viewer (read-only)</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
            <Button type="submit" size="sm" loading={creatingUser}>
              Create User
            </Button>
          </form>
        )}

        {loading && users.length === 0 ? (
          <div className="skeleton h-24 rounded-xl" />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-surface-raised text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-semibold text-foreground">{u.full_name}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          u.role === 'admin'
                            ? 'brand'
                            : u.role === 'recruiter'
                              ? 'secondary'
                              : 'outline'
                        }
                        className="capitalize"
                      >
                        {u.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={u.is_active ? 'success' : 'warning'}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
