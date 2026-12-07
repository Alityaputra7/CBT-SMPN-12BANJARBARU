import React, { useState } from 'react';
import { X, Calendar, KeyRound, RefreshCw, Copy, Check } from 'lucide-react';
import { ExamSchedule, Subject, ClassRoom } from '../../types/cbt';
import { generateScheduleToken, normalizeScheduleToken } from '../../utils/tokenGenerator';

interface ExamScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveExam: (exam: ExamSchedule) => void | Promise<{ success: boolean; error?: string }>;
  subjects: Subject[];
  classes: ClassRoom[];
  initialExam?: ExamSchedule | null;
}

export const ExamScheduleModal: React.FC<ExamScheduleModalProps> = ({
  isOpen,
  onClose,
  onSaveExam,
  subjects,
  classes,
  initialExam
}) => {
  if (!isOpen) return null;

  const [subjectId, setSubjectId] = useState<string>(initialExam?.subjectId || subjects[0]?.id || '');
  const [title, setTitle] = useState<string>(initialExam?.title || `Ujian Akhir Semester - ${subjects[0]?.name || 'Matematika'}`);
  const [targetClassIds, setTargetClassIds] = useState<string[]>(initialExam?.targetClassIds || classes.map(c => c.id));
  const [date, setDate] = useState<string>(initialExam?.date || new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState<string>(initialExam?.startTime || '07:30');
  const [endTime, setEndTime] = useState<string>(initialExam?.endTime || '09:30');
  const [durationMinutes, setDurationMinutes] = useState<number>(initialExam?.durationMinutes || 90);
  const [kkm, setKkm] = useState<number>(initialExam?.kkm || 75);
  const [token, setToken] = useState<string>(
    () => normalizeScheduleToken(initialExam?.token) || generateScheduleToken()
  );
  const [copiedToken, setCopiedToken] = useState<boolean>(false);
  const [randomizeQuestions, setRandomizeQuestions] = useState<boolean>(initialExam?.randomizeQuestions ?? true);
  const [randomizeOptions, setRandomizeOptions] = useState<boolean>(initialExam?.randomizeOptions ?? true);
  const [status, setStatus] = useState<ExamSchedule['status']>(
    initialExam?.isActive === false ? 'draft' : (initialExam?.status || 'ongoing')
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSubjectChange = (newSubId: string) => {
    setSubjectId(newSubId);
    const sub = subjects.find(s => s.id === newSubId);
    if (sub && !initialExam) {
      setTitle(`Ujian Akhir Semester - ${sub.name}`);
    }
  };

  const handleToggleClass = (classId: string) => {
    if (targetClassIds.includes(classId)) {
      if (targetClassIds.length > 1) {
        setTargetClassIds(targetClassIds.filter(id => id !== classId));
      }
    } else {
      setTargetClassIds([...targetClassIds, classId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setSaveError(null);

    const cleanToken = normalizeScheduleToken(token);
    if (!cleanToken) {
      setSaveError('Kode Unik / Token Ujian wajib 6 karakter huruf besar dan/atau angka (contoh: 7B9X2M).');
      return;
    }

    const sub = subjects.find(s => s.id === subjectId);
    const targetClassNames = targetClassIds
      .map(id => classes.find(c => c.id === id)?.name)
      .filter(Boolean) as string[];

    const isActive = status !== 'draft' && status !== 'finished';

    const newOrUpdated: ExamSchedule = {
      id: initialExam?.id || `ex-${Date.now()}`,
      title: title.trim(),
      subjectId,
      subjectName: sub ? sub.name : 'Matematika',
      targetClassIds,
      targetClassNames,
      date,
      startTime,
      endTime,
      durationMinutes: Number(durationMinutes),
      kkm: Number(kkm),
      randomizeQuestions,
      randomizeOptions,
      questionBankId: initialExam?.questionBankId || `qbank-${subjectId || 'mat'}`,
      totalQuestions: initialExam?.totalQuestions,
      status,
      tokenRequired: true,
      token: cleanToken,
      shuffleSalt: initialExam?.shuffleSalt,
      isActive,
      updatedAt: new Date().toISOString()
    };

    setIsSaving(true);
    try {
      const result = await onSaveExam(newOrUpdated);
      if (result && result.success === false) {
        setSaveError(result.error || 'Gagal menyimpan jadwal ujian ke Supabase.');
        return;
      }
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan jadwal.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {initialExam ? 'Edit Jadwal Ujian' : 'Tambah Jadwal Ujian Mata Pelajaran'}
              </h3>
              <p className="text-xs text-slate-500">
                Buat dan atur pelaksanaan ujian beserta Token Akses 6 karakter untuk siswa.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Pilih Mata Pelajaran yang Diujikan:
            </label>
            <select
              value={subjectId}
              onChange={e => handleSubjectChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white outline-none font-medium text-blue-700"
            >
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Judul Sesi Ujian
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Contoh: UAS Semester Ganjil - IPA Kelas 7 & 8"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-semibold"
            />
          </div>

          {/* Mandatory 6-character Exam Access Token */}
          <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-1.5">
            <label className="flex items-center gap-1.5 font-bold text-indigo-950">
              <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
              <span>Kode Unik / Token Ujian (6 Karakter — Wajib untuk Login Siswa)</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                required
                maxLength={6}
                value={token}
                onChange={e =>
                  setToken(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6))
                }
                placeholder="7B9X2M"
                className="flex-1 px-3 py-2 bg-white border border-indigo-300 rounded-lg outline-none font-mono text-sm font-bold tracking-[0.25em] uppercase text-indigo-900 focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => {
                  setToken(generateScheduleToken());
                  setCopiedToken(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg font-semibold transition-colors cursor-pointer"
                title="Buat token acak 6 karakter baru"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Acak</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard && token) {
                    void navigator.clipboard.writeText(token).then(() => {
                      setCopiedToken(true);
                      setTimeout(() => setCopiedToken(false), 2000);
                    });
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg font-semibold transition-colors cursor-pointer"
                title="Salin token"
              >
                {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-indigo-800/80">
              Siswa tidak dapat login tanpa memasukkan NIS dan 6 karakter token jadwal yang berstatus Aktif.
            </p>
          </div>

          {/* Classes participating in this exam */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">
                Kelas Peserta Ujian (Bisa pilih 7, 8A, 8B, 9):
              </label>
              <button
                type="button"
                onClick={() => setTargetClassIds(classes.map(c => c.id))}
                className="text-[11px] text-blue-600 hover:underline"
              >
                Pilih Semua Kelas
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200">
              {classes.map(c => {
                const isSelected = targetClassIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50 border-blue-300 text-blue-950 font-medium'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleClass(c.id)}
                      className="rounded text-blue-600"
                    />
                    <span>Kelas {c.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Jam Mulai</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg outline-none font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Jam Selesai</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg outline-none font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Durasi (Menit)</label>
              <input
                type="number"
                min={10}
                max={240}
                value={durationMinutes}
                onChange={e => setDurationMinutes(parseInt(e.target.value) || 90)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg outline-none font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">KKM Kelulusan</label>
              <input
                type="number"
                min={50}
                max={100}
                value={kkm}
                onChange={e => setKkm(parseInt(e.target.value) || 75)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg outline-none font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Status Sesi</label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as ExamSchedule['status'])}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white outline-none font-medium"
              >
                <option value="ongoing">Berlangsung (Aktif)</option>
                <option value="scheduled">Terjadwal</option>
                <option value="draft">Draft</option>
                <option value="finished">Selesai</option>
              </select>
            </div>
          </div>

          {/* Randomization switches */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={randomizeQuestions}
                onChange={e => setRandomizeQuestions(e.target.checked)}
                className="rounded text-blue-600"
              />
              <span className="text-slate-700 font-medium">Acak Nomor Soal</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={randomizeOptions}
                onChange={e => setRandomizeOptions(e.target.checked)}
                className="rounded text-blue-600"
              />
              <span className="text-slate-700 font-medium">Acak Opsi Pilihan A/B/C/D</span>
            </label>
          </div>

          {saveError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] font-mono break-words">
              <strong className="font-sans block text-rose-900 mb-0.5">Gagal Menyimpan ke Supabase:</strong>
              {saveError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium rounded-lg shadow-sm cursor-pointer"
            >
              {isSaving ? 'Menyimpan ke Supabase...' : 'Simpan Jadwal Ujian'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

