import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Mail,
  Shield,
  Trophy,
  UserPlus,
} from 'lucide-react';
import {
  AdminAuthError,
  loginAdminWithGmail,
  registerAdminWithGmail,
} from '../data/adminAuthClient';
import {
  PRODUCT_SLOGAN,
  type BookRecord,
  type CitizenProfile,
  type CitizenStats,
  type LeaderboardData,
  type StudentGender,
} from '../types/passport';
import {
  BOY_READER_PORTRAIT,
  GIRL_READER_PORTRAIT,
  getCitizenBundle,
  getCurrentSchoolYear,
  getHeroBannerForGender,
  inferGenderFromName,
  loginCitizenAsync,
  registerCitizenAsync,
  rollbackStudentRegistration,
  saveCitizenSessionCache,
  saveSessionCitizenId,
} from '../data/passportStore';
import {
  loadUserProgressFromSupabase,
  syncUserProgressToSupabaseStrict,
} from '../data/userProgressSync';
import { LeaderboardCard } from './LeaderboardCard';
import { STAGE_BADGES } from './AchievementsView';
import { MusicToggleButton } from './MusicToggleButton';
import { PWAInstallButton } from './PWAInstallPrompt';
import { PassportBookFptCrest } from './StorybookIcons';

const HERO_LIBRARY_IMG = '/src/assets/images/home_hero_library_1796892111996.jpg';
const CASTLE_BOOK_IMG = '/src/assets/images/sidebar_castle_book_1796892114009.jpg';

export interface AdminLoginSessionPayload {
  token: string;
  email: string;
  role: 'admin' | 'viewer';
  isPrimaryAdmin: boolean;
  configuredViaEnv: boolean;
  freshRecoveryCode?: string | null;
}

interface LoginPassportViewProps {
  leaderboardData: LeaderboardData;
  hasActiveAdminSession?: boolean;
  onOpenAdmin: () => void;
  onRefreshLeaderboard?: () => void;
  onAdminLoginSuccess: (session: AdminLoginSessionPayload) => void;
  onLoginSuccess: (
    payload: {
      citizen: CitizenProfile;
      stats: CitizenStats;
      books: BookRecord[];
    },
    welcomeToast?: string
  ) => void;
}

function LoginGoldenBookCrest() {
  return <PassportBookFptCrest size="md" />;
}

