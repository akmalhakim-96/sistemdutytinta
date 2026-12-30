/* Motion for the TV board. Everything moves with transform and opacity only, so that a slow TV can keep up.
   A browser without element.animate, or a device set to reduce motion, shows the same board without movement.
   Written for old TV browsers: no newer JavaScript here. */
(function () {
  "use strict";
  var OUT = "cubic-bezier(.16,1,.3,1)", IN = "cubic-bezier(.6,0,.8,.3)", MOVE = "cubic-bezier(.6,0,.1,1)", POP = "cubic-bezier(.34,1.5,.5,1)";
  var calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var can = function () { return !!Element.prototype.animate && !calm.matches && !document.hidden; };
  var each = function (l, f) { Array.prototype.forEach.call(l, f); };
  var go = function (el, from, to, ms, wait, ease) {
    if (!el) return null;
    return el.animate([from, to], { duration: ms, delay: wait || 0, easing: ease || OUT, fill: "both" });
  };
  // What has arrived is let go, so that the page keeps no finished movements
  var come = function (el, from, ms, wait, ease) {
    if (!el) return null;
    var to = {};
    if (from.transform) to.transform = "none";
    if (from.opacity !== undefined) to.opacity = 1;
    return el.animate([from, to], { duration: ms, delay: wait || 0, easing: ease || OUT, fill: "backwards" });
  };
  var gone = function (el, ms) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, ms); };

  // ---- Letters that rise one after the other from behind their line ----
  var letters = function (el, text, step, wait) {
    el.textContent = "";
    var n = 0, all = [];
    text.split(" ").forEach(function (w, i) {
      if (i) el.appendChild(document.createTextNode(" "));
      var word = document.createElement("span");
      word.className = "kata-";
      w.split("").forEach(function (ch) {
        var c = document.createElement("i");
        c.textContent = ch;
        word.appendChild(c);
        all.push(c);
      });
      el.appendChild(word);
    });
    all.forEach(function (c) { come(c, { transform: "translateY(115%) rotate(9deg)", opacity: 0 }, 850, (wait || 0) + step * n++); });
    return (wait || 0) + step * n + 850;
  };
  // Change one line of text: the old words leave upwards, the new letters rise
  var write = function (el, text, plain) {
    var was = el.getAttribute("data-t");
    if (was === text) return;
    el.setAttribute("data-t", text);
    if (!can()) { el.textContent = text; return; }
    if (plain) {
      el.textContent = text;
      come(el, { transform: "translateY(60%)", opacity: 0 }, 700);
      return;
    }
    el.setAttribute("aria-label", text);
    var old = null;
    if (was) {
      old = document.createElement("em");
      old.className = "lama";
      old.textContent = was;
      go(old, { transform: "none", opacity: 1 }, { transform: "translateY(-105%)", opacity: 0 }, 420, 0, IN);
    }
    letters(el, text, 26, was ? 260 : 0);
    if (old) { el.appendChild(old); gone(old, 450); }
  };
  // A soft wave through the title
  var wave = function (el) {
    if (!can()) return;
    each(el.querySelectorAll("i"), function (c, n) {
      c.animate([{ transform: "none" }, { transform: "translateY(-14%) rotate(-3deg)", offset: .4 }, { transform: "none" }], { duration: 900, delay: n * 28, easing: "ease-in-out" });
    });
  };

  // ---- The clock: only the digits that change roll ----
  var clock = function (el, time, half) {
    var was = el.getAttribute("data-t"), key = time + half;
    if (was === key) return;
    el.setAttribute("data-t", key);
    var old = el.querySelectorAll(".angka"), same = old.length === time.length;
    if (!same || !can()) {
      el.innerHTML = time.split("").map(function (c) { return '<span class="angka"><i>' + c + "</i></span>"; }).join("") + "<small>" + half + "</small>";
      if (can()) each(el.querySelectorAll(".angka i"), function (c, n) { come(c, { transform: "translateY(110%)" }, 900, n * 60); });
      return;
    }
    el.lastChild.textContent = half;
    each(old, function (box, n) {
      var a = box.lastChild;
      if (a.textContent === time.charAt(n)) return;
      var b = document.createElement("i");
      b.textContent = time.charAt(n);
      a.className = "lama";
      box.appendChild(b);
      go(a, { transform: "none" }, { transform: "translateY(-110%)" }, 800, 0, MOVE);
      come(b, { transform: "translateY(110%)" }, 800, 0, MOVE);
      gone(a, 820);
    });
  };

  // ---- Cards ----
  var name = function (row, wait) { come(row.querySelector(".nama i"), { transform: "translateY(110%)" }, 900, wait); };
  var row = function (r, wait) {
    come(r.querySelector(".bila"), { transform: "translateY(35%)", opacity: 0 }, 700, wait);
    name(r, wait + 50);
    come(r.querySelector(".apa"), { transform: "translateY(60%)", opacity: 0 }, 750, wait + 130);
  };
  var glow = function (r, wait) {
    var l = r.querySelector(".cahaya");
    if (l) l.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 1100, delay: wait, easing: MOVE, fill: "backwards" });
  };
  var pill = function (r, wait) { come(r.querySelector(".bila span"), { transform: "scale(.4)", opacity: 0 }, 650, wait, POP); };
  var enter = function (box, wait) {
    each(box.querySelectorAll(".lajur"), function (col, x) {
      each(col.children, function (c, y) {
        var t = wait + x * 90 + y * 75;
        come(c, { transform: "translateY(5rem) scale(.95)", opacity: 0 }, 950, t);
        come(c.querySelector("h2 b"), { transform: "scale(.3) rotate(-14deg)", opacity: 0 }, 750, t + 180, POP);
        come(c.querySelector("h2 span"), { transform: "translateY(80%)", opacity: 0 }, 700, t + 260);
        each(c.querySelectorAll(".satu"), function (r, n) {
          row(r, t + 200 + n * 65);
          if (r.className.indexOf("kini") > 0) { glow(r, t + 450); pill(r, t + 800); }
        });
      });
    });
    var k = box.querySelector(".kosong");
    if (k) {
      come(k.querySelector("svg"), { transform: "translateY(-6rem) scale(.6)", opacity: 0 }, 1100, wait, POP);
      letters(k.querySelector("h2"), k.querySelector("h2").textContent, 32, wait + 250);
      come(k.querySelector("p"), { transform: "translateY(60%)", opacity: 0 }, 800, wait + 750);
    }
  };
  var layer = function (box) {
    var g = document.createElement("div");
    g.className = "hantu";
    g.setAttribute("aria-hidden", "true");
    g.style.top = box.offsetTop + "px";
    g.style.left = box.offsetLeft + "px";
    g.style.width = box.offsetWidth + "px";
    g.style.height = box.offsetHeight + "px";
    box.parentNode.insertBefore(g, box);
    return g;
  };
  // Another page: the cards of the old one lift away while the new ones rise
  var turn = function (box, html, before) {
    var g = null;
    if (box.firstChild) {
      g = layer(box);
      while (box.firstChild) g.appendChild(box.firstChild);
    }
    before();
    box.innerHTML = html;
    if (g) {
      each(g.querySelectorAll(".lajur"), function (col, x) {
        each(col.children, function (c, y) {
          go(c, { transform: "none", opacity: 1 }, { transform: "translateY(-3.5rem) scale(.96)", opacity: 0 }, 460, x * 55 + y * 30, IN);
        });
      });
      each(g.querySelectorAll(".kosong"), function (c) { go(c, { transform: "none", opacity: 1 }, { transform: "scale(.92)", opacity: 0 }, 460, 0, IN); });
      gone(g, 900);
    }
    enter(box, g ? 380 : 150);
  };
  // The same page with something different: what stays slides to its new place, what is over leaves, what is new rises
  var keyed = function (box) {
    var m = {};
    each(box.querySelectorAll("[data-k]"), function (el) {
      var r = el.getBoundingClientRect();
      m[el.getAttribute("data-k")] = { el: el, x: r.left, y: r.top, h: r.height, on: el.className.indexOf("kini") > 0, n: el.getAttribute("data-n") };
    });
    return m;
  };
  var live = function (box, html) {
    var was = keyed(box), at = box.getBoundingClientRect(), g = layer(box), left = 0;
    g.className += " atas"; // in front, or the cards that stay would hide what leaves
    var old = document.createDocumentFragment();
    while (box.firstChild) old.appendChild(box.firstChild);
    box.innerHTML = html;
    var now = keyed(box), k;
    // leaving: a whole card, or one line of a card that stays
    for (k in was) {
      if (now[k] || k.charAt(0) === "h") continue;
      var o = was[k], home = k.charAt(0) === "r" ? o.el.parentNode.parentNode.getAttribute("data-k") : "";
      if (home && !now[home]) continue; // it leaves with its card
      var c = o.el.cloneNode(true);
      c.style.position = "absolute";
      c.style.left = o.x - at.left + "px";
      c.style.top = o.y - at.top + "px";
      g.appendChild(c);
      c.style.width = (home ? now[home].el.querySelector(".baris").offsetWidth : box.querySelector(".lajur") ? box.querySelector(".lajur").offsetWidth : 0) + "px";
      go(c, { transform: "none", opacity: 1 }, { transform: home ? "scale(.94)" : "translateY(-2rem) scale(.94)", opacity: 0 }, 520, left++ * 45, IN);
    }
    gone(g, 1100 + left * 45);
    var wait = left ? 260 : 0, news = 0;
    var slide = function (el, dx, dy, t) {
      if (Math.abs(dx) + Math.abs(dy) < 1) return;
      come(el, { transform: "translate(" + dx + "px," + dy + "px)" }, 950, t, MOVE);
    };
    each(box.querySelectorAll(".kad"), function (c) {
      var id = c.getAttribute("data-k"), a = was[id], b = now[id], t;
      if (!a) {
        t = wait + 350 + news++ * 90;
        come(c, { transform: "translateY(4rem) scale(.95)", opacity: 0 }, 950, t);
        come(c.querySelector("h2 b"), { transform: "scale(.3) rotate(-14deg)", opacity: 0 }, 750, t + 180, POP);
        each(c.querySelectorAll(".satu"), function (r, n) { row(r, t + 200 + n * 65); if (now[r.getAttribute("data-k")].on) glow(r, t + 450); });
        return;
      }
      var dx = a.x - b.x, dy = a.y - b.y;
      slide(c, dx, dy, wait);
      if (Math.abs(a.h - b.h) > 1) {
        // the corners are drawn flatter by as much as the stretch makes them taller
        c.querySelector(".alas").animate([
          { transform: "scaleY(" + a.h / b.h + ")", borderRadius: "1.6rem / " + 1.6 * b.h / a.h + "rem" }, { transform: "none", borderRadius: "1.6rem / 1.6rem" }
        ], { duration: 950, delay: wait, easing: MOVE, fill: "backwards" });
      }
      var h = c.querySelector("h2"), hk = h.getAttribute("data-k");
      if (was[hk]) slide(h, 0, was[hk].y + was[hk].h / 2 - now[hk].y - now[hk].h / 2 - dy, wait);
      each(c.querySelectorAll(".satu"), function (r) {
        var q = r.getAttribute("data-k"), x = was[q], y = now[q];
        if (!x) { t = wait + 350 + news++ * 70; row(r, t); if (y.on) glow(r, t + 200); return; }
        slide(r, 0, x.y - y.y - dy, wait);
        if (y.on && !x.on) { glow(r, wait + 150); pill(r, wait + 700); }
        if (x.n !== y.n) {
          // another teacher takes the class: the old name rolls out, the new one is written letter by letter
          var i = r.querySelector(".nama i"), s = i.textContent;
          i.setAttribute("data-t", x.el.querySelector(".nama i").textContent);
          write(i, s);
          come(r.querySelector(".apa"), { transform: "translateY(60%)", opacity: 0 }, 750, 450);
          if (!y.on) flash(r);
        }
      });
    });
  };
  var flash = function (r) {
    var l = document.createElement("u");
    l.className = "cahaya";
    r.insertBefore(l, r.firstChild);
    l.animate([{ transform: "scaleX(0)", opacity: 1 }, { transform: "scaleX(1)", opacity: 1, offset: .25 }, { transform: "scaleX(1)", opacity: 1, offset: .75 }, { transform: "scaleX(1)", opacity: 0 }], { duration: 4200, easing: "ease-in-out", fill: "both" });
    gone(l, 4250);
  };

  // ---- News: the drop of ink jumps and says so ----
  var news = function (drop, bubble) {
    if (!can()) return;
    drop.animate([
      { transform: "none" }, { transform: "scale(1.12,.86)", offset: .14 }, { transform: "translateY(-28%) scale(.94,1.08)", offset: .36 },
      { transform: "scale(1.1,.9)", offset: .6 }, { transform: "translateY(-10%)", offset: .78 }, { transform: "none" }
    ], { duration: 1300, easing: "ease-in-out" });
    bubble.hidden = false;
    bubble.animate([
      { transform: "translateY(60%) scale(.7)", opacity: 0 }, { transform: "translateY(-6%) scale(1.03)", opacity: 1, offset: .07 }, { transform: "none", opacity: 1, offset: .12 },
      { transform: "none", opacity: 1, offset: .92 }, { transform: "translateY(-40%) scale(.92)", opacity: 0 }
    ], { duration: 6000, easing: "ease-out", fill: "both" });
    clearTimeout(news.t);
    news.t = setTimeout(function () { bubble.hidden = true; }, 6000);
  };

  window.Gerak = {
    tulis: write, ombak: wave, jam: clock, khabar: news,
    // how: "diam" (no movement), "tukar" (another page), "hidup" (the same page, changed); `before` sets the size for the new page
    papar: function (box, html, how, before) {
      each(box.parentNode.querySelectorAll(".hantu"), function (g) { g.parentNode.removeChild(g); });
      if (how === "diam" || !can()) { before(); box.innerHTML = html; return; }
      if (how === "tukar" || !box.querySelector(".kad")) turn(box, html, before); else { before(); live(box, html); }
    }
  };
})();
