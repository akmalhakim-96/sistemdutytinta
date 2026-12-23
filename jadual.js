/* Jadual guru: baca jadual waktu (aSc XML atau PDF), gabungkan duty semasa, lukis ke PDF. */
"use strict";
window.JadualGuru = (() => {
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    HARI = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat"],
    DUTY = {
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
      rows = [];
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
      const cells = [];
      if (cut.length > 2)
        for (let k = 1; k < cut.length; k++) cells.push([cut[k - 1], cut[k]]);
      else {
        guess = true;
        heads.forEach((k) => cells.push([k.cx - step / 2, k.cx + step / 2]));
      }
      for (const [a, b] of cells) {
        const got = inRow.filter((t) => t.cx > a && t.cx <= b),
          on = heads.filter((k) => k.cx > a && k.cx < b);
        if (!got.length || !on.length) continue;
        const kelas = got.filter((t) => CLASS.test(t.s)),
          rest = got
            .filter((t) => !CLASS.test(t.s))
            .sort((p, q) => q.size - p.size || q.y - p.y);
        if (
          !kelas.length &&
          rest.every((t) =>
            /^(break|rehat|lunch|zuhur|play ?time|recess)$/i.test(t.s),
          )
        )
          continue;
        // a subject in several words keeps one size
        const sub = rest
            .filter((t) => t.size > rest[0].size - 0.6)
            .sort((p, q) => q.y - p.y || p.x - q.x),
          oneSize = sub.length === rest.length && rest.length > 1;
        for (const k of on)
          rows.push({
            hari: DAYS[i],
            waktu: k.n,
            mula: k.t && k.t[0],
            tamat: k.t && k.t[1],
            subjek: (oneSize ? sub.slice(0, 1) : sub).map((t) => t.s).join(" "),
            kelas: [...new Set(kelas.map((t) => t.s))].join(", "),
            bilik: (oneSize
              ? sub.slice(1)
              : rest.filter((t) => !sub.includes(t))
            )
              .map((t) => t.s)
              .join(" "),
          });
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
    return {
      rows,
      heading,
      guess,
      periods: heads.map((k) => ({
        waktu: k.n,
        mula: k.t && k.t[0],
        tamat: k.t && k.t[1],
      })),
    };
  };
  const readPdf = async (buf, known) => {
    const lib = await import("./pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "pdf.worker.min.mjs",
      document.baseURI,
    ).href;
    const doc = await lib.getDocument({ data: buf }).promise,
      rows = [],
      names = [],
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
      guess = guess || p.guess;
      p.rows.forEach((r) => rows.push({ nama, ...r }));
    }
    return { rows, names, missed, guess, scan: !text };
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
  // What a teacher was last given, in words that can be compared and shown
  const recordOf = (id, slots, rows) => ({
    d: dutiesOf(id, slots).map(
      (d) =>
        `${HARI[DAYS.indexOf(d.hari)]}, ${d.jenis} ${d.tempat}${d.level ? " (" + d.level + ")" : ""}, ${d.masa}`,
    ),
    j: hash(JSON.stringify(lessonsOf(id, rows))),
  });
  const hash = (s) => {
    let n = 5381;
    for (let i = 0; i < s.length; i++) n = ((n * 33) ^ s.charCodeAt(i)) >>> 0;
    return n.toString(36);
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
  const page = (doc, { name, id, slots, rows, date }) => {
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
    const lessons = lessonsOf(id, rows),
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
    text("Dikemas kini " + date, 287, 26, 10, {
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
        ? `Duty seminggu (${duties.length})`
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
  const makePdf = (people, o) => {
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
  const Preview = ({ h, person, data }) => {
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
    makePdf,
    Preview,
  };
})();
