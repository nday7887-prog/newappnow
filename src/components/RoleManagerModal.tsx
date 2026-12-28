import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpAZ,
  ArrowUpToLine,
  Briefcase,
  FolderGit2,
  GripVertical,
  ListOrdered,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  AttendanceEntry,
  RoleSortConfig,
  RoleSortMode,
} from '../types/attendance';
import {
  BLUEPRINT_LIMITS,
  buildAvailableRolesList,
  calculateRoleSummaries,
  DEFAULT_ROLE_SORT_CONFIG,
} from '../utils/attendanceLogic';
import { getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';

interface RoleManagerModalProps {
  open: boolean;
  entries: readonly AttendanceEntry[];
  customRoles: readonly string[];
  roleSortConfig?: RoleSortConfig;
  initialSourceRole?: string | null;
  language?: AppLanguage;
  customRoleMap?: Record<string, string>;
  onMergeRoles: (sourceRoles: string[], targetRole: string) => Promise<void>;
  onReassignEntries: (entryIds: string[], targetRole: string) => Promise<void>;
  onCreateRole: (role: string) => boolean;
  onRemoveCustomRole: (role: string) => void;
  onChangeRoleSortConfig?: (config: RoleSortConfig, notifyMessage?: string) => void;
  onClose: () => void;
}

export function RoleManagerModal({
  open,
  entries,
  customRoles,
  roleSortConfig = DEFAULT_ROLE_SORT_CONFIG,
  initialSourceRole = null,
  language = 'km',
  customRoleMap,
  onMergeRoles,
  onReassignEntries,
  onCreateRole,
  onRemoveCustomRole,
  onChangeRoleSortConfig,
  onClose,
}: RoleManagerModalProps) {
  const t = UI_COPY[language];
  const [activeTab, setActiveTab] = useState<'group' | 'catalog' | 'sort'>('group');
  const [groupMode, setGroupMode] = useState<'by_role' | 'by_participant'>('by_role');
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [targetMode, setTargetMode] = useState<'existing' | 'new'>('existing');
  const [existingTargetRole, setExistingTargetRole] = useState('');
  const [newTargetRole, setNewTargetRole] = useState('');
  const [newCatalogRole, setNewCatalogRole] = useState('');
  const [applying, setApplying] = useState(false);

  const roleSummaries = useMemo(
    () => calculateRoleSummaries(entries, roleSortConfig),
    [entries, roleSortConfig]
  );
  const availableRoles = useMemo(
    () => buildAvailableRolesList(entries, customRoles, roleSortConfig),
    [entries, customRoles, roleSortConfig]
  );

  const roleCountsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const summary of roleSummaries) {
      map.set(summary.role.trim().toLowerCase(), summary.total);
    }
    return map;
  }, [roleSummaries]);

  const customRoleSet = useMemo(
    () => new Set(customRoles.map((r) => r.trim().toLowerCase())),
    [customRoles]
  );

  useEffect(() => {
    if (!open) return;
    if (initialSourceRole) {
      setActiveTab('group');
      setGroupMode('by_role');
      setSelectedRoles([initialSourceRole]);
      setSelectedEntryIds([]);
    } else if (entries.length === 0) {
      setActiveTab('catalog');
      setSelectedRoles([]);
      setSelectedEntryIds([]);
    } else {
      setActiveTab('group');
      setSelectedRoles([]);
      setSelectedEntryIds([]);
    }
    setNewTargetRole('');
    setNewCatalogRole('');
  }, [open, initialSourceRole, entries.length]);

  useEffect(() => {
    if (!open) return;
    if (
      existingTargetRole &&
      availableRoles.some((r) => r.trim().toLowerCase() === existingTargetRole.trim().toLowerCase())
    ) {
      return;
    }
    setExistingTargetRole(availableRoles[0] || '');
  }, [open, availableRoles, existingTargetRole]);

  const cleanTarget =
    targetMode === 'existing'
      ? existingTargetRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX)
      : newTargetRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);

  const selectedSourceCount =
    groupMode === 'by_role' ? selectedRoles.length : selectedEntryIds.length;

  const affectedEntriesCount = useMemo(() => {
    if (groupMode === 'by_role') {
      if (selectedRoles.length === 0) return 0;
      const set = new Set(
        selectedRoles.map((r) => (r.trim() || 'មិនបានបញ្ជាក់').toLowerCase())
      );
      return entries.filter((e) => {
        const norm = (e.role.trim() || 'មិនបានបញ្ជាក់').toLowerCase();
        if (!set.has(norm)) return false;
        if (!cleanTarget) return true;
        return e.role.trim() !== cleanTarget;
      }).length;
    }
    if (selectedEntryIds.length === 0) return 0;
    const idSet = new Set(selectedEntryIds);
    return entries.filter((e) => {
      if (!idSet.has(e.id)) return false;
      if (!cleanTarget) return true;
      return e.role.trim() !== cleanTarget;
    }).length;
  }, [entries, groupMode, selectedRoles, selectedEntryIds, cleanTarget]);

  if (!open) return null;

  const toggleSourceRole = (roleName: string) => {
    setSelectedRoles((prev) =>
      prev.includes(roleName) ? prev.filter((r) => r !== roleName) : [...prev, roleName]
    );
  };

  const toggleSourceEntry = (entryId: string) => {
    setSelectedEntryIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
  };

  const handleApplyGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cleanTarget || affectedEntriesCount === 0) return;
    setApplying(true);
    try {
      if (groupMode === 'by_role') {
        await onMergeRoles(selectedRoles, cleanTarget);
        setSelectedRoles([]);
      } else {
        await onReassignEntries(selectedEntryIds, cleanTarget);
        setSelectedEntryIds([]);
      }
      if (targetMode === 'new') {
        setNewTargetRole('');
        setTargetMode('existing');
        setExistingTargetRole(cleanTarget);
      }
    } finally {
      setApplying(false);
    }
  };

  const handleCreateCatalogRole = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatalogRole.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
    if (!clean) return;
    const created = onCreateRole(clean);
    if (created) {
      setNewCatalogRole('');
    }
  };

  const countSuffix = t.personUnit ? ` ${t.personUnit}` : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-manager-title"
      data-testid="role-manager-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-5 sm:p-6 space-y-4 my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="role-manager-title" className="text-base font-semibold text-slate-900">
                {t.roleManagerTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{t.roleManagerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            data-testid="role-tab-group"
            onClick={() => setActiveTab('group')}
            className={`flex-1 min-w-[120px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'group'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.roleTabGroup}
          </button>
          <button
            type="button"
            data-testid="role-tab-catalog"
            onClick={() => setActiveTab('catalog')}
            className={`flex-1 min-w-[120px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'catalog'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.roleTabCatalog} ({availableRoles.length})
          </button>
          <button
            type="button"
            data-testid="role-tab-sort"
            onClick={() => setActiveTab('sort')}
            className={`flex-1 min-w-[120px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'sort'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.roleTabSort}
          </button>
        </div>

        {activeTab === 'group' ? (
          <form onSubmit={(e) => void handleApplyGroup(e)} className="space-y-4">
            {/* Group Mode Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  data-testid="group-mode-by-role"
                  onClick={() => setGroupMode('by_role')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    groupMode === 'by_role'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>{t.groupModeByRole}</span>
                </button>
                <button
                  type="button"
                  data-testid="group-mode-by-participant"
                  onClick={() => setGroupMode('by_participant')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    groupMode === 'by_participant'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{t.groupModeByParticipant}</span>
                </button>
              </div>

              {((groupMode === 'by_role' && roleSummaries.length > 0) ||
                (groupMode === 'by_participant' && entries.length > 0)) && (
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (groupMode === 'by_role') {
                        setSelectedRoles(roleSummaries.map((r) => r.role));
                      } else {
                        setSelectedEntryIds(entries.map((e) => e.id));
                      }
                    }}
                    className="text-indigo-700 hover:underline font-medium whitespace-nowrap"
                  >
                    {t.selectAllBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (groupMode === 'by_role') setSelectedRoles([]);
                      else setSelectedEntryIds([]);
                    }}
                    className="text-slate-500 hover:text-slate-800 hover:underline whitespace-nowrap"
                  >
                    {t.clearSelectionBtn}
                  </button>
                </div>
              )}
            </div>

            {/* Source Checklist */}
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                {groupMode === 'by_role' ? t.sourceRolesLabel : t.sourceParticipantsLabel}
              </p>

              {entries.length === 0 ? (
                <div className="py-8 px-4 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
                  {t.emptyTitle}
                </div>
              ) : groupMode === 'by_role' ? (
                <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {roleSummaries.map((item, idx) => {
                    const checked = selectedRoles.includes(item.role);
                    const localized = getLocalizedRoleLabel(item.role, language, customRoleMap);
                    return (
                      <label
                        key={item.role}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-xs transition-colors ${
                          checked ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            data-testid={`role-group-source-${idx}`}
                            checked={checked}
                            onChange={() => toggleSourceRole(item.role)}
                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-600 shrink-0"
                          />
                          <span className="font-medium text-slate-900 truncate">
                            {localized}
                            {localized !== item.role && (
                              <span className="text-slate-400 font-normal"> ({item.role})</span>
                            )}
                          </span>
                        </div>
                        <span className="text-slate-600 tabular-nums shrink-0">
                          {item.total}
                          {countSuffix} · {t.statFemale} {item.female}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {entries.map((entry, idx) => {
                    const checked = selectedEntryIds.includes(entry.id);
                    const localizedRole = getLocalizedRoleLabel(entry.role, language, customRoleMap);
                    return (
                      <label
                        key={entry.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2 cursor-pointer text-xs transition-colors ${
                          checked ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            data-testid={`participant-group-source-${idx}`}
                            checked={checked}
                            onChange={() => toggleSourceEntry(entry.id)}
                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-600 shrink-0"
                          />
                          <span className="font-medium text-slate-900 truncate">
                            {entry.fullName}
                          </span>
                        </div>
                        <span className="text-slate-500 truncate max-w-[45%] text-right">
                          {localizedRole}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Target Role Section */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {t.targetRoleSectionLabel}
                </span>
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                  <button
                    type="button"
                    data-testid="target-mode-existing"
                    onClick={() => setTargetMode('existing')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      targetMode === 'existing'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.targetModeExisting}
                  </button>
                  <button
                    type="button"
                    data-testid="target-mode-new"
                    onClick={() => setTargetMode('new')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      targetMode === 'new'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.targetModeNew}
                  </button>
                </div>
              </div>

              {targetMode === 'existing' ? (
                <select
                  data-testid="role-merge-existing-target-select"
                  value={existingTargetRole}
                  onChange={(e) => setExistingTargetRole(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  <option value="">{t.targetExistingPlaceholder}</option>
                  {availableRoles.map((roleOpt) => {
                    const localized = getLocalizedRoleLabel(roleOpt, language, customRoleMap);
                    return (
                      <option key={roleOpt} value={roleOpt}>
                        {localized}
                        {localized !== roleOpt ? ` (${roleOpt})` : ''}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <input
                  type="text"
                  data-testid="role-merge-new-target-input"
                  maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                  value={newTargetRole}
                  onChange={(e) => setNewTargetRole(e.target.value)}
                  placeholder={t.targetNewPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                {t.closeBtn}
              </button>
              <button
                type="submit"
                data-testid="apply-role-group-btn"
                disabled={
                  applying ||
                  selectedSourceCount === 0 ||
                  cleanTarget.length === 0 ||
                  affectedEntriesCount === 0
                }
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap tabular-nums"
              >
                {applying ? t.savingBtn : t.applyRoleGroupBtn(affectedEntriesCount)}
              </button>
            </div>
          </form>
        ) : activeTab === 'catalog' ? (
          <div className="space-y-4">
            {/* Create New Role Form */}
            <form onSubmit={handleCreateCatalogRole} className="space-y-1.5">
              <label
                htmlFor="newCustomRoleInput"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.newRoleInputLabel}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="newCustomRoleInput"
                  data-testid="new-custom-role-input"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                  value={newCatalogRole}
                  onChange={(e) => setNewCatalogRole(e.target.value)}
                  placeholder={t.newRoleInputPlaceholder}
                  className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <button
                  type="submit"
                  data-testid="create-custom-role-btn"
                  disabled={!newCatalogRole.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.createRoleBtn}</span>
                </button>
              </div>
            </form>

            {/* Existing Roles List */}
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                {t.existingRolesListLabel}
              </p>
              {availableRoles.length === 0 ? (
                <div className="py-8 px-4 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
                  {t.noExistingRolesYet}
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {availableRoles.map((roleName, idx) => {
                    const norm = roleName.trim().toLowerCase();
                    const count = roleCountsMap.get(norm) || 0;
                    const isCustom = customRoleSet.has(norm);
                    const localized = getLocalizedRoleLabel(roleName, language, customRoleMap);
                    return (
                      <div
                        key={roleName}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {localized}
                            {localized !== roleName && (
                              <span className="text-slate-400 font-normal"> ({roleName})</span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                            {t.roleInUseCount(count)}
                            {isCustom && ` · ${t.roleCustomTag}`}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {count > 0 && (
                            <button
                              type="button"
                              data-testid={`catalog-group-role-${idx}`}
                              onClick={() => {
                                setActiveTab('group');
                                setGroupMode('by_role');
                                setSelectedRoles([roleName]);
                              }}
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap"
                            >
                              {t.quickGroupRoleShort}
                            </button>
                          )}
                          {isCustom && (
                            <button
                              type="button"
                              data-testid={`remove-custom-role-${idx}`}
                              onClick={() => onRemoveCustomRole(roleName)}
                              aria-label={`${t.deleteCustomRoleAria} ${roleName}`}
                              className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-800">{t.roleSortTitle}</p>
              <p className="text-[11px] text-slate-500 leading-relaxed">{t.roleSortHint}</p>
            </div>

            {/* Sort Mode Selector (Auto vs Custom) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  {
                    mode: 'count_desc' as RoleSortMode,
                    label: t.roleSortCountDesc,
                    icon: ArrowDownWideNarrow,
                    auto: true,
                  },
                  {
                    mode: 'hierarchy' as RoleSortMode,
                    label: t.roleSortHierarchy,
                    icon: ListOrdered,
                    auto: true,
                  },
                  {
                    mode: 'alpha_asc' as RoleSortMode,
                    label: t.roleSortAlphaAsc,
                    icon: ArrowUpAZ,
                    auto: true,
                  },
                  {
                    mode: 'custom' as RoleSortMode,
                    label: t.roleSortCustom,
                    icon: GripVertical,
                    auto: false,
                  },
                ]
              ).map(({ mode, label, icon: Icon, auto }) => {
                const isActive = roleSortConfig.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`role-sort-mode-${mode}`}
                    onClick={() => {
                      if (!onChangeRoleSortConfig) return;
                      if (mode === 'custom') {
                        onChangeRoleSortConfig(
                          {
                            mode: 'custom',
                            customOrder:
                              roleSortConfig.customOrder.length > 0
                                ? roleSortConfig.customOrder
                                : [...availableRoles],
                          },
                          t.roleSortSavedToast
                        );
                      } else {
                        onChangeRoleSortConfig(
                          {
                            mode,
                            customOrder: roleSortConfig.customOrder,
                          },
                          t.roleSortSavedToast
                        );
                      }
                    }}
                    className={`flex flex-col items-start gap-1 p-2.5 rounded-lg border text-left transition-colors ${
                      isActive
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-800 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full gap-1">
                      <Icon className="w-4 h-4 shrink-0" />
                      {auto && (
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {t.roleSortAutoLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold leading-tight">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>{t.roleSortCustomTip}</span>
              {(roleSortConfig.mode !== 'count_desc' || roleSortConfig.customOrder.length > 0) && (
                <button
                  type="button"
                  data-testid="role-sort-reset-btn"
                  onClick={() =>
                    onChangeRoleSortConfig?.(
                      { mode: 'count_desc', customOrder: [] },
                      t.roleSortResetToast
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md font-medium transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t.roleSortResetBtn}</span>
                </button>
              )}
            </div>

            {/* Live Reorderable Role List */}
            {availableRoles.length === 0 ? (
              <div className="py-8 px-4 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
                {t.roleSortEmpty}
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {availableRoles.map((roleName, idx) => {
                  const norm = roleName.trim().toLowerCase();
                  const count = roleCountsMap.get(norm) || 0;
                  const localized = getLocalizedRoleLabel(roleName, language, customRoleMap);

                  const moveRole = (toIndex: number) => {
                    if (!onChangeRoleSortConfig) return;
                    const clamped = Math.max(0, Math.min(availableRoles.length - 1, toIndex));
                    if (clamped === idx) return;
                    const nextOrder = [...availableRoles];
                    const [moved] = nextOrder.splice(idx, 1);
                    nextOrder.splice(clamped, 0, moved);
                    onChangeRoleSortConfig({
                      mode: 'custom',
                      customOrder: nextOrder,
                    });
                  };

                  return (
                    <div
                      key={roleName}
                      data-testid={`role-sort-item-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-600 font-semibold tabular-nums flex items-center justify-center shrink-0 text-[11px]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {localized}
                            {localized !== roleName && (
                              <span className="text-slate-400 font-normal"> ({roleName})</span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {t.roleInUseCount(count)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {idx > 1 && (
                          <button
                            type="button"
                            data-testid={`role-sort-top-${idx}`}
                            onClick={() => moveRole(0)}
                            aria-label={`${t.roleSortMoveTopAria} ${roleName}`}
                            title={t.roleSortMoveTopAria}
                            className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors"
                          >
                            <ArrowUpToLine className="w-3 h-3" />
                            <span className="hidden sm:inline">{t.roleSortMoveTopShort}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`role-sort-up-${idx}`}
                          disabled={idx === 0}
                          onClick={() => moveRole(idx - 1)}
                          aria-label={`${t.roleSortMoveUpAria} ${roleName}`}
                          title={t.roleSortMoveUpAria}
                          className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-35 rounded-md transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`role-sort-down-${idx}`}
                          disabled={idx === availableRoles.length - 1}
                          onClick={() => moveRole(idx + 1)}
                          aria-label={`${t.roleSortMoveDownAria} ${roleName}`}
                          title={t.roleSortMoveDownAria}
                          className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-35 rounded-md transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
