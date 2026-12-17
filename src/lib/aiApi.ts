import type { Product } from '../types';

export interface AiErrorResult {
  ok: false;
  error: string;
  code: string;
  aiUnavailable: boolean;
}

export interface AiOkResult<T> {
  ok: true;
  data: T;
}

export type AiResult<T> = AiOkResult<T> | AiErrorResult;

async function postAi<T>(token: string, endpoint: string, body: unknown): Promise<AiResult<T>> {
  if (!navigator.onLine) {
    return {
      ok: false,
      error: 'You are offline. Reconnect to use Gemini AI.',
      code: 'OFFLINE',
      aiUnavailable: true,
    };
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error:
          typeof json.error === 'string'
            ? json.error
            : `Gemini AI is currently unavailable (HTTP ${res.status}).`,
        code: typeof json.code === 'string' ? json.code : 'AI_ERROR',
        aiUnavailable: Boolean(json.aiUnavailable ?? true),
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the AI service. Please try again.',
      code: 'NETWORK_ERROR',
      aiUnavailable: true,
    };
  }
}

export function aiWriteDescription(
  token: string,
  params: {
    name: string;
    category: string;
    region: string;
    attributes: string;
    b2b_price: number;
    min_order_qty: number;
  }
): Promise<AiResult<{ description: string; source: 'gemini' }>> {
  return postAi(token, '/api/ai/write-description', params);
}

export function aiSmartSearch(
  token: string,
  query: string,
  products: Product[]
): Promise<AiResult<{ productIds: string[]; explanation: string; source: 'gemini' }>> {
  const index = products.slice(0, 80).map((p) => ({
    product_id: p.product_id,
    sku_barcode: p.sku_barcode,
    name: p.name,
    category: p.category,
    region: p.region,
    attributes: p.attributes,
    b2b_price: p.b2b_price,
    stock_qty: p.stock_qty,
  }));
  return postAi(token, '/api/ai/smart-search', { query, products: index });
}

export function aiSkuLookup(
  token: string,
  code: string,
  products: Product[]
): Promise<
  AiResult<{
    matches: Array<{ product_id: string; confidence: 'high' | 'medium' | 'low'; reason: string }>;
    source: 'gemini';
  }>
> {
  const index = products.slice(0, 80).map((p) => ({
    product_id: p.product_id,
    sku_barcode: p.sku_barcode,
    name: p.name,
    category: p.category,
  }));
  return postAi(token, '/api/ai/sku-lookup', { code, products: index });
}

export function aiInvoiceSummary(
  token: string,
  params: {
    order_id: string;
    date: string;
    client_name: string;
    status: string;
    payment_terms?: string;
    subtotal: number;
    gst_total: number;
    grand_total: number;
    items: Array<{ name: string; qty: number; line_total: number }>;
  }
): Promise<AiResult<{ summary: string; source: 'gemini' }>> {
  return postAi(token, '/api/ai/invoice-summary', params);
}
