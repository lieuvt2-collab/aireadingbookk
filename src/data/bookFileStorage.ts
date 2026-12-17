import type { BookShelfId, LibraryBookItem } from './bookWorldData';
import {
  formatSupabaseError,
  getSupabaseClient,
  isSupabaseConfigured,
  requireSupabaseClient,
} from './supabaseClient';

export interface UploadedBookMeta extends LibraryBookItem {
  isUploaded: true;
  hasAttachedFile?: boolean;
  fileBlobKey?: string;
  /** Public Storage URL or Data URL when uploaded */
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

interface SupabaseBookRow {
  id: string;
  shelf_ids: BookShelfId[] | string[] | null;
  title: string;
  author: string;
  publisher?: string | null;
  genre: string;
  year: string;
  pages: number | null;
  pages_label?: string | null;
  age_group?: string | null;
  short_desc?: string | null;
  full_summary?: string | null;
  highlights?: string[] | null;
  cover?: LibraryBookItem['cover'] | null;
  has_attached_file?: boolean | null;
  file_url?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  file_size?: number | null;
  cover_image_url?: string | null;
  has_custom_summary?: boolean | null;
  source_content?: string | null;
  content_updated_at?: string | null;
  has_sufficient_content?: boolean | null;
  has_verified_question_bank?: boolean | null;
  uploaded_by?: string | null;
  uploaded_at?: string | null;
}

const STORAGE_KEY_UPLOADED_BOOKS = 'hcds_uploaded_library_books_v1';
const SUPABASE_BOOKS_TABLE = 'books';
const SUPABASE_MEDIA_BUCKET = 'library-media';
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

function buildInitialSampleBooks(): UploadedBookMeta[] {
  const now = Date.now();
  return [
    {
      id: 'sample-de-men-phieu-luu-ky',
      isUploaded: true,
      hasAttachedFile: false,
      shelfIds: ['thieu-nhi'],
      title: 'Dế Mèn phiêu lưu ký',
      author: 'Tô Hoài',
      publisher: 'NXB Kim Đồng',
      genre: 'Truyện thiếu nhi',
      year: '2024',
      pages: 144,
      ageGroup: 'Dành cho học sinh',
      shortDesc:
        'Hành trình trưởng thành của chú Dế Mèn từ tính cách kiêu căng, xốc nổi trở thành người bạn nghĩa hiệp, biết yêu thương muôn loài.',
      fullSummary:
        'Dế Mèn phiêu lưu ký là kiệt tác văn học thiếu nhi Việt Nam của nhà văn Tô Hoài. Trải qua biến cố thương tâm với người hàng xóm Dế Choắt vì trò đùa dại dột trêu chị Cốc, Dế Mèn ân hận sâu sắc và lên đường phiêu lưu khắp thế giới loài vật cùng người bạn tri kỷ Dế Trũi. Qua từng chặng đường đối mặt với bọn Nhện hung dữ, bác Xiến Tóc, thầy đồ Cóc hay Châu Chấu Voi, Dế Mèn dần rèn luyện lòng dũng cảm, tinh thần đoàn kết và khát vọng hòa bình cho muôn loài.',
      hasCustomSummary: true,
      sourceContent:
        'Dế Mèn vốn là chàng dế thanh niên cường tráng nhưng thuở ban đầu rất kiêu căng, tự phụ. Vì trêu chọc chị Cốc mà Dế Mèn gián tiếp gây ra cái chết oan uổng cho người bạn hàng xóm ốm yếu là Dế Choắt. Trước khi mất, Dế Choắt khuyên Dế Mèn: "Ở đời mà có thói hung hăng bậy bạ, có óc mà không biết nghĩ, sớm muộn rồi cũng mang vạ vào mình đấy". Lời trăn trối ấy khiến Dế Mèn thức tỉnh, rời hang lên đường phiêu lưu để mở rộng tầm mắt và rèn luyện bản thân. Trên hành trình chu du, Dế Mèn kết nghĩa anh em với Dế Trũi, từng bị bắt làm trò tiêu khiển cho lũ trẻ, từng đối đầu với Võ sĩ Bọ Ngựa, thầy đồ Cóc và đại chiến với bọn Nhện chăng lưới để giải cứu chị Nhà Trò hiền lành. Sau bao thử thách, Dế Mèn trở thành thủ lĩnh nghĩa hiệp, truyền thông điệp muôn loài kết tình anh em.',
      contentUpdatedAt: new Date(now - 2000).toISOString(),
      hasSufficientContent: true,
      hasVerifiedQuestionBank: false,
      highlights: [
        'Tác phẩm văn học thiếu nhi kinh điển của nhà văn Tô Hoài',
        'Bài học sâu sắc về lòng nhân ái, biết nhận lỗi và sửa sai',
        'Tình bạn gắn bó giữa Dế Mèn và Dế Trũi trên hành trình phiêu lưu',
      ],
      cover: SHELF_COVER_PRESETS['thieu-nhi'],
      fileName: '',
      fileType: 'catalog/sample',
      fileSize: 0,
      uploadedBy: 'Hệ thống Book World',
      uploadedAt: new Date(now - 2000).toISOString(),
    },
    {
      id: 'sample-bup-sen-xanh',
      isUploaded: true,
      hasAttachedFile: false,
      shelfIds: ['bac-ho'],
      title: 'Búp sen xanh',
      author: 'Sơn Tùng',
      publisher: 'NXB Kim Đồng',
      genre: 'Tiểu thuyết lịch sử',
      year: '2024',
      pages: 364,
      ageGroup: 'Dành cho học sinh',
      shortDesc:
        'Câu chuyện xúc động về tuổi thơ, gia đình và những năm tháng hun đúc chí lớn tìm đường cứu nước của Chủ tịch Hồ Chí Minh.',
      fullSummary:
        'Búp sen xanh là cuốn tiểu thuyết lịch sử nổi tiếng của nhà văn Sơn Tùng viết về thời niên thiếu của Chủ tịch Hồ Chí Minh. Từ làng Sen, Hoàng Trù quê ngoại xứ Nghệ đến những năm tháng theo cha vào kinh thành Huế, cậu bé Nguyễn Sinh Cung sớm bộc lộ trí thông minh, tinh thần ham học hỏi, lòng thương người sâu sắc và nỗi đau trước cảnh nước mất nhà tan. Tác phẩm tái hiện hành trình trưởng thành thành chàng thanh niên Nguyễn Tất Thành giàu nghị lực, quyết chí ra đi tìm đường cứu nước từ Bến Nhà Rồng năm 1911.',
      hasCustomSummary: true,
      sourceContent:
        'Tác phẩm Búp sen xanh của nhà văn Sơn Tùng chia làm ba chương lớn: Thời thơ ấu, Thời niên thiếu và Tuổi hai mươi. Ở làng Hoàng Trù và làng Sen thuộc huyện Nam Đàn, tỉnh Nghệ An, cậu bé Nguyễn Sinh Cung lớn lên trong gia đình nhà nho nghèo giàu lòng yêu nước của cụ Phó bảng Nguyễn Sinh Sắc và bà Hoàng Thị Loan. Dù cuộc sống giản dị, cậu bé Cung luôn chăm chỉ học chữ, biết lắng nghe những câu hò ví giặm và thấu hiểu nỗi cơ cực của người dân lao động. Khi theo gia đình vào kinh đô Huế, biến cố mẹ mất sớm và em nhỏ qua đời càng hun đúc ý chí tự lập. Năm tháng dạy học ở trường Dục Thanh (Phan Thiết) giúp anh giáo Nguyễn Tất Thành truyền lửa yêu nước cho học trò trước khi bước lên con tàu Amiral Latouche-Tréville tại Bến Nhà Rồng ngày 5/6/1911.',
      contentUpdatedAt: new Date(now - 1000).toISOString(),
      hasSufficientContent: true,
      hasVerifiedQuestionBank: false,
      highlights: [
        'Tái hiện chân thực tuổi thơ của cậu bé Nguyễn Sinh Cung tại làng Sen, Huế và Phan Thiết',
        'Bài học về hiếu thảo, tinh thần hiếu học và lý tưởng sống cao đẹp',
        'Tác phẩm tiêu biểu trong Tủ sách Bác Hồ của thiếu nhi Việt Nam',
      ],
      cover: SHELF_COVER_PRESETS['bac-ho'],
      fileName: '',
      fileType: 'catalog/sample',
      fileSize: 0,
      uploadedBy: 'Hệ thống Book World',
      uploadedAt: new Date(now - 1000).toISOString(),
    },
    {
      id: 'sample-hoang-tu-be',
      isUploaded: true,
      hasAttachedFile: false,
      shelfIds: ['kinh-dien'],
      title: 'Hoàng tử bé',
      author: 'Antoine de Saint-Exupéry',
      publisher: 'NXB Văn học',
      genre: 'Văn học kinh điển',
      year: '2024',
      pages: 112,
      ageGroup: 'Dành cho học sinh',
      shortDesc:
        'Cuộc gặp gỡ kỳ diệu giữa viên phi công lạc giữa sa mạc Sahara và cậu hoàng tử nhỏ đến từ tiểu hành tinh B612.',
      fullSummary:
        'Hoàng tử bé là kiệt tác triết lý giàu chất thơ của nhà văn Pháp Antoine de Saint-Exupéry. Sau khi máy bay gặp sự cố giữa sa mạc Sahara, viên phi công bất ngờ gặp cậu bé tóc vàng đến từ tiểu hành tinh B612 nhỏ bé. Qua những lời kể ngây thơ nhưng sâu sắc về bông hoa hồng kiêu kỳ, ba ngọn núi lửa, cây bao báp và chuyến du hành qua các hành tinh kỳ lạ, đặc biệt là cuộc trò chuyện với chú Cáo về ý nghĩa của việc "cảm hóa", cuốn sách nhắc nhở mỗi người hãy luôn gìn giữ trái tim trong sáng và biết trân trọng tình bạn.',
      hasCustomSummary: true,
      sourceContent:
        'Hoàng tử bé sống trên tiểu hành tinh B612 chỉ lớn hơn một ngôi nhà đôi chút, nơi có ba ngọn núi lửa nhỏ và một bông hoa hồng kiêu kỳ nhưng rất mong manh. Lo sợ hạt giống cây bao báp mọc tràn làm vỡ hành tinh, cậu chăm chỉ nhổ cây mỗi sáng. Vì giận dỗi và hiểu lầm bông hoa hồng của mình, Hoàng tử bé rời hành tinh đi chu du qua sáu hành tinh do ông vua, kẻ khoác lác, người nghiện rượu, nhà buôn sao, người thắp đèn và nhà địa lý cai quản. Khi đặt chân xuống Trái Đất giữa sa mạc Sahara, cậu gặp con rắn vàng, vườn năm nghìn bông hồng và đặc biệt là chú Cáo thông minh. Chú Cáo dạy Hoàng tử bé bí mật: "Người ta chỉ nhìn thấy rõ bằng trái tim. Điều cốt yếu thì mắt thường không thấy được" và "Bạn mãi mãi có trách nhiệm với những gì bạn đã cảm hóa".',
      contentUpdatedAt: new Date(now).toISOString(),
      hasSufficientContent: true,
      hasVerifiedQuestionBank: false,
      highlights: [
        'Kiệt tác văn học thế giới dành cho mọi lứa tuổi của Antoine de Saint-Exupéry',
        'Thông điệp bất hủ về tình bạn, trách nhiệm và sự cảm hóa',
        'Hình tượng tiểu hành tinh B612, bông hoa hồng và chú Cáo giàu ý nghĩa',
      ],
      cover: SHELF_COVER_PRESETS['kinh-dien'],
      fileName: '',
      fileType: 'catalog/sample',
      fileSize: 0,
      uploadedBy: 'Hệ thống Book World',
      uploadedAt: new Date(now).toISOString(),
    },
  ];
}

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

function rowToUploadedBook(row: SupabaseBookRow): UploadedBookMeta {
  const shelfIds = normalizeBookShelfIds(row.shelf_ids);
  const sourceContent = typeof row.source_content === 'string' ? row.source_content : undefined;
  const hasSufficient =
    Boolean(row.has_sufficient_content) ||
    (typeof sourceContent === 'string' && sourceContent.trim().length >= 400);

  return normalizeBookRecord({
    id: String(row.id),
    isUploaded: true,
    shelfIds,
    title: String(row.title ?? '').trim(),
    author: String(row.author ?? 'Đang cập nhật').trim() || 'Đang cập nhật',
    publisher: row.publisher || undefined,
    genre: String(row.genre ?? 'Tài liệu đọc sách').trim() || 'Tài liệu đọc sách',
    year: String(row.year ?? '').trim() || String(new Date().getFullYear()),
    pages: typeof row.pages === 'number' && row.pages > 0 ? row.pages : 160,
    pagesLabel: row.pages_label || undefined,
    ageGroup: row.age_group || 'Dành cho học sinh',
    shortDesc: row.short_desc || '',
    fullSummary: row.full_summary || row.short_desc || '',
    highlights: Array.isArray(row.highlights) ? row.highlights.map(String) : [],
    cover:
      row.cover && typeof row.cover === 'object' && row.cover.gradientFrom
        ? row.cover
        : SHELF_COVER_PRESETS[shelfIds[0]],
    hasAttachedFile: Boolean(row.has_attached_file || row.file_url),
    fileUrl: row.file_url || undefined,
    fileName: row.file_name || '',
    fileType: row.file_type || '',
    fileSize: typeof row.file_size === 'number' ? row.file_size : 0,
    coverImageUrl: row.cover_image_url || undefined,
    hasCustomSummary: Boolean(row.has_custom_summary),
    sourceContent,
    contentUpdatedAt: row.content_updated_at || undefined,
    hasSufficientContent: hasSufficient,
    hasVerifiedQuestionBank: Boolean(row.has_verified_question_bank),
    uploadedBy: row.uploaded_by || 'Admin',
    uploadedAt: row.uploaded_at || new Date().toISOString(),
  });
}

function uploadedBookToRow(book: UploadedBookMeta): SupabaseBookRow {
  const norm = normalizeBookRecord(book);
  const safeFileUrl =
    norm.fileUrl && !norm.fileUrl.startsWith('blob:') ? norm.fileUrl : null;
  const safeCoverUrl =
    norm.coverImageUrl && !norm.coverImageUrl.startsWith('blob:') ? norm.coverImageUrl : null;
  const sourceLen = norm.sourceContent?.trim().length ?? 0;

  return {
    id: norm.id,
    shelf_ids: norm.shelfIds,
    title: norm.title,
    author: norm.author || 'Đang cập nhật',
    publisher: norm.publisher ?? null,
    genre: norm.genre || 'Tài liệu đọc sách',
    year: norm.year || String(new Date().getFullYear()),
    pages: Number.isFinite(norm.pages) && norm.pages > 0 ? norm.pages : 160,
    pages_label: norm.pagesLabel ?? null,
    age_group: norm.ageGroup || 'Dành cho học sinh',
    short_desc: norm.shortDesc || '',
    full_summary: norm.fullSummary || norm.shortDesc || '',
    highlights: Array.isArray(norm.highlights) ? norm.highlights : [],
    cover: norm.cover,
    has_attached_file: Boolean(norm.hasAttachedFile || safeFileUrl),
    file_url: safeFileUrl,
    file_name: norm.fileName || '',
    file_type: norm.fileType || '',
    file_size: Number.isFinite(norm.fileSize) ? norm.fileSize : 0,
    cover_image_url: safeCoverUrl,
    has_custom_summary: Boolean(norm.hasCustomSummary),
    source_content: norm.sourceContent ?? null,
    content_updated_at: norm.contentUpdatedAt ?? null,
    has_sufficient_content: Boolean(norm.hasSufficientContent || sourceLen >= 400),
    has_verified_question_bank: Boolean(norm.hasVerifiedQuestionBank),
    uploaded_by: norm.uploadedBy || 'Admin',
    uploaded_at: norm.uploadedAt || new Date().toISOString(),
  };
}

function writeLocalBooksCache(books: UploadedBookMeta[]): void {
  try {
    const safeCache = books.map((b) => normalizeBookRecord(b));
    window.localStorage.setItem(STORAGE_KEY_UPLOADED_BOOKS, JSON.stringify(safeCache));
  } catch {
    try {
      const compact = books.map((b) => {
        const norm = normalizeBookRecord(b);
        return {
          ...norm,
          coverImageUrl:
            norm.coverImageUrl && norm.coverImageUrl.startsWith('data:')
              ? undefined
              : norm.coverImageUrl,
          fileUrl:
            norm.fileUrl && norm.fileUrl.startsWith('data:') ? undefined : norm.fileUrl,
        };
      });
      window.localStorage.setItem(STORAGE_KEY_UPLOADED_BOOKS, JSON.stringify(compact));
    } catch {
      // Non-fatal cache write failure; Supabase remains source of truth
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

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const resp = await fetch(dataUrl);
    if (!resp.ok) return null;
    return await resp.blob();
  } catch {
    return null;
  }
}

function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `file-${Date.now()}`;
}

async function uploadMediaOrDataUrl(
  folder: 'covers' | 'files',
  fileName: string,
  blob: Blob,
  maxInlineBytes = 3_500_000
): Promise<string | undefined> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const safeName = sanitizeStorageFileName(fileName);
      const storagePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`;
      const { error } = await supabase.storage
        .from(SUPABASE_MEDIA_BUCKET)
        .upload(storagePath, blob, {
          upsert: true,
          contentType: blob.type || undefined,
        });
      if (!error) {
        const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(storagePath);
        if (data?.publicUrl) {
          return data.publicUrl;
        }
      }
    } catch {
      // Storage bucket optional; fallback to Data URL below
    }
  }

  if (blob.size <= maxInlineBytes) {
    return await blobToDataUrl(blob).catch(() => undefined);
  }
  return undefined;
}

async function fetchAllBooksFromSupabaseRows(
  options: { seedIfEmpty?: boolean } = {}
): Promise<UploadedBookMeta[]> {
  const { seedIfEmpty = true } = options;
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from(SUPABASE_BOOKS_TABLE)
    .select('*')
    .order('uploaded_at', { ascending: false });

  if (error) {
    throw new Error(formatSupabaseError(error, 'Không thể tải danh sách sách từ bảng books trên Supabase.'));
  }

  const rows = Array.isArray(data) ? (data as SupabaseBookRow[]) : [];

  // Only seed the 3 initial sample books when the Supabase `books` table is completely empty
  if (rows.length === 0 && seedIfEmpty) {
    const sampleBooks = buildInitialSampleBooks();
    const sampleRows = sampleBooks.map(uploadedBookToRow);
    const { error: seedError } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .upsert(sampleRows, { onConflict: 'id', ignoreDuplicates: true });

    if (!seedError) {
      const { data: seededData } = await supabase
        .from(SUPABASE_BOOKS_TABLE)
        .select('*')
        .order('uploaded_at', { ascending: false });
      const seededBooks =
        Array.isArray(seededData) && seededData.length > 0
          ? (seededData as SupabaseBookRow[]).map((r) => rowToUploadedBook(r))
          : sampleBooks;
      writeLocalBooksCache(seededBooks);
      return seededBooks;
    }
  }

  const books = rows.map((row) => rowToUploadedBook(row));
  writeLocalBooksCache(books);
  return books;
}

async function upsertBooksToSupabase(rows: SupabaseBookRow[]): Promise<void> {
  if (rows.length === 0) return;
  const supabase = requireSupabaseClient();
  const CHUNK_SIZE = 20;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .upsert(chunk, { onConflict: 'id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể lưu sách lên bảng books trên Supabase.'));
    }
  }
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
    // Non-fatal when Supabase storage is active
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
    if (!raw) {
      if (!isSupabaseConfigured()) {
        const samples = buildInitialSampleBooks();
        writeLocalBooksCache(samples);
        return samples;
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as UploadedBookMeta[]).map((b) => normalizeBookRecord(b))
      : [];
  } catch {
    return [];
  }
}

/**
 * Fetch the authoritative Book World catalog directly from the `books` table on Supabase.
 * If the Supabase `books` table is empty, seeds the 3 initial sample books once.
 */
export async function fetchLibraryBooksFromServer(): Promise<UploadedBookMeta[]> {
  const localBooks = getUploadedBooks();
  if (!isSupabaseConfigured()) {
    return localBooks;
  }
  try {
    return await fetchAllBooksFromSupabaseRows({ seedIfEmpty: true });
  } catch {
    return localBooks;
  }
}

/**
 * Fetch a single book's stored source content directly from the `books` table on Supabase.
 */
export async function fetchBookSourceContent(bookId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .select('source_content')
      .eq('id', bookId)
      .maybeSingle();
    if (!error && data && typeof data.source_content === 'string') {
      return data.source_content;
    }
  }
  const local = getUploadedBooks().find((b) => b.id === bookId);
  return typeof local?.sourceContent === 'string' ? local.sourceContent : '';
}

/**
 * Rescue any legacy browser-local books (excluding built-in samples) up to Supabase `books`.
 */
export async function syncLocalBooksToServer(_adminToken: string): Promise<UploadedBookMeta[]> {
  const localBooks = getUploadedBooks();
  if (!isSupabaseConfigured()) {
    return localBooks;
  }

  let serverBooks: UploadedBookMeta[] = [];
  try {
    serverBooks = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: true });
  } catch {
    return localBooks;
  }

  const serverIds = new Set(serverBooks.map((b) => b.id));
  const serverKeys = new Set(
    serverBooks.map((b) => `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`)
  );

  const unsynced = localBooks.filter((b) => {
    if (b.id.startsWith('sample-')) return false;
    if (b.coverImageUrl?.startsWith('/api/library/media/') || b.fileUrl?.startsWith('/api/library/media/')) {
      return false;
    }
    if (serverIds.has(b.id)) return false;
    const key = `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`;
    return !serverKeys.has(key);
  });

  if (unsynced.length === 0) {
    writeLocalBooksCache(serverBooks);
    return serverBooks;
  }

  const rowsToInsert: SupabaseBookRow[] = [];
  for (const book of unsynced) {
    let coverImageUrl = book.coverImageUrl;
    if (book.coverBlobKey) {
      const blob = await getBookFileBlob(book.coverBlobKey);
      if (blob) {
        coverImageUrl =
          (await uploadMediaOrDataUrl('covers', `${book.id}-cover`, blob, 2_000_000)) ??
          coverImageUrl;
      }
    }

    let fileUrl = book.fileUrl;
    if (book.hasAttachedFile && !fileUrl) {
      const fBlob = await getBookFileBlob(book.fileBlobKey || book.id);
      if (fBlob) {
        fileUrl = await uploadMediaOrDataUrl('files', book.fileName || `${book.id}.pdf`, fBlob, 3_000_000);
      }
    }

    rowsToInsert.push(
      uploadedBookToRow({
        ...book,
        coverImageUrl,
        fileUrl,
        coverBlobKey: undefined,
      })
    );
  }

  try {
    await upsertBooksToSupabase(rowsToInsert);
    const refreshed = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    window.dispatchEvent(new Event('hcds-library-updated'));
    return refreshed;
  } catch {
    return [...serverBooks, ...unsynced];
  }
}

export async function updateUploadedBookDetails(
  bookId: string,
  patch: {
    shelfId: BookShelfId;
    title: string;
    author: string;
    publisher?: string;
    year?: string;
    pages?: string;
    genre?: string;
    shortDesc?: string;
  },
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  const title = patch.title.trim();
  if (!title) {
    throw new Error('Tên sách không được để trống.');
  }
  const author = patch.author.trim() || 'Đang cập nhật';
  const publisher = patch.publisher?.trim() || undefined;
  const year = patch.year?.trim() || String(new Date().getFullYear());
  const pagesLabel = patch.pages?.trim() || undefined;
  const parsedPages = parseInt(pagesLabel || '', 10);
  const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 160;
  const genre = patch.genre?.trim() || 'Tài liệu đọc sách';
  const shortDesc = patch.shortDesc?.trim() || '';

  if (isSupabaseConfigured() && adminToken) {
    const supabase = requireSupabaseClient();
    const updateData: Record<string, unknown> = {
      shelf_ids: [patch.shelfId],
      cover: SHELF_COVER_PRESETS[patch.shelfId],
      title,
      author,
      publisher: publisher ?? null,
      year,
      pages,
      pages_label: pagesLabel ?? null,
      genre,
    };
    if (shortDesc) {
      updateData.short_desc = shortDesc;
      updateData.full_summary = shortDesc;
      updateData.has_custom_summary = true;
    }

    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .update(updateData)
      .eq('id', bookId);

    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể cập nhật thông tin sách trên Supabase.'));
    }

    const next = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    window.dispatchEvent(new Event('hcds-library-updated'));
    return next;
  }

  const current = getUploadedBooks();
  const next = current.map((b) =>
    b.id === bookId
      ? {
          ...b,
          shelfIds: [patch.shelfId],
          cover: SHELF_COVER_PRESETS[patch.shelfId],
          title,
          author,
          publisher,
          year,
          pages,
          pagesLabel,
          genre,
          shortDesc: shortDesc || b.shortDesc,
          fullSummary: shortDesc || b.fullSummary,
          hasCustomSummary: shortDesc ? true : b.hasCustomSummary,
        }
      : b
  );
  writeLocalBooksCache(next);
  window.dispatchEvent(new Event('hcds-library-updated'));
  return next;
}

export async function updateUploadedBookCover(
  bookId: string,
  coverFile: File,
  adminToken?: string | null
): Promise<UploadedBookMeta[]> {
  if (isSupabaseConfigured() && adminToken) {
    const supabase = requireSupabaseClient();
    const coverImageUrl = await uploadMediaOrDataUrl('covers', coverFile.name, coverFile, 3_500_000);
    if (!coverImageUrl) {
      throw new Error('Ảnh bìa quá lớn. Vui lòng chọn ảnh nhỏ hơn 3.5MB hoặc bật Storage bucket library-media.');
    }

    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .update({ cover_image_url: coverImageUrl })
      .eq('id', bookId);

    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể cập nhật ảnh bìa trên Supabase.'));
    }

    return await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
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
  if (isSupabaseConfigured() && adminToken) {
    const supabase = requireSupabaseClient();
    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .update({
        shelf_ids: [shelfId],
        cover: SHELF_COVER_PRESETS[shelfId],
      })
      .eq('id', bookId);

    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể cập nhật danh mục sách trên Supabase.'));
    }

    return await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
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
    throw new Error('Cần đăng nhập Quản trị viên để bổ sung nội dung tài liệu sách.');
  }

  let resolvedSourceContent = payload.sourceContent;
  let uploadedFileUrl: string | undefined;
  let fileName: string | undefined;
  let fileType: string | undefined;
  let fileSize: number | undefined;

  if (payload.contentFile) {
    fileName = payload.contentFile.name;
    fileType = payload.contentFile.type || 'application/octet-stream';
    fileSize = payload.contentFile.size;
    const isTxt = fileType === 'text/plain' || /\.txt$/i.test(payload.contentFile.name);
    if (isTxt) {
      const txtContent = await payload.contentFile.text();
      if (!resolvedSourceContent || !resolvedSourceContent.trim()) {
        resolvedSourceContent = txtContent;
      }
    }
    if (isSupabaseConfigured()) {
      uploadedFileUrl = await uploadMediaOrDataUrl(
        'files',
        payload.contentFile.name,
        payload.contentFile,
        3_500_000
      );
    } else {
      await saveBookFileBlob(bookId, payload.contentFile);
      uploadedFileUrl = await blobToDataUrl(payload.contentFile).catch(() => undefined);
    }
  }

  const trimmedContent = typeof resolvedSourceContent === 'string' ? resolvedSourceContent.trim() : '';
  const hasSufficient = trimmedContent.length >= 400 || Boolean(uploadedFileUrl);
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = requireSupabaseClient();
    const updatePatch: Record<string, unknown> = {
      content_updated_at: nowIso,
      has_sufficient_content: hasSufficient,
    };
    if (typeof resolvedSourceContent === 'string') {
      updatePatch.source_content = resolvedSourceContent;
    }
    if (uploadedFileUrl) {
      updatePatch.file_url = uploadedFileUrl;
      updatePatch.has_attached_file = true;
    }
    if (fileName) updatePatch.file_name = fileName;
    if (fileType) updatePatch.file_type = fileType;
    if (typeof fileSize === 'number') updatePatch.file_size = fileSize;

    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .update(updatePatch)
      .eq('id', bookId);

    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể lưu nội dung tài liệu sách trên Supabase.'));
    }

    const next = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    window.dispatchEvent(new Event('hcds-library-updated'));
    return next;
  }

  const current = getUploadedBooks();
  const next = current.map((book) =>
    book.id === bookId
      ? {
          ...book,
          ...(typeof resolvedSourceContent === 'string' ? { sourceContent: resolvedSourceContent } : {}),
          ...(uploadedFileUrl ? { fileUrl: uploadedFileUrl, hasAttachedFile: true } : {}),
          ...(fileName ? { fileName } : {}),
          ...(fileType ? { fileType } : {}),
          ...(typeof fileSize === 'number' ? { fileSize } : {}),
          contentUpdatedAt: nowIso,
          hasSufficientContent: hasSufficient,
        }
      : book
  );
  writeLocalBooksCache(next);
  window.dispatchEvent(new Event('hcds-library-updated'));
  return next;
}

export async function uploadBookToLibrary(input: {
  file?: File | null;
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
  let extractedTxt = input.sourceContent?.trim() || '';
  if (
    !extractedTxt &&
    input.file &&
    (input.file.type === 'text/plain' || /\.txt$/i.test(input.file.name))
  ) {
    extractedTxt = (await input.file.text().catch(() => '')).trim();
  }

  const parsedPages = parseInt(input.pages || '', 10);
  const pagesCount =
    Number.isFinite(parsedPages) && parsedPages > 0
      ? parsedPages
      : input.file
        ? Math.max(12, Math.round(input.file.size / 4500))
        : 160;

  const title = input.title.trim();
  const author = input.author.trim() || 'Đang cập nhật';
  const publisher = input.publisher?.trim() || undefined;
  const year = input.year?.trim() || String(new Date().getFullYear());
  const genre = input.genre.trim() || 'Tài liệu đọc sách';
  const shortDesc =
    input.shortDesc.trim() ||
    (input.file
      ? `Tệp sách ${input.file.name} được tải lên Thư viện Book World.`
      : `Đầu sách "${title}" của tác giả ${author}.`);
  const fullSummary =
    input.shortDesc.trim() ||
    (input.file
      ? `Tệp sách "${title}" (${input.file.name}) đã được lưu trữ trực tiếp trong Thư viện Book World. Học sinh có thể mở đọc trực tiếp hoặc tải về máy để nghiên cứu và Check-in AI Reading Passport - Hộ chiếu sách thông minh.`
      : `Đầu sách "${title}" của tác giả ${author} trong Thư viện Book World.`);

  if (isSupabaseConfigured() && input.adminToken) {
    const existingBooks = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    const matched = existingBooks.find(
      (b) =>
        b.title.trim().toLowerCase() === title.toLowerCase() &&
        b.author.trim().toLowerCase() === author.toLowerCase()
    );
    const id = matched?.id ?? `upl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    let coverImageUrl = input.coverImageUrl || matched?.coverImageUrl;
    if (coverImageUrl && coverImageUrl.startsWith('data:image/')) {
      const coverBlob = await dataUrlToBlob(coverImageUrl);
      if (coverBlob) {
        coverImageUrl =
          (await uploadMediaOrDataUrl('covers', `${id}-cover.jpg`, coverBlob, 3_500_000)) ??
          coverImageUrl;
      }
    }

