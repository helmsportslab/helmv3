/**
 * No pinch-zoom inside the iOS app; the web keeps it (App Store readiness, 2026-12-16).
 *
 * A page that pinches and zooms like a web page is a web-wrapper tell (Guideline 4.2), and a native screen never does.
 * The root layout's viewport (src/app/layout.tsx) stays zoomable for the web: the website is a website, and a browser
 * user may need to zoom (WCAG 1.4.4). The app's accessibility path for size is Dynamic Type instead: Clubhouse reads the
 * iPhone's Text Size and scales its type to it (src/clubhouse/lib/dynamic-type.ts, TypeScaleScript), the way a native
 * app does.
 *
 * The layout cannot tell the app from a browser without reading the request's headers, which would make every page
 * dynamic, so the app's lock is applied on the client, before first paint: the root <head> boot script that stamps
 * `data-ch-native` (SkyScript, on the shell's user agent marker) runs this too. It adds a second viewport tag with Next's
 * content plus `maximum-scale=1, user-scalable=no`, and keeps it the last viewport tag in <head>, the one WebKit applies:
 * at hydration React moves Next's tag (a hoisted <meta>, matched by its content) further down the head, and a page that
 * replaces the head (global-error) brings its own, so a watch on the head's children puts the lock back after any
 * viewport tag that arrives, with that tag's content. Next's tag is never edited: React would no longer match it and
 * would add an unlocked copy. WKWebView honours the limits because the shell leaves `ignoresViewportScaleLimits` at
 * false, so this works with the app builds already shipped: nothing native changes. The limit also stops iOS zooming into
 * a focused field; fields are 16px on a phone anyway (globals.css), the size below which iOS zooms.
 */
export const NATIVE_VIEWPORT_LOCK = 'maximum-scale=1, user-scalable=no';

/** The id of the viewport tag the boot script adds, so a second run adds nothing. */
export const NATIVE_VIEWPORT_ID = 'ch-native-viewport';

/**
 * Inline JavaScript for the boot script, run only when the user agent is the app's. Its own function, so its names never
 * meet the boot script's (the sky's `h` is the hour and its `d` a date, in the same scope). A tag that already carries the
 * lock (global-error's own, in the app) is copied as it is.
 */
export const NATIVE_VIEWPORT_BOOT =
  `(function(){try{var d=document,h=d.head;if(!h||d.getElementById('${NATIVE_VIEWPORT_ID}'))return;` +
  `var n=d.createElement('meta'),k=function(c){n.content=c&&c.indexOf('user-scalable=no')>-1?c:(c?c+', ':'width=device-width, initial-scale=1, viewport-fit=cover, ')+'${NATIVE_VIEWPORT_LOCK}'};` +
  `n.name='viewport';n.id='${NATIVE_VIEWPORT_ID}';var v=d.querySelector('meta[name="viewport"]');k(v&&v.content);h.appendChild(n);` +
  `if(window.MutationObserver)new MutationObserver(function(ms){for(var i=0;i<ms.length;i++)for(var a=ms[i].addedNodes,j=0;j<a.length;j++){var x=a[j];` +
  `if(x!==n&&x.nodeName==='META'&&x.getAttribute('name')==='viewport'){k(x.getAttribute('content'));h.appendChild(n);return}}}).observe(h,{childList:true})` +
  `}catch(e){}})();`;
