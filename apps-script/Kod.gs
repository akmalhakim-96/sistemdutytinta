/**
 * Duty Master: penghubung antara website dan Google Sheet ini.
 *
 * Cara pasang (sekali sahaja):
 *  1. Dalam Google Sheet: Extensions > Apps Script. Padam kod sedia ada, tampal semua kod ini, Save.
 *  2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Salin URL yang berakhir /exec.
 *  3. Buka semula Google Sheet. Menu Duty Master > Tetapkan password Admin Master.
 *  4. Di website: Admin > Tetapan > Email admin. Admin masuk dengan akaun Google sekolah yang emailnya
 *     ada di situ. Admin Master juga boleh, jika emailnya ditanda Admin Master;
 *     password Admin Master kekal sebagai simpanan, dan boleh ditetapkan semula di menu Duty Master jika terlupa.
 *  5. Menu Duty Master > Benarkan log masuk Google (sekali sahaja).
 *
 * Password disimpan sebagai hash dalam Script Properties, begitu juga senarai email admin. Password tidak pernah dihantar ke website.
 */

var KATEGORI = { arrival: 'Arrival', breakfast: 'Breakfast', playtime: 'Play Time', zuhur: 'Zuhur', lunch: 'Lunch', dismissal: 'Dismissal' };
var HARI = { Monday: 'Isnin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Khamis', Friday: 'Jumaat' };
var KEPALA = {
  guru: ['ID', 'Nama', 'Gelaran', 'Kali Arrival', 'Sudah Arrival', 'Duty Terkumpul', 'Utamakan 3 Duty'],
  email: ['Nama', 'Email', 'Jadual Diberi', 'Cara', 'ID', 'Rekod', 'Dihantar'],
  relief: ['Tarikh', 'Waktu', 'Mula', 'Tamat', 'Tidak Hadir', 'Subjek', 'Kelas', 'Pengganti', 'Nota', 'ID Tidak Hadir', 'ID Pengganti'],
  cuti: ['Tarikh', 'Nama', 'Sebab', 'Waktu', 'ID', 'Dikira'],
  waktu: ['Guru', 'Nama Dalam Jadual', 'Hari', 'Waktu', 'Mula', 'Tamat', 'Subjek', 'Kelas', 'Bilik', 'ID'],
  jadual: ['ID', 'Jenis Duty', 'Hari', 'Masa', 'Tempat', 'Level', 'Guru Bertugas', 'Bilangan Guru', 'Tarikh', 'Minggu', 'Kumpulan'],
  tetapan: ['Perkara', 'Nilai']
};
var TAB = { awam: { guru: 'Guru', jadual: 'Jadual', tetapan: 'Tetapan' }, draf: { guru: 'Draf Guru', jadual: 'Draf Jadual', tetapan: 'Draf Tetapan' } };
var TAB_EMAIL = 'Email Guru', TAB_RASMI = 'Sumber Email', TAB_WAKTU = 'Jadual Waktu', TAB_RELIEF = 'Relief Kelas', TAB_CUTI = 'Rekod Cuti';
var SEL_MAKS = 45000; // satu sel Google Sheet memuatkan 50,000 aksara; gambar dipecahkan ke beberapa sel
var SESI_SAAT = 21600;
// ID klien Google khas untuk website duty (bukan rahsia). Alamat website duty mesti ada dalam "Authorized JavaScript origins" ID itu.
var GOOGLE_ID = '969529559470-s7hn7me3tl8n5l3j8sg9gmsd2ott6f41.apps.googleusercontent.com', DOMAIN_EMAIL = 'sekolahtinta.edu.my';

