import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function readSupabaseConfig(): { url: string; anonKey: string } {
  const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readSupabaseConfig();
  return /^https?:\/\//i.test(url) && anonKey.length > 0;
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = readSupabaseConfig();
  if (!/^https?:\/\//i.test(url) || !anonKey) {
    return null;
  }
  const key = `${url}::${anonKey}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigKey = key;
  }
  return cachedClient;
}

export function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Chưa cấu hình kết nối Supabase. Vui lòng thiết lập biến môi trường VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.'
    );
  }
  return client;
}

export function formatSupabaseError(error: unknown, fallbackMessage: string): string {
  if (!error || typeof error !== 'object') return fallbackMessage;
  const errObj = error as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(errObj.code ?? '');
  const message = String(errObj.message ?? '').trim();

  if (code === '42P01' || code === 'PGRST205') {
    return 'Bảng dữ liệu trên Supabase chưa được tạo. Vui lòng chạy câu lệnh SQL khởi tạo bảng trên Supabase SQL Editor.';
  }
  if (code === '42501' || /row-level security/i.test(message)) {
    return 'Supabase RLS đang chặn thao tác. Vui lòng kiểm tra lại các Policy trong câu lệnh SQL Supabase.';
  }
  if (/failed to fetch|network/i.test(message)) {
    return 'Không thể kết nối đến Supabase. Vui lòng kiểm tra VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY và mạng Internet.';
  }
  return message ? `${fallbackMessage} (${message})` : fallbackMessage;
}
