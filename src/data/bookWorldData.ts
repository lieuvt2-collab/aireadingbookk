import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export type BookShelfId =
  | 'bac-ho'
  | 'to-quoc'
  | 'thieu-nhi'
  | 'tuoi-teen'
  | 'kinh-dien'
  | 'read-share-inspire';

export interface BookShelfDefinition {
  id: BookShelfId;
  order: number;
  title: string;
  shortTitle: string;
  tagline: string;
  description: string;
  image: string;
  isCommunity?: boolean;
  theme: {
    cardBg: string;
    cardBorder: string;
    badgeBg: string;
    badgeText: string;
    buttonBg: string;
    headerGradient: string;
    accentColor: string;
  };
}

export interface LibraryBookItem {
  id: string;
  shelfIds: BookShelfId[];
  title: string;
  author: string;
  publisher?: string;
  genre: string;
  year: string;
  pages: number;
  pagesLabel?: string;
  ageGroup: string;
  shortDesc: string;
  fullSummary: string;
  sourceContent?: string;
  contentUpdatedAt?: string;
  hasSufficientContent?: boolean;
  highlights: string[];
  cover: {
    gradientFrom: string;
    gradientTo: string;
    spineColor: string;
    accentColor: string;
    textColor: string;
    motif: 'lotus' | 'star' | 'castle' | 'compass' | 'classic' | 'spark';
  };
}

export type InspirePostCategory = 'recommend' | 'reflection' | 'inspire';

export interface InspirePost {
  id: string;
  authorId: string;
  authorName: string;
  authorClass: string;
  category: InspirePostCategory;
  bookTitle: string;
  bookAuthor: string;
  quote?: string;
  content: string;
  createdAt: string;
  likedBy: string[];
}

