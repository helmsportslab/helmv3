/* Clubhouse desktop glass overlays: search (⌘K) and notifications.
   Self-contained: builds markup and CSS for one state. Used two ways:
   injected into the real app for renders, and inside the prototype page. */
(function () {
  const L = (d, s = 18, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P = {
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    cal: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    enter: '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>',
    up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    uplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    golf: '<path d="M12 18V2l7 4-7 4"/><path d="M8 16.8c-2.4.5-4 1.3-4 2.2 0 1.7 3.6 3 8 3s8-1.3 8-3c0-.9-1.6-1.7-4-2.2"/>',
  };
  const ic = (n, s, w) => L(P[n], s, w);
  const sp = [0, 1, 2, 3, 4, 5].map((i) => ((i * 60 - 90) * Math.PI) / 180);
  const CH = (s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="5.9"/>${sp.map((t) => `<line x1="${(12 + 2.6 * Math.cos(t)).toFixed(2)}" y1="${(12 + 2.6 * Math.sin(t)).toFixed(2)}" x2="${(12 + 8.3 * Math.cos(t)).toFixed(2)}" y2="${(12 + 8.3 * Math.sin(t)).toFixed(2)}"/>`).join('')}${sp.map((t) => `<circle cx="${(12 + 9.5 * Math.cos(t)).toFixed(2)}" cy="${(12 + 9.5 * Math.sin(t)).toFixed(2)}" r="1.35" fill="currentColor" stroke="none"/>`).join('')}<circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>`;
  const K = (t) => `<kbd class="chg-kbd">${t}</kbd>`;
  const av = (i, t = 0, s = 32) => `<span class="chg-av t${t}" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.36)}px">${i}</span>`;
  const chav = (s = 32) => `<span class="chg-av chg-av--ch" style="width:${s}px;height:${s}px">${CH(Math.round(s * 0.58))}</span>`;
  const hl = (t, q) => { if (!q) return t; const i = t.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? t : t.slice(0, i) + '<mark>' + t.slice(i, i + q.length) + '</mark>' + t.slice(i + q.length); };
  const row = (o) => `<div class="chg-row${o.sel ? ' is-sel' : ''}" role="option"${o.sel ? ' aria-selected="true"' : ''}><span class="chg-lead">${o.lead}</span><span class="chg-tx"><b>${o.t}</b>${o.s ? `<small>${o.s}</small>` : ''}</span>${o.r ? `<span class="chg-right">${o.r}</span>` : ''}</div>`;
  const grp = (label, body) => `<div class="chg-grp"><div class="chg-gl">${label}</div>${body}</div>`;
  const icb = (n) => `<span class="chg-icb">${n === 'ch' ? CH(17) : ic(n, 17)}</span>`;
  const spark = (pts, w = 96, h = 26) => { const mx = Math.max(...pts), mn = Math.min(...pts); const xy = pts.map((v, i) => [(i / (pts.length - 1)) * (w - 6) + 3, h - 3 - ((v - mn) / (mx - mn || 1)) * (h - 6)]); return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${xy.map((p) => p.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>${xy.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${i === xy.length - 1 ? 2.6 : 1.7}" fill="currentColor"/>`).join('')}</svg>`; };

  /* ---------- Search ---------- */
  const foot = (extra = '') => `<div class="chg-foot"><span>${K(ic('up', 12, 2.2))}${K(ic('down', 12, 2.2))} to move</span><span>${K(ic('enter', 12, 2.2))} to open</span>${extra}<span class="chg-sp"></span><span>${K('Tab')} ask CoachHelm</span></div>`;
  function search(state, opt = {}) {
    const q = opt.q ?? ({ open: '', typing: 'jo', results: 'theo', none: 'qzx', loading: 'pinehurst' }[state] || '');
    const input = `<div class="chg-in">${ic('search', 20, 2)}<span class="chg-field">${q ? `<span class="chg-q">${q}</span>` : '<span class="chg-ph">Search or ask CoachHelm</span>'}<span class="chg-caret"></span></span>${K('esc')}</div>`;
    let body = '';
    if (state === 'open') {
      body = grp('Jump to', `<div class="chg-tiles">${[['users', 'Roster', 'G R', '2 requests'], ['cal', 'Calendar', 'G C', 'Practice in 51 min'], ['chart', 'Stats', 'G S', 'Team 73.4'], ['msg', 'Messages', 'G M', '2 unread']].map((t, i) => `<div class="chg-tile${i === 0 ? ' is-sel' : ''}"><span class="chg-tile__i">${ic(t[0], 18)}</span><b>${t[1]}</b><small>${t[3]}</small><span class="chg-tile__k">${t[2].split(' ').map(K).join('')}</span></div>`).join('')}</div>`)
        + grp('Recent', row({ lead: av('TM', 1), t: 'Theo Marchetti', s: 'Player · Senior', r: '<span class="chg-meta">10 min ago</span>' }) + row({ lead: icb('flag'), t: 'Pinehurst No. 2 qualifier', s: 'Event · Fri 8:42 AM', r: '<span class="chg-meta">Yesterday</span>' }) + row({ lead: av('JO', 3), t: 'Jonah Okafor', s: 'Player · Junior', r: '<span class="chg-meta">Yesterday</span>' }))
        + grp('Ask CoachHelm', row({ lead: icb('ch'), t: 'Who needs a look before Friday’s qualifier?', r: K('Tab') }));
    } else if (state === 'typing') {
      body = grp('People', row({ sel: 1, lead: av('JO', 3), t: hl('Jonah Okafor', q), s: 'Junior · scoring 2.1 worse', r: K(ic('enter', 12, 2.2)) }) + row({ lead: av('JB', 2), t: hl('Jordan Bell', q), s: 'Freshman · Raleigh, NC' }))
        + grp('Pages', row({ lead: icb('uplus'), t: hl('Join requests', q), s: 'Roster · Grace Liu and Owen Park' }))
        + grp('Ask CoachHelm', row({ lead: icb('ch'), t: 'Ask about “jo”', r: K('Tab') }));
    } else if (state === 'results') {
      body = `<div class="chg-grp"><div class="chg-gl">Top hit</div><div class="chg-hit is-sel">${av('TM', 1, 52)}<div class="chg-hit__m"><b>${hl('Theo Marchetti', q)}</b><small>Senior · Asheville, NC · Class of 2027</small><div class="chg-stats"><span><i>Avg</i><em>70.9</em></span><span><i>SG a round</i><em class="pos">+1.8</em></span><span><i>Handicap</i><em>+0.8</em></span><span class="chg-spark"><i>Last 5</i>${spark([72, 71, 70, 71, 69])}</span></div></div><div class="chg-acts"><span class="chg-act is-pri">Open profile ${K(ic('enter', 11, 2.4))}</span><span class="chg-act">Message ${K('⌘')}${K(ic('enter', 11, 2.4))}</span></div></div></div>`
        + grp('Rounds', row({ lead: icb('golf'), t: hl('Theo', q) + ' · Wolfpack Classic, round 2', s: '69 · 3 under · Oct 4' }) + row({ lead: icb('golf'), t: hl('Theo', q) + ' · Practice round, Pinehurst No. 2', s: '72 · Oct 9' }))
        + grp('Ask CoachHelm', row({ lead: icb('ch'), t: 'How is Theo trending this month?', r: K('Tab') }) + row({ lead: icb('ch'), t: 'Compare Theo with the team' }));
    } else if (state === 'none') {
      body = `<div class="chg-empty"><span class="chg-empty__i">${ic('search', 22, 1.8)}</span><b>No matches for “${q}”</b><small>Check the spelling, or ask CoachHelm about it.</small></div>`
        + grp('Ask CoachHelm', row({ sel: 1, lead: icb('ch'), t: 'Ask CoachHelm about “${q}”', r: K('Tab') }));
    } else if (state === 'loading') {
      body = grp('Events', row({ sel: 1, lead: icb('flag'), t: hl('Pinehurst No. 2', q) + ' qualifier', s: 'Fri · 8:42 AM tee time · bus 6:15 AM', r: K(ic('enter', 12, 2.2)) }))
        + `<div class="chg-grp"><div class="chg-gl">Rounds <span class="chg-busy" aria-label="Searching rounds"></span></div>${[0, 1].map(() => `<div class="chg-row chg-skel"><span class="chg-lead"><span class="chg-sk" style="width:32px;height:32px;border-radius:9px"></span></span><span class="chg-tx"><span class="chg-sk" style="width:58%"></span><span class="chg-sk" style="width:34%;height:9px;margin-top:7px"></span></span></div>`).join('')}</div>`
        + grp('Ask CoachHelm', row({ lead: icb('ch'), t: 'How did we play at Pinehurst last year?', r: K('Tab') }));
    }
    return `<div class="chg-panel chg-search" role="dialog" aria-modal="true" aria-label="Search">${input}<div class="chg-body" role="listbox">${body}</div>${foot()}</div>`;
  }

  /* ---------- Notifications ---------- */
  const Q = [
    { av: chav(40), who: 'CoachHelm', kind: 'Insight', ago: '2h', head: 'Jonah’s approach play has slipped', meta: 'Proximity from 125 to 150 yards is up 6 feet since the Wolfpack Classic.', btn: 'Open', mod: `<div class="chg-mod"><span><i>Wolfpack Classic</i><em>24 ft</em></span><span class="chg-mod__ar">${ic('right', 16, 2)}</span><span><i>Last 3 rounds</i><em class="neg">30 ft</em></span><span class="chg-mod__sp">${spark([24, 25, 27, 29, 30], 110, 30)}</span></div>` },
    { av: av('SO', 2, 40), who: 'Sam Ortiz', kind: 'Join request', ago: '1h', head: 'Asked to join Varsity', meta: 'Sophomore, 4.2 handicap. Joining your Guilford College team.', btn: 'Review', mini: 'Join request · 1h' },
    { av: av('EB', 3, 40), who: 'Eli Brooks', kind: 'Event', ago: '52m', head: 'Replied maybe to Short-game block', meta: 'Chemistry lab runs until 4:15 on Wednesday.', btn: 'Open event', mini: 'Event · 52m' },
    { av: av('MH', 4, 40), who: 'Marcus Hale', kind: 'Message', ago: '24m', head: '', meta: 'Running 10 minutes late to lift.', btn: 'Reply', mini: 'Message · 24m' },
    { av: av('AL', 1, 40), who: 'Ava Lindqvist', kind: 'Message', ago: '9m', head: '', meta: 'Does the bus leave from Finley or the field house?', btn: 'Reply', mini: 'Message · 9m' },
  ];
  const seg = (mode) => `<div class="chg-seg" role="tablist"><span role="tab" data-act="focus" class="${mode === 'focus' ? 'is-on' : ''}" aria-selected="${mode === 'focus'}">One at a time</span><span role="tab" data-act="list" class="${mode === 'list' ? 'is-on' : ''}" aria-selected="${mode === 'list'}">All</span></div>`;
  const head = (mode, right = '') => `<div class="chg-bhd"><b>Notifications</b>${right}<span class="chg-sp"></span>${seg(mode)}</div>`;
  const prog = (n, cur, done = []) => `<div class="chg-prog" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${done[i] || (i === cur ? 'cur' : '')}"></i>`).join('')}</div>`;
  function bell(state, opt = {}) {
    const ix = opt.i || 0, c = Q[ix], done = opt.done || [];
    if (state === 'focus' || state === 'more') {
      const more = state === 'more';
      const card = `<div class="chg-card${more ? ' is-full' : ''}"><div class="chg-card__hd">${c.av}<span class="chg-tx"><b>${c.who}</b><small>${c.kind} · ${c.ago} ago</small></span>${more ? `<span class="chg-x" aria-label="Close" data-act="less">${ic('x', 16, 2)}</span>` : ''}</div>${c.head ? `<h3>${c.head}</h3><p>${c.meta}</p>` : `<h3 class="is-quote">“${c.meta}”</h3>`}${c.mod || ''}${more ? `${ix === 0 ? `<div class="chg-full"><p>Jonah hit 7 of 18 greens from 125 to 150 yards over his last three rounds, down from 11 at the Wolfpack Classic. Misses are mostly short and right. Wedge distances were last checked on Sep 22.</p><div class="chg-fullrow"><span>${ic('cal', 15)} Suggest: a wedge-distance session before Friday’s qualifier</span></div></div>` : ''}<div class="chg-cta"><span class="chg-btn is-pri is-wide" data-act="open">${ix === 0 ? 'Open in CoachHelm' : c.btn}</span><div class="chg-two"><span class="chg-btn" data-act="clear">${ic('check', 15, 2.2)} Mark read</span><span class="chg-btn" data-act="keep">${ic('moon', 15)} Tomorrow</span></div></div>` : `<div class="chg-cta chg-cta--row"><span class="chg-btn" data-act="more">More ${ic('down', 14, 2.2)}</span><span class="chg-btn is-pri" data-act="open">${c.btn}</span></div>`}</div>`;
      const rest = Q.slice(ix + 1).map((x) => `<div class="chg-nrow">${x.av.replace(/width:40px;height:40px(;font-size:14px)?/, 'width:28px;height:28px;font-size:10px').replace(/width="23" height="23"/,'width="16" height="16"')}<span class="chg-tx"><b>${x.who}</b><small>${x.head || x.meta}</small></span><span class="chg-meta">${x.ago}</span></div>`).join('');
      return `<div class="chg-panel chg-bell" role="dialog" aria-modal="true" aria-label="Notifications">${head('focus', `<span class="chg-count">${ix + 1} of 5</span>`)}${prog(5, ix, done)}<div class="chg-stage${more ? ' is-dim' : ''}"><div class="chg-depth"></div><div class="chg-depth d2"></div>${card}</div>${more ? '' : `<div class="chg-keys"><span>${K(ic('left', 11, 2.4))} Clear</span><span>${K(ic('right', 11, 2.4))} Tomorrow</span><span>${K('Space')} More</span><span>${K(ic('enter', 11, 2.4))} Open</span></div><div class="chg-gl chg-gl--pad">Up next</div><div class="chg-next">${rest}</div>`}${more ? '' : `<div class="chg-bft"><span class="chg-btn is-brass" data-act="keep">${ic('moon', 15)} Keep until tomorrow</span><span class="chg-meta">${4 - ix ? `${4 - ix} more after this` : 'Last one'}</span></div>`}</div>`;
    }
    if (state === 'list') {
      const rows = Q.slice().reverse().map((x) => `<div class="chg-lrow is-new">${x.av.replace(/width:40px;height:40px(;font-size:14px)?/, 'width:34px;height:34px;font-size:12px').replace(/width="23" height="23"/,'width="20" height="20"')}<span class="chg-tx"><b>${x.who}${x.head ? ` <span class="chg-wt">· ${x.head}</span>` : ''}</b><small>${x.meta}</small></span><span class="chg-rt"><span class="chg-meta">${x.ago}</span><i class="chg-dot"></i></span></div>`).join('');
      const old = [['Two players haven’t sent travel forms', 'Due before the bus leaves Thursday at 6:15.', '20h', 'flag'], ['Qualifier pairings posted', '5 of 6 players acknowledged.', '1d', 'trophy']].map((r) => `<div class="chg-lrow">${icb(r[3])}<span class="chg-tx"><b class="rd">${r[0]}</b><small>${r[1]}</small></span><span class="chg-rt"><span class="chg-meta">${r[2]}</span></span></div>`).join('');
      return `<div class="chg-panel chg-bell" role="dialog" aria-modal="true" aria-label="Notifications">${head('list', '<span class="chg-link">Mark all read</span>')}<div class="chg-brief"><small>Newest 9 min ago</small><b>5 unread</b><p>2 messages, 1 join request, 1 event update and 1 CoachHelm update</p><span class="chg-btn is-pri" data-act="focus">Go through 5 ${ic('right', 14, 2.2)}</span></div><div class="chg-gl chg-gl--pad">New</div><div class="chg-list">${rows}</div><div class="chg-gl chg-gl--pad">Earlier</div><div class="chg-list">${old}</div></div>`;
    }
    if (state === 'done') {
      const R = 34, C = 2 * Math.PI * R, segL = C / 5;
      const ring = `<svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<circle cx="46" cy="46" r="${R}" fill="none" stroke="${i < 3 ? 'var(--g-ok)' : 'var(--g-brass)'}" stroke-width="7" stroke-dasharray="${segL - 5} ${C - segL + 5}" stroke-dashoffset="${-i * segL + C / 4}" stroke-linecap="round"/>`).join('')}<path d="M34 47l8 8 16-17" fill="none" stroke="var(--g-ink)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      return `<div class="chg-panel chg-bell" role="dialog" aria-modal="true" aria-label="Notifications">${head('focus', '<span class="chg-count">Done</span>')}${prog(5, -1, ['ok', 'ok', 'kept', 'ok', 'kept'])}<div class="chg-done">${ring}<b>Done for now</b><small>3 marked read · 2 kept until tomorrow</small><span class="chg-btn" data-act="list">Back to the list</span></div></div>`;
    }
    if (state === 'loading') {
      return `<div class="chg-panel chg-bell" role="dialog" aria-modal="true" aria-label="Notifications" aria-busy="true">${head('focus')}<div class="chg-stage"><div class="chg-card chg-skelcard"><div class="chg-card__hd"><span class="chg-sk" style="width:40px;height:40px;border-radius:50%"></span><span class="chg-tx"><span class="chg-sk" style="width:120px"></span><span class="chg-sk" style="width:80px;height:9px;margin-top:7px"></span></span></div><span class="chg-sk" style="width:78%;height:16px;margin-top:16px"></span><span class="chg-sk" style="width:92%;margin-top:12px"></span><span class="chg-sk" style="width:60%;margin-top:8px"></span></div></div><div class="chg-next">${[0, 1, 2].map(() => `<div class="chg-nrow"><span class="chg-sk" style="width:28px;height:28px;border-radius:50%"></span><span class="chg-tx"><span class="chg-sk" style="width:45%"></span></span></div>`).join('')}</div></div>`;
    }
    if (state === 'empty') {
      return `<div class="chg-panel chg-bell" role="dialog" aria-modal="true" aria-label="Notifications">${head('list')}<div class="chg-done"><span class="chg-empty__i">${ic('check', 22, 2)}</span><b>You’re all caught up</b><small>Messages, events, reminders and CoachHelm updates show up here.</small></div></div>`;
    }
    return '';
  }

  const css = `
.chg{position:fixed;inset:0;z-index:2147483000;font-family:var(--chg-font,inherit);-webkit-font-smoothing:antialiased;
 --g-ink:#16231a;--g-ink2:#3b4840;--g-ink3:#545f57;--g-fill:rgb(252 250 244 / .80);--g-fill2:rgb(255 255 255 / .55);--g-hi:rgb(255 255 255 / .92);--g-rim:rgb(16 36 24 / .18);--g-inner:rgb(255 255 255 / .35);
 --g-sel:rgb(11 58 37 / .085);--g-selrim:rgb(11 58 37 / .16);--g-hair:rgb(18 38 26 / .09);--g-green:#0b3a25;--g-ongreen:#f6f2e7;--g-brass:#d9b66e;--g-onbrass:#241a08;--g-ok:#2f7a4e;--g-neg:#9a3b1e;--g-pos:#1f6b40;--g-mark:rgb(217 182 110 / .38);
 --g-scrim:rgb(14 28 20 / .24);--g-blur:16px;--g-kbd:rgb(255 255 255 / .7);--g-kbdrim:rgb(16 36 24 / .16);--g-sk:rgb(16 36 24 / .08);
 --g-shadow:0 0 0 .5px var(--g-rim),inset 0 1px 0 var(--g-hi),inset 0 0 0 1px var(--g-inner),0 44px 90px -34px rgb(6 22 13 / .6),0 16px 34px -14px rgb(6 22 13 / .32)}
.chg.dark{--g-ink:#f2eee3;--g-ink2:#cdc8ba;--g-ink3:#aaa598;--g-fill:rgb(28 36 31 / .80);--g-fill2:rgb(255 255 255 / .06);--g-hi:rgb(255 255 255 / .16);--g-rim:rgb(0 0 0 / .55);--g-inner:rgb(255 255 255 / .05);
 --g-sel:rgb(217 182 110 / .14);--g-selrim:rgb(217 182 110 / .28);--g-hair:rgb(255 255 255 / .08);--g-green:#276842;--g-ongreen:#f6f2e7;--g-ok:#5fbf86;--g-neg:#f0a07e;--g-pos:#7fd3a0;--g-mark:rgb(217 182 110 / .32);
 --g-scrim:rgb(0 0 0 / .44);--g-kbd:rgb(255 255 255 / .08);--g-kbdrim:rgb(255 255 255 / .14);--g-sk:rgb(255 255 255 / .08)}
.chg-blurred{filter:blur(var(--chg-blur,18px)) saturate(1.08);transform:scale(1.015);transform-origin:50% 30%;transition:filter .28s cubic-bezier(.2,.8,.2,1),transform .28s cubic-bezier(.2,.8,.2,1)}
.chg-bellbtn{position:absolute;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;color:var(--g-ink);background:var(--g-fill);box-shadow:var(--g-shadow)}
.chg-bellbtn i{position:absolute;top:-3px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--g-green);color:var(--g-ongreen);font:700 11px/18px var(--chg-font,inherit);font-style:normal;text-align:center;box-shadow:0 0 0 2px var(--g-fill)}
.chg-scrim{position:absolute;inset:0;background:var(--g-scrim);-webkit-backdrop-filter:blur(var(--g-blur)) saturate(1.05);backdrop-filter:blur(var(--g-blur)) saturate(1.05)}
.chg-panel{position:absolute;color:var(--g-ink);background:var(--g-fill);-webkit-backdrop-filter:blur(44px) saturate(1.7);backdrop-filter:blur(44px) saturate(1.7);border-radius:20px;box-shadow:var(--g-shadow);overflow:hidden;display:flex;flex-direction:column}
.chg-kbd{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:6px;background:var(--g-kbd);box-shadow:inset 0 0 0 .5px var(--g-kbdrim),0 1px 0 var(--g-kbdrim);font-family:inherit;font-size:11px;font-weight:600;line-height:1;color:var(--g-ink2);margin-left:3px}
.chg-sp{flex:1}
.chg-tx{display:flex;flex-direction:column;min-width:0;flex:1}
.chg-tx b{font-size:15px;font-weight:560;letter-spacing:-.005em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chg-tx small{font-size:13px;color:var(--g-ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.chg mark{background:var(--g-mark);color:inherit;border-radius:3px;padding:0 1px}
.chg-meta{font-size:12.5px;color:var(--g-ink3);font-variant-numeric:tabular-nums;white-space:nowrap}
.chg-av{display:inline-grid;place-items:center;border-radius:50%;font-weight:650;letter-spacing:.01em;flex:none;color:#2b2a24;background:#e3ddcd;box-shadow:inset 0 0 0 .5px rgb(0 0 0 / .08)}
.chg-av.t1{background:#e6dcc6}.chg-av.t2{background:#d9e3d6}.chg-av.t3{background:#dfe0e6}.chg-av.t4{background:#eadad2}
.chg-av--ch{background:var(--g-green);color:var(--g-brass)}
.chg-icb{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-hair);color:var(--g-ink2)}
/* search */
.chg-search{width:640px;max-height:min(600px,calc(100vh - 60px))}
.chg-in{display:flex;align-items:center;gap:12px;height:60px;padding:0 16px 0 20px;flex:none;color:var(--g-ink2);border-bottom:.5px solid var(--g-hair)}
.chg-field{flex:1;display:flex;align-items:center;font-size:20px;font-weight:450;letter-spacing:-.01em;color:var(--g-ink)}
.chg-ph{color:var(--g-ink3)}
.chg-caret{display:inline-block;width:2px;height:24px;border-radius:1px;background:var(--g-ok);margin-left:1px;animation:chgblink 1.1s steps(1) infinite}
.chg-ph+.chg-caret{order:-1;margin:0 2px 0 0}
@keyframes chgblink{50%{opacity:0}}
.chg-body{overflow:auto;padding:6px 8px 8px;flex:1}
.chg-grp{padding-top:6px}
.chg-gl{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:var(--g-ink3);padding:6px 12px 6px;letter-spacing:.005em}
.chg-row{display:flex;align-items:center;gap:12px;min-height:46px;padding:6px 12px;border-radius:11px}
.chg-row.is-sel,.chg-tile.is-sel,.chg-hit.is-sel{background:var(--g-sel);box-shadow:inset 0 0 0 .5px var(--g-selrim)}
.chg-lead{display:grid;place-items:center;flex:none}
.chg-right{display:flex;align-items:center;flex:none}
.chg-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:2px 4px 4px}
.chg-tile{position:relative;display:flex;flex-direction:column;gap:2px;padding:12px 12px 11px;border-radius:13px;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-hair)}
.chg-tile__i{color:var(--g-green);margin-bottom:8px;display:flex}
.chg.dark .chg-tile__i{color:var(--g-brass)}
.chg-tile b{font-size:14.5px;font-weight:600}
.chg-tile small{font-size:12.5px;color:var(--g-ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chg-tile__k{position:absolute;top:10px;right:10px;display:flex}
.chg-tile__k .chg-kbd{min-width:17px;height:17px;font-size:10px;padding:0 4px;margin-left:2px}
.chg-hit{display:flex;align-items:center;gap:16px;padding:14px 14px 14px 14px;border-radius:14px;margin:0 0 2px}
.chg-hit__m{flex:1;min-width:0}
.chg-hit__m>b{display:block;font-size:19px;font-weight:620;letter-spacing:-.015em}
.chg-hit__m>small{display:block;font-size:13px;color:var(--g-ink2);margin-top:1px}
.chg-stats{display:flex;gap:18px;margin-top:10px;align-items:flex-end}
.chg-stats span{display:flex;flex-direction:column}
.chg-stats i{font-style:normal;font-size:11.5px;color:var(--g-ink3)}
.chg-stats em{font-style:normal;font-size:16px;font-weight:620;font-variant-numeric:tabular-nums;margin-top:1px}
.chg em.pos{color:var(--g-pos)}.chg em.neg{color:var(--g-neg)}
.chg-spark{color:var(--g-ok)}
.chg-acts{display:flex;flex-direction:column;gap:6px;flex:none;align-self:stretch;justify-content:center}
.chg-act{display:flex;align-items:center;justify-content:space-between;gap:10px;height:32px;padding:0 6px 0 12px;border-radius:9px;font-size:13.5px;font-weight:560;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-hair)}
.chg-act.is-pri{background:var(--g-green);color:var(--g-ongreen);box-shadow:none}
.chg-act.is-pri .chg-kbd{background:rgb(255 255 255 / .14);color:var(--g-ongreen);box-shadow:none}
.chg-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 20px 18px}
.chg-empty b{font-size:16px;font-weight:600;margin-top:12px}
.chg-empty small{font-size:13.5px;color:var(--g-ink2);margin-top:4px}
.chg-empty__i{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-hair);color:var(--g-ink2)}
.chg-sk{display:block;height:11px;border-radius:6px;background:var(--g-sk)}
.chg-busy{width:12px;height:12px;border-radius:50%;border:1.6px solid var(--g-sk);border-top-color:var(--g-ink3);animation:chgspin .8s linear infinite}
@keyframes chgspin{to{transform:rotate(360deg)}}
.chg-foot{display:flex;align-items:center;gap:16px;height:42px;padding:0 16px;flex:none;border-top:.5px solid var(--g-hair);font-size:12.5px;color:var(--g-ink3)}
.chg-foot span{display:flex;align-items:center;gap:2px}
.chg-foot .chg-kbd{margin:0 4px 0 0;min-width:18px;height:18px}
/* bell */
.chg-bell{width:420px;max-height:calc(100vh - 76px)}
.chg-bhd{display:flex;align-items:center;gap:8px;padding:16px 16px 10px 20px}
.chg-bhd>b{font-size:17px;font-weight:640;letter-spacing:-.01em}
.chg-count{font-size:13px;color:var(--g-ink3);font-variant-numeric:tabular-nums}
.chg-link{font-size:13px;color:var(--g-pos);font-weight:560}
.chg-seg{display:flex;padding:2px;border-radius:9px;background:var(--g-sk)}
.chg-seg span{height:26px;padding:0 10px;display:grid;place-items:center;border-radius:7px;font-size:12.5px;font-weight:560;color:var(--g-ink2)}
.chg-seg .is-on{background:var(--g-hi);color:var(--g-ink);box-shadow:0 1px 2px rgb(0 0 0 / .12),inset 0 0 0 .5px var(--g-hair)}
.chg.dark .chg-seg .is-on{background:rgb(255 255 255 / .14)}
.chg-prog{display:flex;gap:4px;padding:0 20px 12px}
.chg-prog i{flex:1;height:4px;border-radius:2px;background:var(--g-sk)}
.chg-prog i.cur{background:var(--g-ink3)}.chg-prog i.ok{background:var(--g-ok)}.chg-prog i.kept{background:var(--g-brass)}
.chg-stage{position:relative;padding:0 14px 22px}
.chg-depth{position:absolute;left:28px;right:28px;bottom:12px;height:20px;border-radius:0 0 16px 16px;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-hair)}
.chg-depth.d2{left:42px;right:42px;bottom:6px;opacity:.55}
.chg-card{position:relative;border-radius:16px;padding:16px 16px 14px;background:rgb(255 255 255 / .78);box-shadow:0 0 0 .5px var(--g-rim),0 10px 26px -14px rgb(6 22 13 / .35)}
.chg.dark .chg-card{background:rgb(44 54 48 / .86)}
.chg-card__hd{display:flex;align-items:center;gap:12px}
.chg-card h3.is-quote{font-size:18px;line-height:25px;font-weight:560}
.chg-card h3{font-size:20px;line-height:26px;font-weight:620;letter-spacing:-.015em;margin:14px 0 4px}
.chg-card p{font-size:15px;line-height:22px;color:var(--g-ink2);margin:0}
.chg-mod{display:flex;align-items:center;gap:12px;margin-top:14px;padding:11px 14px;border-radius:12px;background:var(--g-sk)}
.chg-mod span{display:flex;flex-direction:column}
.chg-mod i{font-style:normal;font-size:11.5px;color:var(--g-ink3)}
.chg-mod em{font-style:normal;font-size:17px;font-weight:640;font-variant-numeric:tabular-nums}
.chg-mod__ar{color:var(--g-ink3)}
.chg-mod__sp{margin-left:auto;color:var(--g-neg)}
.chg-cta{margin-top:14px;display:flex;flex-direction:column;gap:8px}
.chg-cta--row{flex-direction:row;justify-content:flex-end}
.chg-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;font-size:14px;font-weight:600;background:var(--g-fill2);box-shadow:inset 0 0 0 .5px var(--g-rim);color:var(--g-ink)}
.chg-btn.is-pri{background:var(--g-green);color:var(--g-ongreen);box-shadow:inset 0 1px 0 rgb(255 255 255 / .12)}
.chg-btn.is-brass{background:var(--g-brass);color:var(--g-onbrass);box-shadow:inset 0 1px 0 rgb(255 255 255 / .35)}
.chg-btn.is-wide{width:100%}
.chg-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.chg-x{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--g-sk);color:var(--g-ink2)}
.chg-full p{margin-top:14px!important}
.chg-fullrow{margin-top:12px;font-size:13.5px;color:var(--g-ink2);display:flex}
.chg-fullrow span{display:flex;align-items:center;gap:8px}
.chg-stage.is-dim .chg-depth{opacity:0}
.chg-keys{display:flex;gap:14px;padding:0 20px 12px;font-size:12px;color:var(--g-ink3)}
.chg-keys span{display:flex;align-items:center;gap:4px}.chg-keys .chg-kbd{margin:0}
.chg-gl--pad{padding:8px 20px 4px}
.chg-next{padding:0 10px 8px}
.chg-nrow{display:flex;align-items:center;gap:10px;height:40px;padding:0 10px;border-radius:10px}
.chg-nrow .chg-tx{flex-direction:row;gap:8px;align-items:baseline}
.chg-nrow .chg-tx b{font-size:13.5px;flex:none}
.chg-nrow .chg-tx small{font-size:13px}
.chg-bft{display:flex;align-items:center;justify-content:space-between;padding:12px 16px 14px;border-top:.5px solid var(--g-hair);margin-top:auto}
.chg-brief{margin:2px 14px 6px;padding:14px 16px;border-radius:14px;background:var(--g-green);color:var(--g-ongreen);display:flex;flex-direction:column;gap:2px;position:relative}
.chg-brief small{font-size:12.5px;opacity:.85}
.chg-brief b{font-size:20px;font-weight:640;letter-spacing:-.015em}
.chg-brief p{font-size:13.5px;margin:0 0 10px;opacity:.9;max-width:28ch}
.chg-brief .chg-btn{align-self:flex-start;background:rgb(255 255 255 / .14);box-shadow:inset 0 0 0 .5px rgb(255 255 255 / .2)}
.chg.dark .chg-brief{background:#1f4a32}
.chg-list{padding:0 8px 6px}
.chg-lrow{display:flex;align-items:flex-start;gap:12px;padding:9px 12px;border-radius:11px}
.chg-lrow .chg-av,.chg-lrow .chg-icb{margin-top:1px}
.chg-lrow .chg-tx small{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.chg-lrow .chg-tx b.rd{font-weight:500;color:var(--g-ink2)}
.chg-wt{font-weight:450;color:var(--g-ink2)}
.chg-rt{display:flex;align-items:center;gap:6px;margin-top:2px}
.chg-dot{width:8px;height:8px;border-radius:50%;background:var(--g-ok)}
.chg-done{display:flex;flex-direction:column;align-items:center;text-align:center;padding:18px 24px 26px;gap:4px}
.chg-done b{font-size:18px;font-weight:640;margin-top:10px}
.chg-done small{font-size:13.5px;color:var(--g-ink2);margin-bottom:14px;max-width:32ch}
.chg-skelcard{background:rgb(255 255 255 / .5)}
.chg.dark .chg-skelcard{background:rgb(255 255 255 / .05)}
/* motion: in */
.chg[data-anim] .chg-scrim{animation:chgScrim .26s cubic-bezier(.2,.8,.2,1) both}
.chg[data-anim] .chg-panel{animation:chgIn .32s cubic-bezier(.2,.9,.25,1) both}
@keyframes chgScrim{from{opacity:0;-webkit-backdrop-filter:blur(0);backdrop-filter:blur(0)}}
@keyframes chgIn{from{opacity:0;transform:translateY(-8px) scale(.965)}}
.chg[data-closing] .chg-scrim{animation:chgScrimOut .18s ease-in both}
.chg[data-closing] .chg-panel{animation:chgOut .18s ease-in both}
@keyframes chgScrimOut{to{opacity:0;-webkit-backdrop-filter:blur(0);backdrop-filter:blur(0)}}
@keyframes chgOut{to{opacity:0;transform:translateY(-4px) scale(.98)}}
@media (prefers-reduced-motion: reduce){.chg[data-anim] .chg-panel{animation-name:chgFade;animation-duration:.15s}.chg[data-anim] .chg-scrim{animation-duration:.15s}.chg[data-closing] .chg-panel{animation-name:chgFadeOut}.chg-caret{animation:none}.chg-busy{animation-duration:2.4s}}
@keyframes chgFade{from{opacity:0}}@keyframes chgFadeOut{to{opacity:0}}
@media (prefers-reduced-transparency: reduce){.chg-panel{background:rgb(250 248 241);-webkit-backdrop-filter:none;backdrop-filter:none}.chg.dark .chg-panel{background:rgb(32 40 35)}.chg-scrim{-webkit-backdrop-filter:none;backdrop-filter:none;background:rgb(14 28 20 / .5)}}
`;
  window.CHG = { css, search, bell, CH, ic };
})();

window.CHG.bellBtn=(n)=>`<span class="chg-bellbtn" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>${n?`<i>${n}</i>`:''}</span>`;
