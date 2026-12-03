const DEFAULT_PROD_WS_URL = 'https://aegis-backend-s1fu.onrender.com';

const rawApiUrl =
  import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? '' : 'http://localhost:5000');
export const API_BASE_URL = String(rawApiUrl).replace(/\/+$/, '');

const rawWsUrl =
  import.meta.env.VITE_WS_URL ??
  (API_BASE_URL || (import.meta.env.PROD ? DEFAULT_PROD_WS_URL : 'http://localhost:5000'));
export const WS_BASE_URL = String(rawWsUrl).replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export const DEFAULT_TILE_LAYER_URL =
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export const DEFAULT_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
