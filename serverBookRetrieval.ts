import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface RetrievedOnlineBook {
  found: boolean;
  cacheVersion?: number;
  title: string;
  author: string;
  sourceOrigin: 'wikipedia' | 'online_search';
  sourceTitle: string;
  sourceUrl: string;
  referenceUrls: string[];
  extract: string;
  coverImageUrl?: string;
  coverSourceUrl?: string;
  retrievedAt: string;
}

export interface FoundBookCoverResult {
  found: boolean;
  coverImageUrl?: string;
  coverDataUrl?: string;
  sourceUrl?: string;
  sourceName?: string;
}

function normalizeLookup(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanWikiText(raw: string): string {
  return raw
    .replace(/\[\d+\]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function doesTitleMatchQuery(candidateTitle: string, queryTitle: string): boolean {
  const cNorm = normalizeLookup(candidateTitle);
  const qNorm = normalizeLookup(queryTitle);
  if (!cNorm || !qNorm) return false;
  if (cNorm === qNorm || cNorm.includes(qNorm) || (qNorm.length >= 6 && qNorm.includes(cNorm) && cNorm.length >= 4)) {
    return true;
  }
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);
  const cTokens = new Set(cNorm.split(' ').filter((t) => t.length >= 2));
  if (qTokens.length === 0) return false;
  const matched = qTokens.filter((t) => cTokens.has(t)).length;
  // Short titles (1-2 words like "Đất nước", "Tấm Cám") must match all tokens to avoid unrelated books
  return qTokens.length <= 2 ? matched === qTokens.length : matched / qTokens.length >= 0.7;
}

function doesAuthorMatchIfKnown(candidateAuthors: string[], queryAuthor: string): boolean {
  const aNorm = normalizeLookup(queryAuthor);
  if (!aNorm || aNorm === 'dang cap nhat' || aNorm === 'nhieu tac gia' || candidateAuthors.length === 0) {
    return true;
  }
  const cNorm = normalizeLookup(candidateAuthors.join(' '));
  if (!cNorm) return true;
  const aTokens = aNorm.split(' ').filter((t) => t.length >= 2);
  if (aTokens.length === 0) return true;
  return aTokens.some((t) => cNorm.includes(t));
}

export function isLikelyAuthorBiography(params: {
  candidateTitle: string;
  snippetOrExtract: string;
  queryTitle: string;
  author?: string;
}): boolean {
  const cNorm = normalizeLookup(params.candidateTitle);
  const qNorm = normalizeLookup(params.queryTitle);
  const aNorm = normalizeLookup(params.author ?? '');
  const cleanText = params.snippetOrExtract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const lead = cleanText.slice(0, 220);
  const leadNorm = normalizeLookup(lead);

  // Explicit literary-work opener protects real book/poem pages
  const opensAsLiteraryWork =
    /\b(la\s+(mot\s+)?(tieu thuyet|truyen ngan|truyen dai|truyen co tich|tap tho|bai tho|tac pham|cuon sach|bo truyen|tap truyen|kich|but ky|hoi ky|truong ca)|duoc\s+(nha van|tac gia).{0,35}(sang tac|viet|xuat ban)|xuat ban lan dau|do nxb|nha xuat ban)\b/.test(
      leadNorm
    );

  // If the user searched a book title different from the author's name, reject the author's page immediately
  if (aNorm && aNorm.length >= 4 && qNorm !== aNorm && (cNorm === aNorm || cNorm.startsWith(`${aNorm} `))) {
    return true;
  }

  // Classic biographical opening: "Nguyễn Đình Thi (1924 – 2003) là nhà văn, nhạc sĩ..."
  const hasLifeYears = /\(\s*(1[789]\d{2}|20[0-2]\d)\s*[–—-]\s*((1[89]\d{2}|20[0-2]\d)|nay)\s*\)/.test(lead);
  const describesPersonCareer =
    /\b(la\s+(mot\s+)?(nha van|nha tho|nhac si|hoa si|tac gia|nha phe binh|nha bao|chinh tri gia|chien si|giao su|dien vien|ca si|dao dien)|sinh nam\s+1\d{3}|mat nam\s+1\d{3}|que o\b|sinh tai\b)\b/.test(
      leadNorm
    );

  if ((hasLifeYears || describesPersonCareer) && !opensAsLiteraryWork) {
    return true;
  }

  return false;
}

function scoreWikiCandidate(
  candidateTitle: string,
  snippet: string,
  queryTitle: string,
  author: string
): number {
  const cNorm = normalizeLookup(candidateTitle);
  const qNorm = normalizeLookup(queryTitle);
  const aNorm = normalizeLookup(author);
  const sNorm = normalizeLookup(snippet.replace(/<[^>]+>/g, ' '));

  if (
    isLikelyAuthorBiography({
      candidateTitle,
      snippetOrExtract: snippet,
      queryTitle,
      author,
    })
  ) {
    return -200;
  }

  // Must actually match the queried book title in the candidate page title!
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);
  const matchedTokens = qTokens.filter((t) => cNorm.split(' ').includes(t));
  const tokenRatio = qTokens.length > 0 ? matchedTokens.length / qTokens.length : 0;
  const hasTitleMatch =
    cNorm === qNorm ||
    cNorm.includes(qNorm) ||
    (qNorm.length >= 6 && qNorm.includes(cNorm) && cNorm.length >= 4) ||
    tokenRatio >= 0.65;

  if (!hasTitleMatch) {
    return -150;
  }

  let score = 0;
  if (cNorm === qNorm) score += 120;
  else if (cNorm.startsWith(`${qNorm} (`) || cNorm.startsWith(`${qNorm} `)) score += 85;
  else if (cNorm.includes(qNorm)) score += 55;
  else score += Math.round(tokenRatio * 45);

  if (
    /\b(truyen|co tich|tieu thuyet|tac pham|sach|tap tho|bai tho|truong ca|van hoc|book|novel|fairy tale|story|poem)\b/.test(
      `${cNorm} ${sNorm}`
    )
  ) {
    score += 45;
  }

  if (aNorm && aNorm.length >= 4 && `${cNorm} ${sNorm}`.includes(aNorm)) {
    score += 40;
  }

  if (/\b(phim|dien anh|ca si|album|bai hat|chuyen chua ke|phuong|xa|tinh|huyen)\b/.test(cNorm) && !qNorm.includes('phim')) {
    score -= 45;
  }

  return score;
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getCoverCacheDir(baseDir: string): string {
  const dir = path.resolve(baseDir, '.book-cover-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readCachedCoverImage(
  baseDir: string,
  hash: string
): { buffer: Buffer; contentType: string } | null {
  if (!/^[a-f0-9]{24,64}$/i.test(hash)) return null;
  const dir = path.resolve(baseDir, '.book-cover-cache');
  const binPath = path.join(dir, `${hash}.bin`);
  const metaPath = path.join(dir, `${hash}.meta.json`);
  if (!fs.existsSync(binPath) || !fs.existsSync(metaPath)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as { contentType?: string };
    const buffer = fs.readFileSync(binPath);
    if (buffer.length < 1000) return null;
    return {
      buffer,
      contentType: meta.contentType || 'image/jpeg',
    };
  } catch {
    return null;
  }
}

async function verifyAndCacheRemoteCover(
  imageUrl: string,
  baseDir: string | undefined,
  title: string
): Promise<{ cachedPath: string; dataUrl: string; sourceUrl: string } | null> {
  const cleanUrl = imageUrl.trim().replace(/^http:\/\//i, 'https://');
  if (!isSafePublicHttpUrl(cleanUrl)) return null;

  try {
    const res = await fetch(cleanUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;

    const rawType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    // Reject tiny 1x1 tracking pixels or "image not found" stubs
    if (buffer.length < 1500 || buffer.length > 4_500_000) {
      return null;
    }

    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isGif = buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebp =
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    let detectedMime = rawType;
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/.test(detectedMime)) {
      if (isJpeg) detectedMime = 'image/jpeg';
      else if (isPng) detectedMime = 'image/png';
      else if (isWebp) detectedMime = 'image/webp';
      else if (isGif) detectedMime = 'image/gif';
      else return null;
    }

    const hash = crypto.createHash('sha256').update(cleanUrl).digest('hex').slice(0, 32);
    if (baseDir) {
      try {
        const dir = getCoverCacheDir(baseDir);
        fs.writeFileSync(path.join(dir, `${hash}.bin`), buffer);
        fs.writeFileSync(
          path.join(dir, `${hash}.meta.json`),
          JSON.stringify({ contentType: detectedMime, sourceUrl: cleanUrl, title }),
          'utf-8'
        );
      } catch {
        // non-fatal disk cache failure
      }
    }

    const dataUrl =
      buffer.length <= 750_000
        ? `data:${detectedMime};base64,${buffer.toString('base64')}`
        : `/api/books/cover-cache/${hash}`;

    return {
      cachedPath: baseDir ? `/api/books/cover-cache/${hash}` : cleanUrl,
      dataUrl,
      sourceUrl: cleanUrl,
    };
  } catch {
    return null;
  }
}

async function fetchWikiServer(
  lang: 'vi' | 'en',
  title: string,
  author: string
): Promise<{
  title: string;
  url: string;
  extract: string;
  coverImageUrl?: string;
} | null> {
  const hasAuthor = Boolean(author && author !== 'Đang cập nhật');
  const queries =
    lang === 'vi'
      ? [
          `${title} tác phẩm`,
          `${title} truyện`,
          ...(hasAuthor ? [`"${title}" ${author}`] : []),
          title,
        ]
      : [title, ...(hasAuthor ? [`${title} ${author}`] : []), `${title} novel`];

  const seenPageIds = new Set<number>();

  for (const query of queries) {
    try {
      const searchUrl =
        `https://${lang}.wikipedia.org/w/api.php?action=query&list=search` +
        `&srsearch=${encodeURIComponent(query)}&srlimit=6&format=json`;
      const sRes = await fetch(searchUrl, {
        headers: { 'User-Agent': 'AIReadingPassport/1.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (!sRes.ok) continue;
      const sJson = (await sRes.json()) as {
        query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
      };
      const hits = sJson?.query?.search ?? [];
      if (hits.length === 0) continue;

      const sorted = [...hits].sort(
        (a, b) =>
          scoreWikiCandidate(b.title, b.snippet ?? '', title, author) -
          scoreWikiCandidate(a.title, a.snippet ?? '', title, author)
      );

      for (const candidate of sorted.slice(0, 2)) {
        if (seenPageIds.has(candidate.pageid)) continue;
        seenPageIds.add(candidate.pageid);

        if (scoreWikiCandidate(candidate.title, candidate.snippet ?? '', title, author) < 25) {
          continue;
        }

        const detailUrl =
          `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|info` +
          `&inprop=url&explaintext=1&pithumbsize=640&pageids=${candidate.pageid}&format=json`;
        const dRes = await fetch(detailUrl, {
          headers: { 'User-Agent': 'AIReadingPassport/1.0' },
          signal: AbortSignal.timeout(4500),
        });
        if (!dRes.ok) continue;
        const dJson = (await dRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                extract?: string;
                fullurl?: string;
                thumbnail?: { source?: string };
              }
            >;
          };
        };
        const page = dJson?.query?.pages?.[String(candidate.pageid)];
        const resolvedTitle = page?.title ?? candidate.title;
        const clean = cleanWikiText(page?.extract ?? '');
        if (clean.length < 220) continue;

        if (
          isLikelyAuthorBiography({
            candidateTitle: resolvedTitle,
            snippetOrExtract: clean,
            queryTitle: title,
            author,
          })
        ) {
          continue;
        }

        // If author is specified, make sure generic work titles (e.g. "Đất nước") aren't matched to another author's work
        if (hasAuthor) {
          const authorTokens = normalizeLookup(author)
            .split(' ')
            .filter((t) => t.length >= 2);
          const leadNorm = normalizeLookup(`${resolvedTitle} ${clean.slice(0, 1800)}`);
          const matchedAuthorTokens = authorTokens.filter((t) => leadNorm.includes(t));
          if (authorTokens.length >= 2 && matchedAuthorTokens.length < Math.min(2, authorTokens.length)) {
            continue;
          }
        }

        return {
          title: resolvedTitle,
          url:
            page?.fullurl ??
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(resolvedTitle.replace(/\s+/g, '_'))}`,
          extract: clean.slice(0, 14000),
          coverImageUrl: page?.thumbnail?.source,
        };
      }
    } catch {
      // ignore and try next query
    }
  }
  return null;
}

async function fetchGoogleBooksServer(
  title: string,
  author: string
): Promise<{ coverCandidates: string[]; note: string; url?: string } | null> {
  const hasAuthor = Boolean(author && author !== 'Đang cập nhật');
  const qList = [
    hasAuthor ? `intitle:${title} inauthor:${author}` : `intitle:${title}`,
    hasAuthor ? `${title} ${author}` : title,
  ];
  const qNorm = normalizeLookup(title);

  for (const q of qList) {
    try {
      const apiUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=6&printType=books`;
      const res = await fetch(apiUrl, {
        headers: { 'User-Agent': 'AIReadingPassport/1.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;

      const data = (await res.json()) as {
        items?: Array<{
          volumeInfo?: {
            title?: string;
            authors?: string[];
            description?: string;
            categories?: string[];
            infoLink?: string;
            imageLinks?: {
              extraLarge?: string;
              large?: string;
              medium?: string;
              small?: string;
              thumbnail?: string;
              smallThumbnail?: string;
            };
          };
        }>;
      };
      const items = data?.items ?? [];
      if (items.length === 0) continue;

      const scored = items
        .map((item) => {
          const info = item.volumeInfo;
          const rawTitle = info?.title ?? '';
          if (!doesTitleMatchQuery(rawTitle, title)) {
            return { info, score: -100 };
          }
          if (!doesAuthorMatchIfKnown(info?.authors ?? [], author)) {
            return { info, score: -100 };
          }
          const tNorm = normalizeLookup(rawTitle);
          const itemAuthors = normalizeLookup((info?.authors ?? []).join(' '));
          const aNorm = normalizeLookup(author);
          let score = 0;
          if (tNorm === qNorm) score += 100;
          else if (tNorm.includes(qNorm) || qNorm.includes(tNorm)) score += 60;
          else score += 40;
          if (hasAuthor && aNorm.length >= 4 && itemAuthors.includes(aNorm)) {
            score += 40;
          }
          if (info?.imageLinks?.thumbnail || info?.imageLinks?.medium || info?.imageLinks?.large) {
            score += 20;
          }
          if (info?.description) score += 10;
          return { info, score };
        })
        .filter((entry) => entry.score >= 55)
        .sort((a, b) => b.score - a.score);

      if (scored.length === 0) continue;

      const coverCandidates: string[] = [];
      for (const entry of scored) {
        const imgs = entry.info?.imageLinks;
        if (!imgs) continue;
        const raw =
          imgs.extraLarge ||
          imgs.large ||
          imgs.medium ||
          imgs.thumbnail ||
          imgs.small ||
          imgs.smallThumbnail;
        if (raw) {
          const upgraded = raw
            .replace(/^http:\/\//i, 'https://')
            .replace(/&edge=curl/gi, '')
            .replace(/([?&])zoom=\d/i, '$1zoom=2');
          if (!coverCandidates.includes(upgraded)) coverCandidates.push(upgraded);
          if (upgraded !== raw.replace(/^http:\/\//i, 'https://')) {
            coverCandidates.push(raw.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, ''));
          }
        }
      }

      const bestInfo = scored[0]?.info;
      const noteParts = [
        bestInfo?.authors?.length ? `Tác giả (Google Books): ${bestInfo.authors.join(', ')}` : '',
        bestInfo?.categories?.length ? `Thể loại: ${bestInfo.categories.join(', ')}` : '',
        bestInfo?.description ? `Giới thiệu: ${bestInfo.description.slice(0, 700)}` : '',
      ].filter(Boolean);

      if (coverCandidates.length > 0 || noteParts.length > 0) {
        return {
          coverCandidates,
          note: noteParts.join('\n'),
          url: bestInfo?.infoLink,
        };
      }
    } catch {
      // try next query
    }
  }
  return null;
}

async function fetchOpenLibraryServer(
  title: string,
  author: string
): Promise<{ coverCandidates: string[]; note: string; url?: string } | null> {
  const hasAuthor = Boolean(author && author !== 'Đang cập nhật');
  const asciiTitle = normalizeLookup(title);
  const queries = Array.from(
    new Set([
      hasAuthor ? `${title} ${author}` : title,
      hasAuthor && asciiTitle !== title.toLowerCase() ? `${asciiTitle} ${normalizeLookup(author)}` : asciiTitle,
    ].filter(Boolean))
  );

  for (const q of queries) {
    try {
      const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'AIReadingPassport/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        docs?: Array<{
          title?: string;
          author_name?: string[];
          cover_i?: number;
          isbn?: string[];
          first_sentence?: string[];
          subject?: string[];
          key?: string;
        }>;
      };
      const rawDocs = data?.docs ?? [];
      const aNorm = normalizeLookup(author);
      const docs = rawDocs
        .filter(
          (d) =>
            doesTitleMatchQuery(d.title ?? '', title) &&
            doesAuthorMatchIfKnown(d.author_name ?? [], author)
        )
        .sort((a, b) => {
          const aMatch =
            (normalizeLookup(a.title ?? '') === normalizeLookup(title) ? 60 : 30) +
            (hasAuthor && aNorm.length >= 4 && normalizeLookup((a.author_name ?? []).join(' ')).includes(aNorm)
              ? 40
              : 0);
          const bMatch =
            (normalizeLookup(b.title ?? '') === normalizeLookup(title) ? 60 : 30) +
            (hasAuthor && aNorm.length >= 4 && normalizeLookup((b.author_name ?? []).join(' ')).includes(aNorm)
              ? 40
              : 0);
          return bMatch - aMatch;
        });
      if (docs.length === 0) continue;

      const coverCandidates: string[] = [];
      for (const d of docs) {
        if (d.cover_i) {
          coverCandidates.push(`https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`);
        }
        if (d.isbn?.[0]) {
          coverCandidates.push(`https://covers.openlibrary.org/b/isbn/${d.isbn[0]}-L.jpg?default=false`);
        }
      }
      const doc = docs[0];
      const noteParts = [
        doc.author_name?.[0] ? `Tác giả (OpenLibrary): ${doc.author_name[0]}` : '',
        doc.first_sentence?.[0] ? `Câu mở đầu: ${doc.first_sentence[0]}` : '',
        doc.subject?.length ? `Chủ đề: ${doc.subject.slice(0, 8).join(', ')}` : '',
      ].filter(Boolean);

      return {
        coverCandidates: Array.from(new Set(coverCandidates)).slice(0, 5),
        note: noteParts.join('\n'),
        url: doc.key ? `https://openlibrary.org${doc.key}` : undefined,
      };
    } catch {
      // try next query
    }
  }
  return null;
}

async function extractOgImagesFromPageUrl(pageUrl: string): Promise<string[]> {
  if (!isSafePublicHttpUrl(pageUrl)) return [];
  try {
    const res = await fetch(pageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html')) return [];
    const finalBase = res.url || pageUrl;
    const html = (await res.text()).slice(0, 120000);
    const matches: string[] = [];

    const pushResolved = (raw: string) => {
      const cleaned = raw.trim().replace(/&amp;/g, '&');
      if (!cleaned || /favicon|logo|icon|sprite|avatar|placeholder/i.test(cleaned)) return;
      try {
        const resolved = new URL(cleaned, finalBase).href;
        if (resolved.startsWith('http')) {
          matches.push(resolved);
        }
      } catch {
        // ignore invalid relative URL
      }
    };

    const metaRegex =
      /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image|og:image:secure_url)["'][^>]+content=["']([^"']+)["'][^>]*>|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|og:image:secure_url)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = metaRegex.exec(html)) !== null) {
      pushResolved(m[1] || m[2] || '');
    }

    // Also inspect JSON-LD "image" fields common on Fahasa/Goodreads/Tiki/book pages
    const jsonLdImgRegex = /"image"\s*:\s*"(https?:[^"]+)"/gi;
    while ((m = jsonLdImgRegex.exec(html)) !== null) {
      pushResolved(m[1]);
    }

    // Fallback: explicit book cover <img> tags
    const coverImgRegex = /<img[^>]+(?:alt|class|id)=["'][^"']*(?:cover|bia|book|product)[^"']*["'][^>]+src=["']([^"']+)["'][^>]*>/gi;
    while ((m = coverImgRegex.exec(html)) !== null) {
      pushResolved(m[1]);
    }

    return Array.from(new Set(matches)).slice(0, 4);
  } catch {
    return [];
  }
}

async function aiFindBookCoverCandidates(
  ai: GoogleGenAI,
  title: string,
  author: string
): Promise<{ candidateImageUrls: string[]; pageUrls: string[] }> {
  try {
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Hãy tìm trên Internet trang sách hoặc ấn bản có ảnh bìa của tác phẩm "${title}"${
        author && author !== 'Đang cập nhật' ? ` của tác giả "${author}"` : ''
      } (ví dụ trên Fahasa, Tiki, Nhã Nam, NXB Kim Đồng, NXB Văn học, Goodreads, Google Books hoặc Wikipedia).
Trả về ngắn gọn (tối đa 5 dòng):
- Mã ISBN-13 hoặc ISBN-10 của ấn bản sách (nếu có)
- Tên ấn bản / tuyển tập có chứa tác phẩm và URL trang sách chính thức hoặc URL ảnh bìa nếu có.`,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      } as never,
    });

    const text = resp.text ?? '';
    const candidateImageUrls: string[] = [];
    const pageUrls: string[] = [];

    // Extract ISBNs and map directly to reliable cover APIs
    const isbnMatches = text.replace(/[-\s]/g, '').match(/\b(?:97[89]\d{10}|\d{9}[\dX])\b/g) ?? [];
    for (const isbn of Array.from(new Set(isbnMatches)).slice(0, 4)) {
      candidateImageUrls.push(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`);
      try {
        const gbRes = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`, {
          signal: AbortSignal.timeout(3000),
        });
        if (gbRes.ok) {
          const gbData = (await gbRes.json()) as {
            items?: Array<{ volumeInfo?: { imageLinks?: { large?: string; medium?: string; thumbnail?: string } } }>;
          };
          const links = gbData?.items?.[0]?.volumeInfo?.imageLinks;
          const url = links?.large || links?.medium || links?.thumbnail;
          if (url) candidateImageUrls.push(url.replace(/^http:\/\//i, 'https://'));
        }
      } catch {
        // ignore ISBN lookup timeout
      }
    }

    // Extract direct image links mentioned in text
    const urlMatches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? [];
    for (const u of urlMatches) {
      if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(u)) {
        candidateImageUrls.push(u);
      } else {
        pageUrls.push(u);
      }
    }

    // Collect grounded search web URLs to extract og:image
    const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    for (const c of chunks) {
      const uri = (c as { web?: { uri?: string } })?.web?.uri;
      if (uri && uri.startsWith('http')) {
        if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(uri)) {
          candidateImageUrls.push(uri);
        } else {
          pageUrls.push(uri);
        }
      }
    }

    return {
      candidateImageUrls: Array.from(new Set(candidateImageUrls)).slice(0, 6),
      pageUrls: Array.from(new Set(pageUrls)).slice(0, 6),
    };
  } catch {
    return { candidateImageUrls: [], pageUrls: [] };
  }
}

export async function findBookCoverAutomatically(params: {
  ai?: GoogleGenAI | null;
  title: string;
  author?: string;
  existingWikiCover?: string;
  prefetchedGoogleCovers?: string[];
  prefetchedOpenLibCovers?: string[];
  cacheDir?: string;
}): Promise<FoundBookCoverResult> {
  const { ai, title, author = '', existingWikiCover, cacheDir } = params;

  const candidatePool: Array<{ url: string; sourceName: string }> = [];
  if (existingWikiCover) {
    candidatePool.push({ url: existingWikiCover, sourceName: 'Wikipedia' });
  }

  let googleCovers = params.prefetchedGoogleCovers;
  let openLibCovers = params.prefetchedOpenLibCovers;

  if (!googleCovers || !openLibCovers || !existingWikiCover) {
    const [viWikiRes, gbRes, olRes] = await Promise.all([
      existingWikiCover ? Promise.resolve(null) : fetchWikiServer('vi', title, author),
      googleCovers ? Promise.resolve(null) : fetchGoogleBooksServer(title, author),
      openLibCovers ? Promise.resolve(null) : fetchOpenLibraryServer(title, author),
    ]);
    if (!existingWikiCover) {
      let wikiCover = viWikiRes?.coverImageUrl;
      if (!wikiCover) {
        const enWikiRes = await fetchWikiServer('en', title, author);
        wikiCover = enWikiRes?.coverImageUrl;
      }
      if (wikiCover) {
        candidatePool.push({ url: wikiCover, sourceName: 'Wikipedia' });
      }
    }
    googleCovers = googleCovers ?? gbRes?.coverCandidates ?? [];
    openLibCovers = openLibCovers ?? olRes?.coverCandidates ?? [];
  }

  for (const u of googleCovers) {
    candidatePool.push({ url: u, sourceName: 'Google Books' });
  }
  for (const u of openLibCovers) {
    candidatePool.push({ url: u, sourceName: 'OpenLibrary' });
  }

  // Test non-AI fast candidates first
  for (const cand of candidatePool) {
    const verified = await verifyAndCacheRemoteCover(cand.url, cacheDir, title);
    if (verified) {
      return {
        found: true,
        coverImageUrl: verified.cachedPath,
        coverDataUrl: verified.dataUrl,
        sourceUrl: verified.sourceUrl,
        sourceName: cand.sourceName,
      };
    }
  }

  // AI Google Search fallback when standard book databases didn't have a verified cover
  if (ai) {
    const aiSearch = await aiFindBookCoverCandidates(ai, title, author);
    for (const imgUrl of aiSearch.candidateImageUrls) {
      const verified = await verifyAndCacheRemoteCover(imgUrl, cacheDir, title);
      if (verified) {
        return {
          found: true,
          coverImageUrl: verified.cachedPath,
          coverDataUrl: verified.dataUrl,
          sourceUrl: verified.sourceUrl,
          sourceName: 'AI Tìm kiếm trực tuyến',
        };
      }
    }

    const ogLists = await Promise.all(aiSearch.pageUrls.map((u) => extractOgImagesFromPageUrl(u)));
    for (const ogUrl of ogLists.flat()) {
      const verified = await verifyAndCacheRemoteCover(ogUrl, cacheDir, title);
      if (verified) {
        return {
          found: true,
          coverImageUrl: verified.cachedPath,
          coverDataUrl: verified.dataUrl,
          sourceUrl: verified.sourceUrl,
          sourceName: 'AI Tìm kiếm trực tuyến',
        };
      }
    }
  }

  return { found: false };
}

async function fetchViaGeminiGoogleSearch(
  ai: GoogleGenAI,
  title: string,
  author: string
): Promise<{ text: string; urls: string[] } | null> {
  try {
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Hãy tìm kiếm thông tin chính xác trên Internet về TÁC PHẨM / CUỐN SÁCH "${title}"${
        author && author !== 'Đang cập nhật' ? ` (của tác giả: ${author})` : ''
      }.

CHÚ Ý QUAN TRỌNG: Tập trung hoàn toàn vào NỘI DUNG TÁC PHẨM / CUỐN SÁCH "${title}", KHÔNG viết tiểu sử cuộc đời của tác giả!

Trình bày chi tiết bằng tiếng Việt theo 5 mục rõ ràng để làm tư liệu ra câu hỏi đọc hiểu cho học sinh:
1. Giới thiệu tác phẩm "${title}" (xuất xứ, hoàn cảnh ra đời, thể loại, bối cảnh).
2. Nhân vật / hình tượng chính và đặc điểm nổi bật trong tác phẩm.
3. Tóm tắt đầy đủ diễn biến cốt truyện / nội dung các phần chính theo trình tự.
4. Những chi tiết, sự kiện, câu thơ/lời thoại hoặc kiến thức tiêu biểu trong tác phẩm.
5. Chủ đề, giá trị nhân văn và bài học rút ra từ tác phẩm "${title}".

Lưu ý: Chỉ tổng hợp các tình tiết thực sự có trong tác phẩm gốc dựa trên kết quả tìm kiếm, không bịa đặt chi tiết ngoài sách.`,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      } as never,
    });

    const text = (resp.text ?? '').trim();
    const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const urls = chunks
      .map((c: { web?: { uri?: string } }) => c?.web?.uri)
      .filter((u): u is string => typeof u === 'string' && u.startsWith('http'));

    if (text.length < 250) return null;
    return { text, urls: Array.from(new Set(urls)).slice(0, 5) };
  } catch {
    return null;
  }
}

export class OnlineBookCacheStore {
  private readonly filePath: string;
  private cache = new Map<string, RetrievedOnlineBook>();

  constructor(cacheDir: string) {
    this.filePath = path.resolve(cacheDir, '.online-book-cache.json');
    this.load();
  }

  private load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, RetrievedOnlineBook>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (
            v &&
            v.found &&
            v.extract &&
            v.cacheVersion === 4 &&
            !isLikelyAuthorBiography({
              candidateTitle: v.sourceTitle || v.title,
              snippetOrExtract: v.extract,
              queryTitle: v.title,
              author: v.author,
            }) &&
            (v.sourceOrigin === 'online_search' || doesTitleMatchQuery(v.sourceTitle || v.title, v.title))
          ) {
            this.cache.set(k, v);
          }
        }
      }
    } catch {
      // ignore corrupt cache
    }
  }

  private save() {
    try {
      const obj: Record<string, RetrievedOnlineBook> = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(this.filePath, JSON.stringify(obj, null, 2), 'utf-8');
    } catch {
      // non-fatal
    }
  }

  get(title: string): RetrievedOnlineBook | null {
    return this.cache.get(normalizeLookup(title)) ?? null;
  }

  set(title: string, record: RetrievedOnlineBook) {
    this.cache.set(normalizeLookup(title), record);
    this.save();
  }
}

