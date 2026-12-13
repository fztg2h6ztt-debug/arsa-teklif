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
