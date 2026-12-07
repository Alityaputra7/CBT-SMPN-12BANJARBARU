import React, { useState, useEffect } from 'react';
import { 
  BookOpen, 
  Clock, 
  HelpCircle, 
  Plus, 
  Trash2, 
  Copy, 
  Edit3, 
  CheckCircle, 
  AlertCircle, 
  Download, 
  BarChart3, 
  FileCheck2,
  Check,
  Eye,
  Upload,
  Layers,
  RotateCcw,
  CheckSquare,
  Square,
  Printer,
  FileSpreadsheet,
  ShieldAlert,
  Calculator,
  RefreshCw,
  PlayCircle
} from 'lucide-react';
import { 
  UserAccount, 
  QuestionBank, 
  Question, 
  ExamSchedule, 
  StudentExamSession, 
  ClassRoom,
  Subject,
  Student,
  SchoolSetting,
  PackageScoringMode,
  isSessionCompleted
} from '../../types/cbt';
import { generateDynamicToken } from '../../utils/tokenGenerator';
import { MathTextRenderer } from '../common/MathTextRenderer';
import { QuestionImportModal } from '../common/QuestionImportModal';
import { QuestionEditorModal } from '../common/QuestionEditorModal';
import { ResetExamResultsModal } from '../common/ResetExamResultsModal';
import { ExportExamResultsModal } from '../common/ExportExamResultsModal';
import { InlineQuestionScoreInput } from '../common/InlineQuestionScoreInput';
import { BankWeightSummaryBar } from '../common/BankWeightSummaryBar';
import { StudentAnswerBreakdownModal } from '../common/StudentAnswerBreakdownModal';
import {
  exportExamResultsToXLSX,
  getFilteredResultRows,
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
  roundScore2,
  isEssayQuestion,
  getPackageScoringMode,
  getQuestionPackageKey,
  buildPackageKeyFromFilter
} from '../../utils/questionWeighting';
import {
  unlockStudentSessionInSupabase,
  allowResumeExam,
  calculateUnlockCooldown
} from '../../services/supabaseExamService';

interface GuruDashboardProps {
  teacher: UserAccount;
  questionBank: QuestionBank;
  onUpdateQuestionBank: (bank: QuestionBank) => void;
  exams: ExamSchedule[];
  sessions: StudentExamSession[];
  onUpdateSessions: (sessions: StudentExamSession[]) => void;
  classes: ClassRoom[];
  subjects: Subject[];
  students?: Student[];
  schoolSetting?: SchoolSetting;
  onResetSingleResult?: (sessionId: string, reason?: string) => void;
  onResetAllResults?: (targetClassId?: string, reason?: string) => void;
  onResetLoginSession?: (sessionId: string, studentName: string) => void;
  lastSyncTime?: string;
}

