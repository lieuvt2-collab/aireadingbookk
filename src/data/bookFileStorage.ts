import type { BookShelfId, LibraryBookItem } from './bookWorldData';

export interface UploadedBookMeta extends LibraryBookItem {
  isUploaded: true;
  hasAttachedFile?: boolean;
  fileBlobKey?: string;
  /** Server-hosted URL (/api/library/media/...) when uploaded to backend */
  fileUrl?: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  coverImageUrl?: string;
  /** IndexedDB key for a legacy browser-local cover image blob */
  coverBlobKey?: string;
  /** True when summary text came verbatim from the uploaded file */
  hasCustomSummary?: boolean;
  /** Full book text / chapters / excerpts attached by Admin for grounded question generation */
  sourceContent?: string;
  contentUpdatedAt?: string;
  hasSufficientContent?: boolean;
  hasVerifiedQuestionBank?: boolean;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ExtractedPdfBookInput {
  title: string;
  author: string;
  publisher?: string;
  year?: string;
  pages?: string;
  genre?: string;
  summary?: string;
}

const STORAGE_KEY_UPLOADED_BOOKS = 'hcds_uploaded_library_books_v1';
const DB_NAME = 'hcds_book_world_files_db';
const DB_VERSION = 1;
const STORE_NAME = 'book_files';

const VALID_SHELF_SET = new Set<BookShelfId>([
  'bac-ho',
  'to-quoc',
  'thieu-nhi',
  'tuoi-teen',
  'kinh-dien',
  'read-share-inspire',
]);

function normalizeBookShelfIds(raw: unknown): BookShelfId[] {
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (id): id is BookShelfId => typeof id === 'string' && VALID_SHELF_SET.has(id as BookShelfId)
    );
    if (valid.length > 0) return valid;
  }
  return ['thieu-nhi'];
}

function normalizeBookRecord(book: UploadedBookMeta): UploadedBookMeta {
  const shelfIds = normalizeBookShelfIds(book.shelfIds);
  const cover =
    book.cover && book.cover.gradientFrom
      ? book.cover
      : SHELF_COVER_PRESETS[shelfIds[0]];
  return {
    ...book,
    isUploaded: true,
    shelfIds,
    cover,
  };
}

function writeLocalBooksCache(books: UploadedBookMeta[]): void {
  try {
    // Strip large inline data: cover URLs from localStorage cache if a server URL exists or to prevent quota blowups
    const safeCache = books.map((b) => normalizeBookRecord(b));
    window.localStorage.setItem(STORAGE_KEY_UPLOADED_BOOKS, JSON.stringify(safeCache));
  } catch {
    // Fallback: cache without inline base64 cover strings if quota exceeded
    try {
      const compact = books.map((b) => {
        const norm = normalizeBookRecord(b);
        if (norm.coverImageUrl && norm.coverImageUrl.startsWith('data:')) {
          return { ...norm, coverImageUrl: undefined };
        }
        return norm;
      });
      window.localStorage.setItem(STORAGE_KEY_UPLOADED_BOOKS, JSON.stringify(compact));
    } catch {
      // Non-fatal cache write failure; server remains source of truth
    }
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Không thể đọc dữ liệu tệp.'));
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu tệp.'));
    reader.readAsDataURL(blob);
  });
}

function openFilesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Trình duyệt không hỗ trợ lưu tệp cục bộ (IndexedDB).'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không thể mở kho lưu trữ tệp sách.'));
  });
}

export async function saveBookFileBlob(bookId: string, file: Blob): Promise<void> {
  try {
    const db = await openFilesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file, bookId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Không thể lưu tệp sách.'));
    });
    db.close();
  } catch {
    // Non-fatal when server storage is active
  }
}

