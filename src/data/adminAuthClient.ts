const STATIC_ADMIN_EMAILS_KEY = 'hcds_static_admin_emails_v1';
const DEFAULT_STATIC_ADMINS = ['trangtnh2@fe.edu.vn', 'lieuvo532106@gmail.com'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AdminAuthResult {
  token: string;
  email: string;
  role: 'admin' | 'viewer';
  isPrimary: boolean;
  configuredViaEnv: boolean;
  adminEmails: string[];
  viewerEmails: string[];
  registered?: boolean;
  alreadyRegistered?: boolean;
}

export class AdminAuthError extends Error {
  readonly notRegistered: boolean;

  constructor(message: string, notRegistered = false) {
    super(message);
    this.name = 'AdminAuthError';
    this.notRegistered = notRegistered;
  }
}

function readStaticAdminEmails(): string[] {
  try {
    const raw = window.localStorage.getItem(STATIC_ADMIN_EMAILS_KEY);
    if (!raw) return [...DEFAULT_STATIC_ADMINS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_STATIC_ADMINS];
    const cleaned = parsed
      .map((item) => String(item ?? '').trim().toLowerCase())
      .filter((e) => EMAIL_REGEX.test(e));
    return Array.from(new Set([...DEFAULT_STATIC_ADMINS, ...cleaned]));
  } catch {
    return [...DEFAULT_STATIC_ADMINS];
  }
}

function saveStaticAdminEmails(emails: string[]): string[] {
  const unique = Array.from(
    new Set(
      emails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => EMAIL_REGEX.test(e))
    )
  );
  try {
    window.localStorage.setItem(STATIC_ADMIN_EMAILS_KEY, JSON.stringify(unique));
  } catch {
    // ignore storage quota failure
  }
  return unique;
}

function isJsonResponse(res: Response): boolean {
  const contentType = res.headers.get('content-type') ?? '';
  return contentType.toLowerCase().includes('application/json');
}

export async function loginAdminWithGmail(rawEmail: string): Promise<AdminAuthResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new AdminAuthError('Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).');
  }

  try {
    const res = await fetch('/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    if (isJsonResponse(res)) {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new AdminAuthError(
          data.error || 'Gmail chưa được đăng ký Quản trị viên.',
          data.code === 'EMAIL_NOT_REGISTERED' || res.status === 401
        );
      }
      return {
        token: String(data.token ?? ''),
        email: String(data.email ?? email),
        role: data.role === 'viewer' ? 'viewer' : 'admin',
        isPrimary: Boolean(data.isPrimary),
        configuredViaEnv: Boolean(data.configuredViaEnv),
        adminEmails: Array.isArray(data.adminEmails) ? data.adminEmails : [email],
        viewerEmails: Array.isArray(data.viewerEmails) ? data.viewerEmails : [],
      };
    }
  } catch (err) {
    if (err instanceof AdminAuthError) throw err;
    // Backend unavailable (e.g., static Vercel deployment without Express server) — use local static allowlist below
  }

  const staticAdmins = readStaticAdminEmails();
  if (!staticAdmins.includes(email)) {
    throw new AdminAuthError(
      `Gmail "${email}" chưa được đăng ký Quản trị viên. Vui lòng chuyển sang mục "Đăng ký Gmail" để đăng ký và vào ngay.`,
      true
    );
  }

  return {
    token: `static-admin:${email}`,
    email,
    role: 'admin',
    isPrimary: email === staticAdmins[0],
    configuredViaEnv: false,
    adminEmails: staticAdmins,
    viewerEmails: [],
  };
}

export async function registerAdminWithGmail(rawEmail: string): Promise<AdminAuthResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new AdminAuthError('Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).');
  }

  try {
    const res = await fetch('/api/admin/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    if (isJsonResponse(res)) {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new AdminAuthError(data.error || 'Không thể đăng ký Gmail quản trị. Vui lòng thử lại.');
      }
      return {
        token: String(data.token ?? ''),
        email: String(data.email ?? email),
        role: data.role === 'viewer' ? 'viewer' : 'admin',
        isPrimary: Boolean(data.isPrimary),
        configuredViaEnv: Boolean(data.configuredViaEnv),
        adminEmails: Array.isArray(data.adminEmails) ? data.adminEmails : [email],
        viewerEmails: Array.isArray(data.viewerEmails) ? data.viewerEmails : [],
        registered: true,
        alreadyRegistered: Boolean(data.alreadyRegistered),
      };
    }
  } catch (err) {
    if (err instanceof AdminAuthError) throw err;
    // Backend unavailable (static hosting fallback) — register directly in localStorage
  }

  const existing = readStaticAdminEmails();
  const alreadyRegistered = existing.includes(email);
  const nextAdmins = saveStaticAdminEmails([...existing, email]);

  return {
    token: `static-admin:${email}`,
    email,
    role: 'admin',
    isPrimary: email === nextAdmins[0],
    configuredViaEnv: false,
    adminEmails: nextAdmins,
    viewerEmails: [],
    registered: true,
    alreadyRegistered,
  };
}
