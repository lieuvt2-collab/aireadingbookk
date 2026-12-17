import { useCallback, useEffect, useState } from 'react';
import type {
  AvatarStampId,
  BookRecord,
  CheckInDraft,
  CitizenProfile,
  CitizenStats,
  GeneratedPuzzle,
  LeaderboardData,
  LibraryLinks,
  RecommendedBook,
  StudentGender,
} from './types/passport';
import {
  computeLeaderboard,
  computeTopRecommendedBooks,
  getCitizenBundle,
  getLibraryLinks,
  getSavedSessionCitizenId,
  loadCitizenSessionCache,
  recordConfirmedBook,
  saveCitizenSessionCache,
  saveSessionCitizenId,
  syncBooksFromServer,
  syncRosterFromServer,
  updateCitizenAvatar,
  updateCitizenProfile,
} from './data/passportStore';
import { LoginPassportView, type AdminLoginSessionPayload } from './components/LoginPassportView';
import { DashboardView } from './components/DashboardView';
import { QuizPuzzleView } from './components/QuizPuzzleView';
import { AdminModal } from './components/AdminModal';
import { type StageBadgeDefinition } from './components/AchievementsView';
import { MusicToggleButton } from './components/MusicToggleButton';
import { OfflineStatusBanner, PWAInstallBanner } from './components/PWAInstallPrompt';
import { ambientMusic } from './utils/ambientMusic';
import {
  buildBookGroundedPuzzleFromSource,
  fetchOnlineBookDataClient,
  normalizeBookLookupText,
} from './data/onlineBookClient';
import { fetchLibraryBooksFromServer, getUploadedBooks } from './data/bookFileStorage';
import { fetchInspirePostsFromSupabase } from './data/bookWorldData';
import {
  loadUserProgressFromSupabase,
  syncAllUsersProgressFromSupabase,
  syncUserProgressToSupabase,
} from './data/userProgressSync';

type ActiveScreen = 'login' | 'dashboard' | 'quiz';

const memoryPuzzleCache = new Map<string, GeneratedPuzzle>();

