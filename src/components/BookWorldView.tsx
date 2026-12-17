import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookCheck,
  BookOpen,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Heart,
  Library,
  MessageSquareHeart,
  Plus,
  Quote,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  PRODUCT_SLOGAN,
  type BookRecord,
  type CitizenProfile,
  type LibraryLinks,
  type RecommendedBook,
} from '../types/passport';
import {
  BOOK_SHELVES,
  addInspirePost,
  fetchInspirePostsFromSupabase,
  getFavoriteBookIds,
  getInspirePosts,
  toggleFavoriteBook,
  toggleLikeInspirePost,
  type BookShelfDefinition,
  type BookShelfId,
  type InspirePost,
  type InspirePostCategory,
  type LibraryBookItem,
} from '../data/bookWorldData';
import {
  fetchLibraryBooksFromServer,
  formatFileSize,
  getBookFileBlob,
  getFileExtensionBadge,
  getUploadedBooks,
  loadCoverBlobObjectUrl,
  type UploadedBookMeta,
} from '../data/bookFileStorage';
import {
  loadUserProgressFromSupabase,
  syncUserProgressToSupabase,
} from '../data/userProgressSync';

const FANTASY_HERO_BG = '/src/assets/images/shelf_kinh_dien_1796872981730.jpg';

interface BookWorldViewProps {
  citizen: CitizenProfile;
  readBooks: BookRecord[];
  libraryLinks: LibraryLinks;
  recommendedBooks: RecommendedBook[];
  communityBookCount: number;
  isAdminInspect?: boolean;
  onGoToCheckIn: () => void;
  onAskAiAboutBook: (prompt: string) => void;
}

type SortOption = 'default' | 'title' | 'author';
type AnyLibraryBook = LibraryBookItem | UploadedBookMeta;

function isUploadedBook(book: AnyLibraryBook): book is UploadedBookMeta {
  return 'isUploaded' in book && book.isUploaded === true;
}

function normalizeTitle(t: string): string {
  return t.trim().toLowerCase().replace(/\s+/g, ' ');
}

