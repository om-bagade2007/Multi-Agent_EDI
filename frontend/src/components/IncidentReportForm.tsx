import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Activity,
  Shield,
  Biohazard,
  Car,
  Landmark,
  Compass,
  Upload,
  CheckCircle2,
  XCircle,
  Phone,
  User,
  Radio,
  Clock,
  Truck,
} from 'lucide-react';
import { LeafletMapPicker } from './LeafletMapPicker.js';
import { buildApiUrl } from '../config.js';
import { isCoordinateInCoverageArea } from '@emergency/shared';

const INCIDENT_CATEGORIES = [
  { id: 'MEDICAL_EMERGENCY', label: 'Medical', icon: Activity, color: 'text-emerald-400', border: 'border-emerald-500/30' },
  { id: 'FIRE_STRUCTURE', label: 'Fire', icon: Flame, color: 'text-orange-400', border: 'border-orange-500/30' },
  { id: 'TRAFFIC_ACCIDENT', label: 'Accident', icon: Car, color: 'text-blue-400', border: 'border-blue-500/30' },
  { id: 'CRIME_VIOLENT', label: 'Crime / Threat', icon: Shield, color: 'text-indigo-400', border: 'border-indigo-500/30' },
  { id: 'HAZMAT_SPILL', label: 'Hazmat / Gas', icon: Biohazard, color: 'text-amber-400', border: 'border-amber-500/30' },
  { id: 'BUILDING_COLLAPSE', label: 'Disaster / Collapse', icon: Landmark, color: 'text-red-500', border: 'border-red-500/30' },
];

