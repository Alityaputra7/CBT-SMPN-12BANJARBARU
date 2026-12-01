import React from 'react';
import { Calculator, CheckCircle2, AlertTriangle, SlidersHorizontal, Sparkles } from 'lucide-react';
import { PackageScoringMode, Subject } from '../../types/cbt';
import {
  PackageWeightSummary,
  formatPointsDisplay
} from '../../utils/questionWeighting';

interface BankWeightSummaryBarProps {
  summary: PackageWeightSummary;
  scoringMode: PackageScoringMode;
  canTogglePackageMode: boolean;
  onChangeMode: (nextMode: PackageScoringMode) => void;
  onRecalculateAuto: () => void;
  subjects?: Subject[];
  showSubjectPrefixInPills?: boolean;
}

/**
 * Real-time score accumulation & Manual/Automatic scoring mode control bar for Bank Soal
 * (used in both GuruDashboard and OperatorDashboard).
 */
export const BankWeightSummaryBar: React.FC<BankWeightSummaryBarProps> = ({
  summary,
  scoringMode,
  canTogglePackageMode,
  onChangeMode,
  onRecalculateAuto,
  subjects = [],
  showSubjectPrefixInPills = false
}) => {
  if (summary.totalCount === 0) return null;

  const isSinglePkg = summary.packageCount === 1;
  const isGreen = summary.isExact100;
  const diffFrom100 = Math.round((summary.grandTotalPoints - 100) * 100) / 100;

  return (
    <div
      className={`p-3.5 rounded-xl border text-xs space-y-3 transition-colors ${
        isGreen
          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
          : 'bg-amber-50/80 border-amber-300 text-amber-950'
      }`}
    >
      {/* Top Row: Mode Switcher + Status Badge + Optional Auto Recalc Button */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {isGreen ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              {isSinglePkg
                ? 'Total Skor Tepat 100 Poin'
                : `Semua ${summary.packageCount} Paket Tepat 100 Poin`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {isSinglePkg
                ? `Total Skor Kustom: ${formatPointsDisplay(summary.grandTotalPoints)} Poin (${
                    diffFrom100 > 0
                      ? `+${formatPointsDisplay(diffFrom100)} di atas 100`
                      : `${formatPointsDisplay(Math.abs(diffFrom100))} di bawah 100`
                  })`
                : `Ada paket dengan total skor ≠ 100 Poin (Mode Manual tetap dapat disimpan)`}
            </span>
          )}

          {/* Mode Toggle Switch (Manual vs Auto) */}
          <div
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs"
            title={
              canTogglePackageMode
                ? 'Pilih Mode Manual agar skor kustom tidak tertimpa, atau Mode Otomatis (100 / 80+20)'
                : 'Pilih 1 Mata Pelajaran & 1 Kelompok Kelas untuk mengatur sakelar mode paket spesifik'
            }
          >
            <button
              type="button"
              onClick={() => onChangeMode('manual')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                scoringMode === 'manual'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              Mode Manual (Kustom)
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('auto')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                scoringMode === 'auto'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Mode Otomatis
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onRecalculateAuto}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-300 rounded-lg transition-colors shadow-2xs cursor-pointer shrink-0"
          title="Opsional: Hitung ulang bobot seluruh soal pada paket ini secara proporsional (100 PG, atau 80 PG + 20 Esai)"
        >
          <Calculator className="w-3.5 h-3.5 text-indigo-600" />
          Hitung Ulang Bobot Otomatis (100 / 80+20)
        </button>
      </div>

      {/* Middle Row: Live Real-Time Accumulation Breakdown (PG, Esai, Total Keseluruhan) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="px-3 py-2 rounded-lg bg-white/90 border border-slate-200/80 flex items-center justify-between gap-2">
          <div>
            <span className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
              Total Bobot PG / Objektif
            </span>
            <span className="text-[11px] text-slate-500">{summary.objectiveCount} Soal</span>
          </div>
          <span className="text-sm font-mono font-bold text-slate-900">
            {formatPointsDisplay(summary.objectiveTotalPoints)} Poin
          </span>
        </div>

        <div className="px-3 py-2 rounded-lg bg-white/90 border border-slate-200/80 flex items-center justify-between gap-2">
          <div>
            <span className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
              Total Bobot Esai / Uraian
            </span>
            <span className="text-[11px] text-slate-500">{summary.essayCount} Soal</span>
          </div>
          <span className="text-sm font-mono font-bold text-slate-900">
            {formatPointsDisplay(summary.essayTotalPoints)} Poin
          </span>
        </div>

        <div
          className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 ${
            isGreen
              ? 'bg-emerald-100/70 border-emerald-300'
              : 'bg-amber-100/70 border-amber-300'
          }`}
        >
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-80">
              Total Keseluruhan Skor
            </span>
            <span className="text-[11px] opacity-80">
              {isSinglePkg ? `${summary.totalCount} Butir Soal` : `${summary.packageCount} Paket`}
            </span>
          </div>
          <span
            className={`text-sm font-mono font-extrabold ${
              isGreen ? 'text-emerald-800' : 'text-amber-900'
            }`}
          >
            {formatPointsDisplay(summary.grandTotalPoints)} Poin
          </span>
        </div>
      </div>

      {/* Mode Explanation Micro-Copy */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] opacity-85">
        <span>
          {scoringMode === 'manual'
            ? 'Mode Manual aktif: Skor kustom tiap nomor soal (termasuk edit cepat di baris soal) tidak akan ditimpa saat tambah/edit/hapus soal.'
            : 'Mode Otomatis aktif: Bobot akan dihitung ulang otomatis (100 PG / 80 PG + 20 Esai · Mudah 1×, Sedang 1.5×, Sukar 2×) saat tambah/hapus soal.'}
        </span>
      </div>

      {/* Per-Class / Package Breakdown Pills when multiple packages are displayed */}
      {summary.packageCount > 1 && summary.packageCount <= 12 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70">
          {summary.packages.map(pkg => {
            const subCode = subjects.find(s => s.id === pkg.subjectId)?.code || pkg.subjectId;
            return (
              <span
                key={pkg.key}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono ${
                  pkg.isExact100
                    ? 'bg-white/95 border-emerald-300 text-emerald-900'
                    : 'bg-amber-100/80 border-amber-300 text-amber-900'
                }`}
              >
                <strong>
                  {showSubjectPrefixInPills ? `${subCode} · ` : ''}Kelas {pkg.gradeBucket}:
                </strong>
                {pkg.hasEssay
                  ? `${pkg.objectiveCount} PG (${formatPointsDisplay(pkg.objectiveTotalPoints)}) + ${pkg.essayCount} Esai (${formatPointsDisplay(pkg.essayTotalPoints)}) = ${formatPointsDisplay(pkg.grandTotalPoints)}`
                  : `${pkg.objectiveCount} PG (${formatPointsDisplay(pkg.objectiveTotalPoints)} Poin)`}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