// ---------- Menu dalam Google Sheet ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Duty Master')
    .addItem('Tetapkan password Admin', 'tetapkanAdmin')
    .addItem('Tetapkan password Admin Master', 'tetapkanMaster')
    .addItem('Benarkan hantar email', 'benarkanEmail')
    .addItem('Benarkan log masuk Google', 'benarkanGoogle')
    .addToUi();
}
// Google minta kebenaran kali pertama fungsi ini dijalankan
function benarkanEmail() {
  tabEmail_();
  SpreadsheetApp.getUi().alert('Email sudah dibenarkan. Baki hari ini: ' + MailApp.getRemainingDailyQuota() + ' email. Isi alamat cikgu dalam tab "' + TAB_EMAIL + '".');
}
// Google minta kebenaran kali pertama fungsi ini dijalankan
function benarkanGoogle() {
  tanyaGoogle_('cuba');
  SpreadsheetApp.getUi().alert('Log masuk Google sudah dibenarkan.');
}
function tetapkanAdmin() {
  if (googleSahaja_()) { SpreadsheetApp.getUi().alert('Admin kini masuk dengan akaun Google sekolah. Tambah atau buang email di website: Admin > Tetapan > Email admin.'); return; }
  tetapkan_('admin', 'Admin');
}
function tetapkanMaster() { tetapkan_('master', 'Admin Master'); }
function tetapkan_(peranan, nama) {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Password ' + nama, 'Taip password baru (sekurang-kurangnya 6 aksara):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var p = r.getResponseText().trim();
  if (p.length < 6) { ui.alert('Password terlalu pendek. Tiada apa yang ditukar.'); return; }
  var props = PropertiesService.getScriptProperties();
  var lain = peranan === 'admin' ? 'master' : 'admin';
  if (padan_(p, props.getProperty('pw_' + lain))) { ui.alert('Password Admin dan Admin Master mesti berbeza. Tiada apa yang ditukar.'); return; }
  var garam = Utilities.getUuid();
  props.setProperty('pw_' + peranan, garam + ':' + hash_(garam + p));
  props.setProperty('sesi', Utilities.getUuid()); // semua sesi lama tamat
  ui.alert('Password ' + nama + ' sudah ditetapkan.');
}

// ---------- Website ----------
function doGet(e) {
  return jawab_(function () {
    if (e && e.parameter && e.parameter.cara) return { ok: true, cara: emailAdmin_().length ? 'google' : 'password' };
    var d = awam_();
    if (e && e.parameter && e.parameter.v === d.versi) return { ok: true, versi: d.versi, sama: true };
    return d;
  });
}

function doPost(e) {
  return jawab_(function () {
    var q = JSON.parse(e.postData.contents);
    if (q.aksi === 'masuk') return masuk_(q.password);
    if (q.aksi === 'masukGoogle') return masukGoogle_(q.google);
    if (q.aksi === 'keluar') { if (q.token) CacheService.getScriptCache().remove('t_' + q.token); return { ok: true }; }
    var peranan = sesi_(q.token);
    if (q.aksi === 'draf') return { ok: true, peranan: peranan, draf: baca_('draf') || baca_('awam') };
    if (q.aksi === 'dataRasmi') return { ok: true, rasmi: dataRasmi_() };
    return berkunci_(function () {
      if (q.aksi === 'adminEmail' || q.aksi === 'ubahAdminEmail') {
        if (peranan !== 'master') throw new Error('Hanya Admin Master boleh mengurus email admin.');
        if (q.aksi === 'ubahAdminEmail') ubahAdminEmail_(q.tambah, q.buang);
        return { ok: true, admin: emailAdmin_(), google: GOOGLE_ID };
      }
      if (q.aksi === 'simpanDraf') { simpan_('draf', semak_(q.data), peranan, q.data.masa); return { ok: true }; }
      if (q.aksi === 'terbit') {
        var data = semak_(q.data);
        simpan_('awam', data, peranan, q.data.masa);
        simpan_('draf', data, peranan, q.data.masa);
        return awam_();
      }
      if (q.aksi === 'jadualGuru') return jadualGuru_();
      if (q.aksi === 'simpanJadualGuru') { simpanJadualGuru_(q.rows); return jadualGuru_(); }
      if (q.aksi === 'simpanRelief') { simpanRelief_(q.tambah || [], q.buang || []); return { ok: true, relief: relief_() }; }
      if (q.aksi === 'simpanCuti') { simpanCuti_(q.tambah || [], q.buang || []); return { ok: true, cuti: cuti_() }; }
      if (q.aksi === 'tandaDiberi') { tandaDiberi_(q.rekod, q.cara); return { ok: true, email: senaraiEmail_() }; }
      if (q.aksi === 'hantarJadual') return hantarJadual_(q);
      if (q.aksi === 'simpanEmail') { simpanEmail_(q.senarai); return { ok: true, email: senaraiEmail_() }; }
      if (q.aksi === 'hantarEmail') return hantarEmail_(q);
      if (q.aksi === 'statusArrival') {
        if (peranan !== 'master') throw new Error('Hanya Admin Master boleh menukar status giliran.');
        var tanda = {};
        q.data.teachers.forEach(function (t) { tanda[t.id] = t; });
        ['awam', 'draf'].forEach(function (set) {
          var s = baca_(set);
          if (!s) return;
          s.teachers.forEach(function (t) { var n = tanda[t.id]; if (n) { t.arrivalCompleted = !!n.arrivalCompleted; t.arrivalCount = Number(n.arrivalCount) || 0; } });
          tulisGuru_(TAB[set].guru, s.teachers);
        });
        buangCache_();
        return awam_();
      }
      throw new Error('Permintaan tidak dikenali.');
    });
  });
}
function berkunci_(kerja) {
  var kunci = LockService.getScriptLock();
  kunci.waitLock(20000);
  try { return kerja(); } finally { kunci.releaseLock(); }
}

