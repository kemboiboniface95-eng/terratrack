/**
 * Standalone, isolated NSW Spatial Services add-on module.
 * Set `ENABLE_NSW_LAYERS` to `false` to turn off all NSW imagery & cadastre features instantly.
 */
export const ENABLE_NSW_LAYERS = true;

const NSW_IMAGERY_TILE_URL =
  'https://portal.spatial.nsw.gov.au/aid/tile/rest/services/NSWWebImagery/MapServer/tile/{z}/{y}/{x}';

const NSW_CADASTRE_QUERY_BASE =
  'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Cadastre/MapServer/9/query';

const CADASTRE_TIMEOUT_MS = 3000;

interface MapLayerState {
  dataLayer: google.maps.Data;
  dashedLines: google.maps.Polyline[];
  imageryOverlay: google.maps.ImageMapType | null;
  activeAbort: AbortController | null;
  controlContainer: HTMLElement;
  toggleButton: HTMLButtonElement;
  hdEnabled: boolean;
}

const mapStates = new WeakMap<google.maps.Map, MapLayerState>();

function isWithinNswBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -37.6 &&
    lat <= -28.1 &&
    lng >= 140.9 &&
    lng <= 153.7
  );
}

function getOrCreateDataLayer(map: google.maps.Map): google.maps.Data | null {
  try {
    const existing = mapStates.get(map);
    if (existing) {
      return existing.dataLayer;
    }
    const dataLayer = new google.maps.Data({ map });
    dataLayer.setStyle({
      strokeColor: '#38bdf8',
      strokeWeight: 2,
      strokeOpacity: 0,
      fillColor: '#38bdf8',
      fillOpacity: 0,
      clickable: false,
    });
    return dataLayer;
  } catch (err) {
    console.warn('[NSW Spatial] Unable to create cadastre Data layer:', err);
    return null;
  }
}

function clearBoundaryForMap(map: google.maps.Map): void {
  try {
    const state = mapStates.get(map);
    if (!state) return;

    const existingFeatures: google.maps.Data.Feature[] = [];
    state.dataLayer.forEach((feature) => {
      existingFeatures.push(feature);
    });
    existingFeatures.forEach((feature) => {
      state.dataLayer.remove(feature);
    });

    state.dashedLines.forEach((line) => {
      try {
        line.setMap(null);
      } catch (err) {
        console.warn('[NSW Spatial] Failed to remove dashed line:', err);
      }
    });
    state.dashedLines = [];
  } catch (err) {
    console.warn('[NSW Spatial] Failed to clear previous property boundary:', err);
  }
}

function extractRingsFromGeoJson(geojson: {
  features: Array<{
    geometry?: {
      type?: string;
      coordinates?: unknown;
    } | null;
  }>;
}): google.maps.LatLngLiteral[][] {
  const rings: google.maps.LatLngLiteral[][] = [];

  const pushLinearRing = (rawRing: unknown) => {
    if (!Array.isArray(rawRing)) return;
    const path: google.maps.LatLngLiteral[] = [];
    for (const pt of rawRing) {
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        path.push({ lat: pt[1], lng: pt[0] });
      }
    }
    if (path.length >= 2) {
      rings.push(path);
    }
  };

  for (const feature of geojson.features) {
    const geom = feature?.geometry;
    if (!geom || !geom.coordinates) continue;

    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      for (const ring of geom.coordinates) {
        pushLinearRing(ring);
      }
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const polygon of geom.coordinates) {
        if (!Array.isArray(polygon)) continue;
        for (const ring of polygon) {
          pushLinearRing(ring);
        }
      }
    }
  }

  return rings;
}