export const BOOK_SHELVES: BookShelfDefinition[] = [
  {
    id: 'bac-ho',
    order: 1,
    title: 'Tủ sách Bác Hồ',
    shortTitle: 'Bác Hồ',
    tagline: 'Ánh sáng tư tưởng · Đạo đức · Phong cách Hồ Chí Minh',
    description:
      'Những câu chuyện giản dị, ấm áp và các tác phẩm tiêu biểu về cuộc đời, tư tưởng, đạo đức và phong cách cao đẹp của Bác Hồ kính yêu.',
    image: '/src/assets/images/shelf_bac_ho_1796872978615.jpg',
    theme: {
      cardBg: 'from-[#FFFDF6] via-[#FFF7E2] to-[#FDECC4]',
      cardBorder: 'border-[#E6B85C]',
      badgeBg: 'bg-[#991B1B]',
      badgeText: 'text-[#FEF3C7]',
      buttonBg: 'from-[#B91C1C] via-[#991B1B] to-[#7F1D1D]',
      headerGradient: 'from-[#7C2D12] via-[#991B1B] to-[#B45309]',
      accentColor: '#B45309',
    },
  },
  {
    id: 'to-quoc',
    order: 2,
    title: 'Tủ sách Tổ Quốc Trong Tim',
    shortTitle: 'Tổ Quốc Trong Tim',
    tagline: 'Lịch sử hào hùng · Văn hóa · Biển đảo Việt Nam',
    description:
      'Khám phá trang sử vàng dân tộc, vẻ đẹp văn hóa, con người Việt Nam, chủ quyền biển đảo và lòng tự hào quê hương đất nước.',
    image: '/src/assets/images/shelf_to_quoc_1796872978745.jpg',
    theme: {
      cardBg: 'from-[#FFF9F7] via-[#FEECE8] to-[#E6F3FF]',
      cardBorder: 'border-[#F29E8E]',
      badgeBg: 'bg-[#DC2626]',
      badgeText: 'text-[#FEF08A]',
      buttonBg: 'from-[#DC2626] via-[#C81E1E] to-[#1D4ED8]',
      headerGradient: 'from-[#991B1B] via-[#B91C1C] to-[#1D4ED8]',
      accentColor: '#DC2626',
    },
  },
  {
    id: 'thieu-nhi',
    order: 3,
    title: 'Tác phẩm Dành cho Thiếu nhi',
    shortTitle: 'Dành cho Thiếu nhi',
    tagline: 'Thế giới cổ tích · Phiêu lưu · Kỹ năng đầu đời',
    description:
      'Kho truyện cổ tích, truyện phiêu lưu kỳ thú, những người bạn động vật đáng yêu và bài học kỹ năng sống dịu dàng cho tuổi thơ.',
    image: '/src/assets/images/shelf_thieu_nhi_1796872979979.jpg',
    theme: {
      cardBg: 'from-[#FFFDF3] via-[#F2FDE9] to-[#FEF3D4]',
      cardBorder: 'border-[#9AD87C]',
      badgeBg: 'bg-[#15803D]',
      badgeText: 'text-[#FEF9C3]',
      buttonBg: 'from-[#16A34A] via-[#15803D] to-[#EA580C]',
      headerGradient: 'from-[#15803D] via-[#0F766E] to-[#CA8A04]',
      accentColor: '#15803D',
    },
  },
  {
    id: 'tuoi-teen',
    order: 4,
    title: 'Tác phẩm Dành cho Tuổi Teen',
    shortTitle: 'Dành cho Tuổi Teen',
    tagline: 'Tuổi mới lớn · Tình bạn · Định hướng tương lai',
    description:
      'Đồng hành cùng tuổi học trò qua những câu chuyện tâm lý, tình bạn, gia đình, kỹ năng tự tin và hành trang phát triển bản thân.',
    image: '/src/assets/images/shelf_tuoi_teen_1796872980493.jpg',
    theme: {
      cardBg: 'from-[#F7F6FF] via-[#EEF2FF] to-[#E6FBF3]',
      cardBorder: 'border-[#A7B5F8]',
      badgeBg: 'bg-[#1E3A8A]',
      badgeText: 'text-[#D1FAE5]',
      buttonBg: 'from-[#3730A3] via-[#1E3A8A] to-[#0D9488]',
      headerGradient: 'from-[#1E1B4B] via-[#312E81] to-[#0F766E]',
      accentColor: '#4338CA',
    },
  },
  {
    id: 'kinh-dien',
    order: 5,
    title: 'Tác phẩm Kinh Điển',
    shortTitle: 'Tác phẩm Kinh Điển',
    tagline: 'Tinh hoa văn học Việt Nam & Thế giới vượt thời gian',
    description:
      'Những kiệt tác văn học bất hủ của Việt Nam và nhân loại — nơi mỗi trang sách là một kho báu tư tưởng và cảm xúc sâu lắng.',
    image: '/src/assets/images/shelf_kinh_dien_1796872981730.jpg',
    theme: {
      cardBg: 'from-[#FFFBF4] via-[#F9EFE0] to-[#F2E2C9]',
      cardBorder: 'border-[#CFA974]',
      badgeBg: 'bg-[#78350F]',
      badgeText: 'text-[#FEF3C7]',
      buttonBg: 'from-[#92400E] via-[#78350F] to-[#451A03]',
      headerGradient: 'from-[#451A03] via-[#78350F] to-[#A16207]',
      accentColor: '#92400E',
    },
  },
  {
    id: 'read-share-inspire',
    order: 6,
    title: 'READ – SHARE – INSPIRE',
    shortTitle: 'Read · Share · Inspire',
    tagline: 'Cộng đồng đọc sách · Chia sẻ cảm nhận · Lan tỏa cảm hứng',
    description:
      'Không gian kết nối học sinh yêu sách: giới thiệu cuốn sách tâm đắc, viết cảm nhận sau khi đọc và truyền cảm hứng tới bạn bè.',
    image: '/src/assets/images/shelf_read_share_1796872981632.jpg',
    isCommunity: true,
    theme: {
      cardBg: 'from-[#F2FAFF] via-[#E5F7FC] to-[#FEF9DC]',
      cardBorder: 'border-[#7DD3FC]',
      badgeBg: 'bg-[#0369A1]',
      badgeText: 'text-[#FEF08A]',
      buttonBg: 'from-[#0284C7] via-[#0D9488] to-[#1D4ED8]',
      headerGradient: 'from-[#0C4A6E] via-[#0369A1] to-[#0F766E]',
      accentColor: '#0284C7',
    },
  },
];

// Built-in sample catalog removed: Book World displays exclusively books uploaded by the administrator.
export const LIBRARY_BOOKS: LibraryBookItem[] = [];

const memoryFavoritesByUser = new Map<string, string[]>();
let memoryInspirePosts: InspirePost[] | null = null;

