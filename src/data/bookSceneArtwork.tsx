import type { ChallengeVisualMotif, PuzzleSceneTheme } from '../types/passport';

function normalizeSceneText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function buildBookGameThemeTitle(bookTitle: string): string {
  const clean = bookTitle.trim();
  if (!clean) return 'GIẢI MÃ NHÂN VẬT – KHÁM PHÁ THẾ GIỚI SÁCH';
  return `GIẢI MÃ THẾ GIỚI ${clean.toUpperCase()}`;
}

export function inferChallengeMotif(
  bookTitle: string,
  focusKeyword = '',
  contextText = ''
): ChallengeVisualMotif {
  const bookNorm = normalizeSceneText(bookTitle);
  const targetNorm = normalizeSceneText(`${focusKeyword} ${contextText}`);

  if (bookNorm.includes('tam cam') || targetNorm.includes('tam cam')) {
    if (targetNorm.includes('ca bong') || targetNorm.includes('gieng')) return 'tam_ca_bong';
    if (targetNorm.includes('qua thi') || targetNorm.includes('cay thi') || targetNorm.includes('ba lao')) {
      return 'tam_qua_thi';
    }
    if (targetNorm.includes('but') || targetNorm.includes('phep') || targetNorm.includes('chim se')) {
      return 'tam_but';
    }
    if (targetNorm.includes('hai theu') || targetNorm.includes('le hoi') || targetNorm.includes('chiec hai')) {
      return 'tam_hai_theu';
    }
    if (/\bcam\b/.test(targetNorm) && !targetNorm.includes('tam cam')) return 'tam_cam';
    if (/\btam\b/.test(targetNorm) || targetNorm.includes('co tam') || targetNorm.includes('trau tem')) {
      return 'tam_co_tam';
    }
  }

  if (
    /(trau|dan than|nieu com|hoa hong|tui than|qua dua|hai theu|chiec luoc|do vat|bau vat|vat pham|long kinh|ngoi nha|con tau|toa tau)/.test(
      targetNorm
    )
  ) {
    return 'object';
  }
  if (/(hanh tinh|lang sen|ben nha rong|dong co|truong|tomoe|pho co|bien|sa pa|vung dat|boi canh)/.test(targetNorm)) {
    return 'place';
  }
  if (/(ban|dong hanh|de trui|de choat|chu cao|thay|co giao|me|cha)/.test(targetNorm)) {
    return 'companion';
  }
  if (/(su kien|bien co|hanh trinh|thu thach|tinh tiet|cao trao|ket cuc)/.test(targetNorm)) {
    return 'event';
  }
  if (/(thong diep|bai hoc|y nghia|chu de|nhan ai|doan ket|long dung cam)/.test(targetNorm)) {
    return 'theme';
  }
  return 'character';
}

export function inferPuzzleSceneTheme(
  title: string,
  bookThemeTag = '',
  caption = ''
): PuzzleSceneTheme {
  const text = normalizeSceneText(`${title} ${bookThemeTag} ${caption}`);

  if (text.includes('tam cam') || text.includes('qua thi') || text.includes('ca bong')) {
    return 'folktale_tamcam';
  }
  if (text.includes('thach sanh') || text.includes('dan than') || text.includes('nieu com')) {
    return 'folktale_thachsanh';
  }
  if (text.includes('cay tre') || text.includes('tram dot') || text.includes('khac nhap')) {
    return 'folktale_caytre';
  }
  if (text.includes('thanh giong') || text.includes('ngua sat') || text.includes('phu dong')) {
    return 'folktale_thanhgiong';
  }
  if (
    text.includes('co tich') ||
    text.includes('son tinh') ||
    text.includes('su tich') ||
    text.includes('chu cuoi') ||
    text.includes('so dua') ||
    text.includes('dan gian')
  ) {
    return 'folktale_vn';
  }
  if (
    text.includes('de men') ||
    text.includes('de choat') ||
    text.includes('de trui') ||
    text.includes('con trung') ||
    text.includes('dong co') ||
    text.includes('thien nhien')
  ) {
    return 'nature_insect';
  }
  if (
    text.includes('hoang tu be') ||
    text.includes('b612') ||
    text.includes('tieu hanh tinh') ||
    text.includes('vu tru') ||
    text.includes('hoa hong')
  ) {
    return 'space_prince';
  }
  if (
    text.includes('dua hau') ||
    text.includes('mai an tiem') ||
    text.includes('hai van dam') ||
    text.includes('dao hoang') ||
    text.includes('bien ca') ||
    text.includes('phieu luu') ||
    text.includes('robinson')
  ) {
    return 'adventure_sea';
  }
  if (
    text.includes('totto') ||
    text.includes('tomoe') ||
    text.includes('toa tau') ||
    text.includes('tuoi tho') ||
    text.includes('hoa vang') ||
    text.includes('kinh van hoa') ||
    text.includes('ngoi truong') ||
    text.includes('lop hoc') ||
    text.includes('cay cam ngot')
  ) {
    return 'school_childhood';
  }
  if (
    text.includes('bup sen xanh') ||
    text.includes('lang sen') ||
    text.includes('bac ho') ||
    text.includes('nguyen sinh cung') ||
    text.includes('nguyen tat thanh')
  ) {
    return 'history_hero';
  }
  if (
    text.includes('dat nuoc') ||
    text.includes('viet bac') ||
    text.includes('tay tien') ||
    text.includes('nguoi ha noi') ||
    text.includes('chiec luoc nga') ||
    text.includes('dat rung phuong nam') ||
    text.includes('tuoi tho du doi') ||
    text.includes('vo bo') ||
    text.includes('lang le sa pa') ||
    text.includes('lich su') ||
    text.includes('anh hung')
  ) {
    return 'vietnam_homeland';
  }
  if (
    text.includes('khoa hoc') ||
    text.includes('doraemon') ||
    text.includes('conan') ||
    text.includes('vu tru') ||
    text.includes('tri tue')
  ) {
    return 'science_discovery';
  }
  return 'classic_literature';
}

