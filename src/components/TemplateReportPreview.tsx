import React from 'react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import type {
  CustomTableRow,
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  getReportEnglishRolesMap,
  toKhmerDigits,
} from '../utils/attendanceLogic';
import { getLocalizedRoleLabel } from '../utils/i18n';
import { computePeriodicSectionNumbers } from '../utils/reportTemplates';

interface TemplateReportPreviewProps {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
  roleSortConfig?: RoleSortConfig;
  photoHeightPx: number;
  templateState: SessionReportTemplatesState;
  customTemplates: readonly ReportTemplateSchema[];
}

function renderLines(text: string) {
  const lines = text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;
  return (
    <div className="space-y-1">
      {lines.map((line, i) => (
        <p key={i} className="pl-6 leading-[1.7]">
          {line}
        </p>
      ))}
    </div>
  );
}

function dot(val: string, fallback = '....................................') {
  return val.trim() ? val.trim() : fallback;
}

export function TemplateReportPreview({
  meta,
  entries,
  photos,
  language,
  roleSortConfig,
  photoHeightPx,
  templateState,
  customTemplates,
}: TemplateReportPreviewProps) {
  const isEn = language === 'en';
  const formatNum = (val: number) => (isEn ? String(val) : toKhmerDigits(val));
  const enRolesMap = isEn ? getReportEnglishRolesMap(meta) : undefined;
  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries, roleSortConfig);
  const id = templateState.activeTemplateId;

  const nationHeader = (
    <div
      data-pdf-block="keep-together"
      data-pdf-keep-next="true"
      className={`text-center space-y-0.5 leading-[1.6] ${
        isEn ? 'font-serif font-bold' : 'font-muol-light'
      }`}
    >
      <p className="text-[12pt]">{isEn ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}</p>
      <p className={isEn ? 'text-[12pt] underline' : 'text-[11pt] underline underline-offset-4'}>
        {isEn ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}
      </p>
    </div>
  );

  const dualSigs = (opts: {
    leftHeader?: string;
    leftTitle: string;
    leftFooter?: string;
    datePlace: string;
    rightTitle: string;
    rightFooter?: string;
  }) => (
    <div
      data-pdf-block="keep-together"
      className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 items-start font-battambang text-[10pt]"
    >
      <div className="text-center space-y-1">
        <p className="font-bold">{opts.leftHeader || 'បានឃើញ និង ឯកភាព'}</p>
        <p className="font-bold">{opts.leftTitle}</p>
        {meta.reportApprovalSignature ? (
          <img
            src={meta.reportApprovalSignature}
            alt="Approver Signature"
            className="h-14 mx-auto object-contain"
          />
        ) : (
          <div className="h-14" />
        )}
        <p className="font-bold">
          {meta.reportApprovalName || opts.leftFooter || 'ហត្ថលេខា និងឈ្មោះ'}
        </p>
      </div>
      <div className="text-center space-y-1">
        <p>{dot(opts.datePlace, '......... ថ្ងៃទី ........ ខែ ........ ឆ្នាំ ........')}</p>
        <p className="font-bold">{opts.rightTitle}</p>
        {meta.organizerSignature ? (
          <img
            src={meta.organizerSignature}
            alt="Reporter Signature"
            className="h-14 mx-auto object-contain"
          />
        ) : (
          <div className="h-14" />
        )}
        <p className="font-bold">
          {meta.organizerName || opts.rightFooter || 'ហត្ថលេខា និងឈ្មោះ'}
        </p>
      </div>
    </div>
  );

  const rightOnlySig = (datePlace: string, footer: string) => (
    <div
      data-pdf-block="keep-together"
      className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8 font-battambang text-[10pt]"
    >
      <div />
      <div className="text-center space-y-1">
        <p>{dot(datePlace, 'ធ្វើនៅ ......... ថ្ងៃទី ........ ខែ ........ ឆ្នាំ ........')}</p>
        {meta.organizerSignature ? (
          <img
            src={meta.organizerSignature}
            alt="Signature"
            className="h-14 mx-auto object-contain"
          />
        ) : (
          <div className="h-14" />
        )}
        <p className="font-bold">{meta.organizerName || footer}</p>
      </div>
    </div>
  );

  const renderPhotos = (show: boolean) => {
    if (!show || photos.length === 0) return null;
    return (
      <div
        data-pdf-preview-sheet="appendix"
        className="print-page-break relative pt-6 border-t-2 border-dashed border-slate-200 space-y-4"
      >
        <p
          data-pdf-block="keep-together"
          data-pdf-keep-next="true"
          className={`text-center text-[12pt] ${isEn ? 'font-serif font-bold' : 'font-muol-light'}`}
        >
          {isEn ? 'ACTIVITY PHOTO APPENDIX' : 'ឧបសម្ព័ន្ធរូបភាពសកម្មភាព'}
        </p>
        <div className="space-y-2.5">
          {Array.from({ length: Math.ceil(photos.length / 2) }, (_, rowIdx) => {
            const rowPhotos = photos.slice(rowIdx * 2, rowIdx * 2 + 2);
            return (
              <div
                key={rowPhotos[0]?.id || rowIdx}
                data-pdf-block="keep-together"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {rowPhotos.map((photo, colIdx) => (
                  <div
                    key={photo.id}
                    className="p-2 border border-slate-300 bg-white flex flex-col items-center text-center"
                  >
                    <img
                      src={photo.dataUrl}
                      data-pdf-photo="true"
                      style={{ height: `${photoHeightPx}px` }}
                      alt={photo.caption || `Photo ${rowIdx * 2 + colIdx + 1}`}
                      className="w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    {photo.caption && (
                      <p className="text-slate-700 mt-1.5 leading-snug text-xs">{photo.caption}</p>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  if (id === 'meeting_minutes') {
    const d = templateState.meetingMinutes;
    const validAbs = d.absentees.filter((a) => a.name.trim() || a.role.trim() || a.reason.trim());
    return (
      <div className="space-y-4 font-battambang text-[10pt] leading-[1.75]">
        {nationHeader}
        <div data-pdf-block="keep-together" className="text-center space-y-1 pt-2">
          <p className="font-muol-light text-[12pt]">កំណត់ហេតុអង្គប្រជុំ</p>
          <p className="text-[10.5pt]">ស្តីអំពី {dot(d.topic)}</p>
        </div>
        <p className="indent-8">
          {dot(
            d.openingDateTimeLocation,
            'ឆ្នាំ......... ខែ......... ថ្ងៃទី......... វេលាម៉ោង......... នៅ.........'
          )}
        </p>
        <p>មានបើកកិច្ចប្រជុំពិភាក្សាស្តីពី {dot(d.meetingSubject)}</p>
        <p>ក្រោមអធិបតីភាព {dot(d.presidedBy)} ។</p>
        <div className="space-y-1">
          <p className="font-bold">បានអញ្ជើញចូលរួមប្រជុំមាន៖</p>
          {d.attendees.trim() ? (
            renderLines(d.attendees)
          ) : (
            <p className="pl-6 text-slate-500">
              ........................................................................................
            </p>
          )}
        </div>
        <div className="space-y-1">
          <p className="font-bold">អវត្តមានមិនបានចូលរួមប្រជុំ៖</p>
          {validAbs.length > 0 ? (
            validAbs.map((a, idx) => (
              <p key={a.id} className="pl-6">
                {toKhmerDigits(idx + 1)}- លោក {dot(a.name, '................')} ជា{' '}
                {dot(a.role, '................')} មូលហេតុ {dot(a.reason, '................')}
              </p>
            ))
          ) : (
            <p className="pl-6">១- គ្មាន</p>
          )}
        </div>
        <div className="space-y-1">
          <p className="font-bold">របៀបវារៈអង្គប្រជុំ៖</p>
          {renderLines(d.agenda)}
        </div>
        <div className="space-y-1">
          <p className="font-bold">
            បន្ទាប់ពីបានជួបជុំគ្នាហើយ ប្រធានអង្គប្រជុំបើកសម័យប្រជុំតាមរបៀបវារៈបន្តបន្ទាប់៖
          </p>
          {d.discussion.trim() ? (
            renderLines(d.discussion)
          ) : (
            <p className="pl-6 text-slate-500">
              ........................................................................................
            </p>
          )}
        </div>
        <p>
          <span className="font-bold">អង្គប្រជុំសម្រេចបាន៖ </span>
          {dot(d.decisions)}
        </p>
        <p className="indent-8">{dot(d.closingLine)}</p>
        {dualSigs({
          leftTitle: d.leftSigTitle || 'ប្រធានអង្គប្រជុំ',
          datePlace: d.datePlace,
          rightTitle: d.rightSigTitle || 'លេខាធិការអង្គប្រជុំ',
        })}
        {renderPhotos(true)}
      </div>
    );
  }

  if (id === 'mission_report') {
    const d = templateState.missionReport;
    return (
      <div className="space-y-4 font-battambang text-[10pt] leading-[1.8]">
        {nationHeader}
        <div data-pdf-block="keep-together" className="text-center space-y-1 pt-2">
          <p className="font-muol-light text-[12pt]">របាយការណ៍បេសកកម្ម ឬ ទស្សនកិច្ច</p>
          <p className="text-[10.5pt]">ស្តីពី {dot(d.topic)}</p>
        </div>
        <p className="indent-8">
          អនុវត្តតាមលិខិតបេសកកម្មរបស់ {dot(d.missionRefOrg)} ចុះថ្ងៃទី{' '}
          {dot(d.missionRefDate, '.... ខែ .... ឆ្នាំ ....')} ក្រុមប្រតិភូ ដឹកនាំដោយលោក{' '}
          {dot(d.delegationLeader)} បានបំពេញបេសកកម្មនៅ {dot(d.location)} អស់រយៈ{' '}
          {dot(d.duration, '........')} ចាប់ពីថ្ងៃទី {dot(d.startDate, '.... ខែ .... ឆ្នាំ ....')}{' '}
          សម្រេចបានលទ្ធផលជាផ្លែផ្កាដូចតទៅ ÷
        </p>
        <div className="min-h-[120px]">
          {d.outcomes.trim() ? (
            renderLines(d.outcomes)
          ) : (
            <p className="text-slate-400">
              ........................................................................................
            </p>
          )}
        </div>
        <p className="indent-8">
          អាស្រ័យហេតុនេះសូមលោក {dot(d.closingRecipient)} មេត្តាជ្រាបជារបាយការណ៍ ។
        </p>
        {dualSigs({
          leftTitle: d.leftSigTitle || 'ប្រធានក្រុមប្រតិភូ',
          datePlace: d.datePlace,
          rightTitle: d.rightSigTitle || 'អ្នករាយការណ៍',
        })}
        {renderPhotos(true)}
      </div>
    );
  }

  if (id === 'invitation_letter') {
    const d = templateState.invitationLetter;
    return (
      <div className="space-y-4 font-battambang text-[10pt] leading-[1.8]">
        <div className="grid grid-cols-12 gap-4 items-start">
          <div className="col-span-5 font-muol-light text-[10pt] leading-[1.6] whitespace-pre-line">
            {d.institutionHeader.trim() || 'ឈ្មោះអង្គភាព ......'}
          </div>
          <div className="col-span-7">{nationHeader}</div>
        </div>
        <p className="text-center font-muol-light text-[12pt] pt-3">លិខិតអញ្ជើញ</p>
        <p className="indent-8">
          {dot(d.inviterTitle, 'នាយកសាលា .................')} មានកិត្តិយសសូមអញ្ជើញ លោក{' '}
          {dot(d.inviteeName)} ឋានៈ {dot(d.inviteeRole)} ចូលរួមប្រជុំពិភាក្សាការងារ៖{' '}
          {dot(d.purpose)}
        </p>
        <div className="space-y-1">
          <p className="font-bold">របៀបវារៈ៖</p>
          {renderLines(d.agenda)}
        </div>
        <p>
          <span className="font-bold">កាលបរិច្ឆេទ៖ </span>នៅ {dot(d.dateTime)}
        </p>
        <p>
          <span className="font-bold">ទីកន្លែង៖ </span>នៅ {dot(d.venueAddress)}
        </p>
        {rightOnlySig(d.datePlace, d.signatureFooter || 'ហត្ថលេខា ឈ្មោះ និង ត្រា')}
      </div>
    );
  }

  if (id === 'individual_report') {
    const d = templateState.individualReport;
    const renderRows = (
      title: string,
      rows: Array<{ id: string; date: string; activity: string; result: string }>
    ) => {
      const first = rows[0] || { id: 'empty', date: '', activity: '', result: '' };
      const rest = rows.slice(1);
      return (
        <>
          <tr>
            <td className="border border-slate-500 p-2 text-center align-top">{first.date}</td>
            <td className="border border-slate-500 p-2 align-top">
              <p className="font-bold">{title}</p>
              {first.activity && <p className="mt-0.5">{first.activity}</p>}
            </td>
            <td className="border border-slate-500 p-2 align-top">{first.result}</td>
          </tr>
          {rest.map((r) => (
            <tr key={r.id}>
              <td className="border border-slate-500 p-2 text-center align-top">{r.date}</td>
              <td className="border border-slate-500 p-2 align-top">{r.activity}</td>
              <td className="border border-slate-500 p-2 align-top">{r.result}</td>
            </tr>
          ))}
        </>
      );
    };

    return (
      <div className="space-y-4 font-battambang text-[10pt] leading-[1.65]">
        {nationHeader}
        <div data-pdf-block="keep-together" className="text-center space-y-1 pt-2">
          <p className="font-muol-light text-[12pt]">របាយការណ៍ការងារសង្ខេបរបស់មន្ត្រី ឬ បុគ្គលិក</p>
          <p>
            ប្រចាំខែ {dot(d.periodMonth, '............')} ឆ្នាំ {dot(d.periodYear, '........')}
          </p>
        </div>
        <div className="flex flex-wrap gap-6 pt-1">
          <p>
            ខ្ញុំបាទ-នាងខ្ញុំឈ្មោះ <span className="font-bold">{dot(d.staffName)}</span>
          </p>
          <p>
            មុខងារ <span className="font-bold">{dot(d.staffRole)}</span>
          </p>
        </div>
        <table className="w-full border-collapse">
          <thead data-pdf-block="keep-together" data-pdf-keep-next="true">
            <tr className="bg-slate-100">
              <th className="border border-slate-500 p-2 w-[22%] text-center">ថ្ងៃ ខែ ឆ្នាំ</th>
              <th className="border border-slate-500 p-2 w-[46%] text-center">សកម្មភាពការងារ</th>
              <th className="border border-slate-500 p-2 w-[32%] text-center">លទ្ធផល</th>
            </tr>
          </thead>
          <tbody>
            {renderRows('១. សកម្មភាពអនុវត្ត', d.rows.implemented)}
            {renderRows('២. សកម្មភាពបន្ត', d.rows.nextActions)}
            {renderRows('៣. សំណូមពរ', d.rows.suggestions)}
          </tbody>
        </table>
        {rightOnlySig(d.datePlace, d.signatureFooter || 'ហត្ថលេខា និង ឈ្មោះ')}
        {renderPhotos(true)}
      </div>
    );
  }

  if (id === 'periodic_summary') {
    const d = templateState.periodicSummary;
    const nums = computePeriodicSectionNumbers(d);
    return (
      <div className="space-y-4 font-battambang text-[10pt] leading-[1.7]">
        <div className="grid grid-cols-12 gap-4 items-start">
          <div className="col-span-5 font-muol-light text-[10pt] leading-[1.6] whitespace-pre-line">
            {d.institutionHeader.trim() || 'ឈ្មោះ អង្គភាព៖ ......'}
          </div>
          <div className="col-span-7">{nationHeader}</div>
        </div>
        <div data-pdf-block="keep-together" className="text-center space-y-1 pt-2">
          <p className="font-muol-light text-[12pt]">របាយការណ៍</p>
          <p className="font-muol-light text-[10.5pt]">
            បូកសរុបការអនុវត្តការងារប្រចាំ ({dot(d.periodLabel, 'ខែ')}) ឆ្នាំ (
            {dot(d.yearLabel, '....')})
          </p>
        </div>
        {nums.specializedActivities && (
          <div className="space-y-1">
            <p className="font-bold">{nums.specializedActivities}. ការងារសកម្មភាពសម្រាប់ជំនាញ</p>
            {renderLines(d.specializedActivities)}
          </div>
        )}
        {nums.generalActivities && (
          <div className="space-y-1">
            <p className="font-bold">{nums.generalActivities}. ការងារសកម្មភាពរួម</p>
            {renderLines(d.generalActivities)}
          </div>
        )}
        {nums.actionPlan && (
          <div className="space-y-1">
            <p className="font-bold">{nums.actionPlan}. ទិសដៅសកម្មភាព</p>
            {renderLines(d.actionPlan)}
          </div>
        )}
        {nums.suggestions && (
          <div className="space-y-1">
            <p className="font-bold">{nums.suggestions}. សំណូមពរ</p>
            {renderLines(d.suggestions)}
          </div>
        )}
        {dualSigs({
          leftTitle: d.leftSigTitle || 'ប្រធាន',
          leftFooter: 'ហត្ថលេខា ឈ្មោះ និង ត្រា',
          datePlace: d.datePlace,
          rightTitle: d.rightSigTitle || 'អ្នកធ្វើរបាយការណ៍',
        })}
        {renderPhotos(true)}
      </div>
    );
  }

  // Custom user-defined template
  const tpl = customTemplates.find((item) => item.id === id);
  if (!tpl) return null;
  const values = templateState.customDataByTemplateId[tpl.id] || {};

  return (
    <div className="space-y-4 font-battambang text-[10pt] leading-[1.7]">
      {tpl.showInstitutionHeader ? (
        <div className="grid grid-cols-12 gap-4 items-start">
          <div className="col-span-5 font-muol-light text-[10pt] leading-[1.6] whitespace-pre-line">
            {meta.institutionHeader || ''}
          </div>
          <div className="col-span-7">{tpl.showNationHeader ? nationHeader : null}</div>
        </div>
      ) : tpl.showNationHeader ? (
        nationHeader
      ) : null}

      <div data-pdf-block="keep-together" className="text-center space-y-1 pt-2">
        <p className="font-muol-light text-[12pt]">{tpl.docTitle || tpl.name}</p>
        {tpl.subtitlePrefix && (
          <p className="text-[10.5pt]">
            {tpl.subtitlePrefix} {meta.reportTitle || meta.title || ''}
          </p>
        )}
      </div>

      {tpl.fields.map((field) => {
        const val = values[field.id];
        if (field.type === 'table') {
          const cols = field.tableColumns?.length
            ? field.tableColumns
            : ['ថ្ងៃ ខែ ឆ្នាំ', 'សកម្មភាពការងារ', 'លទ្ធផល'];
          const rows: CustomTableRow[] = Array.isArray(val) ? val : [{}];
          return (
            <div key={field.id} className="space-y-1.5">
              <p className="font-bold" data-pdf-keep-next="true">
                {field.label}
              </p>
              <table className="w-full border-collapse">
                <thead data-pdf-block="keep-together" data-pdf-keep-next="true">
                  <tr className="bg-slate-100">
                    {cols.map((c) => (
                      <th key={c} className="border border-slate-400 p-2 text-center">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {cols.map((c) => (
                        <td key={c} className="border border-slate-400 p-2 align-top">
                          {r[c] || ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const strVal = typeof val === 'string' ? val : '';
        if (field.type === 'text' || field.type === 'date') {
          return (
            <p key={field.id}>
              <span className="font-bold">{field.label}៖ </span>
              {dot(strVal)}
            </p>
          );
        }
        return (
          <div key={field.id} className="space-y-1">
            <p className="font-bold" data-pdf-keep-next="true">
              {field.label}
            </p>
            {strVal.trim() ? (
              renderLines(strVal)
            ) : (
              <p className="pl-6 text-slate-400">
                ....................................................................
              </p>
            )}
          </div>
        );
      })}

      {tpl.includeComposition && (
        <div data-pdf-block="keep-together" className="space-y-1">
          <p className="font-bold">{isEn ? 'Participant Composition' : 'សមាសភាពចូលរួម'}</p>
          {roleSummaries.length > 0 ? (
            <div className="pl-5 space-y-0.5">
              {roleSummaries.map((r) => (
                <div key={r.role} className="grid grid-cols-12 gap-2">
                  <span className="col-span-6">
                    − {getLocalizedRoleLabel(r.role, language, enRolesMap)}
                  </span>
                  <span className="col-span-3 tabular-nums">
                    {isEn ? `Total ${formatNum(r.total)}` : `សរុប ${formatNum(r.total)}នាក់`}
                  </span>
                  <span className="col-span-3 tabular-nums">
                    {isEn ? `Female ${formatNum(r.female)}` : `ស្រី ${formatNum(r.female)}នាក់`}
                  </span>
                </div>
              ))}
              <div className="grid grid-cols-12 gap-2 font-bold border-t border-slate-300 pt-1">
                <span className="col-span-6 text-right pr-3">
                  {isEn ? 'Grand Total' : 'សរុបរួម'}
                </span>
                <span className="col-span-3 tabular-nums">{formatNum(stats.total)}</span>
                <span className="col-span-3 tabular-nums">
                  {isEn ? `Female ${formatNum(stats.female)}` : `ស្រី ${formatNum(stats.female)}នាក់`}
                </span>
              </div>
            </div>
          ) : (
            <p className="pl-5 text-slate-500 italic">
              {isEn ? 'No attendance records yet' : 'មិនទាន់មានទិន្នន័យវត្តមាន'}
            </p>
          )}
        </div>
      )}

      {tpl.showLeftSignature
        ? dualSigs({
            leftHeader: tpl.leftSigHeader,
            leftTitle: tpl.leftSigTitle,
            leftFooter: tpl.leftSigFooter,
            datePlace: meta.reportSolarDate || '',
            rightTitle: tpl.rightSigTitle,
            rightFooter: tpl.rightSigFooter,
          })
        : rightOnlySig(meta.reportSolarDate || '', tpl.rightSigFooter)}
      {renderPhotos(tpl.includePhotos)}
    </div>
  );
}
