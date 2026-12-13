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

export async function signUp({ email, password, name, phone, role, memberType, company }) {
  const redirect = location.origin + location.pathname;
  return check(await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect,
    data: { name, phone, role, member_type: memberType === 'sirket' ? 'sirket' : 'bireysel', company: company || '' } } }));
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
    yetkiNo: c.yetki_no || '', yetkiGrup: c.yetki_grup || '',
    companyType: c.company_type || '', workCities: c.work_cities || [], minM2: n(c.min_m2), maxM2: n(c.max_m2),
    useTypes: c.use_types || [], models: c.models || [], capacityUnits: n(c.capacity_units), financeNote: c.finance_note || '',
    about: c.about || '', logoPath: c.logo_path || '', logoUrl: c.logo_path ? logoUrl(c.logo_path) : '',
    projects: (c.contractor_projects || []).map((p) => ({ id: p.id, name: p.name, year: p.year, units: p.units, state: p.state || 'bitti',
      city: p.city || '', reference: p.reference || '', verified: !!p.verified })),
    docs, docPaths, docIds,
  };
}

function mapParcel(p) {
  return {
    id: p.id, ownerId: p.owner_id, title: p.title, model: p.model, useType: p.use_type || 'konut', city: p.city, district: p.district, hood: p.hood,
    ada: p.ada, parsel: p.parsel, area: n(p.area_m2), zoning: p.zoning, kaks: n(p.kaks), taks: n(p.taks), floors: p.floors,
    expect: p.expect, status: p.status, created: day(p.published_at || p.created_at), holderCount: p.holder_count,
    hmax: p.hmax || '', tapuType: p.tapu_type || 'mustakil', tapuStatus: p.tapu_status || 'tapulu', expectedRatio: n(p.expected_ratio),
    lat: n(p.lat), lng: n(p.lng), ownerVerified: !!p.owner_verified,
    holders: (p.parcel_holders || []).map((h) => ({ id: h.id, name: h.name, pay: h.pay, payda: h.payda })),
    docs: (p.parcel_docs || []).map((d) => d.name), docRows: (p.parcel_docs || []).filter((d) => d.kind !== 'foto').map((d) => ({ id: d.id, name: d.name, path: d.path, kind: d.kind || 'diger', private: !!d.private })),
    photos: (p.parcel_docs || []).filter((d) => d.kind === 'foto').map((d) => ({ id: d.id, name: d.name, path: d.path })),
  };
}

function mapOffer(o) {
  return {
    id: o.id, parcelId: o.parcel_id, contractorId: o.contractor_id, ratio: n(o.ratio), totalUnits: n(o.total_units),
    ownerUnits: n(o.owner_units), unitType: o.unit_type, unitNet: n(o.unit_net_m2), months: n(o.months),
    guaranteeType: o.guarantee_type, guaranteeAmount: n(o.guarantee_amount), rentAid: n(o.rent_aid_monthly),
    cash: n(o.cash), cashDir: o.cash_dir, price: n(o.price), payment: o.payment, note: o.note, status: o.status,
    created: day(o.created_at), startDate: o.start_date || '', validUntil: o.valid_until || '', unitDetails: o.unit_details || '',
    commercialShare: o.commercial_share || '', techSpec: o.tech_spec || '', financeModel: o.finance_model || '',
  };
}

// Kilitli vitrin: müteahhit, kilidini açmadığı arsanın yalnızca genel bilgilerini görür (ada, parsel, mahalle yok).
function mapTeaser(p) {
  return {
    id: p.id, title: p.title, model: p.model, useType: p.use_type || 'konut', city: p.city, district: p.district, area: n(p.area_m2), zoning: p.zoning,
    kaks: n(p.kaks), taks: n(p.taks), floors: p.floors, expect: p.expect, holderCount: p.holder_count, docCount: p.doc_count,
    hmax: p.hmax || '', tapuType: p.tapu_type || 'mustakil', tapuStatus: p.tapu_status || 'tapulu', expectedRatio: n(p.expected_ratio),
    lat: n(p.approx_lat), lng: n(p.approx_lng), approx: true, ownerVerified: !!p.owner_verified, photoCount: Number(p.photo_count) || 0,
    created: day(p.created_at), unlocked: !!p.unlocked, offered: !!p.offered,
  };
}

