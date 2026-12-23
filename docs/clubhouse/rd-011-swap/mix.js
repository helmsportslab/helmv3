/* The swap layer. Each option is only values and shared classes: no screen, no order, no content. */
(function(){
var CARD='.ch-h-tile,.ch-sl-tile:not(.ch-sl-pass),.ch-shs-card:not(.ch-shs-feature),.ch-surface:not(.ch-surface--flat),.ch-rs-ldr,.ch-rsx-req,.ch-rcard,.ch-notice,.ch-es--page,.ch-h-head--card,.ch-rv-hero:not(.is-phone *),.ch-zn,.ch-cl-card,.ch-msv-card,.ch-ms-sec,.ch-setm-id,.ch-setm-group,.ch-qf-card,.ch-qv2-card,.ch-qv2-race,.ch-qv2-ins-card,.ch-lv-card,.ch-rec-cal,.ch-rec-pipe,.ch-recm-list,.ch-rt-card,.ch-trb-board:not(.is-flat),.ch-prc-card,.ch-prc-list,.ch-prc-sec:has(.ch-prc-rows),.ch-prb-card,.ch-prb-rain-row,.ch-htb .card,.ch-hf .card,.ch-rs-list.ch-dt,.ch-rs-peek,.ch-wk.ch-cal-surface,.ch-in-wrap.ch-cal-surface,.ch-hd-grp,.ch-prc-tile:not(.is-today),.ch-prc-dpane,.ch-lv-panel,.ch-qf-fs,.ch-rec-body,.ch-hscroll.ch-rs-list,.ch-set-rail,.ch-rsu-cols .ch-rsu-card,.ch-trb-prac,.ch-trb-ev,.ch-fgr,.ch-wn .ch-sec';
var FEAT='.ch-h-up,.ch-shs-feature,.ch-sl-pass,.ch-rs-tcard,.is-phone .ch-rv-hero,.ch-rzstage,.ch-trb-feat,.ch-cl-term,.ch-htb .feat,.ch-hf .feat';
var HEAD='.ch-shs-card:not(.ch-shs-feature):not(.ch-shs-empty) > .ch-shs-ah,.ch-rv-card__h:not(.ch-zn *)';
var SLIP='.ch-sl-slip,.ch-sl-peek,.ch-sl-paper';
var WELL='.ch-h-strip,.ch-inset,.ch-sl-days,.ch-rcpt';
var B=":root:root [data-ui='clubhouse'] ",P=B,TS=":root:root [data-ui='clubhouse']";
function R(sel,css){return P+':is('+sel+')'+'{'+css+'}\n'}
function X(sel,css){return P.replace(':root:root',':root:root:root')+':is('+sel+')'+'{'+css+'}\n'}
function T(css){return TS+'{'+css+'}\n'}
var OPEN='.ch-hm{background:transparent}';
function page(base,paint){return T('--ch-bg-page:'+base+';--ch-workspace:'+base+';--ch-grouped-bg:'+base+';--ch-ivory-25:'+base+';--ch-topbar-paper:'+base+';--ch-light-canvas:'+paint+';')+R('.ch-hm','background:transparent')+R('.ch-sl-pass__perf::before,.ch-sl-pass__perf::after','background:'+base+';')}
function lin(){return 'linear-gradient(180deg,'+[].join.call(arguments,',')+')'}

function LEAD(){return R('.ch-trb-board:not(.is-flat) .ch-trb-r.is-lead .ch-trb-pos','color:#4f4426;')}
function PAR(){return R('.ch-rd-strip .is-par.is-played,.ch-rd-strip .is-par.is-played *','opacity:1;color:#fefdf9;')}
function INK(){return R('.ch-prb-ask','color:#0b3a25;')+R('.ch-rd-rib__t:not(.is-avg):not(.ch-rd-stage *)','fill:#3a3833;opacity:1;')+T('--ch-champagne-ink:#4f4426;--ch-warning-600:#5c3a06;--ch-chart-loss:#663900;--ch-green-600:#0f4a2f;--ch-text-tertiary:#46433d;')+R('.ch-rv-nine thead th','color:#3a3833;')}
function CL(c){return R('.ch-calm-ev__clash,.ch-cl-chip.is-warn,.ch-cl-flag,.ch-hmb-lead__k,.ch-lv-sub[data-tone=warn]','color:'+c+';')}
var G=[
{n:'Today',w:'Near-white ivory, almost flat.'},
{n:'Morning fairway',w:'The header green melts down the page and lands on warm stone.',
 L:INK()+page('#e7e3d8',lin('#9fc6ad 0px','#bcd6c4 90px','#d3e3d7 230px','rgb(231 227 216 / 0) 470px')),
 D:page('#101411',lin('#1d613f 0px','#1a4430 90px','#15241b 260px','rgb(16 20 17 / 0) 470px'))},
{n:'Low sun',w:'Warm light from the top left corner over a deeper sand.',
 L:INK()+page('#c9c2b1','radial-gradient(150% 900px at 0% 0%,#fefdf9 0%,#f4f2ea 22%,#dcd6c8 62%,#c9c2b1 100%)'),
 D:page('#101411','radial-gradient(130% 760px at 0% 0%,#363e37 0%,#212722 34%,rgb(16 20 17 / 0) 100%)')},
{n:'Mown stripes',w:'Mower stripes under the header, the way a fairway is cut, fading into stone.',
 L:INK()+page('#e7e3d8',lin('rgb(231 227 216 / 0) 0px','rgb(231 227 216 / .35) 200px','#e7e3d8 520px')+',repeating-linear-gradient(112deg,#a4c9b1 0 46px,#d3e3d7 46px 92px)'),
 D:page('#101411',lin('rgb(16 20 17 / 0) 0px','rgb(16 20 17 / .4) 200px','#101411 520px')+',repeating-linear-gradient(112deg,#24412f 0 46px,#183325 46px 92px)')},
{n:'On the green',bold:1,w:'The whole page is fairway green, with slope lines like a green-reading map.',
 L:INK()+page('#b5d3bf',lin('#9fc6ad 0px','rgb(159 198 173 / .75) 80px','rgb(181 211 191 / 0) 260px')+',repeating-radial-gradient(520px 430px at 88% 170px,#b5d3bf 0 57px,#a3c6af 58px 60px,#bdd9c6 61px 118px,#a3c6af 119px 121px)'),
 D:R('.ch-rd-rib__t:not(.is-avg):not(.ch-rd-stage *)','fill:#fefdf9;opacity:1;')+page('#12301f',lin('#1d613f 0px','rgb(24 77 50 / .6) 90px','rgb(18 48 31 / 0) 300px')+',repeating-radial-gradient(520px 430px at 88% 170px,#12301f 0 57px,#1d452f 58px 60px,#153724 61px 118px,#1d452f 119px 121px)')}
];
/* A section is one card (Dec 23: loose content on the page reads as low contrast). The reading, facts, lists and charts inside it are flat, split by a rule. */
function ZN(o){var r=Math.max(6,o.r-4);return X('main.ch-h-main[data-canopy] > .ch-h-head.ch-h-head--card[data-canopy-head]','box-shadow:'+o.sh+';border-radius:'+o.r+'px;background:'+o.bg+';')+X('.ch-menubtn','color:#f4eedd;')+X('.ch-rv-hero:not(.is-phone *)','padding:24px 32px;margin-top:12px;border-bottom:0;')+X('.ch-zns','gap:20px;margin-top:20px;')+X('.ch-zn','border-top:0;gap:28px;padding:20px;')+X('.ch-app:not(.is-phone) .ch-zn','gap:48px;padding:28px 32px 32px;')
+X('.ch-zn__read','background:none;box-shadow:none;border-radius:0;padding:0;margin-top:0;gap:6px;')
+X('.ch-zn__id','gap:12px;')
+X('.ch-zn__vis','gap:0;')+X('.ch-zn__vis > *','padding-block:22px;border-top:1px solid var(--lk-rule,rgb(28 25 18 / .16));')+X('.ch-zn__vis > *:last-child','padding-bottom:0;')
+X('.ch-app:not(.is-phone) .ch-zn__vis > *:first-child','border-top:0;padding-top:0;')
+X('.ch-zn .ch-rv-sg__bar > *','height:100%;top:0;')+X('.ch-zn .ch-rv-card,.ch-zn .ch-rv-recap','margin-inline:0;background:none;box-shadow:none;border-radius:0;')
+X('.ch-zn .ch-rv-card__h','background:none;box-shadow:none;border:0;border-radius:0;padding:0 0 12px;color:var(--ch-text-primary);')+X('.ch-zn .ch-rv-card__h *','color:inherit;')
+X('.ch-zn .ch-says','background:none;box-shadow:none;border-radius:0;')
+X('.ch-zn .ch-rzstage','box-shadow:none;border-radius:'+r+'px;')
+X('.ch-rzkey.is-na,.ch-rzhit__c.is-na > i','background:linear-gradient(currentColor,currentColor) center/9px 2px no-repeat;border:0;box-shadow:none;opacity:.6;color:var(--ch-text-secondary);')
+X('.ch-rv-lie','display:inline-flex;align-items:center;justify-content:center;min-height:26px;padding-block:0;line-height:1;')}
/* Some blocks are green on the phone and plain on the desk, so they join the card or the feature by width. */
var DCARD='.ch-qf-facts,.ch-qf-panel,.ch-qf-side,.ch-qf-hero,.ch-rt-hero,.ch-rt-panel,.ch-rd-hero',PCARD='.ch-rd-season,.ch-rsu-qual,.ch-prb-hd-rows',PFEAT='.ch-qf-hero,.ch-rd-unf',DFEAT='.ch-rsu-band';
var PH='@media (max-width:820px){',DK='@media (min-width:821px){';
/* The app's own surface tokens take the card too, so anything not named in CARD still comes out on the right plate. */
function SURF(o){var f=o.fl||o.bg;return T('--ch-bg-surface:'+f+';--ch-card-bg:'+f+';--ch-sheet-bg:'+f+';--ch-elevation-card:'+o.sh+';--ch-elevation-reading:'+o.sh+';--ch-card-shadow:'+o.sh+';--ch-card-shadow-flat:'+o.sh+';--ch-ledger-rule-double:1px solid var(--ch-ledger-rule);')
+X('.ch-ask,.ch-qf,.ch-hl,.ch-rs','--ch-ledger-rule-double:1px solid var(--ch-ledger-rule);')
+X('main.ch-hl','background:transparent;box-shadow:none;')
+X('.ch-qf--form .ch-qf-fs,.ch-qf--form[data-canopy] .ch-qf-fs','padding:20px;')+X('.ch-qf--form .ch-qf-fs__h','border-top:0;padding-top:0;')
+DK+X('.ch-rd-hero','padding:24px 28px;')+X('.ch-fgr','padding:14px 20px;')+'}'+PH+X('.ch-rd-season','padding:20px;')+X('.ch-prb-hd-rows','padding:16px 18px;margin-bottom:4px;')+X('.ch-rsu-qual','padding:14px 16px;')+'}'+X('.ch-cl-card__cr','color:var(--ch-text-primary);background:'+o.bg+';')+X('.ch-rsu-cols .ch-rsu-card','padding:20px;border-top:0;')+X('.ch-trb-ev','padding:20px;border-top:0;')}
function card(o){var c='--lk-card:'+(o.fl||o.bg)+';background:'+o.bg+';box-shadow:'+o.sh+';border-radius:'+o.r+'px;',f='--lk-card:'+(o.ffl||o.fbg)+';background:'+o.fbg+';box-shadow:'+o.fsh+';border-radius:'+o.r+'px;';return SURF(o)+PH+R(PCARD,c)+R(PFEAT,f)+'}'+DK+R(DCARD,c)+R(DFEAT,f)+'}\n'+R(CARD,'--lk-card:'+(o.fl||o.bg)+';background:'+o.bg+';box-shadow:'+o.sh+';border-radius:'+o.r+'px;')+R(FEAT,'--lk-card:'+(o.ffl||o.fbg)+';background:'+o.fbg+';box-shadow:'+o.fsh+';border-radius:'+o.r+'px;')+R('.ch-rzstage','--ch-stage-ink-soft:rgb(244 238 221 / .84);--ch-stage-gold:#f0c77e;')+R(HEAD,o.h)+R(SLIP,'box-shadow:'+(o.slip||o.sh)+';background:'+(o.sbg||o.bg)+';')+R(WELL,'border-radius:'+Math.max(4,o.r-6)+'px;'+(o.well||''))+X('.ch-h-head.ch-h-head--card[data-canopy-head]','background:'+o.bg+';')+(o.x||'')+ZN(o)}
var C=[
{n:'Today',w:'Near-white cards with a hairline and a soft shadow.'},
{n:'Scorecard',w:'Printed card stock: a green frame, a fine inner rule, square corners.',
 L:LEAD()+card({bg:'#fefdf9',sh:'inset 0 0 0 1.5px #0b3a25,inset 0 0 0 4px #fefdf9,inset 0 0 0 5px rgb(11 58 37 / .22)',r:6,x:TB('#eef5f0','#fefdf9',R('.ch-rs-list.ch-dt','box-shadow:0 0 0 1.5px #0b3a25;'))+PRESS('transform:none;filter:brightness(.95);')+FX(),fbg:'#0b3a25',fsh:'inset 0 0 0 4px #0b3a25,inset 0 0 0 5px rgb(244 238 221 / .38)',h:'background:#0b3a25;box-shadow:inset 0 -4px 0 #0b3a25,inset 0 -5px 0 rgb(244 238 221 / .45);',well:'background:transparent;box-shadow:inset 0 1px 0 rgb(11 58 37 / .5),inset 0 -1px 0 rgb(11 58 37 / .5);border-radius:0;',slip:'0 0 0 1px #0b3a25'}),
 D:YC()+PAR()+card({x:TB('#0a2a1b','#181d19',R('.ch-rs-list.ch-dt','box-shadow:0 0 0 1.5px #5fa57a;'))+PRESS('transform:none;filter:brightness(1.15);')+FX(),bg:'#181d19',sh:'inset 0 0 0 1.5px #5fa57a,inset 0 0 0 4px #181d19,inset 0 0 0 5px rgb(107 187 140 / .25)',r:6,fbg:'#0a2a1b',fsh:'inset 0 0 0 1.5px #5fa57a,inset 0 0 0 4px #0a2a1b,inset 0 0 0 5px rgb(244 238 221 / .3)',h:'box-shadow:inset 0 -1px 0 #5fa57a;',well:'background:transparent;box-shadow:inset 0 1px 0 rgb(107 187 140 / .5),inset 0 -1px 0 rgb(107 187 140 / .5);border-radius:0;',slip:'0 0 0 1px #5fa57a'})},
{n:'Name plate',w:'A thick plate with a real edge underneath. It sinks when you press it.',
 L:LEAD()+card({bg:'#f8f5ed',sh:'inset 0 1.5px 0 #fff,0 0 0 1px #8f8b81,0 5px 0 1px #8f8b81,0 12px 18px -8px rgb(28 25 18 / .3)',r:14,fbg:'#0f4a2f',fsh:'inset 0 1.5px 0 rgb(255 255 255 / .2),0 0 0 1px #082b1c,0 5px 0 1px #082b1c,0 12px 18px -8px rgb(8 43 28 / .5)',h:'background:#0f4a2f;',well:'background:#e7e3d8;box-shadow:inset 0 2px 0 rgb(28 25 18 / .1);',slip:'0 0 0 1px #8f8b81,0 3px 0 #8f8b81',sbg:'#fefdf9',x:TB('#e7e3d8','#f8f5ed')+SINK()+FX()}),
 D:YC()+PAR()+card({bg:'#2c322d',sh:'inset 0 1.5px 0 rgb(255 255 255 / .1),0 0 0 1px #0a0d0b,0 5px 0 1px #0a0d0b,0 12px 18px -8px #000',r:14,fbg:'#0f4a2f',fsh:'inset 0 1.5px 0 rgb(255 255 255 / .16),0 0 0 1px #061a10,0 5px 0 1px #061a10,0 12px 18px -8px #000',h:'background:#155a39;',well:'background:#181d19;',slip:'0 0 0 1px #0a0d0b,0 3px 0 #0a0d0b',sbg:'#363e37',x:TB('#181d19','#2c322d')+SINK()+FX()})},
{n:'First light',w:'The gradient moves into the card: green corner, warm paper by the numbers.',
 L:LEAD()+card({bg:'linear-gradient(158deg,#b5d3bf 0%,#ddebe1 24%,#f8f5ed 58%,#fefdf9 100%)',fl:'#fbf9f4',ffl:'#0f4a2f',sh:'inset 0 0 0 1px rgb(255 255 255 / .55),0 14px 28px -16px rgb(11 58 37 / .42)',r:24,x:TB('#d3e3d7','#fefdf9')+PRESS('transform:scale(.98);filter:saturate(1.25) brightness(.97);')+CL('#5c3a06')+R('.ch-cl-card,.ch-cl-card *','--ch-cl-tf:#3a3833;')+R('.ch-rsx-chip:not(.is-amber)','color:#0b3a25;')+FX()+R(CARD,'--ch-crh-ink4:#46433d;--ch-inb-ink-3:#46433d;--ch-text-tertiary:#46433d;'),fbg:'linear-gradient(158deg,#0f4a2f 0%,#0b3a25 45%,#082b1c 100%)',fsh:'0 14px 28px -14px rgb(8 43 28 / .6)',h:'background:linear-gradient(100deg,#155a39,#0b3a25 70%);',well:'background:rgb(11 58 37 / .07);box-shadow:none;',slip:'0 0 0 1px rgb(11 58 37 / .14),0 8px 16px -10px rgb(11 58 37 / .4)',sbg:'#fefdf9'}),
 D:YC()+PAR()+card({x:TB('#24412f','#212722')+PRESS('transform:scale(.98);filter:brightness(1.12);')+CL('#f0c77e')+FX()+R(CARD,'--ch-crh-ink4:#d0c9b8;--ch-hn-ink-3:#d0c9b8;--ch-inb-ink-3:#d0c9b8;--ch-text-tertiary:#d0c9b8;')+R('.ch-rsx-chip:not(.is-amber)','color:#a4c9b1;'),bg:'linear-gradient(158deg,#1a402b 0%,#1f3428 32%,#212722 66%)',fl:'#212722',ffl:'#123d29',sh:'inset 0 0 0 1px rgb(255 255 255 / .07),0 14px 28px -16px #000',r:24,fbg:'linear-gradient(158deg,#114d31 0%,#123d29 50%,#0a2a1b 100%)',fsh:'inset 0 0 0 1px rgb(255 255 255 / .08),0 14px 28px -14px #000',h:'background:linear-gradient(100deg,#155a39,#123d29 70%);',well:'background:rgb(0 0 0 / .22);box-shadow:none;',slip:'0 0 0 1px rgb(255 255 255 / .1)',sbg:'#2c322d'})},
{n:'Scoreboard',bold:1,w:'The big board by the 18th: every card is dark green with painted cream numbers.',
 L:YC()+board('#0b3a25','#082b1c','#114d31'),D:YC()+PAR()+board('#123d29','#0a2a1b','#114d31')}
];
function YC(){return R('.ch-rs-peek .ch-rs-ychip','color:#f4eedd;')}
function PRESS(css){return P+':is('+CARD+','+FEAT+'):is([data-ch-pressed],:active){transition-duration:100ms;'+css+'}\n'}
function SINK(){return P+':is('+CARD+','+FEAT+'):is([data-ch-pressed],:active){transform:translateY(4px);transition-duration:100ms}\n'}
function FX(){return R('.ch-rd-unf__t,.ch-rd-unf__m','color:rgb(244 241 232 / .84);')+R('.is-phone .ch-rv-hero__s span','color:rgb(244 241 232 / .8);')+R('.ch-h-cd__sep','color:rgb(255 255 255 / .75);')+R('.ch-shs-ax','fill:#d3e3d7;opacity:1;')}
function TB(h,f,x){return R('.ch-rs-list .ch-dt__head','background:'+h+';')+R('.ch-rs-peek__figs > *','background:'+f+';')+(x||'')}
function board(bg,well,feat){return R('.ch-btn--primary .ch-btn__kbd','color:inherit;background:transparent;')+R(CARD.split(',').map(function(c){return c+' :is(h2,h3)'}).join(','),'color:inherit;')+R('.ch-cl-card__code','color:#f4eedd;')+R('.ch-prb-card-tile','background:#e3f5e9;color:#082b1c;')+R('.ch-cl-card,.ch-cl-card *','--ch-cl-tf:#e3f5e9;')+R(CARD+',.ch-rcpt','@@C4;color:#f4eedd;')+R(CARD.split(',').map(function(c){return c+' .ch-btn--secondary'}).join(','),'background:transparent;color:#f4eedd;box-shadow:inset 0 0 0 1.5px rgb(244 238 221 / .5);')+R('.ch-h-plan__seg','background:rgb(211 227 215 / .16);color:#e3f5e9;')+R('.ch-h-plan__seg[data-state=next],.ch-h-wk > li.is-today > span:first-child','background:#bcd6c4;color:#082b1c;')+R('.ch-shs-rstrip li.is-best','color:#082b1c;')+R('.ch-sl-days li.is-today','background:#f4eedd;color:#0b3a25;')+card({bg:bg,sh:'inset 0 0 0 1px rgb(244 238 221 / .16),0 10px 22px -12px rgb(8 43 28 / .6)',r:12,fbg:feat,fsh:'inset 0 0 0 1px rgb(244 238 221 / .3),0 10px 22px -12px rgb(8 43 28 / .6)',h:'background:'+well+';',well:'background:'+well+';box-shadow:inset 0 0 0 1px rgb(244 238 221 / .1);',slip:'inset 0 0 0 1px rgb(244 238 221 / .2)',sbg:well,x:PRESS('transform:scale(.985);filter:brightness(1.12);')+TB(well,well)+FX()})}

var LAB='.ch-h-line__parlabel,.ch-h-line__end.ch-num';
var LINE='.ch-h-line__path,.ch-shs-avgline,.ch-line__path,.ch-rzline',AVG='.ch-shs-avgline[pathLength]';
var DOT='.ch-h-line__dot:not(.is-end)',END='.ch-h-line__dot.is-end',SVG='.ch-h-line__plot svg',PLOT='.ch-h-line__plot';
var BAR='.ch-shs-bar,.ch-shs-rail > *:not(.ch-shs-zero),.ch-shs-hrail > i,.ch-shs-gbar__t > i,.ch-sl-meter > i,.ch-rv-sg__bar > *';
var EARLY='.ch-shs-bar.is-early';
var TRACK='.ch-shs-rail,.ch-shs-hrail,.ch-shs-gbar__t,.ch-shs-cmp-track,.ch-sl-meter';
var PLAN='.ch-h-plan__seg',HOLE='.ch-sl-strip > *,.ch-h-wk__dot';
var KF='@keyframes lk-wipe{from{clip-path:inset(-20px 100% -20px -20px)}to{clip-path:inset(-20px -20px -20px -20px)}}@keyframes lk-grow{from{transform:scaleX(0)}to{transform:none}}@keyframes lk-rise{from{transform:scaleY(0)}to{transform:none}}@keyframes lk-fade{from{opacity:0}}@keyframes lk-settle{from{opacity:0;transform:translateY(-8px)}}\n';
var GAIN='.ch-shs-bar:not(.ch-shs-fill-loss),.ch-shs-hrail > i,.ch-shs-gbar__t > i,.ch-sl-meter > i',LOSS='.ch-shs-bar.ch-shs-fill-loss';
function play(sel,name,ms,delay,ease,extra){return '@media (prefers-reduced-motion:no-preference){html.pg-play'+B+':is('+sel+'){animation:'+name+' '+ms+'ms '+(ease||'cubic-bezier(.16,1,.3,1)')+' '+(delay||0)+'ms both;'+(extra||'')+'}}\n'}
var ENTER=['',
 function(){return KF+play(SVG+',.ch-shs-avgline','lk-wipe',600)+play(END,'lk-fade',200,450)+play(GAIN,'lk-grow',300,120,'','transform-origin:0 50%;')+play(LOSS,'lk-grow',300,120,'','transform-origin:100% 50%;')+play('.ch-shs-tbar','lk-rise',300,0,'','transform-box:fill-box;transform-origin:50% 0;')+play(PLAN,'lk-grow',300,0,'','transform-origin:0 50%;')},
 function(){var s=KF+play(PLOT,'lk-fade',300)+play(SVG+',.ch-shs-avgline','lk-wipe',900,100,'linear')+play(GAIN+','+LOSS,'lk-fade',300,200);for(var i=1;i<11;i++)s+=play('.ch-h-line__dot:nth-of-type('+i+')','lk-fade',150,100+i*85);return s+play('.ch-shs-tbar','lk-fade',300,100)},
 function(){return KF+play(SVG,'lk-settle',300)+play(END,'lk-fade',200,250)+play(GAIN,'lk-grow',300,80,'','transform-origin:0 50%;')+play(LOSS,'lk-grow',300,80,'','transform-origin:100% 50%;')+play('.ch-shs-tbar','lk-rise',300,0,'','transform-box:fill-box;transform-origin:50% 0;')},
 function(){return KF+play(SVG+',.ch-shs-avgline','lk-wipe',800,0,'steps(14,end)')+play(END,'lk-fade',150,780)+play(GAIN,'lk-wipe',400,100,'steps(6,end)')+play('.ch-shs-tbar','lk-rise',400,0,'steps(6,end)','transform-box:fill-box;transform-origin:50% 0;')+play(PLAN,'lk-fade',150,0)}
];
var V=[
{n:'Today',w:'Thin line with a dot on every round, pill bars on an outlined track.'},
{n:'Bold ink',w:'One thick stroke, one big end point, and solid bars standing on a rule.',
 A:function(d){var k=d?'237 231 216':'28 25 18';return X(LAB,'background:var(--lk-card);')+X(LINE,'stroke-width:6px;stroke-linecap:round;stroke-linejoin:round;')+X(DOT,'opacity:0;')+X(END,'width:22px;height:22px;margin:-5px;border:5px solid var(--lk-card);box-shadow:0 0 0 3px var(--ch-chart-line);')+X(PLOT,'box-shadow:0 8px 0 -6px rgb('+k+' / .55);')
 +X(TRACK,'background:linear-gradient(rgb('+k+' / .6),rgb('+k+' / .6)) 0 100%/100% 2px no-repeat;box-shadow:none;border-radius:0;height:18px;')+X(BAR,'border-radius:2px 2px 0 0;')+X('.ch-shs-cmp-track.is-dot > i','border-radius:3px;')+X('.ch-shs-rdot','opacity:.5;')+X(PLAN,'border-radius:2px;')+X(HOLE,'border-radius:2px;')+X('.ch-shs-tbar','fill:rgb(244 238 221 / .55);')+X('.ch-shs-tbar.is-last','fill:#fefdf9;')}},
{n:'Yardage book',w:'A caddie book: graph paper, open rings, hatched bars on a ruler.',
 A:function(d){var k=d?'237 231 216':'28 25 18',h='-webkit-mask:repeating-linear-gradient(-45deg,#000 0 3px,rgb(0 0 0 / .32) 3px 6px);mask:repeating-linear-gradient(-45deg,#000 0 3px,rgb(0 0 0 / .32) 3px 6px);';return X(LAB,'background:var(--lk-card);')+X(LINE,'stroke-width:1.75px;')+X(DOT,'background:var(--lk-card);box-shadow:inset 0 0 0 2px var(--ch-chart-line);width:11px;height:11px;margin:-2px;')+X(END,'width:15px;height:15px;margin:-2px;')
 +X(PLOT,'background:repeating-linear-gradient(90deg,rgb('+k+' / .16) 0 1px,transparent 1px 9.09%),repeating-linear-gradient(0deg,rgb('+k+' / .16) 0 1px,transparent 1px 16.66%);box-shadow:0 0 0 1px rgb('+k+' / .3);')
 +X(TRACK,'border-radius:0;height:16px;box-shadow:inset 0 -1px 0 rgb('+k+' / .75);background:repeating-linear-gradient(90deg,rgb('+k+' / .55) 0 1px,transparent 1px 10%) 0 100%/100% 5px no-repeat;')+X(BAR,'border-radius:0;bottom:5px;'+h)+X('.ch-shs-cmp-track.is-dot > i','-webkit-mask:none;mask:none;background:var(--lk-card);box-shadow:inset 0 0 0 2px currentColor;border-radius:50%;')+X('.ch-shs-rdot','fill:none;stroke:#f4eedd;stroke-width:1.5px;')+X(PLAN,'border-radius:0;')+X(PLAN+':not(:has(*))',h)+X('.ch-sl-strip > .is-hit',h)+X('.ch-shs-tbar','fill-opacity:.22;stroke:#f4eedd;stroke-width:1.5px;')+X('.ch-shs-tbar.is-last','fill-opacity:1;')}},
{n:'Contour',w:'Green bands under the line like slope on a map. Bars darken to the value.',
 A:function(d){var g=d?'132 201 160':'31 107 69';return X(LAB,'background:var(--lk-card);')+X(LINE,'stroke-width:3.5px;')+X(SVG,'overflow:visible;filter:drop-shadow(0 5px 0 rgb('+g+' / .42)) drop-shadow(0 10px 0 rgb('+g+' / .42));')+X(DOT,'opacity:0;')+X(END,'width:18px;height:18px;margin:-3px;box-shadow:0 0 0 5px rgb('+g+' / .28);')
 +X(TRACK,'height:16px;box-shadow:none;background:rgb('+g+' / .16);border-radius:8px;')+X(BAR,'border-radius:8px;background-image:linear-gradient(90deg,rgb(255 255 255 / .55) 0 33.3%,rgb(255 255 255 / .28) 33.3% 66.6%,transparent 66.6%);')+X('.ch-shs-bar.ch-shs-fill-loss','background-image:linear-gradient(270deg,rgb(255 255 255 / .55) 0 33.3%,rgb(255 255 255 / .28) 33.3% 66.6%,transparent 66.6%);')+X('.ch-shs-cmp-track.is-dot > i','background-image:none;box-shadow:0 0 0 5px rgb('+g+' / .3);')+X('.ch-shs-tbar','stroke:rgb(211 227 215 / .3);stroke-width:9px;')+X(PLAN,'border-radius:14px;')+X(HOLE,'border-radius:50%;')}},
{n:'Pegs',bold:1,w:'Scoreboard pegs: lines become rows of pegs and bars fill block by block.',
 A:function(d){var k=d?'237 231 216':'28 25 18',h='-webkit-mask:repeating-linear-gradient(90deg,#000 0 7px,transparent 7px 10px);mask:repeating-linear-gradient(90deg,#000 0 7px,transparent 7px 10px);';return X(LAB,'background:var(--lk-card);')+X(LINE,'stroke-width:8px;stroke-linecap:round;stroke-dasharray:.1 13;')+X(AVG,'stroke-dasharray:.0001 .052;stroke-width:8px;stroke-dashoffset:0;')+X(DOT,'opacity:0;')+X(END,'width:22px;height:22px;margin:-5px;border-radius:6px;')
 +X(PLOT,'background:radial-gradient(circle,rgb('+k+' / .2) 1.6px,transparent 2px) 0 0/13px 13px;')
 +X(TRACK,'height:18px;border-radius:0;box-shadow:none;background:rgb('+k+' / .17);'+h)+X(BAR,'border-radius:0;')+X('.ch-shs-cmp-track.is-dot','overflow:visible;')+X('.ch-shs-cmp-track.is-dot > i','border-radius:2px;height:18px;width:17px;')+X(PLAN,'border-radius:4px;')+X(HOLE,'border-radius:2px;')}}
];
var A=[
{n:'Today',w:'Green pill on a beige track, mint-tinted fields, brown-grey small text.'},
{n:'Ink',w:'Black for what you press, green for golf. Small text goes near black.',A:acc({p:'#1c1b18',pi:'#fefdf9',s:'#1c1b18',si:'#fefdf9',t:'#c9c2b1',ti:'#1c1b18',in:'#fefdf9',ir:'#1c1b18',lk:'#1c1b18',dp:'#f1ecdf',dpi:'#141412',ds:'#f1ecdf',dsi:'#141412',dt:'#0e120f',din:'#181d19',dir:'#d0c9b8',dlk:'#f1ecdf',num:'#141412',dnum:'#f7f2e6'})},
{n:'Fresh cut',w:'One livelier green on everything you can press. Fields turn plain stone.',A:acc({p:'#1f6b45',pi:'#ffffff',s:'#1f6b45',si:'#ffffff',t:'#d3e3d7',ti:'#0f4a2f',in:'#f8f5ed',ir:'#7d7972',lk:'#0f4a2f',dp:'#6db488',dpi:'#082b1c',ds:'#6db488',dsi:'#082b1c',dt:'#1a3024',din:'#181d19',dir:'#807b6e',dlk:'#84c9a0',num:'#155a39',dnum:'#84c9a0',r:999})},
{n:'Fine line',w:'Only the main button is filled. Picked things get a firm green outline.',A:acc({p:'#0b3a25',pi:'#f4eedd',s:'#fefdf9',si:'#0b3a25',ring:'#0b3a25',t:'transparent',tr:'rgb(28 25 18 / .45)',ti:'#3a3833',in:'transparent',ir:'#3a3833',lk:'#0f4a2f',dp:'#25734d',dpi:'#f4eedd',ds:'#181d19',dsi:'#84c9a0',dring:'#84c9a0',dt:'transparent',dtr:'rgb(237 231 216 / .45)',din:'transparent',dir:'#c4bdad',dlk:'#84c9a0',num:'#1c1b18',dnum:'#f1ecdf',r:8})},
{n:'Mint on pine',bold:1,w:'Bright mint on dark pine for whatever is live or selected.',A:acc({p:'#082b1c',pi:'#e3f5e9',s:'#7bc79a',si:'#082b1c',t:'#0b3a25',ti:'#e3f5e9',in:'#fefdf9',ir:'#0f4a2f',lk:'#0b3a25',dp:'#7bc79a',dpi:'#082b1c',ds:'#7bc79a',dsi:'#082b1c',dt:'#0a2a1b',din:'#0e120f',dir:'#6bbb8c',dlk:'#84c9a0',num:'#0b3a25',dnum:'#84c9a0',live:1})}
];
function acc(o){return function(d){var g=function(k){return d&&o['d'+k]!==undefined?o['d'+k]:o[k]};
 var t3=d?'#d0c9b8':'#3a3833',s2=d?'#e2dccd':'#2b2925';
 var rr=o.r?'border-radius:'+o.r+'px;':'';
 return T('--ch-text-secondary:'+s2+';--ch-text-tertiary:'+t3+';--ch-primary-bg:'+g('p')+';--ch-primary-bg-hover:'+g('p')+';--ch-primary-bg-press:'+g('p')+';--ch-seg-on-bg:'+g('s')+';--ch-seg-on-ink:'+g('si')+';--ch-seg-on-shadow:'+(g('ring')?'inset 0 0 0 2px '+g('ring'):'none')+';--ch-well-bg:'+g('t')+';--ch-well-shadow:'+(g('tr')?'inset 0 0 0 1.5px '+g('tr'):'none')+';')
 +R('.ch-seg:not(.ch-topbar *)','background:'+g('t')+';box-shadow:'+(g('tr')?'inset 0 0 0 1.5px '+g('tr'):'none')+';')
 +R('.ch-seg__b:not(.is-on)','color:'+g('ti')+(d?';color:#e2dccd':'')+';')
 +X('.ch-prc-tabs .ch-seg__b:not(.is-on)','color:'+(g('tr')?'#f4eedd':d?'#e2dccd':g('ti'))+';')
 +R('.ch-seg__b.is-on','color:'+g('si')+';')
 +X('.ch-shs-ctl .ch-sf__open','color:'+(d?'#e2dccd':g('ti'))+';')
 +R('.ch-seg__pill','background:'+g('s')+';box-shadow:'+(g('ring')?'inset 0 0 0 2px '+g('ring'):'none')+';')
 +'@media (min-width:901px){'+X('.ch-topbar','background:'+(d?'rgb(24 29 25 / .8)':'rgb(236 231 218 / .76)')+';-webkit-backdrop-filter:blur(20px) saturate(1.3);backdrop-filter:blur(20px) saturate(1.3);')+'}'
 +X('.ch-topbar__search,.ch-topbar .hkey','background:'+g('in')+';box-shadow:inset 0 0 0 1px '+g('ir')+';color:'+(d?'#e2dccd':'#2b2925')+';')
 +R('.ch-btn--primary','background:'+g('p')+';color:'+g('pi')+';text-shadow:none;box-shadow:none;'+rr)
 +R('.ch-btn--primary .ch-btn__kbd','color:inherit;background:transparent;')
 +R('.ch-btn--secondary',rr+'box-shadow:inset 0 0 0 1.5px '+g('lk')+';color:'+g('lk')+';background:'+(d?'transparent':'#fefdf9')+';')
 +R('.ch-btn--ghost:not(.ch-btn--on-green):not(:where(.ch-topbar *,.ch-feat *))','color:'+g('lk')+';')
 +R('.ch-input:not([aria-invalid=true]),.ch-textarea,.ch-ed__title,.ch-search,.ch-select > select','background:'+g('in')+';box-shadow:inset 0 0 0 1.5px '+g('ir')+';border-color:transparent;'+(o.r&&o.r<20?rr:''))
 +R('.ch-h-avg .ch-num,.ch-h-plan__time,.ch-shs-figline > :first-child:not(.ch-shs-feature *),.ch-sl-week__time,.ch-rs-ldr .ch-num','color:'+g('num')+';')
 +(o.live?X('.ch-sl-days li.is-today','background:#7bc79a;color:#082b1c;')+R('.ch-h-wk .is-today > span:first-child','background:#7bc79a;color:#082b1c;'):'')
}}
function build(code,dark){var m=/G(\d)-C(\d)-V(\d)-A(\d)/.exec(code||'')||[0,0,0,0,0],c4=+m[2]===4;
 return [T('--lk-card:var(--ch-card-bg);'),part('G',+m[1],dark),part('A',+m[4],dark),part('C',+m[2],dark),part('V',+m[3],dark),ENTER[+m[3]]?ENTER[+m[3]]():'',+m[3]===2?(window.CHARTS||''):'',c4&&!dark?inside(+m[3],+m[4]):''].join('\n').replace(/@@C4;/g,(window.C4TOK||'')+';')}
/* on the dark green cards, the controls and charts use their dark values */
function inside(v,a){var s=':is('+CARD+')',o=B,t=TS;P=":root:root:root [data-ui='clubhouse'] "+s+' ';TS=":root:root:root [data-ui='clubhouse'] "+s;var r=(a?A[a].A(true):'')+(v?V[v].A(true):'');P=o;TS=t;return r}
var S={G:G,C:C,V:V,A:A};
function part(l,i,dark){var o=S[l][i];if(!i)return l==='V'||l==='C'?'':'';var s=o.A?o.A(dark):(dark?o.D:o.L)+(o.X||'');return s}
/* the same rules, scoped to light or dark, ready to paste into a stylesheet */
function scoped(l,i,dark){var r=part(l,i,dark)+(l==='V'&&!dark&&ENTER[i]?ENTER[i]():'');r=r.replace(/@@C4;/g,(window.C4TOK||'')+';');var at=dark?"[data-fw-theme='dark']":":not([data-fw-theme='dark'])";return r.replace(/html\.pg-play:root:root/g,':root.ch-enter').replace(/(:root)+(?= \[data-ui)/g,function(m){return m.replace(':root',':root'+at).replace(/:root:root$/,':root')})}
window.MIX={ENTER:ENTER,S:S,build:build,part:part,scoped:scoped,inside:inside,sel:{G:'',C:CARD+','+FEAT,V:[LINE,BAR,TRACK,PLAN,HOLE].join(','),A:'.ch-btn--primary,.ch-seg,.ch-input,.ch-btn--secondary,.ch-search'}};
})();
