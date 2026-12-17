import React from 'react';
import { HappyMartLogo, Icon } from '../components/UiPrimitives';
import { OfflineBanner, PWAInstallButton } from '../components/PwaWidgets';
import { useOnlineStatus } from '../hooks/usePWA';

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string | null;
}

export function LoginScreen({ onSignIn, signingIn, error }: LoginScreenProps) {
  const isOnline = useOnlineStatus();

  return (
    <div className="min-h-screen flex flex-col bg-light-surface">
      <OfflineBanner />
      <main className="flex-1 bg-light-surface lg:grid lg:grid-cols-2">
        {/* Desktop Brand Panel */}
        <aside className="hidden lg:flex flex-col justify-between bg-light-primary text-light-on-primary p-12">
          <div className="flex items-center gap-gutter-md">
            <div className="w-11 h-11 rounded-md bg-white/15 flex items-center justify-center">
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
            <span className="font-headline text-[22px] tracking-tight">Happy Mart</span>
          </div>

          <div className="max-w-lg flex flex-col gap-gutter-lg">
            <h2 className="font-headline text-display-md text-balance leading-[1.15]">
              B2B wholesale ordering &amp; inventory, synced live to Google Sheets.
            </h2>
            <p className="font-body text-body-lg text-white/85">
              Connect your company spreadsheet to manage North, South, and West stock, enforce MOQ
              and credit limits, approve credit returns, and view real-time KPIs.
            </p>
            <div className="grid grid-cols-3 gap-gutter-lg pt-gutter-lg border-t border-white/20">
              <div>
                <p className="font-headline text-headline-lg-mobile tabular-nums">8 Tabs</p>
                <p className="font-body text-body-md text-white/80">Google Sheets DB</p>
              </div>
              <div>
                <p className="font-headline text-headline-lg-mobile tabular-nums">GST Ready</p>
                <p className="font-body text-body-md text-white/80">Auto ₹ totals</p>
              </div>
              <div>
                <p className="font-headline text-headline-lg-mobile tabular-nums">2 Roles</p>
                <p className="font-body text-body-md text-white/80">Admin &amp; Service</p>
              </div>
            </div>
          </div>

          <p className="font-body text-body-md text-white/75">
            Supplying Shops, Hotels &amp; Offices across India
          </p>
        </aside>

        {/* Sign-In Column (Faithful to Stitch Login.html on mobile & centered on desktop) */}
        <div className="min-h-screen lg:min-h-0 flex flex-col justify-between px-gutter-xl py-section bg-light-surface">
          <div className="pt-gutter-lg flex flex-col items-center text-center gap-gutter-lg">
            <HappyMartLogo size="lg" />
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-display-md-mobile text-light-on-surface tracking-tight">
                Happy Mart
              </h1>
              <p className="font-body text-body-lg text-light-on-surface-variant max-w-xs text-pretty">
                B2B Wholesale Ordering &amp; Inventory Hub for Staff
              </p>
            </div>
          </div>

          <section className="w-full max-w-sm mx-auto bg-light-surface-container-low border border-light-outline-variant rounded-xl p-gutter-xl flex flex-col gap-gutter-lg my-gutter-xl">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-primary uppercase tracking-wider">
                Staff Portal
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Sign in with Google
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                Connect your Google account to read and update your Happy Mart{' '}
                <strong className="text-light-on-surface">Google Sheets</strong> database (no Gmail
                access is requested).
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
              onClick={() => void onSignIn()}
              className="w-full inline-flex items-center justify-center gap-gutter-md bg-white text-[#1f1f1f] border border-[#747775] px-gutter-lg py-3 rounded-md font-label text-[15px] font-medium shadow-sm transition-colors hover:bg-[#f7f8f8] focus-visible:outline-2 focus-visible:outline-light-primary active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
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
              <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>

            <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
              <div className="flex items-center gap-gutter-xs">
                <Icon name="verified_user" className="text-[18px] text-light-primary" />
                <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                  Verified via Users tab
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm whitespace-nowrap">
                  Admin
                </span>
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-sm whitespace-nowrap">
                  Service
                </span>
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
