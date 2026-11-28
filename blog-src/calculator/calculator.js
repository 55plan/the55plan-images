/* The 55 Plan retirement calculator. Plain JavaScript, no libraries, no tracking.
   General information only. Not financial advice.
   Official figures checked 29 November 2026 (see the Sources list on the page). */
(function (root) {
  "use strict";

  // ---------- Official figures ----------
  var TBC = 2100000;            // ATO general transfer balance cap, 2026-27
  var PRES_AGE = 60;            // preservation age for anyone born from 1 July 1964 (ATO)
  var ANY_ACCESS_AGE = 65;      // super can be accessed at 65 regardless of work status (ATO)
  var PEN_AGE = 67;             // Age Pension age (Services Australia)
  var END_AGE = 95;             // the projection runs to this age (first person)
  var MIN_AGES = [0, 65, 75, 80, 85, 90, 95];             // ATO minimum pension drawdown factors
  var MIN_RATES = [0.04, 0.05, 0.06, 0.07, 0.09, 0.11, 0.14];
  // Services Australia / DSS, rates and limits from 20 September 2026
  var AP_SINGLE = { max: 1237.70, freeH: 333000, freeN: 600000, cutH: 745750, cutN: 1012750, taper: 3.0, incFree: 226, incTaper: 0.5, deemT: 66800 };
  var AP_COUPLE = { max: 933.00, freeH: 499000, freeN: 766000, cutH: 1121000, cutN: 1388000, taper: 1.5, incFree: 396, incTaper: 0.25, deemT: 110600 };
  var DEEM_LOW = 0.0175, DEEM_HIGH = 0.0375;

  // Example inputs (round, neutral numbers, not anyone's real figures)
  var DEFAULTS = {
    couple: 1, home: 1,
    age1: 50, age2: 50, retAge: 55,
    super1: 1000000, super2: 1000000, outside: 1000000,
    savings: 100000, spendMonth: 15000,
    retOut: 6.5, retSup: 7, inflation: 3, taxOut: 25, taxSuper: 15, taxContrib: 15,
    conc1: 20000, conc2: 20000, other: 50000
  };

  function minRate(age) {
    var r = MIN_RATES[0];
    for (var i = 0; i < MIN_AGES.length; i++) if (age >= MIN_AGES[i]) r = MIN_RATES[i];
    return r;
  }

  // state (percentages as entered, e.g. 6.5) -> model inputs (fractions)
  function toModel(s) {
    return {
      couple: !!s.couple, homeowner: !!s.home, age1: s.age1, age2: s.age2,
      super1: s.super1, super2: s.super2, outside: s.outside, savings: s.savings,
      spendMonth: s.spendMonth, retAge: Math.max(s.retAge, s.age1), other: s.other,
      inflation: s.inflation / 100, retOut: s.retOut / 100, retSup: s.retSup / 100,
      taxOut: s.taxOut / 100, taxSuper: s.taxSuper / 100, taxContrib: s.taxContrib / 100,
      conc1: s.conc1, conc2: s.conc2
    };
  }

  // Year-by-year engine. Same logic as the spreadsheet's Projection tab.
  // sc = { ra, inf, seq, r:[y1,y2,y3] }; n = number of years (default: to age 95).
  function project(inp, sc, n) {
    var N = n || Math.max(1, END_AGE - inp.age1 + 1);
    var c = inp.couple ? 1 : 0;
    var T = inp.couple ? AP_COUPLE : AP_SINGLE;
    var free = inp.homeowner ? T.freeH : T.freeN;
    var RA = sc.ra, INF = sc.inf, spendYr = inp.spendMonth * 12;
    var out = inp.outside, s1 = inp.super1, s2 = inp.super2 * c;
    var rows = [];
    for (var t = 0; t < N; t++) {
      var age1 = inp.age1 + t, age2 = inp.age2 + t;
      var ret = age1 >= RA, yrs = ret ? age1 - RA + 1 : 0;
      var unl1 = ((ret && age1 >= PRES_AGE) || age1 >= ANY_ACCESS_AGE) ? 1 : 0;
      var unl2 = (c === 1 && ((ret && age2 >= PRES_AGE) || age2 >= ANY_ACCESS_AGE)) ? 1 : 0;
      var bridge = ret && unl1 + unl2 === 0;
      var idx = Math.pow(1 + INF, t);
      var seq = sc.seq && yrs >= 1 && yrs <= 3;
      var rOut = seq ? sc.r[yrs - 1] : inp.retOut;
      var rSup = seq ? sc.r[yrs - 1] : inp.retSup;
      var spend = ret ? spendYr * idx : 0;
      var con1 = !ret ? inp.conc1 * (1 - inp.taxContrib) * idx : 0;
      var con2 = !ret ? inp.conc2 * (1 - inp.taxContrib) * idx * c : 0;
      var sav = !ret ? inp.savings * idx : 0;
      var apN = (age1 >= PEN_AGE ? 1 : 0) + ((c === 1 && age2 >= PEN_AGE) ? 1 : 0);
      var fin = out + s1 + s2;
      var assets = fin + inp.other * idx;
      var arate = Math.max(0, T.max * idx - (Math.max(0, assets - free * idx) / 1000) * T.taper);
      var inc = (Math.min(fin, T.deemT * idx) * DEEM_LOW + Math.max(0, fin - T.deemT * idx) * DEEM_HIGH) / 26;
      var irate = Math.max(0, T.max * idx - Math.max(0, inc - T.incFree * idx) * T.incTaper);
      var ap = apN * Math.min(arate, irate) * 26;
      var min1 = unl1 ? s1 * minRate(age1) : 0;
      var min2 = unl2 ? s2 * minRate(age2) : 0;
      var need = Math.max(0, spend - ap - min1 - min2);
      var dOut = Math.min(need, out);
      var need2 = need - dOut;
      var a1 = unl1 * (s1 - min1), a2 = unl2 * (s2 - min2), sum = a1 + a2;
      var x1 = sum <= 0 ? 0 : Math.min(a1, need2 * a1 / sum);
      var x2 = sum <= 0 ? 0 : Math.min(a2, need2 * a2 / sum);
      var short = Math.max(0, need2 - x1 - x2);
      var surplus = Math.max(0, ap + min1 + min2 - spend);
      var eOut = (out + (sav + surplus - dOut) / 2) * rOut * (1 - inp.taxOut);
      var outE = Math.max(0, out + sav + surplus - dOut + eOut);
      var tx1 = unl1 ? (s1 > 0 ? inp.taxSuper * Math.max(0, s1 - TBC) / s1 : 0) : inp.taxSuper;
      var e1 = (s1 + (con1 - min1 - x1) / 2) * rSup * (1 - tx1);
      var s1E = Math.max(0, s1 + con1 - min1 - x1 + e1);
      var tx2 = unl2 ? (s2 > 0 ? inp.taxSuper * Math.max(0, s2 - TBC) / s2 : 0) : inp.taxSuper;
      var e2 = (s2 + (con2 - min2 - x2) / 2) * rSup * (1 - tx2);
      var s2E = Math.max(0, s2 + con2 - min2 - x2 + e2);
      var d = idx * (1 + INF);
      rows.push({
        age1: age1, age2: age2, ret: ret, bridge: bridge, unl1: unl1, unl2: unl2, idx: idx, spend: spend,
        outS: out, s1S: s1, s2S: s2, ap: ap, apN: apN, assets: assets, arate: arate, irate: irate,
        min1: min1, min2: min2, dOut: dOut, eOut: eOut, short: short, outE: outE,
        totR: (outE + s1E + s2E) / d, outR: outE / d, supR: (s1E + s2E) / d, spendR: spend / idx
      });
      out = outE; s1 = s1E; s2 = s2E;
    }
    var shortRow = null, apRow = null, outRow = null, retRow = null, i;
    for (i = 0; i < rows.length; i++) {
      if (!shortRow && rows[i].short > 1) shortRow = rows[i];
      if (!apRow && rows[i].ap > 0) apRow = rows[i];
      if (!outRow && rows[i].ret && rows[i].outE < 1) outRow = rows[i];
      if (!retRow && rows[i].age1 === RA) retRow = rows[i];
    }
    if (!retRow) retRow = rows[0];
    var apTot = 0, shortYrs = 0;
    for (i = 0; i < rows.length; i++) { apTot += rows[i].ap / rows[i].idx; if (rows[i].short > 1) shortYrs++; }
    return {
      rows: rows, runsOut: !!shortRow, lastAge: shortRow ? shortRow.age1 - 1 : rows[N - 1].age1,
      shortAge: shortRow ? shortRow.age1 : null, maxAge: rows[N - 1].age1,
      atRet: (retRow.outS + retRow.s1S + retRow.s2S) / retRow.idx,
      outRun: outRow ? outRow.age1 : null, apAge: apRow ? apRow.age1 : null,
      apTot: apTot, shortYrs: shortYrs, endR: rows[N - 1].totR
    };
  }

  function scenarios(inp) {
    var ra = inp.retAge, inf = inp.inflation;
    return [
      { key: "base", name: "Base case", ra: ra, inf: inf, seq: false, r: [0, 0, 0] },
      { key: "bad", name: "Bad early returns", ra: ra, inf: inf, seq: true, r: [-0.15, -0.05, 0.02] },
      { key: "infl", name: "Higher inflation", ra: ra, inf: inf + 0.02, seq: false, r: [0, 0, 0] },
      { key: "later1", name: "Retire at " + (ra + 1), ra: ra + 1, inf: inf, seq: false, r: [0, 0, 0] },
      { key: "later2", name: "Retire at " + (ra + 2), ra: ra + 2, inf: inf, seq: false, r: [0, 0, 0] }
    ];
  }

  var Plan55 = {
    project: project, toModel: toModel, scenarios: scenarios, DEFAULTS: DEFAULTS,
    consts: { TBC: TBC, PRES_AGE: PRES_AGE, PEN_AGE: PEN_AGE, END_AGE: END_AGE, AP_SINGLE: AP_SINGLE, AP_COUPLE: AP_COUPLE, DEEM_LOW: DEEM_LOW, DEEM_HIGH: DEEM_HIGH }
  };
  root.Plan55 = Plan55;
  if (typeof module !== "undefined" && module.exports) module.exports = Plan55;
  if (typeof document === "undefined") return;

  // ====================== UI ======================
  var FIELDS = [
    { k: "age1", label: "Your age", min: 18, max: 80, smin: 30, smax: 65, step: 1, fmt: "n" },
    { k: "age2", label: "Partner's age", min: 18, max: 80, smin: 30, smax: 65, step: 1, fmt: "n", couple: true },
    { k: "retAge", label: "Retire at age (your age)", min: 40, max: 75, smin: 45, smax: 70, step: 1, fmt: "n" },
    { k: "super1", label: "Your super balance", min: 0, max: 20000000, smin: 0, smax: 3000000, step: 25000, fmt: "$" },
    { k: "super2", label: "Partner's super balance", min: 0, max: 20000000, smin: 0, smax: 3000000, step: 25000, fmt: "$", couple: true },
    { k: "outside", label: "Savings outside super (shares, ETFs, cash)", min: 0, max: 30000000, smin: 0, smax: 4000000, step: 25000, fmt: "$" },
    { k: "savings", label: "Extra saved outside super each year until you retire", min: 0, max: 2000000, smin: 0, smax: 300000, step: 5000, fmt: "$" },
    { k: "spendMonth", label: "Spending per month in retirement (today's dollars)", min: 0, max: 200000, smin: 3000, smax: 30000, step: 250, fmt: "$" }
  ];
  var ADV = [
    { k: "retOut", label: "Return on savings outside super, after fees (% a year)", min: 0, max: 15, smin: 2, smax: 10, step: 0.25, fmt: "%" },
    { k: "retSup", label: "Return on super, after fees (% a year)", min: 0, max: 15, smin: 2, smax: 10, step: 0.25, fmt: "%" },
    { k: "inflation", label: "Inflation (% a year)", min: 0, max: 12, smin: 1, smax: 6, step: 0.25, fmt: "%" },
    { k: "taxOut", label: "Tax rate on earnings outside super (%)", min: 0, max: 47, smin: 0, smax: 47, step: 1, fmt: "%" },
    { k: "taxSuper", label: "Tax rate on super earnings before pension phase (%)", min: 0, max: 30, smin: 0, smax: 30, step: 1, fmt: "%" },
    { k: "taxContrib", label: "Tax on before-tax super contributions (%)", min: 0, max: 30, smin: 0, smax: 30, step: 1, fmt: "%" },
    { k: "conc1", label: "Your before-tax super contributions per year, until you retire", min: 0, max: 500000, smin: 0, smax: 60000, step: 1000, fmt: "$" },
    { k: "conc2", label: "Partner's before-tax super contributions per year, until you retire", min: 0, max: 500000, smin: 0, smax: 60000, step: 1000, fmt: "$", couple: true },
    { k: "other", label: "Other assets counted by the Age Pension (car, contents; not your home)", min: 0, max: 5000000, smin: 0, smax: 300000, step: 5000, fmt: "$" }
  ];
  var ALL = FIELDS.concat(ADV);
  var KEYS = ALL.map(function (f) { return f.k; }).concat(["couple", "home"]);
  var LS_KEY = "the55plan.calculator.v1";
  var state = {};
  var remember = false;
  var scenView = "bad";
  var hoverIdx = -1;
  var last = null;

  function $(id) { return document.getElementById(id); }
  function clone(o) { var r = {}; for (var k in o) r[k] = o[k]; return r; }
  function aud(v) { return "$" + Math.round(v).toLocaleString("en-AU"); }
  function money(v) {
    var a = Math.abs(v), s = v < 0 ? "-" : "";
    if (a >= 1e6) return s + "$" + (a / 1e6).toFixed(2).replace(/0$/, "").replace(/\.0$/, "") + "m";
    if (a >= 1e4) return s + "$" + Math.round(a / 1e3) + "k";
    return s + "$" + Math.round(a).toLocaleString("en-AU");
  }
  function pctTxt(v) { return (Math.round(v * 100) / 100) + "%"; }
  function show(f, v) { return f.fmt === "$" ? aud(v) : f.fmt === "%" ? pctTxt(v) : String(v); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // ---- persistence (URL params win over saved values)
  function loadState() {
    state = clone(DEFAULTS);
    var saved = null;
    try { saved = JSON.parse(root.localStorage.getItem(LS_KEY) || "null"); } catch (e) { saved = null; }
    if (saved && typeof saved === "object") { remember = true; applyObj(saved); }
    var q = new URLSearchParams(root.location.search), obj = {}, any = false;
    KEYS.forEach(function (k) { if (q.has(k)) { obj[k] = q.get(k); any = true; } });
    if (any) applyObj(obj);
  }
  function applyObj(o) {
    ALL.forEach(function (f) {
      if (o[f.k] === undefined || o[f.k] === null || o[f.k] === "") return;
      var v = Number(o[f.k]);
      if (isFinite(v)) state[f.k] = clamp(v, f.min, f.max);
    });
    if (o.couple !== undefined) state.couple = Number(o.couple) === 0 ? 0 : 1;
    if (o.home !== undefined) state.home = Number(o.home) === 0 ? 0 : 1;
  }
  function persist() {
    try {
      if (remember) root.localStorage.setItem(LS_KEY, JSON.stringify(state));
      else root.localStorage.removeItem(LS_KEY);
    } catch (e) { /* storage blocked: ignore */ }
  }
  function shareUrl() {
    var q = new URLSearchParams();
    KEYS.forEach(function (k) { if (state[k] !== DEFAULTS[k]) q.set(k, String(state[k])); });
    var base = root.location.origin + root.location.pathname;
    var s = q.toString();
    return s ? base + "?" + s : base;
  }

  // ---- build controls
  function buildField(f, host) {
    var wrap = document.createElement("div");
    wrap.className = "calc-field";
    wrap.id = "wrap-" + f.k;
    var step = String(f.step);
    wrap.innerHTML =
      '<label class="calc-label" for="n-' + f.k + '">' + esc(f.label) + ' <strong class="calc-val" id="v-' + f.k + '"></strong></label>' +
      '<div class="calc-ctl"><input class="calc-range" type="range" id="r-' + f.k + '" min="' + f.smin + '" max="' + f.smax + '" step="' + step + '" aria-label="' + esc(f.label) + ' slider">' +
      '<span class="calc-num">' + (f.fmt === "$" ? '<span class="calc-pre" aria-hidden="true">$</span>' : "") +
      '<input type="number" inputmode="decimal" id="n-' + f.k + '" min="' + f.min + '" max="' + f.max + '" step="' + step + '">' +
      (f.fmt === "%" ? '<span class="calc-suf" aria-hidden="true">%</span>' : "") + "</span></div>";
    host.appendChild(wrap);
    var r = wrap.querySelector("input[type=range]"), n = wrap.querySelector("input[type=number]");
    r.addEventListener("input", function () { state[f.k] = Number(r.value); n.value = state[f.k]; changed(); });
    n.addEventListener("input", function () {
      var v = parseFloat(n.value);
      if (!isFinite(v)) return;
      state[f.k] = clamp(v, f.min, f.max); r.value = state[f.k]; changed();
    });
    n.addEventListener("change", function () { n.value = state[f.k]; });
  }
  function syncControls() {
    ALL.forEach(function (f) {
      var r = $("r-" + f.k), n = $("n-" + f.k);
      if (r) r.value = state[f.k];
      if (n && document.activeElement !== n) n.value = state[f.k];
      var w = $("wrap-" + f.k);
      if (w && f.couple) w.hidden = !state.couple;
    });
    $("hh-couple").checked = !!state.couple; $("hh-single").checked = !state.couple;
    $("home").checked = !!state.home;
    $("remember").checked = remember;
  }

  var raf = 0;
  function changed() {
    persist();
    if (raf) return;
    raf = root.requestAnimationFrame(function () { raf = 0; render(); });
  }

  // ---- chart
  function niceStep(max) {
    var raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  function axisFmt(v) { return v >= 1e6 ? "$" + (v / 1e6).toFixed(1).replace(/\.0$/, "") + "m" : v >= 1e3 ? "$" + Math.round(v / 1e3) + "k" : "$" + Math.round(v); }

  function drawChart(host, readout, cfg) {
    // cfg: { ages[], series[{name,color,values[],dash,w}], marks[{idx,label}] , desc }
    var W = Math.max(280, host.clientWidth || 320), H = W < 480 ? 250 : 300;
    var pl = 46, pr = 10, pt = 14, pb = 28;
    var n = cfg.ages.length, mx = 1, i, s;
    cfg.series.forEach(function (se) { se.values.forEach(function (v) { if (v > mx) mx = v; }); });
    var step = niceStep(mx), top = Math.ceil(mx / step) * step;
    var X = function (ix) { return pl + (W - pl - pr) * (n <= 1 ? 0 : ix / (n - 1)); };
    var Y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var out = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(cfg.desc) + '" tabindex="0">';
    for (var v = 0; v <= top + 1; v += step) {
      out += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="gl"/>' +
             '<text x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end" class="tk">' + axisFmt(v) + "</text>";
    }
    var every = W < 480 ? 10 : 5;
    for (i = 0; i < n; i++) {
      if (cfg.ages[i] % every === 0) {
        out += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle" class="tk">' + cfg.ages[i] + "</text>";
      }
    }
    (cfg.marks || []).forEach(function (m) {
      if (m.idx < 0) return;
      var x = X(m.idx), anchor = x > W - 90 ? "end" : "start", tx = anchor === "end" ? x - 4 : x + 4;
      out += '<line x1="' + x + '" x2="' + x + '" y1="' + pt + '" y2="' + (H - pb) + '" class="mk"/>' +
             '<text x="' + tx + '" y="' + (pt + 10 + (m.row || 0) * 13) + '" text-anchor="' + anchor + '" class="mt">' + esc(m.label) + "</text>";
    });
    for (s = 0; s < cfg.series.length; s++) {
      var se = cfg.series[s], d = "";
      for (i = 0; i < n; i++) d += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(se.values[i]).toFixed(1);
      out += '<path d="' + d + '" fill="none" stroke="' + se.color + '" stroke-width="' + (se.w || 2.5) + '"' + (se.dash ? ' stroke-dasharray="' + se.dash + '"' : "") + ' stroke-linejoin="round"/>';
    }
    out += '<line id="cross-' + host.id + '" x1="0" x2="0" y1="' + pt + '" y2="' + (H - pb) + '" class="cr" visibility="hidden"/></svg>';
    host.innerHTML = out;
    var svg = host.firstChild, cross = svg.querySelector(".cr");
    function setIdx(ix) {
      ix = clamp(ix, 0, n - 1);
      cross.setAttribute("x1", X(ix)); cross.setAttribute("x2", X(ix)); cross.setAttribute("visibility", "visible");
      var t = "Age " + cfg.ages[ix] + ": ";
      t += cfg.series.map(function (se) { return se.name + " " + money(se.values[ix]); }).join(" · ");
      readout.textContent = t;
    }
    function fromEvent(e) {
      var rc = svg.getBoundingClientRect(), x = (e.clientX - rc.left) * (W / rc.width);
      return Math.round((x - pl) / (W - pl - pr) * (n - 1));
    }
    svg.addEventListener("pointermove", function (e) { hoverIdx = fromEvent(e); setIdx(hoverIdx); });
    svg.addEventListener("pointerdown", function (e) { hoverIdx = fromEvent(e); setIdx(hoverIdx); });
    svg.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        hoverIdx = clamp((hoverIdx < 0 ? 0 : hoverIdx) + (e.key === "ArrowRight" ? 1 : -1), 0, n - 1);
        setIdx(hoverIdx);
      }
    });
    if (hoverIdx >= 0 && hoverIdx < n) setIdx(hoverIdx);
    else readout.textContent = "Tap or hover the chart to read values by age. Today's dollars.";
  }

  // ---- render
  function td(t, cls) { return "<td" + (cls ? ' class="' + cls + '"' : "") + ">" + t + "</td>"; }
  function render() {
    var inp = toModel(state), sc = scenarios(inp);
    var res = sc.map(function (s) { return project(inp, s); });
    last = { inp: inp, sc: sc, res: res };
    var base = res[0], rows = base.rows;
    var spendTxt = aud(inp.spendMonth);

    // headline
    var good = !base.runsOut;
    $("ans-badge").textContent = good ? "On track in this example" : "Runs short in this example";
    $("ans-badge").className = "calc-badge " + (good ? "ok" : "warn");
    $("ans-big").textContent = good ? "Funded to age " + base.maxAge : "Your money lasts to age " + base.lastAge;
    $("ans-sub").textContent = good
      ? "Spending " + spendTxt + " a month from age " + inp.retAge + ", about " + money(base.endR) + " is left at " + base.maxAge + " (today's dollars)."
      : "Spending " + spendTxt + " a month from age " + inp.retAge + " falls short from age " + base.shortAge + ". Try spending less, saving more or retiring later.";
    var bad = res[1], inf = res[2];
    $("ans-stress").textContent = "Stress tests: " + (bad.runsOut ? "bad early returns run short at " + bad.shortAge : "bad early returns still funded to " + bad.maxAge) +
      "; " + (inf.runsOut ? "higher inflation runs short at " + inf.shortAge : "higher inflation still funded to " + inf.maxAge) + ".";

    // cards
    var bridgeRows = rows.filter(function (r) { return r.bridge; });
    var retRow = rows.filter(function (r) { return r.age1 === inp.retAge; })[0];
    var outAtRet = retRow ? retRow.outS / retRow.idx : 0;
    var bridgeNeed = bridgeRows.reduce(function (s, r) { return s + r.spendR; }, 0);
    var bridgeOk = bridgeRows.every(function (r) { return r.short <= 1; });
    var bridgeLeft = bridgeRows.length ? bridgeRows[bridgeRows.length - 1].outR : outAtRet;
    var bridgeEnd = bridgeRows.length ? bridgeRows[bridgeRows.length - 1].age1 + 1 : inp.retAge;
    $("card-bridge-h").textContent = bridgeRows.length ? "Bridge " + inp.retAge + "–" + bridgeEnd : "Bridge to super";
    $("card-bridge-s").textContent = !bridgeRows.length ? "Not needed" : bridgeOk ? "Covered" : "Short";
    $("card-bridge-s").className = "calc-pill " + (!bridgeRows.length ? "" : bridgeOk ? "ok" : "warn");
    $("card-bridge-t").textContent = bridgeRows.length
      ? bridgeRows.length + " years of spending, " + money(bridgeNeed) + " in today's dollars, come from money outside super. You start with " + money(outAtRet) + " and have " + money(bridgeLeft) + " left when super opens."
      : "Super is open to you as soon as you stop work, so there's no bridge in this example.";

    var apRow = base.apAge !== null ? rows.filter(function (r) { return r.age1 === base.apAge; })[0] : null;
    var T = inp.couple ? AP_COUPLE : AP_SINGLE;
    $("card-ap-h").textContent = base.apAge !== null ? "Age Pension from " + base.apAge : "Age Pension";
    $("card-ap-s").textContent = base.apAge !== null ? "Estimated" : "None expected";
    $("card-ap-s").className = "calc-pill " + (base.apAge !== null ? "ok" : "");
    $("card-ap-t").textContent = base.apAge !== null && apRow
      ? "Estimated from the assets and income tests: about " + money(apRow.ap / apRow.idx) + " in the first year, " + money(base.apTot) + " over the plan (today's dollars)."
      : "In this example your assets stay above the " + money(inp.homeowner ? T.cutH : T.cutN) + " part-pension cut-off at Age Pension age, so none is estimated.";

    var p1 = rows.filter(function (r) { return r.unl1 === 1; })[0];
    var p2 = inp.couple ? rows.filter(function (r) { return r.unl2 === 1; })[0] : null;
    var unlockAge = p1 ? p1.age1 : PRES_AGE;
    var superAtUnlock = p1 ? (p1.s1S + p1.s2S) / p1.idx : 0;
    var overCap = (p1 && p1.s1S > TBC) || (p2 && p2.s2S > TBC);
    $("card-su-h").textContent = "Super unlocks at " + unlockAge;
    $("card-su-s").textContent = overCap ? "Over $2.1m cap" : "Within cap";
    $("card-su-s").className = "calc-pill " + (overCap ? "warn" : "");
    $("card-su-t").textContent = "Preservation age is " + PRES_AGE + " for anyone born from 1 July 1964, and you must have retired. About " + money(superAtUnlock) + " in super then (today's dollars).";

    // chart
    var ages = rows.map(function (r) { return r.age1; });
    var marks = [];
    var ri = ages.indexOf(inp.retAge);
    if (ri > 0) marks.push({ idx: ri, label: "Retire " + inp.retAge });
    if (base.shortAge !== null) marks.push({ idx: ages.indexOf(base.shortAge), label: "Runs short " + base.shortAge, row: 1 });
    drawChart($("chart-main"), $("readout-main"), {
      ages: ages, marks: marks,
      desc: "Wealth by age in today's dollars. " + (good ? "Funded to " + base.maxAge + "." : "Runs short at " + base.shortAge + "."),
      series: [
        { name: "Total", color: "#015557", values: rows.map(function (r) { return r.totR; }), w: 3 },
        { name: "Outside super", color: "#E08A12", values: rows.map(function (r) { return r.outR; }) },
        { name: "Super", color: "#4E79B5", values: rows.map(function (r) { return r.supR; }) }
      ]
    });

    // year-by-year data
    $("tbl-years").innerHTML = rows.map(function (r) {
      return "<tr>" + td(r.age1) + td(money(r.totR)) + td(money(r.outR)) + td(money(r.supR)) + td(r.ret ? money(r.spendR) : "Working") + td(r.ap > 0 ? money(r.ap / r.idx) : "–") + "</tr>";
    }).join("");

    // stress tests
    $("tbl-stress").innerHTML = res.map(function (r, i) {
      var v = r.runsOut ? '<span class="bad">Runs short at ' + r.shortAge + "</span>" : '<span class="good">Funded to ' + r.maxAge + "</span>";
      function at(a) { var x = r.rows.filter(function (q) { return q.age1 === a; })[0]; return x ? money(x.totR) : "–"; }
      return "<tr>" + td(esc(sc[i].name)) + td(v) + td(at(75)) + td(at(85)) + td(r.apAge !== null ? "From " + r.apAge : "None") + "</tr>";
    }).join("");
    ["later1", "later2"].forEach(function (k, i) { $("lbl-" + k).textContent = "Retire at " + (inp.retAge + 1 + i); });
    var idxMap = { bad: 1, infl: 2, later1: 3, later2: 4 }, ch = res[idxMap[scenView]];
    drawChart($("chart-scen"), $("readout-scen"), {
      ages: ages, marks: [],
      desc: "Total wealth by age under the scenario " + sc[idxMap[scenView]].name + " compared with the base case, today's dollars.",
      series: [
        { name: "Base case", color: "#8a9a9a", values: rows.map(function (r) { return r.totR; }), dash: "5 4", w: 2 },
        { name: sc[idxMap[scenView]].name, color: "#015557", values: ch.rows.map(function (r) { return r.totR; }), w: 3 }
      ]
    });

    // bridge table
    if (bridgeRows.length) {
      $("bridge-wrap").hidden = false; $("bridge-none").hidden = true;
      $("tbl-bridge").innerHTML = bridgeRows.map(function (r) {
        return "<tr>" + td(r.age1) + td(money(r.outS / r.idx)) + td("+" + money(r.eOut / r.idx)) +
          td(money(r.dOut / r.idx) + (r.short > 1 ? ' <span class="bad">(short ' + money(r.short / r.idx) + ")</span>" : "")) + td(money(r.outR)) + "</tr>";
      }).join("");
    } else { $("bridge-wrap").hidden = true; $("bridge-none").hidden = false; }

    // age pension
    var apAges = [67, 70, 75, 80, 85, 90, 95].filter(function (a) { return a >= inp.age1 && a <= base.maxAge; });
    $("tbl-ap").innerHTML = apAges.map(function (a) {
      var r = rows.filter(function (q) { return q.age1 === a; })[0];
      return "<tr>" + td(a) + td(money(r.assets / r.idx)) + td(r.apN > 0 ? aud(Math.min(r.arate, r.irate) / r.idx) : "Not yet eligible") + td(money(r.ap / r.idx)) + "</tr>";
    }).join("");
    $("ap-facts").innerHTML =
      "<li>Maximum rate: " + aud(T.max) + " per person per fortnight (" + (inp.couple ? "couple, each" : "single") + "), including supplements.</li>" +
      "<li>Full pension if assets are under " + aud(inp.homeowner ? T.freeH : T.freeN) + "; part pension stops at " + aud(inp.homeowner ? T.cutH : T.cutN) + ".</li>" +
      "<li>Deeming: 1.75% on the first " + aud(T.deemT) + " of financial assets, 3.75% above.</li>" +
      "<li>Income free area: " + aud(T.incFree) + " a fortnight.</li>";

    // super drawdown
    var sd = [];
    if (p1) sd.push("<tr>" + td(inp.couple ? "You" : "Your super") + td("Age " + p1.age1) + td(money(p1.s1S / p1.idx)) + td(money(p1.min1 / p1.idx)) + "</tr>");
    if (p2) sd.push("<tr>" + td("Partner") + td("Age " + p2.age2) + td(money(p2.s2S / p2.idx)) + td(money(p2.min2 / p2.idx)) + "</tr>");
    $("tbl-sd").innerHTML = sd.join("");
    $("sd-note").textContent = (overCap
      ? "At least one balance is over the $2.1m transfer balance cap, so the model treats the excess as taxed at 15%. "
      : "Each balance fits under the $2.1m transfer balance cap, so pension-phase earnings are treated as tax-free. ") +
      "Minimum drawdowns are 4% a year under 65, rising to 14% from 95.";

    ALL.forEach(function (f) { var v = $("v-" + f.k); if (v) v.textContent = "· " + show(f, state[f.k]); });
    var isEx = KEYS.every(function (k) { return state[k] === DEFAULTS[k]; });
    $("ans-example").textContent = isEx
      ? "Example inputs, not a recommendation. These are made-up round figures for a couple, both aged 50, who own their home. Replace them with your own."
      : "Based on the numbers you entered below. Results are estimates, not a recommendation.";
    $("rec-note").hidden = !(state.retAge < state.age1);
    $("share-out").value = shareUrl();
  }

  function init() {
    loadState();
    buildAll();
    syncControls();
    render();
    var tm = 0;
    root.addEventListener("resize", function () { clearTimeout(tm); tm = setTimeout(render, 120); });
  }
  function buildAll() {
    FIELDS.forEach(function (f) { buildField(f, $("fields-basic")); });
    ADV.forEach(function (f) { buildField(f, $("fields-adv")); });
    $("hh-couple").addEventListener("change", function () { state.couple = 1; syncControls(); changed(); });
    $("hh-single").addEventListener("change", function () { state.couple = 0; syncControls(); changed(); });
    $("home").addEventListener("change", function () { state.home = $("home").checked ? 1 : 0; changed(); });
    $("remember").addEventListener("change", function () { remember = $("remember").checked; persist(); });
    $("reset").addEventListener("click", function () { state = clone(DEFAULTS); hoverIdx = -1; syncControls(); persist(); render(); });
    $("share").addEventListener("click", function () {
      var u = shareUrl(), out = $("share-out"); out.value = u;
      var done = function () { $("share-msg").textContent = "Link copied. It holds only the numbers above, no personal details."; };
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(u).then(done, function () { out.select(); $("share-msg").textContent = "Copy the link from the box."; });
      } else { out.select(); $("share-msg").textContent = "Copy the link from the box."; }
    });
    ["bad", "infl", "later1", "later2"].forEach(function (k) {
      $("sv-" + k).addEventListener("change", function () { if ($("sv-" + k).checked) { scenView = k; hoverIdx = -1; render(); } });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : globalThis);