    const fileUrl = input.file
      ? (await uploadMediaOrDataUrl('files', input.file.name, input.file, 3_500_000)) ??
        matched?.fileUrl
      : matched?.fileUrl;

    const nowIso = new Date().toISOString();
    const meta: UploadedBookMeta = {
      id,
      isUploaded: true,
      hasAttachedFile: Boolean(fileUrl),
      fileUrl,
      shelfIds: [input.shelfId],
      title,
      author,
      publisher,
      genre,
      year,
      pages: pagesCount,
      pagesLabel: input.pages?.trim() || undefined,
      ageGroup: 'Dành cho học sinh',
      shortDesc,
      fullSummary,
      hasCustomSummary: input.shortDesc.trim().length > 0,
      sourceContent: extractedTxt || matched?.sourceContent,
      contentUpdatedAt: extractedTxt ? nowIso : matched?.contentUpdatedAt,
      hasSufficientContent:
        Boolean(extractedTxt && extractedTxt.length >= 400) ||
        Boolean(fileUrl) ||
        Boolean(matched?.hasSufficientContent),
      hasVerifiedQuestionBank: matched?.hasVerifiedQuestionBank,
      highlights: [
        ...(input.file ? [`Định dạng tệp gốc: ${input.file.name}`] : []),
        ...(publisher ? [`Nhà xuất bản: ${publisher}`] : []),
        `Người tải lên: ${input.uploadedBy}`,
        'Được lưu trực tiếp trên hệ thống Book World.',
      ],
      cover: SHELF_COVER_PRESETS[input.shelfId],
      fileName: input.file?.name || matched?.fileName || '',
      fileType: input.file?.type || matched?.fileType || 'catalog/manual',
      fileSize: input.file?.size ?? matched?.fileSize ?? 0,
      coverImageUrl,
      uploadedBy: input.uploadedBy,
      uploadedAt: nowIso,
    };

