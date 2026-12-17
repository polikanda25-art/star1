const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(value: number, showDecimals = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (!showDecimals && Math.abs(safe - Math.round(safe)) < 0.005) {
    return inrWholeFormatter.format(Math.round(safe));
  }
  return inrFormatter.format(safe);
}

export function formatINRCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(2)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
  return inrWholeFormatter.format(safe);
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeMarginPct(sellingPrice: number, costPrice: number): number {
  if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) return 0;
  return round2(((sellingPrice - costPrice) / sellingPrice) * 100);
}

export function formatDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(raw: string): Date | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (!m) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatDisplayDate(raw: string): string {
  const d = parseISODate(raw);
  if (!d) return raw || '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) && clean.length <= 200;
}

export function sanitizeGstin(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
}

export function sanitizeSku(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9\-_]/g, '').slice(0, 40);
}

const SPREADSHEET_ID_RE = /^[a-zA-Z0-9_-]{15,120}$/;

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,120})/.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  if (SPREADSHEET_ID_RE.test(trimmed)) return trimmed;
  return null;
}

export function safeHttpUrl(raw: string, allowLocalAsset = false): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (allowLocalAsset && /^\/src\/assets\/images\/[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (allowLocalAsset && /^\/[a-zA-Z0-9_./-]+\.(png|jpe?g|webp|svg)$/.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseAttributes(raw: string): { key: string; value: string }[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[;|]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':');
      if (idx === -1) return { key: 'Spec', value: part };
      return { key: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
    })
    .filter((entry) => entry.value.length > 0);
}

export function buildTemplateDescription(params: {
  name: string;
  category: string;
  region: string;
  attributes: string;
  min_order_qty: number;
}): string {
  const attrText = params.attributes.trim()
    ? `Key specifications include ${params.attributes.replace(/[;|]+/g, ', ')}. `
    : '';
  return `${params.name} is a commercial-grade ${params.category.toLowerCase()} line supplied across Happy Mart's ${params.region} Zone distribution network for retail shops, hotels, and corporate pantries. ${attrText}Packed for dependable bulk handling and steady kitchen or shelf turnover, with a minimum wholesale order quantity of ${params.min_order_qty} units.`;
}

export function buildTemplateInvoiceSummary(params: {
  order_id: string;
  date: string;
  client_name: string;
  status: string;
  item_count: number;
  total_units: number;
  subtotal: number;
  gst_total: number;
  grand_total: number;
  payment_terms?: string;
}): string {
  const line1 = `Order ${params.order_id} for ${params.client_name} dated ${formatDisplayDate(params.date)} — Status: ${params.status}.`;
  const line2 = `Includes ${params.item_count} SKU line${params.item_count === 1 ? '' : 's'} totaling ${params.total_units} wholesale unit${params.total_units === 1 ? '' : 's'} (Subtotal ${formatINR(params.subtotal)} + GST ${formatINR(params.gst_total)}).`;
  const line3 = `Grand Total Payable: ${formatINR(params.grand_total)}${params.payment_terms ? ` · Payment Terms: ${params.payment_terms}` : ''}.`;
  return `${line1}\n${line2}\n${line3}`;
}
