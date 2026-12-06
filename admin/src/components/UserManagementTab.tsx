import React, { useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  KeyRound,
  LogOut,
  ShieldCheck,
  ShieldAlert,
  CheckCircle,
  XCircle,
  UserCheck,
  UserX,
  Edit3,
  Trash2,
  Search,
  Clock,
  Phone,
  Crown,
  Lock,
} from 'lucide-react';

interface UserManagementTabProps {
  users: any[];
  currentUserRole?: string;
  currentUserId?: string;
  onCreateUser: (data: any) => void;
  onUpdateUser: (id: string, data: any) => void;
  onVerifyUser: (id: string, status: 'VERIFIED' | 'REJECTED' | 'PENDING', notes?: string) => void;
  onResetPassword: (id: string, newPass: string) => void;
  onForceLogout: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
  onDeleteUser: (id: string) => void;
}

type UserFilter = 'ALL' | 'ADMINS' | 'PENDING' | 'VERIFIED_CITIZENS' | 'STAFF' | 'DISABLED';

export function UserManagementTab({
  users,
  currentUserRole,
  currentUserId,
  onCreateUser,
  onUpdateUser,
  onVerifyUser,
  onResetPassword,
  onForceLogout,
  onToggleActive,
  onDeleteUser,
}: UserManagementTabProps) {
  const isMasterAdmin = currentUserRole === 'MASTER_ADMIN';
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<UserFilter>('ALL');

  // Create form state
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formPhone, setFormPhone] = useState('+91-9876543210');
  const [formRole, setFormRole] = useState('CITIZEN');
  const [formOrgId, setFormOrgId] = useState('');

  // Edit form state
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState('CITIZEN');
  const [editOrgId, setEditOrgId] = useState('');
  const [editOriginalRole, setEditOriginalRole] = useState('CITIZEN');
  const [editIsActive, setEditIsActive] = useState(true);

  const pendingCount = useMemo(
    () =>
      users.filter(
        (u) => (u.verificationStatus || (u.isVerified ? 'VERIFIED' : 'PENDING')) === 'PENDING',
      ).length,
    [users],
  );

  const adminCount = useMemo(
    () => users.filter((u) => u.role === 'ADMIN' || u.role === 'MASTER_ADMIN').length,
    [users],
  );

  const masterAdminCount = useMemo(
    () => users.filter((u) => u.role === 'MASTER_ADMIN').length,
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const verificationStatus =
        u.verificationStatus || (u.isVerified ? 'VERIFIED' : 'PENDING');
      if (activeFilter === 'ADMINS' && u.role !== 'ADMIN' && u.role !== 'MASTER_ADMIN') return false;
      if (activeFilter === 'PENDING' && verificationStatus !== 'PENDING') return false;
      if (
        activeFilter === 'VERIFIED_CITIZENS' &&
        !(u.role === 'CITIZEN' && verificationStatus === 'VERIFIED')
      ) {
        return false;
      }
      if (activeFilter === 'STAFF' && u.role === 'CITIZEN') return false;
      if (activeFilter === 'DISABLED' && u.isActive) return false;

      if (!q) return true;
      return (
        String(u.fullName || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q) ||
        String(u.role || '').toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, activeFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateUser({
      email: formEmail,
      password: formPassword,
      fullName: formFullName,
      phone: formPhone,
      role: formRole,
      organizationId: formOrgId || undefined,
    });
    setShowCreateModal(false);
    setFormEmail('');
    setFormPassword('');
    setFormFullName('');
  };

  const openEditModal = (u: any) => {
    setSelectedUserId(u.id);
    setEditFullName(u.fullName || '');
    setEditPhone(u.phone || '');
    setEditRole(u.role || 'CITIZEN');
    setEditOriginalRole(u.role || 'CITIZEN');
    setEditOrgId(u.organizationId || '');
    setEditIsActive(Boolean(u.isActive));
    setShowEditModal(true);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    onUpdateUser(selectedUserId, {
      fullName: editFullName.trim(),
      phone: editPhone.trim(),
      role: editRole,
      organizationId: editOrgId.trim() || undefined,
      isActive: editIsActive,
    });
    setShowEditModal(false);
    setSelectedUserId('');
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !newPassword) return;
    onResetPassword(selectedUserId, newPassword);
    setShowResetModal(false);
    setSelectedUserId('');
    setNewPassword('');
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'MASTER_ADMIN':
        return 'bg-amber-500/20 text-amber-300 border border-amber-500/40';
      case 'ADMIN':
        return 'bg-purple-500/20 text-purple-400 border border-purple-500/40';
      case 'HOSPITAL_STAFF':
        return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
      case 'POLICE_OPERATOR':
        return 'bg-blue-500/20 text-blue-400 border border-blue-500/40';
      case 'FIRE_OPERATOR':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/40';
      case 'DISASTER_COORDINATOR':
        return 'bg-red-500/20 text-red-400 border border-red-500/40';
      case 'RESPONDER':
        return 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40';
      case 'CITIZEN':
        return 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40';
      default:
        return 'bg-slate-800 text-slate-300';
    }
  };

  const renderVerificationBadge = (u: any) => {
    const status = u.verificationStatus || (u.isVerified ? 'VERIFIED' : 'PENDING');
    if (status === 'VERIFIED') {
      return (
        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          <UserCheck className="w-3 h-3" />
          <span>Verified</span>
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/30">
          <UserX className="w-3 h-3" />
          <span>Rejected</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
        <Clock className="w-3 h-3" />
        <span>Pending Review</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header and Add Action */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Users className="w-4 h-4 text-indigo-400" />
              <span>User &amp; Citizen Verification Directory ({users.length})</span>
              {isMasterAdmin && (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  <Crown className="w-3 h-3" />
                  <span>Master Admin Authority ({masterAdminCount}/5)</span>
                </span>
              )}
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  {pendingCount} Pending Verification
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-400">
              {isMasterAdmin
                ? 'Master Admin can create & manage Administrators, verify mobile citizens, and control system access.'
                : 'Verify mobile citizens and manage responders/staff. Administrator accounts are managed by Master Admin.'}
            </p>
          </div>

          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all"
          >
            <UserPlus className="w-4 h-4" />
            <span>Provision New Account</span>
          </button>
        </div>

        {/* Filters + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ALL', `All (${users.length})`],
                ['ADMINS', `Admins (${adminCount})`],
                ['PENDING', `Pending Review (${pendingCount})`],
                ['VERIFIED_CITIZENS', 'Verified Citizens'],
                ['STAFF', 'Responders & Staff'],
                ['DISABLED', 'Disabled'],
              ] as [UserFilter, string][]
            ).map(([filterKey, label]) => (
              <button
                key={filterKey}
                type="button"
                onClick={() => setActiveFilter(filterKey)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  activeFilter === filterKey
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, phone..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Full Name &amp; Contact</th>
              <th className="py-3 px-4">System Role</th>
              <th className="py-3 px-4">Verification</th>
              <th className="py-3 px-4">2FA / Security</th>
              <th className="py-3 px-4">Account Status</th>
              <th className="py-3 px-4">Last Active</th>
              <th className="py-3 px-4 text-right">Administrative Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                  No matching user accounts found.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const verificationStatus =
                  u.verificationStatus || (u.isVerified ? 'VERIFIED' : 'PENDING');
                const isTargetAdmin = u.role === 'ADMIN' || u.role === 'MASTER_ADMIN';
                const canManageTarget = isMasterAdmin || !isTargetAdmin;
                const isSelf = currentUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-white flex items-center space-x-1.5">
                        {u.role === 'MASTER_ADMIN' && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        <span>{u.fullName}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">{u.email}</p>
                      {u.phone && (
                        <p className="text-[10px] text-slate-500 flex items-center space-x-1 mt-0.5">
                          <Phone className="w-2.5 h-2.5" />
                          <span>{u.phone}</span>
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getRoleBadge(u.role)}`}>
                        {u.role.replace(/_/g, ' ')}
                      </span>
                      {u.organizationId && (
                        <p className="text-[10px] text-slate-500 font-mono mt-1">{u.organizationId}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {renderVerificationBadge(u)}
                      {u.verifiedBy && verificationStatus === 'VERIFIED' && (
                        <p className="text-[10px] text-slate-500 mt-1">by {u.verifiedBy}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {u.is2FAEnabled ? (
                        <span className="flex items-center space-x-1 text-emerald-400 font-semibold text-[11px]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Enforced</span>
                        </span>
                      ) : (
                        <span className="flex items-center space-x-1 text-slate-500 text-[11px]">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Standard</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {u.isActive ? (
                        <span className="inline-flex items-center space-x-1 text-emerald-400 font-bold text-[11px]">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 text-red-400 font-bold text-[11px]">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Disabled</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never logged in'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {!canManageTarget ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
                          <Lock className="w-3 h-3 text-amber-400" />
                          <span>Master Admin Only</span>
                        </span>
                      ) : (
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {verificationStatus !== 'VERIFIED' && (
                          <button
                            onClick={() => onVerifyUser(u.id, 'VERIFIED')}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-[11px] font-semibold transition-colors"
                            title="Verify User Account"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Verify</span>
                          </button>
                        )}

                        {verificationStatus !== 'REJECTED' && !isTargetAdmin && (
                          <button
                            onClick={() => onVerifyUser(u.id, 'REJECTED')}
                            className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 transition-colors"
                            title="Mark Verification Rejected"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => openEditModal(u)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                          title="Edit User Profile"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => {
                            setSelectedUserId(u.id);
                            setShowResetModal(true);
                          }}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                          title="Reset Password"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>

                        {!isSelf && (
                          <button
                            onClick={() => onForceLogout(u.id)}
                            className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 transition-colors"
                            title="Force Terminate Session"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {!isSelf && (
                          <button
                            onClick={() => onToggleActive(u.id, !u.isActive)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                              u.isActive
                                ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20'
                                : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20'
                            }`}
                          >
                            {u.isActive ? 'Disable' : 'Enable'}
                          </button>
                        )}

                        {!isSelf && u.role !== 'MASTER_ADMIN' && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  `Permanently remove user "${u.fullName}" (${u.email}) from the database?`,
                                )
                              ) {
                                onDeleteUser(u.id);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-colors"
                            title="Delete User Account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <UserPlus className="w-4 h-4 text-indigo-400" />
              <span>Provision User Account</span>
            </h4>

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Full Name</label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="Priya Sharma"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Email</label>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="user@example.com"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Temporary Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  placeholder="Minimum 8 characters"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Role Assignment</label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="CITIZEN">CITIZEN</option>
                    <option value="RESPONDER">RESPONDER</option>
                    <option value="HOSPITAL_STAFF">HOSPITAL_STAFF</option>
                    <option value="POLICE_OPERATOR">POLICE_OPERATOR</option>
                    <option value="FIRE_OPERATOR">FIRE_OPERATOR</option>
                    <option value="DISASTER_COORDINATOR">DISASTER_COORDINATOR</option>
                    {isMasterAdmin && <option value="ADMIN">ADMIN (Admin Access)</option>}
                    {isMasterAdmin && (
                      <option value="MASTER_ADMIN" disabled={masterAdminCount >= 5}>
                        {masterAdminCount >= 5 ? 'MASTER_ADMIN (5/5 Max)' : `MASTER_ADMIN (${masterAdminCount}/5)`}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Phone</label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Organization / Station ID (Optional)</label>
                <input
                  type="text"
                  value={formOrgId}
                  onChange={(e) => setFormOrgId(e.target.value)}
                  placeholder="hosp-001 or pol-001"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  Provision Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Edit3 className="w-4 h-4 text-indigo-400" />
              <span>Edit User Profile</span>
            </h4>

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Full Name</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Role</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="CITIZEN">CITIZEN</option>
                    <option value="RESPONDER">RESPONDER</option>
                    <option value="HOSPITAL_STAFF">HOSPITAL_STAFF</option>
                    <option value="POLICE_OPERATOR">POLICE_OPERATOR</option>
                    <option value="FIRE_OPERATOR">FIRE_OPERATOR</option>
                    <option value="DISASTER_COORDINATOR">DISASTER_COORDINATOR</option>
                    {isMasterAdmin && <option value="ADMIN">ADMIN (Admin Access)</option>}
                    {isMasterAdmin && (
                      <option
                        value="MASTER_ADMIN"
                        disabled={masterAdminCount >= 5 && editOriginalRole !== 'MASTER_ADMIN'}
                      >
                        {masterAdminCount >= 5 && editOriginalRole !== 'MASTER_ADMIN'
                          ? 'MASTER_ADMIN (5/5 Max)'
                          : `MASTER_ADMIN (${masterAdminCount}/5)`}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Phone</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Organization ID (Optional)</label>
                <input
                  type="text"
                  value={editOrgId}
                  onChange={(e) => setEditOrgId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <label className="flex items-center space-x-2 text-slate-300 pt-1">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                />
                <span>Account active (can sign in)</span>
              </label>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {showResetModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <KeyRound className="w-4 h-4 text-purple-400" />
              <span>Reset User Password</span>
            </h4>

            <form onSubmit={handleResetSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">New Secure Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

