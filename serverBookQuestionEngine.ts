import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  BookQualityAuditSummary,
  ClueChallengeItem,
  CognitiveTier,
  MemoryPairItem,
  MemoryRelationType,
  OpenApplicationEvaluationResult,
  TreasureQuestionItem,
  VerifiedBookQuestionBank,
} from './src/data/miniGameBank.ts';
import type { BookShelfId } from './src/data/bookWorldData.ts';
import type { ChallengeVisualMotif } from './src/types/passport.ts';
import {
  buildBookGameThemeTitle,
  inferChallengeMotif,
  inferPuzzleSceneTheme,
} from './src/data/bookSceneArtwork.tsx';

export const INSUFFICIENT_BOOK_DATA_MESSAGE =
  'Chưa có đủ dữ liệu nội dung cuốn sách để xây dựng bộ câu hỏi chính xác. Vui lòng bổ sung tài liệu hoặc nội dung sách.';

export interface EngineBookRecord {
  id: string;
  shelfIds: string[];
  title: string;
  author: string;
  genre?: string;
  shortDesc?: string;
  fullSummary?: string;
  sourceContent?: string;
  hasAttachedFile?: boolean;
  fileUrl?: string;
  fileName?: string;
  fileType?: string;
}

export interface BookSourceMaterial {
  hasSource: boolean;
  sourceType: 'pdf' | 'txt' | 'text' | 'pdf+text' | 'none';
  textContent: string;
  pdfBase64?: string;
  sourceLength: number;
  sourceHash: string;
  reason?: string;
}

const SAFE_MEDIA_FILENAME_REGEX = /^[a-zA-Z0-9._-]{4,120}$/;
const MIN_TEXT_SOURCE_CHARS = 400;
const MIN_TEXT_SOURCE_WORDS = 65;
const MAX_INLINE_TEXT_CHARS = 65000;
const MAX_INLINE_PDF_BYTES = 18 * 1024 * 1024;
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

const VALID_SHELVES = new Set<BookShelfId>([
  'bac-ho',
  'to-quoc',
  'thieu-nhi',
  'tuoi-teen',
  'kinh-dien',
  'read-share-inspire',
]);

const VALID_RELATION_TYPES = new Set<MemoryRelationType>([
  'character',
  'event',
  'detail',
  'theme',
  'knowledge',
]);

function normalizeShelf(raw: unknown): BookShelfId {
  const s = String(raw ?? '').trim() as BookShelfId;
  return VALID_SHELVES.has(s) ? s : 'thieu-nhi';
}

function normalizeTextForCompare(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(normalizeTextForCompare(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeTextForCompare(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter += 1;
  }
  return inter / (setA.size + setB.size - inter);
}

function shuffleWithCorrectIndex(
  options: [string, string, string, string],
  correctIndex: number
): { options: [string, string, string, string]; correctIndex: number } {
  const pairs = options.map((opt, idx) => ({ opt, isCorrect: idx === correctIndex }));
  for (let i = pairs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  const nextOptions = pairs.map((p) => p.opt) as [string, string, string, string];
  const nextIdx = pairs.findIndex((p) => p.isCorrect);
  return { options: nextOptions, correctIndex: nextIdx >= 0 ? nextIdx : 0 };
}

export function extractBookSourceMaterial(
  book: EngineBookRecord,
  libraryMediaDir: string
): BookSourceMaterial {
  const textParts: string[] = [];
  let hasTxtFile = false;
  let hasPdfFile = false;
  let pdfBase64: string | undefined;
  const hash = crypto.createHash('sha256');
  hash.update(`sync_theme_v2|${book.id}|${book.title}|${book.author}`);

  const directSource = String(book.sourceContent ?? '').trim();
  if (directSource.length > 0) {
    textParts.push(directSource);
    hash.update(directSource);
  }

  // Check attached file on disk (PDF or TXT)
  if (book.fileUrl && book.fileUrl.startsWith('/api/library/media/')) {
    const fileId = book.fileUrl.slice('/api/library/media/'.length);
    if (SAFE_MEDIA_FILENAME_REGEX.test(fileId)) {
      const resolved = path.resolve(libraryMediaDir, fileId);
      if (resolved.startsWith(libraryMediaDir + path.sep) && fs.existsSync(resolved)) {
        try {
          const stat = fs.statSync(resolved);
          const ext = path.extname(fileId).toLowerCase();
          if (ext === '.txt' && stat.size > 0 && stat.size <= 5 * 1024 * 1024) {
            const txtRaw = fs.readFileSync(resolved, 'utf-8').trim();
            if (txtRaw.length > 0) {
              hasTxtFile = true;
              if (!directSource || txtRaw !== directSource) {
                textParts.push(txtRaw);
              }
              hash.update(txtRaw);
            }
          } else if (ext === '.pdf' && stat.size >= 256 && stat.size <= MAX_INLINE_PDF_BYTES) {
            const buf = fs.readFileSync(resolved);
            hasPdfFile = true;
            pdfBase64 = buf.toString('base64');
            hash.update(buf);
          }
        } catch {
          // Unreadable file treated as absent
        }
      }
    }
  }

  const combinedText = textParts.join('\n\n').trim().slice(0, MAX_INLINE_TEXT_CHARS);
  const textSufficient =
    combinedText.length >= MIN_TEXT_SOURCE_CHARS && wordCount(combinedText) >= MIN_TEXT_SOURCE_WORDS;

  let sourceType: BookSourceMaterial['sourceType'] = 'none';
  if (hasPdfFile && combinedText.length > 0) sourceType = 'pdf+text';
  else if (hasPdfFile) sourceType = 'pdf';
  else if (hasTxtFile && textSufficient) sourceType = 'txt';
  else if (textSufficient) sourceType = 'text';

  const hasSource = hasPdfFile || textSufficient;

  if (!hasSource) {
    return {
      hasSource: false,
      sourceType: 'none',
      textContent: combinedText,
      sourceLength: combinedText.length,
      sourceHash: hash.digest('hex'),
      reason:
        'Cuốn sách hiện chưa có tài liệu đính kèm (PDF/TXT) hoặc văn bản nội dung chi tiết (tối thiểu 400 ký tự).',
    };
  }

  return {
    hasSource: true,
    sourceType,
    textContent: combinedText,
    pdfBase64,
    sourceLength: combinedText.length + (pdfBase64 ? Math.round((pdfBase64.length * 3) / 4) : 0),
    sourceHash: hash.digest('hex'),
  };
}

// ==================== PERSISTENT BANK CACHE ====================
export class BookQuestionBankStore {
  private readonly filePath: string;
  private cache = new Map<string, VerifiedBookQuestionBank>();
  private mtimeMs = 0;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  private load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        this.cache.clear();
        return;
      }
      const stat = fs.statSync(this.filePath);
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, VerifiedBookQuestionBank>;
      const next = new Map<string, VerifiedBookQuestionBank>();
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (
            v &&
            v.bookId &&
            v.contentHash &&
            Array.isArray(v.memoryPairs) &&
            Array.isArray(v.clueChallenges) &&
            Array.isArray(v.treasureQuestions)
          ) {
            next.set(k, v);
          }
        }
      }
      this.cache = next;
      this.mtimeMs = stat.mtimeMs;
    } catch {
      this.cache.clear();
    }
  }

  private ensureFresh() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const stat = fs.statSync(this.filePath);
      if (stat.mtimeMs !== this.mtimeMs) {
        this.load();
      }
    } catch {
      // ignore
    }
  }

  private save() {
    try {
      const obj: Record<string, VerifiedBookQuestionBank> = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(this.filePath, JSON.stringify(obj, null, 2), 'utf-8');
      this.mtimeMs = fs.statSync(this.filePath).mtimeMs;
    } catch {
      // non-fatal
    }
  }

  get(bookId: string, expectedHash?: string): VerifiedBookQuestionBank | null {
    this.ensureFresh();
    const hit = this.cache.get(bookId);
    if (!hit) return null;
    if (expectedHash && hit.contentHash !== expectedHash) return null;
    return hit;
  }

  set(bookId: string, bank: VerifiedBookQuestionBank) {
    this.ensureFresh();
    this.cache.set(bookId, bank);
    this.save();
  }

  delete(bookId: string) {
    this.ensureFresh();
    if (this.cache.delete(bookId)) {
      this.save();
    }
  }

  hasValidBank(bookId: string, expectedHash: string): boolean {
    return this.get(bookId, expectedHash) !== null;
  }
}