    await upsertBooksToSupabase([uploadedBookToRow(meta)]);
    return await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
  }

  const id = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (input.file) {
    await saveBookFileBlob(id, input.file);
  }

  const meta: UploadedBookMeta = {
    id,
    isUploaded: true,
    hasAttachedFile: Boolean(input.file),
    shelfIds: [input.shelfId],
    title,
    author,
    publisher,
    genre,
    year,
    pages: pagesCount,
    pagesLabel: input.pages?.trim() || undefined,
    ageGroup: 'Dành cho học sinh',
    shortDesc,
    fullSummary,
    hasCustomSummary: input.shortDesc.trim().length > 0,
    sourceContent: extractedTxt || undefined,
    highlights: [
      ...(input.file ? [`Định dạng tệp gốc: ${input.file.name}`] : []),
      ...(publisher ? [`Nhà xuất bản: ${publisher}`] : []),
      `Người tải lên: ${input.uploadedBy}`,
    ],
    cover: SHELF_COVER_PRESETS[input.shelfId],
    fileName: input.file?.name || '',
    fileType: input.file?.type || 'catalog/manual',
    fileSize: input.file?.size ?? 0,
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

  if (isSupabaseConfigured() && input.adminToken) {
    const existing = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    const existingByKey = new Map<string, UploadedBookMeta>();
    const existingByTitle = new Map<string, UploadedBookMeta>();

    for (const book of existing) {
      const tKey = book.title.trim().toLowerCase();
      const fullKey = `${tKey}::${book.author.trim().toLowerCase()}`;
      existingByKey.set(fullKey, book);
      if (!existingByTitle.has(tKey)) {
        existingByTitle.set(tKey, book);
      }
    }

    const baseTime = Date.now();
    const seenInBatch = new Set<string>();
    const rowsToUpsert: SupabaseBookRow[] = [];
    let added = 0;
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

      const shelfId = overrideShelf
        ? input.defaultShelfId
        : (item.shelfId ?? input.defaultShelfId);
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

      let resolvedCoverUrl: string | undefined;
      if (item.coverImageBlob) {
        resolvedCoverUrl = await uploadMediaOrDataUrl(
          'covers',
          `xls-${baseTime}-${idx}.jpg`,
          item.coverImageBlob,
          2_500_000
        );
        if (resolvedCoverUrl) coversImported += 1;
      } else if (item.coverImageUrl) {
        resolvedCoverUrl = item.coverImageUrl;
        coversImported += 1;
      }

      const prev =
        existingByKey.get(dedupKey) ??
        (overwriteExisting ? existingByTitle.get(titleKey) : undefined);

      if (prev) {
        if (!overwriteExisting) {
          skippedDuplicates += 1;
          continue;
        }
        const merged: UploadedBookMeta = {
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
          cover: SHELF_COVER_PRESETS[shelfId],
          coverImageUrl: resolvedCoverUrl ?? prev.coverImageUrl,
          fileName: input.fileName,
          uploadedBy: input.uploadedBy,
          uploadedAt: new Date().toISOString(),
        };
        rowsToUpsert.push(uploadedBookToRow(merged));
        updated += 1;
        continue;
      }

      const created: UploadedBookMeta = {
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
        coverImageUrl: resolvedCoverUrl,
        fileName: input.fileName,
        fileType: 'catalog/excel',
        fileSize: 0,
        uploadedBy: input.uploadedBy,
        uploadedAt: new Date().toISOString(),
      };
      rowsToUpsert.push(uploadedBookToRow(created));
      added += 1;
    }

    if (rowsToUpsert.length === 0) {
      if (skippedDuplicates > 0) {
        return { added: 0, updated: 0, skippedDuplicates, coversImported, books: existing };
      }
      throw new Error('Không tìm thấy đầu sách hợp lệ nào trong tệp Excel.');
    }

    await upsertBooksToSupabase(rowsToUpsert);
    const refreshed = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    return {
      added,
      updated,
      skippedDuplicates,
      coversImported,
      books: refreshed,
    };
  }

  // Fallback local-only path when Supabase env vars are not configured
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
  const baseTime = Date.now();
  const validItems = input.extractedBooks.filter((item) => item.title.trim().length > 0);

  if (isSupabaseConfigured() && input.adminToken) {
    const sharedFileUrl = await uploadMediaOrDataUrl('files', input.file.name, input.file, 3_500_000);
    const existing = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    const existingByTitle = new Map<string, UploadedBookMeta>();
    for (const b of existing) {
      existingByTitle.set(b.title.trim().toLowerCase(), b);
    }

    const rowsToUpsert: SupabaseBookRow[] = validItems.map((item, idx) => {
      const title = item.title.trim();
      const author = item.author.trim() || 'Đang cập nhật';
      const parsedPages = parseInt(item.pages || '', 10);
      const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 160;
      const summary =
        item.summary?.trim() ||
        `Đầu sách "${title}" trích xuất từ tệp PDF ${input.file.name}.`;
      const prev = existingByTitle.get(title.toLowerCase());

      return uploadedBookToRow({
        id: prev?.id ?? `pdf-book-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        isUploaded: true,
        hasAttachedFile: Boolean(sharedFileUrl || prev?.hasAttachedFile),
        fileUrl: sharedFileUrl ?? prev?.fileUrl,
        shelfIds: [input.shelfId],
        title,
        author,
        publisher: item.publisher?.trim() || prev?.publisher,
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
        coverImageUrl: prev?.coverImageUrl,
        fileName: input.file.name,
        fileType: input.file.type || 'application/pdf',
        fileSize: input.file.size,
        sourceContent: prev?.sourceContent,
        contentUpdatedAt: prev?.contentUpdatedAt,
        hasSufficientContent: prev?.hasSufficientContent || Boolean(sharedFileUrl),
        hasVerifiedQuestionBank: prev?.hasVerifiedQuestionBank,
        uploadedBy: input.uploadedBy,
        uploadedAt: new Date().toISOString(),
      });
    });

    await upsertBooksToSupabase(rowsToUpsert);
    const refreshed = await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
    return { added: rowsToUpsert.length, books: refreshed };
  }

  const sharedBlobKey = `pdf-cat-${baseTime}-${Math.random().toString(36).slice(2, 6)}`;
  await saveBookFileBlob(sharedBlobKey, input.file);

  const newEntries: UploadedBookMeta[] = validItems.map((item, idx) => {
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
  if (isSupabaseConfigured() && adminToken) {
    const supabase = requireSupabaseClient();
    const { error } = await supabase
      .from(SUPABASE_BOOKS_TABLE)
      .delete()
      .eq('id', bookId);

    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể xóa đầu sách trên Supabase.'));
    }

    return await fetchAllBooksFromSupabaseRows({ seedIfEmpty: false });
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
