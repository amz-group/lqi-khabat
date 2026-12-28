import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, X } from 'lucide-react';

const DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const KURDISH_MONTHS: Array<{ value: string; label: string }> = [
  { value: '01', label: '01 - کانوونی دووەم' },
  { value: '02', label: '02 - شوبات' },
  { value: '03', label: '03 - ئازار' },
  { value: '04', label: '04 - نیسان' },
  { value: '05', label: '05 - ئایار' },
  { value: '06', label: '06 - حوزەیران' },
  { value: '07', label: '07 - تەممووز' },
  { value: '08', label: '08 - ئاب' },
  { value: '09', label: '09 - ئەیلوول' },
  { value: '10', label: '10 - تشرینی یەکەم' },
  { value: '11', label: '11 - تشرینی دووەم' },
  { value: '12', label: '12 - کانوونی یەکەم' },
];

function toLatinDigits(raw: string): string {
  return (raw || '')
    .split('')
    .map((ch) => DIGIT_MAP[ch] ?? ch)
    .join('');
}

function getDaysInMonth(yearStr: string, monthStr: string): number {
  const month = Number(monthStr);
  if (!month || month < 1 || month > 12) return 31;
  const year = Number(yearStr) || 2000;
  return new Date(year, month, 0).getDate();
}

export function formatBirthDateInput(raw: string): string {
  const latin = toLatinDigits(raw).trim();
  if (!latin) return '';

  // Support pasting YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = latin.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthNum = Math.min(12, Math.max(1, Number(isoMatch[2])));
    const maxDay = getDaysInMonth(year, String(monthNum));
    const dayNum = Math.min(maxDay, Math.max(1, Number(isoMatch[3])));
    return `${String(dayNum).padStart(2, '0')}/${String(monthNum).padStart(2, '0')}/${year}`;
  }

  const digits = latin.replace(/\D+/g, '').slice(0, 8);
  if (!digits) return '';

  let day = digits.slice(0, 2);
  if (day.length === 2) {
    const d = Number(day);
    if (d === 0) day = '01';
    else if (d > 31) day = '31';
  }

  if (digits.length <= 2) {
    return day;
  }

  let month = digits.slice(2, 4);
  if (month.length === 2) {
    const m = Number(month);
    if (m === 0) month = '01';
    else if (m > 12) month = '12';
  }

  if (digits.length <= 4) {
    return `${day}/${month}`;
  }

  const year = digits.slice(4, 8);
  if (year.length === 4 && month.length === 2) {
    const maxDay = getDaysInMonth(year, month);
    if (Number(day) > maxDay) {
      day = String(maxDay).padStart(2, '0');
    }
  }

  return `${day}/${month}/${year}`;
}

function parseBirthDateParts(value: string): { day: string; month: string; year: string } {
  const latin = toLatinDigits(value).trim();
  const dmy = latin.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return {
      day: dmy[1].padStart(2, '0'),
      month: dmy[2].padStart(2, '0'),
      year: dmy[3],
    };
  }
  const ymd = latin.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return {
      day: ymd[3].padStart(2, '0'),
      month: ymd[2].padStart(2, '0'),
      year: ymd[1],
    };
  }
  return { day: '', month: '', year: '' };
}

interface BirthDateInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  inputClassName: string;
}