function jawab_(kerja) {
  var r;
  try { r = kerja(); } catch (x) { r = { ok: false, ralat: x.message, sesiTamat: !!x.sesiTamat }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Password dan sesi ----------
function hash_(teks) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, teks, Utilities.Charset.UTF_8)); }
function padan_(p, simpanan) {
  if (!simpanan) return false;
  var i = simpanan.indexOf(':');
  return hash_(simpanan.slice(0, i) + p) === simpanan.slice(i + 1);
}
function masuk_(p) {
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  if (!props.getProperty('pw_admin') && !props.getProperty('pw_master')) throw new Error('Password belum ditetapkan. Buka Google Sheet, menu Duty Master.');
  var salah = Number(cache.get('salah') || 0);
  if (salah >= 10) throw new Error('Terlalu banyak cubaan salah. Cuba lagi selepas 10 minit.');
  p = String(p || '');
  var peranan = padan_(p, props.getProperty('pw_master')) ? 'master' : !googleSahaja_() && padan_(p, props.getProperty('pw_admin')) ? 'admin' : null;
  if (!peranan) { cache.put('salah', String(salah + 1), 600); return { ok: true, peranan: null }; }
  cache.remove('salah');
  return mulaSesi_(peranan, peranan);
}
function mulaSesi_(peranan, siapa) {
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('t_' + token, siapa + ':' + (PropertiesService.getScriptProperties().getProperty('sesi') || ''), SESI_SAAT);
  return { ok: true, peranan: peranan, token: token, draf: baca_('draf') || baca_('awam') };
}
function sesi_(token) {
  var v = token && CacheService.getScriptCache().get('t_' + token);
  var sah = v && v.slice(v.indexOf(':') + 1) === (PropertiesService.getScriptProperties().getProperty('sesi') || '');
  if (!sah) { var x = new Error('Sesi admin sudah tamat. Sila log keluar dan masuk semula.'); x.sesiTamat = true; throw x; }
  var siapa = v.slice(0, v.indexOf(':')).split('|'); // google|email bila masuk dengan Google: peranan ikut senarai semasa
  if (siapa[1] && !adaAdmin_(siapa[1])) { var y = new Error('Email ini tidak lagi dibenarkan sebagai admin.'); y.sesiTamat = true; throw y; }
  return siapa[1] ? perananEmail_(siapa[1]) : siapa[0];
}

