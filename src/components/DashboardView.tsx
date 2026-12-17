import { useState, type ComponentType } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Gamepad2,
  Heart,
  LogOut,
  Menu,
  MessageCircle,
  Pencil,
  Quote,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  PRODUCT_SLOGAN,
  type AvatarStampId,
  type BookRecord,
  type CheckInDraft,
  type CitizenProfile,
  type CitizenStats,
  type LeaderboardData,
  type LibraryLinks,
  type RecommendedBook,
  type StudentGender,
} from '../types/passport';
import {
  DEFAULT_READER_PORTRAIT,
  getDefaultPortraitForGender,
  getHeroBannerForGender,
  getMoodById,
  isBookApproved,
  isBookPending,
  isBookRejected,
  resolveCitizenGender,
} from '../data/passportStore';
import { AvatarStamp } from './AvatarStamp';
import { JourneyMap } from './JourneyMap';
import { CheckInForm } from './CheckInForm';
import { AchievementsView, STAGE_BADGES } from './AchievementsView';
import { AvatarModal } from './AvatarModal';
import { EditProfileModal } from './EditProfileModal';
import { BookWorldView } from './BookWorldView';
import { AiCompanionModal } from './AiCompanionModal';
import { MiniGameView } from './MiniGameView';
import { HandbookView } from './HandbookView';
import { LeaderboardCard } from './LeaderboardCard';
import { MusicToggleButton } from './MusicToggleButton';
import { PWAInstallButton } from './PWAInstallPrompt';
import {
  BookStackLargeIcon,
  CheckInPinIcon,
  HandbookGuideIcon,
  HistoryCalendarIcon,
  HouseStoryIcon,
  LibraryStackIcon,
  PassportBookFptCrest,
  PassportBookIcon,
  TrophyLaurelIcon,
} from './StorybookIcons';

const SIDEBAR_ROBOT_IMG = '/src/assets/images/sidebar_reading_robot_1796870870256.jpg';
const SKY_CANOPY_IMG = '/src/assets/images/sky_canopy_backdrop_1796869421279.jpg';

const NAV_3D_ICONS: Partial<Record<SidebarView, string>> = {
  home: '/src/assets/images/nav_icon_home_1796872607424.jpg',
  passport: '/src/assets/images/nav_icon_passport_1796872607580.jpg',
  history: '/src/assets/images/nav_icon_history_1796872608596.jpg',
  library: '/src/assets/images/nav_icon_library_1796872609858.jpg',
  checkin: '/src/assets/images/nav_icon_checkin_1796872610541.jpg',
  minigame: '/src/assets/images/nav_icon_minigame_1796890663011.jpg',
  achievements: '/src/assets/images/nav_icon_trophy_1796872610544.jpg',
};

interface DashboardViewProps {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
  leaderboardData: LeaderboardData;
  recommendedBooks: RecommendedBook[];
  communityBookCount: number;
  libraryLinks: LibraryLinks;
  isAdminInspect?: boolean;
  startingQuiz: boolean;
  startError: string | null;
  toastMessage: string | null;
  onStartQuiz: (draft: CheckInDraft) => Promise<void>;
  onUpdateProfile: (patch: {
    fullName?: string;
    className: string;
    schoolYear: string;
    nickname: string;
    favoriteGenre: string;
    gender?: StudentGender;
  }) => void;
  onUpdateAvatar: (payload: { avatarStamp: AvatarStampId; avatarPhoto: string | null }) => void;
  onRefreshLeaderboard?: () => void;
  onBackToAdmin?: () => void;
  onLogout: () => void;
}

type SidebarView =
  | 'home'
  | 'passport'
  | 'history'
  | 'library'
  | 'checkin'
  | 'minigame'
  | 'achievements'
  | 'ranking'
  | 'handbook';

function SidebarBrandLogo() {
  return (
    <div className="flex flex-col items-center text-center select-none relative pt-0.5">
      <div className="relative flex items-center justify-center mb-3">
        <div
          aria-hidden="true"
          className="absolute inset-0 -m-2 rounded-full bg-amber-300/20 blur-xl pointer-events-none"
        />
        <PassportBookFptCrest size="lg" />
      </div>
      <p className="font-display font-extrabold text-[17px] leading-[1.12] tracking-wide mt-0.5 bg-gradient-to-b from-[#FFF7BD] via-[#FFE066] to-[#F59E0B] bg-clip-text text-transparent drop-shadow-[0_2px_6px_rgba(3,18,48,0.65)]">
        AI READING
        <br />
        PASSPORT
      </p>
      <p className="text-[9.5px] font-display font-extrabold tracking-[0.05em] text-sky-100/95 mt-0.5 leading-tight">
        HỘ CHIẾU SÁCH THÔNG MINH
      </p>
    </div>
  );
}

function CuteCrownIcon() {
  return (
    <svg
      viewBox="0 0 40 32"
      className="w-8 h-7 drop-shadow-sm rotate-12"
      aria-hidden="true"
    >
      <path
        d="M5 24 L3 9 L13 16 L20 5 L27 16 L37 9 L35 24 Z"
        fill="#FACC15"
        stroke="#CA8A04"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="4" r="2.2" fill="#FEF08A" />
      <circle cx="3" cy="8" r="2" fill="#FEF08A" />
      <circle cx="37" cy="8" r="2" fill="#FEF08A" />
    </svg>
  );
}

