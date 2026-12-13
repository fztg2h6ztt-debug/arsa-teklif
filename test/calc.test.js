import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareFraction, sharesCheck, buildArea, offerSummary, holderShare, unitsText, bestOf, validateOffer, offerValue } from '../calc.js';

const offer = { id: 'a', ratio: 45, totalUnits: 20, ownerUnits: 9, unitNet: 100, months: 24, rentAid: 10000, cash: 200000, cashDir: 'muteahhit_oder', guaranteeAmount: 3000000 };

test('hisse oranı', () => {
  assert.equal(shareFraction({ pay: 1, payda: 4 }), 0.25);
  assert.equal(shareFraction({ pay: 5, payda: 4 }), 0);
  assert.equal(shareFraction({ pay: 0, payda: 4 }), 0);
  assert.ok(sharesCheck([{ pay: 2, payda: 4 }, { pay: 1, payda: 4 }, { pay: 1, payda: 4 }]).ok);
  assert.ok(!sharesCheck([{ pay: 1, payda: 3 }, { pay: 1, payda: 3 }]).ok);
});

test('emsal alanı', () => {
  const b = buildArea({ area: 1200, kaks: 1.5, taks: 0.3 });
  assert.equal(b.emsal, 1800);
  assert.equal(b.taban, 360);
  assert.ok(Number.isNaN(buildArea({ area: 1200 }).emsal));
});

test('teklif özeti ve hisse payı', () => {
  const s = offerSummary(offer);
  assert.equal(s.ownerM2, 900);
  assert.equal(s.rentTotal, 240000);
  assert.equal(s.unitRatio, 45);
  const h = holderShare(offer, { pay: 1, payda: 4 }, 30000);
  assert.equal(h.units, 2.25);
  assert.equal(h.whole, 2);
  assert.equal(h.m2, 225);
  assert.equal(h.cash, 50000);
  assert.equal(h.rent, 60000);
  assert.equal(h.value, 225 * 30000 + 50000 + 60000);
  assert.equal(offerSummary({ ...offer, cashDir: 'malik_oder' }).cash, -200000);
});

test('daire metni', () => {
  assert.equal(unitsText(2), '2 daire');
  assert.equal(unitsText(2.25), "2 daire ve bir dairenin %25'i");
  assert.equal(unitsText(0.5), "bir dairenin %50'i kadar pay");
  assert.equal(unitsText(0), 'Daire payı yok');
});

test('en iyi teklif', () => {
  const b = { ...offer, id: 'b', ownerUnits: 10, months: 30, guaranteeAmount: 0 };
  const best = bestOf([offer, b], 30000);
  assert.equal(best.ownerM2, 'b');
  assert.equal(best.months, 'a');
  assert.equal(best.guarantee, 'a');
  assert.equal(best.value, offerValue(b, 30000) > offerValue(offer, 30000) ? 'b' : 'a');
  assert.equal(bestOf([offer], 0).value, null);
});

test('form kontrolü', () => {
  assert.deepEqual(validateOffer(offer, 'kat_karsiligi'), []);
  assert.ok(validateOffer({ ...offer, ownerUnits: 25 }, 'kat_karsiligi').length);
  assert.ok(validateOffer({}, 'satis').length);
  assert.deepEqual(validateOffer({ price: 5 }, 'satis'), []);
});
