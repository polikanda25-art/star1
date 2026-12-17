import React, { useMemo, useState } from 'react';
import {
  EmptyStateCard,
  HighValueBadge,
  Icon,
  OrderStatusBadge,
} from '../components/UiPrimitives';
import { HIGH_VALUE_ORDER_THRESHOLD, ORDER_STATUSES } from '../lib/config';
import { formatDisplayDate, formatINR } from '../lib/validation';
import type { AppRoute, OrderStatus, SheetUser, UserRole, WorkspaceData } from '../types';

interface OrdersListScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  initialMineOnly?: boolean;
  onNavigate: (route: AppRoute) => void;
}

export function OrdersListScreen({
  workspace,
  currentUser,
  viewRole,
  initialMineOnly = false,
  onNavigate,
}: OrdersListScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [mineOnly, setMineOnly] = useState(!isAdmin || initialMineOnly);

  const clientMap = useMemo(
    () => new Map(workspace.clients.map((c) => [c.client_id, c])),
    [workspace.clients]
  );

  const itemCountMap = useMemo(() => {
    const map = new Map<string, { lines: number; units: number }>();
    for (const it of workspace.orderItems) {
      const prev = map.get(it.order_id) ?? { lines: 0, units: 0 };
      map.set(it.order_id, { lines: prev.lines + 1, units: prev.units + it.qty });
    }
    return map;
  }, [workspace.orderItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const myEmail = currentUser.email.toLowerCase();
    return workspace.orders.filter((o) => {
      if ((!isAdmin || mineOnly) && o.created_by.toLowerCase() !== myEmail) return false;
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      const client = clientMap.get(o.client_id);
      return (
        o.order_id.toLowerCase().includes(q) ||
        o.client_id.toLowerCase().includes(q) ||
        (client?.business_name.toLowerCase().includes(q) ?? false) ||
        o.created_by.toLowerCase().includes(q)
      );
    });
  }, [workspace.orders, isAdmin, mineOnly, currentUser.email, statusFilter, query, clientMap]);

  return (
    <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-6xl mx-auto w-full flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-lg-mobile text-light-on-surface lg:hidden">
            {isAdmin ? 'Wholesale Orders' : 'My Orders'}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {filtered.length} order{filtered.length === 1 ? '' : 's'}
            {!isAdmin ? ' · Showing your own orders' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ name: 'new-order' })}
          className="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-lg hover:opacity-90 whitespace-nowrap"
        >
          <Icon name="add_circle" className="text-[18px]" />
          <span>New Order</span>
        </button>
      </div>

      {/* Search & Filters */}
      <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="relative flex-1 min-w-[200px]">
            <Icon
              name="search"
              className="text-[20px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order ID, client name, or email…"
              className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-md pl-10 pr-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
            />
          </div>
          {isAdmin && (
            <label className="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 font-label text-label-md text-light-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={mineOnly}
                onChange={(e) => setMineOnly(e.target.checked)}
                className="w-4 h-4 accent-[#0B6E4F]"
              />
              <span>Mine only</span>
            </label>
          )}
        </div>

        <div className="flex items-center gap-gutter-xs overflow-x-auto no-scrollbar">
          {(['All', ...ORDER_STATUSES] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-gutter-md py-1 rounded-md font-label text-label-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low'
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders List */}
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon="receipt_long"
          title="No orders match"
          description={
            workspace.orders.length === 0
              ? 'Place a wholesale order to record it in the Orders and Order_Items tabs.'
              : 'Try adjusting your search query or status filter.'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate({ name: 'new-order' })}
              className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
            >
              Create New Order
            </button>
          }
        />
      ) : (
        <div className="bg-light-surface border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
          {filtered.map((o) => {
            const client = clientMap.get(o.client_id);
            const counts = itemCountMap.get(o.order_id) ?? { lines: 0, units: 0 };
            const isHighValue = o.grand_total >= HIGH_VALUE_ORDER_THRESHOLD;
            return (
              <button
                key={o.order_id}
                type="button"
                onClick={() => onNavigate({ name: 'order-invoice', orderId: o.order_id })}
                className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
              >
                <div className="min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center gap-gutter-xs flex-wrap">
                    <span className="font-mono text-mono-md font-semibold text-light-on-surface">
                      {o.order_id}
                    </span>
                    <OrderStatusBadge status={o.status} />
                    {isHighValue && <HighValueBadge />}
                  </div>
                  <p className="font-body text-title-md text-light-on-surface truncate">
                    {client?.business_name || o.client_id}
                  </p>
                  <p className="font-body text-label-md text-light-on-surface-variant truncate">
                    {formatDisplayDate(o.date)} · {counts.lines} SKU{counts.lines === 1 ? '' : 's'} ·{' '}
                    {counts.units} units{isAdmin ? ` · By ${o.created_by}` : ''}
                  </p>
                </div>
                <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 shrink-0">
                  <span className="font-headline text-headline-sm text-light-primary tabular-nums">
                    {formatINR(o.grand_total)}
                  </span>
                  {isAdmin && typeof o.profit === 'number' && (
                    <span
                      className={`font-label text-label-sm tabular-nums ${
                        o.profit < 0 ? 'text-light-error' : 'text-light-on-surface-variant'
                      }`}
                    >
                      Profit {formatINR(o.profit)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
