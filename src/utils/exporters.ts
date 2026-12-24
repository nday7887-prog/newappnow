import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  ExportScope,
  SessionMeta,
} from '../types/attendance';
import {
  buildDefaultExportFileName,
  buildWordExportHtml,
  calculateAttendanceStats,
  calculateRoleSummaries,
  computeReportSectionNumbers,
  getReportEnglishRolesMap,
  hasStructuredReportContent,
  resolveReportViewData,
  sanitizeExportFileName,
  toKhmerDigits,
} from './attendanceLogic';
import { getGenderDisplayLabel, getLocalizedRoleLabel } from './i18n';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportAttendanceToExcel(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language?: AppLanguage;
  scope?: ExportScope;
  customFileName?: string;
}): Promise<void> {
  const { meta, entries, photos, language = 'km', scope = 'both', customFileName } = params;
  const isEn = language === 'en';
  const resolved = resolveReportViewData(meta, language);
  const enRolesMap = isEn ? getReportEnglishRolesMap(meta) : undefined;
  const includeAttendance = scope === 'attendance' || scope === 'both';
  const includeReport = scope === 'report' || scope === 'both';

  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();

  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries);
  const cellFontName = isEn ? 'Calibri' : 'Khmer OS Siemreap';
  const orgSigDataUrl = meta.organizerSignature;

  if (includeAttendance) {
    const worksheet = workbook.addWorksheet(isEn ? 'Attendance List' : 'បញ្ជីវត្តមាន');

    worksheet.columns = [
      { key: 'no', width: 8 },
      { key: 'name', width: 28 },
      { key: 'gender', width: 12 },
      { key: 'role', width: 26 },
      { key: 'phone', width: 20 },
      { key: 'signature', width: 24 },
    ];

    worksheet.mergeCells('A1:F1');
    const titleCell = worksheet.getCell('A1');
    titleCell.value = resolved.linkedProgramTitle
      ? `${resolved.attendanceTitle} — ${resolved.linkedProgramTitle}`
      : resolved.attendanceTitle;
    titleCell.font = { name: cellFontName, size: 15, bold: true };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.getRow(1).height = 32;

    worksheet.mergeCells('A2:F2');
    const dateCell = worksheet.getCell('A2');
    dateCell.value = resolved.date;
    dateCell.font = { name: cellFontName, size: 11, color: { argb: 'FF475569' } };
    dateCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.getRow(2).height = 24;

    worksheet.getRow(3).height = 10;

    const headerRow = worksheet.getRow(4);
    headerRow.values = isEn
      ? ['No.', 'Full Name', 'Gender', 'Role / Occupation', 'Phone', 'Signature']
      : ['ល.រ', 'ឈ្មោះ', 'ភេទ', 'តួនាទី ឬមុខរបរ', 'លេខទូរស័ព្ទ', 'ហត្ថលេខា'];
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { name: cellFontName, size: 11, bold: true };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };
    });

    entries.forEach((item, idx) => {
      const rowNumber = 5 + idx;
      const row = worksheet.getRow(rowNumber);
      row.height = 46;

      row.values = [
        idx + 1,
        item.fullName,
        getGenderDisplayLabel(item.gender, language),
        getLocalizedRoleLabel(item.role, language, enRolesMap),
        item.phone,
        '',
      ];

      row.eachCell((cell, colNumber) => {
        cell.font = {
          name: cellFontName,
          size: 11,
          bold: colNumber === 2,
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            colNumber === 1 || colNumber === 3 || colNumber === 5 || colNumber === 6
              ? 'center'
              : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF334155' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          bottom: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } },
        };
      });

      if (item.signature && item.signature.startsWith('data:image/png')) {
        const imageId = workbook.addImage({
          base64: item.signature,
          extension: 'png',
        });
        const sigHeight = 52;
        const sigWidth = Math.round(sigHeight * 2.5);
        worksheet.addImage(imageId, {
          tl: { col: 5.1, row: rowNumber - 0.92 },
          ext: { width: sigWidth, height: sigHeight },
        });
      }
    });

    const summaryRowNum = 5 + entries.length + 1;
    worksheet.mergeCells(`A${summaryRowNum}:F${summaryRowNum}`);
    const summaryCell = worksheet.getCell(`A${summaryRowNum}`);
    summaryCell.value = isEn
      ? `Total Participants: ${stats.total} (Male: ${stats.male}, Female: ${stats.female})`
      : `សរុបអ្នកចូលរួម៖ ${stats.total} នាក់ (ប្រុស៖ ${stats.male} នាក់, ស្រី៖ ${stats.female} នាក់)`;
    summaryCell.font = { name: cellFontName, size: 11, bold: true };
    summaryCell.alignment = { vertical: 'middle', horizontal: 'left' };
    worksheet.getRow(summaryRowNum).height = 26;

    let cursorRow = summaryRowNum + 2;

    if (roleSummaries.length > 0) {
      worksheet.mergeCells(`A${cursorRow}:E${cursorRow}`);
      const roleSectionTitle = worksheet.getCell(`A${cursorRow}`);
      roleSectionTitle.value = isEn
        ? 'Summary by Role & Occupation'
        : 'សរុបតាមតួនាទី និងមុខរបរ';
      roleSectionTitle.font = { name: cellFontName, size: 11, bold: true };
      worksheet.getRow(cursorRow).height = 24;
      cursorRow++;

      const rHeaderRow = worksheet.getRow(cursorRow);
      rHeaderRow.values = isEn
        ? ['No.', 'Role / Occupation', 'Total', 'Male', 'Female']
        : ['ល.រ', 'តួនាទី ឬមុខរបរ', 'ចំនួនសរុប', 'ប្រុស', 'ស្រី'];
      rHeaderRow.height = 24;
      for (let col = 1; col <= 5; col++) {
        const cell = rHeaderRow.getCell(col);
        cell.font = { name: cellFontName, size: 10.5, bold: true };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F5F9' },
        };
        cell.alignment = { vertical: 'middle', horizontal: col === 2 ? 'left' : 'center' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF334155' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          bottom: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } },
        };
      }
      cursorRow++;

      roleSummaries.forEach((r, idx) => {
        const row = worksheet.getRow(cursorRow);
        row.values = [idx + 1, getLocalizedRoleLabel(r.role, language, enRolesMap), r.total, r.male, r.female];
        row.height = 22;
        for (let col = 1; col <= 5; col++) {
          const cell = row.getCell(col);
          cell.font = {
            name: cellFontName,
            size: 10.5,
            bold: col === 3 || col === 5,
          };
          cell.alignment = { vertical: 'middle', horizontal: col === 2 ? 'left' : 'center' };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF334155' } },
            left: { style: 'thin', color: { argb: 'FF334155' } },
            bottom: { style: 'thin', color: { argb: 'FF334155' } },
            right: { style: 'thin', color: { argb: 'FF334155' } },
          };
        }
        cursorRow++;
      });

      cursorRow += 1;
    }

    let nextRow = cursorRow;
    worksheet.mergeCells(`D${nextRow}:F${nextRow}`);
    const orgHeaderCell = worksheet.getCell(`D${nextRow}`);
    orgHeaderCell.value = isEn
      ? resolved.organizerRole
        ? `Attendance Organizer (${resolved.organizerRole})`
        : 'Attendance Organizer'
      : resolved.organizerRole
        ? `អ្នករៀបចំបញ្ជីវត្តមាន (${resolved.organizerRole})`
        : 'អ្នករៀបចំបញ្ជីវត្តមាន';
    orgHeaderCell.font = { name: cellFontName, size: 11, bold: true };
    orgHeaderCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.getRow(nextRow).height = 22;

    nextRow++;
    worksheet.getRow(nextRow).height = 56;
    if (orgSigDataUrl && orgSigDataUrl.startsWith('data:image/png')) {
      const orgImgId = workbook.addImage({
        base64: orgSigDataUrl,
        extension: 'png',
      });
      worksheet.addImage(orgImgId, {
        tl: { col: 4.05, row: nextRow - 0.92 },
        ext: { width: 150, height: 60 },
      });
    }

    nextRow++;
    worksheet.mergeCells(`D${nextRow}:F${nextRow}`);
    const orgNameCell = worksheet.getCell(`D${nextRow}`);
    orgNameCell.value =
      resolved.organizerName || (isEn ? 'Signature & Full Name' : 'ហត្ថលេខា និងឈ្មោះ');
    orgNameCell.font = { name: cellFontName, size: 11, bold: true };
    orgNameCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.getRow(nextRow).height = 22;
  }

  const hasStructured = hasStructuredReportContent(meta);

  if (includeReport && (scope === 'report' || hasStructured || photos.length > 0)) {
    const reportSheet = workbook.addWorksheet(
      isEn ? 'Report & Appendix' : 'របាយការណ៍ និងឧបសម្ព័ន្ធ'
    );
    reportSheet.columns = [{ width: 48 }, { width: 48 }];

    reportSheet.mergeCells('A1:B1');
    const rNation = reportSheet.getCell('A1');
    rNation.value = isEn
      ? 'KINGDOM OF CAMBODIA — NATION RELIGION KING'
      : 'ព្រះរាជាណាចក្រកម្ពុជា — ជាតិ សាសនា ព្រះមហាក្សត្រ';
    rNation.font = {
      name: isEn ? 'Times New Roman' : 'Khmer OS Muol Light',
      size: 12,
      bold: true,
    };
    rNation.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(1).height = 28;

    reportSheet.mergeCells('A2:B2');
    const rTitle = reportSheet.getCell('A2');
    rTitle.value = isEn ? `REPORT: ${resolved.title}` : `របាយការណ៍៖ ${resolved.title}`;
    rTitle.font = { name: cellFontName, size: 13, bold: true };
    rTitle.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    reportSheet.getRow(2).height = 30;

    let rCursor = 4;
    const appendTextBlock = (heading: string, body: string) => {
      if (!body.trim()) return;
      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const hCell = reportSheet.getCell(`A${rCursor}`);
      hCell.value = heading;
      hCell.font = { name: cellFontName, size: 11, bold: true };
      reportSheet.getRow(rCursor).height = 22;
      rCursor++;

      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const bCell = reportSheet.getCell(`A${rCursor}`);
      bCell.value = body.trim();
      bCell.font = { name: cellFontName, size: 10.5 };
      bCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      const lineCount = Math.max(
        2,
        Math.ceil(body.trim().length / 80) + (body.trim().split('\n').length - 1)
      );
      reportSheet.getRow(rCursor).height = lineCount * 19;
      rCursor += 2;
    };

    if (resolved.institutionLines.length > 0) {
      appendTextBlock(
        isEn ? 'Institutional Header' : 'ក្បាលលិខិតស្ថាប័ន',
        resolved.institutionLines.join('\n')
      );
    }
    if (resolved.reportReference) {
      appendTextBlock(isEn ? 'Reference:' : 'យោង៖', resolved.reportReference);
    }
    if (resolved.reportIntro) {
      appendTextBlock(isEn ? 'Introduction' : 'សេចក្តីផ្តើម', resolved.reportIntro);
    } else if (resolved.meetingReport && !resolved.reportObjectives) {
      appendTextBlock(
        isEn ? 'Meeting Summary' : 'ខ្លឹមសាររបាយការណ៍សង្ខេប',
        resolved.meetingReport
      );
    }

    const secNums = computeReportSectionNumbers(resolved, language);

    if (secNums.objectives) {
      appendTextBlock(
        `${secNums.objectives}. ${isEn ? 'Objectives' : 'គោលបំណង'}`,
        resolved.reportObjectives
      );
    }

    if (roleSummaries.length > 0) {
      const compLines = roleSummaries
        .map((r) =>
          isEn
            ? `− ${getLocalizedRoleLabel(r.role, language, enRolesMap)}: Total ${r.total} (Female ${r.female})`
            : `− ${r.role} : សរុប ${toKhmerDigits(r.total)} នាក់ (ស្រី ${toKhmerDigits(r.female)} នាក់)`
        )
        .concat(
          isEn
            ? `Grand Total: ${stats.total} participants (Female ${stats.female})`
            : `សរុបរួម : ${toKhmerDigits(stats.total)} នាក់ (ស្រី ${toKhmerDigits(stats.female)} នាក់)`
        )
        .join('\n');
      appendTextBlock(
        `${secNums.composition}. ${isEn ? 'Participant Composition' : 'សមាសភាពចូលរួម'}`,
        compLines
      );
    }

    if (secNums.process) {
      appendTextBlock(
        `${secNums.process}. ${isEn ? 'Workshop / Meeting Process' : 'ដំណើរការនៃសិក្ខាសាលា / កិច្ចប្រជុំ'}`,
        resolved.reportProcess
      );
    }
    if (secNums.achievements && secNums.strengthsSub) {
      appendTextBlock(
        `${secNums.achievements}.${secNums.strengthsSub} ${isEn ? 'Strengths' : 'ចំណុចល្អ'}`,
        resolved.reportStrengths
      );
    }
    if (secNums.achievements && secNums.improvementsSub) {
      appendTextBlock(
        `${secNums.achievements}.${secNums.improvementsSub} ${isEn ? 'Areas for Improvement' : 'ចំណុចកែលម្អ'}`,
        resolved.reportImprovements
      );
    }
    if (secNums.challenges) {
      appendTextBlock(
        `${secNums.challenges}. ${isEn ? 'Challenges / Remaining Issues' : 'បញ្ហាប្រឈម/ចំណុចសេសសល់'}`,
        resolved.reportChallenges
      );
    }
    if (secNums.solutions) {
      appendTextBlock(
        `${secNums.solutions}. ${isEn ? 'Solutions' : 'ដំណោះស្រាយ'}`,
        resolved.reportSolutions
      );
    }
    if (secNums.suggestions) {
      appendTextBlock(
        `${secNums.suggestions}. ${isEn ? 'Suggestions' : 'សំណូមពរ'}`,
        resolved.reportSuggestions
      );
    }
    if (secNums.nextSteps) {
      appendTextBlock(
        `${secNums.nextSteps}. ${isEn ? 'Next Steps' : 'ជំហានបន្ទាប់'}`,
        resolved.reportNextSteps
      );
    }
    if (secNums.conclusion) {
      appendTextBlock(
        `${secNums.conclusion}. ${isEn ? 'Conclusion' : 'សេចក្តីសន្និដ្ឋាន'}`,
        resolved.reportConclusion
      );
    }

    if (photos.length > 0) {
      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const pHeader = reportSheet.getCell(`A${rCursor}`);
      pHeader.value = isEn
        ? 'Activity & Workshop Photographs Appendix:'
        : 'ឧបសម្ព័ន្ធរូបភាពសកម្មភាពដំណើរប្រជុំ៖';
      pHeader.font = { name: cellFontName, size: 11, bold: true };
      reportSheet.getRow(rCursor).height = 24;
      rCursor++;

      for (let i = 0; i < photos.length; i += 2) {
        const photoRow = reportSheet.getRow(rCursor);
        photoRow.height = 175;
        const captionRow = reportSheet.getRow(rCursor + 1);
        captionRow.height = 24;

        const p1 = photos[i];
        const imgId1 = workbook.addImage({ base64: p1.dataUrl, extension: 'png' });
        reportSheet.addImage(imgId1, {
          tl: { col: 0.1, row: rCursor - 0.9 },
          ext: { width: 290, height: 215 },
        });
        const cap1 = captionRow.getCell(1);
        cap1.value = p1.caption || (isEn ? `Photo ${i + 1}` : `រូបភាពទី ${i + 1}`);
        cap1.font = { name: cellFontName, size: 10, italic: true };
        cap1.alignment = { vertical: 'middle', horizontal: 'center' };

        if (photos[i + 1]) {
          const p2 = photos[i + 1];
          const imgId2 = workbook.addImage({ base64: p2.dataUrl, extension: 'png' });
          reportSheet.addImage(imgId2, {
            tl: { col: 1.1, row: rCursor - 0.9 },
            ext: { width: 290, height: 215 },
          });
          const cap2 = captionRow.getCell(2);
          cap2.value = p2.caption || (isEn ? `Photo ${i + 2}` : `រូបភាពទី ${i + 2}`);
          cap2.font = { name: cellFontName, size: 10, italic: true };
          cap2.alignment = { vertical: 'middle', horizontal: 'center' };
        }

        rCursor += 3;
      }
    }

    rCursor += 1;
    const approvalCell = reportSheet.getCell(`A${rCursor}`);
    approvalCell.value = isEn
      ? `Seen and Approved\n${resolved.reportApprovalTitle}`
      : `បានឃើញ និងឯកភាព\n${resolved.reportApprovalTitle}`;
    approvalCell.font = { name: cellFontName, size: 11, bold: true };
    approvalCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

    const rOrgHeader = reportSheet.getCell(`B${rCursor}`);
    rOrgHeader.value = resolved.reportReporterLabel;
    rOrgHeader.font = { name: cellFontName, size: 11, bold: true };
    rOrgHeader.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(rCursor).height = 34;

    rCursor++;
    reportSheet.getRow(rCursor).height = 56;
    if (orgSigDataUrl && orgSigDataUrl.startsWith('data:image/png')) {
      const rOrgImgId = workbook.addImage({
        base64: orgSigDataUrl,
        extension: 'png',
      });
      reportSheet.addImage(rOrgImgId, {
        tl: { col: 1.2, row: rCursor - 0.92 },
        ext: { width: 150, height: 60 },
      });
    }

    rCursor++;
    const rOrgName = reportSheet.getCell(`B${rCursor}`);
    rOrgName.value =
      resolved.organizerName || (isEn ? 'Signature & Full Name' : 'ហត្ថលេខា និងឈ្មោះ');
    rOrgName.font = { name: cellFontName, size: 11, bold: true };
    rOrgName.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(rCursor).height = 22;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const baseFileName = sanitizeExportFileName(
    customFileName || buildDefaultExportFileName(meta, language, scope),
    isEn ? 'Attendance_List' : 'បញ្ជីវត្តមាន'
  );
  triggerDownload(blob, `${baseFileName}.xlsx`);
}