function buildSeedInspirePosts(): InspirePost[] {
  const now = Date.now();
  const days = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'insp-1',
      authorId: 'FSC2026-5A1',
      authorName: 'Lê Khánh Nhã Thy',
      authorClass: '5A1',
      category: 'reflection',
      bookTitle: 'Hoàng tử bé',
      bookAuthor: 'Antoine de Saint-Exupéry',
      quote: 'Người ta chỉ nhìn thấy rõ bằng trái tim. Điều cốt yếu thì mắt thường không thấy được.',
      content:
        'Mình đọc lại Hoàng tử bé lần thứ hai và vẫn thấy đoạn chú Cáo giải thích về chữ "cảm hóa" thật ấm áp. Cuốn sách giúp mình biết trân quý thời gian bên bạn bè và gia đình mỗi ngày!',
      createdAt: days(1),
      likedBy: ['FHU20204', 'FSC2026-4A2', 'FSC2026-6A1'],
    },
    {
      id: 'insp-2',
      authorId: 'FSC2026-4A2',
      authorName: 'Nguyễn Minh Khôi',
      authorClass: '4A2',
      category: 'recommend',
      bookTitle: 'Hai vạn dặm dưới đáy biển',
      bookAuthor: 'Jules Verne',
      quote: 'Đại dương ẩn chứa vô vàn kỳ quan đang chờ con người khám phá.',
      content:
        'Bạn nào thích khoa học và phiêu lưu nhất định phải thử cuốn này trong Tủ sách Kinh Điển nhé! Tàu ngầm Nautilus của thuyền trưởng Nemo siêu ngầu, đọc một mạch không muốn dừng luôn.',
      createdAt: days(3),
      likedBy: ['FSC2026-5A1', 'FHU20204'],
    },
    {
      id: 'insp-3',
      authorId: 'FSC2026-6A1',
      authorName: 'Trần Gia Hân',
      authorClass: '6A1',
      category: 'inspire',
      bookTitle: 'Búp sen xanh',
      bookAuthor: 'Sơn Tùng',
      quote: 'Mỗi trang sách mở ra một bài học sống giản dị và sâu sắc.',
      content:
        'Mình đặt mục tiêu đọc 15 phút mỗi tối trước khi đi ngủ và ghi lại 1 câu nói hay nhất vào sổ tay. Nhờ vậy chỉ sau một tháng mình đã hoàn thành trọn vẹn 3 cuốn sách và thấy viết văn mượt mà hơn hẳn!',
      createdAt: days(5),
      likedBy: ['FSC2026-5A1', 'FSC2026-4A2', 'FSC2026-3A3'],
    },
  ];
}

export function getBooksForShelf(shelfId: BookShelfId): LibraryBookItem[] {
  return LIBRARY_BOOKS.filter((book) => book.shelfIds.includes(shelfId));
}

export function getFavoriteBookIds(citizenId: string): string[] {
  const key = citizenId.trim().toUpperCase();
  return [...(memoryFavoritesByUser.get(key) ?? [])];
}

export function setFavoriteBookIds(citizenId: string, bookIds: string[]): string[] {
  const key = citizenId.trim().toUpperCase();
  const unique = Array.from(new Set(bookIds.map(String).filter(Boolean)));
  memoryFavoritesByUser.set(key, unique);
  return [...unique];
}

export function toggleFavoriteBook(citizenId: string, bookId: string): string[] {
  const key = citizenId.trim().toUpperCase();
  const cur = memoryFavoritesByUser.get(key) ?? [];
  const next = cur.includes(bookId) ? cur.filter((id) => id !== bookId) : [bookId, ...cur];
  memoryFavoritesByUser.set(key, next);
  return [...next];
}

const SUPABASE_INSPIRE_POSTS_TABLE = 'inspire_posts';

interface SupabaseInspirePostRow {
  id: string;
  author_id: string;
  author_name: string;
  author_class: string;
  category: InspirePostCategory | string;
  book_title: string;
  book_author: string;
  quote?: string | null;
  content: string;
  liked_by: string[] | null;
  created_at: string;
}

