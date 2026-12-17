import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  BookQuestionBankStore,
  INSUFFICIENT_BOOK_DATA_MESSAGE,
  evaluateOpenApplicationAnswer,
  extractBookSourceMaterial,
  getOrBuildVerifiedBookQuestionBank,
} from './serverBookQuestionEngine.ts';
import type { EngineBookRecord } from './serverBookQuestionEngine.ts';
import {
  OnlineBookCacheStore,
  findBookCoverAutomatically,
  readCachedCoverImage,
  retrieveBookContentFromWeb,
} from './serverBookRetrieval.ts';
import {
  buildBookGameThemeTitle,
  inferChallengeMotif,
} from './src/data/bookSceneArtwork.tsx';
import { getCuratedMiniGameBank } from './src/data/onlineBookClient.ts';
import type { BookShelfId } from './src/data/bookWorldData.ts';
import type { ChallengeVisualMotif } from './src/types/passport.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const QUIZ_CACHE_FILE = path.resolve(__dirname, '.quiz-cache.json');
const ADMIN_AUTH_STORE_FILE = path.resolve(__dirname, '.admin-auth-store.json');
const LIBRARY_BOOKS_STORE_FILE = path.resolve(__dirname, '.library-books-store.json');
const LIBRARY_MEDIA_DIR = path.resolve(__dirname, '.library-media');
const BOOK_QUESTION_BANKS_FILE = path.resolve(__dirname, '.book-question-banks.json');
const bookQuestionBankStore = new BookQuestionBankStore(BOOK_QUESTION_BANKS_FILE);
const onlineBookCache = new OnlineBookCacheStore(__dirname);
let adminSessionSecret =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  crypto
    .createHmac('sha256', 'ai-reading-passport-admin-session-v2')
    .update(
      [
        process.env.GEMINI_API_KEY ?? '',
        process.env.K_SERVICE ?? '',
        process.env.GOOGLE_CLOUD_PROJECT ?? '',
        'fsc-passport-server',
      ].join('|')
    )
    .digest('hex');
const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const AI_PUZZLE_TIMEOUT_MS = 18000;
const RETRY_DELAY_MS = 2000;
const MAX_RETRIES = 3;

interface AdminPasswordRecord {
  salt: string;
  hash: string;
}

interface AdminAuthStore {
  primaryAdminEmail: string | null;
  adminEmails: string[];
  viewerEmails: string[];
  passwordHashes: Record<string, AdminPasswordRecord>;
  recoveryCodeHashes: Record<string, AdminPasswordRecord>;
  passwordUpdatedAt: Record<string, number>;
  sessionSecret?: string;
}

interface VerifiedAdminSession {
  email: string;
  role: 'admin' | 'viewer';
  isPrimary: boolean;
  jti: string;
}

const revokedTokenJtis = new Set<string>();
const resetAttemptsByKey = new Map<string, { count: number; resetAt: number }>();
const otpSendAttemptsByIp = new Map<string, { count: number; resetAt: number }>();
const emailResetOtps = new Map<
  string,
  { salt: string; hash: string; expiresAt: number; attempts: number; sentAt: number }
>();
const RESET_RATE_LIMIT_MAX = 5;
const RESET_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailTransportConfig():
  | { provider: 'resend'; apiKey: string; from: string }
  | {
      provider: 'smtp';
      host: string;
      port: number;
      secure: boolean;
      user: string;
      pass: string;
      from: string;
    }
  | null {
  const resendKey = String(process.env.RESEND_API_KEY ?? '').trim();
  if (resendKey) {
    const from =
      String(process.env.EMAIL_FROM ?? process.env.SMTP_FROM ?? '').trim() ||
      'AI Reading Passport <onboarding@resend.dev>';
    return { provider: 'resend', apiKey: resendKey, from };
  }

  const smtpUser = String(process.env.SMTP_USER ?? '').trim();
  const smtpPass = String(process.env.SMTP_PASS ?? '').trim();
  if (smtpUser && smtpPass) {
    const host = String(process.env.SMTP_HOST ?? '').trim() || 'smtp.gmail.com';
    const rawPort = Number(process.env.SMTP_PORT);
    const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;
    const secure = port === 465;
    const from =
      String(process.env.SMTP_FROM ?? process.env.EMAIL_FROM ?? '').trim() ||
      `AI Reading Passport <${smtpUser}>`;
    return { provider: 'smtp', host, port, secure, user: smtpUser, pass: smtpPass, from };
  }

  return null;
}

function isEmailDeliveryConfigured(): boolean {
  return getEmailTransportConfig() !== null;
}

async function sendAdminEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = getEmailTransportConfig();
  if (!cfg) {
    return { ok: false, error: 'EMAIL_NOT_CONFIGURED' };
  }

  try {
    if (cfg.provider === 'resend') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!resp.ok) {
        return { ok: false, error: 'EMAIL_SEND_FAILED' };
      }
      return { ok: true };
    }

    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: cfg.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { ok: true };
  } catch {
    return { ok: false, error: 'EMAIL_SEND_FAILED' };
  }
}

function buildAdminOtpEmailContent(otpCode: string, recipientEmail: string): {
  subject: string;
  text: string;
  html: string;
} {
  const safeCode = escapeHtml(otpCode);
  const safeEmail = escapeHtml(recipientEmail);
  return {
    subject: '[AI Reading Passport] Mã xác nhận cài lại mật khẩu Quản trị viên',
    text: [
      'Xin chào Quản trị viên AI Reading Passport - Hộ chiếu sách thông minh,',
      '',
      `Mã xác nhận cài lại mật khẩu của tài khoản ${recipientEmail} là: ${otpCode}`,
      '',
      'Mã này có hiệu lực trong 10 phút và chỉ dùng được 1 lần.',
      'Nếu bạn không yêu cầu cài lại mật khẩu, vui lòng bỏ qua email này.',
    ].join('\n'),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #dbeafe;border-radius:16px;background:#ffffff;color:#0f172a;">
        <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#1d4ed8;margin:0 0 6px;">AI READING PASSPORT · HỘ CHIẾU SÁCH THÔNG MINH</p>
        <h2 style="font-size:20px;color:#0b2d73;margin:0 0 12px;">Mã xác nhận cài lại mật khẩu Quản trị viên</h2>
        <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">Bạn vừa yêu cầu cài lại mật khẩu quản trị cho tài khoản <strong>${safeEmail}</strong>. Hãy nhập mã 6 chữ số bên dưới vào trang quản trị:</p>
        <div style="text-align:center;padding:16px;border-radius:12px;background:#eff6ff;border:2px dashed #60a5fa;margin:0 0 16px;">
          <span style="font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#0b2d73;">${safeCode}</span>
        </div>
        <p style="font-size:13px;color:#475569;line-height:1.5;margin:0 0 8px;">Mã có hiệu lực trong <strong>10 phút</strong> và chỉ sử dụng 1 lần.</p>
        <p style="font-size:12px;color:#64748b;line-height:1.5;margin:0;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này — mật khẩu hiện tại của bạn vẫn an toàn.</p>
      </div>
    `,
  };
}

function buildRecoveryCodeEmailContent(
  recoveryCode: string,
  recipientEmail: string,
  reasonLabel: string
): { subject: string; text: string; html: string } {
  const safeCode = escapeHtml(recoveryCode);
  const safeEmail = escapeHtml(recipientEmail);
  const safeReason = escapeHtml(reasonLabel);
  return {
    subject: `[AI Reading Passport] ${reasonLabel}`,
    text: [
      'Xin chào Quản trị viên AI Reading Passport - Hộ chiếu sách thông minh,',
      '',
      `Tài khoản quản trị ${recipientEmail} vừa hoàn tất: ${reasonLabel}.`,
      `Mã khôi phục dự phòng (Recovery Code) mới của bạn là: ${recoveryCode}`,
      '',
      'Hãy lưu giữ mã này cẩn thận để phòng trường hợp quên mật khẩu.',
    ].join('\n'),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #dbeafe;border-radius:16px;background:#ffffff;color:#0f172a;">
        <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#1d4ed8;margin:0 0 6px;">AI READING PASSPORT · HỘ CHIẾU SÁCH THÔNG MINH</p>
        <h2 style="font-size:19px;color:#0b2d73;margin:0 0 12px;">${safeReason}</h2>
        <p style="font-size:14px;line-height:1.6;margin:0 0 14px;">Tài khoản quản trị <strong>${safeEmail}</strong> đã được bảo vệ thành công. Dưới đây là <strong>Mã khôi phục dự phòng</strong> để bạn dùng khi quên mật khẩu:</p>
        <div style="text-align:center;padding:14px;border-radius:12px;background:#fefce8;border:2px solid #facc15;margin:0 0 16px;">
          <span style="font-family:monospace;font-size:20px;font-weight:800;letter-spacing:2px;color:#0b2d73;">${safeCode}</span>
        </div>
        <p style="font-size:12px;color:#64748b;line-height:1.5;margin:0;">Vì lý do bảo mật, hệ thống không bao giờ lưu hay gửi mật khẩu dạng văn bản rõ qua email.</p>
      </div>
    `,
  };
}

function isOtpIpRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const entry = otpSendAttemptsByIp.get(ipKey);
  if (!entry) return false;
  if (now > entry.resetAt) {
    otpSendAttemptsByIp.delete(ipKey);
    return false;
  }
  return entry.count >= RESET_RATE_LIMIT_MAX;
}

function recordOtpIpRequest(ipKey: string): void {
  const now = Date.now();
  const entry = otpSendAttemptsByIp.get(ipKey);
  if (!entry || now > entry.resetAt) {
    otpSendAttemptsByIp.set(ipKey, { count: 1, resetAt: now + RESET_RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
    otpSendAttemptsByIp.set(ipKey, entry);
  }
}

function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase().slice(0, 160);
}

function normalizeRecoveryCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .slice(0, 64);
}

function generateRecoveryCode(): string {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `RP-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

const DEFAULT_ADMIN_EMAILS: string[] = [
  'trangtnh2@fe.edu.vn',
  'lieuvo532106@gmail.com',
];

function getEnvAdminEmails(): string[] {
  const rawList = [
    process.env.ADMIN_EMAIL ?? '',
    ...(process.env.ADMIN_ALLOWED_EMAILS ?? '').split(/[,;\s]+/),
  ];
  return Array.from(
    new Set(rawList.map(normalizeEmail).filter((e) => EMAIL_REGEX.test(e)))
  );
}

function getEnvAdminCredentials(): { email: string; password: string } | null {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const password = String(process.env.ADMIN_PASSWORD ?? '');
  if (email && EMAIL_REGEX.test(email) && password.length >= 6) {
    return { email, password };
  }
  return null;
}

function getEnvRecoveryCode(): string | null {
  const code = String(process.env.ADMIN_RECOVERY_CODE ?? '').trim();
  return code.length >= 6 ? code : null;
}

function isResetRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = resetAttemptsByKey.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    resetAttemptsByKey.delete(key);
    return false;
  }
  return entry.count >= RESET_RATE_LIMIT_MAX;
}

function recordFailedResetAttempt(key: string): void {
  const now = Date.now();
  const entry = resetAttemptsByKey.get(key);
  if (!entry || now > entry.resetAt) {
    resetAttemptsByKey.set(key, { count: 1, resetAt: now + RESET_RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
    resetAttemptsByKey.set(key, entry);
  }
}

function clearResetRateLimit(key: string): void {
  resetAttemptsByKey.delete(key);
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHmac('sha256', adminSessionSecret).update(a).digest();
  const digestB = crypto.createHmac('sha256', adminSessionSecret).update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

let adminAuthStore: AdminAuthStore = {
  primaryAdminEmail: null,
  adminEmails: [],
  viewerEmails: [],
  passwordHashes: {},
  recoveryCodeHashes: {},
  passwordUpdatedAt: {},
};

function parsePasswordRecordMap(raw: unknown): Record<string, AdminPasswordRecord> {
  const out: Record<string, AdminPasswordRecord> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, Partial<AdminPasswordRecord>>)) {
      const cleanEmail = normalizeEmail(k);
      if (
        cleanEmail &&
        v &&
        typeof v.salt === 'string' &&
        typeof v.hash === 'string' &&
        v.salt.length >= 16 &&
        v.hash.length >= 64
      ) {
        out[cleanEmail] = { salt: v.salt, hash: v.hash };
      }
    }
  }
  return out;
}

let adminAuthStoreMtimeMs = 0;

function loadAdminAuthStore() {
  try {
    if (!fs.existsSync(ADMIN_AUTH_STORE_FILE)) return;
    const stat = fs.statSync(ADMIN_AUTH_STORE_FILE);
    const raw = fs.readFileSync(ADMIN_AUTH_STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthStore>;
    const primary = parsed.primaryAdminEmail ? normalizeEmail(parsed.primaryAdminEmail) : null;
    const admins = Array.isArray(parsed.adminEmails)
      ? Array.from(new Set(parsed.adminEmails.map(normalizeEmail).filter((e) => EMAIL_REGEX.test(e))))
      : [];
    if (primary && !admins.includes(primary)) admins.unshift(primary);
    const viewers = Array.isArray(parsed.viewerEmails)
      ? Array.from(
          new Set(
            parsed.viewerEmails
              .map(normalizeEmail)
              .filter((e) => EMAIL_REGEX.test(e) && !admins.includes(e))
          )
        )
      : [];
    const passwordHashes = parsePasswordRecordMap(parsed.passwordHashes);
    const recoveryCodeHashes = parsePasswordRecordMap(parsed.recoveryCodeHashes);
    const passwordUpdatedAt: Record<string, number> = {};
    if (parsed.passwordUpdatedAt && typeof parsed.passwordUpdatedAt === 'object') {
      for (const [k, v] of Object.entries(parsed.passwordUpdatedAt)) {
        const cleanEmail = normalizeEmail(k);
        if (cleanEmail && typeof v === 'number' && Number.isFinite(v)) {
          passwordUpdatedAt[cleanEmail] = v;
        }
      }
    }
    const storedSecret =
      typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32
        ? parsed.sessionSecret
        : undefined;
    if (!process.env.ADMIN_SESSION_SECRET?.trim()) {
      if (storedSecret) {
        adminSessionSecret = storedSecret;
      }
    }
    adminAuthStore = {
      primaryAdminEmail: primary,
      adminEmails: admins,
      viewerEmails: viewers,
      passwordHashes,
      recoveryCodeHashes,
      passwordUpdatedAt,
      sessionSecret: storedSecret || adminSessionSecret,
    };
    adminAuthStoreMtimeMs = stat.mtimeMs;
  } catch {
    // Keep clean in-memory store if unreadable
  }
}

function ensureFreshAdminAuthStore() {
  try {
    if (!fs.existsSync(ADMIN_AUTH_STORE_FILE)) return;
    const stat = fs.statSync(ADMIN_AUTH_STORE_FILE);
    if (stat.mtimeMs !== adminAuthStoreMtimeMs) {
      loadAdminAuthStore();
    }
  } catch {
    // Ignore transient stat error
  }
}

function saveAdminAuthStore() {
  try {
    if (!adminAuthStore.sessionSecret) {
      adminAuthStore.sessionSecret = adminSessionSecret;
    }
    fs.writeFileSync(ADMIN_AUTH_STORE_FILE, JSON.stringify(adminAuthStore, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
    const stat = fs.statSync(ADMIN_AUTH_STORE_FILE);
    adminAuthStoreMtimeMs = stat.mtimeMs;
  } catch {
    // Non-fatal persistence error; in-memory state remains active
  }
}

loadAdminAuthStore();
if (fs.existsSync(ADMIN_AUTH_STORE_FILE) && !adminAuthStore.sessionSecret) {
  adminAuthStore.sessionSecret = adminSessionSecret;
  saveAdminAuthStore();
}

function getEffectiveAdminLists(): {
  primaryAdminEmail: string | null;
  adminEmails: string[];
  viewerEmails: string[];
  configuredViaEnv: boolean;
} {
  const envEmails = getEnvAdminEmails();
  const primary =
    envEmails[0] ?? adminAuthStore.primaryAdminEmail ?? DEFAULT_ADMIN_EMAILS[0];
  const admins = Array.from(
    new Set([
      ...(primary ? [primary] : []),
      ...envEmails,
      ...DEFAULT_ADMIN_EMAILS,
      ...adminAuthStore.adminEmails,
    ])
  );
  const viewers = adminAuthStore.viewerEmails.filter((e) => !admins.includes(e));
  return {
    primaryAdminEmail: primary,
    adminEmails: admins,
    viewerEmails: viewers,
    configuredViaEnv: envEmails.length > 0,
  };
}

function issueAdminToken(email: string, role: 'admin' | 'viewer'): string {
  const updatedAt = adminAuthStore.passwordUpdatedAt[email] ?? 0;
  const now = Math.max(Date.now(), updatedAt);
  const payload = {
    email,
    role,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: now,
    exp: now + ADMIN_TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', adminSessionSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyAdminBearer(req: Request): VerifiedAdminSession | null {
  ensureFreshAdminAuthStore();
  const header = String(req.headers.authorization ?? '');
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', adminSessionSecret)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeEqualStrings(sigB64, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      email?: string;
      role?: string;
      jti?: string;
      iat?: number;
      exp?: number;
    };
    if (!parsed.email || !parsed.jti || !parsed.exp || Date.now() > parsed.exp) return null;
    if (revokedTokenJtis.has(parsed.jti)) return null;

    const email = normalizeEmail(parsed.email);

    const lists = getEffectiveAdminLists();
    const isAdmin = lists.adminEmails.includes(email);
    const isViewer = !isAdmin && lists.viewerEmails.includes(email);
    if (!isAdmin && !isViewer) return null;

    return {
      email,
      role: isAdmin ? 'admin' : 'viewer',
      isPrimary: email === lists.primaryAdminEmail,
      jti: parsed.jti,
    };
  } catch {
    return null;
  }
}

function requireAdminAuth(
  req: Request,
  res: Response,
  requiredRole: 'admin' | 'any' = 'any'
): VerifiedAdminSession | null {
  const session = verifyAdminBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Phiên quản trị đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại.' });
    return null;
  }
  if (requiredRole === 'admin' && session.role !== 'admin') {
    res.status(403).json({ error: 'Tài khoản Người xem không có quyền thực hiện thao tác quản trị này.' });
    return null;
  }
  return session;
}

interface CachedQuizPiece {
  id: number;
  pieceTitle: string;
  focusKeyword?: string;
  visualMotif?: ChallengeVisualMotif;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface CachedQuizPayload {
  cacheVersion?: number;
  bookThemeTag: string;
  gameThemeTitle?: string;
  secretKeyword: string;
  keywordHint: string;
  keywordExplanation: string;
  illustrationEmoji: string;
  illustrationCaption: string;
  illustrationImageUrl?: string;
  sceneTheme?: string;
  sourceOrigin?: 'library' | 'online_search' | 'wikipedia' | 'curated' | 'ai';
  sourceSummaryTitle?: string;
  sourceUrl?: string;
  pieces: CachedQuizPiece[];
  cachedAt: string;
}

function inferSceneThemeOnServer(title: string, theme = '', caption = ''): string {
  const norm = `${title} ${theme} ${caption}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase();
  if (norm.includes('tam cam') || norm.includes('qua thi') || norm.includes('ca bong')) {
    return 'folktale_tamcam';
  }
  if (norm.includes('thach sanh') || norm.includes('dan than') || norm.includes('nieu com')) {
    return 'folktale_thachsanh';
  }
  if (norm.includes('cay tre') || norm.includes('tram dot') || norm.includes('khac nhap')) {
    return 'folktale_caytre';
  }
  if (norm.includes('thanh giong') || norm.includes('ngua sat') || norm.includes('phu dong')) {
    return 'folktale_thanhgiong';
  }
  if (/co tich|son tinh|su tich|chu cuoi|so dua|dan gian/.test(norm)) {
    return 'folktale_vn';
  }
  if (/de men|de choat|de trui|con trung|dong co/.test(norm)) return 'nature_insect';
  if (/hoang tu be|b612|tieu hanh tinh|hoa hong/.test(norm)) return 'space_prince';
  if (/dua hau|mai an tiem|hai van dam|dao hoang|bien ca|robinson/.test(norm)) return 'adventure_sea';
  if (/totto|tomoe|toa tau|tuoi tho|hoa vang|kinh van hoa|truong|cay cam ngot/.test(norm)) {
    return 'school_childhood';
  }
  if (
    /bup sen xanh|lang sen|bac ho|nguyen sinh cung|nguyen tat thanh/.test(
      norm
    )
  ) {
    return 'history_hero';
  }
  if (
    /dat nuoc|viet bac|tay tien|nguoi ha noi|chiec luoc nga|dat rung phuong nam|tuoi tho du doi|vo bo|lang le sa pa|lich su|anh hung/.test(
      norm
    )
  ) {
    return 'vietnam_homeland';
  }
  if (/khoa hoc|doraemon|conan|vu tru|tri tue/.test(norm)) return 'science_discovery';
  return 'classic_literature';
}

const quizCache = new Map<string, CachedQuizPayload>();

function normalizeBookKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadQuizCacheFromDisk() {
  try {
    if (!fs.existsSync(QUIZ_CACHE_FILE)) return;
    const raw = fs.readFileSync(QUIZ_CACHE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, CachedQuizPayload>;
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        v.cacheVersion === 6 &&
        Array.isArray(v.pieces) &&
        v.pieces.length === 4 &&
        v.secretKeyword
      ) {
        quizCache.set(k, v);
      }
    }
  } catch {
    // Start with empty cache if unreadable
  }
}

