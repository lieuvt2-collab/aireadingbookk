import type {
  AvatarStampId,
  BookApprovalStatus,
  BookRecord,
  CheckInDraft,
  CitizenProfile,
  CitizenStats,
  LeaderboardData,
  LeaderboardEntry,
  LibraryLinks,
  MoodDefinition,
  MoodId,
  PassportStageInfo,
  RecommendedBook,
  RosterUploadBatch,
  SchoolRosterStudent,
  StudentGender,
  TrophyProgress,
} from '../types/passport';
import {
  formatSupabaseError,
  getSupabaseClient,
  isSupabaseConfigured,
  requireSupabaseClient,
} from './supabaseClient';

const SUPABASE_STUDENTS_TABLE = 'students';
const SUPABASE_USER_READING_DATA_TABLE = 'user_reading_data';
const SUPABASE_ROSTER_BATCHES_TABLE = 'roster_batches';
const SUPABASE_APP_SETTINGS_TABLE = 'app_settings';

const SESSION_CITIZEN_ID_KEY = 'arp_active_citizen_id_v1';
const CITIZEN_BUNDLE_CACHE_PREFIX = 'arp_citizen_bundle_v1_';

// Short-lived render buffers hydrated from Supabase & synced with localStorage
let memoryCitizensStore: CitizenProfile[] | null = null;
let memoryBooksStore: BookRecord[] | null = null;
let memoryRosterStore: SchoolRosterStudent[] | null = null;
let memoryRosterBatchesStore: RosterUploadBatch[] | null = null;
let memoryLibraryLinksStore: LibraryLinks | null = null;
let memoryActiveSessionCitizenId: string | null = null;

export const DEFAULT_READER_PORTRAIT =
  '/src/assets/images/reader_portrait_default_1796869421993.jpg';
export const BOY_READER_PORTRAIT =
  '/src/assets/images/reader_avatar_boy_1796951658693.jpg';
export const GIRL_READER_PORTRAIT =
  '/src/assets/images/reader_avatar_girl_1796951660709.jpg';
export const HERO_LIBRARY_BOY =
  '/src/assets/images/hero_library_boy_1796951660210.jpg';
export const HERO_LIBRARY_GIRL =
  '/src/assets/images/hero_library_girl_1796951659227.jpg';

const FEMALE_NAME_TOKENS = new Set([
  'thị', 'thi', 'ngọc', 'ngoc', 'nhã', 'nha', 'thy', 'thư', 'thu', 'hân', 'han',
  'châu', 'chau', 'linh', 'trang', 'thảo', 'thao', 'hương', 'huong', 'lan', 'mai',
  'my', 'nhi', 'phương', 'phuong', 'quỳnh', 'quynh', 'vy', 'yến', 'yen', 'chi',
  'diệp', 'diep', 'trâm', 'tram', 'ngân', 'ngan', 'uyên', 'uyen', 'hà', 'ha',
  'vân', 'van', 'trinh', 'huyền', 'huyen', 'nhung', 'tâm', 'tam', 'bích', 'bich',
  'tuyết', 'tuyet', 'như', 'nhu', 'yên', 'hồng', 'hong', 'hoa', 'cúc', 'cuc',
  'nga', 'nguyệt', 'nguyet', 'đào', 'dao', 'diễm', 'diem', 'hiền', 'hien',
]);

export function inferGenderFromName(fullName: string): StudentGender {
  const tokens = fullName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return 'male';
  // Check middle/given name tokens (skip family name at index 0)
  const givenTokens = tokens.length > 1 ? tokens.slice(1) : tokens;
  if (givenTokens.some((t) => FEMALE_NAME_TOKENS.has(t))) {
    return 'female';
  }
  return 'male';
}

export function resolveCitizenGender(
  citizen: Pick<CitizenProfile, 'gender' | 'fullName'>
): StudentGender {
  if (citizen.gender === 'male' || citizen.gender === 'female') {
    return citizen.gender;
  }
  return inferGenderFromName(citizen.fullName);
}

export function getDefaultPortraitForGender(gender: StudentGender): string {
  return gender === 'female' ? GIRL_READER_PORTRAIT : BOY_READER_PORTRAIT;
}

export function getHeroBannerForGender(gender: StudentGender): string {
  return gender === 'female' ? HERO_LIBRARY_GIRL : HERO_LIBRARY_BOY;
}

export function isPresetReaderPortrait(photoUrl?: string): boolean {
  return (
    !photoUrl ||
    photoUrl === DEFAULT_READER_PORTRAIT ||
    photoUrl === BOY_READER_PORTRAIT ||
    photoUrl === GIRL_READER_PORTRAIT
  );
}

export const MOOD_OPTIONS: MoodDefinition[] = [
  { id: 'gentle', label: 'Nhẹ nhàng', score: 3, summary: 'Dịu êm, dễ đọc trước giờ đi ngủ' },
  { id: 'reflective', label: 'Sâu lắng', score: 4, summary: 'Đọng lại nhiều suy ngẫm đẹp' },
  { id: 'interesting', label: 'Thú vị', score: 4, summary: 'Nhiều kiến thức và chi tiết bất ngờ' },
  { id: 'loved', label: 'Rất thích', score: 5, summary: 'Cuốn hút từ đầu đến trang cuối' },
  { id: 'amazing', label: 'Tuyệt vời!', score: 5, summary: 'Muốn giới thiệu ngay cho bạn bè' },
];

export const AVATAR_STAMP_OPTIONS: { id: AvatarStampId; label: string; caption: string }[] = [
  { id: 'book', label: 'Sách Mở', caption: 'Biểu tượng tri thức' },
  { id: 'compass', label: 'La Bàn', caption: 'Nhà thám hiểm trang sách' },
  { id: 'owl', label: 'Cú Thông Thái', caption: 'Tư duy sâu sắc' },
  { id: 'star', label: 'Ngôi Sao', caption: 'Độc giả tỏa sáng' },
  { id: 'quill', label: 'Bút Lông', caption: 'Yêu ghi chép trích dẫn' },
  { id: 'globe', label: 'Địa Cầu', caption: 'Du hành qua từng chương' },
];

export function getMoodById(id: MoodId): MoodDefinition {
  return MOOD_OPTIONS.find((m) => m.id === id) ?? MOOD_OPTIONS[3];
}

export function getCurrentSchoolYear(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 7 ? `${year} – ${year + 1}` : `${year - 1} – ${year}`;
}

export function computeTrophyProgress(totalBooks: number): TrophyProgress {
  const safe = Math.max(0, Math.floor(totalBooks));
  if (safe < 20) {
    const remaining = 20 - safe;
    return {
      cupCount: 0,
      cups: [],
      totalStars: 0,
      currentCupStars: 0,
      booksUntilNextCup: remaining,
      nextRewardText: `Đọc thêm ${remaining} cuốn để nhận Cúp Vàng #1 (mốc 20 cuốn).`,
    };
  }

  const booksFrom20 = safe - 20;
  const cupCount = 1 + Math.floor(booksFrom20 / 5);
  const currentCupStars = booksFrom20 % 5; // 0, 1, 2, 3, or 4
  const cups = Array.from({ length: cupCount }, (_, idx) =>
    idx < cupCount - 1 ? 4 : currentCupStars
  );
  const totalStars = cups.reduce((sum, s) => sum + s, 0);
  const booksUntilNextCup = 5 - currentCupStars;
  const nextCupMilestone = 20 + cupCount * 5;
  const nextRewardText =
    currentCupStars < 4
      ? `Đọc cuốn #${safe + 1} để thắp thêm 1 ★ trên Cúp #${cupCount} (${currentCupStars + 1}/4 ★).`
      : `Đọc cuốn #${nextCupMilestone} để mở khóa Cúp Vàng #${cupCount + 1}!`;

  return {
    cupCount,
    cups,
    totalStars,
    currentCupStars,
    booksUntilNextCup,
    nextRewardText,
  };
}

export function getStageForBookCount(count: number): PassportStageInfo {
  const safe = Math.max(0, Math.floor(count));
  if (safe < 5) {
    return {
      stage: 1,
      label: 'Chặng 1',
      difficultyName: 'Chặng 1 · Người đọc Khám phá',
      passThresholdPercent: 50,
      rangeText: '1–5 cuốn',
    };
  }
  if (safe < 10) {
    return {
      stage: 2,
      label: 'Chặng 2',
      difficultyName: 'Chặng 2 · Người đọc Tri thức',
      passThresholdPercent: 60,
      rangeText: '6–10 cuốn',
    };
  }
  if (safe < 15) {
    return {
      stage: 3,
      label: 'Chặng 3',
      difficultyName: 'Chặng 3 · Người đọc Lan tỏa',
      passThresholdPercent: 70,
      rangeText: '11–15 cuốn',
    };
  }
  return {
    stage: 4,
    label: 'Chặng 4',
    difficultyName: 'Chặng 4 · Người đọc Chinh phục',
    passThresholdPercent: 75,
    rangeText: '16–20+ cuốn',
  };
}

export function normalizeCitizenId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function daysAgoIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

function buildSeedRoster(): SchoolRosterStudent[] {
  const sy = getCurrentSchoolYear();
  return [
    { citizenId: 'FHU20204', fullName: 'Hoàng Phúc Khang', className: '6A5', schoolYear: sy },
    { citizenId: 'FSC2026-5A1', fullName: 'Lê Khánh Nhã Thy', className: '5A1', schoolYear: sy },
    { citizenId: 'FSC2026-4A2', fullName: 'Nguyễn Minh Khôi', className: '4A2', schoolYear: sy },
    { citizenId: 'FSC2026-6A1', fullName: 'Trần Gia Hân', className: '6A1', schoolYear: sy },
    { citizenId: 'FSC2026-3A3', fullName: 'Phạm Hoàng Bách', className: '3A3', schoolYear: sy },
    { citizenId: 'FSC2026-5A2', fullName: 'Vũ Ngọc Bảo Châu', className: '5A2', schoolYear: sy },
  ];
}