// Ücretsiz deneme: yönetici yetki belgesini onayladığı gün başlar, 15 gün ve en çok 10 kilit.
function mapTrial(rows) {
  const t = (Array.isArray(rows) ? rows[0] : rows) || {};
  const ends = t.ends_at ? new Date(t.ends_at) : null;
  return { hasYetki: !!t.has_yetki, approved: !!t.approved, ends, endsText: ends ? day(t.ends_at) : '',
    freeLeft: Number(t.free_left) || 0 };
}

export async function loadAll(uid) {
  const [prof, cons, pars, offs, msgs, teas, cred, trial, revs, notes, reps] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
    sb.from('contractors').select('*, contractor_projects(*), contractor_docs(*)'),
    sb.from('parcels').select('*, parcel_holders(*), parcel_docs(*)').order('created_at', { ascending: false }),
    sb.from('offers').select('*').order('created_at', { ascending: false }),
    sb.from('messages').select('*').order('created_at', { ascending: true }),
    sb.rpc('open_parcels'),
    sb.rpc('my_credits'),
    sb.rpc('my_trial'),
    sb.from('reviews').select('*'),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('reports').select('*').order('created_at', { ascending: false }),
  ]);
  for (const r of [prof, cons, pars, offs, msgs, teas, cred, trial, revs, notes, reps]) if (r.error) throw r.error;
  let users = [], stats = null;
  if (prof.data?.role === 'admin') {
    users = check(await sb.from('profiles').select('*').order('created_at', { ascending: false }));
    stats = check(await sb.rpc('admin_stats'));
  }
  const parcels = pars.data.map(mapParcel);
  const offers = offs.data.map(mapOffer);
  const ownerOf = Object.fromEntries(parcels.map((p) => [p.id, p.ownerId]));
  const offerParcel = Object.fromEntries(offers.map((o) => [o.id, o.parcelId]));
  const messages = msgs.data.map((m) => ({
    id: m.id, offerId: m.offer_id, body: m.body, at: day(m.created_at), mine: m.sender_id === uid, readAt: m.read_at || '',
    from: m.sender_id === ownerOf[offerParcel[m.offer_id]] ? 'malik' : 'muteahhit',
  }));
  // Görüşmeye geçilen tekliflerde iki tarafın adı ve telefonu
  await Promise.all(offers.filter((o) => o.status === 'kabul').map(async (o) => {
    const { data } = await sb.rpc('offer_contacts', { oid: o.id });
    o.contacts = data?.[0] || null;
  }));
  return { profile: prof.data, contractors: cons.data.map(mapContractor), parcels, offers, messages,
    teasers: (teas.data || []).map(mapTeaser), credits: Number(cred.data) || 0, trial: mapTrial(trial.data),
    reviews: (revs.data || []).map((r) => ({ id: r.id, offerId: r.offer_id, contractorId: r.contractor_id, authorId: r.author_id, rating: r.rating, body: r.body, at: day(r.created_at) })),
    notifications: (notes.data || []).map((x) => ({ id: x.id, kind: x.kind, title: x.title, body: x.body, link: x.link, read: !!x.read_at, at: day(x.created_at) })),
    reports: (reps.data || []).map((x) => ({ id: x.id, reporterId: x.reporter_id, targetType: x.target_type, targetId: x.target_id, reason: x.reason, note: x.note, status: x.status, at: day(x.created_at) })),
    users: users.map((u) => ({ id: u.id, name: u.name, role: u.role, banned: !!u.banned, memberType: u.member_type || 'bireysel', company: u.company || '', at: day(u.created_at) })),
    stats };
}

// ---------------------------------------------------------------- yazma

export async function updateProfile(uid, patch) {
  check(await sb.from('profiles').update(patch).eq('id', uid));
}

