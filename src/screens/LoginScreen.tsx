import React from 'react';
import { HappyMartLogo, Icon } from '../components/UiPrimitives';
import { OfflineBanner, PWAInstallButton } from '../components/PwaWidgets';
import { useOnlineStatus } from '../hooks/usePWA';
import type { UserRole } from '../types';

interface LoginScreenProps {
  portal: UserRole;
  onPortalChange: (portal: UserRole) => void;
  onSignIn: (portal: UserRole) => Promise<void>;
  signingIn: boolean;
  error: string | null;
  hasSavedSheet: boolean;
}

const PORTAL_COPY: Record<
  UserRole,
  {
    kicker: string;
    heading: string;
    description: string;
    buttonLabel: string;
    roleNote: string;
    asideHeadline: string;
    asideBody: string;
    highlights: Array<{ title: string; detail: string }>;
  }
> = {
  Service: {
    kicker: 'User Portal',
    heading: 'User Login',
    description:
      'Sign in with your Google account to browse the product catalogue, place wholesale orders, view your invoices, and request credit returns.',
    buttonLabel: 'Continue as User with Google',
    roleNote: 'Service role in Users tab',
    asideHeadline: 'Browse wholesale stock and place orders in minutes.',
    asideBody:
      'Built for field staff and team users. Check live inventory across North, South, and West zones, calculate GST totals automatically, and track your own orders.',
    highlights: [
      { title: 'Live Catalogue', detail: 'Real-time B2B pricing, MOQ & stock alerts' },
      { title: 'Fast Orders', detail: 'Auto GST invoices & credit limit checks' },
      { title: 'Returns', detail: 'Submit credit return requests for review' },
    ],
  },
  Admin: {
    kicker: 'Admin Portal',
    heading: 'Admin Login',
    description:
      'Sign in with your authorized Admin Google account to manage inventory, cost pricing, KPI dashboards, return approvals, and team users.',
    buttonLabel: 'Continue as Admin with Google',
    roleNote: 'Admin role in Users tab',
    asideHeadline: 'Full operational control, synced live to Google Sheets.',
    asideBody:
      'Manage products and restocks, monitor sales, profit margins, and credit balances, approve returns, and control who can access your Happy Mart workspace.',
    highlights: [
      { title: 'KPI Dashboard', detail: 'Sales, profit, margin % & monthly target' },
      { title: 'Inventory & Stock', detail: 'Restock logs, pricing & product edits' },
      { title: 'Team & Approvals', detail: 'Manage users, clients & credit returns' },
    ],
  },
};

