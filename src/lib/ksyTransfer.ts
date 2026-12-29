import {
  STATUS_LABELS,
  type SubmissionAttachment,
  type SubmissionRecord,
} from '../types/form';

export const KSY_APPLICATION_URL = 'https://ksy.krd/application';

export interface KsyTransferPayload {
  __ksyTransferV1: true;
  fields: Record<string, string>;
  idPhotos: Array<{ fileName: string; mimeType: string; dataUrl: string }>;
  personalPhoto: { fileName: string; mimeType: string; dataUrl: string } | null;
}

export function buildKsyPayload(
  sub: SubmissionRecord,
  attachments: SubmissionAttachment[] = [],
  includePhotos = true
): KsyTransferPayload {
  const idPhotos = includePhotos
    ? attachments
        .filter((a) => a.kind === 'id_card' && a.dataUrl)
        .map((a, idx) => ({
          fileName: a.fileName || `id-card-${idx + 1}.jpg`,
          mimeType: a.mimeType || 'image/jpeg',
          dataUrl: a.dataUrl,
        }))
    : [];

  const personalAtt = includePhotos
    ? attachments.find((a) => a.kind === 'personal_photo' && a.dataUrl)
    : undefined;

  return {
    __ksyTransferV1: true,
    fields: {
      firstName: sub.firstName || '',
      fatherName: sub.fatherName || '',
      grandfatherName: sub.grandfatherName || '',
      greatGrandfatherName: sub.greatGrandfatherName || '',
      nationalIdNumber: sub.nationalIdNumber || '',
      birthDate: sub.birthDate || '',
      mobileNumber: sub.mobileNumber || '',
      gender: sub.gender || '',
      maritalStatus: sub.maritalStatus || '',
      familyMembersCount: sub.familyMembersCount || '',
      educationLevel: sub.educationLevel || '',
      diplomaDuration: sub.diplomaDuration || '',
      universityInstitute: sub.universityInstitute || '',
      college: sub.college || '',
      department: sub.department || '',
      stage: sub.stage || '',
      school: sub.school || '',
      city: sub.city || '',
      district: sub.district || '',
      subdistrict: sub.subdistrict || '',
      neighborhoodVillage: sub.neighborhoodVillage || '',
      branch: sub.branch || sub.headerBranch || '',
      area: sub.area || sub.headerArea || '',
      representativeCommittee: sub.representativeCommittee || sub.headerCommittee || '',
      hasPartyBackground: sub.hasPartyBackground || '',
      partyBackgroundDetails: sub.partyBackgroundDetails || '',
      hasVoterCard: sub.hasVoterCard || '',
      partyIdCode: sub.partyIdCode || '',
      notes: sub.notes || '',
    },
    idPhotos,
    personalPhoto: personalAtt
      ? {
          fileName: personalAtt.fileName || 'personal-photo.jpg',
          mimeType: personalAtt.mimeType || 'image/jpeg',
          dataUrl: personalAtt.dataUrl,
        }
      : null,
  };
}