export async function retrieveBookContentFromWeb(params: {
  ai?: GoogleGenAI | null;
  title: string;
  author: string;
  cache?: OnlineBookCacheStore;
  cacheDir?: string;
}): Promise<RetrievedOnlineBook | null> {
  const { ai, title, author, cache, cacheDir } = params;
  const cached = cache?.get(title);
  if (cached) return cached;

  // Step 1: Fast parallel lookup from Vietnamese Wikipedia, Google Books & OpenLibrary
  const [viWiki, googleBooks, openLib] = await Promise.all([
    fetchWikiServer('vi', title, author),
    fetchGoogleBooksServer(title, author),
    fetchOpenLibraryServer(title, author),
  ]);

  let wiki = viWiki;
  if (!wiki) {
    wiki = await fetchWikiServer('en', title, author);
  }

  const combinedParts: string[] = [];
  const referenceUrls: string[] = [];
  let sourceOrigin: RetrievedOnlineBook['sourceOrigin'] = 'wikipedia';
  let sourceTitle = title;
  let sourceUrl = '';

  if (wiki) {
    combinedParts.push(`=== NGUỒN WIKIPEDIA: ${wiki.title} ===\n${wiki.extract}`);
    sourceTitle = wiki.title;
    sourceUrl = wiki.url;
    referenceUrls.push(wiki.url);
  }

  if (googleBooks?.note) {
    combinedParts.push(`=== THÔNG TIN SÁCH (GOOGLE BOOKS) ===\n${googleBooks.note}`);
    if (googleBooks.url) referenceUrls.push(googleBooks.url);
  }

  if (openLib?.note) {
    combinedParts.push(`=== THÔNG TIN MỞ RỘNG (OPENLIBRARY) ===\n${openLib.note}`);
    if (openLib.url) referenceUrls.push(openLib.url);
  }

  // Step 2: If Wikipedia didn't have rich book text (< 750 chars), query Gemini with Google Search grounding!
  const currentLen = combinedParts.join('\n').length;
  if (ai && currentLen < 750) {
    const searchRes = await fetchViaGeminiGoogleSearch(ai, title, author);
    if (searchRes) {
      combinedParts.push(`=== TỔNG HỢP TÌM KIẾM TRỰC TUYẾN (GOOGLE SEARCH) ===\n${searchRes.text}`);
      sourceOrigin = 'online_search';
      if (!sourceUrl && searchRes.urls[0]) {
        sourceUrl = searchRes.urls[0];
      }
      for (const u of searchRes.urls) {
        if (!referenceUrls.includes(u)) referenceUrls.push(u);
      }
    }
  }

  // Step 3: Automatically find & cache verified real book cover image
  const coverResult = await findBookCoverAutomatically({
    ai,
    title,
    author,
    existingWikiCover: wiki?.coverImageUrl,
    prefetchedGoogleCovers: googleBooks?.coverCandidates ?? [],
    prefetchedOpenLibCovers: openLib?.coverCandidates ?? [],
    cacheDir,
  });

  const extract = combinedParts.join('\n\n').trim().slice(0, 18000);
  if (extract.length < 220) {
    return null;
  }

  const record: RetrievedOnlineBook = {
    found: true,
    cacheVersion: 4,
    title,
    author,
    sourceOrigin,
    sourceTitle,
    sourceUrl: sourceUrl || referenceUrls[0] || 'https://vi.wikipedia.org',
    referenceUrls,
    extract,
    coverImageUrl: coverResult.coverImageUrl,
    coverSourceUrl: coverResult.sourceUrl,
    retrievedAt: new Date().toISOString(),
  };

  cache?.set(title, record);
  return record;
}
