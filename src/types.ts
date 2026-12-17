import { STOCK_THRESHOLDS } from './lib/config';

export type UserRole = 'Admin' | 'Service';
export type Region = 'North' | 'South' | 'West';
export type UserRegion = 'All' | Region;
export type OrderStatus = 'Pending' | 'Packed' | 'Dispatched' | 'Delivered' | 'Cancelled';
export type ReturnReason = 'Damaged' | 'Wrong Item' | 'Expired' | 'Excess';
export type ReturnStatus = 'Pending' | 'Approved' | 'Rejected';
export type StockStatus = 'OUT OF STOCK' | 'CRITICAL STATUS' | 'LOW' | 'OK';
export type DateFilter = 'Today' | '7d' | '30d' | 'All';

export interface SheetUser {
  email: string;
  name: string;
  role: UserRole;
  region: UserRegion;
  active: boolean;
  _row?: number;
}

export interface Category {
  category: string;
  attribute_names: string;
  _row?: number;
}

export interface Product {
  product_id: string;
  sku_barcode: string;
  name: string;
  category: string;
  region: Region;
  attributes: string;
  description: string;
  image_url: string;
  cost_price?: number; // Present ONLY for Admin view; stripped from Service state
  b2b_price: number;
  gst_percent: number;
  min_order_qty: number;
  stock_qty: number;
  is_active: boolean;
  _row?: number;
}

export interface Client {
  client_id: string;
  business_name: string;
  gstin: string;
  contact_name: string;
  email: string;
  phone: string;
  region: Region;
  credit_limit: number;
  outstanding: number;
  payment_terms: string;
  _row?: number;
}

export interface Order {
  order_id: string;
  date: string; // YYYY-MM-DD
  client_id: string;
  created_by: string; // user email
  status: OrderStatus;
  subtotal: number;
  gst_total: number;
  grand_total: number;
  profit?: number; // Present ONLY for Admin view; stripped from Service state
  invoice_summary: string;
  _row?: number;
}

export interface OrderItem {
  order_id: string;
  product_id: string;
  qty: number;
  unit_price: number;
  cost_price?: number; // Present ONLY for Admin view; stripped from Service state
  line_total: number; // excl. GST or line amount
  _row?: number;
}

export interface Restock {
  restock_id: string;
  date: string;
  product_id: string;
  qty: number;
  unit_cost: number;
  done_by: string;
  _row?: number;
}

export interface ReturnRequest {
  return_id: string;
  date: string;
  order_id: string;
  client_id: string;
  product_id: string;
  qty: number;
  reason: ReturnReason;
  credit_amount: number;
  status: ReturnStatus;
  handled_by: string;
  proof_url: string;
  _row?: number;
}

export interface WorkspaceData {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  missingTabs: string[];
  sheetIds: Record<string, number>;
  users: SheetUser[];
  categories: Category[];
  products: Product[];
  clients: Client[];
  orders: Order[];
  orderItems: OrderItem[];
  restocks: Restock[];
  returns: ReturnRequest[];
  fetchedAt: number;
}

export interface DraftOrderLine {
  product_id: string;
  qty: number;
}

export type StockFilter = 'All' | 'Critical' | 'Low' | 'OK' | 'OutOfStock';

export type AppRoute =
  | { name: 'home'; tab?: 'overview' | 'stock' | 'orders' | 'clients' }
  | { name: 'products'; stockFilter?: StockFilter }
  | { name: 'product-detail'; productId: string }
  | { name: 'orders'; mineOnly?: boolean }
  | { name: 'new-order'; prefillProductId?: string }
  | { name: 'order-invoice'; orderId: string }
  | { name: 'more' }
  | { name: 'dashboard' }
  | { name: 'restock'; productId?: string }
  | { name: 'returns-approval' }
  | { name: 'credit-return'; orderId?: string }
  | { name: 'clients' }
  | { name: 'users' }
  | { name: 'settings' }
  | { name: 'profile' };

export function getStockStatus(stockQty: number): StockStatus {
  if (stockQty <= STOCK_THRESHOLDS.outOfStock) return 'OUT OF STOCK';
  if (stockQty < STOCK_THRESHOLDS.critical) return 'CRITICAL STATUS';
  if (stockQty < STOCK_THRESHOLDS.low) return 'LOW';
  return 'OK';
}

export function isCriticalOrOut(stockQty: number): boolean {
  return stockQty < STOCK_THRESHOLDS.critical;
}