function OpenBookStatTopIcon() {
  return (
    <svg viewBox="0 0 44 34" className="w-10 h-8 drop-shadow-xs" aria-hidden="true">
      <path
        d="M5 26 Q13.5 22 22 25.5 Q30.5 22 39 26 V8 Q30.5 4.5 22 8 Q13.5 4.5 5 8 Z"
        fill="#FFF7D6"
        stroke="#F59E0B"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <line x1="22" y1="8" x2="22" y2="25.5" stroke="#F59E0B" strokeWidth="2" />
      <path d="M9 13 Q14 11.5 18 13 M9 18 Q14 16.5 18 18 M26 13 Q30 11.5 35 13 M26 18 Q30 16.5 35 18" stroke="#EAB308" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path d="M4 28 Q13 24.5 22 27.8 Q31 24.5 40 28" fill="none" stroke="#EA580C" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

function CrownLaurelStatTopIcon() {
  return (
    <svg viewBox="0 0 88 46" className="w-20 h-11 drop-shadow-sm" aria-hidden="true">
      {/* Left golden laurel */}
      <path d="M24 38 C14 34, 10 22, 16 12" fill="none" stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="14" cy="28" rx="4.5" ry="2.4" transform="rotate(-35 14 28)" fill="#FBBF24" />
      <ellipse cx="12" cy="20" rx="4.5" ry="2.4" transform="rotate(-15 12 20)" fill="#FACC15" />
      <ellipse cx="18" cy="35" rx="4.5" ry="2.4" transform="rotate(-55 18 35)" fill="#F59E0B" />
      {/* Right golden laurel */}
      <path d="M64 38 C74 34, 78 22, 72 12" fill="none" stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="74" cy="28" rx="4.5" ry="2.4" transform="rotate(35 74 28)" fill="#FBBF24" />
      <ellipse cx="76" cy="20" rx="4.5" ry="2.4" transform="rotate(15 76 20)" fill="#FACC15" />
      <ellipse cx="70" cy="35" rx="4.5" ry="2.4" transform="rotate(55 70 35)" fill="#F59E0B" />
      {/* Center glossy golden crown */}
      <path
        d="M27 36 L24 16 L36 24 L44 9 L52 24 L64 16 L61 36 Z"
        fill="#FACC15"
        stroke="#CA8A04"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect x="27" y="34" width="34" height="5" rx="2.5" fill="#F59E0B" stroke="#B45309" strokeWidth="1.6" />
      <circle cx="44" cy="7.5" r="2.8" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.2" />
      <circle cx="24" cy="14" r="2.4" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.2" />
      <circle cx="64" cy="14" r="2.4" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.2" />
      <circle cx="44" cy="27" r="2.6" fill="#EA580C" />
    </svg>
  );
}

function PinkCalendarStatTopIcon() {
  return (
    <svg viewBox="0 0 42 40" className="w-9 h-9 drop-shadow-xs" aria-hidden="true">
      <rect x="5" y="9" width="32" height="26" rx="5.5" fill="#FFFFFF" stroke="#E11D48" strokeWidth="2.2" />
      <path d="M5 14.5 C5 11.5 7.5 9 10.5 9 H31.5 C34.5 9 37 11.5 37 14.5 V17.5 H5 Z" fill="#FB7185" />
      <rect x="12" y="4.5" width="3.8" height="8" rx="1.9" fill="#F43F5E" />
      <rect x="26.2" y="4.5" width="3.8" height="8" rx="1.9" fill="#F43F5E" />
      <rect x="10.5" y="21.5" width="4.5" height="4" rx="1" fill="#FBCFE8" />
      <rect x="18.8" y="21.5" width="4.5" height="4" rx="1" fill="#FBCFE8" />
      <rect x="27" y="21.5" width="4.5" height="4" rx="1" fill="#FBCFE8" />
      <rect x="10.5" y="27.8" width="4.5" height="4" rx="1" fill="#FBCFE8" />
      <rect x="18.8" y="27.8" width="4.5" height="4" rx="1" fill="#F43F5E" />
    </svg>
  );
}

export function DashboardView({
  citizen,
  stats,
  books,
  leaderboardData,
  recommendedBooks,
  communityBookCount,
  libraryLinks,
  isAdminInspect = false,
  startingQuiz,
  startError,
  toastMessage,
  onStartQuiz,
  onUpdateProfile,
  onUpdateAvatar,
  onRefreshLeaderboard,
  onBackToAdmin,
  onLogout,
}: DashboardViewProps) {
  const [activeView, setActiveView] = useState<SidebarView>('home');
  const [targetCheckInBook, setTargetCheckInBook] = useState<number | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | null>(null);
  const [robotFailed, setRobotFailed] = useState(false);
  const [canopyFailed, setCanopyFailed] = useState(false);
  const [failedNavIcons, setFailedNavIcons] = useState<Record<string, boolean>>({});
  const [statDetailModal, setStatDetailModal] = useState<'books' | 'rank' | 'lastRead' | null>(null);

  const approvedBooks = books.filter(isBookApproved);
  const pendingBooksCount = stats.pendingBooks ?? books.filter(isBookPending).length;
  const unlockedStageCount = STAGE_BADGES.filter((b) => stats.totalBooks >= b.targetBooks).length;

  const navItems: {
    id: SidebarView;
    label: string;
    subBadge?: string;
    Icon: ComponentType<{ className?: string }>;
    disabled?: boolean;
  }[] = [
    { id: 'home', label: 'Trang chủ', Icon: HouseStoryIcon },
    { id: 'passport', label: 'Hộ chiếu cá nhân', Icon: PassportBookIcon },
    { id: 'history', label: 'Lịch sử đọc sách', Icon: HistoryCalendarIcon },
    { id: 'library', label: 'Thư viện sách', Icon: LibraryStackIcon },
    {
      id: 'checkin',
      label: 'Check-in đọc sách',
      Icon: CheckInPinIcon,
      disabled: isAdminInspect,
    },
    {
      id: 'minigame',
      label: 'Mini Game',
      subBadge: stats.totalBooks > 0 ? `Mức ${Math.min(5, ((stats.totalBooks - 1) % 5) + 1)}/5` : '5 mức/chặng',
      Icon: Gamepad2,
    },
    {
      id: 'achievements',
      label: 'Thành tích & Huy hiệu',
      subBadge: unlockedStageCount > 0 ? `${unlockedStageCount}/4 huy hiệu` : undefined,
      Icon: TrophyLaurelIcon,
    },
    {
      id: 'ranking',
      label: 'Bảng xếp hạng',
      subBadge: `Hạng #${stats.overallRank}`,
      Icon: Award,
    },
    {
      id: 'handbook',
      label: 'Sổ tay hướng dẫn',
      Icon: HandbookGuideIcon,
    },
  ];

  const handleSelectNav = (id: SidebarView) => {
    if (id !== 'checkin') {
      setTargetCheckInBook(undefined);
    }
    if (id === 'ranking' || id === 'achievements') {
      onRefreshLeaderboard?.();
    }
    setActiveView(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCheckInForBook = (bookNum?: number) => {
    if (isAdminInspect) return;
    setTargetCheckInBook(bookNum ?? stats.totalBooks + 1);
    setActiveView('checkin');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const lastReadLabel = stats.lastReadAt
    ? new Date(stats.lastReadAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      })
    : 'Chưa có';

  const studentGender = resolveCitizenGender(citizen);
  const heroBannerImg = getHeroBannerForGender(studentGender);
  const avatarPhotoToShow =
    citizen.avatarPhoto && citizen.avatarPhoto !== DEFAULT_READER_PORTRAIT
      ? citizen.avatarPhoto
      : getDefaultPortraitForGender(studentGender);

  const handleQuickSwitchGender = (nextGender: StudentGender) => {
    if (nextGender === studentGender || isAdminInspect) return;
    onUpdateProfile({
      className: citizen.className,
      schoolYear: citizen.schoolYear,
      nickname: citizen.nickname,
      favoriteGenre: citizen.favoriteGenre,
      gender: nextGender,
    });
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-gradient-to-b from-[#082E78] via-[#0C429E] to-[#06225E] text-white pt-3.5 pb-3 select-none overflow-y-auto relative border-r border-sky-300/25">
      {/* Soft top starlight radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(147,197,253,0.24),transparent_72%)]"
      />

      {/* Top Logo + Royal Blue Navigation with Golden Glossy Active Pill */}
      <div className="space-y-3 relative z-10">
        <div className="px-3 flex items-center justify-between md:justify-center">
          <button
            type="button"
            onClick={() => handleSelectNav('home')}
            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300 rounded-xl transition-transform duration-150 hover:scale-[1.03]"
          >
            <SidebarBrandLogo />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-sky-100 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Điều hướng AI Reading Passport - Hộ chiếu sách thông minh" className="px-2.5 space-y-1">
          {navItems
            .filter((item) => !item.disabled)
            .map((item) => {
              const FallbackIcon = item.Icon;
              const active = activeView === item.id;
              const iconImgSrc = NAV_3D_ICONS[item.id];
              const imgFailed = Boolean(failedNavIcons[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`group w-full min-h-[44px] px-2.5 py-1.5 rounded-full flex items-center gap-2.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    active
                      ? 'bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] text-[#0B224C] border-2 border-[#FFFCE0] shadow-[0_0_20px_rgba(250,204,21,0.52),0_5px_12px_rgba(4,20,56,0.34)]'
                      : 'text-white/95 hover:bg-white/12 hover:translate-x-0.5'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full shrink-0 overflow-hidden flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${
                      active
                        ? 'bg-[#FFFDF5] ring-2 ring-white shadow-sm'
                        : 'bg-[#FFFDF5]/95 ring-1 ring-white/45 shadow-sm'
                    }`}
                  >
                    {iconImgSrc && !imgFailed ? (
                      <img
                        src={iconImgSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedNavIcons((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full h-full object-cover scale-108"
                      />
                    ) : (
                      <FallbackIcon className="w-5.5 h-5.5" />
                    )}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-display font-extrabold text-[13px] leading-tight tracking-tight whitespace-nowrap truncate">
                      {item.label}
                    </span>
                    {item.subBadge && (
                      <span
                        className={`block font-mono text-[10px] font-bold leading-tight mt-0.5 whitespace-nowrap ${
                          active ? 'text-[#5C2B07]' : 'text-[#FFE57F]'
                        }`}
                      >
                        {item.subBadge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
        </nav>
      </div>

      {/* Restored Original Bottom 3D Reading Robot Mascot + Hỏi Robot AI Trigger */}
      <div className="relative mt-2 pt-2 px-3 z-10 flex flex-col items-center">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setAiChatOpen(true);
          }}
          aria-label="Mở trợ lý Robot AI thông minh để hỏi đáp về sách"
          className="group w-full rounded-2xl bg-gradient-to-b from-[#0C3B8F]/80 via-[#092C70]/90 to-[#051B4A]/95 border border-sky-300/25 hover:border-[#FDE047]/70 px-3 pt-2 pb-2.5 flex flex-col items-center gap-1.5 shadow-[0_8px_20px_rgba(3,16,46,0.42)] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
        >
          {!robotFailed ? (
            <div className="relative w-[108px] h-[108px] -mt-1 rounded-full overflow-hidden flex items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-2 rounded-full bg-sky-300/20 blur-md group-hover:bg-amber-300/25 transition-colors"
              />
              <img
                src={SIDEBAR_ROBOT_IMG}
                alt="Trợ lý Robot AI đọc sách"
                referrerPolicy="no-referrer"
                onError={() => setRobotFailed(true)}
                className="relative w-full h-full object-cover scale-110 [mask-image:radial-gradient(circle,black_58%,transparent_96%)] transition-transform duration-200 group-hover:scale-115"
              />
            </div>
          ) : (
            <div className="py-2 flex justify-center opacity-90">
              <BookStackLargeIcon className="w-12 h-9" />
            </div>
          )}

          <span className="inline-flex items-center justify-center gap-1.5 w-full px-3.5 py-1.5 rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] group-hover:brightness-105 text-[#1B1200] border border-[#FFFBE0] text-[12px] font-display font-extrabold shadow-[0_4px_14px_rgba(250,204,21,0.45)] whitespace-nowrap">
            <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Hỏi Robot AI</span>
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#6CC4FA]">
      {/* Fixed Left Sidebar visible on tablet & desktop (>= md), 232–244px wide */}
      <aside className="hidden md:block w-[232px] lg:w-[244px] shrink-0 sticky top-0 h-screen z-30 shadow-[6px_0_26px_rgba(4,24,46,0.34)]">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer (< md) */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[244px] max-w-[84vw] h-full shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Continuous Sky Workspace with Sunlit Green Foliage Top Corners */}
      <div className="flex-1 min-w-0 relative overflow-x-clip bg-gradient-to-b from-[#6CC4FA] via-[#98D8FD] to-[#C8EAFF] flex flex-col pb-20 md:pb-0">
        {/* Overhanging sunlit green leaves canopy along top corners */}
        {!canopyFailed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-[250px] z-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_52%,transparent_100%)]"
          >
            <img
              src={SKY_CANOPY_IMG}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setCanopyFailed(true)}
              className="w-full h-[360px] object-cover object-top opacity-95"
            />
          </div>
        )}

        {/* Top-Right Floating Quản trị Admin + Đăng xuất Pills + Frosted Profile Header Card */}
        <div className="relative z-20 px-3.5 sm:px-6 pt-2.5 sm:pt-3 pb-1 space-y-2.5">
          <div className="flex justify-between md:justify-end items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu AI Reading Passport - Hộ chiếu sách thông minh"
              className="md:hidden px-3.5 min-h-[44px] rounded-full bg-white/96 border border-white shadow-sm text-[#0D3478] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Menu</span>
            </button>
            <div className="flex items-center gap-2">
              {!isAdminInspect && <PWAInstallButton variant="header-light" />}
              {isAdminInspect && onBackToAdmin ? (
                <button
                  type="button"
                  onClick={onBackToAdmin}
                  className="px-3.5 min-h-[44px] md:min-h-[34px] rounded-full bg-white/96 hover:bg-white border border-white shadow-[0_4px_12px_rgba(14,74,132,0.16)] text-[#0D3478] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                  <span>Quay lại Admin</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3.5 min-h-[44px] md:min-h-[34px] rounded-full bg-white/96 hover:bg-white border border-white shadow-[0_4px_12px_rgba(14,74,132,0.16)] text-[#0D3478] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              )}
            </div>
          </div>

          {toastMessage && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 bg-white/95 shadow-sm px-4 py-2.5 text-xs sm:text-sm text-emerald-900 font-semibold flex items-center gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Personal Passport Info Card: ONLY shown on Hộ chiếu cá nhân (NOT on Trang chủ) */}
          {activeView === 'passport' && (
            <section
              aria-label="Thông tin Hộ chiếu cá nhân"
              className="bg-white/90 backdrop-blur-md rounded-[26px] border border-white/95 shadow-[0_10px_28px_rgba(14,74,132,0.13)] px-4 sm:px-6 py-4"
            >
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
                {/* Avatar + Student Identity */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                  <div className="relative w-fit shrink-0">
                    <AvatarStamp
                      stamp={citizen.avatarStamp}
                      photoUrl={avatarPhotoToShow}
                      altName={citizen.fullName}
                      size="xl"
                    />
                    <div className="absolute -top-2.5 -right-2 pointer-events-none">
                      <CuteCrownIcon />
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                      <span className="tracking-wide">
                        <span className="text-[#EA580C]">READER</span>{' '}
                        <span className="text-[#0B224C]">FSC</span>
                      </span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono text-[#0F2F6B]">ID {citizen.citizenId}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#D8E6FB] text-[#143772] font-extrabold text-[11px]">
                        Lớp {citizen.className}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <h1 className="font-display text-2xl sm:text-[31px] font-extrabold text-[#0B224C] leading-tight truncate">
                        {citizen.fullName}
                      </h1>
                      <button
                        type="button"
                        onClick={() => setEditOpen(true)}
                        aria-label="Sửa thông tin học sinh"
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#143772] hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                        <span>
                          Biệt danh: <strong className="text-[#0B224C]">{citizen.nickname}</strong>
                        </span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">|</span>
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-3.5 h-3.5 text-[#EC4899] fill-[#F472B6]" aria-hidden="true" />
                        <span>
                          Sở thích: <strong className="text-[#0B224C]">{citizen.favoriteGenre}</strong>
                        </span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">|</span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        <span>
                          Năm học: <strong className="text-[#0B224C]">{citizen.schoolYear}</strong>
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1.5">
                      <button
                        type="button"
                        onClick={() => setAvatarOpen(true)}
                        className="px-4 py-1.5 min-h-[44px] rounded-full border border-[#B8D4F6] bg-white hover:bg-[#F0F7FF] text-[#102E63] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        <span>Thêm ảnh đại diện</span>
                      </button>

                      {/* Nam / Nữ interface & avatar switch positioned right after Avatar */}
                      <div
                        role="group"
                        aria-label="Chọn giao diện Nam hoặc Nữ"
                        className="inline-flex items-center p-1 rounded-full bg-[#EFF6FF] border border-[#B8D4F6] shadow-2xs"
                      >
                        <button
                          type="button"
                          disabled={isAdminInspect}
                          onClick={() => handleQuickSwitchGender('male')}
                          aria-pressed={studentGender === 'male'}
                          className={`px-3.5 py-1 min-h-[36px] rounded-full text-xs font-display font-extrabold transition-all whitespace-nowrap ${
                            isAdminInspect ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            studentGender === 'male'
                              ? 'bg-[#1D4ED8] text-white shadow-xs'
                              : 'text-[#0D3478] hover:bg-white/80'
                          }`}
                        >
                          Nam
                        </button>
                        <button
                          type="button"
                          disabled={isAdminInspect}
                          onClick={() => handleQuickSwitchGender('female')}
                          aria-pressed={studentGender === 'female'}
                          className={`px-3.5 py-1 min-h-[36px] rounded-full text-xs font-display font-extrabold transition-all whitespace-nowrap ${
                            isAdminInspect ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            studentGender === 'female'
                              ? 'bg-[#DB2777] text-white shadow-xs'
                              : 'text-[#0D3478] hover:bg-white/80'
                          }`}
                        >
                          Nữ
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditOpen(true)}
                        className="px-5 py-1.5 min-h-[44px] rounded-full bg-gradient-to-r from-[#2864EB] to-[#133D9C] hover:from-[#1D4ED8] hover:to-[#0F317E] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Chỉnh sửa thông tin</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right 3 Clickable Framed Storybook Stat Cards */}
                <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-4 sm:gap-3 shrink-0 pt-5 xl:pt-2 items-stretch">
                  {/* Sách đã đọc */}
                  <button
                    type="button"
                    onClick={() => setStatDetailModal('books')}
                    aria-label="Xem thông tin chi tiết Sách đã đọc"
                    className="group relative rounded-[20px] bg-gradient-to-b from-[#EDF6FF] to-[#DFF0FF] hover:from-[#E0F0FF] hover:to-[#CFE6FF] border-2 border-[#B3D8FC] hover:border-[#60A5FA] px-3 pt-6 pb-3 min-h-[84px] text-center flex flex-col items-center justify-center min-w-0 sm:min-w-[118px] shadow-[0_4px_12px_rgba(24,104,196,0.1)] hover:shadow-[0_8px_20px_rgba(24,104,196,0.2)] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                  >
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2 transition-transform duration-150 group-hover:scale-108">
                      <OpenBookStatTopIcon />
                    </div>
                    <p className="text-[11.5px] font-bold text-[#143772] leading-tight">
                      Sách đã đọc
                    </p>
                    <p className="font-display text-2xl sm:text-[28px] font-extrabold text-[#0B224C] tabular-nums leading-tight mt-0.5">
                      {stats.totalBooks}
                    </p>
                    <span className="mt-0.5 text-[10px] font-semibold text-[#1D4ED8]/85 group-hover:underline">
                      Xem chi tiết
                    </span>
                  </button>

                  {/* Thứ hạng */}
                  <button
                    type="button"
                    onClick={() => setStatDetailModal('rank')}
                    aria-label="Xem thông tin chi tiết Thứ hạng"
                    className="group relative rounded-[22px] bg-gradient-to-b from-[#FFF9DD] via-[#FFEFB2] to-[#FDE08B] hover:brightness-[1.03] border-[2.5px] border-[#F59E0B] px-3 pt-6 pb-2.5 min-h-[84px] text-center flex flex-col items-center justify-center min-w-0 sm:min-w-[136px] shadow-[0_6px_18px_rgba(245,158,11,0.28)] hover:shadow-[0_10px_24px_rgba(245,158,11,0.38)] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D97706]"
                  >
                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 transition-transform duration-150 group-hover:scale-108">
                      <CrownLaurelStatTopIcon />
                    </div>
                    <p className="text-[11.5px] font-extrabold text-[#78350F] leading-tight">
                      Thứ hạng
                    </p>
                    <div className="mt-1 flex items-center justify-center">
                      <span className="px-4 py-0.5 rounded-full bg-gradient-to-b from-[#FF8B1F] to-[#EA580C] text-white font-display text-lg sm:text-xl font-extrabold tabular-nums leading-tight shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_6px_rgba(234,88,12,0.38)]">
                        #{stats.overallRank}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[10px] font-bold text-[#92400E]/90 tabular-nums whitespace-nowrap group-hover:underline">
                      {stats.totalBooks} cuốn · Xem chi tiết
                    </p>
                  </button>

                  {/* Lần đọc gần nhất */}
                  <button
                    type="button"
                    onClick={() => setStatDetailModal('lastRead')}
                    aria-label="Xem thông tin chi tiết Lần đọc gần nhất"
                    className="group relative rounded-[20px] bg-gradient-to-b from-[#F5F1FF] to-[#EAE2FF] hover:from-[#EDE6FF] hover:to-[#DFD3FF] border-2 border-[#D2C2FA] hover:border-[#A78BFA] px-3 pt-6 pb-3 min-h-[84px] text-center flex flex-col items-center justify-center min-w-0 sm:min-w-[118px] shadow-[0_4px_12px_rgba(124,58,237,0.1)] hover:shadow-[0_8px_20px_rgba(124,58,237,0.2)] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
                  >
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2 transition-transform duration-150 group-hover:scale-108">
                      <PinkCalendarStatTopIcon />
                    </div>
                    <p className="text-[11.5px] font-bold text-[#143772] leading-tight">
                      Lần đọc gần nhất
                    </p>
                    <p className="font-display text-base sm:text-[19px] font-extrabold text-[#0B224C] tabular-nums leading-tight mt-0.5">
                      {lastReadLabel}
                    </p>
                    <span className="mt-0.5 text-[10px] font-semibold text-[#6D28D9]/85 group-hover:underline">
                      Xem chi tiết
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Home Illustrated Library Hero Banner + Frosted Reading Map OR Sub-section Workspace */}
        {activeView === 'home' ? (
          <div className="relative z-10 flex-1 w-full flex flex-col">
            {/* Illustrated Library Hero Banner with prominent App Icon Crest */}
            <section className="relative w-full min-h-[155px] sm:min-h-[240px] lg:min-h-[260px] overflow-hidden bg-gradient-to-b from-[#0A47A8] via-[#1262D1] to-[#6CC4FA] -mt-3 sm:-mt-10 pt-3 sm:pt-9 flex items-center justify-center">
              <img
                src={heroBannerImg}
                alt={
                  studentGender === 'female'
                    ? 'AI Reading Passport - Hộ chiếu sách thông minh — Giao diện bạn đọc Nữ'
                    : 'AI Reading Passport - Hộ chiếu sách thông minh — Giao diện bạn đọc Nam'
                }
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-opacity duration-300"
              />
              {/* Soft royal-blue central veil so typography pops with razor-sharp contrast */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(ellipse_44%_88%_at_50%_46%,rgba(8,52,140,0.82)_0%,rgba(12,72,175,0.45)_58%,transparent_90%)] pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute bottom-0 inset-x-0 h-6 bg-gradient-to-t from-[#6CC4FA] to-transparent pointer-events-none"
              />

              {/* Centered Embossed Title & Golden Ribbon with Book+FPT Crest */}
              <div className="relative z-10 px-4 py-3 sm:py-4 text-center flex flex-col items-center max-w-2xl">
                <div className="hidden sm:block mb-3">
                  <PassportBookFptCrest size="md" />
                </div>
                <h1 className="font-display text-xl sm:text-3xl lg:text-[38px] font-extrabold tracking-wide text-white leading-none drop-shadow-[0_4px_12px_rgba(4,22,68,0.7)]">
                  AI READING PASSPORT
                </h1>

                {/* Golden Ribbon Banner */}
                <div className="mt-1.5 px-5 sm:px-8 py-0.5 rounded-full bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#E59A1A] border-2 border-[#92400E] shadow-[0_6px_16px_rgba(4,22,68,0.4)]">
                  <span className="font-display text-[11px] sm:text-sm font-extrabold tracking-[0.08em] text-[#451A03]">
                    HỘ CHIẾU SÁCH THÔNG MINH
                  </span>
                </div>

                <p className="mt-1.5 text-[11.5px] sm:text-sm font-display font-bold text-white drop-shadow-[0_2px_6px_rgba(4,22,68,0.7)]">
                  {PRODUCT_SLOGAN}
                </p>
              </div>
            </section>

            {/* Full-Screen Edge-to-Edge Reading Map */}
            <div className="relative z-20 w-full pb-8">
              <JourneyMap
                stats={stats}
                books={books}
                seamless
                fullBleed
                onStartCheckIn={isAdminInspect ? undefined : handleOpenCheckInForBook}
                onOpenMiniGame={() => handleSelectNav('minigame')}
              />
              <div className="mt-3 px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2.5">
                {pendingBooksCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => handleSelectNav('history')}
                    className="px-4 py-1.5 rounded-full bg-amber-50/95 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>
                      Có {pendingBooksCount} cuốn đang chờ Admin phê duyệt · Xem Lịch sử
                    </span>
                  </button>
                ) : (
                  <span />
                )}
                <MusicToggleButton variant="inline" />
              </div>
            </div>

            {/* Sunlit rolling green meadow horizon at bottom edge matching storybook reference */}
            <div
              aria-hidden="true"
              className="pointer-events-none mt-auto relative z-10 w-full h-14 sm:h-16 overflow-hidden -mt-8"
            >
              <svg
                viewBox="0 0 1440 120"
                preserveAspectRatio="none"
                className="w-full h-full block"
              >
                <defs>
                  <linearGradient id="meadowBack" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#84CC16" />
                    <stop offset="100%" stopColor="#16A34A" />
                  </linearGradient>
                  <linearGradient id="meadowFront" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A3E635" />
                    <stop offset="55%" stopColor="#4ADE80" />
                    <stop offset="100%" stopColor="#15803D" />
                  </linearGradient>
                </defs>
                <path
                  d="M0,78 C240,18 460,26 720,70 C980,114 1210,16 1440,56 L1440,120 L0,120 Z"
                  fill="url(#meadowBack)"
                  opacity="0.88"
                />
                <path
                  d="M0,96 C280,52 540,110 860,72 C1120,42 1280,68 1440,48 L1440,120 L0,120 Z"
                  fill="url(#meadowFront)"
                />
              </svg>
            </div>
          </div>
        ) : (
          <div className="relative z-20 flex-1 w-full px-3 sm:px-5 py-4 space-y-4">
            {activeView === 'passport' && (
              <div className="space-y-4">
                <div>
                  <JourneyMap
                    stats={stats}
                    books={books}
                    seamless={false}
                    onStartCheckIn={isAdminInspect ? undefined : handleOpenCheckInForBook}
                    onOpenMiniGame={() => handleSelectNav('minigame')}
                  />
                  <div className="mt-3 flex justify-center sm:justify-end">
                    <MusicToggleButton variant="inline" />
                  </div>
                </div>

                <section className="bg-white/95 rounded-[24px] border border-[#DCEBFA] shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      {
                        label: 'Tổng sách xác nhận',
                        value: `${stats.totalBooks} cuốn`,
                        sub:
                          stats.trophyProgress.cupCount > 0
                            ? `${stats.trophyProgress.cupCount} Cúp Vàng · ${stats.trophyProgress.totalStars} ★`
                            : 'Mốc Cúp Vàng #1: 20 cuốn',
                      },
                      { label: 'Thứ hạng hiện tại', value: `#${stats.overallRank}`, sub: 'Xếp hạng theo số sách đã đọc' },
                      { label: 'Điểm check AI TB', value: `${stats.avgQuizScore}%`, sub: `Ngưỡng hiện tại: ${stats.stage.passThresholdPercent}%` },
                      {
                        label: 'Cúp Vàng & Sao',
                        value:
                          stats.trophyProgress.cupCount > 0
                            ? `${stats.trophyProgress.cupCount} Cúp · ${stats.trophyProgress.totalStars} ★`
                            : `${stats.totalBooks}/20 cuốn`,
                        sub: stats.trophyProgress.nextRewardText,
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-2xl border border-[#E2EEFB] bg-[#F8FBFF] p-4 space-y-1"
                      >
                        <p className="text-xs text-slate-600">{item.label}</p>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-[#143772] tabular-nums">
                          {item.value}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* 4-Stage Collectible Badges Ribbon pinned on Personal Passport */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="font-display text-sm sm:text-base font-extrabold text-[#143772]">
                        Huy hiệu 4 chặng trên Hộ chiếu ({unlockedStageCount}/4)
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Hoàn thành từng mốc 5, 10, 15, 20 cuốn sách để mở khóa trọn bộ 4 huy hiệu và tích lũy Cúp Vàng.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      {STAGE_BADGES.map((badge) => {
                        const unlocked = stats.totalBooks >= badge.targetBooks;
                        return (
                          <button
                            key={badge.stage}
                            type="button"
                            onClick={() => handleSelectNav('achievements')}
                            title={`${badge.badgeTitle} (${unlocked ? 'Đã đạt' : `Mốc ${badge.targetBooks} cuốn`})`}
                            className="group flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span
                              className={`w-14 h-14 rounded-full p-0.5 transition-transform duration-150 group-hover:scale-108 overflow-hidden ${
                                unlocked
                                  ? 'bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#D97706] shadow-md'
                                  : 'bg-slate-200'
                              }`}
                            >
                              <span className="block w-full h-full rounded-full overflow-hidden">
                                <img
                                  src={badge.imageUrl}
                                  alt={badge.badgeTitle}
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full object-cover scale-[1.18] ${
                                    unlocked ? '' : 'grayscale opacity-40'
                                  }`}
                                />
                              </span>
                            </span>
                            <span
                              className={`text-[10.5px] font-display font-bold ${
                                unlocked ? 'text-[#B45309]' : 'text-slate-400'
                              }`}
                            >
                              {badge.badgeTitle}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleSelectNav('achievements')}
                        className="ml-1 px-3.5 py-2 rounded-full bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        Xem tủ huy hiệu
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )}

          {activeView === 'checkin' && !isAdminInspect && (
            <CheckInForm
              stage={stats.stage}
              targetBookNumber={targetCheckInBook ?? stats.totalBooks + 1}
              startingQuiz={startingQuiz}
              startError={startError}
              onStartQuiz={onStartQuiz}
            />
          )}

          {activeView === 'minigame' && (
            <MiniGameView
              citizen={citizen}
              stats={stats}
              books={books}
              isAdminInspect={isAdminInspect}
              onGoToCheckIn={handleOpenCheckInForBook}
            />
          )}

          {activeView === 'history' && (
            <section className="bg-white/96 rounded-[24px] border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5">
              <div className="pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#143772]">
                    Lịch sử đọc sách & Dấu xác nhận AI
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                    Ghi nhận thời gian hoàn thành, cảm xúc, trích dẫn tâm đắc và điểm xác nhận đọc hiểu.
                  </p>
                </div>
                {!isAdminInspect && (
                  <button
                    type="button"
                    onClick={() => handleSelectNav('checkin')}
                    className="px-4 py-2 min-h-[40px] rounded-full bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold hover:bg-[#153A75] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Đi tới CHECK IN
                  </button>
                )}
              </div>

              {books.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <BookOpen className="w-10 h-10 text-[#93C5FD] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-bold text-[#143772]">
                    Bạn chưa có lịch sử đọc sách nào được xác nhận.
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    Hãy chọn một cuốn sách yêu thích, đọc thật kỹ và bấm nút CHECK IN để cất cánh trên bản đồ đọc sách nhé!
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {books.map((book) => {
                    const mood = getMoodById(book.moodId);
                    const avgStars = (
                      (book.contentRating + book.engagingRating + book.valueRating) /
                      3
                    ).toFixed(1);
                    return (
                      <article
                        key={book.id}
                        className="py-5 first:pt-1 last:pb-1 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
                      >
                        <div className="lg:col-span-8 space-y-2">
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#143772]">
                              {book.title}
                            </h3>
                            <p className="text-xs text-slate-600">
                              <span>{book.author}</span>
                              <span aria-hidden="true"> · </span>
                              <span>Cảm xúc: {mood.label}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">
                                {new Date(book.completedAt).toLocaleDateString('vi-VN')}
                              </span>
                            </p>
                          </div>

                          {book.favoriteQuote && (
                            <p className="text-xs sm:text-sm italic text-slate-700 flex items-start gap-2">
                              <Quote
                                className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>“{book.favoriteQuote}”</span>
                            </p>
                          )}

                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                            {book.reflection}
                          </p>

                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            Đánh giá TB {avgStars}/5 ★ · Nội dung {book.contentRating}/5 · Cuốn hút{' '}
                            {book.engagingRating}/5 · Giá trị {book.valueRating}/5
                          </p>
                        </div>

                        <div
                          className={`lg:col-span-4 rounded-2xl border p-4 space-y-1.5 ${
                            isBookPending(book)
                              ? 'border-amber-300 bg-amber-50/85'
                              : isBookRejected(book)
                                ? 'border-rose-300 bg-rose-50/85'
                                : 'border-[#DCEBFA] bg-[#F8FBFF]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {isBookPending(book) ? (
                              <span className="font-mono text-[11px] font-bold text-amber-800 inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>CHỜ ADMIN PHÊ DUYỆT</span>
                              </span>
                            ) : isBookRejected(book) ? (
                              <span className="font-mono text-[11px] font-bold text-rose-700 inline-flex items-center gap-1">
                                <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>CHƯA ĐƯỢC DUYỆT</span>
                              </span>
                            ) : (
                              <span className="font-mono text-[11px] font-bold text-emerald-700">
                                ✓ ĐÃ PHÊ DUYỆT · {book.aiStampTitle}
                              </span>
                            )}
                            <span className="font-mono text-sm font-bold text-[#1D4ED8] tabular-nums">
                              {book.quizScorePercent}%
                            </span>
                          </div>
                          {isBookPending(book) ? (
                            <p className="text-xs text-amber-900 leading-relaxed">
                              Bạn đã vượt qua thử thách AI. Sách sẽ được cộng vào Reading Map và Top 5 ngay sau khi Quản trị viên phê duyệt.
                            </p>
                          ) : isBookRejected(book) ? (
                            <p className="text-xs text-rose-800 leading-relaxed">
                              {book.reviewNote?.trim()
                                ? `Lý do từ Admin: ${book.reviewNote}`
                                : 'Bản ghi này chưa đủ điều kiện công nhận (chưa được tính vào số lượng sách).'}
                            </p>
                          ) : (
                            <>
                              <p className="text-xs font-bold text-slate-900">
                                {book.aiFeedbackTitle}
                              </p>
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {book.aiEncouragement}
                              </p>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeView === 'library' && (
            <BookWorldView
              citizen={citizen}
              readBooks={books}
              libraryLinks={libraryLinks}
              recommendedBooks={recommendedBooks}
              communityBookCount={communityBookCount}
              isAdminInspect={isAdminInspect}
              onGoToCheckIn={() => handleSelectNav('checkin')}
              onAskAiAboutBook={(prompt) => {
                setAiInitialPrompt(prompt);
                setAiChatOpen(true);
              }}
            />
          )}

          {activeView === 'achievements' && (
            <AchievementsView
              citizen={citizen}
              stats={stats}
              books={books}
              leaderboardData={leaderboardData}
              isAdminInspect={isAdminInspect}
              onGoToCheckIn={handleOpenCheckInForBook}
            />
          )}

          {activeView === 'ranking' && (
            <div className="space-y-4">
              <section className="rounded-[24px] bg-gradient-to-r from-[#0A3A96] via-[#1353BD] to-[#1D4ED8] text-white p-5 sm:p-6 shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-mono text-[11px] font-bold text-[#FFE57F] tracking-wider">
                      BẢNG VÀNG READER FSC
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                      Thứ hạng hiện tại: #{stats.overallRank}
                    </h2>
                    <p className="text-xs sm:text-sm text-sky-100">
                      {citizen.fullName} · Lớp {citizen.className} · {stats.totalBooks} cuốn đã duyệt · Điểm AI TB {stats.avgQuizScore}%
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {!isAdminInspect && (
                      <button
                        type="button"
                        onClick={() => handleOpenCheckInForBook(stats.totalBooks + 1)}
                        className="px-4 py-2 min-h-[44px] rounded-full bg-gradient-to-b from-[#FFF199] via-[#FACC15] to-[#F59E0B] text-[#2B1700] text-xs font-display font-extrabold cursor-pointer"
                      >
                        Check-in cuốn #{stats.totalBooks + 1}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectNav('achievements')}
                      className="px-4 py-2 min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold cursor-pointer"
                    >
                      Xem Huy hiệu
                    </button>
                  </div>
                </div>
              </section>

              <LeaderboardCard data={leaderboardData} currentCitizenId={citizen.citizenId} />
            </div>
          )}

          {activeView === 'handbook' && (
            <HandbookView
              citizen={citizen}
              stats={stats}
              isAdminInspect={isAdminInspect}
              onNavigate={(view) => handleSelectNav(view)}
              onOpenAiAssistant={() => setAiChatOpen(true)}
            />
          )}
          </div>
        )}

        {/* Mobile App-like Fixed Bottom Tab Bar (< md) */}
        <nav
          aria-label="Thanh điều hướng nhanh trên điện thoại"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/96 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-6px_22px_rgba(8,48,126,0.14)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-stretch">
            <button
              type="button"
              onClick={() => handleSelectNav('passport')}
              className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                activeView === 'passport' || activeView === 'home'
                  ? 'text-[#1D4ED8] bg-[#EFF6FF]/90'
                  : 'text-slate-600'
              }`}
            >
              <PassportBookIcon className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full">Hộ chiếu</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectNav('library')}
              className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                activeView === 'library'
                  ? 'text-[#1D4ED8] bg-[#EFF6FF]/90'
                  : 'text-slate-600'
              }`}
            >
              <BookOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">Tủ sách</span>
            </button>

            {isAdminInspect ? (
              <button
                type="button"
                onClick={() => handleSelectNav('history')}
                className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  activeView === 'history'
                    ? 'text-[#1D4ED8] bg-[#EFF6FF]/90'
                    : 'text-slate-600'
                }`}
              >
                <HistoryCalendarIcon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full">Lịch sử</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelectNav('checkin')}
                className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  activeView === 'checkin'
                    ? 'text-[#B45309] bg-[#FEF9E7]'
                    : 'text-slate-700'
                }`}
              >
                <CheckInPinIcon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full">Check-in</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectNav('ranking')}
              className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                activeView === 'ranking'
                  ? 'text-[#1D4ED8] bg-[#EFF6FF]/90'
                  : 'text-slate-600'
              }`}
            >
              <Award className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">Xếp hạng</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`min-h-[54px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                mobileMenuOpen ||
                ['history', 'minigame', 'achievements', 'handbook'].includes(activeView)
                  ? 'text-[#1D4ED8] bg-[#EFF6FF]/90'
                  : 'text-slate-600'
              }`}
            >
              <Menu className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">Thêm</span>
            </button>
          </div>
        </nav>
      </div>

      <EditProfileModal
        open={editOpen}
        citizen={citizen}
        allowFullNameEdit={isAdminInspect}
        onClose={() => setEditOpen(false)}
        onSave={onUpdateProfile}
      />

      <AvatarModal
        open={avatarOpen}
        fullName={citizen.fullName}
        currentStamp={citizen.avatarStamp}
        currentPhotoUrl={avatarPhotoToShow}
        onClose={() => setAvatarOpen(false)}
        onSaveAvatar={onUpdateAvatar}
      />

      <AiCompanionModal
        open={aiChatOpen}
        citizen={citizen}
        stats={stats}
        initialPrompt={aiInitialPrompt}
        onConsumeInitialPrompt={() => setAiInitialPrompt(null)}
        onClose={() => setAiChatOpen(false)}
      />

      {/* Interactive Detail Modal for Sách đã đọc / Thứ hạng / Lần đọc gần nhất */}
      {statDetailModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thông tin chi tiết thống kê Hộ chiếu"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setStatDetailModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[26px] bg-white border-[2.5px] border-white shadow-[0_20px_54px_rgba(7,38,99,0.34)] overflow-hidden max-h-[88vh] flex flex-col"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-[#08307E] via-[#0F49AC] to-[#1D4ED8] text-white flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-bold text-[#FFE57F] tracking-wide">
                  HỘ CHIẾU · {citizen.fullName.toUpperCase()}
                </p>
                <h3 className="font-display text-xl font-extrabold leading-tight">
                  {statDetailModal === 'books'
                    ? `Sách đã đọc (${stats.totalBooks} cuốn)`
                    : statDetailModal === 'rank'
                      ? `Chi tiết Thứ hạng (#${stats.overallRank})`
                      : 'Chi tiết Lần đọc gần nhất'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStatDetailModal(null)}
                aria-label="Đóng cửa sổ chi tiết"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              {statDetailModal === 'books' && (
                <>
                  <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-3">
                      <p className="text-[11px] font-semibold text-slate-600">Tổng đã đọc</p>
                      <p className="font-display text-xl font-extrabold text-[#0B2D73] tabular-nums">
                        {stats.totalBooks >= 20
                          ? `${stats.totalBooks} cuốn (${stats.trophyProgress.cupCount} Cúp)`
                          : `${stats.totalBooks}/20`}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#FEF9E7] border border-[#FDE68A] p-3">
                      <p className="text-[11px] font-semibold text-slate-600">Chặng hiện tại</p>
                      <p className="font-display text-xl font-extrabold text-[#B45309] tabular-nums">
                        Chặng {stats.stage.stage}/4
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3">
                      <p className="text-[11px] font-semibold text-slate-600">Điểm AI TB</p>
                      <p className="font-display text-xl font-extrabold text-[#047857] tabular-nums">
                        {stats.avgQuizScore}%
                      </p>
                    </div>
                  </div>

                  {pendingBooksCount > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                      <span>
                        Hiện có <strong>{pendingBooksCount} cuốn sách</strong> đang chờ Quản trị viên phê duyệt (chưa cộng vào tổng số sách đã công nhận).
                      </span>
                    </div>
                  )}

                  {approvedBooks.length === 0 ? (
                    <div className="rounded-2xl bg-[#F8FBFF] border border-[#DCEBFA] p-5 text-center space-y-2">
                      <BookOpen className="w-8 h-8 text-[#60A5FA] mx-auto" aria-hidden="true" />
                      <p className="text-sm font-bold text-[#0B2D73]">
                        {pendingBooksCount > 0
                          ? 'Chưa có cuốn sách nào được Admin phê duyệt.'
                          : 'Bạn chưa check-in cuốn sách nào.'}
                      </p>
                      <p className="text-xs text-slate-600">
                        {pendingBooksCount > 0
                          ? 'Hãy chờ Quản trị viên kiểm tra và phê duyệt bản ghi Check-in của bạn nhé!'
                          : 'Hãy chọn 1 cuốn sách hay và hoàn thành thử thách AI để ghi dấu cuốn đầu tiên nhé!'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-display font-extrabold text-[#0B2D73]">
                        Danh sách sách đã được phê duyệt gần đây:
                      </p>
                      <ul className="divide-y divide-slate-100 rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] px-3.5">
                        {approvedBooks.slice(0, 6).map((bk, idx) => (
                          <li
                            key={bk.id}
                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#0B224C] truncate">
                                {idx + 1}. {bk.title}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {bk.author} · {new Date(bk.completedAt).toLocaleDateString('vi-VN')}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums shrink-0">
                              {bk.quizScorePercent}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {!isAdminInspect && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatDetailModal(null);
                          handleOpenCheckInForBook(stats.totalBooks + 1);
                        }}
                        className="px-4 py-2 min-h-[44px] rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] text-[#0B224C] text-xs font-display font-extrabold cursor-pointer"
                      >
                        Check-in cuốn #{stats.totalBooks + 1}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStatDetailModal(null);
                        handleSelectNav('history');
                      }}
                      className="px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-bold cursor-pointer"
                    >
                      Xem toàn bộ Lịch sử
                    </button>
                  </div>
                </>
              )}

              {statDetailModal === 'rank' && (
                <>
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-2xl bg-gradient-to-b from-[#FFF3A8] to-[#FDE08B] border-2 border-[#F59E0B] p-3.5">
                      <p className="text-[11px] font-extrabold text-[#78350F]">Thứ hạng hiện tại</p>
                      <p className="font-display text-2xl font-extrabold text-[#B45309] tabular-nums">
                        #{stats.overallRank}
                      </p>
                      <p className="text-[10.5px] text-[#92400E] font-semibold">
                        Xếp theo số sách đã đọc
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-3.5">
                      <p className="text-[11px] font-semibold text-slate-600">Tổng sách đã đọc</p>
                      <p className="font-display text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                        {stats.totalBooks} cuốn
                      </p>
                      <p className="text-[10.5px] text-slate-500 tabular-nums">
                        Điểm AI TB {stats.avgQuizScore}%
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-display font-extrabold text-[#0B2D73]">
                      Top 5 Reader FSC (Nhiều sách nhất):
                    </p>
                    <ol className="divide-y divide-slate-100 rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] px-3.5">
                      {leaderboardData.allTime.entries.map((entry) => {
                        const isMe =
                          entry.citizenId.toUpperCase() === citizen.citizenId.toUpperCase();
                        return (
                          <li
                            key={entry.citizenId}
                            className={`py-2.5 flex items-center justify-between gap-2 text-xs ${
                              isMe ? 'font-extrabold text-[#1D4ED8]' : 'text-slate-700'
                            }`}
                          >
                            <span className="truncate">
                              <strong className="font-mono mr-2">#{entry.rank}</strong>
                              {entry.fullName} (Lớp {entry.className})
                              {isMe ? ' · Bạn' : ''}
                            </span>
                            <span className="font-mono font-bold tabular-nums shrink-0">
                              {entry.bookCount} cuốn
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStatDetailModal(null);
                        handleSelectNav('achievements');
                      }}
                      className="px-4 py-2 rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-bold cursor-pointer"
                    >
                      Mở Thành tích &amp; Huy hiệu
                    </button>
                  </div>
                </>
              )}

              {statDetailModal === 'lastRead' && (
                <>
                  {approvedBooks.length === 0 ? (
                    <div className="rounded-2xl bg-[#F8FBFF] border border-[#DCEBFA] p-5 text-center space-y-2.5">
                      <Calendar className="w-8 h-8 text-[#7C3AED] mx-auto" aria-hidden="true" />
                      <p className="text-sm font-bold text-[#0B2D73]">
                        Chưa ghi nhận lần đọc được phê duyệt
                      </p>
                      <p className="text-xs text-slate-600">
                        {pendingBooksCount > 0
                          ? `Bạn có ${pendingBooksCount} cuốn sách đang chờ Quản trị viên phê duyệt.`
                          : 'Khi em hoàn thành và được Admin phê duyệt cuốn sách đầu tiên, thông tin sẽ xuất hiện ngay tại đây.'}
                      </p>
                      {!isAdminInspect && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatDetailModal(null);
                            handleOpenCheckInForBook(approvedBooks.length + pendingBooksCount + 1);
                          }}
                          className="mt-1 px-4 py-2 rounded-full bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                        >
                          Check-in cuốn #{approvedBooks.length + pendingBooksCount + 1} ngay
                        </button>
                      )}
                    </div>
                  ) : (() => {
                    const latest = approvedBooks[0];
                    const mood = getMoodById(latest.moodId);
                    const avgRating = (
                      (latest.contentRating + latest.engagingRating + latest.valueRating) /
                      3
                    ).toFixed(1);
                    const daysText =
                      stats.daysSinceLastRead === 0
                        ? 'Hôm nay'
                        : stats.daysSinceLastRead === 1
                          ? 'Hôm qua'
                          : `${stats.daysSinceLastRead} ngày trước`;
                    return (
                      <div className="space-y-3.5">
                        <div className="rounded-2xl bg-gradient-to-br from-[#F5F1FF] via-white to-[#EFF6FF] border border-[#D2C2FA] p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-bold text-[#6D28D9]">
                              {new Date(latest.completedAt).toLocaleDateString('vi-VN')} · {daysText}
                            </span>
                            <span className="font-mono font-bold text-[#1D4ED8] tabular-nums">
                              AI {latest.quizScorePercent}% · {avgRating}/5 ★
                            </span>
                          </div>
                          <h4 className="font-display text-lg font-extrabold text-[#0B224C]">
                            {latest.title}
                          </h4>
                          <p className="text-xs text-slate-600">
                            Tác giả: <strong className="text-slate-800">{latest.author}</strong> · Cảm xúc:{' '}
                            <strong className="text-slate-800">{mood.label}</strong>
                          </p>
                          {latest.favoriteQuote && (
                            <p className="text-xs italic text-slate-700 pt-1">
                              “{latest.favoriteQuote}”
                            </p>
                          )}
                          <p className="text-xs text-slate-700 leading-relaxed pt-1 border-t border-slate-100">
                            {latest.reflection}
                          </p>
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setStatDetailModal(null);
                              handleSelectNav('history');
                            }}
                            className="px-4 py-2 rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-bold cursor-pointer"
                          >
                            Xem toàn bộ Lịch sử đọc
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
