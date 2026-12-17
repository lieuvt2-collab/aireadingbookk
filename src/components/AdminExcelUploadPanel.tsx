import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { BOOK_SHELVES, type BookShelfId } from '../data/bookWorldData';
import {
  importCatalogBooksFromExcel,
  type UploadedBookMeta,
} from '../data/bookFileStorage';
import { importSchoolStudentsFromFile } from '../data/passportStore';
import {
  downloadBooksTemplateXlsx,
  downloadStudentsTemplateXlsx,
  extractBooksFromSheet,
  extractStudentsFromRows,
  parseSpreadsheetFile,
  type ParsedSpreadsheetFile,
} from '../utils/excelHelper';

export type ExcelUploadTarget = 'students' | 'books';

interface AdminExcelUploadPanelProps {
  initialTarget?: ExcelUploadTarget;
  defaultShelfId?: BookShelfId | '';
  uploadedBy: string;
  adminToken?: string | null;
  onClose?: () => void;
  onStudentsImported: (summaryMsg: string) => void;
  onBooksImported: (nextBooks: UploadedBookMeta[], summaryMsg: string) => void;
}

export function AdminExcelUploadPanel({
  initialTarget = 'students',
  defaultShelfId = '',
  uploadedBy,
  adminToken,
  onClose,
  onStudentsImported,
  onBooksImported,
}: AdminExcelUploadPanelProps) {
  const [target, setTarget] = useState<ExcelUploadTarget>(initialTarget);
  const [shelfId, setShelfId] = useState<BookShelfId | ''>(defaultShelfId);
  const [applyShelfToAll, setApplyShelfToAll] = useState(true);
  const [shelfWarning, setShelfWarning] = useState(false);
  const [activatePassports, setActivatePassports] = useState(true);
  const [replaceAllStudents, setReplaceAllStudents] = useState(true);
  const [overwriteExistingStudents, setOverwriteExistingStudents] = useState(true);
  const [overwriteExistingBooks, setOverwriteExistingBooks] = useState(true);

  const [parsedFile, setParsedFile] = useState<ParsedSpreadsheetFile | null>(null);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShelfId(defaultShelfId);
    if (defaultShelfId) setShelfWarning(false);
  }, [defaultShelfId]);

  const activeSheet = parsedFile?.sheets[selectedSheetIndex] ?? parsedFile?.sheets[0] ?? null;

  const studentExtraction = useMemo(() => {
    if (!activeSheet || target !== 'students') return null;
    return extractStudentsFromRows(activeSheet.rows);
  }, [activeSheet, target]);

  const bookExtraction = useMemo(() => {
    if (!activeSheet || target !== 'books') return null;
    return extractBooksFromSheet(activeSheet);
  }, [activeSheet, target]);

  const selectedShelfMeta = useMemo(
    () => BOOK_SHELVES.find((s) => s.id === shelfId) ?? null,
    [shelfId]
  );

  // Temporary preview URLs for embedded cover blobs (cleanly revoked on change/unmount)
  const [previewBlobUrls, setPreviewBlobUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    const urls: Record<number, string> = {};
    if (bookExtraction) {
      bookExtraction.books.slice(0, 6).forEach((bk, idx) => {
        if (bk.coverImageBlob) {
          urls[idx] = URL.createObjectURL(bk.coverImageBlob);
        }
      });
    }
    setPreviewBlobUrls(urls);
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [bookExtraction]);

  const resetFileState = () => {
    setParsedFile(null);
    setSelectedSheetIndex(0);
    setErrorMsg(null);
    setSuccessMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const ensureBookShelfSelected = (): boolean => {
    if (target === 'books' && !shelfId) {
      setShelfWarning(true);
      setErrorMsg('Vui lòng chọn 1 trong 6 danh mục (tủ sách) trước khi đẩy sách lên!');
      return false;
    }
    setShelfWarning(false);
    return true;
  };

  const handleLoadFile = async (file: File | undefined) => {
    if (!file) return;
    if (!ensureBookShelfSelected()) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      let initialSheetIdx = 0;
      if (target === 'students' && parsed.sheets.length > 1) {
        const firstValidIdx = parsed.sheets.findIndex(
          (sh) => extractStudentsFromRows(sh.rows).students.length > 0
        );
        if (firstValidIdx >= 0) initialSheetIdx = firstValidIdx;
      }
      setParsedFile(parsed);
      setSelectedSheetIndex(initialSheetIdx);
    } catch (err) {
      setParsedFile(null);
      setErrorMsg(err instanceof Error ? err.message : 'Không thể đọc tệp Excel tải lên.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTriggerFilePick = () => {
    if (!ensureBookShelfSelected()) return;
    fileInputRef.current?.click();
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleLoadFile(e.target.files?.[0]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleLoadFile(file);
  };

  const handleDownloadTemplate = async () => {
    setErrorMsg(null);
    try {
      if (target === 'students') {
        await downloadStudentsTemplateXlsx();
      } else {
        await downloadBooksTemplateXlsx();
      }
    } catch {
      setErrorMsg('Không thể tạo file mẫu Excel. Vui lòng thử lại.');
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedFile || !activeSheet) return;
    if (!ensureBookShelfSelected()) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setImporting(true);
    try {
      if (target === 'students' && studentExtraction) {
        if (studentExtraction.students.length === 0) {
          throw new Error(
            'Không tìm thấy dòng học sinh hợp lệ nào. File cần có cột "Mã HS / Roll number", "Họ và tên / Full name" và "Lớp".'
          );
        }
        const res = await importSchoolStudentsFromFile(studentExtraction.students, {
          activatePassports,
          overwriteExisting: overwriteExistingStudents,
          replaceAll: replaceAllStudents,
          fileName: parsedFile.fileName,
          uploadedBy,
          adminToken,
        });

        const parts: string[] = [];
        if (replaceAllStudents) parts.push(`đồng bộ toàn bộ người dùng theo file mới`);
        if (res.addedRoster > 0) parts.push(`${res.addedRoster} HS vào DS Trường`);
        if (res.updatedRoster > 0) parts.push(`cập nhật ${res.updatedRoster} HS`);
        if (res.createdPassports > 0) parts.push(`kích hoạt sẵn ${res.createdPassports} Hộ chiếu`);
        if (res.updatedPassports > 0) parts.push(`cập nhật ${res.updatedPassports} Hộ chiếu`);
        if (res.skippedRoster > 0 && parts.length === 0) {
          parts.push(`bỏ qua ${res.skippedRoster} mã HS đã tồn tại`);
        }

        const msg =
          parts.length > 0
            ? `Đã nhập Excel (${parsedFile.fileName}): ${parts.join(', ')}.`
            : `Tất cả ${studentExtraction.students.length} học sinh trong file đã có sẵn trong hệ thống.`;

        setSuccessMsg(msg);
        setParsedFile(null);
        onStudentsImported(msg);
      } else if (target === 'books' && bookExtraction && shelfId) {
        if (bookExtraction.books.length === 0) {
          throw new Error(
            'Không tìm thấy đầu sách hợp lệ nào. Hãy đảm bảo file có cột "Tên sách".'
          );
        }
        const res = await importCatalogBooksFromExcel({
          items: bookExtraction.books,
          defaultShelfId: shelfId,
          fileName: parsedFile.fileName,
          uploadedBy,
          overwriteExisting: overwriteExistingBooks,
          overrideShelf: applyShelfToAll,
          adminToken,
        });

        const targetShelfName = selectedShelfMeta?.shortTitle ?? 'Thư viện';
        const summaryParts: string[] = [];
        if (res.added > 0) summaryParts.push(`thêm mới ${res.added} sách vào ${targetShelfName}`);
        if (res.updated > 0) summaryParts.push(`cập nhật bìa & tóm tắt cho ${res.updated} sách`);
        if (res.coversImported > 0) summaryParts.push(`giữ nguyên ${res.coversImported} ảnh bìa gốc`);
        if (res.skippedDuplicates > 0 && summaryParts.length === 0) {
          summaryParts.push(`bỏ qua ${res.skippedDuplicates} sách trùng`);
        }

        const msg =
          summaryParts.length > 0
            ? `Đã xử lý Excel (${parsedFile.fileName}): ${summaryParts.join(' · ')}.`
            : `Tất cả ${res.skippedDuplicates} đầu sách trong file đã tồn tại trong Thư viện.`;

        setSuccessMsg(msg);
        setParsedFile(null);
        onBooksImported(res.books, msg);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể nhập dữ liệu từ file Excel.');
    } finally {
      setImporting(false);
    }
  };

  const validCount =
    target === 'students'
      ? studentExtraction?.students.length ?? 0
      : bookExtraction?.books.length ?? 0;
  const skippedCount =
    target === 'students'
      ? studentExtraction?.skippedRows ?? 0
      : bookExtraction?.skippedRows ?? 0;
  const detectedColumns =
    target === 'students'
      ? studentExtraction?.detectedColumns ?? []
      : bookExtraction?.detectedColumns ?? [];
  const totalCoversFound =
    (bookExtraction?.embeddedCoverCount ?? 0) + (bookExtraction?.urlCoverCount ?? 0);

  return (
    <div className="rounded-2xl border-2 border-[#BFDBFE] bg-gradient-to-b from-[#F4F9FF] to-white p-4 sm:p-5 space-y-4 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1D3E8A] text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-extrabold text-[#0F244D]">
              Đẩy file Excel lên hệ thống (.xlsx / .csv)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Tự động đọc cả ảnh bìa dán trong ô Excel (hoặc link ảnh) và giữ nguyên 100% nội dung tóm tắt.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadTemplate()}
            className="px-3 py-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tải file Excel mẫu (.xlsx)</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng khung đẩy file Excel"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Selector: Students vs Books */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setTarget('students');
            setShelfWarning(false);
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
            target === 'students'
              ? 'border-[#1D3E8A] bg-[#1D3E8A] text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:border-[#93C5FD]'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold leading-tight">Nhập Danh sách Học sinh</p>
            <p
              className={`text-[11px] truncate mt-0.5 ${
                target === 'students' ? 'text-sky-100' : 'text-slate-500'
              }`}
            >
              Chỉ lấy 3 cột: Mã HS (Roll number) · Họ và tên (Full name) · Lớp
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTarget('books');
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
            target === 'books'
              ? 'border-[#1D3E8A] bg-[#1D3E8A] text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:border-[#93C5FD]'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold leading-tight">Nhập Danh mục Sách Book World</p>
            <p
              className={`text-[11px] truncate mt-0.5 ${
                target === 'books' ? 'text-sky-100' : 'text-slate-500'
              }`}
            >
              Ảnh bìa (dán ảnh/link) · Tên sách · Tác giả · Tóm tắt nguyên văn
            </p>
          </div>
        </button>
      </div>

      {/* Options row / Explicit Category Picker for Books */}
      {target === 'students' ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700 bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
          <label className="inline-flex items-center gap-2 font-bold text-[#0F244D] cursor-pointer">
            <input
              type="checkbox"
              checked={replaceAllStudents}
              onChange={(e) => setReplaceAllStudents(e.target.checked)}
              className="rounded border-slate-300 text-[#1D3E8A] focus:ring-[#1D3E8A]"
            />
            <span>Quản lý người dùng đúng theo file này (thay thế danh sách cũ/mẫu)</span>
          </label>
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={activatePassports}
              onChange={(e) => setActivatePassports(e.target.checked)}
              className="rounded border-slate-300 text-[#1D3E8A] focus:ring-[#1D3E8A]"
            />
            <span>Tự động tạo sẵn Hộ chiếu cho học sinh trong file</span>
          </label>
          {!replaceAllStudents && (
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteExistingStudents}
                onChange={(e) => setOverwriteExistingStudents(e.target.checked)}
                className="rounded border-slate-300 text-[#1D3E8A] focus:ring-[#1D3E8A]"
              />
              <span>Cập nhật thông tin nếu Mã HS đã tồn tại</span>
            </label>
          )}
        </div>
      ) : (
        <div
          className={`rounded-xl border-2 p-3.5 space-y-3 transition-colors ${
            shelfWarning && !shelfId
              ? 'border-rose-400 bg-rose-50/70'
              : shelfId
                ? 'border-emerald-300 bg-emerald-50/35'
                : 'border-amber-300 bg-amber-50/60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-[#0F244D]">
                Bước 1: Bạn muốn đẩy sách vào danh mục (tủ sách) nào?{' '}
                <span className="text-rose-600">*</span>
              </p>
              <p className="text-[11px] text-slate-600">
                {selectedShelfMeta
                  ? `Đang chọn: ${selectedShelfMeta.title}`
                  : 'Bắt buộc chọn 1 trong 6 danh mục bên dưới trước khi tải file lên.'}
              </p>
            </div>
            {selectedShelfMeta && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{selectedShelfMeta.shortTitle}</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {BOOK_SHELVES.map((s) => {
              const isSelected = shelfId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setShelfId(s.id);
                    setShelfWarning(false);
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'border-[#1D3E8A] bg-[#1D3E8A] text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-[#2563EB] hover:bg-blue-50/50'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`text-[10px] font-mono font-bold ${
                        isSelected ? 'text-[#FDE047]' : 'text-[#1D4ED8]'
                      }`}
                    >
                      DANH MỤC 0{s.order}
                    </p>
                    <p className="text-xs font-extrabold truncate">{s.shortTitle}</p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 shrink-0 text-[#FDE047]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs text-slate-700 border-t border-slate-200/70">
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={applyShelfToAll}
                onChange={(e) => setApplyShelfToAll(e.target.checked)}
                className="rounded border-slate-300 text-[#1D3E8A] focus:ring-[#1D3E8A]"
              />
              <span>Đưa toàn bộ sách trong file vào danh mục đã chọn</span>
            </label>
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteExistingBooks}
                onChange={(e) => setOverwriteExistingBooks(e.target.checked)}
                className="rounded border-slate-300 text-[#1D3E8A] focus:ring-[#1D3E8A]"
              />
              <span>Cập nhật lại ảnh bìa &amp; tóm tắt nếu tên sách đã tồn tại</span>
            </label>
          </div>
        </div>
      )}

      {/* Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-start gap-2"
        >
          <Check className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Dropzone OR Preview */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        onChange={handleInputChange}
        className="hidden"
      />

      {!parsedFile ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={handleTriggerFilePick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleTriggerFilePick();
            }
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-[#1D3E8A] bg-blue-50/80'
              : target === 'books' && !shelfId
                ? 'border-amber-300 bg-amber-50/25 hover:border-amber-400'
                : 'border-slate-300 bg-white hover:border-[#2563EB] hover:bg-blue-50/30'
          }`}
        >
          <div className="w-11 h-11 rounded-full bg-[#EFF6FF] text-[#1D3E8A] flex items-center justify-center mx-auto mb-2.5">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-extrabold text-[#0F244D]">
            {parsing
              ? 'Đang đọc tệp Excel & ảnh bìa...'
              : target === 'books' && !shelfId
                ? 'Hãy chọn danh mục ở Bước 1 phía trên, sau đó chọn file Excel (.xlsx / .csv)'
                : 'Kéo thả file Excel (.xlsx / .csv) vào đây hoặc bấm để chọn'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {target === 'students'
              ? 'Tự động lấy đúng 3 cột: Mã HS (Roll number), Họ và tên (Full name), Lớp — tự bỏ qua các cột khác (STT, Gender, Day, Month, Year, Academic, Ghi chú...).'
              : 'Hỗ trợ giữ nguyên ảnh bìa dán trực tiếp trong Excel hoặc link ảnh (Google Drive / URL) cùng nội dung tóm tắt y chang file gốc.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#0F244D] truncate">
                Tệp đã chọn: <span className="text-[#1D3E8A]">{parsedFile.fileName}</span>
              </p>
              <p className="text-[11px] text-slate-600">
                Tìm thấy <strong className="text-emerald-700">{validCount} dòng hợp lệ</strong>
                {target === 'books' && totalCoversFound > 0 && (
                  <>
                    {' · '}
                    <strong className="text-[#1D3E8A]">
                      {totalCoversFound} ảnh bìa gốc
                    </strong>
                  </>
                )}
                {skippedCount > 0 ? ` · bỏ qua ${skippedCount} dòng trống` : ''}
                {detectedColumns.length > 0 ? ` · Cột: ${detectedColumns.join(', ')}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {parsedFile.sheets.length > 1 && (
                <select
                  aria-label="Chọn trang tính (Sheet)"
                  value={selectedSheetIndex}
                  onChange={(e) => setSelectedSheetIndex(Number(e.target.value))}
                  className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-base sm:text-xs font-bold text-slate-800"
                >
                  {parsedFile.sheets.map((sh, idx) => (
                    <option key={`${sh.name}-${idx}`} value={idx}>
                      Sheet: {sh.name} ({sh.rows.length} dòng)
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={resetFileState}
                className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Chọn file khác
              </button>
            </div>
          </div>

          {/* Preview Cards (Mobile) + Table (Desktop) */}
          {validCount > 0 && (
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              {target === 'students' && studentExtraction ? (
                <>
                  <div className="md:hidden divide-y divide-slate-100">
                    {studentExtraction.students.slice(0, 6).map((st, idx) => (
                      <div key={`${st.citizenId}-${idx}`} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{st.fullName}</p>
                          <p className="font-mono text-[#1D3E8A] font-semibold">{st.citizenId}</p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold shrink-0">
                          {st.className}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] uppercase">
                        <tr>
                          <th className="py-2 px-3 font-bold">Mã HS</th>
                          <th className="py-2 px-3 font-bold">Họ và tên</th>
                          <th className="py-2 px-3 font-bold">Lớp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {studentExtraction.students.slice(0, 6).map((st, idx) => (
                          <tr key={`${st.citizenId}-${idx}`}>
                            <td className="py-2 px-3 font-mono font-semibold text-[#1D3E8A]">
                              {st.citizenId}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">{st.fullName}</td>
                            <td className="py-2 px-3 text-slate-700">{st.className}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                bookExtraction && (
                  <>
                    <div className="md:hidden divide-y divide-slate-100">
                      {bookExtraction.books.slice(0, 6).map((bk, idx) => {
                        const effectiveShelfId = applyShelfToAll
                          ? shelfId
                          : (bk.shelfId ?? shelfId);
                        const resolvedShelf =
                          BOOK_SHELVES.find((s) => s.id === effectiveShelfId)?.shortTitle ??
                          'Chưa chọn';
                        const previewSrc = previewBlobUrls[idx] || bk.coverImageUrl;
                        return (
                          <div key={`${bk.title}-${idx}`} className="p-3 flex items-start gap-3 text-xs">
                            {previewSrc ? (
                              <img
                                src={previewSrc}
                                alt={`Bìa ${bk.title}`}
                                referrerPolicy="no-referrer"
                                className="w-11 h-15 object-contain rounded border border-slate-200 bg-white shadow-2xs shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-15 rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                                <ImageIcon className="w-4 h-4" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-bold text-slate-900">{bk.title}</p>
                              <p className="text-[11px] text-slate-600">{bk.author}</p>
                              <p className="text-[11px] font-semibold text-[#1D3E8A]">{resolvedShelf}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] uppercase">
                          <tr>
                            <th className="py-2 px-3 font-bold w-16">Bìa</th>
                            <th className="py-2 px-3 font-bold">Tên sách &amp; Tác giả</th>
                            <th className="py-2 px-3 font-bold">Tóm tắt (nguyên văn từ file)</th>
                            <th className="py-2 px-3 font-bold">Danh mục</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {bookExtraction.books.slice(0, 6).map((bk, idx) => {
                            const effectiveShelfId = applyShelfToAll
                              ? shelfId
                              : (bk.shelfId ?? shelfId);
                            const resolvedShelf =
                              BOOK_SHELVES.find((s) => s.id === effectiveShelfId)?.shortTitle ??
                              'Chưa chọn';
                            const previewSrc = previewBlobUrls[idx] || bk.coverImageUrl;
                            return (
                              <tr key={`${bk.title}-${idx}`} className="align-top">
                                <td className="py-2 px-3">
                                  {previewSrc ? (
                                    <img
                                      src={previewSrc}
                                      alt={`Bìa ${bk.title}`}
                                      referrerPolicy="no-referrer"
                                      className="w-11 h-15 object-contain rounded border border-slate-200 bg-white shadow-2xs"
                                    />
                                  ) : (
                                    <div className="w-11 h-15 rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400">
                                      <ImageIcon className="w-4 h-4" aria-hidden="true" />
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  <p className="font-bold text-slate-900">{bk.title}</p>
                                  <p className="text-[11px] text-slate-600 mt-0.5">
                                    {bk.author}
                                    {bk.publisher ? ` · ${bk.publisher}` : ''}
                                    {bk.year ? ` (${bk.year})` : ''}
                                  </p>
                                </td>
                                <td className="py-2 px-3 max-w-md">
                                  {bk.summary ? (
                                    <p className="text-[11px] text-slate-700 whitespace-pre-line line-clamp-4 leading-relaxed">
                                      {bk.summary}
                                    </p>
                                  ) : (
                                    <span className="text-[11px] italic text-slate-400">
                                      (Chưa có cột tóm tắt)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-semibold text-[#1D3E8A] whitespace-nowrap">
                                  {resolvedShelf}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )
              )}
              {validCount > 6 && (
                <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 text-center">
                  ... và còn {validCount - 6} dòng nữa sẽ được nhập cùng lúc.
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetFileState}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={importing || validCount === 0}
              onClick={() => void handleConfirmImport()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#047857] hover:bg-[#065F46] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>
                {importing
                  ? 'Đang lưu bìa & dữ liệu...'
                  : target === 'students'
                    ? `Xác nhận nhập ${validCount} học sinh`
                    : selectedShelfMeta
                      ? `Xác nhận đẩy ${validCount} đầu sách vào ${selectedShelfMeta.shortTitle}`
                      : `Chọn danh mục để đẩy ${validCount} đầu sách`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
