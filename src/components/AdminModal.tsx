import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Library,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdminAuthError,
  loginAdminWithGmail,
  registerAdminWithGmail,
  updateAdminRolesInSupabase,
  verifyAdminSessionInSupabase,
} from '../data/adminAuthClient';
import type { BookApprovalStatus, LibraryLinks } from '../types/passport';
import {
  addSchoolRosterStudent,
  approveAllPendingBooks,
  buildCsvReport,
  computeAllCitizenStats,
  computeCitizenStats,
  deleteBookRecord,
  deleteRosterBatch,
  deleteStudentEverywhere,
  getAllBooks,
  getAllCitizens,
  getCurrentSchoolYear,
  getRosterBatches,
  getSchoolRoster,
  importSchoolStudentsFromFile,
  isBookApproved,
  isBookPending,
  isBookRejected,
  normalizeCitizenId,
  purgeLegacyClientAdminStorage,
  reviewBookSubmission,
  saveLibraryLinks,
  syncBooksFromServer,
  syncRosterFromServer,
} from '../data/passportStore';
import { AvatarStamp } from './AvatarStamp';
import { AdminExcelUploadPanel, type ExcelUploadTarget } from './AdminExcelUploadPanel';
import type { AdminLoginSessionPayload } from './LoginPassportView';
import { BOOK_SHELVES, type BookShelfId } from '../data/bookWorldData';
import {
  checkBookHasLocalSourceContent,
  fetchBookSourceContent,
  fetchLibraryBooksFromServer,
  formatFileSize,
  getFileExtensionBadge,
  getUploadedBooks,
  importCatalogBooksFromPdf,
  loadCoverBlobObjectUrl,
  removeUploadedBook,
  syncLocalBooksToServer,
  updateUploadedBookContent,
  updateUploadedBookCover,
  updateUploadedBookDetails,
  updateUploadedBookShelf,
  uploadBookToLibrary,
  type ExtractedPdfBookInput,
  type UploadedBookMeta,
} from '../data/bookFileStorage';
import {
  deleteUserProgressFromSupabase,
  syncAllUsersProgressFromSupabase,
  syncUserProgressToSupabase,
} from '../data/userProgressSync';
import {
  downloadRankingReportXlsx,
  downloadStudentsTemplateXlsx,
  extractStudentsFromRows,
  parseSpreadsheetFile,
} from '../utils/excelHelper';

interface AdminModalProps {
  open: boolean;
  libraryLinks: LibraryLinks;
  externalSession?: AdminLoginSessionPayload | null;
  onExternalSessionChange?: (next: AdminLoginSessionPayload | null) => void;
  onClose: () => void;
  onInspectCitizen: (citizenId: string) => void;
  onDataUpdated: () => void;
  onLibraryLinksUpdated: (links: LibraryLinks) => void;
}

type AdminTab = 'approvals' | 'stats' | 'users' | 'roster' | 'library' | 'admins' | 'viewers';

function AdminBookThumb({ book }: { book: UploadedBookMeta }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!book.coverBlobKey) {
      setBlobUrl(null);
      return;
    }
    void loadCoverBlobObjectUrl(book.coverBlobKey).then((url) => {
      if (active) setBlobUrl(url);
    });
    return () => {
      active = false;
    };
  }, [book.coverBlobKey, book.coverImageUrl]);

  const src = blobUrl || book.coverImageUrl;
  if (src) {
    return (
      <img
        src={src}
        alt={`Bìa ${book.title}`}
        referrerPolicy="no-referrer"
        className="w-9 h-12 rounded border border-slate-200 bg-white object-contain shrink-0"
      />
    );
  }
  return (
    <div
      style={{
        background: `linear-gradient(145deg, ${book.cover.gradientFrom}, ${book.cover.gradientTo})`,
      }}
      className="w-9 h-12 rounded border border-slate-200 flex items-center justify-center text-white/80 shrink-0"
      aria-hidden="true"
    >
      <ImageIcon className="w-3.5 h-3.5" />
    </div>
  );
}