export const GuruDashboard: React.FC<GuruDashboardProps> = ({
  teacher,
  questionBank,
  onUpdateQuestionBank,
  exams,
  sessions,
  onUpdateSessions,
  classes,
  subjects,
  students = [],
  schoolSetting,
  onResetSingleResult,
  onResetAllResults,
  onResetLoginSession,
  lastSyncTime = ''
}) => {
  // 1. Guru Subject Authorization: strictly limit to assigned subjects
  const teacherSubjects = subjects.filter(s => teacher.assignedSubjectIds?.includes(s.id));
  const effectiveTeacherSubjects = teacherSubjects.length > 0 
    ? teacherSubjects 
    : (subjects.filter(s => s.assignedTeacherIds?.includes(teacher.id)).length > 0
        ? subjects.filter(s => s.assignedTeacherIds?.includes(teacher.id))
        : [subjects[0]]);
  const teacherSubjectIds = effectiveTeacherSubjects.map(s => s.id);

  const [activeTab, setActiveTab] = useState<'bank' | 'monitor' | 'correction' | 'analysis' | 'results'>('bank');
  const [tokenInfo, setTokenInfo] = useState(generateDynamicToken());
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(null);

  // Bulk Delete Selection State
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);

  // Reset Results Modal State
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [resetTargetSession, setResetTargetSession] = useState<StudentExamSession | null>(null);
  const [breakdownTargetSession, setBreakdownTargetSession] = useState<StudentExamSession | null>(null);
  const [isResumingId, setIsResumingId] = useState<string | null>(null);
  const [resumeFeedbackToast, setResumeFeedbackToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Export Results Modal State for Guru
  const [showExportModal, setShowExportModal] = useState<boolean>(false);

  // Filter state: default to teacher's first assigned subject
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>(
    effectiveTeacherSubjects[0]?.id || 'sbj-mat'
  );
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [resultsKkm, setResultsKkm] = useState<number>(() => {
    const firstSubId = effectiveTeacherSubjects[0]?.id || 'sbj-mat';
    return exams.find(e => e.subjectId === firstSubId)?.kkm ?? 75;
  });
  const [resultsTeacherName, setResultsTeacherName] = useState<string>(teacher.name || '');
  const [resultsTeacherNip, setResultsTeacherNip] = useState<string>(teacher.usernameOrNip || '-');

  const handleGuruSubjectChange = (newSubId: string) => {
    setSelectedSubjectFilter(newSubId);
    const matchedExam = exams.find(e => e.subjectId === newSubId);
    setResultsKkm(matchedExam?.kkm ?? 75);
  };

  // Question Modals
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [showEditorModal, setShowEditorModal] = useState<boolean>(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);

  // Correction state
  const [selectedSessionForGrading, setSelectedSessionForGrading] = useState<StudentExamSession | null>(null);
  const [selectedEssayQuestion, setSelectedEssayQuestion] = useState<Question | null>(null);
  const [essayGradingScore, setEssayGradingScore] = useState<number>(15);
  const [essayFeedback, setEssayFeedback] = useState<string>('Jawaban dan langkah penyelesaian sudah sangat tepat.');

  // Direct native Excel (.xlsx) download handler for Guru
  const handleDirectExportGuruXLSX = () => {
    const effectiveSubId =
      selectedSubjectFilter && selectedSubjectFilter !== 'all'
        ? selectedSubjectFilter
        : effectiveTeacherSubjects[0]?.id || 'sbj-mat';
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
        teacherName: resultsTeacherName.trim() || teacher.name,
        teacherNip: resultsTeacherNip.trim() || teacher.usernameOrNip || '-',
        printedAt: new Date().toLocaleString('id-ID')
      },
      filename
    );
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setTokenInfo(generateDynamicToken());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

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
      const now = Date.now();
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
        deviceSessionId: undefined,
        adminActionAt: now,
        submittedAt: undefined,
        timeRemainingSeconds: 90 * 60,
        isOnline: false
      } : s));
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
            deviceSessionId: undefined,
            adminActionAt: now,
            submittedAt: undefined,
            timeRemainingSeconds: 90 * 60,
            isOnline: false
          };
        }
        return s;
      }));
    }
  };

  const formatRemainingMMSS = (seconds?: number | null): string => {
    const safeSec =
      typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
    const mins = Math.floor(safeSec / 60);
    const secs = safeSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleAllowResumeSession = async (sessionId: string, studentName: string) => {
    const targetSession = sessions.find(s => s.id === sessionId);
    if (!targetSession) return;
    const matchingExam = exams.find(e => e.id === targetSession.examId);
    setIsResumingId(sessionId);
    try {
      const result = await allowResumeExam(targetSession.id, targetSession, {
        examDurationMinutes: matchingExam?.durationMinutes,
      });
      const restoredStr = formatRemainingMMSS(result.session.timeRemainingSeconds);
      onUpdateSessions(
        sessions.map(s =>
          s.id === sessionId || (s.nis === targetSession.nis && s.examId === targetSession.examId)
            ? result.session
            : s
        )
      );
      if (!result.success && result.error) {
        setResumeFeedbackToast({
          type: 'error',
          message: `Status lokal diperbarui untuk ${studentName} (sisa waktu ${restoredStr}), namun sinkronisasi Supabase gagal: ${result.error}`,
        });
      } else {
        setResumeFeedbackToast({
          type: 'success',
          message: `${studentName} telah diizinkan melanjutkan ujian! Sisa waktu ${restoredStr} dikembalikan utuh tanpa pengurangan, jawaban aman, dan pelanggaran di-reset ke 0.`,
        });
      }
      setTimeout(() => {
        setResumeFeedbackToast(prev => (prev && prev.message.includes(studentName) ? null : prev));
      }, 9000);
    } finally {
      setIsResumingId(null);
    }
  };

  const handleUnlockSession = async (sessionId: string, studentName: string) => {
    const targetSession = sessions.find(s => s.id === sessionId);
    if (!targetSession) return;
    const matchingExam = exams.find(e => e.id === targetSession.examId);
    setIsResumingId(sessionId);
    try {
      const result = await unlockStudentSessionInSupabase(targetSession, {
        resetViolations: true,
        examDurationMinutes: matchingExam?.durationMinutes,
      });
      const cooldownInfo = calculateUnlockCooldown(result.session.lockCount || targetSession.lockCount || 1);
      const restoredStr = formatRemainingMMSS(result.session.timeRemainingSeconds);
      onUpdateSessions(sessions.map(s => (s.id === sessionId ? result.session : s)));
      setResumeFeedbackToast({
        type: result.success ? 'success' : 'error',
        message: result.success
          ? `Blokiran ${studentName} dibuka! Sisa waktu ${restoredStr} dikembalikan utuh, pelanggaran di-reset ke 0 (masa tunggu ${cooldownInfo.penaltyMinutes} menit).`
          : `Blokiran lokal ${studentName} dibuka (${restoredStr}), namun sinkronisasi Supabase bermasalah: ${result.error}`,
      });
      setTimeout(() => {
        setResumeFeedbackToast(prev => (prev && prev.message.includes(studentName) ? null : prev));
      }, 9000);
    } finally {
      setIsResumingId(null);
    }
  };


  // Bulk Delete Actions for Guru
  const handleToggleSelectQuestion = (qId: string) => {
    setSelectedQuestionIds(prev => 
      prev.includes(qId) ? prev.filter(id => id !== qId) : [...prev, qId]
    );
  };

  const handleToggleSelectAll = (visibleQuestions: Question[]) => {
    const visibleIds = visibleQuestions.map(q => q.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedQuestionIds.includes(id));
    if (allSelected) {
      setSelectedQuestionIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedQuestionIds(prev => Array.from(new Set([...prev, ...visibleIds])));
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

  // Inline quick score edit directly on Bank Soal row -> preserves Manual mode & never overwritten
  const handleInlineUpdatePoints = (targetQ: Question, nextPoints: number) => {
    if (targetQ.subjectId && !teacherSubjectIds.includes(targetQ.subjectId)) {
      alert('Akses Ditolak: Anda hanya dapat mengubah skor untuk mata pelajaran yang Anda ampu!');
      return;
    }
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
    if (selectedQuestion?.id === targetQ.id) {
      setSelectedQuestion({ ...selectedQuestion, points: cleanPoints });
    }
  };

  const handleToggleScoringMode = (nextMode: PackageScoringMode) => {
    const targetSub = selectedSubjectFilter || teacherSubjectIds[0] || 'sbj-mat';
    const targetClasses =
      selectedClassFilter !== 'all' ? [selectedClassFilter] : ['cls-1', 'cls-8', 'cls-9'];
    const nextModes: Record<string, PackageScoringMode> = {
      ...(questionBank.packageScoringModes || {})
    };
    targetClasses.forEach(clsId => {
      nextModes[buildPackageKeyFromFilter(targetSub, clsId)] = nextMode;
    });

    let updatedQuestions = questionBank.questions;
    if (nextMode === 'auto') {
      updatedQuestions = recalculateAllQuestionWeights(questionBank.questions, {
        subjectId: targetSub,
        classId: selectedClassFilter || 'all'
      });
    }

    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updatedQuestions.length,
      questions: updatedQuestions,
      packageScoringModes: nextModes,
      weightSchemaVersion: 2
    });
    if (selectedQuestion) {
      const refreshed = updatedQuestions.find(q => q.id === selectedQuestion.id);
      if (refreshed) setSelectedQuestion(refreshed);
    }
  };

  const handleBulkDelete = () => {
    if (selectedQuestionIds.length === 0) return;
    if (confirm(`Apakah Anda yakin ingin menghapus ${selectedQuestionIds.length} butir soal terpilih? Tindakan ini tidak dapat dibatalkan.`)) {
      const touchedKeys = new Set(
        questionBank.questions
          .filter(q => selectedQuestionIds.includes(q.id))
          .map(q => getQuestionPackageKey(q))
      );
      const rawRemaining = questionBank.questions.filter(q => !selectedQuestionIds.includes(q.id));
      const remainingQuestions = applyAutoWeightsForExplicitAutoPackages(
        rawRemaining,
        touchedKeys,
        questionBank.packageScoringModes || {}
      );
      onUpdateQuestionBank({
        ...questionBank,
        totalQuestions: remainingQuestions.length,
        questions: remainingQuestions
      });
      setSelectedQuestionIds([]);
      if (selectedQuestion && selectedQuestionIds.includes(selectedQuestion.id)) {
        setSelectedQuestion(remainingQuestions[0] || null);
      }
      alert(`Berhasil menghapus ${selectedQuestionIds.length} butir soal.`);
    }
  };

  const handleDuplicateQuestion = (q: Question) => {
    if (q.subjectId && !teacherSubjectIds.includes(q.subjectId)) {
      alert('Akses Ditolak: Anda hanya dapat menduplikat soal untuk mata pelajaran yang Anda ampu!');
      return;
    }
    const dup: Question = {
      ...q,
      id: `q-${Date.now()}`,
      number: questionBank.questions.length + 1,
      prompt: `${q.prompt} (Salinan)`
    };
    const touchedKeys = new Set([getQuestionPackageKey(dup)]);
    const updated = applyAutoWeightsForExplicitAutoPackages(
      [...questionBank.questions, dup],
      touchedKeys,
      questionBank.packageScoringModes || {}
    );
    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updated.length,
      questions: updated
    });
  };

  const handleDeleteQuestion = (id: string) => {
    const targetQ = questionBank.questions.find(q => q.id === id);
    if (targetQ && targetQ.subjectId && !teacherSubjectIds.includes(targetQ.subjectId)) {
      alert('Akses Ditolak: Anda hanya dapat menghapus butir soal untuk mata pelajaran Anda sendiri!');
      return;
    }
    if (confirm('Hapus butir soal ini?')) {
      const touchedKeys = new Set(targetQ ? [getQuestionPackageKey(targetQ)] : []);
      const filtered = applyAutoWeightsForExplicitAutoPackages(
        questionBank.questions.filter(q => q.id !== id),
        touchedKeys,
        questionBank.packageScoringModes || {}
      );
      onUpdateQuestionBank({
        ...questionBank,
        totalQuestions: filtered.length,
        questions: filtered
      });
      setSelectedQuestion(filtered[0] || null);
      setSelectedQuestionIds(prev => prev.filter(qid => qid !== id));
    }
  };

  const handleSaveQuestion = (question: Question, targetSubjectId: string, targetClassId: string) => {
    const finalSub = targetSubjectId || selectedSubjectFilter || teacherSubjectIds[0] || 'sbj-mat';
    if (!teacherSubjectIds.includes(finalSub)) {
      alert('Akses Ditolak: Anda hanya berhak menginput soal untuk mata pelajaran yang Anda ampu!');
      return;
    }

    const finalCls = targetClassId || (selectedClassFilter !== 'all' ? selectedClassFilter : 'cls-1');
    const finalGrade = finalCls === 'cls-8' ? 'VIII' : (finalCls === 'cls-9' ? 'IX' : 'VII');

    const existingIndex = questionBank.questions.findIndex(q => q.id === question.id);
    const prevQ = existingIndex >= 0 ? questionBank.questions[existingIndex] : undefined;
    let rawUpdatedQuestions: Question[];

    const preparedQ: Question = {
      ...question,
      points: roundScore2(Math.max(0, Number(question.points) || 0)),
      subjectId: finalSub,
      classId: finalCls,
      grade: finalGrade,
      bankId: `qbank-${finalSub}`
    };

    if (existingIndex >= 0) {
      rawUpdatedQuestions = [...questionBank.questions];
      rawUpdatedQuestions[existingIndex] = preparedQ;
    } else {
      preparedQ.number = questionBank.questions.length + 1;
      rawUpdatedQuestions = [...questionBank.questions, preparedQ];
    }

    const pkgKey = getQuestionPackageKey(preparedQ);
    const prevPointsChangedManually =
      prevQ !== undefined && Math.abs(roundScore2(prevQ.points) - preparedQ.points) > 0.001;
    const currentModes = { ...(questionBank.packageScoringModes || {}) };

    // If teacher manually changed the points field, lock package into 'manual' mode so it's NEVER overwritten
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
    const savedFinalQ = updatedQuestions.find(q => q.id === preparedQ.id) || preparedQ;

    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updatedQuestions.length,
      questions: updatedQuestions,
      packageScoringModes: currentModes,
      weightSchemaVersion: 2
    });
    setSelectedQuestion(savedFinalQ);
    setEditingQuestion(null);
    setShowEditorModal(false);
    alert(`Butir soal berhasil disimpan (Bobot skor: ${formatPointsDisplay(savedFinalQ.points)} poin) dan langsung aktif untuk peserta ujian.`);
  };

  const handleSaveImportedQuestions = (imported: Question[], targetSubjectId: string, targetClassId: string) => {
    const finalSub = targetSubjectId || selectedSubjectFilter || teacherSubjectIds[0] || 'sbj-mat';
    if (!teacherSubjectIds.includes(finalSub)) {
      alert('Akses Ditolak: Anda hanya berhak mengimpor soal untuk mata pelajaran yang Anda ampu!');
      return;
    }

    const finalCls = targetClassId || (selectedClassFilter !== 'all' ? selectedClassFilter : 'cls-1');
    const finalGrade = finalCls === 'cls-8' ? 'VIII' : (finalCls === 'cls-9' ? 'IX' : 'VII');
    const startingNum = questionBank.questions.length + 1;

    const renumbered = imported.map((q, idx) => ({
      ...q,
      subjectId: finalSub,
      classId: finalCls,
      grade: finalGrade,
      bankId: `qbank-${finalSub}`,
      number: startingNum + idx
    }));
    const pkgKey = buildPackageKeyFromFilter(finalSub, finalCls);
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
    const firstWeighted = updated.find(q => q.id === renumbered[0]?.id) || updated[0];
    setSelectedQuestion(firstWeighted);
    alert(`Berhasil mengimpor ${imported.length} butir soal ke ${finalSub}. Anda dapat mengatur skor per nomor secara manual atau menekan "Hitung Ulang Bobot Otomatis".`);
  };

  const handleRecalculateGuruWeights = () => {
    const targetSub = selectedSubjectFilter || teacherSubjectIds[0] || 'sbj-mat';
    if (
      !confirm(
        'Hitung ulang seluruh bobot soal pada paket mata pelajaran & kelas terpilih secara otomatis (100 poin tanpa esai, atau 80 PG + 20 Esai = 100 poin)? Bobot manual pada paket ini akan diganti dengan hasil distribusi otomatis.'
      )
    ) {
      return;
    }
    const updated = recalculateAllQuestionWeights(questionBank.questions, {
      subjectId: targetSub,
      classId: selectedClassFilter || 'all'
    });
    onUpdateQuestionBank({
      ...questionBank,
      totalQuestions: updated.length,
      questions: updated,
      weightSchemaVersion: 2
    });
    if (selectedQuestion) {
      const refreshed = updated.find(q => q.id === selectedQuestion.id);
      if (refreshed) setSelectedQuestion(refreshed);
    }
    alert('Bobot seluruh soal pada paket terpilih berhasil dihitung ulang secara otomatis (Total tepat 100 poin: 100 PG atau 80 PG + 20 Esai).');
  };

  // Save manual essay grade for teacher's subject (purely using actual configured essay points per question)
  const handleSaveEssayScore = (session: StudentExamSession, questionId: string) => {
    const currentExam = exams.find(e => e.id === session.examId);
    const exSubId = currentExam?.subjectId || selectedSubjectFilter;
    const pkgQs = questionBank.questions.filter(
      q =>
        (q.subjectId === exSubId || (!q.subjectId && exSubId === 'sbj-mat')) &&
        isQuestionMatchingClass(q.classId, q.grade, session.classId)
    );
    const essayQs = pkgQs.filter(q => isEssayQuestion(q));
    const actualMaxEssayBucket = roundScore2(
      essayQs.reduce((acc, eq) => acc + Math.max(0, Number(eq.points) || 0), 0)
    );
    const targetEssayQ = essayQs.find(eq => eq.id === questionId);
    const maxSingleScore = targetEssayQ ? Math.max(0, Number(targetEssayQ.points) || 0) : actualMaxEssayBucket;

    const scoreVal = roundScore2(Math.max(0, Math.min(maxSingleScore, Number(essayGradingScore) || 0)));
    const updatedAnswers = {
      ...session.answers,
      [questionId]: {
        answer: session.answers[questionId]?.answer || '',
        isDoubtful: false,
        scoreObtained: scoreVal,
        updatedAt: Date.now()
      }
    };

    let rawEssayTotal = 0;
    essayQs.forEach(eq => {
      if (eq.id === questionId) {
        rawEssayTotal += scoreVal;
      } else if (session.answers[eq.id]?.scoreObtained !== undefined) {
        rawEssayTotal += Math.max(0, Math.min(Number(eq.points) || 0, Number(session.answers[eq.id]?.scoreObtained) || 0));
      }
    });

    const totalEssayScore = roundScore2(Math.min(actualMaxEssayBucket, rawEssayTotal));
    const updatedFinalScore = roundScore2((Number(session.scorePg) || 0) + totalEssayScore);
    const kkm = currentExam?.kkm || 75;
    const now = Date.now();

    const updatedSessions = sessions.map(s => {
      if (s.id === session.id) {
        return {
          ...s,
          answers: updatedAnswers,
          scoreEssay: totalEssayScore,
          finalScore: updatedFinalScore,
          isPassed: updatedFinalScore >= kkm,
          updatedAt: new Date().toISOString(),
          adminActionAt: now
        };
      }
      return s;
    });

    onUpdateSessions(updatedSessions);
    alert(`Nilai uraian siswa ${session.studentName} berhasil disimpan. Skor uraian: ${formatPointsDisplay(totalEssayScore)} / ${formatPointsDisplay(actualMaxEssayBucket)}, Nilai akhir: ${formatPointsDisplay(updatedFinalScore)}`);
    setSelectedSessionForGrading(null);
    setSelectedEssayQuestion(null);
  };

  // Sessions scoped strictly to this teacher's assigned subjects
  const teacherSessions = sessions.filter(s => {
    const ex = exams.find(e => e.id === s.examId);
    return ex ? teacherSubjectIds.includes(ex.subjectId) : false;
  });

  const teacherLockedSessions = teacherSessions.filter(s => s.isLocked || s.status === 'locked');
  const teacherViolatedSessions = teacherSessions.filter(
    s => s.isLocked || s.status === 'locked' || s.violationsCount > 0
  );

  // Class analytics calculations scoped to teacher's subjects
  const completedSessions = teacherSessions.filter(s => isSessionCompleted(s.status));
  const averageScore = completedSessions.length > 0 
    ? Math.round(completedSessions.reduce((acc, curr) => acc + curr.finalScore, 0) / completedSessions.length)
    : 0;
  const passCount = completedSessions.filter(s => {
    const kkm = exams.find(e => e.id === s.examId)?.kkm || 75;
    return s.finalScore >= kkm;
  }).length;
  const passRate = completedSessions.length > 0 
    ? Math.round((passCount / completedSessions.length) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Portal Guru & Pengawas CBT
            </h2>
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded">
              Pengampu Mata Pelajaran
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {teacher.name} (NIP: {teacher.usernameOrNip}) · {effectiveTeacherSubjects.map(s => s.name).join(', ')}
          </p>
        </div>

        {/* Classroom Projector Token Box */}
        <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white px-5 py-3 rounded-xl shadow-md border border-emerald-700 flex items-center gap-4">
          <div>
            <div className="text-[10px] text-emerald-200 uppercase tracking-wider font-bold">
              Token Aktif Ruang Ujian (5 Menit)
            </div>
            <div className="text-2xl font-mono font-bold tracking-widest text-amber-300">
              {tokenInfo.token}
            </div>
          </div>
          <div className="border-l border-white/20 pl-4 text-right">
            <div className="text-[10px] text-emerald-200">Kedaluwarsa:</div>
            <div className="text-sm font-mono font-bold text-white flex items-center justify-end gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              {tokenInfo.expiresInSeconds}s
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-3xl">
        <button
          onClick={() => setActiveTab('bank')}
          className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'bank' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Bank Soal ({questionBank.questions.filter(q => !q.subjectId || teacherSubjectIds.includes(q.subjectId)).length})
        </button>
        <button
          onClick={() => setActiveTab('monitor')}
          className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'monitor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Monitor Ujian</span>
          {teacherLockedSessions.length > 0 && (
            <span className="px-1.5 py-0.2 bg-rose-600 text-white text-[10px] font-bold rounded-full">
              {teacherLockedSessions.length} Terkunci
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('correction')}
          className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'correction' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          Koreksi Uraian ({completedSessions.length})
        </button>
        <button
          onClick={() => setActiveTab('analysis')}
          className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'analysis' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Analisis Butir
        </button>
        <button
          onClick={() => setActiveTab('results')}
          className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
            activeTab === 'results' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
          Rekap & Ekspor Nilai ({completedSessions.length})
        </button>
      </div>

      {/* TAB 1: BANK SOAL */}
      {activeTab === 'bank' && (
        <div className="space-y-4">
          {/* Action Bar for Bank Soal */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-xl">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-0.5">Mata Pelajaran (Diampu):</label>
                <select
                  value={selectedSubjectFilter}
                  onChange={e => {
                    setSelectedSubjectFilter(e.target.value);
                    setSelectedQuestionIds([]);
                  }}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-semibold text-blue-800"
                >
                  {effectiveTeacherSubjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-0.5">Kelompok Kelas:</label>
                <select
                  value={selectedClassFilter}
                  onChange={e => {
                    setSelectedClassFilter(e.target.value);
                    setSelectedQuestionIds([]);
                  }}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium"
                >
                  <option value="all">Semua Kelas</option>
                  {QUESTION_CLASS_GROUPS.map(cg => (
                    <option key={cg.id} value={cg.id}>{cg.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                Impor CSV / Excel / Word
              </button>
              <button
                onClick={() => {
                  setEditingQuestion(null);
                  setShowEditorModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Input Soal Manual
              </button>
            </div>
          </div>

          {/* Live Weight Accumulation & Manual/Auto Scoring Mode Bar */}
          {(() => {
            const visibleForSummary = questionBank.questions.filter(q => {
              const isOwnSubject = teacherSubjectIds.includes(q.subjectId || '');
              if (!isOwnSubject) return false;
              if (selectedSubjectFilter && selectedSubjectFilter !== 'all' && q.subjectId !== selectedSubjectFilter) {
                return false;
              }
              return isQuestionMatchingClass(q.classId, q.grade, selectedClassFilter);
            });
            const weightSummary = getPackageWeightSummary(visibleForSummary);
            const activeSub = selectedSubjectFilter || teacherSubjectIds[0] || 'sbj-mat';
            const activeMode = getPackageScoringMode(
              questionBank,
              activeSub,
              selectedClassFilter !== 'all' ? selectedClassFilter : 'cls-1'
            );
            return (
              <BankWeightSummaryBar
                summary={weightSummary}
                scoringMode={activeMode}
                canTogglePackageMode={selectedClassFilter !== 'all'}
                onChangeMode={handleToggleScoringMode}
                onRecalculateAuto={handleRecalculateGuruWeights}
                subjects={effectiveTeacherSubjects}
              />
            );
          })()}

          {/* Bulk Selection Notification & Action Banner */}
          {selectedQuestionIds.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs shadow-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center font-bold text-[11px]">
                  {selectedQuestionIds.length}
                </span>
                <span className="font-bold text-rose-900">
                  {selectedQuestionIds.length} butir soal dipilih
                </span>
                <span className="text-rose-600 text-[11px] hidden sm:inline">
                  (Anda dapat menghapus beberapa butir soal sekaligus)
                </span>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold transition-colors shadow-2xs cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus {selectedQuestionIds.length} Soal Terpilih
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQuestionIds([])}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg border border-slate-300 font-medium transition-colors cursor-pointer"
                >
                  Batal Pilih
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question List Column */}
          {(() => {
            const filteredGuruQuestions = questionBank.questions.filter(q => {
              // Guru only accesses their own subject questions
              const isOwnSubject = teacherSubjectIds.includes(q.subjectId || '');
              if (!isOwnSubject) return false;

              // Filter by specific selected subject
              if (selectedSubjectFilter && selectedSubjectFilter !== 'all' && q.subjectId !== selectedSubjectFilter) {
                return false;
              }

              // Filter by class using combined Kelas VIII logic
              return isQuestionMatchingClass(q.classId, q.grade, selectedClassFilter);
            });

            const allSelected = filteredGuruQuestions.length > 0 && filteredGuruQuestions.every(q => selectedQuestionIds.includes(q.id));

            return (
              <div className="lg:col-span-4 space-y-2">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAll(filteredGuruQuestions)}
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
                  </div>
                  <span className="text-xs font-bold text-slate-700">
                    {filteredGuruQuestions.length} Soal
                  </span>
                </div>

                <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                  {filteredGuruQuestions.length === 0 ? (
                    <div className="p-6 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500 space-y-2">
                      <p>Belum ada butir soal untuk mata pelajaran atau kelompok kelas ini.</p>
                      <button
                        onClick={() => {
                          setEditingQuestion(null);
                          setShowEditorModal(true);
                        }}
                        className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Butir Soal Baru
                      </button>
                    </div>
                  ) : (
                    filteredGuruQuestions.map((q, idx) => {
                      const isChecked = selectedQuestionIds.includes(q.id);
                      const isSelected = selectedQuestion?.id === q.id;

                      return (
                        <div
                          key={q.id}
                          onClick={() => setSelectedQuestion(q)}
                          className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/40 shadow-xs ring-1 ring-blue-500/30'
                              : isChecked
                              ? 'border-amber-400 bg-amber-50/30'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                e.stopPropagation();
                                handleToggleSelectQuestion(q.id);
                              }}
                              className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between text-xs gap-1 flex-wrap">
                                <span className="font-bold text-slate-900">Soal #{idx + 1}</span>
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                    {getQuestionClassLabel(q.classId, q.grade)}
                                  </span>
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                                    {q.type.replace('_', ' ')}
                                  </span>
                                  <InlineQuestionScoreInput
                                    value={q.points}
                                    onCommit={pts => handleInlineUpdatePoints(q, pts)}
                                    compact
                                    ariaLabel={`Bobot skor soal #${idx + 1}`}
                                  />
                                </div>
                              </div>
                              <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                {q.prompt.replace(/\$\$[\s\S]+?\$\$/g, '[Rumus]').replace(/\$[^\$]+?\$/g, '[Rumus]')}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })()}

            {/* Question Detail & KaTeX Live Preview */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
              {selectedQuestion ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Butir Soal #{selectedQuestion.number} ({selectedQuestion.type.toUpperCase()})
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                        <InlineQuestionScoreInput
                          value={selectedQuestion.points}
                          onCommit={pts => handleInlineUpdatePoints(selectedQuestion, pts)}
                          ariaLabel={`Edit cepat skor soal #${selectedQuestion.number}`}
                        />
                        <span>· Tingkat: <strong className="text-slate-700">{selectedQuestion.difficulty || 'sedang'}</strong></span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDuplicateQuestion(selectedQuestion)}
                        className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                        title="Duplikat Soal"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setEditingQuestion(selectedQuestion);
                          setShowEditorModal(true);
                        }}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit Butir Soal"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteQuestion(selectedQuestion.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Hapus Soal"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Question Prompt with KaTeX */}
                  <div>
                    <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                      Teks Pertanyaan &amp; Formula KaTeX:
                    </h4>
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm leading-relaxed overflow-x-auto">
                      {selectedQuestion.imageUrl && (
                        <div className="mb-3 flex justify-center">
                          <img 
                            src={selectedQuestion.imageUrl} 
                            alt={`Ilustrasi Soal No. ${selectedQuestion.number}`}
                            className="object-contain max-h-72 w-auto max-w-full mx-auto rounded-lg border border-slate-200 bg-white" 
                          />
                        </div>
                      )}
                      <MathTextRenderer content={selectedQuestion.prompt} />
                    </div>
                  </div>

                  {/* Multi-statement Benar / Salah Preview */}
                  {selectedQuestion.type === 'benar_salah' &&
                    selectedQuestion.statements &&
                    selectedQuestion.statements.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                          Pernyataan Benar / Salah ({selectedQuestion.statements.length} Butir):
                        </h4>
                        <div className="space-y-2">
                          {selectedQuestion.statements.map((st, sIdx) => (
                            <div
                              key={st.id}
                              className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="w-6 h-6 rounded-md bg-white border border-slate-200 flex items-center justify-center font-bold font-mono text-slate-600 shrink-0">
                                  {String.fromCharCode(97 + sIdx)}
                                </span>
                                <div className="min-w-0 flex-1 overflow-x-auto">
                                  <MathTextRenderer content={st.text} />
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

                  {/* Options if PG or PG Kompleks */}
                  {['pg', 'pg_kompleks', 'benar_salah'].includes(selectedQuestion.type) && selectedQuestion.options.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                        Pilihan Jawaban:
                      </h4>
                      <div className="space-y-2">
                        {selectedQuestion.options.map(opt => {
                          const isCorrect = selectedQuestion.correctAnswers?.includes(opt.id);
                          return (
                            <div
                              key={opt.id}
                              className={`p-3 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                                isCorrect 
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' 
                                : 'bg-white border-slate-200 text-slate-700'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <span className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center font-bold font-mono text-slate-700 shrink-0">
                                  {opt.id}
                                </span>
                                <div className="min-w-0 flex-1 overflow-x-auto space-y-1.5">
                                  {opt.imageUrl && (
                                    <img
                                      src={opt.imageUrl}
                                      alt={`Gambar Opsi ${opt.id}`}
                                      className="object-contain max-h-36 w-auto max-w-full rounded border border-slate-200 bg-white"
                                    />
                                  )}
                                  <MathTextRenderer content={opt.text} />
                                </div>
                              </div>
                              {isCorrect && (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded shrink-0">
                                  Kunci Benar
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Mencocokkan (Menjodohkan) Pairs Preview */}
                  {selectedQuestion.type === 'mencocokkan' && selectedQuestion.matchingPairs && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                        Pasangan Soal Menjodohkan (Kunci):
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                        {selectedQuestion.matchingPairs.map((pair, pIdx) => (
                          <div key={pIdx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 overflow-x-auto">
                              <MathTextRenderer content={pair.leftText} inline />
                            </div>
                            <span className="text-slate-400 font-bold px-2 shrink-0">↔</span>
                            <div className="min-w-0 flex-1 overflow-x-auto text-right font-semibold text-blue-700">
                              <MathTextRenderer content={pair.rightText} inline />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Isian Singkat Answer */}
                  {selectedQuestion.type === 'isian' && (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs flex items-center gap-2">
                      <span className="font-bold text-blue-900 shrink-0">Kunci Jawaban Isian Singkat:</span>
                      <div className="font-semibold text-blue-700 min-w-0 flex-1 overflow-x-auto">
                        <MathTextRenderer content={selectedQuestion.correctAnswerText} inline />
                      </div>
                    </div>
                  )}

                  {/* Essay Rubric */}
                  {selectedQuestion.type === 'uraian' && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed space-y-1">
                      <span className="font-bold block">Pedoman Penskoran / Rubrik Guru:</span>
                      <MathTextRenderer content={selectedQuestion.essayRubric} />
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-12 text-slate-400 text-sm">
                  Pilih atau tambah butir soal baru.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MONITOR UJIAN */}
      {activeTab === 'monitor' && (() => {
        const maxViolations = schoolSetting?.maxViolations || 3;
        const getPriority = (s: StudentExamSession) => {
          if (s.isLocked || s.status === 'locked') return 0;
          if (s.violationsCount > 0 && s.status === 'in_progress') return 1;
          if (s.status === 'in_progress') return 2;
          if (isSessionCompleted(s.status)) return 3;
          if (s.isOnline) return 4;
          return 5;
        };

        const sortedTeacherSessions = [...teacherSessions].sort((a, b) => {
          const pDiff = getPriority(a) - getPriority(b);
          if (pDiff !== 0) return pDiff;
          const hbDiff = (b.lastHeartbeat || 0) - (a.lastHeartbeat || 0);
          if (hbDiff !== 0) return hbDiff;
          return a.studentName.localeCompare(b.studentName);
        });

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Pemantauan Ujian ({effectiveTeacherSubjects.map(s => s.name).join(', ')})
                  </h3>
                  {lastSyncTime && (
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      Sync: {lastSyncTime}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Memantau {sortedTeacherSessions.length} sesi siswa pada mata pelajaran Anda · Kelas {classes.map(c => c.name).join(', ')}.
                </p>
              </div>
              <button
                onClick={handleOpenResetBatch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer shadow-2xs self-start sm:self-auto"
                title="Reset semua hasil ujian siswa untuk remedial kelas"
              >
                <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                Reset Hasil Ujian Kelas
              </button>
            </div>

            {teacherViolatedSessions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                <div className="flex items-center gap-2 text-rose-800 text-xs font-bold">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Terdeteksi {teacherLockedSessions.length} siswa terkunci ({maxViolations}/{maxViolations} pelanggaran) dan {teacherViolatedSessions.length} catatan pelanggaran pada mata pelajaran Anda.
                  </span>
                </div>
                {teacherLockedSessions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {teacherLockedSessions.map(ls => (
                      <div key={ls.id} className="flex flex-wrap items-center gap-2 bg-white border border-rose-300 rounded-lg px-2.5 py-1.5 text-xs">
                        <span className="font-bold text-slate-900">{ls.studentName}</span>
                        <span className="text-slate-500">({ls.className})</span>
                        <span className="font-mono text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                          {ls.violationsCount}/{maxViolations}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                          Sisa Waktu Dibekukan: {formatRemainingMMSS(ls.frozenRemainingSeconds ?? ls.timeRemainingSeconds)}
                        </span>
                        <button
                          type="button"
                          disabled={isResumingId === ls.id}
                          onClick={() => void handleAllowResumeSession(ls.id, ls.studentName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                          title="Izinkan siswa melanjutkan ujian dengan sisa waktu utuh & reset pelanggaran ke 0"
                        >
                          <PlayCircle className="w-3 h-3" />
                          {isResumingId === ls.id ? 'Memproses...' : 'Izinkan Melanjutkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenResetSingle(ls)}
                          className="px-2 py-1 text-[11px] font-semibold bg-rose-100 text-rose-800 rounded hover:bg-rose-200 cursor-pointer"
                        >
                          Reset Akun
                        </button>
                      </div>
                    ))}
                  </div>
                )}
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
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{resumeFeedbackToast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setResumeFeedbackToast(null)}
                  className="text-[11px] font-semibold underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Tutup
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold">NIS</th>
                    <th className="py-2.5 px-3 font-semibold">Nama Siswa & Mapel</th>
                    <th className="py-2.5 px-3 font-semibold">Kelas</th>
                    <th className="py-2.5 px-3 font-semibold">Status Pengerjaan</th>
                    <th className="py-2.5 px-3 font-semibold">Progres Soal</th>
                    <th className="py-2.5 px-3 font-semibold">Pelanggaran</th>
                    <th className="py-2.5 px-3 font-semibold">Nilai</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi Guru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedTeacherSessions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                        Belum ada siswa yang memulai ujian untuk mata pelajaran {effectiveTeacherSubjects.map(s => s.name).join(', ')}. Data akan muncul otomatis secara real-time saat siswa mulai mengerjakan.
                      </td>
                    </tr>
                  ) : (
                    sortedTeacherSessions.map(s => {
                      const studentExam = exams.find(e => e.id === s.examId);
                      const subjectTotalQ = studentExam
                        ? questionBank.questions.filter(q =>
                            q.subjectId === studentExam.subjectId &&
                            isQuestionMatchingClass(q.classId, q.grade, s.classId)
                          ).length
                        : 0;
                      const totalQ = subjectTotalQ > 0 ? subjectTotalQ : (studentExam?.totalQuestions || 25);
                      const answeredCount = Object.values(s.answers || {}).filter(
                        a => a && a.answer !== '' && (!Array.isArray(a.answer) || a.answer.length > 0)
                      ).length;
                      const isSessionLocked = s.isLocked || s.status === 'locked';
                      const isSessionDone = isSessionCompleted(s.status);
                      const hasScore = isSessionDone || (s.status === 'in_progress' && answeredCount > 0) || s.finalScore > 0;
                      const kkm = studentExam?.kkm || 75;
                      const canResetAccount =
                        isSessionLocked ||
                        s.violationsCount > 0 ||
                        s.status !== 'not_started' ||
                        isSessionDone ||
                        s.finalScore > 0 ||
                        answeredCount > 0 ||
                        s.isOnline ||
                        Boolean(s.deviceSessionId);

                      return (
                        <tr key={s.id} className={`hover:bg-slate-50/60 ${isSessionLocked ? 'bg-rose-50/40' : ''}`}>
                          <td className="py-2 px-3 font-mono text-slate-700">{s.nis}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            <div>{s.studentName}</div>
                            {studentExam && (
                              <span className="inline-block mt-0.5 text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 rounded">
                                {studentExam.subjectName}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{s.className}</td>
                          <td className="py-2 px-3">
                            {isSessionLocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold">
                                <ShieldAlert className="w-3 h-3" /> Terkunci
                              </span>
                            ) : isSessionDone ? (
                              <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                                <CheckCircle className="w-3.5 h-3.5" /> Selesai
                              </span>
                            ) : s.status === 'in_progress' ? (
                              <span className="text-blue-700 font-medium inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" /> Mengerjakan
                              </span>
                            ) : s.isOnline ? (
                              <span className="text-sky-700 font-medium inline-flex items-center gap-1">
                                Sudah Login
                              </span>
                            ) : (
                              <span className="text-slate-400">Belum Login</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">
                            {answeredCount}/{totalQ} soal
                            {s.status === 'in_progress' && typeof s.currentQuestionIndex === 'number' && (
                              <span className="block text-[10px] text-slate-400">No. {s.currentQuestionIndex + 1}</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <span className={`font-mono font-bold ${
                              isSessionLocked || s.violationsCount >= maxViolations
                                ? 'text-rose-700'
                                : s.violationsCount > 0
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                            }`}>
                              {s.violationsCount}/{maxViolations}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">
                            {hasScore ? (
                              <span className={s.finalScore >= kkm ? 'text-emerald-700' : 'text-amber-700'}>
                                {s.finalScore}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {(isSessionLocked ||
                                (isSessionDone &&
                                  (Boolean(s.lockReason) ||
                                    s.violationsCount >= maxViolations ||
                                    (s.floatingWindowCount || 0) >= 3))) && (
                                <button
                                  type="button"
                                  disabled={isResumingId === s.id}
                                  onClick={() => void handleAllowResumeSession(s.id, s.studentName)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
                                  title="Izinkan siswa melanjutkan ujian dengan sisa waktu utuh (tidak berkurang selama terkunci), jawaban aman & pelanggaran di-reset ke 0"
                                >
                                  <PlayCircle className="w-3 h-3" />
                                  {isResumingId === s.id ? 'Memproses...' : 'Izinkan Melanjutkan'}
                                </button>
                              )}
                              {isSessionLocked && (
                                <button
                                  type="button"
                                  disabled={isResumingId === s.id}
                                  onClick={() => void handleUnlockSession(s.id, s.studentName)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded transition-colors cursor-pointer disabled:opacity-60"
                                  title="Buka kunci dengan sanksi masa tunggu progresif (sisa waktu tetap utuh)"
                                >
                                  Buka Kunci
                                </button>
                              )}
                              {(s.isOnline || s.deviceSessionId || s.status === 'in_progress' || isSessionLocked) && onResetLoginSession && (
                                <button
                                  onClick={() => onResetLoginSession(s.id, s.studentName)}
                                  className="px-2 py-1 text-[11px] font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded transition-colors cursor-pointer"
                                  title="Reset login perangkat agar siswa bisa masuk ulang dari perangkat baru"
                                >
                                  Reset Login / Sesi
                                </button>
                              )}
                              {canResetAccount && (
                                <button
                                  onClick={() => handleOpenResetSingle(s)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer"
                                  title="Reset akun, pelanggaran, atau nilai siswa untuk remedial / ulang"
                                >
                                  <RotateCcw className="w-3 h-3 text-rose-600" />
                                  <span>Reset Akun</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* TAB 3: KOREKSI URAIAN (HANYA MATA PELAJARAN GURU SENDIRI) */}
      {activeTab === 'correction' && (() => {
        const submittedSessions = teacherSessions.filter(s => isSessionCompleted(s.status));

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Penilaian & Koreksi Manual Soal Uraian ({effectiveTeacherSubjects.map(s => s.name).join(', ')})
                </h3>
                <p className="text-xs text-slate-500">
                  Guru hanya mengoreksi lembar jawaban uraian mata pelajarannya sendiri. Nilai akhir siswa otomatis dikalkulasi ulang.
                </p>
              </div>
              <button
                onClick={handleOpenResetBatch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                Reset Hasil Ujian Kelas
              </button>
            </div>

            {submittedSessions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
                Belum ada siswa yang menyelesaikan ujian untuk mata pelajaran yang Anda ampu ({effectiveTeacherSubjects.map(s => s.name).join(', ')}).
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {submittedSessions.map(s => {
                  const currentExam = exams.find(e => e.id === s.examId);
                  const examSubId = currentExam?.subjectId || teacherSubjectIds[0] || 'sbj-mat';
                  const examSubName = subjects.find(sub => sub.id === examSubId)?.name || 'Mata Pelajaran';
                  const kkm = currentExam?.kkm || 75;
                  
                  const essayQuestions = questionBank.questions.filter(q => 
                    q.type === 'uraian' &&
                    (q.subjectId === examSubId || (!q.subjectId && examSubId === 'sbj-mat')) &&
                    isQuestionMatchingClass(q.classId, q.grade, s.classId)
                  );

                  return (
                    <div key={s.id} className="p-4 border border-slate-200 rounded-xl space-y-3 bg-slate-50/40 hover:border-slate-300 transition-colors">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="font-bold text-sm text-slate-900">{s.studentName}</h4>
                          <span className="text-xs text-slate-500">
                            NIS {s.nis} · {s.className} · {examSubName}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold bg-blue-100 text-blue-800 px-2.5 py-1 rounded">
                          Skor Esai: {formatPointsDisplay(s.scoreEssay)}p
                        </span>
                      </div>

                      {essayQuestions.length === 0 ? (
                        <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-500 italic">
                          Tidak ada butir soal uraian untuk mata pelajaran ini. Nilai otomatis dari PG/Kompleks (Maks 100 Poin).
                        </div>
                      ) : (
                        essayQuestions.map(eq => {
                          const studentAns = s.answers[eq.id]?.answer || (eq.id === 'mat-7' || eq.id === 'q-6' ? s.answers['q-6']?.answer : undefined);
                          const studentScore = s.answers[eq.id]?.scoreObtained;

                          return (
                            <div key={eq.id} className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-2">
                              <div className="flex items-center justify-between text-slate-700">
                                <span className="font-bold text-slate-900">
                                  Soal Uraian #{eq.number} (Maks {formatPointsDisplay(eq.points)} poin)
                                </span>
                                {studentScore !== undefined ? (
                                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    Skor: {formatPointsDisplay(studentScore)}/{formatPointsDisplay(eq.points)}
                                  </span>
                                ) : (
                                  <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                    Belum Dinilai
                                  </span>
                                )}
                              </div>

                              <p className="text-slate-800 italic whitespace-pre-wrap bg-slate-50 p-2.5 rounded border border-slate-100 text-xs">
                                {typeof studentAns === 'string' && studentAns.trim() ? studentAns : 'Siswa tidak mengisi jawaban uraian'}
                              </p>

                              <button
                                onClick={() => {
                                  setSelectedSessionForGrading(s);
                                  setSelectedEssayQuestion(eq);
                                  setEssayGradingScore(studentScore !== undefined ? studentScore : eq.points);
                                }}
                                className="w-full py-1.5 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer text-center"
                              >
                                Beri Nilai Soal #{eq.number}
                              </button>
                            </div>
                          );
                        })
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                        <span className="text-xs text-slate-600">
                          Total Nilai Akhir: <strong className={s.finalScore >= kkm ? 'text-emerald-700' : 'text-rose-600'}>{formatPointsDisplay(s.finalScore)}/100</strong>
                        </span>
                        <button
                          onClick={() => handleOpenResetSingle(s)}
                          className="py-1 px-2.5 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer inline-flex items-center gap-1"
                          title="Reset ujian siswa ini"
                        >
                          <RotateCcw className="w-3 h-3 text-rose-600" />
                          <span>Reset Siswa</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 4: ANALISIS BUTIR & NILAI */}
      {activeTab === 'analysis' && (() => {
        const teacherQuestions = questionBank.questions.filter(
          q => !q.subjectId || teacherSubjectIds.includes(q.subjectId)
        );
        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Analisis Butir Soal & Statistik Kelas ({effectiveTeacherSubjects.map(s => s.name).join(', ')})
                </h3>
                <p className="text-xs text-slate-500">
                  Rata-rata kelas, tingkat kesukaran soal, dan daya beda untuk mata pelajaran yang Anda ampu.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDirectExportGuruXLSX}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer shadow-2xs"
                  title="Unduh file Microsoft Excel resmi (.xlsx)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Download Excel (.xlsx)</span>
                </button>
                <button
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shadow-2xs"
                  title="Cetak laporan nilai resmi berkop sekolah atau simpan PDF"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500">Rata-rata Nilai Kelas</span>
                <div className="text-2xl font-bold font-mono text-blue-700 mt-1">{averageScore} / 100</div>
                <span className="text-[11px] text-slate-400">KKM: 75.00</span>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500">Persentase Ketuntasan</span>
                <div className="text-2xl font-bold font-mono text-emerald-600 mt-1">{passRate}%</div>
                <span className="text-[11px] text-slate-400">{passCount} Siswa Tuntas</span>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500">Jumlah Peserta Mengumpulkan</span>
                <div className="text-2xl font-bold font-mono text-slate-800 mt-1">{completedSessions.length}</div>
                <span className="text-[11px] text-slate-400">Dari total {students.length || teacherSessions.length} siswa</span>
              </div>
            </div>

            <div className="pt-2">
              <h4 className="text-xs font-bold text-slate-800 mb-3 uppercase tracking-wide">
                Tingkat Kesukaran Butir Soal ({teacherQuestions.length} Soal)
              </h4>
              <div className="space-y-2">
                {teacherQuestions.map((q, idx) => (
                  <div key={q.id} className="p-3 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-900 mr-2">Soal #{idx + 1}</span>
                      <span className="text-slate-600">({q.type.toUpperCase()} · {getQuestionClassLabel(q.classId, q.grade)})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-slate-700">{q.points} Poin</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        q.difficulty === 'mudah' ? 'bg-emerald-100 text-emerald-800' :
                        q.difficulty === 'sedang' ? 'bg-blue-100 text-blue-800' :
                        'bg-amber-100 text-amber-800'
                      }`}>
                        {q.difficulty}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 5: REKAP & EKSPOR NILAI SISWA */}
      {activeTab === 'results' && (() => {
        const effectiveSubId =
          selectedSubjectFilter && selectedSubjectFilter !== 'all'
            ? selectedSubjectFilter
            : effectiveTeacherSubjects[0]?.id || 'sbj-mat';
        const activeSubjectObj = subjects.find(s => s.id === effectiveSubId);
        const currentSubName = activeSubjectObj?.name || 'Mata Pelajaran';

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
        const avgTeacherScore =
          resultRows.length > 0
            ? Math.round((resultRows.reduce((acc, curr) => acc + curr.finalScore, 0) / resultRows.length) * 10) / 10
            : 0;
        const formattedKkm = formatKkmDisplay(resultsKkm);

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Rekapitulasi Nilai &amp; Ketuntasan Siswa — {currentSubName}
                  </h3>
                  {lastSyncTime && (
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      Sync: {lastSyncTime}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Menampilkan hasil khusus mata pelajaran {currentSubName}, diurutkan otomatis berdasarkan Kelas lalu Abjad Nama Siswa.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleOpenResetBatch}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer shadow-2xs"
                  title="Reset hasil ujian kelas untuk ulangan remedial"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                  Reset Hasil Kelas
                </button>
                <button
                  onClick={handleDirectExportGuruXLSX}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
                  title={`Unduh Excel resmi (${buildExportFilename(activeSubjectObj, selectedClassFilter, classes, 'xlsx')})`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Download Excel (.xlsx)</span>
                </button>
                <button
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
                  title="Pratinjau laporan resmi berkop SMPN 12 Banjarbaru dan cetak / simpan PDF"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
              </div>
            </div>

            {/* Filters, KKM, & Teacher Metadata */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    Mata Pelajaran (Wajib)
                  </label>
                  <select
                    value={effectiveSubId}
                    onChange={e => handleGuruSubjectChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-semibold text-slate-900"
                  >
                    {effectiveTeacherSubjects.map(sub => (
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
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium text-slate-800"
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
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-blue-700 border border-slate-300 rounded-lg bg-white outline-none"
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
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                    NIP Guru
                  </label>
                  <input
                    type="text"
                    value={resultsTeacherNip}
                    onChange={e => setResultsTeacherNip(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white outline-none text-slate-800"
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
                    <span className="font-bold text-blue-700 font-mono">{avgTeacherScore}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Table */}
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
                        Belum ada siswa pada filter mata pelajaran {currentSubName} dan kelas ini.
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
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              {r.statusLabel}
                            </span>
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
                                onClick={() => setBreakdownTargetSession(r.rawSession!)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer"
                                title="Lihat rincian koreksi jawaban & perolehan poin parsial siswa ini"
                              >
                                <Eye className="w-3 h-3 text-blue-600" />
                                <span>Rincian</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenResetSingle(r.rawSession!)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer"
                                title="Reset akun atau hasil ujian siswa ini"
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

      {/* Manual Question Editor Modal for Guru (Only Assigned Subjects) */}
      {showEditorModal && (
        <QuestionEditorModal
          isOpen={true}
          onClose={() => {
            setShowEditorModal(false);
            setEditingQuestion(null);
          }}
          onSaveQuestion={handleSaveQuestion}
          subjects={effectiveTeacherSubjects}
          classes={classes}
          initialQuestion={editingQuestion}
          initialSubjectId={selectedSubjectFilter}
          initialClassId={selectedClassFilter !== 'all' ? selectedClassFilter : undefined}
          existingQuestions={questionBank.questions}
        />
      )}

      {/* Question Import Modal for Guru (Only Assigned Subjects) */}
      {showImportModal && (
        <QuestionImportModal
          isOpen={true}
          onClose={() => setShowImportModal(false)}
          onSaveQuestions={handleSaveImportedQuestions}
          subjects={effectiveTeacherSubjects}
          classes={classes}
          initialSubjectId={selectedSubjectFilter}
          initialClassId={selectedClassFilter !== 'all' ? selectedClassFilter : undefined}
          isOperator={false}
        />
      )}

      {/* Manual Essay Grading Modal */}
      {selectedSessionForGrading && selectedEssayQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4 my-8">
            <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  Koreksi Uraian: {selectedSessionForGrading.studentName}
                </h4>
                <p className="text-xs text-slate-500">
                  NIS {selectedSessionForGrading.nis} · {selectedSessionForGrading.className}
                </p>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                Bobot: {selectedEssayQuestion.points} Poin
              </span>
            </div>

            {/* Question Prompt */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                Naskah Pertanyaan Uraian #{selectedEssayQuestion.number}:
              </span>
              <div className="text-xs text-slate-800 overflow-x-auto">
                <MathTextRenderer content={selectedEssayQuestion.prompt} />
              </div>
            </div>

            {/* Rubric */}
            {selectedEssayQuestion.essayRubric && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs space-y-1 text-amber-900">
                <span className="font-bold block">Pedoman Penskoran / Rubrik Guru:</span>
                <div className="leading-relaxed">
                  <MathTextRenderer content={selectedEssayQuestion.essayRubric} />
                </div>
              </div>
            )}

            {/* Student Answer */}
            <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-600 block">Lembar Jawaban Siswa:</span>
              <p className="italic text-slate-800 whitespace-pre-wrap text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                {(() => {
                  const directAns = selectedSessionForGrading.answers[selectedEssayQuestion.id]?.answer;
                  const fallbackAns = (selectedEssayQuestion.id === 'mat-7' || selectedEssayQuestion.id === 'q-6')
                    ? selectedSessionForGrading.answers['q-6']?.answer
                    : undefined;
                  const ans = directAns || fallbackAns;
                  return typeof ans === 'string' && ans.trim() ? ans : 'Siswa tidak mengisi lembar jawaban uraian';
                })()}
              </p>
            </div>

            <div className="space-y-3 text-xs pt-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Skor Diberikan (0 s/d {formatPointsDisplay(selectedEssayQuestion.points)} Poin):
                </label>
                <input
                  type="number"
                  min={0}
                  max={selectedEssayQuestion.points}
                  step="0.25"
                  value={essayGradingScore}
                  onChange={e => {
                    const parsed = parseFloat(e.target.value);
                    const safeVal = Number.isFinite(parsed)
                      ? roundScore2(Math.min(selectedEssayQuestion.points, Math.max(0, parsed)))
                      : 0;
                    setEssayGradingScore(safeVal);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-base font-bold text-blue-700 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan / Feedback Guru untuk Siswa:
                </label>
                <textarea
                  rows={2}
                  value={essayFeedback}
                  onChange={e => setEssayFeedback(e.target.value)}
                  placeholder="Berikan catatan koreksi atau penjelasan perolehan skor..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSessionForGrading(null);
                    setSelectedEssayQuestion(null);
                  }}
                  className="px-4 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100 cursor-pointer font-medium"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveEssayScore(selectedSessionForGrading, selectedEssayQuestion.id)}
                  className="px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shadow-sm transition-colors"
                >
                  Simpan Nilai Uraian
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Exam Results Modal for Guru */}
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
          userRole="guru"
          currentExamTitle={exams[0]?.title}
        />
      )}

      {/* Student Answer & Partial-Credit Breakdown Modal for Guru */}
      {breakdownTargetSession && (() => {
        const matchedExam = exams.find(e => e.id === breakdownTargetSession.examId) || null;
        const targetSubId = matchedExam?.subjectId || selectedSubjectFilter;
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

      {/* Export & Print Exam Results Modal for Guru */}
      {showExportModal && (
        <ExportExamResultsModal
          isOpen={true}
          onClose={() => setShowExportModal(false)}
          sessions={sessions}
          exams={exams}
          students={students}
          subjects={effectiveTeacherSubjects}
          classes={classes}
          teachers={[teacher]}
          schoolSetting={schoolSetting}
          currentTeacher={teacher}
          isOperator={false}
          initialSubjectId={selectedSubjectFilter}
          initialClassId={selectedClassFilter}
          initialKkm={resultsKkm}
          initialTeacherName={resultsTeacherName}
          initialTeacherNip={resultsTeacherNip}
        />
      )}
    </div>
  );
};
