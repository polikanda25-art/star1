import React from 'react';
import { ContextualHeader, Icon, RoleBadge } from '../components/UiPrimitives';
import { PWAInstallButton } from '../components/PwaWidgets';
import type { SheetUser, UserRole, WorkspaceData } from '../types';

interface ProfileScreenProps {
  workspace: WorkspaceData;
  currentUser: SheetUser;
  viewRole: UserRole;
  onBack: () => void;
  onOpenShare: () => void;
  onSignOut: () => void;
}

export function ProfileScreen({
  workspace,
  currentUser,
  viewRole,
  onBack,
  onOpenShare,
  onSignOut,
}: ProfileScreenProps) {
  return (
    <div className="flex-1 flex flex-col">
      <ContextualHeader title="My Profile" onBack={onBack} />
      <main className="flex-1 px-gutter-lg py-gutter-lg max-w-lg mx-auto w-full flex flex-col gap-gutter-lg">
        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-16 h-16 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-headline-lg-mobile">
            {(currentUser.name || currentUser.email).charAt(0).toUpperCase()}
          </div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            {currentUser.name || currentUser.email}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant break-all">
            {currentUser.email}
          </p>
          <div className="flex items-center gap-gutter-xs pt-1">
            <RoleBadge role={viewRole} />
            <span className="px-2 py-0.5 rounded-full bg-light-surface-container font-label text-label-sm text-light-on-surface-variant">
              {currentUser.region === 'All' ? 'All Regions' : `${currentUser.region} Zone`}
            </span>
          </div>
        </section>

        <section className="bg-light-surface border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex justify-between gap-2 font-body text-body-md">
            <span className="text-light-on-surface-variant">Connected Sheet</span>
            <span className="font-label text-light-on-surface text-right truncate max-w-[60%]">
              {workspace.spreadsheetTitle}
            </span>
          </div>
          <div className="flex justify-between gap-2 font-body text-body-md">
            <span className="text-light-on-surface-variant">Account Status</span>
            <span className="font-label text-light-primary">
              {currentUser.active ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="flex justify-between gap-2 font-body text-body-md">
            <span className="text-light-on-surface-variant">Google Scope</span>
            <span className="font-label text-light-on-surface">Sheets only (no Gmail)</span>
          </div>
        </section>

        <div className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={onOpenShare}
            className="w-full inline-flex items-center justify-center gap-gutter-xs border border-light-outline-variant bg-light-surface py-gutter-md rounded-md font-label text-label-lg hover:bg-light-surface-container"
          >
            <Icon name="qr_code_2" className="text-[20px]" />
            <span>Share App QR Code</span>
          </button>
          <PWAInstallButton variant="outline" alwaysShow className="w-full py-gutter-md text-label-lg" />
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-gutter-xs border border-light-error/60 bg-light-surface text-light-error py-gutter-md rounded-md font-label text-label-lg hover:bg-light-error-container"
          >
            <Icon name="logout" className="text-[20px]" />
            <span>Sign out</span>
          </button>
        </div>
      </main>
    </div>
  );
}
