/* Part-day absence, as people type or say it: "half day pagi", "time slip 9-11", "P1-P4".
   Shared by Relief Class and by Cikgu ganti in the duty admin.
   A part is null (the whole day), [1, 4] (periods) or { t: [from, to], half } (minutes after midnight). */
"use strict";
window.Masa = (() => {
  const { dist } = window.Nama;
  const HALF = { AM: [420, 720], PM: [720, 990] };
  const hhmm = (m) =>
    `${(((m / 60 + 11) % 12) | 0) + 1}:${String(m % 60).padStart(2, 0)}`;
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
    sepuluh: 10,
    sebelas: 11,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
  };
  // Words that say why or when somebody is away, for putting typing mistakes right
  const KNOWN =
    "half time slip pagi petang sakit emergency appointment temujanji kecemasan hospital bersalin maternity kursus mesyuarat meeting bengkel workshop training sampai hingga pukul medical separuh".split(
      " ",
    );
  const LEAVE_ALONE = /^(hall|halal|time|slip|half|metting)$/;
  const TITLE =
    /^(tc|t|teacher|cikgu|cik|puan|sir|us|u|ust|ustaz|ustzh|ustazah)$/i;
  // The name stays as typed; only the words after it are put right
  const tidy = (text) => {
    let n = 0;
    return text
      .replace(/[a-z]+/gi, (x) => {
        const w = x.toLowerCase();
        if (TITLE.test(w) && !n) return x;
        if (!n++ || w.length < 4 || LEAVE_ALONE.test(w) || KNOWN.includes(w))
          return NUM[w] && n > 1 ? NUM[w] : x;
        if (NUM[w]) return NUM[w];
        const k = KNOWN.find(
          (q) => q[0] === w[0] && dist(w, q) <= (q.length > 6 ? 2 : 1),
        );
        return k || x;
      })
      .replace(/\b(\d+)\s+belas\b/gi, (_, a) => +a + 10)
      .replace(/\b(\d{1,2})\s+setengah\b(?!\s+hari)/gi, "$1:30")
      .replace(
        /\b(?:h[al]{1,2}f?|hafl|hlaf|half)[\s-]*d(?:ay|ya|a|y)\b/gi,
        "half day",
      )
      .replace(
        /\b(?:time|tme|tim|tiem|masa)[\s-]*(?:slip|slp|silp|sleep|slips)\b/gi,
        "time slip",
      )
      .replace(/\b(?:smp(?:ai|i)|spai|sampi|hngga|hgga|hinga)\b/gi, "sampai")
      .replace(/\b(?:pg|pgi|pagii)\b/gi, "pagi")
      .replace(/\b(?:ptg|ptng|ptang|petg)\b/gi, "petang");
  };
  const T =
      "(\\d{1,2})(?:[:.;,]?([0-5]\\d))?\\s*(am|pm|a\\.m\\.?|p\\.m\\.?|pagi|petang|tengah ?hari|tgh ?hari)?",
    AT = "(?:(?:pukul|jam|pkl)\\s*)?",
    // not a date or a number of days
    END =
      "(?![\\w/])(?!\\s*(?:hb|hari|days?|minggu|weeks?|bulan|orang|kali|jan|feb|mac|mar|apr|mei|may|jun|jul|ogos|aug|sep|okt|oct|nov|dis|dec))",
    RANGE = new RegExp(
      `(^|[^\\w/.:])(?:(?:dari(?:pada)?|from)\\s+)?${AT}${T}\\s*(?:-+|–|—|to|sampai|hingga|until|till)\\s*${AT}${T}${END}`,
      "i",
    ),
    UNTIL = new RegExp(
      `(^|[^\\w/.:])(?:sampai|hingga|until|till|masuk|datang)\\s*(?:lambat|lewat)?\\s*${AT}${T}${END}`,
      "i",
    ),
    SINCE = new RegExp(
      `(^|[^\\w/.:])(?:dari(?:pada)?|from|mulai?|selepas|lepas|after|balik|keluar)\\s*(?:awal)?\\s*${AT}${T}${END}`,
      "i",
    );
  const mins = (h, m, z) => {
    h = +h;
    if (h > 23) return NaN;
    if (/^p/i.test(z || "") && !/^pagi/i.test(z)) h = h < 12 ? h + 12 : h;
    else if (!/^(a|pagi)/i.test(z || "") && h < 7) h += 12;
    return h * 60 + +(m || 0);
  };
  const ok = (a, b) => a >= 360 && b <= 1200 && a < b;
  // -> { part, ask, text }: `text` is the line without the times, `ask` what is still missing
  const read = (raw) => {
    const r = parse(raw);
    if (r.part && r.part.t)
      r.text = r.text.replace(/\b(?:time )?slip\b/gi, " , ");
    return r;
  };
  const parse = (raw) => {
    let text = tidy(raw),
      m =
        /\(?\s*\bp\s*(\d{1,2})(?:\s*(?:-|–|to|hingga|sampai)\s*p?\s*(\d{1,2}))?\b\s*\)?/i.exec(
          text,
        );
    const cut = (x) => (text = text.replace(x, " , "));
    if (m && !/^\s*[:.]?\d/.test(text.slice(m.index + m[0].length))) {
      cut(m[0]);
      return {
        part: [+m[1], +(m[2] || m[1])].sort((a, b) => a - b),
        ask: "",
        text,
      };
    }
    const half = /\b(?:half day|separuh hari|setengah hari)\b/i.exec(text),
      slip = /\bslip\b/i.test(text);
    m = RANGE.exec(text);
    if (m) {
      let a = mins(m[2], m[3], m[4]),
        b = mins(m[5], m[6], m[7]);
      if (ok(a, b)) {
        cut(m[0]);
        if (half)
          cut(
            /\b(?:(?:pagi|petang|am|pm)\s+)?(?:half day|separuh hari|setengah hari)\b(?:\s*\(?(?:pagi|petang|am|pm)\b\)?)?/i,
          );
        const h =
          half &&
          Object.keys(HALF).find((k) => HALF[k].join() === [a, b].join());
        return {
          part: h ? { t: [a, b], half: h } : { t: [a, b] },
          ask: "",
          text,
        };
      }
    }
    if (half) {
      const S = "(pagi|am|morning|petang|pm|afternoon|evening|tengah ?hari)",
        W = "(?:half day|separuh hari|setengah hari)";
      m =
        new RegExp(
          `\\b${W}\\b[\\s(:,-]*(?:(?:waktu|sebelah|belah|session|sesi)\\s+)?${S}\\b\\)?`,
          "i",
        ).exec(text) || new RegExp(`\\b${S}\\s+${W}\\b`, "i").exec(text);
      const s = m || new RegExp(`\\b${S}\\b`, "i").exec(text.slice(half.index));
      if (!s) return { part: null, ask: "half", text };
      cut(m ? m[0] : half[0]);
      if (!m) cut(s[0]);
      const k = /^(pagi|am|morning)$/i.test(s[1]) ? "AM" : "PM";
      return { part: { t: HALF[k], half: k }, ask: "", text };
    }
    const sign =
      slip ||
      /\btime ?off\b|\bpukul\b|\bjam\b|\d\s*(?:am|pm)\b|\blambat\b|\blewat\b|\bawal\b/i.test(
        text,
      );
    if (sign) {
      m = UNTIL.exec(text);
      const a = m && mins(m[2], m[3], m[4]);
      if (m && ok(420, a)) {
        cut(m[0]);
        return { part: { t: [420, a] }, ask: "", text };
      }
      m = SINCE.exec(text);
      const b = m && mins(m[2], m[3], m[4]);
      if (m && ok(b, 990)) {
        cut(m[0]);
        return { part: { t: [b, 990] }, ask: "", text };
      }
    }
    return { part: null, ask: slip ? "slip" : "", text };
  };
  const say = (p) =>
    !p
      ? ""
      : p.half
        ? `Half day ${p.half}`
        : p.t
          ? `Time slip ${hhmm(p.t[0])}-${hhmm(p.t[1])}`
          : p[0] === p[1]
            ? `P${p[0]}`
            : `P${p[0]}-P${p[1]}`;
  // The line of a list that gives its date, not somebody's name with times
  const dateIn = (line) => {
    if (/^\s*(\d{1,2}\s*[.)]\s*[A-Za-z]|[-•])/.test(line)) return null;
    const w = /^\s*([A-Za-z]+)/.exec(line);
    if (
      (w && TITLE.test(w[1])) ||
      (!/relief|tarikh/i.test(line) &&
        /\bslip\b|half ?day|time ?off|pukul|\bjam\b|separuh|\d\s*[ap]m\b/i.test(
          tidy(line),
        ))
    )
      return null;
    const m = /\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\b/.exec(line);
    return m && +m[1] <= 31 && +m[2] <= 12 && +m[1] && +m[2]
      ? [m[1], m[2]]
      : null;
  };
  const ASK = {
    half: "half day pagi atau petang? Sekarang dikira tiada sehari penuh.",
    slip: "time slip pukul berapa? Sekarang dikira tiada sehari penuh.",
  };
  // ---- Choices for changing it by hand ----
  const kindOf = (p) => (!p ? "" : p.half || (p.t ? "slip" : "p"));
  const kinds = (p) => [
    ["", "Sehari"],
    ["AM", "Half day pagi"],
    ["PM", "Half day petang"],
    ["slip", "Time slip"],
    ...(p && !p.t ? [["p", say(p)]] : []),
  ];
  const ofKind = (k, was) =>
    k === "p"
      ? was
      : k === "slip"
        ? { t: [540, 660] }
        : HALF[k]
          ? { t: HALF[k], half: k }
          : null;
  const times = (now) =>
    [...new Set([...Array(20).keys()].map((n) => 420 + n * 30).concat(now))]
      .sort((a, b) => a - b)
      .map((m) => [m, hhmm(m)]);
  // One end moved; the other follows when it would come before it
  const move = (p, end, m) => {
    const t = [...p.t];
    t[end] = m;
    if (t[0] >= t[1]) t[1 - end] = end ? m - 30 : m + 30;
    return { t };
  };
  return { read, say, dateIn, ASK, kindOf, kinds, ofKind, times, move, tidy };
})();
