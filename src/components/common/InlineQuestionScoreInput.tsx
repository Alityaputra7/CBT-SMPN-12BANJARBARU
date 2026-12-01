import React, { useState, useEffect } from 'react';
import { formatPointsDisplay, roundScore2 } from '../../utils/questionWeighting';

interface InlineQuestionScoreInputProps {
  value: number;
  onCommit: (nextPoints: number) => void;
  compact?: boolean;
  ariaLabel?: string;
}

/**
 * Compact inline decimal/integer score editor rendered directly on each Bank Soal row.
 * Supports quick editing (e.g., 2, 2.5, 3.33, 5, 10) without opening the modal,
 * committing cleanly on Enter or blur.
 */
export const InlineQuestionScoreInput: React.FC<InlineQuestionScoreInputProps> = ({
  value,
  onCommit,
  compact = false,
  ariaLabel = 'Bobot skor soal'
}) => {
  const [draft, setDraft] = useState<string>(() => formatPointsDisplay(value));

  useEffect(() => {
    setDraft(formatPointsDisplay(value));
  }, [value]);

  const commitDraft = () => {
    const normalized = draft.trim().replace(',', '.');
    if (normalized === '') {
      setDraft(formatPointsDisplay(value));
      return;
    }
    const parsed = parseFloat(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(formatPointsDisplay(value));
      return;
    }
    const cleanVal = roundScore2(Math.min(1000, Math.max(0, parsed)));
    setDraft(formatPointsDisplay(cleanVal));
    if (Math.abs(cleanVal - roundScore2(value)) > 0.001) {
      onCommit(cleanVal);
    }
  };

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 ${
        compact ? 'px-1.5 py-0.5' : 'px-2 py-0.5'
      }`}
      onClick={e => e.stopPropagation()}
      title="Klik untuk ubah bobot skor soal ini secara manual (mendukung desimal, mis. 2.5)"
    >
      <span className="text-[10px] font-semibold text-slate-500 select-none">Skor:</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={1000}
        step="any"
        aria-label={ariaLabel}
        value={draft}
        onClick={e => e.stopPropagation()}
        onChange={e => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            commitDraft();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setDraft(formatPointsDisplay(value));
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className={`${
          compact ? 'w-12 text-[11px]' : 'w-14 text-xs'
        } font-mono font-bold text-blue-700 text-right bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
      />
      <span className="text-[10px] text-slate-400 select-none">p</span>
    </div>
  );
};