async function callGeminiStructured(
  ai: GoogleGenAI,
  params: {
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<string> {
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
        thinkingConfig: {
          thinkingLevel: model === PRIMARY_MODEL ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
        },
      };
      const resp = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: params.parts }] as never,
        config: config as never,
      });
      const text = (resp.text ?? '').trim();
      if (text) return text;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Không thể nhận phản hồi từ mô hình phân tích tài liệu.');
}

function buildSourceContentParts(
  book: EngineBookRecord,
  source: BookSourceMaterial,
  instructionText: string
): Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> {
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (source.pdfBase64) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: source.pdfBase64,
      },
    });
  }
  const textBlock = source.textContent
    ? `\n\n=== TÀI LIỆU NỘI DUNG GỐC CỦA CUỐN SÁCH "${book.title}" (Tác giả: ${book.author}) ===\n${source.textContent}\n=== HẾT TÀI LIỆU GỐC ===\n`
    : `\n\n[Tài liệu nội dung gốc của cuốn sách "${book.title}" (Tác giả: ${book.author}) được cung cấp trong tệp PDF đính kèm ở trên.]\n`;

  parts.push({ text: `${instructionText}${textBlock}` });
  return parts;
}

// ==================== STEP 3: GROUNDED GENERATION ====================
interface RawGeneratedBank {
  hasSufficientContent: boolean;
  insufficientReason?: string;
  gameThemeTitle?: string;
  themeSummary?: string;
  memoryPairs: Array<{
    relationType: string;
    difficulty: number;
    leftLabel: string;
    leftSubLabel: string;
    rightLabel: string;
    rightSubLabel: string;
    focusKeyword?: string;
    visualMotif?: string;
    visualCaption?: string;
    explanation: string;
    citation: string;
  }>;
  clueChallenges: Array<{
    difficulty: number;
    targetCategory: string;
    targetAnswer: string;
    focusKeyword?: string;
    visualMotif?: string;
    visualCaption?: string;
    clues: string[];
    options: string[];
    correctIndex: number;
    wrongHint: string;
    overview: string;
    coreValue: string;
    citation: string;
  }>;
  treasureQuestions: Array<{
    tier: number;
    questionKind: string;
    focusKeyword?: string;
    visualMotif?: string;
    visualCaption?: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    citation: string;
    takeaway: string;
    acceptedPerspectives?: string[];
    evidenceAnchors?: string[];
  }>;
}

const VALID_VISUAL_MOTIFS = new Set<ChallengeVisualMotif>([
  'tam_co_tam',
  'tam_cam',
  'tam_but',
  'tam_ca_bong',
  'tam_qua_thi',
  'tam_hai_theu',
  'character',
  'companion',
  'object',
  'event',
  'place',
  'theme',
]);

function resolveVisualMotif(
  rawMotif: unknown,
  bookTitle: string,
  focusKeyword: string,
  contextText: string
): ChallengeVisualMotif {
  const s = String(rawMotif ?? '').trim() as ChallengeVisualMotif;
  if (VALID_VISUAL_MOTIFS.has(s)) return s;
  return inferChallengeMotif(bookTitle, focusKeyword, contextText);
}

