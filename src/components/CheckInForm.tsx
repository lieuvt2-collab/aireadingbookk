import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Loader2,
  Play,
  Printer,
  Star,
  Wand2,
} from 'lucide-react';
import type {
  CheckInDraft,
  MoodId,
  PassportStageInfo,
  SpellcheckResult,
} from '../types/passport';

interface CheckInFormProps {
  stage: PassportStageInfo;
  targetBookNumber?: number;
  startingQuiz: boolean;
  startError: string | null;
  onStartQuiz: (draft: CheckInDraft) => Promise<void>;
}

const SAMPLE_BOOKS = [
  { title: 'Dế Mèn phiêu lưu ký', author: 'Tô Hoài' },
  { title: 'Hoàng tử bé', author: 'Antoine de Saint-Exupéry' },
  { title: 'Totto-chan bên cửa sổ', author: 'Kuroyanagi Tetsuko' },
  { title: 'Sự tích quả dưa hấu', author: 'Truyện cổ tích Việt Nam' },
];

/** Order & glossy yellow faces matching the attached reference image left-to-right */
const MOOD_FACES: { id: MoodId; label: string; emoji: 'hearts' | 'happy' | 'calm' | 'wow' | 'moved' }[] = [
  { id: 'amazing', label: 'Tuyệt vời!', emoji: 'hearts' },
  { id: 'loved', label: 'Rất thích', emoji: 'happy' },
  { id: 'gentle', label: 'Nhẹ nhàng', emoji: 'calm' },
  { id: 'interesting', label: 'Thú vị', emoji: 'wow' },
  { id: 'reflective', label: 'Xúc động', emoji: 'moved' },
];

function CurvedPassportHeaderCrest() {
  return (
    <div className="relative inline-flex flex-col items-center select-none pointer-events-none">
      <svg viewBox="0 0 250 62" className="w-[186px] sm:w-[218px] h-[48px] sm:h-[56px]" aria-hidden="true">
        <defs>
          <linearGradient id="crestNavyArc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16459E" />
            <stop offset="100%" stopColor="#092466" />
          </linearGradient>
          <linearGradient id="crestGoldArc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="55%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#EAB308" />
          </linearGradient>
        </defs>
        {/* Curved royal-navy banner */}
        <path
          d="M28 24 Q125 -4 222 24 L212 46 Q125 22 38 46 Z"
          fill="url(#crestNavyArc)"
          stroke="#071B4D"
          strokeWidth="1.5"
        />
        {/* Left golden laurel sprig */}
        <path d="M40 44 C26 42, 18 32, 22 18" fill="none" stroke="#FACC15" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="21" cy="26" rx="4.5" ry="2.2" transform="rotate(-25 21 26)" fill="#FDE047" />
        <ellipse cx="24" cy="35" rx="4.5" ry="2.2" transform="rotate(-45 24 35)" fill="#FACC15" />
        <ellipse cx="31" cy="41" rx="4.5" ry="2.2" transform="rotate(-65 31 41)" fill="#F59E0B" />
        {/* Right golden laurel sprig */}
        <path d="M210 44 C224 42, 232 32, 228 18" fill="none" stroke="#FACC15" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="229" cy="26" rx="4.5" ry="2.2" transform="rotate(25 229 26)" fill="#FDE047" />
        <ellipse cx="226" cy="35" rx="4.5" ry="2.2" transform="rotate(45 226 35)" fill="#FACC15" />
        <ellipse cx="219" cy="41" rx="4.5" ry="2.2" transform="rotate(65 219 41)" fill="#F59E0B" />

        {/* Curved gold ribbon underneath */}
        <path
          d="M52 40 Q125 22 198 40 L193 56 Q125 40 57 56 Z"
          fill="url(#crestGoldArc)"
          stroke="#B45309"
          strokeWidth="1.3"
        />
        <text
          x="125"
          y="25"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="13.2"
          fontWeight="800"
          fontFamily="'Baloo 2', 'Plus Jakarta Sans', sans-serif"
          letterSpacing="0.3"
        >
          AI READING PASSPORT
        </text>
        <text
          x="125"
          y="46.5"
          textAnchor="middle"
          fill="#0B2256"
          fontSize="8.3"
          fontWeight="800"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          letterSpacing="0.3"
        >
          HỘ CHIẾU SÁCH THÔNG MINH
        </text>
      </svg>
    </div>
  );
}

