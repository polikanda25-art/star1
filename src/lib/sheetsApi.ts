import {
  ALL_SHEET_TABS,
  RESTOCK_ELIGIBLE_RETURN_REASONS,
  RESTOCK_MAX_QTY,
  RESTOCK_MIN_QTY,
  RETURN_REASONS,
  SHEET_HEADERS,
  type SheetTabName,
} from './config';
import { SEED_CATEGORIES, SEED_CLIENTS, SEED_PRODUCTS } from './seedData';
import {
  clampStr,
  extractSpreadsheetId,
  formatDateISO,
  isValidEmail,
  round2,
  safeHttpUrl,
  sanitizeGstin,
  sanitizeSku,
} from './validation';
import type {
  Category,
  Client,
  DraftOrderLine,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  Region,
  Restock,
  ReturnReason,
  ReturnRequest,
  ReturnStatus,
  SheetUser,
  UserRegion,
  UserRole,
  WorkspaceData,
} from '../types';

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEET_ID_STORAGE_KEY = 'happymart_spreadsheet_id';

export class SheetsApiError extends Error {
  status: number;
  code: string;
  isAuthError: boolean;
  isPermissionError: boolean;
  isNotFound: boolean;

  constructor(message: string, status = 0, code = 'SHEETS_ERROR') {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.code = code;
    this.isAuthError = status === 401;
    this.isPermissionError = status === 403;
    this.isNotFound = status === 404;
  }
}

export function getSavedSpreadsheetId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('sheet');
    if (fromQuery) {
      const parsed = extractSpreadsheetId(fromQuery);
      if (parsed) return parsed;
    }
    const stored = window.localStorage.getItem(SHEET_ID_STORAGE_KEY);
    if (stored) {
      const parsed = extractSpreadsheetId(stored);
      if (parsed) return parsed;
    }
    const envDefault = import.meta.env.VITE_DEFAULT_SHEET_URL as string | undefined;
    if (envDefault) {
      const parsed = extractSpreadsheetId(envDefault);
      if (parsed) return parsed;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return null;
}

export function saveSpreadsheetId(id: string): void {
  const valid = extractSpreadsheetId(id);
  if (!valid) throw new Error('Please enter a valid Google Sheets URL or spreadsheet ID.');
  try {
    window.localStorage.setItem(SHEET_ID_STORAGE_KEY, valid);
  } catch {
    // Ignore storage errors
  }
}

export function clearSavedSpreadsheetId(): void {
  try {
    window.localStorage.removeItem(SHEET_ID_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function assertValidSpreadsheetId(id: string): string {
  const clean = extractSpreadsheetId(id);
  if (!clean) throw new SheetsApiError('Invalid Google Sheet ID.', 400, 'INVALID_ID');
  return clean;
}

function colLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function quoteTab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

async function sheetsFetch<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  if (!token) {
    throw new SheetsApiError('Your Google session expired. Please sign in again.', 401, 'NO_TOKEN');
  }
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new SheetsApiError(
      'Unable to reach Google Sheets. Check your internet connection and retry.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!res.ok) {
    let apiMessage = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string; status?: string } };
      apiMessage = errJson.error?.message || '';
    } catch {
      // ignore non-json error body
    }
    if (res.status === 401) {
      throw new SheetsApiError('Your Google session expired. Please sign in again.', 401, 'UNAUTHENTICATED');
    }
    if (res.status === 403) {
      throw new SheetsApiError(
        apiMessage ||
          'You do not have access to this Google Sheet. Ask the sheet owner to share it with your Google account as Editor.',
        403,
        'PERMISSION_DENIED'
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError(
        'Google Sheet not found. Verify the link or ID and try again.',
        404,
        'NOT_FOUND'
      );
    }
    throw new SheetsApiError(
      apiMessage || `Google Sheets request failed (HTTP ${res.status}).`,
      res.status,
      'SHEETS_API_ERROR'
    );
  }

  return (await res.json()) as T;
}

function toBool(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val ?? '').replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function toStr(val: unknown): string {
  return String(val ?? '').trim();
}

function normalizeRegion(val: unknown): Region {
  const s = toStr(val).toLowerCase();
  if (s === 'north') return 'North';
  if (s === 'south') return 'South';
  return 'West';
}

function normalizeUserRegion(val: unknown): UserRegion {
  const s = toStr(val).toLowerCase();
  if (s === 'all') return 'All';
  return normalizeRegion(val);
}

function normalizeRole(val: unknown): UserRole {
  return toStr(val).toLowerCase() === 'admin' ? 'Admin' : 'Service';
}

function normalizeOrderStatus(val: unknown): OrderStatus {
  const s = toStr(val).toLowerCase();
  if (s === 'packed') return 'Packed';
  if (s === 'dispatched') return 'Dispatched';
  if (s === 'delivered') return 'Delivered';
  if (s === 'cancelled' || s === 'canceled') return 'Cancelled';
  return 'Pending';
}

function normalizeReturnReason(val: unknown): ReturnReason {
  const s = toStr(val).toLowerCase();
  if (s === 'wrong item') return 'Wrong Item';
  if (s === 'expired') return 'Expired';
  if (s === 'excess') return 'Excess';
  return 'Damaged';
}

function normalizeReturnStatus(val: unknown): ReturnStatus {
  const s = toStr(val).toLowerCase();
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  return 'Pending';
}

function nextPrefixedId(prefix: string, existingIds: string[], pad = 3): string {
  let maxNum = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`, 'i');
  for (const id of existingIds) {
    const m = re.exec(id.trim());
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, '0')}`;
}

interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

