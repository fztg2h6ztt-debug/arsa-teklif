// Supabase ile konuşan katman. Görünümler (app.js) yalnızca buradaki düz nesneleri kullanır.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const sb = globalThis.__ARSA_SB__ || createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const day = (ts) => {
  if (!ts) return '';
  const x = new Date(ts);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const n = (v) => (v == null ? '' : Number(v));
const fileName = (path) => String(path || '').split('/').pop().replace(/^[a-z0-9]{8}-/, '');

function check({ data, error }) {
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- oturum

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session;
}
export const onAuth = (fn) => sb.auth.onAuthStateChange((ev, s) => fn(ev, s));

export async function signUp({ email, password, name, phone, role }) {
  const redirect = location.origin + location.pathname;
  return check(await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect, data: { name, phone, role } } }));
}
export async function signIn({ email, password }) {
  return check(await sb.auth.signInWithPassword({ email, password }));
}
export const signOut = () => sb.auth.signOut();

// ---------------------------------------------------------------- okuma

function mapContractor(c) {
  const docs = { vergi: '', sicil: '', yetki: '' }, docPaths = {}, docIds = {};
  for (const d of c.contractor_docs || []) { docs[d.kind] = fileName(d.path); docPaths[d.kind] = d.path; docIds[d.kind] = d.id; }
  return {
    id: c.user_id, firm: c.firm, person: c.person, city: c.city, since: c.since || '', taxNo: c.tax_no, status: c.status,
    projects: (c.contractor_projects || []).map((p) => ({ id: p.id, name: p.name, year: p.year, units: p.units })),
    docs, docPaths, docIds,
  };
}

function mapParcel(p) {
  return {
    id: p.id, ownerId: p.owner_id, title: p.title, model: p.model, city: p.city, district: p.district, hood: p.hood,
    ada: p.ada, parsel: p.parsel, area: n(p.area_m2), zoning: p.zoning, kaks: n(p.kaks), taks: n(p.taks), floors: p.floors,
    expect: p.expect, status: p.status, created: day(p.created_at), holderCount: p.holder_count,
    holders: (p.parcel_holders || []).map((h) => ({ id: h.id, name: h.name, pay: h.pay, payda: h.payda })),
    docs: (p.parcel_docs || []).map((d) => d.name), docRows: (p.parcel_docs || []).map((d) => ({ id: d.id, name: d.name, path: d.path })),
  };
}

function mapOffer(o) {
  return {
    id: o.id, parcelId: o.parcel_id, contractorId: o.contractor_id, ratio: n(o.ratio), totalUnits: n(o.total_units),
    ownerUnits: n(o.owner_units), unitType: o.unit_type, unitNet: n(o.unit_net_m2), months: n(o.months),
    guaranteeType: o.guarantee_type, guaranteeAmount: n(o.guarantee_amount), rentAid: n(o.rent_aid_monthly),
    cash: n(o.cash), cashDir: o.cash_dir, price: n(o.price), payment: o.payment, note: o.note, status: o.status,
    created: day(o.created_at),
  };
}

export async function loadAll(uid) {
  const [prof, cons, pars, offs, msgs] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
    sb.from('contractors').select('*, contractor_projects(*), contractor_docs(*)'),
    sb.from('parcels').select('*, parcel_holders(*), parcel_docs(*)').order('created_at', { ascending: false }),
    sb.from('offers').select('*').order('created_at', { ascending: false }),
    sb.from('messages').select('*').order('created_at', { ascending: true }),
  ]);
  for (const r of [prof, cons, pars, offs, msgs]) if (r.error) throw r.error;
  const parcels = pars.data.map(mapParcel);
  const offers = offs.data.map(mapOffer);
  const ownerOf = Object.fromEntries(parcels.map((p) => [p.id, p.ownerId]));
  const offerParcel = Object.fromEntries(offers.map((o) => [o.id, o.parcelId]));
  const messages = msgs.data.map((m) => ({
    id: m.id, offerId: m.offer_id, body: m.body, at: day(m.created_at),
    from: m.sender_id === ownerOf[offerParcel[m.offer_id]] ? 'malik' : 'muteahhit',
  }));
  // Görüşmeye geçilen tekliflerde iki tarafın adı ve telefonu
  await Promise.all(offers.filter((o) => o.status === 'kabul').map(async (o) => {
    const { data } = await sb.rpc('offer_contacts', { oid: o.id });
    o.contacts = data?.[0] || null;
  }));
  return { profile: prof.data, contractors: cons.data.map(mapContractor), parcels, offers, messages };
}

// ---------------------------------------------------------------- yazma

export async function updateProfile(uid, patch) {
  check(await sb.from('profiles').update(patch).eq('id', uid));
}

