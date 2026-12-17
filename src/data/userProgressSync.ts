import type { BookRecord } from '../types/passport';
import { getUploadedBooks } from './bookFileStorage';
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

const SUPABASE_USER_READING_DATA_TABLE = 'user_reading_data';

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

export interface UserBookListItem {
  id: string;
  title: string;
  author: string;
  isFavorite: boolean;
  isRead: boolean;
  approvalStatus?: string;
  completedAt?: string;
}

export interface UserReadingDataRow {
  user_id: string;
  full_name: string;
  class_name: string;
  book_list: UserBookListItem[];
  reading_history: BookRecord[];
  checkins: BookRecord[];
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

// In-memory store hydrated directly from Supabase `user_reading_data` (no localStorage)
const memoryMiniGameByUser = new Map<string, UserMiniGameProgress>();
const memoryBadgesByUser = new Map<string, UserBadgesSnapshot>();

export function getCachedUserBadgesSnapshot(userId: string): UserBadgesSnapshot | null {
  return memoryBadgesByUser.get(normalizeCitizenId(userId)) ?? null;
}

async function resolveTargetUserId(explicitUserId?: string): Promise<string> {
  const direct = normalizeCitizenId(explicitUserId ?? '');
  if (direct) return direct;
  const supabase = getSupabaseClient();
  if (!supabase) return '';
  try {
    const { data } = await supabase.auth.getUser();
    return normalizeCitizenId(data.user?.id ?? '');
  } catch {
    return '';
  }
}

export function readLocalMiniGameProgress(userId: string): UserMiniGameProgress {
  const key = normalizeCitizenId(userId);
  const existing = memoryMiniGameByUser.get(key);
  if (!existing) {
    return { ...DEFAULT_MINIGAME_PROGRESS, bookCompletions: [] };
  }
  return {
    totalStars: Number(existing.totalStars) || 0,
    memoryBestScore: Number(existing.memoryBestScore) || 0,
    cluesBestScore: Number(existing.cluesBestScore) || 0,
    treasureBestScore: Number(existing.treasureBestScore) || 0,
    gamesPlayed: Number(existing.gamesPlayed) || 0,
    bookCompletions: Array.isArray(existing.bookCompletions) ? [...existing.bookCompletions] : [],
  };
}

export function writeLocalMiniGameProgress(
  userId: string,
  progress: UserMiniGameProgress
): void {
  const key = normalizeCitizenId(userId);
  if (!key) return;
  memoryMiniGameByUser.set(key, {
    totalStars: Number(progress.totalStars) || 0,
    memoryBestScore: Number(progress.memoryBestScore) || 0,
    cluesBestScore: Number(progress.cluesBestScore) || 0,
    treasureBestScore: Number(progress.treasureBestScore) || 0,
    gamesPlayed: Number(progress.gamesPlayed) || 0,
    bookCompletions: Array.isArray(progress.bookCompletions) ? [...progress.bookCompletions] : [],
  });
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

function buildUserBookListSnapshot(
  readingHistory: BookRecord[],
  favoriteBookIds: string[]
): UserBookListItem[] {
  const favSet = new Set(favoriteBookIds.map((id) => String(id).trim()));
  const libraryCatalog = getUploadedBooks();
  const byTitleKey = new Map<string, UserBookListItem>();

  const normTitle = (title: string) =>
    title.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

  for (const record of readingHistory) {
    const key = normTitle(record.title);
    const matchedLib = libraryCatalog.find((b) => normTitle(b.title) === key);
    const isFav = matchedLib ? favSet.has(matchedLib.id) : favSet.has(record.id);
    if (!byTitleKey.has(key)) {
      byTitleKey.set(key, {
        id: matchedLib?.id ?? record.id,
        title: record.title,
        author: record.author,
        isFavorite: isFav,
        isRead: true,
        approvalStatus: record.approvalStatus ?? 'approved',
        completedAt: record.completedAt,
      });
    }
  }

  for (const libBook of libraryCatalog) {
    if (!favSet.has(libBook.id)) continue;
    const key = normTitle(libBook.title);
    const existing = byTitleKey.get(key);
    if (existing) {
      existing.isFavorite = true;
    } else {
      byTitleKey.set(key, {
        id: libBook.id,
        title: libBook.title,
        author: libBook.author,
        isFavorite: true,
        isRead: false,
      });
    }
  }

  return Array.from(byTitleKey.values());
}

function mergeHistoryAndCheckins(
  readingHistory: unknown,
  checkins: unknown
): BookRecord[] {
  const byId = new Map<string, BookRecord>();
  const addRecords = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as BookRecord;
      if (typeof rec.id !== 'string' || typeof rec.title !== 'string') continue;
      byId.set(rec.id, rec);
    }
  };
  addRecords(checkins);
  addRecords(readingHistory);
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );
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
 * Push a user's book list, reading history, check-ins, favorite books, points, minigame stats, and badges directly to `user_reading_data`.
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

  const normalizedId = await resolveTargetUserId(userId);
  if (!normalizedId) return;

  const citizen = getAllCitizens().find(
    (c) => normalizeCitizenId(c.citizenId) === normalizedId
  );
  const readingHistory = overrides?.readingHistory ?? getBooksForCitizen(normalizedId);
  const favoriteBookIds = overrides?.favoriteBookIds ?? getFavoriteBookIds(normalizedId);
  const miniGameProgress =
    overrides?.miniGameProgress ?? readLocalMiniGameProgress(normalizedId);

  const bookList = buildUserBookListSnapshot(readingHistory, favoriteBookIds);
  const badges = computeUserBadgesSnapshot(readingHistory);
  const points = computeUserPoints(readingHistory, miniGameProgress);
  memoryBadgesByUser.set(normalizedId, badges);

  const row: UserReadingDataRow = {
    user_id: normalizedId,
    full_name: citizen?.fullName ?? '',
    class_name: citizen?.className ?? '',
    book_list: bookList,
    reading_history: readingHistory,
    checkins: readingHistory,
    favorite_book_ids: favoriteBookIds,
    points,
    minigame_stars: miniGameProgress.totalStars,
    game_progress: miniGameProgress,
    badges,
    updated_at: new Date().toISOString(),
  };

  await supabase
    .from(SUPABASE_USER_READING_DATA_TABLE)
    .upsert(row, { onConflict: 'user_id' })
    .then(() => undefined, () => undefined);
}

