import type { BookRecord } from '../types/passport';
import { getUploadedBooks } from './bookFileStorage';
import { getFavoriteBookIds, setFavoriteBookIds } from './bookWorldData';
import {
  computeTrophyProgress,
  ensureCitizenExistsFromRemoteProgress,
  getAllCitizens,
  getBooksForCitizen,
  isBookApproved,
  normalizeCitizenId,
  replaceRemoteCitizenBooks,
  saveCitizenSessionCache,
} from './passportStore';
import {
  formatSupabaseError,
  getSupabaseClient,
  isSupabaseConfigured,
  requireSupabaseClient,
} from './supabaseClient';

const SUPABASE_USER_READING_DATA_TABLE = 'user_reading_data';
const USER_PROGRESS_CACHE_PREFIX = 'arp_user_progress_v1_';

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

function saveUserProgressToLocalStorage(
  userId: string,
  payload: {
    favoriteBookIds: string[];
    miniGameProgress: UserMiniGameProgress;
    badges: UserBadgesSnapshot;
  }
): void {
  const key = normalizeCitizenId(userId);
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${USER_PROGRESS_CACHE_PREFIX}${key}`,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadUserProgressFromLocalStorage(userId: string): {
  favoriteBookIds?: string[];
  miniGameProgress?: UserMiniGameProgress;
  badges?: UserBadgesSnapshot;
} | null {
  const key = normalizeCitizenId(userId);
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${USER_PROGRESS_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as {
      favoriteBookIds?: string[];
      miniGameProgress?: UserMiniGameProgress;
      badges?: UserBadgesSnapshot;
    };
  } catch {
    return null;
  }
}

export function getCachedUserBadgesSnapshot(userId: string): UserBadgesSnapshot | null {
  const key = normalizeCitizenId(userId);
  const mem = memoryBadgesByUser.get(key);
  if (mem) return mem;
  const cached = loadUserProgressFromLocalStorage(key);
  if (cached?.badges) {
    memoryBadgesByUser.set(key, cached.badges);
    return cached.badges;
  }
  return null;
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
  let existing = memoryMiniGameByUser.get(key);
  if (!existing) {
    const cached = loadUserProgressFromLocalStorage(key);
    if (cached?.miniGameProgress) {
      existing = cached.miniGameProgress;
      memoryMiniGameByUser.set(key, existing);
    }
  }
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
  const normalizedProgress: UserMiniGameProgress = {
    totalStars: Number(progress.totalStars) || 0,
    memoryBestScore: Number(progress.memoryBestScore) || 0,
    cluesBestScore: Number(progress.cluesBestScore) || 0,
    treasureBestScore: Number(progress.treasureBestScore) || 0,
    gamesPlayed: Number(progress.gamesPlayed) || 0,
    bookCompletions: Array.isArray(progress.bookCompletions) ? [...progress.bookCompletions] : [],
  };
  memoryMiniGameByUser.set(key, normalizedProgress);
  saveUserProgressToLocalStorage(key, {
    favoriteBookIds: getFavoriteBookIds(key),
    miniGameProgress: normalizedProgress,
    badges: memoryBadgesByUser.get(key) ?? computeUserBadgesSnapshot(getBooksForCitizen(key)),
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

function parseJsonArrayIfNeeded(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mergeHistoryAndCheckins(
  readingHistory: unknown,
  checkins: unknown
): BookRecord[] {
  const byId = new Map<string, BookRecord>();
  const addRecords = (list: unknown) => {
    const arr = parseJsonArrayIfNeeded(list);
    for (const item of arr) {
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

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

function buildUserProgressRow(
  normalizedId: string,
  overrides?: {
    readingHistory?: BookRecord[];
    favoriteBookIds?: string[];
    miniGameProgress?: UserMiniGameProgress;
    fullName?: string;
    className?: string;
  }
): UserReadingDataRow {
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

  saveUserProgressToLocalStorage(normalizedId, {
    favoriteBookIds,
    miniGameProgress,
    badges,
  });

  return {
    user_id: normalizedId,
    full_name: overrides?.fullName ?? citizen?.fullName ?? '',
    class_name: overrides?.className ?? citizen?.className ?? '',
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
}

/**
 * Strict upsert to `user_reading_data` on Supabase — throws detailed Vietnamese error if Supabase rejects the write.
 */
export async function syncUserProgressToSupabaseStrict(
  userId: string,
  overrides?: {
    readingHistory?: BookRecord[];
    favoriteBookIds?: string[];
    miniGameProgress?: UserMiniGameProgress;
    fullName?: string;
    className?: string;
  }
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = requireSupabaseClient();
  const normalizedId = await resolveTargetUserId(userId);
  if (!normalizedId) {
    throw new Error('Mã ID học sinh không hợp lệ để lưu lên Supabase.');
  }

  const row = buildUserProgressRow(normalizedId, overrides);
  const { error } = await supabase
    .from(SUPABASE_USER_READING_DATA_TABLE)
    .upsert(row, { onConflict: 'user_id' })
    .select('user_id')
    .single();

  if (error) {
    throw new Error(
      formatSupabaseError(error, 'Supabase từ chối lưu tiến độ học sinh')
    );
  }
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
    fullName?: string;
    className?: string;
  }
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const normalizedId = await resolveTargetUserId(userId);
  if (!normalizedId) return;

  const row = buildUserProgressRow(normalizedId, overrides);
  await supabase
    .from(SUPABASE_USER_READING_DATA_TABLE)
    .upsert(row, { onConflict: 'user_id' })
    .then(() => undefined, () => undefined);
}

export function hydrateUserProgressFromRow(
  normalizedId: string,
  matchedRow: Partial<UserReadingDataRow>
): void {
  ensureCitizenExistsFromRemoteProgress(
    normalizedId,
    matchedRow.full_name,
    matchedRow.class_name
  );

  if (matchedRow.reading_history !== undefined || matchedRow.checkins !== undefined) {
    const merged = mergeHistoryAndCheckins(matchedRow.reading_history, matchedRow.checkins);
    replaceRemoteCitizenBooks(normalizedId, merged);
  }

  let favIds: string[] = [];
  if (Array.isArray(matchedRow.favorite_book_ids)) {
    favIds = matchedRow.favorite_book_ids.map(String);
    setFavoriteBookIds(normalizedId, favIds);
  } else if (Array.isArray(matchedRow.book_list)) {
    favIds = matchedRow.book_list
      .filter((item) => item && item.isFavorite && item.id)
      .map((item) => String(item.id));
    setFavoriteBookIds(normalizedId, favIds);
  } else {
    favIds = getFavoriteBookIds(normalizedId);
  }

  let normalizedGame = readLocalMiniGameProgress(normalizedId);
  if (matchedRow.game_progress || typeof matchedRow.minigame_stars === 'number') {
    normalizedGame = normalizeRemoteGameProgress(
      matchedRow.game_progress,
      typeof matchedRow.minigame_stars === 'number' ? matchedRow.minigame_stars : 0
    );
    writeLocalMiniGameProgress(normalizedId, normalizedGame);
  }

  const finalBooks = getBooksForCitizen(normalizedId);
  const resolvedBadges =
    matchedRow.badges && typeof matchedRow.badges === 'object'
      ? (matchedRow.badges as UserBadgesSnapshot)
      : computeUserBadgesSnapshot(finalBooks);

  memoryBadgesByUser.set(normalizedId, resolvedBadges);
  saveUserProgressToLocalStorage(normalizedId, {
    favoriteBookIds: favIds,
    miniGameProgress: normalizedGame,
    badges: resolvedBadges,
  });

  const activeCitizen = getAllCitizens().find(
    (c) => normalizeCitizenId(c.citizenId) === normalizedId
  );
  if (activeCitizen) {
    saveCitizenSessionCache(activeCitizen, finalBooks);
  }

  window.dispatchEvent(
    new CustomEvent('hcds-user-progress-synced', { detail: { userId: normalizedId } })
  );
}

/**
 * Load a single user's reading data from Supabase `user_reading_data` (case-insensitive & whitespace-safe) and hydrate memory + localStorage.
 * If the user does not yet have a row on Supabase and exists in verified citizens, seeds their current progress onto `user_reading_data`.
 */
export async function loadUserProgressFromSupabase(userId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const trimmedRaw = userId.trim();
  const normalizedId = await resolveTargetUserId(userId);
  if (!normalizedId) return false;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_READING_DATA_TABLE)
      .select('*')
      .ilike('user_id', escapeLikePattern(normalizedId))
      .limit(10);

    if (error) return false;

    let matchedRow = ((data ?? []) as Array<Partial<UserReadingDataRow>>).find(
      (r) => normalizeCitizenId(String(r.user_id ?? '')) === normalizedId
    );

    if (!matchedRow && trimmedRaw && trimmedRaw.toUpperCase() !== normalizedId) {
      const { data: rawData, error: rawErr } = await supabase
        .from(SUPABASE_USER_READING_DATA_TABLE)
        .select('*')
        .ilike('user_id', escapeLikePattern(trimmedRaw))
        .limit(10);
      if (!rawErr) {
        matchedRow = ((rawData ?? []) as Array<Partial<UserReadingDataRow>>).find(
          (r) => normalizeCitizenId(String(r.user_id ?? '')) === normalizedId
        );
      }
    }

    if (!matchedRow) {
      const hasKnownCitizen = getAllCitizens().some(
        (c) => normalizeCitizenId(c.citizenId) === normalizedId
      );
      if (hasKnownCitizen) {
        await syncUserProgressToSupabase(normalizedId);
        return true;
      }
      return false;
    }

    hydrateUserProgressFromRow(normalizedId, matchedRow);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sync all users' reading histories & check-ins from `user_reading_data` so Leaderboard & Admin approval views stay up-to-date across all devices.
 */
export async function syncAllUsersProgressFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase
      .from(SUPABASE_USER_READING_DATA_TABLE)
      .select('user_id, full_name, class_name, reading_history, checkins, points, badges');

    if (error || !Array.isArray(data)) return;

    for (const row of data as Array<{
      user_id?: string;
      full_name?: string;
      class_name?: string;
      reading_history?: unknown;
      checkins?: unknown;
    }>) {
      if (!row.user_id) continue;
      ensureCitizenExistsFromRemoteProgress(row.user_id, row.full_name, row.class_name);
      if (row.reading_history === undefined && row.checkins === undefined) continue;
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