export function BookSceneArtwork({ theme }: { theme: PuzzleSceneTheme }) {
  switch (theme) {
    case 'folktale_tamcam':
      return (
        <svg
          viewBox="0 0 640 380"
          className="absolute inset-0 w-full h-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tcSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B1D6A" />
              <stop offset="52%" stopColor="#9D4EDD" />
              <stop offset="100%" stopColor="#FBBF24" />
            </linearGradient>
            <linearGradient id="tcPond" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
            <radialGradient id="tcMoon" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFDE7" />
              <stop offset="100%" stopColor="#FACC15" />
            </radialGradient>
          </defs>
          <rect width="640" height="380" fill="url(#tcSky)" />
          <circle cx="520" cy="82" r="42" fill="url(#tcMoon)" />
          <circle cx="520" cy="82" r="64" fill="#FDE047" opacity="0.2" />
          {/* Curved Vietnamese Village Pagoda / Palace */}
          <path d="M232 222 Q325 182 418 222 L404 238 L246 238 Z" fill="#7C2D12" />
          <rect x="262" y="236" width="126" height="44" fill="#FDE68A" />
          <rect x="312" y="250" width="26" height="30" rx="12" fill="#92400E" />
          {/* Sunlit Green Village Hill */}
          <path d="M0 268 Q180 228 380 268 Q520 288 640 252 L640 380 L0 380 Z" fill="#16A34A" />
          {/* Stone Well & Bright Blue Water with Golden Cá Bống */}
          <ellipse cx="176" cy="306" rx="102" ry="42" fill="url(#tcPond)" stroke="#FDE68A" strokeWidth="4" />
          <ellipse cx="176" cy="306" rx="76" ry="25" fill="none" stroke="#E0F2FE" strokeWidth="2" opacity="0.7" />
          <g transform="translate(132, 290)">
            <path d="M0 15 Q22 0 46 15 Q22 30 0 15 Z" fill="#FB923C" stroke="#FFFBEB" strokeWidth="2" />
            <path d="M44 15 L62 5 L58 15 L62 25 Z" fill="#F97316" />
            <circle cx="13" cy="12" r="2.5" fill="#0F172A" />
          </g>
          {/* Cây Thị Branch & Bright Golden Quả Thị */}
          <path d="M18 0 Q105 84 185 112 Q122 128 54 96 Z" fill="#15803D" />
          <circle cx="105" cy="96" r="42" fill="#166534" />
          <circle cx="164" cy="84" r="34" fill="#15803D" />
          <circle cx="132" cy="134" r="26" fill="#FACC15" stroke="#FEF9C3" strokeWidth="3" />
          <circle cx="132" cy="134" r="38" fill="#FDE047" opacity="0.28" />
          <path d="M128 106 Q134 96 142 100" stroke="#14532D" strokeWidth="3.5" fill="none" />
          {/* Gentle Tấm silhouette & Radiant Bụt halo beside the stone well */}
          <g transform="translate(328, 224)">
            <circle cx="38" cy="20" r="24" fill="#FEF08A" opacity="0.28" />
            <circle cx="38" cy="18" r="9" fill="#FDE68A" />
            <path d="M22 64 Q38 28 54 64 Z" fill="#F97316" stroke="#FEF08A" strokeWidth="2" />
            <circle cx="72" cy="14" r="14" fill="#FEF9C3" opacity="0.45" />
            <path d="M64 46 Q72 24 80 46 Z" fill="#FFFBEB" opacity="0.9" />
          </g>
          {/* Golden Embroidered Royal Slipper (Hài thêu) */}
          <g transform="translate(445, 282) rotate(-8)">
            <path
              d="M6 28 Q36 28 60 16 Q78 6 88 16 Q96 28 78 38 Q40 44 6 38 Z"
              fill="#FACC15"
              stroke="#FEF08A"
              strokeWidth="2.5"
            />
            <circle cx="68" cy="20" r="4" fill="#EF4444" />
          </g>
          <path d="M332 324 Q348 302 364 324 Q348 336 332 324 Z" fill="#F472B6" />
        </svg>
      );

    case 'folktale_thachsanh':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="tsSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="55%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#FEF3C7" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#tsSky)" />
          {/* Ancient Banyan Tree (Gốc đa) */}
          <path d="M88 310 Q96 210 82 140 L122 140 Q112 210 124 310 Z" fill="#78350F" />
          <circle cx="104" cy="112" r="68" fill="#15803D" />
          <circle cx="62" cy="132" r="42" fill="#166534" />
          <circle cx="148" cy="134" r="44" fill="#16A34A" />
          {/* Green Meadows */}
          <path d="M0 278 Q210 238 430 278 Q560 296 640 264 L640 380 L0 380 Z" fill="#16A34A" />
          {/* Magic Lute (Đàn thần) with glowing notes */}
          <g transform="translate(278, 128) rotate(-14)">
            <ellipse cx="42" cy="108" rx="34" ry="44" fill="#D97706" stroke="#FEF08A" strokeWidth="3" />
            <circle cx="42" cy="104" r="12" fill="#78350F" />
            <rect x="35" y="16" width="14" height="72" rx="5" fill="#B45309" stroke="#FEF08A" strokeWidth="2" />
            <line x1="39" y1="22" x2="39" y2="132" stroke="#FEF9C3" strokeWidth="1.5" />
            <line x1="45" y1="22" x2="45" y2="132" stroke="#FEF9C3" strokeWidth="1.5" />
          </g>
          {/* Glowing Golden Sound Waves */}
          <path d="M362 150 Q395 130 412 165" stroke="#FEF08A" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M380 128 Q425 104 445 148" stroke="#FDE047" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.7" />
          {/* Niêu Cơm Thần steaming warmly */}
          <g transform="translate(468, 250)">
            <ellipse cx="42" cy="48" rx="40" ry="26" fill="#9A3412" stroke="#FDE68A" strokeWidth="2.5" />
            <ellipse cx="42" cy="28" rx="32" ry="12" fill="#FFFFFF" />
            <path d="M28 12 Q24 -4 34 -14 M46 10 Q42 -6 52 -16" stroke="#FEF9C3" strokeWidth="3" fill="none" strokeLinecap="round" />
          </g>
        </svg>
      );

    case 'folktale_caytre':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="ctSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="65%" stopColor="#BAE6FD" />
              <stop offset="100%" stopColor="#DCFCE7" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#ctSky)" />
          <circle cx="515" cy="82" r="40" fill="#FDE047" />
          <path d="M0 280 Q210 242 440 282 Q560 300 640 268 L640 380 L0 380 Z" fill="#16A34A" />
          {/* 100-joint tall golden-green bamboo (Cây tre trăm đốt) */}
          {[285, 320, 355].map((x, idx) => (
            <g key={x}>
              <rect x={x} y={40 + idx * 14} width="16" height="260" rx="5" fill={idx === 1 ? '#22C55E' : '#15803D'} stroke="#DCFCE7" strokeWidth="1.5" />
              {[78, 115, 152, 189, 226, 263].map((y) => (
                <line key={y} x1={x - 2} y1={y} x2={x + 18} y2={y} stroke="#FEF08A" strokeWidth="3" />
              ))}
            </g>
          ))}
          <ellipse cx="268" cy="96" rx="28" ry="8" fill="#4ADE80" transform="rotate(-22 268 96)" />
          <ellipse cx="386" cy="118" rx="30" ry="9" fill="#4ADE80" transform="rotate(18 386 118)" />
          <ellipse cx="368" cy="176" rx="26" ry="8" fill="#22C55E" transform="rotate(24 368 176)" />
        </svg>
      );

    case 'folktale_thanhgiong':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="tgSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B91C1C" />
              <stop offset="55%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#tgSky)" />
          <circle cx="495" cy="96" r="54" fill="#FEF08A" opacity="0.88" />
          {/* Sóc Sơn mountain silhouette */}
          <path d="M0 290 L180 175 L340 265 L495 160 L640 280 L640 380 L0 380 Z" fill="#14532D" />
          {/* Golden Ivory Bamboo (Tre đằng ngà) */}
          <line x1="120" y1="90" x2="108" y2="330" stroke="#FACC15" strokeWidth="11" strokeLinecap="round" />
          <line x1="152" y1="115" x2="146" y2="330" stroke="#FDE047" strokeWidth="9" strokeLinecap="round" />
          <ellipse cx="144" cy="132" rx="26" ry="8" fill="#FEF08A" transform="rotate(18 144 132)" />
          {/* Heroic Flame & Iron Crest */}
          <path d="M295 256 Q340 185 385 256 Q340 232 295 256 Z" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.5" />
        </svg>
      );

    case 'folktale_vn':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="fvSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="60%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#FEF3C7" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#fvSky)" />
          <circle cx="490" cy="86" r="46" fill="#FEF08A" />
          <line x1="78" y1="40" x2="72" y2="360" stroke="#16A34A" strokeWidth="10" />
          <line x1="112" y1="70" x2="118" y2="360" stroke="#22C55E" strokeWidth="8" />
          <ellipse cx="102" cy="96" rx="22" ry="7" fill="#4ADE80" transform="rotate(-18 102 96)" />
          <ellipse cx="140" cy="135" rx="22" ry="7" fill="#4ADE80" transform="rotate(14 140 135)" />
          <path d="M0 280 Q210 240 430 284 Q560 302 640 272 L640 380 L0 380 Z" fill="#16A34A" />
          <ellipse cx="430" cy="326" rx="135" ry="30" fill="#0EA5E9" opacity="0.86" />
          <path d="M405 320 Q420 296 435 320 Q420 330 405 320 Z" fill="#F472B6" />
        </svg>
      );

    case 'nature_insect':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="niSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="62%" stopColor="#7DD3FC" />
              <stop offset="100%" stopColor="#DCFCE7" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#niSky)" />
          <circle cx="112" cy="78" r="38" fill="#FDE047" />
          <path d="M0 262 Q180 222 360 268 Q510 298 640 248 L640 380 L0 380 Z" fill="#22C55E" />
          <path d="M0 304 Q240 268 640 308 L640 380 L0 380 Z" fill="#15803D" />
          {/* Tall Grass Blades & Dewdrops */}
          <path d="M85 380 Q95 240 140 185 Q115 265 112 380 Z" fill="#4ADE80" />
          <path d="M510 380 Q500 235 445 165 Q480 255 483 380 Z" fill="#4ADE80" />
          {/* Stylized Cricket (Dế Mèn) standing proudly on sunlit mound */}
          <g transform="translate(248, 178)">
            <ellipse cx="68" cy="64" rx="46" ry="22" fill="#B45309" stroke="#FDE68A" strokeWidth="2.5" />
            <circle cx="116" cy="48" r="18" fill="#92400E" stroke="#FDE68A" strokeWidth="2" />
            <circle cx="122" cy="44" r="4" fill="#FEF08A" />
            <path d="M128 36 Q152 10 176 6" stroke="#78350F" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M122 33 Q144 6 164 -2" stroke="#78350F" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            {/* Strong hind jumping leg */}
            <path d="M56 64 L26 28 L4 78" stroke="#78350F" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <circle cx="195" cy="316" r="8" fill="#FACC15" />
          <circle cx="425" cy="322" r="9" fill="#FFF" />
          <circle cx="425" cy="322" r="4" fill="#F59E0B" />
        </svg>
      );

    case 'space_prince':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="spSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E1B4B" />
              <stop offset="55%" stopColor="#312E81" />
              <stop offset="100%" stopColor="#6366F1" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#spSky)" />
          <circle cx="110" cy="68" r="3" fill="#FEF08A" />
          <circle cx="215" cy="48" r="2.5" fill="#FFF" />
          <circle cx="495" cy="72" r="3.5" fill="#FDE047" />
          <circle cx="555" cy="140" r="2.5" fill="#BAE6FD" />
          {/* Asteroid B612 */}
          <circle cx="320" cy="336" r="144" fill="#D97706" stroke="#FDE68A" strokeWidth="3.5" />
          <ellipse cx="245" cy="252" rx="22" ry="10" fill="#92400E" />
          {/* Glass dome & glowing Rose */}
          <path d="M290 198 C290 146 350 146 350 198 Z" fill="#E0F2FE" opacity="0.28" stroke="#FFF" strokeWidth="2.5" />
          <line x1="320" y1="168" x2="320" y2="200" stroke="#22C55E" strokeWidth="3.5" />
          <circle cx="320" cy="162" r="12" fill="#EF4444" stroke="#FCA5A5" strokeWidth="2" />
          {/* Little Orange Fox */}
          <g transform="translate(382, 200)">
            <ellipse cx="26" cy="26" rx="18" ry="12" fill="#F97316" />
            <circle cx="12" cy="14" r="10" fill="#FB923C" />
            <polygon points="4,8 9,0 14,8" fill="#EA580C" />
            <polygon points="12,8 17,0 22,8" fill="#EA580C" />
            <ellipse cx="46" cy="24" rx="12" ry="6" fill="#FDBA74" />
          </g>
        </svg>
      );

    case 'adventure_sea':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="seaSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="58%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#FEF08A" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#seaSky)" />
          <circle cx="515" cy="84" r="44" fill="#FEF08A" />
          {/* Sandy Island & Palm Tree */}
          <path d="M32 265 Q165 192 310 268 Z" fill="#F59E0B" />
          <path d="M125 224 Q142 152 162 128" stroke="#78350F" strokeWidth="8" fill="none" />
          <ellipse cx="184" cy="134" rx="34" ry="10" fill="#16A34A" transform="rotate(14 184 134)" />
          <ellipse cx="142" cy="128" rx="34" ry="10" fill="#22C55E" transform="rotate(-18 142 128)" />
          {/* Watermelons on the shore */}
          <ellipse cx="185" cy="246" rx="22" ry="15" fill="#15803D" stroke="#BBF7D0" strokeWidth="2" />
          <ellipse cx="228" cy="254" rx="18" ry="13" fill="#16A34A" stroke="#BBF7D0" strokeWidth="2" />
          {/* Ocean Waves & Floating Watermelon */}
          <path d="M0 262 Q90 245 180 265 Q290 285 400 260 Q520 238 640 265 L640 380 L0 380 Z" fill="#0284C7" />
          <ellipse cx="448" cy="290" rx="26" ry="18" fill="#15803D" stroke="#DCFCE7" strokeWidth="2.5" />
          <path d="M0 306 Q120 288 260 310 Q420 332 640 296 L640 380 L0 380 Z" fill="#0369A1" />
        </svg>
      );

    case 'school_childhood':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="scSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="65%" stopColor="#BAE6FD" />
              <stop offset="100%" stopColor="#FEF9C3" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#scSky)" />
          <circle cx="115" cy="76" r="36" fill="#FDE047" />
          <path d="M0 274 Q220 234 450 278 Q560 292 640 266 L640 380 L0 380 Z" fill="#22C55E" />
          {/* Classroom Train Car (Toa tàu lớp học Tomoe) */}
          <rect x="165" y="158" width="310" height="118" rx="18" fill="#EF4444" stroke="#FEF9C3" strokeWidth="3.5" />
          <rect x="165" y="158" width="310" height="28" rx="12" fill="#FACC15" />
          {[190, 255, 320, 385].map((wx) => (
            <rect key={wx} x={wx} y="196" width="46" height="40" rx="7" fill="#E0F2FE" stroke="#FFFFFF" strokeWidth="2.5" />
          ))}
          <circle cx="220" cy="280" r="16" fill="#334155" stroke="#CBD5E1" strokeWidth="3" />
          <circle cx="420" cy="280" r="16" fill="#334155" stroke="#CBD5E1" strokeWidth="3" />
          {/* Cherry blossom petals */}
          <circle cx="115" cy="145" r="24" fill="#F9A8D4" opacity="0.85" />
          <circle cx="525" cy="135" r="26" fill="#FBCFE8" opacity="0.85" />
        </svg>
      );

    case 'history_hero':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="hhSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="55%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#hhSky)" />
          <circle cx="320" cy="118" r="56" fill="#FEF08A" opacity="0.9" />
          {/* Village thatched roof (Làng Sen) */}
          <path d="M135 225 L235 162 L335 225 Z" fill="#B45309" stroke="#FEF3C7" strokeWidth="2.5" />
          <rect x="160" y="224" width="150" height="58" fill="#FEF3C7" />
          <rect x="220" y="240" width="32" height="42" fill="#92400E" />
          {/* Green Lotus Pond & Pink/Green Lotuses */}
          <path d="M0 278 Q180 245 360 280 Q510 300 640 268 L640 380 L0 380 Z" fill="#15803D" />
          <ellipse cx="430" cy="322" rx="175" ry="38" fill="#0284C7" opacity="0.88" />
          <ellipse cx="360" cy="318" rx="28" ry="10" fill="#22C55E" />
          <path d="M342 314 Q360 280 378 314 Q360 326 342 314 Z" fill="#F472B6" stroke="#FDF2F8" strokeWidth="2" />
          <ellipse cx="480" cy="328" rx="30" ry="10" fill="#22C55E" />
          <path d="M465 322 Q480 288 495 322 Q480 332 465 322 Z" fill="#86EFAC" stroke="#DCFCE7" strokeWidth="2" />
        </svg>
      );

    case 'vietnam_homeland':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="vhSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="54%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#FEF08A" />
            </linearGradient>
            <linearGradient id="vhRiver" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#vhSky)" />
          {/* Golden Autumn Sun & Mountains */}
          <circle cx="495" cy="92" r="46" fill="#FDE047" />
          <circle cx="495" cy="92" r="68" fill="#FEF08A" opacity="0.25" />
          <path d="M0 245 Q130 165 270 232 Q390 158 525 224 Q585 198 640 232 L640 380 L0 380 Z" fill="#15803D" />
          {/* Winding Red River / Hương River */}
          <path d="M0 296 Q175 268 320 296 Q470 326 640 282 L640 380 L0 380 Z" fill="url(#vhRiver)" />
          {/* Traditional Vietnamese Red-Tile Roofs & Autumn Trees */}
          <polygon points="105,235 170,190 235,235" fill="#DC2626" stroke="#FEF3C7" strokeWidth="2.5" />
          <rect x="122" y="235" width="96" height="38" fill="#FEF3C7" />
          <polygon points="242,242 292,206 342,242" fill="#B91C1C" stroke="#FEF3C7" strokeWidth="2" />
          <rect x="254" y="242" width="76" height="30" fill="#FDE68A" />
          {/* Golden Autumn Foliage & Bamboo */}
          <circle cx="76" cy="212" r="34" fill="#F59E0B" opacity="0.92" />
          <circle cx="56" cy="232" r="24" fill="#D97706" opacity="0.9" />
          <line x1="560" y1="115" x2="550" y2="335" stroke="#16A34A" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="534" cy="144" rx="24" ry="7" fill="#4ADE80" transform="rotate(-18 534 144)" />
          <ellipse cx="578" cy="166" rx="24" ry="7" fill="#4ADE80" transform="rotate(20 578 166)" />
        </svg>
      );

    case 'science_discovery':
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="sdSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="55%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#sdSky)" />
          <circle cx="495" cy="96" r="42" fill="#F59E0B" />
          <ellipse cx="495" cy="96" rx="74" ry="16" fill="none" stroke="#FEF08A" strokeWidth="3.5" transform="rotate(-18 495 96)" />
          <circle cx="135" cy="86" r="24" fill="#38BDF8" />
          {/* Stylized Rocket */}
          <g transform="translate(275, 115) rotate(22)">
            <path d="M35 0 Q60 40 55 95 L15 95 Q10 40 35 0 Z" fill="#FFFFFF" stroke="#BAE6FD" strokeWidth="2.5" />
            <circle cx="35" cy="48" r="12" fill="#38BDF8" />
            <path d="M22 95 L35 128 L48 95 Z" fill="#F97316" />
          </g>
        </svg>
      );

    case 'classic_literature':
    default:
      return (
        <svg viewBox="0 0 640 380" className="absolute inset-0 w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="clBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="52%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
            <linearGradient id="clDesk" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B45309" />
              <stop offset="100%" stopColor="#78350F" />
            </linearGradient>
          </defs>
          <rect width="640" height="380" fill="url(#clBg)" />
          {/* Sunlit Arched Library Window */}
          <path d="M220 265 L220 112 A100 100 0 0 1 420 112 L420 265 Z" fill="#E0F2FE" opacity="0.28" stroke="#FEF08A" strokeWidth="3" />
          <circle cx="320" cy="112" r="42" fill="#FEF08A" opacity="0.88" />
          {/* Side Bookcase Silhouettes */}
          <rect x="34" y="96" width="118" height="172" rx="10" fill="#1E293B" opacity="0.48" />
          <rect x="46" y="114" width="16" height="44" rx="3" fill="#EF4444" opacity="0.72" />
          <rect x="66" y="118" width="18" height="40" rx="3" fill="#F59E0B" opacity="0.78" />
          <rect x="88" y="110" width="16" height="48" rx="3" fill="#10B981" opacity="0.75" />
          <rect x="108" y="120" width="22" height="38" rx="3" fill="#38BDF8" opacity="0.75" />
          <rect x="488" y="96" width="118" height="172" rx="10" fill="#1E293B" opacity="0.48" />
          <rect x="502" y="116" width="18" height="42" rx="3" fill="#F97316" opacity="0.76" />
          <rect x="524" y="112" width="16" height="46" rx="3" fill="#EC4899" opacity="0.74" />
          <rect x="544" y="118" width="20" height="40" rx="3" fill="#FACC15" opacity="0.78" />
          {/* Warm Wooden Reading Desk */}
          <path d="M0 262 Q320 248 640 262 L640 380 L0 380 Z" fill="url(#clDesk)" />
          {/* Stacked Books & Golden Feather Quill */}
          <rect x="86" y="246" width="96" height="20" rx="4" fill="#DC2626" stroke="#FEF3C7" strokeWidth="1.5" />
          <rect x="94" y="226" width="84" height="20" rx="4" fill="#0D9488" stroke="#CCFBF1" strokeWidth="1.5" />
          <path d="M512 248 Q530 185 556 154 Q544 198 524 250 Z" fill="#FEF08A" />
          {/* Radiant Open Storybook */}
          <g transform="translate(220, 174)">
            <path d="M12 108 Q58 84 100 104 Q142 84 188 108 L174 34 Q136 16 100 38 Q64 16 26 34 Z" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="3.5" strokeLinejoin="round" />
            <line x1="100" y1="38" x2="100" y2="104" stroke="#D97706" strokeWidth="2.5" />
            <path d="M44 54 Q68 46 86 56 M42 74 Q66 66 86 76 M114 56 Q132 46 156 54 M114 76 Q134 66 158 74" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      );
  }
}

