import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { io } from 'socket.io-client';
import { api } from './services/api';
import { useThemePreference } from './theme';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { Sidebar, AdminTab } from './components/Sidebar';
import { Header } from './components/Header';
import { CommandCenterTab } from './components/CommandCenterTab';

const MasterControlsTab = lazy(() =>
  import('./components/MasterControlsTab').then((m) => ({ default: m.MasterControlsTab }))
);
const ResourceManagementTab = lazy(() =>
  import('./components/ResourceManagementTab').then((m) => ({ default: m.ResourceManagementTab }))
);
const UserManagementTab = lazy(() =>
  import('./components/UserManagementTab').then((m) => ({ default: m.UserManagementTab }))
);
const AuditLogsTab = lazy(() =>
  import('./components/AuditLogsTab').then((m) => ({ default: m.AuditLogsTab }))
);
const ReportsTab = lazy(() =>
  import('./components/ReportsTab').then((m) => ({ default: m.ReportsTab }))
);
const BroadcastTab = lazy(() =>
  import('./components/BroadcastTab').then((m) => ({ default: m.BroadcastTab }))
);
const SystemHealthTab = lazy(() =>
  import('./components/SystemHealthTab').then((m) => ({ default: m.SystemHealthTab }))
);

const AdminTabFallback = () => (
  <div className="bg-[#111827] border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
    Loading panel...
  </div>
);

