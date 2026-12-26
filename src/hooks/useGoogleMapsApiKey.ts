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

let runtimeKeyPromise: Promise<string> | null = null;
let cachedRuntimeKey: string | null = null;

async function fetchRuntimeMapsKey(): Promise<string> {
  if (cachedRuntimeKey !== null) return cachedRuntimeKey;
  if (!runtimeKeyPromise) {
    runtimeKeyPromise = fetch('/api/maps/config')
      .then(async (res) => {
        if (!res.ok) return '';
        const data = (await res.json()) as { apiKey?: unknown };
        return typeof data.apiKey === 'string' ? sanitizeKey(data.apiKey) : '';
      })
      .catch(() => '')
      .then((key) => {
        cachedRuntimeKey = key;
        return key;
      });
  }
  return runtimeKeyPromise;
}

export function useGoogleMapsApiKey(): { apiKey: string; loading: boolean } {
  const initialKey = getBuildTimeMapsKey() || cachedRuntimeKey || '';
  const [apiKey, setApiKey] = useState<string>(initialKey);
  const [loading, setLoading] = useState<boolean>(!initialKey);

  useEffect(() => {
    const syncKey = getBuildTimeMapsKey();
    if (syncKey) {
      setApiKey(syncKey);
      setLoading(false);
      return;
    }

    let cancelled = false;
    void fetchRuntimeMapsKey().then((runtimeKey) => {
      if (cancelled) return;
      setApiKey(runtimeKey);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return { apiKey, loading };
}
