// Girişli sürümün akışını jsdom ve sahte Supabase ile dener: kayıt, giriş, arsa, firma, teklif, kabul, mesaj, yönetici onayı.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { makeFake } from './fake-sb.mjs';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arsa-'));
for (const f of ['app.js', 'calc.js', 'config.js']) fs.copyFileSync(path.join(src, f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, 'db.js'), fs.readFileSync(path.join(src, 'db.js'), 'utf8')
  .replace(/^import \{ createClient \} from .*$/m, 'const createClient = () => null;'));

const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8').replace(/<script type="module".*?<\/script>/, '');
const dom = new JSDOM(html, { url: 'https://example.test/arsa-teklif/', pretendToBeVisual: true });
const w = dom.window;
for (const k of ['document', 'localStorage', 'FormData', 'HTMLElement', 'Event', 'MouseEvent', 'location']) globalThis[k] = w[k];
globalThis.window = w; w.scrollTo = () => {}; w.open = () => ({ close() {}, location: '' });
const sb = makeFake();
globalThis.__ARSA_SB__ = sb;
const errors = [];
w.addEventListener('error', (e) => errors.push(e.message));
const origErr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };

await import(pathToFileURL(path.join(tmp, 'app.js')).href);
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => w.document.querySelector(s);
const $$ = (s) => [...w.document.querySelectorAll(s)];
const click = async (el) => { if (!el) throw new Error('eksik öğe'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await tick(); };
const submit = async (sel) => { const f = $(sel); if (!f) throw new Error('form yok ' + sel); f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(60); };
const fill = (vals) => { for (const [k, v] of Object.entries(vals)) { const el = $(`[name=${k}]`); if (!el) throw new Error('alan yok ' + k); el.value = v; } };
const text = () => $('#main').textContent.replace(/\s+/g, ' ').trim();
const log = (label) => console.log('---', label, '|', text().slice(0, 300));
const must = (cond, label) => { if (!cond) { console.log('BAŞARISIZ:', label); process.exitCode = 1; } else console.log('ok:', label); };

await tick();
log('açılış');
must(text().includes('Giriş yap'), 'girişsiz açılışta giriş ekranı');

// Arsa sahibi kaydı
await click($('[data-act=authMode][data-m=up]'));
fill({ role: 'malik', name: 'Ayşe Malik', phone: '0532 111 11 11', email: 'ayse@test.tr', password: 'sifre123' });
await submit('[data-form=signup]');
must(text().includes('doğrulama bağlantısı'), 'kayıt sonrası doğrulama iletisi');
fill({ email: 'ayse@test.tr', password: 'yanlis' });
await submit('[data-form=signin]');
must(text().includes('E-posta ya da şifre yanlış'), 'yanlış şifre iletisi');
fill({ email: 'ayse@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
log('malik giriş');
must(text().includes('Arsalarım'), 'malik ana sayfası');
must(sb.T.profiles[0].phone === '0532 111 11 11', 'telefon ilk girişte profile yazıldı');

// Arsa dosyası
await click($('[data-act=newParcel]'));
fill({ title: 'Elvan köşe', district: 'Etimesgut', ada: '512', parsel: '8', area: '1.200', kaks: '1,5', taks: '0,3' });
await click($('[data-act=addHolder]'));
$('#hn0').value = 'Ayşe'; $('#hp0').value = '1'; $('#hd0').value = '2'; $('#hn1').value = 'Kardeş'; $('#hp1').value = '1'; $('#hd1').value = '2';
await submit('[data-form=parcel]'); await tick(60);
log('arsa kaydı');
const P = sb.T.parcels[0];
must(P && Number(P.area_m2) === 1200 && P.kaks === 1.5 && P.taks === 0.3 && P.holder_count === 2, 'arsa ve hissedarlar veritabanında');
must(text().includes('Elvan köşe') && text().includes('Hissedarlar'), 'arsa sayfası açıldı');
// düzenleme hissedarları korur
await click($('[data-act=editParcel]'));
fill({ title: 'Elvan köşe arsa' });
await submit('[data-form=parcel]'); await tick(60);
must(sb.T.parcels[0].title === 'Elvan köşe arsa' && sb.T.parcel_holders.length === 2, 'düzenleme kaydedildi, hissedarlar 2');
// belge
const fileInput = $('#pdoc');
Object.defineProperty(fileInput, 'files', { value: [new w.File(['x'], 'imar durumu.pdf', { type: 'application/pdf' })] });
fileInput.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(60);
must(sb.T.parcel_docs.length === 1 && sb.T.parcel_docs[0].path.startsWith(sb.T.profiles[0].id + '/'), 'belge kendi klasörüne yüklendi');
must(text().includes('imar durumu.pdf'), 'belge listede');
await click($('[data-act=openDoc]'));

// Çıkış
await click($('[data-tab=account]'));
await click($('[data-act=signOut]')); await tick(60);
must(text().includes('Giriş yap'), 'çıkış yapıldı');

// Müteahhit kaydı
await click($('[data-act=authMode][data-m=up]'));
fill({ role: 'muteahhit', name: 'Murat Demir', phone: '0542 222 22 22', email: 'murat@test.tr', password: 'sifre123' });
await submit('[data-form=signup]');
fill({ email: 'murat@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
log('müteahhit giriş');
must(text().includes('Firmanızı tanıtın'), 'müteahhit önce firma formu görür');
fill({ firm: 'Demir Yapı', person: 'Murat Demir', city: 'Ankara', since: '2009', taxNo: '1234567890' });
await submit('[data-form=firm]'); await tick(60);
must(sb.T.contractors.length === 1 && sb.T.contractors[0].since === 2009, 'firma kaydı');
fill({ name: 'Elvan Konakları', year: '2023', units: '48' });
await submit('[data-form=project]');
must(sb.T.contractor_projects.length === 1, 'proje eklendi');
const vergi = $('#d_vergi');
Object.defineProperty(vergi, 'files', { value: [new w.File(['x'], 'vergi.pdf')] });
vergi.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(60);
must(sb.T.contractor_docs.length === 1 && sb.T.contractor_docs[0].kind === 'vergi', 'vergi levhası yüklendi');
await click($('[data-act=submitDocs]'));
must(sb.T.contractors[0].status === 'incelemede', 'onaya gönderildi');

await click($('[data-tab=browse]'));
log('arsalar');
await click($('[data-act=parcel]'));
must(text().includes('2 hissedar'), 'müteahhit hissedar sayısını görür');
await click($('[data-act=offerForm]'));
fill({ ratio: '45', totalUnits: '20', ownerUnits: '9', unitNet: '115', months: '24', guaranteeAmount: '6.000.000', rentAid: '0', cash: '750.000' });
await submit('[data-form=offer]'); await tick(60);
log('teklif sonrası');
const O = sb.T.offers[0];
must(O && O.ratio === 45 && O.total_units === 20 && O.guarantee_amount === 6000000 && O.cash === 750000 && O.price === null, 'teklif doğru sütunlarla kaydedildi');
// geri çek ve yeniden ver: aynı satır güncellenir
await click($('[data-act=offer]'));
await click($('[data-act=withdraw]')); await tick(60);
must(sb.T.offers[0].status === 'geri_cekildi', 'teklif geri çekildi');
await click($('[data-tab=browse]'));
await click($('[data-act=parcel]'));
await click($('[data-act=offerForm]'));
fill({ ratio: '46', totalUnits: '20', ownerUnits: '9', unitNet: '115', months: '24' });
await submit('[data-form=offer]'); await tick(60);
must(sb.T.offers.length === 1 && sb.T.offers[0].status === 'gonderildi' && sb.T.offers[0].ratio === 46, 'yeniden teklif aynı satırı güncelledi');
await click($('[data-tab=myoffers]'));
await click($('[data-act=offer]'));
fill({ body: 'Merhaba, arsayı görmek isteriz.' });
await submit('[data-form=msg]');
must(sb.T.messages.length === 1, 'müteahhit mesajı');
await click($('[data-tab=account]'));
await click($('[data-act=signOut]')); await tick(60);

// Arsa sahibi teklifi kabul eder
fill({ email: 'ayse@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
await click($('[data-tab=inbox]'));
log('gelen teklifler');
must(text().includes('Demir Yapı'), 'teklif arsa sahibine geldi');
await click($('[data-act=offer]'));
must(text().includes('Merhaba, arsayı görmek isteriz.'), 'mesaj görünüyor');
await click($('[data-act=accept]')); await tick(60);
log('kabul');
must(text().includes('0542 222 22 22'), 'kabulde müteahhit telefonu açıldı');
await click($('[data-tab=home]'));
await click($('[data-act=parcel]'));
await click($('[data-act=compare]'));
log('karşılaştır');
await click($('[data-tab=msgs]'));
log('mesajlar');
await click($('[data-tab=account]'));
fill({ name: 'Ayşe Yılmaz', phone: '0532 111 11 11', city: 'Ankara' });
await submit('[data-form=account]');
must(sb.T.profiles[0].name === 'Ayşe Yılmaz', 'hesap bilgisi güncellendi');
await click($('[data-act=signOut]')); await tick(60);

// Yönetici
sb.T.profiles[0].role = 'admin';
fill({ email: 'ayse@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
log('yönetici');
must(text().includes('Müteahhit onayları') && $$('#roles [data-role]').length === 2, 'yönetici ekranı ve görünüm düğmeleri');
await click($('[data-act=approve]'));
must(sb.T.contractors[0].status === 'onayli', 'yönetici onayladı');
await click($('[data-role=malik]'));
must(text().includes('Arsalarım'), 'yönetici arsa sahibi görünümüne geçti');

console.log('HATALAR:', JSON.stringify(errors));
if (errors.length) process.exitCode = 1;
console.error = origErr;
fs.rmSync(tmp, { recursive: true, force: true });
