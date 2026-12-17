export const APP_NAME = 'Happy Mart';
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const OAUTH_SCOPES = [SHEETS_SCOPE] as const;

export const DEFAULT_ADMIN_EMAIL = 'polikanda25@gmail.com';
export const SHARED_APP_URL =
  'https://ais-pre-intnbuk7vmsmy54nbputmc-614240090832.asia-northeast1.run.app';

// Central stock threshold configuration (strictly matches spec)
export const STOCK_THRESHOLDS = {
  outOfStock: 0, // stock <= 0 => OUT OF STOCK
  critical: 10, // stock < 10 => CRITICAL STATUS
  low: 25, // stock < 25 => LOW; else OK
} as const;

// Business rule constants
export const HIGH_VALUE_ORDER_THRESHOLD = 50000;
export const MONTHLY_SALES_TARGET = 500000;
export const RESTOCK_MIN_QTY = 1;
export const RESTOCK_MAX_QTY = 10000;

export const REGIONS = ['North', 'South', 'West'] as const;
export const USER_REGIONS = ['All', 'North', 'South', 'West'] as const;
export const ORDER_STATUSES = ['Pending', 'Packed', 'Dispatched', 'Delivered', 'Cancelled'] as const;
export const RETURN_REASONS = ['Damaged', 'Wrong Item', 'Expired', 'Excess'] as const;
export const RESTOCK_ELIGIBLE_RETURN_REASONS = ['Wrong Item', 'Excess'] as const;
export const PAYMENT_TERMS = ['Immediate', 'Net 7', 'Net 15', 'Net 30', 'Net 45'] as const;
export const GST_RATES = [0, 5, 12, 18, 28] as const;

// Exact Google Sheets tab names and column headers
export const SHEET_HEADERS = {
  Users: ['email', 'name', 'role', 'region', 'active'],
  Categories: ['category', 'attribute_names'],
  Products: [
    'product_id',
    'sku_barcode',
    'name',
    'category',
    'region',
    'attributes',
    'description',
    'image_url',
    'cost_price',
    'b2b_price',
    'gst_percent',
    'min_order_qty',
    'stock_qty',
    'is_active',
  ],
  Clients: [
    'client_id',
    'business_name',
    'gstin',
    'contact_name',
    'email',
    'phone',
    'region',
    'credit_limit',
    'outstanding',
    'payment_terms',
  ],
  Orders: [
    'order_id',
    'date',
    'client_id',
    'created_by',
    'status',
    'subtotal',
    'gst_total',
    'grand_total',
    'profit',
    'invoice_summary',
  ],
  Order_Items: ['order_id', 'product_id', 'qty', 'unit_price', 'cost_price', 'line_total'],
  Restocks: ['restock_id', 'date', 'product_id', 'qty', 'unit_cost', 'done_by'],
  Returns: [
    'return_id',
    'date',
    'order_id',
    'client_id',
    'product_id',
    'qty',
    'reason',
    'credit_amount',
    'status',
    'handled_by',
    'proof_url',
  ],
} as const;

export type SheetTabName = keyof typeof SHEET_HEADERS;
export const ALL_SHEET_TABS = Object.keys(SHEET_HEADERS) as SheetTabName[];
