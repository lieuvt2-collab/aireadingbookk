import type { BookShelfId } from './bookWorldData';
import type { ChallengeVisualMotif, PuzzleSceneTheme } from '../types/passport';

export const INSUFFICIENT_BOOK_DATA_MESSAGE =
  'Chưa có đủ dữ liệu nội dung cuốn sách để xây dựng bộ câu hỏi chính xác. Vui lòng bổ sung tài liệu hoặc nội dung sách.';

export type CognitiveTier = 1 | 2 | 3;

export type QuestionDimension = 'comprehension' | 'application';

export type MemoryRelationType = 'character' | 'event' | 'detail' | 'theme' | 'knowledge';

export interface MemoryPairItem {
  pairId: string;
  bookTitle: string;
  author: string;
  shelfId: BookShelfId;
  relationType: MemoryRelationType;
  difficulty: CognitiveTier;
  leftLabel: string;
  leftSubLabel: string;
  rightLabel: string;
  rightSubLabel: string;
  focusKeyword?: string;
  visualMotif?: ChallengeVisualMotif;
  visualCaption?: string;
  explanation: string;
  citation: string;
}

export interface ClueChallengeItem {
  id: string;
  shelfId: BookShelfId;
  difficulty: CognitiveTier;
  bookTitle: string;
  author: string;
  targetCategory: string;
  targetAnswer: string;
  focusKeyword?: string;
  visualMotif?: ChallengeVisualMotif;
  visualCaption?: string;
  clues: [string, string, string];
  options: [string, string, string, string];
  correctIndex: number;
  wrongHint: string;
  overview: string;
  coreValue: string;
  citation: string;
}

export interface TreasureQuestionItem {
  id: string;
  shelfId: BookShelfId;
  tier: CognitiveTier;
  questionDimension: QuestionDimension;
  questionKind: 'mcq' | 'open_application';
  bookTitle: string;
  author: string;
  focusKeyword?: string;
  visualMotif?: ChallengeVisualMotif;
  visualCaption?: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  citation: string;
  takeaway: string;
  acceptedPerspectives?: string[];
  evidenceAnchors?: string[];
}

export interface BookQualityAuditSummary {
  checkedAt: string;
  sourceType: 'pdf' | 'txt' | 'text' | 'pdf+text';
  totalGenerated: number;
  totalPassed: number;
  rejectedCount: number;
  checks: {
    groundedInSource: boolean;
    answerVerified: boolean;
    explanationCited: boolean;
    noDuplicates: boolean;
    noAmbiguousOptions: boolean;
    noOutsideInfo: boolean;
  };
}

export interface VerifiedBookQuestionBank {
  bookId: string;
  bookTitle: string;
  author: string;
  shelfId: BookShelfId;
  gameThemeTitle?: string;
  themeSummary?: string;
  sceneTheme?: PuzzleSceneTheme;
  contentHash: string;
  generatedAt: string;
  memoryPairs: MemoryPairItem[];
  clueChallenges: ClueChallengeItem[];
  treasureQuestions: TreasureQuestionItem[];
  audit: BookQualityAuditSummary;
}

export type BookBankApiResponse =
  | {
      status: 'ready';
      cached: boolean;
      bank: VerifiedBookQuestionBank;
    }
  | {
      status: 'insufficient_data';
      message: string;
      reason?: string;
      bookId?: string;
      bookTitle?: string;
    };

export interface OpenApplicationEvaluationResult {
  accepted: boolean;
  scoreLevel: 'excellent' | 'good' | 'needs_evidence';
  pointsAwarded: number;
  feedback: string;
  groundedEvidenceNote: string;
  otherValidPerspectives: string[];
}

export const SHELF_SHORT_LABELS: Record<BookShelfId, string> = {
  'bac-ho': 'Tủ sách Bác Hồ',
  'to-quoc': 'Tổ Quốc Trong Tim',
  'thieu-nhi': 'Dành cho Thiếu nhi',
  'tuoi-teen': 'Dành cho Tuổi Teen',
  'kinh-dien': 'Tác phẩm Kinh Điển',
  'read-share-inspire': 'READ – SHARE – INSPIRE',
};

export const RELATION_TYPE_LABELS: Record<MemoryRelationType, string> = {
  character: 'Nhân vật ↔ Đặc điểm / Hành động',
  event: 'Sự kiện ↔ Nguyên nhân / Kết quả',
  detail: 'Chi tiết tiêu biểu ↔ Ý nghĩa trong sách',
  theme: 'Nội dung ↔ Chủ đề / Thông điệp',
  knowledge: 'Kiến thức trong sách ↔ Giải thích',
};

export const COGNITIVE_TIER_META: Record<
  CognitiveTier,
  { label: string; dimensionLabel: string; badgeClass: string; desc: string }