export const BirthDateInput: React.FC<BirthDateInputProps> = ({
  id = 'membership-birthdate-input',
  value,
  onChange,
  inputClassName,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const parsed = useMemo(() => parseBirthDateParts(value), [value]);
  const [draftDay, setDraftDay] = useState(parsed.day);
  const [draftMonth, setDraftMonth] = useState(parsed.month);
  const [draftYear, setDraftYear] = useState(parsed.year);

  const currentYear = new Date().getFullYear();
  const years = useMemo(() => {
    const list: string[] = [];
    for (let y = currentYear - 5; y >= 1940; y -= 1) {
      list.push(String(y));
    }
    return list;
  }, [currentYear]);

  const maxDays = useMemo(() => getDaysInMonth(draftYear, draftMonth), [draftYear, draftMonth]);
  const days = useMemo(
    () => Array.from({ length: maxDays }, (_, idx) => String(idx + 1).padStart(2, '0')),
    [maxDays]
  );

  // Close quick picker on outside click or Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  const openPicker = () => {
    const current = parseBirthDateParts(value);
    setDraftDay(current.day);
    setDraftMonth(current.month);
    setDraftYear(current.year);
    setPickerOpen((prev) => !prev);
  };

  const syncIfComplete = (nextDay: string, nextMonth: string, nextYear: string) => {
    if (!nextDay || !nextMonth || !nextYear) return;
    const clampedDay = String(
      Math.min(getDaysInMonth(nextYear, nextMonth), Math.max(1, Number(nextDay)))
    ).padStart(2, '0');
    if (clampedDay !== nextDay) {
      setDraftDay(clampedDay);
    }
    onChange(`${clampedDay}/${nextMonth}/${nextYear}`);
  };

  const handleSelectDay = (nextDay: string) => {
    setDraftDay(nextDay);
    syncIfComplete(nextDay, draftMonth, draftYear);
  };

  const handleSelectMonth = (nextMonth: string) => {
    setDraftMonth(nextMonth);
    const limit = getDaysInMonth(draftYear, nextMonth);
    const adjustedDay =
      draftDay && Number(draftDay) > limit ? String(limit).padStart(2, '0') : draftDay;
    if (adjustedDay !== draftDay) setDraftDay(adjustedDay);
    syncIfComplete(adjustedDay, nextMonth, draftYear);
  };

  const handleSelectYear = (nextYear: string) => {
    setDraftYear(nextYear);
    const limit = getDaysInMonth(nextYear, draftMonth);
    const adjustedDay =
      draftDay && Number(draftDay) > limit ? String(limit).padStart(2, '0') : draftDay;
    if (adjustedDay !== draftDay) setDraftDay(adjustedDay);
    syncIfComplete(adjustedDay, draftMonth, nextYear);
  };

  const isDraftComplete = Boolean(draftDay && draftMonth && draftYear);

  return (
    <div ref={containerRef} className="relative flex items-center w-full">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="bday"
        dir="ltr"
        value={value}
        maxLength={10}
        onChange={(e) => onChange(formatBirthDateInput(e.target.value))}
        onPaste={(e) => {
          const pasted = e.clipboardData?.getData('text') ?? '';
          if (pasted) {
            e.preventDefault();
            onChange(formatBirthDateInput(pasted));
          }
        }}
        placeholder="ڕۆژ/مانگ/ساڵ"
        className={`${inputClassName} text-center tabular-nums tracking-wide pr-2 pl-9 sm:pl-8 placeholder:text-[12px] md:placeholder:text-[11px]`}
      />

      <button
        type="button"
        onClick={openPicker}
        aria-label="هەڵبژاردنی خێرای بەرواری لەدایکبوون"
        aria-expanded={pickerOpen}
        title="هەڵبژاردنی خێرای بەروار"
        className={`no-print absolute left-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 sm:w-7 sm:h-7 rounded-md transition-colors ${
          pickerOpen
            ? 'bg-[#A97250] text-white shadow-sm'
            : 'text-[#6e4830] hover:bg-[#A97250]/15 active:bg-[#A97250]/25'
        }`}
      >
        <Calendar className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
      </button>

      {pickerOpen && (
        <div
          dir="rtl"
          className="no-print absolute z-50 top-full mt-1.5 left-0 right-0 sm:right-auto sm:w-[310px] rounded-xl border border-[#A97250]/35 bg-white shadow-[0_14px_34px_-8px_rgba(15,23,42,0.28)] p-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-neutral-100">
            <span className="text-[12.5px] font-bold text-[#1A1D21]">
              هەڵبژاردنی خێرای بەروار
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="داخستن"
              className="p-1 rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {/* Day */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-neutral-600">ڕۆژ</label>
              <select
                value={draftDay}
                onChange={(e) => handleSelectDay(e.target.value)}
                className="w-full h-10 sm:h-9 px-2 rounded-lg border border-neutral-300 bg-neutral-50 text-[15px] sm:text-[13px] font-semibold text-neutral-900 tabular-nums focus:outline-none focus:border-[#A97250] focus:bg-white"
              >
                <option value="">ڕۆژ</option>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            {/* Month */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-neutral-600">مانگ</label>
              <select
                value={draftMonth}
                onChange={(e) => handleSelectMonth(e.target.value)}
                className="w-full h-10 sm:h-9 px-1.5 rounded-lg border border-neutral-300 bg-neutral-50 text-[14px] sm:text-[12px] font-semibold text-neutral-900 focus:outline-none focus:border-[#A97250] focus:bg-white"
              >
                <option value="">مانگ</option>
                {KURDISH_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Year */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-neutral-600">ساڵ</label>
              <select
                value={draftYear}
                onChange={(e) => handleSelectYear(e.target.value)}
                className="w-full h-10 sm:h-9 px-2 rounded-lg border border-neutral-300 bg-neutral-50 text-[15px] sm:text-[13px] font-semibold text-neutral-900 tabular-nums focus:outline-none focus:border-[#A97250] focus:bg-white"
              >
                <option value="">ساڵ</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftDay('');
                setDraftMonth('');
                setDraftYear('');
                onChange('');
              }}
              className="text-[12px] font-semibold text-neutral-500 hover:text-red-600 px-2 py-1.5 rounded-md hover:bg-red-50 transition-colors"
            >
              سڕینەوە
            </button>

            <button
              type="button"
              onClick={() => {
                if (isDraftComplete) {
                  syncIfComplete(draftDay, draftMonth, draftYear);
                }
                setPickerOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#A97250] hover:bg-[#936040] text-white text-[12.5px] font-bold shadow-sm transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>تەواو</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