export async function saveParcel(id, data, holders) {
  const row = {
    title: data.title, model: data.model, city: data.city, district: data.district, hood: data.hood, ada: data.ada, parsel: data.parsel,
    use_type: data.useType || 'konut', area_m2: data.area, zoning: data.zoning, floors: data.floors, kaks: data.kaks === '' ? null : data.kaks,
    taks: data.taks === '' ? null : data.taks, expect: data.expect,
    hmax: data.hmax || '', tapu_type: data.tapuType || 'mustakil', tapu_status: data.tapuStatus || 'tapulu',
    expected_ratio: Number(data.expectedRatio) > 0 ? Number(data.expectedRatio) : null,
    lat: data.lat === '' || data.lat == null ? null : Number(data.lat), lng: data.lng === '' || data.lng == null ? null : Number(data.lng),
  };
  if (data.status) row.status = data.status;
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
    start_date: o.startDate || null, valid_until: o.validUntil || null, unit_details: o.unitDetails || '',
    commercial_share: o.commercialShare || '', tech_spec: o.techSpec || '', finance_model: o.financeModel || '',
  };
}

// Aynı arsaya tek teklif: daha önce geri çekilmiş teklif varsa onu günceller.
export async function saveOffer(existingId, parcelId, o) {
  const row = { ...offerRow(o), status: 'gonderildi' };
  if (existingId) { check(await sb.from('offers').update(row).eq('id', existingId)); return existingId; }
  return check(await sb.from('offers').insert({ ...row, parcel_id: parcelId }).select('id').single()).id;
}

// Kullanılmamış bir kilit hakkını bu arsa için harcar (hak iPhone uygulamasından satın alınır).
export async function unlockParcel(pid) {
  check(await sb.rpc('unlock_parcel', { pid }));
}

export async function setOfferStatus(id, status) {
  check(await sb.from('offers').update({ status }).eq('id', id));
}

export async function sendMessage(offerId, body) {
  check(await sb.from('messages').insert({ offer_id: offerId, body }));
}

export async function saveContractor(uid, c) {
  check(await sb.from('contractors').upsert({ user_id: uid, firm: c.firm, person: c.person, city: c.city, since: c.since || null, tax_no: c.taxNo || '',
    yetki_no: String(c.yetkiNo || '').trim().toUpperCase(), yetki_grup: c.yetkiGrup || '',
    company_type: c.companyType || '', work_cities: c.workCities || [], min_m2: Number(c.minM2) > 0 ? Number(c.minM2) : null,
    max_m2: Number(c.maxM2) > 0 ? Number(c.maxM2) : null, use_types: c.useTypes || [], models: c.models || [],
    capacity_units: Number(c.capacityUnits) > 0 ? Number(c.capacityUnits) : null, finance_note: c.financeNote || '', about: c.about || '' }));
}
export async function setContractorStatus(id, status) {
  check(await sb.from('contractors').update({ status }).eq('user_id', id));
}
export async function addProject(uid, p) {
  check(await sb.from('contractor_projects').insert({ user_id: uid, name: p.name, year: p.year || null, units: p.units || 0,
    state: p.state === 'devam' ? 'devam' : 'bitti', city: p.city || '', reference: p.reference || '' }));
}

const safe = (name) => String(name).normalize('NFKD').replace(/[^\w.-]+/g, '-').slice(-80) || 'belge';
const rnd = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

async function upload(uid, file) {
  const path = `${uid}/${rnd()}-${safe(file.name)}`;
  check(await sb.storage.from('belgeler').upload(path, file, { upsert: false, contentType: file.type || undefined }));
  return path;
}

export async function addParcelDoc(uid, parcelId, file, kind = 'diger') {
  const path = await upload(uid, file);
  check(await sb.from('parcel_docs').insert({ parcel_id: parcelId, name: file.name, path, kind }));
}
export async function deleteParcelDoc(id) {
  check(await sb.from('parcel_docs').delete().eq('id', id));
}

export async function setContractorDoc(uid, kind, file, oldId) {
  const path = await upload(uid, file);
  if (oldId) check(await sb.from('contractor_docs').delete().eq('id', oldId));
  check(await sb.from('contractor_docs').insert({ user_id: uid, kind, path }));
}

export async function docUrl(path) {
  return check(await sb.storage.from('belgeler').createSignedUrl(path, 300)).signedUrl;
}

export async function docUrls(paths) {
  if (!paths.length) return {};
  const rows = check(await sb.storage.from('belgeler').createSignedUrls(paths, 600));
  return Object.fromEntries((rows || []).filter((r) => r.signedUrl).map((r) => [r.path, r.signedUrl]));
}

