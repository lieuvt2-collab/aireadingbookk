import { useState } from 'react';
import {
  ArrowRight,
  Award,
  BookCheck,
  BookOpen,
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Gamepad2,
  Heart,
  HelpCircle,
  KeyRound,
  Lightbulb,
  Map as MapIcon,
  MessageSquareHeart,
  Pencil,
  Quote,
  Search,
  Sparkles,
  Star,
  Trophy,
  User,
} from 'lucide-react';
import { PRODUCT_SLOGAN, type CitizenProfile, type CitizenStats } from '../types/passport';
import { STAGE_BADGES } from './AchievementsView';
import { PassportBookFptCrest } from './StorybookIcons';

export type HandbookTargetView =
  | 'home'
  | 'passport'
  | 'history'
  | 'library'
  | 'checkin'
  | 'minigame'
  | 'achievements';

interface HandbookViewProps {
  citizen: CitizenProfile;
  stats: CitizenStats;
  isAdminInspect?: boolean;
  onNavigate: (view: HandbookTargetView) => void;
  onOpenAiAssistant: () => void;
}

const HERO_ILLUSTRATION_IMG = '/src/assets/images/hero_library_boy_1796951660210.jpg';
const READING_MAP_IMG = '/src/assets/images/reading_map_islands_1796892111814.jpg';
const ROBOT_IMG = '/src/assets/images/sidebar_reading_robot_1796870870256.jpg';
const MINIGAME_HERO_IMG = '/src/assets/images/minigame_island_hero_1796890661485.jpg';
const MEMORY_ART_IMG = '/src/assets/images/minigame_memory_art_1796891675167.jpg';
const CLUE_ART_IMG = '/src/assets/images/minigame_clue_art_1796891674848.jpg';
const TREASURE_ART_IMG = '/src/assets/images/minigame_treasure_art_1796891678504.jpg';

const SHELF_PREVIEWS = [
  {
    title: 'Tủ sách Bác Hồ',
    img: '/src/assets/images/shelf_bac_ho_1796872978615.jpg',
    accent: 'border-amber-300 bg-amber-50/90 text-amber-900',
  },
  {
    title: 'Tổ Quốc Trong Tim',
    img: '/src/assets/images/shelf_to_quoc_1796872978745.jpg',
    accent: 'border-rose-300 bg-rose-50/90 text-rose-900',
  },
  {
    title: 'Dành cho Thiếu nhi',
    img: '/src/assets/images/shelf_thieu_nhi_1796872979979.jpg',
    accent: 'border-emerald-300 bg-emerald-50/90 text-emerald-900',
  },
  {
    title: 'Dành cho Tuổi Teen',
    img: '/src/assets/images/shelf_tuoi_teen_1796872980493.jpg',
    accent: 'border-indigo-300 bg-indigo-50/90 text-indigo-900',
  },
  {
    title: 'Tác phẩm Kinh Điển',
    img: '/src/assets/images/shelf_kinh_dien_1796872981730.jpg',
    accent: 'border-amber-400 bg-orange-50/90 text-orange-950',
  },
  {
    title: 'Read – Share – Inspire',
    img: '/src/assets/images/shelf_read_share_1796872981632.jpg',
    accent: 'border-sky-300 bg-sky-50/90 text-sky-900',
  },
];

const QUICK_SECTIONS = [
  { id: 'hb-passport', num: '01', label: 'Hộ chiếu cá nhân' },
  { id: 'hb-map', num: '02', label: 'Reading Map' },
  { id: 'hb-library', num: '03', label: 'Thư viện & Đọc sách' },
  { id: 'hb-checkin', num: '04', label: 'Check-in & Quiz AI' },
  { id: 'hb-minigame', num: '05', label: 'Kho báu Mini Game' },
  { id: 'hb-achievements', num: '06', label: 'Huy hiệu & Thành tích' },
  { id: 'hb-history', num: '07', label: 'Lịch sử & Chia sẻ' },
  { id: 'hb-robot', num: '08', label: 'Robot AI & Mẹo đọc' },
];

function StepBadge({ num, color = 'blue' }: { num: number; color?: 'blue' | 'amber' | 'emerald' }) {
  const palette =
    color === 'amber'
      ? 'from-[#FDE047] to-[#F59E0B] text-[#451A03] border-[#FCD34D]'
      : color === 'emerald'
        ? 'from-[#34D399] to-[#059669] text-white border-[#6EE7B7]'
        : 'from-[#3B82F6] to-[#1D4ED8] text-white border-[#93C5FD]';

  return (
    <span
      className={`w-7 h-7 rounded-full bg-gradient-to-b ${palette} border font-display font-extrabold text-xs inline-flex items-center justify-center shrink-0 shadow-xs`}
    >
      {num}
    </span>
  );
}

