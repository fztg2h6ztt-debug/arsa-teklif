// Girişli sürümün akışını jsdom ve sahte Supabase ile dener: kayıt, giriş, arsa, firma, teklif, kabul, mesaj, yönetici onayı.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { makeFake } from './fake-sb.mjs';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arsa-'));
for (const f of ['app.js', 'calc.js', 'config.js', 'imar.js']) fs.copyFileSync(path.join(src, f), path.join(tmp, f));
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
fill({ firm: 'Demir Yapı', person: 'Murat Demir', city: 'Ankara', since: '2009', taxNo: '1234567890', yetkiNo: '', yetkiGrup: '' });
await submit('[data-form=firm]'); await tick(60);
must(sb.T.contractors.length === 0, 'yetki belgesi girilmeden firma kaydedilmez');
fill({ yetkiNo: 'abc-123', yetkiGrup: 'B' });
await submit('[data-form=firm]'); await tick(60);
must(sb.T.contractors.length === 1 && sb.T.contractors[0].since === 2009 && sb.T.contractors[0].yetki_no === 'ABC-123' && sb.T.contractors[0].yetki_grup === 'B', 'firma ve yetki belgesi kaydı');
must(text().includes('Yetki belgesi ABC-123') && text().includes('onaylanınca 15 gün'), 'Firmam yetki belgesini ve deneme bilgisini gösterir');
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
must(text().includes('Kilitli') && !text().includes(P.ada + ' ada'), 'vitrinde arsa kilitli, ada yok');
await click($('[data-act=parcel]'));
log('kilitli arsa');
must(text().includes('2 hissedar'), 'müteahhit hissedar sayısını görür');
must(!text().includes(`${P.ada} / ${P.parsel}`) && !$('[data-act=offerForm]') && !$('[data-act=unlock]'), 'kilitliyken ada/parsel ve teklif düğmesi yok, hak yokken aç düğmesi yok');
must(text().includes('iPhone uygulamasından'), 'hak yokken iPhone uygulamasına yönlendirir');
must(text().includes('Etimesgut imar hizmetleri') && !!$('a[href="https://www.turkiye.gov.tr/arama?aranan=Etimesgut+imar"]') && !!$('a[href="https://www.turkiye.gov.tr/abb-eimar-8705"]'), 'kilitli arsada imar sorgu bağlantıları');
const conId = sb.T.contractors[0].user_id;
sb.credits[conId] = 1;
await click($('[data-act=reload]')); await tick(60);
await click($('[data-act=unlock]')); await tick(60);
log('kilit açıldı');
must(sb.credits[conId] === 0 && text().includes(`${P.ada} / ${P.parsel}`), 'hak harcandı, ada/parsel göründü');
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
must(text().includes('Yönetim') && text().includes('Müteahhitler') && $$('#roles [data-role]').length === 2, 'yönetici ekranı ve görünüm düğmeleri');
must(text().includes('ABC-123') && !!$('a[href="https://www.turkiye.gov.tr/csb-muteahhit-bilgileri-sorgulama"]'), 'yönetici yetki no ve e-Devlet sorgu bağlantısını görür');
await click($('[data-act=approve]'));
must(sb.T.contractors[0].status === 'onayli', 'yönetici onayladı');
await click($('[data-role=malik]'));
must(text().includes('Arsalarım'), 'yönetici arsa sahibi görünümüne geçti');
// ikinci arsa: İstanbul, ticari, satılık
await click($('[data-act=newParcel]'));
fill({ title: 'Kadıköy dükkan arsası', model: 'satis', useType: 'ticari', city: 'İstanbul', district: 'Kadıköy', ada: '77', parsel: '3', area: '450' });
await submit('[data-form=parcel]'); await tick(60);
must(sb.T.parcels.length === 2 && sb.T.parcels[1].use_type === 'ticari' && sb.T.parcels[1].model === 'satis', 'arsa kullanım türüyle kaydedildi');
await click($('[data-tab=account]'));
await click($('[data-act=signOut]')); await tick(60);

