import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, Check, ChevronDown, Plus } from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { BLUEPRINT_LIMITS } from '../utils/attendanceLogic';
import { getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';

interface RoleSelectorInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  availableRoles: readonly string[];
  customRoleMap?: Record<string, string>;
  language: AppLanguage;
  required?: boolean;
  placeholder?: string;
  onCreateRole?: (role: string) => boolean | void;
  testIdPrefix?: string;
}

export function RoleSelectorInput({
  id,
  value,
  onChange,
  availableRoles,
  customRoleMap,
  language,
  required = false,
  placeholder,
  onCreateRole,
  testIdPrefix = 'role-selector',
}: RoleSelectorInputProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const t = UI_COPY[language];

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [dropdownOpen]);

  const trimmed = value.trim();
  const alreadyExists =
    trimmed.length > 0 &&
    availableRoles.some((item) => item.trim().toLowerCase() === trimmed.toLowerCase());

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-stretch gap-2">
        <div className="relative flex-1 min-w-0">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
            <Briefcase className="w-4 h-4" />
          </span>
          <input
            id={id}
            data-testid={`${testIdPrefix}-input`}
            type="text"
            required={required}
            maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder || t.rolePlaceholder}
            className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
          />
        </div>

        <button
          type="button"
          data-testid={`${testIdPrefix}-pick-btn`}
          aria-expanded={dropdownOpen}
          onClick={() => setDropdownOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 px-2.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          <span>{t.pickExistingRoleBtn}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
              dropdownOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {onCreateRole && trimmed.length > 0 && !alreadyExists && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            data-testid={`${testIdPrefix}-save-new-btn`}
            onClick={() => onCreateRole(trimmed)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 hover:underline whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t.saveNewRoleToListBtn}: &ldquo;{trimmed}&rdquo;
            </span>
          </button>
        </div>
      )}

      {dropdownOpen && (
        <div
          role="listbox"
          aria-label={t.pickExistingRoleBtn}
          data-testid={`${testIdPrefix}-dropdown`}
          className="absolute left-0 right-0 z-30 mt-1 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100"
        >
          {availableRoles.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
              {t.noExistingRolesYet}
            </div>
          ) : (
            availableRoles.map((roleOption, idx) => {
              const localized = getLocalizedRoleLabel(roleOption, language, customRoleMap);
              const isSelected = trimmed.toLowerCase() === roleOption.trim().toLowerCase();
              return (
                <button
                  key={roleOption}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`${testIdPrefix}-option-${idx}`}
                  onClick={() => {
                    onChange(roleOption);
                    setDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    {localized}
                    {localized !== roleOption && (
                      <span className="text-slate-400 font-normal"> ({roleOption})</span>
                    )}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