async function fetchMetadata(token: string, spreadsheetId: string): Promise<SpreadsheetMeta> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const fields = 'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)';
  return sheetsFetch<SpreadsheetMeta>(
    token,
    `${SHEETS_BASE}/${id}?fields=${encodeURIComponent(fields)}`
  );
}

export async function createSpreadsheet(
  token: string,
  title = 'Happy Mart B2B Database'
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const body = {
    properties: { title: clampStr(title, 100) || 'Happy Mart B2B Database' },
    sheets: ALL_SHEET_TABS.map((tab, index) => ({
      properties: {
        title: tab,
        index,
        gridProperties: { frozenRowCount: 1 },
      },
    })),
  };

  const created = await sheetsFetch<SpreadsheetMeta>(token, SHEETS_BASE, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  // Write exact headers into row 1 of each tab
  const data = ALL_SHEET_TABS.map((tab) => ({
    range: `${quoteTab(tab)}!A1:${colLetter(SHEET_HEADERS[tab].length - 1)}1`,
    values: [[...SHEET_HEADERS[tab]]],
  }));
  await sheetsFetch(token, `${SHEETS_BASE}/${created.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties?.title || title,
  };
}

async function batchGetTabs(
  token: string,
  spreadsheetId: string,
  tabs: SheetTabName[]
): Promise<Record<string, unknown[][]>> {
  if (tabs.length === 0) return {};
  const id = assertValidSpreadsheetId(spreadsheetId);
  const params = new URLSearchParams({
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'FORMATTED_STRING',
  });
  for (const tab of tabs) {
    const endCol = colLetter(SHEET_HEADERS[tab].length - 1);
    params.append('ranges', `${quoteTab(tab)}!A1:${endCol}5000`);
  }
  const resp = await sheetsFetch<{ valueRanges?: Array<{ range?: string; values?: unknown[][] }> }>(
    token,
    `${SHEETS_BASE}/${id}/values:batchGet?${params.toString()}`
  );
  const map: Record<string, unknown[][]> = {};
  tabs.forEach((tab, idx) => {
    map[tab] = resp.valueRanges?.[idx]?.values ?? [];
  });
  return map;
}

function mapRowsByHeader(rows: unknown[][], expectedHeaders: readonly string[]): {
  indexByCol: Record<string, number>;
  dataRows: Array<{ rowNum: number; cells: unknown[] }>;
} {
  const headerRow = (rows[0] ?? []).map((h) => toStr(h).toLowerCase());
  const indexByCol: Record<string, number> = {};
  expectedHeaders.forEach((col, fallbackIdx) => {
    const found = headerRow.indexOf(col.toLowerCase());
    indexByCol[col] = found >= 0 ? found : fallbackIdx;
  });
  const dataRows: Array<{ rowNum: number; cells: unknown[] }> = [];
  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i] ?? [];
    if (cells.every((c) => toStr(c) === '')) continue;
    dataRows.push({ rowNum: i + 1, cells });
  }
  return { indexByCol, dataRows };
}

function parseUsers(rows: unknown[][]): SheetUser[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Users);
  return dataRows
    .map(({ rowNum, cells }) => ({
      email: toStr(cells[indexByCol.email]).toLowerCase(),
      name: toStr(cells[indexByCol.name]),
      role: normalizeRole(cells[indexByCol.role]),
      region: normalizeUserRegion(cells[indexByCol.region]),
      active: toBool(cells[indexByCol.active]),
      _row: rowNum,
    }))
    .filter((u) => u.email.length > 0);
}

function parseCategories(rows: unknown[][]): Category[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Categories);
  return dataRows
    .map(({ rowNum, cells }) => ({
      category: toStr(cells[indexByCol.category]),
      attribute_names: toStr(cells[indexByCol.attribute_names]),
      _row: rowNum,
    }))
    .filter((c) => c.category.length > 0);
}

function parseProducts(rows: unknown[][]): (Product & { cost_price: number })[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Products);
  return dataRows
    .map(({ rowNum, cells }) => ({
      product_id: toStr(cells[indexByCol.product_id]),
      sku_barcode: toStr(cells[indexByCol.sku_barcode]),
      name: toStr(cells[indexByCol.name]),
      category: toStr(cells[indexByCol.category]),
      region: normalizeRegion(cells[indexByCol.region]),
      attributes: toStr(cells[indexByCol.attributes]),
      description: toStr(cells[indexByCol.description]),
      image_url: safeHttpUrl(toStr(cells[indexByCol.image_url]), true) || '',
      cost_price: toNum(cells[indexByCol.cost_price], 0),
      b2b_price: toNum(cells[indexByCol.b2b_price], 0),
      gst_percent: toNum(cells[indexByCol.gst_percent], 0),
      min_order_qty: Math.max(1, Math.round(toNum(cells[indexByCol.min_order_qty], 1))),
      stock_qty: Math.round(toNum(cells[indexByCol.stock_qty], 0)),
      is_active: toStr(cells[indexByCol.is_active]) === '' ? true : toBool(cells[indexByCol.is_active]),
      _row: rowNum,
    }))
    .filter((p) => p.product_id.length > 0);
}

function parseClients(rows: unknown[][]): Client[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Clients);
  return dataRows
    .map(({ rowNum, cells }) => ({
      client_id: toStr(cells[indexByCol.client_id]),
      business_name: toStr(cells[indexByCol.business_name]),
      gstin: toStr(cells[indexByCol.gstin]),
      contact_name: toStr(cells[indexByCol.contact_name]),
      email: toStr(cells[indexByCol.email]),
      phone: toStr(cells[indexByCol.phone]),
      region: normalizeRegion(cells[indexByCol.region]),
      credit_limit: round2(toNum(cells[indexByCol.credit_limit], 0)),
      outstanding: round2(toNum(cells[indexByCol.outstanding], 0)),
      payment_terms: toStr(cells[indexByCol.payment_terms]) || 'Net 15',
      _row: rowNum,
    }))
    .filter((c) => c.client_id.length > 0);
}

function parseOrders(rows: unknown[][]): (Order & { profit: number })[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Orders);
  return dataRows
    .map(({ rowNum, cells }) => ({
      order_id: toStr(cells[indexByCol.order_id]),
      date: toStr(cells[indexByCol.date]),
      client_id: toStr(cells[indexByCol.client_id]),
      created_by: toStr(cells[indexByCol.created_by]).toLowerCase(),
      status: normalizeOrderStatus(cells[indexByCol.status]),
      subtotal: round2(toNum(cells[indexByCol.subtotal], 0)),
      gst_total: round2(toNum(cells[indexByCol.gst_total], 0)),
      grand_total: round2(toNum(cells[indexByCol.grand_total], 0)),
      profit: round2(toNum(cells[indexByCol.profit], 0)),
      invoice_summary: toStr(cells[indexByCol.invoice_summary]),
      _row: rowNum,
    }))
    .filter((o) => o.order_id.length > 0);
}

function parseOrderItems(rows: unknown[][]): (OrderItem & { cost_price: number })[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Order_Items);
  return dataRows
    .map(({ rowNum, cells }) => ({
      order_id: toStr(cells[indexByCol.order_id]),
      product_id: toStr(cells[indexByCol.product_id]),
      qty: Math.round(toNum(cells[indexByCol.qty], 0)),
      unit_price: round2(toNum(cells[indexByCol.unit_price], 0)),
      cost_price: round2(toNum(cells[indexByCol.cost_price], 0)),
      line_total: round2(toNum(cells[indexByCol.line_total], 0)),
      _row: rowNum,
    }))
    .filter((it) => it.order_id.length > 0 && it.product_id.length > 0);
}

function parseRestocks(rows: unknown[][]): Restock[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Restocks);
  return dataRows
    .map(({ rowNum, cells }) => ({
      restock_id: toStr(cells[indexByCol.restock_id]),
      date: toStr(cells[indexByCol.date]),
      product_id: toStr(cells[indexByCol.product_id]),
      qty: Math.round(toNum(cells[indexByCol.qty], 0)),
      unit_cost: round2(toNum(cells[indexByCol.unit_cost], 0)),
      done_by: toStr(cells[indexByCol.done_by]).toLowerCase(),
      _row: rowNum,
    }))
    .filter((r) => r.restock_id.length > 0);
}

function parseReturns(rows: unknown[][]): ReturnRequest[] {
  const { indexByCol, dataRows } = mapRowsByHeader(rows, SHEET_HEADERS.Returns);
  return dataRows
    .map(({ rowNum, cells }) => ({
      return_id: toStr(cells[indexByCol.return_id]),
      date: toStr(cells[indexByCol.date]),
      order_id: toStr(cells[indexByCol.order_id]),
      client_id: toStr(cells[indexByCol.client_id]),
      product_id: toStr(cells[indexByCol.product_id]),
      qty: Math.round(toNum(cells[indexByCol.qty], 0)),
      reason: normalizeReturnReason(cells[indexByCol.reason]),
      credit_amount: round2(toNum(cells[indexByCol.credit_amount], 0)),
      status: normalizeReturnStatus(cells[indexByCol.status]),
      handled_by: toStr(cells[indexByCol.handled_by]).toLowerCase(),
      proof_url: safeHttpUrl(toStr(cells[indexByCol.proof_url]), false) || '',
      _row: rowNum,
    }))
    .filter((r) => r.return_id.length > 0);
}

export async function fetchWorkspace(token: string, spreadsheetId: string): Promise<WorkspaceData> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const meta = await fetchMetadata(token, id);
  const sheetIds: Record<string, number> = {};
  for (const s of meta.sheets ?? []) {
    if (s.properties?.title && typeof s.properties.sheetId === 'number') {
      sheetIds[s.properties.title] = s.properties.sheetId;
    }
  }
  const existingTabs = ALL_SHEET_TABS.filter((t) => Object.prototype.hasOwnProperty.call(sheetIds, t));
  const missingTabs = ALL_SHEET_TABS.filter((t) => !Object.prototype.hasOwnProperty.call(sheetIds, t));

  const valuesMap = await batchGetTabs(token, id, existingTabs);

  return {
    spreadsheetId: id,
    spreadsheetTitle: meta.properties?.title || 'Happy Mart Database',
    spreadsheetUrl: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${id}/edit`,
    missingTabs,
    sheetIds,
    users: parseUsers(valuesMap.Users ?? []),
    categories: parseCategories(valuesMap.Categories ?? []),
    products: parseProducts(valuesMap.Products ?? []),
    clients: parseClients(valuesMap.Clients ?? []),
    orders: parseOrders(valuesMap.Orders ?? []).sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.order_id.localeCompare(a.order_id);
    }),
    orderItems: parseOrderItems(valuesMap.Order_Items ?? []),
    restocks: parseRestocks(valuesMap.Restocks ?? []).sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.restock_id.localeCompare(a.restock_id);
    }),
    returns: parseReturns(valuesMap.Returns ?? []).sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.return_id.localeCompare(a.return_id);
    }),
    fetchedAt: Date.now(),
  };
}

