import React, { useRef, useState } from 'react';
import {
  AccessBlockedCard,
  ContextualHeader,
  EmptyStateCard,
  Icon,
  RoleBadge,
} from '../components/UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { USER_REGIONS } from '../lib/config';
import { deleteRowByKey, SheetsApiError, upsertUser } from '../lib/sheetsApi';
import { isValidEmail } from '../lib/validation';
import type { SheetUser, UserRegion, UserRole, WorkspaceData } from '../types';

interface UsersScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  token: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenShare: () => void;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function UsersScreen({
  workspace,
  currentUser,
  viewRole,
  token,
  onBack,
  onRefresh,
  onOpenShare,
  onAuthExpired,
  onToast,
}: UsersScreenProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SheetUser | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('Service');
  const [region, setRegion] = useState<UserRegion>('West');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (viewRole !== 'Admin') {
    return (
      <div className="flex-1 flex flex-col">
        <ContextualHeader title="Users & Access" onBack={onBack} />
        <AccessBlockedCard onBack={onBack} />
      </div>
    );
  }

  const openModal = (user: SheetUser | null) => {
    setEditing(user);
    if (user) {
      setEmail(user.email);
      setName(user.name);
      setRole(user.role);
      setRegion(user.region);
      setActive(user.active);
    } else {
      setEmail('');
      setName('');
      setRole('Service');
      setRegion('West');
      setActive(true);
    }
    setFormError(null);
    setModalOpen(true);
  };

  const isSelf = (uEmail: string) => uEmail.toLowerCase() === currentUser.email.toLowerCase();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    setFormError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setFormError('Enter a valid Gmail / email address.');
      return;
    }
    if (editing && isSelf(editing.email) && (!active || role !== 'Admin')) {
      setFormError('You cannot deactivate or demote your own Admin account.');
      return;
    }

    const ok = await confirm({
      title: editing ? `Update ${editing.email}?` : 'Add staff user?',
      description: `Saves "${cleanEmail}" (${role}) in the Users tab of Google Sheets.`,
      details: [
        `Role: ${role} · Region: ${region} · Active: ${active ? 'TRUE' : 'FALSE'}`,
        'Remember to also share the Google Sheet with this Gmail account as Editor so they can sync.',
      ],
      confirmLabel: editing ? 'Save User' : 'Add User',
    });
    if (!ok) return;

    lockRef.current = true;
    setSaving(true);
    try {
      await upsertUser(
        token,
        workspace.spreadsheetId,
        {
          email: cleanEmail,
          name: name.trim() || cleanEmail.split('@')[0],
          role,
          region,
          active,
        },
        editing?.email
      );
      onToast(editing ? `Updated ${cleanEmail}.` : `Added ${cleanEmail}.`, 'success');
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        setModalOpen(false);
        return;
      }
      setFormError(err instanceof Error ? err.message : 'Could not save user.');
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (user: SheetUser) => {
    if (isSelf(user.email)) {
      onToast('You cannot delete your own Admin row.', 'error');
      return;
    }
    if (!user._row || typeof workspace.sheetIds.Users !== 'number' || lockRef.current) return;
    const ok = await confirm({
      title: `Remove ${user.email}?`,
      description: `Deletes this staff user from the Users tab. They will immediately lose app access.`,
      confirmLabel: 'Remove User',
      tone: 'danger',
    });
    if (!ok) return;

    lockRef.current = true;
    try {
      await deleteRowByKey(
        token,
        workspace.spreadsheetId,
        'Users',
        user._row,
        workspace.sheetIds.Users
      );
      onToast(`Removed ${user.email}.`, 'info');
      await onRefresh();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        return;
      }
      onToast(err instanceof Error ? err.message : 'Could not remove user.', 'error');
    } finally {
      lockRef.current = false;
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader
        title="Users & Access"
        onBack={onBack}
        right={
          <button
            type="button"
            onClick={() => openModal(null)}
            className="inline-flex items-center gap-1 bg-light-primary text-light-on-primary px-gutter-md py-1.5 rounded-md font-label text-label-md hover:opacity-90 whitespace-nowrap"
          >
            <Icon name="person_add" className="text-[18px]" />
            <span>Add User</span>
          </button>
        }
      />

      <main className="flex-1 px-gutter-lg lg:px-gutter-xl py-gutter-lg max-w-4xl mx-auto w-full flex flex-col gap-gutter-md">
        <div className="bg-light-primary-container/50 border border-light-primary/30 rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <p className="font-body text-body-md text-light-on-primary-container">
            Add users here with <strong>active = TRUE</strong> (role <strong>Service</strong> for
            User Login or <strong>Admin</strong> for Admin Login) and share the Google Sheet with
            them as Editor.
          </p>
          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex items-center justify-center gap-gutter-xs border border-light-primary bg-light-surface text-light-primary px-gutter-md py-gutter-sm rounded-md font-label text-label-md hover:bg-light-primary-container whitespace-nowrap shrink-0"
          >
            <Icon name="qr_code_2" className="text-[18px]" />
            <span>Share User Login</span>
          </button>
        </div>

        {workspace.users.length === 0 ? (
          <EmptyStateCard
            icon="manage_accounts"
            title="No users found"
            description="Add an Admin or Service staff email to the Users tab."
          />
        ) : (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl divide-y divide-light-outline-variant overflow-hidden">
            {workspace.users.map((u) => {
              const self = isSelf(u.email);
              return (
                <div
                  key={u.email}
                  className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-gutter-xs flex-wrap">
                      <p className="font-body text-title-md text-light-on-surface truncate">
                        {u.name || u.email}
                      </p>
                      <RoleBadge role={u.role} />
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-[11px] ${
                          u.active
                            ? 'bg-light-success-container text-light-on-success-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {u.active ? 'Active' : 'Inactive'}
                      </span>
                      {self && (
                        <span className="font-label text-[11px] text-light-outline">(You)</span>
                      )}
                    </div>
                    <p className="font-body text-label-md text-light-on-surface-variant truncate">
                      {u.email} · {u.region === 'All' ? 'All Regions' : `${u.region} Zone`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${u.email}`}
                      onClick={() => openModal(u)}
                      className="p-2 rounded-md hover:bg-light-surface-container text-light-on-surface-variant"
                    >
                      <Icon name="edit" className="text-[18px]" />
                    </button>
                    {!self && (
                      <button
                        type="button"
                        disabled={!isOnline}
                        aria-label={`Delete ${u.email}`}
                        onClick={() => void handleDelete(u)}
                        className="p-2 rounded-md hover:bg-light-error-container text-light-on-surface-variant hover:text-light-error disabled:opacity-50"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    )}
                  </div>
                </div>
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
            aria-labelledby="user-modal-title"
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-xl shadow-xl p-gutter-xl flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h2 id="user-modal-title" className="font-headline text-headline-sm">
                {editing ? 'Edit Staff User' : 'Add Staff User'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close user form"
                className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-gutter-md">
              {formError && (
                <div className="bg-light-error-container border border-light-error rounded-md p-gutter-sm font-body text-body-md text-light-on-error-container">
                  {formError}
                </div>
              )}
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Gmail Address *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Full Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                />
              </label>
              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Role</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  >
                    <option value="Service">Service</option>
                    <option value="Admin">Admin</option>
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md">Region</span>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value as UserRegion)}
                    className="border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  >
                    {USER_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="inline-flex items-center gap-gutter-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B6E4F]"
                />
                <span className="font-body text-body-md">Active (allowed to sign in)</span>
              </label>
              <div className="flex justify-end gap-gutter-sm pt-gutter-xs">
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
                  {saving ? 'Saving…' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
