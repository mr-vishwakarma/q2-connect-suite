import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Users,
  Search,
  Shield,
  KeyRound,
  Lock,
  Unlock,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Building2,
  RefreshCw,
  MoreVertical,
  Mail,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { superAdminService } from '@/services/api/superAdmin.service';
import { SaasUserListItem } from '@/types';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';

type SaasUserRow = SaasUserListItem & { status?: string };

import { useDebounce } from '@/hooks/useDebounce';

export default function UserManagement() {
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState<SaasUserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') || '');
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);
  const debouncedSearch = useDebounce(searchTerm, 300);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, limit: 20 });
  const [selectedUser, setSelectedUser] = useState<SaasUserListItem | null>(null);
  const [newRole, setNewRole] = useState('');
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [isConfirmActionLoading, setIsConfirmActionLoading] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    actionLabel: string;
    isDestructive?: boolean;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    description: '',
    actionLabel: '',
    isDestructive: false,
    onConfirm: async () => {},
  });

  const fetchUsers = useCallback(async (page = 1, signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      const params: Parameters<typeof superAdminService.getUsers>[0] = { page, limit: 20 };
      if (roleFilter !== 'ALL') params.role = roleFilter;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'LOCKED') {
          params.isLocked = true;
        } else {
          params.status = statusFilter;
        }
      }
      if (debouncedSearch) params.search = debouncedSearch;

      const res = await superAdminService.getUsers(params, { signal });
      if (res.success && res.data) {
        setUsers(res.data.users || []);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        }
      }
    } catch (error: unknown) {
      const isCanceled =
        typeof error === 'object' &&
        error !== null &&
        ((error as { name?: string }).name === 'CanceledError' ||
          (error as { code?: string }).code === 'ERR_CANCELED');
      if (isCanceled) return;
      console.error('Failed to load users:', error);
      toast.error('Failed to load user directory');
    } finally {
      setIsLoading(false);
    }
  }, [roleFilter, statusFilter, debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    fetchUsers(currentPage, controller.signal);
    return () => {
      controller.abort();
    };
  }, [currentPage, fetchUsers]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
  };

  const handleToggleStatus = (user: SaasUserListItem) => {
    const isSuspending = user.isActive;
    setConfirmDialog({
      isOpen: true,
      title: isSuspending ? `Suspend User "${user.name}"?` : `Activate User "${user.name}"?`,
      description: isSuspending
        ? `Suspending this account will immediately revoke all login sessions and prevent "${user.name}" (${user.email}) from accessing the system.`
        : `Activating this account will allow "${user.name}" (${user.email}) to log in again.`,
      actionLabel: isSuspending ? 'Yes, Suspend Account' : 'Yes, Activate Account',
      isDestructive: isSuspending,
      onConfirm: async () => {
        try {
          setIsConfirmActionLoading(true);
          const res = await superAdminService.updateUserStatus(user._id, !user.isActive, 'Super Admin manual action');
          if (res.success) {
            toast.success(`User ${isSuspending ? 'suspended' : 'activated'} successfully`);
            fetchUsers(currentPage);
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          }
        } catch (error: unknown) {
          toast.error(getErrorMessage(error, 'Failed to update user status'));
        } finally {
          setIsConfirmActionLoading(false);
        }
      },
    });
  };

  const handleUnlock = async (user: SaasUserListItem) => {
    try {
      const res = await superAdminService.unlockUserAccount(user._id);
      if (res.success) {
        toast.success(`Account unlocked for "${user.name}"`);
        fetchUsers(currentPage);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to unlock account'));
    }
  };

  const handleRevokeSessions = (user: SaasUserListItem) => {
    setConfirmDialog({
      isOpen: true,
      title: `Revoke All Sessions for "${user.name}"?`,
      description: `This will forcefully invalidate all active JWT refresh tokens and browser sessions for "${user.name}" (${user.email}). They will need to log in again.`,
      actionLabel: 'Revoke Sessions',
      isDestructive: true,
      onConfirm: async () => {
        try {
          setIsConfirmActionLoading(true);
          const res = await superAdminService.revokeUserSessions(user._id);
          if (res.success) {
            toast.success(`Active sessions revoked for "${user.name}"`);
            fetchUsers(currentPage);
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          }
        } catch (error: unknown) {
          toast.error(getErrorMessage(error, 'Failed to revoke sessions'));
        } finally {
          setIsConfirmActionLoading(false);
        }
      },
    });
  };

  const handleOpenRoleModal = (user: SaasUserListItem) => {
    setSelectedUser(user);
    setNewRole(user.role);
    setIsRoleModalOpen(true);
  };

  const handleResendUserInvite = async (user: SaasUserRow) => {
    try {
      setResendingUserId(user._id);
      const res = await superAdminService.resendInvitation(user._id);
      if (res.data?.alreadyActive) {
        toast.info(res.data.message || 'Account has already been activated.');
      } else if (res.success) {
        toast.success(`Fresh invitation sent to ${user.email}`);
      } else {
        toast.error(res.message || 'Failed to resend invitation');
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Error resending invitation'));
    } finally {
      setResendingUserId(null);
    }
  };

  const handleSaveRole = async () => {
    if (!selectedUser || !newRole) return;
    try {
      const res = await superAdminService.updateUserRole(selectedUser._id, newRole);
      if (res.success) {
        toast.success(`Role updated to ${newRole} for "${selectedUser.name}"`);
        setIsRoleModalOpen(false);
        fetchUsers(currentPage);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update role'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Global User Directory</h1>
          <p className="text-sm text-muted-foreground">Manage user accounts, RBAC roles, security lockouts, and sessions across all tenants.</p>
        </div>
        <Button onClick={() => fetchUsers(currentPage)} variant="outline" size="sm" className="w-full sm:w-auto min-h-[42px] sm:min-h-0">
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search by name, email, or username..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="pl-9 bg-card"
          />
        </form>

        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full sm:w-auto h-10 px-3 rounded-md bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="ALL">All Roles</option>
            <option value="SUPER_ADMIN">Super Admin</option>
            <option value="admin">Hostel Admin</option>
            <option value="ORGANIZATION_OWNER">Organization Owner</option>
            <option value="warden">Warden</option>
            <option value="student">Student</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full sm:w-auto h-10 px-3 rounded-md bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INVITED">Invited</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="DEACTIVATED">Deactivated</option>
            <option value="LOCKED">Security Locked</option>
          </select>
        </div>
      </div>

      {/* Users Table & Mobile Cards */}
      <Card className="bg-card border-border overflow-hidden">
        {/* Mobile & Tablet Card View */}
        <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-4 md:p-4 divide-border/60">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-muted-foreground">
              <div className="inline-flex items-center gap-2 text-sm">
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                Loading global users...
              </div>
            </div>
          ) : users.length === 0 ? (
            <div className="px-4 py-10 text-center text-muted-foreground text-sm">
              <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2 opacity-60" />
              No users found matching your filters.
            </div>
          ) : (
            users.map((user) => (
              <div key={user._id} className="p-4 md:rounded-xl md:border md:border-border/60 md:bg-secondary/10 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground break-words">{user.name}</div>
                    <div className="text-xs text-muted-foreground break-all">{user.email}</div>
                    {user.username && (
                      <div className="text-xs font-mono text-muted-foreground">@{user.username}</div>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={`shrink-0 ${
                      user.role === 'SUPER_ADMIN'
                        ? 'border-red-500/40 text-red-400 bg-red-500/10'
                        : user.role === 'admin' || user.role === 'ORGANIZATION_OWNER'
                        ? 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                        : user.role === 'warden'
                        ? 'border-blue-500/40 text-blue-400 bg-blue-500/10'
                        : 'border-zinc-500/40 text-zinc-400 bg-zinc-500/10'
                    }`}
                  >
                    {user.role}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-foreground">
                    <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span className="font-medium break-words">
                      {user.organization?.name || 'Platform Level'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={
                        user.status === 'ACTIVE' || (!user.status && user.isActive)
                          ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
                          : user.status === 'INVITED'
                          ? 'border-blue-500/30 text-blue-400 bg-blue-500/10'
                          : user.status === 'SUSPENDED'
                          ? 'border-amber-500/30 text-amber-400 bg-amber-500/10'
                          : 'border-red-500/30 text-red-400 bg-red-500/10'
                      }
                    >
                      {user.status || (user.isActive ? 'ACTIVE' : 'DEACTIVATED')}
                    </Badge>
                    {user.isLocked && (
                      <Badge variant="outline" className="border-amber-500/40 text-amber-400 bg-amber-500/10">
                        <Lock className="w-3 h-3 mr-1" /> Locked
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Created: {new Date(user.createdAt).toLocaleDateString()}</span>
                  {user.lastLogin && <span>Last: {new Date(user.lastLogin).toLocaleDateString()}</span>}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {user.isLocked && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-[40px] border-amber-500/40 text-amber-400 hover:bg-amber-500/10 col-span-2"
                      onClick={() => handleUnlock(user)}
                    >
                      <Unlock className="w-3.5 h-3.5 mr-1" /> Unlock Account
                    </Button>
                  )}
                  {user.status === 'INVITED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={resendingUserId === user._id}
                      className="min-h-[40px] border-purple-500/40 text-purple-300 hover:bg-purple-500/10 col-span-2"
                      onClick={() => handleResendUserInvite(user)}
                    >
                      <Mail className="w-3.5 h-3.5 mr-1" /> {resendingUserId === user._id ? 'Sending...' : 'Resend Invitation'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-[40px]"
                    onClick={() => handleOpenRoleModal(user)}
                  >
                    Role
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-[40px]"
                    onClick={() => handleRevokeSessions(user)}
                  >
                    Revoke
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className={`min-h-[40px] col-span-2 ${user.isActive ? 'text-red-400 hover:bg-red-500/10' : 'text-emerald-400 hover:bg-emerald-500/10'}`}
                    onClick={() => handleToggleStatus(user)}
                  >
                    {user.isActive ? 'Suspend Account' : 'Activate Account'}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/40 border-b border-border text-xs uppercase text-muted-foreground font-semibold">
              <tr>
                <th className="px-5 py-3.5">User Details</th>
                <th className="px-5 py-3.5">Assigned Role</th>
                <th className="px-5 py-3.5">Tenant Organization</th>
                <th className="px-5 py-3.5">Account Status</th>
                <th className="px-5 py-3.5">Created & Last Active</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                      Loading global users...
                    </div>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2 opacity-60" />
                    No users found matching your filters.
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user._id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground">{user.name}</div>
                      <div className="text-xs text-muted-foreground">{user.email}</div>
                      {user.username && (
                        <div className="text-xs font-mono text-muted-foreground">@{user.username}</div>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        variant="outline"
                        className={
                          user.role === 'SUPER_ADMIN'
                            ? 'border-red-500/40 text-red-400 bg-red-500/10'
                            : user.role === 'admin' || user.role === 'ORGANIZATION_OWNER'
                            ? 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                            : user.role === 'warden'
                            ? 'border-blue-500/40 text-blue-400 bg-blue-500/10'
                            : 'border-zinc-500/40 text-zinc-400 bg-zinc-500/10'
                        }
                      >
                        {user.role}
                      </Badge>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1.5 text-foreground">
                        <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="text-xs font-medium">
                          {user.organization?.name || 'Platform Level'}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col gap-1">
                        <Badge
                          variant="outline"
                          className={
                            user.status === 'ACTIVE' || (!user.status && user.isActive)
                              ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10 w-fit'
                              : user.status === 'INVITED'
                              ? 'border-blue-500/30 text-blue-400 bg-blue-500/10 w-fit'
                              : user.status === 'SUSPENDED'
                              ? 'border-amber-500/30 text-amber-400 bg-amber-500/10 w-fit'
                              : 'border-red-500/30 text-red-400 bg-red-500/10 w-fit'
                          }
                        >
                          {user.status || (user.isActive ? 'ACTIVE' : 'DEACTIVATED')}
                        </Badge>
                        {user.isLocked && (
                          <Badge variant="outline" className="border-amber-500/40 text-amber-400 bg-amber-500/10 w-fit">
                            <Lock className="w-3 h-3 mr-1" /> Locked
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs text-muted-foreground">
                      <div>Created: {new Date(user.createdAt).toLocaleDateString()}</div>
                      {user.lastLogin && <div>Last: {new Date(user.lastLogin).toLocaleDateString()}</div>}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {user.isLocked && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
                            onClick={() => handleUnlock(user)}
                            title="Unlock locked account"
                          >
                            <Unlock className="w-3.5 h-3.5 mr-1" /> Unlock
                          </Button>
                        )}
                        {user.status === 'INVITED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={resendingUserId === user._id}
                            className="h-8 border-purple-500/40 text-purple-300 hover:bg-purple-500/10"
                            onClick={() => handleResendUserInvite(user)}
                            title="Resend activation invitation email"
                          >
                            <Mail className="w-3.5 h-3.5 mr-1" /> {resendingUserId === user._id ? 'Sending...' : 'Resend Invite'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          onClick={() => handleOpenRoleModal(user)}
                          title="Change Role"
                        >
                          Role
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          onClick={() => handleRevokeSessions(user)}
                          title="Force logout all sessions"
                        >
                          Revoke
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className={`h-8 ${user.isActive ? 'text-red-400 hover:bg-red-500/10' : 'text-emerald-400 hover:bg-emerald-500/10'}`}
                          onClick={() => handleToggleStatus(user)}
                        >
                          {user.isActive ? 'Suspend' : 'Activate'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {pagination.totalPages > 1 && (
          <div className="px-4 sm:px-5 py-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground text-center sm:text-left">
              Showing Page {currentPage} of {pagination.totalPages} ({pagination.total} users)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-h-[38px] sm:min-h-0"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[38px] sm:min-h-0"
                disabled={currentPage >= pagination.totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(pagination.totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Role Change Modal */}
      {isRoleModalOpen && selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl p-4 sm:p-6 max-w-md w-full space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-lg text-foreground">Change User Role</h3>
              <button
                onClick={() => setIsRoleModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                &times;
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Update authoritative RBAC role for <strong className="text-foreground">{selectedUser.name}</strong> ({selectedUser.email}).
            </p>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Target Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="student">student (Resident)</option>
                <option value="warden">warden (Hostel Staff)</option>
                <option value="admin">admin (Hostel Manager)</option>
                <option value="ORGANIZATION_OWNER">ORGANIZATION_OWNER (Tenant Owner)</option>
                <option value="SUPER_ADMIN">SUPER_ADMIN (Platform Control Plane)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setIsRoleModalOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSaveRole} className="bg-primary text-primary-foreground">
                Save Role
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Destructive User Operations */}
      <AlertDialog
        open={confirmDialog.isOpen}
        onOpenChange={(open) => !open && setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDialog.title}</AlertDialogTitle>
            <AlertDialogDescription className="pt-1 text-sm text-muted-foreground">
              {confirmDialog.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConfirmActionLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDialog.onConfirm}
              disabled={isConfirmActionLoading}
              className={
                confirmDialog.isDestructive
                  ? 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'
                  : 'bg-primary hover:bg-primary/90 text-primary-foreground'
              }
            >
              {isConfirmActionLoading ? 'Processing...' : confirmDialog.actionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
