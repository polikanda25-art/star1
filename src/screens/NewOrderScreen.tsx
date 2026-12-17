import React, { useMemo, useRef, useState } from 'react';
import {
  ContextualHeader,
  EmptyStateCard,
  HighValueBadge,
  Icon,
  StockStatusBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { HIGH_VALUE_ORDER_THRESHOLD } from '../lib/config';
import { createOrder, SheetsApiError } from '../lib/sheetsApi';
import { formatINR, round2 } from '../lib/validation';
import { getStockStatus, type SheetUser, type UserRole, type WorkspaceData } from '../types';

interface EditableLine {
  product_id: string;
  qtyText: string;
}

interface NewOrderScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  prefillProductId?: string;
  onBack: () => void;
  onOrderCreated: (orderId: string) => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function NewOrderScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  prefillProductId,
  onBack,
  onOrderCreated,
  onAuthExpired,
  onToast,
}: NewOrderScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const activeProducts = useMemo(
    () => workspace.products.filter((p) => p.is_active),
    [workspace.products]
  );

  const [clientId, setClientId] = useState<string>(workspace.clients[0]?.client_id ?? '');
  const [lines, setLines] = useState<EditableLine[]>(() => {
    if (!prefillProductId) return [];
    const prod = workspace.products.find((p) => p.product_id === prefillProductId && p.is_active);
    if (!prod) return [];
    return [{ product_id: prod.product_id, qtyText: String(prod.min_order_qty) }];
  });
  const [pickerProductId, setPickerProductId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const productMap = useMemo(
    () => new Map(workspace.products.map((p) => [p.product_id, p])),
    [workspace.products]
  );

  const selectedClient = useMemo(
    () => workspace.clients.find((c) => c.client_id === clientId) ?? null,
    [workspace.clients, clientId]
  );

  const availablePickerProducts = useMemo(() => {
    const used = new Set(lines.map((l) => l.product_id));
    return activeProducts.filter((p) => !used.has(p.product_id));
  }, [activeProducts, lines]);

  const evaluated = useMemo(() => {
    let subtotal = 0;
    let gstTotal = 0;
    let profit = 0;
    let totalUnits = 0;
    let hasLineError = false;

    const details = lines.map((line) => {
      const product = productMap.get(line.product_id);
      const trimmed = line.qtyText.trim();
      const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;

      let error: string | null = null;
      if (!product) {
        error = 'Product unavailable.';
      } else if (!Number.isInteger(parsed) || parsed <= 0) {
        error = 'Enter a valid whole number quantity.';
      } else if (parsed < product.min_order_qty) {
        error = `Minimum order quantity is ${product.min_order_qty}.`;
      } else if (parsed > product.stock_qty) {
        error = `Only ${product.stock_qty} available in stock.`;
      }

      if (error) hasLineError = true;

      const qty = Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
      const lineSubtotal = product ? round2(qty * product.b2b_price) : 0;
      const lineGst = product ? round2((lineSubtotal * product.gst_percent) / 100) : 0;
      const lineProfit =
        product && isAdmin && typeof product.cost_price === 'number'
          ? round2((product.b2b_price - product.cost_price) * qty)
          : 0;

      subtotal = round2(subtotal + lineSubtotal);
      gstTotal = round2(gstTotal + lineGst);
      profit = round2(profit + lineProfit);
      totalUnits += qty;

      return { line, product, qty, lineSubtotal, lineGst, error };
    });

    const grandTotal = round2(subtotal + gstTotal);
    return { details, subtotal, gstTotal, grandTotal, profit, totalUnits, hasLineError };
  }, [lines, productMap, isAdmin]);

  const availableCredit = selectedClient
    ? round2(Math.max(0, selectedClient.credit_limit - selectedClient.outstanding))
    : 0;
  const projectedOutstanding = selectedClient
    ? round2(selectedClient.outstanding + evaluated.grandTotal)
    : 0;
  const exceedsCredit = selectedClient ? projectedOutstanding > selectedClient.credit_limit : false;
  const isHighValue = evaluated.grandTotal >= HIGH_VALUE_ORDER_THRESHOLD;

  const canSubmit =
    Boolean(selectedClient) &&
    lines.length > 0 &&
    !evaluated.hasLineError &&
    !exceedsCredit &&
    !submitting &&
    isOnline;

  const handleAddLine = () => {
    const targetId = pickerProductId || availablePickerProducts[0]?.product_id;
    if (!targetId) return;
    const prod = productMap.get(targetId);
    if (!prod) return;
    setLines((prev) => [...prev, { product_id: prod.product_id, qtyText: String(prod.min_order_qty) }]);
    setPickerProductId('');
    setSubmitError(null);
  };

  const handleUpdateQty = (productId: string, nextText: string) => {
    setLines((prev) =>
      prev.map((l) => (l.product_id === productId ? { ...l, qtyText: nextText } : l))
    );
    setSubmitError(null);
  };

  const handleStepQty = (productId: string, delta: number) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.product_id !== productId) return l;
        const curr = /^\d+$/.test(l.qtyText.trim()) ? Number(l.qtyText.trim()) : 0;
        const next = Math.max(0, curr + delta);
        return { ...l, qtyText: String(next) };
      })
    );
    setSubmitError(null);
  };

  const handleRemoveLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.product_id !== productId));
    setSubmitError(null);
  };

  const handlePlaceOrder = async () => {
    if (!canSubmit || !selectedClient || lockRef.current) return;
    setSubmitError(null);

    const confirmDetails = [
      `Client: ${selectedClient.business_name} (${selectedClient.client_id})`,
      `Items: ${lines.length} SKU${lines.length === 1 ? '' : 's'} · ${evaluated.totalUnits} total units`,
      `Subtotal: ${formatINR(evaluated.subtotal, true)} · GST: ${formatINR(evaluated.gstTotal, true)}`,
      `Grand Total: ${formatINR(evaluated.grandTotal, true)}${isHighValue ? ' (HIGH VALUE)' : ''}`,
      `New client outstanding: ${formatINR(projectedOutstanding, true)} of ${formatINR(selectedClient.credit_limit)}`,
      'Stock quantities and client outstanding will be updated immediately.',
    ];

    const ok = await confirm({
      title: 'Confirm & save wholesale order?',
      description: 'Happy Mart will append the order and update live Google Sheets stock and credit balances.',
      details: confirmDetails,
      confirmLabel: 'Place Order',
      tone: isHighValue ? 'secondary' : 'primary',
    });
    if (!ok) return;

    lockRef.current = true;
    setSubmitting(true);
    try {
      const result = await createOrder(token, workspace.spreadsheetId, currentUser.email, {
        client_id: selectedClient.client_id,
        lines: evaluated.details.map((d) => ({ product_id: d.line.product_id, qty: d.qty })),
      });
      await onOrderCreated(result.order_id);
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not save order.';
      setSubmitError(msg);
      onToast(msg, 'error');
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  if (workspace.clients.length === 0 || activeProducts.length === 0) {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="New Wholesale Order" onBack={onBack} />
        <main className="flex-1 px-gutter-lg py-section max-w-lg mx-auto w-full">
          <EmptyStateCard
            icon="add_shopping_cart"
            title="Catalogue or clients missing"
            description="At least one active client and one active product are needed before placing a wholesale order."
            action={
              <button
                type="button"
                onClick={onBack}
                className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
              >
                Go Back
              </button>
            }
          />
        </main>
      </div>
    );
  }

  const creditPct =
    selectedClient && selectedClient.credit_limit > 0
      ? Math.min(100, (projectedOutstanding / selectedClient.credit_limit) * 100)
      : 0;

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title="New Wholesale Order"
        onBack={onBack}
        right={isHighValue ? <HighValueBadge /> : undefined}
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-5xl mx-auto w-full grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-gutter-lg items-start">
        <div className="flex flex-col gap-gutter-lg min-w-0">
          {submitError && (
            <div
              role="alert"
              className="bg-light-error-container border border-light-error rounded-lg p-gutter-md font-body text-body-md text-light-on-error-container"
            >
              {submitError}
            </div>
          )}

          {/* Client Selector */}
          <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-body text-title-md text-light-on-surface">1. Select Client</h2>
            <select
              aria-label="Select wholesale client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setSubmitError(null);
              }}
              className="w-full bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            >
              {workspace.clients.map((c) => (
                <option key={c.client_id} value={c.client_id}>
                  {c.business_name} ({c.client_id} · {c.region})
                </option>
              ))}
            </select>

            {selectedClient && (
              <div
                className={`rounded-md p-gutter-md border flex flex-col gap-gutter-sm ${
                  exceedsCredit
                    ? 'bg-light-error-container border-light-error'
                    : 'bg-light-surface-container-low border-light-outline-variant'
                }`}
              >
                <div className="grid grid-cols-3 gap-gutter-sm text-center sm:text-left">
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Credit Limit
                    </span>
                    <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                      {formatINR(selectedClient.credit_limit)}
                    </p>
                  </div>
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Outstanding
                    </span>
                    <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                      {formatINR(selectedClient.outstanding)}
                    </p>
                  </div>
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Available
                    </span>
                    <p
                      className={`font-label text-label-lg tabular-nums ${
                        exceedsCredit ? 'text-light-error' : 'text-light-primary'
                      }`}
                    >
                      {formatINR(availableCredit)}
                    </p>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      exceedsCredit
                        ? 'bg-light-error'
                        : creditPct >= 80
                          ? 'bg-light-secondary'
                          : 'bg-light-primary'
                    }`}
                    style={{ width: `${creditPct}%` }}
                  />
                </div>
                {exceedsCredit ? (
                  <p className="font-label text-label-md text-light-on-error-container">
                    Blocked: Outstanding + Grand Total ({formatINR(projectedOutstanding, true)})
                    exceeds credit limit ({formatINR(selectedClient.credit_limit)}).
                  </p>
                ) : (
                  <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                    Terms: {selectedClient.payment_terms} · Projected balance after order:{' '}
                    {formatINR(projectedOutstanding, true)}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Line Items Builder */}
          <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-body text-title-md text-light-on-surface">2. Order Line Items</h2>

            <div className="flex flex-col sm:flex-row gap-gutter-sm">
              <select
                aria-label="Choose a product to add"
                value={pickerProductId || availablePickerProducts[0]?.product_id || ''}
                onChange={(e) => setPickerProductId(e.target.value)}
                disabled={availablePickerProducts.length === 0}
                className="flex-1 min-w-0 bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary disabled:opacity-50"
              >
                {availablePickerProducts.length === 0 ? (
                  <option value="">All active products are already added</option>
                ) : (
                  availablePickerProducts.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name} ({p.product_id}) — {formatINR(p.b2b_price)} · MOQ {p.min_order_qty} ·
                      Stock {p.stock_qty}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                disabled={availablePickerProducts.length === 0}
                onClick={handleAddLine}
                className="inline-flex items-center justify-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                <Icon name="add" className="text-[18px]" />
                <span>Add Item</span>
              </button>
            </div>

            {evaluated.details.length === 0 ? (
              <div className="border border-dashed border-light-outline-variant rounded-md p-gutter-xl text-center">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Select a product above and tap <strong>Add Item</strong> to begin building this order.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {evaluated.details.map(({ line, product, lineSubtotal, lineGst, error }) => (
                  <div
                    key={line.product_id}
                    className={`rounded-lg border p-gutter-md flex flex-col gap-gutter-sm ${
                      error
                        ? 'border-light-error bg-light-error-container/30'
                        : 'border-light-outline-variant bg-light-surface-container-low/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="min-w-0">
                        <p className="font-body text-title-md text-light-on-surface truncate">
                          {product?.name || line.product_id}
                        </p>
                        {product && (
                          <div className="flex flex-wrap items-center gap-gutter-xs mt-0.5">
                            <span className="font-mono text-[12px] text-light-outline">
                              {product.product_id}
                            </span>
                            <span className="font-body text-label-md text-light-on-surface-variant tabular-nums">
                              {formatINR(product.b2b_price)} +{product.gst_percent}% GST · MOQ{' '}
                              {product.min_order_qty} · Stock {product.stock_qty}
                            </span>
                            <StockStatusBadge status={getStockStatus(product.stock_qty)} compact />
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${product?.name || line.product_id}`}
                        onClick={() => handleRemoveLine(line.product_id)}
                        className="p-1.5 rounded-md text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container/50 shrink-0"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <div className="inline-flex items-center border border-light-outline-variant rounded-md bg-light-surface overflow-hidden">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => handleStepQty(line.product_id, -1)}
                          className="w-9 h-9 flex items-center justify-center hover:bg-light-surface-container text-light-on-surface"
                        >
                          <Icon name="remove" className="text-[18px]" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Quantity for ${product?.name || line.product_id}`}
                          value={line.qtyText}
                          onChange={(e) => handleUpdateQty(line.product_id, e.target.value)}
                          className="w-16 h-9 text-center font-label text-label-lg tabular-nums outline-none border-x border-light-outline-variant"
                        />
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => handleStepQty(line.product_id, 1)}
                          className="w-9 h-9 flex items-center justify-center hover:bg-light-surface-container text-light-on-surface"
                        >
                          <Icon name="add" className="text-[18px]" />
                        </button>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-label text-label-lg text-light-on-surface">
                          {formatINR(lineSubtotal, true)}
                        </p>
                        <p className="font-body text-[12px] text-light-on-surface-variant">
                          GST {formatINR(lineGst, true)}
                        </p>
                      </div>
                    </div>

                    {error && (
                      <p className="font-label text-label-md text-light-error flex items-center gap-1">
                        <Icon name="error" className="text-[16px] shrink-0" />
                        <span>{error}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Order Summary Sidebar */}
        <aside className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-body text-title-md text-light-on-surface">Order Summary</h2>
            {isHighValue && <HighValueBadge />}
          </div>

          <dl className="flex flex-col gap-gutter-sm text-body-md">
            <div className="flex items-center justify-between">
              <dt className="text-light-on-surface-variant">Lines / Units</dt>
              <dd className="font-label text-light-on-surface tabular-nums">
                {lines.length} SKU{lines.length === 1 ? '' : 's'} · {evaluated.totalUnits}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-light-on-surface-variant">Subtotal (excl. GST)</dt>
              <dd className="font-label text-light-on-surface tabular-nums">
                {formatINR(evaluated.subtotal, true)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-light-on-surface-variant">GST Total</dt>
              <dd className="font-label text-light-on-surface tabular-nums">
                {formatINR(evaluated.gstTotal, true)}
              </dd>
            </div>
            <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between">
              <dt className="font-body text-title-md text-light-on-surface">Grand Total</dt>
              <dd className="font-headline text-headline-sm text-light-primary tabular-nums">
                {formatINR(evaluated.grandTotal, true)}
              </dd>
            </div>
            {isAdmin && (
              <div className="pt-gutter-xs flex items-center justify-between">
                <dt className="font-label text-label-sm text-light-primary">
                  Est. Profit (excl. GST)
                </dt>
                <dd
                  className={`font-label text-label-md tabular-nums ${
                    evaluated.profit < 0 ? 'text-light-error' : 'text-light-primary'
                  }`}
                >
                  {formatINR(evaluated.profit, true)}
                </dd>
              </div>
            )}
          </dl>

          {isHighValue && (
            <div className="bg-light-secondary-container border border-light-secondary rounded-md p-gutter-sm font-body text-label-md text-light-on-secondary-container">
              Flagged <strong>HIGH VALUE</strong> (≥ {formatINR(HIGH_VALUE_ORDER_THRESHOLD)}).
            </div>
          )}

          {(evaluated.hasLineError || exceedsCredit) && (
            <div className="bg-light-error-container rounded-md p-gutter-sm font-label text-label-md text-light-on-error-container">
              Fix the highlighted quantity or credit-limit issues before placing this order.
            </div>
          )}

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handlePlaceOrder()}
            className="hidden lg:inline-flex w-full items-center justify-center gap-gutter-xs bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
          >
            <Icon name="check_circle" className="text-[20px]" />
            <span>{submitting ? 'Saving Order…' : 'Review & Place Order'}</span>
          </button>
        </aside>
      </main>

      {/* Mobile Fixed Bottom Action Bar */}
      <div className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-light-surface border-t border-light-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant block">
            Grand Total
          </span>
          <span className="font-headline text-headline-sm text-light-primary tabular-nums truncate block">
            {formatINR(evaluated.grandTotal, true)}
          </span>
        </div>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => void handlePlaceOrder()}
          className="bg-light-primary text-light-on-primary px-gutter-xl py-gutter-md rounded-md font-label text-label-lg disabled:opacity-50 whitespace-nowrap"
        >
          {submitting ? 'Saving…' : 'Place Order'}
        </button>
      </div>
    </div>
  );
}
