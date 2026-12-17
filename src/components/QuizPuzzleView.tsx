import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  CheckInDraft,
  CitizenProfile,
  GeneratedPuzzle,
  PassportStageInfo,
} from '../types/passport';
import {
  BookSceneArtwork,
  ChallengeMotifIllustration,
  buildBookGameThemeTitle,
  inferChallengeMotif,
  inferPuzzleSceneTheme,
} from '../data/bookSceneArtwork';

const SKY_CANOPY_IMG = '/src/assets/images/sky_canopy_backdrop_1796869421279.jpg';

// 4 distinct opaque book covers for the 4 puzzle pieces (zero visibility of hidden artwork underneath)
const PIECE_BOOK_COVERS = [
  {
    src: '/src/assets/images/shelf_bac_ho_1796872978615.jpg',
    fallbackGradient: 'from-[#1E3A8A] via-[#1D4ED8] to-[#0F2960]',
    ribbonBg: 'from-[#FFE57F] to-[#F59E0B] text-[#3B1702]',
    spineColor: 'bg-[#0B1E47]',
    label: 'Cuốn sách bí ẩn #1',
  },
  {
    src: '/src/assets/images/shelf_to_quoc_1796872978745.jpg',
    fallbackGradient: 'from-[#991B1B] via-[#DC2626] to-[#7F1D1D]',
    ribbonBg: 'from-[#FFE57F] to-[#F59E0B] text-[#3B1702]',
    spineColor: 'bg-[#5B1111]',
    label: 'Cuốn sách bí ẩn #2',
  },
  {
    src: '/src/assets/images/shelf_thieu_nhi_1796872979979.jpg',
    fallbackGradient: 'from-[#065F46] via-[#059669] to-[#064E3B]',
    ribbonBg: 'from-[#FFE57F] to-[#F59E0B] text-[#3B1702]',
    spineColor: 'bg-[#043629]',
    label: 'Cuốn sách bí ẩn #3',
  },
  {
    src: '/src/assets/images/shelf_kinh_dien_1796872981730.jpg',
    fallbackGradient: 'from-[#5B21B6] via-[#7C3AED] to-[#3B0764]',
    ribbonBg: 'from-[#FFE57F] to-[#F59E0B] text-[#3B1702]',
    spineColor: 'bg-[#290647]',
    label: 'Cuốn sách bí ẩn #4',
  },
];

interface QuizPuzzleViewProps {
  citizen: CitizenProfile;
  stage: PassportStageInfo;
  draft: CheckInDraft;
  puzzle: GeneratedPuzzle;
  onAutoRecordVictory: (result: {
    scorePercent: number;
    keywordSolved: boolean;
    feedbackTitle: string;
    encouragement: string;
    stampTitle: string;
  }) => void;
  onCancelToDashboard: (toastMessage?: string) => void;
}

type PieceStatus = 'unopened' | 'active' | 'correct' | 'wrong' | 'timeout';

const SECONDS_PER_PIECE = 30;

