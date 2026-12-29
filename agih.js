/* Shares out reliefs in rounds. Used by Relief Class and by Cikgu ganti in the duty admin.
   Everyone who is free gets one before anyone gets a second, and a second before anyone gets a third.
   Within a round `rank` decides who comes first. */
"use strict";
window.Agih = (() => {
  const cross = (a, b) => a[0] < b[1] && b[0] < a[1];
  const less = (a, b) => a.reduce((n, v, i) => n || v - b[i], 0) < 0;
  // rows: [{ t: [from, to], can: [ids free at that time] }]; load: { id: how many they have already that day };
  // rank(id): numbers, smaller first. Gives one id for each row, or "" when nobody can.
  const share = ({ rows, load: had, rank }) => {
    const all = rows.map((r) => ({ ...r, v: "" })),
      load = { ...had },
      mine = {},
      of = (i) => (mine[i] = mine[i] || []),
      ranks = {},
      cost = (i, n) => [
        (load[i] || 0) + n,
        ...(ranks[i] = ranks[i] || rank(i)),
      ];
    const give = (r, i) => {
      r.v = i;
      of(i).push(r);
      load[i] = (load[i] || 0) + 1;
    };
    const take = (r) => {
      mine[r.v] = mine[r.v].filter((x) => x !== r);
      load[r.v]--;
      r.v = "";
    };
    // look for a better teacher for a row, also by letting others pass a row of theirs along
    const better = (row) => {
      const now = row.v === "" ? null : cost(row.v, 0),
        seen = new Set([row]),
        queue = [{ r: row, up: null }];
      let best = null;
      for (const x of queue)
        for (const i of x.r.can) {
          // a teacher may stand in a chain once only; otherwise two of the rows could clash
          let twice = i === row.v;
          for (let y = x; y.up && !twice; y = y.up) twice = y.i === i;
          if (twice) continue;
          const hit = of(i).filter((o) => cross(o.t, x.r.t));
          if (!hit.length) {
            const c = cost(i, 1);
            if ((!now || less(c, now)) && (!best || less(c, best.c)))
              best = { c, i, x };
          }
          if (hit.length < 2)
            for (const o of hit.length ? hit : of(i))
              if (!seen.has(o)) {
                seen.add(o);
                queue.push({ r: o, up: x, i });
              }
        }
      if (!best) return false;
      const steps = [];
      for (let x = best.x, i = best.i; x; i = x.i, x = x.up)
        steps.push([x.r, i]);
      steps.forEach(([r]) => r.v !== "" && take(r));
      steps.forEach(([r, i]) => give(r, i));
      return true;
    };
    [...all].sort((a, b) => a.can.length - b.can.length).forEach(better);
    for (let n = 0, go = true; go && n < 200; n++)
      go = all.map(better).some(Boolean);
    return all.map((r) => r.v);
  };
  return { share };
})();
