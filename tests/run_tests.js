// Node tests for the engine and the ledger.
// Usage: node tests/run_tests.js   (Node 18 or newer, no packages needed)

const path = require("path");
const OUT_DIR = process.argv[2] || path.resolve(__dirname, "..");
const UH = require(path.join(OUT_DIR, "assets", "engine.js"));
const MODEL = require(path.join(OUT_DIR, "assets", "model.js"));
const SAMPLE = require(path.join(OUT_DIR, "assets", "sample-data.js"));
const Store = require(path.join(OUT_DIR, "assets", "store.js"));

let passed = 0, failed = 0;
function ok(cond, name, detail) {
  if (cond) passed++;
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail) : "")); }
}
function near(a, b, tol, name) { ok(Math.abs(a - b) <= tol, name, { got: a, want: b, tol }); }

// ---------- encoding ----------
{
  const m = { features: [
    { name: "A", kind: "num", edges: [3, 6, 12] },
    { name: "B", kind: "cat", levels: [{ v: 1, label: "x" }, { v: 2, label: "y" }], other: true },
    { name: "C", kind: "cat", levels: [{ v: 0, label: "n" }, { v: 1, label: "y" }], other: false }
  ] };
  ok(UH.layout(m).total === 4 + 3 + 2, "layout total");
  ok(UH.levelIndex(m.features[0], 0) === 0, "num below first edge");
  ok(UH.levelIndex(m.features[0], 2.99) === 0, "num just below edge");
  ok(UH.levelIndex(m.features[0], 3) === 1, "num on an edge goes up");
  ok(UH.levelIndex(m.features[0], 11) === 2, "num mid bin");
  ok(UH.levelIndex(m.features[0], 12) === 3, "num on last edge");
  ok(UH.levelIndex(m.features[0], 9999) === 3, "num far above");
  ok(UH.levelIndex(m.features[0], "") === 0, "num empty string is zero");
  ok(UH.levelIndex(m.features[0], "abc") === 0, "num junk is zero");
  ok(UH.levelIndex(m.features[0], -5) === 0, "num negative");
  ok(UH.levelIndex(m.features[1], 2) === 1, "cat known");
  ok(UH.levelIndex(m.features[1], "2") === 1, "cat known as string");
  ok(UH.levelIndex(m.features[1], 77) === 2, "cat unknown goes to other");
  ok(UH.levelIndex(m.features[2], 77) === -1, "cat unknown without other is nothing");
  ok(JSON.stringify(UH.encode(m, { A: 7, B: 1, C: 1 })) === JSON.stringify([2, 4, 8]), "encode columns", UH.encode(m, { A: 7, B: 1, C: 1 }));
  ok(JSON.stringify(UH.encode(m, { A: 7, B: 1, C: 9 })) === JSON.stringify([2, 4]), "encode skips unknown without other");
  ok(JSON.stringify(UH.encode(m, {})) === JSON.stringify([0, 6]), "encode with missing fields", UH.encode(m, {}));
  ok(UH.levelLabel(m.features[0], 4) === "3 to 5", "num label range", UH.levelLabel(m.features[0], 4));
  ok(UH.levelLabel(m.features[0], 1) === "under 3", "num label low");
  ok(UH.levelLabel(m.features[0], 40) === "12 or more", "num label high");
  const z = { name: "Z", kind: "num", edges: [1, 2, 4] };
  ok(UH.levelLabel(z, 0) === "0" && UH.levelLabel(z, 1) === "1" && UH.levelLabel(z, 3) === "2 to 3", "num label for a bin with one value", [0, 1, 3].map((x) => UH.levelLabel(z, x)));
}

