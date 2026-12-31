// js/billing.js: কার্ট, চেকআউট, রিটার্ন ও "বিবরণ" রসিদ
import {
  roundTaka, formatTaka, formatQty, formatDateTime, formatCounter
} from './format.js';
import { saveSale, saveReturn, getAll, getSetting } from './db.js';
import { requirePermission } from './auth.js';

export const PAYMENT_OPTIONS = {
  Cash: [],
  MFS: ['bKash', 'Nagad', 'Rocket', 'Upay'],
  Bank: ['BRAC', 'Agrani', 'Krishi', 'Pubali', 'Sonali',
    'City Bank', 'Bank Asia'],
  'Credit Card': [],
  Baki: []
};
export const DISABLED_METHODS = ['Credit Card'];

let counter = 1;
let cart = [];
let busy = false;

export const getCounter = () => counter;
export function setCounter(value) {
  if (![1, 2].includes(value)) throw new RangeError('কাউন্টার ১ বা ২ দিন');
  if (cart.length) throw new Error('আগে চলতি বিল শেষ করুন');
  counter = value;
}

/* কার্ট */
export const unitPrice = p =>
  roundTaka(p.price * (1 - (p.discount || 0) / 100));

export const getCart = () => cart.map(line => ({ ...line }));
export const cartTotal = () => cart.reduce((sum, l) => sum + l.total, 0);
export const clearCart = () => { cart = []; };
export const removeLine = index => { cart.splice(index, 1); };

// open আইটেমের input: kg, gm, pcs অথবা amount (টাকা)
export function addItem(product, value = 1, input = product.unit || 'pcs') {
  requirePermission('billing');
  if (busy) throw new Error('বিল সেভ হচ্ছে, অপেক্ষা করুন');
  const n = Number(value);
  const price = unitPrice(product);
  if (!(n > 0) || !(price > 0)) throw new Error('সঠিক পরিমাণ ও দাম দিন');

  const unit = product.type === 'open' ? product.unit || 'kg' : 'pcs';
  const allowed = unit === 'kg' ? ['kg', 'gm', 'amount'] : ['pcs', 'amount'];
  if (!allowed.includes(input)) throw new Error('ভুল একক');
  if (input === 'amount' && product.type !== 'open') {
    throw new Error('শুধু খোলা পণ্যে টাকা দিয়ে কেনা যাবে');
  }

  const qty = input === 'gm' ? n / 1000 : input === 'amount' ? n / price : n;
  if (unit === 'pcs' && !Number.isInteger(qty)) {
    throw new Error('পিস পূর্ণ সংখ্যা হতে হবে');
  }
  const total = roundTaka(input === 'amount' ? n : qty * price);
  if (total < 1) throw new Error('দাম ১ টাকার কম');

  const old = product.type !== 'open' &&
    cart.find(l => l.productId === product.id);
  if (old) {
    old.qty += qty;
    old.total = roundTaka(old.qty * old.price);
  } else {
    cart.push({
      productId: product.id, name: product.name, unit, qty, total, price,
      regularPrice: product.price, discount: product.discount || 0
    });
  }
}

export const findByBarcode = async code =>
  (await getAll('products')).find(p => p.barcode === String(code).trim());

/* চেকআউট */
export async function checkout({ method, provider = '', customerId }) {
  requirePermission(method === 'Baki' ? 'baki' : 'billing');
  if (!Object.hasOwn(PAYMENT_OPTIONS, method) ||
      DISABLED_METHODS.includes(method)) {
    throw new Error('এই পেমেন্ট পদ্ধতি চালু নেই');
  }
  const providers = PAYMENT_OPTIONS[method];
  if (providers.length && !providers.includes(provider)) {
    throw new Error('MFS বা ব্যাংক বেছে নিন');
  }
  if (method === 'Baki' && !customerId) throw new Error('কাস্টমার বেছে নিন');
  if (busy) throw new Error('বিল সেভ হচ্ছে');
  busy = true;
  try {
    const sale = await saveSale({
      counter, customerId, lines: getCart(),
      method: providers.length ? `${method}: ${provider}` : method
    });
    clearCart();
    return sale;
  } finally {
    busy = false;
  }
}

/* রিটার্ন: মেমো লাগবে, মেমোর মোটের বেশি ফেরত নয় */
export async function processReturn({ memoNo, amount, mode, customerId }) {
  requirePermission('return');
  if (busy) throw new Error('অপেক্ষা করুন');
  busy = true;
  try {
    const no = String(memoNo).trim().toUpperCase();
    const sale = (await getAll('sales')).find(s => s.no === no);
    if (!sale) throw new Error('মেমো পাওয়া যায়নি');

    const returned = (await getAll('returns'))
      .filter(r => r.memoNo === no)
      .reduce((sum, r) => sum + r.amount, 0);
    const value = roundTaka(amount);
    if (value < 1 || value > sale.total - returned) {
      throw new Error(`সর্বোচ্চ ফেরত ${formatTaka(sale.total - returned)}`);
    }
    if (sale.baki && mode !== 'due') {
      throw new Error('বাকির মেমোতে শুধু due adjustment হবে');
    }
    return await saveReturn({
      memoNo: no, amount: value, mode,
      customerId: sale.baki?.customerId || customerId
    });
  } finally {
    busy = false;
  }
}

/* রসিদ */
const esc = value => String(value ?? '').replace(/[&<>"']/g,
  c => `&#${c.charCodeAt(0)};`);
const row = (label, value) =>
  `<div class="row"><span>${label}</span><b>${value}</b></div>`;

async function isPng(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
  } catch {
    return false;
  }
}

async function logoSource() {
  const paths = [await getSetting('logo'), './logo.png', './1000045536.png'];
  for (const path of paths) {
    if (path && await isPng(path)) return path;
  }
  return '';
}

export async function renderReceipt(sale) {
  const shop = (await getSetting('shop')) || {};
  const logo = await logoSource();

  const lines = sale.lines.map(l => row(
    `${esc(l.name)}<small>${formatQty(l.qty, l.unit)} × ${formatTaka(l.price)}` +
    (l.discount
      ? ` (${l.discount}% ছাড়, আগে ${formatTaka(l.regularPrice)})`
      : '') +
    '</small>',
    formatTaka(l.total)
  )).join('');

  const baki = sale.baki
    ? row('ক্রেতা', esc(sale.baki.name)) +
      row('আগের বাকি', formatTaka(sale.baki.previous)) +
      row('আজকের বাকি', formatTaka(sale.total)) +
      row('মোট বাকি', formatTaka(sale.baki.due))
    : '';

  return `<div class="paper">
    ${logo ? `<img class="logo" src="${esc(logo)}" alt="লোগো">` : ''}
    <div class="c">
      <b>${esc(shop.name || 'BONGO Mart')}</b><br>
      ${esc(shop.address)}<br>${esc(shop.phone)}
      <h3>বিবরণ</h3>
    </div>
    ${row('মেমো: ' + esc(sale.no), formatCounter(sale.counter))}
    <small>${formatDateTime(sale.at)}</small>
    ${lines}
    ${row('সর্বমোট', formatTaka(sale.total))}
    ${row('পেমেন্ট', esc(sale.method))}
    ${baki}
    <p class="c">ধন্যবাদ, আবার আসবেন</p>
  </div>`;
}