export function resolveUserAccess(
  workspace: WorkspaceData,
  signedInEmail: string | null | undefined
): { status: 'uninitialized' | 'ok' | 'missing' | 'inactive'; user?: SheetUser } {
  const email = (signedInEmail || '').trim().toLowerCase();
  if (workspace.missingTabs.includes('Users') || workspace.users.length === 0) {
    return { status: 'uninitialized' };
  }
  const match = workspace.users.find((u) => u.email.toLowerCase() === email);
  if (!match) return { status: 'missing' };
  if (!match.active) return { status: 'inactive', user: match };
  return { status: 'ok', user: match };
}

// Strip restricted fields (cost_price, profit) and filter Service data cleanly before entering UI state
export function projectWorkspaceForRole(
  workspace: WorkspaceData,
  role: UserRole,
  userEmail: string
): WorkspaceData {
  if (role === 'Admin') return workspace;
  const email = userEmail.toLowerCase();
  const ownOrders = workspace.orders
    .filter((o) => o.created_by.toLowerCase() === email)
    .map(({ profit: _p, ...rest }) => rest);
  const ownOrderIds = new Set(ownOrders.map((o) => o.order_id));

  return {
    ...workspace,
    users: workspace.users.filter((u) => u.email.toLowerCase() === email),
    products: workspace.products.map(({ cost_price: _c, ...rest }) => rest),
    orders: ownOrders,
    orderItems: workspace.orderItems
      .filter((it) => ownOrderIds.has(it.order_id))
      .map(({ cost_price: _c, ...rest }) => rest),
    restocks: [], // Restocks are Admin-only
    returns: workspace.returns.filter((r) => ownOrderIds.has(r.order_id)),
  };
}

