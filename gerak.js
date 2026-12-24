// Motion for the duty website: ink backgrounds, page and day changes, entrances, the day line and the duty pictures.
// Nothing here holds data. With "reduce motion" switched on in the device everything appears at once.
window.Gerak = (() => {
  const {
    createElement: h,
    useRef,
    useState,
    useEffect,
    useLayoutEffect,
  } = React;
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const OUT = "cubic-bezier(.16,1,.3,1)";
  const still = () => calm.matches || document.hidden;

  // ---- Changing page or day: the old view leaves while the new one glides in ----
  let queue = null,
    current = null;
  const move = (fn, kind, dir = 1) => {
    if (queue) return void queue.push(fn);
    if (still() || !document.startViewTransition) {
      fn();
      if (kind === "halaman") scrollTo(0, 0);
      if (!still())
        requestAnimationFrame(() =>
          document.querySelector("main").animate(
            [
              { opacity: 0, transform: `translateX(${dir * 28}px)` },
              { opacity: 1, transform: "none" },
            ],
            { duration: 420, easing: OUT },
          ),
        );
      return;
    }
    queue = [fn];
    root.dataset.gerak = kind;
    root.style.setProperty("--arah", dir);
    root.style.setProperty("--naik", "0px");
    const run = () => {
      const l = queue || [],
        y = scrollY;
      queue = null;
      ReactDOM.flushSync(() => l.forEach((f) => f()));
      if (kind === "halaman") {
        root.style.setProperty("--naik", -y + "px");
        scrollTo({ top: 0, behavior: "instant" });
      }
    };
    const t = document.startViewTransition(run);
    current = t;
    t.ready.catch(() => {});
    t.finished
      .catch(() => {})
      .then(() => {
        if (current === t) delete root.dataset.gerak;
      });
  };

  // ---- Entrances: cards rise as they come into view ----
  let open;
  const ready = new Promise((ok) => (open = ok));
  const CARD = ".dm-sec,.g-kad,.dm-orang,.dm-hero,.dm-arr,.dm-days";
  const rise = (el, i) => {
    const wait = Math.min(i, 7) * 55,
      list = [
        el.animate(
          [
            { opacity: 0, transform: "translateY(34px) scale(.985)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 780, delay: wait, easing: OUT, fill: "backwards" },
        ),
      ];
    [...el.querySelectorAll(".dm-names>span")].slice(0, 12).forEach((n, k) =>
      list.push(
        n.animate(
          [
            { opacity: 0, transform: "translateX(-14px)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 520,
            delay: wait + 180 + k * 45,
            easing: OUT,
            fill: "backwards",
          },
        ),
      ),
    );
    if (!opened) {
      list.forEach((a) => a.pause());
      ready.then(() => list.forEach((a) => a.play()));
    }
  };
  let opened = false;
  ready.then(() => (opened = true));
  const watch = new IntersectionObserver(
    (l) => {
      let k = 0;
      l.forEach((e) => {
        if (!e.isIntersecting) return;
        watch.unobserve(e.target);
        delete e.target.dataset.tunggu;
        rise(e.target, k++);
      });
    },
    { rootMargin: "0px 0px 4% 0px" },
  );
  const met = new WeakSet();
  new MutationObserver((l) => {
    if (still()) return;
    const found = [];
    l.forEach((m) =>
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches(CARD)) found.push(n);
        found.push(...n.querySelectorAll(CARD));
      }),
    );
    const day = root.dataset.gerak === "hari";
    let k = 0;
    found.forEach((el) => {
      if (met.has(el)) return;
      met.add(el);
      const top = el.getBoundingClientRect().top;
      if (top > innerHeight) {
        el.dataset.tunggu = "";
        watch.observe(el);
      } else if (!day) rise(el, k++);
    });
  }).observe(document.getElementById("root"), {
    childList: true,
    subtree: true,
  });

  // ---- The coloured pill that slides under the chosen button ----
  const Pill = () => {
    const ref = useRef();
    const place = () => {
      const el = ref.current,
        on =
          el &&
          el.parentElement.querySelector(
            '[aria-current="page"],[aria-pressed="true"]',
          );
      if (!el) return;
      el.style.opacity = on ? 1 : 0;
      if (!on) return;
      el.style.width = on.offsetWidth + "px";
      el.style.height = on.offsetHeight + "px";
      el.style.transform = `translate(${on.offsetLeft}px,${on.offsetTop}px)`;
      if (!el.dataset.siap)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => (el.dataset.siap = 1)),
        );
    };
    useLayoutEffect(place);
    useEffect(() => {
      const o = new ResizeObserver(place);
      o.observe(ref.current.parentElement);
      return () => o.disconnect();
    }, []);
    return h("i", { ref, className: "g-pil", "aria-hidden": true });
  };

  // ---- Words that rise letter by letter ----
  const Title = ({ text }) =>
    h(
      "span",
      { className: "g-tajuk" },
      String(text || "")
        .split(" ")
        .flatMap((w, i, all) => [
          h(
            "span",
            { key: i, className: "w" },
            [...w].map((c, k) =>
              h(
                "span",
                {
                  key: k,
                  style: {
                    "--i": all.slice(0, i).join(" ").length + k,
                  },
                },
                c,
              ),
            ),
          ),
          i < all.length - 1 ? " " : null,
        ]),
    );
  // A clock whose digits roll when they change
  const Clock = ({ text }) =>
    h(
      "b",
      { className: "g-jam" },
      [...text].map((c, i) =>
        h("span", { key: i + c, className: c === ":" ? "titik" : null }, c),
      ),
    );

  // ---- Ink: a slow liquid drawn by the graphics chip, small and stretched so it costs little ----
  const FRAG = `precision mediump float;uniform vec2 r;uniform float t,k;uniform vec2 m;uniform vec3 a,b,c;
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
vec4 q=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.5453);
return mix(mix(q.x,q.y,f.x),mix(q.z,q.w,f.x),f.y);}
float f(vec2 p){return n(p)*.55+n(p*2.03+7.)*.3+n(p*4.1+3.)*.15;}
void main(){vec2 u=gl_FragCoord.xy/r.y;vec2 d=u-m*vec2(r.x/r.y,1.);u+=d*.12*exp(-dot(d,d)*6.);
vec2 q=vec2(f(u*1.3+t*.05),f(u*1.3+vec2(5.2,1.3)-t*.04));
vec2 s=vec2(f(u*1.5+q*2.2+vec2(1.7,9.2)+t*.07),f(u*1.5+q*2.2+vec2(8.3,2.8)-t*.05));
float v=f(u*1.4+s*2.1);
vec3 col=mix(a,b,smoothstep(.32,.82,v));
col=mix(col,c,k*smoothstep(.62,.86,s.x)*smoothstep(.45,.75,v));
gl_FragColor=vec4(col,1.);}`;
  const TONES = {
    dakwat: [[0.02, 0.075, 0.17], [0.07, 0.33, 0.66], [0.98, 0.8, 0.16], 0.35],
    jalan: [[0.0, 0.15, 0.14], [0.02, 0.5, 0.38], [0.98, 0.84, 0.25], 0.6],
    kuning: [[0.98, 0.74, 0.08], [1.0, 0.87, 0.36], [1.0, 0.97, 0.8], 0.9],
  };
  const Ink = ({ tone = "dakwat" }) => {
    const ref = useRef(),
      want = useRef(tone);
    want.current = tone;
    useEffect(() => {
      const cv = ref.current,
        box = cv.parentElement,
        gl = cv.getContext("webgl", {
          antialias: false,
          depth: false,
          powerPreference: "low-power",
        });
      if (!gl) return;
      const make = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(
        p,
        make(
          gl.VERTEX_SHADER,
          "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}",
        ),
      );
      gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
      gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const at = gl.getAttribLocation(p, "p");
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      const U = Object.fromEntries(
        ["r", "t", "k", "m", "a", "b", "c"].map((k) => [
          k,
          gl.getUniformLocation(p, k),
        ]),
      );
      const flat = (n) => [
        ...TONES[n][0],
        ...TONES[n][1],
        ...TONES[n][2],
        TONES[n][3],
      ];
      let col = flat(want.current),
        aim = [0.7, 0.5],
        mouse = [0.7, 0.5],
        id = 0,
        last = 0,
        time = 40,
        seen = true;
      const size = () => {
        const w = box.clientWidth,
          k = Math.min(1, 300 / w);
        cv.width = Math.max(2, Math.round(w * k));
        cv.height = Math.max(2, Math.round(box.clientHeight * k));
        gl.viewport(0, 0, cv.width, cv.height);
        draw();
      };
      const draw = () => {
        const to = flat(want.current);
        col = col.map((v, i) => v + (to[i] - v) * 0.04);
        mouse = mouse.map((v, i) => v + (aim[i] - v) * 0.05);
        gl.uniform2f(U.r, cv.width, cv.height);
        gl.uniform1f(U.t, time);
        gl.uniform1f(U.k, col[9]);
        gl.uniform2f(U.m, mouse[0], mouse[1]);
        gl.uniform3f(U.a, col[0], col[1], col[2]);
        gl.uniform3f(U.b, col[3], col[4], col[5]);
        gl.uniform3f(U.c, col[6], col[7], col[8]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const loop = (now) => {
        id = seen && !still() ? requestAnimationFrame(loop) : 0;
        if (now - last < 30) return;
        time += Math.min(0.1, (now - last) / 1000) * 2.2;
        last = now;
        draw();
      };
      const wake = () => {
        if (!id && seen && !still()) id = requestAnimationFrame(loop);
      };
      const io = new IntersectionObserver(([e]) => {
        seen = e.isIntersecting;
        wake();
      });
      io.observe(cv);
      const ro = new ResizeObserver(size);
      ro.observe(box);
      const follow = (e) => {
        const b = box.getBoundingClientRect();
        aim = [
          (e.clientX - b.left) / b.width,
          1 - (e.clientY - b.top) / b.height,
        ];
      };
      box.addEventListener("pointermove", follow, { passive: true });
      document.addEventListener("visibilitychange", wake);
      cv.dataset.siap = 1;
      return () => {
        cancelAnimationFrame(id);
        io.disconnect();
        ro.disconnect();
        box.removeEventListener("pointermove", follow);
        document.removeEventListener("visibilitychange", wake);
        const x = gl.getExtension("WEBGL_lose_context");
        if (x) x.loseContext();
      };
    }, []);
    return h("canvas", { ref, className: "g-ink", "aria-hidden": true });
  };

  // ---- A small moving picture for each duty ----
  const PICTURES = {
    arrival:
      '<circle class="k matahari" cx="32" cy="36" r="11"/><g class="sinar"><path d="M32 17v-6M45.4 22.6l4.3-4.3M18.6 22.6l-4.3-4.3M51 36h6M13 36H7"/></g><path class="tanah" d="M6 47h52v11H6z"/><path d="M6 47h52M16 54h12M36 54h14"/>',
    breakfast:
      '<g class="wap"><path d="M24 22c-3-4 3-6 0-11"/><path d="M32 22c-3-4 3-6 0-11"/><path d="M40 22c-3-4 3-6 0-11"/></g><path class="k" d="M14 28h36v10a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14z"/><path d="M50 31h3a6 6 0 0 1 0 12h-3M12 58h40"/>',
    playtime:
      '<g class="bola"><circle class="k" cx="32" cy="22" r="12"/><path d="M32 10v24M20 22h24M23.500 13.500a12 12 0 0 1 0 17M40.500 13.500a12 12 0 0 0 0 17"/></g><ellipse class="bayang" cx="32" cy="56" rx="13" ry="2.500"/>',
    zuhur:
      '<g class="bulan"><path class="k" d="M37 7a10 10 0 1 0 8 15 8 8 0 0 1-8-15z"/></g><path class="b" d="M46 9l1.300 2.700 2.700 1.300-2.700 1.300L46 17l-1.300-2.700L42 13l2.700-1.300z"/><path d="M14 57V45c0-9 11-10 18-17 7 7 18 8 18 17v12M9 57h46M27 57v-6a5 5 0 0 1 10 0v6"/>',
    lunch:
      '<g class="wap"><path d="M26 20c-3-4 3-6 0-11"/><path d="M38 20c-3-4 3-6 0-11"/></g><path class="k" d="M10 34a22 22 0 0 0 44 0z"/><path d="M7 34h50M25 57h14"/><path class="sudu" d="M44 33l9-16"/>',
    dismissal:
      '<g class="jalan"><path d="M2 58h10M20 58h14M42 58h10M60 58h14"/></g><g class="bas"><path class="k" d="M9 18h40a7 7 0 0 1 7 7v23H9z"/><path d="M9 34h47M22 18v16M36 18v16"/><g class="roda"><circle cx="20" cy="49" r="5.500"/><path d="M20 45.500v7"/></g><g class="roda"><circle cx="45" cy="49" r="5.500"/><path d="M45 45.500v7"/></g></g>',
    rehat:
      '<g class="bulan"><path class="k" d="M40 12a21 21 0 1 0 14 30A18 18 0 0 1 40 12z"/></g><path class="b" d="M50 12l1.600 3.400L55 17l-3.400 1.600L50 22l-1.600-3.400L45 17l3.400-1.600z"/><path class="b dua" d="M12 10l1.200 2.500 2.500 1.200-2.500 1.200L12 17.500l-1.200-2.600-2.500-1.200 2.500-1.200z"/>',
  };
  const Picture = ({ id }) =>
    h("svg", {
      viewBox: "0 0 64 64",
      className: "g-gambar " + id,
      "aria-hidden": true,
      dangerouslySetInnerHTML: { __html: PICTURES[id] || PICTURES.rehat },
    });

  // ---- Today as one line: finished, running and coming duties, with a needle at the present minute ----
  const DayLine = ({ spans, mins, label }) => {
    if (!spans.length) return null;
    const a = Math.floor(Math.min(...spans.map((s) => s[0])) / 60) * 60,
      z = Math.ceil(Math.max(...spans.map((s) => s[1])) / 60) * 60,
      x = (m) => ((Math.max(a, Math.min(z, m)) - a) / (z - a)) * 100;
    const hours = [];
    for (let m = a; m <= z; m += 60) hours.push(m);
    const hr = (m) => ((Math.floor(m / 60) + 11) % 12) + 1;
    return h(
      "div",
      { className: "g-hari", role: "img", "aria-label": label },
      h(
        "div",
        { className: "rel" },
        h("i", { className: "isi", style: { "--x": x(mins) / 100 } }),
        spans.map(([s, e], i) =>
          h("i", {
            key: s,
            className:
              "masa" + (mins >= e ? " sudah" : mins >= s ? " kini" : ""),
            style: {
              left: x(s) + "%",
              width: x(e) - x(s) + "%",
              "--i": i,
            },
          }),
        ),
        h(
          "span",
          { className: "jarum", style: { "--x": x(mins) } },
          h("i", null),
        ),
      ),
      h(
        "div",
        { className: "jam", "aria-hidden": true },
        hours.map((m) =>
          h("span", { key: m, style: { left: x(m) + "%" } }, hr(m)),
        ),
      ),
    );
  };

  // ---- Counting up: 0, 1, 2, 3 ... one step at a time, once `on` ----
  const useSteps = (n, on, wait = 0, pace = 190) => {
    const calmNow = still(),
      [k, set] = useState(calmNow ? n : 0);
    useEffect(() => {
      if (!on || k === n) return;
      if (k > n || still()) return set(n);
      const t = setTimeout(() => set(k + 1), k ? pace : wait);
      return () => clearTimeout(t);
    }, [on, k, n]);
    return k;
  };
  const TallyRow = ({ name, n, cols, limit, wait }) => {
    const on = wait !== undefined,
      k = useSteps(n, on, (wait || 0) + 260);
    return h(
      "li",
      {
        className:
          (on || still() ? "masuk" : "") + (k >= limit ? " merah" : ""),
        style: { "--d": (wait || 0) + "ms", "--n": cols },
        "aria-label": `${name}: ${n} duty`,
      },
      h("span", { className: "siapa" }, name),
      h(
        "span",
        { className: "petak", "aria-hidden": true },
        Array.from({ length: cols }, (_, i) =>
          h("i", { key: i, className: i < k ? "isi" : null }),
        ),
      ),
      h("b", { key: k, "aria-hidden": true }, k),
    );
  };
  // Each teacher's duties as blocks. A row starts when it scrolls into view.
  const Tally = ({ list, limit, note }) => {
    const ref = useRef(),
      [seen, setSeen] = useState({});
    const names = list.map((t) => t.name).join("|");
    useEffect(() => {
      const io = new IntersectionObserver((l) => {
        const now = l.filter((e) => e.isIntersecting);
        if (!now.length) return;
        now.forEach((e) => io.unobserve(e.target));
        setSeen((s) => {
          const next = { ...s };
          let q = 0;
          now.forEach((e) => {
            const id = e.target.dataset.nama;
            if (next[id] === undefined) next[id] = q++ * 60;
          });
          return next;
        });
      });
      ref.current.querySelectorAll("li").forEach((el, i) => {
        el.dataset.nama = list[i].name;
        io.observe(el);
      });
      return () => io.disconnect();
    }, [names]);
    const cols = Math.max(limit, ...list.map((t) => t.duties));
    return h(
      "div",
      { className: "g-beban" },
      h(
        "ul",
        { ref },
        list.map((t) =>
          h(TallyRow, {
            key: t.name,
            name: t.name,
            n: t.duties,
            cols,
            limit,
            wait: seen[t.name],
          }),
        ),
      ),
      h("p", null, h("i", null), note),
    );
  };
  // One person's number of duties: a ring that fills while the number counts
  const Ring = ({ n, limit }) => {
    const k = useSteps(n, true, 420, 230),
      all = Math.max(limit, n);
    return h(
      "div",
      { className: "g-cincin" + (k >= limit ? " merah" : "") },
      h(
        "svg",
        { viewBox: "0 0 64 64", "aria-hidden": true },
        h("circle", { cx: 32, cy: 32, r: 27 }),
        h("circle", {
          className: "isi",
          cx: 32,
          cy: 32,
          r: 27,
          pathLength: 1,
          style: { strokeDashoffset: 1 - k / all },
        }),
      ),
      h("b", { key: k }, k),
    );
  };

  // ---- A small moving picture of the place ----
  const PLACES = [
    [
      /field|padang/i,
      "padang",
      '<g class="layang"><path class="k" d="M40 6l11 12-13 13-8-15z"/><path d="M40 6l-2 25M30 16l21 2"/><path class="ekor" d="M38 31c-6 4 2 7-4 11s0 8-6 12"/></g><path class="awan" d="M7 20a5 5 0 0 1 6-6 6 6 0 0 1 10 4"/>',
    ],
    [
      /hall|dewan/i,
      "dewan",
      '<path d="M8 56V32l24-13 24 13v24M4 56h56"/><path d="M18 56V40M46 56V40M27 56V44h10v12"/><path d="M32 19V5"/><path class="k kibar" d="M32 5c5-3 8 3 14 0v8c-6 3-9-3-14 0z"/>',
    ],
    [
      /caf|kantin|canteen/i,
      "kafe",
      '<g class="payung"><path class="k" d="M8 24a24 17 0 0 1 48 0z"/><path d="M32 7v17M20 24c0-9 5-15 12-17 7 2 12 8 12 17"/></g><path d="M32 24v32M22 56h20M16 42h32"/>',
    ],
  ];
  // Only what is on the screen moves, so that a long list stays light on a phone
  const inView = new IntersectionObserver((l) =>
    l.forEach((e) => e.target.classList.toggle("hidup", e.isIntersecting)),
  );
  const useInView = () => {
    const ref = useRef();
    useEffect(() => {
      const el = ref.current;
      if (!el) return;
      inView.observe(el);
      return () => inView.unobserve(el);
    }, []);
    return ref;
  };
  const Place = ({ name }) => {
    const ref = useInView();
    const p = PLACES.find((q) => q[0].test(name || ""));
    return p
      ? h("svg", {
          ref,
          viewBox: "0 0 64 64",
          className: "g-gambar g-tempat " + p[1],
          "aria-hidden": true,
          dangerouslySetInnerHTML: { __html: p[2] },
        })
      : null;
  };
  // A field has grass moving in the wind and a ball rolling through it
  const Field = ({ name }) => {
    const ref = useInView();
    return PLACES[0][0].test(name || "")
      ? h(
          "div",
          { ref, className: "g-rumput", "aria-hidden": true },
          h("i", { className: "jauh" }),
          h(
            "span",
            null,
            h("svg", {
              viewBox: "0 0 24 24",
              dangerouslySetInnerHTML: {
                __html:
                  '<circle cx="12" cy="12" r="10.500"/><path d="M12 7.500l4.300 3.100-1.600 5H9.300l-1.600-5zM12 1.500v6M22 9l-5.700 1.600M18.500 20.500l-3.800-4.900M5.500 20.500l3.800-4.900M2 9l5.700 1.600"/>',
              },
            }),
          ),
          h("i", { className: "dekat" }),
        )
      : null;
  };

  // ---- Swiping left or right between pages: the page follows the finger ----
  const Swipe = (props) => {
    const now = useRef(props);
    now.current = props;
    useEffect(() => {
      const main = document.querySelector("main");
      let from = null;
      // Not where a sideways drag already means something else
      const taken = (el) => {
        for (; el && el !== main; el = el.parentElement) {
          if (el.matches("input,textarea,[contenteditable]")) return true;
          if (
            el.scrollWidth > el.clientWidth + 1 &&
            /auto|scroll/.test(getComputedStyle(el).overflowX)
          )
            return true;
        }
        return false;
      };
      const next = (dx) => {
        const { pages, page } = now.current;
        return pages[pages.indexOf(page) + (dx < 0 ? 1 : -1)];
      };
      const back = (dx) => {
        main.style.transform = "";
        if (dx && !still())
          main.animate(
            [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
            { duration: 420, easing: OUT },
          );
      };
      const start = (e) => {
        const t = e.touches[0];
        // The outer edge belongs to the phone's own "go back"
        from =
          e.touches.length === 1 &&
          !now.current.off &&
          !queue &&
          t.clientX > 20 &&
          t.clientX < innerWidth - 20 &&
          !taken(e.target)
            ? { x: t.clientX, y: t.clientY, at: e.timeStamp, dx: 0 }
            : null;
      };
      const drag = (e) => {
        if (!from) return;
        if (e.touches.length > 1) return (back(from.dx), (from = null));
        const x = e.touches[0].clientX - from.x,
          y = e.touches[0].clientY - from.y;
        if (!from.on) {
          if (Math.abs(x) < 10 && Math.abs(y) < 10) return;
          if (Math.abs(x) < Math.abs(y) * 1.4) return (from = null);
          from.on = true;
        }
        if (e.cancelable) e.preventDefault();
        from.far = x;
        from.dx = next(x) ? x * 0.85 : x * 0.18;
        main.style.transform = `translateX(${from.dx}px)`;
      };
      const end = (e) => {
        const f = from;
        from = null;
        if (!f || !f.on) return;
        const to = next(f.far),
          speed = Math.abs(f.far) / Math.max(1, e.timeStamp - f.at),
          enough =
            Math.abs(f.far) > Math.min(130, innerWidth * 0.24) ||
            (speed > 0.45 && Math.abs(f.far) > 36);
        if (e.type === "touchcancel" || !to || !enough) return back(f.dx);
        root.style.setProperty("--mula", f.dx + "px");
        now.current.go(to);
        const clear = () => {
          main.style.transform = "";
        };
        if (current) {
          current.ready.then(clear, clear);
          current.finished
            .catch(() => {})
            .then(() => root.style.removeProperty("--mula"));
        } else clear();
      };
      main.addEventListener("touchstart", start, { passive: true });
      main.addEventListener("touchmove", drag, { passive: false });
      main.addEventListener("touchend", end);
      main.addEventListener("touchcancel", end);
      return () => {
        main.removeEventListener("touchstart", start);
        main.removeEventListener("touchmove", drag);
        main.removeEventListener("touchend", end);
        main.removeEventListener("touchcancel", end);
      };
    }, []);
    return null;
  };

  return {
    move,
    Place,
    Field,
    Swipe,
    Tally,
    Ring,
    Pill,
    Title,
    Clock,
    Ink,
    Picture,
    DayLine,
    mula: () => open(),
  };
})();
