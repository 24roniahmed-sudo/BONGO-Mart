// js/auth.js: Owner ও Manager রোল, পিন এবং অনুমতি যাচাই
import { getSetting, saveSetting } from './db.js';

const PERMISSIONS = {
  manager: ['billing', 'baki', 'bakiPayment', 'return'],
  owner: ['billing', 'baki', 'bakiPayment', 'return', 'products',
    'discounts', 'paymentMethods', 'settings', 'reports', 'backup', 'managers']
};
const MAX_TRIES = 5;
const LOCK_MS = 60_000;
const IDLE_MS = 5 * 60_000;

let session = null; // শুধু মেমরিতে; রিলোড করলে আবার পিন লাগবে
let idleTimer;
let busy = false;
let onLock = () => {};

/* পিন হ্যাশ (HTTPS বা localhost লাগবে) */
const toHex = bytes =>
  [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 310_000,
    salt: new TextEncoder().encode(salt)
  }, key, 256);
  return toHex(new Uint8Array(bits));
}

async function makeSecret(pin) {
  if (!/^\d{6}$/.test(pin)) throw new Error('৬ সংখ্যার পিন দিন');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashPin(pin, salt) };
}

function cleanGmail(email) {
  const value = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@gmail\.com$/.test(value)) throw new Error('সঠিক Gmail দিন');
  return value;
}

const getOwner = () => getSetting('owner');
const getManagers = async () => (await getSetting('managers')) || [];

export const hasOwner = async () => Boolean(await getOwner());

/* প্রথমবার Owner সেটআপ */
export async function createOwner(email, pin) {
  if (await hasOwner()) throw new Error('Owner আগে থেকেই আছে');
  const value = String(email).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(value)) throw new Error('সঠিক ইমেইল দিন');
  await saveSetting('owner', 'owner', { email: value, ...await makeSecret(pin) });
}

/* লগইন */
export async function login(email, pin) {
  if (busy) throw new Error('অপেক্ষা করুন');
  busy = true;
  try {
    const id = String(email).trim().toLowerCase();
    const tries = (await getSetting('tries')) || { count: 0, until: 0 };
    if (Date.now() < tries.until) {
      throw new Error('অনেকবার ভুল হয়েছে, ১ মিনিট পরে চেষ্টা করুন');
    }
    const owner = await getOwner();
    const role = owner?.email === id ? 'owner' : 'manager';
    const user = role === 'owner'
      ? owner
      : (await getManagers()).find(m => m.email === id);

    if (!user || await hashPin(pin, user.salt) !== user.hash) {
      const count = tries.count + 1;
      await saveSetting('owner', 'tries', count >= MAX_TRIES
        ? { count: 0, until: Date.now() + LOCK_MS }
        : { count, until: 0 });
      throw new Error('ইমেইল বা পিন ভুল');
    }
    await saveSetting('owner', 'tries', { count: 0, until: 0 });
    session = { email: id, role };
    touch();
    return { ...session };
  } finally {
    busy = false;
  }
}

export function logout() {
  session = null;
  clearTimeout(idleTimer);
  onLock();
}

/* অ্যাক্সেস চেক */
export const currentRole = () => session?.role || null;
export const can = action =>
  Boolean(session && PERMISSIONS[session.role].includes(action));

export function requirePermission(action) {
  if (!can(action)) throw new Error('এই কাজের অনুমতি নেই');
  touch();
  return session.role;
}

/* Manager যোগ ও বাদ: শুধু Owner */
export async function addManager(email, pin) {
  const role = requirePermission('managers');
  const id = cleanGmail(email);
  if ((await getOwner()).email === id) throw new Error('এটি Owner-এর ইমেইল');
  const others = (await getManagers()).filter(m => m.email !== id);
  await saveSetting(role, 'managers',
    [...others, { email: id, ...await makeSecret(pin) }]);
}

export async function removeManager(email) {
  const role = requirePermission('managers');
  const id = String(email).trim().toLowerCase();
  await saveSetting(role, 'managers',
    (await getManagers()).filter(m => m.email !== id));
}

/* নিষ্ক্রিয় থাকলে অটো-লক */
function touch() {
  if (!session) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(logout, IDLE_MS);
}

export function initAutoLock(callback) {
  onLock = callback;
  ['pointerdown', 'keydown'].forEach(type =>
    document.addEventListener(type, touch, { passive: true }));
}
