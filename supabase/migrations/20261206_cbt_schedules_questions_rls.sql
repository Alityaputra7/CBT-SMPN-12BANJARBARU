-- ============================================================================
-- MIGRATION: CBT SMP Negeri 12 Banjarbaru — RLS Policies & Schema Alignment
-- Tables: public.cbt_exam_schedules & public.cbt_questions
-- ============================================================================
-- Jalankan skrip ini di Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Bersifat idempoten (aman dijalankan berulang kali).
-- ============================================================================

-- 1. Pastikan kolom kompatibel tersedia pada cbt_exam_schedules & cbt_questions
ALTER TABLE public.cbt_exam_schedules
  ADD COLUMN IF NOT EXISTS shuffle_salt TEXT DEFAULT '';

ALTER TABLE public.cbt_questions
  ADD COLUMN IF NOT EXISTS number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.cbt_questions
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'pg';

ALTER TABLE public.cbt_questions
  ALTER COLUMN points TYPE NUMERIC(10, 2) USING points::numeric;

-- 2. Berikan izin tabel ke role anon dan authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cbt_exam_schedules TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cbt_questions TO anon, authenticated;

-- 3. Aktifkan RLS pada cbt_exam_schedules dan cbt_questions
ALTER TABLE public.cbt_exam_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_questions ENABLE ROW LEVEL SECURITY;

-- 4. Izinkan aplikasi membaca & menyinkronkan jadwal serta bank soal (idempoten)
DROP POLICY IF EXISTS "Allow app access schedules" ON public.cbt_exam_schedules;
CREATE POLICY "Allow app access schedules" ON public.cbt_exam_schedules
  FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow app access questions" ON public.cbt_questions;
CREATE POLICY "Allow app access questions" ON public.cbt_questions
  FOR ALL USING (true) WITH CHECK (true);