function GlossyEmojiFace({
  type,
  active,
}: {
  type: 'hearts' | 'happy' | 'calm' | 'wow' | 'moved';
  active: boolean;
}) {
  return (
    <svg
      viewBox="0 0 44 44"
      className={`w-9 h-9 sm:w-10 sm:h-10 transition-transform duration-150 ${
        active ? 'scale-112 drop-shadow-[0_4px_8px_rgba(234,88,12,0.4)]' : 'group-hover:scale-108'
      }`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`emGrad-${type}`} cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#FFF59D" />
          <stop offset="55%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#EA8C00" />
        </radialGradient>
      </defs>
      <circle
        cx="22"
        cy="22"
        r="19"
        fill={`url(#emGrad-${type})`}
        stroke={active ? '#0B2D73' : '#92400E'}
        strokeWidth={active ? '2.6' : '1.7'}
      />
      {/* Top glossy reflection */}
      <ellipse cx="17" cy="11" rx="7" ry="3.2" fill="#FFFFFF" opacity="0.45" />

      {type === 'hearts' && (
        <>
          <path d="M11 16.5 C11 13.8 14.3 13.8 15.5 16 C16.7 13.8 20 13.8 20 16.5 C20 19.6 15.5 22 15.5 22 C15.5 22 11 19.6 11 16.5 Z" fill="#DC2626" />
          <path d="M24 16.5 C24 13.8 27.3 13.8 28.5 16 C29.7 13.8 33 13.8 33 16.5 C33 19.6 28.5 22 28.5 22 C28.5 22 24 19.6 24 16.5 Z" fill="#DC2626" />
          <path d="M13.5 26 Q22 35.5 30.5 26 Z" fill="#7C2D12" />
          <path d="M17 30.5 Q22 33.8 27 30.5 Z" fill="#FB7185" />
        </>
      )}
      {type === 'happy' && (
        <>
          <path d="M12.5 18 Q15.5 13.5 18.5 18" fill="none" stroke="#451A03" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M25.5 18 Q28.5 13.5 31.5 18" fill="none" stroke="#451A03" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M13 24.5 Q22 35.5 31 24.5 Z" fill="#7C2D12" />
          <rect x="15.5" y="24.5" width="13" height="2.8" rx="1" fill="#FFFFFF" />
          <path d="M17.5 30.5 Q22 33.5 26.5 30.5 Z" fill="#FB7185" />
        </>
      )}
      {type === 'calm' && (
        <>
          <path d="M12 18.5 Q15.5 21.5 19 18.5" fill="none" stroke="#451A03" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M25 18.5 Q28.5 21.5 32 18.5" fill="none" stroke="#451A03" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M16 27 Q22 31 28 27" fill="none" stroke="#451A03" strokeWidth="2.3" strokeLinecap="round" />
        </>
      )}
      {type === 'wow' && (
        <>
          <circle cx="15.5" cy="18" r="2.6" fill="#451A03" />
          <circle cx="28.5" cy="18" r="2.6" fill="#451A03" />
          <ellipse cx="22" cy="28.5" rx="4.2" ry="5.2" fill="#7C2D12" />
        </>
      )}
      {type === 'moved' && (
        <>
          <circle cx="15.5" cy="18.5" r="2.4" fill="#451A03" />
          <circle cx="28.5" cy="18.5" r="2.4" fill="#451A03" />
          <path d="M16 29.5 Q22 25.5 28 29.5" fill="none" stroke="#451A03" strokeWidth="2.3" strokeLinecap="round" />
          {/* Little glossy blue tear drop */}
          <path d="M31.5 22.5 C31.5 22.5 35.5 27.2 35.5 29.6 C35.5 31.8 33.7 33.5 31.5 33.5 C29.3 33.5 27.5 31.8 27.5 29.6 C27.5 27.2 31.5 22.5 31.5 22.5 Z" fill="#38BDF8" stroke="#0284C7" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
}

/** Bottom sunlit orange rolling hill + bright green corner bushes matching reference */
function PageBottomMeadowTrim({ flip = false }: { flip?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-11 overflow-hidden rounded-b-[26px] z-0"
    >
      <svg
        viewBox="0 0 600 70"
        preserveAspectRatio="none"
        className={`w-full h-full block ${flip ? '-scale-x-100' : ''}`}
      >
        <defs>
          <linearGradient id="hillOrange" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="55%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        <path d="M0,45 Q170,22 330,44 T600,36 L600,70 L0,70 Z" fill="url(#hillOrange)" opacity="0.82" />
        <path d="M0,56 Q200,34 410,54 T600,48 L600,70 L0,70 Z" fill="#F59E0B" opacity="0.9" />
        {/* Left & Right bright green bushes */}
        <circle cx="24" cy="64" r="24" fill="#65A30D" />
        <circle cx="52" cy="68" r="18" fill="#84CC16" />
        <circle cx="576" cy="62" r="25" fill="#16A34A" />
        <circle cx="546" cy="68" r="18" fill="#84CC16" />
      </svg>
    </div>
  );
}

/** Vibrant Earth Globe resting on 2 stacked books with green leaves (bottom-right of Right Page) */
function GlobeOnBooksArt() {
  return (
    <svg
      viewBox="0 0 130 130"
      className="w-[88px] h-[88px] sm:w-[104px] sm:h-[104px] drop-shadow-[0_6px_12px_rgba(11,45,115,0.2)] pointer-events-none select-none"
      aria-hidden="true"
    >
      {/* Green foliage leaves behind globe */}
      <ellipse cx="32" cy="70" rx="14" ry="8" transform="rotate(-40 32 70)" fill="#4ADE80" stroke="#15803D" strokeWidth="1.5" />
      <ellipse cx="22" cy="82" rx="13" ry="7" transform="rotate(-15 22 82)" fill="#84CC16" stroke="#15803D" strokeWidth="1.5" />
      <ellipse cx="105" cy="72" rx="14" ry="8" transform="rotate(35 105 72)" fill="#4ADE80" stroke="#15803D" strokeWidth="1.5" />

      {/* Bottom blue hardcover book */}
      <path d="M18 106 L106 106 L112 119 L14 119 Z" fill="#1D4ED8" stroke="#0B2D73" strokeWidth="2" strokeLinejoin="round" />
      <rect x="24" y="109" width="76" height="6" rx="2" fill="#EFF6FF" />

      {/* Top orange hardcover book */}
      <path d="M24 91 L102 91 L108 105 L20 105 Z" fill="#F97316" stroke="#9A3412" strokeWidth="2" strokeLinejoin="round" />
      <rect x="30" y="94" width="66" height="6" rx="2" fill="#FEF3C7" />

      {/* Golden globe stand */}
      <path d="M52 91 L78 91 L72 82 L58 82 Z" fill="#D97706" stroke="#78350F" strokeWidth="1.8" />
      <path d="M40 32 A29 29 0 0 1 88 73" fill="none" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />

      {/* Earth globe sphere */}
      <circle cx="65" cy="51" r="24" fill="#38BDF8" stroke="#0B2D73" strokeWidth="2" />
      <path d="M50 38 Q59 35 64 43 Q69 49 60 54 Q51 56 48 47 Z" fill="#4ADE80" />
      <path d="M68 44 Q78 41 83 51 Q81 61 71 62 Q65 56 68 44 Z" fill="#22C55E" />
      <path d="M53 60 Q61 62 63 70 Q54 71 50 65 Z" fill="#84CC16" />
      <ellipse cx="56" cy="40" rx="6" ry="3" transform="rotate(-25 56 40)" fill="#FFFFFF" opacity="0.5" />
    </svg>
  );
}

/** Playful orange/blue wooden trail signpost (bottom-left of Left Page) */
function MiniSignpostArt() {
  return (
    <svg
      viewBox="0 0 64 84"
      className="w-11 h-14 sm:w-12 sm:h-16 pointer-events-none select-none shrink-0"
      aria-hidden="true"
    >
      <rect x="28" y="10" width="8" height="68" rx="3" fill="#92400E" stroke="#451A03" strokeWidth="1.6" />
      <path d="M10 22 L46 22 L54 30 L46 38 L10 38 Z" fill="#F59E0B" stroke="#92400E" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M54 44 L18 44 L10 52 L18 60 L54 60 Z" fill="#2563EB" stroke="#0B2D73" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="32" cy="30" r="2" fill="#FEF08A" />
      <circle cx="32" cy="52" r="2" fill="#BAE6FD" />
    </svg>
  );
}

export function CheckInForm({
  stage,
  targetBookNumber,
  startingQuiz,
  startError,
  onStartQuiz,
}: CheckInFormProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [moodId, setMoodId] = useState<MoodId>('amazing');
  const [contentRating, setContentRating] = useState(5);
  const [engagingRating, setEngagingRating] = useState(5);
  const [valueRating, setValueRating] = useState(5);
  const [favoriteQuote, setFavoriteQuote] = useState('');
  const [reflection, setReflection] = useState('');

  const [checkingSpell, setCheckingSpell] = useState(false);
  const [spellSuggestion, setSpellSuggestion] = useState<SpellcheckResult | null>(null);
  const [spellError, setSpellError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const lastCheckedKeyRef = useRef('');
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const runSpellcheck = async (silent: boolean) => {
    const cleanTitle = title.trim();
    const cleanAuthor = author.trim();
    if (cleanTitle.length < 3) {
      if (!silent) setSpellError('Hãy nhập tên cuốn sách trước khi kiểm tra chính tả.');
      return;
    }
    const key = `${cleanTitle.toLowerCase()}|${cleanAuthor.toLowerCase()}`;
    if (silent && key === lastCheckedKeyRef.current) return;
    lastCheckedKeyRef.current = key;

    setSpellError(null);
    if (!silent) setSpellSuggestion(null);
    setCheckingSpell(true);
    try {
      const res = await fetch('/api/books/spellcheck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: cleanTitle, author: cleanAuthor }),
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        if (!silent) {
          throw new Error('Tính năng kiểm tra chính tả AI hiện chưa khả dụng trên bản tĩnh.');
        }
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silent) throw new Error(data.error || 'Không thể kiểm tra chính tả lúc này.');
        return;
      }
      const result = data as SpellcheckResult;
      if (!silent || result.hasSuggestion) {
        setSpellSuggestion(result);
      }
    } catch (err) {
      if (!silent) {
        setSpellError(err instanceof Error ? err.message : 'Lỗi kiểm tra chính tả.');
      }
    } finally {
      setCheckingSpell(false);
    }
  };

  useEffect(() => {
    const cleanTitle = title.trim();
    if (cleanTitle.length < 4 || startingQuiz) return;
    const isSample = SAMPLE_BOOKS.some(
      (s) => s.title === cleanTitle && (!author.trim() || s.author === author.trim())
    );
    if (isSample) return;

    const timer = window.setTimeout(() => {
      void runSpellcheck(true);
    }, 1100);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, author, startingQuiz]);

  const handleSpellcheck = () => {
    void runSpellcheck(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Vui lòng nhập Tên sách (hoặc chọn nhanh 1 cuốn sách mẫu bên dưới) trước khi bấm CHECK · Giải Mã Sách.');
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      titleInputRef.current?.focus();
      return;
    }
    const cleanReflection =
      reflection.trim() ||
      favoriteQuote.trim() ||
      `Em đã hoàn thành đọc và check-in cảm xúc cuốn sách "${title.trim()}".`;
    await onStartQuiz({
      title: title.trim(),
      author: author.trim() || 'Đang cập nhật',
      moodId,
      contentRating,
      engagingRating,
      valueRating,
      favoriteQuote: favoriteQuote.trim(),
      reflection: cleanReflection,
    });
  };

  /** Export crisp 2400×1350px (exact 16:9) PNG matching the bright FPT Schools 2-page reference design */
  const handleExportPrintPng = () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      const W = 2400;
      const H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean bright sky-white backdrop
      ctx.fillStyle = '#EAF4FC';
      ctx.fillRect(0, 0, W, H);

      const drawCardShell = (x: number, y: number, w: number, h: number) => {
        const bgGrad = ctx.createLinearGradient(x, y, x, y + h);
        bgGrad.addColorStop(0, '#EDF7FF');
        bgGrad.addColorStop(0.24, '#FFFFFF');
        bgGrad.addColorStop(0.88, '#FFFFFF');
        bgGrad.addColorStop(1, '#FFF6E5');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 36);
        ctx.fill();

        ctx.strokeStyle = '#6FB0EB';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 36);
        ctx.stroke();

        // Bottom sunlit orange hill ribbon
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 36);
        ctx.clip();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(x, y + h - 42);
        ctx.quadraticCurveTo(x + w * 0.35, y + h - 78, x + w * 0.65, y + h - 42);
        ctx.quadraticCurveTo(x + w * 0.85, y + h - 22, x + w, y + h - 52);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Top Curved Crest
        const cx = x + w / 2;
        ctx.fillStyle = '#0E3382';
        ctx.beginPath();
        ctx.roundRect(cx - 210, y + 22, 420, 48, 24);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(cx - 148, y + 62, 296, 30, 15);
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 24px "Baloo 2", sans-serif';
        ctx.fillText('AI READING PASSPORT', cx, y + 54);
        ctx.fillStyle = '#0B2256';
        ctx.font = '800 14.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('HỘ CHIẾU SÁCH THÔNG MINH', cx, y + 82);
        ctx.textAlign = 'left';
      };

      const pad = 34;
      const gap = 24;
      const cardW = (W - pad * 2 - gap) / 2;
      const cardH = H - pad * 2;
      const leftX = pad;
      const rightX = pad + cardW + gap;

      drawCardShell(leftX, pad, cardW, cardH);
      drawCardShell(rightX, pad, cardW, cardH);

      const drawWrapped = (
        text: string,
        x: number,
        startY: number,
        maxW: number,
        lineH: number,
        maxLines: number
      ) => {
        if (!text.trim()) return;
        const words = text.trim().split(/\s+/);
        let line = '';
        let idx = 0;
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (ctx.measureText(test).width > maxW && line) {
            ctx.fillText(line, x, startY + idx * lineH);
            line = word;
            idx += 1;
            if (idx >= maxLines) return;
          } else {
            line = test;
          }
        }
        if (line && idx < maxLines) {
          ctx.fillText(line, x, startY + idx * lineH);
        }
      };

      // ==================== LEFT PAGE CONTENT ====================
      const lx = leftX + 78;
      const lw = cardW - 156;

      // Orange brush banner behind CHECK-IN CẢM XÚC
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.roundRect(leftX + 185, pad + 132, cardW - 320, 74, 34);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0E3382';
      ctx.lineWidth = 7;
      ctx.font = '800 54px "Baloo 2", sans-serif';
      ctx.strokeText('CHECK-IN CẢM XÚC', leftX + cardW / 2 + 24, pad + 188);
      ctx.fillText('CHECK-IN CẢM XÚC', leftX + cardW / 2 + 24, pad + 188);

      ctx.fillStyle = '#0F2C73';
      ctx.font = 'italic 700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Bạn vừa hoàn thành một “điểm đến tri thức”. Hãy check-in nhé!', leftX + cardW / 2, pad + 246);
      ctx.textAlign = 'left';

      // Main orange outline box
      ctx.strokeStyle = '#F5B959';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(leftX + 46, pad + 272, cardW - 92, cardH - 344, 28);
      ctx.stroke();

      // Tên sách & Tác giả
      const drawDotted = (label: string, val: string, y: number) => {
        ctx.fillStyle = '#0F2C73';
        ctx.font = '800 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(label, lx, y);
        const offset = 160;
        ctx.strokeStyle = '#1D4ED8';
        ctx.setLineDash([4, 7]);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(lx + offset, y + 6);
        ctx.lineTo(lx + lw, y + 6);
        ctx.stroke();
        ctx.setLineDash([]);
        if (val.trim()) {
          ctx.fillStyle = '#0F2C73';
          ctx.font = '700 25px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(val.trim(), lx + offset + 10, y - 2);
        }
      };
      drawDotted('Tên sách:', title, pad + 332);
      drawDotted('Tác giả:', author, pad + 394);

      const drawSectionPill = (text: string, y: number) => {
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.roundRect(lx, y, 560, 44, 22);
        ctx.fill();
        ctx.fillStyle = '#0F2C73';
        ctx.font = '800 23px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(text, lx + 26, y + 30);
      };

      // Mood check
      drawSectionPill('Mood check – Cảm xúc của bạn:', pad + 440);
      ctx.strokeStyle = '#7CB4E8';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(lx + 40, pad + 502, lw - 80, 96, 48);
      ctx.fill();
      ctx.stroke();
      MOOD_FACES.forEach((m, i) => {
        const cx = lx + 135 + i * 150;
        const cy = pad + 550;
        const active = title.trim().length > 0 && moodId === m.id;
        ctx.beginPath();
        ctx.arc(cx, cy, 32, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.strokeStyle = active ? '#0B2D73' : '#B45309';
        ctx.lineWidth = active ? 5 : 2.5;
        ctx.stroke();
      });

      // Your Rating
      drawSectionPill('Your Rating – Đánh giá của bạn:', pad + 628);
      ctx.strokeStyle = '#7CB4E8';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(lx, pad + 686, lw, 168, 24);
      ctx.fill();
      ctx.stroke();

      const drawStar = (cx: number, cy: number, r: number, filled: boolean) => {
        ctx.beginPath();
        for (let i = 0; i < 5; i += 1) {
          const a1 = ((i * 72 - 90) * Math.PI) / 180;
          const a2 = (((i * 72 + 36) - 90) * Math.PI) / 180;
          const x1 = cx + Math.cos(a1) * r;
          const y1 = cy + Math.sin(a1) * r;
          const x2 = cx + Math.cos(a2) * (r * 0.48);
          const y2 = cy + Math.sin(a2) * (r * 0.48);
          if (i === 0) ctx.moveTo(x1, y1);
          else ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
        ctx.closePath();
        if (filled) {
          ctx.fillStyle = '#FACC15';
          ctx.fill();
        }
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      };

      [
        { label: 'Nội dung:', val: contentRating },
        { label: 'Độ cuốn hút:', val: engagingRating },
        { label: 'Giá trị mang lại:', val: valueRating },
      ].forEach((row, idx) => {
        const ry = pad + 732 + idx * 48;
        ctx.fillStyle = '#0F2C73';
        ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(row.label, lx + 42, ry);
        for (let s = 1; s <= 5; s += 1) {
          drawStar(lx + 340 + (s - 1) * 56, ry - 7, 18, title.trim().length > 0 && s <= row.val);
        }
      });

      // Quote Check + Circular Stamp
      drawSectionPill('Quote Check – Trích dẫn “đỉnh”:', pad + 882);
      ctx.fillStyle = '#0F2C73';
      ctx.font = 'italic 700 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Ghi lại 1 câu khiến bạn “WOW” hoặc nhớ mãi:', lx + 12, pad + 958);

      const qW = lw - 220;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(lx, pad + 978, qW, 180, 24);
      ctx.fill();
      ctx.stroke();

      for (let l = 1; l <= 3; l += 1) {
        const ly = pad + 978 + l * 46;
        ctx.strokeStyle = '#3B6EC2';
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx + 42, ly);
        ctx.lineTo(lx + qW - 42, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#0F2C73';
      ctx.font = 'italic 600 22px "Plus Jakarta Sans", sans-serif';
      drawWrapped(favoriteQuote, lx + 46, pad + 1018, qW - 92, 46, 3);

      // Circular CHECK-IN Stamp
      const sCx = lx + lw - 96;
      const sCy = pad + 1066;
      ctx.strokeStyle = '#0E3382';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sCx, sCy, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sCx, sCy, 80, 0, Math.PI * 2);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0E3382';
      ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('CHECK-IN', sCx, sCy - 36);
      ctx.font = '800 12.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('AI READING PASSPORT', sCx, sCy + 52);
      ctx.textAlign = 'left';

      // ==================== RIGHT PAGE: REFLECTION ====================
      const rx = rightX + 64;
      const rw = cardW - 128;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0E3382';
      ctx.font = '400 84px "Pacifico", Georgia, serif';
      ctx.fillText('Reflection', rightX + cardW / 2 + 12, pad + 204);

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.roundRect(rightX + cardW / 2 - 210, pad + 224, 420, 52, 26);
      ctx.fill();
      ctx.fillStyle = '#0E3382';
      ctx.font = '800 29px "Baloo 2", sans-serif';
      ctx.fillText('Cảm nhận & suy ngẫm', rightX + cardW / 2, pad + 260);
      ctx.textAlign = 'left';

      // Dashed instruction card
      ctx.strokeStyle = '#2563EB';
      ctx.setLineDash([10, 7]);
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(rx, pad + 308, rw, 114, 24);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#0F2C73';
      ctx.font = 'italic 700 21px "Plus Jakarta Sans", sans-serif';
      drawWrapped(
        'Mỗi trang đọc là một chuyến đi, mỗi cuốn sách mở ra một chân trời mới.',
        rx + 36,
        pad + 350,
        rw - 72,
        32,
        3
      );

      // Large Reflection writing card with 11 dashed royal-blue lines
      ctx.strokeStyle = '#7CB4E8';
      ctx.lineWidth = 3.5;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(rx, pad + 448, rw, 740, 28);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 11; i += 1) {
        const ly = pad + 516 + i * 58;
        ctx.strokeStyle = '#3B6EC2';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx + 36, ly);
        ctx.lineTo(rx + rw - 36, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.fillStyle = '#0F2C73';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      drawWrapped(reflection, rx + 40, pad + 506, rw - 80, 58, 11);

      const link = document.createElement('a');
      link.download = 'ho-chieu-doc-sach-checkin-reflection-16x9.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setExportingPng(false);
    }
  };

  const renderRatingRow = (
    icon: 'book' | 'magnet' | 'diamond',
    label: string,
    value: number,
    onChange: (n: number) => void
  ) => (
    <div className="flex items-center justify-between gap-2 py-1">
      <div className="flex items-center gap-2 min-w-0">
        {icon === 'book' && (
          <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
            <path
              d="M3 19 Q8.5 16 14 19 Q19.5 16 25 19 L23 5 Q18.5 3 14 6 Q9.5 3 5 5 Z"
              fill="#DBEAFE"
              stroke="#0F2C73"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <line x1="14" y1="6" x2="14" y2="19" stroke="#0F2C73" strokeWidth="1.6" />
          </svg>
        )}
        {icon === 'magnet' && (
          <svg viewBox="0 0 26 26" className="w-6 h-6 shrink-0" aria-hidden="true">
            <path
              d="M7 9 L14 16 A5 5 0 0 0 21 9 L14 2"
              fill="none"
              stroke="#EA580C"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path d="M5.5 7.5 L9 11" stroke="#38BDF8" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M12.5 0.5 L16 4" stroke="#38BDF8" strokeWidth="4.5" strokeLinecap="round" />
          </svg>
        )}
        {icon === 'diamond' && (
          <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
            <polygon
              points="7,3 21,3 26,10 14,22 2,10"
              fill="#60A5FA"
              stroke="#0F2C73"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <polyline points="2,10 26,10" fill="none" stroke="#FFFFFF" strokeWidth="1.3" />
            <polyline points="7,3 11,10 14,22 17,10 21,3" fill="none" stroke="#E0F2FE" strokeWidth="1.3" />
          </svg>
        )}
        <span className="text-[13px] sm:text-[14px] font-extrabold text-[#0F2C73] whitespace-nowrap">
          {label}
        </span>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            disabled={startingQuiz}
            onClick={() => onChange(star)}
            aria-label={`${label} ${star} sao`}
            className="p-0.5 min-w-[34px] min-h-[44px] flex items-center justify-center rounded-lg hover:scale-115 transition-transform cursor-pointer"
          >
            <Star
              className={`w-[22px] h-[22px] transition-colors ${
                star <= value
                  ? 'fill-[#FACC15] text-[#D97706] drop-shadow-[0_1px_2px_rgba(217,119,6,0.35)]'
                  : 'fill-[#FFFBEB] text-[#D97706]/85'
              }`}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 pb-6">
      {(formError || startError) && (
        <div
          role="alert"
          className="no-print rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-3 text-xs sm:text-sm text-rose-900 font-semibold flex items-start gap-2.5 shadow-sm"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{formError || startError}</span>
        </div>
      )}

      {/* ==================== 2-PAGE BRIGHT FPT SCHOOLS CHECK-IN & REFLECTION SPREAD ==================== */}
      <div className="print-passport-spread mx-auto w-full max-w-[1260px] grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
        {/* ==================== LEFT PAGE: CHECK-IN CẢM XÚC ==================== */}
        <section
          aria-label="Trang trái: Check-in Cảm Xúc"
          className="fpt-passport-sheet relative rounded-[28px] border-[2.5px] border-[#6FB0EB] shadow-[0_16px_38px_rgba(14,74,132,0.18)] px-4 sm:px-6 pt-3 pb-10 flex flex-col justify-between overflow-hidden"
        >
          <PageBottomMeadowTrim />

          {/* Top Bar: Curved Hộ Chiếu Đọc Sách Crest + Wavy Blue Lines */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="w-14 shrink-0" aria-hidden="true" />

            <div className="-mt-1">
              <CurvedPassportHeaderCrest />
            </div>

            {/* 3 Wavy sky-blue passport cancel lines */}
            <svg viewBox="0 0 70 36" className="w-14 h-8 shrink-0 mt-1 opacity-85" aria-hidden="true">
              <path d="M4 10 Q20 2 36 10 T66 10" fill="none" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M4 19 Q20 11 36 19 T66 19" fill="none" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M4 28 Q20 20 36 28 T66 28" fill="none" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>

          {/* CHECK-IN CẢM XÚC Map Pin + Brush Highlight Title Banner */}
          <div className="relative z-10 mt-1 flex flex-col items-center">
            <div className="relative inline-flex items-center justify-center max-w-full">
              {/* Red-orange map pin on left */}
              <svg
                viewBox="0 0 46 58"
                className="w-8 h-10 sm:w-12 sm:h-14 -mr-2 sm:-mr-3 relative z-20 drop-shadow-md shrink-0 -rotate-6"
                aria-hidden="true"
              >
                <path
                  d="M23 3 C11 3 3 11 3 22 C3 35 23 54 23 54 C23 54 43 35 43 22 C43 11 35 3 23 3 Z"
                  fill="#F97316"
                  stroke="#9A3412"
                  strokeWidth="2.4"
                />
                <circle cx="23" cy="21" r="8.5" fill="#FFFFFF" stroke="#9A3412" strokeWidth="2" />
              </svg>

              {/* Warm orange brush banner behind bold display title */}
              <div className="relative px-4 sm:px-7 py-1.5 rounded-full bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#F59E0B] shadow-[0_6px_14px_rgba(249,115,22,0.34)] -rotate-[0.6deg] max-w-full">
                <h2 className="font-display text-lg min-[390px]:text-xl sm:text-[31px] font-extrabold tracking-wide text-white leading-none [text-shadow:_-2px_-2px_0_#0E3382,_2px_-2px_0_#0E3382,_-2px_2px_0_#0E3382,_2px_2px_0_#0E3382,_0_3px_0_#0E3382] whitespace-nowrap">
                  CHECK-IN CẢM XÚC
                </h2>
              </div>

              {/* 3 playful orange spark ticks on right */}
              <svg viewBox="0 0 24 32" className="hidden min-[380px]:block w-5 h-7 ml-1 shrink-0" aria-hidden="true">
                <line x1="3" y1="9" x2="14" y2="4" stroke="#F97316" strokeWidth="3" strokeLinecap="round" />
                <line x1="5" y1="17" x2="19" y2="16" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
                <line x1="3" y1="25" x2="15" y2="29" stroke="#F97316" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>

            {/* Subtitle + tiny paper airplane trail */}
            <div className="relative w-full text-center mt-1.5 px-6">
              <p className="text-[12.5px] sm:text-[13.5px] font-bold italic text-[#0F2C73] leading-snug">
                Bạn vừa hoàn thành một “điểm đến tri thức”.
                <br />
                Hãy check-in nhé!
              </p>
              {/* Cute orange paper airplane right side */}
              <svg
                viewBox="0 0 92 44"
                className="hidden sm:block w-20 h-10 absolute right-1 -bottom-2 pointer-events-none"
                aria-hidden="true"
              >
                <path
                  d="M2 30 Q26 42 46 28 T66 20"
                  fill="none"
                  stroke="#1D4ED8"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                <polygon
                  points="56,14 88,8 70,32 65,21"
                  fill="#FDE047"
                  stroke="#C2410C"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <line x1="88" y1="8" x2="65" y2="21" stroke="#C2410C" strokeWidth="1.5" />
              </svg>
            </div>
          </div>

          {/* Main Orange-Bordered Inner Card */}
          <div className="relative z-10 mt-2.5 flex-1 rounded-[22px] border-[1.8px] border-[#F5B959] bg-white/88 px-3.5 sm:px-5 py-3.5 space-y-3.5 flex flex-col justify-between">
            {/* Tên sách & Tác giả */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
                  <path
                    d="M3 19 Q8.5 16 14 19 Q19.5 16 25 19 L23 5 Q18.5 3 14 6 Q9.5 3 5 5 Z"
                    fill="#DBEAFE"
                    stroke="#0F2C73"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <line x1="14" y1="6" x2="14" y2="19" stroke="#0F2C73" strokeWidth="1.6" />
                </svg>
                <label
                  htmlFor="checkin-book-title"
                  className="text-[13.5px] sm:text-[14.5px] font-extrabold text-[#0F2C73] whitespace-nowrap shrink-0"
                >
                  Tên sách:
                </label>
                <input
                  ref={titleInputRef}
                  id="checkin-book-title"
                  type="text"
                  maxLength={140}
                  disabled={startingQuiz}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setSpellSuggestion(null);
                    if (formError) setFormError(null);
                  }}
                  placeholder="............................................................"
                  className={`flex-1 min-w-0 bg-transparent border-b-2 border-dotted focus:border-[#F97316] focus:border-solid focus:outline-none py-1.5 px-1 text-base sm:text-sm font-bold text-[#0F2C73] placeholder:text-[#93B4E0] ${
                    formError && !title.trim() ? 'border-rose-500 bg-rose-50/60 rounded' : 'border-[#1E40AF]/70'
                  }`}
                />
              </div>

              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="w-6 h-5 shrink-0" aria-hidden="true">
                  <path
                    d="M18 3 L21 6 L9 18 L4 20 L6 15 Z"
                    fill="#38BDF8"
                    stroke="#0F2C73"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <line x1="14" y1="7" x2="17" y2="10" stroke="#0F2C73" strokeWidth="1.5" />
                </svg>
                <label
                  htmlFor="checkin-book-author"
                  className="text-[13.5px] sm:text-[14.5px] font-extrabold text-[#0F2C73] whitespace-nowrap shrink-0"
                >
                  Tác giả:
                </label>
                <input
                  id="checkin-book-author"
                  type="text"
                  maxLength={100}
                  disabled={startingQuiz}
                  value={author}
                  onChange={(e) => {
                    setAuthor(e.target.value);
                    setSpellSuggestion(null);
                  }}
                  placeholder="............................................................"
                  className="flex-1 min-w-0 bg-transparent border-b-2 border-dotted border-[#1E40AF]/70 focus:border-[#F97316] focus:border-solid focus:outline-none py-1.5 px-1 text-base sm:text-sm font-bold text-[#0F2C73] placeholder:text-[#93B4E0]"
                />
                <button
                  type="button"
                  disabled={checkingSpell || startingQuiz || !title.trim()}
                  onClick={handleSpellcheck}
                  title="Kiểm tra chính tả tên sách & tác giả bằng AI"
                  className="no-print px-2.5 py-1 min-h-[40px] rounded-full border border-[#93C5FD] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[11px] font-bold disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {checkingSpell ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wand2 className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>Soát lỗi</span>
                </button>
              </div>

              {spellError && (
                <p className="no-print text-[11px] font-semibold text-rose-700">{spellError}</p>
              )}

              {spellSuggestion && (
                <div
                  className={`no-print rounded-xl border px-3 py-2 text-[11.5px] ${
                    spellSuggestion.hasSuggestion
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-emerald-300 bg-emerald-50'
                  }`}
                >
                  {spellSuggestion.hasSuggestion ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F2C73]">
                        Gợi ý sửa: {spellSuggestion.suggestedTitle}
                        {spellSuggestion.suggestedAuthor
                          ? ` — ${spellSuggestion.suggestedAuthor}`
                          : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTitle(spellSuggestion.suggestedTitle || title);
                            if (spellSuggestion.suggestedAuthor) {
                              setAuthor(spellSuggestion.suggestedAuthor);
                            }
                            setSpellSuggestion(null);
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-[#1D4ED8] text-white font-bold cursor-pointer"
                        >
                          Sửa ngay
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpellSuggestion(null)}
                          className="px-2 py-0.5 rounded-full border border-slate-300 bg-white text-slate-600 cursor-pointer"
                        >
                          Giữ nguyên
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span className="text-emerald-800 font-semibold inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Tên sách và tác giả đã chính xác!</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Mood check – Cảm xúc của bạn */}
            <div className="space-y-2">
              <div className="inline-flex items-center max-w-full">
                {/* Glossy red heart overlapping left of yellow pill */}
                <span className="relative z-10 -mr-2.5 w-8 h-8 rounded-full bg-white border-2 border-[#EA580C] shadow-sm flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                    <path
                      d="M12 20 C12 20 4 14.5 4 9 C4 6.2 6.2 4 8.8 4 C10.4 4 11.4 4.8 12 6 C12.6 4.8 13.6 4 15.2 4 C17.8 4 20 6.2 20 9 C20 14.5 12 20 12 20 Z"
                      fill="#EF4444"
                      stroke="#991B1B"
                      strokeWidth="1.5"
                    />
                  </svg>
                </span>
                <div className="pl-4 pr-5 py-1 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FACC15] to-[#FBBF24] shadow-xs">
                  <span className="font-display text-[13.5px] sm:text-[15px] font-extrabold text-[#0F2C73]">
                    Mood check – Cảm xúc của bạn:
                  </span>
                </div>
              </div>

              {/* Sky-blue capsule with 5 glossy emoji faces */}
              <div className="flex items-center justify-center gap-1.5">
                <svg viewBox="0 0 18 28" className="w-4 h-6 shrink-0" aria-hidden="true">
                  <line x1="4" y1="6" x2="14" y2="10" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="2" y1="14" x2="14" y2="14" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="4" y1="22" x2="14" y2="18" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                </svg>

                <div className="rounded-full border-2 border-[#7CB4E8] bg-white px-3 sm:px-4 py-1.5 shadow-[0_4px_12px_rgba(96,165,250,0.2)] flex items-center justify-center gap-2 sm:gap-3.5">
                  {MOOD_FACES.map((face) => {
                    const active = moodId === face.id;
                    return (
                      <button
                        key={face.id}
                        type="button"
                        disabled={startingQuiz}
                        onClick={() => setMoodId(face.id)}
                        title={face.label}
                        aria-label={face.label}
                        aria-pressed={active}
                        className={`group rounded-full p-0.5 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${
                          active ? 'ring-3 ring-[#F97316] bg-amber-50' : ''
                        }`}
                      >
                        <GlossyEmojiFace type={face.emoji} active={active} />
                      </button>
                    );
                  })}
                </div>

                <svg viewBox="0 0 18 28" className="w-4 h-6 shrink-0 -scale-x-100" aria-hidden="true">
                  <line x1="4" y1="6" x2="14" y2="10" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="2" y1="14" x2="14" y2="14" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="4" y1="22" x2="14" y2="18" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              </div>
            </div>

            {/* Your Rating – Đánh giá của bạn */}
            <div className="space-y-2">
              <div className="inline-flex items-center max-w-full">
                <span className="relative z-10 -mr-2.5 w-8 h-8 flex items-center justify-center shrink-0">
                  <Star className="w-7 h-7 fill-[#FACC15] text-[#92400E] drop-shadow-xs" aria-hidden="true" />
                </span>
                <div className="pl-4 pr-5 py-1 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FACC15] to-[#FBBF24] shadow-xs">
                  <span className="font-display text-[13.5px] sm:text-[15px] font-extrabold text-[#0F2C73]">
                    Your Rating – Đánh giá của bạn:
                  </span>
                </div>
              </div>

              <div className="rounded-[20px] border-2 border-[#7CB4E8] bg-white/95 px-3.5 sm:px-4 py-2 shadow-[0_4px_12px_rgba(96,165,250,0.16)] divide-y divide-[#EEF5FD]">
                {renderRatingRow('book', 'Nội dung:', contentRating, setContentRating)}
                {renderRatingRow('magnet', 'Độ cuốn hút:', engagingRating, setEngagingRating)}
                {renderRatingRow('diamond', 'Giá trị mang lại:', valueRating, setValueRating)}
              </div>
            </div>

            {/* Quote Check – Trích dẫn “đỉnh” + Circular CHECK-IN Stamp */}
            <div className="space-y-1.5">
              <div className="inline-flex items-center max-w-full">
                <span className="relative z-10 -mr-2.5 w-8 h-8 rounded-full bg-white border-2 border-[#F59E0B] shadow-xs flex items-center justify-center font-serif font-extrabold text-lg text-[#0E3382] leading-none shrink-0">
                  “
                </span>
                <div className="pl-4 pr-5 py-1 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FACC15] to-[#FBBF24] shadow-xs">
                  <span className="font-display text-[13.5px] sm:text-[15px] font-extrabold text-[#0F2C73]">
                    Quote Check – Trích dẫn “đỉnh”:
                  </span>
                </div>
              </div>

              <p className="text-[12px] sm:text-[12.5px] font-bold italic text-[#0F2C73] pl-2">
                Ghi lại 1 câu khiến bạn “WOW” hoặc nhớ mãi:
              </p>

              <div className="flex flex-col min-[420px]:flex-row items-stretch min-[420px]:items-end gap-2.5 pt-0.5">
                <div className="hidden sm:block">
                  <MiniSignpostArt />
                </div>

                {/* Orange-bordered rounded Quote writing box */}
                <div className="relative flex-1 min-w-0 rounded-[20px] border-2 border-[#F59E0B] bg-white px-5 py-2 shadow-xs">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1 left-2 font-serif font-extrabold text-2xl text-[#0E3382] leading-none"
                  >
                    “
                  </span>
                  <textarea
                    id="checkin-quote-box"
                    rows={3}
                    maxLength={240}
                    disabled={startingQuiz}
                    value={favoriteQuote}
                    onChange={(e) => setFavoriteQuote(e.target.value)}
                    placeholder="Viết câu trích dẫn tâm đắc của bạn vào đây..."
                    className="passport-quote-dashed-lines w-full bg-transparent text-base sm:text-[13px] font-semibold italic text-[#0F2C73] placeholder:text-[#9AB5D8] focus:outline-none resize-none"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 right-2.5 font-serif font-extrabold text-2xl text-[#0E3382] leading-none"
                  >
                    ”
                  </span>
                </div>

                {/* Circular Royal-Navy CHECK-IN AI READING PASSPORT Stamp */}
                <div
                  aria-label="Vòng tròn đóng dấu Check-in AI Reading Passport"
                  className="self-end min-[420px]:self-auto shrink-0 w-[82px] h-[82px] sm:w-[96px] sm:h-[96px] rounded-full border-[2.5px] border-[#0E3382] bg-white/95 p-1 flex items-center justify-center shadow-xs"
                >
                  <div className="w-full h-full rounded-full border border-[#1D4ED8] flex flex-col items-center justify-center text-center px-1">
                    <span className="font-display text-[9.5px] font-extrabold text-[#0E3382] tracking-wider leading-none">
                      CHECK-IN
                    </span>
                    <svg viewBox="0 0 36 24" className="w-8 h-6 my-1" aria-hidden="true">
                      <path
                        d="M4 19 Q11 15 18 19 Q25 15 32 19 L30 5 Q24 2 18 6 Q12 2 6 5 Z"
                        fill="#EFF6FF"
                        stroke="#0E3382"
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                      <line x1="18" y1="6" x2="18" y2="19" stroke="#0E3382" strokeWidth="1.8" />
                    </svg>
                    <span className="font-display text-[6.5px] font-extrabold text-[#0E3382] tracking-tight leading-none">
                      AI READING PASSPORT
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== RIGHT PAGE: REFLECTION – CẢM NHẬN & SUY NGẪM ==================== */}
        <section
          aria-label="Trang phải: Reflection — Cảm nhận & suy ngẫm"
          className="fpt-passport-sheet relative rounded-[28px] border-[2.5px] border-[#6FB0EB] shadow-[0_16px_38px_rgba(14,74,132,0.18)] px-4 sm:px-6 pt-3 pb-10 flex flex-col justify-between overflow-hidden"
        >
          <PageBottomMeadowTrim flip />

          {/* Top Bar: Curved Crest + Tilted Golden Stamp */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="w-12 shrink-0" aria-hidden="true" />

            <div className="-mt-1">
              <CurvedPassportHeaderCrest />
            </div>

            {/* Tilted Vintage Golden Postage Stamp + Wavy Orange Lines */}
            <div className="shrink-0 flex flex-col items-end gap-0.5 pointer-events-none" aria-hidden="true">
              <div className="w-12 h-9 rounded-[4px] border-2 border-dashed border-[#F59E0B] bg-[#FFFBEB] p-0.5 rotate-8 shadow-xs">
                <svg viewBox="0 0 40 26" className="w-full h-full">
                  <rect width="40" height="26" fill="#FEF3C7" />
                  <polygon points="3,24 15,8 25,24" fill="#F59E0B" />
                  <polygon points="18,24 29,11 38,24" fill="#D97706" />
                  <circle cx="30" cy="7" r="3" fill="#FDE047" />
                </svg>
              </div>
              <svg viewBox="0 0 46 18" className="w-10 h-4">
                <path d="M2 4 Q12 0 22 4 T44 4" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M2 10 Q12 6 22 10 T44 10" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M2 16 Q12 12 22 16 T44 16" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
          </div>

          {/* Glowing Lightbulb + Flowing Script "Reflection" + Curved Golden Ribbon "Cảm nhận & suy ngẫm" */}
          <div className="relative z-10 mt-0.5 flex items-center justify-center gap-2 sm:gap-3">
            {/* Glowing Yellow Lightbulb */}
            <svg
              viewBox="0 0 58 68"
              className="w-11 h-13 sm:w-14 sm:h-16 shrink-0 -rotate-12 drop-shadow-sm"
              aria-hidden="true"
            >
              <line x1="29" y1="3" x2="29" y2="10" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
              <line x1="9" y1="12" x2="14" y2="17" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
              <line x1="49" y1="12" x2="44" y2="17" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
              <line x1="4" y1="29" x2="10" y2="29" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
              <path
                d="M29 14 C19 14 13 21 13 30 C13 37 18 41 21 47 L37 47 C40 41 45 37 45 30 C45 21 39 14 29 14 Z"
                fill="#FEF08A"
                stroke="#D97706"
                strokeWidth="2.4"
              />
              <ellipse cx="24" cy="24" rx="4.5" ry="7" fill="#FFFFFF" opacity="0.65" />
              <rect x="22" y="48" width="14" height="5" rx="2" fill="#3B82F6" stroke="#0F2C73" strokeWidth="1.6" />
              <rect x="24" y="54" width="10" height="5" rx="2" fill="#1D4ED8" stroke="#0F2C73" strokeWidth="1.6" />
            </svg>

            <div className="flex flex-col items-center">
              <h2
                style={{ fontFamily: 'var(--font-script)' }}
                className="text-4xl sm:text-[50px] text-[#0E3382] leading-none tracking-wide drop-shadow-[0_2px_0_rgba(255,255,255,0.9)]"
              >
                Reflection
              </h2>
              <div className="mt-1.5 px-5 sm:px-8 py-1 rounded-full bg-gradient-to-b from-[#FEF08A] via-[#FACC15] to-[#F59E0B] border border-[#D97706] shadow-[0_4px_12px_rgba(245,158,11,0.34)]">
                <span className="font-display text-xs sm:text-[17px] font-extrabold text-[#0E3382] whitespace-nowrap">
                  Cảm nhận &amp; suy ngẫm
                </span>
              </div>
            </div>

            {/* Stacked books with sprouting green leaves on right */}
            <svg
              viewBox="0 0 68 58"
              className="hidden sm:block w-14 h-12 shrink-0"
              aria-hidden="true"
            >
              <ellipse cx="28" cy="18" rx="11" ry="6" transform="rotate(-30 28 18)" fill="#4ADE80" stroke="#15803D" strokeWidth="1.6" />
              <ellipse cx="42" cy="18" rx="11" ry="6" transform="rotate(28 42 18)" fill="#84CC16" stroke="#15803D" strokeWidth="1.6" />
              <rect x="10" y="27" width="48" height="11" rx="4" fill="#F97316" stroke="#9A3412" strokeWidth="1.8" />
              <rect x="14" y="30" width="38" height="4" rx="1.5" fill="#FEF3C7" />
              <rect x="6" y="39" width="56" height="12" rx="4" fill="#1D4ED8" stroke="#0B2D73" strokeWidth="1.8" />
              <rect x="11" y="42" width="44" height="4" rx="1.5" fill="#EFF6FF" />
            </svg>
          </div>

          {/* Dashed Blue-Bordered Instruction Box */}
          <div className="relative z-10 mt-3 rounded-[20px] border-2 border-dashed border-[#2563EB] bg-white/95 px-4 py-2.5 flex items-center gap-3.5 shadow-xs">
            {/* Open yellow map book with orange location pin */}
            <svg viewBox="0 0 54 48" className="w-12 h-11 shrink-0" aria-hidden="true">
              <path
                d="M4 40 L18 35 L36 40 L50 35 L46 14 L34 18 L18 14 L8 18 Z"
                fill="#FEF08A"
                stroke="#B45309"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <line x1="18" y1="14" x2="18" y2="35" stroke="#D97706" strokeWidth="1.5" />
              <line x1="34" y1="18" x2="34" y2="40" stroke="#D97706" strokeWidth="1.5" />
              <path
                d="M27 3 C21 3 17 7 17 12.5 C17 19 27 28 27 28 C27 28 37 19 37 12.5 C37 7 33 3 27 3 Z"
                fill="#EA580C"
                stroke="#7C2D12"
                strokeWidth="1.8"
              />
              <circle cx="27" cy="12" r="4" fill="#FFFFFF" />
            </svg>
            <p className="text-[12px] sm:text-[13px] font-bold italic text-[#0F2C73] leading-snug">
              Mỗi trang đọc là một chuyến đi, mỗi cuốn sách mở ra một chân trời mới.
            </p>
          </div>

          {/* Large Sky-Blue Rounded Reflection Writing Area with 10–11 Dashed Blue Lines */}
          <div className="relative z-10 mt-3 flex-1 rounded-[24px] border-2 border-[#7CB4E8] bg-white/96 px-4 sm:px-5 pt-3 pb-10 flex flex-col shadow-[0_6px_18px_rgba(96,165,250,0.16)] overflow-hidden">
            {/* Subtle Reading Passport Stamp Watermark behind lines */}
            <svg
              viewBox="0 0 180 180"
              aria-hidden="true"
              className="pointer-events-none select-none w-44 h-44 absolute right-3 top-10 opacity-[0.14] -rotate-12"
            >
              <circle cx="90" cy="90" r="78" fill="none" stroke="#1D4ED8" strokeWidth="3.5" />
              <circle cx="90" cy="90" r="68" fill="none" stroke="#1D4ED8" strokeWidth="1.6" strokeDasharray="6 4" />
              <text x="90" y="50" textAnchor="middle" fill="#1D4ED8" fontSize="13.5" fontWeight="800" letterSpacing="1.6">
                AI READING
              </text>
              <text x="90" y="68" textAnchor="middle" fill="#1D4ED8" fontSize="13.5" fontWeight="800" letterSpacing="1.6">
                PASSPORT
              </text>
              <path
                d="M52 126 Q71 116 90 124 Q109 116 128 126 L122 92 Q106 85 90 93 Q74 85 58 92 Z"
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              <line x1="90" y1="93" x2="90" y2="124" stroke="#1D4ED8" strokeWidth="2.5" />
            </svg>

            <label htmlFor="reflection-lines-input" className="sr-only">
              Cảm nhận và suy ngẫm của bạn
            </label>
            <textarea
              id="reflection-lines-input"
              rows={10}
              maxLength={900}
              disabled={startingQuiz}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Viết cảm nhận, bài học và dấu ấn đáng nhớ của bạn sau khi đọc xong cuốn sách..."
              className="passport-dashed-blue-lines relative z-10 w-full flex-1 min-h-[260px] sm:min-h-[345px] bg-transparent text-base sm:text-[14px] font-semibold text-[#0F2C73] placeholder:text-[#9AB5D8] placeholder:italic focus:outline-none resize-none"
            />

            {/* Bottom Scenic Mountain + Dashed Journey Pin inside bottom edge */}
            <svg
              viewBox="0 0 360 44"
              aria-hidden="true"
              className="pointer-events-none select-none w-64 h-10 absolute left-3 bottom-1 opacity-90"
            >
              <polygon points="8,40 42,6 76,40" fill="#DBEAFE" stroke="#60A5FA" strokeWidth="2" strokeLinejoin="round" />
              <polygon points="31,17 42,6 53,17 47,20 42,16 37,20" fill="#FFFFFF" />
              <path d="M90 36 Q135 18 175 32 T260 28" fill="none" stroke="#1D4ED8" strokeWidth="2.2" strokeDasharray="6 5" />
              <path d="M168 6 C163 6 159 10 159 14.5 C159 20 168 28 168 28 C168 28 177 20 177 14.5 C177 10 173 6 168 6 Z" fill="#F97316" />
              <circle cx="168" cy="14" r="3" fill="#FFFFFF" />
            </svg>
          </div>

          {/* Earth Globe on 2 Stacked Books perched cleanly at bottom-right corner */}
          <div className="pointer-events-none absolute right-2 bottom-2 z-20">
            <GlobeOnBooksArt />
          </div>
        </section>
      </div>

      {/* ==================== INLINE VALIDATION MESSAGE + ACTION BAR BELOW THE 2 PAGES ==================== */}
      {(formError || startError) && (
        <div
          role="alert"
          className="no-print mx-auto w-full max-w-[1260px] rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-3 text-xs sm:text-sm text-rose-900 font-semibold flex items-start gap-2.5 shadow-sm"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{formError || startError}</span>
        </div>
      )}

      <div className="no-print relative z-20 mx-auto w-full max-w-[1260px] rounded-2xl bg-white/94 backdrop-blur-md border border-white shadow-[0_10px_28px_rgba(14,74,132,0.14)] px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-extrabold text-[#0F2C73] mr-1">
            {targetBookNumber ? `Ải #${targetBookNumber} (${stage.label}) · Chọn nhanh:` : 'Chọn nhanh:'}
          </span>
          {SAMPLE_BOOKS.map((item) => {
            const picked = title.trim() === item.title;
            return (
              <button
                key={item.title}
                type="button"
                disabled={startingQuiz}
                onClick={() => {
                  setTitle(item.title);
                  setAuthor(item.author);
                  setSpellSuggestion(null);
                  setSpellError(null);
                }}
                className={`px-3.5 py-2 min-h-[44px] rounded-full border text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  picked
                    ? 'bg-[#0E3382] border-[#0E3382] text-white'
                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#0F2C73] hover:bg-[#DBEAFE]'
                }`}
              >
                {item.title}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={exportingPng}
            onClick={handleExportPrintPng}
            className="flex-1 sm:flex-none justify-center px-3.5 py-2 min-h-[44px] rounded-full border border-[#7CB4E8] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#0F2C73] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
            <span>{exportingPng ? 'Đang xuất ảnh...' : 'Tải file in (PNG 16:9)'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 min-h-[44px] rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[#0F2C73] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>In sổ</span>
          </button>

          <button
            type="submit"
            disabled={startingQuiz}
            className="w-full sm:w-auto justify-center px-5 py-2.5 min-h-[48px] rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] hover:brightness-105 disabled:opacity-60 text-[#2B1700] border-2 border-[#FFFBEB] shadow-[0_6px_18px_rgba(245,158,11,0.38)] font-display text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-transform hover:scale-[1.02]"
          >
            {startingQuiz ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Đang mở Giải Mã...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-[#2B1700]" aria-hidden="true" />
                <span>CHECK · Giải Mã Sách</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