function createImageryOverlay(): google.maps.ImageMapType | null {
  try {
    return new google.maps.ImageMapType({
      name: 'HD NSW View',
      alt: 'NSW Spatial Services Aerial Imagery',
      tileSize: new google.maps.Size(256, 256),
      maxZoom: 21,
      minZoom: 0,
      opacity: 1,
      getTileUrl: (coord: google.maps.Point | null, zoom: number): string => {
        try {
          if (!coord || zoom < 0 || zoom > 21) return '';
          const maxCoord = Math.pow(2, zoom);
          if (coord.y < 0 || coord.y >= maxCoord) return '';
          const x = ((coord.x % maxCoord) + maxCoord) % maxCoord;
          return NSW_IMAGERY_TILE_URL.replace('{z}', String(zoom))
            .replace('{y}', String(coord.y))
            .replace('{x}', String(x));
        } catch (err) {
          console.warn('[NSW Spatial] Tile URL generation skipped:', err);
          return '';
        }
      },
    });
  } catch (err) {
    console.warn('[NSW Spatial] Failed to build ImageMapType overlay:', err);
    return null;
  }
}

function removeImageryOverlay(
  map: google.maps.Map,
  overlay: google.maps.ImageMapType | null
): void {
  try {
    if (!overlay) return;
    const overlays = map.overlayMapTypes;
    for (let i = overlays.getLength() - 1; i >= 0; i -= 1) {
      if (overlays.getAt(i) === overlay) {
        overlays.removeAt(i);
      }
    }
  } catch (err) {
    console.warn('[NSW Spatial] Failed to remove imagery overlay:', err);
  }
}

function applyToggleButtonStyle(button: HTMLButtonElement, active: boolean): void {
  button.setAttribute('aria-pressed', String(active));
  button.textContent = 'HD NSW View';
  button.style.padding = '6px 12px';
  button.style.borderRadius = '8px';
  button.style.fontSize = '12px';
  button.style.fontWeight = '600';
  button.style.lineHeight = '1.25';
  button.style.cursor = 'pointer';
  button.style.whiteSpace = 'nowrap';
  button.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
  button.style.transition = 'background-color 150ms ease, color 150ms ease, border-color 150ms ease';

  if (active) {
    button.style.backgroundColor = '#0ea5e9';
    button.style.color = '#020617';
    button.style.border = '1px solid #7dd3fc';
  } else {
    button.style.backgroundColor = 'rgba(11, 17, 23, 0.92)';
    button.style.color = '#e2e8f0';
    button.style.border = '1px solid #32445e';
  }
}

/**
 * Attaches the optional 'HD NSW View' imagery overlay toggle (TOP_RIGHT)
 * and isolated NSW Cadastre Data layer to an existing Google Map instance.
 * Safe no-op when ENABLE_NSW_LAYERS is false or if already initialized for the map.
 */
export function initNswSpatialLayer(map: google.maps.Map | null | undefined): void {
  if (!ENABLE_NSW_LAYERS || !map) {
    return;
  }

  try {
    if (mapStates.has(map)) {
      return;
    }

    const dataLayer = getOrCreateDataLayer(map);
    if (!dataLayer) {
      return;
    }

    const controlContainer = document.createElement('div');
    controlContainer.style.margin = '10px 10px 0 0';

    const toggleButton = document.createElement('button');
    toggleButton.type = 'button';
    applyToggleButtonStyle(toggleButton, false);
    controlContainer.appendChild(toggleButton);

    const state: MapLayerState = {
      dataLayer,
      dashedLines: [],
      imageryOverlay: null,
      activeAbort: null,
      controlContainer,
      toggleButton,
      hdEnabled: false,
    };

    toggleButton.addEventListener('click', () => {
      try {
        state.hdEnabled = !state.hdEnabled;
        if (state.hdEnabled) {
          if (!state.imageryOverlay) {
            state.imageryOverlay = createImageryOverlay();
          }
          if (state.imageryOverlay) {
            removeImageryOverlay(map, state.imageryOverlay);
            map.overlayMapTypes.push(state.imageryOverlay);
          }
        } else {
          removeImageryOverlay(map, state.imageryOverlay);
        }
        applyToggleButtonStyle(toggleButton, state.hdEnabled);
      } catch (err) {
        console.warn('[NSW Spatial] Failed to toggle HD NSW View:', err);
      }
    });

    map.controls[google.maps.ControlPosition.TOP_RIGHT].push(controlContainer);
    mapStates.set(map, state);
  } catch (err) {
    console.warn('[NSW Spatial] Initialization skipped due to error:', err);
  }
}

