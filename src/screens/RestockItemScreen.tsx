import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessBlockedCard,
  ContextualHeader,
  EmptyStateCard,
  Icon,
  StockStatusBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { RESTOCK_MAX_QTY, RESTOCK_MIN_QTY } from '../lib/config';
import { createRestock, SheetsApiError } from '../lib/sheetsApi';
import { formatDisplayDate, formatINR, round2 } from '../lib/validation';
import {
  getStockStatus,
  type SheetUser,
  type UserRole,
  type WorkspaceData,
} from '../types';

interface RestockItemScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  initialProductId?: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function RestockItemScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  initialProductId,
  onBack,
  onRefresh,
  onAuthExpired,
  onToast,
}: RestockItemScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const sortedProducts = useMemo(
    () => [...workspace.products].sort((a, b) => a.stock_qty - b.stock_qty),
    [workspace.products]
  );

  const defaultProductId = useMemo(() => {
    if (initialProductId && workspace.products.some((p) => p.product_id === initialProductId)) {
      return initialProductId;
    }
    return sortedProducts[0]?.product_id ?? '';
  }, [initialProductId, workspace.products, sortedProducts]);

  const [productId, setProductId] = useState(defaultProductId);
  const selectedProduct = useMemo(
    () => workspace.products.find((p) => p.product_id === productId) ?? null,
    [workspace.products, productId]
  );

  const [qtyText, setQtyText] = useState('25');
  const [unitCostText, setUnitCostText] = useState(
    selectedProduct ? String(selectedProduct.cost_price ?? '') : ''
  );
  const [updateCostPrice, setUpdateCostPrice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedProduct) {
      setUnitCostText(String(selectedProduct.cost_price ?? ''));
    }
  }, [selectedProduct?.product_id]);

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Restock Item" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  const productMap = new Map(workspace.products.map((p) => [p.product_id, p]));
  const parsedQty = /^\d+$/.test(qtyText.trim()) ? Number(qtyText.trim()) : NaN;
  const parsedCost = Number(unitCostText);

  const qtyValid =
    Number.isInteger(parsedQty) && parsedQty >= RESTOCK_MIN_QTY && parsedQty <= RESTOCK_MAX_QTY;
  const costValid = Number.isFinite(parsedCost) && parsedCost > 0;
  const batchTotal = qtyValid && costValid ? round2(parsedQty * parsedCost) : 0;
  const projectedStock = selectedProduct && qtyValid ? selectedProduct.stock_qty + parsedQty : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || lockRef.current) return;
    setError(null);

    if (!qtyValid) {
      setError(`Quantity must be a whole number between ${RESTOCK_MIN_QTY} and ${RESTOCK_MAX_QTY}.`);
      return;
    }
    if (!costValid) {
      setError('Unit cost must be greater than 0.');
      return;
    }

    const details = [
      `Product: ${selectedProduct.name} (${selectedProduct.product_id})`,
      `Add quantity: +${parsedQty} units (${selectedProduct.stock_qty} → ${selectedProduct.stock_qty + parsedQty})`,
      `Unit cost: ${formatINR(parsedCost, true)} · Batch total: ${formatINR(batchTotal, true)}`,
      updateCostPrice
        ? `Also updates Products.cost_price to ${formatINR(parsedCost, true)}.`
        : 'Keeps existing Products.cost_price unchanged.',
    ];

    const ok = await confirm({
      title: 'Confirm inventory restock?',
      description: 'Adds a record to the Restocks tab and increases stock_qty in Google Sheets.',
      details,
      confirmLabel: 'Save Restock',
    });
    if (!ok) return;

    lockRef.current = true;
    setSubmitting(true);
    try {
      const res = await createRestock(token, workspace.spreadsheetId, currentUser.email, {
        product_id: selectedProduct.product_id,
        qty: parsedQty,
        unit_cost: parsedCost,
        updateCostPrice,
      });
      onToast(
        `Restock ${res.restock_id} saved. New stock for ${selectedProduct.name}: ${res.new_stock}.`,
        'success'
      );
      setQtyText('25');
      setUpdateCostPrice(false);
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not save restock.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader title="Restock Item" onBack={onBack} />
      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-lg">
        {workspace.products.length === 0 ? (
          <EmptyStateCard
            icon="local_shipping"
            title="No products to restock"
            description="Add products or run Set Up Database first."
          />
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-md"
          >
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Log Incoming Stock
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Records a batch in the Restocks tab and adds quantity to Products.stock_qty.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="bg-light-error-container border border-light-error rounded-md p-gutter-md font-body text-body-md text-light-on-error-container"
              >
                {error}
              </div>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">Product *</span>
              <select
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setError(null);
                }}
                className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
              >
                {sortedProducts.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.name} ({p.product_id}) — Stock: {p.stock_qty} · {getStockStatus(p.stock_qty)}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">
                  Quantity ({RESTOCK_MIN_QTY}–{RESTOCK_MAX_QTY}) *
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={qtyText}
                  onChange={(e) => {
                    setQtyText(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 50"
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">
                  Unit Cost (₹, &gt; 0) *
                </span>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={unitCostText}
                  onChange={(e) => {
                    setUnitCostText(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 400"
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                />
              </label>
            </div>

            <label className="inline-flex items-center gap-gutter-sm cursor-pointer">
              <input
                type="checkbox"
                checked={updateCostPrice}
                onChange={(e) => setUpdateCostPrice(e.target.checked)}
                className="w-4 h-4 accent-[#0B6E4F]"
              />
              <span className="font-body text-body-md text-light-on-surface">
                Also update product&apos;s default <code>cost_price</code> to this unit cost
              </span>
            </label>

            {selectedProduct && (
              <div className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <div>
                  <span className="font-label text-label-sm text-light-outline">Current Stock</span>
                  <div className="flex items-center gap-gutter-xs mt-1">
                    <span className="font-headline text-headline-sm tabular-nums">
                      {selectedProduct.stock_qty}
                    </span>
                    <StockStatusBadge status={getStockStatus(selectedProduct.stock_qty)} compact />
                  </div>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-outline">After Restock</span>
                  <div className="flex items-center gap-gutter-xs mt-1">
                    <span className="font-headline text-headline-sm text-light-primary tabular-nums">
                      {projectedStock !== null ? projectedStock : '—'}
                    </span>
                    {projectedStock !== null && (
                      <StockStatusBadge status={getStockStatus(projectedStock)} compact />
                    )}
                  </div>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-outline">Batch Cost</span>
                  <p className="font-headline text-headline-sm text-light-on-surface tabular-nums mt-1">
                    {formatINR(batchTotal, true)}
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-gutter-xs">
              <button
                type="submit"
                disabled={!qtyValid || !costValid || !selectedProduct || submitting || !isOnline}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-xl py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
              >
                <Icon name="local_shipping" className="text-[20px]" />
                <span>{submitting ? 'Saving Restock…' : 'Confirm Restock'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Restock History */}
        <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant">
            <h3 className="font-body text-title-md text-light-on-surface">
              Recent Restock History ({workspace.restocks.length})
            </h3>
          </div>
          {workspace.restocks.length === 0 ? (
            <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              No restocks logged yet.
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {workspace.restocks.slice(0, 20).map((r) => {
                const prod = productMap.get(r.product_id);
                return (
                  <div
                    key={r.restock_id}
                    className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-light-on-surface truncate">
                        {prod?.name || r.product_id}
                      </p>
                      <p className="font-body text-label-md text-light-on-surface-variant truncate">
                        <span className="font-mono">{r.restock_id}</span> · {formatDisplayDate(r.date)} ·{' '}
                        {r.done_by}
                      </p>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <p className="font-label text-label-lg text-light-primary">+{r.qty} units</p>
                      <p className="font-body text-label-md text-light-on-surface-variant">
                        @ {formatINR(r.unit_cost, true)} ({formatINR(r.qty * r.unit_cost, true)})
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