export function LoginPassportView({
  leaderboardData,
  hasActiveAdminSession = false,
  onOpenAdmin,
  onRefreshLeaderboard,
  onAdminLoginSuccess,
  onLoginSuccess,
}: LoginPassportViewProps) {
  const defaultSchoolYear = getCurrentSchoolYear();
  const [mode, setMode] = useState<'login' | 'register' | 'admin'>('login');
  const [mobileSection, setMobileSection] = useState<'passport' | 'top5' | 'stages'>('passport');
  const [heroFailed, setHeroFailed] = useState(false);
  const [castleFailed, setCastleFailed] = useState(false);

  // Student form fields
  const [fullName, setFullName] = useState('');
  const [citizenId, setCitizenId] = useState('');
  const [className, setClassName] = useState('');
  const [nickname, setNickname] = useState('');
  const [favoriteGenre, setFavoriteGenre] = useState('');
  const [schoolYear, setSchoolYear] = useState(defaultSchoolYear);
  const [gender, setGender] = useState<StudentGender>('male');
  const [genderTouched, setGenderTouched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Inline Admin Gmail login & registration (same login card as students)
  const [adminAuthMode, setAdminAuthMode] = useState<'login' | 'register'>('login');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminNotRegisteredEmail, setAdminNotRegisteredEmail] = useState<string | null>(null);

  const activeHeroBanner =
    mode === 'register' ? getHeroBannerForGender(gender) : HERO_LIBRARY_IMG;

  const handleHeaderAdminClick = () => {
    if (hasActiveAdminSession) {
      onOpenAdmin();
      return;
    }
    setMode('admin');
    setMobileSection('passport');
    setErrorMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickRegisterAdminGmail = async (targetEmail: string) => {
    setErrorMsg(null);
    setAdminNotRegisteredEmail(null);
    setAdminBusy(true);
    try {
      const session = await registerAdminWithGmail(targetEmail);
      onAdminLoginSuccess({
        token: session.token,
        email: session.email,
        role: session.role,
        isPrimaryAdmin: session.isPrimary,
        configuredViaEnv: session.configuredViaEnv,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể đăng ký Gmail quản trị lúc này. Vui lòng thử lại.'
      );
    } finally {
      setAdminBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setAdminNotRegisteredEmail(null);

    if (mode === 'admin') {
      const normalizedEmail = adminEmail.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        setErrorMsg('Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).');
        return;
      }

      setAdminBusy(true);
      try {
        const session =
          adminAuthMode === 'register'
            ? await registerAdminWithGmail(normalizedEmail)
            : await loginAdminWithGmail(normalizedEmail);

        onAdminLoginSuccess({
          token: session.token,
          email: session.email,
          role: session.role,
          isPrimaryAdmin: session.isPrimary,
          configuredViaEnv: session.configuredViaEnv,
        });
      } catch (err) {
        if (err instanceof AdminAuthError && err.notRegistered) {
          setAdminNotRegisteredEmail(normalizedEmail);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Không thể xác thực Gmail quản trị viên. Vui lòng thử lại.'
        );
      } finally {
        setAdminBusy(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const res = await registerCitizenAsync({
          fullName,
          citizenId,
          className,
          schoolYear,
          nickname,
          favoriteGenre,
          gender,
        });
        try {
          await syncUserProgressToSupabaseStrict(res.citizen.citizenId, {
            readingHistory: res.books,
            fullName: res.citizen.fullName,
            className: res.citizen.className,
          });
        } catch (syncErr) {
          await rollbackStudentRegistration(res.citizen.citizenId);
          throw syncErr;
        }
        saveSessionCitizenId(res.citizen.citizenId);
        saveCitizenSessionCache(res.citizen, res.books);
        setSuccessMsg('Đã đăng ký Hộ chiếu mới và lưu lên Supabase thành công!');
        onLoginSuccess(res, 'Đã đăng ký Hộ chiếu mới và lưu dữ liệu lên Supabase thành công!');
      } else {
        const res = await loginCitizenAsync(fullName, citizenId, className);
        await loadUserProgressFromSupabase(res.citizen.citizenId);
        const hydrated = getCitizenBundle(res.citizen.citizenId) ?? res;
        saveSessionCitizenId(hydrated.citizen.citizenId);
        saveCitizenSessionCache(hydrated.citizen, hydrated.books);
        setSuccessMsg('Đăng nhập và đồng bộ dữ liệu từ Supabase thành công!');
        onLoginSuccess(hydrated, 'Đăng nhập và tải tiến độ đọc sách từ Supabase thành công!');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Có lỗi xảy ra khi đăng nhập.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip bg-gradient-to-b from-[#6CC4FA] via-[#98D8FD] to-[#C8EAFF]">
      {/* Royal Blue Top Bar (Compact 56px on mobile, 64px on tablet/desktop) */}
      <header className="sticky top-0 z-30 bg-[#08307E]/95 backdrop-blur-md border-b border-sky-300/25 shadow-[0_6px_22px_rgba(4,22,68,0.28)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#passport-entry"
            onClick={() => setMobileSection('passport')}
            className="inline-flex items-center gap-2 font-display text-sm sm:text-lg font-extrabold tracking-wide bg-gradient-to-b from-[#FFF7BD] via-[#FFE066] to-[#F59E0B] bg-clip-text text-transparent min-w-0 truncate"
          >
            <img
              src="/pwa-192x192.png?v=9"
              alt=""
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-amber-200/60 shadow-sm shrink-0"
            />
            <span className="truncate sm:hidden">AI Reading Passport</span>
            <span className="hidden sm:inline whitespace-nowrap">
              AI Reading Passport - Hộ chiếu sách thông minh
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-sky-100">
            <a
              href="#passport-entry"
              className="hover:text-[#FFE57F] transition-colors whitespace-nowrap shrink-0"
            >
              Mở Hộ chiếu
            </a>
            <a
              href="#top-readers"
              onClick={() => onRefreshLeaderboard?.()}
              className="hover:text-[#FFE57F] transition-colors whitespace-nowrap shrink-0"
            >
              Top 5 Reader
            </a>
            <a
              href="#journey-stages"
              className="hover:text-[#FFE57F] transition-colors whitespace-nowrap shrink-0"
            >
              4 Chặng &amp; Huy hiệu
            </a>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className="hover:text-[#FFE57F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kích hoạt mới
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="header-dark" />
            <MusicToggleButton variant="header" />
            <button
              type="button"
              onClick={handleHeaderAdminClick}
              className="px-3 sm:px-4 py-2 min-h-[44px] sm:min-h-[40px] rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 text-[#0B224C] border border-[#FFFCE0] text-xs sm:text-sm font-display font-extrabold inline-flex items-center gap-1.5 shadow-[0_4px_14px_rgba(250,204,21,0.42)] transition-transform hover:scale-[1.03] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{hasActiveAdminSession ? 'Quản trị' : 'Quản trị'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Large Hero Banner: visible on tablet/desktop (hidden on mobile < 768px so Login form appears immediately!) */}
      <section className="hidden md:flex relative w-full min-h-[260px] lg:min-h-[325px] overflow-hidden bg-gradient-to-b from-[#0A47A8] via-[#1262D1] to-[#6CC4FA] items-center justify-center">
        {!heroFailed && (
          <img
            src={activeHeroBanner}
            alt="AI Reading Passport - Hộ chiếu sách thông minh"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_48%_90%_at_50%_46%,rgba(8,52,140,0.85)_0%,rgba(12,72,175,0.48)_58%,transparent_92%)] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-10 bg-gradient-to-t from-[#6CC4FA] to-transparent pointer-events-none"
        />

        <div className="relative z-10 px-4 py-5 text-center flex flex-col items-center max-w-2xl">
          <div className="mb-3.5">
            <PassportBookFptCrest size="lg" />
          </div>

          <h1 className="font-display text-3xl lg:text-[42px] font-extrabold tracking-wide text-white leading-none drop-shadow-[0_4px_12px_rgba(4,22,68,0.72)]">
            AI READING PASSPORT
          </h1>

          <div className="mt-2 px-9 py-1 rounded-full bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#E59A1A] border-2 border-[#92400E] shadow-[0_6px_16px_rgba(4,22,68,0.4)]">
            <span className="font-display text-base font-extrabold tracking-[0.08em] text-[#451A03]">
              HỘ CHIẾU SÁCH THÔNG MINH
            </span>
          </div>

          <p className="mt-2.5 text-sm lg:text-base font-display font-bold text-white drop-shadow-[0_2px_6px_rgba(4,22,68,0.7)]">
            {PRODUCT_SLOGAN}
          </p>

          <div className="mt-2 px-5 py-1 rounded-full bg-[#0A3A96]/65 backdrop-blur-xs border border-white/60 text-xs font-display font-extrabold text-[#FFE57F] tracking-widest shadow-sm">
            Explore &nbsp;·&nbsp; Read &nbsp;·&nbsp; Grow
          </div>
        </div>
      </section>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-3 md:pt-4 pb-24 lg:pb-10 space-y-5 md:space-y-6">
        {/* Main Frosted Storybook Login Card + Top 5 Reader FSC */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6 items-stretch">
          <section
            id="passport-entry"
            className={`${mobileSection === 'passport' ? 'block' : 'hidden lg:block'} lg:col-span-8`}
          >
            <div className="h-full rounded-[24px] sm:rounded-[28px] overflow-hidden border-[2.5px] sm:border-[3px] border-white/95 shadow-[0_14px_38px_rgba(7,38,99,0.22)] grid grid-cols-1 md:grid-cols-12 bg-white">
              {/* Compact Mobile Cobalt Header inside Login Card (< md) */}
              <div className="md:hidden bg-gradient-to-r from-[#08307E] via-[#0B429D] to-[#1256C4] text-white px-4 py-3 flex items-center gap-3">
                <PassportBookFptCrest size="sm" />
                <div className="min-w-0">
                  <h1 className="font-display text-base font-extrabold leading-tight bg-gradient-to-b from-[#FFF7BD] via-[#FFE066] to-[#F59E0B] bg-clip-text text-transparent truncate">
                    AI READING PASSPORT
                  </h1>
                  <p className="text-[11px] font-semibold text-sky-100/95 truncate">
                    Hộ chiếu sách thông minh · Năm {defaultSchoolYear}
                  </p>
                </div>
              </div>

              {/* Left Royal Cobalt-Blue Storybook Passport Cover (Desktop & Tablet >= md) */}
              <div className="hidden md:flex md:col-span-5 bg-gradient-to-b from-[#08307E] via-[#0B429D] to-[#06225E] text-white pt-6 pb-0 flex-col justify-between relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(147,197,253,0.28),transparent_72%)]"
                />

                <div className="px-6 space-y-4 relative z-10 text-center flex flex-col items-center">
                  <LoginGoldenBookCrest />

                  <div className="space-y-1">
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold leading-tight bg-gradient-to-b from-[#FFF7BD] via-[#FFE066] to-[#F59E0B] bg-clip-text text-transparent">
                      AI Reading Passport
                      <br />
                      Hộ chiếu sách thông minh
                    </h2>
                    <p className="font-mono text-[11px] tracking-[0.16em] text-sky-100/90">
                      NĂM HỌC {defaultSchoolYear}
                    </p>
                  </div>

                  <p className="text-xs text-sky-100/90 leading-relaxed max-w-[240px]">
                    {mode === 'admin'
                      ? 'Cổng đăng nhập dành cho Thầy/Cô & Quản trị viên để duyệt sách, quản lý danh sách học sinh và thư viện.'
                      : 'Đăng nhập để bay cùng bản đồ 20 cuốn sách, giải mã từ khóa cùng AI, mở khóa 4 huy hiệu chặng và 20 mức Mini Game.'}
                  </p>
                </div>

                {/* Bottom Magical Open-Book Castle Artwork matching sidebar */}
                <div className="relative mt-4 w-full h-[185px] overflow-hidden pointer-events-none select-none [mask-image:linear-gradient(to_bottom,transparent_0%,black_26%,black_100%)]">
                  {!castleFailed ? (
                    <img
                      src={CASTLE_BOOK_IMG}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={() => setCastleFailed(true)}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#FFE57F]/70">
                      <Trophy className="w-12 h-12" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>

              {/* Right Crisp White Storybook Login / Register / Admin Form */}
              <div className="md:col-span-7 bg-white p-4 sm:p-8 flex flex-col justify-between">
                <div className="space-y-4 sm:space-y-5">
                  <div className="border-b border-slate-100 pb-3 sm:pb-4">
                    <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#0B2D73]">
                      {mode === 'login'
                        ? 'Mở Hộ chiếu của bạn'
                        : mode === 'register'
                          ? 'Kích hoạt Hộ chiếu mới'
                          : 'Đăng nhập Quản trị viên'}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                      {mode === 'login'
                        ? 'Nhập Họ và tên, Mã ID học sinh và Lớp học để cất cánh trên bản đồ đọc sách.'
                        : mode === 'register'
                          ? 'Điền thông tin học sinh để tạo AI Reading Passport - Hộ chiếu sách thông minh.'
                          : 'Chỉ cần nhập đúng Email quản trị viên đã được cấp quyền để vào bảng điều khiển (không cần mật khẩu).'}
                    </p>
                  </div>

                  {/* Royal Blue + Golden Glossy 3-Tab Segmented Control (Học sinh · Đăng ký · Quản trị viên) */}
                  <div
                    role="tablist"
                    aria-label="Chọn vai trò đăng nhập"
                    className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#0A3586] border border-[#1D4ED8]/40 shadow-inner"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => {
                        setMode('login');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className={`min-h-[44px] px-2 py-1.5 rounded-full text-[11px] sm:text-xs font-display font-extrabold transition-all whitespace-nowrap cursor-pointer ${
                        mode === 'login'
                          ? 'bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] text-[#0B224C] shadow-[0_3px_10px_rgba(250,204,21,0.45)]'
                          : 'text-white/90 hover:text-[#FFE57F]'
                      }`}
                    >
                      Học sinh
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'register'}
                      onClick={() => {
                        setMode('register');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className={`min-h-[44px] px-2 py-1.5 rounded-full text-[11px] sm:text-xs font-display font-extrabold transition-all whitespace-nowrap cursor-pointer ${
                        mode === 'register'
                          ? 'bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] text-[#0B224C] shadow-[0_3px_10px_rgba(250,204,21,0.45)]'
                          : 'text-white/90 hover:text-[#FFE57F]'
                      }`}
                    >
                      Đăng ký mới
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'admin'}
                      onClick={() => {
                        setMode('admin');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className={`min-h-[44px] px-2 py-1.5 rounded-full text-[11px] sm:text-xs font-display font-extrabold transition-all whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer ${
                        mode === 'admin'
                          ? 'bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] text-[#0B224C] shadow-[0_3px_10px_rgba(250,204,21,0.45)]'
                          : 'text-white/90 hover:text-[#FFE57F]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5 shrink-0 hidden min-[370px]:inline" aria-hidden="true" />
                      <span>Quản trị</span>
                    </button>
                  </div>

                  {successMsg && (
                    <div
                      role="status"
                      className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 font-semibold flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 font-semibold space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{errorMsg}</span>
                      </div>
                      {mode === 'admin' && adminNotRegisteredEmail && (
                        <button
                          type="button"
                          disabled={adminBusy}
                          onClick={() => void handleQuickRegisterAdminGmail(adminNotRegisteredEmail)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#08307E] hover:bg-[#0D3D9C] text-white text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Đăng ký &ldquo;{adminNotRegisteredEmail}&rdquo; &amp; Vào ngay</span>
                        </button>
                      )}
                    </div>
                  )}

                  {mode === 'admin' ? (
                    hasActiveAdminSession ? (
                      <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 p-5 space-y-3 text-center">
                        <p className="text-sm font-display font-extrabold text-emerald-900">
                          Bạn đang trong phiên Quản trị viên!
                        </p>
                        <p className="text-xs text-emerald-800">
                          Bấm nút bên dưới để mở lại Bảng điều khiển Quản trị viên ngay lập tức.
                        </p>
                        <button
                          type="button"
                          onClick={onOpenAdmin}
                          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 text-[#0B224C] border-2 border-[#D97706]/50 font-display font-extrabold text-sm shadow-[0_8px_20px_rgba(245,158,11,0.38)] cursor-pointer"
                        >
                          <Shield className="w-4 h-4" aria-hidden="true" />
                          <span>Mở Bảng Điều Khiển Quản Trị</span>
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE]">
                          <button
                            type="button"
                            onClick={() => {
                              setAdminAuthMode('login');
                              setErrorMsg(null);
                              setAdminNotRegisteredEmail(null);
                            }}
                            className={`min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-display font-extrabold transition-colors cursor-pointer ${
                              adminAuthMode === 'login'
                                ? 'bg-[#08307E] text-white shadow-xs'
                                : 'text-[#0B2D73] hover:bg-white/80'
                            }`}
                          >
                            Đăng nhập Gmail
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminAuthMode('register');
                              setErrorMsg(null);
                              setAdminNotRegisteredEmail(null);
                            }}
                            className={`min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-display font-extrabold transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
                              adminAuthMode === 'register'
                                ? 'bg-[#08307E] text-white shadow-xs'
                                : 'text-[#0B2D73] hover:bg-white/80'
                            }`}
                          >
                            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Đăng ký Gmail</span>
                          </button>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <label
                              htmlFor="inline-admin-email"
                              className="block text-xs font-bold text-[#0B2D73] mb-1"
                            >
                              {adminAuthMode === 'register'
                                ? 'Nhập Gmail mới để đăng ký Quản trị viên'
                                : 'Gmail quản trị viên'}
                            </label>
                            <div className="relative">
                              <Mail
                                className="w-4 h-4 text-[#1D4ED8]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                id="inline-admin-email"
                                type="email"
                                required
                                autoComplete="email"
                                value={adminEmail}
                                onChange={(e) => setAdminEmail(e.target.value)}
                                placeholder="Ví dụ: tenban@gmail.com"
                                className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                              />
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {adminAuthMode === 'register'
                              ? 'Chỉ cần nhập đúng địa chỉ Gmail của bạn để đăng ký quyền quản trị và truy cập bảng điều khiển ngay.'
                              : 'Chưa có tài khoản quản trị? Chuyển sang tab "Đăng ký Gmail" ngay bên trên.'}
                          </p>
                        </div>

                        <div className="pt-1">
                          <button
                            type="submit"
                            disabled={adminBusy}
                            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 text-[#0B224C] border-2 border-[#D97706]/50 font-display font-extrabold text-sm sm:text-[15px] disabled:opacity-60 transition-all shadow-[0_8px_20px_rgba(245,158,11,0.38)] whitespace-nowrap cursor-pointer"
                          >
                            {adminAuthMode === 'register' ? (
                              <UserPlus className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Shield className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>
                              {adminBusy
                                ? 'Đang xử lý...'
                                : adminAuthMode === 'register'
                                  ? 'Đăng ký Gmail & Vào Quản trị'
                                  : 'Đăng nhập Quản trị viên'}
                            </span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </form>
                    )
                  ) : (
                    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                      <div className="space-y-3.5">
                        <div>
                          <label
                            htmlFor="fullName"
                            className="block text-xs font-bold text-[#0B2D73] mb-1"
                          >
                            Họ và tên
                          </label>
                          <input
                            id="fullName"
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFullName(val);
                              if (mode === 'register' && !genderTouched && val.trim().length >= 3) {
                                setGender(inferGenderFromName(val));
                              }
                            }}
                            placeholder="Ví dụ: Hoàng Phúc Khang"
                            className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label
                              htmlFor="citizenId"
                              className="block text-xs font-bold text-[#0B2D73] mb-1"
                            >
                              Mã ID học sinh
                            </label>
                            <input
                              id="citizenId"
                              type="text"
                              required
                              value={citizenId}
                              onChange={(e) => setCitizenId(e.target.value)}
                              placeholder="Ví dụ: FHU20204"
                              className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 font-mono text-base sm:text-sm font-semibold text-[#0B224C] uppercase placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 transition-colors"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="className"
                              className="block text-xs font-bold text-[#0B2D73] mb-1"
                            >
                              Lớp học
                            </label>
                            <input
                              id="className"
                              type="text"
                              required
                              value={className}
                              onChange={(e) => setClassName(e.target.value)}
                              placeholder="Ví dụ: 6A5"
                              className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                            />
                          </div>
                        </div>

                        {mode === 'register' && (
                          <>
                            <div>
                              <span className="block text-xs font-bold text-[#0B2D73] mb-1.5">
                                Giới tính &amp; Ảnh giao diện
                              </span>
                              <div className="grid grid-cols-2 gap-2.5">
                                {(
                                  [
                                    {
                                      id: 'male' as const,
                                      label: 'Bạn đọc Nam',
                                      portrait: BOY_READER_PORTRAIT,
                                    },
                                    {
                                      id: 'female' as const,
                                      label: 'Bạn đọc Nữ',
                                      portrait: GIRL_READER_PORTRAIT,
                                    },
                                  ] as const
                                ).map((opt) => {
                                  const selected = gender === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        setGender(opt.id);
                                        setGenderTouched(true);
                                        setHeroFailed(false);
                                      }}
                                      aria-pressed={selected}
                                      className={`min-h-[52px] flex items-center gap-2.5 p-2 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                                        selected
                                          ? opt.id === 'female'
                                            ? 'border-[#DB2777] bg-rose-50/75 shadow-xs'
                                            : 'border-[#2563EB] bg-[#EFF6FF] shadow-xs'
                                          : 'border-[#D4E6FA] bg-[#F8FBFF] hover:bg-white'
                                      }`}
                                    >
                                      <img
                                        src={opt.portrait}
                                        alt={opt.label}
                                        referrerPolicy="no-referrer"
                                        className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-xs shrink-0"
                                      />
                                      <span className="min-w-0">
                                        <span className="block text-xs font-display font-extrabold text-[#0B224C]">
                                          {opt.label}
                                        </span>
                                        <span className="block text-[10px] text-slate-600">
                                          {opt.id === 'male' ? 'Giao diện Nam' : 'Giao diện Nữ'}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              <div>
                                <label
                                  htmlFor="nickname"
                                  className="block text-xs font-bold text-[#0B2D73] mb-1"
                                >
                                  Biệt danh đọc sách
                                </label>
                                <input
                                  id="nickname"
                                  type="text"
                                  required
                                  value={nickname}
                                  onChange={(e) => setNickname(e.target.value)}
                                  placeholder="Ví dụ: Red"
                                  className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor="schoolYear"
                                  className="block text-xs font-bold text-[#0B2D73] mb-1"
                                >
                                  Năm học
                                </label>
                                <input
                                  id="schoolYear"
                                  type="text"
                                  required
                                  value={schoolYear}
                                  onChange={(e) => setSchoolYear(e.target.value)}
                                  placeholder={defaultSchoolYear}
                                  className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 font-mono text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                                />
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="favoriteGenre"
                                className="block text-xs font-bold text-[#0B2D73] mb-1"
                              >
                                Thể loại yêu thích
                              </label>
                              <input
                                id="favoriteGenre"
                                type="text"
                                required
                                value={favoriteGenre}
                                onChange={(e) => setFavoriteGenre(e.target.value)}
                                placeholder="Ví dụ: Truyện tranh, Văn học, Khoa học..."
                                className="w-full min-h-[46px] rounded-2xl border-2 border-[#D4E6FA] bg-[#F8FBFF] focus:bg-white focus:border-[#2563EB] focus:outline-none px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0B224C] placeholder:text-slate-400 transition-colors"
                              />
                            </div>
                          </>
                        )}
                      </div>

                      <div className="pt-1">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 text-[#0B224C] border-2 border-[#D97706]/50 font-display font-extrabold text-sm sm:text-[15px] disabled:opacity-60 transition-all shadow-[0_8px_20px_rgba(245,158,11,0.38)] whitespace-nowrap cursor-pointer"
                        >
                          <span>
                            {submitting
                              ? 'Đang mở Hộ chiếu...'
                              : mode === 'register'
                                ? 'Kích hoạt & Vào AI Reading Passport'
                                : 'Vào AI Reading Passport'}
                          </span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </section>

          <aside
            id="top-readers"
            className={`${mobileSection === 'top5' ? 'flex' : 'hidden lg:flex'} lg:col-span-4 flex-col`}
          >
            <LeaderboardCard data={leaderboardData} onOpenAdmin={onOpenAdmin} />
          </aside>
        </div>

        {/* 4 Stages & Collectible Badges Strip: on mobile shown cleanly as its own tab view! */}
        <section
          id="journey-stages"
          className={`${
            mobileSection === 'stages' ? 'block' : 'hidden lg:block'
          } bg-white/95 rounded-[24px] sm:rounded-[28px] border-[2.5px] sm:border-[3px] border-white/95 shadow-[0_14px_36px_rgba(7,38,99,0.18)] p-5 sm:p-7`}
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#0B2D73]">
                4 Chặng Hành Trình &amp; Bộ Huy Hiệu Vàng
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Mỗi cuốn sách hoàn thành sẽ đưa máy bay tiến sang ô số mới trên Reading Map và mở khóa huy hiệu khi hết chặng.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#0B2D73] shrink-0 font-bold">
              <span className="inline-flex items-center gap-1.5">
                <BookOpenCheck className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                Giải mã 4 mảnh ghép AI
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                5 mức Mini Game / chặng
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-5">
            {STAGE_BADGES.map((badge, idx) => {
              const thresholds = [50, 60, 70, 75];
              return (
                <div
                  key={badge.stage}
                  className="rounded-2xl border border-[#DCEBFA] bg-gradient-to-b from-[#F8FBFF] to-white p-4 flex flex-col items-center text-center gap-2.5"
                >
                  <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#D97706] shadow-md">
                    <div className="w-full h-full rounded-full overflow-hidden">
                      <img
                        src={badge.imageUrl}
                        alt={badge.badgeTitle}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover scale-[1.18]"
                      />
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="font-display text-base font-extrabold text-[#0B2D73]">
                      {badge.badgeTitle}
                    </h3>
                    <p className="font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                      {badge.stageLabel} · {badge.rangeLabel} · Ngưỡng {thresholds[idx]}%
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{badge.motto}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Mobile App-like Fixed Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Điều hướng nhanh trên điện thoại"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/96 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-6px_22px_rgba(8,48,126,0.14)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 gap-1 px-2 py-1.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              setMobileSection('passport');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={mobileSection === 'passport' ? 'page' : undefined}
            className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-display font-extrabold transition-colors cursor-pointer ${
              mobileSection === 'passport'
                ? 'bg-[#EFF6FF] text-[#08307E]'
                : 'text-slate-600 hover:text-[#08307E]'
            }`}
          >
            <BookOpenCheck
              className={`w-5 h-5 ${mobileSection === 'passport' ? 'text-[#1D4ED8]' : 'text-slate-500'}`}
              aria-hidden="true"
            />
            <span>Hộ chiếu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileSection('top5');
              onRefreshLeaderboard?.();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={mobileSection === 'top5' ? 'page' : undefined}
            className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-display font-extrabold transition-colors cursor-pointer ${
              mobileSection === 'top5'
                ? 'bg-[#FFFBEB] text-[#92400E]'
                : 'text-slate-600 hover:text-[#08307E]'
            }`}
          >
            <Trophy
              className={`w-5 h-5 ${mobileSection === 'top5' ? 'text-[#D97706]' : 'text-slate-500'}`}
              aria-hidden="true"
            />
            <span>Xếp hạng</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileSection('stages');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={mobileSection === 'stages' ? 'page' : undefined}
            className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-display font-extrabold transition-colors cursor-pointer ${
              mobileSection === 'stages'
                ? 'bg-[#EFF6FF] text-[#08307E]'
                : 'text-slate-600 hover:text-[#08307E]'
            }`}
          >
            <UserPlus
              className={`w-5 h-5 ${mobileSection === 'stages' ? 'text-[#1D4ED8]' : 'text-slate-500'}`}
              aria-hidden="true"
            />
            <span>4 Chặng</span>
          </button>
        </div>
      </nav>

      {/* Sunlit rolling green meadow horizon matching Dashboard Home (desktop / above bottom nav) */}
      <div
        aria-hidden="true"
        className="hidden lg:block pointer-events-none mt-auto relative z-10 w-full h-14 sm:h-16 overflow-hidden -mt-4"
      >
        <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="w-full h-full block">
          <defs>
            <linearGradient id="loginMeadowBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#84CC16" />
              <stop offset="100%" stopColor="#16A34A" />
            </linearGradient>
            <linearGradient id="loginMeadowFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A3E635" />
              <stop offset="55%" stopColor="#4ADE80" />
              <stop offset="100%" stopColor="#15803D" />
            </linearGradient>
          </defs>
          <path
            d="M0,78 C240,18 460,26 720,70 C980,114 1210,16 1440,56 L1440,120 L0,120 Z"
            fill="url(#loginMeadowBack)"
            opacity="0.88"
          />
          <path
            d="M0,96 C280,52 540,110 860,72 C1120,42 1280,68 1440,48 L1440,120 L0,120 Z"
            fill="url(#loginMeadowFront)"
          />
        </svg>
      </div>
    </div>
  );
}
