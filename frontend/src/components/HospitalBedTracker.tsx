import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { buildApiUrl, WS_BASE_URL } from '../config.js';
import {
  Flame,
  Search,
  Navigation,
  Clock,
  HeartPulse,
  RefreshCw,
} from 'lucide-react';
import { calculateHaversineDistanceKm } from '@emergency/shared';

export const HospitalBedTracker: React.FC<{ userLat?: number; userLng?: number }> = ({
  userLat = 18.52043,
  userLng = 73.856743,
}) => {
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'TRAUMA_1' | 'BURN' | 'CATH' | 'ICU'>('ALL');
  const [lastUpdated, setLastUpdated] = useState<string>('Just now');

  const fetchHospitals = () => {
    setLoading(true);
    fetch(buildApiUrl('/api/hospitals'))
      .then((res) => res.json())
      .then((data) => {
        if (data.hospitals) {
          setHospitals(data.hospitals);
          setLastUpdated(new Date().toLocaleTimeString());
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to fetch hospitals:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchHospitals();

    // Listen for live BED_COUNT_UPDATED events via Socket.IO
    const socket = io(WS_BASE_URL || undefined, {
      transports: ['polling', 'websocket'],
      withCredentials: true,
    });

    socket.on('BED_COUNT_UPDATED', (envelope: any) => {
      const update = envelope.payload;
      setHospitals((prev) =>
        prev.map((h) =>
          h.id === update.hospitalId
            ? {
                ...h,
                availableBeds: update.availableBeds,
                totalBeds: update.totalBeds,
                icuAvailableBeds: update.icuAvailable,
                emergencyAvailableBeds: update.emergencyAvailable,
                lastBedUpdate: update.updatedAt,
              }
            : h
        )
      );
      setLastUpdated('Updated just now (Real-time sync)');
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const filteredHospitals = hospitals.filter((h) => {
    const matchesSearch =
      h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.code.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (activeFilter === 'TRAUMA_1') return h.traumaLevel === 1;
    if (activeFilter === 'BURN') return h.hasBurnUnit;
    if (activeFilter === 'CATH') return h.hasCathLab;
    if (activeFilter === 'ICU') return h.icuAvailableBeds > 0;

    return true;
  });

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-mono text-xs uppercase text-emerald-400 tracking-wider font-semibold">
              Hospital Agent Telemetry Sync
            </span>
          </div>
          <h2 className="text-xl font-bold text-white mt-1">Regional Emergency Facilities & Live ER Capacity</h2>
          <p className="text-xs text-slate-400">
            Real-time bed availability and tactical triage status across Pune (PMC + PCMC).
          </p>
        </div>

        <div className="flex items-center space-x-3 text-xs">
          <span className="text-slate-400 font-mono text-[11px]">{lastUpdated}</span>
          <button
            onClick={fetchHospitals}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search hospitals, trauma capabilities, or specialties..."
            className="w-full bg-slate-800/60 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:border-red-500 shadow-inner"
          />
        </div>

        <div className="flex items-center space-x-2 overflow-x-auto pb-1 text-xs">
          <button
            onClick={() => setActiveFilter('ALL')}
            className={`px-3 py-1.5 rounded-full font-semibold transition whitespace-nowrap ${
              activeFilter === 'ALL'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            All Facilities ({hospitals.length})
          </button>
          <button
            onClick={() => setActiveFilter('TRAUMA_1')}
            className={`px-3 py-1.5 rounded-full font-semibold transition whitespace-nowrap ${
              activeFilter === 'TRAUMA_1'
                ? 'bg-red-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Trauma Level 1
          </button>
          <button
            onClick={() => setActiveFilter('ICU')}
            className={`px-3 py-1.5 rounded-full font-semibold transition whitespace-nowrap ${
              activeFilter === 'ICU'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            ICU Available
          </button>
          <button
            onClick={() => setActiveFilter('CATH')}
            className={`px-3 py-1.5 rounded-full font-semibold transition whitespace-nowrap ${
              activeFilter === 'CATH'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Cath Lab (Cardiac)
          </button>
          <button
            onClick={() => setActiveFilter('BURN')}
            className={`px-3 py-1.5 rounded-full font-semibold transition whitespace-nowrap ${
              activeFilter === 'BURN'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Burn Unit
          </button>
        </div>
      </div>

      {/* Hospitals Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredHospitals.map((h) => {
          const distanceKm = calculateHaversineDistanceKm(
            userLat,
            userLng,
            h.location.latitude,
            h.location.longitude
          );
          const occupancy = Math.round(((h.totalBeds - h.availableBeds) / h.totalBeds) * 100);

          return (
            <div
              key={h.id}
              className="bg-slate-800/40 hover:bg-slate-800/80 border border-slate-800 rounded-xl p-5 transition space-y-4 shadow-lg group"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-[10px] text-blue-400 font-bold bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                      TRAUMA LEVEL {h.traumaLevel}
                    </span>
                    {h.hasBurnUnit && (
                      <span className="font-mono text-[10px] text-orange-400 font-bold bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20 flex items-center gap-1">
                        <Flame className="w-3 h-3" /> BURN UNIT
                      </span>
                    )}
                    {h.hasCathLab && (
                      <span className="font-mono text-[10px] text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 flex items-center gap-1">
                        <HeartPulse className="w-3 h-3" /> CATH LAB
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-white mt-1.5 group-hover:text-blue-400 transition">
                    {h.name}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-1">{h.address}</p>
                </div>

                <div className="text-right flex flex-col items-end shrink-0">
                  <div className="flex items-center space-x-1 text-emerald-400 text-xs font-semibold">
                    <Navigation className="w-3.5 h-3.5" />
                    <span>{distanceKm} km</span>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> ~{Math.round(distanceKm * 1.6)} min ETA
                  </span>
                </div>
              </div>

              {/* Bed Metrics */}
              <div className="grid grid-cols-4 gap-2 bg-slate-900/60 p-3 rounded-lg border border-slate-800 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-mono block">Available</span>
                  <span className="text-base font-extrabold text-emerald-400">{h.availableBeds}</span>
                  <span className="text-[9px] text-slate-500 block">/ {h.totalBeds} Total</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-mono block">ICU Beds</span>
                  <span className="text-base font-extrabold text-blue-400">{h.icuAvailableBeds}</span>
                  <span className="text-[9px] text-slate-500 block">/ {h.icuTotalBeds} Total</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-mono block">Emergency</span>
                  <span className="text-base font-extrabold text-amber-400">{h.emergencyAvailableBeds}</span>
                  <span className="text-[9px] text-slate-500 block">/ {h.emergencyTotalBeds} Total</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-mono block">Ambulances</span>
                  <span className="text-base font-extrabold text-indigo-400">{h.availableAmbulances}</span>
                  <span className="text-[9px] text-slate-500 block">/ {h.totalAmbulances} Fleet</span>
                </div>
              </div>

              {/* Occupancy Bar */}
              <div>
                <div className="flex justify-between items-center text-[11px] mb-1">
                  <span className="text-slate-400">Regional Bed Load</span>
                  <span className={`font-mono font-bold ${occupancy > 85 ? 'text-red-400' : 'text-slate-300'}`}>
                    {occupancy}% Occupancy
                  </span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      occupancy > 85 ? 'bg-red-500' : occupancy > 65 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${occupancy}%` }}
                  />
                </div>
              </div>

              {/* Quick Actions */}
              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-mono text-[10px]">
                  Emergency: {h.emergencyContact}
                </span>
                <a
                  href={`tel:${h.emergencyContact.replace(/[^0-9+]/g, '')}`}
                  className="px-3 py-1 bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white rounded-lg font-semibold transition border border-blue-500/30 text-[11px]"
                >
                  Direct ER Line
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