> = {
  1: {
    label: 'Mức 1 · Nhận biết',
    dimensionLabel: 'Đọc hiểu trực tiếp từ sách',
    badgeClass: 'bg-sky-400/20 text-sky-200 border-sky-300/40',
    desc: 'Xác định trực tiếp nhân vật, sự kiện, chi tiết và kiến thức xuất hiện trong sách',
  },
  2: {
    label: 'Mức 2 · Thông hiểu',
    dimensionLabel: 'Đọc hiểu & Phân tích từ sách',
    badgeClass: 'bg-amber-400/20 text-amber-200 border-amber-300/40',
    desc: 'Giải thích nguyên nhân – kết quả, tâm lý nhân vật và ý nghĩa chi tiết dựa trên văn bản gốc',
  },
  3: {
    label: 'Mức 3 · Vận dụng',
    dimensionLabel: 'Vận dụng & Quan điểm cá nhân có căn cứ',
    badgeClass: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/40',
    desc: 'Liên hệ thực tiễn hoặc bày tỏ quan điểm cá nhân từ tình huống cụ thể trong sách',
  },
};

export function normalizeBookTitleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function shuffleItems<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Select 4 verified pairs from THIS book's bank, prioritizing difficulty progression
 * across levels 1..5 while never mixing in another book.
 */
export function selectMemoryPairsForRound(
  pairs: MemoryPairItem[],
  level: 1 | 2 | 3 | 4 | 5
): MemoryPairItem[] {
  if (pairs.length <= 4) return shuffleItems(pairs);

  const preferredOrder: CognitiveTier[] =
    level === 1
      ? [1, 2, 3]
      : level === 2
        ? [1, 2, 3]
        : level === 3
          ? [2, 1, 3]
          : level === 4
            ? [2, 3, 1]
            : [3, 2, 1];

  const picked: MemoryPairItem[] = [];
  const usedIds = new Set<string>();
  const usedRelations = new Set<MemoryRelationType>();

  for (const tier of preferredOrder) {
    const candidates = shuffleItems(pairs.filter((p) => p.difficulty === tier && !usedIds.has(p.pairId)));
    // First pass: diversify relation types
    for (const c of candidates) {
      if (picked.length >= 4) break;
      if (!usedRelations.has(c.relationType)) {
        picked.push(c);
        usedIds.add(c.pairId);
        usedRelations.add(c.relationType);
      }
    }
    if (picked.length >= 4) break;
  }

  for (const tier of preferredOrder) {
    const candidates = shuffleItems(pairs.filter((p) => p.difficulty === tier && !usedIds.has(p.pairId)));
    for (const c of candidates) {
      if (picked.length >= 4) break;
      picked.push(c);
      usedIds.add(c.pairId);
    }
  }

  return shuffleItems(picked).slice(0, 4);
}

/**
 * Select verified clue challenges exclusively from THIS book's bank.
 */
export function selectClueDeckForRound(
  challenges: ClueChallengeItem[],
  roundCount: number,
  level: 1 | 2 | 3 | 4 | 5
): ClueChallengeItem[] {
  const target = Math.min(roundCount, challenges.length);
  const tier1 = shuffleItems(challenges.filter((c) => c.difficulty === 1));
  const tier2 = shuffleItems(challenges.filter((c) => c.difficulty === 2));
  const tier3 = shuffleItems(challenges.filter((c) => c.difficulty === 3));

  const ordered =
    level <= 2
      ? [...tier1, ...tier2, ...tier3]
      : level === 3
        ? [...tier2, ...tier1, ...tier3]
        : [...tier3, ...tier2, ...tier1];

  return ordered.slice(0, target);
}

/**
 * Select verified Treasure questions (Nhận biết -> Thông hiểu -> Vận dụng, including open-ended
 * application prompts) exclusively from THIS book's bank.
 */
export function selectTreasureDeckForRound(
  questions: TreasureQuestionItem[],
  level: 1 | 2 | 3 | 4 | 5
): TreasureQuestionItem[] {
  const tier1 = shuffleItems(questions.filter((q) => q.tier === 1));
  const tier2 = shuffleItems(questions.filter((q) => q.tier === 2));
  const tier3Mcq = shuffleItems(
    questions.filter((q) => q.tier === 3 && q.questionKind === 'mcq')
  );
  const tier3Open = shuffleItems(
    questions.filter((q) => q.tier === 3 && q.questionKind === 'open_application')
  );

  // Order smoothly by cognitive progression tailored to the active level, placing open-ended
  // application questions toward the end so the student builds factual context first.
  const combined =
    level === 1
      ? [...tier1, ...tier2, ...tier3Mcq, ...tier3Open]
      : level === 2
        ? [...tier1, ...tier2, ...tier3Mcq, ...tier3Open]
        : level === 3
          ? [...tier2, ...tier1, ...tier3Mcq, ...tier3Open]
          : [...tier2, ...tier3Mcq, ...tier1, ...tier3Open];

  return combined;
}
