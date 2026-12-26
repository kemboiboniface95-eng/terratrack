import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_MATERIALS = new Set([
  'green_waste',
  'concrete_rubble',
  'mixed_demo',
  'asbestos_hazmat',
]);

const MAX_BASE64_BYTES = 6 * 1024 * 1024; // 6 MB decoded limit

interface ReceiptExtractionRaw {
  facilityName?: string | null;
  date?: string | null;
  material?: string | null;
  netTonnes?: number | null;
  grossTonnes?: number | null;
  tareTonnes?: number | null;
  totalTipFeeAud?: number | null;
  ticketNumber?: string | null;
  confidence?: string | null;
  notes?: string | null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // Support common AU/UK formats DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return null;
}

function normalizeNum(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw < min || raw > max) return null;
  return Number(raw.toFixed(2));
}

function parseDataUrl(
  dataUrl: string
): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(
    /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_MIMES.has(mimeType)) return null;
  const base64 = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes === 0 || approxBytes > MAX_BASE64_BYTES) return null;
  return { mimeType, base64 };
}

function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string,
  toleranceSeconds = 300
): { ok: boolean; error?: string } {
  if (!signatureHeader) {
    return { ok: false, error: 'Missing Stripe-Signature header.' };
  }
  const parts = signatureHeader.split(',');
  let timestamp = '';
  const signatures: string[] = [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 't') timestamp = val;
    if (key === 'v1' && val) signatures.push(val);
  }
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) {
    return { ok: false, error: 'Malformed Stripe-Signature header.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - Number(timestamp)) > toleranceSeconds) {
    return { ok: false, error: 'Webhook timestamp outside tolerance window.' };
  }
  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  for (const sig of signatures) {
    if (!/^[0-9a-fA-F]+$/.test(sig) || sig.length !== expected.length) continue;
    const sigBuf = Buffer.from(sig, 'hex');
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: true };
    }
  }
  return { ok: false, error: 'Invalid webhook signature.' };
}

function getSafeStripeSecretKeyGlobal(): string | null {
  const raw = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!raw || raw.length < 24 || /\s/.test(raw)) return null;
  return /^(sk|rk)_(test|live)_[a-zA-Z0-9]+$/.test(raw) ? raw : null;
}

function getStripeKeyMode(key: string | null): 'live' | 'test' | null {
  if (!key) return null;
  if (key.includes('_live_')) return 'live';
  if (key.includes('_test_')) return 'test';
  return null;
}

function getSafeStripeWebhookSecret(): string | null {
  const raw = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!raw || /\s/.test(raw)) return null;
  return raw.startsWith('whsec_') && raw.length >= 16 ? raw : null;
}

const STRIPE_TIMEOUT_MS = 10_000;

interface StripeFetchResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  timedOut: boolean;
  data: T | null;
  errorMessage: string | null;
  errorCode: string | null;
  errorType: string | null;
}

async function fetchStripeJson<T = Record<string, unknown>>(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    secretKey: string;
    body?: string;
    timeoutMs?: number;
  }
): Promise<StripeFetchResult<T>> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? STRIPE_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${options.secretKey}`,
      Accept: 'application/json',
    };
    if (options.method === 'POST') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body,
      signal: controller.signal,
    });
    const rawText = await res.text();
    let parsed: (T & { error?: { message?: string; code?: string; type?: string } }) | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as T & {
          error?: { message?: string; code?: string; type?: string };
        };
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        timedOut: false,
        data: parsed,
        errorMessage:
          parsed?.error?.message ||
          `Stripe returned HTTP ${res.status} without a JSON error payload.`,
        errorCode: parsed?.error?.code ?? null,
        errorType: parsed?.error?.type ?? null,
      };
    }
    if (!parsed) {
      return {
        ok: false,
        status: res.status,
        timedOut: false,
        data: null,
        errorMessage: 'Stripe returned an empty or non-JSON response.',
        errorCode: null,
        errorType: 'api_error',
      };
    }
    return {
      ok: true,
      status: res.status,
      timedOut: false,
      data: parsed,
      errorMessage: null,
      errorCode: null,
      errorType: null,
    };
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      timedOut: isAbort,
      data: null,
      errorMessage: isAbort
        ? `Stripe API request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : err instanceof Error
        ? err.message
        : 'Unable to reach Stripe API.',
      errorCode: isAbort ? 'timeout' : 'network_error',
      errorType: isAbort ? 'api_connection_error' : 'api_connection_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