export interface SetupDatabaseResult {
  tabsCreated: string[];
  headersWritten: string[];
  categoriesAdded: number;
  productsAdded: number;
  clientsAdded: number;
  usersAdded: number;
}

export async function setupDatabase(
  token: string,
  spreadsheetId: string,
  params: {
    adminEmail: string;
    adminName?: string;
    serviceEmail?: string;
    serviceName?: string;
  }
): Promise<SetupDatabaseResult> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const adminEmail = params.adminEmail.trim().toLowerCase();
  if (!isValidEmail(adminEmail)) {
    throw new SheetsApiError('Please provide a valid Admin Gmail address.', 400, 'INVALID_EMAIL');
  }
  const serviceEmail = (params.serviceEmail || '').trim().toLowerCase();
  if (serviceEmail && !isValidEmail(serviceEmail)) {
    throw new SheetsApiError('Please provide a valid Service Gmail address or leave it blank.', 400, 'INVALID_EMAIL');
  }

  const meta = await fetchMetadata(token, id);
  const existingTitles = new Set((meta.sheets ?? []).map((s) => s.properties?.title || ''));
  const missingTabs = ALL_SHEET_TABS.filter((t) => !existingTitles.has(t));

  // 1. Add missing tabs (never overwrite/delete existing tabs)
  if (missingTabs.length > 0) {
    await sheetsFetch(token, `${SHEETS_BASE}/${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((tab) => ({
          addSheet: {
            properties: {
              title: tab,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  // 2. Read current contents of all 8 tabs
  const valuesMap = await batchGetTabs(token, id, ALL_SHEET_TABS);

  // 3. Write headers ONLY if row 1 is empty
  const headerUpdates: Array<{ range: string; values: unknown[][] }> = [];
  const headersWritten: string[] = [];
  for (const tab of ALL_SHEET_TABS) {
    const rows = valuesMap[tab] ?? [];
    const firstRow = rows[0] ?? [];
    const isEmptyHeader = firstRow.length === 0 || firstRow.every((c) => toStr(c) === '');
    if (isEmptyHeader) {
      headerUpdates.push({
        range: `${quoteTab(tab)}!A1:${colLetter(SHEET_HEADERS[tab].length - 1)}1`,
        values: [[...SHEET_HEADERS[tab]]],
      });
      headersWritten.push(tab);
    }
  }
  if (headerUpdates.length > 0) {
    await sheetsFetch(token, `${SHEETS_BASE}/${id}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'RAW', data: headerUpdates }),
    });
  }

  // 4. Append ONLY missing records (never overwrite or duplicate existing data)
  const existingUsers = new Set(parseUsers(valuesMap.Users ?? []).map((u) => u.email.toLowerCase()));
  const existingCategories = new Set(
    parseCategories(valuesMap.Categories ?? []).map((c) => c.category.toLowerCase())
  );
  const existingProducts = new Set(
    parseProducts(valuesMap.Products ?? []).map((p) => p.product_id.toUpperCase())
  );
  const existingClients = new Set(
    parseClients(valuesMap.Clients ?? []).map((c) => c.client_id.toUpperCase())
  );

  const userRowsToAdd: unknown[][] = [];
  if (!existingUsers.has(adminEmail)) {
    userRowsToAdd.push([
      adminEmail,
      clampStr(params.adminName || adminEmail.split('@')[0] || 'Admin', 80),
      'Admin',
      'All',
      true,
    ]);
    existingUsers.add(adminEmail);
  }
  if (serviceEmail && !existingUsers.has(serviceEmail)) {
    userRowsToAdd.push([
      serviceEmail,
      clampStr(params.serviceName || serviceEmail.split('@')[0] || 'Field Service', 80),
      'Service',
      'West',
      true,
    ]);
    existingUsers.add(serviceEmail);
  }

  const categoryRowsToAdd = SEED_CATEGORIES.filter(
    (c) => !existingCategories.has(c.category.toLowerCase())
  ).map((c) => [c.category, c.attribute_names]);

  const productRowsToAdd = SEED_PRODUCTS.filter(
    (p) => !existingProducts.has(p.product_id.toUpperCase())
  ).map((p) => [
    p.product_id,
    p.sku_barcode,
    p.name,
    p.category,
    p.region,
    p.attributes,
    p.description,
    p.image_url,
    p.cost_price,
    p.b2b_price,
    p.gst_percent,
    p.min_order_qty,
    p.stock_qty,
    p.is_active,
  ]);

  const clientRowsToAdd = SEED_CLIENTS.filter(
    (c) => !existingClients.has(c.client_id.toUpperCase())
  ).map((c) => [
    c.client_id,
    c.business_name,
    c.gstin,
    c.contact_name,
    c.email,
    c.phone,
    c.region,
    c.credit_limit,
    c.outstanding,
    c.payment_terms,
  ]);

  if (userRowsToAdd.length > 0) await appendRows(token, id, 'Users', userRowsToAdd);
  if (categoryRowsToAdd.length > 0) await appendRows(token, id, 'Categories', categoryRowsToAdd);
  if (productRowsToAdd.length > 0) await appendRows(token, id, 'Products', productRowsToAdd);
  if (clientRowsToAdd.length > 0) await appendRows(token, id, 'Clients', clientRowsToAdd);

  // Orders, Order_Items, Restocks, Returns intentionally stay empty (headers only)
  return {
    tabsCreated: missingTabs,
    headersWritten,
    categoriesAdded: categoryRowsToAdd.length,
    productsAdded: productRowsToAdd.length,
    clientsAdded: clientRowsToAdd.length,
    usersAdded: userRowsToAdd.length,
  };
}

