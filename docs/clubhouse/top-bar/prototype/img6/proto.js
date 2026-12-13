(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const stage = $('#stage'), shot = $('#shot'), layer = $('#layer');
  const st = { open: null, q: '', i: 0, done: [], more: false, mode: 'focus', dark: false, timer: 0 };
  const fit = () => { const w = $('#frame').clientWidth; const k = Math.min(1, w / 1440); stage.style.transform = `scale(${k})`; $('#frame').style.height = 900 * k + 'px'; };
  addEventListener('resize', fit); fit();
  const reduce = () => document.body.classList.contains('rm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function searchState() {
    const q = st.q.trim().toLowerCase();
    if (!q) return 'open';
    if ('theo marchetti'.startsWith(q) || q.startsWith('theo')) return q.length < 3 ? 'typing' : 'results';
    if ('jonah'.startsWith(q) || 'join'.startsWith(q) || q === 'j' || q === 'jo') return 'typing';
    if ('pinehurst'.startsWith(q)) return st.loaded ? 'events' : 'loading';
    return 'none';
  }
  function render(anim) {
    layer.className = 'chg' + (st.dark ? ' dark' : '');
    if (!st.open) { layer.innerHTML = ''; shot.classList.remove('chg-blurred'); return; }
    let html = '<div class="chg-scrim" data-act="close"></div>';
    if (st.open === 'search') {
      let s = searchState(), body;
      if (s === 'events') { body = CHG.search('loading', { q: st.q }).replace(/<div class="chg-grp"><div class="chg-gl">Rounds[\s\S]*?<\/div><\/div><\/div><\/div>/, ''); }
      else body = CHG.search(s, { q: st.q });
      html += body;
    } else {
      const done = st.i >= 5;
      if (st.mode === 'list') html += CHG.bell('list');
      else if (done) html += CHG.bell('done').replace('3 marked read · 2 kept until tomorrow', `${st.done.filter(d => d === 'ok').length} marked read · ${st.done.filter(d => d === 'kept').length} kept until tomorrow`).replace(/<div class="chg-prog"[\s\S]*?<\/div>/, `<div class="chg-prog" aria-hidden="true">${st.done.map(d => `<i class="${d}"></i>`).join('')}</div>`);
      else html += CHG.bell(st.more ? 'more' : 'focus', { i: st.i, done: st.done });
      html += CHG.bellBtn(done || st.mode === 'list' && st.i >= 5 ? 0 : 5 - st.i);
    }
    layer.innerHTML = html;
    shot.classList.add('chg-blurred');
    const p = $('.chg-panel', layer);
    if (st.open === 'search') { p.style.left = '512px'; p.style.top = '14px'; }
    else { p.style.right = '80px'; p.style.top = '64px'; const b = $('.chg-bellbtn', layer); b.style.left = '1314px'; b.style.top = '15px'; }
    if (anim) { layer.setAttribute('data-anim', ''); setTimeout(() => layer.removeAttribute('data-anim'), 400); }
  }
  function open(which) { st.open = which; st.q = ''; st.more = false; st.mode = 'focus'; if (which === 'bell' && st.i >= 5) { st.i = 0; st.done = []; } render(true); }
  function close() {
    if (!st.open) return;
    if (reduce()) { st.open = null; render(); return; }
    layer.setAttribute('data-closing', ''); shot.classList.remove('chg-blurred');
    setTimeout(() => { layer.removeAttribute('data-closing'); st.open = null; render(); }, 180);
  }
  function step(kind) { // kind: ok (cleared, read) or kept
    if (st.i >= 5) return;
    const card = $('.chg-card', layer);
    st.done[st.i] = kind; st.more = false;
    if (card && !reduce()) { card.style.transition = 'transform .26s cubic-bezier(.3,.7,.2,1), opacity .26s'; card.style.transform = `translateX(${kind === 'kept' ? 120 : -120}px) rotate(${kind === 'kept' ? 2 : -2}deg)`; card.style.opacity = '0'; setTimeout(() => { st.i++; render(); const n = $('.chg-card', layer); if (n) { n.style.opacity = 0; n.style.transform = 'translateY(10px) scale(.98)'; requestAnimationFrame(() => { n.style.transition = 'transform .28s cubic-bezier(.2,.9,.25,1), opacity .2s'; n.style.opacity = 1; n.style.transform = 'none'; }); } }, 200); }
    else { st.i++; render(); }
  }
  stage.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]'); const act = a && a.dataset.act;
    if (!st.open) { const r = stage.getBoundingClientRect(), k = r.width / 1440, x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
      if (y < 60 && x > 560 && x < 1100) open('search'); else if (y < 60 && x > 1310 && x < 1356) open('bell'); return; }
    if (act === 'close') return close();
    if (act === 'more') { st.more = true; render(); }
    else if (act === 'less') { st.more = false; render(); }
    else if (act === 'open' || act === 'clear') step('ok');
    else if (act === 'keep') step('kept');
    else if (act === 'list') { st.mode = 'list'; render(); }
    else if (act === 'focus') { st.mode = 'focus'; if (st.i >= 5) { st.i = 0; st.done = []; } render(); }
  });
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); st.open === 'search' ? close() : open('search'); return; }
    if (!st.open) return;
    if (e.key === 'Escape') { e.preventDefault(); return st.more ? (st.more = false, render()) : close(); }
    if (st.open === 'search') {
      if (e.key === 'Backspace') st.q = st.q.slice(0, -1);
      else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) st.q += e.key;
      else return;
      e.preventDefault(); st.loaded = false; clearTimeout(st.timer); render();
      if (searchState() === 'loading') st.timer = setTimeout(() => { st.loaded = true; render(); }, 900);
    } else if (st.mode === 'focus') {
      if (e.key === 'ArrowLeft') step('ok'); else if (e.key === 'ArrowRight') step('kept'); else if (e.key === 'Enter') step('ok');
      else if (e.key === ' ') { e.preventDefault(); st.more = !st.more; render(); }
    }
  });
  // controls
  document.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { st.dark = b.dataset.theme === 'dark'; document.querySelectorAll('[data-theme]').forEach(x => x.setAttribute('aria-pressed', x === b)); shot.src = st.dark ? '../screens/d-rest-dark.jpg' : '../screens/d-rest.jpg'; render(); });
  $('#rm').onchange = (e) => document.body.classList.toggle('rm', e.target.checked);
  $('#try-search').onclick = () => open('search');
  $('#try-bell').onclick = () => open('bell');
})();