async function generateDraftBookBank(
  ai: GoogleGenAI,
  book: EngineBookRecord,
  source: BookSourceMaterial
): Promise<RawGeneratedBank> {
  const shelfId = normalizeShelf(book.shelfIds?.[0]);
  const instruction = `Bạn là giáo viên ngữ văn và chuyên gia giáo dục đọc hiểu cho ứng dụng AI READING PASSPORT (học sinh THCS–THPT).

NHIỆM VỤ: Xây dựng trò chơi theo hướng **"Giải mã nhân vật – Khám phá thế giới sách"** từ TÀI LIỆU GỐC được đính kèm bên dưới của duy nhất cuốn sách "${book.title}" (Tác giả: ${book.author}).

NGUYÊN TẮC TUYỆT ĐỐI (KHÔNG ĐƯỢC VI PHẠM):
1. CHỈ SỬ DỤNG NỘI DUNG CÓ THỰC TRONG TÀI LIỆU GỐC ĐÍNH KÈM VÀ GẮN TRỰC TIẾP VỚI CỐT TRUYỆN/NỘI DUNG CUỐN SÁCH "${book.title}". Tuyệt đối CẤM bịa đặt chi tiết ngoài tài liệu, CẤM dùng tiểu sử tác giả (năm sinh/mất, quê quán) thay cho nội dung sách, CẤM đưa hình ảnh/từ khóa/câu hỏi không liên quan.
2. CHỦ ĐỀ RIÊNG XUYÊN SUỐT & ĐỒNG BỘ 3 YẾU TỐ (HÌNH ẢNH – TỪ KHÓA – CÂU HỎI):
   • Đặt "gameThemeTitle" theo dạng "GIẢI MÃ THẾ GIỚI ${book.title.toUpperCase()}" và "themeSummary" 1 câu tóm tắt mạch nhân vật – tình tiết trung tâm của cuốn sách.
   • MỖI THỬ THÁCH trong cả 3 trò chơi BẮT BUỘC đồng bộ chặt chẽ 3 yếu tố:
     (a) "focusKeyword": Tên nhân vật chính/phụ, đồ vật, địa danh hoặc chi tiết đặc trưng trong sách gắn đúng với câu hỏi đó (ví dụ Tấm Cám: "Cô Tấm", "Cám", "Ông Bụt", "Cá bống", "Quả thị", "Hài thêu").
     (b) "visualMotif" & "visualCaption": Chọn motif khớp nhất ("character", "companion", "object", "event", "place", "theme", hoặc với Tấm Cám dùng "tam_co_tam", "tam_cam", "tam_but", "tam_ca_bong", "tam_qua_thi", "tam_hai_theu") và viết 1 câu "visualCaption" miêu tả đúng cảnh/nhân vật/chi tiết của thử thách đó (KHÔNG ghi lộ đáp án nếu là câu đố manh mối).
     (c) Nội dung câu hỏi/cặp thẻ: Khai thác trực tiếp đặc điểm, hành động, lời nói, mối quan hệ hoặc ý nghĩa tình tiết tương ứng trong tác phẩm.
   • Câu hỏi ngắn gọn, tự nhiên, 4 phương án rõ ràng có độ dài tương đương nhau, chỉ có duy nhất 1 đáp án đúng. KHÔNG hỏi kiến thức hàn lâm xa lạ (mã dị bản, nhà xuất bản, tiểu sử tác giả).
3. KIỂM TRA ĐỦ DỮ LIỆU TRƯỚC TIÊN: Nếu tài liệu đính kèm chỉ là danh mục liệt kê đầu sách, bảng tên sách, hoặc quá ngắn không nêu cụ thể nhân vật, sự kiện, chi tiết trong sách → BẮT BUỘC đặt "hasSufficientContent": false, nêu rõ lý do trong "insufficientReason" và trả về 3 mảng câu hỏi RỖNG ([]).
4. NẾU TÀI LIỆU ĐỦ NỘI DUNG THỰC TẾ, đặt "hasSufficientContent": true và xây dựng:
   - memoryPairs (6 đến 8 cặp thẻ cho Trò chơi 1 – Ghép Thẻ Nhân Vật & Tình Tiết):
     • Chỉ dùng relationType: "character" (Nhân vật ↔ Phẩm chất/Hành động), "event" (Sự kiện ↔ Nguyên nhân/Kết quả), "detail" (Chi tiết/Đồ vật ↔ Ý nghĩa), "theme" (Tình tiết ↔ Thông điệp), "knowledge" (Bối cảnh/Địa danh ↔ Vai trò).
     • Điền đủ focusKeyword, visualMotif, visualCaption, difficulty (1..3), explanation và citation căn cứ trực tiếp trong tài liệu.
   - clueChallenges (4 đến 5 thử thách cho Trò chơi 2 – Giải Mã Nhân Vật & Chi Tiết):
     • Mỗi thử thách yêu cầu học sinh giải mã MỘT nhân vật, đồ vật, địa danh hoặc chi tiết tiêu biểu XUẤT HIỆN TRONG CHÍNH CUỐN SÁCH NÀY.
     • targetAnswer & focusKeyword phải khớp với từ khóa cần giải mã; visualCaption gợi tả khung cảnh/hành động nhưng KHÔNG làm lộ trực tiếp chữ trong targetAnswer.
     • clues: Đúng 3 manh mối tăng dần: Manh mối 1 (bối cảnh/vai trò, KHÔNG chứa từ khóa đáp án), Manh mối 2 (hành động/tình tiết đặc trưng), Manh mối 3 (ý nghĩa/kết quả).
     • options: Đúng 4 phương án A, B, C, D cùng bối cảnh sách (cùng loại nhân vật/chi tiết trong truyện), chỉ có ĐÚNG 1 đáp án chính xác (correctIndex 0..3).
   - treasureQuestions (10 đến 12 câu cho Trò chơi 3 – Khám Phá Thế Giới Sách 60s):
     • Mỗi câu đều có focusKeyword, visualMotif, visualCaption đồng bộ trực tiếp với nội dung câu hỏi!
     • 3–4 câu tier=1 (Nhận biết, questionKind="mcq"): hỏi trực tiếp nhân vật, hành động, đồ vật, sự kiện quen thuộc trong sách.
     • 3–4 câu tier=2 (Thông hiểu, questionKind="mcq"): hỏi nguyên nhân–kết quả, tâm lý/tính cách nhân vật, ý nghĩa chi tiết, mối quan hệ giữa các nhân vật.
     • 2 câu tier=3 (Vận dụng trắc nghiệm, questionKind="mcq"): tình huống vận dụng gần gũi xuất phát từ bài học/tình tiết cuốn sách.
     • 2 câu tier=3 (Vận dụng câu hỏi mở, questionKind="open_application"): nêu cảm nhận/đánh giá về một nhân vật hoặc chi tiết cụ thể trong sách, KHÔNG áp đặt một quan điểm duy nhất! Với "open_application": đặt correctIndex=-1, options=["", "", "", ""], cung cấp acceptedPerspectives (2–3 góc nhìn) và evidenceAnchors (2–3 chi tiết căn cứ).
     • KHÔNG lặp lại cùng một câu hỏi giữa 3 trò chơi. Phân bổ đều correctIndex 0..3. MỌI câu hỏi bắt buộc có explanation ngắn gọn & citation từ tài liệu.

Tủ sách tham chiếu: ${shelfId}.`;

  const rawText = await callGeminiStructured(ai, {
    parts: buildSourceContentParts(book, source, instruction),
    systemInstruction:
      'Bạn là hệ thống thiết kế trò chơi "Giải mã nhân vật – Khám phá thế giới sách" bám sát tuyệt đối tài liệu gốc của cuốn sách. Luôn đồng bộ chặt chẽ Chủ đề – Hình ảnh minh họa – Từ khóa – Câu hỏi. Nếu tài liệu thiếu nội dung thực tế, trả về hasSufficientContent = false.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        hasSufficientContent: { type: Type.BOOLEAN },
        insufficientReason: { type: Type.STRING },
        gameThemeTitle: { type: Type.STRING },
        themeSummary: { type: Type.STRING },
        memoryPairs: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              relationType: { type: Type.STRING },
              difficulty: { type: Type.INTEGER },
              leftLabel: { type: Type.STRING },
              leftSubLabel: { type: Type.STRING },
              rightLabel: { type: Type.STRING },
              rightSubLabel: { type: Type.STRING },
              focusKeyword: { type: Type.STRING },
              visualMotif: { type: Type.STRING },
              visualCaption: { type: Type.STRING },
              explanation: { type: Type.STRING },
              citation: { type: Type.STRING },
            },
            required: [
              'relationType',
              'difficulty',
              'leftLabel',
              'leftSubLabel',
              'rightLabel',
              'rightSubLabel',
              'focusKeyword',
              'visualMotif',
              'visualCaption',
              'explanation',
              'citation',
            ],
          },
        },
        clueChallenges: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              difficulty: { type: Type.INTEGER },
              targetCategory: { type: Type.STRING },
              targetAnswer: { type: Type.STRING },
              focusKeyword: { type: Type.STRING },
              visualMotif: { type: Type.STRING },
              visualCaption: { type: Type.STRING },
              clues: { type: Type.ARRAY, items: { type: Type.STRING } },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              wrongHint: { type: Type.STRING },
              overview: { type: Type.STRING },
              coreValue: { type: Type.STRING },
              citation: { type: Type.STRING },
            },
            required: [
              'difficulty',
              'targetCategory',
              'targetAnswer',
              'focusKeyword',
              'visualMotif',
              'visualCaption',
              'clues',
              'options',
              'correctIndex',
              'wrongHint',
              'overview',
              'coreValue',
              'citation',
            ],
          },
        },
        treasureQuestions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              tier: { type: Type.INTEGER },
              questionKind: { type: Type.STRING },
              focusKeyword: { type: Type.STRING },
              visualMotif: { type: Type.STRING },
              visualCaption: { type: Type.STRING },
              prompt: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              citation: { type: Type.STRING },
              takeaway: { type: Type.STRING },
              acceptedPerspectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              evidenceAnchors: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'tier',
              'questionKind',
              'focusKeyword',
              'visualMotif',
              'visualCaption',
              'prompt',
              'options',
              'correctIndex',
              'explanation',
              'citation',
              'takeaway',
            ],
          },
        },
      },
      required: [
        'hasSufficientContent',
        'insufficientReason',
        'gameThemeTitle',
        'themeSummary',
        'memoryPairs',
        'clueChallenges',
        'treasureQuestions',
      ],
    },
  });

  return JSON.parse(rawText) as RawGeneratedBank;
}

