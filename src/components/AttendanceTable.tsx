import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  ClipboardList,
  Edit3,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AttendanceEntry, GenderFilter } from '../types/attendance';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  filterAttendanceEntries,
} from '../utils/attendanceLogic';

interface AttendanceTableProps {
  entries: readonly AttendanceEntry[];
  loading: boolean;
  onEdit: (entry: AttendanceEntry) => void;
  onDeleteSingle: (entry: AttendanceEntry) => void;
  onClearAll: () => void;
  onSeedDemo: () => void;
}

export function AttendanceTable({
  entries,
  loading,
  onEdit,
  onDeleteSingle,
  onClearAll,
  onSeedDemo,
}: AttendanceTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('ALL');
  const [roleFilter, setRoleFilter] = useState('');

  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(() => calculateRoleSummaries(entries), [entries]);
  const filtered = useMemo(
    () => filterAttendanceEntries(entries, searchQuery, genderFilter, roleFilter),
    [entries, searchQuery, genderFilter, roleFilter]
  );

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">សរុបរួម</p>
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
            <p className="text-xs text-slate-500 font-medium">ប្រុស</p>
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
            <p className="text-xs text-slate-500 font-medium">ស្រី</p>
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
            <h2 className="text-base font-semibold text-slate-900">តារាងវត្តមានរួម</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              បង្ហាញ {filtered.length} នាក់ ក្នុងចំណោម {stats.total} នាក់
              {roleFilter && (
                <>
                  {' '}
                  · តួនាទី៖ <span className="font-medium text-indigo-700">{roleFilter}</span>{' '}
                  <button
                    type="button"
                    onClick={() => setRoleFilter('')}
                    className="text-indigo-700 hover:underline font-medium"
                  >
                    (បង្ហាញទាំងអស់)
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
                  {option === 'ALL' ? 'ទាំងអស់' : option}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative flex-1 sm:flex-initial">
              <label htmlFor="tableSearch" className="sr-only">
                ស្វែងរកឈ្មោះអ្នកចូលរួម
              </label>
              <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 pointer-events-none">
                <Search className="w-3.5 h-3.5" />
              </span>
              <input
                id="tableSearch"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ស្វែងរកឈ្មោះ ឬលេខ..."
                className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white w-full sm:w-44"
              />
            </div>

            {stats.total > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>លុបទាំងអស់</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true" aria-label="កំពុងផ្ទុកទិន្នន័យ">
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
                {stats.total === 0
                  ? 'មិនទាន់មានទិន្នន័យវត្តមាននៅឡើយទេ'
                  : 'រកមិនឃើញឈ្មោះដែលអ្នកស្វែងរកទេ'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                {stats.total === 0
                  ? 'សូមបំពេញព័ត៌មាន និងចុះហត្ថលេខានៅក្នុងទម្រង់ខាងឆ្វេង ដើម្បីបញ្ចូលក្នុងតារាង។'
                  : 'សូមសាកល្បងពាក្យស្វែងរកផ្សេង ឬប្តូរតម្រងភេទ។'}
              </p>
            </div>
            {stats.total === 0 && (
              <button
                type="button"
                onClick={onSeedDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>បញ្ចូលទិន្នន័យគំរូសាកល្បង</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Clean Card List (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((item, idx) => (
                <div key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <span className="text-xs font-mono text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="truncate">{item.fullName}</span>
                        <span
                          className={`text-xs font-medium shrink-0 ${
                            item.gender === 'ស្រី' ? 'text-rose-700' : 'text-sky-700'
                          }`}
                        >
                          · {item.gender}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{item.role}</p>
                      <p className="text-xs font-mono text-slate-600 mt-0.5 tabular-nums">
                        {item.phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        aria-label={`កែប្រែ ${item.fullName}`}
                        className="p-2 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSingle(item)}
                        aria-label={`លុប ${item.fullName}`}
                        className="p-2 text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 flex items-center justify-between">
                    <span className="text-xs text-slate-500">ហត្ថលេខា</span>
                    <img
                      src={item.signature}
                      alt={`ហត្ថលេខារបស់ ${item.fullName}`}
                      className="h-10 w-auto max-w-[140px] object-contain bg-white rounded border border-slate-200 px-1"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Data Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 text-center w-12">ល.រ</th>
                    <th className="py-3 px-4">ឈ្មោះ</th>
                    <th className="py-3 px-4 text-center w-20">ភេទ</th>
                    <th className="py-3 px-4">តួនាទី / មុខរបរ</th>
                    <th className="py-3 px-4">លេខទូរស័ព្ទ</th>
                    <th className="py-3 px-4 text-center">ហត្ថលេខា</th>
                    <th className="py-3 px-4 text-center w-24">សកម្មភាព</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-center text-slate-500 font-mono text-xs tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {item.fullName}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`text-xs font-medium ${
                            item.gender === 'ស្រី' ? 'text-rose-700' : 'text-sky-700'
                          }`}
                        >
                          {item.gender}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{item.role}</td>
                      <td className="py-3 px-4 text-slate-700 font-mono text-xs tabular-nums">
                        {item.phone}
                      </td>
                      <td className="py-2 px-4 text-center">
                        <img
                          src={item.signature}
                          alt={`ហត្ថលេខារបស់ ${item.fullName}`}
                          className="h-11 w-auto max-w-[110px] object-contain mx-auto bg-white rounded border border-slate-200 p-0.5"
                        />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`កែប្រែ ${item.fullName}`}
                            className="p-2 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSingle(item)}
                            aria-label={`លុប ${item.fullName}`}
                            className="p-2 text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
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
              <h3 id="role-summary-heading" className="text-sm font-semibold text-slate-900">
                សរុបតាមតួនាទី និងមុខរបរ
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {roleSummaries.length} តួនាទី · ស្រីសរុប {stats.female} នាក់
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4 text-center w-12">ល.រ</th>
                  <th className="py-2.5 px-4">តួនាទី ឬមុខរបរ</th>
                  <th className="py-2.5 px-4 text-right w-24">សរុប</th>
                  <th className="py-2.5 px-4 text-right w-20">ប្រុស</th>
                  <th className="py-2.5 px-4 text-right w-24">ស្រី</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {roleSummaries.map((item, idx) => {
                  const isActive = roleFilter.toLowerCase() === item.role.toLowerCase();
                  return (
                    <tr
                      key={item.role}
                      className={`transition-colors ${
                        isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-4 text-center text-slate-500 font-mono text-xs tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setRoleFilter(isActive ? '' : item.role)}
                          className="text-left font-medium text-slate-900 hover:text-indigo-700 transition-colors"
                        >
                          {item.role}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {item.total} នាក់
                      </td>
                      <td className="py-2.5 px-4 text-right text-sky-700 tabular-nums">
                        {item.male} នាក់
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-rose-700 tabular-nums">
                        {item.female} នាក់
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-900">
                  <td colSpan={2} className="py-2.5 px-4">
                    សរុបរួមទាំងអស់
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{stats.total} នាក់</td>
                  <td className="py-2.5 px-4 text-right text-sky-700 tabular-nums">
                    {stats.male} នាក់
                  </td>
                  <td className="py-2.5 px-4 text-right text-rose-700 tabular-nums">
                    {stats.female} នាក់
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
