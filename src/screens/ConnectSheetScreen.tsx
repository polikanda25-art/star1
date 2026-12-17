import React, { useRef, useState } from 'react';
import { HappyMartLogo, Icon } from '../components/UiPrimitives';
import { OfflineBanner } from '../components/PwaWidgets';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { ALL_SHEET_TABS, DEFAULT_ADMIN_EMAIL } from '../lib/config';
import {
  createSpreadsheet,
  setupDatabase,
  type SetupDatabaseResult,
} from '../lib/sheetsApi';
import { extractSpreadsheetId, isValidEmail } from '../lib/validation';
import type { UserRole, WorkspaceData } from '../types';

interface ConnectSheetScreenProps {
  mode: 'connect' | 'setup' | 'denied' | 'error';
  loginPortal: UserRole;
  signedInEmail: string;
  signedInName: string;
  token: string;
  spreadsheetId: string | null;
  workspace: WorkspaceData | null;
  deniedReason?: 'missing' | 'inactive' | 'not-admin' | 'is-admin';
  errorMessage?: string | null;
  onSelectSheet: (spreadsheetId: string) => Promise<void>;
  onDisconnectSheet: () => void;
  onRetry: () => Promise<void>;
  onSwitchPortal: (portal: UserRole) => void;
  onContinueAsUser?: () => void;
  onSignOut: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ConnectSheetScreen({
  mode,
  loginPortal,
  signedInEmail,
  signedInName,
  token,
  spreadsheetId,
  workspace,
  deniedReason,
  errorMessage,
  onSelectSheet,
  onDisconnectSheet,
  onRetry,
  onSwitchPortal,
  onContinueAsUser,
  onSignOut,
  onToast,
}: ConnectSheetScreenProps) {
  const isAdminPortal = loginPortal === 'Admin';
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const [sheetInput, setSheetInput] = useState(spreadsheetId ?? '');
  const [adminEmail, setAdminEmail] = useState(signedInEmail || DEFAULT_ADMIN_EMAIL);
  const [serviceEmail, setServiceEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const lockRef = useRef(false);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    setLocalError(null);
    const parsed = extractSpreadsheetId(sheetInput);
    if (!parsed) {
      setLocalError('Paste a valid Google Sheets URL (https://docs.google.com/spreadsheets/d/...) or ID.');
      return;
    }
    lockRef.current = true;
    setBusy(true);
    try {
      await onSelectSheet(parsed);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  const handleCreateNew = async () => {
    if (lockRef.current) return;
    const ok = await confirm({
      title: 'Create a new Google Sheet?',
      description: 'Happy Mart will create a new spreadsheet in your Google Sheets account named "Happy Mart B2B Database" with all 8 required tabs and headers.',
      details: ALL_SHEET_TABS.map((t) => `${t} tab`),
      confirmLabel: 'Create Sheet',
    });
    if (!ok) return;
    lockRef.current = true;
    setBusy(true);
    setLocalError(null);
    try {
      const created = await createSpreadsheet(token, 'Happy Mart B2B Database');
      onToast('Created "Happy Mart B2B Database" in Google Sheets.', 'success');
      await onSelectSheet(created.spreadsheetId);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not create Google Sheet.');
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  const handleSetupDb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current || !spreadsheetId) return;
    setLocalError(null);
    if (!isValidEmail(adminEmail)) {
      setLocalError('Enter a valid Admin Gmail address.');
      return;
    }
    if (serviceEmail.trim() && !isValidEmail(serviceEmail)) {
      setLocalError('Enter a valid Service Gmail address or leave it blank.');
      return;
    }

    const details = [
      'Creates any missing tabs (Users, Categories, Products, Clients, Orders, Order_Items, Restocks, Returns) with exact headers.',
      'Adds missing sample data only: 4 categories, 15 products (P001–P015), and 6 clients (C001–C006).',
      'Keeps Orders, Order_Items, Restocks, and Returns empty (headers only).',
      `Adds Admin: ${adminEmail.trim().toLowerCase()}${serviceEmail.trim() ? ` and Service: ${serviceEmail.trim().toLowerCase()}` : ''}.`,
      'Existing rows are never overwritten or duplicated.',
    ];
    const ok = await confirm({
      title: 'Set up Happy Mart database?',
      description: `This will initialize "${workspace?.spreadsheetTitle || spreadsheetId}" without overwriting existing data.`,
      details,
      confirmLabel: 'Set Up Database',
    });
    if (!ok) return;

    lockRef.current = true;
    setBusy(true);
    try {
      const result: SetupDatabaseResult = await setupDatabase(token, spreadsheetId, {
        adminEmail,
        adminName: signedInName || 'Admin',
        serviceEmail: serviceEmail.trim() || undefined,
      });
      onToast(
        `Database ready: ${result.tabsCreated.length} tabs added, ${result.productsAdded} products, ${result.clientsAdded} clients, ${result.usersAdded} users.`,
        'success'
      );
      await onRetry();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Database setup failed.');
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container-low">
      <OfflineBanner />
      <header className="bg-light-surface border-b border-light-outline-variant px-gutter-lg h-14 flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <HappyMartLogo size="sm" />
          <span className="font-headline text-title-md text-light-on-surface whitespace-nowrap">
            Happy Mart
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-light-outline-variant">
            ·
          </span>
          <span
            className={`hidden sm:inline font-label text-label-md whitespace-nowrap ${
              isAdminPortal ? 'text-light-primary' : 'text-light-warning'
            }`}
          >
            {isAdminPortal ? 'Admin Login' : 'User Login'}
          </span>
        </div>
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="hidden sm:inline font-body text-label-md text-light-on-surface-variant truncate max-w-[220px]">
            {signedInEmail}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded-md border border-light-outline-variant text-light-on-surface font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
          >
            <Icon name="logout" className="text-[16px]" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-gutter-lg">
        <div className="w-full max-w-lg bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          {mode === 'connect' && (
            <>
              <div className="flex flex-col gap-gutter-xs">
                <span
                  className={`font-label text-label-md ${
                    isAdminPortal ? 'text-light-primary' : 'text-light-warning'
                  }`}
                >
                  {isAdminPortal ? 'Admin Setup · Step 1' : 'User Workspace'}
                </span>
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  {isAdminPortal ? 'Connect your Google Sheet' : 'Join your company workspace'}
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {isAdminPortal
                    ? 'Paste the URL of an existing Google Sheet you can edit, or create a brand-new Happy Mart spreadsheet automatically.'
                    : 'Paste the Google Sheet URL or ID shared by your Happy Mart Admin (or scan the User Login QR code from your Admin to skip this step).'}
                </p>
              </div>

              {(localError || errorMessage) && (
                <div
                  role="alert"
                  className="bg-light-error-container border border-light-error rounded-md p-gutter-md text-light-on-error-container font-body text-body-md"
                >
                  {localError || errorMessage}
                </div>
              )}

              <form onSubmit={(e) => void handleConnect(e)} className="flex flex-col gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    Google Sheet URL or ID
                  </span>
                  <input
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-md font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || !isOnline}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
                >
                  <Icon name="table_view" className="text-[20px]" />
                  <span>
                    {busy
                      ? 'Connecting…'
                      : isAdminPortal
                        ? 'Connect Existing Sheet'
                        : 'Open Company Sheet'}
                  </span>
                </button>
              </form>

              {isAdminPortal ? (
                <>
                  <div className="flex items-center gap-gutter-md">
                    <div className="flex-1 h-px bg-light-outline-variant" />
                    <span className="font-label text-label-sm text-light-outline">or</span>
                    <div className="flex-1 h-px bg-light-outline-variant" />
                  </div>

                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() => void handleCreateNew()}
                    className="w-full inline-flex items-center justify-center gap-gutter-sm bg-light-surface text-light-primary border border-light-primary py-gutter-md rounded-md font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
                  >
                    <Icon name="add_circle" className="text-[20px]" />
                    <span>Create New Happy Mart Sheet</span>
                  </button>
                </>
              ) : (
                <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-xs text-center">
                  <p className="font-body text-label-md text-light-on-surface-variant">
                    Need access? Ask your Admin to share the Google Sheet with Editor access and add{' '}
                    <strong className="text-light-on-surface break-all">{signedInEmail}</strong> to
                    the Users tab.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('Admin')}
                    className="font-label text-label-md text-light-primary hover:underline self-center"
                  >
                    Setting up a new sheet as Admin? Switch to Admin Login
                  </button>
                </div>
              )}
            </>
          )}

