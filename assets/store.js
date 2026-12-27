/*
 * Cover a Day: the ledger.
 *
 * Holds the demo world (animals, rescuers, who covered which days) and the
 * rules that move money: covering days, releasing one day per day in care,
 * and moving unused days on when an animal goes home. Amounts are in sen
 * (1 RM = 100 sen) so nothing is ever rounded away.
 *
 * No DOM and no storage in here. The page saves and loads the plain `state`
 * object; Node tests drive the same code.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./engine.js"));
  } else {
    root.UHStore = factory(root.UH);
  }
})(typeof self !== "undefined" ? self : this, function (UH) {
  "use strict";

  var VERSION = 5;
  var MIN_CHARGE_SEN = 1000;      // smallest care purchase: RM 10
  var LONG_STAY_BLOCK = 30;       // days planned at a time after day 100
  var MAX_EVENTS = 300;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function create(model, sample, saved) {
    // a saved world is only reused with the model it was built with
    var modelTag = String(model.meta && model.meta.created) + "|" + String(model.meta && model.meta.placeholder) + "|" + model.features.length;
    var probCache = {};
    var state = null;
    if (saved && saved.version === VERSION && saved.modelTag === modelTag) state = saved;
    else fresh(sample);

    // ---------- random numbers (position is part of the saved state) ----------

    function rand() {
      var a = (state.rng + 0x6D2B79F5) | 0;
      state.rng = a;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // ---------- building the world ----------

    function fresh(s) {
      var st = {
        version: VERSION, modelTag: modelTag, day: 0, rng: s.seed | 0, nextId: 1,
        feeModel: clone(s.feeModel), rescuers: {}, pets: {}, order: [],
        me: { paidSen: 0, tipSen: 0, feeSen: 0, releasedSen: 0, homeCount: 0,
              guardian: false, guardianDay: null, guardianSen: s.guardianSen, guardianFeeSen: s.guardianFeeSen || 0, daysUsed: 0,
              pack: false, streak: 0, lastBowlDay: null, bowls: 0, purchases: [] },
        sponsor: clone(s.sponsor), pack: clone(s.pack),
        platform: { tipSen: 0, feeSen: 0 },
        ledger: { inSen: 0, releasedSen: 0 },
        events: []
      };
      st.sponsor.leftToday = st.sponsor.bowlsPerDay;
      for (var i = 0; i < s.rescuers.length; i++) {
        var r = clone(s.rescuers[i]);
        r.pendingSen = 0; r.paidOutSen = 0; r.selfSen = 0; r.reserveSen = 0;
        st.rescuers[r.id] = r;
      }
      state = st;
      probCache = {};
      for (var j = 0; j < s.pets.length; j++) {
        var sp = s.pets[j];
        var pet = {
          id: sp.id, name: sp.name, rescuerId: sp.rescuerId, input: clone(sp.input),
          look: clone(sp.look), story: sp.story, breedText: sp.breedText, place: sp.place,
          addedBy: "sample", listedDay: -sp.daysInCare, status: "waiting", homeDay: null,
          fate: null, lots: [], history: "", releasedSen: 0, selfSen: 0, mineReleasedSen: 0
        };
        st.pets[pet.id] = pet; st.order.push(pet.id);
        // past days: which were paid by supporters (c) and which by the rescuer (s)
        var cost = dailyCost(pet), paidShare = sp.pastCoveredShare || 0;
        for (var d = 0; d < sp.daysInCare; d++) {
          var c = rand() < paidShare;
          pet.history += c ? "c" : "s";
          if (c) { pet.releasedSen += cost; st.rescuers[pet.rescuerId].paidOutSen += cost; st.ledger.inSen += cost; st.ledger.releasedSen += cost; }
          else { pet.selfSen += cost; st.rescuers[pet.rescuerId].selfSen += cost; }
        }
        if (sp.coveredAhead) addLot(pet, "others", sp.coveredAhead * cost, null);
        pet.fate = drawFate(pet);
        if (viewOf(pet).d >= UH.horizonOf(model)) pet.status = "longstay";
      }
      return st;
    }

    function probsOf(pet) {
      if (!probCache[pet.id]) probCache[pet.id] = UH.predict(model, pet.input);
      return probCache[pet.id];
    }

    function drawFate(pet) {
      var d = state.day - pet.listedDay;
      if (d >= UH.horizonOf(model)) return null;
      return UH.drawHomeDay(probsOf(pet), d, rand, model);
    }

    // One day of care for the whole listing (a listing can hold several animals).
    function dailyCost(pet) {
      var r = state.rescuers[pet.rescuerId];
      var each = r.dailyCostSen[String(pet.input.Type)] || r.dailyCostSen["1"];
      var heads = Math.min(10, Math.max(1, Math.floor(Number(pet.input.Quantity) || 1)));
      return each * heads;
    }

    function heldSen(pet) {
      var s = 0;
      for (var i = 0; i < pet.lots.length; i++) s += pet.lots[i].sen;
      return s;
    }

    function addLot(pet, by, sen, from) {
      if (sen <= 0) return;
      pet.lots.push({ by: by, sen: sen, from: from || null });
      if (by === "you") pet.mineEverSen = (pet.mineEverSen || 0) + sen;
      state.ledger.inSen += from ? 0 : sen;   // moved money was counted when it first came in
    }

    function log(ev) {
      ev.day = state.day;
      state.eventSeq = (state.eventSeq || 0) + 1;
      ev.seq = state.eventSeq;
      state.events.push(ev);
      if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
    }

    // ---------- reading one animal ----------

    function viewOf(pet) {
      var H = UH.horizonOf(model);
      var end = pet.status === "home" ? pet.homeDay : state.day;
      var d = end - pet.listedDay;
      var probs = probsOf(pet);
      var cost = dailyCost(pet);
      var held = heldSen(pet);
      var covered = Math.floor(held / cost);
      var remaining = null, need = 0, atHorizon = null, median = null;
      if (pet.status === "waiting") {
        remaining = UH.remainingDays(probs, d, model);
        if (remaining === null) remaining = 0;
        need = Math.max(1, Math.round(remaining));
        need = Math.min(need, H - d);
        atHorizon = UH.waitingAtHorizon(probs, d, model);
        median = UH.medianHomeDay(probs, d, model);
      } else if (pet.status === "longstay") {
        need = LONG_STAY_BLOCK;
      }
      var mine = 0;
      for (var i = 0; i < pet.lots.length; i++) if (pet.lots[i].by === "you") mine += pet.lots[i].sen;
      return {
        pet: pet, d: d, probs: probs, costSen: cost, heldSen: held,
        coveredDays: covered, remaining: remaining, needDays: need,
        gapDays: Math.max(0, need - covered), atHorizon: atHorizon, medianDay: median,
        whenListed: UH.remainingDays(probs, 0, model),
        mineSen: mine, mineDays: Math.floor(mine / cost),
        rescuer: state.rescuers[pet.rescuerId]
      };
    }

    function view(id) { return state.pets[id] ? viewOf(state.pets[id]) : null; }

    // Who paid for each covered day ahead, in the order the days will be used:
    // "q" when most of that day's money is yours, "p" otherwise.
    function aheadOwners(pet, cost, count) {
      var out = [], li = 0, used = 0;
      for (var k = 0; k < count; k++) {
        var need = cost, mine = 0;
        while (need > 0 && li < pet.lots.length) {
          var avail = pet.lots[li].sen - used, take = Math.min(avail, need);
          if (pet.lots[li].by === "you") mine += take;
          need -= take; used += take;
          if (used >= pet.lots[li].sen) { li++; used = 0; }
        }
        out.push(mine * 2 >= cost ? "q" : "p");
      }
      return out;
    }

    // The hundred-day card: one letter per day since listing.
    //   c  day in care, paid by supporters      m  the same, paid by you
    //   s  day in care, paid by the rescuer
    //   p  ahead, already covered               q  the same, covered by you
    //   n  ahead, expected to be needed, not covered
    //   f  ahead, probably not needed           h  after going home
    function card(id) {
      var v = view(id), H = UH.horizonOf(model), out = [];
      var past = Math.min(v.d, H);
      for (var i = 0; i < past; i++) out.push(v.pet.history.charAt(i) || "s");
      if (v.pet.status === "home") { while (out.length < H) out.push("h"); return out; }
      var left = H - out.length, cov = Math.min(v.coveredDays, left);
      var owners = aheadOwners(v.pet, v.costSen, cov);
      for (var a = 0; a < cov; a++) out.push(owners[a]);
      var gap = Math.min(Math.max(0, v.needDays - cov), H - out.length);
      for (var b = 0; b < gap; b++) out.push("n");
      while (out.length < H) out.push("f");
      return out;
    }

    // After day 100 care is planned in blocks of 30 days: the same letters,
    // for the block that starts today.
    function block(id) {
      var v = view(id), out = [];
      var cov = Math.min(v.coveredDays, LONG_STAY_BLOCK);
      var owners = aheadOwners(v.pet, v.costSen, cov);
      for (var a = 0; a < cov; a++) out.push(owners[a]);
      while (out.length < LONG_STAY_BLOCK) out.push("n");
      return out;
    }

    function waiting() {
      var list = [];
      for (var i = 0; i < state.order.length; i++) {
        var p = state.pets[state.order[i]];
        if (p.status !== "home") list.push(viewOf(p));
      }
      return list;
    }

    // Most uncovered expected days first; ties go to whoever has waited longest.
    function ranking() {
      return waiting().sort(function (a, b) {
        return (b.gapDays - a.gapDays) || (b.d - a.d) || (a.pet.id < b.pet.id ? -1 : 1);
      });
    }

    function homes() {
      var list = [];
      for (var i = 0; i < state.order.length; i++) {
        var p = state.pets[state.order[i]];
        if (p.status === "home") list.push(viewOf(p));
      }
      return list.sort(function (a, b) { return b.pet.homeDay - a.pet.homeDay; });
    }

    // Where money goes when the first choice is full: same rescuer first,
    // then anyone, always to the largest gap.
    function nextInLine(rescuerId, skipId) {
      var all = ranking().filter(function (v) { return v.pet.id !== skipId && v.gapDays > 0; });
      var same = all.filter(function (v) { return v.pet.rescuerId === rescuerId; });
      return same[0] || all[0] || null;
    }

    // Puts `sen` on an animal up to its gap and passes the rest down the line.
    // Returns the parts actually placed: [{ petId, sen, days }].
    // `homeRescuerId` is whose reserve keeps anything nobody has room for.
    function place(pet, by, sen, from, parts, homeRescuerId) {
      parts = parts || [];
      var guard = 0, target = pet, forceFirst = parts.length === 0;
      while (sen > 0 && target && guard++ < 60) {
        var v = viewOf(target), cost = v.costSen;
        var room = v.gapDays * cost - (v.heldSen % cost);
        var put = Math.min(sen, Math.max(0, room));
        // a purchase always lands at least one day on the animal it was meant for
        if (forceFirst && target === pet && put < Math.min(sen, cost)) put = Math.min(sen, cost);
        forceFirst = false;
        if (put > 0) {
          addLot(target, by, put, from);
          parts.push({ petId: target.id, sen: put, days: Math.floor(put / cost) });
          sen -= put;
        }
        if (sen > 0) {
          var nx = nextInLine(target.rescuerId, target.id);
          target = nx ? nx.pet : null;
        }
      }
      if (sen > 0) {
        // nobody has a gap: keep it for the rescuer's next animal
        var r = state.rescuers[homeRescuerId || pet.rescuerId];
        r.reserveSen += sen;
        if (!from) state.ledger.inSen += sen;
        parts.push({ petId: null, rescuerId: r.id, sen: sen, days: 0 });
      }
      return parts;
    }

    // ---------- covering days ----------

    // What a purchase would cost and where it would go, without doing it.
    function quote(petId, days, tipPct, extraSen) {
      var v = view(petId);
      if (!v || v.pet.status === "home") return { ok: false, reason: "home" };
      days = Math.max(0, Math.floor(Number(days) || 0));
      var price = days * v.costSen;
      var tip = Math.round(price * (Number(tipPct) || 0) / 100) + Math.max(0, Math.floor(Number(extraSen) || 0));
      var charge = UH.grossUp(price + tip, state.feeModel);
      var fee = charge - price - tip;
      var here = Math.min(days, Math.max(v.gapDays, 1));
      var over = days - here, next = over > 0 ? nextInLine(v.pet.rescuerId, petId) : null;
      return {
        ok: price >= MIN_CHARGE_SEN, reason: price >= MIN_CHARGE_SEN ? null : "minimum",
        minDays: Math.ceil(MIN_CHARGE_SEN / v.costSen),
        days: days, priceSen: price, tipSen: tip, feeSen: fee, chargeSen: charge,
        feeShare: price > 0 ? fee / price : 0,
        hereDays: here, overDays: over, nextPet: next ? next.pet : null
      };
    }

    function cover(petId, days, opts) {
      opts = opts || {};
      var by = opts.by || "you";
      var q = quote(petId, days, opts.tipPct, opts.extraSen);
      if (!q.ok) return q;
      var pet = state.pets[petId];
      var parts = place(pet, by, q.priceSen, null, []);
      state.platform.tipSen += q.tipSen;
      state.platform.feeSen += q.feeSen;
      if (by === "you") {
        state.me.paidSen += q.priceSen; state.me.tipSen += q.tipSen; state.me.feeSen += q.feeSen;
        state.me.purchases.push({ day: state.day, petId: petId, days: q.days, priceSen: q.priceSen,
          tipSen: q.tipSen, feeSen: q.feeSen, chargeSen: q.chargeSen, method: opts.method || "card",
          guardian: !!opts.guardian, parts: parts });
        if (state.me.pack) state.pack.days += q.days;
      }
      log({ kind: "cover", by: by, petId: petId, days: q.days, sen: q.priceSen, parts: parts, guardian: !!opts.guardian });
      q.parts = parts; q.done = true;
      return q;
    }

    // ---------- the sponsor's daily bowls ----------

    function bowlChoices() {
      return ranking().filter(function (v) { return v.gapDays > 0; }).slice(0, 3);
    }

    function canBowl() {
      return state.me.lastBowlDay !== state.day && state.sponsor.leftToday > 0 && bowlChoices().length > 0;
    }

    function bowl(petId) {
      if (state.me.lastBowlDay === state.day) return { ok: false, reason: "done-today" };
      if (state.sponsor.leftToday <= 0) return { ok: false, reason: "none-left" };
      var allowed = bowlChoices().some(function (v) { return v.pet.id === petId; });
      if (!allowed) return { ok: false, reason: "not-in-line" };
      var pet = state.pets[petId];
      addLot(pet, "sponsor", state.sponsor.bowlSen, null);
      state.sponsor.leftToday -= 1; state.sponsor.givenSen += state.sponsor.bowlSen;
      state.me.streak = state.me.lastBowlDay === state.day - 1 ? state.me.streak + 1 : 1;
      state.me.lastBowlDay = state.day; state.me.bowls += 1;
      log({ kind: "bowl", by: "you", petId: petId, sen: state.sponsor.bowlSen });
      return { ok: true, streak: state.me.streak };
    }

    // ---------- going home ----------

    function goHome(petId, manual) {
      var pet = state.pets[petId];
      if (!pet || pet.status === "home") return null;
      var v = viewOf(pet);
      var lots = pet.lots; pet.lots = [];
      pet.status = "home"; pet.homeDay = state.day;
      var moved = [], mineSen = 0, totalSen = 0;
      for (var i = 0; i < lots.length; i++) {
        totalSen += lots[i].sen;
        if (lots[i].by === "you") mineSen += lots[i].sen;
      }
      for (var j = 0; j < lots.length; j++) {
        // looked up for every lot: the one before may have filled the first in line
        var next = nextInLine(pet.rescuerId, pet.id);
        if (next) place(next.pet, lots[j].by, lots[j].sen, pet.id, moved, pet.rescuerId);
        else { state.rescuers[pet.rescuerId].reserveSen += lots[j].sen; moved.push({ petId: null, rescuerId: pet.rescuerId, sen: lots[j].sen, days: 0 }); }
      }
      var touchedMine = (pet.mineEverSen || 0) > 0;
      if (touchedMine) state.me.homeCount += 1;
      // merge parts per destination for the story line
      var merged = {};
      for (var k = 0; k < moved.length; k++) {
        var key = moved[k].petId || ("reserve:" + moved[k].rescuerId);
        if (!merged[key]) merged[key] = { petId: moved[k].petId, rescuerId: moved[k].rescuerId || null, sen: 0 };
        merged[key].sen += moved[k].sen;
      }
      var list = [];
      for (var m in merged) list.push(merged[m]);
      log({ kind: "home", petId: petId, daysInCare: v.d, leftoverSen: totalSen, mineSen: mineSen,
            mine: touchedMine, moved: list, manual: !!manual, expected: v.whenListed });
      return { daysInCare: v.d, leftoverSen: totalSen, mineSen: mineSen, moved: list };
    }

    // ---------- one day passes ----------

    // Pays one day from the oldest money first. Returns how much of it was yours.
    function consume(pet, cost) {
      var need = cost, mine = 0;
      while (need > 0 && pet.lots.length) {
        var lot = pet.lots[0], take = Math.min(lot.sen, need);
        lot.sen -= take; need -= take;
        if (lot.by === "you") { mine += take; pet.mineReleasedSen += take; state.me.releasedSen += take; }
        if (lot.sen === 0) pet.lots.shift();
      }
      return mine;
    }

    function othersGive() {
      // other supporters, for a world that moves; popular animals draw more
      // gifts than their gap deserves, which is what the overflow rule is for
      var n = rand() < 0.55 ? 1 : (rand() < 0.5 ? 2 : 0);
      for (var i = 0; i < n; i++) {
        var list = waiting();
        if (!list.length) return;
        var chosen;
        if (rand() < 0.5) chosen = ranking()[0];
        else {
          var young = list.filter(function (v) { return v.pet.input.Age < 12; });
          var pool = young.length ? young : list;
          chosen = pool[Math.floor(rand() * pool.length)];
        }
        var minDays = Math.ceil(MIN_CHARGE_SEN / chosen.costSen);
        cover(chosen.pet.id, minDays + Math.floor(rand() * 5), { by: "others" });
      }
    }

    function tick() {
      var H = UH.horizonOf(model), i, pet;
      // unclaimed bowls go where the gap is largest
      var guard = 0;
      while (state.sponsor.leftToday > 0 && guard++ < 100) {
        var top = bowlChoices()[0];
        if (!top) break;
        addLot(top.pet, "sponsor", state.sponsor.bowlSen, null);
        state.sponsor.leftToday -= 1; state.sponsor.givenSen += state.sponsor.bowlSen;
      }
      othersGive();
      // today's care is paid
      for (i = 0; i < state.order.length; i++) {
        pet = state.pets[state.order[i]];
        if (pet.status === "home") continue;
        var cost = dailyCost(pet), r = state.rescuers[pet.rescuerId];
        if (heldSen(pet) >= cost) {
          var mineSen = consume(pet, cost);
          pet.history += mineSen * 2 >= cost ? "m" : "c";
          if (mineSen * 2 >= cost) { pet.mineDaysUsed = (pet.mineDaysUsed || 0) + 1; state.me.daysUsed = (state.me.daysUsed || 0) + 1; }
          pet.releasedSen += cost; r.pendingSen += cost;
          state.ledger.releasedSen += cost;
        } else {
          pet.history += "s"; pet.selfSen += cost; r.selfSen += cost;
        }
      }
      state.day += 1;
      state.sponsor.leftToday = state.sponsor.bowlsPerDay;
      // who goes home today
      for (i = 0; i < state.order.length; i++) {
        pet = state.pets[state.order[i]];
        if (pet.status !== "waiting") continue;
        var d = state.day - pet.listedDay;
        if (pet.fate !== null && d >= pet.fate) goHome(pet.id, false);
        else if (d >= H) { pet.status = "longstay"; log({ kind: "longstay", petId: pet.id }); }
      }
      // weekly payout to rescuers
      if (state.day % 7 === 0) {
        for (var id in state.rescuers) {
          var rr = state.rescuers[id];
          if (rr.pendingSen > 0) {
            log({ kind: "payout", rescuerId: id, sen: rr.pendingSen });
            rr.paidOutSen += rr.pendingSen; rr.pendingSen = 0;
          }
        }
      }
      // Guardian: one automatic purchase every 30 days
      if (state.me.guardian && state.me.guardianDay !== null &&
          state.day > state.me.guardianDay && (state.day - state.me.guardianDay) % 30 === 0) {
        guardianCharge();
      }
      return state.day;
    }

    function advance(days) { for (var i = 0; i < days; i++) tick(); return state.day; }

    // ---------- Guardian (monthly plan) and the pack ----------

    function guardianCharge() {
      var top = ranking()[0];
      if (!top) return null;
      var days = Math.max(Math.ceil(MIN_CHARGE_SEN / top.costSen), Math.floor(state.me.guardianSen / top.costSen));
      return cover(top.pet.id, days, { by: "you", guardian: true, method: "guardian", extraSen: state.me.guardianFeeSen });
    }

    function setGuardian(on) {
      if (on && !state.me.guardian) {
        state.me.guardian = true; state.me.guardianDay = state.day;
        log({ kind: "guardian", on: true });
        return guardianCharge();
      }
      if (!on && state.me.guardian) {
        state.me.guardian = false; state.me.guardianDay = null;
        log({ kind: "guardian", on: false });
      }
      return null;
    }

    function setPack(on) { state.me.pack = !!on; return state.me.pack; }

    // ---------- rescuers ----------

    function addPet(form) {
      var id = "n" + (state.nextId++);
      var pet = {
        id: id, name: form.name || "No name yet", rescuerId: form.rescuerId, input: clone(form.input),
        look: clone(form.look), story: form.story || "", breedText: form.breedText || "", place: form.place || "",
        addedBy: "you", listedDay: state.day, status: "waiting", homeDay: null,
        fate: null, lots: [], history: "", releasedSen: 0, selfSen: 0, mineReleasedSen: 0
      };
      state.pets[id] = pet; state.order.push(id);
      pet.fate = drawFate(pet);
      var r = state.rescuers[pet.rescuerId];
      if (r.reserveSen > 0) {
        var sen = r.reserveSen; r.reserveSen = 0;
        pet.lots.push({ by: "others", sen: sen, from: "reserve" });
      }
      log({ kind: "listed", petId: id });
      return viewOf(pet);
    }

    function rescuerView(id) {
      var r = state.rescuers[id], list = [], need30 = 0, covered30 = 0, needSen = 0, coveredSen = 0;
      for (var i = 0; i < state.order.length; i++) {
        var p = state.pets[state.order[i]];
        if (p.rescuerId !== id) continue;
        var v = viewOf(p);
        if (p.status !== "home") {
          var n = p.status === "longstay" ? 30 : (UH.daysWithin(v.probs, v.d, 30, model) || 0);
          var c = Math.min(v.coveredDays, n);
          v.need30 = n; v.covered30 = c;
          need30 += n; covered30 += c; needSen += n * v.costSen; coveredSen += c * v.costSen;
        }
        list.push(v);
      }
      return { rescuer: r, animals: list, need30: need30, covered30: covered30,
               needSen: Math.round(needSen), coveredSen: Math.round(coveredSen) };
    }

    // ---------- the supporter ----------

    function myView() {
      var active = [], past = [];
      for (var i = 0; i < state.order.length; i++) {
        var p = state.pets[state.order[i]], v = viewOf(p);
        if (!((p.mineEverSen || 0) > 0)) continue;
        (p.status === "home" ? past : active).push(v);
      }
      var held = 0;
      for (var k = 0; k < active.length; k++) held += active[k].mineSen;
      return { active: active, past: past, heldSen: held, me: state.me };
    }

    // ---------- checks ----------

    // Every sen that came in is either with a rescuer, waiting on an animal,
    // or held for a rescuer's next animal.
    function audit() {
      var held = 0, reserve = 0;
      for (var id in state.pets) held += heldSen(state.pets[id]);
      for (var r in state.rescuers) reserve += state.rescuers[r].reserveSen;
      var out = state.ledger.releasedSen + held + reserve;
      return { inSen: state.ledger.inSen, accountedSen: out, ok: out === state.ledger.inSen,
               heldSen: held, reserveSen: reserve, releasedSen: state.ledger.releasedSen };
    }

    function totals() {
      var w = waiting(), need = 0, covered = 0;
      for (var i = 0; i < w.length; i++) { need += w[i].needDays; covered += Math.min(w[i].coveredDays, w[i].needDays); }
      return { waiting: w.length, home: homes().length, needDays: need, coveredDays: covered };
    }

    return {
      get state() { return state; },
      MIN_CHARGE_SEN: MIN_CHARGE_SEN, LONG_STAY_BLOCK: LONG_STAY_BLOCK, VERSION: VERSION,
      view: view, card: card, block: block, waiting: waiting, ranking: ranking, homes: homes, nextInLine: nextInLine,
      quote: quote, cover: cover, bowlChoices: bowlChoices, canBowl: canBowl, bowl: bowl,
      goHome: goHome, tick: tick, advance: advance, setGuardian: setGuardian, setPack: setPack,
      addPet: addPet, rescuerView: rescuerView, myView: myView, audit: audit, totals: totals,
      reset: function () { fresh(sample); return state; }
    };
  }

  return { create: create, VERSION: VERSION };
});
