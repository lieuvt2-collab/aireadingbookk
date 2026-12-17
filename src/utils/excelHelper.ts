import { strFromU8, unzipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile, { type Row as WriteExcelRow } from 'write-excel-file/browser';
import type { BookShelfId } from '../data/bookWorldData';
import type { StudentGender } from '../types/passport';

export const MAX_EXCEL_FILE_BYTES = 25 * 1024 * 1024; // 25 MB (accommodates embedded book covers)
export const MAX_IMPORT_ROWS = 5000;

export interface ParsedSpreadsheetSheet {
  name: string;
  /** Cleaned non-empty rows for display & parsing */
  rows: string[][];
  /** Parallel array: original 0-based Excel row index for each entry in `rows` */
  rowExcelIndices: number[];
  /** Embedded images keyed by original 0-based Excel row index */
  embeddedImagesByExcelRow: Record<number, Blob>;
  /** Embedded hyperlinks keyed by `${excelRow}:${colIdx}` */
  hyperlinksByCell: Record<string, string>;
}

export interface ParsedSpreadsheetFile {
  fileName: string;
  fileType: 'xlsx' | 'csv';
  sheets: ParsedSpreadsheetSheet[];
}

export interface ParsedExcelStudent {
  citizenId: string;
  fullName: string;
  className: string;
  schoolYear?: string;
  gender?: StudentGender;
  nickname?: string;
  favoriteGenre?: string;
}

export interface ParsedExcelBook {
  title: string;
  author: string;
  publisher?: string;
  year?: string;
  pages?: string;
  genre?: string;
  summary?: string;
  shelfId?: BookShelfId;
  /** Safe external cover URL from a cell (e.g., https://... or converted Google Drive link) */
  coverImageUrl?: string;
  /** Embedded image extracted directly from the .xlsx row */
  coverImageBlob?: Blob;
}

export interface RankingExcelRow {
  rank: number;
  citizenId: string;
  fullName: string;
  className: string;
  nickname: string;
  schoolYear: string;
  totalBooks: number;
  avgQuizScore: number;
  avgBookRating: number;
  status: string;
  bookTitles: string;
}

function stripVietnameseTones(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCellValue(raw: unknown, maxLen = 12000): string {
  if (raw === null || raw === undefined) return '';
  let text: string;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const d = String(raw.getDate()).padStart(2, '0');
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    text = `${d}/${m}/${raw.getFullYear()}`;
  } else {
    text = String(raw);
  }
  // Preserve line breaks (\n) verbatim for summaries while removing unsafe control chars
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return normalized.length > maxLen ? normalized.slice(0, maxLen) : normalized;
}

export function neutralizeFormulaInjection(text: string): string {
  if (!text) return '';
  const trimmedStart = text.replace(/^[\s\uFEFF]+/, '');
  if (/^[=+\-@\t\r]/.test(trimmedStart)) {
    return `'${text}`;
  }
  return text;
}

/**
 * Validates an external cover image URL from spreadsheet cells.
 * Only permits http:/https: URLs (blocking javascript:, data:, etc.) and
 * converts Google Drive share links into directly displayable image URLs.
 */
export function sanitizeCoverUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return undefined;
  }

  // Convert Google Drive share links to direct thumbnail endpoint
  if (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com') {
    const filePathMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    const driveId = filePathMatch?.[1] || idParam;
    if (driveId) {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w800`;
    }
  }

  return parsed.toString();
}

function detectSafeImageMime(bytes: Uint8Array, filePath: string): string | null {
  if (bytes.length < 4) return null;
  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: 47 49 46 38
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  // BMP: 42 4D
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }
  // Never allow SVG or unknown binary payloads from untrusted spreadsheets
  const ext = filePath.toLowerCase();
  if (ext.endsWith('.jpg') || ext.endsWith('.jpeg')) return 'image/jpeg';
  if (ext.endsWith('.png')) return 'image/png';
  return null;
}

function resolveZipPath(baseFile: string, relativeTarget: string): string {
  const cleanTarget = relativeTarget.replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) {
    return cleanTarget.replace(/^\/+/, '');
  }
  const baseParts = baseFile.split('/').slice(0, -1);
  const relParts = cleanTarget.split('/');
  const out = [...baseParts];
  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function getZipEntry(files: Record<string, Uint8Array>, targetPath: string): Uint8Array | undefined {
  const norm = targetPath.replace(/^\/+/, '');
  if (files[norm]) return files[norm];
  const lower = norm.toLowerCase();
  for (const [k, v] of Object.entries(files)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function parseXmlDoc(xmlBytes: Uint8Array | undefined): Document | null {
  if (!xmlBytes || typeof DOMParser === 'undefined') return null;
  try {
    const xmlStr = strFromU8(xmlBytes);
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) return null;
    return doc;
  } catch {
    return null;
  }
}

function parseRelationships(
  files: Record<string, Uint8Array>,
  sourceFilePath: string
): Map<string, string> {
  const map = new Map<string, string>();
  const parts = sourceFilePath.split('/');
  const fileName = parts.pop() ?? '';
  const relsPath = [...parts, '_rels', `${fileName}.rels`].filter(Boolean).join('/');
  const doc = parseXmlDoc(getZipEntry(files, relsPath));
  if (!doc) return map;

  const relNodes = doc.getElementsByTagNameNS('*', 'Relationship');
  const fallbackNodes = relNodes.length > 0 ? relNodes : doc.getElementsByTagName('Relationship');
  for (let i = 0; i < fallbackNodes.length; i += 1) {
    const el = fallbackNodes[i];
    const id = el.getAttribute('Id');
    const target = el.getAttribute('Target');
    const targetMode = el.getAttribute('TargetMode');
    if (id && target) {
      map.set(
        id,
        targetMode?.toLowerCase() === 'external'
          ? target
          : resolveZipPath(sourceFilePath, target)
      );
    }
  }
  return map;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function parseCellRef(ref: string): { row0: number; col0: number } | null {
  const match = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;
  return {
    col0: colLettersToIndex(match[1]),
    row0: Math.max(0, parseInt(match[2], 10) - 1),
  };
}

function getElementsByLocalName(parent: Document | Element, localName: string): Element[] {
  const nsNodes = parent.getElementsByTagNameNS('*', localName);
  if (nsNodes.length > 0) return Array.from(nsNodes);
  return Array.from(parent.getElementsByTagName(localName));
}

function getAttributeByLocalName(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i += 1) {
    const attr = el.attributes[i];
    if (attr.localName === localName || attr.name === localName || attr.name.endsWith(`:${localName}`)) {
      return attr.value;
    }
  }
  return null;
}

interface ExtractedWorkbookExtras {
  imagesBySheetName: Map<string, Record<number, Blob>>;
  imagesBySheetIndex: Map<number, Record<number, Blob>>;
  hyperlinksBySheetIndex: Map<number, Record<string, string>>;
}

/**
 * Extracts embedded book cover images and cell hyperlinks from an .xlsx archive:
 * 1) Standard Excel floating/cell-anchored drawings (xl/drawings/drawing*.xml)
 * 2) Excel 365 / Google Sheets "Place in Cell" images (xl/richData/* + vm attribute)
 * 3) WPS Office / Kingsoft =DISPIMG("ID_...", 1) cell images (xl/cellimages.xml)
 */
async function extractWorkbookExtrasFromXlsx(file: File): Promise<ExtractedWorkbookExtras> {
  const result: ExtractedWorkbookExtras = {
    imagesBySheetName: new Map(),
    imagesBySheetIndex: new Map(),
    hyperlinksBySheetIndex: new Map(),
  };

  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(buffer);

    const mediaBlobCache = new Map<string, Blob>();
    const getMediaBlob = (mediaPath: string): Blob | null => {
      const norm = mediaPath.replace(/^\/+/, '');
      if (mediaBlobCache.has(norm)) return mediaBlobCache.get(norm) ?? null;
      const bytes = getZipEntry(files, norm);
      if (!bytes) return null;
      const mime = detectSafeImageMime(bytes, norm);
      if (!mime) return null;
      // Copy into a standard ArrayBuffer to satisfy strict BlobPart typing
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: mime });
      mediaBlobCache.set(norm, blob);
      return blob;
    };

    // --- 1. Parse Excel 365 Place-in-Cell RichData image mapping (vm -> mediaPath) ---
    const vmIndexToMediaPath = new Map<number, string>();
    const richValueRelDoc = parseXmlDoc(getZipEntry(files, 'xl/richData/richValueRel.xml'));
    const richValueRels = parseRelationships(files, 'xl/richData/richValueRel.xml');
    if (richValueRelDoc && richValueRels.size > 0) {
      const relList: string[] = [];
      for (const relEl of getElementsByLocalName(richValueRelDoc, 'rel')) {
        const rId = getAttributeByLocalName(relEl, 'id');
        const target = rId ? richValueRels.get(rId) : undefined;
        relList.push(target ?? '');
      }

      const rvDoc = parseXmlDoc(getZipEntry(files, 'xl/richData/rdrichvalue.xml'));
      const rvIndexToMedia: (string | null)[] = [];
      if (rvDoc) {
        for (const rvEl of getElementsByLocalName(rvDoc, 'rv')) {
          const vEls = getElementsByLocalName(rvEl, 'v');
          let matchedPath: string | null = null;
          for (const vEl of vEls) {
            const num = parseInt((vEl.textContent ?? '').trim(), 10);
            if (Number.isFinite(num) && num >= 0 && num < relList.length && relList[num]) {
              matchedPath = relList[num];
              break;
            }
          }
          rvIndexToMedia.push(matchedPath);
        }
      }

      const metaDoc = parseXmlDoc(getZipEntry(files, 'xl/metadata.xml'));
      if (metaDoc && rvIndexToMedia.length > 0) {
        const valueMetadata = getElementsByLocalName(metaDoc, 'valueMetadata')[0];
        if (valueMetadata) {
          const bks = getElementsByLocalName(valueMetadata, 'bk');
          bks.forEach((bk, idx) => {
            const rc = getElementsByLocalName(bk, 'rc')[0];
            const vAttr = rc?.getAttribute('v');
            const rvIdx = vAttr ? parseInt(vAttr, 10) : idx;
            const mediaPath =
              Number.isFinite(rvIdx) && rvIdx >= 0 && rvIdx < rvIndexToMedia.length
                ? rvIndexToMedia[rvIdx]
                : null;
            if (mediaPath) {
              // Excel vm attribute is 1-based
              vmIndexToMediaPath.set(idx + 1, mediaPath);
            }
          });
        }
      }
    }

    // --- 2. Parse WPS / Kingsoft cellimages.xml (DISPIMG ID -> mediaPath) ---
    const wpsDispImgToMediaPath = new Map<string, string>();
    const cellImagesDoc = parseXmlDoc(getZipEntry(files, 'xl/cellimages.xml'));
    const cellImagesRels = parseRelationships(files, 'xl/cellimages.xml');
    if (cellImagesDoc && cellImagesRels.size > 0) {
      for (const cellImg of getElementsByLocalName(cellImagesDoc, 'cellImage')) {
        const cNvPr = getElementsByLocalName(cellImg, 'cNvPr')[0];
        const blip = getElementsByLocalName(cellImg, 'blip')[0];
        const name = cNvPr?.getAttribute('name')?.trim();
        const embedId = blip ? getAttributeByLocalName(blip, 'embed') : null;
        const target = embedId ? cellImagesRels.get(embedId) : undefined;
        if (name && target) {
          wpsDispImgToMediaPath.set(name, target);
        }
      }
    }

    // --- 3. Resolve sheets from workbook.xml ---
    const wbDoc = parseXmlDoc(getZipEntry(files, 'xl/workbook.xml'));
    const wbRels = parseRelationships(files, 'xl/workbook.xml');
    if (!wbDoc) return result;

    const sheetEls = getElementsByLocalName(wbDoc, 'sheet');
    sheetEls.forEach((sheetEl, sheetIndex) => {
      const sheetName = sheetEl.getAttribute('name') || `Sheet${sheetIndex + 1}`;
      const sheetRid = getAttributeByLocalName(sheetEl, 'id');
      const sheetPath = sheetRid ? wbRels.get(sheetRid) : undefined;
      if (!sheetPath) return;

      const rowImages: Record<number, Blob> = {};
      const cellLinks: Record<string, string> = {};
      const sheetRels = parseRelationships(files, sheetPath);
      const sheetDoc = parseXmlDoc(getZipEntry(files, sheetPath));

      if (sheetDoc) {
        // 3a. Hyperlinks on cells
        for (const hl of getElementsByLocalName(sheetDoc, 'hyperlink')) {
          const ref = hl.getAttribute('ref');
          const rId = getAttributeByLocalName(hl, 'id');
          const url = rId ? sheetRels.get(rId) : undefined;
          const pos = ref ? parseCellRef(ref.split(':')[0] ?? ref) : null;
          if (pos && url) {
            cellLinks[`${pos.row0}:${pos.col0}`] = url;
          }
        }

        // 3b. Excel 365 Place-in-Cell images (vm="...") & WPS DISPIMG formulas
        if (vmIndexToMediaPath.size > 0 || wpsDispImgToMediaPath.size > 0) {
          for (const cEl of getElementsByLocalName(sheetDoc, 'c')) {
            const ref = cEl.getAttribute('r');
            const pos = ref ? parseCellRef(ref) : null;
            if (!pos) continue;

            const vmAttr = cEl.getAttribute('vm');
            if (vmAttr && !rowImages[pos.row0]) {
              const vmNum = parseInt(vmAttr, 10);
              const mediaPath = vmIndexToMediaPath.get(vmNum);
              const blob = mediaPath ? getMediaBlob(mediaPath) : null;
              if (blob) rowImages[pos.row0] = blob;
            }

            if (wpsDispImgToMediaPath.size > 0 && !rowImages[pos.row0]) {
              const fEl = getElementsByLocalName(cEl, 'f')[0];
              const formulaText = fEl?.textContent ?? '';
              const dispMatch = formulaText.match(/DISPIMG\s*\(\s*"([^"]+)"/i);
              if (dispMatch?.[1]) {
                const mediaPath = wpsDispImgToMediaPath.get(dispMatch[1]);
                const blob = mediaPath ? getMediaBlob(mediaPath) : null;
                if (blob) rowImages[pos.row0] = blob;
              }
            }
          }
        }

        // 3c. Standard Excel Drawings (floating / cell-anchored images)
        const drawingEls = getElementsByLocalName(sheetDoc, 'drawing');
        for (const drawingEl of drawingEls) {
          const drawRid = getAttributeByLocalName(drawingEl, 'id');
          const drawingPath = drawRid ? sheetRels.get(drawRid) : undefined;
          if (!drawingPath) continue;

          const drawingDoc = parseXmlDoc(getZipEntry(files, drawingPath));
          const drawingRels = parseRelationships(files, drawingPath);
          if (!drawingDoc) continue;

          const anchors = [
            ...getElementsByLocalName(drawingDoc, 'twoCellAnchor'),
            ...getElementsByLocalName(drawingDoc, 'oneCellAnchor'),
          ];

          for (const anchor of anchors) {
            const fromEl = getElementsByLocalName(anchor, 'from')[0];
            const toEl = getElementsByLocalName(anchor, 'to')[0];
            const blipEl = getElementsByLocalName(anchor, 'blip')[0];
            if (!fromEl || !blipEl) continue;

            const fromRowText = getElementsByLocalName(fromEl, 'row')[0]?.textContent;
            const fromRowOffText = getElementsByLocalName(fromEl, 'rowOff')[0]?.textContent;
            const toRowText = toEl ? getElementsByLocalName(toEl, 'row')[0]?.textContent : null;
            const toRowOffText = toEl
              ? getElementsByLocalName(toEl, 'rowOff')[0]?.textContent
              : null;

            const fromRow = fromRowText !== undefined && fromRowText !== null ? parseInt(fromRowText, 10) : NaN;
            if (!Number.isFinite(fromRow) || fromRow < 0) continue;

            let targetRow = fromRow;
            if (toRowText !== null && toRowText !== undefined) {
              const toRow = parseInt(toRowText, 10);
              const fromOff = parseInt(fromRowOffText ?? '0', 10) || 0;
              const toOff = parseInt(toRowOffText ?? '0', 10) || 0;
              // If user slightly overlapped the top edge into the previous row, assign to the primary row
              if (Number.isFinite(toRow) && toRow === fromRow + 1 && fromOff > 150000 && toOff > 150000) {
                targetRow = toRow;
              }
            }

            const embedId =
              getAttributeByLocalName(blipEl, 'embed') || getAttributeByLocalName(blipEl, 'link');
            const mediaPath = embedId ? drawingRels.get(embedId) : undefined;
            const blob = mediaPath ? getMediaBlob(mediaPath) : null;
            if (blob && !rowImages[targetRow]) {
              rowImages[targetRow] = blob;
            }
          }
        }
      }

      result.imagesBySheetName.set(sheetName, rowImages);
      result.imagesBySheetIndex.set(sheetIndex, rowImages);
      result.hyperlinksBySheetIndex.set(sheetIndex, cellLinks);
    });
  } catch {
    // Non-fatal: text parsing via read-excel-file still succeeds cleanly
  }

  return result;
}


function parseShelfCell(raw: string): BookShelfId | undefined {
  const norm = stripVietnameseTones(raw);
  if (!norm) return undefined;
  if (norm.includes('bac ho') || norm.includes('ho chi minh')) return 'bac-ho';
  if (norm.includes('to quoc') || norm.includes('bien dao') || norm.includes('lich su')) {
    return 'to-quoc';
  }
  if (norm.includes('thieu nhi') || norm.includes('nhi dong')) return 'thieu-nhi';
  if (norm.includes('tuoi teen') || norm.includes('teen') || norm.includes('ky nang')) {
    return 'tuoi-teen';
  }
  if (norm.includes('kinh dien') || norm.includes('van hoc kinh dien')) return 'kinh-dien';
  if (
    norm.includes('read') ||
    norm.includes('share') ||
    norm.includes('inspire') ||
    norm.includes('truyen cam hung')
  ) {
    return 'read-share-inspire';
  }
  return undefined;
}

function parseCsvRows(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  // Detect delimiter from first line outside quotes
  const firstLine = cleanText.split(/\r?\n/)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter =
    tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  for (let i = 0; i < cleanText.length && rows.length < MAX_IMPORT_ROWS + 10; i += 1) {
    const ch = cleanText[i];
    if (ch === '"') {
      if (inQuotes && cleanText[i + 1] === '"') {
        currentCell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      currentRow.push(cleanCellValue(currentCell));
      currentCell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && cleanText[i + 1] === '\n') i += 1;
      currentRow.push(cleanCellValue(currentCell));
      if (currentRow.some((c) => c.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(cleanCellValue(currentCell));
    if (currentRow.some((c) => c.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheetFile> {
  if (!file) {
    throw new Error('Vui lòng chọn một tệp Excel (.xlsx) hoặc CSV (.csv).');
  }
  if (file.size === 0) {
    throw new Error('Tệp tải lên đang trống (0 byte).');
  }
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    throw new Error(
      'Tệp vượt quá dung lượng tối đa 25MB. Vui lòng nén ảnh trong Excel hoặc tách nhỏ file trước khi tải lên.'
    );
  }

  const lowerName = file.name.toLowerCase();

  // Check magic bytes to guard against misnamed files or legacy binary .xls
  const headerSlice = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isLegacyOleXls =
    headerSlice.length >= 4 &&
    headerSlice[0] === 0xd0 &&
    headerSlice[1] === 0xcf &&
    headerSlice[2] === 0x11 &&
    headerSlice[3] === 0xe0;

  if (lowerName.endsWith('.xls') || isLegacyOleXls) {
    throw new Error(
      'Định dạng Excel đời cũ (.xls) không hỗ trợ trích xuất ảnh bìa trực tiếp. Hãy mở file trong Excel rồi chọn "Save As" sang định dạng Excel Workbook (.xlsx) và tải lên lại nhé!'
    );
  }

  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || file.type === 'text/csv') {
    const text = await file.text();
    const rows = parseCsvRows(text);
    if (rows.length === 0) {
      throw new Error('Tệp CSV không có dữ liệu hợp lệ.');
    }
    return {
      fileName: file.name,
      fileType: 'csv',
      sheets: [
        {
          name: 'Dữ liệu CSV',
          rows,
          rowExcelIndices: rows.map((_, i) => i),
          embeddedImagesByExcelRow: {},
          hyperlinksByCell: {},
        },
      ],
    };
  }

  if (!lowerName.endsWith('.xlsx')) {
    throw new Error('Chỉ hỗ trợ tệp Excel (.xlsx) hoặc tệp bảng tính (.csv).');
  }

  const isZipPk = headerSlice.length >= 2 && headerSlice[0] === 0x50 && headerSlice[1] === 0x4b;
  if (!isZipPk) {
    throw new Error('Tệp .xlsx không đúng cấu trúc Excel chuẩn hoặc bị hỏng.');
  }

  try {
    const [parsedSheets, extras] = await Promise.all([
      readXlsxFile(file),
      extractWorkbookExtrasFromXlsx(file),
    ]);

    const sheets: ParsedSpreadsheetSheet[] = parsedSheets
      .map((sh, sheetIdx) => {
        const sheetName = cleanCellValue(sh.sheet, 60) || `Sheet ${sheetIdx + 1}`;
        const embeddedImagesByExcelRow =
          extras.imagesBySheetName.get(sh.sheet) ??
          extras.imagesBySheetIndex.get(sheetIdx) ??
          {};
        const hyperlinksByCell = extras.hyperlinksBySheetIndex.get(sheetIdx) ?? {};

        const rows: string[][] = [];
        const rowExcelIndices: number[] = [];

        const maxRowsToScan = Math.min(sh.data.length, MAX_IMPORT_ROWS + 20);
        for (let excelRowIdx = 0; excelRowIdx < maxRowsToScan; excelRowIdx += 1) {
          const rawRow = sh.data[excelRowIdx] ?? [];
          const cleanedRow = rawRow.map((cell) => cleanCellValue(cell));
          const hasText = cleanedRow.some((c) => c.length > 0);
          const hasImg = Boolean(embeddedImagesByExcelRow[excelRowIdx]);
          if (hasText || hasImg) {
            rows.push(cleanedRow);
            rowExcelIndices.push(excelRowIdx);
          }
        }

        return {
          name: sheetName,
          rows,
          rowExcelIndices,
          embeddedImagesByExcelRow,
          hyperlinksByCell,
        };
      })
      .filter((s) => s.rows.length > 0);

    if (sheets.length === 0) {
      throw new Error('File Excel không có dòng dữ liệu nào để nhập.');
    }

    return {
      fileName: file.name,
      fileType: 'xlsx',
      sheets,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('File Excel')) {
      throw err;
    }
    throw new Error(
      'Không thể đọc tệp Excel (.xlsx). Vui lòng kiểm tra xem file có đặt mật khẩu bảo vệ hay bị lỗi định dạng không.'
    );
  }
}

export function extractStudentsFromRows(rows: string[][]): {
  students: ParsedExcelStudent[];
  skippedRows: number;
  detectedColumns: string[];
} {
  if (rows.length === 0) {
    return { students: [], skippedRows: 0, detectedColumns: [] };
  }

  type StudentColKey = 'citizenId' | 'fullName' | 'className';

  const matchStudentHeader = (rawCell: string): StudentColKey | 'stt' | null => {
    const h = stripVietnameseTones(rawCell);
    if (!h) return null;
    if (h === 'stt' || h === 'so tt' || h === 'no' || h === 'no.' || h === '#') return 'stt';
    if (
      h.includes('roll number') ||
      h.includes('roll no') ||
      h.includes('rollno') ||
      h === 'roll' ||
      h.includes('student id') ||
      h.includes('student code') ||
      h.includes('ma hs') ||
      h.includes('ma hoc sinh') ||
      h.includes('ma so') ||
      h.includes('mshs') ||
      h.includes('ms hs') ||
      h.includes('mssv') ||
      h.includes('ma id') ||
      h.includes('ma chuan') ||
      h.includes('ma dinh danh') ||
      h.includes('citizen') ||
      h === 'id' ||
      h === 'ma'
    ) {
      return 'citizenId';
    }
    if (
      h.includes('ho va ten') ||
      h.includes('ho ten') ||
      h.includes('ho & ten') ||
      h.includes('ten hoc sinh') ||
      h.includes('student name') ||
      h.includes('full name') ||
      h.includes('fullname') ||
      h === 'name' ||
      h === 'hoc sinh' ||
      h === 'ten'
    ) {
      return 'fullName';
    }
    if (
      h === 'lop' ||
      h.includes('lop hoc') ||
      h.includes('ten lop') ||
      h.includes('khoi lop') ||
      h.includes('class') ||
      h.includes('homeroom')
    ) {
      return 'className';
    }
    return null;
  };

  let headerIdx = -1;
  let colMap: Partial<Record<StudentColKey, number>> = {};

  for (let r = 0; r < Math.min(rows.length, 25); r += 1) {
    const row = rows[r];
    const candidateMap: Partial<Record<StudentColKey, number>> = {};
    let hits = 0;
    row.forEach((cell, cIdx) => {
      const matched = matchStudentHeader(cell);
      if (matched && matched !== 'stt' && candidateMap[matched] === undefined) {
        candidateMap[matched] = cIdx;
        hits += 1;
      }
    });
    if (
      candidateMap.citizenId !== undefined &&
      candidateMap.fullName !== undefined &&
      candidateMap.className !== undefined
    ) {
      headerIdx = r;
      colMap = candidateMap;
      break;
    }
    if (candidateMap.citizenId !== undefined && candidateMap.fullName !== undefined) {
      headerIdx = r;
      colMap = candidateMap;
      break;
    }
    if (hits >= 2 && headerIdx === -1) {
      headerIdx = r;
      colMap = candidateMap;
    }
  }

  let startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  const detectedColumns: string[] = [];

  if (headerIdx === -1) {
    const firstRow = rows[0] ?? [];
    const looksLikeStt =
      firstRow.length >= 4 &&
      /^\d+$/.test((firstRow[0] ?? '').trim()) &&
      !/^\d+$/.test((firstRow[2] ?? '').trim());
    const offset = looksLikeStt ? 1 : 0;
    colMap = {
      citizenId: offset,
      fullName: offset + 1,
      className: offset + 2,
    };
    detectedColumns.push('Mã HS', 'Họ và tên', 'Lớp');
    startRow = 0;
  } else {
    if (colMap.citizenId !== undefined) detectedColumns.push('Mã HS (Roll number)');
    if (colMap.fullName !== undefined) detectedColumns.push('Họ và tên (Full name)');
    if (colMap.className !== undefined) detectedColumns.push('Lớp');
  }

  const students: ParsedExcelStudent[] = [];
  let skippedRows = 0;

  for (let i = startRow; i < rows.length && students.length < MAX_IMPORT_ROWS; i += 1) {
    const row = rows[i];
    const citizenId = (colMap.citizenId !== undefined ? row[colMap.citizenId] : '')?.trim() ?? '';
    const fullName = (colMap.fullName !== undefined ? row[colMap.fullName] : '')?.trim() ?? '';
    const className = (colMap.className !== undefined ? row[colMap.className] : '')?.trim() ?? '';

    if (!citizenId || !fullName) {
      skippedRows += 1;
      continue;
    }

    const normId = stripVietnameseTones(citizenId);
    if (
      normId === 'ma' ||
      normId === 'ma hs' ||
      normId === 'ma hoc sinh' ||
      normId === 'ma id' ||
      normId === 'mshs' ||
      normId === 'ms hs' ||
      normId === 'roll' ||
      normId === 'roll number' ||
      normId === 'roll no' ||
      normId === 'rollno' ||
      normId === 'student id' ||
      normId === 'student code' ||
      normId === 'id' ||
      normId.includes('citizen id')
    ) {
      skippedRows += 1;
      continue;
    }

    students.push({
      citizenId: citizenId.slice(0, 40),
      fullName: fullName.slice(0, 100),
      className: (className || 'FSC').slice(0, 32),
    });
  }

  return { students, skippedRows, detectedColumns };
}

export function extractBooksFromSheet(sheet: ParsedSpreadsheetSheet): {
  books: ParsedExcelBook[];
  skippedRows: number;
  detectedColumns: string[];
  embeddedCoverCount: number;
  urlCoverCount: number;
} {
  const { rows, rowExcelIndices, embeddedImagesByExcelRow, hyperlinksByCell } = sheet;
  if (rows.length === 0) {
    return {
      books: [],
      skippedRows: 0,
      detectedColumns: [],
      embeddedCoverCount: 0,
      urlCoverCount: 0,
    };
  }

  type BookColKey =
    | 'title'
    | 'author'
    | 'publisher'
    | 'year'
    | 'pages'
    | 'genre'
    | 'summary'
    | 'shelf'
    | 'cover';

  const matchBookHeader = (rawCell: string): BookColKey | 'stt' | null => {
    const h = stripVietnameseTones(rawCell);
    if (!h) return null;
    if (h === 'stt' || h === 'so tt' || h === 'no' || h === '#') return 'stt';
    if (
      h.includes('anh bia') ||
      h.includes('bia sach') ||
      h === 'bia' ||
      h.includes('hinh anh') ||
      h.includes('hinh bia') ||
      h.includes('link anh') ||
      h.includes('link bia') ||
      h.includes('cover') ||
      h === 'image' ||
      h === 'img' ||
      h === 'anh'
    ) {
      return 'cover';
    }
    if (
      h.includes('ten sach') ||
      h.includes('tua sach') ||
      h.includes('nhan de') ||
      h.includes('tac pham') ||
      h === 'title' ||
      h === 'book' ||
      h === 'sach'
    ) {
      return 'title';
    }
    if (h.includes('tac gia') || h.includes('author')) return 'author';
    if (h.includes('nha xuat ban') || h === 'nxb' || h.includes('publisher')) return 'publisher';
    if (h.includes('nam xb') || h.includes('nam xuat ban') || h === 'nam' || h === 'year') {
      return 'year';
    }
    if (h.includes('so trang') || h === 'trang' || h.includes('pages')) return 'pages';
    if (h.includes('the loai') || h.includes('chu de') || h.includes('genre') || h.includes('category')) {
      return 'genre';
    }
    if (
      h.includes('tom tat') ||
      h.includes('mo ta') ||
      h.includes('gioi thieu') ||
      h.includes('noi dung') ||
      h.includes('cam nhan') ||
      h.includes('review') ||
      h.includes('summary') ||
      h.includes('description') ||
      h.includes('synopsis')
    ) {
      return 'summary';
    }
    if (h.includes('tu sach') || h.includes('ke sach') || h.includes('shelf')) return 'shelf';
    return null;
  };

  let headerIdx = -1;
  let colMap: Partial<Record<BookColKey, number>> = {};

  for (let r = 0; r < Math.min(rows.length, 6); r += 1) {
    const row = rows[r];
    const candidateMap: Partial<Record<BookColKey, number>> = {};
    let hits = 0;
    row.forEach((cell, cIdx) => {
      const matched = matchBookHeader(cell);
      if (matched && matched !== 'stt' && candidateMap[matched] === undefined) {
        candidateMap[matched] = cIdx;
        hits += 1;
      }
    });
    if (candidateMap.title !== undefined && hits >= 1) {
      headerIdx = r;
      colMap = candidateMap;
      break;
    }
  }

  let startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  const detectedColumns: string[] = [];

  if (headerIdx === -1) {
    const firstRow = rows[0] ?? [];
    const looksLikeStt = firstRow.length >= 2 && /^\d+$/.test(firstRow[0] ?? '');
    const offset = looksLikeStt ? 1 : 0;
    colMap = {
      title: offset,
      author: offset + 1,
      publisher: offset + 2,
      year: offset + 3,
      pages: offset + 4,
      genre: offset + 5,
      summary: offset + 6,
      cover: offset + 7,
    };
    detectedColumns.push('Tự nhận diện theo thứ tự cột: Tên sách · Tác giả · NXB · Tóm tắt · Ảnh bìa');
    startRow = 0;
  } else {
    if (colMap.title !== undefined) detectedColumns.push('Tên sách');
    if (colMap.author !== undefined) detectedColumns.push('Tác giả');
    if (colMap.publisher !== undefined) detectedColumns.push('NXB');
    if (colMap.year !== undefined) detectedColumns.push('Năm XB');
    if (colMap.pages !== undefined) detectedColumns.push('Số trang');
    if (colMap.genre !== undefined) detectedColumns.push('Thể loại');
    if (colMap.summary !== undefined) detectedColumns.push('Tóm tắt');
    if (colMap.cover !== undefined) detectedColumns.push('Ảnh bìa');
    if (colMap.shelf !== undefined) detectedColumns.push('Tủ sách');
  }

  const books: ParsedExcelBook[] = [];
  let skippedRows = 0;
  let embeddedCoverCount = 0;
  let urlCoverCount = 0;

  for (let i = startRow; i < rows.length && books.length < MAX_IMPORT_ROWS; i += 1) {
    const row = rows[i];
    const excelRowIdx = rowExcelIndices[i] ?? i;
    const rawTitle = (colMap.title !== undefined ? row[colMap.title] : '') ?? '';
    const title = rawTitle.replace(/^\d+\.\s*/, '').trim();
    if (!title) {
      skippedRows += 1;
      continue;
    }
    const normTitle = stripVietnameseTones(title);
    if (normTitle === 'ten sach' || normTitle === 'title' || normTitle === 'tua sach') {
      skippedRows += 1;
      continue;
    }

    const author = (colMap.author !== undefined ? row[colMap.author] : '')?.trim() || 'Nhiều tác giả';
    const publisher = (colMap.publisher !== undefined ? row[colMap.publisher] : '')?.trim() || undefined;
    const year = (colMap.year !== undefined ? row[colMap.year] : '')?.trim() || undefined;
    const pages = (colMap.pages !== undefined ? row[colMap.pages] : '')?.trim() || undefined;
    const genre = (colMap.genre !== undefined ? row[colMap.genre] : '')?.trim() || undefined;
    // Keep exact verbatim summary from the uploaded file (including paragraphs & line breaks)
    const summary = (colMap.summary !== undefined ? row[colMap.summary] : '')?.trim() || undefined;
    const shelfRaw = (colMap.shelf !== undefined ? row[colMap.shelf] : '')?.trim() ?? '';

    // 1. Check embedded cover image directly extracted from this Excel row
    const coverImageBlob = embeddedImagesByExcelRow[excelRowIdx];
    if (coverImageBlob) embeddedCoverCount += 1;

    // 2. Check Cover URL column (or cell hyperlink on Cover column)
    let coverImageUrl: string | undefined;
    if (colMap.cover !== undefined) {
      const cellText = row[colMap.cover] ?? '';
      const cellLink = hyperlinksByCell[`${excelRowIdx}:${colMap.cover}`] ?? '';
      coverImageUrl = sanitizeCoverUrl(cellText) || sanitizeCoverUrl(cellLink);
    }
    // Also check if any cell in the row is a direct image URL when no Cover column header was present
    if (!coverImageUrl && !coverImageBlob && colMap.cover === undefined) {
      for (let c = 0; c < row.length; c += 1) {
        const candidate = sanitizeCoverUrl(row[c] ?? '') || sanitizeCoverUrl(hyperlinksByCell[`${excelRowIdx}:${c}`] ?? '');
        if (
          candidate &&
          (/\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(candidate) ||
            candidate.includes('drive.google.com/thumbnail'))
        ) {
          coverImageUrl = candidate;
          break;
        }
      }
    }
    if (coverImageUrl && !coverImageBlob) urlCoverCount += 1;

    books.push({
      title: title.slice(0, 240),
      author: author.slice(0, 140),
      publisher: publisher?.slice(0, 140),
      year: year?.slice(0, 24),
      pages: pages?.slice(0, 32),
      genre: genre?.slice(0, 100),
      summary: summary?.slice(0, 12000),
      shelfId: parseShelfCell(shelfRaw),
      coverImageUrl,
      coverImageBlob,
    });
  }

  return { books, skippedRows, detectedColumns, embeddedCoverCount, urlCoverCount };
}

export async function downloadStudentsTemplateXlsx(): Promise<void> {
  const headerStyle = {
    fontWeight: 'bold' as const,
    color: '#FFFFFF',
    backgroundColor: '#1D3E8A',
  };

  const rows: WriteExcelRow[] = [
    [
      { value: 'Mã HS', ...headerStyle },
      { value: 'Họ và tên', ...headerStyle },
      { value: 'Lớp', ...headerStyle },
    ],
    ['FHU20301', 'Trần Minh An', '5A1'],
    ['FHU20302', 'Nguyễn Ngọc Bảo Trâm', '6A2'],
    ['FHU20303', 'Lê Hoàng Gia Bảo', '4A3'],
  ];

  await writeXlsxFile(rows, {
    sheet: 'DanhSachHocSinh',
    columns: [
      { width: 18 },
      { width: 30 },
      { width: 14 },
    ],
  }).toFile('mau-danh-sach-hoc-sinh.xlsx');
}

export async function downloadBooksTemplateXlsx(): Promise<void> {
  const headerStyle = {
    fontWeight: 'bold' as const,
    color: '#FFFFFF',
    backgroundColor: '#1D3E8A',
  };

  const rows: WriteExcelRow[] = [
    [
      { value: 'Ảnh bìa', ...headerStyle },
      { value: 'Tên sách', ...headerStyle },
      { value: 'Tác giả', ...headerStyle },
      { value: 'Nhà xuất bản', ...headerStyle },
      { value: 'Năm XB', ...headerStyle },
      { value: 'Số trang', ...headerStyle },
      { value: 'Thể loại', ...headerStyle },
      { value: 'Tóm tắt', ...headerStyle },
      { value: 'Tủ sách', ...headerStyle },
    ],
    [
      '(Dán ảnh bìa trực tiếp vào ô này hoặc dán link ảnh https://...)',
      'Dế Mèn phiêu lưu ký',
      'Tô Hoài',
      'NXB Kim Đồng',
      '2024',
      '180',
      'Truyện thiếu nhi',
      'Hành trình trưởng thành đầy bài học sâu sắc của chú Dế Mèn dũng cảm qua muôn loài sinh vật.',
      'Thiếu nhi',
    ],
    [
      '',
      'Búp sen xanh',
      'Sơn Tùng',
      'NXB Kim Đồng',
      '2023',
      '360',
      'Lịch sử - Danh nhân',
      'Tiểu thuyết xúc động về thời niên thiếu và hành trình ra đi tìm đường cứu nước của Chủ tịch Hồ Chí Minh.',
      'Bác Hồ',
    ],
    [
      '',
      'Hoàng tử bé',
      'Antoine de Saint-Exupéry',
      'NXB Hội Nhà Văn',
      '2024',
      '128',
      'Văn học kinh điển',
      'Câu chuyện giàu chất thơ về tình bạn, trách nhiệm và cách nhìn thế giới bằng trái tim.',
      'Kinh điển',
    ],
  ];

  await writeXlsxFile(rows, {
    sheet: 'DanhMucSach',
    columns: [
      { width: 24 },
      { width: 30 },
      { width: 22 },
      { width: 20 },
      { width: 10 },
      { width: 12 },
      { width: 22 },
      { width: 48 },
      { width: 18 },
    ],
  }).toFile('mau-danh-muc-sach.xlsx');
}

export async function downloadRankingReportXlsx(items: RankingExcelRow[]): Promise<void> {
  const headerStyle = {
    fontWeight: 'bold' as const,
    color: '#FFFFFF',
    backgroundColor: '#1D3E8A',
  };

  const rows: WriteExcelRow[] = [
    [
      { value: 'Hạng', ...headerStyle },
      { value: 'Mã chuẩn (ID)', ...headerStyle },
      { value: 'Họ và tên', ...headerStyle },
      { value: 'Lớp', ...headerStyle },
      { value: 'Biệt danh', ...headerStyle },
      { value: 'Năm học', ...headerStyle },
      { value: 'Tổng số sách', ...headerStyle },
      { value: 'Điểm AI TB (%)', ...headerStyle },
      { value: 'Đánh giá TB (/5)', ...headerStyle },
      { value: 'Trạng thái', ...headerStyle },
      { value: 'Danh sách sách đã đọc', ...headerStyle },
    ],
    ...items.map((item) => [
      { type: Number, value: item.rank },
      { type: String, value: neutralizeFormulaInjection(item.citizenId) },
      { type: String, value: neutralizeFormulaInjection(item.fullName) },
      { type: String, value: neutralizeFormulaInjection(item.className) },
      { type: String, value: neutralizeFormulaInjection(item.nickname) },
      { type: String, value: neutralizeFormulaInjection(item.schoolYear) },
      { type: Number, value: item.totalBooks },
      { type: Number, value: item.avgQuizScore },
      { type: Number, value: item.avgBookRating },
      { type: String, value: neutralizeFormulaInjection(item.status) },
      { type: String, value: neutralizeFormulaInjection(item.bookTitles) },
    ]),
  ];

  const dateTag = new Date().toISOString().slice(0, 10);
  await writeXlsxFile(rows, {
    sheet: 'BangXepHang',
    columns: [
      { width: 8 },
      { width: 18 },
      { width: 26 },
      { width: 10 },
      { width: 20 },
      { width: 15 },
      { width: 14 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
      { width: 46 },
    ],
  }).toFile(`ho-chieu-doc-sach-xep-hang-${dateTag}.xlsx`);
}
