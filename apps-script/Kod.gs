/**
 * Duty Master: penghubung antara website dan Google Sheet ini.
 *
 * Cara pasang (sekali sahaja):
 *  1. Dalam Google Sheet: Extensions > Apps Script. Padam kod sedia ada, tampal semua kod ini, Save.
 *  2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Salin URL yang berakhir /exec.
 *  3. Buka semula Google Sheet. Menu Duty Master > Tetapkan password Admin, kemudian password Admin Master.
 *  4. Password Relief Class: menu yang sama, atau dalam website di Tetapan (Admin Master).
 *
 * Password disimpan sebagai hash dalam Script Properties. Ia tidak pernah dihantar ke website.
 */

var KATEGORI = { arrival: 'Arrival', breakfast: 'Breakfast', playtime: 'Play Time', zuhur: 'Zuhur', lunch: 'Lunch', dismissal: 'Dismissal' };
var HARI = { Monday: 'Isnin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Khamis', Friday: 'Jumaat' };
var KEPALA = {
  guru: ['ID', 'Nama', 'Gelaran', 'Kali Arrival', 'Sudah Arrival', 'Duty Terkumpul', 'Utamakan 3 Duty'],
  email: ['Nama', 'Email', 'Jadual Diberi', 'Cara', 'ID', 'Rekod'],
  relief: ['Tarikh', 'Waktu', 'Mula', 'Tamat', 'Tidak Hadir', 'Subjek', 'Kelas', 'Pengganti', 'Nota', 'ID Tidak Hadir', 'ID Pengganti'],
  cuti: ['Tarikh', 'Nama', 'Sebab', 'Waktu', 'ID', 'Dikira'],
  waktu: ['Guru', 'Nama Dalam Jadual', 'Hari', 'Waktu', 'Mula', 'Tamat', 'Subjek', 'Kelas', 'Bilik', 'ID'],
  jadual: ['ID', 'Jenis Duty', 'Hari', 'Masa', 'Tempat', 'Level', 'Guru Bertugas', 'Bilangan Guru', 'Tarikh', 'Minggu', 'Kumpulan'],
  tetapan: ['Perkara', 'Nilai']
};
var TAB = { awam: { guru: 'Guru', jadual: 'Jadual', tetapan: 'Tetapan' }, draf: { guru: 'Draf Guru', jadual: 'Draf Jadual', tetapan: 'Draf Tetapan' } };
var TAB_EMAIL = 'Email Guru', TAB_WAKTU = 'Jadual Waktu', TAB_RELIEF = 'Relief Kelas', TAB_CUTI = 'Rekod Cuti';
var SEL_MAKS = 45000; // satu sel Google Sheet memuatkan 50,000 aksara; gambar dipecahkan ke beberapa sel
var SESI_SAAT = 21600;
var KERJA_RELIEF = ['jadualGuru', 'simpanJadualGuru', 'simpanRelief', 'simpanCuti', 'simpanGanti'];

// ---------- Menu dalam Google Sheet ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Duty Master')
    .addItem('Tetapkan password Admin', 'tetapkanAdmin')
    .addItem('Tetapkan password Admin Master', 'tetapkanMaster')
    .addItem('Tetapkan password Relief Class', 'tetapkanRelief')
    .addItem('Benarkan hantar email', 'benarkanEmail')
    .addToUi();
}
// Google minta kebenaran kali pertama fungsi ini dijalankan
function benarkanEmail() {
  tabEmail_();
  SpreadsheetApp.getUi().alert('Email sudah dibenarkan. Baki hari ini: ' + MailApp.getRemainingDailyQuota() + ' email. Isi alamat cikgu dalam tab "' + TAB_EMAIL + '".');
}
function tetapkanAdmin() { tetapkan_('admin', 'Admin'); }
function tetapkanMaster() { tetapkan_('master', 'Admin Master'); }
function tetapkanRelief() { tetapkan_('relief', 'Relief Class'); }
function tetapkan_(peranan, nama) {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Password ' + nama, 'Taip password baru (sekurang-kurangnya 6 aksara):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  try { simpanPassword_(peranan, r.getResponseText()); } catch (x) { ui.alert(x.message); return; }
  ui.alert('Password ' + nama + ' sudah ditetapkan.');
}
function simpanPassword_(peranan, p) {
  p = String(p || '').trim();
  if (p.length < 6) throw new Error('Password terlalu pendek. Guna sekurang-kurangnya 6 aksara. Tiada apa yang ditukar.');
  var props = PropertiesService.getScriptProperties();
  ['admin', 'master', 'relief'].forEach(function (lain) {
    if (lain !== peranan && padan_(p, props.getProperty('pw_' + lain))) throw new Error('Password ini sudah dipakai untuk peranan lain. Pilih yang berbeza. Tiada apa yang ditukar.');
  });
  var garam = Utilities.getUuid();
  props.setProperty('pw_' + peranan, garam + ':' + hash_(garam + p));
  // sesi lama tamat: untuk password relief, sesi relief sahaja
  props.setProperty(peranan === 'relief' ? 'sesi_relief' : 'sesi', Utilities.getUuid());
}

