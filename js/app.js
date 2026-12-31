// js/app.js: স্ক্রিন, নেভিগেশন ও সব মডিউলের সংযোগ
import * as A from './auth.js';
import * as B from './billing.js';
import * as K from './baki.js';
import * as D from './db.js';
import { formatTaka, formatQty, parseTaka } from './format.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g,
  c => `&#${c.charCodeAt(0)};`);
const input = (id, label, value = '', type = 'text') =>
  `<label>${label}<input id="${id}" type="${type}" value="${esc(value)}"></label>`;
const select = (id, list) => `<select id="${id}">${list.map(([v, t]) =>
  `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`;
const button = (id, text) => `<button id="${id}" class="p">${text}</button>`;
let locked = true;

/* সাধারণ সহায়ক */
function report(message) {
  if ($('#dlg').open) $('#msg').textContent = message;
  else alert(message);
}
const safe = fn => async e => {
  try { $('#msg').textContent = ''; await fn(e); }
  catch (err) { report(err.message); }
};
// কাজ চলার সময় বাটন বন্ধ থাকবে, তাই দুবার সেভ হবে না
const on = (id, fn) => {
  const el = $('#' + id);
  el.onclick = safe(async () => {
    el.disabled = true;
    try { await fn(); } finally { el.disabled = false; }
  });
};
function show(html) {
  $('#body').innerHTML = html;
  $('#msg').textContent = '';
  if (!$('#dlg').open) $('#dlg').showModal();
}

/* লোগো: সেভ করা লোগো, তারপর logo.png, তারপর রেফারেন্স */
async function isPng(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    const b = new Uint8Array(await res.arrayBuffer());
    return [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v);
  } catch { return false; }
}
async function loadLogo() {
  let img = $('#brand');
  if (!img) {
    img = document.createElement('img');
    img.id = 'brand';
    img.alt = '';
    img.style.cssText = 'width:36px;height:36px;object-fit:contain';
    $('header b').before(img);
  }
  img.hidden = true;
  const saved = await D.getSetting('logo');
  for (const src of [saved, './logo.png', './1000045536.png']) {
    if (src && await isPng(src)) {
      img.src = src;
      img.hidden = false;
      return;
    }
  }
}

/* লগইন ও লক */
function setLocked(value) {
  locked = value;
  for (const s of ['header', 'main', 'footer', '#x']) $(s).hidden = value;
}
async function lock() {
  setLocked(true);
  const owner = await A.hasOwner();
  show(`<h3>${owner ? 'লগইন' : 'Owner অ্যাকাউন্ট তৈরি করুন'}</h3>
    ${input('em', 'ইমেইল', '', 'email')}
    ${input('pin', '৬ সংখ্যার PIN', '', 'password')}
    ${button('go', 'ঢুকুন')}`);
  on('go', async () => {
    const email = $('#em').value, pin = $('#pin').value;
    if (!await A.hasOwner()) await A.createOwner(email, pin);
    await A.login(email, pin);
    setLocked(false);
    $('#dlg').close();
    await draw();
  });
}

/* বিলিং স্ক্রিন */
async function draw() {
  const products = await D.getAll('products');
  for (const n of [1, 2]) {
    $('#c' + n).className = B.getCounter() === n ? 'on' : '';
  }
  $('#items').innerHTML = products.map(p => `
    <button data-id="${esc(p.id)}">${esc(p.name)}<small>
    ${p.discount ? `<span class="tag">${p.discount}% ছাড়</span> <s>${formatTaka(p.price)}</s>` : ''}
    ${formatTaka(B.unitPrice(p))}${p.type === 'open' ? ' / ' + esc(p.unit) : ''}
    </small></button>`).join('') || '<small>মেনু থেকে পণ্য যোগ করুন।</small>';
  $('#cart').innerHTML = B.getCart().map((l, i) => `
    <div class="row"><span>${esc(l.name)}<small>${formatQty(l.qty, l.unit)}</small></span>
    <span>${formatTaka(l.total)} <button data-del="${i}">✕</button></span></div>`).join('');
  $('#pay').textContent = 'পেমেন্ট: ' + formatTaka(B.cartTotal());
  $('#pay').disabled = !B.getCart().length;
}

async function pick(p) {
  if (p.type !== 'open') {
    B.addItem(p);
    return draw();
  }
  const units = p.unit === 'pcs' ? ['pcs', 'amount'] : ['kg', 'gm', 'amount'];
  show(`<h3>${esc(p.name)}</h3>${input('qty', 'পরিমাণ', '', 'number')}
    ${select('unit', units.map(u => [u, u === 'amount' ? 'টাকা' : u]))}
    ${button('add', 'যোগ করুন')}`);
  on('add', async () => {
    B.addItem(p, $('#qty').value, $('#unit').value);
    $('#dlg').close();
    await draw();
  });
}

function switchCounter(n) {
  B.setCounter(n);
  localStorage.setItem('bongo-counter', n);
  return draw();
}

const customerOptions = async () => (await K.listCustomers())
  .map(c => [c.id, `${c.name}: ${formatTaka(c.due)}`]);

/* পেমেন্ট ও রসিদ */
async function payment() {
  const options = Object.entries(B.PAYMENT_OPTIONS)
    .filter(([m]) => !B.DISABLED_METHODS.includes(m))
    .flatMap(([m, list]) => list.length
      ? list.map(p => [`${m}|${p}`, `${m}: ${p}`])
      : [[m, m]]);
  const customers = await K.listCustomers();
  show(`<h3>${formatTaka(B.cartTotal())}</h3>${select('method', options)}
    <button disabled>Credit Card</button>
    <div id="bakiBox" hidden>
    ${select('who', customers.map(c => [c.id, c.name]))}
    ${input('newName', 'নতুন কাস্টমার')}
    <div class="row">আজকের বাকি<b>${formatTaka(B.cartTotal())}</b></div>
    <div class="row">মোট বাকি<b id="allDue"></b></div></div>
    ${button('done', 'বিল সেভ')}`);
  const update = () => {
    $('#bakiBox').hidden = $('#method').value !== 'Baki';
    const c = $('#newName').value.trim()
      ? null : customers.find(x => x.id === $('#who').value);
    $('#allDue').textContent = formatTaka((c?.due || 0) + B.cartTotal());
  };
  $('#method').onchange = $('#who').onchange = $('#newName').oninput = update;
  update();
  on('done', async () => {
    const [method, provider] = $('#method').value.split('|');
    let customerId = $('#who').value;
    const name = $('#newName').value.trim();
    if (method === 'Baki' && name) {
      customerId = (await K.createCustomer(name)).id;
    }
    const sale = await B.checkout({ method, provider, customerId });
    await draw();
    show(await B.renderReceipt(sale) +
      '<button id="print" class="p np">প্রিন্ট</button>');
    on('print', () => window.print());
  });
}

/* বাকি পরিশোধ ও খাতা */
async function bakiScreen(selected) {
  const customers = await K.listCustomers();
  if (!customers.length) return show('<p>কোনো বাকির কাস্টমার নেই।</p>');
  show(`<h3>বাকি পরিশোধ</h3>
    ${select('who', customers.map(c => [c.id, c.name]))}
    <div class="grid"><button class="on">Cash</button>
    <button disabled>MFS</button><button disabled>Bank</button>
    <button disabled>Credit Card</button></div>
    ${input('amt', 'পরিশোধ (টাকা)', '', 'number')}<div id="sum"></div>
    ${button('ok', 'Cash গ্রহণ')} <button id="book">খাতা দেখুন</button>`);
  if (selected) $('#who').value = selected;
  const update = () => {
    const due = customers.find(c => c.id === $('#who').value).due;
    const paid = parseTaka($('#amt').value) || 0;
    $('#sum').innerHTML = [['আগের বাকি', due], ['পরিশোধ', paid],
      ['বাকি রইল', Math.max(due - paid, 0)]].map(([label, value]) =>
      `<div class="row">${label}<b>${formatTaka(value)}</b></div>`).join('');
  };
  $('#who').onchange = $('#amt').oninput = update;
  update();
  on('ok', async () => {
    const id = $('#who').value;
    const r = await K.receivePayment({ customerId: id, amount: $('#amt').value });
    await bakiScreen(id);
    report(`পেলাম ${r.paid}, বাকি রইল ${r.remaining}`);
  });
  on('book', async () => {
    const s = await K.getStatement($('#who').value);
    show(`<h3>${esc(s.customer.name)}: ${s.due}</h3>${s.entries.map(e => `
      <div class="row"><span>${esc(e.type)}<small>${e.date} ${esc(e.memoNo)}</small></span>
      <b>${e.amount}</b></div>`).join('')}`);
  });
}

/* রিটার্ন */
async function returnScreen() {
  const customers = await customerOptions();
  show(`<h3>রিটার্ন</h3>${input('memo', 'মেমো নম্বর')}
    ${input('amt', 'ফেরতের টাকা', '', 'number')}
    ${select('mode', [['cash', 'Cash refund'], ['due', 'Due adjustment']])}
    <div id="whoBox" hidden><small>বাকির মেমো হলে মেমোর কাস্টমারই ধরা হবে</small>
    ${select('who', customers)}</div>${button('ok', 'সেভ')}`);
  $('#mode').onchange = () => { $('#whoBox').hidden = $('#mode').value !== 'due'; };
  on('ok', async () => {
    await B.processReturn({
      memoNo: $('#memo').value, amount: $('#amt').value,
      mode: $('#mode').value, customerId: $('#who').value
    });
    await returnScreen();
    report('রিটার্ন সেভ হয়েছে');
  });
}

/* পণ্য: শুধু Owner */
async function productScreen(p = {}) {
  A.requirePermission('products');
  const all = await D.getAll('products');
  show(`<h3>পণ্য</h3>${input('name', 'নাম', p.name)}
    ${input('price', 'দাম', p.price, 'number')}
    ${input('disc', 'ছাড় %', p.discount || 0, 'number')}
    ${input('bar', 'Barcode', p.barcode)}
    ${select('kind', [['packet', 'প্যাকেট'], ['kg', 'খোলা (kg)'], ['pcs', 'খোলা (pcs)']])}
    ${button('save', 'সেভ')} ${p.id ? '<button id="del">মুছুন</button>' : ''}
    ${all.map((x, i) => `<div class="row">${esc(x.name)}
    <button data-edit="${i}">Edit</button></div>`).join('')}`);
  $('#kind').value = p.type === 'open' ? p.unit : 'packet';
  document.querySelectorAll('[data-edit]').forEach(b => {
    b.onclick = safe(() => productScreen(all[b.dataset.edit]));
  });
  const refresh = async () => { await draw(); await productScreen(); };
  on('save', async () => {
    const role = A.requirePermission('products');
    const kind = $('#kind').value, name = $('#name').value.trim();
    const barcode = $('#bar').value.trim();
    if (!name) throw new Error('পণ্যের নাম দিন');
    if (barcode && all.some(x => x.barcode === barcode && x.id !== p.id)) {
      throw new Error('এই barcode অন্য পণ্যে আছে');
    }
    await D.saveProduct(role, {
      id: p.id, name, barcode,
      price: $('#price').value, discount: $('#disc').value,
      type: kind === 'packet' ? 'packaged' : 'open',
      unit: kind === 'packet' ? 'pcs' : kind
    });
    await refresh();
  });
  if (p.id) on('del', async () => {
    if (!confirm('পণ্যটি মুছবেন?')) return;
    await D.deleteProduct(A.requirePermission('products'), p.id);
    await refresh();
  });
}

/* সেটিংস ও ব্যাকআপ: শুধু Owner */
async function settings() {
  A.requirePermission('settings');
  const shop = (await D.getSetting('shop')) || {};
  const me = (await D.getSetting('profile')) || {};
  const managers = (await D.getSetting('managers')) || [];
  show(`<h3>সেটিংস</h3>
    <p>মোট বাকি: ${formatTaka(await K.totalOutstanding())}</p>
    ${input('on', 'Owner নাম', me.name)}
    ${input('dob', 'জন্মতারিখ', me.dob, 'date')}
    ${input('sn', 'দোকানের নাম', shop.name)}
    ${input('sa', 'ঠিকানা', shop.address)}
    ${input('sp', 'ফোন', shop.phone, 'tel')}
    <label>লোগো (PNG)<input id="logo" type="file" accept=".png"></label>
    ${button('save', 'সেভ')}
    <h3>Manager</h3>${managers.map((m, i) => `<div class="row">${esc(m.email)}
    <button data-rm="${i}">বাদ দিন</button></div>`).join('')}
    ${input('mg', 'Gmail', '', 'email')}${input('mp', 'PIN', '', 'password')}
    ${button('madd', 'Manager যোগ')}
    <h3>ব্যাকআপ</h3>${button('backup', 'ডাউনলোড')}
    <label>রিস্টোর<input id="restore" type="file" accept=".json"></label>`);
  on('save', async () => {
    const role = A.requirePermission('settings');
    const file = $('#logo').files[0];
    if (file) {
      const url = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(file);
      });
      if (!/\.png$/i.test(file.name) || file.size > 1e6 || !await isPng(url)) {
        throw new Error('1 MB-এর কম আসল PNG দিন');
      }
      await D.saveSetting(role, 'logo', url);
      await loadLogo();
    }
    await D.saveSetting(role, 'profile',
      { name: $('#on').value, dob: $('#dob').value });
    await D.saveSetting(role, 'shop',
      { name: $('#sn').value, address: $('#sa').value, phone: $('#sp').value });
    report('সেভ হয়েছে');
  });
  on('madd', async () => {
    await A.addManager($('#mg').value, $('#mp').value);
    await settings();
  });
  document.querySelectorAll('[data-rm]').forEach(b => {
    b.onclick = safe(async () => {
      await A.removeManager(managers[b.dataset.rm].email);
      await settings();
    });
  });
  on('backup', async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      await D.exportBackup(A.requirePermission('backup')));
    a.download = 'bongo-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#restore').onchange = safe(async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !confirm('এখনকার ডেটা মুছে যাবে। রিস্টোর করবেন?')) return;
    await D.importBackup(A.requirePermission('backup'), file);
    await loadLogo();
    A.logout();
  });
}

/* নেভিগেশন */
function menu() {
  const owner = A.can('products');
  show(`<div class="grid">${button('bp', 'বাকি পরিশোধ')}${button('rt', 'রিটার্ন')}
    ${owner ? button('pr', 'পণ্য') + button('st', 'সেটিংস') : ''}
    <button id="out">লক করুন</button></div>`);
  on('bp', () => bakiScreen());
  on('rt', returnScreen);
  if (owner) {
    on('pr', () => productScreen());
    on('st', settings);
  }
  on('out', () => A.logout());
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || locked) return;
  const { id, del } = b.dataset;
  let job;
  if (id) job = async () =>
    pick((await D.getAll('products')).find(p => p.id === id));
  else if (del !== undefined) job = () => { B.removeLine(+del); return draw(); };
  else if (b.id === 'c1' || b.id === 'c2') job = () => switchCounter(+b.id[1]);
  if (job) safe(job)();
});
$('#code').onkeydown = safe(async e => {
  if (e.key !== 'Enter') return;
  const p = await B.findByBarcode(e.target.value);
  if (!p) throw new Error('Barcode পাওয়া যায়নি');
  e.target.value = '';
  await pick(p);
});
on('pay', payment);
on('menu', menu);
on('x', () => $('#dlg').close());
$('#dlg').addEventListener('cancel', e => { if (locked) e.preventDefault(); });
$('#dlg').addEventListener('close', () => {
  if (locked && !$('#dlg').open) $('#dlg').showModal();
});

/* চালু করা */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}
B.setCounter(localStorage.getItem('bongo-counter') === '2' ? 2 : 1);
A.initAutoLock(safe(lock));
D.requestPersistence();
safe(loadLogo)();
safe(lock)();