// ==================== STEP 4: TWO-LAYER QUALITY CONTROL AUDIT ====================
function runDeterministicStructuralAudit(
  book: EngineBookRecord,
  raw: RawGeneratedBank
): {
  memoryPairs: MemoryPairItem[];
  clueChallenges: ClueChallengeItem[];
  treasureQuestions: TreasureQuestionItem[];
  totalGenerated: number;
  deterministicRejected: number;
} {
  const shelfId = normalizeShelf(book.shelfIds?.[0]);
  const seenPrompts: string[] = [];
  let deterministicRejected = 0;

  const isDuplicateText = (candidate: string): boolean => {
    const norm = normalizeTextForCompare(candidate);
    if (!norm) return true;
    for (const prev of seenPrompts) {
      if (prev === norm || jaccardSimilarity(prev, norm) >= 0.78) {
        return true;
      }
    }
    seenPrompts.push(norm);
    return false;
  };

  // 1. Memory pairs
  const rawMemory = Array.isArray(raw.memoryPairs) ? raw.memoryPairs : [];
  const memoryPairs: MemoryPairItem[] = [];
  const seenMemorySides = new Set<string>();

  for (let i = 0; i < rawMemory.length; i += 1) {
    const m = rawMemory[i];
    const leftLabel = String(m?.leftLabel ?? '').trim();
    const rightLabel = String(m?.rightLabel ?? '').trim();
    const explanation = String(m?.explanation ?? '').trim();
    const citation = String(m?.citation ?? '').trim();
    const rel = VALID_RELATION_TYPES.has(m?.relationType as MemoryRelationType)
      ? (m.relationType as MemoryRelationType)
      : 'detail';
    const diff = ([1, 2, 3].includes(Number(m?.difficulty)) ? Number(m.difficulty) : 2) as CognitiveTier;

    const leftKey = normalizeTextForCompare(leftLabel);
    const rightKey = normalizeTextForCompare(rightLabel);
    if (
      !leftLabel ||
      !rightLabel ||
      leftKey === rightKey ||
      explanation.length < 15 ||
      citation.length < 5 ||
      seenMemorySides.has(leftKey) ||
      seenMemorySides.has(rightKey)
    ) {
      deterministicRejected += 1;
      continue;
    }

    seenMemorySides.add(leftKey);
    seenMemorySides.add(rightKey);
    const focusKeyword = String(m?.focusKeyword ?? '').trim() || leftLabel;
    const visualCaption = String(m?.visualCaption ?? '').trim() || explanation;
    memoryPairs.push({
      pairId: `bm-${book.id.slice(-8)}-${memoryPairs.length + 1}`,
      bookTitle: book.title,
      author: book.author,
      shelfId,
      relationType: rel,
      difficulty: diff,
      leftLabel,
      leftSubLabel: String(m?.leftSubLabel ?? 'Dữ kiện sách').trim() || 'Dữ kiện sách',
      rightLabel,
      rightSubLabel: String(m?.rightSubLabel ?? 'Kết nối tương ứng').trim() || 'Kết nối tương ứng',
      focusKeyword,
      visualMotif: resolveVisualMotif(m?.visualMotif, book.title, focusKeyword, `${leftLabel} ${rightLabel}`),
      visualCaption,
      explanation,
      citation,
    });
  }

  // 2. Clue challenges
  const rawClues = Array.isArray(raw.clueChallenges) ? raw.clueChallenges : [];
  const clueChallenges: ClueChallengeItem[] = [];

  for (let i = 0; i < rawClues.length; i += 1) {
    const c = rawClues[i];
    const clues = Array.isArray(c?.clues)
      ? c.clues.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const rawOpts = Array.isArray(c?.options)
      ? c.options.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const uniqueOptNorms = new Set(rawOpts.map(normalizeTextForCompare));
    const idx = Number(c?.correctIndex);
    const overview = String(c?.overview ?? '').trim();
    const coreValue = String(c?.coreValue ?? '').trim();
    const wrongHint = String(c?.wrongHint ?? '').trim();
    const citation = String(c?.citation ?? '').trim();

    if (
      clues.length < 3 ||
      rawOpts.length !== 4 ||
      uniqueOptNorms.size !== 4 ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx > 3 ||
      overview.length < 15 ||
      citation.length < 5
    ) {
      deterministicRejected += 1;
      continue;
    }

    const answerLabel = rawOpts[idx];
    // Prevent Clue 1 from literally leaking the exact answer string
    if (
      normalizeTextForCompare(answerLabel).length >= 5 &&
      normalizeTextForCompare(clues[0]).includes(normalizeTextForCompare(answerLabel))
    ) {
      deterministicRejected += 1;
      continue;
    }

    if (isDuplicateText(`${answerLabel} ${clues[0]} ${clues[1]}`)) {
      deterministicRejected += 1;
      continue;
    }

    const shuffled = shuffleWithCorrectIndex(
      rawOpts as [string, string, string, string],
      idx
    );
    const diff = ([1, 2, 3].includes(Number(c?.difficulty)) ? Number(c.difficulty) : 2) as CognitiveTier;

    const focusKeyword = String(c?.focusKeyword ?? '').trim() || answerLabel;
    const visualCaption = String(c?.visualCaption ?? '').trim() || clues[0];
    clueChallenges.push({
      id: `bc-${book.id.slice(-8)}-${clueChallenges.length + 1}`,
      shelfId,
      difficulty: diff,
      bookTitle: book.title,
      author: book.author,
      targetCategory: String(c?.targetCategory ?? 'Nhân vật & Chi tiết trong sách').trim() || 'Nhân vật & Chi tiết trong sách',
      targetAnswer: answerLabel,
      focusKeyword,
      visualMotif: resolveVisualMotif(c?.visualMotif, book.title, focusKeyword, `${answerLabel} ${clues[0]}`),
      visualCaption,
      clues: [clues[0], clues[1], clues[2]],
      options: shuffled.options,
      correctIndex: shuffled.correctIndex,
      wrongHint: wrongHint || 'Hãy đối chiếu lại manh mối vừa mở với nhân vật và sự kiện trong sách nhé.',
      overview,
      coreValue: coreValue || overview,
      citation,
    });
  }

  // 3. Treasure questions
  const rawTreasure = Array.isArray(raw.treasureQuestions) ? raw.treasureQuestions : [];
  const treasureQuestions: TreasureQuestionItem[] = [];

  for (let i = 0; i < rawTreasure.length; i += 1) {
    const q = rawTreasure[i];
    const prompt = String(q?.prompt ?? '').trim();
    const explanation = String(q?.explanation ?? '').trim();
    const citation = String(q?.citation ?? '').trim();
    const takeaway = String(q?.takeaway ?? '').trim();
    const tier = ([1, 2, 3].includes(Number(q?.tier)) ? Number(q.tier) : 1) as CognitiveTier;
    const isOpen = q?.questionKind === 'open_application' && tier === 3;

    if (prompt.length < 12 || explanation.length < 15 || citation.length < 5) {
      deterministicRejected += 1;
      continue;
    }

    if (isDuplicateText(prompt)) {
      deterministicRejected += 1;
      continue;
    }

    if (isOpen) {
      const perspectives = Array.isArray(q?.acceptedPerspectives)
        ? q.acceptedPerspectives.map((s) => String(s ?? '').trim()).filter((s) => s.length >= 8)
        : [];
      const anchors = Array.isArray(q?.evidenceAnchors)
        ? q.evidenceAnchors.map((s) => String(s ?? '').trim()).filter((s) => s.length >= 4)
        : [];

      const focusKeyword = String(q?.focusKeyword ?? '').trim() || book.title;
      const visualCaption = String(q?.visualCaption ?? '').trim() || takeaway || explanation;
      treasureQuestions.push({
        id: `bt-${book.id.slice(-8)}-${treasureQuestions.length + 1}`,
        shelfId,
        tier: 3,
        questionDimension: 'application',
        questionKind: 'open_application',
        bookTitle: book.title,
        author: book.author,
        focusKeyword,
        visualMotif: resolveVisualMotif(q?.visualMotif, book.title, focusKeyword, prompt),
        visualCaption,
        prompt,
        options: ['', '', '', ''],
        correctIndex: -1,
        explanation,
        citation,
        takeaway: takeaway || explanation,
        acceptedPerspectives:
          perspectives.length >= 2
            ? perspectives.slice(0, 4)
            : [
                'Nêu quan điểm đồng tình hoặc phân tích giá trị tích cực dựa trên chi tiết trong sách.',
                'Nêu góc nhìn phản biện, đề xuất giải pháp thực tế khác nhưng vẫn bám sát bối cảnh và căn cứ trong sách.',
              ],
        evidenceAnchors: anchors.slice(0, 4),
      });
      continue;
    }

    const rawOpts = Array.isArray(q?.options)
      ? q.options.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const uniqueOptNorms = new Set(rawOpts.map(normalizeTextForCompare));
    const idx = Number(q?.correctIndex);

    if (
      rawOpts.length !== 4 ||
      uniqueOptNorms.size !== 4 ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx > 3
    ) {
      deterministicRejected += 1;
      continue;
    }

    const shuffled = shuffleWithCorrectIndex(
      rawOpts as [string, string, string, string],
      idx
    );
    const focusKeyword = String(q?.focusKeyword ?? '').trim() || shuffled.options[shuffled.correctIndex];
    const visualCaption = String(q?.visualCaption ?? '').trim() || takeaway || explanation;

    treasureQuestions.push({
      id: `bt-${book.id.slice(-8)}-${treasureQuestions.length + 1}`,
      shelfId,
      tier,
      questionDimension: tier === 3 ? 'application' : 'comprehension',
      questionKind: 'mcq',
      bookTitle: book.title,
      author: book.author,
      focusKeyword,
      visualMotif: resolveVisualMotif(q?.visualMotif, book.title, focusKeyword, prompt),
      visualCaption,
      prompt,
      options: shuffled.options,
      correctIndex: shuffled.correctIndex,
      explanation,
      citation,
      takeaway: takeaway || explanation,
    });
  }

  const totalGenerated = rawMemory.length + rawClues.length + rawTreasure.length;
  return {
    memoryPairs,
    clueChallenges,
    treasureQuestions,
    totalGenerated,
    deterministicRejected,
  };
}

