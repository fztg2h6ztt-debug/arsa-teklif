// Hesaplar: arayüzden bağımsız, testli. Supabase sürümünde de aynen kullanılır.

export const MODELS = {
  satis: 'Satış',
  kat_karsiligi: 'Kat karşılığı',
  kentsel_donusum: 'Kentsel dönüşüm',
};

export const GUARANTEES = {
  yok: 'Teminat yok',
  banka: 'Banka teminat mektubu',
  ipotek: 'İpotek',
  daire_birakma: 'Daire bırakma (rehin)',
};

const tr = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tr1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

export const fmtNum = (n) => (Number.isFinite(n) ? tr.format(Math.round(n)) : '–');
export const fmtDec = (n) => (Number.isFinite(n) ? tr1.format(n) : '–');
export const fmtTL = (n) => (Number.isFinite(n) ? `${tr.format(Math.round(n))} TL` : '–');

/** Hisse oranı: pay / payda, 0 ile 1 arası. */
export function shareFraction(h) {
  const pay = Number(h?.pay), payda = Number(h?.payda);
  if (!(pay > 0) || !(payda > 0) || pay > payda) return 0;
  return pay / payda;
}

/** Hissedarların toplamı 1'e eşit mi? Tapuda paylar toplamı 1 olmalı. */
export function sharesCheck(holders) {
  const total = (holders || []).reduce((s, h) => s + shareFraction(h), 0);
  return { total, ok: Math.abs(total - 1) < 0.0001 };
}

/** İmar emsaline göre yaklaşık inşaat alanı ve taban alanı (m²). */
export function buildArea(p) {
  const area = Number(p?.area) || 0;
  const kaks = Number(p?.kaks) || 0;
  const taks = Number(p?.taks) || 0;
  return {
    emsal: area && kaks ? area * kaks : NaN,
    taban: area && taks ? area * taks : NaN,
  };
}

/** Bir teklifin malik tarafına düşen toplamları. */
export function offerSummary(o) {
  const totalUnits = Number(o.totalUnits) || 0;
  const ownerUnits = Number(o.ownerUnits) || 0;
  const unitNet = Number(o.unitNet) || 0;
  const months = Number(o.months) || 0;
  const rent = Number(o.rentAid) || 0;
  const cash = (Number(o.cash) || 0) * (o.cashDir === 'malik_oder' ? -1 : 1);
  return {
    ratio: Number(o.ratio) || 0,
    unitRatio: totalUnits ? (ownerUnits / totalUnits) * 100 : NaN,
    ownerUnits,
    ownerM2: ownerUnits * unitNet,
    months,
    rentTotal: rent * months,
    cash, // + müteahhit malike öder, - malik müteahhide öder
    guarantee: Number(o.guaranteeAmount) || 0,
  };
}

/** Toplam değer: malik dairelerinin m² değeri + nakit + kira yardımı. */
export function offerValue(o, m2Price) {
  const s = offerSummary(o);
  const price = Number(m2Price) || 0;
  return s.ownerM2 * price + s.cash + s.rentTotal;
}

/** "Hisseme ne düşer": bir hissedara düşen daire, m², nakit ve kira. */
export function holderShare(o, h, m2Price) {
  const f = shareFraction(h);
  const s = offerSummary(o);
  const units = s.ownerUnits * f;
  const whole = Math.floor(units + 1e-9);
  const m2 = s.ownerM2 * f;
  const cash = s.cash * f;
  const rent = s.rentTotal * f;
  const price = Number(m2Price) || 0;
  return {
    fraction: f,
    units,
    whole,
    rest: units - whole,
    m2,
    cash,
    rent,
    value: price ? m2 * price + cash + rent : NaN,
  };
}

/** Daire payını okunur yaz: "1 daire ve bir dairenin %50'si". */
export function unitsText(units) {
  const whole = Math.floor(units + 1e-9);
  const rest = units - whole;
  const pct = Math.round(rest * 100);
  if (pct === 0) return whole ? `${whole} daire` : 'Daire payı yok';
  if (pct === 100) return `${whole + 1} daire`;
  if (!whole) return `bir dairenin %${pct}'i kadar pay`;
  return `${whole} daire ve bir dairenin %${pct}'i`;
}

/** Karşılaştırma: her satırda en iyi teklifin id'si. */
export function bestOf(offers, m2Price) {
  if (!offers.length) return {};
  const pick = (fn, max = true) => {
    let best = null, bestV = null;
    for (const o of offers) {
      const v = fn(o);
      if (!Number.isFinite(v)) continue;
      if (bestV === null || (max ? v > bestV : v < bestV)) { best = o.id; bestV = v; }
    }
    return best;
  };
  return {
    ratio: pick((o) => offerSummary(o).ratio),
    ownerM2: pick((o) => offerSummary(o).ownerM2),
    months: pick((o) => offerSummary(o).months || NaN, false),
    guarantee: pick((o) => offerSummary(o).guarantee || NaN),
    rentTotal: pick((o) => offerSummary(o).rentTotal || NaN),
    cash: pick((o) => offerSummary(o).cash || NaN),
    value: Number(m2Price) > 0 ? pick((o) => offerValue(o, m2Price)) : null,
  };
}

