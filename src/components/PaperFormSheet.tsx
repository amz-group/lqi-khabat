import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Upload, X } from 'lucide-react';
import {
  ACTIVITY_GROUP_OPTIONS,
  DIPLOMA_DURATION_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  FIELD_MAX_LENGTHS,
  REPRESENTATIVE_SCHOOL_OPTIONS,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type SubmissionAttachment,
} from '../types/form';
import {
  compressImageFile,
  MAX_IMAGE_FILE_SIZE_BYTES,
  MAX_IMAGE_FILE_SIZE_KB,
} from '../lib/imageUtils';
import { sanitizeMobileInput, sanitizeNationalIdInput } from '../lib/phoneUtils';
import { BirthDateInput } from './BirthDateInput';
import { CameraCaptureModal } from './CameraCaptureModal';

export interface PhotoValidationErrors {
  idPhotos?: string;
  personalPhoto?: string;
}

export interface PaperFormSheetProps {
  data: MembershipFormData;
  mode: 'edit' | 'view';
  onChange?: <K extends keyof MembershipFormData>(field: K, value: MembershipFormData[K]) => void;
  idPhotos?: (LocalAttachmentDraft | SubmissionAttachment)[];
  personalPhoto?: (LocalAttachmentDraft | SubmissionAttachment) | null;
  onAddIdPhotos?: (photos: LocalAttachmentDraft[]) => void;
  onRemoveIdPhoto?: (index: number) => void;
  onSetPersonalPhoto?: (photo: LocalAttachmentDraft | null) => void;
  errors?: Partial<Record<keyof MembershipFormData, string>>;
  photoErrors?: PhotoValidationErrors;
  mobileStatus?: 'idle' | 'checking' | 'available' | 'duplicate';
  forcePaperLayout?: boolean;
  sheetRef?: React.Ref<HTMLDivElement>;
}

function SectionRibbon({ title }: { title: string }) {
  return (
    <div className="paper-section-ribbon-wrap flex justify-start mt-4 sm:mt-3 mb-2.5 sm:mb-2">
      <div className="paper-section-ribbon text-white font-bold text-[13px] sm:text-[12.5px] leading-tight px-5 py-[5px] sm:py-[4px] min-w-[162px] text-center select-none">
        {title}
      </div>
    </div>
  );
}

