import React, { useState, useEffect } from 'react';
import { 
  Users, 
  UserCheck, 
  FileSpreadsheet, 
  Clock, 
  AlertTriangle, 
  Plus, 
  Trash2, 
  Edit3, 
  Upload, 
  Download, 
  RotateCcw, 
  ShieldAlert, 
  CheckCircle, 
  XCircle, 
  Settings, 
  FileText, 
  Printer, 
  Key, 
  RefreshCw,
  Search,
  Check,
  BookOpen,
  Eye,
  Copy,
  Calendar,
  Layers,
  UserPlus,
  CheckSquare,
  Square,
  Unlock,
  PlayCircle,
  Radio,
  Calculator,
  Shuffle,
  CloudUpload
} from 'lucide-react';
import { 
  Student, 
  UserAccount, 
  ClassRoom, 
  Subject, 
  ExamSchedule, 
  StudentExamSession, 
  AuditLog, 
  ExamViolationLog,
  SchoolSetting,
  QuestionBank,
  Question,
  PackageScoringMode,
  isSessionCompleted
} from '../../types/cbt';
import {
  generateDynamicToken,
  generateScheduleToken,
  normalizeScheduleToken
} from '../../utils/tokenGenerator';
import { EditTeacherModal } from './EditTeacherModal';
import { AddTeacherModal } from './AddTeacherModal';
import { EditStudentModal } from './EditStudentModal';
import { StudentExcelImportModal } from './StudentExcelImportModal';
import { SubjectFormModal } from './SubjectFormModal';
import { ExamScheduleModal } from './ExamScheduleModal';
import { QuestionImportModal } from '../common/QuestionImportModal';
import { QuestionEditorModal } from '../common/QuestionEditorModal';
import { ResetExamResultsModal } from '../common/ResetExamResultsModal';
import { MathTextRenderer } from '../common/MathTextRenderer';
import { ExportExamResultsModal } from '../common/ExportExamResultsModal';
import { InlineQuestionScoreInput } from '../common/InlineQuestionScoreInput';
import { BankWeightSummaryBar } from '../common/BankWeightSummaryBar';
import { StudentAnswerBreakdownModal } from '../common/StudentAnswerBreakdownModal';
import {
  exportExamResultsToXLSX,
  getFilteredResultRows,
  resolveSubjectTeacher,
  buildExportFilename,
  getClassFilterLabel,
  formatKkmDisplay
} from '../../utils/exportExamResults';
import { 
  QUESTION_CLASS_GROUPS, 
  isQuestionMatchingClass, 
  getQuestionClassLabel 
} from '../../utils/classGroups';
import {
  recalculateAllQuestionWeights,
  getPackageWeightSummary,
  formatPointsDisplay,
  recalculateSessionWithQuestionBank,
  roundScore2,
  getPackageScoringMode,
  getQuestionPackageKey,
  buildPackageKeyFromFilter
} from '../../utils/questionWeighting';
import { downloadExamCardsAsHtml } from '../../utils/cardDownloader';
import { formatDateIndo, validateExamSchedule } from '../../utils/scheduleValidator';
import { resolveExamShuffleSalt } from '../../utils/examShuffle';
import { isSupabaseConfigured, supabaseConfigError } from '../../lib/supabaseClient';
import {
  unlockStudentSessionInSupabase,
  allowResumeExam,
  refreshExamShuffleSaltInSupabase,
  calculateUnlockCooldown,
  formatCooldownMMSS,
  syncMultipleSessionsWithDetails,
  fetchStudentSessionStatusFromSupabase,
  fetchExamResultsWithStatusFromSupabase,
  upsertMultipleQuestionsToSupabase
} from '../../services/supabaseExamService';

interface OperatorDashboardProps {
  students: Student[];
  onUpdateStudents: (students: Student[]) => void;
  teachers: UserAccount[];
  onUpdateTeachers: (teachers: UserAccount[]) => void;
  classes: ClassRoom[];
  subjects: Subject[];
  onUpdateSubjects: (subjects: Subject[]) => void;
  exams: ExamSchedule[];
  onUpdateExams: (exams: ExamSchedule[]) => void;
  onSaveExamSchedule?: (exam: ExamSchedule) => Promise<{ success: boolean; error?: string }>;
  onDeleteExamSchedule?: (examId: string, title: string) => Promise<{ success: boolean; error?: string }>;
  onRefreshSchedulesFromSupabase?: () => Promise<void>;
  sessions: StudentExamSession[];
  onUpdateSessions: (sessions: StudentExamSession[]) => void;
  schoolSetting: SchoolSetting;
  onUpdateSetting: (setting: SchoolSetting) => void;
  auditLogs: AuditLog[];
  onAddAuditLog: (action: string, details: string) => void;
  questionBank: QuestionBank;
  onUpdateQuestionBank: (bank: QuestionBank) => void;
  onResetSingleResult?: (sessionId: string, reason?: string) => void;
  onResetAllResults?: (targetClassId?: string, reason?: string) => void;
  onResetLoginSession?: (sessionId: string, studentName: string) => void;
  onRestoreFactoryData?: () => void;
  lastSyncTime?: string;
  violationLogs?: ExamViolationLog[];
  realtimeStatus?: string;
  onRefreshFromSupabase?: () => Promise<void>;
  supabaseError?: string | null;
}

