// Duty Master, Sekolah Tinta. Data: Google Sheet melalui apps-script/Kod.gs. URL sambungan: config.js.
(() => {
  const copy = (o) => JSON.parse(JSON.stringify(o));
  // Nama cikgu huruf besar, kecuali gelaran "Ust" dan "Ustzh"
  const namaKemas = (n) =>
    n
      .trim()
      .replace(/\s+/g, " ")
      .toUpperCase()
      .replace(/^(USTAZAH|USTZH)\b\.?/, "Ustzh")
      .replace(/^(USTAZ|UST)\b\.?/, "Ust");
  const D = React,
    h = React.createElement;
  const x = {
    Fragment: React.Fragment,
    jsx: (t, { children: c, ...p }, k) =>
      h(t, k === undefined ? p : { ...p, key: k }, c),
    jsxs: (t, { children: c, ...p }, k) =>
      h(t, k === undefined ? p : { ...p, key: k }, ...c),
  };
  const Vt =
    (n, e) =>
    ({ className: c = "", size: s = 24, ...p }) =>
      h(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          width: s,
          height: s,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": true,
          ...p,
          className: `lucide lucide-${n} ${c}`,
        },
        ...e.map(([t, a]) => {
          const { key, ...r } = a;
          return h(t, { ...r, key });
        }),
      );
  // localStorage with a memory fallback
  const mem = {},
    LS = {
      getItem(k) {
        try {
          return localStorage.getItem("duty_" + k);
        } catch {
          return k in mem ? mem[k] : null;
        }
      },
      setItem(k, v) {
        try {
          localStorage.setItem("duty_" + k, v);
        } catch {
          mem[k] = String(v);
        }
      },
      removeItem(k) {
        try {
          localStorage.removeItem("duty_" + k);
        } catch {
          delete mem[k];
        }
      },
    };

  // ---- Google Sheet, through the Apps Script web app named in config.js ----
  // Shown at the bottom of every page. Goes up by one with every big update.
  // the number in this file's own address, which .githooks/pre-commit raises
  const VERSION =
    (/\?v=(V[\d.]+)/.exec(document.currentScript?.src) || [])[1] || "";
  const DEFAULTS = {
    schoolName: "SEKOLAH TINTA",
    logoUrl: "logo.png",
    primaryColor: "#2563eb",
    backgroundUrl: "",
    musicUrl: "",
    masterTitle: "DUTY",
    masterSubtitle: "SEMUA GURU",
    fireworksEnabled: false,
    fireworksDuration: 10,
    fireworksType: "dots",
    fireworksEmoji: "✨",
    fireworksImageUrl: "",
  };
  const URL_API = (window.DUTY_API || "").trim(),
    MASTER = "\u0000master";
  let token = null,
    roster = null,
    version = "",
    link = URL_API ? "loading" : "unset";
  const tick = () => dispatchEvent(new Event("dm-tick"));
  const call = async (body) => {
    if (!URL_API) throw new Error("Website belum disambung ke Google Sheet.");
    let r;
    // text/plain keeps this a simple request, which Apps Script can answer across origins
    try {
      r = await fetch(
        body ? URL_API : URL_API + "?v=" + encodeURIComponent(version),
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
    if (!r.ok)
      throw Object.assign(new Error(r.ralat || "Ralat tidak diketahui."), {
        ended: !!r.sesiTamat,
      });
    return r;
  };
  // One-day replacements ("cikgu ganti") live in the Jadual tab as extra rows whose ID is
  // ganti|slot|date|absent teacher. They are kept apart from the weekly roster everywhere else.
  // ganti|papan|date is the relief board on the school TV (relief/tv/). It is carried along as it is.
  // Two more kinds are kept the same way: ganti|giliran|date holds the Arrival turns of one day (names in the order of
  // the places), and ganti|cuti|date a day without school, with the reason in the group column.
  const Turns = window.Giliran;
  const isSub = (s) => String(s.id).startsWith("ganti|");
  // The script behind the Sheet only knows the first six duties and drops rows of any other. A newer duty is
  // therefore written as Breakfast with "jenis:..." in the group column, and turned back here.
  const NEWER = ["kahfi", "program"],
    KIND = /\s*jenis:(\S+)/;
  const fromSheet = (s) => {
    const kind = (KIND.exec(s.group || "") || [])[1];
    return NEWER.includes(kind)
      ? { ...s, categoryId: kind, group: s.group.replace(KIND, "") }
      : s;
  };
  const toSheet = (s) =>
    NEWER.includes(s.categoryId)
      ? {
          ...s,
          categoryId: "breakfast",
          group: `${s.group || ""} jenis:${s.categoryId}`.trim(),
        }
      : s;
  const takeState = (st) => {
    const subs = [],
      plan = {},
      cuti = {},
      papan = st.slots.filter((s) => String(s.id).startsWith("ganti|papan|"));
    st.slots.filter(isSub).forEach((s) => {
      const [, slotId, date, out] = s.id.split("|");
      if (slotId === "giliran") plan[date] = s.teacherIds;
      else if (slotId === "cuti") cuti[date] = s.group || "Cuti sekolah";
      else if (s.teacherIds.length)
        subs.push({ slotId, date, out, in: s.teacherIds[0] });
    });
    return {
      ...st,
      slots: st.slots.filter((s) => !isSub(s)).map(fromSheet),
      subs,
      plan,
      cuti,
      papan,
    };
  };
  // Past replacements stay 60 days, so that the next suggestion goes to someone else
  // Arrival turns and holidays stay 90 days, which is enough to go on from; more would make every page load slower.
  const withSubs = (slots, teachers, { subs, plan, cuti, papan = [] }) => {
    const back = (n) =>
        new Date(Date.now() - n * 864e5).toISOString().slice(0, 10),
      from = back(60),
      term = back(90);
    return [
      ...slots,
      ...subs
        .filter((g) => g.date >= from && teachers.some((t) => t.id === g.in))
        .flatMap((g) => {
          const b = slots.find((s) => s.id === g.slotId);
          if (!b) return [];
          const out = teachers.find((t) => t.id === g.out) || {};
          return {
            id: ["ganti", g.slotId, g.date, g.out].join("|"),
            categoryId: b.categoryId,
            day: b.day,
            time: b.time,
            location: b.location,
            level: b.level,
            teacherIds: [g.in],
            need: 1,
            date: g.date,
            group: "Ganti " + (out.name || ""),
          };
        }),
      ...Turns.daysOf(plan)
        .filter((d) => d >= term)
        .map((d) => ({
          id: "ganti|giliran|" + d,
          categoryId: "arrival",
          day: Turns.dayName(d),
          time: "",
          location: "Giliran Arrival",
          level: "",
          teacherIds: plan[d].filter((i) => teachers.some((t) => t.id === i)),
          date: d,
        })),
      ...Object.keys(cuti)
        .sort()
        .filter((d) => d >= term)
        .map((d) => ({
          id: "ganti|cuti|" + d,
          categoryId: "arrival",
          day: Turns.dayName(d),
          time: "",
          location: "Cuti sekolah",
          level: "",
          teacherIds: [],
          date: d,
          group: cuti[d],
        })),
      ...papan.filter((s) => s.date >= back(1)),
    ].map(toSheet);
  };
  const watchers = new Set();
  const publicDoc = () => ({
    teachers: roster.teachers,
    slots: roster.slots,
    subs: roster.subs,
    settings: { ...DEFAULTS, ...roster.settings },
    publishedAt: roster.masa,
  });
  const accept = (r, tell) => {
    if (r.sama) return;
    roster = takeState(r.state);
    version = r.versi;
    LS.setItem("roster", JSON.stringify({ state: r.state, versi: r.versi }));
    if (tell) watchers.forEach((f) => f(publicDoc()));
  };
  try {
    const c = JSON.parse(LS.getItem("roster"));
    if (c && c.state && c.state.slots) {
      roster = takeState(c.state);
      version = c.versi;
    }
  } catch {}
  let pulling = null;
  const pull = () =>
    (pulling =
      pulling ||
      (async () => {
        try {
          accept(await call(), true);
          link = "ok";
        } catch (e) {
          if (URL_API) link = "offline";
        } finally {
          pulling = null;
          tick();
        }
      })());
  const watchRoster = (f) => {
    watchers.add(f);
    if (roster) f(publicDoc());
    pull();
    const t = setInterval(() => {
        if (!document.hidden) pull();
      }, 60000),
      v = () => {
        if (!document.hidden) pull();
      };
    document.addEventListener("visibilitychange", v);
    return () => {
      watchers.delete(f);
      clearInterval(t);
      document.removeEventListener("visibilitychange", v);
    };
  };
  // `r` is the Sheet's answer to a password, a Google account, or a page that was only reloaded
  const enter = (r) => {
    if (r.draf) r.draf = takeState(r.draf);
    if (r.peranan) token = r.token;
    return r;
  };
  const signIn = async (password) =>
    enter(await call({ aksi: "masuk", password }));
  const signOut = () => {
    for (const t of new Set([token, Masuk.saved()]))
      if (t) call({ aksi: "keluar", token: t }).catch(() => {});
    Masuk.drop();
    token = null;
  };
  // The sign-in form (masuk.js, shared with Relief Class). After a reload it goes straight in.
  const SignIn = ({ onEnter }) => {
    const box = D.useRef(null),
      [back, setBack] = D.useState(() => !!Masuk.saved()),
      go = D.useRef(onEnter);
    go.current = onEnter;
    D.useEffect(() => {
      let here = true;
      if (back) {
        const t = Masuk.saved();
        call({ aksi: "draf", token: t }).then(
          (r) => here && go.current(enter({ ...r, token: t })),
          (e) => {
            if (e.ended) Masuk.drop();
            if (here) setBack(e.ended ? false : e.message);
          },
        );
      } else
        Masuk.form(box.current, { call, done: (r) => go.current(enter(r)) });
      return () => void (here = false);
    }, [back === false]);
    if (back === false) return h("div", { ref: box });
    return h(
      "div",
      { className: "masuk" },
      h("p", { role: "status" }, back === true ? "Membuka admin..." : back),
      back !== true &&
        h(
          "button",
          { type: "button", className: "lain", onClick: () => setBack(false) },
          "Masuk semula",
        ),
    );
  };
  // Ask for the Admin Master password: MASTER when right, null when cancelled
  const askMaster = async (m) => {
    const p = await uiPrompt(m);
    if (p === null) return null;
    try {
      const keep = token,
        r = await signIn(p);
      if (r.peranan === "master") return MASTER;
      token = keep;
      return "";
    } catch (e) {
      await uiAlert(e.message);
      return null;
    }
  };
  const saveDraft = (v) =>
    call({
      aksi: "simpanDraf",
      token,
      data: {
        teachers: v.draftTeachers,
        slots: v.draftSlots.map(toSheet),
        settings: v.draftSettings,
        masa: v.draftLastSaved,
      },
    });
  // Up to this day the Arrival turns are already on everyone's screen, so they are changed only where they must be
  const seenUntil = (plan, today, ...more) =>
    [Turns.plus(Turns.shownWeek(plan, today), 4), ...more].sort().pop();
  const putRightWith = (rows, list, plan, slots, teachers, ...more) => {
    const today = klNow().date;
    return Turns.tidy(plan, {
      slots,
      teachers: arrivalStaff(slots, teachers),
      heavy: heavyDay(rows, list),
      today,
      after: seenUntil(plan, today, ...more),
    });
  };
  const putRight = (...a) => putRightWith(guru && guru.rows, null, ...a);
  // What the maintenance cards in Tetapan save by themselves
  const closedBy = (s) => ({
    selenggara: s.selenggara || "",
    selenggara_warna: s.selenggara_warna || "",
  });
  const publish = async (v) => {
    accept(await call(), true); // first take in replacements another admin has just made
    if (!guru) await guruLoad().catch(() => {});
    const slots = v.friday ? v.slots : putFriday(v.slots, roster.slots),
      plan = putRightWith(
        v.rows || (guru && guru.rows),
        v.rules,
        roster.plan,
        slots,
        v.teachers,
      );
    accept(
      await call({
        aksi: "terbit",
        token,
        data: {
          teachers: v.teachers,
          slots: withSubs(slots, v.teachers, { ...roster, plan }),
          // only its own switch opens or closes the website, never an older draft
          settings: { ...v.settings, ...closedBy(roster.settings) },
          masa: v.publishedAt,
        },
      }),
      true,
    );
  };
  // The same slots with the Arrival ones taken from `from`
  const putArrival = (slots, from) => {
    const arrival = (s) => s.categoryId === "arrival" && !isSub(s);
    return putFriday(
      [...from.filter(arrival), ...slots.filter((s) => !arrival(s))],
      from,
    );
  };
  // ---- Friday: everyone has a place there, taken in turns; the men are with the boys at prayers. Programmes are run by others ----
  // The slots taken in turns have "pusing:1", "pusing:2", ... in their group for the women, "pusing:L1", "pusing:L2", ...
  // for the men, and "kira:ID*2,ID*1" for how often each
  // teacher had that duty in earlier rounds. A programme has "pic:" and who runs it. They have their own admin page,
  // are saved at once, and stay out of "Susun Semua Duty".
  const isTurn = (s) => /\bpusing:L?\d/.test(s.group || ""),
    forMen = (s) => /\bpusing:L/.test(s.group || ""),
    isFriday = (s) => !isSub(s) && (isTurn(s) || s.categoryId === "program"),
    // on top of the ordinary duties: shown everywhere, but not in anyone's number of duties
    isExtra = (s) => isFriday(s) || /ALL (FE)?MALE/i.test(s.level || ""),
    counts = (s) => s.categoryId !== "arrival" && !isExtra(s);
  const putFriday = (slots, from) => {
    const live = new Map(from.filter(isFriday).map((s) => [s.id, s])),
      has = new Set(slots.map((s) => s.id));
    return [
      ...slots.map((s) => live.get(s.id) || s),
      ...[...live.values()].filter((s) => !has.has(s.id)),
    ];
  };
  // Work on the other duties only, and put the result back between the Friday ones
  const besideFriday = (slots, make) => {
    const out = make(slots.filter((s) => !isFriday(s)));
    if (!out) return out;
    const by = new Map(out.slots.map((s) => [s.id, s]));
    return { ...out, slots: slots.map((s) => by.get(s.id) || s) };
  };
  const turnsOf = (slots, men) =>
    slots
      .filter((s) => isTurn(s) && forMen(s) === men)
      .sort(
        (a, b) =>
          /pusing:L?(\d+)/.exec(a.group)[1] - /pusing:L?(\d+)/.exec(b.group)[1],
      );
  const DONE = /\s*kira:(\S*)/;
  const doneIn = (s) =>
    Object.fromEntries(
      ((DONE.exec(s.group || "") || [])[1] || "")
        .split(",")
        .filter(Boolean)
        .map((q) => q.split("*"))
        .map(([i, n]) => [decodeURIComponent(i), +n || 0]),
    );
  const setDone = (s, done) => ({
    ...s,
    group:
      String(s.group || "").replace(DONE, "") +
      " kira:" +
      Object.keys(done)
        .filter((i) => done[i])
        .map((i) => encodeURIComponent(i) + "*" + done[i])
        .join(","),
  });
  const PIC = /\s*pic:(\S+)/;
  const picOf = (s) =>
    ((PIC.exec(s.group || "") || [])[1] || "").replace(/_/g, " ");
  const setPic = (s, who) => ({
    ...s,
    group: (
      String(s.group || "").replace(PIC, "") +
      (who.trim() ? " pic:" + who.trim().replace(/\s+/g, "_") : "")
    ).trim(),
  });
  // Change the replacements, Arrival turns, holidays or the maintenance switch at once: `change` takes the roster and gives the parts that are new.
  // The weekly roster stays as published, and an unpublished draft is put back.
  const saveLive = async (change) => {
    const [live, d] = await Promise.all([
      call(),
      call({ aksi: "draf", token }),
    ]);
    accept(live, true);
    const { teachers, slots, settings, masa } = roster,
      next = { ...roster, ...change(roster) };
    accept(
      await call({
        aksi: "terbit",
        token,
        data: {
          teachers,
          slots: withSubs(next.slots, teachers, next),
          settings: next.settings,
          masa,
        },
      }),
      true,
    );
    const t = takeState(d.draf);
    if (
      canon([t.teachers, t.slots, t.settings]) !==
      canon([teachers, slots, settings])
    )
      await call({
        aksi: "simpanDraf",
        token,
        data: {
          ...d.draf,
          ...(next.slots !== slots && {
            slots: putArrival(d.draf.slots, next.slots),
          }),
          settings: {
            ...d.draf.settings,
            ...closedBy(next.settings),
          },
        },
      });
  };
  const saveSubs = (change) => saveLive((r) => ({ subs: change(r.subs) }));
  const saveTurns = async (v) =>
    accept(
      await call({
        aksi: "statusArrival",
        token,
        data: { teachers: v.teachers },
      }),
      true,
    );
  // Compare rosters by meaning: key order and empty values do not count as a change
  const canon = (v) =>
    JSON.stringify(v, (k, o) =>
      o && typeof o === "object" && !Array.isArray(o)
        ? Object.fromEntries(
            Object.keys(o)
              .sort()
              .filter(
                (q) =>
                  q !== "adminPassword" &&
                  o[q] !== "" &&
                  o[q] != null &&
                  o[q] !== false &&
                  o[q] !== 0,
              )
              .map((q) => [q, o[q]]),
          )
        : o,
    );

  // ---- In-page dialogs, one at a time ----
  let queue = Promise.resolve();
  // `list` is what will change: [[heading, [line, ...]], ...]
  const ask = (m, kind, val, list, yes) =>
    (queue = queue.then(
      () =>
        new Promise((res) => {
          const d = document.createElement("dialog");
          d.className = "dm";
          const f = document.createElement("form"),
            p = document.createElement("p"),
            b = document.createElement("div");
          p.textContent = m;
          f.append(p);
          if (list) {
            d.classList.add("ubah");
            const box = document.createElement("section");
            box.tabIndex = 0;
            box.setAttribute("aria-label", "Senarai perubahan");
            list.forEach(([title, lines]) => {
              const t = document.createElement("h3"),
                u = document.createElement("ul");
              t.textContent = `${title} (${lines.length})`;
              lines.forEach(([where, what]) => {
                const l = document.createElement("li"),
                  w = document.createElement("b");
                w.textContent = where;
                l.append(w, " ", what);
                u.append(l);
              });
              box.append(t, u);
            });
            f.append(box);
          }
          let i;
          if (kind === "prompt") {
            i = document.createElement("input");
            i.setAttribute("aria-label", m);
            if (/Kata Laluan/i.test(m)) {
              i.type = "password";
              i.autocomplete = "off";
            }
            i.value = val || "";
            f.append(i);
          }
          const done = (v) => {
            d.close();
            d.remove();
            res(v);
          };
          if (kind !== "alert") {
            const n = document.createElement("button");
            n.type = "button";
            n.textContent = "Batal";
            n.onclick = () => done(kind === "prompt" ? null : false);
            b.append(n);
          }
          const o = document.createElement("button");
          o.className = "ok";
          o.textContent = yes || "OK";
          b.append(o);
          f.append(b);
          f.onsubmit = (e) => {
            e.preventDefault();
            done(kind === "prompt" ? i.value : true);
          };
          d.oncancel = (e) => {
            e.preventDefault();
            done(kind === "prompt" ? null : kind === "alert");
          };
          d.append(f);
          document.body.append(d);
          d.showModal();
          (i || o).focus();
        }),
    ));
  const uiAlert = (m, list) => ask(m, "alert", null, list),
    uiConfirm = (m, list, yes) => ask(m, "confirm", null, list, yes),
    uiPrompt = (m, v) => ask(m, "prompt", v);
  const savePdf = (doc, name) => doc.save(name);

  // ---- Duty helper: answers from the published roster, no AI service involved ----
  const HARI_BM = {
    Monday: "Isnin",
    Tuesday: "Selasa",
    Wednesday: "Rabu",
    Thursday: "Khamis",
    Friday: "Jumaat",
  };
  const DUTY_WORDS = {
    kahfi: /kahfi|kahf|kafi/,
    program: /program|karakter|teen ?talk/,
    arrival: /arrival|pagi|sampai/,
    breakfast: /breakfast|sarapan/,
    playtime: /play ?time|main|rehat/,
    zuhur: /zuhur|zohor|solat/,
    lunch: /lunch|makan tengah|tengah ?hari/,
    dismissal: /dismissal|balik|pulang/,
  };
  const DUTY_NAMES = {
    arrival: "Arrival",
    kahfi: "Al-Kahfi",
    breakfast: "Breakfast",
    playtime: "Play Time",
    zuhur: "Zuhur",
    lunch: "Lunch",
    program: "Program",
    dismissal: "Dismissal",
  };
  const helper = (text) => {
    const q = text.toLowerCase(),
      now = klNow();
    if (!roster) return "Jadual belum dimuatkan. Cuba sebentar lagi.";
    const week = applySubs(
      Turns.weekly(
        roster.slots,
        roster.plan,
        roster.cuti,
        Turns.shownWeek(roster.plan, now.date),
      ),
      roster.subs,
      now,
    );
    const name = (i) => (roster.teachers.find((t) => t.id === i) || {}).name,
      who = (s) => namesOf(s, name) || emptyLabel(s);
    const line = (s, d) =>
      `${d ? HARI_BM[s.day] + ", " : ""}${DUTY_NAMES[s.categoryId]}, ${s.time}, ${s.location}`;
    const at = (s) => DAYS.indexOf(s.day) * 1440 + (slotMins(s.time) || [0])[0],
      sorted = (l) => [...l].sort((a, b) => at(a) - at(b));
    const words = q.split(/[^a-z]+/),
      t = roster.teachers.find((t) =>
        t.name
          .toLowerCase()
          .split(" ")
          .filter((w) => !/^(tc|sir|ust|ustaz|ustzh|ustazah|teacher)$/.test(w))
          .some((w) => words.includes(w)),
      );
    const next = nextDay(now);
    let day = DAYS.find(
      (d) =>
        q.includes(HARI_BM[d].toLowerCase()) || q.includes(d.toLowerCase()),
    );
    if (!day && /esok/.test(q)) day = next;
    if (!day && /hari ini|harini/.test(q)) day = now.day;
    const cat = Object.keys(DUTY_WORDS).find((k) => DUTY_WORDS[k].test(q));
    if (now.off && !day && !cat && !t && /duty|tugas|cuti|sekarang/.test(q))
      return `Hari ini cuti sekolah (${now.off}), jadi tiada duty.`;
    if (/hari ini|harini/.test(q) && now.off && !day)
      return `Hari ini cuti sekolah (${now.off}), jadi tiada duty.`;
    if (day && !t && roster.cuti[dateOf(day, now)])
      return `${HARI_BM[day]} ini cuti sekolah (${roster.cuti[dateOf(day, now)]}), jadi tiada duty.`;
    if (t) {
      const l = sorted(
        fillAllOf(week, roster.teachers).filter(
          (s) =>
            s.teacherIds.includes(t.id) &&
            (!day || s.day === day) &&
            (!cat || s.categoryId === cat),
        ),
      );
      return l.length
        ? `Duty ${t.name}:\n${l.map((s) => "• " + line(s, true)).join("\n")}`
        : `${t.name} tiada duty${day ? " hari " + HARI_BM[day] : ""}.`;
    }
    if (/sekarang|siapa duty|siapa bertugas/.test(q) && !day && !cat) {
      const l = week.filter(
        (s) =>
          slotState(s, now) === "now" &&
          (s.categoryId !== "arrival" || s.date === now.date),
      );
      return l.length
        ? `Duty sekarang (${clock(now.mins)}):\n${l.map((s) => `• ${line(s)}: ${who(s)}`).join("\n")}`
        : `Tiada duty sekarang (${clock(now.mins)}).`;
    }
    if (day || cat) {
      const d = day || now.day || "Monday",
        l = sorted(
          week.filter((s) => s.day === d && (!cat || s.categoryId === cat)),
        );
      return l.length
        ? `Hari ${HARI_BM[d]}:\n${l.map((s) => `• ${line(s)}: ${who(s)}`).join("\n")}`
        : `Tiada duty itu pada hari ${HARI_BM[d]}.`;
    }
    return 'Tanya nama cikgu, hari atau jenis duty. Contohnya: "duty Sir Akmal", "siapa duty sekarang" atau "dismissal hari Khamis".';
  };
  let root,
    gen = 0;
  const remount = () => root.render(h(QEe, { key: ++gen }));

  // Fair weekly roster. Teacher Tracker leaves arrival out, so both counts are kept level:
  // duties without arrival differ by at most one, and so do totals with arrival, because arrival
  // goes to people on the smaller share. At most one duty a day. Teachers marked `light` get the
  // smaller share first, then those with more past duties (dutyTotal).
  const mixUp = (a) => {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // Someone who always holds a slot is written in its group, as "... tetap:ID,ID". "Susun Semua Duty" leaves them there.
  const FIXED = /\s*tetap:(\S+)/;
  const fixedIn = (s) => {
    const m = FIXED.exec(s.group || "");
    return m ? m[1].split(",").filter((i) => s.teacherIds.includes(i)) : [];
  };
  const setFixed = (s, ids) => ({
    ...s,
    group:
      String(s.group || "").replace(FIXED, "") +
      (ids.length ? " tetap:" + ids.join(",") : ""),
  });
  // Name Taker is done by male teachers only, and so is standing in for it. The title in front of the name tells who.
  const menOnly = (s) =>
    /name\s*taker/i.test([s.level, s.location, s.group].join(" "));
  const isMan = (t) => /^(sir|ust|ustaz)\b/i.test(t.name.trim());
  // Rules that admin can change, kept with the other settings as "peraturan_..."
  const RULES = {
    dismissal: "2",
    khamis: "2",
    lain: "1",
    lelaki: "ya",
    campur: "ya",
  };
  let rules = RULES;
  // `typed` are the rules that Admin Master wrote, see susun.js
  const Susun = window.Susun;
  let typed = [];
  const useRules = (settings) => {
    typed = Susun.parse(settings);
    return (rules = Object.fromEntries(
      Object.keys(RULES).map((k) => [
        k,
        String((settings || {})["peraturan_" + k] || RULES[k]),
      ]),
    ));
  };
  // The Friday turns are for the women or for the men, since the men are at prayers
  const mayDo = (s, t) =>
    isTurn(s)
      ? isMan(t) === forMen(s)
      : rules.lelaki !== "ya" || !menOnly(s) || isMan(t);
  // Play Time for the lower level has a man and a woman together where possible
  const needsBoth = (s) =>
    rules.campur === "ya" &&
    s.categoryId === "playtime" &&
    /lower/i.test(s.level || "");
  const oneSided = (s, people) =>
    needsBoth(s) && people.length > 1 && new Set(people.map(isMan)).size < 2;
  // Who stands in first for Name Taker, written in the group of those slots as "... standby:ID"
  const STANDBY = /\s*standby:(\S+)/;
  const standbyIn = (s) => (STANDBY.exec(s.group || "") || [])[1] || "";
  const setStandby = (s, id) => ({
    ...s,
    group:
      String(s.group || "").replace(STANDBY, "") + (id ? " standby:" + id : ""),
  });
  // What differs between the published roster and the draft, in words, for the admin to check before publishing
  const SETTING_WORDS = {
    schoolName: "Nama sekolah",
    logoUrl: "Logo",
    primaryColor: "Warna",
    backgroundUrl: "Latar belakang",
    musicUrl: "Muzik",
    masterTitle: "Tajuk",
    masterSubtitle: "Ayat bawah tajuk",
    fireworksEnabled: "Bunga api",
    fireworksDuration: "Tempoh bunga api",
    fireworksType: "Jenis bunga api",
    fireworksEmoji: "Emoji bunga api",
    fireworksImageUrl: "Gambar bunga api",
    peraturan_dismissal: "Mata Dismissal",
    peraturan_khamis: "Mata Dismissal Khamis",
    peraturan_lain: "Mata duty lain",
    peraturan_lelaki: "Name Taker lelaki sahaja",
    peraturan_campur: "Play Time lelaki dan perempuan",
    cuaca_lokasi: "Lokasi cuaca",
    gambar_bot: "Gambar Sir Akmal Bot",
    zuhur_masa: "Waktu Zuhur",
    muzik_aras: "Suara asal muzik",
    zuhur_awal: "Kiraan Zuhur",
  };
  const changesOf = (old, neu, cats) => {
    const out = [],
      add = (title, l) => l.length && out.push([title, l]),
      by = (l) => new Map(l.map((q) => [q.id, q])),
      oT = by(old.teachers),
      nT = by(neu.teachers),
      name = (id) => (nT.get(id) || oT.get(id) || { name: "Cikgu lama" }).name,
      names = (l) => l.map(name).join(", ");
    const people = [];
    neu.teachers.forEach((t) => {
      const was = oT.get(t.id);
      if (!was) return people.push([t.name, "ditambah"]);
      if (was.name !== t.name)
        people.push([was.name, `ditukar nama kepada ${t.name}`]);
      if (!!was.light !== !!t.light)
        people.push([t.name, t.light ? "ditanda Ringan" : "tidak lagi Ringan"]);
    });
    old.teachers.forEach(
      (t) => nT.has(t.id) || people.push([t.name, "dihapus"]),
    );
    add("Cikgu", people);

    const oS = by(old.slots),
      nS = by(neu.slots),
      swaps = [],
      places = [];
    const where = (s) =>
      [
        HARI_BM[s.day] || s.day,
        (cats.find((c) => c.id === s.categoryId) || { name: s.categoryId })
          .name,
        s.time,
        s.location,
      ]
        .filter(Boolean)
        .join(", ") + ":";
    const seats = (s) => (s.need === undefined ? s.teacherIds.length : s.need);
    const order = [...DAYS],
      key = (s) => order.indexOf(s.day) * 1e4 + (slotMins(s.time) || [9999])[0];
    [...neu.slots, ...old.slots.filter((s) => !nS.has(s.id))]
      .sort((a, b) => key(a) - key(b))
      .forEach((s) => {
        const was = oS.get(s.id);
        if (!nS.has(s.id)) return places.push([where(s), "slot dihapus"]);
        if (!was)
          return places.push([
            where(s),
            "slot baru" +
              (s.teacherIds.length ? ` untuk ${names(s.teacherIds)}` : ""),
          ]);
        // Arrival names come from the year plan, not from the slot
        if (s.categoryId !== "arrival" || !Object.keys(neu.plan || {}).length) {
          const gone = was.teacherIds.filter((i) => !s.teacherIds.includes(i)),
            come = s.teacherIds.filter((i) => !was.teacherIds.includes(i)),
            n = Math.min(gone.length, come.length),
            say = gone
              .slice(0, n)
              .map((i, k) => `${name(i)} diganti ${name(come[k])}`);
          if (gone.length > n) say.push(`${names(gone.slice(n))} dikeluarkan`);
          if (come.length > n) say.push(`${names(come.slice(n))} dimasukkan`);
          if (say.length) swaps.push([where(was), say.join("; ")]);
        }
        const more = [];
        [
          ["time", "masa"],
          ["location", "tempat"],
          ["level", "level"],
          ["day", "hari"],
        ].forEach(
          ([k, w]) =>
            (was[k] || "") !== (s[k] || "") &&
            more.push(
              `${w} kini ${(k === "day" ? HARI_BM[s[k]] : s[k]) || "kosong"}`,
            ),
        );
        if (seats(was) !== seats(s)) more.push(`kini ${seats(s)} orang`);
        const fo = fixedIn(was),
          fn = fixedIn(s),
          f1 = fn.filter((i) => !fo.includes(i)),
          f0 = fo.filter((i) => !fn.includes(i) && s.teacherIds.includes(i));
        if (f1.length) more.push(`${names(f1)} kekal di sini`);
        if (f0.length) more.push(`${names(f0)} tidak lagi kekal`);
        if (more.length) places.push([where(was), more.join("; ")]);
      });
    add("Pertukaran duty", swaps);
    const sb = (l) => {
        const q = l.find(standbyIn);
        return q ? standbyIn(q) : "";
      },
      b0 = sb(old.slots),
      b1 = sb(neu.slots);
    if (b0 !== b1)
      places.push(["Pengganti pertama Name Taker:", b1 ? name(b1) : "tiada"]);
    add("Slot duty", places);

    const say = (v) =>
      v === true || v === "true"
        ? "dihidupkan"
        : v === false || v === "false" || v === "" || v == null
          ? "dimatikan"
          : String(v).length > 60
            ? "ditukar"
            : `kini ${v}`;
    add(
      "Tetapan",
      Object.keys(SETTING_WORDS)
        .filter((k) => canon([old.settings[k]]) !== canon([neu.settings[k]]))
        .map((k) => {
          const v = neu.settings[k];
          return [
            SETTING_WORDS[k] + ":",
            k === "gambar_bot"
              ? v === "robot"
                ? "kini robot"
                : v
                  ? "ditukar"
                  : "kini kartun Sir Akmal"
              : k === "cuaca_lokasi"
                ? v === "tutup"
                  ? "ditutup"
                  : String(v).startsWith("lat ")
                    ? "ikut lokasi peranti"
                    : `kini ${v || HOME_TOWN}`
                : k === "muzik_aras"
                  ? `kini ${v}%`
                  : k === "zuhur_masa"
                    ? +v
                      ? `kini ${clock(+v)}`
                      : "ikut waktu solat"
                    : k === "zuhur_awal"
                      ? `bermula ${v} minit sebelum`
                      : say(v),
          ];
        }),
    );
    return out;
  };
  // Is this teacher in class during the duty? `rows` are the uploaded timetables.
  const classClash = (rows) => {
    const by = {};
    (rows || []).forEach((q) => {
      const k = q.who + "|" + q.hari;
      (by[k] = by[k] || []).push(q);
    });
    return (s, id) => {
      const l = s.categoryId !== "arrival" && by[id + "|" + s.day],
        t = l && slotMins(s.time);
      return !!t && l.some((q) => q.mula < t[1] && t[0] < q.tamat);
    };
  };
  // Dismissal takes an hour and counts as two; every other duty counts as one. Admin can change these in Tetapan.
  // More lessons than this on a day: no duty and no Arrival that day, except a duty that is "tetap"
  const full = (list) => Susun.limits(list || typed).full;
  const heavyDay = (rows, list) => {
    const n = {},
      most = full(list);
    (rows || []).forEach(
      (q) => (n[q.who + q.hari] = (n[q.who + q.hari] || 0) + 1),
    );
    return (id, day) => n[id + day] > most;
  };
  const noRoom = (rows) => {
    const clash = classClash(rows),
      heavy = heavyDay(rows);
    return (s, id) =>
      clash(s, id) ||
      (s.categoryId !== "arrival" &&
        !isFriday(s) &&
        !fixedIn(s).includes(id) &&
        heavy(id, s.day));
  };
  // Who never has Arrival is written in the group of the Arrival slots, as "... kecuali:ID,ID"
  const EXEMPT = /\s*kecuali:(\S+)/;
  const exemptIn = (slots) => {
    const s = slots.find(
      (q) => q.categoryId === "arrival" && EXEMPT.test(q.group || ""),
    );
    return s ? EXEMPT.exec(s.group)[1].split(",") : [];
  };
  const setExempt = (slots, ids) =>
    slots.map((s) =>
      s.categoryId === "arrival"
        ? {
            ...s,
            group:
              String(s.group || "").replace(EXEMPT, "") +
              (ids.length ? " kecuali:" + ids.join(",") : ""),
          }
        : s,
    );
  const arrivalStaff = (slots, teachers) => {
    const no = exemptIn(slots);
    return teachers.filter((t) => !no.includes(t.id));
  };
  const points = (s) => {
    const k =
      s.categoryId !== "dismissal"
        ? "lain"
        : s.day === "Thursday"
          ? "khamis"
          : "dismissal";
    return +rules[k] > 0 ? +rules[k] : +RULES[k];
  };
  // Teachers left or joined: fill only the empty places, and give someone with fewer than three duties a fair share by
  // taking as few as possible from those who carry the most. All other duties stay where they are.
  const fillGaps = (slots, teachers, rows) => {
    const inClass = noRoom(rows),
      who = Object.fromEntries(teachers.map((t) => [t.id, t])),
      out = slots.map((s) =>
        s.categoryId === "arrival"
          ? s
          : { ...s, teacherIds: s.teacherIds.filter((i) => who[i]) },
      ),
      duty = out.filter((s) => s.categoryId !== "arrival"),
      of = (i) => duty.filter((s) => s.teacherIds.includes(i)),
      sum = (i) => of(i).reduce((n, s) => n + points(s), 0),
      moved = [],
      left = [];
    // may `i` take `s`? `but` is a duty that person would give up for it
    const can = (s, i, but) =>
      mayDo(s, who[i]) &&
      !s.teacherIds.includes(i) &&
      !inClass(s, i) &&
      !of(i).some(
        (q) => q !== but && (q.day === s.day || (menOnly(q) && menOnly(s))),
      );
    const share =
      duty.reduce(
        (n, s) =>
          n +
          points(s) *
            (s.need === undefined ? s.teacherIds.length : s.need || 0),
        0,
      ) / teachers.length;
    const lopsided = (s, i, gone) =>
      oneSided(
        s,
        [...s.teacherIds.filter((j) => j !== gone), i].map((j) => who[j]),
      )
        ? 1
        : 0;
    // how far this leaves `i` from an even share; a fifth duty only when nobody else can
    const weight = (s, i, but) => {
      const n = of(i).length + (but ? 0 : 1),
        p = sum(i) + points(s) - (but ? points(but) : 0);
      return (
        (n > 4 ? 100 : 0) +
        (n > 3 && who[i].light ? 4 : 0) +
        Math.max(0, p - share) * 6 +
        p +
        lopsided(s, i) * 2
      );
    };
    const gaps = duty.flatMap((s) =>
      Array(Math.max(0, (s.need || 0) - s.teacherIds.length)).fill(s),
    );
    const choices = (s) => teachers.filter((t) => can(s, t.id));
    while (gaps.length) {
      gaps.sort((a, b) => choices(a).length - choices(b).length);
      const s = gaps.shift(),
        t = choices(s).sort((a, b) => weight(s, a.id) - weight(s, b.id))[0];
      let two = null;
      // when nobody suits it well, someone changes duty and another takes that one
      for (const q of duty)
        for (const i of q.teacherIds) {
          if (q === s || fixedIn(q).includes(i) || !can(s, i, q)) continue;
          for (const b of teachers) {
            if (b.id === i || !can(q, b.id)) continue;
            const v = 8 + weight(s, i, q) + weight(q, b.id);
            if (!two || v < two.v) two = { v, q, i, b: b.id };
          }
        }
      if (two && (!t || two.v < weight(s, t.id))) {
        two.q.teacherIds = two.q.teacherIds.map((j) =>
          j === two.i ? two.b : j,
        );
        s.teacherIds = [...s.teacherIds, two.i];
        moved.push(
          { s: two.q, out: two.i, into: two.b },
          { s, out: "", into: two.i },
        );
      } else if (t) {
        s.teacherIds = [...s.teacherIds, t.id];
        moved.push({ s, out: "", into: t.id });
      } else left.push(s);
    }
    for (const t of [...teachers].sort(
      (a, b) => of(a.id).length - of(b.id).length,
    ))
      while (of(t.id).length < 3) {
        let best = null;
        const k = of(t.id).length + 1;
        for (const s of duty)
          for (const i of s.teacherIds) {
            if (of(i).length < 4 || fixedIn(s).includes(i) || !can(s, t.id))
              continue;
            const v =
              (sum(i) - points(s) - share) ** 2 -
              (sum(i) - share) ** 2 +
              (sum(t.id) + points(s) - (share * k) / 3) ** 2 +
              lopsided(s, t.id, i) * 3;
            if (!best || v < best.v) best = { v, s, i };
          }
        if (!best) break;
        best.s.teacherIds = best.s.teacherIds.map((j) =>
          j === best.i ? t.id : j,
        );
        moved.push({ s: best.s, out: best.i, into: t.id });
      }
    return { slots: out, moved, left };
  };
  // Arrival rotation: among those whose turn it is, prefer someone free that day with the fewest duties
  const pickArrival = (pool, slots, day) => {
    const c = (t) => {
        const mine = slots.filter(
          (s) => s.categoryId !== "arrival" && s.teacherIds.includes(t.id),
        );
        return (
          (mine.some((s) => s.day === day) ? 100 : 0) +
          (t.light ? 50 : 0) +
          mine.length
        );
      },
      m = Math.min(...pool.map(c));
    return mixUp(pool.filter((t) => c(t) === m))[0];
  };

  // ---- What is on duty now (Malaysia time) ----
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const klNow = () => {
    const p = {};
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      weekday: "long",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .forEach((q) => (p[q.type] = q.value));
    const date = `${p.year}-${p.month}-${p.day}`,
      off = (roster && roster.cuti[date]) || "",
      work = DAYS.includes(p.weekday) && !off;
    return {
      day: work ? p.weekday : null,
      mins: +p.hour * 60 + +p.minute,
      date,
      off,
    };
  };
  // The next day with school after today, looking two weeks ahead
  const nextDay = (now) =>
    Turns.dayName(
      Turns.weekdays(Turns.plus(now.date, 1), Turns.plus(now.date, 14)).find(
        (d) => !roster || !roster.cuti[d],
      ) || "",
    ) || "Monday";
  // "9:45 am - 10:15 am" -> [585,615]; null when the text holds no two times
  const slotMins = (t) => {
    const r = [
      ...String(t || "").matchAll(/(\d{1,2})[:.](\d{2})\s*([ap])\.?m/gi),
    ].map((m) => ((+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0)) * 60 + +m[2]);
    return r.length > 1 ? [r[0], r[1]] : null;
  };
  const clock = (m) =>
    `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;
  const slotState = (s, now) => {
    const t = slotMins(s.time);
    if (!t || s.day !== now.day) return "";
    return now.mins < t[0] ? "later" : now.mins < t[1] ? "now" : "done";
  };
  // Categories in the order to show them for one day: on duty now, then coming up, then finished
  const dutyOrder = (slots, day, now) => {
    const byStart = (l) =>
      Math.min(...l.map((s) => (slotMins(s.time) || [9999])[0]));
    const out = [
      "arrival",
      "kahfi",
      "breakfast",
      "playtime",
      "zuhur",
      "lunch",
      "program",
      "dismissal",
    ].map((id) => {
      const l = slots.filter(
        (s) => s.categoryId === id && (day === "All" || s.day === day),
      );
      const st = day === now.day ? l.map((s) => slotState(s, now)) : [];
      const state = st.includes("now")
        ? "now"
        : st.includes("later")
          ? "later"
          : st.length && st.every((q) => q === "done")
            ? "done"
            : "";
      return {
        id,
        state,
        start: byStart(
          state === "later"
            ? l.filter((s) => slotState(s, now) === "later")
            : l,
        ),
        n: l.length,
      };
    });
    // arrival has its own page; it joins this one only while it is on, and only for today's date
    const keep = out.filter(
      (c) =>
        c.n &&
        (c.id !== "arrival" ||
          (c.state === "now" &&
            slots.some(
              (s) =>
                s.categoryId === "arrival" &&
                s.day === day &&
                s.date === now.date,
            ))),
    );
    const rank = { now: 0, later: 1, "": 1, done: 2 };
    keep.sort((a, b) => rank[a.state] - rank[b.state] || a.start - b.start);
    const nx = keep.find((c) => c.state === "later");
    if (nx)
      keep.forEach((c) => {
        if (c.state === "later" && c.start === nx.start) c.state = "next";
      });
    return keep;
  };
  const rowsFor = (slots, cat, day, now) =>
    slots
      .filter((s) => s.categoryId === cat && s.day === day)
      .map((s, i) => ({
        s,
        i,
        r: day === now.day && slotState(s, now) === "done" ? 1 : 0,
        t: (slotMins(s.time) || [9999])[0],
      }))
      .sort((a, b) => a.r - b.r || a.t - b.t || a.i - b.i)
      .map((q) => q.s);
  // "DEPAN GATE" reads faster as "Depan Gate"
  const softCase = (t) =>
    /[a-z]/.test(t || "")
      ? t
      : (t || "")
          .toLowerCase()
          .replace(/(^|[\s(/&-])\S/g, (q) => q.toUpperCase());
  // Many places at one time: the time is written once, then each place with its people
  const PlaceList = ({ slots, id, days, now, teachers }) =>
    h(
      "div",
      { className: "dm-lokasi" },
      days.map((day) => {
        const groups = new Map();
        rowsFor(slots, id, day, now).forEach((s) =>
          groups.set(s.time, [...(groups.get(s.time) || []), s]),
        );
        return [...groups].map(([time, list]) =>
          h(
            "section",
            { key: day + time, className: slotState(list[0], now) || null },
            h(
              "h4",
              null,
              days.length > 1 && h("span", null, HARI_BM[day]),
              time.replace(/\b0(?=\d:)/g, ""),
            ),
            h(
              "ul",
              null,
              list.map((s) => {
                const place = softCase(s.location),
                  role = softCase(s.level);
                return h(
                  "li",
                  { key: s.id },
                  h(
                    "div",
                    null,
                    h("b", null, place || role),
                    place && role && role !== place && h("span", null, role),
                  ),
                  h(
                    "div",
                    { className: "dm-names" },
                    s.teacherIds.length
                      ? s.teacherIds.map((t) =>
                          h(
                            "span",
                            { key: t },
                            (teachers.find((q) => q.id === t) || {}).name ||
                              "N/A",
                            subTag(s, t, teachers),
                          ),
                        )
                      : h("span", null, emptyLabel(s)),
                  ),
                );
              }),
            ),
          ),
        );
      }),
    );
  const PAGES = [
    "dashboard",
    "arrival-duty",
    "teacher-view",
    "tracker",
    "admin",
  ];
  const useClock = () => {
    const [, set] = D.useState(0);
    D.useEffect(() => {
      const f = () => set((n) => n + 1),
        t = setInterval(f, 15000);
      addEventListener("dm-tick", f);
      document.addEventListener("visibilitychange", f);
      return () => {
        clearInterval(t);
        removeEventListener("dm-tick", f);
        document.removeEventListener("visibilitychange", f);
      };
    }, []);
    return klNow();
  };
  const NowLine = ({ slots, cats, now }) => {
    if (!slots.length) {
      const m = {
        loading: ["Memuatkan jadual", "Sebentar ya"],
        unset: ["Belum disambung ke Google Sheet", "Isi URL dalam config.js"],
        offline: [
          "Jadual tidak dapat dimuatkan",
          "Semak internet, kemudian buka semula",
        ],
      }[link] || ["Belum ada jadual", "Admin boleh tambah slot duty"];
      return h(
        "div",
        { className: "dm-now", role: "status" },
        h(Gerak.Clock, { text: clock(now.mins) }),
        h("div", null, h("strong", null, m[0]), h("span", null, m[1])),
      );
    }
    const today = now.day ? dutyOrder(slots, now.day, now) : [],
      nm = (id) => cats.find((c) => c.id === id).name,
      on = today.filter((c) => c.state === "now"),
      nx = today.filter((c) => c.state === "next");
    const end = (c) =>
      Math.max(
        ...slots
          .filter((s) => s.categoryId === c.id && slotState(s, now) === "now")
          .map((s) => slotMins(s.time)[1]),
      );
    const next = nx.length
      ? `${nx.map((c) => nm(c.id)).join(" dan ")}, ${clock(nx[0].start)}`
      : null;
    return h(
      "div",
      { className: "dm-now" + (on.length ? " on" : ""), role: "status" },
      h(Gerak.Clock, { text: clock(now.mins) }),
      h(
        "div",
        null,
        h(
          "strong",
          null,
          on.length
            ? on.map((c) => nm(c.id)).join(" dan ")
            : now.day
              ? next
                ? "Tiada duty sekarang"
                : "Duty hari ini sudah selesai"
              : now.off
                ? "Hari ini cuti sekolah"
                : "Tiada duty hujung minggu",
        ),
        h(
          "span",
          null,
          on.length
            ? `Sedang berjalan sampai ${clock(Math.max(...on.map(end)))}, ${Math.max(...on.map(end)) - now.mins} minit lagi`
            : next
              ? `Seterusnya: ${next}`
              : now.off
                ? now.off
                : "Pilih hari lain di bawah",
        ),
      ),
    );
  };
  // Days without school in the week ahead, above the duties of that day
  const CutiNote = ({ day, now }) => {
    const l = (day === "All" ? DAYS : [day])
      .map((d) => dateOf(d, now))
      .filter((d) => roster && roster.cuti[d])
      .sort();
    return l.length
      ? h(
          "div",
          { className: "dm-cuti", role: "note" },
          l.map((d) =>
            h(
              "p",
              { key: d },
              h(
                "b",
                null,
                `${HARI_BM[Turns.dayName(d)]}, ${dmy(d)}: cuti sekolah`,
              ),
              ` (${roster.cuti[d]}). Tiada duty.`,
            ),
          ),
        )
      : null;
  };
  const dmy = (d) => {
    const [y, m, q] = d.split("-");
    return `${+q}/${+m}/${y}`;
  };
  // Minutes of today that hold a duty, neighbouring slots joined, for the line in the header
  const todaySpans = (slots, now) => {
    const l = slots
      .filter(
        (s) =>
          s.day === now.day &&
          !s.off &&
          (s.categoryId !== "arrival" || s.date === now.date),
      )
      .map((s) => slotMins(s.time))
      .filter(Boolean)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    l.forEach(([a, b]) => {
      if (!out.some((q) => q[0] === a && q[1] === b)) out.push([a, b]);
    });
    // overlapping times are cut so that every minute is drawn once
    return out.reduce((r, [a, b]) => {
      const z = r.length ? r[r.length - 1][1] : 0;
      if (b > z) r.push([Math.max(a, z), b]);
      return r;
    }, []);
  };
  // Zuhur in minutes after midnight for Kuala Lumpur and Selangor: when the sun has just passed its highest point.
  // Checked against a full year of e-Solat JAKIM: the same on 354 days, one minute later on 11.
  const zuhurByDate = (date) => {
    const n = (Date.parse(date + "T05:00Z") - Date.UTC(2000, 0, 1, 12)) / 864e5,
      r = Math.PI / 180,
      g = (357.529 + 0.98560028 * n) * r,
      q = 280.459 + 0.98564736 * n,
      sun = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r,
      up = Math.atan2(Math.cos(23.439 * r) * Math.sin(sun), Math.cos(sun)) / r,
      gap = ((((q - up) % 360) + 540) % 360) - 180;
    return Math.round(720 + (120 - 101.45) * 4 - gap * 4 + 1.85);
  };
  const zuhurAt = (settings, date) => +settings.zuhur_masa || zuhurByDate(date);
  // ---- Zuhur beside its heading: a running clock, then a countdown, then "it is time" ----
  const ZuhurClock = ({ settings, date }) => {
    const at = zuhurAt(settings, date) * 60,
      early = (+settings.zuhur_awal || 15) * 60,
      // Malaysia is always eight hours ahead of UTC
      read = () => Math.floor(Date.now() / 1000 + 28800) % 86400;
    const [sec, set] = D.useState(read);
    D.useEffect(() => {
      const f = () => document.hidden || set(read()),
        t = setInterval(f, 1000);
      document.addEventListener("visibilitychange", f);
      return () => {
        clearInterval(t);
        document.removeEventListener("visibilitychange", f);
      };
    }, []);
    const left = at - sec,
      state =
        left > early
          ? "nanti"
          : left > 0
            ? "hampir"
            : left > -900
              ? "masuk"
              : "lepas",
      two = (n) => String(n).padStart(2, "0"),
      time = clock(at / 60),
      hand = (name, deg, y) =>
        h("line", {
          className: name,
          x1: 32,
          y1: 32,
          x2: 32,
          y2: y,
          style: { transform: `rotate(${deg}deg)` },
        });
    return h(
      "div",
      {
        className: "g-zuhur " + state,
        role: "timer",
        "aria-label":
          state === "masuk" ? "Sudah masuk waktu Zuhur" : `Waktu Zuhur ${time}`,
      },
      h(
        "svg",
        { viewBox: "0 0 64 64", "aria-hidden": true },
        h("circle", { className: "gema", cx: 32, cy: 32, r: 28 }),
        h("circle", { className: "gema dua", cx: 32, cy: 32, r: 28 }),
        h("circle", { className: "muka", cx: 32, cy: 32, r: 23 }),
        h("circle", { className: "landas", cx: 32, cy: 32, r: 28 }),
        h("circle", {
          className: "baki",
          cx: 32,
          cy: 32,
          r: 28,
          pathLength: 1,
          style: {
            strokeDashoffset:
              state === "hampir" ? 1 - left / early : state === "masuk" ? 0 : 1,
          },
        }),
        [...Array(12)].map((_, i) =>
          h("line", {
            key: i,
            className: "tanda",
            x1: 32,
            y1: 12,
            x2: 32,
            y2: i % 3 ? 14 : 16,
            transform: `rotate(${i * 30} 32 32)`,
          }),
        ),
        // Hands count on past a full turn, so they never spin backwards within the day
        hand("jam", sec / 120, 21),
        hand("minit", sec / 10, 16),
        hand("saat", sec * 6, 13),
        h("circle", { className: "paksi", cx: 32, cy: 32, r: 2.4 }),
        h(
          "g",
          { className: "edar" },
          h("path", { d: "M12.200 12.200A28 28 0 0 1 32 4" }),
          h("circle", { cx: 32, cy: 4, r: 4.6 }),
        ),
      ),
      h(
        "div",
        { "aria-hidden": true },
        h(
          "span",
          { key: state },
          {
            nanti: "Waktu Zuhur",
            hampir: h(
              D.Fragment,
              null,
              "Zuhur ",
              h("span", { className: "luas" }, time + ", "),
              "lagi",
            ),
            masuk: h(
              D.Fragment,
              null,
              "Sudah masuk",
              h("span", { className: "luas" }, " waktu"),
            ),
            lepas: "Waktu Zuhur",
          }[state],
        ),
        state === "hampir"
          ? h(Gerak.Clock, {
              text: `${two(Math.floor(left / 60))}:${two(left % 60)}`,
            })
          : h(Gerak.Clock, {
              key: state + "b",
              text: state === "masuk" ? "Zuhur" : time,
            }),
      ),
    );
  };
  // How far a running duty has gone, along the bottom of its heading
  const Elapsed = ({ slots, id, now }) => {
    const l = slots
        .filter((s) => s.categoryId === id && slotState(s, now) === "now")
        .map((s) => slotMins(s.time)),
      a = Math.min(...l.map((q) => q[0])),
      z = Math.max(...l.map((q) => q[1]));
    return h("i", {
      className: "g-lalu",
      style: { "--x": (now.mins - a) / (z - a) },
    });
  };
  const StateChip = ({ s }) => {
    const t = { now: "Sekarang", next: "Seterusnya", done: "Selesai" }[s];
    return t ? h("span", { className: "dm-chip " + s }, t) : null;
  };
  const emptyLabel = (s) =>
    picOf(s) ||
    (/ALL FEMALE/i.test(s.level)
      ? "Semua guru perempuan"
      : /ALL MALE/i.test(s.level)
        ? "Semua guru lelaki"
        : "Belum ada nama");

  // "Semua guru lelaki" is for every man, and "Semua guru perempuan" for every woman: for one person's own list,
  // their names are put in
  const fillAllOf = (slots, teachers) =>
    slots.map((s) => {
      const men = /ALL MALE/i.test(s.level),
        all = men || /ALL FEMALE/i.test(s.level);
      return all && !s.teacherIds.length
        ? {
            ...s,
            teacherIds: teachers
              .filter((t) => isMan(t) === men)
              .map((t) => t.id),
          }
        : s;
    });

  // Names in a slot, with whom a replacement stands in for
  const namesOf = (s, name) =>
    s.teacherIds
      .map((i) =>
        s.sub && s.sub[i] && name(s.sub[i])
          ? `${name(i)} (ganti ${name(s.sub[i])})`
          : name(i),
      )
      .filter(Boolean)
      .join(", ");
  const subTag = (s, id, teachers) => {
    const t = s.sub && teachers.find((q) => q.id === s.sub[id]);
    return t
      ? h("em", { key: "ganti", className: "dm-sub" }, "ganti " + t.name)
      : null;
  };
  // The roster as it is on the coming date of each day, replacements included. `only` fixes the date.
  const applySubs = (slots, subs, now, only) =>
    !subs || !subs.length
      ? slots
      : slots.map((s) => {
          const date =
            s.categoryId === "arrival" ? s.date : only || dateOf(s.day, now);
          const mine = subs.filter(
            (g) =>
              g.slotId === s.id &&
              g.date === date &&
              s.teacherIds.includes(g.out),
          );
          if (!mine.length) return s;
          const sub = {},
            teacherIds = s.teacherIds.map((i) => {
              const g = mine.find((q) => q.out === i);
              if (!g) return i;
              sub[g.in] = i;
              return g.in;
            });
          return { ...s, teacherIds, sub };
        });
  // Who can stand in on `date`: free that day, then fewest recent replacements, then fewest weekly duties.
  // People with another duty that day come last, marked `at`, for use when no one is free.
  // A name in brackets such as "TC ENGLISH (F)" is a post without a person yet, so it is not suggested.
  // `order` gives the numbers to sort by before that, smallest first: see `order` in SubPanel.
  const byOrder = (a, b) => a.reduce((n, v, i) => n || v - b[i], 0);
  const weekOf = (d) => {
    const q = new Date(d + "T00:00:00Z");
    q.setUTCDate(q.getUTCDate() - ((q.getUTCDay() + 6) % 7));
    return q.toISOString().slice(0, 10);
  };
  const standIns = (
    slots,
    subs,
    teachers,
    date,
    absent,
    order = () => [],
    partly = new Set(),
  ) => {
    const day = DAYS[new Date(date + "T00:00:00Z").getUTCDay() - 1],
      on = applySubs(slots, subs, null, date).filter(
        (s) => s.day === day && (s.categoryId !== "arrival" || s.date === date),
      ),
      away = new Set([
        ...absent,
        ...subs
          .filter((g) => g.date === date && !partly.has(g.out))
          .map((g) => g.out),
      ]);
    // a steady but date-dependent order for people who are otherwise equal
    const mix = (t) =>
      [...(t.id + date)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
    return teachers
      .filter((t) => !away.has(t.id) && !/\(/.test(t.name))
      .map((t) => ({
        t,
        at: on.filter((s) => s.teacherIds.includes(t.id)).map((s) => s.time),
        week: slots.filter((s) => counts(s) && s.teacherIds.includes(t.id))
          .length,
        times: subs.filter((g) => g.in === t.id).length,
        order: order(t.id, date),
      }))
      .sort(
        (a, b) =>
          byOrder(a.order, b.order) ||
          a.at.length - b.at.length ||
          a.times - b.times ||
          (a.t.light ? 1 : 0) - (b.t.light ? 1 : 0) ||
          a.week - b.week ||
          mix(a.t) - mix(b.t),
      );
  };
  const clash = (time, others) =>
    others.some((o) => {
      const a = slotMins(time),
        b = slotMins(o);
      return !a || !b || (a[0] < b[1] && b[0] < a[1]);
    });

  // ---- Read the names of absent teachers from a PDF. The file is read in the browser and is not sent anywhere ----
  const pdfLines = async (file) => {
    const lib = await import("./pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "pdf.worker.min.mjs",
      document.baseURI,
    ).href;
    const doc = await lib.getDocument({ data: await file.arrayBuffer() })
      .promise;
    const lines = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      let y = null;
      for (const i of items) {
        if (!i.str || !i.str.trim()) continue;
        if (y === null || Math.abs(i.transform[5] - y) > 3) lines.push(i.str);
        else lines[lines.length - 1] += " " + i.str;
        y = i.transform[5];
      }
    }
    return lines;
  };
  const { TITLES, sound, oneOff, callNames, whoIs, SICK, isCounted } =
    window.Nama;
  // The relief PDF from aSc Timetables. Only the sentence "following teachers will not teach today" names the
  // absent ones; the table below it also names the teachers who take their classes. -> full names, or null
  const reliefNames = (lines) => {
    const a = lines.findIndex((l) => /following teachers?.*not teach/i.test(l));
    if (a < 0) return null;
    const names = [lines[a].replace(/^.*not teach[^:]*:?/i, "")];
    for (const l of lines.slice(a + 1)) {
      if (/^\s*(absent|less|page is printed|asc\b)/i.test(l)) break;
      names.push(l);
    }
    // aSc drops the comma at the end of a line
    return names
      .flatMap((l) => l.split(/,|\band\b|&/))
      .map((n) => n.trim())
      .filter(Boolean);
  };
  // -> { ids, unsure: [[text, id]], unknown: [text], date, dated }
  const findAbsent = (lines, teachers, dates) => {
    const people = callNames(teachers);
    const ids = new Set(),
      unsure = new Map(),
      unknown = new Set();
    const relief = reliefNames(lines);
    for (const full of relief || []) {
      const who = whoIs(full, people);
      if (!who.ids.length) unknown.add(full);
      else if (who.sure) ids.add(who.ids[0]);
      else who.ids.forEach((i) => unsure.set(i, full));
    }
    let skip = 0;
    for (const line of relief ? [] : lines) {
      // who prepared or approved the list is not absent
      if (
        /disediakan|disahkan|diluluskan|disemak|prepared|approved|verified/i.test(
          line,
        )
      )
        skip = 3;
      if (skip-- > 0) continue;
      const w = line.match(/[A-Za-z']+/g) || [];
      w.forEach((word, i) => {
        const prev = (w[i - 1] || "").toLowerCase(),
          titled = TITLES.test(prev);
        if (TITLES.test(word.toLowerCase())) return;
        // a father's name is not the teacher's
        if (/^(bin|binti|bt|bte)$/.test(prev)) return;
        const k = sound(word),
          sure = people.filter((q) => q.key === k);
        if (sure.length) {
          if (k.length > 2 || titled) sure.forEach((q) => ids.add(q.id));
          return;
        }
        const near = people.filter(
          (q) =>
            (titled && k.length > 2 && q.key.startsWith(k)) ||
            (k.length > 4 &&
              q.key.length > 4 &&
              /^[A-Z]/.test(word) &&
              !/^harus$/i.test(word) &&
              oneOff(k, q.key)),
        );
        if (near.length === 1)
          unsure.set(near[0].id, titled ? w[i - 1] + " " + word : word);
        else if (/^(tc|sir|ust|ustaz|ustzh|ustazah)$/.test(prev))
          unknown.add(w[i - 1] + " " + word);
      });
    }
    ids.forEach((i) => unsure.delete(i));
    unsure.forEach((_, i) => ids.add(i));
    const MONTHS = "jan feb mac apr mei jun jul ogo sep okt nov dis".split(" "),
      EN = "jan feb mar apr may jun jul aug sep oct nov dec".split(" "),
      // a relief PDF starts with its own date; the date at the foot is when it was printed
      text = (relief ? lines.slice(0, 3) : lines).join("\n"),
      found = [
        ...text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](?:20)?(\d{2})\b/g),
        ...text.matchAll(
          /\b(\d{1,2})\.?\s+([A-Za-z]{3})[a-z]*\.?,?\s+20(\d{2})\b/g,
        ),
      ].map((m) => {
        const q = m[2].toLowerCase(),
          mo = +m[2] || Math.max(MONTHS.indexOf(q), EN.indexOf(q)) + 1;
        return `20${m[3]}-${String(mo).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      });
    return {
      ids: [...ids],
      unsure: [...unsure].map(([id, t]) => [t, id]),
      unknown: [...unknown],
      date: found.find((d) => dates.includes(d)) || "",
      dated: found[0] || "",
    };
  };

  // ---- Share one day's duty by WhatsApp. It only opens WhatsApp with the text; the sender picks the group ----
  // The day to share: the tab in view, or for "Semua Hari" today, moving to the next school day once today is over
  const shareDay = (day, slots, now) => {
    if (day !== "All") return day;
    const left = slots.some(
      (s) => s.day === now.day && slotState(s, now) !== "done",
    );
    return left ? now.day : nextDay(now);
  };
  // Date of the coming `day`, today included, as YYYY-MM-DD
  const dateOf = (day, now) => {
    const d = new Date(now.date + "T00:00:00Z");
    while (d.getUTCDay() !== DAYS.indexOf(day) + 1)
      d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const shareText = (slots, teachers, day, now) => {
    const date = dateOf(day, now),
      name = (i) => (teachers.find((t) => t.id === i) || {}).name,
      start = (s) => (slotMins(s.time) || [9999])[0];
    if (roster && roster.cuti[date])
      return `*${HARI_BM[day].toUpperCase()}* (${date.split("-").reverse().join("/")})\n\nCuti sekolah: ${roster.cuti[date]}. Tiada duty.`;
    const groups = Object.keys(DUTY_NAMES)
      .map((id) => ({
        id,
        l: slots
          .filter(
            (s) =>
              s.categoryId === id &&
              s.day === day &&
              (id !== "arrival" || s.date === date),
          )
          .sort((a, b) => start(a) - start(b)),
      }))
      .filter((g) => g.l.length)
      .sort((a, b) => start(a.l[0]) - start(b.l[0]));
    const line = (s) => {
      const level = String(s.level || "").split(" · ")[0],
        place =
          s.location +
          (level && level.toUpperCase() !== s.location.toUpperCase()
            ? ` (${level})`
            : "");
      return `• ${s.time}, ${place}\n   ${namesOf(s, name) || emptyLabel(s)}`;
    };
    return [
      `*DUTY HARI ${HARI_BM[day].toUpperCase()}* (${date.split("-").reverse().join("/")})`,
      ...groups.map(
        (g) =>
          `*${DUTY_NAMES[g.id].toUpperCase()}*\n${g.l.map(line).join("\n")}`,
      ),
      `Jadual penuh: ${location.origin + location.pathname}`,
    ].join("\n\n");
  };
  const SendIcon = () =>
    h(
      "svg",
      {
        width: 16,
        height: 16,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2.2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
      },
      h("path", { d: "M22 2 11 13M22 2l-7 20-4-9-9-4z" }),
    );
  const ShareButton = ({ slots, teachers, day, now }) => {
    if (!slots.length) return null;
    const d = shareDay(day, slots, now);
    return h(
      "a",
      {
        className: "dm-wa no-print",
        href:
          "https://wa.me/?text=" +
          encodeURIComponent(shareText(slots, teachers, d, now)),
        target: "_blank",
        rel: "noopener",
      },
      h(SendIcon),
      h("span", null, `WhatsApp duty ${HARI_BM[d]}`),
    );
  };

  // ---- Share a week of Arrival as one picture. The phone's share sheet passes it to WhatsApp, where the group is picked ----
  const AYAT = "Arrival Duty juga boleh dilihat di One Stop Center.";
  const dateBM = (d, o) =>
    new Date(d + "T00:00:00Z").toLocaleDateString("ms-MY", {
      timeZone: "UTC",
      ...o,
    });
  // "4 - 8 Januari 2027", or "30 Ogos - 3 September 2027"
  const weekBM = (a, b) =>
    `${dateBM(a, a.slice(0, 7) === b.slice(0, 7) ? { day: "numeric" } : { day: "numeric", month: "long" })} - ${dateBM(b, { day: "numeric", month: "long", year: "numeric" })}`;
  const arrivalPicture = (canvas, { slots, teachers, monday, ayat, logo }) => {
    const W = 1080,
      M = 48,
      ROW = 196,
      GAP = 18,
      TOP = 330,
      g = canvas.getContext("2d"),
      name = (i) => (teachers.find((t) => t.id === i) || {}).name,
      font = (w, px, f = "Figtree") => (g.font = `${w} ${px}px ${f}, sans-serif`),
      // names are never cut: a long one is written smaller
      text = (t, x, y, w, weight, px, color, f) => {
        for (font(weight, px, f); px > 18 && g.measureText(t).width > w; )
          font(weight, --px, f);
        g.fillStyle = color;
        g.fillText(t, x, y);
      },
      box = (x, y, w, hi, r, color) => {
        g.fillStyle = color;
        g.beginPath();
        g.roundRect(x, y, w, hi, r);
        g.fill();
      };
    font(600, 36);
    const lines = [];
    ayat.split(/\s+/).forEach((w) => {
      const l = lines.length - 1;
      if (l >= 0 && g.measureText(lines[l] + " " + w).width <= W - 2 * M - 72)
        lines[l] += " " + w;
      else if (w) lines.push(w);
    });
    const foot = lines.length ? 64 + lines.length * 48 : 0,
      footY = TOP + 5 * (ROW + GAP) + 10;
    canvas.width = W;
    canvas.height = footY + foot + (foot ? M : M - GAP);
    g.textBaseline = "alphabetic";
    g.fillStyle = "#edf3fa";
    g.fillRect(0, 0, W, canvas.height);
    g.fillStyle = "#0a1f3d";
    g.fillRect(0, 0, W, TOP - 32);
    if (logo) g.drawImage(logo, W - M - 190, 54, 190, 190);
    text("Arrival Duty", M, 148, 740, 800, 104, "#fff", "Bricolage");
    text(weekBM(monday, Turns.plus(monday, 4)), M, 208, 740, 700, 42, "#f9cd23");
    const time = (slots.find((s) => s.categoryId === "arrival") || {}).time;
    if (time) text(time, M, 256, 740, 500, 32, "#d3e4f7");
    DAYS.forEach((day, n) => {
      const y = TOP + n * (ROW + GAP),
        date = Turns.plus(monday, n),
        l = slots.filter(
          (s) => s.categoryId === "arrival" && s.day === day && s.date === date,
        ),
        x = M + 262,
        w = (W - M - x) / (l.length || 1),
        off = roster && roster.cuti[date];
      box(M, y, W - 2 * M, ROW, 28, "#fff");
      text(HARI_BM[day], M + 32, y + 98, 200, 800, 48, "#0a1f3d", "Bricolage");
      text(dateBM(date, { day: "numeric", month: "long" }), M + 32, y + 142, 200, 500, 28, "#44597a");
      if (off || !l.length)
        return text(off ? `Cuti: ${off}` : "Tiada Arrival", x, y + 112, W - M - x - 32, 600, 36, "#44597a");
      l.forEach((s, k) => {
        const at = x + k * w,
          who = s.teacherIds.filter(name),
          step = who.length > 1 ? 44 : 50;
        text(s.location, at, y + (who.length > 1 ? 56 : 82), w - 28, 600, 28, "#1766c4");
        if (!who.length)
          text("Belum ada nama", at, y + 132, w - 28, 600, 32, "#44597a");
        who.forEach((i, m) => {
          const into = s.sub && s.sub[i] && name(s.sub[i]),
            ny = y + (who.length > 1 ? 104 : 132) + m * step;
          text(
            name(i) + (into && who.length > 1 ? ` (ganti ${into})` : ""),
            at, ny, w - 28, 700, who.length > 1 ? 36 : 42, "#0a1f3d",
          );
          if (into && who.length === 1)
            text(`ganti ${into}`, at, ny + 36, w - 28, 500, 26, "#44597a");
        });
      });
    });
    if (foot) {
      box(M, footY, W - 2 * M, foot, 28, "#f9cd23");
      lines.forEach((t, n) =>
        text(t, M + 36, footY + 68 + n * 48, W - 2 * M - 72, 600, 36, "#0a1f3d"),
      );
    }
  };
  const shareArrival = async ({ slots, subs, teachers, now }) => {
    const make = (t, p, ...k) => {
      const e = Object.assign(document.createElement(t), p);
      e.append(...k);
      return e;
    };
    const plan = roster ? roster.plan : {},
      days = Turns.daysOf(plan),
      first = Turns.shownWeek(plan, now.date),
      last = days.length ? Turns.weekOf(days[days.length - 1]) : first;
    let monday = first,
      ayat = LS.getItem("ayat_arrival") ?? AYAT,
      file = null,
      turn = 0;
    const logo = await new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = "logo.png";
    });
    await Promise.allSettled([
      document.fonts.load("800 104px Bricolage"),
      ...[500, 600, 700].map((w) => document.fonts.load(`${w} 40px Figtree`)),
    ]);
    const canvas = make("canvas", {}),
      week = make("b", {}),
      say = make("p", { className: "kata", role: "status" }),
      arrow = (t, label, n) =>
        make("button", {
          type: "button",
          textContent: t,
          ariaLabel: label,
          onclick: () => {
            monday = Turns.plus(monday, n);
            draw();
          },
        }),
      back = arrow("‹", "Minggu sebelum", -7),
      next = arrow("›", "Minggu selepas", 7),
      field = make("textarea", { rows: 2, value: ayat, maxLength: 200 }),
      send = make("button", {
        type: "button",
        className: "ok",
        textContent: "Kongsi ke WhatsApp",
      }),
      save = make("button", { type: "button", textContent: "Simpan gambar" }),
      close = make("button", { type: "button", textContent: "Tutup" });
    const title = () => weekBM(monday, Turns.plus(monday, 4)),
      draw = () => {
        const mine = ++turn;
        file = null;
        send.disabled = save.disabled = true;
        say.textContent = "";
        week.textContent = title();
        back.disabled = monday <= first;
        next.disabled = monday >= last;
        const set = applySubs(
          roster ? Turns.weekly(slots, plan, roster.cuti, monday) : slots,
          subs,
          now,
        );
        arrivalPicture(canvas, { slots: set, teachers, monday, ayat, logo });
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Gambar Arrival Duty ${title()}`);
        // made before the tap: a phone opens the share sheet only right after one
        canvas.toBlob((b) => {
          if (mine !== turn) return;
          if (!b) return void (say.textContent = "Gambar gagal dibuat. Cuba lagi.");
          file = new File([b], `Arrival Duty ${title()}.png`, {
            type: "image/png",
          });
          send.disabled = save.disabled = false;
        }, "image/png");
      },
      download = () => {
        const a = make("a", {
          href: URL.createObjectURL(file),
          download: file.name,
        });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
      };
    field.oninput = () => {
      ayat = field.value.trim();
      LS.setItem("ayat_arrival", ayat);
      draw();
    };
    save.onclick = () => {
      download();
      say.textContent = "Gambar sudah disimpan.";
    };
    send.onclick = async () => {
      const text = `*Arrival Duty ${title()}*${ayat ? "\n" + ayat : ""}`,
        // WhatsApp on iPhone may take the text and drop the picture; the sentence is in the picture anyway
        pack = TAP_PLAYER ? { files: [file] } : { files: [file], text };
      if (navigator.canShare && navigator.canShare(pack))
        try {
          return void (await navigator.share(pack));
        } catch (e) {
          if (e.name === "AbortError") return;
        }
      download();
      window.open(
        "https://wa.me/?text=" + encodeURIComponent(text),
        "_blank",
        "noopener",
      );
      say.textContent =
        "Gambar sudah disimpan. Lampirkan dalam chat WhatsApp yang terbuka.";
    };
    const d = make(
      "dialog",
      { className: "dm dm-kongsi" },
      make("h2", { textContent: "Kongsi Arrival Duty" }),
      make("nav", {}, back, week, next),
      canvas,
      make("label", {}, "Ayat dalam gambar", field),
      say,
      make("div", {}, close, save, send),
    );
    close.onclick = () => d.close();
    d.onclose = () => d.remove();
    draw();
    document.body.append(d);
    d.showModal();
    send.focus();
  };
  const ArrivalShare = (p) => {
    const [busy, set] = D.useState(false);
    return h(
      "button",
      {
        className: "dm-wa no-print",
        disabled: busy,
        onClick: () => {
          set(true);
          shareArrival(p).finally(() => set(false));
        },
      },
      h(SendIcon),
      h("span", null, "WhatsApp"),
    );
  };

  // ---- Admin: teachers who are away for one day, one or many at once ----
  // The teachers' timetables, class relief and who has an email. Only for admin; null until loaded.
  // A teacher in the timetable who has no duty is known here as "n:" and the name in the timetable.
  let guru = null,
    guruError = null;
  let guruTurn = 0;
  const guruSet = (r) => {
    guruTurn++;
    const time = (q) => ({
      ...q,
      mula: J.mins(q.mula),
      tamat: J.mins(q.tamat),
    });
    const jadual = r.rows && J.unpack(r.rows);
    guru = {
      ...guru,
      ...(jadual && {
        rows: jadual.rows.map((q) => ({
          ...time(q),
          who: q.id || "n:" + q.nama,
        })),
        file: jadual.file,
        semua: jadual.semua, // in everybody's timetable
        never: jadual.never, // never given relief, as marked in Relief Class
      }),
      ...(r.relief && { relief: r.relief.map(time) }),
      ...(r.cuti && { cuti: r.cuti }),
      ...(r.email && {
        email: Object.fromEntries(r.email.map((e) => [e.id, e])),
      }),
    };
    guruError = null;
    dispatchEvent(new Event("dm-guru"));
  };
  const guruLoad = async () => {
    try {
      const at = guruTurn,
        r = await call({ aksi: "jadualGuru", token });
      // read before something was saved here: it would take that away again
      if (at === guruTurn) guruSet(r);
    } catch (e) {
      guruError = e;
      dispatchEvent(new Event("dm-guru"));
      throw e;
    }
  };
  const useGuru = () => {
    const [, set] = D.useState(0);
    D.useEffect(() => {
      const f = () => set((n) => n + 1);
      addEventListener("dm-guru", f);
      return () => removeEventListener("dm-guru", f);
    }, []);
    return guru;
  };
  const J = window.JadualGuru;
  const overlap = (a, b) => a[0] < b[1] && b[0] < a[1];

  // A list as typed in WhatsApp: "Relief 4/12", then "1. TC Nama time off (P1-P4)", "2. Sir Nama - mc"
  // -> { found: [{ who, part }], unsure: [[text, who]], unknown: [text], date, dated }
  const readList = (text, teachers, rows, dates) => {
    const people = callNames(teachers),
      extra = [...new Set(rows.filter((q) => !q.id).map((q) => q.nama))].map(
        (n) => ({
          id: "n:" + n,
          words: (n.match(/[A-Za-z']+/g) || []).map((w) =>
            sound(w).replace(/^(nur|nor)(?=.{3})/, ""),
          ),
          said: (n.match(/[A-Za-z']+/g) || []).map(sound),
        }),
      );
    const found = [],
      unsure = [],
      unknown = [];
    let dated = "",
      date = "";
    for (const raw of text.split(/\n/)) {
      const line = raw
        .replace(/[\u200b-\u200f\u2060\ufeff*_]/g, "")
        .replace(/\u00a0/g, " ")
        .trim();
      if (!line) continue;
      const item = /^(\d{1,2}\s*[.)]|[-•])\s*/.exec(line),
        d = !item && window.Masa.dateIn(line);
      if (d) {
        const end = `-${d[1].padStart(2, "0")}-${d[0].padStart(2, "0")}`;
        dated = `${d[0]}/${d[1]}`;
        date = dates.find((q) => q.endsWith(end)) || "";
        continue;
      }
      if (!item && /relief|tidak hadir|absent|cuti hari|^tarikh/i.test(line))
        continue;
      const {
        part,
        ask,
        text: full,
      } = window.Masa.read(line.slice(item ? item[0].length : 0));
      const w = (
        full
          .replace(
            /^(t|c|s|u|us|tc|teacher|cikgu|cik|puan|sir|ust|ustaz|ustzh|ustazah)\.?\s+/i,
            "",
          )
          .split(
            /\(|,|:|\s[-–]|[-–]\s|\b(?:time ?off|time ?slip|slip|personal|peribadi|umrah|haji|follow|f\/up|mc|cuti|emergency|el|al|sakit|half day|separuh|kursus|course|mesyuarat|meeting|bengkel|workshop|training|bersalin|maternity|hospital|masuk|wad|warded|rasmi|sick|demam|medical|annual|temu ?janji|appointment|check.?up|kecemasan|urgent)\b/i,
          )[0]
          .match(/[A-Za-z']+/g) || []
      ).map(sound);
      const label = full.split(/\(|,|\s[-–]|[-–]\s/)[0].trim();
      if (!w.length) {
        unknown.push(label || line);
        continue;
      }
      let who = "",
        maybe = [],
        sure = true;
      const one = whoIs(w.join(" "), people);
      if (one.ids.length === 1) {
        who = one.ids[0];
        sure = one.sure;
      } else {
        const inTable = extra.filter((q) =>
          q.words.includes(w[0].replace(/^(nur|nor)(?=.{3})/, "")),
        );
        if (inTable.length === 1) {
          who = inTable[0].id;
          sure = inTable[0].said.includes(w[0]); // "Xxxx" for "Norxxxx" is to be checked
        }
        else {
          const near = people
            .filter((q) => w[0].length > 2 && q.key.startsWith(w[0]))
            .map((q) => q.id);
          // spelt wrong: the nearest name, shown on the page for checking
          const l = near.length
            ? near
            : window.Nama.nearest(w, [
                ...people.map((q) => ({ id: q.id, s: [q.key], f: [] })),
                ...extra.map((q) => ({ id: q.id, s: [], f: q.words })),
              ]);
          if (l.length === 1) who = l[0];
          else maybe = l;
          sure = false;
        }
      }
      if (!who) {
        const m = maybe
          .slice(0, 3)
          .map((i) => (teachers.find((t) => t.id === i) || {}).name)
          .filter(Boolean);
        unknown.push(
          label + (m.length ? ` (mungkin ${m.join(" atau ")}?)` : ""),
        );
        continue;
      }
      const why = full
        .slice(full.indexOf(label) + label.length)
        .replace(/[()]/g, " ")
        .replace(/(\s*,)+\s*/g, ", ")
        .replace(/\s+/g, " ")
        .replace(/^[\s\-–:,]+|[\s\-–:,]+$/g, "");
      const said =
        /\b(time ?off|time ?slip|slip|personal|peribadi|umrah|haji|mc|cuti|emergency|el|al|sakit|half day|separuh hari|kursus|course|mesyuarat|meeting|bengkel|workshop|training|bersalin|maternity|masuk|hospital|wad|warded|rasmi|sick|demam|medical|annual|temu ?janji|appointment|check.?up|kecemasan|urgent)\b.*/i.exec(
          full.replace(/\(.*$/, ""),
        );
      found.push({
        who,
        part,
        ask,
        why: why || (said ? said[0].replace(/[\s,]+$/, "") : ""),
      });
      if (!sure) unsure.push([label, who]);
    }
    return { found, unsure, unknown, date, dated };
  };

  const SubPanel = ({ slots: roll, subs, teachers, settings, now }) => {
    const all = useGuru(),
      G = D.useMemo(
        () => (all && all.rows ? J.settle(all, teachers) : all),
        [all, teachers],
      ),
      table = (G && G.rows) || [];
    D.useEffect(() => {
      guruLoad().catch(() => {});
    }, []);
    // while this panel is in view, the floating draft buttons would only cover it
    const ref = D.useRef(null);
    D.useEffect(() => {
      const o = new IntersectionObserver(
        ([e]) =>
          document.body.classList.toggle("dm-ganti-on", e.isIntersecting),
        { rootMargin: "0px 0px -120px 0px" },
      );
      o.observe(ref.current);
      return () => {
        o.disconnect();
        document.body.classList.remove("dm-ganti-on");
      };
    }, []);
    const [away, setAway] = D.useState([]),
      [date, setDate] = D.useState(""),
      [pick, setPick] = D.useState({}),
      [busy, setBusy] = D.useState(""),
      [read, setRead] = D.useState(null),
      [edit, setEdit] = D.useState(""),
      [text, setText] = D.useState(""),
      [part, setPart] = D.useState({}), // who is away for some periods only: { id: [1, 4] }
      [tick, setTick] = D.useState({}), // counted or not, when admin chose it by hand: { id: true }
      [why, setWhy] = D.useState({}), // the reason, as typed
      [cpick, setCpick] = D.useState({}), // class relief chosen by hand
      [memo, setMemo] = D.useState({}),
      [done, setDone] = D.useState("");
    // Someone who is only in the timetable goes by a short name, the same one as in Relief Class
    const plain = (n) => n.replace(/^(teacher|cikgu)\s+/i, ""),
      inTable = {},
      shorts = {},
      taken0 = new Set(teachers.map((t) => t.name));
    table.forEach((q) => (inTable[q.who] = plain(q.nama)));
    Object.keys(inTable)
      .filter((i) => i.startsWith("n:"))
      .forEach((i) =>
        taken0.add((shorts[i] = window.Nama.shortName(inTable[i], taken0))),
      );
    const name = (i) =>
      String(i).startsWith("n:")
        ? shorts[i] || i.slice(2)
        : (teachers.find((t) => t.id === i) || {}).name;
    const names = (l) => l.map(name).filter(Boolean).join(", ");
    const dm = (d) => d.split("-").reverse().slice(0, 2).join("/"),
      dayOf = (d) => DAYS[new Date(d + "T00:00:00Z").getUTCDay() - 1];
    // Everyone known to be away on a date, also those without a duty, so that they are never suggested
    const [goneHere, setGone] = D.useState(() => {
      try {
        return JSON.parse(LS.getItem("away")) || {};
      } catch {
        return {};
      }
    });
    const gone = { ...goneHere };
    const partly = {}; // saved as away for part of a date: { date: { id: part } }
    ((G && G.cuti) || []).forEach((g) => {
      const p = g.waktu && window.Masa.read(`x (${g.waktu})`).part;
      if (p) (partly[g.tarikh] = partly[g.tarikh] || {})[g.id] = p;
      else gone[g.tarikh] = [...(gone[g.tarikh] || []), g.id];
    });
    const forget = (d, id) => {
      const g = {
        ...goneHere,
        [d]: (goneHere[d] || []).filter((i) => i !== id),
      };
      setGone(g);
      LS.setItem("away", JSON.stringify(g));
    };
    const remember = (d, ids) => {
      const g = Object.fromEntries(
        Object.entries(goneHere).filter(([k]) => k >= now.date),
      );
      g[d] = [...new Set([...(g[d] || []), ...ids])];
      setGone(g);
      LS.setItem("away", JSON.stringify(g));
    };
    // Today and the school days after it, ten in all
    const dates = [];
    for (
      let d = new Date(now.date + "T00:00:00Z");
      dates.length < 10;
      d.setUTCDate(d.getUTCDate() + 1)
    )
      if (d.getUTCDay() % 6 && !roster.cuti[d.toISOString().slice(0, 10)])
        dates.push(d.toISOString().slice(0, 10));
    const on = dates.includes(date) ? date : dates[0],
      day = dayOf(on);
    // the roster with the Arrival names of the week of a date
    const slotsOn = (d) =>
        Turns.weekly(roll, roster.plan, roster.cuti, Turns.weekOf(d)),
      slots = slotsOn(on);
    // Minutes someone away for some periods is gone; null when the bells are not known
    const goneAt = (i, p = part[i], d = day) => {
      if (!p) return [0, 1440];
      if (p.t) return p.t;
      const l = table.filter(
        (q) => q.hari === d && +q.waktu >= p[0] && +q.waktu <= p[1],
      );
      return l.length
        ? [
            Math.min(...l.map((q) => q.mula)),
            Math.max(...l.map((q) => q.tamat)),
          ]
        : null;
    };
    const isAway = (i, t) => {
      const g = goneAt(i);
      return !g || !t || overlap(g, t);
    };
    // Away for part of the date, and just then
    const outThen = (i, d, t) => {
      if (d === on && away.includes(i)) return isAway(i, t);
      const p = (partly[d] || {})[i];
      if (!p) return false;
      const g = goneAt(i, p, dayOf(d));
      return !g || !t || overlap(g, t);
    };
    // Those who are not there at all on the date on screen, and those who are there for part of it
    const whole = [
        ...away.filter((i) => !part[i]),
        ...(gone[on] || []).filter((i) => !(away.includes(i) && part[i])),
      ],
      partOn = (d) =>
        new Set([
          ...Object.keys(partly[d] || {}),
          ...(d === on ? away.filter((i) => part[i]) : []),
        ]);
    const rows = applySubs(slots, subs, now, on)
      .filter(
        (s) => s.day === day && (s.categoryId !== "arrival" || s.date === on),
      )
      .flatMap((s) =>
        s.teacherIds
          .filter((i) => away.includes(i) && isAway(i, slotMins(s.time)))
          // when the absent one was already standing in, the new person stands in for the original teacher
          .map((i) => ({
            key: s.id + "|" + i,
            s,
            i,
            out: (s.sub && s.sub[i]) || i,
          })),
      )
      .sort(
        (a, b) =>
          (slotMins(a.s.time) || [9999])[0] - (slotMins(b.s.time) || [9999])[0],
      );
    const relief = (G && G.relief) || [];
    const leave = (G && G.cuti) || [];
    // The third school day of MC in a row is no longer a short one
    const before = [];
    for (
      let d = new Date(on + "T00:00:00Z"), n = 0;
      before.length < 2 && n < 60;
      n++
    ) {
      d.setUTCDate(d.getUTCDate() - 1);
      const k = d.toISOString().slice(0, 10);
      if (d.getUTCDay() % 6 && !roster.cuti[k]) before.push(k);
    }
    const longMC = (i) =>
        before.length === 2 &&
        before.every((d) =>
          leave.some((g) => g.id === i && g.tarikh === d && SICK.test(g.sebab)),
        ),
      counted = (i) =>
        tick[i] === undefined
          ? !!(part[i] && part[i].t) ||
            (isCounted(why[i]) && !(SICK.test(why[i] || "") && longMC(i)))
          : tick[i];
    const turns = (i, d) =>
      subs.filter((g) => g.in === i && weekOf(g.date) === weekOf(d)).length +
      relief.filter((g) => g.in === i && weekOf(g.tarikh) === weekOf(d)).length;
    // How often others stood in for someone in the last 60 days, against how often they stood in themselves.
    // It counts duties and classes, not days away: a day off without any burdens nobody.
    const exempt = new Set(
        leave
          .filter((g) => g.dikira === "Tidak")
          .map((g) => g.tarikh + "|" + g.id),
      ),
      tally = {},
      count = (i) => (tally[i] = tally[i] || { helped: 0, gave: 0, last: "" });
    [
      ...subs.map((g) => ({ d: g.date, out: g.out, in: g.in })),
      ...relief
        .filter((g) => g.in !== "x" && g.in !== "c") // not Cancelled or Combine
        .map((g) => ({ d: g.tarikh, out: g.out, in: g.in })),
    ].forEach((g) => {
      if (!exempt.has(g.d + "|" + g.out)) count(g.out).helped++;
      const c = count(g.in);
      c.gave++;
      if (g.d > c.last) c.last = g.d;
    });
    const owes = (i) => (tally[i] ? tally[i].helped - tally[i].gave : 0);
    // Whose turn is it? Once a week for everyone; then the largest balance; then who stood in longest ago.
    // `more` counts the turns already given in the list on screen.
    const order = (i, d, more = 0) => [
      turns(i, d) + more,
      more - owes(i),
      tally[i] ? +tally[i].last.replace(/-/g, "") : 0,
    ];
    const turnText = (i, o) =>
      (owes(i) > 0 ? `baki ${owes(i)}, ` : "") +
      (o[0] ? `sudah ganti ${o[0]} kali minggu itu` : "belum ganti minggu itu");
    // also those who are not in the new timetable
    const gone0 = J.notInTable(teachers, table, G && G.file),
      marks = J.marksOf(G && G.never),
      noClass = new Set([...marks.k, ...gone0]),
      noDuty = new Set([...marks.d, ...gone0]),
      blocks = J.blocksOf(settings, G && G.never),
      // a period kept free for this teacher
      isShut = (i, d, t) =>
        !!t && J.shut(blocks, table, i, dayOf(d)).some((b) => overlap(b, t));
    const rota = teachers
      .filter((t) => !/\(/.test(t.name))
      .map((t) => t.id)
      .concat(Object.keys(tally).filter((i) => i.startsWith("n:")))
      .filter((i) => !noDuty.has(i) || !noClass.has(i))
      .map((i) => ({ i, ...count(i), o: order(i, on) }))
      .sort((a, b) => byOrder(a.o, b.o) || name(a.i).localeCompare(name(b.i)));
    const people = standIns(
      slots,
      subs,
      teachers,
      on,
      whole,
      order,
      partOn(on),
    );
    // someone in class at that time cannot stand in
    const inClass = (i, d, t) =>
      !!t &&
      table.some(
        (q) =>
          q.who === i && q.hari === dayOf(d) && overlap([q.mula, q.tamat], t),
      );
    const inRelief = (i, d, t) =>
      !!t &&
      relief.some(
        (q) => q.in === i && q.tarikh === d && overlap([q.mula, q.tamat], t),
      );
    const canDo = (s) =>
      people.filter(
        (f) =>
          !noDuty.has(f.t.id) &&
          !isShut(f.t.id, on, slotMins(s.time)) &&
          !outThen(f.t.id, on, slotMins(s.time)) &&
          mayDo(s, f.t) &&
          !clash(s.time, f.at) &&
          !inClass(f.t.id, on, slotMins(s.time)) &&
          !inRelief(f.t.id, on, slotMins(s.time)),
      );
    // for Name Taker the standby comes before everyone else
    const first = (s, l) => {
      const i = menOnly(s) && standbyIn(s);
      return i
        ? [...l.filter((f) => f.t.id === i), ...l.filter((f) => f.t.id !== i)]
        : l;
    };
    // One person for each duty; "" means nobody yet. A choice made by hand comes first.
    const chosen = {},
      used = new Set(Object.values(pick).filter(Boolean));
    // Name Taker goes first, so that the men are not given to other duties before it
    [...rows]
      .sort((a, b) => menOnly(b.s) - menOnly(a.s))
      .forEach((r) => {
        const f =
          r.key in pick
            ? null
            : first(r.s, canDo(r.s)).find((q) => !used.has(q.t.id));
        chosen[r.key] = r.key in pick ? pick[r.key] : f ? f.t.id : "";
        if (f) used.add(f.t.id);
      });
    // ---- Classes of the absent teachers, one row for each period ----
    const reliefKey = (q) => [q.tarikh, q.mula, q.out].join("|");
    const lessons = table
      .filter(
        (q) =>
          q.hari === day &&
          away.includes(q.who) &&
          isAway(q.who, [q.mula, q.tamat]) &&
          !relief.some(
            (g) => g.tarikh === on && g.mula === q.mula && g.out === q.who,
          ),
      )
      .map((q) => ({ ...q, key: q.who + "|" + q.mula }))
      .sort((a, b) => a.mula - b.mula || a.nama.localeCompare(b.nama));
    const staff = [...new Set(table.map((q) => q.who))],
      dutyThen = applySubs(
        slots,
        [
          ...subs,
          ...rows
            .filter((r) => chosen[r.key])
            .map((r) => ({
              slotId: r.s.id,
              date: on,
              out: r.out,
              in: chosen[r.key],
            })),
        ],
        now,
        on,
      ).filter(
        (s) => s.day === day && (s.categoryId !== "arrival" || s.date === on),
      );
    const absent = new Set(whole);
    // Free in that period, on the date; those who have not stood in that week first, then fewest lately, then fewest classes that day
    const freeFor = (d, t, out, taken, skip, duties) =>
      staff
        .filter(
          (i) =>
            i !== out &&
            !noClass.has(i) &&
            !isShut(i, d, t) &&
            !skip.has(i) &&
            !outThen(i, d, t) &&
            name(i) &&
            // a post without a person yet
            (!/\(/.test(name(i)) || inTable[i]) &&
            !inClass(i, d, t) &&
            !inRelief(i, d, t) &&
            !taken.some((q) => q.in === i && overlap(q.t, t)) &&
            !duties.some((s) => {
              const m = slotMins(s.time);
              return s.teacherIds.includes(i) && m && overlap(m, t);
            }),
        )
        .map((i) => ({
          i,
          order: order(
            i,
            d,
            taken.filter((q) => q.in === i).length +
              (d === on ? rows.filter((r) => chosen[r.key] === i).length : 0),
          ),
          times: relief.filter((q) => q.in === i).length,
          load: table.filter((q) => q.who === i && q.hari === dayOf(d)).length,
        }))
        .sort(
          (a, b) =>
            byOrder(a.order, b.order) ||
            a.times - b.times ||
            a.load - b.load ||
            name(a.i).localeCompare(name(b.i)),
        );
    const cls = {},
      taken = [],
      SPECIAL = { x: "Cancelled", c: "Combine" };
    // choices made by hand hold their place before the rest is filled in
    lessons.forEach((q) => {
      const v = cpick[q.key];
      if (v === undefined) return;
      const t = [q.mula, q.tamat],
        ok =
          !v ||
          SPECIAL[v] ||
          freeFor(on, t, q.who, taken, absent, dutyThen).some((f) => f.i === v);
      if (!ok) return;
      cls[q.key] = v;
      if (v && !SPECIAL[v]) taken.push({ in: v, t, key: q.key });
    });
    // The rest in rounds: everyone who is free gets one before anyone gets a second that day,
    // and whoever has the fewest classes that day comes first
    const left = lessons.filter((q) => !(q.key in cls)),
      dayLoad = {},
      dayAdd = (i) => (dayLoad[i] = (dayLoad[i] || 0) + 1);
    relief.forEach((g) => g.tarikh === on && dayAdd(g.in));
    subs.forEach((g) => g.date === on && dayAdd(g.in));
    rows.forEach((r) => chosen[r.key] && dayAdd(chosen[r.key]));
    taken.forEach((g) => dayAdd(g.in));
    window.Agih.share({
      rows: left.map((q) => {
        const t = [q.mula, q.tamat];
        return {
          t,
          can: freeFor(on, t, q.who, taken, absent, dutyThen).map((f) => f.i),
        };
      }),
      load: dayLoad,
      rank: (i) => [
        table.filter((q) => q.who === i && q.hari === day).length,
        ...order(i, on),
      ],
    }).forEach((i, n) => {
      const q = left[n];
      cls[q.key] = i;
      if (!i) return;
      dayAdd(i);
      taken.push({ in: i, t: [q.mula, q.tamat], key: q.key });
    });
    const freeLabel = (f) =>
      `${name(f.i)} (${dayLoad[f.i] ? `dapat ${dayLoad[f.i]} hari itu, ` : ""}${turnText(f.i, f.order)}, ${f.load} kelas hari itu)`;
    const freeNow = (q) =>
      freeFor(
        on,
        [q.mula, q.tamat],
        q.who,
        taken.filter((k) => k.key !== q.key),
        absent,
        dutyThen,
      ).sort(
        (a, b) => (dayLoad[a.i] || 0) - (dayLoad[b.i] || 0) || a.load - b.load,
      );
    // Whoever has more than one that day, and why
    const twice = [...new Set(lessons.map((q) => cls[q.key]))]
      .filter((i) => i && dayLoad[i] > 1)
      .map((i) => ({
        i,
        n: dayLoad[i],
        fixed: lessons.some(
          (q) =>
            cls[q.key] === i &&
            freeNow(q).some((f) => (dayLoad[f.i] || 0) < dayLoad[i] - 1),
        ),
      }));
    const newRelief = lessons
      .filter((q) => cls[q.key])
      .map((q) => ({
        tarikh: on,
        waktu: q.waktu,
        mula: J.hhmm(q.mula),
        tamat: J.hhmm(q.tamat),
        out: q.who,
        outNama: name(q.who) || q.nama,
        subjek: q.subjek,
        kelas: q.kelas,
        in: cls[q.key],
        inNama: SPECIAL[cls[q.key]] || name(cls[q.key]),
        nota: cls[q.key] === "c" ? memo[q.key] || "" : "",
      }));
    const countToggle = (yes, fn, who) =>
      h(
        "button",
        {
          type: "button",
          className: "kira" + (yes ? " ya" : ""),
          disabled: !!busy,
          "aria-label": `${who}: ${yes ? "dikira" : "tidak dikira"}. Tekan untuk tukar.`,
          onClick: fn,
        },
        yes ? "Dikira" : "Tidak dikira",
      );
    const keepLeave = (add, drop) =>
      call({ aksi: "simpanCuti", token, tambah: add, buang: drop }).then(
        guruSet,
      );
    const keepRelief = (add, drop) =>
      call({ aksi: "simpanRelief", token, tambah: add, buang: drop }).then(
        guruSet,
      );

    const choose = (key, id) => {
      const next = { ...chosen, [key]: id },
        other = id && Object.keys(chosen).find((k) => chosen[k] === id);
      // taken from another duty: the two change places
      if (other && other !== key) next[other] = chosen[key];
      setPick(next);
    };
    const where = (s) => {
      const l = String(s.level || "").split(" · ")[0];
      return `${s.time}, ${s.location}${l && l.toUpperCase() !== s.location.toUpperCase() ? ` (${l})` : ""}`;
    };
    const label = (f) =>
      `${f.t.name} (${turnText(f.t.id, f.order)}, ${f.at.length ? "ada duty lain hari itu" : `${f.week} duty seminggu`})`;
    const change = (ids, keep) => {
      setAway(ids);
      setPick({});
      setCpick({});
      setDone("");
      if (!keep) setRead(null);
    };
    const paste = () => {
      const r = readList(text, teachers, table, dates);
      if (r.date) setDate(r.date);
      change([...new Set([...away, ...r.found.map((q) => q.who)])], true);
      setPart((p) => ({
        ...p,
        ...Object.fromEntries(r.found.map((q) => [q.who, q.part])),
      }));
      // a new reason is judged afresh
      setTick((p) => ({
        ...p,
        ...Object.fromEntries(r.found.map((q) => [q.who, undefined])),
      }));
      setWhy((p) => ({
        ...p,
        ...Object.fromEntries(r.found.map((q) => [q.who, q.why])),
      }));
      setRead({
        ...r,
        ids: r.found.map((q) => q.who),
        asks: r.found.filter((q) => q.ask),
        list: true,
        noTable: !table.length,
        dated: r.dated && !r.date ? r.dated : "",
      });
    };
    const upload = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      setBusy("read");
      setDone("");
      try {
        const lines = await pdfLines(file);
        if (!lines.join("").trim())
          return void setRead({
            bad: "PDF ini ialah gambar atau hasil scan, jadi namanya tidak dapat dibaca. Pilih nama cikgu di bawah.",
          });
        // a relief table without its list of absent teachers: its names are mostly the ones standing in
        if (/\bSubstitutes\b/.test(lines.join(" ")) && !reliefNames(lines))
          return void setRead({
            bad: "Senarai cikgu tidak hadir tiada di bahagian atas PDF ini. Pilih nama cikgu di bawah.",
          });
        const r = findAbsent(lines, teachers, dates);
        if (r.date) setDate(r.date);
        change([...new Set([...away, ...r.ids])], true);
        setRead({ ...r, file: file.name });
      } catch (x) {
        console.error(x);
        setRead({
          bad: "Fail ini tidak dapat dibaca. Pastikan ia PDF, atau pilih nama cikgu di bawah.",
        });
      } finally {
        setBusy("");
      }
    };
    const run = async (f, ok) => {
      setBusy("save");
      try {
        await saveSubs(f);
        setPick({});
        setEdit("");
        setDone(ok);
        return true;
      } catch (e) {
        await uiAlert("Tidak dapat disimpan: " + e.message);
      } finally {
        setBusy("");
      }
    };
    const same = (a, g) =>
      a.slotId === g.slotId && a.date === g.date && a.out === g.out;
    const add = rows
      .filter((r) => chosen[r.key])
      .map((r) => ({
        slotId: r.s.id,
        date: on,
        out: r.out,
        in: chosen[r.key],
      }));
    const save = async () => {
      const ids = away.filter((i) => !part[i]),
        fresh = newRelief;
      const say = [
        add.length && `${add.length} duty`,
        fresh.length && `${fresh.length} kelas`,
      ]
        .filter(Boolean)
        .join(" dan ");
      if (G) {
        setBusy("save");
        try {
          await keepLeave(
            away.map((i) => ({
              tarikh: on,
              id: i,
              nama: name(i),
              sebab: why[i] || "",
              dikira: counted(i) ? "Ya" : "Tidak",
              waktu: window.Masa.say(part[i]),
            })),
            [],
          );
          if (fresh.length) await keepRelief(fresh, []);
        } catch (e) {
          setBusy("");
          return void (await uiAlert("Tidak dapat disimpan: " + e.message));
        }
        setBusy("");
      }
      const text = !say
        ? `Siap. Cuti pada ${HARI_BM[day]} ${dm(on)} sudah direkod.`
        : `Siap. ${say} pada ${HARI_BM[day]} ${dm(on)} sudah ada pengganti${add.length ? ", dan semua cikgu sudah nampak duty itu di website" : ""}. Tekan WhatsApp untuk hantar ke group.`;
      if (add.length) {
        const ok = await run(
          (l) => [...l.filter((g) => !add.some((a) => same(a, g))), ...add],
          text,
        );
        if (!ok) return;
      } else setDone(text);
      remember(on, ids);
      setAway([]);
      setPart({});
      setWhy({});
      setTick({});
      setCpick({});
      setMemo({});
      setText("");
      setRead(null);
    };
    const cancel = async (g) => {
      const q = `Batalkan ganti ini?\n\n${name(g.out)} akan bertugas semula pada ${HARI_BM[g.s.day]} ${dm(g.date)}.`;
      if (await uiConfirm(q))
        run((l) => l.filter((a) => !same(a, g)), "Ganti sudah dibatalkan.");
    };
    const swap = async (g, id) => {
      const ok = await run(
        (l) => l.map((a) => (same(a, g) ? { ...a, in: id } : a)),
        `Sudah ditukar. ${name(id)} ganti ${name(g.out)} pada ${HARI_BM[g.s.day]} ${dm(g.date)}.`,
      );
      if (ok) remember(g.date, [g.in]);
    };
    const coming = subs
      .filter((g) => g.date >= now.date)
      .map((g) => ({
        ...g,
        s: slotsOn(g.date).find((s) => s.id === g.slotId),
      }))
      .filter((g) => g.s && g.s.teacherIds.includes(g.out))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (slotMins(a.s.time) || [9999])[0] - (slotMins(b.s.time) || [9999])[0],
      );
    const comingRelief = relief
      .filter((g) => g.tarikh >= now.date)
      .sort((a, b) => a.mula - b.mula || a.outNama.localeCompare(b.outNama));
    const groups = [
      ...new Set([
        ...coming.map((g) => g.date),
        ...comingRelief.map((g) => g.tarikh),
        ...leave.filter((g) => g.tarikh >= now.date).map((g) => g.tarikh),
      ]),
    ]
      .sort()
      .map((d) => ({
        d,
        l: coming.filter((g) => g.date === d),
        c: comingRelief.filter((g) => g.tarikh === d),
        a: leave.filter((g) => g.tarikh === d),
      }));
    const bell = (g) => `P${g.waktu} (${J.show(g.mula)}-${J.show(g.tamat)})`,
      result = (g) =>
        g.in === "x"
          ? "Cancelled"
          : g.in === "c"
            ? "Combine" + (g.nota ? " " + g.nota : "")
            : name(g.in) || g.inNama;
    const swapRelief = async (g, to) => {
      setBusy("save");
      try {
        await keepRelief(
          to
            ? [
                {
                  ...g,
                  mula: J.hhmm(g.mula),
                  tamat: J.hhmm(g.tamat),
                  in: to,
                  inNama: SPECIAL[to] || name(to),
                  nota: "",
                },
              ]
            : [],
          [reliefKey({ ...g, mula: J.hhmm(g.mula) })],
        );
        setEdit("");
        setDone(
          to ? "Relief kelas sudah ditukar." : "Relief kelas sudah dibatalkan.",
        );
      } catch (e) {
        await uiAlert("Tidak dapat disimpan: " + e.message);
      } finally {
        setBusy("");
      }
    };
    const reliefPdf = (q) =>
      savePdf(
        J.reliefPdf({
          title: `${HARI_BM[dayOf(q.d)]}, ${q.d.split("-").reverse().map(Number).join("/")}`,
          absent: [
            ...new Set([
              ...q.a.map(
                (g) =>
                  (inTable[g.id] || name(g.id) || g.nama) +
                  (g.waktu ? ` (${g.waktu})` : ""),
              ),
              ...q.c
                .filter((g) => !q.a.some((a) => a.id === g.out))
                .map((g) => inTable[g.out] || g.outNama),
              ...q.l
                .filter((g) => !q.a.some((a) => a.id === g.out))
                .map((g) => inTable[g.out] || name(g.out)),
            ]),
          ],
          classes: q.c.map((g) => ({
            out: inTable[g.out] || g.outNama,
            cells: [
              `P${g.waktu}  ${J.show(g.mula)}-${J.show(g.tamat)}`,
              g.subjek,
              g.kelas,
              result(g),
            ],
          })),
          duties: q.l.map((g) => ({
            out: inTable[g.out] || name(g.out),
            cells: [
              g.s.time,
              DUTY_NAMES[g.s.categoryId],
              g.s.location,
              name(g.in),
            ],
          })),
        }),
        `Relief ${q.d}.pdf`,
      );
    // For the group: only who stands in, when and where. One line each, in the order of the day
    const wa = ({ d, l, c }) => {
      const line = (who, t, place) => ({
        at: t[0],
        end: t[1],
        who,
        place,
      });
      const all = [
        ...c.map((g) => line(result(g), [g.mula, g.tamat], g.kelas)),
        ...l.map((g) =>
          line(
            name(g.in),
            slotMins(g.s.time) || [9999, 9999],
            `${DUTY_NAMES[g.s.categoryId]} ${g.s.location}`,
          ),
        ),
      ].sort((p, q) => p.at - q.at);
      // two periods in a row with the same class are one stretch
      const joined = [];
      for (const q of all) {
        const p = joined.find(
          (o) => o.who === q.who && o.place === q.place && o.end === q.at,
        );
        if (p) p.end = q.end;
        else joined.push({ ...q });
      }
      return (
        "https://wa.me/?text=" +
        encodeURIComponent(
          [
            `*RELIEF ${HARI_BM[dayOf(d)].toUpperCase()} (${d.split("-").reverse().slice(0, 2).map(Number).join("/")})*`,
            joined
              .map(
                (q) =>
                  `*${q.who}*: ${q.at < 9999 ? `${J.show(q.at)}-${J.show(q.end)}, ` : ""}${q.place}`,
              )
              .join("\n"),
          ].join("\n\n"),
        )
      );
    };
    // The whole day, half of it, or some hours
    const whenPick = (i) => {
      const M = window.Masa,
        p = part[i],
        set = (v) => {
          setPart({ ...part, [i]: v });
          setPick({});
          setCpick({});
        },
        box = (key, label, value, list, f) =>
          h(
            "select",
            {
              key,
              value,
              className: p ? "separa" : "",
              disabled: !!busy,
              "aria-label": label,
              onChange: (e) => f(e.target.value),
            },
            list.map(([v, t]) => h("option", { key: v, value: v }, t)),
          );
      return [
        box("k", `Bila ${name(i)} tiada`, M.kindOf(p), M.kinds(p), (v) =>
          set(M.ofKind(v, p)),
        ),
        ...(M.kindOf(p) === "slip"
          ? [0, 1].map((e) =>
              box(
                "t" + e,
                `${name(i)} tiada ${e ? "hingga" : "dari"} pukul`,
                p.t[e],
                M.times(p.t[e]),
                (v) => set(M.move(p, e, +v)),
              ),
            )
          : []),
      ];
    };
    const idle = away.filter(
        (i) =>
          !rows.some((r) => r.i === i) && !lessons.some((q) => q.who === i),
      ),
      covered = idle.filter((i) =>
        subs.some((g) => g.date === on && g.out === i),
      ),
      none = idle.filter((i) => !covered.includes(i));
    return h(
      "section",
      { className: "dm-ganti", "aria-busy": !!busy, ref },
      h("h3", null, "Cikgu ganti"),
      h(
        "p",
        { className: "lead" },
        table.length
          ? "Tampal senarai cikgu yang tidak hadir. Sistem cadangkan pengganti untuk semua kelas dan duty mereka hari itu. Jadual mingguan tidak berubah."
          : "Tampal senarai cikgu yang tidak hadir. Sistem cadangkan pengganti untuk semua duty mereka hari itu. Jadual mingguan tidak berubah.",
      ),
      h(
        "p",
        { className: "lead" },
        h(
          "a",
          { href: "relief/", className: "dm-relief" },
          "Buka app Relief Class",
        ),
        " untuk senarai penuh sehari, PDF dan jadual cikgu terkini.",
      ),
      h(
        "label",
        { className: "paste" },
        "Senarai tidak hadir",
        h("textarea", {
          rows: 6,
          value: text,
          disabled: !!busy,
          placeholder:
            "Relief 4/12\n1. TC Nama - mc\n2. Sir Nama half day pagi\n3. Ust Nama time slip 9-11",
          onChange: (e) => setText(e.target.value),
        }),
      ),
      h(
        "button",
        {
          type: "button",
          className: "go read",
          disabled: !!busy || !text.trim(),
          onClick: paste,
        },
        "Baca senarai",
      ),
      h(
        "label",
        { className: "pdf" + (busy === "read" ? " on" : "") },
        h("input", {
          type: "file",
          accept: "application/pdf,.pdf",
          disabled: !!busy,
          onChange: upload,
        }),
        busy === "read" ? "Membaca PDF..." : "Atau muat naik PDF relief",
      ),
      read &&
        h(
          "div",
          {
            className: "note" + (read.bad || !read.ids.length ? " warn" : ""),
            role: "status",
          },
          read.bad
            ? h("p", null, read.bad)
            : h(
                "p",
                null,
                read.ids.length
                  ? `${read.ids.length} nama dijumpai dalam ${read.list ? "senarai" : "PDF"}. Semak nama di bawah dahulu.`
                  : `Tiada nama cikgu dijumpai dalam ${read.list ? "senarai" : "PDF"} ini. Pilih nama di bawah.`,
              ),
          read.unsure &&
            read.unsure.length > 0 &&
            h(
              "p",
              null,
              "Nama tidak sama, tolong pastikan: " +
                read.unsure.map(([t, i]) => `${t} = ${name(i)}`).join(", ") +
                ".",
            ),
          read.unknown &&
            read.unknown.length > 0 &&
            h(
              "p",
              null,
              (read.list && table.length
                ? "Tiada dalam senarai duty atau jadual guru: "
                : "Tiada dalam senarai duty: ") +
                read.unknown.join(", ") +
                ".",
            ),
          read.dated &&
            !read.date &&
            h(
              "p",
              null,
              `Tarikh dalam ${read.list ? "senarai" : "PDF"} ialah ${read.list ? read.dated : dm(read.dated)}, bukan dalam 10 hari sekolah akan datang. Pilih hari yang betul di bawah.`,
            ),
        ),
      h(
        "div",
        { className: "row" },
        h(
          "label",
          null,
          "Siapa tidak hadir?",
          h(
            "select",
            {
              value: "",
              disabled: !!busy,
              onChange: (e) =>
                e.target.value && change([...away, e.target.value], true),
            },
            h(
              "option",
              { value: "" },
              away.length ? "Tambah nama lain" : "Pilih nama cikgu",
            ),
            [...teachers]
              .filter((t) => !away.includes(t.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) => h("option", { key: t.id, value: t.id }, t.name)),
          ),
        ),
        h(
          "label",
          null,
          "Hari apa?",
          h(
            "select",
            {
              value: on,
              disabled: !!busy,
              onChange: (e) => {
                setDate(e.target.value);
                setPick({});
                setCpick({});
                setDone("");
              },
            },
            dates.map((d) =>
              h(
                "option",
                { key: d, value: d },
                `${d === now.date ? "Hari ini, " : ""}${HARI_BM[dayOf(d)]} ${dm(d)}`,
              ),
            ),
          ),
        ),
      ),
      G &&
        away.length > 0 &&
        h(
          "p",
          { className: "note" },
          "Tekan butang Dikira atau Tidak dikira pada setiap nama untuk pilih. Half day dan time slip dikira terus. Pilihan ini untuk giliran ganti; semua tetap dicarikan pengganti.",
        ),
      away.length > 0 &&
        h(
          "ul",
          { className: "chips", "aria-label": "Tidak hadir" },
          away.map((i) =>
            h(
              "li",
              { key: i },
              h("span", null, name(i) + (why[i] ? `, ${why[i]}` : "")),
              whenPick(i),
              // half a day or a time slip always counts
              G &&
                !(part[i] && part[i].t) &&
                countToggle(
                  counted(i),
                  () => setTick({ ...tick, [i]: !counted(i) }),
                  name(i),
                ),
              h(
                "button",
                {
                  type: "button",
                  disabled: !!busy,
                  "aria-label": "Buang " + name(i),
                  onClick: () =>
                    change(
                      away.filter((q) => q !== i),
                      true,
                    ),
                },
                "×",
              ),
            ),
          ),
        ),
      read &&
        read.asks &&
        read.asks.some((q) => away.includes(q.who) && !part[q.who]) &&
        h(
          "p",
          { className: "note warn", role: "status" },
          read.asks
            .filter((q) => away.includes(q.who) && !part[q.who])
            .map((q) => `${name(q.who)}: ${window.Masa.ASK[q.ask]}`)
            .join(" "),
        ),
      away.some((i) => part[i] && !goneAt(i)) &&
        h(
          "p",
          { className: "note warn", role: "status" },
          "Ada cikgu yang cuti beberapa waktu sahaja, tetapi masa setiap waktu belum diketahui kerana jadual guru belum dimuat naik. Semua duty mereka hari itu disenaraikan. Untuk duty di luar waktu cuti, pilih Belum ada pengganti.",
        ),
      none.length > 0 &&
        h(
          "p",
          { className: "note", role: "status" },
          `Tiada ${table.length ? "kelas atau " : ""}duty pada ${HARI_BM[day]} ${dm(on)}, jadi tak perlu ganti: ${names(none)}.`,
        ),
      covered.length > 0 &&
        h(
          "p",
          { className: "note", role: "status" },
          `Sudah ada pengganti: ${names(covered)}.`,
        ),
      rows.length > 0 &&
        h(
          "h4",
          { className: "sub" },
          `${rows.length} duty perlu pengganti. Tak sesuai? Tukar nama itu sahaja.`,
        ),
      rows.map((r) =>
        h(
          "div",
          { className: "duty" + (chosen[r.key] ? "" : " empty"), key: r.key },
          h(
            "div",
            null,
            h("b", null, name(r.i) + " tidak hadir"),
            h("span", null, `${DUTY_NAMES[r.s.categoryId]}, ${where(r.s)}`),
          ),
          h(
            "label",
            null,
            menOnly(r.s) || forMen(r.s)
              ? "Diganti oleh (lelaki)"
              : isTurn(r.s)
                ? "Diganti oleh (perempuan)"
                : "Diganti oleh",
            h(
              "select",
              {
                value: chosen[r.key],
                disabled: !!busy,
                onChange: (e) => choose(r.key, e.target.value),
              },
              first(r.s, canDo(r.s)).map((f) =>
                h("option", { key: f.t.id, value: f.t.id }, label(f)),
              ),
              h("option", { value: "" }, "Belum ada pengganti"),
            ),
          ),
        ),
      ),
      lessons.length > 0 &&
        h("h4", { className: "sub" }, `${lessons.length} kelas perlu relief`),
      twice.length > 0 &&
        h(
          "details",
          { className: "rota" },
          h(
            "summary",
            null,
            `${twice.length} cikgu dapat lebih daripada satu hari itu`,
          ),
          twice.map((m) =>
            h(
              "p",
              { key: m.i },
              `${name(m.i)} dapat ${m.n}: ${
                m.fixed
                  ? "sudah dipilih atau disimpan sebelum ini, walaupun ada cikgu lain yang lapang"
                  : `semua cikgu lain yang lapang waktu itu sudah dapat ${m.n - 1}`
              }.`,
            ),
          ),
        ),
      lessons.map((q) => {
        const v = cls[q.key];
        return h(
          "div",
          { className: "duty kelas" + (v ? "" : " empty"), key: q.key },
          h(
            "div",
            null,
            h("b", null, `${bell(q)} ${q.kelas}`),
            h("span", null, `${q.subjek}, ${name(q.who)} tidak hadir`),
          ),
          h(
            "label",
            null,
            "Relief oleh",
            h(
              "select",
              {
                value: v,
                disabled: !!busy,
                onChange: (e) =>
                  // the other suggestions stay as they are
                  setCpick({ ...cls, [q.key]: e.target.value }),
              },
              freeNow(q).map((f) =>
                h("option", { key: f.i, value: f.i }, freeLabel(f)),
              ),
              h("option", { value: "x" }, "Cancelled"),
              h("option", { value: "c" }, "Combine"),
              h("option", { value: "" }, "Belum ada pengganti"),
            ),
            v === "c" &&
              h("input", {
                type: "text",
                placeholder: "Gabung dengan kelas mana?",
                "aria-label": "Gabung dengan kelas mana?",
                value: memo[q.key] || "",
                onChange: (e) => setMemo({ ...memo, [q.key]: e.target.value }),
              }),
          ),
        );
      }),
      (rows.length > 0 || lessons.length > 0 || (G && away.length > 0)) &&
        h(
          "button",
          {
            type: "button",
            className: "go",
            disabled: !!busy || !(G || add.length + newRelief.length),
            onClick: save,
          },
          busy === "save"
            ? "Menyimpan..."
            : add.length + newRelief.length > 1
              ? `Simpan semua ganti (${add.length + newRelief.length})`
              : add.length + newRelief.length
                ? "Simpan ganti"
                : "Simpan rekod cuti",
        ),
      done && h("p", { className: "note ok", role: "status" }, done),
      h(
        "details",
        { className: "rota" },
        h("summary", null, "Giliran ganti"),
        h(
          "p",
          null,
          `Kiraan 60 hari terakhir, untuk minggu ${dm(weekOf(on))}. Duty: semua orang sekali seminggu dahulu, kemudian baki paling banyak. Kelas: semua yang lapang dapat 1 dahulu hari itu, mula dengan yang paling kurang kelas, baru ada yang dapat 2. Cuti bersalin, kursus dan cuti panjang tidak dikira. Hanya admin nampak.`,
        ),
        h(
          "table",
          null,
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              ["Giliran", "Cikgu", "Pernah dibantu", "Sudah ganti", "Baki"].map(
                (t) => h("th", { key: t, scope: "col" }, t),
              ),
            ),
          ),
          h(
            "tbody",
            null,
            rota.map((q, k) =>
              h(
                "tr",
                { key: q.i },
                h("td", null, k + 1),
                h(
                  "th",
                  { scope: "row" },
                  name(q.i),
                  q.o[0] ? h("small", null, "sudah ganti minggu itu") : null,
                ),
                h("td", null, q.helped),
                h("td", null, q.gave),
                h("td", null, h("b", null, Math.max(0, q.helped - q.gave))),
              ),
            ),
          ),
        ),
      ),
      groups.map((q) =>
        h(
          "div",
          { className: "list", key: q.d },
          h(
            "div",
            { className: "head" },
            h("h4", null, `Ganti ${HARI_BM[dayOf(q.d)]} ${dm(q.d)}`),
            q.l.length + q.c.length > 0 &&
              h(
                "div",
                { className: "act" },
                h(
                  "button",
                  {
                    type: "button",
                    className: "alt",
                    onClick: () => reliefPdf(q),
                  },
                  "PDF",
                ),
                h(
                  "a",
                  {
                    className: "dm-wa",
                    href: wa(q),
                    target: "_blank",
                    rel: "noopener",
                  },
                  q.l.length + q.c.length > 1
                    ? `WhatsApp semua (${q.l.length + q.c.length})`
                    : "WhatsApp",
                ),
              ),
          ),
          q.a.length > 0 &&
            h(
              "ul",
              { className: "chips", "aria-label": "Cuti direkod" },
              q.a.map((g) =>
                h(
                  "li",
                  { key: g.id },
                  (name(g.id) || g.nama) +
                    (g.waktu ? ` (${g.waktu})` : "") +
                    (g.sebab ? `, ${g.sebab}` : ""),
                  !/half day|:/i.test(g.waktu || "") &&
                    countToggle(
                      g.dikira !== "Tidak",
                      async () => {
                        setBusy("save");
                        try {
                          await keepLeave(
                            [
                              {
                                ...g,
                                dikira: g.dikira === "Tidak" ? "Ya" : "Tidak",
                              },
                            ],
                            [],
                          );
                        } catch (e) {
                          await uiAlert("Tidak dapat disimpan: " + e.message);
                        } finally {
                          setBusy("");
                        }
                      },
                      g.nama,
                    ),
                  h(
                    "button",
                    {
                      type: "button",
                      disabled: !!busy,
                      "aria-label": "Buang rekod cuti " + g.nama,
                      onClick: async () => {
                        if (
                          !(await uiConfirm(
                            `Buang rekod cuti ${g.nama} pada ${dm(q.d)}?\n\nGanti yang sudah disimpan tidak berubah.`,
                          ))
                        )
                          return;
                        setBusy("save");
                        try {
                          await keepLeave([], [g.tarikh + "|" + g.id]);
                          forget(g.tarikh, g.id);
                        } catch (e) {
                          await uiAlert("Tidak dapat disimpan: " + e.message);
                        } finally {
                          setBusy("");
                        }
                      },
                    },
                    "×",
                  ),
                ),
              ),
            ),
          q.c.map((g) => {
            const key = "k" + reliefKey(g);
            return h(
              "div",
              { className: "item", key },
              h(
                "div",
                null,
                h("b", null, `${bell(g)} ${g.kelas}: ${result(g)}`),
                h("span", null, `${g.subjek}, ${g.outNama} tidak hadir`),
              ),
              edit === key
                ? h(
                    "label",
                    { className: "swap" },
                    "Tukar kepada",
                    h(
                      "select",
                      {
                        value: "",
                        disabled: !!busy,
                        autoFocus: true,
                        onChange: (e) =>
                          e.target.value ? swapRelief(g, e.target.value) : 0,
                      },
                      h("option", { value: "" }, "Pilih"),
                      freeFor(
                        g.tarikh,
                        [g.mula, g.tamat],
                        g.out,
                        [],
                        new Set([...(gone[g.tarikh] || []), g.in]),
                        applySubs(
                          slotsOn(g.tarikh),
                          subs,
                          now,
                          g.tarikh,
                        ).filter(
                          (s) =>
                            s.day === dayOf(g.tarikh) &&
                            (s.categoryId !== "arrival" || s.date === g.tarikh),
                        ),
                      ).map((f) =>
                        h("option", { key: f.i, value: f.i }, freeLabel(f)),
                      ),
                      g.in !== "x" && h("option", { value: "x" }, "Cancelled"),
                      g.in !== "c" && h("option", { value: "c" }, "Combine"),
                    ),
                  )
                : h(
                    "div",
                    { className: "act" },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "alt",
                        disabled: !!busy,
                        onClick: () => setEdit(key),
                      },
                      "Tukar",
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        disabled: !!busy,
                        onClick: async () =>
                          (await uiConfirm(
                            `Batalkan relief ini?\n\n${bell(g)} ${g.kelas}`,
                          )) && swapRelief(g, ""),
                      },
                      "Batal",
                    ),
                  ),
            );
          }),
          q.l.map((g) => {
            const key = g.slotId + g.date + g.out;
            return h(
              "div",
              { className: "item", key },
              h(
                "div",
                null,
                h("b", null, `${name(g.in)} ganti ${name(g.out)}`),
                h("span", null, `${DUTY_NAMES[g.s.categoryId]}, ${where(g.s)}`),
              ),
              edit === key
                ? h(
                    "label",
                    { className: "swap" },
                    `Tukar ${name(g.in)} kepada`,
                    h(
                      "select",
                      {
                        value: "",
                        disabled: !!busy,
                        autoFocus: true,
                        onChange: (e) =>
                          e.target.value ? swap(g, e.target.value) : 0,
                      },
                      h("option", { value: "" }, "Pilih nama cikgu"),
                      standIns(
                        slots,
                        subs,
                        teachers,
                        g.date,
                        [g.in, ...(gone[g.date] || [])],
                        order,
                        partOn(g.date),
                      )
                        .filter(
                          (f) =>
                            mayDo(g.s, f.t) &&
                            !outThen(f.t.id, g.date, slotMins(g.s.time)) &&
                            !clash(g.s.time, f.at) &&
                            !inClass(f.t.id, g.date, slotMins(g.s.time)) &&
                            !inRelief(f.t.id, g.date, slotMins(g.s.time)),
                        )
                        .map((f) =>
                          h("option", { key: f.t.id, value: f.t.id }, label(f)),
                        ),
                    ),
                  )
                : h(
                    "div",
                    { className: "act" },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "alt",
                        disabled: !!busy,
                        onClick: () => setEdit(key),
                      },
                      "Tukar",
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        disabled: !!busy,
                        onClick: () => cancel(g),
                      },
                      "Batal",
                    ),
                  ),
            );
          }),
        ),
      ),
    );
  };

  // Under a slot: how many teachers it takes
  const NeedRow = ({ slot, onChange }) => {
    const need =
        slot.need === undefined ? slot.teacherIds.length || 2 : slot.need,
      set = (n) => onChange({ ...slot, need: Math.min(12, Math.max(0, n)) }),
      lack = need - slot.teacherIds.length;
    return h(
      "div",
      { className: "dm-tetap bil" },
      h("span", null, "Bilangan guru:"),
      h(
        "button",
        {
          type: "button",
          "aria-label": "Kurang",
          onClick: () => set(need - 1),
        },
        "−",
      ),
      h("b", null, need),
      h(
        "button",
        {
          type: "button",
          "aria-label": "Tambah",
          onClick: () => set(need + 1),
        },
        "+",
      ),
      lack !== 0 &&
        h(
          "em",
          null,
          lack > 0 ? `Kurang ${lack} orang` : `Lebih ${-lack} orang`,
        ),
    );
  };
  // Under a slot: who keeps it when all duties are arranged again
  const FixedRow = ({ slot, teachers, onChange }) => {
    const on = fixedIn(slot);
    if (!slot.teacherIds.length) return null;
    return h(
      "div",
      { className: "dm-tetap" },
      h("span", null, "Kekal di sini bila Susun Semua Duty:"),
      slot.teacherIds.map((i) =>
        h(
          "label",
          { key: i },
          h("input", {
            type: "checkbox",
            checked: on.includes(i),
            onChange: () =>
              onChange(
                setFixed(
                  slot,
                  on.includes(i) ? on.filter((q) => q !== i) : [...on, i],
                ),
              ),
          }),
          (teachers.find((t) => t.id === i) || {}).name,
        ),
      ),
    );
  };

  // Does the roster on screen keep every rule? Shown above the slots, and it follows each change made by hand.
  const RuleCheck = ({ slots, teachers, onChange }) => {
    const G = useGuru();
    D.useEffect(() => {
      if (!guru) guruLoad().catch(() => {});
    }, []);
    const rows = (G && G.rows) || [],
      clash = classClash(rows),
      heavy = heavyDay(rows),
      name = (i) => (teachers.find((t) => t.id === i) || {}).name || "?",
      yearly = Turns.daysOf(roster.plan).length > 0,
      duty = slots.filter((s) => s.categoryId !== "arrival" && !isFriday(s)),
      friday = slots.filter(isTurn),
      at = (s) => `${HARI_BM[s.day]} ${DUTY_NAMES[s.categoryId]}`,
      nt = duty.filter(menOnly),
      mine = teachers.map((t) => {
        const l = duty.filter((s) => s.teacherIds.includes(t.id));
        return { t, n: l.length, p: l.reduce((n, s) => n + points(s), 0) };
      }),
      p = mine.map((q) => q.p),
      low = Math.min(...p),
      high = Math.max(...p);
    const short = duty.filter(
        (s) => s.need !== undefined && s.teacherIds.length !== s.need,
      ),
      days = teachers.flatMap((t) =>
        DAYS.filter((d) =>
          ((l) =>
            l.length > 2 ||
            (l.length > 1 && l.some((s) => s.categoryId === "dismissal")))(
            (yearly ? duty : slots.filter((s) => !isFriday(s))).filter(
              (s) => s.day === d && s.teacherIds.includes(t.id),
            ),
          ),
        ).map((d) => `${t.name} (${HARI_BM[d]})`),
      ),
      women = nt.flatMap((s) =>
        s.teacherIds
          .filter((i) => !isMan({ name: name(i) }))
          .map((i) => `${name(i)} (${HARI_BM[s.day]})`),
      ),
      twice = teachers
        .filter((t) => nt.filter((s) => s.teacherIds.includes(t.id)).length > 1)
        .map((t) => t.name),
      busy = [...duty, ...friday].flatMap((s) =>
        s.teacherIds
          .filter((i) => clash(s, i))
          .map((i) => `${name(i)} (${at(s)})`),
      );
    const line = (label, wrong, note) =>
      h(
        "li",
        { key: label, className: note ? "nota" : wrong.length ? "salah" : "" },
        h("i", { "aria-hidden": true }, note ? "–" : wrong.length ? "!" : "✓"),
        h(
          "div",
          null,
          h("b", null, label),
          h("span", null, note || (wrong.length ? wrong.join(", ") : "Betul")),
        ),
      );
    const one = friday.length ? 1 : 0;
    const standby = nt.map(standbyIn).find(Boolean) || "";
    return h(
      "section",
      { className: "dm-rule" },
      h("h3", null, "Semakan peraturan"),
      h(
        "ul",
        null,
        line(
          "Setiap slot cukup orang",
          short.map((s) => `${at(s)}, ${s.location}`),
        ),
        line(
          one
            ? "2 hingga 4 duty seminggu, tidak termasuk Arrival dan duty tambahan Jumaat"
            : "2 hingga 4 duty seminggu, Arrival tidak dikira",
          [
            ...mine
              .filter((q) => q.n < 2 || q.n > 4)
              .map((q) => `${q.t.name} (${q.n})`),
          ],
        ),
        line(
          `Mata hampir sama: sekarang ${low} hingga ${high}`,
          high - low > 2
            ? mine
                .filter((q) => q.p === low || q.p === high)
                .map((q) => `${q.t.name} (${q.p})`)
            : [],
        ),
        one > 0 &&
          line(
            "Semua cikgu ada giliran Jumaat",
            teachers
              .filter((t) => !friday.some((s) => s.teacherIds.includes(t.id)))
              .map((t) => t.name),
          ),
        line(
          `Dua duty sehari hanya duty pendek, bukan dengan Dismissal${one ? " (selain giliran Jumaat)" : ""}`,
          days,
        ),
        rules.lelaki === "ya" && line("Name Taker cikgu lelaki sahaja", women),
        line("Name Taker sekali seminggu", twice),
        rules.campur === "ya" &&
          line(
            "Play Time Lower Level ada lelaki dan perempuan, jika boleh",
            duty
              .filter((s) =>
                oneSided(
                  s,
                  s.teacherIds.map((i) => ({ name: name(i) })),
                ),
              )
              .map((s) => HARI_BM[s.day]),
          ),
        line(
          `Tiada duty pada hari lebih ${full()} waktu mengajar, kecuali yang tetap`,
          duty.flatMap((s) =>
            s.teacherIds
              .filter((i) => heavy(i, s.day) && !fixedIn(s).includes(i))
              .map((i) => `${name(i)} (${HARI_BM[s.day]})`),
          ),
          rows.length ? "" : "Belum disemak. Muat naik jadual guru dahulu.",
        ),
        line(
          "Tidak bertembung dengan kelas",
          busy,
          rows.length ? "" : "Belum disemak. Muat naik jadual guru dahulu.",
        ),
      ),
      h(
        "p",
        null,
        `Dismissal ${rules.dismissal} mata, dismissal Khamis ${rules.khamis} mata, duty lain ${rules.lain} mata. Boleh ditukar dalam Tetapan.`,
      ),
      nt.length > 0 &&
        h(
          "label",
          null,
          "Pengganti pertama untuk Name Taker",
          h(
            "select",
            {
              value: standby,
              onChange: (e) =>
                onChange(
                  slots.map((s) =>
                    menOnly(s) ? setStandby(s, e.target.value) : s,
                  ),
                ),
            },
            h("option", { value: "" }, "Tiada, ikut giliran"),
            teachers
              .filter(isMan)
              .map((t) => h("option", { key: t.id, value: t.id }, t.name)),
          ),
        ),
    );
  };

  // ---- Admin: one page for each job ----
  const ADMIN_TABS = [
    ["ganti", "Cikgu ganti", "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"],
    [
      "arrival",
      "Arrival & cuti",
      "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
    ],
    [
      "jumaat",
      "Duty Jumaat",
      "M20 11a8 8 0 0 0-14.500-4M4 4v4h4M4 13a8 8 0 0 0 14.500 4M20 20v-4h-4",
    ],
    ["jadual", "Jadual guru", "M4 4h16v16H4zM4 9h16M9 9v11M14.5 9v11"],
    [
      "slots",
      "Susun duty",
      "M10 6h11M10 12h11M10 18h11M3 6l1.2 1.2L6.5 5M3 12l1.2 1.2L6.5 11M3 18l1.2 1.2L6.5 17",
    ],
    [
      "teachers",
      "Nama cikgu",
      "M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 20v-1.5a4 4 0 0 0-3-3.87M16 3.63a3.5 3.5 0 0 1 0 6.75",
    ],
    [
      "ubah",
      "Ubah duty",
      "M12 3v4M12 17v4M3 12h4M17 12h4M7.500 7.500l2 2M14.500 14.500l2 2M16.500 7.500l-2 2M9.500 14.500l-2 2",
    ],
    ["settings", "Tetapan", "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"],
  ];
  const AdminTabs = ({ tab, draft, onTab, onLeave }) => {
    const icon = (d) =>
      h(
        "svg",
        {
          width: 20,
          height: 20,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": true,
        },
        h("path", { d }),
      );
    return h(
      "nav",
      { className: "dm-adm", "aria-label": "Menu admin" },
      h(Gerak.Pill, { key: "pil" }),
      ADMIN_TABS.map(([id, label, d]) =>
        h(
          "button",
          {
            key: id,
            type: "button",
            "aria-current": tab === id ? "page" : undefined,
            onClick: () => onTab(id),
          },
          icon(d),
          h("span", null, label),
          id === "slots" && draft && h("em", null, "Belum terbit"),
        ),
      ),
      h(
        "button",
        { type: "button", className: "out", onClick: onLeave },
        icon("M9 21H5V3h4M16 17l5-5-5-5M21 12H9"),
        h("span", null, "Log keluar"),
      ),
    );
  };

  // ---- Admin: the Friday duties by hand or by turns ----
  const FridayTurns = ({ slots, teachers, men, busy, save }) => {
    const three = turnsOf(slots, men),
      saved = three.map((s) => s.teacherIds),
      done = three.map(doneIn),
      own = teachers.filter((t) => isMan(t) === men),
      name = (i) => (teachers.find((t) => t.id === i) || {}).name || "?",
      byName = (a, b) => name(a).localeCompare(name(b));
    const [show, setShow] = D.useState(null), // { groups, tried } while something is not saved yet
      [pick, setPick] = D.useState("");
    if (!three.length) return null;
    const groups = show ? show.groups : saved,
      spun = !!show && show.tried.length > 0,
      rest = own
        .map((t) => t.id)
        .filter((i) => !groups.some((l) => l.includes(i))),
      // where someone comes from, and the head of a column
      short = (s) =>
        men
          ? s.level
              .replace(/^PIC /, "")
              .replace(/Year /g, "Y")
              .replace(/Form (\d) - Form /, "F$1-F")
          : `${DUTY_NAMES[s.categoryId]} ${s.time.split("-")[0].trim()}`,
      dirty = !!show && (spun || canon(show.groups) !== canon(saved));
    const plus = (count, l) => {
      const c = { ...count };
      l.forEach((i) => (c[i] = (c[i] || 0) + 1));
      return c;
    };
    // what each one will have had once this is saved
    const past = spun ? done.map((c, k) => plus(c, saved[k])) : done,
      total = past.map((c, k) => plus(c, groups[k]));
    const change = (next) => {
      setPick("");
      setShow({ tried: show ? show.tried : [], groups: next });
    };
    // Tap one name, then another: the two trade places. `k` is the group, 3 in a row and after them those without a turn.
    const all = [...groups, rest],
      tap = (i) => {
        if (!pick || pick === i) return setPick(pick ? "" : i);
        const put = (l) => l.map((q) => (q === pick ? i : q === i ? pick : q));
        if (rest.includes(pick) && rest.includes(i)) return setPick(i);
        change(groups.map(put));
      },
      move = (k) =>
        change(
          groups.map((l, n) => [
            ...l.filter((q) => q !== pick),
            ...(n === k ? [pick] : []),
          ]),
        );
    const spin = () => {
      const tried = [...(show ? show.tried : []), groups],
        // rounds that were only looked at count while choosing, but are not kept
        seen = [...(spun ? [saved] : []), ...(spun ? tried.slice(1) : tried)];
      setPick("");
      setShow({
        tried,
        groups: Turns.rotate(
          groups,
          done.map((c, k) => seen.reduce((q, g) => plus(q, g[k]), c)),
        ),
      });
    };
    const keep = async () => {
      const ok = await save((s) => {
        const k = three.findIndex((q) => q.id === s.id);
        return k < 0
          ? s
          : setDone(
              { ...s, teacherIds: groups[k], need: groups[k].length },
              past[k],
            );
      }, "Sudah disimpan. Semua cikgu nampak susunan baru ini.");
      if (ok) {
        setShow(null);
        setPick("");
      }
    };
    const from = pick ? all.findIndex((l) => l.includes(pick)) : -1;
    const box = (k, head, sub) =>
      h(
        "div",
        { key: k, className: "kump" + (k === three.length ? " luar" : "") },
        h("h4", null, head, h("em", null, `${all[k].length} orang`)),
        h("p", null, sub),
        h(
          "ul",
          null,
          [...all[k]].sort(byName).map((i) => {
            const was = saved.findIndex((l) => l.includes(i)),
              moved = dirty && was !== (k === three.length ? -1 : k);
            return h(
              "li",
              { key: i },
              h(
                "button",
                {
                  type: "button",
                  disabled: busy,
                  "aria-pressed": pick === i,
                  className: moved ? "baru" : "",
                  onClick: () => tap(i),
                },
                name(i),
                moved &&
                  h(
                    "small",
                    null,
                    was < 0 ? "baru masuk" : "dari " + short(three[was]),
                  ),
              ),
            );
          }),
        ),
        from >= 0 &&
          from !== k &&
          h(
            "button",
            {
              type: "button",
              className: "alt sini",
              disabled: busy,
              onClick: () => move(k),
            },
            k === three.length
              ? `Keluarkan ${name(pick)}`
              : `Pindahkan ${name(pick)} ke sini`,
          ),
      );
    return h(
      "section",
      { className: "dm-ganti" },
      h("h3", null, men ? "Cikgu lelaki" : "Cikgu perempuan"),
      h(
        "p",
        { className: "lead" },
        (men ? `Bahagian ini untuk PIC, ${three[0].time}. ` : "") +
          "Tugasan ini tambahan sahaja dan tidak masuk kiraan duty. Tekan Generate untuk pusing tugasan. Setiap cikgu dapat duty yang paling kurang dia buat setakat ini. Nak ubah sendiri? Tekan satu nama, kemudian tekan nama lain untuk tukar tempat.",
      ),
      h(
        "button",
        { type: "button", className: "go", disabled: busy, onClick: spin },
        spun ? "Generate sekali lagi" : "Generate giliran baru",
      ),
      h(
        "p",
        { className: "bantu", role: "status" },
        pick
          ? `${name(pick)} dipilih. Tekan nama lain untuk tukar tempat, atau pilih kumpulan baru.`
          : dirty
            ? "Belum disimpan. Cikgu lain masih nampak susunan lama."
            : "Ini susunan yang semua cikgu nampak sekarang.",
      ),
      h(
        "div",
        { className: "tiga" },
        three.map((s, k) => box(k, fridayTitle(s), `${s.time}, ${s.location}`)),
      ),
      box(
        three.length,
        "Tiada duty Jumaat",
        "Tekan nama di sini untuk masukkan dia ke dalam giliran.",
      ),
      dirty &&
        h(
          "div",
          { className: "simpan" },
          h(
            "button",
            {
              type: "button",
              className: "alt",
              disabled: busy,
              onClick: () => {
                setShow(null);
                setPick("");
              },
            },
            "Batal",
          ),
          h(
            "button",
            { type: "button", className: "go", disabled: busy, onClick: keep },
            busy ? "Menyimpan..." : "Simpan dan papar",
          ),
        ),
      h(
        "details",
        { className: "rota" },
        h("summary", null, "Berapa kali setiap cikgu"),
        h(
          "p",
          null,
          "Dikira setiap kali susunan hasil Generate disimpan, termasuk susunan di atas.",
        ),
        h(
          "table",
          null,
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              h("th", null, "Nama"),
              three.map((s) => h("th", { key: s.id }, short(s))),
            ),
          ),
          h(
            "tbody",
            null,
            groups
              .flat()
              .sort(byName)
              .map((i) =>
                h(
                  "tr",
                  { key: i },
                  h("td", null, name(i)),
                  total.map((c, k) => h("td", { key: k }, c[i] || 0)),
                ),
              ),
          ),
        ),
      ),
    );
  };
  const fridayTitle = (s) =>
    forMen(s)
      ? s.level
      : `${DUTY_NAMES[s.categoryId]}${s.level ? " " + s.level : ""}`;
  const FridayPanel = ({ slots, teachers, now, onSaved }) => {
    const known = canon(slots.filter(isFriday)),
      [busy, setBusy] = D.useState(false),
      [note, setNote] = D.useState(""),
      [spots, setSpots] = D.useState(null);
    D.useEffect(() => {
      document.body.classList.add("dm-jumaat-on");
      return () => document.body.classList.remove("dm-jumaat-on");
    }, []);
    const save = async (build, said) => {
      setBusy(true);
      setNote("");
      try {
        await saveLive((r) => {
          if (canon(r.slots.filter(isFriday)) !== known)
            throw new Error(
              "Duty Jumaat baru sahaja diubah di tempat lain. Muat semula halaman ini dahulu.",
            );
          return { slots: r.slots.map(build) };
        });
        onSaved(roster.slots);
        const again = roster.subs.some(
          (g) =>
            g.date >= now.date &&
            slots.some((s) => isTurn(s) && s.id === g.slotId),
        );
        setNote(
          said +
            (again
              ? " Ada cikgu ganti untuk Jumaat akan datang. Semak semula di halaman Cikgu ganti."
              : ""),
        );
        return true;
      } catch (e) {
        await uiAlert("Tidak dapat disimpan: " + e.message);
      } finally {
        setBusy(false);
      }
    };
    // ---- time, place and who runs a programme ----
    const list =
        spots ||
        [
          ...turnsOf(slots, false),
          ...turnsOf(slots, true),
          ...slots.filter((s) => s.categoryId === "program"),
        ].map((s) => ({
          id: s.id,
          time: s.time,
          location: s.location,
          level: s.level || "",
          pic: picOf(s),
          prog: s.categoryId === "program",
          title: fridayTitle(s),
        })),
      setSpot = (n, k, v) =>
        setSpots(list.map((q, i) => (i === n ? { ...q, [k]: v } : q)));
    const keepSpots = async () => {
      if (list.some((q) => !q.location.trim() || !slotMins(q.time)))
        return void uiAlert(
          'Isi tempat dan masa setiap baris. Contoh masa: "12:30 pm - 1:00 pm".',
        );
      const ok = await save((s) => {
        const q = list.find((z) => z.id === s.id);
        if (!q) return s;
        const n = {
          ...s,
          time: q.time.trim(),
          location: q.location.trim(),
          level: q.level.trim(),
        };
        return q.prog ? setPic(n, q.pic) : n;
      }, "Masa dan tempat sudah disimpan.");
      if (ok) setSpots(null);
    };
    const field = (label, value, set) =>
      h(
        "label",
        null,
        label,
        h("input", {
          type: "text",
          value,
          disabled: busy,
          onChange: (e) => set(e.target.value),
        }),
      );
    const turns = (men) =>
      h(FridayTurns, {
        key: men ? "l" : "p",
        slots,
        teachers,
        men,
        busy,
        save,
      });
    return h(
      "div",
      { className: "dm-cal dm-jumaat", "aria-busy": busy },
      note && h("p", { className: "note ok", role: "status" }, note),
      turns(false),
      turns(true),
      h(
        "section",
        { className: "dm-ganti" },
        h(
          "details",
          { className: "rota" },
          h("summary", null, "Masa, tempat dan program"),
          list.map((q, n) =>
            h(
              "div",
              { key: q.id, className: "slot" },
              h("h4", null, q.title),
              h(
                "div",
                { className: "row" },
                field("Masa", q.time, (v) => setSpot(n, "time", v)),
                field(q.prog ? "Nama program" : "Tempat", q.location, (v) =>
                  setSpot(n, "location", v),
                ),
                field("Untuk", q.level, (v) => setSpot(n, "level", v)),
                q.prog && field("Oleh", q.pic, (v) => setSpot(n, "pic", v)),
              ),
            ),
          ),
          h(
            "button",
            {
              type: "button",
              className: "go",
              disabled: busy || !spots,
              onClick: keepSpots,
            },
            "Simpan masa dan tempat",
          ),
        ),
      ),
    );
  };

  // ---- Admin: Arrival turns for the year, and days without school ----
  const ArrivalPanel = ({ slots, teachers, now, onPlaces }) => {
    const { plan, cuti } = roster || { plan: {}, cuti: {} },
      today = now.date,
      all = Turns.daysOf(plan),
      last = all[all.length - 1] || "",
      name = (i) =>
        (teachers.find((t) => t.id === i) || {}).name || "Belum ada nama",
      day = (d) => `${HARI_BM[Turns.dayName(d)]} ${dmy(d)}`,
      pair = (d) => (plan[d] || []).map(name).join(" dan "),
      where = Turns.places(slots, "Monday"),
      busyOn = Turns.hasDuty(slots);
    const [busy, setBusy] = D.useState(false),
      [note, setNote] = D.useState(""),
      [off, setOff] = D.useState({ from: today, to: "", why: "" }),
      [span, setSpan] = D.useState(1),
      [start, setStart] = D.useState(""),
      [edit, setEdit] = D.useState(""),
      [deal, setDeal] = D.useState(null), // the trade on offer: { k, n: how far down the list, pick: chosen by hand }
      [gen, setGen] = D.useState({ from: "", to: "" }),
      [spots, setSpots] = D.useState(null);
    useGuru(); // the days with too many lessons
    D.useEffect(() => {
      if (!guru) guruLoad().catch(() => {});
    }, []);
    const none = exemptIn(slots);
    const exempt = async (t) => {
      const ids = none.includes(t.id)
        ? none.filter((i) => i !== t.id)
        : [...none, t.id];
      if (ids.length >= teachers.length - where.length) return;
      if (
        !(await uiConfirm(
          none.includes(t.id)
            ? `Masukkan ${t.name} semula dalam giliran Arrival?`
            : `Keluarkan ${t.name} dari giliran Arrival?\n\nGiliran dia selepas ini diberi kepada cikgu lain.`,
        ))
      )
        return;
      if (
        await save(
          (r) => {
            const next = setExempt(r.slots, ids);
            return { slots: next, plan: putRight(r.plan, next, r.teachers) };
          },
          none.includes(t.id)
            ? `${t.name} sudah masuk giliran Arrival.`
            : `${t.name} tiada lagi dalam giliran Arrival.`,
        )
      )
        onPlaces(roster.slots);
    };
    // everything here is saved at once, so the floating draft buttons have no use on this page
    D.useEffect(() => {
      document.body.classList.add("dm-ganti-on");
      return () => document.body.classList.remove("dm-ganti-on");
    }, []);
    // ---- the days on screen: whole months from the chosen one ----
    const ahead = all.filter((d) => d >= today),
      months = [
        ...new Set(
          [
            ...ahead,
            ...Object.keys(cuti).filter((d) => d >= today && d <= last),
          ]
            .map((d) => d.slice(0, 7))
            .sort(),
        ),
      ],
      first = months.includes(start) ? start : months[0] || "",
      open = months.slice(months.indexOf(first), months.indexOf(first) + span),
      BULAN =
        "Januari Februari Mac April Mei Jun Julai Ogos September Oktober November Disember".split(
          " ",
        ),
      bulan = (m) => `${BULAN[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
    const save = async (change, said) => {
      setBusy(true);
      setNote("");
      try {
        await saveLive(change);
        setEdit("");
        setDeal(null);
        setNote(typeof said === "function" ? said() : said);
        return true;
      } catch (e) {
        await uiAlert("Tidak dapat disimpan: " + e.message);
      } finally {
        setBusy(false);
      }
    };
    // ---- days without school ----
    const UNDO = "cuti_undo",
      closing = off.from
        ? Turns.weekdays(
            off.from,
            off.to && off.to > off.from ? off.to : off.from,
          )
        : [];
    const close = async () => {
      const l = closing.filter((d) => d >= today && !cuti[d]);
      if (!off.from || off.from < today)
        return void uiAlert("Pilih tarikh hari ini atau selepasnya.");
      if (off.to && off.to < off.from)
        return void uiAlert("Tarikh akhir mesti selepas tarikh mula.");
      if (!l.length)
        return void uiAlert(
          closing.length
            ? "Tarikh itu memang sudah ditanda cuti."
            : "Tarikh itu hujung minggu, jadi memang tiada duty.",
        );
      const hit = l.filter((d) => plan[d]),
        next = Turns.pushBack(plan, l),
        to =
          hit.length &&
          Object.keys(next)
            .sort()
            .find((d) => d > hit[0]);
      if (
        !(await uiConfirm(
          `Tandakan ${l.length === 1 ? day(l[0]) : `${day(l[0])} hingga ${day(l[l.length - 1])} (${l.length} hari sekolah)`} sebagai cuti?` +
            (to
              ? `\n\nArrival: ${pair(hit[0])} dianjak ke ${day(to)}. Giliran selepas itu beralih sekali, jadi tiada siapa terlepas atau hilang giliran.`
              : "") +
            "\n\nDuty lain pada hari itu tiada. Minggu depan ia berjalan macam biasa.\n\nPerubahan ini terus dilihat semua cikgu, dan boleh dibatalkan.",
        ))
      )
        return;
      const before = JSON.stringify(plan);
      const ok = await save(
        (r) => {
          const moved = Turns.pushBack(r.plan, l),
            back = Object.keys(moved)
              .sort()
              .find((d) => d > l[l.length - 1]);
          return {
            cuti: {
              ...r.cuti,
              ...Object.fromEntries(
                l.map((d) => [d, off.why.trim() || "Cuti sekolah"]),
              ),
            },
            // nobody stands in on a day without school
            subs: r.subs.filter((g) => !l.includes(g.date)),
            plan: putRight(moved, r.slots, r.teachers, back || ""),
          };
        },
        `Siap. ${l.length === 1 ? day(l[0]) : l.length + " hari"} ditanda cuti${to ? `, dan ${pair(hit[0])} kini bertugas Arrival pada ${day(to)}` : ""}.`,
      );
      if (!ok) return;
      // kept in this browser, so that Batal puts back exactly the same turns
      LS.setItem(
        UNDO,
        JSON.stringify({ l, before, after: JSON.stringify(roster.plan) }),
      );
      setOff({ from: today, to: "", why: "" });
    };
    const reopen = async (l) => {
      const hit = l.filter((d) => d < last && all.length);
      if (
        !(await uiConfirm(
          `Batalkan cuti ${l.length === 1 ? day(l[0]) : `${day(l[0])} hingga ${day(l[l.length - 1])}`}?` +
            (hit.length
              ? "\n\nHari itu jadi hari sekolah semula, dan giliran Arrival ditarik balik ke hadapan."
              : ""),
        ))
      )
        return;
      await save((r) => {
        const rest = { ...r.cuti };
        l.forEach((d) => delete rest[d]);
        let old = {};
        try {
          old = JSON.parse(LS.getItem(UNDO)) || {};
        } catch {}
        const same =
          String(old.l) === String(l) && old.after === JSON.stringify(r.plan);
        return {
          cuti: rest,
          plan: same
            ? JSON.parse(old.before)
            : putRight(
                Turns.pullUp(r.plan, l),
                r.slots,
                r.teachers,
                l[l.length - 1],
              ),
        };
      }, "Cuti sudah dibatalkan.");
    };
    // holidays in a row with the same reason are one line
    const breaks = [];
    Object.keys(cuti)
      .filter((d) => d >= today)
      .sort()
      .forEach((d) => {
        const b = breaks[breaks.length - 1];
        if (
          b &&
          b.why === cuti[d] &&
          Turns.weekdays(b.l[b.l.length - 1], d).length === 2
        )
          b.l.push(d);
        else breaks.push({ why: cuti[d], l: [d] });
      });
    // ---- a whole new set of turns ----
    const GEN = {
        from: gen.from || (last ? Turns.plus(last, 1) : today),
        to: gen.to,
      },
      make = async () => {
        const { from, to } = GEN;
        if (!to || to < from)
          return void uiAlert("Pilih tarikh mula dan tarikh akhir.");
        if (from < today)
          return void uiAlert("Tarikh mula mesti hari ini atau selepasnya.");
        if (Turns.weekdays(from, to).length > 300)
          return void uiAlert("Paling panjang setahun sekali jana.");
        const lost = all.filter((d) => d >= from).length,
          n = Turns.weekdays(from, to).filter((d) => !cuti[d]).length;
        if (!n)
          return void uiAlert("Tiada hari sekolah antara dua tarikh itu.");
        if (
          !(await uiConfirm(
            `Susun giliran Arrival dari ${dmy(from)} hingga ${dmy(to)}?\n\n${n} hari sekolah, selepas tolak cuti yang ditanda di atas.` +
              (lost
                ? `\n\nGiliran sedia ada mulai ${dmy(from)} (${lost} hari) akan diganti.`
                : "") +
              "\n\nPerubahan ini terus disimpan.",
          ))
        )
          return;
        if (
          await save(
            (r) => ({
              plan: Turns.make({
                plan: r.plan,
                cuti: r.cuti,
                from,
                to,
                slots: r.slots,
                teachers: arrivalStaff(r.slots, r.teachers),
                heavy: heavyDay(guru && guru.rows),
              }),
            }),
            `Siap. Giliran Arrival sudah disusun hingga ${dmy(to)}.`,
          )
        )
          setGen({ from: "", to: "" });
      };
    // ---- where and when ----
    const list =
        spots || where.map((s) => ({ time: s.time, location: s.location })),
      setSpot = (n, k, v) =>
        setSpots(list.map((q, i) => (i === n ? { ...q, [k]: v } : q)));
    const saveSpots = async () => {
      if (list.some((q) => !q.location.trim() || !slotMins(q.time)))
        return void uiAlert(
          'Isi tempat dan masa setiap baris. Contoh masa: "7:30 am - 8:00 am".',
        );
      const change = list.length !== where.length,
        keep = seenUntil(plan, today);
      if (
        !(await uiConfirm(
          `Simpan ${list.length} tempat Arrival (${list.length} cikgu sehari)?` +
            (change && all.length
              ? `\n\nGiliran selepas ${dmy(keep)} akan disusun semula ikut bilangan baru.`
              : ""),
        ))
      )
        return;
      const build = (r) => [
        ...DAYS.flatMap((d) => {
          const old = Turns.places(r.slots, d);
          return list.map((q, k) => ({
            ...(old[k] || {
              id: `a-${d.toLowerCase()}-${k + 1}-${Date.now()}`,
              categoryId: "arrival",
              day: d,
              level: "",
              group: "SEMUA GURU",
              teacherIds: [],
              need: 1,
              week: 1,
            }),
            time: q.time.trim(),
            location: q.location.trim(),
          }));
        }),
        ...r.slots.filter((s) => s.categoryId !== "arrival"),
      ];
      if (
        await save((r) => {
          const next = build(r),
            now = putRight(r.plan, next, r.teachers);
          return {
            slots: next,
            plan:
              change && all.length && keep < last
                ? Turns.make({
                    plan: now,
                    cuti: r.cuti,
                    from: Turns.plus(keep, 1),
                    to: last,
                    slots: next,
                    teachers: arrivalStaff(next, r.teachers),
                    heavy: heavyDay(guru && guru.rows),
                  })
                : now,
          };
        }, "Tempat dan masa Arrival sudah disimpan.")
      ) {
        setSpots(null);
        onPlaces(roster.slots);
      }
    };
    // Tap Tukar, then the teacher who cannot come: the system finds who trades turns with them
    const ask = async (d, k) => {
      if (!guru) {
        setBusy(true);
        await guruLoad().catch(() => {});
        setBusy(false);
      }
      setNote("");
      setDeal({ k, n: 0, pick: "" });
    };
    const openDay = (d) => {
      const same = edit === d;
      setEdit(same ? "" : d);
      setDeal(null);
      if (!same && plan[d].length === 1) ask(d, 0);
    };
    const times = (i) => all.filter((d) => plan[d].includes(i)).length;
    const swap = (d, k, q) => {
      const was = plan[d][k];
      save(
        (r) => {
          if (
            (r.plan[d] || [])[k] !== was ||
            (q.date && (r.plan[q.date] || [])[q.k] !== q.id)
          )
            throw new Error("Giliran ini baru sahaja berubah. Cuba sekali lagi.");
          return { plan: Turns.swap(r.plan, d, k, q) };
        },
        `Sudah ditukar. ${name(q.id)} bertugas pada ${day(d)}` +
          (q.date ? `, dan ${name(was)} ambil ${day(q.date)}.` : "."),
      );
    };
    const dealBox = (d) => {
      const { k, n, pick } = deal,
        was = plan[d][k],
        heavy = heavyDay(guru && guru.rows),
        load = Turns.hasDuty(slots, heavy),
        list = Turns.offers(plan, d, k, {
          slots,
          teachers: arrivalStaff(slots, teachers),
          heavy,
          today,
        }),
        q = pick
          ? list.find((o) => o.id === pick) || { id: pick, date: "", k: 0 }
          : list[n % list.length];
      if (!q)
        return h("p", { className: "kad" }, "Tiada cikgu lain untuk ditukar.");
      const warn = [
        [q.id, d],
        [was, q.date],
      ].flatMap(([i, e]) => {
        const v = i && e ? load(i, e) : 0;
        return v
          ? [
              `${name(i)} ${v === 3 ? "banyak kelas" : "ada duty lain"} pada ${day(e)}.`,
            ]
          : [];
      });
      if (!guru)
        warn.push("Jadual kelas tak dapat dibaca, jadi bilangan kelas belum disemak.");
      return h(
        "div",
        { className: "kad" },
        h("h5", null, pick ? "Pilihan sendiri" : "Cadangan sistem"),
        h(
          "div",
          { role: "status" },
          h(
            "p",
            null,
            h("span", null, day(d)),
            was ? `${name(q.id)} ganti ${name(was)}` : name(q.id),
          ),
          q.date &&
            h(
              "p",
              null,
              h("span", null, day(q.date)),
              `${name(was)} ganti ${name(q.id)}`,
            ),
          h(
            "small",
            null,
            q.date
              ? `Adil: ${name(q.id)} kekal ${times(q.id)} kali, ${name(was)} kekal ${times(was)} kali setahun.`
              : was
                ? `${name(q.id)} tiada giliran lain untuk ditukar, jadi ${name(was)} kurang satu giliran.`
                : `${name(q.id)} antara yang paling kurang giliran setakat ini.`,
          ),
          warn.map((t) => h("em", { key: t }, t)),
        ),
        h(
          "button",
          {
            type: "button",
            className: "go",
            disabled: busy,
            onClick: () => swap(d, k, q),
          },
          busy ? "Menyimpan..." : "Ya, tukar",
        ),
        list.length > 1 &&
          h(
            "button",
            {
              type: "button",
              className: "alt",
              disabled: busy,
              onClick: () => setDeal({ k, n: pick ? 0 : n + 1, pick: "" }),
            },
            pick ? "Kembali ke cadangan sistem" : "Cadangan lain",
          ),
        h(
          "label",
          null,
          "Atau pilih sendiri",
          h(
            "select",
            {
              value: q.id,
              disabled: busy,
              onChange: (e) => setDeal({ k, n, pick: e.target.value }),
            },
            teachers
              .filter((t) => !plan[d].includes(t.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) =>
                h(
                  "option",
                  { key: t.id, value: t.id },
                  t.name + (busyOn(t.id, d) ? " (ada duty lain hari itu)" : ""),
                ),
              ),
          ),
        ),
      );
    };
    const field = (label, value, set, more) =>
      h(
        "label",
        null,
        label,
        h("input", {
          type: "date",
          value,
          disabled: busy,
          onChange: (e) => set(e.target.value),
          ...more,
        }),
      );
    const rowsOf = (m) =>
      Turns.weekdays(m + "-01", m + "-31")
        .filter(
          (d) => d.slice(0, 7) === m && d >= today && (plan[d] || cuti[d]),
        )
        .map((d) =>
          h(
            "li",
            {
              key: d,
              className:
                (plan[d] ? "" : "off") +
                (d === today ? " kini" : "") +
                (Turns.dayName(d) === "Monday" ? " isnin" : ""),
            },
            h(
              "b",
              null,
              HARI_BM[Turns.dayName(d)],
              h("span", null, `${+d.slice(8)}/${+d.slice(5, 7)}`),
            ),
            !plan[d]
              ? h("p", null, "Cuti: " + cuti[d])
              : edit === d
                ? h(
                    "div",
                    { className: "pick" },
                    plan[d].length > 1 && h("p", null, "Siapa nak ditukar?"),
                    plan[d].map((i, k) =>
                      h(
                        "button",
                        {
                          key: k,
                          type: "button",
                          disabled: busy,
                          "aria-pressed": !!deal && deal.k === k,
                          onClick: () => ask(d, k),
                        },
                        h("span", null, (where[k] || {}).location || "Arrival"),
                        name(i),
                      ),
                    ),
                  )
                : h(
                    "div",
                    { className: "who" },
                    plan[d].map((i, k) =>
                      h(
                        "p",
                        { key: k },
                        h("span", null, (where[k] || {}).location || "Arrival"),
                        name(i),
                        busyOn(i, d) > 0 && h("em", null, "ada duty lain hari itu"),
                      ),
                    ),
                  ),
            plan[d] &&
              h(
                "button",
                {
                  type: "button",
                  className: "alt",
                  disabled: busy,
                  "aria-label": `${edit === d ? "Tutup" : "Tukar"} ${day(d)}`,
                  onClick: () => openDay(d),
                },
                edit === d ? "Tutup" : "Tukar",
              ),
            plan[d] && edit === d && deal && dealBox(d),
          ),
        );
    const at = months.indexOf(first);
    return h(
      "div",
      { className: "dm-cal", "aria-busy": busy },
      note && h("p", { className: "note ok", role: "status" }, note),
      h(
        "section",
        { className: "dm-ganti" },
        h("h3", null, "Sekolah cuti"),
        h(
          "p",
          { className: "lead" },
          "Cuti mengejut atau cuti dalam kalendar. Orang yang sepatutnya Arrival hari itu dianjak ke hari sekolah berikutnya.",
        ),
        h(
          "div",
          { className: "row tiga" },
          field("Tarikh cuti", off.from, (v) => setOff({ ...off, from: v }), {
            min: today,
          }),
          field(
            "Hingga (kosongkan kalau sehari)",
            off.to,
            (v) => setOff({ ...off, to: v }),
            { min: off.from || today },
          ),
          h(
            "label",
            null,
            "Sebab",
            h("input", {
              type: "text",
              value: off.why,
              placeholder: "Contoh: banjir",
              maxLength: 60,
              disabled: busy,
              onChange: (e) => setOff({ ...off, why: e.target.value }),
            }),
          ),
        ),
        h(
          "button",
          { type: "button", className: "go", disabled: busy, onClick: close },
          busy
            ? "Menyimpan..."
            : closing.length === 1 && off.from === today
              ? "Hari ini cuti"
              : "Tandakan cuti",
        ),
        breaks.length > 0 &&
          h(
            "details",
            { className: "rota" },
            h("summary", null, `Senarai cuti akan datang (${breaks.length})`),
            breaks.map((b) =>
              h(
                "div",
                { key: b.l[0], className: "item" },
                h(
                  "div",
                  null,
                  h("b", null, b.why),
                  h(
                    "span",
                    null,
                    b.l.length === 1
                      ? day(b.l[0])
                      : `${day(b.l[0])} hingga ${day(b.l[b.l.length - 1])}, ${b.l.length} hari sekolah`,
                  ),
                ),
                h(
                  "div",
                  { className: "act" },
                  h(
                    "button",
                    {
                      type: "button",
                      disabled: busy,
                      "aria-label": `Batal cuti ${b.why}`,
                      onClick: () => reopen(b.l),
                    },
                    "Batal",
                  ),
                ),
              ),
            ),
          ),
      ),
      h(
        "section",
        { className: "dm-ganti" },
        h("h3", null, "Giliran Arrival"),
        h(
          "p",
          { className: "lead" },
          all.length
            ? `Sudah disusun hingga ${dmy(last)}. Di sini admin nampak berbulan-bulan ke depan; cikgu lain nampak minggu itu sahaja. Ada cikgu tak dapat bertugas? Tekan Tukar, pilih nama dia, dan sistem carikan cikgu untuk bertukar giliran.`
            : "Belum disusun. Isi tarikh mula dan tarikh akhir di bawah.",
        ),
        months.length > 0 &&
          h(
            D.Fragment,
            null,
            h(
              "div",
              { className: "bar" },
              h(
                "div",
                { className: "seg", role: "group", "aria-label": "Tempoh" },
                [1, 2, 3].map((n) =>
                  h(
                    "button",
                    {
                      key: n,
                      type: "button",
                      "aria-pressed": span === n,
                      onClick: () => setSpan(n),
                    },
                    n + " bulan",
                  ),
                ),
              ),
              h(
                "div",
                { className: "nav" },
                h(
                  "button",
                  {
                    type: "button",
                    className: "alt",
                    disabled: at < 1,
                    "aria-label": "Bulan sebelum",
                    onClick: () => setStart(months[at - 1]),
                  },
                  "‹",
                ),
                h(
                  "select",
                  {
                    "aria-label": "Mula dari bulan",
                    value: first,
                    onChange: (e) => setStart(e.target.value),
                  },
                  months.map((m) =>
                    h("option", { key: m, value: m }, bulan(m)),
                  ),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    className: "alt",
                    disabled: at >= months.length - 1,
                    "aria-label": "Bulan selepas",
                    onClick: () => setStart(months[at + 1]),
                  },
                  "›",
                ),
              ),
            ),
            open.map((m) =>
              h(
                D.Fragment,
                { key: m },
                h("h4", { className: "sub" }, bulan(m)),
                h("ul", { className: "hari" }, rowsOf(m)),
              ),
            ),
            h(
              "details",
              { className: "rota" },
              h("summary", null, "Berapa kali setiap cikgu"),
              h(
                "table",
                null,
                h(
                  "thead",
                  null,
                  h(
                    "tr",
                    null,
                    h("th", null, "Nama"),
                    h("th", null, "Giliran lagi"),
                    h("th", null, "Seterusnya"),
                  ),
                ),
                h(
                  "tbody",
                  null,
                  [...teachers]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((t) =>
                      h(
                        "tr",
                        { key: t.id },
                        h("td", null, t.name),
                        h(
                          "td",
                          null,
                          ahead.filter((d) => plan[d].includes(t.id)).length,
                        ),
                        h(
                          "td",
                          null,
                          ((d) => (d ? day(d) : "Tiada"))(
                            ahead.find((d) => plan[d].includes(t.id)),
                          ),
                        ),
                      ),
                    ),
                ),
              ),
            ),
          ),
        h(
          "details",
          { className: "rota" },
          h("summary", null, `Tiada Arrival (${none.length} cikgu)`),
          h(
            "p",
            null,
            "Tanda cikgu yang dikecualikan dari giliran Arrival. Duty lain dia tidak berubah.",
          ),
          h(
            "div",
            { className: "dm-tetap" },
            [...teachers]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) =>
                h(
                  "label",
                  { key: t.id },
                  h("input", {
                    type: "checkbox",
                    checked: none.includes(t.id),
                    disabled: busy,
                    onChange: () => exempt(t),
                  }),
                  t.name,
                ),
              ),
          ),
        ),
        h(
          "details",
          { className: "rota", open: !all.length || undefined },
          h("summary", null, "Susun giliran untuk tahun baru atau tarikh lain"),
          h(
            "p",
            null,
            "Tandakan semua cuti dahulu di bahagian Sekolah cuti. Kemudian pilih hari pertama dan hari terakhir sekolah.",
          ),
          h(
            "div",
            { className: "row" },
            field(
              "Hari pertama",
              GEN.from,
              (v) => setGen({ ...GEN, from: v }),
              {
                min: today,
              },
            ),
            field("Hari terakhir", GEN.to, (v) => setGen({ ...GEN, to: v }), {
              min: GEN.from,
            }),
          ),
          h(
            "button",
            { type: "button", className: "go", disabled: busy, onClick: make },
            busy ? "Menyusun..." : "Susun giliran Arrival",
          ),
        ),
        h(
          "details",
          { className: "rota" },
          h(
            "summary",
            null,
            `Tempat dan masa Arrival (${where.length} cikgu sehari)`,
          ),
          h(
            "p",
            null,
            "Satu baris seorang cikgu. Nak seorang sahaja sehari? Buang satu baris.",
          ),
          list.map((q, n) =>
            h(
              "div",
              { key: n, className: "tempat" },
              h(
                "label",
                null,
                "Tempat",
                h("input", {
                  type: "text",
                  value: q.location,
                  disabled: busy,
                  onChange: (e) => setSpot(n, "location", e.target.value),
                }),
              ),
              h(
                "label",
                null,
                "Masa",
                h("input", {
                  type: "text",
                  value: q.time,
                  disabled: busy,
                  onChange: (e) => setSpot(n, "time", e.target.value),
                }),
              ),
              list.length > 1 &&
                h(
                  "button",
                  {
                    type: "button",
                    disabled: busy,
                    "aria-label": "Buang " + q.location,
                    onClick: () => setSpots(list.filter((_, i) => i !== n)),
                  },
                  "Buang",
                ),
            ),
          ),
          h(
            "div",
            { className: "act" },
            h(
              "button",
              {
                type: "button",
                className: "alt",
                disabled: busy,
                onClick: () =>
                  setSpots([
                    ...list,
                    {
                      location: "",
                      time: (list[0] || {}).time || "7:30 am - 8:00 am",
                    },
                  ]),
              },
              "Tambah tempat",
            ),
            spots &&
              h(
                "button",
                {
                  type: "button",
                  disabled: busy,
                  onClick: () => setSpots(null),
                },
                "Batal",
              ),
          ),
          spots &&
            h(
              "button",
              {
                type: "button",
                className: "go",
                disabled: busy,
                onClick: saveSpots,
              },
              "Simpan tempat dan masa",
            ),
        ),
      ),
    );
  };

  const usualVolume = (settings) => {
    const v = parseInt(settings.muzik_aras, 10);
    return v >= 0 && v <= 100 ? v : 30;
  };
  // iPhone and iPad start sound only when the person taps inside the YouTube player itself. A tap on our
  // own page does not count there (it does on Android), so on these the player is shown to be tapped.
  // Their loudness also follows the phone's own buttons; a page cannot set it.
  const TAP_PLAYER =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // Four quick choices; the usual loudness takes the place of the one nearest to it
  const volumeSteps = (usual) => {
    const l = [0, 30, 60, 100];
    if (!l.includes(usual)) {
      const near = [30, 60, 100].sort(
        (a, b) => Math.abs(a - usual) - Math.abs(b - usual),
      )[0];
      l[l.indexOf(near)] = usual;
    }
    return l.map((val) => ({
      val,
      label: (val ? val + "%" : "Senyap") + (val === usual ? " (Asal)" : ""),
    }));
  };
  // ---- Weather now, from Open-Meteo (free, no key). Only the rounded place of the school is sent. ----
  const TOWNS = {
    "Kuala Lumpur": [3.14, 101.69],
    "Petaling Jaya": [3.11, 101.61],
    "Shah Alam": [3.07, 101.52],
    "Subang Jaya": [3.05, 101.58],
    Klang: [3.04, 101.45],
    Puchong: [3.03, 101.62],
    Kajang: [2.99, 101.79],
    Bangi: [2.93, 101.77],
    Cyberjaya: [2.92, 101.65],
    Putrajaya: [2.93, 101.69],
    Sepang: [2.69, 101.75],
    Ampang: [3.15, 101.76],
    Gombak: [3.25, 101.65],
    Rawang: [3.32, 101.58],
    "Sungai Buloh": [3.21, 101.56],
    "Kuala Selangor": [3.34, 101.25],
    Seremban: [2.73, 101.94],
  };
  const HOME_TOWN = "Kuala Lumpur";
  // Kept as a town's name or as "lat 3.14 lon 101.69"; "tutup" turns the weather off
  const placeOf = (settings) => {
    const v = String(settings.cuaca_lokasi || HOME_TOWN),
      m = v.match(/lat (-?[\d.]+) lon (-?[\d.]+)/);
    return v === "tutup" ? null : m ? [+m[1], +m[2]] : TOWNS[v] || null;
  };
  const WEATHER_WORDS = {
    cerah: "Cerah",
    berawan: "Berawan",
    mendung: "Mendung",
    hujan: "Hujan",
    ribut: "Ribut petir",
  };
  const PHASE_WORDS = {
    pagi: "Pagi",
    tengahari: "Tengah hari",
    petang: "Petang",
    malam: "Malam",
  };
  const phaseOf = (mins) =>
    mins < 420 || mins >= 1160
      ? "malam"
      : mins < 660
        ? "pagi"
        : mins < 930
          ? "tengahari"
          : "petang";
  // WMO weather code -> what to draw, and how hard it rains
  const weatherOf = (code) =>
    code >= 95
      ? ["ribut", 1]
      : code >= 51
        ? [
            "hujan",
            [65, 67, 82].includes(code)
              ? 1
              : [55, 63, 81].includes(code)
                ? 0.65
                : 0.3,
          ]
        : code >= 3
          ? ["mendung", 0]
          : code === 2
            ? ["berawan", 0]
            : ["cerah", 0];
  const FRESH = 10 * 60e3,
    STALE = 90 * 60e3;
  const useWeather = (settings) => {
    const place = placeOf(settings),
      key = place && place.join(),
      read = () => {
        try {
          const q = JSON.parse(LS.getItem("cuaca"));
          return q && q.key === key && Date.now() - q.at < STALE ? q : null;
        } catch {
          return null;
        }
      };
    const [got, set] = D.useState(read);
    D.useEffect(() => {
      let live = true;
      const load = async () => {
        if (document.hidden) return;
        const old = key ? read() : null;
        if (live) set(old);
        if (!key || (old && Date.now() - old.at < FRESH)) return;
        try {
          const r = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${place[0]}&longitude=${place[1]}&current=weather_code,temperature_2m`,
            {
              referrerPolicy: "no-referrer",
              signal: AbortSignal.timeout(12000),
            },
          );
          const { current: q } = await r.json();
          if (!r.ok || !Number.isFinite(q.weather_code)) return;
          const now = {
            key,
            at: Date.now(),
            code: q.weather_code,
            temp: Math.round(q.temperature_2m),
          };
          LS.setItem("cuaca", JSON.stringify(now));
          if (live) set(now);
        } catch {
          // no internet or the service is down: the heading follows the time of day alone
        }
      };
      load();
      const t = setInterval(load, 5 * 60e3);
      document.addEventListener("visibilitychange", load);
      return () => {
        live = false;
        clearInterval(t);
        document.removeEventListener("visibilitychange", load);
      };
    }, [key]);
    if (!got || got.key !== key) return null;
    const [kind, power] = weatherOf(got.code);
    return { kind, power, temp: got.temp };
  };
  // No sun in a picture at night
  const skyPicture = (phase, kind) =>
    phase !== "malam"
      ? kind
      : { cerah: "rehat", berawan: "mendung" }[kind] || kind;
  const WeatherLine = ({ weather, phase }) =>
    weather
      ? h(
          "span",
          { className: "g-cuaca" },
          h(Gerak.Picture, {
            key: weather.kind,
            id: skyPicture(phase, weather.kind),
          }),
          `${WEATHER_WORDS[weather.kind]}, ${weather.temp}°C`,
        )
      : null;
  // ---- Admin: where the school is, and a look at every kind of sky ----
  const WeatherCard = ({ settings, onChange }) => {
    const now = klNow(),
      real = useWeather(settings),
      [phase, setPhase] = D.useState(phaseOf(now.mins)),
      [kind, setKind] = D.useState(null),
      [busy, setBusy] = D.useState(false);
    const v = String(settings.cuaca_lokasi || HOME_TOWN),
      shown = kind || (real ? real.kind : "cerah"),
      set = (x) => onChange({ ...settings, cuaca_lokasi: x });
    const here = () => {
      setBusy(true);
      navigator.geolocation.getCurrentPosition(
        (p) => {
          setBusy(false);
          set(
            `lat ${p.coords.latitude.toFixed(2)} lon ${p.coords.longitude.toFixed(2)}`,
          );
        },
        () => {
          setBusy(false);
          uiAlert(
            "Lokasi tidak dapat dibaca.\n\nBenarkan lokasi dalam browser, atau pilih bandar dalam senarai.",
          );
        },
        { timeout: 15000, maximumAge: 600000 },
      );
    };
    const picks = (words, on, fn) =>
      h(
        "div",
        { className: "pilih" },
        Object.entries(words).map(([k, w]) =>
          h(
            "button",
            {
              key: k,
              type: "button",
              "aria-pressed": on === k,
              onClick: () => fn(k),
            },
            w,
          ),
        ),
      );
    return h(
      "section",
      { className: "dm-rule dm-cuaca md:col-span-2" },
      h("h3", null, "Cuaca di banner"),
      h(
        "div",
        { className: "mata" },
        h(
          "label",
          null,
          "Lokasi sekolah",
          h(
            "select",
            { value: v, onChange: (e) => set(e.target.value) },
            v.startsWith("lat ") &&
              h("option", { value: v }, "Lokasi dari peranti ini"),
            Object.keys(TOWNS).map((n) => h("option", { key: n, value: n }, n)),
            h("option", { value: "tutup" }, "Tutup cuaca, ikut waktu sahaja"),
          ),
        ),
        navigator.geolocation &&
          h(
            "button",
            {
              type: "button",
              className: "sini",
              disabled: busy,
              onClick: here,
            },
            busy ? "Mencari lokasi..." : "Saya di sekolah sekarang",
          ),
      ),
      h(
        "p",
        { className: "kini" },
        real
          ? `Sekarang di sana: ${WEATHER_WORDS[real.kind].toLowerCase()}, ${real.temp}°C.`
          : v === "tutup"
            ? "Cuaca ditutup. Banner ikut waktu sahaja."
            : "Cuaca belum dapat dibaca. Banner ikut waktu dahulu.",
      ),
      h(
        "div",
        { className: "dm-hero cuba" },
        h(Gerak.Ink, { tone: Gerak.skyTone(phase, shown) }),
        h(Gerak.Sky, {
          kind: shown,
          phase,
          power: 0.7,
          at: { pagi: 510, tengahari: 780, petang: 1080, malam: 1260 }[phase],
        }),
        h(
          "strong",
          null,
          PHASE_WORDS[phase] + ", " + WEATHER_WORDS[shown].toLowerCase(),
        ),
      ),
      h("p", null, "Cuba tengok (tidak mengubah apa-apa):"),
      picks(PHASE_WORDS, phase, setPhase),
      picks(WEATHER_WORDS, shown, setKind),
      h(
        "p",
        null,
        "Simpan dan terbitkan supaya semua cikgu ikut lokasi ini. Data cuaca: ",
        h(
          "a",
          {
            href: "https://open-meteo.com/",
            target: "_blank",
            rel: "noreferrer",
          },
          "Open-Meteo.com",
        ),
        ".",
      ),
    );
  };
  // ---- The helper's face: a picture set by admin, or the robot ----
  // Cuts away the empty edge of a drawing and keeps the top square, where the face is
  const facePicture = async (file) => {
    const img = await createImageBitmap(file),
      k = Math.min(1, 900 / Math.max(img.width, img.height)),
      c = document.createElement("canvas"),
      x = c.getContext("2d", { willReadFrequently: true });
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    x.drawImage(img, 0, 0, c.width, c.height);
    const { data } = x.getImageData(0, 0, c.width, c.height);
    let l = c.width,
      r = 0,
      t = c.height,
      b = 0;
    for (let j = 0; j < c.height; j++)
      for (let i = 0; i < c.width; i++)
        if (data[(j * c.width + i) * 4 + 3] > 20) {
          l = Math.min(l, i);
          r = Math.max(r, i + 1);
          t = Math.min(t, j);
          b = Math.max(b, j + 1);
        }
    if (r <= l) throw new Error("empty");
    const side = Math.min(r - l, b - t),
      o = document.createElement("canvas");
    o.width = o.height = 320;
    o.getContext("2d").drawImage(
      c,
      (l + r - side) / 2,
      t,
      side,
      side,
      0,
      0,
      320,
      320,
    );
    const small = o.toDataURL("image/webp", 0.85);
    return small.startsWith("data:image/webp")
      ? small
      : o.toDataURL("image/png");
  };
  // The helper's face: the cartoon unless Tetapan holds a picture or "robot".
  const CARTOON = "akmal.svg?v=29";
  const botFace = (settings) =>
    settings.gambar_bot === "robot" ? "" : settings.gambar_bot || CARTOON;
  const BotCard = ({ settings, onChange }) => {
    const src = botFace(settings),
      set = (v) => onChange({ ...settings, gambar_bot: v });
    return h(
      "section",
      { className: "dm-rule dm-muka md:col-span-2" },
      h("h3", null, "Gambar Sir Akmal Bot"),
      h(
        "div",
        { className: "baris" },
        h(
          "span",
          { className: "muka" },
          src
            ? h("img", { src, alt: "Gambar bot sekarang" })
            : h(PM, { size: 44 }),
        ),
        h(
          "div",
          null,
          h(
            "label",
            { className: "muat" },
            src ? "Tukar gambar" : "Pilih gambar",
            h("input", {
              type: "file",
              accept: "image/*",
              onChange: async (e) => {
                const file = e.target.files[0];
                e.target.value = "";
                if (!file) return;
                try {
                  set(await facePicture(file));
                } catch {
                  uiAlert(
                    "Gambar itu tidak dapat dibaca.\n\nCuba gambar PNG atau JPG yang lain.",
                  );
                }
              },
            }),
          ),
          src !== CARTOON &&
            h(
              "button",
              { type: "button", onClick: () => set("") },
              "Guna kartun Sir Akmal",
            ),
          src &&
            h(
              "button",
              { type: "button", onClick: () => set("robot") },
              "Guna robot",
            ),
        ),
      ),
      h(
        "p",
        null,
        "Paling cantik: PNG tanpa latar belakang. Bahagian atas gambar (muka) yang dipakai. Simpan dan terbitkan supaya semua cikgu nampak.",
      ),
    );
  };
  // ---- Maintenance: everyone sees one page with the logo; admin signs in at the bottom of it ----
  // One colour makes the whole background: itself for the ink, a deep shade of it underneath, and the yellow of the
  // logo on top. A bright one is toned down, so that the white words stay readable. Empty is the blue it came with.
  const inkTone = (hex) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return "dakwat";
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      light = (l) =>
        l
          .map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
    let k = 1;
    while (light(c.map((v) => v * k)) > 0.13) k -= 0.02;
    const ink = c.map((v) => v * k);
    return [ink.map((v) => v * 0.22), ink, [0.98, 0.8, 0.16], 0.3];
  };
  const inkBase = (hex) => {
    const t = inkTone(hex);
    return t === "dakwat"
      ? undefined
      : {
          background: `rgb(${t[0].map((v) => Math.round(v * 255)).join(" ")})`,
        };
  };
  const Maintenance = ({ logo, colour, onEnter }) => {
    const [open, setOpen] = D.useState(false),
      // the school logo is a ring of words round a picture, so the two can move apart; another logo moves whole
      whole = !!logo && logo !== DEFAULTS.logoUrl,
      src = logo || DEFAULTS.logoUrl;
    return h(
      "div",
      { className: "dm-selenggara", role: "main", style: inkBase(colour) },
      h(Gerak.Ink, { tone: inkTone(colour) }),
      h(
        "div",
        { className: "tengah" },
        h(
          "div",
          { className: "pentas" },
          [0, 1, 2].map((i) =>
            h("i", { key: i, className: "riak", style: { "--i": i } }),
          ),
          h(
            "div",
            { className: "logo" + (whole ? " utuh" : "") },
            h("img", { src, alt: "Logo sekolah", className: "gelang" }),
            !whole && h("img", { src, alt: "", className: "pusat" }),
          ),
          h("b", { className: "titis" }),
        ),
        h("h1", null, h(Gerak.Title, { text: "Website sedang dikemas kini" })),
        h(
          "p",
          null,
          "Jadual duty akan kembali sebentar lagi. Biarkan halaman ini terbuka, ia akan bertukar sendiri bila siap.",
        ),
      ),
      h(
        "div",
        { className: "bawah" },
        open
          ? h(SignIn, { onEnter })
          : h(
              "button",
              {
                type: "button",
                className: "admin",
                onClick: () => setOpen(true),
              },
              h(LM, { size: 18 }),
              "Admin",
            ),
        h("small", null, `Hak terpelihara SIR AKMAL \u00b7 ${VERSION}`),
      ),
    );
  };
  // The switch works at once, without publishing the draft. `onSaved` keeps the open draft in step.
  const MaintenanceCard = ({ on, onSaved }) => {
    const [busy, setBusy] = D.useState(false);
    const flip = async () => {
      if (
        !(await uiConfirm(
          on
            ? "Buka semula website?\n\nSemua cikgu akan nampak jadual duty seperti biasa."
            : "Hidupkan mod penyelenggaraan?\n\nCikgu hanya akan nampak halaman penyelenggaraan, bukan jadual duty. Admin masih boleh masuk dengan butang Admin di bawah halaman itu.",
          null,
          on ? "Buka semula" : "Hidupkan",
        ))
      )
        return;
      setBusy(true);
      const selenggara = on ? "" : true;
      try {
        await saveLive((r) => ({ settings: { ...r.settings, selenggara } }));
      } catch (e) {
        uiAlert(e.message);
      }
      // what the Sheet holds now, also when only the last step failed
      onSaved(roster.settings.selenggara || "");
      setBusy(false);
    };
    return h(
      "section",
      { className: "dm-rule dm-tutup md:col-span-2" + (on ? " hidup" : "") },
      h(
        "div",
        null,
        h("h3", null, "Mod penyelenggaraan"),
        h(
          "p",
          { role: "status" },
          busy
            ? "Menyimpan..."
            : on
              ? "Sedang hidup. Cikgu hanya nampak halaman penyelenggaraan."
              : "Sedang mati. Cikgu nampak website seperti biasa.",
        ),
      ),
      h(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": on,
          "aria-label": "Mod penyelenggaraan",
          disabled: busy,
          onClick: flip,
        },
        h("i"),
      ),
      h(
        "small",
        null,
        "Berkuat kuasa terus, tak perlu Terbitkan. Telefon cikgu yang sedang terbuka bertukar dalam kira-kira satu minit. Relief Class dan papan TV tidak terjejas.",
      ),
    );
  };
  // The colour of the page above, tried here on a small copy of it. Saved at once, like the switch.
  const INKS = [
    ["", "Biru asal", "#1254a8"],
    ["#0f766e", "Hijau laut"],
    ["#15803d", "Hijau"],
    ["#6d28d9", "Ungu"],
    ["#be185d", "Merah jambu"],
    ["#b91c1c", "Merah"],
    ["#c2410c", "Oren"],
    ["#475569", "Kelabu"],
  ];
  const MaintenanceColour = ({ value, logo, onSaved }) => {
    const [pick, setPick] = D.useState(value),
      [busy, setBusy] = D.useState(false),
      [note, setNote] = D.useState("");
    const own = !INKS.some(([c]) => c === pick),
      choose = (c) => (setPick(c), setNote(""));
    const save = async () => {
      setBusy(true);
      let wrong = "";
      try {
        await saveLive((r) => ({
          settings: { ...r.settings, selenggara_warna: pick },
        }));
      } catch (e) {
        wrong = e.message;
      }
      const now = roster.settings.selenggara_warna || "";
      onSaved(now);
      setNote(wrong || "Warna sudah disimpan.");
      setBusy(false);
    };
    return h(
      "section",
      { className: "dm-rule dm-warna md:col-span-2" },
      h("h3", null, "Warna halaman penyelenggaraan"),
      h(
        "div",
        { className: "contoh", style: inkBase(pick), "aria-hidden": true },
        h(Gerak.Ink, { tone: inkTone(pick) }),
        h("img", { src: logo || DEFAULTS.logoUrl, alt: "" }),
        h("b", null, "Website sedang dikemas kini"),
      ),
      h(
        "div",
        { className: "pilih", role: "group", "aria-label": "Pilih warna" },
        INKS.map(([c, name, show]) =>
          h(
            "button",
            {
              key: c || "asal",
              type: "button",
              "aria-pressed": pick === c,
              onClick: () => choose(c),
            },
            h("i", { style: { background: show || c } }),
            name,
          ),
        ),
        h(
          "label",
          { className: own ? "pilihan" : undefined },
          h("input", {
            type: "color",
            value: pick || "#1254a8",
            onChange: (e) => choose(e.target.value),
          }),
          "Warna lain",
        ),
      ),
      h(
        "button",
        {
          type: "button",
          className: "simpan",
          disabled: busy || pick === value,
          onClick: save,
        },
        busy ? "Menyimpan..." : "Simpan warna",
      ),
      h("p", { role: "status" }, note),
      h(
        "small",
        null,
        "Berkuat kuasa terus, tak perlu Terbitkan. Warna yang terlalu cerah digelapkan sedikit supaya tulisan putih senang dibaca.",
      ),
    );
  };
  // ---- Admin Master: whose email may sign in as admin. Saved at once, in the script behind the Sheet ----
  const AdminEmails = () => {
    const [list, setList] = D.useState(null),
      [old, setOld] = D.useState(false),
      [note, setNote] = D.useState(null), // [text, wrong]
      [busy, setBusy] = D.useState(true),
      [nama, setNama] = D.useState(""),
      [email, setEmail] = D.useState(""),
      [master, setMaster] = D.useState(false);
    const send = async (body, said) => {
      setBusy(true);
      setNote(null);
      try {
        const r = await call({ ...body, token });
        setList(r.admin);
        // a script with another Google ID would turn every sign-in away
        setOld(r.google !== window.DUTY_GOOGLE);
        if (said) setNote([said]);
        return true;
      } catch (e) {
        if (e.message === "Permintaan tidak dikenali.") setOld(true);
        else setNote([e.message, true]);
      } finally {
        setBusy(false);
      }
    };
    D.useEffect(() => {
      send({ aksi: "adminEmail" });
    }, []);
    const add = async (e) => {
      e.preventDefault();
      const who = email.trim();
      if (
        !list.length &&
        !(await uiConfirm(
          "Tambah email admin yang pertama?\n\nSebaik admin pertama berjaya masuk dengan Google, password Admin biasa tidak boleh dipakai lagi. Password Admin Master kekal sebagai simpanan.",
          null,
          "Tambah",
        ))
      )
        return;
      if (
        await send(
          { aksi: "ubahAdminEmail", tambah: { nama, email: who, master } },
          `${who} sudah boleh masuk sebagai ${master ? "Admin Master" : "admin"}.`,
        )
      )
        (setNama(""), setEmail(""), setMaster(false));
    };
    const drop = async (a) => {
      if (
        await uiConfirm(
          `Buang ${a.nama || a.email}?\n\n${a.email} terus tidak boleh masuk, termasuk di peranti yang masih terbuka.`,
          null,
          "Buang",
        )
      )
        send(
          { aksi: "ubahAdminEmail", buang: a.email },
          `${a.email} sudah dibuang.`,
        );
    };
    return h(
      "section",
      { className: "dm-rule dm-emel md:col-span-2" },
      h("h3", null, "Email admin"),
      h(
        "p",
        null,
        "Admin masuk dengan akaun Google sekolah. Hanya email dalam senarai ini dibenarkan, di website duty dan Relief Class. Tambah email Sir sendiri sebagai Admin Master supaya tak perlu ingat password.",
      ),
      old && h(NewScript),
      !old &&
        list &&
        h(
          D.Fragment,
          null,
          list.length
            ? h(
                "ul",
                null,
                list.map((a) =>
                  h(
                    "li",
                    { key: a.email },
                    h(
                      "div",
                      null,
                      h("b", null, a.nama || a.email),
                      a.nama && h("span", null, a.email),
                      a.master && h("em", null, "Admin Master"),
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        className: "buang",
                        disabled: busy,
                        "aria-label": `Buang ${a.email}`,
                        onClick: () => drop(a),
                      },
                      "Buang",
                    ),
                  ),
                ),
              )
            : h("p", { className: "kosong" }, "Belum ada email."),
          h(
            "form",
            { onSubmit: add },
            h(
              "label",
              null,
              "Nama",
              h("input", {
                value: nama,
                maxLength: 60,
                autoComplete: "off",
                onChange: (e) => setNama(e.target.value),
              }),
            ),
            h(
              "label",
              null,
              "Email sekolah",
              h("input", {
                type: "email",
                placeholder: "nama@sekolahtinta.edu.my",
                required: true,
                value: email,
                autoComplete: "off",
                onChange: (e) => setEmail(e.target.value),
              }),
            ),
            h("button", { type: "submit", disabled: busy }, "Tambah"),
            h(
              "label",
              { className: "tik" },
              h("input", {
                type: "checkbox",
                checked: master,
                onChange: (e) => setMaster(e.target.checked),
              }),
              "Jadikan Admin Master: boleh buka Tetapan, tambah dan buang email",
            ),
          ),
        ),
      h(
        "p",
        { role: "status", className: note && note[1] ? "silap" : "" },
        busy ? "Sebentar..." : note ? note[0] : "",
      ),
    );
  };
  // The script in the Sheet is from before the emails: how to put in the new one
  const NewScript = () => {
    const [said, setSaid] = D.useState(""),
      kod = D.useRef("");
    D.useEffect(() => {
      fetch("apps-script/Kod.gs", { cache: "no-store" })
        .then((r) => (r.ok ? r.text() : ""))
        .then((t) => (kod.current = t))
        .catch(() => {});
    }, []);
    return h(
      "div",
      { className: "kod" },
      h("b", null, "Satu langkah lagi dalam Google Sheet"),
      h(
        "ol",
        null,
        h(
          "li",
          null,
          h(
            "button",
            {
              type: "button",
              onClick: async () => {
                try {
                  if (!kod.current) throw 0;
                  await navigator.clipboard.writeText(kod.current);
                  setSaid("Sudah disalin.");
                } catch {
                  setSaid("Tak dapat disalin. Cuba sekali lagi.");
                }
              },
            },
            "Salin kod baru",
          ),
          " ",
          h("span", { role: "status" }, said),
        ),
        h("li", null, "Buka Google Sheet duty. Tekan Extensions, kemudian Apps Script."),
        h("li", null, "Padam semua kod lama, tampal kod baru, kemudian tekan ikon simpan."),
        h("li", null, "Tekan Deploy, Manage deployments, ikon pensel, pilih New version, kemudian Deploy. Jangan pilih New deployment."),
        h("li", null, "Muat semula Google Sheet. Tekan menu Duty Master, Benarkan log masuk Google, kemudian Allow. Lepas itu buka semula halaman ini."),
      ),
    );
  };
  // ---- Admin: when Zuhur is, and how early the countdown starts ----
  const ZuhurCard = ({ settings, onChange }) => {
    const { date } = klNow(),
      own = +settings.zuhur_masa || 0,
      two = (n) => String(n).padStart(2, "0"),
      set = (k, v) => onChange({ ...settings, [k]: v });
    const pick = (label, on, fn) =>
      h(
        "label",
        { className: "tik" },
        h("input", {
          type: "radio",
          name: "zuhur",
          checked: on,
          onChange: fn,
        }),
        label,
      );
    return h(
      "section",
      { className: "dm-rule dm-zuhur md:col-span-2" },
      h("h3", null, "Waktu Zuhur"),
      h(ZuhurClock, { settings, date }),
      pick(
        `Ikut waktu solat Kuala Lumpur dan Selangor, berubah sendiri setiap hari (hari ini ${clock(zuhurByDate(date))})`,
        !own,
        () => set("zuhur_masa", ""),
      ),
      pick("Saya tetapkan sendiri", !!own, () =>
        set("zuhur_masa", String(own || zuhurByDate(date))),
      ),
      h(
        "div",
        { className: "mata" },
        own
          ? h(
              "label",
              null,
              "Masa Zuhur",
              h("input", {
                type: "time",
                required: true,
                value: `${two(Math.floor(own / 60))}:${two(own % 60)}`,
                onChange: (e) => {
                  const [a, b] = e.target.value.split(":").map(Number);
                  if (a * 60 + b) set("zuhur_masa", String(a * 60 + b));
                },
              }),
            )
          : null,
        h(
          "label",
          null,
          "Kiraan bermula",
          h(
            "select",
            {
              value: String(settings.zuhur_awal || 15),
              onChange: (e) => set("zuhur_awal", e.target.value),
            },
            ["5", "10", "15", "20", "30"].map((v) =>
              h("option", { key: v, value: v }, `${v} minit sebelum`),
            ),
          ),
        ),
      ),
      h("p", null, "Simpan dan terbitkan supaya semua cikgu nampak."),
    );
  };
  // ---- Admin: the numbers and rules used when duties are shared out ----
  const RulesCard = ({ settings, onChange }) => {
    const now = (k) => String(settings["peraturan_" + k] || RULES[k]),
      set = (k, v) => onChange({ ...settings, ["peraturan_" + k]: v });
    const num = (k, label) =>
      h(
        "label",
        null,
        label,
        h(
          "select",
          { value: now(k), onChange: (e) => set(k, e.target.value) },
          [...new Set(["0.5", "1", "1.5", "2", "2.5", "3", now(k)])]
            .sort((a, b) => a - b)
            .map((v) => h("option", { key: v, value: v }, v + " mata")),
        ),
      );
    const tick = (k, label) =>
      h(
        "label",
        { className: "tik" },
        h("input", {
          type: "checkbox",
          checked: now(k) === "ya",
          onChange: (e) => set(k, e.target.checked ? "ya" : "tidak"),
        }),
        label,
      );
    return h(
      "section",
      { className: "dm-rule md:col-span-2" },
      h("h3", null, "Peraturan duty"),
      h(
        "div",
        { className: "mata" },
        num("dismissal", "Dismissal"),
        num("khamis", "Dismissal Khamis"),
        num("lain", "Duty lain"),
      ),
      tick("lelaki", "Name Taker cikgu lelaki sahaja, termasuk pengganti"),
      tick(
        "campur",
        "Play Time Lower Level seorang lelaki dan seorang perempuan, jika boleh",
      ),
      h(
        "p",
        null,
        "Simpan dan terbitkan dahulu, kemudian tekan Susun Semua Duty kalau nak agih semula ikut mata baru. Password Admin Master ditukar dalam Google Sheet, menu Duty Master.",
      ),
    );
  };

  // ---- Admin: change the roster in three steps ----
  // ---- Jadual guru: upload the teachers' timetables, put the current duties in, hand them out ----
  // ---- Reading a file of timetables, and making it ready for the Sheet ----
  const readTable = async (file, teachers, rows) => {
    const people = callNames(teachers);
    let r;
    try {
      r = await J.read(file, (n) => whoIs(n, people).sure);
    } catch (x) {
      console.error(x);
      throw new Error(
        "Fail ini tidak dapat dibaca. Guna fail XML dari aSc, atau PDF jadual waktu guru.",
      );
    }
    if (!r.rows.length)
      throw new Error(
        r.scan
          ? "PDF ini ialah gambar atau hasil scan, jadi jadualnya tidak dapat dibaca. Guna fail XML atau PDF terus dari aSc."
          : "Tiada jadual guru dijumpai dalam fail ini. Setiap muka PDF perlu ada seorang guru, dengan hari di tepi dan waktu di atas.",
      );
    const { map, guess } = window.Nama.matchAll(
        [...new Set(r.names.concat(r.rows.map((q) => q.nama)))],
        teachers,
        Object.fromEntries(
          rows.map((q) => [q.nama, q.id]),
        ),
      ),
      check = Object.keys(map).filter((n) => !map[n] || guess.includes(n));
    const bells = {};
    r.rows.forEach((q) => {
      if (q.mula === null || q.tamat === null || q.mula === undefined)
        bells[q.waktu] = ["", ""];
    });
    return {
      ...r,
      map,
      check,
      guessed: guess,
      bells,
      file: file.name,
      whole:
        Object.keys(map).length * 2 >= new Set(rows.map((q) => q.nama)).size,
    };
  };
  // `ids`: { name in the file: id }; `data`: what the Sheet has now
  const packTable = async (draft, ids, data) => {
    const rows = (data && data.rows) || [];
    const send = draft.rows.map((q) => {
      const b = draft.bells[q.waktu],
        [a, z] = b ? b.map(J.mins) : [q.mula, q.tamat];
      return {
        ...q,
        id: ids[q.nama],
        mula: J.hhmm(a),
        tamat: J.hhmm(z),
      };
    });
    // the school's own pages are kept with it, to put the duties on
    let pages = {},
      bytes = draft.bytes;
    Object.entries(draft.pageOf || {}).forEach(([n, at]) => {
      if (ids[n]) pages[ids[n]] = at;
    });
    if (rows.length && !draft.whole) {
      // everyone who is not in this file keeps the timetable they have
      const fresh = new Set(send.map((q) => q.id || "n:" + q.nama));
      send.unshift(
        ...rows
          .filter((q) => !fresh.has(q.id || "n:" + q.nama))
          .map((q) => ({
            ...q,
            mula: J.hhmm(q.mula),
            tamat: J.hhmm(q.tamat),
          })),
      );
      if (data.file)
        ({ bytes, pages } = await J.join(data.file, bytes, pages, fresh));
    }
    if (bytes)
      send.push(
        ...(await J.pack(
          bytes,
          pages,
          J.addFail(
            data && data.file && data.file.fail,
            draft.file,
            Object.keys(draft.pageOf || {}).length,
            rows.length > 0 && !draft.whole,
          ),
        )),
      );
    send.push(...J.packNever((data && data.never) || []));
    if (data && data.semua) send.push(...J.packEvery(data.semua));
    return send;
  };
  // ---- Admin Master: change the duties after a new timetable, or by typing what should change ----
  const weeklyDuty = (s) =>
    !isSub(s) && s.categoryId !== "arrival" && !isExtra(s) && s.need !== 0;
  const arrangeOptions = (slots, teachers, rows, list) => ({
    slots: slots.filter(weeklyDuty),
    teachers,
    rows,
    // with the periods kept free for one teacher in Relief Class
    rules: [
      ...(list || []),
      ...J.blocksOf({}, guru && guru.never).map((b) => ({
        k: "off",
        who: b.who,
        p: [+b.waktu, +b.waktu],
        days: [b.hari],
      })),
    ],
    points,
    fixedIn,
    usual: { lelaki: rules.lelaki === "ya", campur: rules.campur === "ya" },
  });
  const putDuties = (slots, teachers, got) => {
    const out = slots.map((s) =>
        got[s.id] ? { ...s, teacherIds: got[s.id] } : s,
      ),
      n = (t) => out.filter((s) => counts(s) && s.teacherIds.includes(t.id));
    return {
      slots: out,
      teachers: teachers.map((t) => ({ ...t, dutyTotal: n(t).length })),
    };
  };
  // Typed things that are done once, in the order they were typed. Gives the slots and teachers to arrange from.
  const carryOut = (slots, teachers, acts) => {
    let l = slots,
      people = teachers;
    const force = [],
      bad = [],
      hit = (a) =>
        l.filter(
          (s) =>
            weeklyDuty(s) &&
            Susun.fits(a, s) &&
            (!a.t || ((t) => t && t[0] < a.t[1] && a.t[0] < t[1])(Susun.mins(s.time))),
        ),
      change = (s, f) => (l = l.map((q) => (q.id === s.id ? f(q) : q)));
    for (const a of acts) {
      if (a.k === "out") {
        people = people.filter((t) => t.id !== a.who);
        continue;
      }
      if (a.k === "noarr") {
        const no = exemptIn(l).filter((i) => i !== a.who);
        l = setExempt(l, a.back ? no : [...no, a.who]);
        continue;
      }
      const on = hit(a);
      if (!on.length) {
        bad.push([a, "tiada slot duty seperti ini"]);
        continue;
      }
      if (a.k === "need") on.forEach((s) => change(s, (q) => ({ ...q, need: a.n })));
      if (a.k === "unfix")
        on.forEach((s) =>
          change(s, (q) => setFixed(q, fixedIn(q).filter((i) => i !== a.who))),
        );
      if (a.k === "fix") {
        const two = DAYS.find((d) => on.filter((s) => s.day === d).length > 1);
        if (two) {
          bad.push([a, `ada lebih satu duty seperti ini pada ${HARI_BM[two]}. Tulis duty, tempat atau masanya`]);
          continue;
        }
        on.forEach((s) =>
          change(s, (q) => {
            const pin = fixedIn(q);
            if (pin.includes(a.who)) return q;
            const seats = q.need === undefined ? q.teacherIds.length : q.need;
            if (pin.length >= seats) {
              bad.push([a, `${HARI_BM[q.day]} sudah penuh dengan cikgu yang tetap di situ`]);
              return q;
            }
            const rest = q.teacherIds.filter((i) => i !== a.who && !pin.includes(i));
            return setFixed(
              { ...q, teacherIds: [...pin, a.who, ...rest].slice(0, seats) },
              [...pin, a.who],
            );
          }),
        );
      }
      if (a.k === "put") {
        const done = on.filter(
          (s) => s.teacherIds.includes(a.who) !== s.teacherIds.includes(a.with),
        );
        if (!done.length) bad.push([a, "tiada seorang pun daripada mereka ada duty itu"]);
        done.forEach((s) => {
          const out = s.teacherIds.includes(a.who) ? a.who : a.with;
          force.push({ id: s.id, out, into: out === a.who ? a.with : a.who });
        });
      }
    }
    return { slots: l, teachers: people, force, bad };
  };
  // Those who left are taken out everywhere; whoever is new joins the smallest Friday group of men or of women
  const settleStaff = (slots, teachers) => {
    const has = new Set(teachers.map((t) => t.id)),
      l = slots.map((s) => {
        const ids = s.teacherIds.filter((i) => has.has(i)),
          q = setFixed(s, fixedIn(s).filter((i) => has.has(i)));
        return {
          ...(has.has(standbyIn(q)) || !standbyIn(q) ? q : setStandby(q, "")),
          teacherIds: ids,
        };
      }),
      out = setExempt(l, exemptIn(l).filter((i) => has.has(i))),
      turns = out.filter(isTurn);
    teachers.forEach((t) => {
      const mine = turns.filter((s) => forMen(s) === isMan(t));
      if (!mine.length || mine.some((s) => s.teacherIds.includes(t.id))) return;
      const room = (s) => s.teacherIds.length - (s.need || 0),
        s = [...mine].sort((a, b) => room(a) - room(b))[0];
      s.teacherIds = [...s.teacherIds, t.id];
      s.need = Math.max(s.need || 0, s.teacherIds.length);
    });
    return out;
  };

  const ChangePanel = ({ slots, teachers, settings, cats, waiting, onDone }) => {
    const data = useGuru(),
      [table, setTable] = D.useState(null), // an upload that is not published yet
      [stay, setStay] = D.useState({}),
      [list, setList] = D.useState(() => Susun.parse(settings)),
      [acts, setActs] = D.useState([]),
      [text, setText] = D.useState(""),
      [asked, setAsked] = D.useState([]),
      [keep, setKeep] = D.useState(true),
      [busy, setBusy] = D.useState(""),
      [part, setPart] = D.useState(0),
      [note, setNote] = D.useState(null),
      [made, setMade] = D.useState(null),
      [late, setLate] = D.useState(null); // the timetable still to be saved after the duties went out
    const ref = D.useRef(null),
      off = !!busy,
      old = (data && data.rows) || [];
    const work = async (what, f) => {
      setBusy(what);
      setNote(null);
      try {
        await f();
      } catch (e) {
        console.error(e);
        setNote({ bad: true, text: e.message });
      } finally {
        setBusy("");
      }
    };
    D.useEffect(() => {
      document.body.classList.add("dm-ubah-on");
      if (!guru) work("load", guruLoad);
      return () => document.body.classList.remove("dm-ubah-on");
    }, []);
    D.useEffect(() => {
      if (made) ref.current.scrollIntoView({ block: "start", behavior: "smooth" });
    }, [made]);
    // anything that changes what is asked for makes the arrangement on screen out of date
    const edit = (f) => (v) => {
      setMade(null);
      setNote(null);
      f(v);
    };

    // ---- who is in the duty list once the new timetable counts ----
    const whole = !!table && table.whole,
      taken = new Set(table ? Object.values(table.map) : []),
      had = new Set(old.map((q) => q.who)),
      leaving = whole
        ? teachers.filter((t) => had.has(t.id) && !taken.has(t.id))
        : [],
      fresh = table ? table.fresh.filter((q) => !table.map[q.nama]) : [],
      joining = fresh.filter((q) => q.join),
      staff = [
        ...teachers.filter((t) => !leaving.includes(t) || stay[t.id]),
        ...joining.map((q) => ({
          id: q.id,
          name: q.name.trim(),
          role: isMan(q) ? "Sir" : "Teacher",
          arrivalCount: 0,
          arrivalCompleted: false,
          dutyTotal: 0,
        })),
      ],
      rows = !table
        ? old
        : (() => {
            const now = table.rows.map((q) => {
                const id =
                  table.map[q.nama] ||
                  (joining.find((p) => p.nama === q.nama) || {}).id ||
                  "";
                return { ...q, id, who: id || "n:" + q.nama };
              }),
              has = new Set(now.map((q) => q.who));
            return whole ? now : [...old.filter((q) => !has.has(q.who)), ...now];
          })(),
      names = Object.fromEntries([...teachers, ...staff].map((t) => [t.id, t.name])),
      doubled = staff
        .map((t) => t.name.toUpperCase().replace(/\s+/g, " "))
        .filter((n, i, a) => !n || /,/.test(n) || a.indexOf(n) !== i),
      twice = table
        ? Object.values(table.map).filter((v, i, a) => v && a.indexOf(v) !== i)
        : [];
    const pinned = {};
    slots.filter(weeklyDuty).forEach((s) =>
      fixedIn(s).forEach((i) => {
        const k = [i, s.categoryId, s.location, s.level].join("|");
        (pinned[k] = pinned[k] || { k: "fix", who: i, cat: s.categoryId, days: [], ...(s.categoryId === "dismissal" ? { place: s.location } : /upper/i.test(s.level) ? { level: "upper" } : /lower/i.test(s.level) ? { level: "lower" } : {}) }).days.push(s.day);
      }),
    );

    const upload = (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      work("read", async () => {
        if (!guru) await guruLoad();
        const r = await readTable(file, teachers, old);
        if (Object.keys(r.bells).length)
          throw new Error(
            "Fail ini tiada masa untuk setiap waktu. Muat naik dahulu di halaman Jadual guru dan isi masanya, kemudian buka semula halaman ini.",
          );
        // someone who was in the timetable before without duties stays that way, unless admin says so
        const plain = (n) => n.toLowerCase().replace(/^(teacher|cikgu)\s+/, "").trim(),
          known = new Set(old.filter((q) => !q.id).map((q) => plain(q.nama))),
          used = new Set(teachers.map((t) => t.name.toUpperCase())),
          stamp = Date.now();
        edit(setTable)({
          ...r,
          fresh: Object.keys(r.map).map((nama, n) => {
            const name = window.Nama.shortName(nama, used);
            if (!r.map[nama]) used.add(name.toUpperCase());
            return { nama, name, id: `g${stamp}-${n}`, join: !known.has(plain(nama)) && old.length > 0 };
          }),
        });
        setStay({});
      });
    };

    const put = () => {
      const say = [],
        add = [];
      let next = list;
      Susun.split(text).forEach((line) => {
        const r = Susun.read(line, {
          teachers: staff,
          slots: slots.filter((s) => !isSub(s)),
          load: (i) =>
            slots
              .filter((s) => counts(s) && s.teacherIds.includes(i))
              .reduce((n, s) => n + points(s), 0),
        });
        if (r.ask) return say.push([line, r.ask]);
        r.l.forEach((q) => {
          if (Susun.LASTING.includes(q.k)) next = Susun.add(next, q);
          else add.push(q);
        });
      });
      edit(setList)(next);
      if (add.length) setActs([...acts, ...add]);
      setAsked(say);
      setText(say.map(([l]) => l).join("\n"));
    };

    const wanted = () => {
      const people = new Set(staff.map((t) => t.id));
      return {
        rules: list.filter((r) => !r.who || people.has(r.who)),
        start: carryOut(settleStaff(slots, staff), staff, acts),
      };
    };
    const arrange = () =>
      work("susun", async () => {
        setMade(null);
        setPart(0);
        if (!rows.length)
          throw new Error("Jadual guru belum ada. Muat naik jadual dahulu.");
        const { rules: says, start } = wanted();
        if (start.bad.length)
          throw new Error(
            start.bad.map(([a, why]) => `${Susun.say(a, names)}: ${why}.`).join("\n"),
          );
        const left = says.filter((r) => !r.who || start.teachers.some((t) => t.id === r.who)),
          base = settleStaff(start.slots, start.teachers),
          r = await Susun.arrange({
            ...arrangeOptions(base, start.teachers, rows, left),
            keep,
            force: start.force,
            step: setPart,
          }),
          res = putDuties(base, start.teachers, r.got),
          plan = putRightWith(rows, left, roster.plan, res.slots, res.teachers);
        setMade({
          ...res,
          rules: left,
          rows,
          bad: r.bad,
          from: canon([roster.slots, roster.teachers]),
          diff: changesOf(
            { slots, teachers, settings },
            { ...res, settings, plan },
            cats,
          ),
          turns: Object.keys(plan).filter((d) => canon(roster.plan[d]) !== canon(plan[d])).length,
        });
      });
    const saveTable = async (t) => {
      const send = await packTable(t.draft, t.ids, t.data);
      guruSet(await call({ aksi: "simpanJadualGuru", token, rows: send }));
      setLate(null);
    };
    const send = async () => {
      if (
        !(await uiConfirm(
          `Terbitkan duty baru ini?\n\nSemua cikgu akan terus nampak.${table ? " Jadual guru yang baru disimpan sekali." : ""}${waiting ? "\n\nAda draf lain yang belum terbit dalam Susun duty. Draf itu akan diganti." : ""}${made.bad.length ? `\n\n${made.bad.length} perkara belum ikut peraturan.` : ""}`,
          null,
          "Terbitkan",
        ))
      )
        return;
      await work("terbit", async () => {
        accept(await call(), true);
        if (canon([roster.slots, roster.teachers]) !== made.from) {
          setMade(null);
          throw new Error(
            "Jadual duty baru sahaja diubah di tempat lain. Tekan Susun duty sekali lagi.",
          );
        }
        const at = new Date().toISOString(),
          set = { ...settings, susun_arahan: JSON.stringify(made.rules) },
          t = table && {
            draft: table,
            data,
            ids: Object.fromEntries(
              Object.keys(table.map).map((n) => [
                n,
                table.map[n] || (joining.find((q) => q.nama === n) || {}).id || "",
              ]),
            ),
          };
        await publish({
          teachers: made.teachers,
          slots: made.slots,
          settings: set,
          publishedAt: at,
          rows: made.rows,
          rules: made.rules,
          friday: true,
        });
        onDone({ teachers: roster.teachers, slots: roster.slots, settings: set, at });
        setList(made.rules);
        setActs([]);
        setMade(null);
        setTable(null);
        if (t) {
          // the Sheet knows the new teachers only now, so the timetable goes second
          setLate(t);
          try {
            await saveTable(t);
          } catch (e) {
            throw new Error(
              `Duty sudah terbit, tetapi jadual guru yang baru belum disimpan: ${e.message} Tekan "Simpan jadual semula" di bawah.`,
            );
          }
        }
        setNote({
          text: `Duty baru sudah terbit${t ? ", dan jadual guru yang baru sudah disimpan" : ""}.`,
        });
      });
    };

    const button = (label, fn, cls, dis) =>
      h("button", { type: "button", className: cls, disabled: off || dis, onClick: fn }, label);
    const said = (l, drop) =>
      h(
        "ul",
        { className: "kata" },
        l.map((r, n) =>
          h(
            "li",
            { key: n },
            h("span", null, Susun.say(r, names)),
            h(
              "button",
              {
                type: "button",
                disabled: off,
                "aria-label": `Buang: ${Susun.say(r, names)}`,
                onClick: () => drop(r),
              },
              "Buang",
            ),
          ),
        ),
      );
    const g = Susun.limits(list),
      pins = Object.values(pinned),
      people = made
        ? made.teachers
            .map((t) => {
              const sum = (l) =>
                l
                  .filter((s) => counts(s) && s.teacherIds.includes(t.id))
                  .reduce((n, s) => n + points(s), 0);
              return {
                t,
                was: teachers.some((q) => q.id === t.id) ? sum(slots) : null,
                now: sum(made.slots),
                week: made.rows.filter((q) => q.who === t.id).length,
              };
            })
            .sort((a, b) => b.now - a.now || a.t.name.localeCompare(b.t.name))
        : [];
    return h(
      "section",
      { className: "dm-ganti dm-jadual dm-ubah", "aria-labelledby": "dm-ubah-t" },
      h("h3", { id: "dm-ubah-t" }, "Ubah duty"),
      h(
        "p",
        { className: "lead" },
        "Muat naik jadual baru, atau taip apa yang nak diubah. Sistem susun duty ikut semua peraturan di bawah. Cikgu tidak nampak apa-apa sehingga Terbitkan ditekan.",
      ),
      note &&
        h("div", { className: "note " + (note.bad ? "warn" : "ok"), role: "status" },
          note.text.split("\n").map((l, n) => h("p", { key: n }, l)),
        ),
      late && button("Simpan jadual semula", () => work("save", async () => {
        await saveTable(late);
        setNote({ text: "Jadual guru yang baru sudah disimpan." });
      }), "go"),

      h("h4", { className: "sub" }, "1. Jadual guru"),
      h(
        "p",
        { className: "kecil" },
        busy === "load"
          ? "Memuatkan jadual..."
          : table
            ? `${table.file}: ${Object.keys(table.map).length} cikgu dibaca.`
            : old.length
              ? `Guna jadual yang ada sekarang (${had.size} cikgu). Muat naik hanya kalau jadual berubah.`
              : "Jadual guru belum ada. Muat naik dahulu.",
      ),
      h(
        "label",
        { className: "pdf" + (off ? " on" : "") },
        h("input", {
          type: "file",
          accept: ".xml,.pdf,text/xml,application/pdf",
          disabled: off,
          onChange: upload,
        }),
        busy === "read" ? "Membaca jadual..." : table ? "Tukar fail" : "Muat naik jadual baru (PDF atau XML)",
      ),
      table &&
        h(
          D.Fragment,
          null,
          table.missed && table.missed.length > 0 &&
            h("p", { className: "note warn" }, `Muka ${table.missed.join(", ")} dalam PDF tidak dapat dibaca.`),
          table.guess &&
            h("p", { className: "note warn" }, "Garisan petak tidak jelas dalam PDF ini, jadi kelas dua waktu mungkin terbaca satu waktu."),
          h(
            "fieldset",
            { className: "cara" },
            h("legend", null, "Fail ini untuk"),
            [
              [true, "Semua cikgu. Yang tiada dalam fail ini dikira sudah tiada."],
              [false, "Cikgu dalam fail ini sahaja. Jadual cikgu lain kekal."],
            ].map(([v, t]) =>
              h(
                "label",
                { key: String(v) },
                h("input", {
                  type: "radio",
                  name: "dm-ubah-cara",
                  checked: !!table.whole === v,
                  disabled: off,
                  onChange: () => edit(setTable)({ ...table, whole: v }),
                }),
                t,
              ),
            ),
          ),
          table.check.filter((n) => table.map[n] || table.guessed.includes(n)).length > 0 &&
            h(
              D.Fragment,
              null,
              h("h4", { className: "sub" }, "Pastikan nama ini"),
              table.check
                .filter((n) => table.map[n] || table.guessed.includes(n))
                .map((n) =>
                  h(
                    "label",
                    { key: n, className: "duty" },
                    h("b", null, n),
                    h(
                      "select",
                      {
                        value: table.map[n],
                        disabled: off,
                        onChange: (e) =>
                          edit(setTable)({ ...table, map: { ...table.map, [n]: e.target.value } }),
                      },
                      h("option", { value: "" }, "Bukan sesiapa dalam senarai duty"),
                      teachers.map((t) => h("option", { key: t.id, value: t.id }, t.name)),
                    ),
                  ),
                ),
            ),
          twice.length > 0 &&
            h("p", { className: "note warn" }, `Dipilih dua kali: ${[...new Set(twice)].map((i) => names[i]).join(", ")}.`),
          fresh.length > 0 &&
            h(
              "details",
              { className: "baru", open: joining.length > 0 },
              h("summary", null, `Tiada dalam senarai duty (${fresh.length}), ${joining.length} akan diberi duty`),
              h("p", { className: "kecil" }, "Betulkan nama pendek kalau perlu. Lelaki mesti bermula dengan SIR atau Ust, sebab Name Taker lelaki sahaja."),
              fresh.map((q) => {
                const set = (v) =>
                  edit(setTable)({
                    ...table,
                    fresh: table.fresh.map((p) => (p.nama === q.nama ? { ...p, ...v } : p)),
                  });
                return h(
                  "div",
                  { key: q.nama, className: "orang" },
                  h(
                    "label",
                    null,
                    q.nama,
                    h(
                      "select",
                      {
                        value: q.join ? "baru" : "",
                        disabled: off,
                        onChange: (e) => {
                          const v = e.target.value;
                          if (v === "" || v === "baru") set({ join: !!v });
                          else
                            edit(setTable)({
                              ...table,
                              map: { ...table.map, [q.nama]: v },
                              guessed: [...table.guessed, q.nama],
                              check: [...new Set([...table.check, q.nama])],
                            });
                        },
                      },
                      h("option", { value: "" }, "Tiada duty"),
                      h("option", { value: "baru" }, "Cikgu baru, beri duty"),
                      teachers
                        .filter((t) => !taken.has(t.id))
                        .map((t) => h("option", { key: t.id, value: t.id }, `Ini ${t.name}`)),
                    ),
                  ),
                  q.join &&
                    h("input", {
                      type: "text",
                      value: q.name,
                      disabled: off,
                      "aria-label": `Nama pendek untuk ${q.nama}`,
                      onChange: (e) => set({ name: e.target.value }),
                    }),
                );
              }),
            ),
          leaving.length > 0 &&
            h(
              D.Fragment,
              null,
              h("h4", { className: "sub" }, `Tiada dalam jadual baru (${leaving.length})`),
              h("p", { className: "kecil" }, "Mereka dibuang daripada Duty Master. Tanda kalau masih ada."),
              leaving.map((t) =>
                h(
                  "label",
                  { key: t.id, className: "tik" },
                  h("input", {
                    type: "checkbox",
                    checked: !!stay[t.id],
                    disabled: off,
                    onChange: (e) => edit(setStay)({ ...stay, [t.id]: e.target.checked }),
                  }),
                  h("span", null, t.name),
                ),
              ),
            ),
          doubled.length > 0 &&
            h("p", { className: "note warn" }, `Nama kosong, ada koma atau sama: ${[...new Set(doubled)].join("; ") || "-"}.`),
          button("Batal, guna jadual lama", () => edit(setTable)(null), "alt wide"),
        ),

      h("h4", { className: "sub" }, "2. Apa yang nak diubah"),
      h(
        "label",
        null,
        "Satu perkara setiap baris. Boleh dibiarkan kosong.",
        h("textarea", {
          rows: 4,
          value: text,
          disabled: off,
          placeholder:
            "TC ... jangan duty Rabu\nSIR ... paling banyak 3 duty\nTukar SIR ... dengan TC ... Isnin Lunch\nDismissal Year 1 dua orang",
          onChange: (e) => setText(e.target.value),
        }),
      ),
      asked.length > 0 &&
        h(
          "div",
          { className: "note warn", role: "status" },
          asked.map(([l, why], n) => h("p", { key: n }, `"${l}": ${why}`)),
        ),
      button("Tambah", put, "alt wide", !text.trim()),
      acts.length > 0 &&
        h(D.Fragment, null, h("h4", { className: "sub" }, "Akan dibuat kali ini"), said(acts, (r) => edit(setActs)(acts.filter((q) => q !== r)))),
      h("h4", { className: "sub" }, "Peraturan yang sentiasa dipakai"),
      h(
        "p",
        { className: "kecil" },
        `Lebih ${g.full} waktu mengajar sehari, tiada duty. Beban ${g.loadMin} hingga ${g.loadMax} seorang, paling banyak ${g.duties} duty. ${g.week} waktu seminggu ke atas dapat kurang. Dismissal dikira ${rules.dismissal}, duty lain ${rules.lain}. Tidak bertembung dengan kelas.${rules.lelaki === "ya" ? " Name Taker lelaki sahaja, sekali seminggu." : ""}`,
      ),
      said(list, (r) => edit(setList)(list.filter((q) => q !== r))),
      pins.length > 0 &&
        said(
          pins.filter((p) => !acts.some((a) => a.k === "unfix" && a.who === p.who && a.cat === p.cat)),
          (p) => edit(setActs)([...acts, { ...p, k: "unfix" }]),
        ),

      h("h4", { className: "sub" }, "3. Susun"),
      h(
        "fieldset",
        { className: "cara" },
        h("legend", null, "Cara menyusun"),
        [
          [true, "Ubah yang perlu sahaja. Duty lain kekal."],
          [false, "Susun semula semua dari awal."],
        ].map(([v, t]) =>
          h(
            "label",
            { key: String(v) },
            h("input", {
              type: "radio",
              name: "dm-ubah-susun",
              checked: keep === v,
              disabled: off,
              onChange: () => edit(setKeep)(v),
            }),
            t,
          ),
        ),
      ),
      button(
        busy === "susun" ? `Menyusun... ${Math.round(part * 100)}%` : made ? "Susun sekali lagi" : "Susun duty",
        arrange,
        "go",
        !data || !!text.trim() || doubled.length > 0 || twice.length > 0,
      ),
      text.trim() && h("p", { className: "kecil" }, "Tekan Tambah dahulu, atau kosongkan kotak di atas."),

      h(
        "div",
        { ref, className: "hasil" },
        made &&
          h(
            D.Fragment,
            null,
            h("h4", { className: "sub" }, "4. Semak dan terbitkan"),
            made.bad.length
              ? h(
                  "div",
                  { className: "note warn" },
                  h("p", null, `${made.bad.length} perkara tidak dapat ikut peraturan:`),
                  made.bad.slice(0, 20).map(([w, why], n) => h("p", { key: n }, `${w}: ${why}`)),
                )
              : h("p", { className: "note ok" }, "Semua peraturan dipatuhi. Tiada duty bertembung dengan kelas."),
            made.diff.length === 0 && h("p", { className: "note" }, "Tiada perubahan pada duty."),
            made.diff.map(([t, l]) =>
              h(
                "details",
                { key: t, open: l.length < 25, className: "baru" },
                h("summary", null, `${t} (${l.length})`),
                l.map(([a, b], n) => h("p", { key: n }, h("b", null, a), " ", b)),
              ),
            ),
            made.turns > 0 &&
              h("p", { className: "kecil" }, `Giliran Arrival: ${made.turns} hari bertukar nama, ikut hari duty yang baru.`),
            h(
              "details",
              { className: "baru" },
              h("summary", null, "Beban setiap cikgu"),
              h(
                "table",
                null,
                h("thead", null, h("tr", null, ["Cikgu", "Credit hour", "Dahulu", "Baru"].map((x) => h("th", { key: x, scope: "col" }, x)))),
                h(
                  "tbody",
                  null,
                  people.map((q) =>
                    h(
                      "tr",
                      { key: q.t.id, className: q.was !== q.now ? "beza" : "" },
                      h("th", { scope: "row" }, q.t.name),
                      h("td", null, q.week || "-"),
                      h("td", null, q.was === null ? "baru" : q.was),
                      h("td", null, q.now),
                    ),
                  ),
                ),
              ),
            ),
            button(busy === "terbit" ? "Menerbitkan..." : "Terbitkan", send, "go"),
            button("Buang susunan ini", () => setMade(null), "alt wide"),
          ),
      ),
    );
  };

  const TimetablePanel = ({ slots, teachers, now, on: open }) => {
    const [draft, setDraft] = D.useState(null), // an upload that is not saved yet
      [busy, setBusy] = D.useState(""),
      [note, setNote] = D.useState(null),
      [see, setSee] = D.useState(null),
      [find, setFind] = D.useState("");
    const data = useGuru(),
      ref = D.useRef(null);
    // while the list is open and in view, the floating draft buttons would only cover it
    D.useEffect(() => {
      const o = new IntersectionObserver(([e]) =>
        document.body.classList.toggle(
          "dm-jadual-on",
          open && e.isIntersecting,
        ),
      );
      o.observe(ref.current);
      return () => {
        o.disconnect();
        document.body.classList.remove("dm-jadual-on");
      };
    }, [open]);
    const fail = (e) =>
      setNote({
        bad: true,
        old: /Permintaan tidak dikenali/.test(e.message),
        text: e.message,
      });
    const work = async (what, f) => {
      setBusy(what);
      setNote(null);
      try {
        await f();
      } catch (e) {
        fail(e);
      } finally {
        setBusy("");
      }
    };
    const load = () => work("load", guruLoad);
    D.useEffect(() => {
      if (open && !data) load();
    }, [open]);
    const rows = (data && data.rows) || [],
      name = (i) => (teachers.find((t) => t.id === i) || {}).name;
    const today = now.date.split("-").reverse().map(Number).join("/");

    const upload = (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      work("read", async () => {
        setDraft(await readTable(file, teachers, rows));
      });
    };
    const noBell = draft ? Object.keys(draft.bells) : [];
    const twice = draft
      ? Object.values(draft.map).filter((v, i, a) => v && a.indexOf(v) !== i)
      : [];
    // a file with only some of the teachers can be added to the timetables already here
    const some = draft && rows.length > 0,
      adding = some && !draft.whole;
    const ready =
      draft &&
      !twice.length &&
      noBell.every((w) => {
        const [a, b] = draft.bells[w].map(J.mins);
        return a !== null && b > a;
      });
    const save = () =>
      work("save", async () => {
        const send = await packTable(draft, draft.map, data);
        guruSet(await call({ aksi: "simpanJadualGuru", token, rows: send }));
        setDraft(null);
        setNote({
          text: "Jadual guru sudah disimpan. Duty semasa sudah dimasukkan ke dalam jadual setiap cikgu.",
        });
      });

    // Where each teacher stands: what they hold now against what they were last given
    const list = !data
      ? []
      : teachers.map((t) => {
          const rec = J.recordOf(t.id, slots, rows, data.semua),
            mail = data.email[t.id] || {};
          let old = null;
          try {
            old = JSON.parse(mail.rekod);
          } catch {}
          const add = old ? rec.d.filter((x) => !old.d.includes(x)) : [],
            gone = old ? old.d.filter((x) => !rec.d.includes(x)) : [];
          return {
            t,
            rec,
            mail,
            add,
            gone,
            state: !old
              ? "new"
              : add.length || gone.length || old.j !== rec.j
                ? "changed"
                : "same",
            lessons: rows.some((q) => q.id === t.id),
            bad: J.clashes(J.lessonsOf(t.id, rows), J.dutiesOf(t.id, slots)),
          };
        });
    const changed = list.filter((q) => q.state === "changed"),
      fresh = list.filter((q) => q.state === "new"),
      rank = { changed: 0, new: 1, same: 2 },
      shown = list
        .filter((q) => q.t.name.toLowerCase().includes(find.toLowerCase()))
        .sort((a, b) => rank[a.state] - rank[b.state]);
    const opt = {
      slots,
      rows,
      date: today,
      file: data && data.file,
      semua: data && data.semua,
    };
    const fileOf = (t) => `Jadual ${t.name.replace(/[^\w ()-]/g, "")}.pdf`;
    // the number of this copy, asked from the Sheet so that two devices do not give the same one
    const version = async () =>
      J.nextVersion(
        (await call({ aksi: "tandaDiberi", token, rekod: {} })).email,
        rows,
      );
    const mark = async (people, how, ver) => {
      const before = Object.fromEntries(
        people.map((q) => [
          q.t.id,
          q.mail.rekod
            ? { rekod: q.mail.rekod, diberi: q.mail.diberi, cara: q.mail.cara }
            : null,
        ]),
      );
      const r = await call({
        aksi: "tandaDiberi",
        token,
        cara: how,
        rekod: Object.fromEntries(
          people.map((q) => [
            q.t.id,
            { rekod: JSON.stringify({ ...q.rec, v: ver.v, f: ver.f }) },
          ]),
        ),
      });
      guruSet(r);
      return before;
    };
    const download = (people, file) =>
      work("pdf", async () => {
        const ver = await version(),
          bytes = await J.makePdf(
            people.map((q) => q.t),
            { ...opt, versi: ver.name },
          ),
          a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([bytes], { type: "application/pdf" }),
        );
        a.download = file.replace(/\.pdf$/, ` ${ver.name}.pdf`);
        // numbered first: a file without its number in the Sheet would have a twin
        const before = await mark(people, "Muat turun", ver);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        setNote({
          text: `${people.length === 1 ? people[0].t.name : people.length + " jadual"} sudah dimuat turun (${ver.name}) dan ditanda sudah diberi.`,
          undo: before,
        });
      });
    const undo = (before) =>
      work("undo", async () => {
        const r = await call({ aksi: "tandaDiberi", token, rekod: before });
        guruSet(r);
        setNote({ text: "Tanda sudah diberi dibatalkan." });
      });
    const email = async (people) => {
      const to = people.filter((q) => q.mail.ada),
        no = people.filter((q) => !q.mail.ada);
      if (!to.length)
        return void setNote({
          bad: true,
          text: 'Belum ada alamat email. Isi dalam Google Sheet, tab "Email Guru", kemudian tekan Muat semula.',
        });
      if (
        !(await uiConfirm(
          `Hantar jadual kepada ${to.length === 1 ? to[0].t.name : to.length + " cikgu"} melalui email?` +
            (no.length
              ? `\n\nTiada email, tidak dihantar: ${no.map((q) => q.t.name).join(", ")}.`
              : ""),
        ))
      )
        return;
      await work("mail", async () => {
        const bad = [],
          ver = await version();
        let sent = 0;
        for (const q of to) {
          setBusy(
            `Menghantar ${sent + bad.length + 1} daripada ${to.length}...`,
          );
          try {
            const r = await call({
              aksi: "hantarJadual",
              token,
              id: q.t.id,
              fail: fileOf(q.t),
              rekod: JSON.stringify({ ...q.rec, v: ver.v, f: ver.f }),
              pdf: J.base64(
                await J.makePdf([q.t], { ...opt, versi: ver.name }),
              ),
              teks: [
                `Salam ${q.t.name},`,
                "",
                "Bersama ini jadual waktu cikgu yang sudah ada duty terkini.",
                "",
                ...(q.rec.d.length
                  ? ["Duty seminggu:", ...q.rec.d.map((x) => "- " + x)]
                  : ["Tiada duty minggu ini."]),
                "",
                "Terima kasih.",
              ].join("\n"),
            });
            sent++;
            guruSet(r);
          } catch (e) {
            bad.push([q.t.name, e.message]);
            // nothing further can go out once the session or the daily limit has ended
            if (/Sesi admin|Had email|tidak dikenali|dihubungi/.test(e.message))
              break;
          }
        }
        setNote({
          bad: bad.length > 0,
          old: bad.some((b) => /tidak dikenali/.test(b[1])),
          text:
            `${sent} daripada ${to.length} email sudah dihantar.` +
            (bad.length
              ? " Tidak berjaya: " +
                bad.map((b) => `${b[0]} (${b[1]})`).join("; ")
              : ""),
        });
      });
    };
    const off = !!busy;
    const button = (label, fn, cls, dis) =>
      h(
        "button",
        { type: "button", className: cls, disabled: off || dis, onClick: fn },
        label,
      );
    const picker = (label) =>
      h(
        "label",
        { className: "pdf" + (off ? " on" : "") },
        h("input", {
          type: "file",
          accept: ".xml,.pdf,text/xml,application/pdf",
          disabled: off,
          onChange: upload,
        }),
        busy === "read" ? "Membaca jadual..." : label,
      );
    const duty = (l) => l.join("; ");
    return h(
      "section",
      {
        className: "dm-ganti dm-jadual",
        "aria-labelledby": "dm-jadual-t",
        ref,
      },
      h(
        "div",
        { className: "head" },
        h("h3", { id: "dm-jadual-t" }, "Jadual guru"),
      ),
      h(
        "p",
        { className: "lead" },
        "Muat naik jadual waktu semua cikgu. Sistem masukkan duty semasa ke dalam jadual masing-masing, sedia untuk dicetak atau diemail.",
      ),
      open &&
        h(
          D.Fragment,
          null,
          busy === "load" &&
            h("p", { className: "note", role: "status" }, "Memuatkan..."),
          note &&
            h(
              "div",
              {
                className: "note " + (note.bad ? "warn" : "ok"),
                role: "status",
              },
              note.old
                ? h(
                    D.Fragment,
                    null,
                    h(
                      "p",
                      null,
                      "Kod dalam Google Sheet perlu dikemas kini dahulu, sekali sahaja.",
                    ),
                    h(
                      "p",
                      null,
                      "Buka Google Sheet, Extensions, Apps Script. Tampal Kod.gs yang baru, Save, kemudian Deploy, Manage deployments, Edit, New version.",
                    ),
                  )
                : h("p", null, note.text),
              note.undo &&
                h(
                  "p",
                  null,
                  button(
                    "Belum beri, batalkan tanda",
                    () => undo(note.undo),
                    "alt",
                  ),
                ),
            ),
          !draft &&
            data &&
            picker(
              rows.length
                ? "Tambah atau ganti jadual (XML atau PDF)"
                : "Muat naik jadual guru (XML atau PDF)",
            ),
          !data && !off && button("Cuba semula", load, "alt"),

          draft &&
            h(
              "div",
              { className: "draft" },
              h(
                "div",
                { className: "note" },
                h(
                  "p",
                  null,
                  `${Object.keys(draft.map).length} jadual dibaca, ${Object.values(draft.map).filter(Boolean).length} dipadankan dengan senarai duty.`,
                ),
                draft.missed &&
                  draft.missed.length > 0 &&
                  h(
                    "p",
                    null,
                    `Muka ${draft.missed.join(", ")} dalam PDF tidak dapat dibaca.`,
                  ),
                draft.guess &&
                  h(
                    "p",
                    null,
                    "Garisan petak tidak jelas dalam PDF ini, jadi kelas dua waktu mungkin terbaca satu waktu. Semak jadual selepas simpan, atau guna fail XML.",
                  ),
              ),
              noBell.length > 0 &&
                h(
                  D.Fragment,
                  null,
                  h(
                    "h4",
                    { className: "sub" },
                    "Fail ini tiada masa. Isi masa setiap waktu.",
                  ),
                  noBell.map((w) =>
                    h(
                      "div",
                      { key: w, className: "bell" },
                      h("b", null, "Waktu " + w),
                      [0, 1].map((k) =>
                        h("input", {
                          key: k,
                          type: "time",
                          "aria-label": `Waktu ${w} ${k ? "tamat" : "mula"}`,
                          value: draft.bells[w][k],
                          onChange: (e) => {
                            const v = [...draft.bells[w]];
                            v[k] = e.target.value;
                            setDraft({
                              ...draft,
                              bells: { ...draft.bells, [w]: v },
                            });
                          },
                        }),
                      ),
                    ),
                  ),
                ),
              draft.check.length > 0 &&
                h(
                  D.Fragment,
                  null,
                  h(
                    "h4",
                    { className: "sub" },
                    `Pastikan ${draft.check.length} nama ini`,
                  ),
                  draft.check.map((n) =>
                    h(
                      "label",
                      { key: n, className: "duty" },
                      h("b", null, n),
                      h(
                        "select",
                        {
                          value: draft.map[n],
                          onChange: (e) =>
                            setDraft({
                              ...draft,
                              map: { ...draft.map, [n]: e.target.value },
                            }),
                        },
                        h("option", { value: "" }, "Tiada dalam senarai duty"),
                        teachers.map((t) =>
                          h("option", { key: t.id, value: t.id }, t.name),
                        ),
                      ),
                    ),
                  ),
                ),
              twice.length > 0 &&
                h(
                  "p",
                  { className: "note warn" },
                  `Dipilih dua kali: ${[...new Set(twice)].map(name).join(", ")}.`,
                ),
              some &&
                h(
                  "fieldset",
                  { className: "cara" },
                  h("legend", null, "Fail ini untuk"),
                  [
                    [
                      false,
                      "Tambah atau ganti cikgu dalam fail ini sahaja. Jadual cikgu lain kekal.",
                    ],
                    [true, "Ganti semua jadual yang ada."],
                  ].map(([v, t]) =>
                    h(
                      "label",
                      { key: String(v) },
                      h("input", {
                        type: "radio",
                        name: "dm-cara",
                        checked: !!draft.whole === v,
                        onChange: () => setDraft({ ...draft, whole: v }),
                      }),
                      t,
                    ),
                  ),
                ),
              button(
                busy === "save" ? "Menyimpan..." : "Simpan jadual guru",
                save,
                "go",
                !ready,
              ),
              button("Batal", () => setDraft(null), "alt wide"),
            ),

          !draft &&
            data &&
            h(
              D.Fragment,
              null,
              rows.length === 0 &&
                h(
                  "p",
                  { className: "note" },
                  "Jadual waktu belum dimuat naik. Buat masa ini, muat turun hanya mengandungi duty.",
                ),
              h(
                "div",
                { className: "bulk" },
                h(
                  "div",
                  null,
                  h("b", null, `Terjejas (${changed.length})`),
                  h(
                    "span",
                    null,
                    changed.length
                      ? "Duty atau jadual sudah berubah sejak kali terakhir diberi."
                      : "Tiada perubahan. Tidak perlu cetak semula.",
                  ),
                  h(
                    "div",
                    { className: "act" },
                    button(
                      "Muat turun",
                      () => download(changed, "Jadual guru yang berubah.pdf"),
                      "pri",
                      !changed.length,
                    ),
                    button(
                      "Email",
                      () => email(changed),
                      "alt",
                      !changed.length,
                    ),
                  ),
                ),
                h(
                  "div",
                  null,
                  h("b", null, `Semua cikgu (${list.length})`),
                  h(
                    "span",
                    null,
                    fresh.length
                      ? `${fresh.length} cikgu belum pernah diberi jadual.`
                      : "Semua cikgu sudah pernah diberi jadual.",
                  ),
                  h(
                    "div",
                    { className: "act" },
                    button(
                      "Muat turun",
                      () => download(list, "Jadual semua guru.pdf"),
                      "pri",
                    ),
                    button("Email", () => email(list), "alt"),
                  ),
                ),
              ),
              off &&
                /^(pdf|undo|Menghantar)/.test(busy) &&
                h(
                  "p",
                  { className: "note", role: "status" },
                  /^M/.test(busy) ? busy : "Sebentar...",
                ),
              h(
                "div",
                { className: "tools" },
                h("input", {
                  type: "search",
                  placeholder: "Cari nama cikgu",
                  "aria-label": "Cari nama cikgu",
                  value: find,
                  onChange: (e) => setFind(e.target.value),
                }),
                button("Muat semula", load, "alt"),
              ),
              h(
                "div",
                { className: "list" },
                shown.map((q) =>
                  h(
                    "div",
                    { key: q.t.id, className: "item" },
                    h(
                      "div",
                      null,
                      h(
                        "b",
                        null,
                        q.t.name,
                        " ",
                        h(
                          "i",
                          { className: q.state },
                          {
                            new: "Belum diberi",
                            changed: "Berubah",
                            same: "Terkini",
                          }[q.state],
                        ),
                      ),
                      q.add.length > 0 &&
                        h("span", null, "Duty baru: " + duty(q.add)),
                      q.gone.length > 0 &&
                        h("span", null, "Dibuang: " + duty(q.gone)),
                      q.state === "changed" &&
                        !q.add.length &&
                        !q.gone.length &&
                        h("span", null, "Jadual waktu berubah"),
                      q.bad.length > 0 &&
                        h(
                          "span",
                          { className: "clash" },
                          "Duty sama waktu dengan kelas: " +
                            q.bad
                              .map(
                                ([d, l]) =>
                                  `${HARI_BM[d.hari]} ${d.jenis} dengan ${[l.subjek, l.kelas].filter(Boolean).join(" ")}`,
                              )
                              .join("; "),
                        ),
                      rows.length > 0 &&
                        !q.lessons &&
                        h("span", null, "Tiada jadual waktu dalam fail"),
                      q.mail.diberi &&
                        h(
                          "span",
                          null,
                          `${q.mail.cara || "Diberi"}: ${q.mail.diberi}`,
                        ),
                      !q.mail.ada && h("span", null, "Tiada email"),
                    ),
                    h(
                      "div",
                      { className: "act" },
                      button("Lihat", () => setSee(q), "alt"),
                      button(
                        "Muat turun",
                        () => download([q], fileOf(q.t)),
                        "alt",
                      ),
                      button("Email", () => email([q]), "alt", !q.mail.ada),
                    ),
                  ),
                ),
              ),
            ),
        ),
      see &&
        h(
          "dialog",
          {
            className: "dm-lihat",
            "aria-label": "Jadual " + see.t.name,
            ref: (e) => e && !e.open && e.showModal(),
            onClose: () => setSee(null),
          },
          h(
            "div",
            { className: "scroll" },
            h(J.Preview, { h, D, person: see.t, data: opt }),
          ),
          h(
            "div",
            { className: "act" },
            h(
              "button",
              { type: "button", onClick: () => setSee(null) },
              "Tutup",
            ),
          ),
        ),
    );
  };

  const DraftPanel = ({
    changed,
    unsaved,
    busy,
    saved,
    published,
    onArrange,
    onFill,
    onPreview,
    onPublish,
    onSave,
    onDiscard,
    I,
  }) => {
    const ref = D.useRef(null);
    D.useEffect(() => {
      document.body.classList.add("dm-panel-on");
      const o = new IntersectionObserver(
        ([e]) =>
          document.body.classList.toggle("dm-panel-on", e.isIntersecting),
        { rootMargin: "0px 0px -120px 0px" },
      );
      o.observe(ref.current);
      return () => {
        o.disconnect();
        document.body.classList.remove("dm-panel-on");
      };
    }, []);
    const step = (n, title, text, label, Icon, fn, cls, more) =>
      h(
        "li",
        { key: n },
        h("div", { className: "t" }, h("i", null, n), h("h4", null, title)),
        h("p", null, text),
        h(
          "button",
          { type: "button", className: cls || "", disabled: busy, onClick: fn },
          h(Icon, { size: 16 }),
          label,
        ),
        more,
      );
    return h(
      "section",
      { className: "dm-panel" },
      h(
        "div",
        { className: "top" },
        h("h3", null, "Tukar jadual duty"),
        h(
          "p",
          { className: changed ? "st warn" : "st ok", role: "status" },
          changed
            ? unsaved
              ? "Ada perubahan yang belum disimpan. Cikgu lain belum nampak."
              : "Draf sudah disimpan. Cikgu lain belum nampak."
            : "Tiada perubahan. Ini jadual yang cikgu nampak sekarang.",
        ),
      ),
      h(
        "ol",
        { ref },
        step(
          1,
          "Susun",
          "Sistem bahagikan semua duty dengan adil. Nak ubah sendiri? Terus tukar nama di bawah.",
          "Susun Semua Duty",
          I.arrange,
          onArrange,
          "",
          h(
            "button",
            {
              type: "button",
              className: "two",
              disabled: busy,
              onClick: onFill,
            },
            "Isi yang lompong sahaja",
          ),
        ),
        step(
          2,
          "Semak",
          "Tengok jadual baru macam cikgu akan nampak. Hanya admin boleh lihat.",
          "Pratonton Draf",
          I.eye,
          onPreview,
        ),
        step(
          3,
          "Terbit",
          "Jadual baru menggantikan yang lama, dan semua cikgu terus nampak.",
          "Terbitkan Jadual",
          I.send,
          onPublish,
          "go",
        ),
      ),
      h(
        "div",
        { className: "foot" },
        h(
          "button",
          { type: "button", disabled: busy || !unsaved, onClick: onSave },
          h(I.save, { size: 15 }),
          unsaved ? "Simpan Draf" : "Draf sudah disimpan",
        ),
        changed &&
          h(
            "button",
            {
              type: "button",
              className: "del",
              disabled: busy,
              onClick: onDiscard,
            },
            h(I.undo, { size: 15 }),
            "Buang perubahan",
          ),
        h("span", null, `Kali terakhir terbit: ${published}`),
      ),
    );
  };
  // PDF pages are pictures: compress them, or ten pages weigh over 90 MB
  {
    const A = jspdf.jsPDF.API,
      add = A.addImage;
    A.addImage = function (d, f, x, y, w, h, a, c) {
      return add.call(this, d, f, x, y, w, h, a, c || "FAST");
    };
  }

  const $_ = Vt("map-pin", [
    [
      "path",
      {
        d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0",
        key: "1r0f0z",
      },
    ],
    ["circle", { cx: "12", cy: "10", r: "3", key: "ilqhr7" }],
  ]);
  const Ap = Vt("x", [
    ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
    ["path", { d: "m6 6 12 12", key: "d8bk6v" }],
  ]);
  const Are = Vt("user", [
    ["path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", key: "975kel" }],
    ["circle", { cx: "12", cy: "7", r: "4", key: "17ys0d" }],
  ]);
  const FM = Vt("plus", [
    ["path", { d: "M5 12h14", key: "1ays0h" }],
    ["path", { d: "M12 5v14", key: "s699le" }],
  ]);
  const GM = Vt("settings", [
    [
      "path",
      {
        d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915",
        key: "1i5ecw",
      },
    ],
    ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }],
  ]);
  const Ha = Vt("sparkles", [
    [
      "path",
      {
        d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z",
        key: "1s2grr",
      },
    ],
    ["path", { d: "M20 2v4", key: "1rf3ol" }],
    ["path", { d: "M22 4h-4", key: "gwowj6" }],
    ["circle", { cx: "4", cy: "20", r: "2", key: "6kqj1y" }],
  ]);
  const K_ = Vt("send", [
    [
      "path",
      {
        d: "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",
        key: "1ffxy3",
      },
    ],
    ["path", { d: "m21.854 2.147-10.94 10.939", key: "12cjpa" }],
  ]);
  const LM = Vt("lock", [
    [
      "rect",
      {
        width: "18",
        height: "11",
        x: "3",
        y: "11",
        rx: "2",
        ry: "2",
        key: "1w4ew1",
      },
    ],
    ["path", { d: "M7 11V7a5 5 0 0 1 10 0v4", key: "fwvmzm" }],
  ]);
  const MM = Vt("chart-bar-big", [
    ["path", { d: "M3 3v16a2 2 0 0 0 2 2h16", key: "c24i48" }],
    [
      "rect",
      { x: "7", y: "13", width: "9", height: "4", rx: "1", key: "1iip1u" },
    ],
    [
      "rect",
      { x: "7", y: "5", width: "12", height: "4", rx: "1", key: "1anskk" },
    ],
  ]);
  const OM = Vt("circle-alert", [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["line", { x1: "12", x2: "12", y1: "8", y2: "12", key: "1pkeuh" }],
    ["line", { x1: "12", x2: "12.01", y1: "16", y2: "16", key: "4dfq90" }],
  ]);
  const PM = Vt("bot", [
    ["path", { d: "M12 8V4H8", key: "hb8ula" }],
    [
      "rect",
      { width: "16", height: "12", x: "4", y: "8", rx: "2", key: "enze0r" },
    ],
    ["path", { d: "M2 14h2", key: "vft8re" }],
    ["path", { d: "M20 14h2", key: "4cs60a" }],
    ["path", { d: "M15 13v2", key: "1xurst" }],
    ["path", { d: "M9 13v2", key: "rq6x2g" }],
  ]);
  const Tp = Vt("volume-2", [
    [
      "path",
      {
        d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
        key: "uqj9uw",
      },
    ],
    ["path", { d: "M16 9a5 5 0 0 1 0 6", key: "1q6k2b" }],
    ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728", key: "ijwkga" }],
  ]);
  const UM = Vt("search", [
    ["path", { d: "m21 21-4.34-4.34", key: "14j7rj" }],
    ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }],
  ]);
  const VM = Vt("save", [
    [
      "path",
      {
        d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
        key: "1c8476",
      },
    ],
    ["path", { d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7", key: "1ydtos" }],
    ["path", { d: "M7 3v4a1 1 0 0 0 1 1h7", key: "t51u73" }],
  ]);
  const Wne = Vt("chevron-right", [
    ["path", { d: "m9 18 6-6-6-6", key: "mthhwq" }],
  ]);
  const Xf = Vt("circle-check", [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }],
  ]);
  const Xne = Vt("chevron-up", [
    ["path", { d: "m18 15-6-6-6 6", key: "153udz" }],
  ]);
  const Zf = Vt("clock", [
    ["path", { d: "M12 6v6l4 2", key: "mmk7yg" }],
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ]);
  const av = Vt("users", [
    ["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", key: "1yyitq" }],
    ["path", { d: "M16 3.128a4 4 0 0 1 0 7.744", key: "16gr8j" }],
    ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87", key: "kshegd" }],
    ["circle", { cx: "9", cy: "7", r: "4", key: "nufk8" }],
  ]);
  const hre = Vt("panels-top-left", [
    [
      "rect",
      { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" },
    ],
    ["path", { d: "M3 9h18", key: "1pudct" }],
    ["path", { d: "M9 21V9", key: "1oto5p" }],
  ]);
  const iv = Vt("refresh-cw", [
    [
      "path",
      {
        d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
        key: "v9h5vc",
      },
    ],
    ["path", { d: "M21 3v5h-5", key: "1q7to0" }],
    [
      "path",
      {
        d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
        key: "3uifl3",
      },
    ],
    ["path", { d: "M8 16H3v5", key: "1cv678" }],
  ]);
  const j_ = Vt("calendar", [
    ["path", { d: "M8 2v4", key: "1cmpym" }],
    ["path", { d: "M16 2v4", key: "4m81vk" }],
    [
      "rect",
      { width: "18", height: "18", x: "3", y: "4", rx: "2", key: "1hopcy" },
    ],
    ["path", { d: "M3 10h18", key: "8toen8" }],
  ]);
  const kM = Vt("eye", [
    [
      "path",
      {
        d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
        key: "1nclc0",
      },
    ],
    ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }],
  ]);
  const lre = Vt("layout-dashboard", [
    [
      "rect",
      { width: "7", height: "9", x: "3", y: "3", rx: "1", key: "10lvy0" },
    ],
    [
      "rect",
      { width: "7", height: "5", x: "14", y: "3", rx: "1", key: "16une8" },
    ],
    [
      "rect",
      { width: "7", height: "9", x: "14", y: "12", rx: "1", key: "1hutg5" },
    ],
    [
      "rect",
      { width: "7", height: "5", x: "3", y: "16", rx: "1", key: "ldoo1y" },
    ],
  ]);
  const nv = Vt("file-text", [
    [
      "path",
      {
        d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
        key: "1oefj6",
      },
    ],
    ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5", key: "wfsgrz" }],
    ["path", { d: "M10 9H8", key: "b1mrlr" }],
    ["path", { d: "M16 13H8", key: "t4e002" }],
    ["path", { d: "M16 17H8", key: "z1uh3a" }],
  ]);
  const q_ = Vt("loader-circle", [
    ["path", { d: "M21 12a9 9 0 1 1-6.219-8.56", key: "13zald" }],
  ]);
  const rre = Vt("cloud", [
    [
      "path",
      {
        d: "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z",
        key: "p7xjir",
      },
    ],
  ]);
  const rv = Vt("info", [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "M12 16v-4", key: "1dtifu" }],
    ["path", { d: "M12 8h.01", key: "e9boi3" }],
  ]);
  const sv = Vt("volume-x", [
    [
      "path",
      {
        d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
        key: "uqj9uw",
      },
    ],
    ["line", { x1: "22", x2: "16", y1: "9", y2: "15", key: "1ewh16" }],
    ["line", { x1: "16", x2: "22", y1: "9", y2: "15", key: "5ykzw1" }],
  ]);
  const wp = Vt("rotate-ccw", [
    [
      "path",
      { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", key: "1357e3" },
    ],
    ["path", { d: "M3 3v5h5", key: "1xhq8a" }],
  ]);
  const wre = Vt("triangle-alert", [
    [
      "path",
      {
        d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
        key: "wmoenq",
      },
    ],
    ["path", { d: "M12 9v4", key: "juzpu7" }],
    ["path", { d: "M12 17h.01", key: "p32p05" }],
  ]);
  const zM = Vt("trash-2", [
    ["path", { d: "M10 11v6", key: "nco0om" }],
    ["path", { d: "M14 11v6", key: "outv1u" }],
    ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", key: "miytrc" }],
    ["path", { d: "M3 6h18", key: "d0wm0j" }],
    ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", key: "e791ji" }],
  ]);

  const ps = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    NM = [],
    Wf = [
      {
        id: "arrival",
        name: "Arrival Duty",
        color: "bg-yellow-400 border-yellow-600",
      },
      {
        id: "kahfi",
        name: "Al-Kahfi",
        color: "bg-emerald-100 border-emerald-300",
      },
      {
        id: "playtime",
        name: "Play Time Duty",
        color: "bg-purple-100 border-purple-300",
      },
      {
        id: "breakfast",
        name: "Breakfast Duty",
        color: "bg-blue-100 border-blue-300",
      },
      {
        id: "lunch",
        name: "Lunch Duty",
        color: "bg-indigo-100 border-indigo-300",
      },
      { id: "zuhur", name: "Zuhur Prayer", color: "bg-sky-100 border-sky-300" },
      {
        id: "program",
        name: "Program Jumaat",
        color: "bg-emerald-100 border-emerald-300",
      },
      {
        id: "dismissal",
        name: "Dismissal Duty",
        color: "bg-amber-100 border-amber-300",
      },
    ],
    Qf = [],
    // date: the one day of an Arrival turn; plan: the school days, which say when a weekly duty starts and ends
    Vne = (t, e, n, r, date, plan) => {
      const a = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5 },
        s = {
          Monday: "MO",
          Tuesday: "TU",
          Wednesday: "WE",
          Thursday: "TH",
          Friday: "FR",
        },
        l = n.match(/(\d+):(\d+)\s*(am|pm)/gi);
      if (!l || l.length < 1) return "#";
      const c = (q) => {
          const M = q.split(":"),
            P = M[0],
            O = M[1].split(/\s+/),
            U = O[0],
            G = O[1];
          let H = parseInt(P);
          const $ = parseInt(U);
          return (
            G.toLowerCase() === "pm" && H < 12 && (H += 12),
            G.toLowerCase() === "am" && H === 12 && (H = 0),
            { h: H, m: $ }
          );
        },
        f = c(l[0]),
        h = l[1] ? c(l[1]) : { h: f.h, m: f.m + 30 },
        p = new Date(),
        g = p.getDay();
      let b = a[e] - g;
      b < 0 && (b += 7);
      const w = new Date(p);
      w.setDate(p.getDate() + b);
      const two = (U) => String(U).padStart(2, "0"),
        today = `${p.getFullYear()}-${two(p.getMonth() + 1)}-${two(p.getDate())}`,
        school = Object.keys(plan || {})
          .filter((q) => q >= today)
          .sort(),
        first =
          date ||
          school.find((q) => new Date(q + "T00:00:00").getDay() === a[e]),
        last = school[school.length - 1] || `${w.getFullYear()}-12-03`;
      if (first) w.setFullYear(...first.split("-").map((q, z) => q - (z === 1)));
      const T = (q, M, P) => {
          const R = new Date(q);
          R.setHours(M, P, 0, 0);
          const O = (U) => U.toString().padStart(2, "0");
          return `${R.getFullYear()}${O(R.getMonth() + 1)}${O(R.getDate())}T${O(R.getHours())}${O(R.getMinutes())}00`;
        },
        S = T(w, f.h, f.m),
        k = T(w, h.h, h.m),
        L = `RRULE:FREQ=WEEKLY;BYDAY=${s[e]};UNTIL=${last.replaceAll("-", "")}T155959Z`;
      return `https://www.google.com/calendar/render?${new URLSearchParams({
        action: "TEMPLATE",
        text: `DUTY: ${t} (${r})`,
        dates: `${S}/${k}`,
        details: `Tugasan Guru: ${t}
Lokasi: ${r}

⚠️ PENTING: Sila tetapkan peringatan (NOTIFICATIONS) secara manual kepada 5 MINIT & 10 MINIT sebelum tugasan bermula.${date ? "" : `

✅ Pengulangan: Setiap minggu sehingga ${last.split("-").reverse().map(Number).join("/")}.`}`,
        location: `${r}`,
        ctz: "Asia/Kuala_Lumpur",
        ...(!date && { recur: L }),
      }).toString()}`;
    },
    Une = ({
      enabled: t = !0,
      duration: e = 10,
      type: n = "dots",
      emoji: r = "✨",
      imageUrl: i = "",
      onComplete: a,
    }) => {
      const s = D.useRef(null);
      return (
        D.useEffect(() => {
          if (!t || e <= 0) {
            a && a();
            return;
          }
          const l = s.current;
          if (!l) return;
          const c = l.getContext("2d");
          if (!c) return;
          let f,
            h = !0;
          const p = Date.now(),
            g = () => {
              l &&
                ((l.width = window.innerWidth),
                (l.height = window.innerHeight));
            };
          (window.addEventListener("resize", g), g());
          const E = new Image();
          let b = !1;
          n === "image" &&
            i &&
            ((E.src = i),
            (E.onload = () => {
              b = !0;
            }),
            (E.onerror = () => {
              console.warn(
                "Failed to load custom fireworks image, falling back to dots.",
              );
            }));
          class w {
            constructor() {
              ((this.x = Math.random() * (l.width - 100) + 50),
                (this.y = l.height),
                (this.targetY =
                  Math.random() * (l.height * 0.55) + l.height * 0.1),
                (this.speed = Math.random() * 4 + 6),
                (this.angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.15),
                (this.vx = Math.cos(this.angle) * this.speed),
                (this.vy = Math.sin(this.angle) * this.speed),
                (this.color = `hsl(${Math.random() * 360}, 100%, 70%)`));
            }
            update() {
              ((this.x += this.vx), (this.y += this.vy), (this.vy += 0.05));
            }
            draw() {
              c &&
                (c.beginPath(),
                c.arc(this.x, this.y, 3, 0, Math.PI * 2),
                (c.fillStyle = this.color),
                (c.shadowBlur = 15),
                (c.shadowColor = this.color),
                c.fill(),
                (c.shadowBlur = 0));
            }
            isExploded() {
              return this.vy >= 0 || this.y <= this.targetY;
            }
          }
          class T {
            constructor(q, M, P) {
              ((this.x = q), (this.y = M));
              const R = Math.random() * 5 + 2,
                O = Math.random() * Math.PI * 2;
              ((this.vx = Math.cos(O) * R),
                (this.vy = Math.sin(O) * R),
                (this.alpha = 1),
                (this.decay = Math.random() * 0.012 + 0.01),
                (this.color = P),
                (this.size =
                  n === "dots"
                    ? Math.random() * 3 + 1.5
                    : Math.random() * 12 + 14),
                (this.angle = Math.random() * Math.PI * 2),
                (this.spin = (Math.random() - 0.5) * 0.1));
            }
            update() {
              ((this.vx *= 0.97),
                (this.vy *= 0.97),
                (this.vy += 0.08),
                (this.x += this.vx),
                (this.y += this.vy),
                (this.angle += this.spin),
                (this.alpha -= this.decay));
            }
            draw() {
              !c ||
                this.alpha <= 0 ||
                (c.save(),
                (c.globalAlpha = this.alpha),
                n === "image" && b
                  ? (c.translate(this.x, this.y),
                    c.rotate(this.angle),
                    c.drawImage(
                      E,
                      -this.size / 2,
                      -this.size / 2,
                      this.size,
                      this.size,
                    ))
                  : n === "emojis"
                    ? (c.translate(this.x, this.y),
                      c.rotate(this.angle),
                      (c.font = `${this.size}px Arial`),
                      (c.textAlign = "center"),
                      (c.textBaseline = "middle"),
                      (c.shadowBlur = 5),
                      (c.shadowColor = this.color),
                      c.fillText(r, 0, 0))
                    : (c.beginPath(),
                      c.arc(this.x, this.y, this.size, 0, Math.PI * 2),
                      (c.fillStyle = this.color),
                      (c.shadowBlur = 10),
                      (c.shadowColor = this.color),
                      c.fill()),
                c.restore());
            }
          }
          const S = [],
            k = [],
            L = () => {
              ((c.globalCompositeOperation = "destination-out"),
                (c.fillStyle = "rgba(0, 0, 0, 0.15)"),
                c.fillRect(0, 0, l.width, l.height),
                (c.globalCompositeOperation = "source-over"),
                (Date.now() - p) / 1e3 >= e && (h = !1),
                h && Math.random() < 0.05 && S.length < 5 && S.push(new w()));
              for (let q = S.length - 1; q >= 0; q--) {
                const M = S[q];
                if ((M.update(), M.draw(), M.isExploded())) {
                  const P = n === "dots" ? 60 : 25;
                  for (let R = 0; R < P; R++) k.push(new T(M.x, M.y, M.color));
                  S.splice(q, 1);
                }
              }
              for (let q = k.length - 1; q >= 0; q--) {
                const M = k[q];
                (M.update(), M.draw(), M.alpha <= 0 && k.splice(q, 1));
              }
              if (!h && S.length === 0 && k.length === 0) {
                a && a();
                return;
              }
              f = requestAnimationFrame(L);
            };
          return (
            L(),
            () => {
              (window.removeEventListener("resize", g),
                cancelAnimationFrame(f));
            }
          );
        }, [t, e, n, r, i, a]),
        t
          ? x.jsx("canvas", {
              id: "fireworks-canvas",
              ref: s,
              className:
                "fixed inset-0 w-full h-full z-[120] pointer-events-none",
            })
          : null
      );
    };
  const Jl = MASTER,
    QEe = () => {
      var ss, ml, Ht, Ms;
      const now = useClock(),
        [subs, setSubs] = D.useState([]),
        [t, e] = D.useState("ALL"),
        [n, setPage] = D.useState("dashboard"),
        r = (to) =>
          to !== n &&
          Gerak.move(
            () => setPage(to),
            "halaman",
            PAGES.indexOf(to) < PAGES.indexOf(n) ? -1 : 1,
          ),
        [i, a] = D.useState(NM),
        [s, l] = D.useState(Qf),
        [c, f] = D.useState(() => {
          try {
            const j = LS.getItem("cached_settings_hakim");
            if (j) return JSON.parse(j);
          } catch (j) {
            console.warn("Failed to parse cached settings:", j);
          }
          return { ...DEFAULTS };
        }),
        [h, p] = D.useState(!0),
        [g, E] = D.useState("pending"),
        [b, w] = D.useState(!1),
        [T, S] = D.useState(!1),
        [M, setTab] = D.useState("ganti"),
        P = (to) => to !== M && Gerak.move(() => setTab(to), "tab"),
        [R, O] = D.useState(TAP_PLAYER),
        // Loudness: what admin has set, until this visitor chooses another
        usual = usualVolume(c),
        [chosen, G] = D.useState(null),
        U = chosen === null ? usual : chosen,
        [H, $] = D.useState(!1),
        Ae = D.useRef(null),
        // What the YouTube player says it is doing (only asked on iPhone and iPad)
        [sounding, setSounding] = D.useState(!1),
        ready = D.useRef(!TAP_PLAYER),
        // On opening, the player fills the screen, so a tap anywhere is a tap on it. Only when it is ready
        // in good time: a slow or missing connection must not keep anyone from the roster.
        [cover, setCover] = D.useState(!1),
        level = D.useRef(U),
        needTap = TAP_PLAYER && R && U > 0 && !sounding,
        musicOn = R && U > 0 && !needTap,
        Ne = (j) => {
          if (!ready.current) return;
          try {
            Ae.current &&
              Ae.current.contentWindow &&
              (Ae.current.contentWindow.postMessage(
                JSON.stringify({
                  event: "command",
                  func: "setVolume",
                  args: [j],
                }),
                "*",
              ),
              j === 0
                ? Ae.current.contentWindow.postMessage(
                    JSON.stringify({
                      event: "command",
                      func: "mute",
                      args: [],
                    }),
                    "*",
                  )
                : Ae.current.contentWindow.postMessage(
                    JSON.stringify({
                      event: "command",
                      func: "unMute",
                      args: [],
                    }),
                    "*",
                  ));
          } catch (Y) {
            console.warn("Error setting volume:", Y);
          }
        };
      D.useEffect(() => {
        if (R) {
          Ne(U);
          const j = setTimeout(() => Ne(U), 800),
            Y = setTimeout(() => Ne(U), 2e3);
          return () => {
            (clearTimeout(j), clearTimeout(Y));
          };
        }
      }, [U, R]);
      level.current = U;
      D.useEffect(() => {
        if (!TAP_PLAYER || !R) return;
        // The player answers only once it hears this, so ask until it does
        const call = setInterval(() => {
          Ae.current &&
            Ae.current.contentWindow.postMessage(
              JSON.stringify({
                event: "listening",
                id: "lagu",
                channel: "widget",
              }),
              "*",
            );
        }, 250);
        let wait;
        const hear = (e) => {
          if (!Ae.current || e.source !== Ae.current.contentWindow) return;
          let d;
          try {
            d = JSON.parse(e.data);
          } catch {
            return;
          }
          clearInterval(call);
          if (d.event === "onReady") {
            ready.current = !0;
            Ne(level.current);
            if (performance.now() < 8e3) setCover(!0);
          }
          const n =
            d.event === "onStateChange" ? d.info : d.info && d.info.playerState;
          if (typeof n !== "number") return;
          clearTimeout(wait);
          if (n === 1 || n === 3) setCover(!1);
          if (n === 1) setSounding(!0);
          // Ended (0) and buffering (3) pass by themselves as the song repeats
          else wait = setTimeout(() => setSounding(!1), n === 2 ? 600 : 6e3);
        };
        addEventListener("message", hear);
        return () => {
          clearTimeout(wait);
          clearInterval(call);
          ready.current = !1;
          removeEventListener("message", hear);
          setSounding(!1);
          setCover(!1);
        };
      }, [R]);
      const [ne, ve] = D.useState(!1),
        [xe, Ve] = D.useState(!1),
        [He, Q] = D.useState(!1),
        [he, Ie] = D.useState(!1),
        [me, Cn] = D.useState(null),
        [Ye, nt] = D.useState(null),
        Ut =
          ((ss = me == null ? void 0 : me.settings) == null
            ? void 0
            : ss.isActive) !== !1 &&
          ((ml = me == null ? void 0 : me.settings) == null
            ? void 0
            : ml.groupAActive) !== !1,
        Nn =
          ((Ht = Ye == null ? void 0 : Ye.settings) == null
            ? void 0
            : Ht.isActive) !== !1 &&
          ((Ms = Ye == null ? void 0 : Ye.settings) == null
            ? void 0
            : Ms.groupBActive) !== !1,
        [Ta, Ln] = D.useState(!1),
        [zn, Aa] = D.useState([
          {
            role: "ai",
            text: "Assalamualaikum! Saya Sir Akmal Bot. Ada apa-apa yang boleh saya bantu tentang jadual tugasan hari ini?",
          },
        ]),
        [cl, Du] = D.useState(""),
        [vr, Is] = D.useState(!1),
        [Gt, yr] = D.useState([]),
        [Xt, yi] = D.useState([]),
        [rt, fn] = D.useState(c),
        [qr, Rr] = D.useState(null),
        [Zt, rr] = D.useState(null),
        [Kt, Ss] = D.useState(null),
        [fl, Ia] = D.useState(null),
        [Sa, as] = D.useState(null),
        [En, ki] = D.useState(!1),
        shownNow = (l) =>
          roster
            ? Turns.weekly(
                l,
                roster.plan,
                roster.cuti,
                Turns.shownWeek(roster.plan, now.date),
              )
            : l,
        _n = shownNow(
          En ? (Gt && Gt.length > 0 ? Gt : qr && qr.length > 0 ? qr : s) : s,
        ),
        jn = En ? (Xt && Xt.length > 0 ? Xt : Zt && Zt.length > 0 ? Zt : i) : i,
        seen = En ? _n : applySubs(_n, subs, now),
        order = now.day ? dutyOrder(seen, now.day, now) : [],
        soon =
          order.find((q) => q.state === "now") ||
          order.find((q) => q.state === "next"),
        running = !!soon && soon.state === "now",
        weather = useWeather(c),
        phase = phaseOf(now.mins),
        sky = weather ? weather.kind : "cerah",
        Cr = En ? (Kt ? { ...c, ...Kt, ...(rt || {}) } : rt || c) : c,
        ruled = useRules(b ? { ...c, ...rt } : c),
        Li = () => {
          try {
            const ee = new Intl.DateTimeFormat("en-US", {
              timeZone: "Asia/Kuala_Lumpur",
              weekday: "long",
            }).format(new Date());
            if (ps.includes(ee)) return ee;
          } catch (ee) {
            console.warn("Timezone calculation error:", ee);
          }
          const j = new Date().getDay();
          return (
            {
              1: "Monday",
              2: "Tuesday",
              3: "Wednesday",
              4: "Thursday",
              5: "Friday",
            }[j] || "Monday"
          );
        },
        ta = {
          Monday: { bm: "Isnin", en: "Monday" },
          Tuesday: { bm: "Selasa", en: "Tuesday" },
          Wednesday: { bm: "Rabu", en: "Wednesday" },
          Thursday: { bm: "Khamis", en: "Thursday" },
          Friday: { bm: "Jumaat", en: "Friday" },
        },
        [ir, wh] = D.useState(""),
        [ar, setDay] = D.useState(Li),
        oi = (to) =>
          to !== ar &&
          Gerak.move(
            () => setDay(to),
            "hari",
            ps.indexOf(to) < ps.indexOf(ar) ? -1 : 1,
          ),
        [Ds, Ns] = D.useState(""),
        $r = (j) => {
          if (!j) return "";
          const Y = j.split("-");
          if (Y.length === 3) {
            const ee = Y[0],
              Ce = parseInt(Y[1]),
              de = parseInt(Y[2]),
              Te = [
                "Januari",
                "Februari",
                "Mac",
                "April",
                "Mei",
                "Jun",
                "Julai",
                "Ogos",
                "September",
                "Oktober",
                "November",
                "Disember",
              ];
            return Te[Ce - 1] ? `${de} ${Te[Ce - 1]} ${ee}` : j;
          }
          return j;
        },
        Nu = (j, Y) => {
          const ee = new Date(),
            de = j
              .filter((je) => je.categoryId === "arrival" && je.date)
              .map((je) => je.date)
              .filter(Boolean)
              .sort(),
            Te = new Intl.DateTimeFormat("en-CA", {
              timeZone: "Asia/Kuala_Lumpur",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(ee);
          let ke = de.length > 0 && Te >= de[0] && Te <= de[de.length - 1];
          Y.statusMode === "bertugas"
            ? (ke = !0)
            : Y.statusMode === "rehat" && (ke = !1);
          const Le = de.length > 0 ? $r(de[0]) : "Tiada Data",
            ze = de.length > 0 ? $r(de[de.length - 1]) : "Tiada Data";
          return {
            isWorkingThisWeek: ke,
            startDate: Le,
            endDate: ze,
            hasArrivalData: de.length > 0,
          };
        },
        na = (j) => {
          const Y = new Date(j);
          return (
            [
              "Sunday",
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday",
            ][Y.getDay()] || "Monday"
          );
        },
        qn = D.useMemo(() => {
          const j = new Date(),
            ee = _n
              .filter((Le) => Le.categoryId === "arrival" && Le.date)
              .map((Le) => Le.date)
              .filter(Boolean)
              .sort(),
            Ce = new Intl.DateTimeFormat("en-CA", {
              timeZone: "Asia/Kuala_Lumpur",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(j);
          let de = ee.length > 0 && Ce >= ee[0] && Ce <= ee[ee.length - 1];
          Cr.statusMode === "bertugas"
            ? (de = !0)
            : Cr.statusMode === "rehat" && (de = !1);
          const Te = ee.length > 0 ? $r(ee[0]) : "Tiada Data",
            ke = ee.length > 0 ? $r(ee[ee.length - 1]) : "Tiada Data";
          return {
            isWorkingThisWeek: de,
            startDate: Te,
            endDate: ke,
            hasArrivalData: ee.length > 0,
          };
        }, [_n, Cr]);
      (D.useEffect(() => {
        if (TAP_PLAYER) return;
        const j = () => {
          (O(!0),
            document.removeEventListener("click", j),
            document.removeEventListener("touchstart", j));
        };
        return (
          document.addEventListener("click", j),
          document.addEventListener("touchstart", j),
          () => {
            (document.removeEventListener("click", j),
              document.removeEventListener("touchstart", j));
          }
        );
      }, []),
        D.useEffect(
          () =>
            watchRoster((d) => {
              (a(d.teachers),
                l(d.slots),
                setSubs(d.subs),
                f(d.settings),
                as(d.publishedAt),
                E("synced"),
                p(!1));
            }),
          [],
        ),
        D.useEffect(() => {
          (link === "offline" && E("error"), link !== "loading" && p(!1));
        }, [link]),
        D.useEffect(() => {
          if (t && c.fireworksEnabled) {
            Q(!0);
            const j = (c.fireworksDuration ?? 10) * 1e3,
              Y = setTimeout(() => {
                Q(!1);
              }, j);
            return () => clearTimeout(Y);
          } else Q(!1);
        }, [t, c.fireworksEnabled, c.fireworksDuration]),
        D.useEffect(() => {
          t && (oi(Li()), G(null));
        }, [t]),
        D.useEffect(() => {
          window.scrollTo(0, 0);
        }, [t, n, b]),
        D.useEffect(() => {
          const j = () => {
            window.scrollY > 300 ? Ie(!0) : Ie(!1);
          };
          return (
            window.addEventListener("scroll", j),
            () => window.removeEventListener("scroll", j)
          );
        }, []));
      const $n = () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      D.useEffect(() => {
        document.title = c.schoolName
          ? `Duty Master - ${c.schoolName}`
          : "Duty Master";
        try {
          LS.setItem("cached_settings_hakim", JSON.stringify(c));
        } catch (ze) {
          console.warn("Failed to write to LS:", ze);
        }
        document
          .querySelectorAll(
            'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
          )
          .forEach((ze) => {
            var je;
            return (je = ze.parentNode) == null ? void 0 : je.removeChild(ze);
          });
        const Y = c.logoUrl || "logo.png",
          ee = document.createElement("link");
        ((ee.rel = "icon"),
          (ee.type = "image/png"),
          (ee.href = Y),
          document.head.appendChild(ee));
        const Ce = document.createElement("link");
        ((Ce.id = "apple-touch-icon"),
          (Ce.rel = "apple-touch-icon"),
          (Ce.href = Y),
          document.head.appendChild(Ce));
        const de = document.createElement("link");
        ((de.id = "shortcut-icon"),
          (de.rel = "shortcut icon"),
          (de.href = Y),
          document.head.appendChild(de));
        const Te = document.querySelector('meta[name="theme-color"]');
        Te && Te.setAttribute("content", c.primaryColor);
        const ke = document.querySelector('meta[property="og:image"]'),
          Le = document.querySelector('meta[property="twitter:image"]');
        (ke && ke.setAttribute("content", c.logoUrl),
          Le && Le.setAttribute("content", c.logoUrl));
      }, [c]);
      const hl = D.useMemo(
          () =>
            canon(Gt) !== canon(s) ||
            canon(Xt) !== canon(i) ||
            canon(rt) !== canon(c),
          [Gt, Xt, rt, s, i, c],
        ),
        lf = D.useMemo(
          () =>
            !qr && !Zt && !Kt
              ? hl
              : canon(Gt) !== canon(qr || s) ||
                canon(Xt) !== canon(Zt || i) ||
                canon(rt) !== canon(Kt || c),
          [Gt, Xt, rt, qr, Zt, Kt, s, i, c, hl],
        ),
        Ru = (j) => {
          if (!j) return "Tiada Rekod";
          try {
            const Y = new Date(j);
            return new Intl.DateTimeFormat("ms-MY", {
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: !0,
            }).format(Y);
          } catch {
            return j;
          }
        },
        Na = (Y) => {
          const ee = Y.draf,
            Ce = { ...DEFAULTS, ...ee.settings };
          (Rr(ee.slots),
            rr(ee.teachers),
            Ss(Ce),
            Ia(ee.masa),
            yr(copy(ee.slots)),
            yi(copy(ee.teachers)),
            fn(Ce),
            S(Y.peranan === "master"),
            setPage("admin"),
            w(!0));
        },
        arrangeAll = async () => {
          if (
            !(await uiConfirm(
              "Susun semula semua duty?\n\nSistem isi setiap slot ikut bilangan guru yang ditetapkan, dan ikut semua peraturan dalam Ubah duty. Arrival tidak berubah. Nama dalam draf akan diganti.\n\nCikgu lain belum nampak perubahan ini.",
            ))
          )
            return;
          if (!guru) await guruLoad().catch(() => {});
          p(!0);
          const table = (guru && guru.rows) || [],
            opt = arrangeOptions(Gt, Xt, table, typed),
            r = await Susun.arrange({ ...opt, keep: false }),
            j = putDuties(Gt, Xt, r.got),
            bad = r.bad.slice(0, 12).map((q) => "\u2022 " + q.join(": "));
          (yr(j.slots), yi(j.teachers));
          try {
            const Y = new Date().toISOString();
            (await saveDraft({
              draftSlots: j.slots,
              draftTeachers: j.teachers,
              draftSettings: rt,
              draftLastSaved: Y,
            }),
              Rr(j.slots),
              rr(j.teachers),
              Ss(rt),
              Ia(Y),
              E("synced"),
              uiAlert(
                `Siap.\n\n${
                  !table.length
                    ? "Jadual kelas belum dimuat naik, jadi pertembungan dengan kelas tidak disemak.\n\n"
                    : ""
                }${
                  bad.length
                    ? `${r.bad.length} perkara belum ikut peraturan:\n${bad.join("\n")}`
                    : "Semua peraturan dipatuhi."
                }\n\nSeterusnya, tekan Pratonton Draf untuk semak.`,
              ));
          } catch (ee) {
            (E("error"),
              uiAlert(
                "Susunan siap tetapi tidak dapat disimpan. Tekan Simpan Draf sekali lagi.",
              ));
          } finally {
            p(!1);
          }
        },
        // someone left or joined: only the empty places, and a share for the newcomer
        fillAll = async () => {
          if (!guru) await guruLoad().catch(() => {});
          const table = (guru && guru.rows) || [],
            g = besideFriday(Gt, (l) => fillGaps(l, Xt, table)),
            nm = (id) => (Xt.find((t) => t.id === id) || {}).name;
          const said = (q) =>
            `• ${HARI_BM[q.s.day]} ${DUTY_NAMES[q.s.categoryId]}, ${q.s.location}: ${nm(q.into)}${q.out ? ` (ambil alih daripada ${nm(q.out)})` : ""}`;
          const rest = g.left.length
            ? `\n\nTiada orang yang sesuai untuk: ${g.left.map((s) => `${HARI_BM[s.day]} ${DUTY_NAMES[s.categoryId]}, ${s.location}`).join("; ")}.`
            : "";
          if (!g.moved.length)
            return void uiAlert(
              (g.left.length
                ? "Slot lompong tidak dapat diisi."
                : "Tiada slot lompong, dan semua cikgu sudah ada sekurang-kurangnya 3 duty.") +
                rest,
            );
          if (
            !(await uiConfirm(
              `${g.moved.length} perubahan sahaja. Duty lain tidak disentuh.\n\n${g.moved.map(said).join("\n")}${rest}\n\nMasukkan dalam draf?`,
            ))
          )
            return;
          (yr(g.slots), p(!0));
          try {
            const Y = new Date().toISOString();
            (await saveDraft({
              draftSlots: g.slots,
              draftTeachers: Xt,
              draftSettings: rt,
              draftLastSaved: Y,
            }),
              Rr(g.slots),
              rr(Xt),
              Ss(rt),
              Ia(Y),
              E("synced"),
              uiAlert(
                "Siap dalam draf. Tekan Terbitkan Jadual bila sudah semak. Giliran Arrival akan dikemas sekali.",
              ));
          } catch {
            (E("error"),
              uiAlert(
                "Slot sudah diisi tetapi tidak dapat disimpan. Tekan Simpan Draf sekali lagi.",
              ));
          } finally {
            p(!1);
          }
        },
        ho = async () => {
          p(!0);
          try {
            const Y = `${"state"}_draft`,
              ee = new Date().toISOString(),
              Ce = JSON.parse(JSON.stringify(Gt)),
              de = JSON.parse(JSON.stringify(Xt)),
              Te = JSON.parse(JSON.stringify(rt));
            (await saveDraft({
              draftSlots: Ce,
              draftTeachers: de,
              draftSettings: Te,
              draftLastSaved: ee,
            }),
              Rr(Gt),
              rr(Xt),
              Ss(rt),
              Ia(ee),
              E("synced"),
              uiAlert(
                "Draf sudah disimpan.\n\n" +
                  (whatChanged().length
                    ? "Cikgu belum nampak perubahan di bawah. Tekan Terbitkan Jadual bila sudah semak."
                    : "Draf ini sama seperti jadual yang cikgu nampak sekarang."),
                whatChanged().length ? whatChanged() : null,
              ));
          } catch (j) {
            (console.error("Save Draft Error:", j),
              E("error"),
              uiAlert(
                `Gagal menyimpan draf ke Google Sheet: ${(j == null ? void 0 : j.message) || "Ralat tidak diketahui"}`,
              ));
          } finally {
            p(!1);
          }
        },
        whatChanged = () =>
          changesOf(
            { slots: s, teachers: i, settings: c },
            {
              slots: Gt,
              teachers: Xt,
              settings: rt,
              plan: roster && roster.plan,
            },
            Wf,
          ),
        Fi = async () => {
          const list = whatChanged(),
            total = list.reduce((n, [, l]) => n + l.length, 0),
            turns = roster
              ? (() => {
                  const next = putRight(roster.plan, Gt, Xt);
                  return Object.keys({ ...roster.plan, ...next }).filter(
                    (d) => canon(roster.plan[d]) !== canon(next[d]),
                  ).length;
                })()
              : 0;
          if (turns)
            list.push([
              "Giliran Arrival",
              [
                [
                  `${turns} hari`,
                  "dikemas supaya tiada yang kosong atau bertembung",
                ],
              ],
            ]);
          if (
            await uiConfirm(
              total
                ? `Terbitkan ${total} perubahan ini?\n\nSemua cikgu akan terus nampak jadual baru.`
                : turns
                  ? "Terbitkan jadual ini?\n\nTiada perubahan pada duty mingguan. Hanya giliran Arrival dikemas."
                  : "Tiada perubahan.\n\nJadual ini sama seperti yang cikgu nampak sekarang. Terbitkan juga?",
              list.length ? list : null,
              "Terbitkan",
            )
          ) {
            p(!0);
            try {
              const j = "state",
                Y = `${j}_draft`,
                ee = new Date().toISOString(),
                Ce = JSON.parse(JSON.stringify(Gt)),
                de = JSON.parse(JSON.stringify(Xt)),
                Te = JSON.parse(JSON.stringify(rt));
              await publish({
                teachers: de,
                slots: Ce,
                settings: Te,
                publishedAt: ee,
              });
              (Rr(Gt),
                rr(Xt),
                Ss(rt),
                Ia(ee),
                as(ee),
                ki(!1),
                E("synced"),
                uiAlert(`BERJAYA DITERBITKAN!

Jadual baru kini dilancarkan secara rasmi. Semua pengguna awam dan guru boleh melihat jadual terbaru ini.`));
            } catch (j) {
              (console.error("Publish Error:", j),
                E("error"),
                uiAlert(
                  `Gagal menerbitkan jadual ke Google Sheet: ${(j == null ? void 0 : j.message) || "Ralat tidak diketahui"}`,
                ));
            } finally {
              p(!1);
            }
          }
        },
        Ei = async () => {
          if (
            await uiConfirm(
              "Adakah anda pasti mahu memadam draf semasa dan mengembalikan draf ke versi jadual awam yang sedang diterbitkan?",
            )
          ) {
            const j = JSON.parse(JSON.stringify(s)),
              Y = JSON.parse(JSON.stringify(i)),
              ee = JSON.parse(JSON.stringify(c));
            (yr(j), yi(Y), fn(ee), p(!0));
            try {
              const de = `${"state"}_draft`,
                Te = new Date().toISOString();
              (await saveDraft({
                draftSlots: j,
                draftTeachers: Y,
                draftSettings: ee,
                draftLastSaved: Te,
              }),
                Rr(s),
                rr(i),
                Ss(c),
                Ia(Te),
                E("synced"),
                uiAlert(
                  "Draf telah di-reset mengikut jadual awam terbitan terkini.",
                ));
            } catch (Ce) {
              console.error("Discard draft error:", Ce);
            } finally {
              p(!1);
            }
          }
        },
        ra = async () => {
          if (
            await uiConfirm(
              "Adakah anda pasti mahu set semula (reset) semua pembilang giliran guru kepada 0? Pembilang akan dikemaskini dalam DRAF.",
            )
          ) {
            const j = Xt.map((Y) => ({ ...Y, arrivalCount: 0 }));
            (yi(j), p(!0));
            try {
              const ee = `${"state"}_draft`,
                Ce = new Date().toISOString(),
                de = JSON.parse(JSON.stringify(j));
              (await saveDraft({
                draftTeachers: de,
                draftSlots: JSON.parse(JSON.stringify(Gt)),
                draftSettings: JSON.parse(JSON.stringify(rt)),
                draftLastSaved: Ce,
              }),
                rr(j),
                Ia(Ce),
                E("synced"),
                uiAlert(
                  "Pembilang giliran berjaya diletakkan ke 0 dan disimpan dalam DRAF. Sila tekan 'Terbitkan Jadual' untuk mengemas kini pengguna awam.",
                ));
            } catch (Y) {
              (console.error("Auto-save draft failed", Y),
                E("error"),
                uiAlert(
                  `Gagal menyimpan ke Google Sheet: ${(Y == null ? void 0 : Y.message) || "Ralat tidak diketahui"}`,
                ));
            } finally {
              p(!1);
            }
          }
        },
        Vn = async () => {
          if (!Ds) {
            uiAlert("Sila pilih tarikh mula (Isnin) terlebih dahulu.");
            return;
          }
          const [j, Y, ee] = Ds.split("-").map(Number),
            Ce = new Date(Date.UTC(j, Y - 1, ee));
          if (Ce.getUTCDay() !== 1) {
            uiAlert(
              "Tarikh yang dipilih bukan hari Isnin. Sila pilih tarikh hari Isnin.",
            );
            return;
          }
          const de = (ct) => {
              const dn = ct.getUTCFullYear(),
                xt = String(ct.getUTCMonth() + 1).padStart(2, "0"),
                Kr = String(ct.getUTCDate()).padStart(2, "0");
              return `${dn}-${xt}-${Kr}`;
            },
            Te = {};
          ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].forEach(
            (ct, dn) => {
              const xt = new Date(Ce);
              (xt.setUTCDate(Ce.getUTCDate() + dn), (Te[ct] = de(xt)));
            },
          );
          let Le = [...Xt].map((ct) => ({
            ...ct,
            arrivalCount:
              typeof ct.arrivalCount == "number" ? ct.arrivalCount : 0,
            arrivalCompleted: !!ct.arrivalCompleted,
          }));
          if (Le.length === 0) {
            uiAlert("Tiada guru berdaftar. Sila tambah guru terlebih dahulu.");
            return;
          }
          let ze = Gt.map((ct) => {
            if (ct.categoryId !== "arrival") return ct;
            const dn = ct.day,
              xt = Te[dn] || "";
            return { ...ct, date: xt, teacherIds: [] };
          });
          const je = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            yt = new Set();
          (je.forEach((ct) => {
            const dn = ze.filter(
              (xt) => xt.categoryId === "arrival" && xt.day === ct,
            );
            dn.length !== 0 &&
              dn.forEach((xt) => {
                const Kr = Gt.find((or) => or.id === xt.id),
                  Vi =
                    Kr && Kr.teacherIds && Kr.teacherIds.length > 0
                      ? Kr.teacherIds.length
                      : 2,
                  aa = [];
                for (let or = 0; or < Vi; or++) {
                  let bn = Le.filter((Zn) => !yt.has(Zn.id));
                  if (
                    (bn.length === 0 &&
                      (yt.clear(),
                      (bn = Le.filter((Zn) => !aa.includes(Zn.id)))),
                    bn.length === 0)
                  )
                    continue;
                  let Pr = bn.filter((Zn) => !Zn.arrivalCompleted);
                  Pr.length === 0 &&
                    (Le.forEach((Zn) => (Zn.arrivalCompleted = !1)),
                    (Pr = bn.filter((Zn) => !Zn.arrivalCompleted)));
                  const Un = pickArrival(Pr, Gt, ct);
                  (aa.push(Un.id),
                    yt.add(Un.id),
                    (Un.arrivalCompleted = !0),
                    (Un.arrivalCount = (Un.arrivalCount || 0) + 1));
                }
                const Rn = ze.findIndex((or) => or.id === xt.id);
                Rn !== -1 && (ze[Rn].teacherIds = aa);
              });
          }),
            yr(ze),
            yi(Le),
            p(!0));
          try {
            const dn = `${"state"}_draft`,
              xt = new Date().toISOString(),
              Kr = JSON.parse(JSON.stringify(ze)),
              Vi = JSON.parse(JSON.stringify(Le));
            (await saveDraft({
              draftSlots: Kr,
              draftTeachers: Vi,
              draftSettings: JSON.parse(JSON.stringify(rt)),
              draftLastSaved: xt,
            }),
              Rr(ze),
              rr(Le),
              Ia(xt),
              E("synced"),
              uiAlert(`BERJAYA DIJANA DALAM DRAF!

Tarikh & giliran guru bertugas Sesi Pagi (Arrival Duty) telah disusun secara rawak dan adil.

Perubahan telah disimpan ke dalam DRAF. Jadual pengguna awam BELUM terjejas sehingga anda menekan 'Terbitkan Jadual'.`));
          } catch (ct) {
            (console.error("Auto-save draft failed", ct),
              E("error"),
              uiAlert(
                `Berjaya disusun secara draf lokal, tetapi gagal menyimpan draf ke Google Sheet: ${(ct == null ? void 0 : ct.message) || "Ralat tidak diketahui"}`,
              ));
          } finally {
            p(!1);
          }
        },
        Pu = async () => {
          if (!ir) return;
          ve(!0);
          let j =
            "Lelahmu adalah ibadah, sabarmu kunci syurga. Teruskan menyemai cahaya buat anak bangsa.";
          try {
          } catch {
            console.warn("AI Quote generation failed.");
          }
          const Y = document.createElement("div");
          ((Y.style.position = "fixed"),
            (Y.style.left = "-9999px"),
            (Y.style.top = "0"),
            (Y.style.width = "800px"),
            (Y.style.backgroundColor = "white"),
            document.body.appendChild(Y));
          const ee = jn.find((de) => de.id === ir),
            Ce = fillAllOf(_n, jn)
              .filter((de) => de.teacherIds.includes(ir))
              .sort((de, Te) => ps.indexOf(de.day) - ps.indexOf(Te.day));
          Y.innerHTML = `
      <div style="padding: 60px; display: flex; flex-direction: column; background: white; font-family: 'Inter', sans-serif;">
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 5px solid #2563eb; padding-bottom: 25px; margin-bottom: 40px;">
          <div style="display: flex; align-items: center; gap: 20px;">
            <img src="${Cr.logoUrl}" style="width: 100px; height: 100px; object-fit: contain;">
            <div>
              <h1 style="font-size: 32px; font-weight: 900; color: #111827; margin: 0; text-transform: uppercase;">${Cr.schoolName}</h1>
              <p style="font-size: 14px; font-weight: 800; color: #2563eb; margin: 4px 0 0 0; text-transform: uppercase;">Jadual Tugasan Rasmi</p>
            </div>
          </div>
        </div>
        <div style="background: #eff6ff; padding: 35px; border-radius: 30px; border: 2px solid #dbeafe; margin-bottom: 40px;">
          <h2 style="font-size: 26px; font-weight: 900; color: #1e40af; margin: 0;">${ee == null ? void 0 : ee.name}</h2>
          <p style="font-size: 14px; font-weight: 700; color: #60a5fa; margin: 5px 0 0 0; text-transform: uppercase;">SENARAI TUGASAN</p>
        </div>
        <div style="flex: 1;">
          <div style="display: grid; grid-template-columns: 1fr; gap: 15px;">
            ${Ce.map((de) => {
              var ke;
              const Te = de.teacherIds
                .filter((Le) => Le !== ir)
                .map((Le) => {
                  var ze;
                  return (ze = jn.find((je) => je.id === Le)) == null
                    ? void 0
                    : ze.name;
                })
                .filter(Boolean);
              return `
              <div style="background: white; padding: 25px; border-radius: 20px; border: 1px solid #f3f4f6; display: flex; justify-content: space-between; align-items: center; break-inside: avoid;">
                <div>
                  <span style="font-size: 16px; font-weight: 900; color: #2563eb; text-transform: uppercase;">${de.day}</span><br/>
                  <span style="font-size: 15px; font-weight: 900; color: #111827;">${de.time}</span><br/>
                  <span style="font-size: 11px; font-weight: 700; color: #9ca3af; text-transform: uppercase;">LOKASI: ${de.location}</span>
                  ${de.date ? `<br/><span style="font-size: 10px; font-weight: 800; color: #3b82f6;">TARIKH: ${$r(de.date)}</span>` : ""}
                  ${Te.length > 0 ? `<br/><span style="font-size: 11px; font-weight: 800; color: #1e40af;">PAIR: ${Te.join(", ")}</span>` : ""}
                </div>
                <span style="font-size: 10px; font-weight: 900; padding: 8px 15px; border-radius: 12px; background: #2563eb; color: white; text-transform: uppercase;">
                  ${(ke = Wf.find((Le) => Le.id === de.categoryId)) == null ? void 0 : ke.name}
                </span>
              </div>
            `;
            }).join("")}
          </div>
        </div>
        <div style="margin-top: 60px; padding: 40px; border-radius: 40px; border: 1px dashed #cbd5e1; text-align: center; background: #f8fafc;">
          <p style="font-size: 18px; font-weight: 700; color: #334155; line-height: 1.8; font-style: italic; margin-bottom: 25px;">"${j}"</p>
          <div style="width: 80px; height: 3px; background: #2563eb; margin: 0 auto 20px auto;"></div>
          <p style="font-size: 14px; font-weight: 900; color: #2563eb; text-transform: uppercase; letter-spacing: 0.2em; margin: 0;">IKHLAS DARIPADA SIR AKMAL</p>
        </div>
      </div>
    `;
          try {
            await new Promise((Kr) => setTimeout(Kr, 1e3));
            const Te = (
                await html2canvas(Y, { scale: 2, useCORS: !0 })
              ).toDataURL("image/png"),
              { jsPDF: ke } = jspdf,
              Le = new ke("p", "mm", "a4"),
              ze = Le.internal.pageSize.getWidth(),
              je = Le.internal.pageSize.getHeight(),
              yt = Le.getImageProperties(Te),
              ct = (yt.height * ze) / yt.width;
            let dn = ct,
              xt = 0;
            for (Le.addImage(Te, "PNG", 0, xt, ze, ct), dn -= je; dn >= 0; )
              ((xt = dn - ct),
                Le.addPage(),
                Le.addImage(Te, "PNG", 0, xt, ze, ct),
                (dn -= je));
            savePdf(Le, `Jadual_${ee == null ? void 0 : ee.name}.pdf`);
          } catch (de) {
            (console.error(de), uiAlert("Gagal muat turun PDF."));
          } finally {
            (document.body.removeChild(Y), ve(!1));
          }
        },
        pl = async () => {
          ve(!0);
          const { jsPDF: j } = jspdf,
            Y = new j("p", "mm", "a4"),
            ee = Y.internal.pageSize.getWidth(),
            Ce = Y.internal.pageSize.getHeight(),
            de = 10,
            Te = 20,
            ke = [
              "kahfi",
              "breakfast",
              "playtime",
              "zuhur",
              "lunch",
              "program",
              "dismissal",
            ],
            Le = ps.filter((je) => _n.some((yt) => yt.day === je)),
            ze = async (je, yt = 800) => {
              const ct = document.createElement("div");
              ((ct.style.position = "fixed"),
                (ct.style.left = "-9999px"),
                (ct.style.top = "0"),
                (ct.style.width = `${yt}px`),
                (ct.style.backgroundColor = "white"),
                (ct.style.padding = "0"),
                (ct.innerHTML = je),
                document.body.appendChild(ct));
              const dn = await html2canvas(ct, { scale: 2, useCORS: !0 });
              return (document.body.removeChild(ct), dn);
            };
          try {
            for (let yt = 0; yt < Le.length; yt++) {
              const ct = Le[yt],
                dn = _n.filter((Rn) => Rn.day === ct);
              yt > 0 && Y.addPage();
              let xt = de;
              const Kr = `
          <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 4px solid #2563eb; padding-bottom: 20px; margin-bottom: 30px; font-family: 'Inter', sans-serif; width: 100%; box-sizing: border-box; padding: 20px; background: white;">
            <div style="display: flex; align-items: center; gap: 20px;">
              <img src="${Cr.logoUrl}" style="width: 80px; height: 80px; object-fit: contain;">
              <div>
                <h1 style="font-size: 24px; font-weight: 900; color: #111827; margin: 0; text-transform: uppercase;">${Cr.schoolName}</h1>
                <p style="font-size: 14px; font-weight: 800; color: #2563eb; margin: 4px 0 0 0; text-transform: uppercase;">${Cr.masterTitle} - ${Cr.masterSubtitle}</p>
              </div>
            </div>
            <div style="text-align: right;">
              <p style="font-size: 10px; font-weight: 700; color: #64748b; margin: 0;">TARIKH JANAAN:</p>
              <p style="font-size: 12px; font-weight: 900; color: #1e293b; margin: 0;">${new Date().toLocaleDateString("ms-MY", { day: "numeric", month: "long", year: "numeric" })}</p>
            </div>
          </div>
        `,
                Vi = (Rn = !1) => `
          <div style="background: #2563eb; padding: 15px 25px; border-radius: 15px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; color: white; font-family: 'Inter', sans-serif; width: calc(100% - 40px); box-sizing: border-box; margin: 10px 20px; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
            <h3 style="font-size: 24px; font-weight: 900; margin: 0; text-transform: uppercase;">${ct}${Rn ? " (SAMBUNGAN)" : ""}</h3>
          </div>
        `,
                aa = async (Rn = !1) => {
                  const or = await ze(Kr),
                    bn = await ze(Vi(Rn)),
                    Pr = (or.height * ee) / or.width;
                  (Y.addImage(or.toDataURL("image/png"), "PNG", 0, xt, ee, Pr),
                    (xt += Pr));
                  const Un = (bn.height * ee) / bn.width;
                  (Y.addImage(bn.toDataURL("image/png"), "PNG", 0, xt, ee, Un),
                    (xt += Un + 5));
                };
              await aa();
              for (const Rn of ke) {
                const or = Wf.find((bi) => bi.id === Rn),
                  bn = dn
                    .filter((bi) => bi.categoryId === Rn)
                    .sort(
                      (a, b) =>
                        (slotMins(a.time) || [9999])[0] -
                        (slotMins(b.time) || [9999])[0],
                    );
                if (bn.length === 0) continue;
                const Pr = `
            <div style="font-family: 'Inter', sans-serif; padding: 0 20px; width: 100%; box-sizing: border-box; background: white;">
              <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 10px;">
                <thead>
                  <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0;">
                    <th style="padding: 15px; text-align: left; width: 130px; font-weight: 900; color: #64748b; text-transform: uppercase;">KATEGORI</th>
                    <th style="padding: 15px; text-align: left; width: 110px; font-weight: 900; color: #64748b; text-transform: uppercase;">MASA</th>
                    <th style="padding: 15px; text-align: left; width: 130px; font-weight: 900; color: #64748b; text-transform: uppercase;">LOKASI</th>
                    <th style="padding: 15px; text-align: left; font-weight: 900; color: #64748b; text-transform: uppercase;">GURU BERTUGAS</th>
                    <th style="padding: 15px; text-align: right; width: 150px; font-weight: 900; color: #64748b; text-transform: uppercase;">LEVEL</th>
                  </tr>
                </thead>
                <tbody>
                  ${bn
                    .map(
                      (bi) => `
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="padding: 15px; font-weight: 900; color: #2563eb; text-transform: uppercase;">${(or == null ? void 0 : or.name) || Rn}</td>
                      <td style="padding: 15px; font-weight: 700; color: #1e293b;">${bi.time}</td>
                      <td style="padding: 15px; font-weight: 700; color: #64748b;">${bi.location}</td>
                      <td style="padding: 15px;">
                        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                          ${
                            bi.teacherIds
                              .map((Os) => {
                                const xi = jn.find((Ui) => Ui.id === Os);
                                return `<span style="display: inline-block; background: #eff6ff; color: #1e40af; padding: 4px 10px; border-radius: 6px; font-weight: 800; font-size: 12px; border: 1px solid #dbeafe;">${(xi == null ? void 0 : xi.name) || "N/A"}</span>`;
                              })
                              .join("") ||
                            (picOf(bi) &&
                              `<b>${picOf(bi).replace(/[<&]/g, "")}</b>`)
                          }
                        </div>
                      </td>
                      <td style="padding: 15px; text-align: right;">
                        <span style="display: inline-block; text-align: center; line-height: 1.35; background: #f1f5f9; color: #475569; padding: 4px 8px; border-radius: 6px; font-weight: 800; font-size: 11px; text-transform: uppercase;">${bi.level || "-"}</span>
                      </td>
                    </tr>
                  `,
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          `,
                  Un = await ze(Pr),
                  Zn = (Un.height * ee) / Un.width;
                (xt + Zn > Ce - Te && (Y.addPage(), (xt = de), await aa(!0)),
                  Y.addImage(Un.toDataURL("image/png"), "PNG", 0, xt, ee, Zn),
                  (xt += Zn));
              }
            }
            const je = Y.internal.getNumberOfPages();
            for (let yt = 1; yt <= je; yt++) {
              (Y.setPage(yt), Y.setFontSize(8), Y.setTextColor(150));
              const ct = `Jadual Tugasan Rasmi ${Cr.schoolName} © ${new Date().getFullYear()}`;
              (Y.text(ct, ee / 2, Ce - 10, { align: "center" }),
                Y.text(`Muka Surat ${yt} daripada ${je}`, ee / 2, Ce - 5, {
                  align: "center",
                }));
            }
            savePdf(Y, `Jadual_Harian_${Cr.schoolName}.pdf`);
          } catch (je) {
            (console.error(je), uiAlert("Gagal muat turun PDF."));
          } finally {
            ve(!1);
          }
        },
        Ra = async (j) => {
          if ((j && j.preventDefault(), !cl.trim() || vr)) return;
          const Y = cl;
          (Du(""), Aa((ee) => [...ee, { role: "user", text: Y }]), Is(!0));
          try {
            const Ce = { text: helper(Y) };
            Aa((de) => [...de, { role: "ai", text: Ce.text }]);
          } catch {
            Aa((Ce) => [...Ce, { role: "ai", text: "Gagal connect AI." }]);
          } finally {
            Is(!1);
          }
        },
        ia = (j, Y) =>
          new Promise((ee) => {
            const Ce = new FileReader();
            ((Ce.onload = (de) => {
              var ke;
              const Te = new Image();
              ((Te.onload = () => {
                const Le = document.createElement("canvas");
                ((Le.width = Y), (Le.height = Y));
                const ze = Le.getContext("2d");
                if (ze) {
                  ze.clearRect(0, 0, Y, Y);
                  const je = Math.min(Y / Te.width, Y / Te.height),
                    yt = Te.width * je,
                    ct = Te.height * je,
                    dn = (Y - yt) / 2,
                    xt = (Y - ct) / 2;
                  ze.drawImage(Te, dn, xt, yt, ct);
                }
                ee(Le.toDataURL("image/png"));
              }),
                (Te.src = (ke = de.target) == null ? void 0 : ke.result));
            }),
              Ce.readAsDataURL(j));
          }),
        Mu = (j) =>
          (j == null ? void 0 : j.startsWith("data:video/")) ||
          (j == null ? void 0 : j.match(/\.(mp4|webm|ogg)$/i)),
        Ou = (j) => {
          if (!j) return null;
          const Y = j.match(
            /^.*(?:youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=|shorts\/)([^#\&\?]*).*/,
          );
          return Y && Y[1].length === 11 ? Y[1] : null;
        },
        Rs = D.useMemo(() => Ou(Cr.musicUrl), [Cr.musicUrl]),
        Bl = D.useMemo(
          () =>
            jn
              .map((j) => ({
                name: j.name,
                duties: _n
                  .filter((Y) => Y.teacherIds.includes(j.id) && counts(Y))
                  .reduce((n, Y) => n + points(Y), 0),
              }))
              .sort((j, Y) => Y.duties - j.duties),
          [jn, _n],
        );
      D.useMemo(() => {
        const j = JSON.stringify(s),
          Y = JSON.stringify(Gt),
          ee = JSON.stringify(i),
          Ce = JSON.stringify(Xt),
          de = JSON.stringify(c),
          Te = JSON.stringify(rt);
        return j !== Y || ee !== Ce || de !== Te;
      }, [s, Gt, i, Xt, c, rt]);
      const Ps = D.useMemo(
          () =>
            ir
              ? seen.filter((j) => j.teacherIds.includes(ir) && counts(j))
                  .length
              : 0,
          [ir, seen, jn],
        ),
        _i = (j) => {
          const Y = _n.find(
            (de) => de.categoryId === "arrival" && de.teacherIds.includes(j),
          );
          return Y
            ? `${{ Monday: "Isnin", Tuesday: "Selasa", Wednesday: "Rabu", Thursday: "Khamis", Friday: "Jumaat" }[Y.day] || Y.day} (${Y.location})`
            : null;
        },
        Kn = async (j) => {
          let Y = T;
          if (!Y) {
            const ee = await askMaster(
              "Hanya Admin Master sahaja dibenarkan menanda status giliran secara manual. Sila masukkan Kata Laluan Admin Master:",
            );
            if (ee === Jl) (S(!0), (Y = !0));
            else if (ee !== null) {
              uiAlert("Kata Laluan Salah!");
              return;
            } else return;
          }
          if (Y) {
            const ee = i.map((Ce) => {
              if (Ce.id === j) {
                const de = !!Ce.arrivalCompleted;
                return { ...Ce, arrivalCompleted: !de };
              }
              return Ce;
            });
            p(!0);
            try {
              await saveTurns({ teachers: ee });
              const o = new Map(ee.map((m) => [m.id, m])),
                u = (m) =>
                  m.map((z) =>
                    o.has(z.id)
                      ? {
                          ...z,
                          arrivalCompleted: o.get(z.id).arrivalCompleted,
                          arrivalCount: o.get(z.id).arrivalCount,
                        }
                      : z,
                  );
              (yi(u), rr((m) => m && u(m)));
              E("synced");
            } catch (Ce) {
              (console.error("Auto-save failed", Ce), E("error"));
            } finally {
              p(!1);
            }
          }
        },
        sr = async () => {
          let j = T;
          if (!j) {
            const Y = await askMaster(
              "Hanya Admin Master sahaja dibenarkan set semula semua status giliran. Sila masukkan Kata Laluan Admin Master:",
            );
            if (Y === Jl) (S(!0), (j = !0));
            else if (Y !== null) {
              uiAlert("Kata Laluan Salah!");
              return;
            } else return;
          }
          if (j) {
            if (
              !(await uiConfirm(
                "Adakah anda pasti mahu set semula semua guru kepada 'Belum Bertugas' (un-tick semua)? Tindakan ini juga akan menetapkan pembilang bertugas kepada 0.",
              ))
            )
              return;
            const Y = i.map((ee) => ({
              ...ee,
              arrivalCompleted: !1,
              arrivalCount: 0,
            }));
            p(!0);
            try {
              await saveTurns({ teachers: Y });
              const o = new Map(Y.map((m) => [m.id, m])),
                u = (m) =>
                  m.map((z) =>
                    o.has(z.id)
                      ? {
                          ...z,
                          arrivalCompleted: o.get(z.id).arrivalCompleted,
                          arrivalCount: o.get(z.id).arrivalCount,
                        }
                      : z,
                  );
              (yi(u), rr((m) => m && u(m)));
              (E("synced"),
                uiAlert(
                  "Semua guru berjaya di-set semula kepada 'Belum Bertugas' dan disimpan ke Google Sheet.",
                ));
            } catch (ee) {
              (console.error("Auto-save failed", ee),
                E("error"),
                uiAlert(
                  "Gagal menyimpan ke Google Sheet. Sila semak sambungan internet.",
                ));
            } finally {
              p(!1);
            }
          }
        };
      if (c.selenggara && !b)
        return D.createElement(Maintenance, {
          colour: c.selenggara_warna,
          logo: c.logoUrl,
          onEnter: Na,
        });
      return x.jsxs("div", {
        className: "min-h-screen flex flex-col relative overflow-x-hidden",
        children: [
          x.jsxs("div", {
            className: "fixed inset-0 z-0",
            children: [
              Mu(c.backgroundUrl)
                ? x.jsx("video", {
                    src: c.backgroundUrl,
                    className: "w-full h-full object-cover",
                    autoPlay: !0,
                    loop: !0,
                    muted: !0,
                    playsInline: !0,
                  })
                : x.jsx("div", {
                    className: "w-full h-full bg-cover bg-center",
                    style: c.backgroundUrl
                      ? { backgroundImage: `url(${c.backgroundUrl})` }
                      : {
                          backgroundImage:
                            "linear-gradient(135deg,#dbeafe,#f4f4f5 60%,#fef3c7)",
                        },
                  }),
              x.jsx("div", {
                className: c.backgroundUrl
                  ? "absolute inset-0 bg-white/5"
                  : "g-latar",
              }),
            ],
          }),
          He &&
            x.jsx(Une, {
              type: c.fireworksType ?? "dots",
              emoji: c.fireworksEmoji ?? "✨",
              imageUrl: c.fireworksImageUrl ?? "",
            }),
          R &&
            Rs &&
            (TAP_PLAYER
              ? D.createElement(
                  "div",
                  {
                    key: "muzik",
                    className:
                      "dm-lagu no-print" +
                      (needTap ? (cover ? " penuh" : "") : " diam"),
                    "aria-hidden": !needTap,
                  },
                  D.createElement(
                    "p",
                    null,
                    D.createElement(
                      "b",
                      null,
                      cover
                        ? "Tekan video untuk masuk"
                        : "Tekan ▶ untuk dengar lagu",
                    ),
                    D.createElement(
                      "button",
                      {
                        type: "button",
                        "aria-label": "Tutup muzik",
                        tabIndex: needTap ? 0 : -1,
                        onClick: () => O(!1),
                      },
                      cover ? "Masuk tanpa lagu" : "✕",
                    ),
                  ),
                  D.createElement("iframe", {
                    ref: Ae,
                    // No pop-ups: a tap on the title must not throw anyone out to YouTube
                    sandbox:
                      "allow-scripts allow-same-origin allow-presentation",
                    tabIndex: needTap ? 0 : -1,
                    src: `https://www.youtube.com/embed/${Rs}?playsinline=1&loop=1&playlist=${Rs}&rel=0&enablejsapi=1`,
                    allow: "autoplay; encrypted-media",
                    title: "Lagu",
                  }),
                )
              : x.jsx("div", {
                  className: "fixed pointer-events-none",
                  style: {
                    left: "-9999px",
                    top: "-9999px",
                    width: "200px",
                    height: "200px",
                    opacity: 0.01,
                    zIndex: -9999,
                  },
                  children: x.jsx("iframe", {
                    ref: Ae,
                    width: "200",
                    height: "200",
                    src: `https://www.youtube.com/embed/${Rs}?autoplay=1&mute=0&loop=1&playlist=${Rs}&controls=0&showinfo=0&rel=0&enablejsapi=1`,
                    allow: "autoplay; encrypted-media",
                    title: "School Ambient Music Player",
                    style: { border: "none" },
                    onLoad: () => {
                      (Ne(U), setTimeout(() => Ne(U), 1e3));
                    },
                  }),
                })),
          En &&
            x.jsxs("div", {
              className:
                "dm-prev bg-amber-500 text-slate-900 px-4 sm:px-6 py-2.5 font-bold text-xs flex flex-col sm:flex-row items-center justify-between shadow-lg sticky top-0 z-[100] gap-2 border-b border-amber-600",
              children: [
                x.jsxs("div", {
                  className: "flex items-center gap-2 text-center sm:text-left",
                  children: [
                    x.jsx(kM, {
                      size: 18,
                      className: "animate-bounce shrink-0",
                    }),
                    x.jsx("span", {
                      children:
                        "Ini pratonton draf. Cikgu lain belum nampak jadual ini.",
                    }),
                  ],
                }),
                x.jsxs("div", {
                  className: "flex items-center gap-2 shrink-0",
                  children: [
                    x.jsx("button", {
                      onClick: () => {
                        ki(!1);
                        r("admin");
                      },
                      className:
                        "bg-zinc-900 hover:bg-zinc-800 text-white px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                      children: "Kembali ke admin",
                    }),
                    x.jsx("button", {
                      onClick: Fi,
                      className:
                        "bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-md cursor-pointer",
                      children: "Terbitkan Jadual",
                    }),
                    null,
                  ],
                }),
              ],
            }),
          x.jsxs("header", {
            className:
              "sticky top-0 z-50 glass h-16 sm:h-20 flex items-center px-2 sm:px-6 justify-between no-print transition-all duration-300 gap-1",
            children: [
              x.jsxs("div", {
                className:
                  "flex items-center space-x-1 sm:space-x-3 cursor-pointer group shrink-0",
                onClick: () => {
                  (r("dashboard"),
                    window.scrollTo({ top: 0, behavior: "smooth" }));
                },
                children: [
                  x.jsx("div", {
                    className:
                      "p-1 sm:p-1.5 group-hover:scale-110 transition-transform shrink-0",
                    children: x.jsx("img", {
                      src: Cr.logoUrl,
                      className: "w-8 h-8 sm:w-10 sm:h-10 object-contain",
                      alt: "Logo",
                    }),
                  }),
                  x.jsxs("div", {
                    className: "hidden min-[420px]:flex flex-col",
                    children: [
                      x.jsx("h1", {
                        className:
                          "text-[9px] sm:text-xs font-black uppercase text-zinc-900 tracking-widest font-display leading-tight line-clamp-1",
                        children: Cr.schoolName,
                      }),
                      null,
                    ],
                  }),
                  null,
                ],
              }),
              x.jsxs("nav", {
                className: "g-menu",
                children: [
                  D.createElement(Gerak.Pill, { key: "pil" }),
                  x.jsx("button", {
                    onClick: () => {
                      (r("dashboard"), oi(Li()));
                    },
                    "aria-current": n === "dashboard" ? "page" : void 0,
                    className: "g-nav",
                    title: "Dashboard",
                    children: x.jsx(lre, {
                      size: 15,
                      className: "sm:w-5 sm:h-5",
                    }),
                  }),
                  x.jsx("button", {
                    onClick: () => {
                      (r("arrival-duty"), oi(Li()));
                    },
                    "aria-current": n === "arrival-duty" ? "page" : void 0,
                    className: "g-nav",
                    title: "Arrival Duty",
                    children: x.jsx(Zf, {
                      size: 15,
                      className: "sm:w-5 sm:h-5",
                    }),
                  }),
                  x.jsx("button", {
                    onClick: () => r("teacher-view"),
                    "aria-current": n === "teacher-view" ? "page" : void 0,
                    className: "g-nav",
                    title: "Search",
                    children: x.jsx(UM, {
                      size: 15,
                      className: "sm:w-5 sm:h-5",
                    }),
                  }),
                  x.jsx("button", {
                    onClick: () => r("tracker"),
                    "aria-current": n === "tracker" ? "page" : void 0,
                    className: "g-nav",
                    title: "Workload",
                    children: x.jsx(MM, {
                      size: 15,
                      className: "sm:w-5 sm:h-5",
                    }),
                  }),
                  x.jsx("button", {
                    onClick: () => r("admin"),
                    "aria-current": n === "admin" ? "page" : void 0,
                    className: "g-nav",
                    title: "Settings",
                    children: x.jsx(GM, {
                      size: 15,
                      className: "sm:w-5 sm:h-5",
                    }),
                  }),
                ],
              }),
              x.jsxs("div", {
                className:
                  "flex items-center space-x-0.5 sm:space-x-1.5 shrink-0",
                children: [
                  null,
                  Rs &&
                    x.jsxs("div", {
                      className: "relative shrink-0",
                      children: [
                        x.jsxs("button", {
                          onClick: () => $(!H),
                          className: `p-1.5 sm:p-2 rounded-lg sm:rounded-xl transition-all flex items-center gap-1.5 cursor-pointer border ${musicOn ? "bg-blue-600 hover:bg-blue-700 text-white border-blue-500 shadow-sm shadow-blue-500/30" : "bg-zinc-100 hover:bg-zinc-200 text-zinc-500 border-zinc-200"}`,
                          title: R
                            ? `Muzik Berbunyi (${U}%) - Klik untuk kawal aras suara`
                            : "Muzik Ditutup - Klik untuk buka kawalan",
                          children: [
                            musicOn
                              ? x.jsx(Tp, {
                                  size: 13,
                                  className: "sm:w-4 sm:h-4 animate-pulse",
                                })
                              : x.jsx(sv, {
                                  size: 13,
                                  className: "sm:w-4 sm:h-4 text-zinc-400",
                                }),
                            x.jsx("span", {
                              className:
                                "text-[8px] sm:text-[9px] font-black uppercase tracking-tight",
                              children: musicOn ? `${U}%` : "Off",
                            }),
                          ],
                        }),
                        H &&
                          x.jsxs(x.Fragment, {
                            children: [
                              x.jsx("div", {
                                className: "fixed inset-0 z-40",
                                onClick: () => $(!1),
                              }),
                              x.jsxs("div", {
                                className:
                                  "dm-popup absolute right-0 top-full mt-2 w-72 sm:w-80 bg-white/95 backdrop-blur-md rounded-2xl p-4 sm:p-5 shadow-2xl border border-zinc-200/90 z-50 animate-slide-up text-zinc-900",
                                children: [
                                  x.jsxs("div", {
                                    className:
                                      "flex items-center justify-between pb-3 border-b border-zinc-100 mb-3",
                                    children: [
                                      x.jsxs("div", {
                                        className: "flex items-center gap-2",
                                        children: [
                                          x.jsx("div", {
                                            className: `p-2 rounded-xl ${musicOn ? "bg-blue-50 text-blue-600" : "bg-zinc-100 text-zinc-400"}`,
                                            children: musicOn
                                              ? x.jsx(Tp, { size: 16 })
                                              : x.jsx(sv, { size: 16 }),
                                          }),
                                          x.jsxs("div", {
                                            children: [
                                              x.jsx("h4", {
                                                className:
                                                  "text-xs font-black uppercase tracking-wider text-zinc-900 leading-tight",
                                                children: "Kawalan Muzik",
                                              }),
                                              x.jsx("p", {
                                                className:
                                                  "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                children: musicOn
                                                  ? `Status: Berbunyi (${U}%)`
                                                  : needTap
                                                    ? "Status: tekan ▶ pada kotak lagu"
                                                    : "Status: Ditutup",
                                              }),
                                            ],
                                          }),
                                        ],
                                      }),
                                      x.jsx("button", {
                                        onClick: () => $(!1),
                                        className:
                                          "p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer",
                                        children: x.jsx(Ap, { size: 14 }),
                                      }),
                                    ],
                                  }),
                                  x.jsxs("div", {
                                    className: "space-y-3 py-1",
                                    children: [
                                      x.jsxs("div", {
                                        className:
                                          "flex items-center justify-between text-[10px] font-black uppercase text-zinc-500",
                                        children: [
                                          x.jsx("span", {
                                            children: "Aras Suara (Volume)",
                                          }),
                                          x.jsxs("span", {
                                            className:
                                              "text-blue-600 font-extrabold bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100",
                                            children: [U, "%"],
                                          }),
                                        ],
                                      }),
                                      x.jsxs("div", {
                                        className: "flex items-center gap-3",
                                        children: [
                                          x.jsx("button", {
                                            onClick: () => {
                                              (G(0), Ne(0));
                                            },
                                            className:
                                              "text-zinc-400 hover:text-zinc-700 p-1 cursor-pointer",
                                            title: "Senyap (0%)",
                                            children: x.jsx(sv, { size: 15 }),
                                          }),
                                          x.jsx("input", {
                                            type: "range",
                                            min: "0",
                                            max: "100",
                                            step: "5",
                                            value: U,
                                            onChange: (j) => {
                                              const Y = parseInt(
                                                j.target.value,
                                              );
                                              (G(Y),
                                                Ne(Y),
                                                !R && Y > 0 && O(!0));
                                            },
                                            className:
                                              "w-full accent-blue-600 cursor-pointer h-2 bg-zinc-200 rounded-lg appearance-none",
                                          }),
                                          x.jsx("button", {
                                            onClick: () => {
                                              (G(100), Ne(100), R || O(!0));
                                            },
                                            className:
                                              "text-zinc-400 hover:text-zinc-700 p-1 cursor-pointer",
                                            title: "Maksimum (100%)",
                                            children: x.jsx(Tp, { size: 15 }),
                                          }),
                                        ],
                                      }),
                                      x.jsx("div", {
                                        className:
                                          "grid grid-cols-4 gap-1.5 pt-1",
                                        children: volumeSteps(usual).map((j) =>
                                          x.jsx(
                                            "button",
                                            {
                                              onClick: () => {
                                                (G(j.val),
                                                  Ne(j.val),
                                                  !R && j.val > 0 && O(!0));
                                              },
                                              className: `py-1.5 px-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all border cursor-pointer ${U === j.val ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-zinc-50 hover:bg-zinc-100 text-zinc-600 border-zinc-200"}`,
                                              children: j.label,
                                            },
                                            j.val,
                                          ),
                                        ),
                                      }),
                                    ],
                                  }),
                                  x.jsxs("div", {
                                    className:
                                      "pt-4 border-t border-zinc-100 mt-3 flex gap-2",
                                    children: [
                                      musicOn
                                        ? x.jsxs("button", {
                                            onClick: () => {
                                              (O(!1), Ne(0));
                                            },
                                            className:
                                              "flex-1 py-2.5 px-3 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200/80 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                                            children: [
                                              x.jsx(sv, { size: 14 }),
                                              x.jsx("span", {
                                                children: "Tutup Terus",
                                              }),
                                            ],
                                          })
                                        : x.jsxs("button", {
                                            onClick: () => {
                                              O(!0);
                                              const j = U || usual || 30;
                                              (G(j),
                                                setTimeout(() => Ne(j), 300));
                                            },
                                            className:
                                              "flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer",
                                            children: [
                                              x.jsx(Tp, { size: 14 }),
                                              x.jsx("span", {
                                                children: "Pasang Muzik",
                                              }),
                                            ],
                                          }),
                                      x.jsx("button", {
                                        onClick: () => $(!1),
                                        className:
                                          "py-2.5 px-3 bg-zinc-100 hover:bg-zinc-200 text-zinc-600 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer",
                                        children: "Tutup",
                                      }),
                                    ],
                                  }),
                                ],
                              }),
                            ],
                          }),
                      ],
                    }),
                  x.jsx("div", {
                    className: "p-1 sm:p-1.5 text-green-600 shrink-0",
                    children: h
                      ? x.jsx(iv, {
                          size: 13,
                          className: "animate-spin sm:w-4.5 sm:h-4.5",
                        })
                      : g === "synced"
                        ? x.jsx(rre, {
                            size: 13,
                            className: "sm:w-4.5 sm:h-4.5",
                          })
                        : x.jsx(OM, {
                            size: 13,
                            className: "text-red-500 sm:w-4.5 sm:h-4.5",
                          }),
                  }),
                ],
              }),
            ],
          }),
          // Swiping is off while admin is signed in there, so that a half-done change is not left behind by accident
          D.createElement(Gerak.Swipe, {
            key: "leret",
            pages: PAGES,
            page: n,
            off: n === "admin" && b,
            go: r,
          }),
          x.jsxs("main", {
            className:
              "relative z-10 flex-1 max-w-7xl mx-auto w-full px-3 sm:px-4 py-4 sm:py-6",
            children: [
              n === "dashboard" &&
                x.jsxs(x.Fragment, {
                  children: [
                    x.jsxs("div", {
                      className: "dm-hero",
                      children: [
                        D.createElement(Gerak.Ink, {
                          key: "ink",
                          tone: running ? "jalan" : Gerak.skyTone(phase, sky),
                        }),
                        D.createElement(Gerak.Sky, {
                          key: "langit",
                          kind: sky,
                          phase,
                          power: weather ? weather.power : 0,
                          at: now.mins,
                        }),
                        x.jsxs("div", {
                          className: "relative z-10 text-center sm:text-left",
                          children: [
                            x.jsx("h2", {
                              className:
                                "text-2xl sm:text-4xl font-black uppercase tracking-tighter font-display leading-tight",
                              children: D.createElement(Gerak.Title, {
                                text: c.masterTitle,
                              }),
                            }),
                            x.jsx("p", {
                              className:
                                "text-[8px] sm:text-[10px] font-bold text-zinc-500 uppercase tracking-[0.2em] mt-1 sm:mt-2",
                              children: c.masterSubtitle,
                            }),
                            D.createElement(WeatherLine, {
                              key: "cuaca",
                              weather,
                              phase,
                            }),
                            D.createElement(NowLine, {
                              slots: seen,
                              cats: Wf,
                              now,
                            }),
                          ],
                        }),
                        x.jsxs("div", {
                          className:
                            "dm-btns flex flex-col items-center sm:items-end gap-2 relative z-10 w-full sm:w-auto",
                          children: [
                            x.jsxs("div", {
                              className:
                                "flex items-center gap-4 w-full sm:w-auto justify-center",
                              children: [
                                x.jsxs("button", {
                                  onClick: pl,
                                  disabled: ne,
                                  className:
                                    "bg-zinc-800 hover:bg-zinc-700 p-3 sm:p-4 rounded-xl sm:rounded-2xl transition-all flex items-center gap-2 text-[10px] sm:text-xs font-bold no-print border border-zinc-700 w-full sm:w-auto justify-center cursor-pointer",
                                  title: "Muat Turun PDF A4",
                                  children: [
                                    ne
                                      ? x.jsx(q_, {
                                          className: "animate-spin",
                                          size: 16,
                                        })
                                      : x.jsx(nv, { size: 16 }),
                                    x.jsx("span", { children: "CETAK PDF" }),
                                  ],
                                }),
                              ],
                            }),
                            !b || En
                              ? null
                              : D.createElement(ShareButton, {
                                  slots: seen,
                                  teachers: jn,
                                  day: ar,
                                  now,
                                }),
                          ],
                        }),
                        D.createElement(
                          "div",
                          { key: "gambar", className: "g-besar" },
                          D.createElement(Gerak.Picture, {
                            key: soon ? soon.id : phase + sky,
                            id: soon ? soon.id : skyPicture(phase, sky),
                          }),
                        ),
                        D.createElement(Gerak.DayLine, {
                          key: "garis",
                          spans: todaySpans(seen, now),
                          mins: now.mins,
                          label: "Garis masa duty hari ini",
                        }),
                      ],
                    }),
                    x.jsxs("div", {
                      className:
                        "dm-days flex flex-wrap gap-2 justify-center sm:justify-start bg-zinc-100/60 p-1.5 rounded-2xl w-fit border border-zinc-200/60",
                      children: [
                        D.createElement(Gerak.Pill, { key: "pil" }),
                        x.jsx("button", {
                          onClick: () => oi("All"),
                          "aria-pressed": ar === "All",
                          className: "g-tab",
                          children: "Semua Hari",
                        }),
                        ps.map((j) => {
                          const Y = j === now.day,
                            ee = ar === j,
                            Ce = ta[j];
                          return x.jsxs(
                            "button",
                            {
                              onClick: () => oi(j),
                              "aria-pressed": ee,
                              className: "g-tab",
                              children: [
                                x.jsx("span", { children: Ce.bm }),
                                x.jsxs("span", {
                                  className: "en",
                                  children: ["(", Ce.en, ")"],
                                }),
                                Y &&
                                  x.jsx("span", {
                                    className: "ini",
                                    children: "Hari Ini",
                                  }),
                              ],
                            },
                            j,
                          );
                        }),
                      ],
                    }),
                    D.createElement(CutiNote, { day: ar, now }),
                    x.jsx("div", {
                      className: "dm-senarai space-y-6",
                      children: dutyOrder(seen, ar, now).map(
                        ({ id: j, state: st }) => {
                          const Y = Wf.find((de) => de.id === j);
                          if (!Y) return null;
                          const ee = ar === "All" ? ps : [ar];
                          return !ee.some((de) =>
                            _n.some(
                              (Te) => Te.categoryId === Y.id && Te.day === de,
                            ),
                          ) && ar !== "All"
                            ? null
                            : x.jsxs(
                                "div",
                                {
                                  className: "dm-sec " + st + "",
                                  children: [
                                    x.jsxs("div", {
                                      className: "kepala",
                                      children: [
                                        D.createElement(Gerak.Picture, {
                                          key: "p",
                                          id: j,
                                        }),
                                        x.jsx("span", {
                                          className: "nama",
                                          children: Y.name,
                                        }),
                                        j === "zuhur" &&
                                          D.createElement(ZuhurClock, {
                                            key: "z",
                                            settings: c,
                                            date: now.date,
                                          }),
                                        st === "now" &&
                                          D.createElement(Elapsed, {
                                            key: "e",
                                            slots: seen,
                                            id: j,
                                            now,
                                          }),
                                        D.createElement(StateChip, { s: st }),
                                      ],
                                    }),
                                    j === "dismissal"
                                      ? D.createElement(PlaceList, {
                                          key: "l",
                                          slots: seen,
                                          id: j,
                                          days: ee,
                                          now,
                                          teachers: jn,
                                        })
                                      : x.jsx("div", {
                                          className:
                                            "dm-tbl overflow-x-auto scrollbar-hide -mx-3 sm:mx-0",
                                          children: x.jsxs("table", {
                                            className:
                                              "w-full text-left min-w-[340px]",
                                            children: [
                                              x.jsx("thead", {
                                                className:
                                                  "bg-zinc-50 text-[8px] sm:text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-100 font-display",
                                                children: x.jsxs("tr", {
                                                  children: [
                                                    x.jsx("th", {
                                                      className:
                                                        "px-4 sm:px-6 py-3 sm:py-4 w-14 sm:w-24 text-center sm:text-left",
                                                      children: "Hari",
                                                    }),
                                                    x.jsx("th", {
                                                      className:
                                                        "px-3 sm:px-6 py-3 sm:py-4",
                                                      children: "Slot & Guru",
                                                    }),
                                                    x.jsx("th", {
                                                      className:
                                                        "px-3 sm:px-6 py-3 sm:py-4 w-24 sm:w-32",
                                                      children: "Level",
                                                    }),
                                                  ],
                                                }),
                                              }),
                                              x.jsx("tbody", {
                                                className:
                                                  "divide-y divide-zinc-100 font-medium",
                                                children: ee.map((de) =>
                                                  rowsFor(
                                                    seen,
                                                    Y.id,
                                                    de,
                                                    now,
                                                  ).map((Te) =>
                                                    x.jsxs(
                                                      "tr",
                                                      {
                                                        className:
                                                          slotState(Te, now) +
                                                          " hover:bg-zinc-50 transition-colors",
                                                        children: [
                                                          x.jsx("td", {
                                                            className:
                                                              "px-3 sm:px-6 py-4 sm:py-5 align-top",
                                                            children: x.jsx(
                                                              "span",
                                                              {
                                                                className:
                                                                  "font-black text-zinc-900 text-[10px] sm:text-[11px] uppercase tracking-widest leading-none block text-center sm:text-left",
                                                                children:
                                                                  de.substring(
                                                                    0,
                                                                    3,
                                                                  ),
                                                              },
                                                            ),
                                                          }),
                                                          x.jsxs("td", {
                                                            className:
                                                              "px-3 sm:px-6 py-4 sm:py-5",
                                                            children: [
                                                              D.createElement(
                                                                Gerak.Field,
                                                                {
                                                                  key: "rumput",
                                                                  name: Te.location,
                                                                },
                                                              ),
                                                              x.jsxs("div", {
                                                                className:
                                                                  "dm-masa",
                                                                children: [
                                                                  x.jsx(Zf, {
                                                                    size: 11,
                                                                    className:
                                                                      "text-zinc-400 shrink-0",
                                                                  }),
                                                                  Te.time,
                                                                ],
                                                              }),
                                                              x.jsxs("div", {
                                                                className:
                                                                  "dm-tempat",
                                                                children: [
                                                                  x.jsx($_, {
                                                                    size: 10,
                                                                    className:
                                                                      "shrink-0",
                                                                  }),
                                                                  " ",
                                                                  Te.location,
                                                                ],
                                                              }),
                                                              x.jsx("div", {
                                                                className:
                                                                  "dm-names flex flex-wrap gap-1.5",
                                                                children:
                                                                  Te.teacherIds
                                                                    .length ===
                                                                  0
                                                                    ? D.createElement(
                                                                        "span",
                                                                        {
                                                                          className:
                                                                            "px-2 py-1 bg-white text-zinc-700 rounded-lg text-[10px] font-bold border border-zinc-200",
                                                                        },
                                                                        emptyLabel(
                                                                          Te,
                                                                        ),
                                                                      )
                                                                    : Te.teacherIds.map(
                                                                        (
                                                                          ke,
                                                                        ) => {
                                                                          const Le =
                                                                            jn.find(
                                                                              (
                                                                                ze,
                                                                              ) =>
                                                                                ze.id ===
                                                                                ke,
                                                                            );
                                                                          return x.jsxs(
                                                                            "span",
                                                                            {
                                                                              className:
                                                                                "px-2 py-1 bg-white text-zinc-700 rounded-lg text-[9px] sm:text-[10px] font-bold border border-zinc-200 shadow-sm flex items-center gap-1.5 shrink-0",
                                                                              children:
                                                                                [
                                                                                  x.jsx(
                                                                                    "div",
                                                                                    {
                                                                                      className:
                                                                                        "w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0",
                                                                                    },
                                                                                  ),
                                                                                  (Le ==
                                                                                  null
                                                                                    ? void 0
                                                                                    : Le.name) ||
                                                                                    "N/A",
                                                                                  subTag(
                                                                                    Te,
                                                                                    ke,
                                                                                    jn,
                                                                                  ),
                                                                                ],
                                                                            },
                                                                            ke,
                                                                          );
                                                                        },
                                                                      ),
                                                              }),
                                                            ],
                                                          }),
                                                          x.jsx("td", {
                                                            className:
                                                              "px-3 sm:px-6 py-4 sm:py-5 align-top",
                                                            children: [
                                                              x.jsx("span", {
                                                                className:
                                                                  "px-2 py-1 bg-zinc-100 text-zinc-600 rounded-lg text-[7px] sm:text-[9px] font-black border border-zinc-200 uppercase tracking-tighter whitespace-normal break-words inline-block max-w-[80px] sm:max-w-none",
                                                                children:
                                                                  Te.level ||
                                                                  "",
                                                              }),
                                                              D.createElement(
                                                                Gerak.Place,
                                                                {
                                                                  key: "g",
                                                                  name: Te.location,
                                                                },
                                                              ),
                                                            ],
                                                          }),
                                                        ],
                                                      },
                                                      Te.id,
                                                    ),
                                                  ),
                                                ),
                                              }),
                                            ],
                                          }),
                                        }),
                                  ],
                                },
                                Y.id,
                              );
                        },
                      ),
                    }),
                  ],
                }),
              n === "arrival-duty" &&
                x.jsxs("div", {
                  className: "space-y-6 animate-fadeIn max-w-5xl mx-auto",
                  children: [
                    x.jsxs("div", {
                      className: "dm-arr",
                      children: [
                        D.createElement(Gerak.Ink, {
                          key: "ink",
                          tone: "kuning",
                        }),
                        x.jsxs("div", {
                          className: "relative z-10",
                          children: [
                            x.jsx("h2", {
                              className:
                                "text-3xl font-black uppercase tracking-tighter font-display leading-tight",
                              children: D.createElement(Gerak.Title, {
                                text: "Arrival Duty",
                              }),
                            }),
                            x.jsx("p", {
                              className:
                                "text-[10px] font-bold opacity-70 uppercase tracking-widest mt-1",
                              children:
                                "Sesi Pagi: " +
                                ((
                                  _n.find((q) => q.categoryId === "arrival") ||
                                  {}
                                ).time || ""),
                            }),
                          ],
                        }),
                        x.jsxs("div", {
                          className: "flex items-center gap-4 relative z-10",
                          children: [
                            !b || En
                              ? null
                              : D.createElement(ArrivalShare, {
                                  key: "wa",
                                  slots: _n,
                                  subs,
                                  teachers: jn,
                                  now,
                                }),
                            x.jsxs("button", {
                              onClick: pl,
                              disabled: ne,
                              className:
                                "bg-black/10 hover:bg-black/20 p-4 rounded-2xl transition-all flex items-center gap-2 text-xs font-bold no-print border border-black/5",
                              title: "Muat Turun",
                              children: [
                                ne
                                  ? x.jsx(q_, {
                                      className: "animate-spin",
                                      size: 18,
                                    })
                                  : x.jsx(nv, { size: 18 }),
                                x.jsx("span", {
                                  className: "hidden sm:inline",
                                  children: "CETAK PDF",
                                }),
                              ],
                            }),
                            x.jsx("div", {
                              className:
                                "p-4 bg-black/5 rounded-2xl border border-black/10",
                              children: D.createElement(Gerak.Picture, {
                                id: "arrival",
                              }),
                            }),
                          ],
                        }),
                      ],
                    }),
                    x.jsxs("div", {
                      className:
                        "dm-days flex flex-wrap gap-2 justify-center sm:justify-start bg-zinc-100/60 p-1.5 rounded-2xl w-fit border border-zinc-200/60 mx-auto sm:mx-0",
                      children: [
                        D.createElement(Gerak.Pill, { key: "pil" }),
                        x.jsx("button", {
                          onClick: () => oi("All"),
                          "aria-pressed": ar === "All",
                          className: "g-tab",
                          children: "Semua Hari",
                        }),
                        ps.map((j) => {
                          const Y =
                              j === now.day &&
                              _n.some(
                                (q) =>
                                  q.categoryId === "arrival" &&
                                  q.day === j &&
                                  (!q.date || q.date === now.date),
                              ),
                            ee = ar === j,
                            Ce = ta[j];
                          return x.jsxs(
                            "button",
                            {
                              onClick: () => oi(j),
                              "aria-pressed": ee,
                              className: "g-tab",
                              children: [
                                x.jsx("span", { children: Ce.bm }),
                                x.jsxs("span", {
                                  className: "en",
                                  children: ["(", Ce.en, ")"],
                                }),
                                Y &&
                                  x.jsx("span", {
                                    className: "ini",
                                    children: "Hari Ini",
                                  }),
                              ],
                            },
                            j,
                          );
                        }),
                      ],
                    }),
                    x.jsx("div", {
                      className:
                        "dm-senarai grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6",
                      children: (ar === "All" ? ps : [ar]).map((j, Y) => {
                        var Ce;
                        const ee = seen.filter(
                          (de) => de.categoryId === "arrival" && de.day === j,
                        );
                        return ee.length === 0 && ar !== "All"
                          ? null
                          : x.jsxs(
                              "div",
                              {
                                className:
                                  "g-kad bg-white p-5 sm:p-6 rounded-3xl border border-zinc-200 group",
                                children: [
                                  x.jsxs("div", {
                                    className:
                                      "flex justify-between items-center border-b border-zinc-100 pb-3 mb-4 sm:mb-5",
                                    children: [
                                      x.jsxs("div", {
                                        className: "flex flex-col",
                                        children: [
                                          x.jsx("span", {
                                            className:
                                              "text-lg sm:text-xl font-bold uppercase tracking-tight text-zinc-900 font-display leading-none",
                                            children: j,
                                          }),
                                          ((Ce = ee[0]) == null
                                            ? void 0
                                            : Ce.date) &&
                                            x.jsx("span", {
                                              className:
                                                "text-[7px] sm:text-[9px] font-bold text-blue-600 uppercase bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 w-fit mt-1 border-blue-100",
                                              children: $r(ee[0].date),
                                            }),
                                        ],
                                      }),
                                      x.jsx("div", {
                                        className:
                                          "p-2 bg-zinc-50 rounded-lg group-hover:bg-blue-50 transition-colors",
                                        children: x.jsx(Zf, {
                                          size: 14,
                                          className:
                                            "text-zinc-400 group-hover:text-blue-500 sm:w-4 sm:h-4",
                                        }),
                                      }),
                                    ],
                                  }),
                                  x.jsx("div", {
                                    className: "space-y-3 sm:space-y-4",
                                    children: ee.map((de) =>
                                      x.jsxs(
                                        "div",
                                        {
                                          className:
                                            "p-3 sm:p-4 bg-zinc-50/50 rounded-xl sm:rounded-2xl border border-zinc-100 hover:border-zinc-200 transition-all",
                                          children: [
                                            x.jsxs("div", {
                                              className:
                                                "flex justify-between items-center mb-2",
                                              children: [
                                                x.jsxs("span", {
                                                  className:
                                                    "text-[8px] sm:text-[10px] font-bold uppercase text-zinc-400 tracking-wider flex items-center gap-1",
                                                  children: [
                                                    x.jsx($_, { size: 10 }),
                                                    " ",
                                                    de.location,
                                                  ],
                                                }),
                                                de.level &&
                                                  x.jsx("span", {
                                                    className:
                                                      "text-[8px] sm:text-[9px] font-bold text-blue-600 bg-white px-1.5 py-0.5 rounded border border-blue-100 uppercase tracking-tighter shadow-sm",
                                                    children: de.level,
                                                  }),
                                              ],
                                            }),
                                            x.jsx("div", {
                                              className:
                                                "flex flex-wrap gap-1 mt-1 sm:mt-2",
                                              children: !de.teacherIds.length
                                                ? x.jsx("span", {
                                                    className: "dm-kosong",
                                                    children: de.off
                                                      ? "Cuti: " + de.off
                                                      : emptyLabel(de),
                                                  })
                                                : de.teacherIds.map((Te) => {
                                                    var ke;
                                                    return x.jsxs(
                                                      "span",
                                                      {
                                                        className:
                                                          "bg-white px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[8px] sm:text-[9px] font-bold border border-zinc-200 text-zinc-700 shadow-sm flex items-center gap-1",
                                                        children: [
                                                          x.jsx("div", {
                                                            className:
                                                              "w-1 h-1 rounded-full bg-amber-400",
                                                          }),
                                                          " ",
                                                          ((ke = jn.find(
                                                            (Le) =>
                                                              Le.id === Te,
                                                          )) == null
                                                            ? void 0
                                                            : ke.name) || "N/A",
                                                          subTag(de, Te, jn),
                                                        ],
                                                      },
                                                      Te,
                                                    );
                                                  }),
                                            }),
                                          ],
                                        },
                                        de.id,
                                      ),
                                    ),
                                  }),
                                ],
                              },
                              Y,
                            );
                      }),
                    }),
                    b &&
                      D.createElement(
                        "button",
                        {
                          type: "button",
                          className: "dm-urus no-print",
                          onClick: () => {
                            P("arrival");
                            r("admin");
                          },
                        },
                        "Urus giliran Arrival dan cuti sekolah",
                      ),
                    b &&
                      !(roster && Turns.daysOf(roster.plan).length) &&
                      x.jsxs("div", {
                        className: "space-y-8 mt-8",
                        children: [
                          x.jsxs("div", {
                            className:
                              "bg-amber-50 p-6 sm:p-10 rounded-3xl border border-amber-200 shadow-md space-y-6",
                            children: [
                              x.jsxs("div", {
                                className: "border-b border-amber-200/50 pb-5",
                                children: [
                                  x.jsxs("h3", {
                                    className:
                                      "text-xl sm:text-2xl font-black uppercase tracking-tight text-amber-900 font-display flex items-center gap-2",
                                    children: [
                                      x.jsx(Ha, {
                                        size: 24,
                                        className: "text-amber-600",
                                      }),
                                      "Penjana Tarikh Seminggu & Rotasi Adil",
                                    ],
                                  }),
                                  x.jsx("p", {
                                    className:
                                      "text-[10px] sm:text-xs font-bold text-amber-700/80 uppercase tracking-widest mt-1.5 leading-relaxed",
                                    children:
                                      "Masukkan tarikh Hari Isnin untuk minggu tersebut. Sistem akan mengira tarikh Isnin–Jumaat serta mengagihkan giliran guru secara rawak & adil (rotasi) kepada semua guru yang berdaftar.",
                                  }),
                                ],
                              }),
                              x.jsxs("div", {
                                className:
                                  "flex flex-wrap items-end gap-4 sm:gap-6",
                                children: [
                                  x.jsxs("div", {
                                    className:
                                      "flex flex-col gap-1.5 shrink-0 w-full sm:w-auto",
                                    children: [
                                      x.jsx("label", {
                                        className:
                                          "text-[10px] font-black uppercase text-amber-800 tracking-widest",
                                        children: "Tarikh Isnin Mula",
                                      }),
                                      x.jsx("input", {
                                        type: "date",
                                        className:
                                          "p-3 bg-white hover:bg-zinc-50 rounded-xl text-xs font-bold border border-amber-300 outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 transition-all cursor-pointer shadow-sm text-zinc-800 w-full sm:w-auto",
                                        value: Ds,
                                        onChange: (j) => Ns(j.target.value),
                                      }),
                                    ],
                                  }),
                                  x.jsxs("button", {
                                    onClick: Vn,
                                    className:
                                      "bg-amber-500 hover:bg-amber-600 text-white font-black uppercase text-[10px] tracking-wider px-6 py-3.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-2 border border-amber-600 cursor-pointer w-full sm:w-auto justify-center",
                                    children: [
                                      x.jsx(Ha, { size: 14 }),
                                      x.jsx("span", {
                                        children: "JANA & ROTASI ADIL",
                                      }),
                                    ],
                                  }),
                                  x.jsxs("button", {
                                    onClick: ra,
                                    className:
                                      "text-amber-800 hover:text-amber-950 font-bold uppercase text-[9px] tracking-wider px-4 py-3.5 rounded-xl transition-all hover:bg-amber-100 flex items-center gap-1 border border-dashed border-amber-300 sm:ml-auto cursor-pointer w-full sm:w-auto justify-center",
                                    title:
                                      "Padam rekod giliran (mula semula dari 0)",
                                    children: [
                                      x.jsx(wp, { size: 12 }),
                                      x.jsx("span", {
                                        children: "RESET GILIRAN",
                                      }),
                                    ],
                                  }),
                                ],
                              }),
                            ],
                          }),
                          x.jsxs("div", {
                            className:
                              "bg-white p-6 sm:p-10 rounded-3xl border border-zinc-200 shadow-md space-y-6 sm:space-y-8",
                            children: [
                              x.jsxs("div", {
                                className: "border-b border-zinc-100 pb-5",
                                children: [
                                  x.jsx("h3", {
                                    className:
                                      "text-xl sm:text-2xl font-black uppercase tracking-tight text-zinc-900 font-display",
                                    children: "Status Giliran Guru (Sesi Pagi)",
                                  }),
                                  x.jsx("p", {
                                    className:
                                      "text-[10px] sm:text-xs font-bold text-zinc-400 uppercase tracking-widest mt-1.5 leading-relaxed",
                                    children:
                                      "Sistem mendahulukan guru belum bertugas untuk lantikan rawak (Sesi Pagi). Setelah semua guru selesai bertugas sekali, pusingan baru bermula. Admin Master boleh tick/untick secara manual di bawah.",
                                  }),
                                ],
                              }),
                              x.jsx("div", {
                                className:
                                  "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6",
                                children: jn
                                  .slice()
                                  .sort((j, Y) => j.name.localeCompare(Y.name))
                                  .map((j) => {
                                    const Y = !!j.arrivalCompleted,
                                      ee = _i(j.id);
                                    return x.jsxs(
                                      "div",
                                      {
                                        onClick: () => Kn(j.id),
                                        className: `flex items-center justify-between p-4 rounded-2xl border transition-all cursor-pointer select-none ${Y ? "bg-emerald-50/50 border-emerald-100 hover:border-emerald-200 shadow-sm" : "bg-zinc-50/50 border-zinc-100 hover:border-zinc-200"}`,
                                        children: [
                                          x.jsxs("div", {
                                            className:
                                              "flex flex-col text-left space-y-1",
                                            children: [
                                              x.jsx("span", {
                                                className:
                                                  "text-xs sm:text-sm font-bold text-zinc-800 tracking-tight",
                                                children: j.name,
                                              }),
                                              ee
                                                ? x.jsxs("span", {
                                                    className:
                                                      "text-[7px] sm:text-[9px] font-black text-blue-600 uppercase bg-blue-50 px-2 py-0.5 rounded border border-blue-100 w-fit",
                                                    children: ["Tugas: ", ee],
                                                  })
                                                : x.jsx("span", {
                                                    className: `text-[7px] sm:text-[9px] font-black uppercase px-2 py-0.5 rounded border w-fit ${Y ? "bg-emerald-100 border-emerald-200 text-emerald-700" : "bg-zinc-100 border-zinc-200 text-zinc-500"}`,
                                                    children: Y
                                                      ? "Dah Bertugas"
                                                      : "Belum Bertugas",
                                                  }),
                                            ],
                                          }),
                                          x.jsx("div", {
                                            className: "flex items-center",
                                            children: x.jsx("input", {
                                              type: "checkbox",
                                              checked: Y,
                                              onChange: () => {},
                                              className:
                                                "w-5 h-5 text-emerald-600 bg-zinc-100 border-zinc-300 rounded focus:ring-emerald-500 cursor-pointer accent-emerald-600",
                                            }),
                                          }),
                                        ],
                                      },
                                      j.id,
                                    );
                                  }),
                              }),
                              x.jsx("div", {
                                className:
                                  "pt-6 border-t border-zinc-100 flex justify-center",
                                children: x.jsxs("button", {
                                  onClick: sr,
                                  className:
                                    "bg-red-50 hover:bg-red-100 text-red-600 hover:text-red-700 font-black uppercase text-[10px] tracking-wider px-8 py-4 rounded-2xl transition-all shadow-sm active:scale-95 flex items-center gap-2 border border-red-200 cursor-pointer",
                                  children: [
                                    x.jsx(wp, { size: 14 }),
                                    x.jsx("span", {
                                      children:
                                        "SET SEMULA STATUS & GILIRAN SEMUA GURU",
                                    }),
                                  ],
                                }),
                              }),
                            ],
                          }),
                        ],
                      }),
                  ],
                }),
              n === "teacher-view" &&
                x.jsxs("div", {
                  className: "max-w-md mx-auto space-y-6 animate-fadeIn",
                  children: [
                    x.jsxs("div", {
                      className:
                        "bg-white p-8 rounded-[2.5rem] shadow-xl border border-zinc-100 text-center relative overflow-hidden",
                      children: [
                        x.jsx("div", {
                          className:
                            "absolute top-0 left-0 w-full h-1.5 bg-blue-600",
                        }),
                        x.jsx("div", {
                          className:
                            "w-20 h-20 bg-zinc-900 text-white rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-xl border-4 border-white",
                          children: x.jsx(UM, { size: 36 }),
                        }),
                        x.jsx("h2", {
                          className:
                            "text-2xl font-black mb-2 tracking-tight text-zinc-900 font-display",
                          children: "SEMAK JADUAL",
                        }),
                        x.jsx("p", {
                          className:
                            "text-[10px] text-zinc-400 font-bold uppercase tracking-widest mb-8",
                          children: "Masukkan nama untuk melihat tugasan anda",
                        }),
                        x.jsxs("div", {
                          className: "space-y-6",
                          children: [
                            x.jsxs("div", {
                              className: "relative",
                              children: [
                                x.jsxs("select", {
                                  className:
                                    "w-full p-5 bg-zinc-50 border border-zinc-200 rounded-2xl font-bold text-zinc-700 text-xs text-center outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/5 appearance-none transition-all shadow-inner",
                                  value: ir,
                                  onChange: (j) => wh(j.target.value),
                                  children: [
                                    x.jsx("option", {
                                      value: "",
                                      children: "-- PILIH NAMA GURU --",
                                    }),
                                    jn
                                      .slice()
                                      .sort((j, Y) =>
                                        j.name.localeCompare(Y.name),
                                      )
                                      .map((j) =>
                                        x.jsx(
                                          "option",
                                          { value: j.id, children: j.name },
                                          j.id,
                                        ),
                                      ),
                                  ],
                                }),
                                x.jsx("div", {
                                  className:
                                    "absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400",
                                  children: x.jsx(av, { size: 16 }),
                                }),
                              ],
                            }),
                            ir &&
                              x.jsxs("div", {
                                className: "animate-fadeIn space-y-4",
                                children: [
                                  x.jsxs("div", {
                                    className:
                                      "dm-work bg-zinc-900 rounded-2xl p-6 flex items-center justify-between shadow-lg border border-zinc-800",
                                    children: [
                                      x.jsxs("div", {
                                        className:
                                          "flex items-center gap-4 text-left",
                                        children: [
                                          x.jsx("div", {
                                            className:
                                              "p-3 bg-blue-600 text-white rounded-xl shadow-lg",
                                            children: x.jsx(Ha, { size: 20 }),
                                          }),
                                          x.jsxs("div", {
                                            children: [
                                              x.jsx("p", {
                                                className:
                                                  "text-[9px] font-bold uppercase text-zinc-500 leading-none mb-1.5 tracking-wider",
                                                children: "BEBAN KERJA SEMASA:",
                                              }),
                                              x.jsxs("h4", {
                                                className:
                                                  "text-xl font-black text-white leading-none font-display",
                                                children: [Ps, " TUGASAN"],
                                              }),
                                            ],
                                          }),
                                        ],
                                      }),
                                      D.createElement(Gerak.Ring, {
                                        key: ir,
                                        n: Ps,
                                        limit: 5,
                                      }),
                                    ],
                                  }),
                                  x.jsxs("button", {
                                    onClick: Pu,
                                    disabled: ne,
                                    className:
                                      "w-full flex items-center justify-center gap-3 bg-blue-600 text-white p-5 rounded-2xl font-bold text-xs uppercase shadow-xl hover:bg-blue-700 active:scale-95 transition-all",
                                    children: [
                                      ne
                                        ? x.jsx(q_, {
                                            className: "animate-spin",
                                            size: 18,
                                          })
                                        : x.jsx(nv, { size: 18 }),
                                      " ",
                                      ne ? "Wait..." : "DOWNLOAD MY SCHEDULE",
                                    ],
                                  }),
                                ],
                              }),
                          ],
                        }),
                      ],
                    }),
                    ir &&
                      x.jsx("div", {
                        className: "space-y-4",
                        children: fillAllOf(seen, jn)
                          .filter((j) => j.teacherIds.includes(ir))
                          .sort((j, Y) => ps.indexOf(j.day) - ps.indexOf(Y.day))
                          .map((j) => {
                            var ee, Ce;
                            const Y = j.teacherIds
                              .filter((de) => de !== ir)
                              .map((de) => jn.find((Te) => Te.id === de))
                              .filter((de) => !!de);
                            return x.jsxs(
                              "div",
                              {
                                className:
                                  "bg-white p-5 sm:p-6 rounded-[2rem] sm:rounded-3xl border border-zinc-100 shadow-sm group g-kad",
                                children: [
                                  x.jsxs("div", {
                                    className:
                                      "flex items-center justify-between mb-3 sm:mb-4",
                                    children: [
                                      x.jsx("span", {
                                        className:
                                          "text-xs sm:text-sm font-bold text-zinc-900 font-display uppercase tracking-tight",
                                        children: j.day,
                                      }),
                                      x.jsx("span", {
                                        className: `text-[8px] sm:text-[9px] font-bold px-2 sm:px-3 py-1 rounded-full uppercase text-white shadow-sm ${j.categoryId === "arrival" ? "bg-amber-400" : "bg-blue-600"}`,
                                        children:
                                          (ee = Wf.find(
                                            (de) => de.id === j.categoryId,
                                          )) == null
                                            ? void 0
                                            : ee.name,
                                      }),
                                    ],
                                  }),
                                  isExtra(j) &&
                                    D.createElement(
                                      "div",
                                      { className: "dm-tambahan" },
                                      "Tambahan, tidak dikira",
                                    ),
                                  subTag(j, ir, jn),
                                  j.date &&
                                    x.jsx("div", {
                                      className:
                                        "text-[9px] sm:text-[10px] font-bold text-blue-600 uppercase bg-blue-50 px-2 py-0.5 sm:py-1 rounded-lg w-fit mb-3 sm:mb-4 border border-blue-100",
                                      children: $r(j.date),
                                    }),
                                  x.jsxs("div", {
                                    className:
                                      "flex items-center gap-2 sm:gap-3 mb-1",
                                    children: [
                                      x.jsx(Zf, {
                                        size: 14,
                                        className:
                                          "text-zinc-400 sm:w-4 sm:h-4",
                                      }),
                                      x.jsx("div", {
                                        className:
                                          "text-xs sm:text-sm font-bold text-zinc-900",
                                        children: j.time,
                                      }),
                                    ],
                                  }),
                                  x.jsxs("div", {
                                    className:
                                      "flex items-center gap-2 sm:gap-3 pl-0.5 mb-3",
                                    children: [
                                      x.jsx($_, {
                                        size: 14,
                                        className:
                                          "text-zinc-400 sm:w-4 sm:h-4",
                                      }),
                                      x.jsxs("div", {
                                        className: "flex items-center gap-2",
                                        children: [
                                          x.jsxs("div", {
                                            className:
                                              "text-[10px] sm:text-[11px] font-semibold text-zinc-500 uppercase tracking-wide",
                                            children: ["@", j.location],
                                          }),
                                          j.level &&
                                            x.jsx("div", {
                                              className:
                                                "text-[8px] sm:text-[10px] font-bold text-blue-600 uppercase bg-blue-50 px-1.5 py-0.5 rounded-md border border-blue-100",
                                              children: j.level,
                                            }),
                                        ],
                                      }),
                                    ],
                                  }),
                                  x.jsxs("div", {
                                    className:
                                      "bg-zinc-50/80 p-3 rounded-2xl border border-zinc-100/80 flex items-start gap-2.5 my-2",
                                    children: [
                                      x.jsx(av, {
                                        size: 14,
                                        className:
                                          "text-blue-600 mt-0.5 shrink-0",
                                      }),
                                      x.jsxs("div", {
                                        className: "flex-1",
                                        children: [
                                          x.jsx("div", {
                                            className:
                                              "text-[9px] font-extrabold text-zinc-400 uppercase tracking-wider mb-1",
                                            children: "RAKAN BERTUGAS (PAIR):",
                                          }),
                                          Y.length > 0
                                            ? x.jsx("div", {
                                                className:
                                                  "flex flex-wrap gap-1.5",
                                                children: Y.map((de) =>
                                                  x.jsxs(
                                                    "span",
                                                    {
                                                      className:
                                                        "bg-white text-blue-900 px-2.5 py-1 rounded-xl text-[10px] font-black border border-blue-100 shadow-sm flex items-center gap-1.5",
                                                      children: [
                                                        x.jsx("div", {
                                                          className:
                                                            "w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0",
                                                        }),
                                                        de.name,
                                                      ],
                                                    },
                                                    de.id,
                                                  ),
                                                ),
                                              })
                                            : x.jsx("span", {
                                                className:
                                                  "text-[10px] font-bold text-zinc-400 italic",
                                                children:
                                                  "Tugas Bersendirian (Solo Duty)",
                                              }),
                                        ],
                                      }),
                                    ],
                                  }),
                                  x.jsxs("a", {
                                    href: Vne(
                                      ((Ce = Wf.find(
                                        (de) => de.id === j.categoryId,
                                      )) == null
                                        ? void 0
                                        : Ce.name) || "Duty",
                                      j.day,
                                      j.time,
                                      j.location,
                                      j.date,
                                      roster && roster.plan,
                                    ),
                                    target: "_blank",
                                    rel: "noopener noreferrer",
                                    className:
                                      "mt-4 sm:mt-6 flex items-center justify-center gap-2 w-full py-3 sm:py-3.5 bg-zinc-50 hover:bg-blue-600 hover:text-white text-zinc-600 rounded-xl text-[9px] sm:text-[10px] font-bold uppercase border border-zinc-100 hover:border-blue-600 transition-all shadow-sm",
                                    children: [
                                      x.jsx(j_, { size: 14 }),
                                      " Sync to Google Calendar",
                                    ],
                                  }),
                                ],
                              },
                              j.id,
                            );
                          }),
                      }),
                  ],
                }),
              n === "tracker" &&
                x.jsxs("div", {
                  className: "max-w-4xl mx-auto space-y-6 animate-fadeIn",
                  children: [
                    x.jsxs("div", {
                      className: "dm-arr gelap",
                      children: [
                        D.createElement(Gerak.Ink, {
                          key: "ink",
                          tone: "dakwat",
                        }),
                        x.jsxs("div", {
                          className: "relative z-10",
                          children: [
                            x.jsx("h2", {
                              className:
                                "text-2xl sm:text-3xl font-black uppercase italic tracking-tighter font-display leading-tight",
                              children: D.createElement(Gerak.Title, {
                                text: "Teacher Tracker",
                              }),
                            }),
                            x.jsx("p", {
                              className:
                                "text-[9px] sm:text-[10px] font-bold text-zinc-500 uppercase tracking-widest mt-1",
                              children: "Workload Analysis",
                            }),
                          ],
                        }),
                        x.jsx("div", {
                          className:
                            "p-2.5 sm:p-4 bg-zinc-800 rounded-2xl border border-zinc-700 shadow-xl shrink-0",
                          children: x.jsx(MM, {
                            size: 24,
                            className: "text-blue-400 sm:w-10 sm:h-10",
                          }),
                        }),
                      ],
                    }),
                    D.createElement(Gerak.Tally, {
                      key: "beban",
                      list: Bl,
                      limit: 7,
                      note: `Dismissal dikira ${rules.dismissal}, duty lain ${rules.lain}. Merah bermaksud 7 atau lebih. Arrival dan duty tambahan Jumaat tidak dikira.`,
                    }),
                  ],
                }),
              n === "admin" &&
                b &&
                x.jsxs("div", {
                  className: "max-w-5xl mx-auto space-y-6 animate-fadeIn pb-32",
                  children: [
                    D.createElement(AdminTabs, {
                      tab: M,
                      draft: hl,
                      onTab: async (to) => {
                        if (["settings", "ubah"].includes(to) && !T) {
                          const j = await askMaster(
                            `Sila masukkan Kata Laluan Admin Master untuk membuka ${to === "ubah" ? "Ubah duty" : "Tetapan"}:`,
                          );
                          if (j === null) return;
                          if (j !== Jl)
                            return void uiAlert(
                              "Kata Laluan Salah! Hanya Admin Master sahaja yang dibenarkan membuka halaman ini.",
                            );
                          S(!0);
                        }
                        P(to);
                      },
                      onLeave: async () => {
                        if (
                          lf &&
                          !(await uiConfirm(
                            "Ada perubahan yang belum disimpan. Kalau log keluar sekarang, perubahan itu hilang.\n\nLog keluar juga?",
                          ))
                        )
                          return;
                        (ki(!1), signOut(), w(!1), S(!1), P("ganti"));
                      },
                    }),
                    c.selenggara &&
                      D.createElement(
                        "p",
                        { className: "dm-tutup-nota", role: "status" },
                        "Mod penyelenggaraan sedang hidup. Cikgu belum boleh melihat jadual. Matikan di Tetapan bila siap.",
                      ),
                    // these two stay in place when hidden, so that a half-done list is still there on the way back
                    D.createElement(
                      "div",
                      { hidden: M !== "ganti" },
                      D.createElement(SubPanel, {
                        slots: s,
                        subs,
                        teachers: i,
                        settings: c,
                        now,
                      }),
                    ),
                    D.createElement(
                      "div",
                      { hidden: M !== "jadual" },
                      D.createElement(TimetablePanel, {
                        slots: fillAllOf(s, i),
                        teachers: i,
                        now,
                        on: M === "jadual",
                      }),
                    ),
                    M === "arrival" &&
                      D.createElement(ArrivalPanel, {
                        slots: s,
                        teachers: i,
                        now,
                        onPlaces: (l) => {
                          yr(putArrival(Gt, l));
                          qr && Rr(putArrival(qr, l));
                        },
                      }),
                    M === "jumaat" &&
                      D.createElement(FridayPanel, {
                        slots: s,
                        teachers: i,
                        now,
                        onSaved: (l) => {
                          yr(putFriday(Gt, l));
                          qr && Rr(putFriday(qr, l));
                        },
                      }),
                    M === "ubah" &&
                      T &&
                      D.createElement(ChangePanel, {
                        slots: s,
                        teachers: i,
                        settings: c,
                        cats: Wf,
                        waiting: hl || lf,
                        onDone: (v) => {
                          (yr(copy(v.slots)), yi(copy(v.teachers)));
                          (Rr(copy(v.slots)), rr(copy(v.teachers)));
                          (fn(copy(v.settings)), Ss(copy(v.settings)));
                          (Ia(v.at), as(v.at), E("synced"));
                        },
                      }),
                    M === "slots" &&
                      D.createElement(DraftPanel, {
                        changed: hl,
                        unsaved: lf,
                        busy: h,
                        published: Ru(Sa),
                        onArrange: arrangeAll,
                        onFill: fillAll,
                        onPreview: () => {
                          ki(!0);
                          r("dashboard");
                        },
                        onPublish: Fi,
                        onSave: ho,
                        onDiscard: Ei,
                        I: {
                          arrange: Ha,
                          eye: kM,
                          send: K_,
                          save: VM,
                          undo: wp,
                        },
                      }),
                    M === "slots" &&
                      D.createElement(RuleCheck, {
                        slots: Gt,
                        teachers: Xt,
                        onChange: yr,
                      }),
                    M === "slots" &&
                      x.jsx("div", {
                        className:
                          "bg-white p-8 rounded-[3rem] border border-zinc-200 shadow-xl space-y-10 animate-slide-up",
                        children: Wf.filter(
                          (j) => !["arrival", "program"].includes(j.id),
                        ).map((j) =>
                          x.jsxs(
                            "div",
                            {
                              className:
                                "border border-zinc-100 rounded-3xl overflow-hidden shadow-sm",
                              children: [
                                x.jsxs("div", {
                                  className: `px-6 py-5 font-bold uppercase text-[10px] tracking-widest ${j.color.replace("blue-600", "zinc-900").replace("yellow-400", "amber-400")} flex justify-between items-center border-b border-zinc-100`,
                                  children: [
                                    x.jsx("span", {
                                      className: "font-display",
                                      children: j.name,
                                    }),
                                    x.jsx("button", {
                                      onClick: () =>
                                        yr([
                                          ...Gt,
                                          {
                                            id: `s-${Date.now()}`,
                                            categoryId: j.id,
                                            day: "Monday",
                                            time: "8:00 am",
                                            location: "Gate",
                                            group: "All",
                                            teacherIds: [],
                                          },
                                        ]),
                                      className:
                                        "bg-white/20 p-2.5 rounded-xl hover:bg-white/30 transition-colors shadow-sm",
                                      children: x.jsx(FM, { size: 20 }),
                                    }),
                                  ],
                                }),
                                j.id === "arrival" &&
                                  x.jsxs("div", {
                                    className:
                                      "bg-amber-50 p-6 m-6 rounded-2xl border border-amber-100 space-y-4 shadow-sm",
                                    children: [
                                      x.jsxs("div", {
                                        className: "flex flex-col gap-1",
                                        children: [
                                          x.jsx("h4", {
                                            className:
                                              "text-xs font-black uppercase text-amber-800 tracking-wider",
                                            children:
                                              "PENJANA TARIKH SEMINGGU & ROTASI ADIL",
                                          }),
                                          x.jsx("p", {
                                            className:
                                              "text-[10px] text-amber-600 font-bold leading-normal",
                                            children:
                                              "Masukkan tarikh Hari Isnin untuk minggu tersebut. Sistem akan mengira tarikh Isnin–Jumaat serta mengagihkan giliran guru secara rawak & adil (rotasi) kepada semua guru yang berdaftar.",
                                          }),
                                        ],
                                      }),
                                      x.jsxs("div", {
                                        className:
                                          "flex flex-wrap items-end gap-4",
                                        children: [
                                          x.jsxs("div", {
                                            className:
                                              "flex flex-col gap-1.5 shrink-0",
                                            children: [
                                              x.jsx("label", {
                                                className:
                                                  "text-[9px] font-black uppercase text-amber-700 tracking-widest",
                                                children: "Tarikh Isnin Mula",
                                              }),
                                              x.jsx("input", {
                                                type: "date",
                                                className:
                                                  "p-3 bg-white hover:bg-zinc-50 rounded-xl text-xs font-bold border border-amber-300 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer shadow-sm",
                                                value: Ds,
                                                onChange: (Y) =>
                                                  Ns(Y.target.value),
                                              }),
                                            ],
                                          }),
                                          x.jsxs("button", {
                                            onClick: Vn,
                                            className:
                                              "bg-amber-500 hover:bg-amber-600 text-white font-black uppercase text-[10px] tracking-wider px-6 py-3.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-2 border border-amber-600",
                                            children: [
                                              x.jsx(Ha, { size: 14 }),
                                              x.jsx("span", {
                                                children: "JANA & ROTASI ADIL",
                                              }),
                                            ],
                                          }),
                                          x.jsxs("button", {
                                            onClick: ra,
                                            className:
                                              "text-amber-700 hover:text-amber-950 font-bold uppercase text-[9px] tracking-wider px-4 py-3.5 rounded-xl transition-all hover:bg-amber-100 flex items-center gap-1 border border-dashed border-amber-200 ml-auto",
                                            title:
                                              "Padam rekod giliran (mula semula dari 0)",
                                            children: [
                                              x.jsx(wp, { size: 12 }),
                                              x.jsx("span", {
                                                children: "RESET GILIRAN",
                                              }),
                                            ],
                                          }),
                                        ],
                                      }),
                                    ],
                                  }),
                                x.jsx("div", {
                                  className: "divide-y divide-zinc-50",
                                  children: Gt.filter(
                                    (Y) =>
                                      Y.categoryId === j.id && !isFriday(Y),
                                  ).map((Y) =>
                                    x.jsxs(
                                      "div",
                                      {
                                        className:
                                          "p-8 hover:bg-zinc-50/50 transition-colors",
                                        children: [
                                          x.jsxs("div", {
                                            className:
                                              "grid grid-cols-1 md:grid-cols-5 gap-6 mb-6",
                                            children: [
                                              j.id === "arrival"
                                                ? x.jsxs("div", {
                                                    className:
                                                      "flex flex-col gap-2",
                                                    children: [
                                                      x.jsx("label", {
                                                        className:
                                                          "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                        children:
                                                          "Tarikh Tugasan",
                                                      }),
                                                      x.jsx("input", {
                                                        type: "date",
                                                        className:
                                                          "p-4 bg-zinc-50 rounded-2xl text-xs font-bold border border-zinc-200 outline-none focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all",
                                                        value: Y.date || "",
                                                        onChange: (ee) => {
                                                          const Ce =
                                                              ee.target.value,
                                                            de = na(Ce);
                                                          yr(
                                                            Gt.map((Te) =>
                                                              Te.id === Y.id
                                                                ? {
                                                                    ...Te,
                                                                    date: Ce,
                                                                    day: de,
                                                                  }
                                                                : Te,
                                                            ),
                                                          );
                                                        },
                                                      }),
                                                    ],
                                                  })
                                                : x.jsxs("div", {
                                                    className:
                                                      "flex flex-col gap-2",
                                                    children: [
                                                      x.jsx("label", {
                                                        className:
                                                          "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                        children: "Hari",
                                                      }),
                                                      x.jsxs("select", {
                                                        className:
                                                          "p-4 bg-zinc-50 rounded-2xl text-xs font-bold border border-zinc-200 outline-none focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all",
                                                        value: Y.day,
                                                        onChange: (ee) =>
                                                          yr(
                                                            Gt.map((Ce) =>
                                                              Ce.id === Y.id
                                                                ? {
                                                                    ...Ce,
                                                                    day: ee
                                                                      .target
                                                                      .value,
                                                                  }
                                                                : Ce,
                                                            ),
                                                          ),
                                                        children: [
                                                          " ",
                                                          ps.map((ee) =>
                                                            x.jsx(
                                                              "option",
                                                              {
                                                                value: ee,
                                                                children: ee,
                                                              },
                                                              ee,
                                                            ),
                                                          ),
                                                          " ",
                                                        ],
                                                      }),
                                                    ],
                                                  }),
                                              x.jsxs("div", {
                                                className:
                                                  "flex flex-col gap-2",
                                                children: [
                                                  x.jsx("label", {
                                                    className:
                                                      "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                    children: "Masa",
                                                  }),
                                                  x.jsx("input", {
                                                    className:
                                                      "p-4 bg-zinc-50 rounded-2xl text-xs font-bold border border-zinc-200 outline-none focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all",
                                                    value: Y.time,
                                                    onChange: (ee) =>
                                                      yr(
                                                        Gt.map((Ce) =>
                                                          Ce.id === Y.id
                                                            ? {
                                                                ...Ce,
                                                                time: ee.target
                                                                  .value,
                                                              }
                                                            : Ce,
                                                        ),
                                                      ),
                                                  }),
                                                ],
                                              }),
                                              x.jsxs("div", {
                                                className:
                                                  "flex flex-col gap-2",
                                                children: [
                                                  x.jsx("label", {
                                                    className:
                                                      "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                    children: "Lokasi",
                                                  }),
                                                  x.jsx("input", {
                                                    className:
                                                      "p-4 bg-zinc-50 rounded-2xl text-xs font-bold border border-zinc-200 outline-none focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all",
                                                    value: Y.location,
                                                    onChange: (ee) =>
                                                      yr(
                                                        Gt.map((Ce) =>
                                                          Ce.id === Y.id
                                                            ? {
                                                                ...Ce,
                                                                location:
                                                                  ee.target
                                                                    .value,
                                                              }
                                                            : Ce,
                                                        ),
                                                      ),
                                                  }),
                                                ],
                                              }),
                                              x.jsxs("div", {
                                                className:
                                                  "flex flex-col gap-2",
                                                children: [
                                                  x.jsx("label", {
                                                    className:
                                                      "text-[9px] font-bold text-zinc-400 uppercase tracking-widest",
                                                    children: "Level",
                                                  }),
                                                  x.jsx("input", {
                                                    className:
                                                      "p-4 bg-zinc-50 rounded-2xl text-xs font-bold border border-zinc-200 outline-none focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all",
                                                    value: Y.level || "",
                                                    onChange: (ee) =>
                                                      yr(
                                                        Gt.map((Ce) =>
                                                          Ce.id === Y.id
                                                            ? {
                                                                ...Ce,
                                                                level:
                                                                  ee.target
                                                                    .value,
                                                              }
                                                            : Ce,
                                                        ),
                                                      ),
                                                    placeholder: "e.g. Level 1",
                                                  }),
                                                ],
                                              }),
                                              x.jsx("div", {
                                                className:
                                                  "md:col-span-1 flex items-end justify-between gap-4",
                                                children: x.jsx("button", {
                                                  onClick: () =>
                                                    yr(
                                                      Gt.filter(
                                                        (ee) => ee.id !== Y.id,
                                                      ),
                                                    ),
                                                  className:
                                                    "text-red-500 p-3.5 hover:bg-red-50 rounded-2xl transition-colors border border-transparent hover:border-red-100 shadow-sm bg-white",
                                                  children: x.jsx(zM, {
                                                    size: 20,
                                                  }),
                                                }),
                                              }),
                                            ],
                                          }),
                                          x.jsxs("div", {
                                            className: "flex flex-col gap-3",
                                            children: [
                                              x.jsx("label", {
                                                className:
                                                  "text-[9px] font-bold text-zinc-400 uppercase tracking-widest ml-1",
                                                children: menOnly(Y)
                                                  ? "Pilih Guru Bertugas (lelaki sahaja)"
                                                  : "Pilih Guru Bertugas",
                                              }),
                                              x.jsx("div", {
                                                className:
                                                  "flex flex-wrap gap-2 p-4 bg-zinc-50/50 rounded-2xl border border-zinc-100",
                                                children: Xt.filter(
                                                  (ee) =>
                                                    mayDo(Y, ee) ||
                                                    Y.teacherIds.includes(
                                                      ee.id,
                                                    ),
                                                )
                                                  .sort((ee, Ce) =>
                                                    ee.name.localeCompare(
                                                      Ce.name,
                                                    ),
                                                  )
                                                  .map((ee) =>
                                                    x.jsx(
                                                      "button",
                                                      {
                                                        onClick: () => {
                                                          const Ce =
                                                            Y.teacherIds.includes(
                                                              ee.id,
                                                            )
                                                              ? Y.teacherIds.filter(
                                                                  (de) =>
                                                                    de !==
                                                                    ee.id,
                                                                )
                                                              : [
                                                                  ...Y.teacherIds,
                                                                  ee.id,
                                                                ];
                                                          yr(
                                                            Gt.map((de) =>
                                                              de.id === Y.id
                                                                ? {
                                                                    ...de,
                                                                    teacherIds:
                                                                      Ce,
                                                                  }
                                                                : de,
                                                            ),
                                                          );
                                                        },
                                                        className: `px-3 py-1.5 rounded-xl text-[9px] font-bold border transition-all ${Y.teacherIds.includes(ee.id) ? "bg-zinc-900 text-white shadow-md border-zinc-900" : "bg-white text-zinc-400 hover:text-zinc-600 border-zinc-200 hover:border-zinc-300 shadow-sm"}`,
                                                        children: ee.name,
                                                      },
                                                      ee.id,
                                                    ),
                                                  ),
                                              }),
                                            ],
                                          }),
                                          D.createElement(NeedRow, {
                                            slot: Y,
                                            onChange: (q) =>
                                              yr(
                                                Gt.map((de) =>
                                                  de.id === Y.id ? q : de,
                                                ),
                                              ),
                                          }),
                                          D.createElement(FixedRow, {
                                            slot: Y,
                                            teachers: Xt,
                                            onChange: (q) =>
                                              yr(
                                                Gt.map((de) =>
                                                  de.id === Y.id ? q : de,
                                                ),
                                              ),
                                          }),
                                          j.id === "arrival" &&
                                            Y.date &&
                                            x.jsxs("div", {
                                              className:
                                                "text-[9px] font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-xl w-fit uppercase mt-4 border border-blue-100 shadow-sm",
                                              children: [
                                                "Auto-Generated Day: ",
                                                Y.day,
                                              ],
                                            }),
                                        ],
                                      },
                                      Y.id,
                                    ),
                                  ),
                                }),
                              ],
                            },
                            j.id,
                          ),
                        ),
                      }),
                    M === "teachers" &&
                      x.jsxs("div", {
                        className:
                          "bg-white p-8 rounded-[3rem] border border-zinc-200 shadow-xl space-y-8 animate-slide-up",
                        children: [
                          x.jsxs("div", {
                            className:
                              "flex flex-wrap items-center justify-between gap-4",
                            children: [
                              x.jsx("h3", {
                                className:
                                  "text-xl font-bold font-display uppercase tracking-tight text-zinc-900",
                                children: "Nama cikgu",
                              }),
                              x.jsxs("button", {
                                onClick: async () => {
                                  const j = await uiPrompt("Nama Guru:");
                                  j &&
                                    yi([
                                      ...Xt,
                                      {
                                        id: `t-${Date.now()}`,
                                        name: namaKemas(j),
                                        role: "Teacher",
                                      },
                                    ]);
                                },
                                className:
                                  "bg-zinc-900 text-white px-8 py-4 rounded-2xl text-[10px] font-bold uppercase shadow-lg hover:bg-zinc-800 transition-all flex items-center gap-2",
                                children: [
                                  x.jsx(FM, { size: 16 }),
                                  " Tambah cikgu",
                                ],
                              }),
                            ],
                          }),
                          D.createElement(
                            "p",
                            { className: "dm-bantu" },
                            'Cikgu keluar atau baru masuk? Hapus atau tambah nama di sini, kemudian pergi ke Susun duty dan tekan "Isi yang lompong sahaja". Duty cikgu lain tidak disentuh. "Ringan" bermaksud cikgu itu diutamakan untuk duty paling sedikit.',
                          ),
                          x.jsx("div", {
                            className:
                              "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6",
                            children: [...Xt]
                              .sort((j, Y) => j.name.localeCompare(Y.name))
                              .map((j) =>
                                x.jsxs(
                                  "div",
                                  {
                                    className:
                                      "dm-orang p-4 sm:p-5 bg-zinc-50 rounded-2xl sm:rounded-3xl flex justify-between items-center border border-zinc-200 hover:border-blue-500 hover:bg-white hover:shadow-lg transition-all group",
                                    children: [
                                      x.jsxs("div", {
                                        className:
                                          "flex items-center gap-3 flex-1 overflow-hidden",
                                        children: [
                                          x.jsx("div", {
                                            className:
                                              "w-8 h-8 sm:w-10 sm:h-10 bg-white rounded-xl sm:rounded-2xl flex items-center justify-center border border-zinc-200 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors shrink-0",
                                            children: x.jsx(Are, {
                                              size: 18,
                                              className:
                                                "text-zinc-400 group-hover:text-blue-500",
                                            }),
                                          }),
                                          x.jsx("div", {
                                            className: "flex flex-col min-w-0",
                                            children: x.jsxs("div", {
                                              className:
                                                "flex items-center gap-2",
                                              children: [
                                                x.jsx("span", {
                                                  className: "dm-nama",
                                                  children: j.name,
                                                }),
                                                x.jsx("button", {
                                                  onClick: async () => {
                                                    const Y = await uiPrompt(
                                                      "Rename Guru:",
                                                      j.name,
                                                    );
                                                    Y &&
                                                      Y.trim() !== "" &&
                                                      yi(
                                                        Xt.map((ee) =>
                                                          ee.id === j.id
                                                            ? {
                                                                ...ee,
                                                                name: namaKemas(
                                                                  Y,
                                                                ),
                                                              }
                                                            : ee,
                                                        ),
                                                      );
                                                  },
                                                  className: "dm-tukar",
                                                  title: "Rename",
                                                  children: "Tukar nama",
                                                }),
                                              ],
                                            }),
                                          }),
                                        ],
                                      }),
                                      D.createElement(
                                        "button",
                                        {
                                          type: "button",
                                          className: "dm-ringan",
                                          "aria-pressed": !!j.light,
                                          title:
                                            "Utamakan cikgu ini untuk duty paling sedikit",
                                          onClick: () =>
                                            yi(
                                              Xt.map((ee) =>
                                                ee.id === j.id
                                                  ? { ...ee, light: !ee.light }
                                                  : ee,
                                              ),
                                            ),
                                        },
                                        "Ringan",
                                      ),
                                      x.jsx("button", {
                                        "aria-label": `Hapus ${j.name}`,
                                        onClick: async () => {
                                          (await uiConfirm(
                                            `Hapus ${j.name}?\n\nDuty cikgu ini jadi lompong. Isi semula di Susun duty dengan butang "Isi yang lompong sahaja", kemudian Terbitkan.`,
                                          )) &&
                                            (yi(
                                              Xt.filter((Y) => Y.id !== j.id),
                                            ),
                                            yr(
                                              Gt.map((Y) => ({
                                                ...Y,
                                                teacherIds: Y.teacherIds.filter(
                                                  (ee) => ee !== j.id,
                                                ),
                                              })),
                                            ));
                                        },
                                        className:
                                          "text-zinc-300 hover:text-red-500 p-2 sm:p-2.5 transition-colors bg-white rounded-lg sm:rounded-xl border border-zinc-100 group-hover:border-red-100 shrink-0 ml-2",
                                        children: x.jsx(zM, { size: 16 }),
                                      }),
                                    ],
                                  },
                                  j.id,
                                ),
                              ),
                          }),
                        ],
                      }),
                    M === "settings" &&
                      x.jsx("div", {
                        className:
                          "bg-white p-10 rounded-[3.5rem] border border-zinc-200 shadow-xl space-y-12 animate-slide-up",
                        children: x.jsxs("div", {
                          className: "grid grid-cols-1 md:grid-cols-2 gap-10",
                          children: [
                            D.createElement(MaintenanceCard, {
                              key: "selenggara",
                              on: !!c.selenggara,
                              onSaved: (selenggara) => {
                                const put = (v) => v && { ...v, selenggara };
                                (fn(put), Ss(put));
                              },
                            }),
                            D.createElement(MaintenanceColour, {
                              key: "warna",
                              value: c.selenggara_warna || "",
                              logo: c.logoUrl,
                              onSaved: (selenggara_warna) => {
                                const put = (v) =>
                                  v && { ...v, selenggara_warna };
                                (fn(put), Ss(put));
                              },
                            }),
                            D.createElement(AdminEmails, { key: "emel" }),
                            D.createElement(WeatherCard, {
                              key: "cuaca",
                              settings: rt,
                              onChange: fn,
                            }),
                            D.createElement(BotCard, {
                              key: "muka",
                              settings: rt,
                              onChange: fn,
                            }),
                            D.createElement(ZuhurCard, {
                              key: "zuhur",
                              settings: rt,
                              onChange: fn,
                            }),
                            D.createElement(RulesCard, {
                              key: "rules",
                              settings: rt,
                              onChange: fn,
                            }),
                            x.jsxs("div", {
                              className: "space-y-6",
                              children: [
                                x.jsx("h4", {
                                  className:
                                    "text-[10px] font-black uppercase text-zinc-900 tracking-widest border-l-4 border-blue-600 pl-4",
                                  children: "Base Configuration",
                                }),
                                x.jsxs("div", {
                                  className: "space-y-4",
                                  children: [
                                    x.jsxs("div", {
                                      children: [
                                        x.jsx("label", {
                                          className:
                                            "text-[8px] sm:text-[10px] font-bold uppercase text-zinc-400 block mb-1 sm:mb-2 ml-1 tracking-wider",
                                          children: "School Name",
                                        }),
                                        x.jsx("input", {
                                          className:
                                            "w-full p-4 sm:p-5 bg-zinc-50 rounded-xl sm:rounded-2xl font-bold text-[11px] sm:text-xs border border-zinc-200 focus:ring-4 ring-blue-500/5 focus:border-blue-500 outline-none transition-all shadow-inner",
                                          value: rt.schoolName,
                                          onChange: (j) =>
                                            fn({
                                              ...rt,
                                              schoolName: j.target.value,
                                            }),
                                        }),
                                      ],
                                    }),
                                    null,
                                    null,
                                  ],
                                }),
                              ],
                            }),
                            x.jsxs("div", {
                              className: "space-y-6",
                              children: [
                                x.jsx("h4", {
                                  className:
                                    "text-[10px] font-black uppercase text-zinc-900 tracking-widest border-l-4 border-blue-600 pl-4",
                                  children: "Dashboard Appearance",
                                }),
                                x.jsxs("div", {
                                  className: "space-y-4",
                                  children: [
                                    x.jsxs("div", {
                                      children: [
                                        x.jsx("label", {
                                          className:
                                            "text-[10px] font-bold uppercase text-zinc-400 block mb-2 ml-1 tracking-wider",
                                          children: "Master Title",
                                        }),
                                        x.jsx("input", {
                                          className:
                                            "w-full p-5 bg-zinc-50 rounded-2xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-blue-500/5 focus:border-blue-500 outline-none transition-all shadow-inner font-display",
                                          value: rt.masterTitle,
                                          onChange: (j) =>
                                            fn({
                                              ...rt,
                                              masterTitle: j.target.value,
                                            }),
                                          placeholder: "e.g. DUTY MASTER",
                                        }),
                                      ],
                                    }),
                                    x.jsxs("div", {
                                      children: [
                                        x.jsx("label", {
                                          className:
                                            "text-[10px] font-bold uppercase text-zinc-400 block mb-2 ml-1 tracking-wider",
                                          children: "Master Subtitle",
                                        }),
                                        x.jsx("input", {
                                          className:
                                            "w-full p-5 bg-zinc-50 rounded-2xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-blue-500/5 focus:border-blue-500 outline-none transition-all shadow-inner font-display",
                                          value: rt.masterSubtitle,
                                          onChange: (j) =>
                                            fn({
                                              ...rt,
                                              masterSubtitle: j.target.value,
                                            }),
                                          placeholder: "e.g. SEMUA GURU",
                                        }),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            x.jsxs("div", {
                              className: "space-y-6",
                              children: [
                                x.jsx("h4", {
                                  className:
                                    "text-[10px] font-black uppercase text-zinc-900 tracking-widest border-l-4 border-blue-600 pl-4",
                                  children: "Media Assets",
                                }),
                                x.jsxs("div", {
                                  className: "space-y-4",
                                  children: [
                                    x.jsxs("div", {
                                      className: "relative",
                                      children: [
                                        x.jsx("label", {
                                          className:
                                            "text-[10px] font-bold uppercase text-zinc-400 block mb-2 ml-1 tracking-wider",
                                          children: "Music (YouTube URL)",
                                        }),
                                        x.jsxs("div", {
                                          className: "dm-music flex gap-2",
                                          children: [
                                            x.jsx("input", {
                                              className:
                                                "flex-1 p-5 bg-zinc-50 rounded-2xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-blue-500/5 focus:border-blue-500 outline-none transition-all shadow-inner",
                                              value: rt.musicUrl,
                                              onChange: (j) =>
                                                fn({
                                                  ...rt,
                                                  musicUrl: j.target.value,
                                                }),
                                              placeholder:
                                                "https://youtube.com/...",
                                            }),
                                            x.jsx("button", {
                                              onClick: () => {
                                                (O(!0),
                                                  uiAlert(
                                                    "Mencuba memainkan musik...",
                                                  ));
                                              },
                                              className:
                                                "p-5 bg-white text-zinc-900 rounded-2xl border border-zinc-200 hover:bg-zinc-50 transition-all shadow-sm",
                                              title: "Test Audio",
                                              children: x.jsx(Tp, { size: 24 }),
                                            }),
                                          ],
                                        }),
                                        D.createElement(
                                          "label",
                                          {
                                            key: "aras",
                                            className: "dm-aras",
                                          },
                                          D.createElement(
                                            "span",
                                            null,
                                            "Suara asal untuk semua orang",
                                          ),
                                          D.createElement(
                                            "b",
                                            null,
                                            usualVolume(rt) + "%",
                                          ),
                                          D.createElement("input", {
                                            type: "range",
                                            min: 0,
                                            max: 100,
                                            step: 5,
                                            value: usualVolume(rt),
                                            onChange: (e) => {
                                              const v = +e.target.value;
                                              fn({
                                                ...rt,
                                                muzik_aras: String(v),
                                              });
                                              G(v);
                                              Ne(v);
                                            },
                                          }),
                                        ),
                                      ],
                                    }),
                                    x.jsxs("div", {
                                      children: [
                                        x.jsx("label", {
                                          className:
                                            "text-[10px] font-bold uppercase text-zinc-400 block mb-2 ml-1 tracking-wider",
                                          children:
                                            "Background URL (Image/Video)",
                                        }),
                                        x.jsx("input", {
                                          className:
                                            "w-full p-5 bg-zinc-50 rounded-2xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-blue-500/5 focus:border-blue-500 outline-none transition-all shadow-inner",
                                          value: rt.backgroundUrl,
                                          onChange: (j) =>
                                            fn({
                                              ...rt,
                                              backgroundUrl: j.target.value,
                                            }),
                                        }),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            x.jsxs("div", {
                              className: "space-y-6",
                              children: [
                                x.jsx("h4", {
                                  className:
                                    "text-[10px] font-black uppercase text-zinc-900 tracking-widest border-l-4 border-blue-600 pl-4",
                                  children: "Brand Identity",
                                }),
                                x.jsxs("div", {
                                  className:
                                    "p-8 bg-zinc-50 rounded-3xl border border-zinc-200 space-y-6",
                                  children: [
                                    x.jsx("label", {
                                      className:
                                        "text-[10px] font-bold uppercase text-zinc-400 block mb-2 ml-1",
                                      children: "App Logo",
                                    }),
                                    x.jsxs("div", {
                                      className:
                                        "dm-logo flex items-center gap-8",
                                      children: [
                                        x.jsx("div", {
                                          className: "p-2",
                                          children: x.jsx("img", {
                                            src: rt.logoUrl,
                                            className:
                                              "w-24 h-24 object-contain",
                                            alt: "Logo Preview",
                                          }),
                                        }),
                                        x.jsxs("div", {
                                          className: "space-y-4",
                                          children: [
                                            x.jsx("p", {
                                              className:
                                                "text-[10px] text-zinc-400 leading-relaxed font-medium",
                                              children:
                                                "Upload a square logo (e.g. 512x512). This will be used as the site icon and welcome logo.",
                                            }),
                                            x.jsx("input", {
                                              type: "file",
                                              className:
                                                "text-[10px] file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:font-black file:bg-zinc-900 file:text-white hover:file:bg-zinc-800 cursor-pointer",
                                              onChange: async (j) => {
                                                var ee;
                                                const Y =
                                                  (ee = j.target.files) == null
                                                    ? void 0
                                                    : ee[0];
                                                if (Y)
                                                  if (
                                                    (await askMaster(
                                                      "Sila masukkan Kata Laluan Admin Master untuk memuat naik logo baru:",
                                                    )) === Jl
                                                  ) {
                                                    const de = await ia(Y, 400);
                                                    (fn({ ...rt, logoUrl: de }),
                                                      uiAlert(
                                                        "Logo berjaya ditukar! Sila ketik butang 'Simpan Perubahan' di bahagian bawah untuk menyimpan ke Google Sheet.",
                                                      ));
                                                  } else
                                                    (uiAlert(
                                                      "Kata Laluan Salah! Hanya Admin Master sahaja yang dibenarkan menukar logo.",
                                                    ),
                                                      (j.target.value = ""));
                                              },
                                            }),
                                          ],
                                        }),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            x.jsxs("div", {
                              className:
                                "space-y-6 md:col-span-2 bg-zinc-50/50 p-8 sm:p-10 rounded-[2.5rem] border border-zinc-200",
                              children: [
                                x.jsxs("h4", {
                                  className:
                                    "text-[10px] font-black uppercase text-zinc-900 tracking-widest border-l-4 border-amber-500 pl-4 flex items-center gap-2",
                                  children: [
                                    x.jsx(Ha, {
                                      size: 16,
                                      className: "text-amber-500",
                                    }),
                                    "Tetapan Bunga Api (Fireworks Celebration)",
                                  ],
                                }),
                                x.jsxs("div", {
                                  className:
                                    "grid grid-cols-1 md:grid-cols-2 gap-8",
                                  children: [
                                    x.jsxs("div", {
                                      className: "space-y-6",
                                      children: [
                                        x.jsxs("div", {
                                          children: [
                                            x.jsx("label", {
                                              className:
                                                "text-[10px] font-bold uppercase text-zinc-400 block mb-2.5 ml-1 tracking-wider",
                                              children:
                                                "Status Kesan Bunga Api",
                                            }),
                                            x.jsxs("div", {
                                              className:
                                                "flex flex-wrap items-center gap-3",
                                              children: [
                                                x.jsx("button", {
                                                  type: "button",
                                                  onClick: () =>
                                                    fn({
                                                      ...rt,
                                                      fireworksEnabled:
                                                        !rt.fireworksEnabled,
                                                    }),
                                                  className: `px-6 py-3.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border shadow-sm cursor-pointer ${rt.fireworksEnabled ? "bg-emerald-500 text-white border-emerald-600 shadow-emerald-500/10" : "bg-zinc-200 text-zinc-600 border-zinc-300"}`,
                                                  children: rt.fireworksEnabled
                                                    ? "AKTIF (ON)"
                                                    : "TIDAK AKTIF (OFF)",
                                                }),
                                                x.jsx("span", {
                                                  className:
                                                    "text-[9px] font-bold text-zinc-400 uppercase tracking-wide",
                                                  children: rt.fireworksEnabled
                                                    ? "Bunga api aktif"
                                                    : "Animasi dimatikan",
                                                }),
                                              ],
                                            }),
                                          ],
                                        }),
                                        x.jsxs("div", {
                                          children: [
                                            x.jsx("label", {
                                              className:
                                                "text-[10px] font-bold uppercase text-zinc-400 block mb-2.5 ml-1 tracking-wider",
                                              children: "Tempoh Bermain (Saat)",
                                            }),
                                            x.jsxs("div", {
                                              className:
                                                "flex items-center gap-2",
                                              children: [
                                                x.jsx("input", {
                                                  type: "number",
                                                  min: "1",
                                                  max: "60",
                                                  className:
                                                    "p-4 bg-white rounded-xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-amber-500/5 focus:border-amber-500 outline-none transition-all shadow-inner w-32",
                                                  value:
                                                    rt.fireworksDuration ?? 10,
                                                  onChange: (j) => {
                                                    const Y =
                                                      parseInt(
                                                        j.target.value,
                                                      ) || 10;
                                                    fn({
                                                      ...rt,
                                                      fireworksDuration: Y,
                                                    });
                                                  },
                                                }),
                                                x.jsx("span", {
                                                  className:
                                                    "text-[10px] font-bold text-zinc-500 uppercase tracking-widest",
                                                  children: "SAAT (MAX 60s)",
                                                }),
                                              ],
                                            }),
                                          ],
                                        }),
                                      ],
                                    }),
                                    x.jsxs("div", {
                                      className: "space-y-6",
                                      children: [
                                        x.jsxs("div", {
                                          children: [
                                            x.jsx("label", {
                                              className:
                                                "text-[10px] font-bold uppercase text-zinc-400 block mb-2.5 ml-1 tracking-wider",
                                              children:
                                                "Jenis Letupan Bunga Api",
                                            }),
                                            x.jsxs("select", {
                                              className:
                                                "w-full p-4 bg-white rounded-xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-amber-500/5 focus:border-amber-500 outline-none transition-all shadow-inner cursor-pointer",
                                              value: rt.fireworksType ?? "dots",
                                              onChange: (j) =>
                                                fn({
                                                  ...rt,
                                                  fireworksType: j.target.value,
                                                }),
                                              children: [
                                                x.jsx("option", {
                                                  value: "dots",
                                                  children:
                                                    "BEBOLA RAINBOW (STANDARD DOTS)",
                                                }),
                                                x.jsx("option", {
                                                  value: "emojis",
                                                  children:
                                                    "EMOJI / SYMBOL TEKS (CUSTOM TEXT)",
                                                }),
                                                x.jsx("option", {
                                                  value: "image",
                                                  children:
                                                    "GAMBAR KUSTOM (UPLOADED IMAGE)",
                                                }),
                                              ],
                                            }),
                                          ],
                                        }),
                                        rt.fireworksType === "emojis" &&
                                          x.jsxs("div", {
                                            className:
                                              "space-y-3 animate-fadeIn",
                                            children: [
                                              x.jsx("label", {
                                                className:
                                                  "text-[10px] font-bold uppercase text-zinc-400 block ml-1 tracking-wider",
                                                children:
                                                  "Emoji / Karakter Letupan",
                                              }),
                                              x.jsx("input", {
                                                type: "text",
                                                maxLength: 10,
                                                className:
                                                  "w-full p-4 bg-white rounded-xl font-bold text-xs border border-zinc-200 focus:ring-4 ring-amber-500/5 focus:border-amber-500 outline-none transition-all shadow-inner",
                                                value:
                                                  rt.fireworksEmoji ?? "✨",
                                                onChange: (j) =>
                                                  fn({
                                                    ...rt,
                                                    fireworksEmoji:
                                                      j.target.value,
                                                  }),
                                                placeholder:
                                                  "Contoh: ✨, ⭐, 🏆, ⚽, ❤️",
                                              }),
                                              x.jsx("div", {
                                                className:
                                                  "flex flex-wrap gap-2 pt-1.5",
                                                children: [
                                                  "✨",
                                                  "⭐",
                                                  "🏆",
                                                  "⚽",
                                                  "🥇",
                                                  "⚡",
                                                  "🇲🇾",
                                                  "🎓",
                                                ].map((j) =>
                                                  x.jsx(
                                                    "button",
                                                    {
                                                      type: "button",
                                                      onClick: () =>
                                                        fn({
                                                          ...rt,
                                                          fireworksEmoji: j,
                                                        }),
                                                      className:
                                                        "p-2 bg-white hover:bg-zinc-100 rounded-lg border border-zinc-200 text-xs shadow-sm transition-all active:scale-95 cursor-pointer",
                                                      children: j,
                                                    },
                                                    j,
                                                  ),
                                                ),
                                              }),
                                            ],
                                          }),
                                        rt.fireworksType === "image" &&
                                          x.jsxs("div", {
                                            className:
                                              "space-y-4 animate-fadeIn",
                                            children: [
                                              x.jsx("label", {
                                                className:
                                                  "text-[10px] font-bold uppercase text-zinc-400 block ml-1 tracking-wider",
                                                children:
                                                  "Muat Naik Gambar Letupan (Upload Image)",
                                              }),
                                              x.jsxs("div", {
                                                className:
                                                  "p-4 bg-white rounded-2xl border border-zinc-200 space-y-4",
                                                children: [
                                                  rt.fireworksImageUrl
                                                    ? x.jsxs("div", {
                                                        className:
                                                          "flex items-center gap-4",
                                                        children: [
                                                          x.jsx("img", {
                                                            src: rt.fireworksImageUrl,
                                                            className:
                                                              "w-16 h-16 object-contain rounded-lg border border-zinc-100 bg-zinc-50 p-1",
                                                            alt: "Custom Fireworks Shape",
                                                          }),
                                                          x.jsxs("div", {
                                                            className:
                                                              "space-y-1",
                                                            children: [
                                                              x.jsx("p", {
                                                                className:
                                                                  "text-[9px] font-bold text-emerald-600 uppercase",
                                                                children:
                                                                  "GAMBAR DI-UPLOAD",
                                                              }),
                                                              x.jsx("button", {
                                                                type: "button",
                                                                onClick: () =>
                                                                  fn({
                                                                    ...rt,
                                                                    fireworksImageUrl:
                                                                      "",
                                                                  }),
                                                                className:
                                                                  "text-[9px] font-black text-red-500 uppercase hover:underline",
                                                                children:
                                                                  "Padam Gambar",
                                                              }),
                                                            ],
                                                          }),
                                                        ],
                                                      })
                                                    : x.jsx("p", {
                                                        className:
                                                          "text-[9px] text-zinc-400 font-medium",
                                                        children:
                                                          "Tiada gambar kustom. Sila muat naik imej lutsinar (transparent PNG/SVG) kecil di bawah untuk hasil terbaik.",
                                                      }),
                                                  x.jsx("input", {
                                                    type: "file",
                                                    className:
                                                      "text-[10px] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-[9px] file:font-black file:bg-zinc-950 file:text-white hover:file:bg-zinc-800 cursor-pointer w-full",
                                                    onChange: async (j) => {
                                                      var ee;
                                                      const Y =
                                                        (ee = j.target.files) ==
                                                        null
                                                          ? void 0
                                                          : ee[0];
                                                      if (Y) {
                                                        const Ce = await ia(
                                                          Y,
                                                          120,
                                                        );
                                                        fn({
                                                          ...rt,
                                                          fireworksImageUrl: Ce,
                                                        });
                                                      }
                                                    },
                                                  }),
                                                ],
                                              }),
                                            ],
                                          }),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            x.jsx("div", {
                              className:
                                "md:col-span-2 pt-10 border-t border-zinc-100",
                              children: x.jsxs("div", {
                                className:
                                  "bg-red-50 p-10 rounded-[2.5rem] border border-red-100 relative overflow-hidden group",
                                children: [
                                  x.jsx("div", {
                                    className:
                                      "absolute top-0 right-0 w-32 h-32 bg-red-500/5 blur-3xl rounded-full",
                                  }),
                                  x.jsxs("div", {
                                    className: "relative z-10",
                                    children: [
                                      x.jsxs("h4", {
                                        className:
                                          "text-sm font-black uppercase text-red-600 mb-2 tracking-widest flex items-center gap-2 font-display",
                                        children: [
                                          x.jsx(wre, { size: 18 }),
                                          " Danger Zone",
                                        ],
                                      }),
                                      x.jsx("p", {
                                        className:
                                          "text-[10px] text-zinc-500 font-bold uppercase tracking-wider mb-8",
                                        children:
                                          "System reset and maintenance tools",
                                      }),
                                      x.jsxs("div", {
                                        className: "flex flex-wrap gap-4",
                                        children: [
                                          x.jsx("button", {
                                            onClick: async () => {
                                              (await uiConfirm(
                                                "Reset semua tetapan reka bentuk ke asal?",
                                              )) && fn({ ...DEFAULTS });
                                            },
                                            className:
                                              "px-8 py-4 bg-red-600 text-white rounded-2xl text-[10px] font-black uppercase shadow-lg hover:bg-red-700 transition-all border-b-2 border-red-800",
                                            children: "Reset Design Settings",
                                          }),
                                          x.jsx("button", {
                                            onClick: async () => {
                                              (await uiConfirm(
                                                "Segarkan semula data? Perubahan tidak disimpan akan hilang.",
                                              )) && remount();
                                            },
                                            className:
                                              "px-8 py-4 bg-white text-zinc-900 rounded-2xl text-[10px] font-black uppercase border border-zinc-200 hover:bg-zinc-50 transition-all shadow-md active:translate-y-0.5",
                                            children: "Refresh App Data",
                                          }),
                                        ],
                                      }),
                                    ],
                                  }),
                                ],
                              }),
                            }),
                          ],
                        }),
                      }),
                    x.jsxs("div", {
                      className:
                        "dm-bar fixed bottom-6 left-1/2 -translate-x-1/2 z-[110] animate-slide-up flex items-center gap-3 bg-zinc-950/90 backdrop-blur-md p-2.5 sm:p-3 rounded-[2.5rem] shadow-2xl border-2 border-zinc-800 max-w-[95vw]",
                      children: [
                        x.jsxs("button", {
                          onClick: ho,
                          disabled: h,
                          className:
                            "bg-zinc-800 hover:bg-zinc-700 text-amber-300 px-4 sm:px-6 py-3.5 sm:py-4 rounded-[2rem] shadow-lg transition-all text-[10px] sm:text-[11px] font-black uppercase tracking-widest flex items-center gap-2 border border-zinc-700 cursor-pointer active:scale-95 shrink-0",
                          children: [
                            h
                              ? x.jsx(iv, {
                                  className: "animate-spin",
                                  size: 16,
                                })
                              : x.jsx(VM, { size: 16 }),
                            x.jsx("span", { children: "Simpan Draf" }),
                          ],
                        }),
                        x.jsxs("button", {
                          onClick: Fi,
                          disabled: h,
                          className:
                            "bg-emerald-600 hover:bg-emerald-500 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-[2rem] shadow-2xl transition-all text-[10px] sm:text-[11px] font-black uppercase tracking-widest flex items-center gap-2 border-2 border-white/20 cursor-pointer active:scale-95 shrink-0",
                          children: [
                            h
                              ? x.jsx(iv, {
                                  className: "animate-spin",
                                  size: 16,
                                })
                              : x.jsx(K_, { size: 16 }),
                            x.jsx("span", { children: "Terbitkan Jadual" }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
              n === "admin" &&
                !b &&
                x.jsxs("div", {
                  className:
                    "max-w-md mx-auto bg-white p-12 rounded-[3.5rem] shadow-2xl border border-zinc-200 text-center animate-fadeIn mt-12 relative overflow-hidden",
                  children: [
                    x.jsx("div", {
                      className: "absolute top-0 left-0 w-full h-2 bg-zinc-900",
                    }),
                    x.jsx("div", {
                      className:
                        "w-20 h-20 bg-zinc-900 text-white rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 shadow-xl border-4 border-white",
                      children: x.jsx(LM, { size: 36 }),
                    }),
                    x.jsxs("div", {
                      className: "space-y-2 mb-10",
                      children: [
                        x.jsx("h2", {
                          className:
                            "text-3xl font-black uppercase tracking-tight text-zinc-900 font-display",
                          children: "Admin",
                        }),
                        x.jsxs("p", {
                          className:
                            "text-[10px] font-bold text-zinc-400 uppercase tracking-widest leading-relaxed",
                          children: [
                            "Masuk untuk mengurus duty",
                          ],
                        }),
                      ],
                    }),
                    D.createElement(SignIn, { onEnter: Na }),
                  ],
                }),
              ne &&
                x.jsx("div", {
                  className:
                    "fixed inset-0 z-[1000] bg-zinc-950/40 backdrop-blur-sm flex items-center justify-center animate-fadeIn",
                  children: x.jsxs("div", {
                    className:
                      "bg-white p-12 rounded-[4rem] shadow-2xl flex flex-col items-center gap-8 border border-zinc-200",
                    children: [
                      x.jsxs("div", {
                        className: "relative",
                        children: [
                          x.jsx("div", {
                            className:
                              "w-24 h-24 bg-blue-50 rounded-full animate-ping absolute inset-0 opacity-20",
                          }),
                          x.jsx("div", {
                            className:
                              "w-24 h-24 bg-white rounded-full flex items-center justify-center border-4 border-zinc-100 shadow-xl relative z-10",
                            children: x.jsx(iv, {
                              size: 40,
                              className: "text-blue-600 animate-spin",
                            }),
                          }),
                        ],
                      }),
                      x.jsxs("div", {
                        className: "text-center space-y-2",
                        children: [
                          x.jsx("h3", {
                            className:
                              "text-2xl font-black uppercase tracking-tight text-zinc-900 font-display",
                            children: "BISMILLAH",
                          }),
                          x.jsxs("p", {
                            className:
                              "text-[10px] font-bold text-zinc-400 uppercase tracking-widest leading-relaxed",
                            children: [
                              "Sabar itu indah, Sir Akmal sedang usahakan ",
                              x.jsx("br", {}),
                              " dokumen anda dengan teliti.",
                            ],
                          }),
                        ],
                      }),
                    ],
                  }),
                }),
              x.jsx("footer", {
                className:
                  "relative z-10 text-center py-20 opacity-30 no-print",
                children: x.jsxs("p", {
                  className:
                    "text-[8px] font-black uppercase tracking-[0.5em] text-zinc-900 leading-loose",
                  children: [
                    `DUTY SEKOLAH TINTA ${VERSION} `,
                    x.jsx("br", {}),
                    x.jsx("span", {
                      className: "opacity-50",
                      children: "DIJANA OLEH SIR AKMAL",
                    }),
                    x.jsx("a", {
                      className: "g-sumber",
                      href: "https://open-meteo.com/",
                      target: "_blank",
                      rel: "noreferrer",
                      children: "Data cuaca: Open-Meteo.com",
                    }),
                  ],
                }),
              }),
            ],
          }),
          xe &&
            x.jsx("div", {
              className:
                "fixed inset-0 z-[300] bg-zinc-950/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 animate-fadeIn",
              children: x.jsxs("div", {
                className:
                  "bg-white max-w-xl w-full rounded-[2.5rem] sm:rounded-[3.5rem] shadow-2xl text-center relative overflow-hidden border border-zinc-200 animate-slide-up max-h-[90vh] overflow-y-auto",
                children: [
                  x.jsxs("div", {
                    className:
                      "bg-zinc-50 h-32 sm:h-44 flex flex-col items-center justify-center relative overflow-hidden shrink-0 border-b border-zinc-100",
                    children: [
                      x.jsx("div", {
                        className:
                          "absolute inset-0 bg-gradient-to-br from-blue-600/30 to-transparent opacity-50",
                      }),
                      x.jsx("div", {
                        className:
                          "absolute -top-10 -right-10 w-40 h-40 bg-white/5 rounded-full blur-3xl",
                      }),
                      x.jsx("div", {
                        className: "relative z-10 scale-100 sm:scale-110",
                        children: x.jsx("img", {
                          src: c.logoUrl,
                          className: "h-16 w-16 sm:h-24 sm:w-24 object-contain",
                          alt: "Logo",
                        }),
                      }),
                    ],
                  }),
                  x.jsxs("div", {
                    className: "p-6 sm:p-12 space-y-6 sm:space-y-10",
                    children: [
                      x.jsxs("div", {
                        className: "space-y-1.5 sm:space-y-3",
                        children: [
                          x.jsx("p", {
                            className:
                              "text-[7px] sm:text-[10px] font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] text-blue-600",
                            children: "Terima Kasih Kerana Berkhidmat",
                          }),
                          x.jsxs("h2", {
                            className:
                              "text-lg sm:text-3xl font-black uppercase tracking-tighter text-zinc-900 leading-[0.9] sm:leading-tight font-display",
                            children: [
                              "DISMISSAL",
                              x.jsx("br", {}),
                              x.jsx("span", {
                                className:
                                  "text-zinc-400 text-[16px] sm:text-2xl",
                                children: c.masterSubtitle,
                              }),
                            ],
                          }),
                        ],
                      }),
                      x.jsx("div", {
                        className: "relative",
                        children: x.jsxs("div", {
                          className: `p-5 sm:p-8 rounded-[1.5rem] sm:rounded-[2.5rem] border flex flex-col gap-4 sm:gap-5 transition-all shadow-xl ${qn.isWorkingThisWeek ? "bg-emerald-600 text-white border-emerald-700" : "bg-red-600 text-white border-red-700"}`,
                          children: [
                            x.jsxs("div", {
                              className: "flex items-center gap-4 sm:gap-6",
                              children: [
                                x.jsx("div", {
                                  className:
                                    "p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white/10 text-white shadow-inner border border-white/10 shrink-0",
                                  children: qn.isWorkingThisWeek
                                    ? x.jsx(Xf, {
                                        size: 24,
                                        className: "sm:w-8 sm:h-8",
                                      })
                                    : x.jsx(rv, {
                                        size: 24,
                                        className: "sm:w-8 sm:h-8",
                                      }),
                                }),
                                x.jsxs("div", {
                                  className: "text-left",
                                  children: [
                                    x.jsx("p", {
                                      className:
                                        "text-[7px] sm:text-[10px] font-black uppercase opacity-60 leading-none mb-1 sm:mb-2 tracking-widest",
                                      children: "STATUS MINGGU INI:",
                                    }),
                                    x.jsx("h4", {
                                      className:
                                        "text-[17px] sm:text-2xl font-black uppercase tracking-tight font-display leading-tight",
                                      children: qn.isWorkingThisWeek
                                        ? `${c.masterSubtitle} BERTUGAS`
                                        : `${c.masterSubtitle} REHAT`,
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            qn.hasArrivalData &&
                              x.jsxs("div", {
                                className: `text-[8px] sm:text-[10px] font-bold uppercase py-1.5 sm:py-2 px-4 sm:px-5 rounded-full w-fit ${qn.isWorkingThisWeek ? "bg-emerald-800 text-white shadow-lg" : "bg-black/20 text-white"}`,
                                children: [qn.startDate, " — ", qn.endDate],
                              }),
                          ],
                        }),
                      }),
                      x.jsxs("button", {
                        onClick: () => Ve(!1),
                        className:
                          "w-full bg-zinc-900 text-white py-4 sm:py-6 rounded-[1.5rem] sm:rounded-[2rem] font-bold uppercase tracking-[0.2em] shadow-xl hover:bg-zinc-800 active:scale-95 transition-all text-[9px] sm:text-[11px] flex items-center justify-center gap-2 sm:gap-3",
                        children: [
                          "MULA SEMAK JADUAL ",
                          x.jsx(Ha, { size: 14, className: "sm:w-4 sm:h-4" }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            }),
          x.jsxs("button", {
            onClick: () => Ln(!Ta),
            className:
              (botFace(Cr) && !Ta ? "berwajah " : "") +
              (botFace(Cr) === CARTOON ? "kartun " : "") +
              "dm-bot fixed bottom-8 right-8 z-[101] w-16 h-16 bg-zinc-900 text-white rounded-2xl flex items-center justify-center shadow-2xl hover:scale-110 active:scale-95 transition-all group no-print border-4 border-white ring-8 ring-zinc-900/5 overflow-hidden",
            children: [
              x.jsx("div", {
                className:
                  "absolute inset-0 bg-gradient-to-br from-blue-600/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity",
              }),
              Ta
                ? x.jsx(Ap, { size: 28, className: "relative z-10" })
                : botFace(Cr)
                  ? x.jsx("img", { src: botFace(Cr), alt: "Sir Akmal Bot" })
                  : x.jsx(PM, { size: 28, className: "relative z-10" }),
            ],
          }),
          x.jsx("div", {
            className: `dm-chat fixed bottom-28 right-8 z-[100] transition-all duration-500 transform ${Ta ? "translate-y-0 opacity-100 scale-100" : "translate-y-12 opacity-0 scale-95 pointer-events-none"}`,
            children: x.jsxs("div", {
              className:
                "w-[340px] sm:w-[400px] h-[600px] bg-white/95 backdrop-blur-2xl rounded-[3rem] shadow-2xl border border-zinc-200 flex flex-col overflow-hidden relative",
              children: [
                x.jsx("div", {
                  className:
                    "absolute top-0 right-0 w-32 h-32 bg-blue-600/5 blur-3xl rounded-full",
                }),
                x.jsxs("div", {
                  className:
                    "bg-zinc-900 p-8 text-white flex items-center justify-between relative shadow-lg",
                  children: [
                    x.jsxs("div", {
                      className: "flex items-center gap-4",
                      children: [
                        x.jsxs("div", {
                          className:
                            "w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center border border-white/10 relative",
                          children: [
                            botFace(Cr)
                              ? x.jsx("img", {
                                  src: botFace(Cr),
                                  alt: "",
                                  className: "dm-muka-kecil",
                                })
                              : x.jsx(PM, { size: 24 }),
                            x.jsx("div", {
                              className:
                                "absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-zinc-900 animate-pulse",
                            }),
                          ],
                        }),
                        x.jsxs("div", {
                          className: "space-y-1",
                          children: [
                            x.jsx("h4", {
                              className:
                                "text-xs font-black uppercase tracking-tight text-white font-display",
                              children: "SIR AKMAL BOT",
                            }),
                            x.jsxs("p", {
                              className:
                                "text-[8px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1",
                              children: [
                                x.jsx("span", {
                                  className:
                                    "w-1.5 h-1.5 bg-green-500 rounded-full",
                                }),
                                " Online Assistant",
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                    x.jsx("button", {
                      onClick: () => Ln(!1),
                      className:
                        "text-zinc-500 hover:text-white transition-colors",
                      children: x.jsx(Ap, { size: 20 }),
                    }),
                  ],
                }),
                x.jsxs("div", {
                  className:
                    "flex-1 overflow-y-auto p-8 space-y-6 no-scrollbar bg-zinc-50/50 relative",
                  children: [
                    zn.length === 0 &&
                      x.jsxs("div", {
                        className:
                          "h-full flex flex-col items-center justify-center text-center space-y-4 opacity-40",
                        children: [
                          x.jsx("div", {
                            className: "p-4 bg-zinc-100 rounded-3xl",
                            children: x.jsx(Ha, {
                              size: 32,
                              className: "text-zinc-600",
                            }),
                          }),
                          x.jsxs("p", {
                            className:
                              "text-[10px] font-bold uppercase tracking-widest text-zinc-500",
                            children: [
                              "Tanya saya apa sahaja ",
                              x.jsx("br", {}),
                              "tentang jadual tugasan minggu ini.",
                            ],
                          }),
                        ],
                      }),
                    zn.map((j, Y) =>
                      x.jsx(
                        "div",
                        {
                          className: `flex ${j.role === "user" ? "justify-end" : "justify-start"} animate-fadeIn`,
                          children: x.jsx("div", {
                            className: `max-w-[85%] p-5 text-[11px] leading-relaxed shadow-sm ${j.role === "user" ? "bg-zinc-900 text-white rounded-3xl rounded-br-none font-bold" : "bg-white text-zinc-700 border border-zinc-200 rounded-3xl rounded-bl-none font-bold"}`,
                            children: j.text,
                          }),
                        },
                        Y,
                      ),
                    ),
                    vr &&
                      x.jsx("div", {
                        className: "flex justify-start animate-fadeIn",
                        children: x.jsxs("div", {
                          className:
                            "bg-white p-4 rounded-2xl border border-zinc-200 shadow-sm flex gap-1.5",
                          children: [
                            x.jsx("span", {
                              className:
                                "w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce [animation-duration:0.6s]",
                            }),
                            x.jsx("span", {
                              className:
                                "w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.2s]",
                            }),
                            x.jsx("span", {
                              className:
                                "w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.4s]",
                            }),
                          ],
                        }),
                      }),
                    x.jsx("div", {
                      ref: (j) =>
                        j == null
                          ? void 0
                          : j.scrollIntoView({ behavior: "smooth" }),
                    }),
                  ],
                }),
                x.jsxs("form", {
                  onSubmit: Ra,
                  className:
                    "p-6 bg-white border-t border-zinc-100 flex gap-3 relative z-10",
                  children: [
                    x.jsx("input", {
                      type: "text",
                      placeholder: "Tanya Sir Akmal Bot...",
                      className:
                        "flex-1 bg-zinc-50 p-5 rounded-2xl text-[11px] font-bold outline-none border border-zinc-200 focus:border-blue-500 transition-all placeholder:text-zinc-300",
                      value: cl,
                      onChange: (j) => Du(j.target.value),
                    }),
                    x.jsx("button", {
                      type: "submit",
                      className:
                        "bg-zinc-900 text-white p-5 rounded-2xl shadow-xl hover:bg-zinc-800 disabled:opacity-50 active:scale-95 transition-all border border-zinc-800",
                      disabled: vr || !cl.trim(),
                      children: x.jsx(K_, { size: 20 }),
                    }),
                  ],
                }),
              ],
            }),
          }),
          x.jsxs("button", {
            onClick: $n,
            className: `dm-up fixed bottom-8 right-28 z-[101] w-16 h-16 bg-blue-600 text-white rounded-2xl flex items-center justify-center shadow-2xl hover:scale-110 active:scale-95 transition-all group no-print border-4 border-white ring-8 ring-blue-600/5 overflow-hidden duration-300 ${he ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0 pointer-events-none"}`,
            title: "Scroll ke Atas",
            children: [
              x.jsx("div", {
                className:
                  "absolute inset-0 bg-gradient-to-br from-white/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity",
              }),
              x.jsx(Xne, {
                size: 28,
                className: "relative z-10 animate-bounce",
              }),
            ],
          }),
        ],
      });
    };
  class XEe extends D.Component {
    constructor(e) {
      (super(e), (this.state = { hasError: !1 }));
    }
    static getDerivedStateFromError(e) {
      return { hasError: !0, error: e };
    }
    componentDidCatch(e, n) {
      console.error("Uncaught error:", e, n);
    }
    render() {
      var e;
      return this.state.hasError
        ? x.jsx("div", {
            style: {
              minHeight: "100vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              fontFamily: "sans-serif",
              backgroundColor: "#f8fafc",
              color: "#1e293b",
            },
            children: x.jsxs("div", {
              style: {
                maxWidth: "480px",
                width: "100%",
                background: "#fff",
                borderRadius: "1.5rem",
                padding: "2rem",
                boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
                border: "1px solid #e2e8f0",
                textAlign: "center",
              },
              children: [
                x.jsx("h2", {
                  style: {
                    fontSize: "1.25rem",
                    fontWeight: 800,
                    marginBottom: "0.5rem",
                    color: "#dc2626",
                  },
                  children: "Ralat Memuatkan Aplikasi",
                }),
                x.jsx("p", {
                  style: {
                    fontSize: "0.875rem",
                    color: "#64748b",
                    marginBottom: "1.5rem",
                  },
                  children:
                    ((e = this.state.error) == null ? void 0 : e.message) ||
                    "Sila muat semula halaman untuk memulihkan paparan.",
                }),
                x.jsx("button", {
                  onClick: () => {
                    (LS.clear(), remount());
                  },
                  style: {
                    background: "#2563eb",
                    color: "#fff",
                    border: "none",
                    padding: "0.75rem 1.5rem",
                    borderRadius: "0.75rem",
                    fontWeight: 700,
                    fontSize: "0.875rem",
                    cursor: "pointer",
                  },
                  children: "Muat Semula (Reload)",
                }),
              ],
            }),
          })
        : this.props.children;
    }
  }
  root = ReactDOM.createRoot(document.getElementById("root"));
  remount();
})();
