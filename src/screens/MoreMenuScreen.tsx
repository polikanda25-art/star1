import React from 'react';
import { Icon, RoleBadge } from '../components/UiPrimitives';
import { PWAInstallButton } from '../components/PwaWidgets';
import type { AppRoute, SheetUser, UserRole, WorkspaceData } from '../types';

interface MoreMenuScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  isPreviewingService: boolean;
  onToggleServicePreview: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
  onSignOut: () => void;
}

export function MoreMenuScreen({
  workspace,
  currentUser,
  viewRole,
  isPreviewingService,
  onToggleServicePreview,
  onNavigate,
  onOpenShare,
  onSignOut,
}: MoreMenuScreenProps) {
  const isAdmin = viewRole === 'Admin';
  const pendingReturns = workspace.returns.filter((r) => r.status === 'Pending').length;

  const menuRows: Array<{
    icon: string;
    label: string;
    subtitle: string;
    badge?: number;
    onClick: () => void;
  }> = isAdmin
    ? [
        {
          icon: 'analytics',
          label: 'Admin KPI Dashboard',
          subtitle: 'Sales, profit, margin, charts & monthly target',
          onClick: () => onNavigate({ name: 'dashboard' }),
        },
        {
          icon: 'local_shipping',
          label: 'Restock Item',
          subtitle: 'Log incoming stock batches & update inventory',
          onClick: () => onNavigate({ name: 'restock' }),
        },
        {
          icon: 'fact_check',
          label: 'Returns Approval',
          subtitle: 'Approve or reject pending credit return requests',
          badge: pendingReturns,
          onClick: () => onNavigate({ name: 'returns-approval' }),
        },
        {
          icon: 'keyboard_return',
          label: 'New Return Request',
          subtitle: 'Submit a credit return on behalf of a client',
          onClick: () => onNavigate({ name: 'credit-return' }),
        },
        {
          icon: 'storefront',
          label: 'Clients',
          subtitle: `${workspace.clients.length} accounts · credit limits & balances`,
          onClick: () => onNavigate({ name: 'clients' }),
        },
        {
          icon: 'manage_accounts',
          label: 'Users & Access',
          subtitle: `${workspace.users.length} staff rows in Users tab`,
          onClick: () => onNavigate({ name: 'users' }),
        },
        {
          icon: 'settings',
          label: 'Sheet & Settings',
          subtitle: 'Set Up Database, categories, thresholds & sheet link',
          onClick: () => onNavigate({ name: 'settings' }),
        },
      ]
    : [
        {
          icon: 'assignment',
          label: 'My Orders',
          subtitle: 'View and print invoices you placed',
          onClick: () => onNavigate({ name: 'orders', mineOnly: true }),
        },
        {
          icon: 'keyboard_return',
          label: 'Credit Return Request',
          subtitle: 'Submit a pending return for Admin approval',
          onClick: () => onNavigate({ name: 'credit-return' }),
        },
        {
          icon: 'person',
          label: 'My Profile',
          subtitle: 'Account role, zone & connected sheet',
          onClick: () => onNavigate({ name: 'profile' }),
        },
      ];

  return (
    <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-3xl mx-auto w-full flex flex-col gap-gutter-lg">
      {/* User Card */}
      <button
        type="button"
        onClick={() => onNavigate({ name: 'profile' })}
        className="w-full text-left bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg hover:border-light-primary transition-colors flex items-center justify-between gap-gutter-md"
      >
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="w-12 h-12 rounded-full bg-light-primary-container text-light-primary flex items-center justify-center font-headline text-headline-sm shrink-0">
            {(currentUser.name || currentUser.email).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-gutter-xs flex-wrap">
              <p className="font-body text-title-md text-light-on-surface truncate">
                {currentUser.name || currentUser.email}
              </p>
              <RoleBadge role={viewRole} />
            </div>
            <p className="font-body text-label-md text-light-on-surface-variant truncate">
              {currentUser.email}
            </p>
          </div>
        </div>
        <Icon name="chevron_right" className="text-[22px] text-light-outline shrink-0" />
      </button>

      {/* Main Menu List */}
      <section className="bg-light-surface border border-light-outline-variant rounded-xl divide-y divide-light-outline-variant overflow-hidden">
        {menuRows.map((row) => (
          <button
            key={row.label}
            type="button"
            onClick={row.onClick}
            className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-md min-w-0">
              <span className="w-10 h-10 rounded-md bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                <Icon name={row.icon} className="text-[20px]" />
              </span>
              <div className="min-w-0">
                <p className="font-body text-title-md text-light-on-surface truncate">{row.label}</p>
                <p className="font-body text-label-md text-light-on-surface-variant truncate">
                  {row.subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              {typeof row.badge === 'number' && row.badge > 0 && (
                <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full bg-light-error text-light-on-error font-label text-label-sm tabular-nums">
                  {row.badge}
                </span>
              )}
              <Icon name="chevron_right" className="text-[20px] text-light-outline" />
            </div>
          </button>
        ))}
      </section>

      {/* Share & Install App */}
      <section className="bg-light-surface border border-light-outline-variant rounded-xl divide-y divide-light-outline-variant overflow-hidden">
        <button
          type="button"
          onClick={onOpenShare}
          className="w-full px-gutter-lg py-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-md min-w-0">
            <span className="w-10 h-10 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
              <Icon name="qr_code_2" className="text-[20px]" />
            </span>
            <div className="min-w-0">
              <p className="font-body text-title-md text-light-on-surface">Share App QR Code</p>
              <p className="font-body text-label-md text-light-on-surface-variant">
                Generate a QR code or link for staff devices
              </p>
            </div>
          </div>
          <Icon name="chevron_right" className="text-[20px] text-light-outline shrink-0" />
        </button>

        <div className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <span className="w-10 h-10 rounded-md bg-light-surface-container text-light-on-surface flex items-center justify-center shrink-0">
              <Icon name="install_mobile" className="text-[20px]" />
            </span>
            <div className="min-w-0">
              <p className="font-body text-title-md text-light-on-surface">Install Happy Mart PWA</p>
              <p className="font-body text-label-md text-light-on-surface-variant">
                Launch full-screen from your home screen
              </p>
            </div>
          </div>
          <PWAInstallButton variant="primary" alwaysShow />
        </div>

        {currentUser.role === 'Admin' && (
          <div className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="min-w-0">
              <p className="font-body text-title-md text-light-on-surface">
                Preview Field Service View
              </p>
              <p className="font-body text-label-md text-light-on-surface-variant">
                Temporarily hides cost, profit, dashboard, and admin tools
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleServicePreview}
              className={`px-gutter-md py-1.5 rounded-md font-label text-label-md border ${
                isPreviewingService
                  ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                  : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              {isPreviewingService ? 'Exit Preview' : 'Enable Preview'}
            </button>
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={onSignOut}
        className="w-full inline-flex items-center justify-center gap-gutter-xs border border-light-error/60 bg-light-surface text-light-error py-gutter-md rounded-md font-label text-label-lg hover:bg-light-error-container"
      >
        <Icon name="logout" className="text-[20px]" />
        <span>Sign out</span>
      </button>
    </main>
  );
}