const MOTIF_BADGE_LABELS: Record<ChallengeVisualMotif, string> = {
  tam_co_tam: 'NHÂN VẬT · CÔ TẤM',
  tam_cam: 'NHÂN VẬT · CÁM',
  tam_but: 'NHÂN VẬT · ÔNG BỤT',
  tam_ca_bong: 'NHÂN VẬT · CÁ BỐNG',
  tam_qua_thi: 'CHI TIẾT · QUẢ THỊ',
  tam_hai_theu: 'BẢO VẬT · HÀI THÊU',
  character: 'NHÂN VẬT TRONG SÁCH',
  companion: 'BẠN ĐỒNG HÀNH',
  object: 'ĐỒ VẬT & BIỂU TƯỢNG',
  event: 'TÌNH TIẾT TIÊU BIỂU',
  place: 'BỐI CẢNH & ĐỊA DANH',
  theme: 'THÔNG ĐIỆP & GIÁ TRỊ',
};

function renderMotifForegroundSvg(motif: ChallengeVisualMotif) {
  switch (motif) {
    case 'tam_co_tam':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="68" r="54" fill="#FEF3C7" opacity="0.22" />
          {/* Traditional Áo Tứ Thân & Khăn Mỏ Quạ gentle silhouette */}
          <path d="M56 122 Q70 76 90 76 Q110 76 124 122 Z" fill="#F97316" stroke="#FEF08A" strokeWidth="2.5" />
          <path d="M74 78 L90 120 L106 78 Z" fill="#FFFBEB" />
          <circle cx="90" cy="48" r="18" fill="#FDE68A" stroke="#FFF" strokeWidth="2" />
          <path d="M70 46 Q90 22 110 46 Q92 36 70 46 Z" fill="#1E293B" />
          {/* Golden bamboo basket of rice */}
          <ellipse cx="132" cy="108" rx="22" ry="12" fill="#D97706" stroke="#FDE047" strokeWidth="2" />
          <ellipse cx="132" cy="104" rx="16" ry="7" fill="#FEF9C3" />
          <circle cx="46" cy="36" r="4" fill="#FDE047" />
          <circle cx="138" cy="34" r="3" fill="#FEF08A" />
        </svg>
      );
    case 'tam_cam':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="70" r="52" fill="#F43F5E" opacity="0.18" />
          {/* Cám with woven shrimp basket (giỏ tép) */}
          <path d="M58 122 Q72 78 90 78 Q108 78 122 122 Z" fill="#BE123C" stroke="#FECDD3" strokeWidth="2.5" />
          <circle cx="90" cy="49" r="17" fill="#FDE68A" stroke="#FFF" strokeWidth="2" />
          <path d="M72 45 Q90 26 108 45 Z" fill="#0F172A" />
          {/* Basket */}
          <path d="M32 96 L58 96 L52 122 L38 122 Z" fill="#B45309" stroke="#FDE68A" strokeWidth="2" />
          <path d="M124 94 L152 94 L146 122 L130 122 Z" fill="#D97706" stroke="#FDE047" strokeWidth="2" />
          <path d="M132 94 Q141 82 150 94" stroke="#FB7185" strokeWidth="3" fill="none" />
        </svg>
      );
    case 'tam_but':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="64" r="54" fill="#FEF08A" opacity="0.3" />
          <circle cx="90" cy="64" r="38" fill="#FDE047" opacity="0.28" />
          {/* Radiant Bụt */}
          <path d="M52 124 Q70 74 90 74 Q110 74 128 124 Z" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="2.5" />
          <circle cx="90" cy="46" r="16" fill="#FDE68A" stroke="#FFF" strokeWidth="2" />
          <path d="M75 50 Q90 78 105 50 Z" fill="#F8FAFC" />
          <circle cx="90" cy="30" r="14" fill="#F8FAFC" />
          {/* Magic golden whisk/staff */}
          <line x1="132" y1="38" x2="124" y2="120" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
          <circle cx="132" cy="34" r="7" fill="#FEF08A" stroke="#F59E0B" strokeWidth="2" />
          <circle cx="44" cy="38" r="4" fill="#FEF08A" />
          <circle cx="148" cy="60" r="3.5" fill="#FDE047" />
        </svg>
      );
    case 'tam_ca_bong':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          {/* Stone well & sparkling blue water */}
          <ellipse cx="90" cy="96" rx="70" ry="30" fill="#0284C7" stroke="#FDE68A" strokeWidth="4" />
          <ellipse cx="90" cy="94" rx="54" ry="20" fill="#38BDF8" opacity="0.8" />
          {/* Golden Cá Bống leaping happily */}
          <g transform="translate(56, 56)">
            <path d="M0 24 Q24 2 52 24 Q24 46 0 24 Z" fill="#FB923C" stroke="#FFFBEB" strokeWidth="2.5" />
            <path d="M50 24 L68 11 L64 24 L68 37 Z" fill="#FACC15" />
            <circle cx="15" cy="20" r="3" fill="#0F172A" />
          </g>
          <circle cx="48" cy="40" r="3.5" fill="#FEF08A" />
          <circle cx="136" cy="44" r="4" fill="#E0F2FE" />
        </svg>
      );
    case 'tam_qua_thi':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <path d="M18 18 Q74 36 122 24" stroke="#15803D" strokeWidth="6" strokeLinecap="round" fill="none" />
          <circle cx="64" cy="24" r="18" fill="#16A34A" />
          <circle cx="114" cy="26" r="16" fill="#22C55E" />
          {/* Glowing Golden Quả Thị */}
          <circle cx="90" cy="76" r="36" fill="#FDE047" opacity="0.28" />
          <circle cx="90" cy="76" r="25" fill="#FACC15" stroke="#FFFBEB" strokeWidth="3" />
          <path d="M84 50 Q90 40 98 46" stroke="#14532D" strokeWidth="3.5" fill="none" />
          {/* Bà lão basket waiting gently below */}
          <path d="M58 112 L122 112 L114 130 L66 130 Z" fill="#B45309" stroke="#FDE68A" strokeWidth="2" />
        </svg>
      );
    case 'tam_hai_theu':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="70" r="52" fill="#FEF08A" opacity="0.25" />
          <g transform="translate(36, 46) rotate(-8)">
            <path
              d="M8 38 Q48 38 78 20 Q98 6 112 18 Q122 34 98 48 Q50 56 8 48 Z"
              fill="#FACC15"
              stroke="#FFFBEB"
              strokeWidth="3"
            />
            <circle cx="90" cy="24" r="5" fill="#EF4444" />
            <circle cx="72" cy="34" r="3.5" fill="#38BDF8" />
          </g>
          <circle cx="44" cy="34" r="4" fill="#FDE047" />
          <circle cx="140" cy="38" r="4" fill="#FEF08A" />
        </svg>
      );
    case 'object':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="70" r="48" fill="#FDE047" opacity="0.22" />
          <path d="M52 84 L90 104 L128 84 L128 52 L90 32 L52 52 Z" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="3" />
          <path d="M52 52 L90 72 L128 52" fill="none" stroke="#FEF08A" strokeWidth="2.5" />
          <line x1="90" y1="72" x2="90" y2="104" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="90" cy="52" r="9" fill="#FEF9C3" />
        </svg>
      );
    case 'place':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="132" cy="40" r="18" fill="#FDE047" opacity="0.9" />
          <path d="M22 106 L64 56 L102 96 L128 68 L158 106 Z" fill="#16A34A" stroke="#BBF7D0" strokeWidth="2.5" />
          <path d="M22 106 Q90 92 158 106 L158 124 L22 124 Z" fill="#0284C7" />
        </svg>
      );
    case 'event':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="70" r="50" fill="#38BDF8" opacity="0.2" />
          <path d="M36 96 Q68 62 104 72 Q126 78 144 46" fill="none" stroke="#FFE57F" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="42" cy="92" r="10" fill="#38BDF8" stroke="#FFF" strokeWidth="2" />
          <circle cx="94" cy="70" r="11" fill="#FACC15" stroke="#FFF" strokeWidth="2" />
          <circle cx="142" cy="46" r="12" fill="#34D399" stroke="#FFF" strokeWidth="2" />
        </svg>
      );
    case 'theme':
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="64" r="46" fill="#FDE047" opacity="0.24" />
          <path d="M40 94 Q68 82 90 92 Q112 82 140 94 L132 48 Q110 38 90 50 Q70 38 48 48 Z" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="3" />
          <line x1="90" y1="50" x2="90" y2="92" stroke="#D97706" strokeWidth="2.5" />
          <path d="M90 22 L95 34 L108 35 L98 44 L101 56 L90 50 L79 56 L82 44 L72 35 L85 34 Z" fill="#FACC15" />
        </svg>
      );
    case 'companion':
    case 'character':
    default:
      return (
        <svg viewBox="0 0 180 140" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="70" r="50" fill="#38BDF8" opacity="0.22" />
          <path d="M56 120 Q72 80 90 80 Q108 80 124 120 Z" fill="#2563EB" stroke="#BAE6FD" strokeWidth="2.5" />
          <circle cx="90" cy="54" r="20" fill="#FDE68A" stroke="#FFFFFF" strokeWidth="2.5" />
          {motif === 'companion' && (
            <circle cx="132" cy="62" r="12" fill="#34D399" stroke="#FFFFFF" strokeWidth="2" />
          )}
          <circle cx="44" cy="40" r="4" fill="#FFE57F" />
          <circle cx="138" cy="36" r="3.5" fill="#7DD3FC" />
        </svg>
      );
  }
}

