// Testler için bellekte çalışan sahte Supabase istemcisi. Sütun adlarını gerçek şemaya göre denetler.
const COLS = {
  contractor_docs: 'id,user_id,kind,path,created_at',
  contractor_projects: 'id,user_id,name,year,units,photo_path,state,city,reference,verified',
  contractors: 'user_id,firm,person,city,since,tax_no,yetki_no,yetki_grup,status,verified_at,verified_by,created_at,company_type,work_cities,min_m2,max_m2,use_types,models,capacity_units,finance_note,about,logo_path',
  messages: 'id,offer_id,sender_id,body,created_at,read_at',
  offers: 'id,parcel_id,contractor_id,ratio,total_units,owner_units,unit_type,unit_net_m2,months,guarantee_type,guarantee_amount,rent_aid_monthly,cash,cash_dir,price,payment,note,status,created_at,updated_at,start_date,valid_until,unit_details,commercial_share,tech_spec,finance_model',
  parcel_docs: 'id,parcel_id,kind,name,path,created_at,private',
  parcel_holders: 'id,parcel_id,name,pay,payda,user_id',
  parcels: 'id,owner_id,title,model,use_type,city,district,hood,ada,parsel,area_m2,zoning,kaks,taks,floors,expect,status,holder_count,created_at,hmax,tapu_type,tapu_status,expected_ratio,lat,lng,owner_verified,published_at',
  profiles: 'id,role,name,phone,city,created_at,member_type,company,banned',
  reviews: 'id,offer_id,contractor_id,author_id,rating,body,created_at',
  notifications: 'id,user_id,kind,title,body,link,read_at,created_at',
  reports: 'id,reporter_id,target_type,target_id,reason,note,status,handled_at,created_at',
};
const KEY = { contractors: 'user_id' };
const REL = { // child table -> fk column, parent table
  contractor_projects: ['user_id', 'contractors'], contractor_docs: ['user_id', 'contractors'],
  parcel_holders: ['parcel_id', 'parcels'], parcel_docs: ['parcel_id', 'parcels'],
};

