/* Email: each teacher's own timetable, sent from the Google account that holds the Sheet.
   Addresses live in the Sheet (tab Email Guru) and come from the school's official list; nothing of them is kept here. */
"use strict";
window.Emel = ({ J, post, work, preview, pdfLib, data, fresh, took }) => {
  const $ = (i) => document.getElementById("em-" + i),
    make = (t, p = {}, ...k) => {
      const e = Object.assign(document.createElement(t), p);
      e.append(...k);
      return e;
    },
    { sound } = window.Nama;
  const TAJUK = "Jadual Waktu dan Duty 2027 ({versi}): {nama}",
    ISI = `Assalamualaikum dan salam sejahtera {nama},

Dengan hormatnya, bersama emel ini disertakan jadual waktu cikgu bagi tahun 2027, versi {versi}.

{duty}

Untuk makluman dan tindakan cikgu:

1. Duty Master boleh dilihat di One Stop Center.
2. Sila ikuti relief dan duty setiap hari di group Tinta Family dan di Duty Master.
3. Sila sync Duty Master dengan kalendar cikgu. Buka Duty Master, tekan Search, pilih nama cikgu, kemudian tekan "Sync to Google Calendar" pada setiap duty.

Sekiranya terdapat pertanyaan atau pembetulan, sila maklumkan kepada saya. Kerjasama dan komitmen cikgu amat dihargai.

Sekian, terima kasih.

Yang benar,
{tandatangan}`,
    SAIN = "{tandatangan}",
    KEY = "relief-emel";
  const valid = (e) =>
    /^[^\s@,;<>=+'-][^\s@,;<>]*@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e);
  let list = [], // { id, row, name, full, email, duty, tanda, jam, lama, saran }
    rasmi = null, // the official list, once it was read
    versi = "V1",
    filter = "semua",
    edit = null,
    seen = "",
    busy = false,
    stop = false,
    sign = "";
  const pick = new Set();

  // ---- Who, and what each was last sent ----
  const date = () => {
    const [y, m, d] = new Date(Date.now() + 288e5)
      .toISOString()
      .slice(0, 10)
      .split("-")
      .map(Number);
    return `${d}/${m}/${y}`;
  };
  const sentOf = (e) => {
    try {
      return JSON.parse(e.hantar) || {};
    } catch {
      return {};
    }
  };
  // The teacher's line in the Sheet: by id, or by name for someone who is or was not on the duty list
  const rowOf = (p, mails) => {
    const id = mails.find((e) => e.id === p.id),
      name = mails.find((e) => e.nama === p.name && e.alamat);
    return (
      (id && id.alamat && id) ||
      name ||
      id ||
      mails.find((e) => e.nama === p.name) || { id: p.id, alamat: "" }
    );
  };
  // Every row under the id it goes by here, also of those who are only in the timetable
  const rowsBy = (rows) => rows.map((q) => ({ ...q, id: q.who }));
  const record = (p, d) => J.recordOf(p.id, d.slots, rowsBy(d.rows), d.semua);
  // The same number is used on for as long as nothing in the timetables or duties has changed since it was emailed
  const number = (d) => {
    const all = J.hash(
        JSON.stringify(d.people.map((p) => [p.id, record(p, d)]).sort()),
      ),
      same = d.email
        .map(sentOf)
        .find((s) => s.tanda === all && s.v && s.v.length),
      next = J.nextVersion(d.email, d.rows);
    return same
      ? { v: same.v, f: next.f, all, name: J.versionName(same.v) }
      : { ...next, all };
  };
  const words = (t) =>
    (t.match(/[A-Za-z'’]+/g) || [])
      .map((w) => sound(w.replace(/['’]/g, "")))
      .filter((w) => !/^(bin|binti|bt|bte)$/.test(w))
      .map((w) => w.replace(/^(noor|nur)/, "nor"));
  const TITLE = /^(tc|teacher|cikgu|sir|us|u|ust|ustaz|ustzh|ustazah)\.?\s+/i;
  const nick = (t) => words(t.replace(TITLE, "")).join("");
  // Whose is each line of the official list? By the whole name in the timetable, else by the name they go by.
  // Only when it fits one line and one teacher: an address is never guessed.
  const match = () => {
    const taken = new Map(),
      found = new Map();
    for (const how of [
      (c, r) => {
        const w = words(c.full);
        return w.length > 1 && w.every((x) => r.w.includes(x));
      },
      (c, r) => r.nick && r.nick === nick(c.name),
    ])
      for (const c of list) {
        if (found.has(c.id)) continue;
        const l = rasmi.filter((r) => how(c, r));
        if (l.length !== 1) continue;
        found.set(c.id, l[0]);
        taken.set(l[0], (taken.get(l[0]) || 0) + 1);
      }
    for (const c of list) {
      const r = found.get(c.id);
      c.saran =
        r &&
        taken.get(r) === 1 &&
        valid(r.email) &&
        r.email.toLowerCase() !== c.email.toLowerCase()
          ? r.email
          : "";
    }
  };
  // "CUE DOOR" is written Cue Door in a letter, and 03:30 pm - 04:30 pm is 3:30-4:30
  const place = (t) =>
      t === t.toUpperCase()
        ? t.toLowerCase().replace(/(^|[\s(/])[a-z]/g, (x) => x.toUpperCase())
        : t,
    hours = (q) =>
      q.t && q.t[1]
        ? q.t
            .map(
              (m) =>
                `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")}`,
            )
            .join("\u2011")
        : q.masa;
  const read = () => {
    const d = data();
    $("lamaKod").hidden = d.ready || !d.people.length;
    $("kosong").hidden = !!d.people.length;
    $("kerja").hidden = $("ayat").hidden = !d.ready || !d.people.length;
    if (!d.ready || !d.people.length) return false;
    versi = number(d).name;
    list = d.people
      .map((p) => {
        const e = rowOf(p, d.email),
          rec = record(p, d),
          s = sentOf(e);
        return {
          p,
          id: p.id,
          row: e.id,
          name: p.name,
          full: p.full || p.name,
          email: e.alamat,
          rec,
          duty: J.dutiesOf(p.id, d.slots)
            .filter((q) => !q.extra)
            .map(
              (q) =>
                `${J.HARI[J.DAYS.indexOf(q.hari)]}: ${[q.jenis, place(q.tempat), hours(q)].filter(Boolean).join(", ")}`,
            ),
          jam: s.masa || "",
          // changed since it was emailed
          beza: !!s.masa && s.isi !== J.hash(JSON.stringify(rec)),
          saran: "",
        };
      })
      .sort((a, b) =>
        a.name.replace(TITLE, "").localeCompare(b.name.replace(TITLE, "")),
      );
    if (rasmi) match();
    [...pick].forEach((i) => {
      const c = list.find((q) => q.id === i);
      if (!c || !c.email) pick.delete(i);
    });
    if (!list.some((c) => c.id === seen)) seen = list[0].id;
    return true;
  };
  const save = async (l) => {
    took(
      await post("simpanEmail", {
        senarai: l.map(([c, email]) => ({ id: c.row, nama: c.name, email })),
      }),
    );
    read();
  };
  // The official list: empty addresses are filled in from it, different ones are only shown
  const check = async () => {
    const say = (t, bad) => {
      $("baru").textContent = t;
      $("baru").className = bad ? "warn" : "ok";
    };
    try {
      rasmi = (await post("dataRasmi")).rasmi.map((r) => ({
        ...r,
        w: words(r.nama),
        nick: nick(r.tc || (TITLE.test(r.nama) ? r.nama : "")),
      }));
      match();
      const l = list
        .filter((c) => !c.email && c.saran)
        .map((c) => [c, c.saran]);
      if (l.length) await save(l);
      const none = list.filter((c) => !c.email).length,
        other = list.filter((c) => c.saran).length;
      say(
        [
          l.length
            ? `Email baru daripada data rasmi: ${l.map(([c]) => c.name).join(", ")}.`
            : "Sudah ikut data rasmi cikgu.",
          none && `${none} cikgu belum ada email.`,
          other && `${other} email berbeza daripada data rasmi.`,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (x) {
      say(x.message, true);
    }
    draw();
  };

  // ---- The letter ----
  const fill = (s, c) =>
    s
      .split("\n")
      // without duties there is nothing to put into a calendar
      .filter((l) => c.duty.length || !l.includes("Sync to Google Calendar"))
      .join("\n")
      .replaceAll("{nama}", c.name)
      .replaceAll("{versi}", versi)
      .replaceAll(
        "{duty}",
        c.duty.length
          ? "Duty mingguan cikgu sudah dimasukkan dalam jadual tersebut:\n" +
              c.duty.map((d) => "• " + d).join("\n")
          : "Buat masa ini cikgu tiada duty mingguan.",
      );
  const text = (c) => {
    const t = fill($("tIsi").value, c);
    return t.includes(SAIN) ? t : t.trimEnd() + "\n\n" + SAIN;
  };
  const signer = () => $("sNama").value.trim() || "SIR AKMAL";
  const block = () =>
    make(
      "span",
      { className: "sain" },
      sign
        ? make("img", { src: sign, alt: "Tandatangan" })
        : make("i", { textContent: "Tandatangan Sir" }),
      make("b", { textContent: signer() }),
      make("span", { textContent: "Duty Sistem" }),
    );
  const pdfOf = (c, d, name) =>
    J.makePdf([c.p], {
      slots: d.slots,
      rows: d.rows,
      file: d.file,
      semua: d.semua,
      date: date(),
      versi: name,
    });
  let turn = 0,
    drawn = "";
  const paper = async (c) => {
    const key = c.id + versi + JSON.stringify(c.rec);
    if (key === drawn) return;
    const me = ++turn,
      cv = $("gambar");
    cv.style.opacity = 0.35;
    await new Promise((r) => setTimeout(r, 150)); // names passed over quickly are not drawn
    if (me !== turn) return;
    let task;
    try {
      const bytes = await pdfOf(c, data(), versi),
        lib = await pdfLib();
      if (me !== turn) return;
      task = lib.getDocument({ data: bytes });
      const page = await (await task.promise).getPage(1),
        v = page.getViewport({
          scale: 1100 / page.getViewport({ scale: 1 }).width,
        });
      if (me !== turn) return;
      cv.width = v.width;
      cv.height = v.height;
      await page.render({ canvasContext: cv.getContext("2d"), viewport: v })
        .promise;
      drawn = key;
    } catch (e) {
      console.error(e);
    } finally {
      if (task) task.destroy();
      if (me === turn) cv.style.opacity = "";
    }
  };
  const fileOf = (c) =>
    `Jadual ${c.name.replace(/[^\w ()-]/g, "")} ${versi}.pdf`;
  const letter = () => {
    const c = list.find((q) => q.id === seen);
    $("siapa").value = seen;
    $("ke").textContent = c.email || "Belum ada email";
    $("tajuk").textContent = fill($("tTajuk").value, c);
    $("isi").replaceChildren(
      ...text(c)
        .split(SAIN)
        .flatMap((t, i) => (i ? [block(), t] : [t])),
    );
    $("gambar").setAttribute("aria-label", "Jadual " + c.name);
    $("fail").textContent = `Lampiran: ${fileOf(c)}. Tekan untuk besarkan.`;
    $("satu").textContent = "Hantar kepada " + c.name;
    $("satu").disabled = busy || !c.email;
    if (!$("ayat").offsetParent) return;
    paper(c);
  };

  // ---- The list ----
  const FILTERS = {
    semua: ["Semua", () => true],
    tiada: ["Tiada email", (c) => !c.email],
    belum: ["Belum dihantar", (c) => c.email && (!c.jam || c.beza)],
    siap: ["Sudah dihantar", (c) => c.jam && !c.beza],
  };
  const shown = () => {
    const q = $("cari").value.trim().toLowerCase();
    return list.filter(
      (c) =>
        FILTERS[filter][1](c) &&
        `${c.name} ${c.full} ${c.email}`.toLowerCase().includes(q),
    );
  };
  const target = () =>
    list.filter((c) => c.email && (!pick.size || pick.has(c.id)));
  const keepOne = (b, c, email) =>
    work(b, async () => {
      try {
        await save([[c, email]]);
        edit = null;
        draw();
      } catch (x) {
        $("kira").textContent = x.message;
      }
    });
  const line = (c) => {
    const tick = make("input", {
      type: "checkbox",
      checked: pick.has(c.id),
      disabled: busy || !c.email,
    });
    tick.setAttribute("aria-label", "Pilih " + c.name);
    tick.onchange = () => {
      tick.checked ? pick.add(c.id) : pick.delete(c.id);
      count();
    };
    const look = make(
      "button",
      { type: "button", className: "tengok", title: "Lihat email " + c.name },
      make("b", { textContent: c.name }),
      make("small", {
        textContent: c.email || "Belum ada email",
        className: c.email ? "" : "tiada",
      }),
    );
    if (c.jam)
      look.append(
        make("small", {
          className: c.beza ? "tiada" : "siap",
          textContent: c.beza
            ? `Jadual atau duty berubah sejak dihantar ${c.jam}`
            : "Dihantar " + c.jam,
        }),
      );
    look.onclick = () => {
      seen = c.id;
      letter();
      if (innerWidth < 960) $("ayat").scrollIntoView({ behavior: "smooth" });
    };
    const change = make("button", {
        type: "button",
        textContent: c.email ? "Ubah" : "Isi email",
        disabled: busy,
      }),
      send = make("button", {
        type: "button",
        textContent: c.jam ? "Hantar lagi" : "Hantar",
        disabled: busy || !c.email,
      });
    change.onclick = () => {
      edit = edit === c.id ? null : c.id;
      rows();
      const i = $("senarai").querySelector("form input");
      if (i) i.focus();
    };
    send.onclick = () => ask([c]);
    const li = make(
      "li",
      {},
      tick,
      look,
      make("div", { className: "aksi" }, change, send),
    );
    if (c.email && c.saran) {
      const use = make("button", {
        type: "button",
        textContent: "Guna",
        disabled: busy,
      });
      use.onclick = () => keepOne(use, c, c.saran);
      li.append(
        make(
          "p",
          { className: "saran" },
          make("span", { textContent: "Data rasmi: " + c.saran }),
          use,
        ),
      );
    }
    if (edit === c.id) {
      const i = make("input", {
          type: "text",
          inputMode: "email",
          value: c.email,
          placeholder: "nama@sekolah.my",
          autocomplete: "off",
        }),
        ok = make("button", { className: "go", textContent: "Simpan" });
      i.setAttribute("aria-label", "Email " + c.name);
      const f = make("form", { noValidate: true }, i, ok);
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = i.value.trim(),
          p = f.querySelector("p");
        if (p) p.remove();
        if (v && !valid(v))
          return void f.append(
            make("p", { textContent: "Alamat email itu tidak lengkap." }),
          );
        keepOne(ok, c, v);
      };
      li.append(f);
    }
    return li;
  };
  const count = () => {
    const s = target(),
      n = pick.size;
    $("kira").textContent = n
      ? `${n} cikgu dipilih`
      : `${s.length} ada email, ${list.length - s.length} belum ada`;
    $("hantar").textContent = n
      ? `Hantar kepada ${s.length} yang dipilih`
      : `Hantar kepada semua (${s.length})`;
    $("hantar").disabled = busy || !s.length;
    $("semak").disabled = busy;
    const v = shown().filter((c) => c.email);
    $("pilih").checked = v.length > 0 && v.every((c) => pick.has(c.id));
    $("pilih").disabled = busy || !v.length;
  };
  const rows = () => {
    const y = $("senarai").scrollTop,
      v = shown();
    $("senarai").replaceChildren(
      ...(v.length
        ? v.map(line)
        : [
            make("li", {
              className: "kosong",
              textContent: "Tiada cikgu dalam senarai ini.",
            }),
          ]),
    );
    $("senarai").scrollTop = y;
    $("tapis").replaceChildren(
      ...Object.entries(FILTERS).map(([k, [n, f]]) => {
        const b = make("button", {
          type: "button",
          textContent: `${n} ${list.filter(f).length}`,
        });
        b.setAttribute("aria-pressed", k === filter);
        b.onclick = () => {
          filter = k;
          rows();
        };
        return b;
      }),
    );
    count();
  };
  const draw = () => {
    $("siapa").replaceChildren(
      ...list.map((c) => make("option", { value: c.id, textContent: c.name })),
    );
    rows();
    letter();
  };

  // ---- Signature: a finger, a pen or the mouse. It stays until the page is closed and is never saved. ----
  const pad = $("pad"),
    pen = pad.getContext("2d");
  let strokes = [],
    now = null;
  const ink = () => {
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, pad.width, pad.height);
    pen.strokeStyle = "#0a1f5c";
    pen.lineWidth = 5;
    pen.lineCap = pen.lineJoin = "round";
    for (const g of strokes) {
      pen.beginPath();
      g.forEach(([x, y], i) => {
        if (!i) return pen.moveTo(x, y);
        const [a, b] = g[i - 1];
        pen.quadraticCurveTo(a, b, (a + x) / 2, (b + y) / 2);
      });
      pen.lineTo(...g[g.length - 1]);
      pen.stroke();
    }
    signed();
  };
  const signed = () => {
    $("ya").disabled = strokes.reduce((n, g) => n + g.length, 0) <= 5;
    $("padam").disabled = !strokes.length;
    $("petua").hidden = strokes.length > 0;
  };
  const point = (e) => {
    const r = pad.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * pad.width) / r.width,
      ((e.clientY - r.top) * pad.height) / r.height,
    ];
  };
  pad.onpointerdown = (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    now = [point(e)];
    strokes.push(now);
    ink();
  };
  pad.onpointermove = (e) => {
    if (!now) return;
    const l = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    now.push(...(l.length ? l : [e]).map(point));
    ink();
  };
  pad.onpointerup = pad.onpointercancel = () => {
    now = null;
  };
  $("padam").onclick = () => {
    strokes = [];
    ink();
  };

  // ---- Send ----
  const ask = (l) => {
    const none = list.filter((c) => !c.email),
      again = l.filter((c) => c.jam && !c.beza).length,
      one = l.length === 1;
    $("tanyaT").textContent = one
      ? `Hantar kepada ${l[0].name}?`
      : `Hantar kepada ${l.length} cikgu?`;
    $("tanyaI").textContent = [
      one
        ? `Jadual ini pergi ke ${l[0].email}.`
        : "Setiap cikgu dapat jadual masing-masing sahaja, dalam email yang berasingan.",
      again &&
        !one &&
        `${again} daripadanya sudah pernah dihantar dan akan dapat sekali lagi.`,
      !pick.size &&
        !one &&
        none.length &&
        `Tidak dihantar sebab belum ada email: ${none.map((c) => c.name).join(", ")}.`,
    ]
      .filter(Boolean)
      .join("\n\n");
    $("ya").onclick = () => {
      sign = pad.toDataURL("image/png");
      $("tanya").close();
      send(l.map((c) => c.id));
    };
    $("tanya").showModal();
    signed();
  };
  const send = async (ids) => {
    const bad = [];
    let sent = 0;
    busy = true;
    stop = false;
    edit = null;
    draw();
    $("maju").hidden = $("henti").hidden = ids.length < 2;
    $("hasil").textContent = "";
    const bar = $("maju").firstElementChild;
    bar.style.width = 0;
    try {
      // the duties published right now, and a number no other device has given
      $("kira").textContent = "Sediakan jadual terkini…";
      await fresh();
      read();
      const d = data(),
        ver = number(d);
      versi = ver.name;
      for (const id of ids) {
        if (stop) break;
        const c = list.find((q) => q.id === id);
        if (!c || !c.email) {
          bad.push([c ? c.name : id, "tiada email"]);
          continue;
        }
        $("kira").textContent =
          `Menghantar ${sent + bad.length + 1} daripada ${ids.length}: ${c.name}`;
        try {
          took(
            await post("hantarEmail", {
              id: c.row,
              tajuk: fill($("tTajuk").value, c),
              teks: text(c),
              penanda: signer(),
              sain: sign.split(",")[1],
              fail: fileOf(c),
              pdf: J.base64(await pdfOf(c, d, ver.name)),
              tanda: ver.all,
              isi: J.hash(JSON.stringify(c.rec)),
              versi: ver.v,
              rekod: JSON.stringify({ ...c.rec, v: ver.v, f: ver.f }),
            }),
          );
          sent++;
          pick.delete(id);
        } catch (x) {
          bad.push([c.name, x.message]);
          // nothing more can go out after these
          if (/Sesi|Had email|tidak dikenali|dihubungi/.test(x.message)) break;
        }
        bar.style.width = ((sent + bad.length) / ids.length) * 100 + "%";
      }
    } catch (x) {
      bad.push(["Belum dihantar", x.message]);
    }
    busy = false;
    $("maju").hidden = $("henti").hidden = true;
    read();
    draw();
    $("hasil").className = bad.length ? "warn" : "ok";
    $("hasil").textContent =
      (ids.length === 1 && sent
        ? `Siap. Email ${list.find((c) => c.id === ids[0]).name} sudah dihantar (${versi}).`
        : `${stop ? "Dihentikan. " : ""}${sent} daripada ${ids.length} email sudah dihantar${sent ? ` (${versi})` : ""}.`) +
      (bad.length
        ? " Tidak berjaya: " + bad.map(([n, t]) => `${n} (${t})`).join("; ")
        : "");
  };

  // ---- Buttons ----
  $("hantar").onclick = () => ask(target());
  $("satu").onclick = () => ask([list.find((c) => c.id === seen)]);
  $("tak").onclick = () => $("tanya").close();
  $("henti").onclick = () => {
    stop = true;
    $("henti").hidden = true;
  };
  $("semak").onclick = (e) => work(e.target, check);
  $("pilih").onchange = () => {
    shown()
      .filter((c) => c.email)
      .forEach((c) =>
        $("pilih").checked ? pick.add(c.id) : pick.delete(c.id),
      );
    rows();
  };
  $("cari").oninput = rows;
  $("siapa").onchange = () => {
    seen = $("siapa").value;
    letter();
  };
  $("lampiran").onclick = () => {
    const c = list.find((q) => q.id === seen);
    preview(() => pdfOf(c, data(), versi), { jadual: true, save: fileOf(c) });
  };
  $("ubah").onclick = () => {
    const open = $("tulis").hidden;
    $("tulis").hidden = !open;
    $("ubah").setAttribute("aria-expanded", open);
    $("ubah").textContent = open ? "Tutup" : "Ubah ayat";
  };
  const wording = (t, i) => {
    $("tTajuk").value = t;
    $("tIsi").value = i;
  };
  $("tTajuk").oninput =
    $("tIsi").oninput =
    $("sNama").oninput =
      () => {
        letter();
        try {
          localStorage.setItem(
            KEY,
            JSON.stringify([$("tTajuk").value, $("tIsi").value]),
          );
        } catch {}
      };
  $("asal").onclick = () => {
    wording(TAJUK, ISI);
    try {
      localStorage.removeItem(KEY);
    } catch {}
    letter();
  };
  let mine = null;
  try {
    mine = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  wording(...(Array.isArray(mine) ? mine : [TAJUK, ISI]));
  ink();
  addEventListener("beforeunload", (e) => busy && e.preventDefault());

  // The script for the Sheet, ready before the button is pressed: a phone only lets a press copy at once
  let kod = "";
  const fetchKod = async () => {
    try {
      const r = await fetch("../apps-script/Kod.gs", { cache: "no-store" });
      if (r.ok) kod = await r.text();
    } catch {}
  };
  $("salin").onclick = async () => {
    try {
      if (!kod) await fetchKod();
      if (!kod) throw new Error();
      await navigator.clipboard.writeText(kod);
      $("salinT").textContent = "Sudah disalin.";
    } catch {
      $("salinT").textContent = "Tak dapat disalin. Cuba tekan sekali lagi.";
    }
  };

  let checked = 0;
  return {
    busy: () => busy,
    // new data came in
    update: () => {
      if (!busy && !edit && !$("tanya").open && read()) draw();
    },
    open: () => {
      if (busy) return;
      if (!read()) {
        if (!$("lamaKod").hidden && !kod) fetchKod();
        return;
      }
      draw();
      // the official list is looked at each time the page is opened, at most once a minute
      if (Date.now() - checked < 60000) return;
      checked = Date.now();
      work($("semak"), check);
    },
  };
};
