import React, { useMemo, useRef, useState } from 'react';
import {
  AccessBlockedCard,
  ContextualHeader,
  EmptyStateCard,
  Icon,
  ReturnStatusBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { RESTOCK_ELIGIBLE_RETURN_REASONS } from '../lib/config';
import { decideReturnRequest, SheetsApiError } from '../lib/sheetsApi';
import { formatDisplayDate, formatINR, safeHttpUrl } from '../lib/validation';
import type { AppRoute, ReturnRequest, ReturnStatus, SheetUser, UserRole, WorkspaceData } from '../types';

interface ReturnsApprovalScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ReturnsApprovalScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  onBack,
  onNavigate,
  onRefresh,
  onAuthExpired,
  onToast,
}: ReturnsApprovalScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const [tab, setTab] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');
  const [busyId, setBusyId] = useState<string | null>(null);

  const clientMap = useMemo(
    () => new Map(workspace.clients.map((c) => [c.client_id, c])),
    [workspace.clients]
  );
  const productMap = useMemo(
    () => new Map(workspace.products.map((p) => [p.product_id, p])),
    [workspace.products]
  );

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Returns Approval" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  const counts = {
    Pending: workspace.returns.filter((r) => r.status === 'Pending').length,
    Approved: workspace.returns.filter((r) => r.status === 'Approved').length,
    Rejected: workspace.returns.filter((r) => r.status === 'Rejected').length,
    All: workspace.returns.length,
  };

  const filtered =
    tab === 'All' ? workspace.returns : workspace.returns.filter((r) => r.status === tab);

  const handleDecision = async (
    ret: ReturnRequest,
    decision: Extract<ReturnStatus, 'Approved' | 'Rejected'>
  ) => {
    if (ret.status !== 'Pending' || lockRef.current) return;
    const willRestock = (RESTOCK_ELIGIBLE_RETURN_REASONS as readonly string[]).includes(ret.reason);
    const clientName = clientMap.get(ret.client_id)?.business_name || ret.client_id;
    const prodName = productMap.get(ret.product_id)?.name || ret.product_id;

    const details =
      decision === 'Approved'
        ? [
            `Return: ${ret.return_id} (${ret.order_id})`,
            `Client: ${clientName} — outstanding reduced by ${formatINR(ret.credit_amount, true)}`,
            `Item: ${prodName} × ${ret.qty} · Reason: ${ret.reason}`,
            willRestock
              ? `Restores +${ret.qty} units to Products.stock_qty (${ret.reason}).`
              : `Does NOT restore stock (${ret.reason}).`,
            'This decision is final and cannot be changed.',
          ]
        : [
            `Return: ${ret.return_id} (${ret.order_id})`,
            `Client: ${clientName} — no credit or stock changes will be applied.`,
            'This decision is final and cannot be changed.',
          ];

    const ok = await confirm({
      title: `${decision === 'Approved' ? 'Approve' : 'Reject'} ${ret.return_id}?`,
      description: `Marks this return request as ${decision} once in Google Sheets.`,
      details,
      confirmLabel: decision === 'Approved' ? 'Approve Return' : 'Reject Return',
      tone: decision === 'Approved' ? 'primary' : 'danger',
    });
    if (!ok) return;

    lockRef.current = true;
    setBusyId(ret.return_id);
    try {
      const res = await decideReturnRequest(
        token,
        workspace.spreadsheetId,
        currentUser.email,
        ret.return_id,
        decision
      );
      if (decision === 'Approved') {
        onToast(
          `Approved ${ret.return_id}. Credit applied${res.restocked ? ' & stock restored' : ' (no restock)'}.`,
          'success'
        );
      } else {
        onToast(`Rejected ${ret.return_id}.`, 'info');
      }
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not update return request.', 'error');
    } finally {
      lockRef.current = false;
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title="Returns Approval"
        onBack={onBack}
        right={
          <button
            type="button"
            onClick={() => onNavigate({ name: 'credit-return' })}
            className="inline-flex items-center gap-1 border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-1.5 rounded-md font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
          >
            <Icon name="add" className="text-[16px]" />
            <span>New</span>
          </button>
        }
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-md">
        <div className="flex items-center gap-gutter-xs overflow-x-auto no-scrollbar">
          {(['Pending', 'Approved', 'Rejected', 'All'] as const).map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-gutter-md py-1.5 rounded-md font-label text-label-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low'
                }`}
              >
                {t} ({counts[t]})
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <EmptyStateCard
            icon="fact_check"
            title={tab === 'Pending' ? 'No pending returns' : `No ${tab.toLowerCase()} returns`}
            description="Return requests submitted by staff will appear here for one-time Admin approval."
          />
        ) : (
          <div className="flex flex-col gap-gutter-md">
            {filtered.map((ret) => {
              const client = clientMap.get(ret.client_id);
              const product = productMap.get(ret.product_id);
              const willRestock = (RESTOCK_ELIGIBLE_RETURN_REASONS as readonly string[]).includes(
                ret.reason
              );
              const safeProof = ret.proof_url ? safeHttpUrl(ret.proof_url, false) : null;
              const isBusy = busyId === ret.return_id;

              return (
                <article
                  key={ret.return_id}
                  className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className="font-mono text-title-md font-semibold text-light-on-surface">
                          {ret.return_id}
                        </span>
                        <ReturnStatusBadge status={ret.status} />
                        <span className="px-2 py-0.5 rounded-md bg-light-surface-container font-label text-[11px] text-light-on-surface-variant">
                          {ret.reason}
                        </span>
                      </div>
                      <p className="font-body text-label-md text-light-on-surface-variant">
                        {formatDisplayDate(ret.date)} · Order{' '}
                        <button
                          type="button"
                          onClick={() => onNavigate({ name: 'order-invoice', orderId: ret.order_id })}
                          className="font-mono text-light-primary underline"
                        >
                          {ret.order_id}
                        </button>
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <span className="font-label text-[11px] text-light-outline block">
                        Credit Amount
                      </span>
                      <span className="font-headline text-headline-sm text-light-primary tabular-nums">
                        {formatINR(ret.credit_amount, true)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm bg-light-surface-container-low rounded-lg p-gutter-md border border-light-outline-variant/60">
                    <div>
                      <span className="font-label text-[11px] text-light-outline">Client</span>
                      <p className="font-label text-label-lg text-light-on-surface">
                        {client?.business_name || ret.client_id}
                      </p>
                    </div>
                    <div>
                      <span className="font-label text-[11px] text-light-outline">Product &amp; Qty</span>
                      <p className="font-label text-label-lg text-light-on-surface">
                        {product?.name || ret.product_id} × {ret.qty}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex flex-wrap items-center gap-gutter-md">
                      <span
                        className={`inline-flex items-center gap-1 font-label text-label-sm ${
                          willRestock ? 'text-light-primary' : 'text-light-on-surface-variant'
                        }`}
                      >
                        <Icon
                          name={willRestock ? 'inventory' : 'do_not_disturb_on'}
                          className="text-[16px]"
                        />
                        <span>
                          {willRestock
                            ? 'Restores stock (Wrong Item / Excess)'
                            : 'No stock restoration (Damaged / Expired)'}
                        </span>
                      </span>
                      {safeProof && (
                        <a
                          href={safeProof}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-label text-label-md text-light-primary underline"
                        >
                          <Icon name="open_in_new" className="text-[16px]" />
                          <span>Open proof</span>
                        </a>
                      )}
                    </div>

                    {ret.status === 'Pending' ? (
                      <div className="flex items-center gap-gutter-sm w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={isBusy || !isOnline}
                          onClick={() => void handleDecision(ret, 'Rejected')}
                          className="flex-1 sm:flex-none px-gutter-lg py-gutter-sm rounded-md border border-light-error text-light-error bg-light-surface hover:bg-light-error-container font-label text-label-md disabled:opacity-50 whitespace-nowrap"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || !isOnline}
                          onClick={() => void handleDecision(ret, 'Approved')}
                          className="flex-1 sm:flex-none px-gutter-lg py-gutter-sm rounded-md bg-light-primary text-light-on-primary hover:opacity-90 font-label text-label-md disabled:opacity-50 whitespace-nowrap"
                        >
                          {isBusy ? 'Saving…' : 'Approve'}
                        </button>
                      </div>
                    ) : (
                      <span className="font-body text-label-md text-light-outline">
                        Locked · {ret.status} by {ret.handled_by || 'Admin'}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