function mapStripeFailureToHttp(result: StripeFetchResult<unknown>): {
  httpStatus: number;
  message: string;
} {
  if (result.timedOut) {
    return {
      httpStatus: 504,
      message: 'Stripe took too long to respond. Please try again in a moment.',
    };
  }
  if (result.status === 401 || result.errorType === 'authentication_error') {
    return {
      httpStatus: 503,
      message:
        'STRIPE_SECRET_KEY was rejected by Stripe (invalid or revoked key). Update it in Settings > Secrets.',
    };
  }
  if (result.status === 403) {
    return {
      httpStatus: 503,
      message:
        'STRIPE_SECRET_KEY does not have permission to create Checkout Sessions (check restricted key permissions).',
    };
  }
  if (result.status === 429) {
    return {
      httpStatus: 429,
      message: 'Stripe rate limit reached temporarily. Please wait a moment and try again.',
    };
  }
  return {
    httpStatus: 502,
    message:
      result.errorMessage ||
      'Could not create a Stripe Checkout session. Please verify your Stripe keys in Settings > Secrets.',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Mount Stripe Webhook with raw body BEFORE express.json() so HMAC signature verification succeeds
  app.post(
    '/api/billing/webhook',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req: Request, res: Response) => {
      const rawWebhookEnv = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
      const webhookSecret = getSafeStripeWebhookSecret();
      if (!webhookSecret) {
        res.status(503).json({
          error: rawWebhookEnv.startsWith('http')
            ? 'STRIPE_WEBHOOK_SECRET must be the Stripe Signing secret (starts with whsec_), not the webhook URL.'
            : 'STRIPE_WEBHOOK_SECRET is not configured in Settings > Secrets.',
        });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const sigHeader = req.get('stripe-signature');
      const verified = verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret);
      if (!verified.ok) {
        res.status(400).json({ error: verified.error || 'Webhook verification failed.' });
        return;
      }

      let event: {
        id?: string;
        type?: string;
        data?: { object?: Record<string, unknown> };
      };
      try {
        event = JSON.parse(rawBody.toString('utf8')) as typeof event;
      } catch {
        res.status(400).json({ error: 'Invalid JSON webhook payload.' });
        return;
      }

      const eventType = typeof event.type === 'string' ? event.type : 'unknown';
      const obj = (event.data?.object ?? {}) as Record<string, unknown>;
      const metadata = (obj.metadata && typeof obj.metadata === 'object'
        ? obj.metadata
        : {}) as Record<string, unknown>;

      const workspaceIdRaw =
        typeof metadata.workspaceId === 'string'
          ? metadata.workspaceId
          : typeof metadata.orgId === 'string'
          ? metadata.orgId
          : typeof obj.client_reference_id === 'string'
          ? obj.client_reference_id
          : '';
      const uidRaw = typeof metadata.uid === 'string' ? metadata.uid : '';
      const orgId = /^[a-zA-Z0-9_\-]{1,128}$/.test(workspaceIdRaw) ? workspaceIdRaw : '';
      const uid = /^[a-zA-Z0-9_\-]{1,128}$/.test(uidRaw) ? uidRaw : '';
      const planIdRaw = typeof metadata.planId === 'string' ? metadata.planId : '';
      const planId =
        planIdRaw === 'starter' || planIdRaw === 'growth' || planIdRaw === 'pro_fleet'
          ? planIdRaw
          : null;
      const interval = metadata.interval === 'annual' ? 'annual' : 'monthly';
      const stripeSubStatus = typeof obj.status === 'string' ? obj.status : null;

      let subscriptionStatus: 'active' | 'inactive' | null = null;
      if (eventType === 'checkout.session.completed') {
        subscriptionStatus = 'active';
      } else if (eventType === 'customer.subscription.updated') {
        if (stripeSubStatus === 'active' || stripeSubStatus === 'trialing') {
          subscriptionStatus = 'active';
        } else if (
          stripeSubStatus === 'canceled' ||
          stripeSubStatus === 'unpaid' ||
          stripeSubStatus === 'incomplete_expired' ||
          stripeSubStatus === 'past_due'
        ) {
          subscriptionStatus = 'inactive';
        }
      } else if (eventType === 'customer.subscription.deleted') {
        subscriptionStatus = 'inactive';
      }

      if (subscriptionStatus) {
        console.log(
          `[Stripe Webhook] ${eventType} verified (workspaceId=${orgId || 'unknown'}, uid=${uid || 'unknown'}, plan=${planId || 'unknown'}, interval=${interval}, subscriptionStatus=${subscriptionStatus})`
        );
      }

      // Direct server-side Firestore writes via firebase-admin require a user-owned
      // Google Cloud/Firebase project with IAM access (not available on Starter Tier).
      res.json({
        received: true,
        eventId: event.id ?? null,
        eventType,
        uid: uid || null,
        workspaceId: orgId || null,
        planId,
        interval,
        subscriptionStatus,
        firestoreSyncConfigured: false,
      });
    }
  );

  app.use(express.json({ limit: '10mb' }));

  app.post('/api/scan-receipt', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Receipt scanning is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const imageDataUrl =
      req.body && typeof req.body.imageDataUrl === 'string'
        ? req.body.imageDataUrl
        : '';

    const parsed = parseDataUrl(imageDataUrl);
    if (!parsed) {
      res.status(400).json({
        error:
          'Please upload a valid JPEG, PNG, WebP, or HEIC image under 6 MB.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You extract structured weighbridge disposal receipt data for Australian tree service, demolition, and landscaping contractors. ' +
          'Read only what is actually visible on the receipt image; return null for any missing or illegible field. ' +
          'Convert weights shown in kilograms (kg) into metric tonnes by dividing by 1000. ' +
          'If Gross and Tare are visible but Net is not explicitly labeled, calculate Net = Gross - Tare. ' +
          'Map the waste material strictly to one of: ' +
          '"green_waste" (green waste, timber, mulch, branches, logs, vegetation), ' +
          '"concrete_rubble" (concrete, brick, masonry, rubble, inert), ' +
          '"mixed_demo" (mixed demolition, C&D, builders waste, general waste), or ' +
          '"asbestos_hazmat" (asbestos, ACM, hazardous waste). ' +
          'Report totalTipFeeAud as the final payable total in AUD (including GST if printed).',
        input: [
          {
            type: 'image',
            mime_type: parsed.mimeType,
            data: parsed.base64,
          },
          {
            type: 'text',
            text: 'Extract Facility Name, Date (YYYY-MM-DD), Material Type, Net Tonnes, Gross Tonnes, Tare Tonnes, Total Tip Fee ($ AUD), Docket/Ticket Number, confidence, and brief notes from this weighbridge receipt.',
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              facilityName: {
                type: ['string', 'null'],
                description: 'Landfill, tip, or transfer station name.',
              },
              date: {
                type: ['string', 'null'],
                description: 'Transaction date in YYYY-MM-DD format.',
              },
              material: {
                type: ['string', 'null'],
                enum: [
                  'green_waste',
                  'concrete_rubble',
                  'mixed_demo',
                  'asbestos_hazmat',
                  null,
                ],
                description: 'Normalized waste stream category.',
              },
              netTonnes: {
                type: ['number', 'null'],
                description: 'Net waste weight in metric tonnes.',
              },
              grossTonnes: {
                type: ['number', 'null'],
                description: 'Gross vehicle weight in metric tonnes if shown.',
              },
              tareTonnes: {
                type: ['number', 'null'],
                description: 'Tare vehicle weight in metric tonnes if shown.',
              },
              totalTipFeeAud: {
                type: ['number', 'null'],
                description: 'Total tipping fee payable in AUD.',
              },
              ticketNumber: {
                type: ['string', 'null'],
                description: 'Weighbridge docket or receipt number if printed.',
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: 'Overall extraction confidence.',
              },
              notes: {
                type: ['string', 'null'],
                description: 'Short note about any assumptions or blurry fields.',
              },
            },
            required: [
              'facilityName',
              'date',
              'material',
              'netTonnes',
              'totalTipFeeAud',
              'confidence',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'The AI scanner returned an empty response. Please try a clearer photo.',
        });
        return;
      }

      let extracted: ReceiptExtractionRaw;
      try {
        extracted = JSON.parse(rawText) as ReceiptExtractionRaw;
      } catch {
        res.status(502).json({
          error: 'Could not read structured receipt fields from the image. Try retaking the photo in brighter light.',
        });
        return;
      }

      const material =
        typeof extracted.material === 'string' && ALLOWED_MATERIALS.has(extracted.material)
          ? extracted.material
          : null;

      const confidence =
        extracted.confidence === 'high' ||
        extracted.confidence === 'medium' ||
        extracted.confidence === 'low'
          ? extracted.confidence
          : 'medium';

      res.json({
        success: true,
        data: {
          facilityName:
            typeof extracted.facilityName === 'string' && extracted.facilityName.trim()
              ? extracted.facilityName.trim().slice(0, 140)
              : null,
          date: normalizeDate(extracted.date),
          material,
          netTonnes: normalizeNum(extracted.netTonnes, 0.01, 500),
          grossTonnes: normalizeNum(extracted.grossTonnes, 0.01, 500),
          tareTonnes: normalizeNum(extracted.tareTonnes, 0.01, 500),
          totalTipFeeAud: normalizeNum(extracted.totalTipFeeAud, 0, 100000),
          ticketNumber:
            typeof extracted.ticketNumber === 'string' && extracted.ticketNumber.trim()
              ? extracted.ticketNumber.trim().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 48)
              : null,
          confidence,
          notes:
            typeof extracted.notes === 'string' && extracted.notes.trim()
              ? extracted.notes.trim().slice(0, 300)
              : null,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Receipt scan error:', msg);

      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
        res.status(502).json({
          error: 'API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'Gemini quota reached. Please try again shortly or check your API plan in Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to scan receipt photo. Please try again or enter the docket details manually.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Stripe Billing & Checkout Routes (All prices in AUD • Cancel anytime)
  // -------------------------------------------------------------------------
  const BILLING_CATALOG = new Map<
    string,
    {
      id: 'starter' | 'growth' | 'pro_fleet';
      name: string;
      monthlyAudCents: number;
      description: string;
      stripeIdEnvVar: string;
      defaultPriceId: string;
      defaultProductId: string;
    }
  >([
    [
      'starter',
      {
        id: 'starter',
        name: 'TerraTrack Starter',
        monthlyAudCents: 14900,
        description: '1 Crew, Unlimited Aerial Quotes, Basic Dispatch & Digital JSA Checklists',
        stripeIdEnvVar: 'STRIPE_PRICE_STARTER',
        defaultPriceId: 'price_1UqUCe0PaYyxM5TMapO5HlFI',
        defaultProductId: 'prod_VsEf9vmvge07lb',
      },
    ],
    [
      'growth',
      {
        id: 'growth',
        name: 'TerraTrack Growth',
        monthlyAudCents: 27900,
        description: 'Up to 5 Crews, Heavy Equipment Conflict Alerts, AI Dump Ticket Scanner & Fleet Tracking',
        stripeIdEnvVar: 'STRIPE_PRICE_GROWTH',
        defaultPriceId: 'price_1UqUDG0PaYyxM5TMpMwIDBNc',
        defaultProductId: 'prod_VsEgAAcjIh58uM',
      },
    ],
    [
      'pro_fleet',
      {
        id: 'pro_fleet',
        name: 'TerraTrack Pro Fleet',
        monthlyAudCents: 44900,
        description: 'Unlimited Crews & Machinery, Asbestos & Waste Reference Tracking Log (Manual Records), Priority Support',
        stripeIdEnvVar: 'STRIPE_PRICE_PRO_FLEET',
        defaultPriceId: 'price_1UqUDk0PaYyxM5TMxFFgtVl4',
        defaultProductId: 'prod_VsEhtd19Fs1xPt',
      },
    ],
  ]);

  function getSafeStripePublishableKey(): string | null {
    const raw = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
    if (!raw || raw.length < 24 || /\s/.test(raw)) return null;
    // Guard against accidentally exposing a non-publishable key to clients
    return /^pk_(test|live)_[a-zA-Z0-9]+$/.test(raw) ? raw : null;
  }

  function getSafeStripeSecretKey(): string | null {
    return getSafeStripeSecretKeyGlobal();
  }

  // Short-lived cache for server-side Stripe secret key verification (never stores secrets)
  let stripeKeyVerifyCache: {
    mode: 'live' | 'test';
    checkedAt: number;
    valid: boolean;
    error: string | null;
  } | null = null;

  async function verifyStripeSecretKey(secretKey: string): Promise<{
    valid: boolean;
    mode: 'live' | 'test' | null;
    error: string | null;
  }> {
    const mode = getStripeKeyMode(secretKey);
    if (!mode) {
      return { valid: false, mode: null, error: 'STRIPE_SECRET_KEY format is invalid.' };
    }
    const now = Date.now();
    if (
      stripeKeyVerifyCache &&
      stripeKeyVerifyCache.mode === mode &&
      now - stripeKeyVerifyCache.checkedAt < 60_000
    ) {
      return {
        valid: stripeKeyVerifyCache.valid,
        mode,
        error: stripeKeyVerifyCache.error,
      };
    }
    const check = await fetchStripeJson<{ id?: string }>(
      'https://api.stripe.com/v1/balance',
      { secretKey, timeoutMs: 6_000 }
    );
    // Restricted keys may lack balance read permission (403) while still working for Checkout
    const valid = check.ok || check.status === 403;
    const error = valid ? null : mapStripeFailureToHttp(check).message;
    stripeKeyVerifyCache = { mode, checkedAt: now, valid, error };
    return { valid, mode, error };
  }

  async function resolveStripePriceId(
    secretKey: string,
    stripeId: string,
    stripeInterval: 'month' | 'year'
  ): Promise<{ priceId: string | null; productId: string | null; authError: StripeFetchResult<unknown> | null }> {
    if (stripeId.startsWith('price_')) {
      const check = await fetchStripeJson<{
        id?: string;
        active?: boolean;
        currency?: string;
        recurring?: { interval?: string };
        product?: string | { id?: string };
      }>(`https://api.stripe.com/v1/prices/${encodeURIComponent(stripeId)}`, {
        secretKey,
        timeoutMs: 6_000,
      });
      if (!check.ok) {
        if (check.status === 401 || check.status === 403 || check.timedOut || check.status === 429) {
          return { priceId: null, productId: null, authError: check };
        }
        return { priceId: null, productId: null, authError: null };
      }
      const p = check.data;
      const productId =
        typeof p?.product === 'string' && p.product.startsWith('prod_')
          ? p.product
          : p?.product && typeof p.product === 'object' && p.product.id?.startsWith('prod_')
          ? p.product.id
          : null;
      const matchesInterval =
        p?.active !== false &&
        p?.currency?.toLowerCase() === 'aud' &&
        p?.recurring?.interval === stripeInterval;
      return {
        priceId: matchesInterval && p?.id ? p.id : null,
        productId,
        authError: null,
      };
    }

    if (!stripeId.startsWith('prod_')) {
      return { priceId: null, productId: null, authError: null };
    }

    const url = new URL('https://api.stripe.com/v1/prices');
    url.searchParams.set('product', stripeId);
    url.searchParams.set('active', 'true');
    url.searchParams.set('type', 'recurring');
    url.searchParams.set('limit', '20');
    const listRes = await fetchStripeJson<{
      data?: Array<{
        id?: string;
        currency?: string;
        recurring?: { interval?: string };
      }>;
    }>(url.toString(), { secretKey, timeoutMs: 6_000 });
    if (!listRes.ok) {
      if (listRes.status === 401 || listRes.status === 403 || listRes.timedOut || listRes.status === 429) {
        return { priceId: null, productId: null, authError: listRes };
      }
      return { priceId: null, productId: null, authError: null };
    }
    const match = (listRes.data?.data ?? []).find(
      (p) =>
        p.id &&
        p.currency?.toLowerCase() === 'aud' &&
        p.recurring?.interval === stripeInterval
    );
    return { priceId: match?.id ?? null, productId: stripeId, authError: null };
  }

  function resolveSafeBaseUrl(req: Request): string {
    const envUrl = (process.env.APP_URL || '').trim();
    if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
      return envUrl.replace(/\/+$/, '');
    }
    const protoHeader = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const proto = protoHeader === 'https' ? 'https' : req.protocol === 'https' ? 'https' : 'http';
    const host = (req.get('x-forwarded-host') || req.get('host') || 'localhost:3000')
      .split(',')[0]
      .trim()
      .replace(/[^a-zA-Z0-9.:\-]/g, '');
    return `${proto}://${host || 'localhost:3000'}`;
  }

  app.get('/api/maps/config', (_req: Request, res: Response) => {
    const rawKey = (
      process.env.GOOGLE_MAPS_PLATFORM_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    const apiKey =
      rawKey === 'MY_GOOGLE_MAPS_API_KEY' || rawKey === 'MY_GOOGLE_MAPS_PLATFORM_KEY'
        ? ''
        : rawKey;
    res.json({ apiKey });
  });

  app.get('/api/billing/config', async (req: Request, res: Response) => {
    const publishableKey = getSafeStripePublishableKey();
    const secretKey = getSafeStripeSecretKey();
    const webhookSecretConfigured = Boolean(getSafeStripeWebhookSecret());
    const pubMode = getStripeKeyMode(publishableKey);
    const secMode = getStripeKeyMode(secretKey);
    const keyModeMismatch = Boolean(pubMode && secMode && pubMode !== secMode);

    let keyVerified: boolean | null = null;
    let verificationError: string | null = null;
    if (req.query.verify === '1' && secretKey && !keyModeMismatch) {
      const check = await verifyStripeSecretKey(secretKey);
      keyVerified = check.valid;
      verificationError = check.error;
    }

    res.json({
      publishableKeyConfigured: Boolean(publishableKey),
      publishableKey,
      secretKeyConfigured: Boolean(secretKey),
      webhookSecretConfigured,
      mode: secMode ?? pubMode,
      keyModeMismatch,
      keyVerified,
      verificationError,
      checkoutReady:
        Boolean(publishableKey && secretKey) &&
        !keyModeMismatch &&
        keyVerified !== false,
    });
  });

  app.post('/api/billing/verify-session', async (req: Request, res: Response) => {
    const sessionId =
      req.body && typeof req.body.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!/^cs_(test_|live_)?[a-zA-Z0-9_]{8,128}$/.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Stripe Checkout session ID.' });
      return;
    }
    const secretKey = getSafeStripeSecretKey();
    if (!secretKey) {
      res.status(503).json({
        error: 'STRIPE_SECRET_KEY is missing or malformed in Settings > Secrets.',
      });
      return;
    }
    const verifyRes = await fetchStripeJson<{
      id?: string;
      status?: string;
      payment_status?: string;
      metadata?: { orgId?: string; planId?: string; interval?: string };
    }>(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      { secretKey, timeoutMs: STRIPE_TIMEOUT_MS }
    );
    if (!verifyRes.ok || !verifyRes.data) {
      const mapped = mapStripeFailureToHttp(verifyRes);
      console.error('Stripe verify-session failed:', {
        status: verifyRes.status,
        code: verifyRes.errorCode,
        timedOut: verifyRes.timedOut,
      });
      res.status(mapped.httpStatus).json({ error: mapped.message });
      return;
    }
    const data = verifyRes.data;
    res.json({
      verified: data.status === 'complete' && data.payment_status === 'paid',
      status: data.status ?? null,
      paymentStatus: data.payment_status ?? null,
      planId: data.metadata?.planId ?? null,
      interval: data.metadata?.interval ?? null,
    });
  });

  app.post('/api/billing/create-checkout-session', async (req: Request, res: Response) => {
    const planId =
      req.body && typeof req.body.planId === 'string' ? req.body.planId.trim() : '';
    const interval =
      req.body && req.body.interval === 'annual' ? 'annual' : 'monthly';
    const orgId =
      req.body && typeof req.body.workspaceId === 'string'
        ? req.body.workspaceId.trim()
        : req.body && typeof req.body.orgId === 'string'
        ? req.body.orgId.trim()
        : '';
    const uid =
      req.body && typeof req.body.uid === 'string' ? req.body.uid.trim() : '';
    const customerEmail =
      req.body && typeof req.body.customerEmail === 'string'
        ? req.body.customerEmail.trim()
        : '';

    const plan = BILLING_CATALOG.get(planId);
    if (!plan) {
      res.status(400).json({ error: 'Invalid subscription plan selected.' });
      return;
    }

    if (orgId && !/^[a-zA-Z0-9_\-]{1,128}$/.test(orgId)) {
      res.status(400).json({ error: 'Invalid workspace identifier.' });
      return;
    }
    if (uid && !/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }

    const emailValid =
      !customerEmail ||
      (customerEmail.length <= 180 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail));
    if (!emailValid) {
      res.status(400).json({ error: 'Please provide a valid billing email address.' });
      return;
    }

    const subtotalCents =
      interval === 'annual'
        ? Math.round(plan.monthlyAudCents * 12 * 0.8)
        : plan.monthlyAudCents;
    const totalCents = subtotalCents;

    const summary = {
      planId: plan.id,
      planName: plan.name,
      interval,
      currency: 'AUD' as const,
      subtotalAud: subtotalCents / 100,
      totalAud: totalCents / 100,
      annualSavingsAud:
        interval === 'annual' ? (plan.monthlyAudCents * 12 - subtotalCents) / 100 : 0,
    };

    const publishableKey = getSafeStripePublishableKey();
    const secretKey = getSafeStripeSecretKey();
    const rawSecretPresent = Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
    if (!secretKey) {
      res.status(503).json({
        error: rawSecretPresent
          ? 'STRIPE_SECRET_KEY is malformed (must start with sk_live_/sk_test_ or rk_live_/rk_test_ with no spaces). Update it in Settings > Secrets.'
          : publishableKey
          ? 'STRIPE_PUBLISHABLE_KEY is detected, and server-side STRIPE_SECRET_KEY is required in Settings > Secrets to launch live Stripe Checkout sessions.'
          : 'Stripe keys are not yet configured. Add STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY in Settings > Secrets to enable live checkout.',
        publishableKeyConfigured: Boolean(publishableKey),
        secretKeyConfigured: false,
        summary,
      });
      return;
    }

    const pubMode = getStripeKeyMode(publishableKey);
    const secMode = getStripeKeyMode(secretKey);
    if (pubMode && secMode && pubMode !== secMode) {
      res.status(503).json({
        error:
          'Stripe key mode mismatch: STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY must both be live keys or both be test keys.',
        summary,
      });
      return;
    }

    try {
      const baseUrl = resolveSafeBaseUrl(req);
      const stripeInterval = interval === 'annual' ? 'year' : 'month';
      const envStripeId = (process.env[plan.stripeIdEnvVar] || '').trim();

      let resolvedPriceId: string | null = null;
      let resolvedProductId: string | null = null;

      if (stripeInterval === 'month') {
        const candidate = envStripeId || plan.defaultPriceId;
        const lookup = await resolveStripePriceId(secretKey, candidate, 'month');
        if (lookup.authError) {
          const mapped = mapStripeFailureToHttp(lookup.authError);
          console.error('Stripe price lookup aborted:', {
            planId: plan.id,
            status: lookup.authError.status,
            code: lookup.authError.errorCode,
            timedOut: lookup.authError.timedOut,
          });
          res.status(mapped.httpStatus).json({ error: mapped.message, summary });
          return;
        }
        resolvedPriceId = lookup.priceId;
        resolvedProductId = lookup.productId;
      } else {
        // Annual (20% off): verify/resolve the product from the active Stripe account's env ID
        // (supports both prod_... and monthly price_... IDs without hitting stale test-mode products).
        const productCandidate = envStripeId || plan.defaultProductId;
        const firstLookup = await resolveStripePriceId(secretKey, productCandidate, 'year');
        if (firstLookup.authError) {
          const mapped = mapStripeFailureToHttp(firstLookup.authError);
          console.error('Stripe annual lookup aborted:', {
            planId: plan.id,
            status: firstLookup.authError.status,
            code: firstLookup.authError.errorCode,
            timedOut: firstLookup.authError.timedOut,
          });
          res.status(mapped.httpStatus).json({ error: mapped.message, summary });
          return;
        }
        resolvedPriceId = firstLookup.priceId;
        resolvedProductId = firstLookup.productId;

        if (!resolvedPriceId && resolvedProductId && productCandidate.startsWith('price_')) {
          const annualLookup = await resolveStripePriceId(secretKey, resolvedProductId, 'year');
          if (annualLookup.authError) {
            const mapped = mapStripeFailureToHttp(annualLookup.authError);
            res.status(mapped.httpStatus).json({ error: mapped.message, summary });
            return;
          }
          resolvedPriceId = annualLookup.priceId;
        }
      }

      const form = new URLSearchParams();
      form.set('mode', 'subscription');
      form.set(
        'success_url',
        `${baseUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}&plan=${encodeURIComponent(plan.id)}`
      );
      form.set('cancel_url', `${baseUrl}/?billing=cancelled`);
      if (orgId) {
        form.set('client_reference_id', orgId);
        form.set('metadata[orgId]', orgId);
        form.set('metadata[workspaceId]', orgId);
        form.set('subscription_data[metadata][orgId]', orgId);
        form.set('subscription_data[metadata][workspaceId]', orgId);
      }
      if (uid) {
        form.set('metadata[uid]', uid);
        form.set('subscription_data[metadata][uid]', uid);
      }
      form.set('metadata[planId]', plan.id);
      form.set('metadata[interval]', interval);
      form.set('subscription_data[metadata][planId]', plan.id);
      form.set('subscription_data[metadata][interval]', interval);
      if (customerEmail) {
        form.set('customer_email', customerEmail);
      }

      if (resolvedPriceId) {
        form.set('line_items[0][price]', resolvedPriceId);
      } else {
        form.set('line_items[0][price_data][currency]', 'aud');
        form.set('line_items[0][price_data][unit_amount]', String(totalCents));
        form.set('line_items[0][price_data][recurring][interval]', stripeInterval);
        if (resolvedProductId) {
          form.set('line_items[0][price_data][product]', resolvedProductId);
        } else {
          form.set(
            'line_items[0][price_data][product_data][name]',
            `${plan.name} (${interval === 'annual' ? 'Annual — 20% off' : 'Monthly'})`
          );
          form.set(
            'line_items[0][price_data][product_data][description]',
            `${plan.description} • All prices in AUD • Cancel anytime`
          );
        }
      }
      form.set('line_items[0][quantity]', '1');

      const sessionRes = await fetchStripeJson<{ id?: string; url?: string }>(
        'https://api.stripe.com/v1/checkout/sessions',
        {
          method: 'POST',
          secretKey,
          body: form.toString(),
          timeoutMs: STRIPE_TIMEOUT_MS,
        }
      );

      if (!sessionRes.ok || !sessionRes.data?.url) {
        const mapped = mapStripeFailureToHttp(sessionRes);
        console.error('Stripe checkout session error:', {
          planId: plan.id,
          interval,
          status: sessionRes.status,
          code: sessionRes.errorCode,
          timedOut: sessionRes.timedOut,
          message: sessionRes.errorMessage,
        });
        res.status(mapped.httpStatus).json({ error: mapped.message, summary });
        return;
      }

      if (!sessionRes.data.url.startsWith('https://checkout.stripe.com/')) {
        res.status(502).json({
          error: 'Stripe returned an unexpected checkout URL.',
          summary,
        });
        return;
      }

      res.json({
        success: true,
        sessionId: sessionRes.data.id || null,
        checkoutUrl: sessionRes.data.url,
        summary,
      });
    } catch (err) {
      console.error(
        'Stripe checkout unexpected failure:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'Unable to reach Stripe Checkout right now. Please try again shortly.',
        summary,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TerraTrack server listening on http://localhost:${PORT}`);
  });
}

void startServer();
