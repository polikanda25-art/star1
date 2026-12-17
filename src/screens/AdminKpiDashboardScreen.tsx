import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AccessBlockedCard, ContextualHeader, Icon } from '../components/UiPrimitives';
import { MONTHLY_SALES_TARGET, REGIONS } from '../lib/config';
import {
  formatDateISO,
  formatINR,
  formatINRCompact,
  parseISODate,
  round2,
} from '../lib/validation';
import {
  getStockStatus,
  isCriticalOrOut,
  type DateFilter,
  type UserRegion,
  type UserRole,
  type WorkspaceData,
} from '../types';

interface AdminKpiDashboardScreenProps {
  workspace: WorkspaceData;
  viewRole: UserRole;
  onBack: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

const DATE_FILTERS: DateFilter[] = ['Today', '7d', '30d', 'All'];
const STOCK_COLORS: Record<string, string> = {
  OK: '#0B6E4F',
  LOW: '#F28C28',
  CRITICAL: '#DC2626',
  'OUT OF STOCK': '#7F1D1D',
};

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function matchesDateFilter(rawDate: string, filter: DateFilter, todayMs: number): boolean {
  if (filter === 'All') return true;
  const parsed = parseISODate(rawDate);
  if (!parsed) return false;
  const ms = startOfDay(parsed);
  if (filter === 'Today') return ms === todayMs;
  const dayMs = 86_400_000;
  if (filter === '7d') return ms >= todayMs - 6 * dayMs && ms <= todayMs;
  return ms >= todayMs - 29 * dayMs && ms <= todayMs;
}

export function AdminKpiDashboardScreen({
  workspace,
  viewRole,
  onBack,
  onRefresh,
  refreshing,
}: AdminKpiDashboardScreenProps) {
  const [dateFilter, setDateFilter] = useState<DateFilter>('30d');
  const [regionFilter, setRegionFilter] = useState<UserRegion>('All');

  const analytics = useMemo(() => {
    const now = new Date();
    const todayMs = startOfDay(now);
    const currYear = now.getFullYear();
    const currMonth = now.getMonth();

    const clientMap = new Map(workspace.clients.map((c) => [c.client_id, c]));
    const productMap = new Map(workspace.products.map((p) => [p.product_id, p]));
    const orderItemLookup = new Map<string, { unit_price: number; cost_price: number }>();
    for (const it of workspace.orderItems) {
      const key = `${it.order_id}::${it.product_id}`;
      if (!orderItemLookup.has(key)) {
        orderItemLookup.set(key, {
          unit_price: it.unit_price,
          cost_price: it.cost_price ?? productMap.get(it.product_id)?.cost_price ?? 0,
        });
      }
    }

    const regionMatchesClient = (clientId: string): boolean => {
      if (regionFilter === 'All') return true;
      return clientMap.get(clientId)?.region === regionFilter;
    };

    const filteredOrders = workspace.orders.filter(
      (o) =>
        o.status !== 'Cancelled' &&
        regionMatchesClient(o.client_id) &&
        matchesDateFilter(o.date, dateFilter, todayMs)
    );
    const filteredOrderIds = new Set(filteredOrders.map((o) => o.order_id));

    const approvedReturns = workspace.returns.filter(
      (r) =>
        r.status === 'Approved' &&
        regionMatchesClient(r.client_id) &&
        matchesDateFilter(r.date, dateFilter, todayMs)
    );

    const grossSales = filteredOrders.reduce((s, o) => s + o.grand_total, 0);
    const grossSubtotal = filteredOrders.reduce((s, o) => s + o.subtotal, 0);
    const grossProfit = filteredOrders.reduce((s, o) => s + (o.profit ?? 0), 0);
    const returnsValue = approvedReturns.reduce((s, r) => s + r.credit_amount, 0);

    let returnSubtotal = 0;
    let returnProfit = 0;
    for (const r of approvedReturns) {
      const prod = productMap.get(r.product_id);
      const itemRef = orderItemLookup.get(`${r.order_id}::${r.product_id}`);
      const unitPrice = itemRef?.unit_price ?? prod?.b2b_price ?? 0;
      const costPrice = itemRef?.cost_price ?? prod?.cost_price ?? 0;
      returnSubtotal += unitPrice * r.qty;
      returnProfit += (unitPrice - costPrice) * r.qty;
    }

    const netSales = round2(grossSales - returnsValue);
    const netSubtotal = round2(grossSubtotal - returnSubtotal);
    const netProfit = round2(grossProfit - returnProfit);
    const marginPct = netSubtotal > 0 ? round2((netProfit / netSubtotal) * 100) : 0;
    const orderCount = filteredOrders.length;
    const aov = orderCount > 0 ? round2(Math.max(0, netSales) / orderCount) : 0;

    // Region-filtered inventory & outstanding credit
    const regionProducts = workspace.products.filter(
      (p) => p.is_active && (regionFilter === 'All' || p.region === regionFilter)
    );
    const stockValue = round2(
      regionProducts.reduce((s, p) => s + p.stock_qty * (p.cost_price ?? 0), 0)
    );
    const criticalItems = regionProducts.filter((p) => isCriticalOrOut(p.stock_qty)).length;

    const regionClients = workspace.clients.filter(
      (c) => regionFilter === 'All' || c.region === regionFilter
    );
    const outstandingCredit = round2(regionClients.reduce((s, c) => s + c.outstanding, 0));

    // Current calendar month net sales for Monthly Target Bar (₹500,000)
    const isCurrentMonth = (raw: string): boolean => {
      const d = parseISODate(raw);
      return Boolean(d && d.getFullYear() === currYear && d.getMonth() === currMonth);
    };
    const monthOrderSales = workspace.orders
      .filter((o) => o.status !== 'Cancelled' && regionMatchesClient(o.client_id) && isCurrentMonth(o.date))
      .reduce((s, o) => s + o.grand_total, 0);
    const monthApprovedReturns = workspace.returns
      .filter((r) => r.status === 'Approved' && regionMatchesClient(r.client_id) && isCurrentMonth(r.date))
      .reduce((s, r) => s + r.credit_amount, 0);
    const monthlyNetSales = round2(monthOrderSales - monthApprovedReturns);
    const monthlyPct = Math.max(0, Math.min(100, (monthlyNetSales / MONTHLY_SALES_TARGET) * 100));

    // 1. Trend Chart (daily buckets, subtracting approved returns)
    const dailyMap = new Map<string, { sales: number; profit: number }>();
    for (const o of filteredOrders) {
      const d = parseISODate(o.date);
      const key = d ? formatDateISO(d) : o.date;
      const prev = dailyMap.get(key) ?? { sales: 0, profit: 0 };
      prev.sales += o.grand_total;
      prev.profit += o.profit ?? 0;
      dailyMap.set(key, prev);
    }
    for (const r of approvedReturns) {
      const d = parseISODate(r.date);
      const key = d ? formatDateISO(d) : r.date;
      const prev = dailyMap.get(key) ?? { sales: 0, profit: 0 };
      const prod = productMap.get(r.product_id);
      const itemRef = orderItemLookup.get(`${r.order_id}::${r.product_id}`);
      const unitPrice = itemRef?.unit_price ?? prod?.b2b_price ?? 0;
      const costPrice = itemRef?.cost_price ?? prod?.cost_price ?? 0;
      prev.sales -= r.credit_amount;
      prev.profit -= (unitPrice - costPrice) * r.qty;
      dailyMap.set(key, prev);
    }
    const trendData = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, vals]) => {
        const d = parseISODate(iso);
        return {
          label: d ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : iso,
          sales: round2(vals.sales),
          profit: round2(vals.profit),
        };
      });

