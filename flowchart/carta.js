/* The flowchart: one picture that fits the screen. Press a part to fly to it, press a card to go closer.
   Keys for presenting: right / space / PageDown = next, left / PageUp = back, Esc = out, F = full screen. */
"use strict";
(() => {
  const FAIL = document.currentScript,
    $ = (i) => document.getElementById(i),
    ISI = window.ISI,
    dunia = $("dunia"),
    carta = $("carta"),
    kata = $("kata");
  const PW = 1600, PH = 730, // one part
    CW = 276, CH = 186, GX = 40, GY = 62, X0 = 30, Y0 = 176,
    JX = 190, JY = 240; // between the parts
  const colX = (c) => X0 + c * (CW + GX),
    rowY = (r, tv) => Y0 + r * (tv ? 168 : CH + GY);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");

  // ---- Draw the six parts ----
  const box = (p, d) => ({ x: colX(d.c), y: rowY(d.r, p.tv), w: d.w ? d.w * CW + (d.w - 1) * GX : CW, h: p.tv ? 154 : CH });
  // a path from card a to card b, along straight lines with round corners
  const route = (p, a, b) => {
    const A = box(p, a), B = box(p, b), am = A.y + A.h / 2, bm = B.y + B.h / 2, ax = A.x + A.w / 2, bx = B.x + B.w / 2;
    if (am === bm) return [[A.x + A.w, am], [B.x, bm]];
    if (ax === bx) return [[ax, A.y + A.h], [bx, B.y]];
    if (B.y > A.y && a.c === 2 && p.nama === "Relief masuk") { const m = A.y + A.h + GY / 2; return [[ax, A.y + A.h], [ax, m], [bx, m], [bx, B.y]]; }
    if (B.y < A.y && a.r === 1 && b.r === 0) return [[bx > ax ? A.x + A.w : A.x, am], [bx, am], [bx, B.y + B.h]]; // up into the card above
    const m = A.x + A.w + GX / 2;
    return [[A.x + A.w, am], [m, am], [m, bm], [B.x, bm]];
  };
  const curve = (l, R = 16) => {
    let d = `M${l[0]}`;
    for (let i = 1; i < l.length - 1; i++) {
      const [p, q, n] = [l[i - 1], l[i], l[i + 1]], len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
        k1 = Math.min(R, len(p, q) / 2), k2 = Math.min(R, len(q, n) / 2),
        to = (a, b, k) => [a[0] + ((b[0] - a[0]) * k) / (len(a, b) || 1), a[1] + ((b[1] - a[1]) * k) / (len(a, b) || 1)];
      d += `L${to(q, p, k1)}Q${q} ${to(q, n, k2)}`;
    }
    return d + `L${l[l.length - 1]}`;
  };
  const short = (l, by) => { // stop before the card, to leave room for the head
    const a = l[l.length - 2], b = l[l.length - 1], n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [...l.slice(0, -1), [b[0] - ((b[0] - a[0]) * by) / n, b[1] - ((b[1] - a[1]) * by) / n]];
  };
  const arrow = (d, n) => `<path class="garis" d="${d}" marker-end="url(#kepala)"/><circle class="denyut" r="7" style="offset-path:path('${d}');animation-delay:${(n * 0.37).toFixed(2)}s"/>`;
  const TV = '<div class="tv" style="left:' + colX(2) + "px;top:" + Y0 + 'px"><b>Who’s our relief teacher today?</b><div>' +
    [["3 INV", "Science", "Maths", "#fbd61c"], ["5 ENG", "English", "BM", "#8fd0ff"], ["F1 SCH", "History", "PJ", "#9fe3bd"]]
      .map(([k, a, b, w]) => `<section style="background:${w}"><h3>${k}</h3><p><i>Now</i> ${a}<b>Cikgu ganti</b></p><p><i>Next</i> ${b}<b>Cikgu ganti</b></p></section>`).join("") + "</div><small>Contoh paparan</small></div>";
  const parts = ISI.map((p, n) => {
    const el = document.createElement("section");
    el.className = "bahagian";
    el.innerHTML =
      `<div class="dalam"><div class="kepala"><b>${n + 1}</b><h2>${p.nama}</h2><span>${p.bila}</span>` +
      '<ul><li class="a">Admin buat</li><li class="s">Sistem buat</li><li class="c">Cikgu / murid nampak</li></ul></div>' +
      `<svg width="${PW}" height="${PH}" aria-hidden="true">${p.garis.map(([a, b], i) => arrow(curve(short(route(p, p.kad[a], p.kad[b]), 11)), i)).join("")}</svg>` +
      p.garis.filter((g) => g[2]).map(([a, b, t]) => {
        const l = route(p, p.kad[a], p.kad[b]);
        return t === "Ya" ? `<em style="left:${l[0][0] - 4}px;top:${l[0][1] - 42}px;width:${GX + 4}px">Ya</em>` : `<em style="left:${l[0][0] + 14}px;top:${l[0][1] + 8}px">${t}</em>`;
      }).join("") +
      p.kad.map((d, i) => { const q = box(p, d); return `<button class="kad ${d.k}" data-i="${i}" style="left:${q.x}px;top:${q.y}px;width:${q.w}px;height:${q.h}px;--i:${i}"><span><b>${esc(d.t)}</b>${d.b ? `<br>${esc(d.b)}` : ""}</span></button>`; }).join("") +
      p.nota.map(([c, r, w, t]) => `<p class="nota" style="left:${colX(c)}px;top:${rowY(r)}px;width:${w * CW + (w - 1) * GX}px">${t}</p>`).join("") +
      (p.tv ? TV : "") + "</div>" +
      `<button class="muka" aria-label="Bahagian ${n + 1}: ${p.nama}. ${p.ringkas}"><svg viewBox="0 0 64 64" aria-hidden="true">${p.ikon}</svg><span><b>${n + 1}</b><strong>${p.nama}</strong><small>${p.ringkas}</small></span></button>`;
    dunia.append(el);
    return el;
  });
  const way = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  way.setAttribute("class", "jalan");
  way.setAttribute("aria-hidden", "true");
  dunia.prepend(way);

  // ---- Where everything is; wide screens have 3 x 2 parts, tall ones 1 x 6 ----
  let cols = 0, WW = 0, WH = 0;
  const at = (n) => [(n % cols) * (PW + JX), Math.floor(n / cols) * (PH + JY)];
  const lay = () => {
    const c = carta.clientWidth > carta.clientHeight * 1.05 ? 3 : carta.clientWidth * 2 > carta.clientHeight * 1.1 ? 2 : 1;
    if (c === cols) return;
    cols = c;
    const rows = 6 / cols;
    WW = cols * PW + (cols - 1) * JX;
    WH = rows * PH + (rows - 1) * JY;
    parts.forEach((e, n) => { const [x, y] = at(n); e.style.left = x + "px"; e.style.top = y + "px"; });
    let s = "";
    for (let n = 0; n < 5; n++) {
      const [x, y] = at(n), [u, v] = at(n + 1);
      const l = v === y ? [[x + PW, y + PH / 2], [u, v + PH / 2]] : cols === 1 ? [[x + PW / 2, y + PH], [u + PW / 2, v]]
        : [[x + PW / 2, y + PH], [x + PW / 2, y + PH + JY / 2], [u + PW / 2, y + PH + JY / 2], [u + PW / 2, v]];
      const d = curve(short(l, 30), 60);
      s += `<path class="garis" d="${d}" marker-end="url(#kepalaB)"/><circle class="denyut" r="24" style="offset-path:path('${d}');animation-delay:${n * 0.5}s"/>`;
    }
    way.setAttribute("width", WW);
    way.setAttribute("height", WH);
    way.innerHTML = '<defs><marker id="kepala" viewBox="0 0 10 10" refX="4" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto"><path d="M0 0L10 5L0 10z"/></marker><marker id="kepalaB" viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>' + s;
  };

  // ---- Camera: what = [part, card]; part -1 is everything ----
  let P = -1, K = -1;
  const look = (x, y, w, h, pad, low) => {
    const W = carta.clientWidth, H = carta.clientHeight - low, s = Math.min((W - pad * 2) / w, (H - pad * 2) / h);
    dunia.style.transform = `translate(${(W - w * s) / 2 - x * s}px,${(H - h * s) / 2 - y * s}px) scale(${s})`;
  };
  const say = (t, m) => {
    kata.classList.toggle("ada", !!m);
    if (!m) return;
    kata.firstElementChild.textContent = t;
    kata.lastElementChild.textContent = m;
  };
  const show = () => {
    lay();
    document.body.classList.toggle("zum", P >= 0);
    parts.forEach((e, n) => {
      e.classList.toggle("dekat", n === P);
      e.querySelector(".dalam").inert = n !== P;
      e.querySelector(".muka").tabIndex = P < 0 ? 0 : -1;
      e.querySelectorAll(".kad").forEach((k, i) => k.classList.toggle("pilih", n === P && i === K));
      e.classList.toggle("fokus", n === P && K >= 0);
    });
    if (P < 0) look(0, 0, WW, WH, Math.max(14, carta.clientWidth * 0.022), 24);
    else {
      const [x, y] = at(P);
      if (K < 0) look(x, y, PW, PH, 10, 0);
      else {
        const q = box(ISI[P], ISI[P].kad[K]), mx = q.w * 0.3 + 60, my = 70;
        look(x + q.x - mx, y + q.y - my, q.w + mx * 2, q.h + my * 2, 16, Math.min(230, carta.clientHeight * 0.34));
      }
    }
    if (!tiga) {
      const d = P >= 0 && K >= 0 && ISI[P].kad[K];
      say(d && d.t, d && d.more);
      $("semua").hidden = P < 0;
      $("semua").textContent = K >= 0 ? "Kembali" : "Lihat semua";
      $("balik").disabled = P < 0;
      history.replaceState(null, "", P < 0 ? location.pathname : "#" + (P + 1) + (K >= 0 ? "." + (K + 1) : ""));
    }
  };
  const go = (p, k = -1) => { P = p; K = k; show(); };
  // next: card by card when a card is open, otherwise part by part
  const step = (d) => {
    if (tiga) return T && T.langkah(d);
    if (K >= 0) {
      const k = K + d;
      return k < 0 || k >= ISI[P].kad.length ? go(P) : go(P, k);
    }
    const n = P + d;
    go(n < -1 ? -1 : n > 5 ? -1 : n);
  };
  const out = () => (tiga ? T && T.semua() : K >= 0 ? go(P) : go(-1));
  dunia.addEventListener("click", (e) => {
    const n = parts.findIndex((x) => x.contains(e.target)), k = e.target.closest(".kad");
    if (n < 0) return out();
    if (n !== P) return go(n);
    if (k) return go(P, +k.dataset.i === K ? -1 : +k.dataset.i);
    if (K >= 0) go(P);
  });
  carta.addEventListener("click", (e) => { if (e.target === carta) out(); });

  // ---- The 3D picture is loaded when it is first asked for ----
  let tiga = false, T = null, asked = false;
  const v = (/\?v=(V[\d.]+)/.exec(FAIL.src) || [])[1] || "";
  const ui = {
    kata: say,
    di: (n, last) => {
      if (!tiga) return;
      $("semua").hidden = n < 0;
      $("semua").textContent = "Lihat semua";
      $("balik").disabled = n < 0;
      $("terus").disabled = false;
      history.replaceState(null, "", "#3d" + (n < 0 ? "" : "." + (n + 1)));
    }
  };
  const open3 = async (on, n = -1) => {
    tiga = on;
    carta.hidden = on;
    $("tiga").hidden = !on;
    document.body.classList.toggle("d3", on);
    $("t2").setAttribute("aria-pressed", !on);
    $("t3").setAttribute("aria-pressed", on);
    say("", "");
    if (!on) { if (T) T.henti(); return show(); }
    ui.di(-1);
    if (T) return T.mula(n);
    if (asked) return;
    asked = true;
    try {
      const m = await import("./tiga.js?v=" + v);
      T = await m.bina($("papan3"), $("nama3"), ui);
      $("muat3").hidden = true;
      if (tiga) T.mula(n);
    } catch (e) {
      console.error(e);
      asked = false;
      $("muat3").textContent = "Animasi 3D tidak dapat dibuka pada peranti ini. Carta alir masih boleh digunakan.";
    }
  };
  $("t2").onclick = () => tiga && open3(false);
  $("t3").onclick = () => !tiga && open3(true);
  $("semua").onclick = out;
  $("balik").onclick = () => step(-1);
  $("terus").onclick = () => step(1);
  const full = () => {
    const d = document, e = d.documentElement, on = d.fullscreenElement || d.webkitFullscreenElement,
      f = on ? d.exitFullscreen || d.webkitExitFullscreen : e.requestFullscreen || e.webkitRequestFullscreen;
    if (f) Promise.resolve(f.call(on ? d : e)).catch(() => {});
  };
  $("penuh").onclick = full;
  if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) $("penuh").hidden = true;
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const press = e.target.closest && e.target.closest("button") && (e.key === " " || e.key === "Enter");
    if (press) return;
    if (["ArrowRight", "PageDown", " "].includes(e.key)) step(1);
    else if (["ArrowLeft", "PageUp"].includes(e.key)) step(-1);
    else if (e.key === "Escape") out();
    else if (/^[fF]$/.test(e.key)) full();
    else if (/^[1-6]$/.test(e.key)) tiga ? T && T.ke(+e.key - 1) : go(+e.key - 1);
    else return;
    e.preventDefault();
  });
  let t = 0;
  new ResizeObserver(() => {
    if (tiga) return;
    dunia.classList.add("diam"); // no flight while the window changes size
    show();
    clearTimeout(t);
    t = setTimeout(() => dunia.classList.remove("diam"), 80);
  }).observe(carta);
  $("versi").textContent = v ? " · " + v : "";
  const h = /^#(?:(3d)(?:\.(\d))?|(\d)(?:\.(\d+))?)$/.exec(location.hash) || [];
  if (h[3]) { P = Math.min(+h[3], 6) - 1; K = h[4] && ISI[P] && ISI[P].kad[h[4] - 1] ? h[4] - 1 : -1; if (P < 0) P = K = -1; }
  show();
  if (h[1]) open3(true, h[2] ? Math.min(+h[2], 6) - 1 : -1);
})();
