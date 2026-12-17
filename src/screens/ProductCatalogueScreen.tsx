import React, { useMemo, useState } from 'react';
import {
  EmptyStateCard,
  Icon,
  ProductImage,
  StockStatusBadge,
} from '../components/UiPrimitives';
import { ProductFormModal } from '../components/ProductFormModal';
import { useOnlineStatus } from '../hooks/usePWA';
import { aiSmartSearch } from '../lib/aiApi';
import { REGIONS, STOCK_THRESHOLDS } from '../lib/config';
import { computeMarginPct, formatINR } from '../lib/validation';
import {
  getStockStatus,
  isCriticalOrOut,
  type AppRoute,
  type StockFilter,
  type UserRole,
  type WorkspaceData,
} from '../types';

interface ProductCatalogueScreenProps {
  workspace: WorkspaceData;
  token: string;
  viewRole: UserRole;
  initialStockFilter?: StockFilter;
  onNavigate: (route: AppRoute) => void;
  onOpenSkuLookup: () => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ProductCatalogueScreen({
  workspace,
  token,
  viewRole,
  initialStockFilter = 'All',
  onNavigate,
  onOpenSkuLookup,
  onRefresh,
  onAuthExpired,
  onToast,
}: ProductCatalogueScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const isOnline = useOnlineStatus();

  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'All' | 'North' | 'South' | 'West'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [stockFilter, setStockFilter] = useState<StockFilter>(initialStockFilter);
  const [showInactive, setShowInactive] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [addModalOpen, setAddModalOpen] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiResultIds, setAiResultIds] = useState<string[] | null>(null);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiFallbackError, setAiFallbackError] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    workspace.categories.forEach((c) => set.add(c.category));
    workspace.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['All', ...Array.from(set)];
  }, [workspace.categories, workspace.products]);

  const clearAiState = () => {
    setAiResultIds(null);
    setAiExplanation(null);
    setAiFallbackError(null);
  };

  const handleSmartSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      clearAiState();
      return;
    }
    setAiLoading(true);
    setAiFallbackError(null);
    const pool = isAdmin && showInactive
      ? workspace.products
      : workspace.products.filter((p) => p.is_active);
    const res = await aiSmartSearch(token, trimmed, pool);
    setAiLoading(false);
    if (!res.ok) {
      setAiResultIds(null);
      setAiExplanation(null);
      setAiFallbackError(res.error);
      return;
    }
    setAiResultIds(res.data.productIds);
    setAiExplanation(res.data.explanation || 'Ranked by Gemini Smart Search.');
  };

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = workspace.products.filter((p) => {
      if (!p.is_active && !(isAdmin && showInactive)) return false;
      if (regionFilter !== 'All' && p.region !== regionFilter) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (stockFilter === 'OutOfStock' && p.stock_qty > STOCK_THRESHOLDS.outOfStock) return false;
      if (stockFilter === 'Critical' && !isCriticalOrOut(p.stock_qty)) return false;
      if (
        stockFilter === 'Low' &&
        (p.stock_qty < STOCK_THRESHOLDS.critical || p.stock_qty >= STOCK_THRESHOLDS.low)
      ) {
        return false;
      }
      if (stockFilter === 'OK' && p.stock_qty < STOCK_THRESHOLDS.low) return false;
      return true;
    });

    if (aiResultIds !== null) {
      const rank = new Map(aiResultIds.map((id, idx) => [id, idx]));
      list = list
        .filter((p) => rank.has(p.product_id))
        .sort((a, b) => (rank.get(a.product_id) ?? 999) - (rank.get(b.product_id) ?? 999));
    } else if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.product_id.toLowerCase().includes(q) ||
          p.sku_barcode.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.region.toLowerCase().includes(q) ||
          p.attributes.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }

    return list;
  }, [
    workspace.products,
    isAdmin,
    showInactive,
    regionFilter,
    categoryFilter,
    stockFilter,
    aiResultIds,
    query,
  ]);

  const stockFilters: Array<{ id: StockFilter; label: string }> = [
    { id: 'All', label: 'All Stock' },
    { id: 'Critical', label: 'Critical / Out' },
    { id: 'OutOfStock', label: 'Out of Stock' },
    { id: 'Low', label: 'Low' },
    { id: 'OK', label: 'OK' },
  ];

  return (
    <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-6xl mx-auto w-full flex flex-col gap-gutter-md">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-lg-mobile text-light-on-surface lg:hidden">
            Product Catalogue
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            Showing {filteredProducts.length} of{' '}
            {isAdmin && showInactive
              ? workspace.products.length
              : workspace.products.filter((p) => p.is_active).length}{' '}
            products
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={onOpenSkuLookup}
            className="inline-flex items-center gap-gutter-xs border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
          >
            <Icon name="qr_code_scanner" className="text-[18px]" />
            <span>SKU Lookup</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
            >
              <Icon name="add" className="text-[18px]" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {/* Search + Smart Search Bar */}
      <form onSubmit={(e) => void handleSmartSearch(e)} className="flex flex-col sm:flex-row gap-gutter-sm">
        <div className="relative flex-1 min-w-0">
          <Icon
            name="search"
            className="text-[20px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (aiResultIds !== null || aiFallbackError) clearAiState();
            }}
            placeholder='Search name, SKU, or ask e.g. "low stock cooking oil under 2500"'
            className="w-full bg-light-surface border border-light-outline-variant rounded-md pl-10 pr-9 py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                clearAiState();
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-light-outline hover:text-light-on-surface"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={!query.trim() || aiLoading || !isOnline}
          className="inline-flex items-center justify-center gap-gutter-xs bg-light-secondary text-light-on-secondary px-gutter-lg py-gutter-sm rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
        >
          <Icon name="auto_awesome" className="text-[18px]" />
          <span>{aiLoading ? 'Searching…' : 'Smart Search'}</span>
        </button>
      </form>

      {aiResultIds !== null && (
        <div className="bg-light-primary-container border border-light-primary/30 rounded-md px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-[11px] whitespace-nowrap">
              AI Smart Search
            </span>
            <span className="font-body text-body-md text-light-on-primary-container truncate">
              {aiExplanation}
            </span>
          </div>
          <button
            type="button"
            onClick={clearAiState}
            className="font-label text-label-md text-light-on-primary-container underline whitespace-nowrap"
          >
            Switch to keyword filter
          </button>
        </div>
      )}

      {aiFallbackError && (
        <div
          role="status"
          className="bg-light-warning-container border border-light-secondary rounded-md px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <div className="flex flex-wrap items-center gap-gutter-sm min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-[11px] whitespace-nowrap">
              Keyword search (AI unavailable)
            </span>
            <span className="font-body text-label-md text-light-on-warning-container">
              {aiFallbackError} Showing standard keyword matches below.
            </span>
          </div>
        </div>
      )}

      {/* Filter Controls */}
      <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value as 'All' | 'North' | 'South' | 'West')}
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-md py-1.5 font-label text-label-md text-light-on-surface outline-none focus:border-light-primary"
          >
            <option value="All">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r} Zone
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-md py-1.5 font-label text-label-md text-light-on-surface outline-none focus:border-light-primary"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'All' ? 'All Categories' : cat}
              </option>
            ))}
          </select>

          {isAdmin && (
            <label className="inline-flex items-center gap-1.5 px-gutter-sm py-1 font-label text-label-md text-light-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="w-4 h-4 accent-[#0B6E4F]"
              />
              <span>Show inactive</span>
            </label>
          )}

          <div className="ml-auto flex items-center border border-light-outline-variant rounded-md overflow-hidden">
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={`p-1.5 ${
                viewMode === 'grid'
                  ? 'bg-light-primary-container text-light-primary'
                  : 'bg-light-surface text-light-on-surface-variant'
              }`}
            >
              <Icon name="grid_view" className="text-[18px]" />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`p-1.5 ${
                viewMode === 'list'
                  ? 'bg-light-primary-container text-light-primary'
                  : 'bg-light-surface text-light-on-surface-variant'
              }`}
            >
              <Icon name="view_list" className="text-[18px]" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-gutter-xs overflow-x-auto no-scrollbar">
          {stockFilters.map((sf) => {
            const active = stockFilter === sf.id;
            return (
              <button
                key={sf.id}
                type="button"
                onClick={() => setStockFilter(sf.id)}
                className={`px-gutter-md py-1 rounded-md font-label text-label-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low'
                }`}
              >
                {sf.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Grid / List */}
      {filteredProducts.length === 0 ? (
        <EmptyStateCard
          icon="search_off"
          title="No matching products"
          description="Try clearing your search query or adjusting the region, category, and stock filters."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRegionFilter('All');
                setCategoryFilter('All');
                setStockFilter('All');
                clearAiState();
              }}
              className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md"
            >
              Reset Filters
            </button>
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {filteredProducts.map((p) => {
            const status = getStockStatus(p.stock_qty);
            const margin =
              isAdmin && typeof p.cost_price === 'number'
                ? computeMarginPct(p.b2b_price, p.cost_price)
                : null;
            return (
              <button
                key={p.product_id}
                type="button"
                onClick={() => onNavigate({ name: 'product-detail', productId: p.product_id })}
                className={`text-left bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md hover:border-light-primary transition-colors flex flex-col gap-gutter-sm ${
                  !p.is_active ? 'opacity-65' : ''
                }`}
              >
                <div className="relative">
                  <ProductImage
                    src={p.image_url}
                    alt={p.name}
                    sku={p.sku_barcode}
                    className="w-full h-40 object-cover rounded-md"
                  />
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    <StockStatusBadge status={status} compact />
                    {!p.is_active && (
                      <span className="px-2 py-0.5 rounded-full bg-light-on-surface text-light-surface font-label text-[11px]">
                        Inactive
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] text-light-outline truncate">
                      {p.product_id} · {p.sku_barcode}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">
                      {p.region}
                    </span>
                  </div>
                  <h2 className="font-body text-title-md text-light-on-surface line-clamp-1">
                    {p.name}
                  </h2>
                  <p className="font-body text-label-md text-light-on-surface-variant truncate">
                    {p.category}
                  </p>
                </div>
                <div className="mt-auto pt-gutter-sm border-t border-light-outline-variant flex items-end justify-between gap-2">
                  <div>
                    <p className="font-headline text-headline-sm text-light-primary tabular-nums leading-tight">
                      {formatINR(p.b2b_price)}
                    </p>
                    <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                      +{p.gst_percent}% GST · MOQ {p.min_order_qty}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-label text-label-md text-light-on-surface tabular-nums">
                      {p.stock_qty} in stock
                    </p>
                    {isAdmin && typeof p.cost_price === 'number' && margin !== null && (
                      <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                        Cost {formatINR(p.cost_price)} ({margin.toFixed(0)}%)
                      </p>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="bg-light-surface border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
          {filteredProducts.map((p) => {
            const status = getStockStatus(p.stock_qty);
            const margin =
              isAdmin && typeof p.cost_price === 'number'
                ? computeMarginPct(p.b2b_price, p.cost_price)
                : null;
            return (
              <button
                key={p.product_id}
                type="button"
                onClick={() => onNavigate({ name: 'product-detail', productId: p.product_id })}
                className={`w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md ${
                  !p.is_active ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-center gap-gutter-md min-w-0">
                  <ProductImage
                    src={p.image_url}
                    alt={p.name}
                    sku={p.sku_barcode}
                    className="w-14 h-14 object-cover rounded-md shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-body text-title-md text-light-on-surface truncate">{p.name}</p>
                    <p className="font-body text-label-md text-light-on-surface-variant truncate">
                      <span className="font-mono">{p.sku_barcode}</span> · {p.category} · {p.region} · MOQ {p.min_order_qty}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-gutter-lg shrink-0">
                  <div className="hidden sm:flex flex-col items-end">
                    <span className="font-label text-label-md text-light-on-surface tabular-nums">
                      {p.stock_qty} units
                    </span>
                    <StockStatusBadge status={status} compact />
                  </div>
                  <div className="text-right">
                    <p className="font-headline text-title-lg text-light-primary tabular-nums">
                      {formatINR(p.b2b_price)}
                    </p>
                    {isAdmin && typeof p.cost_price === 'number' && margin !== null ? (
                      <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                        Cost {formatINR(p.cost_price)} · {margin.toFixed(0)}%
                      </p>
                    ) : (
                      <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                        +{p.gst_percent}% GST
                      </p>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {isAdmin && (
        <ProductFormModal
          open={addModalOpen}
          product={null}
          categories={workspace.categories}
          token={token}
          spreadsheetId={workspace.spreadsheetId}
          onClose={() => setAddModalOpen(false)}
          onSaved={async (pid) => {
            onToast(`Added product ${pid} to Google Sheets.`, 'success');
            await onRefresh();
          }}
          onAuthExpired={onAuthExpired}
          onToast={onToast}
        />
      )}
    </main>
  );
}
