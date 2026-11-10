import React, { useState } from 'react';
import {
  Users,
  UserPlus,
  KeyRound,
  LogOut,
  ShieldCheck,
  ShieldAlert,
  CheckCircle,
  XCircle,
} from 'lucide-react';

interface UserManagementTabProps {
  users: any[];
  onCreateUser: (data: any) => void;
  onUpdateUser: (id: string, data: any) => void;
  onResetPassword: (id: string, newPass: string) => void;
  onForceLogout: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
}

export function UserManagementTab({
  users,
  onCreateUser,
  onResetPassword,
  onForceLogout,
  onToggleActive,
}: UserManagementTabProps) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Create form state
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formPhone, setFormPhone] = useState('+91-9876543210');
  const [formRole, setFormRole] = useState('RESPONDER');
  const [formOrgId, setFormOrgId] = useState('');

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
      default:
        return 'bg-slate-800 text-slate-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Add Action */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
            <Users className="w-4 h-4 text-indigo-400" />
            <span>Role-Based Access Control (RBAC) User Directory ({users.length})</span>
          </h3>
          <p className="text-xs text-slate-400">
            Manage dispatch operators, hospital liaisons, emergency responders, and system administrators.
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

      {/* Users Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Full Name &amp; Contact</th>
              <th className="py-3 px-4">System Role</th>
              <th className="py-3 px-4">Organization</th>
              <th className="py-3 px-4">2FA Status</th>
              <th className="py-3 px-4">Account Status</th>
              <th className="py-3 px-4">Last Active</th>
              <th className="py-3 px-4 text-right">Administrative Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                <td className="py-3.5 px-4">
                  <p className="font-bold text-white">{u.fullName}</p>
                  <p className="text-[11px] text-slate-400">{u.email}</p>
                </td>
                <td className="py-3.5 px-4">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getRoleBadge(u.role)}`}>
                    {u.role.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                  {u.organizationId || 'Municipal Headquarters'}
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
                  {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleTimeString() : 'Never logged in'}
                </td>
                <td className="py-3.5 px-4 text-right space-x-2">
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

                  <button
                    onClick={() => onForceLogout(u.id)}
                    className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 transition-colors"
                    title="Force Terminate Session"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => onToggleActive(u.id, !u.isActive)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                      u.isActive
                        ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20'
                    }`}
                  >
                    {u.isActive ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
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
                  placeholder="Officer Jane Doe"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Work Email</label>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="jdoe@aegis.gov"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Temporary Password</label>
                <input
                  type="password"
                  required
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  placeholder="••••••••••••"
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
                    <option value="ADMIN">ADMIN</option>
                    <option value="HOSPITAL_STAFF">HOSPITAL_STAFF</option>
                    <option value="POLICE_OPERATOR">POLICE_OPERATOR</option>
                    <option value="FIRE_OPERATOR">FIRE_OPERATOR</option>
                    <option value="DISASTER_COORDINATOR">DISASTER_COORDINATOR</option>
                    <option value="RESPONDER">RESPONDER</option>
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

