import React, { useMemo, useRef, useState } from 'react';
import {
  AccessBlockedCard,
  ContextualHeader,
  EmptyStateCard,
  Icon,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { PAYMENT_TERMS, REGIONS } from '../lib/config';
import { deleteRowByKey, SheetsApiError, upsertClient } from '../lib/sheetsApi';
import { formatINR, isValidEmail, sanitizeGstin } from '../lib/validation';
import type { Client, Region, UserRole, WorkspaceData } from '../types';

interface ClientsScreenProps {
  workspace: WorkspaceData;
  viewRole: UserRole;
  token: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ClientsScreen({
  workspace,
  viewRole,
  token,
  onBack,
  onRefresh,
  onAuthExpired,
  onToast,
}: ClientsScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'All' | Region>('All');
  const [editing, setEditing] = useState<Client | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState<Region>('North');
  const [creditLimit, setCreditLimit] = useState('200000');
  const [outstanding, setOutstanding] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState<string>('Net 15');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workspace.clients.filter((c) => {
      if (regionFilter !== 'All' && c.region !== regionFilter) return false;
      if (!q) return true;
      return (
        c.business_name.toLowerCase().includes(q) ||
        c.client_id.toLowerCase().includes(q) ||
        c.contact_name.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q)
      );
    });
  }, [workspace.clients, query, regionFilter]);

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Clients" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  const openModal = (client: Client | null) => {
    setEditing(client);
    if (client) {
      setBusinessName(client.business_name);
      setGstin(client.gstin);
      setContactName(client.contact_name);
      setEmail(client.email);
      setPhone(client.phone);
      setRegion(client.region);
      setCreditLimit(String(client.credit_limit));
      setOutstanding(String(client.outstanding));
      setPaymentTerms(client.payment_terms || 'Net 15');
    } else {
      setBusinessName('');
      setGstin('');
      setContactName('');
      setEmail('');
      setPhone('');
      setRegion('North');
      setCreditLimit('200000');
      setOutstanding('0');
      setPaymentTerms('Net 15');
    }
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    setFormError(null);

    if (businessName.trim().length < 2) {
      setFormError('Business name is required.');
      return;
    }
    if (email.trim() && !isValidEmail(email)) {
      setFormError('Enter a valid email address or leave it blank.');
      return;
    }
    const parsedLimit = Number(creditLimit);
    const parsedOut = Number(outstanding);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      setFormError('Credit limit must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedOut) || parsedOut < 0) {
      setFormError('Outstanding balance must be 0 or greater.');
      return;
    }

    const ok = await confirm({
      title: editing ? `Update ${editing.client_id}?` : 'Add new B2B client?',
      description: `Saves "${businessName.trim()}" to the Clients tab in Google Sheets.`,
      details: [
        `Region: ${region} · Terms: ${paymentTerms}`,
        `Credit Limit: ${formatINR(parsedLimit)} · Outstanding: ${formatINR(parsedOut)}`,
      ],
      confirmLabel: editing ? 'Save Client' : 'Add Client',
    });
    if (!ok) return;

    lockRef.current = true;
    setSaving(true);
    try {
      const cid = await upsertClient(
        token,
        workspace.spreadsheetId,
        {
          business_name: businessName.trim(),
          gstin: sanitizeGstin(gstin),
          contact_name: contactName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          region,
          credit_limit: parsedLimit,
          outstanding: parsedOut,
          payment_terms: paymentTerms,
        },
        editing?.client_id
      );
      onToast(editing ? `Updated client ${cid}.` : `Added client ${cid}.`, 'success');
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        setModalOpen(false);
        return;
      }
      setFormError(err instanceof Error ? err.message : 'Could not save client.');
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (client: Client) => {
    if (!client._row || typeof workspace.sheetIds.Clients !== 'number' || lockRef.current) return;
    const ok = await confirm({
      title: `Delete ${client.business_name}?`,
      description: `Removes row ${client._row} (${client.client_id}) from the Clients tab.`,
      details: ['Existing orders referencing this client ID will remain in the Orders tab.'],
      confirmLabel: 'Delete Client',
      tone: 'danger',
    });
    if (!ok) return;
    lockRef.current = true;
    try {
      await deleteRowByKey(
        token,
        workspace.spreadsheetId,
        'Clients',
        client._row,
        workspace.sheetIds.Clients
      );
      onToast(`Deleted ${client.client_id}.`, 'info');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not delete client.', 'error');
    } finally {
      lockRef.current = false;
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title="Clients"
        onBack={onBack}
        right={
          <button
            type="button"
            onClick={() => openModal(null)}
            className="inline-flex items-center gap-1 bg-light-primary text-light-on-primary px-gutter-md py-1.5 rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
          >
            <Icon name="add" className="text-[18px]" />
            <span>Add Client</span>
          </button>
        }
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-5xl mx-auto w-full flex flex-col gap-gutter-md">
        <div className="flex flex-wrap gap-gutter-sm">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search business name, ID, contact, GSTIN…"
            className="flex-1 min-w-[200px] bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
          />
          <select
            aria-label="Filter clients by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value as 'All' | Region)}
            className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-label text-label-md outline-none focus:border-light-primary"
          >
            <option value="All">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r} Zone
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyStateCard
            icon="storefront"
            title="No clients found"
            description="Add a client account or adjust your search filter."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {filtered.map((c) => {
              const pct = c.credit_limit > 0 ? Math.min(100, (c.outstanding / c.credit_limit) * 100) : 0;
              const avail = Math.max(0, c.credit_limit - c.outstanding);
              return (
                <article
                  key={c.client_id}
                  className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <span className="font-mono text-[12px] text-light-outline">
                        {c.client_id} · {c.region} · {c.payment_terms}
                      </span>
                      <h2 className="font-body text-title-md text-light-on-surface truncate">
                        {c.business_name}
                      </h2>
                      <p className="font-body text-label-md text-light-on-surface-variant truncate">
                        {c.contact_name} {c.phone ? `· ${c.phone}` : ''}
                      </p>
                      {c.gstin && (
                        <p className="font-mono text-[11px] text-light-outline mt-0.5">
                          GSTIN: {c.gstin}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${c.business_name}`}
                        onClick={() => openModal(c)}
                        className="p-2 rounded-md hover:bg-light-surface-container text-light-on-surface-variant"
                      >
                        <Icon name="edit" className="text-[18px]" />
                      </button>
                      <button
                        type="button"
                        disabled={!isOnline}
                        aria-label={`Delete ${c.business_name}`}
                        onClick={() => void handleDelete(c)}
                        className="p-2 rounded-md hover:bg-light-error-container text-light-on-surface-variant hover:text-light-error disabled:opacity-50"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between font-label text-label-sm tabular-nums">
                      <span className="text-light-on-surface-variant">
                        Outstanding: <strong className="text-light-on-surface">{formatINR(c.outstanding)}</strong>
                      </span>
                      <span className="text-light-primary">Limit: {formatINR(c.credit_limit)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 90 ? 'bg-light-error' : pct >= 70 ? 'bg-light-secondary' : 'bg-light-primary'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-body text-[12px] text-light-outline tabular-nums">
                      Available credit: {formatINR(avail)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-gutter-lg">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-modal-title"
            className="w-full max-w-lg bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-xl shadow-xl flex flex-col max-h-[90vh]"
          >
            <div className="px-gutter-xl py-gutter-lg border-b border-light-outline-variant flex items-center justify-between">
              <h2 id="client-modal-title" className="font-headline text-headline-sm">
                {editing ? `Edit ${editing.client_id}` : 'Add Client'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close client form"
                className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="overflow-y-auto px-gutter-xl py-gutter-lg flex flex-col gap-gutter-md">
              {formError && (
                <div className="bg-light-error-container border border-light-error rounded-md p-gutter-sm font-body text-body-md text-light-on-error-container">
                  {formError}
                </div>
              )}
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Business Name *</span>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">GSTIN</span>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-mono text-mono-md outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Contact Name</span>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Phone</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Region</span>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value as Region)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Payment Terms</span>
                  <select
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  >
                    {PAYMENT_TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Credit Limit (₹) *</span>
                  <input
                    type="number"
                    required
                    min="0"
                    step="1"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Outstanding (₹) *</span>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={outstanding}
                    onChange={(e) => setOutstanding(e.target.value)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-gutter-lg py-gutter-sm rounded-md border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !isOnline}
                  className="px-gutter-xl py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
