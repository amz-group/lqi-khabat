export const MIN_ALLOWED_AGE = 13;
export const MAX_ALLOWED_AGE = 35;

function normalizeDigits(raw: string): string {
  return (raw || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export interface ParsedBirthDate {
  year: number;
  month: number;
  day: number;
}

export function parseBirthDateToYMD(birthDate: string): ParsedBirthDate | null {
  if (!birthDate) return null;
  const normalized = normalizeDigits(birthDate.trim());
  if (!normalized) return null;

  let year = 0;
  let month = 0;
  let day = 0;

  const dmy = normalized.match(/^(\d{1,2})[/\-.\s](\d{1,2})[/\-.\s](\d{4})$/);
  if (dmy) {
    day = Number.parseInt(dmy[1], 10);
    month = Number.parseInt(dmy[2], 10);
    year = Number.parseInt(dmy[3], 10);
  } else {
    const ymd = normalized.match(/^(\d{4})[/\-.\s](\d{1,2})[/\-.\s](\d{1,2})$/);
    if (!ymd) return null;
    year = Number.parseInt(ymd[1], 10);
    month = Number.parseInt(ymd[2], 10);
    day = Number.parseInt(ymd[3], 10);
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) {
    return null;
  }

  const maxDayInMonth = new Date(year, month, 0).getDate();
  if (day > maxDayInMonth) {
    return null;
  }

  return { year, month, day };
}

export function calculateExactAge(birthDate: string, now: Date = new Date()): number | null {
  const parsed = parseBirthDateToYMD(birthDate);
  if (!parsed) return null;

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  let age = currentYear - parsed.year;
  if (
    currentMonth < parsed.month ||
    (currentMonth === parsed.month && currentDay < parsed.day)
  ) {
    age -= 1;
  }

  return age;
}

export function getAllowedBirthYearBounds(now: Date = new Date()): {
  minYear: number;
  maxYear: number;
} {
  const currentYear = now.getFullYear();
  const isLastDayOfYear = now.getMonth() === 11 && now.getDate() === 31;
  const maxYear = currentYear - MIN_ALLOWED_AGE;
  const minYear = isLastDayOfYear
    ? currentYear - MAX_ALLOWED_AGE
    : currentYear - (MAX_ALLOWED_AGE + 1);
  return { minYear, maxYear };
}

export interface AgeValidationResult {
  valid: boolean;
  age: number | null;
  error?: string;
}

export function validateAllowedAge(
  birthDate: string,
  now: Date = new Date()
): AgeValidationResult {
  const age = calculateExactAge(birthDate, now);
  if (age === null) {
    return {
      valid: false,
      age: null,
      error: 'تکایە ڕێکەوتی لەدایکبوون بە دروستی هەڵبژێرە.',
    };
  }

  if (age < MIN_ALLOWED_AGE || age > MAX_ALLOWED_AGE) {
    return {
      valid: false,
      age,
      error: `تەمەنی ڕێگەپێدراو بۆ پڕکردنەوەی فۆرم لە ١٣ بۆ ٣٥ ساڵە (تەمەنی هەڵبژێردراو: ${age} ساڵ).`,
    };
  }

  return { valid: true, age };
}