export const OperatorDashboard: React.FC<OperatorDashboardProps> = ({
  students,
  onUpdateStudents,
  teachers,
  onUpdateTeachers,
  classes,
  subjects,
  onUpdateSubjects,
  exams,
  onUpdateExams,
  onSaveExamSchedule,
  onDeleteExamSchedule,
  onRefreshSchedulesFromSupabase,
  sessions,
  onUpdateSessions,
  schoolSetting,
  onUpdateSetting,
  auditLogs,
  onAddAuditLog,
  questionBank,
  onUpdateQuestionBank,
  onResetSingleResult,
  onResetAllResults,
  onResetLoginSession,
  onRestoreFactoryData,
  lastSyncTime = '',
  violationLogs = [],
  realtimeStatus = 'idle',
  onRefreshFromSupabase,
  supabaseError = null
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'monitoring' | 'students' | 'teachers' | 'subjects' | 'questions' | 'schedules' | 'results' | 'cards' | 'logs' | 'settings'>('overview');
  const [isUnlockingId, setIsUnlockingId] = useState<string | null>(null);
  const [isResumingId, setIsResumingId] = useState<string | null>(null);
  const [resumeConfirmSession, setResumeConfirmSession] = useState<StudentExamSession | null>(null);
  const [resumeFeedbackToast, setResumeFeedbackToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isRefreshingSupabase, setIsRefreshingSupabase] = useState<boolean>(false);
  const [isRefreshingSchedules, setIsRefreshingSchedules] = useState<boolean>(false);
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const lastTabRefreshAtRef = React.useRef<number>(0);

  // Reset Exam Results Modal States
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [resetTargetSession, setResetTargetSession] = useState<StudentExamSession | null>(null);
  const [breakdownTargetSession, setBreakdownTargetSession] = useState<StudentExamSession | null>(null);
  const [loadingBreakdownId, setLoadingBreakdownId] = useState<string | null>(null);

  const handleOpenBreakdownModal = async (target: StudentExamSession) => {
    const hasAnswers = Object.keys(target.answers || {}).length > 0;
    const expectsAnswers = (target.answeredCount || 0) > 0 || target.status !== 'not_started';
    if (isSupabaseConfigured && !hasAnswers && expectsAnswers && target.nis && target.examId) {
      setLoadingBreakdownId(target.id);
      try {
        const res = await fetchStudentSessionStatusFromSupabase(target.nis, target.examId);
        if (res.found && res.session) {
          setBreakdownTargetSession(res.session);
          return;
        }
      } finally {
        setLoadingBreakdownId(null);
      }
    }
    setBreakdownTargetSession(target);
  };

  const handleOpenResetSingle = (session: StudentExamSession) => {
    setResetTargetSession(session);
    setShowResetModal(true);
  };

  const handleOpenResetBatch = () => {
    setResetTargetSession(null);
    setShowResetModal(true);
  };

  const handleConfirmResetSingle = (sessionId: string, reason: string) => {
    if (onResetSingleResult) {
      onResetSingleResult(sessionId, reason);
    } else {
      onUpdateSessions(sessions.map(s => s.id === sessionId ? {
        ...s,
        status: 'not_started',
        answers: {},
        scorePg: 0,
        scoreEssay: 0,
        finalScore: 0,
        isPassed: false,
        violationsCount: 0,
        isLocked: false,
        lockReason: undefined,
        lockCount: 0,
        logoutCount: 0,
        unlockCooldownUntil: undefined,
        deviceSessionId: undefined,
        adminActionAt: Date.now(),
        submittedAt: undefined,
        timeRemainingSeconds: 90 * 60,
        isOnline: false
      } : s));
      onAddAuditLog('RESET_HASIL_SISWA', `Mereset hasil ulangan siswa: ${reason}`);
    }
  };

  const handleConfirmResetBatch = (targetClassId: string, reason: string) => {
    if (onResetAllResults) {
      onResetAllResults(targetClassId, reason);
    } else {
      const now = Date.now();
      onUpdateSessions(sessions.map(s => {
        if (targetClassId === 'all' || s.classId === targetClassId) {
          return {
            ...s,
            status: 'not_started',
            answers: {},
            scorePg: 0,
            scoreEssay: 0,
            finalScore: 0,
            isPassed: false,
            violationsCount: 0,
            isLocked: false,
            lockReason: undefined,
            lockCount: 0,
            logoutCount: 0,
            unlockCooldownUntil: undefined,
            deviceSessionId: undefined,
            adminActionAt: now,
            submittedAt: undefined,
            timeRemainingSeconds: 90 * 60,
            isOnline: false
          };
        }
        return s;
      }));
      onAddAuditLog('RESET_MASSAL_HASIL', `Mereset hasil ulangan kelas ${targetClassId}: ${reason}`);
    }
  };

  // Token & Monitor Cooldown 1-second live ticker
  const [tokenInfo, setTokenInfo] = useState(generateDynamicToken());
  const [monitorNowMs, setMonitorNowMs] = useState<number>(() => Date.now());
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [isRecalculatingScores, setIsRecalculatingScores] = useState<boolean>(false);
  const [monitorSearch, setMonitorSearch] = useState('');
  const [monitorClassFilter, setMonitorClassFilter] = useState<string>('all');
  const [monitorExamFilter, setMonitorExamFilter] = useState<string>('all');
  const [monitorStatusFilter, setMonitorStatusFilter] = useState<string>('all');
  const [selectedStudentForCard, setSelectedStudentForCard] = useState<Student | null>(null);
  const [selectedCardClassFilter, setSelectedCardClassFilter] = useState<string>('all');
  const [cardSearchQuery, setCardSearchQuery] = useState<string>('');

  // Modals for Teachers
  const [showAddTeacherModal, setShowAddTeacherModal] = useState<boolean>(false);
  const [editingTeacher, setEditingTeacher] = useState<UserAccount | null>(null);

  // Modals for Students
  const [showAddStudentModal, setShowAddStudentModal] = useState<boolean>(false);
  const [showStudentExcelImportModal, setShowStudentExcelImportModal] = useState<boolean>(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [newStudentNis, setNewStudentNis] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentClassId, setNewStudentClassId] = useState('cls-1');
  const [newStudentGender, setNewStudentGender] = useState<'L' | 'P'>('L');

  // Modals for Subjects
  const [showSubjectModal, setShowSubjectModal] = useState<boolean>(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  // Modals for Exam Schedules
  const [showExamScheduleModal, setShowExamScheduleModal] = useState<boolean>(false);
  const [editingExamSchedule, setEditingExamSchedule] = useState<ExamSchedule | null>(null);
  const [shuffleConfirmExam, setShuffleConfirmExam] = useState<ExamSchedule | null>(null);
  const [deleteConfirmExam, setDeleteConfirmExam] = useState<ExamSchedule | null>(null);
  const [copiedScheduleTokenId, setCopiedScheduleTokenId] = useState<string | null>(null);
  const [saltFeedbackToast, setSaltFeedbackToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Question Management States
  const [selectedQSubjectFilter, setSelectedQSubjectFilter] = useState<string>('all');
  const [selectedQClassFilter, setSelectedQClassFilter] = useState<string>('all');
  const [showQuestionImportModal, setShowQuestionImportModal] = useState<boolean>(false);
  const [showQuestionEditorModal, setShowQuestionEditorModal] = useState<boolean>(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [showPushQuestionsModal, setShowPushQuestionsModal] = useState<boolean>(false);
  const [isPushingQuestionsToSupabase, setIsPushingQuestionsToSupabase] = useState<boolean>(false);
  const [pushQuestionsProgress, setPushQuestionsProgress] = useState<{
    uploaded: number;
    total: number;
  } | null>(null);
  const [questionBankToast, setQuestionBankToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Export Results Modal & Rekap Nilai Filter State (wajib 1 mata pelajaran spesifik)
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [resultsSubjectFilter, setResultsSubjectFilter] = useState<string>(
    () => subjects[0]?.id || 'sbj-mat'
  );
  const [resultsKkm, setResultsKkm] = useState<number>(() => {
    const firstSubId = subjects[0]?.id || 'sbj-mat';
    return exams.find(e => e.subjectId === firstSubId)?.kkm ?? 75;
  });
  const [resultsTeacherName, setResultsTeacherName] = useState<string>(() => {
    const firstSubId = subjects[0]?.id || 'sbj-mat';
    return resolveSubjectTeacher(firstSubId, subjects, teachers, schoolSetting).name;
  });
  const [resultsTeacherNip, setResultsTeacherNip] = useState<string>(() => {
    const firstSubId = subjects[0]?.id || 'sbj-mat';
    return resolveSubjectTeacher(firstSubId, subjects, teachers, schoolSetting).nip;
  });

  const handleResultsSubjectChange = (newSubjectId: string) => {
    setResultsSubjectFilter(newSubjectId);
    const matchedExam = exams.find(e => e.subjectId === newSubjectId);
    setResultsKkm(matchedExam?.kkm ?? 75);
    const resolvedTeacher = resolveSubjectTeacher(newSubjectId, subjects, teachers, schoolSetting);
    setResultsTeacherName(resolvedTeacher.name);
    setResultsTeacherNip(resolvedTeacher.nip);
  };

  const handleDirectExportResults = () => {
    const effectiveSubId =
      resultsSubjectFilter && resultsSubjectFilter !== 'all'
        ? resultsSubjectFilter
        : subjects[0]?.id || 'sbj-mat';
    const subjectObj = subjects.find(s => s.id === effectiveSubId);
    const rows = getFilteredResultRows(
      sessions,
      exams,
      students,
      subjects,
      classes,
      {
        subjectId: effectiveSubId,
        classId: selectedClassFilter,
        statusFilter: 'all',
        kkmOverride: resultsKkm,
        includeUnstartedEnrolledStudents: true
      }
    );
    const fallbackTeacher = resolveSubjectTeacher(effectiveSubId, subjects, teachers, schoolSetting);
    const filename = buildExportFilename(subjectObj, selectedClassFilter, classes, 'xlsx');
    exportExamResultsToXLSX(
      rows,
      {
        schoolName: schoolSetting?.name || 'SMP NEGERI 12 BANJARBARU',
        npsn: schoolSetting?.npsn || '30304612',
        schoolAddress:
          schoolSetting?.address ||
          'Jl. Panglima Batur Barat No. 12, Kel. Loktabat Utara, Kota Banjarbaru, Kalimantan Selatan',
        academicYear: schoolSetting?.academicYear || '2026/2027',
        semester: schoolSetting?.semester || 'Ganjil',
        subjectName: subjectObj?.name || 'Mata Pelajaran',
        subjectCode: subjectObj?.code,
        classLabel: getClassFilterLabel(selectedClassFilter, classes),
        kkm: resultsKkm,
        teacherName: resultsTeacherName.trim() || fallbackTeacher.name,
        teacherNip: resultsTeacherNip.trim() || fallbackTeacher.nip,
        printedAt: new Date().toLocaleString('id-ID')
      },
      filename
    );
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setTokenInfo(generateDynamicToken());
      setMonitorNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const now = Date.now();
    // Avoid spamming full-table Supabase reads when Operator rapidly toggles tabs (min 8s cooldown; Realtime keeps data live)
    if (now - lastTabRefreshAtRef.current < 8000) return;
    if ((activeTab === 'results' || activeTab === 'monitoring') && onRefreshFromSupabase) {
      lastTabRefreshAtRef.current = now;
      void onRefreshFromSupabase();
    }
    if (activeTab === 'schedules' && onRefreshSchedulesFromSupabase) {
      lastTabRefreshAtRef.current = now;
      void onRefreshSchedulesFromSupabase();
    }
  }, [activeTab]);

  const handleManualRefreshSupabase = async () => {
    if (!onRefreshFromSupabase) return;
    setIsRefreshingSupabase(true);
    try {
      await onRefreshFromSupabase();
    } finally {
      setIsRefreshingSupabase(false);
    }
  };

  const handleManualRefreshSchedules = async () => {
    if (!onRefreshSchedulesFromSupabase) return;
    setIsRefreshingSchedules(true);
    try {
      await onRefreshSchedulesFromSupabase();
    } finally {
      setIsRefreshingSchedules(false);
    }
  };

  // Quick stats
  const totalStudents = students.length;
  const totalTeachers = teachers.length;
  const ongoingExams = exams.filter(e => e.status === 'ongoing').length;
  const activeExaminees = sessions.filter(s => s.status === 'in_progress' && !s.isLocked).length;
  const completedExaminees = sessions.filter(s => isSessionCompleted(s.status)).length;
  const lockedExaminees = sessions.filter(s => s.isLocked || s.status === 'locked').length;
  const violatedExaminees = sessions.filter(s => s.violationsCount > 0 || s.isLocked || s.status === 'locked').length;

  // Realtime Actions
  const handleResetSession = (sessionId: string, studentName: string) => {
    if (onResetLoginSession) {
      onResetLoginSession(sessionId, studentName);
      return;
    }
    const now = Date.now();
    onUpdateSessions(sessions.map(s => {
      if (s.id === sessionId) {
        return {
          ...s,
          isOnline: false,
          deviceSessionId: undefined,
          deviceInfo: 'Login Direset Operator',
          lastHeartbeat: now,
          adminActionAt: now
        };
      }
      return s;
    }));
    onAddAuditLog('RESET_LOGIN_SESI', `Mereset sesi login perangkat untuk siswa: ${studentName}`);
  };

  const formatRemainingMMSS = (seconds?: number | null): string => {
    const safeSec = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
    const mins = Math.floor(safeSec / 60);
    const secs = safeSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleUnlockSession = async (sessionId: string, studentName: string) => {
    const targetSession = sessions.find(s => s.id === sessionId);
    if (!targetSession) return;
    const matchingExam = exams.find(e => e.id === targetSession.examId);

    setIsUnlockingId(sessionId);
    try {
      const result = await unlockStudentSessionInSupabase(targetSession, {
        resetViolations: true,
        examDurationMinutes: matchingExam?.durationMinutes,
      });
      const cooldownInfo = calculateUnlockCooldown(result.session.lockCount || targetSession.lockCount || 1);
      const restoredStr = formatRemainingMMSS(result.session.timeRemainingSeconds);
      onUpdateSessions(sessions.map(s => (s.id === sessionId ? result.session : s)));
      onAddAuditLog(
        'BUKA_KUNCI_SISWA',
        `Operator membuka blokiran ujian (pemblokiran ke-${cooldownInfo.lockCount}), memulihkan sisa waktu utuh (${restoredStr}), mereset pelanggaran menjadi 0, dan menerapkan masa tunggu ${cooldownInfo.penaltyMinutes} menit untuk siswa: ${studentName}.`
      );
      if (!result.success && result.error) {
        setResumeFeedbackToast({
          type: 'error',
          message: `Kunci lokal dibuka untuk ${studentName} (sisa waktu ${restoredStr}), namun sinkronisasi Supabase bermasalah: ${result.error}`,
        });
      } else {
        setResumeFeedbackToast({
          type: 'success',
          message: `Blokiran ujian ${studentName} dibuka! Sisa waktu ${restoredStr} utuh, pelanggaran di-reset ke 0 (masa tunggu ${cooldownInfo.penaltyMinutes} menit).`,
        });
      }
      setTimeout(() => {
        setResumeFeedbackToast(prev =>
          prev && prev.message.includes(studentName) ? null : prev
        );
      }, 9000);
    } finally {
      setIsUnlockingId(null);
    }
  };

  const handleConfirmAllowResumeExam = async () => {
    const targetSession = resumeConfirmSession;
    if (!targetSession) return;
    const matchingExam = exams.find(e => e.id === targetSession.examId);

    setIsResumingId(targetSession.id);
    try {
      const result = await allowResumeExam(targetSession.id, targetSession, {
        examDurationMinutes: matchingExam?.durationMinutes,
      });
      const restoredStr = formatRemainingMMSS(result.session.timeRemainingSeconds);
      onUpdateSessions(
        sessions.map(s =>
          s.id === targetSession.id ||
          (s.nis === targetSession.nis && s.examId === targetSession.examId)
            ? result.session
            : s
        )
      );
      onAddAuditLog(
        'IZINKAN_LANJUTKAN_UJIAN',
        `Koordinator/Operator mengizinkan ${targetSession.studentName} (${targetSession.nis}) melanjutkan ujian "${targetSession.examTitle || targetSession.examId}" dengan sisa waktu utuh (${restoredStr}), seluruh jawaban dipertahankan, & pelanggaran di-reset ke 0.`
      );
      setResumeConfirmSession(null);
      if (!result.success && result.error) {
        setResumeFeedbackToast({
          type: 'error',
          message: `Status lokal diperbarui untuk ${targetSession.studentName} (sisa waktu ${restoredStr}), namun sinkronisasi Supabase gagal: ${result.error}`,
        });
      } else {
        setResumeFeedbackToast({
          type: 'success',
          message: `${targetSession.studentName} telah diizinkan melanjutkan ujian! Sisa waktu ${restoredStr} dikembalikan utuh tanpa pengurangan, jawaban aman, dan pelanggaran di-reset ke 0.`,
        });
      }
      setTimeout(() => {
        setResumeFeedbackToast(prev =>
          prev && prev.message.includes(targetSession.studentName) ? null : prev
        );
      }, 9000);
    } finally {
      setIsResumingId(null);
    }
  };

  const handleAddExtraTime = (sessionId: string, studentName: string) => {
    const now = Date.now();
    onUpdateSessions(sessions.map(s => {
      if (s.id === sessionId) {
        return {
          ...s,
          extraTimeMinutes: s.extraTimeMinutes + 15,
          timeRemainingSeconds: s.timeRemainingSeconds + (15 * 60),
          adminActionAt: now
        };
      }
      return s;
    }));
    onAddAuditLog('TAMBAH_WAKTU', `Menambahkan 15 menit waktu ujian untuk siswa: ${studentName}`);
  };

  const handleForceSubmit = (sessionId: string, studentName: string) => {
    const now = Date.now();
    onUpdateSessions(sessions.map(s => {
      if (s.id === sessionId) {
        const examObj = exams.find(e => e.id === s.examId);
        const kkm = examObj?.kkm || 75;
        return {
          ...s,
          status: 'force_submitted',
          isLocked: false,
          lockReason: undefined,
          isOnline: false,
          deviceSessionId: undefined,
          submittedAt: new Date().toISOString(),
          timeRemainingSeconds: 0,
          isPassed: s.finalScore >= kkm,
          adminActionAt: now
        };
      }
      return s;
    }));
    onAddAuditLog('PAKSA_KUMPUL_JAWABAN', `Memaksa kumpul lembar jawaban siswa: ${studentName}`);
  };

  // Student CRUD
  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentNis || !newStudentName) return;
    const cls = classes.find(c => c.id === newStudentClassId);
    const newStd: Student = {
      id: `std-${Date.now()}`,
      nis: newStudentNis.trim(),
      name: newStudentName.trim(),
      classId: newStudentClassId,
      className: cls ? cls.name : 'VII-A',
      gender: newStudentGender,
      roomNumber: 'Ruang 01',
      seatNumber: `${students.length + 1}`
    };
    onUpdateStudents([...students, newStd]);
    onAddAuditLog('TAMBAH_SISWA', `Menambahkan siswa baru: ${newStd.name} (NIS ${newStd.nis})`);
    setNewStudentNis('');
    setNewStudentName('');
    setShowAddStudentModal(false);
  };

  const handleImportExcelStudents = (newStudents: Student[]) => {
    onUpdateStudents([...students, ...newStudents]);
    onAddAuditLog('IMPOR_SISWA_EXCEL', `Berhasil mengimpor ${newStudents.length} siswa baru dari Excel`);
    setShowStudentExcelImportModal(false);
    alert(`Berhasil mengimpor ${newStudents.length} data siswa dari file Excel.`);
  };

  const handleSaveEditedStudent = (updatedStudent: Student) => {
    onUpdateStudents(students.map(s => s.id === updatedStudent.id ? updatedStudent : s));
    onAddAuditLog('EDIT_SISWA', `Memperbarui data siswa: ${updatedStudent.name} (NIS ${updatedStudent.nis})`);
    setEditingStudent(null);
  };

  const handleDeleteStudent = (id: string, name: string) => {
    if (confirm(`Yakin ingin menghapus data siswa: ${name}?`)) {
      onUpdateStudents(students.filter(s => s.id !== id));
      onAddAuditLog('HAPUS_SISWA', `Menghapus data siswa: ${name}`);
    }
  };

  // Teacher CRUD
  const handleAddNewTeacher = (newTeacher: UserAccount) => {
    onUpdateTeachers([...teachers, newTeacher]);
    onAddAuditLog('TAMBAH_GURU', `Menambahkan guru baru: ${newTeacher.name} (NIP ${newTeacher.usernameOrNip})`);
    setShowAddTeacherModal(false);
    alert(`Guru ${newTeacher.name} berhasil didaftarkan ke sistem.`);
  };

  const handleSaveEditedTeacher = (updatedTeacher: UserAccount) => {
    onUpdateTeachers(teachers.map(t => t.id === updatedTeacher.id ? updatedTeacher : t));
    onAddAuditLog('EDIT_GURU', `Memperbarui data dan penugasan guru: ${updatedTeacher.name} (NIP ${updatedTeacher.usernameOrNip})`);
    setEditingTeacher(null);
  };

  const handleDeleteTeacher = (id: string, name: string) => {
    if (confirm(`Hapus guru ${name} dari sistem?`)) {
      onUpdateTeachers(teachers.filter(t => t.id !== id));
      onAddAuditLog('HAPUS_GURU', `Menghapus guru: ${name}`);
    }
  };

  // Subject CRUD & Teacher Assignment
  const handleSaveSubject = (savedSubject: Subject, selectedTeacherIds: string[]) => {
    const exists = subjects.some(s => s.id === savedSubject.id);
    let updatedSubjects: Subject[];
    if (exists) {
      updatedSubjects = subjects.map(s => s.id === savedSubject.id ? savedSubject : s);
    } else {
      updatedSubjects = [...subjects, savedSubject];
    }
    onUpdateSubjects(updatedSubjects);

    // Sync teacher assignments
    const updatedTeachers = teachers.map(t => {
      const isAssigned = selectedTeacherIds.includes(t.id);
      let subIds = t.assignedSubjectIds || [];
      if (isAssigned && !subIds.includes(savedSubject.id)) {
        subIds = [...subIds, savedSubject.id];
      } else if (!isAssigned && subIds.includes(savedSubject.id)) {
        subIds = subIds.filter(id => id !== savedSubject.id);
      }
      return { ...t, assignedSubjectIds: subIds };
    });
    onUpdateTeachers(updatedTeachers);

    onAddAuditLog('SIMPAN_MAPEL', `Menyimpan mata pelajaran: ${savedSubject.name} (${savedSubject.code})`);
    setShowSubjectModal(false);
    setEditingSubject(null);
    alert(`Mata pelajaran "${savedSubject.name}" dan penugasan guru berhasil disimpan.`);
  };

  const handleDeleteSubject = (subId: string, subName: string) => {
    if (confirm(`Hapus mata pelajaran ${subName}?`)) {
      onUpdateSubjects(subjects.filter(s => s.id !== subId));
      onAddAuditLog('HAPUS_MAPEL', `Menghapus mata pelajaran: ${subName}`);
    }
  };

  // Exam Schedules CRUD (directly persisted to Supabase cbt_exam_schedules)
  const handleSaveExamSchedule = async (savedExam: ExamSchedule): Promise<{ success: boolean; error?: string }> => {
    if (onSaveExamSchedule) {
      const res = await onSaveExamSchedule(savedExam);
      if (res.success) {
        onAddAuditLog(
          'SIMPAN_JADWAL_UJIAN',
          `Menyimpan jadwal ujian ke Supabase: ${savedExam.title} (${savedExam.date} ${savedExam.startTime}-${savedExam.endTime})`
        );
        setShowExamScheduleModal(false);
        setEditingExamSchedule(null);
      }
      return res;
    }

    const exists = exams.some(e => e.id === savedExam.id);
    const updatedExams = exists
      ? exams.map(e => (e.id === savedExam.id ? savedExam : e))
      : [...exams, savedExam];
    onUpdateExams(updatedExams);
    onAddAuditLog('SIMPAN_JADWAL_UJIAN', `Menyimpan jadwal ujian: ${savedExam.title}`);
    setShowExamScheduleModal(false);
    setEditingExamSchedule(null);
    return { success: true };
  };

  const handleToggleExamActive = async (ex: ExamSchedule) => {
    const currentlyActive = ex.isActive !== false && ex.status !== 'draft' && ex.status !== 'finished';
    const nextIsActive = !currentlyActive;
    const updatedExam: ExamSchedule = {
      ...ex,
      isActive: nextIsActive,
      status: nextIsActive ? 'ongoing' : 'draft',
      updatedAt: new Date().toISOString()
    };

    setBusyScheduleId(ex.id);
    try {
      if (onSaveExamSchedule) {
        const res = await onSaveExamSchedule(updatedExam);
        if (res.success) {
          onAddAuditLog(
            nextIsActive ? 'AKTIFKAN_JADWAL_UJIAN' : 'NONAKTIFKAN_JADWAL_UJIAN',
            `${nextIsActive ? 'Mengaktifkan' : 'Menonaktifkan'} jadwal ujian: ${ex.title}`
          );
        }
      } else {
        onUpdateExams(exams.map(item => (item.id === ex.id ? updatedExam : item)));
      }
    } finally {
      setBusyScheduleId(null);
    }
  };

  const handleConfirmRefreshShuffleSalt = async () => {
    const targetExam = shuffleConfirmExam;
    if (!targetExam || busyScheduleId === targetExam.id) return;
    setBusyScheduleId(targetExam.id);
    setSaltFeedbackToast(null);
    try {
      const res = await refreshExamShuffleSaltInSupabase(targetExam);
      const updatedSchedule = res.schedule || targetExam;

      if (!res.success && !res.skipped) {
        setSaltFeedbackToast({
          type: 'error',
          message: `Gagal memperbarui salt pengacakan di Supabase: ${res.error || 'Koneksi bermasalah'}`,
        });
        return;
      }

      if (onSaveExamSchedule) {
        await onSaveExamSchedule(updatedSchedule);
      } else {
        onUpdateExams(exams.map(item => (item.id === targetExam.id ? updatedSchedule : item)));
      }

      onAddAuditLog(
        'ACAK_ULANG_POLA_SOAL',
        `Memperbarui salt pengacakan soal & opsi jadwal "${targetExam.title}" menjadi ${res.newSalt}`
      );
      setSaltFeedbackToast({
        type: 'success',
        message: `Pola pengacakan "${targetExam.title}" berhasil diperbarui (Salt baru: ${res.newSalt}). Seluruh urutan soal dan opsi A–E kini berubah baru.`,
      });
      setShuffleConfirmExam(null);
    } finally {
      setBusyScheduleId(null);
    }
  };

  const handleGenerateScheduleToken = async (ex: ExamSchedule) => {
    if (busyScheduleId === ex.id) return;
    const newToken = generateScheduleToken();
    const updatedExam: ExamSchedule = {
      ...ex,
      token: newToken,
      tokenRequired: true,
      updatedAt: new Date().toISOString(),
    };
    setBusyScheduleId(ex.id);
    setSaltFeedbackToast(null);
    try {
      if (onSaveExamSchedule) {
        const res = await onSaveExamSchedule(updatedExam);
        if (!res.success) {
          setSaltFeedbackToast({
            type: 'error',
            message: `Gagal menyimpan Token Ujian ke Supabase: ${res.error || 'Koneksi bermasalah'}`,
          });
          return;
        }
      } else {
        onUpdateExams(exams.map(item => (item.id === ex.id ? updatedExam : item)));
      }
      onAddAuditLog('PERBARUI_TOKEN_JADWAL', `Membuat Token Ujian baru "${newToken}" untuk jadwal "${ex.title}"`);
      setSaltFeedbackToast({
        type: 'success',
        message: `Token Ujian untuk "${ex.title}" diperbarui menjadi ${newToken} dan tersimpan di Supabase.`,
      });
    } finally {
      setBusyScheduleId(null);
    }
  };

  const handleConfirmDeleteExam = async () => {
    const targetExam = deleteConfirmExam;
    if (!targetExam || busyScheduleId === targetExam.id) return;
    setBusyScheduleId(targetExam.id);
    setSaltFeedbackToast(null);
    try {
      if (onDeleteExamSchedule) {
        const res = await onDeleteExamSchedule(targetExam.id, targetExam.title);
        if (!res.success) {
          setSaltFeedbackToast({
            type: 'error',
            message: `Gagal menghapus jadwal ujian di Supabase: ${res.error || 'Koneksi bermasalah'}`,
          });
          return;
        }
        onAddAuditLog('HAPUS_JADWAL_UJIAN', `Menghapus jadwal ujian dari Supabase: ${targetExam.title}`);
      } else {
        onUpdateExams(exams.filter(e => e.id !== targetExam.id));
        onAddAuditLog('HAPUS_JADWAL_UJIAN', `Menghapus jadwal ujian: ${targetExam.title}`);
      }
      setDeleteConfirmExam(null);
      setSaltFeedbackToast({
        type: 'success',
        message: `Jadwal "${targetExam.title}" berhasil dihapus permanen dari database.`,
      });
    } finally {
      setBusyScheduleId(null);
    }
  };

  const handleConfirmPushAllQuestionsToSupabase = async () => {
    if (isPushingQuestionsToSupabase) return;
    const allLocalQuestions = questionBank.questions || [];
    if (allLocalQuestions.length === 0) {
      setQuestionBankToast({
        type: 'error',
        message: 'Bank soal lokal kosong — tidak ada butir soal untuk diunggah ke Supabase.',
      });
      setShowPushQuestionsModal(false);
      return;
    }

    setIsPushingQuestionsToSupabase(true);
    setPushQuestionsProgress({ uploaded: 0, total: allLocalQuestions.length });
    setQuestionBankToast(null);
    try {
      const res = await upsertMultipleQuestionsToSupabase(allLocalQuestions, {
        chunkSize: 20,
        onProgress: (uploaded, total) => {
          setPushQuestionsProgress({ uploaded, total });
        },
      });

      if (!res.success) {
        setQuestionBankToast({
          type: 'error',
          message: `Gagal mengunggah bank soal ke Supabase (${res.uploadedCount || 0}/${res.totalCount || allLocalQuestions.length} terunggah): ${res.error || 'Koneksi bermasalah'}`,
        });
        return;
      }

      const uploadedTotal = res.uploadedCount ?? allLocalQuestions.length;
      onAddAuditLog(
        'PUSH_BANK_SOAL_SUPABASE',
        `Mengunggah ${uploadedTotal} butir soal lokal ke tabel cbt_questions Supabase`
      );
      setQuestionBankToast({
        type: 'success',
        message: `Berhasil mengunggah ${uploadedTotal} butir soal lokal (beserta gambar, opsi, dan kunci jawaban) ke tabel cbt_questions Supabase!`,
      });
      setShowPushQuestionsModal(false);
    } finally {
      setIsPushingQuestionsToSupabase(false);
      setPushQuestionsProgress(null);
    }
  };

  // Helper: only auto-recalculate touched packages whose mode is explicitly set to 'auto'
  const applyAutoWeightsForExplicitAutoPackages = (
    questionsList: Question[],
    touchedKeys: Set<string>,
    modesMap: Record<string, PackageScoringMode>
  ): Question[] => {
    let result = questionsList;
    touchedKeys.forEach(pkgKey => {
      if (modesMap[pkgKey] === 'auto') {
        const [subId, gradeBucket] = pkgKey.split('::');
        const clsScope =
          gradeBucket === 'VIII' ? 'cls-8' : gradeBucket === 'IX' ? 'cls-9' : gradeBucket === 'VII' ? 'cls-1' : 'all';
        result = recalculateAllQuestionWeights(result, { subjectId: subId, classId: clsScope });
      }
    });
    return result;
  };

  // Inline quick score edit directly on Bank Soal row -> switches package to Manual so it is NEVER overwritten
  const handleInlineUpdatePointsQ = (targetQ: Question, nextPoints: number) => {
    const cleanPoints = roundScore2(Math.max(0, nextPoints));
    const pkgKey = getQuestionPackageKey(targetQ);
    const updatedQuestions = questionBank.questions.map(item =>
      item.id === targetQ.id ? { ...item, points: cleanPoints } : item
    );
    const nextModes: Record<string, PackageScoringMode> = {
      ...(questionBank.packageScoringModes || {}),
      [pkgKey]: 'manual'
    };
    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updatedQuestions.length,
      questions: updatedQuestions,
      packageScoringModes: nextModes,
      weightSchemaVersion: 2
    });
    onAddAuditLog(
      'UBAH_BOBOT_MANUAL',
      `Operator mengubah bobot skor soal #${targetQ.number} (${targetQ.subjectId || 'mapel'}) menjadi ${formatPointsDisplay(cleanPoints)} poin (Mode Manual)`
    );
  };

  const handleToggleOperatorScoringMode = (nextMode: PackageScoringMode) => {
    const targetSubIds =
      selectedQSubjectFilter !== 'all' ? [selectedQSubjectFilter] : subjects.map(s => s.id);
    const targetClassIds =
      selectedQClassFilter !== 'all' ? [selectedQClassFilter] : ['cls-1', 'cls-8', 'cls-9'];
    const nextModes: Record<string, PackageScoringMode> = {
      ...(questionBank.packageScoringModes || {})
    };
    targetSubIds.forEach(subId => {
      targetClassIds.forEach(clsId => {
        nextModes[buildPackageKeyFromFilter(subId, clsId)] = nextMode;
      });
    });

    let updatedQuestions = questionBank.questions;
    if (nextMode === 'auto') {
      updatedQuestions = recalculateAllQuestionWeights(questionBank.questions, {
        subjectId: selectedQSubjectFilter,
        classId: selectedQClassFilter
      });
    }

    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updatedQuestions.length,
      questions: updatedQuestions,
      packageScoringModes: nextModes,
      weightSchemaVersion: 2
    });
    onAddAuditLog(
      'UBAH_MODE_PENSKORAN',
      `Operator mengubah mode penskoran (Mapel: ${selectedQSubjectFilter}, Kelas: ${selectedQClassFilter}) ke ${nextMode === 'auto' ? 'Mode Otomatis (100 / 80+20)' : 'Mode Manual (Kustom)'}`
    );
  };

  // Questions Management
  const handleSaveSingleQuestion = (question: Question, targetSubjectId: string, targetClassId: string) => {
    const existingIndex = questionBank.questions.findIndex(q => q.id === question.id);
    const prevQ = existingIndex >= 0 ? questionBank.questions[existingIndex] : undefined;
    let rawUpdatedQuestions: Question[];

    const finalSubjectId = targetSubjectId || (selectedQSubjectFilter !== 'all' ? selectedQSubjectFilter : 'sbj-mat');
    const finalClassId = targetClassId || (selectedQClassFilter !== 'all' ? selectedQClassFilter : 'cls-1');
    const derivedGrade = (finalClassId === 'cls-8' || finalClassId === 'cls-8a' || finalClassId === 'cls-8b')
      ? 'VIII'
      : (finalClassId === 'cls-9' ? 'IX' : 'VII');

    const preparedQuestion: Question = {
      ...question,
      points: roundScore2(Math.max(0, Number(question.points) || 0)),
      subjectId: finalSubjectId,
      classId: finalClassId,
      grade: derivedGrade,
      bankId: `qbank-${finalSubjectId}`
    };

    if (existingIndex >= 0) {
      rawUpdatedQuestions = [...questionBank.questions];
      rawUpdatedQuestions[existingIndex] = preparedQuestion;
      onAddAuditLog('EDIT_SOAL', `Operator memperbarui soal #${preparedQuestion.number} (${preparedQuestion.type}, ${formatPointsDisplay(preparedQuestion.points)} poin)`);
    } else {
      preparedQuestion.number = questionBank.questions.length + 1;
      rawUpdatedQuestions = [...questionBank.questions, preparedQuestion];
      onAddAuditLog('TAMBAH_SOAL', `Operator menambahkan soal baru untuk mapel ${finalSubjectId} (${preparedQuestion.type}, ${formatPointsDisplay(preparedQuestion.points)} poin)`);
    }

    const pkgKey = getQuestionPackageKey(preparedQuestion);
    const prevPointsChangedManually =
      prevQ !== undefined && Math.abs(roundScore2(prevQ.points) - preparedQuestion.points) > 0.001;
    const currentModes: Record<string, PackageScoringMode> = {
      ...(questionBank.packageScoringModes || {})
    };
    if (prevPointsChangedManually) {
      currentModes[pkgKey] = 'manual';
    }

    const touchedKeys = new Set([pkgKey]);
    if (prevQ) touchedKeys.add(getQuestionPackageKey(prevQ));

    const updatedQuestions = applyAutoWeightsForExplicitAutoPackages(
      rawUpdatedQuestions,
      touchedKeys,
      currentModes
    );
    const savedFinal = updatedQuestions.find(q => q.id === preparedQuestion.id) || preparedQuestion;

    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updatedQuestions.length,
      questions: updatedQuestions,
      packageScoringModes: currentModes,
      weightSchemaVersion: 2
    });
    setEditingQuestion(null);
    setShowQuestionEditorModal(false);
    alert(`Soal berhasil disimpan (Bobot skor: ${formatPointsDisplay(savedFinal.points)} poin) dan langsung disinkronkan ke paket ujian peserta.`);
  };

  const handleSaveImportedQuestions = (imported: Question[], targetSubjectId: string, targetClassId: string) => {
    const finalSubjectId = targetSubjectId || (selectedQSubjectFilter !== 'all' ? selectedQSubjectFilter : 'sbj-mat');
    const finalClassId = targetClassId || (selectedQClassFilter !== 'all' ? selectedQClassFilter : 'cls-1');
    const derivedGrade = (finalClassId === 'cls-8' || finalClassId === 'cls-8a' || finalClassId === 'cls-8b')
      ? 'VIII'
      : (finalClassId === 'cls-9' ? 'IX' : 'VII');
    const startingNum = questionBank.questions.length + 1;

    const renumbered = imported.map((q, idx) => ({
      ...q,
      subjectId: finalSubjectId,
      classId: finalClassId,
      grade: derivedGrade,
      bankId: `qbank-${finalSubjectId}`,
      number: startingNum + idx
    }));
    const pkgKey = buildPackageKeyFromFilter(finalSubjectId, finalClassId);
    const updated = applyAutoWeightsForExplicitAutoPackages(
      [...questionBank.questions, ...renumbered],
      new Set([pkgKey]),
      questionBank.packageScoringModes || {}
    );

    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updated.length,
      questions: updated
    });
    onAddAuditLog('IMPOR_SOAL_MASSAL', `Operator berhasil mengimpor ${imported.length} butir soal baru ke mapel ${finalSubjectId}`);
    alert(`Berhasil menambahkan ${imported.length} butir soal ke bank soal mapel terpilih. Anda dapat mengubah skor tiap nomor secara manual atau menekan "Hitung Ulang Bobot Otomatis".`);
  };

  const handleToggleSelectQ = (qId: string) => {
    setSelectedQIds(prev => 
      prev.includes(qId) ? prev.filter(id => id !== qId) : [...prev, qId]
    );
  };

  const handleToggleSelectAllQ = (visibleQuestions: Question[]) => {
    const visibleIds = visibleQuestions.map(q => q.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedQIds.includes(id));
    if (allSelected) {
      setSelectedQIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedQIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkDeleteQ = () => {
    if (selectedQIds.length === 0) return;
    if (confirm(`Apakah Anda yakin ingin menghapus ${selectedQIds.length} butir soal terpilih? Tindakan ini tidak dapat dibatalkan.`)) {
      const touchedKeys = new Set(
        questionBank.questions
          .filter(q => selectedQIds.includes(q.id))
          .map(q => getQuestionPackageKey(q))
      );
      const remainingQuestions = applyAutoWeightsForExplicitAutoPackages(
        questionBank.questions.filter(q => !selectedQIds.includes(q.id)),
        touchedKeys,
        questionBank.packageScoringModes || {}
      );
      onUpdateQuestionBank({
        ...questionBank,
        totalQuestions: remainingQuestions.length,
        questions: remainingQuestions
      });
      onAddAuditLog('HAPUS_SOAL_MASSAL', `Operator menghapus ${selectedQIds.length} butir soal secara massal`);
      setSelectedQIds([]);
      alert(`Berhasil menghapus ${selectedQIds.length} butir soal.`);
    }
  };

  const handleDeleteQuestion = (qId: string) => {
    if (confirm('Hapus butir soal ini dari bank soal?')) {
      const targetQ = questionBank.questions.find(q => q.id === qId);
      const touchedKeys = new Set(targetQ ? [getQuestionPackageKey(targetQ)] : []);
      const filtered = applyAutoWeightsForExplicitAutoPackages(
        questionBank.questions.filter(q => q.id !== qId),
        touchedKeys,
        questionBank.packageScoringModes || {}
      );
      onUpdateQuestionBank({
        ...questionBank,
        totalQuestions: filtered.length,
        questions: filtered
      });
      setSelectedQIds(prev => prev.filter(id => id !== qId));
      onAddAuditLog('HAPUS_SOAL', `Operator menghapus butir soal`);
    }
  };

  const handleDuplicateQuestion = (q: Question) => {
    const dup: Question = {
      ...q,
      id: `q-${Date.now()}`,
      number: questionBank.questions.length + 1,
      prompt: `${q.prompt} (Salinan)`
    };
    const updated = applyAutoWeightsForExplicitAutoPackages(
      [...questionBank.questions, dup],
      new Set([getQuestionPackageKey(dup)]),
      questionBank.packageScoringModes || {}
    );
    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updated.length,
      questions: updated
    });
    onAddAuditLog('DUPLIKAT_SOAL', `Operator menduplikasi butir soal #${q.number}`);
  };

  const handleRecalculateBankWeights = () => {
    if (
      !confirm(
        'Hitung ulang bobot seluruh soal pada paket yang sedang ditampilkan secara otomatis (100 poin tanpa esai, atau 80 PG + 20 Esai = 100 poin)? Bobot kustom manual pada paket ini akan diganti.'
      )
    ) {
      return;
    }
    const updated = recalculateAllQuestionWeights(questionBank.questions, {
      subjectId: selectedQSubjectFilter,
      classId: selectedQClassFilter
    });
    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updated.length,
      questions: updated,
      weightSchemaVersion: 2
    });
    onAddAuditLog(
      'HITUNG_ULANG_BOBOT_SOAL',
      `Operator menghitung ulang bobot soal otomatis (Mapel: ${selectedQSubjectFilter}, Kelas: ${selectedQClassFilter})`
    );
    alert('Bobot soal pada paket terpilih telah dihitung ulang secara otomatis (100 poin tanpa esai, atau 80 PG + 20 Esai = 100 poin).');
  };

  const handleRecalculateSavedScores = async (targetSubjectId: string) => {
    if (isRecalculatingScores) return;
    const subjectObj = subjects.find(s => s.id === targetSubjectId);
    const matchingExamIds = new Set(
      exams.filter(e => e.subjectId === targetSubjectId).map(e => e.id)
    );

    if (
      !confirm(
        `Hitung ulang seluruh nilai tersimpan untuk mata pelajaran "${subjectObj?.name || targetSubjectId}" berdasarkan bobot skor aktual per nomor soal yang tersimpan saat ini (termasuk skor manual)?`
      )
    ) {
      return;
    }

    setIsRecalculatingScores(true);
    try {
      // Strictly use actual configured questionBank.questions points (manual or auto) without overwriting!
      const actualQuestions = questionBank.questions;
      const changedSessions: StudentExamSession[] = [];
      let checkedCount = 0;

      // Monitoring polls omit `answers_json` to save egress; fetch full answers on-demand strictly for recalculation
      let sourceSessions = sessions;
      if (isSupabaseConfigured) {
        const fullRes = await fetchExamResultsWithStatusFromSupabase({ includeAnswers: true });
        if (fullRes.sessions && fullRes.sessions.length > 0) {
          const fullByKey = new Map(
            fullRes.sessions.map(s => [`${(s.nis || s.studentId).trim()}__${s.examId}`, s])
          );
          sourceSessions = sessions.map(sess => {
            const key = `${(sess.nis || sess.studentId).trim()}__${sess.examId}`;
            const remoteFull = fullByKey.get(key);
            return remoteFull ? { ...sess, answers: remoteFull.answers } : sess;
          });
        }
      }

      const nextSessions = sourceSessions.map(sess => {
        if (!matchingExamIds.has(sess.examId)) return sess;
        if (
          selectedClassFilter !== 'all' &&
          !isQuestionMatchingClass(selectedClassFilter, undefined, sess.classId)
        ) {
          return sess;
        }
        checkedCount++;
        const { session: recalculated, changed } = recalculateSessionWithQuestionBank(
          sess,
          actualQuestions,
          exams,
          resultsKkm
        );
        if (changed) {
          changedSessions.push(recalculated);
        }
        return recalculated;
      });

      if (changedSessions.length > 0) {
        onUpdateSessions(nextSessions);
        if (isSupabaseConfigured) {
          await syncMultipleSessionsWithDetails(changedSessions, {
            batchSize: 15,
            batchDelayMs: 500,
          });
        }
        onAddAuditLog(
          'HITUNG_ULANG_NILAI_TERSIMPAN',
          `Operator menghitung ulang ${changedSessions.length} nilai siswa pada mapel ${subjectObj?.name || targetSubjectId} sesuai bobot skor aktual per nomor soal`
        );
        alert(
          `Berhasil menghitung ulang ${changedSessions.length} dari ${checkedCount} sesi ujian siswa (${subjectObj?.name || targetSubjectId}) sesuai bobot skor aktual per nomor soal${isSupabaseConfigured ? ' dan disinkronkan ke Supabase' : ''}.`
        );
      } else {
        alert(
          `Semua ${checkedCount} sesi ujian tersimpan untuk ${subjectObj?.name || targetSubjectId} sudah sesuai dengan bobot skor aktual soal saat ini.`
        );
      }
    } finally {
      setIsRecalculatingScores(false);
    }
  };

  const filteredStudents = students.filter(s => {
    const matchClass = selectedClassFilter === 'all' || s.classId === selectedClassFilter;
    const matchSearch = s.name.toLowerCase().includes(studentSearch.toLowerCase()) || s.nis.includes(studentSearch);
    return matchClass && matchSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Bar Navigation for Operator */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Dashboard Operator CBT
            </h2>
            <span className="text-xs bg-blue-100 text-blue-800 font-semibold px-2 py-0.5 rounded">
              Akses Penuh
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {schoolSetting.name} · Tahun Ajaran {schoolSetting.academicYear} ({schoolSetting.semester})
          </p>
        </div>

        {/* Dynamic Token Widget for Operator */}
        <div className="flex items-center gap-3 bg-gradient-to-r from-blue-900 to-indigo-900 text-white px-4 py-2.5 rounded-xl shadow-sm border border-blue-800">
          <div>
            <div className="text-[10px] text-blue-200 uppercase tracking-wider font-semibold">
              Kode Unik Siswa (Server)
            </div>
            <div className="text-lg font-mono font-bold tracking-widest text-amber-300">
              {tokenInfo.token}
            </div>
          </div>
          <div className="text-right border-l border-white/20 pl-3">
            <div className="text-[10px] text-blue-200">Berganti dalam:</div>
            <div className="text-xs font-mono font-bold text-white flex items-center justify-end gap-1">
              <Clock className="w-3 h-3 text-amber-300" />
              {tokenInfo.expiresInSeconds}s
            </div>
          </div>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto print:hidden">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Ringkasan
        </button>
        <button
          onClick={() => setActiveTab('monitoring')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors flex items-center gap-1.5 ${
            activeTab === 'monitoring' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>Monitor Real-Time ({activeExaminees})</span>
          {lockedExaminees > 0 && (
            <span className="px-1.5 py-0.2 bg-rose-600 text-white text-[10px] font-bold rounded-full">
              {lockedExaminees} Terkunci
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('students')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'students' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Data Siswa ({students.length})
        </button>
        <button
          onClick={() => setActiveTab('teachers')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'teachers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Data Guru ({teachers.length})
        </button>
        <button
          onClick={() => setActiveTab('subjects')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'subjects' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Mata Pelajaran ({subjects.length})
        </button>
        <button
          onClick={() => setActiveTab('questions')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'questions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Bank Soal ({questionBank.questions.length})
        </button>
        <button
          onClick={() => setActiveTab('schedules')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'schedules' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Jadwal Ujian ({exams.length})
        </button>
        <button
          onClick={() => setActiveTab('results')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'results' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Rekap Nilai
        </button>
        <button
          onClick={() => setActiveTab('cards')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Kartu Ujian & Absensi
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'logs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Audit Log
        </button>
        <button
          onClick={() => setActiveTab('settings')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'settings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Pengaturan
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-medium text-slate-500">Total Siswa Terdaftar</div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{totalStudents}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Kelas 7, 8A, 8B, 9</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-medium text-slate-500">Guru / Pengawas</div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{totalTeachers}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Semua Mata Pelajaran</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-medium text-slate-500">Sedang Mengerjakan</div>
              <div className="text-2xl font-bold font-mono text-blue-600 mt-1">{activeExaminees}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Sesi Ujian Aktif</div>
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="text-xs font-medium text-slate-500">Terkunci / Curang</div>
              <div className="text-2xl font-bold font-mono text-rose-600 mt-1">{lockedExaminees}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Perlu Tindakan Pengawas</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Jadwal Ujian Aktif</h3>
                <p className="text-xs text-slate-500">
                  {exams[0]?.title} · {exams[0]?.subjectName} · Durasi {exams[0]?.durationMinutes} Menit
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowExamScheduleModal(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs"
                >
                  + Tambah Jadwal Ujian
                </button>
                <button
                  onClick={() => setActiveTab('monitoring')}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors border border-blue-200"
                >
                  Monitor Real-Time →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="font-semibold text-slate-700">Sudah Mengumpulkan:</span>
                <p className="text-base font-bold font-mono text-emerald-600 mt-0.5">{completedExaminees} Siswa</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="font-semibold text-slate-700">Sedang Ujian:</span>
                <p className="text-base font-bold font-mono text-blue-600 mt-0.5">{activeExaminees} Siswa</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="font-semibold text-slate-700">Belum Memulai:</span>
                <p className="text-base font-bold font-mono text-slate-600 mt-0.5">
                  {totalStudents - activeExaminees - completedExaminees - lockedExaminees} Siswa
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MONITORING REAL-TIME */}
      {activeTab === 'monitoring' && (() => {
        const maxViolationsAllowed = schoolSetting.maxViolations || 3;
        const lockedOrViolatedSessions = sessions.filter(
          s =>
            s.isLocked ||
            s.status === 'locked' ||
            s.violationsCount > 0 ||
            (s.floatingWindowCount || 0) >= 3 ||
            (isSessionCompleted(s.status) && Boolean(s.lockReason))
        );

        const getMonitorPriority = (s: StudentExamSession) => {
          if (s.isLocked || s.status === 'locked') return 0;
          if (
            isSessionCompleted(s.status) &&
            ((s.floatingWindowCount || 0) >= 3 ||
              (s.logoutCount || 0) >= 3 ||
              s.violationsCount >= maxViolationsAllowed ||
              Boolean(s.lockReason))
          ) {
            return 0;
          }
          if (s.violationsCount > 0 && s.status === 'in_progress') return 1;
          if (s.status === 'in_progress') return 2;
          if (isSessionCompleted(s.status)) return 3;
          if (s.isOnline) return 4;
          return 5;
        };

        const filteredMonitoringSessions = sessions
          .filter(s => {
            const matchClass = monitorClassFilter === 'all' || s.classId === monitorClassFilter;
            const matchExam = monitorExamFilter === 'all' || s.examId === monitorExamFilter;
            const matchSearch =
              !monitorSearch.trim() ||
              s.studentName.toLowerCase().includes(monitorSearch.toLowerCase()) ||
              s.nis.includes(monitorSearch.trim()) ||
              (s.examTitle || '').toLowerCase().includes(monitorSearch.toLowerCase());
            const isLockedFlag = s.isLocked || s.status === 'locked';
            const effectiveStatus = isLockedFlag
              ? 'locked'
              : isSessionCompleted(s.status)
                ? 'submitted'
                : s.status === 'in_progress'
                  ? 'in_progress'
                  : 'not_started';
            const matchStatus =
              monitorStatusFilter === 'all'
                ? true
                : monitorStatusFilter === 'violations'
                  ? isLockedFlag || s.violationsCount > 0
                  : effectiveStatus === monitorStatusFilter;
            return matchClass && matchExam && matchSearch && matchStatus;
          })
          .sort((a, b) => {
            const pDiff = getMonitorPriority(a) - getMonitorPriority(b);
            if (pDiff !== 0) return pDiff;
            const hbDiff = (b.lastHeartbeat || 0) - (a.lastHeartbeat || 0);
            if (hbDiff !== 0) return hbDiff;
            return a.studentName.localeCompare(b.studentName);
          });

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Pemantauan Ujian Siswa Secara Real-Time
                  </h3>
                  <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                    isSupabaseConfigured && realtimeStatus === 'PAUSED'
                      ? 'text-amber-700 bg-amber-50 border-amber-200'
                      : isSupabaseConfigured
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : 'text-blue-700 bg-blue-50 border-blue-200'
                  }`}>
                    <Radio className={`w-3 h-3 ${realtimeStatus === 'PAUSED' ? '' : 'animate-pulse'}`} />
                    {isSupabaseConfigured
                      ? realtimeStatus === 'PAUSED'
                        ? `Hemat Kuota · Jeda (Tab Tidak Aktif)`
                        : `Hemat Kuota · Auto-Refresh 45d${lastSyncTime ? ` · ${lastSyncTime}` : ''}`
                      : `Auto-Sync Lokal${lastSyncTime ? ` (${lastSyncTime})` : ''}`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pantau status login, progres soal per mapel, pelanggaran (maks {maxViolationsAllowed}x), nilai sementara/akhir, serta buka kunci atau reset akun siswa.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onRefreshFromSupabase && (
                  <button
                    onClick={handleManualRefreshSupabase}
                    disabled={isRefreshingSupabase}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                    title="Tarik data sesi & pelanggaran terbaru dari Supabase"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshingSupabase ? 'animate-spin' : ''}`} />
                    {isRefreshingSupabase ? 'Memuat...' : 'Refresh Supabase'}
                  </button>
                )}
                <button
                  onClick={handleOpenResetBatch}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer"
                  title="Reset hasil ulangan untuk seluruh siswa atau per kelas"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                  Reset Semua Hasil Ulangan
                </button>
              </div>
            </div>

            {!isSupabaseConfigured && supabaseConfigError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Konfigurasi Supabase Belum Aktif:</span>
                  <span className="font-mono text-[11px] break-words">{supabaseConfigError}</span>
                </div>
              </div>
            )}

            {supabaseError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Gagal Sinkronisasi Supabase:</span>
                  <span className="font-mono text-[11px] break-words">{supabaseError}</span>
                </div>
              </div>
            )}

            {/* Real-Time Violation & Lock Alert Banner */}
            {lockedOrViolatedSessions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-rose-800 text-xs font-bold">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      Peringatan Real-Time: {lockedExaminees} siswa terkunci ({maxViolationsAllowed}/{maxViolationsAllowed} pelanggaran), {violatedExaminees} total catatan pelanggaran terdeteksi.
                    </span>
                  </div>
                  <button
                    onClick={() => setMonitorStatusFilter(monitorStatusFilter === 'violations' ? 'all' : 'violations')}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white text-rose-700 border border-rose-300 rounded-md hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    {monitorStatusFilter === 'violations' ? 'Tampilkan Semua Siswa' : 'Filter Siswa Bermasalah'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {lockedOrViolatedSessions
                    .filter(
                      s =>
                        s.isLocked ||
                        s.status === 'locked' ||
                        s.violationsCount >= maxViolationsAllowed ||
                        (s.floatingWindowCount || 0) >= 3 ||
                        (isSessionCompleted(s.status) && Boolean(s.lockReason))
                    )
                    .map(ls => {
                      const lsExam = exams.find(e => e.id === ls.examId);
                      const isUnlocking = isUnlockingId === ls.id;
                      const isResuming = isResumingId === ls.id;
                      const lsDone = isSessionCompleted(ls.status);
                      const lsCooldown = calculateUnlockCooldown(ls.lockCount || 1);
                      return (
                        <div
                          key={`${ls.nis}_${ls.examId}_${ls.id}`}
                          className="flex flex-wrap items-center gap-2 bg-white border border-rose-300 rounded-lg px-2.5 py-1.5 text-xs shadow-2xs"
                        >
                          <div>
                            <span className="font-bold text-slate-900">{ls.studentName}</span>
                            <span className="text-slate-500 ml-1">({ls.className}{(lsExam?.subjectName || ls.examTitle) ? ` · ${lsExam?.subjectName || ls.examTitle}` : ''})</span>
                            <span className="ml-1.5 font-mono text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                              {ls.violationsCount}/{maxViolationsAllowed}
                            </span>
                            {lsDone ? (
                              <span className="ml-1 text-[10px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                                Auto-Submit Pelanggaran
                              </span>
                            ) : (
                              <>
                                <span className="ml-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                  {(ls.floatingWindowCount || 0) >= 3
                                    ? '3x Floating Window'
                                    : `Blokir ke-${lsCooldown.lockCount}`}
                                </span>
                                <span className="ml-1 font-mono text-[10px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                                  Sisa Waktu Dibekukan: {formatRemainingMMSS(ls.frozenRemainingSeconds ?? ls.timeRemainingSeconds)}
                                </span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setResumeConfirmSession(ls)}
                            disabled={isResuming}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-60"
                            title="Izinkan siswa melanjutkan ujian dengan sisa waktu utuh, jawaban dipertahankan & pelanggaran di-reset ke 0"
                          >
                            <PlayCircle className="w-3 h-3" />
                            {isResuming ? 'Memproses...' : 'Izinkan Melanjutkan'}
                          </button>
                          {!lsDone && (
                            <button
                              type="button"
                              onClick={() => void handleUnlockSession(ls.id, ls.studentName)}
                              disabled={isUnlocking}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 rounded hover:bg-amber-200 transition-colors cursor-pointer disabled:opacity-60"
                              title={`Buka kunci dengan sanksi masa tunggu ${lsCooldown.penaltyMinutes} menit`}
                            >
                              <Unlock className="w-3 h-3" />
                              {isUnlocking ? 'Membuka...' : 'Buka Kunci'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenResetSingle(ls)}
                            className="px-2 py-1 text-[11px] font-semibold bg-rose-100 text-rose-800 rounded hover:bg-rose-200 transition-colors cursor-pointer"
                          >
                            Reset Akun
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {resumeFeedbackToast && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                  resumeFeedbackToast.type === 'success'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {resumeFeedbackToast.type === 'success' ? (
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{resumeFeedbackToast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setResumeFeedbackToast(null)}
                  className="text-slate-500 hover:text-slate-800 font-bold text-xs px-1.5 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            )}

            {/* Monitoring Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
              <div className="relative flex-1 w-full">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={monitorSearch}
                  onChange={e => setMonitorSearch(e.target.value)}
                  placeholder="Cari NIS atau Nama Siswa..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-500 text-xs"
                />
              </div>
              <select
                value={monitorClassFilter}
                onChange={e => setMonitorClassFilter(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700 text-xs outline-none"
              >
                <option value="all">Semua Kelas ({sessions.length} Sesi)</option>
                {classes.map(c => (
                  <option key={c.id} value={c.id}>Kelas {c.name}</option>
                ))}
              </select>
              <select
                value={monitorExamFilter}
                onChange={e => setMonitorExamFilter(e.target.value)}
                className="w-full sm:w-auto max-w-full sm:max-w-[230px] px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700 text-xs outline-none"
              >
                <option value="all">Semua Jadwal / Mapel ({exams.length})</option>
                {exams.map(ex => (
                  <option key={ex.id} value={ex.id}>
                    {ex.subjectName} — {ex.title}
                  </option>
                ))}
              </select>
              <select
                value={monitorStatusFilter}
                onChange={e => setMonitorStatusFilter(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700 text-xs outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="locked">Terkunci 3/3 ({lockedExaminees})</option>
                <option value="violations">Ada Pelanggaran ≥1x ({violatedExaminees})</option>
                <option value="in_progress">Mengerjakan ({activeExaminees})</option>
                <option value="submitted">Selesai ({completedExaminees})</option>
                <option value="not_started">Belum Login / Belum Mulai</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold">NIS</th>
                    <th className="py-2.5 px-3 font-semibold">Nama Siswa & Mapel</th>
                    <th className="py-2.5 px-3 font-semibold">Kelas</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Progres Soal</th>
                    <th className="py-2.5 px-3 font-semibold">Pelanggaran</th>
                    <th className="py-2.5 px-3 font-semibold">Nilai</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tindakan Pengawas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMonitoringSessions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                        Tidak ada siswa yang sesuai dengan filter pemantauan saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredMonitoringSessions.map(s => {
                      const answeredFromMap = Object.values(s.answers || {}).filter(
                        a => a && a.answer !== '' && (!Array.isArray(a.answer) || a.answer.length > 0)
                      ).length;
                      const answeredCount = Math.max(answeredFromMap, s.answeredCount || 0);

                      const matchingExam = exams.find(e => e.id === s.examId);
                      const examLabel = matchingExam?.subjectName || s.examTitle || 'Ujian CBT';
                      const examTitleSub = matchingExam?.title && matchingExam.title !== examLabel ? matchingExam.title : (s.examTitle && s.examTitle !== examLabel ? s.examTitle : '');
                      const examQuestionsCount = matchingExam
                        ? questionBank.questions.filter(q => {
                            const matchSubject =
                              !matchingExam.subjectId ||
                              q.subjectId === matchingExam.subjectId ||
                              (matchingExam.questionBankId && q.bankId === matchingExam.questionBankId);
                            const matchClass = isQuestionMatchingClass(q.classId, q.grade, s.classId);
                            return matchSubject && matchClass;
                          }).length
                        : questionBank.questions.length;

                      const totalQ = examQuestionsCount > 0 ? examQuestionsCount : (s.totalQuestions || matchingExam?.totalQuestions || 25);
                      const isSessionDone = isSessionCompleted(s.status);
                      const floatingWindowCountNum = Math.max(0, s.floatingWindowCount || 0);
                      const isAutoSubmittedFloating =
                        isSessionDone &&
                        (floatingWindowCountNum >= 3 ||
                          Boolean(s.lockReason?.toLowerCase().includes('floating window')));
                      const isSessionLocked = !isSessionDone && (s.isLocked || s.status === 'locked');
                      const cooldownRemainingSec =
                        !isSessionLocked &&
                        !isSessionDone &&
                        typeof s.unlockCooldownUntil === 'number' &&
                        s.unlockCooldownUntil > monitorNowMs
                          ? Math.ceil((s.unlockCooldownUntil - monitorNowMs) / 1000)
                          : 0;
                      const isInCooldown = cooldownRemainingSec > 0;
                      const lockCountNum = Math.max(0, s.lockCount || 0);
                      const logoutCountNum = Math.max(0, s.logoutCount || 0);
                      const isLogoutCooldown =
                        isInCooldown &&
                        logoutCountNum > 0 &&
                        (Boolean(s.lockReason?.includes('Logout')) || lockCountNum === 0);
                      const isEscalatedCooldown =
                        isInCooldown && Boolean(s.lockReason?.includes('Masa Tunggu'));
                      const isAutoSubmittedLogout =
                        isSessionDone &&
                        !isAutoSubmittedFloating &&
                        (logoutCountNum >= 3 || Boolean(s.lockReason?.includes('3x keluar akun')));
                      const canResetAccount =
                        isSessionLocked ||
                        isAutoSubmittedFloating ||
                        isInCooldown ||
                        lockCountNum > 0 ||
                        logoutCountNum > 0 ||
                        floatingWindowCountNum > 0 ||
                        s.violationsCount > 0 ||
                        s.status !== 'not_started' ||
                        isSessionDone ||
                        s.finalScore > 0 ||
                        answeredCount > 0 ||
                        s.isOnline ||
                        Boolean(s.deviceSessionId);

                      return (
                        <tr
                          key={`${s.nis}_${s.examId}_${s.id}`}
                          className={`hover:bg-slate-50/60 ${
                            isSessionLocked || isAutoSubmittedFloating
                              ? 'bg-rose-50/50'
                              : isInCooldown
                                ? 'bg-amber-50/50'
                                : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">{s.nis}</td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isSessionLocked || isAutoSubmittedFloating
                                    ? 'bg-rose-500'
                                    : isInCooldown
                                      ? 'bg-amber-500 animate-pulse'
                                      : s.isOnline
                                        ? 'bg-emerald-500 animate-pulse'
                                        : 'bg-slate-300'
                                }`}
                              />
                              <div>
                                <span className="block leading-tight">{s.studentName}</span>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span
                                    title={examTitleSub || examLabel}
                                    className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 rounded"
                                  >
                                    {examLabel}
                                  </span>
                                  {examTitleSub && (
                                    <span className="text-[10px] text-slate-500 font-normal truncate max-w-[180px]" title={examTitleSub}>
                                      {examTitleSub}
                                    </span>
                                  )}
                                  {s.isOnline && s.deviceInfo && s.deviceInfo !== '-' && (
                                    <span className="text-[10px] text-slate-400 font-normal">{s.deviceInfo}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{s.className}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isAutoSubmittedFloating ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 bg-rose-100 border border-rose-300 px-2 py-0.5 rounded"
                                  title={s.lockReason || 'Terkunci & Dikumpulkan Otomatis (3x Pelanggaran Floating Window)'}
                                >
                                  <ShieldAlert className="w-3 h-3 text-rose-600 shrink-0" />
                                  Auto-Submit (3x Floating Window)
                                </span>
                                <span className="text-[10px] font-semibold text-rose-600">
                                  Terkunci &amp; Dikumpulkan Otomatis · Nilai Tercatat
                                </span>
                              </div>
                            ) : (isSessionLocked || (!isSessionDone && s.violationsCount >= maxViolationsAllowed)) ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-100 border border-rose-300 px-2 py-0.5 rounded">
                                  <ShieldAlert className="w-3 h-3" /> Terkunci ({s.violationsCount}/{maxViolationsAllowed})
                                </span>
                                {lockCountNum > 0 && (
                                  <span className="text-[10px] font-semibold text-rose-600">
                                    Pemblokiran ke-{lockCountNum} (Sanksi unlock: {calculateUnlockCooldown(lockCountNum).penaltyMinutes} mnt)
                                  </span>
                                )}
                              </div>
                            ) : isLogoutCooldown ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-800 bg-orange-100 border border-orange-300 px-2 py-0.5 rounded font-mono">
                                  <Clock className="w-3 h-3 text-orange-700 animate-pulse" /> Sanksi Logout ke-{logoutCountNum} (Tunggu {formatCooldownMMSS(cooldownRemainingSec)})
                                </span>
                                <span className="text-[10px] font-medium text-orange-700">
                                  {isEscalatedCooldown
                                    ? 'Keluar saat masa tunggu · Dinaikkan 7 menit'
                                    : 'Keluar akun saat ujian berlangsung'}
                                </span>
                              </div>
                            ) : isInCooldown ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded font-mono">
                                  <Clock className="w-3 h-3 text-amber-700 animate-pulse" /> {isEscalatedCooldown ? 'Sanksi Tambahan' : 'Masa Tunggu Sanksi'} ({formatCooldownMMSS(cooldownRemainingSec)})
                                </span>
                                <span className="text-[10px] font-medium text-amber-700">
                                  {isEscalatedCooldown
                                    ? 'Keluar saat masa tunggu · Dinaikkan 7 menit'
                                    : `Pemblokiran ke-${Math.max(1, lockCountNum)} · Menunggu sanksi selesai`}
                                </span>
                              </div>
                            ) : isSessionDone ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                  <CheckCircle className="w-3 h-3" /> Selesai
                                </span>
                                {isAutoSubmittedLogout && (
                                  <span className="text-[10px] font-semibold text-rose-600">
                                    Auto-Submit (3x Logout)
                                  </span>
                                )}
                              </div>
                            ) : s.status === 'in_progress' ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                  <Clock className="w-3 h-3" /> Sedang Mengerjakan
                                </span>
                                {(lockCountNum > 0 || logoutCountNum > 0 || floatingWindowCountNum > 0) && (
                                  <span className="text-[10px] text-slate-500">
                                    {[
                                      floatingWindowCountNum > 0 ? `Floating: ${floatingWindowCountNum}/3` : '',
                                      lockCountNum > 0 ? `Blokir: ${lockCountNum}x` : '',
                                      logoutCountNum > 0 ? `Logout: ${logoutCountNum}x` : '',
                                    ].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                              </div>
                            ) : s.isOnline ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                Sudah Login
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded">Belum Login</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-mono text-slate-800 font-semibold">
                              {answeredCount}/{totalQ} soal
                            </div>
                            {s.status === 'in_progress' && (
                              <div className="text-[10px] text-slate-400 font-mono">
                                Aktif No. #{(s.currentQuestionIndex || 0) + 1} · {Math.floor(s.timeRemainingSeconds / 60)}m
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-0.5">
                              <span
                                className={`font-mono font-bold px-2 py-0.5 rounded text-[11px] border ${
                                  isSessionLocked || isAutoSubmittedFloating || s.violationsCount >= maxViolationsAllowed
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : s.violationsCount > 0 || logoutCountNum > 0 || floatingWindowCountNum > 0
                                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}
                              >
                                {s.violationsCount}/{maxViolationsAllowed}
                              </span>
                              {floatingWindowCountNum > 0 && (
                                <span
                                  className={`text-[10px] font-mono font-semibold ${
                                    floatingWindowCountNum >= 3 ? 'text-rose-700' : 'text-amber-700'
                                  }`}
                                >
                                  Floating: {floatingWindowCountNum}/3
                                </span>
                              )}
                              {lockCountNum > 0 && (
                                <span className="text-[10px] font-mono text-slate-500">
                                  Blokir: {lockCountNum}x
                                </span>
                              )}
                              {logoutCountNum > 0 && (
                                <span className="text-[10px] font-mono font-semibold text-orange-700">
                                  Logout: {logoutCountNum}/3
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            {s.status === 'not_started' && answeredCount === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <span className={`font-bold ${s.finalScore >= (matchingExam?.kkm || 75) ? 'text-emerald-700' : 'text-blue-700'}`}>
                                {s.finalScore}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {(() => {
                                const isStoppedByViolation =
                                  isAutoSubmittedFloating ||
                                  isAutoSubmittedLogout ||
                                  isSessionLocked ||
                                  s.violationsCount >= maxViolationsAllowed ||
                                  floatingWindowCountNum >= 3 ||
                                  Boolean(s.lockReason);
                                const canAllowResume = isSessionDone || isStoppedByViolation;
                                const isResumingRow = isResumingId === s.id;
                                return (
                                  <>
                                    {canAllowResume && (
                                      <button
                                        type="button"
                                        onClick={() => setResumeConfirmSession(s)}
                                        disabled={isResumingRow}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer shadow-2xs disabled:opacity-60 ${
                                          isStoppedByViolation
                                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                            : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                                        }`}
                                        title="Izinkan siswa melanjutkan ujian: sisa waktu utuh (tidak berkurang selama terkunci), seluruh jawaban dipertahankan & pelanggaran di-reset ke 0"
                                      >
                                        <PlayCircle className="w-3 h-3" />
                                        {isResumingRow ? 'Memproses...' : 'Izinkan Melanjutkan'}
                                      </button>
                                    )}

                                    {!isSessionDone && (isSessionLocked || s.violationsCount >= maxViolationsAllowed) ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleUnlockSession(s.id, s.studentName)}
                                        disabled={isUnlockingId === s.id}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 rounded hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-60"
                                        title="Buka kunci dengan sanksi masa tunggu progresif"
                                      >
                                        <Unlock className="w-3 h-3" />
                                        {isUnlockingId === s.id ? 'Membuka...' : 'Buka Kunci'}
                                      </button>
                                    ) : s.status === 'in_progress' ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleAddExtraTime(s.id, s.studentName)}
                                          className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors cursor-pointer"
                                          title="Tambah 15 menit"
                                        >
                                          +15m
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleForceSubmit(s.id, s.studentName)}
                                          className="px-2 py-1 text-[11px] font-medium bg-amber-100 hover:bg-amber-200 text-amber-800 rounded transition-colors cursor-pointer"
                                          title="Paksa Kumpulkan"
                                        >
                                          Kumpul
                                        </button>
                                      </>
                                    ) : null}

                                    {(s.isOnline || s.deviceSessionId || s.status === 'in_progress' || isSessionLocked) && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetSession(s.id, s.studentName)}
                                        className="px-2 py-1 text-[11px] font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded transition-colors cursor-pointer"
                                        title="Reset sesi login perangkat agar siswa bisa pindah HP/laptop tanpa menghapus jawaban"
                                      >
                                        Reset Login / Sesi
                                      </button>
                                    )}

                                    {canResetAccount && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenResetSingle(s)}
                                        className="px-2 py-1 text-[11px] font-medium bg-rose-100 hover:bg-rose-200 text-rose-800 rounded transition-colors flex items-center gap-1 cursor-pointer"
                                        title="Reset akun & pelanggaran siswa ini agar bisa ujian ulang dari awal"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        Reset Akun
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {violationLogs.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    Log Pelanggaran & Unlock Terbaru (Realtime Supabase)
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">
                    {Math.min(violationLogs.length, 8)} aktivitas terbaru
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {violationLogs.slice(0, 8).map(v => (
                    <div
                      key={v.id}
                      className={`p-2.5 rounded-lg border text-[11px] flex items-start justify-between gap-2 ${
                        v.actionTaken === 'OPERATOR_UNLOCK' || v.actionTaken === 'OPERATOR_ALLOW_RESUME'
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : v.actionTaken.startsWith('AUTO_LOCK') || v.actionTaken.startsWith('AUTO_SUBMIT')
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-amber-50/60 border-amber-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {v.studentName} <span className="font-mono font-normal text-slate-500">({v.nis})</span>
                        </div>
                        <p className="text-slate-600 truncate">{v.description}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`inline-block font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          v.actionTaken === 'OPERATOR_UNLOCK' || v.actionTaken === 'OPERATOR_ALLOW_RESUME'
                            ? 'bg-emerald-100 text-emerald-800'
                            : v.actionTaken.startsWith('AUTO_LOCK') || v.actionTaken.startsWith('AUTO_SUBMIT')
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}>
                          {v.actionTaken}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                          {new Date(v.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: DATA SISWA (WITH EXCEL IMPORT & EDIT) */}
      {activeTab === 'students' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Manajemen Data Siswa (Peserta Ujian)
              </h3>
              <p className="text-xs text-slate-500">
                Total {students.length} siswa terdaftar di rombongan belajar kelas 7, 8A, 8B, dan 9.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowStudentExcelImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Input Data Siswa (Excel)
              </button>
              <button
                onClick={() => setShowAddStudentModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Siswa Manual
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari berdasarkan NIS atau Nama Siswa..."
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-blue-500"
              />
            </div>
            <select
              value={selectedClassFilter}
              onChange={e => setSelectedClassFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none bg-white text-slate-700"
            >
              <option value="all">Semua Kelas ({students.length})</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name} ({c.totalStudents} siswa)</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">NIS</th>
                  <th className="py-2.5 px-3 font-semibold">Nama Siswa</th>
                  <th className="py-2.5 px-3 font-semibold">Kelas</th>
                  <th className="py-2.5 px-3 font-semibold">L/P</th>
                  <th className="py-2.5 px-3 font-semibold">Ruang</th>
                  <th className="py-2.5 px-3 font-semibold">Bangku</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map(std => (
                  <tr key={std.id} className="hover:bg-slate-50/60">
                    <td className="py-2 px-3 font-mono font-medium text-slate-700">{std.nis}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{std.name}</td>
                    <td className="py-2 px-3 text-slate-600 font-medium">{std.className}</td>
                    <td className="py-2 px-3 text-slate-600">{std.gender}</td>
                    <td className="py-2 px-3 text-slate-500">{std.roomNumber || 'Ruang 01'}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{std.seatNumber || '-'}</td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setEditingStudent(std)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded transition-colors cursor-pointer"
                          title="Edit Data Siswa"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setSelectedStudentForCard(std);
                            setActiveTab('cards');
                          }}
                          className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors cursor-pointer"
                        >
                          Kartu
                        </button>
                        <button
                          onClick={() => handleDeleteStudent(std.id, std.name)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                          title="Hapus Siswa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DATA GURU (WITH ADD & EDIT) */}
      {activeTab === 'teachers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Manajemen Guru & Pengawas
              </h3>
              <p className="text-xs text-slate-500">
                Daftar guru pengampu mata pelajaran yang mengampu kelas 7, 8A, 8B, dan 9.
              </p>
            </div>
            <button
              onClick={() => setShowAddTeacherModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              + Tambah Data Guru
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">NIP</th>
                  <th className="py-2.5 px-3 font-semibold">Nama Lengkap</th>
                  <th className="py-2.5 px-3 font-semibold">Mata Pelajaran</th>
                  <th className="py-2.5 px-3 font-semibold">Kelas Diampu</th>
                  <th className="py-2.5 px-3 font-semibold">Email</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map(t => {
                  const subNames = t.assignedSubjectIds?.map(id => subjects.find(s => s.id === id)?.name).filter(Boolean).join(', ');
                  const classNames = t.assignedClassIds?.map(id => classes.find(c => c.id === id)?.name).filter(Boolean).join(', ');
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-700">{t.usernameOrNip}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{t.name}</td>
                      <td className="py-2.5 px-3 text-blue-700 font-medium">{subNames || '-'}</td>
                      <td className="py-2.5 px-3 text-emerald-700 font-medium">{classNames || 'Semua Kelas'}</td>
                      <td className="py-2.5 px-3 text-slate-500">{t.email || '-'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setEditingTeacher(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer"
                            title="Edit Profil Guru & Penugasan"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            onClick={() => {
                              alert(`Password guru ${t.name} berhasil di-reset ke "guru123"`);
                              onAddAuditLog('RESET_PASSWORD_GURU', `Reset password untuk NIP ${t.usernameOrNip}`);
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                          >
                            Reset Password
                          </button>
                          <button
                            onClick={() => handleDeleteTeacher(t.id, t.name)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                            title="Hapus Guru"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: MATA PELAJARAN & GURU PENGAMPU */}
      {activeTab === 'subjects' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Manajemen Mata Pelajaran & Pilihan Guru Pengampu
              </h3>
              <p className="text-xs text-slate-500">
                Kelola semua mata pelajaran yang diujikan beserta penugasan guru pengampu.
              </p>
            </div>
            <button
              onClick={() => {
                setEditingSubject(null);
                setShowSubjectModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              + Input Mata Pelajaran
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Kode Mapel</th>
                  <th className="py-2.5 px-3 font-semibold">Nama Mata Pelajaran</th>
                  <th className="py-2.5 px-3 font-semibold">Tingkat Jenjang</th>
                  <th className="py-2.5 px-3 font-semibold">Guru Pengampu Ditugaskan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map(sub => {
                  const assignedTeachers = teachers.filter(t => t.assignedSubjectIds?.includes(sub.id));
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{sub.code}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{sub.name}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px] font-medium">
                          {sub.grade}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {assignedTeachers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {assignedTeachers.map(gt => (
                              <span key={gt.id} className="bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded text-[11px] font-medium">
                                {gt.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-amber-600 text-[11px] italic">Belum ada guru pengampu</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditingSubject(sub);
                              setShowSubjectModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit / Atur Guru
                          </button>
                          <button
                            onClick={() => handleDeleteSubject(sub.id, sub.name)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                            title="Hapus Mapel"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: BANK SOAL & INPUT (OPERATOR FULL ACCESS) */}
      {activeTab === 'questions' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Pengelolaan Bank Soal (Hak Penuh Operator)
              </h3>
              <p className="text-xs text-slate-500">
                Kelola butir soal berdasarkan mata pelajaran dan kelas (Tipe: PG, PG Kompleks, Esay, Mencocokkan, KaTeX Math & Gambar).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPushingQuestionsToSupabase || questionBank.questions.length === 0}
                onClick={() => setShowPushQuestionsModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 rounded-lg transition-colors shadow-sm cursor-pointer"
                title="Unggah seluruh butir soal dari cache lokal browser langsung ke tabel cbt_questions di database Supabase"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>
                  {isPushingQuestionsToSupabase && pushQuestionsProgress
                    ? `Mengunggah ${pushQuestionsProgress.uploaded}/${pushQuestionsProgress.total}...`
                    : 'Push Semua Bank Soal Lokal ke Supabase'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateQuestionBank({
                    ...questionBank,
                    totalQuestions: questionBank.questions.length,
                    weightSchemaVersion: 2
                  });
                  setQuestionBankToast({
                    type: 'success',
                    message: `Berhasil menyinkronkan ${questionBank.questions.length} butir soal (beserta seluruh skor manual/kustom) ke jadwal ujian siswa.`
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                title="Sinkronkan butir soal dan bobot skor terbaru ke lembar ujian siswa tanpa menimpa skor manual"
              >
                <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
                Update Soal ke Ujian
              </button>
              <button
                type="button"
                onClick={() => setShowQuestionImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                Impor Soal (CSV / Excel / Word)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingQuestion(null);
                  setShowQuestionEditorModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Input Soal Manual
              </button>
            </div>
          </div>

          {questionBankToast && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                questionBankToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-start gap-2">
                {questionBankToast.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium leading-relaxed">{questionBankToast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setQuestionBankToast(null)}
                className="text-[11px] font-semibold opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Filter Mapel & Kelas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Filter Mata Pelajaran:</label>
              <select
                value={selectedQSubjectFilter}
                onChange={e => setSelectedQSubjectFilter(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white outline-none"
              >
                <option value="all">Semua Mata Pelajaran ({subjects.length})</option>
                {subjects.map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Filter Kelompok Kelas:</label>
              <select
                value={selectedQClassFilter}
                onChange={e => {
                  setSelectedQClassFilter(e.target.value);
                  setSelectedQIds([]);
                }}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white outline-none"
              >
                <option value="all">Semua Kelas</option>
                {QUESTION_CLASS_GROUPS.map(cg => (
                  <option key={cg.id} value={cg.id}>{cg.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Bulk Selection Notification & Action Banner for Operator */}
          {selectedQIds.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs shadow-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center font-bold text-[11px]">
                  {selectedQIds.length}
                </span>
                <span className="font-bold text-rose-900">
                  {selectedQIds.length} butir soal dipilih
                </span>
                <span className="text-rose-600 text-[11px] hidden sm:inline">
                  (Hapus massal butir soal yang tidak diperlukan sekaligus)
                </span>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleBulkDeleteQ}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold transition-colors shadow-2xs cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus {selectedQIds.length} Soal Terpilih
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQIds([])}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg border border-slate-300 font-medium transition-colors cursor-pointer"
                >
                  Batal Pilih
                </button>
              </div>
            </div>
          )}

          {/* Questions Grid */}
          {(() => {
            const filteredQuestions = questionBank.questions.filter(q => {
              const matchSubject = selectedQSubjectFilter === 'all' || q.subjectId === selectedQSubjectFilter || (!q.subjectId && selectedQSubjectFilter === 'sbj-mat');
              const matchClass = isQuestionMatchingClass(q.classId, q.grade, selectedQClassFilter);
              return matchSubject && matchClass;
            });

            const allSelected = filteredQuestions.length > 0 && filteredQuestions.every(q => selectedQIds.includes(q.id));
            const weightSummary = getPackageWeightSummary(filteredQuestions);
            const activeOpMode = getPackageScoringMode(
              questionBank,
              selectedQSubjectFilter !== 'all' ? selectedQSubjectFilter : (subjects[0]?.id || 'sbj-mat'),
              selectedQClassFilter !== 'all' ? selectedQClassFilter : 'cls-1'
            );

            return (
              <div className="space-y-3">
                {/* Live Weight Accumulation & Manual/Auto Scoring Mode Bar */}
                <BankWeightSummaryBar
                  summary={weightSummary}
                  scoringMode={activeOpMode}
                  canTogglePackageMode={selectedQSubjectFilter !== 'all' && selectedQClassFilter !== 'all'}
                  onChangeMode={handleToggleOperatorScoringMode}
                  onRecalculateAuto={handleRecalculateBankWeights}
                  subjects={subjects}
                  showSubjectPrefixInPills={selectedQSubjectFilter === 'all'}
                />

                <div className="flex items-center justify-between text-xs text-slate-500 px-1 pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAllQ(filteredQuestions)}
                      className="p-1 text-slate-500 hover:text-blue-600 rounded transition-colors cursor-pointer flex items-center gap-1"
                      title="Pilih / Batalkan Semua Soal yang Ditampilkan"
                    >
                      {allSelected ? (
                        <CheckSquare className="w-4 h-4 text-blue-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                      <span className="text-[11px] font-semibold text-slate-600">Pilih Semua</span>
                    </button>
                    <span>
                      Menampilkan <strong>{filteredQuestions.length}</strong> dari <strong>{questionBank.questions.length}</strong> butir soal
                    </span>
                  </div>
                  <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Semua soal otomatis aktif di ujian peserta
                  </span>
                </div>

                {filteredQuestions.length === 0 ? (
                  <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl space-y-3">
                    <p className="text-slate-500 text-sm">Belum ada butir soal untuk mata pelajaran atau kelas yang dipilih.</p>
                    <button
                      onClick={() => setShowQuestionEditorModal(true)}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Soal untuk Mapel Ini
                    </button>
                  </div>
                ) : (
                  filteredQuestions.map((q, idx) => {
                    const isChecked = selectedQIds.includes(q.id);

                    return (
                      <div 
                        key={q.id} 
                        className={`p-4 border rounded-xl space-y-3 transition-colors ${
                          isChecked 
                            ? 'border-amber-400 bg-amber-50/20' 
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleSelectQ(q.id)}
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                            />
                            <span className="font-bold text-slate-900 text-sm">Butir Soal #{idx + 1}</span>
                            <span className="text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                              {q.type.replace('_', ' ')}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              {getQuestionClassLabel(q.classId, q.grade)}
                            </span>
                            {q.subjectId && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                {subjects.find(s => s.id === q.subjectId)?.name || q.subjectId}
                              </span>
                            )}
                            <InlineQuestionScoreInput
                              value={q.points}
                              onCommit={pts => handleInlineUpdatePointsQ(q, pts)}
                              ariaLabel={`Bobot skor butir soal #${idx + 1}`}
                            />
                            <span className="text-[11px] text-slate-500 font-mono">
                              · {q.difficulty || 'sedang'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleDuplicateQuestion(q)}
                              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                              title="Duplikat Soal"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setEditingQuestion(q);
                                setShowQuestionEditorModal(true);
                              }}
                              className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="Edit Butir Soal"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteQuestion(q.id)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Hapus Soal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                {/* Prompt with KaTeX */}
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-800 leading-relaxed overflow-x-auto">
                  {q.imageUrl && (
                    <div className="mb-3 flex justify-center">
                      <img 
                        src={q.imageUrl} 
                        alt={`Gambar Soal No. ${q.number}`}
                        className="object-contain max-h-72 w-auto max-w-full mx-auto rounded-lg border border-slate-200 bg-white" 
                      />
                    </div>
                  )}
                  <MathTextRenderer content={q.prompt} />
                </div>

                {/* Question Type Details */}
                {q.type === 'mencocokkan' && q.matchingPairs && (
                  <div className="p-3 bg-amber-50/50 rounded-lg border border-amber-200 text-xs space-y-1.5">
                    <span className="font-semibold text-amber-900 block">Pasangan yang Dicocokkan (Menjodohkan):</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {q.matchingPairs.map((pair, pIdx) => (
                        <div key={pIdx} className="bg-white p-2 rounded border border-amber-200 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 overflow-x-auto">
                            <MathTextRenderer content={pair.leftText} inline />
                          </div>
                          <span className="text-slate-400 font-bold px-1 shrink-0">↔</span>
                          <div className="min-w-0 flex-1 overflow-x-auto text-right font-semibold text-blue-700">
                            <MathTextRenderer content={pair.rightText} inline />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {q.type === 'benar_salah' && q.statements && q.statements.length > 0 && (
                  <div className="p-3 bg-indigo-50/50 rounded-lg border border-indigo-200 text-xs space-y-1.5">
                    <span className="font-semibold text-indigo-900 block">
                      Pernyataan Benar / Salah ({q.statements.length} butir):
                    </span>
                    <div className="space-y-1.5">
                      {q.statements.map((st, sIdx) => (
                        <div
                          key={st.id}
                          className="bg-white p-2 rounded border border-indigo-100 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="font-mono font-bold text-slate-500 shrink-0">
                              {String.fromCharCode(97 + sIdx)}.
                            </span>
                            <div className="min-w-0 flex-1 overflow-x-auto">
                              <MathTextRenderer content={st.text} inline />
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                              st.correctAnswer === 'BENAR'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {st.correctAnswer}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {['pg', 'pg_kompleks', 'benar_salah'].includes(q.type) && q.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {q.options.map(opt => {
                      const isCorrect = q.correctAnswers?.includes(opt.id);
                      return (
                        <div 
                          key={opt.id} 
                          className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                            isCorrect 
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' 
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <div className="flex items-start gap-1.5 min-w-0 flex-1">
                            <span className="font-mono font-bold shrink-0">{opt.id}.</span>
                            <div className="min-w-0 flex-1 overflow-x-auto space-y-1.5">
                              {opt.imageUrl && (
                                <img
                                  src={opt.imageUrl}
                                  alt={`Gambar Opsi ${opt.id}`}
                                  className="object-contain max-h-32 w-auto max-w-full rounded border border-slate-200 bg-white"
                                />
                              )}
                              <MathTextRenderer content={opt.text} />
                            </div>
                          </div>
                          {isCorrect && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">
                              Kunci
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.type === 'isian' && q.correctAnswerText && (
                  <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center gap-2">
                    <span className="font-bold shrink-0">Kunci Isian Singkat:</span>
                    <div className="min-w-0 flex-1 overflow-x-auto font-semibold">
                      <MathTextRenderer content={q.correctAnswerText} inline />
                    </div>
                  </div>
                )}

                {q.type === 'uraian' && q.essayRubric && (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1">
                    <span className="font-bold text-slate-800 block">Rubrik Penskoran / Pembahasan:</span>
                    <MathTextRenderer content={q.essayRubric} />
                  </div>
                )}
                    </div>
                  );
                }))}
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 5: JADWAL UJIAN (ALL SUBJECTS — SUPABASE REALTIME SSoT) */}
      {activeTab === 'schedules' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Jadwal Ujian Semua Mata Pelajaran
                </h3>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border text-emerald-700 bg-emerald-50 border-emerald-200">
                  <Radio className="w-3 h-3" />
                  {isSupabaseConfigured ? `${exams.length} Jadwal · Supabase DB` : `${exams.length} Jadwal · Mode Lokal`}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sumber data tunggal dari tabel <code className="font-mono text-slate-700">cbt_exam_schedules</code> Supabase. Bagikan 6 karakter Token Ujian aktif kepada siswa sesuai kelasnya.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onRefreshSchedulesFromSupabase && (
                <button
                  type="button"
                  onClick={() => void handleManualRefreshSchedules()}
                  disabled={isRefreshingSchedules}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshingSchedules ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingSchedules ? 'Memuat...' : 'Refresh Jadwal'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingExamSchedule(null);
                  setShowExamScheduleModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                + Input Pelajaran yang Diujikan
              </button>
            </div>
          </div>

          {!isSupabaseConfigured && supabaseConfigError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Konfigurasi Supabase Belum Aktif:</span>
                <span className="font-mono text-[11px] break-words">{supabaseConfigError}</span>
              </div>
            </div>
          )}

          {supabaseError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Gagal Sinkronisasi Jadwal dengan Supabase:</span>
                <span className="font-mono text-[11px] break-words">{supabaseError}</span>
              </div>
            </div>
          )}

          {saltFeedbackToast && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                saltFeedbackToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-start gap-2">
                {saltFeedbackToast.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium leading-relaxed">{saltFeedbackToast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setSaltFeedbackToast(null)}
                className="text-[11px] font-semibold opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.length === 0 ? (
              <div className="col-span-1 md:col-span-2 py-12 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="font-semibold text-slate-700">Belum ada jadwal ujian yang dibuat</p>
                <p className="text-xs text-slate-400 mt-1">Klik tombol "+ Input Pelajaran yang Diujikan" di atas untuk menambahkan jadwal ujian baru.</p>
              </div>
            ) : (
              exams.map(ex => {
                const liveCheck = validateExamSchedule(ex);
                const isExamActive = ex.isActive !== false && ex.status !== 'draft' && ex.status !== 'finished';
                const isBusy = busyScheduleId === ex.id;
                const activeSalt = resolveExamShuffleSalt(ex);
                const scheduleToken = normalizeScheduleToken(ex.token);

                return (
                  <div key={ex.id} className={`p-4 border rounded-xl space-y-3 transition-colors ${isExamActive ? 'border-slate-200 bg-slate-50/40' : 'border-slate-200 bg-slate-100/70 opacity-85'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">
                          {ex.subjectName}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 leading-snug">{ex.title}</h4>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${liveCheck.badgeClass}`}>
                          {liveCheck.statusBadge}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleExamActive(ex)}
                          className={`px-2 py-1 text-[10px] font-semibold rounded border transition-colors cursor-pointer disabled:opacity-50 ${
                            isExamActive
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                          title={isExamActive ? 'Nonaktifkan jadwal ini' : 'Aktifkan jadwal ini'}
                        >
                          {isBusy ? '...' : isExamActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingExamSchedule(ex);
                            setShowExamScheduleModal(true);
                          }}
                          className="p-1 text-slate-500 hover:text-blue-700 rounded cursor-pointer"
                          title="Edit Jadwal"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteConfirmExam(ex)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          title="Hapus Jadwal Permanen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Prominent 6-character Exam Access Token Bar */}
                    <div className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                      scheduleToken
                        ? isExamActive
                          ? 'bg-blue-50/90 border-blue-200'
                          : 'bg-slate-100 border-slate-200'
                        : 'bg-amber-50 border-amber-200'
                    }`}>
                      <div className="flex items-center gap-2">
                        <Key className={`w-3.5 h-3.5 shrink-0 ${scheduleToken ? 'text-blue-600' : 'text-amber-600'}`} />
                        <span className="text-[11px] font-semibold text-slate-600">Token Ujian:</span>
                        {scheduleToken ? (
                          <span className="font-mono text-sm font-black tracking-[0.2em] text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-200 shadow-2xs">
                            {scheduleToken}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-800">
                            Belum diatur (wajib dibuat agar siswa bisa login)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {scheduleToken && (
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                void navigator.clipboard.writeText(scheduleToken).then(() => {
                                  setCopiedScheduleTokenId(ex.id);
                                  setTimeout(() => setCopiedScheduleTokenId(null), 2000);
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-white hover:bg-blue-100 text-blue-700 border border-blue-200 rounded transition-colors cursor-pointer"
                            title="Salin Token Ujian 6 karakter"
                          >
                            {copiedScheduleTokenId === ex.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateScheduleToken(ex)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                          title={scheduleToken ? 'Buat token 6 karakter baru' : 'Buat Token 6 Digit'}
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{scheduleToken ? 'Ganti Token' : 'Buat Token'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                      <div>
                        <span className="text-slate-400 block">Tanggal Pelaksanaan:</span>
                        <span className="font-semibold text-slate-900">{formatDateIndo(ex.date)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Waktu & Durasi:</span>
                        <span className="font-mono font-semibold text-blue-700">{ex.startTime} - {ex.endTime} WITA ({ex.durationMinutes}m)</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Kelas Target:</span>
                        <span className="font-medium text-slate-800">{ex.targetClassNames.join(', ')}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">KKM & Pengacakan:</span>
                        <span className="font-medium text-slate-800">
                          KKM {ex.kkm} · {ex.randomizeQuestions ? 'Soal ON' : 'Soal OFF'} · {ex.randomizeOptions ? 'Opsi ON' : 'Opsi OFF'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <span>Salt Pola Soal:</span>
                        <span className="font-mono font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                          {activeSalt}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setShuffleConfirmExam(ex)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        title="Perbarui salt pengacakan jadwal ini agar urutan nomor soal dan opsi A–E berubah baru"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Memperbarui...' : 'Acak Ulang Pola Soal'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 6: REKAP NILAI */}
      {activeTab === 'results' && (() => {
        const effectiveSubId =
          resultsSubjectFilter && resultsSubjectFilter !== 'all'
            ? resultsSubjectFilter
            : subjects[0]?.id || 'sbj-mat';
        const activeSubjectObj = subjects.find(s => s.id === effectiveSubId);
        const resultRows = getFilteredResultRows(
          sessions,
          exams,
          students,
          subjects,
          classes,
          {
            subjectId: effectiveSubId,
            classId: selectedClassFilter,
            statusFilter: 'all',
            kkmOverride: resultsKkm,
            includeUnstartedEnrolledStudents: true
          }
        );

        const completedRows = resultRows.filter(r => r.statusCode === 'completed');
        const passedRows = resultRows.filter(r => r.isPassed);
        const avgScore =
          resultRows.length > 0
            ? Math.round((resultRows.reduce((acc, curr) => acc + curr.finalScore, 0) / resultRows.length) * 10) / 10
            : 0;
        const formattedKkm = formatKkmDisplay(resultsKkm);

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Rekap Hasil Nilai &amp; Ketuntasan KKM — {activeSubjectObj?.name || 'Mata Pelajaran'}
                  </h3>
                  {lastSyncTime && (
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      {isSupabaseConfigured ? 'Sync 30d' : 'Sync'}: {lastSyncTime}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Data ditampilkan khusus untuk 1 mata pelajaran terpilih agar tidak tercampur, diurutkan otomatis berdasarkan Kelas lalu Abjad Nama Siswa.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onRefreshFromSupabase && (
                  <button
                    onClick={handleManualRefreshSupabase}
                    disabled={isRefreshingSupabase}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
                    title="Muat ulang nilai terbaru dari database Supabase"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 ${isRefreshingSupabase ? 'animate-spin' : ''}`} />
                    <span>{isRefreshingSupabase ? 'Memuat...' : 'Refresh Nilai'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleRecalculateSavedScores(effectiveSubId)}
                  disabled={isRecalculatingScores}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
                  title="Hitung ulang seluruh nilai tersimpan mapel ini menggunakan bobot otomatis 100 poin (100 PG atau 80 PG + 20 Esai)"
                >
                  <Calculator className={`w-3.5 h-3.5 text-amber-700 ${isRecalculatingScores ? 'animate-pulse' : ''}`} />
                  <span>{isRecalculatingScores ? 'Menghitung...' : 'Hitung Ulang Nilai Tersimpan'}</span>
                </button>
                <button
                  onClick={handleOpenResetBatch}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer shadow-2xs"
                  title="Reset hasil ujian massal untuk seluruh peserta atau kelas tertentu"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                  Reset Hasil Ulangan
                </button>
                <button
                  onClick={handleDirectExportResults}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
                  title={`Unduh Excel resmi (${buildExportFilename(activeSubjectObj, selectedClassFilter, classes, 'xlsx')})`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Download Excel (.xlsx)</span>
                </button>
                <button
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
                  title="Buka pratinjau laporan resmi berkop SMPN 12 Banjarbaru dan cetak / simpan PDF"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
              </div>
            </div>

            {!isSupabaseConfigured && supabaseConfigError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Konfigurasi Supabase Belum Aktif:</span>
                  <span className="font-mono text-[11px] break-words">{supabaseConfigError}</span>
                </div>
              </div>
            )}

            {supabaseError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Gagal Membaca Data dari Supabase:</span>
                  <span className="font-mono text-[11px] break-words">{supabaseError}</span>
                </div>
              </div>
            )}

            {/* Mandatory Subject Filter, Class Filter, KKM, & Auto-filled Teacher Info */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    Pilih Mata Pelajaran (Wajib)
                  </label>
                  <select
                    value={effectiveSubId}
                    onChange={e => handleResultsSubjectChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  >
                    {subjects.map(sub => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} ({sub.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    Pilih Kelas / Rombel
                  </label>
                  <select
                    value={selectedClassFilter}
                    onChange={e => setSelectedClassFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  >
                    <option value="all">Semua Kelas</option>
                    <option value="cls-8">Kelas VIII (VIII-A &amp; VIII-B)</option>
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    Kriteria Ketuntasan (KKM)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={resultsKkm}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      setResultsKkm(Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 75);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-blue-700 border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    Nama Guru Pengampu
                  </label>
                  <input
                    type="text"
                    value={resultsTeacherName}
                    onChange={e => setResultsTeacherName(e.target.value)}
                    placeholder="Otomatis sesuai mapel"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    NIP Guru Pengampu
                  </label>
                  <input
                    type="text"
                    value={resultsTeacherNip}
                    onChange={e => setResultsTeacherNip(e.target.value)}
                    placeholder="NIP Guru"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white outline-none text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80 text-xs">
                <div className="text-slate-500">
                  File ekspor:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {buildExportFilename(activeSubjectObj, selectedClassFilter, classes, 'xlsx')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <span className="text-slate-500">Selesai:</span>{' '}
                    <span className="font-bold text-slate-800 font-mono">
                      {completedRows.length}/{resultRows.length}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Tuntas (&ge;{formattedKkm}):</span>{' '}
                    <span className="font-bold text-emerald-700 font-mono">{passedRows.length}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Belum Tuntas:</span>{' '}
                    <span className="font-bold text-rose-600 font-mono">
                      {Math.max(0, resultRows.length - passedRows.length)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Rata-rata:</span>{' '}
                    <span className="font-bold text-blue-700 font-mono">{avgScore}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-2.5 font-semibold text-center w-10">No</th>
                    <th className="py-2.5 px-3 font-semibold">NIS</th>
                    <th className="py-2.5 px-3 font-semibold">Nama Siswa</th>
                    <th className="py-2.5 px-2 font-semibold text-center">L/P</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Kelas</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center">PG/Obj</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center">Uraian</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Nilai</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Ketuntasan</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Status Pengerjaan</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resultRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-500 italic">
                        Tidak ada siswa yang cocok dengan mata pelajaran dan kelas yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    resultRows.map(r => (
                      <tr
                        key={`${r.nis}_${r.subjectId}_${r.no}`}
                        className={`hover:bg-slate-50/60 ${
                          r.statusCode === 'completed'
                            ? 'bg-emerald-50/20'
                            : r.statusCode === 'locked'
                              ? 'bg-rose-50/30'
                              : ''
                        }`}
                      >
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500">{r.no}</td>
                        <td className="py-2 px-3 font-mono text-slate-700">{r.nis}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{r.studentName}</td>
                        <td className="py-2 px-2 text-center text-slate-600">{r.gender}</td>
                        <td className="py-2 px-3 text-center text-slate-700 font-medium">{r.className}</td>
                        <td className="py-2 px-2.5 text-center font-mono text-slate-700">{formatPointsDisplay(r.scorePg)}</td>
                        <td className="py-2 px-2.5 text-center font-mono text-slate-700">{formatPointsDisplay(r.scoreEssay)}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-blue-700">{formatPointsDisplay(r.finalScore)}</td>
                        <td className="py-2 px-3 text-center">
                          {r.isPassed ? (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              TUNTAS
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                              BELUM TUNTAS
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {r.statusCode === 'completed' ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                {r.statusLabel}
                              </span>
                              {((r.rawSession?.floatingWindowCount || 0) >= 3 ||
                                Boolean(r.rawSession?.lockReason?.toLowerCase().includes('floating window'))) && (
                                <span
                                  className="text-[9px] font-bold text-rose-700 bg-rose-100 border border-rose-300 px-1.5 py-0.5 rounded whitespace-nowrap"
                                  title={r.rawSession?.lockReason}
                                >
                                  Auto-Submit (3x Floating)
                                </span>
                              )}
                            </div>
                          ) : r.statusCode === 'locked' ? (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded">
                              {r.statusLabel}
                            </span>
                          ) : r.statusCode === 'in_progress' ? (
                            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                              {r.statusLabel}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                              {r.statusLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {r.rawSession ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleOpenBreakdownModal(r.rawSession!)}
                                disabled={loadingBreakdownId === r.rawSession.id}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer disabled:opacity-60"
                                title="Lihat rincian koreksi jawaban & perolehan poin parsial siswa ini"
                              >
                                <Eye className="w-3 h-3 text-blue-600" />
                                <span>{loadingBreakdownId === r.rawSession.id ? 'Memuat...' : 'Rincian'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenResetSingle(r.rawSession!)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer"
                                title="Reset hasil atau akun siswa ini agar bisa ujian ulang"
                              >
                                <RotateCcw className="w-3 h-3 text-rose-600" />
                                <span>Reset</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* TAB 7: KARTU PESERTA */}
      {activeTab === 'cards' && (() => {
        const isMatchingCardClass = (std: Student) => {
          if (selectedCardClassFilter === 'all') return true;
          if (selectedCardClassFilter === 'cls-8') {
            return std.classId === 'cls-2' || std.classId === 'cls-3' || std.className.includes('8') || std.className.includes('VIII');
          }
          return std.classId === selectedCardClassFilter;
        };

        const isMatchingSearch = (std: Student) => {
          if (!cardSearchQuery.trim()) return true;
          const q = cardSearchQuery.toLowerCase();
          return std.name.toLowerCase().includes(q) || std.nis.toLowerCase().includes(q);
        };

        const filteredStudentsForCard = students.filter(s => isMatchingCardClass(s) && isMatchingSearch(s));
        const cardsToDisplay = selectedStudentForCard ? [selectedStudentForCard] : filteredStudentsForCard;

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-6 print:border-none print:p-0 print:shadow-none">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 print:hidden">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Cetak Kartu Peserta Ujian & Lembar Kehadiran
                </h3>
                <p className="text-xs text-slate-500">
                  Tampilkan seluruh kartu peserta ujian resmi untuk siswa kelas 7, 8A, 8B, dan 9 sekaligus dalam satu kali klik cetak.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const classLabel = selectedCardClassFilter === 'all' 
                      ? 'Semua_Rombel' 
                      : selectedCardClassFilter === 'cls-8' 
                        ? 'Kelas_VIII' 
                        : `Kelas_${classes.find(c => c.id === selectedCardClassFilter)?.name || selectedCardClassFilter}`;
                    downloadExamCardsAsHtml(cardsToDisplay, schoolSetting, `Kartu_Ujian_CBT_SMPN12_${classLabel}`, classLabel);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer shadow-2xs"
                  title="Unduh seluruh kartu peserta ujian yang terpilih sebagai file dokumen siap cetak / PDF"
                >
                  <Download className="w-4 h-4 text-emerald-700" />
                  <span>Download Kartu Ujian ({cardsToDisplay.length})</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shadow-sm"
                  title="Cetak seluruh kartu peserta ujian yang tampil langsung ke printer atau file PDF"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Semua Kartu ({cardsToDisplay.length})
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 print:hidden text-xs">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <span className="font-semibold text-slate-700">Filter Rombel:</span>
                <select
                  value={selectedCardClassFilter}
                  onChange={e => {
                    setSelectedCardClassFilter(e.target.value);
                    setSelectedStudentForCard(null);
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white outline-none font-medium text-xs"
                >
                  <option value="all">Semua Rombel ({students.length} Siswa)</option>
                  <option value="cls-8">Kelas VIII (Gabungan VIII-A & VIII-B)</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>Kelas {c.name}</option>
                  ))}
                </select>

                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={cardSearchQuery}
                    onChange={e => {
                      setCardSearchQuery(e.target.value);
                      setSelectedStudentForCard(null);
                    }}
                    placeholder="Cari NIS atau Nama Siswa..."
                    className="w-full pl-8 pr-7 py-1.5 border border-slate-300 rounded-lg bg-white outline-none text-xs"
                  />
                  {cardSearchQuery && (
                    <button
                      onClick={() => setCardSearchQuery('')}
                      className="absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-600 font-bold text-sm"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                  {cardsToDisplay.length} Kartu Siap Cetak
                </span>
                {selectedStudentForCard && (
                  <button
                    onClick={() => setSelectedStudentForCard(null)}
                    className="text-xs text-blue-600 hover:underline font-medium cursor-pointer"
                  >
                    Reset Filter Siswa
                  </button>
                )}
              </div>
            </div>

            {cardsToDisplay.length === 0 ? (
              <div className="py-12 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                <p className="font-semibold text-slate-700">Tidak ada kartu siswa yang cocok dengan filter</p>
                <p className="text-xs text-slate-400 mt-1">Coba sesuaikan pilihan rombel atau kata kunci pencarian Anda.</p>
              </div>
            ) : (
              <div className="cbt-cards-print-container space-y-6 print:space-y-0">
                {Array.from({ length: Math.ceil(cardsToDisplay.length / 6) }, (_, pageIdx) => {
                  const pageCards = cardsToDisplay.slice(pageIdx * 6, pageIdx * 6 + 6);
                  return (
                    <div
                      key={`card-page-${pageIdx}`}
                      className="cbt-cards-print-page grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-2 print:gap-0"
                    >
                      {pageCards.map(std => (
                        <div
                          key={std.id}
                          className="cbt-exam-card border-2 border-slate-800 rounded-lg p-3 bg-white flex flex-col justify-between relative break-inside-avoid shadow-xs print:shadow-none print:break-inside-avoid print:border-black"
                        >
                          <div>
                            {/* Header Kartu */}
                            <div className="flex items-center gap-2 border-b border-slate-300 pb-1.5 mb-2">
                              <div className="w-9 h-9 rounded-full bg-white p-0.5 border border-slate-300 shrink-0 flex items-center justify-center overflow-hidden">
                                <img
                                  src={schoolSetting.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'}
                                  alt="Logo Sekolah"
                                  className="w-full h-full object-contain rounded-full"
                                />
                              </div>
                              <div className="flex-1 text-center pr-1">
                                <h4 className="text-[11px] font-black text-slate-900 tracking-tight uppercase leading-tight">KARTU PESERTA UJIAN CBT</h4>
                                <p className="text-[10px] text-slate-800 font-bold uppercase leading-tight">{schoolSetting.name}</p>
                                <p className="text-[8.5px] text-slate-500 leading-tight">T.A. {schoolSetting.academicYear} · Semester {schoolSetting.semester}</p>
                              </div>
                            </div>

                            {/* Data Siswa */}
                            <div className="text-[11px] space-y-0.5 text-slate-800">
                              <div className="flex justify-between items-baseline">
                                <span className="text-slate-500 text-[10px]">Nomor Induk (NIS):</span>
                                <span className="font-mono font-bold text-slate-900">{std.nis}</span>
                              </div>
                              <div className="flex justify-between items-baseline">
                                <span className="text-slate-500 text-[10px]">Nama Lengkap:</span>
                                <span className="font-bold text-slate-900 text-right truncate max-w-[165px]" title={std.name}>{std.name}</span>
                              </div>
                              <div className="flex justify-between items-baseline">
                                <span className="text-slate-500 text-[10px]">Kelas / Rombel:</span>
                                <span className="font-medium text-slate-800">{std.className}</span>
                              </div>
                              <div className="flex justify-between items-baseline">
                                <span className="text-slate-500 text-[10px]">Ruang / Sesi:</span>
                                <span className="font-medium text-slate-800">{std.roomNumber || 'Ruang 01'}</span>
                              </div>
                              <div className="flex justify-between items-baseline">
                                <span className="text-slate-500 text-[10px]">Nomor Bangku:</span>
                                <span className="font-mono font-bold text-blue-700">{std.seatNumber || '01'}</span>
                              </div>
                              <div className="flex justify-between items-baseline pt-0.5 border-t border-slate-100">
                                <span className="text-slate-400 text-[9.5px]">Login CBT:</span>
                                <span className="font-mono text-[9.5px] text-slate-600">{std.nis} (Token Pengawas)</span>
                              </div>
                            </div>
                          </div>

                          <div>
                            {/* Tanda Tangan Plt. Kepala Sekolah */}
                            <div className="pt-1.5 mt-1 border-t border-dashed border-slate-300 flex items-end justify-between text-[9.5px] text-slate-600">
                              <div>
                                <span className="text-[8.5px] text-slate-400 block">Lokasi Ujian</span>
                                <span className="font-medium">Banjarbaru</span>
                              </div>
                              <div className="text-right">
                                <p className="text-[8.5px] text-slate-500">{schoolSetting.principalTitle || 'Plt. Kepala Sekolah'},</p>
                                <div className="h-4"></div>
                                <p className="font-bold text-slate-900 text-[9.5px] underline leading-tight">
                                  {schoolSetting.principalName || 'Legiyo, S.Pd'}
                                </p>
                                <p className="text-[8px] text-slate-500 font-mono">
                                  NIP. {schoolSetting.principalNip || '196907022000031010'}
                                </p>
                              </div>
                            </div>

                            {/* Action Bar for Single Card (Screen only) */}
                            <div className="pt-1.5 mt-1 border-t border-slate-200 flex items-center justify-between print:hidden">
                              <span className="text-[10px] text-slate-400">SMPN 12 Banjarbaru</span>
                              <button
                                type="button"
                                onClick={() => downloadExamCardsAsHtml([std], schoolSetting, `Kartu_Ujian_${std.nis}_${std.name.replace(/\s+/g, '_')}`, std.name)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                                title="Download kartu peserta ujian siswa ini"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download Kartu</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 8: AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Audit Log Aktivitas Sistem</h3>
              <p className="text-xs text-slate-500">
                Pencatatan riwayat aksi operator, guru, reset sesi, dan kejadian sistem.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Waktu</th>
                  <th className="py-2.5 px-3 font-semibold">Peran</th>
                  <th className="py-2.5 px-3 font-semibold">User</th>
                  <th className="py-2.5 px-3 font-semibold">Aksi</th>
                  <th className="py-2.5 px-3 font-semibold">Rincian</th>
                  <th className="py-2.5 px-3 font-semibold">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="py-2 px-3 font-mono text-slate-500">{log.timestamp}</td>
                    <td className="py-2 px-3 font-medium text-slate-700 capitalize">{log.userRole}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{log.userIdentifier}</td>
                    <td className="py-2 px-3">
                      <span className="font-mono text-[11px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600">{log.details}</td>
                    <td className="py-2 px-3 font-mono text-slate-400">{log.ipAddress}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 9: PENGATURAN */}
      {activeTab === 'settings' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">Pengaturan Sistem Sekolah</h3>
            <p className="text-xs text-slate-500">
              Konfigurasi umum institusi, batas kecurangan anti-curang, dan Safe Exam Browser (SEB).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Satuan Pendidikan</label>
              <input
                type="text"
                value={schoolSetting.name}
                onChange={e => onUpdateSetting({ ...schoolSetting, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
              <input
                type="text"
                value={schoolSetting.academicYear}
                onChange={e => onUpdateSetting({ ...schoolSetting, academicYear: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Batas Maksimal Pelanggaran Curang (Sebelum Lock)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={schoolSetting.maxViolations}
                onChange={e => onUpdateSetting({ ...schoolSetting, maxViolations: parseInt(e.target.value) || 3 })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">Default: 3 kali (ujian otomatis terkunci)</span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Safe Exam Browser (SEB) Config Key</label>
              <input
                type="text"
                value={schoolSetting.sebConfigKey}
                onChange={e => onUpdateSetting({ ...schoolSetting, sebConfigKey: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-mono"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">Header validasi x-safeexambrowser-configkey</span>
            </div>

            <div className="md:col-span-2 pt-4 border-t border-slate-200">
              <h4 className="font-bold text-slate-800 text-sm mb-1">Pejabat Pengesah Surat & Laporan Nilai CBT</h4>
              <p className="text-slate-500 text-[11px] mb-3">
                Data pejabat yang akan dicantumkan secara otomatis pada lembar cetak Leger Nilai, surat hasil ujian, dan kartu peserta ujian.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sebutan Jabatan Kepala Sekolah</label>
              <input
                type="text"
                value={schoolSetting.principalTitle || 'Plt. Kepala Sekolah'}
                onChange={e => onUpdateSetting({ ...schoolSetting, principalTitle: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                placeholder="Plt. Kepala Sekolah"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Kepala Sekolah / Plt.</label>
              <input
                type="text"
                value={schoolSetting.principalName || 'Legiyo, S.Pd'}
                onChange={e => onUpdateSetting({ ...schoolSetting, principalName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-medium"
                placeholder="Legiyo, S.Pd"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIP Kepala Sekolah / Plt.</label>
              <input
                type="text"
                value={schoolSetting.principalNip || '196907022000031010'}
                onChange={e => onUpdateSetting({ ...schoolSetting, principalNip: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-mono"
                placeholder="196907022000031010"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Koordinator CBT</label>
              <input
                type="text"
                value={schoolSetting.cbtCoordinatorName || 'Dwi Setyarini, S.Pd.'}
                onChange={e => onUpdateSetting({ ...schoolSetting, cbtCoordinatorName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-medium"
                placeholder="Dwi Setyarini, S.Pd."
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIP Koordinator CBT</label>
              <input
                type="text"
                value={schoolSetting.cbtCoordinatorNip || '198502082009032008'}
                onChange={e => onUpdateSetting({ ...schoolSetting, cbtCoordinatorNip: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-mono"
                placeholder="198502082009032008"
              />
            </div>

            <div className="md:col-span-2 pt-4 border-t border-slate-200">
              <label className="block font-semibold text-slate-700 mb-1">Logo Satuan Pendidikan</label>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full border border-slate-200 p-0.5 overflow-hidden shrink-0 bg-white shadow-xs">
                  <img
                    src={schoolSetting.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'}
                    alt="Logo Sekolah"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
                <input
                  type="text"
                  value={schoolSetting.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'}
                  onChange={e => onUpdateSetting({ ...schoolSetting, logoUrl: e.target.value })}
                  placeholder="/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg"
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg outline-none font-mono text-xs"
                />
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">Logo resmi SMP Negeri 12 Banjarbaru yang ditampilkan di laman masuk, navigasi utama, dan kartu ujian siswa.</span>
            </div>
          </div>
        </div>
      )}

      {/* Add Teacher Modal */}
      {showAddTeacherModal && (
        <AddTeacherModal
          isOpen={true}
          onClose={() => setShowAddTeacherModal(false)}
          onAddTeacher={handleAddNewTeacher}
          subjects={subjects}
          classes={classes}
        />
      )}

      {/* Edit Teacher Modal */}
      {editingTeacher && (
        <EditTeacherModal
          isOpen={true}
          onClose={() => setEditingTeacher(null)}
          teacher={editingTeacher}
          onSaveTeacher={handleSaveEditedTeacher}
          subjects={subjects}
          classes={classes}
        />
      )}

      {/* Add Student Modal (Manual) */}
      {showAddStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 border border-slate-200 shadow-xl space-y-4">
            <h4 className="font-bold text-slate-900 text-sm">Tambah Siswa Baru</h4>
            <form onSubmit={handleAddStudent} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIS (Nomor Induk Siswa)</label>
                <input
                  type="text"
                  required
                  placeholder="24031"
                  value={newStudentNis}
                  onChange={e => setNewStudentNis(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap Siswa</label>
                <input
                  type="text"
                  required
                  placeholder="Nama Siswa..."
                  value={newStudentName}
                  onChange={e => setNewStudentName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rombel / Kelas</label>
                <select
                  value={newStudentClassId}
                  onChange={e => setNewStudentClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none bg-white"
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={newStudentGender}
                  onChange={e => setNewStudentGender(e.target.value as 'L' | 'P')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none bg-white"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddStudentModal(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
                >
                  Simpan Siswa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Student from Excel Modal */}
      {showStudentExcelImportModal && (
        <StudentExcelImportModal
          isOpen={true}
          onClose={() => setShowStudentExcelImportModal(false)}
          classes={classes}
          onImportStudents={handleImportExcelStudents}
          existingNisList={students.map(s => s.nis)}
        />
      )}

      {/* Edit Student Modal */}
      {editingStudent && (
        <EditStudentModal
          isOpen={true}
          onClose={() => setEditingStudent(null)}
          student={editingStudent}
          onSaveStudent={handleSaveEditedStudent}
          classes={classes}
        />
      )}

      {/* Subject Form Modal (Add / Edit Mapel & Assign Teachers) */}
      {showSubjectModal && (
        <SubjectFormModal
          isOpen={true}
          onClose={() => {
            setShowSubjectModal(false);
            setEditingSubject(null);
          }}
          onSaveSubject={handleSaveSubject}
          teachers={teachers}
          initialSubject={editingSubject}
        />
      )}

      {/* Exam Schedule Modal (Schedule any subject for 7, 8A, 8B, 9) */}
      {showExamScheduleModal && (
        <ExamScheduleModal
          isOpen={true}
          onClose={() => {
            setShowExamScheduleModal(false);
            setEditingExamSchedule(null);
          }}
          onSaveExam={handleSaveExamSchedule}
          subjects={subjects}
          classes={classes}
          initialExam={editingExamSchedule}
        />
      )}

      {/* Question Import Modal for Operator */}
      {showQuestionImportModal && (
        <QuestionImportModal
          isOpen={true}
          onClose={() => setShowQuestionImportModal(false)}
          onSaveQuestions={handleSaveImportedQuestions}
          subjects={subjects}
          classes={classes}
          initialSubjectId={selectedQSubjectFilter !== 'all' ? selectedQSubjectFilter : undefined}
          initialClassId={selectedQClassFilter !== 'all' ? selectedQClassFilter : undefined}
          isOperator={true}
        />
      )}

      {/* Question Manual Editor Modal for Operator */}
      {showQuestionEditorModal && (
        <QuestionEditorModal
          isOpen={true}
          onClose={() => {
            setShowQuestionEditorModal(false);
            setEditingQuestion(null);
          }}
          onSaveQuestion={handleSaveSingleQuestion}
          subjects={subjects}
          classes={classes}
          initialQuestion={editingQuestion}
          initialSubjectId={selectedQSubjectFilter !== 'all' ? selectedQSubjectFilter : undefined}
          initialClassId={selectedQClassFilter !== 'all' ? selectedQClassFilter : undefined}
          existingQuestions={questionBank.questions}
        />
      )}

      {/* Reset Exam Results Modal */}
      {showResetModal && (
        <ResetExamResultsModal
          isOpen={true}
          onClose={() => {
            setShowResetModal(false);
            setResetTargetSession(null);
          }}
          targetSession={resetTargetSession}
          sessions={sessions}
          classes={classes}
          onConfirmResetSingle={handleConfirmResetSingle}
          onConfirmResetBatch={handleConfirmResetBatch}
          userRole="operator"
          currentExamTitle={exams[0]?.title}
        />
      )}

      {/* Student Answer & Partial-Credit Breakdown Modal */}
      {breakdownTargetSession && (() => {
        const matchedExam = exams.find(e => e.id === breakdownTargetSession.examId) || null;
        const targetSubId = matchedExam?.subjectId || resultsSubjectFilter;
        const matchedSub = subjects.find(s => s.id === targetSubId);
        const sessionQuestions = questionBank.questions.filter(q => {
          const matchSub =
            !targetSubId ||
            q.subjectId === targetSubId ||
            (matchedExam?.questionBankId && q.bankId === matchedExam.questionBankId);
          const matchCls = isQuestionMatchingClass(q.classId, q.grade, breakdownTargetSession.classId);
          return matchSub && matchCls;
        });
        return (
          <StudentAnswerBreakdownModal
            isOpen={true}
            onClose={() => setBreakdownTargetSession(null)}
            session={breakdownTargetSession}
            questions={sessionQuestions}
            exam={matchedExam}
            subjectName={matchedSub?.name || matchedExam?.subjectName}
          />
        );
      })()}

      {/* Export & Print Exam Results Modal */}
      {showExportModal && (
        <ExportExamResultsModal
          isOpen={true}
          onClose={() => setShowExportModal(false)}
          sessions={sessions}
          exams={exams}
          students={students}
          subjects={subjects}
          classes={classes}
          teachers={teachers}
          schoolSetting={schoolSetting}
          isOperator={true}
          initialSubjectId={resultsSubjectFilter}
          initialClassId={selectedClassFilter}
          initialKkm={resultsKkm}
          initialTeacherName={resultsTeacherName}
          initialTeacherNip={resultsTeacherNip}
        />
      )}

      {/* Confirmation Modal: Izinkan Lanjutkan Ujian (Preserves answers_json & resets violations) */}
      {resumeConfirmSession && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-600 px-5 py-4 text-white flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <PlayCircle className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                  Persetujuan Koordinator / Operator
                </span>
                <h3 className="text-base font-bold leading-tight">
                  Izinkan Lanjutkan Ujian
                </h3>
              </div>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p className="text-sm text-slate-800 leading-relaxed">
                Izinkan <strong>{resumeConfirmSession.studentName}</strong> melanjutkan ujian? Seluruh jawaban terakhir siswa akan dipertahankan dan hitungan pelanggaran akan di-reset.
              </p>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">NIS / Kelas</span>
                  <span className="font-semibold text-slate-800">
                    {resumeConfirmSession.nis} · Kelas {resumeConfirmSession.className}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mata Pelajaran</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {exams.find(e => e.id === resumeConfirmSession.examId)?.subjectName ||
                      resumeConfirmSession.examTitle ||
                      resumeConfirmSession.examId}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Jawaban Tersimpan</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {Math.max(
                      resumeConfirmSession.answeredCount || 0,
                      Object.keys(resumeConfirmSession.answers || {}).length
                    )}{' '}
                    soal (tetap utuh)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Sisa Waktu Dipulihkan</span>
                  <span className="font-mono font-bold text-sky-700">
                    {formatRemainingMMSS(
                      resumeConfirmSession.frozenRemainingSeconds ?? resumeConfirmSession.timeRemainingSeconds
                    )}{' '}
                    (utuh, tidak dipotong waktu tunggu)
                  </span>
                </div>
                {resumeConfirmSession.lockReason && (
                  <div className="pt-1 border-t border-slate-200 text-rose-700 font-medium">
                    Keterangan sebelumnya: {resumeConfirmSession.lockReason}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isResumingId === resumeConfirmSession.id}
                  onClick={() => setResumeConfirmSession(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isResumingId === resumeConfirmSession.id}
                  onClick={() => void handleConfirmAllowResumeExam()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>
                    {isResumingId === resumeConfirmSession.id
                      ? 'Menyimpan ke Supabase...'
                      : 'Ya, Izinkan Lanjutkan'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Acak Ulang Pola Soal (Perbarui Salt Pengacakan Jadwal) */}
      {shuffleConfirmExam && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-indigo-700 px-5 py-3.5 text-white flex items-center gap-2.5">
              <Shuffle className="w-5 h-5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold">Acak Ulang Pola Soal &amp; Opsi?</h3>
                <p className="text-[11px] text-indigo-100">
                  Perbarui seed/salt pengacakan Fisher-Yates untuk jadwal ini
                </p>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Perbarui salt pengacakan untuk jadwal{' '}
                <strong className="text-slate-900">{shuffleConfirmExam.title}</strong>? Seluruh urutan nomor soal, urutan opsi pilihan A–E, dan pasangan menjodohkan akan langsung berubah baru dari pola kemarin (namun jawaban yang sudah tersimpan tetap aman karena berbasis ID soal &amp; ID opsi asli).
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mata Pelajaran</span>
                  <span className="font-semibold text-slate-800">{shuffleConfirmExam.subjectName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Salt Saat Ini</span>
                  <span className="font-mono font-bold text-indigo-700">
                    {resolveExamShuffleSalt(shuffleConfirmExam)}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyScheduleId === shuffleConfirmExam.id}
                  onClick={() => setShuffleConfirmExam(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyScheduleId === shuffleConfirmExam.id}
                  onClick={() => void handleConfirmRefreshShuffleSalt()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>
                    {busyScheduleId === shuffleConfirmExam.id
                      ? 'Menyimpan ke Supabase...'
                      : 'Ya, Perbarui Pola Soal'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Hapus Jadwal Ujian Permanen */}
      {deleteConfirmExam && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-rose-700 px-5 py-3.5 text-white flex items-center gap-2.5">
              <Trash2 className="w-5 h-5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold">Hapus Jadwal Ujian Permanen?</h3>
                <p className="text-[11px] text-rose-100">
                  Jadwal akan dihapus dari database Supabase dan cache perangkat
                </p>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Hapus jadwal <strong className="text-slate-900">{deleteConfirmExam.title}</strong> secara permanen? Jadwal ini tidak akan muncul kembali setelah halaman di-refresh.
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mata Pelajaran</span>
                  <span className="font-semibold text-slate-800">{deleteConfirmExam.subjectName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Kelas Target</span>
                  <span className="font-semibold text-slate-800">{deleteConfirmExam.targetClassNames.join(', ')}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Token Ujian</span>
                  <span className="font-mono font-bold text-blue-700">
                    {normalizeScheduleToken(deleteConfirmExam.token) || 'Belum diatur'}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyScheduleId === deleteConfirmExam.id}
                  onClick={() => setDeleteConfirmExam(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyScheduleId === deleteConfirmExam.id}
                  onClick={() => void handleConfirmDeleteExam()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {busyScheduleId === deleteConfirmExam.id
                      ? 'Menghapus...'
                      : 'Ya, Hapus Permanen'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation & Live Progress Modal: Push Semua Bank Soal Lokal ke Supabase */}
      {showPushQuestionsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-indigo-700 px-5 py-3.5 text-white flex items-center gap-2.5">
              <CloudUpload className="w-5 h-5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold">Push Semua Bank Soal Lokal ke Supabase</h3>
                <p className="text-[11px] text-indigo-100">
                  Unggah seluruh soal dari cache browser ke tabel cbt_questions
                </p>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Sistem akan mengunggah <strong className="text-slate-900">{questionBank.questions.length} butir soal</strong> beserta gambar soal, opsi jawaban, bobot nilai, dan kunci jawaban ke tabel <code className="font-mono text-indigo-700 bg-indigo-50 px-1 rounded">public.cbt_questions</code> di database Supabase aktif secara bertahap (20 soal per batch).
              </p>

              {pushQuestionsProgress && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-900">
                    <span>Mengunggah ke Supabase...</span>
                    <span className="font-mono">
                      {pushQuestionsProgress.uploaded} / {pushQuestionsProgress.total} (
                      {pushQuestionsProgress.total > 0
                        ? Math.round((pushQuestionsProgress.uploaded / pushQuestionsProgress.total) * 100)
                        : 0}
                      %)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-indigo-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-200"
                      style={{
                        width: `${
                          pushQuestionsProgress.total > 0
                            ? Math.min(100, Math.round((pushQuestionsProgress.uploaded / pushQuestionsProgress.total) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {!isSupabaseConfigured && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
                  Konfigurasi Supabase belum aktif: {supabaseConfigError || 'Periksa URL & Key Supabase.'}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isPushingQuestionsToSupabase}
                  onClick={() => setShowPushQuestionsModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isPushingQuestionsToSupabase || !isSupabaseConfigured || questionBank.questions.length === 0}
                  onClick={() => void handleConfirmPushAllQuestionsToSupabase()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {isPushingQuestionsToSupabase
                      ? 'Sedang Mengunggah...'
                      : `Ya, Push ${questionBank.questions.length} Soal`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
