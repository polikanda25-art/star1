/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShareAppModal, SkuLookupModal } from './components/PwaWidgets';
import { HappyMartLogo, LoadingSkeleton, ToastBanner } from './components/UiPrimitives';
import { ConfirmProvider } from './hooks/useConfirm';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase';
import {
  clearSavedSpreadsheetId,
  fetchWorkspace,
  getSavedSpreadsheetId,
  projectWorkspaceForRole,
  resolveUserAccess,
  saveSpreadsheetId,
  SheetsApiError,
} from './lib/sheetsApi';
import { AdminKpiDashboardScreen } from './screens/AdminKpiDashboardScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { ConnectSheetScreen } from './screens/ConnectSheetScreen';
import { CreditReturnScreen } from './screens/CreditReturnScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { MoreMenuScreen } from './screens/MoreMenuScreen';
import { NewOrderScreen } from './screens/NewOrderScreen';
import { OrderInvoiceScreen } from './screens/OrderInvoiceScreen';
import { OrdersListScreen } from './screens/OrdersListScreen';
import { ProductCatalogueScreen } from './screens/ProductCatalogueScreen';
import { ProductDetailScreen } from './screens/ProductDetailScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { RestockItemScreen } from './screens/RestockItemScreen';
import { ReturnsApprovalScreen } from './screens/ReturnsApprovalScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { UsersScreen } from './screens/UsersScreen';
import type { AppRoute, UserRole, WorkspaceData } from './types';

const ADMIN_ONLY_ROUTES = new Set<AppRoute['name']>([
  'dashboard',
  'restock',
  'returns-approval',
  'clients',
  'users',
  'settings',
]);