export function getQuickCopyFields(sub: SubmissionRecord): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [
    { label: 'ناوی خۆت', value: sub.firstName },
    { label: 'ناوی باوک', value: sub.fatherName },
    { label: 'ناوی باپیر', value: sub.grandfatherName },
    { label: 'ناوی باوکی باپیر', value: sub.greatGrandfatherName },
    { label: 'ژمارەی کارتی نیشتمانی', value: sub.nationalIdNumber },
    { label: 'ڕێکەوتی لەدایکبوون', value: sub.birthDate },
    { label: 'ژ.مۆبایل', value: sub.mobileNumber },
    { label: 'ڕەگەز', value: sub.gender },
    { label: 'دۆخی هاوسەرگیری', value: sub.maritalStatus },
    { label: 'ژ.ئەندامانی خێزان', value: sub.familyMembersCount },
    { label: 'ئاستی خوێندن', value: sub.educationLevel },
    { label: 'ماوەی بەرنامە (ساڵ)', value: sub.diplomaDuration ? `${sub.diplomaDuration} ساڵ` : '' },
    { label: 'زانکۆ/پەیمانگە', value: sub.universityInstitute },
    { label: 'کۆلێژ', value: sub.college },
    { label: 'بەش', value: sub.department },
    { label: 'قۆناغ', value: sub.stage },
    { label: 'قوتابخانە', value: sub.school },
    { label: 'شار', value: sub.city },
    { label: 'قەزا', value: sub.district },
    { label: 'ناحیە', value: sub.subdistrict },
    { label: 'گەڕەک/گوند', value: sub.neighborhoodVillage },
    { label: 'لق', value: sub.branch || sub.headerBranch },
    { label: 'ناوچە', value: sub.area || sub.headerArea },
    { label: 'لیژنەی نوێنەرایەتی', value: sub.representativeCommittee || sub.headerCommittee },
    { label: 'پاشخانەی حیزبی هەیە', value: sub.hasPartyBackground },
    { label: 'کام لایەن', value: sub.partyBackgroundDetails },
    { label: 'کارتی دەنگدانت هەیە', value: sub.hasVoterCard },
    { label: 'کۆدی ناسنامەی حیزب', value: sub.partyIdCode },
    { label: 'تێبینی', value: sub.notes },
  ];
  return rows.filter((r) => r.value && r.value.trim().length > 0);
}

/**
 * Generates a self-contained browser bookmarklet that runs on https://ksy.krd/application.
 * It reads the copied form JSON from the clipboard and intelligently fills all matching
 * inputs, selects, radios, textareas, and file upload inputs via DataTransfer.
 */