function rowToInspirePost(row: SupabaseInspirePostRow): InspirePost {
  const cat: InspirePostCategory =
    row.category === 'reflection' || row.category === 'inspire' ? row.category : 'recommend';
  return {
    id: String(row.id),
    authorId: String(row.author_id ?? '').trim().toUpperCase(),
    authorName: String(row.author_name ?? '').trim(),
    authorClass: String(row.author_class ?? '').trim(),
    category: cat,
    bookTitle: String(row.book_title ?? '').trim(),
    bookAuthor: String(row.book_author ?? '').trim() || 'Nhiều tác giả',
    quote: row.quote ? String(row.quote) : undefined,
    content: String(row.content ?? ''),
    createdAt: row.created_at || new Date().toISOString(),
    likedBy: Array.isArray(row.liked_by) ? row.liked_by.map((x) => String(x).toUpperCase()) : [],
  };
}

function inspirePostToRow(post: InspirePost): SupabaseInspirePostRow {
  return {
    id: post.id,
    author_id: post.authorId.trim().toUpperCase(),
    author_name: post.authorName.trim(),
    author_class: post.authorClass.trim(),
    category: post.category,
    book_title: post.bookTitle.trim(),
    book_author: post.bookAuthor.trim() || 'Nhiều tác giả',
    quote: post.quote?.trim() || null,
    content: post.content.trim(),
    liked_by: Array.isArray(post.likedBy) ? post.likedBy : [],
    created_at: post.createdAt,
  };
}

export function getInspirePosts(): InspirePost[] {
  if (!memoryInspirePosts) {
    memoryInspirePosts = isSupabaseConfigured() ? [] : buildSeedInspirePosts();
  }
  return [...memoryInspirePosts];
}

export async function fetchInspirePostsFromSupabase(): Promise<InspirePost[]> {
  if (!isSupabaseConfigured()) {
    return getInspirePosts();
  }
  const supabase = getSupabaseClient();
  if (!supabase) return getInspirePosts();

  try {
    const { data, error } = await supabase
      .from(SUPABASE_INSPIRE_POSTS_TABLE)
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return getInspirePosts();

    const rows = Array.isArray(data) ? (data as SupabaseInspirePostRow[]) : [];
    if (rows.length === 0) {
      const seeds = buildSeedInspirePosts();
      await supabase
        .from(SUPABASE_INSPIRE_POSTS_TABLE)
        .upsert(seeds.map(inspirePostToRow), { onConflict: 'id', ignoreDuplicates: true })
        .then(() => undefined, () => undefined);
      memoryInspirePosts = seeds;
      return [...seeds];
    }

    const mapped = rows.map(rowToInspirePost);
    memoryInspirePosts = mapped;
    window.dispatchEvent(new Event('hcds-inspire-updated'));
    return [...mapped];
  } catch {
    return getInspirePosts();
  }
}

export function addInspirePost(input: {
  authorId: string;
  authorName: string;
  authorClass: string;
  category: InspirePostCategory;
  bookTitle: string;
  bookAuthor: string;
  quote?: string;
  content: string;
}): InspirePost[] {
  const posts = getInspirePosts();
  const nextPost: InspirePost = {
    id: `insp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    authorId: input.authorId.trim().toUpperCase(),
    authorName: input.authorName.trim(),
    authorClass: input.authorClass.trim(),
    category: input.category,
    bookTitle: input.bookTitle.trim(),
    bookAuthor: input.bookAuthor.trim() || 'Nhiều tác giả',
    quote: input.quote?.trim() || undefined,
    content: input.content.trim(),
    createdAt: new Date().toISOString(),
    likedBy: [],
  };
  memoryInspirePosts = [nextPost, ...posts];

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from(SUPABASE_INSPIRE_POSTS_TABLE)
        .upsert(inspirePostToRow(nextPost), { onConflict: 'id' })
        .then(() => undefined, () => undefined);
    }
  }

  return [...memoryInspirePosts];
}

export function toggleLikeInspirePost(postId: string, citizenId: string): InspirePost[] {
  const key = citizenId.trim().toUpperCase();
  let updatedTarget: InspirePost | null = null;
  memoryInspirePosts = getInspirePosts().map((post) => {
    if (post.id !== postId) return post;
    const liked = post.likedBy.includes(key);
    updatedTarget = {
      ...post,
      likedBy: liked ? post.likedBy.filter((id) => id !== key) : [...post.likedBy, key],
    };
    return updatedTarget;
  });

  if (updatedTarget && isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from(SUPABASE_INSPIRE_POSTS_TABLE)
        .update({ liked_by: (updatedTarget as InspirePost).likedBy })
        .eq('id', postId)
        .then(() => undefined, () => undefined);
    }
  }

  return [...memoryInspirePosts];
}