function buildSeedCitizens(): CitizenProfile[] {
  const sy = getCurrentSchoolYear();
  return [
    {
      citizenId: 'FHU20204',
      fullName: 'Hoàng Phúc Khang',
      className: '6A5',
      schoolYear: sy,
      nickname: 'Red',
      favoriteGenre: 'Truyện tranh',
      gender: 'male',
      avatarStamp: 'book',
      avatarPhoto: BOY_READER_PORTRAIT,
      createdAt: daysAgoIso(10),
    },
    {
      citizenId: 'FSC2026-5A1',
      fullName: 'Lê Khánh Nhã Thy',
      className: '5A1',
      schoolYear: sy,
      nickname: 'Chú Lính Chì',
      favoriteGenre: 'Văn học thiếu nhi, Phiêu lưu',
      gender: 'female',
      avatarStamp: 'compass',
      avatarPhoto: GIRL_READER_PORTRAIT,
      createdAt: daysAgoIso(65),
    },
    {
      citizenId: 'FSC2026-4A2',
      fullName: 'Nguyễn Minh Khôi',
      className: '4A2',
      schoolYear: sy,
      nickname: 'Nhà Thám Hiểm Sao',
      favoriteGenre: 'Khoa học, Thiên văn',
      gender: 'male',
      avatarStamp: 'globe',
      avatarPhoto: BOY_READER_PORTRAIT,
      createdAt: daysAgoIso(58),
    },
    {
      citizenId: 'FSC2026-6A1',
      fullName: 'Trần Gia Hân',
      className: '6A1',
      schoolYear: sy,
      nickname: 'Cú Đọc Sách',
      favoriteGenre: 'Trinh thám, Kỹ năng sống',
      gender: 'female',
      avatarStamp: 'owl',
      avatarPhoto: GIRL_READER_PORTRAIT,
      createdAt: daysAgoIso(52),
    },
    {
      citizenId: 'FSC2026-3A3',
      fullName: 'Phạm Hoàng Bách',
      className: '3A3',
      schoolYear: sy,
      nickname: 'Dế Mèn Nhỏ',
      favoriteGenre: 'Cổ tích, Thiên nhiên',
      gender: 'male',
      avatarStamp: 'book',
      avatarPhoto: BOY_READER_PORTRAIT,
      createdAt: daysAgoIso(40),
    },
    {
      citizenId: 'FSC2026-5A2',
      fullName: 'Vũ Ngọc Bảo Châu',
      className: '5A2',
      schoolYear: sy,
      nickname: 'Mọt Sách FSC',
      favoriteGenre: 'Truyện ngắn, Nghệ thuật',
      gender: 'female',
      avatarStamp: 'quill',
      avatarPhoto: GIRL_READER_PORTRAIT,
      createdAt: daysAgoIso(34),
    },
  ];
}

function buildSeedBooks(): BookRecord[] {
  return [
    {
      id: 'bk-1',
      citizenId: 'FSC2026-5A1',
      title: 'Dế Mèn phiêu lưu ký',
      author: 'Tô Hoài',
      moodId: 'amazing',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Đi một ngày đàng, học một sàng khôn — phải biết sửa sai để trưởng thành.',
      reflection: 'Em rất ấn tượng với hành trình trưởng thành của Dế Mèn từ chú dế kiêu căng trở thành người bạn dũng cảm.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Xuất sắc! Em đã thấu hiểu tinh thần tác phẩm.',
      aiEncouragement: 'Nhã Thy nắm rất vững bài học trưởng thành và tình bạn của Dế Mèn.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(2),
    },
    {
      id: 'bk-2',
      citizenId: 'FSC2026-5A1',
      title: 'Hoàng tử bé',
      author: 'Antoine de Saint-Exupéry',
      moodId: 'reflective',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Người ta chỉ nhìn thấy rõ bằng trái tim. Điều cốt yếu thì mắt thường không thấy được.',
      reflection: 'Cuộc trò chuyện giữa Hoàng tử bé và chú Cáo giúp em hiểu thế nào là trân trọng bạn bè.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Cảm nhận sâu sắc và tinh tế!',
      aiEncouragement: 'Em đã ghi lại đúng câu trích dẫn biểu tượng nhất của cuốn sách.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(6),
    },
    {
      id: 'bk-3',
      citizenId: 'FSC2026-5A1',
      title: 'Chuyện con mèo dạy hải âu bay',
      author: 'Luis Sepúlveda',
      moodId: 'loved',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Chỉ có kẻ nào dám bay thì mới có thể bay được.',
      reflection: 'Chú mèo Zorba giữ trọn ba lời hứa rất cảm động, dạy em sự trách nhiệm và lòng yêu thương.',
      quizScorePercent: 75,
      keywordSolved: true,
      aiFeedbackTitle: 'Hoàn thành xuất sắc thử thách!',
      aiEncouragement: 'Em hiểu rõ ý nghĩa ba lời hứa của Zorba và bài học vượt qua nỗi sợ.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(11),
    },
    {
      id: 'bk-4',
      citizenId: 'FSC2026-5A1',
      title: 'Totto-chan bên cửa sổ',
      author: 'Kuroyanagi Tetsuko',
      moodId: 'amazing',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Em là một cô bé ngoan!',
      reflection: 'Ngôi trường toa tàu Tomoe thật kỳ diệu vì thầy hiệu trưởng luôn lắng nghe mọi học sinh.',
      quizScorePercent: 100,
      keywordSolved: false,
      aiFeedbackTitle: 'Rất tuyệt vời!',
      aiEncouragement: 'Em đã cảm nhận được tình yêu thương trong phương pháp giáo dục ở trường Tomoe.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(18),
    },
    {
      id: 'bk-5',
      citizenId: 'FSC2026-5A1',
      title: 'Cho tôi xin một vé đi tuổi thơ',
      author: 'Nguyễn Nhật Ánh',
      moodId: 'loved',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 4,
      valueRating: 5,
      favoriteQuote: 'Tuổi thơ là thế giới kỳ diệu nơi mọi trò chơi đều có phép màu.',
      reflection: 'Những trò chơi tinh nghịch của cu Mùi khiến em cười mãi và thêm quý quãng thời gian đi học.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Chinh phục Chặng 1 thành công!',
      aiEncouragement: 'Em đã mở khóa Chặng 2 với điểm đọc hiểu tuyệt đối.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(36),
    },
    {
      id: 'bk-6',
      citizenId: 'FSC2026-5A1',
      title: 'Đất rừng phương Nam',
      author: 'Đoàn Giỏi',
      moodId: 'interesting',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Rừng U Minh hiện lên bao la, kỳ bí và đầy tình người.',
      reflection: 'Em học thêm nhiều điều về thiên nhiên Nam Bộ và lòng dũng cảm của cậu bé An.',
      quizScorePercent: 85,
      keywordSolved: true,
      aiFeedbackTitle: 'Vững vàng ở Chặng 2!',
      aiEncouragement: 'Em ghi nhớ tốt khung cảnh thiên nhiên và các nhân vật tiêu biểu.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(44),
    },
    {
      id: 'bk-7',
      citizenId: 'FSC2026-4A2',
      title: 'Vũ trụ trong vỏ hạt dẻ',
      author: 'Stephen Hawking',
      moodId: 'interesting',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 4,
      valueRating: 5,
      favoriteQuote: 'Hãy luôn ngước nhìn lên những vì sao thay vì cúi xuống đôi chân mình.',
      reflection: 'Cuốn sách giúp em tò mò hơn về hố đen, thời gian và cách các nhà khoa học đặt câu hỏi.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Tư duy khoa học tuyệt vời!',
      aiEncouragement: 'Minh Khôi trả lời rất chính xác các khái niệm thiên văn cơ bản.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(3),
    },
    {
      id: 'bk-8',
      citizenId: 'FSC2026-4A2',
      title: 'Dế Mèn phiêu lưu ký',
      author: 'Tô Hoài',
      moodId: 'loved',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Thế giới loài vật thật sinh động và nhiều bài học sâu sắc.',
      reflection: 'Em thích nhất đoạn Dế Mèn và Dế Trũi kết nghĩa anh em cùng nhau chu du.',
      quizScorePercent: 75,
      keywordSolved: true,
      aiFeedbackTitle: 'Hoàn thành xuất sắc!',
      aiEncouragement: 'Em đã ghi nhớ các tình tiết nổi bật trong chuyến phiêu lưu.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(8),
    },
    {
      id: 'bk-9',
      citizenId: 'FSC2026-4A2',
      title: '10 vạn câu hỏi vì sao — Vũ trụ & Trái Đất',
      author: 'Nhiều tác giả',
      moodId: 'amazing',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 4,
      favoriteQuote: 'Mỗi câu hỏi vì sao là một cánh cửa mở ra khoa học.',
      reflection: 'Em giải đáp được vì sao bầu trời màu xanh và vì sao mặt trăng thay đổi hình dạng.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Khám phá ấn tượng!',
      aiEncouragement: 'Em có nền tảng kiến thức tự nhiên rất tốt.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(14),
    },
    {
      id: 'bk-10',
      citizenId: 'FSC2026-4A2',
      title: 'Hai vạn dặm dưới đáy biển',
      author: 'Jules Verne',
      moodId: 'amazing',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Đại dương ẩn chứa vô vàn kỳ quan đang chờ con người khám phá.',
      reflection: 'Con tàu Nautilus của thuyền trưởng Nemo khiến em mê mẩn từ chương đầu tiên.',
      quizScorePercent: 75,
      keywordSolved: false,
      aiFeedbackTitle: 'Độc giả khám phá xuất sắc!',
      aiEncouragement: 'Chuyến hải hành cùng tàu Nautilus đã được ghi dấu vào Hộ chiếu.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(39),
    },
    {
      id: 'bk-11',
      citizenId: 'FSC2026-5A1',
      title: 'Hoàng tử bé (Bản minh họa đặc biệt)',
      author: 'Antoine de Saint-Exupéry',
      moodId: 'reflective',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Bạn mãi mãi có trách nhiệm với những gì bạn đã cảm hóa.',
      reflection: 'Mỗi hành tinh nhỏ là một bài học về cách người lớn đôi khi quên mất điều thực sự quan trọng.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Cảm nhận sâu sắc!',
      aiEncouragement: 'Nhã Thy nắm bắt rất rõ thông điệp nhân văn của câu chuyện.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(4),
    },
    {
      id: 'bk-12',
      citizenId: 'FSC2026-5A1',
      title: 'Không gia đình',
      author: 'Hector Malot',
      moodId: 'reflective',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Nghị lực và lòng nhân ái sẽ soi đường qua mọi gian khó.',
      reflection: 'Cậu bé Rémi và cụ Vitalis dạy em biết kiên cường và yêu thương động vật.',
      quizScorePercent: 75,
      keywordSolved: true,
      aiFeedbackTitle: 'Vượt qua thử thách!',
      aiEncouragement: 'Em hiểu sâu sắc tình thầy trò giữa cụ Vitalis và Rémi.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(12),
    },
    {
      id: 'bk-13',
      citizenId: 'FSC2026-4A2',
      title: 'Chuyện con mèo dạy hải âu bay',
      author: 'Luis Sepúlveda',
      moodId: 'loved',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Thật dễ để yêu thương một kẻ giống mình, nhưng yêu thương một kẻ khác mình thật khó.',
      reflection: 'Tình thương vượt qua mọi sự khác biệt giữa mèo và hải âu rất đáng trân quý.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Tuyệt vời!',
      aiEncouragement: 'Em đã trả lời chính xác 100% các câu hỏi.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(29),
    },
    {
      id: 'bk-14',
      citizenId: 'FSC2026-4A2',
      title: 'Sự tích quả dưa hấu',
      author: 'Truyện cổ tích Việt Nam',
      moodId: 'interesting',
      moodScore: 4,
      contentRating: 5,
      engagingRating: 4,
      valueRating: 5,
      favoriteQuote: 'Của biếu là của lo, của cho là của nợ — lao động tự lực mới là bền vững.',
      reflection: 'Mai An Tiêm rất chăm chỉ và không nản chí dù ở ngoài đảo hoang.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Rất đáng khen!',
      aiEncouragement: 'Minh Khôi nhớ rõ ý nghĩa về tinh thần tự lập của Mai An Tiêm.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(5),
    },
    {
      id: 'bk-15',
      citizenId: 'FSC2026-5A1',
      title: 'Tôi thấy hoa vàng trên cỏ xanh',
      author: 'Nguyễn Nhật Ánh',
      moodId: 'loved',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Tuổi thơ đẹp nhất là khi ta biết yêu thương và chia sẻ cùng người thân.',
      reflection: 'Những trang viết trong trẻo về tình anh em giữa Thiều và Tường khiến em rất xúc động.',
      quizScorePercent: 90,
      keywordSolved: true,
      aiFeedbackTitle: 'Đạt dấu xác nhận!',
      aiEncouragement: 'Em đọc rất chăm chú và nhớ rõ các nhân vật.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(15),
    },
    {
      id: 'bk-16',
      citizenId: 'FSC2026-4A2',
      title: 'Totto-chan bên cửa sổ',
      author: 'Kuroyanagi Tetsuko',
      moodId: 'amazing',
      moodScore: 5,
      contentRating: 5,
      engagingRating: 5,
      valueRating: 5,
      favoriteQuote: 'Mỗi đứa trẻ đều có một tài năng riêng đáng được lắng nghe.',
      reflection: 'Em ước gì lớp học của mình cũng có một buổi dã ngoại cùng những câu chuyện thật hay.',
      quizScorePercent: 100,
      keywordSolved: true,
      aiFeedbackTitle: 'Đọc hiểu tuyệt vời!',
      aiEncouragement: 'Minh Khôi có cảm nhận rất trong trẻo và giàu cảm xúc.',
      aiStampTitle: 'ĐÃ XÁC NHẬN ĐỌC HIỂU',
      completedAt: daysAgoIso(7),
    },
  ];
}

