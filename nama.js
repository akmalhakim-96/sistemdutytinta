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
  return { TITLES, sound, oneOff, callNames, whoIs, SICK, isCounted };
})();