function AppInner() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(() => getSavedSpreadsheetId());
  const [rawWorkspace, setRawWorkspace] = useState<WorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [route, setRoute] = useState<AppRoute>({ name: 'home', tab: 'overview' });
  const prevRouteRef = useRef<AppRoute>({ name: 'home', tab: 'overview' });
  const [previewService, setPreviewService] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [skuOpen, setSkuOpen] = useState(false);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
    },
    []
  );

  const handleAuthExpired = useCallback(
    (message = 'Your Google Sheets session expired. Please sign in again.') => {
      clearAccessToken();
      setAccessToken(null);
      setRawWorkspace(null);
      setWorkspaceError(null);
      setPreviewService(false);
      setAuthError(message);
    },
    []
  );

  const loadSheet = useCallback(
    async (token: string, id: string, opts: { silent?: boolean; persistOnSuccess?: boolean } = {}) => {
      if (opts.silent) {
        setRefreshing(true);
      } else {
        setLoadingWorkspace(true);
      }
      setWorkspaceError(null);
      try {
        const data = await fetchWorkspace(token, id);
        if (opts.persistOnSuccess) {
          saveSpreadsheetId(id);
          setSpreadsheetId(id);
        }
        setRawWorkspace(data);
        return true;
      } catch (err) {
        if (err instanceof SheetsApiError && err.isAuthError) {
          handleAuthExpired();
          return false;
        }
        const msg = err instanceof Error ? err.message : 'Unable to load Google Sheet.';
        setWorkspaceError(msg);
        if (opts.silent) showToast(msg, 'error');
        return false;
      } finally {
        setLoadingWorkspace(false);
        setRefreshing(false);
      }
    },
    [handleAuthExpired, showToast]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setFirebaseUser(user);
        setAccessToken(token);
        setAuthError(null);
        setIsCheckingAuth(false);
      },
      () => {
        setFirebaseUser(null);
        setAccessToken(null);
        setRawWorkspace(null);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const lastAutoLoadRef = useRef<string | null>(null);

  // Automatically fetch live workspace once per (token, spreadsheetId)
  useEffect(() => {
    if (!accessToken || !spreadsheetId) {
      lastAutoLoadRef.current = null;
      return;
    }
    if (rawWorkspace && rawWorkspace.spreadsheetId === spreadsheetId) return;
    const key = `${accessToken.slice(0, 12)}:${spreadsheetId}`;
    if (lastAutoLoadRef.current === key) return;
    lastAutoLoadRef.current = key;
    void loadSheet(accessToken, spreadsheetId);
  }, [accessToken, spreadsheetId, rawWorkspace, loadSheet]);

  const handleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      const { user, accessToken: token } = await googleSignIn();
      lastAutoLoadRef.current = null;
      setFirebaseUser(user);
      setAccessToken(token);
      setIsCheckingAuth(false);
      const saved = getSavedSpreadsheetId();
      if (saved) setSpreadsheetId(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setPreviewService(false);
    setRawWorkspace(null);
    setWorkspaceError(null);
    setAccessToken(null);
    setFirebaseUser(null);
    setRoute({ name: 'home', tab: 'overview' });
    await logout().catch(() => {
      clearAccessToken();
    });
  };

  const handleSelectSheet = async (id: string) => {
    if (!accessToken) {
      handleAuthExpired();
      return;
    }
    lastAutoLoadRef.current = `${accessToken.slice(0, 12)}:${id}`;
    const ok = await loadSheet(accessToken, id, { persistOnSuccess: true });
    if (ok) {
      setRoute({ name: 'home', tab: 'overview' });
      showToast('Connected to Google Sheet.', 'success');
    }
  };

  const handleDisconnectSheet = () => {
    clearSavedSpreadsheetId();
    lastAutoLoadRef.current = null;
    setSpreadsheetId(null);
    setRawWorkspace(null);
    setWorkspaceError(null);
    setPreviewService(false);
    setRoute({ name: 'home', tab: 'overview' });
    // Strip ?sheet= from URL bar if present without reloading
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('sheet')) {
        url.searchParams.delete('sheet');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore history errors
    }
  };

  const handleRefresh = useCallback(async () => {
    if (!accessToken || !spreadsheetId) return;
    await loadSheet(accessToken, spreadsheetId, { silent: Boolean(rawWorkspace) });
  }, [accessToken, spreadsheetId, rawWorkspace, loadSheet]);

  const access = useMemo(() => {
    if (!rawWorkspace) return null;
    return resolveUserAccess(rawWorkspace, firebaseUser?.email);
  }, [rawWorkspace, firebaseUser?.email]);

  const currentUser = access?.status === 'ok' ? access.user! : null;
  const viewRole: UserRole =
    currentUser?.role === 'Admin' && !previewService ? 'Admin' : 'Service';

  const workspace = useMemo(() => {
    if (!rawWorkspace || !currentUser) return null;
    return projectWorkspaceForRole(rawWorkspace, viewRole, currentUser.email);
  }, [rawWorkspace, currentUser, viewRole]);

  const navigate = useCallback((next: AppRoute) => {
    setRoute((curr) => {
      prevRouteRef.current = curr;
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleBack = useCallback(() => {
    const prev = prevRouteRef.current;
    if (route.name === 'product-detail') {
      navigate({ name: 'products' });
    } else if (route.name === 'order-invoice' || route.name === 'new-order') {
      navigate({ name: 'orders' });
    } else if (prev && prev.name !== route.name) {
      navigate(prev);
    } else {
      navigate({ name: 'more' });
    }
  }, [route.name, navigate]);

  const toggleServicePreview = () => {
    setPreviewService((prev) => {
      const next = !prev;
      if (next && ADMIN_ONLY_ROUTES.has(route.name)) {
        navigate({ name: 'home', tab: 'overview' });
      }
      showToast(
        next ? 'Previewing Field Service view.' : 'Returned to Admin view.',
        'info'
      );
      return next;
    });
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-light-surface flex flex-col items-center justify-center gap-gutter-md p-gutter-xl">
        <HappyMartLogo size="lg" />
        <p className="font-label text-label-lg text-light-on-surface-variant">
          Loading Happy Mart…
        </p>
      </div>
    );
  }

  if (!firebaseUser || !accessToken) {
    return (
      <>
        <LoginScreen onSignIn={handleSignIn} signingIn={signingIn} error={authError} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (!spreadsheetId) {
    return (
      <>
        <ConnectSheetScreen
          mode="connect"
          signedInEmail={firebaseUser.email || ''}
          signedInName={firebaseUser.displayName || ''}
          token={accessToken}
          spreadsheetId={null}
          workspace={null}
          errorMessage={workspaceError}
          onSelectSheet={handleSelectSheet}
          onDisconnectSheet={handleDisconnectSheet}
          onRetry={handleRefresh}
          onSignOut={() => void handleSignOut()}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (loadingWorkspace && !rawWorkspace) {
    return (
      <div className="min-h-screen bg-light-surface-container-low flex flex-col">
        <header className="bg-light-surface border-b border-light-outline-variant px-gutter-lg h-14 flex items-center gap-gutter-sm">
          <HappyMartLogo size="sm" />
          <span className="font-headline text-title-md text-light-on-surface">
            Syncing Google Sheet…
          </span>
        </header>
        <LoadingSkeleton />
      </div>
    );
  }

  if (workspaceError && !rawWorkspace) {
    return (
      <>
        <ConnectSheetScreen
          mode="error"
          signedInEmail={firebaseUser.email || ''}
          signedInName={firebaseUser.displayName || ''}
          token={accessToken}
          spreadsheetId={spreadsheetId}
          workspace={null}
          errorMessage={workspaceError}
          onSelectSheet={handleSelectSheet}
          onDisconnectSheet={handleDisconnectSheet}
          onRetry={handleRefresh}
          onSignOut={() => void handleSignOut()}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (access?.status === 'uninitialized') {
    return (
      <>
        <ConnectSheetScreen
          mode="setup"
          signedInEmail={firebaseUser.email || ''}
          signedInName={firebaseUser.displayName || ''}
          token={accessToken}
          spreadsheetId={spreadsheetId}
          workspace={rawWorkspace}
          errorMessage={workspaceError}
          onSelectSheet={handleSelectSheet}
          onDisconnectSheet={handleDisconnectSheet}
          onRetry={handleRefresh}
          onSignOut={() => void handleSignOut()}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (access?.status === 'missing' || access?.status === 'inactive' || !currentUser || !workspace) {
    return (
      <>
        <ConnectSheetScreen
          mode="denied"
          signedInEmail={firebaseUser.email || ''}
          signedInName={firebaseUser.displayName || ''}
          token={accessToken}
          spreadsheetId={spreadsheetId}
          workspace={rawWorkspace}
          deniedReason={access?.status === 'inactive' ? 'inactive' : 'missing'}
          onSelectSheet={handleSelectSheet}
          onDisconnectSheet={handleDisconnectSheet}
          onRetry={handleRefresh}
          onSignOut={() => void handleSignOut()}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const showPrimaryMobileChrome =
    route.name === 'home' ||
    route.name === 'products' ||
    route.name === 'orders' ||
    route.name === 'more';
  const hasBottomActionBar = route.name === 'product-detail' || route.name === 'new-order';

  return (
    <>
      <AppShell
        currentUser={currentUser}
        viewRole={viewRole}
        isPreviewingService={currentUser.role === 'Admin' && previewService}
        onExitServicePreview={toggleServicePreview}
        route={route}
        onNavigate={navigate}
        onRefresh={() => void handleRefresh()}
        refreshing={refreshing}
        onOpenShare={() => setShareOpen(true)}
        onOpenSkuLookup={() => setSkuOpen(true)}
        onSignOut={() => void handleSignOut()}
        products={workspace.products}
        clients={workspace.clients}
        returns={workspace.returns}
        showPrimaryMobileChrome={showPrimaryMobileChrome}
        hasBottomActionBar={hasBottomActionBar}
      >
        {route.name === 'home' && (
          <HomeScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            activeTab={route.tab ?? 'overview'}
            onTabChange={(tab) => setRoute({ name: 'home', tab })}
            onNavigate={navigate}
            onRefresh={() => void handleRefresh()}
            refreshing={refreshing}
            refreshError={workspaceError}
          />
        )}

        {route.name === 'products' && (
          <ProductCatalogueScreen
            key={route.stockFilter ?? 'All'}
            workspace={workspace}
            token={accessToken}
            viewRole={viewRole}
            initialStockFilter={route.stockFilter}
            onNavigate={navigate}
            onOpenSkuLookup={() => setSkuOpen(true)}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'product-detail' && (
          <ProductDetailScreen
            workspace={workspace}
            productId={route.productId}
            token={accessToken}
            viewRole={viewRole}
            onBack={handleBack}
            onNavigate={navigate}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'orders' && (
          <OrdersListScreen
            key={String(Boolean(route.mineOnly))}
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            initialMineOnly={route.mineOnly}
            onNavigate={navigate}
          />
        )}

        {route.name === 'new-order' && (
          <NewOrderScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            prefillProductId={route.prefillProductId}
            onBack={handleBack}
            onOrderCreated={async (orderId) => {
              showToast(`Order ${orderId} saved to Google Sheets.`, 'success');
              await handleRefresh();
              navigate({ name: 'order-invoice', orderId });
            }}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'order-invoice' && (
          <OrderInvoiceScreen
            workspace={workspace}
            orderId={route.orderId}
            viewRole={viewRole}
            token={accessToken}
            onBack={handleBack}
            onNavigate={navigate}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'more' && (
          <MoreMenuScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            isPreviewingService={currentUser.role === 'Admin' && previewService}
            onToggleServicePreview={toggleServicePreview}
            onNavigate={navigate}
            onOpenShare={() => setShareOpen(true)}
            onSignOut={() => void handleSignOut()}
          />
        )}

        {route.name === 'dashboard' && (
          <AdminKpiDashboardScreen
            workspace={workspace}
            viewRole={viewRole}
            onBack={handleBack}
            onRefresh={() => void handleRefresh()}
            refreshing={refreshing}
          />
        )}

        {route.name === 'restock' && (
          <RestockItemScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            initialProductId={route.productId}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'credit-return' && (
          <CreditReturnScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            initialOrderId={route.orderId}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'returns-approval' && (
          <ReturnsApprovalScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            onBack={handleBack}
            onNavigate={navigate}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'clients' && (
          <ClientsScreen
            workspace={workspace}
            viewRole={viewRole}
            token={accessToken}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'users' && (
          <UsersScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'settings' && (
          <SettingsScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            token={accessToken}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onDisconnectSheet={handleDisconnectSheet}
            onOpenShare={() => setShareOpen(true)}
            onAuthExpired={() => handleAuthExpired()}
            onToast={showToast}
          />
        )}

        {route.name === 'profile' && (
          <ProfileScreen
            workspace={workspace}
            currentUser={currentUser}
            viewRole={viewRole}
            onBack={handleBack}
            onOpenShare={() => setShareOpen(true)}
            onSignOut={() => void handleSignOut()}
          />
        )}
      </AppShell>

      <ShareAppModal
        open={shareOpen}
        spreadsheetId={workspace.spreadsheetId}
        onClose={() => setShareOpen(false)}
        onToast={showToast}
      />
      <SkuLookupModal
        open={skuOpen}
        token={accessToken}
        products={workspace.products}
        onSelectProduct={(productId) => navigate({ name: 'product-detail', productId })}
        onClose={() => setSkuOpen(false)}
      />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConfirmProvider>
        <AppInner />
      </ConfirmProvider>
    </ErrorBoundary>
  );
}
