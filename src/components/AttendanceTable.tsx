import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  ClipboardList,
  Edit3,
  FolderGit2,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  AttendanceEntry,
  GenderFilter,
  RoleSortConfig,
} from '../types/attendance';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  DEFAULT_ROLE_SORT_CONFIG,
  filterAttendanceEntries,
} from '../utils/attendanceLogic';
import { getGenderDisplayLabel, getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';

interface AttendanceTableProps {
  entries: readonly AttendanceEntry[];
  loading: boolean;
  readOnly?: boolean;
  showPhone?: boolean;
  highlightEntryId?: string;
  highlightName?: string;
  highlightNonce?: number;
  language?: AppLanguage;
  customRoleMap?: Record<string, string>;
  roleSortConfig?: RoleSortConfig;
  onEdit: (entry: AttendanceEntry) => void;
  onDeleteSingle: (entry: AttendanceEntry) => void;
  onClearAll: () => void;
  onSeedDemo: () => void;
  onOpenRoleManager?: (initialRole?: string) => void;
}

export function AttendanceTable({
  entries,
  loading,
  readOnly = false,
  showPhone,
  highlightEntryId = '',
  highlightName = '',
  highlightNonce = 0,
  language = 'km',
  customRoleMap,
  roleSortConfig = DEFAULT_ROLE_SORT_CONFIG,
  onEdit,
  onDeleteSingle,
  onClearAll,
  onSeedDemo,
  onOpenRoleManager,
}: AttendanceTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('ALL');
  const [roleFilter, setRoleFilter] = useState('');
  const highlightedMobileRef = useRef<HTMLDivElement | null>(null);
  const highlightedDesktopRef = useRef<HTMLTableRowElement | null>(null);
  const lastScrolledKeyRef = useRef<string>('');
  const canShowPhone = showPhone ?? !readOnly;
  const normalizedHighlight = highlightName.trim().toLowerCase();
  const cleanHighlightEntryId = highlightEntryId.trim();

  // Clear active filters whenever the user triggers a new "Check Name" jump so the row is guaranteed visible
  useEffect(() => {
    if (!highlightNonce && !cleanHighlightEntryId && !normalizedHighlight) return;
    if (!cleanHighlightEntryId && !normalizedHighlight) return;
    setSearchQuery('');
    setGenderFilter('ALL');
    setRoleFilter('');
    lastScrolledKeyRef.current = '';
  }, [highlightNonce, cleanHighlightEntryId, normalizedHighlight]);

  const t = UI_COPY[language];
  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(
    () => calculateRoleSummaries(entries, roleSortConfig),
    [entries, roleSortConfig]
  );
  const filtered = useMemo(
    () => filterAttendanceEntries(entries, searchQuery, genderFilter, roleFilter),
    [entries, searchQuery, genderFilter, roleFilter]
  );

  // Match exact entry ID first; otherwise fall back to the LAST matching name (newest registration)
  const targetHighlightId = useMemo(() => {
    if (cleanHighlightEntryId && filtered.some((item) => item.id === cleanHighlightEntryId)) {
      return cleanHighlightEntryId;
    }
    if (!normalizedHighlight) return '';
    for (let i = filtered.length - 1; i >= 0; i -= 1) {
      if (filtered[i].fullName.trim().toLowerCase() === normalizedHighlight) {
        return filtered[i].id;
      }
    }
    return '';
  }, [filtered, cleanHighlightEntryId, normalizedHighlight]);

  useEffect(() => {
    if (!targetHighlightId || loading) return;
    const scrollKey = `${highlightNonce}:${targetHighlightId}`;
    if (lastScrolledKeyRef.current === scrollKey) return;

    const getVisibleTarget = () => {
      const mobileEl = highlightedMobileRef.current;
      if (mobileEl && mobileEl.getClientRects().length > 0) return mobileEl;
      const desktopEl = highlightedDesktopRef.current;
      if (desktopEl && desktopEl.getClientRects().length > 0) return desktopEl;
      return null;
    };

    const scrollToTarget = (centerAlways: boolean) => {
      const el = getVisibleTarget();
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const stickyOffset = 76;
      if (!centerAlways && rect.top >= stickyOffset && rect.bottom <= viewportHeight - 24) {
        return true;
      }
      const desiredTop =
        window.scrollY +
        rect.top -
        stickyOffset -
        Math.max(0, (viewportHeight - stickyOffset - rect.height) / 2);
      window.scrollTo({ top: Math.max(0, desiredTop), behavior: 'smooth' });
      return true;
    };

    const timer1 = window.setTimeout(() => {
      if (scrollToTarget(true)) {
        lastScrolledKeyRef.current = scrollKey;
      }
    }, 80);

    // Re-center once if signature images above expand card heights while loading
    const timer2 = window.setTimeout(() => {
      scrollToTarget(false);
    }, 460);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [targetHighlightId, loading, highlightNonce, filtered.length]);

  const countSuffix = t.personUnit ? ` ${t.personUnit}` : '';

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">{t.statTotal}</p>
            <p data-testid="stat-total" className="text-xl font-semibold text-slate-900 tabular-nums">
              {stats.total}
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">{t.statMale}</p>
            <p data-testid="stat-male" className="text-xl font-semibold text-slate-900 tabular-nums">
              {stats.male}
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">{t.statFemale}</p>
            <p data-testid="stat-female" className="text-xl font-semibold text-slate-900 tabular-nums">
              {stats.female}
            </p>
          </div>
        </div>
      </div>

      {/* Main Data Table Card */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-950 font-battambang">{t.tableTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-700 font-medium mt-0.5 tabular-nums font-battambang">
              {t.showingPrefix} {filtered.length} {t.showingMiddle} {stats.total} {t.showingSuffix}
              {roleFilter && (
                <>
                  {' '}
                  · {t.roleFilterLabel}{' '}
                  <span className="font-medium text-indigo-700">
                    {getLocalizedRoleLabel(roleFilter, language, customRoleMap)}
                  </span>{' '}
                  <button
                    type="button"
                    onClick={() => setRoleFilter('')}
                    className="text-indigo-700 hover:underline font-medium"
                  >
                    {t.showAllBtn}
                  </button>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Gender Segmented Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'ប្រុស', 'ស្រី'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setGenderFilter(option)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    genderFilter === option
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option === 'ALL' ? t.filterAll : getGenderDisplayLabel(option, language)}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative flex-1 sm:flex-initial">
              <label htmlFor="tableSearch" className="sr-only">
                {t.searchAria}
              </label>
              <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 pointer-events-none">
                <Search className="w-3.5 h-3.5" />
              </span>
              <input
                id="tableSearch"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white w-full sm:w-44"
              />
            </div>

            {!readOnly && onOpenRoleManager && (
              <button
                type="button"
                data-testid="table-manage-roles-btn"
                onClick={() => onOpenRoleManager()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <FolderGit2 className="w-3.5 h-3.5" />
                <span>{t.manageRolesBtn}</span>
              </button>
            )}

            {!readOnly && stats.total > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearAllBtn}</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true" aria-label={t.loadingDataAria}>
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-800">
                {stats.total === 0 ? t.emptyTitle : t.noSearchMatchTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                {stats.total === 0
                  ? readOnly
                    ? t.emptyReadOnlyDesc
                    : t.emptyEditableDesc
                  : t.noSearchMatchDesc}
              </p>
            </div>
            {!readOnly && stats.total === 0 && (
              <button
                type="button"
                onClick={onSeedDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>{t.seedDemoBtn}</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Clean Single-Row List (< 768px) */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((item, idx) => {
                const isHighlighted = Boolean(targetHighlightId) && item.id === targetHighlightId;
                return (
                  <div
                    key={item.id}
                    data-highlighted-row={isHighlighted ? 'true' : undefined}
                    ref={isHighlighted ? (el) => { highlightedMobileRef.current = el; } : undefined}
                    className={`px-2.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50/90 ring-2 ring-inset ring-emerald-400'
                        : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1 font-battambang">
                      <div className="flex items-baseline gap-1.5 text-[14px] font-bold text-slate-950 leading-tight">
                        <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0 min-w-[1.4rem]">
                          {idx + 1}.
                        </span>
                        <span className="truncate">{item.fullName}</span>
                        <span
                          className={`text-[11px] font-bold shrink-0 ${
                            item.gender === 'ស្រី' ? 'text-rose-700' : 'text-sky-700'
                          }`}
                        >
                          · {getGenderDisplayLabel(item.gender, language)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-700 mt-0.5 pl-[1.8rem] leading-tight truncate">
                        {getLocalizedRoleLabel(item.role, language, customRoleMap)}
                        {canShowPhone && item.phone ? (
                          <span className="font-mono text-[11px] text-slate-500 ml-1.5 tabular-nums">
                            · {item.phone}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.signature ? (
                        <img
                          src={item.signature}
                          alt={item.fullName}
                          className={`h-10 object-contain bg-white rounded border border-slate-200 px-0.5 ${
                            readOnly ? 'w-[108px]' : 'w-[84px]'
                          }`}
                        />
                      ) : (
                        <span
                          className={`text-xs text-slate-300 text-center ${
                            readOnly ? 'w-[108px]' : 'w-[40px]'
                          }`}
                        >
                          —
                        </span>
                      )}

                      {!readOnly && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`${t.editAriaPrefix} ${item.fullName}`}
                            className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-md transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSingle(item)}
                            aria-label={`${t.deleteAriaPrefix} ${item.fullName}`}
                            className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Data Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse font-battambang">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-800">
                    <th className="py-3 px-4 text-center w-12">{t.colNo}</th>
                    <th className="py-3 px-4">{t.colName}</th>
                    <th className="py-3 px-4 text-center w-20">{t.colGender}</th>
                    <th className="py-3 px-4">{t.colRole}</th>
                    {canShowPhone && <th className="py-3 px-4">{t.colPhone}</th>}
                    <th className="py-3 px-4 text-center w-36">{t.colSignature}</th>
                    {!readOnly && <th className="py-3 px-4 text-center w-24">{t.colActions}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filtered.map((item, idx) => {
                    const isHighlighted = Boolean(targetHighlightId) && item.id === targetHighlightId;
                    return (
                    <tr
                      key={item.id}
                      data-highlighted-row={isHighlighted ? 'true' : undefined}
                      ref={isHighlighted ? (el) => { highlightedDesktopRef.current = el; } : undefined}
                      className={`transition-colors ${
                        isHighlighted
                          ? 'bg-emerald-50/90 ring-2 ring-inset ring-emerald-400'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4 text-center text-slate-700 font-semibold text-xs tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-950">
                        {item.fullName}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`text-xs font-bold ${
                            item.gender === 'ស្រី' ? 'text-rose-700' : 'text-sky-700'
                          }`}
                        >
                          {getGenderDisplayLabel(item.gender, language)}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {getLocalizedRoleLabel(item.role, language, customRoleMap)}
                      </td>
                      {canShowPhone && (
                        <td className="py-3 px-4 text-slate-800 font-mono text-xs font-medium tabular-nums">
                          {item.phone}
                        </td>
                      )}
                      <td className="py-2 px-4 text-center">
                        {item.signature ? (
                          <img
                            src={item.signature}
                            alt={`${t.signatureShort} ${item.fullName}`}
                            className="h-11 w-auto max-w-[120px] object-contain mx-auto bg-white rounded border border-slate-200 p-0.5"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      {!readOnly && (
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(item)}
                              aria-label={`${t.editAriaPrefix} ${item.fullName}`}
                              className="p-2 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSingle(item)}
                              aria-label={`${t.deleteAriaPrefix} ${item.fullName}`}
                              className="p-2 text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Role & Occupation Summary Card (with explicit Female counts) */}
      {!loading && roleSummaries.length > 0 && (
        <section
          aria-labelledby="role-summary-heading"
          data-testid="role-summary-section"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Briefcase className="w-4 h-4 text-indigo-600 shrink-0" />
              <h3 id="role-summary-heading" className="text-sm sm:text-base font-bold text-slate-950 font-battambang">
                {t.roleSummaryTitle}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-slate-700 tabular-nums font-battambang">
                {roleSummaries.length} {t.roleCountSuffix} · {t.totalFemaleSummary} {stats.female}
                {countSuffix}
              </span>
              {!readOnly && onOpenRoleManager && (
                <button
                  type="button"
                  data-testid="summary-group-roles-btn"
                  onClick={() => onOpenRoleManager()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
                >
                  <FolderGit2 className="w-3.5 h-3.5" />
                  <span>{t.groupSimilarRolesBtn}</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-battambang">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-800">
                  <th className="py-2.5 px-4 text-center w-12">{t.colNo}</th>
                  <th className="py-2.5 px-4">{t.colRoleAlt}</th>
                  <th className="py-2.5 px-4 text-right w-24">{t.colTotal}</th>
                  <th className="py-2.5 px-4 text-right w-20">{t.statMale}</th>
                  <th className="py-2.5 px-4 text-right w-24">{t.statFemale}</th>
                  {!readOnly && onOpenRoleManager && (
                    <th className="py-2.5 px-4 text-right w-24">{t.colActions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {roleSummaries.map((item, idx) => {
                  const isActive = roleFilter.toLowerCase() === item.role.toLowerCase();
                  return (
                    <tr
                      key={item.role}
                      className={`transition-colors ${
                        isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-4 text-center text-slate-700 font-semibold text-xs tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setRoleFilter(isActive ? '' : item.role)}
                          className="text-left font-semibold text-slate-950 hover:text-indigo-700 transition-colors"
                        >
                          {getLocalizedRoleLabel(item.role, language, customRoleMap)}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-950 tabular-nums">
                        {item.total}
                        {countSuffix}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-sky-700 tabular-nums">
                        {item.male}
                        {countSuffix}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-rose-700 tabular-nums">
                        {item.female}
                        {countSuffix}
                      </td>
                      {!readOnly && onOpenRoleManager && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            data-testid={`quick-group-role-${idx}`}
                            aria-label={`${t.quickGroupRoleAria} ${item.role}`}
                            onClick={() => onOpenRoleManager(item.role)}
                            className="inline-flex items-center px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50 border border-indigo-200 rounded-md transition-colors whitespace-nowrap"
                          >
                            {t.quickGroupRoleShort}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 border-t border-slate-200 text-xs sm:text-sm font-bold text-slate-950">
                  <td colSpan={2} className="py-2.5 px-4">
                    {t.grandTotalRow}
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums">
                    {stats.total}
                    {countSuffix}
                  </td>
                  <td className="py-2.5 px-4 text-right text-sky-700 tabular-nums">
                    {stats.male}
                    {countSuffix}
                  </td>
                  <td className="py-2.5 px-4 text-right text-rose-700 tabular-nums">
                    {stats.female}
                    {countSuffix}
                  </td>
                  {!readOnly && onOpenRoleManager && <td className="py-2.5 px-4" />}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