export function AdminModal({
  open,
  libraryLinks,
  externalSession = null,
  onExternalSessionChange,
  onClose,
  onInspectCitizen,
  onDataUpdated,
  onLibraryLinksUpdated,
}: AdminModalProps) {
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [approvalFilter, setApprovalFilter] = useState<BookApprovalStatus>('pending');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Roster form & CSV upload
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newClass, setNewClass] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterMessage, setRosterMessage] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  // Pagination state (50 rows/page) so large school rosters (700–5,000+ students) scroll smoothly
  const ADMIN_PAGE_SIZE = 50;
  const [statsPage, setStatsPage] = useState(1);
  const [usersPage, setUsersPage] = useState(1);
  const [rosterPage, setRosterPage] = useState(1);
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const deferredRosterSearch = useDeferredValue(rosterSearch);

  // Library links & uploaded book files form
  const [litLink, setLitLink] = useState(libraryLinks.literature);
  const [sciLink, setSciLink] = useState(libraryLinks.science);
  const [lifeLink, setLifeLink] = useState(libraryLinks.lifeSkills);
  const [libSavedMsg, setLibSavedMsg] = useState<string | null>(null);
  const [uploadedLibraryBooks, setUploadedLibraryBooks] = useState<UploadedBookMeta[]>(() =>
    getUploadedBooks()
  );
  const [adminUploadShelf, setAdminUploadShelf] = useState<BookShelfId | ''>('');
  const [shelfPromptAction, setShelfPromptAction] = useState<
    'excel-books' | 'pdf-catalog' | 'pdf-single' | null
  >(null);
  const [adminBookTitle, setAdminBookTitle] = useState('');
  const [adminBookAuthor, setAdminBookAuthor] = useState('');
  const [adminBookPublisher, setAdminBookPublisher] = useState('');
  const [adminBookYear, setAdminBookYear] = useState(String(new Date().getFullYear()));
  const [adminBookPages, setAdminBookPages] = useState('');
  const [adminBookGenre, setAdminBookGenre] = useState('');
  const [adminBookDesc, setAdminBookDesc] = useState('');
  const [adminBookCover, setAdminBookCover] = useState<string | undefined>(undefined);
  const [adminBookFile, setAdminBookFile] = useState<File | null>(null);
  const [adminUploadBusy, setAdminUploadBusy] = useState(false);
  const [adminUploadMsg, setAdminUploadMsg] = useState<string | null>(null);
  const [adminUploadErr, setAdminUploadErr] = useState<string | null>(null);
  const adminBookFileRef = useRef<HTMLInputElement>(null);
  const adminBookCoverRef = useRef<HTMLInputElement>(null);
  const adminPdfCatalogRef = useRef<HTMLInputElement>(null);
  const pendingPdfCatalogShelfRef = useRef<BookShelfId | null>(null);
  const replaceBookCoverRef = useRef<HTMLInputElement>(null);
  const [replaceCoverBookId, setReplaceCoverBookId] = useState<string | null>(null);
  const [aiCoverSearching, setAiCoverSearching] = useState(false);
  const [aiRowCoverBookId, setAiRowCoverBookId] = useState<string | null>(null);

  // Edit existing book details modal state
  const [editBookTarget, setEditBookTarget] = useState<UploadedBookMeta | null>(null);
  const [editBookShelf, setEditBookShelf] = useState<BookShelfId>('thieu-nhi');
  const [editBookTitle, setEditBookTitle] = useState('');
  const [editBookAuthor, setEditBookAuthor] = useState('');
  const [editBookPublisher, setEditBookPublisher] = useState('');
  const [editBookYear, setEditBookYear] = useState('');
  const [editBookPages, setEditBookPages] = useState('');
  const [editBookGenre, setEditBookGenre] = useState('');
  const [editBookDesc, setEditBookDesc] = useState('');
  const [editBookBusy, setEditBookBusy] = useState(false);
  const [editBookErr, setEditBookErr] = useState<string | null>(null);

  // Server-verified Admin Bearer session (held strictly in React memory, never in browser storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<'admin' | 'viewer'>('admin');
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [loginAuthMode, setLoginAuthMode] = useState<'login' | 'register'>('login');
  const [loginEmailInput, setLoginEmailInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [unregisteredGmail, setUnregisteredGmail] = useState<string | null>(null);

  // Excel upload drawer state
  const [showExcelUploader, setShowExcelUploader] = useState(false);
  const [excelUploaderTarget, setExcelUploaderTarget] = useState<ExcelUploadTarget>('students');
  const adminScrollRef = useRef<HTMLDivElement>(null);

  const openExcelUploader = (targetMode: ExcelUploadTarget) => {
    setExcelUploaderTarget(targetMode);
    setShowExcelUploader(true);
    window.requestAnimationFrame(() => {
      adminScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  // Role management forms (backed by server)
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [viewerEmailInput, setViewerEmailInput] = useState('');
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const [viewerEmails, setViewerEmails] = useState<string[]>([]);

  // Book source content & verified question bank editor modal
  const [contentEditBook, setContentEditBook] = useState<UploadedBookMeta | null>(null);
  const [contentEditText, setContentEditText] = useState('');
  const [contentEditFile, setContentEditFile] = useState<File | null>(null);
  const [contentEditLoading, setContentEditLoading] = useState(false);
  const [contentEditBusy, setContentEditBusy] = useState(false);
  const [contentEditMsg, setContentEditMsg] = useState<string | null>(null);
  const [contentEditErr, setContentEditErr] = useState<string | null>(null);
  const [contentEditBankSummary, setContentEditBankSummary] = useState<{
    memoryPairs: number;
    clueChallenges: number;
    treasureQuestions: number;
    rejectedCount: number;
  } | null>(null);
  const contentEditFileRef = useRef<HTMLInputElement>(null);

  // Purge any legacy client-side admin storage keys once
  useEffect(() => {
    purgeLegacyClientAdminStorage();
  }, []);

  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;

  // Hydrate authenticated session when Admin signs in directly from the main Student/Admin login screen
  useEffect(() => {
    if (!externalSession) return;
    setAdminToken(externalSession.token);
    setSessionEmail(externalSession.email);
    setActiveRole(externalSession.role);
    setIsPrimaryAdmin(externalSession.isPrimaryAdmin);
  }, [externalSession]);

  // Refresh auth status, server library books, server roster batches, and book submissions whenever Admin modal opens
  useEffect(() => {
    if (!open) {
      setShowExcelUploader(false);
      setShelfPromptAction(null);
      return;
    }
    let cancelled = false;

    void fetchLibraryBooksFromServer().then((serverBooks) => {
      if (!cancelled) setUploadedLibraryBooks(serverBooks);
    });

    void Promise.all([
      syncAllUsersProgressFromSupabase(),
      syncRosterFromServer(),
      syncBooksFromServer(),
    ]).then(() => {
      if (!cancelled) {
        setRefreshTick((t) => t + 1);
      }
    });

    const loadStatus = async () => {
      try {
        const currentToken = adminTokenRef.current ?? externalSession?.token ?? null;
        if (currentToken) {
          const verified = await verifyAdminSessionInSupabase(currentToken);
          if (!cancelled && verified) {
            setAdminToken(verified.token);
            setSessionEmail(verified.email);
            setActiveRole(verified.role === 'viewer' ? 'viewer' : 'admin');
            setIsPrimaryAdmin(Boolean(verified.isPrimary));
            setAdminEmails(Array.isArray(verified.adminEmails) ? verified.adminEmails : []);
            setViewerEmails(Array.isArray(verified.viewerEmails) ? verified.viewerEmails : []);
            return;
          }
          if (!cancelled && !verified) {
            setAdminToken(null);
            setSessionEmail(null);
            onExternalSessionChange?.(null);
          }
        }
      } catch {
        // Keep current state on transient error
      }
    };

    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Once an Admin is authenticated, automatically sync any legacy browser-local books up to the server
  useEffect(() => {
    if (!open || !adminToken || activeRole !== 'admin') return;
    let cancelled = false;
    void syncLocalBooksToServer(adminToken).then((syncedBooks) => {
      if (!cancelled) {
        setUploadedLibraryBooks(syncedBooks);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, adminToken, activeRole]);

  const citizens = useMemo(() => {
    if (!open) return [];
    void refreshTick;
    return getAllCitizens();
  }, [refreshTick, open]);

  const books = useMemo(() => {
    if (!open) return [];
    void refreshTick;
    return getAllBooks();
  }, [refreshTick, open]);

  const roster = useMemo(() => {
    if (!open) return [];
    void refreshTick;
    return getSchoolRoster();
  }, [refreshTick, open]);

  const rosterBatches = useMemo(() => {
    if (!open) return [];
    void refreshTick;
    return getRosterBatches();
  }, [refreshTick, open]);

  const approvedBooks = useMemo(() => books.filter(isBookApproved), [books]);
  const pendingBookItems = useMemo(() => books.filter(isBookPending), [books]);
  const rejectedBookItems = useMemo(() => books.filter(isBookRejected), [books]);

  const citizensByIdMap = useMemo(
    () => new Map(citizens.map((c) => [normalizeCitizenId(c.citizenId), c])),
    [citizens]
  );

  const uniqueClasses = useMemo(
    () => Array.from(new Set(citizens.map((c) => c.className).filter(Boolean))).sort(),
    [citizens]
  );

  // Single O(N log N) batch computation cached in useMemo (replaces O(N^2 log N) loop on every render!)
  const enrichedRows = useMemo(() => {
    if (!open || citizens.length === 0) return [];
    const statsMap = computeAllCitizenStats(books, citizens);
    return citizens.map((c) => {
      const cid = normalizeCitizenId(c.citizenId);
      return {
        citizen: c,
        stats: statsMap.get(cid) ?? computeCitizenStats(cid, books, citizens),
      };
    });
  }, [open, citizens, books]);

  const sortedStatsRows = useMemo(
    () => [...enrichedRows].sort((a, b) => a.stats.overallRank - b.stats.overallRank),
    [enrichedRows]
  );

  const filteredCitizens = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();
    return enrichedRows.filter(({ citizen: c }) => {
      const matchesBatch =
        batchFilter === 'ALL' ||
        (batchFilter === 'UPLOADED_ONLY'
          ? Boolean(c.sourceBatchId || c.sourceFileName)
          : c.sourceBatchId === batchFilter);
      if (!matchesBatch) return false;
      if (classFilter !== 'ALL' && c.className !== classFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.citizenId.toLowerCase().includes(q) ||
        c.nickname.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        (c.sourceFileName ?? '').toLowerCase().includes(q)
      );
    });
  }, [enrichedRows, batchFilter, classFilter, deferredSearchTerm]);

  const filteredRoster = useMemo(() => {
    const q = deferredRosterSearch.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.citizenId.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
    );
  }, [roster, deferredRosterSearch]);

  useEffect(() => {
    setUsersPage(1);
  }, [deferredSearchTerm, classFilter, batchFilter]);

  useEffect(() => {
    setRosterPage(1);
  }, [deferredRosterSearch, roster.length]);

  useEffect(() => {
    setStatsPage(1);
  }, [sortedStatsRows.length]);

  if (!open) return null;

  const isAuthenticated = Boolean(adminToken && sessionEmail);

  const applyAdminSessionResult = (data: Awaited<ReturnType<typeof loginAdminWithGmail>>) => {
    setAdminToken(data.token);
    setSessionEmail(data.email);
    setActiveRole(data.role === 'viewer' ? 'viewer' : 'admin');
    setIsPrimaryAdmin(Boolean(data.isPrimary));
    setAdminEmails(Array.isArray(data.adminEmails) ? data.adminEmails : []);
    setViewerEmails(Array.isArray(data.viewerEmails) ? data.viewerEmails : []);
    setLoginEmailInput('');
    setUnregisteredGmail(null);
    onExternalSessionChange?.({
      token: data.token,
      email: data.email,
      role: data.role === 'viewer' ? 'viewer' : 'admin',
      isPrimaryAdmin: Boolean(data.isPrimary),
      configuredViaEnv: Boolean(data.configuredViaEnv),
    });
    setTab(data.role === 'admin' ? 'approvals' : 'stats');
    setActionBanner(
      data.registered
        ? data.alreadyRegistered
          ? `Đăng nhập Quản trị viên thành công (${data.email}).`
          : `Đã đăng ký Gmail Quản trị viên và đăng nhập thành công (${data.email}).`
        : data.role === 'admin'
          ? `Đăng nhập Quản trị viên thành công (${data.email}).`
          : `Đăng nhập chế độ Người xem báo cáo (${data.email}).`
    );
  };

  const handleAdminEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setUnregisteredGmail(null);
    setLoginBusy(true);
    const cleaned = loginEmailInput.trim().toLowerCase();
    try {
      const data =
        loginAuthMode === 'register'
          ? await registerAdminWithGmail(cleaned)
          : await loginAdminWithGmail(cleaned);
      applyAdminSessionResult(data);
    } catch (err) {
      if (err instanceof AdminAuthError && err.notRegistered) {
        setUnregisteredGmail(cleaned);
      }
      setLoginError(err instanceof Error ? err.message : 'Không thể đăng nhập trang quản trị.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleQuickRegisterUnregisteredGmail = async () => {
    if (!unregisteredGmail) return;
    setLoginError(null);
    setLoginBusy(true);
    try {
      const data = await registerAdminWithGmail(unregisteredGmail);
      applyAdminSessionResult(data);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Không thể đăng ký Gmail quản trị.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleAdminLogout = () => {
    setAdminToken(null);
    setSessionEmail(null);
    setIsPrimaryAdmin(false);
    setShowExcelUploader(false);
    setLoginError(null);
    setActionBanner(null);
    onExternalSessionChange?.(null);
  };

  const configuredLibCount = [
    libraryLinks.literature,
    libraryLinks.science,
    libraryLinks.lifeSkills,
  ].filter((v) => v.trim().length > 0).length;

  const statsTotalPages = Math.max(1, Math.ceil(sortedStatsRows.length / ADMIN_PAGE_SIZE));
  const safeStatsPage = Math.min(statsPage, statsTotalPages);
  const pagedStatsRows = sortedStatsRows.slice(
    (safeStatsPage - 1) * ADMIN_PAGE_SIZE,
    safeStatsPage * ADMIN_PAGE_SIZE
  );

  const usersTotalPages = Math.max(1, Math.ceil(filteredCitizens.length / ADMIN_PAGE_SIZE));
  const safeUsersPage = Math.min(usersPage, usersTotalPages);
  const pagedCitizens = filteredCitizens.slice(
    (safeUsersPage - 1) * ADMIN_PAGE_SIZE,
    safeUsersPage * ADMIN_PAGE_SIZE
  );

  const rosterTotalPages = Math.max(1, Math.ceil(filteredRoster.length / ADMIN_PAGE_SIZE));
  const safeRosterPage = Math.min(rosterPage, rosterTotalPages);
  const pagedRoster = filteredRoster.slice(
    (safeRosterPage - 1) * ADMIN_PAGE_SIZE,
    safeRosterPage * ADMIN_PAGE_SIZE
  );

  const flashBanner = (msg: string) => {
    setActionBanner(msg);
    window.setTimeout(() => {
      setActionBanner((cur) => (cur === msg ? null : cur));
    }, 3600);
  };

  const handleReload = () => {
    void Promise.all([
      syncAllUsersProgressFromSupabase(),
      syncRosterFromServer(),
      syncBooksFromServer(),
      fetchLibraryBooksFromServer().then((srv) => setUploadedLibraryBooks(srv)),
    ]).then(() => {
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      flashBanner('Đã tải lại dữ liệu duyệt sách, danh sách người dùng và thư viện.');
    });
  };

  const handleReviewBook = async (bookId: string, decision: BookApprovalStatus) => {
    setReviewBusyId(bookId);
    try {
      const targetBook = books.find((b) => b.id === bookId);
      const note = reviewNotes[bookId] ?? '';
      await reviewBookSubmission(bookId, decision, note, adminToken);
      if (targetBook) {
        await syncUserProgressToSupabase(targetBook.citizenId);
      }
      setReviewNotes((prev) => {
        const next = { ...prev };
        delete next[bookId];
        return next;
      });
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      flashBanner(
        decision === 'approved'
          ? 'Đã phê duyệt & công nhận cuốn sách vào Hộ chiếu học sinh!'
          : decision === 'rejected'
            ? 'Đã từ chối bản ghi sách (không tính vào tổng số sách).'
            : 'Đã chuyển cuốn sách về trạng thái chờ duyệt.'
      );
    } catch (err) {
      flashBanner(err instanceof Error ? err.message : 'Không thể cập nhật phê duyệt sách.');
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleApproveAllPending = async () => {
    setReviewBusyId('ALL');
    try {
      const pendingCitizenIds = Array.from(
        new Set(pendingBookItems.map((b) => normalizeCitizenId(b.citizenId)))
      );
      const count = await approveAllPendingBooks(adminToken);
      await Promise.all(pendingCitizenIds.map((cid) => syncUserProgressToSupabase(cid)));
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      flashBanner(
        count > 0
          ? `Đã phê duyệt tất cả ${count} cuốn sách đang chờ duyệt!`
          : 'Hiện không có cuốn sách nào đang chờ duyệt.'
      );
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleDeleteBookSubmission = async (bookId: string) => {
    setReviewBusyId(bookId);
    try {
      const targetBook = books.find((b) => b.id === bookId);
      await deleteBookRecord(bookId, adminToken);
      if (targetBook) {
        await syncUserProgressToSupabase(targetBook.citizenId);
      }
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      flashBanner('Đã xóa bản ghi sách khỏi hệ thống.');
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleDeleteRosterBatch = async (batchId: string, fileName: string) => {
    await deleteRosterBatch(batchId, adminToken);
    if (batchFilter === batchId) setBatchFilter('ALL');
    setConfirmDeleteBatchId(null);
    setRefreshTick((t) => t + 1);
    onDataUpdated();
    flashBanner(`Đã xóa danh sách người dùng từ file "${fileName}".`);
  };

  const handleSyncTop5 = () => {
    setRefreshTick((t) => t + 1);
    onDataUpdated();
    flashBanner('Đã đồng bộ Bảng Xếp Hạng Top 5 theo tổng số sách đã phê duyệt!');
  };

  const handleDownloadXlsx = async () => {
    try {
      const exportRows = sortedStatsRows.map(({ citizen: c, stats: st }) => {
        const citizenBooks = approvedBooks
          .filter((b) => normalizeCitizenId(b.citizenId) === normalizeCitizenId(c.citizenId))
          .map((b) => b.title)
          .join(' | ');
        const status =
          st.totalBooks === 0
            ? 'Chưa có sách'
            : (st.daysSinceLastRead ?? 99) <= 14
              ? 'Hoạt động tốt'
              : 'Cần nhắc đọc';
        return {
          rank: st.overallRank,
          citizenId: c.citizenId,
          fullName: c.fullName,
          className: c.className,
          nickname: c.nickname,
          schoolYear: c.schoolYear,
          totalBooks: st.totalBooks,
          avgQuizScore: st.avgQuizScore,
          avgBookRating: st.avgBookRating,
          status,
          bookTitles: citizenBooks,
        };
      });
      await downloadRankingReportXlsx(exportRows);
      flashBanner('Đã xuất tệp Excel (.xlsx) thống kê xếp hạng thành công!');
    } catch {
      flashBanner('Không thể xuất tệp .xlsx — bạn có thể dùng nút Xuất .csv bên cạnh.');
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvReport('allTime');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ho-chieu-doc-sach-xep-hang-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flashBanner('Đã xuất tệp CSV chuẩn UTF-8 tiếng Việt thành công!');
  };

  const handleAddRoster = async (e: FormEvent) => {
    e.preventDefault();
    setRosterError(null);
    setRosterMessage(null);
    try {
      const cleanId = normalizeCitizenId(newId);
      const cleanName = newName.trim();
      const cleanClass = newClass.trim() || 'FSC';
      const sy = getCurrentSchoolYear();
      addSchoolRosterStudent({
        citizenId: cleanId,
        fullName: cleanName,
        className: cleanClass,
        schoolYear: sy,
      });
      setNewId('');
      setNewName('');
      setNewClass('');
      setRosterMessage('Đã thêm học sinh mới vào danh sách trường.');
      setRefreshTick((t) => t + 1);
      onDataUpdated();
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Không thể thêm học sinh.');
    }
  };

  const handleImportCsvRoster = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRosterError(null);
    setRosterMessage(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.sheets.length === 0) {
        throw new Error('Tệp bảng tính không có dữ liệu hợp lệ.');
      }
      const students = parsed.sheets.flatMap((sh) => extractStudentsFromRows(sh.rows).students);
      if (students.length === 0) {
        throw new Error(
          'Không tìm thấy dòng học sinh hợp lệ (file cần có cột Mã HS / Roll number, Họ và tên / Full name và Lớp).'
        );
      }
      const result = await importSchoolStudentsFromFile(students, {
        activatePassports: true,
        overwriteExisting: true,
        replaceAll: true,
        fileName: file.name,
        uploadedBy: sessionEmail || 'Admin',
        adminToken,
      });
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      const msg = `Đã đồng bộ ${result.addedRoster + result.updatedRoster} học sinh theo file "${file.name}" và kích hoạt Hộ chiếu đọc sách!`;
      setRosterMessage(msg);
      flashBanner(msg);
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Không thể đọc tệp Excel/CSV tải lên.');
    } finally {
      if (csvFileRef.current) csvFileRef.current.value = '';
    }
  };

  const handleRemoveRoster = (id: string) => {
    void deleteStudentEverywhere(id, adminToken).then(async () => {
      await deleteUserProgressFromSupabase(id);
      setRefreshTick((t) => t + 1);
      onDataUpdated();
    });
  };

  const handleDeleteCitizen = (id: string) => {
    void deleteStudentEverywhere(id, adminToken).then(async () => {
      await deleteUserProgressFromSupabase(id);
      setConfirmDeleteId(null);
      setRefreshTick((t) => t + 1);
      onDataUpdated();
      flashBanner(`Đã xóa tài khoản học sinh ${id} khỏi danh sách quản lý.`);
    });
  };

  const handleSaveLinks = (e: FormEvent) => {
    e.preventDefault();
    const saved = saveLibraryLinks({
      literature: litLink,
      science: sciLink,
      lifeSkills: lifeLink,
    });
    onLibraryLinksUpdated(saved);
    setLibSavedMsg('Đã lưu cập nhật đường dẫn 3 thư mục Thư viện sách thành công!');
    window.setTimeout(() => setLibSavedMsg(null), 3500);
  };

  const handleAdminPickCover = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAdminUploadErr('Ảnh bìa phải là tệp hình ảnh (.jpg, .png, .webp).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAdminUploadErr('Ảnh bìa nên nhỏ hơn 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAdminBookCover(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const executeSinglePdfUpload = async (targetShelf: BookShelfId) => {
    setAdminUploadErr(null);
    setAdminUploadMsg(null);
    if (!adminBookTitle.trim()) {
      setAdminUploadErr('Vui lòng nhập tên cuốn sách.');
      return;
    }
    setAdminUploadBusy(true);
    try {
      const next = await uploadBookToLibrary({
        file: adminBookFile,
        shelfId: targetShelf,
        title: adminBookTitle,
        author: adminBookAuthor,
        publisher: adminBookPublisher,
        year: adminBookYear,
        pages: adminBookPages,
        genre: adminBookGenre || (adminBookFile ? 'Tài liệu PDF' : 'Tài liệu đọc sách'),
        shortDesc: adminBookDesc,
        coverImageUrl: adminBookCover,
        uploadedBy: `Admin (${sessionEmail || 'Quản trị viên'})`,
        adminToken,
      });
      setUploadedLibraryBooks(next);
      window.dispatchEvent(new Event('hcds-library-updated'));
      setAdminBookTitle('');
      setAdminBookAuthor('');
      setAdminBookPublisher('');
      setAdminBookPages('');
      setAdminBookGenre('');
      setAdminBookDesc('');
      setAdminBookCover(undefined);
      setAdminBookFile(null);
      if (adminBookFileRef.current) adminBookFileRef.current.value = '';
      if (adminBookCoverRef.current) adminBookCoverRef.current.value = '';
      const shelfName = BOOK_SHELVES.find((s) => s.id === targetShelf)?.shortTitle ?? 'Thư viện';
      setAdminUploadMsg(`Đã thêm sách vào danh mục "${shelfName}" thành công!`);
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể lưu sách lên thư viện.');
    } finally {
      setAdminUploadBusy(false);
    }
  };

  const handleAdminUploadBook = async (e: FormEvent) => {
    e.preventDefault();
    setAdminUploadErr(null);
    setAdminUploadMsg(null);
    if (!adminBookTitle.trim()) {
      setAdminUploadErr('Vui lòng nhập tên cuốn sách.');
      return;
    }
    if (!adminUploadShelf) {
      setShelfPromptAction('pdf-single');
      return;
    }
    await executeSinglePdfUpload(adminUploadShelf);
  };

  const handleOpenEditBookModal = (book: UploadedBookMeta) => {
    setEditBookTarget(book);
    setEditBookShelf(book.shelfIds[0] ?? 'thieu-nhi');
    setEditBookTitle(book.title);
    setEditBookAuthor(book.author);
    setEditBookPublisher(book.publisher ?? '');
    setEditBookYear(book.year ?? '');
    setEditBookPages(book.pagesLabel || (book.pages ? String(book.pages) : ''));
    setEditBookGenre(book.genre ?? '');
    setEditBookDesc(book.fullSummary || book.shortDesc || '');
    setEditBookErr(null);
  };

  const handleSaveEditBookDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!editBookTarget) return;
    setEditBookErr(null);
    setEditBookBusy(true);
    try {
      const next = await updateUploadedBookDetails(
        editBookTarget.id,
        {
          shelfId: editBookShelf,
          title: editBookTitle,
          author: editBookAuthor,
          publisher: editBookPublisher,
          year: editBookYear,
          pages: editBookPages,
          genre: editBookGenre,
          shortDesc: editBookDesc,
        },
        adminToken
      );
      setUploadedLibraryBooks(next);
      setEditBookTarget(null);
      flashBanner(`Đã cập nhật thông tin sách "${editBookTitle.trim()}" trên Supabase!`);
    } catch (err) {
      setEditBookErr(err instanceof Error ? err.message : 'Không thể cập nhật thông tin sách.');
    } finally {
      setEditBookBusy(false);
    }
  };

  const handleAdminImportPdfCatalog = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetShelf = pendingPdfCatalogShelfRef.current || adminUploadShelf;
    pendingPdfCatalogShelfRef.current = null;
    if (!file) return;
    setAdminUploadErr(null);
    setAdminUploadMsg(null);
    if (!targetShelf) {
      setAdminUploadErr('Vui lòng chọn danh mục (tủ sách) trước khi tải PDF danh mục.');
      if (adminPdfCatalogRef.current) adminPdfCatalogRef.current.value = '';
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setAdminUploadErr('Vui lòng chọn đúng tệp PDF (.pdf).');
      return;
    }
    if (file.size > 18 * 1024 * 1024) {
      setAdminUploadErr('Tệp PDF quá lớn (tối đa 18MB để AI tách danh mục tự động).');
      return;
    }
    setAdminUploadBusy(true);
    try {
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Không thể đọc tệp PDF.'));
        reader.onerror = () => reject(new Error('Không thể đọc tệp PDF.'));
        reader.readAsDataURL(file);
      });

      const shelfTitle = BOOK_SHELVES.find((s) => s.id === targetShelf)?.title ?? 'Thư viện';
      const resp = await fetch('/api/ai/parse-book-catalog-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({ pdfBase64, fileName: file.name, shelfTitle }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !Array.isArray(data.books)) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Không thể trích xuất danh mục từ tệp PDF.'
        );
      }

      const res = await importCatalogBooksFromPdf({
        file,
        shelfId: targetShelf,
        extractedBooks: data.books as ExtractedPdfBookInput[],
        uploadedBy: `Admin (${sessionEmail || 'Quản trị viên'})`,
        adminToken,
      });
      setUploadedLibraryBooks(res.books);
      window.dispatchEvent(new Event('hcds-library-updated'));
      setAdminUploadMsg(`AI đã đọc PDF và thêm ${res.added} đầu sách vào ${shelfTitle}!`);
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể xử lý tệp PDF danh mục.');
    } finally {
      setAdminUploadBusy(false);
      if (adminPdfCatalogRef.current) adminPdfCatalogRef.current.value = '';
    }
  };

  const handlePickShelfForUpload = (chosenShelf: BookShelfId) => {
    const action = shelfPromptAction;
    setAdminUploadShelf(chosenShelf);
    setShelfPromptAction(null);
    setAdminUploadErr(null);

    if (action === 'excel-books') {
      openExcelUploader('books');
      return;
    }
    if (action === 'pdf-catalog') {
      pendingPdfCatalogShelfRef.current = chosenShelf;
      adminPdfCatalogRef.current?.click();
      return;
    }
    if (action === 'pdf-single') {
      void executeSinglePdfUpload(chosenShelf);
    }
  };

  const handleChangeUploadedBookShelf = async (bookId: string, nextShelf: BookShelfId) => {
    try {
      const next = await updateUploadedBookShelf(bookId, nextShelf, adminToken);
      setUploadedLibraryBooks(next);
      window.dispatchEvent(new Event('hcds-library-updated'));
      const shelfName = BOOK_SHELVES.find((s) => s.id === nextShelf)?.shortTitle ?? 'Thư viện';
      flashBanner(`Đã chuyển sách sang danh mục "${shelfName}".`);
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể đổi danh mục sách.');
    }
  };

  const handleAdminRemoveUploadedBook = async (bookId: string) => {
    try {
      const next = await removeUploadedBook(bookId, adminToken);
      setUploadedLibraryBooks(next);
      window.dispatchEvent(new Event('hcds-library-updated'));
      flashBanner('Đã gỡ đầu sách tải lên khỏi Thư viện Book World.');
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể gỡ đầu sách.');
    }
  };

  const handleOpenBookContentEditor = async (book: UploadedBookMeta) => {
    setContentEditBook(book);
    setContentEditText(typeof book.sourceContent === 'string' ? book.sourceContent : '');
    setContentEditFile(null);
    setContentEditMsg(null);
    setContentEditErr(null);
    setContentEditBankSummary(null);
    if (contentEditFileRef.current) contentEditFileRef.current.value = '';
    if (!adminToken) return;
    setContentEditLoading(true);
    try {
      const latestText = await fetchBookSourceContent(book.id);
      if (latestText) {
        setContentEditText(latestText);
      }
    } catch {
      // Keep editor open even if fetch fails
    } finally {
      setContentEditLoading(false);
    }
  };

  const handleSaveBookContent = async (runAuditAfterSave: boolean) => {
    if (!contentEditBook || !adminToken) return;
    setContentEditErr(null);
    setContentEditMsg(null);
    setContentEditBusy(true);
    try {
      const updatedBooks = await updateUploadedBookContent(
        contentEditBook.id,
        {
          sourceContent: contentEditText,
          contentFile: contentEditFile,
        },
        adminToken
      );
      setUploadedLibraryBooks(updatedBooks);
      const refreshedTarget = updatedBooks.find((b) => b.id === contentEditBook.id) ?? contentEditBook;
      setContentEditBook(refreshedTarget);
      setContentEditFile(null);
      if (contentEditFileRef.current) contentEditFileRef.current.value = '';

      if (!runAuditAfterSave) {
        setContentEditMsg('Đã lưu tài liệu nội dung sách lên máy chủ!');
        return;
      }

      setContentEditMsg('Đang phân tích nội dung sách và đối chiếu kiểm định 6 tiêu chí chất lượng...');
      const auditRes = await fetch('/api/minigame/book-bank', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          bookId: contentEditBook.id,
          forceRebuild: true,
        }),
      });
      const auditData = await auditRes.json().catch(() => ({}));
      if (!auditRes.ok) {
        throw new Error(auditData.error || 'Không thể kiểm định bộ câu hỏi cho cuốn sách này.');
      }
      if (auditData.status === 'ready' && auditData.bank) {
        const b = auditData.bank;
        setContentEditBankSummary({
          memoryPairs: b.memoryPairs?.length ?? 0,
          clueChallenges: b.clueChallenges?.length ?? 0,
          treasureQuestions: b.treasureQuestions?.length ?? 0,
          rejectedCount: b.audit?.rejectedCount ?? 0,
        });
        setContentEditMsg(
          `Kiểm định đạt chuẩn! Đã mở khóa 3 trò chơi cho "${contentEditBook.title}" (${b.memoryPairs?.length ?? 0} cặp thẻ · ${b.clueChallenges?.length ?? 0} manh mối · ${b.treasureQuestions?.length ?? 0} câu hỏi rương kho báu).`
        );
        const latestBooks = await fetchLibraryBooksFromServer();
        setUploadedLibraryBooks(latestBooks);
      } else {
        setContentEditBankSummary(null);
        setContentEditMsg(null);
        setContentEditErr(
          auditData.message ||
            'Chưa có đủ dữ liệu nội dung cuốn sách để xây dựng bộ câu hỏi chính xác. Vui lòng bổ sung tài liệu hoặc nội dung sách.'
        );
      }
    } catch (err) {
      setContentEditMsg(null);
      setContentEditErr(err instanceof Error ? err.message : 'Không thể lưu nội dung sách.');
    } finally {
      setContentEditBusy(false);
    }
  };

  const handleReplaceBookCover = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceCoverBookId;
    if (replaceBookCoverRef.current) replaceBookCoverRef.current.value = '';
    setReplaceCoverBookId(null);
    if (!file || !targetId) return;
    if (!file.type.startsWith('image/')) {
      setAdminUploadErr('Ảnh bìa phải là tệp hình ảnh (.jpg, .png, .webp).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAdminUploadErr('Ảnh bìa nên nhỏ hơn 5MB.');
      return;
    }
    try {
      const next = await updateUploadedBookCover(targetId, file, adminToken);
      setUploadedLibraryBooks(next);
      window.dispatchEvent(new Event('hcds-library-updated'));
      flashBanner('Đã cập nhật ảnh bìa sách mới thành công!');
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể cập nhật ảnh bìa.');
    }
  };

  const handleAdminAiFindFormCover = async () => {
    setAdminUploadErr(null);
    setAdminUploadMsg(null);
    const title = adminBookTitle.trim();
    if (!title) {
      setAdminUploadErr('Vui lòng nhập tên cuốn sách trước để AI tự tìm bìa.');
      return;
    }
    setAiCoverSearching(true);
    try {
      const res = await fetch('/api/books/ai-find-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          author: adminBookAuthor.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        found?: boolean;
        coverDataUrl?: string;
        coverImageUrl?: string;
        sourceName?: string;
        error?: string;
      };
      const resolvedSrc = data.coverDataUrl || data.coverImageUrl;
      if (!res.ok || !data.found || !resolvedSrc) {
        setAdminUploadErr(
          data.error || `Chưa tìm thấy bìa phù hợp cho "${title}". Em có thể tải ảnh bìa thủ công.`
        );
        return;
      }
      setAdminBookCover(resolvedSrc);
      setAdminUploadMsg(
        `AI đã tìm thấy bìa sách "${title}"${data.sourceName ? ` (${data.sourceName})` : ''}!`
      );
    } catch {
      setAdminUploadErr('Không thể kết nối máy chủ để AI tìm bìa sách lúc này.');
    } finally {
      setAiCoverSearching(false);
    }
  };

  const handleRowAiFindCover = async (book: UploadedBookMeta) => {
    setAdminUploadErr(null);
    setAdminUploadMsg(null);
    setAiRowCoverBookId(book.id);
    try {
      const res = await fetch('/api/books/ai-find-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: book.title,
          author: book.author && book.author !== 'Đang cập nhật' ? book.author : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        found?: boolean;
        coverDataUrl?: string;
        coverImageUrl?: string;
        sourceName?: string;
        error?: string;
      };
      const resolvedSrc = data.coverDataUrl || data.coverImageUrl;
      if (!res.ok || !data.found || !resolvedSrc) {
        setAdminUploadErr(
          data.error || `Chưa tìm thấy bìa cho "${book.title}". Vui lòng chọn ảnh bằng nút "Đổi bìa".`
        );
        return;
      }
      const imgResp = await fetch(resolvedSrc);
      if (!imgResp.ok) {
        throw new Error('Không thể tải ảnh bìa vừa tìm được.');
      }
      const imgBlob = await imgResp.blob();
      const ext = imgBlob.type.includes('png') ? 'png' : imgBlob.type.includes('webp') ? 'webp' : 'jpg';
      const coverFile = new File([imgBlob], `ai-cover.${ext}`, {
        type: imgBlob.type || 'image/jpeg',
      });
      const next = await updateUploadedBookCover(book.id, coverFile, adminToken);
      setUploadedLibraryBooks(next);
      window.dispatchEvent(new Event('hcds-library-updated'));
      flashBanner(
        `AI đã tự cập nhật bìa cho "${book.title}"${data.sourceName ? ` (${data.sourceName})` : ''}!`
      );
    } catch (err) {
      setAdminUploadErr(err instanceof Error ? err.message : 'Không thể AI tìm bìa cho sách này.');
    } finally {
      setAiRowCoverBookId(null);
    }
  };

  const persistRolesOnServer = async (nextAdmins: string[], nextViewers: string[], successMsg: string) => {
    if (!adminToken) return;
    try {
      const updated = await updateAdminRolesInSupabase(nextAdmins, nextViewers);
      setAdminEmails(updated.adminEmails);
      setViewerEmails(updated.viewerEmails);
      flashBanner(successMsg);
    } catch (err) {
      flashBanner(err instanceof Error ? err.message : 'Lỗi cập nhật phân quyền.');
    }
  };

  const handleAddAdminEmail = (e: FormEvent) => {
    e.preventDefault();
    const clean = adminEmailInput.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    setAdminEmailInput('');
    void persistRolesOnServer([...adminEmails, clean], viewerEmails, `Đã cấp quyền Admin cho ${clean}.`);
  };

  const handleRemoveAdminEmail = (email: string) => {
    if (adminEmails.length <= 1 || email === adminEmails[0]) return;
    void persistRolesOnServer(
      adminEmails.filter((e) => e !== email),
      viewerEmails,
      `Đã thu hồi quyền Admin của ${email}.`
    );
  };

  const handleAddViewerEmail = (e: FormEvent) => {
    e.preventDefault();
    const clean = viewerEmailInput.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return;
    setViewerEmailInput('');
    void persistRolesOnServer(adminEmails, [...viewerEmails, clean], `Đã cấp quyền Người xem cho ${clean}.`);
  };

  const handleRemoveViewerEmail = (email: string) => {
    void persistRolesOnServer(
      adminEmails,
      viewerEmails.filter((e) => e !== email),
      `Đã thu hồi quyền Người xem của ${email}.`
    );
  };

  const allTabs: {
    id: AdminTab;
    label: string;
    Icon: typeof FileSpreadsheet;
    adminOnly?: boolean;
    badgeCount?: number;
  }[] = [
    {
      id: 'approvals',
      label: `Duyệt sách (${pendingBookItems.length})`,
      Icon: CheckCircle2,
      adminOnly: true,
      badgeCount: pendingBookItems.length,
    },
    { id: 'stats', label: 'Thống kê & Excel', Icon: FileSpreadsheet },
    { id: 'users', label: `Quản lý Người dùng (${citizens.length})`, Icon: UserCog, adminOnly: true },
    { id: 'roster', label: `Tải DS Học sinh (${roster.length})`, Icon: Users, adminOnly: true },
    {
      id: 'library',
      label: `Thư viện sách (${configuredLibCount + uploadedLibraryBooks.length})`,
      Icon: Library,
      adminOnly: true,
    },
    { id: 'admins', label: `Phân quyền Admin (${adminEmails.length})`, Icon: UserPlus, adminOnly: true },
    { id: 'viewers', label: `Người xem (${viewerEmails.length})`, Icon: Eye, adminOnly: true },
  ];
  const tabs = activeRole === 'admin' ? allTabs : allTabs.filter((t) => !t.adminOnly);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Giao Diện Quản Trị Admin"
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-0 sm:p-5"
    >
      <div className="bg-white w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-2xl border-0 sm:border sm:border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Clean White Header matching reference Admin screenshot */}
        <div className="px-4 sm:px-7 py-3 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#1D3E8A] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-xl font-extrabold text-[#0F244D] truncate">
              Giao Diện Quản Trị Admin
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ quản trị"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        {!isAuthenticated ? (
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-8 sm:py-10 flex items-center justify-center bg-gradient-to-b from-[#EAF4FF] via-[#F4F9FF] to-[#FFFFFF]">
            <form
              onSubmit={handleAdminEmailLogin}
              className="w-full max-w-md bg-white rounded-[26px] border-2 border-[#BFDBFE] shadow-[0_18px_42px_rgba(11,45,115,0.14)] p-6 sm:p-8 space-y-4"
            >
              <div className="space-y-1.5 text-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-b from-[#08307E] to-[#1D4ED8] text-[#FFE57F] shadow-md flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B2D73]">
                  {loginAuthMode === 'register'
                    ? 'Đăng ký Gmail Quản Trị'
                    : 'Đăng nhập Trang Quản Trị'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {loginAuthMode === 'register'
                    ? 'Nhập địa chỉ Gmail của bạn để đăng ký quyền quản trị và vào bảng điều khiển ngay.'
                    : 'Nhập Gmail đã đăng ký để vào bảng điều khiển, hoặc chuyển sang tab Đăng ký Gmail.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE]">
                <button
                  type="button"
                  onClick={() => {
                    setLoginAuthMode('login');
                    setLoginError(null);
                    setUnregisteredGmail(null);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-display font-extrabold transition-colors cursor-pointer ${
                    loginAuthMode === 'login'
                      ? 'bg-[#08307E] text-white shadow-xs'
                      : 'text-[#0B2D73] hover:bg-white/80'
                  }`}
                >
                  Đăng nhập Gmail
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginAuthMode('register');
                    setLoginError(null);
                    setUnregisteredGmail(null);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-display font-extrabold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    loginAuthMode === 'register'
                      ? 'bg-[#08307E] text-white shadow-xs'
                      : 'text-[#0B2D73] hover:bg-white/80'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đăng ký Gmail</span>
                </button>
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                  {unregisteredGmail && (
                    <button
                      type="button"
                      disabled={loginBusy}
                      onClick={() => void handleQuickRegisterUnregisteredGmail()}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#08307E] hover:bg-[#0D3D9C] text-white text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Đăng ký &ldquo;{unregisteredGmail}&rdquo; &amp; Vào ngay</span>
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="admin-login-email" className="block text-xs font-bold text-[#0B2D73]">
                  {loginAuthMode === 'register' ? 'Gmail đăng ký quản trị viên' : 'Gmail quản trị viên'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="admin-login-email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={loginEmailInput}
                    onChange={(e) => setLoginEmailInput(e.target.value)}
                    placeholder="Ví dụ: tenban@gmail.com"
                    className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#2563EB] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loginBusy}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 disabled:opacity-60 text-[#0B224C] border border-[#D97706]/40 shadow-[0_8px_18px_rgba(245,158,11,0.34)] font-display text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>
                  {loginBusy
                    ? 'Đang xử lý...'
                    : loginAuthMode === 'register'
                      ? 'Đăng ký Gmail & Vào Quản trị'
                      : 'Đăng nhập Quản trị'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        ) : (
        <div ref={adminScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-7 py-4 sm:py-5 space-y-5">
          {/* Session Info + Live Inline Metrics + Action Buttons */}
          <div className="pb-5 border-b border-slate-200 space-y-3">
            <div className="space-y-1.5 text-xs sm:text-sm">
              <p className="text-slate-600">
                Đang đăng nhập (
                {activeRole === 'viewer'
                  ? 'Người xem'
                  : isPrimaryAdmin
                    ? 'Admin gốc'
                    : 'Admin'}
                ):{' '}
                <strong className="text-slate-900 font-bold break-all">
                  {sessionEmail}
                </strong>
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                <span>
                  DS Trường:{' '}
                  <strong className="font-mono text-[#1D3E8A]">{roster.length} HS</strong>
                </span>
                <span>
                  Reader FSC:{' '}
                  <strong className="font-mono text-slate-900">{citizens.length}</strong>
                </span>
                <span>
                  Sách đã duyệt:{' '}
                  <strong className="font-mono text-emerald-700">{approvedBooks.length} cuốn</strong>
                </span>
                <span>
                  Chờ phê duyệt:{' '}
                  <strong className="font-mono text-amber-700">{pendingBookItems.length} cuốn</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleReload}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Tải lại dữ liệu</span>
              </button>

              <button
                type="button"
                onClick={handleSyncTop5}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1D3E8A] bg-white hover:bg-blue-50 text-xs sm:text-sm font-semibold text-[#1D3E8A] inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Đồng bộ Top 5</span>
              </button>

              {activeRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setExcelUploaderTarget(tab === 'library' ? 'books' : 'students');
                    setShowExcelUploader((s) => !s);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D3E8A] hover:bg-[#152F6E] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Đẩy file Excel lên</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadXlsx()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                <span>Xuất Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleAdminLogout()}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Đăng xuất
              </button>
            </div>

            {showExcelUploader && activeRole === 'admin' && (
              <AdminExcelUploadPanel
                key={excelUploaderTarget}
                initialTarget={excelUploaderTarget}
                defaultShelfId={adminUploadShelf}
                uploadedBy={`Admin (${sessionEmail || 'Quản trị viên'})`}
                adminToken={adminToken}
                onClose={() => setShowExcelUploader(false)}
                onStudentsImported={(summaryMsg) => {
                  setRefreshTick((t) => t + 1);
                  onDataUpdated();
                  flashBanner(summaryMsg);
                }}
                onBooksImported={(nextBooks, summaryMsg) => {
                  setUploadedLibraryBooks(nextBooks);
                  window.dispatchEvent(new Event('hcds-library-updated'));
                  flashBanner(summaryMsg);
                }}
              />
            )}

            {actionBanner && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 inline-flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>{actionBanner}</span>
              </div>
            )}
          </div>

          {/* Admin Navigation Tab Bar */}
          <div className="p-1.5 rounded-2xl bg-[#F3F6FA] border border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
            {tabs.map((item) => {
              const Icon = item.Icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 text-center leading-snug transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1D3E8A] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#2B1700] font-mono text-[10px] font-extrabold leading-none shrink-0">
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 0: Phê duyệt sách học sinh đã check-in */}
          {tab === 'approvals' && activeRole === 'admin' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0F244D]">
                    Phê Duyệt Sách Học Sinh Đã Check-in
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Mọi cuốn sách học sinh nộp sau thử thách AI sẽ ở trạng thái Chờ duyệt. Chỉ khi Admin bấm <strong>Phê duyệt</strong> thì sách mới được cộng vào tổng số sách, bản đồ và bảng xếp hạng.
                  </p>
                </div>

                {pendingBookItems.length > 0 && (
                  <button
                    type="button"
                    disabled={reviewBusyId === 'ALL'}
                    onClick={() => void handleApproveAllPending()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {reviewBusyId === 'ALL'
                        ? 'Đang duyệt...'
                        : `Phê duyệt tất cả (${pendingBookItems.length})`}
                    </span>
                  </button>
                )}
              </div>

              {/* Approval status filter pills */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'pending' as const, label: `Chờ phê duyệt (${pendingBookItems.length})`, tone: 'amber' },
                    { id: 'approved' as const, label: `Đã phê duyệt (${approvedBooks.length})`, tone: 'emerald' },
                    { id: 'rejected' as const, label: `Đã từ chối (${rejectedBookItems.length})`, tone: 'rose' },
                  ] as const
                ).map((pill) => {
                  const isActive = approvalFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setApprovalFilter(pill.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        isActive
                          ? pill.tone === 'amber'
                            ? 'bg-amber-500 border-amber-600 text-white'
                            : pill.tone === 'emerald'
                              ? 'bg-emerald-600 border-emerald-700 text-white'
                              : 'bg-rose-600 border-rose-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {(() => {
                const list =
                  approvalFilter === 'pending'
                    ? pendingBookItems
                    : approvalFilter === 'approved'
                      ? approvedBooks
                      : rejectedBookItems;
                if (list.length === 0) {
                  return (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-10 px-4 text-center space-y-1.5">
                      <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" aria-hidden="true" />
                      <p className="text-sm font-bold text-[#0F244D]">
                        {approvalFilter === 'pending'
                          ? 'Không có cuốn sách nào đang chờ phê duyệt!'
                          : approvalFilter === 'approved'
                            ? 'Chưa có cuốn sách nào được phê duyệt.'
                            : 'Không có bản ghi sách nào bị từ chối.'}
                      </p>
                      <p className="text-xs text-slate-500">
                        Khi học sinh hoàn thành Check-in và giải mã AI, cuốn sách sẽ xuất hiện ngay tại đây để Thầy/Cô kiểm tra nội dung trước khi công nhận.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {list.map((book) => {
                      const owner = citizensByIdMap.get(normalizeCitizenId(book.citizenId));
                      const studentName = owner?.fullName || book.citizenName || book.citizenId;
                      const studentClass = owner?.className || book.citizenClass || 'FSC';
                      const isBusy = reviewBusyId === book.id;
                      return (
                        <article
                          key={book.id}
                          className={`rounded-2xl border-2 p-4 sm:p-5 bg-white space-y-3 shadow-2xs ${
                            approvalFilter === 'pending'
                              ? 'border-amber-200'
                              : approvalFilter === 'approved'
                                ? 'border-emerald-200/80'
                                : 'border-rose-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-bold text-[#0F244D]">{studentName}</span>
                                <span className="font-mono text-[11px] font-bold text-[#1D3E8A] bg-blue-50 px-2 py-0.5 rounded-md">
                                  {book.citizenId}
                                </span>
                                <span className="text-slate-600 font-semibold">Lớp {studentClass}</span>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono text-[11px] text-slate-500">
                                  {new Date(book.completedAt).toLocaleString('vi-VN')}
                                </span>
                              </div>
                              <h4 className="font-display text-base sm:text-lg font-extrabold text-[#143772]">
                                {book.title}
                              </h4>
                              <p className="text-xs text-slate-600">
                                Tác giả: <strong className="text-slate-800">{book.author}</strong> · Điểm AI:{' '}
                                <strong className="font-mono text-[#1D4ED8]">{book.quizScorePercent}%</strong> · Đánh giá:{' '}
                                <span className="font-mono">
                                  {((book.contentRating + book.engagingRating + book.valueRating) / 3).toFixed(1)}/5 ★
                                </span>
                              </p>
                            </div>

                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                                approvalFilter === 'pending'
                                  ? 'bg-amber-100 text-amber-900'
                                  : approvalFilter === 'approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {approvalFilter === 'pending' ? (
                                <>
                                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Chờ phê duyệt</span>
                                </>
                              ) : approvalFilter === 'approved' ? (
                                <>
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Đã công nhận</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Đã từ chối</span>
                                </>
                              )}
                            </span>
                          </div>

                          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-1.5 text-xs text-slate-700">
                            {book.favoriteQuote && (
                              <p className="italic text-slate-800">
                                <strong>Trích dẫn tâm đắc:</strong> &ldquo;{book.favoriteQuote}&rdquo;
                              </p>
                            )}
                            <p className="leading-relaxed">
                              <strong>Cảm nhận của học sinh:</strong> {book.reflection || '(Chưa ghi cảm nhận)'}
                            </p>
                            {book.reviewNote && (
                              <p className="text-rose-700 font-semibold pt-1">
                                Ghi chú của Admin: {book.reviewNote}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                            {approvalFilter === 'pending' ? (
                              <>
                                <input
                                  type="text"
                                  value={reviewNotes[book.id] ?? ''}
                                  onChange={(e) =>
                                    setReviewNotes((prev) => ({ ...prev, [book.id]: e.target.value }))
                                  }
                                  placeholder="Ghi chú / lý do nếu từ chối (ví dụ: Tên sách chưa rõ ràng)..."
                                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D3E8A]"
                                />
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReviewBook(book.id, 'approved')}
                                    className="flex-1 sm:flex-none justify-center min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Phê duyệt &amp; Công nhận</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReviewBook(book.id, 'rejected')}
                                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Từ chối</span>
                                  </button>
                                </div>
                              </>
                            ) : (
                              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] text-slate-500">
                                  {book.reviewedBy
                                    ? `Xử lý bởi ${book.reviewedBy}${book.reviewedAt ? ` lúc ${new Date(book.reviewedAt).toLocaleString('vi-VN')}` : ''}`
                                    : 'Dữ liệu sẵn có'}
                                </span>
                                <div className="flex items-center gap-2">
                                  {approvalFilter === 'rejected' ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleReviewBook(book.id, 'approved')}
                                      className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                    >
                                      Phê duyệt lại
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleReviewBook(book.id, 'rejected')}
                                      className="min-h-[44px] px-3.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer"
                                    >
                                      Hủy công nhận
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteBookSubmission(book.id)}
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    aria-label={`Xóa bản ghi sách ${book.title}`}
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 1: Thống kê & Xuất Excel */}
          {tab === 'stats' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0F244D]">
                    Bảng Xếp Hạng Reader FSC Theo Số Sách Đã Đọc
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tính thứ hạng theo tổng số sách học sinh đã đọc (nhiều sách hơn xếp trên) và xuất file Excel (.xlsx / .csv).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadXlsx()}
                    className="min-h-[44px] px-3.5 py-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Xuất Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="min-h-[44px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Xuất .csv</span>
                  </button>
                </div>
              </div>

              {/* Mobile Vertical Cards (< md) */}
              <div className="md:hidden space-y-2.5">
                {pagedStatsRows.map(({ citizen: c, stats: st }) => {
                  const statusLabel =
                    st.totalBooks === 0
                      ? 'Hoạt động tốt'
                      : (st.daysSinceLastRead ?? 99) <= 14
                        ? 'Hoạt động tốt'
                        : 'Cần nhắc đọc';
                  const isGood = statusLabel === 'Hoạt động tốt';
                  return (
                    <button
                      key={c.citizenId}
                      type="button"
                      onClick={() => onInspectCitizen(c.citizenId)}
                      className="w-full text-left rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 hover:bg-blue-50/40 active:bg-blue-50 transition-colors cursor-pointer shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-extrabold text-[#1D3E8A]">
                              #{st.overallRank}
                            </span>
                            <span className="font-bold text-sm text-slate-900 truncate">
                              {c.fullName}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            ID: <strong className="font-mono text-slate-700">{c.citizenId}</strong> · Lớp {c.className} · {c.schoolYear}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                            isGood ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-xs">
                        <span className="font-mono font-bold text-[#1D3E8A]">{st.totalBooks} cuốn</span>
                        <span className="font-mono font-semibold text-slate-700">AI TB: {st.avgQuizScore}%</span>
                        <span className="text-[11px] font-bold text-[#1D4ED8] inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Xem hộ chiếu
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-[#F8FAFC] text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4 font-bold">Hạng</th>
                      <th className="py-3 px-3 font-bold">ID</th>
                      <th className="py-3 px-3 font-bold">Họ và tên</th>
                      <th className="py-3 px-3 font-bold">Lớp</th>
                      <th className="py-3 px-3 font-bold">Năm học</th>
                      <th className="py-3 px-3 font-bold text-right">Số sách đã đọc</th>
                      <th className="py-3 px-3 font-bold text-right">Điểm AI TB</th>
                      <th className="py-3 px-4 font-bold text-right">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedStatsRows.map(({ citizen: c, stats: st }) => {
                      const statusLabel =
                        st.totalBooks === 0
                          ? 'Hoạt động tốt'
                          : (st.daysSinceLastRead ?? 99) <= 14
                            ? 'Hoạt động tốt'
                            : 'Cần nhắc đọc';
                      const isGood = statusLabel === 'Hoạt động tốt';
                      return (
                        <tr
                          key={c.citizenId}
                          onClick={() => onInspectCitizen(c.citizenId)}
                          title="Bấm để xem Hộ chiếu cá nhân của học sinh này"
                          className="hover:bg-blue-50/50 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900 tabular-nums">
                            #{st.overallRank}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-xs font-semibold text-slate-700">
                            {c.citizenId}
                          </td>
                          <td className="py-3.5 px-3">
                            <p className="font-bold text-slate-900 leading-tight">{c.fullName}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{c.nickname}</p>
                          </td>
                          <td className="py-3.5 px-3 text-slate-700 font-medium">{c.className}</td>
                          <td className="py-3.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {c.schoolYear}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="font-bold text-[#1D3E8A]">{st.totalBooks} cuốn</span>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 font-semibold">
                            {st.avgQuizScore}%
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <span
                              className={`text-xs font-bold ${
                                isGood ? 'text-emerald-600' : 'text-amber-600'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {statsTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                  <span>
                    Hiển thị {(safeStatsPage - 1) * ADMIN_PAGE_SIZE + 1}–
                    {Math.min(safeStatsPage * ADMIN_PAGE_SIZE, sortedStatsRows.length)} /{' '}
                    <strong>{sortedStatsRows.length}</strong> học sinh
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeStatsPage <= 1}
                      onClick={() => setStatsPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      ← Trang trước
                    </button>
                    <span className="px-2.5 font-mono font-bold text-[#1D3E8A]">
                      {safeStatsPage} / {statsTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeStatsPage >= statsTotalPages}
                      onClick={() => setStatsPage((p) => Math.min(statsTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Quản lý Người dùng theo danh sách file tải lên */}
          {tab === 'users' && (
            <div className="space-y-4">
              {/* Uploaded Student File Batches Manager */}
              <div className="rounded-2xl border border-[#BFDBFE] bg-[#F4F9FF] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-[#0F244D]">
                      Quản lý Người dùng theo Danh sách File tải lên
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {rosterBatches.length > 0
                        ? `Đang quản lý ${citizens.length} học sinh từ ${rosterBatches.length} file danh sách đã tải lên.`
                        : 'Chưa có file danh sách học sinh nào được tải lên. Hãy tải file Excel/CSV để đồng bộ danh sách người dùng thực tế.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openExcelUploader('students')}
                    className="px-3.5 py-2 rounded-xl bg-[#1D3E8A] hover:bg-[#152F6E] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tải file danh sách học sinh (.xlsx/.csv)</span>
                  </button>
                </div>

                {rosterBatches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setBatchFilter('ALL')}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        batchFilter === 'ALL'
                          ? 'bg-[#1D3E8A] border-[#1D3E8A] text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-[#93C5FD]'
                      }`}
                    >
                      Tất cả ({citizens.length})
                    </button>
                    {rosterBatches.map((batch) => {
                      const active = batchFilter === batch.id;
                      const confirmingBatch = confirmDeleteBatchId === batch.id;
                      return (
                        <div
                          key={batch.id}
                          className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl border text-xs transition-colors ${
                            active
                              ? 'bg-[#1D3E8A] border-[#1D3E8A] text-white'
                              : 'bg-white border-slate-200 text-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setBatchFilter(batch.id)}
                            className="inline-flex items-center gap-1.5 font-bold cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="max-w-[180px] truncate">{batch.fileName}</span>
                            <span
                              className={`font-mono text-[11px] ${
                                active ? 'text-[#FDE047]' : 'text-[#1D4ED8]'
                              }`}
                            >
                              ({batch.studentCount} HS)
                            </span>
                          </button>
                          {confirmingBatch ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRosterBatch(batch.id, batch.fileName)}
                              className="ml-1 px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Xác nhận xóa
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBatchId(batch.id)}
                              title={`Xóa toàn bộ học sinh của file ${batch.fileName}`}
                              aria-label={`Xóa file ${batch.fileName}`}
                              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                active
                                  ? 'text-sky-200 hover:text-white hover:bg-white/15'
                                  : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Tìm theo họ tên, mã ID, lớp hoặc tên file tải lên..."
                    className="w-full min-h-[44px] pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D3E8A]"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  aria-label="Lọc theo lớp"
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D3E8A]"
                >
                  <option value="ALL">Tất cả các lớp</option>
                  {uniqueClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Lớp {cls}
                    </option>
                  ))}
                </select>
              </div>

              {filteredCitizens.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  Không tìm thấy học sinh nào khớp với file danh sách hoặc bộ lọc hiện tại.
                </p>
              ) : (
                <>
                  {/* Mobile User Cards (< md) */}
                  <div className="md:hidden space-y-3">
                    {pagedCitizens.map(({ citizen: c, stats: st }) => {
                      const isConfirming = confirmDeleteId === c.citizenId;
                      return (
                        <article
                          key={c.citizenId}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                        >
                          <div className="flex items-center gap-3">
                            <AvatarStamp
                              stamp={c.avatarStamp}
                              photoUrl={c.avatarPhoto}
                              altName={c.fullName}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-sm text-slate-900 truncate">{c.fullName}</p>
                              <p className="text-xs text-slate-500 truncate">
                                <span className="font-mono font-semibold text-[#1D3E8A]">{c.citizenId}</span> · Lớp {c.className} · {c.nickname}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100">
                            <span>
                              <strong className="font-mono text-[#1D3E8A]">{st.totalBooks}</strong> đã duyệt
                              {st.pendingBooks > 0 ? ` (+${st.pendingBooks} chờ)` : ''}
                            </span>
                            <span className="font-mono">AI TB: {st.avgQuizScore}%</span>
                          </div>

                          {c.sourceFileName && (
                            <p className="text-[11px] text-[#1D3E8A] bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5 truncate">
                              Nguồn: {c.sourceFileName}
                            </p>
                          )}

                          <div className="flex items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => onInspectCitizen(c.citizenId)}
                              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-[#1D3E8A]/35 text-[#1D3E8A] text-xs font-bold hover:bg-blue-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Xem hộ chiếu</span>
                            </button>
                            {isConfirming ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteCitizen(c.citizenId)}
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer shrink-0"
                              >
                                Xác nhận xóa
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.citizenId)}
                                aria-label={`Xóa hộ chiếu ${c.fullName}`}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Desktop Users Table (>= md) */}
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-[#F8FAFC] text-slate-500 border-b border-slate-200 text-[11px] uppercase">
                        <tr>
                          <th className="py-3 px-4 font-bold">Học sinh</th>
                          <th className="py-3 px-3 font-bold">Mã ID</th>
                          <th className="py-3 px-3 font-bold">Lớp</th>
                          <th className="py-3 px-3 font-bold">Nguồn file</th>
                          <th className="py-3 px-3 font-bold text-right">Đã duyệt</th>
                          <th className="py-3 px-3 font-bold text-right">Điểm AI TB</th>
                          <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedCitizens.map(({ citizen: c, stats: st }) => {
                          const isConfirming = confirmDeleteId === c.citizenId;
                          return (
                            <tr key={c.citizenId} className="hover:bg-slate-50">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <AvatarStamp
                                    stamp={c.avatarStamp}
                                    photoUrl={c.avatarPhoto}
                                    altName={c.fullName}
                                    size="sm"
                                  />
                                  <div>
                                    <p className="font-bold text-slate-900">{c.fullName}</p>
                                    <p className="text-xs text-slate-500">{c.nickname}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono text-xs font-semibold text-[#1D3E8A]">
                                {c.citizenId}
                              </td>
                              <td className="py-3 px-3 text-slate-700">{c.className}</td>
                              <td className="py-3 px-3">
                                {c.sourceFileName ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#1D3E8A] text-[11px] font-semibold max-w-[150px] truncate">
                                    <FileSpreadsheet className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{c.sourceFileName}</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400 italic">Mặc định / Tự ĐK</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-[#1D3E8A] tabular-nums whitespace-nowrap">
                                <span>{st.totalBooks}</span>
                                {st.pendingBooks > 0 && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                                    +{st.pendingBooks} chờ
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-slate-700 tabular-nums">
                                {st.avgQuizScore}%
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onInspectCitizen(c.citizenId)}
                                    className="px-2.5 py-1.5 rounded-lg border border-[#1D3E8A]/30 text-[#1D3E8A] text-xs font-bold hover:bg-blue-50 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Xem hộ chiếu</span>
                                  </button>
                                  {isConfirming ? (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCitizen(c.citizenId)}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 whitespace-nowrap cursor-pointer"
                                    >
                                      Xác nhận xóa
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(c.citizenId)}
                                      aria-label={`Xóa hộ chiếu ${c.fullName}`}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {usersTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                  <span>
                    Hiển thị {(safeUsersPage - 1) * ADMIN_PAGE_SIZE + 1}–
                    {Math.min(safeUsersPage * ADMIN_PAGE_SIZE, filteredCitizens.length)} /{' '}
                    <strong>{filteredCitizens.length}</strong> học sinh
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeUsersPage <= 1}
                      onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      ← Trang trước
                    </button>
                    <span className="px-2.5 font-mono font-bold text-[#1D3E8A]">
                      {safeUsersPage} / {usersTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeUsersPage >= usersTotalPages}
                      onClick={() => setUsersPage((p) => Math.min(usersTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Tải DS Học sinh */}
          {tab === 'roster' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <form
                  onSubmit={handleAddRoster}
                  className="lg:col-span-8 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F244D]">
                    <UserPlus className="w-4 h-4 text-[#1D3E8A]" aria-hidden="true" />
                    <span>Thêm học sinh vào danh sách trường</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newId}
                      onChange={(e) => setNewId(e.target.value)}
                      placeholder="Mã HS (FHU...)"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-base sm:text-xs uppercase placeholder:normal-case placeholder:font-sans"
                    />
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Họ và tên học sinh"
                      className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={newClass}
                        onChange={(e) => setNewClass(e.target.value)}
                        placeholder="Lớp (6A5)"
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1D3E8A] text-white text-xs font-bold hover:bg-[#152F6E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Thêm</span>
                      </button>
                    </div>
                  </div>
                  {rosterError && <p className="text-xs text-rose-700 font-medium">{rosterError}</p>}
                  {rosterMessage && <p className="text-xs text-emerald-700 font-medium">{rosterMessage}</p>}
                </form>

                <div className="lg:col-span-4 rounded-xl border border-dashed border-[#93C5FD] bg-[#F8FBFF] p-4 flex flex-col justify-between gap-2.5">
                  <div>
                    <p className="text-xs font-bold text-[#0F244D] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      <span>Đẩy file Excel (.xlsx / .csv)</span>
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Tự lấy đúng 3 cột: Mã HS (Roll number), Họ và tên (Full name), Lớp — tự bỏ qua các cột còn lại.
                    </p>
                  </div>
                  <input
                    ref={csvFileRef}
                    type="file"
                    accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                    onChange={handleImportCsvRoster}
                    className="hidden"
                  />
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => csvFileRef.current?.click()}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#1D3E8A] text-white hover:bg-[#152F6E] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Chọn file Excel (.xlsx / .csv)</span>
                    </button>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void downloadStudentsTemplateXlsx()}
                        className="min-h-[38px] text-[11px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>Tải file mẫu (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openExcelUploader('students')}
                        className="min-h-[38px] text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        Mở bảng xem trước
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Tìm nhanh theo mã HS, họ tên hoặc lớp..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D3E8A]"
                  />
                </div>
                <span className="text-xs text-slate-600">
                  Tổng danh sách trường: <strong className="text-[#1D3E8A]">{filteredRoster.length}</strong> học sinh
                </span>
              </div>

              {/* Mobile Roster Cards (< md) */}
              <div className="md:hidden space-y-2">
                {pagedRoster.map((student) => (
                  <div
                    key={student.citizenId}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{student.fullName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#1D3E8A]">{student.citizenId}</span> · Lớp {student.className}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveRoster(student.citizenId)}
                      aria-label={`Xóa ${student.fullName} khỏi danh sách`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop Roster Table (>= md) */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-[#F8FAFC] text-slate-500 border-b border-slate-200 text-[11px] uppercase">
                    <tr>
                      <th className="py-2.5 px-4 font-bold">Mã học sinh</th>
                      <th className="py-2.5 px-4 font-bold">Họ và tên</th>
                      <th className="py-2.5 px-3 font-bold">Lớp</th>
                      <th className="py-2.5 px-4 font-bold text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedRoster.map((student) => (
                      <tr key={student.citizenId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-[#1D3E8A]">
                          {student.citizenId}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900 font-semibold">
                          {student.fullName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{student.className}</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveRoster(student.citizenId)}
                            aria-label={`Xóa ${student.fullName} khỏi danh sách`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {rosterTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                  <span>
                    Hiển thị {(safeRosterPage - 1) * ADMIN_PAGE_SIZE + 1}–
                    {Math.min(safeRosterPage * ADMIN_PAGE_SIZE, filteredRoster.length)} /{' '}
                    <strong>{filteredRoster.length}</strong> học sinh
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeRosterPage <= 1}
                      onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      ← Trang trước
                    </button>
                    <span className="px-2.5 font-mono font-bold text-[#1D3E8A]">
                      {safeRosterPage} / {rosterTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeRosterPage >= rosterTotalPages}
                      onClick={() => setRosterPage((p) => Math.min(rosterTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 font-bold cursor-pointer disabled:cursor-default"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Thư viện sách */}
          {tab === 'library' && (
            <div className="space-y-5">
              {/* Upload Book PDFs / AI PDF Catalog directly into Book World */}
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F244D]">
                    <Upload className="w-4 h-4 text-[#1D3E8A]" aria-hidden="true" />
                    <span>Đẩy sách lên 6 Danh mục (Tủ sách) Book World</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShelfPromptAction('excel-books')}
                      className="px-3 py-1.5 rounded-lg border border-emerald-600/50 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Đẩy Excel Danh mục sách (.xlsx)</span>
                    </button>
                    <input
                      ref={adminPdfCatalogRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) => void handleAdminImportPdfCatalog(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={adminUploadBusy}
                      onClick={() => setShelfPromptAction('pdf-catalog')}
                      className="px-3 py-1.5 rounded-lg border border-[#1D3E8A] text-[#1D3E8A] bg-white hover:bg-blue-50 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tải PDF Danh mục (AI tự tách sách)</span>
                    </button>
                  </div>
                </div>

                {/* Explicit Category Prompt Modal when uploading books */}
                {shelfPromptAction && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Chọn danh mục sách muốn đẩy lên"
                    className="fixed inset-0 z-[60] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
                  >
                    <div className="bg-white w-full max-w-xl rounded-2xl border-2 border-[#BFDBFE] shadow-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                            CHỌN DANH MỤC THƯ VIỆN
                          </p>
                          <h3 className="font-display text-lg font-extrabold text-[#0F244D] mt-0.5">
                            Bạn muốn đẩy sách vào danh mục nào?
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {shelfPromptAction === 'excel-books'
                              ? 'Chọn 1 trong 6 danh mục bên dưới để mở khung đẩy file Excel vào đúng tủ sách đó.'
                              : shelfPromptAction === 'pdf-catalog'
                                ? 'Chọn 1 trong 6 danh mục bên dưới để chọn file PDF danh mục cho tủ sách đó.'
                                : 'Chọn 1 trong 6 danh mục bên dưới để lưu cuốn sách PDF này vào đúng tủ sách.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShelfPromptAction(null)}
                          aria-label="Đóng hộp thoại chọn danh mục"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {BOOK_SHELVES.map((s) => {
                          const isCurrent = adminUploadShelf === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handlePickShelfForUpload(s.id)}
                              className={`p-3 rounded-xl border-2 text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                isCurrent
                                  ? 'border-[#1D3E8A] bg-[#EFF6FF]'
                                  : 'border-slate-200 bg-white hover:border-[#2563EB] hover:bg-blue-50/50'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-mono text-[10px] font-bold text-[#1D4ED8]">
                                  DANH MỤC 0{s.order}
                                </p>
                                <p className="font-display text-sm font-extrabold text-[#0F244D] truncate">
                                  {s.shortTitle}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">{s.tagline}</p>
                              </div>
                              <ArrowRight className="w-4 h-4 text-[#1D3E8A] shrink-0" aria-hidden="true" />
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => setShelfPromptAction(null)}
                          className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <form onSubmit={handleAdminUploadBook} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <select
                      value={adminUploadShelf}
                      onChange={(e) => setAdminUploadShelf(e.target.value as BookShelfId | '')}
                      aria-label="Chọn danh mục (tủ sách)"
                      className={`min-h-[44px] px-3 py-2 rounded-lg border bg-white text-base sm:text-xs font-semibold ${
                        adminUploadShelf
                          ? 'border-emerald-400 text-[#0F244D]'
                          : 'border-amber-400 text-amber-900 bg-amber-50/40'
                      }`}
                    >
                      <option value="">-- Chọn danh mục (tủ sách) * --</option>
                      {BOOK_SHELVES.map((s) => (
                        <option key={s.id} value={s.id}>
                          0{s.order}. {s.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={adminBookTitle}
                      onChange={(e) => setAdminBookTitle(e.target.value)}
                      placeholder="Tên sách *"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      value={adminBookAuthor}
                      onChange={(e) => setAdminBookAuthor(e.target.value)}
                      placeholder="Tác giả"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      value={adminBookPublisher}
                      onChange={(e) => setAdminBookPublisher(e.target.value)}
                      placeholder="Nhà xuất bản (VD: Kim Đồng)"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={adminBookGenre}
                      onChange={(e) => setAdminBookGenre(e.target.value)}
                      placeholder="Thể loại (VD: Truyện thiếu nhi, Lịch sử)"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      value={adminBookYear}
                      onChange={(e) => setAdminBookYear(e.target.value)}
                      placeholder="Năm xuất bản (VD: 2025)"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      value={adminBookPages}
                      onChange={(e) => setAdminBookPages(e.target.value)}
                      placeholder="Số trang (VD: 160)"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={adminBookDesc}
                    onChange={(e) => setAdminBookDesc(e.target.value)}
                    placeholder="Tóm tắt ngắn nội dung cuốn sách để hiển thị cho học sinh..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={adminBookFileRef}
                      type="file"
                      accept=".pdf,.txt,application/pdf,text/plain"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        setAdminBookFile(f);
                        if (f && !adminBookTitle.trim()) {
                          setAdminBookTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => adminBookFileRef.current?.click()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {adminBookFile
                          ? `${adminBookFile.name} (${formatFileSize(adminBookFile.size)})`
                          : 'Chọn file sách PDF / TXT'}
                      </span>
                    </button>

                    <input
                      ref={adminBookCoverRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAdminPickCover}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => adminBookCoverRef.current?.click()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {adminBookCover && (
                        <img
                          src={adminBookCover}
                          alt="Xem trước ảnh bìa"
                          className="w-4 h-5 object-cover rounded-xs"
                        />
                      )}
                      <span>{adminBookCover ? 'Đổi ảnh bìa' : 'Ảnh bìa (tùy chọn)'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiCoverSearching}
                      onClick={() => void handleAdminAiFindFormCover()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-xs font-bold text-amber-900 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {aiCoverSearching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                      )}
                      <span>{aiCoverSearching ? 'AI đang tìm bìa...' : 'AI tự tìm bìa'}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={adminUploadBusy}
                      className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg bg-[#1D3E8A] hover:bg-[#152F6E] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {adminUploadBusy ? 'Đang lưu sách...' : 'Thêm sách lên Book World'}
                    </button>
                  </div>

                  {adminUploadErr && <p className="text-xs font-semibold text-rose-700">{adminUploadErr}</p>}
                  {adminUploadMsg && <p className="text-xs font-semibold text-emerald-700">{adminUploadMsg}</p>}
                </form>

                {uploadedLibraryBooks.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    <input
                      ref={replaceBookCoverRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleReplaceBookCover(e)}
                      className="hidden"
                    />
                    {uploadedLibraryBooks.map((b) => {
                      const currentShelfId = b.shelfIds[0] ?? 'thieu-nhi';
                      const hasContent = checkBookHasLocalSourceContent(b);
                      return (
                        <div key={b.id} className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-3 min-w-0">
                            <AdminBookThumb book={b} />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-bold text-slate-900 truncate">{b.title}</p>
                                {b.hasVerifiedQuestionBank ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                                    ✓ Đã kiểm định câu hỏi
                                  </span>
                                ) : hasContent ? (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold shrink-0">
                                    Đủ tài liệu sách
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                                    Chưa có nội dung sách
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-500 truncate">
                                {b.author}
                                {b.publisher ? ` · ${b.publisher}` : ''}
                                {b.fileName ? ` · ${getFileExtensionBadge(b.fileName)}${b.fileSize > 0 ? ` (${formatFileSize(b.fileSize)})` : ''}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleOpenBookContentEditor(b)}
                              title="Bổ sung nội dung sách hoặc đính kèm tệp PDF/TXT để xây dựng ngân hàng câu hỏi 3 trò chơi"
                              className={`min-h-[44px] px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                hasContent
                                  ? 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                                  : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{hasContent ? 'Nội dung & Câu hỏi' : 'Bổ sung nội dung'}</span>
                            </button>
                            <select
                              value={currentShelfId}
                              onChange={(e) =>
                                void handleChangeUploadedBookShelf(b.id, e.target.value as BookShelfId)
                              }
                              aria-label={`Đổi danh mục cho ${b.title}`}
                              className="min-h-[44px] px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#93C5FD] text-base sm:text-[11px] font-bold text-[#1D3E8A] cursor-pointer max-w-[165px]"
                            >
                              {BOOK_SHELVES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  0{s.order}. {s.shortTitle}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={aiRowCoverBookId === b.id}
                              onClick={() => void handleRowAiFindCover(b)}
                              title="AI tự tìm bìa sách từ tên sách và tác giả"
                              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              {aiRowCoverBookId === b.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                              )}
                              <span>{aiRowCoverBookId === b.id ? 'Đang tìm...' : 'AI tìm bìa'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplaceCoverBookId(b.id);
                                replaceBookCoverRef.current?.click();
                              }}
                              title="Chọn ảnh bìa mới cho cuốn sách này"
                              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-[#93C5FD] text-slate-700 hover:text-[#1D3E8A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Đổi bìa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditBookModal(b)}
                              title="Chỉnh sửa tên sách, tác giả, thể loại và tóm tắt"
                              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[#1D3E8A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdminRemoveUploadedBook(b.id)}
                              aria-label={`Gỡ sách ${b.title}`}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Modal: Edit Book Details */}
                {editBookTarget && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Chỉnh sửa thông tin sách"
                    className="fixed inset-0 z-[65] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
                  >
                    <form
                      onSubmit={(e) => void handleSaveEditBookDetails(e)}
                      className="bg-white w-full max-w-xl rounded-2xl border-2 border-[#BFDBFE] shadow-2xl p-4 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                            CHỈNH SỬA THÔNG TIN SÁCH
                          </p>
                          <h3 className="font-display text-lg font-extrabold text-[#0F244D] mt-0.5 truncate">
                            {editBookTarget.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditBookTarget(null)}
                          aria-label="Đóng cửa sổ sửa sách"
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Tủ sách *</label>
                          <select
                            value={editBookShelf}
                            onChange={(e) => setEditBookShelf(e.target.value as BookShelfId)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold"
                          >
                            {BOOK_SHELVES.map((s) => (
                              <option key={s.id} value={s.id}>
                                0{s.order}. {s.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Tên sách *</label>
                          <input
                            type="text"
                            required
                            value={editBookTitle}
                            onChange={(e) => setEditBookTitle(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Tác giả</label>
                          <input
                            type="text"
                            value={editBookAuthor}
                            onChange={(e) => setEditBookAuthor(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Nhà xuất bản</label>
                          <input
                            type="text"
                            value={editBookPublisher}
                            onChange={(e) => setEditBookPublisher(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Thể loại</label>
                          <input
                            type="text"
                            value={editBookGenre}
                            onChange={(e) => setEditBookGenre(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Năm XB</label>
                            <input
                              type="text"
                              value={editBookYear}
                              onChange={(e) => setEditBookYear(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Số trang</label>
                            <input
                              type="text"
                              value={editBookPages}
                              onChange={(e) => setEditBookPages(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="text-xs">
                        <label className="block font-bold text-slate-700 mb-1">Mô tả / Tóm tắt nội dung</label>
                        <textarea
                          rows={4}
                          value={editBookDesc}
                          onChange={(e) => setEditBookDesc(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs leading-relaxed"
                        />
                      </div>

                      {editBookErr && (
                        <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                          {editBookErr}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditBookTarget(null)}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={editBookBusy}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D3E8A] hover:bg-[#152F6E] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {editBookBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                          <span>Lưu thay đổi</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Modal: Attach / Edit Full Book Content & Audit Grounded Question Bank */}
                {contentEditBook && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Bổ sung nội dung sách gốc và kiểm định ngân hàng câu hỏi"
                    className="fixed inset-0 z-[65] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
                  >
                    <div className="bg-white w-full max-w-2xl rounded-2xl border-2 border-[#BFDBFE] shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                            NGUỒN DỮ LIỆU GỐC CHO 3 TRÒ CHƠI
                          </p>
                          <h3 className="font-display text-lg font-extrabold text-[#0F244D] mt-0.5 truncate">
                            {contentEditBook.title}
                          </h3>
                          <p className="text-xs text-slate-600">
                            Tác giả: {contentEditBook.author} · Hệ thống chỉ tạo câu hỏi từ nội dung thực tế được cung cấp tại đây (tối thiểu 400 ký tự hoặc tệp PDF/TXT).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setContentEditBook(null)}
                          aria-label="Đóng cửa sổ nội dung sách"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      {contentEditBankSummary && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>Ngân hàng đã kiểm định 6 tiêu chí:</strong>{' '}
                            {contentEditBankSummary.memoryPairs} cặp lật thẻ ·{' '}
                            {contentEditBankSummary.clueChallenges} vòng manh mối ·{' '}
                            {contentEditBankSummary.treasureQuestions} câu rương kho báu
                          </span>
                          {contentEditBankSummary.rejectedCount > 0 && (
                            <span className="text-[11px] text-emerald-700 font-semibold">
                              (Đã tự lọc bỏ {contentEditBankSummary.rejectedCount} câu chưa đạt)
                            </span>
                          )}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-700">
                            Nội dung sách / Các chương &amp; đoạn trích căn cứ (Văn bản trực tiếp)
                          </label>
                          <span className="font-mono text-[11px] text-slate-500">
                            {contentEditText.trim().length.toLocaleString('vi-VN')} ký tự
                          </span>
                        </div>
                        <textarea
                          rows={9}
                          disabled={contentEditLoading || contentEditBusy}
                          value={contentEditText}
                          onChange={(e) => setContentEditText(e.target.value)}
                          placeholder="Dán nội dung sách, các chương quan trọng, tình tiết nhân vật, kiến thức cốt lõi hoặc trích đoạn có ghi rõ tên chương/phần/trang để hệ thống trích xuất câu hỏi và dẫn chiếu chính xác..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-xs leading-relaxed text-slate-800"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                        <div className="text-xs text-slate-700 min-w-0">
                          <p className="font-bold">Hoặc đính kèm tệp sách gốc (.pdf / .txt)</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {contentEditFile
                              ? `Đã chọn: ${contentEditFile.name} (${formatFileSize(contentEditFile.size)})`
                              : contentEditBook.hasAttachedFile && contentEditBook.fileUrl
                                ? `Tệp hiện có trên máy chủ: ${contentEditBook.fileName}`
                                : 'Chưa có tệp PDF/TXT đính kèm'}
                          </p>
                        </div>
                        <input
                          ref={contentEditFileRef}
                          type="file"
                          accept=".pdf,.txt,application/pdf,text/plain"
                          onChange={(e) => setContentEditFile(e.target.files?.[0] ?? null)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={contentEditBusy}
                          onClick={() => contentEditFileRef.current?.click()}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Chọn tệp PDF/TXT</span>
                        </button>
                      </div>

                      {contentEditErr && (
                        <p className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                          {contentEditErr}
                        </p>
                      )}
                      {contentEditMsg && (
                        <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                          {contentEditMsg}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={contentEditBusy}
                          onClick={() => setContentEditBook(null)}
                          className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Đóng
                        </button>
                        <button
                          type="button"
                          disabled={contentEditBusy || contentEditLoading}
                          onClick={() => void handleSaveBookContent(false)}
                          className="min-h-[44px] px-4 py-2 rounded-lg border border-[#1D3E8A] bg-white hover:bg-blue-50 text-xs font-bold text-[#1D3E8A] disabled:opacity-60 cursor-pointer"
                        >
                          Chỉ lưu nội dung
                        </button>
                        <button
                          type="button"
                          disabled={contentEditBusy || contentEditLoading}
                          onClick={() => void handleSaveBookContent(true)}
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1D3E8A] hover:bg-[#152F6E] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {contentEditBusy ? 'Đang lưu & kiểm định...' : 'Lưu & Kiểm định câu hỏi 3 trò chơi'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 3 External School Library Folder Links */}
              <form
                onSubmit={handleSaveLinks}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 space-y-4 max-w-2xl"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F244D]">
                  <Link2 className="w-4 h-4 text-[#1D3E8A]" aria-hidden="true" />
                  <span>Cấu hình 3 thư mục Thư viện sách số</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Thư mục Văn học & Truyện thiếu nhi
                  </label>
                  <input
                    type="url"
                    value={litLink}
                    onChange={(e) => setLitLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Thư mục Khoa học & Khám phá
                  </label>
                  <input
                    type="url"
                    value={sciLink}
                    onChange={(e) => setSciLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Thư mục Kỹ năng sống & Phát triển bản thân
                  </label>
                  <input
                    type="url"
                    value={lifeLink}
                    onChange={(e) => setLifeLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                </div>

                {libSavedMsg && (
                  <p className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>{libSavedMsg}</span>
                  </p>
                )}

                <div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D3E8A] text-white text-xs sm:text-sm font-bold hover:bg-[#152F6E] cursor-pointer"
                  >
                    Lưu link thư viện
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 5: Phân quyền Admin */}
          {tab === 'admins' && (
            <div className="space-y-4 max-w-2xl">
              <form
                onSubmit={handleAddAdminEmail}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
              >
                <p className="text-sm font-bold text-[#0F244D]">
                  Thêm tài khoản quản trị viên (Admin)
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="email"
                    required
                    value={adminEmailInput}
                    onChange={(e) => setAdminEmailInput(e.target.value)}
                    placeholder="Nhập email giáo viên / quản trị viên..."
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D3E8A] text-white text-xs sm:text-sm font-bold hover:bg-[#152F6E] whitespace-nowrap cursor-pointer"
                  >
                    Thêm Admin
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {adminEmails.map((email, index) => {
                  const isPrimary = index === 0;
                  return (
                    <div key={email} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 break-all">
                          {email}
                          {isPrimary && (
                            <span className="ml-2 text-xs font-bold text-[#1D3E8A]">
                              · Admin gốc
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          {isPrimary
                            ? 'Tài khoản quản trị gốc (đăng nhập trực tiếp bằng Email)'
                            : 'Toàn quyền quản trị hệ thống (đăng nhập trực tiếp bằng Email)'}
                        </p>
                      </div>
                      {!isPrimary && adminEmails.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAdminEmail(email)}
                          aria-label={`Thu hồi quyền Admin của ${email}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 6: Phân quyền Người xem */}
          {tab === 'viewers' && (
            <div className="space-y-4 max-w-2xl">
              <form
                onSubmit={handleAddViewerEmail}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
              >
                <p className="text-sm font-bold text-[#0F244D]">
                  Thêm tài khoản Người xem báo cáo (Chỉ xem)
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="email"
                    required
                    value={viewerEmailInput}
                    onChange={(e) => setViewerEmailInput(e.target.value)}
                    placeholder="Nhập email giáo viên chủ nhiệm / phụ huynh đại diện..."
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D3E8A] text-white text-xs sm:text-sm font-bold hover:bg-[#152F6E] whitespace-nowrap cursor-pointer"
                  >
                    Thêm Người xem
                  </button>
                </div>
              </form>

              {viewerEmails.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs sm:text-sm text-slate-500">
                  Chưa có tài khoản Người xem nào được phân quyền.
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {viewerEmails.map((email) => (
                    <div key={email} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 break-all">{email}</p>
                        <p className="text-xs text-slate-500">
                          Quyền xem thống kê và xuất báo cáo (đăng nhập bằng Email)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveViewerEmail(email)}
                        aria-label={`Thu hồi quyền Người xem của ${email}`}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