// ---------- model ----------
{
  ok(MODEL.schema === "cover-a-day-model/1", "model schema");
  ok(MODEL.coef.length === 5 && MODEL.intercept.length === 5, "five classes");
  ok(MODEL.coef.every(r => r.length === UH.layout(MODEL).total), "coef width matches layout");
  const g = UH.checkGolden(MODEL);
  ok(g.ok && g.count >= 8, "golden vectors", g);
  for (const pet of SAMPLE.pets) {
    const p = UH.predict(MODEL, pet.input);
    near(p.reduce((a, b) => a + b, 0), 1, 1e-12, "probs sum " + pet.id);
    ok(p.every(x => x > 0 && x < 1), "probs in range " + pet.id);
  }
  // a profile with nothing filled in still gives an answer
  const empty = UH.predict(MODEL, {});
  near(empty.reduce((a, b) => a + b, 0), 1, 1e-12, "empty input sums to one");
  // junk values do not throw
  const junk = UH.predict(MODEL, { Type: "zebra", Age: "old", Fee: -3, PhotoAmt: 1e9, DescWords: NaN });
  ok(junk.every(x => isFinite(x)), "junk input stays finite");
}

// ---------- survival maths ----------
{
  const p = [0.03, 0.21, 0.27, 0.22, 0.27];
  near(UH.survival(p, -1), 1, 1e-12, "S before listing");
  near(UH.survival(p, 1e-9), 0.97, 1e-6, "S just after day 0");
  near(UH.survival(p, 7), 0.76, 1e-12, "S at day 7");
  near(UH.survival(p, 30), 0.49, 1e-12, "S at day 30");
  near(UH.survival(p, 60), 0.38, 1e-12, "S at day 60");
  near(UH.survival(p, 90), 0.27, 1e-12, "S at day 90");
  near(UH.survival(p, 95), 0.27, 1e-12, "S at day 95");
  let prev = 1, mono = true;
  for (let t = 0; t <= 100; t += 0.25) { const s = UH.survival(p, t); if (s > prev + 1e-12) mono = false; prev = s; }
  ok(mono, "S never rises");
  const mean = 3.5 * p[1] + 18.5 * p[2] + 60 * p[3] + 100 * p[4];
  near(UH.area(p, 0, 100), mean, 1e-6, "area over the horizon equals the midpoint mean");
  near(UH.remainingDays(p, 0), mean, 1e-6, "remaining at listing");
  near(UH.remainingDays(p, 95), 5, 1e-9, "remaining at day 95");
  near(UH.remainingDays(p, 99.5), 0.5, 1e-9, "remaining at day 99.5");
  ok(UH.remainingDays(p, 100) === null, "no estimate at the horizon");
  ok(UH.remainingDays(p, 140) === null, "no estimate past the horizon");
  // conditional on having waited 30 days: only classes 3 and 4 are left
  near(UH.remainingDays(p, 30), (0.22 * 30 + 0.27 * 70) / 0.49, 1e-6, "remaining at day 30");
  // numeric integration agrees with the closed form
  let num = 0; const step = 0.01;
  for (let t = 12; t < 100; t += step) num += UH.survival(p, t + step / 2) * step;
  near(UH.remainingDays(p, 12), num / UH.survival(p, 12), 1e-3, "remaining at day 12 vs numeric integral");
  near(UH.daysWithin(p, 12, 88), UH.remainingDays(p, 12), 1e-9, "daysWithin over the rest equals remaining");
  ok(UH.daysWithin(p, 12, 30) <= 30 && UH.daysWithin(p, 12, 30) <= UH.remainingDays(p, 12), "daysWithin is bounded");
  near(UH.daysWithin(p, 95, 30), 5, 1e-9, "daysWithin stops at the horizon");
  near(UH.waitingAtHorizon(p, 0), 0.27, 1e-12, "waiting at horizon from listing");
  near(UH.waitingAtHorizon(p, 30), 0.27 / 0.49, 1e-12, "waiting at horizon from day 30");
  near(UH.waitingAtHorizon(p, 92), 1, 1e-12, "waiting at horizon when past day 90");
  // extreme distributions
  near(UH.remainingDays([0, 0, 0, 0, 1], 40), 60, 1e-9, "all still waiting");
  near(UH.remainingDays([1, 0, 0, 0, 0], 0), 0, 1e-9, "all adopted the same day");
  near(UH.remainingDays([0, 1, 0, 0, 0], 0), 3.5, 1e-6, "all in the first week");
  ok(isFinite(UH.remainingDays([0, 1, 0, 0, 0], 50)), "impossible condition stays finite");
  const med = UH.medianHomeDay(p, 0);
  near(UH.survival(p, med), 0.5, 1e-6, "median day has half still waiting");
  ok(UH.medianHomeDay([0, 0, 0, 0.4, 0.6], 0) === null, "no median when most never leave");
}

