import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  ControlPosition,
  Map as GoogleMap,
  MapControl,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  Crosshair,
  FileText,
  Hammer,
  Hand,
  MapPin,
  Pentagon,
  Search,
  Sprout,
  Trash2,
  Trees,
  Undo2,
  X,
} from 'lucide-react';
import { ClientQuoteModal } from './ClientQuoteModal';
import { useGoogleMapsApiKey } from '../hooks/useGoogleMapsApiKey';
import {
  initNswSpatialLayer,
  showNswPropertyBoundary,
} from '../modules/nswSpatialLayer';
import type {
  DrawnPolygonSummary,
  JobCategory,
  LeadQuotePrefill,
  QuoteAddOn,
  SavedQuote,
} from '../types';
import {
  formatAUD,
  formatCurrency,
  getCategoryLabel,
  getTodayStr,
} from '../utils/schedule';

interface AerialQuotingProps {
  quotes: SavedQuote[];
  companyName: string;
  leadPrefill?: LeadQuotePrefill | null;
  onConsumeLeadPrefill?: () => void;
  onSaveAndDispatch: (quote: SavedQuote) => void;
  onUpdateQuoteStatus: (id: string, status: SavedQuote['status']) => void;
  onApproveQuote: (quote: SavedQuote) => void;
  onDeleteQuote: (id: string) => void;
  onConvertToJob: (quote: SavedQuote) => void;
}

type MapDrawMode = 'polygon' | 'pan';
type MapTypeOption = 'satellite' | 'hybrid' | 'roadmap';

const DEFAULT_CENTER = { lat: -33.8688, lng: 151.2093 };
const DEFAULT_ZOOM = 18;
const GST_RATE = 0.1;

const TRADE_CONFIG: Record<
  JobCategory,
  { label: string; shortLabel: string; defaultRate: number; color: string; icon: typeof Trees }
> = {
  tree: {
    label: 'Tree Removal',
    shortLabel: 'Tree Removal',
    defaultRate: 28,
    color: '#22c55e',
    icon: Trees,
  },
  demolition: {
    label: 'Demolition',
    shortLabel: 'Demolition',
    defaultRate: 65,
    color: '#f59e0b',
    icon: Hammer,
  },
  landscaping: {
    label: 'Landscaping',
    shortLabel: 'Landscaping',
    defaultRate: 42,
    color: '#10b981',
    icon: Sprout,
  },
};

const INITIAL_ADDONS: QuoteAddOn[] = [
  { key: 'stump_grinding', label: 'Stump Grinding', price: 450, selected: false },
  { key: 'asbestos_clearance', label: 'Asbestos Clearance', price: 1250, selected: false },
  { key: 'soil_mulch', label: 'Soil/Mulch Supply', price: 680, selected: false },
];

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

interface AddressSuggestionItem {
  id: string;
  primaryText: string;
  secondaryText: string;
  prediction: google.maps.places.PlacePrediction;
}

interface SatelliteMapCanvasProps {
  trade: JobCategory;
  drawMode: MapDrawMode;
  onDrawModeChange: (mode: MapDrawMode) => void;
  polygons: DrawnPolygonSummary[];
  onPolygonsChange: React.Dispatch<React.SetStateAction<DrawnPolygonSummary[]>>;
  onSelectAddress: (address: string, label?: string) => void;
  focusRequest: { id: string; nonce: number } | null;
  addressPrefill: { address: string; nonce: number } | null;
}