/**
 * Load a single user's reading data from Supabase `user_reading_data` and hydrate in-memory stores.
 * If the user does not yet have a row on Supabase, seeds their current progress onto `user_reading_data`.
 */
export async function loadUserProgressFromSupabase(userId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const normalizedId = await resolveTargetUserId(userId);
  if (!normalizedId) return false;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_READING_DATA_TABLE)
      .select('*')
      .eq('user_id', normalizedId)
      .maybeSingle();

    if (error) return false;

    if (!data) {
      await syncUserProgressToSupabase(normalizedId);
      return true;
    }

    const row = data as Partial<UserReadingDataRow>;
    if (Array.isArray(row.reading_history) || Array.isArray(row.checkins)) {
      const merged = mergeHistoryAndCheckins(row.reading_history, row.checkins);
      replaceRemoteCitizenBooks(normalizedId, merged);
    }

    if (Array.isArray(row.favorite_book_ids)) {
      setFavoriteBookIds(normalizedId, row.favorite_book_ids.map(String));
    } else if (Array.isArray(row.book_list)) {
      const favIds = row.book_list
        .filter((item) => item && item.isFavorite && item.id)
        .map((item) => String(item.id));
      setFavoriteBookIds(normalizedId, favIds);
    }

    if (row.game_progress || typeof row.minigame_stars === 'number') {
      const normalizedGame = normalizeRemoteGameProgress(
        row.game_progress,
        typeof row.minigame_stars === 'number' ? row.minigame_stars : 0
      );
      writeLocalMiniGameProgress(normalizedId, normalizedGame);
    }

    if (row.badges && typeof row.badges === 'object') {
      memoryBadgesByUser.set(normalizedId, row.badges as UserBadgesSnapshot);
    } else {
      memoryBadgesByUser.set(
        normalizedId,
        computeUserBadgesSnapshot(getBooksForCitizen(normalizedId))
      );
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
 * Sync all users' reading histories & check-ins from `user_reading_data` so Leaderboard & Admin approval views stay up-to-date.
 */
export async function syncAllUsersProgressFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_READING_DATA_TABLE)
      .select('user_id, reading_history, checkins');

    if (error || !Array.isArray(data)) return;

    for (const row of data as Array<{
      user_id?: string;
      reading_history?: unknown;
      checkins?: unknown;
    }>) {
      if (!row.user_id) continue;
      if (!Array.isArray(row.reading_history) && !Array.isArray(row.checkins)) continue;
      const merged = mergeHistoryAndCheckins(row.reading_history, row.checkins);
      replaceRemoteCitizenBooks(row.user_id, merged);
    }
  } catch {
    // Non-fatal fallback
  }
}

export async function deleteUserProgressFromSupabase(userId: string): Promise<void> {
  const normalizedId = normalizeCitizenId(userId);
  if (!normalizedId) return;
  memoryMiniGameByUser.delete(normalizedId);
  memoryBadgesByUser.delete(normalizedId);

  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  await supabase
    .from(SUPABASE_USER_READING_DATA_TABLE)
    .delete()
    .eq('user_id', normalizedId)
    .then(() => undefined, () => undefined);
}
