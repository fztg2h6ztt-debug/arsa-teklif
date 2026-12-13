import { MODELS, GUARANTEES, fmtNum, fmtDec, fmtTL, shareFraction, sharesCheck, buildArea, offerSummary, offerValue, holderShare, unitsText, bestOf, validateOffer,
  matchScore, trustScore, avgRating, potential, POTENTIAL_NOTE, FINANCE_MODELS, TAPU_TYPES, TAPU_STATUS, COMPANY_TYPES, REPORT_REASONS, contractDraft } from './calc.js';
import * as DB from './db.js';
import { imarLinks, IMAR_NOTE, USE_TYPES, YETKI_GRUPLARI, MUTEAHHIT_SORGU } from './imar.js';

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
  return { role: '', me: { malik: '', muteahhit: '' }, uid: '', email: '', profile: null, meta: {}, m2Price: m2, users: [], contractors: [], parcels: [], offers: [], messages: [], teasers: [], credits: 0, trial: { hasYetki: false, approved: false, freeLeft: 0, endsText: '' }, reviews: [], notifications: [], reports: [], stats: null };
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
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
};

const TABS = {
  malik: [['home', 'Arsalarım', ICON.land], ['inbox', 'Teklifler', ICON.offers], ['msgs', 'Mesajlar', ICON.chat], ['account', 'Hesabım', ICON.user]],
  muteahhit: [['browse', 'Arsalar', ICON.search], ['myoffers', 'Tekliflerim', ICON.offers], ['profile', 'Firmam', ICON.check], ['account', 'Hesabım', ICON.user]],
  admin: [['admin', 'Yönetim', ICON.check], ['account', 'Hesabım', ICON.user]],
};

