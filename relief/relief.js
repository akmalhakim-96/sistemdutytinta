/* Relief Class: who is away on one day, and who takes their classes and duties.
   Reads and writes the same Google Sheet as the duty site, through the same script and passwords. No names in this file. */
"use strict";
{
  const HERE = document.currentScript?.src || "";
  const $ = (i) => document.getElementById(i),
    J = window.JadualGuru,
    Turns = window.Giliran,
    { sound, nearest, callNames, whoIs, matchAll, shortName, SICK, isCounted } =
      window.Nama;
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const HARI = J.HARI,
    DUTY = {
      arrival: "Arrival",
      kahfi: "Al-Kahfi",
      program: "Program",
      breakfast: "Breakfast",
      playtime: "Play Time",
      zuhur: "Zuhur",
      lunch: "Lunch",
      dismissal: "Dismissal",
    },
    MONTH =
      "January February March April May June July August September October November December".split(
        " ",
      );
  const NO = "Tak perlu ganti",
    MARK = { Cancelled: "x", Combine: "c" };
  const cross = (a, b) => a[0] < b[1] && b[0] < a[1];
  const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10); // Malaysia is 8 hours ahead all year

  // ---- Google Sheet ----
  let token = null,
    site = null, // the published roster, as the Sheet gives it
    guru = null; // { rows, relief, cuti, file }
  try {
    token = sessionStorage.getItem("relief-t");
  } catch {}
  token = token || Masuk.saved();
  const call = async (body) => {
    let r;
    try {
      r = await fetch(
        window.DUTY_API,
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify(body),
            }
          : { cache: "no-store" },
      );
      r = await r.json();
    } catch {
      throw new Error(
        "Google Sheet tidak dapat dihubungi. Semak internet dan cuba lagi.",
      );
    }
    if (r.ok) return r;
    if (r.sesiTamat) {
      Masuk.drop();
      door(
        "Sesi sudah tamat. Masuk semula; kerja yang belum disimpan masih ada.",
      );
    }
    throw new Error(r.ralat || "Ralat tidak diketahui.");
  };
  const post = (aksi, more) => call({ aksi, token, ...more });

  // ---- The roster ----
  const KIND = /\s*jenis:(\S+)/,
    isExtra = (s) => String(s.id).startsWith("ganti|");
  let people = [], // { id, name, full, man, out }: `out` for someone who is only in the timetable
    byId = {},
    marked = { k: new Set(), d: new Set() }, // never given class relief (k), or duty (d)
    blocks = [], // periods kept free: { who, hari, waktu, nama }
    lama = new Set(), // on the duty list, but not in the timetable of the whole school
    weekly = [],
    plan = {},
    cuti = {},
    subs = [],
    papan = {}, // date -> what the TV in the school shows (tv/data.js)
    label = {}; // start of a period -> its number
  const takeSite = (r) => {
    site = r.state;
    plan = {};
    cuti = {};
    subs = [];
    papan = window.Papan.all(site.slots);
    site.slots.filter(isExtra).forEach((s) => {
      const [, slot, date, out] = s.id.split("|");
      if (slot === "giliran") plan[date] = s.teacherIds;
      else if (slot === "cuti") cuti[date] = s.group || "Cuti sekolah";
      else if (s.teacherIds.length)
        subs.push({ slotId: slot, date, out, in: s.teacherIds[0] });
    });
    // newer duties are kept as Breakfast with their real kind in the group column
    weekly = site.slots
      .filter((s) => !isExtra(s))
      .map((s) => {
        const k = (KIND.exec(s.group || "") || [])[1];
        return DUTY[k] ? { ...s, categoryId: k } : s;
      });
  };
  let turn = 0; // goes up with every answer taken in, so that an older one that comes late is known
  const takeGuru = (r) => {
    turn++;
    const time = (q) => ({
      ...q,
      mula: J.mins(q.mula),
      tamat: J.mins(q.tamat),
    });
    const t = r.rows && J.unpack(r.rows);
    guru = {
      ...guru,
      ...(t && {
        rows: t.rows.map((q) => ({ ...time(q), who: q.id || "n:" + q.nama })),
        file: t.file,
        never: t.never,
        semua: t.semua,
      }),
      ...(r.relief && { relief: r.relief.map(time) }),
      ...(r.cuti && { cuti: r.cuti }),
      ...(r.email && { email: r.email.filter((e) => e.id) }),
    };
  };
  const plain = (n) => n.replace(/^(teacher|cikgu)\s+/i, "");
  const known = () => {
    guru = J.settle(guru, site.teachers);
    const full = {};
    guru.rows.forEach((q) => (full[q.who] = plain(q.nama)));
    // someone who is only in the timetable goes by a short name too, like the others
    const taken = new Set(site.teachers.map((t) => t.name)),
      short = {};
    Object.keys(full)
      .filter((i) => i.startsWith("n:"))
      .forEach((i) => taken.add((short[i] = shortName(full[i], taken))));
    people = [
      ...site.teachers.map((t) => ({
        id: t.id,
        name: t.name,
        full: full[t.id] || t.name,
        man: /^(sir|ust|ustaz)\b/i.test(t.name.trim()),
        post: /\(/.test(t.name) && !full[t.id], // a post without a person yet
      })),
      ...Object.keys(full)
        .filter((i) => i.startsWith("n:"))
        .map((id) => ({ id, name: short[id], full: full[id], out: true })),
    ].sort((a, b) => bare(a.name).localeCompare(bare(b.name)));
    byId = Object.fromEntries(people.map((p) => [p.id, p]));
    lama = J.notInTable(site.teachers, guru.rows, guru.file);
    marked = J.marksOf(guru.never);
    blocks = J.blocksOf(site.settings, guru.never);
    const seen = {};
    guru.rows.forEach((q) => {
      const c = (seen[q.mula] = seen[q.mula] || {});
      c[q.waktu] = (c[q.waktu] || 0) + 1;
    });
    label = Object.fromEntries(
      Object.entries(seen).map(([m, c]) => [
        m,
        Object.keys(c).sort((a, b) => c[b] - c[a])[0],
      ]),
    );
  };
  const bare = (n) => n.replace(/^(tc|sir|ustzh|ust)\s+/i, "");
  const span = (t) =>
    String(t)
      .split(/\s*[-–]\s*/)
      .map(J.mins);
  const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay() - 1;

  // ---- One day's work, kept on this device until it is saved ----
  const blank = () => ({
    text: "",
    pick: {},
    note: {},
    noK: [],
    noD: [],
    tick: {},
    rules: [], // instructions for this day only
  });
  let date = "",
    st = blank(),
    out = null;
  const KEY = "relief-kerja";
  const drafts = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      return {};
    }
  };
  const keep = () => {
    const from = Turns.plus(today(), -14),
      all = Object.fromEntries(
        Object.entries(drafts()).filter(([d]) => d >= from),
      );
    all[date] = { ...st, base: inSheet(date) };
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {}
  };
  // What the Sheet holds for a date, written the same way as `result` below so that the two can be compared
  const text = (l) => JSON.stringify(l.map((x) => JSON.stringify(x)).sort());
  const inSheet = (d) =>
    text([
      ...guru.cuti
        .filter((g) => g.tarikh === d)
        .map((g) => ["c", g.id, g.sebab, g.waktu, g.dikira]),
      ...guru.relief
        .filter((g) => g.tarikh === d)
        .map((g) => ["k", g.out, g.mula, g.in, g.nota || ""]),
      ...subs
        .filter((g) => g.date === d)
        .map((g) => ["d", g.slotId, g.out, g.in]),
    ]);
  const result = () =>
    text([
      ...out.got.map((g) => ["c", g.i, g.why, partOf(g), dikira(g)]),
      ...out.cls
        .filter(filled)
        .map((r) => ["k", r.i, r.t[0], MARK[r.v] || r.v, noteOf(r)]),
      ...out.dut.filter(filled).map((r) => ["d", r.slot, r.i, r.v]),
    ]);
  const noteOf = (r) => st.note[r.k] ?? r.nota ?? "";
  const filled = (r) => r.v !== "" && r.v !== NO;
  const partOf = (g) => window.Masa.say(g.part);
  const open = (d) => {
    date = d;
    const mine = drafts()[d];
    if (mine && mine.base === inSheet(d)) st = { ...blank(), ...mine };
    else {
      // begin with what is saved, whoever saved it
      st = {
        ...blank(),
        noK: (mine && mine.noK) || [],
        noD: (mine && mine.noD) || [],
        rules: (mine && mine.rules) || [],
      };
      const lines = guru.cuti
          .filter((g) => g.tarikh === d && byId[g.id])
          .map((g) => {
            st.tick[g.id] = g.dikira !== "Tidak";
            return (
              byId[g.id].name +
              (g.sebab ? ` - ${g.sebab}` : "") +
              (g.waktu ? ` (${g.waktu})` : "")
            );
          }),
        named = new Set(
          guru.cuti.filter((g) => g.tarikh === d).map((g) => g.id),
        );
      guru.relief
        .filter((g) => g.tarikh === d)
        .forEach((g) => {
          const k = `k|${g.out}|${g.mula}`;
          st.pick[k] =
            g.in === "x" ? "Cancelled" : g.in === "c" ? "Combine" : g.in;
          if (g.nota) st.note[k] = g.nota;
          if (!named.has(g.out) && byId[g.out]) {
            named.add(g.out);
            lines.push(byId[g.out].name);
          }
        });
      subs
        .filter((g) => g.date === d)
        .forEach((g) => {
          st.pick[`d|${g.slotId}|${g.out}`] = g.in;
          if (!named.has(g.out) && byId[g.out]) {
            named.add(g.out);
            lines.push(byId[g.out].name);
          }
        });
      st.text = lines.join("\n");
    }
    $("tanya").hidden = true;
    say2("");
    fields();
    list();
    draw();
  };

  // ---- Names as people type them ----
  const words = (s) =>
    (s.match(/[A-Za-z'’]+/g) || []).map((w) => sound(w.replace(/['’]/g, "")));
  const who = (w) => {
    const keys = people.map((p) => ({
        id: p.id,
        s: words(bare(p.name)),
        f: words(p.full),
      })),
      by = (f) => keys.filter(f).map((k) => k.id);
    for (const f of [
      (k) => w.join() === k.s.join() || w.join() === k.f.join(),
      (k) => w.every((x) => k.s.includes(x) || k.f.includes(x)),
      (k) => w[0].length > 2 && k.s[0] === w[0],
      // the start of a name, or what follows Nur or Nor written as one word with it
      (k) =>
        w.every(
          (x) =>
            x.length > 2 &&
            k.f.some(
              (y) => y.startsWith(x) || y.replace(/^(nur|nor)/, "") === x,
            ),
        ),
    ]) {
      const l = by(f);
      if (l.length) return { l, sure: l.length === 1 };
    }
    // spelt wrong: the nearest name, shown on the page for checking
    const l = nearest(w, keys);
    return { l, sure: l.length === 1, guess: l.length === 1 };
  };
  const WHY =
    /\(|,|:|\s[-–]|[-–]\s|\b(?:time ?off|time ?slip|slip|personal|peribadi|umrah|haji|follow|f\/up|mc|cuti|emergency|kecemasan|el|al|sakit|sick|half day|separuh|kursus|course|mesyuarat|meeting|bengkel|workshop|training|bersalin|maternity|hospital|masuk|wad|warded|demam|medical|annual|rasmi|temu ?janji|appointment|check.?up)\b/i;
  const readList = () => {
    const got = [],
      odd = [];
    st.text.split("\n").forEach((raw, n) => {
      const line = raw
          .replace(/[\u200b-\u200f\u2060\ufeff*_]/g, "")
          .replace(/\u00a0/g, " ")
          .trim(),
        item = /^(\d{1,2}\s*[.)]|[-•])\s*/.exec(line);
      if (
        !line ||
        (!item &&
          (/relief|tidak hadir|absent|^tarikh/i.test(line) ||
            window.Masa.dateIn(line)))
      )
        return;
      const full = line.slice(item ? item[0].length : 0),
        { part, ask, text } = window.Masa.read(full),
        name = text.replace(
          /^(tc|t|teacher|cikgu|cik|puan|sir|ustzh|ustazah|ustaz|ust|us|u)\.?\s+/i,
          "",
        ),
        cut = WHY.exec(name),
        w = words(cut ? name.slice(0, cut.index) : name);
      if (!w.length) return;
      const why = (cut ? name.slice(cut.index) : "")
        .replace(/[()]/g, " ")
        .replace(/(\s*,)+\s*/g, ", ")
        .replace(/\s+/g, " ")
        .replace(/^[\s\-–:,]+|[\s\-–:,]+$/g, "");
      const r = who(w);
      if (!r.sure) return void odd.push({ n, line: full, l: r.l.slice(0, 5) });
      if (!got.some((g) => g.i === r.l[0]))
        got.push({
          i: r.l[0],
          n,
          why,
          part,
          ask,
          said: r.guess ? (cut ? name.slice(0, cut.index) : name).trim() : "",
        });
    });
    return { got, odd };
  };
  // Is this leave counted in the turns of the duty site? The third school day of MC in a row is not
  const dikira = (g) => {
    // half a day or a time slip always counts
    if (g.part && g.part.t) return "Ya";
    if (st.tick[g.i] !== undefined) return st.tick[g.i] ? "Ya" : "Tidak";
    const before = [];
    for (
      let d = Turns.plus(date, -1), n = 0;
      before.length < 2 && n < 60;
      n++
    ) {
      if (Turns.dayName(d) && !cuti[d]) before.push(d);
      d = Turns.plus(d, -1);
    }
    const long =
      SICK.test(g.why) &&
      before.length === 2 &&
      before.every((d) =>
        guru.cuti.some(
          (c) => c.id === g.i && c.tarikh === d && SICK.test(c.sebab),
        ),
      );
    return isCounted(g.why) && !long ? "Ya" : "Tidak";
  };

  // ---- Instructions for this day ----
  // The times an instruction is about
  const spanOf = (u) => {
    if (u.t) return u.t;
    if (!u.p) return [0, 1440];
    const l = guru.rows.filter(
      (q) => +label[q.mula] >= u.p[0] && +label[q.mula] <= u.p[1],
    );
    return l.length
      ? [Math.min(...l.map((q) => q.mula)), Math.max(...l.map((q) => q.tamat))]
      : [0, 0];
  };
  const classesOf = (k) => k.split(/\s*,\s*/);
  // Carry them out on the rows nobody has chosen by hand. Gives how many rows each one settled, and why not
  const obey = ({ lessons, cls, dut, free, gone, away, part, busy, load }) =>
    st.rules.map((u) => {
      const at = spanOf(u),
        open = cls.filter((r) => cross(r.t, at)),
        has = (k) => classesOf(k).some((c) => u.cls.includes(c)),
        // someone away for part of the day can still be the one who is given a class: "X ganti Y"
        gives = (i, n) => u.kind === "beri" && !n && part[i],
        out = u.who.filter((i, n) => away.has(i) && !gives(i, n)),
        here = u.who.filter((i, n) => !away.has(i) || gives(i, n));
      let n = 0,
        why = "";
      const mark = (r, v, nota) => {
        r.rule = u;
        if (v !== undefined) r.v = v;
        if (nota) r.nota = nota;
        n++;
      };
      const give = (r, i) => {
        mark(r, i);
        busy[i].push(r.t);
        load[i] = (load[i] || 0) + 1;
      };
      if (u.kind === "gabung") {
        const lead = {};
        for (const r of open) {
          if (!has(r.kls) || (out.length && !out.includes(r.i))) continue;
          const own = classesOf(r.kls);
          if (r.v !== undefined) {
            if (byId[r.v]) lead[r.t[0]] = lead[r.t[0]] || r;
            continue;
          }
          // the other class has its teacher: both sit together there
          const next = lessons.filter(
              (q) =>
                cross([q.mula, q.tamat], r.t) &&
                !gone(q.who, r.t) &&
                classesOf(q.kelas).some(
                  (c) => u.cls.includes(c) && !own.includes(c),
                ),
            ),
            q = next.find((x) => here.includes(x.who)) || next[0];
          if (q) {
            mark(r, "Combine", `Gabung ${q.kelas} (${byId[q.who].name})`);
            continue;
          }
          const first = lead[r.t[0]];
          if (first) {
            if (first.kls !== r.kls) {
              mark(r, "Combine", `Gabung ${first.kls}`);
              if (first.rule === u) first.nota = `Gabung ${r.kls}`;
            }
            continue;
          }
          // neither has a teacher: one stand-in takes both
          if (
            cls.some(
              (o) =>
                o !== r && o.t[0] === r.t[0] && has(o.kls) && o.kls !== r.kls,
            )
          ) {
            lead[r.t[0]] = r;
            const i = here.find((x) => free(r).includes(x));
            if (i) give(r, i);
            else {
              mark(r);
              if (here.length)
                why = `${byId[here[0]].name} ${marked.k.has(here[0]) ? "ditanda jangan bagi relief" : "ada kelas, duty lain atau waktu yang diblok"}`;
            }
          }
        }
      } else if (u.kind === "batal")
        for (const r of open)
          if (
            r.v === undefined &&
            (!u.cls.length || has(r.kls)) &&
            (!out.length || out.includes(r.i))
          )
            mark(r, "Cancelled");
      if (u.kind === "beri") {
        const duty = /duty/i.test(u.text) && !u.cls.length;
        for (const r of duty ? dut.filter((d) => cross(d.t, at)) : open) {
          if (
            r.v !== undefined ||
            (u.cls.length && !has(r.kls)) ||
            (out.length && !out.includes(r.i))
          )
            continue;
          const i = here.find((x) => free(r).includes(x));
          if (i) give(r, i);
          else
            why = `${byId[here[0]].name} ${marked[duty ? "d" : "k"].has(here[0]) ? `ditanda jangan bagi ${duty ? "duty" : "relief"}` : "ada kelas, duty lain atau waktu yang diblok"}`;
        }
      }
      return { n, why };
    });
  const say2 = (t) => {
    $("jawab").hidden = !t;
    $("jawab").textContent = t || "";
  };
  const allClasses = () =>
    [...new Set(guru.rows.flatMap((q) => classesOf(q.kelas)))]
      .filter((c) => /\d/.test(c) && /\s/.test(c))
      .sort();
  const whenOf = (u) =>
    u.p
      ? u.p[0] === u.p[1]
        ? `P${u.p[0]}`
        : `P${u.p[0]}-P${u.p[1]}`
      : u.t
        ? u.t[1] - u.t[0] > 1
          ? `${J.show(u.t[0])}-${J.show(u.t[1])}`
          : J.show(u.t[0])
        : "sehari";
  const inWords = (u) => {
    const who = u.who.map((i) => (byId[i] || { name: "?" }).name).join(", "),
      cls = u.cls.join(" + "),
      of = [cls && "kelas " + cls, who].filter(Boolean).join(", ");
    return (
      {
        gabung: `Gabung ${cls}${who ? ` (${who})` : ""}`,
        batal: `Batal ${of || "semua kelas"}`,
        sibuk: `Jangan bagi ${who}`,
        beri: `${who}${cls ? ": " + cls : ""}`,
      }[u.kind] + `, ${whenOf(u)}`
    );
  };
  // Rows this instruction settles must follow it again, whatever was chosen or saved for them before
  const release = (u) => {
    const pick = st.pick;
    st.pick = {};
    const o = solve();
    st.pick = { ...pick };
    [...o.cls, ...o.dut]
      .filter((r) => r.rule === u)
      .forEach((r) => {
        delete st.pick[r.k];
        if (/^Gabung /.test(st.note[r.k] || "")) delete st.note[r.k];
      });
    if (u.kind === "sibuk")
      Object.keys(st.pick).forEach(
        (k) => u.who.includes(st.pick[k]) && delete st.pick[k],
      );
  };
  const addRule = (u) => {
    st.rules.push(u);
    release(u);
  };
  const need2 = (u) => {
    // a class name is easily misheard, so the two can be picked
    const l = allClasses(),
      sel = (n) =>
        `<select aria-label="Kelas ${n + 1}"><option value="">Pilih kelas</option>${l.map((c) => `<option${u.cls[n] === c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>`;
    $("tanya").innerHTML =
      `<p>Kelas mana yang nak digabung?</p><div class="dua">${sel(0)}<span>dengan</span>${sel(1)}</div><button type="button" id="ok2">Gabung</button>`;
    $("tanya").hidden = false;
    $("ok2").onclick = () => {
      const c = [...$("tanya").querySelectorAll("select")].map((x) => x.value);
      if (!c[0] || !c[1] || c[0] === c[1])
        return say2("Pilih dua kelas yang berlainan.");
      $("tanya").hidden = true;
      $("cakap").value = "";
      say2("");
      addRule({ ...u, cls: c });
      draw();
    };
  };
  const hear = (text) => {
    $("tanya").hidden = true;
    const classes = allClasses(),
      bad = [];
    let ask = null,
      names = "";
    for (const t of window.Arahan.split(text)) {
      const u = window.Arahan.read(t, {
        classes,
        find: (w) => {
          const r = who(w);
          return r.guess && w.length > 1 ? { l: [] } : r;
        },
        exact: (w) =>
          people
            .filter((p) => !p.post && words(bare(p.name)).join() === w)
            .map((p) => p.id),
        isAway: (i) => out.away.has(i),
        isPart: (i) => out.got.some((g) => g.i === i && g.part),
      });
      const un = u.unsure[0];
      delete u.unsure;
      if (un)
        bad.push(
          `"${un.word}" boleh jadi ${un.l
            .slice(0, 3)
            .map((i) => byId[i].name)
            .join(" atau ")}. Sebut nama yang lebih penuh.`,
        );
      else if (!u.kind)
        bad.push(
          `Saya tak faham "${t}". Contoh: gabung kelas 3 INV dengan 3 ENG P4.`,
        );
      else if (u.kind === "cuti") {
        // said again about someone on the list: the new words count
        const old = new Set(
          out.got.filter((g) => u.who.includes(g.i)).map((g) => g.n),
        );
        st.text = st.text
          .split("\n")
          .map((x, n) => (old.has(n) ? null : x))
          .filter((x) => x !== null)
          .join("\n");
        names += "\n" + t;
      } else if (u.kind === "gabung" && u.cls.length < 2) ask = u;
      else if (
        u.kind === "beri" &&
        !u.cls.length &&
        !u.who.some((i) => out.away.has(i))
      )
        bad.push(
          `Sebut kelas atau nama yang tidak hadir untuk ${u.who.map((i) => byId[i].name).join(", ")}.`,
        );
      else addRule(u);
    }
    if (names) st.text = (st.text.trimEnd() + names).trimStart();
    $("cakap").value = bad.length || ask ? text : "";
    say2(bad.join(" "));
    if (ask) need2(ask);
    fields();
    draw();
  };

  // ---- Find stand-ins ----
  const solve = () => {
    const { got, odd } = readList(),
      day = weekday(date);
    const none = {
      got,
      odd,
      cls: [],
      dut: [],
      load: {},
      nk: {},
      away: new Set(),
    };
    if (day < 0 || day > 4)
      return { ...none, off: "Pilih tarikh Isnin hingga Jumaat." };
    if (cuti[date]) return { ...none, off: `Cuti sekolah: ${cuti[date]}.` };
    const lessons = guru.rows.filter((q) => q.hari === J.DAYS[day]),
      duties = Turns.weekly(weekly, plan, cuti, Turns.weekOf(date))
        .filter(
          (s) =>
            s.day === J.DAYS[day] &&
            (s.categoryId !== "arrival" || s.date === date),
        )
        .map((s) => ({ ...s, t: span(s.time) }))
        .filter((s) => s.t[0] !== null && s.t[1]);
    const part = Object.fromEntries(got.map((g) => [g.i, g.part])),
      away = new Set(got.map((g) => g.i));
    const at = (p) => Object.keys(label).filter((m) => +label[m] === p)[0];
    const gone = (i, t) => {
      if (!away.has(i)) return false;
      const p = part[i];
      if (!p) return true;
      if (p.t) return cross(p.t, t);
      const a = at(p[0]),
        z = at(p[1]),
        end = z && guru.rows.find((q) => q.mula === +z);
      return !a || !end || cross([+a, end.tamat], t);
    };
    const busy = {},
      nk = {},
      load = {},
      past = {};
    people.forEach(({ id }) => {
      const mine = lessons.filter((q) => q.who === id);
      nk[id] = mine.length;
      busy[id] = [
        ...mine.map((q) => [q.mula, q.tamat]),
        ...duties.filter((s) => s.teacherIds.includes(id)).map((s) => s.t),
        ...(date < today()
          ? []
          : J.shut(blocks, guru.rows, id, J.DAYS[weekday(date)])),
      ];
    });
    // among equals, whoever stood in least over the last 60 days
    guru.relief.forEach((g) => {
      if (g.tarikh !== date) past[g.in] = (past[g.in] || 0) + 1;
    });
    subs.forEach((g) => {
      if (g.date !== date) past[g.in] = (past[g.in] || 0) + 1;
    });
    // told not to be given anything, for the day or for a while
    st.rules
      .filter((u) => u.kind === "sibuk")
      .forEach((u) => u.who.forEach((i) => busy[i] && busy[i].push(spanOf(u))));
    const byName = (a, b) => byId[a.i].full.localeCompare(byId[b.i].full);
    const cls = got
      .flatMap((g) =>
        lessons
          .filter((q) => q.who === g.i && gone(g.i, [q.mula, q.tamat]))
          .map((q) => ({
            i: g.i,
            p: label[q.mula],
            sub: q.subjek,
            kls: q.kelas,
            t: [q.mula, q.tamat],
            k: `k|${g.i}|${q.mula}`,
            co: lessons
              .filter(
                (o) =>
                  o.who !== g.i &&
                  o.mula === q.mula &&
                  o.subjek === q.subjek &&
                  o.kelas === q.kelas &&
                  !gone(o.who, [q.mula, q.tamat]),
              )
              .map((o) => o.who),
          })),
      )
      .sort((a, b) => byName(a, b) || a.t[0] - b.t[0]);
    const strict = (site.settings.peraturan_lelaki || "ya") === "ya";
    const dut = got
      .flatMap((g) =>
        duties
          .filter((s) => s.teacherIds.includes(g.i) && gone(g.i, s.t))
          .map((s) => {
            const lv = String(s.level || "").split(" · ")[0];
            return {
              i: g.i,
              slot: s.id,
              t: s.t,
              duty: DUTY[s.categoryId],
              place:
                s.location +
                (lv && lv.toUpperCase() !== s.location.toUpperCase()
                  ? ` (${lv})`
                  : ""),
              men:
                /\bpusing:L/.test(s.group || "") ||
                (strict &&
                  /name\s*taker/i.test(
                    [s.level, s.location, s.group].join(" "),
                  )),
              // Friday, when the men are at prayers
              women: /\bpusing:\d/.test(s.group || ""),
              k: `d|${s.id}|${g.i}`,
            };
          }),
      )
      .sort((a, b) => byName(a, b) || a.t[0] - b.t[0]);
    // Marked for good as never given relief. A day that is over keeps what was done.
    const past_ = date < today(),
      never = {
        k: new Set(past_ ? [] : [...marked.k, ...lama]),
        d: new Set(past_ ? [] : [...marked.d, ...lama]),
      };
    const free = (r) =>
      people
        .filter(
          (p) =>
            !never[r.duty ? "d" : "k"].has(p.id) &&
            !gone(p.id, r.t) &&
            !p.post &&
            !(r.duty && p.out) &&
            !(r.men && !p.man) &&
            !(r.women && p.man) &&
            !(r.duty ? st.noD : st.noK).includes(p.id) &&
            !busy[p.id].some((b) => cross(b, r.t)),
        )
        .map((p) => p.id);
    const all = [...cls, ...dut];
    // chosen by hand
    for (const r of all) {
      const v = st.pick[r.k];
      if (v === undefined) continue;
      if (!byId[v]) r.v = v;
      else if (free(r).includes(v)) {
        r.v = v;
        busy[v].push(r.t);
        load[v] = (load[v] || 0) + 1;
      }
    }
    const effect = obey({
      lessons,
      cls,
      dut,
      free,
      gone,
      away,
      part,
      busy,
      load,
    });
    // STEM has two teachers: with one there, nobody is needed; with both away, one stand-in is enough
    for (const r of cls)
      if (r.v === undefined && /^stem$/i.test(r.sub)) {
        const pair = cls.filter(
          (o) =>
            o !== r && o.t[0] === r.t[0] && o.kls === r.kls && o.sub === r.sub,
        );
        if (
          r.co.length ||
          pair.some((o) => (o.v !== undefined && o.v !== NO) || o.lead)
        )
          r.v = NO;
        else if (pair.length) r.lead = true;
      }
    // Fewest classes of their own that day come first. Nobody gets a second before all who can have one,
    // nor a third before a second.
    const auto = all.filter((r) => r.v === undefined);
    window.Agih.share({
      rows: auto.map((r) => ({ t: r.t, can: free(r) })),
      load,
      rank: (i) => [nk[i], past[i] || 0],
    }).forEach((i, n) => {
      auto[n].v = i;
      if (i) load[i] = (load[i] || 0) + 1;
    });
    auto.forEach((r) => r.v !== "" && busy[r.v].push(r.t));
    for (const r of all) {
      const b = byId[r.v] && busy[r.v];
      if (b) b.splice(b.indexOf(r.t), 1);
      r.opt = free(r).sort(
        (x, y) =>
          (load[x] || 0) - (load[y] || 0) ||
          nk[x] - nk[y] ||
          byId[x].name.localeCompare(byId[y].name),
      );
      if (b) b.push(r.t);
    }
    // Whoever has more than one, and why: nobody without one is free at those times, or it was chosen or saved before
    const more = people
      .filter((p) => (load[p.id] || 0) > 1)
      .map((p) => {
        const own = all.filter((r) => r.v === p.id);
        return {
          i: p.id,
          n: load[p.id],
          at: own.map((r) => r.t[0]).sort((a, b) => a - b),
          fixed: own.some((r) =>
            r.opt.some((i) => (load[i] || 0) < load[p.id] - 1),
          ),
        };
      });
    return { got, odd, cls, dut, load, nk, away, effect, more };
  };

  // ---- Draw ----
  const title = () => {
    const [y, m, d] = date.split("-").map(Number);
    return `${J.DAYS[weekday(date)]} ${d}. ${MONTH[m - 1]} ${y}`;
  };
  const awayNames = () => {
    const l = out.got.map(
      (g) => byId[g.i].full + (g.part ? ` (${partOf(g)})` : ""),
    );
    return l.length > 1
      ? l.slice(0, -1).join(", ") + " and " + l.at(-1)
      : l[0] || "";
  };
  // The absent go by their name in the timetable, whoever stands in by the name they are called by
  const shown = (r) => (byId[r.v] ? byId[r.v].name : r.v);
  const choice = (r) => {
    const o = (v, t, on) =>
      `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(t)}</option>`;
    return `<select data-k="${esc(r.k)}" aria-label="Pengganti ${esc(byId[r.i].name)} ${r.duty || "P" + r.p}" class="${r.v === "" ? "no" : byId[r.v] ? "" : "x"} ${r.k in st.pick ? "by" : ""}">${o("", "Belum ada pengganti", r.v === "")}${(r.duty
      ? []
      : [...(/^stem$/i.test(r.sub) ? [NO] : []), "Cancelled", "Combine"]
    )
      .map((v) => o(v, v, r.v === v))
      .join("")}${r.opt
      .map((i) =>
        o(
          i,
          byId[i].name +
            (r.v === i
              ? ""
              : ` (${out.load[i] || 0} relief, ${out.nk[i]} kelas)`),
          r.v === i,
        ),
      )
      .join("")}</select>`;
  };
  const sheet = (rows, duty) => {
    const cols = duty ? [18, 14, 11, 20, 37] : [16, 7, 9, 13, 42, 13],
      heads = duty
        ? ["Absent", "Time", "Duty", "Place", "Substitutes"]
        : ["Absent", "Lesson", "Subject", "Class", "Substitutes", "Note"];
    const cells = (r) =>
      duty
        ? `<td>${J.show(r.t[0])} - ${J.show(r.t[1])}</td><td>${r.duty}</td><td>${esc(r.place)}${r.men ? "<small>lelaki sahaja</small>" : r.women ? "<small>perempuan sahaja</small>" : ""}</td><td class="sub">${choice(r)}</td>`
        : `<td class="n">${esc(r.p)}<small>${J.show(r.t[0])}</small></td><td>${esc(r.sub)}</td><td>${esc(r.kls)}${r.co.length ? `<small>bersama ${r.co.map((c) => esc(byId[c].name)).join(", ")}</small>` : ""}</td><td class="sub">${choice(r)}</td><td class="nota"><input data-n="${esc(r.k)}" aria-label="Nota" placeholder="Nota" value="${esc(noteOf(r))}"></td>`;
    return `<table class="${duty ? "duty" : ""}"><colgroup>${cols.map((w) => `<col style="width:${w}%">`).join("")}</colgroup><thead><tr>${heads.map((x) => `<th>${x}</th>`).join("")}</tr></thead>${[
      ...new Set(rows.map((r) => r.i)),
    ]
      .map((i) => {
        const l = rows.filter((r) => r.i === i);
        return `<tbody>${l.map((r, n) => `<tr>${n ? "" : `<td class="who" rowspan="${l.length}">${esc(byId[i].full)}</td>`}${cells(r)}</tr>`).join("")}</tbody>`;
      })
      .join("")}</table>`;
  };
  const marks = () => {
    const same = result() === inSheet(date),
      any = out.got.length > 0;
    $("saved").hidden = same && !any;
    $("saved").className = same ? "ok" : "";
    $("saved").textContent = same ? "Sudah disimpan" : "Belum disimpan";
    // saved, but the TV does not have it yet: pressing again sends it there
    const tv = papan[date],
      behind =
        any &&
        date >= today() &&
        (!tv || (tv.dari === "app" && !sameBoard(boardOf(out), tv)));
    $("save").disabled = (same && !behind) || !!out.off;
  };
  // The whole day, half of it, or some hours
  const options = (l, now) =>
    l
      .map(
        ([v, t]) =>
          `<option value="${v}"${v === now ? " selected" : ""}>${t}</option>`,
      )
      .join("");
  const whenPick = (g, n) => {
    const M = window.Masa,
      k = M.kindOf(g.part);
    return (
      `<select data-w="${g.n}"${k ? ' class="separa"' : ""} aria-label="Bila ${n} tiada">${options(M.kinds(g.part), k)}</select>` +
      (k === "slip"
        ? [0, 1]
            .map(
              (e) =>
                `<select data-w="${g.n}" data-e="${e}" aria-label="${n} tiada ${e ? "hingga" : "dari"} pukul">${options(M.times(g.part.t[e]), g.part.t[e])}</select>`,
            )
            .join("")
        : "")
    );
  };
  const draw = () => {
    out = solve();
    const all = [...out.cls, ...out.dut],
      left = all.filter((r) => r.v === "").length,
      skip = out.cls.filter((r) => r.v === NO).length;
    $("chips").innerHTML = out.got
      .map((g) => {
        const y = dikira(g) === "Ya",
          n = esc(byId[g.i].name);
        return `<li data-c="${esc(g.i)}"><span>${n}${g.why ? `, ${esc(g.why)}` : ""}</span>${whenPick(g, n)}${g.part && g.part.t ? "" : `<button class="kira ${y ? "ya" : ""}" data-t="${esc(g.i)}" aria-label="${n}: ${y ? "dikira" : "tidak dikira"}. Tekan untuk tukar.">${y ? "Dikira" : "Tidak dikira"}</button>`}<button data-x="${g.n}" aria-label="Buang ${n}">×</button></li>`;
      })
      .join("");
    $("arahan").innerHTML = st.rules
      .map((u, n) => {
        const e = (out.effect || [])[n] || { n: 0 };
        return `<li class="${u.kind === "sibuk" || e.n ? "" : "tiada"}"><span>${esc(inWords(u))}<small>${
          u.kind === "sibuk"
            ? "Tidak akan dipilih"
            : e.n
              ? `${e.n} kelas atau duty ikut arahan ini`
              : ""
        }${e.why ? `${e.n ? ". " : ""}${esc(e.why)}` : u.kind === "sibuk" || e.n ? "" : "Tiada kelas yang perlu relief kena dengan arahan ini"}</small></span><button data-r="${n}" aria-label="Buang arahan: ${esc(inWords(u))}">×</button></li>`;
      })
      .join("");
    $("baca").innerHTML = out.got
      .filter((g) => g.said || g.ask)
      .map(
        (g) =>
          `<li>${g.said ? `"${esc(g.said)}" saya baca sebagai <b>${esc(byId[g.i].name)}</b>.` : ""}${g.ask ? ` <b>${esc(byId[g.i].name)}</b>: ${window.Masa.ASK[g.ask]}` : ""}</li>`,
      )
      .join("");
    $("odd").innerHTML = out.odd
      .map(
        (o) =>
          `<div class="warn">${
            o.l.length
              ? `"${esc(o.line)}" ini siapa?<br>` +
                o.l
                  .map(
                    (i) =>
                      `<button data-n="${o.n}" data-i="${esc(i)}">${esc(byId[i].name)}</button>`,
                  )
                  .join("")
              : `"${esc(o.line)}" tiada dalam senarai cikgu.`
          }</div>`,
      )
      .join("");
    $("sum").textContent = out.off
      ? out.off
      : all.length
        ? `${HARI[weekday(date)]}: ${out.cls.length - skip} kelas dan ${out.dut.length} duty perlu diganti` +
          (skip ? `, ${skip} kelas STEM tak perlu` : "") +
          (left ? `, ${left} belum ada pengganti` : ", semua sudah disusun")
        : out.got.length
          ? "Tiada kelas atau duty yang perlu diganti"
          : "Belum ada yang tidak hadir";
    $("lihatpdf").disabled =
      $("pdf").disabled =
      $("redo").disabled =
        !all.length;
    $("wa").disabled = $("praWa").disabled = !all.some(filled);
    $("paper").innerHTML = out.off
      ? `<p class="empty">${esc(out.off)}</p>`
      : (guru.rows.length ? "" : "") +
        (!out.got.length
          ? '<p class="empty">Taip nama cikgu yang tidak hadir. Jadual relief akan keluar di sini.</p>'
          : `<h3>Substitution</h3><p class="d">${title()}</p><p class="a">Unfortunately, following teachers will not teach today:<br><b>${esc(awayNames())}</b></p>${out.cls.length ? sheet(out.cls) : ""}${out.dut.length ? "<h4>Duty</h4>" + sheet(out.dut, true) : ""}`);
    const has = new Set(guru.rows.map((q) => q.who)),
      noTable = (i) => has.size > 0 && !has.has(i);
    const no = (i) => {
        const k = st.noK.includes(i) || marked.k.has(i),
          d = st.noD.includes(i) || marked.d.has(i);
        return k && (d || byId[i].out)
          ? "tidak diberi"
          : k
            ? "duty sahaja"
            : d
              ? "kelas sahaja"
              : "";
      },
      nx = new Set([...st.noK, ...st.noD]).size;
    $("cnt").textContent = nx ? nx + " cikgu" : "";
    $("after").hidden = !all.length;
    // Without a timetable there are only duties here, which must not pass for the whole list
    const wait = !guru.rows.length,
      blank = wait ? [] : out.got.filter((g) => noTable(g.i));
    $("tiadaJ").hidden = out.off || (!wait && !blank.length);
    $("tiadaJ").innerHTML = wait
      ? `<b>Kelas belum masuk. Relief ini hanya ada duty.</b><p>${
          up && !up.again
            ? "Jadual cikgu yang Sir pilih BELUM disimpan."
            : "Jadual cikgu belum ada dalam Google Sheet, jadi sistem tak tahu kelas mereka."
        }</p><button type="button" class="go">Buka Jadual cikgu</button>`
      : `<b>Tiada dalam jadual cikgu: ${esc(blank.map((g) => byId[g.i].name).join(", "))}</b><p>Kelas mereka, kalau ada, tidak keluar di sini.</p><button type="button">Semak padanan nama</button>`;
    const more = out.more || [];
    $("lebih").hidden = !more.length;
    $("lebih").innerHTML = more.length
      ? `<b>${more.length} cikgu dapat lebih daripada satu relief</b><ul>${more
          .map(
            (m) =>
              `<li>${esc(byId[m.i].name)} dapat ${m.n} (${m.at.map(J.show).join(", ")}): ${
                m.fixed
                  ? "sudah dipilih atau disimpan sebelum ini, walaupun ada cikgu lain yang lapang"
                  : `semua cikgu lain yang lapang waktu itu sudah dapat ${m.n - 1}`
              }</li>`,
          )
          .join(
            "",
          )}</ul>${more.some((m) => m.fixed) ? "<p>Tekan Susun semula untuk agih semula dari mula.</p>" : ""}`
      : "";
    $("fair").innerHTML = people
      .filter(
        (p) =>
          (!out.away.has(p.id) ||
            out.got.some((g) => g.i === p.id && g.part)) &&
          !lama.has(p.id) &&
          !p.post,
      )
      .sort((a, b) => out.nk[a.id] - out.nk[b.id])
      .map(
        (p) =>
          `<tr><td>${esc(p.name)}${no(p.id) ? `<small>${no(p.id)}</small>` : ""}${noTable(p.id) ? "<small>belum ada jadual</small>" : ""}</td><td>${out.nk[p.id]}</td><td><b class="r${out.load[p.id] || 0}">${out.load[p.id] || 0}</b></td></tr>`,
      )
      .join("");
    marks();
    keep();
  };
  const list = () => {
    const q = $("find").value.toLowerCase();
    $("list").innerHTML = people
      .filter(
        (p) =>
          !p.post &&
          !lama.has(p.id) &&
          (p.name + " " + p.full).toLowerCase().includes(q),
      )
      .map(
        (p) =>
          `<div><span>${esc(p.name)}${p.full === p.name ? "" : `<small>${esc(p.full)}</small>`}</span>${[
            ["noK", "kelas"],
            ["noD", "duty"],
          ]
            .map(([k, w]) =>
              k === "noD" && p.out
                ? "<label></label>"
                : marked[k === "noK" ? "k" : "d"].has(p.id)
                  ? '<small class="kekal">Setiap hari</small>'
                  : `<label><input type="checkbox" data-w="${k}" data-i="${esc(p.id)}" aria-label="Jangan bagi ${w} kepada ${esc(p.name)}"${st[k].includes(p.id) ? " checked" : ""}></label>`,
            )
            .join("")}</div>`,
      )
      .join("");
  };
  const fields = () => {
    $("date").value = date;
    $("names").value = st.text;
  };
  const setText = (t) => {
    st.text = t;
    fields();
    draw();
  };
  let hush;
  const say = (t, bad) => {
    $("say").textContent = t;
    $("say").style.color = bad ? "var(--bad)" : "";
    clearTimeout(hush);
    if (!bad) hush = setTimeout(() => ($("say").textContent = ""), 7000);
  };
  const work = async (b, f) => {
    if (b.classList.contains("tunggu")) return;
    b.classList.add("tunggu");
    try {
      await f();
    } finally {
      b.classList.remove("tunggu");
    }
  };

  // ---- Out: WhatsApp text and PDF ----
  const message = () => {
    if (!out || out.off) return "";
    const [, m, d] = date.split("-").map(Number),
      l = [];
    for (const r of [...out.cls, ...out.dut].sort((a, b) => a.t[0] - b.t[0])) {
      if (!filled(r)) continue;
      const w = byId[r.v] ? byId[r.v].name : r.v,
        place = r.duty ? `${r.duty} ${r.place}` : r.kls,
        note = r.duty ? "" : noteOf(r),
        p = l.find(
          (o) =>
            o.w === w && o.place === place && o.b === r.t[0] && o.note === note,
        );
      if (p) p.b = r.t[1];
      else l.push({ w, place, note, a: r.t[0], b: r.t[1] });
    }
    return (
      `*RELIEF ${HARI[weekday(date)].toUpperCase()} (${d}/${m})*\n\n` +
      l
        .map(
          (o) =>
            `*${o.w}*: ${J.show(o.a)}-${J.show(o.b)}, ${o.place}${o.note ? ` (${o.note})` : ""}`,
        )
        .join("\n")
    );
  };
  const makePdf = () => {
    const doc = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true }),
      W = 210,
      X0 = 8,
      X1 = 202,
      H = 13.5;
    let y = 0;
    const put = (s, x, at, size, bold, w) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      const l = w ? doc.splitTextToSize(String(s), w) : [String(s)];
      doc.text(l, x, at - ((l.length - 1) * size * 0.4) / 2, {
        align: "center",
        baseline: "middle",
        lineHeightFactor: 1.13,
      });
    };
    put("Substitution", W / 2, 14, 17, true);
    put(title(), W / 2, 21, 12.5);
    put(
      "Unfortunately, following teachers will not teach today:",
      W / 2,
      27,
      10,
    );
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    const names = doc.splitTextToSize(awayNames(), 190);
    doc.text(names, W / 2, 32.5, { align: "center" });
    y = 34 + names.length * 3.8;
    const table = (rows, heads, cols, cells) => {
      const mid = (i) => (cols[i] + cols[i + 1]) / 2,
        wide = (i) => cols[i + 1] - cols[i] - 3;
      const head = () => {
        heads.forEach((s, i) => put(s, mid(i), y + 3, 9, true));
        y += 6.5;
        doc.setLineWidth(0.35);
        doc.line(X0, y, X1, y);
      };
      const next = () => {
        doc.addPage();
        y = 12;
        head();
      };
      head();
      for (const i of new Set(rows.map((r) => r.i))) {
        let l = rows.filter((r) => r.i === i);
        while (l.length) {
          const n = Math.min(l.length, Math.floor((278 - y) / H));
          if (n < 1 || (n < 2 && l.length > 1)) {
            next();
            continue;
          }
          const top = y;
          l.slice(0, n).forEach((r, j) => {
            cells(r).forEach(
              (c, q) =>
                c !== "" &&
                put(c, mid(q + 1), y + H / 2, 11.5, false, wide(q + 1)),
            );
            y += H;
            doc.setLineWidth(j === n - 1 ? 0.35 : 0.2);
            doc.line(j === n - 1 ? X0 : cols[1], y, X1, y);
          });
          put(byId[i].full, mid(0), (top + y) / 2, 11.5, false, wide(0));
          l = l.slice(n);
        }
      }
    };
    if (out.cls.length)
      table(
        out.cls,
        ["Absent", "Lesson", "Subject", "Class", "Substitutes", "Note"],
        [8, 48, 60, 84, 112, 170, 202],
        (r) => [r.p, r.sub, r.kls, shown(r), noteOf(r)],
      );
    if (out.dut.length) {
      if (y > 235) {
        doc.addPage();
        y = 5;
      }
      y += 9;
      if (out.cls.length) put("Duty", W / 2, y, 14, true);
      y += 6;
      table(
        out.dut,
        ["Absent", "Time", "Duty", "Place", "Substitutes"],
        [8, 48, 76, 100, 156, 202],
        (r) => [
          `${J.show(r.t[0])} - ${J.show(r.t[1])}`,
          r.duty,
          r.place,
          shown(r),
        ],
      );
    }
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      doc.setLineWidth(0.3);
      doc.line(X0, 286, X1, 286);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text("Relief Class, Sekolah Tinta", X0, 290);
      doc.text(`${p} / ${n}`, X1, 290, { align: "right" });
    }
    return doc;
  };
  const pdfFile = () => {
    const [y, m, d] = date.split("-").map(Number);
    return new File([makePdf().output("blob")], `Relief ${d}-${m}-${y}.pdf`, {
      type: "application/pdf",
    });
  };
  const download = (file) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  // A list with duties only leaves the page when that is what was meant
  const dutyOnly = () =>
    !guru.rows.length &&
    !confirm(
      "Kelas TIADA dalam PDF ini. Hanya duty, sebab jadual cikgu belum disimpan.\n\nTeruskan juga?",
    );
  $("tiadaJ").onclick = (e) => {
    if (!e.target.closest("button")) return;
    show("jadual");
    scrollTo(0, 0);
    if (guru.rows.length) $("semak").click();
  };
  $("pdf").onclick = () => {
    if (dutyOnly()) return;
    download(pdfFile());
    say("PDF sudah disimpan. Cari dalam Downloads.");
  };
  // The version that is really running: the number in this file's own address
  $("versi").textContent = (/\?v=(V[\d.]+)/.exec(HERE) || ["", ""])[1].replace(
    /^V/,
    " · V",
  );
  // Preview: the pages of the very same PDF drawn on the screen. Nothing is downloaded or saved.
  const pdfLib = async () => {
    const lib = await import("../pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "../pdf.worker.min.mjs",
      HERE,
    ).href;
    return lib;
  };
  let after = "pdf", // the button that saves what is being looked at
    saveAs = "", // the name of a file that is saved just as it is shown
    bytesNow = null,
    stopPeek = () => {};
  let peek = 0; // a page still being drawn when the preview was closed or opened again is dropped
  const preview = async (make, { note = "", jadual, save } = {}) => {
    const me = ++peek,
      box = $("praM");
    $("praWa").hidden = !!jadual;
    $("praPdf").textContent = jadual ? "Muat turun PDF" : "Simpan PDF";
    after = jadual ? "turunB" : "pdf";
    saveAs = save || "";
    bytesNow = null;
    box.replaceChildren();
    box.classList.remove("besar");
    $("praS").textContent = "Sedang buka…";
    $("pra").showModal();
    $("praIsi").scrollTo(0, 0);
    try {
      const data = await make();
      if (me === peek && save) bytesNow = data.slice();
      const lib = await pdfLib(),
        task = lib.getDocument({ data }),
        doc = await task.promise;
      if (me !== peek) return void task.destroy();
      const draw1 = async (c) => {
        const page = await doc.getPage(+c.dataset.n),
          v = page.getViewport({
            // sharp also when enlarged
            scale: 1700 / page.getViewport({ scale: 1 }).width,
          });
        if (me !== peek || !c.near) return;
        c.width = v.width;
        c.height = v.height;
        await page.render({ canvasContext: c.getContext("2d"), viewport: v })
          .promise;
      };
      // Only the pages near the screen are drawn: a whole school's timetables would fill a phone's memory
      const look = new IntersectionObserver(
        (l) =>
          l.forEach(({ target: c, isIntersecting: near }) => {
            if (near === !!c.near) return;
            c.near = near;
            if (!near) c.width = c.height = 1;
            else
              c.busy = (c.busy || Promise.resolve())
                .then(() => draw1(c))
                .catch((e) => me === peek && console.error(e));
          }),
        { root: $("praIsi"), rootMargin: "120% 0px" },
      );
      stopPeek = () => {
        look.disconnect();
        task.destroy();
      };
      const { width, height } = (await doc.getPage(1)).getViewport({
        scale: 1,
      });
      if (me !== peek) return;
      for (let n = 1; n <= doc.numPages; n++) {
        const c = document.createElement("canvas");
        c.dataset.n = n;
        c.style.aspectRatio = width + "/" + height;
        c.width = c.height = 1;
        c.setAttribute("role", "img");
        c.setAttribute("aria-label", `Muka ${n} daripada ${doc.numPages}`);
        box.append(c);
        look.observe(c);
      }
      $("praS").textContent =
        note ||
        (doc.numPages > 1 ? doc.numPages + " muka. " : "") +
          "Tekan pada kertas untuk besarkan.";
    } catch (e) {
      console.error(e);
      if (me === peek)
        $("praS").textContent =
          "Preview tak dapat dibuka. Semak internet, kemudian cuba lagi.";
    }
  };
  $("lihatpdf").onclick = () =>
    preview(() => makePdf().output("arraybuffer"), {
      note: guru.rows.length
        ? ""
        : "Kelas TIADA di sini, hanya duty, sebab jadual cikgu belum disimpan.",
    });
  $("praX").onclick = () => $("pra").close();
  $("pra").onclose = () => {
    peek++;
    stopPeek();
    stopPeek = () => {};
    $("praM").replaceChildren();
  };
  // Tap the paper: larger, keeping the tapped spot under the finger; tap again: whole page
  $("praM").onclick = (e) => {
    const c = e.target.closest("canvas"),
      view = $("praIsi");
    if (!c) return;
    const a = c.getBoundingClientRect(),
      x = (e.clientX - a.left) / a.width,
      y = (e.clientY - a.top) / a.height;
    $("praM").classList.toggle("besar");
    const b = c.getBoundingClientRect();
    view.scrollBy(
      b.left + x * b.width - e.clientX,
      b.top + y * b.height - e.clientY,
    );
  };
  for (const [from, to] of [
    ["praPdf", () => after],
    ["praWa", () => "wa"],
  ])
    $(from).onclick = () => {
      if (from === "praPdf" && saveAs) {
        if (bytesNow)
          download(new File([bytesNow], saveAs, { type: "application/pdf" }));
        return;
      }
      $("pra").close();
      $(to()).click();
    };
  // A web page cannot put a file into WhatsApp by itself: the phone's share sheet does it, and WhatsApp is picked there.
  // Where files cannot be shared, the PDF is downloaded and WhatsApp opens with the text.
  $("wa").onclick = async () => {
    if (dutyOnly()) return;
    const file = pdfFile();
    if (navigator.canShare && navigator.canShare({ files: [file] }))
      try {
        return void (await navigator.share({ files: [file] }));
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    download(file);
    window.open(
      "https://wa.me/?text=" + encodeURIComponent(message()),
      "_blank",
      "noopener",
    );
    say("PDF sudah disimpan. Lampirkan dalam chat WhatsApp yang terbuka.");
  };

  // ---- Save: leave, class relief, and the duties, which every teacher then sees on the duty site ----
  const canon = (d) =>
    JSON.stringify(
      [d.teachers, d.slots.filter((s) => !isExtra(s)), d.settings],
      (k, o) =>
        o && typeof o === "object" && !Array.isArray(o)
          ? Object.fromEntries(
              Object.keys(o)
                .sort()
                .filter(
                  (q) =>
                    o[q] !== "" && o[q] != null && o[q] !== false && o[q] !== 0,
                )
                .map((q) => [q, o[q]]),
            )
          : o,
    );
  // Publish the roster with other extra rows; `change` takes the live roster and gives all its rows
  const publish = async (change, set = (s) => s) => {
    const [live, { draf }] = await Promise.all([call(), post("draf")]);
    const { teachers, settings, masa } = live.state;
    const same = draf && canon(draf) === canon(live.state);
    const next = await post("terbit", {
      data: {
        teachers,
        slots: change(live.state),
        settings: set(settings),
        masa,
      },
    });
    // work on the roster that is not published yet is put back
    if (draf && !same)
      await post("simpanDraf", {
        data: { ...draf, settings: set(draf.settings) },
      });
    takeSite(next);
  };
  // The TV board of one day: a board to show, null to take it away. Past days go, so that the roster stays small.
  const withBoard = (slots, d, board) => [
    ...slots.filter((s) => {
      const on = String(s.id).startsWith(window.Papan.ID)
        ? s.id.split("|")[2]
        : "";
      return !on || (on >= today() && on !== d);
    }),
    ...(board
      ? [
          {
            id: window.Papan.ID + d,
            categoryId: "arrival",
            day: J.DAYS[weekday(d)] || "Monday", // the Sheet keeps school days only; the date is in the ID
            time: "",
            location: "Papan relief TV",
            level: "",
            teacherIds: [],
            date: d,
            group: window.Papan.pack(board),
          },
        ]
      : []),
  ];
  const saveDuties = (d, want, board) =>
    publish(({ teachers, slots }) => {
      const mine = (s) => {
        const [, slot, on] = s.id.split("|");
        return (
          isExtra(s) && on === d && !["giliran", "cuti", "papan"].includes(slot)
        );
      };
      const rows = want.flatMap((g) => {
        const b = slots.find((s) => s.id === g.slotId),
          o = teachers.find((t) => t.id === g.out);
        if (!b) return [];
        const kind = KIND.exec(b.group || "");
        return {
          id: ["ganti", g.slotId, d, g.out].join("|"),
          categoryId: b.categoryId,
          day: b.day,
          time: b.time,
          location: b.location,
          level: b.level,
          teacherIds: [g.in],
          need: 1,
          date: d,
          group: `Ganti ${o ? o.name : ""}${kind ? " jenis:" + kind[1] : ""}`,
        };
      });
      const all = [...slots.filter((s) => !mine(s)), ...rows];
      return board === undefined ? all : withBoard(all, d, board);
    });
  // What the TV shows for the day on screen: pupils need their class and who comes in, never who is away.
  const boardOf = (now) => ({
    dari: "app",
    masa: new Date().toISOString(),
    kelas: now.cls
      .filter((r) => r.v !== NO)
      .map((r) => ({
        waktu: r.p,
        mula: J.hhmm(r.t[0]),
        tamat: J.hhmm(r.t[1]),
        subjek: r.sub,
        kelas: r.kls,
        ganti: MARK[r.v] || shown(r),
        nota: noteOf(r),
      })),
  });
  const sameBoard = (a, b) => {
    const t = (x) => x && window.Papan.pack({ ...x, masa: "" });
    return t(a) === t(b);
  };
  const save = async () => {
    const d = date,
      now = out,
      gone = (l, key, kept) =>
        l.filter((g) => g.tarikh === d && !kept.has(key(g))).map(key);
    const leave = now.got.map((g) => ({
        tarikh: d,
        id: g.i,
        nama: byId[g.i].name,
        sebab: g.why,
        waktu: partOf(g),
        dikira: dikira(g),
      })),
      relief = now.cls.filter(filled).map((r) => ({
        tarikh: d,
        waktu: r.p,
        mula: J.hhmm(r.t[0]),
        tamat: J.hhmm(r.t[1]),
        out: r.i,
        outNama: byId[r.i].name,
        subjek: r.sub,
        kelas: r.kls,
        in: MARK[r.v] || r.v,
        inNama: byId[r.v] ? byId[r.v].name : r.v,
        nota: noteOf(r),
      })),
      duty = now.dut
        .filter(filled)
        .map((r) => ({ slotId: r.slot, out: r.i, in: r.v }));
    const same = (l) =>
      JSON.stringify(l.map((g) => [g.slotId, g.out, g.in].join("|")).sort());
    // with nobody away, a board that came from a PDF stays
    const board = now.got.length
        ? boardOf(now)
        : papan[d] && papan[d].dari === "app"
          ? null
          : undefined,
      onTv = d >= today() && board !== undefined;
    if (same(duty) !== same(subs.filter((g) => g.date === d)))
      await saveDuties(d, duty, onTv ? board : undefined);
    const ck = (g) => g.tarikh + "|" + g.id,
      rk = (g) =>
        [
          g.tarikh,
          typeof g.mula === "number" ? J.hhmm(g.mula) : g.mula,
          g.out,
        ].join("|");
    takeGuru(
      await post("simpanCuti", {
        tambah: leave,
        buang: gone(guru.cuti, ck, new Set(leave.map(ck))),
      }),
    );
    takeGuru(
      await post("simpanRelief", {
        tambah: relief,
        buang: gone(guru.relief, rk, new Set(relief.map(rk))),
      }),
    );
    let tv = "";
    if (onTv) {
      try {
        if (!sameBoard(board, papan[d]))
          await publish((l) => withBoard(l.slots, d, board));
        tv = " Papan TV dikemas kini dalam satu minit.";
      } catch {
        tv = " Papan TV belum dikemas kini. Tekan Simpan relief sekali lagi.";
      }
      boards();
    }
    // what is in the Sheet now is what was chosen, so it stays even if a list changes later
    if (date === d) {
      [...now.cls, ...now.dut].filter(filled).forEach((r) => {
        st.pick[r.k] = r.v;
        if (r.nota) st.note[r.k] = noteOf(r);
      });
      draw();
    }
    say(
      (duty.length
        ? "Sudah disimpan. Duty yang diganti sudah nampak di website duty."
        : "Sudah disimpan.") + tv,
    );
  };
  $("save").onclick = (e) =>
    work(e.currentTarget, () => save().catch((x) => say(x.message, true)));

  // ---- Events ----
  const dateIn = (t) =>
    t.split("\n").map(window.Masa.dateIn).find(Boolean) || [];
  $("names").oninput = (e) => {
    const before = dateIn(st.text).join();
    const t = e.target.value,
      [d, m] = dateIn(t);
    // a date at the top of a pasted list moves the page to that day
    if (d && [d, m].join() !== before) {
      const near = [0, 1, -1]
        .map(
          (n) =>
            `${+today().slice(0, 4) + n}-${m.padStart(2, 0)}-${d.padStart(2, 0)}`,
        )
        .filter((x) => !isNaN(new Date(x)))
        .sort(
          (a, b) =>
            Math.abs(new Date(a) - new Date(today())) -
            Math.abs(new Date(b) - new Date(today())),
        )[0];
      if (near && near !== date) {
        open(near);
        st.pick = {};
        st.note = {};
        st.tick = {};
      }
      st.text = t;
      $("date").value = date;
      $("names").value = t;
      return draw();
    }
    st.text = t;
    draw();
  };
  $("date").onchange = (e) => e.target.value && open(e.target.value);
  $("add").onchange = (e) => {
    const p = byId[e.target.value];
    e.target.value = "";
    if (p) setText((st.text.trimEnd() + "\n" + p.name).trimStart());
  };
  $("chips").onchange = (e) => {
    const s = e.target,
      M = window.Masa,
      g = out.got.find((x) => x.n === +s.dataset.w);
    if (!g) return;
    const part = s.dataset.e
      ? M.move(g.part, +s.dataset.e, +s.value)
      : M.ofKind(s.value, g.part);
    const l = st.text.split("\n"),
      why = g.why.replace(/\b(half day|time ?slip|slip)\b[\s,-]*/gi, "").trim();
    l[g.n] =
      byId[g.i].name +
      (why ? ` - ${why}` : "") +
      (part ? ` (${M.say(part)})` : "");
    setText(l.join("\n"));
  };
  $("chips").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.t) {
      st.tick[b.dataset.t] = !b.classList.contains("ya");
      return draw();
    }
    setText(
      st.text
        .split("\n")
        .filter((_, n) => n !== +b.dataset.x)
        .join("\n"),
    );
  };
  $("odd").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const l = st.text.split("\n"),
      cut = WHY.exec(l[b.dataset.n].replace(/^\s*(\d+\s*[.)]|[-•])\s*/, ""));
    l[b.dataset.n] =
      byId[b.dataset.i].name +
      (cut ? " " + cut.input.slice(cut.index).trim() : "");
    setText(l.join("\n"));
  };
  $("arah").onsubmit = (e) => {
    e.preventDefault();
    if ($("cakap").value.trim()) hear($("cakap").value);
  };
  $("arahan").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const u = st.rules[b.dataset.r];
    release(u);
    st.rules.splice(b.dataset.r, 1);
    draw();
  };
  const Mic = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Mic) {
    let on = null;
    $("mic").hidden = false;
    $("mic").onclick = () => {
      if (on) return on.stop();
      on = new Mic();
      on.lang = "ms-MY";
      on.interimResults = true;
      let last = "";
      on.onresult = (e) => {
        last = [...e.results].map((r) => r[0].transcript).join(" ");
        $("cakap").value = last;
      };
      on.onerror = (e) =>
        say2(
          e.error === "not-allowed"
            ? "Benarkan mikrofon untuk website ini, atau taip arahan."
            : e.error === "aborted"
              ? ""
              : "Suara tak dapat didengar. Cuba lagi, atau taip arahan.",
        );
      on.onend = () => {
        on = null;
        $("mic").classList.remove("dengar");
        $("mic").setAttribute("aria-label", "Cakap");
        if (last.trim()) hear(last);
      };
      say2("");
      $("mic").classList.add("dengar");
      $("mic").setAttribute("aria-label", "Berhenti mendengar");
      on.start();
    };
  }
  $("redo").onclick = () => {
    st.pick = {};
    draw();
    say("Semua pengganti sudah dipilih semula.");
  };
  $("find").oninput = list;
  $("list").onchange = (e) => {
    const { w, i } = e.target.dataset;
    st[w] = e.target.checked ? [...st[w], i] : st[w].filter((x) => x !== i);
    draw();
  };
  $("paper").onchange = (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    st.pick[k] = e.target.value;
    draw();
    const s = [...document.querySelectorAll("#paper select")].find(
      (x) => x.dataset.k === k,
    );
    if (s) s.focus({ preventScroll: true });
  };
  $("paper").oninput = (e) => {
    const k = e.target.dataset.n;
    if (!k) return;
    st.note[k] = e.target.value;
    marks();
    keep();
  };

  // ---- The newest timetable ----
  let up = null;
  // Which file these timetables came from, to be looked at just as it was uploaded
  const fileNow = (any) => {
    const f = (guru.file && guru.file.fail) || [],
      at = (t) => {
        const d = new Date(t),
          o = { timeZone: "Asia/Kuala_Lumpur" };
        return isNaN(d)
          ? ""
          : d.toLocaleDateString("en-GB", {
              ...o,
              day: "numeric",
              month: "numeric",
              year: "numeric",
            }) +
              // a day without a time
              (t.length > 10
                ? ", " +
                  d.toLocaleTimeString("ms-MY", {
                    ...o,
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "");
      },
      line = (q) =>
        [
          q.masa && "Dimuat naik " + at(q.masa),
          q.muka && q.muka + " cikgu",
          q.sebahagian && "ditambah kepada fail sebelumnya",
        ]
          .filter(Boolean)
          .join(" · ");
    $("failK").hidden = !any;
    $("failN").textContent = f.length
      ? f[0].nama
      : guru.file
        ? "Nama fail tidak direkod"
        : "Fail XML, tiada muka untuk dilihat";
    $("failT").textContent = f.length ? line(f[0]) : "";
    $("failP").hidden = !guru.file;
    $("failL").hidden = f.length < 2;
    $("failL").querySelector("ul").innerHTML = f
      .slice(1)
      .map(
        (q) => `<li><b>${esc(q.nama)}</b><small>${esc(line(q))}</small></li>`,
      )
      .join("");
  };
  $("failP").onclick = () =>
    preview(async () => (await guru.file.bytes()).slice(), {
      jadual: true,
      save: ((guru.file.fail || [])[0] || { nama: "Jadual cikgu.pdf" }).nama,
    });
  const jadual = () => {
    const names = new Set(guru.rows.map((q) => q.who));
    $("ada").textContent = names.size
      ? `Sekarang ada jadual ${names.size} cikgu, ${guru.rows.length} waktu kelas seminggu.`
      : "Belum ada jadual cikgu dalam Google Sheet.";
    fileNow(names.size);
    const pages = (guru.file && guru.file.pages) || {},
      none = people.filter((p) => !p.post && !names.has(p.id) && !pages[p.id]);
    $("semak").hidden = !names.size;
    $("tiada").hidden = !names.size || !none.length;
    $("tiada").textContent = lama.size
      ? `Tiada dalam jadual ini: ${none.map((p) => p.name).join(", ")}. Mereka tidak akan diberi relief. Nama mereka masih ada dalam senarai Duty Master.`
      : `Belum ada jadual: ${none.map((p) => p.name).join(", ")}. Sistem anggap mereka tiada kelas, jadi mereka didahulukan untuk relief.`;
    const was = $("siapa").value;
    $("siapa").innerHTML =
      '<option value="">Pilih nama cikgu</option>' +
      people
        .filter((p) => names.has(p.id))
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join("");
    $("siapa").value = names.has(was) ? was : "";
    $("turun").hidden = $("semuaK").hidden = !names.size;
    if (!$("semuaK").contains(document.activeElement)) everyList();
    $("blokK").hidden = !names.size;
    if (!$("blokK").contains(document.activeElement)) blockList();
    const had = $("turunS").value,
      all = inTable();
    $("turunS").innerHTML =
      `<option value="">Semua cikgu (${all.length})</option>` +
      all
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join("");
    $("turunS").value = all.some((p) => p.id === had) ? had : "";
    week();
  };
  const week = () => {
    const l = guru.rows.filter((q) => q.who === $("siapa").value),
      t = [...new Set(l.map((q) => q.mula))].sort((a, b) => a - b);
    $("lihat").innerHTML = !l.length
      ? ""
      : `<table><thead><tr><th>Waktu</th>${HARI.map((d) => `<th>${d}</th>`).join("")}</tr></thead><tbody>${t
          .map(
            (m) =>
              `<tr><td><b>${esc(label[m])}</b><small>${J.show(m)}</small></td>${J.DAYS.map(
                (d) => {
                  const q = l.find((x) => x.hari === d && x.mula === m);
                  return `<td>${q ? `${esc(q.kelas)}<small>${esc(q.subjek)}</small>` : ""}</td>`;
                },
              ).join("")}</tr>`,
          )
          .join("")}</tbody></table>`;
  };
  $("siapa").onchange = week;
  // Everyone with a timetable, also one whose page in the file has no lessons
  const inTable = () => {
    const names = new Set(guru.rows.map((q) => q.who)),
      pages = (guru.file && guru.file.pages) || {};
    return [
      ...people.filter((p) => names.has(p.id) || pages[p.id]),
      ...Object.keys(pages)
        .filter((i) => i.startsWith("n:") && !byId[i])
        .map((id) => ({ id, name: plain(id.slice(2)), out: true })),
    ];
  };
  // Words in the timetables: for everybody, then for one teacher
  const lines_ = () => [...guru.semua, ...blocks.filter((b) => b.nama)];
  const dutyPdf = async () => {
    takeSite(await call());
    known();
    const one = $("turunS").value,
      pages = (guru.file && guru.file.pages) || {},
      list = inTable()
        .filter((p) => !one || p.id === one)
        // in the order of the school's own file
        .sort((a, b) => (pages[a.id] || 999) - (pages[b.id] || 999)),
      { email } = await post("tandaDiberi", { rekod: {} }),
      ver = J.nextVersion(email, guru.rows),
      [y, m, d] = today().split("-").map(Number);
    return {
      one,
      list,
      ver,
      bytes: await J.makePdf(list, {
        slots: weekly,
        rows: guru.rows,
        file: guru.file,
        semua: lines_(),
        date: `${d}/${m}/${y}`,
        versi: ver.name,
      }),
    };
  };
  // To look at only: the number goes up with a download, not with this
  $("turunP").onclick = (e) =>
    work(e.target, () =>
      preview(async () => (await dutyPdf()).bytes, { jadual: true }),
    );
  // The school's own timetable with the published duties in it
  $("turunB").onclick = (e) =>
    work(e.target, async () => {
      const tell = (t, bad) => {
        $("turunT").textContent = t;
        $("turunT").className = bad ? "warn" : "ok";
      };
      tell("Sedang masukkan duty ke dalam jadual…");
      try {
        const { one, list, ver, bytes } = await dutyPdf(),
          rekod = {};
        // kept with the teachers' "given" marks, which the duty site shows too
        for (const p of list)
          if (!p.out)
            rekod[p.id] = {
              rekod: JSON.stringify({
                ...J.recordOf(p.id, weekly, guru.rows, lines_()),
                v: ver.v,
                f: ver.f,
              }),
            };
        await post("tandaDiberi", { cara: "Muat turun", rekod });
        download(
          new File(
            [bytes],
            `Jadual dan duty ${one ? list[0].name : "semua cikgu"} ${ver.name}.pdf`,
            { type: "application/pdf" },
          ),
        );
        tell(
          `${ver.name} sudah dimuat turun: ${one ? list[0].name : list.length + " cikgu"}. Cari dalam Downloads.`,
        );
      } catch (x) {
        tell(x.message, true);
      }
    });
  const tell = (t, bad) =>
    ($("baru").innerHTML =
      `<div class="${bad ? "warn" : "ok"}" role="status">${esc(t)}</div>`);
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    tell("Membaca " + file.name + "...");
    try {
      const call_ = callNames(site.teachers);
      let r;
      try {
        r = await J.read(file, (n) => whoIs(n, call_).sure);
      } catch (x) {
        console.error(x);
        throw new Error(
          "Fail ini tidak dapat dibaca. Guna PDF atau XML terus dari aSc Timetables.",
        );
      }
      if (!r.rows.length)
        throw new Error(
          r.scan
            ? "PDF ini ialah gambar atau hasil scan, jadi jadualnya tidak dapat dibaca. Guna PDF terus dari aSc."
            : "Tiada jadual cikgu dijumpai dalam fail ini. Setiap muka perlu ada seorang cikgu.",
        );
      if (r.rows.some((q) => q.mula == null || q.tamat == null))
        throw new Error(
          "Masa setiap waktu tiada dalam fail ini. Cetak semula dari aSc dengan masa di atas setiap waktu.",
        );
      const { map, guess } = matchAll(
        [...new Set(r.names.concat(r.rows.map((q) => q.nama)))],
        site.teachers,
        Object.fromEntries(guru.rows.map((q) => [q.nama, q.id])),
      );
      up = {
        ...r,
        nama: file.name,
        map,
        guess,
        whole:
          Object.keys(map).length * 2 >=
          new Set(guru.rows.map((q) => q.nama)).size,
      };
      const l = Object.values(map).filter(Boolean),
        now = new Set(guru.rows.map((q) => q.nama));
      review();
      // Saved at once, so that nothing waits for a button further down. Only a file that would drop
      // some of the teachers there are now is asked about first; the matches can be put right afterwards.
      if (
        new Set(l).size === l.length &&
        (!up.whole || [...now].every((n) => n in map))
      )
        await keepTable();
      else
        warnTable(
          "Jadual ini BELUM disimpan. Pilih di atas, kemudian tekan Simpan jadual ini.",
        );
      $("baru").scrollIntoView({ block: "start", behavior: "smooth" });
    } catch (x) {
      up = null;
      tell(x.message, true);
    }
    draw();
  };
  const warnTable = (t) => {
    $("dua").hidden = false;
    $("dua").textContent = t;
    draw();
  };
  const keepTable = () =>
    work($("simpanJ"), async () => {
      $("belum").className = "hint";
      $("belum").textContent = "Menyimpan jadual ke Google Sheet...";
      // a match changed now would be lost
      $("baru").inert = true;
      try {
        await saveTable();
      } catch (x) {
        if (!$("belum")) return;
        $("belum").className = "warn";
        $("belum").textContent = "Jadual BELUM disimpan.";
        warnTable(
          `Jadual BELUM disimpan: ${x.message} Tekan Simpan jadual ini untuk cuba lagi.`,
        );
      } finally {
        $("baru").inert = false;
      }
    });
  const review = () => {
    const had = (s) =>
      new Set(
        Object.keys(up.map).filter(
          (n) => s.has("n:" + n) || s.has((up.was && up.was[n]) || up.map[n]),
        ),
      );
    up.never = { k: had(marked.k), d: had(marked.d) };
    const all = Object.keys(up.map),
      none = all.filter((n) => !up.map[n]),
      sure = all.filter((n) => up.map[n] && !up.guess.includes(n)),
      taken = new Set(site.teachers.map((t) => t.name));
    const row = (a) => {
      const short = shortName(plain(a), taken);
      if (!up.map[a]) taken.add(short);
      return `<div class="who"><b>${esc(plain(a))}</b><select data-a="${esc(a)}" aria-label="${esc(a)} ialah"><option value="">${esc(short)} (tiada duty)</option>${people
        .filter((p) => !p.out && !p.post)
        .map(
          (p) =>
            `<option value="${esc(p.id)}"${up.map[a] === p.id ? " selected" : ""}>${esc(p.name)}</option>`,
        )
        .join("")}</select>${[
        ["k", "Jangan bagi relief kelas"],
        ["d", "Jangan bagi duty ganti"],
      ]
        .map(
          ([w, t]) =>
            `<label class="tik"><input type="checkbox" data-w="${w}" data-v="${esc(a)}"${up.never[w].has(a) ? " checked" : ""}>${t}</label>`,
        )
        .join("")}</div>`;
    };
    $("baru").innerHTML = `<div>${
      up.saved
        ? `<p class="ok" role="status"><b>Jadual sudah disimpan.</b> ${up.saved} cikgu dibaca. Kelas mereka terus masuk dalam relief.</p>${up.guess.length || none.length ? '<p class="hint">Kalau semua nama di bawah betul, Sir tak perlu tekan apa-apa lagi.</p>' : ""}`
        : up.again
          ? ""
          : `<p id="belum" class="warn" role="status">${all.length} cikgu dan ${up.rows.length} waktu kelas dibaca. BELUM disimpan.</p>`
    }${
      up.missed && up.missed.length
        ? `<p class="warn">Muka ${up.missed.join(", ")} tidak dapat dibaca.</p>`
        : ""
    }${
      guru.rows.length && !up.again
        ? `<div class="pilih"><label><input type="radio" name="cara" id="c1"${up.whole ? " checked" : ""}>Ganti semua jadual lama</label><label><input type="radio" name="cara" id="c2"${up.whole ? "" : " checked"}>Tukar cikgu dalam fail ini sahaja</label></div>`
        : ""
    }${
      up.guess.length
        ? `<h3>Semak ${up.guess.length} padanan ini</h3><p class="hint">Sistem pilih nama yang paling hampir.</p>${up.guess.map(row).join("")}`
        : ""
    }${
      none.length
        ? `<h3>${none.length} cikgu tiada dalam senarai duty</h3><p class="hint">Mereka tetap boleh diberi relief kelas dengan nama di bawah. Kalau ada yang sebenarnya cikgu duty, pilih namanya.</p>${none.map(row).join("")}`
        : ""
    }${
      sure.length
        ? `<details><summary>${sure.length} nama sudah dipadankan</summary>${sure.map(row).join("")}</details>`
        : ""
    }<p id="dua" class="warn" hidden></p><div class="row" style="margin-top:14px"><button id="simpanJ" class="go">${up.again ? "Simpan padanan" : "Simpan jadual ini"}</button><button id="batalJ">Batal</button></div></div>`;
  };
  // Look at the names of the timetable that is already saved
  $("semak").onclick = () => {
    const was = {};
    guru.rows.forEach((q) => (was[q.nama] = q.id || ""));
    const names = Object.keys(was),
      open = names.filter((n) => !was[n]),
      used = new Set(Object.values(was)),
      m = matchAll(
        open,
        site.teachers.filter((t) => !used.has(t.id)),
      );
    up = {
      again: true,
      whole: true,
      rows: guru.rows,
      was,
      map: { ...was, ...m.map },
      guess: open.filter((n) => m.map[n]),
    };
    review();
    $("baru").scrollIntoView({ block: "start", behavior: "smooth" });
  };
  $("baru").onchange = (e) => {
    const v = e.target.dataset.v;
    if (v) up.never[e.target.dataset.w][e.target.checked ? "add" : "delete"](v);
    if (e.target.dataset.a) up.map[e.target.dataset.a] = e.target.value;
    if (e.target.name === "cara") up.whole = $("c1").checked;
    const twice = Object.values(up.map).filter(
      (v, i, a) => v && a.indexOf(v) !== i,
    );
    $("dua").hidden = !twice.length;
    $("dua").textContent = twice.length
      ? `${byId[twice[0]].name} dipilih untuk dua jadual. Pilih satu sahaja.`
      : "";
    $("simpanJ").disabled = !!twice.length;
  };
  $("baru").onclick = (e) => {
    if (e.target.id === "batalJ") {
      up = null;
      $("baru").innerHTML = "";
      draw();
    }
    if (e.target.id === "simpanJ")
      up.again
        ? work(e.target, () => saveTable().catch((x) => warnTable(x.message)))
        : keepTable();
  };
  const saveTable = async () => {
    const time = (q) => ({
        ...q,
        mula: J.hhmm(q.mula),
        tamat: J.hhmm(q.tamat),
      }),
      send = up.rows.map((q) => ({ ...time(q), id: up.map[q.nama] }));
    // the school's own pages are kept too; the duty site puts the duties on them
    const key = (n, id) => id || "n:" + n;
    let pages = {},
      bytes = up.bytes;
    Object.entries(up.pageOf || {}).forEach(([n, at]) => {
      pages[key(n, up.map[n])] = at;
    });
    if (up.again && guru.file) {
      bytes = await guru.file.bytes();
      Object.keys(up.was).forEach((n) => {
        const at = guru.file.pages[key(n, up.was[n])];
        if (at) pages[key(n, up.map[n])] = at;
      });
    }
    if (!up.whole && guru.rows.length) {
      const fresh = new Set(send.map((q) => q.id || "n:" + q.nama));
      send.unshift(...guru.rows.filter((q) => !fresh.has(q.who)).map(time));
      if (guru.file)
        ({ bytes, pages } = await J.join(guru.file, bytes, pages, fresh));
    }
    if (bytes) {
      const had = guru.file && guru.file.fail;
      send.push(
        ...(await J.pack(
          bytes,
          pages,
          up.again
            ? had
            : J.addFail(
                had,
                up.nama,
                Object.keys(up.pageOf || {}).length,
                !up.whole && guru.rows.length > 0,
              ),
        )),
      );
    }
    // the marks of those who are not in this file stay
    const here = new Set(
      Object.keys(up.map).flatMap((n) => [
        "n:" + n,
        up.map[n],
        up.was && up.was[n],
      ]),
    );
    const keepOf = (w) =>
      new Set([
        ...[...marked[w]].filter((i) => !here.has(i)),
        ...[...up.never[w]].map((n) => key(n, up.map[n])),
      ]);
    send.push(
      ...J.packNever([
        ...J.marksTo({ k: keepOf("k"), d: keepOf("d") }),
        ...guru.never.filter((m) => typeof m === "object"),
      ]),
    );
    send.push(...J.packEvery(guru.semua));
    // "Saved" is said only when the Sheet gives back every lesson that was sent
    const lessons = (l) => (l ? J.unpack(l).rows.length : 0),
      want = lessons(send);
    let back = await post("simpanJadualGuru", { rows: send });
    for (let n = 0; n < 2 && lessons(back.rows) < want; n++) {
      await new Promise((r) => setTimeout(r, 1500));
      back = await post("jadualGuru");
    }
    if (lessons(back.rows) < want)
      throw new Error(
        `Google Sheet hanya memulangkan ${lessons(back.rows)} daripada ${want} waktu kelas.`,
      );
    takeGuru(back);
    const { again, map, guess, missed } = up;
    up = null;
    ready();
    if (again) return tell("Padanan nama sudah disimpan.");
    // what was matched stays on screen, for a second look
    const was = {};
    guru.rows.forEach((q) => (was[q.nama] = q.id || ""));
    up = {
      again: true,
      whole: true,
      saved: Object.keys(map).length,
      missed,
      rows: guru.rows,
      was,
      map: { ...was },
      guess: guess.filter((n) => was[n]),
    };
    review();
  };

  // ---- Who is never given relief, whatever the day ----
  // The timetable as it is, with a changed mark beside it
  const resend = async ({ never = guru.never, semua = guru.semua }) => {
    if (!guru.rows.length) throw new Error("Muat naik jadual cikgu dahulu.");
    const send = guru.rows.map((q) => ({
      ...q,
      mula: J.hhmm(q.mula),
      tamat: J.hhmm(q.tamat),
    }));
    if (guru.file)
      send.push(
        ...(await J.pack(
          await guru.file.bytes(),
          guru.file.pages,
          guru.file.fail,
        )),
      );
    send.push(...J.packNever(never), ...J.packEvery(semua));
    takeGuru(await post("simpanJadualGuru", { rows: send }));
  };
  // What is in everybody's timetable, such as Assembly
  const everyRow = (e, hint = "Nama, contoh Assembly") =>
    `<div class="satu"><select aria-label="Hari">${J.DAYS.map((d, i) => `<option value="${d}"${d === e.hari ? " selected" : ""}>${HARI[i]}</option>`).join("")}</select><input inputmode="numeric" maxlength="2" aria-label="Waktu (nombor)" placeholder="Waktu" value="${esc(e.waktu)}"><input aria-label="Nama" placeholder="${hint}" maxlength="40" value="${esc(e.nama)}"><button type="button" aria-label="Buang ${esc(e.nama)}">Buang</button></div>`;
  const everyList = () => {
    $("semuaL").innerHTML = guru.semua.map(everyRow).join("");
    $("semuaT").textContent = "";
  };
  $("semuaL").onclick = (e) => {
    if (e.target.closest("button")) e.target.closest(".satu").remove();
  };
  $("semuaA").onclick = () =>
    $("semuaL").insertAdjacentHTML(
      "beforeend",
      everyRow({ hari: "Monday", waktu: "", nama: "" }),
    );
  $("semuaB").onclick = (e) =>
    work(e.target, async () => {
      const list = [...$("semuaL").children]
        .map((r) => {
          const [w, n] = [...r.querySelectorAll("input")].map((i) =>
            i.value.trim(),
          );
          return { hari: r.querySelector("select").value, waktu: w, nama: n };
        })
        .filter((q) => q.waktu || q.nama);
      const say = (t, bad) => {
        $("semuaT").textContent = t;
        $("semuaT").className = bad ? "warn" : "ok";
      };
      if (list.some((q) => !/^\d{1,2}$/.test(q.waktu) || !q.nama))
        return say("Isi nombor waktu dan nama pada setiap baris.", true);
      say("Sedang simpan…");
      try {
        await resend({ semua: list });
        ready();
        everyList();
        say(
          "Sudah disimpan. Masuk dalam jadual yang dimuat turun selepas ini.",
        );
      } catch (x) {
        say(x.message, true);
      }
    });
  // ---- Periods kept free for one teacher: no class relief and no duty then ----
  const blockKey = (b) => [b.who, b.hari, b.waktu, b.nama || ""].join("|");
  const blockRow = (b) =>
    `<div class="satu"><select class="nama" aria-label="Cikgu"><option value="">Pilih nama cikgu</option>${people
      .filter((p) => !p.post && !lama.has(p.id))
      .map(
        (p) =>
          `<option value="${esc(p.id)}"${p.id === b.who ? " selected" : ""}>${esc(p.name)}</option>`,
      )
      .join("")}</select>${everyRow(
      { ...b, nama: b.nama || "" },
      "Tulisan (tak wajib)",
    ).replace('<div class="satu">', "")}`;
  let shown0 = []; // the blocks as they were put on screen
  const blockList = () => {
    shown0 = blocks.filter((b) => byId[b.who] && !lama.has(b.who));
    $("blokL").innerHTML = shown0.map(blockRow).join("");
    $("blokT").textContent = "";
  };
  $("blokL").onclick = (e) => {
    if (e.target.closest("button")) e.target.closest(".satu").remove();
  };
  $("blokA").onclick = () => {
    $("blokL").insertAdjacentHTML(
      "beforeend",
      blockRow({ who: "", hari: "Monday", waktu: "" }),
    );
    $("blokL").lastElementChild.querySelector("select").focus();
  };
  $("blokB").onclick = (e) =>
    work(e.target, async () => {
      const say = (t, bad) => {
        $("blokT").textContent = t;
        $("blokT").className = bad ? "warn" : "ok";
      };
      const list = [...$("blokL").children]
        .map((r) => {
          const [who, hari] = [...r.querySelectorAll("select")].map(
              (s) => s.value,
            ),
            [waktu, nama] = [...r.querySelectorAll("input")].map((i) =>
              i.value.trim(),
            );
          return { who, hari, waktu, nama };
        })
        .filter((b) => b.who || b.waktu || b.nama);
      if (list.some((b) => !b.who || !/^\d{1,2}$/.test(b.waktu)))
        return say(
          "Pilih nama cikgu dan isi nombor waktu pada setiap baris.",
          true,
        );
      list.forEach((b) => (b.waktu = String(+b.waktu)));
      const known_ = new Set(guru.rows.map((q) => String(q.waktu))),
        odd = list.find((b) => !known_.has(b.waktu));
      if (odd) return say(`Waktu ${odd.waktu} tiada dalam jadual.`, true);
      say("Sedang simpan…");
      try {
        // New ones are kept beside the timetable. One typed in the duty site's "Ubah duty" stays there, and only
        // Admin Master can take it away.
        const want = new Set(list.map(blockKey)),
          drop = new Set(shown0.map(blockKey).filter((k) => !want.has(k))),
          stays = (l) => l.filter((b) => !drop.has(blockKey(b))),
          keys = (l) => l.map(blockKey).sort().join("\n");
        takeSite(await call());
        const typed = J.blocksOf(site.settings),
          there = new Set(typed.map(blockKey)),
          own = guru.never.filter((m) => typeof m === "object"),
          next = stays(own);
        next.forEach((b) => there.add(blockKey(b)));
        list.forEach((b) => {
          if (there.has(blockKey(b))) return;
          there.add(blockKey(b));
          next.push(b);
        });
        if (keys(next) !== keys(own))
          await resend({
            never: [
              ...guru.never.filter((m) => typeof m === "string"),
              ...next,
            ],
          });
        let master = false;
        if (stays(typed).length !== typed.length) {
          await publish(
            (l) => l.slots,
            (s) => ({
              ...s,
              susun_arahan: J.withBlocks(s, stays(J.blocksOf(s))),
            }),
          );
          // without the Admin Master password the Sheet keeps the old one
          master = J.blocksOf(site.settings).some((b) => drop.has(blockKey(b)));
        }
        ready();
        blockList();
        const clash = list.flatMap((b) =>
          J.shut([b], guru.rows, b.who, b.hari).flatMap((t) =>
            weekly
              .filter(
                (s) =>
                  s.day === b.hari &&
                  s.categoryId !== "arrival" &&
                  s.teacherIds.includes(b.who) &&
                  span(s.time).length > 1 &&
                  cross(span(s.time), t),
              )
              .map(
                (s) =>
                  `${byId[b.who].name} masih ada ${DUTY[s.categoryId] || "duty"} ${HARI[J.DAYS.indexOf(b.hari)]} ${s.time}`,
              ),
          ),
        );
        if (master)
          return say(
            "Waktu yang dibuang itu ditetapkan dalam Ubah duty. Keluar, masuk sebagai Admin Master, kemudian buang semula.",
            true,
          );
        say(
          "Sudah disimpan. Tiada relief atau duty ganti pada waktu itu." +
            (clash.length
              ? ` ${clash.join(". ")}. Tukar dalam Ubah duty di website duty.`
              : ""),
          clash.length > 0,
        );
      } catch (x) {
        say(x.message, true);
      }
    });
  let mark = null; // the ticks on screen, until they are saved
  const nevers = () => {
    mark = { k: new Set(marked.k), d: new Set(marked.d) };
    neverList();
  };
  const neverList = () => {
    const q = $("cariT").value.toLowerCase(),
      now = people.filter(
        (p) => !lama.has(p.id) && (mark.k.has(p.id) || mark.d.has(p.id)),
      ),
      word = (p) =>
        p.out || (mark.k.has(p.id) && mark.d.has(p.id))
          ? p.name
          : `${p.name} (${mark.k.has(p.id) ? "relief" : "duty"} sahaja)`;
    $("tetapN").textContent = now.length
      ? "Jangan bagi: " + now.map(word).join(", ")
      : "Belum ada nama ditanda.";
    $("tetapL").innerHTML = people
      .filter(
        (p) =>
          !p.post &&
          !lama.has(p.id) &&
          (p.name + " " + p.full).toLowerCase().includes(q),
      )
      .map(
        (p) =>
          `<div><span>${esc(p.name)}${p.full === p.name ? "" : `<small>${esc(p.full)}</small>`}</span>${[
            ["k", "relief kelas"],
            ["d", "duty ganti"],
          ]
            .map(([w, t]) =>
              w === "d" && p.out
                ? '<small class="kekal">Tiada duty</small>'
                : `<label><input type="checkbox" data-w="${w}" data-i="${esc(p.id)}" aria-label="Jangan bagi ${t} kepada ${esc(p.name)}"${mark[w].has(p.id) ? " checked" : ""}></label>`,
            )
            .join("")}</div>`,
      )
      .join("");
    const flat = (m) => J.marksTo(m).sort().join();
    $("simpanT").disabled = flat(mark) === flat(marked);
  };
  $("cariT").oninput = neverList;
  $("tetapL").onchange = (e) => {
    const { i, w } = e.target.dataset;
    mark[w][e.target.checked ? "add" : "delete"](i);
    // someone without duties has one tick only; the other goes with it
    if (byId[i].out) mark.d[e.target.checked ? "add" : "delete"](i);
    $("sayT").textContent = "";
    neverList();
    const b = [...$("tetapL").querySelectorAll("input")].find(
      (x) => x.dataset.i === i && x.dataset.w === w,
    );
    if (b) b.focus({ preventScroll: true });
  };
  $("simpanT").onclick = (e) =>
    work(e.currentTarget, async () => {
      try {
        await resend({
          never: [
            ...J.marksTo(mark),
            ...guru.never.filter((m) => typeof m === "object"),
          ],
        });
        ready();
        $("sayT").textContent = "Sudah disimpan. Kekal setiap hari.";
      } catch (x) {
        $("sayT").textContent = x.message;
      }
    });

  // ---- The TV board: what it shows, and a relief PDF put on it ----
  let pdf = null; // { tarikh, papan } read from a file, not on the TV yet
  const frame = () => $("tv").contentWindow && $("tv").contentWindow.PapanTV;
  const dayText = (d) => {
    const [y, m, n] = d.split("-").map(Number);
    return `${HARI[weekday(d)] || "hujung minggu"}, ${n}/${m}/${y}`;
  };
  const boards = () => {
    const l = Object.keys(papan)
      .filter((d) => d >= today())
      .sort();
    $("ditv").innerHTML = l.length
      ? l
          .map(
            (d) =>
              `<li><span><b>${esc(dayText(d))}</b><small>${papan[d].kelas.length} kelas, ${papan[d].dari === "pdf" ? "daripada PDF" : "daripada Relief Class"}</small></span><button data-d="${d}">Buang dari TV</button></li>`,
          )
          .join("")
      : "<li>Belum ada relief di TV.</li>";
    look();
  };
  const look = () => {
    const f = frame();
    if (!f || $("papan").hidden) return;
    const d = Object.keys(papan)
      .filter((x) => x >= today())
      .sort()[0];
    const g = pdf || (d ? { tarikh: d, papan: papan[d] } : null);
    f.lihat(g && g.tarikh, g && g.papan);
  };
  // Everyone on the TV goes by the short name. -> { short: { name in the PDF: short name }, check: [names to look at] }
  const shortNames = (r) => {
    const all = [...new Set(r.kelas.map((q) => q.ganti))].filter(
        (n) => n && !/^(cancel+ed|combined?)$/i.test(n),
      ),
      // half a day away is written behind the name
      bareName = (n) => plain(n.replace(/\s*\(.*$/, "")),
      short = {},
      used = new Set();
    for (const n of all) {
      const w = words(bareName(n)).join(),
        l = people.filter(
          (p) => bareName(n) === p.name || words(p.full).join() === w,
        );
      if (l.length !== 1) continue;
      short[n] = l[0].name;
      used.add(l[0].id);
    }
    const rest = all.filter((n) => !short[n]),
      m = matchAll(
        rest,
        site.teachers.filter((t) => !used.has(t.id)),
      ),
      taken = new Set(people.map((p) => p.name));
    rest.forEach((n) => {
      short[n] = m.map[n] ? byId[m.map[n]].name : shortName(bareName(n), taken);
      taken.add(short[n]);
    });
    all.forEach((n) => (short[n] += (/\s*\(.*$/.exec(n) || [""])[0]));
    return {
      short,
      check: rest.filter((n) => !m.map[n] || m.guess.includes(n)),
    };
  };
  const fromPdf = (r, d, short) => {
    const brief = (n) => short[n] || n,
      // a note that is only a teacher's name stands for the one who takes the class
      noted = (n) => {
        const w = words(bare(n || "")),
          l =
            w.length === 1
              ? people.filter((p) => words(bare(p.name)).join() === w[0])
              : [];
        return l.length === 1 ? l[0].name : n;
      };
    // the PDF has no times; the timetable that is uploaded gives them
    const at = {},
      day = J.DAYS[weekday(d)];
    guru.rows
      .filter((q) => q.hari === day)
      .forEach((q) => {
        const c = (at[q.waktu] = at[q.waktu] || {}),
          k = q.mula + "|" + q.tamat;
        c[k] = (c[k] || 0) + 1;
      });
    const time = (p) =>
      at[p]
        ? Object.keys(at[p])
            .sort((a, b) => at[p][b] - at[p][a])[0]
            .split("|")
            .map((m) => J.hhmm(+m))
        : ["", ""];
    const sub = (v = "") =>
      /^cancel+ed$/i.test(v) ? "x" : /^combined?$/i.test(v) ? "c" : brief(v);
    return {
      dari: "pdf",
      masa: new Date().toISOString(),
      kelas: r.kelas.map((q) => {
        const [mula, tamat] = time(q.waktu);
        return {
          ...q,
          mula,
          tamat,
          ganti: sub(q.ganti),
          nota: q.ganti ? q.nota : noted(q.nota),
        };
      }),
    };
  };
  const drawPdf = () => {
    $("pdfbaru").hidden = !pdf;
    if (pdf) {
      const n = pdf.papan;
      $("pdfapa").textContent =
        `${n.kelas.length} kelas. Semak di skrin TV di atas sebelum paparkan.`;
      $("pdftarikh").value = pdf.tarikh;
      const ask = pdf.nama.check;
      $("pdfnama").hidden = !ask.length;
      $("pdfnama").innerHTML = ask.length
        ? `<summary>Semak ${ask.length} nama pendek</summary><p class="hint">Nama ini dipadankan dengan tekaan. Betulkan kalau salah.</p>${ask
            .map(
              (n) =>
                `<label>${esc(n)}<input list="namap" data-n="${esc(n)}" value="${esc(pdf.nama.short[n])}"></label>`,
            )
            .join("")}<datalist id="namap">${people
            .filter((p) => !p.post)
            .map((p) => `<option value="${esc(p.name)}">`)
            .join("")}</datalist>`
        : "";
      const old = pdf.tarikh < today();
      $("pdfada").hidden = !old && !papan[pdf.tarikh];
      $("pdfada").textContent = old
        ? "Tarikh ini sudah lepas. Tukar tarikh untuk paparkan."
        : "Sudah ada relief untuk tarikh ini di TV. Ia akan diganti dengan PDF ini.";
      $("pdfpapar").disabled = old;
    }
    look();
  };
  const tellTv = (t, bad) => {
    $("sayP").textContent = t;
    $("sayP").className = bad ? "warn" : "ok";
    $("sayP").hidden = !t;
  };
  $("pdffail").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    pdf = null;
    drawPdf();
    tellTv("Membaca PDF...");
    try {
      const r = await window.ReliefPdf.read(f);
      if (!r.kelas.length)
        throw new Error(
          "Jadual relief tidak dijumpai dalam PDF ini. Guna PDF Substitution dari aSc atau PDF dari Relief Class.",
        );
      const d = r.tarikh || today();
      const nama = shortNames(r);
      pdf = { tarikh: d, papan: fromPdf(r, d, nama.short), asal: r, nama };
      tellTv(
        r.tarikh ? "" : "Tiada tarikh dalam PDF. Pilih tarikh di bawah.",
        true,
      );
      drawPdf();
    } catch (x) {
      tellTv(
        /tidak dijumpai/.test(x.message)
          ? x.message
          : "Fail ini tidak dapat dibaca. Pastikan ia PDF.",
        true,
      );
    }
  };
  $("pdftarikh").onchange = (e) => {
    if (!pdf || !e.target.value) return;
    pdf.tarikh = e.target.value;
    pdf.papan = fromPdf(pdf.asal, pdf.tarikh, pdf.nama.short);
    drawPdf();
  };
  $("pdfnama").onchange = (e) => {
    const n = e.target.dataset.n;
    if (!pdf || !n) return;
    pdf.nama.short[n] = e.target.value.trim() || pdf.nama.short[n];
    e.target.value = pdf.nama.short[n];
    pdf.papan = fromPdf(pdf.asal, pdf.tarikh, pdf.nama.short);
    look();
  };
  $("pdfbatal").onclick = () => {
    pdf = null;
    tellTv("");
    drawPdf();
  };
  $("pdfpapar").onclick = (e) =>
    work(e.currentTarget, async () => {
      const g = pdf;
      try {
        await publish((l) => withBoard(l.slots, g.tarikh, g.papan));
        pdf = null;
        drawPdf();
        boards();
        marks();
        tellTv("Sudah dihantar. TV dikemas kini dalam satu minit.");
      } catch (x) {
        tellTv(x.message, true);
      }
    });
  $("ditv").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    work(b, async () => {
      try {
        await publish((l) => withBoard(l.slots, b.dataset.d, null));
        boards();
        marks();
        tellTv("Sudah dibuang dari TV.");
      } catch (x) {
        tellTv(x.message, true);
      }
    });
  };
  const size = () =>
    $("tv").style.setProperty("--k", $("skrin").clientWidth / 1280);
  new ResizeObserver(size).observe($("skrin"));
  $("tv").onload = look;

  // ---- In and out, and the views ----
  const show = (v) => {
    ["masuk", "hari", "jadual", "email", "papan"].forEach(
      (i) => ($(i).hidden = i !== v),
    );
    $("nav").hidden = $("keluar").hidden = v === "masuk";
    document
      .querySelectorAll("nav button")
      .forEach((b) =>
        b.dataset.v === v
          ? b.setAttribute("aria-current", "page")
          : b.removeAttribute("aria-current"),
      );
    if (v === "papan") {
      if (!$("tv").src) $("tv").src = "tv/?pratonton";
      look();
    }
    if (v === "email") emel.open();
    scrollTo(0, 0);
  };
  $("nav").onclick = (e) => {
    if (!e.target.dataset.v) return;
    show(e.target.dataset.v);
    // perhaps it was uploaded somewhere else in the meantime
    if (guru && !guru.rows.length) refresh();
  };
  const door = (t) => {
    token = null;
    try {
      sessionStorage.removeItem("relief-t");
    } catch {}
    show("masuk");
    $("silap").hidden = !t;
    $("silap").textContent = t || "";
    // still remembered, so only the connection failed
    if (t && Masuk.saved()) {
      const b = document.createElement("button");
      b.textContent = "Cuba lagi";
      b.onclick = () => location.reload();
      $("silap").append(document.createElement("br"), b);
    }
  };
  $("keluar").onclick = () => {
    for (const t of new Set([token, Masuk.saved()]))
      if (t) call({ aksi: "keluar", token: t }).catch(() => {});
    Masuk.drop();
    door();
  };
  const emel = window.Emel({
    J,
    post,
    work,
    preview,
    pdfLib,
    data: () => ({
      // a script in the Sheet from before this page does not give the addresses
      ready: (guru.email || []).some((e) => "alamat" in e),
      // a page without lessons or duties is nothing to send
      people: inTable().filter(
        (p) =>
          guru.rows.some((q) => q.who === p.id) ||
          J.dutiesOf(p.id, weekly).length,
      ),
      email: guru.email || [],
      slots: weekly,
      rows: guru.rows,
      file: guru.file,
      semua: lines_(),
    }),
    fresh: async () => {
      const [a, b] = await Promise.all([call(), post("jadualGuru")]);
      takeSite(a);
      takeGuru(b);
      known();
    },
    took: takeGuru,
  });
  const ready = () => {
    known();
    $("add").innerHTML =
      '<option value="">Pilih nama cikgu</option>' +
      people
        .filter((p) => !p.post && !lama.has(p.id))
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join("");
    jadual();
    nevers();
    boards();
    emel.update();
    let d = date || today();
    if (!date) while (!Turns.dayName(d) || cuti[d]) d = Turns.plus(d, 1);
    open(d);
  };
  const start = async () => {
    const [a, b] = await Promise.all([call(), post("jadualGuru")]);
    takeSite(a);
    takeGuru(b);
    ready();
    show("hari");
  };
  Masuk.form($("pintuMasuk"), {
    call,
    done: async (r) => {
      $("silap").hidden = true;
      token = r.token;
      // a Google sign-in is kept by masuk.js
      if (token !== Masuk.saved())
        try {
          sessionStorage.setItem("relief-t", token);
        } catch {}
      await start().catch((x) => token && door(x.message));
    },
  });
  $("skip").open = innerWidth > 1239;
  // Back in the app after a while: take in what others saved, unless something here is not saved yet
  let seen = Date.now();
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) return void (seen = Date.now());
    if (!token || !guru || up || Date.now() - seen < 60000) return;
    refresh();
  });
  const refresh = async () => {
    const mine = () =>
        up || emel.busy() || (result() !== inSheet(date) && out.got.length),
      at = turn;
    if (mine()) return;
    try {
      const [a, b] = await Promise.all([call(), post("jadualGuru")]);
      // read before something was saved here: it would take that away again
      if (at !== turn || mine() || document.querySelector(".tunggu")) return;
      takeSite(a);
      takeGuru(b);
      ready();
    } catch {}
  };

  // ---- Install as an app ----
  const installed =
    matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  $("pasang").hidden = !!installed;
  $("cara").textContent = /iphone|ipad/i.test(navigator.userAgent)
    ? "Dalam Safari, tekan butang Share, kemudian Add to Home Screen."
    : "Dalam Chrome, tekan menu tiga titik, kemudian Add to Home screen atau Install app.";
  let offer = null;
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e;
    $("install").hidden = false;
    $("cara").hidden = true;
  });
  $("install").onclick = () => offer && offer.prompt();
  addEventListener("appinstalled", () => ($("pasang").hidden = true));

  if (token) {
    const wait = $("pintuMasuk");
    wait.inert = true;
    $("borang").classList.add("tunggu");
    start()
      .catch((x) => door(token ? x.message : ""))
      .finally(() => {
        wait.inert = false;
        $("borang").classList.remove("tunggu");
      });
  }
  window.ReliefClass = {
    makePdf,
    message,
    get out() {
      return out;
    },
  };
}
