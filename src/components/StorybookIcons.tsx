// Colorful storybook SVG icons tailored to the Reading Passport FPT Schools UI

export function HouseStoryIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <path d="M5 17 L18 6 L31 17" fill="#3B82F6" stroke="#1D4ED8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="8" y="16" width="20" height="14" rx="2.5" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="2" />
      <rect x="15" y="21" width="6" height="9" rx="1.5" fill="#F97316" stroke="#C2410C" strokeWidth="1.4" />
      <rect x="10.5" y="19" width="3.5" height="3.5" rx="0.8" fill="#60A5FA" />
      <rect x="22" y="19" width="3.5" height="3.5" rx="0.8" fill="#60A5FA" />
    </svg>
  );
}

export function PassportBookIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#0B3B96" stroke="#1D4ED8" strokeWidth="1.2" />
      {/* Mini crisp FPT 3 slanted bars replacing the star above the open book */}
      <rect x="11" y="6.2" width="14" height="6.8" rx="2.4" fill="#FFFFFF" stroke="#FACC15" strokeWidth="0.9" />
      <path d="M13.3,7.8 H15.2 L14.7,11.3 H12.8 Z" fill="#0F5CA8" />
      <path d="M16.2,7.3 H18.2 L17.6,11.8 H15.6 Z" fill="#F37021" />
      <path d="M19.2,7.8 H21.1 L20.6,11.3 H18.7 Z" fill="#00A651" />
      <path d="M22.2,8.4 H23.5 V10.8 H22.2 Z" fill="#D9480F" opacity="0" />
      {/* Golden open book & bottom bar */}
      <path d="M6.5 26.5 Q12 24 18 26.2 Q24 24 29.5 26.5 L28 16.5 Q23 14.5 18 16.8 Q13 14.5 8 16.5 Z" fill="#F59E0B" stroke="#78350F" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M8.5 24.8 Q13.2 22.8 18 24.8 Q22.8 22.8 27.5 24.8 L26.5 16.8 Q22 15 18 17 Q14 15 9.5 16.8 Z" fill="#FFFBEB" />
      <line x1="18" y1="17" x2="18" y2="25.2" stroke="#D97706" strokeWidth="1.1" />
      <rect x="13.5" y="28.8" width="9" height="2.2" rx="1.1" fill="#FACC15" />
    </svg>
  );
}

