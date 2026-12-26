import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Copy, Link2, Printer, X } from 'lucide-react';
import type { SavedQuote } from '../types';
import { formatAUD, getCategoryLabel } from '../utils/schedule';
import { useGoogleMapsApiKey } from '../hooks/useGoogleMapsApiKey';

interface ClientQuoteModalProps {
  open: boolean;
  quote: SavedQuote | null;
  companyName: string;
  onClose: () => void;
  onApproveQuote: (quote: SavedQuote) => void;
}

const FALLBACK_AERIAL_BY_TRADE: Record<SavedQuote['category'], string> = {
  tree: '/src/assets/images/aerial_tree_lot_1798154643790.jpg',
  demolition: '/src/assets/images/aerial_demo_site_1798154645360.jpg',
  landscaping: '/src/assets/images/aerial_landscape_estate_1798154645798.jpg',
};

function BrandLogoLight() {
  return (
    <svg width="36" height="36" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill="#14532D" />
      <path
        d="M6.5 19.5L11.5 9.5L16.5 19.5H6.5Z"
        stroke="#F59E0B"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 19.5L18.8 12.8L22 19.5H15.5Z"
        fill="#22C55E"
        fillOpacity="0.9"
      />
      <line
        x1="5.5"
        y1="21.5"
        x2="22.5"
        y2="21.5"
        stroke="#F1F5F9"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ClientQuoteModal({
  open,
  quote,
  companyName,
  onClose,
  onApproveQuote,
}: ClientQuoteModalProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedAndApproved, setCopiedAndApproved] = useState(false);

  useEffect(() => {
    if (open) {
      setImgFailed(false);
      setCopiedAndApproved(quote?.status === 'approved');
    }
  }, [open, quote?.id, quote?.status]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const { apiKey: mapsApiKey } = useGoogleMapsApiKey();

  const staticMapUrl = useMemo(() => {
    if (!quote || !mapsApiKey) return null;
    const firstPoly = quote.polygons?.[0];
    if (!firstPoly || firstPoly.path.length < 3) return null;

    const lats = firstPoly.path.map((p) => p.lat);
    const lngs = firstPoly.path.map((p) => p.lng);
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;

    const pathStr = [...firstPoly.path, firstPoly.path[0]]
      .map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)
      .join('|');
    const color = quote.category === 'demolition' ? '0xf59e0b' : '0x22c55e';
    const fill = quote.category === 'demolition' ? '0xf59e0b55' : '0x22c55e55';

    const params = new URLSearchParams({
      center: `${centerLat.toFixed(6)},${centerLng.toFixed(6)}`,
      zoom: '19',
      size: '640x280',
      scale: '2',
      maptype: 'satellite',
      path: `color:${color}ff|weight:3|fillcolor:${fill}|${pathStr}`,
      key: mapsApiKey,
    });
    return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
  }, [quote, mapsApiKey]);

  if (!open || !quote) return null;

  const areaSqM = quote.areaSqM ?? 0;
  const ratePerSqM = quote.ratePerSqM ?? 0;
  const baseScope =
    areaSqM > 0 && ratePerSqM > 0 ? areaSqM * ratePerSqM : quote.subtotal;
  const selectedAddOns = (quote.addOns ?? []).filter((a) => a.selected);
  const gstAmount = quote.gstAmount ?? quote.total - quote.subtotal;
  const isApproved = quote.status === 'approved' || copiedAndApproved;
  const approvalUrl = `${window.location.origin}/?approveQuote=${encodeURIComponent(quote.quoteCode)}`;

  const handleCopyApprovalLink = async () => {
    try {
      await navigator.clipboard.writeText(approvalUrl);
    } catch {
      // Clipboard API may be blocked in restricted iframes; still mark approved
    }
    setCopiedAndApproved(true);
    onApproveQuote(quote);
  };

  const snapshotSrc =
    staticMapUrl && !imgFailed
      ? staticMapUrl
      : FALLBACK_AERIAL_BY_TRADE[quote.category];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-quote-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px] print:static print:bg-white print:p-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 print:max-h-none print:shadow-none print:border-0 print:rounded-none">
        {/* Modal Top Toolbar (hidden on print) */}
        <div className="sticky top-0 z-10 px-6 py-3.5 bg-slate-900 text-slate-100 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span id="client-quote-title">Client Quote Preview</span>
            <span className="font-mono text-xs text-amber-400">
              {quote.quoteCode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyApprovalLink()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                isApproved
                  ? 'bg-green-600 hover:bg-green-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {isApproved ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approved · Copy Link Again
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Client Approval Link
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quote preview"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 sm:p-10 space-y-7">
          {/* Header with Company Logo */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
            <div className="flex items-center gap-3.5">
              <BrandLogoLight />
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">
                  {companyName || 'TerraTrack Contracting'}
                </h2>
                <p className="text-xs text-slate-500">
                  Tree Service · Demolition · Landscaping
                </p>
              </div>
            </div>
            <div className="sm:text-right space-y-1">
              <p className="text-xs uppercase tracking-wider font-semibold text-slate-500">
                Client Proposal &amp; Tax Quote
              </p>
              <p className="text-lg font-bold font-mono text-slate-900">
                {quote.quoteCode}
              </p>
              <p className="text-xs font-mono text-slate-500">
                Issued: {quote.createdAt}
              </p>
            </div>
          </div>

          {/* Client & Site Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-sm">
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1">
                Prepared For
              </p>
              <p className="font-semibold text-slate-900">{quote.clientName}</p>
              <p className="text-xs text-slate-600 mt-0.5">{quote.address}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1">
                Project Scope
              </p>
              <p className="font-semibold text-slate-900">{quote.title}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                {getCategoryLabel(quote.category)}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1">
                Measured Area &amp; Status
              </p>
              <p className="text-base font-bold font-mono text-emerald-700">
                {areaSqM.toLocaleString('en-AU', { maximumFractionDigits: 1 })} m²
              </p>
              <p
                className={`text-xs font-semibold mt-0.5 ${
                  isApproved ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                Status: {isApproved ? 'Approved by Client' : 'Awaiting Approval'}
              </p>
            </div>
          </div>

          {/* Site Satellite Snapshot */}
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-wider font-semibold text-slate-500">
              Site Satellite Snapshot
            </p>
            <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-100">
              <div className="bg-slate-900 px-4 py-2 flex items-center justify-between text-white text-xs">
                <span className="truncate font-medium">{quote.address}</span>
                <span className="font-mono font-bold text-amber-300 shrink-0 ml-3">
                  {areaSqM.toLocaleString('en-AU', { maximumFractionDigits: 1 })} m²
                  {quote.polygons && quote.polygons.length > 0
                    ? ` · ${quote.polygons.length} zone${quote.polygons.length === 1 ? '' : 's'}`
                    : ''}
                </span>
              </div>
              <img
                src={snapshotSrc}
                alt={`Satellite site snapshot for ${quote.address}`}
                referrerPolicy="origin"
                onError={() => setImgFailed(true)}
                className="w-full h-56 object-cover block"
              />
            </div>
          </div>

          {/* Itemized Breakdown */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="px-4 py-3 text-left font-semibold">Item / Scope</th>
                  <th className="px-4 py-3 text-right font-semibold">Qty</th>
                  <th className="px-4 py-3 text-right font-semibold">Unit Rate</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount (AUD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      {getCategoryLabel(quote.category)} — Aerial Site Works
                    </p>
                    <p className="text-xs text-slate-500">
                      Satellite-measured work zone footprint
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {areaSqM > 0 ? `${areaSqM.toLocaleString('en-AU')} m²` : '1 lot'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {ratePerSqM > 0 ? `${formatAUD(ratePerSqM)}/m²` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatAUD(baseScope)}
                  </td>
                </tr>

                {selectedAddOns.map((addon) => (
                  <tr key={addon.key}>
                    <td className="px-4 py-3 text-slate-800">{addon.label}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      1
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatAUD(addon.price)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatAUD(addon.price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals & 10% GST */}
            <div className="bg-slate-50 px-4 py-4 border-t border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (ex. GST)</span>
                <span className="font-mono tabular-nums">{formatAUD(quote.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>GST (10%)</span>
                <span className="font-mono tabular-nums">{formatAUD(gstAmount)}</span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-300">
                <span className="text-base font-bold text-slate-900">Total Price (AUD)</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-emerald-800">
                  {formatAUD(quote.total)}
                </span>
              </div>
            </div>
          </div>

          {quote.notes && (
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wider font-semibold text-slate-500">
                Scope Notes &amp; Conditions
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">{quote.notes}</p>
            </div>
          )}

          {/* Simulated Approval Link Confirmation Banner (hidden on print) */}
          {isApproved && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2 print:hidden">
              <span className="inline-flex items-center gap-2 font-semibold">
                <Link2 className="w-4 h-4 text-emerald-700" />
                Client approval link ready — quote is marked Approved on Dispatch Board.
              </span>
              <span className="font-mono text-[11px] text-emerald-800 truncate max-w-full">
                {approvalUrl}
              </span>
            </div>
          )}

          <p className="pt-4 border-t border-slate-200 text-[11px] text-slate-400 text-center">
            Valid for 30 days from issue date. Subject to final site access and safety inspection.
          </p>
        </div>
      </div>
    </div>
  );
}
