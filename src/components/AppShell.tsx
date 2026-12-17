import React, { useState } from 'react';
import { HappyMartLogo, Icon, RoleBadge } from './UiPrimitives';
import { OfflineBanner, PWAInstallButton } from './PwaWidgets';
import { useOnlineStatus } from '../hooks/usePWA';
import {
  getStockStatus,
  isCriticalOrOut,
  type AppRoute,
  type Client,
  type Product,
  type ReturnRequest,
  type SheetUser,
  type UserRole,
} from '../types';
import { formatINR } from '../lib/validation';

interface AppShellProps {
  currentUser: SheetUser;
  viewRole: UserRole;
  isPreviewingService: boolean;
  onExitServicePreview: () => void;
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onOpenShare: () => void;
  onOpenSkuLookup: () => void;
  onSignOut: () => void;
  products: Product[];
  clients: Client[];
  returns: ReturnRequest[];
  showPrimaryMobileChrome: boolean;
  hasBottomActionBar?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  currentUser,
  viewRole,
  isPreviewingService,
  onExitServicePreview,
  route,
  onNavigate,
  onRefresh,
  refreshing,
  onOpenShare,
  onOpenSkuLookup,
  onSignOut,
  products,
  clients,
  returns,
  showPrimaryMobileChrome,
  hasBottomActionBar = false,
  children,
}: AppShellProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const isOnline = useOnlineStatus();

  const criticalProducts = products.filter((p) => p.is_active && isCriticalOrOut(p.stock_qty));
  const pendingReturns = returns.filter((r) => r.status === 'Pending');
  const alertCount =
    criticalProducts.length + (viewRole === 'Admin' ? pendingReturns.length : 0);

  const clientNameMap = new Map(clients.map((c) => [c.client_id, c.business_name]));

  const activePrimary: 'home' | 'products' | 'orders' | 'more' =
    route.name === 'home'
      ? 'home'
      : route.name === 'products' || route.name === 'product-detail'
        ? 'products'
        : route.name === 'orders' || route.name === 'new-order' || route.name === 'order-invoice'
          ? 'orders'
          : 'more';

  const navItems: { id: 'home' | 'products' | 'orders' | 'more'; label: string; icon: string }[] = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'products', label: 'Products', icon: 'inventory_2' },
    { id: 'orders', label: 'Orders', icon: 'receipt_long' },
    { id: 'more', label: 'More', icon: 'menu' },
  ];

  const handlePrimaryClick = (id: 'home' | 'products' | 'orders' | 'more') => {
    if (id === 'home') onNavigate({ name: 'home', tab: 'overview' });
    else if (id === 'products') onNavigate({ name: 'products' });
    else if (id === 'orders') onNavigate({ name: 'orders' });
    else onNavigate({ name: 'more' });
  };

  const sidebarSecondary: Array<{
    label: string;
    icon: string;
    active: boolean;
    badge?: number;
    onClick: () => void;
  }> =
    viewRole === 'Admin'
      ? [
          {
            label: 'KPI Dashboard',
            icon: 'analytics',
            active: route.name === 'dashboard',
            onClick: () => onNavigate({ name: 'dashboard' }),
          },
          {
            label: 'Restock Item',
            icon: 'local_shipping',
            active: route.name === 'restock',
            onClick: () => onNavigate({ name: 'restock' }),
          },
          {
            label: 'Returns Approval',
            icon: 'fact_check',
            active: route.name === 'returns-approval',
            badge: pendingReturns.length,
            onClick: () => onNavigate({ name: 'returns-approval' }),
          },
          {
            label: 'Clients',
            icon: 'storefront',
            active: route.name === 'clients',
            onClick: () => onNavigate({ name: 'clients' }),
          },
          {
            label: 'Users',
            icon: 'manage_accounts',
            active: route.name === 'users',
            onClick: () => onNavigate({ name: 'users' }),
          },
          {
            label: 'Sheet & Settings',
            icon: 'settings',
            active: route.name === 'settings',
            onClick: () => onNavigate({ name: 'settings' }),
          },
        ]
      : [
          {
            label: 'My Orders',
            icon: 'assignment',
            active: route.name === 'orders' && Boolean(route.mineOnly),
            onClick: () => onNavigate({ name: 'orders', mineOnly: true }),
          },
          {
            label: 'New Return Request',
            icon: 'keyboard_return',
            active: route.name === 'credit-return',
            onClick: () => onNavigate({ name: 'credit-return' }),
          },
          {
            label: 'Profile',
            icon: 'person',
            active: route.name === 'profile',
            onClick: () => onNavigate({ name: 'profile' }),
          },
        ];

  return (
    <div className="min-h-screen flex bg-light-surface-container-low text-light-on-surface">
      {/* Desktop Persistent Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-light-surface border-r border-light-outline-variant z-30">
        <div className="px-gutter-lg h-16 flex items-center gap-gutter-sm border-b border-light-outline-variant">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home', tab: 'overview' })}
            className="flex items-center gap-gutter-sm text-left min-w-0"
          >
            <HappyMartLogo size="sm" />
            <span className="font-headline text-[19px] text-light-on-surface leading-tight whitespace-nowrap">
              Happy Mart
            </span>
          </button>
        </div>

        <div className="p-gutter-md flex flex-col gap-gutter-xs">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'new-order' })}
            className="w-full inline-flex items-center justify-center gap-gutter-sm bg-light-primary text-light-on-primary px-gutter-lg py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Icon name="add_circle" className="text-[20px]" />
            <span>New Order</span>
          </button>
        </div>

        <nav
          aria-label="Workspace navigation"
          className="flex-1 overflow-y-auto px-gutter-md pb-gutter-md flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-col gap-gutter-xs">
            <span className="px-gutter-sm font-label text-label-sm text-light-outline">Primary</span>
            {navItems.map((item) => {
              const active = activePrimary === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePrimaryClick(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md font-label text-label-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                  }`}
                >
                  <Icon name={item.icon} filled={active} className="text-[20px] shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="px-gutter-sm font-label text-label-sm text-light-outline">
              {viewRole === 'Admin' ? 'Admin Controls' : 'Field Service'}
            </span>
            {sidebarSecondary.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md font-label text-label-md transition-colors whitespace-nowrap ${
                  item.active
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                }`}
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <Icon name={item.icon} filled={item.active} className="text-[20px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-light-error text-light-on-error font-label text-label-sm tabular-nums shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </nav>

        <div className="p-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
          <PWAInstallButton variant="outline" className="w-full" />
          <button
            type="button"
            onClick={() => onNavigate({ name: 'profile' })}
            className="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded-md hover:bg-light-surface-container text-left transition-colors"
          >
            <div className="min-w-0 flex flex-col">
              <span className="font-label text-label-lg text-light-on-surface truncate">
                {currentUser.name || currentUser.email}
              </span>
              <span className="font-body text-label-md text-light-on-surface-variant truncate">
                {currentUser.region === 'All' ? 'All Regions' : `${currentUser.region} Zone`}
              </span>
            </div>
            <RoleBadge role={viewRole} />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface font-label text-label-md transition-colors whitespace-nowrap"
          >
            <Icon name="logout" className="text-[18px]" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 lg:pl-64 ${
          showPrimaryMobileChrome ? 'pb-20 lg:pb-8' : hasBottomActionBar ? 'pb-28 lg:pb-10' : 'pb-10'
        }`}
      >
        <OfflineBanner />

        {isPreviewingService && (
          <div className="no-print bg-light-secondary-container border-b border-light-secondary px-gutter-lg py-gutter-xs flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-secondary-container truncate">
              Previewing Field Service role view (costs &amp; admin tools hidden)
            </span>
            <button
              type="button"
              onClick={onExitServicePreview}
              className="font-label text-label-md text-light-on-secondary-container underline whitespace-nowrap shrink-0"
            >
              Return to Admin
            </button>
          </div>
        )}

        {/* Primary Mobile Top Bar & Desktop Utility Bar */}
        {showPrimaryMobileChrome && (
          <header className="no-print sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-gutter-lg lg:px-gutter-xl h-14 lg:h-16 flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0 lg:hidden">
              <HappyMartLogo size="sm" />
              <div className="flex flex-col min-w-0">
                <span className="font-headline text-title-md text-light-on-surface leading-tight truncate">
                  Happy Mart
                </span>
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <span className="font-body text-label-md text-light-on-surface-variant truncate">
                    {currentUser.name || currentUser.email}
                  </span>
                  <RoleBadge role={viewRole} />
                </div>
              </div>
            </div>

            <div className="hidden lg:flex items-center gap-gutter-md min-w-0">
              <h2 className="font-body text-title-lg text-light-on-surface whitespace-nowrap">
                {route.name === 'home'
                  ? 'Corporate Tracking Hub'
                  : route.name === 'products'
                    ? 'Product Catalogue'
                    : route.name === 'orders'
                      ? 'Wholesale Orders'
                      : viewRole === 'Admin'
                        ? 'Admin Workspace'
                        : 'Field Service Menu'}
              </h2>
            </div>

            <div className="relative shrink-0 flex items-center gap-gutter-xs sm:gap-gutter-sm">
              <div className="hidden sm:block">
                <PWAInstallButton variant="compact" />
              </div>

              <button
                type="button"
                onClick={onOpenSkuLookup}
                aria-label="SKU and barcode lookup"
                title="SKU / Barcode Lookup"
                className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors"
              >
                <Icon name="qr_code_scanner" className="text-[20px]" />
              </button>

              <button
                type="button"
                onClick={onOpenShare}
                aria-label="Share app QR code"
                title="Share App QR"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors"
              >
                <Icon name="qr_code_2" className="text-[20px]" />
              </button>

              <button
                type="button"
                disabled={refreshing || !isOnline}
                onClick={onRefresh}
                aria-label="Refresh data from Google Sheets"
                title="Refresh from Google Sheets"
                className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors disabled:opacity-50"
              >
                <Icon
                  name="refresh"
                  className={`text-[20px] ${refreshing ? 'animate-spin' : ''}`}
                />
              </button>

              <button
                type="button"
                aria-label={`Notifications${alertCount > 0 ? `, ${alertCount} alerts` : ''}`}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors"
              >
                <Icon name="notifications" className="text-[20px]" />
                {alertCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-light-secondary border-2 border-light-surface"
                    aria-hidden="true"
                  />
                )}
              </button>

              {notifOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close notifications"
                    onClick={() => setNotifOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <div className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-32px)] bg-light-surface border border-light-outline-variant rounded-lg shadow-lg overflow-hidden">
                    <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                      <span className="font-body text-title-md text-light-on-surface">Alerts</span>
                      <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                        {alertCount} active
                      </span>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-light-outline-variant">
                      {criticalProducts.map((p) => (
                        <button
                          key={p.product_id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (viewRole === 'Admin') {
                              onNavigate({ name: 'restock', productId: p.product_id });
                            } else {
                              onNavigate({ name: 'product-detail', productId: p.product_id });
                            }
                          }}
                          className="w-full p-gutter-md text-left hover:bg-light-surface-container-low flex items-start gap-gutter-sm"
                        >
                          <span className="w-8 h-8 rounded-full bg-light-error-container text-light-error flex items-center justify-center shrink-0">
                            <Icon name="warning" className="text-[18px]" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-label text-label-md text-light-on-surface truncate">
                              {p.name}
                            </p>
                            <p className="font-body text-label-md text-light-on-surface-variant tabular-nums">
                              {getStockStatus(p.stock_qty)} · {p.stock_qty} in stock
                            </p>
                          </div>
                        </button>
                      ))}
                      {viewRole === 'Admin' &&
                        pendingReturns.map((r) => (
                          <button
                            key={r.return_id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNavigate({ name: 'returns-approval' });
                            }}
                            className="w-full p-gutter-md text-left hover:bg-light-surface-container-low flex items-start gap-gutter-sm"
                          >
                            <span className="w-8 h-8 rounded-full bg-light-warning-container text-light-on-warning-container flex items-center justify-center shrink-0">
                              <Icon name="assignment_return" className="text-[18px]" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-label text-label-md text-light-on-surface truncate">
                                {r.return_id} · {clientNameMap.get(r.client_id) || r.client_id}
                              </p>
                              <p className="font-body text-label-md text-light-on-surface-variant tabular-nums">
                                {formatINR(r.credit_amount)} awaiting approval
                              </p>
                            </div>
                          </button>
                        ))}
                      {alertCount === 0 && (
                        <div className="p-gutter-xl text-center">
                          <p className="font-body text-body-md text-light-on-surface-variant">
                            All stock levels and return approvals are up to date.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </header>
        )}

        <div className="flex-1 flex flex-col">{children}</div>

        {/* Mobile Fixed Bottom Navigation Bar */}
        {showPrimaryMobileChrome && (
          <nav
            aria-label="Primary navigation"
            className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-light-surface border-t border-light-outline-variant px-gutter-sm h-14 flex items-center"
          >
            <ul className="grid grid-cols-4 items-center w-full">
              {navItems.map((item) => {
                const active = activePrimary === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handlePrimaryClick(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex flex-col items-center justify-center py-1 gap-0.5 transition-colors ${
                        active
                          ? 'text-light-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <Icon name={item.icon} filled={active} className="text-[22px]" />
                      <span className="font-label text-label-sm leading-none">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