export function PassportBookFptCrest({
  size = 'md',
  className = '',
}: {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims =
    size === 'xs'
      ? 'w-16 h-16 rounded-2xl'
      : size === 'sm'
        ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-[22px]'
        : size === 'lg'
          ? 'w-24 h-24 sm:w-28 sm:h-28 lg:w-32 lg:h-32 rounded-[28px]'
          : 'w-24 h-24 sm:w-28 sm:h-28 rounded-[24px]';

  return (
    <div
      className={`relative inline-flex items-center justify-center overflow-hidden bg-gradient-to-b from-[#1557D0] via-[#0B3B96] to-[#051B54] border-2 border-[#93C5FD]/65 shadow-[0_12px_28px_rgba(3,18,48,0.52)] select-none ${dims} ${className}`}
    >
      <svg
        viewBox="0 0 512 512"
        className="w-full h-full"
        role="img"
        aria-label="AI Reading Passport - FPT Schools"
      >
        <defs>
          <linearGradient id="crestGoldLeaf" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="52%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <circle cx="256" cy="252" r="204" fill="#93C5FD" opacity="0.16" />
        <circle cx="256" cy="252" r="144" fill="#93C5FD" opacity="0.14" />

        {/* Left & Right Golden Laurel Wreath */}
        <g fill="#FACC15" stroke="#78350F" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M114,390 C84,378 68,354 74,334 C92,344 108,364 114,390 Z" />
          <path d="M90,348 C62,332 50,304 60,284 C78,296 90,320 90,348 Z" />
          <path d="M78,300 C52,280 46,248 60,228 C76,244 82,272 78,300 Z" />
          <path d="M78,250 C58,224 58,192 76,174 C88,194 88,224 78,250 Z" />
          <path d="M92,202 C78,174 86,144 106,130 C112,154 106,180 92,202 Z" />
          <path d="M398,390 C428,378 444,354 438,334 C420,344 404,364 398,390 Z" />
          <path d="M422,348 C450,332 462,304 452,284 C434,296 422,320 422,348 Z" />
          <path d="M434,300 C460,280 466,248 452,228 C436,244 430,272 434,300 Z" />
          <path d="M434,250 C454,224 454,192 436,174 C424,194 424,224 434,250 Z" />
          <path d="M420,202 C434,174 426,144 406,130 C400,154 406,180 420,202 Z" />
        </g>

        {/* Golden Open Book */}
        <path
          d="M104,376 Q178,342 256,374 Q334,342 408,376 L392,258 Q324,230 256,260 Q188,230 120,258 Z"
          fill="#F59E0B"
          stroke="#78350F"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M122,360 Q188,330 256,358 Q324,330 390,360 L376,252 Q314,226 256,254 Q198,226 136,252 Z"
          fill="#FFFBEB"
          stroke="#D97706"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="256" y1="254" x2="256" y2="362" stroke="#D97706" strokeWidth="3.5" strokeLinecap="round" />
        <g stroke="#93C5FD" strokeWidth="5" strokeLinecap="round" fill="none">
          <path d="M150,278 Q192,264 236,278" />
          <path d="M148,302 Q192,288 236,302" />
          <path d="M146,326 Q192,312 236,326" />
          <path d="M276,278 Q320,264 362,278" />
          <path d="M276,302 Q320,288 364,302" />
          <path d="M276,326 Q320,312 366,326" />
        </g>

        {/* Golden Base Pill */}
        <rect x="206" y="408" width="100" height="22" rx="11" fill="#FACC15" stroke="#78350F" strokeWidth="2.5" />

        {/* Harmonious Compact FPT Schools Crest Medallion Above the Open Book */}
        <rect x="162" y="120" width="188" height="84" rx="22" fill="#FFFFFF" stroke="url(#crestGoldLeaf)" strokeWidth="4.2" />
        <rect x="168" y="126" width="176" height="72" rx="17" fill="none" stroke="#FDE047" strokeWidth="1.5" />

        {/* FPT Three Slanted Color Blocks */}
        <g transform="translate(221, 129) scale(0.215)">
          <path d="M52,24 H116 L98,128 C94,148 76,162 56,162 H10 L28,58 C32,38 38,24 52,24 Z" fill="#0F5CA8" />
          <path d="M44,72 H92 L89,88 H56 L53,104 H82 L79,120 H50 L46,144 H32 L44,72 Z" fill="#FFFFFF" />
          <path d="M148,0 H212 L188,162 C184,182 166,196 146,196 H100 L124,34 C128,14 134,0 148,0 Z" fill="#F37021" />
          <path d="M138,72 H178 C188,72 193,80 191,92 L189,104 C187,116 179,122 168,122 H144 L140,144 H126 L138,72 Z M148,88 L146,106 H168 C173,106 175,103 176,97 C177,91 175,88 170,88 H148 Z" fill="#FFFFFF" />
          <path d="M244,24 H308 L290,128 C286,148 268,162 248,162 H202 L220,58 C224,38 230,24 244,24 Z" fill="#00A651" />
          <path d="M226,72 H292 L289,88 H264 L254,144 H240 L250,88 H223 L226,72 Z" fill="#FFFFFF" />
        </g>

        {/* Bold High-Contrast FPT SCHOOLS Text */}
        <text
          x="256"
          y="194"
          textAnchor="middle"
          fill="#D9480F"
          fontFamily="'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif"
          fontWeight="900"
          fontSize="21"
          letterSpacing="0.35"
        >
          FPT SCHOOLS
        </text>
      </svg>
    </div>
  );
}

export function HistoryCalendarIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="6" y="8" width="24" height="22" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.8" />
      <path d="M6 12 C6 9.8 7.8 8 10 8 H26 C28.2 8 30 9.8 30 12 V15 H6 Z" fill="#EF4444" />
      <rect x="11" y="5" width="3" height="6" rx="1.5" fill="#F87171" />
      <rect x="22" y="5" width="3" height="6" rx="1.5" fill="#F87171" />
      <path d="M13 22 L16.8 25.5 L23.5 18.5" fill="none" stroke="#16A34A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LibraryStackIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="6" y="22" width="24" height="7" rx="2.5" fill="#3B82F6" stroke="#1D4ED8" strokeWidth="1.6" />
      <rect x="8" y="15" width="21" height="7" rx="2.5" fill="#F43F5E" stroke="#BE123C" strokeWidth="1.6" />
      <rect x="7" y="8" width="22" height="7" rx="2.5" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.6" />
      <line x1="12" y1="11.5" x2="24" y2="11.5" stroke="#FEF9C3" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="12" y1="18.5" x2="24" y2="18.5" stroke="#FFE4E6" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="12" y1="25.5" x2="24" y2="25.5" stroke="#DBEAFE" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CheckInPinIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <ellipse cx="18" cy="29" rx="10" ry="3.5" fill="#22C55E" />
      <path
        d="M18 5 C12.5 5 8.5 9.2 8.5 14.5 C8.5 21 18 29 18 29 C18 29 27.5 21 27.5 14.5 C27.5 9.2 23.5 5 18 5 Z"
        fill="#EF4444"
        stroke="#B91C1C"
        strokeWidth="1.8"
      />
      <circle cx="18" cy="14.5" r="4" fill="#FFFFFF" />
    </svg>
  );
}