    // 2. Category Sales & 4. Top 5 Products (excl. GST net revenue)
    const categoryTotals = new Map<string, number>();
    const productTotals = new Map<string, number>();
    for (const it of workspace.orderItems) {
      if (!filteredOrderIds.has(it.order_id)) continue;
      const prod = productMap.get(it.product_id);
      const cat = prod?.category || 'Other';
      const label = prod?.name || it.product_id;
      categoryTotals.set(cat, (categoryTotals.get(cat) ?? 0) + it.line_total);
      productTotals.set(label, (productTotals.get(label) ?? 0) + it.line_total);
    }
    for (const r of approvedReturns) {
      const prod = productMap.get(r.product_id);
      const cat = prod?.category || 'Other';
      const label = prod?.name || r.product_id;
      const itemRef = orderItemLookup.get(`${r.order_id}::${r.product_id}`);
      const unitPrice = itemRef?.unit_price ?? prod?.b2b_price ?? 0;
      const deduction = unitPrice * r.qty;
      categoryTotals.set(cat, (categoryTotals.get(cat) ?? 0) - deduction);
      productTotals.set(label, (productTotals.get(label) ?? 0) - deduction);
    }
    const categoryData = Array.from(categoryTotals.entries())
      .map(([category, sales]) => ({ category, sales: round2(Math.max(0, sales)) }))
      .sort((a, b) => b.sales - a.sales);

