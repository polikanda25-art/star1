import React, { useEffect, useState } from 'react';
import { safeHttpUrl } from '../lib/validation';
import type { OrderStatus, ReturnStatus, StockStatus, UserRole } from '../types';

export function Icon({
  name,
  filled = false,
  className = '',
}: {
  name: string;
  filled?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`material-symbols-outlined ${filled ? 'icon-filled' : ''} ${className}`}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

export function HappyMartLogo({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  if (size === 'lg') {
    return (
      <div className="w-20 h-20 rounded-xl bg-light-primary flex items-center justify-center shadow-sm shrink-0">
        <svg className="w-11 h-11 text-light-on-primary" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <rect x="6" y="10" width="28" height="22" rx="4" stroke="currentColor" strokeWidth="2.5" />
          <path
            d="M13 10V8C13 5.79086 14.7909 4 17 4H23C25.2091 4 27 5.79086 27 8V10"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <path
            d="M14 21L18.5 25.5L27 16.5"
            stroke="#F28C28"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-md bg-light-primary flex items-center justify-center shrink-0">
      <svg className="w-5 h-5 text-light-on-primary" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="6" y="10" width="28" height="22" rx="4" stroke="currentColor" strokeWidth="3" />
        <path
          d="M14 21L18.5 25.5L27 16.5"
          stroke="#F28C28"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  if (role === 'Admin') {
    return (
      <span
        role="status"
        className="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm whitespace-nowrap shrink-0"
      >
        Admin
      </span>
    );
  }
  return (
    <span
      role="status"
      className="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-sm whitespace-nowrap shrink-0"
    >
      Service
    </span>
  );
}

export function StockStatusBadge({ status, compact = false }: { status: StockStatus; compact?: boolean }) {
  const styles: Record<StockStatus, string> = {
    OK: 'bg-light-success-container text-light-on-success-container',
    LOW: 'bg-light-warning-container text-light-on-warning-container',
    'CRITICAL STATUS': 'bg-light-error-container text-light-on-error-container',
    'OUT OF STOCK': 'bg-light-error text-light-on-error',
  };
  const label =
    compact && status === 'CRITICAL STATUS'
      ? 'CRITICAL'
      : compact && status === 'OUT OF STOCK'
        ? 'OUT'
        : status;
  return (
    <span
      className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-[11px] leading-tight whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      {label}
    </span>
  );
}

export function HighValueBadge() {
  return (
    <span className="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-[11px] leading-tight whitespace-nowrap shrink-0">
      HIGH VALUE
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const styles: Record<OrderStatus, string> = {
    Dispatched: 'bg-light-success-container text-light-on-success-container',
    Pending: 'bg-light-warning-container text-light-on-warning-container',
    Packed: 'bg-light-warning-container text-light-on-warning-container',
    Delivered: 'bg-light-primary-container text-light-on-primary-container',
    Cancelled: 'bg-light-error-container text-light-on-error-container',
  };
  return (
    <span
      className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  const styles: Record<ReturnStatus, string> = {
    Pending: 'bg-light-warning-container text-light-on-warning-container',
    Approved: 'bg-light-success-container text-light-on-success-container',
    Rejected: 'bg-light-error-container text-light-on-error-container',
  };
  return (
    <span
      className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function ProductImage({
  src,
  alt,
  sku,
  className = 'w-full h-28 object-cover rounded-md',
}: {
  src: string;
  alt: string;
  sku: string;
  className?: string;
}) {
  const safeSrc = safeHttpUrl(src, true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-gutter-xs bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant/60 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Icon name="inventory_2" className="text-[28px] text-light-primary/70" />
        <span className="font-mono text-[11px] text-light-on-surface-variant px-2 truncate max-w-full">
          {sku}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`bg-light-surface-container-low ${className}`}
    />
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action,
  secondaryAction,
}: {
  icon: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <div className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl flex flex-col items-center text-center gap-gutter-md">
      <div className="w-12 h-12 rounded-md bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
        <Icon name={icon} className="text-[24px]" />
      </div>
      <div className="flex flex-col gap-gutter-xs max-w-md">
        <h3 className="font-body text-title-md text-light-on-surface">{title}</h3>
        <p className="font-body text-body-md text-light-on-surface-variant">{description}</p>
      </div>
      {(action || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-gutter-sm pt-gutter-xs">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function AccessBlockedCard({ onBack }: { onBack: () => void }) {
  return (
    <main className="flex-1 px-gutter-lg py-section max-w-lg mx-auto w-full">
      <EmptyStateCard
        icon="lock"
        title="Admin access required"
        description="This section is restricted to Admin accounts. Your current Field Service role cannot view costs, profits, KPI analytics, restocking, or staff management."
        action={
          <button
            type="button"
            onClick={onBack}
            className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-md rounded-md font-label text-label-lg whitespace-nowrap"
          >
            Go Back
          </button>
        }
      />
    </main>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { id: number; message: string; tone: 'success' | 'error' | 'info' } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const styles =
    toast.tone === 'error'
      ? 'bg-light-error text-light-on-error'
      : toast.tone === 'info'
        ? 'bg-light-on-surface text-light-surface'
        : 'bg-light-primary text-light-on-primary';
  const icon = toast.tone === 'error' ? 'error' : toast.tone === 'info' ? 'info' : 'check_circle';

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-32px)] max-w-md"
    >
      <div
        className={`flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md rounded-md shadow-lg ${styles}`}
      >
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Icon name={icon} className="text-[20px] shrink-0" />
          <span className="font-label text-label-md break-words">{toast.message}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 opacity-80 hover:opacity-100 p-1"
        >
          <Icon name="close" className="text-[18px]" />
        </button>
      </div>
    </div>
  );
}

export function ContextualHeader({
  title,
  onBack,
  backLabel = 'Back',
  right,
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
  right?: React.ReactNode;
}) {
  return (
    <header className="no-print sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-gutter-lg lg:px-gutter-xl h-14 flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="inline-flex items-center justify-center w-10 h-10 -ml-1 rounded-full hover:bg-light-surface-container text-light-on-surface transition-colors duration-state-change shrink-0 focus-visible:outline-2 focus-visible:outline-light-primary"
        >
          <Icon name="arrow_back" className="text-[22px]" />
        </button>
        <h1 className="font-body text-title-lg text-light-on-surface truncate">{title}</h1>
      </div>
      {right && <div className="shrink-0 flex items-center gap-gutter-sm">{right}</div>}
    </header>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-6xl mx-auto w-full flex flex-col gap-gutter-lg animate-pulse">
      <div className="h-14 rounded-lg bg-light-surface-container" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="h-28 rounded-lg bg-light-surface-container" />
        <div className="h-28 rounded-lg bg-light-surface-container" />
        <div className="h-28 rounded-lg bg-light-surface-container" />
        <div className="h-28 rounded-lg bg-light-surface-container" />
      </div>
      <div className="h-64 rounded-lg bg-light-surface-container" />
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  retryLabel = 'Retry',
  secondaryAction,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="bg-light-error-container border border-light-error rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
    >
      <div className="flex items-start gap-gutter-sm min-w-0">
        <Icon name="error" className="text-[20px] text-light-error shrink-0 mt-0.5" />
        <p className="font-body text-body-md text-light-on-error-container break-words">{message}</p>
      </div>
      <div className="flex items-center gap-gutter-sm shrink-0">
        {secondaryAction}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-gutter-md py-gutter-xs rounded-md bg-light-error text-light-on-error font-label text-label-md whitespace-nowrap"
          >
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  );
}