export async function getBookFileBlob(bookId: string): Promise<Blob | null> {
  try {
    const db = await openFilesDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(bookId);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteBookFileBlob(bookId: string): Promise<void> {
  try {
    const db = await openFilesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(bookId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

const coverBlobUrlCache = new Map<string, string>();

export async function saveCoverImageBlob(blob: Blob): Promise<string> {
  const key = `cov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await saveBookFileBlob(key, blob);
  return key;
}

export async function loadCoverBlobObjectUrl(coverBlobKey: string): Promise<string | null> {
  if (!coverBlobKey) return null;
  const cached = coverBlobUrlCache.get(coverBlobKey);
  if (cached) return cached;
  const blob = await getBookFileBlob(coverBlobKey);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  coverBlobUrlCache.set(coverBlobKey, url);
  return url;
}

export function revokeCachedCoverUrl(coverBlobKey?: string): void {
  if (!coverBlobKey) return;
  const cached = coverBlobUrlCache.get(coverBlobKey);
  if (cached) {
    URL.revokeObjectURL(cached);
    coverBlobUrlCache.delete(coverBlobKey);
  }
}

export function getUploadedBooks(): UploadedBookMeta[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_UPLOADED_BOOKS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as UploadedBookMeta[]).map((b) => normalizeBookRecord(b))
      : [];
  } catch {
    return [];
  }
}

/**
 * Fetch the authoritative Book World catalog from the backend server
 * and synchronize local cache cleanly so all students/browsers see uploaded books.
 */
export async function fetchLibraryBooksFromServer(): Promise<UploadedBookMeta[]> {
  const localBooks = getUploadedBooks();
  try {
    const res = await fetch('/api/library/books', { cache: 'no-store' });
    if (!res.ok) return localBooks;
    const data = await res.json().catch(() => ({}));
    if (!Array.isArray(data.books)) return localBooks;
    const serverBooks = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));

    // If server already has books, use server as authoritative source and preserve any unsynced legacy local books
    const serverKeys = new Set(
      serverBooks.map((b) => `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`)
    );
    const serverIds = new Set(serverBooks.map((b) => b.id));
    const localOnly = localBooks.filter((b) => {
      if (serverIds.has(b.id)) return false;
      const key = `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`;
      return !serverKeys.has(key) && !b.fileUrl && !(b.coverImageUrl?.startsWith('/api/library/media/'));
    });

    const combined = [...serverBooks, ...localOnly];
    writeLocalBooksCache(combined);
    return combined;
  } catch {
    return localBooks;
  }
}

/**
 * One-time automatic rescue: if an Admin previously uploaded books into browser-only
 * localStorage/IndexedDB before server persistence was enabled, sync them up to the server.
 */
export async function syncLocalBooksToServer(adminToken: string): Promise<UploadedBookMeta[]> {
  const localBooks = getUploadedBooks();
  let serverBooks: UploadedBookMeta[] = [];
  try {
    const res = await fetch('/api/library/books', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.books)) {
        serverBooks = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
      }
    }
  } catch {
    return localBooks;
  }

  const serverIds = new Set(serverBooks.map((b) => b.id));
  const serverKeys = new Set(
    serverBooks.map((b) => `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`)
  );

  const unsynced = localBooks.filter((b) => {
    if (serverIds.has(b.id)) return false;
    const key = `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`;
    return !serverKeys.has(key);
  });

  if (unsynced.length === 0) {
    writeLocalBooksCache(serverBooks);
    return serverBooks;
  }

  const payloadItems = [];
  for (const book of unsynced) {
    let coverDataUrl: string | undefined;
    let coverImageUrl = book.coverImageUrl;
    if (book.coverBlobKey) {
      const blob = await getBookFileBlob(book.coverBlobKey);
      if (blob && blob.size <= 5 * 1024 * 1024) {
        coverDataUrl = await blobToDataUrl(blob).catch(() => undefined);
      }
    } else if (coverImageUrl && coverImageUrl.startsWith('data:image/')) {
      coverDataUrl = coverImageUrl;
      coverImageUrl = undefined;
    }

    let fileDataUrl: string | undefined;
    if (book.hasAttachedFile && !book.fileUrl) {
      const fBlob = await getBookFileBlob(book.fileBlobKey || book.id);
      if (fBlob && fBlob.size <= 20 * 1024 * 1024) {
        fileDataUrl = await blobToDataUrl(fBlob).catch(() => undefined);
      }
    }

    payloadItems.push({
      id: book.id,
      title: book.title,
      author: book.author,
      publisher: book.publisher,
      year: book.year,
      pages: book.pagesLabel || String(book.pages),
      genre: book.genre,
      summary: book.fullSummary || book.shortDesc,
      shelfId: book.shelfIds[0] ?? 'thieu-nhi',
      coverDataUrl,
      coverImageUrl,
      fileDataUrl,
      fileName: book.fileName,
    });
  }

  try {
    const resp = await fetch('/api/library/books/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        items: payloadItems,
        defaultShelfId: 'thieu-nhi',
        overrideShelf: false,
        overwriteExisting: false,
        uploadedBy: unsynced[0]?.uploadedBy || 'Admin',
      }),
    });
    if (resp.ok) {
      const data = await resp.json().catch(() => ({}));
      if (Array.isArray(data.books)) {
        const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
        writeLocalBooksCache(next);
        window.dispatchEvent(new Event('hcds-library-updated'));
        return next;
      }
    }
  } catch {
    // Keep local books intact if sync fails transiently
  }

  return [...serverBooks, ...unsynced];
}

export async function updateUploadedBookCover(
  bookId: string,
  coverFile: File,
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  if (adminToken) {
    const coverDataUrl = await blobToDataUrl(coverFile);
    const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ coverDataUrl }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể cập nhật ảnh bìa trên máy chủ.');
    }
    if (Array.isArray(data.books)) {
      const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
      writeLocalBooksCache(next);
      return next;
    }
  }

  const current = getUploadedBooks();
  const idx = current.findIndex((b) => b.id === bookId);
  if (idx === -1) return current;

  const newKey = await saveCoverImageBlob(coverFile);
  const oldKey = current[idx].coverBlobKey;
  if (oldKey) {
    revokeCachedCoverUrl(oldKey);
    await deleteBookFileBlob(oldKey);
  }

  const next = [...current];
  next[idx] = {
    ...next[idx],
    coverBlobKey: newKey,
    coverImageUrl: undefined,
  };
  writeLocalBooksCache(next);
  return next;
}

export async function updateUploadedBookShelf(
  bookId: string,
  shelfId: BookShelfId,
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  if (adminToken) {
    const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ shelfId }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể cập nhật danh mục sách trên máy chủ.');
    }
    if (Array.isArray(data.books)) {
      const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
      writeLocalBooksCache(next);
      return next;
    }
  }

  const current = getUploadedBooks();
  const idx = current.findIndex((b) => b.id === bookId);
  if (idx === -1) return current;

  const next = [...current];
  next[idx] = {
    ...next[idx],
    shelfIds: [shelfId],
    cover: SHELF_COVER_PRESETS[shelfId],
  };
  writeLocalBooksCache(next);
  return next;
}

export function checkBookHasLocalSourceContent(book: UploadedBookMeta): boolean {
  if (book.hasSufficientContent === true) return true;
  if (typeof book.sourceContent === 'string' && book.sourceContent.trim().length >= 400) {
    return true;
  }
  if (
    book.hasAttachedFile &&
    book.fileUrl &&
    (book.fileType === 'application/pdf' ||
      book.fileType === 'text/plain' ||
      /\.(pdf|txt)$/i.test(book.fileName || book.fileUrl))
  ) {
    return true;
  }
  return false;
}

export async function updateUploadedBookContent(
  bookId: string,
  payload: {
    sourceContent?: string;
    contentFile?: File | null;
  },
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  if (!adminToken) {
    throw new Error('Cần đăng nhập Quản trị viên để bổ sung nội dung tài liệu sách lên máy chủ.');
  }

  let fileDataUrl: string | undefined;
  let fileName: string | undefined;
  let resolvedSourceContent = payload.sourceContent;

  if (payload.contentFile) {
    fileName = payload.contentFile.name;
    const isTxt =
      payload.contentFile.type === 'text/plain' || /\.txt$/i.test(payload.contentFile.name);
    if (isTxt) {
      const txtContent = await payload.contentFile.text();
      if (!resolvedSourceContent || !resolvedSourceContent.trim()) {
        resolvedSourceContent = txtContent;
      }
    }
    fileDataUrl = await blobToDataUrl(payload.contentFile);
  }

  const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      sourceContent: resolvedSourceContent,
      fileDataUrl,
      fileName,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể lưu nội dung tài liệu sách trên máy chủ.');
  }
  if (Array.isArray(data.books)) {
    const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
    writeLocalBooksCache(next);
    window.dispatchEvent(new Event('hcds-library-updated'));
    return next;
  }
  return getUploadedBooks();
}

const SHELF_COVER_PRESETS: Record<BookShelfId, LibraryBookItem['cover']> = {
  'bac-ho': {
    gradientFrom: '#991B1B',
    gradientTo: '#5C0F0F',
    spineColor: '#450A0A',
    accentColor: '#FACC15',
    textColor: '#FFFBEB',
    motif: 'lotus',
  },
  'to-quoc': {
    gradientFrom: '#DC2626',
    gradientTo: '#1D4ED8',
    spineColor: '#7F1D1D',
    accentColor: '#FDE047',
    textColor: '#FFFBEB',
    motif: 'star',
  },
  'thieu-nhi': {
    gradientFrom: '#16A34A',
    gradientTo: '#0D9488',
    spineColor: '#14532D',
    accentColor: '#FEF08A',
    textColor: '#F0FDF4',
    motif: 'castle',
  },
  'tuoi-teen': {
    gradientFrom: '#3730A3',
    gradientTo: '#1E1B4B',
    spineColor: '#17153B',
    accentColor: '#5EEAD4',
    textColor: '#EEF2FF',
    motif: 'compass',
  },
  'kinh-dien': {
    gradientFrom: '#78350F',
    gradientTo: '#451A03',
    spineColor: '#290F02',
    accentColor: '#FACC15',
    textColor: '#FEF3C7',
    motif: 'classic',
  },
  'read-share-inspire': {
    gradientFrom: '#0284C7',
    gradientTo: '#0F766E',
    spineColor: '#0C4A6E',
    accentColor: '#FDE047',
    textColor: '#F0F9FF',
    motif: 'spark',
  },
};

export async function uploadBookToLibrary(input: {
  file: File;
  shelfId: BookShelfId;
  title: string;
  author: string;
  publisher?: string;
  year?: string;
  pages?: string;
  genre: string;
  shortDesc: string;
  sourceContent?: string;
  coverImageUrl?: string;
  uploadedBy: string;
  adminToken?: string | null;
}): Promise<UploadedBookMeta[]> {
  if (input.adminToken) {
    const fileDataUrl = await blobToDataUrl(input.file);
    const isCoverData = Boolean(input.coverImageUrl?.startsWith('data:'));
    let extractedTxt = input.sourceContent?.trim() || '';
    if (
      !extractedTxt &&
      (input.file.type === 'text/plain' || /\.txt$/i.test(input.file.name))
    ) {
      extractedTxt = (await input.file.text().catch(() => '')).trim();
    }
    const resp = await fetch('/api/library/books/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.adminToken}`,
      },
      body: JSON.stringify({
        defaultShelfId: input.shelfId,
        overrideShelf: true,
        overwriteExisting: true,
        fileName: input.file.name,
        fileType: input.file.type || 'application/pdf',
        uploadedBy: input.uploadedBy,
        items: [
          {
            title: input.title.trim(),
            author: input.author.trim() || 'Đang cập nhật',
            publisher: input.publisher?.trim() || undefined,
            year: input.year?.trim() || String(new Date().getFullYear()),
            pages: input.pages?.trim() || undefined,
            genre: input.genre.trim() || 'Tài liệu PDF',
            summary: input.shortDesc.trim(),
            sourceContent: extractedTxt || undefined,
            shelfId: input.shelfId,
            coverDataUrl: isCoverData ? input.coverImageUrl : undefined,
            coverImageUrl: !isCoverData ? input.coverImageUrl : undefined,
            fileDataUrl,
            fileName: input.file.name,
          },
        ],
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể lưu tệp sách lên máy chủ.');
    }
    if (Array.isArray(data.books)) {
      const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
      writeLocalBooksCache(next);
      return next;
    }
  }

  const id = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await saveBookFileBlob(id, input.file);

  const parsedPages = parseInt(input.pages || '', 10);
  const pagesCount =
    Number.isFinite(parsedPages) && parsedPages > 0
      ? parsedPages
      : Math.max(12, Math.round(input.file.size / 4500));

  const meta: UploadedBookMeta = {
    id,
    isUploaded: true,
    hasAttachedFile: true,
    shelfIds: [input.shelfId],
    title: input.title.trim(),
    author: input.author.trim() || 'Đang cập nhật',
    publisher: input.publisher?.trim() || undefined,
    genre: input.genre.trim() || 'Tài liệu đọc sách',
    year: input.year?.trim() || String(new Date().getFullYear()),
    pages: pagesCount,
    pagesLabel: input.pages?.trim() || undefined,
    ageGroup: 'Dành cho học sinh',
    shortDesc:
      input.shortDesc.trim() ||
      `Tệp sách ${input.file.name} được tải lên Thư viện Book World.`,
    fullSummary:
      input.shortDesc.trim() ||
      `Tệp sách "${input.title.trim()}" (${input.file.name}) đã được lưu trữ trực tiếp trong Thư viện Book World. Học sinh có thể mở đọc trực tiếp hoặc tải về máy để nghiên cứu và Check-in AI Reading Passport - Hộ chiếu sách thông minh.`,
    hasCustomSummary: input.shortDesc.trim().length > 0,
    highlights: [
      `Định dạng tệp gốc: ${input.file.name}`,
      ...(input.publisher?.trim() ? [`Nhà xuất bản: ${input.publisher.trim()}`] : []),
      `Người tải lên: ${input.uploadedBy}`,
      'Có thể mở đọc trực tiếp hoặc tải xuống thiết bị bất cứ lúc nào.',
    ],
    cover: SHELF_COVER_PRESETS[input.shelfId],
    fileName: input.file.name,
    fileType: input.file.type || 'application/octet-stream',
    fileSize: input.file.size,
    coverImageUrl: input.coverImageUrl,
    uploadedBy: input.uploadedBy,
    uploadedAt: new Date().toISOString(),
  };

  const next = [meta, ...getUploadedBooks()];
  writeLocalBooksCache(next);
  return next;
}

export interface ExcelCatalogBookInput {
  title: string;
  author: string;
  publisher?: string;
  year?: string;
  pages?: string;
  genre?: string;
  summary?: string;
  shelfId?: BookShelfId;
  coverImageUrl?: string;
  coverImageBlob?: Blob;
}

export async function importCatalogBooksFromExcel(input: {
  items: ExcelCatalogBookInput[];
  defaultShelfId: BookShelfId;
  fileName: string;
  uploadedBy: string;
  overwriteExisting?: boolean;
  overrideShelf?: boolean;
  adminToken?: string | null;
}): Promise<{
  added: number;
  updated: number;
  skippedDuplicates: number;
  coversImported: number;
  books: UploadedBookMeta[];
}> {
  const { overwriteExisting = true, overrideShelf = true } = input;

  if (input.adminToken) {
    const serializedItems = [];
    for (const item of input.items) {
      let coverDataUrl: string | undefined;
      if (item.coverImageBlob) {
        coverDataUrl = await blobToDataUrl(item.coverImageBlob).catch(() => undefined);
      }
      serializedItems.push({
        title: item.title,
        author: item.author,
        publisher: item.publisher,
        year: item.year,
        pages: item.pages,
        genre: item.genre,
        summary: item.summary,
        shelfId: item.shelfId,
        coverDataUrl,
        coverImageUrl: item.coverImageUrl,
      });
    }

    const resp = await fetch('/api/library/books/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.adminToken}`,
      },
      body: JSON.stringify({
        items: serializedItems,
        defaultShelfId: input.defaultShelfId,
        fileName: input.fileName,
        fileType: 'catalog/excel',
        uploadedBy: input.uploadedBy,
        overwriteExisting,
        overrideShelf,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể lưu danh mục Excel lên máy chủ.');
    }
    const nextBooks = Array.isArray(data.books)
      ? (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b))
      : getUploadedBooks();
    writeLocalBooksCache(nextBooks);
    return {
      added: Number(data.added ?? 0),
      updated: Number(data.updated ?? 0),
      skippedDuplicates: Number(data.skippedDuplicates ?? 0),
      coversImported: Number(data.coversImported ?? 0),
      books: nextBooks,
    };
  }

  // Fallback local-only path (should not occur for authenticated Admin)
  const existing = [...getUploadedBooks()];
  const existingIndexByKey = new Map<string, number>();
  const existingIndexByTitle = new Map<string, number>();

  existing.forEach((b, idx) => {
    const tKey = b.title.trim().toLowerCase();
    const fullKey = `${tKey}::${b.author.trim().toLowerCase()}`;
    existingIndexByKey.set(fullKey, idx);
    if (!existingIndexByTitle.has(tKey)) {
      existingIndexByTitle.set(tKey, idx);
    }
  });

  const baseTime = Date.now();
  const newEntries: UploadedBookMeta[] = [];
  const seenInBatch = new Set<string>();
  let updated = 0;
  let skippedDuplicates = 0;
  let coversImported = 0;

  for (let idx = 0; idx < input.items.length; idx += 1) {
    const item = input.items[idx];
    const title = item.title.trim();
    if (!title) continue;
    const author = item.author.trim() || 'Nhiều tác giả';
    const titleKey = title.toLowerCase();
    const dedupKey = `${titleKey}::${author.toLowerCase()}`;
    if (seenInBatch.has(dedupKey)) {
      skippedDuplicates += 1;
      continue;
    }
    seenInBatch.add(dedupKey);

    const shelfId = overrideShelf ? input.defaultShelfId : (item.shelfId ?? input.defaultShelfId);
    const publisher = item.publisher?.trim() || undefined;
    const year = item.year?.trim() || String(new Date().getFullYear());
    const pagesRaw = item.pages?.trim() || '';
    const parsedPages = parseInt(pagesRaw, 10);
    const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 160;
    const genre = item.genre?.trim() || 'Danh mục Excel';
    const rawSummary = item.summary?.trim() || '';
    const hasCustomSummary = rawSummary.length > 0;
    const summary =
      rawSummary ||
      `Đầu sách "${title}" của tác giả ${author}${publisher ? ` (${publisher})` : ''}.`;

    const existingIdx =
      existingIndexByKey.get(dedupKey) ??
      (overwriteExisting ? existingIndexByTitle.get(titleKey) : undefined);

    if (existingIdx !== undefined) {
      if (!overwriteExisting) {
        skippedDuplicates += 1;
        continue;
      }

      const prev = existing[existingIdx];
      let nextCoverBlobKey = prev.coverBlobKey;
      let nextCoverImageUrl = prev.coverImageUrl;

      if (item.coverImageBlob) {
        const savedKey = await saveCoverImageBlob(item.coverImageBlob);
        if (prev.coverBlobKey) {
          revokeCachedCoverUrl(prev.coverBlobKey);
          await deleteBookFileBlob(prev.coverBlobKey);
        }
        nextCoverBlobKey = savedKey;
        nextCoverImageUrl = undefined;
        coversImported += 1;
      } else if (item.coverImageUrl) {
        if (prev.coverBlobKey) {
          revokeCachedCoverUrl(prev.coverBlobKey);
          await deleteBookFileBlob(prev.coverBlobKey);
          nextCoverBlobKey = undefined;
        }
        nextCoverImageUrl = item.coverImageUrl;
        coversImported += 1;
      }

      existing[existingIdx] = {
        ...prev,
        shelfIds: [shelfId],
        title,
        author: item.author.trim() || prev.author,
        publisher: publisher ?? prev.publisher,
        genre: item.genre?.trim() || prev.genre,
        year: item.year?.trim() || prev.year,
        pages: pagesRaw ? pages : prev.pages,
        pagesLabel: pagesRaw || prev.pagesLabel,
        shortDesc: hasCustomSummary ? rawSummary : prev.shortDesc,
        fullSummary: hasCustomSummary ? rawSummary : prev.fullSummary,
        hasCustomSummary: hasCustomSummary || prev.hasCustomSummary,
        coverBlobKey: nextCoverBlobKey,
        coverImageUrl: nextCoverImageUrl,
        fileName: input.fileName,
        uploadedBy: input.uploadedBy,
        uploadedAt: new Date().toISOString(),
      };
      updated += 1;
      continue;
    }

    let coverBlobKey: string | undefined;
    let coverImageUrl: string | undefined;
    if (item.coverImageBlob) {
      coverBlobKey = await saveCoverImageBlob(item.coverImageBlob);
      coversImported += 1;
    } else if (item.coverImageUrl) {
      coverImageUrl = item.coverImageUrl;
      coversImported += 1;
    }

    newEntries.push({
      id: `xls-book-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      isUploaded: true,
      hasAttachedFile: false,
      shelfIds: [shelfId],
      title,
      author,
      publisher,
      genre,
      year,
      pages,
      pagesLabel: pagesRaw || undefined,
      ageGroup: 'Dành cho học sinh',
      shortDesc: summary,
      fullSummary: summary,
      hasCustomSummary,
      highlights: [
        ...(publisher ? [`Nhà xuất bản: ${publisher} (${year})`] : [`Năm xuất bản: ${year}`]),
        `Số trang: ${pagesRaw || pages} trang`,
        `Nguồn tệp Excel: ${input.fileName}`,
      ],
      cover: SHELF_COVER_PRESETS[shelfId],
      coverBlobKey,
      coverImageUrl,
      fileName: input.fileName,
      fileType: 'catalog/excel',
      fileSize: 0,
      uploadedBy: input.uploadedBy,
      uploadedAt: new Date().toISOString(),
    });
  }

  if (newEntries.length === 0 && updated === 0) {
    if (skippedDuplicates > 0) {
      return { added: 0, updated: 0, skippedDuplicates, coversImported, books: existing };
    }
    throw new Error('Không tìm thấy đầu sách hợp lệ nào trong tệp Excel.');
  }

  const next = [...newEntries, ...existing];
  writeLocalBooksCache(next);
  return { added: newEntries.length, updated, skippedDuplicates, coversImported, books: next };
}

export async function importCatalogBooksFromPdf(input: {
  file: File;
  shelfId: BookShelfId;
  extractedBooks: ExtractedPdfBookInput[];
  uploadedBy: string;
  adminToken?: string | null;
}): Promise<{ added: number; books: UploadedBookMeta[] }> {
  if (input.adminToken) {
    const sharedFileDataUrl = await blobToDataUrl(input.file);
    const resp = await fetch('/api/library/books/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.adminToken}`,
      },
      body: JSON.stringify({
        defaultShelfId: input.shelfId,
        overrideShelf: true,
        overwriteExisting: true,
        fileName: input.file.name,
        fileType: input.file.type || 'application/pdf',
        sharedFileDataUrl,
        uploadedBy: input.uploadedBy,
        items: input.extractedBooks.map((item) => ({
          title: item.title,
          author: item.author,
          publisher: item.publisher,
          year: item.year,
          pages: item.pages,
          genre: item.genre || 'Danh mục PDF',
          summary: item.summary,
          shelfId: input.shelfId,
        })),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể lưu danh mục PDF lên máy chủ.');
    }
    const nextBooks = Array.isArray(data.books)
      ? (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b))
      : getUploadedBooks();
    writeLocalBooksCache(nextBooks);
    return {
      added: Number(data.added ?? 0) + Number(data.updated ?? 0),
      books: nextBooks,
    };
  }

  const baseTime = Date.now();
  const sharedBlobKey = `pdf-cat-${baseTime}-${Math.random().toString(36).slice(2, 6)}`;
  await saveBookFileBlob(sharedBlobKey, input.file);

  const newEntries: UploadedBookMeta[] = input.extractedBooks
    .filter((item) => item.title.trim().length > 0)
    .map((item, idx) => {
      const parsedPages = parseInt(item.pages || '', 10);
      const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 160;
      const summary =
        item.summary?.trim() ||
        `Đầu sách "${item.title.trim()}" trích xuất từ tệp PDF ${input.file.name}.`;

      return {
        id: `pdf-book-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        isUploaded: true,
        hasAttachedFile: true,
        fileBlobKey: sharedBlobKey,
        shelfIds: [input.shelfId],
        title: item.title.trim(),
        author: item.author.trim() || 'Đang cập nhật',
        publisher: item.publisher?.trim() || undefined,
        genre: item.genre?.trim() || 'Danh mục PDF',
        year: item.year?.trim() || String(new Date().getFullYear()),
        pages,
        pagesLabel: item.pages?.trim() || undefined,
        ageGroup: 'Dành cho học sinh',
        shortDesc: summary,
        fullSummary: summary,
        hasCustomSummary: Boolean(item.summary?.trim()),
        highlights: [
          ...(item.publisher?.trim()
            ? [`Nhà xuất bản: ${item.publisher.trim()} (${item.year?.trim() || ''})`]
            : []),
          `Nguồn tệp PDF: ${input.file.name}`,
          `Tải lên bởi: ${input.uploadedBy}`,
        ],
        cover: SHELF_COVER_PRESETS[input.shelfId],
        fileName: input.file.name,
        fileType: input.file.type || 'application/pdf',
        fileSize: input.file.size,
        uploadedBy: input.uploadedBy,
        uploadedAt: new Date().toISOString(),
      };
    });

  const next = [...newEntries, ...getUploadedBooks()];
  writeLocalBooksCache(next);
  return { added: newEntries.length, books: next };
}

export async function removeUploadedBook(
  bookId: string,
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  if (adminToken) {
    const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Không thể xóa đầu sách trên máy chủ.');
    }
    if (Array.isArray(data.books)) {
      const next = (data.books as UploadedBookMeta[]).map((b) => normalizeBookRecord(b));
      writeLocalBooksCache(next);
      return next;
    }
  }

  const current = getUploadedBooks();
  const target = current.find((b) => b.id === bookId);
  const next = current.filter((b) => b.id !== bookId);

  if (target) {
    const blobKey = target.fileBlobKey || target.id;
    const stillReferenced = next.some((b) => (b.fileBlobKey || b.id) === blobKey);
    if (!stillReferenced) {
      await deleteBookFileBlob(blobKey);
    }
    if (target.coverBlobKey) {
      const coverStillReferenced = next.some((b) => b.coverBlobKey === target.coverBlobKey);
      if (!coverStillReferenced) {
        revokeCachedCoverUrl(target.coverBlobKey);
        await deleteBookFileBlob(target.coverBlobKey);
      }
    }
  }

  writeLocalBooksCache(next);
  return next;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileExtensionBadge(fileName: string): string {
  const ext = fileName.split('.').pop()?.toUpperCase() ?? 'FILE';
  return ext.slice(0, 5);
}