const DEFAULT_LIBRARY_LINKS: LibraryLinks = {
  literature: 'https://thuvien.vn/van-hoc-thieu-nhi',
  science: 'https://thuvien.vn/khoa-hoc-kham-pha',
  lifeSkills: 'https://thuvien.vn/ky-nang-song',
};

interface SupabaseStudentRow {
  citizen_id: string;
  full_name: string;
  class_name: string;
  school_year: string;
  nickname: string;
  favorite_genre: string;
  gender: StudentGender | string;
  avatar_stamp: AvatarStampId | string;
  avatar_photo?: string | null;
  source_batch_id?: string | null;
  source_file_name?: string | null;
  in_roster: boolean;
  passport_activated: boolean;
  created_at: string;
  updated_at?: string;
}

interface SupabaseRosterBatchRow {
  id: string;
  file_name: string;
  uploaded_at: string;
  uploaded_by: string;
  student_count: number;
  student_ids: string[] | null;
}

function toSupabaseStudentRow(
  citizen?: CitizenProfile,
  roster?: SchoolRosterStudent
): SupabaseStudentRow {
  const citizenId = normalizeCitizenId(citizen?.citizenId ?? roster?.citizenId ?? '');
  const fullName = (citizen?.fullName ?? roster?.fullName ?? '').trim();
  const className = (citizen?.className ?? roster?.className ?? 'FSC').trim() || 'FSC';
  const schoolYear =
    (citizen?.schoolYear ?? roster?.schoolYear ?? getCurrentSchoolYear()).trim() ||
    getCurrentSchoolYear();
  const resolvedGender: StudentGender =
    citizen?.gender ?? roster?.gender ?? inferGenderFromName(fullName);
  const firstToken = fullName.split(/\s+/).filter(Boolean).pop() || 'Reader';

  return {
    citizen_id: citizenId,
    full_name: fullName,
    class_name: className,
    school_year: schoolYear,
    nickname: (citizen?.nickname ?? roster?.nickname ?? `Reader ${firstToken}`).trim(),
    favorite_genre:
      (citizen?.favoriteGenre ?? roster?.favoriteGenre ?? 'Văn học thiếu nhi, Khám phá').trim(),
    gender: resolvedGender,
    avatar_stamp: citizen?.avatarStamp ?? 'book',
    avatar_photo: citizen?.avatarPhoto ?? null,
    source_batch_id: citizen?.sourceBatchId ?? roster?.sourceBatchId ?? null,
    source_file_name: citizen?.sourceFileName ?? roster?.sourceFileName ?? null,
    in_roster: Boolean(roster),
    passport_activated: Boolean(citizen),
    created_at: citizen?.createdAt ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function rowToCitizenProfile(row: SupabaseStudentRow): CitizenProfile {
  const gender: StudentGender =
    row.gender === 'female' ? 'female' : row.gender === 'male' ? 'male' : inferGenderFromName(row.full_name);
  const stamp = (row.avatar_stamp || 'book') as AvatarStampId;
  return {
    citizenId: normalizeCitizenId(row.citizen_id),
    fullName: String(row.full_name ?? '').trim(),
    className: String(row.class_name ?? 'FSC').trim() || 'FSC',
    schoolYear: String(row.school_year ?? getCurrentSchoolYear()).trim() || getCurrentSchoolYear(),
    nickname: String(row.nickname ?? '').trim() || 'Reader',
    favoriteGenre: String(row.favorite_genre ?? '').trim() || 'Văn học thiếu nhi, Khám phá',
    gender,
    avatarStamp: stamp,
    avatarPhoto: row.avatar_photo || getDefaultPortraitForGender(gender),
    createdAt: row.created_at || new Date().toISOString(),
    sourceBatchId: row.source_batch_id || undefined,
    sourceFileName: row.source_file_name || undefined,
  };
}

function rowToRosterStudent(row: SupabaseStudentRow): SchoolRosterStudent {
  const gender: StudentGender =
    row.gender === 'female' ? 'female' : row.gender === 'male' ? 'male' : inferGenderFromName(row.full_name);
  return {
    citizenId: normalizeCitizenId(row.citizen_id),
    fullName: String(row.full_name ?? '').trim(),
    className: String(row.class_name ?? 'FSC').trim() || 'FSC',
    schoolYear: String(row.school_year ?? getCurrentSchoolYear()).trim() || getCurrentSchoolYear(),
    gender,
    nickname: row.nickname || undefined,
    favoriteGenre: row.favorite_genre || undefined,
    sourceBatchId: row.source_batch_id || undefined,
    sourceFileName: row.source_file_name || undefined,
  };
}

async function upsertStudentRowsInChunks(rows: SupabaseStudentRow[]): Promise<void> {
  if (!isSupabaseConfigured() || rows.length === 0) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const CHUNK_SIZE = 100;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from(SUPABASE_STUDENTS_TABLE)
      .upsert(chunk, { onConflict: 'citizen_id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Không thể lưu dữ liệu học sinh lên Supabase'));
    }
  }
}

async function upsertSingleStudentRowStrict(row: SupabaseStudentRow): Promise<SupabaseStudentRow> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from(SUPABASE_STUDENTS_TABLE)
    .upsert(row, { onConflict: 'citizen_id' })
    .select('*')
    .single();
  if (error) {
    throw new Error(
      formatSupabaseError(error, 'Supabase từ chối lưu hồ sơ học sinh')
    );
  }
  return (data as SupabaseStudentRow | null) ?? row;
}

async function syncSingleStudentRowToSupabase(citizenId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const normalized = normalizeCitizenId(citizenId);
  if (!normalized) return;
  const citizen = getAllCitizens().find((c) => normalizeCitizenId(c.citizenId) === normalized);
  const roster = getSchoolRoster().find((r) => normalizeCitizenId(r.citizenId) === normalized);
  if (!citizen && !roster) return;
  await upsertStudentRowsInChunks([toSupabaseStudentRow(citizen, roster)]).catch(() => undefined);
}

