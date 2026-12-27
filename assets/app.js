/*
 * Cover a Day: the pages.
 *
 * Reads the model (model.js), the sample world (sample-data.js) and the
 * ledger (store.js) and draws everything. Runs from a folder with no server:
 * plain script tags, no network requests, nothing downloaded.
 */
(function () {
  "use strict";

  const UH = window.UH, MODEL = window.UH_MODEL, SAMPLE = window.UH_SAMPLE, StoreLib = window.UHStore, Art = window.UHArt;
  const main = document.getElementById("main");
  if (!UH || !MODEL || !SAMPLE || !StoreLib || !Art || !UH.predict) {
    if (main) {
      main.innerHTML = '<div class="noscript"><h1>A file is missing</h1><p>One of the files in the assets folder did not load. ' +
        "Keep index.html and the assets folder side by side and open index.html again.</p></div>";
    }
    return;
  }

  // ---------- building HTML safely ----------
  // html`...` escapes every value put into it. Text typed by a visitor (an
  // animal's name, its story) can therefore never become markup.

  function Raw(s) { this.s = s; }
  Raw.prototype.toString = function () { return this.s; };
  const raw = (s) => new Raw(String(s));
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  function piece(v) {
    if (v === null || v === undefined || v === false || v === true) return "";
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(piece).join("");
    return esc(v);
  }
  function html(strings) {
    let out = strings[0];
    for (let i = 1; i < arguments.length; i++) out += piece(arguments[i]) + strings[i];
    return new Raw(out);
  }
  function joinList(parts) {
    if (parts.length <= 1) return parts[0] || "";
    const out = [];
    parts.forEach((p, i) => { if (i) out.push(i === parts.length - 1 ? " and " : ", "); out.push(p); });
    return out;
  }

  // ---------- keeping the sample world between visits ----------

  const WORLD_KEY = "cover-a-day.world", UI_KEY = "cover-a-day.ui", mem = {};
  function load(key) {
    try {
      const s = window.localStorage.getItem(key);
      if (s) return JSON.parse(s);
    } catch (e) { /* storage blocked or damaged: use what is in memory */ }
    return mem[key] || null;
  }
  function save(key, value) {
    mem[key] = value;
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* keeps working without storage */ }
  }

  function makeStore() {
    let s;
    try {
      s = StoreLib.create(MODEL, SAMPLE, load(WORLD_KEY));
      s.ranking();
      if (!s.audit().ok) throw new Error("ledger does not add up");
    } catch (e) {
      s = StoreLib.create(MODEL, SAMPLE, null);
    }
    return s;
  }
  const store = makeStore();
  const persist = () => save(WORLD_KEY, store.state);

  const ui = { filter: "all", viewAs: SAMPLE.rescuers[0].id };
  (function () {
    const u = load(UI_KEY);
    if (!u || typeof u !== "object") return;
    if (["all", "dogs", "cats"].indexOf(u.filter) >= 0) ui.filter = u.filter;
    if (store.state.rescuers[u.viewAs]) ui.viewAs = u.viewAs;
  })();
  const persistUi = () => save(UI_KEY, { filter: ui.filter, viewAs: ui.viewAs });

  // things that live only while the page is open
  let route = { name: "animals" };
  let pinned = null;        // the animal shown beside the list on a wide screen
  const pick = {};          // days chosen, per animal
  let tipPct = 0, payMethod = "card";
  let checkout = null;      // { id, days } while the checkout sheet is open
  let fresh = null;         // squares to stamp: { id, cells: { index: order } }
  let receipt = null;       // { id, q } after a purchase
  let draft = null;         // the "list an animal" form
  let sheetKind = null, demoSeq = 0, confirmReset = false;
  let homeQueue = [];
  const buddy = { img: null, petId: null, name: "" };
  const calc = { share: 3, gift: 30, tipShare: 25, guardians: 5, bowls: SAMPLE.sponsor.bowlsPerDay };
  const scrollMemo = { animals: 0 };

  // ---------- words ----------

  const H = UH.horizonOf(MODEL);
  const plural = (n, one, many) => (n === 1 ? one : many);
  const daysText = (n) => n + " " + plural(n, "day", "days");
  const rm = UH.rm;
  const pct = (x) => Math.round(x * 100) + "%";
  const whole = (sen) => Math.round(sen / 100) * 100;   // an estimate is not known to the sen
  const featureOf = (name) => MODEL.features.filter((f) => f.name === name)[0] || null;

  function ageText(m) {
    m = Math.max(0, Math.round(Number(m) || 0));
    if (m < 1) return "under 1 month";
    if (m < 24) return m + " " + plural(m, "month", "months");
    const y = Math.floor(m / 12), r = m % 12;
    return y + " years" + (r ? " " + r + " " + plural(r, "month", "months") : "");
  }

  const UNITS = { PhotoAmt: ["photo", "photos"], VideoAmt: ["video", "videos"], DescWords: ["word", "words"], Quantity: ["animal", "animals"] };
  const PLAIN = {
    Age: "Age", Quantity: "Animals in the listing", Fee: "Adoption fee", PhotoAmt: "Photos", VideoAmt: "Videos",
    DescWords: "Length of the story", HasName: "Has a name", HasBreed2: "Second breed", Breed1: "Breed", Color1: "Main colour",
    ColorCount: "Colours", MaturitySize: "Size when grown", State: "State"
  };
  const labelOf = (f) => PLAIN[f.name] || f.label || f.name;

  // how one field's value reads in a sentence
  function showValue(f, x) {
    if (f.name === "Age") return ageText(x);
    if (f.name === "Fee") return Number(x) > 0 ? "RM " + Number(x) : "none";
    if (f.kind === "num") {
      const n = Number(x) || 0, u = UNITS[f.name];
      return u ? n + " " + plural(n, u[0], u[1]) : String(n);
    }
    const l = UH.levelLabel(f, x);
    return l === "other" ? "not one of the common ones" : l;
  }
  function showTypical(f, x) {
    if (f.kind !== "num") return UH.levelLabel(f, x);
    const l = UH.levelLabel(f, x), u = UNITS[f.name];
    if (f.name === "Age") return l + " months";
    if (f.name === "Fee") return Number(x) > 0 ? "RM " + l : "none";
    return u ? l + " " + (l === "1" ? u[0] : u[1]) : l;
  }

  const speciesWord = (input) => (Number(input.Type) === 2 ? "cat" : "dog");
  const petMeta = (pet) => [pet.breedText || (Number(pet.input.Type) === 2 ? "Cat" : "Dog"), ageText(pet.input.Age)].join(", ");
  const avatar = (pet, label) => raw(Art.avatar(pet.look, {
    seed: pet.id, count: pet.input.Quantity, home: pet.status === "home", label: label || ""
  }));
  const petLink = (id) => "#/pet/" + encodeURIComponent(id);
  const icon = (n) => raw(Art.icon(n));

  // ---------- the hundred days, drawn two ways ----------

  function lettersOf(v) {
    return v.pet.status === "longstay" ? store.block(v.pet.id) : store.card(v.pet.id);
  }

  function strip(letters) {
    let out = "", i = 0;
    while (i < letters.length) {
      let j = i;
      while (j < letters.length && letters[j] === letters[i]) j++;
      out += '<i class="' + letters[i] + '" style="flex:' + (j - i) + '"></i>';
      i = j;
    }
    return raw('<div class="strip" aria-hidden="true">' + out + "</div>");
  }

  const LEGEND = [
    ["m", "Covered by you"], ["c", "Covered by supporters"], ["s", "Paid by the rescuer"],
    ["q", "Yours, waiting to be used"], ["p", "Covered ahead"],
    ["n", "Likely needed, not covered"], ["f", "Probably not needed"]
  ];

  function card100(v) {
    const pet = v.pet, letters = lettersOf(v), long = pet.status === "longstay";
    const count = (k) => letters.filter((x) => x === k).length;
    const cells = letters.map((k, i) => {
      let cls = "cell " + k;
      if (pet.status === "waiting" && i === v.d) cls += " today";
      if (long && i === 0) cls += " today";
      if (pet.status === "home" && i === v.d) cls = "cell homeday";
      const order = fresh && fresh.id === pet.id ? fresh.cells[i] : undefined;
      return '<i class="' + cls + (order !== undefined ? ' fresh" style="--i:' + order : "") + '"></i>';
    }).join("");
    let title, where, alt, foot;
    if (long) {
      title = "The next " + store.LONG_STAY_BLOCK + " days";
      where = "day " + (v.d + 1) + " in care";
      alt = (count("p") + count("q")) + " of the next " + store.LONG_STAY_BLOCK + " days are covered.";
      foot = "After day " + H + " there is no estimate, so care is planned " + store.LONG_STAY_BLOCK + " days at a time.";
    } else if (pet.status === "home") {
      title = "The first " + H + " days";
      where = "home on day " + v.d;
      alt = "In care for " + daysText(v.d) + ": " + (count("c") + count("m")) + " covered by supporters, " + count("s") + " paid by the rescuer.";
      foot = "Each square is one day of care.";
    } else {
      title = "The first " + H + " days";
      where = "today is day " + (v.d + 1);
      alt = daysText(v.d) + " in care so far: " + (count("c") + count("m")) + " covered by supporters, " + count("s") +
        " paid by the rescuer. " + (count("p") + count("q")) + " covered ahead, " + count("n") + " more expected and not covered.";
      foot = "Each square is one day of care. Dashed circles are days the model expects this animal to still be waiting.";
    }
    const present = LEGEND.filter((l) => letters.indexOf(l[0]) >= 0);
    return html`<section class="card100" aria-label="${title}">
      <div class="card100-head"><h2>${title}</h2><span class="where">${where}</span></div>
      <div class="cells" role="img" aria-label="${alt}">${raw(cells)}</div>
      <p class="card100-foot">${foot}</p>
      <ul class="legend">
        ${present.map((l) => html`<li><i class="cell ${l[0]}"></i>${l[1]}</li>`)}
        ${pet.status === "home" ? html`<li><i class="cell homeday"></i>Went home</li>` : html`<li><i class="cell today f"></i>Today</li>`}
      </ul>
    </section>`;
  }

  // ---------- animals: the opening lines, the bowl, the list ----------

  function band() {
    const t = store.totals();
    // one main heading per page: beside an open animal's page this line is a plain paragraph
    const line = "Someone pays for every day of the wait.";
    return html`<section class="band">
      ${route.name === "pet" ? html`<p class="band-title">${line}</p>` : html`<h1 class="band-title">${line}</h1>`}
      <div>
        <p class="lede">A rescued animal eats every day until it is adopted, and the rescuer usually pays. Cover some of those days. If the animal goes home early, your unused days move to the next one in line.</p>
        <p class="tally"><b>${t.waiting}</b> ${plural(t.waiting, "animal", "animals")} waiting, <b>${t.needDays}</b> days of care expected, <b>${t.coveredDays}</b> covered so far.</p>
      </div>
    </section>`;
  }

  function bowlBox() {
    const st = store.state, sp = st.sponsor;
    if (st.me.lastBowlDay === st.day) {
      let ev = null;
      for (let i = st.events.length - 1; i >= 0 && !ev; i--) {
        if (st.events[i].kind === "bowl" && st.events[i].day === st.day) ev = st.events[i];
      }
      const pet = ev && st.pets[ev.petId];
      const streak = st.me.streak > 1 ? "That is " + st.me.streak + " days in a row." : "That is day 1 of a streak.";
      return html`<section class="bowl done" aria-label="Today's bowl">
        <div class="bowl-head">${icon("check")}<h2>Today's bowl went to ${pet ? pet.name : "an animal in line"}</h2></div>
        <p>${streak} The next bowl is ready tomorrow.</p>
        <button class="btn small quiet" data-act="demo-advance" data-n="1">Go to tomorrow (demo)</button>
      </section>`;
    }
    if (!store.canBowl()) return "";
    return html`<section class="bowl" aria-label="Today's bowl">
      <div class="bowl-head">${icon("bowl")}<h2>Today's bowl is on ${sp.name}</h2></div>
      <p>A sample sponsor pays for it: ${rm(sp.bowlSen)} of care, free to you. Choose who gets it.</p>
      <div class="bowl-picks">${store.bowlChoices().map((v) => html`<button class="bowl-pick" data-act="bowl" data-id="${v.pet.id}">${avatar(v.pet)}${v.pet.name}</button>`)}</div>
    </section>`;
  }

  function row(v, currentId) {
    const pet = v.pet;
    let gap;
    if (pet.status === "home") gap = html`<span class="row-gap ok">Home</span>`;
    else if (v.gapDays === 0) gap = html`<span class="row-gap ok">Covered</span>`;
    else gap = html`<span class="row-gap">${daysText(v.gapDays)} to cover</span>`;
    const tags = [];
    if (v.mineDays > 0) tags.push(html`<span class="tag yours">${daysText(v.mineDays)} of yours ahead</span>`);
    if (pet.status === "longstay") tags.push(html`<span class="tag long">Past ${H} days</span>`);
    if (pet.addedBy === "you") tags.push(html`<span class="tag new">Listed by you</span>`);
    else if (pet.status === "waiting" && v.d <= 3) tags.push(html`<span class="tag new">New</span>`);
    const line = pet.status === "home" ? "Home after " + daysText(v.d) + " in care" : daysText(v.d) + " in care";
    return html`<li><a class="row" href="${petLink(pet.id)}" aria-current="${currentId === pet.id ? "true" : "false"}">
      ${avatar(pet)}
      <div>
        <div class="row-name"><h3>${pet.name}</h3>${gap}</div>
        <p class="row-meta">${petMeta(pet)}. ${line}.</p>
        ${strip(lettersOf(v))}
        ${tags.length ? html`<div class="row-tags">${tags}</div>` : ""}
      </div>
    </a></li>`;
  }

  function listCol(currentId) {
    const wanted = ui.filter === "dogs" ? 1 : ui.filter === "cats" ? 2 : 0;
    const shown = store.ranking().filter((v) => !wanted || Number(v.pet.input.Type) === wanted);
    const homes = store.homes().slice(0, 6);
    const names = { all: "All", dogs: "Dogs", cats: "Cats" };
    return html`<div class="listcol">
      ${bowlBox()}
      <div class="list-head">
        <h2>Biggest gaps first</h2>
        <div class="filters" role="group" aria-label="Show">${["all", "dogs", "cats"].map((f) =>
          html`<button class="chip" data-act="filter" data-v="${f}" aria-pressed="${ui.filter === f ? "true" : "false"}">${names[f]}</button>`)}</div>
      </div>
      ${shown.length ? html`<ul class="rows">${shown.map((v) => row(v, currentId))}</ul>`
        : html`<p class="empty">No ${ui.filter === "all" ? "animals" : ui.filter} are waiting right now. Move the demo on a few days, or list one under Rescuers.</p>`}
      ${homes.length ? html`<section class="went"><h2>Gone home</h2><ul class="rows">${homes.map((v) => row(v, currentId))}</ul></section>` : ""}
    </div>`;
  }

  // ---------- one animal ----------

  function homeEvent(id) {
    const ev = store.state.events;
    for (let i = ev.length - 1; i >= 0; i--) if (ev[i].kind === "home" && ev[i].petId === id) return ev[i];
    return null;
  }

  function movedText(ev) {
    if (!ev) return "";
    if (!ev.leftoverSen) return "Every covered day had been used.";
    const parts = ev.moved.map((m) => {
      if (!m.petId) {
        const r = store.state.rescuers[m.rescuerId];
        return html`${rm(m.sen)} is being kept for the next animal ${r ? r.name : "the rescuer"} takes in`;
      }
      const t = store.view(m.petId);
      if (!t) return html`${rm(m.sen)} moved on`;
      const d = Math.floor(m.sen / t.costSen);
      return html`${rm(m.sen)}${d > 0 ? html` (${daysText(d)})` : ""} moved to <a href="${petLink(m.petId)}">${t.pet.name}</a>`;
    });
    return html`Covered care that turned out not to be needed: ${joinList(parts)}.`;
  }

  function sayLine(v) {
    const pet = v.pet, many = Number(pet.input.Quantity) > 1;
    if (pet.status === "home") {
      return html`<p class="say"><b>${pet.name}</b> went home after <b>${daysText(v.d)}</b> in care. ${movedText(homeEvent(pet.id))}</p>`;
    }
    if (pet.status === "longstay") {
      const block = store.LONG_STAY_BLOCK, cov = Math.min(v.coveredDays, block);
      return html`<p class="say"><b>${pet.name}</b> ${many ? "have" : "has"} been in care for <b>${daysText(v.d)}</b>. The estimate ends at day ${H}, because the adoption records the model learned from end there. From here care is planned ${block} days at a time, and <b>${cov === block ? "all" : cov}</b> of the next ${block} are covered.</p>`;
    }
    const waited = v.d === 0 ? html`<b>${pet.name}</b> ${many ? "were" : "was"} listed today.`
      : html`<b>${pet.name}</b> ${many ? "have" : "has"} been in care for <b>${daysText(v.d)}</b>.`;
    const cov = Math.min(v.coveredDays, v.needDays);
    const covered = cov === 0 ? "None of those days are covered yet." : cov >= v.needDays ? "All of them are covered." : cov + " of them " + plural(cov, "is", "are") + " covered.";
    return html`<p class="say">${waited} Animals with a listing like this usually need about <b>${v.needDays} more ${plural(v.needDays, "day", "days")}</b> of care before they go home. ${covered}</p>`;
  }

  function dayOptions(v) {
    const min = Math.ceil(store.MIN_CHARGE_SEN / v.costSen);
    const set = [min, 7, 14].filter((d) => d >= min);
    if (v.gapDays > min && set.indexOf(v.gapDays) < 0) set.push(v.gapDays);
    return { min: min, list: set.filter((d, i) => set.indexOf(d) === i).sort((a, b) => a - b) };
  }

  function chosenDays(v) {
    const o = dayOptions(v), id = v.pet.id;
    if (pick[id] === undefined) pick[id] = v.gapDays >= 7 ? 7 : Math.max(o.min, v.gapDays);
    pick[id] = Math.min(400, Math.max(o.min, Math.floor(Number(pick[id]) || o.min)));
    return pick[id];
  }

  function coverBox(v) {
    const pet = v.pet, r = v.rescuer;
    if (pet.status === "home") {
      return html`<section class="cover done" aria-label="Gone home">
        <h2>${pet.name} is home</h2>
        <p class="cost">No more days are needed here.</p>
        <a class="btn wide" href="#/">See who needs days now</a>
      </section>`;
    }
    const o = dayOptions(v), n = chosenDays(v), q = store.quote(pet.id, n, 0);
    const each = Number(pet.input.Quantity) > 1 ? " for all " + pet.input.Quantity : "";
    const canBowlHere = store.canBowl() && store.bowlChoices().some((c) => c.pet.id === pet.id);
    let note = "";
    if (v.gapDays === 0) {
      note = html`<p class="split-note">The days ${pet.name} is expected to need are all covered. Days you add now go to ${q.nextPet ? html`<a href="${petLink(q.nextPet.id)}">${q.nextPet.name}</a>, who has the biggest gap at ${r.name}` : "the next animal that needs them"}, apart from the first one.</p>`;
    } else if (q.overDays > 0) {
      note = html`<p class="split-note">${pet.name} is expected to need ${daysText(v.gapDays)} more. The other ${q.overDays} would go to ${q.nextPet ? html`<a href="${petLink(q.nextPet.id)}">${q.nextPet.name}</a>, who has the biggest gap at ${r.name}` : "the next animal that needs them"}.</p>`;
    }
    return html`<section class="cover" aria-label="Cover days">
      <h2>Cover days for ${pet.name}</h2>
      <p class="cost">${rm(v.costSen)} a day${each}, the cost ${r.name} reports for food and basic care.</p>
      <div class="chips" role="group" aria-label="How many days">
        ${o.list.map((d) => html`<button class="daychoice" data-act="pick-days" data-id="${pet.id}" data-n="${d}" aria-pressed="${d === n ? "true" : "false"}">
          <b>${d === v.gapDays && d !== 7 && d !== 14 ? "All " + d : d} ${plural(d, "day", "days")}</b><span>${rm(d * v.costSen)}</span></button>`)}
      </div>
      <div class="stepper">
        <span class="label" id="lab-n">Or choose</span>
        <button data-act="step" data-id="${pet.id}" data-d="-1" aria-label="One day fewer">\u2212</button>
        <input class="input" type="number" inputmode="numeric" min="${o.min}" max="400" step="1" value="${n}" aria-labelledby="lab-n" data-on="days" data-id="${pet.id}">
        <button data-act="step" data-id="${pet.id}" data-d="1" aria-label="One day more">+</button>
      </div>
      ${note}
      <button class="btn wide" data-act="checkout" data-id="${pet.id}">Cover ${daysText(n)} for ${rm(q.priceSen)}</button>
      <p class="fine">The card fee is shown before you pay. The smallest purchase is ${daysText(o.min)} here (${rm(store.MIN_CHARGE_SEN)}), because every card payment carries a fixed ${rm(store.state.feeModel.fixedSen)} fee.</p>
      ${v.mineDays > 0 ? html`<p class="fine"><span class="tag yours">${daysText(v.mineDays)} of yours ahead</span></p>` : ""}
      ${canBowlHere ? html`<button class="btn wide yellow" data-act="bowl" data-id="${pet.id}">${icon("bowl")} Send today's free bowl here</button>` : ""}
    </section>`;
  }

  // what happens from today, as four outcomes that add up to 1
  function outcomes(probs, d) {
    const top = UH.stillInCare(probs, d, MODEL) || 1;
    const s = (t) => (t >= H ? probs[4] : UH.survival(probs, t, MODEL));
    const a = 1 - s(d + 7) / top, b = (s(d + 7) - s(d + 30)) / top, e = probs[4] / top;
    return [Math.max(0, a), Math.max(0, b), Math.max(0, 1 - a - b - e), Math.min(1, e)];
  }

  function oddsBlock(probs, d) {
    const o = outcomes(probs, d);
    const names = ["Home within 7 days", "Within 30 days", "Later, before day " + H, "Still waiting on day " + H];
    const cls = ["k1", "k2", "k3", "k4"];
    return html`<div class="odds">
      <div class="odds-bar" role="img" aria-label="${names.map((n, i) => n + ": " + pct(o[i])).join(". ")}">
        ${o.map((x, i) => raw('<i class="' + cls[i] + '" style="width:' + (x * 100).toFixed(2) + '%"></i>'))}
      </div>
      <ul class="odds-key">${o.map((x, i) => html`<li><i class="${cls[i]}"></i>${names[i]}<b>${pct(x)}</b></li>`)}</ul>
    </div>`;
  }

  function factors(input, d, limit) {
    const base = MODEL.baseline && MODEL.baseline[String(input.Type)];
    if (!base) return [];
    return UH.explain(MODEL, input, d).filter((e) => Math.abs(e.days) >= 0.5).slice(0, limit).map((e) => {
      const f = featureOf(e.name);
      return { name: e.name, label: labelOf(f), value: showValue(f, input[e.name]), typical: showTypical(f, base[e.name]), days: e.days };
    });
  }

  function factorList(list) {
    return html`<ul class="why">${list.map((e) => {
      const n = Math.max(1, Math.round(Math.abs(e.days)));
      return html`<li><span class="what">${e.label}: ${e.value}<small>typical listing: ${e.typical}</small></span>
        <span class="by ${e.days > 0 ? "more" : "less"}">${e.days > 0 ? "+" : "\u2212"}${daysText(n)}</span></li>`;
    })}</ul>`;
  }

  // In past listings neutered animals waited longer than similar ones that were not. Nobody should
  // read that as advice, so the page says so whenever a treatment is among the reasons.
  const TREATMENTS = ["Vaccinated", "Dewormed", "Sterilized"];
  const treatmentNote = (list) => (list.some((e) => TREATMENTS.indexOf(e.name) >= 0)
    ? " They are never a reason to put off neutering, vaccination or deworming." : "");

  function whySection(v) {
    if (v.pet.status !== "waiting") return "";
    const list = factors(v.pet.input, v.d, 5);
    return html`<section class="sect">
      <h2>Why about ${v.needDays} more ${plural(v.needDays, "day", "days")}</h2>
      <p>The model compares this listing with a typical ${speciesWord(v.pet.input)} listing. ${list.length ? "These things move the estimate most:" : "Nothing in it moves the estimate by even half a day."}</p>
      ${list.length ? factorList(list) : ""}
      ${oddsBlock(v.probs, v.d)}
      <p class="small muted">These are patterns in past adoptions, not causes, and any one animal can surprise everybody.${treatmentNote(list)} <a href="#/numbers">How the estimate is made</a></p>
    </section>`;
  }

  function factsBlock(pet) {
    const names = ["Gender", "MaturitySize", "FurLength", "Vaccinated", "Dewormed", "Sterilized", "Health", "Fee"];
    const rows = names.map((n) => featureOf(n)).filter(Boolean).map((f) =>
      html`<div><dt>${f.name === "Fee" ? "Adoption fee" : f.label || f.name}</dt><dd>${showValue(f, pet.input[f.name])}</dd></div>`);
    return html`<dl class="facts">${rows}</dl>`;
  }

  function petDetail(id) {
    const v = store.view(id);
    if (!v) return "";
    const pet = v.pet, r = v.rescuer;
    const rc = receipt && receipt.id === id ? receipt.q : null;
    let receiptBox = "";
    if (rc) {
      const here = rc.parts.filter((p) => p.petId === id)[0];
      const away = rc.parts.filter((p) => p.petId && p.petId !== id);
      receiptBox = html`<div class="receipt" role="status"><b>${daysText(rc.days)} covered.</b> You paid ${rm(rc.chargeSen)} in this sample checkout. ${r.name} receives ${rm(v.costSen)} for each day ${pet.name} is in care, paid out weekly.${
        away.length ? html` ${here ? daysText(here.days) : "None"} stayed on this card; the rest went to ${joinList(away.map((p) => {
          const t = store.view(p.petId);
          return html`<a href="${petLink(p.petId)}">${t ? t.pet.name : "another animal"}</a>`;
        }))}.` : ""} To see days being used, move time on with the yellow day button at the top.</div>`;
    }
    return html`<article class="detail" aria-label="${pet.name}">
      <a class="backlink" href="#/">${icon("back")}All animals</a>
      <header class="pet-head">
        ${avatar(pet, "Drawing of " + pet.name)}
        <div>${route.name === "pet" ? html`<h1 class="pet-name">${pet.name}</h1>` : html`<h2 class="pet-name">${pet.name}</h2>`}<p class="meta">${petMeta(pet)}<br>${r.name}${pet.place ? ", " + pet.place : ""}</p></div>
      </header>
      ${sayLine(v)}
      ${receiptBox}
      <div class="pet-grid">
        ${card100(v)}
        ${coverBox(v)}
      </div>
      ${whySection(v)}
      <section class="sect">
        <h2>About ${pet.name}</h2>
        ${pet.story ? html`<p>${pet.story}</p>` : html`<p class="muted">The rescuer has not written a story yet.</p>`}
        ${factsBlock(pet)}
      </section>
      <section class="sect">
        <h2>Who looks after ${pet.name}</h2>
        <div class="who"><h3>${r.name}</h3>
          <p class="muted">${r.kind}, ${r.place}, rescuing since ${r.since}</p>
          <p>${r.blurb}</p>
          <p class="muted">Money is released to the rescuer one day at a time, for days already cared for. If ${pet.name} goes home early, what is left moves to the animal here with the biggest gap.</p>
        </div>
      </section>
      ${pet.status !== "home" ? html`<section class="demo-only" aria-label="Demo control">
        <h2>Demo only</h2>
        <p>In the real service the rescuer marks an adoption. Here you can do it yourself to see what happens to covered days.</p>
        <button class="btn small quiet" data-act="send-home" data-id="${pet.id}">Send ${pet.name} home today</button>
      </section>` : ""}
    </article>`;
  }

  function viewAnimals() {
    const ranked = store.ranking();
    let sel = null;
    if (route.name === "pet") sel = route.id;
    else {
      if (!pinned || !store.view(pinned)) pinned = ranked.length ? ranked[0].pet.id : null;
      sel = pinned;
    }
    return html`${band()}<div class="split">${listCol(sel)}${sel ? petDetail(sel) : ""}</div>`;
  }

  // ---------- sheets ----------

  const sheet = document.getElementById("sheet");
  function openSheet(kind, content) {
    sheetKind = kind;
    sheet.innerHTML = content.s;
    if (!sheet.open) {
      if (typeof sheet.showModal === "function") sheet.showModal(); else sheet.setAttribute("open", "");
    }
    sheet.scrollTop = 0;
  }
  function closeSheet() {
    if (sheet.open && typeof sheet.close === "function") sheet.close(); else sheet.removeAttribute("open");
    sheetKind = null; checkout = null; confirmReset = false;
  }
  const closeButton = () => html`<button class="x" data-act="sheet-close" aria-label="Close">${icon("close")}</button>`;

  function checkoutSheet() {
    const v = store.view(checkout.id), pet = v.pet, r = v.rescuer;
    const q = store.quote(pet.id, checkout.days, tipPct);
    const fm = store.state.feeModel;
    const tips = [0, 5, 10, 15], methods = [["card", "Card"], ["fpx", "Online banking (FPX)"], ["wallet", "E-wallet"]];
    return html`<div class="sheet-in">
      <div class="sheet-top"><h2>${daysText(q.days)} for ${pet.name}</h2>${closeButton()}</div>
      <p class="sample-flag">Sample checkout. No card is asked for and no money moves.</p>
      <dl class="bill">
        <div><dt>Care, ${daysText(q.days)} at ${rm(v.costSen)}<small>All of it goes to ${r.name}, one day at a time</small></dt><dd>${rm(q.priceSen)}</dd></div>
        <div><dt>Tip for Cover a Day<small>Optional. Pays for running the service.</small></dt><dd>${rm(q.tipSen)}</dd></div>
        <div><dt>Card fee<small>${fm.label}, kept by the payment company</small></dt><dd>${rm(q.feeSen)}</dd></div>
        <div class="total"><dt>You pay</dt><dd>${rm(q.chargeSen)}</dd></div>
      </dl>
      ${q.overDays > 0 ? html`<p class="fine">${daysText(q.hereDays)} go on ${pet.name}'s card. The other ${q.overDays} go to ${q.nextPet ? q.nextPet.name : "the next animal that needs them"}, because ${pet.name} is not expected to need more.</p>` : ""}
      <fieldset class="field"><legend>Tip for Cover a Day</legend>
        <div class="opts">${tips.map((t) => html`<label class="opt"><input type="radio" name="tip" value="${t}" data-on="tip"${t === tipPct ? raw(" checked") : ""}><span>${t === 0 ? "No tip" : t + "%"}</span></label>`)}</div>
      </fieldset>
      <fieldset class="field"><legend>Pay with</legend>
        <div class="opts">${methods.map((m) => html`<label class="opt"><input type="radio" name="method" value="${m[0]}" data-on="method"${m[0] === payMethod ? raw(" checked") : ""}><span>${m[1]}</span></label>`)}</div>
        <p class="hint">This demo uses the card rate for every method.</p>
      </fieldset>
      <button class="btn wide" data-act="pay">Pay ${rm(q.chargeSen)} (sample)</button>
      <p class="fine">If ${pet.name} goes home before these days are used, they move to the animal at ${r.name} with the biggest gap. You can follow them under My days.</p>
    </div>`;
  }

  function eventLine(ev) {
    const st = store.state, pet = ev.petId ? st.pets[ev.petId] : null;
    const link = pet ? html`<a href="${petLink(pet.id)}">${pet.name}</a>` : "an animal";
    if (ev.kind === "home") return html`<b>${link} went home</b> after ${daysText(ev.daysInCare)} in care. ${movedText(ev)}`;
    if (ev.kind === "longstay") return html`${link} passed ${H} days in care. Care is now planned ${store.LONG_STAY_BLOCK} days at a time.`;
    if (ev.kind === "listed") return html`${link} was listed.`;
    if (ev.kind === "bowl") return html`You sent the day's bowl to ${link}.`;
    if (ev.kind === "guardian") return ev.on ? "You started Guardian." : "You stopped Guardian.";
    if (ev.kind === "payout") {
      const r = st.rescuers[ev.rescuerId];
      return html`${r ? r.name : "A rescuer"} was paid ${rm(ev.sen)} for the week's care.`;
    }
    if (ev.kind === "cover" && ev.by === "you") {
      const away = (ev.parts || []).filter((p) => p.petId && p.petId !== ev.petId);
      return html`${ev.guardian ? "Guardian covered" : "You covered"} <b>${daysText(ev.days)}</b> for ${link}.${
        away.length ? html` Part of it went to ${joinList(away.map((p) => (st.pets[p.petId] ? st.pets[p.petId].name : "another animal")))}.` : ""}`;
    }
    if (ev.kind === "cover") return html`Another supporter covered ${daysText(ev.days)} for ${link}.`;
    return "";
  }

  function eventList(events) {
    return html`<ul class="events">${events.map((ev) => html`<li><span class="when">Day ${ev.day}</span><span>${eventLine(ev)}</span></li>`)}</ul>`;
  }

  function demoSheet() {
    const st = store.state;
    const since = st.events.filter((e) => e.seq > demoSeq);
    const big = since.filter((e) => e.kind === "home" || e.kind === "longstay" || (e.kind === "cover" && e.by === "you")).reverse().slice(0, 10);
    const others = since.filter((e) => e.kind === "cover" && e.by === "others");
    const otherDays = others.reduce((a, e) => a + e.days, 0);
    const paid = since.filter((e) => e.kind === "payout").reduce((a, e) => a + e.sen, 0);
    return html`<div class="sheet-in">
      <div class="sheet-top"><h2>Demo day ${st.day}</h2>${closeButton()}</div>
      <p>This sample world stands still until you move time on. Each animal's adoption day was drawn ahead of time from the model's own probabilities, so nobody, including you, knows it yet.</p>
      <div class="demo-actions">
        <button class="btn" data-act="demo-advance" data-n="1">Next day</button>
        <button class="btn quiet" data-act="demo-advance" data-n="7">Skip 7 days</button>
        <button class="btn quiet" data-act="demo-advance" data-n="30">Skip 30</button>
      </div>
      ${since.length ? html`<h3 style="margin-top:20px">Since you opened this</h3>
        ${big.length ? eventList(big) : ""}
        <p class="fine">${otherDays ? "Other sample supporters covered " + daysText(otherDays) + ". " : ""}${paid ? "Rescuers were paid " + rm(paid) + " for care already given." : ""}${!otherDays && !paid && !big.length ? "A quiet day." : ""}</p>` : ""}
      ${confirmReset ? html`<p class="sample-flag">Start over? The days you covered and the animals you listed in this demo will be cleared.</p>
        <div class="demo-actions" style="grid-template-columns:1fr 1fr"><button class="btn" data-act="demo-reset-yes">Start over</button><button class="btn quiet" data-act="demo-reset-no">Keep going</button></div>`
        : html`<button class="btn plain" data-act="demo-reset">Start the sample over from day 0</button>`}
    </div>`;
  }

  function homeSheet() {
    const ev = homeQueue[0], pet = store.state.pets[ev.petId];
    const rest = homeQueue.slice(1).map((e) => store.state.pets[e.petId]).filter(Boolean);
    return html`<div class="sheet-in homecoming">
      <div class="sheet-top"><span></span>${closeButton()}</div>
      ${avatar(pet, "Drawing of " + pet.name)}
      <h2>${pet.name} went home</h2>
      <p>${pet.name} ${Number(pet.input.Quantity) > 1 ? "were" : "was"} adopted on demo day ${ev.day}, after ${daysText(ev.daysInCare)} in care. ${movedText(ev)}</p>
      ${rest.length ? html`<p>${joinList(rest.map((p) => p.name))} also went home.</p>` : ""}
      <p class="fine">Here the adoption day is drawn from the model's probabilities. In the real service the rescuer marks it.</p>
      <a class="btn wide" href="#/mine" data-act="sheet-close-follow">See where your days are now</a>
    </div>`;
  }

  // ---------- my days ----------

  function myEvents() {
    return store.state.events.filter((e) =>
      (e.kind === "cover" && e.by === "you") || (e.kind === "bowl") || (e.kind === "home" && e.mine) || e.kind === "guardian"
    ).reverse().slice(0, 14);
  }

  function guardianPanel() {
    const me = store.state.me, total = me.guardianSen + me.guardianFeeSen;
    if (!me.guardian) {
      return html`<div class="panel">
        <h3>Guardian</h3>
        <p class="price">${rm(total)} a month</p>
        <p>${rm(me.guardianSen)} is care: each month it covers days for whichever animal has the biggest gap, so it always lands where the estimate says it is needed most. ${rm(me.guardianFeeSen)} is the membership that pays for running Cover a Day. You get a monthly account of where every day went, and you can stop at any time.</p>
        <button class="btn" data-act="guardian-on">Start Guardian (sample)</button>
      </div>`;
    }
    const last = me.purchases.filter((p) => p.guardian).slice(-1)[0];
    const lastPet = last && store.state.pets[last.petId];
    const next = me.guardianDay + (Math.floor((store.state.day - me.guardianDay) / 30) + 1) * 30;
    return html`<div class="panel on">
      <h3>Guardian is on</h3>
      <p class="price">${rm(total)} a month</p>
      <p>${last && lastPet ? html`It last covered ${daysText(last.days)} for <a href="${petLink(lastPet.id)}">${lastPet.name}</a> on demo day ${last.day}. ` : ""}The next cover is on demo day ${next}, for whoever has the biggest gap then.</p>
      <button class="btn quiet" data-act="guardian-off">Stop Guardian</button>
    </div>`;
  }

  function packPanel() {
    const p = store.state.pack, me = store.state.me, n = p.members.length + (me.pack ? 1 : 0);
    return html`<div class="panel${me.pack ? " on" : ""}">
      <h3>${p.name}</h3>
      <p class="price">Sample pack, ${n} members</p>
      <p>A pack is a group that covers days together: an office, a class, a family. This one has covered <b class="num">${p.days}</b> days and seen <b class="num">${p.homes}</b> animals home. ${me.pack ? "Days you cover now count for the pack." : "Join it and the days you cover count for the pack."}</p>
      ${me.pack ? html`<button class="btn quiet" data-act="pack-off">Leave the pack</button>` : html`<button class="btn quiet" data-act="pack-on">Join this pack (sample)</button>`}
    </div>`;
  }

  function buddySection(my) {
    const all = my.active.concat(my.past);
    if (!all.length) return "";
    if (!buddy.petId || !store.view(buddy.petId)) buddy.petId = all[0].pet.id;
    return html`<section class="sect" style="max-width:none">
      <h2>Buddy card</h2>
      <p style="max-width:40em">Put your own pet next to an animal you are covering and share the picture. The photo never leaves this device: the card is drawn here in the browser.</p>
      <div class="buddy-stage">
        <canvas id="buddy" width="1080" height="1350" role="img" aria-label="Preview of the buddy card"></canvas>
        <div class="form" style="margin-top:0;max-width:360px">
          <div class="field"><label for="b-name">Your pet's name</label><input class="input" id="b-name" maxlength="24" value="${buddy.name}" data-on="buddy-name" autocomplete="off"></div>
          <div class="field"><label for="b-pet">Next to</label><select class="input" id="b-pet" data-on="buddy-pet">${all.map((v) =>
            html`<option value="${v.pet.id}"${v.pet.id === buddy.petId ? raw(" selected") : ""}>${v.pet.name}</option>`)}</select></div>
          <div class="chips">
            <label class="filepick"><input type="file" accept="image/*" data-on="buddy-file" aria-label="Choose a photo of your pet"><span class="btn small quiet">Choose a photo</span></label>
            <button class="btn small" data-act="buddy-save">Save the card</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  function viewMine() {
    const my = store.myView(), me = my.me;
    const ahead = my.active.reduce((a, v) => a + v.mineDays, 0);
    const used = me.daysUsed || 0;
    if (!me.purchases.length && !me.bowls) {
      return html`<header class="page-head"><h1>Your days</h1>
        <p class="lede">The days you cover show up here, with what became of each one.</p></header>
        <div class="empty"><p>You have not covered a day yet. Pick an animal, or send today's free bowl.</p><a class="btn" href="#/">See who is waiting</a></div>
        <section class="sect" style="max-width:none"><h2>Ways to keep going</h2><div class="two">${guardianPanel()}${packPanel()}</div></section>`;
    }
    const ev = myEvents();
    return html`<header class="page-head"><h1>Your days</h1>
        <p class="lede">You have paid ${rm(me.paidSen)} for care, ${rm(me.feeSen)} in card fees and ${rm(me.tipSen)} to Cover a Day, all in sample checkouts.${me.bowls ? " You have also directed " + me.bowls + " sponsored " + plural(me.bowls, "bowl", "bowls") + "." : ""}</p></header>
      <div class="sum3">
        <div><b>${ahead}</b><span>${plural(ahead, "day", "days")} waiting to be used</span></div>
        <div><b>${used}</b><span>${plural(used, "day", "days")} used so far</span></div>
        <div><b>${me.homeCount}</b><span>${plural(me.homeCount, "animal", "animals")} you helped now home</span></div>
      </div>
      ${my.active.length ? html`<section class="sect" style="max-width:520px"><h2>On these cards now</h2><ul class="rows" style="margin-top:12px">${my.active.map((v) => row(v, null))}</ul></section>` : ""}
      ${my.past.length ? html`<section class="sect" style="max-width:520px"><h2>Gone home</h2><ul class="rows" style="margin-top:12px">${my.past.map((v) => row(v, null))}</ul></section>` : ""}
      ${ev.length ? html`<section class="sect"><h2>What became of them</h2>${eventList(ev)}</section>` : ""}
      <section class="sect" style="max-width:none"><h2>Ways to keep going</h2><div class="two">${guardianPanel()}${packPanel()}</div></section>
      ${buddySection(my)}`;
  }

  // ---------- the buddy card (drawn on a canvas, on this device) ----------

  const avatarImages = {};
  function avatarImage(pet, done) {
    const key = pet.id + "|" + pet.status;
    if (avatarImages[key]) { done(avatarImages[key]); return; }
    const img = new Image();
    img.onload = () => { avatarImages[key] = img; done(img); };
    img.onerror = () => done(null);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      Art.avatar(pet.look, { seed: pet.id, count: pet.input.Quantity }).replace("<svg ", '<svg width="480" height="480" '));
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // Lines no wider than maxWidth. A word that is wider on its own is cut.
  function textLines(ctx, text, maxWidth) {
    const lines = [];
    let line = "";
    String(text).split(/\s+/).forEach((word) => {
      const longer = line ? line + " " + word : word;
      if (ctx.measureText(longer).width <= maxWidth) { line = longer; return; }
      if (line) lines.push(line);
      line = "";
      Array.from(word).forEach((ch) => {
        if (line && ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ch; } else line += ch;
      });
    });
    if (line) lines.push(line);
    return lines;
  }

  // Draws the text as large as its box allows and returns where the next text may start.
  // box: x, y (first line at the largest size), width, height, sizes (largest and smallest), leading.
  // Long names make the letters smaller, so the words never run into what stands below them.
  function fitText(ctx, text, weight, family, box) {
    const words = String(text).split(/\s+/);
    let size = box.sizes[0], lines, step;
    for (;; size -= 2) {
      ctx.font = weight + " " + size + "px " + family;
      lines = textLines(ctx, text, box.width);
      step = Math.round(size * box.leading);
      const whole = words.every((w) => ctx.measureText(w).width <= box.width);
      if (whole && lines.length * step <= box.height) break;
      if (size - 2 < box.sizes[1]) break;
    }
    const room = Math.max(1, Math.floor(box.height / step));
    if (lines.length > room) { lines = lines.slice(0, room); lines[room - 1] = lines[room - 1].slice(0, -1) + "\u2026"; }
    const y = box.y - Math.round((box.sizes[0] - size) * 0.72);
    lines.forEach((l, i) => ctx.fillText(l, box.x, y + i * step));
    return y + lines.length * step;
  }

  function drawBuddy() {
    const cv = document.getElementById("buddy");
    if (!cv || !cv.getContext) return;
    const v = store.view(buddy.petId);
    if (!v) return;
    avatarImage(v.pet, (av) => {
      const ctx = cv.getContext("2d"), W = cv.width, Hh = cv.height, INK = "#1C2152";
      const display = '"Bahnschrift", "DIN Alternate", "Avenir Next Condensed", "Arial Narrow", sans-serif';
      const body = 'Charter, "Sitka Text", Cambria, Georgia, serif';
      const condensed = (on) => { if ("fontStretch" in ctx) ctx.fontStretch = on ? "condensed" : "normal"; };
      ctx.fillStyle = "#3346D3"; ctx.fillRect(0, 0, W, Hh);
      roundRect(ctx, 48, 48, W - 96, Hh - 96, 64); ctx.fillStyle = "#FFFFFF"; ctx.fill();
      ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.stroke();
      // the two portraits
      const S = 420, top = 130, left = 100, right = W - 100 - S;
      roundRect(ctx, left, top, S, S, 96);
      ctx.save(); ctx.clip();
      if (buddy.img) {
        const iw = buddy.img.naturalWidth || buddy.img.width, ih = buddy.img.naturalHeight || buddy.img.height;
        const sc = Math.max(S / iw, S / ih), dw = iw * sc, dh = ih * sc;
        ctx.drawImage(buddy.img, left + (S - dw) / 2, top + (S - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = "#FCEDB6"; ctx.fillRect(left, top, S, S);
        ctx.fillStyle = INK; ctx.textAlign = "center"; condensed(true);
        ctx.font = "700 54px " + display; ctx.fillText("Your pet", left + S / 2, top + S / 2 - 6);
        ctx.font = "600 38px " + display; ctx.fillText("goes here", left + S / 2, top + S / 2 + 44);
      }
      ctx.restore();
      roundRect(ctx, left, top, S, S, 96); ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
      if (av) ctx.drawImage(av, right, top, S, S);
      roundRect(ctx, right, top, S, S, 96); ctx.stroke();
      // the stamp between them
      ctx.beginPath(); ctx.arc(W / 2, top + S / 2, 62, 0, Math.PI * 2); ctx.fillStyle = "#F6C21C"; ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK;
      [[0, 14, 22, 18], [-27, -10, 10, 10], [-9, -27, 10, 10], [9, -27, 10, 10], [27, -10, 10, 10]].forEach((p) => {
        ctx.beginPath(); ctx.ellipse(W / 2 + p[0], top + S / 2 + p[1], p[2], p[3], 0, 0, Math.PI * 2); ctx.fill();
      });
      // the words
      ctx.textAlign = "left"; ctx.fillStyle = INK; condensed(true);
      const mine = (buddy.name || "").trim();
      const helping = v.pet.status === "home" ? (mine ? " helped " : "I helped ") : (mine ? " is helping " : "I am helping ");
      const next = fitText(ctx, mine + helping + v.pet.name + " get home.", 700, display,
        { x: 100, y: top + S + 150, width: W - 200, height: 220, sizes: [104, 52], leading: 1.04 });
      condensed(false);
      const total = Math.floor((v.pet.mineEverSen || 0) / v.costSen);
      ctx.fillStyle = "#4B5080";
      fitText(ctx, daysText(Math.max(1, total)) + " of food and care covered until a family comes.", 400, body,
        { x: 100, y: next + 10, width: W - 200, height: 124, sizes: [46, 34], leading: 1.35 });
      // a row of stamps
      const n = Math.min(10, Math.max(1, total)), cell = 76, gap = 14, y0 = Hh - 300;
      for (let i = 0; i < 10; i++) {
        const cx = 100 + cell / 2 + i * (cell + gap);
        ctx.beginPath(); ctx.arc(cx, y0, cell / 2 - 4, 0, Math.PI * 2);
        if (i < n) { ctx.fillStyle = "#3346D3"; ctx.fill(); }
        else { ctx.setLineDash([10, 8]); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.setLineDash([]); }
      }
      condensed(true);
      ctx.fillStyle = INK; ctx.font = "700 56px " + display; ctx.fillText("Cover a Day", 100, Hh - 150);
      ctx.textAlign = "right"; ctx.font = "600 36px " + display; ctx.fillStyle = "#6D729B";
      ctx.fillText("sample card, not a real animal", W - 100, Hh - 152);
      ctx.textAlign = "left"; condensed(false);
    });
  }

  function saveBuddy() {
    const cv = document.getElementById("buddy");
    if (!cv) return;
    try {
      cv.toBlob((blob) => {
        if (!blob) { toast("This browser could not save the card."); return; }
        const url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = "cover-a-day-buddy-card.png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast("Card saved as cover-a-day-buddy-card.png.");
      }, "image/png");
    } catch (e) {
      toast("This browser could not save the card.");
    }
  }

  // ---------- rescuers ----------

  function viewRescuer() {
    const st = store.state;
    if (!st.rescuers[ui.viewAs]) ui.viewAs = SAMPLE.rescuers[0].id;
    const rv = store.rescuerView(ui.viewAs), r = rv.rescuer;
    const waiting = rv.animals.filter((v) => v.pet.status !== "home");
    const need = Math.round(rv.need30), cov = Math.round(rv.covered30);
    const share = rv.needSen > 0 ? Math.min(1, rv.coveredSen / rv.needSen) : 0;
    return html`<header class="page-head"><h1>For rescuers</h1>
        <p class="lede">What the next 30 days of care are expected to cost, how much of it is already covered, and a form to list a new animal and see its estimate at once.</p></header>
      <div class="field viewas"><label for="viewas">Viewing as (sample rescuers)</label>
        <select class="input" id="viewas" data-on="viewas">${Object.keys(st.rescuers).map((id) =>
          html`<option value="${id}"${id === ui.viewAs ? raw(" selected") : ""}>${st.rescuers[id].name}</option>`)}</select></div>
      <div class="forecast">
        <div class="panel">
          <h2>The next 30 days</h2>
          <p>About <b class="num">${need}</b> care-days are expected across ${waiting.length} ${plural(waiting.length, "listing", "listings")}. Supporters have covered <b class="num">${cov}</b> of them.</p>
          <div class="meter" role="img" aria-label="${pct(share)} of the expected cost is covered"><i style="width:${(share * 100).toFixed(1)}%"></i></div>
          <dl class="kv">
            <div><dt>Expected cost of care</dt><dd>about ${rm(whole(rv.needSen))}</dd></div>
            <div><dt>Covered already</dt><dd>${rm(whole(rv.coveredSen))}</dd></div>
            <div><dt>Still to find</dt><dd>about ${rm(Math.max(0, whole(rv.needSen) - whole(rv.coveredSen)))}</dd></div>
          </dl>
        </div>
        <div class="panel">
          <h2>Money</h2>
          <dl class="kv">
            <div><dt>Waiting for the next weekly payout</dt><dd>${rm(r.pendingSen)}</dd></div>
            <div><dt>Paid out so far</dt><dd>${rm(r.paidOutSen)}</dd></div>
            <div><dt>Days you paid for yourself</dt><dd>${rm(r.selfSen)}</dd></div>
            ${r.reserveSen > 0 ? html`<div><dt>Kept for your next animal</dt><dd>${rm(r.reserveSen)}</dd></div>` : ""}
          </dl>
          <p class="muted">Payouts go out every 7 days, for days already cared for. Nothing is paid in advance, which is what lets unused days move on when an animal is adopted. Next payout: demo day ${(Math.floor(st.day / 7) + 1) * 7}.</p>
        </div>
      </div>
      <section class="sect" style="max-width:none">
        <h2>Your listings</h2>
        ${rv.animals.length ? html`<div class="table-wrap"><table class="t">
          <thead><tr><th scope="col">Animal</th><th scope="col" class="opt">Days in care</th><th scope="col">Expected more</th><th scope="col">Covered</th><th scope="col">Gap</th></tr></thead>
          <tbody>${rv.animals.map((v) => html`<tr>
            <td><a href="${petLink(v.pet.id)}">${v.pet.name}</a></td>
            <td class="n opt">${v.d}</td>
            <td class="n">${v.pet.status === "home" ? "home" : v.pet.status === "longstay" ? "past day " + H : v.needDays}</td>
            <td class="n">${v.pet.status === "home" ? "" : v.coveredDays}</td>
            <td class="n">${v.pet.status === "home" ? "" : v.gapDays}</td></tr>`)}</tbody></table></div>`
          : html`<p class="muted">No listings yet.</p>`}
        <a class="btn" href="#/rescuer/add" style="margin-top:16px">List an animal</a>
      </section>`;
  }

  // ---------- listing an animal: fresh inputs, live estimate ----------

  const DERIVED = { DescWords: true, HasName: true };
  const GROUPS = [
    { title: "The animal", fields: ["Type", "Age", "Gender", "Quantity", "MaturitySize", "FurLength", "Breed1", "HasBreed2", "Color1", "ColorCount"] },
    { title: "Health", fields: ["Vaccinated", "Dewormed", "Sterilized", "Health"] },
    { title: "The listing", fields: ["State", "Fee", "PhotoAmt", "VideoAmt"] }
  ];
  const AS_SELECT = { Breed1: "Another breed", Color1: "Another colour", State: "Another state" };
  const AS_CHECK = { HasBreed2: "Mixed with a second breed" };
  const LIMITS = { Age: [0, 300], Quantity: [1, 20], Fee: [0, 5000], PhotoAmt: [0, 30], VideoAmt: [0, 8] };
  const OTHER = "__other";

  // starts from a typical listing of the species, but with nothing added yet: no name, no story, no photos
  function newDraft(type) {
    const base = (MODEL.baseline && MODEL.baseline[String(type)]) || {};
    const input = {}, touched = {};
    MODEL.features.forEach((f) => {
      input[f.name] = base[f.name] !== undefined ? base[f.name] : (f.kind === "num" ? 0 : f.levels[0].v);
    });
    input.Type = type;
    if (featureOf("PhotoAmt")) { input.PhotoAmt = 0; touched.PhotoAmt = true; }
    return { name: "", story: "", input: input, touched: touched, text: {}, errors: {} };
  }

  function draftInput() {
    const input = Object.assign({}, draft.input);
    if (featureOf("HasName")) input.HasName = draft.name.trim() ? 1 : 0;
    if (featureOf("DescWords")) input.DescWords = UH.wordCount(draft.story);
    return input;
  }

  function fieldHtml(f) {
    const id = "f-" + f.name, val = draft.input[f.name], err = draft.errors[f.name];
    if (f.kind === "num") {
      const lim = LIMITS[f.name] || [0, 100000];
      const shown = draft.text[f.name] !== undefined ? draft.text[f.name] : String(val);
      return html`<div class="field"><label for="${id}">${f.label || f.name}</label>
        <input class="input" id="${id}" name="${f.name}" type="number" inputmode="numeric" min="${lim[0]}" max="${lim[1]}" step="1" value="${shown}" data-on="draft"${err ? raw(' aria-invalid="true"') : ""} aria-describedby="${id}-h">
        <p class="${err ? "err" : "hint"}" id="${id}-h">${err || (f.name === "Age" ? ageText(val) : f.name === "Quantity" ? "More than one if they are listed together." : f.name === "Fee" ? "0 if adoption is free." : "")}</p></div>`;
    }
    if (AS_CHECK[f.name]) {
      return html`<div class="field">
        <div class="opts"><label class="opt"><input type="checkbox" name="${f.name}" data-on="draft"${String(val) === "1" ? raw(" checked") : ""}><span>${AS_CHECK[f.name]}</span></label></div></div>`;
    }
    if (AS_SELECT[f.name]) {
      const type = Number(draft.input.Type);
      const levels = f.levels.filter((l) => !l.type || Number(l.type) === type);
      const known = levels.some((l) => String(l.v) === String(val));
      return html`<div class="field"><label for="${id}">${f.label || f.name}</label>
        <select class="input" id="${id}" name="${f.name}" data-on="draft">
          ${levels.map((l) => html`<option value="${l.v}"${String(l.v) === String(val) ? raw(" selected") : ""}>${l.label}</option>`)}
          ${f.other ? html`<option value="${OTHER}"${known ? "" : raw(" selected")}>${AS_SELECT[f.name]}</option>` : ""}
        </select></div>`;
    }
    return html`<fieldset class="field"><legend>${f.label || f.name}</legend>
      <div class="opts">${f.levels.map((l) => html`<label class="opt"><input type="radio" name="${f.name}" value="${l.v}" data-on="draft"${String(l.v) === String(val) ? raw(" checked") : ""}><span>${l.label}</span></label>`)}</div></fieldset>`;
  }

  // What a rescuer could change in the listing, and what similar listings did.
  function shorteners(input) {
    const here = UH.remainingDays(UH.predict(MODEL, input), 0, MODEL), out = [];
    const tryValue = (name, value) => {
      const f = featureOf(name);
      if (!f || UH.levelIndex(f, input[name]) === UH.levelIndex(f, value)) return null;
      const alt = Object.assign({}, input); alt[name] = value;
      return UH.remainingDays(UH.predict(MODEL, alt), 0, MODEL) - here;
    };
    const bestHigher = (name, words) => {
      const f = featureOf(name);
      if (!f || f.kind !== "num") return;
      let best = null;
      f.edges.forEach((e) => {
        if (e <= Number(input[name])) return;
        const d = tryValue(name, e);
        if (d !== null && (!best || d < best.days)) best = { days: d, edge: e };
      });
      if (best && best.days <= -0.5) out.push({ text: words(best.edge), days: best.days });
    };
    bestHigher("PhotoAmt", (e) => "With " + e + " or more photos");
    bestHigher("DescWords", (e) => "With a story of " + e + " words or more");
    bestHigher("VideoAmt", () => "With a video");
    [["Vaccinated", 1, "Listed as vaccinated"], ["Dewormed", 1, "Listed as dewormed"], ["Sterilized", 1, "Listed as spayed or neutered"],
     ["Fee", 0, "With no adoption fee"], ["HasName", 1, "With a name"]].forEach((t) => {
      const d = tryValue(t[0], t[1]);
      if (d !== null && d <= -0.5) out.push({ text: t[2], days: d });
    });
    return out.sort((a, b) => a.days - b.days).slice(0, 3);
  }

  function estimateBody() {
    const input = draftInput(), probs = UH.predict(MODEL, input);
    const days = Math.max(1, Math.round(UH.remainingDays(probs, 0, MODEL)));
    const r = store.state.rescuers[ui.viewAs];
    const heads = Math.min(10, Math.max(1, Math.floor(Number(input.Quantity) || 1)));
    const cost = (r.dailyCostSen[String(input.Type)] || r.dailyCostSen["1"]) * heads;
    const list = factors(input, 0, 4), tips = shorteners(input);
    return html`<h2>Estimate for this listing</h2>
      <p class="big">${days} <small>${plural(days, "day", "days")} of care</small></p>
      <p class="cost">About ${rm(days * cost)} at ${rm(cost)} a day, the cost ${r.name} reports${heads > 1 ? " for " + heads + " animals" : ""}.</p>
      ${oddsBlock(probs, 0)}
      ${list.length ? html`<h3>What moves it</h3>${factorList(list)}` : ""}
      <h3>What similar listings did</h3>
      ${tips.length ? html`<ul class="why">${tips.map((t) => html`<li><span class="what">${t.text}</span><span class="by less">\u2212${daysText(Math.max(1, Math.round(-t.days)))}</span></li>`)}</ul>`
        : html`<p class="fine">Nothing about the listing itself stands out as something to change.</p>`}
      <p class="fine">Patterns from past listings, not promises: the model cannot tell whether a photo causes an adoption.${treatmentNote(list)} The estimate counts days inside the first ${H}.</p>`;
  }

  function stickyEstimate() {
    const days = Math.max(1, Math.round(UH.remainingDays(UH.predict(MODEL, draftInput()), 0, MODEL)));
    return html`<span>Estimate: <b>${daysText(days)}</b> of care</span><button class="btn plain small" data-act="scroll-estimate" style="color:#F6C21C">See why</button>`;
  }

  function viewAdd() {
    if (!draft) draft = newDraft(1);
    const r = store.state.rescuers[ui.viewAs] || store.state.rescuers[SAMPLE.rescuers[0].id];
    const grouped = {};
    GROUPS.forEach((g) => g.fields.forEach((n) => { grouped[n] = true; }));
    const extra = MODEL.features.filter((f) => !grouped[f.name] && !DERIVED[f.name]).map((f) => f.name);
    const groups = GROUPS.concat(extra.length ? [{ title: "More", fields: extra }] : []);
    const words = UH.wordCount(draft.story);
    return html`<header class="page-head"><h1>List an animal</h1>
        <p class="lede">Fill in the listing as ${r.name} would. The estimate updates as you type: it is the model running in this browser on whatever you enter.</p></header>
      <div class="form-layout">
        <form class="form" id="addform" novalidate>
          <div class="field"><label for="f-name">Name</label>
            <input class="input" id="f-name" name="name" maxlength="40" value="${draft.name}" data-on="draft-name" autocomplete="off">
            <p class="hint">Leave empty if the animal has no name yet.</p></div>
          ${groups.map((g, gi) => html`${gi ? html`<h2>${g.title}</h2>` : ""}
            ${g.fields.map((n) => featureOf(n)).filter(Boolean).map(fieldHtml)}`)}
          <div class="field"><label for="f-story">Story</label>
            <textarea class="input" id="f-story" name="story" maxlength="1500" data-on="draft-story" aria-describedby="f-story-h">${draft.story}</textarea>
            <p class="hint" id="f-story-h">${words} ${plural(words, "word", "words")}. The model reads only how long the story is, not what it says.</p></div>
          <button class="btn" type="submit">List this animal</button>
          <a class="btn plain" href="#/rescuer">Back without listing</a>
        </form>
        <aside class="estimate" id="estimate" aria-live="polite" tabindex="-1">${estimateBody()}</aside>
      </div>
      <div class="sticky-est" id="sticky-est">${stickyEstimate()}</div>`;
  }

  function refreshEstimate() {
    const e = document.getElementById("estimate"), s = document.getElementById("sticky-est");
    if (e) e.innerHTML = estimateBody().s;
    if (s) s.innerHTML = stickyEstimate().s;
  }

  function submitDraft() {
    draft.errors = {};
    MODEL.features.forEach((f) => {
      if (f.kind !== "num" || DERIVED[f.name]) return;
      const lim = LIMITS[f.name] || [0, 100000];
      const t = draft.text[f.name] !== undefined ? draft.text[f.name] : String(draft.input[f.name]);
      const n = Number(t);
      if (String(t).trim() === "" || !isFinite(n)) draft.errors[f.name] = "Enter a number.";
      else if (n < lim[0] || n > lim[1]) draft.errors[f.name] = "Enter a number from " + lim[0] + " to " + lim[1] + ".";
      else draft.input[f.name] = Math.round(n);
    });
    const bad = Object.keys(draft.errors);
    if (bad.length) {
      render();
      const el = document.getElementById("f-" + bad[0]);
      if (el) el.focus();
      toast("Check the fields marked in red.");
      return;
    }
    const input = draftInput(), name = draft.name.trim();
    const breed = featureOf("Breed1"), state = featureOf("State");
    const breedLabel = breed ? UH.levelLabel(breed, input.Breed1) : "other";
    const stateLabel = state ? UH.levelLabel(state, input.State) : "other";
    const v = store.addPet({
      name: name || "No name yet", rescuerId: ui.viewAs, input: input,
      look: Art.lookFromInput(input, name + "|" + store.state.nextId),
      story: draft.story.trim(),
      breedText: breedLabel === "other" ? (Number(input.Type) === 2 ? "Cat" : "Dog") : breedLabel,
      place: stateLabel === "other" ? "Malaysia" : stateLabel
    });
    persist();
    draft = null;
    toast("Listed. " + v.pet.name + " is now in the list.");
    location.hash = petLink(v.pet.id);
  }

  // ---------- the numbers ----------

  const PAID_TIER_SEN = 2100;   // assumption: US$5 a month at RM 4.20, if the free tier is outgrown
  const AVG_DAY_SEN = 550;      // rough cost of one care-day across the sample rescuers

  function calcNumbers() {
    const fm = store.state.feeModel, users = 1000;
    const givers = users * calc.share / 100, gift = calc.gift * 100, tipEach = Math.round(gift * 0.10);
    const tippers = givers * calc.tipShare / 100;
    const feePlain = UH.grossUp(gift, fm) - gift, feeTip = UH.grossUp(gift + tipEach, fm) - gift - tipEach;
    const gCare = SAMPLE.guardianSen, gFee = SAMPLE.guardianFeeSen;
    const gCard = UH.grossUp(gCare + gFee, fm) - gCare - gFee;
    const bowls = calc.bowls * 30 * SAMPLE.sponsor.bowlSen, sponsorFee = Math.round(bowls * SAMPLE.sponsorFeeShare);
    const care = givers * gift + calc.guardians * gCare + bowls;
    const fees = (givers - tippers) * feePlain + tippers * feeTip + calc.guardians * gCard;
    const tips = tippers * tipEach, memberships = calc.guardians * gFee;
    return { givers: givers, care: care, fees: fees, tips: tips, memberships: memberships, sponsorFee: sponsorFee,
             income: tips + memberships + sponsorFee, bowls: bowls,
             paidByPeople: givers * gift + calc.guardians * (gCare + gFee) + tips + fees };
  }

  function calcOut() {
    const c = calcNumbers();
    return html`<dl class="kv">
      <div><dt>Care that reaches rescuers</dt><dd>${rm(Math.round(c.care))}</dd></div>
      <div><dt>That is roughly</dt><dd>${Math.round(c.care / AVG_DAY_SEN).toLocaleString("en-GB")} care-days</dd></div>
      <div><dt>Card fees, paid on top by supporters</dt><dd>${rm(Math.round(c.fees))}</dd></div>
      <div><dt>Cover a Day's income: tips</dt><dd>${rm(Math.round(c.tips))}</dd></div>
      <div><dt>Cover a Day's income: Guardian memberships</dt><dd>${rm(Math.round(c.memberships))}</dd></div>
      <div><dt>Cover a Day's income: sponsor service fee (${pct(SAMPLE.sponsorFeeShare)})</dt><dd>${rm(c.sponsorFee)}</dd></div>
      <div><dt>Hosting and model cost</dt><dd>${rm(0)} to ${rm(PAID_TIER_SEN)}</dd></div>
      <div><dt>Left to run the service</dt><dd>${rm(Math.round(c.income - PAID_TIER_SEN))} to ${rm(Math.round(c.income))}</dd></div>
    </dl>`;
  }

  function slider(key, label, min, max, step, show) {
    return html`<div class="slider"><label for="c-${key}"><span>${label}</span><output id="o-${key}">${show(calc[key])}</output></label>
      <input type="range" id="c-${key}" min="${min}" max="${max}" step="${step}" value="${calc[key]}" data-on="calc" data-key="${key}"></div>`;
  }
  const SLIDERS = {
    share: (x) => x + "% (" + Math.round(10 * x) + " people)", gift: (x) => "RM " + x, tipShare: (x) => x + "%",
    guardians: (x) => x + " " + plural(x, "member", "members"), bowls: (x) => x + " a day"
  };

  function metricsBlock() {
    const m = MODEL.meta && MODEL.meta.metrics;
    if (!m) {
      return html`<div class="flag"><b>No validation numbers yet.</b> This copy runs on the sample model, which was fitted to invented profiles, so there is nothing honest to report. The table and the charts appear here once the notebook has been run on the competition data and its model file has replaced the sample.</div>`;
    }
    const names = { prior: "Same answer for everyone", lookup: "Species and age table", scorecard: "This model", boosted: "Boosted trees (comparison only, not shipped)" };
    const keys = ["prior", "lookup", "scorecard", "boosted"].filter((k) => (m.log_loss && m.log_loss[k] !== undefined) || (m.care_day_mae && m.care_day_mae[k] !== undefined));
    const num = (x, d) => (typeof x === "number" && isFinite(x) ? x.toFixed(d) : "");
    let out = html`<p>Checked on ${m.rows ? Number(m.rows).toLocaleString("en-GB") + " listings" : "the competition data"}, ${m.folds || 5} folds${m.grouped_by ? ", with all of one rescuer's listings kept in the same fold" : ""}. Lower is better in both columns.</p>
      <div class="table-wrap"><table class="t"><thead><tr><th scope="col">Method</th><th scope="col">Log loss</th><th scope="col">Average miss, care-days</th></tr></thead>
      <tbody>${keys.map((k) => html`<tr><td>${names[k]}</td><td class="n">${num(m.log_loss && m.log_loss[k], 3)}</td><td class="n">${num(m.care_day_mae && m.care_day_mae[k], 1)}</td></tr>`)}</tbody></table></div>`;
    const sw = m.still_waiting;
    if (sw && Array.isArray(sw.by_tenth) && sw.by_tenth.length === 10 && typeof sw.all === "number") {
      const lowest = sw.by_tenth[0], highest = sw.by_tenth[9];
      const top = Math.max.apply(null, sw.by_tenth.concat([sw.all])) || 1, tall = (v) => (100 * v / top).toFixed(1) + "%";
      out = html`${out}<h3 style="margin-top:22px">Does the list start with the right animals?</h3>
        <p>The list puts the animals with the most days still to cover first, so the order matters more than any single number. Here all listings are sorted by their estimate and cut into ten equal groups. Of the group with the highest estimates, <b class="num">${pct(highest)}</b> were still waiting after day ${H}. Of the group with the lowest, <b class="num">${pct(lowest)}</b>.</p>
        <div class="bars" role="img" aria-label="Still waiting after day ${H}, from the group with the lowest estimates to the group with the highest: ${sw.by_tenth.map(pct).join(", ")}. All listings: ${pct(sw.all)}.">
          <p class="bars-title">Still waiting after day ${H}</p>
          <div class="bars-plot">${sw.by_tenth.map((v, i) => html`<i style="height:${tall(v)}" title="Group ${i + 1} of 10: ${pct(v)}">${i === 0 || i === 9 ? html`<b>${pct(v)}</b>` : ""}</i>`)}
            <span class="bars-line" style="bottom:${tall(sw.all)}"><span>all listings: ${pct(sw.all)}</span></span></div>
          <p class="bars-foot"><span>lowest estimates</span><span>highest estimates</span></p>
        </div>`;
    }
    if (Array.isArray(m.calibration) && m.calibration.length) {
      const W = 520, Hh = 300, L = 46, B = 36, T = 12, R = 12;
      const max = Math.max.apply(null, m.calibration.map((p) => Math.max(p.predicted, p.actual))) * 1.08 || 100;
      const x = (v) => L + (W - L - R) * v / max, y = (v) => Hh - B - (Hh - B - T) * v / max;
      out = html`${out}<h3 style="margin-top:22px">Predicted against actual care-days</h3>
        <p>Listings sorted by predicted days and cut into ten equal groups. Dots on the line mean the estimate was right on average for that group.</p>
        <div class="chart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Predicted against actual care-days for ten groups of listings">
          <line x1="${L}" y1="${Hh - B}" x2="${W - R}" y2="${Hh - B}" stroke="#1C2152" stroke-width="2"/>
          <line x1="${L}" y1="${T}" x2="${L}" y2="${Hh - B}" stroke="#1C2152" stroke-width="2"/>
          <line x1="${x(0)}" y1="${y(0)}" x2="${x(max)}" y2="${y(max)}" stroke="#6D729B" stroke-width="2" stroke-dasharray="6 6"/>
          ${m.calibration.map((p) => raw('<circle cx="' + x(p.predicted).toFixed(1) + '" cy="' + y(p.actual).toFixed(1) + '" r="7" fill="#3346D3" stroke="#1C2152" stroke-width="2"/>'))}
          <text x="${W - R}" y="${Hh - 8}" text-anchor="end">predicted care-days</text>
          <text x="${L + 8}" y="${T + 10}">actual</text>
          <text x="${L - 8}" y="${Hh - B + 4}" text-anchor="end">0</text>
          <text x="${L - 8}" y="${y(max * 0.92).toFixed(1)}" text-anchor="end">${Math.round(max * 0.92)}</text>
        </svg></div>`;
    }
    if (Array.isArray(m.portfolio) && m.portfolio.length) {
      out = html`${out}<h3 style="margin-top:22px">One animal is a guess; a shelter is a forecast</h3>
        <p>How far the total estimate is from the real total, for groups of different sizes. This is why unused days move on instead of being refunded: single estimates miss, but the misses cancel.</p>
        <div class="table-wrap"><table class="t"><thead><tr><th scope="col">Animals in the group</th><th scope="col">Typical miss on the total</th></tr></thead>
        <tbody>${m.portfolio.map((p) => html`<tr><td>${p.size}</td><td class="n">${pct(p.error)}</td></tr>`)}</tbody></table></div>`;
    }
    if (typeof m.rollover_share === "number") {
      out = html`${out}<p style="margin-top:14px">If every animal's expected days had been covered on listing day, about <b class="num">${pct(m.rollover_share)}</b> of those days would have moved on to another animal.</p>`;
    }
    return out;
  }

  let selfTest = null;
  function selfTestBlock() {
    if (!selfTest) return html`<button class="btn quiet" data-act="selftest">Check the model in this browser</button>`;
    return html`<div class="flag ${selfTest.ok ? "good" : "bad"}" role="status"><b>${selfTest.ok ? "All checks passed." : "A check failed."}</b>
      ${selfTest.lines.map((l) => html`<br>${l}`)}<br><a href="selftest.html">Open the full check page</a></div>`;
  }

  function runSelfTest() {
    const lines = [];
    let ok = true;
    const g = UH.checkGolden(MODEL);
    lines.push(g.count + " reference predictions saved in the model file: largest difference " + g.worst.toExponential(1) + (g.ok ? " (match)" : " (DO NOT MATCH)"));
    ok = ok && g.ok;
    let worst = 0;
    Object.keys(store.state.pets).forEach((id) => {
      const p = UH.predict(MODEL, store.state.pets[id].input);
      worst = Math.max(worst, Math.abs(p.reduce((a, b) => a + b, 0) - 1));
    });
    lines.push("Probabilities add up to 1 for every animal: largest gap " + worst.toExponential(1));
    ok = ok && worst < 1e-9;
    const a = store.audit();
    lines.push("Ledger: " + rm(a.inSen) + " came in, " + rm(a.accountedSen) + " is with rescuers or waiting on cards" + (a.ok ? " (equal)" : " (NOT EQUAL)"));
    ok = ok && a.ok;
    selfTest = { ok: ok, lines: lines };
  }

  function viewNumbers() {
    const meta = MODEL.meta || {}, sample = !!meta.placeholder;
    const cols = UH.layout(MODEL).total;
    return html`<header class="page-head"><h1>The numbers</h1>
        <p class="lede">How the estimate is made, how well it holds up, where the money goes and what running this costs.</p></header>
      <div class="flag${sample ? "" : " good"}"><b>${sample ? "This copy runs on a sample model." : "Model: " + (meta.title || "trained model") + "."}</b> ${meta.trained_on || ""}${meta.created ? " Made " + meta.created + "." : ""}${sample ? " " + (meta.note || "") : ""}</div>

      <section class="sect"><h2>From a listing to a number of days</h2>
        <ol class="steps">
          <li><div><b>The listing.</b> ${MODEL.features.length} facts a rescuer fills in: species, age, health, how many photos, how long the story is. The model never sees the photos or reads the words.</div></li>
          <li><div><b>Five outcomes.</b> A scorecard with ${cols} weights per outcome gives the chance of adoption on the same day, within a week, within a month, within 90 days, or still waiting at day ${H}.</div></li>
          <li><div><b>Days of care.</b> Those chances become an expected number of care-days inside the first ${H}. For an animal that has already waited, the days it has waited are taken into account.</div></li>
          <li><div><b>What it decides.</b> How many days are worth covering now, who is shown first, where extra days go, and what a rescuer should expect to pay next month.</div></li>
        </ol>
        <p style="margin-top:14px">The whole model is a small table of numbers inside this page. It runs on your device, so there is no server to pay for each prediction. <a href="#/rescuer/add">Try it with your own inputs</a></p>
      </section>

      <section class="sect"><h2>How well it holds up</h2><div class="prose">${metricsBlock()}</div></section>

      <section class="sect"><h2>Check it yourself</h2>
        <p>The notebook saves a few of its own predictions inside the model file. This compares them with what the page computes, and checks that the ledger adds up to the sen.</p>
        <div id="selftest" style="margin-top:14px">${selfTestBlock()}</div>
      </section>

      <section class="sect" style="max-width:none"><h2>Where the money goes</h2>
        <div class="prose">
          <p>A supporter pays for care, an optional tip and the card fee, each shown as its own line. The care amount is held and released to the rescuer one day at a time, for days already cared for, and paid out weekly. A sponsor pays for a fixed number of bowls a day; visitors only decide where they go, so more clicks can never raise the sponsor's bill and fake clicks gain nothing.</p>
          <p>Cover a Day takes nothing from care. It runs on tips, Guardian memberships and a service fee from sponsors.</p>
        </div>
        <h3 style="margin-top:22px">For every 1,000 people who use it in a month</h3>
        <div class="calc">
          <div class="two" style="margin-top:0">
            <div class="panel">
              ${slider("share", "Share who cover days", 1, 15, 1, SLIDERS.share)}
              ${slider("gift", "Typical purchase of care", 10, 100, 5, SLIDERS.gift)}
              ${slider("tipShare", "Share who add a 10% tip", 0, 60, 5, SLIDERS.tipShare)}
              ${slider("guardians", "Guardian members", 0, 50, 1, SLIDERS.guardians)}
              ${slider("bowls", "Sponsored bowls", 0, 50, 1, SLIDERS.bowls)}
            </div>
            <div class="panel" id="calc-out" aria-live="polite">${calcOut()}</div>
          </div>
        </div>
        <div class="prose"><p class="small muted">Assumptions: card fee ${store.state.feeModel.label}, added on top of what the supporter pays; a sponsored bowl is ${rm(SAMPLE.sponsor.bowlSen)}; a care-day costs about ${rm(AVG_DAY_SEN)}; the site is static files on a free hosting tier and the model runs in the visitor's browser, so hosting and inference are ${rm(0)} until the free tier is outgrown, then about ${rm(PAID_TIER_SEN)} a month (US$5 at RM 4.20). The sliders are assumptions to play with, not measurements.</p></div>
      </section>

      <section class="sect"><h2>What is simulated here</h2>
        <div class="prose"><ul>
          <li>Payments. No card is asked for and nothing is charged. In the real service a payment company takes the payment and its fee.</li>
          <li>The animals, rescuers, sponsor and pack. All invented. No PetFinder.my listing or photo is shown.</li>
          <li>Other supporters. Their purchases are generated at random so the world moves.</li>
          <li>Adoption days. Each one is drawn ahead of time from the model's own probabilities, which is why time has to be moved by hand.</li>
          <li>Payouts to rescuers. Bookkeeping only.</li>
          ${sample ? html`<li>The model itself. This copy uses a sample fitted to invented profiles. The real one comes from the notebook.</li>` : ""}
        </ul></div>
      </section>

      <p class="foot">${meta.credit ? meta.credit + " " : ""}Cover a Day is a hackathon prototype. ${sample ? "It contains no PetFinder.my data." : "It contains model weights only, no listings and no photos."} The site was built with the help of AI tools.</p>`;
  }

  // ---------- drawing a page ----------

  const NAV = [["animals", "#/", "Animals", "animals"], ["mine", "#/mine", "My days", "days"], ["rescuer", "#/rescuer", "Rescuers", "rescuer"], ["numbers", "#/numbers", "Numbers", "numbers"]];

  function drawChrome() {
    const nav = document.getElementById("nav"), chip = document.getElementById("daychip");
    const here = route.name === "pet" ? "animals" : route.name === "add" ? "rescuer" : route.name;
    if (nav) {
      nav.innerHTML = NAV.map((n) => html`<a href="${n[1]}"${n[0] === here ? raw(' aria-current="page"') : ""}>${icon(n[3])}<span>${n[2]}</span></a>`.s).join("");
    }
    if (chip) {
      chip.innerHTML = html`${icon("clock")}<span>Day ${store.state.day}</span>`.s;
      chip.setAttribute("aria-label", "Demo controls. It is demo day " + store.state.day + ".");
    }
  }

  function render() {
    const lc = main.querySelector(".listcol"), keep = lc ? lc.scrollTop : 0;
    let out;
    if (route.name === "mine") out = viewMine();
    else if (route.name === "rescuer") out = viewRescuer();
    else if (route.name === "add") out = viewAdd();
    else if (route.name === "numbers") out = viewNumbers();
    else out = viewAnimals();
    document.body.setAttribute("data-route", route.name);
    main.innerHTML = out.s;
    drawChrome();
    const lc2 = main.querySelector(".listcol");
    if (lc2 && keep) lc2.scrollTop = keep;
    fresh = null;
    if (route.name === "mine") drawBuddy();
    const names = { animals: "Animals", pet: "", mine: "My days", rescuer: "For rescuers", add: "List an animal", numbers: "The numbers" };
    const petName = route.name === "pet" && store.view(route.id) ? store.view(route.id).pet.name : "";
    document.title = (petName || names[route.name] || "Animals") + " | Cover a Day (sample)";
  }

  let toastTimer = null;
  function toast(text) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3600);
  }

  // ---------- moving between pages ----------

  function parseRoute() {
    let parts = [];
    try { parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent); } catch (e) { parts = []; }
    if (parts[0] === "pet" && parts[1] && store.view(parts[1])) return { name: "pet", id: parts[1] };
    if (parts[0] === "mine") return { name: "mine" };
    if (parts[0] === "rescuer") return { name: parts[1] === "add" ? "add" : "rescuer" };
    if (parts[0] === "numbers") return { name: "numbers" };
    return { name: "animals" };
  }

  const wide = () => window.matchMedia("(min-width: 960px)").matches;

  function onRoute(first) {
    const prev = route;
    route = parseRoute();
    const inAnimals = (r) => r.name === "animals" || r.name === "pet";
    // a sheet belongs to the page it was opened on: Back, or a link inside it, closes it
    if (!first && sheet.open && (prev.name !== route.name || prev.id !== route.id)) closeSheet();
    if (prev.name === "animals" && route.name !== "animals" && !wide()) scrollMemo.animals = window.scrollY;
    if (route.name === "pet") pinned = route.id;
    if (!inAnimals(route)) { pinned = null; receipt = null; }
    if (prev.name === "pet" && route.name === "pet" && prev.id !== route.id) receipt = null;
    render();
    if (first === true) return;
    if (wide() && inAnimals(prev) && inAnimals(route)) {
      const d = main.querySelector(".detail");
      if (d && d.getBoundingClientRect().top < 0) d.scrollIntoView({ block: "start" });
    } else if (route.name === "animals" && prev.name === "pet") {
      window.scrollTo(0, scrollMemo.animals || 0);
    } else {
      window.scrollTo(0, 0);
    }
    try { main.focus({ preventScroll: true }); } catch (e) { main.focus(); }
  }

  // ---------- what buttons do ----------

  function afterCover(id, before, q) {
    const v = store.view(id), after = lettersOf(v), cells = {};
    let order = 0;
    after.forEach((k, i) => { if (k === "q" && before[i] !== "q") cells[i] = order++; });
    fresh = { id: id, cells: cells };
    receipt = { id: id, q: q };
  }

  function advance(n) {
    const before = store.state.eventSeq || 0;
    store.advance(n);
    persist();
    receipt = null;
    const mine = store.state.events.filter((e) => e.seq > before && e.kind === "home" && e.mine);
    if (route.name === "pet" && !store.view(route.id)) location.hash = "#/";
    render();
    if (mine.length) { homeQueue = mine; openSheet("home", homeSheet()); return; }
    if (sheetKind === "demo") openSheet("demo", demoSheet());
    else toast(n === 1 ? "It is now demo day " + store.state.day + "." : "Skipped to demo day " + store.state.day + ".");
  }

  const actions = {
    "filter": (el) => { ui.filter = el.getAttribute("data-v"); persistUi(); render(); refocus('[data-act="filter"][data-v="' + ui.filter + '"]'); },
    "bowl": (el) => {
      const id = el.getAttribute("data-id"), r = store.bowl(id);
      if (!r.ok) { toast(r.reason === "done-today" ? "You have already sent today's bowl." : "That bowl is no longer available."); render(); return; }
      persist(); render();
      toast("Bowl sent to " + store.state.pets[id].name + ".");
    },
    "pick-days": (el) => { const id = el.getAttribute("data-id"); pick[id] = Number(el.getAttribute("data-n")); render(); refocus('[data-act="pick-days"][data-n="' + pick[id] + '"]'); },
    "step": (el) => {
      const id = el.getAttribute("data-id"), v = store.view(id);
      if (!v) return;
      pick[id] = chosenDays(v) + Number(el.getAttribute("data-d"));
      render(); refocus('[data-act="step"][data-d="' + el.getAttribute("data-d") + '"]');
    },
    "checkout": (el) => {
      const id = el.getAttribute("data-id"), v = store.view(id);
      if (!v || v.pet.status === "home") return;
      checkout = { id: id, days: chosenDays(v) };
      openSheet("checkout", checkoutSheet());
    },
    "pay": () => {
      if (!checkout) return;
      const id = checkout.id, v = store.view(id), before = lettersOf(v);
      const q = store.cover(id, checkout.days, { tipPct: tipPct, method: payMethod });
      if (!q.done) { toast("That purchase could not be made."); return; }
      persist();
      afterCover(id, before, q);
      closeSheet();
      if (route.name !== "pet" || route.id !== id) { pinned = id; }
      render();
      toast("Covered " + daysText(q.days) + " for " + v.pet.name + ".");
      const c = main.querySelector(".card100");
      if (c && !wide()) c.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    "sheet-close": () => closeSheet(),
    "sheet-close-follow": () => closeSheet(),
    "demo-open": () => { demoSeq = store.state.eventSeq || 0; confirmReset = false; openSheet("demo", demoSheet()); },
    "demo-advance": (el) => advance(Number(el.getAttribute("data-n")) || 1),
    "demo-reset": () => { confirmReset = true; openSheet("demo", demoSheet()); },
    "demo-reset-no": () => { confirmReset = false; openSheet("demo", demoSheet()); },
    "demo-reset-yes": () => {
      store.reset(); persist();
      Object.keys(pick).forEach((k) => delete pick[k]);
      receipt = null; pinned = null; draft = null; selfTest = null; buddy.petId = null; demoSeq = 0;
      closeSheet();
      if (location.hash && location.hash !== "#/") location.hash = "#/"; else onRoute();
      toast("The sample world is back at day 0.");
    },
    "send-home": (el) => {
      const id = el.getAttribute("data-id"), pet = store.state.pets[id];
      if (!pet) return;
      const res = store.goHome(id, true);
      if (!res) return;
      persist(); receipt = null; render();
      const ev = homeEvent(id);
      if (ev && ev.mine) { homeQueue = [ev]; openSheet("home", homeSheet()); }
      else toast(pet.name + " is marked as home.");
      window.scrollTo(0, 0);
    },
    "guardian-on": () => {
      const q = store.setGuardian(true);
      persist(); render();
      const pet = q && q.done ? store.state.pets[q.parts[0].petId] : null;
      toast(pet ? "Guardian is on. " + daysText(q.days) + " covered for " + pet.name + "." : "Guardian is on.");
    },
    "guardian-off": () => { store.setGuardian(false); persist(); render(); toast("Guardian is stopped."); },
    "pack-on": () => { store.setPack(true); persist(); render(); toast("You joined the pack."); },
    "pack-off": () => { store.setPack(false); persist(); render(); toast("You left the pack."); },
    "buddy-save": () => saveBuddy(),
    "selftest": () => { runSelfTest(); const b = document.getElementById("selftest"); if (b) b.innerHTML = selfTestBlock().s; },
    "scroll-estimate": () => { const e = document.getElementById("estimate"); if (e) { e.scrollIntoView({ block: "start", behavior: "smooth" }); e.focus({ preventScroll: true }); } },
    "skip": () => { main.scrollIntoView(); main.focus(); }
  };

  function refocus(selector) {
    const el = document.querySelector(selector);
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  }

  document.addEventListener("click", (e) => {
    if (e.target === sheet) { closeSheet(); return; }   // a click on the dimmed area
    const el = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!el) return;
    const fn = actions[el.getAttribute("data-act")];
    if (!fn) return;
    if (el.tagName !== "A" || el.getAttribute("data-act") === "skip") e.preventDefault();
    fn(el);
  });

  sheet.addEventListener("close", () => { sheetKind = null; checkout = null; confirmReset = false; });

  // typing and choosing
  const inputs = {
    "days": (el) => {
      const id = el.getAttribute("data-id");
      if (el.value === "") return;
      pick[id] = Number(el.value);
    },
    "tip": (el) => { tipPct = Number(el.value) || 0; openSheet("checkout", checkoutSheet()); refocus('input[name="tip"]:checked'); },
    "method": (el) => { payMethod = el.value; },
    "viewas": (el) => { if (store.state.rescuers[el.value]) { ui.viewAs = el.value; persistUi(); render(); refocus("#viewas"); } },
    "draft-name": (el) => { draft.name = el.value; refreshEstimate(); },
    "draft-story": (el) => {
      draft.story = el.value;
      const h = document.getElementById("f-story-h"), w = UH.wordCount(draft.story);
      if (h) h.textContent = w + " " + plural(w, "word", "words") + ". The model reads only how long the story is, not what it says.";
      refreshEstimate();
    },
    "draft": (el) => {
      const name = el.name, f = featureOf(name);
      if (!f) return;
      draft.touched[name] = true;
      if (f.kind === "num") {
        draft.text[name] = el.value;
        const n = Number(el.value), lim = LIMITS[name] || [0, 100000];
        draft.input[name] = el.value === "" || !isFinite(n) ? 0 : Math.min(lim[1], Math.max(lim[0], Math.round(n)));
        if (name === "Age") { const h = document.getElementById("f-Age-h"); if (h && !draft.errors.Age) h.textContent = ageText(draft.input.Age); }
      } else if (el.type === "checkbox") {
        draft.input[name] = el.checked ? 1 : 0;
      } else {
        draft.input[name] = el.value === OTHER ? 0 : (isFinite(Number(el.value)) ? Number(el.value) : el.value);
      }
      if (name === "Type") {
        // fields nobody has touched follow the typical listing of the new species
        const base = (MODEL.baseline && MODEL.baseline[String(draft.input.Type)]) || {};
        MODEL.features.forEach((g) => { if (!draft.touched[g.name] && base[g.name] !== undefined) { draft.input[g.name] = base[g.name]; delete draft.text[g.name]; } });
        render();
        refocus('input[name="Type"]:checked');
        return;
      }
      refreshEstimate();
    },
    "calc": (el) => {
      const key = el.getAttribute("data-key");
      if (!(key in calc)) return;
      calc[key] = Number(el.value);
      const o = document.getElementById("o-" + key), out = document.getElementById("calc-out");
      if (o) o.textContent = SLIDERS[key](calc[key]);
      if (out) out.innerHTML = calcOut().s;
    },
    "buddy-name": (el) => { buddy.name = el.value; drawBuddy(); },
    "buddy-pet": (el) => { if (store.view(el.value)) { buddy.petId = el.value; drawBuddy(); } },
    "buddy-file": (el) => {
      const file = el.files && el.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { buddy.img = img; drawBuddy(); };
      img.onerror = () => { URL.revokeObjectURL(url); toast("That file could not be read as a picture."); };
      img.src = url;
    }
  };

  function onInput(e) {
    const el = e.target, key = el && el.getAttribute ? el.getAttribute("data-on") : null;
    if (!key || !inputs[key]) return;
    // radios, selects, checkboxes and files report once on "change"; text and sliders on "input"
    const once = el.type === "radio" || el.type === "checkbox" || el.type === "file" || el.tagName === "SELECT";
    if ((e.type === "change") !== once) return;
    inputs[key](el);
  }
  document.addEventListener("input", onInput);
  document.addEventListener("change", (e) => {
    onInput(e);
    // leaving the days box: tidy the number and redraw the price
    const el = e.target;
    if (el && el.getAttribute && el.getAttribute("data-on") === "days") render();
  });

  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "addform") { e.preventDefault(); submitDraft(); }
  });

  window.addEventListener("hashchange", () => onRoute());
  onRoute(true);
  // the one thing a first-time visitor has to find: the button that moves time
  const chip = document.getElementById("daychip");
  if (chip && store.state.day === 0 && !store.state.me.purchases.length) chip.classList.add("hello");
})();
