/* The relief board of one day, as one piece of text. It is kept in the Jadual tab as the row "ganti|papan|<date>",
   which the duty site carries along but does not show. Written for old TV browsers: no newer JavaScript here.
   Line 1: papan1|where it came from|when. Then t|absent names, k|class rows, d|duty rows. */
(function () {
  "use strict";
  var clean = function (v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/[|\s]+/g, " ")
      .trim();
  };
  var CLASS = ["waktu", "mula", "tamat", "subjek", "kelas", "tiada", "ganti", "nota"],
    DUTY = ["mula", "tamat", "duty", "tempat", "tiada", "ganti"];
  var line = function (tag, keys, row) {
    return tag + "|" + keys.map(function (k) { return clean(row[k]); }).join("|");
  };
  var row = function (keys, parts) {
    var o = {};
    keys.forEach(function (k, i) { o[k] = parts[i + 1] || ""; });
    return o;
  };
  window.Papan = {
    ID: "ganti|papan|",
    // b = { dari: "app" | "pdf", masa: ISO time, tiada: [names], kelas: [rows], duty: [rows] }
    pack: function (b) {
      return ["papan1|" + clean(b.dari) + "|" + clean(b.masa)]
        .concat(["t|" + b.tiada.map(clean).join("|")])
        .concat(b.kelas.map(function (r) { return line("k", CLASS, r); }))
        .concat(b.duty.map(function (r) { return line("d", DUTY, r); }))
        .join("\n");
    },
    unpack: function (text) {
      var l = String(text || "").split("\n").map(function (x) { return x.split("|"); });
      if (l[0][0] !== "papan1") return null;
      var of = function (tag) { return l.filter(function (p) { return p[0] === tag; }); };
      return {
        dari: l[0][1],
        masa: l[0][2],
        tiada: ((of("t")[0] || []).slice(1)).filter(Boolean),
        kelas: of("k").map(function (p) { return row(CLASS, p); }),
        duty: of("d").map(function (p) { return row(DUTY, p); })
      };
    },
    // every board in the roster the Sheet gives -> { date: board }
    all: function (slots) {
      var r = {};
      slots.forEach(function (s) {
        if (String(s.id).indexOf("ganti|papan|") !== 0) return;
        var b = window.Papan.unpack(s.group);
        if (b) r[s.id.split("|")[2]] = b;
      });
      return r;
    }
  };
})();