// Firma logosu: herkese açık "logolar" deposu
export function logoUrl(path) {
  return sb.storage.from('logolar').getPublicUrl(path).data.publicUrl;
}
export async function setLogo(uid, file) {
  const path = `${uid}/${rnd()}-${safe(file.name)}`;
  check(await sb.storage.from('logolar').upload(path, file, { upsert: false, contentType: file.type || undefined }));
  check(await sb.from('contractors').update({ logo_path: path }).eq('user_id', uid));
}

// ---------------------------------------------------------------- 1. aşama: okundu, bildirim, değerlendirme, şikâyet, yönetici

export async function markRead(oid) { check(await sb.rpc('mark_read', { oid })); }
export async function markNotificationsRead() { check(await sb.rpc('mark_notifications_read')); }
export async function addReview(offerId, contractorId, rating, body) {
  check(await sb.from('reviews').insert({ offer_id: offerId, contractor_id: contractorId, rating, body: body || '' }));
}
export async function addReport(targetType, targetId, reason, note) {
  check(await sb.from('reports').insert({ target_type: targetType, target_id: targetId, reason, note: note || '' }));
}
export async function setReportStatus(id, status) {
  check(await sb.from('reports').update({ status, handled_at: new Date().toISOString() }).eq('id', id));
}
export async function setBanned(id, banned) { check(await sb.from('profiles').update({ banned }).eq('id', id)); }
export async function setParcelVerified(id, v) { check(await sb.from('parcels').update({ owner_verified: v }).eq('id', id)); }
export async function setProjectVerified(id, v) { check(await sb.from('contractor_projects').update({ verified: v }).eq('id', id)); }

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
  if (/contractors_yetki_no_uniq/.test(m)) return 'Bu yetki belgesi numarası başka bir hesapta kayıtlı.';
  if (/contractors_yetki_check/.test(m)) return 'Yetki belgesi numarasını kontrol edin (yalnızca rakam, harf ve - / .).';
  if (/Önce yetki belgesi numaranızı girin/.test(m)) return 'Kilidi açmak için önce Firmam bölümüne yetki belgesi numaranızı girin.';
  if (/Önce firma bilgilerinizi kaydedin/.test(m)) return 'Kilidi açmak için önce Firmam bölümünü doldurun.';
  if (/Yetki belgesi numarası girilmeden onaylanamaz/.test(m)) return 'Yetki belgesi numarası girilmemiş firma onaylanamaz.';
  if (/reviews_offer_id_key/.test(m)) return 'Bu teklif için zaten değerlendirme yaptınız.';
  if (/parcels_owner_id_city_district_ada_parsel_key|duplicate key/i.test(m)) return 'Bu ada ve parsel için zaten bir dosyanız var.';
  if (/Kilit hakkınız yok/.test(m)) return 'Kilit hakkınız yok. Kilidi Arsa Teklif iPhone uygulamasından açabilirsiniz.';
  if (/row-level security policy for table "offers"/.test(m)) return 'Teklif vermek için önce bu arsanın kilidini açın.';
  if (/Hesabınız engellendi/.test(m)) return 'Hesabınız yönetici tarafından engellendi. Destek için bizimle iletişime geçin.';
  if (/yönetici tarafından kaldırıldı/.test(m)) return 'Bu ilan yönetici tarafından kaldırıldı.';
  if (/Teklifin geçerlilik süresi dolmuş/.test(m)) return 'Bu teklifin geçerlilik süresi dolmuş. Müteahhitten güncellemesini isteyin.';
  if (/parcels_ilan_check/.test(m)) return 'İlan bilgilerini kontrol edin: konum Türkiye içinde, beklenen oran 1 ile 99 arasında olmalı.';
  if (/contractors_profile_check/.test(m)) return 'Firma bilgilerini kontrol edin: en az m² en çoktan büyük olamaz.';
  if (/row-level security policy for table "reviews"/.test(m)) return 'Yalnızca görüşmeye geçtiğiniz müteahhidi değerlendirebilirsiniz.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Bağlantı kurulamadı. İnternetinizi kontrol edin.';
  return m || 'Bir hata oluştu.';
}
