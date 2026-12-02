import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Ban,
  Smartphone,
  Timer,
  LogOut,
  Wifi,
  CheckCircle2,
  ChevronDown,
  ArrowLeft,
  Play,
  Loader2
} from 'lucide-react';
import { ExamSchedule, SchoolSetting, Student } from '../../types/cbt';

interface ExamRulesModalProps {
  isOpen: boolean;
  student: Student;
  exam: ExamSchedule;
  questionCount: number;
  schoolSetting: SchoolSetting;
  isStarting?: boolean;
  onCancel: () => void;
  onConfirmStart: () => void;
}

export const ExamRulesModal: React.FC<ExamRulesModalProps> = ({
  isOpen,
  student,
  exam,
  questionCount,
  schoolSetting,
  isStarting = false,
  onCancel,
  onConfirmStart
}) => {
  const [isAgreed, setIsAgreed] = useState(false);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const checkScrollCompletion = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const remaining = el.scrollHeight - el.clientHeight - el.scrollTop;
    if (el.scrollHeight - el.clientHeight <= 24 || remaining <= 24) {
      setHasScrolledToBottom(true);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setIsAgreed(false);
      setHasScrolledToBottom(false);
      return;
    }

    setIsAgreed(false);
    setHasScrolledToBottom(false);

    const frameId = window.requestAnimationFrame(() => {
      checkScrollCompletion();
    });
    const timerId = window.setTimeout(() => {
      checkScrollCompletion();
    }, 180);

    const handleResize = () => checkScrollCompletion();
    window.addEventListener('resize', handleResize);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, exam.id]);

  if (!isOpen) return null;

  const maxViolations = schoolSetting.maxViolations || 3;

  const rules = [
    {
      num: '01',
      title: 'Wajib Mode Layar Penuh & Larangan Aplikasi Lain',
      description:
        'Ujian wajib berjalan dalam Mode Layar Penuh (Fullscreen). Keluar dari layar penuh, membuka Google, tab lain, Floating Window (jendela mengambang), atau Split Screen selama ujian maupun masa tunggu otomatis tercatat sebagai pelanggaran.',
      icon: Ban,
      iconTone: 'bg-rose-50 text-rose-700 border-rose-200'
    },
    {
      num: '02',
      title: 'Toleransi Layar HP Mati (Maksimal 3 Menit)',
      description:
        'Maksimal 3 menit jika layar HP mati atau terkunci tidak sengaja. Apabila layar mati atau keluar halaman lebih dari 3 menit, sistem otomatis mencatatnya sebagai 1x pelanggaran.',
      icon: Smartphone,
      iconTone: 'bg-amber-50 text-amber-700 border-amber-200'
    },
    {
      num: '03',
      title: `Batas ${maxViolations}x Pelanggaran & Sanksi Waktu Tunggu`,
      description: `Mencapai ${maxViolations}x pelanggaran akan mengunci akun ujian secara otomatis. Setelah dibuka Operator, berlaku masa tunggu bertingkat yang memotong waktu ujian: 1 menit pada kunci ke-1, 3 menit pada kunci ke-2, dan kelipatan 5 menit, 7 menit, dst. pada kunci berikutnya.`,
      icon: Timer,
      iconTone: 'bg-orange-50 text-orange-700 border-orange-200'
    },
    {
      num: '04',
      title: 'Larangan Keluar Akun (Logout) Sebelum Kumpulkan',
      description:
        'Sengaja keluar akun (logout) saat ujian berlangsung dikenakan sanksi tunggu 5 menit (logout ke-1), 7 menit (logout ke-2), dan pengumpulan jawaban otomatis (Auto-Submit) pada logout ke-3.',
      icon: LogOut,
      iconTone: 'bg-rose-50 text-rose-700 border-rose-200'
    },
    {
      num: '05',
      title: 'Koneksi & Pengumpulan Jawaban',
      description:
        'Pastikan koneksi internet aktif saat menekan Selesai / Kumpulkan. Jika sinyal terputus sesaat, jangan tutup browser dan tekan tombol Coba Kirim Lagi setelah jaringan pulih.',
      icon: Wifi,
      iconTone: 'bg-sky-50 text-sky-700 border-sky-200'
    }
  ];

  const handleScrollDownHint = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const canSubmit = isAgreed && hasScrolledToBottom && !isStarting;

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-rules-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[94dvh] sm:max-h-[90dvh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 bg-slate-900 text-white shrink-0">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-600/25 border border-blue-400/30 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5 text-blue-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-blue-200">
                Pakta Integritas Peserta · {schoolSetting.name}
              </p>
              <h3
                id="exam-rules-modal-title"
                className="text-base sm:text-lg font-bold text-white leading-snug mt-0.5"
              >
                Tata Cara &amp; Peraturan Ujian CBT
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-slate-300">
                <span className="font-semibold text-white">{exam.subjectName}</span>
                <span aria-hidden="true">·</span>
                <span>Kelas {student.className}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{questionCount} Soal</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{exam.durationMinutes} Menit</span>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Rules Content */}
        <div
          ref={scrollContainerRef}
          onScroll={checkScrollCompletion}
          className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-3 bg-slate-50"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 text-xs text-slate-600">
            <span>
              Peserta: <strong className="text-slate-900">{student.name}</strong>{' '}
              <span className="font-mono text-slate-500">({student.nis})</span>
            </span>
            <span className="text-slate-500">Baca seluruh 5 ketentuan berikut sebelum memulai</span>
          </div>

          <div className="space-y-2.5">
            {rules.map(rule => {
              const IconComp = rule.icon;
              return (
                <div
                  key={rule.num}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex items-start gap-3"
                >
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${rule.iconTone}`}
                  >
                    <IconComp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                      <span className="font-mono text-slate-400 mr-1.5 tabular-nums">{rule.num}.</span>
                      {rule.title}
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {rule.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-1 pb-1 text-center text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Akhir daftar peraturan. Silakan centang persetujuan di bawah untuk mulai ujian.</span>
          </div>
        </div>

        {/* Modal Footer: Scroll cue + Checkbox + Action Buttons */}
        <div className="px-5 py-4 sm:px-6 bg-white border-t border-slate-200 shrink-0 space-y-3.5">
          {!hasScrolledToBottom && (
            <button
              type="button"
              onClick={handleScrollDownHint}
              className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg text-xs font-semibold text-amber-900 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ChevronDown className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Gulir ke bawah terlebih dahulu untuk membaca seluruh peraturan</span>
            </button>
          )}

          <label
            className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
              hasScrolledToBottom
                ? isAgreed
                  ? 'bg-blue-50/70 border-blue-300 cursor-pointer'
                  : 'bg-slate-50 border-slate-200 hover:border-slate-300 cursor-pointer'
                : 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              checked={isAgreed}
              disabled={!hasScrolledToBottom || isStarting}
              onChange={e => setIsAgreed(e.target.checked)}
              className="mt-0.5 w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500 shrink-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="text-xs sm:text-[13px] font-medium text-slate-800 leading-relaxed select-none">
              Saya telah membaca, memahami, dan bersedia mematuhi seluruh peraturan ujian serta menerima sanksi sistem jika melanggar.
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={isStarting}
              className="min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Batal / Kembali</span>
            </button>

            <button
              type="button"
              onClick={onConfirmStart}
              disabled={!canSubmit}
              className={`min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${
                canSubmit
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:shadow-lg cursor-pointer active:scale-[0.99]'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memulai Ujian...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Mulai Kerjakan Ujian</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
