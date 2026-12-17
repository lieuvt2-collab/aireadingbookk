import type { BookRecord } from '../types/passport';
import { getFavoriteBookIds, setFavoriteBookIds } from './bookWorldData';
import {
  computeTrophyProgress,
  getAllCitizens,
  getBooksForCitizen,
  isBookApproved,
  normalizeCitizenId,
  replaceRemoteCitizenBooks,
} from './passportStore';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const SUPABASE_USER_PROGRESS_TABLE = 'user_progress';

export interface UserGameCompletion {
  bookTitle: string;
  gameId: 'memory' | 'clues' | 'treasure';
  score: number;
  completedAt: string;
}

export interface UserMiniGameProgress {
  totalStars: number;
  memoryBestScore: number;
  cluesBestScore: number;
  treasureBestScore: number;
  gamesPlayed: number;
  bookCompletions: UserGameCompletion[];
}

export interface UserBadgesSnapshot {
  honorTitle: string;
  unlockedStages: number[];
  stageTitles: string[];
  cupCount: number;
  cupStars: number;
  bonusBadges: string[];
}

export interface UserProgressRow {
  user_id: string;
  full_name: string;
  class_name: string;
  reading_history: BookRecord[];
  favorite_book_ids: string[];
  points: number;
  minigame_stars: number;
  game_progress: UserMiniGameProgress;
  badges: UserBadgesSnapshot;
  updated_at: string;
}

const DEFAULT_MINIGAME_PROGRESS: UserMiniGameProgress = {
  totalStars: 0,
  memoryBestScore: 0,
  cluesBestScore: 0,
  treasureBestScore: 0,
  gamesPlayed: 0,
  bookCompletions: [],
};

const STAGE_MILESTONES = [
  { stage: 1, title: 'Người đọc Khám phá', target: 5 },
  { stage: 2, title: 'Người đọc Tri thức', target: 10 },
  { stage: 3, title: 'Người đọc Lan tỏa', target: 15 },
  { stage: 4, title: 'Người đọc Chinh phục', target: 20 },
] as const;

function getMiniGameStorageKey(userId: string): string {
  return `hcds_minigame_record_v1_${normalizeCitizenId(userId)}`;
}

export function readLocalMiniGameProgress(userId: string): UserMiniGameProgress {
  try {
    const raw = window.localStorage.getItem(getMiniGameStorageKey(userId));
    if (!raw) return { ...DEFAULT_MINIGAME_PROGRESS, bookCompletions: [] };
    const parsed = JSON.parse(raw) as Partial<UserMiniGameProgress>;
    return {
      totalStars: Number(parsed.totalStars) || 0,
      memoryBestScore: Number(parsed.memoryBestScore) || 0,
      cluesBestScore: Number(parsed.cluesBestScore) || 0,
      treasureBestScore: Number(parsed.treasureBestScore) || 0,
      gamesPlayed: Number(parsed.gamesPlayed) || 0,
      bookCompletions: Array.isArray(parsed.bookCompletions) ? parsed.bookCompletions : [],
    };
  } catch {
    return { ...DEFAULT_MINIGAME_PROGRESS, bookCompletions: [] };
  }
}

export function writeLocalMiniGameProgress(
  userId: string,
  progress: UserMiniGameProgress
): void {
  try {
    window.localStorage.setItem(getMiniGameStorageKey(userId), JSON.stringify(progress));
  } catch {
    // ignore storage errors
  }
}

function getHonorTitle(totalApprovedBooks: number): string {
  if (totalApprovedBooks >= 20) return 'Người đọc Chinh phục';
  if (totalApprovedBooks >= 15) return 'Người đọc Lan tỏa';
  if (totalApprovedBooks >= 10) return 'Người đọc Tri thức';
  if (totalApprovedBooks >= 5) return 'Người đọc Khám phá';
  if (totalApprovedBooks >= 1) return 'Người Mở Trang Đầu Tiên';
  return 'Tân Công Dân Đọc Sách';
}

export function computeUserBadgesSnapshot(books: BookRecord[]): UserBadgesSnapshot {
  const approved = books.filter(isBookApproved);
  const totalApproved = approved.length;
  const trophy = computeTrophyProgress(totalApproved);

  const unlocked = STAGE_MILESTONES.filter((m) => totalApproved >= m.target);
  const keywordSolvedCount = approved.filter((b) => b.keywordSolved).length;
  const perfectScoreCount = approved.filter((b) => b.quizScorePercent >= 100).length;
  const quoteCount = approved.filter((b) => (b.favoriteQuote || '').trim().length >= 8).length;

  const bonusBadges: string[] = [];
  if (keywordSolvedCount >= 3) bonusBadges.push('Thám Tử Từ Khóa');
  if (perfectScoreCount >= 2) bonusBadges.push('Chinh Phục Tuyệt Đối');
  if (quoteCount >= 3) bonusBadges.push('Thợ Săn Trích Dẫn');
  if (trophy.cupCount >= 1) bonusBadges.push('Chủ Nhân Cúp Vàng');

  return {
    honorTitle: getHonorTitle(totalApproved),
    unlockedStages: unlocked.map((m) => m.stage),
    stageTitles: unlocked.map((m) => m.title),
    cupCount: trophy.cupCount,
    cupStars: trophy.totalStars,
    bonusBadges,
  };
}

