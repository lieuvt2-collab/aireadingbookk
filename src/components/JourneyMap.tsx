import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Compass, Gamepad2, Lock, Maximize2, Sparkles, Star, X } from 'lucide-react';
import type { BookRecord, CitizenStats } from '../types/passport';
import { isBookApproved, isBookPending } from '../data/passportStore';

const SKY_ISLANDS_MAP_BG = '/src/assets/images/reading_map_islands_1796892111814.jpg';

interface JourneyMapProps {
  stats: CitizenStats;
  books: BookRecord[];
  seamless?: boolean;
  fullBleed?: boolean;
  onStartCheckIn?: (bookNum?: number) => void;
  onOpenMiniGame?: () => void;
}

interface StopCoord {
  num: number;
  x: number;
  y: number;
  stage: 1 | 2 | 3 | 4;
}

interface Point2D {
  x: number;
  y: number;
}

// Precisely curved along the front grassy rims of the 4 floating islands in reading_map_islands_1796892111814.jpg
const STOP_COORDS: StopCoord[] = [
  // Chặng 1 (Globe island — left)
  { num: 1, x: 6.8, y: 54.5, stage: 1 },
  { num: 2, x: 10.6, y: 60.5, stage: 1 },
  { num: 3, x: 15.2, y: 62.5, stage: 1 },
  { num: 4, x: 19.8, y: 60.5, stage: 1 },
  { num: 5, x: 23.6, y: 54.5, stage: 1 },
  // Chặng 2 (Book stack island — center-left)
  { num: 6, x: 29.5, y: 58.5, stage: 2 },
  { num: 7, x: 33.8, y: 64.0, stage: 2 },
  { num: 8, x: 38.4, y: 66.0, stage: 2 },
  { num: 9, x: 43.0, y: 64.0, stage: 2 },
  { num: 10, x: 47.2, y: 58.5, stage: 2 },
  // Chặng 3 (Open book & star island — center-right)
  { num: 11, x: 52.8, y: 58.0, stage: 3 },
  { num: 12, x: 57.0, y: 63.5, stage: 3 },
  { num: 13, x: 61.6, y: 65.5, stage: 3 },
  { num: 14, x: 66.2, y: 63.5, stage: 3 },
  { num: 15, x: 70.4, y: 58.0, stage: 3 },
  // Chặng 4 (Fairy tale castle island — right)
  { num: 16, x: 76.2, y: 53.5, stage: 4 },
  { num: 17, x: 80.4, y: 59.0, stage: 4 },
  { num: 18, x: 85.0, y: 61.0, stage: 4 },
  { num: 19, x: 89.6, y: 59.0, stage: 4 },
  { num: 20, x: 93.4, y: 53.5, stage: 4 },
];

const START_RUNWAY_COORD: Point2D = { x: 11.5, y: 77.5 };

const TRAIL_ANCHORS: Point2D[] = [
  START_RUNWAY_COORD,
  ...STOP_COORDS.map((s) => ({ x: s.x, y: s.y })),
];

const PLANE_FLIGHT_ANCHORS: Point2D[] = [
  { x: 11.5, y: 74.0 },
  ...STOP_COORDS.map((s) => ({ x: s.x, y: s.y - 9.4 })),
];

function sampleCatmullRom(points: Point2D[], tFloat: number): Point2D {
  const maxIdx = points.length - 1;
  const clamped = Math.max(0, Math.min(maxIdx, tFloat));
  const seg = Math.min(maxIdx - 1, Math.floor(clamped));
  const u = clamped - seg;
  const u2 = u * u;
  const u3 = u2 * u;

  const p0 = points[Math.max(0, seg - 1)];
  const p1 = points[seg];
  const p2 = points[Math.min(maxIdx, seg + 1)];
  const p3 = points[Math.min(maxIdx, seg + 2)];

  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * u +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * u +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);

  return { x, y };
}

