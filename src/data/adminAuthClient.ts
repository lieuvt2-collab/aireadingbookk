import {
  formatSupabaseError,
  getSupabaseClient,
  isSupabaseConfigured,
  requireSupabaseClient,
} from './supabaseClient';

const STATIC_ADMIN_EMAILS_KEY = 'hcds_static_admin_emails_v1';
const STATIC_VIEWER_EMAILS_KEY = 'hcds_static_viewer_emails_v1';
const DEFAULT_PRIMARY_ADMINS = ['trangtnh2@fe.edu.vn', 'lieuvo532106@gmail.com'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SupabaseAdminRoleRow {
  email: string;
  role: 'admin' | 'viewer';
  is_primary: boolean;
  created_at?: string;
}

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

function normalizeEmailList(emails: unknown[]): string[] {
  return Array.from(
    new Set(
      emails
        .map((item) => String(item ?? '').trim().toLowerCase())
        .filter((e) => EMAIL_REGEX.test(e))
    )
  );
}

function readLocalAdminEmails(): string[] {
  try {
    const raw = window.localStorage.getItem(STATIC_ADMIN_EMAILS_KEY);
    if (!raw) return [...DEFAULT_PRIMARY_ADMINS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_PRIMARY_ADMINS];
    return Array.from(new Set([...DEFAULT_PRIMARY_ADMINS, ...normalizeEmailList(parsed)]));
  } catch {
    return [...DEFAULT_PRIMARY_ADMINS];
  }
}

function readLocalViewerEmails(adminEmails: string[]): string[] {
  try {
    const raw = window.localStorage.getItem(STATIC_VIEWER_EMAILS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const adminSet = new Set(adminEmails);
    return normalizeEmailList(parsed).filter((e) => !adminSet.has(e));
  } catch {
    return [];
  }
}

function saveLocalRoleLists(adminEmails: string[], viewerEmails: string[]): {
  adminEmails: string[];
  viewerEmails: string[];
} {
  const uniqueAdmins = Array.from(
    new Set([...DEFAULT_PRIMARY_ADMINS, ...normalizeEmailList(adminEmails)])
  );
  const adminSet = new Set(uniqueAdmins);
  const uniqueViewers = normalizeEmailList(viewerEmails).filter((e) => !adminSet.has(e));
  try {
    window.localStorage.setItem(STATIC_ADMIN_EMAILS_KEY, JSON.stringify(uniqueAdmins));
    window.localStorage.setItem(STATIC_VIEWER_EMAILS_KEY, JSON.stringify(uniqueViewers));
  } catch {
    // ignore storage quota failure
  }
  return { adminEmails: uniqueAdmins, viewerEmails: uniqueViewers };
}

export function extractEmailFromAdminToken(tokenOrEmail: string | null | undefined): string | null {
  if (!tokenOrEmail) return null;
  const trimmed = tokenOrEmail.trim().toLowerCase();
  if (trimmed.startsWith('supabase-admin:')) {
    const email = trimmed.slice('supabase-admin:'.length).trim();
    return EMAIL_REGEX.test(email) ? email : null;
  }
  if (trimmed.startsWith('static-admin:')) {
    const email = trimmed.slice('static-admin:'.length).trim();
    return EMAIL_REGEX.test(email) ? email : null;
  }
  return EMAIL_REGEX.test(trimmed) ? trimmed : null;
}

function buildRoleLists(rows: SupabaseAdminRoleRow[]): {
  adminEmails: string[];
  viewerEmails: string[];
  primarySet: Set<string>;
  rowsByEmail: Map<string, SupabaseAdminRoleRow>;
} {
  const rowsByEmail = new Map<string, SupabaseAdminRoleRow>();
  const adminEmails: string[] = [];
  const viewerEmails: string[] = [];
  const primarySet = new Set<string>();

  for (const row of rows) {
    const email = String(row.email ?? '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) continue;
    const role: 'admin' | 'viewer' = row.role === 'viewer' ? 'viewer' : 'admin';
    const isPrimary = Boolean(row.is_primary) || email === DEFAULT_PRIMARY_ADMINS[0];
    const cleanRow: SupabaseAdminRoleRow = {
      email,
      role,
      is_primary: isPrimary,
      created_at: row.created_at,
    };
    rowsByEmail.set(email, cleanRow);
    if (isPrimary) primarySet.add(email);
    if (role === 'admin') {
      if (!adminEmails.includes(email)) adminEmails.push(email);
    } else if (!viewerEmails.includes(email)) {
      viewerEmails.push(email);
    }
  }

  return { adminEmails, viewerEmails, primarySet, rowsByEmail };
}

async function fetchRolesFromSupabase(): Promise<SupabaseAdminRoleRow[]> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from('admin_roles')
    .select('email, role, is_primary, created_at')
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: true });

  if (error) {
    throw new AdminAuthError(
      formatSupabaseError(error, 'Không thể tải danh sách phân quyền Admin từ Supabase.')
    );
  }

  const rows = Array.isArray(data) ? (data as SupabaseAdminRoleRow[]) : [];
  if (rows.length > 0) {
    return rows;
  }

  // Bootstrap default primary admins if table was created empty without seed rows
  const seedRows: SupabaseAdminRoleRow[] = DEFAULT_PRIMARY_ADMINS.map((email, idx) => ({
    email,
    role: 'admin',
    is_primary: idx === 0,
  }));
  const { error: seedError } = await supabase
    .from('admin_roles')
    .upsert(seedRows, { onConflict: 'email', ignoreDuplicates: true });

  if (seedError) {
    throw new AdminAuthError(
      formatSupabaseError(seedError, 'Không thể khởi tạo danh sách Admin mặc định trên Supabase.')
    );
  }

  const { data: seededData, error: reloadErr } = await supabase
    .from('admin_roles')
    .select('email, role, is_primary, created_at')
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: true });

  if (reloadErr) {
    return seedRows;
  }
  return Array.isArray(seededData) && seededData.length > 0
    ? (seededData as SupabaseAdminRoleRow[])
    : seedRows;
}

