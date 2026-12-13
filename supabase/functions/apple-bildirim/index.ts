// App Store Server Notifications V2: Apple bir satın almayı iade ederse ilgili kilit kapanır.
// App Store Connect > Uygulama > App Information > App Store Server Notifications adresine bu fonksiyonun adresi yazılır.
// Apple oturum anahtarı göndermez; bu yüzden fonksiyon verify_jwt=false ile yayınlanır, güven Apple imzasından gelir.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { verifyAppleJWS } from '../_shared/apple.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const BUNDLE = env('APPLE_BUNDLE_ID');

export async function handle(req: Request, deps = { verify: verifyAppleJWS, createClient }) {
  if (req.method !== 'POST') return new Response('POST', { status: 405 });
  let note: Record<string, any>;
  try {
    const { signedPayload } = await req.json();
    note = await deps.verify(String(signedPayload ?? ''));
  } catch {
    return new Response('imza', { status: 400 });
  }
  const data = note.data ?? {};
  if (BUNDLE && data.bundleId !== BUNDLE) return new Response('baska uygulama', { status: 200 });
  const type = String(note.notificationType ?? '');
  if (!['REFUND', 'REVOKE', 'REFUND_REVERSED'].includes(type) || !data.signedTransactionInfo) {
    return new Response('ok', { status: 200 });
  }
  let tx: Record<string, any>;
  try { tx = await deps.verify(String(data.signedTransactionInfo)); } catch { return new Response('imza', { status: 400 }); }

  const admin = deps.createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const revoked_at = type === 'REFUND_REVERSED' ? null : new Date(Number(tx.revocationDate) || Date.now()).toISOString();
  const r = await admin.from('iap_purchases').update({ revoked_at }).eq('transaction_id', String(tx.transactionId));
  if (r.error) return new Response('db', { status: 500 }); // Apple tekrar dener
  return new Response('ok', { status: 200 });
}

if (import.meta.main) Deno.serve((req) => handle(req));
