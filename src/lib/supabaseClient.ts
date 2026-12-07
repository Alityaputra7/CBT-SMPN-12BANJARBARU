import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Official active Supabase project (public browser URL + publishable key)
export const ACTIVE_SUPABASE_PROJECT_REF = 'vtmpnpdrzwnjwtlbxqyc';
export const SUPABASE_URL = 'https://vtmpnpdrzwnjwtlbxqyc.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_nZBbvYFN3bcXlvF_8Xw-3g_L9IC-yvC';

const SUPABASE_PROJECT_MARKER_KEY = 'cbt_active_supabase_project_ref';

function clearLegacyProjectBrowserCache(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prevRef = window.localStorage.getItem(SUPABASE_PROJECT_MARKER_KEY);
    if (prevRef !== ACTIVE_SUPABASE_PROJECT_REF) {
      window.localStorage.removeItem('cbt_supabase_cache_schedules_v1');
      window.localStorage.removeItem('cbt_supabase_cache_questions_v1');
      window.localStorage.removeItem('cbt_supabase_cache_questions_student_v1');
      window.localStorage.setItem(SUPABASE_PROJECT_MARKER_KEY, ACTIVE_SUPABASE_PROJECT_REF);
    }
  } catch {
    // Ignore storage access errors safely
  }
}

clearLegacyProjectBrowserCache();

function sanitizeSupabaseOriginUrl(value: string): string | null {
  if (!value || value.includes('YOUR_PROJECT_REF')) return null;
  const trimmed = value.trim();
  const withScheme =
    !/^https?:\/\//i.test(trimmed) && trimmed.includes('.supabase.co')
      ? `https://${trimmed}`
      : trimmed;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    // Always extract ONLY protocol + hostname (+ port if any), stripping /rest/v1, query, or trailing slash
    return parsed.origin;
  } catch {
    return null;
  }
}

const cleanSupabaseUrl = sanitizeSupabaseOriginUrl(SUPABASE_URL);

let configError: string | null = null;

if (!cleanSupabaseUrl) {
  configError = 'Konfigurasi SUPABASE_URL tidak valid. Harus berupa URL https://<project-ref>.supabase.co.';
} else if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')) {
  configError = 'Konfigurasi SUPABASE_ANON_KEY belum diisi.';
} else if (SUPABASE_ANON_KEY.startsWith('sb_secret_')) {
  configError =
    'SUPABASE_ANON_KEY berisi Secret Key (sb_secret_...). Ganti dengan Anon / Publishable Key (eyJ... atau sb_publishable_...).';
}

let clientInstance: SupabaseClient | null = null;

if (!configError && cleanSupabaseUrl) {
  try {
    clientInstance = createClient(cleanSupabaseUrl, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            cache: 'no-store',
          }),
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } catch (err) {
    configError = err instanceof Error ? err.message : 'Gagal menginisialisasi client Supabase.';
    console.warn('[Supabase] Gagal menginisialisasi client Supabase:', err);
    clientInstance = null;
  }
} else {
  console.warn(`[Supabase] ${configError}`);
}

export const isSupabaseConfigured = Boolean(clientInstance);
export const supabaseConfigError: string | null = configError;
export const supabase = clientInstance;

export function getSupabaseClient(): SupabaseClient | null {
  return clientInstance;
}