/** Teklif formunun kontrolü. Boş dizi = geçerli. */
export function validateOffer(o, model) {
  const e = [];
  const n = (k) => Number(o[k]);
  if (model === 'satis') {
    if (!(n('price') > 0)) e.push('Teklif bedelini yazın.');
    return e;
  }
  if (!(n('ratio') > 0 && n('ratio') < 100)) e.push('Malik payı 0 ile 100 arasında olmalı.');
  if (!(n('totalUnits') > 0)) e.push('Toplam daire sayısını yazın.');
  if (!(n('ownerUnits') > 0)) e.push('Malike düşen daire sayısını yazın.');
  if (n('ownerUnits') > n('totalUnits')) e.push('Malike düşen daire, toplamdan fazla olamaz.');
  if (!(n('unitNet') > 0)) e.push('Daire net m²’sini yazın.');
  if (!(n('months') > 0 && n('months') <= 120)) e.push('Teslim süresi 1 ile 120 ay arasında olmalı.');
  return e;
}

// ---------------------------------------------------------------- 1. aşama: eşleştirme, güven puanı, potansiyel

const lowTr = (s) => String(s || '').toLocaleLowerCase('tr').trim();

// Arsa ile müteahhit tercihlerinin uyumu (0-100) ve nedenleri. Boş tercih "hepsi" sayılır.
export function matchScore(p, c) {
  if (!p || !c) return { score: 0, reasons: [] };
  const reasons = [];
  let score = 0;
  const cities = (c.workCities || []).map(lowTr).filter(Boolean);
  if (!cities.length || cities.includes(lowTr(p.city))) { score += 30; if (cities.length) reasons.push(`${p.city} ilinde çalışıyor`); }
  const area = Number(p.area);
  const minOk = c.minM2 == null || c.minM2 === '' || area >= Number(c.minM2);
  const maxOk = c.maxM2 == null || c.maxM2 === '' || area <= Number(c.maxM2);
  if (minOk && maxOk) { score += 25; if (c.minM2 || c.maxM2) reasons.push('arsa büyüklüğü tercihine uygun'); }
  const uses = c.useTypes || [];
  if (!uses.length || uses.includes(p.useType)) { score += 20; if (uses.length) reasons.push('imar türü uygun'); }
  const models = c.models || [];
  if (!models.length || models.includes(p.model)) { score += 15; if (models.length) reasons.push(`${MODELS[p.model] || 'model'} yapıyor`); }
  const est = potential(p).units;
  if (c.capacityUnits && est && Number(c.capacityUnits) >= est) { score += 10; reasons.push('kapasitesi yeterli'); }
  else if (!c.capacityUnits) score += 5;
  return { score, reasons };
}

// Güven puanı (0-100): yönetici onayı, doğrulanmış projeler, değerlendirmeler ve faaliyet yılı.
// Doğrulanmamış projeler az puan alır; puan yalnızca bir göstergedir.
export function trustScore(c, projects = [], reviews = []) {
  if (!c) return { score: 0, parts: [] };
  const parts = [];
  const add = (label, n) => { if (n > 0) parts.push({ label, n: Math.round(n) }); return n; };
  let s = 0;
  s += add('Belgeleri onaylı', c.status === 'onayli' ? 30 : 0);
  const ver = projects.filter((p) => p.verified).length;
  s += add('Doğrulanmış proje', Math.min(24, ver * 8));
  s += add('Diğer projeler', Math.min(6, (projects.length - ver) * 2));
  if (reviews.length) {
    const avg = reviews.reduce((a, r) => a + Number(r.rating || 0), 0) / reviews.length;
    s += add('Değerlendirmeler', Math.min(30, (avg / 5) * 30 * Math.min(1, reviews.length / 3)));
  }
  const years = Number(c.since) ? new Date().getFullYear() - Number(c.since) : 0;
  s += add('Faaliyet yılı', Math.min(10, Math.max(0, years)));
  return { score: Math.min(100, Math.round(s)), parts };
}

export function avgRating(reviews = []) {
  if (!reviews.length) return null;
  return Math.round((reviews.reduce((a, r) => a + Number(r.rating || 0), 0) / reviews.length) * 10) / 10;
}

export const POTENTIAL_NOTE =
  'Bu hesap girilen imar bilgilerine göre yaklaşık bir ön değerlendirmedir. Resmi imar durumu, proje ya da belediye onayı değildir; kesin sonuç için belediyeden imar durumu belgesi ve mimari proje gerekir.';