export function TrophyLaurelIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <path d="M9 11 C5 11 5 18 10 19" fill="none" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M27 11 C31 11 31 18 26 19" fill="none" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M10 8 H26 L24 19 C23.3 22.8 20.8 24.5 18 24.5 C15.2 24.5 12.7 22.8 12 19 Z" fill="#FACC15" stroke="#B45309" strokeWidth="1.8" />
      <rect x="16" y="24.5" width="4" height="3.5" fill="#F59E0B" />
      <rect x="12" y="28" width="12" height="3.5" rx="1.5" fill="#D97706" />
      <polygon points="18,12 19.3,14.8 22.3,15.2 20,17.2 20.6,20.2 18,18.7 15.4,20.2 16,17.2 13.7,15.2 16.7,14.8" fill="#FEF9C3" />
    </svg>
  );
}

export function StatBookBadge({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#D9ECFF" />
      <path d="M11 31 Q17.5 27 24 30 Q30.5 27 37 31 V16 Q30.5 13 24 16 Q17.5 13 11 16 Z" fill="#FBBF24" stroke="#D97706" strokeWidth="2" strokeLinejoin="round" />
      <path d="M13.5 28.5 Q18.5 25.5 24 28 Q29.5 25.5 34.5 28.5 V17.5 Q29.5 15 24 17.5 Q18.5 15 13.5 17.5 Z" fill="#FEF3C7" />
      <line x1="24" y1="17.5" x2="24" y2="29" stroke="#D97706" strokeWidth="1.8" />
      <path d="M11 33 Q17.5 29.5 24 32.5 Q30.5 29.5 37 33" fill="none" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function StatPodiumBadge({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#FDECC8" />
      <rect x="9" y="27" width="9" height="9" rx="1.8" fill="#F59E0B" stroke="#B45309" strokeWidth="1.5" />
      <rect x="19" y="21" width="10" height="15" rx="1.8" fill="#FBBF24" stroke="#B45309" strokeWidth="1.5" />
      <rect x="30" y="29" width="9" height="7" rx="1.8" fill="#EA580C" stroke="#9A3412" strokeWidth="1.5" />
      <polygon points="24,8 26.2,13 31.5,13.6 27.5,17 28.6,22 24,19.3 19.4,22 20.5,17 16.5,13.6 21.8,13" fill="#FACC15" stroke="#B45309" strokeWidth="1.5" />
    </svg>
  );
}

export function StatCalendarBadge({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#E6DDFD" />
      <rect x="11" y="14" width="26" height="22" rx="4" fill="#FFFFFF" stroke="#8B5CF6" strokeWidth="1.8" />
      <path d="M11 18 C11 15.8 12.8 14 15 14 H33 C35.2 14 37 15.8 37 18 V20.5 H11 Z" fill="#EC4899" />
      <rect x="16" y="10.5" width="3" height="6" rx="1.5" fill="#A855F7" />
      <rect x="29" y="10.5" width="3" height="6" rx="1.5" fill="#A855F7" />
      <polygon points="31,24 32.5,27.2 36,27.6 33.4,29.8 34,33.2 31,31.5 28,33.2 28.6,29.8 26,27.6 29.5,27.2" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.2" />
      <rect x="15" y="24" width="4" height="3.5" rx="0.8" fill="#C4B5FD" />
      <rect x="21" y="24" width="4" height="3.5" rx="0.8" fill="#C4B5FD" />
      <rect x="15" y="29.5" width="4" height="3.5" rx="0.8" fill="#C4B5FD" />
    </svg>
  );
}

export function OpenBookClockIcon({ className = 'w-14 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 52" className={className} aria-hidden="true">
      {/* Book covers */}
      <path d="M5 42 Q19 36 32 41 Q45 36 59 42 L56 46 Q44 41 32 45 Q20 41 8 46 Z" fill="#EA580C" />
      {/* Open pages */}
      <path d="M8 40 Q20 34 32 39 Q44 34 56 40 L52 24 Q42 20 32 24 Q22 20 12 24 Z" fill="#FFFDF5" stroke="#F59E0B" strokeWidth="2" strokeLinejoin="round" />
      <line x1="32" y1="24" x2="32" y2="39" stroke="#F59E0B" strokeWidth="1.8" />
      <path d="M16 28 Q22 26 28 28 M15 33 Q22 31 28 33 M36 28 Q42 26 48 28 M36 33 Q42 31 49 33" stroke="#E2C89D" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      {/* Golden clock rising above open book */}
      <circle cx="32" cy="17" r="11.5" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="3" />
      <circle cx="32" cy="17" r="8.5" fill="#FFFFFF" />
      <path d="M32 11.5 V17 L36 19.5" fill="none" stroke="#EA580C" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BookStackLargeIcon({ className = 'w-14 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 52" className={className} aria-hidden="true">
      {/* Bottom Blue Book */}
      <path d="M10 34 L36 27 L54 34 L54 42 L28 49 L10 42 Z" fill="#3B82F6" stroke="#1D4ED8" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M28 41 L52 34.5 V40.5 L28 47 Z" fill="#FEF9C3" />
      {/* Middle Pink/Red Book */}
      <path d="M11 23 L37 16 L53 23 L53 31 L27 38 L11 31 Z" fill="#EC4899" stroke="#BE185D" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M27 30 L51 23.5 V29.5 L27 36 Z" fill="#FFFBEB" />
      {/* Top Green Book */}
      <path d="M12 12 L38 5 L52 12 L52 20 L26 27 L12 20 Z" fill="#22C55E" stroke="#15803D" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M26 19 L50 12.5 V18.5 L26 25 Z" fill="#FFFDF5" />
    </svg>
  );
}

export function CheckInCalendarLargeIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 52 52" className={className} aria-hidden="true">
      <rect x="7" y="11" width="38" height="33" rx="7" fill="#FFFFFF" stroke="#E0EAFF" strokeWidth="2" />
      <path d="M7 18 C7 14.1 10.1 11 14 11 H38 C41.9 11 45 14.1 45 18 V22 H7 Z" fill="#FB7185" />
      <rect x="15" y="6.5" width="4.5" height="9" rx="2.2" fill="#FDA4AF" stroke="#E11D48" strokeWidth="1.2" />
      <rect x="32.5" y="6.5" width="4.5" height="9" rx="2.2" fill="#FDA4AF" stroke="#E11D48" strokeWidth="1.2" />
      <path d="M17 33 L23.5 39 L36 26.5" fill="none" stroke="#F97316" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MapMiniBookIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 24" className={className} aria-hidden="true">
      <path d="M3 19 Q8.5 16 14 18.5 Q19.5 16 25 19 V6 Q19.5 3.5 14 6 Q8.5 3.5 3 6 Z" fill="#60A5FA" stroke="#1D4ED8" strokeWidth="1.8" strokeLinejoin="round" />
      <line x1="14" y1="6" x2="14" y2="18.5" stroke="#1D4ED8" strokeWidth="1.6" />
    </svg>
  );
}

export function OrangeFlagIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <line x1="5" y1="3" x2="5" y2="21" stroke="#EA580C" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M6 4 H19 L16 9 L19 14 H6 Z" fill="#F97316" stroke="#EA580C" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function HandbookGuideIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      {/* Outer blue handbook cover */}
      <path
        d="M4 26 Q11 22.5 18 25.5 Q25 22.5 32 26 V10 Q25 7 18 10 Q11 7 4 10 Z"
        fill="#2563EB"
        stroke="#1E3A8A"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Warm cream open pages */}
      <path
        d="M6.5 24 Q12.2 21 18 23.8 Q23.8 21 29.5 24 V11.5 Q23.8 8.8 18 11.5 Q12.2 8.8 6.5 11.5 Z"
        fill="#FFFBEB"
        stroke="#F59E0B"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Spine fold */}
      <line x1="18" y1="11.5" x2="18" y2="25" stroke="#D97706" strokeWidth="1.6" />
      {/* Page text lines */}
      <path
        d="M9.5 15 Q12.5 14 15.5 15 M9.5 18.5 Q12.5 17.5 15.5 18.5 M20.5 15 Q23.5 14 26.5 15 M20.5 18.5 Q23.5 17.5 26.5 18.5"
        stroke="#93C5FD"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      {/* Golden guide bookmark ribbon */}
      <path
        d="M22.5 8.5 H26.5 V18 L24.5 16.2 L22.5 18 Z"
        fill="#FACC15"
        stroke="#B45309"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