/**
 * Fetches and draws the NSW Cadastre property boundary as a non-clickable,
 * transparent dashed outline guide when the selected coordinates fall within NSW.
 * Always clears any previous boundary first and fails silently via console.warn.
 */
export async function showNswPropertyBoundary(
  map: google.maps.Map | null | undefined,
  lat: number,
  lng: number
): Promise<void> {
  if (!ENABLE_NSW_LAYERS || !map) {
    return;
  }

  try {
    if (!mapStates.has(map)) {
      initNswSpatialLayer(map);
    }

    const state = mapStates.get(map);
    if (!state) {
      return;
    }

    // Cancel any previous in-flight boundary fetch
    if (state.activeAbort) {
      state.activeAbort.abort();
      state.activeAbort = null;
    }

    // Clear previous boundary immediately; exit early if outside NSW
    clearBoundaryForMap(map);
    if (!isWithinNswBounds(lat, lng)) {
      return;
    }

    const controller = new AbortController();
    state.activeAbort = controller;
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, CADASTRE_TIMEOUT_MS);

    try {
      const url = `${NSW_CADASTRE_QUERY_BASE}?geometry=${encodeURIComponent(
        `${lng},${lat}`
      )}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&outSR=4326&f=geojson`;

      const response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/geo+json, application/json' },
      });

      if (!response.ok) {
        console.warn('[NSW Spatial] Cadastre HTTP error:', response.status);
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      if (
        contentType &&
        !contentType.includes('json') &&
        !contentType.includes('geojson')
      ) {
        console.warn('[NSW Spatial] Unexpected cadastre content-type:', contentType);
        return;
      }

      const geojson: unknown = await response.json();
      if (
        !geojson ||
        typeof geojson !== 'object' ||
        (geojson as { type?: unknown }).type !== 'FeatureCollection' ||
        !Array.isArray((geojson as { features?: unknown }).features)
      ) {
        console.warn('[NSW Spatial] Malformed cadastre GeoJSON response');
        return;
      }

      // Skip if superseded by a newer request or timed out
      if (controller.signal.aborted || state.activeAbort !== controller) {
        return;
      }

      const typedGeoJson = geojson as {
        type: 'FeatureCollection';
        features: Array<{
          geometry?: {
            type?: string;
            coordinates?: unknown;
          } | null;
        }>;
      };

      if (typedGeoJson.features.length === 0) {
        return;
      }

      // Store geometry on dedicated isolated Data layer (transparent & non-clickable)
      state.dataLayer.addGeoJson(geojson);

      // Render crisp dashed border outline strictly as a non-clickable visual guide
      const rings = extractRingsFromGeoJson(typedGeoJson);
      const dashSymbol: google.maps.Symbol = {
        path: 'M 0,-1 0,1',
        strokeColor: '#38bdf8',
        strokeOpacity: 0.95,
        strokeWeight: 2,
        scale: 3,
      };

      state.dashedLines = rings.map(
        (path) =>
          new google.maps.Polyline({
            map,
            path,
            strokeOpacity: 0,
            clickable: false,
            zIndex: 1,
            icons: [
              {
                icon: dashSymbol,
                offset: '0',
                repeat: '12px',
              },
            ],
          })
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        console.warn('[NSW Spatial] Cadastre fetch timed out (3s) or was cancelled');
      } else {
        console.warn('[NSW Spatial] Cadastre fetch failed:', err);
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (state.activeAbort === controller) {
        state.activeAbort = null;
      }
    }
  } catch (err) {
    console.warn('[NSW Spatial] showNswPropertyBoundary failed:', err);
  }
}
