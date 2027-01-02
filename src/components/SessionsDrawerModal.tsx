import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Copy, FolderOpen, Loader2, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { AppLanguage, SessionListItem } from '../types/attendance';
import { filterSavedSessions } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';

export type { SessionListItem };

export interface DuplicateSessionOptions {
  title: string;
  includeEntries: boolean;
  includePhotos: boolean;
}

interface SessionsDrawerModalProps {
  open: boolean;
  currentSessionId: string;
  sessions: readonly SessionListItem[];
  language?: AppLanguage;
  readOnly?: boolean;
  subtitleOverride?: string;
  onSelectSession: (sessionId: string) => void;
  onCreateNewSession: () => void;
  onDuplicateSession?: (session: SessionListItem, options: DuplicateSessionOptions) => Promise<void> | void;
  onSoftDeleteSession: (session: SessionListItem) => void;
  onRestoreSession: (session: SessionListItem) => void;
  onPermanentDeleteSession: (session: SessionListItem) => void;
  onClose: () => void;
}

export function SessionsDrawerModal({
  open,
  currentSessionId,
  sessions,
  language = 'km',
  readOnly = false,
  subtitleOverride,
  onSelectSession,
  onCreateNewSession,
  onDuplicateSession,
  onSoftDeleteSession,
  onRestoreSession,
  onPermanentDeleteSession,
  onClose,
}: SessionsDrawerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewTab, setViewTab] = useState<'active' | 'trash'>('active');
  const [duplicatingTarget, setDuplicatingTarget] = useState<SessionListItem | null>(null);
  const [dupTitle, setDupTitle] = useState('');
  const [dupIncludeEntries, setDupIncludeEntries] = useState(true);
  const [dupIncludePhotos, setDupIncludePhotos] = useState(true);
  const [isDuplicating, setIsDuplicating] = useState(false);

  useEffect(() => {
    if (!open) {
      setDuplicatingTarget(null);
      setIsDuplicating(false);
    }
  }, [open]);

  const activeCount = useMemo(
    () => sessions.filter((s) => !s.isDeleted).length,
    [sessions]
  );
  const trashCount = useMemo(
    () => sessions.filter((s) => Boolean(s.isDeleted)).length,
    [sessions]
  );
  const filteredSessions = useMemo(
    () => filterSavedSessions(sessions, searchQuery, viewTab === 'trash'),
    [sessions, searchQuery, viewTab]
  );

  if (!open) return null;
  const t = UI_COPY[language];

  const handleOpenDuplicate = (item: SessionListItem) => {
    const base = (item.title || t.defaultSessionTitle).trim();
    setDuplicatingTarget(item);
    setDupTitle(`${base} ${t.duplicateCopySuffix}`.slice(0, 200));
    setDupIncludeEntries(true);
    setDupIncludePhotos(true);
  };

  const handleConfirmDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicatingTarget || !onDuplicateSession || isDuplicating) return;
    setIsDuplicating(true);
    try {
      await onDuplicateSession(duplicatingTarget, {
        title: dupTitle.trim(),
        includeEntries: dupIncludeEntries,
        includePhotos: dupIncludePhotos,
      });
      setDuplicatingTarget(null);
      onClose();
    } finally {
      setIsDuplicating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sessions-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="sessions-modal-title" className="text-base font-semibold text-slate-900 truncate">
                {duplicatingTarget ? t.duplicateModalTitle : t.sessionsTitle}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {duplicatingTarget ? t.duplicateModalDesc : subtitleOverride || t.sessionsSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isDuplicating}
            onClick={() => {
              if (duplicatingTarget) {
                setDuplicatingTarget(null);
              } else {
                onClose();
              }
            }}
            aria-label={t.sessionsCloseAria}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {duplicatingTarget ? (
          <form
            data-testid="duplicate-session-form"
            onSubmit={(e) => void handleConfirmDuplicate(e)}
            className="space-y-4"
          >
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600">
              <p className="font-semibold text-slate-900 truncate">
                {duplicatingTarget.title || t.defaultSessionTitle}
              </p>
              <p className="flex items-center gap-1.5 mt-0.5 text-slate-500">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{duplicatingTarget.date || duplicatingTarget.id}</span>
              </p>
            </div>

            <div>
              <label
                htmlFor="duplicate-room-title"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {t.duplicateNewTitleLabel}
              </label>
              <input
                id="duplicate-room-title"
                data-testid="duplicate-room-title-input"
                type="text"
                required
                maxLength={200}
                disabled={isDuplicating}
                value={dupTitle}
                onChange={(e) => setDupTitle(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2.5 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100/70 transition-colors">
                <input
                  type="checkbox"
                  data-testid="duplicate-include-entries-checkbox"
                  checked={dupIncludeEntries}
                  disabled={isDuplicating}
                  onChange={(e) => setDupIncludeEntries(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <span className="text-xs sm:text-sm font-medium text-slate-800">
                  {t.duplicateIncludeEntriesLabel}
                </span>
              </label>

              <label className="flex items-center gap-2.5 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100/70 transition-colors">
                <input
                  type="checkbox"
                  data-testid="duplicate-include-photos-checkbox"
                  checked={dupIncludePhotos}
                  disabled={isDuplicating}
                  onChange={(e) => setDupIncludePhotos(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <span className="text-xs sm:text-sm font-medium text-slate-800">
                  {t.duplicateIncludePhotosLabel}
                </span>
              </label>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {t.duplicatePrivacyNote}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDuplicating}
                onClick={() => setDuplicatingTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {t.duplicateCancelBtn}
              </button>
              <button
                type="submit"
                data-testid="confirm-duplicate-session-btn"
                disabled={isDuplicating || !dupTitle.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                {isDuplicating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{isDuplicating ? t.duplicateInProgressBtn : t.duplicateConfirmBtn}</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search Input & Active / Trash Tabs */}
            <div className="space-y-3">
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                  <Search className="w-4 h-4" />
                </span>
                <input
                  type="search"
                  aria-label={t.sessionsSearchAria}
                  data-testid="sessions-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.sessionsSearchPlaceholder}
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t.clearSigBtn}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  data-testid="sessions-tab-active"
                  aria-pressed={viewTab === 'active'}
                  onClick={() => setViewTab('active')}
                  className={`py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    viewTab === 'active'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.sessionsTabActive} ({activeCount})
                </button>
                <button
                  type="button"
                  data-testid="sessions-tab-trash"
                  aria-pressed={viewTab === 'trash'}
                  onClick={() => setViewTab('trash')}
                  className={`py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    viewTab === 'trash'
                      ? 'bg-white text-rose-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.sessionsTabTrash} ({trashCount})
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {filteredSessions.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-500">
                  {searchQuery.trim()
                    ? t.sessionsNoMatch
                    : viewTab === 'trash'
                      ? t.sessionsTrashEmpty
                      : t.sessionsEmpty}
                </div>
              ) : (
                filteredSessions.map((item) => {
                  const isCurrent = item.id === currentSessionId;
                  const displayTitle = item.title || t.defaultSessionTitle;
                  return (
                    <div
                      key={item.id}
                      data-testid={`session-row-${item.id}`}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                        viewTab === 'active' && isCurrent ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      {viewTab === 'active' ? (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSession(item.id);
                            onClose();
                          }}
                          className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {displayTitle}
                            </p>
                            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.date || item.id}</span>
                            </p>
                          </div>
                          <span className="text-xs font-medium text-indigo-700 whitespace-nowrap shrink-0">
                            {isCurrent ? t.sessionCurrentBadge : t.sessionOpenBadge}
                          </span>
                        </button>
                      ) : (
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{displayTitle}</p>
                          <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.date || item.id}</span>
                          </p>
                        </div>
                      )}

                      {!readOnly && (viewTab === 'active' ? (
                        <div className="flex items-center gap-1 shrink-0">
                          {onDuplicateSession && (
                            <button
                              type="button"
                              data-testid={`duplicate-session-btn-${item.id}`}
                              onClick={() => handleOpenDuplicate(item)}
                              title={t.duplicateSessionAriaPrefix}
                              aria-label={`${t.duplicateSessionAriaPrefix} ${displayTitle}`}
                              className="p-1.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors shrink-0"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSoftDeleteSession(item)}
                            title={t.deleteSessionAriaPrefix}
                            aria-label={`${t.deleteSessionAriaPrefix} ${displayTitle}`}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onRestoreSession(item)}
                            aria-label={`${t.restoreSessionBtn} ${displayTitle}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t.restoreSessionBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPermanentDeleteSession(item)}
                            aria-label={`${t.permanentDeleteBtn} ${displayTitle}`}
                            className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {!readOnly ? (
                <button
                  type="button"
                  onClick={() => {
                    onCreateNewSession();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.createNewSessionBtn}</span>
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                {t.closeBtn}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

