// Apple'ın imzaladığı StoreKit 2 / App Store Server verisini (JWS) doğrular.
// Zincir: x5c[0] imzalayan sertifika -> ara sertifika -> Apple Root CA - G3.
// Kök sertifikanın SHA-256 parmak izi sabitlenmiştir; başkasının imzaladığı veri kabul edilmez.
import { X509Certificate } from 'node:crypto';
import * as jose from 'npm:jose@5.9.6';

export const APPLE_ROOT_CA_G3_FINGERPRINT =
  '63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79';

export class AppleVerifyError extends Error {}

function checkChain(certs: string[], rootFingerprint: string) {
  if (certs.length < 2) throw new AppleVerifyError('Sertifika zinciri eksik');
  const x = certs.map((c) => new X509Certificate(c));
  const now = Date.now();
  for (const c of x) {
    if (!(new Date(c.validFrom).getTime() < now && now < new Date(c.validTo).getTime())) {
      throw new AppleVerifyError('Sertifikanın süresi geçersiz');
    }
  }
  for (let i = 0; i < x.length - 1; i++) {
    if (!x[i].checkIssued(x[i + 1]) || !x[i].verify(x[i + 1].publicKey)) {
      throw new AppleVerifyError('Sertifika zinciri doğrulanamadı');
    }
  }
  if (x[x.length - 1].fingerprint256 !== rootFingerprint) throw new AppleVerifyError('Kök sertifika Apple değil');
}

// Doğrulanmış JWS içeriğini döndürür, doğrulanamazsa AppleVerifyError atar.
export async function verifyAppleJWS(token: string, rootFingerprint = APPLE_ROOT_CA_G3_FINGERPRINT) {
  if (typeof token !== 'string' || token.split('.').length !== 3) throw new AppleVerifyError('Geçersiz imzalı veri');
  try {
    const { payload } = await jose.compactVerify(token, async (header) => {
      if (header.alg !== 'ES256') throw new AppleVerifyError('Beklenmeyen imza türü');
      const certs = (header.x5c ?? []).map((c) => `-----BEGIN CERTIFICATE-----\n${c}\n-----END CERTIFICATE-----`);
      checkChain(certs, rootFingerprint);
      return jose.importX509(certs[0], 'ES256');
    });
    return JSON.parse(new TextDecoder().decode(payload));
  } catch (e) {
    if (e instanceof AppleVerifyError) throw e;
    throw new AppleVerifyError('İmza doğrulanamadı');
  }
}
