/* Reads a relief PDF (aSc Substitution, or the one Relief Class makes) into the rows of the TV board.
   The file is read in the browser and is not sent anywhere. Every cell is centred under its heading, so a word belongs to
   the heading whose middle is nearest, and to the lesson it is level with. */
"use strict";
{
  const monthOf = (w) => {
    const s = w.toLowerCase().slice(0, 3);
    return ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      { mac: "mar", mei: "may", ogo: "aug", okt: "oct", dis: "dec" }[s] || s,
    );
  };
  const HEAD = {
      absent: "tiada",
      subject: "subjek",
      class: "kelas",
      substitutes: "ganti",
      substitute: "ganti",
      note: "nota",
      time: "masa",
      duty: "duty",
      place: "tempat",
      lesson: "waktu",
      less: "waktu",
    },
    FOOT = /^(asc\b|page is printed|relief class, sekolah)/i;
  const tight = (s) => s.replace(/\s+/g, "").toLowerCase();
  const words = (l) =>
    l
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((i) => i.s)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  // The absent name stands in the middle of its lessons: share the lines of names out over the lessons, in order
  const share = (rows, lines) => {
    const n = rows.length,
      m = lines.length,
      best = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null)),
      mean = (l, a, b) => (l[a].y + l[b - 1].y) / 2;
    best[0][0] = { c: 0 };
    for (let r = 1; r <= n; r++)
      for (let l = 1; l <= m; l++)
        for (let r0 = 0; r0 < r; r0++)
          for (let l0 = l - 1; l0 >= 0; l0--) {
            if (l - l0 > 1 && lines[l0].y - lines[l0 + 1].y > lines[l0].h * 1.7) break;
            const was = best[r0][l0];
            if (!was) continue;
            const c = was.c + Math.abs(mean(rows, r0, r) - mean(lines, l0, l)) - 0.01;
            if (!best[r][l] || c < best[r][l].c) best[r][l] = { c, r0, l0 };
          }
    const out = Array(n).fill("");
    for (let r = n, l = m; r > 0 && best[r][l]; ) {
      const { r0, l0 } = best[r][l];
      out.fill(words(lines.slice(l0, l)), r0, r);
      r = r0;
      l = l0;
    }
    return out;
  };

  const read = async (file) => {
    const lib = await import("../pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = new URL("../pdf.worker.min.mjs", document.baseURI).href;
    const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const kelas = [],
      duty = [];
    let tarikh = "",
      names = [],
      cols = null;
    for (let p = 1; p <= doc.numPages; p++) {
      let items = (await (await doc.getPage(p)).getTextContent()).items
        .filter((i) => i.str && i.str.trim())
        .map((i) => ({
          s: i.str.trim(),
          x: i.transform[4] + i.width / 2,
          a: i.transform[4],
          y: i.transform[5],
          h: i.height || 10,
        }));
      const foot = Math.max(-1, ...items.filter((i) => FOOT.test(i.s) && i.y < 60).map((i) => i.y));
      items = items.filter((i) => i.y > foot + 3);
      const heads = items.filter((i) => /^absent$/i.test(i.s)).sort((a, b) => b.y - a.y);
      if (p === 1) {
        const top = items.filter((i) => !heads.length || i.y > heads[0].y + 8).sort((a, b) => b.y - a.y || a.a - b.a);
        for (const i of top) {
          const d = /(\d{1,2})\.?\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/.exec(i.s) || [],
            m = d[2] ? monthOf(d[2]) : -1;
          if (m >= 0 && !tarikh) tarikh = `${d[3]}-${String(m + 1).padStart(2, 0)}-${d[1].padStart(2, 0)}`;
        }
        const s = top.findIndex((i) => /not teach/i.test(i.s));
        if (s >= 0)
          names = [top[s].s.replace(/^.*not teach[^:]*:?/i, ""), ...top.slice(s + 1).map((i) => i.s)]
            .join(", ") // aSc drops the comma at the end of a line
            .split(/,|\band\b/)
            .map((x) => x.trim())
            .filter(Boolean);
      }
      const parts = heads.length ? heads.map((h, i) => [h, heads[i + 1]]) : cols ? [[null, null]] : [];
      for (const [h, below] of parts) {
        if (h) {
          cols = {};
          items
            .filter((i) => Math.abs(i.y - h.y) < 9 && HEAD[i.s.toLowerCase()])
            .forEach((i) => (cols[HEAD[i.s.toLowerCase()]] = i.x));
        }
        const isDuty = cols.duty !== undefined,
          key = isDuty ? "masa" : "waktu";
        if (cols[key] === undefined || cols.ganti === undefined) continue;
        const cell = {};
        items
          .filter(
            (i) =>
              (!h || i.y < h.y - 6) &&
              (!below || i.y > below.y + 6) &&
              !(below && /^duty$/i.test(i.s) && i.y < below.y + 40), // the title above the duty table
          )
          .forEach((i) => {
            const k = Object.keys(cols).sort((a, b) => Math.abs(cols[a] - i.x) - Math.abs(cols[b] - i.x))[0];
            (cell[k] = cell[k] || []).push(i);
          });
        const rows = (cell[key] || []).filter((i) => /\d|^[a-z]$/i.test(i.s)).sort((a, b) => b.y - a.y);
        if (!rows.length) continue;
        rows.forEach((r) => (r.cell = {}));
        Object.keys(cell)
          .filter((k) => k !== key && k !== "tiada")
          .forEach((k) =>
            cell[k].forEach((i) => {
              const r = rows.reduce((a, b) => (Math.abs(b.y - i.y) < Math.abs(a.y - i.y) ? b : a));
              (r.cell[k] = r.cell[k] || []).push(i);
            }),
          );
        const who = share(rows, (cell.tiada || []).sort((a, b) => b.y - a.y));
        rows.forEach((r, n) => {
          const o = { tiada: who[n] };
          // aSc may break a long name inside a word; the list at the top has it whole
          o.tiada = names.find((x) => tight(x) === tight(o.tiada)) || o.tiada;
          Object.keys(r.cell).forEach((k) => (o[k] = words(r.cell[k])));
          if (isDuty) duty.push({ ...o, masa: r.s });
          else kelas.push({ ...o, waktu: r.s });
        });
      }
    }
    return { tarikh, tiada: names, kelas, duty };
  };
  window.ReliefPdf = { read };
}