// ---------- Admin masuk dengan akaun Google sekolah ----------
// Senarai email dalam Script Properties, diurus oleh Admin Master sahaja
function emailAdmin_() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('admin_email') || '[]'); }
function perananEmail_(email) { return emailAdmin_().some(function (a) { return a.email === email && a.master === true; }) ? 'master' : 'admin'; }
function adaAdmin_(email) { return emailAdmin_().some(function (a) { return a.email === email; }); }
// Password Admin lama berhenti sebaik admin pertama berjaya masuk dengan Google, supaya tiada siapa terkunci jika Google belum siap disambung
function googleSahaja_() { return !!PropertiesService.getScriptProperties().getProperty('google_ok'); }
function bersihEmail_(e) { return String(e || '').trim().toLowerCase(); }
function ubahAdminEmail_(tambah, buang) {
  var senarai = emailAdmin_();
  if (tambah) {
    var e = bersihEmail_(tambah.email);
    if (!emailSah_(e) || e.length > 120 || e.split('@')[1] !== DOMAIN_EMAIL) throw new Error('Guna email sekolah (@' + DOMAIN_EMAIL + '). Tiada apa yang disimpan.');
    if (adaAdmin_(e)) throw new Error('Email itu sudah ada dalam senarai.');
    if (senarai.length >= 40) throw new Error('Senarai sudah penuh (40 email). Buang yang tidak perlu dahulu.');
    senarai.push({ email: e, nama: String(tambah.nama || '').trim().slice(0, 60), master: tambah.master === true });
  }
  if (buang) senarai = senarai.filter(function (a) { return a.email !== bersihEmail_(buang); });
  PropertiesService.getScriptProperties().setProperty('admin_email', JSON.stringify(senarai));
}
function tanyaGoogle_(bukti) { return UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(bukti), { muteHttpExceptions: true }); }
// Google sahkan pemilik akaun; senarai Admin Master menentukan siapa boleh masuk
function masukGoogle_(bukti) {
  var r, salah = 'Log masuk Google tidak sah. Cuba sekali lagi.';
  if (!bukti || typeof bukti !== 'string') throw new Error(salah);
  try { r = tanyaGoogle_(bukti); } catch (x) { throw new Error('Google Sheet belum dibenarkan menyemak akaun Google. Admin Master: buka Google Sheet, menu Duty Master > Benarkan log masuk Google.'); }
  if (r.getResponseCode() !== 200) throw new Error(salah);
  var t = JSON.parse(r.getContentText());
  if (t.aud !== GOOGLE_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(t.iss) || !(Number(t.exp) * 1000 > Date.now())) throw new Error(salah);
  if (String(t.email_verified) !== 'true' || t.hd !== DOMAIN_EMAIL) throw new Error('Guna akaun Google sekolah (@' + DOMAIN_EMAIL + ').');
  var e = bersihEmail_(t.email);
  if (!adaAdmin_(e)) throw new Error(e + ' belum dibenarkan sebagai admin. Minta Admin Master tambah email ini.');
  if (!googleSahaja_()) PropertiesService.getScriptProperties().setProperty('google_ok', '1');
  return mulaSesi_(perananEmail_(e), 'google|' + e);
}

// ---------- Baca ----------
function awam_() {
  var cache = CacheService.getScriptCache(), c = cache.get('awam');
  if (c) return JSON.parse(c);
  var d = { ok: true, state: baca_('awam') || { teachers: [], slots: [], settings: {} } };
  d.versi = hash_(JSON.stringify(d.state));
  try { cache.put('awam', JSON.stringify(d), 30); } catch (x) { /* terlalu besar untuk cache: baca terus dari Sheet */ }
  return d;
}
function buangCache_() { CacheService.getScriptCache().remove('awam'); }

function baris_(nama) {
  var s = SpreadsheetApp.getActive().getSheetByName(nama);
  if (!s || s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, s.getLastColumn()).getDisplayValues();
}
function terbalik_(m) { var r = {}; Object.keys(m).forEach(function (k) { r[m[k].toLowerCase()] = k; r[k.toLowerCase()] = k; }); return r; }
function kunciNama_(n) { return String(n).trim().replace(/\s+/g, ' ').toUpperCase(); }