export function computeUserPoints(
  books: BookRecord[],
  gameProgress: UserMiniGameProgress
): number {
  const approvedQuizPoints = books
    .filter(isBookApproved)
    .reduce((sum, b) => sum + (Number(b.quizScorePercent) || 0), 0);
  const gamePoints = (Number(gameProgress.totalStars) || 0) * 10;
  return Math.max(0, Math.round(approvedQuizPoints + gamePoints));
}

function normalizeRemoteGameProgress(
  raw: unknown,
  fallbackStars = 0
): UserMiniGameProgress {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_MINIGAME_PROGRESS,
      totalStars: Number(fallbackStars) || 0,
      bookCompletions: [],
    };
  }
  const obj = raw as Partial<UserMiniGameProgress>;
  return {
    totalStars: Number(obj.totalStars ?? fallbackStars) || 0,
    memoryBestScore: Number(obj.memoryBestScore) || 0,
    cluesBestScore: Number(obj.cluesBestScore) || 0,
    treasureBestScore: Number(obj.treasureBestScore) || 0,
    gamesPlayed: Number(obj.gamesPlayed) || 0,
    bookCompletions: Array.isArray(obj.bookCompletions) ? obj.bookCompletions : [],
  };
}

/**
 * Push a user's reading history, favorite books, points, minigame stats, and badges to `user_progress`.
 */
export async function syncUserProgressToSupabase(
  userId: string,
  overrides?: {
    readingHistory?: BookRecord[];
    favoriteBookIds?: string[];
    miniGameProgress?: UserMiniGameProgress;
  }
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const normalizedId = normalizeCitizenId(userId);
  if (!normalizedId) return;

  const citizen = getAllCitizens().find(
    (c) => normalizeCitizenId(c.citizenId) === normalizedId
  );
  const readingHistory = overrides?.readingHistory ?? getBooksForCitizen(normalizedId);
  const favoriteBookIds = overrides?.favoriteBookIds ?? getFavoriteBookIds(normalizedId);
  const miniGameProgress =
    overrides?.miniGameProgress ?? readLocalMiniGameProgress(normalizedId);

  const badges = computeUserBadgesSnapshot(readingHistory);
  const points = computeUserPoints(readingHistory, miniGameProgress);

  const row: UserProgressRow = {
    user_id: normalizedId,
    full_name: citizen?.fullName ?? '',
    class_name: citizen?.className ?? '',
    reading_history: readingHistory,
    favorite_book_ids: favoriteBookIds,
    points,
    minigame_stars: miniGameProgress.totalStars,
    game_progress: miniGameProgress,
    badges,
    updated_at: new Date().toISOString(),
  };

  await supabase
    .from(SUPABASE_USER_PROGRESS_TABLE)
    .upsert(row, { onConflict: 'user_id' })
    .then(() => undefined, () => undefined);
}

/**
 * Load a single user's progress from Supabase `user_progress` and hydrate local caches.
 * If the user does not yet have a row on Supabase, seeds their current progress onto `user_progress`.
 */
export async function loadUserProgressFromSupabase(userId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const normalizedId = normalizeCitizenId(userId);
  if (!normalizedId) return false;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_PROGRESS_TABLE)
      .select('*')
      .eq('user_id', normalizedId)
      .maybeSingle();

    if (error) return false;

    if (!data) {
      await syncUserProgressToSupabase(normalizedId);
      return true;
    }

    const row = data as Partial<UserProgressRow>;
    if (Array.isArray(row.reading_history)) {
      replaceRemoteCitizenBooks(normalizedId, row.reading_history as BookRecord[]);
    }
    if (Array.isArray(row.favorite_book_ids)) {
      setFavoriteBookIds(normalizedId, row.favorite_book_ids.map(String));
    }
    if (row.game_progress || typeof row.minigame_stars === 'number') {
      const normalizedGame = normalizeRemoteGameProgress(
        row.game_progress,
        typeof row.minigame_stars === 'number' ? row.minigame_stars : 0
      );
      writeLocalMiniGameProgress(normalizedId, normalizedGame);
    }

    window.dispatchEvent(
      new CustomEvent('hcds-user-progress-synced', { detail: { userId: normalizedId } })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Sync all users' reading histories from `user_progress` so Leaderboard & Admin approval views stay up-to-date.
 */
export async function syncAllUsersProgressFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_PROGRESS_TABLE)
      .select('user_id, reading_history');

    if (error || !Array.isArray(data)) return;

    for (const row of data as Array<{ user_id?: string; reading_history?: unknown }>) {
      if (!row.user_id || !Array.isArray(row.reading_history)) continue;
      replaceRemoteCitizenBooks(row.user_id, row.reading_history as BookRecord[]);
    }
  } catch {
    // Non-fatal fallback to local cache
  }
}

export async function deleteUserProgressFromSupabase(userId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const normalizedId = normalizeCitizenId(userId);
  if (!normalizedId) return;

  await supabase
    .from(SUPABASE_USER_PROGRESS_TABLE)
    .delete()
    .eq('user_id', normalizedId)
    .then(() => undefined, () => undefined);
}
