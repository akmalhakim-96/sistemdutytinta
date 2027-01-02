/* Arrival turns over a whole school year: who has which school day, with holidays left out.
   plan: { "2027-01-04": [id of the first place, id of the second place, ...] }, school days only
   cuti: { "2027-01-22": "reason" }, weekdays without school */
(() => {
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const at = (d) => new Date(d + "T00:00:00Z"),
    iso = (t) => t.toISOString().slice(0, 10),
    plus = (d, n) => iso(new Date(+at(d) + n * 864e5)),
    apart = (a, b) => Math.abs(at(a) - at(b)) / 864e5,
    dayName = (d) => DAYS[at(d).getUTCDay() - 1] || "",
    weekOf = (d) => plus(d, -((at(d).getUTCDay() + 6) % 7));
  const weekdays = (from, to) => {
    const l = [];
    for (let d = from; d <= to; d = plus(d, 1)) if (dayName(d)) l.push(d);
    return l;
  };
  const daysOf = (plan) => Object.keys(plan).sort();
  // The week people see: the one that holds the next Arrival. Over a long holiday that is the first week back.
  const shownWeek = (plan, today) =>
    weekOf(daysOf(plan).find((d) => d >= today) || today);
  const places = (slots, day) =>
    slots.filter((s) => s.categoryId === "arrival" && s.day === day);
  // The roster with the Arrival names and dates of one week put in
  const weekly = (slots, plan, cuti, monday) => {
    if (!daysOf(plan).length) return slots;
    const n = {};
    return slots.map((s) => {
      if (s.categoryId !== "arrival") return s;
      const date = plus(monday, DAYS.indexOf(s.day)),
        k = (n[s.day] = (n[s.day] || 0) + 1) - 1,
        id = (plan[date] || [])[k];
      return { ...s, date, teacherIds: id ? [id] : [], off: cuti[date] };
    });
  };
  // 0 when the day is free, 1 with another duty, 3 when `heavy` says there are too many lessons
  const hasDuty = (slots, heavy) => {
    const on = new Set(
      slots
        // the Friday turns are done by everyone, so they do not keep anyone from Arrival
        .filter(
          (s) =>
            s.categoryId !== "arrival" && !/\bpusing:L?\d/.test(s.group || ""),
        )
        .flatMap((s) => s.teacherIds.map((i) => i + s.day)),
    );
    return (id, date) =>
      heavy && heavy(id, dayName(date)) ? 3 : +on.has(id + dayName(date));
  };

  // Cheapest way to give each row its own column (Hungarian method); there are at least as many columns as rows
  const match = (cost) => {
    const n = cost.length,
      m = cost[0].length,
      u = Array(n + 1).fill(0),
      v = Array(m + 1).fill(0),
      p = Array(m + 1).fill(0),
      way = Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const min = Array(m + 1).fill(Infinity),
        used = Array(m + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = Infinity,
          j1 = 0;
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (c < min[j]) {
            min[j] = c;
            way[j] = j0;
          }
          if (min[j] < delta) {
            delta = min[j];
            j1 = j;
          }
        }
        for (let j = 0; j <= m; j++)
          if (used[j]) {
            u[p[j]] += delta;
            v[j] -= delta;
          } else min[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do {
        p[j0] = p[way[j0]];
        j0 = way[j0];
      } while (j0);
    }
    const out = [];
    for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
    return out;
  };

  // Give out the turns from `from` to `to`. Everyone has one turn before anyone has the next, as far as possible on a
  // day without another duty and well after their last turn. Days before `from` stay as they are and are counted.
  const make = ({ plan, cuti, from, to, slots, teachers, heavy }) => {
    const out = {},
      busy = hasDuty(slots, heavy),
      count = {},
      last = {},
      days = {},
      seat = {};
    const took = (i, d, k) => {
      count[i] = (count[i] || 0) + 1;
      last[i] = d;
      days[i + dayName(d)] = (days[i + dayName(d)] || 0) + 1;
      seat[i + k] = (seat[i + k] || 0) + 1;
    };
    daysOf(plan).forEach((d) => {
      if (d >= from) return;
      out[d] = plan[d];
      plan[d].forEach((i, k) => took(i, d, k));
    });
    // someone who joined later does not have to catch up
    const most = Math.max(0, ...teachers.map((t) => count[t.id] || 0));
    teachers.forEach(
      (t) => (count[t.id] = Math.max(count[t.id] || 0, most - 1, 0)),
    );
    const open = weekdays(from, to)
      .filter((d) => !cuti[d])
      .flatMap((d) => places(slots, dayName(d)).map((_, k) => [d, k]));
    while (open.length && teachers.length) {
      const low = Math.min(...teachers.map((t) => count[t.id])),
        pool = teachers.filter((t) => count[t.id] === low),
        now = open.splice(0, pool.length);
      match(
        now.map(([d, k], n) =>
          pool.map((t) => {
            const gap = last[t.id] ? apart(d, last[t.id]) : 99;
            return (
              busy(t.id, d) * 1000 +
              (gap ? Math.max(0, 14 - gap) * 40 : 1e6) +
              // a post that has no name yet comes late in the round
              (/\(/.test(t.name) ? (now.length - n) * 3 : 0) +
              (t.light && now.length < pool.length ? 30 : 0) +
              (days[t.id + dayName(d)] || 0) * 6 +
              (seat[t.id + k] || 0) * 4 +
              Math.random() * 3
            );
          }),
        ),
      ).forEach((c, n) => {
        const [d, k] = now[n];
        (out[d] = out[d] || [])[k] = pool[c].id;
        took(pool[c].id, d, k);
      });
    }
    return untangle(out, busy, plus(from, -1));
  };

  // After `after`, nobody should have Arrival on a day with another duty. The turns are traded with days close by.
  const untangle = (plan, busy, after) => {
    const out = Object.fromEntries(
        Object.entries(plan).map(([d, l]) => [d, [...l]]),
      ),
      days = daysOf(out).filter((d) => d > after);
    // First a whole round at a time: the same people, each as near as possible to the day they had
    const open = days.flatMap((d) => out[d].map((_, k) => [d, k]));
    while (open.length) {
      const now = [],
        who = [];
      while (open.length && now.length < 45) {
        const i = out[open[0][0]][open[0][1]];
        if (!i || who.includes(i)) break;
        now.push(open.shift());
        who.push(i);
      }
      if (!now.length) {
        open.shift();
        continue;
      }
      if (!now.some(([d], n) => busy(who[n], d))) continue;
      const first = now[0][0],
        all = daysOf(out),
        // the same person's turns outside this round, also on a day that this round shares with the next one
        others = who.map((i) =>
          all.filter(
            (d) =>
              apart(d, first) < 90 &&
              out[d].some(
                (j, k) => j === i && !now.some((q) => q[0] === d && q[1] === k),
              ),
          ),
        );
      match(
        now.map(([d], n) =>
          who.map((i, c) => {
            const gap = Math.min(99, ...others[c].map((e) => apart(d, e)));
            return (
              busy(i, d) * 1000 +
              (gap ? Math.max(0, 10 - gap) * 60 : 1e6) +
              Math.abs(n - c) * 2
            );
          }),
        ),
      ).forEach((c, n) => (out[now[n][0]][now[n][1]] = who[c]));
    }
    const roomy = (i, d, not) =>
      daysOf(out).every(
        (e) => e === not || !out[e].includes(i) || apart(d, e) >= 5,
      );
    // then one by one, for the few that are left
    for (const d of days)
      out[d].forEach((i, k) => {
        if (!i || !busy(i, d)) return;
        const near = days
          .filter((e) => e !== d && apart(d, e) < 60 && !busy(i, e))
          .sort((a, b) => apart(a, d) - apart(b, d));
        for (const e of near)
          for (let m = 0; m < out[e].length; m++) {
            const j = out[e][m];
            if (
              !j ||
              j === i ||
              busy(j, d) ||
              !roomy(i, e, d) ||
              !roomy(j, d, e)
            )
              continue;
            out[d][k] = j;
            out[e][m] = i;
            return;
          }
      });
    return out;
  };

  // School is closed on `off`: whoever had those days moves to the next school day, and everyone after them moves along
  const pushBack = (plan, off) => {
    const from = [...off].sort()[0],
      out = {},
      later = daysOf(plan).filter((d) => d >= from);
    daysOf(plan).forEach((d) => d < from && (out[d] = plan[d]));
    later
      .filter((d) => !off.includes(d))
      .forEach((d, n) => (out[d] = plan[later[n]]));
    return out;
  };
  // Those days are school days after all: everyone moves back. The last days are then empty, and `tidy` fills them.
  const pullUp = (plan, on) => {
    const all = daysOf(plan),
      back = on.filter((d) => !plan[d] && d < all[all.length - 1]);
    if (!back.length) return plan;
    const from = [...back].sort()[0],
      out = {},
      later = all.filter((d) => d >= from);
    all.forEach((d) => d < from && (out[d] = plan[d]));
    [...later, ...back]
      .sort()
      .forEach((d, n) => (out[d] = later[n] ? plan[later[n]] : []));
    return out;
  };

  // Keep the turns right after teachers or duties change: empty places from today on are filled, someone new gets a fair
  // share, and after `after` nobody has Arrival on a day with another duty. Everything else stays as it is.
  const tidy = (plan, { slots, teachers, today, after, heavy }) => {
    if (!daysOf(plan).length || !teachers.length) return plan;
    const busy = hasDuty(slots, heavy),
      known = new Set(teachers.map((t) => t.id)),
      out = {},
      days = daysOf(plan),
      ahead = days.filter((d) => d >= today);
    days.forEach((d) => {
      out[d] =
        d < today
          ? plan[d]
          : places(slots, dayName(d)).map((_, k) =>
              known.has(plan[d][k]) && plan[d].indexOf(plan[d][k]) === k
                ? plan[d][k]
                : "",
            );
    });
    const total = {},
      left = {};
    teachers.forEach((t) => (total[t.id] = left[t.id] = 0));
    days.forEach((d) =>
      out[d].forEach((i) => {
        if (!(i in total)) return;
        total[i]++;
        if (d >= today) left[i]++;
      }),
    );
    const gap = (i, d) =>
      Math.min(
        99,
        ...days.filter((e) => out[e].includes(i)).map((e) => apart(d, e)),
      );
    for (const d of ahead)
      out[d].forEach((i, k) => {
        if (i) return;
        const cost = (t) =>
            total[t.id] * 100 +
            busy(t.id, d) * 1000 +
            Math.max(0, 7 - gap(t.id, d)) * 200,
          t = teachers
            .filter((q) => !out[d].includes(q.id))
            .sort((a, b) => cost(a) - cost(b))[0];
        if (!t) return;
        out[d][k] = t.id;
        total[t.id]++;
        left[t.id]++;
      });
    const share = Math.floor(
      ahead.reduce((n, d) => n + out[d].length, 0) / teachers.length,
    );
    for (const t of teachers)
      while (total[t.id] < share) {
        let best = null;
        for (const d of ahead) {
          if (d <= after || busy(t.id, d) || out[d].includes(t.id)) continue;
          const g = gap(t.id, d);
          if (g < 7) continue;
          out[d].forEach((i, k) => {
            if (left[i] <= left[t.id] + 1) return;
            const v = left[i] * 100 + Math.min(g, 30);
            if (!best || v > best.v) best = { v, d, k, i };
          });
        }
        if (!best) break;
        out[best.d][best.k] = t.id;
        left[best.i]--;
        total[best.i]--;
        left[t.id]++;
        total[t.id]++;
      }
    return untangle(out, busy, after);
  };

  // Who can take the place of the person at `date`, best first: [{ id, date, k }]. The two trade turns (that person takes
  // the one at `date` and `k`), so nobody gains or loses one. Best is when both are free on their new day and well away from
  // their other turns, the day is soon, and it is in another week, as the names of a week may have been shared already.
  // An empty place has nothing to trade: it goes to whoever has the fewest turns, with an empty `date`.
  const offers = (plan, date, k, { slots, teachers, heavy, today }) => {
    const was = plan[date][k],
      busy = hasDuty(slots, heavy),
      days = daysOf(plan),
      on = {};
    days.forEach((d) => plan[d].forEach((i) => i && (on[i] = on[i] || []).push(d)));
    const near = (i, d, not) => {
      const gap = Math.min(
        99,
        ...(on[i] || []).filter((e) => e !== not).map((e) => apart(d, e)),
      );
      return Math.max(0, 5 - gap) * 300 + Math.max(0, 11 - gap) * 10;
    };
    const best = {},
      put = (id, e, m, cost) => {
        if (!best[id] || cost < best[id].cost) best[id] = { id, date: e, k: m, cost };
      };
    const staff = teachers.filter((t) => !plan[date].includes(t.id)),
      known = new Set(staff.map((t) => t.id));
    if (was)
      for (const e of days) {
        if (e < today || e === date || plan[e].includes(was)) continue;
        plan[e].forEach((id, m) => {
          if (!known.has(id)) return;
          put(
            id,
            e,
            m,
            (busy(id, date) + busy(was, e)) * 1000 +
              near(id, date, e) +
              near(was, e, date) +
              apart(e, date) * 2 +
              (weekOf(e) === weekOf(date) ? 60 : 0) +
              (e < date ? 20 : 0),
          );
        });
      }
    if (!Object.keys(best).length)
      staff.forEach((t) =>
        put(
          t.id,
          "",
          0,
          busy(t.id, date) * 1000 +
            (on[t.id] || []).length * 100 +
            near(t.id, date),
        ),
      );
    return Object.values(best)
      .sort((a, b) => a.cost - b.cost)
      .map(({ cost, ...q }) => q);
  };
  const swap = (plan, date, k, { id, date: e, k: m }) => {
    const out = { ...plan, [date]: [...plan[date]] };
    if (e) {
      out[e] = [...plan[e]];
      out[e][m] = plan[date][k];
    }
    out[date][k] = id;
    return out;
  };

  // Duties that a group takes in turns. `now` is who has each duty, [[id, ...], ...], and `done` how often each one has had
  // it, this round included, [{ id: n }, ...]. Gives the next round: as many people in each duty as now, everyone in the
  // duty they have had least, and nobody in the same one twice running where that can be helped.
  const rotate = (now, done) => {
    const people = now.flat(),
      seats = now.flatMap((l, k) => l.map(() => k)),
      at = Object.fromEntries(now.flatMap((l, k) => l.map((i) => [i, k]))),
      out = now.map(() => []);
    if (!people.length) return out;
    match(
      people.map((i) => {
        const had = done.map((c) => c[i] || 0),
          low = Math.min(...had);
        return seats.map(
          (k) =>
            100 * (had[k] - low) ** 2 +
            (at[i] === k ? 150 : 0) +
            Math.random() * 3,
        );
      }),
    ).forEach((c, n) => out[seats[c]].push(people[n]));
    return out;
  };

  window.Giliran = {
    rotate,
    DAYS,
    plus,
    dayName,
    weekOf,
    weekdays,
    daysOf,
    shownWeek,
    places,
    weekly,
    hasDuty,
    make,
    pushBack,
    pullUp,
    tidy,
    offers,
    swap,
  };
})();
