import type { AppendixPhoto, AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  buildWordExportHtml,
  calculateAttendanceStats,
  calculateRoleSummaries,
  getFileDateSuffix,
} from './attendanceLogic';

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
}): Promise<void> {
  const { meta, entries, photos } = params;
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('បញ្ជីវត្តមាន');

  const stats = calculateAttendanceStats(entries);
  const roleSummaries = calculateRoleSummaries(entries);
  const title = meta.title || 'បញ្ជីវត្តមាន';
  const dateStr = meta.date || '';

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
  titleCell.value = title;
  titleCell.font = { name: 'Khmer OS Siemreap', size: 15, bold: true };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.getRow(1).height = 32;

  worksheet.mergeCells('A2:F2');
  const dateCell = worksheet.getCell('A2');
  dateCell.value = dateStr;
  dateCell.font = { name: 'Khmer OS Siemreap', size: 11, color: { argb: 'FF475569' } };
  dateCell.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.getRow(2).height = 24;

  worksheet.getRow(3).height = 10;

  const headerRow = worksheet.getRow(4);
  headerRow.values = ['ល.រ', 'ឈ្មោះ', 'ភេទ', 'តួនាទី ឬមុខរបរ', 'លេខទូរស័ព្ទ', 'ហត្ថលេខា'];
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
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

    row.values = [idx + 1, item.fullName, item.gender, item.role, item.phone, ''];

    row.eachCell((cell, colNumber) => {
      cell.font = {
        name: 'Khmer OS Siemreap',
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
  summaryCell.value = `សរុបអ្នកចូលរួម៖ ${stats.total} នាក់ (ប្រុស៖ ${stats.male} នាក់, ស្រី៖ ${stats.female} នាក់)`;
  summaryCell.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
  summaryCell.alignment = { vertical: 'middle', horizontal: 'left' };
  worksheet.getRow(summaryRowNum).height = 26;

  let cursorRow = summaryRowNum + 2;

  // Role & Occupation Summary Table (specifying female counts)
  if (roleSummaries.length > 0) {
    worksheet.mergeCells(`A${cursorRow}:E${cursorRow}`);
    const roleSectionTitle = worksheet.getCell(`A${cursorRow}`);
    roleSectionTitle.value = 'សរុបតាមតួនាទី និងមុខរបរ';
    roleSectionTitle.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
    worksheet.getRow(cursorRow).height = 24;
    cursorRow++;

    const rHeaderRow = worksheet.getRow(cursorRow);
    rHeaderRow.values = ['ល.រ', 'តួនាទី ឬមុខរបរ', 'ចំនួនសរុប', 'ប្រុស', 'ស្រី'];
    rHeaderRow.height = 24;
    for (let col = 1; col <= 5; col++) {
      const cell = rHeaderRow.getCell(col);
      cell.font = { name: 'Khmer OS Siemreap', size: 10.5, bold: true };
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
      row.values = [idx + 1, r.role, r.total, r.male, r.female];
      row.height = 22;
      for (let col = 1; col <= 5; col++) {
        const cell = row.getCell(col);
        cell.font = {
          name: 'Khmer OS Siemreap',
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

  const orgName = meta.organizerName.trim();
  const orgRole = meta.organizerRole.trim();
  const orgSigDataUrl = meta.organizerSignature;

  let nextRow = cursorRow;
  worksheet.mergeCells(`D${nextRow}:F${nextRow}`);
  const orgHeaderCell = worksheet.getCell(`D${nextRow}`);
  orgHeaderCell.value = orgRole ? `អ្នករៀបចំបញ្ជីវត្តមាន (${orgRole})` : 'អ្នករៀបចំបញ្ជីវត្តមាន';
  orgHeaderCell.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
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
  orgNameCell.value = orgName || 'ហត្ថលេខា និងឈ្មោះ';
  orgNameCell.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
  orgNameCell.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.getRow(nextRow).height = 22;

  const reportText = meta.meetingReport.trim();
  if (reportText || photos.length > 0) {
    const reportSheet = workbook.addWorksheet('របាយការណ៍ និងឧបសម្ព័ន្ធ');
    reportSheet.columns = [{ width: 45 }, { width: 45 }];

    reportSheet.mergeCells('A1:B1');
    const rTitle = reportSheet.getCell('A1');
    rTitle.value = 'របាយការណ៍សង្ខេប និងឧបសម្ព័ន្ធរូបភាពដំណើរប្រជុំ';
    rTitle.font = { name: 'Khmer OS Siemreap', size: 14, bold: true };
    rTitle.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(1).height = 30;

    let rCursor = 3;
    if (reportText) {
      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const rSub = reportSheet.getCell(`A${rCursor}`);
      rSub.value = '១. ខ្លឹមសាររបាយការណ៍សង្ខេប៖';
      rSub.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
      reportSheet.getRow(rCursor).height = 24;

      rCursor++;
      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const rBody = reportSheet.getCell(`A${rCursor}`);
      rBody.value = reportText;
      rBody.font = { name: 'Khmer OS Siemreap', size: 11 };
      rBody.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      const lineCount = Math.max(
        3,
        Math.ceil(reportText.length / 75) + (reportText.split('\n').length - 1)
      );
      reportSheet.getRow(rCursor).height = lineCount * 20;
      rCursor += 2;
    }

    if (photos.length > 0) {
      reportSheet.mergeCells(`A${rCursor}:B${rCursor}`);
      const pHeader = reportSheet.getCell(`A${rCursor}`);
      pHeader.value = '២. ឧបសម្ព័ន្ធរូបភាពសកម្មភាពដំណើរប្រជុំ៖';
      pHeader.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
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
        cap1.value = p1.caption || `រូបភាពទី ${i + 1}`;
        cap1.font = { name: 'Khmer OS Siemreap', size: 10, italic: true };
        cap1.alignment = { vertical: 'middle', horizontal: 'center' };

        if (photos[i + 1]) {
          const p2 = photos[i + 1];
          const imgId2 = workbook.addImage({ base64: p2.dataUrl, extension: 'png' });
          reportSheet.addImage(imgId2, {
            tl: { col: 1.1, row: rCursor - 0.9 },
            ext: { width: 290, height: 215 },
          });
          const cap2 = captionRow.getCell(2);
          cap2.value = p2.caption || `រូបភាពទី ${i + 2}`;
          cap2.font = { name: 'Khmer OS Siemreap', size: 10, italic: true };
          cap2.alignment = { vertical: 'middle', horizontal: 'center' };
        }

        rCursor += 3;
      }
    }

    rCursor += 1;
    reportSheet.mergeCells(`B${rCursor}:B${rCursor}`);
    const rOrgHeader = reportSheet.getCell(`B${rCursor}`);
    rOrgHeader.value = orgRole ? `អ្នករៀបចំបញ្ជីវត្តមាន (${orgRole})` : 'អ្នករៀបចំបញ្ជីវត្តមាន';
    rOrgHeader.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
    rOrgHeader.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(rCursor).height = 22;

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
    reportSheet.mergeCells(`B${rCursor}:B${rCursor}`);
    const rOrgName = reportSheet.getCell(`B${rCursor}`);
    rOrgName.value = orgName || 'ហត្ថលេខា និងឈ្មោះ';
    rOrgName.font = { name: 'Khmer OS Siemreap', size: 11, bold: true };
    rOrgName.alignment = { vertical: 'middle', horizontal: 'center' };
    reportSheet.getRow(rCursor).height = 22;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `បញ្ជីវត្តមាន_${getFileDateSuffix()}.xlsx`);
}

export function exportAttendanceToWord(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
}): void {
  const wordHtml = buildWordExportHtml(params);
  const blob = new Blob(['\ufeff', wordHtml], {
    type: 'application/msword;charset=utf-8',
  });
  triggerDownload(blob, `បញ្ជីវត្តមាន_${getFileDateSuffix()}.doc`);
}