function PagePill({ page }: { page: string }) {
  return (
    <span className="px-3 py-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] font-mono text-[11px] font-extrabold text-[#1D4ED8] shrink-0">
      {page}
    </span>
  );
}

export function HandbookView({
  citizen,
  stats,
  isAdminInspect = false,
  onNavigate,
  onOpenAiAssistant,
}: HandbookViewProps) {
  const [activeSectionId, setActiveSectionId] = useState<string>('hb-passport');

  const jumpToSection = (id: string) => {
    setActiveSectionId(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-5 pb-6">
      {/* ==================== TRANG BÌA SỔ TAY HƯỚNG DẪN ==================== */}
      <section className="relative overflow-hidden rounded-[26px] bg-white/95 border border-[#DCEBFA] shadow-[0_10px_30px_rgba(14,74,132,0.12)]">
        {/* Top soft sky header strip */}
        <div className="relative bg-gradient-to-br from-[#082E78] via-[#0F49AC] to-[#1D4ED8] text-white px-5 sm:px-8 py-6 sm:py-7 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 w-72 h-72 rounded-full bg-sky-300/20 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -left-12 w-64 h-64 rounded-full bg-amber-300/15 blur-2xl"
          />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center gap-3.5">
                <PassportBookFptCrest size="sm" />
                <span className="px-3 py-1 rounded-full bg-white/15 border border-white/25 font-mono text-[11px] font-bold tracking-wider text-[#FFE57F]">
                  USER GUIDE · 8 CHỦ ĐỀ THỰC HÀNH
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight leading-tight text-white">
                SỔ TAY HƯỚNG DẪN SỬ DỤNG
                <span className="block text-[#FFE066] mt-0.5">AI READING PASSPORT</span>
              </h1>

              <p className="text-xs sm:text-sm text-sky-100 leading-relaxed max-w-2xl">
                Hướng dẫn từng bước dành cho <strong className="text-white">{citizen.fullName}</strong>{' '}
                (Lớp {citizen.className}) để sử dụng thành thạo Hộ chiếu cá nhân, Thư viện sách, Check-in thử thách AI,
                Kho báu Mini Game, Reading Map, Huy hiệu thành tích và Lịch sử đọc sách.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="px-3.5 py-1 rounded-full bg-sky-400/25 border border-sky-200/40 text-white font-display text-xs font-extrabold inline-flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#FFE066]" aria-hidden="true" />
                  <span>EXPLORE · Khám phá</span>
                </span>
                <span className="px-3.5 py-1 rounded-full bg-emerald-400/25 border border-emerald-200/40 text-white font-display text-xs font-extrabold inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#86EFAC]" aria-hidden="true" />
                  <span>READ · Đọc sách</span>
                </span>
                <span className="px-3.5 py-1 rounded-full bg-amber-400/25 border border-amber-200/40 text-white font-display text-xs font-extrabold inline-flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-[#FDE047]" aria-hidden="true" />
                  <span>GROW · Trưởng thành</span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-[270px] rounded-2xl overflow-hidden border-2 border-white/80 shadow-[0_12px_30px_rgba(3,16,46,0.45)] bg-[#0B2D73]">
                <img
                  src={HERO_ILLUSTRATION_IMG}
                  alt="Minh họa học sinh đọc sách cùng AI Reading Passport"
                  referrerPolicy="no-referrer"
                  className="w-full h-36 sm:h-40 object-cover"
                />
                <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#092466] to-[#143D99] flex items-center justify-between gap-2 text-xs">
                  <span className="font-display font-bold text-white">Tiến trình của bạn</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15] text-[#2B1700] font-mono font-extrabold text-[11px] tabular-nums">
                    {stats.totalBooks}/20 cuốn
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Quick-Jump Table of Contents */}
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#F4F9FF] via-white to-[#FFFDF5] border-t border-[#DCEBFA]">
          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#1D4ED8] mb-2.5">
            Mục lục nhanh · Chọn phần bạn muốn xem hướng dẫn
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_SECTIONS.map((sec) => {
              const selected = activeSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => jumpToSection(sec.id)}
                  className={`px-3.5 py-2 min-h-[44px] rounded-full text-xs font-display font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                    selected
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-xs'
                      : 'bg-white hover:bg-[#EFF6FF] text-[#143772] border-[#CBE0F8]'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full ${
                      selected ? 'bg-white/20 text-[#FFE57F]' : 'bg-[#EFF6FF] text-[#1D4ED8]'
                    }`}
                  >
                    {sec.num}
                  </span>
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================== 01. HỘ CHIẾU CÁ NHÂN ==================== */}
      <section
        id="hb-passport"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
                <User className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                1. Hộ chiếu cá nhân (Reader FSC)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Thẻ căn cước đọc sách riêng của mỗi học sinh — lưu giữ thông tin cá nhân, thống kê đọc và 4 huy hiệu chặng.
            </p>
          </div>
          <PagePill page="01 / 08" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                step: 1,
                icon: User,
                title: 'Xem thông tin thẻ Hộ chiếu',
                desc: 'Kiểm tra Họ tên, Mã ID học sinh, Lớp, Biệt danh, Sở thích đọc sách và Năm học hiện tại.',
              },
              {
                step: 2,
                icon: Camera,
                title: 'Đổi ảnh đại diện & Giao diện Nam/Nữ',
                desc: 'Nhấn "Thêm ảnh đại diện" để chọn biểu tượng con dấu hoặc tải ảnh cá nhân; chọn nút Nam / Nữ để đổi giao diện.',
              },
              {
                step: 3,
                icon: Pencil,
                title: 'Chỉnh sửa thông tin cá nhân',
                desc: 'Nhấn "Chỉnh sửa thông tin" để cập nhật biệt danh, thể loại sách yêu thích, lớp hoặc năm học.',
              },
              {
                step: 4,
                icon: Star,
                title: 'Bấm 3 thẻ thống kê & Dải huy hiệu',
                desc: 'Chạm vào "Sách đã đọc", "Thứ hạng", "Lần đọc gần nhất" hoặc 4 huy hiệu chặng để xem chi tiết tức thì.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 space-y-2"
                >
                  <div className="flex items-center gap-2.5">
                    <StepBadge num={item.step} />
                    <Icon className="w-4 h-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-sm font-extrabold text-[#143772]">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Live visual snapshot card mirroring user's real passport info */}
          <div className="lg:col-span-5 rounded-2xl border-2 border-[#B8D4F6] bg-gradient-to-br from-[#F0F7FF] via-white to-[#FFFBEB] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-extrabold text-[#EA580C]">
                  READER FSC · ID {citizen.citizenId}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#D8E6FB] text-[#143772] text-[11px] font-bold">
                  Lớp {citizen.className}
                </span>
              </div>
              <div>
                <p className="font-display text-lg font-extrabold text-[#0B224C]">
                  {citizen.fullName}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Biệt danh: <strong>{citizen.nickname}</strong> · Sở thích: <strong>{citizen.favoriteGenre}</strong>
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="rounded-xl bg-[#EDF6FF] border border-[#B3D8FC] py-2 px-1.5">
                  <p className="text-[10px] font-bold text-[#143772]">Sách đã đọc</p>
                  <p className="font-display text-lg font-extrabold text-[#0B224C] tabular-nums">
                    {stats.totalBooks}
                  </p>
                </div>
                <div className="rounded-xl bg-[#FFF9DD] border border-[#F59E0B] py-2 px-1.5">
                  <p className="text-[10px] font-bold text-[#78350F]">Thứ hạng</p>
                  <p className="font-display text-lg font-extrabold text-[#B45309] tabular-nums">
                    #{stats.overallRank}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F5F1FF] border border-[#D2C2FA] py-2 px-1.5">
                  <p className="text-[10px] font-bold text-[#6D28D9]">Điểm AI TB</p>
                  <p className="font-display text-lg font-extrabold text-[#0B224C] tabular-nums">
                    {stats.avgQuizScore}%
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('passport')}
              className="w-full py-2.5 px-4 min-h-[44px] rounded-full bg-gradient-to-r from-[#2864EB] to-[#133D9C] hover:brightness-105 text-white text-xs font-display font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
            >
              <span>Mở Hộ chiếu cá nhân</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* ==================== 02. READING MAP ==================== */}
      <section
        id="hb-map"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
                <MapIcon className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                2. Hành trình Reading Map (4 chặng · 20 mốc sách)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Bản đồ 4 hòn đảo trên mây dẫn lối bạn qua 20 cuốn sách — mỗi cuốn được duyệt giúp máy bay tiến thêm 1 mốc.
            </p>
          </div>
          <PagePill page="02 / 08" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6 space-y-3">
            <div className="relative rounded-2xl overflow-hidden border-2 border-[#BFDBFE] shadow-md">
              <img
                src={READING_MAP_IMG}
                alt="Minh họa bản đồ Reading Map 4 chặng 20 mốc"
                referrerPolicy="no-referrer"
                className="w-full h-48 sm:h-56 object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#082E78]/90 via-[#082E78]/55 to-transparent p-3.5 flex items-center justify-between text-white">
                <div>
                  <p className="font-display text-sm font-extrabold">READING MAP · KHÁM PHÁ – ĐỌC – TRƯỞNG THÀNH</p>
                  <p className="text-[11px] text-sky-100">Đang ở: {stats.stage.label} ({stats.totalBooks}/20 mốc)</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              {[
                { stage: 'Chặng 1', range: 'Cuốn 1–5', rank: 'Người đọc Khám phá' },
                { stage: 'Chặng 2', range: 'Cuốn 6–10', rank: 'Người đọc Tri thức' },
                { stage: 'Chặng 3', range: 'Cuốn 11–15', rank: 'Người đọc Lan tỏa' },
                { stage: 'Chặng 4', range: 'Cuốn 16–20', rank: 'Người đọc Chinh phục' },
              ].map((s) => (
                <div
                  key={s.stage}
                  className="rounded-xl bg-[#F4F9FF] border border-[#DCEBFA] px-2.5 py-2"
                >
                  <p className="font-display text-xs font-extrabold text-[#1D4ED8]">{s.stage}</p>
                  <p className="font-mono text-[11px] font-bold text-[#0B224C]">{s.range}</p>
                  <p className="text-[10px] text-slate-600 truncate">{s.rank}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            {[
              {
                step: 1,
                title: 'Theo dõi vị trí máy bay trên 4 hòn đảo',
                desc: 'Reading Map hiển thị ngay tại Trang chủ và Hộ chiếu cá nhân. Mốc đã xong phát sáng vàng, mốc kế tiếp sẵn sàng cất cánh.',
              },
              {
                step: 2,
                title: 'Chạm vào từng mốc để xem hoặc Check-in nhanh',
                desc: 'Bấm vào mốc đã hoàn thành để xem lại tên sách & điểm AI; bấm vào mốc tiếp theo để mở ngay màn hình Check-in cho cuốn sách đó.',
              },
              {
                step: 3,
                title: 'Mở chế độ Toàn màn hình & Nhạc nền du dương',
                desc: 'Nhấn nút "Toàn màn hình" ở góc phải bản đồ để phóng to hành trình, hoặc bật/tắt nhạc nền nhẹ nhàng bên dưới bản đồ.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-3.5 flex items-start gap-3"
              >
                <StepBadge num={item.step} color="amber" />
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#143772]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Xem Reading Map trên Trang chủ</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 03. THƯ VIỆN SÁCH & ĐỌC SÁCH ==================== */}
      <section
        id="hb-library"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                3. Thư viện sách &amp; Đọc sách (Book World)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Khám phá 6 tủ sách chuyên đề, đọc sách trực tiếp trên ứng dụng và chọn cuốn sách phù hợp với độ tuổi.
            </p>
          </div>
          <PagePill page="03 / 08" />
        </div>

        {/* 6 real shelves preview */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {SHELF_PREVIEWS.map((shelf) => (
            <div
              key={shelf.title}
              className={`rounded-2xl border p-2 text-center space-y-1.5 ${shelf.accent}`}
            >
              <img
                src={shelf.img}
                alt={shelf.title}
                referrerPolicy="no-referrer"
                className="w-full h-20 object-cover rounded-xl"
              />
              <p className="font-display text-[11.5px] font-extrabold leading-tight">
                {shelf.title}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              step: 1,
              icon: Search,
              title: 'Tìm kiếm & Lọc tủ sách',
              desc: 'Vào "Thư viện sách", chọn 1 trong 5 tủ sách chuyên đề hoặc gõ tên sách, tác giả vào ô tìm kiếm.',
            },
            {
              step: 2,
              icon: BookOpen,
              title: 'Xem chi tiết tác phẩm',
              desc: 'Bấm vào cuốn sách để xem tác giả, độ tuổi phù hợp, số trang, giới thiệu nội dung và điểm nổi bật.',
            },
            {
              step: 3,
              icon: Download,
              title: 'Mở đọc tệp sách hoặc Tải về',
              desc: 'Với sách có tệp PDF/TXT do Admin tải lên, nhấn "Mở đọc tệp sách" để đọc ngay trên màn hình hoặc "Tải xuống".',
            },
            {
              step: 4,
              icon: Heart,
              title: 'Lưu Yêu thích & Hỏi Robot AI',
              desc: 'Đánh dấu "Yêu thích" các đầu sách hay, xem Top sách được yêu thích hoặc bấm "Hỏi Robot AI về cuốn này".',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <StepBadge num={item.step} />
                  <Icon className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-sm font-extrabold text-[#143772]">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Khám phá Thư viện sách</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* ==================== 04. CHECK-IN ĐỌC SÁCH & QUIZ AI ==================== */}
      <section
        id="hb-checkin"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] flex items-center justify-center text-[#B45309]">
                <BookCheck className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                4. Check-in đọc sách &amp; Thử thách lật mảnh ghép AI
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Ghi nhận cảm xúc, viết cảm nhận sau khi đọc xong và vượt qua 4 mảnh ghép AI để xác nhận cuốn sách.
            </p>
          </div>
          <PagePill page="04 / 08" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: 4 numbered steps like Page 5 of PDF */}
          <div className="lg:col-span-6 space-y-3">
            {[
              {
                step: 1,
                title: 'Nhập Tên sách & Tác giả',
                desc: 'Điền tên sách bạn vừa đọc (hoặc chọn nhanh từ danh sách gợi ý). Hệ thống tự hỗ trợ kiểm tra chính tả.',
              },
              {
                step: 2,
                title: 'Chọn Mood Check & Chấm sao (1–5★)',
                desc: 'Chọn 1 trong 5 cảm xúc (Tuyệt vời!, Rất thích, Nhẹ nhàng, Thú vị, Xúc động) và chấm sao Nội dung – Cuốn hút – Giá trị.',
              },
              {
                step: 3,
                title: 'Ghi Trích dẫn & Viết Reflection',
                desc: 'Lưu câu nói tâm đắc và viết cảm nhận thật chân thành (tối thiểu 20 ký tự). Có thể tải hoặc in Phiếu Check-in.',
              },
              {
                step: 4,
                title: 'Lật 4 mảnh ghép AI & Giải mã Từ khóa',
                desc: 'Trả lời 4 câu hỏi bám sát nội dung sách (30 giây/câu) để mở Khung Ảnh Bí Mật và đoán Từ khóa bí mật. Hoàn thành xong sách được gửi tới Admin phê duyệt.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-3.5 flex items-start gap-3"
              >
                <StepBadge num={item.step} />
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#143772]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Right: Visual two-column Check-in & Quiz preview mimicking the real UI */}
          <div className="lg:col-span-6 rounded-2xl border-2 border-[#BFDBFE] bg-gradient-to-b from-[#F0F7FF] to-[#FFFDF5] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1D4ED8] text-white text-[11px] font-display font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FDE047]" aria-hidden="true" />
                <span>MINH HỌA PHIẾU CHECK-IN &amp; THỬ THÁCH AI</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Check-in Emotion Box */}
                <div className="rounded-xl bg-white border border-[#DCEBFA] p-3 space-y-2 shadow-2xs">
                  <p className="px-2.5 py-0.5 rounded-full bg-[#FACC15] text-[#451A03] text-[10.5px] font-display font-extrabold w-fit">
                    CHECK-IN CẢM XÚC
                  </p>
                  <p className="text-[11px] font-bold text-[#143772]">Mood Check · 5 trạng thái</p>
                  <div className="flex items-center justify-between text-base bg-[#F8FBFF] rounded-lg px-2 py-1.5 border border-slate-100">
                    <span title="Tuyệt vời!">😍</span>
                    <span title="Rất thích">😊</span>
                    <span title="Nhẹ nhàng">😌</span>
                    <span title="Thú vị">😮</span>
                    <span title="Xúc động">🥹</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Đánh giá: <strong className="text-amber-600">★★★★★</strong> (Nội dung, Cuốn hút, Giá trị)
                  </p>
                </div>

                {/* Reflection + Puzzle Box */}
                <div className="rounded-xl bg-white border border-[#DCEBFA] p-3 space-y-2 shadow-2xs">
                  <p className="px-2.5 py-0.5 rounded-full bg-[#1D4ED8] text-white text-[10.5px] font-display font-extrabold w-fit">
                    LẬT 4 MẢNH GHÉP AI
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[1, 2, 3, 4].map((p) => (
                      <div
                        key={p}
                        className="rounded-lg bg-gradient-to-br from-[#0B2D73] to-[#1D4ED8] text-white text-[10px] font-bold py-1.5 text-center border border-amber-300/60"
                      >
                        Mảnh #{p} · 30s
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Giải mã Từ khóa bí mật</span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Lưu ý phê duyệt:</strong> Sau khi vượt qua thử thách AI (đạt ngưỡng{' '}
                  <strong>{stats.stage.passThresholdPercent}%</strong> trở lên), cuốn sách vào trạng thái{' '}
                  <strong>Chờ Admin phê duyệt</strong>. Khi Admin duyệt, sách tự động cộng vào Reading Map &amp; Top 5!
                </span>
              </div>
            </div>

            {!isAdminInspect && (
              <button
                type="button"
                onClick={() => onNavigate('checkin')}
                className="w-full py-2.5 px-4 min-h-[44px] rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] hover:brightness-105 text-[#2B1700] border border-[#D97706] text-xs font-display font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Đi tới Check-in đọc sách</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ==================== 05. KHO BÁU MINI GAME ==================== */}
      <section
        id="hb-minigame"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#047857]">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                5. Kho báu Mini Game Trí Tuệ (4 chặng × 5 mức)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Ôn tập sâu nội dung cuốn sách em đã đọc qua 3 trò chơi tương tác và tích lũy Sao Kho Báu.
            </p>
          </div>
          <PagePill page="05 / 08" />
        </div>

        <div className="rounded-2xl overflow-hidden border border-[#DCEBFA] bg-[#0B2D73] text-white relative">
          <img
            src={MINIGAME_HERO_IMG}
            alt="Minh họa Đảo Kho Báu Mini Game"
            referrerPolicy="no-referrer"
            className="w-full h-36 sm:h-44 object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#082E78]/92 via-[#0B3E9E]/75 to-transparent p-4 sm:p-6 flex flex-col justify-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15] text-[#451A03] font-mono text-[10.5px] font-extrabold w-fit">
              MỞ KHÓA THEO SỐ SÁCH ĐÃ ĐỌC
            </span>
            <p className="font-display text-lg sm:text-xl font-extrabold max-w-lg leading-snug">
              Mỗi cuốn sách hoàn thành mở ngay 1 ải Mini Game mới (tổng 20 ải · 5 mức từ Khởi Động đến Boss Chặng)!
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              img: MEMORY_ART_IMG,
              num: 1,
              title: 'Ghép Đôi Trí Nhớ',
              desc: 'Lật thẻ tìm cặp nhân vật – chi tiết – giá trị tương ứng trong nội dung gốc của cuốn sách.',
            },
            {
              img: CLUE_ART_IMG,
              num: 2,
              title: 'Thám Tử Từ Khóa',
              desc: 'Đọc lần lượt 3 gợi ý từ cốt truyện để suy luận chính xác nhân vật hoặc sự vật bí ẩn.',
            },
            {
              img: TREASURE_ART_IMG,
              num: 3,
              title: 'Đấu Trường Kho Báu',
              desc: 'Thử thách tốc độ 60 giây trả lời câu hỏi đọc hiểu kết hợp câu hỏi vận dụng, liên hệ thực tế.',
            },
          ].map((game) => (
            <div
              key={game.num}
              className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] overflow-hidden flex flex-col"
            >
              <img
                src={game.img}
                alt={game.title}
                referrerPolicy="no-referrer"
                className="w-full h-32 object-cover"
              />
              <div className="p-4 space-y-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <StepBadge num={game.num} color="emerald" />
                  <h3 className="font-display text-sm font-extrabold text-[#143772]">
                    {game.title}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{game.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F4F9FF] border border-[#DCEBFA] px-4 py-3 text-xs text-slate-700">
          <span>
            <strong>Cách chơi:</strong> Bước 1 chọn cuốn sách đã Check-in hoặc có dữ liệu → Bước 2 chọn Ải/Mức đã mở → Bước 3 chọn 1 trong 3 trò chơi để nhận Sao Kho Báu.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('minigame')}
            className="px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>Vào Kho báu Mini Game</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* ==================== 06. HUY HIỆU VÀ THÀNH TÍCH ==================== */}
      <section
        id="hb-achievements"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#FEF9E7] border border-[#FDE68A] flex items-center justify-center text-[#B45309]">
                <Trophy className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                6. Huy hiệu, Giấy chứng nhận &amp; Bảng xếp hạng
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Chinh phục 4 huy hiệu vàng theo từng mốc 5 – 10 – 15 – 20 cuốn và ghi danh trên Top 5 Reader FSC.
            </p>
          </div>
          <PagePill page="06 / 08" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {STAGE_BADGES.map((badge) => {
            const unlocked = stats.totalBooks >= badge.targetBooks;
            return (
              <div
                key={badge.stage}
                className={`rounded-2xl border p-4 text-center space-y-2.5 ${
                  unlocked
                    ? 'border-[#F59E0B] bg-gradient-to-b from-[#FFFBEB] to-white'
                    : 'border-[#DCEBFA] bg-[#F8FBFF]'
                }`}
              >
                <div className="w-24 h-24 mx-auto rounded-full p-1 bg-gradient-to-b from-[#FFF3A8] via-[#FACC15] to-[#D97706] shadow-sm">
                  <div className="w-full h-full rounded-full overflow-hidden">
                    <img
                      src={badge.imageUrl}
                      alt={badge.badgeTitle}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover scale-[1.18] ${
                        unlocked ? '' : 'opacity-80'
                      }`}
                    />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] font-mono text-[10px] font-bold">
                    {badge.stageLabel} · Mốc {badge.targetBooks} cuốn
                  </span>
                  <h3 className="font-display text-sm font-extrabold text-[#0B224C]">
                    {badge.badgeTitle}
                  </h3>
                  <p className="text-[11px] font-bold text-[#B45309]">{badge.honorRank}</p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{badge.motto}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 flex items-start gap-3">
            <Award className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-extrabold text-[#143772]">
                Nhận &amp; Tải Giấy chứng nhận chặng
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Khi đạt đủ mốc 5, 10, 15 hoặc 20 cuốn, huy hiệu tương ứng sẽ phát sáng kèm nút mở xem và tải về Giấy chứng nhận vinh danh cá nhân.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 flex items-start gap-3">
            <Star className="w-5 h-5 text-[#D97706] fill-[#FACC15] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-extrabold text-[#92400E]">
                Quy tắc Cúp Vàng &amp; Ngôi Sao
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed">
                Đạt 20 cuốn nhận <strong>Cúp #1</strong>. Mỗi cuốn đọc thêm sau 20 (+1 ★) thắp sáng tối đa 4 sao/cúp; mỗi 5 cuốn tiếp theo (25, 30...) nhận thêm <strong>1 Cúp mới</strong>.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-4 flex items-start gap-3">
            <Trophy className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-extrabold text-[#143772]">
                Theo dõi Bảng xếp hạng Top 5 Reader FSC
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Xem thứ hạng theo 3 bảng: <strong>Tháng này</strong>, <strong>Năm học</strong> và <strong>Toàn hành trình</strong> (xếp theo số sách đã được Admin phê duyệt).
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Mở Thành tích &amp; Huy hiệu</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* ==================== 07. LỊCH SỬ ĐỌC SÁCH & CHIA SẺ CẢM NHẬN ==================== */}
      <section
        id="hb-history"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-center text-[#6D28D9]">
                <Calendar className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                7. Lịch sử đọc sách &amp; Chia sẻ cảm nhận (Read – Share – Inspire)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Tra cứu nhật ký sách đã Check-in, theo dõi trạng thái duyệt và lan tỏa tình yêu đọc sách tới cộng đồng.
            </p>
          </div>
          <PagePill page="07 / 08" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Lịch sử đọc sách */}
          <div className="rounded-2xl border border-[#DCEBFA] bg-[#F8FBFF] p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <StepBadge num={1} />
                <h3 className="font-display text-base font-extrabold text-[#143772]">
                  Xem lại Lịch sử đọc sách &amp; Dấu xác nhận AI
                </h3>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li className="flex items-start gap-2">
                  <Quote className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Hiển thị đầy đủ Tên sách, Tác giả, ngày Check-in, cảm xúc, câu trích dẫn tâm đắc, bài cảm nhận và đánh giá sao.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Theo dõi rõ ràng 3 trạng thái duyệt: <strong>Chờ Admin phê duyệt</strong>, <strong>Đã phê duyệt</strong> (kèm dấu xác nhận &amp; điểm AI %) hoặc <strong>Chưa được duyệt</strong> (kèm lý do).
                  </span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="w-fit px-4 py-2 min-h-[44px] rounded-full bg-[#1D4ED8] hover:bg-[#153A75] text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Xem Lịch sử đọc sách</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Chia sẻ cảm nhận Read - Share - Inspire */}
          <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-br from-[#F0F9FF] via-white to-[#FFF7ED] p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <StepBadge num={2} color="amber" />
                <h3 className="font-display text-base font-extrabold text-[#143772]">
                  Chia sẻ cảm nhận tại Góc Read – Share – Inspire
                </h3>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li className="flex items-start gap-2">
                  <MessageSquareHeart className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Trong mục <strong>Thư viện sách</strong>, chọn tủ sách cộng đồng <strong>Read – Share – Inspire</strong> để đăng bài giới thiệu sách hay, chia sẻ trích dẫn hoặc cảm nhận cá nhân.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Đọc bài viết của các bạn học sinh khác và bấm nút <strong>Truyền cảm hứng</strong> để lan tỏa năng lượng đọc sách tích cực.
                  </span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="w-fit px-4 py-2 min-h-[44px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:brightness-105 text-white text-xs font-display font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Mở Thư viện &amp; Góc Chia sẻ</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* ==================== 08. TRỢ LÝ ROBOT AI & KẾT THÚC HÀNH TRÌNH ==================== */}
      <section
        id="hb-robot"
        className="scroll-mt-4 rounded-[24px] bg-white/95 border border-[#DCEBFA] shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
                <Bot className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B224C]">
                8. Trợ lý Robot AI &amp; Mẹo đọc sách hiệu quả
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Người bạn đồng hành luôn sẵn sàng ở góc dưới thanh menu bên trái để giải đáp và gợi ý sách hay.
            </p>
          </div>
          <PagePill page="08 / 08" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-4 flex flex-col items-center text-center rounded-2xl bg-gradient-to-b from-[#082E78] via-[#0C429E] to-[#06225E] text-white p-5 space-y-3">
            <img
              src={ROBOT_IMG}
              alt="Trợ lý Robot AI đọc sách"
              referrerPolicy="no-referrer"
              className="w-28 h-28 rounded-full object-cover ring-4 ring-amber-300/60 shadow-lg"
            />
            <div className="space-y-1">
              <p className="font-display text-base font-extrabold text-[#FFE066]">
                Hỏi Robot AI Thông Minh
              </p>
              <p className="text-xs text-sky-100 leading-relaxed">
                Gợi ý sách theo độ tuổi, tóm tắt ngắn không tiết lộ kết và hướng dẫn viết cảm nhận Check-in thật ấn tượng.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAiAssistant}
              className="w-full py-2.5 px-4 min-h-[44px] rounded-full bg-gradient-to-b from-[#FFE985] via-[#FACC15] to-[#F59E0B] text-[#1B1200] font-display text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md cursor-pointer hover:brightness-105"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Trò chuyện với Robot AI ngay</span>
            </button>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {/* Mẹo nhớ banner matching PDF page 1 */}
            <div className="rounded-2xl bg-gradient-to-r from-[#FEF9C3] via-[#FEF3C7] to-[#FFEDD5] border-2 border-[#F59E0B]/70 p-4 flex items-start gap-3">
              <span className="w-9 h-9 rounded-full bg-[#F59E0B] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Lightbulb className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="font-display text-sm font-extrabold text-[#92400E]">
                  Mẹo nhớ dành cho Reader FSC
                </p>
                <p className="text-xs sm:text-sm text-[#78350F] leading-relaxed">
                  Đọc đều đặn <strong>20–30 phút mỗi ngày</strong>, ghi lại ngay câu trích dẫn hay vào sổ tay rồi thực hiện Check-in để trả lời chính xác thử thách 4 mảnh ghép AI và mở khóa Mini Game!
                </p>
              </div>
            </div>

            {/* Closing Knowledge Portal card matching PDF page 8 */}
            <div className="rounded-2xl border border-[#DCEBFA] bg-gradient-to-br from-[#F0F7FF] via-white to-[#EFF6FF] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] font-bold text-[#1D4ED8] uppercase tracking-wider">
                    KẾT THÚC HÀNH TRÌNH · MỞ RA TRI THỨC
                  </p>
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0B224C] mt-0.5">
                    {PRODUCT_SLOGAN}
                  </h3>
                </div>
                <HelpCircle className="w-7 h-7 text-[#60A5FA] shrink-0" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1">
                <div className="rounded-xl bg-white border border-[#DCEBFA] px-3 py-2.5">
                  <p className="text-slate-500 font-semibold">Ứng dụng</p>
                  <p className="font-display font-extrabold text-[#0B224C]">AI Reading Passport</p>
                </div>
                <div className="rounded-xl bg-white border border-[#DCEBFA] px-3 py-2.5">
                  <p className="text-slate-500 font-semibold">Đơn vị thực hiện</p>
                  <p className="font-display font-extrabold text-[#0B224C]">FPT Schools</p>
                </div>
                <div className="rounded-xl bg-white border border-[#DCEBFA] px-3 py-2.5">
                  <p className="text-slate-500 font-semibold">Thông điệp</p>
                  <p className="font-display font-extrabold text-[#1D4ED8]">Explore – Read – Grow</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