export function makeFake() {
  const T = Object.fromEntries(Object.keys(COLS).map((t) => [t, []]));
  let user = null;
  const listeners = [];
  const users = {};
  let n = 0;
  const id = () => `id${++n}`;
  const now = () => new Date(Date.now() + n * 1000).toISOString();
  const err = (m) => ({ data: null, error: { message: m } });
  const checkCols = (t, row) => { for (const k of Object.keys(row)) if (!COLS[t].split(',').includes(k)) throw new Error(`Bilinmeyen sütun ${t}.${k}`); };
  const defaults = (t, r) => {
    const uid = user?.id;
    const base = { created_at: now() };
    if (COLS[t].startsWith('id,')) base.id = id();
    if (t === 'parcels') Object.assign(base, { owner_id: uid, use_type: 'konut', status: 'acik', holder_count: 0, hood: '', zoning: '', floors: '', expect: '' });
    if (t === 'offers') Object.assign(base, { contractor_id: uid, status: 'gonderildi' });
    if (t === 'messages') base.sender_id = uid;
    if (t === 'contractors') Object.assign(base, { status: 'eksik', person: '', city: '', tax_no: '', yetki_no: '', yetki_grup: '' });
    if (t === 'parcel_docs') { base.kind = 'diger'; base.private = ['tapu', 'kimlik'].includes(r.kind); }
    if (t === 'contractors') Object.assign(base, { work_cities: [], use_types: [], models: [], company_type: '', about: '', finance_note: '' });
    if (t === 'contractor_projects') Object.assign(base, { state: 'bitti', city: '', reference: '', verified: false });
    if (t === 'reviews') base.author_id = uid;
    if (t === 'reports') Object.assign(base, { reporter_id: uid, status: 'acik' });
    return { ...base, ...r };
  };
  // Kilit (migrations/20261213_kilit.sql taklidi): müteahhit kilidi açmadığı arsanın satırını ve belgesini göremez.
  const unlocks = []; // { user_id, parcel_id }
  const credits = {}; // user_id -> kullanılmamış hak
  const trials = {}; // yetki_no -> { started, used }  (onaylanınca başlar, 15 gün, en çok 10)
  const DAY = 86400000;
  const myCon = () => T.contractors.find((c) => c.user_id === user?.id);
  const trialOf = (c) => {
    if (!c || !c.yetki_no || c.status !== 'onayli') return null;
    if (!trials[c.yetki_no]) trials[c.yetki_no] = { started: Date.now(), used: 0 };
    return trials[c.yetki_no];
  };
  const freeLeft = (c) => { const t = trialOf(c); return t && Date.now() < t.started + 15 * DAY ? Math.max(0, 10 - t.used) : 0; };
  const isCon = () => T.contractors.some((c) => c.user_id === user?.id);
  const hasUnlock = (pid) => unlocks.some((u) => u.user_id === user?.id && u.parcel_id === pid);
  const offered = (pid) => T.offers.some((o) => o.parcel_id === pid && o.contractor_id === user?.id);
  const role = () => T.profiles.find((x) => x.id === user?.id)?.role;
  const seesParcel = (pid) => {
    const p = T.parcels.find((x) => x.id === pid);
    return !!p && (p.owner_id === user?.id || role() === 'admin' || hasUnlock(pid) || offered(pid));
  };
  const seesDoc = (d) => { const p = T.parcels.find((x) => x.id === d.parcel_id); return !!p && (p.owner_id === user?.id || role() === 'admin' || (!d.private && seesParcel(d.parcel_id))); };
  const notify = (uid, kind, title, body, link) => T.notifications.push({ id: id(), user_id: uid, kind, title, body, link, read_at: null, created_at: now() });
  const recount = () => { for (const p of T.parcels) p.holder_count = T.parcel_holders.filter((h) => h.parcel_id === p.id).length; };

  function query(t) {
    let op = 'select', payload = null, sel = '*', filters = [], single = null, ret = false, upsert = false;
    const q = {
      select(s = '*') { if (op === 'select') sel = s; else { ret = true; sel = s; } return q; },
      insert(r) { op = 'insert'; payload = r; return q; },
      upsert(r) { op = 'insert'; upsert = true; payload = r; return q; },
      update(r) { op = 'update'; payload = r; return q; },
      delete() { op = 'delete'; return q; },
      eq(c, v) { filters.push([c, v]); return q; },
      order() { return q; },
      single() { single = 'one'; return q; },
      maybeSingle() { single = 'maybe'; return q; },
      limit() { return q; },
      then(res, rej) { return Promise.resolve().then(exec).then(res, rej); },
    };
    const match = (r) => filters.every(([c, v]) => r[c] === v);
    const embed = (r) => {
      const out = { ...r };
      for (const m of sel.matchAll(/(\w+)\(\*\)/g)) {
        const child = m[1], [fk] = REL[child];
        out[child] = T[child].filter((c) => c[fk] === r[KEY[t] || 'id']).map((c) => ({ ...c }));
      }
      return out;
    };
    function exec() {
      try {
        let rows;
        if (op === 'select') rows = T[t].filter(match)
          .filter((r) => (t === 'parcels' ? seesParcel(r.id) : t === 'parcel_docs' ? seesDoc(r) : t === 'notifications' ? r.user_id === user?.id
            : t === 'reports' ? r.reporter_id === user?.id || role() === 'admin' : t === 'profiles' ? r.id === user?.id || role() === 'admin' : true))
          .map(embed).map((r) => (r.parcel_docs ? { ...r, parcel_docs: r.parcel_docs.filter(seesDoc) } : r));
        else if (op === 'insert') {
          rows = [];
          for (const r of [].concat(payload)) {
            checkCols(t, r);
            const k = KEY[t] || 'id';
            const ex = upsert && T[t].find((x) => x[k] === r[k]);
            if (ex) { Object.assign(ex, r); rows.push(ex); continue; }
            if (t === 'offers' && !hasUnlock(r.parcel_id)) return err('new row violates row-level security policy for table "offers"');
            if (t === 'offers' && T.offers.some((o) => o.parcel_id === r.parcel_id && o.contractor_id === (r.contractor_id || user.id))) return err('duplicate key value violates unique constraint "offers_parcel_id_contractor_id_key"');
            if (t === 'reviews') {
              const o = T.offers.find((x) => x.id === r.offer_id);
              const p = o && T.parcels.find((x) => x.id === o.parcel_id);
              if (!o || o.status !== 'kabul' || p.owner_id !== user.id || o.contractor_id !== r.contractor_id) return err('new row violates row-level security policy for table "reviews"');
              if (T.reviews.some((x) => x.offer_id === r.offer_id)) return err('duplicate key value violates unique constraint "reviews_offer_id_key"');
            }
            const row = defaults(t, r); T[t].push(row); rows.push(row);
            if (t === 'offers') { const p = T.parcels.find((x) => x.id === row.parcel_id); notify(p.owner_id, 'yeni_teklif', 'Arsanıza yeni teklif geldi', p.title, 'offer:' + row.id); }
            if (t === 'parcels' && row.status === 'acik') row.published_at = now();
          }
          recount();
        } else if (op === 'update') {
          checkCols(t, payload);
          rows = T[t].filter(match); for (const r of rows) {
            if (t === 'parcels' && payload.status === 'acik' && r.status !== 'acik') r.published_at = now();
            if (t === 'offers' && payload.status === 'kabul' && r.status !== 'kabul') { const p = T.parcels.find((x) => x.id === r.parcel_id); notify(r.contractor_id, 'teklif_kabul', 'Teklifiniz kabul edildi', p.title, 'offer:' + r.id); }
            Object.assign(r, payload);
          }
        } else {
          rows = T[t].filter(match); T[t] = T[t].filter((r) => !match(r)); recount();
        }
        let data = op === 'select' || ret ? rows.map((r) => ({ ...r })) : null;
        if (single === 'one') { if (!data || data.length !== 1) return err('JSON object requested, multiple (or no) rows returned'); data = data[0]; }
        if (single === 'maybe') data = data?.[0] || null;
        return { data, error: null };
      } catch (e) { return err(e.message); }
    }
    return q;
  }

  const sb = {
    T, users, credits, unlocks, trials,
    from: (t) => { if (!COLS[t]) throw new Error('tablo yok ' + t); return query(t); },
    rpc: async (name, args) => {
      if (name === 'offer_contacts') {
        const o = T.offers.find((x) => x.id === args.oid && x.status === 'kabul'); if (!o) return { data: [], error: null };
        const p = T.parcels.find((x) => x.id === o.parcel_id);
        const po = T.profiles.find((x) => x.id === p.owner_id), pc = T.profiles.find((x) => x.id === o.contractor_id);
        return { data: [{ owner_name: po.name, owner_phone: po.phone, contractor_name: pc.name, contractor_phone: pc.phone }], error: null };
      }
      if (name === 'open_parcels') {
        if (!isCon() && role() !== 'admin') return { data: [], error: null };
        return { data: T.parcels.filter((p) => p.status === 'acik' && p.owner_id !== user.id).map((p) => ({
          id: p.id, title: p.title, model: p.model, use_type: p.use_type, city: p.city, district: p.district, area_m2: p.area_m2, zoning: p.zoning,
          kaks: p.kaks ?? null, taks: p.taks ?? null, floors: p.floors, expect: p.expect, holder_count: p.holder_count,
          hmax: p.hmax || '', tapu_type: p.tapu_type || 'mustakil', tapu_status: p.tapu_status || 'tapulu', expected_ratio: p.expected_ratio ?? null,
          approx_lat: p.lat == null || p.lat === '' ? null : Math.round(p.lat * 100) / 100, approx_lng: p.lng == null || p.lng === '' ? null : Math.round(p.lng * 100) / 100,
          owner_verified: !!p.owner_verified, photo_count: T.parcel_docs.filter((d) => d.parcel_id === p.id && d.kind === 'foto').length,
          doc_count: T.parcel_docs.filter((d) => d.parcel_id === p.id && !d.private && d.kind !== 'foto').length, created_at: p.published_at || p.created_at,
          unlocked: hasUnlock(p.id), offered: offered(p.id) })), error: null };
      }
      if (name === 'my_credits') return { data: credits[user.id] || 0, error: null };
      if (name === 'my_trial') {
        const c = myCon(); if (!c) return { data: [], error: null };
        const t = trialOf(c);
        return { data: [{ has_yetki: !!c.yetki_no, approved: c.status === 'onayli', started_at: t ? new Date(t.started).toISOString() : null,
          ends_at: t ? new Date(t.started + 15 * DAY).toISOString() : null, free_left: freeLeft(c) }], error: null };
      }
      if (name === 'unlock_parcel') {
        if (!isCon()) return err('Önce firma bilgilerinizi kaydedin');
        if (!myCon().yetki_no) return err('Önce yetki belgesi numaranızı girin');
        if (hasUnlock(args.pid)) return { data: true, error: null };
        if (freeLeft(myCon()) > 0) { trials[myCon().yetki_no].used++; unlocks.push({ user_id: user.id, parcel_id: args.pid }); return { data: true, error: null }; }
        if (!(credits[user.id] > 0)) return err('Kilit hakkınız yok');
        credits[user.id]--; unlocks.push({ user_id: user.id, parcel_id: args.pid }); return { data: true, error: null };
      }
      if (name === 'mark_read') { for (const m of T.messages) if (m.offer_id === args.oid && m.sender_id !== user.id && !m.read_at) m.read_at = now(); return { data: null, error: null }; }
      if (name === 'mark_notifications_read') { for (const x of T.notifications) if (x.user_id === user.id) x.read_at = x.read_at || now(); return { data: null, error: null }; }
      if (name === 'admin_stats') {
        if (role() !== 'admin') return err('Yalnızca yönetici');
        const by = (rows, k) => rows.reduce((a, r) => ({ ...a, [r[k]]: (a[r[k]] || 0) + 1 }), {});
        return { data: { users: by(T.profiles, 'role'), parcels: by(T.parcels, 'status'), offers: by(T.offers, 'status'), unlocks_paid: unlocks.length, unlocks_free: 0, purchases: 0,
          open_reports: T.reports.filter((r) => r.status === 'acik').length, cities: Object.entries(by(T.parcels.filter((p) => p.status === 'acik'), 'city')).map(([city, n]) => ({ city, n })) }, error: null };
      }
      if (name === 'delete_account') { T.profiles = T.profiles.filter((p) => p.id !== user.id); return { data: null, error: null }; }
      return err('rpc yok ' + name);
    },
    storage: { from: () => ({
      upload: async (path) => ({ data: { path }, error: null }),
      createSignedUrl: async (path) => ({ data: { signedUrl: 'https://files.test/' + path }, error: null }),
      createSignedUrls: async (paths) => ({ data: paths.map((path) => ({ path, signedUrl: 'https://files.test/' + path })), error: null }),
      getPublicUrl: (path) => ({ data: { publicUrl: 'https://public.test/' + path } }),
    }) },
    auth: {
      getSession: async () => ({ data: { session: user ? { user } : null } }),
      onAuthStateChange: (fn) => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
      signUp: async ({ email, password, options }) => {
        if (users[email]) return err('User already registered');
        const u = { id: id(), email, user_metadata: options.data, password };
        users[email] = u;
        const role = options.data.role === 'muteahhit' ? 'muteahhit' : 'malik';
        T.profiles.push({ id: u.id, role, name: options.data.name || '', phone: '', city: '', created_at: now(), member_type: options.data.member_type === 'sirket' ? 'sirket' : 'bireysel', company: options.data.company || '', banned: false });
        return { data: { user: u, session: null }, error: null }; // e-posta doğrulaması bekleniyor
      },
      signInWithPassword: async ({ email, password }) => {
        const u = users[email]; if (!u || u.password !== password) return err('Invalid login credentials');
        user = u; const s = { user: u }; listeners.forEach((f) => f('SIGNED_IN', s)); return { data: { session: s, user: u }, error: null };
      },
      signOut: async () => { user = null; listeners.forEach((f) => f('SIGNED_OUT', null)); return { error: null }; },
    },
  };
  return sb;
}