export async function saveParcel(id, data, holders) {
  const row = {
    title: data.title, model: data.model, city: data.city, district: data.district, hood: data.hood, ada: data.ada, parsel: data.parsel,
    area_m2: data.area, zoning: data.zoning, floors: data.floors, kaks: data.kaks === '' ? null : data.kaks,
    taks: data.taks === '' ? null : data.taks, expect: data.expect,
  };
  let pid = id;
  if (pid) check(await sb.from('parcels').update(row).eq('id', pid));
  else pid = check(await sb.from('parcels').insert(row).select('id').single()).id;
  check(await sb.from('parcel_holders').delete().eq('parcel_id', pid));
  const hs = holders.map((h) => ({ parcel_id: pid, name: String(h.name).trim(), pay: Number(h.pay), payda: Number(h.payda) }));
  if (hs.length) check(await sb.from('parcel_holders').insert(hs));
  return pid;
}

export async function setParcelStatus(id, status) {
  check(await sb.from('parcels').update({ status }).eq('id', id));
}

function offerRow(o) {
  const z = (v) => (Number(v) > 0 ? Number(v) : null);
  return {
    ratio: z(o.ratio), total_units: z(o.totalUnits), owner_units: z(o.ownerUnits), unit_type: o.unitType || '',
    unit_net_m2: z(o.unitNet), months: z(o.months), guarantee_type: o.guaranteeType || 'yok',
    guarantee_amount: Number(o.guaranteeAmount) || 0, rent_aid_monthly: Number(o.rentAid) || 0, cash: Number(o.cash) || 0,
    cash_dir: o.cashDir || 'muteahhit_oder', price: z(o.price), payment: o.payment || 'pesin', note: o.note || '',
  };
}

// Aynı arsaya tek teklif: daha önce geri çekilmiş teklif varsa onu günceller.
export async function saveOffer(existingId, parcelId, o) {
  const row = { ...offerRow(o), status: 'gonderildi' };
  if (existingId) { check(await sb.from('offers').update(row).eq('id', existingId)); return existingId; }
  return check(await sb.from('offers').insert({ ...row, parcel_id: parcelId }).select('id').single()).id;
}

export async function setOfferStatus(id, status) {
  check(await sb.from('offers').update({ status }).eq('id', id));
}

export async function sendMessage(offerId, body) {
  check(await sb.from('messages').insert({ offer_id: offerId, body }));
}

export async function saveContractor(uid, c) {
  check(await sb.from('contractors').upsert({ user_id: uid, firm: c.firm, person: c.person, city: c.city, since: c.since || null, tax_no: c.taxNo || '' }));
}
export async function setContractorStatus(id, status) {
  check(await sb.from('contractors').update({ status }).eq('user_id', id));
}
export async function addProject(uid, p) {
  check(await sb.from('contractor_projects').insert({ user_id: uid, name: p.name, year: p.year || null, units: p.units || 0 }));
}

const safe = (name) => String(name).normalize('NFKD').replace(/[^\w.-]+/g, '-').slice(-80) || 'belge';
const rnd = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

async function upload(uid, file) {
  const path = `${uid}/${rnd()}-${safe(file.name)}`;
  check(await sb.storage.from('belgeler').upload(path, file, { upsert: false, contentType: file.type || undefined }));
  return path;
}

export async function addParcelDoc(uid, parcelId, file) {
  const path = await upload(uid, file);
  check(await sb.from('parcel_docs').insert({ parcel_id: parcelId, name: file.name, path }));
}

export async function setContractorDoc(uid, kind, file, oldId) {
  const path = await upload(uid, file);
  if (oldId) check(await sb.from('contractor_docs').delete().eq('id', oldId));
  check(await sb.from('contractor_docs').insert({ user_id: uid, kind, path }));
}

export async function docUrl(path) {
  return check(await sb.storage.from('belgeler').createSignedUrl(path, 300)).signedUrl;
}

export async function deleteAccount() {
  check(await sb.rpc('delete_account'));
  await sb.auth.signOut();
}

// Hata iletilerini Türkçeleştir
export function errText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'E-posta ya da şifre yanlış.';
  if (/Email not confirmed/i.test(m)) return 'E-postanız henüz doğrulanmadı. Gelen kutunuzdaki bağlantıya dokunun.';
  if (/already registered|already been registered/i.test(m)) return 'Bu e-postayla zaten kayıt var. Giriş yapın.';
  if (/Password should be at least/i.test(m)) return 'Şifre en az 6 karakter olmalı.';
  if (/rate limit|too many/i.test(m)) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.';
  if (/parcels_owner_id_city_district_ada_parsel_key|duplicate key/i.test(m)) return 'Bu ada ve parsel için zaten bir dosyanız var.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Bağlantı kurulamadı. İnternetinizi kontrol edin.';
  return m || 'Bir hata oluştu.';
}