async function appendRows(
  token: string,
  spreadsheetId: string,
  tab: SheetTabName,
  rows: unknown[][]
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const range = `${quoteTab(tab)}!A1`;
  const url = `${SHEETS_BASE}/${id}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  await sheetsFetch(token, url, {
    method: 'POST',
    body: JSON.stringify({ values: rows }),
  });
}

async function batchUpdateCells(
  token: string,
  spreadsheetId: string,
  updates: Array<{ range: string; values: unknown[][] }>
): Promise<void> {
  if (updates.length === 0) return;
  const id = assertValidSpreadsheetId(spreadsheetId);
  await sheetsFetch(token, `${SHEETS_BASE}/${id}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data: updates }),
  });
}

export async function createOrder(
  token: string,
  spreadsheetId: string,
  actorEmail: string,
  params: { client_id: string; lines: DraftOrderLine[] }
): Promise<{ order_id: string; grand_total: number }> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  if (params.lines.length === 0) {
    throw new SheetsApiError('Add at least one line item before placing an order.', 400);
  }

  // Re-fetch live Products, Clients, and Orders to guard against stale stock/credit
  const valuesMap = await batchGetTabs(token, id, ['Products', 'Clients', 'Orders']);
  const liveProducts = parseProducts(valuesMap.Products ?? []);
  const liveClients = parseClients(valuesMap.Clients ?? []);
  const liveOrders = parseOrders(valuesMap.Orders ?? []);

  const client = liveClients.find((c) => c.client_id === params.client_id);
  if (!client || !client._row) {
    throw new SheetsApiError('Selected client was not found in the Google Sheet.', 404);
  }

  // Aggregate quantities per product_id
  const qtyByProduct = new Map<string, number>();
  for (const line of params.lines) {
    if (!Number.isInteger(line.qty) || line.qty <= 0) {
      throw new SheetsApiError('All line quantities must be positive whole numbers.', 400);
    }
    qtyByProduct.set(line.product_id, (qtyByProduct.get(line.product_id) ?? 0) + line.qty);
  }

  let subtotal = 0;
  let gstTotal = 0;
  let profit = 0;

  const preparedLines: Array<{
    product: Product & { cost_price: number };
    qty: number;
    lineSubtotal: number;
  }> = [];

  for (const [productId, qty] of qtyByProduct) {
    const product = liveProducts.find((p) => p.product_id === productId);
    if (!product || !product._row) {
      throw new SheetsApiError(`Product ${productId} is no longer in the sheet.`, 404);
    }
    if (!product.is_active) {
      throw new SheetsApiError(`${product.name} is inactive and cannot be ordered.`, 400);
    }
    if (qty < product.min_order_qty) {
      throw new SheetsApiError(
        `${product.name} requires a minimum order quantity of ${product.min_order_qty}.`,
        400
      );
    }
    if (qty > product.stock_qty) {
      throw new SheetsApiError(
        `Insufficient stock for ${product.name}. Only ${product.stock_qty} available.`,
        400
      );
    }
    const lineSubtotal = round2(qty * product.b2b_price);
    const lineGst = round2((lineSubtotal * product.gst_percent) / 100);
    const lineProfit = round2((product.b2b_price - product.cost_price) * qty);
    subtotal = round2(subtotal + lineSubtotal);
    gstTotal = round2(gstTotal + lineGst);
    profit = round2(profit + lineProfit);
    preparedLines.push({ product, qty, lineSubtotal });
  }

  const grandTotal = round2(subtotal + gstTotal);
  const newOutstanding = round2(client.outstanding + grandTotal);
  if (newOutstanding > client.credit_limit) {
    throw new SheetsApiError(
      `Credit limit exceeded. Available credit for ${client.business_name} is ₹${round2(
        Math.max(0, client.credit_limit - client.outstanding)
      ).toLocaleString('en-IN')}.`,
      400
    );
  }

  const orderId = nextPrefixedId(
    'ORD-',
    liveOrders.map((o) => o.order_id),
    4
  );
  const today = formatDateISO(new Date());

  // Append Order & Order_Items
  await appendRows(token, id, 'Orders', [
    [
      orderId,
      today,
      client.client_id,
      actorEmail.toLowerCase(),
      'Pending',
      subtotal,
      gstTotal,
      grandTotal,
      profit,
      '',
    ],
  ]);

  await appendRows(
    token,
    id,
    'Order_Items',
    preparedLines.map(({ product, qty, lineSubtotal }) => [
      orderId,
      product.product_id,
      qty,
      product.b2b_price,
      product.cost_price,
      lineSubtotal,
    ])
  );

  // Deduct stock & update client outstanding
  const stockCol = colLetter(SHEET_HEADERS.Products.indexOf('stock_qty'));
  const outstandingCol = colLetter(SHEET_HEADERS.Clients.indexOf('outstanding'));
  const cellUpdates: Array<{ range: string; values: unknown[][] }> = preparedLines.map(
    ({ product, qty }) => ({
      range: `${quoteTab('Products')}!${stockCol}${product._row}`,
      values: [[product.stock_qty - qty]],
    })
  );
  cellUpdates.push({
    range: `${quoteTab('Clients')}!${outstandingCol}${client._row}`,
    values: [[newOutstanding]],
  });

  await batchUpdateCells(token, id, cellUpdates);
  return { order_id: orderId, grand_total: grandTotal };
}

