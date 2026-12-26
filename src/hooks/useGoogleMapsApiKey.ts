import { useEffect, useState } from 'react';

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

interface RuntimeKeyResult {
  apiKey: string;
  errorReason: MapsKeyErrorReason;
}

let runtimeKeyPromise: Promise<RuntimeKeyResult> | null = null;
let cachedRuntimeResult: RuntimeKeyResult | null = null;

async function fetchRuntimeMapsKey(): Promise<RuntimeKeyResult> {
  if (cachedRuntimeResult !== null) return cachedRuntimeResult;
  if (!runtimeKeyPromise) {
    runtimeKeyPromise = fetch('/api/maps/config', {
      headers: { Accept: 'application/json' },
    })
      .then(async (res): Promise<RuntimeKeyResult> => {
        if (!res.ok) {
          return { apiKey: '', errorReason: 'backend_unavailable' };
        }
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          return { apiKey: '', errorReason: 'backend_unavailable' };
        }
        const data = (await res.json()) as { apiKey?: unknown };
        const key = typeof data.apiKey === 'string' ? sanitizeKey(data.apiKey) : '';
        return {
          apiKey: key,
          errorReason: key ? null : 'missing_key',
        };
      })
      .catch((): RuntimeKeyResult => ({
        apiKey: '',
        errorReason: 'backend_unavailable',
      }))
      .then((result) => {
        cachedRuntimeResult = result;
        return result;
      });
  }
  return runtimeKeyPromise;
}

export function useGoogleMapsApiKey(): {
  apiKey: string;
  loading: boolean;
  errorReason: MapsKeyErrorReason;
} {
  const buildKey = getBuildTimeMapsKey();
  const initialKey = buildKey || cachedRuntimeResult?.apiKey || '';
  const initialError = buildKey ? null : cachedRuntimeResult?.errorReason ?? null;
  const [apiKey, setApiKey] = useState<string>(initialKey);
  const [loading, setLoading] = useState<boolean>(!initialKey && initialError === null);
  const [errorReason, setErrorReason] = useState<MapsKeyErrorReason>(initialError);

  useEffect(() => {
    const syncKey = getBuildTimeMapsKey();
    if (syncKey) {
      setApiKey(syncKey);
      setErrorReason(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    void fetchRuntimeMapsKey().then((result) => {
      if (cancelled) return;
      setApiKey(result.apiKey);
      setErrorReason(result.errorReason);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return { apiKey, loading, errorReason };
}
