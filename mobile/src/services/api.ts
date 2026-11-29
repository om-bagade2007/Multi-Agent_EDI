import { Platform } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { secureStorage } from './secureStorage';

// Configurable backend URL: supports local web preview, physical devices via IP, or Android emulator
const getInitialBaseUrl = () => {
  const envUrl = typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL
    : 'http://localhost:5000';

  if (Platform.OS === 'android' && (envUrl.includes('localhost') || envUrl.includes('127.0.0.1'))) {
    return envUrl.replace('localhost', '10.0.2.2').replace('127.0.0.1', '10.0.2.2');
  }
  return envUrl;
};

export const API_BASE_URL = getInitialBaseUrl();

class MobileApiService {
  private socket: Socket | null = null;

  constructor() {
    this.initSocket();
  }

  private async initSocket() {
    try {
      const token = await secureStorage.getAccessToken();
      this.socket = io(API_BASE_URL, {
        transports: ['websocket', 'polling'],
        timeout: 8000,
        auth: token ? { token } : undefined,
      });

      this.socket.on('connect', () => {
        console.log('[Mobile API] Connected to Emergency EventBus WebSocket');
      });
    } catch (e) {
      console.warn('[Mobile API] Socket connection error:', e);
    }
  }

  public getSocket(): Socket | null {
    return this.socket;
  }

  /**
   * Authenticated HTTP Fetch Helper with Keychain Tokens & Auto-Rotation
   */
  private async fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
    let token = await secureStorage.getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response = await fetch(url, { ...options, headers });

    // Handle token expiration & rotate using Keychain Refresh Token
    if (response.status === 401 && (await secureStorage.getRefreshToken())) {
      const refreshed = await this.rotateRefreshToken();
      if (refreshed) {
        token = await secureStorage.getAccessToken();
        headers['Authorization'] = `Bearer ${token}`;
        response = await fetch(url, { ...options, headers });
      }
    }

    return response;
  }

  // --- CITIZEN APIs ---

  public async submitIncident(data: {
    type: string;
    description: string;
    severity: number;
    location: { latitude: number; longitude: number; address?: string };
    reporter: { name?: string; phone?: string; isRegisteredUser: boolean };
    mediaUrls?: string[];
    audioUrl?: string;
  }) {
    const res = await fetch(`${API_BASE_URL}/api/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        submittedVia: 'MOBILE_APP',
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to submit incident report');
    }
    return res.json();
  }

  public async getIncident(id: string) {
    const res = await fetch(`${API_BASE_URL}/api/incidents/${id}`);
    if (!res.ok) throw new Error('Incident not found');
    return res.json();
  }

  public async getNearbyHospitals() {
    const res = await fetch(`${API_BASE_URL}/api/hospitals`);
    if (!res.ok) throw new Error('Failed to retrieve hospitals');
    return res.json();
  }

  // --- RESPONDER & AUTH APIs ---

  public async loginResponder(identifier: string, password = 'emergency123') {
    // Try primary Phase 9 unified auth first
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: identifier.includes('@') ? identifier : `${identifier}@aegis.gov`,
          password,
          deviceId: secureStorage.getDeviceId(),
          deviceName: secureStorage.getDeviceName(),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.accessToken && data.refreshToken) {
          await secureStorage.saveAuthSession({
            accessToken: data.accessToken,
            refreshToken: data.refreshToken,
            sessionId: data.sessionId,
            user: data.user,
          });
          const unitId = data.user?.organizationId || identifier;
          const session = {
            unitId,
            role: data.user?.role || 'RESPONDER',
            callSign: data.user?.callSign || data.user?.fullName || identifier,
            user: data.user,
            token: data.accessToken,
          };
          return { ...data, unitId, session };
        }
      }
    } catch {
      // Fallback to legacy endpoint if offline or dev
    }

    const legacyRes = await fetch(`${API_BASE_URL}/api/responder/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    if (!legacyRes.ok) {
      const err = await legacyRes.json().catch(() => ({}));
      throw new Error(err.error || 'Responder login failed');
    }
    const legacyData = await legacyRes.json();
    const token = legacyData.token || legacyData.session?.token;
    if (token) {
      await secureStorage.saveAuthSession({
        accessToken: token,
        refreshToken: token,
        sessionId: `sess-${Date.now()}`,
        user: legacyData.responder || legacyData.session,
      });
    }
    return legacyData;
  }

  public async rotateRefreshToken(): Promise<boolean> {
    try {
      const refreshToken = await secureStorage.getRefreshToken();
      if (!refreshToken) return false;

      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        await secureStorage.clearSession();
        return false;
      }

      const data = await res.json();
      await secureStorage.setItem('aegis_access_token', data.accessToken);
      await secureStorage.setItem('aegis_refresh_token', data.refreshToken);
      return true;
    } catch {
      return false;
    }
  }

  public async getResponderAssignment(unitId: string) {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/responder/assignments/${unitId}`);
    if (!res.ok) throw new Error('Failed to load assignment');
    return res.json();
  }

  public async updateAssignmentStatus(
    allocationId: string,
    status: 'ACCEPTED' | 'DECLINED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED',
    responderGps?: { latitude: number; longitude: number }
  ) {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/responder/assignments/${allocationId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, responderGps }),
    });
    if (!res.ok) throw new Error('Failed to update assignment milestone');
    return res.json();
  }

  public async sendTelemetry(data: {
    unitId: string;
    unitKind: string;
    latitude: number;
    longitude: number;
    heading?: number;
    speedKmh?: number;
  }) {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/responder/telemetry`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  }

  public async updateHospitalBeds(hospitalId: string, availableBeds: number, icuAvailable: number, emergencyAvailable: number) {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/hospitals/${hospitalId}/beds`, {
      method: 'PUT',
      body: JSON.stringify({
        availableBeds,
        icuAvailableBeds: icuAvailable,
        emergencyAvailableBeds: emergencyAvailable,
      }),
    });
    if (!res.ok) throw new Error('Failed to update bed inventory');
    return res.json();
  }

  // --- DEVICE SESSIONS & REMOTE LOGOUT ---

  public async getDeviceSessions() {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/auth/sessions`);
    if (!res.ok) throw new Error('Failed to retrieve device sessions');
    return res.json();
  }

  public async revokeDeviceSession(sessionId: string) {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/auth/sessions/${sessionId}/revoke`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to revoke device session');
    return res.json();
  }

  public async logoutEverywhere() {
    const res = await this.fetchWithAuth(`${API_BASE_URL}/api/auth/logout-all`, {
      method: 'POST',
    });
    await secureStorage.clearSession();
    return res.json();
  }

  public async logout() {
    try {
      const refreshToken = await secureStorage.getRefreshToken();
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
    } finally {
      await secureStorage.clearSession();
    }
  }
}

export const mobileApi = new MobileApiService();

