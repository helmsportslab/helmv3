import { NATIVE_APP_UA_MARKER } from '@/lib/auth/session-idle-shared';
import { INTRO_BOOT_ATTR, INTRO_SEEN_KEY, INTRO_SKIP_PARAMS } from './first-run';
import { SKY_KEYS } from './scene-sky';

/**
 * The sign-in's sky before first paint. The server has no viewer clock, so the course still, the wordmark and the
 * sheet painted as day until hydration and then turned to night (owner, 2026-10-15: "still hot reloads day always,
 * then switches to night"). This runs in the root <head> on a hard load of /golf/login or /golf/welcome, works out the
 * hour from the viewer's clock plus the sun's offset this device last saw (SceneMount stores it), and stamps on <html>
 * what SceneMount, SignIn and auth.css would draw for it: the still's wash (--ch-au-wash-bg, --ch-au-wash-a), the
 * sheet's tint (--ch-au-paper) and the dark wordmark (data-ch-au-dark). SceneMount clears them once React has the
 * real hour. It lives in the root head for the reason ThemeScript does: a script in a nested layout is rendered by
 * React on a soft navigation, where it never runs (a soft navigation already knows the hour on its first frame).
 *
 * The maths mirror skyAt, posterWash, isDarkSky and paperTint (scene-sky.ts, SceneMount.tsx) over the same keyframes;
 * auth-sky-script.test.ts runs this script against them.
 */
export const SKY_OFFSET_KEY = 'ch-au-sky-offset';

const SCRIPT_UNSAFE: Record<string, string> = { '<': '\\u003C', '>': '\\u003E', '/': '\\u002F', '\u2028': '\\u2028', '\u2029': '\\u2029' };

/**
 * JSON that is safe inside an inline <script>: nothing in it can close the tag ("</script>") or open a comment, and the
 * two line separators JavaScript reads as line ends are escaped. Each escape is the same value to JSON.parse and to
 * the script, so the data reads back unchanged.
 */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/[<>/\u2028\u2029]/g, (ch) => SCRIPT_UNSAFE[ch] ?? ch);
}

const KEYS = scriptJson(SKY_KEYS.map((k) => [k.h, k.top, k.amb, k.ambA, k.stars]));

/**
 * The Clubhouse sign in (the front door) is prerendered behind /golf's route boundary, which the server leaves showing
 * its fallback, the dashboard skeleton, until the sign in's own markup is swapped in further down the document; Safari
 * paints in between. That skeleton was the "day" the sign in opened on (owner, 2026-10-15: "still hot reloads day
 * always, then switches to night"; the preview's HTML at 11pm). So the front door's boot hides it and paints the
 * hour's sky instead, until the document has been read (by then the swap has run).
 */
const BOOT_COVER =
  "r.setAttribute('data-ch-au-boot','');s.setProperty('--ch-au-boot-sky','linear-gradient(to bottom, '+top+', '+amb+')');" +
  "var st=document.createElement('style');st.id='ch-au-boot';" +
  "st.textContent='html[data-ch-au-boot]{background:var(--ch-au-boot-sky)}html[data-ch-au-boot] body{background:transparent!important}html[data-ch-au-boot] [data-ch-boot-skeleton]{visibility:hidden!important}';" +
  "document.head.appendChild(st);" +
  "document.addEventListener('DOMContentLoaded',function(){r.removeAttribute('data-ch-au-boot');s.removeProperty('--ch-au-boot-sky');st.remove()});";

/**
 * The App Store build, stamped before first paint on every hard load (`data-ch-native` on <html>): the front door's links
 * the app leaves out (`data-ch-web-only`) are hidden from the first frame, instead of painted and then removed once React
 * knows (useNativeShell). The shell marks its user agent (capacitor.config.ts, appendUserAgent).
 */
const NATIVE_STAMP = `try{if(navigator.userAgent.indexOf(${scriptJson(NATIVE_APP_UA_MARKER)})>-1)document.documentElement.setAttribute('data-ch-native','')}catch(e){}`;

/**
 * The app's first run (first-run.ts): when sign in will open on the welcome, <html> says so before first paint, and
 * auth.css keeps the sign-in sheet's contents hidden until React draws the welcome in its place (SignIn clears it), so
 * sign in is never painted and then swapped out. The same test SignIn makes: the app's user agent, no welcome seen on
 * this device, and nothing in the address that asks for something else.
 */
const INTRO_STAMP =
  `try{if(p=='/golf/login'&&navigator.userAgent.indexOf(${scriptJson(NATIVE_APP_UA_MARKER)})>-1&&localStorage.getItem(${scriptJson(INTRO_SEEN_KEY)})!=='1'){` +
  `var u=new URLSearchParams(location.search);if(!${scriptJson(INTRO_SKIP_PARAMS)}.some(function(k){return u.has(k)}))document.documentElement.setAttribute(${scriptJson(INTRO_BOOT_ATTR)},'')}}catch(e){}`;

/** The boot script: the hour's sky, and the cover that keeps the route skeleton hidden until the sign in is read. */
export function skyBoot(): string {
  return `(function(){${NATIVE_STAMP}try{var p=location.pathname;if(p!='/golf/login'&&p!='/golf/welcome')return;${INTRO_STAMP}var K=${KEYS},d=new Date(),o=0;try{o=parseFloat(localStorage.getItem('${SKY_OFFSET_KEY}'))||0}catch(e){}var h=d.getHours()+d.getMinutes()/60+o;h=((h%24)+24)%24;var i=0;while(K[i+1][0]<h)i++;var a=K[i],b=K[i+1],t=(h-a[0])/(b[0]-a[0]);t=t*t*(3-2*t);function c(x){return[1,3,5].map(function(j){return parseInt(x.slice(j,j+2),16)})}function m(x,y){var f=c(x),g=c(y);return'#'+f.map(function(v,j){return('0'+Math.round(v+(g[j]-v)*t).toString(16)).slice(-2)}).join('')}var top=m(a[1],b[1]),amb=m(a[2],b[2]),A=a[3]+(b[3]-a[3])*t,S=a[4]+(b[4]-a[4])*t,r=document.documentElement,s=r.style;s.setProperty('--ch-au-wash-bg','linear-gradient(to bottom, '+top+', '+amb+')');s.setProperty('--ch-au-wash-a',String(Math.min(0.88,Math.round(A*1.4*100)/100)));if(A>0.3)r.setAttribute('data-ch-au-dark','');${BOOT_COVER}if(A>=0.02){var q=c(S>0.6?'#e8b46a':amb);s.setProperty('--ch-au-paper','rgb('+q[0]+' '+q[1]+' '+q[2]+' / '+Math.round(Math.min(0.06,0.02+A*0.06)*1000)/1000+')')}}catch(e){}})();`;
}

export const SKY_BOOT = skyBoot();

/** Clears what SKY_BOOT stamped, once React draws the real hour. */
export function clearSkyBoot(): void {
  const root = document.documentElement;
  root.style.removeProperty('--ch-au-wash-bg');
  root.style.removeProperty('--ch-au-wash-a');
  root.style.removeProperty('--ch-au-paper');
  root.removeAttribute('data-ch-au-dark');
  root.removeAttribute('data-ch-au-boot');
  root.style.removeProperty('--ch-au-boot-sky');
  document.getElementById('ch-au-boot')?.remove();
}

export function SkyScript() {
  return <script dangerouslySetInnerHTML={{ __html: SKY_BOOT }} />;
}