export async function loginAdminWithGmail(rawEmail: string): Promise<AdminAuthResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new AdminAuthError('Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).');
  }

  if (isSupabaseConfigured()) {
    const rows = await fetchRolesFromSupabase();
    const { adminEmails, viewerEmails, rowsByEmail } = buildRoleLists(rows);
    const matched = rowsByEmail.get(email);

    if (!matched) {
      throw new AdminAuthError(
        `Gmail "${email}" chưa được đăng ký Quản trị viên. Vui lòng chuyển sang mục "Đăng ký Gmail" để đăng ký và vào ngay.`,
        true
      );
    }

    return {
      token: `supabase-admin:${email}`,
      email,
      role: matched.role,
      isPrimary: matched.is_primary,
      configuredViaEnv: true,
      adminEmails,
      viewerEmails,
    };
  }

  // Fallback when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not yet configured
  const staticAdmins = readLocalAdminEmails();
  const staticViewers = readLocalViewerEmails(staticAdmins);
  const isAdmin = staticAdmins.includes(email);
  const isViewer = staticViewers.includes(email);

  if (!isAdmin && !isViewer) {
    throw new AdminAuthError(
      `Gmail "${email}" chưa được đăng ký Quản trị viên. Vui lòng chuyển sang mục "Đăng ký Gmail" để đăng ký và vào ngay.`,
      true
    );
  }

  return {
    token: `static-admin:${email}`,
    email,
    role: isAdmin ? 'admin' : 'viewer',
    isPrimary: email === staticAdmins[0],
    configuredViaEnv: false,
    adminEmails: staticAdmins,
    viewerEmails: staticViewers,
  };
}

export async function registerAdminWithGmail(rawEmail: string): Promise<AdminAuthResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new AdminAuthError('Vui lòng nhập địa chỉ Gmail hợp lệ (ví dụ: tenban@gmail.com).');
  }

  if (isSupabaseConfigured()) {
    const supabase = requireSupabaseClient();
    const currentRows = await fetchRolesFromSupabase();
    const current = buildRoleLists(currentRows);
    const existing = current.rowsByEmail.get(email);

    if (existing) {
      return {
        token: `supabase-admin:${email}`,
        email,
        role: existing.role,
        isPrimary: existing.is_primary,
        configuredViaEnv: true,
        adminEmails: current.adminEmails,
        viewerEmails: current.viewerEmails,
        registered: true,
        alreadyRegistered: true,
      };
    }

    const { error: insertErr } = await supabase.from('admin_roles').insert({
      email,
      role: 'admin',
      is_primary: false,
    });

    if (insertErr) {
      throw new AdminAuthError(
        formatSupabaseError(insertErr, 'Không thể đăng ký Gmail quản trị trên Supabase.')
      );
    }

    const updatedRows = await fetchRolesFromSupabase();
    const updated = buildRoleLists(updatedRows);

    return {
      token: `supabase-admin:${email}`,
      email,
      role: 'admin',
      isPrimary: false,
      configuredViaEnv: true,
      adminEmails: updated.adminEmails,
      viewerEmails: updated.viewerEmails,
      registered: true,
      alreadyRegistered: false,
    };
  }

  const existingAdmins = readLocalAdminEmails();
  const existingViewers = readLocalViewerEmails(existingAdmins);
  const alreadyRegistered = existingAdmins.includes(email);
  const saved = saveLocalRoleLists([...existingAdmins, email], existingViewers);

  return {
    token: `static-admin:${email}`,
    email,
    role: 'admin',
    isPrimary: email === saved.adminEmails[0],
    configuredViaEnv: false,
    adminEmails: saved.adminEmails,
    viewerEmails: saved.viewerEmails,
    registered: true,
    alreadyRegistered,
  };
}