export async function updateOrderStatus(
  token: string,
  spreadsheetId: string,
  orderId: string,
  status: OrderStatus
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const valuesMap = await batchGetTabs(token, id, ['Orders']);
  const orders = parseOrders(valuesMap.Orders ?? []);
  const order = orders.find((o) => o.order_id === orderId);
  if (!order || !order._row) throw new SheetsApiError('Order not found.', 404);
  const col = colLetter(SHEET_HEADERS.Orders.indexOf('status'));
  await batchUpdateCells(token, id, [
    { range: `${quoteTab('Orders')}!${col}${order._row}`, values: [[status]] },
  ]);
}

export async function saveOrderInvoiceSummary(
  token: string,
  spreadsheetId: string,
  orderId: string,
  summary: string
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const valuesMap = await batchGetTabs(token, id, ['Orders']);
  const orders = parseOrders(valuesMap.Orders ?? []);
  const order = orders.find((o) => o.order_id === orderId);
  if (!order || !order._row) throw new SheetsApiError('Order not found.', 404);
  const col = colLetter(SHEET_HEADERS.Orders.indexOf('invoice_summary'));
  await batchUpdateCells(token, id, [
    {
      range: `${quoteTab('Orders')}!${col}${order._row}`,
      values: [[clampStr(summary, 1000)]],
    },
  ]);
}

export async function createRestock(
  token: string,
  spreadsheetId: string,
  actorEmail: string,
  params: { product_id: string; qty: number; unit_cost: number; updateCostPrice?: boolean }
): Promise<{ restock_id: string; new_stock: number }> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  if (!Number.isInteger(params.qty) || params.qty < RESTOCK_MIN_QTY || params.qty > RESTOCK_MAX_QTY) {
    throw new SheetsApiError(
      `Restock quantity must be a whole number between ${RESTOCK_MIN_QTY} and ${RESTOCK_MAX_QTY}.`,
      400
    );
  }
  if (!Number.isFinite(params.unit_cost) || params.unit_cost <= 0) {
    throw new SheetsApiError('Unit cost must be greater than 0.', 400);
  }

  const valuesMap = await batchGetTabs(token, id, ['Products', 'Restocks']);
  const products = parseProducts(valuesMap.Products ?? []);
  const restocks = parseRestocks(valuesMap.Restocks ?? []);
  const product = products.find((p) => p.product_id === params.product_id);
  if (!product || !product._row) throw new SheetsApiError('Product not found.', 404);

  const restockId = nextPrefixedId(
    'RST-',
    restocks.map((r) => r.restock_id),
    4
  );
  const today = formatDateISO(new Date());
  const newStock = product.stock_qty + params.qty;

  await appendRows(token, id, 'Restocks', [
    [restockId, today, product.product_id, params.qty, round2(params.unit_cost), actorEmail.toLowerCase()],
  ]);

  const stockCol = colLetter(SHEET_HEADERS.Products.indexOf('stock_qty'));
  const updates: Array<{ range: string; values: unknown[][] }> = [
    { range: `${quoteTab('Products')}!${stockCol}${product._row}`, values: [[newStock]] },
  ];
  if (params.updateCostPrice) {
    const costCol = colLetter(SHEET_HEADERS.Products.indexOf('cost_price'));
    updates.push({
      range: `${quoteTab('Products')}!${costCol}${product._row}`,
      values: [[round2(params.unit_cost)]],
    });
  }
  await batchUpdateCells(token, id, updates);
  return { restock_id: restockId, new_stock: newStock };
}