export function exportAttendanceToWord(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language?: AppLanguage;
  scope?: ExportScope;
  customFileName?: string;
}): void {
  const wordHtml = buildWordExportHtml(params);
  const blob = new Blob(['\ufeff', wordHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const lang = params.language || 'km';
  const scope = params.scope || 'both';
  const baseFileName = sanitizeExportFileName(
    params.customFileName || buildDefaultExportFileName(params.meta, lang, scope),
    lang === 'en' ? 'Attendance_Report' : 'បញ្ជីវត្តមាន'
  );
  triggerDownload(blob, `${baseFileName}.doc`);
}

function waitForImagesInContainer(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => {
          img.removeEventListener('load', done);
          img.removeEventListener('error', done);
          resolve();
        };
        img.addEventListener('load', done);
        img.addEventListener('error', done);
        window.setTimeout(done, 4000);
      });
    })
  ).then(() => undefined);
}

function collectPdfSectionGroups(rootClone: HTMLElement): HTMLElement[] {
  const groups: HTMLElement[] = [];

  const flushNodesIntoGroup = (nodes: Element[]) => {
    const meaningful = nodes.filter(
      (n) =>
        n instanceof HTMLElement &&
        (n.textContent?.trim() !== '' || Boolean(n.querySelector('img')))
    );
    if (meaningful.length === 0) return;
    const sheet = document.createElement('div');
    sheet.className = rootClone.className;
    sheet.classList.remove('border', 'border-slate-300', 'shadow-xs', 'mx-auto', 'p-6', 'sm:p-10');
    sheet.style.width = '794px';
    sheet.style.backgroundColor = '#ffffff';
    sheet.style.color = '#0f172a';
    sheet.style.padding = '8px 34px 12px 34px';
    sheet.style.boxSizing = 'border-box';
    for (const node of meaningful) {
      if (node instanceof HTMLElement) {
        node.classList.remove('border-t-2', 'border-dashed', 'border-slate-200', 'pt-6');
      }
      sheet.appendChild(node.cloneNode(true));
    }
    groups.push(sheet);
  };

  // Split recursively only at direct report-section / attendance-section .print-page-break markers
  const topBlocks = Array.from(rootClone.children);
  for (const block of topBlocks) {
    if (!(block instanceof HTMLElement)) continue;
    const pageBreakChildren = Array.from(block.querySelectorAll('.print-page-break')).filter(
      (el) => el !== block
    );
    if (pageBreakChildren.length === 0) {
      flushNodesIntoGroup([block]);
      continue;
    }

    // Separate nested page-break blocks (e.g., Photo Appendix, Standalone Matrix) from the main report block
    const extracted: HTMLElement[] = [];
    for (const pb of pageBreakChildren) {
      if (!(pb instanceof HTMLElement)) continue;
      pb.classList.remove('border-t-2', 'border-dashed', 'border-slate-200', 'pt-6');
      const clonePb = pb.cloneNode(true) as HTMLElement;
      extracted.push(clonePb);
      pb.remove();
    }
    flushNodesIntoGroup([block]);
    for (const ex of extracted) {
      flushNodesIntoGroup([ex]);
    }
  }

  return groups;
}