function badge(c) {
  if (!c) return '';
  if (c.status === 'onayli') return `<span class="badge">${ICON.check}Belgeleri kontrol edildi</span>`;
  if (c.status === 'incelemede') return '<span class="chip warn">Belgeler incelemede</span>';
  return '<span class="chip">Belgeleri eksik</span>';
}
const modelChip = (m) => `<span class="chip teal">${esc(MODELS[m] || m)}</span>`;
const useChip = (u) => (USE_TYPES[u] ? `<span class="chip">${esc(USE_TYPES[u])}</span>` : '');
const trLow = (v) => String(v || '').trim().toLocaleLowerCase('tr-TR');
// Seçilen arsanın imar durumunu resmi sayfalardan sorgulama bağlantıları
function imarBlock(p) {
  return `<div class="card"><b>İmar durumunu sorgula</b>
    <ul>${imarLinks(p.city, p.district).map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`).join('')}</ul>
    <p class="mut">İmar ve parsel bilgisini arsa sahibi girer, uygulama doğrulamaz. ${esc(IMAR_NOTE)}</p></div>`;
}
// ---------------------------------------------------------------- 1. aşama yardımcıları
const DOC_KINDS = { imar: 'İmar durumu belgesi', tapu: 'Tapu (gizli)', kimlik: 'Kimlik (gizli)', rapor: 'Rapor', foto: 'Fotoğraf', diger: 'Diğer belge' };
const pStatusChip = (s) => ({
  taslak: '<span class="chip">Taslak</span>',
  acik: '<span class="chip teal">Yayında</span>',
  kapali: '<span class="chip">Gizli, teklife kapalı</span>',
  kaldirildi: '<span class="chip bad">Yönetici kaldırdı</span>',
}[s] || '');
const verifiedChip = () => '<span class="chip teal">Tapu yönetici tarafından kontrol edildi</span>';
const reviewsOf = (cid) => S.reviews.filter((r) => r.contractorId === cid);
const trustOf = (c) => (c ? trustScore(c, c.projects || [], reviewsOf(c.id)) : { score: 0, parts: [] });
function trustChip(c) {
  if (!c) return '';
  const avg = avgRating(reviewsOf(c.id));
  return `<span class="chip">Güven puanı ${trustOf(c).score}/100</span>${avg ? ` <span class="chip">★ ${fmtDec(avg)} (${reviewsOf(c.id).length})</span>` : ''}`;
}
function extraFacts(p) {
  return `${p.hmax ? `<div><b>${esc(p.hmax)}</b><span>Hmax / kat sınırı</span></div>` : ''}
    <div><b>${esc(TAPU_TYPES[p.tapuType] || '–')}</b><span>${esc(TAPU_STATUS[p.tapuStatus] || 'Tapu')}</span></div>
    ${p.expectedRatio ? `<div><b>%${fmtDec(p.expectedRatio)}</b><span>Beklenen kat karşılığı oranı</span></div>` : ''}`;
}
function potentialBlock(p) {
  const r = potential(p);
  if (!r.emsal) return '';
  return `<div class="card"><b>Arsa potansiyeli (yaklaşık)</b><div class="facts">
    <div><b>${fmtNum(r.emsal)} m²</b><span>Emsal inşaat alanı</span></div>
    ${r.taban ? `<div><b>${fmtNum(r.taban)} m²</b><span>Taban alanı (TAKS)</span></div>` : ''}
    ${r.floorsCalc ? `<div><b>${r.floorsCalc} kat</b><span>Emsal ve TAKS’a göre</span></div>` : ''}
    <div><b>≈ ${fmtNum(r.units)}</b><span>${p.useType === 'ticari' ? 'Ticari birim' : 'Bağımsız bölüm'} (${r.unitM2} m² ortalama)</span></div>
    ${r.ownerUnits != null ? `<div><b>≈ ${fmtNum(r.ownerUnits)}</b><span>%${fmtDec(r.ratio)} oranla sahibe düşen</span></div>` : ''}</div>
    <p class="mut">${esc(POTENTIAL_NOTE)}</p></div>`;
}
function photoStrip(photos) {
  if (!photos?.length) return '';
  return `<div class="thumbs">${photos.map((x) => `<button class="thumb" data-act="openDoc" data-path="${esc(x.path)}" aria-label="Fotoğrafı aç"><img data-thumb="${esc(x.path)}" alt=""></button>`).join('')}</div>`;
}
const reportBtn = (type, id) => `<p><button class="link mut" data-act="report" data-type="${type}" data-id="${id}">Sorun bildir</button></p>`;
// Harita kutusu: noktalar data-pts içinde, Leaflet sonradan yüklenir.
function mapBox(pts, zoom) {
  if (!pts.length) return '';
  return `<div class="map" data-pts="${esc(JSON.stringify(pts))}" data-zoom="${zoom}" role="img" aria-label="Harita"></div>`;
}
function suggestedFirms(p) {
  if (p.status !== 'acik' && p.status !== 'taslak') return '';
  const list = S.contractors.filter((c) => c.status === 'onayli').map((c) => ({ c, m: matchScore(p, c), t: trustOf(c) }))
    .filter((x) => x.m.score >= 70).sort((a, b) => b.m.score - a.m.score || b.t.score - a.t.score).slice(0, 5);
  if (!list.length) return '';
  return `<h2>Arsanıza uygun müteahhitler</h2>
  <p class="mut">Çalıştığı il, arsa büyüklüğü, proje türü ve kapasitesine göre. Bu müteahhitlere arsanız yayına girince bildirim gider.</p>
  ${list.map(({ c, m }) => `<button class="card" data-act="firm" data-id="${c.id}"><div class="row between"><b>${esc(c.firm)}</b><span class="chip teal">Uyum ${m.score}</span></div>
    <p>${badge(c)} ${trustChip(c)}</p>${m.reasons.length ? `<p class="mut">${esc(m.reasons.join(', '))}</p>` : ''}</button>`).join('')}`;
}
function offerExtra(o) {
  const rows = [
    o.unitDetails && ['Daireler (kat, cephe)', esc(o.unitDetails)],
    o.commercialShare && ['Ticari alan paylaşımı', esc(o.commercialShare)],
    o.startDate && ['İnşaata başlama', dateTR(o.startDate)],
    o.financeModel && ['Finansman', esc(FINANCE_MODELS[o.financeModel] || '')],
    o.validUntil && ['Teklif geçerliliği', `${dateTR(o.validUntil)}${o.validUntil < todayStr() ? ' <span class="chip bad">Süresi doldu</span>' : ''}`],
    o.techSpec && ['Teknik şartname', esc(o.techSpec).replace(/\n/g, '<br>')],
  ].filter(Boolean);
  return rows.length ? `<table>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>` : '';
}
function reviewBox(o, c) {
  if (o.status !== 'kabul') return '';
  const done = S.reviews.find((r) => r.offerId === o.id);
  if (done) return `<p class="mut">Bu müteahhide ${done.rating} yıldız verdiniz.</p>`;
  return `<form data-form="review" data-id="${o.id}" data-cid="${c.id}" class="card"><b>Müteahhidi değerlendirin</b>
    <p class="mut">Değerlendirmeniz firmanın profilinde ve güven puanında görünür.</p>
    <div class="seg stars" role="radiogroup" aria-label="Puan">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}> ${n}★</label>`).join('')}</div>
    <label for="rv_b">Yorumunuz</label><textarea id="rv_b" name="body" maxlength="1000"></textarea>
    <div class="row"><button class="btn small">Gönder</button></div></form>`;
}
function projectList(list, admin) {
  if (!list.length) return '<p class="mut">Henüz proje eklenmedi.</p>';
  return list.map((x) => `<div class="card"><div class="row between"><b>${esc(x.name)}</b><span>${x.state === 'devam' ? '<span class="chip warn">Devam ediyor</span>' : '<span class="chip">Tamamlandı</span>'} ${x.verified ? '<span class="chip teal">Doğrulandı</span>' : ''}</span></div>
    <p class="mut">${[x.city, x.year, x.units ? x.units + ' daire' : ''].filter(Boolean).map(esc).join(' · ')}</p>
    ${admin ? `<p class="mut">Referans: ${esc(x.reference) || 'yazılmamış'}</p><button class="btn small ghost" data-act="verProject" data-id="${x.id}" data-v="${x.verified ? '' : '1'}">${x.verified ? 'Doğrulamayı kaldır' : 'Projeyi doğrula'}</button>` : ''}</div>`).join('');
}
function adminParcelBar(p) {
  return `<div class="card"><b>Yönetici</b><div class="row">
    <button class="btn small ghost" data-act="verParcel" data-id="${p.id}" data-v="${p.ownerVerified ? '' : '1'}">${p.ownerVerified ? 'Tapu kontrolünü kaldır' : 'Tapu kontrol edildi'}</button>
    ${p.status !== 'kaldirildi' ? `<button class="btn small danger" data-act="removeParcel" data-id="${p.id}">İlanı kaldır</button>` : `<button class="btn small ghost" data-act="restoreParcel" data-id="${p.id}">Geri yayınla</button>`}</div></div>`;
}
const NOTE_KIND = { yeni_teklif: 'Teklif', teklif_kabul: 'Teklif', teklif_red: 'Teklif', yeni_mesaj: 'Mesaj', ilgi: 'İlgi', uygun_arsa: 'Yeni arsa', onay: 'Onay', eksik: 'Belge' };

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
  <p class="mut">Arsanızın ya da binanızın dosyasını açın, müteahhitler aynı formla teklif versin. Taslak olarak kaydedip hazır olunca yayına alabilirsiniz.</p>
  <div class="row"><button class="btn" data-act="newParcel">+ Arsa dosyası aç</button></div>
  ${list.map((p) => {
    const n = offersOf(p.id).length;
    return `<button class="card" data-act="parcel" data-id="${p.id}">
      <div class="row between"><h3>${esc(p.title)}</h3>${modelChip(p.model)}</div>
      <p class="mut">${where(p)} · ${esc(p.ada)} ada ${esc(p.parsel)} parsel · ${fmtNum(p.area)} m²</p>
      <p><b>${n}</b> teklif · ${p.holders.length} hissedar · ${pStatusChip(p.status)}${p.ownerVerified ? ' ' + verifiedChip() : ''}</p>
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
  if (!p) { const t = S.teasers.find((x) => x.id === nav.id); return t ? lockedParcel(t) : backBtn() + '<p class="empty">Arsa bulunamadı.</p>'; }
  const owner = S.role === 'malik' && p.ownerId === S.me.malik;
  const b = buildArea(p);
  const offers = offersOf(p.id);
  const sc = sharesCheck(p.holders);
  const mine = S.offers.find((o) => o.parcelId === p.id && o.contractorId === S.me.muteahhit && o.status !== 'geri_cekildi');
  return `${backBtn()}
  <div class="row between"><h1>${esc(p.title)}</h1><span>${modelChip(p.model)} ${useChip(p.useType)}</span></div>
  <p class="mut">${where(p)} · ilan tarihi ${dateTR(p.created)}</p>
  <div class="facts">
    <div><b>${esc(p.ada)} / ${esc(p.parsel)}</b><span>Ada / parsel</span></div>
    <div><b>${fmtNum(p.area)} m²</b><span>Arsa alanı</span></div>
    <div><b>${esc(p.zoning) || '–'}</b><span>İmar durumu</span></div>
    <div><b>${dn(p.kaks)} / ${dn(p.taks)}</b><span>Emsal (KAKS) / TAKS</span></div>
    <div><b>${esc(p.floors) || '–'}</b><span>İzin verilen kat</span></div>
    <div><b>${Number.isFinite(b.emsal) ? fmtNum(b.emsal) + ' m²' : '–'}</b><span>Emsale göre yaklaşık inşaat alanı</span></div>
    ${extraFacts(p)}
  </div>
  ${p.ownerVerified ? `<p>${verifiedChip()}</p>` : ''}
  ${photoStrip(p.photos)}
  ${p.expect ? `<p class="note"><b>Arsa sahibinin beklentisi:</b> ${esc(p.expect)}</p>` : ''}
  ${p.lat !== '' ? mapBox([{ lat: p.lat, lng: p.lng, title: p.title }], 15) + `<p class="mut"><a href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}" target="_blank" rel="noopener">Konumu haritada aç</a></p>` : ''}
  ${potentialBlock(p)}
  ${imarBlock(p)}
  ${owner ? `
    <div class="hero">
      <div class="row between"><div><div class="big">${offers.length}</div><span>teklif geldi</span></div>
      <div class="row">${offers.length ? `<button class="btn" data-act="compare" data-id="${p.id}">Teklifleri karşılaştır</button><button class="btn ghost" data-act="share" data-id="${p.id}">Hisseme ne düşer</button>` : '<span class="mut">Teklif gelince burada karşılaştırırsınız.</span>'}</div></div>
    </div>
    <p>İlan durumu: ${pStatusChip(p.status)}</p>
    ${p.status === 'taslak' ? '<p class="note">Bu ilan taslak. Müteahhitler görmez. Hazır olunca “Yayına al” deyin.</p>' : ''}
    ${p.status === 'kaldirildi' ? '<p class="errors">Bu ilan yönetici tarafından kaldırıldı. Sorunun ne olduğunu öğrenmek için bize yazın.</p>' : ''}
    ${suggestedFirms(p)}
    <h2>Hissedarlar</h2>
    ${!sc.ok ? `<p class="errors">Paylar toplamı ${fmtDec(sc.total)} çıkıyor, tapudaki gibi 1 olmalı. Düzenleyip kontrol edin.</p>` : ''}
    <table><thead><tr><th>Hissedar</th><th>Pay</th><th>Oran</th></tr></thead><tbody>
    ${p.holders.map((h) => `<tr><td>${esc(h.name)}</td><td>${esc(h.pay)}/${esc(h.payda)}</td><td>%${fmtDec(shareFraction(h) * 100)}</td></tr>`).join('')}
    </tbody></table>
    <h2>Belgeler ve fotoğraflar</h2>
    ${docList([...p.docRows, ...p.photos.map((x) => ({ ...x, kind: 'foto' }))], true)}
    <div class="grid2"><div><label for="pdockind">Belge türü</label><select id="pdockind">${Object.entries(DOC_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label for="pdoc">Dosya seçin</label><input id="pdoc" type="file" data-act="addDoc" data-id="${p.id}"></div></div>
    <p class="mut">Tapu ve kimlik belgeleri yalnızca size ve yöneticiye görünür, müteahhitler göremez. İmar belgesi, rapor ve fotoğraflar kilidi açan müteahhide görünür. Fotoğraf için türü “Fotoğraf” seçin.</p>
    <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="editParcel" data-id="${p.id}">Arsa bilgilerini düzenle</button>
      ${p.status === 'taslak' || p.status === 'kapali' ? `<button class="btn" data-act="setPStatus" data-id="${p.id}" data-s="acik">Yayına al</button>` : ''}
      ${p.status === 'acik' ? `<button class="btn ghost" data-act="setPStatus" data-id="${p.id}" data-s="kapali">İlanı gizle, teklife kapat</button>` : ''}</div>
  ` : `
    <p><b>${p.holderCount}</b> hissedar · ${p.docRows.length} belge yüklü</p>
    ${p.docRows.length ? docList(p.docRows) : ''}
    ${S.role === 'admin' ? adminParcelBar(p) : reportBtn('parcel', p.id)}
    <p class="note">Arsa sahibinin adı ve telefonu, sahibi görüşmeye geçmeyi kabul edene kadar gizlidir. Mesajı teklifinizin içinden yazarsınız.</p>
    ${S.role === 'muteahhit' ? (mine
      ? `<div class="row"><button class="btn" data-act="offer" data-id="${mine.id}">Teklifimi gör</button><button class="btn ghost" data-act="offerForm" data-id="${p.id}" data-oid="${mine.id}">Teklifimi düzenle</button></div>`
      : (p.status === 'kapali' ? '<p class="chip">Teklife kapalı</p>' : `<button class="btn" data-act="offerForm" data-id="${p.id}">Teklif ver</button>`)) : ''}
  `}`;
};

function docList(docs, canDelete) {
  return docs.length ? `<ul>${docs.map((d) => `<li><button class="link" data-act="openDoc" data-path="${esc(d.path)}">${esc(d.name)}</button> <span class="mut">${esc(DOC_KINDS[d.kind] || '')}${d.private ? ' · yalnızca siz ve yönetici' : ''}</span>${canDelete ? ` <button class="link" data-act="delDoc" data-id="${d.id}">Sil</button>` : ''}</li>`).join('')}</ul>` : '<p class="mut">Belge yüklenmedi.</p>';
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
    ['Güven puanı', (o) => `${trustOf(contractor(o.contractorId)).score} / 100`, null],
    ['Malik payı', (o) => `%${fmtDec(offerSummary(o).ratio)}`, 'ratio'],
    ['Malike düşen daire', (o) => `${fmtNum(o.ownerUnits)} / ${fmtNum(o.totalUnits)}`, null],
    ['Daire tipi', (o) => `${esc(o.unitType)}, ${fmtNum(o.unitNet)} m² net`, null],
    ['Malike düşen toplam m²', (o) => `${fmtNum(offerSummary(o).ownerM2)} m²`, 'ownerM2'],
    ['Teslim süresi', (o) => `${fmtNum(o.months)} ay`, 'months'],
    ['Teminat', (o) => o.guaranteeType === 'yok' ? 'Yok' : `${esc(GUARANTEES[o.guaranteeType])}, ${fmtTL(Number(o.guaranteeAmount))}`, 'guarantee'],
    ['Kira yardımı (toplam)', (o) => Number(o.rentAid) ? `${fmtTL(offerSummary(o).rentTotal)}<br><span class="mut">${fmtTL(Number(o.rentAid))}/ay</span>` : 'Yok', 'rentTotal'],
    ['Nakit', (o) => { const c = offerSummary(o).cash; return c ? (c > 0 ? `Müteahhit öder ${fmtTL(c)}` : `Malik öder ${fmtTL(-c)}`) : 'Yok'; }, 'cash'],
    ['Daireler (kat, cephe)', (o) => esc(o.unitDetails) || '–', null],
    ['Ticari alan', (o) => esc(o.commercialShare) || '–', null],
    ['İnşaata başlama', (o) => o.startDate ? dateTR(o.startDate) : '–', null],
    ['Finansman', (o) => esc(FINANCE_MODELS[o.financeModel] || '–'), null],
    ['Teklif geçerliliği', (o) => o.validUntil ? `${dateTR(o.validUntil)}${o.validUntil < todayStr() ? ' <span class="chip bad">Süresi doldu</span>' : ''}` : '–', null],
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
    ${offerExtra(o)}
    ${Math.abs(s.unitRatio - s.ratio) > 1 ? `<p class="errors">Yazılan malik payı %${fmtDec(s.ratio)}, daire sayısına göre %${fmtDec(s.unitRatio)} çıkıyor. Müteahhide sorun.</p>` : ''}`;
  return `${backBtn()}
  <div class="row between"><h1>${asOwner ? esc(c.firm) : 'Teklifim'}</h1>${statusChip(o)}</div>
  <p class="mut">${esc(p.title)} · ${modelChip(p.model)} · ${dateTR(o.created)}</p>
  ${body}
  ${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}
  ${asOwner ? `<h2>Müteahhit</h2><p>${badge(c)}${c.yetkiGrup ? ` <span class="chip">Yetki grubu ${esc(c.yetkiGrup)}</span>` : ''} ${trustChip(c)}</p><p>${esc(c.city)}${c.since ? ` · ${c.since} yılından beri` : ''} · ${c.projects.length} proje</p>
    <button class="btn small ghost" data-act="firm" data-id="${c.id}">Firma profilini gör</button>` : ''}
  ${open ? `<div class="hero"><b>Görüşmeye geçildi.</b> ${asOwner ? `${esc(c.person || ct.contractor_name)}: ${esc(ct.contractor_phone || 'telefon girilmemiş')}` : `Arsa sahibi ${esc(ct.owner_name)}: ${esc(ct.owner_phone || 'telefon girilmemiş')}`}<p class="mut">Sözleşmeyi avukat ve noterle yapın.</p>
    <div class="row"><button class="btn small" data-act="contract" data-id="${o.id}">Sözleşme taslağı</button></div></div>
    ${asOwner ? reviewBox(o, c) : ''}` : ''}
  ${asOwner && o.status === 'gonderildi' ? `<div class="row"><button class="btn" data-act="accept" data-id="${o.id}">Görüşmeye geç, numaraları aç</button><button class="btn danger" data-act="reject" data-id="${o.id}">Reddet</button></div>` : ''}
  ${!asOwner && o.status !== 'geri_cekildi' ? `<div class="row"><button class="btn ghost" data-act="offerForm" data-id="${p.id}" data-oid="${o.id}">Teklifi düzenle</button><button class="btn danger" data-act="withdraw" data-id="${o.id}">Geri çek</button></div>` : ''}
  <h2>Mesajlar</h2>
  <div class="msgs">${msgs.map((m) => `<div class="msg ${m.from === me ? 'me' : ''}">${esc(m.body)}<small>${m.from === 'malik' ? 'Arsa sahibi' : esc(c.firm)} · ${dateTR(m.at)}${m.mine ? (m.readAt ? ' · Okundu' : ' · İletildi') : ''}</small></div>`).join('') || '<p class="mut">Henüz mesaj yok.</p>'}</div>
  ${o.status !== 'geri_cekildi' && o.status !== 'red' ? `<form data-form="msg" data-id="${o.id}" class="row"><input name="body" aria-label="Mesaj" placeholder="Mesaj yazın" autocomplete="off" style="flex:1"><button class="btn">Gönder</button></form>` : ''}
  ${reportBtn('offer', o.id)}`;
};

V.parcelForm = () => {
  if (!draftParcel) draftParcel = nav.id ? { ...parcel(nav.id) } : { title: '', city: 'Ankara', district: '', hood: '', ada: '', parsel: '', area: '', zoning: 'Konut alanı', kaks: '', taks: '', floors: '', model: 'kat_karsiligi', useType: 'konut', expect: '', hmax: '', tapuType: 'mustakil', tapuStatus: 'tapulu', expectedRatio: '', lat: '', lng: '', status: '', holders: [{ id: uid('h'), name: 'Siz', pay: 1, payda: 1 }] };
  const p = draftParcel;
  if (!draftHolders) draftHolders = p.holders.map((h) => ({ ...h }));
  const f = (n, label, attrs = '') => `<div><label for="f_${n}">${label}</label><input id="f_${n}" name="${n}" value="${esc(p[n])}" ${attrs}></div>`;
  return `${backBtn()}<h1>${nav.id ? 'Arsa bilgilerini düzenle' : 'Arsa dosyası aç'}</h1>
  ${formErrors.length ? `<div class="errors">${formErrors.map(esc).join('<br>')}</div>` : ''}
  <form data-form="parcel">
    ${f('title', 'Başlık', 'required placeholder="Örn. Elvan’da köşe arsa"')}
    <p class="mut">Başlıkta ve beklenti notunda ada, parsel ya da açık adres yazmayın. Bunlar yalnızca arsanın kilidini açan müteahhide gösterilir.</p>
    <label for="f_model">Ne istiyorsunuz?</label>
    <select id="f_model" name="model">${Object.entries(MODELS).map(([k, v]) => `<option value="${k}" ${p.model === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label for="f_useType">Kullanım</label>
    <select id="f_useType" name="useType">${Object.entries(USE_TYPES).map(([k, v]) => `<option value="${k}" ${(p.useType || 'konut') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <fieldset><legend>Konum ve tapu</legend><div class="grid2">
      ${f('city', 'İl', 'required')}${f('district', 'İlçe', 'required')}${f('hood', 'Mahalle')}${f('area', 'Arsa alanı (m²)', 'inputmode="decimal" required')}
      ${f('ada', 'Ada', 'inputmode="numeric" required')}${f('parsel', 'Parsel', 'inputmode="numeric" required')}</div>
      <div class="grid2"><div><label for="f_tapuType">Tapu</label><select id="f_tapuType" name="tapuType">${Object.entries(TAPU_TYPES).map(([k, v]) => `<option value="${k}" ${(p.tapuType || 'mustakil') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div><label for="f_tapuStatus">Tapu durumu</label><select id="f_tapuStatus" name="tapuStatus">${Object.entries(TAPU_STATUS).map(([k, v]) => `<option value="${k}" ${(p.tapuStatus || 'tapulu') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <p class="mut">Ada ve parseli tapudan ya da <a href="https://parselsorgu.tkgm.gov.tr/" target="_blank" rel="noopener">TKGM Parsel Sorgu</a> sayfasından bakıp yazın.</p></fieldset>
    <fieldset><legend>Haritada konum (isteğe bağlı)</legend>
      <p class="mut">Haritada arsanın üstüne dokunun. Vitrinde yalnızca yaklaşık konum (1 km civarı) görünür, tam nokta kilidi açan müteahhide gösterilir.</p>
      <div class="map pick" data-pick="1" data-lat="${esc(p.lat)}" data-lng="${esc(p.lng)}"></div>
      <div class="grid2">${f('lat', 'Enlem', 'inputmode="decimal" placeholder="Örn. 39,9334"')}${f('lng', 'Boylam', 'inputmode="decimal" placeholder="Örn. 32,8597"')}</div></fieldset>
    <fieldset><legend>İmar durumu</legend><div class="grid2">
      ${f('zoning', 'İmar (konut, ticaret…)')}${f('floors', 'İzin verilen kat')}${f('kaks', 'Emsal (KAKS)', 'inputmode="decimal" placeholder="Örn. 1,5"')}${f('taks', 'TAKS', 'inputmode="decimal" placeholder="Örn. 0,30"')}
      ${f('hmax', 'Hmax / kat sınırı', 'placeholder="Örn. 15,50 m ya da 5 kat"')}${f('expectedRatio', 'Beklediğiniz kat karşılığı oranı (%)', 'inputmode="decimal" placeholder="Örn. 45"')}</div>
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
    <div class="row" style="margin-top:16px">${!p.status || p.status === 'taslak' ? '<button class="btn ghost" name="status" value="taslak">Taslak olarak kaydet</button><button class="btn" name="status" value="acik">Kaydet ve yayına al</button>' : '<button class="btn">Kaydet</button>'}</div>
    <p class="mut">Tapu, kimlik, imar belgesi ve fotoğrafları kaydettikten sonra dosyanın sayfasından eklersiniz.</p>
  </form>`;
};

function trialLine() {
  const t = S.trial;
  if (t.freeLeft > 0) return `Ücretsiz denemeniz ${esc(t.endsText)} tarihine kadar sürüyor, <b>${t.freeLeft}</b> ücretsiz kilit hakkınız kaldı.`;
  if (!t.hasYetki) return 'Kilidi açmak için Firmam bölümüne yetki belgesi numaranızı girin. Belgeniz onaylanınca 15 gün boyunca 10 arsayı ücretsiz açabilirsiniz.';
  if (!t.approved) return 'Yetki belgeniz onaylanınca 15 gün boyunca 10 arsayı ücretsiz açabilirsiniz.';
  return '';
}

V.browse = () => {
  const f = nav.f || (nav.f = { model: 'hepsi', use: 'hepsi', city: '', district: '', min: '', max: '', sort: 'uygun' });
  const cities = [...new Set(S.teasers.map((p) => String(p.city || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const districts = [...new Set(S.teasers.filter((p) => !f.city || trLow(p.city) === trLow(f.city)).map((p) => String(p.district || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const lo = dec(f.min), hi = dec(f.max);
  const list = S.teasers.filter((p) => (f.model === 'hepsi' || p.model === f.model)
    && (f.use === 'hepsi' || p.useType === f.use)
    && (!f.city || trLow(p.city) === trLow(f.city))
    && (!f.district || trLow(p.district) === trLow(f.district))
    && (!lo || p.area >= lo) && (!hi || p.area <= hi));
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${trLow(v) === trLow(cur) ? 'selected' : ''}>${esc(label ?? v)}</option>`;
  const tl = trialLine();
  const me = contractor(S.uid);
  const scored = list.map((p) => ({ p, m: me ? matchScore(p, me) : { score: 0, reasons: [] } }));
  if (f.sort !== 'yeni') scored.sort((a, b) => b.m.score - a.m.score);
  const mapMode = nav.mode === 'harita';
  return `<h1>Teklif bekleyen arsalar</h1>
  <p class="mut">Ada, parsel, mahalle ve belgeler arsanın kilidini açınca görünür. ${S.credits ? `Kullanılmamış <b>${S.credits}</b> kilit hakkınız var.` : 'Kilit hakkı Arsa Teklif iPhone uygulamasından alınır.'}</p>
  ${tl ? `<p class="note">${tl}</p>` : ''}
  <details class="card" ${nav.fOpen ? 'open' : ''}><summary data-act="fToggle"><b>Filtreler</b> <span class="mut">${list.length} arsa</span></summary>
    <div class="grid2">
      <div><label for="fl_city">İl</label><select id="fl_city" data-filter="city">${opt('', f.city, 'Tümü')}${cities.map((c) => opt(c, f.city)).join('')}</select></div>
      <div><label for="fl_district">İlçe</label><select id="fl_district" data-filter="district">${opt('', f.district, 'Tümü')}${districts.map((d) => opt(d, f.district)).join('')}</select></div>
      <div><label for="fl_min">Tapu alanı en az (m²)</label><input id="fl_min" data-filter="min" inputmode="numeric" value="${esc(f.min)}"></div>
      <div><label for="fl_max">Tapu alanı en çok (m²)</label><input id="fl_max" data-filter="max" inputmode="numeric" value="${esc(f.max)}"></div>
    </div>
    <p class="mut" style="margin-bottom:0">Ne isteniyor</p>
    <div class="seg" role="group" aria-label="Model">${[['hepsi', 'Hepsi'], ...Object.entries(MODELS)].map(([k, v]) => `<button aria-pressed="${f.model === k}" data-act="flt" data-k="model" data-f="${k}">${v}</button>`).join('')}</div>
    <p class="mut" style="margin-bottom:0">Kullanım</p>
    <div class="seg" role="group" aria-label="Kullanım">${[['hepsi', 'Hepsi'], ...Object.entries(USE_TYPES)].map(([k, v]) => `<button aria-pressed="${f.use === k}" data-act="flt" data-k="use" data-f="${k}">${v}</button>`).join('')}</div>
    <p class="mut" style="margin-bottom:0">Sıralama</p>
    <div class="seg" role="group" aria-label="Sıralama">${[['uygun', 'Bana en uygun'], ['yeni', 'En yeni']].map(([k, v]) => `<button aria-pressed="${(f.sort || 'uygun') === k}" data-act="flt" data-k="sort" data-f="${k}">${v}</button>`).join('')}</div>
    <button class="btn small ghost" data-act="fClear">Filtreleri temizle</button>
  </details>
  ${me && !me.workCities.length && !me.minM2 && !me.useTypes.length ? '<p class="note">Size uygun arsaları öne almamız için Firmam bölümünde çalıştığınız illeri, arsa büyüklüğü ve proje türü tercihlerinizi girin.</p>' : ''}
  <div class="seg" role="group" aria-label="Görünüm"><button aria-pressed="${!mapMode}" data-act="bMode" data-m="liste">Liste</button><button aria-pressed="${mapMode}" data-act="bMode" data-m="harita">Harita</button></div>
  ${mapMode ? mapBox(list.filter((p) => p.lat !== '').map((p) => ({ lat: p.lat, lng: p.lng, title: p.title, id: p.id, approx: true })), 6) + `<p class="mut">Noktalar yaklaşık konumdur (1 km civarı). Konumu girilmemiş ${list.filter((p) => p.lat === '').length} arsa haritada yok.</p>` : ''}
  ${scored.map(({ p, m }) => {
    const b = buildArea(p);
    return `<button class="card" data-act="parcel" data-id="${p.id}"><div class="row between"><h3>${esc(p.title)}</h3><span>${modelChip(p.model)} ${useChip(p.useType)}</span></div>
      <p class="mut">${esc(p.district)} / ${esc(p.city)} · ${fmtNum(p.area)} m² · emsal ${dn(p.kaks)}${Number.isFinite(b.emsal) ? ` (≈${fmtNum(b.emsal)} m² inşaat)` : ''}${p.photoCount ? ` · ${p.photoCount} fotoğraf` : ''}</p>
      <p>${p.offered ? '<span class="chip teal">Teklifiniz var</span>' : p.unlocked ? '<span class="chip teal">Kilidi açık</span>' : '<span class="chip">Kilitli</span>'}
        ${me && m.score >= 70 ? `<span class="chip teal">Size uygun · ${m.score}</span>` : ''}${p.ownerVerified ? ' ' + verifiedChip() : ''}</p>
      ${me && m.score >= 70 && m.reasons.length ? `<p class="mut">${esc(m.reasons.join(', '))}</p>` : ''}</button>`;
  }).join('') || '<p class="empty">Bu filtrelere uyan açık arsa yok.</p>'}`;
};

// Kilidi açılmamış arsa: yalnızca genel bilgiler.
function lockedParcel(t) {
  const b = buildArea(t);
  return `${backBtn()}
  <div class="row between"><h1>${esc(t.title)}</h1><span>${modelChip(t.model)} ${useChip(t.useType)}</span></div>
  <p class="mut">${esc(t.district)} / ${esc(t.city)} · ilan tarihi ${dateTR(t.created)}</p>
  <div class="facts">
    <div><b>Kilitli</b><span>Ada / parsel</span></div>
    <div><b>${fmtNum(t.area)} m²</b><span>Arsa alanı</span></div>
    <div><b>${esc(t.zoning) || '–'}</b><span>İmar durumu</span></div>
    <div><b>${dn(t.kaks)} / ${dn(t.taks)}</b><span>Emsal (KAKS) / TAKS</span></div>
    <div><b>${esc(t.floors) || '–'}</b><span>İzin verilen kat</span></div>
    <div><b>${Number.isFinite(b.emsal) ? fmtNum(b.emsal) + ' m²' : '–'}</b><span>Emsale göre yaklaşık inşaat alanı</span></div>
    ${extraFacts(t)}
  </div>
  ${t.ownerVerified ? `<p>${verifiedChip()}</p>` : ''}
  ${t.expect ? `<p class="note"><b>Arsa sahibinin beklentisi:</b> ${esc(t.expect)}</p>` : ''}
  <p><b>${t.holderCount}</b> hissedar · ${t.docCount} belge · ${t.photoCount} fotoğraf yüklü</p>
  <div class="hero"><p><b>Ada, parsel, mahalle ve belgeler kilit açılınca görünür.</b> Teklif vermek için de kilit gerekir.</p>
  ${unlockAction(t)}</div>
  ${t.lat !== '' ? mapBox([{ lat: t.lat, lng: t.lng, title: t.title, approx: true }], 12) + '<p class="mut">Yaklaşık konum. Tam nokta kilit açılınca görünür.</p>' : ''}
  ${potentialBlock(t)}
  ${imarBlock(t)}
  ${S.role === 'admin' ? '' : reportBtn('parcel', t.id)}`;
}

function unlockAction(t) {
  const c = contractor(S.uid);
  if (!c) return '<p class="mut">Önce firma bilgilerinizi kaydedin.</p><button class="btn" data-tab="profile">Firmam’a git</button>';
  if (!c.yetkiNo) return '<p class="mut">Kilidi açmak için önce yetki belgesi numaranızı girin.</p><button class="btn" data-tab="profile">Yetki belgesini gir</button>';
  if (S.trial.freeLeft > 0) return `<button class="btn gold" data-act="unlock" data-id="${t.id}">Ücretsiz aç (deneme, ${S.trial.freeLeft} hak kaldı)</button><p class="mut">Ücretsiz deneme ${esc(S.trial.endsText)} tarihine kadar.</p>`;
  if (S.credits) return `<button class="btn gold" data-act="unlock" data-id="${t.id}">Kilidi aç (1 hakkınız kullanılır)</button><p class="mut">Kullanılmamış ${S.credits} kilit hakkınız var.</p>`;
  return `${!S.trial.approved ? '<p class="mut">Yetki belgeniz onaylanınca 15 gün boyunca 10 arsayı ücretsiz açabilirsiniz.</p>' : ''}
    <p class="mut">Kilidi Arsa Teklif iPhone uygulamasından açabilirsiniz. Orada aldığınız haklar burada da görünür.</p><button class="btn ghost" data-act="reload">Hakkımı aldım, yenile</button>`;
}

V.myoffers = () => {
  const list = S.offers.filter((o) => o.contractorId === S.me.muteahhit);
  return `<h1>Tekliflerim</h1>${list.map((o) => offerCard(o, false)).join('') || '<p class="empty">Henüz teklif vermediniz. Arsalar sekmesinden başlayın.</p>'}`;
};

V.offerForm = () => {
  const p = parcel(nav.id);
  const o = nav.oid ? offer(nav.oid) : { ratio: '', totalUnits: '', ownerUnits: '', unitType: '3+1', unitNet: '', months: '', guaranteeType: 'yok', guaranteeAmount: '', rentAid: '', cash: '', cashDir: 'muteahhit_oder', note: '', price: '', payment: 'pesin', startDate: '', validUntil: '', unitDetails: '', commercialShare: '', techSpec: '', financeModel: '' };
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
    ${p.model === 'satis' ? '' : `<fieldset><legend>Daireler ve takvim</legend>
      <label for="o_unitDetails">Malike verilecek dairelerin kat ve cephe bilgisi</label><textarea id="o_unitDetails" name="unitDetails" placeholder="Örn. 2 daire 3. katta güney cephe, 2 daire 4. katta doğu cephe">${esc(o.unitDetails)}</textarea>
      ${f('commercialShare', 'Ticari alan paylaşımı (varsa)', 'placeholder="Örn. zemindeki 2 dükkandan 1’i malike"')}
      <div class="grid2">${f('startDate', 'İnşaata başlama tarihi', 'type="date"')}
      <div><label for="o_financeModel">Finansman</label><select id="o_financeModel" name="financeModel"><option value="">Seçin</option>${Object.entries(FINANCE_MODELS).map(([k, v]) => `<option value="${k}" ${o.financeModel === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <label for="o_techSpec">Teknik şartname (malzeme, yalıtım, asansör, otopark…)</label><textarea id="o_techSpec" name="techSpec">${esc(o.techSpec)}</textarea></fieldset>`}
    ${f('validUntil', 'Teklifin geçerlilik tarihi', 'type="date"')}
    <label for="o_note">Not (malzeme, ruhsat, ödeme planı)</label><textarea id="o_note" name="note">${esc(o.note)}</textarea>
    <p class="mut">Her müteahhit aynı formu doldurur, böylece arsa sahibi teklifleri yan yana görür.</p>
    <div class="row"><button class="btn">${nav.oid ? 'Teklifi güncelle' : 'Teklifi gönder'}</button></div></form>`;
};

function firmForm(c) {
  const v = c || { firm: '', person: S.profile?.name || '', city: '', since: '', taxNo: '', yetkiNo: '', yetkiGrup: '' };
  const f = (n, label, attrs = '') => `<div><label for="c_${n}">${label}</label><input id="c_${n}" name="${n}" value="${esc(v[n])}" ${attrs}></div>`;
  return `<form data-form="firm" class="card"><b>${c ? 'Firma bilgilerini düzenle' : 'Firma bilgileriniz'}</b><div class="grid2">
    ${f('firm', 'Firma adı', 'required')}${f('person', 'Yetkili kişi')}${f('city', 'Şehir')}${f('since', 'Kuruluş yılı', 'inputmode="numeric"')}${f('taxNo', 'Vergi no')}
    ${f('yetkiNo', 'Yapı müteahhitliği yetki belgesi no', 'required autocapitalize="characters"')}
    <div><label for="c_yetkiGrup">Yetki belgesi grubu</label><select id="c_yetkiGrup" name="yetkiGrup" required>${['', ...YETKI_GRUPLARI].map((g) => `<option value="${g}" ${v.yetkiGrup === g ? 'selected' : ''}>${g || 'Seçin'}</option>`).join('')}</select></div>
    <div><label for="c_companyType">Şirket türü</label><select id="c_companyType" name="companyType">${[['', 'Seçin'], ...Object.entries(COMPANY_TYPES)].map(([k, l]) => `<option value="${k}" ${(v.companyType || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${f('capacityUnits', 'Yılda yapabileceğiniz daire (kapasite)', 'inputmode="numeric"')}</div>
    <fieldset><legend>Hangi arsalarla ilgileniyorsunuz?</legend>
      <label for="c_workCities">Çalıştığınız iller (virgülle)</label><input id="c_workCities" name="workCities" value="${esc((v.workCities || []).join(', '))}" placeholder="Örn. İstanbul, Kocaeli">
      <div class="grid2">${f('minM2', 'Arsa en az (m²)', 'inputmode="numeric"')}${f('maxM2', 'Arsa en çok (m²)', 'inputmode="numeric"')}</div>
      <p class="mut" style="margin-bottom:0">Proje türü</p>
      <div class="checks">${Object.entries(USE_TYPES).map(([k, l]) => `<label><input type="checkbox" name="useTypes" value="${k}" ${(v.useTypes || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <p class="mut" style="margin-bottom:0">İş modeli</p>
      <div class="checks">${Object.entries(MODELS).map(([k, l]) => `<label><input type="checkbox" name="models" value="${k}" ${(v.models || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <p class="mut">Boş bırakırsanız tümü sayılır. Size uygun yeni arsa yayına girince bildirim alırsınız.</p></fieldset>
    <label for="c_about">Firmanızı tanıtın</label><textarea id="c_about" name="about">${esc(v.about || '')}</textarea>
    <label for="c_financeNote">Finansal yeterlilik beyanı</label><textarea id="c_financeNote" name="financeNote" placeholder="Örn. öz kaynakla 3 proje aynı anda yürütebiliyoruz, X Bankası ile çalışıyoruz">${esc(v.financeNote || '')}</textarea>
    <p class="mut">Bu beyan sizin sözünüzdür, uygulama doğrulamaz.</p>
    <p class="mut">Arsaların kilidini açmak için yetki belgesi zorunlu. Numarayı ve grubu belgenizdeki gibi yazın; yönetici e-Devlet’ten kontrol eder. Grup kendiliğinden gelmez, çünkü resmi sorgu yalnızca e-Devlet girişiyle yapılabiliyor. Onaydan sonra numarayı ya da grubu değiştirirseniz belgeniz yeniden incelemeye girer.</p>
    <div class="row" style="margin-top:10px"><button class="btn small">Kaydet</button></div></form>`;
}

V.profile = () => {
  const c = contractor(S.me.muteahhit);
  if (!c) return `<h1>Firmanızı tanıtın</h1><p class="mut">Teklif verebilmek ve arsaları görebilmek için önce firma bilgilerinizi kaydedin.</p>${firmForm(null)}`;
  const doc = (k, label) => `<div class="card"><div class="row between"><b>${label}</b>${c.docs[k] ? '<span class="chip teal">Yüklendi</span>' : '<span class="chip warn">Eksik</span>'}</div>
    ${c.docs[k] ? `<p class="mut">${esc(c.docs[k])}</p>` : ''}<label for="d_${k}">${c.docs[k] ? 'Değiştir' : 'Yükle'}</label><input id="d_${k}" type="file" data-act="cDoc" data-k="${k}"></div>`;
  const tr = trustOf(c);
  return `<div class="row">${c.logoUrl ? `<img class="logo" src="${esc(c.logoUrl)}" alt="">` : ''}<h1>${esc(c.firm)}</h1></div><p>${badge(c)} ${trustChip(c)}</p>
  <p class="mut">Güven puanı: ${tr.parts.map((x) => `${esc(x.label)} ${x.n}`).join(', ') || 'henüz yok'}. Puan belgeler, doğrulanmış projeler ve arsa sahiplerinin değerlendirmeleriyle artar.</p>
  <label for="logo">Firma logosu</label><input id="logo" type="file" accept="image/*" data-act="logo">
  <p class="mut">${[c.person, c.city].filter(Boolean).map(esc).join(' · ')}${c.since ? ` · ${c.since} yılından beri` : ''}</p>
  ${c.yetkiNo ? `<p>Yetki belgesi <b>${esc(c.yetkiNo)}</b>${c.yetkiGrup ? ` · <b>${esc(c.yetkiGrup)}</b> grubu` : ''}</p>` : '<p class="errors">Yetki belgesi numaranız girilmedi. Arsaların kilidini açmak için aşağıdaki formdan girin.</p>'}
  ${trialLine() ? `<p class="note">${trialLine()}</p>` : ''}
  <h2>Belgeler</h2>
  <p class="mut">Belgeler yönetici tarafından elle kontrol edilir. Onaylanınca tekliflerinizde rozet görünür.</p>
  ${doc('vergi', 'Vergi levhası')}${doc('sicil', 'Ticaret sicil gazetesi')}${doc('yetki', 'Müteahhit yetki belgesi')}
  ${c.status !== 'onayli' ? `<button class="btn" data-act="submitDocs">Belgeleri onaya gönder</button>` : ''}
  <h2>Projeler ve referanslar</h2>
  ${projectList(c.projects)}
  <form data-form="project" class="card"><b>Proje ekle</b><div class="grid2">
    <div><label for="pr_n">Proje adı</label><input id="pr_n" name="name" required></div>
    <div><label for="pr_s">Durum</label><select id="pr_s" name="state"><option value="bitti">Tamamlandı</option><option value="devam">Devam ediyor</option></select></div>
    <div><label for="pr_c">İl / ilçe</label><input id="pr_c" name="city"></div>
    <div><label for="pr_y">Yıl (bitiş ya da başlangıç)</label><input id="pr_y" name="year" inputmode="numeric" required></div>
    <div><label for="pr_u">Daire sayısı</label><input id="pr_u" name="units" inputmode="numeric" required></div>
    <div><label for="pr_r">Referans (iskan belgesi no ya da proje adresi)</label><input id="pr_r" name="reference"></div></div>
    <p class="mut">Yönetici iskan belgesini ya da adresi kontrol edince proje “Doğrulandı” olur ve güven puanınız artar. Referansa başka birinin telefonunu yazmayın.</p>
    <div class="row" style="margin-top:10px"><button class="btn small">Ekle</button></div></form>
  ${firmForm(c)}`;
};

V.admin = () => {
  const tab = nav.atab || 'muteahhit';
  const tabs = [['muteahhit', 'Müteahhitler'], ['ilan', 'İlanlar'], ['sikayet', `Şikâyetler${S.reports.filter((r) => r.status === 'acik').length ? ` (${S.reports.filter((r) => r.status === 'acik').length})` : ''}`], ['kullanici', 'Kullanıcılar'], ['istatistik', 'İstatistik']];
  const head = `<h1>Yönetim</h1><div class="seg" role="group" aria-label="Yönetim bölümleri">${tabs.map(([k, l]) => `<button aria-pressed="${tab === k}" data-act="atab" data-t="${k}">${l}</button>`).join('')}</div>`;
  if (tab === 'ilan') {
    const list = [...S.parcels].sort((a, b) => (a.status === 'acik' ? -1 : 1) - (b.status === 'acik' ? -1 : 1));
    return `${head}<p class="mut">Tapu kontrolü için ilan sahibinin yüklediği tapuyu açıp ada, parsel ve adın tuttuğuna bakın. Ada, parsel ya da il değişirse kontrol kendiliğinden kalkar.</p>
    ${list.map((p) => `<button class="card" data-act="parcel" data-id="${p.id}"><div class="row between"><b>${esc(p.title)}</b>${pStatusChip(p.status)}</div>
      <p class="mut">${where(p)} · ${esc(p.ada)}/${esc(p.parsel)} · ${fmtNum(p.area)} m² · ${p.docRows.length} belge</p>${p.ownerVerified ? `<p>${verifiedChip()}</p>` : ''}</button>`).join('') || '<p class="empty">İlan yok.</p>'}`;
  }
  if (tab === 'sikayet') {
    const label = { parcel: 'İlan', contractor: 'Müteahhit', offer: 'Teklif', message: 'Mesaj', user: 'Kullanıcı' };
    return `${head}${S.reports.map((r) => `<div class="card"><div class="row between"><b>${esc(label[r.targetType])}: ${esc(REPORT_REASONS[r.reason])}</b><span class="chip ${r.status === 'acik' ? 'warn' : ''}">${({ acik: 'Açık', incelendi: 'İncelendi', kapandi: 'Kapandı' })[r.status]}</span></div>
      <p class="mut">${dateTR(r.at)}${r.note ? ` · ${esc(r.note)}` : ''}</p>
      <div class="row">${r.targetType === 'parcel' ? `<button class="btn small ghost" data-act="parcel" data-id="${r.targetId}">İlanı aç</button>` : r.targetType === 'offer' ? `<button class="btn small ghost" data-act="offer" data-id="${r.targetId}">Teklifi aç</button>` : r.targetType === 'contractor' ? `<button class="btn small ghost" data-act="firm" data-id="${r.targetId}">Firmayı aç</button>` : ''}
      ${r.status === 'acik' ? `<button class="btn small" data-act="repStatus" data-id="${r.id}" data-s="incelendi">İncelendi</button>` : ''}${r.status !== 'kapandi' ? `<button class="btn small ghost" data-act="repStatus" data-id="${r.id}" data-s="kapandi">Kapat</button>` : ''}</div></div>`).join('') || '<p class="empty">Şikâyet yok.</p>'}`;
  }
  if (tab === 'kullanici') {
    return `${head}<p class="mut">Engellenen kullanıcı yeni ilan, teklif ve mesaj gönderemez; ilanları vitrinden kalkar.</p>
    ${S.users.map((u) => `<div class="card"><div class="row between"><b>${esc(u.name || 'Adsız')}</b><span>${u.banned ? '<span class="chip bad">Engelli</span>' : ''} <span class="chip">${({ malik: 'Arsa sahibi', muteahhit: 'Müteahhit', admin: 'Yönetici' })[u.role] || ''}</span></span></div>
      <p class="mut">${u.memberType === 'sirket' ? `Şirket${u.company ? ': ' + esc(u.company) : ''}` : 'Bireysel'} · ${dateTR(u.at)}</p>
      ${u.role !== 'admin' ? `<button class="btn small ${u.banned ? 'ghost' : 'danger'}" data-act="ban" data-id="${u.id}" data-v="${u.banned ? '' : '1'}">${u.banned ? 'Engeli kaldır' : 'Engelle'}</button>` : ''}</div>`).join('') || '<p class="empty">Kullanıcı yok.</p>'}`;
  }
  if (tab === 'istatistik') {
    const s = S.stats || {};
    const box = (v, l) => `<div><b>${fmtNum(Number(v) || 0)}</b><span>${l}</span></div>`;
    const sum = (o) => Object.values(o || {}).reduce((x, y) => x + Number(y || 0), 0);
    return `${head}<div class="facts">${box(s.users?.malik, 'Arsa sahibi')}${box(s.users?.muteahhit, 'Müteahhit')}${box(s.parcels?.acik, 'Yayındaki ilan')}${box(sum(s.parcels), 'Toplam ilan')}${box(sum(s.offers), 'Teklif')}${box(s.offers?.kabul, 'Görüşmeye geçilen')}${box(s.unlocks_paid, 'Ücretli kilit')}${box(s.unlocks_free, 'Ücretsiz kilit')}${box(s.open_reports, 'Açık şikâyet')}</div>
    <h2>İllere göre ilanlar</h2><table>${(s.cities || []).map((c) => `<tr><th>${esc(c.city)}</th><td>${fmtNum(c.n)}</td></tr>`).join('') || '<tr><td class="mut">Henüz ilan yok.</td></tr>'}</table>
    <p class="mut">Gelir için App Store Connect’teki satış raporuna bakın. Ücretli kilit sayısı yaklaşık geliri gösterir (kilit başına 1.000 TL’den Apple payı düşülür).</p>`;
  }
  const order = { incelemede: 0, eksik: 1, onayli: 2 };
  const list = [...S.contractors].sort((a, b) => order[a.status] - order[b.status]);
  return `${head}
  <p class="mut">Vergi levhası, ticaret sicili ve yetki belgesini kontrol edip onaylayın. Onaylanan müteahhide “Belgeleri kontrol edildi” rozeti çıkar ve 15 günlük ücretsiz deneme (en çok 10 kilit) başlar.</p>
  <p class="mut">Yetki belgesinin grubunu ve geçerliliğini <a href="${MUTEAHHIT_SORGU}" target="_blank" rel="noopener">e-Devlet Müteahhit Bilgileri Sorgulama</a> sayfasından kendi girişinizle kontrol edin.</p>
  ${list.map((c) => `<div class="card"><div class="row between"><b>${esc(c.firm)}</b>${badge(c)}</div>
    <p class="mut">${[c.person, c.city, COMPANY_TYPES[c.companyType], c.taxNo && 'Vergi no ' + c.taxNo].filter(Boolean).map(esc).join(' · ')} · ${c.projects.length} proje</p>
    <p>${c.yetkiNo ? `Yetki belgesi <b>${esc(c.yetkiNo)}</b> · grup <b>${esc(c.yetkiGrup || '?')}</b>` : '<b>Yetki belgesi numarası girilmemiş</b>'}</p>
    <ul>${[['vergi', 'Vergi levhası'], ['sicil', 'Ticaret sicili'], ['yetki', 'Yetki belgesi']].map(([k, l]) => `<li>${l}: ${c.docPaths[k] ? `<button class="link" data-act="openDoc" data-path="${esc(c.docPaths[k])}">${esc(c.docs[k])}</button>` : '<b>eksik</b>'}</li>`).join('')}</ul>
    <div class="row">${c.status !== 'onayli' ? (c.yetkiNo ? `<button class="btn small" data-act="approve" data-id="${c.id}">Onayla</button>` : '') : `<button class="btn small ghost" data-act="revoke" data-id="${c.id}">Rozeti kaldır</button>`}
    ${c.status !== 'eksik' ? `<button class="btn small ghost" data-act="missing" data-id="${c.id}">Eksik belge iste</button>` : ''}
    <button class="btn small ghost" data-act="firm" data-id="${c.id}">Projeler ve referanslar</button></div></div>`).join('')}`;
};

// Firma profili (arsa sahibi ve yönetici görür)
V.firm = () => {
  const c = contractor(nav.id);
  if (!c) return backBtn() + '<p class="empty">Firma bulunamadı.</p>';
  const t = trustOf(c), revs = reviewsOf(c.id);
  const admin = S.role === 'admin';
  return `${backBtn()}<div class="row">${c.logoUrl ? `<img class="logo" src="${esc(c.logoUrl)}" alt="">` : ''}<h1>${esc(c.firm)}</h1></div>
  <p>${badge(c)} ${trustChip(c)}${c.yetkiGrup ? ` <span class="chip">Yetki grubu ${esc(c.yetkiGrup)}</span>` : ''}</p>
  <p class="mut">${[COMPANY_TYPES[c.companyType], c.city, c.since ? `${c.since} yılından beri` : '', c.capacityUnits ? `yılda ${c.capacityUnits} daire kapasite` : ''].filter(Boolean).map(esc).join(' · ')}</p>
  ${c.workCities.length ? `<p>Çalıştığı iller: ${c.workCities.map(esc).join(', ')}</p>` : ''}
  ${c.minM2 || c.maxM2 ? `<p>İlgilendiği arsa büyüklüğü: ${c.minM2 ? fmtNum(c.minM2) : '0'} – ${c.maxM2 ? fmtNum(c.maxM2) : '…'} m²</p>` : ''}
  ${c.about ? `<p class="note">${esc(c.about)}</p>` : ''}
  ${c.financeNote ? `<p><b>Finansal yeterlilik beyanı:</b> ${esc(c.financeNote)} <span class="mut">(firmanın beyanıdır, doğrulanmadı)</span></p>` : ''}
  <p class="mut">Güven puanı ${t.score}/100: ${t.parts.map((x) => `${esc(x.label)} ${x.n}`).join(', ') || 'henüz yok'}.</p>
  <h2>Projeler</h2>${projectList(c.projects, admin)}
  <h2>Değerlendirmeler</h2>
  ${revs.map((r) => `<div class="card"><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b><p>${esc(r.body) || '<span class="mut">Yorum yazılmadı</span>'}</p><p class="mut">${dateTR(r.at)}</p></div>`).join('') || '<p class="mut">Henüz değerlendirme yok. Yalnızca görüşmeye geçen arsa sahipleri değerlendirebilir.</p>'}
  ${admin ? '' : reportBtn('contractor', c.id)}`;
};

V.notif = () => `${backBtn()}<h1>Bildirimler</h1>
  ${S.notifications.map((x) => `<button class="card ${x.read ? '' : 'unread'}" data-act="openNote" data-link="${esc(x.link)}"><div class="row between"><b>${esc(x.title)}</b><span class="chip">${esc(NOTE_KIND[x.kind] || '')}</span></div><p class="mut">${esc(x.body)} · ${dateTR(x.at)}</p></button>`).join('') || '<p class="empty">Bildirim yok.</p>'}
  <p class="mut">Telefona anlık bildirim iPhone uygulamasının sonraki sürümünde gelecek. Şimdilik bildirimler burada ve uygulamayı açınca görünür.</p>`;

V.report = () => `${backBtn()}<h1>Sorun bildir</h1>
  <p class="mut">Bildiriminiz yalnızca yöneticiye gider, karşı taraf sizin bildirdiğinizi görmez.</p>
  <form data-form="report" class="card"><label for="rp_r">Neden</label><select id="rp_r" name="reason"><option value="">Seçin</option>${Object.entries(REPORT_REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label for="rp_n">Açıklama (isteğe bağlı)</label><textarea id="rp_n" name="note" maxlength="1000"></textarea>
    <div class="row"><button class="btn">Gönder</button></div></form>`;

V.contract = () => {
  const o = offer(nav.id);
  if (!o) return backBtn() + '<p class="empty">Teklif bulunamadı.</p>';
  const p = parcel(o.parcelId), c = contractor(o.contractorId), ct = o.contacts || {};
  const text = contractDraft(p, o, { owner: ct.owner_name, firm: c?.firm, yetkiNo: c?.yetkiNo });
  return `${backBtn()}<h1>Sözleşme taslağı</h1>
  <p class="note">Bu taslak kabul edilen teklife göre hazırlandı. Hukuki danışmanlık değildir. Kat karşılığı sözleşmesi noterde düzenleme şeklinde yapılmalı; imzadan önce avukata gösterin.</p>
  <pre class="draft" id="draftText">${esc(text)}</pre>
  <div class="row"><button class="btn" data-act="copyDraft">Metni kopyala</button></div>`;
};

V.account = () => {
  const p = S.profile || {};
  return `<h1>Hesabım</h1>
  <p class="mut">${esc(S.email)} · ${({ malik: 'Arsa sahibi', muteahhit: 'Müteahhit', admin: 'Yönetici' })[p.role] || ''}</p>
  <form data-form="account" class="card"><div class="grid2">
    <div><label for="a_name">Ad soyad</label><input id="a_name" name="name" value="${esc(p.name)}" required></div>
    <div><label for="a_phone">Telefon</label><input id="a_phone" name="phone" inputmode="tel" value="${esc(p.phone)}"></div>
    <div><label for="a_city">Şehir</label><input id="a_city" name="city" value="${esc(p.city)}"></div>
    <div><label for="a_mt">Üyelik</label><select id="a_mt" name="memberType"><option value="bireysel" ${p.member_type !== 'sirket' ? 'selected' : ''}>Bireysel</option><option value="sirket" ${p.member_type === 'sirket' ? 'selected' : ''}>Şirket</option></select></div>
    <div><label for="a_co">Şirket adı (şirket üyeliğinde)</label><input id="a_co" name="company" value="${esc(p.company || '')}"></div></div>
    <p class="mut">Telefonunuz yalnızca bir teklifte görüşmeye geçildiğinde karşı tarafa görünür. Telefon ve kimlik doğrulaması henüz yok; e-postanız kayıtta doğrulandı.</p>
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
    <label for="u_mt">Üyelik türü</label>
    <select id="u_mt" name="memberType"><option value="bireysel">Bireysel</option><option value="sirket">Şirket</option></select>
    <label for="u_co">Şirket adı (şirket üyeliğinde)</label><input id="u_co" name="company" autocomplete="organization">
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
  if (signed) { const un = S.notifications.filter((x) => !x.read).length; roleBar.insertAdjacentHTML('beforeend', `<button class="bell" data-act="notif" aria-label="Bildirimler${un ? `, ${un} okunmamış` : ''}">${ICON.bell}${un ? `<i>${un > 9 ? '9+' : un}</i>` : ''}</button>`); }
  const tabs = signed ? TABS[S.role] || [] : [];
  tabsEl.innerHTML = tabs.map(([v, label, icon]) => `<button data-tab="${v}" ${nav.view === v || (history[0]?.view === v) ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`).join('');
  main.innerHTML = signed ? (V[nav.view] || V.home)() : V.auth();
  afterRender();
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
  unlock: (d) => run(() => DB.unlockParcel(d.id), 'Kilit açıldı'),
  reload: async () => { if (await run(async () => {}) && !S.credits) toast('Henüz kullanılmamış kilit hakkı görünmüyor'); },
  flt: (d) => { nav.f[d.k] = d.f; nav.fOpen = true; render(); },
  fClear: () => { nav.f = null; nav.fOpen = true; render(); },
  fToggle: () => { nav.fOpen = !nav.fOpen; render(); },
  authMode: (d) => { nav = { view: 'auth', mode: d.m }; formErrors = []; render(); },
  firm: (d) => go('firm', { id: d.id }),
  notif: () => { go('notif'); if (S.notifications.some((x) => !x.read)) DB.markNotificationsRead().then(refresh).then(() => render()).catch(() => {}); },
  openNote: (d) => {
    const [k, id] = String(d.link || '').split(':');
    if (k === 'offer' && offer(id)) go('offer', { id });
    else if (k === 'parcel' && (parcel(id) || S.teasers.find((t) => t.id === id))) go('parcel', { id });
    else if (S.role === 'muteahhit') home('browse');
  },
  report: (d) => go('report', { type: d.type, id: d.id }),
  contract: (d) => go('contract', { id: d.id }),
  copyDraft: async () => { try { await navigator.clipboard.writeText(document.getElementById('draftText').textContent); toast('Taslak kopyalandı'); } catch { toast('Kopyalanamadı, metni seçip kopyalayın'); } },
  atab: (d) => { nav.atab = d.t; render(); },
  bMode: (d) => { nav.mode = d.m; render(); },
  setPStatus: (d) => run(() => DB.setParcelStatus(d.id, d.s), d.s === 'acik' ? 'İlan yayına alındı' : 'İlan gizlendi, teklife kapatıldı'),
  delDoc: (d) => run(() => DB.deleteParcelDoc(d.id), 'Silindi'),
  verParcel: (d) => run(() => DB.setParcelVerified(d.id, !!d.v), d.v ? 'Tapu kontrol edildi olarak işaretlendi' : 'Kontrol kaldırıldı'),
  removeParcel: (d) => run(() => DB.setParcelStatus(d.id, 'kaldirildi'), 'İlan kaldırıldı'),
  restoreParcel: (d) => run(() => DB.setParcelStatus(d.id, 'acik'), 'İlan geri yayınlandı'),
  verProject: (d) => run(() => DB.setProjectVerified(d.id, !!d.v), d.v ? 'Proje doğrulandı' : 'Doğrulama kaldırıldı'),
  ban: (d) => run(() => DB.setBanned(d.id, !!d.v), d.v ? 'Kullanıcı engellendi' : 'Engel kaldırıldı'),
  repStatus: (d) => run(() => DB.setReportStatus(d.id, d.s), 'Şikâyet güncellendi'),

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
  if (el.dataset.filter && nav.f) {
    nav.f[el.dataset.filter] = el.value;
    if (el.dataset.filter === 'city') nav.f.district = '';
    nav.fOpen = true; render(); return;
  }
  if (el.type !== 'file' || !el.files?.[0]) return;
  const file = el.files[0];
  if (file.size > MAX_MB * 1024 * 1024) { toast(`Dosya ${MAX_MB} MB'tan büyük olamaz`); el.value = ''; return; }
  if (el.dataset.act === 'addDoc') { const k = document.getElementById('pdockind')?.value || 'diger'; run(() => DB.addParcelDoc(S.uid, el.dataset.id, file, k), k === 'foto' ? 'Fotoğraf eklendi' : 'Belge eklendi'); }
  if (el.dataset.act === 'logo') { if (!/^image\//.test(file.type)) { toast('Logo bir resim dosyası olmalı'); return; } run(() => DB.setLogo(S.uid, file), 'Logo kaydedildi'); }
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
  const fdAll = new FormData(form);
  const fd = Object.fromEntries(fdAll);
  if (e.submitter?.name) fd[e.submitter.name] = e.submitter.value;
  const kind = form.dataset.form;
  if (kind === 'signin' || kind === 'signup') {
    if (busy) return;
    busy = true; document.body.classList.add('busy');
    const email = String(fd.email || '').trim();
    try {
      if (kind === 'signin') await DB.signIn({ email, password: fd.password });
      else {
        const r = await DB.signUp({ email, password: fd.password, name: String(fd.name || '').trim(), phone: String(fd.phone || '').trim(), role: fd.role, memberType: fd.memberType, company: String(fd.company || '').trim() });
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
    run(() => DB.updateProfile(S.uid, { name: String(fd.name).trim(), phone: String(fd.phone).trim(), city: String(fd.city).trim(),
      member_type: fd.memberType === 'sirket' ? 'sirket' : 'bireysel', company: String(fd.company || '').trim() }), 'Bilgileriniz kaydedildi');
    return;
  }
  if (kind === 'firm') {
    if (!String(fd.firm || '').trim()) { toast('Firma adını yazın'); return; }
    const yetkiNo = String(fd.yetkiNo || '').trim().toUpperCase();
    if (!/^[0-9A-Z/.-]{3,30}$/.test(yetkiNo)) { toast('Yetki belgesi numarasını yazın (rakam, harf ve - / . olabilir)'); return; }
    if (!fd.yetkiGrup) { toast('Yetki belgesi grubunu seçin'); return; }
    const minM2 = num(fd.minM2), maxM2 = num(fd.maxM2);
    if (minM2 && maxM2 && minM2 > maxM2) { toast('En az m² en çoktan büyük olamaz'); return; }
    run(() => DB.saveContractor(S.uid, { firm: fd.firm.trim(), person: fd.person.trim(), city: fd.city.trim(), since: num(fd.since), taxNo: fd.taxNo.trim(), yetkiNo, yetkiGrup: fd.yetkiGrup,
      companyType: fd.companyType || '', capacityUnits: num(fd.capacityUnits), minM2, maxM2,
      workCities: String(fd.workCities || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 30),
      useTypes: fdAll.getAll('useTypes'), models: fdAll.getAll('models'), about: String(fd.about || '').trim(), financeNote: String(fd.financeNote || '').trim() }), 'Firma bilgileri kaydedildi');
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
    const er = dec(fd.expectedRatio);
    if (er && (er <= 0 || er >= 100)) errs.push('Beklenen oran 1 ile 99 arasında olmalı.');
    const lat = String(fd.lat || '').trim() ? dec(fd.lat) : '', lng = String(fd.lng || '').trim() ? dec(fd.lng) : '';
    if ((lat === '') !== (lng === '')) errs.push('Konum için enlem ve boylamın ikisini de yazın ya da haritaya dokunun.');
    if (lat !== '' && (lat < 35 || lat > 43 || lng < 25 || lng > 45)) errs.push('Konum Türkiye içinde olmalı.');
    if (draftHolders.some((h) => !String(h.name).trim() || !shareFraction(h) || !Number.isInteger(Number(h.pay)) || !Number.isInteger(Number(h.payda)))) errs.push('Her hissedarın adını ve tam sayı payını yazın (örneğin 1/4).');
    if (!sharesCheck(draftHolders).ok) errs.push('Hissedar payları toplamı 1 olmalı (örneğin 2/4 + 1/4 + 1/4).');
    if (errs.length) { formErrors = errs; render(); window.scrollTo(0, 0); return; }
    const data = { title: fd.title.trim(), model: fd.model, useType: fd.useType || 'konut', city: fd.city.trim(), district: fd.district.trim(), hood: fd.hood.trim(), ada: fd.ada.trim(), parsel: fd.parsel.trim(),
      area: dec(fd.area), zoning: fd.zoning.trim(), floors: fd.floors.trim(), kaks: dec(fd.kaks) || '', taks: dec(fd.taks) || '', expect: fd.expect.trim(),
      hmax: String(fd.hmax || '').trim(), tapuType: fd.tapuType, tapuStatus: fd.tapuStatus, expectedRatio: er || '', lat, lng,
      status: fd.status === 'acik' || fd.status === 'taslak' ? fd.status : undefined };
    const id = await run(() => DB.saveParcel(nav.id, data, draftHolders), fd.status === 'acik' ? 'Arsa dosyası yayına alındı' : fd.status === 'taslak' ? 'Taslak kaydedildi' : 'Arsa dosyası kaydedildi');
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
    run(() => DB.addProject(S.uid, { name: fd.name.trim(), year: num(fd.year), units: num(fd.units), state: fd.state, city: String(fd.city || '').trim(), reference: String(fd.reference || '').trim() }), 'Proje eklendi');
  }
  if (kind === 'review') {
    const rating = Number(fd.rating);
    if (!(rating >= 1 && rating <= 5)) { toast('1 ile 5 arasında puan seçin'); return; }
    run(() => DB.addReview(form.dataset.id, form.dataset.cid, rating, String(fd.body || '').trim()), 'Değerlendirmeniz kaydedildi');
  }
  if (kind === 'report') {
    if (!fd.reason) { toast('Bir neden seçin'); return; }
    if (await run(() => DB.addReport(nav.type, nav.id, fd.reason, String(fd.note || '').trim()), 'Bildiriminiz yöneticiye iletildi')) back();
  }
});

// ---------------------------------------------------------------- açılış

// Çizimden sonra: fotoğraf küçük resimleri, haritalar, okundu bilgisi.
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletP) return leafletP;
  leafletP = new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = () => (window.L ? ok(window.L) : no(new Error('harita'))); js.onerror = () => { leafletP = null; no(new Error('harita')); };
    document.head.appendChild(js);
  });
  return leafletP;
}
const thumbCache = {};
function afterRender() {
  const imgs = [...main.querySelectorAll('img[data-thumb]')];
  const need = imgs.map((i) => i.dataset.thumb).filter((p) => !thumbCache[p]);
  const fill = () => imgs.forEach((i) => { if (thumbCache[i.dataset.thumb]) i.src = thumbCache[i.dataset.thumb]; });
  fill();
  if (need.length) DB.docUrls([...new Set(need)]).then((m) => { Object.assign(thumbCache, m); fill(); }).catch(() => {});
  const boxes = [...main.querySelectorAll('.map')];
  if (boxes.length) loadLeaflet().then((L) => boxes.forEach((el) => drawMap(L, el))).catch(() => boxes.forEach((el) => { el.classList.add('off'); el.textContent = 'Harita yüklenemedi.'; }));
  if (nav.view === 'offer') {
    const o = offer(nav.id);
    if (o && S.messages.some((m) => m.offerId === o.id && !m.mine && !m.readAt) && !afterRender.marking) {
      afterRender.marking = true;
      DB.markRead(o.id).then(refresh).catch(() => {}).finally(() => { afterRender.marking = false; });
    }
  }
}
function drawMap(L, el) {
  if (!el.isConnected || el._done) return;
  el._done = true;
  const pick = el.dataset.pick === '1';
  const pts = pick ? [] : JSON.parse(el.dataset.pts || '[]');
  const lat0 = pick ? Number(el.dataset.lat) : NaN, lng0 = pick ? Number(el.dataset.lng) : NaN;
  const center = pts.length ? [pts[0].lat, pts[0].lng] : Number.isFinite(lat0) && el.dataset.lat !== '' ? [lat0, lng0] : [39.0, 35.0];
  const m = L.map(el, { scrollWheelZoom: false }).setView(center, pts.length ? Number(el.dataset.zoom) || 12 : el.dataset.lat !== '' ? 15 : 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
  const group = [];
  for (const p of pts) {
    const mk = p.approx ? L.circle([p.lat, p.lng], { radius: 700, color: '#13315c', fillOpacity: 0.25 }) : L.marker([p.lat, p.lng]);
    mk.addTo(m).bindTooltip(p.title || '');
    if (p.id) mk.on('click', () => go('parcel', { id: p.id }));
    group.push([p.lat, p.lng]);
  }
  if (group.length > 1) m.fitBounds(group, { padding: [30, 30], maxZoom: 13 });
  if (pick) {
    let mk = el.dataset.lat !== '' ? L.marker([lat0, lng0]).addTo(m) : null;
    m.on('click', (e) => {
      const la = Math.round(e.latlng.lat * 1e6) / 1e6, ln = Math.round(e.latlng.lng * 1e6) / 1e6;
      if (mk) mk.setLatLng(e.latlng); else mk = L.marker(e.latlng).addTo(m);
      const a = document.getElementById('f_lat'), b = document.getElementById('f_lng');
      if (a) a.value = String(la).replace('.', ','); if (b) b.value = String(ln).replace('.', ',');
      if (draftParcel) { draftParcel.lat = a.value; draftParcel.lng = b.value; }
    });
  }
}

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
