/* Instructions for one day, spoken or typed: "gabung kelas 3 ABC dengan 3 XYZ P4".
   Read by fixed rules in the browser, so nothing is sent to an AI service. */
"use strict";
window.Arahan = (() => {
  const { sound, dist } = window.Nama;
  const NUM = {
    satu: 1,
    dua: 2,
    tiga: 3,
    empat: 4,
    lima: 5,
    enam: 6,
    tujuh: 7,
    lapan: 8,
    sembilan: 9,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
  };
  const TITLE = /^(tc|t|teacher|cikgu|cik|puan|sir|ust|ustaz|ustzh|ustazah)$/i;
  const MERGE = /gabung|combine|merge|cantum|satukan/i,
    AWAY =
      /(tak|tidak|x) (datang|hadir)|\bm\.?c\b|\bcuti\b|emergency|kecemasan|time ?off|temu ?janji/i,
    CANCEL =
      /batal|cancel|(tak|tidak|tak ?payah|x) (perlu|payah)|(tiada|tak ?ada|takde|takda) kelas|lawatan/i,
    BUSY =
      /(jangan|tak (boleh|nak|payah)|tidak boleh|elak|kecuali).*(bagi|beri|dapat|ambil|relief|ganti|duty|kacau)|(tak|tidak) (free|lapang)|sibuk|meeting|mesyuarat/i,
    GIVE = /ganti|relief|ambil|masuk|jaga|bagi|beri|cover|suruh/i;
  const digits = (t) => t.replace(/[a-z]+/gi, (w) => NUM[w.toLowerCase()] || w);
  const clock = (h, m) => (+h < 7 ? +h + 12 : +h) * 60 + +(m || 0);

  // The classes named in a text, in order. `classes` is every class in the timetable
  const classesIn = (text, classes) => {
    const hit = [];
    let t = text;
    for (const c of [...classes].sort((a, b) => b.length - a.length)) {
      const m = /^(F?)\s*(\d)\s*(\S+)$/i.exec(c);
      if (!m) continue;
      const re = new RegExp(
        "(\\b(?:f|form|tingkatan|ting)\\.?\\s*|\\d)?" +
          m[2] +
          "\\s*" +
          [...m[3].toLowerCase()].join("\\s*") +
          "[a-z]*",
        "gi",
      );
      t = t.replace(re, (x, before, at) => {
        // "Form 3 ..." is not "3 ...", nor is "13 ..."
        if (/\d/.test(before || "") || !!before !== !!m[1]) return x;
        hit.push({ c, at });
        return " ".repeat(x.length);
      });
    }
    // "Form 1" is enough where Form 1 has one class only
    t = t.replace(/\b(?:f|form|tingkatan|ting)\.?\s*(\d)\b/gi, (x, n, at) => {
      const l = classes.filter((c) => new RegExp("^F\\s*" + n, "i").test(c));
      if (l.length !== 1) return x;
      hit.push({ c: l[0], at });
      return " ".repeat(x.length);
    });
    // A class that is not in the timetable is a typing mistake: the nearest one of the same year
    t = t.replace(
      /(\b(?:f|form|tingkatan|ting)\.?\s*)?\b(\d)\s?([a-z]{2,6})\b/gi,
      (x, f, n, w, at) => {
        if (
          /^(am|pm|jam|hari|orang|kelas|dan|to|or|atau|sampai|hingga|dengan|pagi|petang|untuk|waktu|tak|tc|sir|ust|ustzh|kali|duty|relief)$/i.test(
            w,
          )
        )
          return x;
        const l = classes.filter((c) => {
          const m = /^(F?)\s*(\d)\s*(\S+)$/i.exec(c);
          return (
            m &&
            !!m[1] === !!f &&
            m[2] === n &&
            dist(m[3].toLowerCase(), w.toLowerCase()) === 1
          );
        });
        if (l.length !== 1) return x;
        hit.push({ c: l[0], at });
        return " ".repeat(x.length);
      },
    );
    return {
      list: [...new Set(hit.sort((a, b) => a.at - b.at).map((x) => x.c))],
      rest: t,
    };
  };
  // Teachers named in a text: `find(words)` gives { l: ids, sure }, `exact(word)` the ids called exactly that
  const teachersIn = (text, find, exact) => {
    const w = text.match(/[A-Za-z'’]+/g) || [],
      s = w.map((x) => sound(x.replace(/['’]/g, ""))),
      ids = [],
      unsure = [];
    for (let i = 0; i < w.length; i++) {
      if (TITLE.test(w[i]) && s[i + 1]) {
        const two = s[i + 2] ? find([s[i + 1], s[i + 2]]) : { l: [] },
          r = two.sure ? two : find([s[i + 1]]);
        if (r.sure) ids.push(r.l[0]);
        else if (r.l.length) unsure.push({ word: w[i + 1], l: r.l });
        i += two.sure ? 2 : 1;
      } else if (w[i].length > 3) {
        const l = exact(s[i]);
        if (l.length === 1) ids.push(l[0]);
      }
    }
    return { ids: [...new Set(ids)], unsure };
  };

  const read = (raw, { classes, find, exact, isAway, isPart }) => {
    const text = digits(raw.trim()),
      { list, rest } = classesIn(text, classes);
    let p = null,
      t = null,
      m =
        /\b(?:p|waktu|period|masa ke)\s*-?\s*(\d{1,2})(?:\s*(?:-|–|to|hingga|sampai|dan|,|&)\s*(?:p|waktu|period)?\s*(\d{1,2}))?/i.exec(
          rest,
        );
    if (m) p = [+m[1], +(m[2] || m[1])].sort((a, b) => a - b);
    else {
      m =
        /\b(?:pukul|jam)\s*(\d{1,2})(?:[:.](\d\d))?(?:\s*(?:-|–|to|hingga|sampai)\s*(?:pukul|jam)?\s*(\d{1,2})(?:[:.](\d\d))?)?/i.exec(
          rest,
        );
      if (m) {
        const a = clock(m[1], m[2]);
        t = [a, m[3] ? clock(m[3], m[4]) : a + 1];
      }
    }
    const { ids, unsure } = teachersIn(
      m ? rest.replace(m[0], " ") : rest,
      find,
      exact,
    );
    const r = { text: raw.trim(), cls: list, who: ids, unsure, p, t };
    const away = ids.some(isAway);
    // half day or time slip: that is somebody's absence, whatever else is said
    const short = /half day|separuh hari|setengah hari|\bslip\b/i.test(
      window.Masa.tidy("x " + raw),
    );
    if (short && ids.length && !list.length) return { ...r, kind: "cuti" };
    if (MERGE.test(text)) r.kind = "gabung";
    else if (CANCEL.test(text) && (list.length || away || /semua/i.test(text)))
      r.kind = "batal";
    else if (
      (BUSY.test(text) || CANCEL.test(text)) &&
      ids.length &&
      !list.length
    )
      r.kind = "sibuk";
    else if (AWAY.test(text) && ids.length && !list.length) r.kind = "cuti";
    else if (GIVE.test(text) && ids.some((i) => !isAway(i) || isPart(i)))
      r.kind = "beri";
    return r;
  };
  // Several instructions in one breath
  const split = (t) =>
    t
      .split(/\n|;|\.\s+|\s+(?:lepas (?:tu|itu)|kemudian|pastu)\s+/i)
      .map((x) => x.trim())
      .filter(Boolean);
  return { read, split };
})();