interface AiAuditVerdict {
  passedMemoryIds: string[];
  passedClueIds: string[];
  passedTreasureIds: string[];
  auditSummaryNote: string;
}

async function runAiCrossVerificationAudit(
  ai: GoogleGenAI,
  book: EngineBookRecord,
  source: BookSourceMaterial,
  candidate: {
    memoryPairs: MemoryPairItem[];
    clueChallenges: ClueChallengeItem[];
    treasureQuestions: TreasureQuestionItem[];
  }
): Promise<AiAuditVerdict> {
  const compactItems = {
    memoryPairs: candidate.memoryPairs.map((m) => ({
      id: m.pairId,
      left: m.leftLabel,
      right: m.rightLabel,
      explanation: m.explanation,
      citation: m.citation,
    })),
    clueChallenges: candidate.clueChallenges.map((c) => ({
      id: c.id,
      clues: c.clues,
      options: c.options,
      correctOption: c.options[c.correctIndex],
      overview: c.overview,
      citation: c.citation,
    })),
    treasureQuestions: candidate.treasureQuestions.map((q) => ({
      id: q.id,
      tier: q.tier,
      kind: q.questionKind,
      prompt: q.prompt,
      options: q.questionKind === 'mcq' ? q.options : undefined,
      correctOption: q.questionKind === 'mcq' ? q.options[q.correctIndex] : 'Câu hỏi mở vận dụng',
      explanation: q.explanation,
      citation: q.citation,
    })),
  };

  const auditInstruction = `Bạn là HỘI ĐỒNG KIỂM ĐỊNH CHẤT LƯỢNG CÂU HỎI ĐỘC LẬP cho cuốn sách "${book.title}".
Hãy đối chiếu TỪNG MỤC trong danh sách câu hỏi dự thảo bên dưới với TÀI LIỆU GỐC ĐÍNH KÈM theo đúng 6 tiêu chí bắt buộc:
1. Câu hỏi/cặp thẻ có thực sự xuất hiện hoặc được suy luận hợp lý từ tài liệu gốc không?
2. Đáp án có chính xác 100% theo tài liệu gốc không?
3. Phần giải thích và dẫn chiếu (citation) có căn cứ từ tài liệu gốc không?
4. Có câu hỏi nào trùng lặp nội dung giữa các mục không? (Nếu trùng, chỉ giữ lại 1 mục tốt nhất)
5. Có phương án nào gây tranh cãi hoặc có 2 phương án cùng đúng không? (Nếu có, LOẠI BỎ)
6. Có sử dụng thông tin ngoài sách (không xuất hiện trong tài liệu gốc) để hỏi hoặc giải thích không? (Nếu có, LOẠI BỎ)

Với câu hỏi mở vận dụng (kind="open_application"): chấp nhận nếu tình huống xuất phát từ chi tiết có thật trong tài liệu gốc và không áp đặt một quan điểm duy nhất.

Chỉ đưa ID của những mục ĐẠT ĐẦY ĐỦ 6 TIÊU CHÍ vào các mảng passedMemoryIds, passedClueIds, passedTreasureIds.

=== DANH SÁCH CÂU HỎI DỰ THẢO CẦN KIỂM ĐỊNH ===
${JSON.stringify(compactItems, null, 2)}
=== HẾT DANH SÁCH DỰ THẢO ===`;

  const rawAudit = await callGeminiStructured(ai, {
    parts: buildSourceContentParts(book, source, auditInstruction),
    systemInstruction:
      'Bạn là kiểm định viên học liệu nghiêm ngặt. Loại bỏ ngay mọi câu hỏi suy diễn, thiếu căn cứ, ngoài tài liệu gốc, trùng lặp hoặc có phương án gây tranh cãi. Trả về đúng JSON schema.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        passedMemoryIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        passedClueIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        passedTreasureIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        auditSummaryNote: { type: Type.STRING },
      },
      required: ['passedMemoryIds', 'passedClueIds', 'passedTreasureIds', 'auditSummaryNote'],
    },
  });

  return JSON.parse(rawAudit) as AiAuditVerdict;
}

