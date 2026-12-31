// js/format.js: টাকা, বাংলা সংখ্যা, তারিখ ও মেমো নম্বর
const BN = '০১২৩৪৫৬৭৮৯';
const TIME_ZONE = 'Asia/Dhaka';

export const toBnDigits = value =>
  String(value).replace(/\d/g, d => BN[d]);

export const toEnDigits = value =>
  String(value).replace(/[০-৯]/g, d => BN.indexOf(d));

/* টাকা: সবসময় পূর্ণ টাকা, তাই .00 কখনো আসবে না */
export function roundTaka(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) throw new TypeError('Invalid amount: ' + amount);
  return Math.round(n) || 0; // -0 এড়ায়
}

export const formatTaka = amount =>
  `${roundTaka(amount).toLocaleString('en-IN')} টাকা`;

/* "১,২৫০ টাকা" বা "1250" থেকে সংখ্যা; ভুল হলে NaN */
export function parseTaka(text) {
  const clean = toEnDigits(text).replace(/টাকা|,|\s/g, '');
  return /^\d+(\.\d+)?$/.test(clean) ? roundTaka(clean) : NaN;
}

/* পরিমাণ: 2, 0.5, 1.25 (অপ্রয়োজনীয় শূন্য ছাড়া) */
export const formatQty = (qty, unit) =>
  `${toBnDigits(Number(Number(qty).toFixed(3)))} ${unit}`;

/* তারিখ ও সময় */
const dateFmt = new Intl.DateTimeFormat('bn-BD', {
  timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric'
});
const timeFmt = new Intl.DateTimeFormat('bn-BD', {
  timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit'
});

export const formatDate = (d = new Date()) => dateFmt.format(new Date(d));
export const formatTime = (d = new Date()) => timeFmt.format(new Date(d));
export const formatDateTime = (d = new Date()) =>
  `${formatDate(d)}, ${formatTime(d)}`;

/* মেমো: BM-C1-0001, BM-C2-0001 */
export function formatMemo(counter, sequence) {
  if (![1, 2].includes(counter)) throw new RangeError('Counter must be 1 or 2');
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new RangeError('Sequence must be a positive integer');
  }
  return `BM-C${counter}-${String(sequence).padStart(4, '0')}`;
}

export const formatCounter = counter => `কাউন্টার: ${toBnDigits(counter)}`;