const SEVERITY_LEVELS = [
  { level: 1, label: 'Minor', desc: '1 Unit (Low Urgency)', bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  { level: 2, label: 'Moderate', desc: 'Standard Priority', bg: 'bg-blue-500/10 text-blue-400 border-blue-500/30' },
  { level: 3, label: 'Urgent', desc: '2 Units Fast Dispatch', bg: 'bg-amber-500/10 text-amber-400 border-amber-500/30' },
  { level: 4, label: 'Severe', desc: '3 Units + Supervisor', bg: 'bg-orange-500/10 text-orange-400 border-orange-500/30' },
  { level: 5, label: 'Critical / Disaster', desc: 'Full Force + NDRF', bg: 'bg-red-500/20 text-red-400 border-red-500/40 ring-1 ring-red-500' },
];

export const IncidentReportForm: React.FC<{ onReportSubmitted?: (incident: any) => void }> = ({
  onReportSubmitted,
}) => {
  const [category, setCategory] = useState<string>('MEDICAL_EMERGENCY');
  const [severity, setSeverity] = useState<number>(3);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('Shivajinagar, Pune (PMC)');
  const [latitude, setLatitude] = useState<number>(18.52043);
  const [longitude, setLongitude] = useState<number>(73.856743);
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'detecting' | 'acquired' | 'default'>('default');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFileMeta, setPhotoFileMeta] = useState<{ name: string; type: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectDeviceGps = (silent: boolean) => {
    if (!('geolocation' in navigator)) {
      if (!silent) alert('Geolocation is not supported by your browser.');
      return;
    }
    setIsLocating(true);
    if (silent) setGpsStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setAddress(`Device GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`);
        setGpsStatus('acquired');
        setIsLocating(false);
      },
      () => {
        setIsLocating(false);
        setGpsStatus('default');
        if (!silent) {
          alert('GPS detection unavailable or permission denied. Defaulted to Pune Center — you can click the map pin manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  useEffect(() => {
    detectDeviceGps(true);
  }, []);

  const handleGetLocation = () => detectDeviceGps(false);

  const isInsideServiceRegion = isCoordinateInCoverageArea(latitude, longitude, { mode: 'PMC_PCMC' });

  // Handle Photo File Upload
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFileMeta({ name: file.name, type: file.type });
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isInsideServiceRegion) {
      setErrorMsg(
        'Selected location is outside the active Pune (PMC + PCMC) service boundary. Help can only be dispatched inside the shaded boundary — dial 112 for emergencies outside the region.'
      );
      return;
    }
    if (!description || description.trim().length < 5) {
      setErrorMsg('Please provide a brief description of what occurred.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      let mediaUrls: string[] = [];
      if (photoPreview) {
        const uploadRes = await fetch(buildApiUrl('/api/incidents/upload'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: photoFileMeta?.name || 'evidence.jpg',
            fileType: photoFileMeta?.type || 'image/jpeg',
            base64: photoPreview,
          }),
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(uploadData.error || 'Failed to upload incident photo');
        }
        if (uploadData.url) {
          mediaUrls = [uploadData.url];
        }
      }

      const payload = {
        type: category,
        title: title || `${category.replace(/_/g, ' ')} Incident`,
        description,
        severity,
        location: {
          latitude,
          longitude,
          address,
        },
        reporter: {
          name: isAnonymous ? 'Anonymous' : reporterName || 'Citizen Reporter',
          phone: isAnonymous ? '' : reporterPhone,
        },
        mediaUrls,
        submittedVia: 'WEB_PORTAL',
      };

      const res = await fetch(buildApiUrl('/api/incidents'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Failed to submit report');
      }

      const submittedIncident = {
        ...data.incident,
        allocations: data.allocations || data.incident?.allocations || [],
        dispatchSummary: data.dispatchSummary || data.incident?.dispatchSummary || null,
      };
      setSubmissionResult(submittedIncident);
      if (submittedIncident.id) {
        window.setTimeout(() => {
          fetch(buildApiUrl(`/api/incidents/${submittedIncident.id}`))
            .then((r) => (r.ok ? r.json() : null))
            .then((fresh) => {
              if (!fresh?.incident) return;
              setSubmissionResult((prev: any) =>
                prev && prev.id === fresh.incident.id
                  ? {
                      ...prev,
                      status: fresh.incident.status,
                      allocations: fresh.allocations || prev.allocations,
                      dispatchSummary: fresh.dispatchSummary || prev.dispatchSummary,
                    }
                  : prev
              );
            })
            .catch(() => undefined);
        }, 1200);
      }
      if (onReportSubmitted) {
        onReportSubmitted(submittedIncident);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error occurred while submitting distress report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmissionResult(null);
    setDescription('');
    setTitle('');
    setPhotoPreview(null);
    setPhotoFileMeta(null);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
      {/* Result Modal / Screen */}
      {submissionResult && (
        <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-md rounded-2xl z-20 flex flex-col justify-center items-center p-8 text-center animate-fadeIn">
          {submissionResult.status === 'VERIFIED' ? (
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-4 border border-emerald-500/30">
              <CheckCircle2 className="w-10 h-10" />
            </div>
          ) : submissionResult.status === 'SUSPICIOUS' ? (
            <div className="w-16 h-16 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4 border border-amber-500/30">
              <AlertTriangle className="w-10 h-10" />
            </div>
          ) : (
            <div className="w-16 h-16 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center mb-4 border border-blue-500/30">
              <Radio className="w-10 h-10" />
            </div>
          )}

          <h3 className="text-xl font-bold text-white mb-1">
            {submissionResult.status === 'VERIFIED' ||
            submissionResult.status === 'DISPATCHING' ||
            submissionResult.status === 'IN_PROGRESS'
              ? 'Distress Report Verified & Dispatched!'
              : submissionResult.status === 'SUSPICIOUS'
              ? 'Report Queued for Dispatcher Review'
              : submissionResult.status === 'DUPLICATE'
              ? 'Duplicate Active Incident Matched'
              : 'Emergency Report Logged'}
          </h3>

          {submissionResult.status === 'DUPLICATE' && (
            <p className="text-xs text-blue-300 max-w-md mb-2">
              An active emergency of the same category ({submissionResult.type?.replace(/_/g, ' ')}) is already in progress nearby. Your report has been linked to that response.
            </p>
          )}

          <p className="text-sm text-slate-400 max-w-md mb-6">
            Tracking Number:{' '}
            <span className="font-mono text-white font-semibold">{submissionResult.trackingNumber}</span>
          </p>

          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-4 text-left space-y-3 mb-6">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-400">Master AI Confidence Score:</span>
              <span className="font-bold text-emerald-400">{submissionResult.confidenceScore}%</span>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  submissionResult.confidenceScore >= 70
                    ? 'bg-emerald-500'
                    : submissionResult.confidenceScore >= 50
                    ? 'bg-amber-500'
                    : 'bg-red-500'
                }`}
                style={{ width: `${submissionResult.confidenceScore}%` }}
              />
            </div>

            <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-800">
              <span className="text-slate-400">Activated Agents:</span>
              <span className="font-semibold text-white">
                {submissionResult.activatedAgents?.length > 0
                  ? submissionResult.activatedAgents.join(', ')
                  : 'Pending Verification'}
              </span>
            </div>

            {submissionResult.dispatchSummary && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Nearest Help ETA
                  </span>
                  <span className="font-mono text-sm font-extrabold text-white">
                    ~{submissionResult.dispatchSummary.etaMinutes} min
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3 h-3 text-emerald-400" />
                    {submissionResult.dispatchSummary.nearestUnit}
                    {submissionResult.dispatchSummary.stationName
                      ? ` · ${submissionResult.dispatchSummary.stationName}`
                      : ''}
                  </span>
                  <span className="font-mono text-emerald-300">
                    {submissionResult.dispatchSummary.distanceKm} km away
                  </span>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-400 italic">
              {submissionResult.verificationDetails?.verificationNotes || 'Evaluation in progress.'}
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold transition"
          >
            Submit Another Report
          </button>
        </div>
      )}

      {/* Form Header */}
      <div className="flex items-center justify-between pb-5 border-b border-slate-800 mb-6">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-red-500 animate-pulse" />
            Citizen Emergency Dispatch Request
          </h2>
          <p className="text-xs text-slate-400">
            Submit incident telemetry directly to the MARCO 5-Agent Master Dispatch Grid
          </p>
        </div>
          <div className="text-right">
            <span className="text-xs bg-red-600/20 text-red-400 border border-red-500/30 px-3 py-1 rounded-full font-mono block">
              HOTLINE 112
            </span>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {gpsStatus === 'acquired'
                ? '📍 Live Device GPS Active'
                : gpsStatus === 'detecting'
                ? 'Detecting device GPS…'
                : 'Using map pin / default location'}
            </span>
          </div>
      </div>

      {errorMsg && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Incident Domain Classification */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            1. Select Incident Type
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {INCIDENT_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isSelected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`flex items-center space-x-3 p-3 rounded-xl border text-left transition ${
                    isSelected
                      ? `bg-slate-800 border-red-500 shadow-lg shadow-red-500/10`
                      : 'bg-slate-800/40 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${cat.color}`} />
                  <span className="text-xs font-semibold">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Criticality / Severity Selector (1 to 5) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              2. Severity Rating (1 - 5)
            </label>
            <span className="text-xs font-bold text-red-400">
              Level {severity}: {SEVERITY_LEVELS[severity - 1].label}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {SEVERITY_LEVELS.map((s) => (
              <button
                key={s.level}
                type="button"
                onClick={() => setSeverity(s.level)}
                className={`py-3 rounded-xl border flex flex-col items-center justify-center transition ${
                  severity === s.level
                    ? `${s.bg} shadow-lg font-bold scale-[1.02]`
                    : 'bg-slate-800/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <span className="text-lg font-extrabold">{s.level}</span>
                <span className="text-[10px] uppercase tracking-wider mt-0.5">{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. Live Location with Leaflet Map + Auto GPS */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              3. Emergency Scene Location
            </label>
            <button
              type="button"
              onClick={handleGetLocation}
              disabled={isLocating}
              className="flex items-center space-x-1.5 text-xs text-blue-400 hover:text-blue-300 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-lg transition"
            >
              <Compass className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
              <span>{isLocating ? 'Detecting GPS...' : 'Auto-Detect GPS'}</span>
            </button>
          </div>

          <LeafletMapPicker
            latitude={latitude}
            longitude={longitude}
            onLocationChange={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <span className="text-[11px] text-slate-400">Address / Landmark</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street address or nearest landmark"
                className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 mt-1"
              />
            </div>
            <div>
              <span className="text-[11px] text-slate-400">Coordinates</span>
              <input
                type="text"
                readOnly
                value={`${latitude.toFixed(6)}, ${longitude.toFixed(6)}`}
                className="w-full bg-slate-800/30 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-400 mt-1 cursor-not-allowed"
              />
            </div>
          </div>

          <div
            className={`mt-3 px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              isInsideServiceRegion
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/40 text-red-300'
            }`}
          >
            <span className="font-semibold">
              {isInsideServiceRegion
                ? 'Inside Service Region (Pune PMC + PCMC) — Nearest help will dispatch to this exact spot'
                : 'Outside Service Region — Dispatch blocked outside the shaded PMC + PCMC boundary (Call 112)'}
            </span>
          </div>
        </div>

        {/* 4. Description & Details */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            4. Incident Description & Evidence
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Brief Title (e.g. 2-Car Crash at Swargate Junction)"
            className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 mb-3"
          />
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what you see: people injured, visible flames, trapped victims, hazardous fumes..."
            className="w-full bg-slate-800/60 border border-slate-700 rounded-lg p-3 text-xs text-white focus:outline-none focus:border-red-500"
          />

          {/* Photo Upload */}
          <div className="mt-3 flex items-center space-x-4">
            <label className="flex items-center space-x-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 cursor-pointer transition">
              <Upload className="w-4 h-4 text-blue-400" />
              <span>Attach Scene Photo</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
            {photoPreview && (
              <div className="flex items-center space-x-2">
                <img
                  src={photoPreview}
                  alt="Preview"
                  className="w-10 h-10 rounded-lg object-cover border border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setPhotoPreview(null)}
                  className="text-xs text-red-400 hover:text-red-300"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 5. Reporter Contact Information */}
        <div className="pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              5. Reporter Verification
            </label>
            <label className="flex items-center space-x-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-red-600 focus:ring-0"
              />
              <span>Report Anonymously</span>
            </label>
          </div>

          {!isAnonymous && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                <input
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Your Full Name"
                  className="w-full bg-slate-800/60 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                <input
                  type="tel"
                  value={reporterPhone}
                  onChange={(e) => setReporterPhone(e.target.value)}
                  placeholder="Contact Mobile (+91-XXXXX XXXXX)"
                  className="w-full bg-slate-800/60 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting || !isInsideServiceRegion}
          className="w-full py-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-red-600/30 transition flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>TRANSMITTING TO 5-AGENT AI GRID...</span>
            </>
          ) : (
            <>
              <Radio className="w-5 h-5" />
              <span>BROADCAST EMERGENCY DISPATCH (SOS)</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
};
