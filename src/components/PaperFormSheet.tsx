import React, { useRef, useState } from 'react';
import { Camera, Upload, X } from 'lucide-react';
import {
  FIELD_MAX_LENGTHS,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type SubmissionAttachment,
} from '../types/form';
import { compressImageFile } from '../lib/imageUtils';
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
  forcePaperLayout?: boolean;
  sheetRef?: React.Ref<HTMLDivElement>;
}

function SectionRibbon({ title }: { title: string }) {
  return (
    <div className="flex justify-start mt-3 mb-2">
      <div className="paper-section-ribbon text-white font-bold text-[12.5px] leading-tight px-5 py-[4px] min-w-[162px] text-center select-none">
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
    if (field === 'representativeCommittee') onChange('headerCommittee', value as string);
    if (field === 'headerCommittee') onChange('representativeCommittee', value as string);
  };

  const handleIdFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !onAddIdPhotos) return;
    setUploadError('');

    const remainingSlots = Math.max(0, 4 - idPhotos.length);
    if (remainingSlots === 0) {
      setUploadError('دەتوانیت زۆرترین ٤ وێنەی ناسنامە باربکەیت.');
      e.target.value = '';
      return;
    }

    const selected = Array.from(files).slice(0, remainingSlots);
    setCompressingKind('id_card');
    try {
      const processed: LocalAttachmentDraft[] = [];
      for (const file of selected) {
        if (!file.type.startsWith('image/')) {
          setUploadError('تکایە تەنها فایلی وێنە هەڵبژێرە.');
          continue;
        }
        const compressed = await compressImageFile(file, 'id_card', 760);
        processed.push(compressed);
      }
      if (processed.length > 0) {
        onAddIdPhotos(processed);
      }
    } catch {
      setUploadError('کێشەیەک لە بارکردنی وێنەدا ڕوویدا، تکایە وێنەیەکی تر تاقی بکەوە.');
    } finally {
      setCompressingKind(null);
      e.target.value = '';
    }
  };

  const handlePersonalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onSetPersonalPhoto) return;
    setUploadError('');

    if (!file.type.startsWith('image/')) {
      setUploadError('تکایە تەنها فایلی وێنە هەڵبژێرە.');
      e.target.value = '';
      return;
    }

    setCompressingKind('personal_photo');
    try {
      const compressed = await compressImageFile(file, 'personal_photo', 560);
      onSetPersonalPhoto(compressed);
    } catch {
      setUploadError('کێشەیەک لە بارکردنی وێنەی کەسیدا ڕوویدا.');
    } finally {
      setCompressingKind(null);
      e.target.value = '';
    }
  };

  const inputBaseClass =
    'w-full bg-transparent text-[#111827] text-[12px] font-medium px-2 py-[4px] min-h-[28px] focus:outline-none placeholder:text-[#8E95A0] placeholder:font-normal';

  const boxClass = (field?: keyof MembershipFormData) =>
    `paper-input-box flex items-center flex-1 min-w-0 ${
      field && errors[field] ? 'ring-1 ring-red-600 border-red-600' : ''
    }`;

  const labelClass =
    'text-[12px] font-bold text-[#1A1D21] whitespace-nowrap shrink-0 select-none';

  // Grid helpers: when forcePaperLayout is true (PDF / print), lock to exact A4 desktop columns
  const grid4Class = forcePaperLayout
    ? 'grid grid-cols-4 gap-x-2.5 gap-y-2'
    : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-x-2.5 gap-y-2';
  const grid2Class = forcePaperLayout
    ? 'grid grid-cols-2 gap-x-3 gap-y-2'
    : 'grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-2';
  const grid3PersonalClass = forcePaperLayout
    ? 'grid grid-cols-[1.35fr_0.85fr_1.1fr] gap-x-2.5 gap-y-2'
    : 'grid grid-cols-1 md:grid-cols-[1.35fr_0.85fr_1.1fr] gap-x-2.5 gap-y-2';
  const grid3EduClass = forcePaperLayout
    ? 'grid grid-cols-[1.1fr_0.65fr_1.25fr] gap-x-2.5 gap-y-2'
    : 'grid grid-cols-1 md:grid-cols-[1.1fr_0.65fr_1.25fr] gap-x-2.5 gap-y-2';
  const gridGeoBottomClass = forcePaperLayout
    ? 'grid grid-cols-[0.95fr_1.55fr] gap-x-3 gap-y-2 items-center'
    : 'grid grid-cols-1 md:grid-cols-[0.95fr_1.55fr] gap-x-3 gap-y-2 items-center';

  return (
    <div
      ref={sheetRef}
      dir="rtl"
      className={
        forcePaperLayout
          ? 'print-a4-sheet bg-white text-[#1A1D21] w-[794px] min-h-[1123px] px-[34px] py-[26px] mx-auto box-border'
          : 'print-a4-sheet bg-white text-[#1A1D21] w-full max-w-[820px] mx-auto px-4 sm:px-8 py-6 border border-[#D9DCE1] shadow-[0_2px_16px_rgba(15,23,42,0.06)] box-border'
      }
    >
      {/* Top Official Header (3-Column Exact Reproduction) */}
      <div
        className={
          forcePaperLayout
            ? 'grid grid-cols-[1.15fr_0.7fr_1.15fr] items-center gap-2 mb-2.5'
            : 'grid grid-cols-1 sm:grid-cols-[1.15fr_0.7fr_1.15fr] items-center gap-3 mb-2.5'
        }
      >
        {/* Right Column: Official Organization Title */}
        <div className="text-right font-bold text-[12.5px] leading-[1.75] text-[#1A1D21]">
          <div>یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان</div>
          <div>مەکتەبی سکرتاریەت</div>
          <div>بەشی ڕێکخستن</div>
        </div>

        {/* Center Column: Exact Paper Emblem */}
        <div className="flex justify-center items-center py-0.5">
          <img
            src="/assets/emblem.png"
            alt="لۆگۆی یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان"
            referrerPolicy="no-referrer"
            className="h-[74px] w-auto object-contain select-none"
          />
        </div>

        {/* Left Column: Header Branch / Area (Fixed) & Committee */}
        <div className="text-right text-[11.5px] font-bold text-[#1A1D21] space-y-1">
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
          <div className="flex items-center gap-1.5">
            <span className="whitespace-nowrap shrink-0">ل.نوێنەرایەتی(گروپی چالاکی):</span>
            {isEdit ? (
              <input
                type="text"
                value={data.headerCommittee}
                maxLength={FIELD_MAX_LENGTHS.headerCommittee}
                onChange={(e) => handleField('headerCommittee', e.target.value)}
                placeholder=".........."
                className="flex-1 min-w-0 bg-transparent border-b border-dashed border-neutral-400 text-[11.5px] font-medium px-1 py-0.5 focus:outline-none focus:border-[#A97250]"
              />
            ) : (
              <span className="flex-1 min-w-0 border-b border-dotted border-neutral-300 font-medium px-1 min-h-[20px]">
                {data.headerCommittee || data.representativeCommittee}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Full-Width Copper Title Banner */}
      <div className="paper-copper-banner rounded-[5px] py-[6px] text-center text-white font-bold text-[15px] tracking-normal mb-2 select-none">
        فۆرمی ئەندامگیری
      </div>

      {/* ==================== SECTION 1: زانیاری کەسی ==================== */}
      <SectionRibbon title="زانیاری کەسی" />

      <div className="space-y-2">
        {/* Row 1: 4 Name Fields */}
        <div className={grid4Class}>
          <div className="flex items-center gap-1.5">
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

          <div className="flex items-center gap-1.5">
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

          <div className="flex items-center gap-1.5">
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

          <div className="flex items-center gap-1.5">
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
        <div className={grid2Class}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>ژمارەی کارتی نیشتمانی:</label>
            <div className={boxClass('nationalIdNumber')}>
              {isEdit ? (
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={data.nationalIdNumber}
                  maxLength={FIELD_MAX_LENGTHS.nationalIdNumber}
                  onChange={(e) => handleField('nationalIdNumber', e.target.value)}
                  placeholder="البطاقة الوطنية / کارتی نیشتمانی (١٢ ژمارە)"
                  className={`${inputBaseClass} text-center tabular-nums placeholder:text-[10px]`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center tabular-nums`} dir="ltr">
                  {data.nationalIdNumber}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>ڕێکەوتی لەدایکبوون:</label>
            <div className={boxClass('birthDate')}>
              {isEdit ? (
                <input
                  type="text"
                  dir="ltr"
                  value={data.birthDate}
                  maxLength={FIELD_MAX_LENGTHS.birthDate}
                  onChange={(e) => handleField('birthDate', e.target.value)}
                  placeholder="Day/Month/Year"
                  className={`${inputBaseClass} text-center tabular-nums placeholder:text-[11px]`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center tabular-nums`} dir="ltr">
                  {data.birthDate}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 3: Mobile, Gender, Marital Status */}
        <div className={grid3PersonalClass}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>ژ.مۆبایل:</label>
            <div className={boxClass('mobileNumber')}>
              {isEdit ? (
                <input
                  type="tel"
                  dir="ltr"
                  value={data.mobileNumber}
                  maxLength={FIELD_MAX_LENGTHS.mobileNumber}
                  onChange={(e) => handleField('mobileNumber', e.target.value)}
                  placeholder="0750 000 0000"
                  className={`${inputBaseClass} text-center tabular-nums`}
                  required
                />
              ) : (
                <div className={`${inputBaseClass} text-center tabular-nums`} dir="ltr">
                  {data.mobileNumber}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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
                <div className={`${inputBaseClass} text-center`}>
                  {data.gender || <span className="text-[#9CA3AF]">نێر / مێ</span>}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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
                <div className={`${inputBaseClass} text-center`}>
                  {data.maritalStatus || <span className="text-[#9CA3AF]">سەڵت / خێزاندار</span>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 4: Family Members Count (Right-aligned single box exactly matching paper) */}
        <div className={forcePaperLayout ? 'grid grid-cols-[1.35fr_1.95fr] gap-2.5' : 'grid grid-cols-1 md:grid-cols-[1.35fr_1.95fr] gap-2.5'}>
          <div className="flex items-center gap-1.5">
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
                <div className={`${inputBaseClass} text-center tabular-nums`}>
                  {data.familyMembersCount}
                </div>
              )}
            </div>
          </div>
          <div />
        </div>
      </div>

      {/* ==================== SECTION 2: ئاستی خوێندن ==================== */}
      <SectionRibbon title="ئاستی خوێندن" />

      <div className="space-y-2">
        {/* Row 1: University/Institute + College */}
        <div className={forcePaperLayout ? 'grid grid-cols-[1.35fr_1fr] gap-3' : 'grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-3'}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>زانکۆ/پەیمانگە:</label>
            <div className={boxClass('universityInstitute')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.universityInstitute}
                  maxLength={FIELD_MAX_LENGTHS.universityInstitute}
                  onChange={(e) => handleField('universityInstitute', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.universityInstitute}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>کۆلێژ:</label>
            <div className={boxClass('college')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.college}
                  maxLength={FIELD_MAX_LENGTHS.college}
                  onChange={(e) => handleField('college', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.college}</div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Department + Stage + School */}
        <div className={grid3EduClass}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>بەش:</label>
            <div className={boxClass('department')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.department}
                  maxLength={FIELD_MAX_LENGTHS.department}
                  onChange={(e) => handleField('department', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.department}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>قۆناغ:</label>
            <div className={boxClass('stage')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.stage}
                  maxLength={FIELD_MAX_LENGTHS.stage}
                  onChange={(e) => handleField('stage', e.target.value)}
                  className={`${inputBaseClass} text-center`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center`}>{data.stage}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>قوتابخانە:</label>
            <div className={boxClass('school')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.school}
                  maxLength={FIELD_MAX_LENGTHS.school}
                  onChange={(e) => handleField('school', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.school}</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== SECTION 3: زانیاری نیشتەجێبوون ==================== */}
      <SectionRibbon title="زانیاری نیشتەجێبوون" />

      <div className={grid4Class}>
        <div className="flex items-center gap-1.5">
          <label className={labelClass}>شار:</label>
          <div className={boxClass('city')}>
            {isEdit ? (
              <input
                type="text"
                value={data.city}
                maxLength={FIELD_MAX_LENGTHS.city}
                onChange={(e) => handleField('city', e.target.value)}
                className={inputBaseClass}
              />
            ) : (
              <div className={inputBaseClass}>{data.city}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <label className={labelClass}>قەزا:</label>
          <div className={boxClass('district')}>
            {isEdit ? (
              <input
                type="text"
                value={data.district}
                maxLength={FIELD_MAX_LENGTHS.district}
                onChange={(e) => handleField('district', e.target.value)}
                className={inputBaseClass}
              />
            ) : (
              <div className={inputBaseClass}>{data.district}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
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

        <div className="flex items-center gap-1.5">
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

      <div className="space-y-2">
        {/* Row 1: Secretariat Office (locked on public form per paper text) + Branch */}
        <div className={grid2Class}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>مەکتەبی سکرتاریەت:</label>
            <div className={boxClass('secretariatOffice')}>
              {isEdit ? (
                <input
                  type="text"
                  value=""
                  disabled
                  readOnly
                  placeholder="ئەم خانەیە پڕ مەکەوە"
                  className={`${inputBaseClass} text-center cursor-not-allowed placeholder:text-[#6B7280]`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center`}>
                  {data.secretariatOffice || (
                    <span className="text-[#8E95A0]">ئەم خانەیە پڕ مەکەوە</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>لق:</label>
            <div className={boxClass('branch')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.branch}
                  maxLength={FIELD_MAX_LENGTHS.branch}
                  onChange={(e) => handleField('branch', e.target.value)}
                  placeholder="ناوی لق بنووسە"
                  className={`${inputBaseClass} text-center`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center`}>{data.branch}</div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Area + Representative Committee */}
        <div className={grid2Class}>
          <div className="flex items-center gap-1.5">
            <label className={labelClass}>ناوچە:</label>
            <div className={boxClass('area')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.area}
                  maxLength={FIELD_MAX_LENGTHS.area}
                  onChange={(e) => handleField('area', e.target.value)}
                  placeholder="ناوی ناوچە"
                  className={`${inputBaseClass} text-center`}
                />
              ) : (
                <div className={`${inputBaseClass} text-center`}>{data.area}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className={labelClass}>لیژنەی نوێنەرایەتی(گروپی چالاکی):</label>
            <div className={boxClass('representativeCommittee')}>
              {isEdit ? (
                <input
                  type="text"
                  value={data.representativeCommittee}
                  maxLength={FIELD_MAX_LENGTHS.representativeCommittee}
                  onChange={(e) => handleField('representativeCommittee', e.target.value)}
                  className={inputBaseClass}
                />
              ) : (
                <div className={inputBaseClass}>{data.representativeCommittee}</div>
              )}
            </div>
          </div>
        </div>

        {/* Row 3 & Row 4: Party Background + Voter Card (Exact 2-column stacked layout from paper) */}
        <div className={gridGeoBottomClass}>
          {/* Right stacked pair: Has party background + Has voter card */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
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
                  <div className={`${inputBaseClass} text-center`}>
                    {data.hasPartyBackground || <span className="text-[#9CA3AF]">بەڵێ / نەخێر</span>}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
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
                  <div className={`${inputBaseClass} text-center`}>
                    {data.hasVoterCard || <span className="text-[#9CA3AF]">بەڵێ / نەخێر</span>}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Left stacked pair: Party details & Party ID code matching exact paper alignment */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-[#1A1D21] leading-tight shrink-0">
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

            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-[#1A1D21] leading-tight shrink-0">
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

      <div className="space-y-2">
        {/* ID Photo Upload Box */}
        <div className="flex items-stretch gap-2">
          <label className={`${labelClass} pt-1.5 min-w-[82px]`}>وێنەی ناسنامە:</label>
          <div
            data-error-field={photoErrors.idPhotos ? 'true' : undefined}
            className={`paper-input-box flex-1 min-w-0 px-2.5 py-1.5 min-h-[40px] flex flex-col justify-center ${
              photoErrors.idPhotos ? 'ring-1 ring-red-600 border-red-600' : ''
            }`}
          >
            {isEdit && (
              <input
                ref={idInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleIdFileSelect}
                className="hidden"
              />
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[#4B5563] leading-relaxed">
                تکایە وێنەی پشت و پێشی سەرجەم ناسنامەکانت لە یەک لاپەڕەدا باربکە (ئەپلۆد بکە)(یەک یان زیاتر)
              </span>
              {isEdit && (
                <div className="no-print flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCameraModalKind('id_card')}
                    disabled={compressingKind === 'id_card' || idPhotos.length >= 4}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#A97250] text-white border border-[#7D5034] hover:bg-[#915E3F] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    گرتن بە کامێرا
                  </button>
                  <button
                    type="button"
                    onClick={() => idInputRef.current?.click()}
                    disabled={compressingKind === 'id_card' || idPhotos.length >= 4}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#2B2F36] text-[#1A1D21] hover:bg-neutral-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {compressingKind === 'id_card'
                      ? 'چاوەڕوانبە...'
                      : `هەڵبژاردنی وێنە (${idPhotos.length}/4)`}
                  </button>
                </div>
              )}
            </div>

            {photoErrors.idPhotos && isEdit && (
              <p className="no-print mt-1 text-[11px] font-semibold text-red-700">
                {photoErrors.idPhotos}
              </p>
            )}

            {idPhotos.length > 0 && (
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {idPhotos.map((photo, idx) => (
                  <div
                    key={photo.id ?? `${photo.fileName}-${idx}`}
                    className="relative bg-white border border-neutral-400 p-0.5"
                  >
                    <img
                      src={photo.dataUrl}
                      alt={`وێنەی ناسنامە ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-[78px] object-cover"
                    />
                    {isEdit && onRemoveIdPhoto && (
                      <button
                        type="button"
                        onClick={() => onRemoveIdPhoto(idx)}
                        aria-label="سڕینەوەی وێنە"
                        className="no-print absolute top-1 left-1 w-5 h-5 bg-neutral-900/80 text-white flex items-center justify-center hover:bg-red-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Personal Photo Upload Box */}
        <div className="flex items-stretch gap-2">
          <label className={`${labelClass} pt-1.5 min-w-[82px]`}>وێنەی کەسی:</label>
          <div
            data-error-field={photoErrors.personalPhoto ? 'true' : undefined}
            className={`paper-input-box flex-1 min-w-0 px-2.5 py-1.5 min-h-[40px] flex flex-col justify-center ${
              photoErrors.personalPhoto ? 'ring-1 ring-red-600 border-red-600' : ''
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

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[#4B5563] leading-relaxed">
                تکایە وێنەیەکی کەسی ڕوون بە باکگراوندی سپییەوە باربکە (ئەپلۆد بکە) - دانانی وێنە بۆ خانمان(ڕەگەزی مێ) ئارەزوومەندانەیە.
              </span>
              {isEdit && (
                <div className="no-print flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCameraModalKind('personal_photo')}
                    disabled={compressingKind === 'personal_photo'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#A97250] text-white border border-[#7D5034] hover:bg-[#915E3F] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    گرتن بە کامێرا
                  </button>
                  <button
                    type="button"
                    onClick={() => personalInputRef.current?.click()}
                    disabled={compressingKind === 'personal_photo'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#2B2F36] text-[#1A1D21] hover:bg-neutral-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {compressingKind === 'personal_photo'
                      ? 'چاوەڕوانبە...'
                      : personalPhoto
                      ? 'گۆڕینی وێنە'
                      : 'هەڵبژاردنی وێنە'}
                  </button>
                </div>
              )}
            </div>

            {photoErrors.personalPhoto && isEdit && (
              <p className="no-print mt-1 text-[11px] font-semibold text-red-700">
                {photoErrors.personalPhoto}
              </p>
            )}

            {personalPhoto && (
              <div className="mt-2 flex items-center gap-2">
                <div className="relative bg-white border border-neutral-400 p-0.5 inline-block">
                  <img
                    src={personalPhoto.dataUrl}
                    alt="وێنەی کەسی"
                    referrerPolicy="no-referrer"
                    className="w-[74px] h-[90px] object-cover"
                  />
                  {isEdit && onSetPersonalPhoto && (
                    <button
                      type="button"
                      onClick={() => onSetPersonalPhoto(null)}
                      aria-label="سڕینەوەی وێنەی کەسی"
                      className="no-print absolute top-1 left-1 w-5 h-5 bg-neutral-900/80 text-white flex items-center justify-center hover:bg-red-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {uploadError && isEdit && (
          <p className="no-print text-xs font-medium text-red-700 pr-[90px]">{uploadError}</p>
        )}

        {/* Notes Box */}
        <div className="flex items-stretch gap-2">
          <label className={`${labelClass} pt-1.5 min-w-[82px]`}>تێبینی:</label>
          <div className="paper-input-box flex-1 min-w-0">
            {isEdit ? (
              <textarea
                rows={2}
                value={data.notes}
                maxLength={FIELD_MAX_LENGTHS.notes}
                onChange={(e) => handleField('notes', e.target.value)}
                className="w-full bg-transparent text-[#111827] text-[12px] font-medium px-2.5 py-1.5 focus:outline-none resize-y min-h-[48px]"
              />
            ) : (
              <div className="w-full text-[#111827] text-[12px] font-medium px-2.5 py-1.5 min-h-[48px] whitespace-pre-wrap">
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