// Müteahhit: onaydan sonra ücretsiz deneme ve filtreler
fill({ email: 'murat@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
log('müteahhit deneme');
must(text().includes('10</b>') || text().includes('10 ücretsiz'), 'onaydan sonra 10 ücretsiz kilit hakkı görünür');
const cards = () => $$('#main button.card[data-act=parcel]').length;
must(cards() === 2, 'filtresiz 2 arsa');
const sel = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
sel('#fl_city', 'İstanbul'); await tick();
must(cards() === 1 && text().includes('Kadıköy dükkan'), 'il filtresi');
must([...$('#fl_district').options].map((o) => o.value).join(',') === ',Kadıköy', 'ilçe listesi seçilen ile göre');
await click($('[data-act=fClear]'));
await click($('[data-act=flt][data-k=use][data-f=ticari]'));
must(cards() === 1, 'kullanım filtresi: ticari');
await click($('[data-act=flt][data-k=use][data-f=konut]'));
must(cards() === 1 && text().includes('Elvan'), 'kullanım filtresi: konut');
await click($('[data-act=fClear]'));
sel('#fl_min', '500'); await tick();
must(cards() === 1 && text().includes('Elvan'), 'tapu alanı en az 500 m²');
sel('#fl_max', '1000'); await tick();
must(cards() === 0, 'tapu alanı 500-1000 m² arası yok');
await click($('[data-act=fClear]'));
await click($('[data-act=flt][data-k=model][data-f=satis]'));
must(cards() === 1 && text().includes('Kadıköy'), 'model filtresi: satılık');
await click($('[data-act=parcel]'));
must(!!$('a[href="https://www.turkiye.gov.tr/arama?aranan=Kad%C4%B1k%C3%B6y+imar"]') && !$('a[href="https://www.turkiye.gov.tr/abb-eimar-8705"]'), 'İstanbul arsasında Ankara bağlantısı yok');
await click($('[data-act=unlock]')); await tick(60);
log('ücretsiz kilit');
must(text().includes('77 / 3') && sb.trials['ABC-123'].used === 1, 'ücretsiz deneme hakkıyla kilit açıldı');


// ---------------------------------------------------------------- 1. aşama
must(!!sb.T.messages[0].read_at, 'arsa sahibi açınca mesaj okundu olarak işaretlendi');
// müteahhit tercihleri
await click($('[data-tab=profile]'));
const fset = (sel, v) => { const el = $(sel); if (!el) throw new Error('alan yok ' + sel); el.value = v; };
fset('#c_workCities', 'Ankara, Kocaeli'); fset('#c_minM2', '500'); fset('#c_maxM2', '2.000'); fset('#c_capacityUnits', '40'); fset('#c_companyType', 'limited');
$('[name=useTypes][value=konut]').checked = true;
await submit('[data-form=firm]'); await tick(60);
const C = sb.T.contractors[0];
must(C.work_cities.join('|') === 'Ankara|Kocaeli' && C.min_m2 === 500 && C.max_m2 === 2000 && C.use_types.join() === 'konut' && C.company_type === 'limited', 'müteahhit tercihleri kaydedildi');
must(text().includes('Güven puanı'), 'Firmam güven puanını gösterir');
await click($('[data-tab=browse]'));
must(text().includes('Size uygun') && text().includes('Ankara ilinde çalışıyor'), 'uygun arsa öne çıktı');
await click($('[data-act=bMode][data-m=harita]'));
must(text().includes('Konumu girilmemiş 2 arsa'), 'harita görünümü konumsuz arsaları sayar');
await click($('[data-act=bMode][data-m=liste]'));
// bildirim zili
must(!!$('.bell i'), 'okunmamış bildirim sayısı görünür');
await click($('.bell')); await tick(60);
must(text().includes('Teklifiniz kabul edildi') && sb.T.notifications.filter((x) => x.user_id === conId).every((x) => x.read_at), 'bildirimler açıldı ve okundu');
// satılık arsaya geçerlilik tarihli teklif ve şikâyet
await click($('[data-tab=browse]'));
await click($('[data-act=flt][data-k=model][data-f=satis]'));
await click($('[data-act=parcel]'));
await click($('[data-act=offerForm]'));
must(!$('[name=financeModel]') && !!$('[name=validUntil]'), 'satılık teklifte yalnızca geçerlilik tarihi');
fill({ price: '9.500.000', validUntil: '2027-01-31' });
await submit('[data-form=offer]'); await tick(60);
must(sb.T.offers[1].price === 9500000 && sb.T.offers[1].valid_until === '2027-01-31', 'teklif geçerlilik tarihiyle kaydedildi');
must(sb.T.notifications.some((x) => x.kind === 'yeni_teklif' && x.link === 'offer:' + sb.T.offers[1].id), 'arsa sahibine yeni teklif bildirimi');
await click($('[data-tab=browse]'));
await click($('[data-act=parcel]'));
await click($('[data-act=report]'));
fill({ reason: 'yanlis_bilgi', note: 'Alan yanlış yazılmış' });
await submit('[data-form=report]'); await tick(60);
must(sb.T.reports.length === 1 && sb.T.reports[0].target_type === 'parcel' && sb.T.reports[0].reporter_id === conId, 'şikâyet yöneticiye gitti');
await click($('[data-tab=account]'));
await click($('[data-act=signOut]')); await tick(60);

// Arsa sahibi (yönetici hesabı, arsa sahibi görünümü): taslak, potansiyel, gizli belge, değerlendirme, sözleşme
fill({ email: 'ayse@test.tr', password: 'sifre123' });
await submit('[data-form=signin]'); await tick(80);
await click($('[data-role=malik]'));
await click($('[data-act=newParcel]'));
fill({ title: 'Çankaya taslak', district: 'Çankaya', ada: '10', parsel: '2', area: '1000', kaks: '2', taks: '0,4', expectedRatio: '45', hmax: '15,50 m', lat: '39,9334', lng: '32,8597' });
await click($('button[name=status][value=taslak]')); await tick(80);
const D = sb.T.parcels[2];
must(D && D.status === 'taslak' && D.lat === 39.9334 && D.expected_ratio === 45 && D.hmax === '15,50 m' && !D.published_at, 'taslak konum ve beklentiyle kaydedildi');
must(text().includes('Bu ilan taslak') && text().includes('Arsa potansiyeli') && text().includes('≈ 13') && text().includes('≈ 5') && text().includes('Resmi imar durumu, proje ya da belediye onayı değildir'), 'potansiyel hesap ve resmi değil notu');
must(!!$('.map'), 'tam konum haritası arsa sahibine görünür');
must(text().includes('Arsanıza uygun müteahhitler') && text().includes('Demir Yapı'), 'uygun müteahhit önerisi');
fset('#pdockind', 'tapu');
const pd = $('#pdoc');
Object.defineProperty(pd, 'files', { value: [new w.File(['x'], 'tapu.pdf', { type: 'application/pdf' })] });
pd.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(60);
must(sb.T.parcel_docs.some((d) => d.name === 'tapu.pdf' && d.private) && text().includes('yalnızca siz ve yönetici'), 'tapu gizli belge olarak yüklendi');
await click($('[data-act=setPStatus][data-s=acik]')); await tick(60);
must(sb.T.parcels[2].status === 'acik' && !!sb.T.parcels[2].published_at, 'taslak yayına alındı');
// değerlendirme ve sözleşme taslağı
await click($('[data-tab=inbox]'));
await click($$('[data-act=offer]').find((b) => b.textContent.includes('Demir Yapı') && !b.textContent.includes('9.500.000')));
$('[data-form=msg] [name=body]').value = 'Pazartesi uygunum.'; await submit('[data-form=msg]');
must(text().includes('Pazartesi uygunum.') && text().includes('İletildi'), 'gönderilen mesajda iletildi bilgisi');
await click($('[data-act=contract]'));
must(text().includes('KAT KARŞILIĞI İNŞAAT SÖZLEŞMESİ TASLAĞI') && text().includes('512 ada 8 parsel') && text().includes('noterde'), 'sözleşme taslağı');
await click($('[data-act=back]'));
$('[name=rating][value="4"]').checked = true; fill({ body: 'Görüşmeler düzgün geçti.' });
await submit('[data-form=review]'); await tick(60);
must(sb.T.reviews.length === 1 && sb.T.reviews[0].rating === 4, 'değerlendirme kaydedildi');
await click($('[data-act=firm]'));
must(text().includes('★★★★☆') && text().includes('Görüşmeler düzgün geçti.'), 'firma profilinde değerlendirme');
// yönetici
await click($('[data-role=admin]'));
await click($('[data-act=atab][data-t=sikayet]'));
must(text().includes('Yanlış bilgi') && text().includes('Alan yanlış yazılmış'), 'yönetici şikâyeti görür');
await click($('[data-act=repStatus][data-s=kapandi]')); await tick(60);
must(sb.T.reports[0].status === 'kapandi', 'şikâyet kapatıldı');
await click($('[data-act=atab][data-t=ilan]'));
await click($$('[data-act=parcel]').find((b) => b.textContent.includes('Çankaya')));
await click($('[data-act=verParcel]')); await tick(60);
must(sb.T.parcels[2].owner_verified === true, 'yönetici tapuyu kontrol edildi işaretledi');
await click($('[data-role=admin]'));
await click($('[data-act=atab][data-t=kullanici]'));
await click($(`[data-act=ban][data-id="${conId}"]`)); await tick(60);
must(sb.T.profiles.find((x) => x.id === conId).banned === true, 'kullanıcı engellendi');
await click($(`[data-act=ban][data-id="${conId}"]`)); await tick(60);
must(sb.T.profiles.find((x) => x.id === conId).banned === false, 'engel kaldırıldı');
await click($('[data-act=atab][data-t=istatistik]'));
must(text().includes('Yayındaki ilan') && text().includes('Ankara'), 'istatistik');
await click($('[data-act=atab][data-t=muteahhit]'));
await click($('[data-act=firm]'));
await click($('[data-act=verProject]')); await tick(60);
must(sb.T.contractor_projects[0].verified === true, 'yönetici projeyi doğruladı');

console.log('HATALAR:', JSON.stringify(errors));
if (errors.length) process.exitCode = 1;
console.error = origErr;
fs.rmSync(tmp, { recursive: true, force: true });