          {mode === 'setup' && !isAdminPortal && (
            <>
              <div className="w-12 h-12 rounded-full bg-light-warning-container text-light-on-warning-container flex items-center justify-center">
                <Icon name="hourglass_top" className="text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Workspace not set up yet
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  <strong className="text-light-on-surface">
                    {workspace?.spreadsheetTitle || 'This Google Sheet'}
                  </strong>{' '}
                  does not have a Happy Mart <strong>Users</strong> tab yet. Ask your Admin to sign
                  in through <strong>Admin Login</strong> and run <strong>Set Up Database</strong>.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <button
                  type="button"
                  disabled={busy || !isOnline}
                  onClick={() => void onRetry()}
                  className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
                >
                  Check Again
                </button>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  className="flex-1 border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
                >
                  Change Sheet
                </button>
              </div>
              <button
                type="button"
                onClick={() => onSwitchPortal('Admin')}
                className="text-center font-label text-label-md text-light-primary hover:underline"
              >
                Are you the Admin? Switch to Admin Login
              </button>
            </>
          )}

          {mode === 'setup' && isAdminPortal && (
            <>
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-primary">
                  Admin Setup · Step 2
                </span>
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Set Up Database
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Connected to{' '}
                  <strong className="text-light-on-surface">
                    {workspace?.spreadsheetTitle || 'your spreadsheet'}
                  </strong>
                  . Initialize the 8 required tabs, sample catalogue, clients, and staff emails
                  below. Existing rows are never overwritten or duplicated.
                </p>
              </div>

              {(localError || errorMessage) && (
                <div
                  role="alert"
                  className="bg-light-error-container border border-light-error rounded-md p-gutter-md text-light-on-error-container font-body text-body-md"
                >
                  {localError || errorMessage}
                </div>
              )}

              <form onSubmit={(e) => void handleSetupDb(e)} className="flex flex-col gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    Admin Gmail (required)
                  </span>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@gmail.com"
                    className="w-full bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-md font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    Service Staff Gmail (optional)
                  </span>
                  <input
                    type="email"
                    value={serviceEmail}
                    onChange={(e) => setServiceEmail(e.target.value)}
                    placeholder="service@gmail.com (can add later in Users)"
                    className="w-full bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-md font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>

                <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md text-label-md font-body text-light-on-surface-variant">
                  Creates missing tabs: Users, Categories (4), Products (15), Clients (6), and empty
                  Orders, Order_Items, Restocks, Returns.
                </div>

                <button
                  type="submit"
                  disabled={busy || !isOnline}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90 disabled:opacity-50"
                >
                  <Icon name="build_circle" className="text-[20px]" />
                  <span>{busy ? 'Setting Up Database…' : 'Set Up Database'}</span>
                </button>
              </form>

              <button
                type="button"
                onClick={onDisconnectSheet}
                className="text-center font-label text-label-md text-light-on-surface-variant hover:text-light-primary underline"
              >
                Use a different Google Sheet
              </button>
            </>
          )}

