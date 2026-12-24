// EcoShift site shell: tab navigation only (Home, Simulation, About us).
// The Simulation tab shows Shaurya's EcoShift simulator (./deepdive), which has the farm
// questionnaire built in. The guide (sim-guide.js) opens from More.
// The frame is loaded once and only hidden when another tab is open, so the farmer's place is kept.
(function () {
  'use strict';

  const tabButtons = Array.from(document.querySelectorAll('.tab'));
  const panels = {
    home: document.getElementById('tab-home'),
    details: document.getElementById('tab-details'),
    simulation: document.getElementById('tab-simulation'),
    about: document.getElementById('tab-about'),
  };
  const frame = document.getElementById('sim-frame');
  const header = document.querySelector('.site-header');

  // The simulation fills the screen below the header, so it needs the header's real height.
  function measureHeader() {
    document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
  }
  measureHeader();
  if (window.ResizeObserver) new ResizeObserver(measureHeader).observe(header);
  else window.addEventListener('resize', measureHeader);
  // The Project Details chip bar can wrap to more rows; jump targets need its real height too.
  const tocBar = document.querySelector('.toc-bar');
  function measureToc() {
    if (tocBar && tocBar.offsetHeight) document.documentElement.style.setProperty('--toc-h', tocBar.offsetHeight + 'px');
  }
  measureToc();
  if (tocBar && window.ResizeObserver) new ResizeObserver(measureToc).observe(tocBar);
  else window.addEventListener('resize', measureToc);

  // Additions to the simulator page, made from here (the frame is on the same site) so the simulator's
  // own file is left untouched:
  //  - sim-backdrop.css: the dimmed field photo behind the farm questionnaire
  //  - sim-guide.css + sim-guide.js: the guided tutorial available after the questionnaire
  //  - each visit starts with the questionnaire: a returning farmer sees their saved answers to check
  const loading = document.getElementById('sim-loading');
  frame.addEventListener('load', () => {
    if (loading && frame.getAttribute('src')) loading.hidden = true;
    try {
      const doc = frame.contentDocument;
      if (!doc || doc.getElementById('fieldshift-backdrop')) return;
      const questions = doc.getElementById('fs-setup');
      const farmButton = doc.getElementById('fs-farm-btn');
      const fromCounty = /[?&]county=/.test(frame.getAttribute('src') || '');   // opened from one of the 14 example farms: go straight to the farm
      if (!fromCounty && questions && questions.hidden && farmButton) farmButton.click(); // opens the questionnaire at the review of saved answers
      const at = (file) => new URL(file, location.href).href;
      const addStyle = (id, file) => {
        const link = doc.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = at(file);
        doc.head.appendChild(link);
      };
      addStyle('fieldshift-backdrop', 'sim-backdrop.css');
      addStyle('fieldshift-guide-style', 'sim-guide.css');
      const script = doc.createElement('script');
      script.id = 'fieldshift-guide';
      script.src = at('sim-guide.js');
      doc.body.appendChild(script);
      // When the server has no Gemini key, the 30-day panel would print "The AI helper is off."
      // Hide only that line (and the "could not" variants): the forecast, warnings and harvest estimate stay.
      const hideAiOff = () => {
        doc.querySelectorAll('#fs-outlook .fs-ol-faint').forEach((p) => {
          if (/^The AI helper (is off|could not)/.test(p.textContent.trim())) p.hidden = true;
        });
      };
      const outlook = doc.getElementById('fs-outlook');
      if (outlook) new MutationObserver(hideAiOff).observe(outlook, { childList: true, subtree: true });
      hideAiOff();
    } catch (e) { /* the simulation still works without the photo and the guide */ }
  });

  function showTab(name, focus) {
    if (!panels[name]) return;
    tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
      if (active && focus) btn.focus();
    });
    Object.keys(panels).forEach((key) => { panels[key].hidden = key !== name; });
    document.body.classList.toggle('on-sim', name === 'simulation');

    // Load the simulation the first time its tab is opened.
    if (name === 'simulation' && !frame.getAttribute('src')) frame.setAttribute('src', frame.dataset.src);
    window.scrollTo(0, 0);
    if (history.replaceState) history.replaceState(null, '', '#' + name);
  }

  tabButtons.forEach((btn, i) => {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      showTab(tabButtons[(i + dir + tabButtons.length) % tabButtons.length].dataset.tab, true);
    });
  });

  // The 14 example farms: open that county's farm in the simulator (the frame reloads with ?county=<id>).
  document.querySelectorAll('[data-county]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const src = frame.dataset.src + '?county=' + encodeURIComponent(a.dataset.county);
      if (frame.getAttribute('src') !== src || a.hasAttribute('data-reset-example')) {
        if (loading) loading.hidden = false;
        frame.setAttribute('src', src);
      }
      showTab('simulation');
    });
  });

  document.querySelector('[data-start-questionnaire]').addEventListener('click', () => {
    showTab('simulation');
    const doc = frame.contentDocument;
    const setup = doc?.getElementById('fs-setup');
    if (setup?.hidden) doc.getElementById('fs-farm-btn')?.click();
  });

  const detailButtons = Array.from(panels.details.querySelectorAll('[data-detail-select]'));
  const detailParts = Array.from(panels.details.querySelectorAll('[data-detail-part]'));
  const partNav = panels.details.querySelector('.detail-parts');

  function selectDetailPart(part) {
    detailButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.detailSelect === part)));
    detailParts.forEach((section) => { section.hidden = section.dataset.detailPart !== part; });
  }

  function scrollToPartNav() {
    if (partNav.getBoundingClientRect().top < header.offsetHeight ||
        partNav.getBoundingClientRect().top > window.innerHeight) {
      partNav.scrollIntoView({ block: 'start' });
    }
  }

  detailButtons.forEach((button, i) => {
    button.addEventListener('click', () => {
      selectDetailPart(button.dataset.detailSelect);
      scrollToPartNav();
      history.replaceState(null, '', '#details');
    });
    button.addEventListener('keydown', (e) => {
      const last = detailButtons.length - 1;
      const keys = { ArrowLeft: i === 0 ? last : i - 1, ArrowRight: i === last ? 0 : i + 1, Home: 0, End: last };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      const next = detailButtons[keys[e.key]];
      next.click();
      next.focus();
    });
  });
  selectDetailPart(detailButtons[0].dataset.detailSelect);

  function revealDetail(id) {
    const target = document.getElementById(id);
    if (!target || !panels.details.contains(target)) return;
    const part = target.closest('[data-detail-part]');
    if (part) selectDetailPart(part.dataset.detailPart);
    for (let el = target.parentElement; el !== panels.details; el = el.parentElement) {
      if (el.tagName === 'DETAILS') el.open = true;
    }
    target.tabIndex = -1;
    history.replaceState(null, '', '#' + id);
    requestAnimationFrame(() => {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
  }

  document.querySelectorAll('[data-jump], [data-go-section]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      if (panels.details.hidden) showTab('details');
      revealDetail(link.dataset.jump || link.dataset.goSection);
    });
  });

  document.querySelectorAll('[data-go]').forEach((el) => {
    el.addEventListener('click', () => showTab(el.dataset.go));
  });

  function followHash() {
    const id = location.hash.slice(1);
    if (Object.hasOwn(panels, id)) {
      showTab(id);
    } else if (id && panels.details.contains(document.getElementById(id))) {
      showTab('details');
      revealDetail(id);
    }
  }
  window.addEventListener('hashchange', followHash);
  followHash();
})();

