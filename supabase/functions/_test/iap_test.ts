// Çalıştırma: deno test -A supabase/functions/_test/iap_test.ts  (openssl gerekir)
// Sahte bir kök/ara/yaprak sertifika zinciri kurar, Apple biçiminde JWS imzalar ve doğrulamayı dener.
import * as jose from 'npm:jose@5.9.6';
import { createHash } from 'node:crypto';

const dir = await Deno.makeTempDir();
const sh = async (...args: string[]) => {
  const r = await new Deno.Command('openssl', { args, cwd: dir, stderr: 'null', stdout: 'null' }).output();
  if (!r.success) throw new Error('openssl ' + args.join(' '));
};
await Deno.writeTextFile(`${dir}/ca.ext`, 'basicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign,cRLSign\n');
for (const k of ['root', 'int', 'leaf', 'evil']) await sh('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${k}.key`);
await sh('req', '-x509', '-new', '-key', 'root.key', '-subj', '/CN=R', '-days', '5', '-out', 'root.pem', '-addext', 'basicConstraints=critical,CA:true', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
await sh('req', '-x509', '-new', '-key', 'evil.key', '-subj', '/CN=R', '-days', '5', '-out', 'evil.pem', '-addext', 'basicConstraints=critical,CA:true', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
await sh('req', '-new', '-key', 'int.key', '-subj', '/CN=I', '-out', 'int.csr');
await sh('x509', '-req', '-in', 'int.csr', '-CA', 'root.pem', '-CAkey', 'root.key', '-CAcreateserial', '-days', '5', '-out', 'int.pem', '-extfile', 'ca.ext');
await sh('req', '-new', '-key', 'leaf.key', '-subj', '/CN=L', '-out', 'leaf.csr');
await sh('x509', '-req', '-in', 'leaf.csr', '-CA', 'int.pem', '-CAkey', 'int.key', '-CAcreateserial', '-days', '5', '-out', 'leaf.pem');
await sh('pkcs8', '-topk8', '-nocrypt', '-in', 'leaf.key', '-out', 'leaf.p8');
const b64 = async (f: string) => (await Deno.readTextFile(`${dir}/${f}`)).replace(/-----[^-]+-----|\s/g, '');
const fp = (der: string) => createHash('sha256').update(Uint8Array.from(atob(der), (c) => c.charCodeAt(0))).digest('hex').toUpperCase().match(/../g)!.join(':');
const [leaf, int, root, evil] = [await b64('leaf.pem'), await b64('int.pem'), await b64('root.pem'), await b64('evil.pem')];
const ROOT_FP = fp(root);
const key = await jose.importPKCS8(await Deno.readTextFile(`${dir}/leaf.p8`), 'ES256');
const sign = (payload: unknown, x5c = [leaf, int, root]) =>
  new jose.CompactSign(new TextEncoder().encode(JSON.stringify(payload))).setProtectedHeader({ alg: 'ES256', x5c }).sign(key);

const { verifyAppleJWS } = await import('../_shared/apple.ts');
const verify = (t: string) => verifyAppleJWS(t, ROOT_FP);
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) throw new Error(`${m}: ${a} != ${b}`); };
const rejects = async (p: Promise<unknown>, m: string) => { try { await p; } catch { return; } throw new Error(m + ' kabul edildi'); };

Deno.test('dogru zincir kabul', async () => eq((await verify(await sign({ a: 1 }))).a, 1, 'payload'));
Deno.test('yanlis kok red', async () => rejects(verify(await sign({ a: 1 }, [leaf, int, evil])), 'sahte kok'));
Deno.test('gercek Apple parmak izine karsi red', async () => rejects(verifyAppleJWS(await sign({ a: 1 })), 'test koku'));
Deno.test('degistirilmis icerik red', async () => {
  const [h, , s] = (await sign({ a: 1 })).split('.');
  const p = btoa(JSON.stringify({ a: 2 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  await rejects(verify(`${h}.${p}.${s}`), 'degisik icerik');
});
Deno.test('zincirsiz red', async () => rejects(verify(await sign({ a: 1 }, [leaf])), 'zincirsiz'));

// ---- iap-dogrula akışı, sahte Supabase ile
const UID = '6f1c2f0e-1111-4222-8333-944455556666';
Deno.env.set('APPLE_BUNDLE_ID', 'com.test.arsa');
Deno.env.set('APPLE_PRODUCT_IDS', 'arsa_kilit_1');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'x');
Deno.env.set('SUPABASE_URL', 'http://x');
Deno.env.set('SUPABASE_ANON_KEY', 'x');
const { handle } = await import('../iap-dogrula/index.ts');
function fakeDb() {
  const rows = new Map<string, any>();
  let credits = 0; const unlocked: string[] = [];
  const client = (_u: string, k: string) => ({
    auth: { getUser: async (t: string) => (t === 'ok' ? { data: { user: { id: UID } }, error: null } : { data: null, error: { message: 'x' } }) },
    from: () => ({
      insert: async (r: any) => { if (rows.has(r.transaction_id)) return { error: { code: '23505' } }; rows.set(r.transaction_id, r); credits++; return { error: null }; },
      select: () => ({ eq: (_c: string, v: string) => ({ maybeSingle: async () => ({ data: rows.get(v) ?? null }) }) }),
    }),
    rpc: async (n: string, a: any) => {
      if (n === 'my_credits') return { data: credits };
      if (credits < 1) return { error: { message: 'Kilit hakkınız yok' } };
      credits--; unlocked.push(a.pid); return { data: true };
    },
    _k: k,
  });
  return { rows, unlocked, createClient: client as any };
}
const req = (body: unknown, tok = 'ok') => new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) });
const tx = (o: Record<string, unknown> = {}) => sign({ transactionId: '2000001', originalTransactionId: '2000001', bundleId: 'com.test.arsa', productId: 'arsa_kilit_1', type: 'Consumable', appAccountToken: UID.toUpperCase(), environment: 'Sandbox', purchaseDate: Date.now(), ...o });

