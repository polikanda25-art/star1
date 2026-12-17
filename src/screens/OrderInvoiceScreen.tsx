import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ContextualHeader,
  EmptyStateCard,
  HappyMartLogo,
  HighValueBadge,
  Icon,
  OrderStatusBadge,
  ReturnStatusBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { aiInvoiceSummary } from '../lib/aiApi';
import { HIGH_VALUE_ORDER_THRESHOLD, ORDER_STATUSES } from '../lib/config';
import {
  saveOrderInvoiceSummary,
  SheetsApiError,
  updateOrderStatus,
} from '../lib/sheetsApi';
import {
  buildTemplateInvoiceSummary,
  formatDisplayDate,
  formatINR,
  round2,
} from '../lib/validation';
import type { AppRoute, OrderStatus, UserRole, WorkspaceData } from '../types';

interface OrderInvoiceScreenProps {
  workspace: WorkspaceData;
  orderId: string;
  viewRole: UserRole;
  token: string;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function OrderInvoiceScreen({
  workspace,
  orderId,
  viewRole,
  token,
  onBack,
  onNavigate,
  onRefresh,
  onAuthExpired,
  onToast,
}: OrderInvoiceScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const order = workspace.orders.find((o) => o.order_id === orderId);
  const client = order ? workspace.clients.find((c) => c.client_id === order.client_id) : undefined;
  const items = useMemo(
    () => workspace.orderItems.filter((it) => it.order_id === orderId),
    [workspace.orderItems, orderId]
  );
  const productMap = useMemo(
    () => new Map(workspace.products.map((p) => [p.product_id, p])),
    [workspace.products]
  );
  const orderReturns = useMemo(
    () => workspace.returns.filter((r) => r.order_id === orderId),
    [workspace.returns, orderId]
  );

  const [summaryDraft, setSummaryDraft] = useState(order?.invoice_summary ?? '');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSource, setAiSource] = useState<'gemini' | 'template' | null>(null);
  const [savingSummary, setSavingSummary] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    setSummaryDraft(order?.invoice_summary ?? '');
    setAiSource(null);
    setAiError(null);
  }, [order?.order_id, order?.invoice_summary]);

  if (!order) {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Order Invoice" onBack={onBack} />
        <main className="flex-1 px-gutter-lg py-section max-w-lg mx-auto w-full">
          <EmptyStateCard
            icon="receipt_long"
            title="Invoice not found"
            description={`Order ${orderId} was not found or is outside your account's visibility.`}
            action={
              <button
                type="button"
                onClick={onBack}
                className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
              >
                Back to Orders
              </button>
            }
          />
        </main>
      </div>
    );
  }

  const totalUnits = items.reduce((sum, it) => sum + it.qty, 0);
  const isHighValue = order.grand_total >= HIGH_VALUE_ORDER_THRESHOLD;
  const totalCost = isAdmin
    ? round2(items.reduce((sum, it) => sum + (it.cost_price ?? 0) * it.qty, 0))
    : 0;
  const profitVal = isAdmin && typeof order.profit === 'number' ? order.profit : null;
  const marginPct =
    profitVal !== null && order.subtotal > 0 ? round2((profitVal / order.subtotal) * 100) : 0;

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    if (!isAdmin || nextStatus === order.status || lockRef.current) return;
    const ok = await confirm({
      title: `Change ${order.order_id} to ${nextStatus}?`,
      description: `Updates the order status from ${order.status} to ${nextStatus} in Google Sheets.`,
      details:
        nextStatus === 'Cancelled'
          ? ['Cancelled orders are excluded from KPI sales. Use Credit Returns or Restock if stock/credit already changed.']
          : undefined,
      confirmLabel: `Mark ${nextStatus}`,
      tone: nextStatus === 'Cancelled' ? 'danger' : 'primary',
    });
    if (!ok) return;
    lockRef.current = true;
    setUpdatingStatus(true);
    try {
      await updateOrderStatus(token, workspace.spreadsheetId, order.order_id, nextStatus);
      onToast(`Order ${order.order_id} marked ${nextStatus}.`, 'success');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not update order status.', 'error');
    } finally {
      lockRef.current = false;
      setUpdatingStatus(false);
    }
  };

  const handleGenerateSummary = async () => {
    setAiError(null);
    setAiLoading(true);
    const res = await aiInvoiceSummary(token, {
      order_id: order.order_id,
      date: order.date,
      client_name: client?.business_name || order.client_id,
      status: order.status,
      payment_terms: client?.payment_terms,
      subtotal: order.subtotal,
      gst_total: order.gst_total,
      grand_total: order.grand_total,
      items: items.map((it) => ({
        name: productMap.get(it.product_id)?.name || it.product_id,
        qty: it.qty,
        line_total: it.line_total,
      })),
    });
    setAiLoading(false);
    if (!res.ok) {
      setAiError(res.error);
      return;
    }
    setSummaryDraft(res.data.summary);
    setAiSource('gemini');
  };

  const handleInsertTemplate = () => {
    setAiError(null);
    setSummaryDraft(
      buildTemplateInvoiceSummary({
        order_id: order.order_id,
        date: order.date,
        client_name: client?.business_name || order.client_id,
        status: order.status,
        item_count: items.length,
        total_units: totalUnits,
        subtotal: order.subtotal,
        gst_total: order.gst_total,
        grand_total: order.grand_total,
        payment_terms: client?.payment_terms,
      })
    );
    setAiSource('template');
  };

  const handleSaveSummary = async () => {
    if (lockRef.current) return;
    const clean = summaryDraft.trim();
    if (!clean) {
      onToast('Generate or enter a summary before saving.', 'info');
      return;
    }
    const ok = await confirm({
      title: 'Save invoice summary to Google Sheet?',
      description: `Writes this summary into the invoice_summary column for ${order.order_id}.`,
      confirmLabel: 'Save Summary',
    });
    if (!ok) return;
    lockRef.current = true;
    setSavingSummary(true);
    try {
      await saveOrderInvoiceSummary(token, workspace.spreadsheetId, order.order_id, clean);
      onToast('Invoice summary saved to Orders tab.', 'success');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not save summary.', 'error');
    } finally {
      lockRef.current = false;
      setSavingSummary(false);
    }
  };

  const handleCopyInvoice = async () => {
    const text =
      summaryDraft.trim() ||
      buildTemplateInvoiceSummary({
        order_id: order.order_id,
        date: order.date,
        client_name: client?.business_name || order.client_id,
        status: order.status,
        item_count: items.length,
        total_units: totalUnits,
        subtotal: order.subtotal,
        gst_total: order.gst_total,
        grand_total: order.grand_total,
        payment_terms: client?.payment_terms,
      });
    try {
      await navigator.clipboard.writeText(text);
      onToast('Invoice summary copied to clipboard.', 'success');
    } catch {
      onToast('Could not copy automatically.', 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title={`Invoice ${order.order_id}`}
        onBack={onBack}
        right={
          <>
            <button
              type="button"
              onClick={() => void handleCopyInvoice()}
              className="inline-flex items-center gap-1 border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-gutter-xs rounded-md font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
            >
              <Icon name="content_copy" className="text-[16px]" />
              <span className="hidden sm:inline">Copy</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 bg-light-primary text-light-on-primary px-gutter-md py-gutter-xs rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
            >
              <Icon name="print" className="text-[16px]" />
              <span>Print</span>
            </button>
          </>
        }
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-lg">
        {/* Printable B2B Invoice Sheet (Never contains cost_price or profit) */}
        <article className="bg-white border border-light-outline-variant rounded-xl p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-start justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
            <div className="flex items-center gap-gutter-md">
              <HappyMartLogo size="sm" />
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">Happy Mart</h2>
                <p className="font-body text-label-md text-light-on-surface-variant">
                  B2B Wholesale Tax Invoice
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right flex flex-col sm:items-end gap-1">
              <div className="flex items-center gap-gutter-xs flex-wrap">
                <span className="font-mono text-title-md font-semibold text-light-on-surface">
                  {order.order_id}
                </span>
                <OrderStatusBadge status={order.status} />
                {isHighValue && <HighValueBadge />}
              </div>
              <p className="font-body text-label-md text-light-on-surface-variant">
                Date: {formatDisplayDate(order.date)}
              </p>
              <p className="font-body text-[12px] text-light-outline">
                Created by: {order.created_by}
              </p>
            </div>
          </div>

          {/* Client Billing Block */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md bg-light-surface-container-low rounded-lg p-gutter-md border border-light-outline-variant/60">
            <div>
              <span className="font-label text-label-sm text-light-outline uppercase">Bill To</span>
              <p className="font-body text-title-md text-light-on-surface mt-0.5">
                {client?.business_name || order.client_id}
              </p>
              {client && (
                <>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {client.contact_name} · {client.region} Zone
                  </p>
                  {client.gstin && (
                    <p className="font-mono text-[12px] text-light-on-surface-variant mt-0.5">
                      GSTIN: {client.gstin}
                    </p>
                  )}
                </>
              )}
            </div>
            {client && (
              <div className="sm:text-right">
                <span className="font-label text-label-sm text-light-outline uppercase">
                  Contact &amp; Terms
                </span>
                <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                  {client.phone}
                </p>
                <p className="font-body text-body-md text-light-on-surface-variant truncate">
                  {client.email}
                </p>
                <p className="font-label text-label-md text-light-primary mt-0.5">
                  Terms: {client.payment_terms}
                </p>
              </div>
            )}
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant font-label text-label-sm text-light-outline">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Rate (₹)</th>
                  <th className="py-2 px-2 text-right">GST</th>
                  <th className="py-2 pl-2 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60 font-body text-body-md">
                {items.map((it, idx) => {
                  const prod = productMap.get(it.product_id);
                  return (
                    <tr key={`${it.product_id}-${idx}`}>
                      <td className="py-2.5 pr-2 text-light-outline tabular-nums">{idx + 1}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-label text-label-md text-light-on-surface">
                          {prod?.name || it.product_id}
                        </p>
                        <p className="font-mono text-[11px] text-light-outline">
                          {it.product_id}
                          {prod?.sku_barcode ? ` · ${prod.sku_barcode}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">{it.qty}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {formatINR(it.unit_price, true)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {prod ? `${prod.gst_percent}%` : '—'}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-label tabular-nums">
                        {formatINR(it.line_total, true)}
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-gutter-lg text-center text-light-on-surface-variant">
                      No line items found for this order.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="flex justify-end pt-gutter-md border-t border-light-outline-variant">
            <dl className="w-full sm:w-72 flex flex-col gap-gutter-xs text-body-md">
              <div className="flex justify-between">
                <dt className="text-light-on-surface-variant">Subtotal (excl. GST)</dt>
                <dd className="font-label tabular-nums">{formatINR(order.subtotal, true)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-light-on-surface-variant">GST Total</dt>
                <dd className="font-label tabular-nums">{formatINR(order.gst_total, true)}</dd>
              </div>
              <div className="flex justify-between pt-gutter-sm border-t border-light-outline-variant">
                <dt className="font-body text-title-md text-light-on-surface">Grand Total</dt>
                <dd className="font-headline text-headline-sm text-light-primary tabular-nums">
                  {formatINR(order.grand_total, true)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Saved Invoice Summary visible on print */}
          {order.invoice_summary.trim() && (
            <div className="bg-light-primary-container/40 border border-light-primary/25 rounded-md p-gutter-md">
              <span className="font-label text-label-sm text-light-primary uppercase">
                Invoice Summary
              </span>
              <p className="font-body text-body-md text-light-on-surface whitespace-pre-line mt-1 leading-relaxed">
                {order.invoice_summary}
              </p>
            </div>
          )}
        </article>

        {/* 3-Line Invoice Summary Editor (Gemini AI + Save to Sheet) */}
        <section className="no-print bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <h3 className="font-body text-title-md text-light-on-surface">
                3-Line Invoice Summary
              </h3>
              {aiSource === 'gemini' && (
                <span className="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-[11px]">
                  Drafted by Gemini
                </span>
              )}
              {aiSource === 'template' && (
                <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-[11px]">
                  Plain-text template
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={aiLoading || !isOnline}
              onClick={() => void handleGenerateSummary()}
              className="inline-flex items-center gap-1 bg-light-primary-container text-light-on-primary-container border border-light-primary/30 px-gutter-md py-1.5 rounded-md font-label text-label-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Icon name="auto_awesome" className="text-[16px]" />
              <span>{aiLoading ? 'Generating…' : 'Generate with Gemini'}</span>
            </button>
          </div>

          {aiError && (
            <div className="bg-light-warning-container border border-light-secondary rounded-md p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-body text-label-md text-light-on-warning-container">
                {aiError}
              </span>
              <button
                type="button"
                onClick={handleInsertTemplate}
                className="font-label text-label-md text-light-on-warning-container underline whitespace-nowrap"
              >
                Insert plain-text template
              </button>
            </div>
          )}

          <textarea
            rows={3}
            maxLength={1000}
            value={summaryDraft}
            onChange={(e) => {
              setSummaryDraft(e.target.value);
              if (aiSource) setAiSource(null);
            }}
            placeholder="Generate a crisp 3-line summary for WhatsApp or client records, then save it to the Orders sheet…"
            className="w-full bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={handleInsertTemplate}
              className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary underline"
            >
              Insert plain-text template
            </button>
            <button
              type="button"
              disabled={savingSummary || !isOnline || !summaryDraft.trim()}
              onClick={() => void handleSaveSummary()}
              className="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Icon name="save" className="text-[18px]" />
              <span>{savingSummary ? 'Saving…' : 'Save Summary to Sheet'}</span>
            </button>
          </div>
        </section>

        {/* Admin-only Internal Status & Profit Panel */}
        {isAdmin && (
          <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-body text-title-md text-light-on-surface">
                Update Order Status
              </h3>
              <div className="flex flex-wrap gap-gutter-xs">
                {ORDER_STATUSES.map((st) => {
                  const active = order.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={active || updatingStatus || !isOnline}
                      onClick={() => void handleStatusChange(st)}
                      className={`px-gutter-md py-1.5 rounded-md font-label text-label-md border transition-colors ${
                        active
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : st === 'Cancelled'
                            ? 'bg-light-surface text-light-error border-light-error/50 hover:bg-light-error-container disabled:opacity-50'
                            : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:bg-light-surface-container disabled:opacity-50'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </section>

            {profitVal !== null && (
              <section className="bg-light-primary-container/50 border border-light-primary/30 rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-body text-title-md text-light-on-primary-container">
                    Internal Profit (Admin)
                  </h3>
                  <span className="font-label text-label-sm text-light-primary">Not printed</span>
                </div>
                <div className="grid grid-cols-3 gap-gutter-sm pt-1">
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Cost Total
                    </span>
                    <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                      {formatINR(totalCost, true)}
                    </p>
                  </div>
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Profit (ex GST)
                    </span>
                    <p
                      className={`font-label text-label-lg tabular-nums ${
                        profitVal < 0 ? 'text-light-error' : 'text-light-primary'
                      }`}
                    >
                      {formatINR(profitVal, true)}
                    </p>
                  </div>
                  <div>
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Margin
                    </span>
                    <p className="font-label text-label-lg text-light-primary tabular-nums">
                      {marginPct.toFixed(1)}%
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* Credit Returns Section */}
        <section className="no-print bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h3 className="font-body text-title-md text-light-on-surface">
              Credit Returns ({orderReturns.length})
            </h3>
            {order.status !== 'Cancelled' && (
              <button
                type="button"
                onClick={() => onNavigate({ name: 'credit-return', orderId: order.order_id })}
                className="inline-flex items-center gap-gutter-xs border border-light-secondary bg-light-secondary-container text-light-on-secondary-container px-gutter-md py-1.5 rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
              >
                <Icon name="keyboard_return" className="text-[18px]" />
                <span>Request Credit Return</span>
              </button>
            )}
          </div>
          {orderReturns.length === 0 ? (
            <p className="font-body text-body-md text-light-on-surface-variant">
              No return requests recorded against this invoice.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {orderReturns.map((r) => (
                <div
                  key={r.return_id}
                  className="py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-gutter-xs flex-wrap">
                      <span className="font-mono text-mono-md font-semibold">{r.return_id}</span>
                      <ReturnStatusBadge status={r.status} />
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {r.reason}
                      </span>
                    </div>
                    <p className="font-body text-label-md text-light-on-surface-variant">
                      {productMap.get(r.product_id)?.name || r.product_id} × {r.qty} ·{' '}
                      {formatDisplayDate(r.date)}
                    </p>
                  </div>
                  <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                    {formatINR(r.credit_amount, true)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