export function buildKsyBookmarkletCode(): string {
  const runner = `(async function(){
  function toast(msg,ok){
    var old=document.getElementById('__ksy_af_toast');if(old)old.remove();
    var d=document.createElement('div');d.id='__ksy_af_toast';d.dir='rtl';
    d.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;max-width:380px;padding:12px 16px;border-radius:8px;font:600 13px/1.6 Tahoma,Arial,sans-serif;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.22);background:'+(ok?'#047857':'#b91c1c');
    d.textContent=msg;document.body.appendChild(d);setTimeout(function(){d.remove();},6500);
  }
  var raw='';
  try{raw=await navigator.clipboard.readText();}catch(e){}
  if(!raw||raw.indexOf('__ksyTransferV1')===-1){
    raw=window.prompt('کۆدی فۆرمەکە لێرە Paste بکە (Ctrl+V):','')||'';
  }
  var payload=null;
  try{payload=JSON.parse(raw);}catch(e){}
  if(!payload||!payload.__ksyTransferV1){
    toast('هیچ زانیارییەکی فۆرم لە کڵیپبۆرد نەدۆزرایەوە. سەرەتا لە داشبۆرد کلیک لە «گواستنەوە بۆ ksy.krd» بکە.',false);
    return;
  }
  function norm(s){
    return String(s||'').toLowerCase()
      .replace(/[\\u064b-\\u065f\\u0670\\u0640]/g,'')
      .replace(/[يیێ]/g,'ی').replace(/[كک]/g,'ک').replace(/[ةهە]/g,'ه')
      .replace(/[أإآ]/g,'ا').replace(/[ڕر]/g,'ر').replace(/[ڵل]/g,'ل')
      .replace(/[ۆوؤ]/g,'و').replace(/[^a-z0-9\\u0600-\\u06ff]+/g,'');
  }
  function getLabelText(el){
    var parts=[];
    if(el.id){try{var lf=document.querySelector('label[for="'+CSS.escape(el.id)+'"]');if(lf)parts.push(lf.textContent);}catch(e){}}
    var cl=el.closest('label');if(cl)parts.push(cl.textContent);
    var p=el.parentElement;
    for(var d=0;d<3&&p;d++){
      var lbs=p.querySelectorAll(':scope > label, :scope > span, :scope > p, :scope > div > label');
      for(var i=0;i<lbs.length;i++){if(!lbs[i].contains(el)&&lbs[i].textContent.length<120)parts.push(lbs[i].textContent);}
      if(el.previousElementSibling&&el.previousElementSibling.textContent.length<120)parts.push(el.previousElementSibling.textContent);
      p=p.parentElement;
    }
    parts.push(el.getAttribute('placeholder')||'',el.getAttribute('aria-label')||'',el.name||'',el.id||'');
    return norm(parts.join(' '));
  }
  function setNativeVal(el,val){
    var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;
    var desc=Object.getOwnPropertyDescriptor(proto,'value');
    if(desc&&desc.set)desc.set.call(el,val);else el.value=val;
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
    el.dispatchEvent(new Event('blur',{bubbles:true}));
  }
  function toIsoDate(s){
    var m=String(s||'').trim().match(/^(\\d{1,2})[\\/\\-\\.](\\d{1,2})[\\/\\-\\.](\\d{4})$/);
    if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    var m2=String(s||'').trim().match(/^(\\d{4})[\\/\\-\\.](\\d{1,2})[\\/\\-\\.](\\d{1,2})$/);
    if(m2)return m2[1]+'-'+m2[2].padStart(2,'0')+'-'+m2[3].padStart(2,'0');
    return s;
  }
  var syns={
    'نیر':['نیر','ذکر','male','m'],
    'می':['می','انثی','female','f'],
    'بلی':['بلی','نعم','yes','true','1'],
    'نخیر':['نخیر','لا','no','false','0'],
    'سلت':['سلت','اعزب','single','unmarried'],
    'خیزاندار':['خیزاندار','متزوج','married']
  };
  function matchOptionVal(want,text,val){
    var nw=norm(want),nt=norm(text),nv=norm(val);
    if(!nw)return false;
    if(nt===nw||nv===nw||nt.indexOf(nw)>-1||nv.indexOf(nw)>-1)return true;
    var list=syns[nw]||[];
    for(var i=0;i<list.length;i++){if(nt.indexOf(list[i])>-1||nv===list[i])return true;}
    return false;
  }
  var rules=[
    ['greatGrandfatherName',['باوکیباپیر','چوارهم','greatgrandfather','fourthname','fourth']],
    ['grandfatherName',['باپیر','سییهم','grandfather','thirdname','third']],
    ['fatherName',['باوک','دووهم','fathername','father','secondname']],
    ['firstName',['ناویخوت','ناویسیانی','ناوییهکهم','firstname','first_name','fullname','ناو']],
    ['nationalIdNumber',['کارتینیشتمانی','البطاقهالوطنیه','نیشتمانی','nationalid','national_id','nid']],
    ['birthDate',['لدایکبوون','لهدایکبوون','تاریخالمیلاد','daymonthyear','birthdate','birth_date','dob','birthday']],
    ['familyMembersCount',['هندامانیخیزان','ئندامانیخیزان','خیزان','familymembers','family_members','familycount','family']],
    ['mobileNumber',['موبایل','تلفون','mobile','phone','tel']],
    ['gender',['رهگز','رگز','الجنس','gender','sex']],
    ['maritalStatus',['هاوسهرگیری','هاوسرگیری','خیزانداری','الحالهالاجتماعیه','marital','status']],
    ['universityInstitute',['زانکو','پیمانگه','پهیمانگه','جامعه','university','institute']],
    ['college',['کولیژ','کلیه','college','faculty']],
    ['department',['بش','بهش','قسم','department','dept']],
    ['stage',['قوناغ','مرحله','stage','grade','level']],
    ['school',['قوتابخانه','مدرسه','school']],
    ['neighborhoodVillage',['گرک','گهرک','گوند','محله','قریه','neighborhood','village','quarter','address']],
    ['subdistrict',['ناحیه','subdistrict','nahiya']],
    ['district',['قزا','قهزا','district','qaza']],
    ['city',['شار','محافظه','city','province','governorate']],
    ['representativeCommittee',['نوینرایهتی','نوینرایتی','گروپیچالاکی','لیژنه','committee','group','activity']],
    ['partyIdCode',['کودیناسنامه','کودیحیزب','ناسنامهیحیزب','partycode','party_id','partyid']],
    ['partyBackgroundDetails',['کاملین','کاملایهن','کاملاین','اگرپاشخانه','ئگرپاشخانه','partydetails','party_name','partyname']],
    ['hasPartyBackground',['پاشخانهیحیزبی','پاشخانحیزبی','حیزبیههیه','partybackground','hasparty','party_background']],
    ['hasVoterCard',['کارتیدنگدان','دنگدان','الناخب','votercard','voter_card','voter']],
    ['branch',['لق','لقی','فرع','branch']],
    ['area',['ناوچه','محلیه','area','zone','region']],
    ['notes',['تیبینی','ملاحظات','notes','note','comment']]
  ];
  var f=payload.fields||{};
  var filled=0,usedKeys={};
  var els=Array.from(document.querySelectorAll('input,select,textarea')).filter(function(el){
    if(el.disabled||el.readOnly)return false;
    var t=(el.type||'').toLowerCase();
    return t!=='hidden'&&t!=='submit'&&t!=='button'&&t!=='reset'&&t!=='file';
  });
  for(var i=0;i<els.length;i++){
    var el=els[i];
    var lbl=getLabelText(el);
    if(!lbl)continue;
    if(lbl.indexOf('سکرتاریهت')>-1||lbl.indexOf('سکرتاریت')>-1)continue;
    var matchedKey=null;
    for(var r=0;r<rules.length;r++){
      var key=rules[r][0],kws=rules[r][1];
      if(!f[key])continue;
      if(el.type!=='radio'&&usedKeys[key])continue;
      for(var k=0;k<kws.length;k++){
        if(lbl.indexOf(norm(kws[k]))>-1){matchedKey=key;break;}
      }
      if(matchedKey)break;
    }
    if(!matchedKey)continue;
    var val=f[matchedKey];
    var tag=el.tagName;
    var type=(el.type||'').toLowerCase();
    if(tag==='SELECT'){
      var opts=Array.from(el.options||[]);
      var chosen=opts.find(function(o){return o.value&&matchOptionVal(val,o.textContent,o.value);});
      if(chosen){setNativeVal(el,chosen.value);usedKeys[matchedKey]=true;filled++;}
    }else if(type==='radio'){
      var rLbl=el.closest('label')?el.closest('label').textContent:(el.nextSibling?el.nextSibling.textContent:'');
      if(matchOptionVal(val,rLbl,el.value)){el.click();el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));usedKeys[matchedKey]=true;filled++;}
    }else{
      setNativeVal(el,type==='date'?toIsoDate(val):val);
      usedKeys[matchedKey]=true;filled++;
    }
  }
  var fileInputs=Array.from(document.querySelectorAll('input[type="file"]')).filter(function(el){return !el.disabled;});
  var photoCount=0;
  async function attachFiles(inp,items){
    if(!inp||!items||!items.length)return 0;
    try{
      var dt=new DataTransfer();
      for(var j=0;j<items.length;j++){
        var res=await fetch(items[j].dataUrl);
        var blob=await res.blob();
        dt.items.add(new File([blob],items[j].fileName||'photo.jpg',{type:items[j].mimeType||'image/jpeg'}));
        if(!inp.multiple)break;
      }
      inp.files=dt.files;
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      return dt.files.length;
    }catch(e){return 0;}
  }
  var idInput=null,personalInput=null;
  for(var fi=0;fi<fileInputs.length;fi++){
    var fl=getLabelText(fileInputs[fi]);
    if(!personalInput&&(fl.indexOf(norm('کەسی'))>-1||fl.indexOf('personal')>-1||fl.indexOf(norm('شخصی'))>-1)){personalInput=fileInputs[fi];}
    else if(!idInput&&(fl.indexOf(norm('ناسنامە'))>-1||fl.indexOf('id')>-1||fileInputs[fi].multiple)){idInput=fileInputs[fi];}
  }
  if(!idInput&&fileInputs[0]&&fileInputs[0]!==personalInput)idInput=fileInputs[0];
  if(!personalInput&&fileInputs[1]&&fileInputs[1]!==idInput)personalInput=fileInputs[1];
  if(idInput&&payload.idPhotos&&payload.idPhotos.length){photoCount+=await attachFiles(idInput,payload.idPhotos);}
  if(personalInput&&payload.personalPhoto){photoCount+=await attachFiles(personalInput,[payload.personalPhoto]);}
  toast('بە سەرکەوتوویی '+filled+' خانە و '+photoCount+' وێنە پڕکرانەوە. تکایە زانیارییەکان بپشکنە و فۆرمەکە بنێرە.',filled>0||photoCount>0);
})();`;

  return 'javascript:' + runner.replace(/\n\s*/g, '');
}

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  let s = String(val ?? '');
  // Neutralize Excel formula injection if a cell starts with =, +, -, @, tab, or CR
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportSubmissionsToExcelCsv(
  submissions: SubmissionRecord[],
  filename: string
): void {
  if (submissions.length === 0) return;

  const headers = [
    'کۆدی فۆرم',
    'دۆخ',
    'بەرواری ناردن',
    'ناوی خۆت',
    'ناوی باوک',
    'ناوی باپیر',
    'ناوی باوکی باپیر',
    'ژمارەی کارتی نیشتمانی',
    'ڕێکەوتی لەدایکبوون',
    'ژ.مۆبایل',
    'ڕەگەز',
    'دۆخی هاوسەرگیری',
    'ژ.ئەندامانی خێزان',
    'ئاستی خوێندن',
    'ماوەی بەرنامە (ساڵ)',
    'زانکۆ/پەیمانگە',
    'کۆلێژ',
    'بەش',
    'قۆناغ',
    'قوتابخانە',
    'شار',
    'قەزا',
    'ناحیە',
    'گەڕەک/گوند',
    'مەکتەبی سکرتاریەت',
    'لق',
    'ناوچە',
    'لیژنەی نوێنەرایەتی(گروپی چالاکی)',
    'پاشخانەی حیزبی هەیە',
    'پاشخانەی حیزبی (کام لایەن)',
    'کارتی دەنگدانت هەیە',
    'کۆدی ناسنامەی حیزب',
    'ژمارەی وێنەی ناسنامە',
    'وێنەی کەسی هەیە',
    'تێبینی',
  ];

  const rows = submissions.map((s) => {
    const dateStr =
      s.createdAt && typeof s.createdAt.toDate === 'function'
        ? s.createdAt.toDate().toISOString().slice(0, 10)
        : '';
    return [
      s.id,
      STATUS_LABELS[s.status] || s.status,
      dateStr,
      s.firstName,
      s.fatherName,
      s.grandfatherName,
      s.greatGrandfatherName,
      s.nationalIdNumber,
      s.birthDate,
      s.mobileNumber,
      s.gender,
      s.maritalStatus,
      s.familyMembersCount,
      s.educationLevel,
      s.diplomaDuration ? `${s.diplomaDuration} ساڵ` : '',
      s.universityInstitute,
      s.college,
      s.department,
      s.stage,
      s.school,
      s.city,
      s.district,
      s.subdistrict,
      s.neighborhoodVillage,
      s.secretariatOffice,
      s.branch || s.headerBranch,
      s.area || s.headerArea,
      s.representativeCommittee || s.headerCommittee,
      s.hasPartyBackground,
      s.partyBackgroundDetails,
      s.hasVoterCard,
      s.partyIdCode,
      s.idPhotoCount || 0,
      s.hasPersonalPhoto ? 'بەڵێ' : 'نەخێر',
      s.notes,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // UTF-8 BOM ensures Kurdish Sorani opens cleanly in Microsoft Excel
  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