Deno.test('satin alma hak yazar ve kilidi acar', async () => {
  const db = fakeDb();
  const r = await handle(req({ signedTransaction: await tx(), parcelId: 'P1' }), { verify, createClient: db.createClient });
  const j = await r.json();
  eq(r.status, 200, 'status'); eq(j.unlocked, true, 'unlocked'); eq(j.credits, 0, 'credits'); eq(db.unlocked[0], 'P1', 'pid');
  const r2 = await handle(req({ signedTransaction: await tx() }), { verify, createClient: db.createClient });
  eq(r2.status, 200, 'tekrar gonderim'); eq((await r2.json()).credits, 0, 'cift hak yok');
});
Deno.test('baska hesabin satin almasi red', async () => {
  const db = fakeDb();
  const r = await handle(req({ signedTransaction: await tx({ appAccountToken: crypto.randomUUID() }) }), { verify, createClient: db.createClient });
  eq(r.status, 403, 'status'); eq(db.rows.size, 0, 'yazilmadi');
});
Deno.test('baska uygulama, urun, iade red', async () => {
  for (const o of [{ bundleId: 'com.baska' }, { productId: 'x' }, { type: 'Auto-Renewable Subscription' }, { revocationDate: Date.now() }]) {
    const db = fakeDb();
    const r = await handle(req({ signedTransaction: await tx(o) }), { verify, createClient: db.createClient });
    eq(r.status >= 400, true, JSON.stringify(o)); eq(db.rows.size, 0, 'yazilmadi ' + JSON.stringify(o));
  }
});
Deno.test('oturumsuz red', async () => {
  const db = fakeDb();
  eq((await handle(req({ signedTransaction: await tx() }, 'kotu'), { verify, createClient: db.createClient })).status, 401, 'status');
});
Deno.test('sahte imza red', async () => {
  const db = fakeDb();
  const r = await handle(req({ signedTransaction: await tx() }), { verify: verifyAppleJWS, createClient: db.createClient });
  eq(r.status, 400, 'status'); eq(db.rows.size, 0, 'yazilmadi');
});