export default function App() {
  const { preference: themePreference, resolvedTheme, setPreference: setThemePreference } = useThemePreference();
  const [authStatus, setAuthStatus] = useState<'checking' | 'signed-out' | 'authenticated'>('checking');
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [currentTab, setCurrentTab] = useState<AdminTab>('command-center');
  const [isLoading, setIsLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<'CONNECTING' | 'CONNECTED' | 'DISCONNECTED'>('CONNECTING');

  // Core Data Stores
  const [metrics, setMetrics] = useState<any | null>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [reviewQueue, setReviewQueue] = useState<any[]>([]);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [policeStations, setPoliceStations] = useState<any[]>([]);
  const [policeUnits, setPoliceUnits] = useState<any[]>([]);
  const [fireStations, setFireStations] = useState<any[]>([]);
  const [fireTrucks, setFireTrucks] = useState<any[]>([]);
  const [disasterTeams, setDisasterTeams] = useState<any[]>([]);
  const [shelters, setShelters] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [agentLogs, setAgentLogs] = useState<any[]>([]);
  const [reportData, setReportData] = useState<any | null>(null);
  const [reportTimeframe, setReportTimeframe] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [broadcasts, setBroadcasts] = useState<any[]>([]);
  const [health, setHealth] = useState<any | null>(null);

  // Inspector modal for an incident
  const [inspectIncident, setInspectIncident] = useState<any | null>(null);

  const handleAuthenticated = useCallback(async () => {
    const session = await api.getMe();
    if (session.user?.role !== 'ADMIN' && session.user?.role !== 'MASTER_ADMIN') {
      await api.logout();
      throw new Error('This portal requires an administrator or master administrator account.');
    }
    setCurrentUser(session.user);
    setAuthStatus('authenticated');
  }, []);

  useEffect(() => {
    let active = true;
    api.getMe().then((session) => {
      if (!active) return;
      if (session.user?.role === 'ADMIN' || session.user?.role === 'MASTER_ADMIN') {
        setCurrentUser(session.user);
        setAuthStatus('authenticated');
      } else {
        setAuthStatus('signed-out');
        void api.logout().catch((error) => {
          console.error('[Admin] Failed to clear a non-admin session:', error);
        });
      }
    }).catch(() => {
      if (active) setAuthStatus('signed-out');
    });

    return () => {
      active = false;
    };
  }, []);

  const fetchCoreData = useCallback(async () => {
    setIsLoading(true);
    let metricsLoadError: unknown;
    try {
      const [
        metricsData,
        incidentsData,
        queueData,
        hospitalsData,
        polStationsData,
        polUnitsData,
        fireStationsData,
        fireTrucksData,
        disTeamsData,
        sheltersData,
        usersData,
        auditData,
        agLogsData,
        repData,
        bcData,
        healthData,
      ] = await Promise.all([
        api.getMetrics().catch((error) => {
          metricsLoadError = error;
          return null;
        }),
        api.getIncidents().catch(() => []),
        api.getReviewQueue().catch(() => []),
        api.getHospitals().catch(() => []),
        api.getPoliceStations().catch(() => []),
        api.getPoliceUnits().catch(() => []),
        api.getFireStations().catch(() => []),
        api.getFireTrucks().catch(() => []),
        api.getDisasterTeams().catch(() => []),
        api.getShelters().catch(() => []),
        api.getUsers().catch(() => []),
        api.getAuditLogs({ limit: 50 }).catch(() => ({ logs: [] })),
        api.getAgentLogs().catch(() => []),
        api.getReport(reportTimeframe).catch(() => null),
        api.getBroadcasts().catch(() => []),
        api.getSystemHealth().catch(() => null),
      ]);

      if (metricsData) {
        setMetrics(metricsData);
        setDataError(null);
      } else if (metricsLoadError) {
        setDataError(
          metricsLoadError instanceof Error
            ? metricsLoadError.message
            : 'Could not load administrator metrics. Check the backend connection and sign-in.',
        );
      }
      setIncidents(incidentsData);
      setReviewQueue(queueData);
      setHospitals(hospitalsData);
      setPoliceStations(polStationsData);
      setPoliceUnits(polUnitsData);
      setFireStations(fireStationsData);
      setFireTrucks(fireTrucksData);
      setDisasterTeams(disTeamsData);
      setShelters(sheltersData);
      setUsers(usersData);
      setAuditLogs(auditData.logs || []);
      setAgentLogs(agLogsData || []);
      if (repData) setReportData(repData);
      setBroadcasts(bcData || []);
      if (healthData) setHealth(healthData);
    } catch (err) {
      console.error('[Admin] Error refreshing data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [reportTimeframe]);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;

    fetchCoreData();
    setRealtimeStatus('CONNECTING');

    // Setup Socket.IO subscription
    const wsUrl =
      (import.meta as any).env?.VITE_WS_URL ??
      (import.meta as any).env?.VITE_API_URL ??
      ((import.meta as any).env?.PROD
        ? 'https://aegis-backend-s1fu.onrender.com'
        : 'http://localhost:5000');
    const normalizedWsUrl = String(wsUrl).replace(/\/+$/, '');
    const socket = io(normalizedWsUrl || undefined, {
      transports: ['polling', 'websocket'],
      reconnectionAttempts: 5,
      withCredentials: true,
    });

    let refreshTimer: number | undefined;
    const refreshAfterEvent = () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        fetchCoreData();
      }, 1000);
    };

    socket.on('connect', () => {
      setRealtimeStatus('CONNECTED');
      console.log('[Admin] Connected to central real-time grid');
    });
    socket.on('disconnect', () => setRealtimeStatus('DISCONNECTED'));
    socket.on('connect_error', (error) => {
      setRealtimeStatus('DISCONNECTED');
      console.error('[Admin] Real-time connection failed:', error.message);
    });

    socket.on('agent_event', refreshAfterEvent);
    socket.on('INCIDENT_CREATED', refreshAfterEvent);
    socket.on('INCIDENT_VERIFIED', refreshAfterEvent);
    socket.on('INCIDENT_RESOLVED', refreshAfterEvent);
    socket.on('INCIDENT_STATUS_CHANGED', refreshAfterEvent);
    socket.on('ALLOCATION_UPDATED', refreshAfterEvent);
    socket.on('AGENT_STATUS_CHANGED', refreshAfterEvent);
    socket.on('EMERGENCY_BROADCAST', refreshAfterEvent);
    socket.on('USER_UPDATED', refreshAfterEvent);
    socket.on('USER_DELETED', refreshAfterEvent);

    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      socket.disconnect();
    };
  }, [authStatus, fetchCoreData]);

  const handleLogout = async () => {
    try {
      await api.logout();
      setCurrentUser(null);
      setAuthStatus('signed-out');
    } catch (error) {
      alert(
        error instanceof Error
          ? `Could not sign out: ${error.message}`
          : 'Could not sign out. Please try again.',
      );
    }
  };

  if (authStatus === 'checking') {
    return (
      <main className="min-h-screen bg-[#070b14] flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-300">
          <img
            src={resolvedTheme === 'dark' ? '/marco-logo-dark.png' : '/marco-logo-light.png'}
            alt="MARCO"
            className="h-10 w-10 object-contain"
          />
          <span className="text-sm">Checking MARCO administrator session…</span>
        </div>
      </main>
    );
  }

  if (authStatus === 'signed-out') {
    return (
      <AdminLoginScreen
        onAuthenticated={handleAuthenticated}
        themePreference={themePreference}
        resolvedTheme={resolvedTheme}
        onChangeTheme={setThemePreference}
      />
    );
  }

  // Actions
  const handlePauseAgent = async (role: string) => {
    try {
      await api.pauseAgent(role);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error pausing agent: ${err.message}`);
    }
  };

  const handleResumeAgent = async (role: string) => {
    try {
      await api.resumeAgent(role);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error resuming agent: ${err.message}`);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await api.reviewIncident(id, 'APPROVE');
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error approving incident: ${err.message}`);
    }
  };

  const handleReject = async (id: string) => {
    try {
      await api.reviewIncident(id, 'REJECT');
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error rejecting incident: ${err.message}`);
    }
  };

  const handleMerge = async (duplicateId: string, primaryId: string) => {
    try {
      await api.mergeDuplicateIncident(duplicateId, primaryId);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error merging incident: ${err.message}`);
    }
  };

  const handleForceEscalate = async (incidentId: string, notes: string) => {
    try {
      await api.forceEscalateIncident(incidentId, notes);
      await fetchCoreData();
      alert('Incident escalated to Disaster Agent with priority mobilization.');
    } catch (err: any) {
      alert(`Error escalating incident: ${err.message}`);
    }
  };

  const handleResolveIncident = async (incidentId: string) => {
    try {
      await api.resolveIncident(incidentId, currentUser?.email || 'admin@aegis.gov');
      setInspectIncident((prev: any) => (prev?.id === incidentId ? null : prev));
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error resolving incident: ${err.message}`);
    }
  };

  const handleOverrideAllocation = async (allocationId: string, action: any, data: any) => {
    try {
      await api.overrideAllocation(allocationId, action, data);
      await fetchCoreData();
      alert(`Allocation override (${action}) executed successfully.`);
    } catch (err: any) {
      alert(`Error overriding allocation: ${err.message}`);
    }
  };

  // Resource actions
  const handleCreateHospital = async (data: any) => {
    try {
      await api.createHospital(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating hospital: ${err.message}`);
    }
  };

  const handleDeleteHospital = async (id: string) => {
    if (!confirm('Are you sure you want to deactivate this hospital?')) return;
    try {
      await api.deleteHospital(id);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error deactivating hospital: ${err.message}`);
    }
  };

  const handleCreatePoliceStation = async (data: any) => {
    try {
      await api.createPoliceStation(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating police station: ${err.message}`);
    }
  };

  const handleCreatePoliceUnit = async (data: any) => {
    try {
      await api.createPoliceUnit(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating police unit: ${err.message}`);
    }
  };

  const handleCreateFireStation = async (data: any) => {
    try {
      await api.createFireStation(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating fire station: ${err.message}`);
    }
  };

  const handleCreateFireTruck = async (data: any) => {
    try {
      await api.createFireTruck(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating fire truck: ${err.message}`);
    }
  };

  // User actions
  const handleCreateUser = async (data: any) => {
    try {
      await api.createUser(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error creating user: ${err.message}`);
    }
  };

  const handleResetPassword = async (id: string, newPass: string) => {
    try {
      await api.resetPassword(id, newPass);
      alert('Password updated successfully.');
    } catch (err: any) {
      alert(`Error resetting password: ${err.message}`);
    }
  };

  const handleForceLogout = async (id: string) => {
    try {
      await api.forceLogout(id);
      alert('User session invalidated.');
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      await api.updateUser(id, { isActive });
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleUpdateUser = async (id: string, data: any) => {
    try {
      await api.updateUser(id, data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error updating user: ${err.message}`);
    }
  };

  const handleVerifyUser = async (
    id: string,
    status: 'VERIFIED' | 'REJECTED' | 'PENDING',
    notes?: string,
  ) => {
    try {
      await api.verifyUser(id, status, notes);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error updating user verification: ${err.message}`);
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await api.deleteUser(id, true);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error deleting user: ${err.message}`);
    }
  };

  // Broadcast action
  const handleSendBroadcast = async (data: any) => {
    try {
      await api.sendBroadcast(data);
      await fetchCoreData();
    } catch (err: any) {
      alert(`Error broadcasting: ${err.message}`);
    }
  };

  // Tab Titles
  const getTabDetails = () => {
    switch (currentTab) {
      case 'command-center':
        return { title: 'Operational Command Center', subtitle: 'Live incident telemetry, 5-agent status & fleet utilization' };
      case 'master-controls':
        return { title: 'Master Agent & Allocation Controls', subtitle: 'Incident review queue, duplicate merging & manual overrides' };
      case 'resources':
        return { title: 'Municipal Resource Management', subtitle: 'Hospitals, police stations, fire apparatus & disaster battalions' };
      case 'users':
        return { title: 'User & Admin Access Control', subtitle: 'Master Admin authority, citizen verification, and RBAC directory' };
      case 'audit-logs':
        return { title: 'Audit Trail & Explainability Logs', subtitle: 'Immutable compliance trail and autonomous agent reasoning' };
      case 'reports':
        return { title: 'Executive Reports & Analytics', subtitle: 'Historical response-time metrics and hospital stress gauges' };
      case 'broadcast':
        return { title: 'Emergency Broadcast Mesh', subtitle: 'City-wide push notifications and geo-fenced public directives' };
      case 'system-health':
        return { title: 'Infrastructure & Telemetry Diagnostics', subtitle: 'Daemon uptime, memory footprint, database and socket status' };
    }
  };

  const clusterStatus = metrics?.incidentSummary?.active && metrics.incidentSummary.active >= 5
    ? 'CRITICAL'
    : metrics?.incidentSummary?.active && metrics.incidentSummary.active >= 2
    ? 'ELEVATED'
    : 'NORMAL';

  const tabDetails = getTabDetails();

  return (
    <div className="flex h-screen bg-[#070b14] text-slate-100 font-sans overflow-hidden">
      {/* Navigation Sidebar */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        activeIncidentsCount={metrics?.incidentSummary?.active || 0}
        reviewQueueCount={reviewQueue.length}
        operatorName={currentUser?.fullName || currentUser?.email || 'Administrator'}
        operatorEmail={currentUser?.email || ''}
        resolvedTheme={resolvedTheme}
      />

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden">
        <Header
          title={tabDetails.title}
          subtitle={tabDetails.subtitle}
          userRole={currentUser?.role}
          isLoading={isLoading}
          onRefresh={fetchCoreData}
          onOpenBroadcast={() => setCurrentTab('broadcast')}
          clusterStatus={clusterStatus}
          realtimeStatus={realtimeStatus}
          onLogout={handleLogout}
          themePreference={themePreference}
          onChangeTheme={setThemePreference}
        />

        <main className="flex-1 p-6 overflow-y-auto space-y-6">
          {dataError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              <span>Admin data refresh failed: {dataError}</span>
              <button
                type="button"
                onClick={fetchCoreData}
                className="rounded-lg border border-red-300/30 px-3 py-1.5 font-semibold hover:bg-red-500/10"
              >
                Retry
              </button>
            </div>
          )}

          {currentTab === 'command-center' && (
            <CommandCenterTab
              metrics={metrics}
              incidents={incidents}
              onPauseAgent={handlePauseAgent}
              onResumeAgent={handleResumeAgent}
              onSelectIncident={(inc) => setInspectIncident(inc)}
              onForceEscalate={(inc) => handleForceEscalate(inc.id, 'Escalated from Command Center HUD')}
              onResolveIncident={(inc) => handleResolveIncident(inc.id)}
            />
          )}

          <Suspense fallback={<AdminTabFallback />}>
            {currentTab === 'master-controls' && (
              <MasterControlsTab
                reviewQueue={reviewQueue}
                allIncidents={incidents}
                agentStatuses={metrics?.agentStatuses}
                onApprove={handleApprove}
                onReject={handleReject}
                onMerge={handleMerge}
                onForceEscalate={(id, notes) => handleForceEscalate(id, notes)}
                onOverrideAllocation={handleOverrideAllocation}
                onPauseAgent={handlePauseAgent}
                onResumeAgent={handleResumeAgent}
              />
            )}

            {currentTab === 'resources' && (
              <ResourceManagementTab
                hospitals={hospitals}
                policeStations={policeStations}
                policeUnits={policeUnits}
                fireStations={fireStations}
                fireTrucks={fireTrucks}
                disasterTeams={disasterTeams}
                shelters={shelters}
                onCreateHospital={handleCreateHospital}
                onDeleteHospital={handleDeleteHospital}
                onCreatePoliceStation={handleCreatePoliceStation}
                onCreatePoliceUnit={handleCreatePoliceUnit}
                onCreateFireStation={handleCreateFireStation}
                onCreateFireTruck={handleCreateFireTruck}
              />
            )}

            {currentTab === 'users' && (
              <UserManagementTab
                users={users}
                currentUserRole={currentUser?.role}
                currentUserId={currentUser?.id}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onVerifyUser={handleVerifyUser}
                onResetPassword={handleResetPassword}
                onForceLogout={handleForceLogout}
                onToggleActive={handleToggleActive}
                onDeleteUser={handleDeleteUser}
              />
            )}

            {currentTab === 'audit-logs' && (
              <AuditLogsTab
                auditLogs={auditLogs}
                agentLogs={agentLogs}
                exportCsvUrl={api.getAuditExportUrl()}
                onSearch={async (query) => {
                  const res = await api.getAuditLogs({ search: query });
                  setAuditLogs(res.logs || []);
                }}
                onFilterAction={async (action) => {
                  const res = await api.getAuditLogs({ action });
                  setAuditLogs(res.logs || []);
                }}
              />
            )}

            {currentTab === 'reports' && (
              <ReportsTab
                reportData={reportData}
                timeframe={reportTimeframe}
                onChangeTimeframe={(tf) => {
                  setReportTimeframe(tf);
                  api.getReport(tf).then(setReportData);
                }}
              />
            )}

            {currentTab === 'broadcast' && (
              <BroadcastTab
                broadcasts={broadcasts}
                onSendBroadcast={handleSendBroadcast}
              />
            )}

            {currentTab === 'system-health' && (
              <SystemHealthTab health={health} />
            )}
          </Suspense>
        </main>
      </div>

      {/* Incident Inspector Modal */}
      {inspectIncident && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="font-mono font-bold text-xs text-indigo-400">{inspectIncident.trackingNumber}</span>
                <h4 className="text-base font-bold text-white mt-1">{inspectIncident.title || inspectIncident.type}</h4>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-800 text-slate-300">
                {inspectIncident.status}
              </span>
            </div>

            <p className="text-xs text-slate-300 bg-slate-900 p-3 rounded-xl border border-slate-800 leading-relaxed">
              {inspectIncident.description}
            </p>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Severity</span>
                <span className="text-white font-bold text-sm">Level {inspectIncident.severity}</span>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase font-bold">AI Confidence</span>
                <span className="text-emerald-400 font-bold text-sm">{inspectIncident.confidenceScore}%</span>
              </div>
            </div>

            <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-500 block text-[10px] uppercase font-bold mb-1">Activated Sub-Agents</span>
              <div className="flex space-x-2">
                {inspectIncident.activatedAgents?.map((ag: string) => (
                  <span key={ag} className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 font-bold text-[10px]">
                    {ag}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              {!['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(inspectIncident.status) && (
                <button
                  onClick={() => handleResolveIncident(inspectIncident.id)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all"
                >
                  Resolve &amp; Archive
                </button>
              )}
              <button
                onClick={() => setInspectIncident(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