          {mode === 'denied' && deniedReason === 'not-admin' && (
            <>
              <div className="w-12 h-12 rounded-full bg-light-warning-container text-light-on-warning-container flex items-center justify-center">
                <Icon name="lock" className="text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Admin access required
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  You signed in as{' '}
                  <strong className="text-light-on-surface break-all">{signedInEmail}</strong>,
                  which is registered as a <strong>User (Service)</strong> account—not an Admin.
                  Continue to the User Portal below, or sign out to use an Admin Google account.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => onSwitchPortal('Service')}
                  className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
                >
                  Open User Portal
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex-1 border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
                >
                  Switch Account
                </button>
              </div>
            </>
          )}

          {mode === 'denied' && deniedReason === 'is-admin' && (
            <>
              <div className="w-12 h-12 rounded-full bg-light-primary-container text-light-primary flex items-center justify-center">
                <Icon name="admin_panel_settings" className="text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Admin account signed in
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  <strong className="text-light-on-surface break-all">{signedInEmail}</strong> has{' '}
                  <strong>Admin</strong> permissions in{' '}
                  <strong>{workspace?.spreadsheetTitle || 'this workspace'}</strong>. Choose whether
                  to open the full Admin workspace or continue in the restricted User view.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => onSwitchPortal('Admin')}
                  className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
                >
                  Open Admin Workspace
                </button>
                {onContinueAsUser && (
                  <button
                    type="button"
                    onClick={onContinueAsUser}
                    className="flex-1 border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
                  >
                    Continue as User
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="text-center font-label text-label-md text-light-on-surface-variant hover:text-light-primary underline"
              >
                Sign out and choose a different Google account
              </button>
            </>
          )}

          {mode === 'denied' && deniedReason !== 'not-admin' && deniedReason !== 'is-admin' && (
            <>
              <div className="w-12 h-12 rounded-full bg-light-error-container text-light-error flex items-center justify-center">
                <Icon name="block" className="text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Access Denied
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {deniedReason === 'inactive' ? (
                    <>
                      Your account (
                      <strong className="text-light-on-surface break-all">{signedInEmail}</strong>) is
                      marked <strong className="text-light-error">inactive</strong> in the{' '}
                      <strong>Users</strong> tab of{' '}
                      <strong>{workspace?.spreadsheetTitle || 'this sheet'}</strong>.
                    </>
                  ) : (
                    <>
                      Your account (
                      <strong className="text-light-on-surface break-all">{signedInEmail}</strong>) is
                      not listed in the <strong>Users</strong> tab of{' '}
                      <strong>{workspace?.spreadsheetTitle || 'this sheet'}</strong>.
                    </>
                  )}{' '}
                  Ask a Happy Mart Admin to add or activate your Gmail address with{' '}
                  <code>active = TRUE</code> and role{' '}
                  <strong>{isAdminPortal ? 'Admin' : 'Service'}</strong>, then tap Check Again.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <button
                  type="button"
                  disabled={busy || !isOnline}
                  onClick={() => void onRetry()}
                  className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
                >
                  Check Again
                </button>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  className="flex-1 border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
                >
                  Change Sheet
                </button>
              </div>
            </>
          )}

          {mode === 'error' && (
            <>
              <div className="w-12 h-12 rounded-full bg-light-error-container text-light-error flex items-center justify-center">
                <Icon name="cloud_off" className="text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  Could not open spreadsheet
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant break-words">
                  {errorMessage || 'Unable to load the connected Google Sheet.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => void onRetry()}
                  className="flex-1 bg-light-primary text-light-on-primary py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  className="flex-1 border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
                >
                  Change Sheet
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
