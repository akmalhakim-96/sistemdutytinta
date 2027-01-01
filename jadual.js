/* Jadual guru: baca jadual waktu (aSc XML atau PDF) dan gabungkan duty semasa.
   Dari PDF: muka asal kekal, duty ditambah di atasnya. Dari XML: jadual dilukis di sini.
   Setiap salinan bertarikh dan bernombor (nextVersion). */
"use strict";
window.JadualGuru = (() => {
  // this folder, also when a page in another folder uses this file
  const HOME = document.currentScript.src;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    HARI = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat"],
    DUTY = {
      kahfi: "Al-Kahfi",
      program: "Program",
      breakfast: "Breakfast",
      playtime: "Play Time",
      zuhur: "Zuhur",
      lunch: "Lunch",
      dismissal: "Dismissal",
    };
  // "8:05", "08:05", "1:10 pm" -> minutes. School hours only, so 1:10 without am or pm is the afternoon.
  const mins = (t) => {
    const m = /(\d{1,2})[:.](\d{2})\s*([ap])?/i.exec(t || "");
    if (!m) return null;
    let hr = +m[1] % 24;
    if (m[3]) hr = (hr % 12) + (/p/i.test(m[3]) ? 12 : 0);
    else if (hr < 7) hr += 12;
    return hr * 60 + +m[2];
  };
  const hhmm = (n) =>
    `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const show = (n) =>
    `${((Math.floor(n / 60) + 11) % 12) + 1}:${String(n % 60).padStart(2, "0")}`;
  const span = (t) => {
    const [a, b] = String(t)
      .split(/\s*[-–]\s*/)
      .map(mins);
    return a === null || b === null || b === undefined ? null : [a, b];
  };

  // ---- aSc Timetables XML -> { rows: [{ nama, hari, waktu, mula, tamat, subjek, kelas, bilik }] } ----
  const readXml = (buf) => {
    const head = new TextDecoder("latin1").decode(buf.slice(0, 200)),
      enc = (/encoding=["']([\w-]+)["']/i.exec(head) || [])[1] || "utf-8";
    let text;
    try {
      text = new TextDecoder(enc).decode(buf);
    } catch {
      text = new TextDecoder().decode(buf);
    }
    const doc = new DOMParser().parseFromString(
      text.replace(/^\s*<\?xml[^>]*\?>/, ""),
      "text/xml",
    );
    if (doc.querySelector("parsererror")) throw new Error("xml");
    const all = (q) => [...doc.querySelectorAll(q)],
      get = (e, k) => (e && e.getAttribute(k)) || "",
      byId = (q) => new Map(all(q).map((e) => [get(e, "id"), e])),
      ids = (s) => s.split(",").filter(Boolean);
    const teachers = byId("teachers > teacher"),
      subjects = byId("subjects > subject"),
      classes = byId("classes > class"),
      rooms = byId("classrooms > classroom"),
      lessons = byId("lessons > lesson"),
      periods = new Map(
        all("periods > period").map((e) => [
          get(e, "period") || get(e, "name"),
          [mins(get(e, "starttime")), mins(get(e, "endtime"))],
        ]),
      ),
      order = [...periods.keys()],
      label = (m, id, k) => get(m.get(id), k) || get(m.get(id), "name");
    const cards = all("cards > card"),
      count = {};
    cards.forEach((c) => {
      const l = get(c, "lessonid");
      count[l] = (count[l] || 0) + 1;
    });
    const zeroDay = cards.some((c) => get(c, "day") === "0"),
      rows = [];
    for (const c of cards) {
      const id = get(c, "lessonid"),
        l = lessons.get(id);
      if (!l) continue;
      const mask = get(c, "days"),
        days = /^[01]{5,}$/.test(mask)
          ? [...mask].flatMap((v, i) => (v === "1" && i < 5 ? [i] : []))
          : get(c, "day")
            ? [+get(c, "day") - (zeroDay ? 0 : 1)]
            : [];
      // a double lesson comes as one card or as two, depending on the export
      const long = Math.round(+get(l, "periodspercard") || 1),
        week = +get(l, "periodsperweek"),
        n = long > 1 && week && count[id] * long <= week + 0.01 ? long : 1,
        at = order.indexOf(get(c, "period"));
      if (at < 0) continue;
      const room = ids(get(c, "classroomids") || get(c, "classroomid"))
        .map((r) => label(rooms, r, "short"))
        .join(", ");
      for (const d of days)
        for (const w of order.slice(at, at + n))
          for (const t of ids(get(l, "teacherids")))
            rows.push({
              nama:
                get(teachers.get(t), "name") || get(teachers.get(t), "short"),
              hari: DAYS[d],
              waktu: w,
              mula: periods.get(w)[0],
              tamat: periods.get(w)[1],
              subjek: label(subjects, get(l, "subjectid"), "short"),
              kelas: ids(get(l, "classids"))
                .map((k) => label(classes, k, "short"))
                .join(", "),
              bilik: room,
            });
    }
    return {
      rows: rows.filter((r) => r.nama && r.hari),
      names: [...teachers.values()].map((t) => get(t, "name")),
    };
  };

  // ---- PDF with one teacher on each page: days down the side, periods across the top ----
  const DAYWORD = [
    /^(mo|mon|monday|is|isn|isnin)$/i,
    /^(tu|tue|tues|tuesday|se|sel|selasa)$/i,
    /^(we|wed|wednesday|ra|rab|rabu)$/i,
    /^(th|thu|thur|thurs|thursday|kh|kha|khamis)$/i,
    /^(fr|fri|friday|ju|jum|jumaat)$/i,
  ];
  const CLASS =
    /^((form|year|tahun|tingkatan|f|y|t)\s*)?\d\s*[A-Z][A-Za-z]{0,9}\b/i;
  // Upright lines and box edges on a page, in page units: [x, y1, y2]
  const uprights = async (lib, page) => {
    const { fnArray, argsArray } = await page.getOperatorList(),
      O = lib.OPS,
      out = [],
      stack = [];
    let m = [1, 0, 0, 1, 0, 0];
    const mul = (a, b) => [
        a[0] * b[0] + a[2] * b[1],
        a[1] * b[0] + a[3] * b[1],
        a[0] * b[2] + a[2] * b[3],
        a[1] * b[2] + a[3] * b[3],
        a[0] * b[4] + a[2] * b[5] + a[4],
        a[1] * b[4] + a[3] * b[5] + a[5],
      ],
      line = (p, q) => {
        const x1 = m[0] * p[0] + m[2] * p[1] + m[4],
          y1 = m[1] * p[0] + m[3] * p[1] + m[5],
          x2 = m[0] * q[0] + m[2] * q[1] + m[4],
          y2 = m[1] * q[0] + m[3] * q[1] + m[5];
        if (Math.abs(x1 - x2) < 1 && Math.abs(y1 - y2) > 6)
          out.push([x1, Math.min(y1, y2), Math.max(y1, y2)]);
      };
    fnArray.forEach((f, i) => {
      const a = argsArray[i];
      if (f === O.save) stack.push(m);
      else if (f === O.restore) m = stack.pop() || m;
      else if (f === O.transform) m = mul(m, a);
      else if (f === O.constructPath) {
        const d = a[1] && a[1][0];
        if (!d || !d.length) return;
        let at = null,
          from = null;
        for (let k = 0; k < d.length; ) {
          const op = d[k++];
          if (op === 0) at = from = [d[k++], d[k++]];
          else if (op === 1) {
            const to = [d[k++], d[k++]];
            line(at, to);
            at = to;
          } else if (op === 2) {
            at = [d[k + 4], d[k + 5]];
            k += 6;
          } else if (op === 3) {
            at = [d[k + 2], d[k + 3]];
            k += 4;
          } else if (op === 4) {
            if (at && from) line(at, from);
            at = from;
          } else break;
        }
      }
    });
    return out;
  };
  const readPage = async (lib, page) => {
    const { items } = await page.getTextContent(),
      T = items
        .filter((i) => i.str && i.str.trim())
        .map((i) => ({
          s: i.str.trim(),
          x: i.transform[4],
          w: i.width,
          cx: i.transform[4] + i.width / 2,
          y: i.transform[5],
          size: Math.hypot(i.transform[2], i.transform[3]),
        }));
    const days = DAYWORD.map(
      (re) => T.filter((t) => re.test(t.s)).sort((a, b) => a.x - b.x)[0],
    );
    if (days.filter(Boolean).length < 3) return null;
    const known = days.filter(Boolean),
      gap =
        Math.abs(known[0].y - known[known.length - 1].y) /
        (days.indexOf(known[known.length - 1]) - days.indexOf(known[0])),
      right = Math.max(...known.map((d) => d.x + d.w)),
      top = known[0].y + gap / 2 + 2;
    if (!gap || known.some((d, i) => i && d.y >= known[i - 1].y)) return null;
    // period heads: a time range, or start and end on two lines, with the number close to it
    const over = T.filter(
      (t) => t.y > known[0].y + gap * 0.3 && t.x > right - 2,
    );
    let heads = over
      .filter((t) =>
        /\d[:.]\d\d\s*(am|pm)?\s*[-–]\s*\d{1,2}[:.]\d\d/i.test(t.s),
      )
      .map((t) => ({ cx: t.cx, y: t.y, t: span(t.s) }));
    if (heads.length < 3) heads = [];
    const base = heads.length ? heads[0].y : null,
      nums = over.filter(
        (t) =>
          /^\d{1,2}$/.test(t.s) && (base === null || Math.abs(t.y - base) < 40),
      );
    if (heads.length)
      heads.forEach((k, i) => {
        const n = nums
          .filter((t) => Math.abs(t.cx - k.cx) < 12)
          .sort((a, b) => Math.abs(a.cx - k.cx) - Math.abs(b.cx - k.cx))[0];
        k.n = n ? n.s : "";
      });
    else {
      const rowY = nums.map((t) => t.y).sort((a, b) => a - b)[nums.length >> 1];
      heads = nums
        .filter((t) => Math.abs(t.y - rowY) < 3)
        .map((t) => ({ cx: t.cx, y: t.y, n: t.s, t: null }));
    }
    heads.sort((a, b) => a.cx - b.cx);
    if (heads.length < 3) return null;
    const step = Math.min(...heads.slice(1).map((k, i) => k.cx - heads[i].cx)),
      lines = await uprights(lib, page),
      cells = [],
      area = [];
    let guess = false;
    days.forEach((d, i) => {
      if (!d) return;
      const cy = d.y + d.size * 0.35,
        lo = cy - gap / 2,
        hi = cy + gap / 2,
        inRow = T.filter(
          (t) => t.x > right - 1 && t.y > lo && t.y < hi - 1 && t.y < top,
        );
      // the lines that cut right across this row are the sides of its cells
      const cut = [
        ...new Set(
          lines
            .filter((l) => l[1] < cy - gap * 0.2 && l[2] > cy + gap * 0.2)
            .map((l) => Math.round(l[0])),
        ),
      ]
        .sort((a, b) => a - b)
        .filter((x, k, l) => !k || x - l[k - 1] > 3);
      const boxes = [];
      if (cut.length > 2)
        for (let k = 1; k < cut.length; k++) boxes.push([cut[k - 1], cut[k]]);
      else {
        guess = true;
        heads.forEach((k) => boxes.push([k.cx - step / 2, k.cx + step / 2]));
      }
      area.push({ hari: DAYS[i], lo, hi, text: inRow });
      for (const [a, b] of boxes) {
        const got = inRow.filter((t) => t.cx > a && t.cx <= b),
          on = heads.filter((k) => k.cx > a && k.cx < b);
        if (got.length && on.length) cells.push({ hari: DAYS[i], on, got });
      }
    });
    const heading = T.filter(
      (t) =>
        t.y > heads[0].y + 6 &&
        !/^(timetable|jadual waktu|sekolah|school|smk|sk)\b|generated|asc timetables/i.test(
          t.s,
        ),
    )
      .sort((a, b) => b.size - a.size)
      .map((t) => t.s.replace(/^(teacher|guru|cikgu)\s*:\s*/i, ""));
    // the school's name under the teacher's, and the line at the foot with the date
    const high = T.filter((t) => t.y > heads[0].y + 6),
      big = Math.max(...high.map((t) => t.size)),
      made = T.find(
        (t) =>
          t.y < area[area.length - 1].lo + 2 && /generated|dijana/i.test(t.s),
      );
    return {
      high,
      school: high.filter((t) => t.size < big * 0.6 && !/^\d{1,2}$/.test(t.s)),
      made: made ? T.filter((t) => Math.abs(t.y - made.y) < 1) : [],
      cells,
      heads,
      area,
      heading,
      guess,
      periods: heads.map((k) => ({
        waktu: k.n,
        mula: k.t && k.t[0],
        tamat: k.t && k.t[1],
      })),
    };
  };
  // aSc prints the class big in the middle and breaks it anywhere to fit: "1 EX" / "P", "3 DS/3" / "INV".
  // The names seen whole elsewhere in the file put it together again. null when it is not a list of classes.
  const NAME = /(?:F\d|\d) ?[A-Z]{2,5}/g;
  const joiner = (pages) => {
    const seen = new Map();
    for (const p of pages)
      for (const c of p.cells)
        for (const t of c.got)
          for (const n of t.s.match(NAME) || [])
            seen.set(n.replace(" ", ""), n.replace(/^(F?\d) ?/, "$1 "));
    const all = [...seen.keys()].sort((a, b) => b.length - a.length);
    if (!all.length) return () => null;
    const re = new RegExp(`(?:${all.join("|")})`, "y");
    return (parts) => {
      const s = parts
          .map((t) => t.s)
          .join("")
          .replace(/\s/g, ""),
        out = [];
      for (let i = 0; i < s.length; ) {
        re.lastIndex = i;
        const m = re.exec(s);
        if (!m) return null;
        out.push(seen.get(m[0]));
        i += m[0].length;
        if (s[i] === "/" || s[i] === ",") i++;
      }
      return [...new Set(out)];
    };
  };
  const biggest = (got) => {
    const z = Math.max(...got.map((t) => t.size));
    return got
      .filter((t) => t.size > z - 0.6)
      .sort((p, q) => q.y - p.y || p.x - q.x);
  };
  // The class in big letters, with the subject at the left above it and the room at the right
  const bigClass = (c, join) => {
    const big = biggest(c.got),
      kelas = join(big) || [big.map((t) => t.s).join(" ")],
      rest = c.got.filter((t) => !big.includes(t)).sort((p, q) => p.x - q.x),
      left = c.on[0].cx,
      sub = rest.filter((t, i) => !i || (c.on.length > 1 && t.x < left));
    return {
      subjek: sub.map((t) => t.s).join(" "),
      kelas: kelas.join(", "),
      bilik: rest
        .filter((t) => !sub.includes(t))
        .map((t) => t.s)
        .join(" "),
    };
  };
  const bigSubject = (c) => {
    const kelas = c.got.filter((t) => CLASS.test(t.s)),
      rest = c.got
        .filter((t) => !CLASS.test(t.s))
        .sort((p, q) => q.size - p.size || q.y - p.y);
    if (
      !kelas.length &&
      rest.every((t) =>
        /^(break|rehat|lunch|zuhur|play ?time|recess)$/i.test(t.s),
      )
    )
      return null;
    // a subject in several words keeps one size
    const sub = rest
        .filter((t) => t.size > rest[0].size - 0.6)
        .sort((p, q) => q.y - p.y || p.x - q.x),
      oneSize = sub.length === rest.length && rest.length > 1;
    return {
      subjek: (oneSize ? sub.slice(0, 1) : sub).map((t) => t.s).join(" "),
      kelas: [...new Set(kelas.map((t) => t.s))].join(", "),
      bilik: (oneSize ? sub.slice(1) : rest.filter((t) => !sub.includes(t)))
        .map((t) => t.s)
        .join(" "),
    };
  };
  const pdfjs = async () => {
    const lib = await import("./pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "pdf.worker.min.mjs",
      HOME,
    ).href;
    return lib;
  };
  const readPdf = async (buf, known) => {
    const lib = await pdfjs(),
      doc = await lib.getDocument({ data: buf.slice(0) }).promise,
      rows = [],
      names = [],
      pages = [],
      pageOf = {},
      missed = [];
    let guess = false,
      text = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n),
        p = await readPage(lib, page);
      if (!p) {
        text += (await page.getTextContent()).items.length;
        missed.push(n);
        continue;
      }
      const nama = p.heading.find(known) || p.heading[0];
      if (!nama) {
        missed.push(n);
        continue;
      }
      text++;
      names.push(nama);
      pageOf[nama] = n;
      guess = guess || p.guess;
      pages.push({ ...p, nama });
    }
    const join = joiner(pages),
      cells = pages.flatMap((p) => p.cells),
      classy = cells.filter((c) => join(biggest(c.got))).length,
      way = classy > cells.length / 2 ? bigClass : bigSubject;
    for (const p of pages)
      for (const c of p.cells) {
        const v = way(c, join);
        if (v)
          for (const k of c.on)
            rows.push({
              nama: p.nama,
              hari: c.hari,
              waktu: k.n,
              mula: k.t && k.t[0],
              tamat: k.t && k.t[1],
              ...v,
            });
      }
    return { rows, names, missed, guess, scan: !text, pageOf, bytes: buf };
  };
  const read = async (file, known) => {
    const buf = await file.arrayBuffer(),
      head = new TextDecoder("latin1").decode(buf.slice(0, 5));
    if (head === "%PDF-") return readPdf(buf, known);
    return readXml(buf);
  };

  // ---- One teacher's week: lessons joined, duties beside them ----
  const dutiesOf = (id, slots) =>
    slots
      .filter(
        (s) =>
          DUTY[s.categoryId] &&
          s.teacherIds.includes(id) &&
          DAYS.includes(s.day),
      )
      .map((s) => ({
        hari: s.day,
        t: span(s.time),
        jenis: DUTY[s.categoryId],
        tempat: s.location || "",
        level:
          String(s.level || "").toUpperCase() ===
          String(s.location || "").toUpperCase()
            ? ""
            : s.level,
        masa: s.time,
        // the Friday places everyone has are not counted
        extra:
          /\bpusing:L?\d/.test(s.group || "") ||
          /ALL (FE)?MALE/i.test(s.level || ""),
      }))
      .sort(
        (a, b) =>
          DAYS.indexOf(a.hari) - DAYS.indexOf(b.hari) ||
          (a.t ? a.t[0] : 0) - (b.t ? b.t[0] : 0),
      );
  const lessonsOf = (id, rows) => {
    const out = [];
    rows
      .filter((r) => r.id === id && r.mula !== null && r.tamat !== null)
      .sort(
        (a, b) =>
          DAYS.indexOf(a.hari) - DAYS.indexOf(b.hari) || a.mula - b.mula,
      )
      .forEach((r) => {
        const p = out[out.length - 1];
        if (
          p &&
          p.hari === r.hari &&
          p.t[1] === r.mula &&
          p.subjek === r.subjek &&
          p.kelas === r.kelas &&
          p.bilik === r.bilik
        )
          p.t[1] = r.tamat;
        else
          out.push({
            hari: r.hari,
            t: [r.mula, r.tamat],
            subjek: r.subjek,
            kelas: r.kelas,
            bilik: r.bilik,
          });
      });
    return out;
  };
  const clashes = (lessons, duties) =>
    duties.flatMap((d) =>
      lessons
        .filter(
          (l) => d.t && l.hari === d.hari && l.t[0] < d.t[1] && d.t[0] < l.t[1],
        )
        .map((l) => [d, l]),
    );
  // Words for everybody, and those for this teacher only
  const forWhom = (semua, id) =>
    (semua || []).filter((e) => e.nama && (!e.who || e.who === id));
  // What a teacher was last given, in words that can be compared and shown
  const recordOf = (id, slots, rows, semua) => ({
    d: dutiesOf(id, slots).map(
      (d) =>
        `${HARI[DAYS.indexOf(d.hari)]}, ${d.jenis} ${d.tempat}${d.level ? " (" + d.level + ")" : ""}, ${d.masa}`,
    ),
    j: hash(
      JSON.stringify(lessonsOf(id, rows)) + JSON.stringify(forWhom(semua, id)),
    ),
  });
  // Every download of the timetables has a number: V1, V1.1, V1.2; a new timetable starts V2.
  // It is kept with the "given" mark of each teacher in the Sheet, so every device counts on from the same one.
  const versionName = (v) => "V" + v[0] + (v[1] ? "." + v[1] : "");
  const nextVersion = (email, rows) => {
    const f = hash(
        rows
          .map((r) => [r.nama, r.hari, r.mula, r.subjek, r.kelas, r.bilik])
          .sort()
          .join("|"),
      ),
      last = email
        .flatMap((e) => {
          try {
            const q = JSON.parse(e.rekod);
            return Array.isArray(q.v) ? [q] : [];
          } catch {
            return [];
          }
        })
        .sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1])[0],
      v = !last
        ? [1, 0]
        : last.f === f
          ? [last.v[0], last.v[1] + 1]
          : [last.v[0] + 1, 0];
    return { v, f, name: versionName(v) };
  };
  const hash = (s) => {
    let n = 5381;
    for (let i = 0; i < s.length; i++) n = ((n * 33) ^ s.charCodeAt(i)) >>> 0;
    return n.toString(36);
  };
  // Someone taken off the duty list still teaches: from then on they are known by their name in the timetable,
  // so that their lessons, page and "never" mark go on
  const settle = (guru, teachers) => {
    if (!teachers.length) return guru;
    const on = new Set(teachers.map((t) => t.id)),
      to = {},
      back = {}; // and the other way, for someone who has come onto the duty list
    guru.rows.forEach((q) => {
      if (q.id && !on.has(q.id)) to[q.id] = "n:" + q.nama;
      else if (q.id) back["n:" + q.nama] = q.id;
    });
    const now = (i) => to[i] || back[i] || i,
      never = (guru.never || []).map((m) =>
        typeof m === "object"
          ? { ...m, who: now(m.who) }
          : ONE.test(m)
            ? m.slice(0, 2) + now(m.slice(2))
            : now(m),
      );
    if (!Object.keys(to).length) return { ...guru, never };
    return {
      ...guru,
      rows: guru.rows.map((q) =>
        to[q.id] ? { ...q, id: "", who: to[q.id] } : q,
      ),
      file: guru.file && {
        ...guru.file,
        pages: Object.fromEntries(
          Object.entries(guru.file.pages).map(([i, n]) => [to[i] || i, n]),
        ),
      },
      never,
    };
  };
  // The names on the duty list who are not in the timetable of the whole school: they have left, or are not in it yet.
  // Nobody is, while the timetable holds only some of the teachers.
  const notInTable = (teachers, rows, file) => {
    const has = new Set(rows.map((q) => q.id));
    Object.keys((file && file.pages) || {}).forEach((i) => has.add(i));
    const off = teachers.filter((t) => !has.has(t.id)).map((t) => t.id);
    return new Set(off.length * 2 < teachers.length ? off : []);
  };
  const periodsOf = (rows) => {
    const m = new Map();
    rows.forEach((r) => {
      if (r.mula !== null && r.tamat !== null)
        m.set(r.mula + "-" + r.tamat, { t: [r.mula, r.tamat], n: r.waktu });
    });
    return [...m.values()].sort((a, b) => a.t[0] - b.t[0] || a.t[1] - b.t[1]);
  };

  // ---- Drawing. A page is a list of shapes in mm on A4 landscape, used for both the PDF and the preview ----
  const page = (doc, { name, id, slots, rows, date, versi, semua }) => {
    const ops = [],
      rect = (x, y, w, ht, fill, line) =>
        ops.push({ x, y, w, h: ht, fill, line }),
      width = (s, size, bold) => {
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(size);
        return doc.getTextWidth(s);
      },
      text = (s, x, y, size, o = {}) =>
        ops.push({
          s,
          x,
          y,
          size,
          bold: o.bold,
          color: o.color || "#18181b",
          align: o.align || "left",
        });
    const wrap = (s, w, size, bold) => {
      const out = [];
      for (const word of String(s).split(/\s+/).filter(Boolean)) {
        const last = out[out.length - 1];
        if (last !== undefined && width(last + " " + word, size, bold) <= w)
          out[out.length - 1] += " " + word;
        else out.push(word);
      }
      return out;
    };
    // parts: [text, wanted size, bold]. All shrink together until they fit the box.
    const block = (parts, x, y, w, ht, color) => {
      parts = parts.filter((p) => p[0]);
      let lines;
      for (let k = 1; k > 0.4; k -= 0.05) {
        lines = parts.flatMap(([s, z, b]) =>
          wrap(s, w - 1.4, z * k, b).map((l) => [l, z * k, b]),
        );
        const tall = lines.reduce((n, l) => n + l[1] * 0.42, 0);
        if (
          tall <= ht - 1.6 &&
          lines.every((l) => width(l[0], l[1], l[2]) <= w - 1.2)
        )
          break;
      }
      let at = y + (ht - lines.reduce((n, l) => n + l[1] * 0.42, 0)) / 2;
      for (const [s, z, b] of lines) {
        text(s, x + w / 2, at + z * 0.33, z, {
          bold: b,
          color,
          align: "center",
        });
        at += z * 0.42;
      }
    };
    const own = lessonsOf(id, rows),
      // for everybody, where this teacher has no class of their own
      lessons = own.concat(
        forWhom(semua, id).flatMap((e) => {
          const p = periodsOf(rows).find((p) => p.n === e.waktu);
          return !p ||
            own.some(
              (l) => l.hari === e.hari && l.t[0] < p.t[1] && p.t[0] < l.t[1],
            )
            ? []
            : [
                {
                  hari: e.hari,
                  t: p.t,
                  subjek: e.nama,
                  kelas: "",
                  bilik: "",
                },
              ];
        }),
      ),
      duties = dutiesOf(id, slots),
      bad = clashes(lessons, duties),
      periods = periodsOf(rows),
      times = [
        ...periods.map((p) => p.t),
        ...slots
          .filter((s) => DUTY[s.categoryId])
          .map((s) => span(s.time))
          .filter(Boolean),
      ],
      from = Math.min(...times.map((t) => t[0])),
      to = Math.max(...times.map((t) => t[1])),
      X = 28,
      W = 259,
      Y = 40,
      R = 21.5,
      px = (t) => X + ((t - from) / (to - from)) * W;
    text(name, 10, 19, 22, { bold: true });
    text("Jadual waktu dan duty", 10, 26, 11, { color: "#52525b" });
    text("Sekolah Tinta", 287, 19, 12, { bold: true, align: "right" });
    text("Dikemas kini " + date + (versi ? " " + versi : ""), 287, 26, 10, {
      color: "#52525b",
      align: "right",
    });
    rect(X, Y - 10, W, 10, "#f4f4f5");
    // Bells can differ by day; only heads that do not run into each other are written
    let end = -1;
    for (const p of periods) {
      if (p.t[0] < end) continue;
      end = p.t[1];
      const x = px(p.t[0]),
        w = px(p.t[1]) - x;
      rect(x, Y - 10, w, 10, "#e4e4e7", "#ffffff");
      block(
        [
          [p.n, 10, true],
          [`${show(p.t[0])}-${show(p.t[1])}`, 6.5],
        ],
        x,
        Y - 10,
        w,
        10,
      );
    }
    DAYS.forEach((d, i) => {
      const y = Y + i * R;
      rect(10, y, 18, R, "#e4e4e7", "#ffffff");
      text(HARI[i], 19, y + R / 2 + 1.4, 10, { bold: true, align: "center" });
      rect(X, y, W, R, i % 2 ? "#fafafa" : "#ffffff", "#d4d4d8");
      // things at the same time share the height of the row
      const all = [
        ...lessons.filter((l) => l.hari === d),
        ...duties.filter((q) => q.hari === d && q.t),
      ].sort((a, b) => a.t[0] - b.t[0]);
      all.forEach((q) => {
        const same = all.filter((o) => o.t[0] < q.t[1] && q.t[0] < o.t[1]),
          n = same.length,
          ht = R / n,
          x = px(q.t[0]),
          w = px(q.t[1]) - x,
          yy = y + same.indexOf(q) * ht;
        if (q.jenis) {
          rect(x, yy, w, ht, "#1d4ed8", "#ffffff");
          block(
            [
              [q.jenis, 8.5, true],
              [q.tempat, 6.5],
              [`${show(q.t[0])}-${show(q.t[1])}`, 6],
            ],
            x,
            yy,
            w,
            ht,
            "#ffffff",
          );
        } else {
          rect(x, yy, w, ht, "#eef2ff", "#a1a1aa");
          block(
            [
              [q.subjek, 11, true],
              [q.kelas, 8.5],
              [q.bilik, 6.5],
            ],
            x,
            yy,
            w,
            ht,
          );
        }
      });
    });
    let y = Y + 5 * R + 10;
    text(
      duties.length
        ? `Duty seminggu (${duties.filter((q) => !q.extra).length}${duties.some((q) => q.extra) ? ", tidak termasuk tambahan Jumaat" : ""})`
        : "Tiada duty minggu ini",
      10,
      y,
      12,
      { bold: true },
    );
    duties.forEach((q, i) => {
      const x = 10 + (i % 2) * 140,
        yy = y + 8 + Math.floor(i / 2) * 11;
      rect(x, yy - 4.2, 2, 8.6, "#1d4ed8");
      text(
        `${HARI[DAYS.indexOf(q.hari)]}, ${q.t ? show(q.t[0]) + " - " + show(q.t[1]) : q.masa}`,
        x + 5,
        yy - 0.6,
        10,
        { bold: true },
      );
      text(
        `${q.jenis}, ${q.tempat}${q.level ? " (" + q.level + ")" : ""}`,
        x + 5,
        yy + 3.8,
        9,
        { color: "#3f3f46" },
      );
    });
    y += 8 + Math.ceil(duties.length / 2) * 11;
    if (bad.length)
      text(
        "Semak: " +
          bad
            .map(
              ([q, l]) =>
                `${q.jenis} ${HARI[DAYS.indexOf(q.hari)]} sama waktu dengan ${[l.subjek, l.kelas].filter(Boolean).join(" ")}`,
            )
            .join("; "),
        10,
        Math.min(y, 194),
        9,
        { bold: true, color: "#b91c1c" },
      );
    text(
      "Giliran Arrival bertukar setiap minggu. Semak di website duty.",
      10,
      201,
      8.5,
      { color: "#52525b" },
    );
    return ops;
  };
  const drawPdf = (people, o) => {
    const doc = new jspdf.jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
      compress: true,
    });
    people.forEach((t, i) => {
      if (i) doc.addPage();
      for (const q of page(doc, { ...o, name: t.name, id: t.id }))
        if (q.s !== undefined) {
          doc.setFont("helvetica", q.bold ? "bold" : "normal");
          doc.setFontSize(q.size);
          doc.setTextColor(q.color);
          doc.text(q.s, q.x, q.y, { align: q.align });
        } else {
          doc.setFillColor(q.fill);
          doc.setDrawColor(q.line || q.fill);
          doc.setLineWidth(0.25);
          doc.rect(q.x, q.y, q.w, q.h, "FD");
        }
    });
    return doc;
  };
  const Drawn = ({ h, person, data }) => {
    const doc = new jspdf.jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    return h(
      "svg",
      {
        viewBox: "0 0 297 210",
        role: "img",
        "aria-label": "Jadual " + person.name,
      },
      h("rect", { width: 297, height: 210, fill: "#fff" }),
      page(doc, { ...data, name: person.name, id: person.id }).map((q, i) =>
        q.s !== undefined
          ? h(
              "text",
              {
                key: i,
                x: q.x,
                y: q.y,
                fill: q.color,
                fontSize: q.size * 0.3528,
                fontWeight: q.bold ? 700 : 400,
                textAnchor: { left: "start", center: "middle", right: "end" }[
                  q.align
                ],
              },
              q.s,
            )
          : h("rect", {
              key: i,
              x: q.x,
              y: q.y,
              width: q.w,
              height: q.h,
              fill: q.fill,
              stroke: q.line || q.fill,
              strokeWidth: 0.25,
            }),
      ),
    );
  };

  // ---- The school's own page, untouched, with the duties put in ----
  // The PDF is kept in the Sheet as text, in rows of the timetable tab, so that it can be used again whenever a duty changes
  const SCHOOL = "Sekolah Tinta",
    FOOT = "Sekolah Tinta BDAH003, BGAH009",
    LOGO = new URL(
      "logo-sekolah.png",
      (document.currentScript || {}).src || location.href,
    ).href;
  const PIECE = 45000,
    through = async (bytes, stream) =>
      new Uint8Array(
        await new Response(
          new Blob([bytes]).stream().pipeThrough(stream),
        ).arrayBuffer(),
      ),
    base64 = (bytes) => {
      let s = "";
      for (let i = 0; i < bytes.length; i += 32768)
        s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    };
  // `fail`: what was uploaded, newest first: [{ nama, masa, muka, sebahagian }]
  const pack = async (bytes, pages, fail) => {
    const gz = typeof CompressionStream === "function",
      s = base64(
        gz
          ? await through(bytes, new CompressionStream("gzip"))
          : new Uint8Array(bytes),
      ),
      n = Math.ceil(s.length / PIECE);
    return Array.from({ length: n }, (_, i) => ({
      nama: ORIGINAL,
      hari: i || !fail || !fail.length ? "" : JSON.stringify(fail),
      waktu: String(i + 1),
      mula: "",
      tamat: "",
      subjek: s.slice(i * PIECE, (i + 1) * PIECE),
      kelas: i ? "" : JSON.stringify(pages),
      bilik: i ? "" : gz ? "gzip" : "pdf",
      id: "",
    }));
  };
  // The list with one more file. `part`: only some of the teachers, put beside the file before it
  const addFail = (old, nama, muka, part) =>
    [
      {
        nama,
        masa: new Date().toISOString(),
        muka,
        ...(part && { sebahagian: true }),
      },
      ...(old || []),
    ].slice(0, 8);
  const ORIGINAL = "FAIL ASAL (jangan padam)";
  const failOf = (t) => {
    try {
      const l = JSON.parse(t || "[]");
      return Array.isArray(l) ? l.filter((f) => f && f.nama) : [];
    } catch {
      return [];
    }
  };
  // rows of the tab -> { rows: the lessons, file: { pages: { id: page }, bytes() } or null }
  const unpack = (all) => {
    const parts = all
        .filter((r) => r.nama === ORIGINAL)
        .sort((a, b) => a.waktu - b.waktu),
      rows = all.filter((r) => ![ORIGINAL, NEVER, EVERY].includes(r.nama));
    let file = null,
      got = null;
    if (parts.length)
      try {
        file = {
          pages: JSON.parse(parts[0].kelas),
          fail: failOf(parts[0].hari),
          bytes: () =>
            (got ||= (async () => {
              const raw = Uint8Array.from(
                atob(parts.map((r) => r.subjek).join("")),
                (c) => c.charCodeAt(0),
              );
              return parts[0].bilik === "gzip"
                ? through(raw, new DecompressionStream("gzip"))
                : raw;
            })()),
        };
      } catch (e) {
        console.error(e);
      }
    let never = [];
    try {
      never = JSON.parse(
        (all.find((r) => r.nama === NEVER) || {}).kelas || "[]",
      );
    } catch (e) {
      console.error(e);
    }
    let semua = USUAL;
    try {
      const r = all.find((r) => r.nama === EVERY);
      if (r) semua = JSON.parse(r.kelas);
    } catch (e) {
      console.error(e);
    }
    return { rows, file, never, semua };
  };
  // Teachers who are never given relief are kept as one more row of the tab: their ids, or "n:" and the timetable name
  const NEVER = "TIADA RELIEF (jangan padam)";
  // What is in everybody's timetable: one more row of the tab, or these when nothing was ever changed
  const EVERY = "UNTUK SEMUA (jangan padam)",
    USUAL = [
      { hari: "Monday", waktu: "0", nama: "Assembly Secondary" },
      { hari: "Friday", waktu: "0", nama: "Assembly Primary" },
    ];
  const packEvery = (list) =>
    JSON.stringify(list) === JSON.stringify(USUAL)
      ? []
      : [
          {
            nama: EVERY,
            hari: "",
            waktu: "",
            mula: "",
            tamat: "",
            subjek: "",
            kelas: JSON.stringify(list),
            bilik: "",
            id: "",
          },
        ];
  // A mark is an id (no class relief and no duty), "k!" + id (no class relief), "d!" + id (no duty),
  // or { who, hari, waktu, nama }: a period kept free for a teacher who is not on the duty list
  const ONE = /^[kd]!/;
  const marksOf = (never) => {
    const r = { k: new Set(), d: new Set() };
    (never || []).forEach((m) => {
      if (typeof m !== "string") return;
      if (ONE.test(m)) r[m[0]].add(m.slice(2));
      else {
        r.k.add(m);
        r.d.add(m);
      }
    });
    return r;
  };
  const marksTo = ({ k, d }) => [
    ...[...k].map((i) => (d.has(i) ? i : "k!" + i)),
    ...[...d].filter((i) => !k.has(i)).map((i) => "d!" + i),
  ];
  // Periods kept free for one teacher: no class relief and no duty then. For those on the duty list they are the
  // same rules as in the duty site's "Ubah duty" (off, with a period), so that there is one list only.
  const rulesOf = (settings) => {
    try {
      const l = JSON.parse((settings || {}).susun_arahan || "[]");
      return Array.isArray(l) ? l : [];
    } catch {
      return [];
    }
  };
  const isBlock = (r) =>
    !!r &&
    r.k === "off" &&
    !!r.who &&
    !!r.p &&
    !r.cat &&
    !r.place &&
    !r.level &&
    !r.t;
  const blocksOf = (settings, never) => [
    ...rulesOf(settings)
      .filter(isBlock)
      .flatMap((r) =>
        (r.days || DAYS).flatMap((hari) =>
          Array.from({ length: r.p[1] - r.p[0] + 1 }, (_, n) => ({
            who: r.who,
            hari,
            waktu: String(r.p[0] + n),
            nama: r.nama || "",
          })),
        ),
      ),
    ...(never || []).filter((m) => m && typeof m === "object"),
  ];
  // The rules with these blocks in place of the ones they had
  const withBlocks = (settings, blocks) => {
    const by = new Map();
    blocks.forEach((b) => {
      const k = JSON.stringify([b.who, b.waktu, b.nama]),
        r = by.get(k) || {
          k: "off",
          who: b.who,
          p: [+b.waktu, +b.waktu],
          days: [],
          ...(b.nama && { nama: b.nama }),
        };
      if (!r.days.includes(b.hari)) r.days.push(b.hari);
      by.set(k, r);
    });
    by.forEach((r) => r.days.sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b)));
    return JSON.stringify([
      ...rulesOf(settings).filter((r) => !isBlock(r)),
      ...by.values(),
    ]);
  };
  // When those periods are on that day: [[from, to], ...]
  const shut = (blocks, rows, who, hari) =>
    blocks
      .filter((b) => b.who === who && b.hari === hari)
      .flatMap((b) => {
        const same = rows.filter(
            (q) => String(q.waktu) === b.waktu && q.mula !== null,
          ),
          q = same.find((q) => q.hari === hari) || same[0];
        return q ? [[q.mula, q.tamat]] : [];
      });
  const packNever = (ids) =>
    ids.length
      ? [
          {
            nama: NEVER,
            hari: "",
            waktu: "",
            mula: "",
            tamat: "",
            subjek: "",
            kelas: JSON.stringify(ids),
            bilik: "",
            id: "",
          },
        ]
      : [];
  // Put the pages of a new file beside the pages already kept, for the teachers who are not in the new one
  const join = async (file, bytes, pages, fresh) => {
    const old = Object.entries(file.pages).filter(([id]) => !fresh.has(id));
    if (!old.length) return { bytes, pages };
    const kept = await file.bytes();
    if (!bytes) return { bytes: kept, pages: Object.fromEntries(old) };
    const L = await import("./pdf-lib.min.mjs"),
      out = await L.PDFDocument.create(),
      all = {};
    let n = 0;
    for (const [from, list] of [
      [kept, old],
      [bytes, Object.entries(pages)],
    ]) {
      const src = await L.PDFDocument.load(from),
        copies = await out.copyPages(
          src,
          list.map((q) => q[1] - 1),
        );
      list.forEach(([id], i) => {
        out.addPage(copies[i]);
        all[id] = ++n;
      });
    }
    return { bytes: await out.save(), pages: all };
  };
  // Take words off a page: out of the page's own drawing where they can be told apart, and under white where not.
  // -> the words that went with them, to be written again
  const wipe = (L, pg, words, all) => {
    const ctx = pg.doc.context,
      c = pg.node.Contents(),
      list = !c
        ? []
        : c instanceof L.PDFArray
          ? c.asArray().map((r) => ctx.lookup(r))
          : [c],
      near = (a, b) => Math.abs(a - b) < 1,
      gone = new Set();
    try {
      let m = null;
      const made = list.map((s) => {
        const raw = L.decodePDFRawStream(s).decode();
        let t = "";
        for (let i = 0; i < raw.length; i += 32768)
          t += String.fromCharCode(...raw.subarray(i, i + 32768));
        const n = "(-?[\\d.]+)\\s+";
        m ||= (
          new RegExp(`^[\\sq]*${n.repeat(6)}cm`).exec(t) || [
            0, 1, 0, 0, 1, 0, 0,
          ]
        )
          .slice(1, 7)
          .map(Number);
        t = t.replace(/\bBT\b[\s\S]*?\bET\b/g, (b) => {
          const at = [...b.matchAll(new RegExp(n.repeat(6) + "Tm", "g"))];
          if (at.length !== 1) return b;
          const e = +at[0][5],
            f = +at[0][6],
            x = m[0] * e + m[2] * f + m[4],
            y = m[1] * e + m[3] * f + m[5];
          if (!words.some((w) => near(w.x, x) && near(w.y, y))) return b;
          // one piece of text may hold everything on that line
          all
            .filter((w) => near(w.y, y) && w.x > x - 1)
            .forEach((w) => gone.add(w));
          return "";
        });
        return Uint8Array.from(t, (q) => q.charCodeAt(0));
      });
      if (gone.size)
        pg.node.set(
          L.PDFName.of("Contents"),
          ctx.obj(made.map((b) => ctx.register(ctx.flateStream(b)))),
        );
    } catch (e) {
      console.error(e);
      gone.clear();
    }
    for (const w of words)
      if (!gone.has(w))
        pg.drawRectangle({
          x: w.x - 1,
          y: w.y - w.size * 0.24,
          width: w.w + 2,
          height: w.size * 1.1,
          color: L.rgb(1, 1, 1),
        });
    return [...gone].filter((w) => !words.includes(w));
  };
  const EXTRA = 64; // width of the column for duties after the last period
  const stamp = async (people, o) => {
    const [bytes, lib, L] = await Promise.all([
        o.file.bytes(),
        pdfjs(),
        import("./pdf-lib.min.mjs"),
      ]),
      seen = await lib.getDocument({ data: bytes.slice() }).promise,
      src = await L.PDFDocument.load(bytes),
      out = await L.PDFDocument.create(),
      font = await out.embedFont(L.StandardFonts.Helvetica),
      bold = await out.embedFont(L.StandardFonts.HelveticaBold),
      logo = await fetch(LOGO)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => out.embedPng(b))
        .catch((e) => console.error("logo", e)),
      black = L.rgb(0, 0, 0),
      ink = L.rgb(0.08, 0.2, 0.55),
      tint = L.rgb(0.86, 0.92, 1);
    out.setTitle(
      people.length === 1 ? `Jadual ${people[0].name}` : "Jadual guru",
    );
    // the teachers' own pages are copied in one go, so that what they share is kept once
    const mine = people.filter((t) => o.file.pages[t.id]),
      copies = await out.copyPages(
        src,
        mine.map((t) => o.file.pages[t.id] - 1),
      );
    for (const t of people) {
      if (!mine.includes(t)) {
        const own = await L.PDFDocument.load(
          drawPdf([t], o).output("arraybuffer"),
        );
        out.addPage((await out.copyPages(own, [0]))[0]);
        continue;
      }
      const pg = out.addPage(copies[mine.indexOf(t)]),
        g = await readPage(lib, await seen.getPage(o.file.pages[t.id]));
      const lines = await uprights(lib, await seen.getPage(o.file.pages[t.id]));
      // the file says another school's name: this is Sekolah Tinta. The date at the foot becomes that of this download.
      {
        const write = (s, w) =>
            pg.drawText(s, {
              x: w.x,
              y: w.y,
              size: w.size,
              font,
              color: black,
            }),
          date = o.versi
            ? g.made.filter((w) => /generated|dijana/i.test(w.s)).slice(0, 1)
            : [],
          // the name of the timetable program gives way to the school's own
          maker = g.made.filter(
            (w) => !date.includes(w) && /asc timetables/i.test(w.s),
          ),
          big = Math.max(...g.high.map((w) => w.size)),
          name = g.high
            .filter((w) => w.size > big * 0.6 && !/^\d{1,2}$/.test(w.s))
            .sort((a, b) => a.x - b.x);
        // the logo goes in the corner above the table; a long name moves aside for it, and gets smaller where it has to
        let spot = null,
          moved = null;
        // (a name too long for the page brings the page's own edges along as lines)
        const table = lines.filter((l) => name[0] && l[2] < name[0].y);
        if (logo && table.length) {
          const left = Math.min(...table.map((l) => l[0])),
            right = Math.max(...table.map((l) => l[0])),
            top = Math.max(...table.map((l) => l[2])),
            k = Math.min(
              (pg.getHeight() - top - 12) / logo.height,
              130 / logo.width,
            ),
            edge = right - logo.width * k - 16;
          if (k > 0)
            spot = {
              x: right - logo.width * k,
              y: top + 5,
              width: logo.width * k,
              height: logo.height * k,
            };
          if (spot && name.some((w) => w.x + w.w > edge)) {
            const s = name.map((w) => w.s).join(" "),
              size = Math.min(
                big,
                (edge - left) / font.widthOfTextAtSize(s, 1),
              );
            moved = {
              s,
              x: (left + edge - font.widthOfTextAtSize(s, size)) / 2,
              y: name[0].y,
              size,
            };
          }
        }
        const off = [...g.school, ...date, ...maker, ...(moved ? name : [])];
        if (off.length)
          wipe(L, pg, off, [...g.school, ...g.made, ...name]).forEach((w) =>
            write(w.s, w),
          );
        if (g.school[0]) write(SCHOOL, g.school[0]);
        for (const w of maker)
          write(FOOT, {
            ...w,
            x: w.x + w.w - font.widthOfTextAtSize(FOOT, w.size),
          });
        if (moved) write(moved.s, moved);
        if (spot) pg.drawImage(logo, spot);
        if (date[0])
          write(`Timetable generated: ${o.date}   ${o.versi}`, date[0]);
        else if (o.versi)
          pg.drawText(`Timetable generated: ${o.date}   ${o.versi}`, {
            x: 12,
            y: 8,
            size: 9,
            font,
            color: black,
          });
      }
      const put = (parts, x, y, w, ht, color) => {
        // parts: [text, size, bold], shrunk together until they fit
        let L2;
        for (let k = 1; k > 0.45; k -= 0.05) {
          L2 = parts.flatMap(([s, z, b]) => {
            const f = b ? bold : font,
              r = [];
            for (const word of s.split(" ")) {
              const q = r[r.length - 1];
              if (q && f.widthOfTextAtSize(q + " " + word, z * k) <= w)
                r[r.length - 1] += " " + word;
              else r.push(word);
            }
            return r.map((q) => [q, z * k, f]);
          });
          if (
            L2.reduce((n, q) => n + q[1] * 1.2, 0) <= ht &&
            L2.every((q) => q[2].widthOfTextAtSize(q[0], q[1]) <= w)
          )
            break;
        }
        let at = y + ht - (ht - L2.reduce((n, q) => n + q[1] * 1.2, 0)) / 2;
        for (const [s, z, f] of L2) {
          pg.drawText(s, {
            x: x + (w - f.widthOfTextAtSize(s, z)) / 2,
            y: at - z * 0.95,
            size: z,
            font: f,
            color,
          });
          at -= z * 1.2;
        }
      };
      const from = g.heads[0].t && g.heads[0].t[0],
        last = g.heads[g.heads.length - 1],
        until = last.t && last.t[1],
        out_ = (q) => from === null || !q || q[0] >= until || q[1] <= from,
        // only on the page of a teacher who has such a duty
        far = dutiesOf(t.id, o.slots).filter((q) => out_(q.t));
      // sides of the period columns
      const mid = g.heads.slice(1).map((k, i) => (k.cx + g.heads[i].cx) / 2),
        half = (mid[0] - g.heads[0].cx) | 0,
        near = (x) => {
          const l = lines
            .map((q) => q[0])
            .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
          return l !== undefined && Math.abs(l - x) < 6 ? l : x;
        },
        side = [
          g.heads[0].cx - half,
          ...mid,
          last.cx + (last.cx - mid[mid.length - 1]),
        ].map(near),
        end = side[side.length - 1],
        cross = lines.filter((l) => Math.abs(l[0] - end) < 1),
        top = Math.max(...cross.map((l) => l[2]), g.heads[0].y + 20),
        foot = Math.min(...g.area.map((a) => a.lo)),
        rowTop = g.area[0].hi;
      if (far.length) {
        const { x, y, width, height } = pg.getMediaBox();
        pg.setMediaBox(x, y, width + EXTRA, height);
        pg.setCropBox(x, y, width + EXTRA, height);
        const line = (x1, y1, x2, y2, thickness) =>
          pg.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness,
            color: black,
          });
        line(end, top, end + EXTRA, top, 1.4);
        line(end, rowTop, end + EXTRA, rowTop, 1.4);
        line(end, foot, end + EXTRA, foot, 1.4);
        line(end + EXTRA, top + 0.7, end + EXTRA, foot - 0.7, 1.4);
        g.area.slice(1).forEach((a) => line(end, a.hi, end + EXTRA, a.hi, 0.5));
        const one = (l) => (new Set(l).size === 1 ? l[0] : ""),
          when = one(far.map((q) => (q.t ? q.t.map(show).join(" - ") : "")));
        put(
          [[one(far.map((q) => q.jenis)) || "Duty", 11]],
          end + 2,
          g.heads[0].y + 8,
          EXTRA - 4,
          top - g.heads[0].y - 8,
          black,
        );
        if (when)
          put([[when, 6.5]], end + 2, g.heads[0].y - 2.5, EXTRA - 4, 9, black);
        if (!o.versi)
          put([[`Duty: ${o.date}`, 8]], end, foot - 11, EXTRA, 10, black);
      }
      for (const a of g.area) {
        for (const e of forWhom(o.semua, t.id)) {
          const i = g.heads.findIndex((k) => String(k.n) === e.waktu);
          if (i < 0 || e.hari !== a.hari) continue;
          // a class of their own stays as it is
          if (
            a.text.some((z) => z.x < side[i + 1] - 1 && z.x + z.w > side[i] + 1)
          )
            continue;
          put(
            [[e.nama, 12]],
            side[i] + 1.5,
            a.lo + 2,
            side[i + 1] - side[i] - 3,
            a.hi - a.lo - 4,
            black,
          );
          // a duty at the same time goes below these words
          a.text.push({
            s: e.nama,
            x: side[i] + 2,
            w: side[i + 1] - side[i] - 4,
            y: (a.hi + a.lo) / 2 - 10,
            size: 8,
          });
        }
        const list = dutiesOf(t.id, o.slots).filter((q) => q.hari === a.hari),
          spots = new Map();
        for (const q of list) {
          let i = -1,
            j = -1;
          if (!out_(q.t)) {
            const share = g.heads.map(
                (k) => Math.min(k.t[1], q.t[1]) - Math.max(k.t[0], q.t[0]),
              ),
              most = Math.max(...share),
              on = share.flatMap((v, n) =>
                v >= Math.min(10, most) ? [n] : [],
              );
            i = on[0];
            j = on[on.length - 1];
          }
          const key = i + "," + j;
          spots.set(key, [...(spots.get(key) || []), q]);
        }
        for (const [key, l] of spots) {
          const [i, j] = key.split(",").map(Number),
            x = (i < 0 ? end : side[i]) + 2,
            w = (i < 0 ? end + EXTRA : side[j + 1]) - 2 - x,
            under = a.text.filter(
              (z) => i >= 0 && z.x < x + w && z.x + z.w > x && z.s,
            ),
            // a class in the same place keeps its words; the duty goes below them
            hi = under.length
              ? Math.min(...under.map((z) => z.y - z.size * 0.12)) - 1
              : a.hi - 2.5,
            ht = Math.max(9, hi - a.lo - 2.5) / l.length;
          l.forEach((q, n) => {
            const y = a.lo + 2.5 + (l.length - 1 - n) * ht,
              h2 = ht - (l.length > 1 ? 1 : 0),
              level = q.level.split(" · ")[0];
            pg.drawRectangle({
              x,
              y,
              width: w,
              height: h2,
              color: tint,
              borderColor: ink,
              borderWidth: 0.8,
            });
            put(
              [
                [
                  i < 0 && far.every((f) => f.jenis === q.jenis) ? "" : q.jenis,
                  9,
                  true,
                ],
                h2 > 26 && [q.tempat, i < 0 ? 9 : 8, i < 0],
                h2 > 40 && level && [level, 6.5],
                h2 > 14 && i >= 0 && q.t && [q.t.map(show).join("-"), 6.5],
              ].filter((v) => v && v[0]),
              x + 1.5,
              y + 0.5,
              w - 3,
              h2 - 1,
              ink,
            );
          });
        }
      }
    }
    return out.save();
  };
  // -> the bytes of a PDF with a page for each teacher
  const makePdf = async (people, o) =>
    o.file
      ? stamp(people, o)
      : new Uint8Array(drawPdf(people, o).output("arraybuffer"));
  const Preview = ({ h, D, person, data }) => {
    const ref = D.useRef(null),
      own = data.file && data.file.pages[person.id],
      [state, setState] = D.useState("Memuatkan jadual...");
    D.useEffect(() => {
      if (!own) return;
      let off = false;
      (async () => {
        const lib = await pdfjs(),
          bytes = await stamp([person], data),
          p = await (await lib.getDocument({ data: bytes }).promise).getPage(1),
          v = p.getViewport({ scale: 2.2 }),
          c = ref.current;
        if (off || !c) return;
        c.width = v.width;
        c.height = v.height;
        await p.render({
          canvas: c,
          canvasContext: c.getContext("2d"),
          viewport: v,
        }).promise;
        if (!off) setState("");
      })().catch((e) => {
        console.error(e);
        if (!off) setState("Jadual tidak dapat dipaparkan. Cuba muat turun.");
      });
      return () => {
        off = true;
      };
    }, []);
    if (!own) return h(Drawn, { h, person, data });
    return h(
      D.Fragment,
      null,
      state && h("p", { role: "status" }, state),
      h("canvas", {
        ref,
        role: "img",
        "aria-label": "Jadual " + person.name,
        hidden: !!state,
      }),
    );
  };

  // One day's relief on A4: classes first, then duties, each absent teacher once at the side
  const reliefPdf = ({ title, absent, classes, duties }) => {
    const doc = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true }),
      COLS = [12, 56, 92, 114, 146],
      END = 198;
    let y = 18;
    const put = (s, x, size, bold, w) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      return doc.splitTextToSize(String(s || ""), w || 180);
    };
    doc.setTextColor("#18181b");
    doc.text(put("Relief dan ganti duty", 12, 20, true), 12, y);
    doc.text(put(title, 12, 13), 12, (y += 8));
    const who = put("Tidak hadir: " + absent.join(", "), 12, 10.5, false, 186);
    doc.text(who, 12, (y += 8));
    y += who.length * 4.6 + 4;
    const table = (heads, rows) => {
      const head = () => {
        doc.setFillColor("#e4e4e7");
        doc.rect(12, y, END - 12, 8, "F");
        heads.forEach((s, i) =>
          doc.text(put(s, 0, 9.5, true), COLS[i] + 1.5, y + 5.4),
        );
        y += 8;
      };
      if (y > 260) {
        doc.addPage();
        y = 16;
      }
      head();
      const order = [...new Set(rows.map((r) => r.out))].flatMap((o) =>
        rows.filter((r) => r.out === o),
      );
      let last = null;
      order.forEach((r) => {
        const cells = [r.out, ...r.cells].map((s, i) =>
            put(
              s,
              0,
              10.5,
              i === 0 || i === 4,
              (COLS[i + 1] || END) - COLS[i] - 3,
            ),
          ),
          ht = Math.max(...cells.map((c) => c.length)) * 4.6 + 4;
        if (y + ht > 285) {
          doc.addPage();
          y = 16;
          head();
          last = null;
        }
        doc.setDrawColor(last === r.out ? "#e4e4e7" : "#71717a");
        doc.line(last === r.out ? COLS[1] : 12, y, END, y);
        cells.forEach((c, i) => {
          if (i === 0 && last === r.out) return;
          doc.setFont("helvetica", i === 0 || i === 4 ? "bold" : "normal");
          doc.text(c, COLS[i] + 1.5, y + 5.6);
        });
        last = r.out;
        y += ht;
      });
      doc.setDrawColor("#71717a");
      doc.line(12, y, END, y);
      y += 10;
    };
    if (classes.length)
      table(["Tidak hadir", "Waktu", "Subjek", "Kelas", "Relief"], classes);
    if (duties.length)
      table(["Tidak hadir", "Masa", "Duty", "Tempat", "Diganti oleh"], duties);
    return doc;
  };

  return {
    DAYS,
    HARI,
    mins,
    hhmm,
    show,
    read,
    reliefPdf,
    dutiesOf,
    lessonsOf,
    clashes,
    recordOf,
    nextVersion,
    notInTable,
    settle,
    makePdf,
    base64,
    hash,
    addFail,
    versionName,
    pack,
    packNever,
    marksOf,
    marksTo,
    blocksOf,
    withBlocks,
    shut,
    periodsOf,
    packEvery,
    join,
    unpack,
    Preview,
  };
})();
