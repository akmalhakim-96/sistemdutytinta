/* Motion for Relief Class. It only watches what relief.js draws and never changes data, so the app works the same without it.
   With "reduce motion" switched on in the device everything appears at once. */
"use strict";
{
  const $ = (i) => document.getElementById(i),
    calm = matchMedia("(prefers-reduced-motion: reduce)"),
    still = () => calm.matches || document.hidden,
    css = getComputedStyle(document.documentElement),
    OUT = "cubic-bezier(.16,1,.3,1)",
    SPRING = css.getPropertyValue("--spring").trim() || OUT;

  // ---- Movements ----
  let held = []; // what waits behind the opening
  const move = (el, frames, o) => {
    if (still()) return;
    let a;
    try {
      a = el.animate(frames, { easing: OUT, fill: "backwards", ...o });
    } catch {
      // a browser without linear() springs
      a = el.animate(frames, { fill: "backwards", ...o, easing: OUT });
    }
    if (held) {
      a.pause();
      held.push(a);
    }
    return a;
  };
  const rise = (el, i = 0, y = 26) =>
    move(el, [{ opacity: 0, transform: `translateY(${y}px)` }, {}], {
      duration: 720,
      delay: Math.min(i, 12) * 45,
    });
  const pop = (el, i = 0) =>
    move(el, [{ opacity: 0, transform: "scale(.6)" }, {}], {
      duration: 800,
      delay: i * 50,
      easing: SPRING,
    });
  const near = (el) => {
    const b = el.getBoundingClientRect();
    return b.bottom > -80 && b.top < innerHeight + 80;
  };
  const watch = (id, f, o = { childList: true }) =>
    new MutationObserver(f).observe($(id), o);

  // ---- Opening, once per visit ----
  let seen = calm.matches;
  try {
    seen = seen || sessionStorage.reliefBuka;
    sessionStorage.reliefBuka = 1;
  } catch {}
  const begin = () => {
    const l = held || [];
    held = null;
    l.forEach((a) => a.play());
  };
  const el = $("pembuka");
  if (seen) {
    el.remove();
    begin();
  } else {
    const p = el.querySelector("p");
    p.innerHTML = [...p.textContent]
      .map((c, i) => `<span style="--i:${i}">${c}</span>`)
      .join("");
    el.hidden = false;
    const t0 = performance.now(),
      leave = () => {
        // it runs back into the logo of the page behind it
        const l = [...document.querySelectorAll("header .logo,.salam .logo")]
            .map((x) => x.getBoundingClientRect())
            .find((b) => b.width),
          x = l ? l.left + l.width / 2 : innerWidth / 2,
          y = l ? l.top + l.height / 2 : 0;
        begin();
        el.querySelector(".isi").animate(
          [{}, { opacity: 0, transform: "scale(.86)" }],
          { duration: 300, easing: "ease-in", fill: "forwards" },
        );
        const a = el.animate(
          [
            { clipPath: `circle(150vmax at ${x}px ${y}px)` },
            { clipPath: `circle(0px at ${x}px ${y}px)` },
          ],
          {
            duration: 800,
            easing: "cubic-bezier(.65,0,.2,1)",
            fill: "forwards",
          },
        );
        const end = () => el.remove();
        a.finished.then(end, end);
      },
      look = () => {
        const t = performance.now() - t0,
          busy = $("borang").classList.contains("tunggu"); // still signing in from before
        if (t > 4500 || (t > 2150 && !busy)) leave();
        else setTimeout(look, 60);
      };
    look();
  }

  // ---- The pill under the chosen view ----
  const nav = $("nav"),
    pill = document.createElement("i");
  nav.prepend(pill);
  const place = () => {
    const b = nav.querySelector("[aria-current]");
    if (!b || !b.offsetWidth) return;
    const first = !nav.classList.contains("pil");
    if (first) pill.style.transition = "none";
    pill.style.width = b.offsetWidth + "px";
    // as tall as the button, also when large letters take two lines
    pill.style.top = b.offsetTop + "px";
    pill.style.height = b.offsetHeight + "px";
    pill.style.transform = `translateX(${b.offsetLeft}px)`;
    if (first) {
      pill.offsetWidth;
      pill.style.transition = "";
      nav.classList.add("pil");
    }
  };
  new ResizeObserver(place).observe(nav);

  // ---- Changing view ----
  const VIEWS = ["masuk", "hari", "jadual", "email", "papan"];
  let view = "";
  const cards = (v) => $(v).querySelectorAll(".card,.tools,#paper,.salam>*");
  const enter = () => {
    const now = VIEWS.find((v) => !$(v).hidden);
    place();
    if (now === view) return;
    const dir = VIEWS.indexOf(now) < VIEWS.indexOf(view) || !view ? -1 : 1,
      side = view && view !== "masuk" && now !== "masuk";
    view = now;
    [...cards(now)]
      .filter((c) => !c.hidden && near(c))
      .forEach((c, i) =>
        side
          ? move(
              c,
              [{ opacity: 0, transform: `translateX(${dir * 46}px)` }, {}],
              { duration: 620, delay: i * 50 },
            )
          : rise(c, i * 1.6, 36),
      );
  };
  VIEWS.forEach((v) =>
    watch(v, enter, { attributes: true, attributeFilter: ["hidden"] }),
  );
  enter();

  // ---- The day at a glance ----
  const MONTH =
      "Januari Februari Mac April Mei Jun Julai Ogos September Oktober November Disember".split(
        " ",
      ),
    ring = $("gelang"),
    NO = "Tak perlu ganti";
  const glance = () => {
    const [y, m, d] = $("date").value.split("-").map(Number);
    $("tarikh").textContent = d ? `${d} ${MONTH[m - 1]} ${y}` : "";
    const out = window.ReliefClass && window.ReliefClass.out,
      need = out ? [...out.cls, ...out.dut].filter((r) => r.v !== NO) : [],
      done = need.filter((r) => r.v !== "").length,
      t = need.length ? `${done}/${need.length}` : "",
      b = ring.querySelector("b");
    ring.hidden = !t;
    if (b.textContent !== t) {
      b.textContent = t;
      if (t) pop(b);
    }
    // the ring grows from where it was
    requestAnimationFrame(() => {
      ring.style.setProperty("--x", need.length ? done / need.length : 0);
      ring.classList.toggle("penuh", !!t && done === need.length);
    });
  };

  // ---- The sheet: only rows that are new or have another teacher move ----
  const man = (c, fill) =>
    `<g class="orang ${c}" fill="${fill}"><circle cx="120" cy="76" r="15"/><path d="M90 134c0-26 12-38 30-38s30 12 30 38z"/></g>`;
  const SWAP = `<svg viewBox="0 0 240 142" aria-hidden="true"><rect x="42" y="8" width="156" height="92" rx="12" fill="#e2eefb"/><path class="tulis" pathLength="1" d="M60 30h46M60 46h30" fill="none" stroke="#1766c4" stroke-width="6" stroke-linecap="round"/>${man("", "#0a1f3d")}${man("lain", "#f9cd23")}<path d="M24 136h192" stroke="#0a1f3d" stroke-width="5" stroke-linecap="round"/></svg>`,
    REST = `<svg viewBox="0 0 240 142" aria-hidden="true"><g class="sinar" stroke="#f9cd23" stroke-width="8" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => `<path d="M120 26v-10" transform="rotate(${i * 45} 120 78)"/>`).join("")}</g><circle cx="120" cy="78" r="34" fill="#f9cd23"/><path d="M24 136h192" stroke="#0a1f3d" stroke-width="5" stroke-linecap="round"/></svg>`;
  let rows = new Map(),
    calmText = "";
  const sheet = () => {
    glance();
    const paper = $("paper"),
      note = paper.querySelector(":scope>.empty:last-child");
    if (note && !note.querySelector("svg")) {
      const t = note.textContent,
        out = window.ReliefClass && window.ReliefClass.out;
      note.insertAdjacentHTML("afterbegin", out && out.off ? REST : SWAP);
      // drawn again with every letter typed, so the loop carries on from where it was
      note.firstChild.style.setProperty(
        "--t",
        `-${Math.round(performance.now() % 168000)}ms`,
      );
      if (t !== calmText) rise(note);
      calmText = t;
    } else if (!note) calmText = "";
    const now = new Map();
    let i = 0;
    if (!rows.size)
      paper.querySelectorAll("h3,.d,.a").forEach((x, n) => rise(x, n));
    paper.querySelectorAll("select[data-k]").forEach((s) => {
      const k = s.dataset.k,
        tr = s.closest("tr");
      now.set(k, s.value);
      if (!near(tr)) return;
      if (!rows.has(k)) rise(tr, i++, 18);
      else if (rows.get(k) !== s.value)
        move(
          s,
          [
            {
              clipPath: "inset(0 100% 0 0 round 12px)",
              backgroundColor: "#f9cd23",
            },
            {
              clipPath: "inset(0 0 0 0 round 12px)",
              backgroundColor: "#f9cd23",
              offset: 0.5,
            },
            { clipPath: "inset(0 0 0 0 round 12px)" },
          ],
          { duration: 900, delay: Math.min(i++, 12) * 45 },
        );
    });
    rows = now;
  };
  watch("paper", sheet);

  // ---- Lists that are drawn again as a whole: only a newcomer moves ----
  const fresh = (id, name, go) => {
    let had = new Set();
    watch(id, () => {
      const now = new Set();
      let i = 0;
      [...$(id).children].forEach((x) => {
        const n = name(x);
        now.add(n);
        if (!had.has(n)) go(x, i++);
      });
      had = now;
    });
  };
  fresh("chips", (x) => x.dataset.c, pop);
  fresh("arahan", (x) => x.querySelector("span").firstChild.data, rise);
  fresh("odd", (x) => x.textContent, rise);
  fresh("baru", (x) => x.textContent, rise);

  // ---- Who gets how many: bars, and a number that changes jumps ----
  let load = new Map();
  watch("fair", () => {
    const l = [...$("fair").rows].map((r) => [
        r,
        r.cells[0].textContent,
        +r.cells[1].textContent,
        r.querySelector("b"),
      ]),
      top = Math.max(1, ...l.map((x) => x[2])),
      now = new Map();
    let i = 0;
    l.forEach(([r, n, k, b]) => {
      r.style.setProperty("--k", k / top);
      now.set(n, b.textContent);
      if (load.has(n) && load.get(n) !== b.textContent && near(r)) pop(b, i++);
    });
    load = now;
  });

  // ---- One teacher's week ----
  let shown = "";
  watch("lihat", () => {
    const v = $("siapa").value;
    if (v === shown) return;
    shown = v;
    [...$("lihat").querySelectorAll("tbody tr")].forEach((r, y) =>
      [...r.cells].forEach(
        (c, x) =>
          x &&
          c.textContent &&
          move(c, [{ opacity: 0, transform: "scale(.7)" }, {}], {
            duration: 700,
            delay: (x + y) * 32,
            easing: SPRING,
          }),
      ),
    );
  });

  // ---- A wrong password shakes ----
  watch(
    "silap",
    () =>
      $("silap").hidden ||
      move(
        $("borang"),
        [0, -10, 9, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 460, easing: "ease-out" },
      ),
    { attributes: true, attributeFilter: ["hidden"] },
  );

  // ---- Saved: drops of ink fly and the school stamp lands on the sheet ----
  const splash = (from) => {
    const b = from.getBoundingClientRect(),
      box = document.createElement("div");
    box.style.cssText = `position:fixed;z-index:9;pointer-events:none;left:${b.left + b.width / 2}px;top:${b.top + b.height / 2}px`;
    document.body.append(box);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283 + 0.2,
        far = 80 + ((i * 47) % 90),
        s = 8 + ((i * 5) % 13),
        x = document.createElement("i");
      x.style.cssText = `position:absolute;width:${s}px;height:${s}px;margin:${-s / 2}px;border-radius:50%;background:${["#f9cd23", "#1766c4", "#8fc4f7"][i % 3]}`;
      box.append(x);
      x.animate(
        [
          { transform: "none", opacity: 1 },
          {
            transform: `translate(${Math.cos(a) * far}px,${Math.sin(a) * far * 0.7}px) scale(.2)`,
            opacity: 0,
          },
        ],
        { duration: 950, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" },
      );
    }
    setTimeout(() => box.remove(), 1000);
  };
  const stamp = () => {
    const paper = $("paper"),
      c = document.querySelector("header .logo").cloneNode(true),
      size = innerWidth < 600 ? 78 : 128;
    c.classList.add("cop");
    c.querySelectorAll("img").forEach((x) => (x.width = x.height = size));
    c.querySelectorAll("img").forEach(
      (x) => (x.style.cssText = `width:${size}px;height:${size}px`),
    );
    c.style.top = paper.offsetTop - 16 + "px";
    c.style.right = "4px";
    paper.after(c);
    c.animate(
      [
        { opacity: 0, transform: "scale(2.4)" },
        { opacity: 1, transform: "scale(.94)", offset: 0.12 },
        { opacity: 1, transform: "none", offset: 0.18 },
        { opacity: 1, transform: "none", offset: 0.86 },
        { opacity: 0, transform: "scale(.96)" },
      ],
      { duration: 2800, easing: "ease-in-out", delay: 200, fill: "both" },
    ).onfinish = () => c.remove();
  };
  watch(
    "saved",
    () => {
      // only when it follows a press of Simpan, not when a saved day is opened
      if ($("saved").className !== "ok" || still()) return;
      if (!$("save").classList.contains("tunggu")) return;
      if ($("hari").hidden) return;
      splash($("save"));
      stamp();
      pop($("saved"));
    },
    { attributes: true, attributeFilter: ["class"] },
  );
}
