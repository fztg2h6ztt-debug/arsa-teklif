import { MODELS, GUARANTEES, fmtNum, fmtDec, fmtTL, shareFraction, sharesCheck, buildArea, offerSummary, offerValue, holderShare, unitsText, bestOf, validateOffer } from './calc.js';
import * as DB from './db.js';

{
const PKEY = 'arsateklif.m2';
const main = document.getElementById('main');
const tabsEl = document.getElementById('tabs');
const toastEl = document.getElementById('toast');

let S = empty();
let nav = { view: 'home' };
const history = [];
let formErrors = [];
let draftHolders = null;
let draftParcel = null;

function empty() {
  let m2 = {};
  try { m2 = JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; } catch { /* yok */ }
  return { role: '', me: { malik: '', muteahhit: '' }, uid: '', email: '', profile: null, meta: {}, m2Price: m2, users: [], contractors: [], parcels: [], offers: [], messages: [] };
}
function save() { try { localStorage.setItem(PKEY, JSON.stringify(S.m2Price)); } catch { /* yok */ } }

let busy = false;
async function refresh() {
  const d = await DB.loadAll(S.uid);
  Object.assign(S, d);
  const pr = d.profile?.role || 'malik';
  S.role = pr === 'admin' ? (['admin', 'malik'].includes(S.role) ? S.role : 'admin') : pr;
  S.me = { malik: S.uid, muteahhit: S.uid };
}
// Yazma işlemi: çalıştır, veriyi yeniden oku, çiz. Hata olursa ileti göster.
async function run(fn, msg) {
  if (busy) return;
  busy = true; document.body.classList.add('busy');
  try { const r = await fn(); await refresh(); render(); if (msg) toast(msg); return r ?? true; }
  catch (e) { console.error(e); toast(DB.errText(e)); return false; }
  finally { busy = false; document.body.classList.remove('busy'); }
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p) => p + Math.random().toString(36).slice(2, 9);
const todayStr = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const dateTR = (s) => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${Number(d)}.${m}.${y}`; };
const parcel = (id) => S.parcels.find((p) => p.id === id);
const offer = (id) => S.offers.find((o) => o.id === id);
const contractor = (id) => S.contractors.find((c) => c.id === id);
const offersOf = (pid) => S.offers.filter((o) => o.parcelId === pid && o.status !== 'geri_cekildi');
const myParcels = () => S.parcels.filter((p) => p.ownerId === S.me.malik);

function toast(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('on'), 2200); }

function go(view, params = {}) { history.push(nav); nav = { view, ...params }; formErrors = []; render(); window.scrollTo(0, 0); }
function back() { nav = history.pop() || { view: 'home' }; formErrors = []; draftHolders = null; draftParcel = null; render(); window.scrollTo(0, 0); }
function home(view) { history.length = 0; nav = { view }; formErrors = []; draftHolders = null; draftParcel = null; render(); window.scrollTo(0, 0); }

const ICON = {
  land: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9 20v-6h6v6"/></svg>',
  offers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
};

const TABS = {
  malik: [['home', 'Arsalarım', ICON.land], ['inbox', 'Teklifler', ICON.offers], ['msgs', 'Mesajlar', ICON.chat], ['account', 'Hesabım', ICON.user]],
  muteahhit: [['browse', 'Arsalar', ICON.search], ['myoffers', 'Tekliflerim', ICON.offers], ['profile', 'Firmam', ICON.check], ['account', 'Hesabım', ICON.user]],
  admin: [['admin', 'Onaylar', ICON.check], ['account', 'Hesabım', ICON.user]],
};

function badge(c) {
  if (!c) return '';
  if (c.status === 'onayli') return `<span class="badge">${ICON.check}Belgeleri kontrol edildi</span>`;
  if (c.status === 'incelemede') return '<span class="chip warn">Belgeler incelemede</span>';
  return '<span class="chip">Belgeleri eksik</span>';
}
const modelChip = (m) => `<span class="chip teal">${esc(MODELS[m] || m)}</span>`;
const statusChip = (o) => ({
  gonderildi: '<span class="chip">Teklif verildi</span>',
  kabul: '<span class="chip teal">Görüşmeye geçildi</span>',
  red: '<span class="chip bad">Reddedildi</span>',
  geri_cekildi: '<span class="chip">Geri çekildi</span>',
}[o.status] || '');
const where = (p) => [p.hood, p.district].filter((x) => String(x || '').trim()).map(esc).join(', ') + ` / ${esc(p.city)}`;
const dn = (v) => (v === '' || v == null || !Number(v) ? '–' : fmtDec(Number(v)));
const backBtn = () => `<div class="back"><button class="link" data-act="back">‹ Geri</button></div>`;

// ---------------------------------------------------------------- görünümler

const V = {};

V.home = () => {
  const list = myParcels();
  return `<h1>Arsalarım</h1>
  <p class="mut">Arsanızın ya da binanızın dosyasını açın, müteahhitler aynı formla teklif versin.</p>
  <div class="row"><button class="btn" data-act="newParcel">+ Arsa dosyası aç</button></div>
  ${list.map((p) => {
    const n = offersOf(p.id).length;
    return `<button class="card" data-act="parcel" data-id="${p.id}">
      <div class="row between"><h3>${esc(p.title)}</h3>${modelChip(p.model)}</div>
      <p class="mut">${where(p)} · ${esc(p.ada)} ada ${esc(p.parsel)} parsel · ${fmtNum(p.area)} m²</p>
      <p><b>${n}</b> teklif · ${p.holders.length} hissedar${p.status === 'kapali' ? ' · <span class="chip">Teklife kapalı</span>' : ''}</p>
    </button>`;
  }).join('') || '<p class="empty">Henüz arsa dosyanız yok.</p>'}`;
};

V.inbox = () => {
  const mine = myParcels().map((p) => p.id);
  const list = S.offers.filter((o) => mine.includes(o.parcelId) && o.status !== 'geri_cekildi').sort((a, b) => (b.created > a.created ? 1 : -1));
  return `<h1>Gelen teklifler</h1>
  ${list.map((o) => offerCard(o, true)).join('') || '<p class="empty">Henüz teklif gelmedi.</p>'}`;
};

V.msgs = () => {
  const mine = myParcels().map((p) => p.id);
  const ids = [...new Set(S.messages.map((m) => m.offerId))].filter((id) => offer(id) && mine.includes(offer(id).parcelId));
  return `<h1>Mesajlar</h1><p class="mut">Telefon numaraları siz “Görüşmeye geç” diyene kadar gizli kalır.</p>
  ${ids.map((id) => {
    const o = offer(id), c = contractor(o.contractorId), last = S.messages.filter((m) => m.offerId === id).at(-1);
    return `<button class="card" data-act="offer" data-id="${id}"><div class="row between"><b>${esc(c.firm)}</b><span class="mut">${dateTR(last.at)}</span></div>
      <p class="mut">${esc(parcel(o.parcelId).title)}</p><p>${esc(last.body)}</p></button>`;
  }).join('') || '<p class="empty">Henüz mesaj yok.</p>'}`;
};

function offerCard(o, forOwner) {
  const p = parcel(o.parcelId), c = contractor(o.contractorId);
  const s = offerSummary(o);
  const line = p.model === 'satis'
    ? `<b>${fmtTL(Number(o.price))}</b> · ${esc(o.payment === 'taksit' ? 'Taksitli' : 'Peşin')}`
    : `Malike <b>%${fmtDec(s.ratio)}</b> · ${fmtNum(s.ownerUnits)} daire, ${fmtNum(s.ownerM2)} m² · ${fmtNum(s.months)} ay`;
  return `<button class="card" data-act="offer" data-id="${o.id}">
    <div class="row between"><b>${forOwner ? esc(c.firm) : esc(p.title)}</b>${statusChip(o)}</div>
    ${forOwner ? `<p>${badge(c)}</p><p class="mut">${esc(p.title)}</p>` : `<p class="mut">${where(p)}</p>`}
    <p>${line}</p></button>`;
}

V.parcel = () => {
  const p = parcel(nav.id);
  if (!p) return backBtn() + '<p class="empty">Arsa bulunamadı.</p>';
  const owner = S.role === 'malik' && p.ownerId === S.me.malik;
  const b = buildArea(p);
  const offers = offersOf(p.id);
  const sc = sharesCheck(p.holders);
  const mine = S.offers.find((o) => o.parcelId === p.id && o.contractorId === S.me.muteahhit && o.status !== 'geri_cekildi');
  return `${backBtn()}
  <div class="row between"><h1>${esc(p.title)}</h1>${modelChip(p.model)}</div>
  <p class="mut">${where(p)} · ilan tarihi ${dateTR(p.created)}</p>
  <div class="facts">
    <div><b>${esc(p.ada)} / ${esc(p.parsel)}</b><span>Ada / parsel</span></div>
    <div><b>${fmtNum(p.area)} m²</b><span>Arsa alanı</span></div>
    <div><b>${esc(p.zoning) || '–'}</b><span>İmar durumu</span></div>
    <div><b>${dn(p.kaks)} / ${dn(p.taks)}</b><span>Emsal (KAKS) / TAKS</span></div>
    <div><b>${esc(p.floors) || '–'}</b><span>İzin verilen kat</span></div>
    <div><b>${Number.isFinite(b.emsal) ? fmtNum(b.emsal) + ' m²' : '–'}</b><span>Emsale göre yaklaşık inşaat alanı</span></div>
  </div>
  ${p.expect ? `<p class="note"><b>Arsa sahibinin beklentisi:</b> ${esc(p.expect)}</p>` : ''}
  <p class="mut">İmar ve parsel bilgisini arsa sahibi girer, uygulama doğrulamaz. Kontrol etmek için <a href="https://parselsorgu.tkgm.gov.tr/" target="_blank" rel="noopener">TKGM Parsel Sorgu</a> sayfasını kullanın.</p>
  ${owner ? `
    <div class="hero">
      <div class="row between"><div><div class="big">${offers.length}</div><span>teklif geldi</span></div>
      <div class="row">${offers.length ? `<button class="btn" data-act="compare" data-id="${p.id}">Teklifleri karşılaştır</button><button class="btn ghost" data-act="share" data-id="${p.id}">Hisseme ne düşer</button>` : '<span class="mut">Teklif gelince burada karşılaştırırsınız.</span>'}</div></div>
    </div>
    <h2>Hissedarlar</h2>
    ${!sc.ok ? `<p class="errors">Paylar toplamı ${fmtDec(sc.total)} çıkıyor, tapudaki gibi 1 olmalı. Düzenleyip kontrol edin.</p>` : ''}
    <table><thead><tr><th>Hissedar</th><th>Pay</th><th>Oran</th></tr></thead><tbody>
    ${p.holders.map((h) => `<tr><td>${esc(h.name)}</td><td>${esc(h.pay)}/${esc(h.payda)}</td><td>%${fmtDec(shareFraction(h) * 100)}</td></tr>`).join('')}
    </tbody></table>
    <h2>Belgeler</h2>
    ${docList(p.docRows)}
    <label for="pdoc">Belge ekle (imar durumu, tapu, rapor)</label><input id="pdoc" type="file" data-act="addDoc" data-id="${p.id}">
    <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="editParcel" data-id="${p.id}">Arsa bilgilerini düzenle</button>
      <button class="btn ghost" data-act="toggleOpen" data-id="${p.id}">${p.status === 'kapali' ? 'Teklife aç' : 'Teklife kapat'}</button></div>
  ` : `
    <p><b>${p.holderCount}</b> hissedar · ${p.docRows.length} belge yüklü</p>
    ${p.docRows.length ? docList(p.docRows) : ''}
    <p class="note">Arsa sahibinin adı ve telefonu, sahibi görüşmeye geçmeyi kabul edene kadar gizlidir. Mesajı teklifinizin içinden yazarsınız.</p>
    ${S.role === 'muteahhit' ? (mine
      ? `<div class="row"><button class="btn" data-act="offer" data-id="${mine.id}">Teklifimi gör</button><button class="btn ghost" data-act="offerForm" data-id="${p.id}" data-oid="${mine.id}">Teklifimi düzenle</button></div>`
      : (p.status === 'kapali' ? '<p class="chip">Teklife kapalı</p>' : `<button class="btn" data-act="offerForm" data-id="${p.id}">Teklif ver</button>`)) : ''}
  `}`;
};

function docList(docs) {
  return docs.length ? `<ul>${docs.map((d) => `<li><button class="link" data-act="openDoc" data-path="${esc(d.path)}">${esc(d.name)}</button></li>`).join('')}</ul>` : '<p class="mut">Belge yüklenmedi.</p>';
}

V.compare = () => {
  const p = parcel(nav.id), list = offersOf(p.id);
  const price = S.m2Price[p.id] || '';
  if (p.model === 'satis') {
    const sorted = [...list].sort((a, b) => b.price - a.price);
    return `${backBtn()}<h1>Teklifler: ${esc(p.title)}</h1>
    ${sorted.map((o, i) => `<button class="card" data-act="offer" data-id="${o.id}"><div class="row between"><b>${esc(contractor(o.contractorId).firm)}</b>${i === 0 ? '<span class="chip teal">En yüksek</span>' : ''}</div><p>${badge(contractor(o.contractorId))}</p><p><b>${fmtTL(Number(o.price))}</b> · ${o.payment === 'taksit' ? 'Taksitli' : 'Peşin'}</p>${o.note ? `<p class="mut">${esc(o.note)}</p>` : ''}</button>`).join('') || '<p class="empty">Teklif yok.</p>'}`;
  }
  const best = bestOf(list, price);
  const vals = list.map((o) => ({ o, v: price ? offerValue(o, price) : NaN }));
  const maxV = Math.max(...vals.map((x) => x.v).filter(Number.isFinite), 0);
  const top = best.value ? offer(best.value) : null;
  const rows = [
    ['Rozet', (o) => badge(contractor(o.contractorId)), null],
    ['Malik payı', (o) => `%${fmtDec(offerSummary(o).ratio)}`, 'ratio'],
    ['Malike düşen daire', (o) => `${fmtNum(o.ownerUnits)} / ${fmtNum(o.totalUnits)}`, null],
    ['Daire tipi', (o) => `${esc(o.unitType)}, ${fmtNum(o.unitNet)} m² net`, null],
    ['Malike düşen toplam m²', (o) => `${fmtNum(offerSummary(o).ownerM2)} m²`, 'ownerM2'],
    ['Teslim süresi', (o) => `${fmtNum(o.months)} ay`, 'months'],
    ['Teminat', (o) => o.guaranteeType === 'yok' ? 'Yok' : `${esc(GUARANTEES[o.guaranteeType])}, ${fmtTL(Number(o.guaranteeAmount))}`, 'guarantee'],
    ['Kira yardımı (toplam)', (o) => Number(o.rentAid) ? `${fmtTL(offerSummary(o).rentTotal)}<br><span class="mut">${fmtTL(Number(o.rentAid))}/ay</span>` : 'Yok', 'rentTotal'],
    ['Nakit', (o) => { const c = offerSummary(o).cash; return c ? (c > 0 ? `Müteahhit öder ${fmtTL(c)}` : `Malik öder ${fmtTL(-c)}`) : 'Yok'; }, 'cash'],
    ['Tahmini toplam değer', (o) => price ? fmtTL(offerValue(o, price)) : '<span class="mut">m² fiyatı girin</span>', 'value'],
  ];
  return `${backBtn()}<h1>Teklifler: ${esc(p.title)}</h1>
  ${top ? `<div class="hero"><span>Bu m² fiyatıyla en yüksek toplam değer</span><div class="big">${esc(contractor(top.contractorId).firm)}</div><span>${fmtTL(offerValue(top, price))}. Teminat ve teslim süresini de yan yana tartın.</span></div>` : ''}
  <label for="m2p">Bölgede yeni dairenin m² satış fiyatı (TL)</label>
  <input id="m2p" inputmode="numeric" data-act="m2price" data-id="${p.id}" value="${esc(price)}" placeholder="Örn. 32000">
  ${price && vals.length ? `<div class="bars">${vals.map(({ o, v }) => `<div class="bar"><span>${esc(contractor(o.contractorId).firm)}</span><div><i style="width:${maxV ? Math.max(4, (v / maxV) * 70) : 4}%"></i><em>${fmtTL(v)}</em></div></div>`).join('')}</div>` : ''}
  <div class="scroll"><table class="cmp"><thead><tr><th></th>${list.map((o) => `<th>${esc(contractor(o.contractorId).firm)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(([label, fn, key]) => `<tr><th>${label}</th>${list.map((o) => `<td class="${key && best[key] === o.id && list.length > 1 ? 'best' : ''}">${fn(o)}</td>`).join('')}</tr>`).join('')}
  <tr><th></th>${list.map((o) => `<td><button class="btn small ghost" data-act="offer" data-id="${o.id}">Ayrıntı, mesaj</button></td>`).join('')}</tr>
  </tbody></table></div>
  <p class="note">Renkli hücre o satırdaki en iyi değer. Toplam değer = malike düşen m² × girdiğiniz m² fiyatı + nakit + kira yardımı. Kesin değerlendirme için ekspertiz ve avukat görüşü alın.</p>
  <button class="btn ghost" data-act="share" data-id="${p.id}">Hisseme ne düşer</button>`;
};

V.share = () => {
  const p = parcel(nav.id), list = offersOf(p.id);
  if (!list.length) return backBtn() + '<p class="empty">Hesap için önce teklif gelmeli.</p>';
  const o = offer(nav.oid) && offer(nav.oid).parcelId === p.id ? offer(nav.oid) : list[0];
  const price = S.m2Price[p.id] || '';
  const sc = sharesCheck(p.holders);
  const pick = `<div class="seg" role="group" aria-label="Teklif seçin">${list.map((x) => `<button aria-pressed="${x.id === o.id}" data-act="shareOffer" data-id="${p.id}" data-oid="${x.id}">${esc(contractor(x.contractorId).firm)}</button>`).join('')}</div>`;
  if (p.model === 'satis') {
    return `${backBtn()}<h1>Hisseme ne düşer</h1>${pick}
    <table><thead><tr><th>Hissedar</th><th>Pay</th><th>Payına düşen</th></tr></thead><tbody>
    ${p.holders.map((h) => `<tr><td>${esc(h.name)}</td><td>${esc(h.pay)}/${esc(h.payda)}</td><td><b>${fmtTL(Number(o.price) * shareFraction(h))}</b></td></tr>`).join('')}</tbody></table>`;
  }
  return `${backBtn()}<h1>Hisseme ne düşer</h1>
  <p class="mut">${esc(p.title)} · hangi teklifi hesaplayalım?</p>${pick}
  ${!sc.ok ? `<p class="errors">Paylar toplamı ${fmtDec(sc.total)}; hesap tapudaki paylarla tutmayabilir.</p>` : ''}
  <label for="m2p">m² satış fiyatı (TL), değer hesabı için</label>
  <input id="m2p" inputmode="numeric" data-act="m2price" data-id="${p.id}" value="${esc(price)}" placeholder="Örn. 32000">
  ${p.holders.map((h) => {
    const r = holderShare(o, h, price);
    return `<div class="card"><div class="row between"><b>${esc(h.name)}</b><span class="chip">${esc(h.pay)}/${esc(h.payda)} · %${fmtDec(r.fraction * 100)}</span></div>
      <p style="font-size:20px;font-weight:700;color:var(--teal)">${esc(unitsText(r.units))}</p>
      <p>${fmtNum(r.m2)} m² net daire payı${r.cash ? ` · nakit ${r.cash > 0 ? '+' : '−'}${fmtTL(Math.abs(r.cash))}` : ''}${r.rent ? ` · kira yardımı ${fmtTL(r.rent)}` : ''}</p>
      ${Number.isFinite(r.value) ? `<p class="mut">Tahmini değer ${fmtTL(r.value)}</p>` : ''}</div>`;
  }).join('')}
  <p class="note">Küsuratlı daire payı varsa hissedarlar arasında denkleştirme (nakit ya da daire seçimi) gerekir. Kesin paylaşım noterde yapılan sözleşmede yazılır.</p>`;
};

V.offer = () => {
  const o = offer(nav.id);
  if (!o) return backBtn() + '<p class="empty">Teklif bulunamadı.</p>';
  const p = parcel(o.parcelId), c = contractor(o.contractorId), s = offerSummary(o);
  const asOwner = S.role === 'malik';
  const msgs = S.messages.filter((m) => m.offerId === o.id);
  const me = asOwner ? 'malik' : 'muteahhit';
  const open = o.status === 'kabul';
  const ct = o.contacts || {};
  const body = p.model === 'satis'
    ? `<div class="facts"><div><b>${fmtTL(Number(o.price))}</b><span>Teklif bedeli</span></div><div><b>${o.payment === 'taksit' ? 'Taksitli' : 'Peşin'}</b><span>Ödeme</span></div></div>`
    : `<div class="facts">
      <div><b>%${fmtDec(s.ratio)}</b><span>Malik payı</span></div>
      <div><b>${fmtNum(o.ownerUnits)} / ${fmtNum(o.totalUnits)}</b><span>Malike düşen / toplam daire</span></div>
      <div><b>${esc(o.unitType)}, ${fmtNum(o.unitNet)} m²</b><span>Daire tipi, net</span></div>
      <div><b>${fmtNum(s.ownerM2)} m²</b><span>Malike düşen toplam</span></div>
      <div><b>${fmtNum(o.months)} ay</b><span>Teslim süresi</span></div>
      <div><b>${o.guaranteeType === 'yok' ? 'Yok' : fmtTL(Number(o.guaranteeAmount))}</b><span>${esc(GUARANTEES[o.guaranteeType])}</span></div>
      <div><b>${Number(o.rentAid) ? fmtTL(Number(o.rentAid)) + '/ay' : 'Yok'}</b><span>Kira yardımı</span></div>
      <div><b>${s.cash ? fmtTL(Math.abs(s.cash)) : 'Yok'}</b><span>${s.cash < 0 ? 'Malik öder' : 'Müteahhit öder'} (nakit)</span></div>
    </div>
    ${Math.abs(s.unitRatio - s.ratio) > 1 ? `<p class="errors">Yazılan malik payı %${fmtDec(s.ratio)}, daire sayısına göre %${fmtDec(s.unitRatio)} çıkıyor. Müteahhide sorun.</p>` : ''}`;
  return `${backBtn()}
  <div class="row between"><h1>${asOwner ? esc(c.firm) : 'Teklifim'}</h1>${statusChip(o)}</div>
  <p class="mut">${esc(p.title)} · ${modelChip(p.model)} · ${dateTR(o.created)}</p>
  ${body}
  ${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}
  ${asOwner ? `<h2>Müteahhit</h2><p>${badge(c)}</p><p>${esc(c.city)}${c.since ? ` · ${c.since} yılından beri` : ''} · ${c.projects.length} bitmiş proje</p>
    <ul>${c.projects.map((x) => `<li>${esc(x.name)} (${x.year}, ${x.units} daire)</li>`).join('')}</ul>` : ''}
  ${open ? `<div class="hero"><b>Görüşmeye geçildi.</b> ${asOwner ? `${esc(c.person || ct.contractor_name)}: ${esc(ct.contractor_phone || 'telefon girilmemiş')}` : `Arsa sahibi ${esc(ct.owner_name)}: ${esc(ct.owner_phone || 'telefon girilmemiş')}`}<p class="mut">Sözleşmeyi avukat ve noterle yapın.</p></div>` : ''}
  ${asOwner && o.status === 'gonderildi' ? `<div class="row"><button class="btn" data-act="accept" data-id="${o.id}">Görüşmeye geç, numaraları aç</button><button class="btn danger" data-act="reject" data-id="${o.id}">Reddet</button></div>` : ''}
  ${!asOwner && o.status !== 'geri_cekildi' ? `<div class="row"><button class="btn ghost" data-act="offerForm" data-id="${p.id}" data-oid="${o.id}">Teklifi düzenle</button><button class="btn danger" data-act="withdraw" data-id="${o.id}">Geri çek</button></div>` : ''}
  <h2>Mesajlar</h2>
  <div class="msgs">${msgs.map((m) => `<div class="msg ${m.from === me ? 'me' : ''}">${esc(m.body)}<small>${m.from === 'malik' ? 'Arsa sahibi' : esc(c.firm)} · ${dateTR(m.at)}</small></div>`).join('') || '<p class="mut">Henüz mesaj yok.</p>'}</div>
  ${o.status !== 'geri_cekildi' && o.status !== 'red' ? `<form data-form="msg" data-id="${o.id}" class="row"><input name="body" aria-label="Mesaj" placeholder="Mesaj yazın" autocomplete="off" style="flex:1"><button class="btn">Gönder</button></form>` : ''}`;
};

V.parcelForm = () => {
  if (!draftParcel) draftParcel = nav.id ? { ...parcel(nav.id) } : { title: '', city: 'Ankara', district: '', hood: '', ada: '', parsel: '', area: '', zoning: 'Konut alanı', kaks: '', taks: '', floors: '', model: 'kat_karsiligi', expect: '', holders: [{ id: uid('h'), name: 'Siz', pay: 1, payda: 1 }] };
  const p = draftParcel;
  if (!draftHolders) draftHolders = p.holders.map((h) => ({ ...h }));
  const f = (n, label, attrs = '') => `<div><label for="f_${n}">${label}</label><input id="f_${n}" name="${n}" value="${esc(p[n])}" ${attrs}></div>`;
  return `${backBtn()}<h1>${nav.id ? 'Arsa bilgilerini düzenle' : 'Arsa dosyası aç'}</h1>
  ${formErrors.length ? `<div class="errors">${formErrors.map(esc).join('<br>')}</div>` : ''}
  <form data-form="parcel">
    ${f('title', 'Başlık', 'required placeholder="Örn. Elvan’da köşe arsa"')}
    <label for="f_model">Ne istiyorsunuz?</label>
    <select id="f_model" name="model">${Object.entries(MODELS).map(([k, v]) => `<option value="${k}" ${p.model === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <fieldset><legend>Konum ve tapu</legend><div class="grid2">
      ${f('city', 'İl', 'required')}${f('district', 'İlçe', 'required')}${f('hood', 'Mahalle')}${f('area', 'Arsa alanı (m²)', 'inputmode="decimal" required')}
      ${f('ada', 'Ada', 'inputmode="numeric" required')}${f('parsel', 'Parsel', 'inputmode="numeric" required')}</div>
      <p class="mut">Ada ve parseli tapudan ya da <a href="https://parselsorgu.tkgm.gov.tr/" target="_blank" rel="noopener">TKGM Parsel Sorgu</a> sayfasından bakıp yazın.</p></fieldset>
    <fieldset><legend>İmar durumu</legend><div class="grid2">
      ${f('zoning', 'İmar (konut, ticaret…)')}${f('floors', 'İzin verilen kat')}${f('kaks', 'Emsal (KAKS)', 'inputmode="decimal" placeholder="Örn. 1,5"')}${f('taks', 'TAKS', 'inputmode="decimal" placeholder="Örn. 0,30"')}</div>
      <p class="mut">Belediyeden aldığınız imar durumu belgesindeki değerleri yazın, belgeyi de yükleyin.</p></fieldset>
    <fieldset><legend>Hissedarlar (tapudaki paylar)</legend>
      ${draftHolders.map((h, i) => `<div class="holder"><div><label for="hn${i}">Ad</label><input id="hn${i}" data-h="${i}" data-k="name" value="${esc(h.name)}"></div>
        <div><label for="hp${i}">Pay</label><input id="hp${i}" data-h="${i}" data-k="pay" inputmode="numeric" value="${esc(h.pay)}"></div>
        <div><label for="hd${i}">Payda</label><input id="hd${i}" data-h="${i}" data-k="payda" inputmode="numeric" value="${esc(h.payda)}"></div>
        <button type="button" data-act="delHolder" data-i="${i}" aria-label="Hissedarı sil">✕</button></div>`).join('')}
      <button type="button" class="btn small ghost" data-act="addHolder">+ Hissedar ekle</button>
      <p class="mut" id="sumline">Paylar toplamı: ${fmtDec(sharesCheck(draftHolders).total)} (1 olmalı)</p></fieldset>
    <label for="f_expect">Beklentiniz (isteğe bağlı)</label>
    <textarea id="f_expect" name="expect" placeholder="Örn. malik payı en az %45, teminat şart">${esc(p.expect)}</textarea>
    <div class="row" style="margin-top:16px"><button class="btn">Kaydet</button></div>
  </form>`;
};

V.browse = () => {
  const flt = nav.flt || 'hepsi';
  const list = S.parcels.filter((p) => p.status !== 'kapali' && (flt === 'hepsi' || p.model === flt));
  return `<h1>Teklif bekleyen arsalar</h1>
  <div class="seg" role="group" aria-label="Model">${[['hepsi', 'Hepsi'], ...Object.entries(MODELS)].map(([k, v]) => `<button aria-pressed="${flt === k}" data-act="flt" data-f="${k}">${v}</button>`).join('')}</div>
  ${list.map((p) => {
    const b = buildArea(p);
    const mine = S.offers.find((o) => o.parcelId === p.id && o.contractorId === S.me.muteahhit && o.status !== 'geri_cekildi');
    return `<button class="card" data-act="parcel" data-id="${p.id}"><div class="row between"><h3>${esc(p.title)}</h3>${modelChip(p.model)}</div>
      <p class="mut">${where(p)} · ${fmtNum(p.area)} m² · emsal ${dn(p.kaks)}${Number.isFinite(b.emsal) ? ` (≈${fmtNum(b.emsal)} m² inşaat)` : ''}</p>
      ${mine ? '<p><span class="chip teal">Teklifiniz var</span></p>' : ''}</button>`;
  }).join('') || '<p class="empty">Bu türde açık arsa yok.</p>'}`;
};

V.myoffers = () => {
  const list = S.offers.filter((o) => o.contractorId === S.me.muteahhit);
  return `<h1>Tekliflerim</h1>${list.map((o) => offerCard(o, false)).join('') || '<p class="empty">Henüz teklif vermediniz. Arsalar sekmesinden başlayın.</p>'}`;
};

V.offerForm = () => {
  const p = parcel(nav.id);
  const o = nav.oid ? offer(nav.oid) : { ratio: '', totalUnits: '', ownerUnits: '', unitType: '3+1', unitNet: '', months: '', guaranteeType: 'yok', guaranteeAmount: '', rentAid: '', cash: '', cashDir: 'muteahhit_oder', note: '', price: '', payment: 'pesin' };
  const f = (n, label, attrs = '') => `<div><label for="o_${n}">${label}</label><input id="o_${n}" name="${n}" value="${esc(o[n])}" ${attrs}></div>`;
  const c = contractor(S.me.muteahhit);
  if (!c) return `${backBtn()}<p class="note">Teklif vermeden önce Firmam sekmesinden firma bilgilerinizi kaydedin.</p>`;
  const fields = p.model === 'satis' ? `<div class="grid2">${f('price', 'Teklif bedeli (TL)', 'inputmode="numeric"')}
      <div><label for="o_payment">Ödeme</label><select id="o_payment" name="payment"><option value="pesin" ${o.payment !== 'taksit' ? 'selected' : ''}>Peşin</option><option value="taksit" ${o.payment === 'taksit' ? 'selected' : ''}>Taksitli</option></select></div></div>`
    : `<fieldset><legend>Paylaşım</legend><div class="grid2">
      ${f('ratio', 'Malik payı (%)', 'inputmode="decimal"')}${f('totalUnits', 'Toplam daire', 'inputmode="numeric"')}
      ${f('ownerUnits', 'Malike düşen daire', 'inputmode="numeric"')}${f('unitType', 'Daire tipi', 'placeholder="3+1"')}
      ${f('unitNet', 'Malik dairesi net m²', 'inputmode="decimal"')}${f('months', 'Teslim süresi (ay)', 'inputmode="numeric"')}</div></fieldset>
      <fieldset><legend>Güvence ve ödemeler</legend><div class="grid2">
      <div><label for="o_guaranteeType">Teminat</label><select id="o_guaranteeType" name="guaranteeType">${Object.entries(GUARANTEES).map(([k, v]) => `<option value="${k}" ${o.guaranteeType === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      ${f('guaranteeAmount', 'Teminat tutarı (TL)', 'inputmode="numeric"')}
      ${f('rentAid', 'Kira yardımı, aylık toplam (TL)', 'inputmode="numeric"')}${f('cash', 'Nakit fark (TL)', 'inputmode="numeric"')}
      <div><label for="o_cashDir">Nakdi kim öder?</label><select id="o_cashDir" name="cashDir"><option value="muteahhit_oder" ${o.cashDir !== 'malik_oder' ? 'selected' : ''}>Müteahhit malike</option><option value="malik_oder" ${o.cashDir === 'malik_oder' ? 'selected' : ''}>Malik müteahhide</option></select></div></div></fieldset>`;
  return `${backBtn()}<h1>${nav.oid ? 'Teklifi düzenle' : 'Teklif ver'}</h1>
  <p class="mut">${esc(p.title)} · ${where(p)} · ${fmtNum(p.area)} m²</p>
  ${c.status !== 'onayli' ? '<p class="note">Belgeleriniz onaylanmadan teklifinizde “Belgeleri kontrol edildi” rozeti çıkmaz. Firmam sekmesinden belge yükleyin.</p>' : ''}
  ${formErrors.length ? `<div class="errors">${formErrors.map(esc).join('<br>')}</div>` : ''}
  <form data-form="offer">${fields}
    <label for="o_note">Not (malzeme, ruhsat, ödeme planı)</label><textarea id="o_note" name="note">${esc(o.note)}</textarea>
    <p class="mut">Her müteahhit aynı formu doldurur, böylece arsa sahibi teklifleri yan yana görür.</p>
    <div class="row"><button class="btn">${nav.oid ? 'Teklifi güncelle' : 'Teklifi gönder'}</button></div></form>`;
};

function firmForm(c) {
  const v = c || { firm: '', person: S.profile?.name || '', city: '', since: '', taxNo: '' };
  const f = (n, label, attrs = '') => `<div><label for="c_${n}">${label}</label><input id="c_${n}" name="${n}" value="${esc(v[n])}" ${attrs}></div>`;
  return `<form data-form="firm" class="card"><b>${c ? 'Firma bilgilerini düzenle' : 'Firma bilgileriniz'}</b><div class="grid2">
    ${f('firm', 'Firma adı', 'required')}${f('person', 'Yetkili kişi')}${f('city', 'Şehir')}${f('since', 'Kuruluş yılı', 'inputmode="numeric"')}${f('taxNo', 'Vergi no')}</div>
    <div class="row" style="margin-top:10px"><button class="btn small">Kaydet</button></div></form>`;
}

V.profile = () => {
  const c = contractor(S.me.muteahhit);
  if (!c) return `<h1>Firmanızı tanıtın</h1><p class="mut">Teklif verebilmek ve arsaları görebilmek için önce firma bilgilerinizi kaydedin.</p>${firmForm(null)}`;
  const doc = (k, label) => `<div class="card"><div class="row between"><b>${label}</b>${c.docs[k] ? '<span class="chip teal">Yüklendi</span>' : '<span class="chip warn">Eksik</span>'}</div>
    ${c.docs[k] ? `<p class="mut">${esc(c.docs[k])}</p>` : ''}<label for="d_${k}">${c.docs[k] ? 'Değiştir' : 'Yükle'}</label><input id="d_${k}" type="file" data-act="cDoc" data-k="${k}"></div>`;
  return `<h1>${esc(c.firm)}</h1><p>${badge(c)}</p>
  <p class="mut">${[c.person, c.city].filter(Boolean).map(esc).join(' · ')}${c.since ? ` · ${c.since} yılından beri` : ''}</p>
  <h2>Belgeler</h2>
  <p class="mut">Belgeler yönetici tarafından elle kontrol edilir. Onaylanınca tekliflerinizde rozet görünür.</p>
  ${doc('vergi', 'Vergi levhası')}${doc('sicil', 'Ticaret sicil gazetesi')}${doc('yetki', 'Müteahhit yetki belgesi')}
  ${c.status !== 'onayli' ? `<button class="btn" data-act="submitDocs">Belgeleri onaya gönder</button>` : ''}
  <h2>Bitmiş projeler</h2>
  ${c.projects.map((x) => `<div class="card"><b>${esc(x.name)}</b><p class="mut">${esc(x.year || '')} · ${esc(x.units || 0)} daire</p></div>`).join('')}
  <form data-form="project" class="card"><b>Proje ekle</b><div class="grid2">
    <div><label for="pr_n">Proje adı</label><input id="pr_n" name="name" required></div>
    <div><label for="pr_y">Bitiş yılı</label><input id="pr_y" name="year" inputmode="numeric" required></div>
    <div><label for="pr_u">Daire sayısı</label><input id="pr_u" name="units" inputmode="numeric" required></div></div>
    <div class="row" style="margin-top:10px"><button class="btn small">Ekle</button></div></form>
  ${firmForm(c)}`;
};

V.admin = () => {
  const order = { incelemede: 0, eksik: 1, onayli: 2 };
  const list = [...S.contractors].sort((a, b) => order[a.status] - order[b.status]);
  return `<h1>Müteahhit onayları</h1>
  <p class="mut">Vergi levhası, ticaret sicili ve yetki belgesini kontrol edip onaylayın. Onaylanan müteahhide “Belgeleri kontrol edildi” rozeti çıkar.</p>
  ${list.map((c) => `<div class="card"><div class="row between"><b>${esc(c.firm)}</b>${badge(c)}</div>
    <p class="mut">${[c.person, c.city, c.taxNo && 'Vergi no ' + c.taxNo].filter(Boolean).map(esc).join(' · ')} · ${c.projects.length} proje</p>
    <ul>${[['vergi', 'Vergi levhası'], ['sicil', 'Ticaret sicili'], ['yetki', 'Yetki belgesi']].map(([k, l]) => `<li>${l}: ${c.docPaths[k] ? `<button class="link" data-act="openDoc" data-path="${esc(c.docPaths[k])}">${esc(c.docs[k])}</button>` : '<b>eksik</b>'}</li>`).join('')}</ul>
    <div class="row">${c.status !== 'onayli' ? `<button class="btn small" data-act="approve" data-id="${c.id}">Onayla</button>` : `<button class="btn small ghost" data-act="revoke" data-id="${c.id}">Rozeti kaldır</button>`}
    ${c.status !== 'eksik' ? `<button class="btn small ghost" data-act="missing" data-id="${c.id}">Eksik belge iste</button>` : ''}</div></div>`).join('')}`;
};

V.account = () => {
  const p = S.profile || {};
  return `<h1>Hesabım</h1>
  <p class="mut">${esc(S.email)} · ${({ malik: 'Arsa sahibi', muteahhit: 'Müteahhit', admin: 'Yönetici' })[p.role] || ''}</p>
  <form data-form="account" class="card"><div class="grid2">
    <div><label for="a_name">Ad soyad</label><input id="a_name" name="name" value="${esc(p.name)}" required></div>
    <div><label for="a_phone">Telefon</label><input id="a_phone" name="phone" inputmode="tel" value="${esc(p.phone)}"></div>
    <div><label for="a_city">Şehir</label><input id="a_city" name="city" value="${esc(p.city)}"></div></div>
    <p class="mut">Telefonunuz yalnızca bir teklifte görüşmeye geçildiğinde karşı tarafa görünür.</p>
    <div class="row"><button class="btn small">Kaydet</button></div></form>
  <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="signOut">Çıkış yap</button>
    <button class="btn danger" data-act="deleteAccount">${nav.sure ? 'Emin misiniz? Tüm verileriniz silinir, tekrar dokunun' : 'Hesabımı sil'}</button></div>`;
};

V.auth = () => {
  const up = nav.mode === 'up';
  return `<h1>${up ? 'Kayıt ol' : 'Giriş yap'}</h1>
  <div class="seg" role="group" aria-label="Giriş ya da kayıt"><button aria-pressed="${!up}" data-act="authMode" data-m="in">Giriş yap</button><button aria-pressed="${up}" data-act="authMode" data-m="up">Kayıt ol</button></div>
  ${formErrors.length ? `<div class="errors">${formErrors.map(esc).join('<br>')}</div>` : ''}
  ${nav.info ? `<p class="note">${esc(nav.info)}</p>` : ''}
  <form data-form="${up ? 'signup' : 'signin'}" class="card">
    ${up ? `<label for="u_role">Kim olarak katılıyorsunuz?</label>
    <select id="u_role" name="role"><option value="malik">Arsa ya da bina sahibiyim</option><option value="muteahhit">Müteahhidim</option></select>
    <label for="u_name">Ad soyad</label><input id="u_name" name="name" autocomplete="name" required>
    <label for="u_phone">Telefon</label><input id="u_phone" name="phone" inputmode="tel" autocomplete="tel">` : ''}
    <label for="u_email">E-posta</label><input id="u_email" name="email" type="email" autocomplete="email" required>
    <label for="u_pass">Şifre</label><input id="u_pass" name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="6" required>
    <div class="row" style="margin-top:14px"><button class="btn">${up ? 'Kayıt ol' : 'Giriş yap'}</button></div>
  </form>
  <p class="mut">ArsaTeklif arsa sahipleriyle müteahhitleri buluşturur. Telefon numaraları, arsa sahibi bir teklifte görüşmeye geçene kadar gizli kalır.</p>`;
};

// ---------------------------------------------------------------- çizim

const roleBar = document.getElementById('roles');
function render() {
  const signed = !!S.uid;
  roleBar.innerHTML = !signed ? '' : S.profile?.role === 'admin'
    ? [['admin', 'Yönetici'], ['malik', 'Arsa sahibi']].map(([r, l]) => `<button data-role="${r}" role="tab" aria-selected="${S.role === r}">${l}</button>`).join('')
    : `<span class="who">${esc(S.profile?.name || S.email)}</span>`;
  const tabs = signed ? TABS[S.role] || [] : [];
  tabsEl.innerHTML = tabs.map(([v, label, icon]) => `<button data-tab="${v}" ${nav.view === v || (history[0]?.view === v) ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`).join('');
  main.innerHTML = signed ? (V[nav.view] || V.home)() : V.auth();
}

// ---------------------------------------------------------------- olaylar

const ACT = {
  back,
  parcel: (d) => go('parcel', { id: d.id }),
  newParcel: () => { draftHolders = null; draftParcel = null; go('parcelForm', {}); },
  editParcel: (d) => { draftHolders = null; draftParcel = null; go('parcelForm', { id: d.id }); },
  compare: (d) => go('compare', { id: d.id }),
  share: (d) => go('share', { id: d.id }),
  shareOffer: (d) => { nav.oid = d.oid; render(); },
  offer: (d) => go('offer', { id: d.id }),
  offerForm: (d) => go('offerForm', { id: d.id, oid: d.oid }),
  flt: (d) => { nav.flt = d.f; render(); },
  authMode: (d) => { nav = { view: 'auth', mode: d.m }; formErrors = []; render(); },
  toggleOpen: (d) => { const p = parcel(d.id); const st = p.status === 'kapali' ? 'acik' : 'kapali'; run(() => DB.setParcelStatus(d.id, st), st === 'kapali' ? 'Yeni teklife kapatıldı' : 'Teklife açıldı'); },
  accept: (d) => run(() => DB.setOfferStatus(d.id, 'kabul'), 'Numaralar iki tarafa açıldı'),
  reject: (d) => run(() => DB.setOfferStatus(d.id, 'red'), 'Teklif reddedildi'),
  withdraw: async (d) => { if (await run(() => DB.setOfferStatus(d.id, 'geri_cekildi'), 'Teklif geri çekildi')) back(); },
  addHolder: () => { syncHolders(); draftHolders.push({ id: uid('h'), name: '', pay: 1, payda: 1 }); render(); },
  delHolder: (d) => { syncHolders(); if (draftHolders.length > 1) draftHolders.splice(Number(d.i), 1); render(); },
  submitDocs: () => run(() => DB.setContractorStatus(S.uid, 'incelemede'), 'Belgeler onaya gönderildi'),
  approve: (d) => run(() => DB.setContractorStatus(d.id, 'onayli'), 'Onaylandı, rozet açıldı'),
  revoke: (d) => run(() => DB.setContractorStatus(d.id, 'incelemede')),
  missing: (d) => run(() => DB.setContractorStatus(d.id, 'eksik'), 'Eksik belge olarak işaretlendi'),
  openDoc: async (d) => {
    const w = window.open('', '_blank');
    try { const url = await DB.docUrl(d.path); if (w) w.location = url; else location.href = url; }
    catch (e) { if (w) w.close(); toast(DB.errText(e)); }
  },
  signOut: async () => { await DB.signOut(); },
  deleteAccount: async () => {
    if (!nav.sure) { nav.sure = true; render(); setTimeout(() => { if (nav.sure) { nav.sure = false; render(); } }, 5000); return; }
    try { await DB.deleteAccount(); toast('Hesabınız silindi'); } catch (e) { toast(DB.errText(e)); }
  },
};

function syncHolders() {
  for (const el of main.querySelectorAll('[data-h]')) {
    const h = draftHolders[Number(el.dataset.h)];
    if (h) h[el.dataset.k] = el.dataset.k === 'name' ? el.value : dec(el.value);
  }
  const form = main.querySelector('[data-form=parcel]');
  if (form && draftParcel) for (const [k, v] of new FormData(form)) draftParcel[k] = v;
}

document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-role]');
  if (r) { S.role = r.dataset.role; home(S.role === 'admin' ? 'admin' : 'home'); return; }
  const t = e.target.closest('[data-tab]');
  if (t) { home(t.dataset.tab); return; }
  const a = e.target.closest('[data-act]');
  if (a && a.tagName !== 'INPUT' && ACT[a.dataset.act]) { e.preventDefault(); ACT[a.dataset.act](a.dataset); }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.act === 'm2price') {
    const v = Number(el.value.replace(/\D/g, ''));
    S.m2Price[el.dataset.id] = v || '';
    save();
    clearTimeout(render.t);
    render.t = setTimeout(() => { const pos = el.selectionStart; render(); const n = document.getElementById('m2p'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* yok */ } } }, 600);
  }
  if (el.dataset.h !== undefined) { syncHolders(); const s = document.getElementById('sumline'); if (s) s.textContent = `Paylar toplamı: ${fmtDec(sharesCheck(draftHolders).total)} (1 olmalı)`; }
});

