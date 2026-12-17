import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Icon } from '../components/UiPrimitives';

export interface ConfirmOptions {
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'secondary';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((opts) => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const handleClose = (result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    if (resolve) resolve(result);
  };

  const tone = options?.tone ?? 'primary';
  const confirmBtnClass =
    tone === 'danger'
      ? 'bg-light-error text-light-on-error hover:opacity-90'
      : tone === 'secondary'
        ? 'bg-light-secondary text-light-on-secondary hover:opacity-90'
        : 'bg-light-primary text-light-on-primary hover:opacity-90';

  const iconBgClass =
    tone === 'danger'
      ? 'bg-light-error-container text-light-error'
      : tone === 'secondary'
        ? 'bg-light-secondary-container text-light-on-secondary-container'
        : 'bg-light-primary-container text-light-primary';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-gutter-lg"
          role="presentation"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl shadow-xl flex flex-col gap-gutter-md"
          >
            <div className="flex items-start gap-gutter-md">
              <div
                className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${iconBgClass}`}
              >
                <Icon
                  name={tone === 'danger' ? 'warning' : 'fact_check'}
                  className="text-[22px]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="confirm-dialog-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  {options.title}
                </h2>
                <p
                  id="confirm-dialog-desc"
                  className="font-body text-body-md text-light-on-surface-variant mt-gutter-xs"
                >
                  {options.description}
                </p>
              </div>
            </div>

            {options.details && options.details.length > 0 && (
              <ul className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-xs">
                {options.details.map((line, i) => (
                  <li
                    key={`${i}-${line.slice(0, 12)}`}
                    className="font-body text-body-md text-light-on-surface flex items-start gap-gutter-xs"
                  >
                    <span className="text-light-primary font-label">•</span>
                    <span className="min-w-0 break-words">{line}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="px-gutter-lg py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg hover:bg-light-surface-container whitespace-nowrap"
              >
                {options.cancelLabel ?? 'Cancel'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => handleClose(true)}
                className={`px-gutter-lg py-gutter-sm rounded-md font-label text-label-lg transition-opacity whitespace-nowrap ${confirmBtnClass}`}
              >
                {options.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}