export async function verifyAdminSessionInSupabase(
  tokenOrEmail: string
): Promise<AdminAuthResult | null> {
  const email = extractEmailFromAdminToken(tokenOrEmail);
  if (!email) return null;

  const supabase = getSupabaseClient();
  if (!supabase) {
    const admins = readLocalAdminEmails();
    const viewers = readLocalViewerEmails(admins);
    if (!admins.includes(email) && !viewers.includes(email)) return null;
    return {
      token: `static-admin:${email}`,
      email,
      role: admins.includes(email) ? 'admin' : 'viewer',
      isPrimary: email === admins[0],
      configuredViaEnv: false,
      adminEmails: admins,
      viewerEmails: viewers,
    };
  }

  const rows = await fetchRolesFromSupabase();
  const { adminEmails, viewerEmails, rowsByEmail } = buildRoleLists(rows);
  const matched = rowsByEmail.get(email);
  if (!matched) return null;

  return {
    token: `supabase-admin:${email}`,
    email,
    role: matched.role,
    isPrimary: matched.is_primary,
    configuredViaEnv: true,
    adminEmails,
    viewerEmails,
  };
}

export async function updateAdminRolesInSupabase(
  nextAdminsInput: string[],
  nextViewersInput: string[]
): Promise<{ adminEmails: string[]; viewerEmails: string[] }> {
  const cleanedAdmins = normalizeEmailList(nextAdminsInput);
  const finalAdmins =
    cleanedAdmins.length > 0 ? cleanedAdmins : [...DEFAULT_PRIMARY_ADMINS];
  const adminSet = new Set(finalAdmins);
  const finalViewers = normalizeEmailList(nextViewersInput).filter((e) => !adminSet.has(e));

  if (!isSupabaseConfigured()) {
    return saveLocalRoleLists(finalAdmins, finalViewers);
  }

  const supabase = requireSupabaseClient();
  const currentRows = await fetchRolesFromSupabase();
  const current = buildRoleLists(currentRows);

  // Preserve primary admins so root admin access is never accidentally locked out
  for (const primaryEmail of current.primarySet) {
    if (!finalAdmins.includes(primaryEmail)) {
      finalAdmins.unshift(primaryEmail);
      adminSet.add(primaryEmail);
    }
  }
  const safeViewers = finalViewers.filter((e) => !adminSet.has(e));

  const upsertPayload: SupabaseAdminRoleRow[] = [
    ...finalAdmins.map((email) => ({
      email,
      role: 'admin' as const,
      is_primary: current.primarySet.has(email) || email === DEFAULT_PRIMARY_ADMINS[0],
    })),
    ...safeViewers.map((email) => ({
      email,
      role: 'viewer' as const,
      is_primary: false,
    })),
  ];

  const { error: upsertErr } = await supabase
    .from('admin_roles')
    .upsert(upsertPayload, { onConflict: 'email' });

  if (upsertErr) {
    throw new AdminAuthError(
      formatSupabaseError(upsertErr, 'Không thể cập nhật phân quyền trên Supabase.')
    );
  }

  const desiredSet = new Set([...finalAdmins, ...safeViewers]);
  const emailsToDelete = currentRows
    .map((r) => r.email.trim().toLowerCase())
    .filter((e) => e && !desiredSet.has(e) && !current.primarySet.has(e));

  if (emailsToDelete.length > 0) {
    const { error: deleteErr } = await supabase
      .from('admin_roles')
      .delete()
      .in('email', emailsToDelete);
    if (deleteErr) {
      throw new AdminAuthError(
        formatSupabaseError(deleteErr, 'Không thể xóa quyền email cũ trên Supabase.')
      );
    }
  }

  const refreshed = buildRoleLists(await fetchRolesFromSupabase());
  return {
    adminEmails: refreshed.adminEmails,
    viewerEmails: refreshed.viewerEmails,
  };
}
