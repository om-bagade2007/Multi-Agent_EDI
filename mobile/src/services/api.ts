import { io, Socket } from 'socket.io-client';

// Configurable backend URL: supports local web preview, physical devices via IP, or Android emulator
export const API_BASE_URL =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL
    : 'http://localhost:5000';

class MobileApiService {
  private socket: Socket | null = null;

  constructor() {
    this.initSocket();
  }

  private initSocket() {
    try {
      this.socket = io(API_BASE_URL, {
        transports: ['websocket', 'polling'],
        timeout: 8000,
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

  // --- RESPONDER APIs ---

  public async loginResponder(identifier: string, password = 'emergency123') {
    const res = await fetch(`${API_BASE_URL}/api/responder/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Responder login failed');
    }
    return res.json();
  }

  public async getResponderAssignment(unitId: string) {
    const res = await fetch(`${API_BASE_URL}/api/responder/assignments/${unitId}`);
    if (!res.ok) throw new Error('Failed to load assignment');
    return res.json();
  }

  public async updateAssignmentStatus(
    allocationId: string,
    status: 'ACCEPTED' | 'DECLINED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED',
    responderGps?: { latitude: number; longitude: number }
  ) {
    const res = await fetch(`${API_BASE_URL}/api/responder/assignments/${allocationId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE_URL}/api/responder/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  }

  public async updateHospitalBeds(hospitalId: string, availableBeds: number, icuAvailable: number, emergencyAvailable: number) {
    const res = await fetch(`${API_BASE_URL}/api/hospitals/${hospitalId}/beds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        availableBeds,
        icuAvailableBeds: icuAvailable,
        emergencyAvailableBeds: emergencyAvailable,
      }),
    });
    if (!res.ok) throw new Error('Failed to update bed inventory');
    return res.json();
  }
}

export const mobileApi = new MobileApiService();
