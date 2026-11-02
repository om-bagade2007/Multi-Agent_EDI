import { useState, useEffect } from 'react';
import { ShieldAlert, Activity, Radio, PhoneCall, AlertOctagon } from 'lucide-react';
import { IncidentReportForm } from './components/IncidentReportForm.js';
import { LiveIncidentFeed } from './components/LiveIncidentFeed.js';
import { ReviewQueueModal } from './components/ReviewQueueModal.js';

export default function App() {
  const [activeTab, setActiveTab] = useState<'REPORT' | 'FEED'>('REPORT');
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [pendingReviewCount, setPendingReviewCount] = useState(0);

  const fetchReviewCount = () => {
    fetch('http://localhost:5000/api/incidents/review-queue')
      .then((res) => res.json())
      .then((data) => {
        setPendingReviewCount(data.count || 0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchReviewCount();
    const interval = setInterval(fetchReviewCount, 8000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-red-500 selection:text-white">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur-md sticky top-0 z-40 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-red-600 rounded-xl shadow-lg shadow-red-600/30">
            <ShieldAlert className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-white">AEGIS EMERGENCY</h1>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                Phase 2: Master Coordinator
              </span>
            </div>
            <p className="text-xs text-slate-400">Autonomous Multi-Agent Crisis Telemetry & Dispatch Grid</p>
          </div>
        </div>

        {/* Action Controls & Navigation */}
        <div className="flex items-center space-x-3">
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
        <div className="flex items-center space-x-2 mb-6 border-b border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('REPORT')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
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
            onClick={() => setActiveTab('FEED')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              activeTab === 'FEED'
                ? 'bg-red-600/20 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Realtime Incident Feed</span>
          </button>
        </div>

        {/* Dynamic Views */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            {activeTab === 'REPORT' ? (
              <IncidentReportForm onReportSubmitted={() => fetchReviewCount()} />
            ) : (
              <LiveIncidentFeed />
            )}
          </div>

          {/* Side Overview Column */}
          <div className="space-y-6">
            <LiveIncidentFeed />
          </div>
        </div>
      </main>

      {/* Manual Review Queue Modal */}
      <ReviewQueueModal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        onQueueUpdated={fetchReviewCount}
      />

      {/* Footer */}
      <footer className="border-t border-slate-800 px-6 py-4 text-center text-xs text-slate-500">
        Aegis Autonomous Multi-Agent Emergency System &bull; Phase 2: Live Reporting & Master Coordinator
      </footer>
    </div>
  );
}
