const DIGIT_NORMALIZE_MAP: Record<string, string> = {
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

/**
 * Normalizes a mobile number into canonical digit format so spaces, dashes,
 * Arabic/Kurdish numerals, and +964 / 00964 prefixes all map to the exact same key.
 */
export function normalizeMobileNumber(raw: string): string {
  const latin = (raw || '')
    .split('')
    .map((ch) => DIGIT_NORMALIZE_MAP[ch] ?? ch)
    .join('');

  let digits = latin.replace(/\D+/g, '');

  if (digits.startsWith('00964') && digits.length >= 15) {
    digits = '0' + digits.slice(5);
  } else if (digits.startsWith('964') && digits.length >= 13) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('7') && digits.length === 10) {
    digits = '0' + digits;
  }

  return digits;
}

/**
 * Sanitizes live user input/paste in the mobile number field:
 * converts Kurdish/Arabic numerals to 0-9, strips non-digits, normalizes pasted +964/00964,
 * and strictly caps the result at 11 digits.
 */
export function sanitizeMobileInput(raw: string): string {
  const latin = (raw || '')
    .split('')
    .map((ch) => DIGIT_NORMALIZE_MAP[ch] ?? ch)
    .join('');

  let digits = latin.replace(/\D+/g, '');

  if (digits.startsWith('00964') && digits.length > 11) {
    digits = '0' + digits.slice(5);
  } else if (digits.startsWith('964') && digits.length > 11) {
    digits = '0' + digits.slice(3);
  }

  return digits.slice(0, 11);
}

/**
 * Sanitizes live user input/paste in the National ID field:
 * converts Kurdish/Arabic numerals to 0-9, strips all non-digits,
 * and strictly caps the result at 12 digits.
 */
export function sanitizeNationalIdInput(raw: string): string {
  const latin = (raw || '')
    .split('')
    .map((ch) => DIGIT_NORMALIZE_MAP[ch] ?? ch)
    .join('');

  return latin.replace(/\D+/g, '').slice(0, 12);
}

/**
 * Pure-JS SHA-256 fallback in case crypto.subtle is unavailable in an older WebView.
 */
function sha256FallbackHex(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const maxWord = Math.pow(2, 32);
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const k: number[] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  const padded = ascii + '\x80';
  let paddedStr = padded;
  while (paddedStr.length % 64 !== 56) paddedStr += '\x00';

  for (let i = 0; i < paddedStr.length; i += 1) {
    const code = paddedStr.charCodeAt(i);
    words[i >> 2] = (words[i >> 2] || 0) | (code << (((3 - i) % 4) * 8));
  }
  words[words.length] = Math.floor(asciiBitLength / maxWord);
  words[words.length] = asciiBitLength & 0xffffffff;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i += 1) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i += 1) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  return hash.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * Returns a deterministic 64-char lowercase SHA-256 hex digest of the normalized mobile number.
 */
export async function hashMobileNumber(rawMobile: string): Promise<string> {
  const normalized = normalizeMobileNumber(rawMobile);
  const input = `ksy_mobile_v1:${normalized}`;

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall through to pure-JS implementation
    }
  }

  return sha256FallbackHex(input);
}
