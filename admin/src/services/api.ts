const rawBase =
  (import.meta as any).env?.VITE_API_URL ??
  ((import.meta as any).env?.PROD ? '' : 'http://localhost:5000');
const trimmedBase = String(rawBase).replace(/\/+$/, '');
const API_BASE = trimmedBase
  ? (trimmedBase.endsWith('/api') ? trimmedBase : `${trimmedBase}/api`)
  : '/api';

let refreshInFlight: Promise<boolean> | null = null;
let currentElevationTokenCache: string | null = null;

async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const buildHeaders = () => {
    const merged = new Headers(init.headers || {});
    if (currentElevationTokenCache && !merged.has('x-elevation-token')) {
      merged.set('x-elevation-token', currentElevationTokenCache);
    }
    return merged;
  };

  const send = () => window.fetch(url, { ...init, headers: buildHeaders(), credentials: 'include' });
  let response = await send();
  const path = new URL(url, window.location.href).pathname;
  const isAuthRequest =
    path.endsWith('/auth/login') ||
    path.endsWith('/auth/login/2fa') ||
    path.endsWith('/auth/refresh') ||
    path.endsWith('/auth/re-authenticate');

  if (response.status === 401 && !isAuthRequest) {
    if (!refreshInFlight) {
      refreshInFlight = window
        .fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        })
        .then((refreshResponse) => refreshResponse.ok)
        .finally(() => {
          refreshInFlight = null;
        });
    }

    if (await refreshInFlight) {
      response = await send();
    }
  }

  if (response.status === 403 && !isAuthRequest) {
    const body = await response.clone().json().catch(() => null);
    if (body?.code === 'REAUTH_REQUIRED' || body?.code === 'REAUTH_INVALID') {
      const confirmedPassword = window.prompt(
        'Confirm your administrator password to authorize this sensitive action:',
      );
      if (confirmedPassword) {
        const elevated = await api.reauthenticate(confirmedPassword).catch(() => null);
        if (elevated?.elevationToken) {
          response = await send();
        }
      }
    }
  }

  return response;
}

async function getCollection(path: string, key: string, errorMessage: string) {
  const res = await apiFetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(errorMessage);
  const data = await res.json();
  const collection = Array.isArray(data) ? data : data?.[key];
  if (!Array.isArray(collection)) {
    throw new Error(`Unexpected server response while loading ${key}.`);
  }
  return collection;
}

