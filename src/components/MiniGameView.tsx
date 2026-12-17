import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookCheck,
  BookOpen,
  CheckCircle2,
  Clock,
  Crown,
  FileCheck2,
  Gamepad2,
  Lightbulb,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { BookRecord, CitizenProfile, CitizenStats } from '../types/passport';
import { BOOK_SHELVES, type BookShelfId } from '../data/bookWorldData';
import {
  checkBookHasLocalSourceContent,
  fetchLibraryBooksFromServer,
  getUploadedBooks,
  type UploadedBookMeta,
} from '../data/bookFileStorage';
import {
  COGNITIVE_TIER_META,
  INSUFFICIENT_BOOK_DATA_MESSAGE,
  RELATION_TYPE_LABELS,
  SHELF_SHORT_LABELS,
  normalizeBookTitleKey,
  selectClueDeckForRound,
  selectMemoryPairsForRound,
  selectTreasureDeckForRound,
  shuffleItems,
  type BookBankApiResponse,
  type ClueChallengeItem,
  type MemoryPairItem,
  type OpenApplicationEvaluationResult,
  type TreasureQuestionItem,
  type VerifiedBookQuestionBank,
} from '../data/miniGameBank';
import { isBookApproved } from '../data/passportStore';
import {
  buildVerifiedMiniGameBankFromOnlineText,
  fetchOnlineBookDataClient,
} from '../data/onlineBookClient';
import {
  ChallengeMotifIllustration,
  buildBookGameThemeTitle,
  inferChallengeMotif,
} from '../data/bookSceneArtwork';
import {
  loadUserProgressFromSupabase,
  readLocalMiniGameProgress,
  syncUserProgressToSupabase,
  writeLocalMiniGameProgress,
} from '../data/userProgressSync';

const MINIGAME_HERO_IMG = '/src/assets/images/minigame_island_hero_1796890661485.jpg';
const MEMORY_COVER_IMG = '/src/assets/images/minigame_memory_art_1796891675167.jpg';
const CLUE_COVER_IMG = '/src/assets/images/minigame_clue_art_1796891674848.jpg';
const TREASURE_COVER_IMG = '/src/assets/images/minigame_treasure_art_1796891678504.jpg';

interface MiniGameViewProps {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
  isAdminInspect?: boolean;
  onGoToCheckIn: (bookNum?: number) => void;
}

type MiniGameId = 'memory' | 'clues' | 'treasure';
type DifficultyLevel = 1 | 2 | 3 | 4 | 5;

interface LevelConfig {
  level: DifficultyLevel;
  title: string;
  subtitle: string;
  cognitiveFocus: string;
  memoryPairs: number;
  clueRounds: number;
  triviaSeconds: number;
  scoreMultiplier: number;
  starBonus: number;
}

const LEVEL_CONFIGS: LevelConfig[] = [
  {
    level: 1,
    title: 'Mức 1 · Khởi Động',
    subtitle: 'Nhận biết từ nội dung sách (4 cặp · 3 vòng · 60s)',
    cognitiveFocus: 'Nhân vật – Sự kiện · Nhận biết trực tiếp từ văn bản gốc',
    memoryPairs: 4,
    clueRounds: 3,
    triviaSeconds: 60,
    scoreMultiplier: 1.0,
    starBonus: 0,
  },
  {
    level: 2,
    title: 'Mức 2 · Khám Phá',
    subtitle: 'Kết nối chi tiết & hiểu nội dung (4 cặp · 4 vòng · 60s)',
    cognitiveFocus: 'Chi tiết – Nguyên nhân · Đọc hiểu & phân tích',
    memoryPairs: 4,
    clueRounds: 4,
    triviaSeconds: 60,
    scoreMultiplier: 1.2,
    starBonus: 0,
  },
  {
    level: 3,
    title: 'Mức 3 · Tăng Tốc',
    subtitle: 'Phân tích chủ đề & suy luận sâu (4 cặp · 4 vòng · 60s)',
    cognitiveFocus: 'Chủ đề – Tâm lý nhân vật · Thông hiểu & Vận dụng',
    memoryPairs: 4,
    clueRounds: 4,
    triviaSeconds: 60,
    scoreMultiplier: 1.4,
    starBonus: 1,
  },
  {
    level: 4,
    title: 'Mức 4 · Chinh Phục',
    subtitle: 'Tư duy phản biện & vận dụng thực tiễn (4 cặp · 5 vòng · 60s)',
    cognitiveFocus: 'Phân tích sâu · Vận dụng tình huống & quan điểm cá nhân',
    memoryPairs: 4,
    clueRounds: 5,
    triviaSeconds: 60,
    scoreMultiplier: 1.7,
    starBonus: 1,
  },
  {
    level: 5,
    title: 'Mức 5 · Boss Chặng',
    subtitle: 'Đọc sâu & vận dụng toàn diện x2 Sao (4 cặp · 5 vòng · 60s)',
    cognitiveFocus: 'Tổng hợp toàn diện · Vận dụng đa góc nhìn có căn cứ',
    memoryPairs: 4,
    clueRounds: 5,
    triviaSeconds: 60,
    scoreMultiplier: 2.0,
    starBonus: 2,
  },
];

const STAGE_META: { stage: 1 | 2 | 3 | 4; label: string; range: string; startBook: number }[] = [
  { stage: 1, label: 'Chặng 1', range: 'Ải 1–5', startBook: 1 },
  { stage: 2, label: 'Chặng 2', range: 'Ải 6–10', startBook: 6 },
  { stage: 3, label: 'Chặng 3', range: 'Ải 11–15', startBook: 11 },
  { stage: 4, label: 'Chặng 4', range: 'Ải 16–20', startBook: 16 },
];

interface BookGameCompletion {
  bookTitle: string;
  gameId: MiniGameId;
  score: number;
  completedAt: string;
}

interface MiniGameRecord {
  totalStars: number;
  memoryBestScore: number;
  cluesBestScore: number;
  treasureBestScore: number;
  gamesPlayed: number;
  bookCompletions?: BookGameCompletion[];
}

const DEFAULT_RECORD: MiniGameRecord = {
  totalStars: 0,
  memoryBestScore: 0,
  cluesBestScore: 0,
  treasureBestScore: 0,
  gamesPlayed: 0,
  bookCompletions: [],
};

function loadMiniGameRecord(citizenId: string): MiniGameRecord {
  return readLocalMiniGameProgress(citizenId);
}

function saveMiniGameRecord(citizenId: string, record: MiniGameRecord) {
  const normalized: MiniGameRecord = {
    totalStars: Number(record.totalStars) || 0,
    memoryBestScore: Number(record.memoryBestScore) || 0,
    cluesBestScore: Number(record.cluesBestScore) || 0,
    treasureBestScore: Number(record.treasureBestScore) || 0,
    gamesPlayed: Number(record.gamesPlayed) || 0,
    bookCompletions: Array.isArray(record.bookCompletions) ? record.bookCompletions : [],
  };
  writeLocalMiniGameProgress(citizenId, {
    ...normalized,
    bookCompletions: normalized.bookCompletions ?? [],
  });
  void syncUserProgressToSupabase(citizenId, {
    miniGameProgress: {
      ...normalized,
      bookCompletions: normalized.bookCompletions ?? [],
    },
  });
}

function playGameTone(type: 'flip' | 'match' | 'wrong' | 'win', muted: boolean) {
  if (muted) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, start: number, dur: number, gainPeak = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'wrong' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    if (type === 'flip') {
      playNote(520, now, 0.07, 0.05);
    } else if (type === 'match') {
      playNote(587.33, now, 0.1, 0.07);
      playNote(880, now + 0.08, 0.16, 0.08);
    } else if (type === 'wrong') {
      playNote(240, now, 0.14, 0.06);
    } else if (type === 'win') {
      playNote(523.25, now, 0.12, 0.08);
      playNote(659.25, now + 0.1, 0.12, 0.08);
      playNote(783.99, now + 0.2, 0.14, 0.08);
      playNote(1046.5, now + 0.32, 0.28, 0.09);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 800);
  } catch {
    // audio unavailable
  }
}

interface SelectableBookOption {
  key: string;
  bookId?: string;
  title: string;
  author: string;
  shelfId?: BookShelfId;
  source: 'checked_in' | 'library';
  checkedInApproved?: boolean;
  hasSufficientContent: boolean;
  hasVerifiedQuestionBank: boolean;
}

interface MemoryCardItem {
  uid: string;
  pairId: string;
  side: 'left' | 'right';
  label: string;
  subLabel: string;
  relationBadge: string;
  matched: boolean;
}

function buildMemoryDeckFromPairs(chosenPairs: MemoryPairItem[]): MemoryCardItem[] {
  const raw: MemoryCardItem[] = chosenPairs.flatMap((pair) => [
    {
      uid: `${pair.pairId}-left`,
      pairId: pair.pairId,
      side: 'left',
      label: pair.leftLabel,
      subLabel: pair.leftSubLabel,
      relationBadge: RELATION_TYPE_LABELS[pair.relationType],
      matched: false,
    },
    {
      uid: `${pair.pairId}-right`,
      pairId: pair.pairId,
      side: 'right',
      label: pair.rightLabel,
      subLabel: pair.rightSubLabel,
      relationBadge: RELATION_TYPE_LABELS[pair.relationType],
      matched: false,
    },
  ]);
  return shuffleItems(raw);
}

interface ReviewedTreasureEntry {
  question: TreasureQuestionItem;
  pickedIndex: number;
  isCorrect: boolean;
  openAnswerText?: string;
  openEval?: OpenApplicationEvaluationResult;
}

