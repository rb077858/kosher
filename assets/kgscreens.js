/* The loading screen and the ad replacements, drawn by ONE piece of code in both places: the
 * portal's live preview, and the phone (packed into the app by app/build.gradle.kts, task
 * syncScreens, and served inside the browser by vpn/blockpage/PageResponder.kt).
 *
 * On the phone this runs inside pages of real websites, so everything a manager typed is escaped,
 * colours and images are checked, and nothing here depends on the page around it.
 */
(function (root) {
  "use strict";

  var LOADING = [
    { id: "orb", name: "כדור אנרגיה", bg1: "#070b16", bg2: "#1b2350", accent: "#5eead4", accent2: "#818cf8", text: "#eef2ff" },
    { id: "radar", name: "מכ״ם", bg1: "#04140f", bg2: "#0b3b2c", accent: "#34d399", accent2: "#a7f3d0", text: "#ecfdf5" },
    { id: "logo", name: "הלוגו שלכם", bg1: "#ffffff", bg2: "#e6edff", accent: "#3b6bff", accent2: "#12c597", text: "#0e1726" },
    { id: "wave", name: "גלים", bg1: "#0b2447", bg2: "#19376d", accent: "#a5d7e8", accent2: "#576cbc", text: "#f3fbff" },
    { id: "minimal", name: "מינימלי", bg1: "#ffffff", bg2: "#ffffff", accent: "#0e1726", accent2: "#9aa8bf", text: "#0e1726" }
  ];
  var ADS = [
    { id: "image", name: "תמונה", bg1: "#ffffff", bg2: "#ffffff", accent: "#3b6bff", accent2: "#12c597", text: "#0e1726" },
    { id: "card", name: "הודעה", bg1: "#3b6bff", bg2: "#12c597", accent: "#ffffff", accent2: "#ffffff", text: "#ffffff" },
    { id: "quote", name: "פתגם", bg1: "#fff8ec", bg2: "#fdeccb", accent: "#b7791f", accent2: "#d69e2e", text: "#4a3410" },
    { id: "clean", name: "נקי", bg1: "#f4f6fa", bg2: "#f4f6fa", accent: "#9aa8bf", accent2: "#c7d0de", text: "#6b7a92" }
  ];
  var TEXTS = {
    loading: { title: "בודק את האתר", subtitle: "עוד רגע והדף ייפתח" },
    ad: { title: "כאן הייתה פרסומת", subtitle: "" },
    quote: { title: "איזהו חכם? הלומד מכל אדם", subtitle: "פרקי אבות ד, א" }
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function color(v, fallback) { return /^#[0-9a-f]{6}$/i.test(v || "") ? v : fallback; }
  function image(v) { return /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+\/=]+$/i.test(v || "") ? v : ""; }

  /** The saved settings with the template's own look for whatever wasn't changed. */
  function full(kind, cfg) {
    cfg = cfg || {};
    var list = kind === "ad" ? ADS : LOADING, t = list[0], i;
    for (i = 0; i < list.length; i++) if (list[i].id === cfg.template) t = list[i];
    var words = kind === "ad" ? (t.id === "quote" ? TEXTS.quote : TEXTS.ad) : TEXTS.loading;
    return {
      template: t.id,
      bg1: color(cfg.bg1, t.bg1), bg2: color(cfg.bg2, t.bg2),
      accent: color(cfg.accent, t.accent), accent2: color(cfg.accent2, t.accent2), text: color(cfg.text, t.text),
      title: String(cfg.title == null ? words.title : cfg.title).slice(0, 80),
      subtitle: String(cfg.subtitle == null ? words.subtitle : cfg.subtitle).slice(0, 160),
      image: image(cfg.image), steps: cfg.steps !== false
    };
  }

  var SHIELD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/><path d="M9.5 12.5l1.8 1.8 3.6-3.8"/></svg>';

  var LOADING_CSS =
    "*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%}" +
    "body{background:linear-gradient(160deg,var(--bg1),var(--bg2));color:var(--t);font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans Hebrew',Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;min-height:100svh;overflow:hidden}" +
    "main{position:relative;width:min(400px,100%);padding:24px;text-align:center;z-index:1}" +
    ".art{position:relative;width:180px;height:180px;margin:0 auto 30px;display:grid;place-items:center}" +
    ".art img{max-width:96px;max-height:96px;object-fit:contain;display:block}.art svg{width:46px;height:46px;color:var(--a)}" +
    "h1{font-size:25px;font-weight:800;line-height:1.3;overflow-wrap:anywhere}.sub{margin-top:6px;font-size:15.5px;opacity:.75;line-height:1.5;overflow-wrap:anywhere}" +
    ".host{display:inline-block;max-width:100%;margin-top:14px;padding:6px 14px;border-radius:999px;border:1px solid color-mix(in srgb,var(--t) 16%,transparent);background:color-mix(in srgb,var(--t) 7%,transparent);font:500 14px ui-monospace,Consolas,monospace;direction:ltr;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".bar{height:4px;border-radius:4px;margin:22px auto 0;max-width:260px;background:color-mix(in srgb,var(--t) 12%,transparent);overflow:hidden}.bar i{display:block;height:100%;width:12%;border-radius:4px;background:linear-gradient(90deg,var(--a),var(--b));transition:width .7s cubic-bezier(.2,0,0,1)}" +
    ".step{margin-top:12px;font-size:13.5px;opacity:.7;min-height:20px}" +
    "@keyframes spin{to{transform:rotate(360deg)}}@keyframes breathe{50%{transform:scale(1.07)}}" +
    "@media (prefers-reduced-motion:reduce){*{animation-duration:0s!important;animation-iteration-count:1!important;transition:none!important}}";

  var LOADING_ART = {
    orb: {
      css: ".ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(transparent 0 55%,var(--a) 75%,var(--b) 100%);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));animation:spin 1.6s linear infinite}" +
        ".r2{inset:16px;animation-duration:2.6s;animation-direction:reverse;opacity:.7}.r3{inset:32px;animation-duration:4s;opacity:.45}" +
        ".core{width:84px;height:84px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:color-mix(in srgb,var(--b) 22%,var(--bg1));box-shadow:0 0 60px color-mix(in srgb,var(--b) 50%,transparent);animation:breathe 2.2s ease-in-out infinite}.core img{max-width:56px;max-height:56px}",
      html: function (pic) { return '<div class="ring"></div><div class="ring r2"></div><div class="ring r3"></div><div class="core">' + pic + "</div>"; }
    },
    radar: {
      css: ".art{border-radius:50%;border:1px solid color-mix(in srgb,var(--a) 45%,transparent);overflow:hidden;background:repeating-radial-gradient(circle,transparent 0 29px,color-mix(in srgb,var(--a) 28%,transparent) 29px 30px)}" +
        ".sweep{position:absolute;inset:0;background:conic-gradient(transparent 0 72%,color-mix(in srgb,var(--a) 75%,transparent));animation:spin 2s linear infinite}" +
        ".dot{position:absolute;width:9px;height:9px;border-radius:50%;background:var(--b);box-shadow:0 0 12px var(--b);animation:blip 2s infinite}@keyframes blip{0%,100%{opacity:0}25%{opacity:1}}.core{position:relative}",
      html: function (pic) { return '<div class="sweep"></div><i class="dot" style="top:32%;left:66%"></i><i class="dot" style="top:68%;left:28%;animation-delay:.9s"></i><div class="core">' + pic + "</div>"; }
    },
    logo: {
      css: ".halo{position:absolute;inset:18px;border-radius:44px;background:linear-gradient(135deg,var(--a),var(--b));opacity:.22;animation:halo 2s ease-out infinite}.h2{animation-delay:1s}@keyframes halo{0%{transform:scale(.75);opacity:.35}100%{transform:scale(1.25);opacity:0}}" +
        ".core{position:relative;width:124px;height:124px;border-radius:34px;display:grid;place-items:center;background:#fff;box-shadow:0 20px 45px -18px color-mix(in srgb,var(--a) 60%,transparent);animation:breathe 2.4s ease-in-out infinite}",
      html: function (pic) { return '<div class="halo"></div><div class="halo h2"></div><div class="core">' + pic + "</div>"; }
    },
    wave: {
      css: ".bars{display:flex;gap:9px;align-items:center;height:110px}.bars i{width:11px;height:100%;border-radius:11px;background:linear-gradient(var(--a),var(--b));animation:wv 1.1s ease-in-out infinite}" +
        ".bars i:nth-child(2){animation-delay:.12s}.bars i:nth-child(3){animation-delay:.24s}.bars i:nth-child(4){animation-delay:.36s}.bars i:nth-child(5){animation-delay:.48s}.bars i:nth-child(6){animation-delay:.6s}.bars i:nth-child(7){animation-delay:.72s}@keyframes wv{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}" +
        ".art{height:auto;min-height:120px;gap:18px}",
      html: function (pic, own) { return (own ? pic : "") + '<div class="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>'; }
    },
    minimal: {
      css: ".art{width:64px;height:64px;margin-bottom:22px}.sp{width:44px;height:44px;border-radius:50%;border:3px solid color-mix(in srgb,var(--a) 15%,transparent);border-top-color:var(--a);animation:spin .8s linear infinite}.bar{display:none}h1{font-size:21px;font-weight:700}",
      html: function (pic, own) { return own ? pic : '<div class="sp"></div>'; }
    }
  };

  var STEPS = { queued: ["מתחיל בדיקה", 20], fetch: ["קורא את האתר", 48], ai: ["בינה מלאכותית בודקת את התוכן", 78], open: ["פותח את האתר", 60], done: ["הכל תקין", 100] };

  function vars(c) { return ":root{--bg1:" + c.bg1 + ";--bg2:" + c.bg2 + ";--a:" + c.accent + ";--b:" + c.accent2 + ";--t:" + c.text + "}"; }
  function line(tag, cls, key, value, edit) {
    if (!value && !edit) return "";
    return "<" + tag + ' class="' + cls + '"' + (edit ? ' data-edit="' + key + '" contenteditable="plaintext-only" spellcheck="false"' : "") + ">" + esc(value) + "</" + tag + ">";
  }

  function loadingParts(cfg, o) {
    var c = full("loading", cfg), art = LOADING_ART[c.template];
    var pic = c.image ? '<img alt="" src="' + c.image + '">' : SHIELD;
    return {
      css: vars(c) + LOADING_CSS + art.css,
      html: '<main><div class="art">' + art.html(pic, !!c.image) + "</div>" + line("h1", "", "title", c.title, o.edit) + line("div", "sub", "subtitle", c.subtitle, o.edit) +
        (o.host ? '<div class="host">' + esc(o.host) + "</div>" : "") +
        (c.steps ? '<div class="bar"><i id="kgBar"></i></div><div class="step" id="kgStep">' + STEPS.queued[0] + "</div>" : "") + "</main>"
    };
  }

  var AD_CSS =
    "*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%}body{overflow:hidden;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans Hebrew',Arial,sans-serif;color:var(--t);background:linear-gradient(135deg,var(--bg1),var(--bg2))}" +
    ".ad{width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:12px;padding:6px 14px;text-align:center}.ad .w{min-width:0}" +
    ".ad .lg{height:min(64px,70%);max-width:30%;object-fit:contain}.ad b{display:block;font-size:clamp(13px,4.6vmin + 6px,26px);line-height:1.25;overflow-wrap:anywhere}.ad span{display:block;font-size:clamp(11px,2.6vmin + 6px,16px);opacity:.85;margin-top:3px;overflow-wrap:anywhere}";

  function adParts(cfg, o) {
    var c = full("ad", cfg), css = vars(c) + AD_CSS;
    if (c.template === "image" && c.image) {
      return { css: css + "img.f{width:100%;height:100%;object-fit:contain;display:block}", html: '<img class="f" alt="" src="' + c.image + '">' };
    }
    if (c.template === "quote") css += ".ad{border:2px solid var(--a);border-radius:12px}.ad b{font-family:'Frank Ruhl Libre','Noto Serif Hebrew',Georgia,serif}.ad span{color:var(--a)}";
    if (c.template === "clean") css += ".ad{border:1px dashed var(--b);border-radius:12px}.ad b{font-weight:500;font-size:clamp(12px,3vmin + 6px,16px)}";
    return {
      css: css,
      html: '<div class="ad">' + (c.image ? '<img class="lg" alt="" src="' + c.image + '">' : "") + '<div class="w">' + line("b", "", "title", c.title, o.edit) + line("span", "", "subtitle", c.subtitle, o.edit) + "</div></div>"
    };
  }

  /** A whole HTML page: kind "loading" or "ad". opts: {host, edit}. */
  function doc(kind, cfg, opts) {
    var o = opts || {}, p = kind === "ad" ? adParts(cfg, o) : loadingParts(cfg, o);
    return '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
      p.css + (o.edit ? "[data-edit]{outline:1px dashed color-mix(in srgb,var(--t) 40%,transparent);outline-offset:4px;border-radius:6px;cursor:text;min-height:1.2em}[data-edit]:focus{outline:2px solid var(--a)}" : "") +
      "</style></head><body>" + p.html + "</body></html>";
  }

  /** On the phone: draws the loading screen in this page, and follows the check until the site may open. */
  function runLoading(cfg, o) {
    var p = loadingParts(cfg, { host: o.host }), d = document;
    var st = d.createElement("style"); st.textContent = p.css; d.head.appendChild(st);
    d.body.innerHTML = p.html;
    // The browser may still hold the old address for a moment and land here again: carry on where
    // the previous round stopped instead of starting the wait over.
    var key = "kgLoadingSince", now = Date.now(), since = now;
    try {
      var was = +sessionStorage.getItem(key);
      if (was && now - was < 20000) since = was; else sessionStorage.setItem(key, String(now));
    } catch (e) { /* storage off */ }
    function show(s) {
      var x = STEPS[s] || STEPS.queued, b = d.getElementById("kgBar"), t = d.getElementById("kgStep");
      if (b) b.style.width = x[1] + "%";
      if (t) t.textContent = x[0];
    }
    function open(state) {
      show(state === "allow" ? "done" : "queued");
      var wait = state === "allow" ? Math.max(350, o.minMs - (Date.now() - since)) : 150;
      setTimeout(function () { location.replace(location.href); }, wait);
    }
    function poll() {
      fetch(o.statusPath + "?n=" + Date.now(), { cache: "no-store" }).then(function (r) {
        // Not our answer: the real site is already reachable.
        if (r.headers.get("x-kg") !== "1") { open("allow"); return null; }
        return r.json();
      }).then(function (s) {
        if (!s) return;
        if (s.state !== "pending") { open(s.state); return; }
        show(s.stage); setTimeout(poll, 700);
      }).catch(function () { setTimeout(poll, 1200); });
    }
    show(o.checking ? "queued" : "open");
    setTimeout(poll, 250);
  }

  /** On the phone, instead of a blocked ad script: puts the replacement in the page's empty ad slots. */
  function fillAds(cfg) {
    if (root.__kgAds) return; root.__kgAds = 1;
    var SLOTS = 'ins.adsbygoogle,[id^="div-gpt-ad"],[id^="google_ads_iframe"][id$="container__"],[data-ad-slot],[data-google-query-id]';
    function run() {
      var list = document.querySelectorAll(SLOTS), i, n = 0;
      for (i = 0; i < list.length && n < 12; i++) {
        var el = list[i];
        if (el.getAttribute("data-kg") || (el.parentElement && el.parentElement.closest("[data-kg]"))) continue;
        var w = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0;
        if (w < 100) continue;
        var h = el.clientHeight;
        if (h < 40) h = w > 600 ? 90 : w < 340 ? 100 : 120;
        el.setAttribute("data-kg", "1");
        var f = document.createElement("iframe");
        f.setAttribute("sandbox", "");
        f.title = "";
        f.style.cssText = "display:block;border:0;width:100%;height:" + Math.min(h, 400) + "px;border-radius:12px";
        f.srcdoc = doc("ad", cfg);
        el.innerHTML = ""; el.style.display = "block"; el.appendChild(f); n++;
      }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
    setTimeout(run, 1200); setTimeout(run, 4000);
  }

  var api = { LOADING: LOADING, ADS: ADS, full: full, doc: doc, runLoading: runLoading, fillAds: fillAds };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.KGScreens = api;
})(typeof window !== "undefined" ? window : globalThis);