const MAX_MB = 10;
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.type !== 'file' || !el.files?.[0]) return;
  const file = el.files[0];
  if (file.size > MAX_MB * 1024 * 1024) { toast(`Dosya ${MAX_MB} MB'tan büyük olamaz`); el.value = ''; return; }
  if (el.dataset.act === 'addDoc') run(() => DB.addParcelDoc(S.uid, el.dataset.id, file), 'Belge eklendi');
  if (el.dataset.act === 'cDoc') {
    const c = contractor(S.uid);
    run(async () => {
      await DB.setContractorDoc(S.uid, el.dataset.k, file, c.docIds[el.dataset.k]);
      if (c.status === 'onayli') await DB.setContractorStatus(S.uid, 'incelemede');
    }, 'Belge eklendi');
  }
});

// Para ve adet: noktalar binlik ayıracı. Ondalık: virgül ya da tek nokta.
const num = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;
const dec = (v) => {
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(form));
  const kind = form.dataset.form;
  if (kind === 'signin' || kind === 'signup') {
    if (busy) return;
    busy = true; document.body.classList.add('busy');
    const email = String(fd.email || '').trim();
    try {
      if (kind === 'signin') await DB.signIn({ email, password: fd.password });
      else {
        const r = await DB.signUp({ email, password: fd.password, name: String(fd.name || '').trim(), phone: String(fd.phone || '').trim(), role: fd.role });
        if (!r.session) { nav = { view: 'auth', mode: 'in', info: `${email} adresine bir doğrulama bağlantısı gönderdik. Bağlantıya dokunduktan sonra buradan giriş yapın.` }; formErrors = []; render(); }
      }
    } catch (err) { formErrors = [DB.errText(err)]; render(); }
    finally { busy = false; document.body.classList.remove('busy'); }
    return;
  }
  if (kind === 'msg') {
    const body = (fd.body || '').trim();
    if (!body) return;
    run(() => DB.sendMessage(form.dataset.id, body));
    return;
  }
  if (kind === 'account') {
    run(() => DB.updateProfile(S.uid, { name: String(fd.name).trim(), phone: String(fd.phone).trim(), city: String(fd.city).trim() }), 'Bilgileriniz kaydedildi');
    return;
  }
  if (kind === 'firm') {
    if (!String(fd.firm || '').trim()) { toast('Firma adını yazın'); return; }
    run(() => DB.saveContractor(S.uid, { firm: fd.firm.trim(), person: fd.person.trim(), city: fd.city.trim(), since: num(fd.since), taxNo: fd.taxNo.trim() }), 'Firma bilgileri kaydedildi');
    return;
  }
  if (kind === 'parcel') {
    syncHolders();
    const errs = [];
    if (!fd.title.trim()) errs.push('Başlık yazın.');
    if (!fd.district.trim()) errs.push('İlçe yazın.');
    if (!fd.ada.trim() || !fd.parsel.trim()) errs.push('Ada ve parsel yazın.');
    if (!(dec(fd.area) > 0)) errs.push('Arsa alanını m² olarak yazın.');
    if (dec(fd.taks) > 1) errs.push('TAKS 1’den büyük olamaz (örneğin 0,30).');
    if (draftHolders.some((h) => !String(h.name).trim() || !shareFraction(h) || !Number.isInteger(Number(h.pay)) || !Number.isInteger(Number(h.payda)))) errs.push('Her hissedarın adını ve tam sayı payını yazın (örneğin 1/4).');
    if (!sharesCheck(draftHolders).ok) errs.push('Hissedar payları toplamı 1 olmalı (örneğin 2/4 + 1/4 + 1/4).');
    if (errs.length) { formErrors = errs; render(); window.scrollTo(0, 0); return; }
    const data = { title: fd.title.trim(), model: fd.model, city: fd.city.trim(), district: fd.district.trim(), hood: fd.hood.trim(), ada: fd.ada.trim(), parsel: fd.parsel.trim(),
      area: dec(fd.area), zoning: fd.zoning.trim(), floors: fd.floors.trim(), kaks: dec(fd.kaks) || '', taks: dec(fd.taks) || '', expect: fd.expect.trim() };
    const id = await run(() => DB.saveParcel(nav.id, data, draftHolders), 'Arsa dosyası kaydedildi');
    if (id) { draftHolders = null; draftParcel = null; history.pop(); nav = { view: 'parcel', id }; formErrors = []; render(); window.scrollTo(0, 0); }
    return;
  }
  if (kind === 'offer') {
    const p = parcel(nav.id);
    const o = { ...fd };
    for (const k of ['totalUnits', 'ownerUnits', 'months', 'guaranteeAmount', 'rentAid', 'cash', 'price']) if (k in o) o[k] = num(o[k]);
    for (const k of ['ratio', 'unitNet']) if (k in o) o[k] = dec(o[k]);
    const errs = validateOffer(o, p.model);
    if (errs.length) { formErrors = errs; render(); window.scrollTo(0, 0); return; }
    const existing = nav.oid || S.offers.find((x) => x.parcelId === p.id && x.contractorId === S.uid)?.id;
    if (await run(() => DB.saveOffer(existing, p.id, o), 'Teklif gönderildi')) home('myoffers');
    return;
  }
  if (kind === 'project') {
    run(() => DB.addProject(S.uid, { name: fd.name.trim(), year: num(fd.year), units: num(fd.units) }), 'Proje eklendi');
  }
});