// Home page showcase: the photo / map slider and the season film strip.
(function () {
  'use strict';
  const box = document.getElementById('compare');
  const range = document.getElementById('compare-range');
  if (box && range) {
    const set = () => box.style.setProperty('--pos', range.value + '%');
    range.addEventListener('input', set);
    set();
  }

  // Film strip: when motion is allowed, one frame after another is lit while the strip is on screen.
  const strip = document.querySelector('#strip .strip');
  if (!strip || !('IntersectionObserver' in window)) return;
  const frames = Array.from(strip.children);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer = null, at = 0, paused = false;
  const light = () => {
    frames.forEach((f, i) => f.classList.toggle('is-on', i === at));
    at = (at + 1) % frames.length;
  };
  const stop = () => { clearInterval(timer); timer = null; strip.classList.remove('is-animating'); frames.forEach((f) => f.classList.remove('is-on')); };
  const start = () => {
    if (timer || paused || reduce.matches) return;
    strip.classList.add('is-animating'); light();
    timer = setInterval(light, 1600);
  };
  let visible = false;
  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; visible ? start() : stop(); }, { threshold: 0.3 }).observe(strip);
  const hold = (on) => { paused = on; if (on) stop(); else if (visible) start(); };
  const scroller = document.getElementById('strip');
  ['mouseenter', 'focusin', 'touchstart'].forEach((ev) => scroller.addEventListener(ev, () => hold(true), { passive: true }));
  ['mouseleave', 'focusout'].forEach((ev) => scroller.addEventListener(ev, () => hold(false)));
  reduce.addEventListener && reduce.addEventListener('change', () => { reduce.matches ? stop() : (visible && start()); });
})();
