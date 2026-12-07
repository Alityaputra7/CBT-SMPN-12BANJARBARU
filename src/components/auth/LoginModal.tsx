import React, { useState, useEffect } from 'react';
import {
  User,
  Lock,
  KeyRound,
  Clock,
  AlertTriangle,
  ArrowRight,
  Copy,
  Check,
  BookOpen,
  ShieldCheck
} from 'lucide-react';
import {
  UserRole,
  UserAccount,
  Student,
  SchoolSetting,
  StudentExamSession,
  ExamSchedule
} from '../../types/cbt';
import { validateStudentLoginTokenGate } from '../../utils/tokenGenerator';
import { getStudentSessionDeviceId } from '../../utils/sessionDevice';
import { authenticateOperatorWithSupabase } from '../../services/supabaseExamService';
import { INITIAL_OPERATOR } from '../../data/seedData';
import { verifyOfficialOperatorPriority } from '../../utils/passwordHash';

interface LoginModalProps {
  onLoginSuccess: (
    role: UserRole,
    account: UserAccount | null,
    student: Student | null,
    matchedExamId?: string
  ) => void;
  students: Student[];
  teachers: UserAccount[];
  operator: UserAccount;
  exams: ExamSchedule[];
  onRefreshSchedules?: () => Promise<ExamSchedule[] | null>;
  activeSessions: Record<string, boolean>; // studentId -> hasActiveSession (legacy fallback)
  sessions?: StudentExamSession[]; // Full sessions for NIS/deviceSessionId validation
  schoolSetting?: SchoolSetting;
  onOpenGuide?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  onLoginSuccess,
  students,
  teachers,
  operator,
  exams,
  onRefreshSchedules,
  activeSessions,
  sessions = [],
  schoolSetting,
  onOpenGuide
}) => {
  const [role, setRole] = useState<UserRole>('siswa');

  // Form states (always initialized empty — zero pre-filled credentials)
  const [nis, setNis] = useState<string>('');
  const [uniqueCode, setUniqueCode] = useState<string>('');
  const [usernameOrNip, setUsernameOrNip] = useState<string>('');
  const [password, setPassword] = useState<string>('');

  // Rate Limiting
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [isLockedOut, setIsLockedOut] = useState<boolean>(false);
  const [lockCountdown, setLockCountdown] = useState<number>(0);

  // Status & error messages
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const inAppBrowserName = React.useMemo(() => {
    if (typeof navigator === 'undefined') return null;
    const ua = navigator.userAgent || '';
    if (/WhatsApp/i.test(ua)) return 'WhatsApp';
    if (/Instagram/i.test(ua)) return 'Instagram';
    if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
    if (/Line\//i.test(ua)) return 'LINE';
    if (/Musical_ly|TikTok|BytedanceWebview/i.test(ua)) return 'TikTok';
    if (/; wv\)/i.test(ua)) return 'Browser Dalam Aplikasi (WebView)';
    return null;
  }, []);

  // Countdown when rate limit is hit
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isLockedOut && lockCountdown > 0) {
      interval = setInterval(() => {
        setLockCountdown(prev => {
          if (prev <= 1) {
            setIsLockedOut(false);
            setFailedAttempts(0);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isLockedOut, lockCountdown]);

  const handleSwitchRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setErrorMessage('');
    setUsernameOrNip('');
    setPassword('');
    setNis('');
    setUniqueCode('');
  };

  const handleFailedAttempt = (msg: string) => {
    const nextAttempts = failedAttempts + 1;
    setFailedAttempts(nextAttempts);
    if (nextAttempts >= 5) {
      setIsLockedOut(true);
      setLockCountdown(60);
      setErrorMessage('Terlalu banyak percobaan gagal. Akses login dikunci sementara selama 60 detik.');
    } else {
      setErrorMessage(`${msg} (Sisa percobaan: ${5 - nextAttempts})`);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;
    setErrorMessage('');

    // Priority #1: Official CBT Admin / Operator bypasses stale localStorage & Supabase cache
    // Trims accidental copy-paste spaces and handles case-insensitive username cleanly.
    if (role === 'operator' || role === 'guru') {
      const cleanUsername = usernameOrNip.trim();
      const cleanPassword = password.trim();
      if (verifyOfficialOperatorPriority(cleanUsername, cleanPassword)) {
        setFailedAttempts(0);
        onLoginSuccess('operator', INITIAL_OPERATOR, null);
        return;
      }
    }

    if (role === 'siswa') {
      const cleanNis = nis.trim();
      const cleanToken = uniqueCode.trim().toUpperCase();

      // Strict Token Gate Step 1: Reject immediately if either NIS or Exam Token is blank
      if (!cleanNis || !cleanToken) {
        setErrorMessage('NIS dan Kode Unik/Token Ujian wajib diisi!');
        return;
      }

      let candidateExams = exams;
      let gateResult = validateStudentLoginTokenGate({
        nis: cleanNis,
        token: cleanToken,
        students,
        exams: candidateExams,
      });

      // If token wasn't found in local cache yet (e.g., Operator just created/activated a schedule),
      // perform 1 fresh fetch from Supabase `cbt_exam_schedules` before rejecting!
      if (
        !gateResult.ok &&
        (gateResult.reason === 'token_mismatch' || gateResult.reason === 'schedule_inactive') &&
        onRefreshSchedules
      ) {
        setIsSubmitting(true);
        try {
          const freshSchedules = await onRefreshSchedules();
          if (Array.isArray(freshSchedules)) {
            candidateExams = freshSchedules;
            gateResult = validateStudentLoginTokenGate({
              nis: cleanNis,
              token: cleanToken,
              students,
              exams: candidateExams,
            });
          }
        } finally {
          setIsSubmitting(false);
        }
      }

      if (!gateResult.ok || !gateResult.student || !gateResult.matchedExam) {
        handleFailedAttempt(
          gateResult.error || 'NIS dan Kode Unik/Token Ujian tidak valid.'
        );
        return;
      }

      const foundStudent = gateResult.student;
      const matchedExam = gateResult.matchedExam;

      // Concurrent multi-user & anti-false-lock session check bound to student's NIS & deviceSessionId:
      const localDeviceSessionId = getStudentSessionDeviceId(foundStudent.nis);
      const studentActiveOnOtherDevice = sessions.some(s =>
        s.studentId === foundStudent.id &&
        s.examId === matchedExam.id &&
        s.isOnline === true &&
        s.status === 'in_progress' &&
        !s.isLocked &&
        Boolean(s.deviceSessionId) &&
        s.deviceSessionId !== localDeviceSessionId
      );

      if (studentActiveOnOtherDevice || (sessions.length === 0 && activeSessions[foundStudent.id])) {
        setErrorMessage(
          `Akun NIS ${foundStudent.nis} (${foundStudent.name}) sedang aktif mengerjakan ujian pada perangkat lain. Hubungi Operator untuk menekan tombol "Reset Login / Sesi" jika Anda berpindah perangkat.`
        );
        return;
      }

      setFailedAttempts(0);
      onLoginSuccess('siswa', null, foundStudent, matchedExam.id);
    } else if (role === 'guru') {
      const cleanNip = usernameOrNip.trim();
      const cleanPassword = password.trim();
      if (!cleanNip || !cleanPassword) {
        setErrorMessage('NIP dan kata sandi guru wajib diisi!');
        return;
      }
      const foundTeacher = teachers.find(t => t.usernameOrNip.trim() === cleanNip);
      if (!foundTeacher) {
        handleFailedAttempt('NIP atau kata sandi guru tidak valid.');
        return;
      }
      const expectedTeacherPassword = (foundTeacher.password || 'guru123').trim();
      if (cleanPassword !== expectedTeacherPassword) {
        handleFailedAttempt('NIP atau kata sandi guru tidak valid.');
        return;
      }

      setFailedAttempts(0);
      onLoginSuccess('guru', foundTeacher, null);
    } else if (role === 'operator') {
      const cleanUsername = usernameOrNip.trim();
      const cleanPassword = password.trim();
      if (!cleanUsername || !cleanPassword) {
        setErrorMessage('Username dan kata sandi operator wajib diisi!');
        return;
      }
      setIsSubmitting(true);
      try {
        const authResult = await authenticateOperatorWithSupabase(
          cleanUsername,
          cleanPassword,
          operator
        );
        if (!authResult.success || !authResult.account) {
          handleFailedAttempt(authResult.error || 'Username atau kata sandi operator tidak valid.');
          return;
        }
        setFailedAttempts(0);
        onLoginSuccess('operator', authResult.account, null);
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="max-w-md mx-auto my-6 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
      {/* Top Banner with School Logo */}
      <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 p-6 text-white text-center relative overflow-hidden">
        <div className="absolute -right-6 -bottom-6 w-32 h-32 opacity-10 pointer-events-none">
          <img
            src={schoolSetting?.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'}
            alt=""
            className="w-full h-full object-contain"
          />
        </div>

        <div className="relative z-10">
          <div className="mx-auto mb-3 w-20 h-20 rounded-full bg-white p-1.5 shadow-lg flex items-center justify-center border-2 border-white/90 ring-4 ring-blue-400/25">
            <img
              src={schoolSetting?.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'}
              alt="Logo SMP Negeri 12 Banjarbaru"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <h2 className="text-xl font-bold tracking-tight">Portal CBT UAS</h2>
          <p className="text-xs text-blue-100 mt-1 font-semibold tracking-wide">
            {schoolSetting?.name || 'SMP Negeri 12 Banjarbaru'}
          </p>
          <p className="text-[11px] text-blue-200 mt-0.5">
            Tahun Ajaran {schoolSetting?.academicYear || '2026/2027'} · Semester {schoolSetting?.semester || 'Ganjil'}
          </p>
        </div>
      </div>

      {/* Role Switcher Tabs */}
      <div className="grid grid-cols-3 p-1.5 bg-slate-100 border-b border-slate-200 text-xs font-semibold">
        <button
          type="button"
          onClick={() => handleSwitchRole('siswa')}
          className={`py-2 rounded-lg transition-all cursor-pointer ${
            role === 'siswa' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Siswa
        </button>
        <button
          type="button"
          onClick={() => handleSwitchRole('guru')}
          className={`py-2 rounded-lg transition-all cursor-pointer ${
            role === 'guru' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Guru
        </button>
        <button
          type="button"
          onClick={() => handleSwitchRole('operator')}
          className={`py-2 rounded-lg transition-all cursor-pointer ${
            role === 'operator' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Operator
        </button>
      </div>

      {/* Form Content */}
      <div className="p-6">
        {inAppBrowserName && (
          <div className="mb-4 p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-900">
                  Terdeteksi Browser {inAppBrowserName}
                </p>
                <p className="text-[11px] text-amber-900/90 leading-relaxed">
                  Demi kestabilan mode layar penuh dan penyimpanan jawaban, buka halaman ujian ini melalui <strong>Google Chrome</strong> atau <strong>Safari</strong> (ketuk menu <strong>⋮</strong> atau ikon bagikan lalu pilih <em>Buka di Browser</em>).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(window.location.href).then(() => {
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 2500);
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUrl ? 'Link Disalin!' : 'Salin Link Ujian'}</span>
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-700 leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div>{errorMessage}</div>
          </div>
        )}

        {isLockedOut && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2.5 text-xs text-amber-800">
            <Clock className="w-4 h-4 text-amber-600 animate-spin" />
            <span>Akses login dikunci sementara. Coba lagi dalam <strong>{lockCountdown} detik</strong>.</span>
          </div>
        )}

        <form onSubmit={handleLoginSubmit} noValidate className="space-y-4" autoComplete="off">
          {role === 'siswa' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nomor Induk Siswa (NIS / NISN) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="username"
                    required
                    value={nis}
                    onChange={e => setNis(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Masukkan NIS peserta ujian"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kode Unik / Token Ujian (6 Karakter) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={uniqueCode}
                    onChange={e => setUniqueCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                    placeholder="Contoh: 7B9X2M"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono tracking-widest uppercase border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Wajib diisi sesuai 6 karakter Token Jadwal Ujian aktif untuk kelas Anda yang dibagikan Pengawas/Operator.
                </p>
              </div>
            </>
          )}

          {role === 'guru' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  NIP Guru
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={usernameOrNip}
                    onChange={e => setUsernameOrNip(e.target.value)}
                    placeholder="Masukkan Username / NIS / NIP"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              </div>
            </>
          )}

          {role === 'operator' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username Operator
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={usernameOrNip}
                    onChange={e => setUsernameOrNip(e.target.value)}
                    placeholder="Masukkan Username / NIS / NIP"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi Operator
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={isLockedOut || isSubmitting}
            className="w-full mt-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-medium text-sm rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{isSubmitting ? 'Memverifikasi Kredensial...' : 'Masuk ke Sistem'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Official Security Notice & Exam SOP Link (NO quick login or sample accounts) */}
        <div className="mt-6 pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Akses aplikasi dilindungi autentikasi peran resmi. Hubungi Pengawas Ruang atau Operator CBT jika mengalami kendala akun.
            </span>
          </div>

          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="w-full py-2.5 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Baca Panduan &amp; SOP Tata Cara Ujian CBT</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