export function MiniGameView({
  citizen,
  stats,
  books,
  isAdminInspect = false,
  onGoToCheckIn,
}: MiniGameViewProps) {
  const totalBooks = stats.totalBooks;
  const currentActiveStage = Math.min(
    4,
    Math.floor(Math.max(0, totalBooks - 1) / 5) + 1
  ) as 1 | 2 | 3 | 4;
  const [selectedStage, setSelectedStage] = useState<1 | 2 | 3 | 4>(currentActiveStage);
  const [selectedShelfFilter, setSelectedShelfFilter] = useState<BookShelfId | 'all'>('all');

  const stageInfo = STAGE_META.find((s) => s.stage === selectedStage) ?? STAGE_META[0];
  const unlockedInStage = Math.max(0, Math.min(5, totalBooks - (stageInfo.startBook - 1)));
  const hasAnyUnlockedInStage = unlockedInStage > 0;

  const [selectedLevel, setSelectedLevel] = useState<DifficultyLevel>(
    () => Math.max(1, Math.min(5, unlockedInStage || 1)) as DifficultyLevel
  );

  // Sync authoritative Book World catalog from server
  const [libraryBooks, setLibraryBooks] = useState<UploadedBookMeta[]>(() => getUploadedBooks());

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void fetchLibraryBooksFromServer().then((fetched) => {
        if (active) setLibraryBooks(fetched);
      });
    };
    refresh();
    window.addEventListener('hcds-library-updated', refresh);
    return () => {
      active = false;
      window.removeEventListener('hcds-library-updated', refresh);
    };
  }, []);

  // Build Step-1 selectable book list: student's read/checked-in books + library books
  const { checkedInOptions, libraryOptions, allBookOptions } = useMemo(() => {
    const libraryByNormTitle = new Map<string, UploadedBookMeta>();
    for (const lb of libraryBooks) {
      const norm = normalizeBookTitleKey(lb.title);
      if (norm && !libraryByNormTitle.has(norm)) {
        libraryByNormTitle.set(norm, lb);
      }
    }

    const seenCheckedNorm = new Set<string>();
    const checkedIn: SelectableBookOption[] = [];
    const sortedStudentBooks = [...books].sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );
    for (const sb of sortedStudentBooks) {
      const norm = normalizeBookTitleKey(sb.title);
      if (!norm || seenCheckedNorm.has(norm)) continue;
      seenCheckedNorm.add(norm);
      const matchedLib = libraryByNormTitle.get(norm);
      checkedIn.push({
        key: matchedLib ? `lib:${matchedLib.id}` : `checkin:${norm}`,
        bookId: matchedLib?.id,
        title: matchedLib?.title || sb.title,
        author: matchedLib?.author || sb.author,
        shelfId: matchedLib?.shelfIds[0],
        source: 'checked_in',
        checkedInApproved: isBookApproved(sb),
        hasSufficientContent: matchedLib ? checkBookHasLocalSourceContent(matchedLib) : false,
        hasVerifiedQuestionBank: Boolean(matchedLib?.hasVerifiedQuestionBank),
      });
    }

    const libOpts: SelectableBookOption[] = libraryBooks
      .filter((lb) =>
        selectedShelfFilter === 'all' ? true : lb.shelfIds.includes(selectedShelfFilter)
      )
      .map((lb) => ({
        key: `lib:${lb.id}`,
        bookId: lb.id,
        title: lb.title,
        author: lb.author,
        shelfId: lb.shelfIds[0],
        source: 'library',
        hasSufficientContent: checkBookHasLocalSourceContent(lb),
        hasVerifiedQuestionBank: Boolean(lb.hasVerifiedQuestionBank),
      }));

    // Deduplicated full list (preserving checked-in books first)
    const combinedMap = new Map<string, SelectableBookOption>();
    for (const opt of checkedIn) combinedMap.set(opt.key, opt);
    for (const opt of libOpts) {
      if (!combinedMap.has(opt.key)) combinedMap.set(opt.key, opt);
    }

    return {
      checkedInOptions: checkedIn,
      libraryOptions: libOpts,
      allBookOptions: Array.from(combinedMap.values()),
    };
  }, [books, libraryBooks, selectedShelfFilter]);

  const [selectedBookKey, setSelectedBookKey] = useState<string>('');

  // Auto-select the student's most recently read book (or first available library book)
  useEffect(() => {
    if (selectedBookKey && allBookOptions.some((o) => o.key === selectedBookKey)) {
      return;
    }
    if (checkedInOptions.length > 0) {
      setSelectedBookKey(checkedInOptions[0].key);
    } else if (libraryOptions.length > 0) {
      const readyFirst = libraryOptions.find((o) => o.hasSufficientContent) ?? libraryOptions[0];
      setSelectedBookKey(readyFirst.key);
    } else {
      setSelectedBookKey('');
    }
  }, [selectedBookKey, allBookOptions, checkedInOptions, libraryOptions]);

  const selectedBook = useMemo(
    () => allBookOptions.find((o) => o.key === selectedBookKey) ?? null,
    [allBookOptions, selectedBookKey]
  );

  // Steps 2–4: Retrieve, analyze, and verify question bank strictly for selectedBook
  const [bankStatus, setBankStatus] = useState<'idle' | 'loading' | 'ready' | 'insufficient' | 'error'>('idle');
  const [verifiedBank, setVerifiedBank] = useState<VerifiedBookQuestionBank | null>(null);
  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [bankReason, setBankReason] = useState<string | null>(null);
  const [bankReloadTick, setBankReloadTick] = useState(0);

  useEffect(() => {
    if (!selectedBook) {
      setBankStatus('idle');
      setVerifiedBank(null);
      setBankNotice(null);
      setBankReason(null);
      return;
    }

    let cancelled = false;
    setActiveGame(null);
    setBankStatus('loading');
    setVerifiedBank(null);
    setBankNotice(null);
    setBankReason(null);

    const loadBookBank = async () => {
      const tryClientOnlineBank = async () => {
        const online = await fetchOnlineBookDataClient(selectedBook.title, selectedBook.author);
        if (cancelled) return;
        if (online && online.extract.length >= 220) {
          const bank = buildVerifiedMiniGameBankFromOnlineText({
            bookId: selectedBook.bookId || `online-${selectedBook.key}`,
            title: selectedBook.title,
            author: selectedBook.author,
            shelfId: selectedBook.shelfId ?? 'thieu-nhi',
            online,
          });
          if (bank) {
            setVerifiedBank(bank);
            setBankStatus('ready');
            setBankNotice(null);
            setBankReason(null);
            return;
          }
        }
        setVerifiedBank(null);
        setBankStatus('insufficient');
        setBankNotice(INSUFFICIENT_BOOK_DATA_MESSAGE);
        setBankReason(
          `Chưa tìm thấy đủ dữ liệu nội dung trực tuyến hoặc tài liệu đính kèm cho "${selectedBook.title}".`
        );
      };

      try {
        const res = await fetch('/api/minigame/book-bank', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId: selectedBook.bookId,
            title: selectedBook.title,
            author: selectedBook.author,
          }),
        });
        const contentType = res.headers.get('content-type') ?? '';
        const isJson = contentType.toLowerCase().includes('application/json');
        if (!isJson || res.status === 404 || res.status === 405 || res.status >= 500) {
          await tryClientOnlineBank();
          return;
        }

        const data = (await res.json().catch(() => ({}))) as BookBankApiResponse & { error?: string };
        if (cancelled) return;

        if (!res.ok) {
          setBankStatus('error');
          setBankNotice(
            data.error || 'Chưa thể đối chiếu dữ liệu cuốn sách lúc này. Em vui lòng thử lại sau.'
          );
          return;
        }

        if (data.status === 'ready' && data.bank) {
          setVerifiedBank(data.bank);
          setBankStatus('ready');
          setBankNotice(null);
          setBankReason(null);
        } else {
          setVerifiedBank(null);
          setBankStatus('insufficient');
          setBankNotice(
            data.status === 'insufficient_data' && data.message
              ? data.message
              : INSUFFICIENT_BOOK_DATA_MESSAGE
          );
          setBankReason(data.status === 'insufficient_data' ? data.reason ?? null : null);
        }
      } catch {
        if (cancelled) return;
        await tryClientOnlineBank();
      }
    };

    void loadBookBank();
    return () => {
      cancelled = true;
    };
  }, [selectedBook?.key, selectedBook?.bookId, selectedBook?.title, bankReloadTick]);

  // Sync selected level cleanly when switching Chặng or reading new books
  useEffect(() => {
    if (unlockedInStage > 0 && selectedLevel > unlockedInStage) {
      setSelectedLevel(unlockedInStage as DifficultyLevel);
    } else if (unlockedInStage > 0 && selectedLevel < 1) {
      setSelectedLevel(1);
    }
  }, [unlockedInStage, selectedLevel]);

  const activeConfig = LEVEL_CONFIGS[selectedLevel - 1] ?? LEVEL_CONFIGS[0];
  const isCurrentLevelPlayable = unlockedInStage >= selectedLevel;
  // STRICT RULE #6: Games ONLY unlock when selected book has a quality-audited verified question bank!
  const isBookBankVerified = bankStatus === 'ready' && verifiedBank !== null;
  const canLaunchGames = isCurrentLevelPlayable && isBookBankVerified;

  const [record, setRecord] = useState<MiniGameRecord>(() =>
    loadMiniGameRecord(citizen.citizenId)
  );
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null);
  const [muted, setMuted] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const [cardImgFailed, setCardImgFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    const normalizedId = citizen.citizenId.trim().toUpperCase();
    setRecord(loadMiniGameRecord(citizen.citizenId));
    setActiveGame(null);
    void loadUserProgressFromSupabase(citizen.citizenId).then(() => {
      if (active) {
        setRecord(loadMiniGameRecord(citizen.citizenId));
      }
    });
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string }>).detail;
      if (!detail?.userId || detail.userId === normalizedId) {
        setRecord(loadMiniGameRecord(citizen.citizenId));
      }
    };
    window.addEventListener('hcds-user-progress-synced', onSynced);
    return () => {
      active = false;
      window.removeEventListener('hcds-user-progress-synced', onSynced);
    };
  }, [citizen.citizenId]);

  const commitGameResult = useCallback(
    (gameId: MiniGameId, score: number, earnedStars: number) => {
      const completedTitle = verifiedBank?.bookTitle || selectedBook?.title || 'Sách đã đọc';
      setRecord((prev) => {
        const prevList = Array.isArray(prev.bookCompletions) ? prev.bookCompletions : [];
        const next: MiniGameRecord = {
          totalStars: prev.totalStars + earnedStars,
          memoryBestScore:
            gameId === 'memory' ? Math.max(prev.memoryBestScore, score) : prev.memoryBestScore,
          cluesBestScore:
            gameId === 'clues' ? Math.max(prev.cluesBestScore, score) : prev.cluesBestScore,
          treasureBestScore:
            gameId === 'treasure'
              ? Math.max(prev.treasureBestScore, score)
              : prev.treasureBestScore,
          gamesPlayed: prev.gamesPlayed + 1,
          bookCompletions: [
            {
              bookTitle: completedTitle,
              gameId,
              score,
              completedAt: new Date().toISOString(),
            },
            ...prevList,
          ].slice(0, 60),
        };
        saveMiniGameRecord(citizen.citizenId, next);
        return next;
      });
    },
    [citizen.citizenId, verifiedBank?.bookTitle, selectedBook?.title]
  );

  // ==================== GAME 1 STATE: LẬT THẺ TRUY TÌM TÁC GIẢ (4 CẶP · 8 THẺ TỪ SÁCH) ====================
  const [memActivePairs, setMemActivePairs] = useState<MemoryPairItem[]>([]);
  const [memCards, setMemCards] = useState<MemoryCardItem[]>([]);
  const [memFlipped, setMemFlipped] = useState<string[]>([]);
  const [memMoves, setMemMoves] = useState(0);
  const [memCombo, setMemCombo] = useState(0);
  const [memScore, setMemScore] = useState(0);
  const [memSeconds, setMemSeconds] = useState(0);
  const [memDone, setMemDone] = useState(false);
  const [memLocked, setMemLocked] = useState(false);
  const [memLastMatched, setMemLastMatched] = useState<MemoryPairItem | null>(null);
  const [memMismatchHint, setMemMismatchHint] = useState<string | null>(null);
  const memTimerRef = useRef<number | null>(null);

  const startMemoryGame = useCallback(() => {
    if (!canLaunchGames || !verifiedBank) return;
    const pairs = selectMemoryPairsForRound(verifiedBank.memoryPairs, selectedLevel);
    if (pairs.length < 4) return;
    setMemActivePairs(pairs);
    setMemCards(buildMemoryDeckFromPairs(pairs));
    setMemFlipped([]);
    setMemMoves(0);
    setMemCombo(0);
    setMemScore(0);
    setMemSeconds(0);
    setMemDone(false);
    setMemLocked(false);
    setMemLastMatched(null);
    setMemMismatchHint(null);
    setActiveGame('memory');
  }, [canLaunchGames, verifiedBank, selectedLevel]);

  useEffect(() => {
    if (activeGame !== 'memory' || memDone) return;
    memTimerRef.current = window.setInterval(() => {
      setMemSeconds((s) => s + 1);
    }, 1000);
    return () => {
      if (memTimerRef.current !== null) window.clearInterval(memTimerRef.current);
    };
  }, [activeGame, memDone]);

  const handleFlipMemoryCard = (card: MemoryCardItem) => {
    if (memLocked || memDone || card.matched || memFlipped.includes(card.uid)) return;
    playGameTone('flip', muted);
    setMemMismatchHint(null);
    const nextFlipped = [...memFlipped, card.uid];
    setMemFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setMemMoves((m) => m + 1);
      setMemLocked(true);
      const first = memCards.find((c) => c.uid === nextFlipped[0]);
      const second = card;

      if (first && first.pairId === second.pairId) {
        const matchedPair = memActivePairs.find((p) => p.pairId === second.pairId) ?? null;
        const nextCombo = memCombo + 1;
        const pointsEarned = Math.round((100 + nextCombo * 25) * activeConfig.scoreMultiplier);
        const nextScore = memScore + pointsEarned;
        setMemCombo(nextCombo);
        setMemScore(nextScore);
        setMemLastMatched(matchedPair);
        playGameTone('match', muted);

        window.setTimeout(() => {
          setMemCards((prev) => {
            const updated = prev.map((c) =>
              c.pairId === second.pairId ? { ...c, matched: true } : c
            );
            if (updated.every((c) => c.matched)) {
              setMemDone(true);
              playGameTone('win', muted);
              const bonus = Math.max(0, 120 - memSeconds * 2);
              const finalScore = nextScore + bonus;
              setMemScore(finalScore);
              const baseStars = memMoves <= 6 ? 3 : memMoves <= 9 ? 2 : 1;
              commitGameResult('memory', finalScore, baseStars + activeConfig.starBonus);
            }
            return updated;
          });
          setMemFlipped([]);
          setMemLocked(false);
        }, 320);
      } else {
        setMemCombo(0);
        setMemMismatchHint(
          `Hai thẻ này chưa khớp mối liên hệ trong cuốn "${verifiedBank?.bookTitle ?? ''}". Em hãy nhớ lại nhân vật, sự kiện và chi tiết tương ứng trong sách nhé!`
        );
        playGameTone('wrong', muted);
        window.setTimeout(() => {
          setMemFlipped([]);
          setMemLocked(false);
        }, 720);
      }
    }
  };

  // ==================== GAME 2 STATE: ĐOÁN TỰA SÁCH QUA MANH MỐI (SUY LUẬN TỪ NỘI DUNG SÁCH) ====================
  const [clueDeck, setClueDeck] = useState<ClueChallengeItem[]>([]);
  const [clueIndex, setClueIndex] = useState(0);
  const [clueHintsShown, setClueHintsShown] = useState(1);
  const [clueEliminated, setClueEliminated] = useState<number[]>([]);
  const [clueResolved, setClueResolved] = useState(false);
  const [cluePickedFinal, setCluePickedFinal] = useState<number | null>(null);
  const [clueShowWrongHint, setClueShowWrongHint] = useState(false);
  const [clueScore, setClueScore] = useState(0);
  const [clueCorrectCount, setClueCorrectCount] = useState(0);
  const [clueSeconds, setClueSeconds] = useState(0);
  const [clueDone, setClueDone] = useState(false);
  const [clueHistory, setClueHistory] = useState<
    { item: ClueChallengeItem; solved: boolean; hintsUsed: number }[]
  >([]);

  const startClueGame = useCallback(() => {
    if (!canLaunchGames || !verifiedBank) return;
    const deck = selectClueDeckForRound(
      verifiedBank.clueChallenges,
      activeConfig.clueRounds,
      selectedLevel
    );
    if (deck.length === 0) return;
    setClueDeck(deck);
    setClueIndex(0);
    setClueHintsShown(1);
    setClueEliminated([]);
    setClueResolved(false);
    setCluePickedFinal(null);
    setClueShowWrongHint(false);
    setClueScore(0);
    setClueCorrectCount(0);
    setClueSeconds(0);
    setClueDone(false);
    setClueHistory([]);
    setActiveGame('clues');
  }, [canLaunchGames, verifiedBank, activeConfig.clueRounds, selectedLevel]);

  useEffect(() => {
    if (activeGame !== 'clues' || clueDone) return;
    const id = window.setInterval(() => {
      setClueSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeGame, clueDone]);

  const handleAnswerClue = (optionIdx: number) => {
    if (clueResolved || clueDone || clueEliminated.includes(optionIdx)) return;
    const current = clueDeck[clueIndex];
    if (!current) return;
    const isRight = optionIdx === current.correctIndex;

    if (isRight) {
      const hadRetry = clueEliminated.length > 0;
      const basePts = hadRetry
        ? 60
        : clueHintsShown === 1
          ? 150
          : clueHintsShown === 2
            ? 110
            : 85;
      const gained = Math.round(basePts * activeConfig.scoreMultiplier);
      setClueScore((s) => s + gained);
      setClueCorrectCount((c) => c + 1);
      setCluePickedFinal(optionIdx);
      setClueResolved(true);
      setClueShowWrongHint(false);
      setClueHintsShown(3);
      setClueHistory((prev) => [
        ...prev,
        { item: current, solved: true, hintsUsed: clueHintsShown },
      ]);
      playGameTone('match', muted);
    } else {
      playGameTone('wrong', muted);
      const nextEliminated = [...clueEliminated, optionIdx];
      setClueEliminated(nextEliminated);

      if (nextEliminated.length === 1) {
        setClueShowWrongHint(true);
        setClueHintsShown((h) => Math.min(3, h + 1));
      } else {
        setCluePickedFinal(optionIdx);
        setClueResolved(true);
        setClueHintsShown(3);
        setClueHistory((prev) => [
          ...prev,
          { item: current, solved: false, hintsUsed: 3 },
        ]);
      }
    }
  };

  const handleRevealClueAnswer = () => {
    if (clueResolved || clueDone) return;
    const current = clueDeck[clueIndex];
    if (!current) return;
    setCluePickedFinal(-1);
    setClueResolved(true);
    setClueHintsShown(3);
    setClueHistory((prev) => [...prev, { item: current, solved: false, hintsUsed: 3 }]);
  };

  const handleNextClue = () => {
    if (clueIndex + 1 >= clueDeck.length) {
      setClueDone(true);
      playGameTone('win', muted);
      const ratio = clueCorrectCount / Math.max(1, clueDeck.length);
      const baseStars = ratio >= 0.8 ? 3 : ratio >= 0.5 ? 2 : 1;
      commitGameResult('clues', clueScore, baseStars + activeConfig.starBonus);
      return;
    }
    setClueIndex((i) => i + 1);
    setClueHintsShown(1);
    setClueEliminated([]);
    setClueResolved(false);
    setCluePickedFinal(null);
    setClueShowWrongHint(false);
  };

  // ==================== GAME 3 STATE: RƯƠNG KHO BÁU TRI THỨC (60S · ĐỌC HIỂU & VẬN DỤNG MỞ) ====================
  const [triviaDeck, setTriviaDeck] = useState<TreasureQuestionItem[]>([]);
  const [triviaIdx, setTriviaIdx] = useState(0);
  const [triviaTimeLeft, setTriviaTimeLeft] = useState(activeConfig.triviaSeconds);
  const [triviaScore, setTriviaScore] = useState(0);
  const [triviaStreak, setTriviaStreak] = useState(0);
  const [triviaAnswered, setTriviaAnswered] = useState(0);
  const [triviaCorrectCount, setTriviaCorrectCount] = useState(0);
  const [triviaPickedIdx, setTriviaPickedIdx] = useState<number | null>(null);
  const [triviaReviewed, setTriviaReviewed] = useState<ReviewedTreasureEntry[]>([]);
  const [triviaDone, setTriviaDone] = useState(false);
  const triviaScoredRef = useRef(false);

  // Open-ended Application question state (Mức 3 – Vận dụng chấp nhận nhiều quan điểm hợp lý)
  const [openAnswerInput, setOpenAnswerInput] = useState('');
  const [openEvalBusy, setOpenEvalBusy] = useState(false);
  const [openEvalError, setOpenEvalError] = useState<string | null>(null);
  const [openEvalResult, setOpenEvalResult] = useState<OpenApplicationEvaluationResult | null>(null);

  const startTriviaGame = useCallback(() => {
    if (!canLaunchGames || !verifiedBank) return;
    const deck = selectTreasureDeckForRound(verifiedBank.treasureQuestions, selectedLevel);
    if (deck.length === 0) return;
    setTriviaDeck(deck);
    setTriviaIdx(0);
    setTriviaTimeLeft(activeConfig.triviaSeconds);
    setTriviaScore(0);
    setTriviaStreak(0);
    setTriviaAnswered(0);
    setTriviaCorrectCount(0);
    setTriviaPickedIdx(null);
    setTriviaReviewed([]);
    setTriviaDone(false);
    setOpenAnswerInput('');
    setOpenEvalBusy(false);
    setOpenEvalError(null);
    setOpenEvalResult(null);
    triviaScoredRef.current = false;
    setActiveGame('treasure');
  }, [canLaunchGames, verifiedBank, selectedLevel, activeConfig.triviaSeconds]);

  const currentTriviaQuestion = triviaDeck[triviaIdx] ?? null;
  const isCurrentOpenQuestion = currentTriviaQuestion?.questionKind === 'open_application';
  const isTriviaPaused =
    triviaPickedIdx !== null ||
    openEvalResult !== null ||
    openEvalBusy ||
    isCurrentOpenQuestion;

  // Đồng hồ 60s tạm dừng khi đọc giải thích HOẶC khi học sinh đang viết câu trả lời mở vận dụng
  useEffect(() => {
    if (activeGame !== 'treasure' || triviaDone || isTriviaPaused) return;
    const id = window.setInterval(() => {
      setTriviaTimeLeft((t) => {
        if (t <= 1) {
          setTriviaDone(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeGame, triviaDone, isTriviaPaused]);

  useEffect(() => {
    if (activeGame === 'treasure' && triviaDone && !triviaScoredRef.current) {
      triviaScoredRef.current = true;
      playGameTone('win', muted);
      const baseStars = triviaScore >= 500 ? 3 : triviaScore >= 250 ? 2 : triviaScore > 0 ? 1 : 0;
      commitGameResult(
        'treasure',
        triviaScore,
        baseStars > 0 ? baseStars + activeConfig.starBonus : 0
      );
    }
  }, [activeGame, triviaDone, triviaScore, muted, commitGameResult, activeConfig.starBonus]);

  const handleTriviaPick = (idx: number) => {
    if (triviaDone || triviaPickedIdx !== null) return;
    const current = triviaDeck[triviaIdx];
    if (!current || current.questionKind === 'open_application') return;
    const isRight = idx === current.correctIndex;
    setTriviaPickedIdx(idx);
    setTriviaAnswered((n) => n + 1);
    setTriviaReviewed((prev) => [...prev, { question: current, pickedIndex: idx, isCorrect: isRight }]);

    if (isRight) {
      const nextStreak = triviaStreak + 1;
      const tierBonus = current.tier === 3 ? 35 : current.tier === 2 ? 20 : 0;
      setTriviaStreak(nextStreak);
      setTriviaCorrectCount((c) => c + 1);
      setTriviaScore(
        (s) => s + Math.round((100 + tierBonus + nextStreak * 15) * activeConfig.scoreMultiplier)
      );
      playGameTone('match', muted);
    } else {
      setTriviaStreak(0);
      playGameTone('wrong', muted);
    }
  };

  const handleSubmitOpenApplication = async () => {
    const current = triviaDeck[triviaIdx];
    if (!current || !verifiedBank || openEvalBusy || openEvalResult) return;
    const trimmed = openAnswerInput.trim();
    if (trimmed.length < 15) {
      setOpenEvalError('Em hãy viết ít nhất 1–2 câu nêu rõ quan điểm và liên hệ từ nội dung sách nhé.');
      return;
    }

    setOpenEvalError(null);
    setOpenEvalBusy(true);
    try {
      const res = await fetch('/api/minigame/evaluate-open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: verifiedBank.bookId,
          bookTitle: verifiedBank.bookTitle,
          bookAuthor: verifiedBank.author,
          questionPrompt: current.prompt,
          citation: current.citation,
          acceptedPerspectives: current.acceptedPerspectives ?? [],
          evidenceAnchors: current.evidenceAnchors ?? [],
          studentAnswer: trimmed,
        }),
      });
      const contentType = res.headers.get('content-type') ?? '';
      const isJson = contentType.toLowerCase().includes('application/json');
      let evalRes: OpenApplicationEvaluationResult;

      if (!isJson || res.status === 404 || res.status === 405 || res.status >= 500) {
        const wordLen = trimmed.split(/\s+/).filter(Boolean).length;
        const hasReasonableThought = wordLen >= 5;
        evalRes = {
          accepted: hasReasonableThought,
          scoreLevel: wordLen >= 16 ? 'excellent' : hasReasonableThought ? 'good' : 'needs_evidence',
          pointsAwarded: wordLen >= 16 ? 180 : hasReasonableThought ? 140 : 40,
          feedback: hasReasonableThought
            ? `Câu trả lời của em có liên hệ hợp lý với nội dung phổ thông từ "${verifiedBank.bookTitle}".`
            : 'Em hãy viết thêm chi tiết gắn với nhân vật hoặc bài học trong sách nhé.',
          groundedEvidenceNote: current.citation,
          otherValidPerspectives: current.acceptedPerspectives ?? [],
        };
      } else {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Chưa thể chấm câu trả lời mở lúc này. Em vui lòng gửi lại nhé.');
        }
        evalRes = data as OpenApplicationEvaluationResult;
      }
      setOpenEvalResult(evalRes);
      setTriviaAnswered((n) => n + 1);
      setTriviaReviewed((prev) => [
        ...prev,
        {
          question: current,
          pickedIndex: -1,
          isCorrect: evalRes.accepted,
          openAnswerText: trimmed,
          openEval: evalRes,
        },
      ]);

      if (evalRes.accepted) {
        const nextStreak = triviaStreak + 1;
        setTriviaStreak(nextStreak);
        setTriviaCorrectCount((c) => c + 1);
        setTriviaScore(
          (s) => s + Math.round((evalRes.pointsAwarded + nextStreak * 15) * activeConfig.scoreMultiplier)
        );
        playGameTone('match', muted);
      } else {
        setTriviaStreak(0);
        playGameTone('wrong', muted);
      }
    } catch (err) {
      setOpenEvalError(
        err instanceof Error ? err.message : 'Chưa thể đối chiếu câu trả lời vận dụng.'
      );
    } finally {
      setOpenEvalBusy(false);
    }
  };

  const handleTriviaNext = () => {
    if (triviaIdx + 1 >= triviaDeck.length || triviaTimeLeft <= 0) {
      setTriviaDone(true);
      setTriviaPickedIdx(null);
      setOpenEvalResult(null);
      setOpenAnswerInput('');
      return;
    }
    setTriviaIdx((i) => i + 1);
    setTriviaPickedIdx(null);
    setOpenEvalResult(null);
    setOpenAnswerInput('');
    setOpenEvalError(null);
  };

  const chestTier =
    triviaScore >= 850
      ? 'Rương Kim Cương'
      : triviaScore >= 500
        ? 'Rương Vàng Rực Rỡ'
        : triviaScore >= 240
          ? 'Rương Bạc Tri Thức'
          : 'Rương Đồng Khởi Đầu';

  const nextBookToUnlock = totalBooks + 1;
  const stageProgressPercent = Math.round((unlockedInStage / 5) * 100);

  const portalGames = useMemo(
    () => [
      {
        id: 'memory' as MiniGameId,
        tag: `MỨC ${selectedLevel} · 4 CẶP (8 THẺ)`,
        title: 'Ghép Thẻ Nhân Vật & Tình Tiết',
        desc: `Ghép đúng từng nhân vật với phẩm chất, hành động và chi tiết tiêu biểu trong chính cuốn sách em chọn, kèm hình minh họa và căn cứ.`,
        cover: MEMORY_COVER_IMG,
        fallbackBg: 'from-[#1D4ED8] via-[#2563EB] to-[#0EA5E9]',
        ctaBg: 'from-[#38BDF8] via-[#2563EB] to-[#1D4ED8] text-white border-[#93C5FD]',
        accentText: 'text-[#93C5FD]',
        bestScore: record.memoryBestScore,
        ctaLabel: `Chơi Mức ${selectedLevel} ngay`,
        Icon: BookOpen,
        onPlay: startMemoryGame,
      },
      {
        id: 'clues' as MiniGameId,
        tag: `MỨC ${selectedLevel} · ${
          verifiedBank ? Math.min(activeConfig.clueRounds, verifiedBank.clueChallenges.length) : activeConfig.clueRounds
        } VÒNG`,
        title: 'Giải Mã Nhân Vật & Chi Tiết',
        desc: `Quan sát hình ảnh minh họa gắn với từ khóa và suy luận 3 tầng manh mối để giải mã nhân vật, bảo vật hoặc tình tiết cốt lõi trong sách.`,
        cover: CLUE_COVER_IMG,
        fallbackBg: 'from-[#B45309] via-[#D97706] to-[#F59E0B]',
        ctaBg: 'from-[#FFE57F] via-[#FACC15] to-[#F59E0B] text-[#3B1702] border-[#FEF08A]',
        accentText: 'text-[#FDE047]',
        bestScore: record.cluesBestScore,
        ctaLabel: `Chơi Mức ${selectedLevel} ngay`,
        Icon: Lightbulb,
        onPlay: startClueGame,
      },
      {
        id: 'treasure' as MiniGameId,
        tag: `MỨC ${selectedLevel} · 60 GIÂY`,
        title: 'Khám Phá Thế Giới Sách 60s',
        desc: `Chinh phục câu hỏi đồng bộ Hình ảnh – Từ khóa – Nội dung sách (Đọc hiểu và Vận dụng mở) với giải thích chi tiết sau mỗi câu.`,
        cover: TREASURE_COVER_IMG,
        fallbackBg: 'from-[#047857] via-[#059669] to-[#10B981]',
        ctaBg: 'from-[#34D399] via-[#10B981] to-[#047857] text-white border-[#A7F3D0]',
        accentText: 'text-[#6EE7B7]',
        bestScore: record.treasureBestScore,
        ctaLabel: `Mở Rương Mức ${selectedLevel}`,
        Icon: Zap,
        onPlay: startTriviaGame,
      },
    ],
    [
      selectedLevel,
      activeConfig.clueRounds,
      verifiedBank,
      record.memoryBestScore,
      record.cluesBestScore,
      record.treasureBestScore,
      startMemoryGame,
      startClueGame,
      startTriviaGame,
    ]
  );

  return (
    <div className="space-y-6 pb-8">
      {/* ==================== GRAND ILLUSTRATED ISLAND HERO BANNER ==================== */}
      <section className="relative rounded-[30px] overflow-hidden border-[3px] border-white/95 shadow-[0_18px_45px_rgba(10,44,96,0.28)] bg-[#08224A] text-white">
        {!heroFailed && (
          <img
            src={MINIGAME_HERO_IMG}
            alt="Đảo Mini Game Kho Báu Tri Thức"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-70 pointer-events-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#061A3A]/92 via-[#0A2D63]/74 to-[#0A3A70]/35 pointer-events-none"
        />

        <div className="relative z-10 px-6 sm:px-9 py-7 sm:py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-extrabold text-[#FFE57F] tracking-wide">
              <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CHỦ ĐỀ XUYÊN SUỐT · ĐỒNG BỘ HÌNH ẢNH – TỪ KHÓA – CÂU HỎI</span>
            </div>

            <h2 className="font-display text-2xl sm:text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
              GIẢI MÃ NHÂN VẬT{' '}
              <span className="bg-gradient-to-b from-[#FFF3B0] via-[#FFE066] to-[#F59E0B] bg-clip-text text-transparent">
                KHÁM PHÁ THẾ GIỚI SÁCH
              </span>
            </h2>

            <p className="text-sm sm:text-[15px] text-sky-100/95 leading-relaxed max-w-xl">
              {totalBooks > 0
                ? `${citizen.fullName} đã mở khóa ${totalBooks} mức độ đọc sách! Mỗi cuốn sách có một chủ đề trò chơi riêng với hình ảnh minh họa, từ khóa và câu hỏi bám sát nhân vật, tình tiết trong chính tác phẩm.`
                : 'Mỗi cuốn sách em đọc và Check-in thành công sẽ mở khóa một chủ đề giải mã riêng — đồng bộ hình ảnh minh họa, từ khóa và câu hỏi gắn trực tiếp với nhân vật, tình tiết trong sách!'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="px-4 py-2.5 rounded-2xl bg-[#071A38]/75 backdrop-blur-md border border-[#FFE57F]/40 flex items-center gap-3 shadow-lg">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#FFE57F] to-[#F59E0B] text-[#3B1702] flex items-center justify-center shadow-inner">
                <Crown className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="leading-tight">
                <p className="text-[10px] font-mono uppercase tracking-wider text-sky-200/85">
                  Sao Kho Báu
                </p>
                <p className="font-display text-xl font-extrabold text-[#FFE57F] tabular-nums">
                  {record.totalStars} ★
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="px-3.5 py-3 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/35 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#FFE57F]" aria-hidden="true" />
              )}
              <span>{muted ? 'Tắt âm' : 'Âm thanh'}</span>
            </button>

            {activeGame && (
              <button
                type="button"
                onClick={() => setActiveGame(null)}
                className="px-4 py-3 rounded-2xl bg-white text-[#0B224C] hover:bg-sky-50 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Chọn trò khác</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ==================== 5-LEVEL-PER-STAGE STEPPING PATH + STEP 1 BOOK SELECTOR ==================== */}
      {!activeGame && (
        <section className="relative rounded-[28px] overflow-hidden bg-gradient-to-br from-[#0B2B63] via-[#134691] to-[#0D6296] border-[3px] border-white/90 shadow-[0_18px_42px_rgba(11,43,99,0.28)] p-5 sm:p-7 text-white space-y-5">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(253,224,71,0.22),transparent_48%)] pointer-events-none"
          />

          {/* Stage Switcher Tabs (Chặng 1–4, 5 ải/chặng) */}
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {STAGE_META.map((st) => {
                const active = selectedStage === st.stage;
                const stUnlocked = Math.max(0, Math.min(5, totalBooks - (st.startBook - 1)));
                return (
                  <button
                    key={st.stage}
                    type="button"
                    onClick={() => {
                      setSelectedStage(st.stage);
                      setSelectedLevel(Math.max(1, stUnlocked) as DifficultyLevel);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-display font-extrabold transition-colors cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-[#FFE985] to-[#F59E0B] text-[#3B1702] shadow-md'
                        : 'bg-white/12 hover:bg-white/20 text-sky-100 border border-white/20'
                    }`}
                  >
                    {st.label} ({st.range}) · {stUnlocked}/5
                  </button>
                );
              })}
            </div>

            {!isAdminInspect && totalBooks < 20 && (
              <button
                type="button"
                onClick={() => onGoToCheckIn(nextBookToUnlock)}
                className="px-5 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-b from-[#FFE57F] via-[#FACC15] to-[#F59E0B] hover:brightness-105 text-[#3B1702] border-2 border-[#FFFBEB] border-b-[3px] border-b-[#B45309] font-display text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Đọc &amp; Check-in Ải #{nextBookToUnlock} để mở Mức mới</span>
              </button>
            )}
          </div>

          {/* 5 Interactive Stepping Stones (1 book = 1 difficulty level!) */}
          <div className="relative z-10 pt-2 pb-1">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-11 left-[10%] right-[10%] h-2.5 rounded-full bg-white/15 overflow-hidden"
            >
              <div
                style={{ width: `${stageProgressPercent}%` }}
                className="h-full bg-gradient-to-r from-[#34D399] via-[#FFE57F] to-[#F59E0B] rounded-full transition-all duration-500"
              />
            </div>

            <div className="relative grid grid-cols-5 gap-2 sm:gap-4">
              {LEVEL_CONFIGS.map((cfg) => {
                const bookNumber = stageInfo.startBook + (cfg.level - 1);
                const isLevelUnlocked = totalBooks >= bookNumber;
                const isNextToCheckIn = totalBooks + 1 === bookNumber;
                const isSelected = selectedLevel === cfg.level && isLevelUnlocked;

                return (
                  <button
                    key={cfg.level}
                    type="button"
                    onClick={() => {
                      if (isLevelUnlocked) {
                        setSelectedLevel(cfg.level);
                      } else if (isNextToCheckIn && !isAdminInspect) {
                        onGoToCheckIn(bookNumber);
                      }
                    }}
                    className={`group flex flex-col items-center gap-2 text-center ${
                      isLevelUnlocked || (isNextToCheckIn && !isAdminInspect)
                        ? 'cursor-pointer'
                        : 'cursor-default'
                    }`}
                  >
                    <div
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center border-[3px] shadow-xl transition-colors ${
                        isSelected
                          ? 'bg-gradient-to-b from-[#FFF099] via-[#FACC15] to-[#D97706] border-white text-[#3B1702] shadow-[0_0_28px_rgba(250,204,21,0.85)] ring-4 ring-[#FDE047]/45'
                          : isLevelUnlocked
                            ? 'bg-gradient-to-b from-[#34D399] to-[#059669] border-[#D1FAE5] text-white shadow-[0_0_20px_rgba(52,211,153,0.45)] hover:brightness-110'
                            : isNextToCheckIn
                              ? 'bg-gradient-to-b from-[#38BDF8] to-[#1D4ED8] border-[#FFE57F] text-white ring-4 ring-sky-300/35 hover:brightness-110'
                              : 'bg-gradient-to-b from-[#1E3F73] to-[#11274D] border-sky-300/30 text-sky-200/65'
                      }`}
                    >
                      {isSelected ? (
                        <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-[#3B1702] ml-0.5" aria-hidden="true" />
                      ) : isLevelUnlocked ? (
                        <CheckCircle2 className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
                      ) : isNextToCheckIn ? (
                        <Sparkles className="w-6 h-6 text-[#FFE57F]" aria-hidden="true" />
                      ) : (
                        <Lock className="w-5 h-5" aria-hidden="true" />
                      )}
                    </div>

                    <div className="space-y-0.5">
                      <p
                        className={`font-display text-xs sm:text-sm font-extrabold tabular-nums ${
                          isSelected
                            ? 'text-[#FFE57F]'
                            : isLevelUnlocked
                              ? 'text-[#6EE7B7]'
                              : isNextToCheckIn
                                ? 'text-white'
                                : 'text-sky-200/70'
                        }`}
                      >
                        Ải #{bookNumber} · Mức {cfg.level}
                      </p>
                      <p className="text-[10px] sm:text-[11px] font-semibold text-sky-100/80">
                        {isSelected
                          ? 'Đang chọn chơi'
                          : isLevelUnlocked
                            ? 'Đã mở · Bấm chọn'
                            : isNextToCheckIn
                              ? 'Check-in để mở'
                              : `Đọc cuốn #${bookNumber}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 1–4: SELECT EXACT BOOK & VERIFY SOURCE-GROUNDED QUESTION BANK */}
          <div className="relative z-10 rounded-2xl bg-[#071F48]/70 border border-white/20 p-4 sm:p-5 space-y-4 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-white/15">
              <p className="font-semibold text-sky-50">
                {hasAnyUnlockedInStage ? (
                  <>
                    Đang chọn: <strong className="text-[#FFE57F]">{activeConfig.title}</strong> —{' '}
                    {activeConfig.subtitle}
                  </>
                ) : (
                  <>
                    Chặng này chưa có ải nào được mở. Hãy Check-in cuốn sách số{' '}
                    <strong className="text-[#FFE57F]">#{stageInfo.startBook}</strong> để mở khóa
                    ngay <strong>Mức 1 · Khởi Động</strong>!
                  </>
                )}
              </p>
              <span className="font-mono font-bold text-[#6EE7B7] shrink-0">
                Hệ số điểm: x{activeConfig.scoreMultiplier}
              </span>
            </div>

            {/* Book Source Selector (Checked-in Books + Library Books) */}
            <div className="space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookCheck className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
                  <p className="font-display text-sm font-extrabold text-white">
                    Bước 1 · Chọn cuốn sách em đã đọc để tạo câu hỏi bám sát nội dung gốc
                  </p>
                </div>

                {/* Optional shelf filter for library books */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedShelfFilter('all')}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                      selectedShelfFilter === 'all'
                        ? 'bg-[#FFE57F] text-[#3B1702]'
                        : 'bg-white/10 hover:bg-white/20 text-sky-100'
                    }`}
                  >
                    Tất cả tủ
                  </button>
                  {BOOK_SHELVES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedShelfFilter(s.id)}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                        selectedShelfFilter === s.id
                          ? 'bg-[#FFE57F] text-[#3B1702]'
                          : 'bg-white/10 hover:bg-white/20 text-sky-100'
                      }`}
                    >
                      {s.shortTitle}
                    </button>
                  ))}
                </div>
              </div>

              {allBookOptions.length === 0 ? (
                <div className="rounded-xl bg-amber-400/15 border border-amber-300/45 px-4 py-3 text-amber-100 leading-relaxed">
                  <p className="font-bold text-[#FFE57F]">
                    Chưa có cuốn sách nào được check-in hoặc tải lên Thư viện Book World.
                  </p>
                  <p className="text-xs mt-1">
                    {INSUFFICIENT_BOOK_DATA_MESSAGE}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-7 space-y-2">
                    <label
                      htmlFor="minigame-book-select"
                      className="block text-[11px] font-bold uppercase tracking-wide text-sky-200"
                    >
                      Cuốn sách đang chọn cho 3 trò chơi:
                    </label>
                    <select
                      id="minigame-book-select"
                      value={selectedBookKey}
                      onChange={(e) => setSelectedBookKey(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white text-[#0B224C] font-bold text-base sm:text-sm border-2 border-[#93C5FD] focus:outline-none focus:ring-2 focus:ring-[#FFE57F]"
                    >
                      {checkedInOptions.length > 0 && (
                        <optgroup label="Sách em đã đọc / đã Check-in">
                          {checkedInOptions.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.hasVerifiedQuestionBank
                                ? '✓ [Đã kiểm định] '
                                : opt.hasSufficientContent
                                  ? '● [Đủ tài liệu] '
                                  : '○ [Chưa đủ nội dung] '}
                              {opt.title} — {opt.author}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {libraryOptions.length > 0 && (
                        <optgroup label="Sách trong Thư viện Book World">
                          {libraryOptions.map((opt) => (
                            <option key={`libopt-${opt.key}`} value={opt.key}>
                              {opt.hasVerifiedQuestionBank
                                ? '✓ [Đã kiểm định] '
                                : opt.hasSufficientContent
                                  ? '● [Đủ tài liệu] '
                                  : '○ [Chưa đủ nội dung] '}
                              {opt.title} — {opt.author}
                              {opt.shelfId ? ` (${SHELF_SHORT_LABELS[opt.shelfId]})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    {selectedBook && (
                      <p className="text-[11px] text-sky-200/90">
                        Nguồn chọn:{' '}
                        <strong>
                          {selectedBook.source === 'checked_in'
                            ? 'Sách em đã Check-in trong Hộ chiếu'
                            : 'Thư viện Book World'}
                        </strong>
                        {selectedBook.shelfId ? ` · ${SHELF_SHORT_LABELS[selectedBook.shelfId]}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Step 2–4 Live Quality Audit Status Card */}
                  <div className="md:col-span-5">
                    {bankStatus === 'loading' && (
                      <div className="rounded-xl bg-sky-400/15 border border-sky-300/45 px-3.5 py-3 flex items-start gap-2.5">
                        <Loader2 className="w-4 h-4 text-[#FFE57F] animate-spin shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="space-y-0.5">
                          <p className="font-bold text-[#FFE57F]">
                            Đang truy xuất &amp; kiểm định tài liệu gốc...
                          </p>
                          <p className="text-[11px] text-sky-100/90 leading-relaxed">
                            Hệ thống đang phân tích nội dung cuốn sách và đối chiếu 6 tiêu chí chất
                            lượng trước khi mở trò chơi.
                          </p>
                        </div>
                      </div>
                    )}

                    {bankStatus === 'ready' && verifiedBank && (
                      <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/55 px-3.5 py-3 space-y-1.5">
                        <div className="flex items-center gap-1.5 font-extrabold text-[#6EE7B7]">
                          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Đã kiểm định 6 tiêu chí · Sẵn sàng mở 3 trò chơi</span>
                        </div>
                        <p className="text-[11px] text-emerald-50 leading-relaxed">
                          Ngân hàng riêng của <strong>&ldquo;{verifiedBank.bookTitle}&rdquo;</strong>:{' '}
                          {verifiedBank.memoryPairs.length} cặp lật thẻ ·{' '}
                          {verifiedBank.clueChallenges.length} vòng manh mối ·{' '}
                          {verifiedBank.treasureQuestions.length} câu rương kho báu (mọi đáp án đều
                          có giải thích &amp; dẫn chiếu căn cứ).
                        </p>
                      </div>
                    )}

                    {bankStatus === 'insufficient' && (
                      <div className="rounded-xl bg-amber-500/20 border-2 border-amber-300/75 px-3.5 py-3 space-y-1.5">
                        <div className="flex items-start gap-2 font-extrabold text-[#FFE57F]">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{bankNotice || INSUFFICIENT_BOOK_DATA_MESSAGE}</span>
                        </div>
                        {bankReason && (
                          <p className="text-[11px] text-amber-100/90 leading-relaxed">
                            {bankReason} (Quản trị viên có thể bổ sung tài liệu PDF/TXT hoặc nội dung
                            sách tại mục Quản trị viên → Thư viện sách.)
                          </p>
                        )}
                      </div>
                    )}

                    {bankStatus === 'error' && (
                      <div className="rounded-xl bg-rose-500/20 border border-rose-300/60 px-3.5 py-3 space-y-2">
                        <p className="font-bold text-rose-100">{bankNotice}</p>
                        <button
                          type="button"
                          onClick={() => setBankReloadTick((t) => t + 1)}
                          className="px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Thử kiểm định lại
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== COHESIVE BOOK THEME SPOTLIGHT BANNER ==================== */}
      {!activeGame && bankStatus === 'ready' && verifiedBank && (
        <section className="rounded-[24px] bg-gradient-to-r from-[#0F3168] via-[#174690] to-[#0B396E] border-2 border-[#FFE57F]/75 shadow-[0_14px_34px_rgba(10,36,80,0.22)] p-5 sm:p-6 text-white">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono font-extrabold uppercase tracking-wider text-[#FFE57F]">
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>CHỦ ĐỀ TRÒ CHƠI RIÊNG CỦA SÁCH · ĐỒNG BỘ 3 CHIỀU</span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                {verifiedBank.gameThemeTitle || buildBookGameThemeTitle(verifiedBank.bookTitle)}
              </h3>
              <p className="text-xs sm:text-sm text-sky-100/95 leading-relaxed">
                {verifiedBank.themeSummary ||
                  `Toàn bộ hình ảnh minh họa, từ khóa và câu hỏi trong 3 trò chơi đều xoay quanh nhân vật, vật phẩm biểu tượng và tình tiết tiêu biểu của "${verifiedBank.bookTitle}".`}
              </p>
            </div>

            {(() => {
              const keywords = Array.from(
                new Set(
                  [
                    ...verifiedBank.memoryPairs.map((m) => m.focusKeyword || m.leftLabel),
                    ...verifiedBank.clueChallenges.map((c) => c.focusKeyword || c.targetAnswer),
                    ...verifiedBank.treasureQuestions.map((q) => q.focusKeyword || ''),
                  ]
                    .map((k) => k.trim())
                    .filter((k) => k.length >= 2 && k.length <= 28)
                )
              ).slice(0, 6);
              if (keywords.length === 0) return null;
              return (
                <div className="lg:max-w-sm space-y-1.5 shrink-0">
                  <p className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-sky-200">
                    Từ khóa &amp; Nhân vật trọng tâm
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {keywords.map((kw) => (
                      <span
                        key={kw}
                        className="px-2.5 py-1 rounded-lg bg-[#071F48]/80 border border-[#FFE57F]/45 text-xs font-display font-bold text-[#FFE57F]"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {/* ==================== 3 ILLUSTRATED 3D GAME PORTAL CARDS ==================== */}
      {!activeGame && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {portalGames.map((game) => {
            const Icon = game.Icon;
            return (
              <article
                key={game.id}
                className="group relative rounded-[28px] overflow-hidden border-[3px] border-white/95 shadow-[0_16px_38px_rgba(10,36,80,0.26)] bg-[#0A234B] text-white flex flex-col justify-between transition-shadow duration-300"
              >
                <div
                  className={`relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br ${game.fallbackBg}`}
                >
                  {!cardImgFailed[game.id] && (
                    <img
                      src={game.cover}
                      alt={game.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setCardImgFailed((prev) => ({ ...prev, [game.id]: true }))
                      }
                      className={`w-full h-full object-cover ${
                        canLaunchGames ? '' : 'brightness-90 saturate-90'
                      }`}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0A234B] via-[#0A234B]/20 to-transparent"
                  />

                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#071A38]/82 backdrop-blur-xs border border-white/25 inline-flex items-center gap-1.5 text-[10.5px] font-mono font-extrabold text-white">
                    <Icon className={`w-3.5 h-3.5 ${game.accentText}`} aria-hidden="true" />
                    <span>{game.tag}</span>
                  </div>

                  {canLaunchGames ? (
                    game.bestScore > 0 && (
                      <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#FFE57F] text-[#3B1702] text-[11px] font-mono font-extrabold shadow-md tabular-nums">
                        ★ {game.bestScore}
                      </div>
                    )
                  ) : !isCurrentLevelPlayable ? (
                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#071A38]/85 border border-[#FFE57F]/50 text-[#FFE57F] text-[11px] font-bold inline-flex items-center gap-1 shadow-md">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>Đọc Ải #{stageInfo.startBook}</span>
                    </div>
                  ) : (
                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#071A38]/85 border border-amber-300/60 text-[#FFE57F] text-[11px] font-bold inline-flex items-center gap-1 shadow-md">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>{bankStatus === 'loading' ? 'Đang kiểm định' : 'Chưa đủ dữ liệu'}</span>
                    </div>
                  )}
                </div>

                <div className="p-5 pt-2 flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-2">
                    <h3 className="font-display text-xl font-extrabold text-white leading-snug">
                      {game.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-sky-100/85 leading-relaxed">
                      {game.desc}
                    </p>
                  </div>

                  {canLaunchGames ? (
                    <button
                      type="button"
                      onClick={game.onPlay}
                      className={`w-full min-h-[48px] px-4 py-3 rounded-2xl bg-gradient-to-b ${game.ctaBg} border-2 font-display text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-lg hover:brightness-105 transition-all cursor-pointer`}
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      <span>{game.ctaLabel}</span>
                    </button>
                  ) : !isCurrentLevelPlayable ? (
                    <button
                      type="button"
                      disabled={isAdminInspect}
                      onClick={() => {
                        if (!isAdminInspect) onGoToCheckIn(nextBookToUnlock);
                      }}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/30 text-[#FFE57F] font-display text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Lock className="w-4 h-4" aria-hidden="true" />
                      <span>Check-in cuốn #{nextBookToUnlock} để mở khóa</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/10 border border-amber-300/40 text-amber-200 font-display text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-not-allowed opacity-85"
                    >
                      {bankStatus === 'loading' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Đang kiểm định nội dung sách...</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4" aria-hidden="true" />
                          <span>Chưa đủ dữ liệu nội dung sách</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* ==================== GAME 1 ARENA: GHÉP THẺ NHÂN VẬT & TÌNH TIẾT ==================== */}
      {canLaunchGames && verifiedBank && activeGame === 'memory' && (
        <section className="rounded-[28px] bg-gradient-to-b from-[#0E2E63] to-[#081C3E] border-[3px] border-white/90 shadow-2xl p-5 sm:p-7 text-white space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/15">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#FFE57F]">
                Ghép Thẻ Nhân Vật &amp; Tình Tiết ·{' '}
                {verifiedBank.gameThemeTitle || buildBookGameThemeTitle(verifiedBank.bookTitle)}
              </h3>
              <p className="text-xs text-sky-100/85">
                {activeConfig.title} · Sách:{' '}
                <strong className="text-white">{verifiedBank.bookTitle}</strong> ({verifiedBank.author}) ·
                Ghép {memCards.filter((c) => c.matched).length / 2}/4 cặp
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
              <span>
                Điểm: <strong className="text-[#FFE57F]">{memScore}</strong>
              </span>
              <span>
                Lượt: <strong>{memMoves}</strong>
              </span>
              <span>
                Combo: <strong className="text-[#6EE7B7]">x{Math.max(1, memCombo)}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                {memSeconds}s
              </span>
              <button
                type="button"
                onClick={startMemoryGame}
                className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-sans font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bộ thẻ mới</span>
              </button>
            </div>
          </div>

          {memDone ? (
            <div className="rounded-3xl bg-white text-[#0B224C] p-6 sm:p-8 space-y-5 max-w-2xl mx-auto shadow-xl">
              <div className="text-center space-y-2.5">
                <Trophy className="w-12 h-12 text-[#F59E0B] mx-auto" aria-hidden="true" />
                <h4 className="font-display text-2xl font-extrabold">
                  Hoàn thành ghép thẻ · {verifiedBank.bookTitle}!
                </h4>
                <p className="text-sm text-slate-600">
                  Tổng điểm <strong className="font-mono text-[#1D4ED8]">{memScore}</strong> ·{' '}
                  <strong>4/4 cặp</strong> chính xác · {memMoves} lượt lật · {memSeconds} giây
                </p>
                <div className="flex items-center justify-center gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`w-7 h-7 ${
                        n <= (memMoves <= 6 ? 3 : memMoves <= 9 ? 2 : 1)
                          ? 'fill-[#FACC15] text-[#D97706]'
                          : 'text-slate-300'
                      }`}
                      aria-hidden="true"
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#1D4ED8]">
                  Từ khóa, kiến thức &amp; dẫn chiếu căn cứ từ cuốn sách &ldquo;{verifiedBank.bookTitle}&rdquo;:
                </p>
                {memActivePairs.map((pair) => (
                  <div
                    key={pair.pairId}
                    className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-left space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="text-xs font-extrabold text-[#0B224C]">
                        {pair.leftLabel} ↔ {pair.rightLabel}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {pair.focusKeyword && (
                          <span className="text-[10.5px] font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md">
                            Từ khóa: {pair.focusKeyword}
                          </span>
                        )}
                        <span className="text-[10.5px] font-bold text-[#1D4ED8] bg-blue-50 px-2 py-0.5 rounded-md">
                          {RELATION_TYPE_LABELS[pair.relationType]}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{pair.explanation}</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      <strong className="text-[#0B224C]">Căn cứ trong sách:</strong> {pair.citation}
                    </p>
                  </div>
                ))}
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 font-medium">
                  Thành tích đã được lưu vào Hộ chiếu cá nhân của {citizen.fullName}. Hãy tiếp tục
                  khám phá 2 trò chơi còn lại của cuốn sách này nhé!
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={startMemoryGame}
                  className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#153A75] text-white text-sm font-bold cursor-pointer"
                >
                  Chơi bộ thẻ mới
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGame(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  Về Đảo Mini Game
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {memLastMatched && (
                <div className="rounded-2xl bg-emerald-500/18 border border-emerald-300/50 p-3.5 sm:p-4 text-xs sm:text-sm space-y-3">
                  <ChallengeMotifIllustration
                    motif={
                      memLastMatched.visualMotif ??
                      inferChallengeMotif(
                        verifiedBank.bookTitle,
                        memLastMatched.focusKeyword || memLastMatched.leftLabel,
                        memLastMatched.explanation
                      )
                    }
                    focusKeyword={memLastMatched.focusKeyword || memLastMatched.leftLabel}
                    bookTitle={verifiedBank.bookTitle}
                    sceneTheme={verifiedBank.sceneTheme}
                    caption={memLastMatched.visualCaption || memLastMatched.explanation}
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-extrabold text-[#6EE7B7]">
                        Kết nối chính xác: {memLastMatched.leftLabel} ↔ {memLastMatched.rightLabel}
                      </p>
                      <span className="text-[11px] font-mono font-bold text-emerald-100">
                        {RELATION_TYPE_LABELS[memLastMatched.relationType]}
                      </span>
                    </div>
                    <p className="text-sky-50/95 leading-relaxed">{memLastMatched.explanation}</p>
                    <p className="text-[11px] text-[#FFE57F] font-semibold">
                      Căn cứ trong sách: {memLastMatched.citation}
                    </p>
                  </div>
                </div>
              )}

              {memMismatchHint && (
                <div className="rounded-2xl bg-amber-400/15 border border-amber-300/45 px-4 py-2.5 text-xs text-amber-100 font-medium">
                  {memMismatchHint}
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {memCards.map((card) => {
                  const revealed = card.matched || memFlipped.includes(card.uid);
                  return (
                    <button
                      key={card.uid}
                      type="button"
                      disabled={card.matched || memLocked}
                      onClick={() => handleFlipMemoryCard(card)}
                      className={`min-h-[128px] sm:min-h-[144px] rounded-2xl p-3.5 text-center flex flex-col items-center justify-center gap-1.5 border-2 transition-colors duration-150 ${
                        card.matched
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-950 cursor-default'
                          : revealed
                            ? 'bg-white border-[#FACC15] text-[#0B224C] shadow-lg cursor-default'
                            : 'bg-gradient-to-b from-[#2157A3] to-[#133368] border-[#60A5FA]/60 border-b-[4px] border-b-[#0B1E42] text-white hover:brightness-110 hover:border-[#FFE57F] cursor-pointer shadow-md'
                      }`}
                    >
                      {revealed ? (
                        <>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase tracking-wide ${
                              card.side === 'left' ? 'text-[#1D4ED8]' : 'text-[#B45309]'
                            }`}
                          >
                            {card.subLabel}
                          </span>
                          <span className="font-display text-xs sm:text-sm font-extrabold leading-snug">
                            {card.label}
                          </span>
                          <span className="text-[10px] text-slate-500 font-medium">
                            {card.relationBadge}
                          </span>
                        </>
                      ) : (
                        <>
                          <Star className="w-7 h-7 text-[#FFE57F]" aria-hidden="true" />
                          <span className="text-xs font-display font-bold text-sky-100">
                            Lật thẻ tri thức
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== GAME 2 ARENA: GIẢI MÃ NHÂN VẬT & CHI TIẾT ==================== */}
      {canLaunchGames && verifiedBank && activeGame === 'clues' && (
        <section className="rounded-[28px] bg-gradient-to-b from-[#132F63] to-[#0A1E44] border-[3px] border-[#FDE047]/80 shadow-2xl p-5 sm:p-7 text-white space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/15">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#FFE57F]">
                Giải Mã Nhân Vật &amp; Chi Tiết ·{' '}
                {verifiedBank.gameThemeTitle || buildBookGameThemeTitle(verifiedBank.bookTitle)}
              </h3>
              <p className="text-xs text-sky-100/85">
                {activeConfig.title} · Sách: <strong className="text-white">{verifiedBank.bookTitle}</strong> · Vòng{' '}
                {Math.min(clueIndex + 1, clueDeck.length)}/{clueDeck.length} · Hệ số điểm x
                {activeConfig.scoreMultiplier}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
              <span>
                Điểm: <strong className="text-[#FFE57F]">{clueScore}</strong>
              </span>
              <span>
                Đúng:{' '}
                <strong className="text-[#6EE7B7]">
                  {clueCorrectCount}/{clueDeck.length}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                {clueSeconds}s
              </span>
              <button
                type="button"
                onClick={startClueGame}
                className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-sans font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chơi lại</span>
              </button>
            </div>
          </div>

          {clueDone ? (
            <div className="rounded-3xl bg-white text-[#0B224C] p-6 sm:p-8 space-y-5 max-w-2xl mx-auto shadow-xl">
              <div className="text-center space-y-2">
                <Award className="w-12 h-12 text-[#D97706] mx-auto" aria-hidden="true" />
                <h4 className="font-display text-2xl font-extrabold">
                  Tổng kết suy luận · {verifiedBank.bookTitle}!
                </h4>
                <p className="text-sm text-slate-600">
                  Giải mã đúng{' '}
                  <strong className="text-emerald-700">
                    {clueCorrectCount}/{clueDeck.length}
                  </strong>{' '}
                  manh mối · Tổng điểm{' '}
                  <strong className="font-mono text-[#D97706]">{clueScore}</strong> · Thời gian{' '}
                  <strong>{clueSeconds}s</strong>
                </p>
              </div>

              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#B45309]">
                  Chi tiết &amp; dẫn chiếu căn cứ từ sách &ldquo;{verifiedBank.bookTitle}&rdquo;:
                </p>
                {clueHistory.map((entry, idx) => (
                  <div
                    key={`${entry.item.id}-${idx}`}
                    className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-left space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#0B224C]">
                        {entry.solved ? '✓ ' : '• '}
                        {entry.item.targetAnswer}{' '}
                        <span className="font-semibold text-slate-500">
                          ({entry.item.targetCategory})
                        </span>
                      </p>
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md ${
                          entry.solved
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {entry.solved ? 'Đoán đúng' : 'Cần ôn lại'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{entry.item.coreValue}</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      <strong className="text-[#0B224C]">Căn cứ trong sách:</strong>{' '}
                      {entry.item.citation}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={startClueGame}
                  className="px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-bold cursor-pointer"
                >
                  Thử thách lượt mới
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGame(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  Về Đảo Mini Game
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const current = clueDeck[clueIndex];
              if (!current) return null;
              const clueTierLabels = [
                'Manh mối 1 · Bối cảnh & Vai trò trong sách',
                'Manh mối 2 · Tình tiết / Dữ kiện đặc trưng',
                'Manh mối 3 · Ý nghĩa & Giá trị cốt lõi',
              ];
              const potentialPoints = Math.round(
                (clueEliminated.length > 0
                  ? 60
                  : clueHintsShown === 1
                    ? 150
                    : clueHintsShown === 2
                      ? 110
                      : 85) * activeConfig.scoreMultiplier
              );
              const focusKeyword = current.focusKeyword || current.targetAnswer;
              const rawCaption = current.visualCaption || current.overview;
              const answerNorm = normalizeBookTitleKey(current.targetAnswer);
              const captionSpoilsAnswer =
                !clueResolved &&
                answerNorm.length >= 2 &&
                normalizeBookTitleKey(rawCaption).includes(answerNorm);
              const safeClueCaption = clueResolved
                ? rawCaption
                : captionSpoilsAnswer
                  ? `Quan sát hình minh họa gắn với ${current.targetCategory.toLowerCase()} trong cuốn "${verifiedBank.bookTitle}" và đối chiếu 3 tầng manh mối bên dưới.`
                  : rawCaption;

              return (
                <div className="space-y-5 max-w-3xl mx-auto">
                  <ChallengeMotifIllustration
                    motif={
                      current.visualMotif ??
                      inferChallengeMotif(
                        verifiedBank.bookTitle,
                        focusKeyword,
                        `${current.targetCategory} ${current.clues.join(' ')}`
                      )
                    }
                    focusKeyword={focusKeyword}
                    bookTitle={verifiedBank.bookTitle}
                    sceneTheme={verifiedBank.sceneTheme}
                    caption={safeClueCaption}
                    maskKeyword={!clueResolved}
                  />

                  <div className="rounded-2xl bg-white/10 border border-[#FDE047]/45 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-white/15 border border-white/25 text-[11px] font-bold text-sky-100">
                          Truy tìm: {current.targetCategory}
                        </span>
                        <span className="text-xs font-mono font-bold text-[#FFE57F]">
                          ĐIỂM NẾU ĐOÁN ĐÚNG: {potentialPoints} ĐIỂM
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {clueHintsShown < 3 && !clueResolved && (
                          <button
                            type="button"
                            onClick={() => setClueHintsShown((h) => Math.min(3, h + 1))}
                            className="px-3 py-1.5 rounded-xl bg-[#FFE57F] hover:brightness-105 text-[#3B1702] text-xs font-extrabold cursor-pointer"
                          >
                            Mở manh mối #{clueHintsShown + 1}
                          </button>
                        )}
                        {clueShowWrongHint && !clueResolved && (
                          <button
                            type="button"
                            onClick={handleRevealClueAnswer}
                            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-sky-100 text-xs font-bold cursor-pointer"
                          >
                            Xem lời giải
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {current.clues.slice(0, clueHintsShown).map((clue, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-white/95 text-[#0B224C] px-4 py-3 text-sm font-semibold leading-relaxed"
                        >
                          <strong className="text-[#B45309] block text-xs uppercase tracking-wide mb-0.5">
                            {clueTierLabels[idx]}
                          </strong>
                          {clue}
                        </div>
                      ))}
                    </div>

                    {clueShowWrongHint && !clueResolved && (
                      <div className="rounded-xl bg-amber-400/20 border border-amber-300/60 px-4 py-3 text-xs sm:text-sm text-amber-50 leading-relaxed">
                        <strong className="text-[#FFE57F]">
                          Chưa chính xác — Gợi ý bổ sung từ sách:{' '}
                        </strong>
                        {current.wrongHint}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {current.options.map((option, idx) => {
                      const isEliminated = clueEliminated.includes(idx);
                      const isCorrect = idx === current.correctIndex;
                      const pickedFinal = cluePickedFinal === idx;
                      return (
                        <button
                          key={`${current.id}-opt-${idx}`}
                          type="button"
                          disabled={clueResolved || isEliminated}
                          onClick={() => handleAnswerClue(idx)}
                          className={`min-h-[54px] px-4 py-3 rounded-2xl border-2 text-left text-sm font-bold transition-colors ${
                            clueResolved
                              ? isCorrect
                                ? 'bg-emerald-500 border-emerald-200 text-white'
                                : pickedFinal || isEliminated
                                  ? 'bg-rose-500/90 border-rose-200 text-white'
                                  : 'bg-white/10 border-white/15 text-sky-200/60'
                              : isEliminated
                                ? 'bg-rose-500/25 border-rose-300/40 text-rose-100/75 line-through cursor-not-allowed'
                                : 'bg-white/95 border-white text-[#0B224C] hover:border-[#FACC15] hover:bg-amber-50 shadow-md cursor-pointer'
                          }`}
                        >
                          {String.fromCharCode(65 + idx)}. {option}
                        </button>
                      );
                    })}
                  </div>

                  {clueResolved && (
                    <div className="rounded-2xl bg-white/12 border border-white/25 p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-mono font-bold uppercase text-[#FFE57F]">
                            {cluePickedFinal === current.correctIndex
                              ? 'Giải mã chính xác theo tài liệu gốc!'
                              : 'Đáp án & Giải thích từ cuốn sách'}
                          </p>
                          <h4 className="font-display text-lg font-extrabold text-white">
                            {current.targetAnswer}{' '}
                            <span className="text-sky-200 font-bold text-sm">
                              ({current.targetCategory})
                            </span>
                          </h4>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-bold text-sky-100">
                          {current.bookTitle}
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs sm:text-sm text-sky-50 leading-relaxed">
                        <p>
                          <strong className="text-[#FFE57F]">Giải thích từ sách:</strong>{' '}
                          {current.overview}
                        </p>
                        <p>
                          <strong className="text-[#6EE7B7]">Giá trị &amp; Ý nghĩa:</strong>{' '}
                          {current.coreValue}
                        </p>
                        <p className="text-xs text-sky-200 pt-1">
                          <strong className="text-white">Dẫn chiếu căn cứ:</strong>{' '}
                          {current.citation}
                        </p>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={handleNextClue}
                          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FFE57F] to-[#F59E0B] text-[#3B1702] text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {clueIndex + 1 >= clueDeck.length ? 'Xem tổng kết' : 'Vòng tiếp theo →'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}

      {/* ==================== GAME 3 ARENA: KHÁM PHÁ THẾ GIỚI SÁCH 60S ==================== */}
      {canLaunchGames && verifiedBank && activeGame === 'treasure' && (
        <section className="rounded-[28px] bg-gradient-to-b from-[#083B35] to-[#062624] border-[3px] border-[#6EE7B7]/80 shadow-2xl p-5 sm:p-7 text-white space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/15">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#FFE57F]">
                Khám Phá Thế Giới Sách 60s ·{' '}
                {verifiedBank.gameThemeTitle || buildBookGameThemeTitle(verifiedBank.bookTitle)}
              </h3>
              <p className="text-xs text-emerald-100/85">
                {activeConfig.title} · Sách: <strong className="text-white">{verifiedBank.bookTitle}</strong> · Đồng bộ Hình ảnh – Từ khóa – Câu hỏi · Tự tạm dừng khi xem giải thích
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
              <span>
                Điểm: <strong className="text-[#FFE57F]">{triviaScore}</strong>
              </span>
              <span>
                Đạt:{' '}
                <strong className="text-[#6EE7B7]">
                  {triviaCorrectCount}/{triviaAnswered}
                </strong>
              </span>
              <span>
                Chuỗi: <strong className="text-[#6EE7B7]">x{Math.max(1, triviaStreak)}</strong>
              </span>
              <span
                className={`inline-flex items-center gap-1 font-extrabold ${
                  triviaTimeLeft <= 10 ? 'text-rose-300' : 'text-white'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {triviaTimeLeft}s{isTriviaPaused && !triviaDone ? ' (tạm dừng)' : ''}
              </span>
              <button
                type="button"
                onClick={startTriviaGame}
                className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-sans font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chơi lại</span>
              </button>
            </div>
          </div>

          {triviaDone ? (
            <div className="rounded-3xl bg-white text-[#0B224C] p-6 sm:p-8 space-y-5 max-w-2xl mx-auto shadow-xl">
              <div className="text-center space-y-2">
                <Trophy className="w-12 h-12 text-[#10B981] mx-auto" aria-hidden="true" />
                <p className="font-mono text-xs font-extrabold text-emerald-700 uppercase">
                  PHẦN THƯỞNG {activeConfig.title} · {verifiedBank.bookTitle}
                </p>
                <h4 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B224C]">
                  {chestTier}
                </h4>
                <p className="text-sm text-slate-600">
                  Tổng điểm <strong className="font-mono text-emerald-700">{triviaScore}</strong> ·
                  Đạt{' '}
                  <strong className="text-emerald-700">
                    {triviaCorrectCount}/{triviaAnswered}
                  </strong>{' '}
                  câu · Thời gian sử dụng{' '}
                  <strong>{activeConfig.triviaSeconds - triviaTimeLeft}s</strong>
                </p>
              </div>

              {triviaReviewed.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-200 pt-4 max-h-[340px] overflow-y-auto pr-1">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                    Ôn tập kiến thức &amp; dẫn chiếu căn cứ từ sách &ldquo;{verifiedBank.bookTitle}&rdquo;:
                  </p>
                  {triviaReviewed.map((entry, idx) => (
                    <div
                      key={`${entry.question.id}-${idx}`}
                      className={`rounded-2xl border p-3.5 text-left space-y-1 ${
                        entry.isCorrect
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-rose-50/60 border-rose-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="text-xs font-extrabold text-[#0B224C]">
                          {entry.isCorrect ? '✓ Đạt' : '✕ Cần xem lại'} · Câu #{idx + 1}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {entry.question.focusKeyword && (
                            <span className="text-[10.5px] font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md">
                              {entry.question.focusKeyword}
                            </span>
                          )}
                          <span className="text-[10.5px] font-bold text-slate-600">
                            {COGNITIVE_TIER_META[entry.question.tier].label} ·{' '}
                            {entry.question.questionKind === 'open_application'
                              ? 'Câu hỏi mở Vận dụng'
                              : entry.question.questionDimension === 'application'
                                ? 'Vận dụng'
                                : 'Đọc hiểu'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-slate-800">{entry.question.prompt}</p>
                      {entry.question.questionKind === 'mcq' ? (
                        <>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            <strong>Đáp án đúng:</strong>{' '}
                            {entry.question.options[entry.question.correctIndex]}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {entry.question.explanation}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            <strong>Quan điểm của em:</strong> {entry.openAnswerText}
                          </p>
                          {entry.openEval && (
                            <p className="text-xs text-emerald-900 leading-relaxed">
                              <strong>Nhận xét:</strong> {entry.openEval.feedback}
                            </p>
                          )}
                        </>
                      )}
                      <p className="text-[11px] text-slate-500 font-medium">
                        <strong className="text-[#0B224C]">Dẫn chiếu căn cứ:</strong>{' '}
                        {entry.question.citation}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 font-medium">
                Kết quả đã được lưu vào Hộ chiếu đọc sách của em. Hãy mở lại những phần được dẫn
                chiếu trong sách để hiểu sâu thêm từng chi tiết nhé!
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={startTriviaGame}
                  className="px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold cursor-pointer"
                >
                  Chơi lại Mức {selectedLevel}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGame(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  Về Đảo Mini Game
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const current = triviaDeck[triviaIdx];
              if (!current) return null;
              const tierMeta = COGNITIVE_TIER_META[current.tier];
              const isOpen = current.questionKind === 'open_application';
              const isMcqAnswered = !isOpen && triviaPickedIdx !== null;
              const isCurrentRight = !isOpen && triviaPickedIdx === current.correctIndex;
              const isResolved = isMcqAnswered || Boolean(openEvalResult);
              const focusKeyword = (current.focusKeyword || '').trim();
              const correctOptNorm = normalizeBookTitleKey(
                current.options[current.correctIndex] || ''
              );
              const focusNorm = normalizeBookTitleKey(focusKeyword);
              const keywordSpoilsCorrectOption =
                !isOpen &&
                !isResolved &&
                focusNorm.length >= 2 &&
                correctOptNorm.includes(focusNorm);

              return (
                <div className="max-w-3xl mx-auto space-y-5">
                  <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(100, (triviaTimeLeft / activeConfig.triviaSeconds) * 100)
                        )}%`,
                      }}
                      className={`h-full transition-all duration-1000 ease-linear ${
                        triviaTimeLeft <= 10 ? 'bg-rose-400' : 'bg-[#34D399]'
                      }`}
                    />
                  </div>

                  <ChallengeMotifIllustration
                    motif={
                      current.visualMotif ??
                      inferChallengeMotif(
                        verifiedBank.bookTitle,
                        focusKeyword,
                        `${current.prompt} ${current.citation}`
                      )
                    }
                    focusKeyword={focusKeyword || verifiedBank.bookTitle}
                    bookTitle={verifiedBank.bookTitle}
                    sceneTheme={verifiedBank.sceneTheme}
                    caption={
                      current.visualCaption ||
                      `Hình ảnh minh họa đồng bộ với câu hỏi #${triviaIdx + 1} trong "${verifiedBank.bookTitle}".`
                    }
                    maskKeyword={keywordSpoilsCorrectOption}
                  />

                  <div className="rounded-2xl bg-white/10 border border-white/20 p-5 sm:p-6 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs font-bold text-[#6EE7B7]">
                        CÂU HỎI #{triviaIdx + 1}/{triviaDeck.length} ·{' '}
                        {current.questionDimension === 'application'
                          ? 'VẬN DỤNG TỪ SÁCH'
                          : 'ĐỌC HIỂU TRỰC TIẾP'}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${tierMeta.badgeClass}`}
                        >
                          {tierMeta.label}
                        </span>
                        {isOpen && (
                          <span className="px-2.5 py-0.5 rounded-md border border-[#FFE57F]/50 bg-[#FFE57F]/15 text-[#FFE57F] text-[11px] font-bold">
                            Câu hỏi mở · Đa góc nhìn
                          </span>
                        )}
                      </div>
                    </div>
                    <h4 className="font-display text-base sm:text-lg font-extrabold text-white leading-relaxed">
                      {current.prompt}
                    </h4>
                  </div>

                  {!isOpen ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {current.options.map((opt, idx) => {
                          const picked = triviaPickedIdx === idx;
                          const isCorrect = idx === current.correctIndex;
                          return (
                            <button
                              key={`${current.id}-opt-${idx}`}
                              type="button"
                              disabled={isMcqAnswered}
                              onClick={() => handleTriviaPick(idx)}
                              className={`min-h-[58px] px-4 py-3 rounded-2xl border-2 text-left text-xs sm:text-sm font-bold leading-snug transition-colors ${
                                isMcqAnswered
                                  ? isCorrect
                                    ? 'bg-emerald-500 border-emerald-200 text-white shadow-md'
                                    : picked
                                      ? 'bg-rose-500 border-rose-200 text-white'
                                      : 'bg-white/10 border-white/15 text-emerald-100/60'
                                  : 'bg-white/95 hover:bg-white border-white hover:border-[#FFE57F] text-[#0B224C] shadow-md cursor-pointer'
                              }`}
                            >
                              {String.fromCharCode(65 + idx)}. {opt}
                            </button>
                          );
                        })}
                      </div>

                      {isMcqAnswered && (
                        <div className="rounded-2xl bg-white/12 border border-white/25 p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p
                              className={`font-display text-sm sm:text-base font-extrabold ${
                                isCurrentRight ? 'text-[#6EE7B7]' : 'text-amber-300'
                              }`}
                            >
                              {isCurrentRight
                                ? `Chính xác! +Điểm ${tierMeta.label}`
                                : `Chưa chính xác · Đáp án đúng là ${String.fromCharCode(65 + current.correctIndex)}`}
                            </p>
                            <span className="text-[11px] font-semibold text-emerald-100/90 inline-flex items-center gap-1">
                              <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{current.bookTitle}</span>
                            </span>
                          </div>

                          <div className="space-y-1.5 text-xs sm:text-sm text-emerald-50 leading-relaxed">
                            <p>
                              <strong className="text-[#FFE57F]">Giải thích từ sách:</strong>{' '}
                              {current.explanation}
                            </p>
                            <p>
                              <strong className="text-[#6EE7B7]">Dẫn chiếu căn cứ:</strong>{' '}
                              {current.citation}
                            </p>
                            <p className="text-xs text-emerald-100/90">
                              <strong className="text-white">Gợi mở đọc hiểu:</strong>{' '}
                              {current.takeaway}
                            </p>
                          </div>

                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={handleTriviaNext}
                              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#34D399] to-[#059669] text-white text-sm font-extrabold whitespace-nowrap cursor-pointer shadow-md"
                            >
                              {triviaIdx + 1 >= triviaDeck.length || triviaTimeLeft <= 0
                                ? 'Xem báo cáo Rương Kho Báu'
                                : 'Câu tiếp theo →'}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    /* OPEN-ENDED APPLICATION QUESTION (Chấp nhận nhiều quan điểm cá nhân hợp lý có căn cứ từ sách) */
                    <div className="space-y-4">
                      {!openEvalResult ? (
                        <div className="rounded-2xl bg-white/10 border border-[#FFE57F]/40 p-4 sm:p-5 space-y-3">
                          <p className="text-xs text-emerald-100 leading-relaxed">
                            <strong className="text-[#FFE57F]">Câu hỏi mở Vận dụng:</strong> Không
                            có một quan điểm cá nhân duy nhất đúng — em hãy trình bày suy nghĩ, đánh
                            giá hoặc cách giải quyết của riêng mình và gắn với chi tiết cụ thể trong
                            cuốn sách nhé! (Đồng hồ đang tạm dừng để em thoải mái suy nghĩ.)
                          </p>
                          <textarea
                            rows={4}
                            disabled={openEvalBusy}
                            value={openAnswerInput}
                            onChange={(e) => setOpenAnswerInput(e.target.value)}
                            placeholder="Viết quan điểm hoặc cách vận dụng của em dựa trên chi tiết trong sách..."
                            className="w-full px-4 py-3 rounded-xl bg-white text-[#0B224C] text-base sm:text-sm leading-relaxed border-2 border-emerald-200 focus:outline-none focus:ring-2 focus:ring-[#FFE57F]"
                          />
                          {openEvalError && (
                            <p className="text-xs font-semibold text-amber-200">{openEvalError}</p>
                          )}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={openEvalBusy}
                              onClick={() => void handleSubmitOpenApplication()}
                              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FFE57F] to-[#F59E0B] text-[#3B1702] text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-md"
                            >
                              {openEvalBusy ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                  <span>Đang đối chiếu lập luận...</span>
                                </>
                              ) : (
                                <>
                                  <Send className="w-4 h-4" aria-hidden="true" />
                                  <span>Gửi quan điểm của em</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl bg-white/12 border border-white/25 p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p
                              className={`font-display text-sm sm:text-base font-extrabold ${
                                openEvalResult.accepted ? 'text-[#6EE7B7]' : 'text-amber-300'
                              }`}
                            >
                              {openEvalResult.scoreLevel === 'excellent'
                                ? 'Lập luận sâu sắc, bám sát tác phẩm! (+Điểm Vận dụng xuất sắc)'
                                : openEvalResult.scoreLevel === 'good'
                                  ? 'Quan điểm hợp lý, có căn cứ từ sách! (+Điểm Vận dụng)'
                                  : 'Cần bổ sung thêm căn cứ cụ thể từ cuốn sách'}
                            </p>
                          </div>

                          <div className="space-y-2 text-xs sm:text-sm text-emerald-50 leading-relaxed">
                            <p>
                              <strong className="text-[#FFE57F]">Nhận xét lập luận:</strong>{' '}
                              {openEvalResult.feedback}
                            </p>
                            <p>
                              <strong className="text-[#6EE7B7]">Dẫn chiếu căn cứ trong sách:</strong>{' '}
                              {openEvalResult.groundedEvidenceNote}
                            </p>
                            {openEvalResult.otherValidPerspectives.length > 0 && (
                              <div className="rounded-xl bg-white/8 border border-white/15 px-3.5 py-2.5 space-y-1">
                                <p className="text-xs font-bold text-[#FFE57F]">
                                  Các góc nhìn / cách vận dụng hợp lý khác từ sách:
                                </p>
                                <ul className="list-disc pl-4 space-y-0.5 text-xs text-emerald-100">
                                  {openEvalResult.otherValidPerspectives.map((p, i) => (
                                    <li key={i}>{p}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>

                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={handleTriviaNext}
                              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#34D399] to-[#059669] text-white text-sm font-extrabold whitespace-nowrap cursor-pointer shadow-md"
                            >
                              {triviaIdx + 1 >= triviaDeck.length || triviaTimeLeft <= 0
                                ? 'Xem báo cáo Rương Kho Báu'
                                : 'Câu tiếp theo →'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}
    </div>
  );
}