// ---------- Website ----------
function doGet(e) {
  return jawab_(function () {
    var d = awam_();
    if (e && e.parameter && e.parameter.v === d.versi) return { ok: true, versi: d.versi, sama: true };
    return d;
  });
}

function doPost(e) {
  return jawab_(function () {
    var q = JSON.parse(e.postData.contents);
    if (q.aksi === 'masuk') return masuk_(q.password, q.untuk);
    var peranan = sesi_(q.token);
    if (peranan === 'relief' && KERJA_RELIEF.indexOf(q.aksi) < 0) throw new Error('Password Relief Class tidak boleh buat perubahan ini.');
    if (q.aksi === 'draf') return { ok: true, draf: baca_('draf') || baca_('awam') };
    var kunci = LockService.getScriptLock();
    kunci.waitLock(20000);
    try {
      if (q.aksi === 'simpanDraf') { simpan_('draf', semak_(q.data), peranan, q.data.masa); return { ok: true }; }
      if (q.aksi === 'terbit') {
        var data = semak_(q.data);
        simpan_('awam', data, peranan, q.data.masa);
        simpan_('draf', data, peranan, q.data.masa);
        return awam_();
      }
      if (q.aksi === 'jadualGuru') return jadualGuru_(peranan);
      if (q.aksi === 'simpanJadualGuru') { simpanJadualGuru_(q.rows); return jadualGuru_(peranan); }
      if (q.aksi === 'simpanGanti') { simpanGanti_(q.tarikh, q.rows || [], peranan); return awam_(); }
      if (q.aksi === 'passwordRelief') {
        if (peranan !== 'master') throw new Error('Hanya Admin Master boleh menukar password Relief Class.');
        if (q.password) simpanPassword_('relief', q.password);
        return { ok: true, ada: !!PropertiesService.getScriptProperties().getProperty('pw_relief') };
      }
      if (q.aksi === 'simpanRelief') { simpanRelief_(q.tambah || [], q.buang || []); return { ok: true, relief: relief_() }; }
      if (q.aksi === 'simpanCuti') { simpanCuti_(q.tambah || [], q.buang || []); return { ok: true, cuti: cuti_() }; }
      if (q.aksi === 'tandaDiberi') { tandaDiberi_(q.rekod, q.cara); return { ok: true, email: senaraiEmail_() }; }
      if (q.aksi === 'hantarJadual') return hantarJadual_(q);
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
    } finally { kunci.releaseLock(); }
    throw new Error('Permintaan tidak dikenali.');
  });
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
// `untuk` = 'relief' bila masuk dari app Relief Class: password relief atau Admin Master sahaja (Admin biasa hanya jika password relief belum ada)
function masuk_(p, untuk) {
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  if (!props.getProperty('pw_admin') && !props.getProperty('pw_master')) throw new Error('Password belum ditetapkan. Buka Google Sheet, menu Duty Master.');
  var salah = Number(cache.get('salah') || 0);
  if (salah >= 10) throw new Error('Terlalu banyak cubaan salah. Cuba lagi selepas 10 minit.');
  p = String(p || '');
  var relief = untuk === 'relief' && props.getProperty('pw_relief');
  var peranan = padan_(p, props.getProperty('pw_master')) ? 'master' : relief ? (padan_(p, relief) ? 'relief' : null) : padan_(p, props.getProperty('pw_admin')) ? 'admin' : null;
  if (!peranan) { cache.put('salah', String(salah + 1), 600); return { ok: true, peranan: null }; }
  cache.remove('salah');
  var token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('t_' + token, peranan + ':' + sesiKini_(peranan), SESI_SAAT);
  if (untuk === 'relief') return { ok: true, peranan: peranan, token: token };
  return { ok: true, peranan: peranan, token: token, draf: baca_('draf') || baca_('awam') };
}
function sesiKini_(peranan) {
  var props = PropertiesService.getScriptProperties();
  return (props.getProperty('sesi') || '') + (peranan === 'relief' ? '/' + (props.getProperty('sesi_relief') || '') : '');
}
function sesi_(token) {
  var v = token && CacheService.getScriptCache().get('t_' + token);
  var sah = v && v.slice(v.indexOf(':') + 1) === sesiKini_(v.slice(0, v.indexOf(':')));
  if (!sah) { var x = new Error('Sesi admin sudah tamat. Sila log keluar dan masuk semula.'); x.sesiTamat = true; throw x; }
  return v.slice(0, v.indexOf(':'));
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
// Pengganti duty untuk satu tarikh sahaja. Jadual biasa, giliran Arrival, cuti dan draf tidak disentuh.
function simpanGanti_(tarikh, rows, peranan) {
  if (!/^\d{4}-\d\d-\d\d$/.test(tarikh)) throw new Error('Tarikh tidak lengkap.');
  var d = baca_('awam'), ada = {}, guru = {};
  if (!d) throw new Error('Jadual duty belum ada.');
  d.teachers.forEach(function (t) { guru[t.id] = 1; });
  d.slots = d.slots.filter(function (s) {
    ada[s.id] = 1;
    var k = s.id.split('|');
    return !(k[0] === 'ganti' && k[1] !== 'giliran' && k[1] !== 'cuti' && k[2] === tarikh);
  });
  rows.forEach(function (s) {
    var k = String(s.id).split('|');
    if (k.length !== 4 || k[0] !== 'ganti' || k[1] === 'giliran' || k[1] === 'cuti' || !ada[k[1]] || k[2] !== tarikh || s.date !== tarikh ||
      !KATEGORI[s.categoryId] || !HARI[s.day] || !Array.isArray(s.teacherIds) || s.teacherIds.length !== 1 || !guru[s.teacherIds[0]]) throw new Error('Pengganti duty tidak lengkap. Tiada apa yang disimpan.');
    d.slots.push(s);
  });
  simpan_('awam', d, peranan, d.masa);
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
// Hanya admin yang sudah masuk boleh membaca bahagian ini. Alamat email tidak dihantar ke website.
function jadualGuru_(peranan) {
  var rows = baris_(TAB_WAKTU).map(function (r) {
    return { id: r[9], nama: r[1], hari: r[2], waktu: r[3], mula: r[4], tamat: r[5], subjek: r[6], kelas: r[7], bilik: r[8] };
  }).filter(function (r) { return r.nama; });
  return { ok: true, rows: rows, relief: relief_(), cuti: cuti_(), email: peranan === 'relief' ? {} : senaraiEmail_() };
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
  if (baru.length) {
    var mula = s.getLastRow() + 1, kurang = mula + baru.length - 1 - s.getMaxRows();
    if (kurang > 0) s.insertRowsAfter(s.getMaxRows(), kurang);
    s.getRange(mula, 1, baru.length, 6).setNumberFormat('@').setValues(baru);
  }
  return s;
}
function emailSah_(e) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e); }
function senaraiEmail_() {
  tabEmail_();
  return baris_(TAB_EMAIL).map(function (r) { return { id: r[4], ada: emailSah_(r[1].trim()), diberi: r[2], cara: r[3], rekod: r[5] }; });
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