export async function submitReturnRequest(
  token: string,
  spreadsheetId: string,
  params: {
    actorEmail: string;
    actorRole: UserRole;
    client_id: string;
    order_id: string;
    product_id: string;
    qty: number;
    reason: ReturnReason;
    proof_url: string;
  }
): Promise<{ return_id: string; credit_amount: number }> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  if (!Number.isInteger(params.qty) || params.qty <= 0) {
    throw new SheetsApiError('Return quantity must be a positive whole number.', 400);
  }
  if (!RETURN_REASONS.includes(params.reason)) {
    throw new SheetsApiError('Please select a valid return reason.', 400);
  }
  const cleanProof = params.proof_url.trim();
  if (cleanProof && !safeHttpUrl(cleanProof, false)) {
    throw new SheetsApiError('Proof URL must start with https:// or http://.', 400);
  }

  const valuesMap = await batchGetTabs(token, id, ['Orders', 'Order_Items', 'Products', 'Returns']);
  const orders = parseOrders(valuesMap.Orders ?? []);
  const items = parseOrderItems(valuesMap.Order_Items ?? []);
  const products = parseProducts(valuesMap.Products ?? []);
  const returns = parseReturns(valuesMap.Returns ?? []);

  const order = orders.find((o) => o.order_id === params.order_id && o.client_id === params.client_id);
  if (!order) throw new SheetsApiError('Matching order not found for this client.', 404);
  if (params.actorRole === 'Service' && order.created_by.toLowerCase() !== params.actorEmail.toLowerCase()) {
    throw new SheetsApiError('Service staff can only submit return requests for their own orders.', 403);
  }
  if (order.status === 'Cancelled') {
    throw new SheetsApiError('Cannot submit a return for a cancelled order.', 400);
  }

  const orderLines = items.filter(
    (it) => it.order_id === params.order_id && it.product_id === params.product_id
  );
  const boughtQty = orderLines.reduce((sum, it) => sum + it.qty, 0);
  if (boughtQty <= 0) {
    throw new SheetsApiError('That product is not in the selected order.', 400);
  }

  const alreadyReturned = returns
    .filter(
      (r) =>
        r.order_id === params.order_id &&
        r.product_id === params.product_id &&
        (r.status === 'Pending' || r.status === 'Approved')
    )
    .reduce((sum, r) => sum + r.qty, 0);

  const remaining = boughtQty - alreadyReturned;
  if (params.qty > remaining) {
    throw new SheetsApiError(
      `Only ${remaining} unit${remaining === 1 ? '' : 's'} remain eligible for return on this order (${boughtQty} bought, ${alreadyReturned} pending/approved).`,
      400
    );
  }

  const unitPrice = orderLines[0].unit_price;
  const product = products.find((p) => p.product_id === params.product_id);
  const gstPercent = product ? product.gst_percent : 0;
  const creditAmount = round2(params.qty * unitPrice * (1 + gstPercent / 100));

  const returnId = nextPrefixedId(
    'RET-',
    returns.map((r) => r.return_id),
    4
  );
  const today = formatDateISO(new Date());

  await appendRows(token, id, 'Returns', [
    [
      returnId,
      today,
      params.order_id,
      params.client_id,
      params.product_id,
      params.qty,
      params.reason,
      creditAmount,
      'Pending',
      '',
      cleanProof,
    ],
  ]);

  return { return_id: returnId, credit_amount: creditAmount };
}

export async function decideReturnRequest(
  token: string,
  spreadsheetId: string,
  actorEmail: string,
  returnId: string,
  decision: Extract<ReturnStatus, 'Approved' | 'Rejected'>
): Promise<{ restocked: boolean }> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const valuesMap = await batchGetTabs(token, id, ['Returns', 'Clients', 'Products']);
  const returns = parseReturns(valuesMap.Returns ?? []);
  const clients = parseClients(valuesMap.Clients ?? []);
  const products = parseProducts(valuesMap.Products ?? []);

  const ret = returns.find((r) => r.return_id === returnId);
  if (!ret || !ret._row) throw new SheetsApiError('Return request not found.', 404);
  if (ret.status !== 'Pending') {
    throw new SheetsApiError(
      `Return ${returnId} was already ${ret.status.toLowerCase()} and cannot be changed.`,
      409
    );
  }

  const statusCol = colLetter(SHEET_HEADERS.Returns.indexOf('status'));
  const handledCol = colLetter(SHEET_HEADERS.Returns.indexOf('handled_by'));
  const updates: Array<{ range: string; values: unknown[][] }> = [
    { range: `${quoteTab('Returns')}!${statusCol}${ret._row}`, values: [[decision]] },
    { range: `${quoteTab('Returns')}!${handledCol}${ret._row}`, values: [[actorEmail.toLowerCase()]] },
  ];

  let restocked = false;
  if (decision === 'Approved') {
    const client = clients.find((c) => c.client_id === ret.client_id);
    if (client && client._row) {
      const outCol = colLetter(SHEET_HEADERS.Clients.indexOf('outstanding'));
      const nextOutstanding = Math.max(0, round2(client.outstanding - ret.credit_amount));
      updates.push({
        range: `${quoteTab('Clients')}!${outCol}${client._row}`,
        values: [[nextOutstanding]],
      });
    }
    if ((RESTOCK_ELIGIBLE_RETURN_REASONS as readonly string[]).includes(ret.reason)) {
      const product = products.find((p) => p.product_id === ret.product_id);
      if (product && product._row) {
        const stockCol = colLetter(SHEET_HEADERS.Products.indexOf('stock_qty'));
        updates.push({
          range: `${quoteTab('Products')}!${stockCol}${product._row}`,
          values: [[product.stock_qty + ret.qty]],
        });
        restocked = true;
      }
    }
  }

  await batchUpdateCells(token, id, updates);
  return { restocked };
}

