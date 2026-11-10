import { useState, FormEvent } from 'react';
import {
  Megaphone,
  Send,
  CheckCircle,
} from 'lucide-react';

interface BroadcastTabProps {
  broadcasts: any[];
  onSendBroadcast: (data: {
    title: string;
    message: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    targetArea?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
  }) => void;
}

export function BroadcastTab({ broadcasts, onSendBroadcast }: BroadcastTabProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState<'CRITICAL' | 'WARNING' | 'INFO'>('CRITICAL');
  const [targetScope, setTargetScope] = useState<'ALL' | 'GEO_FENCE'>('ALL');
  const [latitude, setLatitude] = useState('18.5204');
  const [longitude, setLongitude] = useState('73.8567');
  const [radiusMeters, setRadiusMeters] = useState('2000');
  const [sentSuccess, setSentSuccess] = useState(false);

  const presets = [
    {
      title: 'FLASH FLOOD & RIVER OVERFLOW ALERT',
      message: 'Mula-Mutha river levels have crossed danger mark. Evacuate low-lying riverside areas immediately. Proceed to designated municipal shelters.',
      severity: 'CRITICAL' as const,
    },
    {
      title: 'HAZMAT CHEMICAL EVACUATION ADVISORY',
      message: 'Toxic gas vapor detected in Industrial Sector 4. Seal all windows and doors. Evacuate within 1500m radius toward upwind shelter.',
      severity: 'CRITICAL' as const,
    },
    {
      title: 'MAJOR HIGH-RISE FIRE PERIMETER',
      message: 'Commercial complex fire on MG Road. Emergency apparatus active. Keep clear of access roads for fire pumpers and ambulances.',
      severity: 'WARNING' as const,
    },
    {
      title: 'TRAFFIC GRIDLOCK & ROUTE DIVERSION',
      message: 'Multi-vehicle collision on Western Express Highway. Emergency corridors reserved for responders. Use alternate arterial routes.',
      severity: 'INFO' as const,
    },
  ];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSendBroadcast({
      title,
      message,
      severity,
      targetArea: targetScope === 'ALL' ? 'ALL_METROPOLIS' : `RADIUS_${radiusMeters}M`,
      latitude: targetScope === 'GEO_FENCE' ? parseFloat(latitude) : undefined,
      longitude: targetScope === 'GEO_FENCE' ? parseFloat(longitude) : undefined,
      radiusMeters: targetScope === 'GEO_FENCE' ? parseInt(radiusMeters) : undefined,
    });
    setSentSuccess(true);
    setTimeout(() => setSentSuccess(false), 5000);
    setTitle('');
    setMessage('');
  };

  const applyPreset = (preset: (typeof presets)[0]) => {
    setTitle(preset.title);
    setMessage(preset.message);
    setSeverity(preset.severity);
  };

  return (
    <div className="space-y-6">
      {/* Broadcast Composer */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Megaphone className="w-4 h-4 text-red-500 animate-pulse" />
              <span>Public Emergency Broadcast Transmitter</span>
            </h3>
            <p className="text-xs text-slate-400">
              Dispatches emergency push alerts and WebSocket announcements to all citizen mobile devices and connected displays.
            </p>
          </div>
        </div>

        {sentSuccess && (
          <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-semibold flex items-center space-x-2">
            <CheckCircle className="w-4 h-4" />
            <span>Emergency broadcast alert transmitted across city mesh grid!</span>
          </div>
        )}

        {/* Quick Presets */}
        <div className="mb-6">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
            Standard Emergency Protocols
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            {presets.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => applyPreset(p)}
                className="text-left p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 hover:bg-slate-800/60 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                      p.severity === 'CRITICAL'
                        ? 'bg-red-500/20 text-red-400'
                        : p.severity === 'WARNING'
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-blue-500/20 text-blue-400'
                    }`}
                  >
                    {p.severity}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-200 mt-1 line-clamp-1">{p.title}</p>
                <p className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">{p.message}</p>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Alert Threat Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold"
              >
                <option value="CRITICAL">CRITICAL (Red Alert - Immediate Danger)</option>
                <option value="WARNING">WARNING (Amber Alert - Be Prepared)</option>
                <option value="INFO">ADVISORY (Blue Alert - Informational / Traffic)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Broadcast Scope</label>
              <select
                value={targetScope}
                onChange={(e) => setTargetScope(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="ALL">City-Wide Mesh Broadcast (All Citizens)</option>
                <option value="GEO_FENCE">Geo-Fenced Radius Targeting</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Headline / Alert Banner</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="EVACUATION ORDER: SECTOR 4"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold"
              />
            </div>
          </div>

          {targetScope === 'GEO_FENCE' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-900/60 rounded-xl border border-slate-800">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Center Latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Center Longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Broadcast Radius (Meters)</label>
                <input
                  type="number"
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Alert Directives &amp; Public Guidance</label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="State clear, concise instructions for citizens in affected zones..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-xs leading-relaxed"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className={`flex items-center space-x-2 px-5 py-2.5 rounded-xl font-bold text-white text-xs shadow-lg transition-all ${
                severity === 'CRITICAL'
                  ? 'bg-red-600 hover:bg-red-500 shadow-red-600/30'
                  : severity === 'WARNING'
                  ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                  : 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/30'
              }`}
            >
              <Send className="w-4 h-4" />
              <span>Transmitting Priority Alert</span>
            </button>
          </div>
        </form>
      </div>

      {/* Broadcast History Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
          Emergency Transmission Log ({broadcasts.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Broadcast Time</th>
              <th className="py-3 px-4">Severity</th>
              <th className="py-3 px-4">Alert Title</th>
              <th className="py-3 px-4">Directive Message</th>
              <th className="py-3 px-4">Target Coverage</th>
              <th className="py-3 px-4">Recipients</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {broadcasts.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No public alerts transmitted during this operational shift.
                </td>
              </tr>
            ) : (
              broadcasts.map((bc) => (
                <tr key={bc.id} className="hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-mono text-slate-400 text-[11px]">
                    {new Date(bc.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        bc.severity === 'CRITICAL'
                          ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                          : bc.severity === 'WARNING'
                          ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                          : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      }`}
                    >
                      {bc.severity}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-bold text-white max-w-[200px] truncate">{bc.title}</td>
                  <td className="py-3.5 px-4 text-slate-300 max-w-[300px] truncate">{bc.message}</td>
                  <td className="py-3.5 px-4 font-mono text-slate-400 text-[11px]">{bc.targetArea}</td>
                  <td className="py-3.5 px-4 font-semibold text-emerald-400">{bc.recipientCount} Devices</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