function BookCoverArt({
  book,
  size = 'md',
}: {
  book: AnyLibraryBook;
  size?: 'sm' | 'md' | 'lg';
}) {
  const uploaded = isUploadedBook(book) ? book : null;
  const [blobCoverUrl, setBlobCoverUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    if (!uploaded?.coverBlobKey) {
      setBlobCoverUrl(null);
      return;
    }
    void loadCoverBlobObjectUrl(uploaded.coverBlobKey).then((url) => {
      if (active) setBlobCoverUrl(url);
    });
    return () => {
      active = false;
    };
  }, [uploaded?.coverBlobKey, uploaded?.coverImageUrl]);

  const sizeClass =
    size === 'lg'
      ? 'w-[184px] h-[256px]'
      : size === 'sm'
        ? 'w-[80px] h-[110px]'
        : 'w-[120px] h-[168px]';

  const resolvedCoverSrc = blobCoverUrl || uploaded?.coverImageUrl;

  if (resolvedCoverSrc && !imgFailed) {
    return (
      <div
        className={`${sizeClass} relative shrink-0 rounded-[10px] overflow-hidden shadow-[4px_8px_18px_rgba(12,35,64,0.22)] border border-slate-200/90 bg-white flex items-center justify-center`}
      >
        <img
          src={resolvedCoverSrc}
          alt={`Bìa sách ${book.title}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  const { gradientFrom, gradientTo, spineColor, accentColor, textColor, motif } = book.cover;

  return (
    <div
      style={{
        background: `linear-gradient(145deg, ${gradientFrom} 0%, ${gradientTo} 100%)`,
        color: textColor,
      }}
      className={`${sizeClass} relative shrink-0 rounded-r-[12px] rounded-l-[4px] overflow-hidden shadow-[6px_10px_20px_rgba(10,30,60,0.3)] flex flex-col justify-between p-3 select-none`}
    >
      {/* Realistic hardcover spine crease */}
      <div
        aria-hidden="true"
        style={{ backgroundColor: spineColor }}
        className="absolute inset-y-0 left-0 w-[10px] opacity-90"
      />
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-[10px] w-[2px] bg-white/25"
      />
      {/* Page thickness highlight on right edge */}
      <div
        aria-hidden="true"
        className="absolute inset-y-1.5 right-0 w-[3px] bg-gradient-to-b from-amber-50/85 via-white/90 to-amber-100/85 rounded-l-xs"
      />

      {/* Decorative framed inner border */}
      <div
        aria-hidden="true"
        style={{ borderColor: accentColor }}
        className="absolute inset-2 left-4 rounded-[6px] border opacity-35 pointer-events-none"
      />

      {/* Top genre label + emblem */}
      <div className="relative z-10 pl-2 flex items-center justify-between gap-1">
        <span
          style={{ color: accentColor }}
          className="text-[8px] font-mono uppercase tracking-wider font-bold truncate"
        >
          {book.genre}
        </span>
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
          {motif === 'lotus' && (
            <path
              d="M12 4 C14.5 8 15 12 12 16 C9 12 9.5 8 12 4 Z M12 16 C16 14 19 10 19 7 C16 9 14 11 12 16 Z M12 16 C8 14 5 10 5 7 C8 9 10 11 12 16 Z"
              fill={accentColor}
            />
          )}
          {motif === 'star' && (
            <polygon
              points="12,3 14.5,8.8 20.8,9.3 16,13.5 17.4,19.8 12,16.4 6.6,19.8 8,13.5 3.2,9.3 9.5,8.8"
              fill={accentColor}
            />
          )}
          {motif === 'castle' && (
            <path
              d="M5 19 V10 H8 V7 L10 5 L12 7 V10 H14 V7 L16 5 L18 7 V10 H19 V19 Z"
              fill={accentColor}
            />
          )}
          {motif === 'compass' && (
            <>
              <circle cx="12" cy="12" r="8" fill="none" stroke={accentColor} strokeWidth="2" />
              <polygon points="12,6 14.5,12 12,18 9.5,12" fill={accentColor} />
            </>
          )}
          {motif === 'classic' && (
            <path
              d="M4 17 Q8 14 12 16.5 Q16 14 20 17 V7 Q16 4.5 12 7 Q8 4.5 4 7 Z"
              fill={accentColor}
            />
          )}
          {motif === 'spark' && (
            <path
              d="M12 3 L14.2 9.8 L21 12 L14.2 14.2 L12 21 L9.8 14.2 L3 12 L9.8 9.8 Z"
              fill={accentColor}
            />
          )}
        </svg>
      </div>

      {/* Book Title Typography */}
      <div className="relative z-10 pl-2 my-auto py-1">
        <p
          className={`font-display font-extrabold leading-[1.18] line-clamp-4 ${
            size === 'lg' ? 'text-[17px]' : size === 'sm' ? 'text-[10px]' : 'text-[12.5px]'
          }`}
        >
          {book.title}
        </p>
      </div>

      {/* Author Imprint */}
      <div className="relative z-10 pl-2 pt-1.5 border-t border-white/20">
        <p className="text-[9.5px] opacity-90 font-semibold truncate">{book.author}</p>
      </div>
    </div>
  );
}

const POST_CATEGORY_LABELS: Record<InspirePostCategory, string> = {
  recommend: 'Giới thiệu sách hay',
  reflection: 'Cảm nhận sau khi đọc',
  inspire: 'Truyền cảm hứng đọc',
};

export function BookWorldView({
  citizen,
  readBooks,
  libraryLinks,
  recommendedBooks,
  communityBookCount,
  isAdminInspect = false,
  onGoToCheckIn,
  onAskAiAboutBook,
}: BookWorldViewProps) {
  const [activeShelfId, setActiveShelfId] = useState<BookShelfId | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [shelfSearch, setShelfSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyRead, setOnlyRead] = useState(false);

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    getFavoriteBookIds(citizen.citizenId)
  );
  const [uploadedBooks, setUploadedBooks] = useState<UploadedBookMeta[]>(() =>
    getUploadedBooks()
  );
  const [inspirePosts, setInspirePosts] = useState<InspirePost[]>(() => getInspirePosts());

  const [detailBook, setDetailBook] = useState<AnyLibraryBook | null>(null);
  const [readerModal, setReaderModal] = useState<{
    title: string;
    fileName: string;
    url: string;
    mime: string;
    textContent?: string;
  } | null>(null);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const syncBooks = () => {
      setUploadedBooks(getUploadedBooks());
      void fetchLibraryBooksFromServer().then((serverBooks) => {
        if (active) setUploadedBooks(serverBooks);
      });
    };
    const syncInspire = () => {
      if (active) setInspirePosts(getInspirePosts());
    };
    syncBooks();
    void fetchInspirePostsFromSupabase().then((posts) => {
      if (active) setInspirePosts(posts);
    });
    window.addEventListener('hcds-library-updated', syncBooks);
    window.addEventListener('hcds-inspire-updated', syncInspire);
    return () => {
      active = false;
      window.removeEventListener('hcds-library-updated', syncBooks);
      window.removeEventListener('hcds-inspire-updated', syncInspire);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const normalizedId = citizen.citizenId.trim().toUpperCase();
    setFavoriteIds(getFavoriteBookIds(citizen.citizenId));
    void loadUserProgressFromSupabase(citizen.citizenId).then(() => {
      if (active) {
        setFavoriteIds(getFavoriteBookIds(citizen.citizenId));
      }
    });
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string }>).detail;
      if (!detail?.userId || detail.userId === normalizedId) {
        setFavoriteIds(getFavoriteBookIds(citizen.citizenId));
      }
    };
    window.addEventListener('hcds-user-progress-synced', onSynced);
    return () => {
      active = false;
      window.removeEventListener('hcds-user-progress-synced', onSynced);
    };
  }, [citizen.citizenId]);

  // READ - SHARE - INSPIRE composer state
  const [postFilter, setPostFilter] = useState<'all' | InspirePostCategory>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [postCategory, setPostCategory] = useState<InspirePostCategory>('recommend');
  const [postBookTitle, setPostBookTitle] = useState('');
  const [postBookAuthor, setPostBookAuthor] = useState('');
  const [postQuote, setPostQuote] = useState('');
  const [postContent, setPostContent] = useState('');

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [failedShelfImgs, setFailedShelfImgs] = useState<Record<string, boolean>>({});

  const allCatalogBooks: AnyLibraryBook[] = uploadedBooks;

  const readBookMap = useMemo(() => {
    const map = new Map<string, BookRecord>();
    for (const b of readBooks) {
      map.set(normalizeTitle(b.title), b);
    }
    return map;
  }, [readBooks]);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 3600);
  };

  const handleToggleFavorite = (bookId: string) => {
    const next = toggleFavoriteBook(citizen.citizenId, bookId);
    setFavoriteIds(next);
    void syncUserProgressToSupabase(citizen.citizenId, { favoriteBookIds: next });
  };

  const handleOpenUploadedFile = async (book: UploadedBookMeta, mode: 'read' | 'download') => {
    let url: string | null = null;
    let shouldRevoke = false;
    let blob: Blob | null = null;

    if (book.fileUrl) {
      url = book.fileUrl;
    } else {
      blob = await getBookFileBlob(book.fileBlobKey || book.id);
      if (blob) {
        url = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
    }

    if (!url) {
      flashNotice('Không tìm thấy tệp sách đính kèm cho đầu sách này.');
      return;
    }

    if (mode === 'download') {
      const a = document.createElement('a');
      a.href = url;
      a.download = book.fileName || `${book.title}.pdf`;
      a.click();
      if (shouldRevoke) window.setTimeout(() => URL.revokeObjectURL(url!), 4000);
      return;
    }

    const lowerName = (book.fileName || '').toLowerCase();
    if (book.fileType.startsWith('text/') || lowerName.endsWith('.txt')) {
      const textContent = blob
        ? await blob.text()
        : await fetch(url).then((r) => r.text()).catch(() => '');
      setReaderModal({
        title: book.title,
        fileName: book.fileName,
        url,
        mime: 'text/plain',
        textContent,
      });
      return;
    }
    if (book.fileType === 'application/pdf' || lowerName.endsWith('.pdf') || url.endsWith('.pdf')) {
      setReaderModal({
        title: book.title,
        fileName: book.fileName || `${book.title}.pdf`,
        url,
        mime: 'application/pdf',
      });
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = book.fileName || book.title;
    a.click();
    if (shouldRevoke) window.setTimeout(() => URL.revokeObjectURL(url!), 4000);
    flashNotice(`Đang tải xuống "${book.fileName}" để mở trên thiết bị của bạn.`);
  };

  const handlePublishInspire = (e: FormEvent) => {
    e.preventDefault();
    if (!postBookTitle.trim() || !postContent.trim()) return;
    const next = addInspirePost({
      authorId: citizen.citizenId,
      authorName: citizen.fullName,
      authorClass: citizen.className,
      category: postCategory,
      bookTitle: postBookTitle,
      bookAuthor: postBookAuthor,
      quote: postQuote,
      content: postContent,
    });
    setInspirePosts(next);
    setPostBookTitle('');
    setPostBookAuthor('');
    setPostQuote('');
    setPostContent('');
    setComposerOpen(false);
    flashNotice('Đã đăng bài chia sẻ lên không gian READ – SHARE – INSPIRE!');
  };

  const handleLikePost = (postId: string) => {
    setInspirePosts(toggleLikeInspirePost(postId, citizen.citizenId));
  };

  const activeShelf: BookShelfDefinition | null = useMemo(
    () => BOOK_SHELVES.find((s) => s.id === activeShelfId) ?? null,
    [activeShelfId]
  );

  const booksInActiveShelf = useMemo(() => {
    if (!activeShelfId) return [];
    return allCatalogBooks.filter((b) => b.shelfIds.includes(activeShelfId));
  }, [activeShelfId, allCatalogBooks]);

  const genresInActiveShelf = useMemo(() => {
    return Array.from(new Set(booksInActiveShelf.map((b) => b.genre))).sort((a, b) =>
      a.localeCompare(b, 'vi')
    );
  }, [booksInActiveShelf]);

  const filteredShelfBooks = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    const list = booksInActiveShelf.filter((book) => {
      if (selectedGenre !== 'ALL' && book.genre !== selectedGenre) return false;
      if (onlyFavorites && !favoriteIds.includes(book.id)) return false;
      if (onlyRead && !readBookMap.has(normalizeTitle(book.title))) return false;
      if (!q) return true;
      return (
        book.title.toLowerCase().includes(q) ||
        book.author.toLowerCase().includes(q) ||
        book.genre.toLowerCase().includes(q) ||
        book.shortDesc.toLowerCase().includes(q)
      );
    });
    if (sortBy === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title, 'vi'));
    }
    if (sortBy === 'author') {
      return [...list].sort((a, b) => a.author.localeCompare(b.author, 'vi'));
    }
    return list;
  }, [booksInActiveShelf, shelfSearch, selectedGenre, onlyFavorites, onlyRead, favoriteIds, readBookMap, sortBy]);

  const globalSearchMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    return allCatalogBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.genre.toLowerCase().includes(q) ||
        b.shortDesc.toLowerCase().includes(q)
    );
  }, [globalSearch, allCatalogBooks]);

  const totalReadInCatalog = useMemo(
    () => allCatalogBooks.filter((b) => readBookMap.has(normalizeTitle(b.title))).length,
    [allCatalogBooks, readBookMap]
  );

  const openShelf = (shelfId: BookShelfId) => {
    setActiveShelfId(shelfId);
    setShelfSearch('');
    setSelectedGenre('ALL');
    setSortBy('default');
    setOnlyFavorites(false);
    setOnlyRead(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      {statusNotice && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-white/95 shadow-sm px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* ==================== HOME VIEW: BOOK WORLD + 6 BOOKSHELVES ==================== */}
      {!activeShelf && (
        <>
          {/* Grand 3D Fantasy Library Hero */}
          <section className="relative rounded-[28px] overflow-hidden border-2 border-white/90 shadow-[0_14px_38px_rgba(12,48,98,0.22)] bg-gradient-to-br from-[#0B3B66] via-[#0B5570] to-[#12305C] text-white">
            {!heroImgFailed && (
              <img
                src={FANTASY_HERO_BG}
                alt="Không gian thư viện tri thức 3D Book World"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity pointer-events-none"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#072B4E]/95 via-[#094765]/82 to-[#0A315B]/78 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute -right-12 -top-12 w-64 h-64 rounded-full bg-amber-300/20 blur-3xl pointer-events-none"
            />

            <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <p className="font-mono text-xs font-bold tracking-wider text-[#FDE047] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>FANTASY LIBRARY · 6 TỦ SÁCH TRI THỨC</span>
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-sm">
                  THƯ VIỆN SÁCH –{' '}
                  <span className="text-[#FFE57F]">BOOK WORLD</span>
                </h2>
                <p className="text-sm sm:text-base text-sky-100/95 leading-relaxed">
                  “{PRODUCT_SLOGAN}”
                </p>

                {/* Quick Metrics + Upload Book File CTA */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="text-xs text-sky-100/90 font-semibold flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      <strong className="font-mono text-[#FFE57F]">{BOOK_SHELVES.length}</strong> tủ sách
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="font-mono text-[#FFE57F]">{allCatalogBooks.length}</strong> đầu sách
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="font-mono text-[#6EE7B7]">{totalReadInCatalog}</strong> đã đọc
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="font-mono text-[#FBCFE8]">{favoriteIds.length}</strong> yêu thích
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Interactive Search */}
              <div className="w-full lg:w-[340px] space-y-2 shrink-0">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Tìm nhanh tên sách, tác giả, thể loại..."
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-2xl bg-white/96 text-slate-900 text-base sm:text-sm placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#FDE047]"
                  />
                </div>
                <p className="text-[11.5px] text-sky-100/85 text-right">
                  Kho sách số được cập nhật trực tiếp từ thư viện nhà trường
                </p>
              </div>
            </div>
          </section>

          {/* Instant Global Search Results (when user types in hero search) */}
          {globalSearch.trim().length > 0 && (
            <section className="bg-white/96 rounded-[24px] border border-[#CFE4FA] shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-extrabold text-[#0F2F6B]">
                  Kết quả tìm kiếm cho “{globalSearch.trim()}” ({globalSearchMatches.length} cuốn)
                </h3>
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Xóa tìm kiếm
                </button>
              </div>

              {globalSearchMatches.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  Chưa tìm thấy đầu sách khớp từ khóa. Hãy thử tìm bằng tên tác giả hoặc khám phá từng tủ sách bên dưới nhé!
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {globalSearchMatches.map((book) => {
                    const isRead = readBookMap.has(normalizeTitle(book.title));
                    const isFav = favoriteIds.includes(book.id);
                    return (
                      <div
                        key={book.id}
                        className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 flex flex-col min-[400px]:flex-row gap-3.5 sm:gap-4 items-start hover:shadow-md transition-shadow"
                      >
                        <BookCoverArt book={book} size="sm" />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-display text-sm sm:text-base font-extrabold text-[#0F2F6B] leading-snug">
                              {book.title}
                            </h4>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(book.id)}
                              aria-label={isFav ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}
                              className="min-w-[44px] min-h-[44px] -m-1.5 flex items-center justify-center text-rose-500 hover:scale-110 transition-transform cursor-pointer shrink-0"
                            >
                              <Heart
                                className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                          <p className="text-xs text-slate-600">
                            {book.author} · {book.genre}
                          </p>
                          <p className="text-xs text-slate-600 whitespace-pre-line line-clamp-3 leading-relaxed">
                            {book.shortDesc}
                          </p>
                          <div className="pt-1.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailBook(book)}
                              className="px-3.5 py-1.5 min-h-[44px] rounded-lg bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-bold cursor-pointer"
                            >
                              XEM CHI TIẾT
                            </button>
                            {isRead && (
                              <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                                <BookCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                Đã đọc
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 6 Main 3D Bookshelves Grid (3 columns x 2 rows on desktop) */}
          <section aria-label="6 Tủ sách chính Book World" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
              <div>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                  6 Tủ Sách Kỳ Diệu Trong Book World
                </h3>
                <p className="text-xs sm:text-sm text-[#174074]/85 font-medium">
                  Chọn một tủ sách chủ đề để khám phá kho đầu sách, đọc trực tuyến hoặc chia sẻ cảm nhận cùng bạn bè.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {BOOK_SHELVES.map((shelf) => {
                const shelfBooks = allCatalogBooks.filter((b) => b.shelfIds.includes(shelf.id));
                const countLabel = shelf.isCommunity
                  ? `${inspirePosts.length} bài chia sẻ · ${shelfBooks.length} file sách`
                  : `${shelfBooks.length} đầu sách`;
                const imgFailed = Boolean(failedShelfImgs[shelf.id]);

                return (
                  <article
                    key={shelf.id}
                    className={`group rounded-[24px] overflow-hidden border-2 ${shelf.theme.cardBorder} bg-gradient-to-b ${shelf.theme.cardBg} shadow-[0_10px_26px_rgba(12,46,94,0.14)] hover:shadow-[0_18px_36px_rgba(12,46,94,0.22)] hover:-translate-y-1 transition-all duration-200 flex flex-col`}
                  >
                    {/* 3D Illustrated Cover Area */}
                    <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
                      {!imgFailed ? (
                        <img
                          src={shelf.image}
                          alt={shelf.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedShelfImgs((prev) => ({ ...prev, [shelf.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#0C3559] text-[#FDE047]">
                          <Library className="w-12 h-12" aria-hidden="true" />
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent pointer-events-none"
                      />
                      <span
                        className={`absolute top-3 left-3 px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold shadow-sm ${shelf.theme.badgeBg} ${shelf.theme.badgeText}`}
                      >
                        TỦ SÁCH 0{shelf.order}
                      </span>
                      <span className="absolute bottom-2.5 right-3 text-xs font-bold text-white drop-shadow-sm font-mono tabular-nums">
                        {countLabel}
                      </span>
                    </div>

                    {/* Shelf Content & CTA */}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <h4 className="font-display text-lg font-extrabold text-[#0B224C] leading-snug">
                          {shelf.title}
                        </h4>
                        <p className="text-[11.5px] font-bold text-slate-600">
                          {shelf.tagline}
                        </p>
                        <p className="text-xs text-slate-700 leading-relaxed pt-0.5">
                          {shelf.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openShelf(shelf.id)}
                        className={`w-full min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r ${shelf.theme.buttonBg} text-white font-display text-xs sm:text-sm font-extrabold tracking-wide inline-flex items-center justify-center gap-2 shadow-sm group-hover:brightness-110 transition-all cursor-pointer`}
                      >
                        <span>KHÁM PHÁ TỦ SÁCH</span>
                        <ArrowRight
                          className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Preserved School Digital Library Folders + Top 10 Community Books */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-5 rounded-[24px] border border-[#DCEBFA] bg-gradient-to-br from-[#143772] to-[#0D2757] text-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] font-bold text-[#FDE047]">
                  KHO TÀI LIỆU SỐ NHÀ TRƯỜNG
                </p>
                <h3 className="font-display text-lg font-extrabold">
                  3 Thư mục sách trực tuyến
                </h3>
                <p className="text-xs text-blue-100/90 leading-relaxed">
                  Truy cập trực tiếp các đường dẫn kho sách mở rộng do thư viện nhà trường quản lý.
                </p>
              </div>

              <div className="space-y-2.5">
                {[
                  { label: 'Văn học & Truyện thiếu nhi', url: libraryLinks.literature },
                  { label: 'Khoa học & Khám phá', url: libraryLinks.science },
                  { label: 'Kỹ năng sống & Phát triển bản thân', url: libraryLinks.lifeSkills },
                ].map((folder) => (
                  <a
                    key={folder.label}
                    href={folder.url || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full px-4 py-3 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-xs sm:text-sm font-bold text-white flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{folder.label}</span>
                    <ExternalLink className="w-4 h-4 shrink-0 text-[#FDE047]" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </section>

            <section className="lg:col-span-7 bg-white/96 rounded-[24px] border border-[#DCEBFA] shadow-sm p-5 sm:p-6 space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#143772]">
                  Top 10 Sách hay cộng đồng đề cử
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tổng hợp tự động từ {communityBookCount} lượt hoàn thành xác nhận đọc hiểu trên AI Reading Passport - Hộ chiếu sách thông minh.
                </p>
              </div>

              <ol className="divide-y divide-slate-100">
                {recommendedBooks.slice(0, 6).map((item, idx) => (
                  <li
                    key={`${item.title}-${idx}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-mono text-sm font-bold text-[#D97706] tabular-nums w-6 shrink-0 pt-0.5">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{item.title}</p>
                        <p className="text-xs text-slate-600">{item.author}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono shrink-0 tabular-nums pl-9 sm:pl-0">
                      <span className="inline-flex items-center gap-1 text-slate-700">
                        <Star className="w-3.5 h-3.5 fill-[#FACC15] text-[#CA8A04]" aria-hidden="true" />
                        {item.avgRating}/5
                      </span>
                      <span className="font-bold text-[#1D4ED8]">{item.readCount} lượt đọc</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </>
      )}

      {/* ==================== INSIDE A BOOKSHELF (SHELVES 1-5) ==================== */}
      {activeShelf && !activeShelf.isCommunity && (
        <div className="space-y-5">
          {/* Shelf Themed Hero Banner */}
          <section
            className={`relative rounded-[26px] overflow-hidden border-2 border-white shadow-[0_12px_30px_rgba(12,46,94,0.18)] bg-gradient-to-r ${activeShelf.theme.headerGradient} text-white`}
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveShelfId(null)}
                    className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Quay lại 6 Tủ sách Book World</span>
                  </button>

                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                    {activeShelf.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-xl">
                    {activeShelf.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <span className="text-xs font-mono text-white/90 tabular-nums">
                    {booksInActiveShelf.length} đầu sách trong tủ · Chế độ đọc thư viện
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5 min-h-[190px] relative">
                <img
                  src={activeShelf.image}
                  alt={activeShelf.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </section>

          {/* Search, Genre Filter, Sort & Favorites/Read Toolbar */}
          <section className="bg-white/96 rounded-[22px] border border-[#DCEBFA] shadow-sm p-4 sm:p-5 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6 relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={shelfSearch}
                  onChange={(e) => setShelfSearch(e.target.value)}
                  placeholder="Tìm kiếm tên sách, tác giả hoặc nội dung..."
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={selectedGenre}
                  onChange={(e) => setSelectedGenre(e.target.value)}
                  aria-label="Lọc theo thể loại"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  <option value="ALL">Tất cả thể loại</option>
                  {genresInActiveShelf.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sắp xếp sách"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  <option value="default">Sắp xếp: Đề xuất</option>
                  <option value="title">Theo tên sách (A–Z)</option>
                  <option value="author">Theo tác giả (A–Z)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  onlyFavorites
                    ? 'bg-rose-600 text-white'
                    : 'bg-[#F3F6FA] text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-white' : ''}`} aria-hidden="true" />
                <span>Sách yêu thích</span>
              </button>

              <button
                type="button"
                onClick={() => setOnlyRead((v) => !v)}
                className={`px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  onlyRead
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#F3F6FA] text-slate-700 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                <BookCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sách em đã đọc</span>
              </button>

              <span className="ml-auto text-xs text-slate-500 font-mono tabular-nums">
                Hiển thị {filteredShelfBooks.length}/{booksInActiveShelf.length} cuốn
              </span>
            </div>
          </section>

          {/* Books Catalog Grid */}
          {filteredShelfBooks.length === 0 ? (
            <div className="bg-white/95 rounded-[22px] border border-[#DCEBFA] p-10 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-sky-400 mx-auto" aria-hidden="true" />
              {booksInActiveShelf.length === 0 ? (
                <>
                  <p className="font-display text-base font-bold text-[#0F2F6B]">
                    Tủ sách này hiện chưa có đầu sách nào được tải lên.
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Quản trị viên có thể đẩy file Excel danh mục hoặc file PDF vào tủ sách này từ Trang Quản Trị.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-base font-bold text-[#0F2F6B]">
                    Chưa có đầu sách nào khớp với bộ lọc hiện tại.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShelfSearch('');
                      setSelectedGenre('ALL');
                      setOnlyFavorites(false);
                      setOnlyRead(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                  >
                    Hiển thị lại toàn bộ tủ sách
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredShelfBooks.map((book, idx) => {
                const uploaded = isUploadedBook(book) ? book : null;
                const hasFile = Boolean(uploaded && uploaded.hasAttachedFile !== false && uploaded.fileName);
                const matchedRead = readBookMap.get(normalizeTitle(book.title));
                const isFav = favoriteIds.includes(book.id);

                return (
                  <article
                    key={book.id}
                    className="bg-white/96 rounded-[22px] border border-[#DCEBFA] shadow-sm hover:shadow-md transition-all p-4 sm:p-5 flex flex-col min-[400px]:flex-row gap-3.5 sm:gap-4 items-start"
                  >
                    <BookCoverArt book={book} size="md" />

                    <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[162px] gap-2 w-full">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-base sm:text-[17px] font-extrabold text-[#0B224C] leading-snug">
                            <span className="font-mono text-xs font-bold text-[#0284C7] mr-1.5">
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            {book.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(book.id)}
                            aria-label={isFav ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}
                            className="min-w-[44px] min-h-[44px] -m-1.5 flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Heart
                              className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        <p className="text-xs font-semibold text-slate-600">
                          Tác giả: <span className="text-slate-800">{book.author}</span>
                          {book.publisher && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{book.publisher}</span>
                            </>
                          )}
                        </p>

                        <p className="text-[11px] font-medium text-slate-500">
                          <span className="text-[#1D4ED8] font-bold">{book.genre}</span>
                          <span aria-hidden="true"> · </span>
                          <span>Năm {book.year}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{book.pagesLabel || book.pages} trang</span>
                        </p>

                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line max-h-44 overflow-y-auto pr-1 pt-0.5">
                          {book.shortDesc}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] font-bold">
                          {matchedRead && (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <BookCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              Đã đọc ({matchedRead.quizScorePercent}%)
                            </span>
                          )}
                          {hasFile && uploaded && (
                            <span className="font-mono text-[#0284C7] inline-flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              {getFileExtensionBadge(uploaded.fileName)} · {formatFileSize(uploaded.fileSize)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDetailBook(book)}
                          className="px-3.5 py-2 min-h-[44px] rounded-xl bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-extrabold tracking-wide cursor-pointer transition-colors"
                        >
                          XEM CHI TIẾT
                        </button>
                        {hasFile && uploaded && (
                          <button
                            type="button"
                            onClick={() => void handleOpenUploadedFile(uploaded, 'read')}
                            className="px-3.5 py-2 min-h-[44px] rounded-xl border border-[#0284C7] text-[#0369A1] hover:bg-sky-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Đọc file</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== SHELF 6: READ – SHARE – INSPIRE COMMUNITY ==================== */}
      {activeShelf && activeShelf.isCommunity && (
        <div className="space-y-5">
          {/* Community Hero */}
          <section className="relative rounded-[26px] overflow-hidden border-2 border-white shadow-[0_12px_30px_rgba(12,46,94,0.18)] bg-gradient-to-r from-[#0C4A6E] via-[#0369A1] to-[#0F766E] text-white">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveShelfId(null)}
                    className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Quay lại 6 Tủ sách Book World</span>
                  </button>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
                    READ – SHARE – INSPIRE
                  </h2>
                  <p className="text-xs sm:text-sm text-sky-100 leading-relaxed max-w-xl">
                    Không gian kết nối cộng đồng học sinh yêu sách: giới thiệu cuốn sách yêu thích, chia sẻ cảm nhận sau khi đọc và lan tỏa nguồn cảm hứng đọc sách mỗi ngày!
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {!isAdminInspect && (
                    <button
                      type="button"
                      onClick={() => setComposerOpen((v) => !v)}
                      className="px-4 py-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#FFE575] to-[#F59E0B] hover:brightness-105 text-[#2B1700] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>{composerOpen ? 'Đóng khung viết bài' : 'Viết bài chia sẻ cảm hứng'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 min-h-[190px] relative">
                <img
                  src={activeShelf.image}
                  alt="Không gian READ SHARE INSPIRE"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </section>

          {/* Post Composer Form */}
          {composerOpen && !isAdminInspect && (
            <form
              onSubmit={handlePublishInspire}
              className="bg-white/98 rounded-[22px] border-2 border-[#7DD3FC] shadow-md p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-extrabold text-[#0C4A6E] inline-flex items-center gap-2">
                  <MessageSquareHeart className="w-5 h-5 text-[#0284C7]" aria-hidden="true" />
                  <span>Chia sẻ cuốn sách & cảm hứng của {citizen.fullName}</span>
                </h3>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['recommend', 'reflection', 'inspire'] as InspirePostCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPostCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      postCategory === cat
                        ? 'bg-[#0369A1] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-sky-50'
                    }`}
                  >
                    {POST_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên cuốn sách muốn chia sẻ *
                  </label>
                  <input
                    type="text"
                    required
                    value={postBookTitle}
                    onChange={(e) => setPostBookTitle(e.target.value)}
                    placeholder="Ví dụ: Hoàng tử bé, Búp sen xanh..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tác giả
                  </label>
                  <input
                    type="text"
                    value={postBookAuthor}
                    onChange={(e) => setPostBookAuthor(e.target.value)}
                    placeholder="Ví dụ: Antoine de Saint-Exupéry"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Câu trích dẫn em tâm đắc (không bắt buộc)
                </label>
                <input
                  type="text"
                  value={postQuote}
                  onChange={(e) => setPostQuote(e.target.value)}
                  placeholder="Ghi lại 1 câu nói khiến em nhớ mãi..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cảm nhận / Lời nhắn truyền cảm hứng *
                </label>
                <textarea
                  required
                  rows={3}
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="Chia sẻ điều thú vị nhất em học được từ cuốn sách hoặc lý do bạn bè nên đọc..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 min-h-[44px] rounded-xl bg-[#0369A1] hover:bg-[#075985] text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Đăng bài chia sẻ
                </button>
              </div>
            </form>
          )}

          {/* Uploaded community books (shown with full cover & verbatim summary) */}
          {booksInActiveShelf.length > 0 && (
            <section className="bg-white/95 rounded-[22px] border border-[#DCEBFA] p-5 space-y-4">
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0C4A6E]">
                Đầu sách cộng đồng trong tủ ({booksInActiveShelf.length} cuốn)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {booksInActiveShelf.map((book) => {
                  const uploaded = isUploadedBook(book) ? book : null;
                  const hasFile = Boolean(uploaded && (uploaded.fileUrl || (uploaded.hasAttachedFile !== false && uploaded.fileName)));
                  return (
                    <article
                      key={book.id}
                      className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 flex flex-col min-[400px]:flex-row gap-3.5 sm:gap-4 items-start hover:shadow-md transition-shadow"
                    >
                      <BookCoverArt book={book} size="sm" />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <h4 className="font-display text-sm sm:text-base font-extrabold text-[#0B224C] leading-snug">
                          {book.title}
                        </h4>
                        <p className="text-xs text-slate-600">
                          {book.author}
                          {book.publisher ? ` · ${book.publisher}` : ''}
                        </p>
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line line-clamp-4">
                          {book.shortDesc}
                        </p>
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailBook(book)}
                            className="px-3.5 py-2 min-h-[44px] rounded-lg bg-[#0369A1] hover:bg-[#075985] text-white text-xs font-bold cursor-pointer"
                          >
                            XEM CHI TIẾT
                          </button>
                          {hasFile && uploaded && (
                            <button
                              type="button"
                              onClick={() => void handleOpenUploadedFile(uploaded, 'read')}
                              className="px-3.5 py-2 min-h-[44px] rounded-lg border border-[#0284C7] text-[#0369A1] hover:bg-sky-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Đọc file</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Pills + Community Feed */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'Tất cả bài chia sẻ' },
                { id: 'recommend', label: 'Giới thiệu sách hay' },
                { id: 'reflection', label: 'Cảm nhận sau khi đọc' },
                { id: 'inspire', label: 'Truyền cảm hứng đọc' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setPostFilter(pill.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  postFilter === pill.id
                    ? 'bg-[#0369A1] text-white shadow-xs'
                    : 'bg-white/90 text-slate-700 hover:bg-white border border-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {inspirePosts
              .filter((p) => postFilter === 'all' || p.category === postFilter)
              .map((post) => {
                const liked = post.likedBy.includes(citizen.citizenId.toUpperCase());
                return (
                  <article
                    key={post.id}
                    className="bg-white/96 rounded-[22px] border border-[#DCEBFA] shadow-sm p-5 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-bold text-[#0B224C]">{post.authorName}</span>
                          <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-600">Lớp {post.authorClass}</span>
                        </div>
                        <span className="font-semibold text-[#0284C7]">
                          {POST_CATEGORY_LABELS[post.category]}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#F2F9FF] border border-[#DCEBFA] px-3.5 py-2.5">
                        <p className="font-display text-sm font-extrabold text-[#0F2F6B]">
                          {post.bookTitle}
                        </p>
                        <p className="text-[11.5px] text-slate-600">{post.bookAuthor}</p>
                      </div>

                      {post.quote && (
                        <p className="text-xs italic text-slate-700 flex items-start gap-2">
                          <Quote className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>“{post.quote}”</span>
                        </p>
                      )}

                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {post.content}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {new Date(post.createdAt).toLocaleDateString('vi-VN')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleLikePost(post.id)}
                        className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          liked
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-slate-50 text-slate-600 hover:bg-rose-50 hover:text-rose-600'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-rose-500' : ''}`} aria-hidden="true" />
                        <span className="font-mono tabular-nums">{post.likedBy.length}</span>
                        <span>Truyền cảm hứng</span>
                      </button>
                    </div>
                  </article>
                );
              })}
          </div>
        </div>
      )}

      {/* ==================== BOOK DETAIL MODAL ==================== */}
      {detailBook && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết sách ${detailBook.title}`}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-[26px] border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <p className="font-mono text-xs font-bold text-[#1D4ED8] uppercase tracking-wider">
                Chi tiết tác phẩm · Book World
              </p>
              <button
                type="button"
                onClick={() => setDetailBook(null)}
                aria-label="Đóng chi tiết sách"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-7 space-y-5">
              <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-start">
                <BookCoverArt book={detailBook} size="lg" />

                <div className="flex-1 space-y-2.5 text-center sm:text-left">
                  <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C] leading-snug">
                    {detailBook.title}
                  </h3>
                  <p className="text-sm font-semibold text-slate-700">
                    Tác giả: <strong className="text-[#143772]">{detailBook.author}</strong>
                    {detailBook.publisher && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Nhà xuất bản: <strong>{detailBook.publisher}</strong></span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-600">
                    {detailBook.genre} · {detailBook.ageGroup} · {detailBook.pagesLabel || detailBook.pages} trang · Năm XB: {detailBook.year}
                  </p>

                  {(() => {
                    const matched = readBookMap.get(normalizeTitle(detailBook.title));
                    if (!matched) return null;
                    return (
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-800 font-semibold">
                        ✓ Em đã hoàn thành cuốn sách này trên Hộ chiếu ({matched.quizScorePercent}% điểm AI ·{' '}
                        {new Date(matched.completedAt).toLocaleDateString('vi-VN')})
                      </div>
                    );
                  })()}

                  {isUploadedBook(detailBook) && detailBook.hasAttachedFile !== false && detailBook.fileName && (
                    <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2 text-xs text-sky-900 space-y-1">
                      <p className="font-bold">
                        Tệp đính kèm: {detailBook.fileName} ({formatFileSize(detailBook.fileSize)})
                      </p>
                      <p className="text-[11px] text-sky-700">
                        Tải lên bởi {detailBook.uploadedBy}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(detailBook.id)}
                      className={`px-3.5 py-2 min-h-[44px] rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        favoriteIds.includes(detailBook.id)
                          ? 'bg-rose-50 border-rose-300 text-rose-700'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          favoriteIds.includes(detailBook.id) ? 'fill-rose-500 text-rose-500' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {favoriteIds.includes(detailBook.id) ? 'Đã thích' : 'Yêu thích'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const title = detailBook.title;
                        const author = detailBook.author;
                        setDetailBook(null);
                        onAskAiAboutBook(
                          `Hãy giới thiệu ngắn gọn và nêu điểm thú vị nhất của cuốn sách "${title}" (${author}) giúp mình nhé!`
                        );
                      }}
                      className="px-3.5 py-2 min-h-[44px] rounded-xl border border-[#0284C7] bg-sky-50 hover:bg-sky-100 text-[#0369A1] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bot className="w-4 h-4" aria-hidden="true" />
                      <span>Hỏi Robot AI về cuốn này</span>
                    </button>

                    {!isAdminInspect && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailBook(null);
                          onGoToCheckIn();
                        }}
                        className="px-4 py-2 min-h-[44px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#174099] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Check-in đọc sách</span>
                      </button>
                    )}
                  </div>

                  {isUploadedBook(detailBook) && detailBook.hasAttachedFile !== false && detailBook.fileName && (
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenUploadedFile(detailBook, 'read')}
                        className="px-4 py-2 min-h-[44px] rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Mở đọc tệp sách</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleOpenUploadedFile(detailBook, 'download')}
                        className="px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>Tải xuống</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <h4 className="font-display text-sm font-extrabold text-[#0F2F6B]">
                  Giới thiệu nội dung
                </h4>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {detailBook.fullSummary}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-display text-sm font-extrabold text-[#0F2F6B]">
                  Giá trị & điểm nổi bật
                </h4>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
                  {detailBook.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Star
                        className="w-4 h-4 text-[#F59E0B] fill-[#FACC15] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== BUILT-IN BOOK READER MODAL (PDF / TXT) ==================== */}
      {readerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Đọc sách ${readerModal.title}`}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
        >
          <div className="bg-white w-full max-w-5xl h-[88vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0B224C] truncate">
                  {readerModal.title}
                </h3>
                <p className="text-xs text-slate-500 font-mono truncate">{readerModal.fileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={readerModal.url}
                  download={readerModal.fileName}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tải xuống</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(readerModal.url);
                    setReaderModal(null);
                  }}
                  aria-label="Đóng trình đọc sách"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 overflow-hidden">
              {readerModal.mime === 'application/pdf' ? (
                <iframe
                  src={readerModal.url}
                  title={readerModal.title}
                  className="w-full h-full border-0"
                />
              ) : (
                <div className="h-full overflow-y-auto p-6 sm:p-8 bg-[#FFFDF8]">
                  <pre className="whitespace-pre-wrap font-sans text-sm sm:text-base text-slate-800 leading-relaxed max-w-3xl mx-auto">
                    {readerModal.textContent}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
