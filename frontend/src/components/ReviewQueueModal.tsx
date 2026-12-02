import { useEffect, useState } from 'react';
import { CheckCircle, XCircle, RefreshCw, X, ShieldAlert } from 'lucide-react';
import { buildApiUrl } from '../config.js';

interface ReviewQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQueueUpdated?: () => void;
}

export const ReviewQueueModal: React.FC<ReviewQueueModalProps> = ({
  isOpen,
  onClose,
  onQueueUpdated,
}) => {
  const [queue, setQueue] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const fetchQueue = () => {
    setLoading(true);
    fetch(buildApiUrl('/api/incidents/review-queue'))
      .then((res) => res.json())
      .then((data) => {
        setQueue(data.reviewQueue || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error fetching review queue:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    if (isOpen) {
      fetchQueue();
    }
  }, [isOpen]);

  const handleAction = async (incidentId: string, action: 'APPROVE' | 'REJECT') => {
    setActionInProgress(incidentId);
    try {
      const res = await fetch(buildApiUrl(`/api/incidents/${incidentId}/review`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          operatorId: 'operator-supervisor-01',
          notes: action === 'APPROVE' ? 'Manually verified by Supervisor' : 'Flagged as bogus report',
        }),
      });

      if (res.ok) {
        setQueue((prev) => prev.filter((i) => i.id !== incidentId));
        if (onQueueUpdated) onQueueUpdated();
      }
    } catch (err) {
      console.error('Failed to review incident:', err);
    } finally {
      setActionInProgress(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Manual Dispatch Review Queue</h3>
              <p className="text-xs text-slate-400">
                Low-confidence reports quarantined by Master AI for human inspection
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={fetchQueue}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              title="Refresh Queue"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {queue.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs">
              <CheckCircle className="w-10 h-10 mx-auto text-emerald-500/50 mb-3" />
              All reports verified. Review queue is clear.
            </div>
          ) : (
            queue.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-slate-800/50 border border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-amber-400">{item.trackingNumber}</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-[11px] font-mono bg-slate-900 px-2 py-0.5 rounded text-slate-300">
                      Confidence: {item.confidenceScore}%
                    </span>
                    <span className="text-[11px] font-mono bg-red-900/40 text-red-400 px-2 py-0.5 rounded">
                      SEV {item.severity}
                    </span>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-white">{item.title}</h4>
                  <p className="text-xs text-slate-300 mt-0.5">{item.description}</p>
                </div>

                <div className="text-[11px] text-slate-400 grid grid-cols-2 gap-2 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
                  <div>
                    <span className="text-slate-500">Location:</span> {item.location?.address || `${item.location.latitude}, ${item.location.longitude}`}
                  </div>
                  <div>
                    <span className="text-slate-500">Reporter:</span> {item.reporter?.name || 'Anonymous'} ({item.reporter?.phone || 'No phone'})
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[10px] text-amber-400/80 italic">
                    {item.verificationDetails?.verificationNotes || 'Quarantined: confidence score below threshold'}
                  </span>

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      disabled={actionInProgress === item.id}
                      onClick={() => handleAction(item.id, 'REJECT')}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white text-xs font-semibold border border-red-500/30 transition disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject Spam</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionInProgress === item.id}
                      onClick={() => handleAction(item.id, 'APPROVE')}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow transition disabled:opacity-50"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Approve & Dispatch</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
