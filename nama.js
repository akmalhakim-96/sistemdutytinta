/* Teachers' names as people type them, and which leave counts. Shared by the duty site and Relief Class. */
"use strict";
window.Nama = (() => {
  const TITLES = /^(tc|teacher|cikgu|cik|sir|us|u|ust|ustaz|ustzh|ustazah)$/;
  // Spelling as it sounds: "sy" and "sh" are one, and a doubled letter counts once
  const sound = (t) =>
    t
      .toLowerCase()
      .replace(/sy/g, "sh")
      .replace(/(.)\1+/g, "$1");
  const oneOff = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const x = a.slice(i),
      y = b.slice(i);
    return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y;
  };
  // Typing mistakes between two words: letters missing, added, changed or swapped
  const dist = (a, b) => {
    const d = [...Array(a.length + 1)].map((_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(
          d[i - 1][j] + 1,
          d[i][j - 1] + 1,
          d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        );
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[a.length][b.length];
  };
  // The nearest name to a misspelt one. `keys`: [{ id, s: words of the short name, f: words of the full name }]
  // -> ids, nearest first; more than one when it could as well be the others
  const nearest = (w, keys) => {
    if (!w.length || w[0].length < 3) return [];
    const fit = (k) => {
      const one = (x, extra) => {
        // the end of a longer form of the same name: "xxxabcd" for "Abcd"
        if (x.length > 3 && w[0].length > x.length && w[0].endsWith(x))
          return 0.05 + extra;
        const d = dist(w[0], x),
          r = d / Math.max(w[0].length, x.length);
        return x.length > 2 && r <= 0.34 && (d <= 1 || x[0] === w[0][0])
          ? r + extra
          : 9;
      };
      return (
        Math.min(
          9,
          ...k.s.map((x) => one(x, 0)),
          ...k.f.map((x) => one(x, FORENAME.test(x) ? 9 : 0.1)),
        ) - (w.slice(1).some((x) => k.f.includes(x)) ? 0.15 : 0)
      );
    };
    const l = keys
      .map((k) => ({ id: k.id, c: fit(k) }))
      .filter((q) => q.c < 0.5)
      .sort((a, b) => a.c - b.c);
    return l.filter((q) => q.c < l[0].c + 0.05).map((q) => q.id);
  };
  // Words that come before the name a teacher is called by
  const FORENAME =
    /^(siti|nur|nor|nurul|noor|wan|nik|muhammad|muhamad|mohammad|mohamad|mohamed|mohd|muhd|md|ahmad|abdul|putera|puteri|intan|ku|tengku|syed|sharifah|syarifah)$/i;
  const callNames = (teachers) =>
    teachers
      .filter((t) => !/\(/.test(t.name))
      .map((t) => {
        const w = t.name.split(/\s+/);
        return {
          id: t.id,
          key: sound(TITLES.test(w[0].toLowerCase()) && w[1] ? w[1] : w[0]),
        };
      });
  // Whose full name is this? The first word that is a teacher's name counts, also when written as one with
  // Nur or Noor. A name after some other name may be the father's, so then it is not sure.
  const whoIs = (full, people) => {
    const w = (full.match(/[A-Za-z']+/g) || []).filter(
      (x) => !TITLES.test(x.toLowerCase()),
    );
    let at = -1,
      who = [];
    while (!who.length && ++at < w.length) {
      const k = sound(w[at]);
      who = people.filter(
        (q) => q.key === k || q.key === k.replace(/^(nur|nor)/, ""),
      );
    }
    return {
      ids: who.map((q) => q.id),
      sure: who.length === 1 && w.slice(0, at).every((x) => FORENAME.test(x)),
    };
  };
  const MAN =
      /^(muhammad|muhamad|mohammad|mohamad|mohamed|mohd|muhd|md|ahmad|abdul|putera|syed)$/i,
    WOMAN = /^(siti|nur|nor|nurul|noor|nik|puteri|sharifah|syarifah)$/i;
  // What a full name says about its bearer's title: the names in front of the one they are called by
  const kind = (w) => {
    for (const x of w) {
      if (MAN.test(x)) return "m";
      if (WOMAN.test(x)) return "w";
      if (!FORENAME.test(x)) return "";
    }
    return "";
  };
  const wordsOf = (full) =>
    (full.match(/[A-Za-z'’]+/g) || []).filter(
      (x) => !TITLES.test(x.toLowerCase()),
    );
  // Whose is each full name in a timetable? Sure ones first, then the rest by the nearest name nobody else has.
  // Gives { map: { full: id or "" }, guess: [full names that should be looked at] }
  // was: { full: id } as settled for the timetable before this one, which goes first
  const matchAll = (names, teachers, was = {}) => {
    const people = callNames(teachers),
      title = Object.fromEntries(
        teachers.map((t) => [
          t.id,
          /^(sir|ust|ustaz)\b/i.test(t.name) ? "m" : "w",
        ]),
      ),
      map = Object.fromEntries(names.map((n) => [n, ""])),
      used = new Set(),
      guess = [];
    const take = (n, id, sure) => {
      map[n] = id;
      used.add(id);
      if (!sure) guess.push(n);
    };
    const same = (x) =>
      x
        .replace(/^(teacher|cikgu)\s+/i, "")
        .trim()
        .toUpperCase();
    for (const n of names) {
      const t =
        teachers.find((t) => t.id === was[n]) ||
        teachers.find((t) => same(t.name) === same(n));
      if (t && !used.has(t.id)) take(n, t.id, true);
    }
    const whose = names.map((n) => [n, whoIs(n, people)]);
    for (const sure of [true, false])
      for (const [n, w] of whose)
        if (
          !map[n] &&
          w.sure === sure &&
          w.ids.length === 1 &&
          !used.has(w.ids[0])
        )
          take(n, w.ids[0], sure);
    const ear = (x) => sound(x.replace(/['’]/g, "")).replace(/y/g, "i");
    for (const n of names) {
      if (map[n]) continue;
      const w = wordsOf(n),
        sex = kind(w),
        first = ear(w.find((x) => !FORENAME.test(x)) || ""),
        // "Nurxxx" written as one word
        heard = [first, first.replace(/^(nur|nor)/, "")].filter(
          (x) => x.length > 2,
        );
      const near = people
        .filter((q) => !used.has(q.id) && (!sex || sex === title[q.id]))
        .map((q) => {
          const k = ear(q.key);
          if (k.length < 3) return null;
          const hit = heard.some((x) => x.startsWith(k) || k.startsWith(x)),
            close = k.length > 4 && heard.some((x) => oneOff(x, k));
          return hit || close
            ? { id: q.id, n: (hit ? 10 : 0) + k.length }
            : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.n - a.n);
      if (near.length && (near.length === 1 || near[0].n > near[1].n))
        take(n, near[0].id, false);
    }
    return { map, guess };
  };
  // A name to call someone by who is not on the duty list: "Teacher Xxx Yyy" -> "TC XXX".
  // `taken` holds names already in use; then the next name is added
  const shortName = (full, taken = new Set()) => {
    const said = /^(sir|ustazah|ustzh|ustaz|ust)\b/i.exec(full.trim()),
      w = wordsOf(full),
      own = w.filter((x) => !FORENAME.test(x)),
      l = own.length ? own : w.slice(-1);
    if (!l.length) return full;
    const t = !said
        ? kind(w) === "m"
          ? "SIR"
          : "TC"
        : /^sir/i.test(said[0])
          ? "SIR"
          : /^(ustazah|ustzh)/i.test(said[0])
            ? "Ustzh"
            : "Ust",
      // "Norxxxx" and "Nurxxxx" with four letters after it: known by those four
      up = l.map((x) =>
        x.replace(/^(nur|nor)(?=[a-z]{4}$)/i, "").toUpperCase(),
      );
    let name = `${t} ${up[0]}`;
    for (let i = 1; taken.has(name) && i < up.length; i++) name += " " + up[i];
    return name;
  };
  // Short, everyday absence is counted: MC, appointment, check-up, time off, emergency, or no reason given.
  // Maternity, courses, official work, planned leave and long leave are not, unless admin says so.
  const SICK = /\b(m\.?c|sakit|sick|medical|demam|hospital|wad|warded)\b/i,
    VISIT = /temu ?janji|appointment|check.?up/i,
    PLANNED =
      /bersalin|maternity|paternity|kursus|course|rasmi|official|mesyuarat|meeting|bengkel|workshop|training|tahunan|annual|unpaid|tanpa gaji|umrah|\bhaji\b|kahwin|wedding|belajar|study/i,
    LONG = /panjang|minggu|bulan|\b(long|weeks?|months?)\b/i;
  const isCounted = (why = "") => {
    const n = /(\d+)\s*(?:hari|days?)\b/i.exec(why);
    return (
      !LONG.test(why) &&
      !(n && +n[1] > 2) &&
      (VISIT.test(why) || !PLANNED.test(why))
    );
  };
  return {
    TITLES,
    sound,
    oneOff,
    dist,
    nearest,
    callNames,
    whoIs,
    matchAll,
    shortName,
    SICK,
    isCounted,
  };
})();