function SatelliteMapCanvas({
  trade,
  drawMode,
  onDrawModeChange,
  polygons,
  onPolygonsChange,
  onSelectAddress,
  focusRequest,
  addressPrefill,
}: SatelliteMapCanvasProps) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const markerLib = useMapsLibrary('marker');
  const placesLib = useMapsLibrary('places');

  const [mapTypeId, setMapTypeId] = useState<MapTypeOption>('satellite');
  const [draftCount, setDraftCount] = useState(0);
  const [draftAreaSqM, setDraftAreaSqM] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<AddressSuggestionItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef('');
  const sitePinRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);

  // Refs for imperative drawing overlays (never store SDK instances in useState)
  const drawModeRef = useRef<MapDrawMode>(drawMode);
  const tradeRef = useRef<JobCategory>(trade);
  const geometryRef = useRef(geometryLib);
  const markerLibRef = useRef(markerLib);
  const onPolygonsChangeRef = useRef(onPolygonsChange);
  const onDrawModeChangeRef = useRef(onDrawModeChange);

  const draftPathRef = useRef<google.maps.LatLng[]>([]);
  const draftPolyRef = useRef<google.maps.Polygon | null>(null);
  const draftLineRef = useRef<google.maps.Polyline | null>(null);
  const firstVertexRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const completedPolysRef = useRef<Record<string, google.maps.Polygon>>({});
  const completedListenersRef = useRef<Record<string, google.maps.MapsEventListener[]>>({});

  useEffect(() => {
    drawModeRef.current = drawMode;
    if (map) {
      map.setOptions({
        draggableCursor: drawMode === 'polygon' ? 'crosshair' : null,
      });
    }
  }, [drawMode, map]);

  useEffect(() => {
    if (map) {
      initNswSpatialLayer(map);
    }
  }, [map]);

  useEffect(() => {
    tradeRef.current = trade;
    const color = TRADE_CONFIG[trade].color;
    if (draftPolyRef.current) {
      draftPolyRef.current.setOptions({ fillColor: color, strokeColor: color });
    }
    if (draftLineRef.current) {
      draftLineRef.current.setOptions({ strokeColor: color });
    }
  }, [trade]);

  useEffect(() => {
    geometryRef.current = geometryLib;
  }, [geometryLib]);

  useEffect(() => {
    markerLibRef.current = markerLib;
  }, [markerLib]);

  useEffect(() => {
    onPolygonsChangeRef.current = onPolygonsChange;
  }, [onPolygonsChange]);

  useEffect(() => {
    onDrawModeChangeRef.current = onDrawModeChange;
  }, [onDrawModeChange]);

  const computePathAreaSqM = useCallback((path: google.maps.LatLng[] | google.maps.MVCArray<google.maps.LatLng>): number => {
    const geom = geometryRef.current?.spherical ?? google.maps.geometry?.spherical;
    if (!geom?.computeArea) return 0;
    const len = Array.isArray(path) ? path.length : path.getLength();
    if (len < 3) return 0;
    return Math.round(geom.computeArea(path) * 10) / 10;
  }, []);

  const clearDraftOverlays = useCallback(() => {
    if (draftPolyRef.current) {
      draftPolyRef.current.setMap(null);
      draftPolyRef.current = null;
    }
    if (draftLineRef.current) {
      draftLineRef.current.setMap(null);
      draftLineRef.current = null;
    }
    if (firstVertexRef.current) {
      google.maps.event.clearInstanceListeners(firstVertexRef.current);
      firstVertexRef.current.map = null;
      firstVertexRef.current = null;
    }
    draftPathRef.current = [];
    setDraftCount(0);
    setDraftAreaSqM(0);
  }, []);

  const attachPolygonEditListeners = useCallback(
    (id: string, poly: google.maps.Polygon) => {
      const mvcPath = poly.getPath();
      const syncEdit = () => {
        const coords: { lat: number; lng: number }[] = [];
        for (let i = 0; i < mvcPath.getLength(); i++) {
          const p = mvcPath.getAt(i);
          coords.push({ lat: p.lat(), lng: p.lng() });
        }
        const area = computePathAreaSqM(mvcPath);
        onPolygonsChangeRef.current((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, areaSqM: area, vertexCount: coords.length, path: coords }
              : item
          )
        );
      };

      completedListenersRef.current[id] = [
        mvcPath.addListener('set_at', syncEdit),
        mvcPath.addListener('insert_at', syncEdit),
        mvcPath.addListener('remove_at', syncEdit),
      ];
    },
    [computePathAreaSqM]
  );

  const finalizeDraft = useCallback(() => {
    if (!map || draftPathRef.current.length < 3) return;
    const pts = [...draftPathRef.current];
    const color = TRADE_CONFIG[tradeRef.current].color;
    const id = `poly-${Date.now()}`;
    const areaSqM = computePathAreaSqM(pts);
    const coords = pts.map((p) => ({ lat: p.lat(), lng: p.lng() }));

    const poly = new google.maps.Polygon({
      map,
      paths: pts,
      fillColor: color,
      fillOpacity: 0.28,
      strokeColor: color,
      strokeWeight: 2.5,
      editable: true,
      draggable: false,
      clickable: true,
      zIndex: 20,
    });

    completedPolysRef.current[id] = poly;
    attachPolygonEditListeners(id, poly);

    onPolygonsChangeRef.current((prev) => [
      ...prev,
      {
        id,
        label: `${TRADE_CONFIG[tradeRef.current].shortLabel} Zone #${prev.length + 1}`,
        areaSqM,
        vertexCount: coords.length,
        path: coords,
      },
    ]);

    clearDraftOverlays();
  }, [map, attachPolygonEditListeners, clearDraftOverlays, computePathAreaSqM]);

  const handleUndoVertex = useCallback(() => {
    if (draftPathRef.current.length === 0) return;
    const next = draftPathRef.current.slice(0, -1);
    if (next.length === 0) {
      clearDraftOverlays();
      return;
    }
    draftPathRef.current = next;
    draftPolyRef.current?.setPath(next);
    draftLineRef.current?.setPath(next);
    setDraftCount(next.length);
    setDraftAreaSqM(computePathAreaSqM(next));
  }, [clearDraftOverlays, computePathAreaSqM]);

  // Remove imperative polygon overlays when deleted from React state
  useEffect(() => {
    const activeIds = new Set(polygons.map((p) => p.id));
    Object.keys(completedPolysRef.current).forEach((id) => {
      if (!activeIds.has(id)) {
        completedListenersRef.current[id]?.forEach((l) => l.remove());
        delete completedListenersRef.current[id];
        completedPolysRef.current[id]?.setMap(null);
        delete completedPolysRef.current[id];
      }
    });
  }, [polygons]);

  // Fit bounds when user clicks "Focus" on a polygon row
  useEffect(() => {
    if (!map || !focusRequest) return;
    const poly = completedPolysRef.current[focusRequest.id];
    if (!poly) return;
    const bounds = new google.maps.LatLngBounds();
    const path = poly.getPath();
    for (let i = 0; i < path.getLength(); i++) {
      bounds.extend(path.getAt(i));
    }
    map.fitBounds(bounds, 70);
  }, [map, focusRequest]);

  // Keyboard shortcuts: Escape cancels draft, Enter closes polygon
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && draftPathRef.current.length > 0) {
        clearDraftOverlays();
      } else if (e.key === 'Enter' && draftPathRef.current.length >= 3) {
        finalizeDraft();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearDraftOverlays, finalizeDraft]);

  // Attach map click / mousemove / dblclick drawing listeners
  useEffect(() => {
    if (!map) return;

    const placeFirstVertexMarker = (position: google.maps.LatLng) => {
      const AdvancedMarker =
        markerLibRef.current?.AdvancedMarkerElement ??
        google.maps.marker?.AdvancedMarkerElement;
      if (!AdvancedMarker) return;

      const dot = document.createElement('div');
      dot.style.width = '14px';
      dot.style.height = '14px';
      dot.style.borderRadius = '9999px';
      dot.style.backgroundColor = '#fbbf24';
      dot.style.border = '2px solid #0b1117';
      dot.style.boxShadow = '0 0 0 3px rgba(251, 191, 36, 0.35)';
      dot.style.cursor = 'pointer';
      dot.title = 'Click to close polygon';

      const marker = new AdvancedMarker({
        map,
        position,
        zIndex: 1000,
      });
      marker.append(dot);
      dot.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (drawModeRef.current === 'polygon' && draftPathRef.current.length >= 3) {
          finalizeDraft();
        }
      });

      firstVertexRef.current = marker;
    };

    const handleClick = (event: google.maps.MapMouseEvent) => {
      if (!event.latLng || drawModeRef.current !== 'polygon') return;

      const pt = event.latLng;
      const color = TRADE_CONFIG[tradeRef.current].color;

      if (draftPathRef.current.length === 0) {
        draftPathRef.current = [pt];
        draftPolyRef.current = new google.maps.Polygon({
          map,
          paths: [pt],
          fillColor: color,
          fillOpacity: 0.2,
          strokeColor: color,
          strokeWeight: 2,
          strokeOpacity: 0.9,
          clickable: false,
          zIndex: 15,
        });
        draftLineRef.current = new google.maps.Polyline({
          map,
          path: [pt],
          strokeColor: '#fbbf24',
          strokeWeight: 2,
          strokeOpacity: 0.9,
          clickable: false,
          zIndex: 16,
        });
        placeFirstVertexMarker(pt);
        setDraftCount(1);
        setDraftAreaSqM(0);
        return;
      }

      // Close if clicking close to the starting point (within ~3m at high zoom)
      const first = draftPathRef.current[0];
      const geom = geometryRef.current?.spherical ?? google.maps.geometry?.spherical;
      if (
        draftPathRef.current.length >= 3 &&
        geom?.computeDistanceBetween &&
        geom.computeDistanceBetween(first, pt) < 2.5
      ) {
        finalizeDraft();
        return;
      }

      const next = [...draftPathRef.current, pt];
      draftPathRef.current = next;
      draftPolyRef.current?.setPath(next);
      draftLineRef.current?.setPath(next);
      setDraftCount(next.length);
      setDraftAreaSqM(computePathAreaSqM(next));
    };

    const handleMouseMove = (event: google.maps.MapMouseEvent) => {
      if (!event.latLng || drawModeRef.current !== 'polygon') return;
      if (draftPathRef.current.length === 0) return;

      const preview = [...draftPathRef.current, event.latLng];
      draftPolyRef.current?.setPath(preview);
      draftLineRef.current?.setPath(preview);
      if (preview.length >= 3) {
        setDraftAreaSqM(computePathAreaSqM(preview));
      }
    };

    const handleDblClick = (event: google.maps.MapMouseEvent) => {
      if (drawModeRef.current !== 'polygon') return;
      event.domEvent?.preventDefault?.();
      event.domEvent?.stopPropagation?.();
      if (draftPathRef.current.length >= 3) {
        finalizeDraft();
      }
    };

    const cListener = map.addListener('click', handleClick);
    const mListener = map.addListener('mousemove', handleMouseMove);
    const dListener = map.addListener('dblclick', handleDblClick);

    return () => {
      google.maps.event.removeListener(cListener);
      google.maps.event.removeListener(mListener);
      google.maps.event.removeListener(dListener);
    };
  }, [map, finalizeDraft, computePathAreaSqM]);

  // Clean up all imperative map overlays on unmount
  useEffect(() => {
    const polysMap = completedPolysRef.current;
    const listenersMap = completedListenersRef.current;
    return () => {
      clearDraftOverlays();
      Object.keys(polysMap).forEach((id) => {
        listenersMap[id]?.forEach((l) => l.remove());
        polysMap[id]?.setMap(null);
      });
      if (sitePinRef.current) {
        sitePinRef.current.map = null;
        sitePinRef.current = null;
      }
    };
  }, [clearDraftOverlays]);

  // Debounced Places API (New) AutocompleteSuggestion address search
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    if (trimmed === lastFetchedQueryRef.current) return;

    const timer = window.setTimeout(async () => {
      try {
        lastFetchedQueryRef.current = trimmed;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ['au'],
          });

        const items: AddressSuggestionItem[] = raw
          .filter((s): s is typeof s & { placePrediction: google.maps.places.PlacePrediction } =>
            Boolean(s.placePrediction)
          )
          .slice(0, 5)
          .map((s) => ({
            id: s.placePrediction.placeId,
            primaryText:
              s.placePrediction.mainText?.text ?? s.placePrediction.text.text,
            secondaryText: s.placePrediction.secondaryText?.text ?? '',
            prediction: s.placePrediction,
          }));

        setSuggestions(items);
        setSearchError(null);
        setSearchOpen(true);
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Address search quota reached. Pan the satellite map manually.');
        } else {
          setSearchError('Address search unavailable right now. Pan the map directly.');
        }
        setSuggestions([]);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchInput, placesLib]);

  const handleChooseSuggestion = async (item: AddressSuggestionItem) => {
    setSearchOpen(false);
    setSearchInput(`${item.primaryText}${item.secondaryText ? `, ${item.secondaryText}` : ''}`);
    lastFetchedQueryRef.current = `${item.primaryText}${item.secondaryText ? `, ${item.secondaryText}` : ''}`;

    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'displayName'],
      });
      sessionTokenRef.current = null;

      const loc = place.location;
      if (map && loc) {
        map.panTo(loc);
        map.setZoom(19);
        const AdvancedMarker =
          markerLibRef.current?.AdvancedMarkerElement ??
          google.maps.marker?.AdvancedMarkerElement;
        if (AdvancedMarker) {
          if (sitePinRef.current) sitePinRef.current.map = null;
          const pin = new google.maps.marker.PinElement({
            background: '#f59e0b',
            borderColor: '#0b1117',
            glyphColor: '#0b1117',
          });
          const marker = new AdvancedMarker({
            map,
            position: loc,
            title: place.formattedAddress ?? item.primaryText,
          });
          marker.append(pin);
          sitePinRef.current = marker;
        }
      }

      if (map && loc) {
        void showNswPropertyBoundary(map, loc.lat(), loc.lng());
      }

      onSelectAddress(
        place.formattedAddress ?? item.primaryText,
        place.displayName ?? item.primaryText
      );
      setSearchError(null);
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Unable to load property coordinates for that address.');
    }
  };

  // Auto-geocode and pin an incoming address from the Job Leads tab
  const handledPrefillNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!addressPrefill || !addressPrefill.address.trim()) return;
    if (handledPrefillNonceRef.current === addressPrefill.nonce) return;

    // Immediately populate the search box even before Maps libraries finish loading
    setSearchInput(addressPrefill.address);
    lastFetchedQueryRef.current = addressPrefill.address;
    setSearchOpen(false);
    setSearchError(null);

    if (!map || !placesLib) return;
    handledPrefillNonceRef.current = addressPrefill.nonce;

    let cancelled = false;
    (async () => {
      try {
        const token = new placesLib.AutocompleteSessionToken();
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: addressPrefill.address,
            sessionToken: token,
            includedRegionCodes: ['au'],
          });
        if (cancelled) return;
        const first = raw.find((s) => Boolean(s.placePrediction))?.placePrediction;
        if (!first) {
          setSearchError(
            'Could not auto-locate that exact address — pick a suggestion or pan the satellite map.'
          );
          return;
        }
        const place = first.toPlace();
        await place.fetchFields({
          fields: ['location', 'formattedAddress', 'displayName'],
        });
        if (cancelled) return;

        if (place.location) {
          map.panTo(place.location);
          map.setZoom(19);
          const AdvancedMarker =
            markerLibRef.current?.AdvancedMarkerElement ??
            google.maps.marker?.AdvancedMarkerElement;
          if (AdvancedMarker) {
            if (sitePinRef.current) sitePinRef.current.map = null;
            const pin = new google.maps.marker.PinElement({
              background: '#f59e0b',
              borderColor: '#0b1117',
              glyphColor: '#0b1117',
            });
            const marker = new AdvancedMarker({
              map,
              position: place.location,
              title: place.formattedAddress ?? addressPrefill.address,
            });
            marker.append(pin);
            sitePinRef.current = marker;
          }
        }
        if (place.location) {
          void showNswPropertyBoundary(map, place.location.lat(), place.location.lng());
        }
        if (place.formattedAddress) {
          setSearchInput(place.formattedAddress);
          lastFetchedQueryRef.current = place.formattedAddress;
          onSelectAddress(place.formattedAddress, place.displayName ?? undefined);
        }
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Address search quota reached. Pan the satellite map manually.');
        } else {
          setSearchError('Could not auto-center on that address — use the search box to refine.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [addressPrefill, map, placesLib, onSelectAddress]);

  return (
    <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden min-w-0 max-w-full">
      {/* Top Toolbar: Address Search + Map Type + Drawing Controls */}
      <div className="px-3 sm:px-4 py-3 border-b border-[#233043] bg-[#0f1722] flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
        {/* Address Search */}
        <div className="relative flex-1 min-w-0 w-full 2xl:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onFocus={() => suggestions.length > 0 && setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
            placeholder="Search property address (AU)..."
            aria-label="Search property address"
            className="w-full pl-9 pr-8 py-2 text-xs rounded-lg bg-[#0b1117] border border-[#2a394f] text-slate-100 placeholder:text-slate-500 focus:border-amber-500"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSuggestions([]);
                lastFetchedQueryRef.current = '';
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {searchOpen && suggestions.length > 0 && (
            <ul className="absolute z-40 mt-1.5 w-full rounded-lg bg-[#131c29] border border-[#32445e] shadow-2xl overflow-hidden divide-y divide-[#1f2b3d]">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseDown={() => handleChooseSuggestion(item)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-[#182334] transition-colors flex items-start gap-2.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-100 truncate">
                        {item.primaryText}
                      </p>
                      {item.secondaryText && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.secondaryText}
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchError && (
            <p className="text-[11px] text-amber-400 mt-1">{searchError}</p>
          )}
        </div>

        {/* Drawing & Map Mode Switches */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-0.5 bg-[#0b1117] border border-[#2a394f] rounded-lg">
            <button
              type="button"
              onClick={() => onDrawModeChange('polygon')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                drawMode === 'polygon'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Pentagon className="w-3.5 h-3.5" />
              Draw Polygon
            </button>
            <button
              type="button"
              onClick={() => {
                if (draftPathRef.current.length > 0) clearDraftOverlays();
                onDrawModeChange('pan');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                drawMode === 'pan'
                  ? 'bg-[#233043] text-slate-100'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              Pan / Edit
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 bg-[#0b1117] border border-[#2a394f] rounded-lg">
            {(
              [
                { id: 'satellite', label: 'Satellite' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'roadmap', label: 'Map' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapTypeId(opt.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  mapTypeId === opt.id
                    ? 'bg-[#233043] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Drawing instruction / live action strip */}
      <div className="px-4 py-2 bg-[#0c131d] border-b border-[#233043] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-300">
          {drawMode === 'polygon'
            ? draftCount === 0
              ? 'Click corners on the satellite map to trace a property, canopy, or demolition footprint.'
              : `${draftCount} points placed · Double-click, press Enter, or click the amber start dot to finish.`
            : 'Drag the map to pan, or drag polygon vertices directly to fine-tune the m² area.'}
        </span>

        {draftCount > 0 && (
          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-amber-400 font-semibold">
              Preview: {draftAreaSqM.toLocaleString('en-AU', { maximumFractionDigits: 1 })} m²
            </span>
            <button
              type="button"
              onClick={handleUndoVertex}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#182334] text-slate-200 hover:bg-[#233043] whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
            <button
              type="button"
              onClick={finalizeDraft}
              disabled={draftCount < 3}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-green-600 hover:bg-green-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold whitespace-nowrap"
            >
              <Check className="w-3 h-3" />
              Finish Polygon
            </button>
          </div>
        )}
      </div>

      {/* Live Satellite Google Map Container — explicit height prevents collapse (CF2) */}
      <div className="relative h-[500px] xl:h-[560px] w-full bg-[#0b1117]">
        <GoogleMap
          mapTypeId={mapTypeId}
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={DEFAULT_ZOOM}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          disableDoubleClickZoom={drawMode === 'polygon'}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          tilt={0}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <MapControl position={ControlPosition.BOTTOM_LEFT}>
            <div className="m-3 px-3 py-2 rounded-lg bg-[#0b1117]/90 border border-[#32445e] text-xs text-slate-200 flex items-center gap-3 shadow-lg">
              <span>
                Mode:{' '}
                <strong className="text-amber-400">
                  {drawMode === 'polygon' ? 'Drawing Polygon' : 'Pan & Edit'}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono tabular-nums text-green-400 font-semibold">
                {polygons
                  .reduce((s, p) => s + p.areaSqM, 0)
                  .toLocaleString('en-AU', { maximumFractionDigits: 1 })}{' '}
                m² total
              </span>
            </div>
          </MapControl>
        </GoogleMap>
      </div>
    </div>
  );
}

export function AerialQuoting({
  quotes,
  companyName,
  leadPrefill,
  onConsumeLeadPrefill,
  onSaveAndDispatch,
  onUpdateQuoteStatus,
  onApproveQuote,
  onDeleteQuote,
  onConvertToJob,
}: AerialQuotingProps) {
  const {
    apiKey: mapsApiKey,
    loading: mapsKeyLoading,
    errorReason: mapsKeyError,
  } = useGoogleMapsApiKey();
  const [previewQuote, setPreviewQuote] = useState<SavedQuote | null>(null);
  const [trade, setTrade] = useState<JobCategory>('tree');
  const [drawMode, setDrawMode] = useState<MapDrawMode>('polygon');
  const [polygons, setPolygons] = useState<DrawnPolygonSummary[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [addressPrefill, setAddressPrefill] = useState<{ address: string; nonce: number } | null>(null);
  const [activeLeadBanner, setActiveLeadBanner] = useState<{ leadCode: string; clientName: string; address: string } | null>(null);

  const [manualAreaSqM, setManualAreaSqM] = useState<number | null>(null);
  const [ratePerSqM, setRatePerSqM] = useState<number>(TRADE_CONFIG.tree.defaultRate);
  const [addOns, setAddOns] = useState<QuoteAddOn[]>(INITIAL_ADDONS);

  const [quoteTitle, setQuoteTitle] = useState('Satellite Site Estimate');
  const [clientName, setClientName] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Auto-load homeowner lead details when arriving from Job Leads -> "Quote on Satellite Map"
  useEffect(() => {
    if (!leadPrefill) return;
    setTrade(leadPrefill.category);
    setRatePerSqM(TRADE_CONFIG[leadPrefill.category].defaultRate);
    setQuoteTitle(leadPrefill.title);
    setClientName(leadPrefill.clientName);
    setAddress(leadPrefill.address);
    setNotes(leadPrefill.notes);
    setFormError(null);
    setAddressPrefill({ address: leadPrefill.address, nonce: leadPrefill.nonce });
    setActiveLeadBanner({
      leadCode: leadPrefill.leadCode,
      clientName: leadPrefill.clientName,
      address: leadPrefill.address,
    });
    onConsumeLeadPrefill?.();
  }, [leadPrefill, onConsumeLeadPrefill]);

  const drawnTotalSqM = useMemo(
    () => Math.round(polygons.reduce((sum, p) => sum + p.areaSqM, 0) * 10) / 10,
    [polygons]
  );

  const activeAreaSqM = manualAreaSqM !== null ? manualAreaSqM : drawnTotalSqM;

  // Whenever polygons change, keep auto-filled area synced if user isn't overriding
  const handlePolygonsChange: React.Dispatch<React.SetStateAction<DrawnPolygonSummary[]>> = useCallback(
    (updater) => {
      setManualAreaSqM(null);
      setPolygons(updater);
    },
    []
  );

  const handleSelectTrade = (nextTrade: JobCategory) => {
    setTrade(nextTrade);
    setRatePerSqM(TRADE_CONFIG[nextTrade].defaultRate);
  };

  const handleToggleAddOn = (key: QuoteAddOn['key']) => {
    setAddOns((prev) =>
      prev.map((a) => (a.key === key ? { ...a, selected: !a.selected } : a))
    );
  };

  const handleUpdateAddOnPrice = (key: QuoteAddOn['key'], price: number) => {
    setAddOns((prev) =>
      prev.map((a) => (a.key === key ? { ...a, price: Math.max(0, price) } : a))
    );
  };

  const calc = useMemo(() => {
    const areaCost = activeAreaSqM * ratePerSqM;
    const addOnsTotal = addOns
      .filter((a) => a.selected)
      .reduce((sum, a) => sum + a.price, 0);
    const subtotalExGst = areaCost + addOnsTotal;
    const gstAmount = subtotalExGst * GST_RATE;
    const totalAud = subtotalExGst + gstAmount;
    const estimatedTons = Number(
      (
        activeAreaSqM *
          (trade === 'demolition' ? 0.055 : trade === 'tree' ? 0.018 : 0.025)
      ).toFixed(1)
    );
    return {
      areaCost,
      addOnsTotal,
      subtotalExGst,
      gstAmount,
      totalAud,
      estimatedTons,
    };
  }, [activeAreaSqM, ratePerSqM, addOns, trade]);

  const buildDraftQuote = (status: SavedQuote['status'] = 'sent'): SavedQuote => {
    const selectedAddOnNames = addOns
      .filter((a) => a.selected)
      .map((a) => a.label)
      .join(', ');

    return {
      id: `qt-${Date.now()}`,
      quoteCode: `QT-${Math.floor(890 + Math.random() * 109)}`,
      presetId: 'google-maps-satellite',
      clientName: clientName.trim() || 'New Site Client',
      address: address.trim() || 'Satellite pin location',
      title:
        quoteTitle.trim() ||
        `${TRADE_CONFIG[trade].label} — ${activeAreaSqM.toLocaleString('en-AU')} m²`,
      category: trade,
      shapes: [],
      subtotal: Math.round(calc.subtotalExGst * 100) / 100,
      mobilizationFee: 0,
      tippingFee: 0,
      marginPercent: 10,
      total: Math.round(calc.totalAud * 100) / 100,
      estimatedTons: Math.max(1, calc.estimatedTons),
      status,
      createdAt: getTodayStr(),
      notes: [
        `Aerial measurement: ${activeAreaSqM.toLocaleString('en-AU')} m² @ ${formatAUD(ratePerSqM)}/m².`,
        selectedAddOnNames ? `Add-ons: ${selectedAddOnNames}.` : '',
        `GST (10%): ${formatAUD(calc.gstAmount)} | Total: ${formatAUD(calc.totalAud)} AUD.`,
        notes.trim(),
      ]
        .filter(Boolean)
        .join(' '),
      areaSqM: activeAreaSqM,
      ratePerSqM,
      addOns: addOns.map((a) => ({ ...a })),
      gstAmount: Math.round(calc.gstAmount * 100) / 100,
      currency: 'AUD',
      polygons: polygons.map((p) => ({ ...p })),
    };
  };

  const handleSaveAndDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeAreaSqM <= 0) {
      setFormError('Draw a polygon on the satellite map (or enter an area in m²) first.');
      return;
    }
    setFormError(null);
    onSaveAndDispatch(buildDraftQuote('sent'));
  };

  const handleGenerateClientQuote = () => {
    if (activeAreaSqM <= 0) {
      setFormError('Draw a polygon on the satellite map (or enter an area in m²) first.');
      return;
    }
    setFormError(null);
    setPreviewQuote(buildDraftQuote('sent'));
  };

  return (
    <div className="space-y-6">
      {activeLeadBanner && (
        <div className="rounded-xl bg-[#0c2618] border border-green-700/70 px-4 py-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="w-4 h-4 text-green-400 shrink-0" />
            <p className="text-green-100 truncate">
              Loaded lead <strong className="font-mono">{activeLeadBanner.leadCode}</strong> for{' '}
              <strong>{activeLeadBanner.clientName}</strong> — {activeLeadBanner.address}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveLeadBanner(null)}
            aria-label="Dismiss lead banner"
            className="p-1 rounded text-green-300 hover:bg-green-900/40 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace: Google Maps Satellite Canvas + Quote Calculator Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px] gap-4 sm:gap-6 items-start min-w-0">
        {/* Left: Satellite Map + Drawn Polygons List */}
        <div className="space-y-4 min-w-0">
          {mapsApiKey ? (
            <APIProvider
              apiKey={mapsApiKey}
              libraries={['geometry', 'marker', 'places']}
              language="en"
              region="AU"
            >
              <SatelliteMapCanvas
                trade={trade}
                drawMode={drawMode}
                onDrawModeChange={setDrawMode}
                polygons={polygons}
                onPolygonsChange={handlePolygonsChange}
                onSelectAddress={(formattedAddress, label) => {
                  setAddress(formattedAddress);
                  if (label && (!quoteTitle || quoteTitle === 'Satellite Site Estimate')) {
                    setQuoteTitle(`${TRADE_CONFIG[trade].label} — ${label}`);
                  }
                }}
                focusRequest={focusRequest}
                addressPrefill={addressPrefill}
              />
            </APIProvider>
          ) : mapsKeyLoading ? (
            <div className="h-[500px] border border-[#233043] rounded-xl aerial-fallback-grid flex flex-col items-center justify-center p-8 text-center gap-3">
              <p className="text-sm font-medium text-slate-300">
                Loading Google Maps satellite view...
              </p>
            </div>
          ) : (
            <div className="h-[500px] border border-[#233043] rounded-xl aerial-fallback-grid flex flex-col items-center justify-center p-8 text-center gap-3">
              <AlertTriangle className="w-8 h-8 text-amber-400" />
              <h2 className="text-base font-bold text-slate-100">
                Google Maps API Key Required
              </h2>
              {mapsKeyError === 'backend_unavailable' ? (
                <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                  No Google Maps key was baked into this build and{' '}
                  <span className="font-mono text-amber-300">/api/maps/config</span> is unreachable
                  on this host. Add{' '}
                  <span className="font-mono text-amber-300">GOOGLE_MAPS_PLATFORM_KEY</span> (or{' '}
                  <span className="font-mono text-amber-300">VITE_GOOGLE_MAPS_API_KEY</span>) to
                  your deployment build secrets, or deploy the full app with its Express server.
                </p>
              ) : (
                <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                  Configure <span className="font-mono text-amber-300">GOOGLE_MAPS_PLATFORM_KEY</span>{' '}
                  (or <span className="font-mono text-amber-300">VITE_GOOGLE_MAPS_API_KEY</span>)
                  in your AI Studio Google Maps settings or Secrets panel to load live satellite imagery and polygon measurement.
                </p>
              )}
            </div>
          )}

          {/* Drawn Polygons Breakdown Table */}
          <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#233043] bg-[#0f1722] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <span>Measured Satellite Polygons</span>
                <span className="font-mono tabular-nums text-slate-400">
                  ({polygons.length})
                </span>
              </div>
              {polygons.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPolygons([]);
                    setManualAreaSqM(null);
                  }}
                  className="text-xs text-red-400 hover:text-red-300 transition-colors"
                >
                  Clear All
                </button>
              )}
            </div>

            {polygons.length === 0 ? (
              <p className="px-4 py-5 text-xs text-slate-400">
                No polygons drawn yet. Click points around a property, tree canopy, or demolition footprint on the satellite map to calculate its area in square meters (m²).
              </p>
            ) : (
              <div className="divide-y divide-[#1f2b3d]">
                {polygons.map((poly) => (
                  <div
                    key={poly.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#182334]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-100 truncate">
                        {poly.label}
                      </p>
                      <p className="text-slate-400 font-mono tabular-nums mt-0.5">
                        {poly.vertexCount} vertices · Editable on map
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-bold text-green-400">
                        {poly.areaSqM.toLocaleString('en-AU', {
                          maximumFractionDigits: 1,
                        })}{' '}
                        m²
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFocusRequest({ id: poly.id, nonce: Date.now() })
                        }
                        title="Zoom to polygon"
                        className="p-1.5 rounded bg-[#182334] text-slate-300 hover:text-amber-400 transition-colors"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPolygons((prev) => prev.filter((p) => p.id !== poly.id))
                        }
                        aria-label={`Remove ${poly.label}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-[#3f1116] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Quote Calculator Panel (AUD + 10% GST) */}
        <form
          onSubmit={handleSaveAndDispatch}
          className="min-w-0 border border-[#233043] rounded-xl bg-[#131c29] p-4 sm:p-5 space-y-5"
        >
          <div>
            <h2 className="text-base font-bold text-slate-100">
              Quote Calculator (AUD)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Auto-fills m² from satellite polygon drawing · Includes 10% GST
            </p>
          </div>

          {/* Trade Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Trade
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['tree', 'demolition', 'landscaping'] as JobCategory[]).map((cat) => {
                const cfg = TRADE_CONFIG[cat];
                const Icon = cfg.icon;
                const selected = trade === cat;
                const activeClasses =
                  cat === 'tree'
                    ? 'bg-[#0c2618] border-green-500 text-green-300'
                    : cat === 'demolition'
                    ? 'bg-[#2b1b06] border-amber-500 text-amber-300'
                    : 'bg-[#0c2623] border-emerald-400 text-emerald-300';
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectTrade(cat)}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                      selected
                        ? activeClasses
                        : 'bg-[#0f1722] border-[#233043] text-slate-300 hover:bg-[#182334]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">{cfg.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Client / Job Info */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="quote-title"
                className="block text-xs text-slate-400 mb-1"
              >
                Job Title
              </label>
              <input
                id="quote-title"
                type="text"
                value={quoteTitle}
                onChange={(e) => setQuoteTitle(e.target.value)}
                placeholder="e.g. Rear Canopy Reduction"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="quote-client"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Client Name
                </label>
                <input
                  id="quote-client"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Property owner / builder"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="quote-address"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Site Address
                </label>
                <input
                  id="quote-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Search on map or type"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Auto-filled Area (m²) & Rate per m² */}
          <div className="p-4 rounded-lg bg-[#0f1722] border border-[#233043] grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="quote-area"
                  className="text-xs font-medium text-slate-300"
                >
                  Area (m²)
                </label>
                {manualAreaSqM !== null && (
                  <button
                    type="button"
                    onClick={() => setManualAreaSqM(null)}
                    className="text-[10px] text-amber-400 hover:underline"
                  >
                    Use map
                  </button>
                )}
              </div>
              <input
                id="quote-area"
                type="number"
                min={0}
                step={0.1}
                value={activeAreaSqM}
                onChange={(e) =>
                  setManualAreaSqM(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 text-sm font-mono font-bold tabular-nums rounded-lg bg-[#0b1117] border border-green-600/50 text-green-300"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {manualAreaSqM !== null
                  ? `Manual (map: ${drawnTotalSqM} m²)`
                  : 'Auto-filled from polygon'}
              </p>
            </div>

            <div>
              <label
                htmlFor="quote-rate"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Rate (AUD / m²)
              </label>
              <input
                id="quote-rate"
                type="number"
                min={0}
                step={1}
                value={ratePerSqM}
                onChange={(e) =>
                  setRatePerSqM(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
              />
              <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                Base: {formatAUD(calc.areaCost)}
              </p>
            </div>
          </div>

          {/* Add-On Items */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-300">
              Add-on Items (ex. GST)
            </h3>
            <div className="space-y-2">
              {addOns.map((addon) => (
                <div
                  key={addon.key}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors ${
                    addon.selected
                      ? 'bg-[#182334] border-amber-500/60'
                      : 'bg-[#0f1722] border-[#233043]'
                  }`}
                >
                  <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={addon.selected}
                      onChange={() => handleToggleAddOn(addon.key)}
                      className="w-4 h-4 accent-amber-500 shrink-0"
                    />
                    <span className="text-xs font-medium text-slate-100 truncate">
                      {addon.label}
                    </span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-xs text-slate-400">$</span>
                    <input
                      type="number"
                      min={0}
                      step={25}
                      aria-label={`${addon.label} AUD price`}
                      value={addon.price}
                      onChange={(e) =>
                        handleUpdateAddOnPrice(
                          addon.key,
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-20 px-2 py-1 text-right text-xs font-mono tabular-nums rounded bg-[#0b1117] border border-[#233043] text-slate-100"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="quote-notes"
              className="block text-xs text-slate-400 mb-1"
            >
              Estimator Notes
            </label>
            <textarea
              id="quote-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Access width, overhead cables, tipper staging..."
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100 placeholder:text-slate-500 resize-none"
            />
          </div>

          {/* GST & Total AUD Summary */}
          <div className="pt-4 border-t border-[#233043] space-y-2 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>
                Area scope ({activeAreaSqM.toLocaleString('en-AU')} m² ×{' '}
                {formatAUD(ratePerSqM)})
              </span>
              <span className="font-mono tabular-nums">
                {formatAUD(calc.areaCost)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Selected add-ons</span>
              <span className="font-mono tabular-nums">
                {formatAUD(calc.addOnsTotal)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300 pt-1 border-t border-[#1f2b3d]">
              <span>Subtotal (ex. GST)</span>
              <span className="font-mono tabular-nums">
                {formatAUD(calc.subtotalExGst)}
              </span>
            </div>
            <div className="flex justify-between text-slate-200 font-medium">
              <span>GST (10%)</span>
              <span className="font-mono tabular-nums">
                {formatAUD(calc.gstAmount)}
              </span>
            </div>
            <div className="pt-3 border-t border-[#233043] flex items-baseline justify-between">
              <span className="text-sm font-bold text-slate-100">
                Total AUD
              </span>
              <span
                data-testid="quote-total-aud"
                className="text-2xl font-bold font-mono tabular-nums text-amber-400"
              >
                {formatAUD(calc.totalAud)}
              </span>
            </div>
          </div>

          {formError && (
            <p className="text-xs text-red-400 bg-[#3f1116] border border-red-500/60 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="w-4 h-4" />
              Save &amp; Send to Dispatch
            </button>
            <button
              type="button"
              onClick={handleGenerateClientQuote}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#182334] hover:bg-[#233043] border border-[#32445e] text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-green-400" />
              Generate Client Quote
            </button>
          </div>
        </form>
      </div>

      {/* Saved Aerial Quotes Table */}
      <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden min-w-0 max-w-full">
        <div className="px-4 sm:px-5 py-4 border-b border-[#233043] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Saved Aerial Quotes
            </h3>
            <p className="text-xs text-slate-400">
              Click Schedule to dispatch any saved estimate directly onto the crew timeline
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {quotes.length} quotes
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#233043] bg-[#0f1722] text-slate-400 font-medium">
                <th className="px-5 py-3">Quote</th>
                <th className="px-4 py-3">Client &amp; Site</th>
                <th className="px-4 py-3">Trade</th>
                <th className="px-4 py-3 text-right">Area</th>
                <th className="px-4 py-3 text-right">GST (10%)</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f2b3d]">
              {quotes.map((q) => (
                <tr
                  key={q.id}
                  className="hover:bg-[#182334]/70 transition-colors"
                >
                  <td className="px-5 py-3.5 font-mono text-amber-400 whitespace-nowrap">
                    {q.quoteCode}
                    <div className="text-slate-400 text-[11px] mt-0.5">
                      {q.createdAt}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-slate-100">{q.title}</p>
                    <p className="text-slate-400 mt-0.5">
                      {q.clientName} · {q.address}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">
                    {getCategoryLabel(q.category)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-green-400 whitespace-nowrap">
                    {q.areaSqM !== undefined
                      ? `${q.areaSqM.toLocaleString('en-AU')} m²`
                      : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {q.gstAmount !== undefined ? formatAUD(q.gstAmount) : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-100 font-semibold whitespace-nowrap">
                    {q.currency === 'AUD'
                      ? formatAUD(q.total)
                      : formatCurrency(q.total)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <select
                      aria-label={`Status for ${q.quoteCode}`}
                      value={q.status}
                      onChange={(e) =>
                        onUpdateQuoteStatus(
                          q.id,
                          e.target.value as SavedQuote['status']
                        )
                      }
                      className="px-2 py-1 rounded bg-[#0b1117] border border-[#233043] text-xs text-slate-200"
                    >
                      <option value="draft">Draft</option>
                      <option value="sent">Sent</option>
                      <option value="approved">Approved</option>
                    </select>
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewQuote(q)}
                        className="px-2.5 py-1.5 rounded-md bg-[#182334] hover:bg-[#233043] border border-[#32445e] text-slate-100 font-medium transition-colors"
                      >
                        Quote PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onConvertToJob(q)}
                        className="px-3 py-1.5 rounded-md bg-green-700 hover:bg-green-600 text-white font-medium transition-colors"
                      >
                        Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteQuote(q.id)}
                        aria-label={`Delete ${q.quoteCode}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-[#3f1116] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {quotes.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-400">
                    No saved quotes yet. Draw a polygon on the satellite map and click Save &amp; Send to Dispatch.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ClientQuoteModal
        open={Boolean(previewQuote)}
        quote={previewQuote}
        companyName={companyName}
        onClose={() => setPreviewQuote(null)}
        onApproveQuote={(q) => {
          onApproveQuote(q);
          setPreviewQuote({ ...q, status: 'approved' });
        }}
      />
    </div>
  );
}
