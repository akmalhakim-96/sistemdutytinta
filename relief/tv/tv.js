/* Relief board for the school TV. It asks the Sheet once a minute and shows today's board; nobody has to touch the TV.
   Written for old TV browsers: no newer JavaScript here. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); },
    P = window.Papan,
    HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"],
    BULAN = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"],
    SATU_MUKA = 13000, // how long one page stays
    HABIS = 16 * 60 + 30, // after school the next school day's board is shown, if there is one
    preview = /[?&]pratonton/.test(location.search);
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); };
  // Malaysia is 8 hours ahead all year, whatever the clock zone of the TV
  var here = function (t) { return new Date((t === undefined ? Date.now() : t) + 288e5); };
  var iso = function (d) { return d.toISOString().slice(0, 10); };
  var mins = function (t) { var m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; };
  var show = function (m) { var h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + ":" + (n < 10 ? "0" : "") + n; };
  var part = function (d) { var h = d.getUTCHours(); return h < 12 ? "pagi" : h < 14 ? "tengah hari" : h < 19 ? "petang" : "malam"; };

  var boards = {}, version = "", heard = 0, given = null; // `given`: a board handed in by the admin page to look at

  // ---- What to show now ----
  var groups = function (b) {
    var l = [], by = {};
    var add = function (key, g, row) {
      if (!by[key]) { by[key] = g; g.rows = []; l.push(g); }
      by[key].rows.push(row);
    };
    b.kelas.forEach(function (r) {
      add("k" + r.waktu + "|" + r.mula, { nama: r.waktu, a: mins(r.mula), b: mins(r.tamat), n: parseFloat(r.waktu) }, {
        ganti: r.ganti, kanan: r.kelas, bawah: ["Ganti " + r.tiada, r.subjek], nota: r.nota
      });
    });
    b.duty.forEach(function (r) {
      add("d" + r.mula + r.tamat, { nama: "Duty", duty: true, a: mins(r.mula), b: mins(r.tamat), n: 99 }, {
        ganti: r.ganti, kanan: r.duty, bawah: ["Ganti " + r.tiada, r.tempat], nota: ""
      });
    });
    var timed = l.every(function (g) { return g.a !== null; });
    return l.map(function (g, i) { g.i = i; return g; }).sort(function (x, y) {
      return (timed ? x.a - y.a : (x.duty ? 1 : 0) - (y.duty ? 1 : 0) || (x.n || 0) - (y.n || 0) || x.a - y.a) || x.i - y.i;
    });
  };
  var choose = function () {
    var now = here(), today = iso(now), m = now.getUTCHours() * 60 + now.getUTCMinutes();
    if (given) return { d: given.tarikh, b: given.papan, live: false };
    var next = Object.keys(boards).filter(function (d) { return d > today; }).sort()[0];
    if (boards[today] && (m < HABIS || !next)) return { d: today, b: boards[today], live: true, m: m };
    // the evening before, or a weekend
    if (next && (m >= HABIS || now.getUTCDay() % 6 === 0)) return { d: next, b: boards[next], live: false };
    return { d: today, b: null, live: true };
  };

  // ---- Draw ----
  var pages = [], at = 0, turned = Date.now(), last = "";
  var card = function (g, rows, m) {
    var on = m !== undefined && g.a !== null && g.b !== null && g.a <= m && m < g.b;
    return '<section class="waktu' + (on ? " kini" : "") + '"><div class="no"><b' + (/^\d{1,2}$/.test(g.nama) ? "" : ' class="kata"') + ">" + esc(g.nama || "-") + "</b>" +
      (g.a !== null ? "<span>" + show(g.a) + (rows.length > 1 && g.b !== null ? "</span><span>hingga " + show(g.b) : "") + "</span>" : "") +
      '</div><div class="baris">' + rows.map(function (r) {
        var off = /^(x|cancelled|batal)$/i.test(r.ganti), both = /^(c|combined?)$/i.test(r.ganti), none = !r.ganti;
        var name = off ? "Kelas batal" : both ? "Gabung kelas" : r.ganti || r.nota || "Belum ada pengganti";
        var under = (off || both ? [r.bawah[0].replace(/^Ganti/, "Kelas")].concat(r.bawah.slice(1)) : r.bawah).concat(none ? [] : [r.nota]).filter(Boolean).join(", ");
        return '<div class="satu' + (off || both ? " batal" : none && !r.nota ? " belum" : "") + '"><div class="orang' + (name.length > 30 ? " panjang amat" : name.length > 24 ? " panjang" : "") + '"><b>' + esc(name) + "</b><span>" + esc(under) +
          '</span></div><div class="kelas' + (r.kanan.length > 11 ? " panjang" : "") + '">' + esc(r.kanan) + "</div></div>";
      }).join("") + "</div></section>";
  };
  // Fill two columns a page; a lesson that does not fit goes on in the next column under the same number
  var fill = function (list, m, high, phone) {
    var all = columns(list, m, high, phone, false), out = [];
    // a short day is shared evenly between the two columns
    if (!phone && list.length > 1 && all.length < 3)
      for (var h = 5.5; h <= high; h += 1) {
        var even = columns(list, m, h, phone, true);
        if (even.length < 3) { all = even; break; }
      }
    while (all.length) {
      var two = all.splice(0, phone ? 1 : 2);
      out.push(two.concat(two.length < 2 && !phone ? [[]] : []).map(function (c) { return '<div class="lajur">' + c.join("") + "</div>"; }).join(""));
    }
    return out;
  };
  var columns = function (list, m, high, phone, whole) {
    var ROW = 5.5, GAP = 0.9, cols = [[]], left = high;
    list.forEach(function (g) {
      var rows = g.rows.slice();
      while (rows.length) {
        var n = phone ? rows.length : Math.min(rows.length, Math.floor((left + 0.01) / ROW));
        if (whole && n < rows.length && left === high) return { length: 99 };
        if (n < 1 || (whole && n < rows.length) || (n < rows.length && n < 2 && left < high)) { cols.push([]); left = high; continue; }
        cols[cols.length - 1].push(card(g, rows.splice(0, n), m));
        left -= n * ROW + GAP;
      }
    });
    return cols;
  };
  var empty = function (h, p) { return ['<div class="kosong"><img src="../../logo.png" alt=""><h2>' + h + "</h2>" + (p ? "<p>" + p + "</p>" : "") + "</div>"]; };
  var put = function () {
    $("isi").innerHTML = pages[at] || "";
    $("muka").innerHTML = pages.length > 1 ? pages.map(function (_, i) { return "<i" + (i === at ? ' class="on"' : "") + "></i>"; }).join("") : "";
  };
  var text = function (i, t) { if ($(i).textContent !== t) $(i).textContent = t; };
  var draw = function (force) {
    var phone = innerWidth < innerHeight && innerWidth < 700;
    document.documentElement.style.fontSize = (phone ? innerWidth / 40 : Math.min(innerWidth / 120, innerHeight / 67.5)) + "px";
    document.body.classList[phone ? "add" : "remove"]("telefon");
    var now = here(), c = choose(), b = c.b, d = new Date(c.d + "T00:00:00Z"),
      tomorrow = c.d === iso(here(Date.now() + 864e5)), today = c.d === iso(now);
    $("jam").innerHTML = show(now.getUTCHours() * 60 + now.getUTCMinutes()) + "<small>" + part(now) + "</small>";
    text("tajuk", "Relief " + (today ? "hari ini" : tomorrow ? "esok" : "hari " + HARI[d.getUTCDay()]));
    text("tarikh", HARI[d.getUTCDay()] + ", " + d.getUTCDate() + " " + BULAN[d.getUTCMonth()] + " " + d.getUTCFullYear());
    var names = b ? b.tiada : [];
    $("tiada").hidden = !names.length;
    var html = "<b>Tidak hadir</b>" + esc(names.map(function (n) { return n.replace(/ /g, "\u00a0"); }).join(", "));
    if ($("tiada").getAttribute("data-t") !== html) { $("tiada").innerHTML = html; $("tiada").setAttribute("data-t", html); }
    var t = b && b.masa ? here(Date.parse(b.masa)) : null, note = t ? "Kemas kini " + (iso(t) === iso(now) ? "" : t.getUTCDate() + " " + BULAN[t.getUTCMonth()] + ", ") + show(t.getUTCHours() * 60 + t.getUTCMinutes()) + " " + part(t) : "";
    if (!preview && Date.now() - heard > 6e5) note = (note ? note + ". " : "") + "Internet terputus, papan ini mungkin bukan yang terkini.";
    text("kemas", note);
    var list = b ? groups(b) : [], over = -1;
    // lessons that are over leave the board; one without a time goes when a later lesson is over
    if (c.live && c.m !== undefined) list.forEach(function (g) { if (!g.duty && g.b !== null && g.b <= c.m && g.n > over) over = g.n; });
    var left = c.live && c.m !== undefined ? list.filter(function (g) { return g.b === null ? !(g.n < over) : g.b > c.m; }) : list;
    var high = $("isi").clientHeight / parseFloat(document.documentElement.style.fontSize);
    var next = !b ? (heard || preview ? empty("Tiada relief dipaparkan", "Jadual akan keluar di sini sebaik sahaja relief disimpan.") : empty("Sekejap ya", "Papan sedang dimuatkan."))
      : !list.length ? empty("Tiada kelas perlu diganti", "")
      : !left.length ? empty("Relief hari ini sudah selesai", "Terima kasih, cikgu.")
      : fill(left, c.live ? c.m : undefined, high, phone);
    var key = next.join("");
    if (force || key !== last) {
      if (c.d + names.length + next.length !== draw.was) { at = 0; turned = Date.now(); }
      draw.was = c.d + names.length + next.length;
      last = key; pages = next; at = Math.min(at, pages.length - 1);
      put();
    }
  };
  var turn = function () {
    if (pages.length < 2 || Date.now() - turned < SATU_MUKA) return;
    turned = Date.now();
    $("isi").className = "tukar";
    setTimeout(function () { at = (at + 1) % pages.length; put(); $("isi").className = ""; }, 360);
  };

  // ---- Ask the Sheet ----
  var take = function (r) {
    heard = Date.now();
    if (r.sama) return;
    version = r.versi;
    boards = P.all(r.state.slots);
    try { localStorage.setItem("papan", JSON.stringify(boards)); } catch (e) {}
  };
  var ask = function () {
    var x = new XMLHttpRequest();
    x.open("GET", window.DUTY_API + "?v=" + encodeURIComponent(version) + "&t=" + Date.now());
    x.timeout = 40000;
    x.onload = function () {
      try { var r = JSON.parse(x.responseText); if (r.ok) take(r); } catch (e) {}
      draw();
    };
    x.send();
  };
  window.PapanTV = { lihat: function (tarikh, papan) { given = papan ? { tarikh: tarikh, papan: papan } : null; draw(true); } };
  addEventListener("resize", function () { draw(true); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { draw(true); });
  draw();
  setInterval(function () { draw(); turn(); }, 1000);
  if (preview) return;
  try { boards = JSON.parse(localStorage.getItem("papan")) || {}; } catch (e) {}
  ask();
  setInterval(ask, 60000);
  // A new page every night, so that the TV takes in changes to this site; only when the internet is there
  var born = iso(here());
  setInterval(function () { if (iso(here()) !== born && here().getUTCHours() >= 4 && Date.now() - heard < 120000) location.reload(); }, 60000);

  // ---- Keep the screen on, and full screen with one press ----
  var awake = function () { try { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) {} };
  awake();
  document.addEventListener("visibilitychange", function () { awake(); if (!document.hidden) ask(); });
  var full = function () {
    var e = document.documentElement, f = e.requestFullscreen || e.webkitRequestFullscreen;
    if (f && !document.fullscreenElement && !document.webkitFullscreenElement && !document.body.classList.contains("telefon")) { var p = f.call(e); if (p && p.catch) p.catch(function () {}); }
    awake();
  };
  addEventListener("click", full);
  addEventListener("keydown", function (e) { if (e.keyCode === 13) full(); });
  var rest;
  addEventListener("mousemove", function () { document.body.classList.remove("diam"); clearTimeout(rest); rest = setTimeout(function () { document.body.classList.add("diam"); }, 3000); });
})();