function stripVietnameseAccents(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

function clampRawKeywordInput(raw: string, maxLetters: number): string {
  if (maxLetters <= 0) return '';
  let result = '';
  let count = 0;
  for (const ch of Array.from(raw)) {
    if (/\s/.test(ch)) {
      if (count < maxLetters && result.length > 0 && !/\s$/.test(result)) {
        result += ' ';
      }
      continue;
    }
    const cleaned = stripVietnameseAccents(ch);
    if (cleaned.length === 0) {
      // Preserve NFD combining diacritics attached to the previous Vietnamese letter
      if (/[\u0300-\u036f]/.test(ch) && count > 0) {
        result += ch;
      }
      continue;
    }
    if (count + cleaned.length > maxLetters) {
      break;
    }
    result += ch;
    count += cleaned.length;
  }
  return result;
}

export function QuizPuzzleView({
  citizen,
  stage,
  draft,
  puzzle,
  onAutoRecordVictory,
  onCancelToDashboard,
}: QuizPuzzleViewProps) {
  const secretWords = useMemo(() => {
    const words = puzzle.secretKeyword.trim().split(/\s+/).filter(Boolean);
    return words.length > 0 ? words : ['TRI', 'THỨC'];
  }, [puzzle.secretKeyword]);

  const expectedNormalized = useMemo(
    () => stripVietnameseAccents(puzzle.secretKeyword),
    [puzzle.secretKeyword]
  );

  const totalLetters = expectedNormalized.length;

  // Map word -> flat character indices for direct letter-box typing
  const wordCharSlots = useMemo(() => {
    let cursor = 0;
    return secretWords.map((word) => {
      const cleanLetters = stripVietnameseAccents(word).split('');
      const displayLetters = word.replace(/[^a-zA-ZÀ-ỹ0-9]/g, '').split('');
      return cleanLetters.map((plainChar, idx) => {
        const flatIndex = cursor++;
        return {
          flatIndex,
          plainChar,
          displayChar: displayLetters[idx] ?? plainChar,
        };
      });
    });
  }, [secretWords]);

  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const resolvedSceneTheme = useMemo(
    () =>
      puzzle.sceneTheme ??
      inferPuzzleSceneTheme(draft.title, puzzle.bookThemeTag, puzzle.illustrationCaption),
    [puzzle.sceneTheme, draft.title, puzzle.bookThemeTag, puzzle.illustrationCaption]
  );

  const [pieceStatus, setPieceStatus] = useState<Record<number, PieceStatus>>(() => {
    const map: Record<number, PieceStatus> = {};
    for (const p of puzzle.pieces) map[p.id] = 'unopened';
    return map;
  });

  const [activePieceId, setActivePieceId] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(SECONDS_PER_PIECE);
  const [muted, setMuted] = useState(false);
  const [canopyFailed, setCanopyFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState<Record<number, boolean>>({});

  const [lastFeedback, setLastFeedback] = useState<{
    correct: boolean;
    message: string;
  } | null>(null);

  // Single IME-safe backing input for the letter boxes (prevents doubled chars on Vietnamese Telex/UniKey/OS IME)
  const [rawKeywordInput, setRawKeywordInput] = useState('');
  const [isKeywordFocused, setIsKeywordFocused] = useState(false);
  const keywordInputRef = useRef<HTMLInputElement | null>(null);
  const isComposingRef = useRef(false);
  const [keywordWrongAttempts, setKeywordWrongAttempts] = useState(0);
  const [keywordSolved, setKeywordSolved] = useState(false);
  const [keywordFeedback, setKeywordFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const victoryRecordedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const normalizedLetters = useMemo(
    () => stripVietnameseAccents(rawKeywordInput).slice(0, totalLetters),
    [rawKeywordInput, totalLetters]
  );

  // Reset keyword input if puzzle prop changes
  useEffect(() => {
    setRawKeywordInput('');
  }, [totalLetters, puzzle.secretKeyword]);

  const playTone = useCallback(
    (type: 'correct' | 'wrong' | 'victory') => {
      if (muted) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        const now = ctx.currentTime;
        if (type === 'correct') {
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.14);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
          osc.start(now);
          osc.stop(now + 0.26);
        } else if (type === 'wrong') {
          osc.frequency.setValueAtTime(240, now);
          osc.frequency.exponentialRampToValueAtTime(165, now + 0.18);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          osc.start(now);
          osc.stop(now + 0.25);
        } else {
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.11);
          osc.frequency.setValueAtTime(783.99, now + 0.22);
          osc.frequency.setValueAtTime(1046.5, now + 0.33);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
          osc.start(now);
          osc.stop(now + 0.56);
        }
      } catch {
        // Audio optional
      }
    },
    [muted]
  );

  // Strict 30s countdown timer for the single active piece
  useEffect(() => {
    if (activePieceId === null || keywordSolved) return;
    if (secondsLeft <= 0) {
      setPieceStatus((prev) => ({ ...prev, [activePieceId]: 'timeout' }));
      setLastFeedback({
        correct: false,
        message: 'Hết 30 giây! Mảnh ghép đã khóa màu xám. Em có thể chọn mảnh ghép khác.',
      });
      playTone('wrong');
      setActivePieceId(null);
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((s) => s - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [activePieceId, secondsLeft, keywordSolved, playTone]);

  const totalPieces = puzzle.pieces.length;
  const completedCount = Object.values(pieceStatus).filter(
    (s) => s === 'correct' || s === 'wrong' || s === 'timeout'
  ).length;
  const correctCount = Object.values(pieceStatus).filter((s) => s === 'correct').length;
  const allPiecesFinished = completedCount === totalPieces;

  // Exact rule: Defeat when all 4 questions failed AND keyword entered wrong > 2 times (3+ wrong guesses)
  const isChallengeFailed =
    !keywordSolved && allPiecesFinished && correctCount === 0 && keywordWrongAttempts > 2;

  // Exact rule: Hint ONLY unlocks when ALL 4 pieces are answered correctly AND keyword wrong >= 2 times
  const canShowKeywordHint = !keywordSolved && correctCount === totalPieces && keywordWrongAttempts >= 2;

  const activePiece =
    activePieceId !== null ? puzzle.pieces.find((p) => p.id === activePieceId) ?? null : null;

  const handleOpenPiece = (pieceId: number) => {
    if (keywordSolved || isChallengeFailed) return;
    // Strict lock: Only 1 piece at a time until answered or timed out
    if (activePieceId !== null) return;
    if (pieceStatus[pieceId] !== 'unopened') return;

    setLastFeedback(null);
    setActivePieceId(pieceId);
    setSecondsLeft(SECONDS_PER_PIECE);
    setPieceStatus((prev) => ({ ...prev, [pieceId]: 'active' }));
  };

  const handleChooseOption = (pieceId: number, optionIndex: number) => {
    const piece = puzzle.pieces.find((p) => p.id === pieceId);
    if (!piece || activePieceId !== pieceId) return;

    const isCorrect = optionIndex === piece.correctIndex;
    const correctOptionLabel = `${String.fromCharCode(65 + piece.correctIndex)}. ${piece.options[piece.correctIndex] ?? ''}`;
    const explanationSuffix = piece.explanation ? ` Giải thích: ${piece.explanation}` : '';
    setPieceStatus((prev) => ({
      ...prev,
      [pieceId]: isCorrect ? 'correct' : 'wrong',
    }));
    setLastFeedback({
      correct: isCorrect,
      message: isCorrect
        ? `Chính xác! Mảnh ghép #${pieceId} đã mở ra một góc bức ảnh bí mật.${explanationSuffix}`
        : `Chưa chính xác (Đáp án đúng: ${correctOptionLabel}). Mảnh ghép #${pieceId} đã khóa.${explanationSuffix}`,
    });
    playTone(isCorrect ? 'correct' : 'wrong');
    setActivePieceId(null);
  };

  const handleKeywordInputChange = (nextRaw: string) => {
    if (keywordSolved || isChallengeFailed) return;
    if (isComposingRef.current) {
      // Never mutate mid-IME composition so OS Vietnamese keyboards never duplicate characters
      setRawKeywordInput(nextRaw);
      setKeywordFeedback(null);
      return;
    }
    setRawKeywordInput(clampRawKeywordInput(nextRaw, totalLetters));
    setKeywordFeedback(null);
  };

  const handleKeywordCompositionEnd = (finalRaw: string) => {
    isComposingRef.current = false;
    if (keywordSolved || isChallengeFailed) return;
    setRawKeywordInput(clampRawKeywordInput(finalRaw, totalLetters));
    setKeywordFeedback(null);
  };

  const handleKeywordKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (keywordSolved || isChallengeFailed) return;
    if (e.key === 'Backspace' && !isComposingRef.current) {
      const el = e.currentTarget;
      const atEnd =
        el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
      if (atEnd && /\s+$/.test(rawKeywordInput)) {
        // Delete trailing space + last visible letter in one crisp Backspace press
        e.preventDefault();
        const trimmed = rawKeywordInput.replace(/\s+$/, '');
        const chars = Array.from(trimmed);
        chars.pop();
        setRawKeywordInput(chars.join(''));
        setKeywordFeedback(null);
      }
    }
  };

  const handleCheckKeyword = (e: FormEvent) => {
    e.preventDefault();
    if (keywordSolved || isChallengeFailed) return;

    const entered = normalizedLetters;
    if (entered.length < totalLetters) {
      setKeywordFeedback({
        type: 'error',
        text: `Em hãy điền đủ ${totalLetters} chữ cái không dấu vào các ô từ khóa nhé!`,
      });
      return;
    }

    if (entered === expectedNormalized) {
      setKeywordSolved(true);
      setActivePieceId(null);
      setKeywordFeedback({
        type: 'success',
        text: `Chính xác! Từ khóa bí mật là "${puzzle.secretKeyword}"!`,
      });
      playTone('victory');

      // Auto-record book into Hộ Chiếu Đọc Sách & Top 5 leaderboard immediately (once)
      if (!victoryRecordedRef.current) {
        victoryRecordedRef.current = true;
        const pieceBonus = Math.round((correctCount / Math.max(1, totalPieces)) * 40);
        const finalScore = Math.min(100, 60 + pieceBonus);
        onAutoRecordVictory({
          scorePercent: finalScore,
          keywordSolved: true,
          feedbackTitle: `Giải mã xuất sắc từ khóa "${puzzle.secretKeyword}"!`,
          encouragement:
            puzzle.keywordExplanation ||
            `Chúc mừng ${citizen.fullName} đã vượt qua thử thách Giải Mã Cuốn Sách "${draft.title}" và nhận con dấu xác nhận đọc sách!`,
          stampTitle: 'ĐÃ XÁC NHẬN ĐỌC',
        });
      }
    } else {
      const nextWrong = keywordWrongAttempts + 1;
      setKeywordWrongAttempts(nextWrong);
      playTone('wrong');
      if (allPiecesFinished && correctCount === 0 && nextWrong > 2) {
        setKeywordFeedback({
          type: 'error',
          text: 'Từ khóa chưa chính xác. Em đã vượt quá số lần thử cho lượt này.',
        });
      } else if (correctCount === totalPieces && nextWrong >= 2) {
        setKeywordFeedback({
          type: 'error',
          text: `Từ khóa chưa khớp (sai lần ${nextWrong}). Gợi ý từ khóa đặc biệt đã được mở bên dưới!`,
        });
      } else {
        setKeywordFeedback({
          type: 'error',
          text: `Từ khóa chưa khớp (sai lần ${nextWrong}). Em hãy thử lại hoặc mở thêm mảnh ghép để xem bức ảnh gợi ý nhé!`,
        });
      }
    }
  };

  const handleRetryChallenge = () => {
    const resetMap: Record<number, PieceStatus> = {};
    for (const p of puzzle.pieces) resetMap[p.id] = 'unopened';
    setPieceStatus(resetMap);
    setActivePieceId(null);
    setSecondsLeft(SECONDS_PER_PIECE);
    setLastFeedback(null);
    setRawKeywordInput('');
    setKeywordWrongAttempts(0);
    setKeywordSolved(false);
    setKeywordFeedback(null);
    victoryRecordedRef.current = false;
  };

  const timerPercent = Math.max(0, Math.min(100, (secondsLeft / SECONDS_PER_PIECE) * 100));
  const filledCount = normalizedLetters.length;

  return (
    <div className="min-h-screen relative overflow-x-hidden bg-gradient-to-b from-[#55BAF9] via-[#8ED4FD] to-[#D4EEFF] flex flex-col">
      {/* Sunlit overhanging canopy */}
      {!canopyFailed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[210px] z-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent_100%)]"
        >
          <img
            src={SKY_CANOPY_IMG}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setCanopyFailed(true)}
            className="w-full h-[300px] object-cover object-top opacity-90"
          />
        </div>
      )}

      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 bg-white/86 backdrop-blur-md border-b border-white/95 shadow-[0_4px_20px_rgba(14,74,132,0.1)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onCancelToDashboard()}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] inline-flex items-center gap-2 text-xs sm:text-sm font-display font-extrabold text-[#0F2F6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Quay về Hộ chiếu</span>
          </button>

          <div className="min-w-0 text-center">
            <h1 className="font-display text-sm sm:text-lg font-extrabold text-[#0B224C] truncate">
              {puzzle.gameThemeTitle || buildBookGameThemeTitle(draft.title)}
            </h1>
            <p className="hidden sm:block text-[11px] font-semibold text-slate-600 truncate">
              {draft.title} · {draft.author} · {stage.label}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F2F6B] shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-500" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{muted ? 'Tắt âm' : 'Âm thanh'}</span>
          </button>
        </div>
      </header>

      {/* Focused 2-Element Game Stage: ONLY Secret Image Frame + Keyword Letter Boxes */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Khung Ảnh Bí Mật (covered 100% by 4 opaque book-cover pieces) */}
          <section className="lg:col-span-6 rounded-[28px] bg-white/96 backdrop-blur-md border-2 border-white shadow-[0_16px_40px_rgba(12,48,98,0.2)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                  CHỦ ĐỀ: {puzzle.gameThemeTitle || buildBookGameThemeTitle(draft.title)}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0B224C]">
                  Khung Ảnh Bí Mật
                </h2>
                <p className="text-xs text-slate-600">
                  {keywordSolved
                    ? 'Toàn bộ bức ảnh bí mật đã được mở hoàn toàn!'
                    : 'Bấm vào từng cuốn sách (1–4) để mở câu hỏi đồng bộ hình ảnh và lật góc ảnh bên dưới.'}
                </p>
              </div>
              <span className="font-mono text-xs font-extrabold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 rounded-lg tabular-nums shrink-0">
                {correctCount}/{totalPieces} mở
              </span>
            </div>

            {/* Secret Artwork Container with 4 100% Opaque Book-Cover Overlay Pieces */}
            <div className="relative aspect-[4/3] w-full rounded-[22px] overflow-hidden border-[3px] border-[#0F2F6B]/15 shadow-inner bg-gradient-to-br from-[#FFF9E6] via-[#FEF3C7] to-[#DBEAFE] select-none">
              {/* UNDERNEATH LAYER: Bright Book-matched Illustrated Scene + Optional Retrieved Cover Art (strictly z-0 & pointer-events-none so it NEVER blocks clicks on the 4 book covers) */}
              <div className="absolute inset-0 z-0 pointer-events-none flex flex-col justify-between p-3.5 sm:p-4 bg-[#0B2E7A] text-white overflow-hidden">
                <BookSceneArtwork theme={resolvedSceneTheme} />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#071D4E]/90 via-[#071D4E]/45 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-2.5 rounded-[16px] border-2 border-[#FDE047]/45 pointer-events-none"
                />

                {/* Top tag strip */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-block font-mono text-[10px] tracking-[0.12em] uppercase text-[#FFE57F] font-bold bg-[#071D4E]/78 backdrop-blur-xs px-2.5 py-0.5 rounded-full border border-[#FFE57F]/45">
                    {puzzle.bookThemeTag}
                  </span>
                  {puzzle.sourceOrigin && (
                    <span className="inline-block font-mono text-[9.5px] text-sky-100 bg-[#071D4E]/78 backdrop-blur-xs px-2 py-0.5 rounded-full border border-sky-200/35">
                      {puzzle.sourceOrigin === 'wikipedia'
                        ? 'Nguồn: Wikipedia'
                        : puzzle.sourceOrigin === 'online_search'
                          ? 'Nguồn: Tìm kiếm trực tuyến'
                          : puzzle.sourceOrigin === 'library'
                            ? 'Nguồn: Thư viện trường'
                            : 'Nội dung tác phẩm'}
                    </span>
                  )}
                </div>

                {/* Middle: if real external or AI-discovered cover was fetched, frame it prominently; otherwise let the bright story scene shine unobstructed */}
                {puzzle.illustrationImageUrl && !coverImgFailed ? (
                  <div className="relative z-10 my-auto flex flex-col items-center justify-center gap-1.5">
                    <div className="relative w-32 h-44 sm:w-40 sm:h-52 rounded-2xl overflow-hidden border-[3px] border-[#FFE57F] shadow-[0_14px_34px_rgba(0,0,0,0.52)] bg-[#FFFBEB] p-1">
                      <img
                        src={puzzle.illustrationImageUrl}
                        alt={puzzle.illustrationCaption}
                        referrerPolicy="no-referrer"
                        onError={() => setCoverImgFailed(true)}
                        className="w-full h-full object-contain rounded-xl"
                      />
                    </div>
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#FEF08A] bg-[#071D4E]/80 px-2.5 py-0.5 rounded-full border border-[#FFE57F]/45">
                      Bìa sách AI tìm được
                    </span>
                  </div>
                ) : (
                  <div className="relative z-10 my-auto" />
                )}

                {/* Bottom story caption bar with iconic emoji badge */}
                <div className="relative z-10 flex items-center gap-2.5 bg-[#071D4E]/80 backdrop-blur-xs rounded-xl px-3 py-2 border border-white/20 shadow-md">
                  <span
                    className="text-xl sm:text-2xl leading-none shrink-0"
                    role="img"
                    aria-label={puzzle.illustrationCaption}
                  >
                    {puzzle.illustrationEmoji || '📖✨🌟'}
                  </span>
                  <p className="font-display text-xs sm:text-[13px] font-bold text-white leading-snug text-left line-clamp-2">
                    {puzzle.illustrationCaption}
                  </p>
                </div>
              </div>

              {/* TOP LAYER: 2x2 Grid of 4 100% Opaque Book-Cover Puzzle Pieces (strictly z-20 above underneath artwork) */}
              <div className="absolute inset-0 z-20 grid grid-cols-2 grid-rows-2">
                {puzzle.pieces.slice(0, 4).map((piece, idx) => {
                  const status = pieceStatus[piece.id] ?? 'unopened';
                  const isRevealed = keywordSolved || status === 'correct';
                  const isLockedGrey = !keywordSolved && (status === 'wrong' || status === 'timeout');
                  const isActive = status === 'active';
                  const canSelect =
                    !keywordSolved &&
                    !isChallengeFailed &&
                    status === 'unopened' &&
                    activePieceId === null;
                  const bookCover = PIECE_BOOK_COVERS[idx % PIECE_BOOK_COVERS.length];

                  return (
                    <button
                      key={piece.id}
                      type="button"
                      disabled={!canSelect}
                      onClick={() => handleOpenPiece(piece.id)}
                      aria-label={`Mảnh ghép số ${piece.id}`}
                      className={`group relative w-full h-full overflow-hidden border border-white/55 transition-all duration-500 ${
                        isRevealed
                          ? 'opacity-0 scale-95 pointer-events-none'
                          : isLockedGrey
                            ? 'opacity-100 bg-slate-600 cursor-not-allowed'
                            : isActive
                              ? 'opacity-100 ring-4 ring-inset ring-[#FDE047] cursor-default'
                              : canSelect
                                ? 'opacity-100 cursor-pointer hover:brightness-110'
                                : 'opacity-100 cursor-not-allowed'
                      }`}
                    >
                      {isLockedGrey ? (
                        /* Solid opaque grey lock when answered wrong or timed out — hides artwork 100% */
                        <div className="absolute inset-0 bg-slate-600 flex flex-col items-center justify-center p-3 text-slate-100">
                          <div className="w-11 h-11 rounded-full bg-slate-700 border-2 border-slate-400/60 flex items-center justify-center mb-1.5 shadow-inner">
                            <Lock className="w-5 h-5 text-slate-200" aria-hidden="true" />
                          </div>
                          <span className="font-mono text-xs font-extrabold tracking-wide">
                            MẢNH {piece.id} · ĐÃ KHÓA
                          </span>
                          <span className="text-[11px] text-slate-300 mt-0.5">
                            {status === 'timeout' ? 'Hết thời gian 30s' : 'Trả lời chưa đúng'}
                          </span>
                        </div>
                      ) : (
                        /* 100% Opaque Distinct Book Cover Background (4 different books) */
                        <div
                          className={`absolute inset-0 bg-gradient-to-br ${bookCover.fallbackGradient}`}
                        >
                          {!coverFailed[idx] && (
                            <img
                              src={bookCover.src}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setCoverFailed((prev) => ({ ...prev, [idx]: true }))
                              }
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                          )}

                          {/* Book spine crease + rich dark protective gradient (100% opaque to underlying image) */}
                          <div
                            aria-hidden="true"
                            className={`absolute inset-y-0 left-0 w-3.5 ${bookCover.spineColor} opacity-90 shadow-[inset_-2px_0_4px_rgba(255,255,255,0.22)]`}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-slate-950/78 via-slate-950/32 to-slate-950/28"
                          />

                          {/* Center Golden Medallion Number 1-4 */}
                          <div className="relative z-10 h-full flex flex-col items-center justify-center p-3 text-center">
                            <div
                              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-b ${bookCover.ribbonBg} border-2 border-white shadow-[0_8px_18px_rgba(0,0,0,0.4)] flex items-center justify-center font-display text-2xl sm:text-3xl font-extrabold transition-shadow duration-150 ${
                                canSelect ? 'group-hover:ring-4 group-hover:ring-[#FFE57F]/70' : ''
                              }`}
                            >
                              {piece.id}
                            </div>
                            <span className="mt-2 px-2.5 py-0.5 rounded-md bg-slate-950/75 text-[11px] font-bold text-white shadow-xs">
                              {isActive
                                ? `Đang trả lời (${secondsLeft}s)`
                                : canSelect
                                  ? 'Bấm mở câu hỏi'
                                  : 'Đang chờ lượt'}
                            </span>
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact piece feedback line */}
            {lastFeedback && !keywordSolved && !isChallengeFailed && (
              <div
                className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold flex items-start gap-2.5 ${
                  lastFeedback.correct
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-slate-100 border-slate-300 text-slate-800'
                }`}
              >
                {lastFeedback.correct ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{lastFeedback.message}</span>
              </div>
            )}
          </section>

          {/* RIGHT: Direct No-Accent Vietnamese Keyword Letter Boxes (+ Victory / Defeat States) */}
          <section className="lg:col-span-6 rounded-[28px] bg-gradient-to-b from-[#0E3166] via-[#0B2653] to-[#081C3E] text-white border-2 border-white/90 shadow-[0_16px_40px_rgba(10,32,74,0.3)] p-5 sm:p-7 space-y-5">
            {keywordSolved ? (
              /* ==================== VICTORY CELEBRATION ==================== */
              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-b from-[#FEF08A] to-[#F59E0B] text-[#451A03] border-2 border-white flex items-center justify-center shrink-0 shadow-[0_0_25px_rgba(250,204,21,0.45)]">
                    <Award className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono text-xs font-extrabold text-[#6EE7B7] inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>GIẢI MÃ THÀNH CÔNG · ĐÃ XÁC NHẬN ĐỌC</span>
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#FFE57F] leading-tight">
                      {puzzle.secretKeyword}
                    </h2>
                  </div>
                </div>

                {/* Revealed golden word tiles */}
                <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-2 py-2">
                  {wordCharSlots.map((slots, wIdx) => (
                    <div key={wIdx} className="inline-flex flex-wrap items-center gap-1 sm:gap-1.5">
                      {slots.map((slot) => (
                        <span
                          key={slot.flatIndex}
                          className="w-8 h-10 sm:w-10 sm:h-12 rounded-xl bg-gradient-to-b from-[#FFE57F] to-[#F59E0B] text-[#3B1702] border-2 border-white font-display text-sm sm:text-lg font-extrabold flex items-center justify-center shadow-[0_6px_14px_rgba(250,204,21,0.4)]"
                        >
                          {slot.displayChar}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>

                {/* Meaning of keyword with the book */}
                <div className="rounded-2xl bg-white/10 border border-white/20 p-4 space-y-2">
                  <p className="text-xs font-mono font-bold text-[#FFE57F]">
                    Ý NGHĨA TỪ KHÓA VỚI CUỐN SÁCH
                  </p>
                  <p className="text-sm sm:text-[15px] text-sky-50 leading-relaxed">
                    {puzzle.keywordExplanation}
                  </p>
                </div>

                <div className="rounded-2xl bg-amber-400/18 border border-amber-300/50 px-4 py-3 text-xs sm:text-sm text-amber-100 flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-[#FDE047] shrink-0" aria-hidden="true" />
                  <span>
                    Cuốn sách &ldquo;{draft.title}&rdquo; đã vượt qua thử thách AI và được gửi tới <strong>Admin phê duyệt</strong>. Ngay khi được duyệt, sách sẽ tự động cộng vào Reading Map và Bảng xếp hạng!
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onCancelToDashboard(
                      `Đã gửi cuốn "${draft.title}" chờ Admin phê duyệt! Khi được duyệt sẽ tự động cộng vào Hộ chiếu.`
                    )
                  }
                  className="w-full min-h-[50px] px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FFE57F] via-[#FACC15] to-[#F59E0B] hover:brightness-105 text-[#2B1700] font-display text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(250,204,21,0.35)] transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                  <span>Quay về AI Reading Passport</span>
                </button>
              </div>
            ) : isChallengeFailed ? (
              /* ==================== DEFEAT / RETRY STATE ==================== */
              <div className="space-y-5 py-2">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border-2 border-rose-300/50 text-rose-200 flex items-center justify-center shrink-0">
                    <XCircle className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono text-xs font-extrabold text-rose-300">
                      CHƯA VƯỢT QUA THỬ THÁCH
                    </p>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-snug">
                      Em chưa hoàn thành xác nhận đọc sách lần này
                    </h2>
                  </div>
                </div>

                <p className="text-sm text-sky-100/90 leading-relaxed">
                  Cả 4 mảnh ghép đều chưa mở được và em đã đoán từ khóa quá 2 lần. Đừng nản lòng nhé — em có thể thử giải mã lại ngay hoặc đọc kỹ lại những chi tiết chính trong cuốn{' '}
                  <strong className="text-[#FFE57F]">&ldquo;{draft.title}&rdquo;</strong>!
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleRetryChallenge}
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#FFE57F] via-[#FACC15] to-[#F59E0B] hover:brightness-105 text-[#2B1700] font-display text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Thử lại</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelToDashboard()}
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-white/14 hover:bg-white/22 border border-white/30 text-white font-display text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Quay lại đọc kỹ sách hơn</span>
                  </button>
                </div>
              </div>
            ) : (
              /* ==================== ACTIVE KEYWORD LETTER BOXES ==================== */
              <form onSubmit={handleCheckKeyword} className="space-y-5">
                <div className="flex items-start gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-gradient-to-b from-[#FFE57F] to-[#F59E0B] text-[#451A03] flex items-center justify-center shadow-sm shrink-0">
                    <KeyRound className="w-6 h-6" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#FFE57F] leading-tight">
                      Từ khóa gồm {totalLetters} chữ cái
                    </h2>
                    <p className="text-xs sm:text-sm text-sky-100/90 leading-relaxed">
                      Điền trực tiếp <strong>tiếng Việt không dấu</strong> vào từng ô chữ bên dưới. Em có thể giải mã bất cứ lúc nào!
                    </p>
                  </div>
                </div>

                {/* Direct Editable Per-Letter Boxes backed by ONE IME-safe input (no focus jump, no doubled letters) */}
                <div className="rounded-2xl bg-white/8 border border-white/18 p-4 sm:p-5">
                  <div
                    className="relative cursor-text"
                    onClick={() => {
                      const el = keywordInputRef.current;
                      if (el) {
                        el.focus();
                        const end = el.value.length;
                        el.setSelectionRange(end, end);
                      }
                    }}
                  >
                    {/* Single transparent backing input that receives all keyboard / IME / paste input seamlessly */}
                    <input
                      ref={keywordInputRef}
                      type="text"
                      inputMode="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      aria-label={`Nhập từ khóa gồm ${totalLetters} chữ cái`}
                      value={rawKeywordInput}
                      onFocus={(e) => {
                        setIsKeywordFocused(true);
                        const el = e.currentTarget;
                        requestAnimationFrame(() => {
                          if (document.activeElement === el) {
                            const end = el.value.length;
                            el.setSelectionRange(end, end);
                          }
                        });
                      }}
                      onClick={(e) => {
                        const el = e.currentTarget;
                        if (el.selectionStart === el.selectionEnd) {
                          const end = el.value.length;
                          el.setSelectionRange(end, end);
                        }
                      }}
                      onBlur={() => setIsKeywordFocused(false)}
                      onCompositionStart={() => {
                        isComposingRef.current = true;
                      }}
                      onCompositionEnd={(e) => handleKeywordCompositionEnd(e.currentTarget.value)}
                      onChange={(e) => handleKeywordInputChange(e.target.value)}
                      onKeyDown={handleKeywordKeyDown}
                      className="absolute inset-0 w-full h-full opacity-0 z-10 cursor-text caret-transparent text-base"
                    />

                    <div
                      aria-hidden="true"
                      className="flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-2.5 sm:gap-y-3 select-none"
                    >
                      {wordCharSlots.map((slots, wIdx) => (
                        <div key={wIdx} className="inline-flex flex-wrap items-center gap-1 sm:gap-1.5">
                          {slots.map((slot) => {
                            const charVal = normalizedLetters[slot.flatIndex] ?? '';
                            const isActiveSlot =
                              isKeywordFocused &&
                              (slot.flatIndex === filledCount ||
                                (filledCount >= totalLetters && slot.flatIndex === totalLetters - 1));
                            return (
                              <div
                                key={slot.flatIndex}
                                className={`w-8 h-10 sm:w-11 sm:h-13 rounded-xl border-2 flex items-center justify-center font-mono text-base sm:text-xl font-extrabold uppercase transition-colors ${
                                  charVal
                                    ? 'bg-white text-[#0B224C] border-[#FDE047] shadow-[0_4px_14px_rgba(253,224,71,0.3)]'
                                    : isActiveSlot
                                      ? 'bg-white/20 text-white border-[#FFE57F]'
                                      : 'bg-white/12 text-sky-200/45 border-sky-300/45'
                                } ${isActiveSlot ? 'ring-2 ring-[#FFE57F]' : ''}`}
                              >
                                {charVal ? (
                                  charVal
                                ) : isActiveSlot ? (
                                  <span className="inline-block w-0.5 h-5 bg-[#FFE57F] animate-pulse rounded-full" />
                                ) : (
                                  '·'
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between text-[11px] font-mono text-sky-200/85 tabular-nums">
                    <span>
                      Đã điền: {filledCount}/{totalLetters} chữ cái
                    </span>
                    {filledCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRawKeywordInput('');
                          setKeywordFeedback(null);
                          keywordInputRef.current?.focus();
                        }}
                        className="text-[#FFE57F] hover:underline font-semibold cursor-pointer"
                      >
                        Xóa ô chữ
                      </button>
                    )}
                  </div>
                </div>

                {/* Submit button right under letter boxes (NO separate keyword input field) */}
                <button
                  type="submit"
                  disabled={filledCount < totalLetters}
                  className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#FFE57F] via-[#FACC15] to-[#F59E0B] hover:brightness-105 disabled:opacity-45 text-[#2B1700] font-display text-base font-extrabold shadow-[0_10px_24px_rgba(250,204,21,0.28)] transition-all cursor-pointer"
                >
                  Xác nhận từ khóa
                </button>

                {keywordFeedback && (
                  <div
                    role="alert"
                    className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold flex items-start gap-2.5 border ${
                      keywordFeedback.type === 'error'
                        ? 'bg-rose-500/20 border-rose-300/40 text-rose-100'
                        : 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{keywordFeedback.text}</span>
                  </div>
                )}

                {/* Exact Hint Rule: ONLY visible when player answered ALL 4 pieces correctly AND failed keyword >= 2 times */}
                {canShowKeywordHint ? (
                  <div className="rounded-2xl bg-amber-300/18 border border-[#FDE047]/60 p-4 space-y-1.5">
                    <p className="font-mono text-xs font-extrabold text-[#FFE57F] inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>GỢI Ý ĐẶC BIỆT ĐÃ MỞ</span>
                    </p>
                    <p className="text-sm text-white leading-relaxed">{puzzle.keywordHint}</p>
                  </div>
                ) : (
                  <p className="text-xs text-sky-200/75 leading-relaxed flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-sky-300/70" aria-hidden="true" />
                    <span>
                      Gợi ý từ khóa chỉ mở sau khi em trả lời đúng đủ 4/4 mảnh ghép và nhập sai từ khóa 2 lần
                      {keywordWrongAttempts > 0 ? ` (đã thử sai ${keywordWrongAttempts} lần)` : ''}.
                    </span>
                  </p>
                )}
              </form>
            )}
          </section>
        </div>
      </main>

      {/* ==================== MODAL QUESTION POPUP (Only shown when a piece is clicked) ==================== */}
      {activePiece && !keywordSolved && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Câu hỏi mảnh ghép số ${activePiece.id}`}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl rounded-[28px] bg-white border-2 border-[#93C5FD] shadow-[0_24px_60px_rgba(11,34,76,0.45)] overflow-hidden">
            {/* Live 30s Countdown Bar */}
            <div className="h-2.5 bg-slate-100 w-full overflow-hidden">
              <div
                style={{ width: `${timerPercent}%` }}
                className={`h-full transition-all duration-1000 ease-linear ${
                  secondsLeft <= 8
                    ? 'bg-rose-500'
                    : secondsLeft <= 15
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
              />
            </div>

            <div className="p-5 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="px-3 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] font-mono text-xs font-extrabold text-[#1D4ED8]">
                  MẢNH GHÉP #{activePiece.id} · {activePiece.pieceTitle}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-mono text-base font-extrabold tabular-nums ${
                    secondsLeft <= 8 ? 'text-rose-600 animate-pulse' : 'text-[#0F2F6B]'
                  }`}
                >
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  <span>{secondsLeft}s</span>
                </span>
              </div>

              {(() => {
                const focusKeyword = (activePiece.focusKeyword || activePiece.pieceTitle || '').trim();
                const correctOptNorm = stripVietnameseAccents(
                  activePiece.options[activePiece.correctIndex] || ''
                );
                const focusNorm = stripVietnameseAccents(focusKeyword);
                const maskSpoil = focusNorm.length >= 3 && correctOptNorm.includes(focusNorm);
                return (
                  <ChallengeMotifIllustration
                    motif={
                      activePiece.visualMotif ??
                      inferChallengeMotif(
                        draft.title,
                        focusKeyword,
                        `${activePiece.pieceTitle} ${activePiece.question}`
                      )
                    }
                    focusKeyword={focusKeyword}
                    bookTitle={draft.title}
                    sceneTheme={resolvedSceneTheme}
                    caption={`Chủ đề "${puzzle.gameThemeTitle || buildBookGameThemeTitle(draft.title)}" · Hình ảnh gắn với thử thách #${activePiece.id}.`}
                    maskKeyword={maskSpoil}
                  />
                );
              })()}

              <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0B224C] leading-snug">
                {activePiece.question}
              </h3>

              <div className="space-y-2.5">
                {activePiece.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleChooseOption(activePiece.id, idx)}
                      className="group w-full min-h-[52px] px-4 py-3 rounded-2xl border-2 border-[#DCEBFA] bg-[#F8FBFF] hover:border-[#2563EB] hover:bg-[#EFF6FF] text-left text-sm sm:text-[15px] font-semibold text-[#0B224C] flex items-center gap-3.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white group-hover:bg-[#1D4ED8] group-hover:text-white border border-[#BFDBFE] font-mono text-xs font-extrabold text-[#1D4ED8] flex items-center justify-center shrink-0 transition-colors">
                        {letter}
                      </span>
                      <span className="leading-snug">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 text-center">
                Hoàn thành câu hỏi này (hoặc hết 30 giây) mới có thể chọn mảnh ghép tiếp theo.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
