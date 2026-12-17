import React, { useRef, useState } from 'react';
import { AccessBlockedCard, ContextualHeader, Icon } from '../components/UiPrimitives';
import { PWAInstallButton } from '../components/PwaWidgets';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import {
  ALL_SHEET_TABS,
  DEFAULT_ADMIN_EMAIL,
  HIGH_VALUE_ORDER_THRESHOLD,
  MONTHLY_SALES_TARGET,
  RESTOCK_MAX_QTY,
  RESTOCK_MIN_QTY,
  STOCK_THRESHOLDS,
} from '../lib/config';
import { addCategory, setupDatabase, SheetsApiError } from '../lib/sheetsApi';
import { formatINR, isValidEmail, safeHttpUrl } from '../lib/validation';
import type { SheetUser, UserRole, WorkspaceData } from '../types';

interface SettingsScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onDisconnectSheet: () => void;
  onOpenShare: () => void;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  onBack,
  onRefresh,
  onDisconnectSheet,
  onOpenShare,
  onAuthExpired,
  onToast,
}: SettingsScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const [adminEmail, setAdminEmail] = useState(currentUser.email || DEFAULT_ADMIN_EMAIL);
  const [serviceEmail, setServiceEmail] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);

  const [newCategory, setNewCategory] = useState('');
  const [newAttrNames, setNewAttrNames] = useState('');
  const [catBusy, setCatBusy] = useState(false);

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Sheet & Settings" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  const safeSheetUrl = safeHttpUrl(workspace.spreadsheetUrl, false);

  const handleRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    if (!isValidEmail(adminEmail)) {
      onToast('Enter a valid Admin Gmail address.', 'error');
      return;
    }
    if (serviceEmail.trim() && !isValidEmail(serviceEmail)) {
      onToast('Enter a valid Service Gmail address or leave it blank.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Run Set Up Database?',
      description: `Safely checks "${workspace.spreadsheetTitle}" for any missing tabs, headers, or starter rows.`,
      details: [
        'Creates missing tabs from the 8 required tabs with exact headers.',
        'Appends only missing sample Categories, Products, Clients, and Users.',
        'Never overwrites or duplicates existing rows.',
        'Leaves Orders, Order_Items, Restocks, and Returns untouched.',
      ],
      confirmLabel: 'Set Up Database',
    });
    if (!ok) return;

    lockRef.current = true;
    setSetupBusy(true);
    try {
      const res = await setupDatabase(token, workspace.spreadsheetId, {
        adminEmail,
        adminName: currentUser.name || 'Admin',
        serviceEmail: serviceEmail.trim() || undefined,
      });
      onToast(
        `Setup complete: ${res.tabsCreated.length} tabs added, ${res.categoriesAdded} categories, ${res.productsAdded} products, ${res.clientsAdded} clients, ${res.usersAdded} users.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Database setup failed.', 'error');
    } finally {
      lockRef.current = false;
      setSetupBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current || newCategory.trim().length < 2) return;
    const ok = await confirm({
      title: `Add category "${newCategory.trim()}"?`,
      description: 'Appends a new row to the Categories tab in Google Sheets.',
      confirmLabel: 'Add Category',
    });
    if (!ok) return;

    lockRef.current = true;
    setCatBusy(true);
    try {
      await addCategory(token, workspace.spreadsheetId, newCategory.trim(), newAttrNames.trim());
      onToast(`Added category "${newCategory.trim()}".`, 'success');
      setNewCategory('');
      setNewAttrNames('');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not add category.', 'error');
    } finally {
      lockRef.current = false;
      setCatBusy(false);
    }
  };

  const handleDisconnect = async () => {
    const ok = await confirm({
      title: 'Switch Google Sheet?',
      description: 'Disconnects this browser from the current spreadsheet link. Your sheet data is NOT deleted.',
      confirmLabel: 'Change Sheet',
      tone: 'secondary',
    });
    if (ok) onDisconnectSheet();
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader title="Sheet & Settings" onBack={onBack} />
      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-lg">
        {/* Connected Sheet */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="min-w-0">
              <span className="font-label text-label-sm text-light-primary uppercase">
                Connected Google Sheet
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface mt-0.5 truncate">
                {workspace.spreadsheetTitle}
              </h2>
              <p className="font-mono text-[12px] text-light-outline break-all mt-0.5">
                {workspace.spreadsheetId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              {safeSheetUrl && (
                <a
                  href={safeSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 border border-light-outline-variant px-gutter-md py-1.5 rounded-md font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
                >
                  <Icon name="open_in_new" className="text-[16px]" />
                  <span>Open in Sheets</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center gap-1 border border-light-secondary text-light-on-secondary-container bg-light-secondary-container px-gutter-md py-1.5 rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
              >
                <Icon name="swap_horiz" className="text-[16px]" />
                <span>Change Sheet</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs">
            {ALL_SHEET_TABS.map((tab) => {
              const present = !workspace.missingTabs.includes(tab);
              return (
                <div
                  key={tab}
                  className={`px-gutter-sm py-1.5 rounded-md border flex items-center gap-1.5 font-mono text-[12px] ${
                    present
                      ? 'bg-light-success-container/60 border-light-primary/30 text-light-on-success-container'
                      : 'bg-light-error-container border-light-error text-light-on-error-container'
                  }`}
                >
                  <Icon name={present ? 'check_circle' : 'error'} className="text-[15px] shrink-0" />
                  <span className="truncate">{tab}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Set Up Database */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-body text-title-md text-light-on-surface">Set Up Database</h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Safely create any missing tabs, exact headers, and starter rows. Never overwrites or
              duplicates existing data.
            </p>
          </div>
          <form onSubmit={(e) => void handleRunSetup(e)} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Admin Gmail *</span>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Service Gmail (optional)</span>
                <input
                  type="email"
                  value={serviceEmail}
                  onChange={(e) => setServiceEmail(e.target.value)}
                  placeholder="service@gmail.com"
                  className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                />
              </label>
            </div>
            <div>
              <button
                type="submit"
                disabled={setupBusy || !isOnline}
                className="inline-flex items-center gap-gutter-xs bg-light-primary text-light-on-primary px-gutter-xl py-gutter-sm rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
              >
                <Icon name="build_circle" className="text-[20px]" />
                <span>{setupBusy ? 'Running Setup…' : 'Set Up Database'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Categories */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-body text-title-md text-light-on-surface">
            Categories ({workspace.categories.length})
          </h2>
          {workspace.categories.length > 0 && (
            <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded-md">
              {workspace.categories.map((c) => (
                <div key={c.category} className="px-gutter-md py-gutter-sm">
                  <p className="font-label text-label-md text-light-on-surface">{c.category}</p>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    {c.attribute_names || 'No default attribute names'}
                  </p>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={(e) => void handleAddCategory(e)} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-gutter-sm">
            <input
              type="text"
              required
              minLength={2}
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category name"
              className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
            />
            <input
              type="text"
              value={newAttrNames}
              onChange={(e) => setNewAttrNames(e.target.value)}
              placeholder="Attributes (e.g. Weight; Pack)"
              className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
            />
            <button
              type="submit"
              disabled={catBusy || !isOnline || newCategory.trim().length < 2}
              className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-sm rounded-md font-label text-label-md disabled:opacity-50 whitespace-nowrap"
            >
              {catBusy ? 'Adding…' : 'Add'}
            </button>
          </form>
        </section>

        {/* Central Config Thresholds */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-body text-title-md text-light-on-surface">
            Central Rules &amp; Thresholds
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm font-body text-body-md">
            <RuleRow label="OUT OF STOCK" value={`stock ≤ ${STOCK_THRESHOLDS.outOfStock}`} />
            <RuleRow label="CRITICAL STATUS" value={`stock < ${STOCK_THRESHOLDS.critical}`} />
            <RuleRow label="LOW" value={`stock < ${STOCK_THRESHOLDS.low}`} />
            <RuleRow label="OK" value={`stock ≥ ${STOCK_THRESHOLDS.low}`} />
            <RuleRow label="HIGH VALUE order" value={`≥ ${formatINR(HIGH_VALUE_ORDER_THRESHOLD)}`} />
            <RuleRow label="Monthly sales target" value={formatINR(MONTHLY_SALES_TARGET)} />
            <RuleRow label="Restock quantity" value={`${RESTOCK_MIN_QTY} – ${RESTOCK_MAX_QTY.toLocaleString('en-IN')}`} />
            <RuleRow label="Restock on return" value="Wrong Item or Excess only" />
          </dl>
        </section>

        {/* PWA & Share */}
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-body text-title-md text-light-on-surface">App Install &amp; Sharing</h2>
            <p className="font-body text-label-md text-light-on-surface-variant">
              Private spreadsheet and API responses are never cached offline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={onOpenShare}
              className="inline-flex items-center gap-1 border border-light-outline-variant px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-light-surface-container"
            >
              <Icon name="qr_code_2" className="text-[18px]" />
              <span>Share QR</span>
            </button>
            <PWAInstallButton variant="primary" alwaysShow />
          </div>
        </section>
      </main>
    </div>
  );
}

function RuleRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-light-surface-container-low rounded-md px-gutter-md py-gutter-xs flex items-center justify-between gap-2">
      <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
      <dd className="font-mono text-mono-md text-light-on-surface">{value}</dd>
    </div>
  );
}
