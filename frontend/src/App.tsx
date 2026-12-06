import { useState, useEffect, lazy, Suspense } from 'react';
import {
  Activity,
  Radio,
  PhoneCall,
  AlertOctagon,
  Hospital,
  Building2,
  Shield,
  LifeBuoy,
  MapPin,
  Download,
} from 'lucide-react';
import { buildApiUrl } from './config.js';
import { LiveSimulationMap } from './components/LiveSimulationMap.js';

const IncidentReportForm = lazy(() =>
  import('./components/IncidentReportForm.js').then((m) => ({ default: m.IncidentReportForm }))
);
const LiveIncidentFeed = lazy(() =>
  import('./components/LiveIncidentFeed.js').then((m) => ({ default: m.LiveIncidentFeed }))
);
const ReviewQueueModal = lazy(() =>
  import('./components/ReviewQueueModal.js').then((m) => ({ default: m.ReviewQueueModal }))
);
const HospitalBedTracker = lazy(() =>
  import('./components/HospitalBedTracker.js').then((m) => ({ default: m.HospitalBedTracker }))
);
const HospitalStaffPortal = lazy(() =>
  import('./components/HospitalStaffPortal.js').then((m) => ({ default: m.HospitalStaffPortal }))
);
const TacticalDispatchHUD = lazy(() =>
  import('./components/TacticalDispatchHUD.js').then((m) => ({ default: m.TacticalDispatchHUD }))
);
const DisasterCoordinationHUD = lazy(() =>
  import('./components/DisasterCoordinationHUD.js').then((m) => ({ default: m.DisasterCoordinationHUD }))
);

const TabLoadingFallback = () => (
  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
    Loading module...
  </div>
);

export default function App() {
  const [activeTab, setActiveTab] = useState<'MAP' | 'REPORT' | 'HOSPITALS' | 'STAFF' | 'TACTICAL' | 'DISASTER' | 'FEED'>('MAP');
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [pendingReviewCount, setPendingReviewCount] = useState(0);

  const fetchReviewCount = () => {
    fetch(buildApiUrl('/api/incidents?status=SUSPICIOUS&limit=50'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setPendingReviewCount(data.count || data.incidents?.length || 0);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchReviewCount();
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchReviewCount();
      }
    }, 30000);
    const onVisibilityChange = () => {
      if (!document.hidden) fetchReviewCount();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-red-500 selection:text-white">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur-md sticky top-0 z-40 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <img
            src="/aegis-crest.png"
            alt="Aegis Metropolis Emergency Crest"
            className="h-12 w-12 rounded-xl object-contain shadow-lg shadow-cyan-500/20"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-white">AEGIS EMERGENCY</h1>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                Phase 6: Live Simulation Map & Fleet Tracking
              </span>
            </div>
            <p className="text-xs text-slate-400">Autonomous Multi-Agent Crisis Telemetry & Dispatch Grid</p>
          </div>
        </div>

        {/* Action Controls & Navigation */}
        <div className="flex items-center space-x-3">
          {/* Android APK Download */}
          <a
            href="https://github.com/om-bagade2007/Multi-Agent_EDI/releases/latest/download/aegis-citizen.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center space-x-2 bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 text-xs font-semibold px-3.5 py-2 rounded-lg border border-cyan-500/40 transition"
            title="Download Aegis Citizen Android APK"
          >
            <Download className="w-4 h-4" />
            <span>Android APK</span>
          </a>

          {/* Review Queue Toggle */}
          <button
            type="button"
            onClick={() => setIsReviewOpen(true)}
            className="relative flex items-center space-x-2 bg-slate-800/80 hover:bg-slate-800 text-xs px-3.5 py-2 rounded-lg border border-slate-700 transition"
          >
            <AlertOctagon className="w-4 h-4 text-amber-400" />
            <span className="text-slate-200">Review Queue</span>
            {pendingReviewCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500 text-slate-950 animate-bounce">
                {pendingReviewCount}
              </span>
            )}
          </button>

          {/* SOS Hotline */}
          <a
            href="tel:112"
            className="flex items-center space-x-2 bg-red-600 hover:bg-red-500 text-white text-xs font-bold px-4 py-2 rounded-lg shadow-lg shadow-red-600/30 transition"
          >
            <PhoneCall className="w-4 h-4" />
            <span>SOS 112</span>
          </a>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-6">
        {/* Navigation Tabs */}
        <div className="flex items-center space-x-2 mb-6 border-b border-slate-800 pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('MAP')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'MAP'
                ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 shadow-sm shadow-emerald-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <MapPin className="w-4 h-4 text-emerald-400" />
            <span>Live Map Simulation (Realtime CAD)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('REPORT')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'REPORT'
                ? 'bg-red-600/20 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>Report Emergency (Citizen SOS)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('HOSPITALS')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'HOSPITALS'
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Hospital className="w-4 h-4" />
            <span>Nearby Hospitals & Bed Tracker</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('STAFF')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'STAFF'
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Hospital Staff Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('TACTICAL')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'TACTICAL'
                ? 'bg-amber-600/20 text-amber-400 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Tactical Dispatch CAD</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DISASTER')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'DISASTER'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            <span>Disaster & Coordination Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('FEED')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              activeTab === 'FEED'
                ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Realtime Incident Stream</span>
          </button>
        </div>

        {/* Dynamic Views */}
        {activeTab === 'MAP' && (
          <div className="w-full">
            <LiveSimulationMap />
          </div>
        )}

        {activeTab === 'REPORT' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <IncidentReportForm onReportSubmitted={() => fetchReviewCount()} />
              </div>
              <div className="space-y-6">
                <LiveIncidentFeed />
              </div>
            </div>
          </Suspense>
        )}

        {activeTab === 'HOSPITALS' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 gap-6">
              <HospitalBedTracker />
            </div>
          </Suspense>
        )}

        {activeTab === 'STAFF' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 gap-6">
              <HospitalStaffPortal />
            </div>
          </Suspense>
        )}

        {activeTab === 'TACTICAL' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 gap-6">
              <TacticalDispatchHUD />
            </div>
          </Suspense>
        )}

        {activeTab === 'DISASTER' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 gap-6">
              <DisasterCoordinationHUD />
            </div>
          </Suspense>
        )}

        {activeTab === 'FEED' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <div className="grid grid-cols-1 gap-6">
              <LiveIncidentFeed />
            </div>
          </Suspense>
        )}
      </main>

      {/* Manual Review Queue Modal */}
      {isReviewOpen && (
        <Suspense fallback={null}>
          <ReviewQueueModal
            isOpen={isReviewOpen}
            onClose={() => setIsReviewOpen(false)}
            onQueueUpdated={fetchReviewCount}
          />
        </Suspense>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-800 px-6 py-4 text-center text-xs text-slate-500">
        Aegis Autonomous Multi-Agent Emergency System &bull; Phase 6: Live Simulation Map & Fleet Tracking Engine
      </footer>
    </div>
  );
}