export async function exportReportToPdf(params: {
  element: HTMLElement;
  meta: SessionMeta;
  language?: AppLanguage;
  scope?: ExportScope;
  customFileName?: string;
}): Promise<void> {
  const { element, meta, language = 'km', scope = 'both', customFileName } = params;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ]);

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await document.fonts.ready;
  }

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-12000px';
  host.style.top = '0';
  host.style.width = '794px';
  host.style.backgroundColor = '#ffffff';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';

  const clonedRoot = element.cloneNode(true) as HTMLElement;
  const sectionSheets = collectPdfSectionGroups(clonedRoot);
  if (sectionSheets.length === 0) {
    throw new Error('No printable content found for PDF export');
  }

  sectionSheets.forEach((sheet) => host.appendChild(sheet));
  document.body.appendChild(host);

  try {
    await waitForImagesInContainer(host);
    // Allow browser layout to settle with webfonts before capture
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
    );

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = 210;
    const pageHeightMm = 297;
    const marginSideMm = 6;
    const marginTopMm = 10;
    const marginBottomMm = 10;
    const contentWidthMm = pageWidthMm - marginSideMm * 2;
    const contentHeightMm = pageHeightMm - marginTopMm - marginBottomMm;
    const captureScale = 2;

    let addedFirstPage = false;

    for (const sheet of sectionSheets) {
      const sheetRect = sheet.getBoundingClientRect();
      // Collect safe bottom break points (in CSS px from top of sheet) for rows/paragraphs/images
      const breakCandidatesCssPx: number[] = [];
      const atomicElements = sheet.querySelectorAll('tr, img, p, h1, h2, h3, .grid > div');
      atomicElements.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        const r = node.getBoundingClientRect();
        if (r.height > 0 && r.height < 260) {
          breakCandidatesCssPx.push(r.bottom - sheetRect.top);
        }
      });

      const canvas = await html2canvas(sheet, {
        scale: captureScale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        width: 794,
        windowWidth: 794,
      });

      if (canvas.width <= 0 || canvas.height <= 0) continue;

      const pxPerMm = canvas.width / contentWidthMm;
      const maxSliceHeightPx = Math.floor(contentHeightMm * pxPerMm);
      const cssToCanvasRatio = canvas.height / Math.max(1, sheetRect.height);
      const safeBreaksCanvasPx = breakCandidatesCssPx
        .map((y) => Math.round(y * cssToCanvasRatio))
        .filter((y) => y > 0 && y <= canvas.height)
        .sort((a, b) => a - b);

      let offsetY = 0;
      while (offsetY < canvas.height - 2) {
        const remaining = canvas.height - offsetY;
        let sliceHeight = Math.min(remaining, maxSliceHeightPx);

        if (remaining > maxSliceHeightPx) {
          const minTarget = offsetY + Math.floor(maxSliceHeightPx * 0.62);
          const maxTarget = offsetY + maxSliceHeightPx;
          let bestBreak = -1;
          for (let i = safeBreaksCanvasPx.length - 1; i >= 0; i--) {
            const candidate = safeBreaksCanvasPx[i];
            if (candidate <= maxTarget && candidate >= minTarget) {
              bestBreak = candidate;
              break;
            }
          }
          if (bestBreak > offsetY) {
            sliceHeight = bestBreak - offsetY;
          }
        }

        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeight;
        const sliceCtx = sliceCanvas.getContext('2d');
        if (!sliceCtx) break;
        sliceCtx.fillStyle = '#ffffff';
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sliceCtx.drawImage(
          canvas,
          0,
          offsetY,
          canvas.width,
          sliceHeight,
          0,
          0,
          sliceCanvas.width,
          sliceHeight
        );

        const imgData = sliceCanvas.toDataURL('image/jpeg', 0.93);
        const renderHeightMm = sliceHeight / pxPerMm;

        if (addedFirstPage) {
          pdf.addPage('a4', 'portrait');
        } else {
          addedFirstPage = true;
        }
        pdf.addImage(imgData, 'JPEG', marginSideMm, marginTopMm, contentWidthMm, renderHeightMm);

        offsetY += sliceHeight;
      }
    }

    const baseFileName = sanitizeExportFileName(
      customFileName || buildDefaultExportFileName(meta, language, scope),
      language === 'en' ? 'Attendance_Report' : 'បញ្ជីវត្តមាន'
    );
    pdf.save(`${baseFileName}.pdf`);
  } finally {
    document.body.removeChild(host);
  }
}
