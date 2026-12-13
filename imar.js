// İmar durumu için resmi sorgu yolları. Arayüzden bağımsız; web ve iPhone sürümü aynı dosyayı kullanır.
// Belediyelerin kendi e-imar siteleri tek tek doğrulanmadığı için doğrudan bağlantı verilmez.
// Her ilçe için e-Devlet'te "<ilçe> imar" araması açılır: belediye e-Devlet'te e-İmar sunuyorsa ilk sonuç odur.
// Doğrulanan tek doğrudan bağlantı Ankara Büyükşehir Belediyesi'nin e-Devlet'teki e-İmar hizmetidir.

const EDEVLET = 'https://www.turkiye.gov.tr';
const trLower = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR');
const q = (s) => encodeURIComponent(s).replace(/%20/g, '+');

const BUYUKSEHIR = {
  ankara: { label: 'Ankara Büyükşehir e-İmar (e-Devlet)', url: `${EDEVLET}/abb-eimar-8705` },
};

export const TKGM_PARSEL = 'https://parselsorgu.tkgm.gov.tr/';
export const MUTEAHHIT_SORGU = `${EDEVLET}/csb-muteahhit-bilgileri-sorgulama`;

/** Bir arsa için imar sorgu bağlantıları: [{ label, url }] */
export function imarLinks(city, district) {
  const out = [];
  const d = String(district || '').trim();
  if (d) out.push({ label: `${d} imar hizmetleri (e-Devlet araması)`, url: `${EDEVLET}/arama?aranan=${q(`${d} imar`)}` });
  const b = BUYUKSEHIR[trLower(city)];
  if (b) out.push(b);
  out.push({ label: 'TKGM Parsel Sorgu', url: TKGM_PARSEL });
  return out;
}

export const IMAR_NOTE = 'e-Devlet aramasında ilçe belediyesi çıkmazsa belediye bu hizmeti e-Devlet’te sunmuyor demektir; imar durumunu belediyenin imar müdürlüğünden sorun.';

export const USE_TYPES = { konut: 'Konut', ticari: 'Ticari', karma: 'Ticari + konut' };
export const YETKI_GRUPLARI = ['A', 'B', 'B1', 'C', 'C1', 'D', 'D1', 'E', 'E1', 'F', 'F1', 'G', 'G1', 'H', 'Geçici'];
