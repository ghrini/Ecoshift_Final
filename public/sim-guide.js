// EcoShift guided tutorial for the simulator (Shaurya's EcoShift simulator in ./deepdive).
// Order on the site: the farm questionnaire, then this guide, then the simulation.
// The guide opens by itself when the farmer finishes the questionnaire, once per visit,
// and also from the "How To Use This Page" button in the simulator's top bar.
// It walks through every part of the simulator, one at a time, in plain language (11 steps):
//  your farm and language, Run, importing your real field outlines (the Import Field button in the Simulation panel), the Weather /
//  Crops / Prices & Costs settings bar, the field picture and Play bar, the three views (Simulation, Farm Map with "Use my own photo",
//  Field Conditions), the results and season strip, Print Or Save Plan, the chat, the Next 30 Days panel, and the
//  Make A Box Bigger button.
//
// Built for farmers who are older or have a disability:
//  - large text and large buttons, high contrast
//  - works with the keyboard alone (Enter or Right arrow = next, Left arrow = back, Escape = stop)
//  - works with screen readers (it is announced as a dialog and each step is read out)
//  - optional "Read aloud" using the browser's own voice
//
// The guide only points at things; it never presses a button or changes the page. Parts that sit behind a tab
// (the Farm Map and the live conditions) are explained while the tab button itself is highlighted, because opening
// those views starts slow server work (aerial photos, satellite checks). The same goes for Next 30 Days: it stays folded and its
// title line is highlighted, because opening it fetches the forecast. The settings panels and the import panel are only opened to be
// shown (a step's open() hook) and are closed again when the step changes. A step marked "optional" is left out
// when its part is not on the page (for example the language picker when the page is opened as a file).
// Text is set in English; the simulator's language module (src/i18n.js) translates whatever text appears on the
// page, so this guide is shown in the farmer's language too.
//
// The site's app.js adds this script to the simulator page, so the simulator's own file stays unchanged.
(function () {
  "use strict";
  if (window.__fieldshiftGuide) return;
  window.__fieldshiftGuide = true;

  var SPEAK_KEY = "fieldshift.guideSpeak";

  // Every word the guide shows, in English. The language picker translates it with the rest of the page.
  var L = {
    introTitle: "How To Use EcoShift",
    introText: "Try a crop plan on your farm using real past weather. This guide shows where to start and where to find more.",
    start: "Start The Guide",
    skip: "Skip The Guide",
    next: "Next",
    back: "Back",
    done: "Finish",
    stop: "Stop Guide",
    readAloud: "Read Aloud",
    readAloudOn: "Reading aloud is on",
    stepOf: "Step {n} of {total}",
    launch: "How To Use This Page",
    keys: "Keyboard: Enter for next, Left arrow for back, Escape to stop.",
    farmT: "Your Farm",
    farm: "Press Change to review the farm and fields you entered. You can edit an answer from the review.",
    viewT: "Watch The Season",
    view: "Your fields are coloured by crop. Open Fields to select a field or change how many you have. Open Play The Season to play, change speed, or move to a different week.",
    settingsT: "Change A Setting",
    settings: "Open Change Settings. Pick Weather, Crops, or Prices & Costs. Each section has More Options and a Reset button.",
    runT: "Run The Simulation",
    run: "Press Run Simulation after you change something. A dot on the button means your changes are waiting to run.",
    resultsT: "Read Your Results",
    results: "Start with the first sentence. It compares your current plan on the selected field with another plan we tried. Below it are the whole farm and the harvest bars for each field. Open See Details for counts of bad years, every past season, sources and model limits, plus costs and insurance for Iowa counties. Under More, choose Expand Results And Chat for more room to read.",
    printT: "Print Or Save Plan",
    print: "Press Print Or Save Plan, under the first sentence or under More, for a one-page copy to take to your adviser or landlord. Choose Save As PDF in the print window to keep it.",
    chatT: "Ask In Your Own Words",
    chat: "Open Chat next to Results. Type a question like What if 2012 happens again? and press Send. Your conversation stays here when you switch back to Results.",
    tabsT: "See More Of Your Farm",
    tabs: "Farm Map shows an illustrated map of the farm and, where it can be drawn, the photo behind it. Some versions of the site let you add your own photo there. Field Conditions shows recent weather and warnings, with crop health for corn and soybeans.",
    moreT: "Import A Field Or Change Language",
    more: "Open More to choose a language or import a field file from farm software. The import panel has Iowa and California samples, supported file types, and a reset after import. This guide is also under More.",
    outlookT: "The Next 30 Days",
    outlook: "Open Next 30 Days for weather and warnings. Its details include a daily chart, a day-by-day table, the harvest estimate and sources.",
    endTitle: "You Are Ready",
    endText: "Try a setting, run it and look at the results. Use this tool to compare plans using past weather. For planting decisions, check what you find with a local adviser."
  };

  var STEPS = [
    { t: "farmT", x: "farm", target: "#fs-farm-btn" },
    { t: "viewT", x: "view", target: "#fs-view .fv-playback > summary", open: showSeason },
    { t: "settingsT", x: "settings", target: "#fs-settings-toggle" },
    { t: "runT", x: "run", target: "#fs-run" },
    { t: "resultsT", x: "results", target: "#fs-analysis .fs-cmp-line, #fs-analysis .fs-sum-line", open: showResults },
    { t: "printT", x: "print", target: "#fs-analysis .fs-print-link", open: showResults },
    { t: "chatT", x: "chat", target: "#fs-chat-tab" },
    { t: "tabsT", x: "tabs", target: ".fs-fm-tabs" },
    { t: "moreT", x: "more", target: "#fs-more-menu > summary" },
    { t: "outlookT", x: "outlook", target: "#fs-ol-toggle" },
    { t: "endTitle", x: "endText", target: null }
  ];

  function showSeason() {
    var active = document.querySelector('.fs-fm-tabs [aria-pressed="true"]');
    var season = document.querySelector('.fs-fm-tabs [data-t="sim"]');
    if (!season || active === season) return;
    season.click();
    return active ? function () { active.click(); } : null;
  }

  function showResults() {
    var active = document.querySelector('.fs-side-tabs [aria-selected="true"]');
    var results = document.getElementById("fs-results-tab");
    if (!results || active === results) return;
    results.click();
    return active ? function () { active.click(); } : null;
  }

  var closer = null, index = -1, open = false, timer = 0;
  function closeOpened() { var close = closer; closer = null; if (close) close(); }

  var els = {};
  var canSpeak = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: the guide still works */ } }
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function build() {
    if (els.panel) return;
    els.shade = el("div", "fsg-shade");            // full dim behind the intro and the last step
    els.ring = el("div", "fsg-ring");              // highlight around the part being explained
    els.ring.setAttribute("aria-hidden", "true");
    els.shade.setAttribute("aria-hidden", "true");

    els.panel = el("div", "fsg-panel");
    els.panel.setAttribute("role", "dialog");
    els.panel.setAttribute("aria-labelledby", "fsgTitle");
    els.panel.setAttribute("aria-describedby", "fsgText");

    els.count = el("p", "fsg-count");
    els.title = el("h2", "fsg-title");
    els.title.id = "fsgTitle";
    els.title.tabIndex = -1;
    els.text = el("p", "fsg-text");
    els.text.id = "fsgText";
    els.keys = el("p", "fsg-keys");

    els.close = el("button", "fsg-close", L.stop);
    els.close.type = "button";
    els.close.addEventListener("click", function () { finish(); });

    var row = el("div", "fsg-row");
    els.back = el("button", "fsg-btn");
    els.back.type = "button";
    // On the intro this button reads "Skip the guide"; on later steps it goes back one step.
    els.back.addEventListener("click", function () { index === -1 ? finish() : go(index - 1); });
    els.next = el("button", "fsg-btn fsg-primary");
    els.next.type = "button";
    els.next.addEventListener("click", function () { index >= STEPS.length - 1 ? finish() : go(index + 1); });
    els.speak = el("button", "fsg-btn fsg-speak");
    els.speak.type = "button";
    els.speak.addEventListener("click", toggleSpeak);
    row.appendChild(els.back);
    row.appendChild(els.next);
    if (canSpeak) row.appendChild(els.speak);

    els.panel.appendChild(els.close);
    els.panel.appendChild(els.count);
    els.panel.appendChild(els.title);
    els.panel.appendChild(els.text);
    els.panel.appendChild(row);
    els.panel.appendChild(els.keys);
    els.panel.addEventListener("keydown", onKey);

    // The button that opens the guide again. It is put in the simulator's top bar by check().
    els.launch = el("button", "fsg-launch", L.launch);
    els.launch.type = "button";
    els.launch.hidden = true;
    els.launch.addEventListener("click", function () { start(); });

    document.body.appendChild(els.shade);
    document.body.appendChild(els.ring);
    document.body.appendChild(els.panel);
    els.shade.hidden = els.ring.hidden = els.panel.hidden = true;
  }

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(); return; }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); index >= STEPS.length - 1 ? finish() : go(index + 1); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); if (index < STEPS.length - 1) go(index + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); if (index > -1) go(index - 1); }
    // Keep the Tab key inside the guide while it is open, so keyboard users are not lost behind it.
    if (e.key === "Tab") {
      var f = Array.prototype.filter.call(els.panel.querySelectorAll("button"), function (b) { return !b.hidden && !b.disabled; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === els.title)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  function speaking() { return canSpeak && store.get(SPEAK_KEY) === "1"; }

  function say(text) {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    if (!speaking()) return;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = document.documentElement.lang || "en"; // the page's language, set by the language picker
    u.rate = 0.9; // a little slower than normal speech
    window.speechSynthesis.speak(u);
  }

  function toggleSpeak() {
    store.set(SPEAK_KEY, speaking() ? "0" : "1");
    paintSpeak();
    if (speaking()) say(els.title.textContent + ". " + els.text.textContent);
    else if (canSpeak) window.speechSynthesis.cancel();
  }

  function paintSpeak() {
    els.speak.textContent = speaking() ? L.readAloudOn : L.readAloud;
    els.speak.setAttribute("aria-pressed", String(speaking()));
  }

  // The box (in screen coordinates) around the part this step explains.
  function targetBox() {
    var s = STEPS[index];
    if (!s || !s.target) return null;
    var list = document.querySelectorAll(s.target), box = null;
    for (var i = 0; i < list.length; i++) {
      var b = list[i].getBoundingClientRect();
      if (!list[i].getClientRects().length || (b.width === 0 && b.height === 0)) continue;
      box = box ? { top: Math.min(box.top, b.top), left: Math.min(box.left, b.left), right: Math.max(box.right, b.right), bottom: Math.max(box.bottom, b.bottom) }
                : { top: b.top, left: b.left, right: b.right, bottom: b.bottom };
      if (s.target.indexOf(",") < 0) break; // a single part: the first one on screen
    }
    return box;
  }

  // Keep the highlight on the part being explained, even when the page scrolls or redraws,
  // and move the guide box aside when it would sit on top of that part.
  function place() {
    if (!open) return;
    var r = targetBox(), pad = 8;
    els.panel.classList.remove("fsg-left", "fsg-right", "fsg-top", "fsg-under");
    els.panel.style.top = els.panel.style.maxHeight = "";
    if (!r) { els.ring.hidden = true; els.shade.hidden = false; return; }
    els.shade.hidden = true;
    els.ring.hidden = false;
    els.ring.style.top = (r.top + window.scrollY - pad) + "px";
    els.ring.style.left = (r.left + window.scrollX - pad) + "px";
    els.ring.style.width = (r.right - r.left + pad * 2) + "px";
    els.ring.style.height = (r.bottom - r.top + pad * 2) + "px";

    var vw = window.innerWidth, vh = window.innerHeight, pw = els.panel.offsetWidth, ph = els.panel.offsetHeight;
    var boxLeft = (vw - pw) / 2, boxTop = vh - ph - 16;
    var covered = r.bottom + pad > boxTop && r.right + pad > boxLeft && r.left - pad < boxLeft + pw;
    // a step whose buttons sit at the bottom of the part (the chat's Send): keep the guide at the top so they stay visible
    if (covered && STEPS[index] && STEPS[index].guideTop) { els.panel.classList.add("fsg-top"); return; }
    if (covered) {
      if (r.left - pad > pw + 32) els.panel.classList.add("fsg-left");
      else if (vw - r.right - pad > pw + 32) els.panel.classList.add("fsg-right");
      else if (r.top - pad > ph + 32) els.panel.classList.add("fsg-top");
      else {
        // A short screen: put the guide just under the part, and let the guide scroll inside if it must.
        var under = Math.round(r.bottom + pad + 8), room = vh - under - 8;
        // only when the whole guide box (or most of a tall one) fits there, so Back and Next are never cut off;
        // otherwise it stays at the bottom of the screen, over the lower part of the highlighted area
        if (room >= Math.min(ph, 360)) {
          els.panel.classList.add("fsg-under");
          els.panel.style.top = under + "px";
          els.panel.style.maxHeight = room + "px";
        }
      }
    }
  }

  function go(i) {
    index = Math.max(-1, Math.min(STEPS.length - 1, i));
    var intro = index === -1, last = index === STEPS.length - 1;
    var s = STEPS[index];
    closeOpened();
    if (s && s.open) closer = s.open();

    els.panel.classList.toggle("fsg-center", intro || last);
    els.count.textContent = intro ? "" : L.stepOf.replace("{n}", index + 1).replace("{total}", STEPS.length);
    els.count.hidden = intro;
    els.title.textContent = intro ? L.introTitle : L[s.t];
    els.text.textContent = intro ? L.introText : L[s.x];
    els.back.textContent = intro ? L.skip : L.back;
    els.next.textContent = intro ? L.start : last ? L.done : L.next;
    els.close.setAttribute("aria-label", L.stop);
    els.close.title = L.stop;
    els.keys.textContent = L.keys;
    paintSpeak();

    var box = targetBox();
    if (box) {
      // Jump straight to the part, near the top of the screen. Gliding is harder to follow and can lag on slow phones.
      window.scrollTo(0, Math.max(0, box.top + window.scrollY - 24));
    }
    place();
    els.title.focus({ preventScroll: true });
    // Read it out a moment later, so a translation already kept in this browser is read instead of the English.
    var shown = index;
    setTimeout(function () { if (open && index === shown) say(els.title.textContent + ". " + els.text.textContent); }, 60);
  }

  function start() {
    if (open || !onSimulator()) return;
    build();
    open = true;
    document.getElementById("fs-more-menu").open = false;
    document.body.classList.add("fsg-open");
    els.panel.hidden = false;
    go(-1);
    timer = setInterval(place, 250);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
  }

  function finish() {
    if (!open) return;
    open = false;
    closeOpened();
    clearInterval(timer);
    window.removeEventListener("scroll", place);
    window.removeEventListener("resize", place);
    if (canSpeak) window.speechSynthesis.cancel();
    document.body.classList.remove("fsg-open");
    els.shade.hidden = els.ring.hidden = els.panel.hidden = true;
    window.scrollTo(0, 0);
    var more = document.querySelector("#fs-more-menu > summary");
    if (more && !questionsOpen()) more.focus({ preventScroll: true });
  }

  // The simulator is on screen when its farm questionnaire is closed.
  function questionsOpen() { var q = document.getElementById("fs-setup"); return !!(q && !q.hidden); }
  function onSimulator() { return !!document.getElementById("fs-app") && !questionsOpen(); }

  function check() {
    build();
    var menu = document.getElementById("fs-more-actions");
    if (menu && !menu.contains(els.launch)) menu.appendChild(els.launch);
    els.launch.hidden = !onSimulator();
    if (questionsOpen() && open) finish();
  }

  function init() {
    build();
    var q = document.getElementById("fs-setup");
    if (q) new MutationObserver(check).observe(q, { attributes: true, attributeFilter: ["hidden"] });
    check();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
