import React, { useState } from 'react';
import {
  ContextualHeader,
  EmptyStateCard,
  Icon,
  ProductImage,
  StockStatusBadge,
} from '../components/UiPrimitives';
import { ProductFormModal } from '../components/ProductFormModal';
import { STOCK_THRESHOLDS } from '../lib/config';
import { computeMarginPct, formatINR, parseAttributes, round2 } from '../lib/validation';
import { getStockStatus, type AppRoute, type UserRole, type WorkspaceData } from '../types';

interface ProductDetailScreenProps {
  workspace: WorkspaceData;
  productId: string;
  token: string;
  viewRole: UserRole;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ProductDetailScreen({
  workspace,
  productId,
  token,
  viewRole,
  onBack,
  onNavigate,
  onRefresh,
  onAuthExpired,
  onToast,
}: ProductDetailScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const [editOpen, setEditOpen] = useState(false);

  const product = workspace.products.find((p) => p.product_id === productId);

  if (!product) {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Product Detail" onBack={onBack} />
        <main className="flex-1 px-gutter-lg py-section max-w-lg mx-auto w-full">
          <EmptyStateCard
            icon="inventory_2"
            title="Product not found"
            description={`Product ${productId} could not be found in the connected Google Sheet.`}
            action={
              <button
                type="button"
                onClick={onBack}
                className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
              >
                Back to Catalogue
              </button>
            }
          />
        </main>
      </div>
    );
  }

  const status = getStockStatus(product.stock_qty);
  const meterMax = Math.max(50, product.min_order_qty * 4);
  const meterPct = Math.max(0, Math.min(100, (product.stock_qty / meterMax) * 100));
  const meterColor =
    status === 'OUT OF STOCK' || status === 'CRITICAL STATUS'
      ? 'bg-light-error'
      : status === 'LOW'
        ? 'bg-light-secondary'
        : 'bg-light-primary';

  const priceInclGst = round2(product.b2b_price * (1 + product.gst_percent / 100));
  const parsedAttrs = parseAttributes(product.attributes);
  const canOrder = product.is_active && product.stock_qty >= product.min_order_qty && product.stock_qty > 0;

