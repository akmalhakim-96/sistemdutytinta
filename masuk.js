/* Masuk: the admin sign-in form, the same for the duty site and Relief Class.
   An admin signs in with the school's Google account; the script in the Sheet lets in only the emails the Admin Master
   has added, as admin or as Admin Master. The Admin Master's password still works, as a spare. Until the first email is added (or with an older script in the Sheet)
   everyone uses a password, as before. */
window.Masuk = (() => {
  const KEY = "duty_masuk", // the session, for as long as this tab is open
    MODE = "duty_cara";
  const saved = () => {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  };
  const drop = () => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {}
  };
  const keep = (token) => {
    try {
      sessionStorage.setItem(KEY, token);
    } catch {}
  };
  const make = (tag, o, ...kids) => {
    const e = Object.assign(document.createElement(tag), o);
    e.append(...kids);
    return e;
  };
  let gsi = null;
  const google = () =>
    (gsi =
      gsi ||
      new Promise((ok, no) => {
        if (window.google?.accounts?.id) return ok(window.google.accounts.id);
        const s = make("script", {
          src: "https://accounts.google.com/gsi/client",
          async: true,
          onload: () => ok(window.google.accounts.id),
          onerror: () => ((gsi = null), s.remove(), no()),
        });
        document.head.append(s);
      }));
  let n = 0;
  // `call` posts to the Sheet and throws with a message; `done` gets { peranan, token, draf }
  const form = (box, { call, done }) => {
    let mode = null; // "google" or "password", as the Sheet says
    const put = (f, focus) => {
      const moved = box.contains(document.activeElement);
      box.replaceChildren(f);
      if (moved && focus) focus.focus();
    };
    const other = (text, onclick) =>
      make(
        "div",
        { className: "pilihan" },
        make("button", { type: "button", className: "lain", onclick }, text),
      );
    const note = (msg, text, wrong) => {
      msg.className = wrong ? "silap" : "hint";
      msg.setAttribute("role", wrong ? "alert" : "status");
      msg.textContent = text;
    };
    const byGoogle = () => {
      const spot = make("div", { className: "google" }),
        msg = make("p"),
        link = other("Guna password Admin Master", byPassword);
      note(msg, "Guna akaun Google sekolah.");
      put(make("div", { className: "masuk" }, spot, msg, link), link.firstChild);
      google()
        .then((id) => {
          if (!spot.isConnected) return;
          id.initialize({
            client_id: window.DUTY_GOOGLE,
            hd: "sekolahtinta.edu.my",
            callback: async (c) => {
              if (!spot.isConnected || spot.hidden) return;
              spot.hidden = link.hidden = true;
              note(msg, "Menyemak akaun...");
              try {
                const r = await call({
                  aksi: "masukGoogle",
                  google: c.credential,
                });
                keep(r.token);
                await done(r);
                byGoogle();
              } catch (e) {
                spot.hidden = link.hidden = false;
                note(msg, e.message, true);
              }
            },
          });
          id.renderButton(spot, {
            theme: "filled_blue",
            size: "large",
            shape: "pill",
            text: "signin_with",
            width: Math.min(320, Math.max(200, box.clientWidth || 280)),
            locale: "ms",
          });
        })
        .catch(() =>
          note(
            msg,
            "Butang Google tidak dapat dimuatkan. Semak internet dan muat semula halaman.",
            true,
          ),
        );
    };
    const byPassword = () => {
      const id = "masuk" + ++n,
        input = make("input", {
          id,
          type: "password",
          autocomplete: "current-password",
          required: true,
        }),
        go = make("button", { className: "go", type: "submit" }, "Masuk"),
        msg = make("p"),
        f = make(
          "form",
          { className: "masuk", noValidate: true },
          make(
            "label",
            { htmlFor: id },
            mode === "google" ? "Password Admin Master" : "Password",
          ),
          input,
          go,
          msg,
        );
      if (mode === "google") f.append(other("Masuk dengan Google", byGoogle));
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (!input.value) return input.focus();
        const all = f.querySelectorAll("button,input"),
          lock = (on) => all.forEach((b) => (b.disabled = on));
        lock(true);
        go.textContent = "Menyemak...";
        try {
          const r = await call({ aksi: "masuk", password: input.value });
          if (!r.peranan) throw new Error("Password salah. Cuba sekali lagi.");
          await done(r);
          byPassword();
        } catch (x) {
          lock(false);
          go.textContent = "Masuk";
          input.setAttribute("aria-invalid", "true");
          note(msg, x.message, true);
          input.focus();
        }
      };
      put(f, input);
    };
    const first = () => (mode === "google" ? byGoogle() : byPassword());
    try {
      mode = localStorage.getItem(MODE);
    } catch {}
    if (mode) first();
    else put(make("p", { className: "masuk hint" }, "Sebentar..."));
    fetch(window.DUTY_API + "?cara=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => (r.cara === "google" ? "google" : "password"))
      .catch(() => mode || "password")
      .then((now) => {
        const same = now === mode;
        mode = now;
        try {
          localStorage.setItem(MODE, now);
        } catch {}
        if (!same) first();
      });
  };
  return { form, saved, drop };
})();
