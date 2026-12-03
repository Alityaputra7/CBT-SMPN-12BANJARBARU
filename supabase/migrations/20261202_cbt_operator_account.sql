-- ============================================================================
-- MIGRATION: Pembaruan Kredensial Akun Resmi Admin / Operator CBT
-- SMP Negeri 12 Banjarbaru
-- ============================================================================
-- Jalankan skrip ini di Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Bersifat idempoten (aman dijalankan ulang) dan menggunakan hashing bcrypt
-- (pgcrypto) serta fungsi RPC SECURITY DEFINER agar hash password tidak pernah
-- dapat dibaca langsung oleh browser / peserta ujian.
-- ============================================================================

-- 1. Aktifkan ekstensi pgcrypto untuk hashing bcrypt yang aman
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Buat tabel cbt_users apabila belum tersedia
CREATE TABLE IF NOT EXISTS public.cbt_users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('operator', 'guru')),
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pastikan seluruh kolom tersedia apabila tabel dibuat dari versi sebelumnya
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'operator';
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.cbt_users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS uq_cbt_users_username ON public.cbt_users (lower(username));
CREATE INDEX IF NOT EXISTS idx_cbt_users_role ON public.cbt_users (role);

-- 3. Nonaktifkan & hapus akun operator bawaan lama (admin / operator / root) serta duplikat username
DELETE FROM public.cbt_users
WHERE role = 'operator'
  AND (
    lower(username) IN ('admin', 'administrator', 'operator', 'root')
    OR (lower(username) = 'admin_smpn12bjb' AND id <> 'usr-admin')
  );

-- 4. UPSERT akun resmi Admin / Operator CBT SMPN 12 Banjarbaru
INSERT INTO public.cbt_users (
  id,
  role,
  username,
  full_name,
  email,
  password_hash,
  must_change_password,
  is_active,
  updated_at
)
VALUES (
  'usr-admin',
  'operator',
  'admin_smpn12bjb',
  'Koordinator CBT SMPN 12 Banjarbaru',
  'operator@smpn12bjb.sch.id',
  extensions.crypt('CBT12Bjb#2026', extensions.gen_salt('bf', 10)),
  FALSE,
  TRUE,
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  role = EXCLUDED.role,
  username = EXCLUDED.username,
  full_name = EXCLUDED.full_name,
  email = EXCLUDED.email,
  password_hash = EXCLUDED.password_hash,
  must_change_password = FALSE,
  is_active = TRUE,
  updated_at = NOW();

-- 5. Kunci akses langsung ke tabel cbt_users (hash password tidak boleh dibaca anon/client)
ALTER TABLE public.cbt_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cbt_users FROM anon, authenticated;

DROP POLICY IF EXISTS "Deny direct read on cbt_users" ON public.cbt_users;
CREATE POLICY "Deny direct read on cbt_users"
  ON public.cbt_users
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- 6. Fungsi RPC verifikasi login Operator (hanya mengembalikan profil tanpa password_hash)
CREATE OR REPLACE FUNCTION public.verify_cbt_operator_login(
  p_username TEXT,
  p_password TEXT
)
RETURNS TABLE (
  id TEXT,
  role TEXT,
  username TEXT,
  full_name TEXT,
  email TEXT,
  must_change_password BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_username TEXT := lower(btrim(COALESCE(p_username, '')));
  v_clean_password TEXT := btrim(COALESCE(p_password, ''));
BEGIN
  -- Tolak tegas username / kata sandi bawaan lama
  IF v_clean_username = '' OR v_clean_password = '' THEN
    RETURN;
  END IF;

  IF v_clean_username IN ('admin', 'administrator', 'operator', 'root') THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.role,
    u.username,
    u.full_name,
    u.email,
    u.must_change_password
  FROM public.cbt_users u
  WHERE u.role = 'operator'
    AND u.is_active = TRUE
    AND lower(btrim(u.username)) = v_clean_username
    AND u.password_hash = extensions.crypt(v_clean_password, u.password_hash)
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_cbt_operator_login(TEXT, TEXT) TO anon, authenticated;

-- 7. Fungsi RPC ubah kata sandi Operator (memverifikasi kata sandi lama terlebih dahulu)
CREATE OR REPLACE FUNCTION public.update_cbt_operator_password(
  p_username TEXT,
  p_current_password TEXT,
  p_new_password TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_updated INTEGER := 0;
BEGIN
  IF length(COALESCE(p_new_password, '')) < 8 THEN
    RETURN FALSE;
  END IF;

  IF lower(p_new_password) IN ('admin', '123456', 'admin123', 'operator', 'password', '12345678') THEN
    RETURN FALSE;
  END IF;

  UPDATE public.cbt_users
  SET
    password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
    must_change_password = FALSE,
    updated_at = NOW()
  WHERE role = 'operator'
    AND is_active = TRUE
    AND username = btrim(COALESCE(p_username, ''))
    AND password_hash = extensions.crypt(COALESCE(p_current_password, ''), password_hash);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_cbt_operator_password(TEXT, TEXT, TEXT) TO anon, authenticated;