function saveQuizCacheToDisk() {
  try {
    const obj: Record<string, CachedQuizPayload> = {};
    for (const [k, v] of quizCache.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(QUIZ_CACHE_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch {
    // Non-fatal persistence error
  }
}

loadQuizCacheFromDisk();

// ==================== SERVER-SIDE BOOK WORLD LIBRARY PERSISTENCE ====================
const VALID_SHELF_IDS = new Set([
  'bac-ho',
  'to-quoc',
  'thieu-nhi',
  'tuoi-teen',
  'kinh-dien',
  'read-share-inspire',
]);

interface ServerLibraryBook {
  id: string;
  isUploaded: true;
  hasAttachedFile?: boolean;
  fileBlobKey?: string;
  fileUrl?: string;
  shelfIds: string[];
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
  hasCustomSummary?: boolean;
  sourceContent?: string;
  contentUpdatedAt?: string;
  highlights: string[];
  cover: {
    gradientFrom: string;
    gradientTo: string;
    spineColor: string;
    accentColor: string;
    textColor: string;
    motif: 'lotus' | 'star' | 'castle' | 'compass' | 'classic' | 'spark';
  };
  fileName: string;
  fileType: string;
  fileSize: number;
  coverImageUrl?: string;
  uploadedBy: string;
  uploadedAt: string;
}

function serializeLibraryBooksForClient(books: ServerLibraryBook[]) {
  return books.map((b) => {
    const src = extractBookSourceMaterial(b, LIBRARY_MEDIA_DIR);
    const hasVerifiedQuestionBank =
      src.hasSource && bookQuestionBankStore.hasValidBank(b.id, src.sourceHash);
    const { sourceContent: _omitRaw, ...rest } = b;
    return {
      ...rest,
      hasSufficientContent: src.hasSource,
      hasVerifiedQuestionBank,
    };
  });
}

function normalizeBookLookupKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SERVER_SHELF_COVERS: Record<string, ServerLibraryBook['cover']> = {
  'bac-ho': {
    gradientFrom: '#991B1B',
    gradientTo: '#5C0F0F',
    spineColor: '#450A0A',
    accentColor: '#FACC15',
    textColor: '#FFFBEB',
    motif: 'lotus',
  },
  'to-quoc': {
    gradientFrom: '#DC2626',
    gradientTo: '#1D4ED8',
    spineColor: '#7F1D1D',
    accentColor: '#FDE047',
    textColor: '#FFFBEB',
    motif: 'star',
  },
  'thieu-nhi': {
    gradientFrom: '#16A34A',
    gradientTo: '#0D9488',
    spineColor: '#14532D',
    accentColor: '#FEF08A',
    textColor: '#F0FDF4',
    motif: 'castle',
  },
  'tuoi-teen': {
    gradientFrom: '#3730A3',
    gradientTo: '#1E1B4B',
    spineColor: '#17153B',
    accentColor: '#5EEAD4',
    textColor: '#EEF2FF',
    motif: 'compass',
  },
  'kinh-dien': {
    gradientFrom: '#78350F',
    gradientTo: '#451A03',
    spineColor: '#290F02',
    accentColor: '#FACC15',
    textColor: '#FEF3C7',
    motif: 'classic',
  },
  'read-share-inspire': {
    gradientFrom: '#0284C7',
    gradientTo: '#0F766E',
    spineColor: '#0C4A6E',
    accentColor: '#FDE047',
    textColor: '#F0F9FF',
    motif: 'spark',
  },
};

const MEDIA_MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

const MEDIA_EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

const SAFE_MEDIA_FILENAME_REGEX = /^[a-zA-Z0-9._-]{4,120}$/;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const MAX_BOOK_FILE_BYTES = 25 * 1024 * 1024;

let libraryBooksStore: ServerLibraryBook[] = [];
let libraryBooksStoreMtimeMs = 0;

function normalizeShelfId(raw: unknown, fallback = 'thieu-nhi'): string {
  const s = String(raw ?? '').trim();
  return VALID_SHELF_IDS.has(s) ? s : fallback;
}

function sanitizePublicCoverUrl(raw: unknown): string | undefined {
  const val = String(raw ?? '').trim();
  if (!val) return undefined;
  if (val.startsWith('/api/library/media/')) {
    const fileId = val.slice('/api/library/media/'.length);
    return SAFE_MEDIA_FILENAME_REGEX.test(fileId) ? val : undefined;
  }
  if (/^https?:\/\//i.test(val) && val.length <= 2048) {
    return val;
  }
  return undefined;
}

function ensureLibraryMediaDir() {
  if (!fs.existsSync(LIBRARY_MEDIA_DIR)) {
    fs.mkdirSync(LIBRARY_MEDIA_DIR, { recursive: true });
  }
}

function saveBase64MediaFile(
  dataUrl: string,
  kind: 'cover' | 'file'
): { url: string; fileId: string; size: number; mime: string } | null {
  const match = /^data:([a-z0-9.+\/-]+);base64,([a-zA-Z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = MEDIA_MIME_TO_EXT[mime];
  if (!ext) return null;
  if (kind === 'cover' && !mime.startsWith('image/')) return null;
  if (kind === 'file' && mime !== 'application/pdf' && mime !== 'text/plain') return null;

  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  const maxBytes = kind === 'cover' ? MAX_COVER_BYTES : MAX_BOOK_FILE_BYTES;
  if (buffer.length === 0 || buffer.length > maxBytes) return null;

  ensureLibraryMediaDir();
  const fileId = `${kind}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const targetPath = path.resolve(LIBRARY_MEDIA_DIR, fileId);
  if (!targetPath.startsWith(LIBRARY_MEDIA_DIR + path.sep)) return null;

  fs.writeFileSync(targetPath, buffer);
  return {
    url: `/api/library/media/${fileId}`,
    fileId,
    size: buffer.length,
    mime,
  };
}

function extractMediaFileIdFromUrl(url?: string): string | null {
  if (!url || !url.startsWith('/api/library/media/')) return null;
  const id = url.slice('/api/library/media/'.length);
  return SAFE_MEDIA_FILENAME_REGEX.test(id) ? id : null;
}

function cleanupUnreferencedMedia(candidateUrls: (string | undefined)[]) {
  const referenced = new Set<string>();
  for (const b of libraryBooksStore) {
    const covId = extractMediaFileIdFromUrl(b.coverImageUrl);
    const fileId = extractMediaFileIdFromUrl(b.fileUrl);
    if (covId) referenced.add(covId);
    if (fileId) referenced.add(fileId);
  }
  for (const url of candidateUrls) {
    const id = extractMediaFileIdFromUrl(url);
    if (!id || referenced.has(id)) continue;
    try {
      const resolved = path.resolve(LIBRARY_MEDIA_DIR, id);
      if (resolved.startsWith(LIBRARY_MEDIA_DIR + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

function loadLibraryBooksStore() {
  try {
    if (!fs.existsSync(LIBRARY_BOOKS_STORE_FILE)) {
      libraryBooksStore = [];
      return;
    }
    const stat = fs.statSync(LIBRARY_BOOKS_STORE_FILE);
    const raw = fs.readFileSync(LIBRARY_BOOKS_STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      libraryBooksStore = [];
      return;
    }
    libraryBooksStore = parsed
      .filter((item): item is ServerLibraryBook => Boolean(item && typeof item === 'object' && item.title))
      .map((item) => {
        const shelfId = normalizeShelfId(
          Array.isArray(item.shelfIds) ? item.shelfIds[0] : undefined
        );
        return {
          ...item,
          isUploaded: true as const,
          shelfIds: [shelfId],
          cover: item.cover && item.cover.gradientFrom ? item.cover : SERVER_SHELF_COVERS[shelfId],
        };
      });
    libraryBooksStoreMtimeMs = stat.mtimeMs;
  } catch {
    libraryBooksStore = [];
  }
}

function ensureFreshLibraryBooksStore() {
  try {
    if (!fs.existsSync(LIBRARY_BOOKS_STORE_FILE)) return;
    const stat = fs.statSync(LIBRARY_BOOKS_STORE_FILE);
    if (stat.mtimeMs !== libraryBooksStoreMtimeMs) {
      loadLibraryBooksStore();
    }
  } catch {
    // ignore transient stat error
  }
}

function saveLibraryBooksStore() {
  try {
    fs.writeFileSync(LIBRARY_BOOKS_STORE_FILE, JSON.stringify(libraryBooksStore, null, 2), 'utf-8');
    const stat = fs.statSync(LIBRARY_BOOKS_STORE_FILE);
    libraryBooksStoreMtimeMs = stat.mtimeMs;
  } catch {
    // non-fatal
  }
}

loadLibraryBooksStore();

// ==================== SERVER-PERSISTED STUDENT ROSTER & FILE BATCHES ====================
const ROSTER_STORE_FILE = path.resolve(__dirname, '.roster-store.json');

interface ServerRosterStudent {
  citizenId: string;
  fullName: string;
  className: string;
  schoolYear: string;
  gender?: 'male' | 'female';
  nickname?: string;
  favoriteGenre?: string;
  sourceBatchId?: string;
  sourceFileName?: string;
}

interface ServerRosterBatch {
  id: string;
  fileName: string;
  uploadedAt: string;
  uploadedBy: string;
  studentCount: number;
  studentIds: string[];
}

interface ServerRosterStore {
  hasUploadedRoster: boolean;
  roster: ServerRosterStudent[];
  batches: ServerRosterBatch[];
}

let rosterStore: ServerRosterStore = {
  hasUploadedRoster: false,
  roster: [],
  batches: [],
};
let rosterStoreMtimeMs = 0;

function normalizeStudentCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 64);
}

function loadRosterStore() {
  try {
    if (!fs.existsSync(ROSTER_STORE_FILE)) {
      rosterStore = { hasUploadedRoster: false, roster: [], batches: [] };
      return;
    }
    const stat = fs.statSync(ROSTER_STORE_FILE);
    const parsed = JSON.parse(fs.readFileSync(ROSTER_STORE_FILE, 'utf-8')) as Partial<ServerRosterStore>;
    rosterStore = {
      hasUploadedRoster: Boolean(parsed.hasUploadedRoster),
      roster: Array.isArray(parsed.roster) ? parsed.roster : [],
      batches: Array.isArray(parsed.batches) ? parsed.batches : [],
    };
    rosterStoreMtimeMs = stat.mtimeMs;
  } catch {
    rosterStore = { hasUploadedRoster: false, roster: [], batches: [] };
  }
}

function ensureFreshRosterStore() {
  try {
    if (!fs.existsSync(ROSTER_STORE_FILE)) return;
    const stat = fs.statSync(ROSTER_STORE_FILE);
    if (stat.mtimeMs !== rosterStoreMtimeMs) {
      loadRosterStore();
    }
  } catch {
    // ignore
  }
}

function saveRosterStore() {
  try {
    fs.writeFileSync(ROSTER_STORE_FILE, JSON.stringify(rosterStore, null, 2), 'utf-8');
    rosterStoreMtimeMs = fs.statSync(ROSTER_STORE_FILE).mtimeMs;
  } catch {
    // non-fatal
  }
}

loadRosterStore();

// ==================== SERVER-PERSISTED BOOK SUBMISSIONS & ADMIN APPROVAL ====================
const BOOKS_STORE_FILE = path.resolve(__dirname, '.books-store.json');

type ServerBookApprovalStatus = 'approved' | 'pending' | 'rejected';

interface ServerBookRecord {
  id: string;
  citizenId: string;
  citizenName?: string;
  citizenClass?: string;
  title: string;
  author: string;
  moodId: 'gentle' | 'interesting' | 'loved' | 'amazing' | 'reflective';
  moodScore: number;
  contentRating: number;
  engagingRating: number;
  valueRating: number;
  favoriteQuote: string;
  reflection: string;
  quizScorePercent: number;
  keywordSolved: boolean;
  aiFeedbackTitle: string;
  aiEncouragement: string;
  aiStampTitle: string;
  completedAt: string;
  approvalStatus: ServerBookApprovalStatus;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

const VALID_MOOD_IDS = new Set(['gentle', 'interesting', 'loved', 'amazing', 'reflective']);
let booksStore: ServerBookRecord[] = [];
let booksStoreMtimeMs = 0;

function loadBooksStore() {
  try {
    if (!fs.existsSync(BOOKS_STORE_FILE)) {
      booksStore = [];
      return;
    }
    const stat = fs.statSync(BOOKS_STORE_FILE);
    const parsed = JSON.parse(fs.readFileSync(BOOKS_STORE_FILE, 'utf-8'));
    booksStore = Array.isArray(parsed)
      ? parsed.filter((b): b is ServerBookRecord => Boolean(b && typeof b === 'object' && b.id && b.citizenId && b.title))
      : [];
    booksStoreMtimeMs = stat.mtimeMs;
  } catch {
    booksStore = [];
  }
}

function ensureFreshBooksStore() {
  try {
    if (!fs.existsSync(BOOKS_STORE_FILE)) return;
    const stat = fs.statSync(BOOKS_STORE_FILE);
    if (stat.mtimeMs !== booksStoreMtimeMs) {
      loadBooksStore();
    }
  } catch {
    // ignore
  }
}

function saveBooksStore() {
  try {
    fs.writeFileSync(BOOKS_STORE_FILE, JSON.stringify(booksStore, null, 2), 'utf-8');
    booksStoreMtimeMs = fs.statSync(BOOKS_STORE_FILE).mtimeMs;
  } catch {
    // non-fatal
  }
}

loadBooksStore();

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Chưa cấu hình khóa GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets trong AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRetryableOverloadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('500') ||
    msg.includes('DEADLINE_EXCEEDED')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`TIMEOUT:${label}`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function generateContentFastWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: unknown;
    deadlineMs?: number;
  }
) {
  const startedAt = Date.now();
  const totalDeadline = params.deadlineMs ?? 0;

  // Attempt sequence: primary model first, fallback to flash-lite if overloaded or failing
  const modelSequence = [PRIMARY_MODEL, FALLBACK_MODEL, FALLBACK_MODEL];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const model = modelSequence[Math.min(attempt, modelSequence.length - 1)];
    const remainingMs = totalDeadline > 0 ? totalDeadline - (Date.now() - startedAt) : 0;
    if (totalDeadline > 0 && remainingMs < 600) {
      throw new Error('TIMEOUT:DEADLINE_EXCEEDED');
    }

    const config: Record<string, unknown> = {};
    if (params.systemInstruction) config.systemInstruction = params.systemInstruction;
    if (params.responseMimeType) config.responseMimeType = params.responseMimeType;
    if (params.responseSchema) config.responseSchema = params.responseSchema;

    // Lowest-latency thinking config supported by each model
    if (model === PRIMARY_MODEL) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (model === FALLBACK_MODEL) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
    }

    try {
      const callPromise = ai.models.generateContent({
        model,
        contents: params.contents as never,
        config: config as never,
      });

      const response =
        totalDeadline > 0
          ? await withTimeout(callPromise, Math.max(800, remainingMs), 'AI_CALL')
          : await callPromise;
      return response;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err ?? '');
      if (errMsg.startsWith('TIMEOUT:')) {
        throw err;
      }
      const canRetry = attempt < MAX_RETRIES - 1 && isRetryableOverloadError(err);
      if (!canRetry && model === PRIMARY_MODEL && attempt === 0) {
        // Immediately try fallback model once if primary failed for another transient reason
        continue;
      }
      if (canRetry) {
        const waitMs =
          totalDeadline > 0
            ? Math.min(RETRY_DELAY_MS, Math.max(0, totalDeadline - (Date.now() - startedAt) - 1200))
            : RETRY_DELAY_MS;
        if (waitMs > 0) {
          await delay(waitMs);
        } else if (totalDeadline > 0) {
          throw new Error('TIMEOUT:RETRY_BUDGET_EXCEEDED');
        }
      } else {
        break;
      }
    }
  }

  throw lastError ?? new Error('Không thể nhận phản hồi từ mô hình AI.');
}

function getFriendlyError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Hệ thống AI đang quá tải tạm thời. Em vui lòng thử lại sau ít phút nhé!',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Khóa Gemini API chưa hợp lệ. Vui lòng kiểm tra lại tại mục Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'Hệ thống AI đang bận một chút, chưa thể xử lý yêu cầu ngay. Em vui lòng thử lại sau vài giây nhé!',
  };
}

// Instant high-quality backup puzzle library (used ONLY when AI exceeds timeout or suffers transient 503 overload)
const CURATED_BACKUP_PUZZLES: Record<string, Omit<CachedQuizPayload, 'cachedAt'>> = {
  'tấm cám': {
    bookThemeTag: 'Cổ tích Việt Nam · Tấm Cám',
    gameThemeTitle: 'GIẢI MÃ THẾ GIỚI TẤM CÁM',
    secretKeyword: 'CÁ BỐNG',
    keywordHint: 'Người bạn nhỏ dưới giếng nước được cô Tấm giữ lại nuôi và gọi lên cho ăn mỗi ngày.',
    keywordExplanation:
      'Chi tiết cá bống dưới giếng cùng quả thị vàng thơm và chiếc hài thêu gắn liền với tấm lòng hiền lành, chịu khó của cô Tấm trong truyện Tấm Cám.',
    illustrationEmoji: '🐟🍊👡',
    illustrationCaption: 'Cô Tấm bên giếng cá bống vàng, quả thị thơm dịu và chiếc hài thêu ngày hội.',
    sceneTheme: 'folktale_tamcam',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Truyện cổ tích Tấm Cám',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Cá bống & Giếng nước',
        focusKeyword: 'Cá bống',
        visualMotif: 'tam_ca_bong',
        question: 'Sau khi bị Cám lừa bắt hết giỏ tép, cô Tấm đã được Bụt dặn giữ lại và nuôi con gì ở giếng nước?',
        options: ['Một chú chim sẻ non', 'Một con cá bống nhỏ', 'Một chú rùa vàng nhỏ', 'Một con ốc nhồi biết nói'],
        correctIndex: 1,
        explanation: 'Bụt bảo Tấm giữ lại con cá bống duy nhất còn trong giỏ, thả xuống giếng và gọi lên cho ăn mỗi ngày.',
      },
      {
        id: 2,
        pieceTitle: 'Hài thêu ngày hội',
        focusKeyword: 'Hài thêu',
        visualMotif: 'tam_hai_theu',
        question: 'Trên đường vội vã dự lễ hội, cô Tấm đã đánh rơi vật gì khiến nhà vua mở hội tìm người vừa chân?',
        options: ['Chiếc trâm cài tóc bằng ngọc', 'Chiếc khăn lụa màu hoa đào', 'Một chiếc hài thêu xinh đẹp', 'Chiếc vòng tay bằng bạc trắng'],
        correctIndex: 2,
        explanation: 'Chiếc hài thêu của Tấm rơi bên cầu và chỉ vừa khít đôi chân của nàng, giúp nhà vua tìm ra hoàng hậu.',
      },
      {
        id: 3,
        pieceTitle: 'Quả thị hóa thân',
        focusKeyword: 'Quả thị',
        visualMotif: 'tam_qua_thi',
        question: 'Trong lần hóa thân trở về bên bà lão bán nước, cô Tấm đã ẩn mình trong trái gì?',
        options: ['Một quả thị vàng thơm nức', 'Một quả khế chín mọng', 'Một quả bưởi tròn xanh mát', 'Một quả na mở mắt bên thềm'],
        correctIndex: 0,
        explanation: 'Chỉ còn một quả thị vàng trên cây rơi đúng bị bà lão hàng nước khi bà khấn xin.',
      },
      {
        id: 4,
        pieceTitle: 'Cô Tấm & Miếng trầu',
        focusKeyword: 'Cô Tấm',
        visualMotif: 'tam_co_tam',
        question: 'Chi tiết nào trong nhà bà lão bán nước giúp nhà vua nhận ra người vợ hiền của mình chính là cô Tấm?',
        options: [
          'Bình hoa cúc vàng đặt ngoài hiên',
          'Tiếng sáo trúc vang lên ban chiều',
          'Chiếc nón quai thao treo đầu giường',
          'Miếng trầu têm cánh phượng khéo léo',
        ],
        correctIndex: 3,
        explanation: 'Miếng trầu têm cánh phượng quen thuộc giúp nhà vua nhận ra Tấm và đón nàng về cung.',
      },
    ],
  },
  'thạch sanh': {
    bookThemeTag: 'Cổ tích · Thạch Sanh',
    secretKeyword: 'ĐÀN THẦN',
    keywordHint: 'Báu vật do con trai vua Thủy Tề tặng giúp Thạch Sanh đẩy lùi quân mười tám nước không cần đổ máu.',
    keywordExplanation:
      'Cây đàn thần cùng niêu cơm ăn mãi không hết khắc họa vẻ đẹp dũng cảm, nhân hậu và yêu chuộng hòa bình của chàng Thạch Sanh.',
    illustrationEmoji: '🎸🍲🏹',
    illustrationCaption: 'Cây đàn thần ngân vang khúc hòa bình và niêu cơm kỳ diệu dưới gốc đa của Thạch Sanh.',
    sceneTheme: 'folktale_thachsanh',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Truyện cổ tích Thạch Sanh',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Báu vật kỳ diệu',
        question: 'Sau khi cứu con trai vua Thủy Tề, Thạch Sanh được tặng báu vật nào giúp đẩy lùi quân 18 nước chư hầu?',
        options: ['Cây gậy như ý', 'Cây đàn thần', 'Chiếc áo tàng hình', 'Đôi hài vạn dặm'],
        correctIndex: 1,
        explanation: 'Tiếng đàn thần khiến quân giặc nhớ nhà, giải giáp quy hàng không cần đổ máu.',
      },
      {
        id: 2,
        pieceTitle: 'Âm mưu của Lý Thông',
        question: 'Lý Thông đã làm gì để cướp công cứu công chúa của Thạch Sanh?',
        options: [
          'Mời Thạch Sanh đi dự tiệc ở nước láng giềng',
          'Tặng Thạch Sanh một mảnh đất ở xa kinh thành',
          'Lừa Thạch Sanh xuống hang rồi lấp cửa hang nhốt chàng dưới đất',
          'Nhờ bà lão giữ Thạch Sanh ở lại gốc đa',
        ],
        correctIndex: 2,
        explanation: 'Lý Thông ích kỷ lừa Thạch Sanh xuống hang cứu công chúa rồi lấp cửa hang để nhận công một mình.',
      },
      {
        id: 3,
        pieceTitle: 'Niêu cơm nghĩa tình',
        question: 'Vì sao niêu cơm nhỏ xíu của Thạch Sanh lại khiến quân lính 18 nước phải khâm phục?',
        options: [
          'Cơm ăn mãi không hết dù hàng vạn người cùng ăn',
          'Niêu cơm tự nấu ra vàng bạc châu báu',
          'Hạt cơm phát sáng như ngọc vào ban đêm',
          'Niêu cơm tự biết bay theo người đi đường',
        ],
        correctIndex: 0,
        explanation: 'Niêu cơm thần ăn hết lại đầy thể hiện tấm lòng nhân đạo, yêu chuộng hòa bình của Thạch Sanh.',
      },
      {
        id: 4,
        pieceTitle: 'Bài học công lý',
        question: 'Kết cục khác biệt giữa Thạch Sanh và mẹ con Lý Thông khẳng định chân lý dân gian nào?',
        options: [
          'Chỉ người có thế lực mới trở thành anh hùng',
          'Cần giấu kín tài năng để tránh gặp rắc rối',
          'Chiến thắng luôn thuộc về người nhiều mưu mẹo',
          'Ở hiền gặp lành, kẻ gian ác sẽ bị trừng trị thích đáng',
        ],
        correctIndex: 3,
        explanation: 'Người lương thiện được đền đáp xứng đáng, kẻ bất nhân gặp quả báo.',
      },
    ],
  },
  'dế mèn phiêu lưu ký': {
    bookThemeTag: 'Phiêu lưu · Dế Mèn',
    secretKeyword: 'DẾ TRŨI',
    keywordHint: 'Người anh em kết nghĩa hiền lành, gan dạ đồng hành cùng Dế Mèn trên những chặng đường phiêu lưu.',
    keywordExplanation:
      'Tình bạn gắn bó với Dế Trũi cùng bài học từ Dế Choắt đã giúp Dế Mèn trưởng thành, biết sẻ chia và sống có trách nhiệm.',
    illustrationEmoji: '🦗🌿💧',
    illustrationCaption: 'Chú Dế Mèn cùng bạn đồng hành trên đồng cỏ xanh mướt đọng sương mai.',
    sceneTheme: 'nature_insect',
    sourceOrigin: 'curated',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Người bạn hàng xóm',
        question: 'Vì trò đùa dại dột nào của Dế Mèn mà Dế Choắt phải chịu kết cục đáng thương?',
        options: [
          'Đẩy Dế Choắt xuống dòng suối chảy xiết',
          'Trêu chọc chị Cốc rồi chui tọt vào hang sâu',
          'Tranh giành cỏ non với họ hàng nhà Kiến',
          'Bỏ mặc Dế Choắt giữa cơn bão lớn',
        ],
        correctIndex: 1,
        explanation: 'Dế Mèn hát trêu chị Cốc rồi trốn vào hang, khiến chị Cốc tưởng nhầm Dế Choắt và mổ chết bạn.',
      },
      {
        id: 2,
        pieceTitle: 'Bài học đường đời',
        question: 'Trước khi qua đời, Dế Choắt đã khuyên Dế Mèn điều gì thấm thía nhất?',
        options: [
          'Hãy luôn đào hang thật sâu để tránh kẻ thù mạnh hơn',
          'Chỉ nên kết bạn với những loài khỏe mạnh nhất đồng cỏ',
          'Ở đời mà có thói hung hăng bậy bạ, có óc mà không biết nghĩ thì sớm muộn cũng mang vạ',
          'Không bao giờ nên rời khỏi quê nhà đi phiêu lưu',
        ],
        correctIndex: 2,
        explanation: 'Lời trăn trối của Dế Choắt là bài học đường đời đầu tiên khiến Dế Mèn day dứt và thay đổi.',
      },
      {
        id: 3,
        pieceTitle: 'Bạn đồng hành',
        question: 'Ai là người bạn kết nghĩa đồng hành cùng Dế Mèn trên nhiều chặng đường phiêu lưu?',
        options: ['Dế Trũi', 'Bác Xiến Tóc', 'Anh Bọ Ngựa', 'Chị Nhà Trò'],
        correctIndex: 0,
        explanation: 'Dế Trũi hiền lành, gan dạ đã trở thành người anh em kết nghĩa gắn bó với Dế Mèn.',
      },
      {
        id: 4,
        pieceTitle: 'Lý tưởng cao đẹp',
        question: 'Cuối tác phẩm, Dế Mèn và bạn bè muôn loài hướng tới khát vọng lớn nào?',
        options: [
          'Tìm ra kho báu vàng bạc dưới lòng đất',
          'Xây dựng vương quốc riêng cho họ nhà Dế',
          'Chinh phục mọi loài chim trên bầu trời',
          'Muôn loài đoàn kết, hòa bình và làm anh em một nhà',
        ],
        correctIndex: 3,
        explanation: 'Tác phẩm khép lại với ước mơ muôn loài hòa bình, đoàn kết và yêu thương lẫn nhau.',
      },
    ],
  },
  'hoàng tử bé': {
    bookThemeTag: 'Triết lý · Tiểu hành tinh B612',
    secretKeyword: 'HOA HỒNG',
    keywordHint: 'Bông hoa kiêu kỳ dưới lồng kính trên tiểu hành tinh B612 mà Hoàng tử bé hết lòng chăm sóc.',
    keywordExplanation:
      'Đóa hoa hồng duy nhất trên B612 giúp Hoàng tử bé nhận ra rằng chính thời gian và tình yêu thương ta dành cho ai đó khiến họ trở nên đặc biệt.',
    illustrationEmoji: '🤴🌹🦊',
    illustrationCaption: 'Hoàng tử bé bên đóa hoa hồng trong lồng kính và chú cáo nhỏ trên tiểu hành tinh B612.',
    sceneTheme: 'space_prince',
    sourceOrigin: 'curated',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Hành tinh quê hương',
        question: 'Hoàng tử bé đến từ tiểu hành tinh nào?',
        options: ['Tiểu hành tinh C305', 'Tiểu hành tinh B612', 'Hành tinh Sao Hỏa', 'Tiểu hành tinh A101'],
        correctIndex: 1,
        explanation: 'Tiểu hành tinh B612 rất nhỏ bé với ba ngọn núi lửa và một đóa hoa hồng duy nhất.',
      },
      {
        id: 2,
        pieceTitle: 'Bông hoa duy nhất',
        question: 'Điều gì khiến bông hoa hồng của Hoàng tử bé trở nên đặc biệt hơn hàng ngàn bông hồng khác?',
        options: [
          'Vì bông hoa ấy có cánh màu vàng rực rỡ duy nhất trên đời',
          'Vì bông hoa ấy biết hát vào mỗi buổi bình minh',
          'Vì cậu đã dành thời gian tưới nước, che chắn và yêu thương bông hoa ấy',
          'Vì bông hoa ấy mọc trên đỉnh núi lửa cao nhất',
        ],
        correctIndex: 2,
        explanation: 'Chính thời gian và tình yêu thương ta dành cho một điều gì đó làm nó trở nên duy nhất.',
      },
      {
        id: 3,
        pieceTitle: 'Người bạn trên Trái Đất',
        question: 'Nhân vật nào đã dạy Hoàng tử bé ý nghĩa của việc "cảm hóa" và trách nhiệm?',
        options: ['Chú Cáo', 'Ông Vua', 'Người Thắp Đèn', 'Nhà Địa Lý'],
        correctIndex: 0,
        explanation: 'Chú Cáo dạy rằng bạn sẽ mãi có trách nhiệm với điều mà bạn đã cảm hóa.',
      },
      {
        id: 4,
        pieceTitle: 'Bức vẽ đầu tiên',
        question: 'Người phi công kể chuyện từng vẽ hình gì mà người lớn lại nhìn nhầm thành chiếc mũ?',
        options: [
          'Ngọn núi lửa đang ngủ yên',
          'Con cừu nằm trong chiếc hộp gỗ',
          'Đám mây bay ngang sa mạc Sahara',
          'Con trăn nuốt chửng một con voi',
        ],
        correctIndex: 3,
        explanation: 'Người lớn chỉ nhìn bên ngoài nên thấy chiếc mũ, còn trẻ thơ nhìn thấy con trăn nuốt con voi.',
      },
    ],
  },
  'totto-chan bên cửa sổ': {
    bookThemeTag: 'Tuổi thơ · Trường Tomoe',
    secretKeyword: 'TOA TÀU',
    keywordHint: 'Phương tiện cũ được thầy Kobayashi biến thành những lớp học đặc biệt tại ngôi trường Tomoe.',
    keywordExplanation:
      'Những toa tàu điện cũ làm lớp học ở trường Tomoe là biểu tượng tuổi thơ hạnh phúc, nơi mỗi bạn nhỏ được lắng nghe và tôn trọng.',
    illustrationEmoji: '🚃🌸👧',
    illustrationCaption: 'Lớp học trong toa tàu điện cũ rợp bóng hoa anh đào và nắng sớm ở trường Tomoe.',
    sceneTheme: 'school_childhood',
    sourceOrigin: 'curated',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Ngôi trường kỳ diệu',
        question: 'Lớp học ở trường tiểu học Tomoe có điểm gì độc đáo nhất?',
        options: [
          'Nằm trên một con thuyền gỗ giữa hồ',
          'Được làm từ những toa tàu điện cũ',
          'Được xây hoàn toàn bằng tre và lá cọ',
          'Nằm trên đỉnh một tòa tháp đồng hồ',
        ],
        correctIndex: 1,
        explanation: 'Trường Tomoe sử dụng những toa tàu điện cũ làm lớp học đầy sáng tạo và ấm áp.',
      },
      {
        id: 2,
        pieceTitle: 'Cuộc trò chuyện 4 tiếng',
        question: 'Trong ngày đầu tiên gặp mặt, thầy hiệu trưởng Kobayashi đã làm gì khiến Totto-chan cảm động?',
        options: [
          'Tặng cô bé một chiếc cặp sách mới tinh',
          'Cho cô bé nghỉ học cả tuần để đi chơi',
          'Kiên nhẫn lắng nghe cô bé kể chuyện suốt 4 tiếng đồng hồ',
          'Đọc cho cô bé nghe hết một cuốn truyện tranh',
        ],
        correctIndex: 2,
        explanation: 'Thầy Kobayashi chăm chú lắng nghe Totto-chan suốt 4 giờ không ngắt lời, giúp em cảm thấy được yêu thương.',
      },
      {
        id: 3,
        pieceTitle: 'Bữa trưa đặc biệt',
        question: 'Thầy hiệu trưởng quy định hộp cơm trưa của học sinh trường Tomoe cần có đủ những gì?',
        options: [
          'Thức ăn của biển và thức ăn của núi',
          'Bánh ngọt và sữa tươi mỗi ngày',
          'Ba loại trái cây theo mùa',
          'Cơm nắm và trà xanh nóng',
        ],
        correctIndex: 0,
        explanation: 'Quy định "của biển và của núi" vừa giúp bữa ăn đủ chất vừa nhẹ nhàng, công bằng với mọi gia đình.',
      },
      {
        id: 4,
        pieceTitle: 'Tình bạn đẹp',
        question: 'Totto-chan đã làm điều gì đầy nỗ lực để giúp người bạn Yasuaki-chan bị bại liệt?',
        options: [
          'Tự tay đóng một chiếc xe đạp hai bánh tặng bạn',
          'Viết một bức thư dài gửi cho thị trưởng thành phố',
          'Vẽ tặng bạn một bức tranh khổng lồ trên sân trường',
          'Mời và kiên trì giúp bạn trèo lên cây của riêng mình',
        ],
        correctIndex: 3,
        explanation: 'Totto-chan đã cố gắng hết sức để đưa Yasuaki-chan lên cây, mang lại cho bạn niềm vui chưa từng có.',
      },
    ],
  },
  'sự tích quả dưa hấu': {
    bookThemeTag: 'Cổ tích · Mai An Tiêm',
    secretKeyword: 'MAI AN TIÊM',
    keywordHint: 'Chàng trai tự lập gieo trồng giống dưa quý ngoài đảo hoang rồi khắc tên lên quả thả trôi về đất liền.',
    keywordExplanation:
      'Mai An Tiêm cùng những quả dưa hấu vỏ xanh ruột đỏ trên đảo hoang là biểu tượng cho sức lao động bền bỉ và ý chí tự lập.',
    illustrationEmoji: '🍉🏝️🌊',
    illustrationCaption: 'Hòn đảo nắng gió và những quả dưa hấu khắc tên Mai An Tiêm trôi theo sóng biển.',
    sceneTheme: 'adventure_sea',
    sourceOrigin: 'curated',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Nhân vật chính',
        question: 'Ai là nhân vật chính bị đày ra đảo hoang trong câu chuyện Sự tích quả dưa hấu?',
        options: ['Sơn Tinh', 'Mai An Tiêm', 'Thạch Sanh', 'Chử Đồng Tử'],
        correctIndex: 1,
        explanation: 'Mai An Tiêm là con nuôi của Vua Hùng, nổi tiếng thông minh, khéo léo và giàu nghị lực.',
      },
      {
        id: 2,
        pieceTitle: 'Thử thách ngoài đảo',
        question: 'Nhờ đâu gia đình Mai An Tiêm phát hiện ra hạt giống quả dưa hấu trên đảo hoang?',
        options: [
          'Một chiếc thuyền buôn đánh rơi bao hạt giống',
          'Vua Hùng bí mật gửi người mang hạt ra đảo',
          'Đàn chim lạ từ phương Tây bay tới nhả hạt xuống bãi cát',
          'Gia đình đào được hũ hạt giống cổ dưới hang đá',
        ],
        correctIndex: 2,
        explanation: 'Mai An Tiêm thấy chim ăn được nên tin quả ấy ăn được, liền nhặt hạt gieo trồng cẩn thận.',
      },
      {
        id: 3,
        pieceTitle: 'Cách gửi tin về đất liền',
        question: 'Mai An Tiêm đã làm gì để đưa giống dưa quý về đất liền?',
        options: [
          'Khắc tên mình lên vỏ dưa rồi thả trôi theo dòng nước biển',
          'Đóng bè lớn chở dưa vượt bão về kinh đô',
          'Nhờ đàn chim biển gắp hạt bay về đất liền',
          'Đốt lửa khói trên đỉnh núi để gọi thuyền qua lại',
        ],
        correctIndex: 0,
        explanation: 'Những quả dưa khắc tên Mai An Tiêm trôi vào bờ khiến dân chúng và nhà vua biết đến giống quả quý.',
      },
      {
        id: 4,
        pieceTitle: 'Thông điệp dân gian',
        question: 'Bài học sâu sắc nhất mà truyện Sự tích quả dưa hấu gửi gắm là gì?',
        options: [
          'Chỉ có của cải ban tặng mới mang lại hạnh phúc lâu dài',
          'Nên tránh xa những vùng đất mới lạ đầy nguy hiểm',
          'May mắn quan trọng hơn sự chăm chỉ và sáng tạo',
          'Trân trọng sức lao động, sống tự lập và không khuất phục trước khó khăn',
        ],
        correctIndex: 3,
        explanation: 'Thành quả bền vững nhất luôn đến từ đôi tay cần cù, trí tuệ và lòng kiên trì của chính mình.',
      },
    ],
  },
  'đất nước': {
    bookThemeTag: 'Thơ ca · Đất Nước – Nguyễn Đình Thi',
    secretKeyword: 'HƯƠNG CỐM',
    keywordHint: 'Hương vị đặc trưng của mùa thu Hà Nội được nhắc đến ngay trong những câu thơ mở đầu tác phẩm Đất nước.',
    keywordExplanation:
      'Gió thổi mùa thu hương cốm mới gợi nhớ những ngày thu Hà Nội thanh bình và khắc họa tình yêu quê hương tha thiết, niềm tin chiến thắng trong bài thơ Đất nước của Nguyễn Đình Thi.',
    illustrationEmoji: '🍂🌾🇻🇳',
    illustrationCaption: 'Mùa thu Hà Nội dịu mát hương cốm mới hòa cùng khát vọng độc lập của non sông Việt Nam.',
    sceneTheme: 'vietnam_homeland',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Bài thơ Đất nước – Nguyễn Đình Thi',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Mùa thu Hà Nội',
        question: 'Trong đoạn mở đầu bài thơ "Đất nước" (Nguyễn Đình Thi), mùa thu Hà Nội hiện lên với hương vị đặc trưng nào?',
        options: [
          'Hương hoa sen nồng nàn ven hồ Tây',
          'Gió thổi mùa thu mang theo hương cốm mới',
          'Hương hoa phượng đỏ rực sân trường',
          'Hương trầm ấm áp ngày Tết cổ truyền',
        ],
        correctIndex: 1,
        explanation: 'Câu thơ mở đầu quen thuộc viết: "Sáng mát trong như sáng năm xưa / Gió thổi mùa thu hương cốm mới".',
      },
      {
        id: 2,
        pieceTitle: 'Khẳng định chủ quyền',
        question: 'Khổ thơ nổi tiếng khẳng định chủ quyền thiêng liêng của dân tộc trong bài "Đất nước" bắt đầu bằng hình ảnh nào?',
        options: [
          'Dòng sông Hồng đỏ nặng phù sa',
          'Đỉnh núi cao mờ sương mù trắng',
          'Trời xanh đây là của chúng ta, núi rừng đây là của chúng ta',
          'Cánh đồng lúa chín vàng trải dài tít tắp',
        ],
        correctIndex: 2,
        explanation: 'Tác giả cất lên niềm tự hào sâu sắc: "Trời xanh đây là của chúng ta / Núi rừng đây là của chúng ta".',
      },
      {
        id: 3,
        pieceTitle: 'Sức sống bất khuất',
        question: 'Hình ảnh kết bài thơ "Đất nước" thể hiện sự hồi sinh mạnh mẽ của Việt Nam sau đau thương chiến tranh là gì?',
        options: [
          'Nước Việt Nam từ máu lửa / Rũ bùn đứng dậy sáng lòa',
          'Đoàn thuyền đánh cá giương buồm ra khơi xa',
          'Cánh chim bồ câu bay qua những dãy phố mới',
          'Những hàng tre xanh rì rào trong gió chiều',
        ],
        correctIndex: 0,
        explanation: 'Hình ảnh "Rũ bùn đứng dậy sáng lòa" kết tinh sức mạnh quật khởi và niềm tự hào dân tộc.',
      },
      {
        id: 4,
        pieceTitle: 'Mạch cảm xúc xuyên suốt',
        question: 'Cảm hứng chủ đạo xuyên suốt tác phẩm "Đất nước" của Nguyễn Đình Thi là gì?',
        options: [
          'Nỗi buồn chia ly ở một vùng biển xa xôi',
          'Cuộc phiêu lưu khám phá thế giới động vật hoang dã',
          'Kỷ niệm vui nhộn trong một buổi cắm trại hè',
          'Tình yêu quê hương sâu nặng gắn liền với niềm tự hào dân tộc và khát vọng độc lập',
        ],
        correctIndex: 3,
        explanation: 'Từ nỗi nhớ mùa thu Hà Nội đến hình ảnh non sông đứng dậy, bài thơ ca ngợi vẻ đẹp và ý chí quật cường của Đất nước.',
      },
    ],
  },
  'búp sen xanh': {
    bookThemeTag: 'Lịch sử · Tuổi thơ Bác Hồ ở Làng Sen',
    secretKeyword: 'BẾN NHÀ RỒNG',
    keywordHint: 'Nơi người thanh niên Nguyễn Tất Thành bước lên tàu ra đi tìm đường cứu nước năm 1911 ở cuối tiểu thuyết.',
    keywordExplanation:
      'Từ tuổi thơ ở Làng Sen – Hoàng Trù, thời niên thiếu ở Huế cho tới bước chân rời Bến Nhà Rồng, Búp sen xanh khắc họa sâu sắc hành trình hun đúc lòng yêu nước của Bác Hồ.',
    illustrationEmoji: '🪷🇻🇳🚢',
    illustrationCaption: 'Làng Sen quê nội rực hương sen và khát vọng ra đi tìm đường cứu nước từ Bến Nhà Rồng.',
    sceneTheme: 'history_hero',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Tiểu thuyết Búp sen xanh – Sơn Tùng',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Quê hương tuổi thơ',
        question: 'Trong "Búp sen xanh", cậu bé Nguyễn Sinh Cung (Bác Hồ thuở nhỏ) chào đời tại quê ngoại nào ở xứ Nghệ?',
        options: ['Làng Sen', 'Làng Hoàng Trù (chùa)', 'Kinh thành Huế', 'Làng Kim Liên cổ'],
        correctIndex: 1,
        explanation: 'Cậu bé Nguyễn Sinh Cung cất tiếng khóc chào đời tại làng Hoàng Trù (quê ngoại) trước khi gắn bó với Làng Sen.',
      },
      {
        id: 2,
        pieceTitle: 'Đất cố đô',
        question: 'Theo mạch truyện "Búp sen xanh", sau tuổi thơ ở Nghệ An, Nguyễn Sinh Cung theo cha vào sinh sống và học tập tại đâu?',
        options: ['Kinh thành Huế', 'Thủ đô Hà Nội', 'Cảng Hải Phòng', 'Thành phố Đà Nẵng'],
        correctIndex: 0,
        explanation: 'Quãng đời niên thiếu ở Huế bên dòng sông Hương và Trường Quốc Học đã giúp cậu sớm thấu hiểu nỗi đau mất nước.',
      },
      {
        id: 3,
        pieceTitle: 'Cội nguồn nhân cách',
        question: 'Lời đề từ nổi tiếng của tác phẩm "Búp sen xanh" khẳng định điều gì hun đúc nên nhân cách con người?',
        options: [
          'Sự giàu sang và quyền lực sẵn có',
          'Những chuyến du ngoạn nước ngoài từ nhỏ',
          'Truyền thống gia đình và quê hương đất nước',
          'May mắn ngẫu nhiên trong cuộc sống',
        ],
        correctIndex: 2,
        explanation: 'Nhà văn Sơn Tùng nhấn mạnh truyền thống gia đình và quê hương chính là cội nguồn nuôi dưỡng nhân cách lớn.',
      },
      {
        id: 4,
        pieceTitle: 'Bước ngoặt lịch sử',
        question: 'Tác phẩm khép lại với sự kiện trọng đại nào của người thanh niên Nguyễn Tất Thành năm 1911?',
        options: [
          'Mở lớp dạy học ở quê nhà Nghệ An',
          'Đọc bản Tuyên ngôn Độc lập tại Ba Đình',
          'Viết tập Nhật ký trong tù ở nước ngoài',
          'Rời Bến Nhà Rồng trên con tàu ra đi tìm đường cứu nước',
        ],
        correctIndex: 3,
        explanation: 'Cuộc chia tay tại Bến Nhà Rồng khép lại quãng đời tuổi trẻ để mở ra hành trình vạn dặm tìm đường cứu dân tộc.',
      },
    ],
  },
  'cây tre trăm đốt': {
    bookThemeTag: 'Cổ tích · Cây tre trăm đốt',
    secretKeyword: 'KHẮC NHẬP',
    keywordHint: 'Câu thần chú Bụt dạy anh Khoai để ghép trăm đốt tre rời thành cây tre liền một thân.',
    keywordExplanation:
      'Câu thần chú "Khắc nhập! Khắc xuất!" gắn với cây tre trăm đốt đã giúp chàng trai hiền lành chịu khó chiến thắng sự tham lam, bội ước của phú ông.',
    illustrationEmoji: '🎋✨🧙',
    illustrationCaption: 'Cây tre trăm đốt vươn cao óng ả giữa rừng xanh cùng phép màu "Khắc nhập! Khắc xuất!" của Bụt.',
    sceneTheme: 'folktale_caytre',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Truyện cổ tích Cây tre trăm đốt',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Lời hứa dối trá',
        question: 'Phú ông đã hứa gả con gái cho anh Khoai với điều kiện khó khăn nào để bắt anh làm việc không công suốt 3 năm?',
        options: [
          'Đào được kho báu dưới đáy sông',
          'Tìm được cây tre có đúng một trăm đốt',
          'Dệt được tấm áo lụa dài trăm thước',
          'Xây xong ngôi nhà gỗ trên đỉnh núi',
        ],
        correctIndex: 1,
        explanation: 'Phú ông tưởng không bao giờ có cây tre trăm đốt nên đặt ra thử thách ấy để lừa anh Khoai ở đợ.',
      },
      {
        id: 2,
        pieceTitle: 'Phép màu của Bụt',
        question: 'Khi anh Khoai chặt đủ trăm đốt tre rời mà không gắn lại được, Bụt đã dạy anh câu thần chú nào?',
        options: [
          'Vừng ơi mở ra',
          'Hô biến thành vàng',
          'Khắc nhập! Khắc xuất!',
          'Tre ơi đứng dậy',
        ],
        correctIndex: 2,
        explanation: 'Hễ hô "Khắc nhập" thì trăm đốt tre liền thành một cây, hô "Khắc xuất" thì cây lại rời ra từng đốt.',
      },
      {
        id: 3,
        pieceTitle: 'Bài học cho kẻ tham',
        question: 'Anh Khoai đã dùng phép màu cây tre như thế nào khi phú ông nuốt lời gả con gái cho nhà giàu?',
        options: [
          'Hô "Khắc nhập" khiến phú ông dính chặt vào cây tre cho tới khi nhận lỗi',
          'Đốt hết cây tre để sưởi ấm trong rừng',
          'Bán cây tre lấy thật nhiều vàng bạc',
          'Tặng cây tre cho người hàng xóm bên cạnh',
        ],
        correctIndex: 0,
        explanation: 'Phú ông bị dính chặt vào cây tre không gỡ ra nổi, đành cúi đầu giữ lời hứa với anh Khoai.',
      },
      {
        id: 4,
        pieceTitle: 'Ý nghĩa câu chuyện',
        question: 'Truyện "Cây tre trăm đốt" ca ngợi phẩm chất tốt đẹp nào của người lao động?',
        options: [
          'Sự nhanh nhạy trong buôn bán đổi chác',
          'Thích khoe khoang sức mạnh với mọi người',
          'Chỉ trông chờ phép màu mà không chịu làm việc',
          'Hiền lành, thật thà, chăm chỉ lao động và kiên trì giữ lẽ phải',
        ],
        correctIndex: 3,
        explanation: 'Sự cần cù và tấm lòng ngay thẳng của anh Khoai luôn được Bụt và công lý dân gian bảo vệ.',
      },
    ],
  },
  'thánh gióng': {
    bookThemeTag: 'Truyền thuyết · Phù Đổng Thiên Vương',
    secretKeyword: 'NGỰA SẮT',
    keywordHint: 'Chiến mã phun lửa do vua Hùng rèn tặng để cậu bé làng Phù Đổng cưỡi ra trận đánh giặc Ân.',
    keywordExplanation:
      'Hình ảnh Thánh Gióng mặc giáp sắt, cưỡi ngựa sắt và nhổ tre đằng ngà đánh tan giặc Ân là biểu tượng bất tử cho lòng yêu nước của dân tộc Việt Nam.',
    illustrationEmoji: '🐎🔥🎋',
    illustrationCaption: 'Thánh Gióng cưỡi ngựa sắt vươn mình giữa rặng tre đằng ngà rực sáng tinh thần giữ nước.',
    sceneTheme: 'folktale_thanhgiong',
    sourceOrigin: 'curated',
    sourceSummaryTitle: 'Truyền thuyết Thánh Gióng',
    pieces: [
      {
        id: 1,
        pieceTitle: 'Tiếng nói đầu tiên',
        question: 'Cậu bé làng Gióng lên ba vẫn chưa biết nói cười, nhưng đã cất tiếng nói đầu tiên khi nghe thấy điều gì?',
        options: [
          'Tiếng trống hội làng mùa xuân',
          'Tiếng sứ giả nhà vua đi tìm người tài cứu nước đánh giặc Ân',
          'Tiếng mẹ ru em bên khung cửi',
          'Tiếng sáo diều trên triền đê',
        ],
        correctIndex: 1,
        explanation: 'Nghe sứ giả rao tìm người đánh giặc Ân, Gióng cất tiếng xin mẹ mời sứ giả vào và nhận trọng trách cứu nước.',
      },
      {
        id: 2,
        pieceTitle: 'Sức mạnh từ nhân dân',
        question: 'Sau khi gặp sứ giả, điều gì đã giúp cậu bé Gióng lớn nhanh như thổi để chuẩn bị ra trận?',
        options: [
          'Uống nước suối tiên trên núi cao',
          'Ngủ một giấc dài suốt bảy ngày đêm',
          'Bà con hàng xóm vui lòng góp gạo nuôi Gióng ăn lớn',
          'Nhặt được viên ngọc sáng ngoài cánh đồng',
        ],
        correctIndex: 2,
        explanation: 'Cả làng góp gạo, cà nuôi Gióng lớn mạnh — biểu tượng cho sức mạnh đoàn kết toàn dân tộc.',
      },
      {
        id: 3,
        pieceTitle: 'Vũ khí bất ngờ',
        question: 'Khi roi sắt bị gãy giữa trận đánh giặc Ân, Thánh Gióng đã dùng thứ gì làm vũ khí tiếp tục chiến đấu?',
        options: [
          'Nhổ những cụm tre đằng ngà bên đường quật vào quân giặc',
          'Dùng cung tên bắn từ xa',
          'Lấy đá trên đỉnh núi Sóc Sơn',
          'Gọi gió bão từ biển Đông thổi tới',
        ],
        correctIndex: 0,
        explanation: 'Roi sắt gãy, Gióng nhổ ngay những cụm tre đằng ngà ven đường quật tan tành quân giặc.',
      },
      {
        id: 4,
        pieceTitle: 'Dấu ấn bất tử',
        question: 'Sau khi dẹp tan giặc Ân, Thánh Gióng đã làm gì trên đỉnh núi Sóc?',
        options: [
          'Trở về triều nhận chức tước cao sang',
          'Mở tiệc ăn mừng suốt ba tháng liền',
          'Xây lâu đài lớn trên đỉnh núi',
          'Cởi bỏ áo giáp sắt, cùng ngựa sắt bay thẳng về trời',
        ],
        correctIndex: 3,
        explanation: 'Đánh giặc xong không màng danh lợi, Thánh Gióng bay về trời, để lại dấu chân và rặng tre đằng ngà bất tử.',
      },
    ],
  },
};

const SERVER_KNOWN_PLOT_KEYWORDS: Array<[string, string]> = [
  ['tam cam', 'CÁ BỐNG'],
  ['thach sanh', 'ĐÀN THẦN'],
  ['cay tre tram dot', 'KHẮC NHẬP'],
  ['thanh giong', 'NGỰA SẮT'],
  ['son tinh', 'CHÍN NGÀ'],
  ['so dua', 'SỌ DỪA'],
  ['chu cuoi', 'CÂY ĐA'],
  ['bup sen xanh', 'BẾN NHÀ RỒNG'],
  ['lao hac', 'CẬU VÀNG'],
  ['chiec luoc nga', 'LƯỢC NGÀ'],
  ['co be ban diem', 'BAO DIÊM'],
  ['dat rung phuong nam', 'RỪNG U MINH'],
  ['tuoi tho du doi', 'VỆ QUỐC'],
  ['hoa vang tren co xanh', 'HOA VÀNG'],
  ['kinh van hoa', 'QUÝ RỒM'],
  ['cay cam ngot', 'CÂY CAM'],
  ['khong gia dinh', 'CỤ VITALIS'],
  ['doraemon', 'TÚI THẦN'],
  ['harry potter', 'HOGWARTS'],
  ['conan', 'THÁM TỬ'],
  ['ong gia va bien ca', 'CÁ KIẾM'],
  ['nha gia kim', 'KHO BÁU'],
  ['tat den', 'CHỊ DẬU'],
  ['chi pheo', 'CHÁO HÀNH'],
  ['vo nhat', 'BÀ CỤ TỨ'],
  ['rung xa nu', 'CÂY XÀ NU'],
  ['nhung ngoi sao xa xoi', 'PHƯƠNG ĐỊNH'],
  ['vo chong a phu', 'HỒNG NGÀI'],
  ['so do', 'XUÂN TÓC ĐỎ'],
  ['ha noi bam sau pho phuong', 'PHỐ CỔ'],
  ['cho toi xin mot ve di tuoi tho', 'TUỔI THƠ'],
  ['mat biec', 'ĐO ĐO'],
  ['dat nuoc', 'HƯƠNG CỐM'],
  ['vo bo', 'SÔNG HỒNG'],
  ['tay tien', 'SÔNG MÃ'],
  ['viet bac', 'VIỆT BẮC'],
  ['chiec thuyen ngoai xa', 'BIỂN SỚM'],
  ['lang le sa pa', 'SA PA'],
];

const GENERIC_BANNED_KEYWORDS = new Set([
  'KHAM PHA',
  'TRI THUC',
  'DOC SACH',
  'UOC MO',
  'HOC TAP',
  'VAN HOC',
  'TAC PHAM',
  'CUON SACH',
]);

function derivePlotKeywordOnServer(title: string, extract = ''): string {
  const combinedNorm = normalizeBookLookupKey(`${title} ${extract.slice(0, 1500)}`);
  for (const [needle, kw] of SERVER_KNOWN_PLOT_KEYWORDS) {
    if (combinedNorm.includes(needle)) return kw;
  }

  const titleNorm = normalizeBookLookupKey(title);
  const nameMatches =
    extract.slice(0, 5000).match(/\b\p{Lu}\p{Ll}{1,12}\s+\p{Lu}\p{Ll}{1,12}\b/gu) ?? [];
  const freq = new Map<string, number>();
  for (const rawName of nameMatches) {
    const clean = rawName.replace(/\s+/g, ' ').trim();
    const norm = normalizeBookLookupKey(clean);
    const letterCount = norm.replace(/\s+/g, '').length;
    if (
      letterCount >= 5 &&
      letterCount <= 12 &&
      norm !== titleNorm &&
      !/^(viet nam|ha noi|tp hcm|ho chi|nha xuat|xem them|tac gia|tieu thuyet|truyen dai|co tich|van hoc)$/.test(
        norm
      )
    ) {
      freq.set(clean.toUpperCase(), (freq.get(clean.toUpperCase()) ?? 0) + 1);
    }
  }
  const topName = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (topName) return topName;

  const cleanTitleWords = title
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 2);
  const twoWord = cleanTitleWords.slice(0, 2).join(' ').toUpperCase();
  if (twoWord.replace(/\s+/g, '').length >= 4 && twoWord.replace(/\s+/g, '').length <= 12) {
    return twoWord;
  }
  const single = cleanTitleWords[0]?.toUpperCase() ?? '';
  if (single.length >= 4 && single.length <= 12) return single;
  return 'CÂU CHUYỆN';
}

function placeOptionAtPosition(
  correct: string,
  wrongs: [string, string, string],
  targetIndex: number
): { options: string[]; correctIndex: number } {
  const safePos = ((targetIndex % 4) + 4) % 4;
  const options = [...wrongs];
  options.splice(safePos, 0, correct);
  return { options: options.slice(0, 4), correctIndex: safePos };
}

function buildBackupPuzzle(
  title: string,
  author: string,
  groundedText?: string
): Omit<CachedQuizPayload, 'cachedAt'> {
  const key = normalizeBookLookupKey(title);
  for (const [knownKey, preset] of Object.entries(CURATED_BACKUP_PUZZLES)) {
    const knownNorm = normalizeBookLookupKey(knownKey);
    if (key === knownNorm || key.includes(knownNorm) || knownNorm.includes(key)) {
      return preset;
    }
  }

  const cleanSentences = (groundedText ?? '')
    .replace(/={2,4}[^=]+={2,4}/g, '. ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(
      (s) =>
        s.length >= 42 &&
        s.length <= 190 &&
        !/^(===|xem thêm|tham khảo|liên kết ngoài|chú thích|bài chi tiết)/i.test(s) &&
        !/(mô típ|dị bản|rhodopis|isbn|nhà xuất bản|tái bản|đạo diễn|diễn viên|công chiếu|học giả|là nhà văn|là một nhà văn|là nhà thơ|là một nhà thơ|nhà phê bình|sinh năm|mất năm|quê ở)/i.test(
          s
        ) &&
        !/\(\s*(1[789]\d{2}|20[0-2]\d)\s*[-–—]/.test(s)
    );

  const plotKeyword = derivePlotKeywordOnServer(title, groundedText ?? '');

  if (cleanSentences.length >= 4) {
    const s1 = cleanSentences[0];
    const s2 = cleanSentences[1];
    const s3 = cleanSentences[Math.min(2, cleanSentences.length - 1)];
    const s4 = cleanSentences[cleanSentences.length - 1];
    const distractors = [
      'Chi tiết không xuất hiện trong mạch truyện chính của tác phẩm này',
      'Một tình tiết thuộc câu chuyện khác không liên quan đến nhân vật chính',
      'Sự kiện giả định không được nhắc tới trong nội dung cuốn sách',
      'Chi tiết nhầm lẫn ngoài phạm vi cốt truyện và chủ đề tác phẩm',
    ];
    const q1 = placeOptionAtPosition(s1, [distractors[0], distractors[1], distractors[2]], 1);
    const q2 = placeOptionAtPosition(s2, [distractors[1], distractors[2], distractors[3]], 2);
    const q3 = placeOptionAtPosition(s3, [distractors[2], distractors[3], distractors[0]], 0);
    const q4 = placeOptionAtPosition(s4, [distractors[3], distractors[0], distractors[1]], 3);

    return {
      bookThemeTag: `Giải mã thế giới · ${title}`,
      gameThemeTitle: buildBookGameThemeTitle(title),
      secretKeyword: plotKeyword,
      keywordHint: `Tên nhân vật, địa danh hoặc chi tiết biểu tượng gắn trực tiếp với cốt truyện "${title}".`,
      keywordExplanation: s1,
      illustrationEmoji: '📖✨🌟',
      illustrationCaption: s1.slice(0, 130),
      sceneTheme: inferSceneThemeOnServer(title, s1, s2),
      pieces: [
        {
          id: 1,
          pieceTitle: 'Nhân vật & Khởi đầu',
          focusKeyword: plotKeyword,
          visualMotif: inferChallengeMotif(title, plotKeyword, s1),
          question: `Theo nội dung cuốn "${title}", chi tiết nào sau đây gắn đúng với phần mở đầu hoặc nhân vật trung tâm?`,
          options: q1.options,
          correctIndex: q1.correctIndex,
          explanation: `Căn cứ từ nội dung tác phẩm: ${s1}`,
        },
        {
          id: 2,
          pieceTitle: 'Nhân vật & Bối cảnh',
          focusKeyword: title,
          visualMotif: inferChallengeMotif(title, 'bối cảnh', s2),
          question: `Chi tiết nào sau đây mô tả đúng bối cảnh hoặc hành động nhân vật trong "${title}"?`,
          options: q2.options,
          correctIndex: q2.correctIndex,
          explanation: `Căn cứ từ dữ liệu tác phẩm: ${s2}`,
        },
        {
          id: 3,
          pieceTitle: 'Tình tiết tiêu biểu',
          focusKeyword: 'Tình tiết',
          visualMotif: inferChallengeMotif(title, 'tình tiết', s3),
          question: `Tình tiết nào sau đây phù hợp với diễn biến câu chuyện trong "${title}"?`,
          options: q3.options,
          correctIndex: q3.correctIndex,
          explanation: `Tình tiết được ghi nhận trong nội dung sách: ${s3}`,
        },
        {
          id: 4,
          pieceTitle: 'Thông điệp tác phẩm',
          focusKeyword: 'Thông điệp',
          visualMotif: 'theme',
          question: `Thông điệp hoặc đặc điểm nào nổi bật của tác phẩm "${title}"?`,
          options: q4.options,
          correctIndex: q4.correctIndex,
          explanation: `Ý nghĩa chính của tác phẩm: ${s4}`,
        },
      ],
    };
  }

  const safeAuthor = author && author !== 'Đang cập nhật' ? author : 'tác giả cuốn sách';
  return {
    bookThemeTag: `Khám phá · ${title}`,
    gameThemeTitle: buildBookGameThemeTitle(title),
    secretKeyword: plotKeyword,
    keywordHint: `Từ khóa gắn liền với nhân vật và bài học xuyên suốt trong "${title}".`,
    keywordExplanation: `Mỗi trang sách trong "${title}" giúp người đọc hiểu thêm về nhân vật, câu chuyện và những giá trị đẹp trong cuộc sống.`,
    illustrationEmoji: '📖✨🧭',
    illustrationCaption: `Khung cảnh mở ra từ những trang sách "${title}".`,
    sceneTheme: inferSceneThemeOnServer(title, author),
    pieces: [
      {
        id: 1,
        pieceTitle: 'Tác phẩm & Nhân vật',
        focusKeyword: safeAuthor,
        visualMotif: 'character',
        question: `Tác phẩm "${title}" gắn liền với tên tuổi của tác giả nào?`,
        options: [
          'Một tác giả ẩn danh của tuyển tập cổ đại khác',
          safeAuthor,
          'Một nhà sử học phương Tây không viết tác phẩm này',
          'Nhóm biên tập từ điển chuyên ngành kỹ thuật',
        ],
        correctIndex: 1,
        explanation: `Ghi nhớ đúng tên tác phẩm "${title}" và tác giả (${safeAuthor}) là bước đầu tiên khi tìm hiểu sách.`,
      },
      {
        id: 2,
        pieceTitle: 'Nội dung & Nhân vật',
        focusKeyword: 'Nhân vật',
        visualMotif: 'character',
        question: `Khi giải mã nội dung cuốn "${title}", điều nào phản ánh đúng mạch truyện chính?`,
        options: [
          'Chỉ xem trang bìa và bỏ qua phần nội dung chính',
          'Bỏ qua toàn bộ hành động của các nhân vật',
          'Theo dõi nhân vật chính, sự kiện tiêu biểu và thông điệp của truyện',
          'Đọc thật nhanh trang cuối mà không theo dõi mạch truyện',
        ],
        correctIndex: 2,
        explanation: 'Nắm được nhân vật, sự kiện chính và bài học giúp em hiểu rõ tinh thần của cuốn sách.',
      },
      {
        id: 3,
        pieceTitle: 'Giá trị kết nối',
        focusKeyword: 'Chi tiết',
        visualMotif: 'event',
        question: `Vì sao việc ghi lại cảm nhận và chi tiết tâm đắc sau khi đọc "${title}" lại rất hữu ích?`,
        options: [
          'Giúp lưu giữ cảm xúc chân thực, hiểu sâu nhân vật và chia sẻ cảm hứng tới bạn bè',
          'Chỉ để trang trí cho đủ dòng chữ',
          'Để quên nhanh nội dung cuốn sách vừa đọc',
          'Vì sách chỉ cần đọc một lần rồi không cần suy nghĩ nữa',
        ],
        correctIndex: 0,
        explanation: 'Viết cảm nhận là cách biến kiến thức trong sách thành trải nghiệm sống của riêng em.',
      },
      {
        id: 4,
        pieceTitle: 'Lan tỏa văn hóa đọc',
        focusKeyword: 'Thông điệp',
        visualMotif: 'theme',
        question: `Sau khi hoàn thành cuốn "${title}", em nên làm gì để lan tỏa giá trị cuốn sách?`,
        options: [
          'Chia sẻ câu chuyện hay và bài học ý nghĩa với bạn bè, thầy cô hoặc gia đình',
          'Cất kín cuốn sách và không bao giờ nhắc tới nữa',
          'Không cần chia sẻ vì mỗi người chỉ nên giữ cho riêng mình',
          'Chỉ xem tranh minh họa mà bỏ qua nội dung chữ',
        ],
        correctIndex: 0,
        explanation: 'Niềm vui đọc sách sẽ nhân đôi khi ta cùng kể lại và trao đổi điều hay với mọi người.',
      },
    ],
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, cachedBooks: quizCache.size, libraryBooks: libraryBooksStore.length });
  });

  // ==================== ADMIN AUTHENTICATION (EMAIL-ONLY ALLOWLIST) ====================
  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    ensureFreshAdminAuthStore();
    const lists = getEffectiveAdminLists();
    res.json({
      passwordless: true,
      isFirstSetup: false,
      configuredViaEnv: lists.configuredViaEnv,
      hasEnvRecoveryCode: Boolean(getEnvRecoveryCode()),
      emailDeliveryConfigured: isEmailDeliveryConfigured(),
    });
  });

  app.post('/api/admin/auth/request-email-otp', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Vui lòng nhập địa chỉ email quản trị hợp lệ.' });
      return;
    }

    if (!isEmailDeliveryConfigured()) {
      res.status(503).json({
        error:
          'Chưa cấu hình máy chủ gửi email. Vui lòng thêm SMTP_USER + SMTP_PASS (Mật khẩu ứng dụng Gmail) hoặc RESEND_API_KEY trong Settings → Secrets, hoặc dùng Mã khôi phục dự phòng.',
        emailDeliveryConfigured: false,
      });
      return;
    }

    const ipKey = String(req.ip || 'unknown');
    if (isOtpIpRateLimited(ipKey)) {
      res.status(429).json({
        error: 'Bạn đã yêu cầu gửi mã quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.',
      });
      return;
    }

    const existingOtp = emailResetOtps.get(email);
    if (existingOtp && Date.now() - existingOtp.sentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - existingOtp.sentAt)) / 1000);
      res.status(429).json({
        error: `Vui lòng đợi ${waitSec} giây trước khi yêu cầu gửi lại mã mới.`,
        retryAfterSeconds: waitSec,
      });
      return;
    }

    recordOtpIpRequest(ipKey);

    const envAdmin = getEnvAdminCredentials();
    const lists = getEffectiveAdminLists();
    const isEnvLockedAdmin = Boolean(envAdmin && timingSafeEqualStrings(email, envAdmin.email));
    const isAuthorizedEmail =
      !isEnvLockedAdmin && (lists.adminEmails.includes(email) || lists.viewerEmails.includes(email));

    // Only actually send mail for authorized accounts; return generic 200 otherwise to prevent email enumeration
    if (isAuthorizedEmail) {
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasswordScrypt(otpCode, salt);

      const content = buildAdminOtpEmailContent(otpCode, email);
      const sendResult = await sendAdminEmail({
        to: email,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });

      if (!sendResult.ok) {
        res.status(502).json({
          error:
            'Không thể gửi email từ máy chủ. Vui lòng kiểm tra lại cấu hình SMTP_USER / SMTP_PASS (hoặc RESEND_API_KEY) trong Settings → Secrets.',
        });
        return;
      }

      emailResetOtps.set(email, {
        salt,
        hash,
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        sentAt: Date.now(),
      });
    }

    res.json({
      ok: true,
      cooldownSeconds: Math.round(OTP_COOLDOWN_MS / 1000),
      message:
        'Nếu địa chỉ email thuộc danh sách quản trị, mã xác nhận 6 số đã được gửi về hộp thư của bạn (có hiệu lực 10 phút). Hãy kiểm tra cả mục Thư rác (Spam).',
    });
  });

  app.post('/api/admin/auth/register', (req: Request, res: Response) => {
    ensureFreshAdminAuthStore();
    const email = normalizeEmail(req.body?.email);

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({
        error: 'Vui lòng nhập địa chỉ Gmail hoặc email hợp lệ (ví dụ: tenban@gmail.com).',
      });
      return;
    }

    const lists = getEffectiveAdminLists();
    const alreadyAdmin = lists.adminEmails.includes(email);
    const alreadyViewer = lists.viewerEmails.includes(email);

    if (!alreadyAdmin) {
      const nextAdmins = Array.from(new Set([...lists.adminEmails, email]));
      adminAuthStore.adminEmails = nextAdmins;
      if (!adminAuthStore.primaryAdminEmail) {
        adminAuthStore.primaryAdminEmail = lists.primaryAdminEmail ?? email;
      }
      if (alreadyViewer) {
        adminAuthStore.viewerEmails = adminAuthStore.viewerEmails.filter((e) => e !== email);
      }
      saveAdminAuthStore();
    }

    const updatedLists = getEffectiveAdminLists();
    const token = issueAdminToken(email, 'admin');
    res.json({
      token,
      email,
      role: 'admin',
      isPrimary: email === updatedLists.primaryAdminEmail,
      isFirstClaim: false,
      passwordCreated: false,
      registered: true,
      alreadyRegistered: alreadyAdmin,
      configuredViaEnv: updatedLists.configuredViaEnv,
      adminEmails: updatedLists.adminEmails,
      viewerEmails: updatedLists.viewerEmails,
    });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    ensureFreshAdminAuthStore();
    const email = normalizeEmail(req.body?.email);

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).' });
      return;
    }

    const lists = getEffectiveAdminLists();
    const isAdmin = lists.adminEmails.includes(email);
    const isViewer = !isAdmin && lists.viewerEmails.includes(email);

    if (!isAdmin && !isViewer) {
      res.status(401).json({
        code: 'EMAIL_NOT_REGISTERED',
        error: `Gmail "${email}" chưa được đăng ký Quản trị viên. Vui lòng chuyển sang mục "Đăng ký Gmail" để đăng ký và vào ngay.`,
      });
      return;
    }

    const role: 'admin' | 'viewer' = isAdmin ? 'admin' : 'viewer';
    const token = issueAdminToken(email, role);
    res.json({
      token,
      email,
      role,
      isPrimary: email === lists.primaryAdminEmail,
      isFirstClaim: false,
      passwordCreated: false,
      configuredViaEnv: lists.configuredViaEnv,
      adminEmails: lists.adminEmails,
      viewerEmails: lists.viewerEmails,
    });
  });

  app.get('/api/admin/auth/me', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'any');
    if (!session) return;
    const lists = getEffectiveAdminLists();
    res.json({
      email: session.email,
      role: session.role,
      isPrimary: session.isPrimary,
      configuredViaEnv: lists.configuredViaEnv,
      adminEmails: lists.adminEmails,
      viewerEmails: lists.viewerEmails,
    });
  });

  app.post('/api/admin/auth/change-password', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'any');
    if (!session) return;

    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmNewPassword = String(req.body?.confirmNewPassword ?? '');

    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && timingSafeEqualStrings(session.email, envAdmin.email)) {
      res.status(400).json({
        error: 'Tài khoản quản trị gốc đang dùng cấu hình ADMIN_PASSWORD trong Settings > Secrets. Vui lòng đổi mật khẩu trực tiếp tại mục Secrets.',
      });
      return;
    }

    const existing = adminAuthStore.passwordHashes[session.email];
    if (!existing || !verifyPasswordScrypt(currentPassword, existing.salt, existing.hash)) {
      res.status(401).json({ error: 'Mật khẩu hiện tại chưa chính xác.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Mật khẩu mới phải có từ 6 đến 128 ký tự.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      res.status(400).json({ error: 'Mật khẩu mới và xác nhận mật khẩu chưa khớp.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    adminAuthStore.passwordHashes[session.email] = {
      salt,
      hash: hashPasswordScrypt(newPassword, salt),
    };
    adminAuthStore.passwordUpdatedAt[session.email] = Date.now();
    saveAdminAuthStore();
    const freshToken = issueAdminToken(session.email, session.role);
    res.json({ ok: true, token: freshToken });
  });

  app.post('/api/admin/auth/regenerate-recovery-code', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'any');
    if (!session) return;

    const currentPassword = String(req.body?.currentPassword ?? '');
    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && timingSafeEqualStrings(session.email, envAdmin.email)) {
      res.status(400).json({
        error:
          'Tài khoản quản trị gốc đang dùng ADMIN_PASSWORD trong Settings > Secrets nên không cần mã khôi phục cá nhân.',
      });
      return;
    }

    const existing = adminAuthStore.passwordHashes[session.email];
    if (!existing || !verifyPasswordScrypt(currentPassword, existing.salt, existing.hash)) {
      res.status(401).json({ error: 'Mật khẩu hiện tại chưa chính xác.' });
      return;
    }

    const recoveryCode = generateRecoveryCode();
    const recoverySalt = crypto.randomBytes(16).toString('hex');
    adminAuthStore.recoveryCodeHashes[session.email] = {
      salt: recoverySalt,
      hash: hashPasswordScrypt(normalizeRecoveryCode(recoveryCode), recoverySalt),
    };
    saveAdminAuthStore();
    res.json({ ok: true, recoveryCode });
  });

  app.post('/api/admin/auth/reset-password', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const rawRecoveryCode = String(req.body?.recoveryCode ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmNewPassword = String(req.body?.confirmNewPassword ?? '');

    const clientKey = `${req.ip || 'unknown'}:${email || 'anon'}`;
    if (isResetRateLimited(clientKey)) {
      res.status(429).json({
        error: 'Bạn đã thử sai quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.',
      });
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Vui lòng nhập địa chỉ email quản trị hợp lệ.' });
      return;
    }
    if (!rawRecoveryCode || rawRecoveryCode.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập Mã xác nhận 6 số từ email hoặc Mã khôi phục hợp lệ.',
      });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Mật khẩu mới phải có từ 6 đến 128 ký tự.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      res.status(400).json({ error: 'Mật khẩu mới và xác nhận mật khẩu chưa khớp.' });
      return;
    }

    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && timingSafeEqualStrings(email, envAdmin.email)) {
      res.status(400).json({
        error:
          'Tài khoản quản trị gốc đang dùng ADMIN_PASSWORD trong Settings > Secrets. Vui lòng cập nhật mật khẩu trực tiếp trong mục Secrets.',
      });
      return;
    }

    const lists = getEffectiveAdminLists();
    const isAuthorizedEmail = lists.adminEmails.includes(email) || lists.viewerEmails.includes(email);

    // Check 1: Single-use 6-digit Email OTP
    let emailOtpMatch = false;
    const pendingOtp = emailResetOtps.get(email);
    if (isAuthorizedEmail && pendingOtp) {
      if (Date.now() > pendingOtp.expiresAt) {
        emailResetOtps.delete(email);
      } else if (/^\d{6}$/.test(rawRecoveryCode)) {
        if (verifyPasswordScrypt(rawRecoveryCode, pendingOtp.salt, pendingOtp.hash)) {
          emailOtpMatch = true;
        } else {
          pendingOtp.attempts += 1;
          if (pendingOtp.attempts >= OTP_MAX_ATTEMPTS) {
            emailResetOtps.delete(email);
          } else {
            emailResetOtps.set(email, pendingOtp);
          }
        }
      }
    }

    // Check 2: Personal backup recovery code (RP-XXXX-XXXX-XXXX)
    const normalizedInputCode = normalizeRecoveryCode(rawRecoveryCode);
    const personalRecord = adminAuthStore.recoveryCodeHashes[email];
    const personalMatch =
      !emailOtpMatch &&
      isAuthorizedEmail &&
      Boolean(personalRecord) &&
      verifyPasswordScrypt(normalizedInputCode, personalRecord.salt, personalRecord.hash);

    // Check 3: Master server-side ADMIN_RECOVERY_CODE env secret
    const envRecoveryCode = getEnvRecoveryCode();
    const envMatch =
      !emailOtpMatch &&
      !personalMatch &&
      isAuthorizedEmail &&
      Boolean(envRecoveryCode) &&
      (timingSafeEqualStrings(rawRecoveryCode, envRecoveryCode!) ||
        timingSafeEqualStrings(normalizedInputCode, normalizeRecoveryCode(envRecoveryCode!)));

    if (!emailOtpMatch && !personalMatch && !envMatch) {
      recordFailedResetAttempt(clientKey);
      res.status(401).json({
        error: 'Email, Mã xác nhận 6 số hoặc Mã khôi phục chưa chính xác (hoặc đã hết hạn).',
      });
      return;
    }

    clearResetRateLimit(clientKey);
    emailResetOtps.delete(email);

    const nextSalt = crypto.randomBytes(16).toString('hex');
    const nextRecoveryCode = generateRecoveryCode();
    const nextRecoverySalt = crypto.randomBytes(16).toString('hex');

    adminAuthStore.passwordHashes[email] = {
      salt: nextSalt,
      hash: hashPasswordScrypt(newPassword, nextSalt),
    };
    adminAuthStore.recoveryCodeHashes[email] = {
      salt: nextRecoverySalt,
      hash: hashPasswordScrypt(normalizeRecoveryCode(nextRecoveryCode), nextRecoverySalt),
    };
    adminAuthStore.passwordUpdatedAt[email] = Date.now();
    saveAdminAuthStore();

    let emailedConfirmation = false;
    if (isEmailDeliveryConfigured()) {
      const mail = buildRecoveryCodeEmailContent(
        nextRecoveryCode,
        email,
        'Cài lại mật khẩu Quản trị viên thành công'
      );
      const sent = await sendAdminEmail({ to: email, ...mail });
      emailedConfirmation = sent.ok;
    }

    res.json({
      ok: true,
      email,
      newRecoveryCode: nextRecoveryCode,
      emailedConfirmation,
    });
  });

  app.post('/api/admin/auth/reset-member-password', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;

    const targetEmail = normalizeEmail(req.body?.targetEmail);
    if (!EMAIL_REGEX.test(targetEmail)) {
      res.status(400).json({ error: 'Địa chỉ email tài khoản cần đặt lại không hợp lệ.' });
      return;
    }

    const lists = getEffectiveAdminLists();
    if (targetEmail === lists.primaryAdminEmail) {
      res.status(400).json({
        error: 'Không thể đặt lại mật khẩu tài khoản Admin gốc bằng thao tác này.',
      });
      return;
    }
    if (!lists.adminEmails.includes(targetEmail) && !lists.viewerEmails.includes(targetEmail)) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản quản trị hoặc người xem này.' });
      return;
    }

    delete adminAuthStore.passwordHashes[targetEmail];
    delete adminAuthStore.recoveryCodeHashes[targetEmail];
    emailResetOtps.delete(targetEmail);
    adminAuthStore.passwordUpdatedAt[targetEmail] = Date.now();
    saveAdminAuthStore();

    if (isEmailDeliveryConfigured()) {
      const safeTarget = escapeHtml(targetEmail);
      void sendAdminEmail({
        to: targetEmail,
        subject: '[AI Reading Passport] Mật khẩu tài khoản của bạn đã được đặt lại',
        text: `Quản trị viên đã đặt lại mật khẩu cho tài khoản ${targetEmail}. Ở lần đăng nhập tới vào trang quản trị AI Reading Passport, bạn sẽ được tạo mật khẩu mới.`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #dbeafe;border-radius:16px;background:#ffffff;color:#0f172a;"><p style="font-size:12px;font-weight:700;color:#1d4ed8;margin:0 0 8px;">AI READING PASSPORT</p><h2 style="font-size:18px;color:#0b2d73;margin:0 0 12px;">Mật khẩu tài khoản đã được đặt lại</h2><p style="font-size:14px;line-height:1.6;margin:0;">Quản trị viên vừa đặt lại mật khẩu cho <strong>${safeTarget}</strong>. Ở lần đăng nhập kế tiếp, bạn hãy nhập email này và tạo mật khẩu mới nhé.</p></div>`,
      });
    }

    res.json({ ok: true, targetEmail });
  });

  app.post('/api/admin/auth/roles', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;

    const lists = getEffectiveAdminLists();
    const rawAdmins: unknown[] = Array.isArray(req.body?.adminEmails)
      ? req.body.adminEmails
      : lists.adminEmails;
    const rawViewers: unknown[] = Array.isArray(req.body?.viewerEmails)
      ? req.body.viewerEmails
      : lists.viewerEmails;

    const cleanAdmins: string[] = Array.from(
      new Set<string>([
        ...(lists.primaryAdminEmail ? [lists.primaryAdminEmail] : []),
        ...rawAdmins.map((v) => normalizeEmail(v)).filter((e) => EMAIL_REGEX.test(e)),
      ])
    );
    const cleanViewers: string[] = Array.from(
      new Set<string>(
        rawViewers
          .map((v) => normalizeEmail(v))
          .filter((e) => EMAIL_REGEX.test(e) && !cleanAdmins.includes(e))
      )
    );

    adminAuthStore.adminEmails = cleanAdmins;
    adminAuthStore.viewerEmails = cleanViewers;
    saveAdminAuthStore();

    const updated = getEffectiveAdminLists();
    res.json({
      adminEmails: updated.adminEmails,
      viewerEmails: updated.viewerEmails,
    });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    const session = verifyAdminBearer(req);
    if (session) {
      revokedTokenJtis.add(session.jti);
    }
    res.json({ ok: true });
  });

  // 1. AI Spellcheck for Book Title & Author (fast, low-latency with fallback)
  app.post('/api/books/spellcheck', async (req: Request, res: Response) => {
    try {
      const title = String(req.body?.title ?? '').trim().slice(0, 160);
      const author = String(req.body?.author ?? '').trim().slice(0, 120);
      if (!title) {
        res.status(400).json({ error: 'Vui lòng nhập tên cuốn sách cần kiểm tra.' });
        return;
      }

      const ai = createGeminiClient();
      const response = await generateContentFastWithRetry(ai, {
        contents: `Kiểm tra chính tả và chuẩn hóa tên sách tiếng Việt (hoặc sách dịch phổ biến tại Việt Nam) và tên tác giả sau:
- Tên sách học sinh nhập: "${title}"
- Tác giả học sinh nhập: "${author || '(chưa nhập)'}"

Nếu tên sách hoặc tên tác giả bị sai chính tả, thiếu dấu, sai viết hoa tên riêng, gõ nhầm chữ hoặc sai tên tác giả của cuốn sách đó, hãy đặt hasSuggestion = true và đề xuất tên chuẩn xác nhất (kèm tên tác giả đúng nếu tác giả trống hoặc sai). Nếu đã hoàn toàn chính xác, đặt hasSuggestion = false.`,
        systemInstruction:
          'Bạn là thủ thư trường học thân thiện, chuyên sửa lỗi chính tả và chuẩn hóa tên sách & tác giả tại Việt Nam. Trả về JSON đúng schema, ngắn gọn.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hasSuggestion: { type: Type.BOOLEAN },
            suggestedTitle: { type: Type.STRING },
            suggestedAuthor: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ['hasSuggestion', 'suggestedTitle', 'suggestedAuthor', 'reason'],
        },
        deadlineMs: 6500,
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // 1b. Serve cached verified remote book covers safely (same-origin, zero hotlink/SSRF risk)
  app.get('/api/books/cover-cache/:hash', (req: Request, res: Response) => {
    const hash = String(req.params.hash ?? '').trim();
    const cachedImg = readCachedCoverImage(__dirname, hash);
    if (!cachedImg) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', cachedImg.contentType);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.send(cachedImg.buffer);
  });

  // 1c. Automatic AI + Web Book Cover Finder
  app.post('/api/books/ai-find-cover', async (req: Request, res: Response) => {
    const title = String(req.body?.title ?? '').trim().slice(0, 160);
    const author = String(req.body?.author ?? '').trim().slice(0, 120);
    if (!title) {
      res.status(400).json({ error: 'Vui lòng nhập tên cuốn sách để AI tìm bìa.' });
      return;
    }

    let ai: GoogleGenAI | null = null;
    try {
      ai = createGeminiClient();
    } catch {
      ai = null;
    }

    try {
      const result = await findBookCoverAutomatically({
        ai,
        title,
        author,
        cacheDir: __dirname,
      });
      res.json(result);
    } catch {
      res.json({ found: false });
    }
  });

  // 2. Online-Grounded AI "Giải Mã Cuốn Sách" Generator (retrieves real book content from library or web before questioning)
  app.post('/api/puzzles/ai-generate', async (req: Request, res: Response) => {
    const title = String(req.body?.title ?? '').trim().slice(0, 160);
    const author = String(req.body?.author ?? '').trim().slice(0, 120);
    const stage = Number(req.body?.stage ?? 1);
    const difficultyName = String(req.body?.difficultyName ?? 'Dễ · Khởi hành').slice(0, 60);
    const studentReflection = String(req.body?.studentReflection ?? '').trim().slice(0, 400);

    if (!title) {
      res.status(400).json({ error: 'Vui lòng cung cấp tên cuốn sách để tạo thử thách đọc hiểu.' });
      return;
    }

    const cacheKey = normalizeBookKey(title);
    const cachedHit = quizCache.get(cacheKey);
    if (cachedHit && cachedHit.cacheVersion === 6) {
      res.json({
        bookThemeTag: cachedHit.bookThemeTag,
        gameThemeTitle: cachedHit.gameThemeTitle ?? buildBookGameThemeTitle(title),
        secretKeyword: cachedHit.secretKeyword,
        keywordHint: cachedHit.keywordHint,
        keywordExplanation: cachedHit.keywordExplanation,
        illustrationEmoji: cachedHit.illustrationEmoji,
        illustrationCaption: cachedHit.illustrationCaption,
        illustrationImageUrl: cachedHit.illustrationImageUrl,
        sceneTheme: cachedHit.sceneTheme ?? inferSceneThemeOnServer(title, cachedHit.bookThemeTag, cachedHit.illustrationCaption),
        sourceOrigin: cachedHit.sourceOrigin,
        sourceSummaryTitle: cachedHit.sourceSummaryTitle,
        sourceUrl: cachedHit.sourceUrl,
        pieces: cachedHit.pieces,
        cached: true,
        fallbackUsed: false,
      });
      return;
    }

    ensureFreshLibraryBooksStore();
    const targetNorm = normalizeBookLookupKey(title);
    const matchedLibraryBook = libraryBooksStore.find(
      (b) => normalizeBookLookupKey(b.title) === targetNorm
    );
    const libraryMaterial = matchedLibraryBook
      ? extractBookSourceMaterial(matchedLibraryBook, LIBRARY_MEDIA_DIR)
      : null;

    let ai: GoogleGenAI | null = null;
    try {
      ai = createGeminiClient();
    } catch {
      ai = null;
    }

    // Retrieve authentic book content from internet (Wikipedia, Google Books, OpenLibrary, Gemini Google Search) when local library source isn't attached
    const onlineBook =
      libraryMaterial?.hasSource && libraryMaterial.textContent
        ? null
        : await retrieveBookContentFromWeb({
            ai,
            title,
            author,
            cache: onlineBookCache,
            cacheDir: __dirname,
          });

    if (!libraryMaterial?.hasSource) {
      for (const [knownKey, preset] of Object.entries(CURATED_BACKUP_PUZZLES)) {
        const knownNorm = normalizeBookLookupKey(knownKey);
        if (targetNorm === knownNorm || targetNorm.includes(knownNorm) || knownNorm.includes(targetNorm)) {
          const libraryCover =
            matchedLibraryBook?.coverImageUrl &&
            (matchedLibraryBook.coverImageUrl.startsWith('http') || matchedLibraryBook.coverImageUrl.startsWith('/'))
              ? matchedLibraryBook.coverImageUrl
              : undefined;
          const enrichedPieces = preset.pieces.map((p) => {
            const focusKeyword = p.focusKeyword || p.pieceTitle;
            return {
              ...p,
              focusKeyword,
              visualMotif: p.visualMotif ?? inferChallengeMotif(title, focusKeyword, `${p.pieceTitle} ${p.question}`),
            };
          });
          res.json({
            ...preset,
            gameThemeTitle: preset.gameThemeTitle ?? buildBookGameThemeTitle(title),
            pieces: enrichedPieces,
            illustrationImageUrl: preset.illustrationImageUrl || onlineBook?.coverImageUrl || libraryCover,
            sourceOrigin: onlineBook?.sourceOrigin ?? preset.sourceOrigin ?? 'curated',
            sourceSummaryTitle: onlineBook?.sourceTitle ?? preset.sourceSummaryTitle ?? title,
            sourceUrl: onlineBook?.sourceUrl ?? preset.sourceUrl,
            cached: false,
            fallbackUsed: false,
          });
          return;
        }
      }
    }

    const groundedText = (
      libraryMaterial?.textContent ||
      onlineBook?.extract ||
      matchedLibraryBook?.fullSummary ||
      matchedLibraryBook?.shortDesc ||
      ''
    ).slice(0, 10000);

    try {
      if (!ai) {
        throw new Error('GEMINI_API_KEY_UNAVAILABLE');
      }

      const sourceBlock = groundedText
        ? `\n=== DỮ LIỆU NỘI DUNG SÁCH THỰC TẾ ĐƯỢC TẢI VỀ TỪ ${
            libraryMaterial?.hasSource ? 'THƯ VIỆN TRƯỜNG' : `MẠNG INTERNET (${onlineBook?.sourceTitle || title})`
          } ===\n${groundedText}\n=== HẾT TƯ LIỆU ===\n`
        : '';

      const prompt = `Tạo trò chơi "Giải mã nhân vật – Khám phá thế giới sách" với MỘT CHỦ ĐỀ XUYÊN SUỐT, ĐỒNG BỘ 3 CHIỀU GIỮA HÌNH ẢNH – TỪ KHÓA – CÂU HỎI cho cuốn sách:
- Tên sách/tác phẩm: "${title}"
- Tác giả: "${author || 'Chưa rõ'}"
- Cấp độ: Chặng ${stage} (${difficultyName})
- Cảm nhận học sinh: "${studentReflection || 'Vừa đọc xong sách'}"
${sourceBlock}
Yêu cầu bắt buộc:
1. CHỈ TẬP TRUNG VÀO NỘI DUNG TÁC PHẨM "${title}" — TUYỆT ĐỐI KHÔNG viết tiểu sử tác giả (năm sinh/mất, quê quán, nghề nghiệp) ở bất kỳ trường nào và KHÔNG đặt tên tác giả làm secretKeyword! Khai thác trực tiếp nhân vật chính, nhân vật phụ, đặc điểm, hành động, lời nói, đồ vật biểu tượng và tình tiết tiêu biểu của "${title}".
2. ĐỒNG BỘ XUYÊN SUỐT: gameThemeTitle ("GIẢI MÃ THẾ GIỚI ${title.toUpperCase()}"), bookThemeTag, sceneTheme, illustrationEmoji, illustrationCaption, secretKeyword và cả 4 pieces phải cùng gắn với một mạch nội dung nhất quán của chính cuốn sách "${title}".
3. secretKeyword: BẮT BUỘC là 1 từ khóa CỤ THỂ gắn trực tiếp với nhân vật, bảo vật, địa danh hoặc chi tiết cốt truyện đặc trưng của tác phẩm "${title}" (ví dụ Tấm Cám: "CÁ BỐNG", Dế Mèn: "DẾ TRŨI", Hoàng tử bé: "HOA HỒNG"), viết HOA tiếng Việt có dấu, độ dài từ 5 đến 12 chữ cái (không tính dấu cách). TUYỆT ĐỐI CẤM dùng từ khóa chung chung như "KHÁM PHÁ", "TRI THỨC", "ĐỌC SÁCH", "ƯỚC MƠ", "HỌC TẬP" hoặc tên tác giả.
4. keywordHint: 1 câu gợi ý ngắn gọn mô tả vai trò của từ khóa trong cốt truyện (không lặp lại chữ trong từ khóa).
5. keywordExplanation: 1-2 câu giải thích mối liên hệ của từ khóa với cốt truyện và hình ảnh tác phẩm.
6. illustrationEmoji: Đúng 2 hoặc 3 emoji biểu tượng gắn với đồ vật/nhân vật cốt truyện (ví dụ Tấm Cám: "🐟🍊👡").
7. illustrationCaption: Đúng 1 câu miêu tả sinh động cảnh vật/nhân vật/hình tượng đặc trưng nhất trong tác phẩm "${title}".
8. sceneTheme: Chọn 1 trong các giá trị: "folktale_tamcam", "folktale_thachsanh", "folktale_caytre", "folktale_thanhgiong", "folktale_vn", "nature_insect", "space_prince", "adventure_sea", "school_childhood", "history_hero", "vietnam_homeland", "science_discovery", "classic_literature".
9. pieces: Đúng 4 thử thách (id 1..4) đồng bộ Hình ảnh – Từ khóa – Câu hỏi:
   - focusKeyword: Tên 1 nhân vật, đồ vật, địa danh hoặc chi tiết tiêu biểu cụ thể gắn trực tiếp với câu hỏi (1-4 từ, ví dụ: "Cô Tấm", "Cá bống", "Quả thị", "Hài thêu").
   - visualMotif: Chọn 1 giá trị minh họa khớp với focusKeyword: "tam_co_tam", "tam_cam", "tam_but", "tam_ca_bong", "tam_qua_thi", "tam_hai_theu", "character", "companion", "object", "event", "place", "theme".
   - question: Khai thác trực tiếp đặc điểm nhân vật, hành động, lời nói hoặc tình tiết tương ứng với focusKeyword (không hỏi kiến thức ngoài sách).
   - options: 4 phương án hợp lý cùng ngữ cảnh tác phẩm, chỉ 1 đáp án đúng (correctIndex 0-3, phân bổ đa dạng), explanation nêu rõ giải thích & căn cứ trong tác phẩm.`;

      const response = await generateContentFastWithRetry(ai, {
        contents: prompt,
        systemInstruction:
          'Bạn là thủ thư và giáo viên văn học xây dựng game Giải mã nhân vật – Khám phá thế giới sách bám sát tuyệt đối nội dung tác phẩm thực tế đã truy xuất. Trả về JSON chuẩn xác, súc tích, không bịa đặt.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bookThemeTag: { type: Type.STRING },
            gameThemeTitle: { type: Type.STRING },
            secretKeyword: { type: Type.STRING },
            keywordHint: { type: Type.STRING },
            keywordExplanation: { type: Type.STRING },
            illustrationEmoji: { type: Type.STRING },
            illustrationCaption: { type: Type.STRING },
            sceneTheme: { type: Type.STRING },
            pieces: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.INTEGER },
                  pieceTitle: { type: Type.STRING },
                  focusKeyword: { type: Type.STRING },
                  visualMotif: { type: Type.STRING },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: [
                  'id',
                  'pieceTitle',
                  'focusKeyword',
                  'visualMotif',
                  'question',
                  'options',
                  'correctIndex',
                  'explanation',
                ],
              },
            },
          },
          required: [
            'bookThemeTag',
            'gameThemeTitle',
            'secretKeyword',
            'keywordHint',
            'keywordExplanation',
            'illustrationEmoji',
            'illustrationCaption',
            'sceneTheme',
            'pieces',
          ],
        },
        deadlineMs: AI_PUZZLE_TIMEOUT_MS,
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      if (!Array.isArray(parsed.pieces) || parsed.pieces.length < 4) {
        throw new Error('INCOMPLETE_PIECES');
      }

      const VALID_MOTIFS = new Set<ChallengeVisualMotif>([
        'tam_co_tam',
        'tam_cam',
        'tam_but',
        'tam_ca_bong',
        'tam_qua_thi',
        'tam_hai_theu',
        'character',
        'companion',
        'object',
        'event',
        'place',
        'theme',
      ]);

      const normalizedPieces: CachedQuizPiece[] = parsed.pieces
        .slice(0, 4)
        .map((piece: Record<string, unknown>, idx: number) => {
          const opts = Array.isArray(piece.options) ? piece.options.slice(0, 4).map(String) : [];
          while (opts.length < 4) opts.push(`Chi tiết khác ngoài mạch truyện (${opts.length + 1})`);
          const rawIdx = Number(piece.correctIndex ?? 0);
          const safeIdx = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < opts.length ? rawIdx : 0;
          const pieceTitle = String(piece.pieceTitle || `Mảnh ghép ${idx + 1}`);
          const question = String(piece.question || '');
          const focusKeyword = String(piece.focusKeyword || pieceTitle).trim();
          const rawMotif = String(piece.visualMotif || '').trim() as ChallengeVisualMotif;
          const visualMotif = VALID_MOTIFS.has(rawMotif)
            ? rawMotif
            : inferChallengeMotif(title, focusKeyword, `${pieceTitle} ${question}`);
          return {
            id: idx + 1,
            pieceTitle,
            focusKeyword,
            visualMotif,
            question,
            options: opts,
            correctIndex: safeIdx,
            explanation: String(piece.explanation || 'Rất tốt! Em đã nắm được ý chính của cuốn sách.'),
          };
        });

      const rawKeyword = String(parsed.secretKeyword || '')
        .replace(/[^\p{L}\s]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
      const normalizedRawKeyword = normalizeBookLookupKey(rawKeyword).toUpperCase();
      const safePlotKeyword =
        rawKeyword.length >= 4 && !GENERIC_BANNED_KEYWORDS.has(normalizedRawKeyword)
          ? rawKeyword
          : derivePlotKeywordOnServer(title, groundedText);

      const rawCaption = String(
        parsed.illustrationCaption || `Khung cảnh đặc trưng trong tác phẩm "${title}".`
      ).trim();
      const looksLikeBioCaption =
        /\(\s*(1[789]\d{2}|20[0-2]\d)\s*[-–—]/.test(rawCaption) ||
        /\b(là nhà văn|là một nhà văn|là nhà thơ|là một nhà thơ|nhà phê bình|sinh năm|mất năm|quê ở)\b/i.test(
          rawCaption
        );
      const resolvedCaption = looksLikeBioCaption
        ? `Hình ảnh và nhân vật tiêu biểu gắn với từ khóa "${safePlotKeyword}" trong tác phẩm "${title}".`
        : rawCaption;
      const resolvedTheme = String(parsed.bookThemeTag || `Giải mã · ${title}`);
      const resolvedGameThemeTitle = String(
        parsed.gameThemeTitle || buildBookGameThemeTitle(title)
      ).trim();
      const resolvedSceneTheme =
        typeof parsed.sceneTheme === 'string' && parsed.sceneTheme.trim()
          ? parsed.sceneTheme.trim()
          : inferSceneThemeOnServer(title, resolvedTheme, resolvedCaption);

      const libraryCover =
        matchedLibraryBook?.coverImageUrl &&
        (matchedLibraryBook.coverImageUrl.startsWith('http') || matchedLibraryBook.coverImageUrl.startsWith('/'))
          ? matchedLibraryBook.coverImageUrl
          : undefined;

      let resolvedCover = onlineBook?.coverImageUrl || libraryCover;
      if (!resolvedCover) {
        const foundCover = await findBookCoverAutomatically({
          ai,
          title,
          author,
          cacheDir: __dirname,
        }).catch(() => null);
        if (foundCover?.found && foundCover.coverImageUrl) {
          resolvedCover = foundCover.coverImageUrl;
        }
      }

      const resolvedOrigin: CachedQuizPayload['sourceOrigin'] = libraryMaterial?.hasSource
        ? 'library'
        : onlineBook?.sourceOrigin ?? 'ai';

      const payload: CachedQuizPayload = {
        cacheVersion: 6,
        bookThemeTag: resolvedTheme,
        gameThemeTitle: resolvedGameThemeTitle,
        secretKeyword: safePlotKeyword,
        keywordHint: String(
          parsed.keywordHint || 'Thông điệp cốt lõi mà tác giả gửi gắm xuyên suốt cuốn sách.'
        ),
        keywordExplanation: String(
          parsed.keywordExplanation ||
            `Từ khóa này kết tinh tinh thần và bài học ý nghĩa nhất của tác phẩm "${title}".`
        ),
        illustrationEmoji: String(parsed.illustrationEmoji || '📖✨🌟').slice(0, 16),
        illustrationCaption: resolvedCaption,
        illustrationImageUrl: resolvedCover,
        sceneTheme: resolvedSceneTheme,
        sourceOrigin: resolvedOrigin,
        sourceSummaryTitle: onlineBook?.sourceTitle || matchedLibraryBook?.title || title,
        sourceUrl: onlineBook?.sourceUrl,
        pieces: normalizedPieces,
        cachedAt: new Date().toISOString(),
      };

      quizCache.set(cacheKey, payload);
      saveQuizCacheToDisk();

      res.json({
        bookThemeTag: payload.bookThemeTag,
        gameThemeTitle: payload.gameThemeTitle,
        secretKeyword: payload.secretKeyword,
        keywordHint: payload.keywordHint,
        keywordExplanation: payload.keywordExplanation,
        illustrationEmoji: payload.illustrationEmoji,
        illustrationCaption: payload.illustrationCaption,
        illustrationImageUrl: payload.illustrationImageUrl,
        sceneTheme: payload.sceneTheme,
        sourceOrigin: payload.sourceOrigin,
        sourceSummaryTitle: payload.sourceSummaryTitle,
        sourceUrl: payload.sourceUrl,
        pieces: payload.pieces,
        cached: false,
        fallbackUsed: false,
      });
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error ?? '');
      if (
        errMsg.startsWith('TIMEOUT:') ||
        errMsg === 'GEMINI_API_KEY_UNAVAILABLE' ||
        isRetryableOverloadError(error) ||
        errMsg === 'INCOMPLETE_PIECES'
      ) {
        const backup = buildBackupPuzzle(title, author, groundedText);
        res.json({
          ...backup,
          illustrationImageUrl: backup.illustrationImageUrl || onlineBook?.coverImageUrl,
          sceneTheme: backup.sceneTheme || inferSceneThemeOnServer(title, backup.bookThemeTag, backup.illustrationCaption),
          sourceOrigin: onlineBook?.sourceOrigin || backup.sourceOrigin || 'curated',
          sourceSummaryTitle: onlineBook?.sourceTitle || backup.sourceSummaryTitle || title,
          sourceUrl: onlineBook?.sourceUrl || backup.sourceUrl,
          cached: false,
          fallbackUsed: !groundedText,
        });
        return;
      }

      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // 3. AI Reading Comprehension Evaluation & Stamp Feedback
  app.post('/api/quiz/ai-evaluate', async (req: Request, res: Response) => {
    try {
      const title = String(req.body?.title ?? '').trim().slice(0, 160);
      const author = String(req.body?.author ?? '').trim().slice(0, 120);
      const studentName = String(req.body?.studentName ?? 'Bạn đọc').trim().slice(0, 80);
      const stageLabel = String(req.body?.stageLabel ?? 'Chặng 1').slice(0, 60);
      const passThresholdPercent = Number(req.body?.passThresholdPercent ?? 50);
      const scorePercent = Math.max(0, Math.min(100, Number(req.body?.scorePercent ?? 0)));
      const correctCount = Number(req.body?.correctCount ?? 0);
      const totalCount = Math.max(1, Number(req.body?.totalCount ?? 4));
      const keywordSolved = Boolean(req.body?.keywordSolved);
      const studentReflection = String(req.body?.studentReflection ?? '').trim().slice(0, 500);
      const favoriteQuote = String(req.body?.favoriteQuote ?? '').trim().slice(0, 300);

      const passed = keywordSolved || scorePercent >= passThresholdPercent;

      const ai = createGeminiClient();
      const response = await generateContentFastWithRetry(ai, {
        contents: `Học sinh "${studentName}" vừa hoàn thành thử thách đọc hiểu cho cuốn sách "${title}" (${author || 'chưa rõ tác giả'}) ở ${stageLabel}:
- Kết quả mảnh ghép: ${correctCount}/${totalCount} câu đúng (${scorePercent}%, ngưỡng đạt: ${passThresholdPercent}%)
- Giải mã từ khóa bí mật: ${keywordSolved ? 'Thành công' : 'Chưa giải mã'}
- Trích dẫn tâm đắc: "${favoriteQuote || 'Chưa ghi'}"
- Cảm nhận của học sinh: "${studentReflection || 'Chưa ghi'}"
- Trạng thái: ${passed ? 'ĐẠT - Đủ điều kiện đóng dấu AI Reading Passport - Hộ chiếu sách thông minh' : 'CHƯA ĐẠT - Khuyến khích đọc kỹ lại sách'}

Hãy viết nhận xét ngắn gọn, ấm áp, khích lệ đúng tinh thần giáo dục học đường Việt Nam (2–3 câu cho phần nhận xét chính và 1 gợi ý đọc tiếp ngắn gọn).`,
        systemInstruction:
          'Bạn là cố vấn đọc sách AI của chương trình AI Reading Passport - Hộ chiếu sách thông minh. Giọng văn tích cực, gần gũi, trân trọng cảm nhận của học sinh. Trả về đúng JSON schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            feedbackTitle: { type: Type.STRING },
            encouragement: { type: Type.STRING },
            readingTip: { type: Type.STRING },
            stampTitle: { type: Type.STRING },
          },
          required: ['feedbackTitle', 'encouragement', 'readingTip', 'stampTitle'],
        },
        deadlineMs: 7000,
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        passed,
        scorePercent,
        feedbackTitle: String(
          parsed.feedbackTitle ||
            (passed ? 'Chúc mừng em đã giải mã thành công!' : 'Em hãy đọc kỹ thêm một chút nhé!')
        ),
        encouragement: String(
          parsed.encouragement ||
            (passed
              ? 'Em đã nắm bắt rất tốt nội dung và tinh thần của cuốn sách. Con dấu đọc sách chính thức đã được lưu vào Hộ chiếu của em.'
              : 'Em đã có khởi đầu đáng khen. Hãy lật lại vài trang quan trọng để hiểu sâu hơn các chi tiết và thử chinh phục lại nhé!')
        ),
        readingTip: String(
          parsed.readingTip || 'Hãy ghi lại 1 câu nói khiến em nhớ nhất mỗi khi gấp sách lại.'
        ),
        stampTitle: String(parsed.stampTitle || (passed ? 'ĐÃ XÁC NHẬN ĐỌC HIỂU' : 'CẦN RÈN LUYỆN THÊM')),
      });
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // 4. Smart AI Reading Companion Chat (Sidebar 3D Robot)
  app.post('/api/ai/reading-companion', async (req: Request, res: Response) => {
    try {
      const message = String(req.body?.message ?? '').trim().slice(0, 1000);
      if (!message) {
        res.status(400).json({ error: 'Em hãy nhập câu hỏi cho Robot AI nhé!' });
        return;
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
      const student = req.body?.studentContext ?? {};
      const studentName = String(student.fullName ?? 'bạn đọc nhỏ').slice(0, 80);
      const className = String(student.className ?? '').slice(0, 30);
      const favoriteGenre = String(student.favoriteGenre ?? '').slice(0, 120);
      const totalBooks = Number(student.totalBooks ?? 0);
      const stageLabel = String(student.stageLabel ?? 'Chặng 1').slice(0, 80);

      const contents = [
        ...rawHistory
          .filter(
            (m: Record<string, unknown>) =>
              (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim()
          )
          .map((m: Record<string, unknown>) => ({
            role: m.role as 'user' | 'model',
            parts: [{ text: String(m.text).slice(0, 1200) }],
          })),
        { role: 'user' as const, parts: [{ text: message }] },
      ];

      const ai = createGeminiClient();
      const response = await generateContentFastWithRetry(ai, {
        contents,
        systemInstruction: `Bạn là "Robot AI Thông Minh" — người bạn đồng hành đọc sách thân thiện trong website AI Reading Passport - Hộ chiếu sách thông minh.
Thông tin bạn đọc đang trò chuyện:
- Học sinh: ${studentName}${className ? ` (Lớp ${className})` : ''}
- Sở thích đọc: ${favoriteGenre || 'Khám phá nhiều thể loại'}
- Tiến độ hiện tại: ${totalBooks} cuốn sách đã check-in (${stageLabel})

Website có 6 Tủ sách chính trong Book World:
1. Tủ sách Bác Hồ
2. Tủ sách Tổ Quốc Trong Tim
3. Tác phẩm Dành cho Thiếu nhi
4. Tác phẩm Dành cho Tuổi Teen
5. Tác phẩm Kinh Điển
6. READ – SHARE – INSPIRE (cộng đồng chia sẻ cảm nhận sách)

Nguyên tắc trả lời:
- Trả lời bằng tiếng Việt trong sáng, ấm áp, gần gũi với học sinh, xưng "mình" hoặc "Robot AI" và gọi học sinh là "bạn" hoặc bằng tên riêng.
- Độ dài vừa phải (3–6 câu hoặc danh sách ngắn gọn 3–4 gạch đầu dòng dễ đọc), không lan man.
- Gợi ý sách phù hợp lứa tuổi, giúp tóm tắt nội dung hấp dẫn (không tiết lộ hết cái kết), hỗ trợ giải thích ý nghĩa sách, gợi ý cách viết cảm nhận hoặc tìm trích dẫn hay để Check-in AI Reading Passport - Hộ chiếu sách thông minh.`,
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'Robot AI chưa kịp suy nghĩ xong, em hãy thử gửi lại nhé!' });
        return;
      }

      res.json({ reply });
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // 5. AI PDF Book / Catalog Extractor (Admin-only protected route)
  app.post('/api/ai/parse-book-catalog-pdf', async (req: Request, res: Response) => {
    const adminSession = requireAdminAuth(req, res, 'admin');
    if (!adminSession) return;
    try {
      const rawBase64 = String(req.body?.pdfBase64 ?? '').trim();
      const fileName = String(req.body?.fileName ?? 'danh_muc_sach.pdf').slice(0, 180);
      const shelfTitle = String(req.body?.shelfTitle ?? 'Thư viện sách').slice(0, 120);

      if (!rawBase64) {
        res.status(400).json({ error: 'Vui lòng chọn tệp PDF cần trích xuất danh mục sách.' });
        return;
      }

      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
      if (cleanBase64.length > 24 * 1024 * 1024) {
        res.status(413).json({
          error: 'Tệp PDF quá lớn để AI trích xuất tự động (tối đa ~18MB). Bạn vẫn có thể tải trực tiếp dưới dạng 1 tệp sách PDF.',
        });
        return;
      }

      const ai = createGeminiClient();
      const response = await generateContentFastWithRetry(ai, {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: cleanBase64,
                },
              },
              {
                text: `Hãy đọc kỹ tệp PDF đính kèm ("${fileName}") dành cho "${shelfTitle}".
Nếu đây là DANH MỤC nhiều cuốn sách (ví dụ 01, 02, 03...), hãy trích xuất ĐẦY ĐỦ TẤT CẢ các đầu sách có trong tệp theo đúng thứ tự.
Nếu đây là 1 cuốn sách hoặc tài liệu đơn lẻ, hãy trích xuất thông tin của đúng 1 cuốn sách đó.

Với mỗi cuốn sách, trả về chính xác:
- title: Tên sách (bỏ số thứ tự 01., 02. ở đầu nếu có)
- author: Tên tác giả (nếu không ghi rõ thì ghi "Nhiều tác giả" hoặc "Đang cập nhật")
- publisher: Nhà xuất bản (ví dụ "NXB Kim Đồng", "NXB Trẻ", "Hồng Đức" — để chuỗi rỗng nếu không có)
- year: Năm xuất bản (chuỗi năm, ví dụ "2023")
- pages: Số trang (chuỗi, giữ nguyên dấu * nếu có như "192*", hoặc số trang ước tính nếu không ghi)
- genre: Thể loại ngắn gọn bằng tiếng Việt phù hợp với nội dung sách
- summary: Giữ NGUYÊN VĂN nội dung tóm tắt / giới thiệu có trong tệp PDF (không tự ý rút gọn hay viết lại khác đi; chỉ viết mô tả 2–3 câu nếu tệp gốc hoàn toàn không có phần tóm tắt).`,
              },
            ],
          },
        ],
        systemInstruction:
          'Bạn là thủ thư số chuyên đọc và số hóa danh mục sách PDF tiếng Việt cho thư viện trường học. Luôn trích xuất đầy đủ, chính xác từng đầu sách và trả về đúng JSON schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            books: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  author: { type: Type.STRING },
                  publisher: { type: Type.STRING },
                  year: { type: Type.STRING },
                  pages: { type: Type.STRING },
                  genre: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ['title', 'author', 'publisher', 'year', 'pages', 'genre', 'summary'],
              },
            },
          },
          required: ['books'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const rawBooks = Array.isArray(parsed.books) ? parsed.books : [];
      const books = rawBooks
        .map((item: Record<string, unknown>) => ({
          title: String(item.title ?? '').replace(/^\d+\.\s*/, '').trim(),
          author: String(item.author ?? '').trim() || 'Đang cập nhật',
          publisher: String(item.publisher ?? '').trim(),
          year: String(item.year ?? '').trim() || String(new Date().getFullYear()),
          pages: String(item.pages ?? '').trim(),
          genre: String(item.genre ?? '').trim() || 'Tài liệu thư viện',
          summary: String(item.summary ?? '').trim(),
        }))
        .filter((b: { title: string }) => b.title.length > 0);

      if (books.length === 0) {
        res.status(422).json({
          error: 'Chưa nhận diện được đầu sách nào trong tệp PDF này. Bạn có thể tải tệp lên theo chế độ 1 tệp PDF trực tiếp.',
        });
        return;
      }

      res.json({ books });
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // ==================== BOOK WORLD LIBRARY API (SERVER-PERSISTED BOOKS & MEDIA) ====================
  app.get('/api/library/books', (_req: Request, res: Response) => {
    ensureFreshLibraryBooksStore();
    res.json({ books: serializeLibraryBooksForClient(libraryBooksStore) });
  });

  app.get('/api/library/books/:id/content', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'any');
    if (!session) return;
    ensureFreshLibraryBooksStore();
    const bookId = String(req.params.id ?? '').trim();
    const book = libraryBooksStore.find((b) => b.id === bookId);
    if (!book) {
      res.status(404).json({ error: 'Không tìm thấy đầu sách.' });
      return;
    }
    const src = extractBookSourceMaterial(book, LIBRARY_MEDIA_DIR);
    const verifiedBank = src.hasSource ? bookQuestionBankStore.get(book.id, src.sourceHash) : null;
    res.json({
      bookId: book.id,
      title: book.title,
      author: book.author,
      sourceContent: book.sourceContent ?? '',
      contentUpdatedAt: book.contentUpdatedAt ?? null,
      fileName: book.fileName,
      fileUrl: book.fileUrl ?? null,
      hasSufficientContent: src.hasSource,
      sourceType: src.sourceType,
      verifiedBankSummary: verifiedBank
        ? {
            memoryPairs: verifiedBank.memoryPairs.length,
            clueChallenges: verifiedBank.clueChallenges.length,
            treasureQuestions: verifiedBank.treasureQuestions.length,
            audit: verifiedBank.audit,
          }
        : null,
    });
  });

  app.get('/api/library/media/:fileId', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId ?? '');
    if (!SAFE_MEDIA_FILENAME_REGEX.test(fileId)) {
      res.status(400).json({ error: 'Tên tệp không hợp lệ.' });
      return;
    }
    const ext = path.extname(fileId).toLowerCase();
    const contentType = MEDIA_EXT_TO_MIME[ext];
    if (!contentType) {
      res.status(403).json({ error: 'Định dạng tệp không được hỗ trợ.' });
      return;
    }
    const resolved = path.resolve(LIBRARY_MEDIA_DIR, fileId);
    if (!resolved.startsWith(LIBRARY_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Không tìm thấy tệp phương tiện.' });
      return;
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  app.post('/api/library/books/bulk', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshLibraryBooksStore();

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 500) {
      res.status(400).json({ error: 'Danh sách đầu sách gửi lên phải có từ 1 đến 500 cuốn.' });
      return;
    }

    const defaultShelfId = normalizeShelfId(req.body?.defaultShelfId);
    const overwriteExisting = req.body?.overwriteExisting !== false;
    const overrideShelf = req.body?.overrideShelf !== false;
    const sourceFileName = String(req.body?.fileName ?? '').trim().slice(0, 200);
    const sourceFileType = String(req.body?.fileType ?? 'catalog/excel').trim().slice(0, 100);
    const uploadedBy =
      String(req.body?.uploadedBy ?? '').trim().slice(0, 120) || `Admin (${session.email})`;

    let sharedFileUrl: string | undefined;
    let sharedFileSize = 0;
    let sharedFileMime = sourceFileType;
    if (typeof req.body?.sharedFileDataUrl === 'string' && req.body.sharedFileDataUrl.startsWith('data:')) {
      const savedShared = saveBase64MediaFile(req.body.sharedFileDataUrl, 'file');
      if (!savedShared) {
        res.status(400).json({ error: 'Tệp sách PDF đính kèm không hợp lệ hoặc vượt quá 25MB.' });
        return;
      }
      sharedFileUrl = savedShared.url;
      sharedFileSize = savedShared.size;
      sharedFileMime = savedShared.mime;
    }

    const existing = [...libraryBooksStore];
    const existingIndexById = new Map<string, number>();
    const existingIndexByKey = new Map<string, number>();
    const existingIndexByTitle = new Map<string, number>();
    existing.forEach((b, idx) => {
      existingIndexById.set(b.id, idx);
      const tKey = b.title.trim().toLowerCase();
      existingIndexByKey.set(`${tKey}::${b.author.trim().toLowerCase()}`, idx);
      if (!existingIndexByTitle.has(tKey)) existingIndexByTitle.set(tKey, idx);
    });

    const newEntries: ServerLibraryBook[] = [];
    const seenInBatch = new Set<string>();
    const obsoleteMediaUrls: (string | undefined)[] = [];
    const baseTime = Date.now();
    let updated = 0;
    let skippedDuplicates = 0;
    let coversImported = 0;

    for (let idx = 0; idx < rawItems.length; idx += 1) {
      const item = rawItems[idx] as Record<string, unknown>;
      const title = String(item?.title ?? '').trim().slice(0, 300);
      if (!title) continue;
      const author = String(item?.author ?? '').trim().slice(0, 200) || 'Nhiều tác giả';
      const titleKey = title.toLowerCase();
      const dedupKey = `${titleKey}::${author.toLowerCase()}`;
      if (seenInBatch.has(dedupKey)) {
        skippedDuplicates += 1;
        continue;
      }
      seenInBatch.add(dedupKey);

      const itemShelf = item?.shelfId ? normalizeShelfId(item.shelfId, defaultShelfId) : defaultShelfId;
      const shelfId = overrideShelf ? defaultShelfId : itemShelf;
      const publisher = String(item?.publisher ?? '').trim().slice(0, 200) || undefined;
      const year = String(item?.year ?? '').trim().slice(0, 20) || String(new Date().getFullYear());
      const pagesRaw = String(item?.pages ?? '').trim().slice(0, 40);
      const parsedPages = parseInt(pagesRaw, 10);
      const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 160;
      const genre = String(item?.genre ?? '').trim().slice(0, 120) || 'Danh mục thư viện';
      const rawSummary = String(item?.summary ?? '').trim().slice(0, 25000);
      const hasCustomSummary = rawSummary.length > 0;
      const rawSourceContent =
        typeof item?.sourceContent === 'string' ? item.sourceContent.trim().slice(0, 180000) : '';
      const summary =
        rawSummary ||
        `Đầu sách "${title}" của tác giả ${author}${publisher ? ` (${publisher})` : ''}.`;

      let resolvedCoverUrl: string | undefined;
      if (typeof item?.coverDataUrl === 'string' && item.coverDataUrl.startsWith('data:')) {
        const savedCover = saveBase64MediaFile(item.coverDataUrl, 'cover');
        if (savedCover) {
          resolvedCoverUrl = savedCover.url;
          coversImported += 1;
        }
      } else {
        const cleanUrl = sanitizePublicCoverUrl(item?.coverImageUrl);
        if (cleanUrl) {
          resolvedCoverUrl = cleanUrl;
          coversImported += 1;
        }
      }

      let resolvedFileUrl = sharedFileUrl;
      let resolvedFileSize = sharedFileSize;
      let resolvedFileMime = sharedFileMime;
      let resolvedFileName = String(item?.fileName ?? sourceFileName).trim().slice(0, 200);
      if (typeof item?.fileDataUrl === 'string' && item.fileDataUrl.startsWith('data:')) {
        const savedFile = saveBase64MediaFile(item.fileDataUrl, 'file');
        if (savedFile) {
          resolvedFileUrl = savedFile.url;
          resolvedFileSize = savedFile.size;
          resolvedFileMime = savedFile.mime;
        }
      }

      const itemId = typeof item?.id === 'string' && item.id.trim().length > 0 ? item.id.trim().slice(0, 120) : '';
      const existingIdx =
        (itemId ? existingIndexById.get(itemId) : undefined) ??
        existingIndexByKey.get(dedupKey) ??
        (overwriteExisting ? existingIndexByTitle.get(titleKey) : undefined);

      if (existingIdx !== undefined) {
        if (!overwriteExisting) {
          skippedDuplicates += 1;
          continue;
        }
        const prev = existing[existingIdx];
        if (resolvedCoverUrl && prev.coverImageUrl && prev.coverImageUrl !== resolvedCoverUrl) {
          obsoleteMediaUrls.push(prev.coverImageUrl);
        }
        if (resolvedFileUrl && prev.fileUrl && prev.fileUrl !== resolvedFileUrl) {
          obsoleteMediaUrls.push(prev.fileUrl);
        }
        if (rawSourceContent || resolvedFileUrl) {
          bookQuestionBankStore.delete(prev.id);
        }
        existing[existingIdx] = {
          ...prev,
          shelfIds: [shelfId],
          title,
          author: String(item?.author ?? '').trim().slice(0, 200) || prev.author,
          publisher: publisher ?? prev.publisher,
          genre: String(item?.genre ?? '').trim().slice(0, 120) || prev.genre,
          year: String(item?.year ?? '').trim().slice(0, 20) || prev.year,
          pages: pagesRaw ? pages : prev.pages,
          pagesLabel: pagesRaw || prev.pagesLabel,
          shortDesc: hasCustomSummary ? rawSummary : prev.shortDesc,
          fullSummary: hasCustomSummary ? rawSummary : prev.fullSummary,
          hasCustomSummary: hasCustomSummary || prev.hasCustomSummary,
          sourceContent: rawSourceContent || prev.sourceContent,
          contentUpdatedAt: rawSourceContent || resolvedFileUrl ? new Date().toISOString() : prev.contentUpdatedAt,
          cover: SERVER_SHELF_COVERS[shelfId],
          coverImageUrl: resolvedCoverUrl ?? prev.coverImageUrl,
          hasAttachedFile: Boolean(resolvedFileUrl || prev.hasAttachedFile),
          fileUrl: resolvedFileUrl ?? prev.fileUrl,
          fileName: resolvedFileName || prev.fileName,
          fileType: resolvedFileUrl ? resolvedFileMime : prev.fileType,
          fileSize: resolvedFileUrl ? resolvedFileSize : prev.fileSize,
          uploadedBy,
          uploadedAt: new Date().toISOString(),
        };
        updated += 1;
        continue;
      }

      const hasAttachedFile = Boolean(resolvedFileUrl);
      const id = itemId || `lib-${baseTime}-${idx}-${crypto.randomBytes(3).toString('hex')}`;
      newEntries.push({
        id,
        isUploaded: true,
        hasAttachedFile,
        fileUrl: resolvedFileUrl,
        shelfIds: [shelfId],
        title,
        author,
        publisher,
        genre,
        year,
        pages,
        pagesLabel: pagesRaw || undefined,
        ageGroup: 'Dành cho học sinh',
        shortDesc: summary,
        fullSummary: summary,
        hasCustomSummary,
        sourceContent: rawSourceContent || undefined,
        contentUpdatedAt: rawSourceContent || hasAttachedFile ? new Date().toISOString() : undefined,
        highlights: [
          ...(publisher ? [`Nhà xuất bản: ${publisher} (${year})`] : [`Năm xuất bản: ${year}`]),
          `Số trang: ${pagesRaw || pages} trang`,
          ...(resolvedFileName ? [`Nguồn tệp: ${resolvedFileName}`] : []),
        ],
        cover: SERVER_SHELF_COVERS[shelfId],
        coverImageUrl: resolvedCoverUrl,
        fileName: resolvedFileName,
        fileType: resolvedFileMime || 'catalog/excel',
        fileSize: resolvedFileSize,
        uploadedBy,
        uploadedAt: new Date().toISOString(),
      });
    }

    libraryBooksStore = [...newEntries, ...existing];
    saveLibraryBooksStore();
    cleanupUnreferencedMedia(obsoleteMediaUrls);

    res.json({
      books: serializeLibraryBooksForClient(libraryBooksStore),
      added: newEntries.length,
      updated,
      skippedDuplicates,
      coversImported,
    });
  });

  app.patch('/api/library/books/:id', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshLibraryBooksStore();

    const bookId = String(req.params.id ?? '').trim();
    const idx = libraryBooksStore.findIndex((b) => b.id === bookId);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy đầu sách cần cập nhật.' });
      return;
    }

    const current = libraryBooksStore[idx];
    const obsoleteMediaUrls: (string | undefined)[] = [];
    let nextShelfIds = current.shelfIds;
    let nextCover = current.cover;
    let nextCoverImageUrl = current.coverImageUrl;
    let nextSourceContent = current.sourceContent;
    let nextContentUpdatedAt = current.contentUpdatedAt;
    let nextFileUrl = current.fileUrl;
    let nextFileName = current.fileName;
    let nextFileType = current.fileType;
    let nextFileSize = current.fileSize;
    let nextHasAttachedFile = current.hasAttachedFile;
    let contentChanged = false;

    if (req.body?.shelfId !== undefined) {
      const requestedShelf = String(req.body.shelfId).trim();
      if (!VALID_SHELF_IDS.has(requestedShelf)) {
        res.status(400).json({ error: 'Danh mục tủ sách không hợp lệ.' });
        return;
      }
      nextShelfIds = [requestedShelf];
      nextCover = SERVER_SHELF_COVERS[requestedShelf];
    }

    if (typeof req.body?.coverDataUrl === 'string' && req.body.coverDataUrl.startsWith('data:')) {
      const savedCover = saveBase64MediaFile(req.body.coverDataUrl, 'cover');
      if (!savedCover) {
        res.status(400).json({ error: 'Ảnh bìa không hợp lệ hoặc vượt quá 5MB (chỉ hỗ trợ PNG/JPG/WebP/GIF).' });
        return;
      }
      if (current.coverImageUrl) obsoleteMediaUrls.push(current.coverImageUrl);
      nextCoverImageUrl = savedCover.url;
    }

    if (typeof req.body?.sourceContent === 'string') {
      nextSourceContent = req.body.sourceContent.trim().slice(0, 180000) || undefined;
      nextContentUpdatedAt = new Date().toISOString();
      contentChanged = true;
    }

    if (typeof req.body?.fileDataUrl === 'string' && req.body.fileDataUrl.startsWith('data:')) {
      const savedFile = saveBase64MediaFile(req.body.fileDataUrl, 'file');
      if (!savedFile) {
        res.status(400).json({
          error: 'Tệp tài liệu sách không hợp lệ hoặc vượt quá 25MB (chỉ hỗ trợ PDF hoặc TXT).',
        });
        return;
      }
      if (current.fileUrl) obsoleteMediaUrls.push(current.fileUrl);
      nextFileUrl = savedFile.url;
      nextFileSize = savedFile.size;
      nextFileType = savedFile.mime;
      nextFileName = String(req.body?.fileName ?? '').trim().slice(0, 200) || savedFile.fileId;
      nextHasAttachedFile = true;
      nextContentUpdatedAt = new Date().toISOString();
      contentChanged = true;
    }

    libraryBooksStore[idx] = {
      ...current,
      shelfIds: nextShelfIds,
      cover: nextCover,
      coverImageUrl: nextCoverImageUrl,
      sourceContent: nextSourceContent,
      contentUpdatedAt: nextContentUpdatedAt,
      fileUrl: nextFileUrl,
      fileName: nextFileName,
      fileType: nextFileType,
      fileSize: nextFileSize,
      hasAttachedFile: nextHasAttachedFile,
    };
    saveLibraryBooksStore();
    if (contentChanged) {
      bookQuestionBankStore.delete(bookId);
    }
    cleanupUnreferencedMedia(obsoleteMediaUrls);
    res.json({ books: serializeLibraryBooksForClient(libraryBooksStore) });
  });

  app.delete('/api/library/books/:id', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshLibraryBooksStore();

    const bookId = String(req.params.id ?? '').trim();
    const target = libraryBooksStore.find((b) => b.id === bookId);
    if (!target) {
      res.json({ books: serializeLibraryBooksForClient(libraryBooksStore) });
      return;
    }

    libraryBooksStore = libraryBooksStore.filter((b) => b.id !== bookId);
    saveLibraryBooksStore();
    bookQuestionBankStore.delete(bookId);
    cleanupUnreferencedMedia([target.coverImageUrl, target.fileUrl]);
    res.json({ books: serializeLibraryBooksForClient(libraryBooksStore) });
  });

  // ==================== BOOK-GROUNDED MINI GAME QUESTION BANK & QUALITY AUDIT API ====================
  app.post('/api/minigame/book-bank', async (req: Request, res: Response) => {
    ensureFreshLibraryBooksStore();
    const requestedBookId = String(req.body?.bookId ?? '').trim();
    const requestedTitle = String(req.body?.title ?? '').trim();
    const requestedAuthor = String(req.body?.author ?? '').trim();
    const forceRebuild = Boolean(req.body?.forceRebuild);

    if (forceRebuild) {
      const adminSession = verifyAdminBearer(req);
      if (!adminSession || adminSession.role !== 'admin') {
        res.status(403).json({ error: 'Chỉ Quản trị viên mới có thể yêu cầu kiểm định lại ngân hàng câu hỏi.' });
        return;
      }
    }

    let matchedBook: ServerLibraryBook | undefined;
    if (requestedBookId) {
      matchedBook = libraryBooksStore.find((b) => b.id === requestedBookId);
    }
    if (!matchedBook && requestedTitle) {
      const targetNorm = normalizeBookLookupKey(requestedTitle);
      matchedBook = libraryBooksStore.find((b) => normalizeBookLookupKey(b.title) === targetNorm);
    }

    const effectiveTitle = matchedBook?.title || requestedTitle;
    const effectiveAuthor = matchedBook?.author || requestedAuthor || 'Đang cập nhật';
    if (!effectiveTitle) {
      res.json({
        status: 'insufficient_data',
        message: INSUFFICIENT_BOOK_DATA_MESSAGE,
        reason: 'Vui lòng chọn một cuốn sách cụ thể để hệ thống tìm kiếm và đối chiếu nội dung.',
      });
      return;
    }

    const localSourceCheck = matchedBook
      ? extractBookSourceMaterial(matchedBook, LIBRARY_MEDIA_DIR)
      : null;

    if (!forceRebuild && !localSourceCheck?.hasSource) {
      const curatedBank = getCuratedMiniGameBank({
        bookId: matchedBook?.id || `curated_${normalizeBookLookupKey(effectiveTitle).replace(/\s+/g, '_')}`,
        title: effectiveTitle,
        author: effectiveAuthor,
        shelfId: (matchedBook?.shelfIds?.[0] as BookShelfId) || 'thieu-nhi',
      });
      if (curatedBank) {
        res.json({ status: 'ready', bank: curatedBank });
        return;
      }
    }

    try {
      const ai = createGeminiClient();
      let targetBook: EngineBookRecord | undefined =
        matchedBook && localSourceCheck?.hasSource ? matchedBook : undefined;

      // If no local PDF/TXT/sourceContent is attached, fetch authentic book content from the Internet!
      if (!targetBook) {
        const onlineBook = await retrieveBookContentFromWeb({
          ai,
          title: effectiveTitle,
          author: effectiveAuthor,
          cache: onlineBookCache,
        });

        if (onlineBook && onlineBook.extract.length >= 400) {
          const onlineId =
            matchedBook?.id ||
            `online_${crypto
              .createHash('sha1')
              .update(normalizeBookLookupKey(effectiveTitle))
              .digest('hex')
              .slice(0, 12)}`;
          targetBook = {
            id: onlineId,
            shelfIds: matchedBook?.shelfIds ?? ['thieu-nhi'],
            title: effectiveTitle,
            author: effectiveAuthor,
            genre: matchedBook?.genre ?? 'Dữ liệu trực tuyến',
            sourceContent: onlineBook.extract,
          };
        }
      }

      if (!targetBook) {
        res.json({
          status: 'insufficient_data',
          message: INSUFFICIENT_BOOK_DATA_MESSAGE,
          reason:
            localSourceCheck?.reason ||
            `Không tìm thấy đủ dữ liệu nội dung trực tuyến hoặc tài liệu đính kèm cho cuốn "${effectiveTitle}".`,
          bookId: matchedBook?.id,
          bookTitle: effectiveTitle,
        });
        return;
      }

      const result = await getOrBuildVerifiedBookQuestionBank({
        ai,
        book: targetBook,
        libraryMediaDir: LIBRARY_MEDIA_DIR,
        bankStore: bookQuestionBankStore,
        forceRebuild,
      });
      res.json(result);
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/minigame/evaluate-open', async (req: Request, res: Response) => {
    ensureFreshLibraryBooksStore();
    const bookId = String(req.body?.bookId ?? '').trim();
    const bookTitle = String(req.body?.bookTitle ?? '').trim();
    const bookAuthor = String(req.body?.bookAuthor ?? '').trim();
    const questionPrompt = String(req.body?.questionPrompt ?? '').trim().slice(0, 800);
    const citation = String(req.body?.citation ?? '').trim().slice(0, 500);
    const studentAnswer = String(req.body?.studentAnswer ?? '').trim().slice(0, 1500);
    const acceptedPerspectives = Array.isArray(req.body?.acceptedPerspectives)
      ? req.body.acceptedPerspectives.map(String).slice(0, 4)
      : [];
    const evidenceAnchors = Array.isArray(req.body?.evidenceAnchors)
      ? req.body.evidenceAnchors.map(String).slice(0, 4)
      : [];

    if (!questionPrompt || !studentAnswer) {
      res.status(400).json({ error: 'Vui lòng nhập câu trả lời vận dụng của em trước khi gửi.' });
      return;
    }

    let matchedBook: EngineBookRecord | undefined = libraryBooksStore.find((b) => b.id === bookId);
    if (!matchedBook && bookTitle) {
      const targetNorm = normalizeBookLookupKey(bookTitle);
      matchedBook = libraryBooksStore.find((b) => normalizeBookLookupKey(b.title) === targetNorm);
    }

    try {
      const ai = createGeminiClient();
      if (!matchedBook && bookTitle) {
        const onlineBook = await retrieveBookContentFromWeb({
          ai,
          title: bookTitle,
          author: bookAuthor || 'Đang cập nhật',
          cache: onlineBookCache,
        });
        if (onlineBook && onlineBook.extract.length >= 220) {
          matchedBook = {
            id: bookId || `online_${normalizeBookLookupKey(bookTitle)}`,
            shelfIds: ['thieu-nhi'],
            title: bookTitle,
            author: bookAuthor || 'Đang cập nhật',
            sourceContent: onlineBook.extract,
          };
        }
      }

      if (!matchedBook) {
        res.status(404).json({ error: 'Không tìm thấy tài liệu gốc của cuốn sách để đối chiếu.' });
        return;
      }

      const evaluation = await evaluateOpenApplicationAnswer({
        ai,
        book: matchedBook,
        libraryMediaDir: LIBRARY_MEDIA_DIR,
        questionPrompt,
        citation,
        acceptedPerspectives,
        evidenceAnchors,
        studentAnswer,
      });
      res.json(evaluation);
    } catch (error) {
      const { status, message } = getFriendlyError(error);
      res.status(status).json({ error: message });
    }
  });

  // ==================== STUDENT ROSTER & FILE BATCH ROUTES ====================
  app.get('/api/roster', (_req: Request, res: Response) => {
    ensureFreshRosterStore();
    res.json({
      hasUploadedRoster: rosterStore.hasUploadedRoster,
      roster: rosterStore.roster,
      batches: rosterStore.batches,
    });
  });

  app.post('/api/roster/import', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshRosterStore();

    const rawStudents = Array.isArray(req.body?.students) ? req.body.students : [];
    if (rawStudents.length === 0) {
      res.status(400).json({ error: 'Danh sách học sinh tải lên đang trống.' });
      return;
    }

    const fileName = String(req.body?.fileName ?? 'Danh_sach_hoc_sinh.xlsx').trim().slice(0, 180) || 'Danh_sach_hoc_sinh.xlsx';
    const replaceAll = Boolean(req.body?.replaceAll);
    const overwriteExisting = req.body?.overwriteExisting !== false;
    const nowIso = new Date().toISOString();
    const batchId = `batch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const baseRoster: ServerRosterStudent[] = replaceAll ? [] : [...rosterStore.roster];
    const baseBatches: ServerRosterBatch[] = replaceAll ? [] : [...rosterStore.batches];
    const indexById = new Map<string, number>();
    baseRoster.forEach((s, idx) => indexById.set(normalizeStudentCode(s.citizenId), idx));

    const seen = new Set<string>();
    const batchStudentIds: string[] = [];
    const newlyAdded: ServerRosterStudent[] = [];

    for (const raw of rawStudents.slice(0, 5000)) {
      const citizenId = normalizeStudentCode(raw?.citizenId);
      const fullName = String(raw?.fullName ?? '').trim().slice(0, 160);
      if (!citizenId || !fullName || seen.has(citizenId)) continue;
      seen.add(citizenId);
      batchStudentIds.push(citizenId);

      const className = String(raw?.className ?? 'FSC').trim().slice(0, 60) || 'FSC';
      const schoolYear = String(raw?.schoolYear ?? '').trim().slice(0, 40) || `${new Date().getFullYear()} – ${new Date().getFullYear() + 1}`;
      const gender = raw?.gender === 'female' ? 'female' : raw?.gender === 'male' ? 'male' : undefined;
      const nickname = typeof raw?.nickname === 'string' && raw.nickname.trim() ? raw.nickname.trim().slice(0, 80) : undefined;
      const favoriteGenre = typeof raw?.favoriteGenre === 'string' && raw.favoriteGenre.trim() ? raw.favoriteGenre.trim().slice(0, 140) : undefined;

      const record: ServerRosterStudent = {
        citizenId,
        fullName,
        className,
        schoolYear,
        gender,
        nickname,
        favoriteGenre,
        sourceBatchId: batchId,
        sourceFileName: fileName,
      };

      const existingIdx = indexById.get(citizenId);
      if (existingIdx === undefined) {
        newlyAdded.push(record);
      } else if (overwriteExisting) {
        baseRoster[existingIdx] = record;
      }
    }

    if (batchStudentIds.length === 0) {
      res.status(400).json({ error: 'Không tìm thấy dòng học sinh hợp lệ nào trong file.' });
      return;
    }

    const newBatch: ServerRosterBatch = {
      id: batchId,
      fileName,
      uploadedAt: nowIso,
      uploadedBy: session.email,
      studentCount: batchStudentIds.length,
      studentIds: batchStudentIds,
    };

    rosterStore = {
      hasUploadedRoster: true,
      roster: [...newlyAdded, ...baseRoster],
      batches: [newBatch, ...baseBatches],
    };
    saveRosterStore();

    res.json({
      hasUploadedRoster: rosterStore.hasUploadedRoster,
      roster: rosterStore.roster,
      batches: rosterStore.batches,
      batch: newBatch,
    });
  });

  app.post('/api/roster/student', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshRosterStore();

    const citizenId = normalizeStudentCode(req.body?.citizenId);
    const fullName = String(req.body?.fullName ?? '').trim().slice(0, 160);
    if (!citizenId || !fullName) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ Mã HS và Họ và tên.' });
      return;
    }

    const className = String(req.body?.className ?? 'FSC').trim().slice(0, 60) || 'FSC';
    const schoolYear = String(req.body?.schoolYear ?? '').trim().slice(0, 40) || `${new Date().getFullYear()} – ${new Date().getFullYear() + 1}`;
    const nextRoster = rosterStore.roster.filter((s) => normalizeStudentCode(s.citizenId) !== citizenId);
    nextRoster.unshift({
      citizenId,
      fullName,
      className,
      schoolYear,
      sourceFileName: 'Thêm thủ công',
    });

    rosterStore = {
      ...rosterStore,
      hasUploadedRoster: true,
      roster: nextRoster,
    };
    saveRosterStore();
    res.json(rosterStore);
  });

  app.delete('/api/roster/batches/:batchId', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshRosterStore();

    const batchId = String(req.params.batchId ?? '').trim();
    const targetBatch = rosterStore.batches.find((b) => b.id === batchId);
    if (!targetBatch) {
      res.json(rosterStore);
      return;
    }

    const nextBatches = rosterStore.batches.filter((b) => b.id !== batchId);
    const nextRoster = rosterStore.roster.filter((s) => s.sourceBatchId !== batchId);
    rosterStore = {
      hasUploadedRoster: nextBatches.length > 0 || nextRoster.length > 0,
      roster: nextRoster,
      batches: nextBatches,
    };
    saveRosterStore();
    res.json(rosterStore);
  });

  app.delete('/api/roster/students/:citizenId', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshRosterStore();

    const targetId = normalizeStudentCode(req.params.citizenId);
    const nextRoster = rosterStore.roster.filter((s) => normalizeStudentCode(s.citizenId) !== targetId);
    const nextBatches = rosterStore.batches.map((b) => {
      const filteredIds = b.studentIds.filter((id) => normalizeStudentCode(id) !== targetId);
      return { ...b, studentIds: filteredIds, studentCount: filteredIds.length };
    });
    rosterStore = {
      ...rosterStore,
      roster: nextRoster,
      batches: nextBatches,
    };
    saveRosterStore();
    res.json(rosterStore);
  });

  // ==================== BOOK SUBMISSIONS & ADMIN APPROVAL ROUTES ====================
  app.get('/api/books', (_req: Request, res: Response) => {
    ensureFreshBooksStore();
    res.json({ books: booksStore });
  });

  app.post('/api/books/submit', (req: Request, res: Response) => {
    ensureFreshBooksStore();
    const body = req.body ?? {};
    const citizenId = normalizeStudentCode(body.citizenId);
    const title = String(body.title ?? '').trim().slice(0, 260);
    if (!citizenId || !title) {
      res.status(400).json({ error: 'Thiếu thông tin mã học sinh hoặc tên sách.' });
      return;
    }

    const rawMood = String(body.moodId ?? 'loved').trim();
    const moodId = (VALID_MOOD_IDS.has(rawMood) ? rawMood : 'loved') as ServerBookRecord['moodId'];
    const clampRating = (val: unknown) => Math.max(1, Math.min(5, Math.round(Number(val) || 5)));
    const clampScore = (val: unknown) => Math.max(0, Math.min(100, Math.round(Number(val) || 0)));

    const id =
      typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.id.trim())
        ? body.id.trim()
        : `bk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const record: ServerBookRecord = {
      id,
      citizenId,
      citizenName: String(body.citizenName ?? '').trim().slice(0, 160) || undefined,
      citizenClass: String(body.citizenClass ?? '').trim().slice(0, 60) || undefined,
      title,
      author: String(body.author ?? 'Đang cập nhật').trim().slice(0, 200) || 'Đang cập nhật',
      moodId,
      moodScore: clampRating(body.moodScore),
      contentRating: clampRating(body.contentRating),
      engagingRating: clampRating(body.engagingRating),
      valueRating: clampRating(body.valueRating),
      favoriteQuote: String(body.favoriteQuote ?? '').trim().slice(0, 1200),
      reflection: String(body.reflection ?? '').trim().slice(0, 3000),
      quizScorePercent: clampScore(body.quizScorePercent),
      keywordSolved: Boolean(body.keywordSolved),
      aiFeedbackTitle: String(body.aiFeedbackTitle ?? 'Đã hoàn thành thử thách AI').trim().slice(0, 240),
      aiEncouragement: String(body.aiEncouragement ?? '').trim().slice(0, 1000),
      aiStampTitle: 'CHỜ ADMIN PHÊ DUYỆT',
      completedAt:
        typeof body.completedAt === 'string' && !Number.isNaN(Date.parse(body.completedAt))
          ? body.completedAt
          : new Date().toISOString(),
      // ALWAYS force pending server-side so students cannot self-approve
      approvalStatus: 'pending',
    };

    const existingIdx = booksStore.findIndex((b) => b.id === id);
    if (existingIdx === -1) {
      booksStore = [record, ...booksStore].slice(0, 5000);
      saveBooksStore();
    }

    res.json({ book: record, books: booksStore });
  });

  app.patch('/api/books/:id/review', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshBooksStore();

    const bookId = String(req.params.id ?? '').trim();
    const decision = String(req.body?.decision ?? '').trim();
    if (decision !== 'approved' && decision !== 'rejected' && decision !== 'pending') {
      res.status(400).json({ error: 'Trạng thái phê duyệt không hợp lệ.' });
      return;
    }

    const reviewNote = String(req.body?.reviewNote ?? '').trim().slice(0, 400);
    const idx = booksStore.findIndex((b) => b.id === bookId);
    if (idx === -1) {
      // Allow upserting a locally-submitted book if Admin reviews a legacy browser-local book
      const fallbackBook = req.body?.book;
      if (fallbackBook && typeof fallbackBook === 'object' && fallbackBook.citizenId && fallbackBook.title) {
        const rawMood = String(fallbackBook.moodId ?? 'loved').trim();
        const moodId = (VALID_MOOD_IDS.has(rawMood) ? rawMood : 'loved') as ServerBookRecord['moodId'];
        const created: ServerBookRecord = {
          id: bookId,
          citizenId: normalizeStudentCode(fallbackBook.citizenId),
          citizenName: String(fallbackBook.citizenName ?? '').trim().slice(0, 160) || undefined,
          citizenClass: String(fallbackBook.citizenClass ?? '').trim().slice(0, 60) || undefined,
          title: String(fallbackBook.title).trim().slice(0, 260),
          author: String(fallbackBook.author ?? 'Đang cập nhật').trim().slice(0, 200),
          moodId,
          moodScore: Math.max(1, Math.min(5, Number(fallbackBook.moodScore) || 5)),
          contentRating: Math.max(1, Math.min(5, Number(fallbackBook.contentRating) || 5)),
          engagingRating: Math.max(1, Math.min(5, Number(fallbackBook.engagingRating) || 5)),
          valueRating: Math.max(1, Math.min(5, Number(fallbackBook.valueRating) || 5)),
          favoriteQuote: String(fallbackBook.favoriteQuote ?? '').trim().slice(0, 1200),
          reflection: String(fallbackBook.reflection ?? '').trim().slice(0, 3000),
          quizScorePercent: Math.max(0, Math.min(100, Math.round(Number(fallbackBook.quizScorePercent) || 0))),
          keywordSolved: Boolean(fallbackBook.keywordSolved),
          aiFeedbackTitle: String(fallbackBook.aiFeedbackTitle ?? '').trim().slice(0, 240),
          aiEncouragement: String(fallbackBook.aiEncouragement ?? '').trim().slice(0, 1000),
          aiStampTitle:
            decision === 'approved'
              ? 'ĐÃ PHÊ DUYỆT ĐỌC HIỂU'
              : decision === 'rejected'
                ? 'CHƯA ĐƯỢC DUYỆT'
                : 'CHỜ ADMIN PHÊ DUYỆT',
          completedAt: fallbackBook.completedAt || new Date().toISOString(),
          approvalStatus: decision,
          reviewedAt: new Date().toISOString(),
          reviewedBy: session.email,
          reviewNote: reviewNote || undefined,
        };
        booksStore = [created, ...booksStore];
        saveBooksStore();
        res.json({ book: created, books: booksStore });
        return;
      }
      res.status(404).json({ error: 'Không tìm thấy bản ghi sách cần phê duyệt.' });
      return;
    }

    const updated: ServerBookRecord = {
      ...booksStore[idx],
      approvalStatus: decision,
      aiStampTitle:
        decision === 'approved'
          ? 'ĐÃ PHÊ DUYỆT ĐỌC HIỂU'
          : decision === 'rejected'
            ? 'CHƯA ĐƯỢC DUYỆT'
            : 'CHỜ ADMIN PHÊ DUYỆT',
      reviewedAt: new Date().toISOString(),
      reviewedBy: session.email,
      reviewNote: reviewNote || undefined,
    };
    booksStore[idx] = updated;
    saveBooksStore();
    res.json({ book: updated, books: booksStore });
  });

  app.post('/api/books/approve-all', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshBooksStore();

    const nowIso = new Date().toISOString();
    let approvedCount = 0;
    booksStore = booksStore.map((b) => {
      if (b.approvalStatus === 'pending') {
        approvedCount += 1;
        return {
          ...b,
          approvalStatus: 'approved' as const,
          aiStampTitle: 'ĐÃ PHÊ DUYỆT ĐỌC HIỂU',
          reviewedAt: nowIso,
          reviewedBy: session.email,
        };
      }
      return b;
    });
    if (approvedCount > 0) saveBooksStore();
    res.json({ approvedCount, books: booksStore });
  });

  app.delete('/api/books/:id', (req: Request, res: Response) => {
    const session = requireAdminAuth(req, res, 'admin');
    if (!session) return;
    ensureFreshBooksStore();

    const bookId = String(req.params.id ?? '').trim();
    booksStore = booksStore.filter((b) => b.id !== bookId);
    saveBooksStore();
    res.json({ books: booksStore });
  });

  const distIndexFile = path.resolve(__dirname, 'dist', 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexFile));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith(`${path.sep}index.html`)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith(`${path.sep}manifest.json`)) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Reading Passport server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
