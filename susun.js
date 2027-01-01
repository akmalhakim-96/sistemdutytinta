/* Arranges the weekly duties by the school's rules, and reads rules that Admin Master types.
   It runs in the browser by fixed rules, so nothing is sent to an AI service.
   Rules are kept as [{ k, who, ... }] in the settings ("susun_arahan"):
     off   { who, days?, p?: [from, to], t?: [mins, mins], cat?, place?, level? }   no duty there
     n     { who, min?, max?, cat?, place?, level? }                       how many duties; who "" is everyone
     load  { who, min?, max? }                                             points; who "" is everyone
     full  { n }   more lessons than this on a day: no duty          week { n }   from this many a week: fewer points
   Anything else typed is done once: fix, need, noarr, out, put, light. */
"use strict";
(() => {
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    HARI = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat"],
    KAT = {
      kahfi: "Al-Kahfi",
      breakfast: "Breakfast",
      lunch: "Lunch",
      zuhur: "Zuhur",
      playtime: "Play Time",
      dismissal: "Dismissal",
      arrival: "Arrival",
    },
    USUAL = { full: 6, week: 30, loadMin: 4, loadMax: 6, duties: 4 };
  const low = (t) => String(t || "").toLowerCase();
  const nameTaker = (s) =>
    /name\s*taker/i.test([s.level, s.location, s.group].join(" "));
  const isMan = (t) => /^(sir|ust|ustaz)\b/i.test(t.name.trim());
  const mins = (t) => {
    const r = [...low(t).matchAll(/(\d{1,2})[:.](\d{2})\s*([ap])\.?m/g)].map(
      (m) => ((+m[1] % 12) + (m[3] === "p" ? 12 : 0)) * 60 + +m[2],
    );
    return r.length > 1 ? [r[0], r[1]] : null;
  };
  const meet = (a, b) => !!a && !!b && a[0] < b[1] && b[0] < a[1];
  // Is this slot one that the rule speaks of? Days, duty, place and level only
  const fits = (r, s) =>
    (!r.days || r.days.includes(s.day)) &&
    (!r.cat ||
      r.cat === s.categoryId ||
      (r.cat === "nametaker" && nameTaker(s))) &&
    (!r.place || low(s.location) === low(r.place)) &&
    (!r.level ||
      (r.level === "upper"
        ? /upper|secondary/i.test(s.level || "")
        : /lower/i.test(s.level || "")));
  const limits = (rules) => {
    const g = { ...USUAL };
    (rules || []).forEach((r) => {
      if (r.k === "full") g.full = r.n;
      if (r.k === "week") g.week = r.n;
      if (r.who) return;
      if (r.k === "load") {
        if (r.min !== undefined) g.loadMin = r.min;
        if (r.max !== undefined) g.loadMax = r.max;
      }
      if (r.k === "n" && !r.cat && !r.place && !r.level && r.max !== undefined)
        g.duties = r.max;
    });
    return g;
  };

  // Everything about one arrangement that does not change while searching
  const setUp = ({ slots, teachers, rows, rules, points, fixedIn, usual }) => {
    const G = limits(rules),
      by = Object.fromEntries(teachers.map((t) => [t.id, t])),
      less = {},
      many = {},
      week = {};
    (rows || []).forEach((q) => {
      const k = q.who + "|" + q.hari;
      (less[k] = less[k] || []).push(q);
      many[k] = (many[k] || 0) + 1;
      week[q.who] = (week[q.who] || 0) + 1;
    });
    const S = slots.map((s) => ({
      s,
      id: s.id,
      day: s.day,
      t: mins(s.time),
      p: points(s),
      need: s.need === undefined ? s.teacherIds.length : s.need || 0,
      nt: nameTaker(s),
      dis: s.categoryId === "dismissal",
      pin: fixedIn(s).filter((i) => by[i]),
    }));
    // when period 7 is, from this teacher's timetable or else anyone's
    const bell = (r, day) => {
      const own = (rows || []).filter(
          (q) => q.hari === day && +q.waktu >= r.p[0] && +q.waktu <= r.p[1],
        ),
        t = own.map((q) => [q.mula, q.tamat]);
      return t.length
        ? [Math.min(...t.map((x) => x[0])), Math.max(...t.map((x) => x[1]))]
        : null;
    };
    const off = (rules || []).filter((r) => r.k === "off"),
      // why this teacher cannot have this duty, or ""
      stop = (i, x) => {
        if (usual.lelaki && x.nt && !isMan(by[i])) return "bukan cikgu lelaki";
        const k = i + "|" + x.day;
        if (x.t && (less[k] || []).some((q) => meet([q.mula, q.tamat], x.t)))
          return "ada kelas";
        if (many[k] > G.full) return `${many[k]} waktu hari itu`;
        for (const r of off)
          if (
            (!r.who || r.who === i) &&
            fits(r, x.s) &&
            (!r.t || meet(r.t, x.t)) &&
            (!r.p || meet(bell(r, x.day), x.t))
          )
            return "dikecualikan";
        return "";
      },
      own = {};
    teachers.forEach((t) => {
      const mine = (rules || []).filter((r) => r.who === t.id),
        o = { min: G.loadMin, max: G.loadMax, n: G.duties, rest: [] };
      mine.forEach((r) => {
        if (r.k === "load") {
          if (r.min !== undefined) o.min = r.min;
          if (r.max !== undefined) o.max = r.max;
        }
        if (r.k === "n") {
          if (r.cat || r.place || r.level) o.rest.push(r);
          else {
            if (r.max !== undefined) o.n = r.max;
            if (r.min !== undefined) o.rest.push(r);
          }
        }
      });
      // a rule for one teacher goes before the rule for everyone
      o.min = Math.min(o.min, o.max);
      own[t.id] = o;
    });
    return { G, by, S, less, many, week, stop, own };
  };

  // What is wrong with this teacher's duties, as [what, how much]
  const wrong = (X, i, l) => {
    const o = X.own[i],
      out = [],
      pinned = l.filter((x) => x.pin.includes(i)),
      load = l.reduce((n, x) => n + x.p, 0),
      // duties that are fixed here may be more than the rules allow
      least = pinned.reduce((n, x) => n + x.p, 0);
    if (load > Math.max(o.max, least))
      out.push([`beban ${load}, had ${o.max}`, load - o.max]);
    if (load < o.min) out.push([`beban ${load}, patut ${o.min}`, o.min - load]);
    if (l.length > Math.max(o.n, pinned.length))
      out.push([`${l.length} duty, had ${o.n}`, l.length - o.n]);
    for (const r of o.rest) {
      const n = l.filter((x) => fits(r, x.s)).length;
      if (r.max !== undefined && n > r.max)
        out.push([`${say(r, {})}: sekarang ${n}`, n - r.max]);
      if (r.min !== undefined && n < r.min)
        out.push([`${say(r, {})}: sekarang ${n}`, r.min - n]);
    }
    const nt = l.filter((x) => x.nt).length;
    if (nt > 1) out.push(["Name Taker lebih sekali seminggu", nt - 1]);
    for (let a = 0; a < l.length; a++)
      for (let b = 0; b < a; b++) {
        if (l[a].day !== l[b].day) continue;
        const d = HARI[DAYS.indexOf(l[a].day)];
        if (meet(l[a].t, l[b].t)) out.push([`dua duty serentak ${d}`, 5]);
        else if (l[a].dis || l[b].dis)
          out.push([`dua duty dengan Dismissal ${d}`, 1]);
        else if (l[a].day === "Friday") out.push(["dua duty hari Jumaat", 1]);
        for (let c = 0; c < b; c++)
          if (l[c].day === l[a].day) out.push([`tiga duty ${d}`, 1]);
      }
    return out;
  };
  // Half an hour to eat between 12:00 and 2:30, on a day with two duties
  const noRest = (X, i, day, l) => {
    const t = [
      ...(X.less[i + "|" + day] || []).map((q) => [q.mula, q.tamat]),
      ...l.filter((x) => x.day === day && x.t).map((x) => x.t),
    ].sort((a, b) => a[0] - b[0]);
    let at = 720;
    for (const [a, b] of t) {
      if (Math.min(a, 870) - at >= 30) return false;
      at = Math.max(at, b);
    }
    return 870 - at < 30;
  };
  const HARD = 5000;
  const cost = (X, i, l, even) => {
    let c = 0;
    for (const [, n] of wrong(X, i, l)) c += HARD * (1 + n);
    const load = l.reduce((n, x) => n + x.p, 0),
      w = X.week[i] || 0,
      o = X.own[i],
      // fewer lessons, more duty
      want = X.by[i].light
        ? o.min
        : o.max - (o.max - o.min) * Math.max(0, Math.min(1, (w - 18) / (X.G.week - 18)));
    c += even * (load - want) ** 2;
    if (w >= X.G.week && load > o.min) c += 60 * (load - o.min);
    const day = {},
      kind = {};
    for (const x of l) {
      day[x.day] = (day[x.day] || 0) + 1;
      kind[x.s.categoryId] = (kind[x.s.categoryId] || 0) + 1;
    }
    for (const k in kind) if (kind[k] > 1) c += 8 * (kind[k] - 1);
    for (const d in day) {
      const n = X.many[i + "|" + d] || 0;
      if (day[d] > 1) c += 100 + 10 * n + (n >= X.G.full ? 900 : 0);
      if (noRest(X, i, d, l)) c += 120;
    }
    return c;
  };

  /* slots: the weekly duties only (no Arrival, no Friday turns). keep: true changes as little as possible.
     `force`: [{ id, out, into }] trades that were asked for by name.
     Gives { got: { slot: [ids] }, bad: [[who or place, what]] }; `step(part)` is told how far it is. */
  const arrange = async (opt) => {
    const X = setUp(opt),
      { S } = X,
      ids = opt.teachers.map((t) => t.id),
      { keep, force = [], step = () => {}, ms = 9000, rand = Math.random } = opt,
      even = keep ? 4 : 30,
      change = keep ? 300 : 0;
    const can = S.map((x) => {
        const no = force.filter((f) => f.id === x.id).map((f) => f.out);
        return ids.filter((i) => !no.includes(i) && !X.stop(i, x));
      }),
      must = S.map((x) => [
        ...new Set([
          ...x.pin,
          ...force.filter((f) => f.id === x.id).map((f) => f.into),
        ]),
      ]),
      was = S.map((x) => new Set(x.s.teacherIds)),
      seats = S.flatMap((x, n) =>
        Array.from({ length: x.need }, (_, k) => [n, k]),
      ).filter(([n, k]) => k >= must[n].length);
    const placeCost = (n, l) => {
      let c = 0;
      for (const i of l)
        if (!i) c += HARD * 4;
        else if (!was[n].has(i)) c += change;
      if (
        opt.usual.campur &&
        S[n].s.categoryId === "playtime" &&
        /lower/i.test(S[n].s.level || "") &&
        l.length > 1 &&
        new Set(l.map((i) => i && isMan(X.by[i]))).size < 2
      )
        c += 800;
      return c;
    };
    let best = null;
    const until = Date.now() + ms,
      runs = 3;
    for (let run = 0; run < runs; run++) {
      const got = S.map((x, n) => {
          const l = must[n].slice(0, Math.max(x.need, must[n].length));
          for (const i of x.s.teacherIds)
            if (l.length < x.need && !l.includes(i) && can[n].includes(i))
              l.push(i);
          while (l.length < x.need) l.push("");
          return l;
        }),
        mine = Object.fromEntries(ids.map((i) => [i, []]));
      got.forEach((l, n) => l.forEach((i) => i && mine[i].push(S[n])));
      const tc = Object.fromEntries(
          ids.map((i) => [i, cost(X, i, mine[i], even)]),
        ),
        pc = got.map((l, n) => placeCost(n, l));
      let now =
        Object.values(tc).reduce((a, b) => a + b, 0) +
        pc.reduce((a, b) => a + b, 0);
      const note = () => {
        if (!best || now < best.c - 1e-6)
          best = { c: now, got: got.map((l) => [...l]) };
      };
      note();
      if (!seats.length) break;
      const t0 = Date.now(),
        end = t0 + (until - t0) / (runs - run),
        hot = keep ? [300, 800, 2500][run] : 3000;
      let heat = hot;
      for (let n = 0, rest = Date.now(); ; n++) {
        if (n % 200 === 0) {
          const d = Date.now();
          if (d >= end) break;
          heat = hot * Math.pow(4 / hot, (d - t0) / (end - t0));
          if (d - rest > 40) {
            step(1 - (until - d) / ms);
            await new Promise((ok) => setTimeout(ok));
            rest = Date.now();
          }
        }
        // one seat to someone else, or two people trading seats
        const [a, x] = seats[(rand() * seats.length) | 0],
          i = got[a][x],
          moves = [];
        if (rand() < 0.45) {
          if (!can[a].length) continue;
          const j = can[a][(rand() * can[a].length) | 0];
          if (got[a].includes(j)) continue;
          moves.push([a, x, i, j]);
        } else {
          const [b, y] = seats[(rand() * seats.length) | 0],
            j = got[b][y];
          if (
            a === b ||
            i === j ||
            (j && (!can[a].includes(j) || got[a].includes(j))) ||
            (i && (!can[b].includes(i) || got[b].includes(i)))
          )
            continue;
          moves.push([a, x, i, j], [b, y, j, i]);
        }
        const touched = {},
          lists = {};
        for (const [s, , out, into] of moves) {
          if (out) lists[out] = (lists[out] || mine[out]).filter((q) => q !== S[s]);
          if (into) lists[into] = [...(lists[into] || mine[into]), S[s]];
        }
        let diff = 0;
        for (const p in lists)
          diff += (touched[p] = cost(X, p, lists[p], even)) - tc[p];
        for (const [s, k, , into] of moves) got[s][k] = into;
        const pn = moves.map(([s]) => placeCost(s, got[s]));
        moves.forEach(([s], k) => (diff += pn[k] - pc[s]));
        if (diff <= 0 || rand() < Math.exp(-diff / heat)) {
          for (const p in lists) {
            mine[p] = lists[p];
            tc[p] = touched[p];
          }
          moves.forEach(([s], k) => (pc[s] = pn[k]));
          now += diff;
          if (diff < 0) note();
        } else for (const [s, k, out] of moves) got[s][k] = out;
      }
    }
    const got = Object.fromEntries(
      S.map((x, n) => [x.id, best.got[n].filter(Boolean)]),
    );
    return { got, bad: check(opt, got, X) };
  };

  // What the rules say against an arrangement: [[who or where, what]]
  const check = (opt, got, X = setUp(opt)) => {
    const out = [],
      where = (x) =>
        `${HARI[DAYS.indexOf(x.day)]} ${KAT[x.s.categoryId] || ""}, ${x.s.location}`;
    X.S.forEach((x) => {
      const l = got[x.id] || x.s.teacherIds;
      if (l.length !== x.need)
        out.push([where(x), `${l.length} daripada ${x.need} orang`]);
      l.forEach((i) => {
        const why = X.by[i] ? X.stop(i, x) : "tiada dalam senarai";
        if (why && !x.pin.includes(i))
          out.push([(X.by[i] || { name: "?" }).name, `${where(x)}: ${why}`]);
        // a fixed duty may be on a full day, but not during a lesson
        else if (why === "ada kelas")
          out.push([X.by[i].name, `${where(x)}: ada kelas (duty tetap)`]);
      });
    });
    opt.teachers.forEach((t) =>
      wrong(
        X,
        t.id,
        X.S.filter((x) => (got[x.id] || x.s.teacherIds).includes(t.id)),
      ).forEach(([w]) => out.push([t.name, w])),
    );
    return out;
  };

  // ---- Reading what is typed ----
  const clock = (m) =>
    `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")}`;
  const title = (t) =>
    low(t).replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const at = (r) =>
    [
      r.cat === "nametaker" ? "Name Taker" : KAT[r.cat] || "",
      r.place && title(r.place),
      r.level && (r.level === "upper" ? "Upper" : "Lower"),
      r.t && (r.t[1] - r.t[0] > 1 ? `${clock(r.t[0])}-${clock(r.t[1])}` : clock(r.t[0])),
      r.p &&
        `waktu ${r.p[0]}${r.p[1] > r.p[0] ? "-" + r.p[1] : ""}`,
      r.days && r.days.map((d) => HARI[DAYS.indexOf(d)]).join(", "),
    ]
      .filter(Boolean)
      .join(" ");
  const range = (r, what) =>
    r.min !== undefined && r.min === r.max
      ? `${r.min} ${what}`
      : [
          r.min !== undefined && `paling kurang ${r.min}`,
          r.max !== undefined && `paling banyak ${r.max}`,
        ]
          .filter(Boolean)
          .join(", ") + ` ${what}`;
  // A rule in words. `name`: { id: name }
  const say = (r, name) => {
    const w = name[r.who] ? name[r.who] + ": " : r.who === "" ? "Semua cikgu: " : "";
    switch (r.k) {
      case "off":
        return `${w}tiada duty ${at(r)}`.trim();
      case "n":
        return `${w}${range(r, (at(r) || "duty") + " seminggu")}`;
      case "load":
        return `${w}beban ${range(r, "").trim()}`;
      case "full":
        return `Lebih ${r.n} waktu mengajar sehari: tiada duty hari itu`;
      case "week":
        return `${r.n} waktu seminggu ke atas: beban dikurangkan`;
      case "fix":
        return `${w}kekal di ${at(r)}`;
      case "unfix":
        return `${w}tidak lagi kekal di ${at(r) || "mana-mana duty"}`;
      case "need":
        return `${at(r)}: ${r.n} orang`;
      case "noarr":
        return r.back ? `${w}masuk giliran Arrival` : `${w}tiada giliran Arrival`;
      case "out":
        return `${w}dibuang daripada Duty Master`;
      case "put":
        return `${at(r)}: ${name[r.who]} bertukar dengan ${name[r.with]}`;
    }
    return "";
  };
  const LASTING = ["off", "n", "load", "full", "week"];
  // The same thing said again takes the place of what was said before
  const sameThing = (a, b) =>
    a.k === b.k &&
    a.who === b.who &&
    ["cat", "place", "level"].every((k) => a[k] === b[k]) &&
    (a.k !== "off" || JSON.stringify([a.days, a.p, a.t]) === JSON.stringify([b.days, b.p, b.t]));
  const add = (rules, r) => [...rules.filter((q) => !sameThing(q, r)), r];

  const NUM = ["kosong", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "lapan", "sembilan", "sepuluh"];
  const digits = (t) =>
    t
      .replace(/[a-z]+/g, (w) => {
        const n = NUM.indexOf(w);
        return n > 0 ? String(n) : w;
      })
      // "3 duty seorang" is three each, not one person
      .replace(/\bse(orang|kali)\b/g, (w, x, at, all) =>
        /\d[^\d]*$/.test(all.slice(0, at)) && !/year \d\s*$/.test(all.slice(0, at)) ? w : "1 " + x,
      );
  const DAY = {
      isnin: 0, monday: 0, mon: 0,
      selasa: 1, tuesday: 1, tue: 1,
      rabu: 2, wednesday: 2, wed: 2,
      khamis: 3, kamis: 3, thursday: 3, thu: 3,
      jumaat: 4, jumat: 4, friday: 4, fri: 4,
    },
    WORDS = [
      ["nametaker", /name\s*-?\s*taker\w*|nametaker/],
      ["playtime", /play\s*-?\s*time|waktu rehat|\brehat\b/],
      ["breakfast", /break\s*-?\s*fast|brekfast|brekfes|sarapan/],
      ["lunch", /\blunch\b|makan tengah ?hari/],
      ["zuhur", /\bzu[h]?ur\b|\bzohor\b|\bzuhr\b|\bsolat\b/],
      ["dismissal", /dis+mis+[a-z]*/],
      ["kahfi", /(al[- ]?)?kahfi/],
      ["arrival", /ar+iv+al?\b/],
    ],
    NOT = /\b(jangan|tak|x|tidak|tiada|takde|takda|no|block|blok|sekat|kecuali\w*|elak\w*|kosongkan|cuti)\b/;
  // Longest run of letters first, so that "depan gate" is a place and not a word and a place
  const read = (raw, { teachers, slots, load = () => 0 }) => {
    const { sound, dist, TITLES } = window.Nama;
    let t = digits(" " + low(raw).replace(/[’']/g, "").replace(/\s+/g, " ") + " ");
    const r = {};
    const take = (re, f) => {
      t = t.replace(re, (...m) => (f(...m) === false ? m[0] : " "));
    };
    // names first, with or without a title. Brackets in a name are only a note
    const keys = teachers.flatMap((p) => {
        const w = low(p.name).replace(/\(.*?\)/g, "").trim().split(/\s+/),
          own = TITLES.test(w[0]) && w[1] ? w.slice(1) : w;
        return [{ id: p.id, w: own, s: own.map(sound) }];
      }),
      who = [],
      lost = [],
      word = [...t.matchAll(/[a-z]+/g)].map((m) => ({ w: m[0], at: m.index })),
      gone = [];
    const PLAIN =
      /^(cikgu|semua|lelaki|perempuan|baru|lama|senior|guru|duty|beban|dan|yang|ni|itu|tu|hari|sahaja|je|jer|paling|lain|boleh|dengan|kepada|untuk|di|pada|ke|main|name|hingga|sampai|mesti|dapat|kena|jangan|tak|tidak|\d+)$/;
    for (let n = 0; n < word.length; n++) {
      const titled = TITLES.test(word[n].w),
        a = word[n + (titled ? 1 : 0)];
      if (!a || (titled && PLAIN.test(a.w))) continue;
      const next = word[n + (titled ? 2 : 1)],
        k = sound(a.w);
      let l = keys.filter((q) => q.s[0] === k && (titled || a.w.length > 2));
      if (l.length > 1 && next)
        l = l.filter((q) => q.s[1] === sound(next.w)).concat(l).slice(0, 1);
      if (!l.length && a.w.length > 2 && (titled || a.w.length > 4)) {
        const near = keys
          .map((q) => ({ q, d: dist(k, q.s[0]) }))
          .filter((q) => q.q.s[0].length > 3 && q.q.s[0][0] === k[0] && q.d <= (titled ? (k.length > 5 ? 2 : 1) : 1))
          .sort((x, y) => x.d - y.d);
        if (
          near.length &&
          (near.length === 1 || near[0].d < near[1].d) &&
          (titled || !COMMON.test(a.w))
        )
          l = [near[0].q];
      }
      if (l.length) {
        if (!who.includes(l[0].id)) who.push(l[0].id);
        const two = next && l[0].s[1] === sound(next.w),
          end = two ? next : a;
        gone.push([word[n].at, end.at + end.w.length]);
        n += (titled ? 1 : 0) + (two ? 1 : 0);
      } else if (titled) {
        lost.push(a.w);
        n++;
      }
    }
    gone.reverse().forEach(([a, b]) => (t = t.slice(0, a) + " " + t.slice(b)));
    if (lost.length)
      return { ask: `Nama "${lost.join('", "')}" tiada dalam senarai duty.` };
    const everyone = /semua (cikgu|guru|orang)|\b(seorang|1 orang)\b(?=\s*$)|\b(setiap|tiap) (cikgu|guru|orang)/.test(t);

    // "waktu 7", "period 7-8", "p7"
    take(
      /\b(?:waktu|period|p|masa ke)[\s-]*(\d{1,2})(?:\s*(?:-|–|to|hingga|sampai|dan|&)\s*(?:waktu|period|p)?\s*(\d{1,2}))?\b(?![:.]\d)(?!\s*(?:waktu|sehari|seminggu))/,
      (_, a, b) => {
        r.p = [+a, +(b || a)].sort((x, y) => x - y);
      },
    );
    const time = (h, m) => (+h < 7 ? +h + 12 : +h) * 60 + +(m || 0);
    take(
      /\b(?:pukul|jam|masa)?\s*(\d{1,2})[:.](\d\d)\s*(?:am|pm|pagi|petang)?(?:\s*(?:-|–|to|hingga|sampai)\s*(\d{1,2})(?:[:.](\d\d))?\s*(?:am|pm|pagi|petang)?)?/,
      (_, a, b, c, d) => {
        r.t = [time(a, b), c ? time(c, d) : time(a, b) + 1];
      },
    );
    if (!r.t && !/arrival/.test(t))
      take(/\b(pagi|petang|tengah ?hari)\b/, (_, w) => {
        r.t = w === "pagi" ? [420, 720] : w === "petang" ? [840, 1020] : [720, 840];
      });
    // places of dismissal and others, by the words in the roster; "year 1" has a number in it
    const places = [
      ...new Set(slots.map((s) => s.location).filter(Boolean)),
    ].sort((a, b) => b.length - a.length);
    for (const p of places) {
      const q = low(p).normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
        re = new RegExp("\\b" + q.replace(/[^a-z0-9 ]/g, "").replace(/ /g, "\\s*") + "\\b");
      if (r.place || q === "cafe" || q === "luar sekolah") continue;
      take(re, () => void (r.place = p));
    }
    for (const [c, re] of WORDS)
      if (!r.cat) take(re, () => void (r.cat = c));
      else if (r.cat === "dismissal" || c === "dismissal") take(re, () => {});
    if (/\b(upper|secondary)\b/.test(t)) r.level = "upper";
    else if (/\blower\b/.test(t)) r.level = "lower";
    if (r.place && !r.cat && slots.every((s) => s.location !== r.place || s.categoryId === "dismissal"))
      r.cat = "dismissal";
    // days, also "isnin hingga khamis"
    const day = (w) =>
      DAY[w] ??
      (w.length > 4
        ? (Object.entries(DAY).find(([k]) => k.length > 3 && dist(k, w) === 1) || [])[1]
        : undefined);
    const days = new Set();
    take(
      /\b([a-z]+)\s*(?:-|–|hingga|sampai|to)\s*([a-z]+)\b/,
      (_, a, b) => {
        const x = day(a),
          y = day(b);
        if (x === undefined || y === undefined || x > y) return false;
        for (let n = x; n <= y; n++) days.add(n);
      },
    );
    take(/[a-z]+/g, (w) => {
      const d = day(w);
      if (d === undefined) return false;
      days.add(d);
    });
    if (days.size) r.days = [...days].sort().map((n) => DAYS[n]);

    const no = NOT.test(t),
      number = (t.match(/\d+/g) || []).map(Number),
      some = { ...r },
      here = r.cat || r.place || r.level,
      when = r.days || r.p || r.t,
      whom = who.length ? who : everyone ? [""] : [],
      each = (f) => ({ l: whom.map(f) });
    const bound = () => {
      const m = /(\d+)\s*(?:-|–|hingga|sampai|to)\s*(\d+)/.exec(t);
      if (m) return { min: +m[1], max: +m[2] };
      if (!number.length) return null;
      const n = number[number.length - 1];
      return /kurang-kurang|sekurang|paling (kurang|sikit|sedikit)|\bmin(imum)?\b|at ?least|\bminima\b/.test(t)
        ? { min: n }
        : /paling (banyak|tinggi|lebih)|\bmax\b|\bmaks\w*|maximum|\bhad\b|(jangan|tak|tidak) (boleh )?(lebih|melebihi)|lebih dari/.test(t)
          ? { max: n }
          : { min: n, max: n };
    };

    // lessons a day or a week
    if (/kredit|credit|waktu mengajar|\bkelas\b/.test(t) && number.length && !who.length) {
      if (/minggu|week/.test(t) || number[0] > 12) return { l: [{ k: "week", n: number[0] }] };
      return { l: [{ k: "full", n: number[0] }] };
    }
    if (r.cat === "arrival") {
      if (!who.length) return { ask: "Nama cikgu mana untuk Arrival?" };
      if (here && when) return { ask: "Giliran Arrival ikut tarikh diubah di admin > Arrival & cuti." };
      return each((i) => ({ k: "noarr", who: i, back: !no && !/buang|keluar/.test(t) }));
    }
    // points
    if (/beban|\bmata\b|load\b/.test(t) && whom.length) {
      const b = bound();
      if (b) return each((i) => ({ k: "load", who: i, ...b }));
    }
    if (/kurang(kan)?|ringan(kan)?/.test(t) && !number.length && who.length && !when && !here)
      return each((i) => ({ k: "load", who: i, max: Math.max(1, load(i) - 1) }));
    if (/tambah(kan)?|naik(kan)?|lebih(kan)?/.test(t) && !number.length && who.length && !when && !here)
      return each((i) => ({ k: "load", who: i, min: load(i) + 1, max: Math.max(load(i) + 1, USUAL.loadMax) }));
    // two people trade
    if (/tukar|ganti|swap|gantikan/.test(t) && who.length === 2) {
      if (!here && !when) return { ask: "Tukar duty yang mana? Tulis hari dan duty, contoh: Isnin Lunch." };
      return { l: [{ k: "put", ...some, who: who[0], with: who[1] }] };
    }
    // how many people a duty has
    if (!who.length && here && number.length && /orang|cikgu|guru/.test(t))
      return { l: [{ k: "need", ...some, n: number[number.length - 1] }] };
    if (!whom.length)
      return { ask: "Saya tak jumpa nama cikgu. Tulis nama, atau \"semua cikgu\"." };
    // how many duties
    if (number.length && !when && (/duty|kali|sahaja|saja|\bje\b|\bjer\b|paling|sekurang|\bhad\b|max|min/.test(t) || here)) {
      if (no && !/lebih|melebihi/.test(t)) return { ask: "Saya tak pasti maksudnya. Contoh: paling banyak 3 duty." };
      return each((i) => ({ k: "n", who: i, ...bound(), ...some }));
    }
    if (no && (when || here)) {
      if (/tetap|kekal/.test(t)) return each((i) => ({ k: "unfix", who: i, ...some }));
      return each((i) => ({ k: "off", who: i, ...some }));
    }
    if (who.length && !when && !here && leaves(t, no))
      return each((i) => ({ k: "out", who: i }));
    if (who.length && here) return each((i) => ({ k: "fix", who: i, ...some }));
    if (who.length && when) return { ask: "Duty apa pada hari itu? Kalau tak nak duty, tulis \"jangan\"." };
    return { ask: "Saya tak faham yang ini." };
  };
  // Taking someone off the list is said in so many words; anything more in the sentence means it was something else
  const leaves = (t, no) => {
    const rest = t
      .replace(/\b(buang|keluar(kan)?|berhenti|resign|padam|jangan|tak|x|tidak|tiada|takde|takda|payah|perlu|ada|bagi|beri|duty|duties|master|dalam|dlm|dari|daripada|senarai|sistem|sudah|dah|lagi|langsung|dan|untuk|utk|kerja|dikira|no)\b/g, " ")
      .replace(/[^a-z0-9]+/g, "");
    return !rest && (/buang|keluar|berhenti|resign|padam/.test(t) || (no && /duty|senarai|dalam/.test(t)));
  };
  const COMMON =
    /^(duty|beban|jangan|boleh|semua|cikgu|sahaja|isnin|selasa|rabu|khamis|jumaat|paling|banyak|kurang|tetap|kekal|bagi|letak|tukar|ganti|dengan|orang|waktu|period|lunch|zuhur|upper|lower|level|depan|gate|hall|tugas|tugasan|minggu|seminggu|sehari|tambah|ringan|malam|petang|pagi|tiada|tidak|sebab|dismissal|arrival|breakfast|transporter|kepada|perlu|payah|buang|keluarkan)$/;
  const split = (t) =>
    t
      .split(/\n|;|\.\s+|\s+(?:lepas (?:tu|itu)|kemudian|pastu)\s+/i)
      .map((x) => x.trim().replace(/[.,]+$/, ""))
      .filter((x) => /[a-z]/i.test(x));

  const parse = (settings) => {
    try {
      const l = JSON.parse((settings || {}).susun_arahan || "[]");
      return Array.isArray(l) ? l.filter((r) => r && LASTING.includes(r.k)) : [];
    } catch {
      return [];
    }
  };
  window.Susun = { USUAL, LASTING, limits, fits, arrange, check, read, split, say, add, parse, mins };
})();
