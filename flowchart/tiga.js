/* The same story in 3D: everything goes through one Google Sheet in the middle. Six places around it, one for each part of the
   flowchart; each has a small scene that plays when it is its turn. Words come from isi.js and CERITA below. */
import * as T from "./three.min.mjs";

const NAVY = 0x0a1f3d, BLUE = 0x1473b8, SKY = 0x8fc4ea, YEL = 0xfbd61c, WHITE = 0xffffff, GREEN = 0x1d8f54, RED = 0xe2574c, SKIN = 0xf0c8a0, GREY = 0xb9c6d3;
const CERITA = [
  "Admin muat naik jadual. Sistem baca kelas setiap cikgu, dan semuanya masuk ke Google Sheet.",
  "Duty disusun ikut jadual dan peraturan, sama rata. Admin tekan Terbitkan, terus keluar di website.",
  "Setiap cikgu dapat email dengan jadualnya sendiri. Duty dan Arrival dihantar ke group WhatsApp.",
  "Seorang cikgu tidak hadir. Sistem cari yang lapang, dan dia gantikan kelas atau duty itu.",
  "Admin tekan Simpan relief sekali. Website dan TV terus berubah. PDF relief, admin hantar di WhatsApp.",
  "TV bertukar sendiri dalam seminit. Murid nampak siapa cikgu ganti mereka, sekarang dan seterusnya."
];
const AT = [[-10.5, 5.2], [-10, -5], [10, -5], [10.5, 5.2], [0, 7.6], [0, -9.5]]; // where the six places are
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v) => { v = clamp(v); return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
const pop = (v) => { v = clamp(v); return v === 1 ? 1 : 1 + 2.2 * Math.pow(v - 1, 3) + 1.2 * Math.pow(v - 1, 2); };
const part = (t, a, d) => clamp((t - a) / d); // how far a move that starts at `a` and takes `d` seconds is

export async function bina(host, names, ui) {
  await Promise.all([document.fonts.load("800 40px Bricolage"), document.fonts.load("700 40px Figtree")]);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const gl = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  gl.shadowMap.enabled = true;
  gl.domElement.setAttribute("aria-hidden", "true");
  host.append(gl.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0xdcebf6);
  scene.fog = new T.Fog(0xdcebf6, 46, 95);
  const cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
  scene.add(new T.HemisphereLight(0xffffff, 0xb9cfe2, 1.75));
  const sun = new T.DirectionalLight(0xfff4de, 1.75);
  sun.position.set(-12, 24, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 65 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 5;
  scene.add(sun);

  // ---- Small things to build with ----
  const mats = {};
  const mat = (c) => (mats[c] = mats[c] || new T.MeshStandardMaterial({ color: c, roughness: 0.62 }));
  const mesh = (g, m, x = 0, y = 0, z = 0, to) => {
    const o = new T.Mesh(g, typeof m === "number" ? mat(m) : m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    if (to) to.add(o);
    return o;
  };
  const box = (w, h, d, m, x, y, z, to, r = 0.1) => mesh(new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, to);
  const group = (x, y, z, to) => { const g = new T.Group(); g.position.set(x, y, z); to.add(g); return g; };
  // a picture drawn with the fonts of the site, on a flat plate
  const draw = (w, h, f) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    f(c.getContext("2d"), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const plate = (w, h, px, f, x, y, z, to, glow) => {
    const map = draw(Math.round(w * px), Math.round(h * px), f);
    const o = mesh(new T.PlaneGeometry(w, h), glow ? new T.MeshBasicMaterial({ map, transparent: true }) : new T.MeshStandardMaterial({ map, roughness: 0.8, transparent: true }), x, y, z, to);
    o.castShadow = false;
    return o;
  };
  const words = (g, t, x, y, size, color, font = "Figtree", weight = 700, align = "left") => {
    g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, x, y);
  };
  const round = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const body = new T.CapsuleGeometry(0.34, 0.62, 6, 18), head = new T.SphereGeometry(0.29, 24, 18), veil = new T.SphereGeometry(0.345, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
  // a little person; `k`: 1 wears a tudung, 0 has hair
  const person = (c, k, x, z, to, s = 1) => {
    const g = group(x, 0, z, to);
    mesh(body, c, 0, 0.66, 0, g);
    mesh(head, SKIN, 0, 1.48, 0, g);
    const top = mesh(veil, k ? c : 0x2b2320, 0, 1.5, k ? -0.05 : -0.045, g);
    top.rotation.x = k ? -0.62 : -0.5;
    for (const e of [-0.1, 0.1]) mesh(new T.SphereGeometry(0.034, 8, 8), NAVY, e, 1.5, 0.272, g).castShadow = false;
    g.scale.setScalar(s);
    return g;
  };

  // ---- Ground, the places, and the lanes between them ----
  const ground = mesh(new T.CircleGeometry(70, 48), new T.ShadowMaterial({ opacity: 0.13 }), 0, -0.32, 0, scene);
  ground.rotation.x = -Math.PI / 2;
  const island = (x, z, rx, rz, c, h = 0.3) => { const o = mesh(new T.CylinderGeometry(1, 1.03, h, 72), c, x, -h / 2, z, scene); o.scale.set(rx, 1, rz); o.castShadow = false; return o; };
  const spot = AT.map(([x, z], n) => {
    const r = n === 5 ? [6, 3.2] : n === 4 ? [4, 2.3] : [4.7, 3.7];
    const g = group(x, 0, z, scene);
    g.userData = { disk: island(x, z, r[0], r[1], new T.MeshStandardMaterial({ color: WHITE, roughness: 0.9 })), n };
    return g;
  });
  island(0, 0, 3, 3, WHITE, 0.3);
  const hubSide = (n) => { // the lane starts at the edge of the middle and ends at the edge of the place
    const [x, z] = AT[n], d = Math.hypot(x, z), e = n === 5 ? 3.1 : n === 4 ? 2.3 : 4.1;
    return [new T.Vector3((x / d) * 2.6, 0.06, (z / d) * 2.6), new T.Vector3(x - (x / d) * e, 0.06, z - (z / d) * e)];
  };
  const lanes = AT.map((_, n) => {
    const [a, b] = hubSide(n), line = new T.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5), b);
    const o = mesh(new T.TubeGeometry(line, 24, 0.16, 8), new T.MeshStandardMaterial({ color: 0xa9cbe6, roughness: 0.8 }), 0, -0.05, 0, scene);
    o.castShadow = false;
    const arc = new T.QuadraticBezierCurve3(a.clone().setY(1), a.clone().lerp(b, 0.5).setY(2.5), b.clone().setY(0.8));
    return { o, arc };
  });
  // parcels of data that fly along the lanes
  const parcelG = new T.RoundedBoxGeometry(0.46, 0.46, 0.46, 3, 0.11), parcelM = new T.MeshStandardMaterial({ color: YEL, roughness: 0.35, emissive: 0xa07800, emissiveIntensity: 0.45 });
  const parcels = Array.from({ length: 18 }, () => { const o = mesh(parcelG, parcelM, 0, 0, 0, scene); o.visible = false; return o; });
  let used = 0;
  const p3 = new T.Vector3();
  // flow: n parcels along lane `k`; out = from the Google Sheet to the place
  const flow = (k, out, t, a, b, n = 3, speed = 0.55) => {
    if (t < a || t > b) return;
    for (let i = 0; i < n; i++) {
      const age = t - a - (i / n) / speed, v = (age * speed) % 1;
      if (age < 0 || used >= parcels.length || t - v / speed > b - 1 / speed + 0.01) continue;
      const o = parcels[used++];
      lanes[k].arc.getPoint(out ? v : 1 - v, p3);
      o.position.copy(p3);
      o.rotation.set(t * 2 + i, t * 1.6 + i, 0);
      o.scale.setScalar(Math.min(1, v * 7, (1 - v) * 7) + 0.001);
      o.visible = true;
    }
    lanes[k].on = true;
  };

  // ---- The middle: Google Sheet ----
  const hub = group(0, 0, 0, scene), slabs = [];
  for (let i = 0; i < 4; i++) {
    const s = mesh(new T.CylinderGeometry(1.75, 1.75, 0.5, 56), i % 2 ? 0x2bab68 : GREEN, 0, 0.34 + i * 0.62, 0, hub);
    slabs.push(s);
  }
  const sheet = group(0, 3.7, 0, hub);
  const sheetTex = (g, w, h) => {
    round(g, 0, 0, w, h, 26, "#ffffff"); round(g, 0, 0, w, h * 0.24, 26, "#1d8f54"); g.fillRect(0, h * 0.14, w, h * 0.1);
    words(g, "Google Sheet", w / 2, h * 0.125, h * 0.115, "#fff", "Bricolage", 800, "center");
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) round(g, w * 0.06 + c * w * 0.225, h * (0.3 + r * 0.135), w * 0.2, h * 0.095, 8, (r + c * 2) % 5 === 1 ? "#fbd61c" : (r * 3 + c) % 4 === 2 ? "#b5d9f2" : "#e4efe8");
  };
  box(2.72, 2.02, 0.16, GREEN, 0, 0, 0, sheet, 0.08);
  plate(2.56, 1.86, 200, sheetTex, 0, 0, 0.09, sheet);
  plate(2.56, 1.86, 200, sheetTex, 0, 0, -0.09, sheet).rotation.y = Math.PI;

  const playing = [];
  // ---- 1. The timetable goes in ----
  {
    const g = spot[0];
    box(3.6, 0.22, 1.9, 0xe9d3b4, -0.6, 1.1, 0.3, g); // desk
    for (const x of [-2.1, 0.9]) box(0.2, 1, 1.6, 0xcdb18a, x, 0.5, 0.3, g, 0.05);
    const scan = group(-0.6, 1.2, 0.3, g);
    box(2.3, 0.44, 1.3, NAVY, 0, 0.24, 0, scan, 0.14);
    const beam = box(1.8, 0.05, 0.09, new T.MeshBasicMaterial({ color: YEL }), 0, 0.49, 0, scan, 0.02);
    beam.castShadow = false;
    const paperTex = (v) => (g, w, h) => {
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
      words(g, "Jadual guru", w / 2, h * 0.09, h * 0.09, "#0a1f3d", "Bricolage", 800, "center");
      const C = ["#b5d9f2", "#fbd61c", "#eef4f9", "#9fe3bd", "#eef4f9"];
      for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) { g.fillStyle = C[(r * 3 + c * 2 + v) % 5]; g.fillRect(w * 0.05 + c * w * 0.13, h * 0.19 + r * h * 0.152, w * 0.12, h * 0.13); }
    };
    const papers = [0, 1, 2].map((i) => {
      const q = group(0, 0, 0, g);
      box(1.62, 1.14, 0.04, WHITE, 0, 0, 0, q, 0.01);
      plate(1.58, 1.1, 260, paperTex(i), 0, 0, 0.026, q);
      plate(1.58, 1.1, 260, paperTex(i), 0, 0, -0.026, q).rotation.y = Math.PI;
      return q;
    });
    const admin = person(BLUE, 0, 2.2, 0.5, g, 1.15);
    admin.rotation.y = -0.5;
    playing.push((t, on) => {
      const L = 3.3;
      beam.position.z = Math.sin(t * 3) * 0.5;
      papers.forEach((q, i) => {
        // wait above the desk, go into the machine, come out as data
        const u = on ? ((t + 0.4 - i * (L / 3) + L * 9) % L) / L : 0.06 + i * 0.1, d = ease(part(u, 0.4, 0.4)), y = pop(part(u, 0, 0.2));
        q.position.set(-0.6 + (1 - d) * (on ? 0 : (i - 1) * 0.3), 3.25 - d * 1.75 + Math.sin(t * 2 + i) * 0.05 * (1 - d) + (on ? 0 : i * 0.22 - 0.3), 0.3 + (on ? 0 : -i * 0.25));
        q.rotation.set(-d * 1.57, 0, (1 - d) * 0.06 * (i - 1));
        q.scale.setScalar(Math.max(0.001, y * (1 - ease(part(u, 0.8, 0.18)))));
      });
      admin.position.y = on ? Math.abs(Math.sin(t * 3.2)) * 0.07 : 0;
      if (on) flow(0, false, t, 1.6, 1e9, 3);
    });
  }

  // ---- 2. Duties are arranged on a board, then shown on the site ----
  let site;
  {
    const g = spot[1], b = group(-1.15, 2.35, -0.3, g);
    box(4.5, 3.5, 0.2, NAVY, 0, 0, 0, b, 0.14);
    for (const x of [-1.7, 1.7]) box(0.18, 1, 0.18, NAVY, x, -2, 0, b, 0.05);
    plate(4.3, 0.95, 160, (g, w, h) => {
      words(g, "Duty Master", w * 0.03, h * 0.3, h * 0.44, "#fbd61c", "Bricolage", 800);
      ["Isn", "Sel", "Rab", "Kha", "Jum"].forEach((d, i) => words(g, d, w * (0.1 + i * 0.2), h * 0.82, h * 0.27, "#fff", "Figtree", 700, "center"));
    }, 0, 1.22, 0.108, b).material.transparent = true;
    const colors = [BLUE, YEL, SKY, 0x58c48a, 0xf08a5d], cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
      const x = (c - 2) * 0.86, y = 0.32 - r * 0.72;
      box(0.76, 0.62, 0.05, 0x1c3a63, x, y, 0.1, b, 0.02).castShadow = false;
      const q = box(0.7, 0.56, 0.2, colors[(r * 2 + c * 3) % 5], x, y, 0.2, b, 0.09), n = (r * 7 + c * 4) % 15;
      cells.push({ q, x, y, n, a: n * 2.4 });
    }
    const s = group(2.65, 0, 1, g);
    box(1.9, 0.12, 1.25, GREY, 0, 0.32, 0.4, s, 0.05); // a laptop on a stand
    box(2.2, 0.26, 1.7, SKY, 0, 0.13, 0.35, s, 0.08);
    const lid = group(0, 0.38, -0.2, s);
    lid.rotation.x = -0.2;
    box(1.9, 1.35, 0.09, GREY, 0, 0.7, 0, lid, 0.04);
    const web = (sub) => (g, w, h) => {
      round(g, 0, 0, w, h, 8, "#ffffff"); round(g, 0, 0, w, h * 0.27, 8, "#0a1f3d");
      words(g, "DUTY hari ini", w * 0.06, h * 0.14, h * 0.13, "#fbd61c", "Bricolage", 800);
      ["#1473b8", "#9fe3bd", "#fbd61c"].forEach((c, i) => { round(g, w * 0.05, h * (0.33 + i * 0.22), w * 0.9, h * 0.18, 10, sub && i === 1 ? "#f08a5d" : "#e6f1f9"); round(g, w * 0.08, h * (0.37 + i * 0.22), w * 0.08, h * 0.1, 6, c); words(g, sub && i === 1 ? "Cikgu ganti" : ["Breakfast", "Zuhur", "Dismissal"][i], w * 0.21, h * (0.425 + i * 0.22), h * 0.1, "#0a1f3d"); });
    };
    const off = plate(1.76, 1.21, 260, (g, w, h) => round(g, 0, 0, w, h, 8, "#0a1f3d"), 0, 0.7, 0.048, lid, true),
      normal = plate(1.76, 1.21, 260, web(false), 0, 0.7, 0.05, lid, true), swapped = plate(1.76, 1.21, 260, web(true), 0, 0.7, 0.052, lid, true);
    swapped.visible = false;
    site = { normal, swapped, off, lid };
    playing.push((t, on) => {
      const L = 8.6, u = on ? t % L : 99, back = part(u, L - 0.7, 0.7);
      cells.forEach(({ q, x, y, n, a }) => {
        const k = on ? ease(part(u, 0.5 + n * 0.19, 0.8)) * (1 - (L - u < 0.7 && u < L ? ease(back) : 0)) : 1, r = 1.5 + (n % 3) * 0.35;
        q.position.set(x * k + (1 - k) * Math.cos(a + t * 0.9) * r, y * k + (1 - k) * (Math.sin(a + t * 0.9) * 1.1 - 0.2), 0.2 + (1 - k) * (1.3 + Math.sin(a) * 0.4) + Math.sin(k * Math.PI) * 0.5);
        q.rotation.set((1 - k) * a, (1 - k) * (a + t), 0);
      });
      normal.visible = !on || u > 5;
      lid.scale.setScalar(on && u > 5 ? 1 + 0.09 * Math.sin(part(u, 5, 0.5) * Math.PI) : 1);
      if (on) { flow(1, true, u, 0, 3.2, 3); flow(1, false, u, 3.9, 8.4, 3); }
    });
  }

  // ---- 3. Email to each teacher, WhatsApp to the group ----
  let phone;
  {
    const g = spot[2];
    const people = [[YEL, 1], [BLUE, 0], [0x58c48a, 1], [0xf08a5d, 0]].map(([c, k], i) => person(c, k, -2.95 + i * 1.18, 1.6 - (i % 2) * 0.3, g));
    const env = people.map(() => {
      const q = group(0, 0, 0, g);
      box(0.86, 0.56, 0.1, WHITE, 0, 0, 0, q, 0.03);
      plate(0.84, 0.54, 260, (g, w, h) => {
        g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.strokeStyle = "#1473b8"; g.lineWidth = h * 0.06; g.lineJoin = "round"; g.strokeRect(0, 0, w, h);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, h * 0.58); g.lineTo(w, 0); g.stroke();
      }, 0, 0, 0.055, q);
      return q;
    });
    const box1 = group(-1.2, 1.5, -2, g); // where the emails come from
    box(0.5, 1.7, 0.5, NAVY, 0, -0.66, 0, box1, 0.08);
    box(2.1, 1.45, 1, BLUE, 0, 0.73, 0, box1, 0.16);
    box(1.4, 0.1, 0.1, NAVY, 0, 1.2, 0.48, box1, 0.04);
    plate(1.7, 0.66, 200, (g, w, h) => words(g, "Email", w / 2, h / 2, h * 0.8, "#fff", "Bricolage", 800, "center"), 0, 0.68, 0.512, box1).material.transparent = true;
    phone = group(2.5, 2.05, 0, g);
    phone.rotation.y = -0.16;
    box(2, 3.7, 0.24, NAVY, 0, 0, 0, phone, 0.22);
    plate(1.8, 3.46, 200, (g, w, h) => {
      round(g, 0, 0, w, h, 40, "#e9e2d6"); round(g, 0, 0, w, h * 0.15, 40, "#1d8f54"); g.fillRect(0, h * 0.08, w, h * 0.07);
      words(g, "Group cikgu", w / 2, h * 0.08, h * 0.055, "#fff", "Bricolage", 800, "center");
    }, 0, 0, 0.126, phone, true);
    const bubble = (t1, t2, y, c) => { const o = plate(1.56, 0.74, 260, (g, w, h) => { round(g, 0, 0, w, h, 34, c); words(g, t1, w * 0.07, h * 0.31, h * 0.26, "#0a1f3d", "Bricolage", 800); words(g, t2, w * 0.07, h * 0.69, h * 0.2, "#0a1f3d"); }, 0, y, 0.16, phone, true); o.material.transparent = true; return o; };
    const chat = [bubble("Duty hari ini", "Nama, masa, tempat", 0.78, "#ffffff"), bubble("Arrival", "Gambar seminggu", -0.08, "#ffffff"), bubble("Relief hari ini", "PDF relief", -0.94, "#fbd61c")];
    phone.userData.relief = chat[2];
    playing.push((t, on) => {
      const L = 8.6, u = on ? t % L : 99;
      env.forEach((q, i) => {
        const k = on ? part(u, 0.9 + i * 0.5, 1.5) : 1, e = ease(k), to = people[i].position;
        q.visible = !on || u > 0.9 + i * 0.5;
        q.position.set(-1.2 + (to.x + 1.2) * e, 2.6 - 1.75 * e + Math.sin(e * Math.PI) * 1.3, -1.4 + (to.z + 1.95) * e);
        q.rotation.set(0, (1 - e) * 5, Math.sin(t * 2 + i) * 0.05);
        q.scale.setScalar(0.35 + 0.65 * e);
        people[i].position.y = on && k === 1 ? Math.abs(Math.sin(clamp(u - 2.4 - i * 0.5, 0, 1.2) * 5.2)) * 0.22 : 0;
      });
      chat[0].scale.setScalar(on ? Math.max(0.001, pop(part(u, 4.3, 0.5))) : 1);
      chat[1].scale.setScalar(on ? Math.max(0.001, pop(part(u, 5.5, 0.5))) : 1);
      if (!on) chat[2].visible = false;
      phone.rotation.z = on && u > 4.3 && u < 6.3 ? Math.sin(u * 34) * 0.016 : 0;
      if (on) { chat[2].visible = false; flow(2, true, u, 0, 6, 3); }
    });
  }

  // ---- 4. Someone is away; a free teacher takes the place ----
  {
    const g = spot[3];
    const room = (x, t, c) => { // a class or a duty with its place for a teacher
      const r = group(x, 0, -1.5, g);
      box(2.7, 1.9, 0.16, c, 0, 1.55, -0.6, r, 0.08);
      plate(2.5, 1.7, 180, (g, w, h) => { round(g, 0, 0, w, h, 20, "#ffffff"); words(g, t, w / 2, h * 0.24, h * 0.24, "#0a1f3d", "Bricolage", 800, "center"); }, 0, 1.55, -0.51, r, true);
      for (const q of [-1, 1]) box(0.12, 0.7, 0.12, NAVY, q, 0.3, -0.6, r, 0.04);
      const ring = mesh(new T.CylinderGeometry(0.62, 0.62, 0.08, 40), YEL, 0, 0.04, 0.35, r);
      return { r, ring };
    };
    const A = room(-1.75, "Kelas", BLUE), B = room(1.75, "Duty", 0x58c48a);
    const gone = person(RED, 1, -1.75, -1.15, g), stay = person(0x58c48a, 0, 1.75, -1.15, g);
    const wait = [[YEL, 1], [BLUE, 0], [0xf08a5d, 1]].map(([c, k], i) => person(c, k, -2.7 + i * 2.7, 1.9, g));
    const busy = wait.map((p, i) => { // above the head: busy, or free
      const o = plate(1.28, 0.46, 260, (g, w, h) => { round(g, 0, 0, w, h, 50, i === 1 ? "#1d8f54" : "#0a1f3d"); words(g, i === 1 ? "Lapang" : "Ada kelas", w / 2, h * 0.53, h * 0.52, "#fff", "Figtree", 800, "center"); }, 0, 2.25, 0, p, true);
      o.material.transparent = true;
      return o;
    });
    const look = mesh(new T.ConeGeometry(0.26, 0.5, 4), YEL, 0, 3.1, 1.9, g);
    look.rotation.x = Math.PI;
    playing.push((t, on) => {
      const L = 8.8, u = on ? t % L : 99, home = on ? ease(part(u, L - 0.6, 0.6)) : 0;
      const leave = ease(part(u, 1, 1)) * (1 - home), come = ease(part(u, 4.6, 1.4)) * (1 - home);
      gone.position.set(-1.75 - leave * 2.1, 0, -1.15 + leave * 0.3);
      gone.scale.setScalar(Math.max(0.001, 1 - leave));
      A.ring.scale.set(1, 1, 1).multiplyScalar(leave > 0.5 && come < 0.9 ? 1 + Math.sin(t * 7) * 0.12 : 1);
      busy.forEach((o, i) => o.scale.setScalar(Math.max(0.001, on ? pop(part(u, 2.4 + i * 0.25, 0.35)) * (1 - part(u, 5.1, 0.3)) : 0.001)));
      look.visible = on && u > 2.2 && u < 4.7;
      look.position.set(-2.7 + 2.7 * (u < 3.9 ? 1 - Math.cos(part(u, 2.2, 1.7) * Math.PI * 2 * 1.25) : 1), 3.05 + Math.sin(t * 6) * 0.1, 1.9);
      look.rotation.y = t * 2;
      wait[1].position.set(-1.75 * come, Math.sin(come * Math.PI * 3) ** 2 * 0.35 * (come > 0 && come < 1), 1.9 - 3.05 * come);
      stay.position.y = on ? Math.abs(Math.sin(t * 2.4)) * 0.05 : 0;
      if (on) { flow(3, true, u, 1.6, 5.4, 3); flow(3, false, u, 5.9, 8.7, 3); }
    });
  }

  // ---- 5. One press on Simpan changes every place ----
  let cardsTV = [], tvScreen;
  {
    const g = spot[4];
    const desk = group(0, 0, 0, g);
    box(4, 1, 1.9, NAVY, 0, 0.5, 0, desk, 0.16);
    const top = group(0, 1, 0.05, desk);
    top.rotation.x = 0.34;
    box(3.7, 0.16, 1.8, 0x26364f, 0, 0.05, 0, top, 0.06);
    const key = group(0, 0.16, 0, top);
    box(2.9, 0.34, 1.02, YEL, 0, 0.1, 0, key, 0.14);
    const face = plate(2.6, 0.74, 240, (g, w, h) => words(g, "Simpan relief", w / 2, h / 2, h * 0.6, "#0a1f3d", "Bricolage", 800, "center"), 0, 0.278, 0, key);
    face.rotation.x = -Math.PI / 2;
    face.material.transparent = true;
    const admin = person(BLUE, 1, -2.75, 0.5, g, 1.1);
    admin.rotation.y = 0.5;
    const wave = mesh(new T.CylinderGeometry(1, 1, 0.05, 60, 1, true), new T.MeshBasicMaterial({ color: YEL, transparent: true, side: T.DoubleSide }), 0, 0.3, 0, scene);
    wave.castShadow = false;
    playing.push((t, on) => {
      const L = 8.8, u = on ? t % L : 99, press = on ? Math.sin(part(u, 1.1, 0.5) * Math.PI) : 0;
      key.position.y = 0.16 - press * 0.15;
      admin.position.y = on ? Math.sin(part(u, 0.6, 0.9) * Math.PI) * 0.4 : 0;
      const w = part(u, 2.9, 1.5);
      wave.visible = on && w > 0 && w < 1;
      wave.scale.set(2 + w * 9, 1 + (1 - w) * 9, 2 + w * 9);
      wave.material.opacity = (1 - w) * 0.55;
      if (!on) return;
      flow(4, false, u, 1.4, 5.2, 3, 0.75);
      flow(1, true, u, 3, 8, 3); flow(5, true, u, 3, 8, 3); flow(2, true, u, 4.2, 8.2, 2);
      const r = phone.userData.relief;
      r.visible = u > 6.2;
      r.scale.setScalar(Math.max(0.001, pop(part(u, 6.2, 0.5))));
      site.swapped.visible = u > 5;
      cardsTV.forEach((c, i) => c.turn(u > 5 ? ease(part(u, 5 + i * 0.25, 0.8)) : 0));
    });
  }

  // ---- 6. The TV ----
  {
    const g = spot[5], tv = group(0, 3.7, -0.7, g);
    box(8.3, 4.95, 0.34, 0x26364f, 0, 0, 0, tv, 0.18);
    box(0.5, 1.3, 0.4, 0x26364f, 0, -3, 0, tv);
    box(3.6, 0.2, 1.3, 0x26364f, 0, -3.6, 0.1, tv);
    tvScreen = plate(7.95, 4.6, 130, (g, w, h) => {
      round(g, 0, 0, w, h, 16, "#0a1f3d");
      words(g, "Who’s our relief teacher today?", w * 0.045, h * 0.12, h * 0.105, "#fff", "Bricolage", 800);
    }, 0, 0, 0.176, tv, true);
    const face = (k, c, a, b) => (g, w, h) => {
      round(g, 0, 0, w, h, 30, c);
      words(g, k, w * 0.09, h * 0.13, h * 0.16, "#0a1f3d", "Bricolage", 800);
      [["Now", a], ["Next", b]].forEach(([n, s], i) => {
        const y = h * (0.35 + i * 0.34);
        round(g, w * 0.08, y - h * 0.055, w * 0.28, h * 0.11, 12, i ? "#ffffffaa" : "#0a1f3d");
        words(g, n, w * 0.22, y + 2, h * 0.075, i ? "#0a1f3d" : "#fff", "Figtree", 800, "center");
        words(g, s, w * 0.41, y + 2, h * 0.078, "#0a1f3d");
        words(g, "Cikgu ganti", w * 0.08, y + h * 0.13, h * 0.1, "#0a1f3d", "Figtree", 800);
      });
    };
    cardsTV = [["3 INV", "#fbd61c", "Science", "Maths"], ["5 ENG", "#8fd0ff", "English", "BM"], ["F1 SCH", "#9fe3bd", "History", "PJ"]].map(([k, c, a, b], i) => {
      const q = group((i - 1) * 2.56, -0.42, 0.24, tv);
      const front = plate(2.4, 3.4, 170, face(k, c, a, b), 0, 0, 0.02, q, true);
      front.material.transparent = true;
      return { q, turn: (v) => { q.rotation.y = (1 - v) * Math.PI; front.visible = v > 0.5; q.scale.setScalar(0.7 + 0.3 * v); } };
    });
    const pupils = [-3.3, -1.1, 1.1, 3.3].map((x, i) => { const p = person([BLUE, YEL, 0x58c48a, 0xf08a5d][i], i % 2, x, 1.75 + (i % 2) * 0.25, g, 0.74); p.rotation.y = Math.PI - x * 0.1; return p; });
    playing.push((t, on, now) => {
      if (on) cardsTV.forEach((c, i) => c.turn(ease(part(t, 0.9 + i * 0.4, 0.9))));
      else if (now !== 4) cardsTV.forEach((c) => c.turn(1));
      pupils.forEach((p, i) => (p.position.y = on ? Math.abs(Math.sin(t * 3 + i * 0.8)) * 0.2 * part(t, 2.4, 0.5) : 0));
      if (on) flow(5, true, t, 0, 1e9, 3);
    });
  }

  // ---- Names over the places; press one to fly there ----
  const tags = window.ISI.map((p, n) => {
    const b = document.createElement("button");
    b.innerHTML = `<i>${n + 1}</i>${p.nama}`;
    b.onclick = () => go(n);
    names.append(b);
    return { b, at: new T.Vector3(AT[n][0], [4.9, 5, 5, 4.1, 2.9, 7.3][n], AT[n][1]) };
  });

  // ---- Camera ----
  const ctl = new T.OrbitControls(cam, gl.domElement);
  ctl.enableDamping = true;
  ctl.enablePan = false;
  ctl.minDistance = 6;
  ctl.maxDistance = 60;
  ctl.maxPolarAngle = 1.45;
  let now = -1, since = performance.now(), fly = null, alive = false, touched = false, W = 1, H = 1;
  // a view: what to look at, from which direction, and how wide and high the things in it are
  const VIEW = [
    [[-10.3, 1.9, 5.2], [0.14, 0.5, 1], 8.6, 5.2], [[-9.7, 2, -4.8], [0.16, 0.34, 1], 9.4, 5.2], [[10, 2, -4.8], [-0.14, 0.34, 1], 9.2, 5.4],
    [[10.5, 1.7, 5], [-0.12, 0.46, 1], 8.8, 5.4], [[0, 2, 0], [0.03, 0.72, 1], 27, 19], [[0, 3.1, -9.5], [0.04, 0.4, 1], 10.5, 7.8]
  ];
  const place = (n) => {
    const [t, d, w, h] = n < 0 ? [[0, 1.2, -0.6], [0, 0.72, 1], 30, 19] : VIEW[n];
    const low = n < 0 ? 0 : Math.min(190, H * 0.3), // the words are down there
      tan = Math.tan((cam.fov * Math.PI) / 360), free = (H - low) / H;
    const dist = Math.max(h / 2 / tan / free, w / 2 / (tan * (W / H))) * 1.06;
    const target = new T.Vector3(...t), dir = new T.Vector3(...d).normalize();
    target.y -= (low / H) * dist * tan;
    return { target, pos: target.clone().addScaledVector(dir, dist) };
  };
  const go = (n, jump) => {
    now = n;
    since = performance.now();
    touched = false;
    const to = place(n), d = cam.position.distanceTo(to.pos);
    if (jump || calm.matches) { cam.position.copy(to.pos); ctl.target.copy(to.target); fly = null; }
    else fly = { a: cam.position.clone(), b: to.pos, c: ctl.target.clone(), d: to.target, t: performance.now(), l: clamp(900 + d * 45, 1200, 2300) };
    phone.userData.relief.visible = n === 5;
    site.swapped.visible = n === 5;
    tags.forEach((q, i) => q.b.classList.toggle("on", i === n));
    ui.kata(n < 0 ? "" : `${n + 1}. ${window.ISI[n].nama}`, n < 0 ? "" : CERITA[n]);
    ui.di(n);
    host.dataset.di = n;
  };
  ctl.addEventListener("start", () => { touched = true; fly = null; });
  // a press on a place itself works too
  const ray = new T.Raycaster();
  let down = null;
  gl.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  gl.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = gl.domElement.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    const hit = ray.intersectObjects([...spot, ...spot.map((s) => s.userData.disk)], true)[0];
    if (!hit) return;
    const n = spot.findIndex((s) => { if (s.userData.disk === hit.object) return true; for (let o = hit.object; o; o = o.parent) if (o === s) return true; return false; });
    if (n >= 0 && n !== now) go(n);
  });

  const size = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    gl.setSize(W, H, false);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    if (!touched) { const to = place(now); cam.position.copy(to.pos); ctl.target.copy(to.target); fly = null; }
  };
  const v = new T.Vector3(), active = new T.Color(YEL), rest = new T.Color(0xa9cbe6), bright = new T.Color(0xfff3b8), plain = new T.Color(WHITE);
  const frame = () => {
    if (!alive) return;
    requestAnimationFrame(frame);
    size();
    const ms = performance.now(), t = (ms - since) / 1000;
    if (fly) {
      const k = ease((ms - fly.t) / fly.l);
      cam.position.lerpVectors(fly.a, fly.b, k);
      cam.position.y += Math.sin(k * Math.PI) * fly.a.distanceTo(fly.b) * 0.1;
      ctl.target.lerpVectors(fly.c, fly.d, k);
      cam.lookAt(ctl.target);
      if (k >= 1) fly = null;
    } else ctl.update();
    // what is behind the place on screen fades into the air
    const near = now < 0 || now === 4 ? [60, 130] : [cam.position.distanceTo(ctl.target) * 1.18, cam.position.distanceTo(ctl.target) * 2.3];
    scene.fog.near += (near[0] - scene.fog.near) * 0.07;
    scene.fog.far += (near[1] - scene.fog.far) * 0.07;
    used = 0;
    parcels.forEach((o) => (o.visible = false));
    lanes.forEach((l) => (l.on = false));
    const still = calm.matches;
    // from above, all places send a little; otherwise only the one on screen plays
    if (now < 0 && !still) { flow(0, false, t, 0, 1e9, 2, 0.3); flow(1, true, t, 0.5, 1e9, 2, 0.3); flow(2, true, t, 1, 1e9, 2, 0.3); flow(3, false, t, 1.5, 1e9, 2, 0.3); flow(4, false, t, 2, 1e9, 2, 0.4); flow(5, true, t, 2.5, 1e9, 2, 0.3); }
    playing.forEach((f, n) => f(t, n === now && !still, now));
    if (now === 5) site.swapped.visible = phone.userData.relief.visible = true;
    lanes.forEach((l) => l.o.material.color.lerp(l.on ? active : rest, 0.08));
    spot.forEach((s, n) => s.userData.disk.material.color.lerp(n === now ? bright : plain, 0.06));
    if (!still) { sheet.rotation.y = Math.sin(ms / 2600) * 0.4; sheet.position.y = 3.75 + Math.sin(ms / 900) * 0.1; sheet.scale.setScalar(Math.max(0.001, sheet.scale.x + ((now === 5 ? 0 : 1) - sheet.scale.x) * 0.08)); slabs.forEach((s, i) => (s.scale.x = s.scale.z = 1 + Math.sin(ms / 420 - i * 0.9) * 0.018)); }
    gl.render(scene, cam);
    tags.forEach(({ b, at }, n) => {
      v.copy(at).project(cam);
      const x = clamp(((v.x + 1) / 2) * W, b.offsetWidth / 2 + 6, W - b.offsetWidth / 2 - 6), y = Math.max(b.offsetHeight + 4, ((1 - v.y) / 2) * H),
        seen = v.z < 1 && Math.abs(v.x) < 1.02 && v.y > -1 && v.y < 1.1 && (now < 0 || (now === 4 && [1, 2, 5].includes(n)));
      b.style.transform = `translate(${x - b.offsetWidth / 2}px,${y - b.offsetHeight}px)`;
      b.style.opacity = seen ? 1 : 0;
      b.style.pointerEvents = seen ? "" : "none";
      b.tabIndex = seen ? 0 : -1;
    });
  };
  return {
    mula(n = -1) {
      size();
      if (!alive) { alive = true; requestAnimationFrame(frame); }
      size();
      go(n, true);
    },
    henti() { alive = false; },
    ke: (n) => go(n),
    semua: () => go(-1),
    langkah(d) { const n = now + d; go(n > 5 || n < -1 ? -1 : n); }
  };
}