export const api = {
  // Command Center & Metrics
  async getMetrics() {
    const res = await apiFetch(`${API_BASE}/admin/metrics`);
    if (!res.ok) throw new Error('Failed to fetch metrics');
    return res.json();
  },

  async getIncidents() {
    return getCollection('/incidents?limit=200', 'incidents', 'Failed to fetch incidents');
  },

  async getReviewQueue() {
    return getCollection(
      '/incidents/review-queue',
      'incidents',
      'Failed to fetch review queue',
    );
  },

  async reviewIncident(id: string, action: 'APPROVE' | 'REJECT', notes?: string) {
    const res = await apiFetch(`${API_BASE}/incidents/${id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, notes, operatorId: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to review incident');
    return res.json();
  },

  async mergeDuplicateIncident(id: string, targetIncidentId: string) {
    const res = await apiFetch(`${API_BASE}/admin/incidents/${id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetIncidentId, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to merge incident');
    return res.json();
  },

  async forceEscalateIncident(id: string, notes?: string) {
    const res = await apiFetch(`${API_BASE}/admin/incidents/${id}/force-escalate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to force escalate incident');
    return res.json();
  },

  async resolveIncident(id: string, operator?: string) {
    const res = await apiFetch(`${API_BASE}/admin/incidents/${id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: operator || 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to resolve incident');
    return res.json();
  },

  async overrideAllocation(id: string, action: 'CANCEL' | 'REASSIGN' | 'UPDATE_STATUS', data: { newResourceId?: string; newStatus?: string; notes?: string }) {
    const res = await apiFetch(`${API_BASE}/admin/allocations/${id}/override`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to override allocation');
    return res.json();
  },

  // Agents Controls
  async getAgentStatuses() {
    const res = await apiFetch(`${API_BASE}/admin/agents/status`);
    if (!res.ok) throw new Error('Failed to fetch agent statuses');
    return res.json();
  },

  async pauseAgent(role: string) {
    const res = await apiFetch(`${API_BASE}/admin/agents/${role}/pause`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error(`Failed to pause agent ${role}`);
    return res.json();
  },

  async resumeAgent(role: string) {
    const res = await apiFetch(`${API_BASE}/admin/agents/${role}/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error(`Failed to resume agent ${role}`);
    return res.json();
  },

  // Resources
  async getHospitals() {
    return getCollection('/hospitals', 'hospitals', 'Failed to fetch hospitals');
  },

  async createHospital(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/hospitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to create hospital');
    return res.json();
  },

  async updateHospital(id: string, data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/hospitals/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to update hospital');
    return res.json();
  },

  async deleteHospital(id: string) {
    const res = await apiFetch(`${API_BASE}/admin/resources/hospitals/${id}?operator=admin@aegis.gov`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete hospital');
    return res.json();
  },

  async getPoliceStations() {
    return getCollection(
      '/police/stations',
      'stations',
      'Failed to fetch police stations',
    );
  },

  async getPoliceUnits() {
    return getCollection('/police/units', 'units', 'Failed to fetch police units');
  },

  async createPoliceStation(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/police-stations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to create police station');
    return res.json();
  },

  async createPoliceUnit(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/police-units`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to create police unit');
    return res.json();
  },

  async getFireStations() {
    return getCollection(
      '/fire/stations',
      'stations',
      'Failed to fetch fire stations',
    );
  },

  async getFireTrucks() {
    return getCollection('/fire/trucks', 'trucks', 'Failed to fetch fire trucks');
  },

  async createFireStation(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/fire-stations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to create fire station');
    return res.json();
  },

  async createFireTruck(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/resources/fire-trucks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to create fire truck');
    return res.json();
  },

  async getDisasterTeams() {
    return getCollection(
      '/disaster/teams',
      'teams',
      'Failed to fetch disaster teams',
    );
  },

  async getShelters() {
    return getCollection(
      '/disaster/shelters',
      'shelters',
      'Failed to fetch shelters',
    );
  },

  // Users
  async getUsers() {
    return getCollection('/admin/users', 'users', 'Failed to fetch users');
  },

  async createUser(data: any) {
    const res = await apiFetch(`${API_BASE}/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create user');
    }
    return res.json();
  },

  async updateUser(id: string, data: any) {
    const res = await apiFetch(`${API_BASE}/admin/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update user');
    }
    return res.json();
  },

  async verifyUser(id: string, status: 'VERIFIED' | 'REJECTED' | 'PENDING', notes?: string) {
    const res = await apiFetch(`${API_BASE}/admin/users/${id}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, notes, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to verify user');
    }
    return res.json();
  },

  async resetPassword(id: string, newPassword: string) {
    const res = await apiFetch(`${API_BASE}/admin/users/${id}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to reset password');
    return res.json();
  },

  async forceLogout(id: string) {
    const res = await apiFetch(`${API_BASE}/admin/users/${id}/force-logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to force logout');
    return res.json();
  },

  async deleteUser(id: string, permanent = true) {
    const res = await apiFetch(
      `${API_BASE}/admin/users/${id}?operator=admin@aegis.gov${permanent ? '&permanent=true' : ''}`,
      {
        method: 'DELETE',
      },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete user');
    }
    return res.json();
  },

  // Audit Logs
  async getAuditLogs(params?: { search?: string; action?: string; status?: string; limit?: number }) {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.set('search', params.search);
    if (params?.action) searchParams.set('action', params.action);
    if (params?.status) searchParams.set('status', params.status);
    if (params?.limit) searchParams.set('limit', String(params.limit));

    const res = await apiFetch(`${API_BASE}/admin/audit-logs?${searchParams.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch audit logs');
    return res.json();
  },

  async getAgentLogs() {
    return getCollection(
      '/logs/agent-activity?limit=50',
      'logs',
      'Failed to fetch agent logs',
    );
  },

  getAuditExportUrl() {
    return `${API_BASE}/admin/audit-logs/export`;
  },

  // Reports
  async getReport(timeframe: 'daily' | 'weekly' | 'monthly') {
    const res = await apiFetch(`${API_BASE}/admin/reports?timeframe=${timeframe}`);
    if (!res.ok) throw new Error('Failed to fetch report');
    return res.json();
  },

  // Broadcasts
  async getBroadcasts() {
    return getCollection(
      '/admin/broadcasts',
      'broadcasts',
      'Failed to fetch broadcasts',
    );
  },

  async sendBroadcast(data: {
    title: string;
    message: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    targetArea?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
  }) {
    const res = await apiFetch(`${API_BASE}/admin/broadcasts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, operator: 'admin@aegis.gov' }),
    });
    if (!res.ok) throw new Error('Failed to send broadcast');
    return res.json();
  },

  // System Health
  async getSystemHealth() {
    const res = await apiFetch(`${API_BASE}/admin/system-health`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch system health');
    return res.json();
  },

  // ==========================================
  // PHASE 9: AUTHENTICATION & SECURITY CONTROLS
  // ==========================================
  currentElevationToken: null as string | null,

  setElevationToken(token: string | null) {
    this.currentElevationToken = token;
    currentElevationTokenCache = token;
  },

  async login(email: string, password: string, totpCode?: string) {
    const res = await apiFetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password, totpCode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    return data;
  },

  async complete2Fa(tempToken: string, totpCode: string) {
    const res = await apiFetch(`${API_BASE}/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ tempToken, totpCode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '2FA verification failed');
    return data;
  },

  async reauthenticate(password: string) {
    const res = await apiFetch(`${API_BASE}/auth/re-authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Re-authentication failed');
    if (data.elevationToken) {
      this.setElevationToken(data.elevationToken);
    }
    return data;
  },

  async logout() {
    const res = await apiFetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
    this.setElevationToken(null);
    return res.json();
  },

  async logoutAll() {
    const res = await apiFetch(`${API_BASE}/auth/logout-all`, {
      method: 'POST',
      credentials: 'include',
    });
    this.setElevationToken(null);
    return res.json();
  },

  async getMe() {
    const res = await apiFetch(`${API_BASE}/auth/me`, { credentials: 'include' });
    if (!res.ok) throw new Error('Not authenticated');
    return res.json();
  },

  async getSessions() {
    const res = await apiFetch(`${API_BASE}/auth/sessions`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch sessions');
    return res.json();
  },

  async revokeSession(sessionId: string) {
    const res = await apiFetch(`${API_BASE}/auth/sessions/${sessionId}/revoke`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to revoke session');
    return res.json();
  },
};

