import * as XLSX from 'xlsx';
import {
  StudentExamSession,
  ExamSchedule,
  Student,
  Subject,
  ClassRoom,
  SchoolSetting,
  UserAccount,
  isSessionCompleted
} from '../types/cbt';
import { isExamMatchingStudentClass } from './classGroups';
import { roundScore2 } from './questionWeighting';

export interface ExportFilterOptions {
  subjectId: string;
  classId?: string;
  statusFilter?: 'all' | 'completed' | 'in_progress' | 'not_started';
  kkmOverride?: number;
  includeUnstartedEnrolledStudents?: boolean;
}

export interface ExamResultRow {
  no: number;
  nis: string;
  studentName: string;
  gender: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  examId?: string;
  examTitle: string;
  examDate: string;
  statusCode: 'completed' | 'in_progress' | 'locked' | 'not_started';
  statusLabel: string;
  scorePg: number;
  scoreEssay: number;
  finalScore: number;
  kkm: number;
  isPassed: boolean;
  violationsCount: number;
  submittedAt: string;
  deviceInfo: string;
  sessionId?: string;
  rawSession?: StudentExamSession;
}

export interface ExamReportMetadata {
  schoolName: string;
  npsn: string;
  schoolAddress: string;
  academicYear: string;
  semester: string;
  subjectName: string;
  subjectCode?: string;
  classLabel: string;
  kkm: number;
  teacherName: string;
  teacherNip: string;
  printedAt?: string;
}

/**
 * Natural school class ordering: VII < VIII < VIII-A < VIII-B < IX < others
 */
export function getClassSortRank(className: string): number {
  const norm = (className || '').trim().toUpperCase().replace(/^KELAS\s+/, '');
  if (norm === 'VII' || norm === '7') return 10;
  if (norm.startsWith('VII')) return 11;
  if (norm === 'VIII' || norm === '8') return 20;
  if (norm === 'VIII-A' || norm === 'VIII A' || norm === '8A' || norm === '8-A') return 21;
  if (norm === 'VIII-B' || norm === 'VIII B' || norm === '8B' || norm === '8-B') return 22;
  if (norm.startsWith('VIII')) return 25;
  if (norm === 'IX' || norm === '9') return 30;
  if (norm.startsWith('IX')) return 31;
  return 99;
}

/**
 * Checks whether a student/session class matches the selected class/rombel filter
 */
export function matchesClassFilter(
  itemClassId: string | undefined,
  itemClassName: string | undefined,
  classFilterId?: string
): boolean {
  if (!classFilterId || classFilterId === 'all') return true;

  const normId = (itemClassId || '').trim().toLowerCase();
  const normName = (itemClassName || '').trim().toUpperCase();

  if (classFilterId === 'cls-8') {
    return (
      normId === 'cls-8' ||
      normId === 'cls-8a' ||
      normId === 'cls-8b' ||
      normId === 'cls-2' ||
      normId === 'cls-3' ||
      normName.includes('VIII') ||
      normName === '8' ||
      normName.startsWith('8')
    );
  }

  return normId === classFilterId.trim().toLowerCase();
}

/**
 * Automatically resolves the assigned teacher (name & NIP) for a given subject
 */
export function resolveSubjectTeacher(
  subjectId: string,
  subjects: Subject[],
  teachers: UserAccount[] = [],
  schoolSetting?: SchoolSetting,
  fallbackTeacher?: UserAccount
): { name: string; nip: string } {
  const subject = subjects.find(s => s.id === subjectId);

  // 1. Direct lookup in teachers list by assignedSubjectIds
  const byTeacherAssigned = teachers.find(t => t.assignedSubjectIds?.includes(subjectId));
  if (byTeacherAssigned) {
    return {
      name: byTeacherAssigned.name,
      nip: byTeacherAssigned.usernameOrNip || '-'
    };
  }

  // 2. Reverse lookup via subject.assignedTeacherIds
  const assignedIds = subject?.assignedTeacherIds;
  if (assignedIds && assignedIds.length > 0) {
    const bySubjectAssigned = teachers.find(t => assignedIds.includes(t.id));
    if (bySubjectAssigned) {
      return {
        name: bySubjectAssigned.name,
        nip: bySubjectAssigned.usernameOrNip || '-'
      };
    }
  }

  // 3. Fallback to logged-in teacher (in Guru module)
  if (fallbackTeacher) {
    return {
      name: fallbackTeacher.name,
      nip: fallbackTeacher.usernameOrNip || '-'
    };
  }

  // 4. Fallback to school CBT Coordinator
  return {
    name: schoolSetting?.cbtCoordinatorName || 'Dwi Setyarini, S.Pd.',
    nip: schoolSetting?.cbtCoordinatorNip || '198502082009032008'
  };
}

