// Testler için bellekte çalışan sahte Supabase istemcisi. Sütun adlarını gerçek şemaya göre denetler.
const COLS = {
  contractor_docs: 'id,user_id,kind,path,created_at',
  contractor_projects: 'id,user_id,name,year,units,photo_path',
  contractors: 'user_id,firm,person,city,since,tax_no,status,verified_at,verified_by,created_at',
  messages: 'id,offer_id,sender_id,body,created_at',
  offers: 'id,parcel_id,contractor_id,ratio,total_units,owner_units,unit_type,unit_net_m2,months,guarantee_type,guarantee_amount,rent_aid_monthly,cash,cash_dir,price,payment,note,status,created_at,updated_at',
  parcel_docs: 'id,parcel_id,kind,name,path,created_at',
  parcel_holders: 'id,parcel_id,name,pay,payda,user_id',
  parcels: 'id,owner_id,title,model,city,district,hood,ada,parsel,area_m2,zoning,kaks,taks,floors,expect,status,holder_count,created_at',
  profiles: 'id,role,name,phone,city,created_at',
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
    if (t === 'parcels') Object.assign(base, { owner_id: uid, status: 'acik', holder_count: 0, hood: '', zoning: '', floors: '', expect: '' });
    if (t === 'offers') Object.assign(base, { contractor_id: uid, status: 'gonderildi' });
    if (t === 'messages') base.sender_id = uid;
    if (t === 'contractors') Object.assign(base, { status: 'eksik', person: '', city: '', tax_no: '' });
    if (t === 'parcel_docs') base.kind = 'diger';
    return { ...base, ...r };
  };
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
        if (op === 'select') rows = T[t].filter(match).map(embed);
        else if (op === 'insert') {
          rows = [];
          for (const r of [].concat(payload)) {
            checkCols(t, r);
            const k = KEY[t] || 'id';
            const ex = upsert && T[t].find((x) => x[k] === r[k]);
            if (ex) { Object.assign(ex, r); rows.push(ex); continue; }
            if (t === 'offers' && T.offers.some((o) => o.parcel_id === r.parcel_id && o.contractor_id === (r.contractor_id || user.id))) return err('duplicate key value violates unique constraint "offers_parcel_id_contractor_id_key"');
            const row = defaults(t, r); T[t].push(row); rows.push(row);
          }
          recount();
        } else if (op === 'update') {
          checkCols(t, payload);
          rows = T[t].filter(match); for (const r of rows) Object.assign(r, payload);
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
    T, users,
    from: (t) => { if (!COLS[t]) throw new Error('tablo yok ' + t); return query(t); },
    rpc: async (name, args) => {
      if (name === 'offer_contacts') {
        const o = T.offers.find((x) => x.id === args.oid && x.status === 'kabul'); if (!o) return { data: [], error: null };
        const p = T.parcels.find((x) => x.id === o.parcel_id);
        const po = T.profiles.find((x) => x.id === p.owner_id), pc = T.profiles.find((x) => x.id === o.contractor_id);
        return { data: [{ owner_name: po.name, owner_phone: po.phone, contractor_name: pc.name, contractor_phone: pc.phone }], error: null };
      }
      if (name === 'delete_account') { T.profiles = T.profiles.filter((p) => p.id !== user.id); return { data: null, error: null }; }
      return err('rpc yok ' + name);
    },
    storage: { from: () => ({
      upload: async (path) => ({ data: { path }, error: null }),
      createSignedUrl: async (path) => ({ data: { signedUrl: 'https://files.test/' + path }, error: null }),
    }) },
    auth: {
      getSession: async () => ({ data: { session: user ? { user } : null } }),
      onAuthStateChange: (fn) => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
      signUp: async ({ email, password, options }) => {
        if (users[email]) return err('User already registered');
        const u = { id: id(), email, user_metadata: options.data, password };
        users[email] = u;
        const role = options.data.role === 'muteahhit' ? 'muteahhit' : 'malik';
        T.profiles.push({ id: u.id, role, name: options.data.name || '', phone: '', city: '', created_at: now() });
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