// ---------------------------------------------------------------- açılış

function startView() { return S.role === 'muteahhit' ? (contractor(S.uid) ? 'browse' : 'profile') : S.role === 'admin' ? 'admin' : 'home'; }

let current;
async function enter(sess) {
  const id = sess?.user?.id || '';
  if (id === current) return;
  current = id;
  if (!id) { const m2 = S.m2Price; S = empty(); S.m2Price = m2; history.length = 0; nav = { view: 'auth', mode: 'in' }; formErrors = []; render(); return; }
  S.uid = id; S.email = sess.user.email || ''; S.meta = sess.user.user_metadata || {};
  main.innerHTML = '<p>Yükleniyor…</p>';
  try {
    await refresh();
    // Kayıtta yazılan telefon, e-posta doğrulandıktan sonraki ilk girişte profile yazılır.
    const fix = {};
    if (S.profile && !S.profile.phone && S.meta.phone) fix.phone = String(S.meta.phone).slice(0, 30);
    if (S.profile && !S.profile.name && S.meta.name) fix.name = String(S.meta.name).slice(0, 120);
    if (Object.keys(fix).length) { await DB.updateProfile(S.uid, fix); await refresh(); }
  } catch (e) { console.error(e); toast(DB.errText(e)); }
  history.length = 0; nav = { view: startView() }; formErrors = []; render();
}

DB.onAuth((_ev, sess) => { setTimeout(() => enter(sess), 0); });
DB.session().then(enter).catch(() => enter(null));
}