function baca_(set) {
  var tab = TAB[set], guru = baris_(tab.guru).filter(function (r) { return r[1].trim(); });
  if (!guru.length) return null;
  var idNama = {};
  var teachers = guru.map(function (r) {
    var id = r[0].trim() || 'g-' + kunciNama_(r[1]);
    idNama[kunciNama_(r[1])] = id;
    return { id: id, name: r[1].trim(), role: r[2] || 'Teacher', arrivalCount: Number(r[3]) || 0, arrivalCompleted: ya_(r[4]), dutyTotal: Number(r[5]) || 0, light: ya_(r[6]) };
  });
  var kat = terbalik_(KATEGORI), hari = terbalik_(HARI);
  var slots = baris_(tab.jadual).map(function (r, i) {
    var c = kat[r[1].trim().toLowerCase()], h = hari[r[2].trim().toLowerCase()];
    if (!c || !h) return null;
    var x = { id: r[0].trim() || 's-' + (i + 2), categoryId: c, day: h, time: r[3], location: r[4], level: r[5], group: r[10] || '' };
    x.teacherIds = r[6].split(',').map(function (n) { return idNama[kunciNama_(n)]; }).filter(function (v, k, a) { return v && a.indexOf(v) === k; });
    if (r[7] !== '') x.need = Number(r[7]) || 0;
    if (r[8]) x.date = r[8];
    if (r[9]) x.week = Number(r[9]) || 1;
    return x;
  }).filter(Boolean);
  var settings = {}, masa = null;
  baris_(tab.tetapan).forEach(function (r) {
    if (!r[0]) return;
    var v = r.slice(1).join('');
    if (r[0] === 'masa') { masa = v || null; return; }
    settings[r[0]] = v === 'TRUE' ? true : v === 'FALSE' ? false : r[0] === 'fireworksDuration' ? Number(v) : v;
  });
  return { teachers: teachers, slots: slots, settings: settings, masa: masa };
}
function ya_(v) { return /^(ya|true|1|x)$/i.test(String(v).trim()); }

