import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const GEMINI_MODEL = 'gemini-4-hydrogen';

// Shared server-side Gemini client (API key stays strictly on the server)
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

// Short-lived SHA-256-keyed cache of verified Google access tokens (never stores raw tokens)
interface CachedTokenEntry {
  email: string;
  expiresAt: number;
}
const verifiedTokens = new Map<string, CachedTokenEntry>();

function pruneTokenCache(now: number): void {
  if (verifiedTokens.size < 200) return;
  for (const [k, v] of verifiedTokens) {
    if (v.expiresAt <= now) verifiedTokens.delete(k);
  }
}

async function requireGoogleToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length < 20 || token.length > 4096) {
    res.status(401).json({ error: 'Invalid access token.' });
    return;
  }

  const now = Date.now();
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const cached = verifiedTokens.get(digest);
  if (cached && cached.expiresAt > now) {
    res.locals.userEmail = cached.email;
    next();
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
      { method: 'GET', signal: AbortSignal.timeout(6000) }
    );
    if (!verifyRes.ok) {
      verifiedTokens.delete(digest);
      res.status(401).json({ error: 'Google session expired. Please sign in again.' });
      return;
    }
    const info = (await verifyRes.json()) as {
      email?: string;
      scope?: string;
      expires_in?: string;
    };
    const scopes = (info.scope || '').split(' ');
    if (!scopes.includes('https://www.googleapis.com/auth/spreadsheets')) {
      res.status(403).json({ error: 'Google Sheets permission is required.' });
      return;
    }
    const ttlSeconds = Math.min(90, Math.max(15, Number(info.expires_in) || 60));
    pruneTokenCache(now);
    verifiedTokens.set(digest, {
      email: (info.email || '').toLowerCase(),
      expiresAt: now + ttlSeconds * 1000,
    });
    res.locals.userEmail = (info.email || '').toLowerCase();
    next();
  } catch {
    res.status(503).json({ error: 'Could not verify Google sign-in right now. Please retry.' });
  }
}

// Simple in-memory per-IP rate limiter (40 AI requests / minute)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimitAi(req: Request, res: Response, next: NextFunction): void {
  const key = (req.ip || 'unknown').slice(0, 64);
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 40) {
    res.status(429).json({
      error: 'Too many AI requests. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
      aiUnavailable: true,
    });
    return;
  }
  bucket.count += 1;
  next();
}

function clampText(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function mapGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 502,
      code: 'API_KEY_INVALID',
      message: 'Gemini API key is unavailable or invalid. Check Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      message: 'Gemini quota reached. Try again later or check billing in Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      code: 'MODEL_NOT_FOUND',
      message: 'The configured Gemini model could not be reached right now.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Gemini AI could not complete the request right now. Please try again.',
  };
}

async function runInteractionText(params: {
  input: string;
  systemInstruction: string;
  schema?: Record<string, unknown>;
  thinkingLevel?: 'low' | 'medium';
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error('MISSING_KEY');
    throw err;
  }

  const requestBody: {
    model: string;
    input: string;
    system_instruction: string;
    store: boolean;
    generation_config?: { thinking_level: 'low' | 'medium' };
    response_format?: { type: 'text'; mime_type: 'application/json'; schema: Record<string, unknown> };
  } = {
    model: GEMINI_MODEL,
    input: params.input,
    system_instruction: params.systemInstruction,
    store: false,
  };

  if (params.thinkingLevel) {
    requestBody.generation_config = { thinking_level: params.thinkingLevel };
  }
  if (params.schema) {
    requestBody.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    };
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const interaction = await ai.interactions.create(requestBody);
      return (interaction.output_text ?? '').trim();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = msg.includes('500') || msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!retryable || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Security headers (allow iframe embedding for AI Studio preview; avoid X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
});

// Prevent any caching of /api/ai/* responses
app.use('/api/ai', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});

