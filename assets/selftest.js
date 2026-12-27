/*
 * Cover a Day: checks that run in the browser (selftest.html).
 * The same file runs under Node: `node assets/selftest.js` prints the lines.
 */
(function (root) {
  "use strict";

  var inNode = typeof module === "object" && module.exports;
  var UH = inNode ? require("./engine.js") : root.UH;
  var MODEL = inNode ? require("./model.js") : root.UH_MODEL;
  var SAMPLE = inNode ? require("./sample-data.js") : root.UH_SAMPLE;
  var Store = inNode ? require("./store.js") : root.UHStore;

  var results = [];
  function check(name, fn) {
    try {
      var r = fn();
      results.push({ name: name, ok: !!r.ok, detail: r.detail || "" });
    } catch (e) {
      results.push({ name: name, ok: false, detail: "Stopped with an error: " + (e && e.message ? e.message : e) });
    }
  }

  function run() {
    results = [];
    if (!UH || !MODEL || !SAMPLE || !Store) {
      results.push({ name: "The files loaded", ok: false, detail: "engine.js, model.js, sample-data.js or store.js is missing from the assets folder." });
      return results;
    }

    check("The model file has the expected shape", function () {
      var width = UH.layout(MODEL).total;
      var ok = MODEL.schema === "cover-a-day-model/1" && MODEL.coef.length === 5 && MODEL.intercept.length === 5 &&
        MODEL.coef.every(function (row) { return row.length === width; }) &&
        MODEL.coef.every(function (row) { return row.every(function (x) { return typeof x === "number" && isFinite(x); }); });
      return { ok: ok, detail: MODEL.features.length + " inputs, " + width + " columns, 5 outcomes. " +
        (MODEL.meta && MODEL.meta.placeholder ? "This is the SAMPLE model (fitted to invented profiles)." : "Model: " + ((MODEL.meta && MODEL.meta.title) || "untitled") + ".") };
    });

    check("Predictions match the ones saved by the notebook", function () {
      var g = UH.checkGolden(MODEL);
      return { ok: g.ok, detail: g.count + " reference predictions, largest difference " + g.worst.toExponential(2) + " (must be under 1e-6)." };
    });

    check("A typical listing exists for both species", function () {
      var b = MODEL.baseline || {};
      var ok = !!b["1"] && !!b["2"] && MODEL.features.every(function (f) { return b["1"][f.name] !== undefined && b["2"][f.name] !== undefined; });
      return { ok: ok, detail: "Used for the \"why this estimate\" lists and as the starting point of the listing form." };
    });

    check("Chances add up to 1 and stay between 0 and 1", function () {
      var worst = 0, bad = 0, inputs = SAMPLE.pets.map(function (p) { return p.input; });
      inputs.push({}); inputs.push(MODEL.baseline ? MODEL.baseline["1"] : {}); inputs.push(MODEL.baseline ? MODEL.baseline["2"] : {});
      inputs.push({ Type: "zebra", Age: "old", Fee: -3, PhotoAmt: 1e9, DescWords: NaN });
      inputs.forEach(function (input) {
        var p = UH.predict(MODEL, input || {}), s = 0;
        p.forEach(function (x) { s += x; if (!(x >= 0 && x <= 1)) bad++; });
        worst = Math.max(worst, Math.abs(s - 1));
      });
      return { ok: bad === 0 && worst < 1e-9, detail: inputs.length + " listings, including an empty one and one filled with nonsense. Largest gap from 1: " + worst.toExponential(2) + "." };
    });

    check("Days of care follow from the chances", function () {
      var p = UH.predict(MODEL, SAMPLE.pets[0].input);
      var mean = 3.5 * p[1] + 18.5 * p[2] + 60 * p[3] + 100 * p[4];
      var a = Math.abs(UH.remainingDays(p, 0, MODEL) - mean) < 1e-6;
      var b = Math.abs(UH.remainingDays(p, 95, MODEL) - 5) < 1e-6;
      var c = UH.remainingDays(p, 100, MODEL) === null;
      var mono = true, prev = 1;
      for (var t = 0; t <= 100; t += 0.5) { var s = UH.survival(p, t, MODEL); if (s > prev + 1e-12) mono = false; prev = s; }
      return { ok: a && b && c && mono, detail: "Expected days at listing equal the midpoint formula; 5 days are left at day 95; no estimate at day 100; the chance of still waiting never rises." };
    });

    check("The card fee is passed on exactly", function () {
      var ok = true;
      [1000, 1234, 3000, 4999, 20000].forEach(function (sen) {
        var charge = UH.grossUp(sen), net = charge - UH.fee(charge);
        if (net < sen || net - sen > 2) ok = false;
      });
      return { ok: ok, detail: "After the fee is taken, the full care amount is left, to within 2 sen." };
    });

    check("The ledger adds up through 150 simulated days", function () {
      var s = Store.create(MODEL, SAMPLE, null), ok = true, where = "";
      s.setGuardian(true);
      for (var i = 0; i < 150 && ok; i++) {
        s.tick();
        if (i % 9 === 0) { var top = s.ranking()[0]; if (top && top.gapDays > 0) s.cover(top.pet.id, Math.max(3, top.gapDays), {}); }
        if (i % 11 === 0 && s.canBowl()) s.bowl(s.bowlChoices()[0].pet.id);
        var a = s.audit();
        if (!a.ok) { ok = false; where = "Day " + s.state.day + ": " + a.inSen + " sen came in, " + a.accountedSen + " accounted for."; }
        s.waiting().forEach(function (v) { if (v.heldSen < 0 || v.gapDays < 0 || (v.pet.status === "waiting" && v.d >= 100)) { ok = false; where = "Bad state for " + v.pet.id; } });
      }
      var end = s.audit(), t = s.totals();
      return { ok: ok, detail: ok ? UH.rm(end.inSen) + " came in; " + UH.rm(end.releasedSen) + " released to rescuers, " + UH.rm(end.heldSen) + " waiting on cards, " +
        UH.rm(end.reserveSen) + " kept for next animals. " + t.home + " animals went home, " + t.waiting + " still waiting." : where };
    });

    check("Unused days stay with the same rescuer", function () {
      var s = Store.create(MODEL, SAMPLE, null);
      var id = SAMPLE.pets[1].id, rid = SAMPLE.pets[1].rescuerId;
      s.cover(id, 10, {});
      var held = s.view(id).heldSen, before = 0, after = 0;
      s.waiting().forEach(function (v) { if (v.pet.rescuerId === rid && v.pet.id !== id) before += v.heldSen; });
      s.goHome(id, true);
      s.waiting().forEach(function (v) { if (v.pet.rescuerId === rid) after += v.heldSen; });
      var kept = s.state.rescuers[rid].reserveSen;
      return { ok: after + kept - before === held && s.audit().ok, detail: UH.rm(held) + " was left on the card; " + UH.rm(after + kept - before) + " arrived on the same rescuer's other animals." };
    });

    return results;
  }

  if (inNode) {
    var out = run(), failed = out.filter(function (r) { return !r.ok; }).length;
    out.forEach(function (r) { console.log((r.ok ? "PASS  " : "FAIL  ") + r.name + "\n      " + r.detail); });
    console.log(failed ? failed + " check(s) failed" : "All " + out.length + " checks passed");
    process.exitCode = failed ? 1 : 0;
    module.exports = { run: run };
    return;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  var list = document.getElementById("checks"), summary = document.getElementById("summary");
  var res = run(), bad = res.filter(function (r) { return !r.ok; }).length;
  if (list) {
    list.innerHTML = res.map(function (r) {
      return '<li class="' + (r.ok ? "pass" : "fail") + '"><span class="mark">' + (r.ok ? "Pass" : "FAIL") + "</span><span>" + esc(r.name) + "<small>" + esc(r.detail) + "</small></span></li>";
    }).join("");
  }
  if (summary) {
    summary.className = "flag " + (bad ? "bad" : "good");
    summary.innerHTML = bad ? "<b>" + bad + " of " + res.length + " checks failed.</b> Do not publish this copy until they pass."
      : "<b>All " + res.length + " checks passed.</b>";
  }
  root.UH_SELFTEST = res;
})(typeof self !== "undefined" ? self : this);