export default function App() {
  const [initialBoot] = useState(() => {
    const savedId = getSavedSessionCitizenId();
    const cached = savedId ? loadCitizenSessionCache(savedId) : null;
    return { savedId, cached };
  });

  const [screen, setScreen] = useState<ActiveScreen>(() =>
    initialBoot.cached ? 'dashboard' : 'login'
  );
  const [citizen, setCitizen] = useState<CitizenProfile | null>(
    () => initialBoot.cached?.citizen ?? null
  );
  const [stats, setStats] = useState<CitizenStats | null>(
    () => initialBoot.cached?.stats ?? null
  );
  const [books, setBooks] = useState<BookRecord[]>(
    () => initialBoot.cached?.books ?? []
  );

  const [leaderboardData, setLeaderboardData] = useState<LeaderboardData>(() =>
    computeLeaderboard()
  );
  const [recommendedBooks, setRecommendedBooks] = useState<RecommendedBook[]>(
    () => computeTopRecommendedBooks(10).books
  );
  const [communityCount, setCommunityCount] = useState<number>(
    () => computeTopRecommendedBooks(10).communityCount
  );
  const [libraryLinks, setLibraryLinks] = useState<LibraryLinks>(() => getLibraryLinks());

  // AI Quiz Session State
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [startQuizError, setStartQuizError] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<CheckInDraft | null>(null);
  const [activePuzzle, setActivePuzzle] = useState<GeneratedPuzzle | null>(null);

  // Admin & Inspect State (admin session kept strictly in React memory, never localStorage)
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminSession, setAdminSession] = useState<AdminLoginSessionPayload | null>(null);
  const [inspectedBundle, setInspectedBundle] = useState<{
    citizen: CitizenProfile;
    stats: CitizenStats;
    books: BookRecord[];
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [newlyUnlockedBadge, setNewlyUnlockedBadge] = useState<StageBadgeDefinition | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const refreshGlobalAggregates = useCallback(() => {
    setLeaderboardData(computeLeaderboard());
    const rec = computeTopRecommendedBooks(10);
    setRecommendedBooks(rec.books);
    setCommunityCount(rec.communityCount);
  }, []);

  const refreshActiveCitizen = useCallback(
    (id?: string) => {
      const targetId = id ?? citizen?.citizenId;
      if (!targetId) return;
      const bundle = getCitizenBundle(targetId);
      if (bundle) {
        setCitizen(bundle.citizen);
        setStats(bundle.stats);
        setBooks(bundle.books);
      }
      refreshGlobalAggregates();
    },
    [citizen?.citizenId, refreshGlobalAggregates]
  );

  const refreshLeaderboardFromSupabase = useCallback(async () => {
    await Promise.all([
      syncRosterFromServer(),
      syncAllUsersProgressFromSupabase(),
    ]);
    refreshGlobalAggregates();
  }, [refreshGlobalAggregates]);

  // Sync Supabase books, students, user_reading_data, inspire posts & settings; restore active session if present
  useEffect(() => {
    refreshGlobalAggregates();
    ambientMusic.initAutoplay();
    const savedId = getSavedSessionCitizenId();
    void Promise.all([
      fetchLibraryBooksFromServer(),
      syncAllUsersProgressFromSupabase(),
      syncRosterFromServer(),
      fetchInspirePostsFromSupabase(),
      syncBooksFromServer(),
      savedId ? loadUserProgressFromSupabase(savedId) : Promise.resolve(false),
    ]).then(([, , rosterSync, , , progressLoaded]) => {
      setLibraryLinks(getLibraryLinks());
      if (savedId) {
        const freshBundle = getCitizenBundle(savedId);
        if (freshBundle) {
          setCitizen(freshBundle.citizen);
          setStats(freshBundle.stats);
          setBooks(freshBundle.books);
          saveCitizenSessionCache(freshBundle.citizen, freshBundle.books);
          setScreen((cur) => (cur === 'login' ? 'dashboard' : cur));
        } else if (rosterSync.syncedFromSupabase && !progressLoaded) {
          saveSessionCitizenId(null);
          setCitizen(null);
          setStats(null);
          setBooks([]);
          setScreen('login');
        }
      }
      refreshGlobalAggregates();
    });
  }, [refreshGlobalAggregates]);

  const handleLoginSuccess = (
    payload: {
      citizen: CitizenProfile;
      stats: CitizenStats;
      books: BookRecord[];
    },
    welcomeToast?: string
  ) => {
    setInspectedBundle(null);
    saveSessionCitizenId(payload.citizen.citizenId);
    saveCitizenSessionCache(payload.citizen, payload.books);
    setCitizen(payload.citizen);
    setStats(payload.stats);
    setBooks(payload.books);
    setScreen('dashboard');
    refreshGlobalAggregates();
    if (welcomeToast) {
      showToast(welcomeToast);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });

    void Promise.all([
      loadUserProgressFromSupabase(payload.citizen.citizenId),
      fetchLibraryBooksFromServer(),
      syncAllUsersProgressFromSupabase(),
    ]).then(() => {
      setLibraryLinks(getLibraryLinks());
      refreshActiveCitizen(payload.citizen.citizenId);
    });
  };

  const handleLogout = () => {
    saveSessionCitizenId(null);
    setInspectedBundle(null);
    setCitizen(null);
    setStats(null);
    setBooks([]);
    setActiveDraft(null);
    setActivePuzzle(null);
    setScreen('login');
    refreshGlobalAggregates();
    void refreshLeaderboardFromSupabase();
  };

  const buildOnlineBackedPuzzleFallback = async (draft: CheckInDraft): Promise<GeneratedPuzzle> => {
    const targetNorm = normalizeBookLookupText(draft.title);
    const localBook = getUploadedBooks().find(
      (b) => normalizeBookLookupText(b.title) === targetNorm
    );
    const onlineData = localBook?.sourceContent
      ? null
      : await fetchOnlineBookDataClient(draft.title, draft.author).catch(() => null);

    return buildBookGroundedPuzzleFromSource({
      title: draft.title,
      author: draft.author,
      reflection: draft.reflection,
      onlineData,
      librarySummary: localBook?.sourceContent || localBook?.fullSummary || localBook?.shortDesc,
      libraryCoverUrl: localBook?.coverImageUrl,
    });
  };

  const handleStartQuiz = async (draft: CheckInDraft) => {
    if (!citizen || !stats) return;
    setStartingQuiz(true);
    setStartQuizError(null);

    const cacheKey = draft.title.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

    try {
      // 1. Instant 0s in-memory cache check
      const hit = memoryPuzzleCache.get(cacheKey);
      if (hit && Array.isArray(hit.pieces) && hit.pieces.length === 4 && hit.secretKeyword) {
        setActiveDraft(draft);
        setActivePuzzle({ ...hit, cached: true });
        setScreen('quiz');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setStartingQuiz(false);
        return;
      }

      // 2. Fetch from server with 19.5s AbortController timeout guard (allows live web retrieval + AI generation)
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 19500);
      let res: Response;
      try {
        res = await fetch('/api/puzzles/ai-generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            title: draft.title,
            author: draft.author,
            stage: stats.stage.stage,
            difficultyName: stats.stage.difficultyName,
            studentReflection: draft.reflection,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      const contentType = res.headers.get('content-type') ?? '';
      const isJson = contentType.toLowerCase().includes('application/json');

      // Static hosting (e.g. Vercel without Node backend) returns 404/HTML instead of JSON — retrieve directly from online Wikipedia/OpenLibrary!
      if (!isJson || res.status === 404 || res.status === 405 || res.status >= 500) {
        const onlinePuzzle = await buildOnlineBackedPuzzleFallback(draft);
        setActiveDraft(draft);
        setActivePuzzle(onlinePuzzle);
        setScreen('quiz');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !Array.isArray((data as GeneratedPuzzle).pieces)) {
        if (res.status >= 400 && res.status < 500 && data && typeof data.error === 'string') {
          throw new Error(data.error);
        }
        const onlinePuzzle = await buildOnlineBackedPuzzleFallback(draft);
        setActiveDraft(draft);
        setActivePuzzle(onlinePuzzle);
        setScreen('quiz');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const puzzlePayload = data as GeneratedPuzzle;

      // Save non-fallback AI puzzle to in-memory cache for instant repeat plays
      if (!puzzlePayload.fallbackUsed) {
        memoryPuzzleCache.set(cacheKey, puzzlePayload);
      }

      setActiveDraft(draft);
      setActivePuzzle(puzzlePayload);
      setScreen('quiz');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        err instanceof TypeError ||
        err instanceof SyntaxError
      ) {
        // Network error / offline / timeout / non-JSON response: fetch online or curated book puzzle cleanly
        const onlinePuzzle = await buildOnlineBackedPuzzleFallback(draft);
        setActiveDraft(draft);
        setActivePuzzle(onlinePuzzle);
        setScreen('quiz');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setStartQuizError(
          err instanceof Error
            ? err.message
            : 'Không thể kết nối máy chủ AI lúc này. Em vui lòng thử lại sau vài giây nhé!'
        );
      }
    } finally {
      setStartingQuiz(false);
    }
  };

  const handleAutoRecordVictory = useCallback(
    (result: {
      scorePercent: number;
      keywordSolved: boolean;
      feedbackTitle: string;
      encouragement: string;
      stampTitle: string;
    }) => {
      if (!citizen || !activeDraft) return;
      // Record as pending Admin approval so student cannot inflate book counts before review
      recordConfirmedBook(citizen.citizenId, activeDraft, result);
      refreshActiveCitizen(citizen.citizenId);
      const updated = getCitizenBundle(citizen.citizenId);
      if (updated) {
        saveCitizenSessionCache(updated.citizen, updated.books);
      }
      void syncUserProgressToSupabase(citizen.citizenId);
    },
    [citizen, activeDraft, refreshActiveCitizen]
  );

  const handleUpdateOwnProfile = (patch: {
    fullName?: string;
    className: string;
    schoolYear: string;
    nickname: string;
    favoriteGenre: string;
    gender?: StudentGender;
  }) => {
    if (!citizen) return;
    const updated = updateCitizenProfile(citizen.citizenId, patch);
    setCitizen(updated.citizen);
    setStats(updated.stats);
    setBooks(updated.books);
    saveCitizenSessionCache(updated.citizen, updated.books);
    refreshGlobalAggregates();
    void syncUserProgressToSupabase(citizen.citizenId);
    showToast('Đã cập nhật thông tin AI Reading Passport - Hộ chiếu sách thông minh thành công!');
  };

  const handleUpdateOwnAvatar = (payload: {
    avatarStamp: AvatarStampId;
    avatarPhoto: string | null;
  }) => {
    if (!citizen) return;
    const updated = updateCitizenAvatar(citizen.citizenId, payload);
    setCitizen(updated.citizen);
    setStats(updated.stats);
    setBooks(updated.books);
    saveCitizenSessionCache(updated.citizen, updated.books);
    refreshGlobalAggregates();
    showToast('Đã cập nhật ảnh đại diện Hộ chiếu thành công!');
  };

  const handleInspectCitizen = (citizenId: string) => {
    const bundle = getCitizenBundle(citizenId);
    if (!bundle) return;
    setInspectedBundle(bundle);
    setAdminOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateInspectedProfile = (patch: {
    fullName?: string;
    className: string;
    schoolYear: string;
    nickname: string;
    favoriteGenre: string;
    gender?: StudentGender;
  }) => {
    if (!inspectedBundle) return;
    const updated = updateCitizenProfile(inspectedBundle.citizen.citizenId, patch);
    setInspectedBundle(updated);
    if (citizen?.citizenId === updated.citizen.citizenId) {
      setCitizen(updated.citizen);
      setStats(updated.stats);
      setBooks(updated.books);
    }
    refreshGlobalAggregates();
    void syncUserProgressToSupabase(updated.citizen.citizenId);
    showToast('Đã đồng bộ thông tin học sinh trên toàn hệ thống!');
  };

  const handleUpdateInspectedAvatar = (payload: {
    avatarStamp: AvatarStampId;
    avatarPhoto: string | null;
  }) => {
    if (!inspectedBundle) return;
    const updated = updateCitizenAvatar(inspectedBundle.citizen.citizenId, payload);
    setInspectedBundle(updated);
    if (citizen?.citizenId === updated.citizen.citizenId) {
      setCitizen(updated.citizen);
      setStats(updated.stats);
      setBooks(updated.books);
    }
    refreshGlobalAggregates();
    showToast('Đã cập nhật ảnh đại diện Hộ chiếu cho học sinh!');
  };

  const handleAdminDataUpdated = () => {
    refreshGlobalAggregates();
    if (citizen) {
      const stillExists = getCitizenBundle(citizen.citizenId);
      if (!stillExists) {
        handleLogout();
      } else {
        setCitizen(stillExists.citizen);
        setStats(stillExists.stats);
        setBooks(stillExists.books);
      }
    }
  };

  return (
    <>
      {inspectedBundle ? (
        <DashboardView
          citizen={inspectedBundle.citizen}
          stats={inspectedBundle.stats}
          books={inspectedBundle.books}
          leaderboardData={leaderboardData}
          recommendedBooks={recommendedBooks}
          communityBookCount={communityCount}
          libraryLinks={libraryLinks}
          isAdminInspect
          startingQuiz={false}
          startError={null}
          toastMessage={toastMessage}
          onStartQuiz={async () => {}}
          onUpdateProfile={handleUpdateInspectedProfile}
          onUpdateAvatar={handleUpdateInspectedAvatar}
          onBackToAdmin={() => {
            setInspectedBundle(null);
            setAdminOpen(true);
          }}
          onLogout={() => {
            setInspectedBundle(null);
            setAdminOpen(true);
          }}
        />
      ) : (
        <>
          {screen === 'login' && (
            <LoginPassportView
              leaderboardData={leaderboardData}
              hasActiveAdminSession={Boolean(adminSession)}
              onOpenAdmin={() => setAdminOpen(true)}
              onRefreshLeaderboard={() => void refreshLeaderboardFromSupabase()}
              onAdminLoginSuccess={(session) => {
                setAdminSession(session);
                setAdminOpen(true);
              }}
              onLoginSuccess={handleLoginSuccess}
            />
          )}

          {screen === 'dashboard' && citizen && stats && (
            <DashboardView
              citizen={citizen}
              stats={stats}
              books={books}
              leaderboardData={leaderboardData}
              recommendedBooks={recommendedBooks}
              communityBookCount={communityCount}
              libraryLinks={libraryLinks}
              startingQuiz={startingQuiz}
              startError={startQuizError}
              toastMessage={toastMessage}
              onStartQuiz={handleStartQuiz}
              onUpdateProfile={handleUpdateOwnProfile}
              onUpdateAvatar={handleUpdateOwnAvatar}
              onRefreshLeaderboard={() => void refreshLeaderboardFromSupabase()}
              onLogout={handleLogout}
            />
          )}

          {screen === 'quiz' && citizen && stats && activeDraft && activePuzzle && (
            <QuizPuzzleView
              citizen={citizen}
              stage={stats.stage}
              draft={activeDraft}
              puzzle={activePuzzle}
              onAutoRecordVictory={handleAutoRecordVictory}
              onCancelToDashboard={(msg) => {
                setActiveDraft(null);
                setActivePuzzle(null);
                setScreen('dashboard');
                if (msg) showToast(msg);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </>
      )}

      <AdminModal
        open={adminOpen}
        libraryLinks={libraryLinks}
        externalSession={adminSession}
        onExternalSessionChange={(next) => setAdminSession(next)}
        onClose={() => setAdminOpen(false)}
        onInspectCitizen={handleInspectCitizen}
        onDataUpdated={handleAdminDataUpdated}
        onLibraryLinksUpdated={(links) => {
          setLibraryLinks(links);
          showToast('Đã cập nhật đường dẫn Thư viện số thành công!');
        }}
      />

      {/* Celebratory Stage Badge Unlock Modal after completing book #5, #10, #15, or #20 */}
      {screen === 'dashboard' && newlyUnlockedBadge && citizen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chúc mừng mở khóa ${newlyUnlockedBadge.badgeTitle}`}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setNewlyUnlockedBadge(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[28px] bg-gradient-to-b from-[#08307E] via-[#0B3E9E] to-[#06225E] p-2 shadow-2xl"
          >
            <div className="rounded-[22px] bg-[#FFFDF6] border-2 border-[#FACC15] p-6 text-center space-y-4">
              <p className="font-mono text-xs font-bold tracking-[0.16em] text-[#B45309]">
                CHÚC MỪNG HOÀN THÀNH {newlyUnlockedBadge.stageLabel.toUpperCase()}
              </p>
              <h2 className="font-display text-2xl font-extrabold text-[#0B2D73] leading-tight">
                Mở Khóa {newlyUnlockedBadge.badgeTitle}!
              </h2>

              <div className="flex justify-center py-1">
                <div className="w-44 h-44 rounded-full p-2 bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#D97706] shadow-[0_12px_36px_rgba(245,158,11,0.55)]">
                  <div className="w-full h-full rounded-full overflow-hidden">
                    <img
                      src={newlyUnlockedBadge.imageUrl}
                      alt={newlyUnlockedBadge.badgeTitle}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover scale-[1.18]"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <p className="font-display text-base font-extrabold text-[#B45309]">
                  Danh hiệu: {newlyUnlockedBadge.honorRank}
                </p>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  Chúc mừng <strong className="text-[#0B224C]">{citizen.fullName}</strong> đã hoàn thành mốc{' '}
                  <strong>{newlyUnlockedBadge.targetBooks} cuốn sách</strong>! Huy hiệu mới đã được lưu vào mục{' '}
                  <strong>Thành tích &amp; Huy hiệu</strong> kèm Giấy chứng nhận tải về.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setNewlyUnlockedBadge(null)}
                className="w-full py-2.5 min-h-[44px] rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] hover:brightness-105 text-[#2B1700] border border-[#D97706] shadow-md font-display text-sm font-extrabold cursor-pointer"
              >
                Nhận Huy Hiệu Ngay!
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Music toggle lives in the Login header and directly beneath the Reading Map on Dashboard; keep floating toggle on Quiz screen */}
      {!inspectedBundle && screen === 'quiz' && <MusicToggleButton variant="floating" />}
      <PWAInstallBanner hidden={screen === 'quiz' || adminOpen || Boolean(inspectedBundle)} />
      <OfflineStatusBanner />
    </>
  );
}
