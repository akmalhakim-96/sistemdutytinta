/* Relief board for the school TV. It asks the Sheet once a minute and shows today's board; nobody has to touch the TV.
   Written for old TV browsers: no newer JavaScript here. */
(function () {
  "use strict";
  var FAIL = document.currentScript, // its address carries the version number that is running
    $ = function (i) { return document.getElementById(i); },
    P = window.Papan,
    G = window.Gerak,
    DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    SATU_MUKA = 13000, // how long one page stays
    HABIS = 16 * 60 + 30, // after school the next school day's board is shown, if there is one
    preview = /[?&]pratonton/.test(location.search),
    inner = /[?&]dalam/.test(location.search), // a newer board laid over an older page, see "A new version"
    over = false; // this page is under a newer board and rests
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); };
  // Malaysia is 8 hours ahead all year, whatever the clock zone of the TV
  var here = function (t) { return new Date((t === undefined ? Date.now() : t) + 288e5); };
  var iso = function (d) { return d.toISOString().slice(0, 10); };
  var mins = function (t) { var m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; };
  var show = function (m) { var h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + ":" + (n < 10 ? "0" : "") + n; };
  var part = function (d) { return d.getUTCHours() < 12 ? "am" : "pm"; };

  var ready = false, boards = {}, version = "", heard = 0, given = null; // `given`: a board handed in by the admin page to look at

  // ---- What to show now: one card for each class, because pupils look for their own class ----
  var rank = function (k) { var m = /^(F?)\s*(\d+)/i.exec(k); return m ? (m[1] ? 10 : 0) + +m[2] : 50; };
  var cards = function (b) {
    var l = [], by = {};
    var add = function (key, name, order, row) {
      if (!by[key]) { by[key] = { nama: name, urut: order, i: l.length, rows: [] }; l.push(by[key]); }
      by[key].rows.push(row);
    };
    b.kelas.forEach(function (r) {
      r.kelas.split(/\s*,\s*/).forEach(function (k) {
        var at = /^(.*?)\s*\((.*)\)$/.exec(k) || ["", k, ""]; // "6 PIO (Lib)" is class 6 PIO in the library
        add(at[1].toUpperCase(), at[1], rank(at[1]), {
          p: r.waktu, a: mins(r.mula), b: mins(r.tamat), n: parseFloat(r.waktu), ganti: r.ganti, apa: r.subjek, nota: r.nota, tempat: at[2]
        });
      });
    });
    l.forEach(function (c) {
      var rows = c.rows.map(function (r, i) { r.i = i; return r; }).sort(function (x, y) {
        return (x.a !== null && y.a !== null ? x.a - y.a : (x.n || 0) - (y.n || 0)) || x.i - y.i;
      });
      // two lessons in a row with the same teacher are one line
      c.rows = [];
      rows.forEach(function (r) {
        var q = c.rows[c.rows.length - 1];
        var like = q && r.p && [q.ganti, q.apa, q.nota, q.tempat].join("|") === [r.ganti, r.apa, r.nota, r.tempat].join("|");
        if (like && q.p === r.p) return; // two teachers of the same lesson are away
        var same = like &&
          (q.b !== null && r.a !== null ? q.b === r.a : q.b === null && r.a === null && r.n === q.n + 1);
        if (same) { q.b = r.b; q.n = r.n; q.p = q.p.split("-")[0] + "-" + r.p; } else c.rows.push(r);
      });
    });
    return l.sort(function (x, y) { return x.urut - y.urut || (x.nama < y.nama ? -1 : x.nama > y.nama ? 1 : 0) || x.i - y.i; });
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
  // Words on the board are English; the names of subjects stay as they were given
  // `m`: the time now, when it is today's board; without it every lesson of the day is listed
  var card = function (c, rows, m, more) {
    var w = /^(\S+)\s+(.+)$/.exec(c.nama) || ["", c.nama, ""], id = esc(c.nama) + (more ? "+" + more : ""), seen = {};
    return '<section class="kad w' + (c.urut === 50 ? 0 : c.urut % 10 || 0) + (c.urut > 10 && c.urut < 50 ? " f" : "") + '" data-k="c' + id + '"><div class="alas"><u></u></div><h2 data-k="h' + id + '"' + (w[1].length > 3 ? ' class="kata"' : "") + "><b>" + esc(w[1]) + "</b>" + (w[2] ? "<span" + (w[2].length > 4 ? ' class="panjang"' : "") + ">" + esc(w[2]) + "</span>" : "") + '</h2><div class="baris">' +
      rows.map(function (r) {
        var on = m !== undefined && r.a !== null && r.b !== null && r.a <= m && m < r.b;
        var off = /^(x|cancelled|batal)$/i.test(r.ganti), both = /^(c|combined?)$/i.test(r.ganti), none = !r.ganti;
        var name = off ? "Class cancelled" : both ? "Combined class" : r.ganti || r.nota || "Please wait in class";
        var under = [r.apa, r.tempat ? "at " + r.tempat : "", none ? "" : r.nota].filter(Boolean).join(", ");
        var next = !on && m !== undefined && r.a !== null;
        var small = on ? "Now" : next ? "Next" : r.a === null ? "period" : r.p ? "Period " + r.p.replace("-", "–") : "";
        var key = "r" + id + "|" + esc([r.p || r.a, r.apa].join("|"));
        if (seen[key]) key += "|" + seen[key]++; else seen[key] = 1;
        return '<div class="satu' + (on ? " kini" : next ? " nanti" : "") + (off || both ? " batal" : none && !r.nota ? " belum" : "") + '" data-k="' + key + '" data-n="' + esc(name) + '">' + (on ? '<u class="cahaya"></u>' : "") + '<div class="bila"><b>' + (r.a !== null ? show(r.a) : esc(r.p || "-")) + "</b><span>" + esc(small) +
          '</span></div><div class="orang' + (name.length > 22 ? " panjang amat" : name.length > 16 ? " panjang" : name.length > 12 ? " sedang lebar" : name.length > 10 ? " sedang" : "") + '"><b class="nama"><i>' + esc(name) + '</i></b><span class="apa">' + esc(under) + "</span></div></div>";
      }).join("") + "</div></section>";
  };
  // Fill the columns of a page with whole cards; a class with more lines than a column goes on in the next one.
  // The size never shrinks to fit, because pupils read it from across the room: what is left comes on the next page.
  var ROW, N, GAP = 1.1;
  var columns = function (list, m, high) {
    var cols = [[]], left = high;
    list.forEach(function (c) {
      var rows = c.rows.slice(), more = 0;
      while (rows.length) {
        var n = Math.min(rows.length, Math.max(1, Math.floor((high + 0.01) / ROW)));
        if (n * ROW > left + 0.01 && left < high) { cols.push([]); left = high; }
        cols[cols.length - 1].push(card(c, rows.splice(0, n), m, more++));
        left -= n * ROW + GAP;
      }
    });
    return cols;
  };
  var fill = function (list, m, high, phone) {
    fill.big = false;
    if (phone) return [list.map(function (c) { return card(c, c.rows, m); }).join("")];
    // a quiet day has room for two wide columns with even larger letters
    N = 2; ROW = 11.4;
    var out = [], all = columns(list, m, high);
    fill.big = all.length <= N && list.every(function (c) { return c.rows.length * ROW <= high; });
    if (!fill.big) { N = 3; ROW = 8.2; all = columns(list, m, high); }
    // a page that is not full is shared evenly between the columns
    if (all.length <= N)
      for (var h = ROW; h <= high; h += 1) {
        var even = columns(list, m, h);
        if (even.length <= N) { all = even; break; }
      }
    while (all.length) {
      var some = all.splice(0, N);
      while (some.length < N) some.push([]);
      out.push(some.map(function (c) { return '<div class="lajur">' + c.join("") + "</div>"; }).join(""));
    }
    return out;
  };
  var empty = function (h, p) { return ['<div class="kosong"><h2>' + h + "</h2>" + (p ? "<p>" + p + "</p>" : "") + "</div>"]; };
  var put = function (how) {
    G.papar($("isi"), pages[at] || "", how, function () { document.body.classList[size ? "add" : "remove"]("lega"); });
    var dots = $("muka"), n = pages.length > 1 ? pages.length : 0;
    while (dots.children.length > n) dots.removeChild(dots.lastChild);
    while (dots.children.length < n) dots.appendChild(document.createElement("i")).appendChild(document.createElement("u"));
    for (var i = 0; i < n; i++) dots.children[i].className = i === at ? "on" : "";
  };
  var size = false, fresh = false;
  var draw = function (force) {
    if (!ready || over) return;
    var phone = innerWidth < innerHeight && innerWidth < 700;
    document.documentElement.style.fontSize = (phone ? innerWidth / 40 : Math.min(innerWidth / 120, innerHeight / 67.5)) + "px";
    document.body.classList[phone ? "add" : "remove"]("telefon");
    document.body.classList[phone ? "remove" : "add"]("besar");
    var now = here(), c = choose(), b = c.b, d = new Date(c.d + "T00:00:00Z"),
      tomorrow = c.d === iso(here(Date.now() + 864e5)), today = c.d === iso(now);
    G.jam($("jam"), show(now.getUTCHours() * 60 + now.getUTCMinutes()), part(now));
    G.tulis($("tajuk"), "Who’s our relief teacher " + (today ? "today" : tomorrow ? "tomorrow" : "on " + DAY[d.getUTCDay()]) + "?");
    G.tulis($("tarikh"), DAY[d.getUTCDay()] + ", " + d.getUTCDate() + " " + MONTH[d.getUTCMonth()] + " " + d.getUTCFullYear() + (b ? ". Find your class!" : ""), true);
    var t = b && b.masa ? here(Date.parse(b.masa)) : null, note = t ? "Updated " + (iso(t) === iso(now) ? "" : t.getUTCDate() + " " + MONTH[t.getUTCMonth()] + ", ") + show(t.getUTCHours() * 60 + t.getUTCMinutes()) + " " + part(t) : "";
    if (!preview && Date.now() - heard > 6e5) note = (note ? note + ". " : "") + "No internet, so this board may be out of date.";
    G.tulis($("kemas"), note, true);
    var list = b ? cards(b) : [], left = list;
    // lessons that are over leave the board; one without a time goes when a later lesson is over
    if (c.live && c.m !== undefined) {
      var over = -1;
      list.forEach(function (k) { k.rows.forEach(function (q) { if (q.b !== null && q.b <= c.m && q.n > over) over = q.n; }); });
      left = list.map(function (k) {
        k.rows = k.rows.filter(function (q) { return q.b === null ? !(q.n < over) : q.b > c.m; });
        // now and next is all a pupil needs, and leaves room for large letters; a lesson without a time cannot be placed, so it stays
        var next = Math.min.apply(null, k.rows.map(function (q) { return q.a !== null && q.a > c.m ? q.a : Infinity; }));
        k.rows = k.rows.filter(function (q) { return q.a === null || q.a <= next; });
        return k;
      }).filter(function (k) { return k.rows.length; });
    }
    var high = $("isi").clientHeight / parseFloat(document.documentElement.style.fontSize);
    var next = !b ? (heard || preview ? empty("Have a great day!", "No relief classes so far.") : empty("Just a moment", "The board is loading."))
      : !list.length ? empty("Have a great day!", "No classes need a relief teacher.")
      : !left.length ? empty("Relief classes are over for today", "See you!")
      : fill(left, c.live ? c.m : undefined, high, phone);
    var key = next.join("");
    if (force || key !== last) {
      var big = !!fill.big && !!b && left.length > 0, first = !last, kind = c.d + (!b || !left.length) + big, how = force ? "diam" : first || kind !== draw.was ? "tukar" : "hidup";
      if (kind !== draw.was || at >= next.length) { at = 0; turned = Date.now(); if (how === "hidup") how = "tukar"; }
      // the page on screen did not change, only another one
      var same = !force && !first && how === "hidup" && next[at] === pages[at] && next.length === pages.length;
      draw.was = kind; last = key; pages = next; size = big;
      if (!same) put(how);
      if (fresh && !first && b) G.khabar($("logo"), $("khabar"));
    }
    fresh = false;
  };
  var turn = function () {
    if (over || pages.length < 2 || Date.now() - turned < SATU_MUKA) return;
    turned = Date.now();
    at = (at + 1) % pages.length;
    put("tukar");
    G.ombak($("tajuk"));
  };

  // ---- Ask the Sheet ----
  var take = function (r) {
    heard = Date.now();
    if (r.sama) return;
    version = r.versi;
    // the roster also changes for other reasons; only a board that changed is news
    var was = JSON.stringify(boards);
    boards = P.all(r.state.slots);
    var text = JSON.stringify(boards);
    fresh = text !== was;
    try { localStorage.setItem("papan", text); } catch (e) {}
  };
  var ask = function () {
    if (over) return;
    var x = new XMLHttpRequest();
    x.open("GET", window.DUTY_API + "?v=" + encodeURIComponent(version) + "&t=" + Date.now());
    x.timeout = 40000;
    x.onload = function () {
      try { var r = JSON.parse(x.responseText); if (r.ok) take(r); } catch (e) {}
      draw();
    };
    x.send();
  };
  window.PapanTV = { lihat: function (tarikh, papan) { given = papan ? { tarikh: tarikh, papan: papan } : null; draw(); }, segar: function () { draw(); turn(); }, dengar: function () { return heard; } };
  addEventListener("resize", function () { draw(true); });
  // the first cards come in once the letters are there
  var begin = function () { if (!ready) { ready = true; draw(); } };
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load("700 20px Figtree"), document.fonts.load("800 20px Bricolage")]).then(begin, begin);
  setTimeout(begin, 1500);
  setInterval(function () { draw(); turn(); }, 1000);
  if (preview) return;
  try { boards = JSON.parse(localStorage.getItem("papan")) || {}; } catch (e) {}
  ask();
  setInterval(ask, 60000);
  addEventListener("online", ask);
  var mine = (/\?v=(V[\d.]+)/.exec(FAIL && FAIL.src) || [])[1] || "";
  $("hak").textContent = "\u00a9 SIR AKMAL " + mine;
  if (inner) return;

  // ---- A new version of this site: every 5 minutes the TV looks, and changes to it by itself ----
  // A reload would leave full screen, which only a press can bring back. So the new board is laid over this page
  // in a frame and fades in; this page then only watches for the next one.
  var rank3 = function (v) { var n = v.replace("V", "").split("."); return n.length === 3 ? n[0] * 100 + n[1] * 10 + +n[2] : n[0] * 10; };
  var shown = mine, top = null, busy = false;
  var change = function (v) {
    if (document.body.classList.contains("telefon")) { location.replace(location.pathname + "?v=" + v); return; }
    busy = true;
    var f = document.createElement("iframe");
    f.className = "baru";
    f.title = "Relief Board";
    f.src = location.pathname + "?dalam&v=" + v;
    var end = function (ok) {
      if (!busy) return;
      busy = false;
      if (!ok) { document.body.removeChild(f); return; } // tried again at the next look
      var old = top;
      top = f;
      shown = v;
      f.className = "baru nampak";
      setTimeout(function () { over = true; $("isi").innerHTML = ""; if (old) document.body.removeChild(old); }, 1200);
    };
    f.onload = function () {
      var there = false;
      try { there = !!f.contentWindow.PapanTV; } catch (e) {}
      setTimeout(function () { end(there); }, 300);
    };
    setTimeout(function () { end(false); }, 60000);
    document.body.appendChild(f);
  };
  var look = function () {
    if (busy || document.hidden || !shown) return;
    var x = new XMLHttpRequest();
    x.open("GET", location.pathname + "?t=" + Date.now());
    x.timeout = 40000;
    x.onload = function () {
      var v = x.status === 200 && (/tv\.js\?v=(V[\d.]+)/.exec(x.responseText) || [])[1];
      if (v && !busy && rank3(v) > rank3(shown)) change(v);
    };
    x.send();
  };
  setInterval(look, 300000);
  // Every night the page itself begins again, unless that would leave full screen
  var born = iso(here()), heardNow = function () { try { return over ? top.contentWindow.PapanTV.dengar() : heard; } catch (e) { return 0; } };
  setInterval(function () {
    if (iso(here()) !== born && here().getUTCHours() >= 4 && Date.now() - heardNow() < 120000 && !document.fullscreenElement && !document.webkitFullscreenElement) location.reload();
  }, 60000);

  // ---- Keep the screen on, and full screen with one press ----
  var awake = function () { try { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) {} };
  awake();
  document.addEventListener("visibilitychange", function () { awake(); if (!document.hidden) { ask(); look(); } });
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
