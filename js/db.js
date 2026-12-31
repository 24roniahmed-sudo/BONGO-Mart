// js/db.js: IndexedDB স্টোরেজ, ব্যাকআপ ও রিস্টোর
import { formatMemo, roundTaka } from './format.js';

const DB_NAME = 'bongo-mart';
const DB_VERSION = 1;
const STORES = {
  products: { keyPath: 'id' },   // প্যাকেট ও ওপেন-ওয়েট (type দিয়ে আলাদা)
  customers: { keyPath: 'id' },
  ledger: { keyPath: 'id', autoIncrement: true },
  sales: { keyPath: 'no' },      // মেমো
  returns: { keyPath: 'id', autoIncrement: true },
  meta: { keyPath: 'key' }       // মেমো ক্রমিক ও সেটিংস
};

let dbPromise;
function openDB() {
  dbPromise ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      for (const [name, options] of Object.entries(STORES)) {
        if (!r.result.objectStoreNames.contains(name)) {
          r.result.createObjectStore(name, options);
        }
      }
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); dbPromise = null; };
      resolve(r.result);
    };
    r.onerror = () => { dbPromise = null; reject(r.error); };
  });
  return dbPromise;
}

const req = r => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

// সব কাজ একসাথে সেভ হবে, নয়তো কিছুই হবে না
async function run(stores, mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result, failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error);
    (async () => {
      try { result = await work(name => tx.objectStore(name)); }
      catch (e) {
        failure = e;
        try { tx.abort(); } catch { reject(e); }
      }
    })();
  });
}

function requireOwner(role) {
  if (role !== 'owner') throw new Error('শুধু Owner এটি করতে পারবেন');
}
function positive(amount) {
  const n = roundTaka(amount);
  if (n <= 0) throw new Error('টাকার পরিমাণ ০-এর বেশি হতে হবে');
  return n;
}

export const getAll = store =>
  run([store], 'readonly', s => req(s(store).getAll()));

/* পণ্য */
export function saveProduct(role, product) {
  requireOwner(role);
  const item = {
    ...product,
    id: product.id || crypto.randomUUID(),
    type: product.type === 'open' ? 'open' : 'packaged',
    price: positive(product.price),
    discount: Math.min(90, Math.max(0, Number(product.discount) || 0))
  };
  return run(['products'], 'readwrite', async s => {
    await req(s('products').put(item));
    return item;
  });
}
export function deleteProduct(role, id) {
  requireOwner(role);
  return run(['products'], 'readwrite', s => req(s('products').delete(id)));
}

/* কাস্টমার */
export function addCustomer(name, phone = '') {
  const customer = { id: crypto.randomUUID(), name: name.trim(), phone, due: 0 };
  if (!customer.name) throw new Error('কাস্টমারের নাম দিন');
  return run(['customers'], 'readwrite', async s => {
    await req(s('customers').add(customer));
    return customer;
  });
}

async function changeDue(s, customerId, delta, type, ref = '') {
  const customer = await req(s('customers').get(customerId));
  if (!customer) throw new Error('কাস্টমার পাওয়া যায়নি');
  const previous = customer.due;
  const due = previous + delta;
  if (due < 0) throw new Error('বাকির চেয়ে বেশি দেওয়া যাবে না');
  await req(s('customers').put({ ...customer, due }));
  await req(s('ledger').add({
    customerId, type, ref, amount: delta, previous, due, at: Date.now()
  }));
  return { customerId, name: customer.name, previous, amount: delta, due };
}

/* বিক্রি ও মেমো */
export function saveSale({ counter, lines, method, customerId }) {
  if (!lines?.length) throw new Error('কার্ট খালি');
  const total = lines.reduce((sum, l) => sum + positive(l.total), 0);
  return run(['meta', 'sales', 'customers', 'ledger'], 'readwrite', async s => {
    const key = `seq-${counter}`;
    const seq = ((await req(s('meta').get(key)))?.value || 0) + 1;
    const no = formatMemo(counter, seq);
    const baki = method === 'Baki'
      ? await changeDue(s, customerId, total, 'sale', no)
      : null;
    const sale = { no, counter, lines, method, total, baki, at: Date.now() };
    await req(s('meta').put({ key, value: seq }));
    await req(s('sales').add(sale));
    return sale;
  });
}

/* বাকি পরিশোধ: শুধু Cash */
export function payBaki({ customerId, amount, method }) {
  if (method !== 'Cash') throw new Error('বাকি শুধু Cash-এ পরিশোধ করা যাবে');
  const paid = positive(amount);
  return run(['customers', 'ledger'], 'readwrite',
    s => changeDue(s, customerId, -paid, 'payment'));
}

/* রিটার্ন: mode = 'cash' বা 'due' */
export function saveReturn({ amount, mode, customerId = null, memoNo = '' }) {
  if (!['cash', 'due'].includes(mode)) throw new Error('রিটার্নের ধরন ভুল');
  const value = positive(amount);
  return run(['returns', 'customers', 'ledger'], 'readwrite', async s => {
    if (mode === 'due') {
      await changeDue(s, customerId, -value, 'return', memoNo);
    }
    const record = { amount: value, mode, customerId, memoNo, at: Date.now() };
    record.id = await req(s('returns').add(record));
    return record;
  });
}

/* সেটিংস: শপ, লোগো, Manager তালিকা */
export const getSetting = async key => (await run(['meta'], 'readonly',
  s => req(s('meta').get(`set-${key}`))))?.value;

export function saveSetting(role, key, value) {
  requireOwner(role);
  return run(['meta'], 'readwrite',
    s => req(s('meta').put({ key: `set-${key}`, value })));
}

/* ব্যাকআপ ও রিস্টোর */
export async function exportBackup(role) {
  requireOwner(role);
  const names = Object.keys(STORES);
  const data = await run(names, 'readonly', async s => {
    const rows = await Promise.all(names.map(n => req(s(n).getAll())));
    return Object.fromEntries(names.map((n, i) => [n, rows[i]]));
  });
  return new Blob(
    [JSON.stringify({ app: DB_NAME, version: DB_VERSION, data })],
    { type: 'application/json' }
  );
}

export async function importBackup(role, file) {
  requireOwner(role);
  const backup = JSON.parse(await file.text());
  const names = Object.keys(STORES);
  if (backup.app !== DB_NAME || backup.version !== DB_VERSION ||
      !names.every(n => Array.isArray(backup.data?.[n]))) {
    throw new Error('এটি সঠিক BONGO Mart ব্যাকআপ ফাইল নয়');
  }
  await run(names, 'readwrite', async s => {
    // পুরনো ব্যাকআপ দিলেও মেমো নম্বর যেন আবার ব্যবহার না হয়
    const current = await Promise.all(
      [1, 2].map(c => req(s('meta').get(`seq-${c}`))));
    for (const name of names) {
      await req(s(name).clear());
      for (const row of backup.data[name]) await req(s(name).put(row));
    }
    for (const old of current.filter(Boolean)) {
      const restored = await req(s('meta').get(old.key));
      if (!restored || restored.value < old.value) {
        await req(s('meta').put(old));
      }
    }
  });
}

// ব্রাউজারকে ডেটা স্থায়ীভাবে রাখতে অনুরোধ
export const requestPersistence = async () =>
  (await navigator.storage?.persist?.()) ?? false;
