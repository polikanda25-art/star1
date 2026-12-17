import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Icon, StockStatusBadge } from './UiPrimitives';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { SHARED_APP_URL } from '../lib/config';
import { aiSkuLookup } from '../lib/aiApi';
import { formatINR } from '../lib/validation';
import { getStockStatus, type Product } from '../types';

export function PWAInstallButton({
  variant = 'outline',
  alwaysShow = false,
  className = '',
}: {
  variant?: 'primary' | 'outline' | 'compact';
  alwaysShow?: boolean;
  className?: string;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS && !alwaysShow) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setGuideOpen(true);
    }
  };

  const styles =
    variant === 'primary'
      ? 'bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:opacity-90'
      : variant === 'compact'
        ? 'border border-light-outline-variant bg-light-surface-container-low text-light-on-surface px-gutter-md py-gutter-xs rounded-md font-label text-label-md hover:bg-light-surface-container'
        : 'border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-light-surface-container';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-gutter-xs transition-colors whitespace-nowrap ${styles} ${className}`}
      >
        <Icon name="install_mobile" className="text-[18px]" />
        <span>{isIOS ? 'Install App (iOS)' : 'Install App'}</span>
      </button>

      {guideOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-gutter-lg">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="w-full max-w-sm bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl shadow-xl flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h3 id="pwa-guide-title" className="font-headline text-headline-sm text-light-on-surface">
                Install Happy Mart
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install guide"
                className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            {isIOS ? (
              <ol className="list-decimal list-inside font-body text-body-md text-light-on-surface-variant flex flex-col gap-gutter-sm">
                <li>
                  Tap the <strong className="text-light-on-surface">Share</strong> button in Safari.
                </li>
                <li>
                  Scroll down and tap <strong className="text-light-on-surface">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-light-on-surface">Add</strong> to launch Happy Mart full screen.
                </li>
              </ol>
            ) : (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Open Happy Mart directly in Chrome, Edge, or Safari (outside an embedded preview), then
                use your browser&apos;s <strong className="text-light-on-surface">Install app</strong> or{' '}
                <strong className="text-light-on-surface">Add to Home screen</strong> menu option.
              </p>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full bg-light-primary text-light-on-primary py-gutter-sm rounded-md font-label text-label-lg"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print bg-light-warning-container border-b border-light-secondary px-gutter-lg py-gutter-sm flex items-center justify-center gap-gutter-sm text-center"
    >
      <Icon name="cloud_off" className="text-[18px] text-light-on-warning-container shrink-0" />
      <span className="font-label text-label-md text-light-on-warning-container">
        You&apos;re offline — no private business data is cached. Reconnect to sync with Google Sheets.
      </span>
    </div>
  );
}

export function ShareAppModal({
  open,
  spreadsheetId,
  canShareAdminLink = false,
  onClose,
  onToast,
}: {
  open: boolean;
  spreadsheetId?: string | null;
  canShareAdminLink?: boolean;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const isAiStudioDevHost =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');
  const [includeSheet, setIncludeSheet] = useState(Boolean(spreadsheetId));
  const [useSharedUrl, setUseSharedUrl] = useState(isAiStudioDevHost);
  const [targetPortal, setTargetPortal] = useState<'user' | 'admin'>('user');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    if (!canShareAdminLink && targetPortal === 'admin') {
      setTargetPortal('user');
    }
  }, [canShareAdminLink, targetPortal]);

  const baseUrl =
    isAiStudioDevHost && useSharedUrl
      ? SHARED_APP_URL
      : typeof window !== 'undefined'
        ? window.location.origin
        : SHARED_APP_URL;

  const shareUrl = (() => {
    const params = new URLSearchParams();
    params.set('portal', canShareAdminLink ? targetPortal : 'user');
    if (includeSheet && spreadsheetId) {
      params.set('sheet', spreadsheetId);
    }
    return `${baseUrl}/?${params.toString()}`;
  })();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQrError(null);
    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0B6E4F', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrError('Could not generate QR code.');
      });
    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('App link copied to clipboard.', 'success');
    } catch {
      onToast('Could not copy link automatically.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: 'Happy Mart — B2B Wholesale App',
          text: 'Open Happy Mart to manage wholesale orders and inventory.',
          url: shareUrl,
        });
      } catch {
        // user cancelled share sheet
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-gutter-lg">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-qr-title"
        className="w-full max-w-sm bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl shadow-xl flex flex-col gap-gutter-md"
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 id="share-qr-title" className="font-headline text-headline-sm text-light-on-surface">
              Share Happy Mart
            </h2>
            <p className="font-body text-label-md text-light-on-surface-variant">
              Scan to open on staff phones
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-lg flex items-center justify-center min-h-[240px]">
          {qrError ? (
            <p className="font-body text-body-md text-light-error">{qrError}</p>
          ) : qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR code to open Happy Mart app"
              className="w-56 h-56 rounded-md bg-white p-1"
            />
          ) : (
            <span className="font-body text-body-md text-light-on-surface-variant">Generating QR…</span>
          )}
        </div>

        <div className="flex flex-col gap-gutter-sm">
          {canShareAdminLink && (
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Login portal link
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-light-surface-container">
                <button
                  type="button"
                  onClick={() => setTargetPortal('user')}
                  className={`py-1.5 rounded-sm font-label text-label-md transition-colors whitespace-nowrap ${
                    targetPortal === 'user'
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  User Login
                </button>
                <button
                  type="button"
                  onClick={() => setTargetPortal('admin')}
                  className={`py-1.5 rounded-sm font-label text-label-md transition-colors whitespace-nowrap ${
                    targetPortal === 'admin'
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Admin Login
                </button>
              </div>
            </div>
          )}
          {isAiStudioDevHost && (
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setUseSharedUrl(true)}
                className={`flex-1 py-1.5 rounded-md font-label text-label-md border ${
                  useSharedUrl
                    ? 'bg-light-primary-container text-light-on-primary-container border-light-primary'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                Shared URL
              </button>
              <button
                type="button"
                onClick={() => setUseSharedUrl(false)}
                className={`flex-1 py-1.5 rounded-md font-label text-label-md border ${
                  !useSharedUrl
                    ? 'bg-light-primary-container text-light-on-primary-container border-light-primary'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                Current URL
              </button>
            </div>
          )}
          {spreadsheetId && (
            <label className="flex items-center gap-gutter-sm pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSheet}
                onChange={(e) => setIncludeSheet(e.target.checked)}
                className="w-4 h-4 accent-[#0B6E4F]"
              />
              <span className="font-body text-label-md text-light-on-surface-variant">
                Pre-fill connected Sheet ID (staff must still be in Users tab)
              </span>
            </label>
          )}
        </div>

        <div className="bg-light-surface-container rounded-md px-gutter-md py-gutter-sm font-mono text-[11px] text-light-on-surface-variant break-all select-all">
          {shareUrl}
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 inline-flex items-center justify-center gap-gutter-xs bg-light-primary text-light-on-primary py-gutter-sm rounded-md font-label text-label-lg hover:opacity-90 whitespace-nowrap"
          >
            <Icon name="content_copy" className="text-[18px]" />
            <span>Copy Link</span>
          </button>
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download="happy-mart-qr.png"
              className="inline-flex items-center justify-center gap-gutter-xs border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-light-surface-container whitespace-nowrap"
            >
              <Icon name="download" className="text-[18px]" />
              <span>PNG</span>
            </a>
          )}
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              aria-label="Share via device menu"
              className="inline-flex items-center justify-center w-10 h-10 border border-light-outline-variant rounded-md hover:bg-light-surface-container"
            >
              <Icon name="share" className="text-[18px]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function SkuLookupModal({
  open,
  token,
  products,
  onSelectProduct,
  onClose,
}: {
  open: boolean;
  token: string;
  products: Product[];
  onSelectProduct: (productId: string) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMatches, setAiMatches] = useState<
    Array<{ product_id: string; confidence: string; reason: string }>
  >([]);

  useEffect(() => {
    if (!open) {
      setInput('');
      setAiMatches([]);
      setAiError(null);
      setLoadingAi(false);
    }
  }, [open]);

  if (!open) return null;

  const q = input.trim().toLowerCase();
  const localMatches = q
    ? products.filter(
        (p) =>
          p.product_id.toLowerCase().includes(q) ||
          p.sku_barcode.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q)
      )
    : [];

  const handleAiLookup = async () => {
    if (!input.trim()) return;
    setLoadingAi(true);
    setAiError(null);
    setAiMatches([]);
    const res = await aiSkuLookup(token, input.trim(), products);
    setLoadingAi(false);
    if (!res.ok) {
      setAiError(res.error);
      return;
    }
    setAiMatches(res.data.matches);
    if (res.data.matches.length === 0) {
      setAiError('No close SKU or barcode matches found.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-gutter-lg">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sku-lookup-title"
        className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-xl p-gutter-xl shadow-xl flex flex-col gap-gutter-md max-h-[85vh]"
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 id="sku-lookup-title" className="font-headline text-headline-sm text-light-on-surface">
              SKU &amp; Barcode Lookup
            </h2>
            <p className="font-body text-label-md text-light-on-surface-variant">
              Scan barcode, enter SKU, or run Gemini fuzzy lookup
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SKU lookup"
            className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (localMatches.length === 1) {
              onSelectProduct(localMatches[0].product_id);
              onClose();
            } else if (localMatches.length === 0 && input.trim()) {
              void handleAiLookup();
            }
          }}
          className="flex gap-gutter-sm"
        >
          <input
            type="text"
            autoFocus
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setAiError(null);
              setAiMatches([]);
            }}
            placeholder="e.g. HM-RIC-001, P002, oil 15l"
            className="flex-1 min-w-0 bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-mono text-mono-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
          />
          <button
            type="button"
            disabled={!input.trim() || loadingAi}
            onClick={() => void handleAiLookup()}
            className="inline-flex items-center gap-1 bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <Icon name="auto_awesome" className="text-[16px]" />
            <span>{loadingAi ? 'Matching…' : 'AI Lookup'}</span>
          </button>
        </form>

        {aiError && (
          <div className="bg-light-warning-container text-light-on-warning-container rounded-md p-gutter-sm font-body text-label-md">
            {aiError}
          </div>
        )}

        <div className="overflow-y-auto flex flex-col gap-gutter-sm">
          {localMatches.length > 0 && (
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-outline">Direct Matches</span>
              <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded-md">
                {localMatches.slice(0, 6).map((p) => (
                  <button
                    key={p.product_id}
                    type="button"
                    onClick={() => {
                      onSelectProduct(p.product_id);
                      onClose();
                    }}
                    className="w-full p-gutter-md text-left hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-body text-title-md text-light-on-surface truncate">{p.name}</p>
                      <p className="font-mono text-mono-md text-light-on-surface-variant">
                        {p.product_id} · {p.sku_barcode}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-label text-label-md text-light-primary tabular-nums">
                        {formatINR(p.b2b_price)}
                      </span>
                      <StockStatusBadge status={getStockStatus(p.stock_qty)} compact />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {aiMatches.length > 0 && (
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-primary">Gemini AI Suggestions</span>
              <div className="divide-y divide-light-outline-variant border border-light-primary/40 rounded-md">
                {aiMatches.map((m) => {
                  const p = products.find((item) => item.product_id === m.product_id);
                  if (!p) return null;
                  return (
                    <button
                      key={p.product_id}
                      type="button"
                      onClick={() => {
                        onSelectProduct(p.product_id);
                        onClose();
                      }}
                      className="w-full p-gutter-md text-left hover:bg-light-surface-container-low flex items-start justify-between gap-gutter-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-body text-title-md text-light-on-surface truncate">{p.name}</p>
                        <p className="font-mono text-mono-md text-light-on-surface-variant">
                          {p.product_id} · {p.sku_barcode}
                        </p>
                        <p className="font-body text-label-md text-light-primary mt-0.5">{m.reason}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-[11px] capitalize shrink-0">
                        {m.confidence}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {q && localMatches.length === 0 && aiMatches.length === 0 && !loadingAi && !aiError && (
            <p className="text-center py-gutter-lg font-body text-body-md text-light-on-surface-variant">
              No exact SKU match. Tap <strong>AI Lookup</strong> for fuzzy matching.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