// ---------- simulation agrees with the maths ----------
{
  const p = [0.03, 0.21, 0.27, 0.22, 0.27];
  const r = UH.rng(7);
  for (const d of [0, 10, 45]) {
    let sum = 0, nulls = 0; const n = 200000;
    for (let i = 0; i < n; i++) {
      const day = UH.drawHomeDay(p, d, r);
      if (day === null) { nulls++; sum += 100 - d; }
      else { if (day <= d || day > 90) { ok(false, "drawHomeDay range", { day, d }); break; } sum += day - d; }
    }
    const top = UH.survival(p, d);
    near(nulls / n, p[4] / top, 0.005, "share never adopted, from day " + d);
    // whole days round up, so the simulated mean sits up to one day above
    const expected = d === 0 ? UH.area(p, 0, 100) / top : UH.remainingDays(p, d);
    ok(sum / n - expected > -0.3 && sum / n - expected < 1.0, "simulated mean near the estimate, from day " + d, { sim: sum / n, expected });
  }
}

// ---------- money ----------
{
  ok(UH.fee(1000) === 130, "fee on RM 10", UH.fee(1000));
  ok(UH.fee(3000) === 190, "fee on RM 30", UH.fee(3000));
  ok(UH.fee(0) === 0, "no fee on nothing");
  for (const amt of [1000, 1234, 3000, 4999, 20000]) {
    const charge = UH.grossUp(amt);
    const net = charge - UH.fee(charge);
    ok(net >= amt && net - amt <= 2, "grossUp leaves the amount intact " + amt, { charge, net });
  }
  ok(UH.rm(4330) === "RM 43.30", "rm cents", UH.rm(4330));
  ok(UH.rm(3500) === "RM 35", "rm whole", UH.rm(3500));
  ok(UH.rm(123456700) === "RM 1,234,567", "rm thousands", UH.rm(123456700));
  ok(UH.rm(5) === "RM 0.05", "rm small", UH.rm(5));
  ok(UH.wordCount("  two   words \n") === 2 && UH.wordCount("") === 0 && UH.wordCount(null) === 0, "word count");
}

// ---------- explanation ----------
{
  const pet = SAMPLE.pets.find(x => x.id === "kopi");
  const ex = UH.explain(MODEL, pet.input, 0);
  ok(Array.isArray(ex) && ex.length > 0, "explain returns factors");
  ok(ex.every(e => isFinite(e.days) && typeof e.label === "string" && typeof e.value === "string"), "explain factors are well formed");
  ok(ex.every((e, i) => i === 0 || Math.abs(ex[i - 1].days) >= Math.abs(e.days)), "explain sorted by size");
  const same = UH.explain(MODEL, MODEL.baseline["1"], 0);
  ok(same.length === 0, "typical profile has nothing to explain", same);
}

