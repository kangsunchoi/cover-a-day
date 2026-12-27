/*
 * Cover a Day: inference and care-day maths.
 *
 * Everything here is a pure function of (model, input). The model is the JSON
 * object exported by notebook_cover_a_day.ipynb (assets/model.js). No network,
 * no dependencies. The same file runs in the browser and under Node (tests).
 *
 * Model contract ("cover-a-day-model/1"):
 *   features : [{ name, kind: "cat", levels: [{ v, label }], other: bool }
 *              |{ name, kind: "num", edges: [e1 < e2 < ...] }]
 *   coef     : [n_classes][n_columns]   intercept : [n_classes]
 *   horizon  : 100            knots : [0, 7, 30, 90]
 * Columns are the features' one-hot levels laid end to end:
 *   cat -> one column per level (+ one "other" column when other is true)
 *   num -> len(edges) + 1 bins; a value x falls in bin = count(edges <= x)
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.UH = root.UH || {};
    for (var k in api) if (Object.prototype.hasOwnProperty.call(api, k)) root.UH[k] = api[k];
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- encoding ----------

  function featureWidth(f) {
    if (f.kind === "num") return f.edges.length + 1;
    return f.levels.length + (f.other ? 1 : 0);
  }

  function layout(model) {
    if (model.__layout) return model.__layout;
    var offsets = [], total = 0;
    for (var i = 0; i < model.features.length; i++) {
      offsets.push(total);
      total += featureWidth(model.features[i]);
    }
    var out = { offsets: offsets, total: total };
    Object.defineProperty(model, "__layout", { value: out, enumerable: false });
    return out;
  }

  function toNumber(x) {
    if (x === null || x === undefined || x === "") return 0;
    var n = Number(x);
    return isFinite(n) ? n : 0;
  }

  // Index of the active level inside one feature, or -1 when nothing is active.
  function levelIndex(f, raw) {
    if (f.kind === "num") {
      var x = toNumber(raw), n = 0;
      for (var i = 0; i < f.edges.length; i++) if (f.edges[i] <= x) n++;
      return n;
    }
    for (var j = 0; j < f.levels.length; j++) {
      // values are compared as strings so 1 and "1" are the same level
      if (String(f.levels[j].v) === String(raw)) return j;
    }
    return f.other ? f.levels.length : -1;
  }

  // Active column numbers, one per feature at most.
  function encode(model, input) {
    var lay = layout(model), cols = [];
    for (var i = 0; i < model.features.length; i++) {
      var f = model.features[i];
      var li = levelIndex(f, input[f.name]);
      if (li >= 0) cols.push(lay.offsets[i] + li);
    }
    return cols;
  }

  function softmax(z) {
    var m = -Infinity, i;
    for (i = 0; i < z.length; i++) if (z[i] > m) m = z[i];
    var s = 0, out = new Array(z.length);
    for (i = 0; i < z.length; i++) { out[i] = Math.exp(z[i] - m); s += out[i]; }
    for (i = 0; i < z.length; i++) out[i] /= s;
    return out;
  }

  // Class probabilities p0..p4 for one profile.
  function predict(model, input) {
    var cols = encode(model, input);
    var z = new Array(model.coef.length);
    for (var c = 0; c < model.coef.length; c++) {
      var s = model.intercept[c];
      var row = model.coef[c];
      for (var k = 0; k < cols.length; k++) s += row[cols[k]];
      z[c] = s;
    }
    return softmax(z);
  }

  // ---------- from class probabilities to days ----------
  //
  // AdoptionSpeed classes: 0 same day, 1 = days 1-7, 2 = days 8-30,
  // 3 = days 31-90, 4 = not adopted after 100 days. Inside a class the
  // adoption day is taken as uniform (the midpoint assumption; the notebook
  // reports how much the result moves under the two extreme assumptions).
  // S(t) is the chance the animal is still in care after t days.

  function knotsOf(model) { return (model && model.knots) || [0, 7, 30, 90]; }
  function horizonOf(model) { return (model && model.horizon) || 100; }

  function survival(probs, t, model) {
    var K = knotsOf(model), H = horizonOf(model);
    if (t < 0) return 1;
    if (t >= K[3]) return probs[4];
    var s = 1 - probs[0];
    for (var k = 1; k <= 3; k++) {
      var lo = K[k - 1], hi = K[k];
      if (t >= hi) s -= probs[k];
      else if (t > lo) { s -= probs[k] * (t - lo) / (hi - lo); break; }
      else break;
    }
    return Math.max(s, probs[4]);
  }

  // Integral of S(t) from a to b (exact: S is piecewise linear).
  function area(probs, a, b, model) {
    var K = knotsOf(model), H = horizonOf(model);
    a = Math.max(0, a); b = Math.min(H, b);
    if (b <= a) return 0;
    var cuts = [a];
    for (var i = 0; i < K.length; i++) if (K[i] > a && K[i] < b) cuts.push(K[i]);
    cuts.push(b);
    var sum = 0;
    for (var j = 0; j + 1 < cuts.length; j++) {
      var x0 = cuts[j], x1 = cuts[j + 1];
      // right-limit at x0 and left-limit at x1 keep the jump at t = 0 out of the trapezoid
      var y0 = survival(probs, x0 + 1e-9, model);
      var y1 = survival(probs, x1 - 1e-9, model);
      sum += (y0 + y1) / 2 * (x1 - x0);
    }
    return sum;
  }

  // Chance of still being in care after d days. For d = 0 (listed today)
  // nothing is conditioned on yet.
  function stillInCare(probs, d, model) {
    return d <= 0 ? 1 : survival(probs, d, model);
  }

  // Expected care-days still needed inside the horizon, for an animal that
  // has already waited d days. Returns null past the horizon: the data the
  // model learned from stops at day 100, so there is nothing to estimate.
  function remainingDays(probs, d, model) {
    var H = horizonOf(model);
    if (d >= H) return null;
    var den = stillInCare(probs, d, model);
    if (den <= 1e-12) return H - d;
    return area(probs, d, H, model) / den;
  }

  // Expected care-days needed during the next w days.
  function daysWithin(probs, d, w, model) {
    var H = horizonOf(model);
    if (d >= H) return null;
    var den = stillInCare(probs, d, model);
    if (den <= 1e-12) return Math.min(w, H - d);
    return area(probs, d, Math.min(H, d + w), model) / den;
  }

  // Chance of still waiting when the horizon is reached.
  function waitingAtHorizon(probs, d, model) {
    var den = stillInCare(probs, d, model);
    if (den <= 1e-12) return 1;
    return Math.min(1, probs[4] / den);
  }

  // Day by which half of similar animals have gone home (null if fewer than
  // half do so inside the horizon).
  function medianHomeDay(probs, d, model) {
    var H = horizonOf(model), K = knotsOf(model);
    var den = stillInCare(probs, d, model);
    var target = den / 2;
    if (probs[4] >= target) return null;
    var lo = Math.max(0, d), hi = K[3];
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (survival(probs, mid, model) > target) lo = mid; else hi = mid;
    }
    return hi;
  }

  // ---------- explanation ----------
  //
  // For each field: how many expected days change when that one field is
  // swapped for the typical value of the same species. Exact for this model,
  // and an association, not a cause.

  function baselineFor(model, input) {
    var b = model.baseline || {};
    return b[String(input.Type)] || b["default"] || null;
  }

  function levelLabel(f, raw) {
    if (f.kind === "num") {
      var i = levelIndex(f, raw), lo = i === 0 ? null : f.edges[i - 1], hi = i < f.edges.length ? f.edges[i] : null;
      if (lo === null) return hi === 1 ? "0" : "under " + hi;
      if (hi === null) return lo + " or more";
      if (hi - lo === 1) return String(lo);
      return lo + " to " + (hi - 1);
    }
    var li = levelIndex(f, raw);
    if (li >= 0 && li < f.levels.length) return f.levels[li].label;
    return "other";
  }

  function explain(model, input, d) {
    var base = baselineFor(model, input);
    if (!base) return [];
    var here = remainingDays(predict(model, input), d || 0, model);
    var out = [];
    for (var i = 0; i < model.features.length; i++) {
      var f = model.features[i];
      if (f.name === "Type") continue;
      if (levelIndex(f, input[f.name]) === levelIndex(f, base[f.name])) continue;
      var swapped = {};
      for (var k in input) swapped[k] = input[k];
      swapped[f.name] = base[f.name];
      var there = remainingDays(predict(model, swapped), d || 0, model);
      if (here === null || there === null) continue;
      out.push({
        name: f.name,
        label: f.label || f.name,
        value: levelLabel(f, input[f.name]),
        typical: levelLabel(f, base[f.name]),
        days: here - there
      });
    }
    out.sort(function (a, b) { return Math.abs(b.days) - Math.abs(a.days); });
    return out;
  }

  // ---------- money ----------

  // Card fee model (percentage plus a fixed amount per charge), in sen.
  function fee(amountSen, feeModel) {
    var fm = feeModel || { pct: 0.03, fixedSen: 100 };
    if (amountSen <= 0) return 0;
    return Math.round(amountSen * fm.pct) + fm.fixedSen;
  }

  // Amount to charge so that `amountSen` arrives after the fee.
  function grossUp(amountSen, feeModel) {
    var fm = feeModel || { pct: 0.03, fixedSen: 100 };
    if (amountSen <= 0) return 0;
    return Math.ceil((amountSen + fm.fixedSen) / (1 - fm.pct));
  }

  function rm(sen) {
    var neg = sen < 0, v = Math.abs(Math.round(sen));
    var whole = Math.floor(v / 100), cents = v % 100;
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-" : "") + "RM " + s + (cents ? "." + (cents < 10 ? "0" : "") + cents : "");
  }

  // ---------- simulation helpers (demo only) ----------

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Draws the day an animal goes home, given it is still in care after d
  // days. Returns null when it is not adopted inside the horizon. Same-day
  // adoptions are left out so a freshly added animal does not vanish.
  function drawHomeDay(probs, d, random, model) {
    var K = knotsOf(model);
    var top = survival(probs, Math.max(d, 0), model);
    var u = random() * top;
    if (u <= probs[4]) return null;
    var lo = Math.max(0, d), hi = K[3];
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (survival(probs, mid, model) > u) lo = mid; else hi = mid;
    }
    return Math.max(Math.floor(d) + 1, Math.ceil(hi));
  }

  // ---------- self-check against the notebook's golden vectors ----------

  function checkGolden(model) {
    var g = model.golden || [], worst = 0, rows = [];
    for (var i = 0; i < g.length; i++) {
      var p = predict(model, g[i].input), diff = 0;
      for (var c = 0; c < p.length; c++) diff = Math.max(diff, Math.abs(p[c] - g[i].probs[c]));
      worst = Math.max(worst, diff);
      rows.push({ index: i, maxAbsDiff: diff });
    }
    return { count: g.length, worst: worst, ok: g.length > 0 && worst < 1e-6, rows: rows };
  }

  function wordCount(text) {
    var t = String(text || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }

  return {
    featureWidth: featureWidth, layout: layout, levelIndex: levelIndex, levelLabel: levelLabel,
    encode: encode, softmax: softmax, predict: predict,
    survival: survival, area: area, stillInCare: stillInCare,
    remainingDays: remainingDays, daysWithin: daysWithin,
    waitingAtHorizon: waitingAtHorizon, medianHomeDay: medianHomeDay,
    explain: explain, fee: fee, grossUp: grossUp, rm: rm,
    rng: rng, drawHomeDay: drawHomeDay, checkGolden: checkGolden, wordCount: wordCount,
    horizonOf: horizonOf
  };
});
