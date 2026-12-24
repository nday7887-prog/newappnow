import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Clock,
  Eye,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  AdminAccessRequest,
  AdminAccount,
  AppLanguage,
} from '../types/attendance';
import { ADMIN_EMAIL } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';

interface AdminRequestsModalProps {
  open: boolean;
  language: AppLanguage;
  superAdminEmail: string;
  requests: readonly AdminAccessRequest[];
  admins: readonly AdminAccount[];
  onApprove: (req: AdminAccessRequest) => Promise<void>;
  onReject: (req: AdminAccessRequest) => Promise<void>;
  onRevoke: (admin: AdminAccount) => Promise<void>;
  onInspectAdmin?: (admin: AdminAccount) => void;
  onClose: () => void;
}

type ModalTab = 'pending' | 'approved';

function formatTimestampShort(ms: number): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function AdminRequestsModal({
  open,
  language,
  superAdminEmail,
  requests,
  admins,
  onApprove,
  onReject,
  onRevoke,
  onInspectAdmin,
  onClose,
}: AdminRequestsModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('pending');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const t = UI_COPY[language];

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );
  const pastRequests = useMemo(
    () => requests.filter((r) => r.status !== 'pending'),
    [requests]
  );

  if (!open) return null;

  const handleAction = async (uid: string, fn: () => Promise<void>) => {
    setBusyUid(uid);
    try {
      await fn();
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-approvals-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="admin-approvals-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {t.adminApprovalsTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.adminApprovalsSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-navigation tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50/40">
          <button
            type="button"
            data-testid="admin-tab-pending"
            onClick={() => setActiveTab('pending')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'pending'
                ? 'border-indigo-600 text-indigo-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{t.adminApprovalsPendingTab}</span>
            <span className="font-mono text-[11px] text-indigo-700 tabular-nums">
              ({pendingRequests.length})
            </span>
          </button>

          <button
            type="button"
            data-testid="admin-tab-approved"
            onClick={() => setActiveTab('approved')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'approved'
                ? 'border-indigo-600 text-indigo-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{t.adminApprovalsApprovedTab}</span>
            <span className="font-mono text-[11px] text-slate-600 tabular-nums">
              ({admins.length + 1})
            </span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'pending' ? (
            <>
              {pendingRequests.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-2">
                  <Clock className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">
                    {t.adminApprovalsEmptyPending}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingRequests.map((req) => {
                    const isBusy = busyUid === req.uid;
                    return (
                      <div
                        key={req.uid}
                        data-testid={`pending-request-${req.uid}`}
                        className="border border-slate-200 rounded-xl p-4 bg-white space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {req.displayName || req.email}
                            </p>
                            <p className="text-xs font-mono text-slate-600 truncate">{req.email}</p>
                            {req.organization && (
                              <p className="text-xs text-slate-700 flex items-center gap-1.5 pt-0.5">
                                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>{req.organization}</span>
                              </p>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                            {formatTimestampShort(req.updatedAtMs)}
                          </span>
                        </div>

                        {req.note && (
                          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                            {req.note}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(req.uid, () => onReject(req))}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{t.adminRejectBtn}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(req.uid, () => onApprove(req))}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{t.adminApproveBtn}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {pastRequests.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    {language === 'en' ? 'Recent Decisions' : 'ប្រវត្តិសំណើកន្លងមក'}
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {pastRequests.slice(0, 10).map((req) => (
                      <div
                        key={req.uid}
                        className="px-3.5 py-2.5 bg-slate-50/60 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 truncate block">
                            {req.displayName || req.email}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 truncate block">
                            {req.email}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            req.status === 'approved' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {req.status === 'approved'
                            ? language === 'en'
                              ? 'Approved'
                              : 'បានអនុម័ត'
                            : language === 'en'
                              ? 'Declined'
                              : 'បានបដិសេធ'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {/* Primary Super Admin Row */}
              <div className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {superAdminEmail || ADMIN_EMAIL}
                  </p>
                  <p className="text-xs text-indigo-700 font-medium mt-0.5">
                    {t.adminSuperBadge}
                  </p>
                </div>
                <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
              </div>

              {admins.length === 0 ? (
                <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                  <p className="text-xs text-slate-500">{t.adminApprovalsEmptyApproved}</p>
                </div>
              ) : (
                admins.map((admin) => {
                  const isBusy = busyUid === admin.uid;
                  return (
                    <div
                      key={admin.uid}
                      className="border border-slate-200 rounded-xl p-4 bg-white flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {admin.displayName || admin.email}
                        </p>
                        <p className="text-xs font-mono text-slate-600 truncate">{admin.email}</p>
                        {admin.organization && (
                          <p className="text-xs text-slate-500 truncate">{admin.organization}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onInspectAdmin && (
                          <button
                            type="button"
                            data-testid={`inspect-admin-${admin.uid}`}
                            disabled={isBusy}
                            onClick={() => {
                              onInspectAdmin(admin);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t.adminInspectBtn}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(admin.uid, () => onRevoke(admin))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>{t.adminRevokeBtn}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            {t.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