export async function upsertProduct(
  token: string,
  spreadsheetId: string,
  input: Omit<Product, 'product_id' | '_row'> & { cost_price: number },
  existingProductId?: string
): Promise<string> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const name = clampStr(input.name, 120);
  if (name.length < 2) throw new SheetsApiError('Product name is required.', 400);
  if (input.b2b_price <= 0) throw new SheetsApiError('B2B price must be greater than 0.', 400);
  if (input.cost_price < 0) throw new SheetsApiError('Cost price cannot be negative.', 400);
  if (!Number.isInteger(input.min_order_qty) || input.min_order_qty < 1) {
    throw new SheetsApiError('Minimum order quantity must be at least 1.', 400);
  }
  if (!Number.isInteger(input.stock_qty) || input.stock_qty < 0) {
    throw new SheetsApiError('Stock quantity must be 0 or greater.', 400);
  }
  const cleanImg = input.image_url.trim();
  if (cleanImg && !safeHttpUrl(cleanImg, true)) {
    throw new SheetsApiError('Image URL must be a valid http(s) link or local asset path.', 400);
  }

  const valuesMap = await batchGetTabs(token, id, ['Products']);
  const products = parseProducts(valuesMap.Products ?? []);

  const rowValues = (pid: string): unknown[] => [
    pid,
    sanitizeSku(input.sku_barcode || pid),
    name,
    clampStr(input.category, 60) || 'Grains & Pulses',
    input.region,
    clampStr(input.attributes, 300),
    clampStr(input.description, 800),
    cleanImg,
    round2(input.cost_price),
    round2(input.b2b_price),
    round2(input.gst_percent),
    input.min_order_qty,
    input.stock_qty,
    Boolean(input.is_active),
  ];

  if (existingProductId) {
    const existing = products.find((p) => p.product_id === existingProductId);
    if (!existing || !existing._row) throw new SheetsApiError('Product not found.', 404);
    const endCol = colLetter(SHEET_HEADERS.Products.length - 1);
    await batchUpdateCells(token, id, [
      { range: `${quoteTab('Products')}!A${existing._row}:${endCol}${existing._row}`, values: [rowValues(existing.product_id)] },
    ]);
    return existing.product_id;
  }

  const newId = nextPrefixedId(
    'P',
    products.map((p) => p.product_id),
    3
  );
  await appendRows(token, id, 'Products', [rowValues(newId)]);
  return newId;
}

export async function upsertClient(
  token: string,
  spreadsheetId: string,
  input: Omit<Client, 'client_id' | '_row'>,
  existingClientId?: string
): Promise<string> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const businessName = clampStr(input.business_name, 120);
  if (businessName.length < 2) throw new SheetsApiError('Business name is required.', 400);
  if (input.credit_limit < 0) throw new SheetsApiError('Credit limit cannot be negative.', 400);

  const valuesMap = await batchGetTabs(token, id, ['Clients']);
  const clients = parseClients(valuesMap.Clients ?? []);

  const rowValues = (cid: string): unknown[] => [
    cid,
    businessName,
    sanitizeGstin(input.gstin),
    clampStr(input.contact_name, 100),
    clampStr(input.email.toLowerCase(), 200),
    clampStr(input.phone, 32),
    input.region,
    round2(input.credit_limit),
    round2(Math.max(0, input.outstanding)),
    clampStr(input.payment_terms, 40) || 'Net 15',
  ];

  if (existingClientId) {
    const existing = clients.find((c) => c.client_id === existingClientId);
    if (!existing || !existing._row) throw new SheetsApiError('Client not found.', 404);
    const endCol = colLetter(SHEET_HEADERS.Clients.length - 1);
    await batchUpdateCells(token, id, [
      { range: `${quoteTab('Clients')}!A${existing._row}:${endCol}${existing._row}`, values: [rowValues(existing.client_id)] },
    ]);
    return existing.client_id;
  }

  const newId = nextPrefixedId(
    'C',
    clients.map((c) => c.client_id),
    3
  );
  await appendRows(token, id, 'Clients', [rowValues(newId)]);
  return newId;
}

export async function deleteRowByKey(
  token: string,
  spreadsheetId: string,
  tab: 'Clients' | 'Users',
  rowNum: number,
  sheetId: number
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  await sheetsFetch(token, `${SHEETS_BASE}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNum - 1,
              endIndex: rowNum,
            },
          },
        },
      ],
    }),
  });
}

export async function upsertUser(
  token: string,
  spreadsheetId: string,
  input: Omit<SheetUser, '_row'>,
  existingEmail?: string
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const email = input.email.trim().toLowerCase();
  if (!isValidEmail(email)) throw new SheetsApiError('Please enter a valid email address.', 400);

  const valuesMap = await batchGetTabs(token, id, ['Users']);
  const users = parseUsers(valuesMap.Users ?? []);
  const row = [
    email,
    clampStr(input.name || email.split('@')[0], 100),
    input.role,
    input.region,
    Boolean(input.active),
  ];

  const targetKey = (existingEmail || '').trim().toLowerCase();
  const existing = targetKey ? users.find((u) => u.email === targetKey) : undefined;
  if (existing && existing._row) {
    if (email !== targetKey && users.some((u) => u.email === email)) {
      throw new SheetsApiError('A staff user with that email already exists.', 409);
    }
    await batchUpdateCells(token, id, [
      { range: `${quoteTab('Users')}!A${existing._row}:E${existing._row}`, values: [row] },
    ]);
    return;
  }

  if (users.some((u) => u.email === email)) {
    throw new SheetsApiError('A staff user with that email already exists.', 409);
  }
  await appendRows(token, id, 'Users', [row]);
}

export async function addCategory(
  token: string,
  spreadsheetId: string,
  category: string,
  attributeNames: string
): Promise<void> {
  const id = assertValidSpreadsheetId(spreadsheetId);
  const clean = clampStr(category, 60);
  if (clean.length < 2) throw new SheetsApiError('Category name is required.', 400);
  const valuesMap = await batchGetTabs(token, id, ['Categories']);
  const existing = parseCategories(valuesMap.Categories ?? []);
  if (existing.some((c) => c.category.toLowerCase() === clean.toLowerCase())) {
    throw new SheetsApiError('That category already exists.', 409);
  }
  await appendRows(token, id, 'Categories', [[clean, clampStr(attributeNames, 200)]]);
}
