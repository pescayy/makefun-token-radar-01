// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders, with
// no network and no framework:
//   - a "Start here" hero for the rank #1 protocol, with its first three farm steps inline
//   - a sortable, filterable board of every pre-token protocol ranked by implied value
//   - a detail overlay per protocol: the value's four multipliers and the full farm plan
//   - a separate Live token view: protocols whose token already trades, at the market's own value
//   - a model panel stating the formula, its constants and the snapshot's as_of date and source
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('app');
  var overlay = document.getElementById('overlay');
  if (!DATA || !app) return;

  var state = { q: '', category: 'all', chain: 'all', minTvl: 0, tab: 'pre', sort: 'implied', dir: -1, selected: null };

  // ---- formatting
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function pctClass(n) { return n === null || n === undefined ? '' : n >= 0 ? 'up' : 'down'; }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---- the model, recomputed on the page from the same inputs, so the screenshots and the code agree
  function impliedOf(row) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, (row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d) - (row.category_median || 0)));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + m.chain_step * Math.min(Math.max(row.chains.length - 1, 0), m.chain_bonus_cap);
    return Math.max(1, Math.round(row.tvl_usd * m.base_multiple * growthMult * maturity * breadth));
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== null && text !== undefined) n.textContent = text;
    return n;
  }
  function chip(text) { return el('span', 'chip', text); }

  // ---- header meta
  function renderMeta() {
    var meta = document.getElementById('top-meta');
    meta.appendChild(el('span', null, 'Snapshot ' + DATA.as_of));
    meta.appendChild(el('span', null, DATA.watchlist_size + ' on the watchlist'));
    meta.appendChild(el('span', null, DATA.board_size + ' pre-token ranked'));
    meta.appendChild(el('span', null, DATA.live_size + ' already trade'));
  }

  // ---- hero
  function stat(label, value, cls) {
    var d = el('div', 'stat');
    d.appendChild(el('div', 'stat-label', label));
    d.appendChild(el('div', 'stat-value' + (cls ? ' ' + cls : ''), value));
    return d;
  }
  function planList(steps, limit) {
    var ol = el('ol', 'plan-list');
    steps.slice(0, limit).forEach(function (s) {
      var li = el('li');
      var parts = splitStep(s);
      li.appendChild(el('div', null, parts.action));
      li.appendChild(el('div', 'step-cost', 'Cost: ' + parts.cost + ' · Time: ' + parts.time));
      ol.appendChild(li);
    });
    return ol;
  }
  function splitStep(s) {
    var costAt = s.indexOf(' Cost: ');
    var timeAt = s.indexOf(' Time: ');
    if (costAt < 0 || timeAt < 0) return { action: s, cost: '—', time: '—' };
    return {
      action: s.slice(0, costAt),
      cost: s.slice(costAt + 7, timeAt).replace(/\.$/, ''),
      time: s.slice(timeAt + 7).replace(/\.$/, ''),
    };
  }
  function renderHero(row) {
    var hero = el('section', 'hero');
    var left = el('div');
    left.appendChild(el('span', 'hero-eyebrow', '★ Start here — rank #' + row.rank + ' by implied launch value'));
    left.appendChild(el('h1', 'hero-name', row.name));
    left.appendChild(el('p', 'hero-sub', 'Records no token yet. If its record stays as it is, this is what a launch would be worth, and what to do to farm it first.'));
    var stats = el('div', 'hero-stats');
    stats.appendChild(stat('Implied value', fmtUsd(row.implied_value_usd), 'amber'));
    stats.appendChild(stat('TVL', fmtUsd(row.tvl_usd)));
    stats.appendChild(stat('7-day change', fmtPct(row.change_7d), pctClass(row.change_7d)));
    stats.appendChild(stat('Age, no token', fmtAge(row.age_days)));
    left.appendChild(stats);
    var chips = el('div', 'chips');
    chips.style.marginTop = '12px';
    if (row.category) chips.appendChild(chip(row.category));
    row.chains.forEach(function (c) { chips.appendChild(chip(c)); });
    left.appendChild(chips);

    var right = el('div', 'hero-value');
    right.appendChild(el('div', 'big num', fmtUsd(row.implied_value_usd)));
    right.appendChild(el('div', 'cap', 'Implied launch value'));
    right.appendChild(el('div', 'cap num', 'TVL ' + fmtUsd(row.tvl_usd) + ' × ' + DATA.model.base_multiple));

    hero.appendChild(left);
    hero.appendChild(right);
    var plan = el('div', 'hero-plan');
    plan.appendChild(el('h3', null, 'First three steps to farm it'));
    plan.appendChild(planList(row.farm_steps, 3));
    var more = el('button', 'linkbtn', 'Open the full ' + row.farm_steps.length + '-step plan →');
    more.addEventListener('click', function () { openDetail(row.slug); });
    plan.appendChild(more);
    hero.appendChild(plan);
    return hero;
  }

  // ---- filters
  function renderControls() {
    var c = el('div', 'controls');
    var tabs = el('div', 'tabs');
    tabs.setAttribute('role', 'tablist');
    [['pre', 'Pre-token board'], ['live', 'Live token']].forEach(function (t) {
      var b = el('button', 'tab', t[1]);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(state.tab === t[0]));
      b.addEventListener('click', function () { state.tab = t[0]; render(); });
      tabs.appendChild(b);
    });
    var tabField = el('div', 'field');
    tabField.appendChild(el('label', null, 'View'));
    tabField.appendChild(tabs);
    c.appendChild(tabField);

    function field(labelText, node) {
      var f = el('div', 'field');
      f.appendChild(el('label', null, labelText));
      f.appendChild(node);
      return f;
    }
    var search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Search name or slug…';
    search.value = state.q;
    search.setAttribute('aria-label', 'Search by name or slug');
    search.addEventListener('input', function () { state.q = search.value; render(); });
    c.appendChild(field('Search', search));

    var catSel = document.createElement('select');
    catSel.setAttribute('aria-label', 'Filter by category');
    catSel.appendChild(new Option('All categories', 'all'));
    DATA.categories.forEach(function (cat) { catSel.appendChild(new Option(cat, cat)); });
    catSel.value = state.category;
    catSel.addEventListener('change', function () { state.category = catSel.value; render(); });
    c.appendChild(field('Category', catSel));

    var chainSel = document.createElement('select');
    chainSel.setAttribute('aria-label', 'Filter by chain');
    chainSel.appendChild(new Option('All chains', 'all'));
    DATA.chains.forEach(function (ch) { chainSel.appendChild(new Option(ch, ch)); });
    chainSel.value = state.chain;
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; render(); });
    c.appendChild(field('Chain', chainSel));

    var tvlSel = document.createElement('select');
    tvlSel.setAttribute('aria-label', 'Filter by minimum TVL');
    [[0, 'Any TVL'], [5e6, '$5M+'], [2e7, '$20M+'], [5e7, '$50M+'], [1e8, '$100M+'], [5e8, '$500M+'], [1e9, '$1B+']].forEach(function (t) {
      tvlSel.appendChild(new Option(t[1], String(t[0])));
    });
    tvlSel.value = String(state.minTvl);
    tvlSel.addEventListener('change', function () { state.minTvl = Number(tvlSel.value); render(); });
    c.appendChild(field('Min TVL', tvlSel));
    return c;
  }

  function activeFilters() {
    var f = [];
    if (state.q.trim()) f.push('search "' + state.q.trim() + '"');
    if (state.category !== 'all') f.push('category ' + state.category);
    if (state.chain !== 'all') f.push('chain ' + state.chain);
    if (state.minTvl > 0) f.push('TVL ≥ ' + fmtUsd(state.minTvl));
    return f;
  }

  // ---- table
  var COLS = [
    { key: 'rank', label: '#', align: 'left' },
    { key: 'name', label: 'Protocol' },
    { key: 'category', label: 'Category' },
    { key: 'chains', label: 'Chains' },
    { key: 'tvl_usd', label: 'TVL' },
    { key: 'change_7d', label: '7d' },
    { key: 'age_days', label: 'Age' },
    { key: 'implied_value_usd', label: 'Implied value' },
  ];
  function valueOf(row, key) {
    if (key === 'chains') return row.chains.length;
    if (key === 'change_7d') return row.change_7d === null ? -Infinity : row.change_7d;
    if (key === 'age_days') return row.age_days === null ? -1 : row.age_days;
    if (key === 'name' || key === 'category') return (row[key] || '').toLowerCase();
    return row[key];
  }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var dir = state.dir;
    rows.sort(function (a, b) {
      var va = valueOf(a, state.sort), vb = valueOf(b, state.sort);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      return 0;
    });
    return rows;
  }
  function renderTable() {
    var rows = filtered();
    var wrap = el('div', 'table-wrap');
    var table = document.createElement('table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    COLS.forEach(function (col) {
      var th = document.createElement('th');
      if (state.sort === col.key) th.setAttribute('aria-sort', state.dir === 1 ? 'ascending' : 'descending');
      var b = el('button', null, col.label + (state.sort === col.key ? (state.dir === 1 ? ' ▲' : ' ▼') : ''));
      b.addEventListener('click', function () {
        if (state.sort === col.key) state.dir = -state.dir;
        else { state.sort = col.key; state.dir = col.key === 'name' || col.key === 'category' ? 1 : -1; }
        render();
      });
      th.appendChild(b);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = document.createElement('tbody');
    if (rows.length === 0) {
      var tr = document.createElement('tr');
      var td = el('td', 'empty', 'No protocol matches these filters.');
      td.colSpan = COLS.length;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.tabIndex = 0;
      tr.setAttribute('role', 'button');
      tr.setAttribute('aria-label', r.name + ', rank ' + r.rank + ', implied value ' + fmtUsd(r.implied_value_usd) + '. Open the detail view.');
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } });
      function td(cls, text) { var d = el('td', cls, text); tr.appendChild(d); return d; }
      td('rank', '#' + r.rank);
      var nameCell = td('pname', r.name);
      nameCell.appendChild(el('div', 'pslug', r.slug));
      td('cat', r.category || '—');
      var chainCell = td('chains');
      var cw = el('div', 'chips');
      r.chains.slice(0, 3).forEach(function (c) { cw.appendChild(chip(c)); });
      if (r.chains.length > 3) cw.appendChild(chip('+' + (r.chains.length - 3)));
      chainCell.appendChild(cw);
      td('tvl', fmtUsd(r.tvl_usd));
      td('chg ' + pctClass(r.change_7d), fmtPct(r.change_7d));
      td('age', fmtAge(r.age_days));
      td('imp', fmtUsd(r.implied_value_usd));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  // ---- live section
  function renderLive() {
    var sec = el('section');
    var head = el('div', 'section-head');
    head.appendChild(el('h2', null, 'Live token'));
    head.appendChild(el('span', 'section-note', 'already trades — shown at the market\'s own value, not ranked'));
    sec.appendChild(head);
    var grid = el('div', 'live-grid');
    DATA.live.forEach(function (p) {
      var card = el('div', 'live-card');
      card.appendChild(el('div', 'lname', p.name));
      var mcapRow = el('div', 'row');
      mcapRow.appendChild(el('span', null, 'Market cap'));
      mcapRow.appendChild(el('span', 'num', fmtUsd(p.mcap_usd)));
      card.appendChild(mcapRow);
      var tvlRow = el('div', 'row');
      tvlRow.appendChild(el('span', null, 'TVL'));
      tvlRow.appendChild(el('span', 'num', fmtUsd(p.tvl_usd)));
      card.appendChild(tvlRow);
      var chgRow = el('div', 'row');
      chgRow.appendChild(el('span', null, '7-day'));
      chgRow.appendChild(el('span', 'num ' + pctClass(p.change_7d), fmtPct(p.change_7d)));
      card.appendChild(chgRow);
      card.appendChild(el('div', 'pslug', p.slug + (p.category ? ' · ' + p.category : '')));
      grid.appendChild(card);
    });
    sec.appendChild(grid);
    return sec;
  }

  // ---- model panel
  function renderModel() {
    var m = DATA.model;
    var panel = el('section', 'model-panel');
    panel.appendChild(el('h2', null, 'How the implied value is built'));
    var grid = el('div', 'model-grid');
    var formula = el('div', 'formula');
    formula.innerHTML =
      'base&nbsp;&nbsp;&nbsp;&nbsp;= TVL × ' + m.base_multiple + '<br>' +
      'growth&nbsp;&nbsp;= clamp(change_7d − category_median, ' + m.growth_floor + ', ' + m.growth_cap + ')<br>' +
      'growthMult = 1 + growth ÷ 100 × ' + m.growth_weight + '<br>' +
      'maturity&nbsp;= ' + m.maturity_floor + ' + min(age, ' + m.maturity_days + ') ÷ ' + m.maturity_days + ' × ' + m.maturity_range + '<br>' +
      'breadth&nbsp;&nbsp;= 1 + ' + m.chain_step + ' × min(chains − 1, ' + m.chain_bonus_cap + ')<br>' +
      '<span class="amber">implied = max(1, round(base × growth × maturity × breadth))</span>';
    grid.appendChild(formula);
    var consts = el('div', 'consts');
    Object.keys(m).forEach(function (k) {
      var row = el('div', 'const');
      row.appendChild(el('span', null, k));
      row.appendChild(el('span', null, String(m[k])));
      consts.appendChild(row);
    });
    grid.appendChild(consts);
    panel.appendChild(grid);
    panel.appendChild(el('p', 'model-note',
      'Every figure comes from the snapshot\'s own record: TVL, the 7-day change measured against the protocol\'s own category median, ' +
      'how long it has run with no token, and how many chains it is live on. No protocol name is special-cased. ' +
      'Model ' + DATA.model_version + '. The board ranks only protocols that record no token; the Live token view is the market\'s own value.'));
    return panel;
  }

  // ---- detail overlay
  function factor(label, value, extra) {
    var f = el('div', 'factor');
    f.appendChild(el('b', null, value));
    f.appendChild(el('span', null, label));
    if (extra) f.appendChild(el('span', null, extra));
    return f;
  }
  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
    if (!row) return;
    state.selected = slug;
    overlay.hidden = false;
    overlay.innerHTML = '';
    var back = el('div', 'overlay-back');
    back.addEventListener('click', function (e) { if (e.target === back) closeDetail(); });
    var d = el('div', 'detail');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', row.name + ' detail');
    var close = el('button', 'detail-close', 'Close ✕');
    close.addEventListener('click', closeDetail);
    d.appendChild(close);

    d.appendChild(el('div', 'hero-eyebrow', 'Rank #' + row.rank + ' of ' + DATA.rows.length + ' · records no token yet'));
    d.appendChild(el('h2', null, row.name));
    d.appendChild(el('div', 'sub', (row.category || 'No category') + ' · live on ' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ' · ' + row.chains.join(', ')));

    var bd = el('div', 'breakdown');
    bd.appendChild(factor('TVL', fmtUsd(row.tvl_usd)));
    bd.appendChild(el('span', 'op', '× ' + DATA.model.base_multiple + ' base'));
    bd.appendChild(el('span', 'op', '×'));
    bd.appendChild(factor('growth ×' + row.growth_multiplier.toFixed(3), row.growth_multiplier.toFixed(3), fmtPct(row.change_7d) + ' vs median ' + fmtPct(row.category_median)));
    bd.appendChild(el('span', 'op', '×'));
    bd.appendChild(factor('maturity ×' + row.maturity_multiplier.toFixed(3), row.maturity_multiplier.toFixed(3), fmtAge(row.age_days) + ' no token'));
    bd.appendChild(el('span', 'op', '×'));
    bd.appendChild(factor('breadth ×' + row.breadth_multiplier.toFixed(3), row.breadth_multiplier.toFixed(3), row.chains.length + ' chains'));
    bd.appendChild(el('span', 'op', '='));
    bd.appendChild(factor('implied', fmtUsd(row.implied_value_usd)));
    var check = impliedOf(row);
    var bdNote = el('div', 'sub num', 'Page recomputes ' + fmtUsd(check) + (check === row.implied_value_usd ? ' — matches board.json ✓' : ' — differs from board.json ' + fmtUsd(row.implied_value_usd)));
    d.appendChild(bd);
    d.appendChild(bdNote);

    var stats = el('div', 'detail-stats');
    stats.appendChild(stat('TVL', fmtUsd(row.tvl_usd)));
    stats.appendChild(stat('7-day change', fmtPct(row.change_7d), pctClass(row.change_7d)));
    stats.appendChild(stat('Category 7d median', fmtPct(row.category_median)));
    stats.appendChild(stat('Age, no token', fmtAge(row.age_days)));
    stats.appendChild(stat('Listed at', row.listed_at || 'unknown'));
    stats.appendChild(stat('Chains', String(row.chains.length)));
    d.appendChild(stats);

    if (row.change_7d !== null && row.change_7d < 0) {
      d.appendChild(el('div', 'warn', 'Caution: TVL is down ' + Math.abs(row.change_7d).toFixed(2) + '% over 7 days. Confirm the protocol\'s own status page before adding funds.'));
    }

    d.appendChild(el('h3', null, 'Farm plan — ' + row.farm_steps.length + ' steps'));
    d.appendChild(planList(row.farm_steps, row.farm_steps.length));
    overlay.appendChild(back);
    back.appendChild(d);
    close.focus();
    document.addEventListener('keydown', escListener);
  }
  function escListener(e) { if (e.key === 'Escape') closeDetail(); }
  function closeDetail() {
    state.selected = null;
    overlay.hidden = true;
    overlay.innerHTML = '';
    document.removeEventListener('keydown', escListener);
  }

  // ---- render
  function render() {
    app.innerHTML = '';
    app.appendChild(renderHero(DATA.rows[0]));
    app.appendChild(renderControls());
    var active = activeFilters();
    var rows = filtered();
    var status = el('div', 'status-line');
    if (state.tab === 'pre') {
      status.appendChild(document.createTextNode('Showing '));
      status.appendChild(el('strong', null, String(rows.length)));
      status.appendChild(document.createTextNode(' of ' + DATA.rows.length + ' pre-token protocols ranked by implied value' + (active.length ? ' · filters: ' + active.join(' · ') : '')));
      if (active.length) {
        var clear = el('button', 'linkbtn', 'Clear');
        clear.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; render(); });
        status.appendChild(document.createTextNode(' '));
        status.appendChild(clear);
      }
      app.appendChild(status);
      app.appendChild(renderTable());
    } else {
      status.appendChild(document.createTextNode('Live token: ' + DATA.live.length + ' protocols whose token already trades, at the market\'s own value. Not ranked.'));
      app.appendChild(status);
      app.appendChild(renderLive());
    }
    app.appendChild(renderModel());
    app.setAttribute('aria-busy', 'false');
  }

  renderMeta();
  render();

  // A deep link for the screenshots and for sharing one protocol: index.html#detail=<slug>
  if (location.hash.indexOf('#detail=') === 0) openDetail(decodeURIComponent(location.hash.slice(8)));
  window.__radar = { openDetail: openDetail, state: state, impliedOf: impliedOf, filtered: filtered };
})();
