import React, { useMemo } from 'react';
import {
  EmptyStateCard,
  ErrorBanner,
  HighValueBadge,
  Icon,
  OrderStatusBadge,
  ProductImage,
  StockStatusBadge,
} from '../components/UiPrimitives';
import { HIGH_VALUE_ORDER_THRESHOLD, STOCK_THRESHOLDS } from '../lib/config';
import { formatDisplayDate, formatINR, formatINRCompact } from '../lib/validation';
import {
  getStockStatus,
  isCriticalOrOut,
  type AppRoute,
  type SheetUser,
  type UserRole,
  type WorkspaceData,
} from '../types';

type HomeTab = 'overview' | 'stock' | 'orders' | 'clients';

interface HomeScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  activeTab: HomeTab;
  onTabChange: (tab: HomeTab) => void;
  onNavigate: (route: AppRoute) => void;
  onRefresh: () => void;
  refreshing: boolean;
  refreshError: string | null;
}

export function HomeScreen({
  workspace,
  currentUser,
  viewRole,
  activeTab,
  onTabChange,
  onNavigate,
  onRefresh,
  refreshing,
  refreshError,
}: HomeScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const activeProducts = useMemo(
    () => workspace.products.filter((p) => p.is_active),
    [workspace.products]
  );

  const outOfStock = useMemo(
    () => activeProducts.filter((p) => p.stock_qty <= STOCK_THRESHOLDS.outOfStock),
    [activeProducts]
  );
  const criticalOnly = useMemo(
    () =>
      activeProducts.filter(
        (p) => p.stock_qty > STOCK_THRESHOLDS.outOfStock && p.stock_qty < STOCK_THRESHOLDS.critical
      ),
    [activeProducts]
  );
  const lowOnly = useMemo(
    () =>
      activeProducts.filter(
        (p) => p.stock_qty >= STOCK_THRESHOLDS.critical && p.stock_qty < STOCK_THRESHOLDS.low
      ),
    [activeProducts]
  );
  const criticalAll = useMemo(
    () =>
      activeProducts
        .filter((p) => isCriticalOrOut(p.stock_qty))
        .sort((a, b) => a.stock_qty - b.stock_qty),
    [activeProducts]
  );

  const nonCancelledOrders = useMemo(
    () => workspace.orders.filter((o) => o.status !== 'Cancelled'),
    [workspace.orders]
  );
  const pendingOrdersCount = useMemo(
    () => workspace.orders.filter((o) => o.status === 'Pending' || o.status === 'Packed').length,
    [workspace.orders]
  );
  const pendingReturnsCount = useMemo(
    () => workspace.returns.filter((r) => r.status === 'Pending').length,
    [workspace.returns]
  );
  const approvedReturnsTotal = useMemo(
    () =>
      workspace.returns
        .filter((r) => r.status === 'Approved')
        .reduce((sum, r) => sum + r.credit_amount, 0),
    [workspace.returns]
  );

  const grossSales = useMemo(
    () => nonCancelledOrders.reduce((sum, o) => sum + o.grand_total, 0),
    [nonCancelledOrders]
  );
  const netSales = grossSales - approvedReturnsTotal;
  const totalOutstanding = useMemo(
    () => workspace.clients.reduce((sum, c) => sum + c.outstanding, 0),
    [workspace.clients]
  );

  const clientMap = useMemo(
    () => new Map(workspace.clients.map((c) => [c.client_id, c])),
    [workspace.clients]
  );

  const syncedTime = new Date(workspace.fetchedAt).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const tabs: Array<{ id: HomeTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'stock', label: `Stock (${criticalAll.length})` },
    { id: 'orders', label: isAdmin ? 'Orders' : 'My Orders' },
    { id: 'clients', label: 'Clients' },
  ];

  const sortedStock = useMemo(
    () => [...activeProducts].sort((a, b) => a.stock_qty - b.stock_qty),
    [activeProducts]
  );

  return (
    <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-6xl mx-auto w-full flex flex-col gap-gutter-lg">
      {refreshError && <ErrorBanner message={refreshError} onRetry={onRefresh} />}

      {isAdmin && workspace.missingTabs.length > 0 && (
        <div
          role="alert"
          className="bg-light-warning-container border border-light-secondary rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
        >
          <div className="flex items-start gap-gutter-sm min-w-0">
            <Icon name="table_chart" className="text-[22px] text-light-on-warning-container shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-on-warning-container">
                Missing spreadsheet tab{workspace.missingTabs.length === 1 ? '' : 's'} detected
              </p>
              <p className="font-body text-body-md text-light-on-warning-container/90">
                Missing: {workspace.missingTabs.join(', ')}. Run Set Up Database to add them safely.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'settings' })}
            className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md whitespace-nowrap shrink-0"
          >
            Set Up Database
          </button>
        </div>
      )}

      {/* Critical & Out-of-Stock Alert Banner */}
      {criticalAll.length > 0 && (
        <section
          aria-label="Critical stock alert"
          className="bg-light-error-container border border-light-error rounded-lg p-gutter-md lg:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
        >
          <div className="flex items-start gap-gutter-md min-w-0">
            <div className="w-10 h-10 rounded-md bg-light-error text-light-on-error flex items-center justify-center shrink-0">
              <Icon name="warning" className="text-[22px]" />
            </div>
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-on-error-container">
                {criticalAll.length} item{criticalAll.length === 1 ? '' : 's'} need urgent attention
              </p>
              <p className="font-body text-body-md text-light-on-error-container/90">
                {outOfStock.length > 0 ? `${outOfStock.length} OUT OF STOCK` : ''}
                {outOfStock.length > 0 && criticalOnly.length > 0 ? ' · ' : ''}
                {criticalOnly.length > 0
                  ? `${criticalOnly.length} CRITICAL (< ${STOCK_THRESHOLDS.critical} units)`
                  : ''}
                {lowOnly.length > 0 ? ` · ${lowOnly.length} low` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ name: 'products', stockFilter: 'Critical' })}
              className="bg-light-surface text-light-error border border-light-error px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-white whitespace-nowrap"
            >
              Review Items
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate({ name: 'restock', productId: criticalAll[0].product_id })}
                className="bg-light-error text-light-on-error px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
              >
                Restock Now
              </button>
            )}
          </div>
        </section>
      )}

      {/* Greeting & Sheet Sync Line */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-sm">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface leading-tight">
            Welcome back, {(currentUser.name || currentUser.email.split('@')[0]).split(' ')[0]}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant truncate">
            {workspace.spreadsheetTitle} · {currentUser.region === 'All' ? 'All Zones' : `${currentUser.region} Zone`} · Synced {syncedTime}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ name: 'new-order' })}
          className="lg:hidden inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-lg hover:opacity-90 whitespace-nowrap"
        >
          <Icon name="add_circle" className="text-[18px]" />
          <span>New Order</span>
        </button>
      </div>

      {/* 4 Summary Metric Cards */}
      <section aria-label="Key summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <button
          type="button"
          onClick={() => onNavigate({ name: 'products' })}
          className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant">Active SKUs</span>
            <span className="w-8 h-8 rounded-md bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
              <Icon name="inventory_2" className="text-[18px]" />
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums">
            {activeProducts.length}
          </p>
          <span
            className={`font-label text-label-sm ${
              criticalAll.length > 0 ? 'text-light-error' : 'text-light-primary'
            }`}
          >
            {criticalAll.length > 0 ? `${criticalAll.length} critical / out` : 'All stock healthy'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate({ name: 'orders', mineOnly: !isAdmin })}
          className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant">
              {isAdmin ? 'Total Orders' : 'My Orders'}
            </span>
            <span className="w-8 h-8 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
              <Icon name="receipt_long" className="text-[18px]" />
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums">
            {nonCancelledOrders.length}
          </p>
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {pendingOrdersCount} pending / packed
          </span>
        </button>

        {isAdmin ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'dashboard' })}
              className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">Net Sales</span>
                <span className="w-8 h-8 rounded-md bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                  <Icon name="currency_rupee" className="text-[18px]" />
                </span>
              </div>
              <p className="font-headline text-headline-lg-mobile text-light-primary tabular-nums truncate">
                {formatINRCompact(netSales)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                After {formatINRCompact(approvedReturnsTotal)} returns
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'clients' })}
              className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Outstanding Credit
                </span>
                <span className="w-8 h-8 rounded-md bg-light-warning-container text-light-on-warning-container flex items-center justify-center shrink-0">
                  <Icon name="account_balance_wallet" className="text-[18px]" />
                </span>
              </div>
              <p className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums truncate">
                {formatINRCompact(totalOutstanding)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {workspace.clients.length} B2B clients
              </span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'orders', mineOnly: true })}
              className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  My Order Value
                </span>
                <span className="w-8 h-8 rounded-md bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                  <Icon name="currency_rupee" className="text-[18px]" />
                </span>
              </div>
              <p className="font-headline text-headline-lg-mobile text-light-primary tabular-nums truncate">
                {formatINRCompact(grossSales)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Incl. GST
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'credit-return' })}
              className="text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg hover:border-light-primary transition-colors flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Pending Returns
                </span>
                <span className="w-8 h-8 rounded-md bg-light-warning-container text-light-on-warning-container flex items-center justify-center shrink-0">
                  <Icon name="keyboard_return" className="text-[18px]" />
                </span>
              </div>
              <p className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums">
                {pendingReturnsCount}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Tap to submit return
              </span>
            </button>
          </>
        )}
      </section>

      {/* Quick Actions Strip */}
      <section aria-label="Quick actions" className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
        {isAdmin ? (
          <>
            <QuickActionTile
              icon="analytics"
              label="KPI Dashboard"
              onClick={() => onNavigate({ name: 'dashboard' })}
            />
            <QuickActionTile
              icon="local_shipping"
              label="Restock Item"
              onClick={() => onNavigate({ name: 'restock' })}
            />
            <QuickActionTile
              icon="fact_check"
              label="Approve Returns"
              badge={pendingReturnsCount}
              onClick={() => onNavigate({ name: 'returns-approval' })}
            />
            <QuickActionTile
              icon="settings"
              label="Sheet & Setup"
              onClick={() => onNavigate({ name: 'settings' })}
            />
          </>
        ) : (
          <>
            <QuickActionTile
              icon="add_shopping_cart"
              label="Place Order"
              onClick={() => onNavigate({ name: 'new-order' })}
            />
            <QuickActionTile
              icon="inventory_2"
              label="Browse Catalogue"
              onClick={() => onNavigate({ name: 'products' })}
            />
            <QuickActionTile
              icon="assignment"
              label="My Orders"
              onClick={() => onNavigate({ name: 'orders', mineOnly: true })}
            />
            <QuickActionTile
              icon="keyboard_return"
              label="Return Request"
              onClick={() => onNavigate({ name: 'credit-return' })}
            />
          </>
        )}
      </section>

      {/* Hub Segmented Tabs */}
      <div className="border-b border-light-outline-variant flex items-center gap-gutter-xs overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`px-gutter-lg py-gutter-sm font-label text-label-lg border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          {/* Urgent Stock Card */}
          <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2 className="font-body text-title-md text-light-on-surface">
                Critical &amp; Low Stock Watch
              </h2>
              <button
                type="button"
                onClick={() => onTabChange('stock')}
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View all
              </button>
            </div>
            {criticalAll.length === 0 && lowOnly.length === 0 ? (
              <div className="p-gutter-xl text-center">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Every active product is at or above {STOCK_THRESHOLDS.low} units.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-light-outline-variant">
                {[...criticalAll, ...lowOnly].slice(0, 5).map((p) => (
                  <button
                    key={p.product_id}
                    type="button"
                    onClick={() => onNavigate({ name: 'product-detail', productId: p.product_id })}
                    className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md"
                  >
                    <div className="flex items-center gap-gutter-md min-w-0">
                      <ProductImage
                        src={p.image_url}
                        alt={p.name}
                        sku={p.sku_barcode}
                        className="w-11 h-11 rounded-md object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-label text-label-lg text-light-on-surface truncate">{p.name}</p>
                        <p className="font-body text-label-md text-light-on-surface-variant truncate">
                          {p.product_id} · {p.region} · MOQ {p.min_order_qty}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                        {p.stock_qty} left
                      </span>
                      <StockStatusBadge status={getStockStatus(p.stock_qty)} compact />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent Orders Card */}
          <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2 className="font-body text-title-md text-light-on-surface">
                {isAdmin ? 'Recent Orders' : 'My Recent Orders'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'orders', mineOnly: !isAdmin })}
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View all
              </button>
            </div>
            {workspace.orders.length === 0 ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-md">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  No orders logged in the Google Sheet yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate({ name: 'new-order' })}
                  className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
                >
                  Create First Order
                </button>
              </div>
            ) : (
              <div className="divide-y divide-light-outline-variant">
                {workspace.orders.slice(0, 5).map((o) => {
                  const client = clientMap.get(o.client_id);
                  return (
                    <button
                      key={o.order_id}
                      type="button"
                      onClick={() => onNavigate({ name: 'order-invoice', orderId: o.order_id })}
                      className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-gutter-xs flex-wrap">
                          <span className="font-mono text-mono-md text-light-on-surface font-semibold">
                            {o.order_id}
                          </span>
                          {o.grand_total >= HIGH_VALUE_ORDER_THRESHOLD && <HighValueBadge />}
                        </div>
                        <p className="font-body text-label-md text-light-on-surface-variant truncate mt-0.5">
                          {client?.business_name || o.client_id} · {formatDisplayDate(o.date)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                          {formatINR(o.grand_total)}
                        </span>
                        <OrderStatusBadge status={o.status} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'stock' && (
        <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          {sortedStock.length === 0 ? (
            <EmptyStateCard
              icon="inventory_2"
              title="No products yet"
              description="Refresh from Google Sheets or run Set Up Database to populate starter products."
              action={
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={onRefresh}
                  className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
                >
                  Refresh Sheet
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {sortedStock.map((p) => (
                <div
                  key={p.product_id}
                  className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:bg-light-surface-container-low"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate({ name: 'product-detail', productId: p.product_id })}
                    className="flex items-center gap-gutter-md min-w-0 flex-1 text-left"
                  >
                    <ProductImage
                      src={p.image_url}
                      alt={p.name}
                      sku={p.sku_barcode}
                      className="w-12 h-12 rounded-md object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-light-on-surface truncate">{p.name}</p>
                      <p className="font-body text-label-md text-light-on-surface-variant truncate">
                        {p.product_id} · {p.category} · {p.region}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-gutter-md shrink-0">
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                        {p.stock_qty} units
                      </span>
                      <StockStatusBadge status={getStockStatus(p.stock_qty)} compact />
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onNavigate({ name: 'restock', productId: p.product_id })}
                        className="hidden sm:inline-flex items-center px-gutter-md py-gutter-xs rounded-md border border-light-primary text-light-primary font-label text-label-md hover:bg-light-primary-container whitespace-nowrap"
                      >
                        Restock
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'orders' && (
        <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          {workspace.orders.length === 0 ? (
            <EmptyStateCard
              icon="receipt_long"
              title="No wholesale orders yet"
              description="Orders saved from the New Order form will appear here immediately."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate({ name: 'new-order' })}
                  className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
                >
                  New Order
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {workspace.orders.slice(0, 15).map((o) => {
                const client = clientMap.get(o.client_id);
                return (
                  <button
                    key={o.order_id}
                    type="button"
                    onClick={() => onNavigate({ name: 'order-invoice', orderId: o.order_id })}
                    className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className="font-mono text-mono-md font-semibold text-light-on-surface">
                          {o.order_id}
                        </span>
                        {o.grand_total >= HIGH_VALUE_ORDER_THRESHOLD && <HighValueBadge />}
                      </div>
                      <p className="font-body text-label-md text-light-on-surface-variant truncate mt-0.5">
                        {client?.business_name || o.client_id} · {formatDisplayDate(o.date)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                        {formatINR(o.grand_total)}
                      </span>
                      <OrderStatusBadge status={o.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'clients' && (
        <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          {workspace.clients.length === 0 ? (
            <EmptyStateCard
              icon="storefront"
              title="No clients found"
              description="Add B2B clients or run Set Up Database to seed the 6 starter accounts."
            />
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {workspace.clients.map((c) => {
                const pct = c.credit_limit > 0 ? Math.min(100, (c.outstanding / c.credit_limit) * 100) : 0;
                const available = Math.max(0, c.credit_limit - c.outstanding);
                return (
                  <div
                    key={c.client_id}
                    className="px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-light-on-surface truncate">
                        {c.business_name}
                      </p>
                      <p className="font-body text-label-md text-light-on-surface-variant truncate">
                        {c.client_id} · {c.region} · {c.payment_terms} · {c.contact_name}
                      </p>
                    </div>
                    <div className="sm:w-64 shrink-0 flex flex-col gap-1">
                      <div className="flex items-center justify-between font-label text-label-sm tabular-nums">
                        <span className="text-light-on-surface-variant">
                          Due: <strong className="text-light-on-surface">{formatINR(c.outstanding)}</strong>
                        </span>
                        <span className="text-light-primary">Avail: {formatINR(available)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 90 ? 'bg-light-error' : pct >= 70 ? 'bg-light-secondary' : 'bg-light-primary'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function QuickActionTile({
  icon,
  label,
  badge,
  onClick,
}: {
  icon: string;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-light-surface border border-light-outline-variant rounded-lg px-gutter-md py-gutter-md hover:border-light-primary hover:bg-light-primary-container/30 transition-colors flex items-center justify-between gap-gutter-sm text-left"
    >
      <span className="flex items-center gap-gutter-sm min-w-0">
        <Icon name={icon} className="text-[20px] text-light-primary shrink-0" />
        <span className="font-label text-label-md text-light-on-surface truncate">{label}</span>
      </span>
      {typeof badge === 'number' && badge > 0 && (
        <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-light-error text-light-on-error font-label text-[11px] tabular-nums shrink-0">
          {badge}
        </span>
      )}
    </button>
  );
}