// Arsa potansiyeli: emsal alanı, taban alanı, tahmini daire sayısı ve sahibin payı.
// Varsayımlar: satılabilir net alan emsalin yaklaşık %80'i, ortalama daire 120 m² (ticari için 80 m² birim).
export function potential(p, opts = {}) {
  const area = Number(p?.area) || 0;
  const kaks = Number(p?.kaks) || 0;
  const taks = Number(p?.taks) || 0;
  const unitM2 = opts.unitM2 || (p?.useType === 'ticari' ? 80 : 120);
  const netRatio = opts.netRatio || 0.8;
  const emsal = area && kaks ? area * kaks : null;
  const taban = area && taks ? area * taks : null;
  const floorsCalc = emsal && taban ? Math.ceil(emsal / taban) : null;
  const net = emsal ? emsal * netRatio : null;
  const units = net ? Math.max(1, Math.floor(net / unitM2)) : null;
  const ratio = Number(p?.expectedRatio) || null;
  const ownerUnits = units && ratio ? Math.floor((units * ratio) / 100) : null;
  return { emsal, taban, floorsCalc, net, units, unitM2, ownerUnits, ratio };
}

export const FINANCE_MODELS = { ozkaynak: 'Öz kaynak', banka_kredisi: 'Banka kredisi', on_satis: 'Ön satış', karma: 'Karma' };
export const TAPU_TYPES = { mustakil: 'Müstakil', hisseli: 'Hisseli' };
export const TAPU_STATUS = { tapulu: 'Arsa tapulu', kat_irtifakli: 'Kat irtifaklı', kat_mulkiyetli: 'Kat mülkiyetli', hisseli_tapu: 'Hisseli tapu', diger: 'Diğer' };
export const COMPANY_TYPES = { sahis: 'Şahıs şirketi', limited: 'Limited şirket', anonim: 'Anonim şirket' };
export const REPORT_REASONS = { sahte: 'Sahte ilan ya da profil', yanlis_bilgi: 'Yanlış bilgi', dolandiricilik: 'Dolandırıcılık şüphesi', hakaret: 'Hakaret ya da taciz', diger: 'Diğer' };

// Kat karşılığı sözleşme taslağı (düz metin). Hukuki danışmanlık değildir.
export function contractDraft(p, o, parties = {}) {
  const d = (v) => (v ? String(v) : '…………');
  return [
    'KAT KARŞILIĞI İNŞAAT SÖZLEŞMESİ TASLAĞI',
    '',
    'Bu metin Arsa Teklif üzerinde kabul edilen teklife göre hazırlanmış bir ön taslaktır. Hukuki danışmanlık değildir. İmzadan önce avukat kontrolü önerilir; kat karşılığı sözleşmesi noterde düzenleme şeklinde yapılmalıdır.',
    '',
    `1. Arsa sahibi: ${d(parties.owner)}`,
    `2. Yüklenici (müteahhit): ${d(parties.firm)}${parties.yetkiNo ? `, yetki belgesi no ${parties.yetkiNo}` : ''}`,
    `3. Taşınmaz: ${d(p?.city)} ili, ${d(p?.district)} ilçesi, ${d(p?.hood)} mahallesi, ${d(p?.ada)} ada ${d(p?.parsel)} parsel, ${d(p?.area)} m²`,
    `4. Paylaşım: arsa sahibine %${d(o?.ratio)} oranında, ${d(o?.ownerUnits)} bağımsız bölüm. Toplam ${d(o?.totalUnits)} bağımsız bölüm.`,
    `5. Bağımsız bölümlerin nitelikleri: ${d(o?.unitType)}, yaklaşık ${d(o?.unitNet)} m² net. ${o?.unitDetails || ''}`.trim(),
    o?.commercialShare ? `6. Ticari alan paylaşımı: ${o.commercialShare}` : '6. Ticari alan paylaşımı: …………',
    `7. İnşaata başlama: ${d(o?.startDate)}. Teslim süresi: ruhsattan itibaren ${d(o?.months)} ay.`,
    `8. Teminat: ${GUARANTEES[o?.guaranteeType] || d(o?.guaranteeType)} ${o?.guaranteeAmount ? fmtTL(Number(o.guaranteeAmount)) : ''}`.trim(),
    `9. Kira yardımı: ${o?.rentAid ? fmtTL(Number(o.rentAid)) + ' / ay' : 'yok'}`,
    `10. Finansman: ${FINANCE_MODELS[o?.financeModel] || '…………'}`,
    `11. Teknik şartname: ${o?.techSpec || 'ekte'}`,
    '12. Gecikme cezası, iş programı, tapu devri aşamaları, sigorta ve uyuşmazlık çözümü maddeleri taraflarca ve avukatla birlikte doldurulmalıdır.',
  ].join('\n');
}
