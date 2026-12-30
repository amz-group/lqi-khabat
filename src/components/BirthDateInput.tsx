import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getAllowedBirthYearBounds } from '../lib/ageUtils';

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

const MONTHS = Array.from({ length: 12 }, (_, idx) => String(idx + 1).padStart(2, '0'));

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
}) => {
  const initial = useMemo(() => parseBirthDateParts(value), [value]);
  const [draftDay, setDraftDay] = useState(initial.day);
  const [draftMonth, setDraftMonth] = useState(initial.month);
  const [draftYear, setDraftYear] = useState(initial.year);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const prevValue = prevValueRef.current;
    prevValueRef.current = value;

    // Reset all three dropdowns when parent resets a previously populated value
    if (!value && prevValue) {
      setDraftDay('');
      setDraftMonth('');
      setDraftYear('');
      return;
    }

    if (value) {
      const parsed = parseBirthDateParts(value);
      if (parsed.day && parsed.month && parsed.year) {
        setDraftDay(parsed.day);
        setDraftMonth(parsed.month);
        setDraftYear(parsed.year);
      }
    }
  }, [value]);

  const years = useMemo(() => {
    const { minYear, maxYear } = getAllowedBirthYearBounds();
    const list: string[] = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      list.push(String(y));
    }
    return list;
  }, []);

  const maxDays = useMemo(() => getDaysInMonth(draftYear, draftMonth), [draftYear, draftMonth]);
  const days = useMemo(
    () => Array.from({ length: maxDays }, (_, idx) => String(idx + 1).padStart(2, '0')),
    [maxDays]
  );

  const commitIfComplete = (nextDay: string, nextMonth: string, nextYear: string) => {
    if (!nextDay || !nextMonth || !nextYear) {
      if (value) onChange('');
      return;
    }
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
    commitIfComplete(nextDay, draftMonth, draftYear);
  };

  const handleSelectMonth = (nextMonth: string) => {
    setDraftMonth(nextMonth);
    const limit = getDaysInMonth(draftYear, nextMonth);
    const adjustedDay =
      draftDay && Number(draftDay) > limit ? String(limit).padStart(2, '0') : draftDay;
    if (adjustedDay !== draftDay) setDraftDay(adjustedDay);
    commitIfComplete(adjustedDay, nextMonth, draftYear);
  };

  const handleSelectYear = (nextYear: string) => {
    setDraftYear(nextYear);
    const limit = getDaysInMonth(nextYear, draftMonth);
    const adjustedDay =
      draftDay && Number(draftDay) > limit ? String(limit).padStart(2, '0') : draftDay;
    if (adjustedDay !== draftDay) setDraftDay(adjustedDay);
    commitIfComplete(adjustedDay, draftMonth, nextYear);
  };

  const selectClass =
    'paper-input-text min-w-0 bg-transparent text-[#111827] text-[16px] sm:text-[13px] md:text-[12px] font-semibold text-center tabular-nums px-1 py-2.5 sm:py-1.5 md:py-[4px] min-h-[46px] sm:min-h-[34px] md:min-h-[28px] focus:outline-none cursor-pointer';

  return (
    <div dir="ltr" className="flex items-center justify-center w-full gap-0.5 px-1">
      <select
        id={id}
        aria-label="ڕۆژی لەدایکبوون"
        value={draftDay}
        onChange={(e) => handleSelectDay(e.target.value)}
        className={`${selectClass} flex-1`}
        required
      >
        <option value="">ڕۆژ</option>
        {days.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <span className="text-[#6B7280] font-bold text-[14px] sm:text-[12px] select-none">/</span>

      <select
        aria-label="مانگی لەدایکبوون"
        value={draftMonth}
        onChange={(e) => handleSelectMonth(e.target.value)}
        className={`${selectClass} flex-1`}
        required
      >
        <option value="">مانگ</option>
        {MONTHS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      <span className="text-[#6B7280] font-bold text-[14px] sm:text-[12px] select-none">/</span>

      <select
        aria-label="ساڵی لەدایکبوون"
        value={draftYear}
        onChange={(e) => handleSelectYear(e.target.value)}
        className={`${selectClass} flex-[1.35]`}
        required
      >
        <option value="">ساڵ</option>
        {draftYear && !years.includes(draftYear) && (
          <option value={draftYear}>{draftYear}</option>
        )}
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
};