// 1. Write Product Description (40–60 words)
app.post('/api/ai/write-description', requireGoogleToken, rateLimitAi, async (req, res) => {
  if (!getGeminiClient()) {
    res.status(503).json({
      error: 'Gemini AI is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
      code: 'MISSING_KEY',
      aiUnavailable: true,
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = clampText(body.name, 120);
  if (!name) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  const category = clampText(body.category, 60);
  const region = clampText(body.region, 24);
  const attributes = clampText(body.attributes, 300);
  const b2bPrice = Number.isFinite(Number(body.b2b_price)) ? Number(body.b2b_price) : null;
  const moq = Number.isFinite(Number(body.min_order_qty)) ? Number(body.min_order_qty) : null;

  try {
    const prompt = [
      `Product: ${name}`,
      category ? `Category: ${category}` : '',
      region ? `Supply Region: ${region}` : '',
      attributes ? `Attributes: ${attributes}` : '',
      b2bPrice !== null ? `Wholesale Price: ₹${b2bPrice}` : '',
      moq !== null ? `Minimum Order Qty: ${moq}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const text = await runInteractionText({
      input: prompt,
      systemInstruction:
        'You write crisp, factual B2B wholesale product descriptions for Happy Mart, an Indian distributor supplying retail shops, hotels, and corporate offices. Return a single plain-text paragraph of strictly 40 to 60 words. Highlight pack utility, quality, and commercial buyers suited to it. No markdown, no quotes, no emojis, no bullet lists, and do not invent certifications not given.',
      thinkingLevel: 'low',
    });

    if (!text) {
      res.status(502).json({
        error: 'Gemini returned an empty description. Please try again.',
        code: 'EMPTY_OUTPUT',
        aiUnavailable: true,
      });
      return;
    }

    res.json({ description: text, source: 'gemini' });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code, aiUnavailable: true });
  }
});

// 2. Smart Catalogue Search
app.post('/api/ai/smart-search', requireGoogleToken, rateLimitAi, async (req, res) => {
  if (!getGeminiClient()) {
    res.status(503).json({
      error: 'Gemini AI is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
      code: 'MISSING_KEY',
      aiUnavailable: true,
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const query = clampText(body.query, 200);
  const rawProducts = Array.isArray(body.products) ? body.products.slice(0, 80) : [];
  if (!query || rawProducts.length === 0) {
    res.status(400).json({ error: 'Search query and product list are required.' });
    return;
  }

  const catalog = rawProducts.map((p) => {
    const item = (p ?? {}) as Record<string, unknown>;
    return {
      product_id: clampText(item.product_id, 24),
      sku_barcode: clampText(item.sku_barcode, 40),
      name: clampText(item.name, 100),
      category: clampText(item.category, 50),
      region: clampText(item.region, 20),
      attributes: clampText(item.attributes, 160),
      b2b_price: Number(item.b2b_price) || 0,
      stock_qty: Number(item.stock_qty) || 0,
    };
  });

  try {
    const rawJson = await runInteractionText({
      input: `Query: ${query}\n\nCatalogue JSON:\n${JSON.stringify(catalog)}`,
      systemInstruction:
        'You are a wholesale catalogue search assistant. Return the product_id values from the provided catalogue that best match the buyer query (including intent such as "hotel cooking", "low stock", "budget oil", region, category, or pack size), ordered by relevance. Only include IDs present in the catalogue. Keep explanation under 16 words.',
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          productIds: {
            type: 'array',
            items: { type: 'string' },
          },
          explanation: { type: 'string' },
        },
        required: ['productIds', 'explanation'],
      },
    });

    const parsed = JSON.parse(rawJson || '{}') as { productIds?: unknown; explanation?: unknown };
    const validSet = new Set(catalog.map((c) => c.product_id));
    const productIds = Array.isArray(parsed.productIds)
      ? parsed.productIds.filter((id): id is string => typeof id === 'string' && validSet.has(id))
      : [];
    const explanation = clampText(parsed.explanation, 160) || 'Matched by relevance.';

    res.json({ productIds, explanation, source: 'gemini' });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code, aiUnavailable: true });
  }
});

// 3. SKU / Barcode Lookup
app.post('/api/ai/sku-lookup', requireGoogleToken, rateLimitAi, async (req, res) => {
  if (!getGeminiClient()) {
    res.status(503).json({
      error: 'Gemini AI is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
      code: 'MISSING_KEY',
      aiUnavailable: true,
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const code = clampText(body.code, 160);
  const rawProducts = Array.isArray(body.products) ? body.products.slice(0, 80) : [];
  if (!code || rawProducts.length === 0) {
    res.status(400).json({ error: 'SKU, barcode, or hint is required.' });
    return;
  }

  const catalog = rawProducts.map((p) => {
    const item = (p ?? {}) as Record<string, unknown>;
    return {
      product_id: clampText(item.product_id, 24),
      sku_barcode: clampText(item.sku_barcode, 40),
      name: clampText(item.name, 100),
      category: clampText(item.category, 50),
    };
  });

  try {
    const rawJson = await runInteractionText({
      input: `Scanned/Entered SKU or barcode input: ${code}\n\nCatalogue JSON:\n${JSON.stringify(catalog)}`,
      systemInstruction:
        'Match a possibly partial, typo-ridden, or shorthand SKU/barcode/product label to up to 3 most likely products from the provided catalogue. Only return IDs present in the catalogue. If none fit, return an empty matches array. Confidence must be "high", "medium", or "low".',
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          matches: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'string' },
                confidence: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['product_id', 'confidence', 'reason'],
            },
          },
        },
        required: ['matches'],
      },
    });

    const parsed = JSON.parse(rawJson || '{}') as { matches?: unknown };
    const validSet = new Set(catalog.map((c) => c.product_id));
    const matches = Array.isArray(parsed.matches)
      ? parsed.matches
          .slice(0, 3)
          .map((m) => (m ?? {}) as Record<string, unknown>)
          .filter((m) => typeof m.product_id === 'string' && validSet.has(m.product_id))
          .map((m) => ({
            product_id: String(m.product_id),
            confidence:
              m.confidence === 'high' || m.confidence === 'medium' ? m.confidence : 'low',
            reason: clampText(m.reason, 120) || 'Closest SKU match',
          }))
      : [];

    res.json({ matches, source: 'gemini' });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code, aiUnavailable: true });
  }
});

// 4. 3-Line Invoice Summary
app.post('/api/ai/invoice-summary', requireGoogleToken, rateLimitAi, async (req, res) => {
  if (!getGeminiClient()) {
    res.status(503).json({
      error: 'Gemini AI is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
      code: 'MISSING_KEY',
      aiUnavailable: true,
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const orderId = clampText(body.order_id, 40);
  const clientName = clampText(body.client_name, 120);
  const status = clampText(body.status, 30);
  const date = clampText(body.date, 30);
  const subtotal = Number(body.subtotal) || 0;
  const gstTotal = Number(body.gst_total) || 0;
  const grandTotal = Number(body.grand_total) || 0;
  const paymentTerms = clampText(body.payment_terms, 40);
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];

  if (!orderId || !clientName) {
    res.status(400).json({ error: 'Order ID and client name are required.' });
    return;
  }

  const itemsText = rawItems
    .map((it) => {
      const row = (it ?? {}) as Record<string, unknown>;
      return `- ${clampText(row.name, 80)} x ${Number(row.qty) || 0} (₹${Number(row.line_total) || 0})`;
    })
    .join('\n');

  try {
    const text = await runInteractionText({
      input: [
        `Order: ${orderId} (${date}, Status: ${status})`,
        `Client: ${clientName}`,
        paymentTerms ? `Payment Terms: ${paymentTerms}` : '',
        `Subtotal: ₹${subtotal.toFixed(2)} | GST: ₹${gstTotal.toFixed(2)} | Grand Total: ₹${grandTotal.toFixed(2)}`,
        `Items:\n${itemsText}`,
      ]
        .filter(Boolean)
        .join('\n'),
      systemInstruction:
        'Write a crisp, professional 3-line B2B wholesale invoice summary for Happy Mart. Output EXACTLY 3 concise plain-text lines separated by single newline characters (no numbering, no bullets, no markdown, no quotes): Line 1 summarizes client, order ID, and date/status; Line 2 summarizes the key items and quantities; Line 3 states the grand total in INR (₹) including GST and payment/dispatch note. Never mention internal costs or profit.',
      thinkingLevel: 'low',
    });

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 3);

    if (lines.length === 0) {
      res.status(502).json({
        error: 'Gemini returned an empty summary. Please try again.',
        code: 'EMPTY_OUTPUT',
        aiUnavailable: true,
      });
      return;
    }

    res.json({ summary: lines.join('\n'), source: 'gemini' });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code, aiUnavailable: true });
  }
});

async function startServer(): Promise<void> {
  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
      plugins: [
        {
          name: 'happymart-disable-vite-client-ws',
          apply: 'serve',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0];
            if (
              !cleanId.endsWith('/vite/dist/client/client.mjs') &&
              !cleanId.endsWith('/@vite/client')
            ) {
              return null;
            }
            const next = code
              .replace(
                'console.debug("[vite] connecting...");',
                '/* [vite] WebSocket disabled in middleware mode */',
              )
              .replaceAll(
                'await wsTransport.connect(handlers);',
                'return;',
              )
              .replace(
                'await wsTransport.disconnect();',
                'return;',
              )
              .replace(
                'wsTransport.send(data);',
                'return;',
              );
            return next === code ? null : { code: next, map: null };
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Happy Mart server listening on port ${PORT}`);
  });
}

void startServer();