export const PaperFormSheet: React.FC<PaperFormSheetProps> = ({
  data,
  mode,
  onChange,
  idPhotos = [],
  personalPhoto = null,
  onAddIdPhotos,
  onRemoveIdPhoto,
  onSetPersonalPhoto,
  errors = {},
  photoErrors = {},
  mobileStatus = 'idle',
  forcePaperLayout = false,
  sheetRef,
}) => {
  const idInputRef = useRef<HTMLInputElement>(null);
  const personalInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string>('');
  const [compressingKind, setCompressingKind] = useState<'id_card' | 'personal_photo' | null>(null);
  const [cameraModalKind, setCameraModalKind] = useState<'id_card' | 'personal_photo' | null>(null);

  const isEdit = mode === 'edit';

  const handleField = <K extends keyof MembershipFormData>(
    field: K,
    value: MembershipFormData[K]
  ) => {
    if (!onChange) return;
    onChange(field, value);
  };

  const handleIdFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onAddIdPhotos) return;
    setUploadError('');

    if (idPhotos.length >= 1) {
      setUploadError('تەنها ڕێگە بە دانانی یەک وێنەی ناسنامە دەدرێت.');
      e.target.value = '';
      return;
    }

    if (file.type && !file.type.startsWith('image/')) {
      setUploadError('تکایە تەنها فایلی وێنە هەڵبژێرە.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      setUploadError(
        `قەبارەی وێنەی ناسنامە نابێت لە ${MAX_IMAGE_FILE_SIZE_KB} KB زیاتر بێت؛ تکایە وێنەیەکی بچووکتر هەڵبژێرە.`
      );
      e.target.value = '';
      return;
    }

    setCompressingKind('id_card');
    try {
      const compressed = await compressImageFile(file, 'id_card', 1100);
      onAddIdPhotos([compressed]);
    } catch (err) {
      setUploadError(
        err instanceof Error && err.message
          ? err.message
          : 'کێشەیەک لە بارکردنی وێنەدا ڕوویدا، تکایە وێنەیەکی تر تاقی بکەوە.'
      );
    } finally {
      setCompressingKind(null);
      e.target.value = '';
    }
  };

  const handlePersonalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onSetPersonalPhoto) return;
    setUploadError('');

    if (personalPhoto) {
      setUploadError('تەنها ڕێگە بە دانانی یەک وێنەی کەسی دەدرێت.');
      e.target.value = '';
      return;
    }

    if (file.type && !file.type.startsWith('image/')) {
      setUploadError('تکایە تەنها فایلی وێنە هەڵبژێرە.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      setUploadError(
        `قەبارەی وێنەی کەسی نابێت لە ${MAX_IMAGE_FILE_SIZE_KB} KB زیاتر بێت؛ تکایە وێنەیەکی بچووکتر هەڵبژێرە.`
      );
      e.target.value = '';
      return;
    }

    setCompressingKind('personal_photo');
    try {
      const compressed = await compressImageFile(file, 'personal_photo', 760);
      onSetPersonalPhoto(compressed);
    } catch (err) {
      setUploadError(
        err instanceof Error && err.message
          ? err.message
          : 'کێشەیەک لە بارکردنی وێنەی کەسیدا ڕوویدا.'
      );
    } finally {
      setCompressingKind(null);
      e.target.value = '';
    }
  };

  // 16px font & 46px touch targets on mobile prevent iOS Safari zoom; compact paper geometry on md+ & print/PDF
  const inputBaseClass = isEdit
    ? 'paper-input-text w-full bg-transparent text-[#111827] text-[16px] sm:text-[13px] md:text-[12px] font-medium px-3 sm:px-2 py-2.5 sm:py-1.5 md:py-[4px] min-h-[46px] sm:min-h-[34px] md:min-h-[28px] focus:outline-none placeholder:text-[#8E95A0] placeholder:font-normal'
    : 'paper-input-text w-full bg-transparent text-[#111827] text-[13.5px] md:text-[12px] font-medium px-2 py-1.5 md:py-[4px] min-h-[30px] md:min-h-[26px] flex items-center';

  const boxClass = (field?: keyof MembershipFormData) =>
    `paper-input-box flex items-center w-full sm:w-auto sm:flex-1 min-w-0 rounded-md sm:rounded-none ${
      field && errors[field] ? 'ring-2 ring-red-600 border-red-600 bg-red-50/40' : ''
    }`;

  const labelClass =
    'paper-field-label text-[13.5px] sm:text-[12px] font-bold text-[#1A1D21] whitespace-nowrap shrink-0 select-none';

  return (
    <div
      ref={sheetRef}
      dir="rtl"
      className={
        forcePaperLayout
          ? 'print-a4-sheet paper-force-layout bg-white text-[#1A1D21] mx-auto box-border'
          : 'print-a4-sheet bg-white text-[#1A1D21] w-full max-w-[820px] mx-auto px-3.5 sm:px-7 py-5 sm:py-6 border border-[#D9DCE1] shadow-[0_2px_16px_rgba(15,23,42,0.06)] rounded-xl sm:rounded-none box-border'
      }
    >
      {/* Top Official Header (3-Column Exact Reproduction; clean stacked card on mobile) */}
      <div className="paper-header-grid mb-3 md:mb-2">
        {/* Right Column: Official Organization Title */}
        <div className="paper-header-title text-center md:text-right font-bold text-[13.5px] md:text-[12px] leading-[1.7] text-[#1A1D21] order-2 md:order-1">
          <div>یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان</div>
          <div>مەکتەبی سکرتاریەت</div>
          <div>بەشی ڕێکخستن</div>
        </div>

        {/* Center Column: Official Organization Emblem */}
        <div className="paper-header-emblem-wrap flex justify-center items-center py-0.5 order-1 md:order-2">
          <img
            src="/assets/aistudio/OIP_5003a799.webp"
            alt="لۆگۆی یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان"
            referrerPolicy="no-referrer"
            className="paper-header-emblem h-[76px] md:h-[74px] w-auto object-contain select-none"
          />
        </div>

        {/* Left Column: Header Branch / Area (Fixed) & Committee */}
        <div className="paper-header-meta text-right text-[12.5px] md:text-[11.5px] font-bold text-[#1A1D21] space-y-1.5 md:space-y-1 bg-neutral-50 md:bg-transparent border border-neutral-200 md:border-none rounded-md md:rounded-none p-2.5 md:p-0 order-3">
          <div className="flex items-center gap-1.5">
            <span className="whitespace-nowrap shrink-0">لق:</span>
            <span className="flex-1 min-w-0 font-bold text-[#1A1D21] px-1">
              دەوروبەری هەولێر
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="whitespace-nowrap shrink-0">ناوچە:</span>
            <span className="flex-1 min-w-0 font-bold text-[#1A1D21] px-1">
              خەبات
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
            <span className="whitespace-nowrap shrink-0">ل.نوێنەرایەتی(گروپی چالاکی):</span>
            <span className="flex-1 min-w-[110px] border-b border-dotted border-neutral-300 font-bold text-[#1A1D21] px-1 min-h-[20px] break-words">
              {data.representativeCommittee || data.headerCommittee || (
                <span className="font-normal text-neutral-400">..........</span>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Main Full-Width Copper Title Banner */}
      <div className="paper-copper-banner rounded-[5px] py-[7px] md:py-[5px] text-center text-white font-bold text-[15.5px] md:text-[14.5px] tracking-normal mb-1.5 select-none">
        فۆرمی ئەندامگیری
      </div>

      {/* ==================== SECTION 1: زانیاری کەسی ==================== */}
      <SectionRibbon title="زانیاری کەسی" />

      <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-1.5">
        {/* Row 1: 4 Name Fields */}
        <div className="paper-grid-4">
          <div className="paper-field-row">
            <label className={labelClass}>ناوی خۆت:</label>
            <div className={boxClass('firstName')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.firstName}
                  maxLength={FIELD_MAX_LENGTHS.firstName}
                  onChange={(e) => handleField('firstName', e.target.value)}
                  className={inputBaseClass}
                  required
                />
              ) : (
                <div className={inputBaseClass}>{data.firstName}</div>
              )}
            </div>
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>ناوی باوک:</label>
            <div className={boxClass('fatherName')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.fatherName}
                  maxLength={FIELD_MAX_LENGTHS.fatherName}
                  onChange={(e) => handleField('fatherName', e.target.value)}
                  className={inputBaseClass}
                  required
                />
              ) : (
                <div className={inputBaseClass}>{data.fatherName}</div>
              )}
            </div>
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>ناوی باپیر:</label>
            <div className={boxClass('grandfatherName')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.grandfatherName}
                  maxLength={FIELD_MAX_LENGTHS.grandfatherName}
                  onChange={(e) => handleField('grandfatherName', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.grandfatherName}</div>
              )}
            </div>
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>ناوی باوکی باپیر:</label>
            <div className={boxClass('greatGrandfatherName')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.greatGrandfatherName}
                  maxLength={FIELD_MAX_LENGTHS.greatGrandfatherName}
                  onChange={(e) => handleField('greatGrandfatherName', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.greatGrandfatherName}</div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: National ID & Birth Date */}
        <div className="paper-grid-2">
          <div className="flex flex-col">
            <div className="paper-field-row">
              <div className="flex items-center justify-between gap-2 sm:block">
                <label htmlFor="membership-national-id-input" className={labelClass}>
                  ژمارەی کارتی نیشتمانی:
                </label>
                {isEdit && (
                  <span
                    dir="ltr"
                    className={`no-print sm:hidden text-[11px] font-semibold tabular-nums ${
                      data.nationalIdNumber.length === 12 ? 'text-emerald-700' : 'text-neutral-500'
                    }`}
                  >
                    {data.nationalIdNumber.length}/12
                  </span>
                )}
              </div>
              <div className={boxClass('nationalIdNumber')}>
                {isEdit ? (
                  <input
                    id="membership-national-id-input"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    dir="ltr"
                    value={data.nationalIdNumber}
                    maxLength={12}
                    onChange={(e) =>
                      handleField('nationalIdNumber', sanitizeNationalIdInput(e.target.value))
                    }
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') ?? '';
                      if (pasted) {
                        e.preventDefault();
                        handleField('nationalIdNumber', sanitizeNationalIdInput(pasted));
                      }
                    }}
                    placeholder="١٢ ژمارەی کارتی نیشتمانی"
                    className={`${inputBaseClass} text-center tabular-nums tracking-wide placeholder:text-[11px] md:placeholder:text-[10px]`}
                    required
                  />
                ) : (
                  <div className={`${inputBaseClass} justify-center text-center tabular-nums`} dir="ltr">
                    {data.nationalIdNumber}
                  </div>
                )}
              </div>
            </div>
            {isEdit && errors.nationalIdNumber && (
              <p className="no-print mt-1 text-[11px] font-semibold text-red-700 leading-snug">
                {errors.nationalIdNumber}
              </p>
            )}
          </div>

          <div className="flex flex-col">
            <div className="paper-field-row">
              <label htmlFor="membership-birthdate-input" className={labelClass}>
                ڕێکەوتی لەدایکبوون:
              </label>
              <div className={boxClass('birthDate')}>
                {isEdit ? (
                  <BirthDateInput
                    id="membership-birthdate-input"
                    value={data.birthDate}
                    onChange={(val) => handleField('birthDate', val)}
                    inputClassName={inputBaseClass}
                  />
                ) : (
                  <div className={`${inputBaseClass} justify-center text-center tabular-nums`} dir="ltr">
                    {data.birthDate}
                  </div>
                )}
              </div>
            </div>
            {isEdit && errors.birthDate ? (
              <p className="no-print mt-1 text-[11px] font-semibold text-red-700 leading-snug">
                {errors.birthDate}
              </p>
            ) : isEdit ? (
              <p className="no-print mt-0.5 text-[10.5px] text-neutral-500 leading-snug">
                تەمەنی ڕێگەپێدراو: لە ١٣ بۆ ٣٥ ساڵ
              </p>
            ) : null}
          </div>
        </div>

        {/* Row 3: Mobile, Gender, Marital Status */}
        <div className="paper-grid-3-personal">
          <div className="flex flex-col">
            <div className="paper-field-row">
              <div className="flex items-center justify-between gap-2 sm:block">
                <label htmlFor="membership-mobile-input" className={labelClass}>
                  ژ.مۆبایل:
                </label>
                {isEdit && (
                  <span
                    dir="ltr"
                    className={`no-print sm:hidden text-[11px] font-semibold tabular-nums ${
                      data.mobileNumber.length === 11 ? 'text-emerald-700' : 'text-neutral-500'
                    }`}
                  >
                    {data.mobileNumber.length}/11
                  </span>
                )}
              </div>
              <div className={boxClass('mobileNumber')}>
                {isEdit ? (
                  <input
                    id="membership-mobile-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    pattern="[0-9]*"
                    dir="ltr"
                    value={data.mobileNumber}
                    maxLength={11}
                    onChange={(e) => handleField('mobileNumber', sanitizeMobileInput(e.target.value))}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') ?? '';
                      if (pasted) {
                        e.preventDefault();
                        handleField('mobileNumber', sanitizeMobileInput(pasted));
                      }
                    }}
                    placeholder="07501234567"
                    className={`${inputBaseClass} text-center tabular-nums tracking-wide`}
                    required
                  />
                ) : (
                  <div className={`${inputBaseClass} justify-center text-center tabular-nums`} dir="ltr">
                    {data.mobileNumber}
                  </div>
                )}
              </div>
            </div>
            {isEdit && mobileStatus === 'checking' && !errors.mobileNumber && (
              <p className="no-print mt-1 text-[11px] font-medium text-neutral-500 leading-snug">
                پشکنینی ژمارەی مۆبایل...
              </p>
            )}
            {isEdit && mobileStatus === 'available' && !errors.mobileNumber && (
              <p className="no-print mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 leading-snug">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>ئەم ژمارە مۆبایلە بەردەستە بۆ تۆمارکردن</span>
              </p>
            )}
            {isEdit && (mobileStatus === 'duplicate' || errors.mobileNumber) && (
              <div
                role="alert"
                className="no-print mt-1.5 flex items-start gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11.5px] font-bold text-red-700 leading-snug"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                <span>
                  {errors.mobileNumber ||
                    'ئەم ژمارە مۆبایلە پێشتر فۆرمی پێ پڕکراوەتەوە؛ ناکرێت هەمان ژمارە مۆبایل دووبارە بەکاربهێنرێتەوە.'}
                </span>
              </div>
            )}
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>ڕەگەز:</label>
            <div className={boxClass('gender')}>
              {isEdit ? (
                <select
                  value={data.gender}
                  onChange={(e) =>
                    handleField('gender', e.target.value as MembershipFormData['gender'])
                  }
                  className={`${inputBaseClass} text-center cursor-pointer ${
                    !data.gender ? 'text-[#8E95A0]' : 'text-[#111827]'
                  }`}
                >
                  <option value="">نێر / مێ</option>
                  <option value="نێر">نێر</option>
                  <option value="مێ">مێ</option>
                </select>
              ) : (
                <div className={`${inputBaseClass} justify-center text-center`}>
                  {data.gender || <span className="text-[#9CA3AF]">نێر / مێ</span>}
                </div>
              )}
            </div>
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>دۆخی هاوسەرگیری:</label>
            <div className={boxClass('maritalStatus')}>
              {isEdit ? (
                <select
                  value={data.maritalStatus}
                  onChange={(e) =>
                    handleField(
                      'maritalStatus',
                      e.target.value as MembershipFormData['maritalStatus']
                    )
                  }
                  className={`${inputBaseClass} text-center cursor-pointer ${
                    !data.maritalStatus ? 'text-[#8E95A0]' : 'text-[#111827]'
                  }`}
                >
                  <option value="">سەڵت / خێزاندار</option>
                  <option value="سەڵت">سەڵت</option>
                  <option value="خێزاندار">خێزاندار</option>
                </select>
              ) : (
                <div className={`${inputBaseClass} justify-center text-center`}>
                  {data.maritalStatus || <span className="text-[#9CA3AF]">سەڵت / خێزاندار</span>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 4: Family Members Count */}
        <div className="paper-grid-family">
          <div className="paper-field-row">
            <label className={labelClass}>ژ.ئەندامانی خێزان:</label>
            <div className={boxClass('familyMembersCount')}>
              {isEdit ? (
                <input
                  type="text"
                  inputMode="numeric"
                  value={data.familyMembersCount}
                  maxLength={FIELD_MAX_LENGTHS.familyMembersCount}
                  onChange={(e) => handleField('familyMembersCount', e.target.value)}
                  className={`${inputBaseClass} text-center tabular-nums`}
                />
              ) : (
                <div className={`${inputBaseClass} justify-center text-center tabular-nums`}>
                  {data.familyMembersCount}
                </div>
              )}
            </div>
          </div>
          <div className="hidden md:block" />
        </div>
      </div>

      {/* ==================== SECTION 2: ئاستی خوێندن (KSY Application Exact Model) ==================== */}
      <SectionRibbon title="ئاستی خوێندن" />

      <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-1.5">
        {/* KSY Official 6-Option Education Level Selector */}
        <div className="paper-field-row">
          <label className={labelClass}>ئاستی خوێندن:</label>
          {isEdit ? (
            <div className="flex flex-col w-full sm:w-auto sm:flex-1 min-w-0">
              <div
                role="radiogroup"
                aria-label="ئاستی خوێندن"
                className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1.5 p-1.5 rounded-md sm:rounded-none border ${
                  errors.educationLevel
                    ? 'ring-2 ring-red-600 border-red-600 bg-red-50/40'
                    : 'border-[#2b2f36] bg-[#e4e6ea]'
                }`}
              >
                {EDUCATION_LEVEL_OPTIONS.map((level) => {
                  const active = data.educationLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleField('educationLevel', level)}
                      className={`min-h-[40px] sm:min-h-[30px] md:min-h-[26px] px-2 py-1.5 sm:py-1 text-[13px] sm:text-[12px] md:text-[11.5px] font-bold rounded sm:rounded-[3px] border transition-all cursor-pointer select-none ${
                        active
                          ? 'bg-[#A97250] text-white border-[#7d5034] shadow-sm'
                          : 'bg-white text-[#1A1D21] border-neutral-300 hover:border-[#A97250] hover:bg-[#FAF5F1]'
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
              {errors.educationLevel && (
                <p className="no-print mt-1 text-[11px] font-semibold text-red-700 leading-snug">
                  {errors.educationLevel}
                </p>
              )}
            </div>
          ) : (
            <div className={boxClass('educationLevel')}>
              <div className={`${inputBaseClass} justify-center text-center font-bold`}>
                {data.educationLevel || (data.universityInstitute ? 'زانکۆ / پەیمانگە' : data.school ? 'قوتابخانە' : '—')}
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Sub-Fields in Edit Mode (Exact KSY Application Behavior) */}
        {isEdit ? (
          data.educationLevel === '' ? (
            <div className="no-print text-[12px] text-neutral-600 bg-neutral-50 border border-dashed border-neutral-300 rounded-md px-3 py-2 text-center">
              تکایە ئاستی خوێندنەکەت لە سەرەوە هەڵبژێرە بۆ دەرکەوتنی خانە پەیوەندیدارەکان.
            </div>
          ) : data.educationLevel === 'بێ بڕوانامە' ? (
            <div className="no-print text-[12px] font-medium text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-md px-3 py-2 text-center">
              بژاردەی «بێ بڕوانامە» دیاریکرا؛ هیچ خانەیەکی دیکەی خوێندن پێویست نییە.
            </div>
          ) : data.educationLevel === 'قوتابخانە' ? (
            <div className="paper-field-row">
              <label className={labelClass}>ناوی قوتابخانە:</label>
              <div className={boxClass('school')}>
                <input
                  type="text"
                  value={data.school}
                  maxLength={FIELD_MAX_LENGTHS.school}
                  onChange={(e) => handleField('school', e.target.value)}
                  placeholder="ناوی قوتابخانە بنووسە"
                  className={inputBaseClass}
                  required
                />
              </div>
            </div>
          ) : data.educationLevel === 'دیپلۆم' ? (
            <>
              <div className="paper-grid-2">
                <div className="paper-field-row">
                  <label className={labelClass}>پەیمانگە / زانکۆ:</label>
                  <div className={boxClass('universityInstitute')}>
                    <input
                      type="text"
                      value={data.universityInstitute}
                      maxLength={FIELD_MAX_LENGTHS.universityInstitute}
                      onChange={(e) => handleField('universityInstitute', e.target.value)}
                      placeholder="ناوی پەیمانگە یان زانکۆ"
                      className={inputBaseClass}
                      required
                    />
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>بەش:</label>
                  <div className={boxClass('department')}>
                    <input
                      type="text"
                      value={data.department}
                      maxLength={FIELD_MAX_LENGTHS.department}
                      onChange={(e) => handleField('department', e.target.value)}
                      placeholder="ناوی بەش"
                      className={inputBaseClass}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="paper-grid-2">
                <div className="paper-field-row">
                  <label className={labelClass}>ماوەی بەرنامە (ساڵ):</label>
                  <div className={boxClass('diplomaDuration')}>
                    <select
                      value={data.diplomaDuration}
                      onChange={(e) =>
                        handleField(
                          'diplomaDuration',
                          e.target.value as MembershipFormData['diplomaDuration']
                        )
                      }
                      className={`${inputBaseClass} text-center cursor-pointer ${
                        !data.diplomaDuration ? 'text-[#8E95A0]' : 'text-[#111827]'
                      }`}
                      required
                    >
                      <option value="">هەڵبژێرە...</option>
                      {DIPLOMA_DURATION_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>قۆناغ:</label>
                  <div className={boxClass('stage')}>
                    <input
                      type="text"
                      value={data.stage}
                      maxLength={FIELD_MAX_LENGTHS.stage}
                      onChange={(e) => handleField('stage', e.target.value)}
                      placeholder="قۆناغی ١، ٢ یان دەرچوو"
                      className={`${inputBaseClass} text-center`}
                      required
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="paper-grid-edu-top">
                <div className="paper-field-row">
                  <label className={labelClass}>زانکۆ/پەیمانگە:</label>
                  <div className={boxClass('universityInstitute')}>
                    <input
                      type="text"
                      value={data.universityInstitute}
                      maxLength={FIELD_MAX_LENGTHS.universityInstitute}
                      onChange={(e) => handleField('universityInstitute', e.target.value)}
                      placeholder="ناوی زانکۆ بنووسە"
                      className={inputBaseClass}
                      required
                    />
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>کۆلێژ:</label>
                  <div className={boxClass('college')}>
                    <input
                      type="text"
                      value={data.college}
                      maxLength={FIELD_MAX_LENGTHS.college}
                      onChange={(e) => handleField('college', e.target.value)}
                      placeholder="ناوی کۆلێژ بنووسە"
                      className={inputBaseClass}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="paper-grid-2">
                <div className="paper-field-row">
                  <label className={labelClass}>بەش:</label>
                  <div className={boxClass('department')}>
                    <input
                      type="text"
                      value={data.department}
                      maxLength={FIELD_MAX_LENGTHS.department}
                      onChange={(e) => handleField('department', e.target.value)}
                      placeholder="ناوی بەش بنووسە"
                      className={inputBaseClass}
                      required
                    />
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>قۆناغ:</label>
                  <div className={boxClass('stage')}>
                    <input
                      type="text"
                      value={data.stage}
                      maxLength={FIELD_MAX_LENGTHS.stage}
                      onChange={(e) => handleField('stage', e.target.value)}
                      placeholder="وەک: قۆناغی ١..٤ یان دەرچوو"
                      className={`${inputBaseClass} text-center`}
                      required
                    />
                  </div>
                </div>
              </div>
            </>
          )
        ) : (
          /* View / Print / Single-Page A4 PDF Layout */
          data.educationLevel !== 'بێ بڕوانامە' && (
            <>
              <div className="paper-grid-edu-top">
                <div className="paper-field-row">
                  <label className={labelClass}>زانکۆ/پەیمانگە:</label>
                  <div className={boxClass('universityInstitute')}>
                    <div className={inputBaseClass}>{data.universityInstitute}</div>
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>کۆلێژ:</label>
                  <div className={boxClass('college')}>
                    <div className={inputBaseClass}>{data.college}</div>
                  </div>
                </div>
              </div>

              <div className="paper-grid-3-edu">
                <div className="paper-field-row">
                  <label className={labelClass}>بەش:</label>
                  <div className={boxClass('department')}>
                    <div className={inputBaseClass}>{data.department}</div>
                  </div>
                </div>

                <div className="paper-field-row">
                  <label className={labelClass}>قۆناغ:</label>
                  <div className={boxClass('stage')}>
                    <div className={`${inputBaseClass} justify-center text-center`}>{data.stage}</div>
                  </div>
                </div>

                {data.educationLevel === 'دیپلۆم' || data.diplomaDuration ? (
                  <div className="paper-field-row">
                    <label className={labelClass}>ماوەی بەرنامە (ساڵ):</label>
                    <div className={boxClass('diplomaDuration')}>
                      <div className={`${inputBaseClass} justify-center text-center`}>
                        {data.diplomaDuration ? `${data.diplomaDuration} ساڵ` : ''}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="paper-field-row">
                    <label className={labelClass}>قوتابخانە:</label>
                    <div className={boxClass('school')}>
                      <div className={inputBaseClass}>{data.school}</div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )
        )}
      </div>

      {/* ==================== SECTION 3: زانیاری نیشتەجێبوون ==================== */}
      <SectionRibbon title="زانیاری نیشتەجێبوون" />

      <div className="paper-grid-4">
        <div className="paper-field-row">
          <label className={labelClass}>شار:</label>
          <div className={boxClass('city')}>
            {isEdit ? (
              <input
                type="text"
                value="هەولێر"
                readOnly
                tabIndex={-1}
                aria-readonly="true"
                className={`${inputBaseClass} text-center font-bold pointer-events-none select-none`}
              />
            ) : (
              <div className={`${inputBaseClass} justify-center text-center font-bold`}>
                {data.city || 'هەولێر'}
              </div>
            )}
          </div>
        </div>

        <div className="paper-field-row">
          <label className={labelClass}>قەزا:</label>
          <div className={boxClass('district')}>
            {isEdit ? (
              <input
                type="text"
                value="خەبات"
                readOnly
                tabIndex={-1}
                aria-readonly="true"
                className={`${inputBaseClass} text-center font-bold pointer-events-none select-none`}
              />
            ) : (
              <div className={`${inputBaseClass} justify-center text-center font-bold`}>
                {data.district || 'خەبات'}
              </div>
            )}
          </div>
        </div>

        <div className="paper-field-row">
          <label className={labelClass}>ناحیە:</label>
          <div className={boxClass('subdistrict')}>
            {isEdit ? (
              <input
                type="text"
                value={data.subdistrict}
                maxLength={FIELD_MAX_LENGTHS.subdistrict}
                onChange={(e) => handleField('subdistrict', e.target.value)}
                className={inputBaseClass}
              />
            ) : (
              <div className={inputBaseClass}>{data.subdistrict}</div>
            )}
          </div>
        </div>

        <div className="paper-field-row">
          <label className={labelClass}>گەڕەک/گوند:</label>
          <div className={boxClass('neighborhoodVillage')}>
            {isEdit ? (
              <input
                type="text"
                value={data.neighborhoodVillage}
                maxLength={FIELD_MAX_LENGTHS.neighborhoodVillage}
                onChange={(e) => handleField('neighborhoodVillage', e.target.value)}
                className={inputBaseClass}
              />
            ) : (
              <div className={inputBaseClass}>{data.neighborhoodVillage}</div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== SECTION 4: سنووری جوگرافی ==================== */}
      <SectionRibbon title="سنووری جوگرافی" />

      <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-1.5">
        {/* Row 1: Secretariat Office + Branch */}
        <div className="paper-grid-2">
          <div className="paper-field-row">
            <label className={labelClass}>مەکتەبی سکرتاریەت:</label>
            <div className={boxClass('secretariatOffice')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.secretariatOffice}
                  disabled
                  readOnly
                  placeholder="ئەم خانەیە پڕ مەکەوە"
                  className={`${inputBaseClass} text-center cursor-not-allowed placeholder:text-[#6B7280]`}
                />
              ) : (
                <div className={`${inputBaseClass} justify-center text-center`}>
                  {data.secretariatOffice || (
                    <span className="text-[#8E95A0]">ئەم خانەیە پڕ مەکەوە</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="paper-field-row">
            <label className={labelClass}>لق:</label>
            <div className={boxClass('branch')}>
              {isEdit ? (
                <input
                  type="text"
                  value="دەوروبەری هەولێر"
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  className={`${inputBaseClass} text-center font-bold pointer-events-none select-none`}
                />
              ) : (
                <div className={`${inputBaseClass} justify-center text-center font-bold`}>
                  {data.branch || 'دەوروبەری هەولێر'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Area + Representative Committee */}
        <div className="paper-grid-2">
          <div className="paper-field-row">
            <label className={labelClass}>ناوچە:</label>
            <div className={boxClass('area')}>
              {isEdit ? (
                <input
                  type="text"
                  value="خەبات"
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  className={`${inputBaseClass} text-center font-bold pointer-events-none select-none`}
                />
              ) : (
                <div className={`${inputBaseClass} justify-center text-center font-bold`}>
                  {data.area || 'خەبات'}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="paper-field-row">
              <label className={labelClass}>لیژنەی نوێنەرایەتی(گروپی چالاکی):</label>
              <div className={boxClass('representativeCommittee')}>
                {isEdit ? (
                  <select
                    value={data.representativeCommittee}
                    onChange={(e) => handleField('representativeCommittee', e.target.value)}
                    className={`${inputBaseClass} cursor-pointer ${
                      !data.representativeCommittee ? 'text-[#8E95A0]' : 'text-[#111827]'
                    }`}
                    required
                  >
                    <option value="">هەڵبژێرە...</option>
                    {data.representativeCommittee &&
                      !REPRESENTATIVE_SCHOOL_OPTIONS.includes(data.representativeCommittee) &&
                      !ACTIVITY_GROUP_OPTIONS.includes(data.representativeCommittee) && (
                        <option value={data.representativeCommittee}>
                          {data.representativeCommittee}
                        </option>
                      )}
                    <optgroup label="قوتابخانە و پەیمانگاکان">
                      {REPRESENTATIVE_SCHOOL_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="گروپەکانی چالاکی (یاریگاکان)">
                      {ACTIVITY_GROUP_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                ) : (
                  <div className={inputBaseClass}>{data.representativeCommittee}</div>
                )}
              </div>
            </div>
            {isEdit && errors.representativeCommittee && (
              <p className="no-print mt-1 text-[11px] font-semibold text-red-700 leading-snug">
                {errors.representativeCommittee}
              </p>
            )}
          </div>
        </div>

        {/* Row 3 & Row 4: Party Background + Voter Card */}
        <div className="paper-grid-geo-bottom">
          {/* Right stacked pair: Has party background + Has voter card */}
          <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-1.5">
            <div className="paper-field-row">
              <label className={labelClass}>پاشخانەی حیزبی هەیە:</label>
              <div className={boxClass('hasPartyBackground')}>
                {isEdit ? (
                  <select
                    value={data.hasPartyBackground}
                    onChange={(e) =>
                      handleField(
                        'hasPartyBackground',
                        e.target.value as MembershipFormData['hasPartyBackground']
                      )
                    }
                    className={`${inputBaseClass} text-center cursor-pointer ${
                      !data.hasPartyBackground ? 'text-[#8E95A0]' : 'text-[#111827]'
                    }`}
                  >
                    <option value="">بەڵێ / نەخێر</option>
                    <option value="بەڵێ">بەڵێ</option>
                    <option value="نەخێر">نەخێر</option>
                  </select>
                ) : (
                  <div className={`${inputBaseClass} justify-center text-center`}>
                    {data.hasPartyBackground || <span className="text-[#9CA3AF]">بەڵێ / نەخێر</span>}
                  </div>
                )}
              </div>
            </div>

            <div className="paper-field-row">
              <label className={labelClass}>کارتی دەنگدانت هەیە:</label>
              <div className={boxClass('hasVoterCard')}>
                {isEdit ? (
                  <select
                    value={data.hasVoterCard}
                    onChange={(e) =>
                      handleField(
                        'hasVoterCard',
                        e.target.value as MembershipFormData['hasVoterCard']
                      )
                    }
                    className={`${inputBaseClass} text-center cursor-pointer ${
                      !data.hasVoterCard ? 'text-[#8E95A0]' : 'text-[#111827]'
                    }`}
                  >
                    <option value="">بەڵێ / نەخێر</option>
                    <option value="بەڵێ">بەڵێ</option>
                    <option value="نەخێر">نەخێر</option>
                  </select>
                ) : (
                  <div className={`${inputBaseClass} justify-center text-center`}>
                    {data.hasVoterCard || <span className="text-[#9CA3AF]">بەڵێ / نەخێر</span>}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Left stacked pair: Party details & Party ID code */}
          <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-1.5">
            <div className="paper-field-row">
              <label className="paper-field-label text-[12px] md:text-[11px] font-bold text-[#1A1D21] leading-tight shrink-0">
                ئەگەر (بەڵێ)، پاشخانەی حیزبی بنووسە(کام لایەن):
              </label>
              <div className={boxClass('partyBackgroundDetails')}>
                {isEdit ? (
                  <input
                    type="text"
                    value={data.partyBackgroundDetails}
                    maxLength={FIELD_MAX_LENGTHS.partyBackgroundDetails}
                    onChange={(e) => handleField('partyBackgroundDetails', e.target.value)}
                    className={inputBaseClass}
                  />
                ) : (
                  <div className={inputBaseClass}>{data.partyBackgroundDetails}</div>
                )}
              </div>
            </div>

            <div className="paper-field-row">
              <label className="paper-field-label text-[12px] md:text-[11px] font-bold text-[#1A1D21] leading-tight shrink-0">
                کۆدی ناسنامەی حیزب بنووسە:
              </label>
              <div className={boxClass('partyIdCode')}>
                {isEdit ? (
                  <input
                    type="text"
                    value={data.partyIdCode}
                    maxLength={FIELD_MAX_LENGTHS.partyIdCode}
                    onChange={(e) => handleField('partyIdCode', e.target.value)}
                    className={`${inputBaseClass} tabular-nums`}
                  />
                ) : (
                  <div className={`${inputBaseClass} tabular-nums`}>{data.partyIdCode}</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== SECTION 5: بارکردنی وێنە ==================== */}
      <SectionRibbon title="بارکردنی وێنە" />

      <div className="paper-stack-rows flex flex-col gap-2.5 md:gap-2 flex-1">
        {/* Side-by-Side Row: ID Photo & Personal Photo */}
        <div className="paper-photos-pair-grid">
          {/* ID Photo Upload Box */}
          <div className="paper-photo-card flex flex-col gap-1.5 min-w-0">
            <label className={labelClass}>وێنەی ناسنامە:</label>
            <div
              data-error-field={photoErrors.idPhotos ? 'true' : undefined}
              className={`paper-input-box flex-1 min-w-0 px-2.5 py-2 sm:py-1.5 min-h-[48px] flex flex-col justify-center ${
                photoErrors.idPhotos ? 'ring-2 ring-red-600 border-red-600' : ''
              }`}
            >
              {isEdit && (
                <input
                  ref={idInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleIdFileSelect}
                  className="hidden"
                />
              )}

              {isEdit && (
                <div className="no-print flex flex-col gap-2">
                  <span className="text-[#4B5563] leading-snug text-[11px] sm:text-[10.5px]">
                    تکایە تەنها یەک وێنەی ناسنامە باربکە (زۆرترین قەبارە {MAX_IMAGE_FILE_SIZE_KB} KB)
                  </span>
                  {onAddIdPhotos && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCameraModalKind('id_card')}
                        disabled={compressingKind === 'id_card' || idPhotos.length >= 1}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-[12px] sm:text-[11px] font-semibold bg-[#A97250] text-white border border-[#7D5034] hover:bg-[#915E3F] disabled:opacity-50 disabled:cursor-not-allowed rounded sm:rounded-none transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        گرتن بە کامێرا
                      </button>
                      <button
                        type="button"
                        onClick={() => idInputRef.current?.click()}
                        disabled={compressingKind === 'id_card' || idPhotos.length >= 1}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-[12px] sm:text-[11px] font-semibold bg-white border border-[#2B2F36] text-[#1A1D21] hover:bg-neutral-50 disabled:opacity-50 disabled:cursor-not-allowed rounded sm:rounded-none transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        {compressingKind === 'id_card'
                          ? 'چاوەڕوانبە...'
                          : `هەڵبژاردنی وێنە (${Math.min(idPhotos.length, 1)}/1)`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {photoErrors.idPhotos && isEdit && (
                <p className="no-print mt-1.5 text-[12px] sm:text-[11px] font-semibold text-red-700">
                  {photoErrors.idPhotos}
                </p>
              )}

              {idPhotos.length > 0 ? (
                <div
                  className={`paper-id-grid ${isEdit ? 'mt-2' : ''}`}
                  data-count={Math.min(idPhotos.length, 4)}
                >
                  {idPhotos.map((photo, idx) => (
                    <div
                      key={photo.id ?? `${photo.fileName}-${idx}`}
                      className="relative bg-white border border-neutral-400 p-1 flex items-center justify-center overflow-hidden"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={`وێنەی ناسنامە ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="paper-id-photo-img w-full h-[145px] sm:h-[155px] object-contain bg-white"
                      />
                      {isEdit && onRemoveIdPhoto && (
                        <button
                          type="button"
                          onClick={() => {
                            setUploadError('');
                            onRemoveIdPhoto(idx);
                          }}
                          aria-label="سڕینەوەی وێنە"
                          className="no-print absolute top-1.5 left-1.5 w-7 h-7 sm:w-5 sm:h-5 bg-neutral-900/85 text-white rounded-sm flex items-center justify-center hover:bg-red-700 cursor-pointer"
                        >
                          <X className="w-4 h-4 sm:w-3 sm:h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                !isEdit && (
                  <div className="py-6 text-center text-[11px] text-[#6B7280]">
                    وێنەی ناسنامە بارنەکراوە
                  </div>
                )
              )}
            </div>
          </div>

          {/* Personal Photo Upload Box */}
          <div className="paper-photo-card flex flex-col gap-1.5 min-w-0">
            <label className={labelClass}>وێنەی کەسی:</label>
            <div
              data-error-field={photoErrors.personalPhoto ? 'true' : undefined}
              className={`paper-input-box flex-1 min-w-0 px-2.5 py-2 sm:py-1.5 min-h-[48px] flex flex-col justify-center ${
                photoErrors.personalPhoto ? 'ring-2 ring-red-600 border-red-600' : ''
              }`}
            >
              {isEdit && (
                <input
                  ref={personalInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePersonalFileSelect}
                  className="hidden"
                />
              )}

              {isEdit && (
                <div className="no-print flex flex-col gap-2">
                  <span className="text-[#4B5563] leading-snug text-[11px] sm:text-[10.5px]">
                    تکایە یەک وێنەی کەسی باربکە ({MAX_IMAGE_FILE_SIZE_KB} KB) - بۆ مێ ئارەزوومەندانەیە
                  </span>
                  {onSetPersonalPhoto && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCameraModalKind('personal_photo')}
                        disabled={compressingKind === 'personal_photo' || Boolean(personalPhoto)}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-[12px] sm:text-[11px] font-semibold bg-[#A97250] text-white border border-[#7D5034] hover:bg-[#915E3F] disabled:opacity-50 disabled:cursor-not-allowed rounded sm:rounded-none transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        گرتن بە کامێرا
                      </button>
                      <button
                        type="button"
                        onClick={() => personalInputRef.current?.click()}
                        disabled={compressingKind === 'personal_photo' || Boolean(personalPhoto)}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-[12px] sm:text-[11px] font-semibold bg-white border border-[#2B2F36] text-[#1A1D21] hover:bg-neutral-50 disabled:opacity-50 disabled:cursor-not-allowed rounded sm:rounded-none transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        {compressingKind === 'personal_photo'
                          ? 'چاوەڕوانبە...'
                          : `هەڵبژاردنی وێنە (${personalPhoto ? 1 : 0}/1)`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {photoErrors.personalPhoto && isEdit && (
                <p className="no-print mt-1.5 text-[12px] sm:text-[11px] font-semibold text-red-700">
                  {photoErrors.personalPhoto}
                </p>
              )}

              {personalPhoto ? (
                <div className={`${isEdit ? 'mt-2' : ''} flex items-center justify-center`}>
                  <div className="relative bg-white border border-neutral-400 p-1 inline-flex items-center justify-center max-w-full overflow-hidden">
                    <img
                      src={personalPhoto.dataUrl}
                      alt="وێنەی کەسی"
                      referrerPolicy="no-referrer"
                      className="paper-personal-photo-img w-auto max-w-full h-[145px] sm:h-[155px] object-contain bg-white"
                    />
                    {isEdit && onSetPersonalPhoto && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadError('');
                          onSetPersonalPhoto(null);
                        }}
                        aria-label="سڕینەوەی وێنەی کەسی"
                        className="no-print absolute top-1.5 left-1.5 w-7 h-7 sm:w-5 sm:h-5 bg-neutral-900/85 text-white rounded-sm flex items-center justify-center hover:bg-red-700 cursor-pointer"
                      >
                        <X className="w-4 h-4 sm:w-3 sm:h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                !isEdit && (
                  <div className="py-6 text-center text-[11px] text-[#6B7280]">
                    وێنەی کەسی بارنەکراوە
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {uploadError && isEdit && (
          <p
            role="alert"
            className="no-print text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
          >
            {uploadError}
          </p>
        )}

        {/* Notes Box */}
        <div className="paper-photo-row">
          <label className={`${labelClass} sm:pt-1.5 sm:min-w-[82px]`}>تێبینی:</label>
          <div className="paper-input-box flex-1 min-w-0">
            {isEdit ? (
              <textarea
                rows={2}
                value={data.notes}
                maxLength={FIELD_MAX_LENGTHS.notes}
                onChange={(e) => handleField('notes', e.target.value)}
                className="paper-notes-content w-full bg-transparent text-[#111827] text-[15px] sm:text-[12px] font-medium px-3 sm:px-2.5 py-2 sm:py-1.5 focus:outline-none resize-y min-h-[64px] sm:min-h-[48px]"
              />
            ) : (
              <div className="paper-notes-content w-full text-[#111827] text-[12px] font-medium px-2.5 py-1.5 min-h-[44px] whitespace-pre-wrap">
                {data.notes}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Camera Capture Modal (ID Card & Personal Photo) */}
      {isEdit && cameraModalKind && (
        <CameraCaptureModal
          isOpen={Boolean(cameraModalKind)}
          kind={cameraModalKind}
          onClose={() => setCameraModalKind(null)}
          onCaptured={(photo) => {
            if (cameraModalKind === 'id_card' && onAddIdPhotos) {
              onAddIdPhotos([photo]);
            } else if (cameraModalKind === 'personal_photo' && onSetPersonalPhoto) {
              onSetPersonalPhoto(photo);
            }
          }}
        />
      )}
    </div>
  );
};