function buildSplineSvgPath(points: Point2D[], startFloat: number, endFloat: number, samplesPerSeg = 10): string {
  const safeEnd = Math.max(startFloat, endFloat);
  if (safeEnd <= startFloat) return '';
  const totalSteps = Math.max(8, Math.ceil((safeEnd - startFloat) * samplesPerSeg));
  const cmds: string[] = [];
  for (let i = 0; i <= totalSteps; i += 1) {
    const t = startFloat + ((safeEnd - startFloat) * i) / totalSteps;
    const pt = sampleCatmullRom(points, t);
    const sx = (pt.x * 10).toFixed(1);
    const sy = (pt.y * 5.2).toFixed(1);
    cmds.push(`${i === 0 ? 'M' : 'L'} ${sx} ${sy}`);
  }
  return cmds.join(' ');
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const STAGE_BANNERS: {
  stage: 1 | 2 | 3 | 4;
  title: string;
  x: number;
  y: number;
}[] = [
  { stage: 1, title: 'Chặng 1', x: 15.2, y: 22.5 },
  { stage: 2, title: 'Chặng 2', x: 38.4, y: 28.5 },
  { stage: 3, title: 'Chặng 3', x: 61.6, y: 28.5 },
  { stage: 4, title: 'Chặng 4', x: 85.0, y: 18.5 },
];

function ReadingMapScrollBanner() {
  return (
    <div className="relative inline-flex items-center pointer-events-none select-none">
      {/* Ornate Golden Compass Medallion overlapping left edge of scroll */}
      <div className="relative z-20 -mr-5 sm:-mr-6 w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#D97706] border-[3px] border-[#92400E] shadow-[0_6px_16px_rgba(120,66,18,0.45)] flex items-center justify-center shrink-0">
        <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b from-[#FFFFFF] to-[#E0F2FE] border-2 border-[#B45309] flex items-center justify-center">
          <Compass className="w-6 h-6 sm:w-8 sm:h-8 text-[#DC2626]" aria-hidden="true" />
        </div>
      </div>

      {/* Golden Unrolled Parchment Scroll */}
      <div className="relative pl-8 pr-7 sm:pl-11 sm:pr-10 py-1.5 sm:py-2 rounded-[20px] bg-gradient-to-b from-[#FFF1A6] via-[#FBD35D] to-[#E8A328] border-[2.5px] border-[#9E5910] shadow-[0_8px_20px_rgba(92,43,7,0.34)] text-center">
        <span
          aria-hidden="true"
          className="absolute -right-3 top-1 bottom-1 w-4 rounded-r-full rounded-l-md bg-gradient-to-l from-[#B45309] via-[#F59E0B] to-[#D97706] border-2 border-[#78350F] rotate-6"
        />
        <h2 className="font-display font-extrabold text-xl sm:text-[32px] lg:text-[36px] tracking-wide text-[#0B2D73] leading-none drop-shadow-[0_1.5px_0_rgba(255,255,255,0.75)]">
          READING MAP
        </h2>
        <p className="mt-0.5 text-[10px] sm:text-[13px] font-display font-extrabold text-[#451A03] tracking-wide whitespace-nowrap">
          Khám phá – Đọc – Trưởng thành
        </p>
      </div>
    </div>
  );
}

/** Soft fluffy cloud cover blending smoothly over the static airplane printed in the background JPG */
function BottomLeftCloudCover() {
  return (
    <div
      aria-hidden="true"
      style={{ left: '0%', top: '65%', width: '23%', height: '35%' }}
      className="absolute z-[5] pointer-events-none select-none overflow-hidden"
    >
      <svg viewBox="0 0 260 190" className="w-full h-full" preserveAspectRatio="none">
        <defs>
          <radialGradient id="skyPatchGlow" cx="48%" cy="46%" r="55%">
            <stop offset="0%" stopColor="#9EDDFF" stopOpacity="0.96" />
            <stop offset="65%" stopColor="#8FD5FF" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#8FD5FF" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fluffyCloudFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#F0F8FF" />
            <stop offset="100%" stopColor="#DCEFFF" />
          </linearGradient>
        </defs>
        <ellipse cx="122" cy="82" rx="118" ry="74" fill="url(#skyPatchGlow)" />
        <g fill="url(#fluffyCloudFill)">
          <circle cx="54" cy="148" r="46" />
          <circle cx="106" cy="136" r="52" />
          <circle cx="158" cy="150" r="44" />
          <circle cx="204" cy="164" r="36" />
          <circle cx="18" cy="166" r="42" />
          <rect x="0" y="148" width="235" height="44" rx="20" />
        </g>
      </svg>
    </div>
  );
}

function StorybookAirplaneSvg({ className = 'w-20 h-14 sm:w-28 sm:h-20' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 116 74"
      className={`${className} drop-shadow-[0_12px_18px_rgba(7,38,99,0.48)]`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="planeBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#93C5FD" />
        </linearGradient>
        <linearGradient id="planeWing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="planeStripe" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="100%" stopColor="#EF4444" />
        </linearGradient>
        <linearGradient id="jetContrail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="55%" stopColor="#FEF08A" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.98" />
        </linearGradient>
      </defs>

      {/* Takeoff cloud contrail & sparkling wake behind the jet */}
      <path d="M0 46 Q14 40 29 41 L29 46 Q15 48 2 51 Z" fill="url(#jetContrail)" />
      <circle cx="8" cy="46" r="4.2" fill="#FFFFFF" opacity="0.75" className="animate-pulse" />
      <circle cx="17" cy="43" r="5.8" fill="#FFFFFF" opacity="0.9" />
      <circle cx="25" cy="45" r="4.2" fill="#FEF08A" opacity="0.88" className="animate-pulse" />

      {/* Back swept wing */}
      <path d="M62 29 L46 9 L60 9 L78 27 Z" fill="#1E40AF" stroke="#FFFFFF" strokeWidth="1.8" strokeLinejoin="round" />

      {/* Tall sporty tail fin */}
      <path d="M35 35 L27 13 L40 13 L50 31 Z" fill="url(#planeStripe)" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />

      {/* Glossy fuselage */}
      <path
        d="M30 39 C30 31, 44 27, 72 27 C93 27, 108 32, 112 38 C108 45, 92 49, 71 49 C47 49, 32 45, 30 39 Z"
        fill="url(#planeBody)"
        stroke="#0B2D73"
        strokeWidth="2.4"
      />

      {/* Belly engine pod */}
      <ellipse cx="64" cy="51" rx="8.5" ry="4" fill="#1E3A8A" stroke="#FFFFFF" strokeWidth="1.4" />
      <ellipse cx="56" cy="51" rx="2.8" ry="2.4" fill="#FACC15" className="animate-pulse" />

      {/* Vibrant orange-red stripe along side */}
      <path d="M38 41 C56 42.5, 82 42.5, 104 40" fill="none" stroke="url(#planeStripe)" strokeWidth="3.6" strokeLinecap="round" />

      {/* Cockpit windshield & bright cabin windows */}
      <path d="M89 31 C96 31, 101 33.5, 103 36.5 L88 36.5 Z" fill="#0EA5E9" stroke="#0B2D73" strokeWidth="1.5" />
      <circle cx="78" cy="35.5" r="2.7" fill="#0B2D73" />
      <circle cx="69" cy="35.5" r="2.7" fill="#0B2D73" />
      <circle cx="60" cy="35.5" r="2.7" fill="#0B2D73" />
      <circle cx="51" cy="35.5" r="2.7" fill="#0B2D73" />

      {/* Spinning nose propeller shimmer */}
      <ellipse cx="113" cy="38" rx="1.6" ry="7.5" fill="#FDE047" opacity="0.82" className="animate-pulse" />

      {/* Large front swept wing */}
      <path d="M60 42 L44 65 L60 65 L80 43 Z" fill="url(#planeWing)" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />

      {/* Wingtip golden star glint */}
      <circle cx="109" cy="37" r="2.2" fill="#FEF08A" />
    </svg>
  );
}

interface LivePlanePose {
  x: number;
  y: number;
  tiltDeg: number;
  facingLeft: boolean;
  trailProgress: number;
}

export function JourneyMap({
  stats,
  books,
  fullBleed = false,
  onStartCheckIn,
  onOpenMiniGame,
}: JourneyMapProps) {
  const [islandsFailed, setIslandsFailed] = useState(false);
  const [selectedStop, setSelectedStop] = useState<number | null>(null);
  const [lockedNoticeStop, setLockedNoticeStop] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [replayTick, setReplayTick] = useState(0);

  const approvedChronological = [...books].filter(isBookApproved).reverse();
  const pendingChronological = [...books].filter(isBookPending).reverse();
  const approvedCount = approvedChronological.length;
  const pendingCount = pendingChronological.length;
  const cappedProgress = Math.min(20, approvedCount);
  const nextBookNumber = approvedCount + pendingCount + 1;
  const miniGameUnlockedLevels = Math.min(20, approvedCount);
  const flightTargetStop =
    cappedProgress > 0 ? cappedProgress : pendingCount > 0 ? Math.min(20, pendingCount) : 0;

  const selectedBook =
    selectedStop !== null && selectedStop >= 1 && selectedStop <= approvedCount
      ? approvedChronological[selectedStop - 1]
      : null;
  const selectedPendingBook =
    selectedStop !== null &&
    selectedStop > approvedCount &&
    selectedStop <= approvedCount + pendingCount
      ? pendingChronological[selectedStop - approvedCount - 1]
      : null;

  const fullRouteSvgPath = useMemo(() => buildSplineSvgPath(TRAIL_ANCHORS, 0, 20, 12), []);

  const [planePose, setPlanePose] = useState<LivePlanePose>(() => {
    const initPt = sampleCatmullRom(PLANE_FLIGHT_ANCHORS, flightTargetStop);
    return {
      x: initPt.x,
      y: initPt.y,
      tiltDeg: -14,
      facingLeft: false,
      trailProgress: cappedProgress,
    };
  });

  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const startTime = performance.now();
    const flightDurationMs = flightTargetStop > 0 ? 1550 + flightTargetStop * 170 : 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;

      if (flightTargetStop === 0) {
        // Continuous graceful figure-8 sky flight above Start & Chặng 1 clouds so plane is visibly flying
        const w = (elapsed / 1000) * 0.85;
        const cx = 14.8;
        const cy = 67.8;
        const rx = 6.8;
        const ry = 4.6;
        const x = cx + Math.sin(w) * rx;
        const y = cy + Math.sin(w * 2) * ry - Math.cos(w) * 1.4;
        const dx = Math.cos(w) * rx * 0.85;
        const dy = (2 * Math.cos(w * 2) * ry + Math.sin(w) * 1.4) * 0.85;
        const facingLeft = dx < -0.02;
        const pitch = (Math.atan2(dy, Math.max(0.6, Math.abs(dx))) * 180) / Math.PI;
        const tiltDeg = Math.max(-24, Math.min(20, pitch));

        setPlanePose({
          x,
          y,
          tiltDeg,
          facingLeft,
          trailProgress: 0,
        });
      } else if (elapsed < flightDurationMs) {
        // Phase 1: Takeoff from Start and smooth flight along the curved sky-island route
        const tNorm = Math.min(1, elapsed / flightDurationMs);
        const progress = easeInOutCubic(tNorm) * flightTargetStop;
        const pt = sampleCatmullRom(PLANE_FLIGHT_ANCHORS, progress);
        const ahead = sampleCatmullRom(
          PLANE_FLIGHT_ANCHORS,
          Math.min(20, progress + 0.08)
        );
        const behind = sampleCatmullRom(
          PLANE_FLIGHT_ANCHORS,
          Math.max(0, progress - 0.08)
        );
        const dx = ahead.x - behind.x;
        const dy = ahead.y - behind.y;
        const facingLeft = dx < -0.03;
        const rawAngle = (Math.atan2(dy, Math.max(0.25, Math.abs(dx))) * 180) / Math.PI;
        const tiltDeg = Math.max(-28, Math.min(22, rawAngle));

        setPlanePose({
          x: pt.x,
          y: pt.y,
          tiltDeg,
          facingLeft,
          trailProgress: cappedProgress > 0 ? Math.min(cappedProgress, progress) : 0,
        });
      } else {
        // Phase 2: Smooth continuous sky patrol loop above reached milestone
        const anchor = sampleCatmullRom(PLANE_FLIGHT_ANCHORS, flightTargetStop);
        const patrolSec = (elapsed - flightDurationMs) / 1000;
        const w = patrolSec * 1.05;
        const rx = 2.0;
        const ry = 1.35;
        const x = anchor.x + Math.sin(w) * rx;
        const y = anchor.y + Math.sin(w * 2) * ry;
        const dx = Math.cos(w) * rx;
        const dy = 2 * Math.cos(w * 2) * ry;
        const facingLeft = dx < -0.02;
        const pitch = (Math.atan2(dy, Math.max(0.4, Math.abs(dx))) * 180) / Math.PI;
        const tiltDeg = Math.max(-18, Math.min(18, pitch));

        setPlanePose({
          x,
          y,
          tiltDeg,
          facingLeft,
          trailProgress: cappedProgress,
        });
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [flightTargetStop, cappedProgress, replayTick]);

  const activeGoldTrailPath = useMemo(() => {
    if (planePose.trailProgress <= 0.02) return '';
    return buildSplineSvgPath(TRAIL_ANCHORS, 0, planePose.trailProgress, 12);
  }, [planePose.trailProgress]);

  const planeBadgeText =
    cappedProgress >= 20
      ? 'Đã chinh phục mốc #20!'
      : cappedProgress > 0
        ? `Đang bay qua mốc #${cappedProgress}`
        : pendingCount > 0
          ? `Đang bay tới mốc #${Math.min(20, pendingCount)} (Chờ duyệt)`
          : 'Đang cất cánh từ Start!';

  const renderSkyIslandsStage = (isExpanded: boolean) => (
    <div className={isExpanded ? 'w-full h-full overflow-x-auto' : 'overflow-x-auto w-full'}>
      <div
        className={`relative w-full ${
          isExpanded
            ? 'min-w-[900px] h-full min-h-[540px] rounded-none'
            : fullBleed
              ? 'min-w-[780px] aspect-[16/8.2] lg:min-h-[calc(100vh-225px)] rounded-none border-y-2 border-white/85 shadow-[0_14px_38px_rgba(7,38,99,0.24)]'
              : 'min-w-[780px] aspect-[16/8.2] rounded-[24px] border-2 border-white/90 shadow-[0_14px_34px_rgba(14,74,132,0.18)]'
        } overflow-hidden bg-gradient-to-b from-[#55BAF9] via-[#8ED5FF] to-[#CBEBFF] select-none`}
      >
        {/* Crisp 4-Island Sky Background Artwork */}
        {!islandsFailed && (
          <img
            src={SKY_ISLANDS_MAP_BG}
            alt="Bản đồ hành trình đọc sách 4 chặng trên mây"
            referrerPolicy="no-referrer"
            onError={() => setIslandsFailed(true)}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              isExpanded || fullBleed ? 'object-fill' : 'object-cover object-center'
            }`}
          />
        )}

        {/* Cover static airplane baked into bottom-left corner of background JPG with soft cloud */}
        <BottomLeftCloudCover />

        {/* Top-left Mini Game Quick Portal (1 book = 1 progressive level!) */}
        {onOpenMiniGame && (
          <div className="absolute left-[2.2%] top-[3%] z-30">
            <button
              type="button"
              onClick={() => {
                setFullscreen(false);
                onOpenMiniGame();
              }}
              className={`px-3.5 py-2 rounded-2xl border-2 shadow-md inline-flex items-center gap-2 text-xs font-display font-extrabold transition-transform duration-150 hover:scale-105 cursor-pointer ${
                miniGameUnlockedLevels > 0
                  ? 'bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] border-white text-[#2B1700] shadow-[0_6px_18px_rgba(245,158,11,0.45)]'
                  : 'bg-white/90 hover:bg-white border-white text-[#0D3478]'
              }`}
            >
              {miniGameUnlockedLevels > 0 ? (
                <Gamepad2 className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
              )}
              <span className="whitespace-nowrap">
                {miniGameUnlockedLevels > 0
                  ? `Mini Game · Mức ${Math.min(5, ((miniGameUnlockedLevels - 1) % 5) + 1)}/5`
                  : 'Mini Game · Đọc 1 cuốn mở Mức 1'}
              </span>
            </button>
          </div>
        )}

        {/* Top-center Curved READING MAP Scroll with Compass */}
        <div className="absolute left-1/2 -translate-x-1/2 top-[2%] z-20">
          <ReadingMapScrollBanner />
        </div>

        {/* Top-right Expand Button */}
        {!isExpanded && (
          <div className="absolute right-[2.2%] top-[3%] z-30">
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              title="Phóng to bản đồ toàn màn hình"
              aria-label="Phóng to bản đồ 20 cuốn toàn màn hình"
              className="px-3.5 py-1.5 rounded-full bg-white/92 hover:bg-white border-2 border-white shadow-sm text-xs font-extrabold text-[#0D3478] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Toàn màn hình</span>
              <span className="font-mono tabular-nums text-[#1D4ED8]">({cappedProgress}/20)</span>
            </button>
          </div>
        )}

        {/* Smooth Curved Royal-Blue Flight Path + Illuminated Golden Completed Trail */}
        <svg
          viewBox="0 0 1000 520"
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {fullRouteSvgPath && (
            <path
              d={fullRouteSvgPath}
              fill="none"
              stroke="#1444A8"
              strokeWidth="4"
              strokeDasharray="10 8"
              strokeLinecap="round"
              opacity="0.78"
            />
          )}
          {activeGoldTrailPath && (
            <path
              d={activeGoldTrailPath}
              fill="none"
              stroke="#FACC15"
              strokeWidth="5.5"
              strokeDasharray="10 6"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.96"
            />
          )}
        </svg>

        {/* Live Flying Airplane moving smoothly along the route & cruising the sky */}
        <button
          type="button"
          onClick={() => setReplayTick((k) => k + 1)}
          title="Bấm để máy bay cất cánh bay lại dọc hành trình!"
          aria-label={planeBadgeText}
          style={{
            left: `${planePose.x.toFixed(2)}%`,
            top: `${planePose.y.toFixed(2)}%`,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30 flex flex-col items-center cursor-pointer group focus-visible:outline-none"
        >
          <span className="mb-0.5 px-3 py-0.5 rounded-full bg-[#0B2D73]/95 border border-[#FFE57F] text-[#FFE57F] font-display text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap shadow-md group-hover:scale-105 transition-transform">
            {planeBadgeText}
          </span>
          <div
            style={{
              transform: `scaleX(${planePose.facingLeft ? -1 : 1}) rotate(${planePose.tiltDeg.toFixed(1)}deg)`,
            }}
            className="will-change-transform"
          >
            <StorybookAirplaneSvg />
          </div>
        </button>

        {/* 4 Clean Royal-Blue + Golden-Trim Stage Banners (Chặng 1–4 only) */}
        {STAGE_BANNERS.map((banner) => {
          const reached = stats.stage.stage >= banner.stage && stats.totalBooks > 0;
          return (
            <div
              key={banner.stage}
              style={{ left: `${banner.x}%`, top: `${banner.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center pointer-events-none"
            >
              <div
                className={`px-5 sm:px-6 py-1 rounded-full border-2 shadow-lg whitespace-nowrap ${
                  reached
                    ? 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] border-[#FFE57F] text-white shadow-[0_6px_16px_rgba(250,204,21,0.35)]'
                    : 'bg-gradient-to-b from-[#1A56C4] to-[#0E368A] border-[#FDE047]/85 text-white'
                }`}
              >
                <span className="font-display font-extrabold text-xs sm:text-[15px] leading-tight drop-shadow-xs">
                  {banner.title}
                </span>
              </div>
            </div>
          );
        })}

        {/* Interactive Wooden "Start" Signpost next to bottom-left Airplane */}
        <button
          type="button"
          disabled={!onStartCheckIn}
          onClick={() => {
            if (!onStartCheckIn) return;
            setFullscreen(false);
            onStartCheckIn(nextBookNumber);
          }}
          title={
            onStartCheckIn
              ? `Bấm để Check-in cuốn sách số #${nextBookNumber} ngay!`
              : 'Điểm xuất phát hành trình đọc sách'
          }
          aria-label="Bắt đầu hành trình — Check-in đọc sách"
          style={{ left: '24%', top: '87%' }}
          className={`group absolute -translate-x-1/2 -translate-y-1/2 z-30 flex flex-col items-center transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
            onStartCheckIn
              ? 'cursor-pointer hover:scale-110 active:scale-95'
              : 'cursor-default'
          }`}
        >
          <div className="px-4 py-1 rounded-xl bg-gradient-to-b from-[#FDE294] to-[#D9822B] border-2 border-[#78350F] shadow-lg -rotate-3 group-hover:shadow-[0_0_0_4px_rgba(253,224,71,0.75)]">
            <span className="font-display font-extrabold text-sm sm:text-base text-[#451A03]">
              Start
            </span>
          </div>
          <div className="w-2.5 h-4 bg-[#78350F] -mt-0.5 rounded-b" />
        </button>

        {/* Golden "Finish" Ribbon over bottom-right Trophy Island */}
        <div
          style={{ left: '89.8%', top: '92.5%' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center pointer-events-none select-none"
        >
          <div className="px-4 sm:px-5 py-0.5 rounded-lg bg-gradient-to-b from-[#FFF2A8] via-[#FACC15] to-[#E59A1A] border-2 border-[#92400E] shadow-lg">
            <span className="font-display font-extrabold text-xs sm:text-base text-[#451A03] tracking-wide">
              Finish
            </span>
          </div>
          {stats.trophyProgress.cupCount > 0 && (
            <span className="mt-0.5 px-2.5 py-0.5 rounded-full bg-[#0D3478] border border-[#FFE57F]/70 text-[#FFE57F] font-mono text-[10px] font-bold shadow-xs whitespace-nowrap">
              {stats.trophyProgress.cupCount} Cúp · {stats.trophyProgress.totalStars} ★
            </span>
          )}
        </div>

        {/* 20 Interactive Bright Golden-Yellow Medallions (1–20) */}
        {STOP_COORDS.map((stop) => {
          const completed = stop.num <= approvedCount;
          const pendingApproval =
            !completed && stop.num <= approvedCount + pendingCount;
          const isNext = stop.num === nextBookNumber;
          const isSelected = selectedStop === stop.num;
          const book = completed
            ? approvedChronological[stop.num - 1]
            : pendingApproval
              ? pendingChronological[stop.num - approvedCount - 1]
              : null;

          return (
            <button
              key={stop.num}
              type="button"
              onClick={() => {
                if (completed || pendingApproval) {
                  setLockedNoticeStop(null);
                  setSelectedStop(isSelected ? null : stop.num);
                } else if (isNext && onStartCheckIn) {
                  setLockedNoticeStop(null);
                  setSelectedStop(null);
                  setFullscreen(false);
                  onStartCheckIn(stop.num);
                } else if (!completed && !pendingApproval && !isNext) {
                  setSelectedStop(null);
                  setLockedNoticeStop(stop.num);
                }
              }}
              title={
                completed && book
                  ? `Cuốn #${stop.num} (Đã phê duyệt): ${book.title} (${book.quizScorePercent}%)`
                  : pendingApproval && book
                    ? `Cuốn #${stop.num} (Chờ Admin phê duyệt): ${book.title}`
                    : isNext
                      ? `Bấm số ${stop.num} để nhảy sang giao diện Check-in ngay!`
                      : `Hoàn thành mốc #${nextBookNumber} trước để mở khóa số ${stop.num}`
              }
              aria-label={
                completed && book
                  ? `Xem dấu xác nhận cuốn số ${stop.num}: ${book.title}`
                  : pendingApproval && book
                    ? `Cuốn số ${stop.num} đang chờ Admin phê duyệt: ${book.title}`
                    : isNext
                      ? `Check-in ngay cuốn số ${stop.num}`
                      : `Ải số ${stop.num} chưa mở khóa`
              }
              style={{ left: `${stop.x}%`, top: `${stop.y}%` }}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex flex-col items-center justify-center transition-transform duration-150 ${
                completed
                  ? isSelected
                    ? 'z-30 bg-gradient-to-b from-[#22C55E] to-[#15803D] text-white border-[2.5px] border-[#FEF08A] scale-115 shadow-lg cursor-pointer ring-4 ring-emerald-300/70'
                    : 'z-20 bg-gradient-to-b from-[#34D399] to-[#16A34A] text-white border-[2.5px] border-[#FEF08A] hover:scale-110 shadow-md cursor-pointer'
                  : pendingApproval
                    ? isSelected
                      ? 'z-30 bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#2B1700] border-[2.5px] border-white scale-115 shadow-lg cursor-pointer ring-4 ring-amber-300/80'
                      : 'z-20 bg-gradient-to-b from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-[#451A03] border-[2.5px] border-white hover:scale-110 shadow-md cursor-pointer'
                    : isNext
                      ? 'z-30 bg-gradient-to-b from-[#FFF59D] via-[#FACC15] to-[#F59E0B] text-[#0B224C] border-[2.5px] border-white scale-115 hover:scale-125 shadow-[0_0_22px_rgba(250,204,21,0.98)] ring-4 ring-[#FDE047]/80 cursor-pointer'
                      : 'z-20 bg-gradient-to-b from-[#FEF9C3] via-[#FDE047] to-[#EAB308] text-[#1E293B] border-2 border-[#78350F]/65 opacity-92 hover:scale-108 cursor-pointer shadow-sm'
              }`}
            >
              {completed && (
                <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[3.4] -mb-0.5" aria-hidden="true" />
              )}
              {pendingApproval && (
                <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[2.8] -mb-0.5" aria-hidden="true" />
              )}
              <span className="font-display font-extrabold text-[13px] sm:text-[15px] leading-none tabular-nums">
                {stop.num}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <section aria-label="Bản Đồ Hành Trình Đọc Sách 4 Chặng" className="relative">
      {renderSkyIslandsStage(false)}

      {/* Selected Book Stamp Detail Popup Strip */}
      {selectedBook && selectedStop !== null && (
        <div className="mt-3 rounded-2xl bg-white/95 backdrop-blur-sm border-2 border-white shadow-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-bold text-[#16A34A] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Dấu xác nhận Mốc #{selectedStop} · Điểm AI {selectedBook.quizScorePercent}%</span>
            </p>
            <p className="font-display text-base font-bold text-[#0D3478] truncate">
              {selectedBook.title}
            </p>
            <p className="text-xs text-slate-600">
              <span>Tác giả: {selectedBook.author}</span>
              <span aria-hidden="true"> · </span>
              <span>
                Hoàn thành {new Date(selectedBook.completedAt).toLocaleDateString('vi-VN')}
              </span>
              {selectedBook.favoriteQuote && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="italic">“{selectedBook.favoriteQuote}”</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedStop(null)}
            className="px-3.5 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Pending Admin Approval Book Detail Popup Strip */}
      {selectedPendingBook && selectedStop !== null && (
        <div className="mt-3 rounded-2xl bg-amber-50/95 backdrop-blur-sm border-2 border-amber-300 shadow-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-bold text-amber-800 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Đang chờ Admin phê duyệt · Điểm AI {selectedPendingBook.quizScorePercent}%
              </span>
            </p>
            <p className="font-display text-base font-bold text-[#0D3478] truncate">
              {selectedPendingBook.title}
            </p>
            <p className="text-xs text-slate-700">
              Tác giả: {selectedPendingBook.author} · Sau khi Quản trị viên xác nhận nội dung sách hợp lệ, cuốn sách sẽ được cộng vào tổng số sách và Bảng Xếp Hạng.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedStop(null)}
            className="px-3.5 py-1.5 rounded-full border border-amber-300 bg-white text-xs font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Locked Future Stop Notice */}
      {lockedNoticeStop !== null && !selectedBook && !selectedPendingBook && (
        <div className="mt-3 rounded-2xl bg-white/95 backdrop-blur-sm border-2 border-amber-200 shadow-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="font-display text-sm font-extrabold text-[#0D3478]">
              Ải số #{lockedNoticeStop} chưa mở khóa
            </p>
            <p className="text-xs text-slate-600">
              Hãy bấm trực tiếp vào số <strong className="text-[#B45309]">#{nextBookNumber}</strong> đang phát sáng trên bản đồ để mở thẳng trang Check-in nhé!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLockedNoticeStop(null)}
            className="px-3.5 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* True 100vw x 100vh Fullscreen Reading Map Lightbox */}
      {fullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bản đồ đọc sách toàn màn hình"
          className="fixed inset-0 z-50 bg-[#0A3A96] w-screen h-screen flex flex-col"
        >
          <div className="px-4 sm:px-6 py-2.5 bg-[#08307E]/95 border-b border-sky-300/25 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Star className="w-5 h-5 fill-[#FACC15] text-[#CA8A04] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-sm sm:text-lg font-extrabold text-white truncate">
                Bản Đồ Hành Trình Đọc Sách — Reading Map ({cappedProgress}/20 cuốn)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              aria-label="Đóng xem toàn màn hình"
              className="px-3.5 py-1.5 rounded-full bg-white/95 hover:bg-white text-[#0B2D73] text-xs font-display font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Thu nhỏ</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 w-full">{renderSkyIslandsStage(true)}</div>
        </div>
      )}
    </section>
  );
}
