// js/baki.js: কাস্টমার বাকি খাতা, পরিশোধ ও রিটার্ন অ্যাডজাস্টমেন্ট
import { formatTaka, formatDateTime, parseTaka } from './format.js';
import { addCustomer, getAll, payBaki } from './db.js';
import { requirePermission } from './auth.js';
import { processReturn } from './billing.js';

const TYPES = {
  sale: 'বাকিতে বিক্রি',
  payment: 'বাকি পরিশোধ',
  return: 'রিটার্ন অ্যাডজাস্টমেন্ট'
};
let busy = false;

function readAmount(input) {
  const amount = parseTaka(input);
  if (!(amount > 0)) throw new Error('সঠিক টাকার পরিমাণ দিন');
  return amount;
}

export async function createCustomer(name, phone = '') {
  requirePermission('baki');
  const clean = String(name).trim();
  const mobile = String(phone).trim();
  const exists = (await getAll('customers')).some(c =>
    c.name.toLowerCase() === clean.toLowerCase() && c.phone === mobile);
  if (exists) throw new Error('এই কাস্টমার আগে থেকেই আছে');
  return addCustomer(clean, mobile);
}

export async function listCustomers(search = '') {
  requirePermission('baki');
  const q = search.trim().toLowerCase();
  return (await getAll('customers'))
    .filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q))
    .sort((a, b) => b.due - a.due);
}

export async function getStatement(customerId) {
  requirePermission('baki');
  const customer = (await getAll('customers')).find(c => c.id === customerId);
  if (!customer) throw new Error('কাস্টমার পাওয়া যায়নি');
  const entries = (await getAll('ledger'))
    .filter(e => e.customerId === customerId)
    .sort((a, b) => b.id - a.id)
    .map(e => ({
      date: formatDateTime(e.at),
      type: TYPES[e.type] || e.type,
      memoNo: e.ref,
      amount: formatTaka(Math.abs(e.amount)),
      previous: formatTaka(e.previous),
      due: formatTaka(e.due)
    }));
  return { customer, due: formatTaka(customer.due), entries };
}

// পুরো দোকানের মোট বকেয়া: শুধু Owner
export async function totalOutstanding() {
  requirePermission('reports');
  return (await getAll('customers')).reduce((sum, c) => sum + c.due, 0);
}

/* বাকি পরিশোধ: শুধু Cash */
export async function receivePayment({ customerId, amount, method = 'Cash' }) {
  requirePermission('bakiPayment');
  if (method !== 'Cash') throw new Error('বাকি শুধু Cash-এ পরিশোধ করা যাবে');
  if (busy) throw new Error('অপেক্ষা করুন');
  busy = true;
  try {
    const r = await payBaki({
      customerId, method, amount: readAmount(amount)
    });
    return {
      name: r.name,
      previous: formatTaka(r.previous),
      paid: formatTaka(-r.amount),
      remaining: formatTaka(r.due)
    };
  } finally {
    busy = false;
  }
}

/* রিটার্ন থেকে বাকি কমানো (মেমো যাচাই billing.js করে) */
export const adjustReturn = ({ memoNo, amount, customerId }) =>
  processReturn({
    memoNo, customerId, amount: readAmount(amount), mode: 'due'
  });