    const topProducts = Array.from(productTotals.entries())
      .map(([name, revenue]) => ({
        name: name.length > 22 ? `${name.slice(0, 20)}…` : name,
        fullName: name,
        revenue: round2(Math.max(0, revenue)),
      }))
      .filter((x) => x.revenue > 0)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // 3. Stock Health Donut
    const stockCounts = { OK: 0, LOW: 0, CRITICAL: 0, 'OUT OF STOCK': 0 };
    for (const p of regionProducts) {
      const st = getStockStatus(p.stock_qty);
      if (st === 'CRITICAL STATUS') stockCounts.CRITICAL += 1;
      else stockCounts[st] += 1;
    }
    const stockDonut = Object.entries(stockCounts)
      .filter(([, count]) => count > 0)
      .map(([name, value]) => ({ name, value }));

    // 5. Top 5 Clients (net grand total minus approved returns)
    const clientTotals = new Map<string, number>();
    for (const o of filteredOrders) {
      const label = clientMap.get(o.client_id)?.business_name || o.client_id;
      clientTotals.set(label, (clientTotals.get(label) ?? 0) + o.grand_total);
    }
    for (const r of approvedReturns) {
      const label = clientMap.get(r.client_id)?.business_name || r.client_id;
      clientTotals.set(label, (clientTotals.get(label) ?? 0) - r.credit_amount);
    }
    const topClients = Array.from(clientTotals.entries())
      .map(([name, revenue]) => ({
        name: name.length > 22 ? `${name.slice(0, 20)}…` : name,
        fullName: name,
        revenue: round2(Math.max(0, revenue)),
      }))
      .filter((x) => x.revenue > 0)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      netSales,
      orderCount,
      netProfit,
      marginPct,
      aov,
      stockValue,
      criticalItems,
      returnsValue: round2(returnsValue),
      approvedReturnCount: approvedReturns.length,
      outstandingCredit,
      monthlyNetSales,
      monthlyPct,
      monthLabel: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      trendData,
      categoryData,
      stockDonut,
      topProducts,
      topClients,
    };
  }, [workspace, dateFilter, regionFilter]);

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="KPI Dashboard" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title="Admin KPI Dashboard"
        onBack={onBack}
        right={
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="inline-flex items-center gap-1 border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-1.5 rounded-md font-label text-label-md hover:bg-light-surface-container disabled:opacity-50"
          >
            <Icon name="refresh" className={`text-[18px] ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        }
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-6xl mx-auto w-full flex flex-col gap-gutter-lg">
        {/* Filters */}
        <section className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-xs overflow-x-auto no-scrollbar">
            {DATE_FILTERS.map((df) => {
              const active = dateFilter === df;
              return (
                <button
                  key={df}
                  type="button"
                  onClick={() => setDateFilter(df)}
                  className={`px-gutter-md py-1.5 rounded-md font-label text-label-md border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  {df}
                </button>
              );
            })}
          </div>
          <select
            aria-label="Filter KPIs by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value as UserRegion)}
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-md py-1.5 font-label text-label-md text-light-on-surface outline-none focus:border-light-primary"
          >
            <option value="All">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r} Zone
              </option>
            ))}
          </select>
        </section>

        {/* Monthly Target Bar (₹500,000) */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
            <div>
              <span className="font-label text-label-sm text-light-primary uppercase">
                Monthly Sales Target · {analytics.monthLabel}
              </span>
              <p className="font-headline text-headline-sm text-light-on-surface tabular-nums mt-0.5">
                {formatINR(analytics.monthlyNetSales)}{' '}
                <span className="font-body text-body-md text-light-on-surface-variant">
                  of {formatINR(MONTHLY_SALES_TARGET)}
                </span>
              </p>
            </div>
            <span className="font-headline text-headline-sm text-light-primary tabular-nums">
              {analytics.monthlyPct.toFixed(1)}%
            </span>
          </div>
          <div className="h-3 rounded-full bg-light-surface-container overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                analytics.monthlyPct >= 100 ? 'bg-light-primary' : 'bg-light-secondary'
              }`}
              style={{ width: `${analytics.monthlyPct}%` }}
            />
          </div>
          <p className="font-body text-[12px] text-light-on-surface-variant">
            Net sales reflect non-cancelled orders minus approved credit returns for the current
            month{regionFilter !== 'All' ? ` (${regionFilter} Zone)` : ''}.
          </p>
        </section>

        {/* 9 KPI Cards */}
        <section
          aria-label="Key performance indicators"
          className="grid grid-cols-2 md:grid-cols-3 gap-gutter-md"
        >
          <KpiCard
            label="Net Sales"
            value={formatINRCompact(analytics.netSales)}
            sub={`Exact: ${formatINR(analytics.netSales)}`}
            icon="currency_rupee"
            tone={analytics.netSales < 0 ? 'error' : 'primary'}
          />
          <KpiCard
            label="Orders"
            value={String(analytics.orderCount)}
            sub="Excl. cancelled"
            icon="receipt_long"
          />
          <KpiCard
            label="Net Profit"
            value={formatINRCompact(analytics.netProfit)}
            sub="Excl. GST, after returns"
            icon="trending_up"
            tone={analytics.netProfit < 0 ? 'error' : 'primary'}
          />
          <KpiCard
            label="Margin %"
            value={`${analytics.marginPct.toFixed(1)}%`}
            sub="Net profit / net subtotal"
            icon="percent"
          />
          <KpiCard
            label="AOV"
            value={formatINRCompact(analytics.aov)}
            sub="Avg order value"
            icon="shopping_bag"
          />
          <KpiCard
            label="Stock Value"
            value={formatINRCompact(analytics.stockValue)}
            sub="Active SKUs at cost"
            icon="warehouse"
          />
          <KpiCard
            label="Critical Items"
            value={String(analytics.criticalItems)}
            sub="Stock < 10 (incl. out)"
            icon="warning"
            tone={analytics.criticalItems > 0 ? 'error' : 'neutral'}
          />
          <KpiCard
            label="Returns Value"
            value={formatINRCompact(analytics.returnsValue)}
            sub={`${analytics.approvedReturnCount} approved return${analytics.approvedReturnCount === 1 ? '' : 's'}`}
            icon="assignment_return"
            tone="secondary"
          />
          <KpiCard
            label="Outstanding Credit"
            value={formatINRCompact(analytics.outstandingCredit)}
            sub="Current client balance"
            icon="account_balance_wallet"
          />
        </section>

        {/* Chart 1: Sales & Profit Trend */}
        <ChartCard
          title="Sales & Profit Trend"
          subtitle="Daily net sales and profit (approved returns subtracted)"
          empty={analytics.trendData.length === 0}
          emptyText="Place an order to visualize the sales and profit trend."
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.trendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#DEE4E0" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#424845' }} />
              <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 12, fill: '#424845' }} width={62} />
              <Tooltip formatter={(value) => formatINR(Number(value ?? 0), true)} />
              <Legend />
              <Area
                type="monotone"
                dataKey="sales"
                name="Net Sales"
                stroke="#0B6E4F"
                fill="#E8F4EB"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="profit"
                name="Net Profit"
                stroke="#F28C28"
                fill="#FFEDE3"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Charts 2 & 3: Category Bar + Stock Donut */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <ChartCard
            title="Category Sales"
            subtitle="Net revenue by category (excl. GST)"
            empty={analytics.categoryData.length === 0}
            emptyText="No category sales recorded for this filter."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.categoryData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DEE4E0" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#424845' }} />
                <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 12, fill: '#424845' }} width={60} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0), true)} />
                <Bar dataKey="sales" name="Net Sales" fill="#0B6E4F" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Stock Health Breakdown"
            subtitle="Active SKUs by central threshold status"
            empty={analytics.stockDonut.length === 0}
            emptyText="No active products in the selected region."
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.stockDonut}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={3}
                >
                  {analytics.stockDonut.map((entry) => (
                    <Cell key={entry.name} fill={STOCK_COLORS[entry.name] || '#0B6E4F'} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => `${Number(value ?? 0)} SKUs`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        {/* Charts 4 & 5: Top 5 Products & Top 5 Clients */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <ChartCard
            title="Top 5 Products"
            subtitle="By net revenue (excl. GST)"
            empty={analytics.topProducts.length === 0}
            emptyText="No product sales recorded for this filter."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.topProducts}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#DEE4E0" />
                <XAxis type="number" tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#424845' }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#171D1B' }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0), true)} />
                <Bar dataKey="revenue" name="Revenue" fill="#0B6E4F" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Top 5 Clients"
            subtitle="By net billed revenue (after returns)"
            empty={analytics.topClients.length === 0}
            emptyText="No client sales recorded for this filter."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.topClients}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#DEE4E0" />
                <XAxis type="number" tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#424845' }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#171D1B' }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0), true)} />
                <Bar dataKey="revenue" name="Net Sales" fill="#F28C28" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </main>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub: string;
  icon: string;
  tone?: 'primary' | 'secondary' | 'error' | 'neutral';
}) {
  const iconClass =
    tone === 'primary'
      ? 'bg-light-primary-container text-light-primary'
      : tone === 'secondary'
        ? 'bg-light-secondary-container text-light-on-secondary-container'
        : tone === 'error'
          ? 'bg-light-error-container text-light-error'
          : 'bg-light-surface-container text-light-on-surface-variant';
  const valClass =
    tone === 'error'
      ? 'text-light-error'
      : tone === 'primary'
        ? 'text-light-primary'
        : 'text-light-on-surface';
  return (
    <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-md text-light-on-surface-variant truncate">
          {label}
        </span>
        <span className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${iconClass}`}>
          <Icon name={icon} className="text-[18px]" />
        </span>
      </div>
      <p className={`font-headline text-headline-lg-mobile tabular-nums truncate ${valClass}`}>
        {value}
      </p>
      <span className="font-body text-[12px] text-light-outline truncate">{sub}</span>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  empty,
  emptyText,
  children,
}: {
  title: string;
  subtitle: string;
  empty: boolean;
  emptyText: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
      <div>
        <h2 className="font-body text-title-md text-light-on-surface">{title}</h2>
        <p className="font-body text-label-md text-light-on-surface-variant">{subtitle}</p>
      </div>
      {empty ? (
        <div className="h-56 rounded-lg bg-light-surface-container-low border border-dashed border-light-outline-variant flex items-center justify-center text-center p-gutter-lg">
          <p className="font-body text-body-md text-light-on-surface-variant">{emptyText}</p>
        </div>
      ) : (
        <div className="h-64 w-full min-w-0">{children}</div>
      )}
    </section>
  );
}