/**
 * Format KKM neatly with two decimal places (e.g., 75 -> "75.00")
 */
export function formatKkmDisplay(kkm: number): string {
  const safe = Number.isFinite(kkm) ? kkm : 75;
  return safe.toFixed(2);
}

/**
 * Returns a clean human-readable class label for report headers & Excel metadata
 */
export function getClassFilterLabel(classId: string, classes: ClassRoom[]): string {
  if (!classId || classId === 'all') return 'Semua Kelas';
  if (classId === 'cls-8') return 'Kelas VIII (VIII-A & VIII-B)';
  const found = classes.find(c => c.id === classId);
  return found ? `Kelas ${found.name}` : `Kelas ${classId}`;
}

/**
 * Returns a short, filename-safe subject slug (e.g. "PJOK", "Matematika", "Bahasa_Indonesia")
 */
function getShortSubjectSlug(subject?: Subject): string {
  if (!subject) return 'Mapel';
  const codePrefix = (subject.code || '').split('-')[0]?.trim();
  const knownShortNames: Record<string, string> = {
    'sbj-mat': 'Matematika',
    'sbj-ipa': 'IPA',
    'sbj-ips': 'IPS',
    'sbj-bin': 'Bahasa_Indonesia',
    'sbj-big': 'Bahasa_Inggris',
    'sbj-ppkn': 'PPKn',
    'sbj-pai': 'PAI',
    'sbj-btq': 'BTQ',
    'sbj-pjok': 'PJOK',
    'sbj-inf': 'Informatika',
    'sbj-seni': 'Prakarya',
    'sbj-bk': 'BK'
  };
  if (knownShortNames[subject.id]) {
    return knownShortNames[subject.id];
  }
  const cleanName = subject.name
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleanName || codePrefix || 'Mapel';
}

/**
 * Builds clean dynamic filename, e.g. "Rekap_Nilai_PJOK_Kelas_IX.xlsx"
 */
