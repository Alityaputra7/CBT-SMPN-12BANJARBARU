import React from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  XCircle,
  HelpCircle,
  Award,
  FileText
} from 'lucide-react';
import { ExamSchedule, Question, StudentExamSession } from '../../types/cbt';
import { MathTextRenderer } from './MathTextRenderer';
import {
  calculateQuestionScore,
  computeWeightedScore,
  formatPointsDisplay,
  isEssayQuestion
} from '../../utils/questionWeighting';

interface StudentAnswerBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: StudentExamSession;
  questions: Question[];
  exam?: ExamSchedule | null;
  subjectName?: string;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  pg: 'Pilihan Ganda',
  pg_kompleks: 'Pilihan Ganda Kompleks',
  mencocokkan: 'Menjodohkan',
  benar_salah: 'Benar / Salah',
  isian: 'Isian Singkat',
  uraian: 'Uraian / Esai'
};

function parseAnswerObject(raw: unknown): Record<string, string> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, string>;
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export const StudentAnswerBreakdownModal: React.FC<StudentAnswerBreakdownModalProps> = ({
  isOpen,
  onClose,
  session,
  questions,
  exam,
  subjectName
}) => {
  if (!isOpen) return null;

  const answers = session.answers || {};

  // Compute live breakdown using the exact same shared calculateQuestionScore / computeWeightedScore engine
  const items = questions.map((q, idx) => {
    const entry = answers[q.id];
    const breakdown = calculateQuestionScore(q, entry?.answer, entry?.scoreObtained);
    return { index: idx + 1, question: q, entry, breakdown };
  });

  const liveTotals = computeWeightedScore(questions, answers, session.scoreEssay || 0);
  const fullCorrectCount = items.filter(i => i.breakdown.status === 'correct').length;
  const partialCount = items.filter(i => i.breakdown.status === 'partial').length;
  const wrongCount = items.filter(i => i.breakdown.status === 'wrong').length;
  const unansweredCount = items.filter(i => i.breakdown.status === 'unanswered').length;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-breakdown-modal-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-medium text-blue-200">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Rincian Koreksi &amp; Penilaian Parsial</span>
              {(subjectName || exam?.subjectName) && (
                <>
                  <span>·</span>
                  <span>{subjectName || exam?.subjectName}</span>
                </>
              )}
            </div>
            <h3
              id="student-breakdown-modal-title"
              className="text-base sm:text-lg font-bold text-white truncate mt-0.5"
            >
              {session.studentName}{' '}
              <span className="font-mono text-xs font-normal text-slate-300">
                (NIS: {session.nis} · Kelas {session.className})
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup rincian jawaban"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
            <span className="text-[10px] text-slate-500 block">PG / Objektif</span>
            <span className="font-mono font-bold text-slate-900 text-sm">
              {formatPointsDisplay(liveTotals.scorePg)}{' '}
              <span className="text-[11px] font-normal text-slate-400">
                / {formatPointsDisplay(liveTotals.maxScorePg)}
              </span>
            </span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
            <span className="text-[10px] text-slate-500 block">Uraian / Esai</span>
            <span className="font-mono font-bold text-slate-900 text-sm">
              {formatPointsDisplay(liveTotals.scoreEssay)}{' '}
              <span className="text-[11px] font-normal text-slate-400">
                / {formatPointsDisplay(liveTotals.maxScoreEssay)}
              </span>
            </span>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
            <span className="text-[10px] text-blue-700 font-semibold block">Total Nilai Akhir</span>
            <span className="font-mono font-extrabold text-blue-800 text-sm">
              {formatPointsDisplay(liveTotals.finalScore)}{' '}
              <span className="text-[11px] font-normal text-blue-600">
                / {formatPointsDisplay(liveTotals.maxTotalScore)}
              </span>
            </span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 col-span-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
              <CheckCircle2 className="w-3 h-3" /> Benar: {fullCorrectCount}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
              <Award className="w-3 h-3" /> Parsial: {partialCount}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
              <XCircle className="w-3 h-3" /> Salah: {wrongCount}
            </span>
            {unansweredCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-medium">
                <HelpCircle className="w-3 h-3" /> Kosong: {unansweredCount}
              </span>
            )}
          </div>
        </div>

        {/* Question-by-Question Breakdown */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/50">
          {items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
              Paket soal untuk mata pelajaran dan kelas siswa ini tidak ditemukan di Bank Soal.
            </div>
          ) : (
            items.map(({ index, question: q, entry, breakdown }) => {
              const badgeStyle =
                breakdown.status === 'correct'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : breakdown.status === 'partial'
                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                    : breakdown.status === 'wrong'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : breakdown.status === 'manual'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200';

              const rawAnswer = entry?.answer;
              const selectedArray = Array.isArray(rawAnswer) ? rawAnswer : [];
              const pairMap = parseAnswerObject(rawAnswer);

              return (
                <div
                  key={q.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs"
                >
                  {/* Top row: Number + Type + Partial Credit Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono font-bold text-xs">
                        #{index}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        {QUESTION_TYPE_LABELS[q.type] || q.type}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border font-mono ${badgeStyle}`}
                    >
                      {breakdown.status === 'correct' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : breakdown.status === 'partial' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : breakdown.status === 'wrong' ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      ) : (
                        <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span>{breakdown.detailLabel}</span>
                    </span>
                  </div>

                  {/* Question Text */}
                  <div className="text-xs text-slate-800 leading-relaxed">
                    <MathTextRenderer content={q.prompt} />
                  </div>

                  {/* Detailed Answer Comparison by Type */}
                  {q.type === 'pg_kompleks' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200/80">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Pilihan Siswa
                        </span>
                        {selectedArray.length === 0 ? (
                          <span className="text-slate-400 italic">Tidak memilih opsi</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {selectedArray.map(optId => {
                              const isKey = (q.correctAnswers || []).includes(optId);
                              return (
                                <span
                                  key={optId}
                                  className={`px-2 py-0.5 rounded font-mono font-bold border ${
                                    isKey
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : 'bg-rose-100 text-rose-800 border-rose-300'
                                  }`}
                                >
                                  {optId} {isKey ? '✓' : '✗'}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Kunci Jawaban ({(q.correctAnswers || []).length} Opsi Benar)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(q.correctAnswers || []).map(k => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded font-mono font-bold bg-blue-100 text-blue-800 border border-blue-200"
                            >
                              {k}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {q.type === 'mencocokkan' && q.matchingPairs && q.matchingPairs.length > 0 && (
                    <div className="space-y-1.5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200/80">
                      {q.matchingPairs.map((pair, pIdx) => {
                        const chosen = String(pairMap[pair.id] ?? '').trim();
                        const expected = String(pair.rightText ?? '').trim();
                        const matched = chosen.length > 0 && chosen === expected;
                        return (
                          <div
                            key={pair.id}
                            className={`p-2 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                              matched
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="font-medium text-slate-800 flex items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {pIdx + 1}.
                              </span>
                              <MathTextRenderer content={pair.leftText} inline />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded border font-medium ${
                                  matched
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : chosen
                                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                                      : 'bg-slate-100 text-slate-500 border-slate-200 italic'
                                }`}
                              >
                                Siswa: {chosen || 'Kosong'} {matched ? '✓' : chosen ? '✗' : ''}
                              </span>
                              {!matched && (
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                                  Kunci: {expected}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'benar_salah' && q.statements && q.statements.length > 0 && (
                    <div className="space-y-1.5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200/80">
                      {q.statements.map((st, sIdx) => {
                        const chosen = String(pairMap[st.id] ?? '').trim();
                        const matched = chosen === String(st.correctAnswer ?? '').trim();
                        return (
                          <div
                            key={st.id}
                            className={`p-2 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                              matched
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="text-slate-800 flex items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {sIdx + 1}.
                              </span>
                              <MathTextRenderer content={st.text} inline />
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded border font-semibold ${
                                  matched
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : chosen
                                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                              >
                                Siswa: {chosen || '-'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                                Kunci: {st.correctAnswer}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(q.type === 'pg' ||
                    (q.type === 'benar_salah' && (!q.statements || q.statements.length === 0)) ||
                    q.type === 'isian') && (
                    <div className="flex flex-wrap items-center gap-3 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
                      <span>
                        Jawaban Siswa:{' '}
                        <strong className="font-mono text-slate-900">
                          {typeof rawAnswer === 'string' && rawAnswer.trim() ? rawAnswer : '— (Kosong)'}
                        </strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span>
                        Kunci:{' '}
                        <strong className="font-mono text-blue-700">
                          {q.type === 'isian'
                            ? q.correctAnswerText || '—'
                            : q.correctAnswers?.[0] || '—'}
                        </strong>
                      </span>
                    </div>
                  )}

                  {isEssayQuestion(q) && (
                    <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200/80 space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Jawaban Uraian Siswa
                      </span>
                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {typeof rawAnswer === 'string' && rawAnswer.trim()
                          ? rawAnswer
                          : 'Belum dijawab oleh siswa.'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Menjodohkan: proporsional pasangan benar · PG Kompleks: parsial dengan penalti pengecoh
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
