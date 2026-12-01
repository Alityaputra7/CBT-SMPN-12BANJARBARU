import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  Printer,
  FileSpreadsheet
} from 'lucide-react';
import {
  StudentExamSession,
  ExamSchedule,
  Student,
  Subject,
  ClassRoom,
  SchoolSetting,
  UserAccount
} from '../../types/cbt';
import {
  getFilteredResultRows,
  exportExamResultsToXLSX,
  resolveSubjectTeacher,
  buildExportFilename,
  getClassFilterLabel,
  formatKkmDisplay,
  ExamReportMetadata
} from '../../utils/exportExamResults';

interface ExportExamResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: StudentExamSession[];
  exams: ExamSchedule[];
  students: Student[];
  subjects: Subject[];
  classes: ClassRoom[];
  teachers?: UserAccount[];
  schoolSetting?: SchoolSetting;
  currentTeacher?: UserAccount;
  isOperator?: boolean;
  initialSubjectId?: string;
  initialClassId?: string;
  initialKkm?: number;
  initialTeacherName?: string;
  initialTeacherNip?: string;
}

export const ExportExamResultsModal: React.FC<ExportExamResultsModalProps> = ({
  isOpen,
  onClose,
  sessions,
  exams,
  students,
  subjects,
  classes,
  teachers = [],
  schoolSetting,
  currentTeacher,
  isOperator = false,
  initialSubjectId,
  initialClassId,
  initialKkm,
  initialTeacherName,
  initialTeacherNip
}) => {
  // Filter available subjects (strictly specific subjects, never mixed 'all')
  const availableSubjects = useMemo(() => {
    if (isOperator) return subjects;
    if (currentTeacher?.assignedSubjectIds?.length) {
      const assigned = subjects.filter(s => currentTeacher.assignedSubjectIds?.includes(s.id));
      if (assigned.length > 0) return assigned;
    }
    const matched = subjects.filter(s => s.assignedTeacherIds?.includes(currentTeacher?.id || ''));
    return matched.length > 0 ? matched : subjects.slice(0, 1);
  }, [isOperator, currentTeacher, subjects]);

  const resolvedInitialSubjectId = useMemo(() => {
    if (initialSubjectId && initialSubjectId !== 'all' && availableSubjects.some(s => s.id === initialSubjectId)) {
      return initialSubjectId;
    }
    return availableSubjects[0]?.id || subjects[0]?.id || 'sbj-mat';
  }, [initialSubjectId, availableSubjects, subjects]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(resolvedInitialSubjectId);
  const [selectedClassId, setSelectedClassId] = useState<string>(initialClassId || 'all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'not_started'>('all');

  const getDefaultKkmForSubject = (subjId: string) => {
    const matchedExam = exams.find(e => e.subjectId === subjId);
    return matchedExam?.kkm ?? 75;
  };

  const [kkmValue, setKkmValue] = useState<number>(() =>
    typeof initialKkm === 'number' && Number.isFinite(initialKkm)
      ? initialKkm
      : getDefaultKkmForSubject(resolvedInitialSubjectId)
  );

  const initialTeacherResolved = resolveSubjectTeacher(
    resolvedInitialSubjectId,
    subjects,
    teachers,
    schoolSetting,
    currentTeacher
  );

  const [teacherNameInput, setTeacherNameInput] = useState<string>(
    initialTeacherName?.trim() || initialTeacherResolved.name
  );
  const [teacherNipInput, setTeacherNipInput] = useState<string>(
    initialTeacherNip?.trim() || initialTeacherResolved.nip
  );
  const [printedAtLabel, setPrintedAtLabel] = useState<string>(() =>
    new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  );

  // Sync print body class while modal is open so @media print renders ONLY the clean official document
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('cbt-report-print-active');
    return () => {
      document.body.classList.remove('cbt-report-print-active');
    };
  }, [isOpen]);

  const handleSubjectChange = (newSubjectId: string) => {
    setSelectedSubjectId(newSubjectId);
    setKkmValue(getDefaultKkmForSubject(newSubjectId));
    const resolved = resolveSubjectTeacher(
      newSubjectId,
      subjects,
      teachers,
      schoolSetting,
      currentTeacher
    );
    setTeacherNameInput(resolved.name);
    setTeacherNipInput(resolved.nip);
  };

  const resultRows = useMemo(() => {
    return getFilteredResultRows(
      sessions,
      exams,
      students,
      subjects,
      classes,
      {
        subjectId: selectedSubjectId,
        classId: selectedClassId,
        statusFilter: selectedStatusFilter,
        kkmOverride: kkmValue,
        includeUnstartedEnrolledStudents: true
      }
    );
  }, [sessions, exams, students, subjects, classes, selectedSubjectId, selectedClassId, selectedStatusFilter, kkmValue]);

  const stats = useMemo(() => {
    const total = resultRows.length;
    if (total === 0) {
      return { total: 0, completed: 0, passed: 0, failed: 0, average: 0, highest: 0, lowest: 0, passRate: 0 };
    }
    const completedRows = resultRows.filter(r => r.statusCode === 'completed');
    const passedRows = resultRows.filter(r => r.isPassed);
    const scores = resultRows.map(r => r.finalScore);
    const sum = scores.reduce((acc, curr) => acc + curr, 0);
    const average = Math.round((sum / total) * 10) / 10;
    const highest = Math.max(...scores);
    const lowest = Math.min(...scores);
    const passRate = Math.round((passedRows.length / total) * 100);

    return {
      total,
      completed: completedRows.length,
      passed: passedRows.length,
      failed: total - passedRows.length,
      average,
      highest,
      lowest,
      passRate
    };
  }, [resultRows]);

  if (!isOpen) return null;

  const currentSubjectObj = subjects.find(s => s.id === selectedSubjectId);
  const currentSubjectName = currentSubjectObj?.name || 'Mata Pelajaran';
  const currentClassLabel = getClassFilterLabel(selectedClassId, classes);

  const defaultSchoolName = schoolSetting?.name || 'SMP NEGERI 12 BANJARBARU';
  const defaultNpsn = schoolSetting?.npsn || '30304612';
  const defaultAddress =
    schoolSetting?.address ||
    'Jl. Panglima Batur Barat No. 12, Kel. Loktabat Utara, Kota Banjarbaru, Kalimantan Selatan';
  const defaultAcademicYear = schoolSetting?.academicYear || '2026/2027';
  const defaultSemester = schoolSetting?.semester || 'Ganjil';
  const defaultLogo = schoolSetting?.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg';
  const principalTitle = schoolSetting?.principalTitle || 'Kepala SMPN 12 Banjarbaru';
  const principalName = schoolSetting?.principalName || 'Legiyo, S.Pd';
  const principalNip = schoolSetting?.principalNip || '196907022000031010';
  const formattedKkm = formatKkmDisplay(kkmValue);
  const printDateLong = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const handleDownloadXLSX = () => {
    const nowStr = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    setPrintedAtLabel(nowStr);

    const metadata: ExamReportMetadata = {
      schoolName: defaultSchoolName,
      npsn: defaultNpsn,
      schoolAddress: defaultAddress,
      academicYear: defaultAcademicYear,
      semester: defaultSemester,
      subjectName: currentSubjectName,
      subjectCode: currentSubjectObj?.code,
      classLabel: currentClassLabel,
      kkm: kkmValue,
      teacherName: teacherNameInput.trim() || initialTeacherResolved.name,
      teacherNip: teacherNipInput.trim() || initialTeacherResolved.nip,
      printedAt: nowStr
    };

    const filename = buildExportFilename(currentSubjectObj, selectedClassId, classes, 'xlsx');
    exportExamResultsToXLSX(resultRows, metadata, filename);
  };

  const handlePrint = () => {
    setPrintedAtLabel(
      new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    );
    // Small tick ensures updated timestamp is painted before print dialog opens
    setTimeout(() => {
      window.print();
    }, 60);
  };

  // Shared official printable report document (rendered in preview AND in dedicated clean print portal)
  const reportDocument = (
    <div className="bg-white p-6 sm:p-8 rounded-xl shadow-xs border border-slate-200 print:border-none print:shadow-none print:rounded-none print:p-0 max-w-4xl print:max-w-none mx-auto space-y-5 text-slate-900">
      {/* Official School Letterhead (KOP SURAT) */}
      <div className="flex items-center gap-4 pb-3.5 border-b-[3px] border-double border-slate-900">
        <img
          src={defaultLogo}
          alt="Logo SMPN 12 Banjarbaru"
          className="w-20 h-20 object-contain shrink-0"
        />
        <div className="flex-1 text-center">
          <h4 className="text-xs sm:text-sm font-bold tracking-wider text-slate-800 uppercase">
            PEMERINTAH KOTA BANJARBARU &bull; DINAS PENDIDIKAN
          </h4>
          <h2 className="text-lg sm:text-2xl font-extrabold text-slate-950 uppercase tracking-tight leading-tight">
            {defaultSchoolName}
          </h2>
          <p className="text-[11px] text-slate-700 leading-snug mt-0.5">
            NPSN: {defaultNpsn} &bull; {defaultAddress}
          </p>
        </div>
        <div className="w-20 hidden sm:block print:block shrink-0" aria-hidden="true" />
      </div>

      {/* Document Title */}
      <div className="text-center space-y-1">
        <h3 className="text-sm sm:text-base font-extrabold text-slate-950 uppercase tracking-wide">
          DAFTAR REKAPITULASI HASIL ASESMEN / UJIAN AKHIR SEMESTER (CBT)
        </h3>
        <p className="text-xs text-slate-600">
          Tahun Ajaran: <strong className="text-slate-900">{defaultAcademicYear}</strong> &bull; Semester:{' '}
          <strong className="text-slate-900">{defaultSemester}</strong>
        </p>
      </div>

      {/* Metadata Info Card (2 Rows x 3 Columns) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-x-4 gap-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 text-xs">
        <div>
          <span className="text-[11px] text-slate-500 block">Mata Pelajaran:</span>
          <span className="font-bold text-slate-900">{currentSubjectName}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Kelas / Rombel:</span>
          <span className="font-bold text-slate-900">{currentClassLabel}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Kriteria Ketuntasan (KKM):</span>
          <span className="font-bold font-mono text-blue-700">{formattedKkm}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Guru Pengampu / Koordinator CBT:</span>
          <span className="font-bold text-slate-900">{teacherNameInput.trim() || '-'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">NIP:</span>
          <span className="font-mono font-medium text-slate-900">{teacherNipInput.trim() || '-'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Waktu Cetak Dokumen:</span>
          <span className="font-medium text-slate-700">{printedAtLabel}</span>
        </div>
      </div>

      {/* Results Table */}
      {resultRows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
          Tidak ada data hasil ujian yang sesuai dengan mata pelajaran dan filter yang dipilih.
        </div>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <table className="cbt-report-table w-full text-left text-xs border border-slate-300 border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                <th className="py-2 px-2 border-r border-slate-300 text-center w-9 font-bold">No</th>
                <th className="py-2 px-2 border-r border-slate-300 font-bold w-24">NIS</th>
                <th className="py-2 px-2.5 border-r border-slate-300 font-bold">Nama Siswa</th>
                <th className="py-2 px-1.5 border-r border-slate-300 text-center w-10 font-bold">L/P</th>
                <th className="py-2 px-2 border-r border-slate-300 text-center w-16 font-bold">Kelas</th>
                <th className="py-2 px-2 border-r border-slate-300 text-center w-14 font-bold">PG/Obj</th>
                <th className="py-2 px-2 border-r border-slate-300 text-center w-14 font-bold">Uraian</th>
                <th className="py-2 px-2 border-r border-slate-300 text-center w-16 font-bold bg-blue-50 text-blue-900">
                  Nilai
                </th>
                <th className="py-2 px-2 border-r border-slate-300 text-center w-28 font-bold">Ketuntasan</th>
                <th className="py-2 px-2 text-center w-32 font-bold">Status Pengerjaan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {resultRows.map(r => (
                <tr key={`${r.nis}-${r.no}`} className="hover:bg-slate-50/70 print:hover:bg-transparent">
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center text-slate-600 font-mono">
                    {r.no}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 font-mono text-slate-800">
                    {r.nis}
                  </td>
                  <td className="py-1.5 px-2.5 border-r border-slate-200 font-medium text-slate-900">
                    {r.studentName}
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200 text-center text-slate-700">
                    {r.gender}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center text-slate-700 font-medium">
                    {r.className}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono text-slate-700">
                    {r.scorePg}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono text-slate-700">
                    {r.scoreEssay}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono font-bold text-blue-700 bg-blue-50/40">
                    {r.finalScore}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                    {r.isPassed ? (
                      <span className="inline-block text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                        TUNTAS
                      </span>
                    ) : (
                      <span className="inline-block text-[10px] font-bold text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-300">
                        BELUM TUNTAS
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-center text-[11px] font-medium text-slate-700">
                    {r.statusLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Compact Recap Footer Line */}
      {resultRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
          <span>
            Total Peserta: <strong className="text-slate-900 font-mono">{stats.total}</strong> &bull; Selesai:{' '}
            <strong className="text-slate-900 font-mono">{stats.completed}</strong>
          </span>
          <span>
            Rata-rata: <strong className="text-blue-700 font-mono">{stats.average}</strong> &bull; Tuntas (&ge;{formattedKkm}):{' '}
            <strong className="text-emerald-700 font-mono">{stats.passed}</strong> ({stats.passRate}%) &bull; Belum Tuntas:{' '}
            <strong className="text-rose-700 font-mono">{stats.failed}</strong>
          </span>
        </div>
      )}

      {/* Official Signature Block (Print & Preview) */}
      <div className="cbt-report-signature pt-6 grid grid-cols-2 gap-8 text-xs text-center">
        <div className="space-y-16">
          <p className="text-slate-700 leading-relaxed">
            Mengetahui,
            <br />
            <strong className="text-slate-900">
              {principalTitle.toLowerCase().includes('smp') ? principalTitle : `${principalTitle} SMPN 12 Banjarbaru`}
            </strong>
          </p>
          <div>
            <p className="font-bold underline text-slate-950">{principalName}</p>
            <p className="font-mono text-slate-700 mt-0.5">NIP. {principalNip}</p>
          </div>
        </div>

        <div className="space-y-16">
          <p className="text-slate-700 leading-relaxed">
            Banjarbaru, {printDateLong}
            <br />
            <strong className="text-slate-900">Guru Mata Pelajaran</strong>
          </p>
          <div>
            <p className="font-bold underline text-slate-950">
              {teacherNameInput.trim() || initialTeacherResolved.name}
            </p>
            <p className="font-mono text-slate-700 mt-0.5">
              NIP. {teacherNipInput.trim() || initialTeacherResolved.nip}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:hidden">
        <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
          {/* Modal Top Bar */}
          <div className="p-4 sm:px-6 sm:py-4 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">
                  Pratinjau Laporan Resmi &amp; Ekspor Rekap Nilai CBT
                </h3>
                <p className="text-xs text-slate-300">
                  {currentSubjectName} &bull; {currentClassLabel} &bull; KKM {formattedKkm}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Tutup modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Filter & Metadata Controls */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Mata Pelajaran (Wajib 1 Mapel) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Mata Pelajaran (Wajib)
                </label>
                <select
                  value={selectedSubjectId}
                  onChange={e => handleSubjectChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                >
                  {availableSubjects.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Kelas / Rombel */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Kelas / Rombel
                </label>
                <select
                  value={selectedClassId}
                  onChange={e => setSelectedClassId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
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

              {/* KKM Input */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  KKM
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={kkmValue}
                  onChange={e => {
                    const parsed = parseFloat(e.target.value);
                    setKkmValue(Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 75);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-blue-700 border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              {/* Guru Pengampu */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Guru Pengampu
                </label>
                <input
                  type="text"
                  value={teacherNameInput}
                  onChange={e => setTeacherNameInput(e.target.value)}
                  placeholder="Nama Guru Pengampu"
                  className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              {/* NIP Guru */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  NIP Guru
                </label>
                <input
                  type="text"
                  value={teacherNipInput}
                  onChange={e => setTeacherNipInput(e.target.value)}
                  placeholder="NIP"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Status Pengerjaan:</span>
                <select
                  value={selectedStatusFilter}
                  onChange={e => setSelectedStatusFilter(e.target.value as typeof selectedStatusFilter)}
                  className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg bg-white outline-none"
                >
                  <option value="all">Semua Status ({resultRows.length})</option>
                  <option value="completed">Selesai</option>
                  <option value="in_progress">Sedang Mengerjakan</option>
                  <option value="not_started">Belum Mengerjakan</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleDownloadXLSX}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                  title="Unduh file Microsoft Excel asli (.xlsx) rapi dengan lebar kolom otomatis"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Excel (.xlsx)</span>
                </button>

                <button
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                  title="Cetak laporan resmi berkop sekolah atau simpan sebagai PDF A4"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak / Simpan PDF</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Peserta</div>
                <div className="text-base font-bold text-slate-800 font-mono">{stats.total}</div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Selesai</div>
                <div className="text-base font-bold text-blue-700 font-mono">{stats.completed}</div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Rata-rata</div>
                <div className="text-base font-bold text-indigo-700 font-mono">{stats.average}</div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Tertinggi</div>
                <div className="text-base font-bold text-emerald-700 font-mono">{stats.highest}</div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">
                  Tuntas (&ge;{formattedKkm})
                </div>
                <div className="text-base font-bold text-emerald-600 font-mono">
                  {stats.passed}{' '}
                  <span className="text-[11px] font-normal text-slate-500">({stats.passRate}%)</span>
                </div>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Belum Tuntas</div>
                <div className="text-base font-bold text-rose-600 font-mono">{stats.failed}</div>
              </div>
            </div>
          </div>

          {/* Scrollable Official Report Preview */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70">
            {reportDocument}
          </div>

          {/* Modal Footer Controls */}
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500">
              Nama file Excel:{' '}
              <span className="font-mono font-semibold text-slate-700">
                {buildExportFilename(currentSubjectObj, selectedClassId, classes, 'xlsx')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                Tutup
              </button>
              <button
                onClick={handleDownloadXLSX}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Excel (.xlsx)</span>
              </button>
              <button
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / Simpan PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Portal mounted directly under document.body for spotless multi-page PDF output */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="cbt-print-report-portal">{reportDocument}</div>,
          document.body
        )}
    </>
  );
};
