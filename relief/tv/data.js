/* The relief board of one day, as one piece of text. It is kept in the Jadual tab as the row "ganti|papan|<date>",
   which the duty site carries along but does not show. Written for old TV browsers: no newer JavaScript here.
   Line 1: papan1|where it came from|when. Then k|class rows. Anyone can read it, so it never says who is away. */
(function () {
  "use strict";
  var clean = function (v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/[|\s]+/g, " ")
      .trim();
  };
  var CLASS = ["waktu", "mula", "tamat", "subjek", "kelas", "", "ganti", "nota"]; // the empty one was the absent teacher
  var line = function (tag, keys, row) {
    return tag + "|" + keys.map(function (k) { return clean(row[k]); }).join("|");
  };
  var row = function (keys, parts) {
    var o = {};
    keys.forEach(function (k, i) { if (k) o[k] = parts[i + 1] || ""; });
    return o;
  };
  window.Papan = {
    ID: "ganti|papan|",
    // b = { dari: "app" | "pdf", masa: ISO time, kelas: [rows] }
    pack: function (b) {
      return ["papan1|" + clean(b.dari) + "|" + clean(b.masa)]
        .concat(b.kelas.map(function (r) { return line("k", CLASS, r); }))
        .join("\n");
    },
    unpack: function (text) {
      var l = String(text || "").split("\n").map(function (x) { return x.split("|"); });
      if (l[0][0] !== "papan1") return null;
      return {
        dari: l[0][1],
        masa: l[0][2],
        kelas: l.filter(function (p) { return p[0] === "k"; }).map(function (p) { return row(CLASS, p); })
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
