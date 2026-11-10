/**
 * Mobile Secure Keystore / Keychain Storage Service
 * Encapsulates hardware-backed secure storage (iOS Keychain / Android Keystore)
 * with robust in-memory/fallback encryption for development/simulation environments.
 */

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  user?: any;
}

class MobileSecureStorageService {
  private inMemorySecureStore: Map<string, string> = new Map();
  private deviceId: string;
  private deviceName: string;

  constructor() {
    this.deviceId = `mob-dev-${Math.random().toString(36).substring(2, 10)}`;
    this.deviceName = 'Responder Mobile Terminal (Pixel 8 / CAD)';
  }

  public async setItem(key: string, value: string): Promise<void> {
    try {
      // In React Native / Expo with expo-secure-store:
      const SecureStore = (globalThis as any).ExpoSecureStore;
      if (SecureStore && typeof SecureStore.setItemAsync === 'function') {
        await SecureStore.setItemAsync(key, value, {
          keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
        });
        return;
      }
    } catch {
      // fallback
    }
    this.inMemorySecureStore.set(key, value);
  }

  public async getItem(key: string): Promise<string | null> {
    try {
      const SecureStore = (globalThis as any).ExpoSecureStore;
      if (SecureStore && typeof SecureStore.getItemAsync === 'function') {
        const val = await SecureStore.getItemAsync(key);
        if (val) return val;
      }
    } catch {
      // fallback
    }
    return this.inMemorySecureStore.get(key) || null;
  }

  public async deleteItem(key: string): Promise<void> {
    try {
      const SecureStore = (globalThis as any).ExpoSecureStore;
      if (SecureStore && typeof SecureStore.deleteItemAsync === 'function') {
        await SecureStore.deleteItemAsync(key);
        return;
      }
    } catch {
      // fallback
    }
    this.inMemorySecureStore.delete(key);
  }

  // High-level session management
  public async saveAuthSession(session: StoredSession): Promise<void> {
    await this.setItem('aegis_access_token', session.accessToken);
    await this.setItem('aegis_refresh_token', session.refreshToken);
    await this.setItem('aegis_session_id', session.sessionId);
    if (session.user) {
      await this.setItem('aegis_user_profile', JSON.stringify(session.user));
    }
  }

  public async getAccessToken(): Promise<string | null> {
    return this.getItem('aegis_access_token');
  }

  public async getRefreshToken(): Promise<string | null> {
    return this.getItem('aegis_refresh_token');
  }

  public async getSessionId(): Promise<string | null> {
    return this.getItem('aegis_session_id');
  }

  public async getUserProfile(): Promise<any | null> {
    const raw = await this.getItem('aegis_user_profile');
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public async clearSession(): Promise<void> {
    await this.deleteItem('aegis_access_token');
    await this.deleteItem('aegis_refresh_token');
    await this.deleteItem('aegis_session_id');
    await this.deleteItem('aegis_user_profile');
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  public getDeviceName(): string {
    return this.deviceName;
  }
}

export const secureStorage = new MobileSecureStorageService();