export async function getOrBuildVerifiedBookQuestionBank(params: {
  ai: GoogleGenAI;
  book: EngineBookRecord;
  libraryMediaDir: string;
  bankStore: BookQuestionBankStore;
  forceRebuild?: boolean;
}): Promise<
  | { status: 'ready'; cached: boolean; bank: VerifiedBookQuestionBank }
  | { status: 'insufficient_data'; message: string; reason?: string; bookId: string; bookTitle: string }
> {
  const { ai, book, libraryMediaDir, bankStore, forceRebuild = false } = params;

  // Step 2: Retrieve and verify actual book source material
  const source = extractBookSourceMaterial(book, libraryMediaDir);
  if (!source.hasSource || source.sourceType === 'none') {
    return {
      status: 'insufficient_data',
      message: INSUFFICIENT_BOOK_DATA_MESSAGE,
      reason: source.reason,
      bookId: book.id,
      bookTitle: book.title,
    };
  }

  // Instant cache hit when book source content has not changed
  if (!forceRebuild) {
    const cached = bankStore.get(book.id, source.sourceHash);
    if (cached) {
      return { status: 'ready', cached: true, bank: cached };
    }
  }

  // Step 3: Analyze source material and generate draft bank strictly grounded in THIS book
  const rawDraft = await generateDraftBookBank(ai, book, source);
  if (!rawDraft.hasSufficientContent) {
    bankStore.delete(book.id);
    return {
      status: 'insufficient_data',
      message: INSUFFICIENT_BOOK_DATA_MESSAGE,
      reason:
        String(rawDraft.insufficientReason ?? '').trim() ||
        'Tài liệu hiện có chưa chứa đủ nội dung chi tiết (nhân vật, sự kiện, dữ kiện cụ thể) để tạo bộ câu hỏi chính xác.',
      bookId: book.id,
      bookTitle: book.title,
    };
  }

  // Step 4A: Deterministic structural & deduplication audit
  const structural = runDeterministicStructuralAudit(book, rawDraft);
  if (
    structural.memoryPairs.length < 4 ||
    structural.clueChallenges.length < 2 ||
    structural.treasureQuestions.length < 4
  ) {
    bankStore.delete(book.id);
    return {
      status: 'insufficient_data',
      message: INSUFFICIENT_BOOK_DATA_MESSAGE,
      reason: 'Nội dung sách hiện có chưa tạo đủ số lượng câu hỏi có dẫn chiếu căn cứ rõ ràng cho 3 trò chơi.',
      bookId: book.id,
      bookTitle: book.title,
    };
  }

  // Step 4B: Independent AI cross-verification audit against original source document
  const verdict = await runAiCrossVerificationAudit(ai, book, source, structural);
  const passedMemSet = new Set(Array.isArray(verdict.passedMemoryIds) ? verdict.passedMemoryIds : []);
  const passedClueSet = new Set(Array.isArray(verdict.passedClueIds) ? verdict.passedClueIds : []);
  const passedTreasureSet = new Set(
    Array.isArray(verdict.passedTreasureIds) ? verdict.passedTreasureIds : []
  );

  const verifiedMemory = structural.memoryPairs.filter((m) => passedMemSet.has(m.pairId));
  const verifiedClues = structural.clueChallenges.filter((c) => passedClueSet.has(c.id));
  const verifiedTreasure = structural.treasureQuestions.filter((q) => passedTreasureSet.has(q.id));

  // Final quality gate: ONLY open the games if enough verified questions survive BOTH audit passes
  if (
    verifiedMemory.length < 4 ||
    verifiedClues.length < 2 ||
    verifiedTreasure.length < 4
  ) {
    bankStore.delete(book.id);
    return {
      status: 'insufficient_data',
      message: INSUFFICIENT_BOOK_DATA_MESSAGE,
      reason:
        'Sau khi đối chiếu kiểm định với tài liệu gốc, số lượng câu hỏi đạt đủ căn cứ chưa đáp ứng yêu cầu tối thiểu để mở trò chơi.',
      bookId: book.id,
      bookTitle: book.title,
    };
  }

  const totalPassed = verifiedMemory.length + verifiedClues.length + verifiedTreasure.length;
  const rejectedCount = Math.max(0, structural.totalGenerated - totalPassed);

  const audit: BookQualityAuditSummary = {
    checkedAt: new Date().toISOString(),
    sourceType: source.sourceType,
    totalGenerated: structural.totalGenerated,
    totalPassed,
    rejectedCount,
    checks: {
      groundedInSource: true,
      answerVerified: true,
      explanationCited: true,
      noDuplicates: true,
      noAmbiguousOptions: true,
      noOutsideInfo: true,
    },
  };

  const bank: VerifiedBookQuestionBank = {
    bookId: book.id,
    bookTitle: book.title,
    author: book.author,
    shelfId: normalizeShelf(book.shelfIds?.[0]),
    gameThemeTitle: String(rawDraft.gameThemeTitle ?? '').trim() || buildBookGameThemeTitle(book.title),
    themeSummary:
      String(rawDraft.themeSummary ?? '').trim() ||
      `Khám phá hệ thống nhân vật, chi tiết tiêu biểu và thông điệp xuyên suốt của tác phẩm "${book.title}".`,
    sceneTheme: inferPuzzleSceneTheme(book.title, rawDraft.themeSummary ?? '', book.author),
    contentHash: source.sourceHash,
    generatedAt: new Date().toISOString(),
    memoryPairs: verifiedMemory,
    clueChallenges: verifiedClues,
    treasureQuestions: verifiedTreasure,
    audit,
  };

  bankStore.set(book.id, bank);
  return { status: 'ready', cached: false, bank };
}

