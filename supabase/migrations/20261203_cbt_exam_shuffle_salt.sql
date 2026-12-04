-- ============================================================================
-- MIGRATION: CBT SMP Negeri 12 Banjarbaru — Shuffle Salt untuk Acak Soal & Opsi
-- ============================================================================
-- Jalankan skrip ini di Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Bersifat idempoten (aman dijalankan berulang kali).
-- ============================================================================

ALTER TABLE public.cbt_exam_schedules
  ADD COLUMN IF NOT EXISTS shuffle_salt TEXT DEFAULT '';

COMMENT ON COLUMN public.cbt_exam_schedules.shuffle_salt IS
  'Salt/seed pengacakan soal & opsi jawaban per jadwal ujian. Operator dapat memperbarui salt ini untuk mengubah pola acak seluruh siswa.';