export function ChallengeMotifIllustration({
  motif,
  focusKeyword,
  bookTitle,
  sceneTheme,
  caption,
  maskKeyword = false,
}: {
  motif?: ChallengeVisualMotif;
  focusKeyword?: string;
  bookTitle: string;
  sceneTheme?: PuzzleSceneTheme;
  caption?: string;
  maskKeyword?: boolean;
}) {
  const resolvedTheme = sceneTheme ?? inferPuzzleSceneTheme(bookTitle, focusKeyword, caption);
  const resolvedMotif = motif ?? inferChallengeMotif(bookTitle, focusKeyword, caption);
  const motifLabel = MOTIF_BADGE_LABELS[resolvedMotif] ?? 'CHI TIẾT TRONG SÁCH';

  return (
    <div className="relative rounded-2xl overflow-hidden border-2 border-[#FFE57F]/55 bg-[#08224E] shadow-lg">
      <div className="relative h-36 sm:h-40 w-full overflow-hidden">
        <BookSceneArtwork theme={resolvedTheme} />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#06183A]/88 via-[#0A2558]/72 to-[#06183A]/78"
        />

        <div className="relative z-10 h-full px-4 py-3 flex items-center gap-4">
          <div className="w-28 h-24 sm:w-32 sm:h-28 rounded-2xl bg-[#071D46]/80 border border-[#FFE57F]/50 shrink-0 p-1.5 shadow-inner">
            {renderMotifForegroundSvg(resolvedMotif)}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5 text-left">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-[#FFE57F] text-[#3B1702] font-mono text-[10px] font-extrabold tracking-wide">
                {motifLabel}
              </span>
              {focusKeyword && !maskKeyword && (
                <span className="px-2 py-0.5 rounded-md bg-white/18 border border-white/30 text-white font-display text-[11px] font-extrabold">
                  Từ khóa: {focusKeyword}
                </span>
              )}
              {maskKeyword && (
                <span className="px-2 py-0.5 rounded-md bg-sky-400/20 border border-sky-300/45 text-sky-100 font-mono text-[10px] font-bold">
                  Từ khóa đang ẩn
                </span>
              )}
            </div>
            <p className="text-xs sm:text-[13px] font-semibold text-white/95 leading-snug line-clamp-3">
              {caption || `Hình ảnh minh họa gắn trực tiếp với nội dung cuốn "${bookTitle}".`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

