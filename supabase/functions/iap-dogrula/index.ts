// Uygulama içi satın almayı doğrular ve müteahhide kilit hakkı yazar.
// İstek: POST { signedTransaction: string, parcelId?: string } + kullanıcının oturum anahtarı (Authorization).
// Ortam değişkenleri: APPLE_BUNDLE_ID (zorunlu), APPLE_PRODUCT_IDS (virgüllü, zorunlu), ALLOW_SANDBOX ('true' varsayılan:
// App Store incelemesi ve TestFlight sandbox ile satın alır).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { AppleVerifyError, verifyAppleJWS } from '../_shared/apple.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const out = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const env = (k: string) => Deno.env.get(k) ?? '';
const URL_ = env('SUPABASE_URL');
const ANON = env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY');
const SERVICE = env('SUPABASE_SERVICE_ROLE_KEY');
const BUNDLE = env('APPLE_BUNDLE_ID');
const PRODUCTS = env('APPLE_PRODUCT_IDS').split(',').map((s) => s.trim()).filter(Boolean);
const ALLOW_SANDBOX = env('ALLOW_SANDBOX') !== 'false';

export async function handle(req: Request, deps = { verify: verifyAppleJWS, createClient }) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out(405, { error: 'Yalnızca POST' });
  if (!BUNDLE || !PRODUCTS.length || !SERVICE) return out(500, { error: 'Sunucu ayarları eksik' });

  const auth = req.headers.get('Authorization') ?? '';
  const userDb = deps.createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error: ue } = await userDb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (ue || !u?.user) return out(401, { error: 'Oturum açın' });
  const uid = u.user.id;

  let body: { signedTransaction?: string; parcelId?: string };
  try { body = await req.json(); } catch { return out(400, { error: 'Geçersiz istek' }); }

  let tx: Record<string, any>;
  try { tx = await deps.verify(String(body.signedTransaction ?? '')); }
  catch (e) { return out(400, { error: e instanceof AppleVerifyError ? e.message : 'İmza doğrulanamadı' }); }

  if (tx.bundleId !== BUNDLE) return out(400, { error: 'Satın alma bu uygulamaya ait değil' });
  if (!PRODUCTS.includes(tx.productId)) return out(400, { error: 'Bilinmeyen ürün' });
  if (tx.type !== 'Consumable') return out(400, { error: 'Beklenmeyen ürün türü' });
  if (String(tx.appAccountToken ?? '').toLowerCase() !== uid.toLowerCase()) {
    return out(403, { error: 'Satın alma bu hesaba ait değil' });
  }
  if (tx.revocationDate) return out(400, { error: 'Bu satın alma iade edilmiş' });
  const environment = String(tx.environment ?? 'Production');
  if (environment !== 'Production' && !ALLOW_SANDBOX) return out(400, { error: 'Deneme satın alması kabul edilmiyor' });

  const admin = deps.createClient(URL_, SERVICE, { auth: { persistSession: false } });
  const transaction_id = String(tx.transactionId);
  const ins = await admin.from('iap_purchases').insert({
    transaction_id,
    original_transaction_id: String(tx.originalTransactionId ?? ''),
    user_id: uid,
    product_id: tx.productId,
    environment,
    purchased_at: new Date(Number(tx.purchaseDate) || Date.now()).toISOString(),
  });
  if (ins.error && ins.error.code !== '23505') return out(500, { error: 'Kayıt yazılamadı' });
  if (ins.error) {
    // Aynı satın alma daha önce yazılmış (uygulama tekrar gönderdi): yalnızca aynı hesaba aitse sorun yok.
    const { data: row } = await admin.from('iap_purchases').select('user_id').eq('transaction_id', transaction_id).maybeSingle();
    if (row?.user_id !== uid) return out(409, { error: 'Satın alma başka bir hesaba yazılmış' });
  }

  let unlocked = false, unlockError = '';
  if (body.parcelId) {
    const r = await userDb.rpc('unlock_parcel', { pid: body.parcelId });
    if (r.error) unlockError = r.error.message; else unlocked = true;
  }
  const c = await userDb.rpc('my_credits');
  return out(200, { ok: true, credits: c.data ?? 0, unlocked, unlockError });
}

if (import.meta.main) Deno.serve((req) => handle(req));