export function ensureCitizenInMemory(profile: CitizenProfile): void {
  const normalized = normalizeCitizenId(profile.citizenId);
  if (!normalized) return;
  const normalizedProfile: CitizenProfile = { ...profile, citizenId: normalized };
  const existing = getAllCitizens();
  const idx = existing.findIndex((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (idx === -1) {
    memoryCitizensStore = [normalizedProfile, ...existing];
  } else {
    const next = [...existing];
    next[idx] = { ...existing[idx], ...normalizedProfile };
    memoryCitizensStore = next;
  }
}

export function ensureCitizenExistsFromRemoteProgress(
  userId: string,
  fullName?: string,
  className?: string
): void {
  const normalized = normalizeCitizenId(userId);
  if (!normalized) return;
  const existing = getAllCitizens().find((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (existing) return;
  const cleanName = String(fullName ?? '').trim();
  if (!cleanName) return;
  const resolvedGender = inferGenderFromName(cleanName);
  const firstToken = cleanName.split(/\s+/).filter(Boolean).pop() || 'Reader';
  const created: CitizenProfile = {
    citizenId: normalized,
    fullName: cleanName,
    className: String(className ?? 'FSC').trim() || 'FSC',
    schoolYear: getCurrentSchoolYear(),
    nickname: `Reader ${firstToken}`,
    favoriteGenre: 'Văn học thiếu nhi, Khám phá',
    gender: resolvedGender,
    avatarStamp: 'book',
    avatarPhoto: getDefaultPortraitForGender(resolvedGender),
    createdAt: new Date().toISOString(),
  };
  memoryCitizensStore = [created, ...getAllCitizens()];
}

export function isBookApproved(book: BookRecord): boolean {
  return (book.approvalStatus ?? 'approved') === 'approved';
}

export function isBookPending(book: BookRecord): boolean {
  return book.approvalStatus === 'pending';
}

export function isBookRejected(book: BookRecord): boolean {
  return book.approvalStatus === 'rejected';
}

export function getAllCitizens(): CitizenProfile[] {
  if (memoryCitizensStore === null) {
    memoryCitizensStore = isSupabaseConfigured() ? [] : buildSeedCitizens();
  }
  return [...memoryCitizensStore];
}

export function getAllBooks(): BookRecord[] {
  if (memoryBooksStore === null) {
    memoryBooksStore = isSupabaseConfigured() ? [] : buildSeedBooks();
  }
  return [...memoryBooksStore];
}

function setAllBooksInMemory(next: BookRecord[]): void {
  memoryBooksStore = [...next];
}

export function getBooksForCitizen(citizenId: string): BookRecord[] {
  const normalized = normalizeCitizenId(citizenId);
  return getAllBooks()
    .filter((b) => normalizeCitizenId(b.citizenId) === normalized)
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
}

export function replaceRemoteCitizenBooks(citizenId: string, remoteBooks: BookRecord[]): BookRecord[] {
  const normalized = normalizeCitizenId(citizenId);
  const otherBooks = getAllBooks().filter((b) => normalizeCitizenId(b.citizenId) !== normalized);
  const cleanedRemote = remoteBooks
    .filter((b) => b && typeof b.id === 'string' && typeof b.title === 'string')
    .map((b) => ({ ...b, citizenId: normalized }));
  const merged = [...cleanedRemote, ...otherBooks].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );
  setAllBooksInMemory(merged);
  return merged;
}

export function getSchoolRoster(): SchoolRosterStudent[] {
  if (memoryRosterStore === null) {
    memoryRosterStore = isSupabaseConfigured() ? [] : buildSeedRoster();
  }
  return [...memoryRosterStore];
}

export function getRosterBatches(): RosterUploadBatch[] {
  if (memoryRosterBatchesStore === null) {
    memoryRosterBatchesStore = [];
  }
  return [...memoryRosterBatchesStore];
}

export function getLibraryLinks(): LibraryLinks {
  if (memoryLibraryLinksStore === null) {
    memoryLibraryLinksStore = { ...DEFAULT_LIBRARY_LINKS };
  }
  return { ...memoryLibraryLinksStore };
}

export function saveLibraryLinks(links: LibraryLinks): LibraryLinks {
  const cleaned: LibraryLinks = {
    literature: links.literature.trim(),
    science: links.science.trim(),
    lifeSkills: links.lifeSkills.trim(),
  };
  memoryLibraryLinksStore = cleaned;
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from(SUPABASE_APP_SETTINGS_TABLE)
        .upsert(
          { key: 'library_links', value: cleaned, updated_at: new Date().toISOString() },
          { onConflict: 'key' }
        )
        .then(() => undefined, () => undefined);
    }
  }
  return cleaned;
}

export function getSavedSessionCitizenId(): string | null {
  if (memoryActiveSessionCitizenId) {
    return memoryActiveSessionCitizenId;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(SESSION_CITIZEN_ID_KEY);
      if (stored) {
        const normalized = normalizeCitizenId(stored);
        if (normalized) {
          memoryActiveSessionCitizenId = normalized;
          return normalized;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return null;
}

export function saveSessionCitizenId(citizenId: string | null): void {
  const normalized = citizenId ? normalizeCitizenId(citizenId) : null;
  memoryActiveSessionCitizenId = normalized;
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(SESSION_CITIZEN_ID_KEY, normalized);
      } else {
        window.localStorage.removeItem(SESSION_CITIZEN_ID_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
  }
}

export function saveCitizenSessionCache(
  citizen: CitizenProfile,
  books: BookRecord[]
): void {
  const normalized = normalizeCitizenId(citizen.citizenId);
  if (!normalized) return;
  ensureCitizenInMemory({ ...citizen, citizenId: normalized });
  replaceRemoteCitizenBooks(normalized, books);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        `${CITIZEN_BUNDLE_CACHE_PREFIX}${normalized}`,
        JSON.stringify({
          citizen: { ...citizen, citizenId: normalized },
          books,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function loadCitizenSessionCache(citizenId: string): {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
} | null {
  const normalized = normalizeCitizenId(citizenId);
  if (!normalized || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${CITIZEN_BUNDLE_CACHE_PREFIX}${normalized}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      citizen?: CitizenProfile;
      books?: BookRecord[];
    };
    if (!parsed?.citizen?.citizenId) return null;
    const cachedCitizen: CitizenProfile = {
      ...parsed.citizen,
      citizenId: normalizeCitizenId(parsed.citizen.citizenId),
    };
    const cachedBooks = Array.isArray(parsed.books) ? parsed.books : [];
    ensureCitizenInMemory(cachedCitizen);
    replaceRemoteCitizenBooks(normalized, cachedBooks);
    return {
      citizen: cachedCitizen,
      stats: computeCitizenStats(normalized),
      books: getBooksForCitizen(normalized),
    };
  } catch {
    return null;
  }
}

export function getYearWindow(now = new Date()): { start: Date; end: Date; label: string } {
  const startYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const start = new Date(startYear, 6, 1, 0, 0, 0, 0);
  const end = new Date(startYear + 1, 6, 1, 0, 0, 0, 0);
  return {
    start,
    end,
    label: `01/07/${startYear} - 01/07/${startYear + 1}`,
  };
}

export function getMonthWindow(now = new Date()): { start: Date; end: Date; label: string; nextLabel: string } {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  const fmt = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return {
    start,
    end,
    label: `${fmt(start)} - ${fmt(end)}`,
    nextLabel: fmt(end),
  };
}

const LEGACY_CLIENT_ADMIN_KEYS = [
  'hcds_admin_emails_v4',
  'hcds_primary_admin_email_v4',
  'hcds_admin_session_email_v4',
  'hcds_admin_session_email_v5',
  'hcds_admin_pw_hashes_v5',
  'hcds_viewer_emails_v4',
];

export function purgeLegacyClientAdminStorage(): void {
  if (typeof window === 'undefined') return;
  for (const key of LEGACY_CLIENT_ADMIN_KEYS) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  }
}

const VI_COLLATOR = new Intl.Collator('vi');

/**
 * Fast O(N log N + B) batch statistics & ranking calculator for all citizens.
 * Avoids the O(N^2 log N) bottleneck when rendering large school rosters (500–5,000+ students).
 */
export function computeAllCitizenStats(
  allBooks?: BookRecord[],
  allCitizens?: CitizenProfile[]
): Map<string, CitizenStats> {
  const everyBook = allBooks ?? getAllBooks();
  const everyCitizen = allCitizens ?? getAllCitizens();

  const now = new Date();
  const nowMs = now.getTime();
  const mWin = getMonthWindow(now);
  const yWin = getYearWindow(now);
  const mStart = mWin.start.getTime();
  const mEnd = mWin.end.getTime();
  const yStart = yWin.start.getTime();
  const yEnd = yWin.end.getTime();

  interface Acc {
    totalBooks: number;
    pendingBooks: number;
    monthlyBooks: number;
    yearlyBooks: number;
    quizSum: number;
    monthlyQuizSum: number;
    yearlyQuizSum: number;
    ratingSum: number;
    lastReadMs: number;
    lastReadAt: string | null;
  }

  const accByCid = new Map<string, Acc>();

  for (const book of everyBook) {
    const cid = normalizeCitizenId(book.citizenId);
    let acc = accByCid.get(cid);
    if (!acc) {
      acc = {
        totalBooks: 0,
        pendingBooks: 0,
        monthlyBooks: 0,
        yearlyBooks: 0,
        quizSum: 0,
        monthlyQuizSum: 0,
        yearlyQuizSum: 0,
        ratingSum: 0,
        lastReadMs: -1,
        lastReadAt: null,
      };
      accByCid.set(cid, acc);
    }

    if (isBookPending(book)) {
      acc.pendingBooks += 1;
      continue;
    }
    if (!isBookApproved(book)) continue;

    acc.totalBooks += 1;
    acc.quizSum += book.quizScorePercent;
    acc.ratingSum += (book.contentRating + book.engagingRating + book.valueRating) / 3;

    const t = new Date(book.completedAt).getTime();
    if (!Number.isNaN(t)) {
      if (t > acc.lastReadMs) {
        acc.lastReadMs = t;
        acc.lastReadAt = book.completedAt;
      }
      if (t >= mStart && t < mEnd) {
        acc.monthlyBooks += 1;
        acc.monthlyQuizSum += book.quizScorePercent;
      }
      if (t >= yStart && t < yEnd) {
        acc.yearlyBooks += 1;
        acc.yearlyQuizSum += book.quizScorePercent;
      }
    }
  }

  interface RankItem {
    cid: string;
    name: string;
    total: number;
    avgTotal: number;
    monthly: number;
    avgMonthly: number;
    yearly: number;
    avgYearly: number;
  }

  const rankItems: RankItem[] = everyCitizen.map((c) => {
    const cid = normalizeCitizenId(c.citizenId);
    const acc = accByCid.get(cid);
    const total = acc?.totalBooks ?? 0;
    const monthly = acc?.monthlyBooks ?? 0;
    const yearly = acc?.yearlyBooks ?? 0;
    return {
      cid,
      name: c.fullName,
      total,
      avgTotal: total > 0 ? (acc?.quizSum ?? 0) / total : 0,
      monthly,
      avgMonthly: monthly > 0 ? (acc?.monthlyQuizSum ?? 0) / monthly : 0,
      yearly,
      avgYearly: yearly > 0 ? (acc?.yearlyQuizSum ?? 0) / yearly : 0,
    };
  });

  const overallRankMap = new Map<string, number>();
  [...rankItems]
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.avgTotal !== a.avgTotal) return b.avgTotal - a.avgTotal;
      return VI_COLLATOR.compare(a.name, b.name);
    })
    .forEach((item, idx) => overallRankMap.set(item.cid, idx + 1));

  const monthlyRankMap = new Map<string, number>();
  [...rankItems]
    .sort((a, b) => {
      if (b.monthly !== a.monthly) return b.monthly - a.monthly;
      if (b.avgMonthly !== a.avgMonthly) return b.avgMonthly - a.avgMonthly;
      return VI_COLLATOR.compare(a.name, b.name);
    })
    .forEach((item, idx) => monthlyRankMap.set(item.cid, idx + 1));

  const yearlyRankMap = new Map<string, number>();
  [...rankItems]
    .sort((a, b) => {
      if (b.yearly !== a.yearly) return b.yearly - a.yearly;
      if (b.avgYearly !== a.avgYearly) return b.avgYearly - a.avgYearly;
      return VI_COLLATOR.compare(a.name, b.name);
    })
    .forEach((item, idx) => yearlyRankMap.set(item.cid, idx + 1));

  const fallbackRank = everyCitizen.length + 1;
  const result = new Map<string, CitizenStats>();

  for (const c of everyCitizen) {
    const cid = normalizeCitizenId(c.citizenId);
    const acc = accByCid.get(cid);
    const totalBooks = acc?.totalBooks ?? 0;
    const pendingBooks = acc?.pendingBooks ?? 0;
    const monthlyBooks = acc?.monthlyBooks ?? 0;
    const yearlyBooks = acc?.yearlyBooks ?? 0;
    const avgQuizScore = totalBooks > 0 ? Math.round((acc?.quizSum ?? 0) / totalBooks) : 0;
    const avgBookRating =
      totalBooks > 0 ? Number(((acc?.ratingSum ?? 0) / totalBooks).toFixed(1)) : 0;
    const lastReadAt = acc?.lastReadAt ?? null;
    const daysSinceLastRead =
      acc && acc.lastReadMs >= 0
        ? Math.max(0, Math.floor((nowMs - acc.lastReadMs) / (1000 * 60 * 60 * 24)))
        : null;

    const trophyProgress = computeTrophyProgress(totalBooks);

    result.set(cid, {
      totalBooks,
      pendingBooks,
      monthlyBooks,
      yearlyBooks,
      avgQuizScore,
      avgBookRating,
      lastReadAt,
      daysSinceLastRead,
      stage: getStageForBookCount(totalBooks),
      bonusStars: trophyProgress.totalStars,
      trophyProgress,
      monthlyRank: monthlyRankMap.get(cid) ?? fallbackRank,
      yearlyRank: yearlyRankMap.get(cid) ?? fallbackRank,
      overallRank: overallRankMap.get(cid) ?? fallbackRank,
    });
  }

  return result;
}

export function computeCitizenStats(
  citizenId: string,
  allBooks?: BookRecord[],
  allCitizens?: CitizenProfile[]
): CitizenStats {
  const normalized = normalizeCitizenId(citizenId);
  const everyBook = allBooks ?? getAllBooks();
  const everyCitizen = allCitizens ?? getAllCitizens();
  const statsMap = computeAllCitizenStats(everyBook, everyCitizen);
  const existing = statsMap.get(normalized);
  if (existing) return existing;

  const fallbackRank = everyCitizen.length + 1;
  return {
    totalBooks: 0,
    pendingBooks: 0,
    monthlyBooks: 0,
    yearlyBooks: 0,
    avgQuizScore: 0,
    avgBookRating: 0,
    lastReadAt: null,
    daysSinceLastRead: null,
    stage: getStageForBookCount(0),
    bonusStars: 0,
    trophyProgress: computeTrophyProgress(0),
    monthlyRank: fallbackRank,
    yearlyRank: fallbackRank,
    overallRank: fallbackRank,
  };
}

export function getCitizenBundle(citizenId: string): {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
} | null {
  const normalized = normalizeCitizenId(citizenId);
  const citizens = getAllCitizens();
  const citizen = citizens.find((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (!citizen) return null;
  const allBooks = getAllBooks();
  const books = allBooks
    .filter((b) => normalizeCitizenId(b.citizenId) === normalized)
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  return {
    citizen,
    stats: computeCitizenStats(normalized, allBooks, citizens),
    books,
  };
}

function normalizeClassNameForMatch(value: string): string {
  return value
    .trim()
    .replace(/^l[ơớởỡợo]p\s*/i, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function loginCitizen(
  fullName: string,
  citizenId: string,
  className?: string
): {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
} {
  const normalized = normalizeCitizenId(citizenId);
  const cleanedName = fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanedClass = (className ?? '').trim();
  if (!normalized || !cleanedName || !cleanedClass) {
    throw new Error('Vui lòng nhập đầy đủ Họ và tên, Mã ID học sinh và Lớp học.');
  }
  const normalizedInputClass = normalizeClassNameForMatch(cleanedClass);
  let bundle = getCitizenBundle(normalized);

  // If student exists in the uploaded school roster but hasn't activated a local passport yet, auto-activate!
  if (!bundle) {
    const rosterMatch = getSchoolRoster().find(
      (s) => normalizeCitizenId(s.citizenId) === normalized
    );
    if (rosterMatch) {
      if (rosterMatch.fullName.trim().toLowerCase().replace(/\s+/g, ' ') !== cleanedName) {
        throw new Error(
          `Họ và tên chưa khớp với mã ID "${normalized}". Vui lòng kiểm tra lại chính tả có dấu.`
        );
      }
      const rosterClassNorm = normalizeClassNameForMatch(rosterMatch.className || '');
      if (rosterClassNorm && rosterClassNorm !== 'FSC' && rosterClassNorm !== normalizedInputClass) {
        throw new Error(
          `Lớp "${cleanedClass}" chưa khớp với hồ sơ mã ID "${normalized}". Vui lòng kiểm tra lại lớp học.`
        );
      }
      const resolvedGender = rosterMatch.gender ?? inferGenderFromName(rosterMatch.fullName);
      const firstToken = rosterMatch.fullName.split(/\s+/).filter(Boolean).pop() || 'Reader';
      const created: CitizenProfile = {
        citizenId: normalized,
        fullName: rosterMatch.fullName,
        className:
          rosterClassNorm && rosterClassNorm !== 'FSC' ? rosterMatch.className : cleanedClass,
        schoolYear: rosterMatch.schoolYear || getCurrentSchoolYear(),
        nickname: rosterMatch.nickname || `Reader ${firstToken}`,
        favoriteGenre: rosterMatch.favoriteGenre || 'Văn học thiếu nhi, Khám phá',
        gender: resolvedGender,
        avatarStamp: 'book',
        avatarPhoto: getDefaultPortraitForGender(resolvedGender),
        createdAt: new Date().toISOString(),
        sourceBatchId: rosterMatch.sourceBatchId,
        sourceFileName: rosterMatch.sourceFileName,
      };
      memoryCitizensStore = [created, ...getAllCitizens()];
      bundle = getCitizenBundle(normalized);
      void syncSingleStudentRowToSupabase(normalized);
    }
  }

  if (!bundle) {
    throw new Error(
      `Không tìm thấy Hộ chiếu mang mã "${normalized}". Nếu bạn chưa có Hộ chiếu, hãy chọn mục "Đăng ký mới".`
    );
  }
  if (bundle.citizen.fullName.trim().toLowerCase().replace(/\s+/g, ' ') !== cleanedName) {
    throw new Error(
      `Họ và tên chưa khớp với mã ID "${normalized}". Vui lòng kiểm tra lại chính tả có dấu.`
    );
  }
  const existingClassNorm = normalizeClassNameForMatch(bundle.citizen.className || '');
  if (existingClassNorm && existingClassNorm !== 'FSC') {
    if (existingClassNorm !== normalizedInputClass) {
      throw new Error(
        `Lớp "${cleanedClass}" chưa khớp với hồ sơ mã ID "${normalized}". Vui lòng kiểm tra lại lớp học.`
      );
    }
  } else {
    // Save student's class if profile had no specific class yet
    memoryCitizensStore = getAllCitizens().map((c) =>
      normalizeCitizenId(c.citizenId) === normalized ? { ...c, className: cleanedClass } : c
    );
    bundle = getCitizenBundle(normalized) ?? bundle;
    void syncSingleStudentRowToSupabase(normalized);
  }
  saveSessionCitizenId(normalized);
  return bundle;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

export async function loginCitizenAsync(
  fullName: string,
  citizenId: string,
  className: string
): Promise<{
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
}> {
  const normalized = normalizeCitizenId(citizenId);
  const cleanedName = fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanedClass = (className ?? '').trim();

  if (!normalized || !cleanedName || !cleanedClass) {
    throw new Error('Vui lòng nhập đầy đủ Họ và tên, Mã ID học sinh và Lớp học.');
  }

  if (isSupabaseConfigured()) {
    const supabase = requireSupabaseClient();
    const escapedPattern = `%${escapeLikePattern(normalized)}%`;

    const [studentsRes, progressRes] = await Promise.all([
      supabase
        .from(SUPABASE_STUDENTS_TABLE)
        .select('*')
        .ilike('citizen_id', escapedPattern)
        .limit(25),
      supabase
        .from(SUPABASE_USER_READING_DATA_TABLE)
        .select('user_id, full_name, class_name, reading_history, checkins')
        .ilike('user_id', escapedPattern)
        .limit(25),
    ]);

    if (studentsRes.error) {
      throw new Error(
        formatSupabaseError(studentsRes.error, 'Không thể kiểm tra Mã ID học sinh trên Supabase')
      );
    }
    if (progressRes.error) {
      // Non-fatal only if table doesn't exist yet while students succeeded, otherwise surface error
      const code = String((progressRes.error as { code?: string }).code ?? '');
      if (code !== '42P01' && code !== 'PGRST205') {
        throw new Error(
          formatSupabaseError(
            progressRes.error,
            'Không thể kiểm tra tiến độ đọc sách từ Supabase'
          )
        );
      }
    }

    const studentRows = (studentsRes.data ?? []) as SupabaseStudentRow[];
    const matchedStudent = studentRows.find(
      (r) => normalizeCitizenId(String(r.citizen_id ?? '')) === normalized
    );

    const progressRows = (progressRes.data ?? []) as Array<{
      user_id?: string;
      full_name?: string;
      class_name?: string;
      reading_history?: unknown;
      checkins?: unknown;
    }>;
    const matchedProgress = progressRows.find(
      (r) => normalizeCitizenId(String(r.user_id ?? '')) === normalized
    );

    if (!matchedStudent && !matchedProgress) {
      throw new Error(
        `Không tìm thấy Hộ chiếu mang mã "${normalized}". Nếu bạn chưa có Hộ chiếu, hãy chọn mục "Đăng ký mới".`
      );
    }

    if (matchedStudent) {
      const citizenObj = rowToCitizenProfile(matchedStudent);
      const rosterObj = rowToRosterStudent(matchedStudent);
      ensureCitizenInMemory(citizenObj);
      if (matchedStudent.in_roster) {
        const others = getSchoolRoster().filter(
          (r) => normalizeCitizenId(r.citizenId) !== normalized
        );
        memoryRosterStore = [rosterObj, ...others];
      }
    } else if (matchedProgress) {
      const remoteName = String(matchedProgress.full_name ?? '').trim() || fullName.trim();
      const remoteClass = String(matchedProgress.class_name ?? '').trim() || cleanedClass;
      const resolvedGender = inferGenderFromName(remoteName);
      const firstToken = remoteName.split(/\s+/).filter(Boolean).pop() || 'Reader';
      const restoredCitizen: CitizenProfile = {
        citizenId: normalized,
        fullName: remoteName,
        className: remoteClass,
        schoolYear: getCurrentSchoolYear(),
        nickname: `Reader ${firstToken}`,
        favoriteGenre: 'Văn học thiếu nhi, Khám phá',
        gender: resolvedGender,
        avatarStamp: 'book',
        avatarPhoto: getDefaultPortraitForGender(resolvedGender),
        createdAt: new Date().toISOString(),
      };
      ensureCitizenInMemory(restoredCitizen);
    }

    // Hydrate reading history / checkins fetched from Supabase before validating/returning
    if (matchedProgress) {
      const byId = new Map<string, BookRecord>();
      const ingest = (rawList: unknown) => {
        const arr =
          typeof rawList === 'string'
            ? (() => {
                try {
                  return JSON.parse(rawList);
                } catch {
                  return [];
                }
              })()
            : rawList;
        if (!Array.isArray(arr)) return;
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as BookRecord;
          if (typeof rec.id === 'string' && typeof rec.title === 'string') {
            byId.set(rec.id, rec);
          }
        }
      };
      ingest(matchedProgress.checkins);
      ingest(matchedProgress.reading_history);
      replaceRemoteCitizenBooks(normalized, Array.from(byId.values()));
    }

    const bundle = loginCitizen(fullName, normalized, cleanedClass);

    // Ensure student row is marked activated & updated in Supabase if needed
    const needsActivationUpdate =
      !matchedStudent ||
      !matchedStudent.passport_activated ||
      normalizeClassNameForMatch(matchedStudent.class_name || '') === '' ||
      normalizeClassNameForMatch(matchedStudent.class_name || '') === 'FSC';
    if (needsActivationUpdate) {
      const rosterMatch = getSchoolRoster().find(
        (r) => normalizeCitizenId(r.citizenId) === normalized
      );
      await upsertSingleStudentRowStrict(toSupabaseStudentRow(bundle.citizen, rosterMatch));
    }

    saveCitizenSessionCache(bundle.citizen, bundle.books);
    return bundle;
  }

  const bundle = loginCitizen(fullName, citizenId, className);
  saveCitizenSessionCache(bundle.citizen, bundle.books);
  return bundle;
}

export function registerCitizen(input: {
  fullName: string;
  citizenId: string;
  className: string;
  schoolYear: string;
  nickname: string;
  favoriteGenre: string;
  gender?: StudentGender;
  avatarStamp?: AvatarStampId;
}): {
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
} {
  const normalized = normalizeCitizenId(input.citizenId);
  const fullName = input.fullName.trim();
  const nickname = input.nickname.trim();
  const favoriteGenre = input.favoriteGenre.trim();
  const className = input.className.trim() || 'FSC';
  const schoolYear = input.schoolYear.trim() || getCurrentSchoolYear();
  const gender: StudentGender = input.gender ?? inferGenderFromName(fullName);

  if (!fullName || !normalized || !nickname || !favoriteGenre) {
    throw new Error('Vui lòng điền đầy đủ các thông tin bắt buộc để kích hoạt Hộ chiếu.');
  }

  const citizens = getAllCitizens();
  const existing = citizens.find((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (existing) {
    throw new Error(
      `Mã ID "${normalized}" đã được kích hoạt Hộ chiếu. Vui lòng chuyển sang tab "Học sinh" để đăng nhập.`
    );
  }

  const newCitizen: CitizenProfile = {
    citizenId: normalized,
    fullName,
    className,
    schoolYear,
    nickname,
    favoriteGenre,
    gender,
    avatarStamp: input.avatarStamp ?? 'book',
    avatarPhoto: getDefaultPortraitForGender(gender),
    createdAt: new Date().toISOString(),
  };

  const nextCitizens = [newCitizen, ...citizens];
  memoryCitizensStore = nextCitizens;

  const roster = getSchoolRoster();
  if (!roster.some((s) => normalizeCitizenId(s.citizenId) === normalized)) {
    memoryRosterStore = [
      { citizenId: normalized, fullName, className, schoolYear, gender, nickname, favoriteGenre },
      ...roster,
    ];
  }

  void syncSingleStudentRowToSupabase(normalized);

  saveSessionCitizenId(normalized);
  saveCitizenSessionCache(newCitizen, []);
  return {
    citizen: newCitizen,
    stats: computeCitizenStats(normalized, undefined, nextCitizens),
    books: [],
  };
}

export async function registerCitizenAsync(input: {
  fullName: string;
  citizenId: string;
  className: string;
  schoolYear: string;
  nickname: string;
  favoriteGenre: string;
  gender?: StudentGender;
  avatarStamp?: AvatarStampId;
}): Promise<{
  citizen: CitizenProfile;
  stats: CitizenStats;
  books: BookRecord[];
}> {
  const normalized = normalizeCitizenId(input.citizenId);
  const fullName = input.fullName.trim();
  const nickname = input.nickname.trim();
  const favoriteGenre = input.favoriteGenre.trim();
  const className = input.className.trim();
  const schoolYear = input.schoolYear.trim() || getCurrentSchoolYear();
  const gender: StudentGender = input.gender ?? inferGenderFromName(fullName);

  if (!fullName || !normalized || !className || !nickname || !favoriteGenre) {
    throw new Error('Vui lòng điền đầy đủ Họ và tên, Mã ID học sinh, Lớp học và thông tin Hộ chiếu.');
  }

  if (isSupabaseConfigured()) {
    const supabase = requireSupabaseClient();
    const escapedPattern = `%${escapeLikePattern(normalized)}%`;

    const { data: existingRows, error: checkErr } = await supabase
      .from(SUPABASE_STUDENTS_TABLE)
      .select('*')
      .ilike('citizen_id', escapedPattern)
      .limit(25);

    if (checkErr) {
      throw new Error(
        formatSupabaseError(checkErr, 'Không thể kiểm tra Mã ID học sinh trên Supabase')
      );
    }

    const matchedRow = ((existingRows ?? []) as SupabaseStudentRow[]).find(
      (r) => normalizeCitizenId(String(r.citizen_id ?? '')) === normalized
    );

    if (matchedRow && matchedRow.passport_activated) {
      throw new Error(
        `Mã ID "${normalized}" đã được kích hoạt Hộ chiếu trên hệ thống. Vui lòng chuyển sang tab "Học sinh" để đăng nhập.`
      );
    }

    const newCitizen: CitizenProfile = {
      citizenId: normalized,
      fullName,
      className,
      schoolYear,
      nickname,
      favoriteGenre,
      gender,
      avatarStamp: input.avatarStamp ?? 'book',
      avatarPhoto: getDefaultPortraitForGender(gender),
      createdAt: matchedRow?.created_at || new Date().toISOString(),
      sourceBatchId: matchedRow?.source_batch_id || undefined,
      sourceFileName: matchedRow?.source_file_name || undefined,
    };

    const rosterEntry: SchoolRosterStudent = {
      citizenId: normalized,
      fullName,
      className,
      schoolYear,
      gender,
      nickname,
      favoriteGenre,
      sourceBatchId: matchedRow?.source_batch_id || undefined,
      sourceFileName: matchedRow?.source_file_name || undefined,
    };

    // Strict upsert to Supabase — throws detailed error if Supabase rejects the save
    const studentRow = toSupabaseStudentRow(newCitizen, rosterEntry);
    if (matchedRow?.citizen_id) {
      studentRow.citizen_id = matchedRow.citizen_id;
    }
    const savedRow = await upsertSingleStudentRowStrict(studentRow);
    const savedCitizen = rowToCitizenProfile(savedRow);

    ensureCitizenInMemory(savedCitizen);
    const otherRoster = getSchoolRoster().filter(
      (s) => normalizeCitizenId(s.citizenId) !== normalized
    );
    memoryRosterStore = [rosterEntry, ...otherRoster];

    saveSessionCitizenId(normalized);
    const existingBooks = getBooksForCitizen(normalized);
    saveCitizenSessionCache(savedCitizen, existingBooks);

    return {
      citizen: savedCitizen,
      stats: computeCitizenStats(normalized),
      books: existingBooks,
    };
  }

  return registerCitizen(input);
}

export function updateCitizenProfile(
  citizenId: string,
  patch: {
    fullName?: string;
    className: string;
    schoolYear: string;
    nickname: string;
    favoriteGenre: string;
    gender?: StudentGender;
  }
): { citizen: CitizenProfile; stats: CitizenStats; books: BookRecord[] } {
  const normalized = normalizeCitizenId(citizenId);
  const citizens = getAllCitizens();
  const idx = citizens.findIndex((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (idx === -1) {
    throw new Error('Không tìm thấy tài khoản công dân đọc sách để cập nhật.');
  }

  const current = citizens[idx];
  const nextFullName = patch.fullName?.trim() || current.fullName;
  const nextGender: StudentGender =
    patch.gender ?? current.gender ?? inferGenderFromName(nextFullName);
  const nextAvatarPhoto =
    patch.gender && isPresetReaderPortrait(current.avatarPhoto)
      ? getDefaultPortraitForGender(nextGender)
      : current.avatarPhoto;

  const updated: CitizenProfile = {
    ...current,
    fullName: nextFullName,
    className: patch.className.trim() || current.className,
    schoolYear: patch.schoolYear.trim() || current.schoolYear,
    nickname: patch.nickname.trim() || current.nickname,
    favoriteGenre: patch.favoriteGenre.trim() || current.favoriteGenre,
    gender: nextGender,
    avatarPhoto: nextAvatarPhoto,
  };
  citizens[idx] = updated;
  memoryCitizensStore = citizens;

  const roster = getSchoolRoster();
  const rIdx = roster.findIndex((r) => normalizeCitizenId(r.citizenId) === normalized);
  if (rIdx !== -1) {
    roster[rIdx] = {
      ...roster[rIdx],
      fullName: updated.fullName,
      className: updated.className,
      schoolYear: updated.schoolYear,
    };
    memoryRosterStore = roster;
  }

  void syncSingleStudentRowToSupabase(normalized);

  const bundle = getCitizenBundle(normalized);
  if (!bundle) throw new Error('Không thể tải lại dữ liệu Hộ chiếu.');
  return bundle;
}

export function updateCitizenAvatar(
  citizenId: string,
  payload: { avatarStamp?: AvatarStampId; avatarPhoto?: string | null }
): { citizen: CitizenProfile; stats: CitizenStats; books: BookRecord[] } {
  const normalized = normalizeCitizenId(citizenId);
  const citizens = getAllCitizens();
  const idx = citizens.findIndex((c) => normalizeCitizenId(c.citizenId) === normalized);
  if (idx === -1) {
    throw new Error('Không tìm thấy Hộ chiếu để cập nhật ảnh đại diện.');
  }

  const current = citizens[idx];
  const inferredPresetGender: StudentGender | undefined =
    payload.avatarPhoto === BOY_READER_PORTRAIT
      ? 'male'
      : payload.avatarPhoto === GIRL_READER_PORTRAIT
        ? 'female'
        : current.gender;

  const updated: CitizenProfile = {
    ...current,
    gender: inferredPresetGender,
    avatarStamp: payload.avatarStamp ?? current.avatarStamp,
    avatarPhoto:
      payload.avatarPhoto === null
        ? undefined
        : payload.avatarPhoto !== undefined
          ? payload.avatarPhoto
          : current.avatarPhoto,
  };
  citizens[idx] = updated;
  memoryCitizensStore = citizens;

  void syncSingleStudentRowToSupabase(normalized);

  const bundle = getCitizenBundle(normalized);
  if (!bundle) throw new Error('Không thể tải lại dữ liệu Hộ chiếu.');
  return bundle;
}

export function recordConfirmedBook(
  citizenId: string,
  draft: CheckInDraft,
  evaluation: {
    scorePercent: number;
    keywordSolved: boolean;
    feedbackTitle: string;
    encouragement: string;
    stampTitle: string;
  }
): BookRecord {
  const normalized = normalizeCitizenId(citizenId);
  const mood = getMoodById(draft.moodId);
  const owner = getAllCitizens().find((c) => normalizeCitizenId(c.citizenId) === normalized);
  const newBook: BookRecord = {
    id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    citizenId: normalized,
    citizenName: owner?.fullName,
    citizenClass: owner?.className,
    title: draft.title.trim(),
    author: draft.author.trim() || 'Đang cập nhật',
    moodId: draft.moodId,
    moodScore: mood.score,
    contentRating: draft.contentRating,
    engagingRating: draft.engagingRating,
    valueRating: draft.valueRating,
    favoriteQuote: draft.favoriteQuote.trim(),
    reflection: draft.reflection.trim(),
    quizScorePercent: evaluation.scorePercent,
    keywordSolved: evaluation.keywordSolved,
    aiFeedbackTitle: evaluation.feedbackTitle,
    aiEncouragement: evaluation.encouragement,
    aiStampTitle: 'CHỜ ADMIN PHÊ DUYỆT',
    completedAt: new Date().toISOString(),
    approvalStatus: 'pending',
  };

  const allBooks = getAllBooks();
  setAllBooksInMemory([newBook, ...allBooks]);

  return newBook;
}

export function computeLeaderboard(): LeaderboardData {
  const citizens = getAllCitizens();
  const books = getAllBooks().filter(isBookApproved);
  const now = new Date();
  const mWin = getMonthWindow(now);
  const yWin = getYearWindow(now);

  const buildTop5 = (filterFn: (book: BookRecord) => boolean): LeaderboardEntry[] => {
    const map = new Map<string, { count: number; scoreSum: number }>();
    for (const book of books) {
      if (!filterFn(book)) continue;
      const key = normalizeCitizenId(book.citizenId);
      const cur = map.get(key) ?? { count: 0, scoreSum: 0 };
      cur.count += 1;
      cur.scoreSum += book.quizScorePercent;
      map.set(key, cur);
    }

    const list: Omit<LeaderboardEntry, 'rank'>[] = [];
    for (const citizen of citizens) {
      const key = normalizeCitizenId(citizen.citizenId);
      const stat = map.get(key);
      if (!stat || stat.count === 0) continue;
      list.push({
        citizenId: citizen.citizenId,
        fullName: citizen.fullName,
        className: citizen.className,
        nickname: citizen.nickname,
        gender: resolveCitizenGender(citizen),
        avatarStamp: citizen.avatarStamp,
        avatarPhoto:
          citizen.avatarPhoto && citizen.avatarPhoto !== DEFAULT_READER_PORTRAIT
            ? citizen.avatarPhoto
            : getDefaultPortraitForGender(resolveCitizenGender(citizen)),
        bookCount: stat.count,
        avgQuizScore: Math.round(stat.scoreSum / stat.count),
      });
    }

    list.sort((a, b) => {
      if (b.bookCount !== a.bookCount) return b.bookCount - a.bookCount;
      if (b.avgQuizScore !== a.avgQuizScore) return b.avgQuizScore - a.avgQuizScore;
      return VI_COLLATOR.compare(a.fullName, b.fullName);
    });

    return list.slice(0, 5).map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
  };

  return {
    monthly: {
      period: 'monthly',
      label: 'Theo tháng',
      rangeLabel: mWin.label,
      entries: buildTop5((b) => {
        const t = new Date(b.completedAt).getTime();
        return t >= mWin.start.getTime() && t < mWin.end.getTime();
      }),
    },
    yearly: {
      period: 'yearly',
      label: 'Theo năm',
      rangeLabel: yWin.label,
      entries: buildTop5((b) => {
        const t = new Date(b.completedAt).getTime();
        return t >= yWin.start.getTime() && t < yWin.end.getTime();
      }),
    },
    allTime: {
      period: 'allTime',
      label: 'Toàn bộ',
      rangeLabel: 'Tích lũy toàn bộ thời gian',
      entries: buildTop5(() => true),
    },
    nextUpdateLabel: mWin.nextLabel,
  };
}

export function computeTopRecommendedBooks(limit = 10): {
  books: RecommendedBook[];
  communityCount: number;
} {
  const allBooks = getAllBooks().filter(isBookApproved);
  const grouped = new Map<
    string,
    { title: string; author: string; count: number; ratingSum: number; latestQuote?: string }
  >();

  for (const book of allBooks) {
    const key = book.title.trim().toLowerCase();
    const avgR = (book.contentRating + book.engagingRating + book.valueRating) / 3;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      existing.ratingSum += avgR;
      if (!existing.latestQuote && book.favoriteQuote) {
        existing.latestQuote = book.favoriteQuote;
      }
    } else {
      grouped.set(key, {
        title: book.title.trim(),
        author: book.author.trim(),
        count: 1,
        ratingSum: avgR,
        latestQuote: book.favoriteQuote || undefined,
      });
    }
  }

  const sorted = [...grouped.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.ratingSum / b.count - a.ratingSum / a.count;
    })
    .slice(0, limit)
    .map((item) => ({
      title: item.title,
      author: item.author,
      readCount: item.count,
      avgRating: Number((item.ratingSum / item.count).toFixed(1)),
      latestQuote: item.latestQuote,
    }));

  return {
    books: sorted,
    communityCount: allBooks.length,
  };
}

export function addSchoolRosterStudent(student: SchoolRosterStudent): SchoolRosterStudent[] {
  const normalized = normalizeCitizenId(student.citizenId);
  if (!normalized || !student.fullName.trim()) {
    throw new Error('Vui lòng nhập đầy đủ Mã học sinh và Họ tên.');
  }
  const roster = getSchoolRoster();
  if (roster.some((s) => normalizeCitizenId(s.citizenId) === normalized)) {
    throw new Error(`Mã học sinh "${normalized}" đã tồn tại trong danh sách trường.`);
  }
  const next = [
    {
      citizenId: normalized,
      fullName: student.fullName.trim(),
      className: student.className.trim() || 'FSC',
      schoolYear: student.schoolYear.trim() || getCurrentSchoolYear(),
    },
    ...roster,
  ];
  memoryRosterStore = next;
  void syncSingleStudentRowToSupabase(normalized);
  return next;
}

export function removeSchoolRosterStudent(citizenId: string): SchoolRosterStudent[] {
  const normalized = normalizeCitizenId(citizenId);
  const next = getSchoolRoster().filter((s) => normalizeCitizenId(s.citizenId) !== normalized);
  memoryRosterStore = next;
  return next;
}

export function deleteCitizenAccount(citizenId: string): void {
  const normalized = normalizeCitizenId(citizenId);
  const citizens = getAllCitizens().filter((c) => normalizeCitizenId(c.citizenId) !== normalized);
  const books = getAllBooks().filter((b) => normalizeCitizenId(b.citizenId) !== normalized);
  memoryCitizensStore = citizens;
  setAllBooksInMemory(books);
  if (getSavedSessionCitizenId() === normalized) {
    saveSessionCitizenId(null);
  }
}

export interface BulkStudentImportInput {
  citizenId: string;
  fullName: string;
  className: string;
  schoolYear?: string;
  gender?: StudentGender;
  nickname?: string;
  favoriteGenre?: string;
}

export interface BulkStudentImportResult {
  addedRoster: number;
  updatedRoster: number;
  skippedRoster: number;
  createdPassports: number;
  updatedPassports: number;
  batch?: RosterUploadBatch;
}

function buildCitizenFromRosterStudent(student: SchoolRosterStudent): CitizenProfile {
  const resolvedGender: StudentGender = student.gender ?? inferGenderFromName(student.fullName);
  const firstToken = student.fullName.split(/\s+/).filter(Boolean).pop() || 'Reader';
  return {
    citizenId: normalizeCitizenId(student.citizenId),
    fullName: student.fullName.trim(),
    className: student.className.trim() || 'FSC',
    schoolYear: student.schoolYear.trim() || getCurrentSchoolYear(),
    nickname: student.nickname?.trim() || `Reader ${firstToken}`,
    favoriteGenre: student.favoriteGenre?.trim() || 'Văn học thiếu nhi, Khám phá',
    gender: resolvedGender,
    avatarStamp: 'book',
    avatarPhoto: getDefaultPortraitForGender(resolvedGender),
    createdAt: new Date().toISOString(),
    sourceBatchId: student.sourceBatchId,
    sourceFileName: student.sourceFileName,
  };
}

export function importSchoolStudentsBulk(
  rows: BulkStudentImportInput[],
  options: {
    activatePassports?: boolean;
    overwriteExisting?: boolean;
    replaceAll?: boolean;
    fileName?: string;
    uploadedBy?: string;
    batchId?: string;
  } = {}
): BulkStudentImportResult {
  const {
    activatePassports = true,
    overwriteExisting = true,
    replaceAll = false,
    fileName = 'Danh_sach_hoc_sinh.xlsx',
    uploadedBy = 'Admin',
    batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  } = options;
  const defaultSchoolYear = getCurrentSchoolYear();

  const existingCitizensBefore = getAllCitizens();
  const existingCitizenMap = new Map<string, CitizenProfile>();
  existingCitizensBefore.forEach((c) => existingCitizenMap.set(normalizeCitizenId(c.citizenId), c));

  const roster: SchoolRosterStudent[] = replaceAll ? [] : [...getSchoolRoster()];
  const rosterIndexById = new Map<string, number>();
  roster.forEach((s, idx) => rosterIndexById.set(normalizeCitizenId(s.citizenId), idx));

  const citizens: CitizenProfile[] = replaceAll ? [] : [...existingCitizensBefore];
  const citizenIndexById = new Map<string, number>();
  citizens.forEach((c, idx) => citizenIndexById.set(normalizeCitizenId(c.citizenId), idx));

  let addedRoster = 0;
  let updatedRoster = 0;
  let skippedRoster = 0;
  let createdPassports = 0;
  let updatedPassports = 0;

  const newRosterItems: SchoolRosterStudent[] = [];
  const newCitizenItems: CitizenProfile[] = [];
  const seenInBatch = new Set<string>();
  const batchStudentIds: string[] = [];

  for (const raw of rows) {
    const normalizedId = normalizeCitizenId(raw.citizenId);
    const fullName = raw.fullName.trim();
    if (!normalizedId || !fullName || seenInBatch.has(normalizedId)) {
      skippedRoster += 1;
      continue;
    }
    seenInBatch.add(normalizedId);
    batchStudentIds.push(normalizedId);

    const className = raw.className.trim() || 'FSC';
    const schoolYear = raw.schoolYear?.trim() || defaultSchoolYear;
    const resolvedGender: StudentGender = raw.gender ?? inferGenderFromName(fullName);

    const rosterEntry: SchoolRosterStudent = {
      citizenId: normalizedId,
      fullName,
      className,
      schoolYear,
      gender: resolvedGender,
      nickname: raw.nickname?.trim() || undefined,
      favoriteGenre: raw.favoriteGenre?.trim() || undefined,
      sourceBatchId: batchId,
      sourceFileName: fileName,
    };

    const existingRosterIdx = rosterIndexById.get(normalizedId);
    if (existingRosterIdx === undefined) {
      newRosterItems.push(rosterEntry);
      addedRoster += 1;
    } else if (overwriteExisting) {
      roster[existingRosterIdx] = rosterEntry;
      updatedRoster += 1;
    } else {
      skippedRoster += 1;
    }

    if (activatePassports) {
      const existingCitizenIdx = citizenIndexById.get(normalizedId);
      const preserved = existingCitizenMap.get(normalizedId);
      const firstToken = fullName.split(/\s+/).filter(Boolean).pop() || 'Reader';
      const defaultNickname = raw.nickname?.trim() || preserved?.nickname || `Reader ${firstToken}`;
      const defaultGenre = raw.favoriteGenre?.trim() || preserved?.favoriteGenre || 'Văn học thiếu nhi, Khám phá';

      if (existingCitizenIdx === undefined) {
        const nextAvatarPhoto =
          preserved && !isPresetReaderPortrait(preserved.avatarPhoto)
            ? preserved.avatarPhoto
            : getDefaultPortraitForGender(resolvedGender);
        newCitizenItems.push({
          citizenId: normalizedId,
          fullName,
          className,
          schoolYear,
          nickname: defaultNickname,
          favoriteGenre: defaultGenre,
          gender: resolvedGender,
          avatarStamp: preserved?.avatarStamp ?? 'book',
          avatarPhoto: nextAvatarPhoto,
          createdAt: preserved?.createdAt ?? new Date().toISOString(),
          sourceBatchId: batchId,
          sourceFileName: fileName,
        });
        createdPassports += 1;
      } else if (overwriteExisting) {
        const cur = citizens[existingCitizenIdx];
        const nextAvatarPhoto = isPresetReaderPortrait(cur.avatarPhoto)
          ? getDefaultPortraitForGender(resolvedGender)
          : cur.avatarPhoto;
        citizens[existingCitizenIdx] = {
          ...cur,
          fullName,
          className,
          schoolYear,
          gender: resolvedGender,
          nickname: raw.nickname?.trim() || cur.nickname,
          favoriteGenre: raw.favoriteGenre?.trim() || cur.favoriteGenre,
          avatarPhoto: nextAvatarPhoto,
          sourceBatchId: batchId,
          sourceFileName: fileName,
        };
        updatedPassports += 1;
      }
    }
  }

  const finalRoster = [...newRosterItems, ...roster];
  const finalCitizens = [...newCitizenItems, ...citizens];

  if (replaceAll || addedRoster > 0 || updatedRoster > 0) {
    memoryRosterStore = finalRoster;
  }
  if (replaceAll || createdPassports > 0 || updatedPassports > 0) {
    memoryCitizensStore = finalCitizens;
  }

  const newBatch: RosterUploadBatch = {
    id: batchId,
    fileName,
    uploadedAt: new Date().toISOString(),
    uploadedBy,
    studentCount: batchStudentIds.length,
    studentIds: batchStudentIds,
  };

  if (batchStudentIds.length > 0) {
    const prevBatches = replaceAll ? [] : getRosterBatches().filter((b) => b.id !== batchId);
    memoryRosterBatchesStore = [newBatch, ...prevBatches];
  }

  return {
    addedRoster,
    updatedRoster,
    skippedRoster,
    createdPassports,
    updatedPassports,
    batch: batchStudentIds.length > 0 ? newBatch : undefined,
  };
}

export async function importSchoolStudentsFromFile(
  rows: BulkStudentImportInput[],
  options: {
    activatePassports?: boolean;
    overwriteExisting?: boolean;
    replaceAll?: boolean;
    fileName: string;
    uploadedBy: string;
    adminToken?: string | null;
  }
): Promise<BulkStudentImportResult> {
  const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const result = importSchoolStudentsBulk(rows, {
    ...options,
    batchId,
  });

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      if (options.replaceAll) {
        await supabase.from(SUPABASE_STUDENTS_TABLE).delete().neq('citizen_id', '');
        await supabase.from(SUPABASE_ROSTER_BATCHES_TABLE).delete().neq('id', '');
      }

      const citizenMap = new Map<string, CitizenProfile>();
      getAllCitizens().forEach((c) => citizenMap.set(normalizeCitizenId(c.citizenId), c));
      const rosterMap = new Map<string, SchoolRosterStudent>();
      getSchoolRoster().forEach((r) => rosterMap.set(normalizeCitizenId(r.citizenId), r));

      const allIds = Array.from(new Set([...citizenMap.keys(), ...rosterMap.keys()]));
      const studentRows = allIds.map((id) =>
        toSupabaseStudentRow(citizenMap.get(id), rosterMap.get(id))
      );
      await upsertStudentRowsInChunks(studentRows);

      if (result.batch) {
        const batchRow: SupabaseRosterBatchRow = {
          id: result.batch.id,
          file_name: result.batch.fileName,
          uploaded_at: result.batch.uploadedAt,
          uploaded_by: result.batch.uploadedBy,
          student_count: result.batch.studentCount,
          student_ids: result.batch.studentIds,
        };
        await supabase
          .from(SUPABASE_ROSTER_BATCHES_TABLE)
          .upsert(batchRow, { onConflict: 'id' });
      }
    }
  }

  return result;
}

export async function syncRosterFromServer(): Promise<{
  hasUploadedRoster: boolean;
  roster: SchoolRosterStudent[];
  batches: RosterUploadBatch[];
}> {
  if (!isSupabaseConfigured()) {
    return {
      hasUploadedRoster: getRosterBatches().length > 0,
      roster: getSchoolRoster(),
      batches: getRosterBatches(),
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      hasUploadedRoster: getRosterBatches().length > 0,
      roster: getSchoolRoster(),
      batches: getRosterBatches(),
    };
  }

  try {
    const [studentsRes, batchesRes, settingsRes] = await Promise.all([
      supabase.from(SUPABASE_STUDENTS_TABLE).select('*').order('created_at', { ascending: false }),
      supabase
        .from(SUPABASE_ROSTER_BATCHES_TABLE)
        .select('*')
        .order('uploaded_at', { ascending: false }),
      supabase
        .from(SUPABASE_APP_SETTINGS_TABLE)
        .select('value')
        .eq('key', 'library_links')
        .maybeSingle(),
    ]);

    if (!settingsRes.error && settingsRes.data?.value && typeof settingsRes.data.value === 'object') {
      const val = settingsRes.data.value as Partial<LibraryLinks>;
      memoryLibraryLinksStore = {
        literature: String(val.literature ?? DEFAULT_LIBRARY_LINKS.literature),
        science: String(val.science ?? DEFAULT_LIBRARY_LINKS.science),
        lifeSkills: String(val.lifeSkills ?? DEFAULT_LIBRARY_LINKS.lifeSkills),
      };
    }

    if (!batchesRes.error && Array.isArray(batchesRes.data)) {
      memoryRosterBatchesStore = (batchesRes.data as SupabaseRosterBatchRow[]).map((b) => ({
        id: String(b.id),
        fileName: String(b.file_name ?? ''),
        uploadedAt: String(b.uploaded_at ?? new Date().toISOString()),
        uploadedBy: String(b.uploaded_by ?? 'Admin'),
        studentCount: Number(b.student_count) || 0,
        studentIds: Array.isArray(b.student_ids) ? b.student_ids.map(String) : [],
      }));
    }

    if (!studentsRes.error && Array.isArray(studentsRes.data)) {
      let rows = studentsRes.data as SupabaseStudentRow[];
      if (rows.length === 0) {
        const seedCitizens = buildSeedCitizens();
        const seedRoster = buildSeedRoster();
        const cMap = new Map(seedCitizens.map((c) => [normalizeCitizenId(c.citizenId), c]));
        const rMap = new Map(seedRoster.map((r) => [normalizeCitizenId(r.citizenId), r]));
        const seedIds = Array.from(new Set([...cMap.keys(), ...rMap.keys()]));
        const seedPayload = seedIds.map((id) => toSupabaseStudentRow(cMap.get(id), rMap.get(id)));
        await upsertStudentRowsInChunks(seedPayload);
        rows = seedPayload;
      }

      memoryCitizensStore = rows
        .filter((r) => r.passport_activated)
        .map(rowToCitizenProfile);
      memoryRosterStore = rows
        .filter((r) => r.in_roster)
        .map(rowToRosterStudent);
    }
  } catch {
    // Non-fatal fallback
  }

  return {
    hasUploadedRoster: getRosterBatches().length > 0,
    roster: getSchoolRoster(),
    batches: getRosterBatches(),
  };
}

export async function deleteRosterBatch(
  batchId: string,
  _adminToken?: string | null
): Promise<void> {
  const nextBatches = getRosterBatches().filter((b) => b.id !== batchId);
  const removedIds = Array.from(
    new Set(
      getSchoolRoster()
        .filter((s) => s.sourceBatchId === batchId)
        .map((s) => normalizeCitizenId(s.citizenId))
    )
  );
  const removedSet = new Set(removedIds);
  const nextRoster = getSchoolRoster().filter((s) => s.sourceBatchId !== batchId);
  const nextCitizens = getAllCitizens().filter(
    (c) => c.sourceBatchId !== batchId && !removedSet.has(normalizeCitizenId(c.citizenId))
  );
  memoryRosterBatchesStore = nextBatches;
  memoryRosterStore = nextRoster;
  memoryCitizensStore = nextCitizens;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.from(SUPABASE_ROSTER_BATCHES_TABLE).delete().eq('id', batchId);
      await supabase.from(SUPABASE_STUDENTS_TABLE).delete().eq('source_batch_id', batchId);
      if (removedIds.length > 0) {
        await supabase.from(SUPABASE_STUDENTS_TABLE).delete().in('citizen_id', removedIds);
      }
    }
  }
}

export async function deleteStudentEverywhere(
  citizenId: string,
  _adminToken?: string | null
): Promise<void> {
  const normalized = normalizeCitizenId(citizenId);
  deleteCitizenAccount(normalized);
  removeSchoolRosterStudent(normalized);
  const nextBatches = getRosterBatches().map((b) => {
    const filtered = b.studentIds.filter((id) => normalizeCitizenId(id) !== normalized);
    return { ...b, studentIds: filtered, studentCount: filtered.length };
  });
  memoryRosterBatchesStore = nextBatches;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.from(SUPABASE_STUDENTS_TABLE).delete().eq('citizen_id', normalized);
      for (const batch of nextBatches) {
        await supabase
          .from(SUPABASE_ROSTER_BATCHES_TABLE)
          .update({ student_ids: batch.studentIds, student_count: batch.studentCount })
          .eq('id', batch.id);
      }
    }
  }
}

export async function syncBooksFromServer(): Promise<BookRecord[]> {
  return getAllBooks();
}

export async function reviewBookSubmission(
  bookId: string,
  decision: BookApprovalStatus,
  reviewNote: string,
  _adminToken?: string | null
): Promise<BookRecord[]> {
  const localBooks = getAllBooks();
  const nowIso = new Date().toISOString();
  const updated = localBooks.map((b) =>
    b.id === bookId
      ? {
          ...b,
          approvalStatus: decision,
          aiStampTitle:
            decision === 'approved'
              ? 'ĐÃ PHÊ DUYỆT ĐỌC HIỂU'
              : decision === 'rejected'
                ? 'CHƯA ĐƯỢC DUYỆT'
                : 'CHỜ ADMIN PHÊ DUYỆT',
          reviewedAt: nowIso,
          reviewNote: reviewNote.trim() || undefined,
        }
      : b
  );
  setAllBooksInMemory(updated);
  return updated;
}

export async function approveAllPendingBooks(_adminToken?: string | null): Promise<number> {
  const nowIso = new Date().toISOString();
  let count = 0;
  const updated = getAllBooks().map((b) => {
    if (b.approvalStatus === 'pending') {
      count += 1;
      return {
        ...b,
        approvalStatus: 'approved' as const,
        aiStampTitle: 'ĐÃ PHÊ DUYỆT ĐỌC HIỂU',
        reviewedAt: nowIso,
      };
    }
    return b;
  });
  setAllBooksInMemory(updated);
  return count;
}

export async function deleteBookRecord(
  bookId: string,
  _adminToken?: string | null
): Promise<BookRecord[]> {
  const updated = getAllBooks().filter((b) => b.id !== bookId);
  setAllBooksInMemory(updated);
  return updated;
}

export function buildCsvReport(_mode: 'monthly' | 'yearly' | 'allTime' | 'full' = 'allTime'): string {
  const citizens = getAllCitizens();
  const books = getAllBooks().filter(isBookApproved);

  const escapeCsv = (val: string | number | null | undefined) => {
    let str = String(val ?? '');
    if (/^[\s\uFEFF]*[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[][] = [
    [
      'Hạng',
      'Mã chuẩn (Citizen ID)',
      'Họ và tên',
      'Lớp học',
      'Biệt danh đọc sách',
      'Năm học',
      'Tổng số sách đã đọc',
      'Điểm check TB (%)',
      'Đánh giá sách TB (/5)',
      'Trạng thái hoạt động',
      'Danh sách sách đã đọc',
    ],
  ];

  const statsMap = computeAllCitizenStats(books, citizens);
  const titlesByCid = new Map<string, string[]>();
  for (const b of books) {
    const cid = normalizeCitizenId(b.citizenId);
    const list = titlesByCid.get(cid);
    if (list) list.push(b.title);
    else titlesByCid.set(cid, [b.title]);
  }

  const enriched = citizens.map((c) => {
    const cid = normalizeCitizenId(c.citizenId);
    const stats = statsMap.get(cid) ?? computeCitizenStats(cid, books, citizens);
    const citizenBooks = (titlesByCid.get(cid) ?? []).join(' | ');
    return { citizen: c, stats, citizenBooks };
  });

  enriched.sort((a, b) => a.stats.overallRank - b.stats.overallRank);

  for (const item of enriched) {
    const status =
      item.stats.totalBooks === 0
        ? 'Chưa có sách'
        : (item.stats.daysSinceLastRead ?? 99) <= 14
          ? 'Hoạt động tốt'
          : 'Cần nhắc đọc';
    rows.push([
      `#${item.stats.overallRank}`,
      item.citizen.citizenId,
      item.citizen.fullName,
      item.citizen.className,
      item.citizen.nickname,
      item.citizen.schoolYear,
      String(item.stats.totalBooks),
      String(item.stats.avgQuizScore),
      String(item.stats.avgBookRating),
      status,
      item.citizenBooks,
    ]);
  }

  return '\uFEFF' + rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
}