  const hasAdminCost = isAdmin && typeof product.cost_price === 'number';
  const unitProfit = hasAdminCost ? round2(product.b2b_price - (product.cost_price ?? 0)) : 0;
  const marginPct = hasAdminCost ? computeMarginPct(product.b2b_price, product.cost_price ?? 0) : 0;
  const stockValueAtCost = hasAdminCost ? round2(product.stock_qty * (product.cost_price ?? 0)) : 0;

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title={product.name}
        onBack={onBack}
        right={<StockStatusBadge status={status} compact />}
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-lg">
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-gutter-lg">
          <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
            <ProductImage
              src={product.image_url}
              alt={product.name}
              sku={product.sku_barcode}
              className="w-full h-60 object-cover rounded-md"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-mono-md text-light-on-surface-variant">
                {product.product_id}
              </span>
              <span className="font-mono text-[12px] text-light-outline truncate">
                {product.sku_barcode}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-md min-w-0">
            <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <span className="px-2 py-0.5 rounded-md bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                  {product.category}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
                  {product.region} Zone
                </span>
                {!product.is_active && (
                  <span className="px-2 py-0.5 rounded-md bg-light-error-container text-light-on-error-container font-label text-label-sm">
                    Inactive
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-headline text-headline-lg-mobile text-light-on-surface leading-tight">
                  {product.name}
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                <div>
                  <span className="font-label text-label-sm text-light-outline">B2B Price</span>
                  <p className="font-headline text-headline-sm text-light-primary tabular-nums">
                    {formatINR(product.b2b_price)}
                  </p>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-outline">GST Rate</span>
                  <p className="font-label text-title-md text-light-on-surface tabular-nums">
                    {product.gst_percent}%
                  </p>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-outline">Incl. GST</span>
                  <p className="font-label text-title-md text-light-on-surface tabular-nums">
                    {formatINR(priceInclGst, true)}
                  </p>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-outline">Min Order Qty</span>
                  <p className="font-label text-title-md text-light-on-surface tabular-nums">
                    {product.min_order_qty} units
                  </p>
                </div>
              </div>
            </div>

            {/* Stock Gauge */}
            <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-title-md text-light-on-surface">
                  Available Stock
                </span>
                <div className="flex items-center gap-gutter-sm">
                  <span className="font-headline text-headline-sm text-light-on-surface tabular-nums">
                    {product.stock_qty} units
                  </span>
                  <StockStatusBadge status={status} />
                </div>
              </div>
              <div className="h-2.5 rounded-full bg-light-surface-container overflow-hidden">
                <div className={`h-full rounded-full ${meterColor}`} style={{ width: `${meterPct}%` }} />
              </div>
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Thresholds: ≤ {STOCK_THRESHOLDS.outOfStock} Out of Stock · &lt;{' '}
                {STOCK_THRESHOLDS.critical} Critical · &lt; {STOCK_THRESHOLDS.low} Low · ≥{' '}
                {STOCK_THRESHOLDS.low} OK
              </p>
              {product.is_active && product.stock_qty > 0 && product.stock_qty < product.min_order_qty && (
                <p className="font-label text-label-md text-light-error">
                  Stock is below the minimum order quantity ({product.min_order_qty}). Restock before ordering.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Admin-only Cost & Margin Card */}
        {hasAdminCost && (
          <section className="bg-light-primary-container/50 border border-light-primary/30 rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-gutter-xs">
                <Icon name="lock_open" className="text-[18px] text-light-primary" />
                <h3 className="font-body text-title-md text-light-on-primary-container">
                  Admin Cost &amp; Margin Breakdown
                </h3>
              </div>
              <span className="font-label text-label-sm text-light-primary">Admin only</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
              <div className="bg-light-surface rounded-md p-gutter-md border border-light-outline-variant/70">
                <span className="font-label text-label-sm text-light-outline">Cost Price</span>
                <p className="font-headline text-headline-sm text-light-on-surface tabular-nums">
                  {formatINR(product.cost_price ?? 0)}
                </p>
              </div>
              <div className="bg-light-surface rounded-md p-gutter-md border border-light-outline-variant/70">
                <span className="font-label text-label-sm text-light-outline">Unit Profit</span>
                <p
                  className={`font-headline text-headline-sm tabular-nums ${
                    unitProfit < 0 ? 'text-light-error' : 'text-light-primary'
                  }`}
                >
                  {formatINR(unitProfit)}
                </p>
              </div>
              <div className="bg-light-surface rounded-md p-gutter-md border border-light-outline-variant/70">
                <span className="font-label text-label-sm text-light-outline">Gross Margin</span>
                <p
                  className={`font-headline text-headline-sm tabular-nums ${
                    marginPct < 0 ? 'text-light-error' : 'text-light-primary'
                  }`}
                >
                  {marginPct.toFixed(1)}%
                </p>
              </div>
              <div className="bg-light-surface rounded-md p-gutter-md border border-light-outline-variant/70">
                <span className="font-label text-label-sm text-light-outline">Stock Value (Cost)</span>
                <p className="font-headline text-headline-sm text-light-on-surface tabular-nums">
                  {formatINR(stockValueAtCost)}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Description & Attributes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
            <h3 className="font-body text-title-md text-light-on-surface">Description</h3>
            <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
              {product.description || 'No description added yet.'}
            </p>
          </section>

          <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
            <h3 className="font-body text-title-md text-light-on-surface">Specifications</h3>
            {parsedAttrs.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                No attributes specified.
              </p>
            ) : (
              <dl className="divide-y divide-light-outline-variant">
                {parsedAttrs.map((attr, i) => (
                  <div key={`${attr.key}-${i}`} className="py-gutter-xs flex items-center justify-between gap-gutter-md">
                    <dt className="font-label text-label-md text-light-on-surface-variant">{attr.key}</dt>
                    <dd className="font-body text-body-md text-light-on-surface text-right">{attr.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center justify-end gap-gutter-sm pt-gutter-sm">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-gutter-xs border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-lg py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
              >
                <Icon name="edit" className="text-[18px]" />
                <span>Edit Product</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'restock', productId: product.product_id })}
                className="inline-flex items-center gap-gutter-xs border border-light-primary bg-light-surface text-light-primary px-gutter-lg py-gutter-md rounded-md font-label text-label-lg hover:bg-light-primary-container"
              >
                <Icon name="local_shipping" className="text-[18px]" />
                <span>Restock Item</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={!canOrder}
            onClick={() => onNavigate({ name: 'new-order', prefillProductId: product.product_id })}
            className="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-xl py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
          >
            <Icon name="add_shopping_cart" className="text-[18px]" />
            <span>Order This Item</span>
          </button>
        </div>
      </main>

      {/* Mobile Fixed Bottom Action Bar */}
      <div className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-light-surface border-t border-light-outline-variant px-gutter-lg py-gutter-md flex items-center gap-gutter-sm">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              aria-label="Edit product"
              className="w-11 h-11 rounded-md border border-light-outline-variant bg-light-surface text-light-on-surface flex items-center justify-center shrink-0"
            >
              <Icon name="edit" className="text-[20px]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'restock', productId: product.product_id })}
              className="px-gutter-md py-gutter-md rounded-md border border-light-primary bg-light-surface text-light-primary font-label text-label-md whitespace-nowrap"
            >
              Restock
            </button>
          </>
        )}
        <button
          type="button"
          disabled={!canOrder}
          onClick={() => onNavigate({ name: 'new-order', prefillProductId: product.product_id })}
          className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg disabled:opacity-50"
        >
          Order This Item
        </button>
      </div>

      {isAdmin && (
        <ProductFormModal
          open={editOpen}
          product={product}
          categories={workspace.categories}
          token={token}
          spreadsheetId={workspace.spreadsheetId}
          onClose={() => setEditOpen(false)}
          onSaved={async (pid) => {
            onToast(`Updated product ${pid}.`, 'success');
            await onRefresh();
          }}
          onAuthExpired={onAuthExpired}
          onToast={onToast}
        />
      )}
    </div>
  );
}