// ==================== OPEN-ENDED APPLICATION EVALUATOR ====================
export async function evaluateOpenApplicationAnswer(params: {
  ai: GoogleGenAI;
  book: EngineBookRecord;
  libraryMediaDir: string;
  questionPrompt: string;
  citation: string;
  acceptedPerspectives: string[];
  evidenceAnchors: string[];
  studentAnswer: string;
}): Promise<OpenApplicationEvaluationResult> {
  const {
    ai,
    book,
    libraryMediaDir,
    questionPrompt,
    citation,
    acceptedPerspectives,
    evidenceAnchors,
    studentAnswer,
  } = params;

  const cleanAnswer = studentAnswer.trim();
  if (cleanAnswer.length < 15 || wordCount(cleanAnswer) < 4) {
    return {
      accepted: false,
      scoreLevel: 'needs_evidence',
      pointsAwarded: 0,
      feedback:
        'Câu trả lời của em còn quá ngắn. Em hãy nêu rõ quan điểm hoặc cách vận dụng của mình và liên hệ thêm một chi tiết từ cuốn sách nhé!',
      groundedEvidenceNote: citation,
      otherValidPerspectives: acceptedPerspectives,
    };
  }

  const source = extractBookSourceMaterial(book, libraryMediaDir);
  const evalPrompt = `Bạn là giáo viên chấm câu hỏi MỞ VẬN DỤNG cho cuốn sách "${book.title}" (${book.author}).

NGUYÊN TẮC CHẤM ĐIỂM BẮT BUỘC:
- KHÔNG áp đặt một quan điểm cá nhân duy nhất!
- CHẤP NHẬN mọi góc nhìn, đánh giá hoặc giải pháp khác nhau của học sinh miễn là: (1) có lập luận hợp lý, rõ ràng; (2) bám sát tình huống hoặc có căn cứ liên hệ từ nội dung thực tế của cuốn sách.
- Chỉ xếp mức "needs_evidence" (accepted=false) nếu học sinh trả lời lạc đề, viết linh tinh, mâu thuẫn rõ rệt với sự kiện trong sách hoặc hoàn toàn không có lập luận.
- Nếu lập luận chặt chẽ, sâu sắc và có dẫn chứng/chi tiết đúng từ sách → scoreLevel="excellent", accepted=true, pointsAwarded=145.
- Nếu nêu được quan điểm hợp lý, có liên hệ nội dung sách nhưng còn khái quát → scoreLevel="good", accepted=true, pointsAwarded=105.
- Nếu chưa bám sát nội dung sách hoặc lập luận mơ hồ → scoreLevel="needs_evidence", accepted=false, pointsAwarded=0.

CÂU HỎI VẬN DỤNG:
"${questionPrompt}"

CĂN CỨ TRONG SÁCH:
${citation}

CÁC CHI TIẾT CĂN CỨ THAM KHẢO:
${evidenceAnchors.join(' | ') || '(Theo tài liệu gốc)'}

MỘT SỐ GÓC NHÌN HỢP LÝ THAM KHẢO (không phải đáp án duy nhất):
${acceptedPerspectives.join(' ; ') || 'Mọi lập luận hợp lý có căn cứ từ sách đều được ghi nhận.'}

CÂU TRẢ LỜI CỦA HỌC SINH:
"${cleanAnswer}"

Hãy phản hồi bằng tiếng Việt ấm áp, tôn trọng quan điểm riêng của học sinh (2–3 câu), chỉ rõ điểm hợp lý trong lập luận của em và gợi mở thêm 1–2 góc nhìn khác từ tài liệu gốc.`;

  const parts = source.hasSource
    ? buildSourceContentParts(book, source, evalPrompt)
    : [{ text: evalPrompt }];

  const rawText = await callGeminiStructured(ai, {
    parts,
    systemInstruction:
      'Bạn là giáo viên văn học & đọc hiểu tôn trọng tư duy phản biện đa chiều của học sinh. Luôn đối chiếu căn cứ từ tài liệu gốc và tuyệt đối không áp đặt một quan điểm cá nhân duy nhất.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        accepted: { type: Type.BOOLEAN },
        scoreLevel: { type: Type.STRING },
        pointsAwarded: { type: Type.INTEGER },
        feedback: { type: Type.STRING },
        groundedEvidenceNote: { type: Type.STRING },
        otherValidPerspectives: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'accepted',
        'scoreLevel',
        'pointsAwarded',
        'feedback',
        'groundedEvidenceNote',
        'otherValidPerspectives',
      ],
    },
  });

  const parsed = JSON.parse(rawText) as Partial<OpenApplicationEvaluationResult>;
  const level: OpenApplicationEvaluationResult['scoreLevel'] =
    parsed.scoreLevel === 'excellent' || parsed.scoreLevel === 'good'
      ? parsed.scoreLevel
      : 'needs_evidence';
  const accepted = level !== 'needs_evidence' && Boolean(parsed.accepted);
  const pointsAwarded =
    level === 'excellent' ? 145 : level === 'good' ? 105 : 0;

  return {
    accepted,
    scoreLevel: level,
    pointsAwarded,
    feedback:
      String(parsed.feedback ?? '').trim() ||
      (accepted
        ? 'Lập luận của em hợp lý và gắn chặt với nội dung cuốn sách!'
        : 'Em hãy bổ sung thêm lý do và liên hệ rõ hơn với chi tiết cụ thể trong cuốn sách nhé!'),
    groundedEvidenceNote: String(parsed.groundedEvidenceNote ?? '').trim() || citation,
    otherValidPerspectives:
      Array.isArray(parsed.otherValidPerspectives) && parsed.otherValidPerspectives.length > 0
        ? parsed.otherValidPerspectives.map(String).slice(0, 3)
        : acceptedPerspectives,
  };
}