// ---------- ledger ----------
function freshStore() { return Store.create(MODEL, SAMPLE, null); }
{
  const s = freshStore();
  ok(s.audit().ok, "audit at start", s.audit());
  ok(s.waiting().length === SAMPLE.pets.length, "all sample animals waiting or long stay");
  const rank = s.ranking();
  ok(rank.every((v, i) => i === 0 || rank[i - 1].gapDays >= v.gapDays), "ranking is by gap");
  for (const v of rank) {
    ok(v.needDays >= 1 && v.needDays <= 100, "need in range " + v.pet.id, v.needDays);
    ok(v.d + v.needDays <= 100 || v.pet.status === "longstay", "need stays inside the horizon " + v.pet.id, { d: v.d, need: v.needDays });
    const card = s.card(v.pet.id);
    ok(card.length === 100, "card has 100 days " + v.pet.id);
    const cnt = k => card.filter(c => c === k).length;
    ok(cnt("c") + cnt("m") + cnt("s") === Math.min(v.d, 100), "card past days " + v.pet.id);
    if (v.pet.status === "waiting") {
      ok(cnt("p") + cnt("q") === Math.min(v.coveredDays, 100 - v.d), "card covered-ahead days " + v.pet.id, { p: cnt("p"), covered: v.coveredDays });
      ok(cnt("n") === Math.min(v.gapDays, 100 - v.d - cnt("p") - cnt("q")), "card needed days " + v.pet.id, { n: cnt("n"), gap: v.gapDays });
    } else {
      const blk = s.block(v.pet.id);
      ok(blk.length === 30 && blk.filter(c => c === "n").length === 30 - Math.min(30, v.coveredDays), "long-stay block " + v.pet.id, blk.join(""));
    }
  }
  // The five puppies cost five bowls
  ok(s.view("lima").costSen === 5 * 650, "listing of five costs five times", s.view("lima").costSen);
  // quote and cover
  const top = rank[0];
  const q = s.quote(top.pet.id, 7, 10);
  ok(q.ok && q.priceSen === 7 * top.costSen, "quote price");
  ok(q.tipSen === Math.round(q.priceSen * 0.1), "quote tip");
  ok(q.chargeSen === q.priceSen + q.tipSen + q.feeSen, "quote adds up");
  ok(q.chargeSen - UH.fee(q.chargeSen) >= q.priceSen + q.tipSen, "fee is fully passed on");
  const small = s.quote(top.pet.id, 1, 0);
  ok(!small.ok && small.reason === "minimum" && small.minDays >= 2, "minimum purchase", small);
  const before = s.view(top.pet.id);
  const done = s.cover(top.pet.id, 7, { tipPct: 10 });
  const after = s.view(top.pet.id);
  ok(done.done && after.coveredDays === before.coveredDays + 7, "cover adds days", { before: before.coveredDays, after: after.coveredDays });
  ok(after.mineDays === 7, "the days are mine");
  ok(s.state.me.paidSen === q.priceSen && s.state.platform.tipSen === q.tipSen, "money recorded");
  ok(s.audit().ok, "audit after cover", s.audit());
  ok(s.quote("nope", 3, 0).ok === false, "quote for unknown animal");
  ok(s.cover(top.pet.id, 0, {}).ok === false, "cover zero days refused");
  ok(s.cover(top.pet.id, -4, {}).ok === false, "cover negative days refused");
  ok(s.cover(top.pet.id, "abc", {}).ok === false, "cover junk refused");
}
{
  // overflow: buying more than the gap sends the rest down the line
  const s = freshStore();
  const v = s.view("putih");
  const gap = v.gapDays;
  const q = s.quote("putih", gap + 6, 0);
  ok(q.hereDays === Math.max(gap, 1) && q.overDays === gap + 6 - Math.max(gap, 1), "quote splits at the gap", { gap, q: { here: q.hereDays, over: q.overDays } });
  ok(q.nextPet && q.nextPet.rescuerId === "r3", "overflow stays with the same rescuer", q.nextPet && q.nextPet.id);
  const res = s.cover("putih", gap + 6, {});
  ok(res.parts.length >= 2, "cover placed in parts", res.parts);
  ok(res.parts.reduce((a, p) => a + p.sen, 0) === res.priceSen, "parts add up to the price");
  ok(s.view("putih").gapDays === 0, "first animal is now full");
  ok(s.audit().ok, "audit after overflow", s.audit());
}
{
  // a day passes: one covered day is released, an uncovered one is paid by the rescuer
  const s = freshStore();
  s.state.sponsor.bowlsPerDay = 0; s.state.sponsor.leftToday = 0;
  const id = "kopi";
  s.cover(id, 3, {});
  const b = s.view(id), relBefore = b.pet.releasedSen, histBefore = b.pet.history.length;
  // stop other supporters from interfering with this check
  const rngBefore = s.state.rng;
  s.tick();
  const a = s.view(id);
  if (a.pet.status === "waiting") {
    ok(a.d === b.d + 1, "one more day in care");
    ok(a.pet.releasedSen === relBefore + a.costSen, "one day released");
    ok(a.pet.history.length === histBefore + 1 && a.pet.history.slice(-1) === "m", "history marks a day covered by me", a.pet.history.slice(-3));
    ok(s.state.me.daysUsed === 1 && a.pet.mineDaysUsed === 1, "one of my days was used");
    const card = s.card(id);
    ok(card[a.d - 1] === "m" && card[a.d] === "q" && card[a.d + 1] === "q", "card shows my used day and my two days ahead", card.slice(a.d - 1, a.d + 3));
  }
  ok(s.state.day === 1, "day advanced");
  ok(s.audit().ok, "audit after a day", s.audit());
  ok(s.state.rng !== rngBefore, "random position moves");
}
{
  // going home moves unused days to the same rescuer's animal with the biggest gap
  const s = freshStore();
  s.cover("milo", 10, {});
  const mine = s.view("milo").mineSen;
  const heldBefore = s.view("milo").heldSen;
  const others = ["kopi", "putih", "datuk"].map(id => ({ id, held: s.view(id).heldSen }));
  const res = s.goHome("milo", true);
  ok(s.view("milo").pet.status === "home" && s.view("milo").heldSen === 0, "animal is home and holds nothing");
  ok(res.leftoverSen === heldBefore && res.mineSen === mine, "leftover reported", res);
  const gained = others.reduce((sum, o) => sum + (s.view(o.id).heldSen - o.held), 0);
  ok(gained === heldBefore, "all of it stayed with the rescuer's other animals", { gained, heldBefore });
  ok(s.state.me.homeCount === 1, "counted as one of mine gone home");
  const ev = s.state.events[s.state.events.length - 1];
  ok(ev.kind === "home" && ev.mine === true && ev.moved.length >= 1, "home event recorded", ev);
  ok(s.goHome("milo", true) === null, "going home twice does nothing");
  ok(s.quote("milo", 5, 0).ok === false, "cannot cover an animal that is home");
  ok(s.audit().ok, "audit after going home", s.audit());
  const my = s.myView();
  ok(my.past.some(v => v.pet.id === "milo") && my.active.length >= 1, "my view shows where the days went", { active: my.active.map(v => v.pet.id) });
}
{
  // a rescuer whose last animal goes home keeps the money for the next one
  const s = freshStore();
  for (const id of ["teh", "nasilemak", "bujang"]) if (id !== "bujang") s.goHome(id, true);
  // fill everyone else so nothing has a gap, then send the last r1 animal home
  let guard = 0;
  while (s.ranking()[0].gapDays > 0 && guard++ < 500) { const t = s.ranking()[0]; s.cover(t.pet.id, Math.max(t.gapDays, Math.ceil(1000 / t.costSen)), { by: "others" }); }
  ok(s.ranking()[0].gapDays === 0, "everyone is full");
  const held = s.view("bujang").heldSen;
  s.goHome("bujang", true);
  ok(s.state.rescuers.r1.reserveSen === held, "money kept for the rescuer's next animal", { reserve: s.state.rescuers.r1.reserveSen, held });
  ok(s.audit().ok, "audit with a reserve", s.audit());
  const v = s.addPet({ name: "Test", rescuerId: "r1", input: Object.assign({}, MODEL.baseline["2"]), look: { species: "cat", base: "#888", ears: "up", pattern: "plain" }, story: "" });
  ok(s.state.rescuers.r1.reserveSen === 0 && v.heldSen === held, "reserve moves to the new animal");
  ok(s.audit().ok, "audit after a new animal", s.audit());
}
{
  // bowls: one a day, only for animals in line, sponsor spend is fixed
  const s = freshStore();
  const choices = s.bowlChoices();
  ok(choices.length === 3, "three bowl choices");
  ok(s.bowl("putih").ok === false || choices.some(c => c.pet.id === "putih"), "cannot send a bowl to an animal outside the line");
  const r1 = s.bowl(choices[0].pet.id);
  ok(r1.ok && r1.streak === 1, "first bowl");
  ok(s.bowl(choices[1].pet.id).reason === "done-today", "one bowl a day");
  ok(s.canBowl() === false, "canBowl is false after giving");
  const given0 = s.state.sponsor.givenSen;
  s.tick();
  ok(s.state.sponsor.givenSen === SAMPLE.sponsor.bowlsPerDay * SAMPLE.sponsor.bowlSen, "sponsor spend per day is fixed", { given: s.state.sponsor.givenSen, given0 });
  const r2 = s.bowl(s.bowlChoices()[0].pet.id);
  ok(r2.ok && r2.streak === 2, "streak grows on the next day", r2);
  s.advance(2);
  const r3 = s.bowl(s.bowlChoices()[0].pet.id);
  ok(r3.ok && r3.streak === 1, "streak resets after a missed day", r3);
  ok(s.audit().ok, "audit after bowls", s.audit());
}
{
  // long run: nothing is created or lost, animals go home, long stays switch over
  const s = freshStore();
  s.setGuardian(true);
  ok(s.state.me.purchases.length === 1 && s.state.me.purchases[0].guardian, "Guardian buys at once");
  let allOk = true, sawHome = false, sawLong = false;
  for (let i = 0; i < 150; i++) {
    s.tick();
    if (i % 9 === 0) { const t = s.ranking()[0]; if (t && t.gapDays > 0) s.cover(t.pet.id, Math.max(3, t.gapDays), {}); }
    if (i % 17 === 0) s.addPet({ name: "N" + i, rescuerId: "r2", input: Object.assign({}, MODEL.baseline[i % 2 ? "1" : "2"]), look: { species: "dog", base: "#888", ears: "up", pattern: "plain" }, story: "" });
    const a = s.audit();
    if (!a.ok) { allOk = false; console.log("audit broke on day", s.state.day, a); break; }
    for (const v of s.waiting()) {
      if (v.pet.status === "waiting" && v.d >= 100) { allOk = false; console.log("waiting past horizon", v.pet.id); }
      if (v.pet.status === "longstay") sawLong = true;
      if (v.coveredDays < 0 || v.gapDays < 0 || v.heldSen < 0) { allOk = false; console.log("negative", v.pet.id); }
      if (s.card(v.pet.id).length !== 100) { allOk = false; console.log("card length", v.pet.id); }
    }
    if (s.homes().length) sawHome = true;
  }
  ok(allOk, "150 days without a broken invariant");
  ok(sawHome, "animals went home during the run");
  ok(sawLong, "some animal became a long stay");
  ok(s.state.me.purchases.filter(p => p.guardian).length === 6, "Guardian charged every 30 days", s.state.me.purchases.filter(p => p.guardian).length);
  const total = Object.values(s.state.rescuers).reduce((a, r) => a + r.paidOutSen + r.pendingSen, 0);
  ok(total === s.state.ledger.releasedSen, "released money equals what rescuers were paid or are owed", { total, released: s.state.ledger.releasedSen });
  // saved state can be loaded again and carries on identically
  const copy = JSON.parse(JSON.stringify(s.state));
  const s2 = Store.create(MODEL, SAMPLE, copy);
  s.advance(5); s2.advance(5);
  ok(JSON.stringify(s.state) === JSON.stringify(s2.state), "a reloaded world continues the same way");
  // a state saved under another model is not reused
  const other = JSON.parse(JSON.stringify(s.state)); other.modelTag = "something else";
  ok(Store.create(MODEL, SAMPLE, other).state.day === 0, "state from another model starts fresh");
  s.reset();
  ok(s.state.day === 0 && s.state.me.purchases.length === 0 && s.audit().ok, "reset");
}
{
  // rescuer view
  const s = freshStore();
  const rv = s.rescuerView("r2");
  ok(rv.animals.length === 4, "rescuer has four animals", rv.animals.length);
  ok(rv.need30 > 0 && rv.covered30 >= 0 && rv.covered30 <= rv.need30, "30-day forecast is consistent", { need: rv.need30, covered: rv.covered30 });
  ok(rv.animals.every(v => v.pet.status !== "waiting" || (v.need30 <= 30 && v.need30 > 0)), "per-animal 30-day need bounded");
  // two fresh stores are identical (deterministic sample world)
  ok(JSON.stringify(freshStore().state) === JSON.stringify(freshStore().state), "sample world is deterministic");
}

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