export function buildExportFilename(
  subject: Subject | undefined,
  classId: string,
  classes: ClassRoom[],
  extension: 'xlsx' | 'csv' = 'xlsx'
): string {
  const subSlug = getShortSubjectSlug(subject);
  let clsSlug = 'Semua_Kelas';
  if (classId === 'cls-8') {
    clsSlug = 'Kelas_VIII';
  } else if (classId && classId !== 'all') {
    const clsName = classes.find(c => c.id === classId)?.name || classId;
    clsSlug = `Kelas_${clsName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
  }
  return `Rekap_Nilai_${subSlug}_${clsSlug}.${extension}`;
}

function getSessionPriorityScore(session: StudentExamSession): number {
  if (isSessionCompleted(session.status)) return 4;
  if (session.status === 'in_progress') return 3;
  if (session.isLocked || session.status === 'locked') return 2;
  if ((session.finalScore ?? 0) > 0 || (session.scorePg ?? 0) > 0) return 1;
  return 0;
}

function formatSubmittedAt(submittedAt?: string): string {
  if (!submittedAt) return '-';
  const parsedMs = Date.parse(submittedAt);
  if (!Number.isNaN(parsedMs)) {
    return new Date(parsedMs).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  return submittedAt;
}

/**
 * Strictly filter and format exam results for a SINGLE specific subject (plus optional class filter),
 * deduplicating per student, including enrolled students who haven't started yet as "Belum Mengerjakan",
 * and sorting cleanly by Class then Student Name alphabetically.
 */
export function getFilteredResultRows(
  sessions: StudentExamSession[],
  exams: ExamSchedule[],
  students: Student[],
  subjects: Subject[],
  classes: ClassRoom[],
  options: ExportFilterOptions
): ExamResultRow[] {
  const {
    subjectId,
    classId = 'all',
    statusFilter = 'all',
    kkmOverride,
    includeUnstartedEnrolledStudents = true
  } = options;

  // Enforce specific subject selection (fallback to first subject if empty/'all')
  const effectiveSubjectId =
    subjectId && subjectId !== 'all' ? subjectId : subjects[0]?.id || '';
  if (!effectiveSubjectId) return [];

  const targetSubject = subjects.find(s => s.id === effectiveSubjectId);
  const subjectExams = exams.filter(e => e.subjectId === effectiveSubjectId);
  const subjectExamIds = new Set(subjectExams.map(e => e.id));
  const primarySubjectExam = subjectExams[0];
  const effectiveKkm =
    typeof kkmOverride === 'number' && Number.isFinite(kkmOverride)
      ? kkmOverride
      : primarySubjectExam?.kkm ?? 75;

  // Match sessions strictly belonging to this subject
  const matchingSubjectSessions = sessions.filter(session => {
    if (subjectExamIds.has(session.examId)) return true;
    const examObj = exams.find(e => e.id === session.examId);
    if (examObj) {
      return examObj.subjectId === effectiveSubjectId;
    }
    // Fallback title match only when session references a deleted/unknown exam ID
    if (targetSubject && session.examTitle) {
      const titleLower = session.examTitle.toLowerCase();
      const nameLower = targetSubject.name.toLowerCase();
      const shortSlug = getShortSubjectSlug(targetSubject).replace(/_/g, ' ').toLowerCase();
      return titleLower.includes(nameLower) || (shortSlug.length >= 3 && titleLower.includes(shortSlug));
    }
    return false;
  });

  // Deduplicate per student (preferring completed > in_progress > locked > higher score > newer heartbeat)
  const bestSessionByStudentKey = new Map<string, StudentExamSession>();
  for (const session of matchingSubjectSessions) {
    const matchedStudent = students.find(
      s => s.id === session.studentId || s.nis.trim() === (session.nis || '').trim()
    );
    const key = (matchedStudent?.nis || session.nis || session.studentId || session.id).trim();
    const existing = bestSessionByStudentKey.get(key);
    if (!existing) {
      bestSessionByStudentKey.set(key, session);
    } else {
      const newPrio = getSessionPriorityScore(session);
      const oldPrio = getSessionPriorityScore(existing);
      if (
        newPrio > oldPrio ||
        (newPrio === oldPrio && (session.finalScore ?? 0) > (existing.finalScore ?? 0)) ||
        (newPrio === oldPrio &&
          (session.finalScore ?? 0) === (existing.finalScore ?? 0) &&
          (session.lastHeartbeat ?? 0) > (existing.lastHeartbeat ?? 0))
      ) {
        bestSessionByStudentKey.set(key, session);
      }
    }
  }

  type RawEntry = {
    nis: string;
    studentName: string;
    gender: string;
    classId: string;
    className: string;
    session?: StudentExamSession;
    exam?: ExamSchedule;
  };

  const entriesByKey = new Map<string, RawEntry>();

  // 1. Add all real matching sessions for this subject (matching class filter)
  for (const [key, session] of bestSessionByStudentKey.entries()) {
    const matchedStudent = students.find(
      s => s.id === session.studentId || s.nis.trim() === (session.nis || '').trim()
    );
    const resolvedClassId = matchedStudent?.classId || session.classId || '';
    const resolvedClassName =
      matchedStudent?.className ||
      classes.find(c => c.id === resolvedClassId)?.name ||
      session.className ||
      '-';

    if (!matchesClassFilter(resolvedClassId, resolvedClassName, classId)) {
      continue;
    }

    entriesByKey.set(key, {
      nis: (matchedStudent?.nis || session.nis || '-').trim(),
      studentName: matchedStudent?.name || session.studentName || '-',
      gender: matchedStudent?.gender === 'L' ? 'L' : matchedStudent?.gender === 'P' ? 'P' : '-',
      classId: resolvedClassId,
      className: resolvedClassName,
      session,
      exam: exams.find(e => e.id === session.examId) || primarySubjectExam
    });
  }

  // 2. Include enrolled students eligible for this subject who have not started yet
  if (includeUnstartedEnrolledStudents && students.length > 0) {
    for (const student of students) {
      if (!matchesClassFilter(student.classId, student.className, classId)) {
        continue;
      }
      // If subject has scheduled exam(s), verify student's class is included in at least one schedule
      if (subjectExams.length > 0) {
        const eligibleForExam = subjectExams.some(ex =>
          isExamMatchingStudentClass(ex, student.classId, student.className)
        );
        if (!eligibleForExam) continue;
      }

      const key = student.nis.trim();
      if (!entriesByKey.has(key)) {
        entriesByKey.set(key, {
          nis: student.nis.trim(),
          studentName: student.name,
          gender: student.gender === 'L' ? 'L' : student.gender === 'P' ? 'P' : '-',
          classId: student.classId,
          className:
            student.className ||
            classes.find(c => c.id === student.classId)?.name ||
            '-',
          session: undefined,
          exam: primarySubjectExam
        });
      }
    }
  }

  // 3. Transform into ExamResultRow and apply statusFilter
  const rows: ExamResultRow[] = [];
  for (const entry of entriesByKey.values()) {
    const s = entry.session;
    const ex = entry.exam;

    let statusCode: ExamResultRow['statusCode'] = 'not_started';
    let statusLabel = 'Belum Mengerjakan';

    if (s) {
      if (isSessionCompleted(s.status)) {
        statusCode = 'completed';
        statusLabel = 'Selesai';
      } else if (s.isLocked || s.status === 'locked') {
        statusCode = 'locked';
        statusLabel = 'Terkunci';
      } else if (s.status === 'in_progress') {
        statusCode = 'in_progress';
        statusLabel = 'Sedang Mengerjakan';
      }
    }

    if (statusFilter === 'completed' && statusCode !== 'completed') continue;
    if (statusFilter === 'in_progress' && statusCode !== 'in_progress') continue;
    if (statusFilter === 'not_started' && statusCode !== 'not_started') continue;

    const scorePg = roundScore2(s?.scorePg ?? 0);
    const scoreEssay = roundScore2(s?.scoreEssay ?? 0);
    const finalScore = roundScore2(s?.finalScore ?? 0);

    rows.push({
      no: 0,
      nis: entry.nis,
      studentName: entry.studentName,
      gender: entry.gender,
      classId: entry.classId,
      className: entry.className,
      subjectId: effectiveSubjectId,
      subjectName: targetSubject?.name || ex?.subjectName || 'Mata Pelajaran',
      examId: s?.examId || ex?.id,
      examTitle: ex?.title || s?.examTitle || `UAS Semester Ganjil - ${targetSubject?.name || ''}`,
      examDate: ex?.date || new Date().toISOString().split('T')[0],
      statusCode,
      statusLabel,
      scorePg,
      scoreEssay,
      finalScore,
      kkm: effectiveKkm,
      isPassed: finalScore >= effectiveKkm,
      violationsCount: s?.violationsCount ?? 0,
      submittedAt: formatSubmittedAt(s?.submittedAt),
      deviceInfo: s?.deviceInfo || '-',
      sessionId: s?.id,
      rawSession: s
    });
  }

  // 4. Sort cleanly by Class order, then alphabetically by Student Name
  rows.sort((a, b) => {
    const rankDiff = getClassSortRank(a.className) - getClassSortRank(b.className);
    if (rankDiff !== 0) return rankDiff;
    const classCmp = a.className.localeCompare(b.className, 'id');
    if (classCmp !== 0) return classCmp;
    return a.studentName.localeCompare(b.studentName, 'id');
  });

  // 5. Assign sequential numbering
  return rows.map((row, idx) => ({
    ...row,
    no: idx + 1
  }));
}

/**
 * Builds a structured SheetJS (.xlsx) WorkBook for a single subject & class filter.
 * Row 1-4: School Title, Report Title, Subject/Class/KKM, Teacher/NIP/Academic Year
 * Row 5: Blank separator
 * Row 6: Table Header (No, NIS, Nama Siswa, L/P, Kelas, PG/Obj, Uraian, Nilai Akhir, Ketuntasan, Status Pengerjaan)
 * Row 7+: Student score rows with explicit string NIS (no scientific notation) and auto-fitted column widths (!cols).
 */
export function buildExamResultsWorkbook(
  rows: ExamResultRow[],
  metadata: ExamReportMetadata
): XLSX.WorkBook {
  const kkmStr = formatKkmDisplay(metadata.kkm);
  const completedCount = rows.filter(r => r.statusCode === 'completed').length;
  const passedCount = rows.filter(r => r.isPassed).length;
  const failedCount = rows.length - passedCount;
  const avgScore =
    rows.length > 0
      ? Math.round((rows.reduce((acc, r) => acc + r.finalScore, 0) / rows.length) * 100) / 100
      : 0;

  const sheetData: (string | number)[][] = [
    // Row 1: Instansi
    [metadata.schoolName.toUpperCase()],
    // Row 2: Judul Laporan
    ['DAFTAR REKAPITULASI HASIL ASESMEN / UJIAN AKHIR SEMESTER (CBT)'],
    // Row 3: Mata Pelajaran, Kelas, KKM
    [
      'Mata Pelajaran',
      `: ${metadata.subjectName}`,
      '',
      'Kelas / Rombel',
      `: ${metadata.classLabel}`,
      '',
      'KKM',
      `: ${kkmStr}`
    ],
    // Row 4: Guru Pengampu, NIP, Tahun Ajaran / Semester
    [
      'Guru Pengampu',
      `: ${metadata.teacherName}`,
      '',
      'NIP',
      `: ${metadata.teacherNip}`,
      '',
      'Tahun Ajaran',
      `: ${metadata.academicYear} (${metadata.semester})`
    ],
    // Row 5: Blank separator
    [],
    // Row 6: Header Tabel
    [
      'No',
      'NIS',
      'Nama Siswa',
      'L/P',
      'Kelas',
      'PG/Obj',
      'Uraian',
      'Nilai Akhir',
      'Ketuntasan',
      'Status Pengerjaan'
    ],
    // Row 7+: Data Siswa
    ...rows.map(r => [
      r.no,
      String(r.nis),
      r.studentName,
      r.gender,
      r.className,
      r.scorePg,
      r.scoreEssay,
      r.finalScore,
      r.isPassed ? 'TUNTAS' : 'BELUM TUNTAS',
      r.statusLabel
    ]),
    // Blank separator + compact summary row
    [],
    [
      '',
      'RINGKASAN',
      `Total: ${rows.length} Siswa | Selesai: ${completedCount} | Tuntas: ${passedCount} | Belum Tuntas: ${failedCount}`,
      '',
      '',
      '',
      'Rata-rata',
      avgScore,
      '',
      `Dicetak: ${metadata.printedAt || new Date().toLocaleString('id-ID')}`
    ]
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Merge institutional & report title across all 10 table columns (A1:J1, A2:J2)
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } }
  ];

  // Force NIS column (B7..B{6+rows.length}) and NIP cell (E4) to explicit text so Excel never converts to E+09
  for (let i = 0; i < rows.length; i++) {
    const cellRef = XLSX.utils.encode_cell({ r: 6 + i, c: 1 });
    const cell = ws[cellRef];
    if (cell) {
      cell.t = 's';
      cell.v = String(rows[i].nis);
      cell.z = '@';
    }
  }
  const nipCell = ws[XLSX.utils.encode_cell({ r: 3, c: 4 })];
  if (nipCell) {
    nipCell.t = 's';
    nipCell.z = '@';
  }

  // Compute automatic column widths (!cols) from table header & data rows
  const minWidths = [6, 16, 30, 6, 11, 10, 10, 12, 16, 22];
  const colWidths = [...minWidths];

  // Inspect header row (index 5) and all student data rows (index 6 .. 6 + rows.length - 1)
  for (let rIdx = 5; rIdx < 6 + rows.length; rIdx++) {
    const rowArr = sheetData[rIdx] || [];
    for (let cIdx = 0; cIdx < 10; cIdx++) {
      const val = rowArr[cIdx];
      if (val !== undefined && val !== null) {
        const len = String(val).length + 3;
        if (len > colWidths[cIdx]) {
          colWidths[cIdx] = Math.min(len, 48);
        }
      }
    }
  }
  // Ensure metadata labels in columns A/B/D/E/H also fit comfortably
  const metaB = Math.max(String(sheetData[2][1] || '').length, String(sheetData[3][1] || '').length) + 2;
  if (metaB > colWidths[1]) {
    // Spread across B & C naturally while keeping B wide enough for NIS
    colWidths[1] = Math.max(colWidths[1], 18);
  }

  ws['!cols'] = colWidths.map(wch => ({ wch }));

  // Row heights for cleaner readability
  ws['!rows'] = [
    { hpt: 22 },
    { hpt: 20 },
    { hpt: 18 },
    { hpt: 18 },
    { hpt: 10 },
    { hpt: 22 }
  ];

  const wb = XLSX.utils.book_new();
  // Worksheet tab name max 31 chars, stripped of Excel-forbidden characters []:*?/\
  const rawSheetName = `Rekap ${metadata.subjectName}`.replace(/[:\\/?*[\]]/g, '').trim();
  const safeSheetName = (rawSheetName || 'Rekap Nilai').slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  return wb;
}

/**
 * Generates and downloads a real Microsoft Excel (.xlsx) workbook via SheetJS
 */
export function exportExamResultsToXLSX(
  rows: ExamResultRow[],
  metadata: ExamReportMetadata,
  filename: string
): void {
  const wb = buildExamResultsWorkbook(rows, metadata);
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

/**
 * Legacy CSV helper kept for backward compatibility (delegates to RFC-4180 UTF-8 BOM CSV)
 */
export function exportExamResultsToCSV(
  rows: ExamResultRow[],
  filenamePrefix: string = 'Rekap_Nilai_CBT'
): void {
  const headers = [
    'No',
    'NIS',
    'Nama Siswa',
    'L/P',
    'Kelas',
    'Mata Pelajaran',
    'PG/Obj',
    'Uraian',
    'Nilai Akhir',
    'KKM',
    'Ketuntasan',
    'Status Pengerjaan'
  ];

  const escapeCSV = (val: string | number | boolean | undefined): string => {
    if (val === undefined || val === null) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const csvContentRows = rows.map(r =>
    [
      escapeCSV(r.no),
      escapeCSV(r.nis),
      escapeCSV(r.studentName),
      escapeCSV(r.gender),
      escapeCSV(r.className),
      escapeCSV(r.subjectName),
      escapeCSV(r.scorePg),
      escapeCSV(r.scoreEssay),
      escapeCSV(r.finalScore),
      escapeCSV(formatKkmDisplay(r.kkm)),
      escapeCSV(r.isPassed ? 'TUNTAS' : 'BELUM TUNTAS'),
      escapeCSV(r.statusLabel)
    ].join(',')
  );

  const fullCSV = '\uFEFF' + [headers.map(h => escapeCSV(h)).join(','), ...csvContentRows].join('\r\n');
  const blob = new Blob([fullCSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const timestamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${timestamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
