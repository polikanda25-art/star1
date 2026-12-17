import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ContextualHeader,
  EmptyStateCard,
  Icon,
  ReturnStatusBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { RESTOCK_ELIGIBLE_RETURN_REASONS, RETURN_REASONS } from '../lib/config';
import { SheetsApiError, submitReturnRequest } from '../lib/sheetsApi';
import { formatDisplayDate, formatINR, round2, safeHttpUrl } from '../lib/validation';
import type { ReturnReason, SheetUser, UserRole, WorkspaceData } from '../types';

interface CreditReturnScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  initialOrderId?: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function CreditReturnScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  initialOrderId,
  onBack,
  onRefresh,
  onAuthExpired,
  onToast,
}: CreditReturnScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const eligibleOrders = useMemo(
    () => workspace.orders.filter((o) => o.status !== 'Cancelled'),
    [workspace.orders]
  );

  const clientsWithOrders = useMemo(() => {
    const ids = new Set(eligibleOrders.map((o) => o.client_id));
    return workspace.clients.filter((c) => ids.has(c.client_id));
  }, [eligibleOrders, workspace.clients]);

  const initialOrder = initialOrderId
    ? eligibleOrders.find((o) => o.order_id === initialOrderId)
    : undefined;

  const [clientId, setClientId] = useState(
    initialOrder?.client_id ?? clientsWithOrders[0]?.client_id ?? ''
  );

  const ordersForClient = useMemo(
    () => eligibleOrders.filter((o) => o.client_id === clientId),
    [eligibleOrders, clientId]
  );

  const [orderId, setOrderId] = useState(
    initialOrder?.order_id ?? ordersForClient[0]?.order_id ?? ''
  );

  useEffect(() => {
    if (!ordersForClient.some((o) => o.order_id === orderId)) {
      setOrderId(ordersForClient[0]?.order_id ?? '');
    }
  }, [clientId, ordersForClient, orderId]);

  const productMap = useMemo(
    () => new Map(workspace.products.map((p) => [p.product_id, p])),
    [workspace.products]
  );
  const clientMap = useMemo(
    () => new Map(workspace.clients.map((c) => [c.client_id, c])),
    [workspace.clients]
  );

  const orderProducts = useMemo(() => {
    const grouped = new Map<string, { boughtQty: number; unitPrice: number }>();
    for (const it of workspace.orderItems) {
      if (it.order_id !== orderId) continue;
      const prev = grouped.get(it.product_id);
      if (prev) {
        prev.boughtQty += it.qty;
      } else {
        grouped.set(it.product_id, { boughtQty: it.qty, unitPrice: it.unit_price });
      }
    }
    return Array.from(grouped.entries()).map(([product_id, info]) => {
      const alreadyReturned = workspace.returns
        .filter(
          (r) =>
            r.order_id === orderId &&
            r.product_id === product_id &&
            (r.status === 'Pending' || r.status === 'Approved')
        )
        .reduce((sum, r) => sum + r.qty, 0);
      const product = productMap.get(product_id);
      return {
        product_id,
        name: product?.name || product_id,
        gst_percent: product?.gst_percent ?? 0,
        boughtQty: info.boughtQty,
        alreadyReturned,
        remaining: Math.max(0, info.boughtQty - alreadyReturned),
        unitPrice: info.unitPrice,
      };
    });
  }, [workspace.orderItems, workspace.returns, orderId, productMap]);

  const [productId, setProductId] = useState(orderProducts[0]?.product_id ?? '');

  useEffect(() => {
    if (!orderProducts.some((p) => p.product_id === productId)) {
      setProductId(orderProducts[0]?.product_id ?? '');
    }
  }, [orderId, orderProducts, productId]);

  const [qtyText, setQtyText] = useState('1');
  const [reason, setReason] = useState<ReturnReason>('Damaged');
  const [proofUrl, setProofUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedLine = orderProducts.find((p) => p.product_id === productId) ?? null;
  const parsedQty = /^\d+$/.test(qtyText.trim()) ? Number(qtyText.trim()) : NaN;
  const qtyValid =
    Boolean(selectedLine) &&
    Number.isInteger(parsedQty) &&
    parsedQty > 0 &&
    parsedQty <= (selectedLine?.remaining ?? 0);

  const creditAmount =
    selectedLine && qtyValid
      ? round2(parsedQty * selectedLine.unitPrice * (1 + selectedLine.gst_percent / 100))
      : 0;

  const trimmedProof = proofUrl.trim();
  const proofValid = !trimmedProof || Boolean(safeHttpUrl(trimmedProof, false));
  const willRestock = (RESTOCK_ELIGIBLE_RETURN_REASONS as readonly string[]).includes(reason);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !orderId || !selectedLine || lockRef.current) return;
    setError(null);

    if (!qtyValid) {
      setError(`Return quantity must be between 1 and ${selectedLine.remaining}.`);
      return;
    }
    if (!proofValid) {
      setError('Proof URL must start with https:// or http://.');
      return;
    }

    const ok = await confirm({
      title: 'Submit credit return request?',
      description: 'Creates a Pending return request in Google Sheets for Admin review.',
      details: [
        `Client: ${clientMap.get(clientId)?.business_name || clientId}`,
        `Order: ${orderId} · Product: ${selectedLine.name}`,
        `Return Qty: ${parsedQty} · Reason: ${reason}`,
        `Credit Amount (incl. ${selectedLine.gst_percent}% GST): ${formatINR(creditAmount, true)}`,
        willRestock
          ? 'If approved, stock will be restored.'
          : 'If approved, stock will NOT be restored.',
      ],
      confirmLabel: 'Submit Request',
      tone: 'secondary',
    });
    if (!ok) return;

    lockRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitReturnRequest(token, workspace.spreadsheetId, {
        actorEmail: currentUser.email,
        actorRole: viewRole,
        client_id: clientId,
        order_id: orderId,
        product_id: selectedLine.product_id,
        qty: parsedQty,
        reason,
        proof_url: trimmedProof,
      });
      onToast(
        `Return ${res.return_id} submitted (${formatINR(res.credit_amount, true)}) — awaiting Admin approval.`,
        'success'
      );
      setQtyText('1');
      setProofUrl('');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not submit return request.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader title="Credit Return Request" onBack={onBack} />
      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-lg">
        {eligibleOrders.length === 0 ? (
          <EmptyStateCard
            icon="keyboard_return"
            title="No eligible orders"
            description="Credit returns can be submitted once you have at least one non-cancelled order."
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
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-md"
          >
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Submit Return for Approval
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Requests start as Pending. An Admin approves or rejects once.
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Client *</span>
                <select
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setError(null);
                  }}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                >
                  {clientsWithOrders.map((c) => (
                    <option key={c.client_id} value={c.client_id}>
                      {c.business_name} ({c.client_id})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Order *</span>
                <select
                  value={orderId}
                  onChange={(e) => {
                    setOrderId(e.target.value);
                    setError(null);
                  }}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                >
                  {ordersForClient.map((o) => (
                    <option key={o.order_id} value={o.order_id}>
                      {o.order_id} · {formatDisplayDate(o.date)} · {formatINR(o.grand_total)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">Product *</span>
              <select
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setError(null);
                }}
                disabled={orderProducts.length === 0}
                className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary disabled:opacity-50"
              >
                {orderProducts.length === 0 ? (
                  <option value="">No items found on this order</option>
                ) : (
                  orderProducts.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name} — Bought {p.boughtQty}, Returned {p.alreadyReturned}, Remaining{' '}
                      {p.remaining}
                    </option>
                  ))
                )}
              </select>
            </label>

            {selectedLine && (
              <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                <div>
                  <span className="font-label text-[11px] text-light-outline">Bought</span>
                  <p className="font-label text-label-lg tabular-nums">{selectedLine.boughtQty}</p>
                </div>
                <div>
                  <span className="font-label text-[11px] text-light-outline">Returned / Pend.</span>
                  <p className="font-label text-label-lg tabular-nums">
                    {selectedLine.alreadyReturned}
                  </p>
                </div>
                <div>
                  <span className="font-label text-[11px] text-light-outline">Max Returnable</span>
                  <p
                    className={`font-label text-label-lg tabular-nums ${
                      selectedLine.remaining === 0 ? 'text-light-error' : 'text-light-primary'
                    }`}
                  >
                    {selectedLine.remaining}
                  </p>
                </div>
                <div>
                  <span className="font-label text-[11px] text-light-outline">Rate + GST</span>
                  <p className="font-label text-label-lg tabular-nums">
                    {formatINR(selectedLine.unitPrice)} +{selectedLine.gst_percent}%
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">
                  Return Quantity *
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
                  placeholder={selectedLine ? `1–${selectedLine.remaining}` : '0'}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                />
                {selectedLine && selectedLine.remaining === 0 && (
                  <span className="font-label text-label-sm text-light-error">
                    All units of this item have already been returned or requested.
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Reason *</span>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as ReturnReason)}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                >
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <span className="font-body text-[12px] text-light-on-surface-variant">
                  {willRestock
                    ? 'On approval: stock_qty will be restored.'
                    : 'On approval: stock_qty will NOT be restored.'}
                </span>
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">
                Proof Photo / Document URL (optional)
              </span>
              <input
                type="url"
                value={proofUrl}
                onChange={(e) => {
                  setProofUrl(e.target.value);
                  setError(null);
                }}
                placeholder="https://example.com/damage-photo.jpg"
                className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
              />
            </label>

            <div className="bg-light-secondary-container border border-light-secondary rounded-lg p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <span className="font-label text-label-sm text-light-on-secondary-container">
                  Calculated Credit Amount (incl. GST)
                </span>
                <p className="font-body text-[12px] text-light-on-secondary-container/80">
                  qty × unit_price × (1 + gst / 100)
                </p>
              </div>
              <span className="font-headline text-headline-sm text-light-on-secondary-container tabular-nums">
                {formatINR(creditAmount, true)}
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!qtyValid || !proofValid || submitting || !isOnline}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-xl py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
              >
                <Icon name="send" className="text-[18px]" />
                <span>{submitting ? 'Submitting…' : 'Submit Return Request'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Recent Returns */}
        <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant">
            <h3 className="font-body text-title-md text-light-on-surface">
              Return Requests ({workspace.returns.length})
            </h3>
          </div>
          {workspace.returns.length === 0 ? (
            <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              No credit return requests submitted yet.
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {workspace.returns.map((r) => {
                const safeProof = r.proof_url ? safeHttpUrl(r.proof_url, false) : null;
                return (
                  <div
                    key={r.return_id}
                    className="px-gutter-lg py-gutter-md flex flex-wrap items-start justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className="font-mono text-mono-md font-semibold">{r.return_id}</span>
                        <ReturnStatusBadge status={r.status} />
                        <span className="px-2 py-0.5 rounded-md bg-light-surface-container font-label text-[11px] text-light-on-surface-variant">
                          {r.reason}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-light-on-surface">
                        {productMap.get(r.product_id)?.name || r.product_id} × {r.qty}
                      </p>
                      <p className="font-body text-label-md text-light-on-surface-variant">
                        {clientMap.get(r.client_id)?.business_name || r.client_id} · {r.order_id} ·{' '}
                        {formatDisplayDate(r.date)}
                      </p>
                      {safeProof && (
                        <a
                          href={safeProof}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary underline mt-0.5 w-fit"
                        >
                          <Icon name="open_in_new" className="text-[14px]" />
                          <span>View proof link</span>
                        </a>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                        {formatINR(r.credit_amount, true)}
                      </p>
                      {r.handled_by && (
                        <p className="font-body text-[11px] text-light-outline">
                          By {r.handled_by}
                        </p>
                      )}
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
