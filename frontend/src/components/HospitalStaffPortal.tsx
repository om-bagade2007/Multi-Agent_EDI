import { useState } from 'react';
import { buildApiUrl } from '../config.js';
import {
  Hospital,
  Bed,
  CheckCircle2,
  XCircle,
  Save,
  LogOut,
  Clock,
  Ambulance,
  Lock,
} from 'lucide-react';

export const HospitalStaffPortal: React.FC = () => {
  // Staff Auth State
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [hospital, setHospital] = useState<any | null>(null);

  // Login Form State
  const [email, setEmail] = useState('staff.central@hospital.aegis.gov');
  const [password, setPassword] = useState('emergency123');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  // Bed Editing State
  const [availableBeds, setAvailableBeds] = useState<number>(120);
  const [icuAvailableBeds, setIcuAvailableBeds] = useState<number>(18);
  const [emergencyAvailableBeds, setEmergencyAvailableBeds] = useState<number>(22);
  const [availableAmbulances, setAvailableAmbulances] = useState<number>(6);
  const [totalBeds, setTotalBeds] = useState<number>(450);
  const [updateSuccess, setUpdateSuccess] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);

    try {
      const res = await fetch(buildApiUrl('/api/auth/hospital-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      setUser(data.user);
      setToken(data.token);
      setHospital(data.hospital);

      if (data.hospital) {
        setAvailableBeds(data.hospital.availableBeds);
        setIcuAvailableBeds(data.hospital.icuAvailableBeds);
        setEmergencyAvailableBeds(data.hospital.emergencyAvailableBeds);
        setAvailableAmbulances(data.hospital.availableAmbulances);
        setTotalBeds(data.hospital.totalBeds);
      }
    } catch (err: any) {
      setLoginError(err.message || 'Login failed');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleUpdateBeds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospital) return;

    setUpdateLoading(true);
    setUpdateSuccess(false);

    try {
      const res = await fetch(buildApiUrl(`/api/hospitals/${hospital.id}/beds`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          availableBeds: Number(availableBeds),
          icuAvailableBeds: Number(icuAvailableBeds),
          emergencyAvailableBeds: Number(emergencyAvailableBeds),
          availableAmbulances: Number(availableAmbulances),
          totalBeds: Number(totalBeds),
          updatedByUserId: user?.id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update beds');
      }

      setHospital(data.hospital);
      setUpdateSuccess(true);
      setTimeout(() => setUpdateSuccess(false), 4000);
    } catch (err: any) {
      alert(err.message || 'Error updating hospital capacity');
    } finally {
      setUpdateLoading(false);
    }
  };

  const handleLogout = () => {
    setUser(null);
    setToken(null);
    setHospital(null);
  };

  const occupancy = hospital
    ? Math.round(((totalBeds - availableBeds) / totalBeds) * 100)
    : 0;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl">
      {!user ? (
        /* Login Screen */
        <div className="max-w-md mx-auto py-8">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-blue-600/20 text-blue-400 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-blue-500/30">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-white">Hospital Staff Access Portal</h2>
            <p className="text-xs text-slate-400">
              Authenticate to manage live bed inventory and triage telemetry
            </p>
          </div>

          {loginError && (
            <div className="p-3 mb-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Staff Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-blue-600/20 flex items-center justify-center space-x-2"
              >
                {loginLoading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span>AUTHORIZE HOSPITAL ACCESS</span>
                )}
              </button>
            </div>

            <div className="text-[11px] text-slate-500 text-center pt-2">
              Pre-seeded Demo: <code className="text-slate-400">staff.central@hospital.aegis.gov</code> / <code className="text-slate-400">emergency123</code>
            </div>
          </form>
        </div>
      ) : (
        /* Authenticated Hospital Dashboard */
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <div>
              <span className="text-[10px] font-mono uppercase bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded">
                SECURE SESSION &bull; {user.role}
              </span>
              <h2 className="text-xl font-bold text-white mt-1">{hospital?.name}</h2>
              <p className="text-xs text-slate-400">
                Staff: <span className="text-slate-200 font-semibold">{user.fullName}</span> ({user.email})
              </p>
            </div>

            <button
              onClick={handleLogout}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          {updateSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Hospital bed inventory updated and synchronized to 5-Agent network!</span>
            </div>
          )}

          <form onSubmit={handleUpdateBeds} className="space-y-6">
            {/* Live Occupancy Gauge */}
            <div className="bg-slate-800/40 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-400">Calculated Occupancy Load</span>
                <p className="text-2xl font-black text-white mt-0.5">
                  {occupancy}% <span className="text-xs font-normal text-slate-400">({totalBeds - availableBeds} beds occupied)</span>
                </p>
              </div>
              <div className="w-36 bg-slate-900 rounded-full h-3 overflow-hidden border border-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    occupancy > 85 ? 'bg-red-500' : occupancy > 65 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${occupancy}%` }}
                />
              </div>
            </div>

            {/* Counters Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {/* General Available Beds */}
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700">
                <span className="text-xs text-slate-400 font-semibold uppercase flex items-center gap-1.5">
                  <Bed className="w-4 h-4 text-emerald-400" />
                  Available Beds
                </span>
                <div className="flex items-center space-x-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setAvailableBeds(Math.max(0, availableBeds - 1))}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={availableBeds}
                    onChange={(e) => setAvailableBeds(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-center bg-slate-900 font-mono text-lg font-bold text-emerald-400 py-1 rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setAvailableBeds(availableBeds + 1)}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">Total Capacity: {totalBeds}</span>
              </div>

              {/* ICU Beds */}
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700">
                <span className="text-xs text-slate-400 font-semibold uppercase flex items-center gap-1.5">
                  <Hospital className="w-4 h-4 text-blue-400" />
                  ICU Available
                </span>
                <div className="flex items-center space-x-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setIcuAvailableBeds(Math.max(0, icuAvailableBeds - 1))}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={icuAvailableBeds}
                    onChange={(e) => setIcuAvailableBeds(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-center bg-slate-900 font-mono text-lg font-bold text-blue-400 py-1 rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setIcuAvailableBeds(icuAvailableBeds + 1)}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">Total ICU: {hospital?.icuTotalBeds}</span>
              </div>

              {/* Emergency Beds */}
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700">
                <span className="text-xs text-slate-400 font-semibold uppercase flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400" />
                  Emergency Beds
                </span>
                <div className="flex items-center space-x-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setEmergencyAvailableBeds(Math.max(0, emergencyAvailableBeds - 1))}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={emergencyAvailableBeds}
                    onChange={(e) => setEmergencyAvailableBeds(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-center bg-slate-900 font-mono text-lg font-bold text-amber-400 py-1 rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setEmergencyAvailableBeds(emergencyAvailableBeds + 1)}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">Total ER: {hospital?.emergencyTotalBeds}</span>
              </div>

              {/* Available Ambulances */}
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700">
                <span className="text-xs text-slate-400 font-semibold uppercase flex items-center gap-1.5">
                  <Ambulance className="w-4 h-4 text-indigo-400" />
                  Ambulances
                </span>
                <div className="flex items-center space-x-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setAvailableAmbulances(Math.max(0, availableAmbulances - 1))}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={availableAmbulances}
                    onChange={(e) => setAvailableAmbulances(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-center bg-slate-900 font-mono text-lg font-bold text-indigo-400 py-1 rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setAvailableAmbulances(availableAmbulances + 1)}
                    className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">Fleet: {hospital?.totalAmbulances}</span>
              </div>
            </div>

            {/* Save Button */}
            <button
              type="submit"
              disabled={updateLoading}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-blue-600/30 flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{updateLoading ? 'TRANSMITTING TELEMETRY...' : 'BROADCAST LIVE BED INVENTORY'}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