export function LoginScreen({
  portal,
  onPortalChange,
  onSignIn,
  signingIn,
  error,
  hasSavedSheet,
}: LoginScreenProps) {
  const isOnline = useOnlineStatus();
  const isAdminPortal = portal === 'Admin';
  const copy = PORTAL_COPY[portal];

  return (
    <div className="min-h-screen flex flex-col bg-light-surface">
      <OfflineBanner />
      <main className="flex-1 bg-light-surface lg:grid lg:grid-cols-2 items-stretch">
        {/* Desktop Brand Panel */}
        <aside
          className={`hidden lg:flex flex-col justify-between text-light-on-primary p-12 transition-colors duration-200 ${
            isAdminPortal ? 'bg-[#073B2B]' : 'bg-light-primary'
          }`}
        >
          <div className="flex items-center gap-gutter-md">
            <div className="w-11 h-11 rounded-md bg-white/15 flex items-center justify-center shrink-0">
              <svg className="w-6 h-6 text-white" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                <rect x="6" y="10" width="28" height="22" rx="4" stroke="currentColor" strokeWidth="2.8" />
                <path
                  d="M14 21L18.5 25.5L27 16.5"
                  stroke="#F28C28"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="font-headline text-[22px] tracking-tight whitespace-nowrap">
              Happy Mart
            </span>
          </div>

          <div className="max-w-lg flex flex-col gap-gutter-lg">
            <p className="font-label text-body-md text-[#FFE4C4]">{copy.kicker}</p>
            <h2 className="font-headline text-display-md text-balance leading-[1.15]">
              {copy.asideHeadline}
            </h2>
            <p className="font-body text-body-lg text-white/85">{copy.asideBody}</p>
            <div className="grid grid-cols-3 gap-gutter-lg pt-gutter-lg border-t border-white/20">
              {copy.highlights.map((item) => (
                <div key={item.title} className="flex flex-col gap-gutter-xs">
                  <p className="font-headline text-title-lg leading-snug">{item.title}</p>
                  <p className="font-body text-label-md text-white/80 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <p className="font-body text-body-md text-white/75">
            Supplying Shops, Hotels &amp; Offices across India
          </p>
        </aside>

        {/* Sign-In Column */}
        <div className="min-h-screen lg:min-h-0 flex flex-col justify-between px-gutter-xl py-section bg-light-surface">
          <div className="pt-gutter-lg flex flex-col items-center text-center gap-gutter-md">
            <HappyMartLogo size="lg" />
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-display-md-mobile text-light-on-surface tracking-tight">
                Happy Mart
              </h1>
              <p className="font-body text-body-lg text-light-on-surface-variant max-w-xs text-pretty">
                B2B Wholesale Ordering &amp; Inventory Hub
              </p>
            </div>
          </div>

          <section className="w-full max-w-md mx-auto bg-light-surface-container-low border border-light-outline-variant rounded-xl p-gutter-xl flex flex-col gap-gutter-lg my-gutter-xl">
            {/* Separate User / Admin Portal Switcher */}
            <div
              role="tablist"
              aria-label="Choose login portal"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-container"
            >
              <button
                type="button"
                role="tab"
                id="tab-user-login"
                aria-selected={!isAdminPortal}
                aria-controls="portal-login-panel"
                disabled={signingIn}
                onClick={() => onPortalChange('Service')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md font-label text-label-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:opacity-60 ${
                  !isAdminPortal
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Icon
                  name="person"
                  className={`text-[18px] shrink-0 ${
                    !isAdminPortal ? 'text-light-warning' : 'text-light-on-surface-variant'
                  }`}
                />
                <span>User Login</span>
              </button>
              <button
                type="button"
                role="tab"
                id="tab-admin-login"
                aria-selected={isAdminPortal}
                aria-controls="portal-login-panel"
                disabled={signingIn}
                onClick={() => onPortalChange('Admin')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md font-label text-label-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:opacity-60 ${
                  isAdminPortal
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Icon
                  name="admin_panel_settings"
                  className={`text-[18px] shrink-0 ${
                    isAdminPortal ? 'text-light-on-primary' : 'text-light-on-surface-variant'
                  }`}
                />
                <span>Admin Login</span>
              </button>
            </div>

            <div
              role="tabpanel"
              id="portal-login-panel"
              aria-labelledby={isAdminPortal ? 'tab-admin-login' : 'tab-user-login'}
              className="flex flex-col gap-gutter-lg"
            >
              <div className="flex flex-col gap-gutter-xs">
                <p
                  className={`font-label text-label-md ${
                    isAdminPortal ? 'text-light-primary' : 'text-light-warning'
                  }`}
                >
                  {copy.kicker}
                </p>
                <h2 className="font-headline text-headline-lg-mobile text-light-on-surface">
                  {copy.heading}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {copy.description}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="bg-light-error-container border border-light-error rounded-md p-gutter-md text-light-on-error-container font-body text-body-md"
                >
                  {error}
                </div>
              )}

              {/* Official-style Google Sign-In Button */}
              <button
                type="button"
                disabled={signingIn || !isOnline}
                onClick={() => void onSignIn(portal)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-gutter-md bg-white text-[#1f1f1f] border border-[#747775] px-gutter-lg py-3 rounded-md font-label text-[15px] font-medium shadow-sm transition-colors hover:bg-[#f7f8f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="w-5 h-5 shrink-0 block" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{signingIn ? 'Signing in…' : copy.buttonLabel}</span>
              </button>

              {!isAdminPortal && (
                <p className="font-body text-label-md text-light-on-surface-variant text-pretty">
                  {hasSavedSheet
                    ? 'Your company Google Sheet is already linked. Ask your Admin if your email needs to be added to the Users tab.'
                    : 'New user? Ask your Admin for the Happy Mart invite link (or Google Sheet URL) and make sure your Gmail is active in the Users tab.'}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-center gap-x-gutter-sm gap-y-gutter-xs pt-gutter-md border-t border-light-outline-variant font-body text-label-md text-light-on-surface-variant text-center">
                <span>{copy.roleNote}</span>
                <span aria-hidden="true">·</span>
                <span>Google Sheets only (no Gmail)</span>
              </div>
            </div>
          </section>

          <footer className="text-center flex flex-col items-center gap-gutter-sm pb-gutter-md">
            <PWAInstallButton variant="outline" />
            <p className="font-body text-body-md text-light-on-surface-variant">
              Supplying Shops, Hotels &amp; Offices across India
            </p>
            <p className="font-label text-label-sm text-light-outline">
              No private data is cached offline
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}
