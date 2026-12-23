/**
 * Duty Master: penghubung antara website dan Google Sheet ini.
 *
 * Cara pasang (sekali sahaja):
 *  1. Dalam Google Sheet: Extensions > Apps Script. Padam kod sedia ada, tampal semua kod ini, Save.
 *  2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Salin URL yang berakhir /exec.
 *  3. Buka semula Google Sheet. Menu Duty Master > Tetapkan password Admin, kemudian password Admin Master.
 *
 * Password disimpan sebagai hash dalam Script Properties. Ia tidak pernah dihantar ke website.
 */

var KATEGORI = { arrival: 'Arrival', breakfast: 'Breakfast', playtime: 'Play Time', zuhur: 'Zuhur', lunch: 'Lunch', dismissal: 'Dismissal' };
var HARI = { Monday: 'Isnin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Khamis', Friday: 'Jumaat' };
var KEPALA = {
  guru: ['ID', 'Nama', 'Gelaran', 'Kali Arrival', 'Sudah Arrival', 'Duty Terkumpul', 'Utamakan 3 Duty'],
  jadual: ['ID', 'Jenis Duty', 'Hari', 'Masa', 'Tempat', 'Level', 'Guru Bertugas', 'Bilangan Guru', 'Tarikh', 'Minggu', 'Kumpulan'],
  tetapan: ['Perkara', 'Nilai']
};
var TAB = { awam: { guru: 'Guru', jadual: 'Jadual', tetapan: 'Tetapan' }, draf: { guru: 'Draf Guru', jadual: 'Draf Jadual', tetapan: 'Draf Tetapan' } };
var SEL_MAKS = 45000; // satu sel Google Sheet memuatkan 50,000 aksara; gambar dipecahkan ke beberapa sel
var SESI_SAAT = 21600;

// ---------- Menu dalam Google Sheet ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Duty Master')
    .addItem('Tetapkan password Admin', 'tetapkanAdmin')
    .addItem('Tetapkan password Admin Master', 'tetapkanMaster')
    .addToUi();
}
function tetapkanAdmin() { tetapkan_('admin', 'Admin'); }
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
    var d = awam_();
    if (e && e.parameter && e.parameter.v === d.versi) return { ok: true, versi: d.versi, sama: true };
    return d;
  });
}

function doPost(e) {
  return jawab_(function () {
    var q = JSON.parse(e.postData.contents);
    if (q.aksi === 'masuk') return masuk_(q.password);
    var peranan = sesi_(q.token);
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
function masuk_(p) {
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  if (!props.getProperty('pw_admin') && !props.getProperty('pw_master')) throw new Error('Password belum ditetapkan. Buka Google Sheet, menu Duty Master.');
  var salah = Number(cache.get('salah') || 0);
  if (salah >= 10) throw new Error('Terlalu banyak cubaan salah. Cuba lagi selepas 10 minit.');
  p = String(p || '');
  var peranan = padan_(p, props.getProperty('pw_master')) ? 'master' : padan_(p, props.getProperty('pw_admin')) ? 'admin' : null;
  if (!peranan) { cache.put('salah', String(salah + 1), 600); return { ok: true, peranan: null }; }
  cache.remove('salah');
  var token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('t_' + token, peranan + ':' + (props.getProperty('sesi') || ''), SESI_SAAT);
  return { ok: true, peranan: peranan, token: token, draf: baca_('draf') || baca_('awam') };
}
function sesi_(token) {
  var v = token && CacheService.getScriptCache().get('t_' + token);
  var sah = v && v.slice(v.indexOf(':') + 1) === (PropertiesService.getScriptProperties().getProperty('sesi') || '');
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
