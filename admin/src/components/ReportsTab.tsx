import {
  BarChart3,
  ShieldCheck,
  Bed,
  CheckCircle2,
  TrendingDown,
  Lightbulb,
} from 'lucide-react';

interface ReportsTabProps {
  reportData: any;
  timeframe: 'daily' | 'weekly' | 'monthly';
  onChangeTimeframe: (tf: 'daily' | 'weekly' | 'monthly') => void;
}

export function ReportsTab({ reportData, timeframe, onChangeTimeframe }: ReportsTabProps) {
  if (!reportData) {
    return (
      <div className="flex items-center justify-center h-96 text-slate-400">
        <p className="animate-pulse">Aggregating historical report data...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Timeframe Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            <span>Emergency Operations Executive Report</span>
          </h3>
          <p className="text-xs text-slate-400">
            Multi-agency dispatch performance, triage compliance, and resource utilization.
          </p>
        </div>

        <div className="flex items-center space-x-2 bg-slate-900 p-1 rounded-xl border border-slate-800">
          {(['daily', 'weekly', 'monthly'] as const).map((tf) => (
            <button
              key={tf}
              onClick={() => onChangeTimeframe(tf)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                timeframe === tf
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tf === 'daily' ? 'Past 24 Hours' : tf === 'weekly' ? 'Past 7 Days' : 'Past 30 Days'}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs font-semibold text-slate-400 uppercase">Average Response Time</p>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-3xl font-black text-white">{reportData.kpis.averageResponseTimeMinutes}</span>
            <span className="text-xs font-semibold text-slate-400">minutes</span>
          </div>
          <div className="mt-3 flex items-center space-x-1.5 text-xs text-emerald-400">
            <TrendingDown className="w-4 h-4" />
            <span>-18% faster than benchmark (7.0 min)</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs font-semibold text-slate-400 uppercase">SLA Compliance Rate</p>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-3xl font-black text-emerald-400">{reportData.kpis.responseComplianceRatePercent}%</span>
          </div>
          <div className="mt-3 flex items-center space-x-1.5 text-xs text-slate-400">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Dispatched within target window</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs font-semibold text-slate-400 uppercase">Hospital Occupancy Load</p>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-3xl font-black text-blue-400">{reportData.hospitalLoad.cityOccupancyRate}%</span>
          </div>
          <div className="mt-3 flex items-center space-x-1.5 text-xs text-slate-400">
            <Bed className="w-4 h-4 text-blue-400" />
            <span>ICU Pressure: <span className="text-emerald-400 font-semibold">{reportData.hospitalLoad.icuCapacityPressure}</span></span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs font-semibold text-slate-400 uppercase">AI Verification Accuracy</p>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-3xl font-black text-purple-400">{reportData.kpis.triageAccuracyPercent}%</span>
          </div>
          <div className="mt-3 flex items-center space-x-1.5 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span>False report rate: {reportData.kpis.falseReportRatePercent}%</span>
          </div>
        </div>
      </div>

      {/* Recommendations & Strategic Actions */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6">
        <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center space-x-2">
          <Lightbulb className="w-4 h-4 text-amber-400" />
          <span>Operational AI Recommendations &amp; Triage Insights</span>
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {reportData.recommendations.map((rec: string, index: number) => (
            <div key={index} className="p-4 rounded-xl bg-slate-900 border border-slate-800/80 space-y-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                Action Item #{index + 1}
              </span>
              <p className="text-xs text-slate-300 leading-relaxed">{rec}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
