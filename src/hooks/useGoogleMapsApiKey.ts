// Public client-side Google Maps browser key fallback (restrict by HTTP referrer & APIs in Google Cloud Console).
const FALLBACK_GOOGLE_MAPS_API_KEY = 'AIzaSyDZvFIUh6XmU4ERzVR7GzY0kBg_ZDjeFqk';

function sanitizeKey(raw: string | undefined): string {
  const val = (raw ?? '').trim();
  if (!val || val === 'MY_GOOGLE_MAPS_API_KEY' || val === 'MY_GOOGLE_MAPS_PLATFORM_KEY') {
    return '';
  }
  return val;
}

function getBuildTimeMapsKey(): string {
  const platformKey =
    typeof process !== 'undefined' ? sanitizeKey(process.env?.GOOGLE_MAPS_PLATFORM_KEY) : '';
  if (platformKey) return platformKey;
  return sanitizeKey(import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined);
}

export type MapsKeyErrorReason = 'missing_key' | 'backend_unavailable' | null;

export function useGoogleMapsApiKey(): {
  apiKey: string;
  loading: boolean;
  errorReason: MapsKeyErrorReason;
} {
  const apiKey = getBuildTimeMapsKey() || FALLBACK_GOOGLE_MAPS_API_KEY;
  return {
    apiKey,
    loading: false,
    errorReason: apiKey ? null : 'missing_key',
  };
}