// ---------- Tulis ----------
function semak_(d) {
  if (!d || !Array.isArray(d.teachers) || !Array.isArray(d.slots) || !d.teachers.length) throw new Error('Data tidak lengkap. Tiada apa yang disimpan.');
  var nama = {};
  d.teachers.forEach(function (t) {
    var k = kunciNama_(t.name);
    if (!k) throw new Error('Ada cikgu tanpa nama.');
    if (k.indexOf(',') >= 0) throw new Error('Nama "' + t.name + '" tidak boleh ada koma.');
    if (nama[k]) throw new Error('Nama "' + t.name + '" ada dua kali. Bezakan nama itu dahulu.');
    nama[k] = 1;
  });
  return d;
}
function simpan_(set, d, peranan, masa) {
  var tab = TAB[set], id = {};
  // Tetapan hanya boleh ditukar oleh Admin Master
  var lama = baca_(set) || baca_('awam'), tetapan = peranan === 'master' || !lama ? d.settings || {} : lama.settings;
  d.teachers.forEach(function (t) { id[t.id] = t.name.trim(); });
  tulisGuru_(tab.guru, d.teachers);
  tulis_(tab.jadual, KEPALA.jadual, d.slots.map(function (s) {
    return [s.id, KATEGORI[s.categoryId] || s.categoryId, HARI[s.day] || s.day, s.time, s.location, s.level, (s.teacherIds || []).map(function (i) { return id[i]; }).filter(Boolean).join(', '),
      s.need === undefined ? '' : s.need, s.date || '', s.week || '', s.group || ''];
  }));
  var baris = Object.keys(tetapan).filter(function (k) { return k !== 'adminPassword'; }).map(function (k) {
    var v = tetapan[k] === true ? 'TRUE' : tetapan[k] === false ? 'FALSE' : String(tetapan[k] === null || tetapan[k] === undefined ? '' : tetapan[k]), r = [k];
    do { r.push(v.slice(0, SEL_MAKS)); v = v.slice(SEL_MAKS); } while (v);
    return r;
  });
  baris.push(['masa', masa || new Date().toISOString()]);
  tulis_(tab.tetapan, KEPALA.tetapan, baris);
  buangCache_();
}
function tulisGuru_(nama, teachers) {
  tulis_(nama, KEPALA.guru, teachers.map(function (t) { return [t.id, t.name.trim(), t.role || '', t.arrivalCount || 0, t.arrivalCompleted ? 'Ya' : '', t.dutyTotal || 0, t.light ? 'Ya' : '']; }));
}
function tulis_(nama, kepala, baris) {
  var ss = SpreadsheetApp.getActive(), s = ss.getSheetByName(nama) || ss.insertSheet(nama);
  var lebar = baris.reduce(function (m, r) { return Math.max(m, r.length); }, kepala.length);
  var semua = [kepala].concat(baris).map(function (r) {
    r = r.map(function (v) { v = String(v === null || v === undefined ? '' : v); return /^[=']/.test(v) ? "'" + v : v; });
    while (r.length < lebar) r.push('');
    return r;
  });
  if (s.getMaxRows() < semua.length) s.insertRowsAfter(s.getMaxRows(), semua.length - s.getMaxRows());
  if (s.getMaxColumns() < lebar) s.insertColumnsAfter(s.getMaxColumns(), lebar - s.getMaxColumns());
  s.getRange(1, 1, semua.length, lebar).setNumberFormat('@').setValues(semua);
  var bakiBaris = s.getMaxRows() - semua.length, bakiLajur = s.getMaxColumns() - lebar;
  if (bakiBaris > 0) s.getRange(semua.length + 1, 1, bakiBaris, s.getMaxColumns()).clearContent();
  if (bakiLajur > 0) s.getRange(1, lebar + 1, semua.length, bakiLajur).clearContent();
}

// ---------- Jadual waktu guru dan email ----------
// Hanya admin yang sudah masuk boleh membaca bahagian ini, termasuk alamat email. Orang awam tidak.
function jadualGuru_() {
  var rows = baris_(TAB_WAKTU).map(function (r) {
    return { id: r[9], nama: r[1], hari: r[2], waktu: r[3], mula: r[4], tamat: r[5], subjek: r[6], kelas: r[7], bilik: r[8] };
  }).filter(function (r) { return r.nama; });
  return { ok: true, rows: rows, relief: relief_(), cuti: cuti_(), email: senaraiEmail_() };
}
// Relief kelas: semua disimpan, 60 hari terakhir dihantar kepada admin untuk kira giliran
function dari_() { return Utilities.formatDate(new Date(Date.now() - 60 * 864e5), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd'); }
function relief_() {
  var dari = dari_();
  return baris_(TAB_RELIEF).filter(function (r) { return r[0] >= dari; }).map(function (r) {
    return { tarikh: r[0], waktu: r[1], mula: r[2], tamat: r[3], outNama: r[4], subjek: r[5], kelas: r[6], inNama: r[7], nota: r[8], out: r[9], in: r[10] };
  });
}
function cuti_() {
  var dari = dari_();
  return baris_(TAB_CUTI).filter(function (r) { return r[0] >= dari && r[4]; }).map(function (r) { return { tarikh: r[0], nama: r[1], sebab: r[2], waktu: r[3], id: r[4], dikira: r[5] || 'Ya' }; });
}
function simpanCuti_(tambah, buang) {
  var tolak = {}, baru = tambah.map(function (g) { return [g.tarikh, g.nama, g.sebab, g.waktu, g.id, g.dikira || 'Ya']; });
  buang.forEach(function (k) { tolak[k] = 1; });
  baru.forEach(function (r) { tolak[r[0] + '|' + r[4]] = 1; });
  tulis_(TAB_CUTI, KEPALA.cuti, baris_(TAB_CUTI).filter(function (r) { return !tolak[r[0] + '|' + r[4]]; }).concat(baru));
}
function simpanRelief_(tambah, buang) {
  var kunci = function (r) { return [r[0], r[2], r[9]].join('|'); }, tolak = {};
  var baru = tambah.map(function (g) { return [g.tarikh, g.waktu, g.mula, g.tamat, g.outNama, g.subjek, g.kelas, g.inNama, g.nota, g.out, g.in]; });
  buang.forEach(function (k) { tolak[k] = 1; });
  baru.forEach(function (r) { tolak[kunci(r)] = 1; });
  tulis_(TAB_RELIEF, KEPALA.relief, baris_(TAB_RELIEF).filter(function (r) { return !tolak[kunci(r)]; }).concat(baru));
}
function simpanJadualGuru_(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Jadual kosong. Tiada apa yang disimpan.');
  var nama = {};
  (baca_('awam') || { teachers: [] }).teachers.forEach(function (t) { nama[t.id] = t.name; });
  tulis_(TAB_WAKTU, KEPALA.waktu, rows.map(function (r) { return [nama[r.id] || '', r.nama, r.hari, r.waktu, r.mula, r.tamat, r.subjek, r.kelas, r.bilik, nama[r.id] ? r.id : '']; }));
}
// Tab email: baris baru ditambah untuk cikgu baru, baris sedia ada tidak diganggu
function tabEmail_() {
  var ss = SpreadsheetApp.getActive(), s = ss.getSheetByName(TAB_EMAIL);
  if (!s) { tulis_(TAB_EMAIL, KEPALA.email, []); s = ss.getSheetByName(TAB_EMAIL); }
  var ada = {};
  baris_(TAB_EMAIL).forEach(function (r) { ada[r[4]] = true; });
  var baru = (baca_('awam') || { teachers: [] }).teachers.filter(function (t) { return !ada[t.id]; }).map(function (t) { return [t.name, '', '', '', t.id, '']; });
  tambahEmail_(s, baru);
  return s;
}
function tambahEmail_(s, baru) {
  if (!baru.length) return;
  var mula = s.getLastRow() + 1, kurang = mula + baru.length - 1 - s.getMaxRows();
  if (kurang > 0) s.insertRowsAfter(s.getMaxRows(), kurang);
  s.getRange(mula, 1, baru.length, 6).setNumberFormat('@').setValues(baru);
}
function emailSah_(e) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e); }
function senaraiEmail_() {
  tabEmail_();
  return baris_(TAB_EMAIL).map(function (r) { return { id: r[4], nama: r[0], alamat: r[1].trim(), hantar: r[6] || '', ada: emailSah_(r[1].trim()), diberi: r[2], cara: r[3], rekod: r[5] }; });
}
function tandaDiberi_(rekod, cara) {
  var s = tabEmail_(), masa = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'd/M/yyyy h:mm a');
  baris_(TAB_EMAIL).forEach(function (r, i) {
    if (!Object.prototype.hasOwnProperty.call(rekod, r[4])) return;
    var v = rekod[r[4]];
    s.getRange(i + 2, 3, 1, 2).setNumberFormat('@').setValues([[v ? (v.diberi || masa) : '', v ? (v.cara || cara || '') : '']]);
    s.getRange(i + 2, 6, 1, 1).setNumberFormat('@').setValues([[v ? v.rekod : '']]);
  });
}
function hantarJadual_(q) {
  tabEmail_();
  var r = baris_(TAB_EMAIL).filter(function (x) { return x[4] === q.id; })[0], ke = r ? r[1].trim() : '';
  if (!emailSah_(ke)) throw new Error('Tiada alamat email yang betul dalam tab "' + TAB_EMAIL + '".');
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Had email Google untuk hari ini sudah habis. Cuba lagi esok.');
  MailApp.sendEmail({
    to: ke, subject: 'Jadual waktu dan duty: ' + r[0], body: String(q.teks || ''), name: 'Duty Sekolah Tinta',
    attachments: [Utilities.newBlob(Utilities.base64Decode(q.pdf), 'application/pdf', q.fail)]
  });
  var rekod = {}; rekod[q.id] = { rekod: q.rekod };
  tandaDiberi_(rekod, 'Email');
  return { ok: true, email: senaraiEmail_() };
}

// ---------- Email jadual daripada app Relief Class ----------
// Alamat yang ditaip dalam app, atau diambil daripada data rasmi. Cikgu di luar Duty Master dapat baris baru.
function simpanEmail_(senarai) {
  if (!Array.isArray(senarai) || !senarai.length) throw new Error('Tiada email untuk disimpan.');
  var bersih = senarai.map(function (x) {
    var e = String(x.email || '').trim(), id = String(x.id || '').trim(), n = String(x.nama || '').trim();
    if (!id || !n) throw new Error('Nama cikgu tidak lengkap. Tiada apa yang disimpan.');
    if (e && (!emailSah_(e) || /^[=+\-']/.test(e))) throw new Error('Alamat email ' + n + ' tidak betul. Tiada apa yang disimpan.');
    return { id: id, nama: n.replace(/^[=+\-']+/, ''), email: e };
  });
  var s = tabEmail_(), baris = {}, baru = [];
  baris_(TAB_EMAIL).forEach(function (r, i) { if (r[4] && !baris[r[4]]) baris[r[4]] = i + 2; });
  bersih.forEach(function (x) {
    if (baris[x.id]) s.getRange(baris[x.id], 2, 1, 1).setNumberFormat('@').setValues([[x.email]]);
    else baru.push([x.nama, x.email, '', '', x.id, '']);
  });
  tambahEmail_(s, baru);
}
// Data rasmi cikgu: pautan sheet itu diisi dalam tab "Sumber Email", sel A2. Hanya lajur nama dan email dibaca.
function dataRasmi_() {
  var r = baris_(TAB_RASMI)[0], pautan = r ? r[0].trim() : '', fail;
  if (!pautan) throw new Error('Pautan data rasmi belum diisi dalam tab "' + TAB_RASMI + '".');
  try { fail = SpreadsheetApp.openByUrl(pautan); } catch (x) { throw new Error('Sheet data rasmi cikgu tidak dapat dibuka.'); }
  var tab = fail.getSheets();
  for (var i = 0; i < tab.length; i++) {
    var s = tab[i], n = s.getLastRow();
    if (n < 2) continue;
    var kepala = s.getRange(1, 1, 1, s.getLastColumn()).getDisplayValues()[0].map(function (k) { return k.trim().toLowerCase(); });
    var nama = kepala.indexOf('nama penuh'), email = kepala.indexOf('email sekolah'), tc = kepala.indexOf('nama tc');
    if (nama < 0 || email < 0) continue;
    var lajur = function (k) { return k < 0 ? [] : s.getRange(2, k + 1, n - 1, 1).getDisplayValues(); };
    var a = lajur(nama), b = lajur(email), c = lajur(tc);
    return a.map(function (x, j) { return { nama: x[0].trim(), email: b[j][0].trim(), tc: c[j] ? c[j][0].trim() : '' }; }).filter(function (x) { return x.nama; });
  }
  throw new Error('Lajur "Nama penuh" dan "Email sekolah" tidak dijumpai dalam data rasmi cikgu.');
}
function html_(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '<br>'); }
// Satu email untuk seorang cikgu. Alamat diambil daripada tab Email Guru, bukan daripada website.
function hantarEmail_(q) {
  var s = tabEmail_(), no = -1, r = null;
  baris_(TAB_EMAIL).forEach(function (x, i) { if (no < 0 && x[4] === q.id) { no = i + 2; r = x; } });
  var ke = r ? r[1].trim() : '';
  if (!emailSah_(ke)) throw new Error('Tiada alamat email yang betul.');
  if (!q.pdf || !q.sain || !q.penanda) throw new Error('Email tidak lengkap. Tiada apa yang dihantar.');
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Had email Google untuk hari ini sudah habis. Cuba lagi esok.');
  var nama = String(q.penanda).trim(), teks = String(q.teks || ''), T = '{tandatangan}';
  var blok = '<img src="cid:sain" alt="Tandatangan" width="180" style="display:block;margin:6px 0"><b>' + html_(nama) + '</b><br>Duty Sistem';
  MailApp.sendEmail({
    to: ke, subject: String(q.tajuk || 'Jadual waktu dan duty'), name: 'Duty Sekolah Tinta',
    body: teks.split(T).join(nama + '\nDuty Sistem'),
    htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0a1f3d">' + teks.split(T).map(html_).join(blok) + '</div>',
    inlineImages: { sain: Utilities.newBlob(Utilities.base64Decode(q.sain), 'image/png', 'tandatangan.png') },
    attachments: [Utilities.newBlob(Utilities.base64Decode(q.pdf), 'application/pdf', q.fail)]
  });
  var masa = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'd/M/yyyy h:mm a');
  s.getRange(1, 7, 1, 1).setNumberFormat('@').setValues([['Dihantar']]);
  s.getRange(no, 7, 1, 1).setNumberFormat('@').setValues([[JSON.stringify({ masa: masa, tanda: q.tanda || '', isi: q.isi || '', v: q.versi || [] })]]);
  var rekod = {}; rekod[q.id] = { rekod: q.rekod };
  tandaDiberi_(rekod, 'Email');
  return { ok: true, email: senaraiEmail_() };
}
