// KosherGuard management portal. Super admins (SUPER_ADMINS) manage institutions and their
// managers; institution managers manage their own devices, policy, staff and unlock codes.
// Data model and access rules: firebase/firestore.rules.
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, connectAuthEmulator,
  initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, getAdditionalUserInfo, deleteUser,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  orderBy, limit, onSnapshot, writeBatch, serverTimestamp, Timestamp, getCountFromServer, connectFirestoreEmulator,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
// Loaded with this file's own ?v=, so they always match it. A plain import could get a copy the browser
// kept from an older version; one missing name there stops the whole portal from starting.
const BUILD = new URL(import.meta.url).search;
const [{ FIREBASE_CONFIG, GATEWAY_URL, SUPER_ADMINS, ONLINE_WINDOW_MS }, { newMasterSecret, randomToken, computeUnlockCode, makeSlotKey }] =
  await Promise.all([import("../assets/config.js" + BUILD), import("../assets/kgcrypto.js" + BUILD)]);

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
auth.languageCode = "he";
const db = getFirestore(app);
// Local testing against `firebase emulators:start`: open the portal with ?emu on localhost.
if (location.hostname === "localhost" && new URLSearchParams(location.search).has("emu")) {
  connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "localhost", 8080);
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CATALOG = DEFAULT_CATALOG;
const appLabel = (pkg) => APP_NAMES[pkg] || pkg;

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15 6.7L3 16M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M3 21v-5h5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0zM7 6H3v2a4 4 0 0 0 4 4M17 6h4v2a4 4 0 0 1-4 4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  home: '<path d="M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
  store: '<path d="M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V9zM5 13v8h14v-8M10 21v-5h4v5"/>',
  spark: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
};
const ic = (name, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${ICONS[name] || ""}</svg>`;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function toast(msg, isErr = false) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.toggle("err", isErr);
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), isErr ? 4200 : 2200);
}
function fail(err) {
  console.error(err);
  const msg = err?.code === "permission-denied" ? "אין הרשאה לפעולה הזו" : (err?.message || String(err));
  toast(msg, true);
}
function copy(text) {
  navigator.clipboard.writeText(text).then(() => toast("הועתק"), () => toast("ההעתקה נכשלה", true));
}
const ms = (v) => (v instanceof Timestamp ? v.toMillis() : typeof v === "number" ? v : v?.toMillis ? v.toMillis() : 0);

// The real time. Timestamps here (lastSeen…) are Firebase's server time, but this computer's clock
// may be off: one that ran 40 s fast showed every AI server as "off, seen 40 s ago". The site's
// own Date header gives the offset once (±1 s, plenty for "seen N seconds ago").
let CLOCK_OFFSET = 0;
const now = () => Date.now() + CLOCK_OFFSET;
(async () => {
  try {
    const t0 = Date.now();
    const res = await fetch("build.json?clock=" + t0, { method: "HEAD", cache: "no-store" });
    const server = Date.parse(res.headers.get("date") || "");
    if (server) CLOCK_OFFSET = server + 500 - (t0 + Date.now()) / 2; // Date is whole seconds: +½s
  } catch { /* keep the local clock */ }
})();
function ago(v) {
  const t = ms(v);
  if (!t) return "אף פעם";
  const s = Math.max(0, (now() - t) / 1000);
  if (s < 60) return "עכשיו";
  if (s < 3600) return `לפני ${Math.round(s / 60)} דק'`;
  if (s < 86400) return `לפני ${Math.round(s / 3600)} שע'`;
  return `לפני ${Math.round(s / 86400)} ימים`;
}
const fmtTime = (t) => new Date(t).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
const fmtDateTime = (t) => (t ? new Date(ms(t)).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }) : "—");
const minutesToTime = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const timeToMinutes = (v) => { const [h, m] = v.split(":").map(Number); return h * 60 + m; };
const isOnline = (d) => now() - ms(d.lastSeen) < ONLINE_WINDOW_MS;
const isLive = (d) => ms(d.liveUntil) > now();
/** The permission an alert is about ("deviceAdmin"), or "" for a one-time event. Versions before 4.1 sent only the text. */
const alertPermission = (a) => a?.permission || (/^הרשאת מנהל מכשיר בוטלה/.test(a?.text || "") ? "deviceAdmin" : "");
/**
 * The phone's last alert. One about a permission stays until the phone itself reports that the
 * permission is back (or the institution chose to do without it); nobody can dismiss it. Any other
 * is an event with nothing to detect: it goes when a manager marks it as handled, or after a day.
 */
function openAlert(d) {
  const a = d.lastAlert;
  const perm = alertPermission(a);
  if (perm) {
    if ((d.protectionSkipped || []).includes(perm)) return false;
    // A report from the very moment of the alert may still say "on" (Android switches it off a few seconds later).
    return !(d.protection?.[perm] === true && ms(d.lastSeen) - ms(a.at) > 25_000);
  }
  return !!(a?.text && a.at && now() - ms(a.at) < 24 * 3600e3 && ms(a.at) > ms(d.alertHandledAt));
}
function deviceIssues(d) {
  const out = [];
  if (d.filteringEnabled === false) out.push("הסינון כבוי");
  const p = d.protection || {};
  if (p.accessibility === false) out.push("שירות הנגישות כבוי");
  if (p.vpn === false) out.push("ה-VPN כבוי");
  if (p.deviceAdmin === false) out.push("הרשאת מנהל מכשיר בוטלה");
  if (p.overlay === false) out.push("הצגה מעל אפליקציות כבויה");
  if (p.usage === false) out.push("גישה לנתוני שימוש כבויה");
  if (p.notifications === false) out.push("ההתראות כבויות");
  if (p.clock === false) out.push("השעה שונתה");
  if (d.replacedLater) out.push("האפליקציה נמחקה ונרשמה מחדש");
  if (d.localChanges?.length) out.push("שונה ידנית בטלפון: " + localChangesText(d));
  // Reported by the phone the moment it happened (admin revoked, a data-wipe attempt, …).
  const alert = d.lastAlert;
  if (openAlert(d) && !out.some((x) => alert.text.startsWith(x))) {
    out.push(`${alert.text} (${ago(alert.at)})`);
  }
  // Silent for hours: off, no internet — or the app was removed / its data wiped.
  if (d.lastSeen && now() - ms(d.lastSeen) > SILENT_MS) out.push("לא מדווח " + ago(d.lastSeen).replace("לפני ", "") + " — ייתכן שהאפליקציה הוסרה");
  return out;
}
const SILENT_MS = 2 * 60 * 60 * 1000;

// Settings changed on the phone itself (during an admin unlock) — reported as localChanges keys.
const LOCAL_CHANGE_LABELS = {
  profileId: "חבילת סינון", customCategoryIds: "קטגוריות", customAppPackages: "אפליקציות חסומות",
  filteringEnabled: "הסינון", playStore: "Google Play", blockedDomains: "אתרים חסומים", allowedDomains: "אתרים פתוחים תמיד",
  skipPermissions: "הרשאות", filterMode: "סינון אתרים", aiBlocked: "סינון חכם", aiOffline: "סינון חכם",
  adBlock: "חוסם פרסומות", aiStrict: "סינון חכם", // phones on versions before 4.1
  dnsServer: "שרת DNS", vpnEnabled: "סינון אתרים", downtimeEnabled: "שעות שינה", downtimeStartMinutes: "שעות שינה",
  downtimeEndMinutes: "שעות שינה", dailyDeviceLimitEnabled: "מגבלת זמן", dailyDeviceLimitMinutes: "מגבלת זמן",
  essentialCountsTowardTime: "ספירת זמן", autoUpdate: "עדכון אוטומטי", blockApkInstall: "התקנת קובצי APK",
};

function localChangesText(d) {
  const labels = [...new Set((d.localChanges || []).map((k) => LOCAL_CHANGE_LABELS[k] || k))];
  const profile = (d.localChanges || []).includes("profileId") && CATALOG.profiles.find((p) => p.id === d.profileId);
  return labels.map((l) => (l === "חבילת סינון" && profile ? `${l} (${profile.title})` : l)).join(", ");
}

/**
 * The same physical phone (same androidId — it survives uninstalling and wiping the app)
 * registered more than once: every record but the newest belongs to the wiped installation.
 */
// A phone turned into a demo phone from the app's developer menu (it reports demo: true): shown
// under fixed demo details, never the real ones, and marked "מכשיר דמו". The phone can't go back
// on its own: only removing it from the institution and registering it again ends it.
const DEMO_DEVICE = { studentName: "מכשיר דמו", className: "דמו", manufacturer: "Demo", model: "Device" };
const demoView = (d) => (d.demo === true ? { ...d, ...DEMO_DEVICE } : d);
const demoPill = (d) => (d.demo === true ? '<span class="pill blue">מכשיר דמו</span>' : "");

function markReRegistered(devices) {
  const byPhone = {};
  devices.forEach((d) => { if (d.androidId) (byPhone[d.androidId] ||= []).push(d); });
  Object.values(byPhone).filter((g) => g.length > 1).forEach((g) => {
    g.sort((a, b) => ms(b.enrolledAt) - ms(a.enrolledAt)).slice(1).forEach((d) => { d.replacedLater = true; });
  });
  return devices;
}

const policyIdOf = (id) => S.devices.find((d) => d.id === id)?.policyId || id;

/**
 * "חיבור מחדש": a one-time code (24 hours) that re-attaches a wiped phone to this record — same
 * name, class, quota slot, personal blocks and offline-unlock label. The rules check the ticket
 * (institutions/{inst}/reconnect/{deviceId}); the phone deletes it, and this record, when it uses it.
 */
async function reconnectDevice(d) {
  const keys = await getKeys();
  if (!keys) return;
  const token = randomToken(16);
  try {
    await setDoc(doc(db, "institutions", S.inst.id, "reconnect", d.id), {
      token, slot: String(d.slot), expiresAt: Timestamp.fromMillis(now() + 24 * 3600e3),
      createdAt: serverTimestamp(), createdBy: S.email,
    });
  } catch (e) { return fail(e); }
  const payload = JSON.stringify({
    kgSettings: 1,
    masterSecret: keys.masterSecret,
    settings: {},
    cloud: {
      p: FIREBASE_CONFIG.projectId, i: S.inst.id, n: S.inst.name,
      r: { d: d.id, k: token, s: String(d.slot), l: d.label, sn: d.demo === true ? "" : d.studentName || "", c: d.demo === true ? "" : d.className || "", pid: d.policyId || d.id },
    },
  });
  // The same ticket as a link the student can get by message. Unlike the QR it carries no master
  // secret (the phone fetches its slot's unlock key, cloud/SlotKey), and everything after "#" stays
  // in the browser: the name and the one-time token never reach the server.
  const link = reconnectLink(S.inst.id, d, token);
  openModal(`חיבור מחדש · ${d.studentName || d.label}`, `
    <div class="stack" style="gap:8px">
      <b>קישור לשליחה לתלמיד</b>
      <p class="muted small" style="margin:0">שולחים לתלמיד (בוואטסאפ, SMS או מייל). הוא פותח אותו בטלפון, מתקין את האפליקציה אם צריך, ולוחץ "חיבור מחדש". בלי להקליד שם וכיתה.</p>
      <div style="display:flex;gap:8px"><input class="input ltr" id="rcLink" readonly value="${esc(link)}" style="flex:1;min-width:0">
        <button class="btn sm" type="button" id="rcCopy">${ic("copy")}העתקה</button>
        ${navigator.share ? `<button class="btn sm ghost" type="button" id="rcShare">${ic("msg")}שיתוף</button>` : ""}</div>
    </div>
    <details class="faq" style="margin:0"><summary>או ברקוד, כשהטלפון לידכם</summary>
      <div class="qr-box" id="rcQr"></div>
      <ol class="steps" style="gap:8px">
        <li><h4>בטלפון</h4><p>פותחים את מסנן כשר ← "רישום למוסד הלימודים" ← <b>"חיבור מחדש"</b> (בלי להקליד שם וכיתה).</p></li>
        <li><h4>סורקים</h4><p>את הברקוד הזה. הטלפון חוזר לרשומה של התלמיד, עם כל ההגדרות שלו.</p></li>
      </ol>
      <p class="muted small" style="margin:0">הברקוד מכיל את מפתח מוסד הלימודים: אל תשלחו אותו לתלמיד (את הקישור כן).</p></details>
    <p class="muted small" style="margin:0">הקישור והברקוד טובים לפעם אחת, במשך 24 שעות. יצירת קישור חדש מבטלת את הקודם.</p>`,
  async () => {}, "סגירה");
  $("rcLink").onclick = (e) => e.target.select();
  $("rcCopy").onclick = () => (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject())
    .then(() => toast("הקישור הועתק"), () => { $("rcLink").select(); document.execCommand("copy"); toast("הקישור הועתק"); });
  const share = $("rcShare");
  if (share) share.onclick = () => navigator.share({ title: "חיבור מחדש למסנן כשר", text: "הקישור לחיבור הטלפון מחדש:", url: link }).catch(() => {});
  try { $("rcQr").innerHTML = makeQr(payload).createSvgTag({ cellSize: 5, margin: 6 }); }
  catch { $("rcQr").textContent = "לא ניתן ליצור ברקוד"; }
}

/** A student's "חיבור מחדש" link: the join page, with the reconnect ticket after the "#" (see the app's SettingsQrCodec.parseJoinLink). */
function reconnectLink(instId, d, token) {
  const demo = d.demo === true;
  const part = { r: d.id, k: token, s: String(d.slot), l: d.label || "", p: d.policyId || d.id,
    n: demo ? "" : d.studentName || "", c: demo ? "" : d.className || "" };
  return `${SITE_URL}/join/?i=${encodeURIComponent(instId)}&re=1#` +
    Object.entries(part).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}
const PERMS = {
  monitoring: ["ניטור פעילות", "צפייה באתרים ובאפליקציות שהתלמיד השתמש בהם"],
  liveView: ["צפייה חיה", "עדכון מצב המכשיר כל כמה שניות לפי בקשה"],
  remoteCommands: ["פקודות מרחוק", "שחרור אפליקציה, סנכרון, נעילה והודעות"],
  editPolicy: ["עריכת מדיניות", "שינוי מה חסום במכשירי מוסד הלימודים"],
  manageStaff: ["ניהול צוות", "הוספת אנשי צוות נוספים למוסד הלימודים"],
};
const DEFAULT_SETTINGS = {
  profileId: "recommended", customCategoryIds: [], customAppPackages: [], filteringEnabled: true,
  downtimeEnabled: false, downtimeStartMinutes: 22 * 60, downtimeEndMinutes: 7 * 60,
  dailyDeviceLimitEnabled: false, dailyDeviceLimitMinutes: 120, essentialAppPackages: [],
  blockedDomains: [], allowedDomains: [], filterMode: "standard", adBlock: true, dnsServer: "", vpnEnabled: true, essentialCountsTowardTime: false, autoUpdate: false,
  playStore: "open", kosherStore: true, blockApkInstall: false, skipPermissions: [],
};
/** Permissions the app asks for: id (guard/Needed in the app), name, what is lost without it. */
const PERMISSIONS = [
  ["accessibility", "שירות נגישות", "בלעדיה אין חסימת אפליקציות, זמני מסך והגנה על ההגדרות"],
  ["deviceAdmin", "מנהל מכשיר", "בלעדיה אפשר להסיר את האפליקציה, ולא תגיע התראה על כך"],
  ["vpn", "סינון אתרים (VPN)", "בלעדיה אין סינון אתרים"],
  ["usage", "נתוני שימוש", "בלעדיה אין ספירת זמן ומגבלות זמן"],
  ["overlay", "הצגה מעל אפליקציות", "בלעדיה אין מסך נעילה כששירות הנגישות כבוי"],
  ["notifications", "התראות", "בלעדיה התלמיד לא רואה הודעות מכם"],
  ["certificate", "דף חסימה בדפדפן", "בלעדיו אין מסך טעינה, דף חסימה ותוכן במקום פרסומות"],
];
const DEFAULT_TELEMETRY = { reportDomains: true, reportApps: true, intervalMinutes: 5 };

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const S = {
  user: null, email: "", isSuper: false, manager: null,
  inst: null, devices: [], keys: null, policy: null,
  subs: [], drawerSubs: [],
};
function clearSubs(list = "subs") { S[list].forEach((u) => u()); S[list] = []; }
const can = (key) => S.isSuper || S.inst?.permissions?.[key] === true;

function show(view) {
  for (const v of ["viewLoading", "viewLogin", "viewVerify", "viewNoAccess", "viewApp"]) $(v).hidden = v !== view;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
const AUTH_ERRORS = {
  "auth/invalid-credential": "מייל או סיסמה שגויים",
  "auth/wrong-password": "סיסמה שגויה",
  "auth/user-not-found": "לא נמצא משתמש עם המייל הזה. בפעם הראשונה בחרו \"יצירת סיסמה\"",
  "auth/email-already-in-use": "כבר יש חשבון עם המייל הזה. נסו להיכנס, או \"שכחתי סיסמה\"",
  "auth/weak-password": "הסיסמה קצרה מדי (לפחות 6 תווים)",
  "auth/invalid-email": "כתובת מייל לא תקינה",
  "auth/popup-closed-by-user": "חלון ההתחברות נסגר",
  "auth/too-many-requests": "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות",
  "auth/unauthorized-domain": "הדומיין הזה עדיין לא מאושר ב-Firebase (Authentication → Settings → Authorized domains)",
};
const authMsg = (e) => AUTH_ERRORS[e.code] || e.message;
let signupMode = false;

function setLoginError(msg) { $("loginErr").hidden = !msg; $("loginErr").textContent = msg || ""; }

$("btnGoogle").addEventListener("click", async () => {
  setLoginError("");
  try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { setLoginError(authMsg(e)); }
});
$("btnToggleMode").addEventListener("click", () => {
  signupMode = !signupMode;
  $("loginTitle").textContent = signupMode ? "יצירת סיסמה" : "כניסה לפורטל הניהול";
  $("loginSub").textContent = signupMode ? "למי שנרשם על ידי מנהל המערכת ועדיין אין לו סיסמה" : "למנהלי מוסדות ולצוות שקיבלו הרשאה";
  $("btnEmailSubmit").textContent = signupMode ? "יצירת חשבון" : "כניסה";
  $("btnToggleMode").textContent = signupMode ? "כבר יש לי סיסמה" : "פעם ראשונה? יצירת סיסמה";
  $("inPass").autocomplete = signupMode ? "new-password" : "current-password";
  setLoginError("");
});
$("formEmail").addEventListener("submit", async (e) => {
  e.preventDefault();
  setLoginError("");
  const email = $("inEmail").value.trim(), pass = $("inPass").value;
  $("btnEmailSubmit").disabled = true;
  try {
    if (signupMode) {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await sendEmailVerification(cred.user);
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (err) { setLoginError(authMsg(err)); }
  $("btnEmailSubmit").disabled = false;
});
$("btnForgot").addEventListener("click", async () => {
  const email = $("inEmail").value.trim();
  if (!email) return setLoginError("הקלידו קודם את כתובת המייל");
  try { await sendPasswordResetEmail(auth, email); toast("נשלח מייל לאיפוס סיסמה"); } catch (err) { setLoginError(authMsg(err)); }
});
$("btnRecheck").addEventListener("click", async () => { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); boot(auth.currentUser); });
$("btnResend").addEventListener("click", async () => {
  try { await sendEmailVerification(auth.currentUser); toast("מייל האימות נשלח שוב"); } catch (err) { fail(err); }
});
$("btnSignOut").addEventListener("click", () => signOut(auth));

$("btnPalette").onclick = openSearch;
onAuthStateChanged(auth, boot);

async function boot(user) {
  clearSubs(); clearSubs("drawerSubs");
  S.user = user; S.manager = null; S.inst = null;
  $("who").hidden = !user;
  if (!user) return show("viewLogin");
  S.email = (user.email || "").toLowerCase();
  $("whoEmail").textContent = user.email || "";
  $("whoAvatar").innerHTML = user.photoURL ? `<img src="${esc(user.photoURL)}" alt="">` : esc((user.displayName || user.email || "?")[0].toUpperCase());
  if (!user.emailVerified) { $("verifyEmail").textContent = user.email; return show("viewVerify"); }
  S.isSuper = SUPER_ADMINS.includes(S.email);
  if (!S.isSuper) {
    try {
      const m = await getDoc(doc(db, "managers", S.email));
      if (!m.exists() || !m.data().active) throw new Error("no manager");
      S.manager = { id: m.id, ...m.data() };
      const i = await getDoc(doc(db, "institutions", S.manager.instId));
      if (!i.exists()) throw new Error("no institution");
    } catch (e) {
      if (e.code && e.code !== "permission-denied") return window.loadFailed($("viewLoading"), e); // no connection isn't "no access"
      $("noAccessEmail").textContent = user.email;
      return show("viewNoAccess");
    }
  }
  show("viewApp");
  route();
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------
const go = (h) => { if (location.hash !== "#/" + h) location.hash = "#/" + h; else route(); };
window.addEventListener("hashchange", route);

function route() {
  if (!S.user || $("viewApp").hidden) return;
  if (S.keepPage) { S.keepPage = false; return; } // the hash was only put back: the page and its edits stay
  if (S.dirty && location.hash !== S.lastHash) {
    if (!confirm("יש שינויים שלא נשמרו. לצאת בלי לשמור?")) { S.keepPage = true; location.hash = S.lastHash; return; }
  }
  S.dirty = false;
  S.lastHash = location.hash;
  S.onDevices = null;
  window.onbeforeunload = null; // set by screens while they have unsaved changes
  closeDrawer();
  clearSubs();
  const [a, b, c, d] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (!S.isSuper && (a !== "inst" || b !== S.manager.instId)) return go(`inst/${S.manager.instId}/home`);
  if (a === "inst" && b) return renderInstitution(b, c || "home", d);
  if (a === "institutions") return renderInstitutions();
  if (a === "managers") return renderManagers();
  if (a === "provision") return renderProvision(b).catch(fail);
  if (a === "overview") return renderOverview();
  go("overview");
}

function renderSide(items, ctx) {
  $("side").innerHTML =
    (ctx ? `<div class="ctx"><small>${esc(ctx.label)}</small><b>${esc(ctx.title)}</b></div>` : "") +
    items.map((it) => it === "-" ? '<div class="sep"></div>'
      : `<a href="#/${it.href}" class="${it.on ? "on" : ""}">${ic(it.icon)}<span>${esc(it.label)}</span></a>`).join("");
}
function superSide(active) {
  $("btnPalette").hidden = true;
  renderSide([
    { href: "overview", icon: "grid", label: "סקירה כללית", on: active === "overview" },
    { href: "institutions", icon: "building", label: "מוסדות", on: active === "institutions" },
    { href: "managers", icon: "users", label: "מנהלים וצוות", on: active === "managers" },
    { href: "provision", icon: "lock", label: "הכנת טלפון כשר", on: active === "provision" },
  ], { label: "מנהל מערכת", title: "כל המוסדות" });
}
const main = (html) => { $("main").innerHTML = html; window.scrollTo(0, 0); };
const loadingHtml = '<div class="loading" style="min-height:40vh"><div class="spinner"></div></div>';

// ---------------------------------------------------------------------------
// Super admin: overview
// ---------------------------------------------------------------------------
async function slotCount(instId) {
  try { return (await getCountFromServer(collection(db, "institutions", instId, "slots"))).data().count; } catch { return 0; }
}

async function renderOverview() {
  superSide("overview");
  const at = S.lastHash;
  main(loadingHtml);
  try {
    const [instSnap, onlineSnap] = await Promise.all([
      getDocs(collection(db, "institutions")),
      getCountFromServer(query(collection(db, "devices"), where("lastSeen", ">", Timestamp.fromMillis(now() - ONLINE_WINDOW_MS)))),
    ]);
    const insts = instSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const counts = await Promise.all(insts.map((i) => slotCount(i.id)));
    if (S.lastHash !== at) return; // another page was opened meanwhile
    const total = counts.reduce((a, b) => a + b, 0);
    const capacity = insts.reduce((a, i) => a + (i.maxStudents || 0), 0);
    main(`
      <div class="page-head"><div><h1>שלום${S.user.displayName ? ", " + esc(greetName(S.user.displayName)) : ""}</h1>
        <p>תמונת מצב של כל המוסדות והמכשירים</p></div>
        <div class="actions"><button class="btn" id="btnNewInst">${ic("plus")}מוסד חדש</button></div></div>
      <div class="grid-4" style="margin-bottom:22px">
        <div class="card stat"><small>מוסדות</small><b>${insts.length}</b></div>
        <div class="card stat"><small>מכשירים רשומים</small><b>${total}</b>
          <div class="bar"><i style="width:${capacity ? Math.min(100, (total / capacity) * 100) : 0}%"></i></div></div>
        <div class="card stat"><small>מחוברים עכשיו</small><b style="color:var(--accent)">${onlineSnap.data().count}</b></div>
        <div class="card stat"><small>מכסה כוללת</small><b>${capacity}</b></div>
      </div>
      <div class="panel"><div class="panel-head"><h2>מוסדות</h2><a class="btn sm ghost" href="#/institutions">לכל המוסדות</a></div>
        <div class="rows">${insts.length ? insts.map((i, n) => instRow(i, counts[n])).join("")
          : emptyHtml("building", "אין עדיין מוסדות", "צרו מוסד ראשון כדי להתחיל לרשום מכשירים")}</div></div>`);
    $("btnNewInst").onclick = () => editInstitution(null);
    bindInstRows();
  } catch (e) { fail(e); }
}

function instRow(i, used) {
  const pct = i.maxStudents ? Math.round((used / i.maxStudents) * 100) : 0;
  return `<div class="row" data-inst="${esc(i.id)}">
    <div class="dev-ic">${ic("building")}</div>
    <div class="t"><b>${esc(i.name)}</b><small>${esc([i.city, i.contactName].filter(Boolean).join(" · ") || "—")}</small></div>
    <div class="r">${i.active ? "" : '<span class="pill red">מושבת</span>'}
      <span class="pill ${pct >= 100 ? "red" : pct >= 85 ? "warn" : "blue"}">${used} / ${i.maxStudents || 0} תלמידים</span>
      <button class="icon-btn" data-edit="${esc(i.id)}" title="עריכה">${ic("edit")}</button></div></div>`;
}
function bindInstRows() {
  document.querySelectorAll("[data-inst]").forEach((r) => (r.onclick = (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) { e.stopPropagation(); return getDoc(doc(db, "institutions", ed.dataset.edit)).then((s) => editInstitution({ id: s.id, ...s.data() })); }
    go(`inst/${r.dataset.inst}/home`);
  }));
}
const emptyHtml = (icon, title, sub) => `<div class="empty">${ic(icon)}<b>${esc(title)}</b>${esc(sub)}</div>`;

// ---------------------------------------------------------------------------
// Super admin: institutions
// ---------------------------------------------------------------------------
async function renderInstitutions() {
  superSide("institutions");
  const at = S.lastHash;
  main(loadingHtml);
  try {
    const snap = await getDocs(collection(db, "institutions"));
    const insts = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, "he"));
    const counts = await Promise.all(insts.map((i) => slotCount(i.id)));
    if (S.lastHash !== at) return; // another page was opened meanwhile
    main(`
      <div class="page-head"><div><h1>מוסדות</h1><p>כל מוסד מקבל מכסת תלמידים, הרשאות ומפתח שחרור משלו</p></div>
        <div class="actions"><button class="btn" id="btnNewInst">${ic("plus")}מוסד חדש</button></div></div>
      <div class="panel"><div class="panel-head"><h2>${insts.length} מוסדות</h2>
        <input class="input" id="instSearch" placeholder="חיפוש לפי שם או עיר" style="max-width:260px"></div>
        <div class="rows" id="instRows">${insts.length ? insts.map((i, n) => instRow(i, counts[n])).join("")
          : emptyHtml("building", "אין עדיין מוסדות", "לחצו על \"מוסד חדש\" כדי ליצור את הראשון")}</div></div>`);
    $("btnNewInst").onclick = () => editInstitution(null);
    $("instSearch").oninput = (e) => {
      const q = e.target.value.trim();
      document.querySelectorAll("#instRows .row").forEach((r) => { r.hidden = q && !r.textContent.includes(q); });
    };
    bindInstRows();
  } catch (e) { fail(e); }
}

function editInstitution(inst) {
  const p = inst?.permissions || { monitoring: true, liveView: true, remoteCommands: true, editPolicy: true, manageStaff: true };
  openModal(inst ? "עריכת מוסד" : "מוסד חדש", `
    <div class="form-grid">
      <div class="field full"><label>שם מוסד הלימודים</label><input class="input" name="name" required value="${esc(inst?.name)}" placeholder="לדוגמה: ישיבת אור התורה"></div>
      <div class="field"><label>עיר</label><input class="input" name="city" value="${esc(inst?.city)}"></div>
      <div class="field"><label>מכסת תלמידים</label><input class="input" name="maxStudents" type="number" min="0" max="99999" required value="${inst?.maxStudents ?? 50}"></div>
      <div class="field"><label>איש קשר</label><input class="input" name="contactName" value="${esc(inst?.contactName)}"></div>
      <div class="field"><label>טלפון</label><input class="input ltr" name="contactPhone" value="${esc(inst?.contactPhone)}"></div>
    </div>
    <div class="field"><label>הרשאות למנהלי מוסד הלימודים</label><div class="grid-2" style="gap:8px">
      ${Object.entries(PERMS).map(([k, [t, d]]) => `<label class="check"><input type="checkbox" name="perm_${k}" ${p[k] ? "checked" : ""}><span><b>${t}</b><small>${d}</small></span></label>`).join("")}
    </div></div>
    <label class="check"><input type="checkbox" name="active" ${inst?.active === false ? "" : "checked"}><span><b>מוסד הלימודים פעיל</b><small>מוסד מושבת: המנהלים לא נכנסים ומכשירים חדשים לא נרשמים</small></span></label>
    ${inst ? `<button type="button" class="btn danger sm" id="btnDelInst" style="justify-self:start">${ic("trash")}מחיקת מוסד הלימודים</button>` : ""}`,
  async (f) => {
    const data = {
      name: f.name.value.trim(), city: f.city.value.trim(), contactName: f.contactName.value.trim(),
      contactPhone: f.contactPhone.value.trim(), maxStudents: Math.max(0, parseInt(f.maxStudents.value, 10) || 0),
      active: f.active.checked,
      permissions: Object.fromEntries(Object.keys(PERMS).map((k) => [k, f["perm_" + k].checked])),
    };
    if (inst) {
      await updateDoc(doc(db, "institutions", inst.id), data);
      toast("מוסד הלימודים עודכן");
    } else {
      const id = "i" + randomToken(5);
      const b = writeBatch(db);
      b.set(doc(db, "institutions", id), { ...data, createdAt: serverTimestamp(), createdBy: S.email });
      b.set(doc(db, "institutions", id, "private", "keys"), { masterSecret: newMasterSecret(), enrollToken: randomToken(16), createdAt: serverTimestamp() });
      b.set(doc(db, "institutions", id, "public", "policy"), { settings: DEFAULT_SETTINGS, telemetry: DEFAULT_TELEMETRY, version: 1, updatedAt: serverTimestamp(), updatedBy: S.email });
      await b.commit();
      toast("מוסד הלימודים נוצר");
      return go(`inst/${id}/staff`);
    }
    route();
  });
  const del = $("btnDelInst");
  if (del) del.onclick = () => deleteInstitution(inst);
}

async function deleteInstitution(inst) {
  if (!confirm(`למחוק את "${inst.name}" עם כל המכשירים, הצוות והמפתחות שלו? אי אפשר לבטל.`)) return;
  try {
    const refs = [];
    for (const sub of ["slots", "slotKeys", "private", "public", "awards"]) (await getDocs(collection(db, "institutions", inst.id, sub))).forEach((d) => refs.push(d.ref));
    (await getDocs(query(collection(db, "devices"), where("instId", "==", inst.id)))).forEach((d) => refs.push(d.ref));
    (await getDocs(query(collection(db, "managers"), where("instId", "==", inst.id)))).forEach((d) => refs.push(d.ref));
    refs.push(doc(db, "institutions", inst.id));
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => b.delete(r));
      await b.commit();
    }
    $("modal").close();
    toast("מוסד הלימודים נמחק");
    go("institutions");
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------------------
// Super admin: managers
// ---------------------------------------------------------------------------
async function renderManagers() {
  superSide("managers");
  const at = S.lastHash;
  main(loadingHtml);
  try {
    const [mSnap, iSnap] = await Promise.all([getDocs(collection(db, "managers")), getDocs(collection(db, "institutions"))]);
    if (S.lastHash !== at) return; // another page was opened meanwhile
    const insts = Object.fromEntries(iSnap.docs.map((d) => [d.id, d.data().name]));
    const mgrs = mSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (insts[a.instId] || "").localeCompare(insts[b.instId] || "", "he"));
    main(`
      <div class="page-head"><div><h1>מנהלים וצוות</h1><p>מי שרשום כאן יכול להיכנס לפורטל עם Google או עם מייל וסיסמה</p></div>
        <div class="actions"><button class="btn" id="btnNewMgr">${ic("plus")}מנהל חדש</button></div></div>
      <div class="panel"><div class="rows">${mgrs.length ? mgrs.map((m) => managerRow(m, insts[m.instId])).join("")
        : emptyHtml("users", "אין עדיין מנהלים", "הוסיפו מנהל ושייכו אותו למוסד הלימודים")}</div></div>`);
    $("btnNewMgr").onclick = () => editManager(null, iSnap.docs.map((d) => ({ id: d.id, name: d.data().name })));
    document.querySelectorAll("[data-mgr]").forEach((r) => (r.onclick = () =>
      editManager(mgrs.find((m) => m.id === r.dataset.mgr), iSnap.docs.map((d) => ({ id: d.id, name: d.data().name })))));
  } catch (e) { fail(e); }
}

function managerRow(m, instName) {
  return `<div class="row" data-mgr="${esc(m.id)}">
    <span class="avatar" style="width:42px;height:42px;background:var(--brand-soft);color:var(--brand)">${esc((m.name || m.email)[0].toUpperCase())}</span>
    <div class="t"><b>${esc(m.name || m.email)}</b><small class="mono">${esc(m.email)}</small></div>
    <div class="r">${instName !== undefined ? `<span class="pill">${esc(instName || "מוסד שנמחק")}</span>` : ""}
      <span class="pill ${m.role === "owner" ? "blue" : ""}">${m.role === "owner" ? "מנהל" : "צוות"}</span>
      ${m.active ? "" : '<span class="pill red">מושבת</span>'}</div></div>`;
}

function editManager(m, insts, fixedInstId) {
  const ownerAllowed = S.isSuper;
  openModal(m ? "עריכת משתמש" : (fixedInstId ? "איש צוות חדש" : "מנהל חדש"), `
    <div class="form-grid">
      <div class="field full"><label>מייל</label><input class="input ltr" name="email" type="email" required value="${esc(m?.email)}" ${m ? "readonly" : ""}>
        <span class="hint">חשבון Google עם המייל הזה, או סיסמה שהמשתמש ייצור בכניסה הראשונה</span></div>
      <div class="field"><label>שם</label><input class="input" name="name" value="${esc(m?.name)}"></div>
      <div class="field"><label>תפקיד</label><select class="input" name="role" ${ownerAllowed ? "" : "disabled"}>
        <option value="owner" ${m?.role !== "staff" && ownerAllowed ? "selected" : ""}>מנהל מוסד</option>
        <option value="staff" ${m?.role === "staff" || !ownerAllowed ? "selected" : ""}>איש צוות</option></select></div>
      ${fixedInstId ? "" : `<div class="field full"><label>מוסד</label><select class="input" name="instId" required>
        <option value="">בחרו מוסד…</option>${insts.map((i) => `<option value="${esc(i.id)}" ${m?.instId === i.id ? "selected" : ""}>${esc(i.name)}</option>`).join("")}</select></div>`}
    </div>
    <label class="check"><input type="checkbox" name="active" ${m?.active === false ? "" : "checked"}><span><b>פעיל</b><small>משתמש מושבת לא יכול להיכנס</small></span></label>
    ${m ? `<button type="button" class="btn danger sm" id="btnDelMgr" style="justify-self:start">${ic("trash")}הסרת המשתמש</button>` : ""}`,
  async (f) => {
    const email = (m?.email || f.email.value).trim().toLowerCase();
    await setDoc(doc(db, "managers", email), {
      email, name: f.name.value.trim(), role: ownerAllowed ? f.role.value : "staff",
      instId: fixedInstId || f.instId.value, active: f.active.checked,
      ...(m ? {} : { createdAt: serverTimestamp(), createdBy: S.email }),
    }, { merge: true });
    toast("נשמר");
    route();
  });
  const del = $("btnDelMgr");
  if (del) del.onclick = async () => {
    if (!confirm(`להסיר את ${m.email}?`)) return;
    try { await deleteDoc(doc(db, "managers", m.id)); $("modal").close(); toast("הוסר"); route(); } catch (e) { fail(e); }
  };
}

// ---------------------------------------------------------------------------
// Super admin: preparing a kosher phone (Device Owner)
// ---------------------------------------------------------------------------
// Two ways to do the same thing on a phone that is new or was factory reset: a QR scanned on the
// welcome screen (6 taps), or a USB cable. Either way the app becomes the phone's Device Owner
// (locked: no uninstall / factory reset / safe mode) and opens on the chosen institution's
// registration. App side: app/admin/DeviceOwner.kt.
// The app itself updates from Google Play; this APK is only for the first install, signed with the
// key Play uses (keys/keystorereem) so Play can update it afterwards. The checksum is the SHA-256
// of that key's certificate; it changes only if the signing key does.
const PROVISION_APK = "https://kosher.reembir.com/downloads/KosherGuard-provision.apk";
const PROVISION_CERT_SHA256 = "UG1__U5J1byY-tE2kynz_AXsXY1lJmm7_q90CImynEQ";
const APP_PKG = "com.rb077858.kosherguard";
const APP_ADMIN = APP_PKG + "/com.kosherguard.filter.admin.AdminReceiver";
const APP_MAIN = APP_PKG + "/com.kosherguard.filter.ui.MainActivity";

const googleIdOf = (user) => user?.providerData?.find((p) => p.providerId === "google.com")?.uid || "";
const validGoogleId = (v) => /^[0-9]{6,30}$/.test(v);

/**
 * Lets the admin pick any Google account and returns {id, email}, without touching the account the
 * portal itself is signed in with: a second Firebase app, forgotten right after.
 */
async function pickGoogleAccount() {
  const picker = initializeApp(FIREBASE_CONFIG, "picker" + Date.now());
  const pickAuth = initializeAuth(picker, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  pickAuth.languageCode = "he";
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const res = await signInWithPopup(pickAuth, provider);
    const picked = { id: googleIdOf(res.user), email: res.user.email || "" };
    // Firebase opens a user for every account that signs in; this one was only a lookup.
    if (getAdditionalUserInfo(res)?.isNewUser) await deleteUser(res.user).catch(() => {});
    else await signOut(pickAuth);
    return picked;
  } finally { deleteApp(picker).catch(() => {}); }
}

/** What the connected phone says about itself, and what stands in the way of preparing it. */
async function inspectPhone(phone) {
  const prop = (n) => phone.shell("getprop " + n);
  const [brand, model, release, sdk] = [await prop("ro.product.manufacturer"), await prop("ro.product.model"), await prop("ro.build.version.release"), +(await prop("ro.build.version.sdk"))];
  const owners = await phone.shell("dpm list-owners"); // Android 12+; older ones: from the service's own dump
  const owner = owners.match(/admin=([\w.]+)\/[^\n]*DeviceOwner/)?.[1]
    || (await phone.shell("dumpsys device_policy")).match(/Device Owner:\s*admin=ComponentInfo\{([\w.]+)\//)?.[1] || "";
  const accounts = Math.max(0, ...[...(await phone.shell("dumpsys account")).matchAll(/Accounts: (\d+)/g)].map((m) => +m[1]));
  const users = ((await phone.shell("pm list users")).match(/UserInfo\{/g) || []).length;
  const problems = [];
  if (owner && owner !== APP_PKG) problems.push("הטלפון כבר מנוהל על ידי אפליקציה אחרת. צריך לאפס אותו להגדרות יצרן.");
  if (!owner && accounts) problems.push(`יש בטלפון ${accounts === 1 ? "חשבון אחד" : accounts + " חשבונות"} (Google או אחר). מסירים אותם בהגדרות > חשבונות, או מאפסים את הטלפון ומדלגים על הוספת חשבון.`);
  if (!owner && users > 1) problems.push("יש בטלפון משתמש נוסף או פרופיל עבודה (למשל תיקייה מאובטחת). צריך להסיר אותו.");
  if (sdk < 26) problems.push("גרסת ה-Android ישנה מדי (צריך 8 ומעלה).");
  return { name: `${brand} ${model}`.trim(), release, ready: owner === APP_PKG, problems };
}

/** Installs the app, makes it the Device Owner and opens the registration. [step] reports progress. */
async function preparePhone(phone, info, link, step) {
  if (!info.ready) {
    step(0, "מוריד את האפליקציה");
    const res = await fetch("../downloads/KosherGuard-provision.apk", { cache: "no-cache" });
    if (!res.ok) throw new Error("קובץ האפליקציה לא נמצא באתר");
    const apk = new Uint8Array(await res.arrayBuffer());
    const tmp = "/data/local/tmp/kosherguard.apk";
    step(1, "מעביר לטלפון");
    await phone.push(apk, tmp, (p) => step(1, `מעביר לטלפון · ${Math.round(p * 100)}%`));
    step(2, "מתקין");
    const installed = await phone.shell(`pm install -r -g ${tmp}`);
    await phone.shell("rm -f " + tmp);
    if (!/Success/.test(installed)) throw new Error("ההתקנה נכשלה: " + installed.slice(0, 200));
    step(3, "נועל את הטלפון");
    const owned = await phone.shell("dpm set-device-owner " + APP_ADMIN + " 2>&1");
    if (!/Success/.test(owned)) {
      throw new Error((/account/i.test(owned) ? "יש עדיין חשבון בטלפון. מסירים אותו ומנסים שוב. " : "Android סירב לנעול את הטלפון. מאפסים אותו להגדרות יצרן ומנסים שוב בלי להוסיף חשבון. ") + owned.split("\n")[0].slice(0, 160));
    }
  }
  step(4, "פותח את הרישום");
  await phone.shell(`am start -a android.intent.action.VIEW -d '${link.replace(/'/g, "%27")}' -n ${APP_MAIN}`);
}

async function renderProvision(instId) {
  superSide("provision");
  const at = S.lastHash;
  main(loadingHtml);
  const insts = (await getDocs(collection(db, "institutions"))).docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "he"));
  if (S.lastHash !== at) return; // another page was opened meanwhile
  if (!insts.length) return main(head("הכנת טלפון כשר", "") + emptyHtml("building", "אין עדיין מוסדות", "קודם מוסיפים מוסד לימודים"));
  const canUsb = !!navigator.usb;
  main(head("הכנת טלפון כשר", "לטלפון חדש או אחרי איפוס להגדרות יצרן, בלי חשבון Google. רק הסרת הטלפון מרשימת המכשירים משחררת אותו.") + `
    <div class="stack">
      <div class="grid-2" style="align-items:start">
        <div class="panel"><div class="panel-head"><h2>לאיזה מוסד לימודים</h2></div><div class="panel-body stack" style="gap:12px">
          <select class="input" id="kpInst" aria-label="מוסד לימודים"><option value="">בחירה…</option>${insts.map((i) => `<option value="${esc(i.id)}">${esc(i.name || i.id)}</option>`).join("")}</select>
          <div class="muted small" id="kpQuota"></div></div></div>
        <div class="panel"><div class="panel-head"><h2>הגנת איפוס: חשבון Google</h2></div><div class="panel-body stack" style="gap:12px">
          <button type="button" class="btn ghost" id="kpGoogle">${ic("users")}בחירת חשבון Google</button>
          <input class="input ltr mono" id="kpFrp" inputmode="numeric" placeholder="מזהה החשבון (מספר ארוך)" aria-label="מזהה חשבון Google">
          <div class="muted small" id="kpFrpStatus"></div>
          <button type="button" class="btn sm" id="kpFrpSave" hidden>${ic("shield")}שמירה למוסד הלימודים</button></div></div>
      </div>
      <div class="seg" role="tablist"><button type="button" role="tab" data-way="qr">${ic("qr")}ברקוד</button><button type="button" role="tab" data-way="usb">${ic("phone")}כבל USB</button></div>
      <div class="panel" id="wayQr"><div class="panel-body grid-2" style="align-items:start">
        <div class="stack"><div class="qr-box" id="kpQr"></div><button type="button" class="btn ghost" id="kpDl">${ic("download")}הורדת הברקוד</button></div>
        <div class="stack">
          <ol class="steps" style="gap:10px"><li><h4>מדליקים את הטלפון</h4><p>נשארים במסך הפתיחה הראשון.</p></li><li><h4>מקישים 6 פעמים על מקום ריק</h4><p>נפתחת סריקת ברקוד.</p></li><li><h4>סורקים את הברקוד</h4><p>הטלפון מוריד את מסנן כשר, ננעל ונפתח על הרישום.</p></li></ol>
          <div class="field"><label>רשת Wi-Fi (לא חובה)</label><input class="input ltr" id="kpSsid" placeholder="SSID" autocomplete="off"></div>
          <div class="field"><label>סיסמת Wi-Fi</label><input class="input ltr" id="kpPass" type="password" autocomplete="new-password"></div>
          <div class="field"><label>אבטחה</label><select class="input" id="kpSec"><option value="WPA">WPA / WPA2 / WPA3</option><option value="NONE">ללא סיסמה</option><option value="WEP">WEP</option></select></div>
          <p class="muted small" style="margin:0">הסיסמה נכנסת רק לברקוד ולא נשמרת. אל תשתפו ברקוד שיש בו סיסמת Wi-Fi.</p></div>
      </div></div>
      <div class="panel" id="wayUsb" hidden><div class="panel-body grid-2" style="align-items:start">
        <div class="stack" style="gap:14px">
          ${canUsb ? `<div class="usb-state" id="usbState" aria-live="polite"></div>
          <div class="row-actions"><button type="button" class="btn ghost" id="usbConnect">${ic("phone")}חיבור טלפון</button><button type="button" class="btn green" id="usbGo" hidden>${ic("lock")}התקנה ונעילה</button></div>
          <ol class="usb-steps" id="usbSteps" hidden>${["הורדת האפליקציה", "העברה לטלפון", "התקנה", "נעילת הטלפון", "פתיחת הרישום"].map((t) => `<li>${t}</li>`).join("")}</ol>`
            : `<div class="callout">${ic("info")}<div>חיבור בכבל עובד מהמחשב, בדפדפן Chrome או Edge. פתחו שם את העמוד הזה.</div></div>`}
        </div>
        <div class="stack">
          <ol class="steps" style="gap:10px"><li><h4>עוברים את ההגדרה הראשונית</h4><p>מדלגים על הוספת חשבון Google.</p></li><li><h4>מפעילים ניפוי באגים ב-USB</h4><p>הגדרות > מידע על הטלפון > 7 הקשות על "מספר Build". אחר כך באפשרויות למפתחים מפעילים "ניפוי באגים ב-USB".</p></li><li><h4>מחברים בכבל ולוחצים "חיבור טלפון"</h4><p>בטלפון מאשרים "לאפשר ניפוי באגים ב-USB?". הניפוי נכבה לבד בסוף ההרשמה.</p></li></ol>
          <details class="faq" style="margin:0"><summary>הטלפון לא מופיע או לא מתחבר?</summary><p>סוגרים את Android Studio וכל תוכנת ADB במחשב, ומריצים <code dir="ltr">adb kill-server</code>. ב-Windows צריך לפעמים להתקין את מנהל ההתקן (USB Driver) של יצרן הטלפון. בדקו גם שהכבל מעביר נתונים ולא רק טוען.</p></details></div>
      </div></div>
    </div>`);

  let inst = null, link = "", email = "", chosen = false; // chosen: an account picked or typed here
  const frp = () => $("kpFrp").value.trim();
  const saved = () => (inst?.frpAccounts || [])[0] || "";
  const mine = googleIdOf(S.user);

  // ---- QR ----
  const payload = () => {
    const extras = { kg_join_link: link };
    if (validGoogleId(frp())) extras.kg_frp_account = frp();
    const p = {
      "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME": APP_ADMIN,
      "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION": PROVISION_APK,
      "android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM": PROVISION_CERT_SHA256,
      "android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED": true,
      "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": extras,
    };
    const ssid = $("kpSsid").value.trim();
    if (ssid) {
      p["android.app.extra.PROVISIONING_WIFI_SSID"] = ssid;
      p["android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE"] = $("kpSec").value;
      if ($("kpSec").value !== "NONE") p["android.app.extra.PROVISIONING_WIFI_PASSWORD"] = $("kpPass").value;
    }
    return JSON.stringify(p);
  };
  const badId = () => !!frp() && !validGoogleId(frp());
  const draw = () => {
    const ok = !!link && !badId();
    $("kpDl").disabled = !ok;
    try { $("kpQr").innerHTML = ok ? makeQr(payload()).createSvgTag({ cellSize: 4, margin: 6 }) : `<span class="muted">${link ? "מזהה חשבון Google לא תקין" : "בחרו מוסד לימודים"}</span>`; }
    catch { $("kpQr").innerHTML = '<span class="muted">לא ניתן ליצור ברקוד</span>'; }
    const differs = !!inst && frp() !== saved() && !badId();
    $("kpFrpSave").hidden = !differs;
    $("kpFrpStatus").textContent = badId() ? "מזהה חשבון Google הוא מספר ארוך, לא כתובת מייל."
      : (frp() ? `${email ? email + ". " : ""}טלפון שאופס ממצב השחזור ידרוש את החשבון הזה (Android 11 ומעלה). ` : "בלי חשבון, מי שמאפס את הטלפון ממצב השחזור יכול להגדיר אותו מחדש. ")
        + (!inst ? "" : !differs ? (frp() ? "שמור במוסד הלימודים." : "") : "עוד לא נשמר: אחרי הרישום הטלפון עובר לחשבון ששמור במוסד הלימודים.");
    usbDraw();
  };
  const saveFrp = async () => {
    if (!inst || badId() || frp() === saved()) return true;
    if (saved() && !confirm(`להחליף את חשבון הגנת האיפוס של ${inst.name}? ההחלפה תחול גם על כל הטלפונים הכשרים שכבר רשומים שם.`)) return false;
    const list = frp() ? [frp()] : [];
    await updateDoc(doc(db, "institutions", inst.id), { frpAccounts: list });
    inst.frpAccounts = list;
    toast(list.length ? "חשבון הגנת האיפוס נשמר" : "הגנת האיפוס בוטלה");
    draw();
    return true;
  };
  $("kpFrpSave").onclick = () => saveFrp().catch(fail);
  $("kpGoogle").onclick = async () => {
    try {
      const picked = await pickGoogleAccount();
      if (!validGoogleId(picked.id)) return toast("לא הצלחנו לקרוא את מזהה החשבון", true);
      $("kpFrp").value = picked.id;
      chosen = true;
      email = picked.email;
      draw();
      toast("המזהה הוחלף לחשבון " + picked.email);
      await saveFrp();
    } catch (e) { if (!/popup-closed|cancelled-popup/.test(e.code || "")) toast(authMsg(e), true); }
  };
  $("kpFrp").oninput = () => { email = ""; chosen = !!frp(); draw(); };
  ["kpSsid", "kpPass", "kpSec"].forEach((id) => { $(id).oninput = draw; });
  $("kpDl").onclick = () => downloadQr(payload(), `kosher-phone-${inst.id}.png`);

  const choose = async (id) => {
    inst = null; link = ""; $("kpQuota").textContent = "";
    const picked = insts.find((i) => i.id === id);
    if (picked) {
      S.inst = picked; S.keys = null; // getKeys reads the current institution
      const [keys, used] = await Promise.all([getKeys(), slotCount(id)]);
      if ($("kpInst")?.value !== id) return; // another one was chosen meanwhile
      if (keys) {
        ensureSlotKeys(picked);
        inst = picked; link = joinLink(picked, keys);
        const left = Math.max(0, (picked.maxStudents || 0) - used);
        $("kpQuota").textContent = left ? `נותרו ${left} מקומות מתוך ${picked.maxStudents}` : "המכסה מלאה: הטלפון יינעל אבל לא יוכל להירשם. קודם מגדילים את המכסה.";
        if (!chosen) { $("kpFrp").value = saved() || mine; email = frp() && frp() === mine ? S.email : ""; }
      }
    }
    draw();
  };
  $("kpInst").onchange = (e) => choose(e.target.value).catch(fail);

  // ---- USB ----
  let phone = null, info = null, busy = false, adb = null, stopped = false;
  const usbSay = (html, cls = "") => { const el = $("usbState"); if (el) { el.className = "usb-state " + cls; el.innerHTML = html; } };
  function usbDraw() { if ($("usbGo")) $("usbGo").hidden = busy || !phone || !info || !!info.problems.length || !link || badId(); }
  const connectTo = async (device) => {
    if (busy || phone || !device) return;
    busy = true; info = null; usbDraw();
    usbSay(`<b>${esc(device.name || "טלפון")}</b><span>מתחבר… אם מופיעה בטלפון השאלה "לאפשר ניפוי באגים ב-USB?", מאשרים.</span>`);
    try {
      const opened = await adb.open(device);
      if (stopped) return opened.close();
      phone = opened;
      opened.disconnected.catch(() => {}).then(() => {
        if (phone !== opened) return;
        phone = info = null; usbDraw();
        if (!busy) usbSay("<b>הטלפון נותק</b><span>מחברים שוב בכבל.</span>");
      });
      info = await inspectPhone(opened);
      usbSay(`<b>${esc(info.name)} · Android ${esc(info.release)}</b>` + (info.problems.length ? info.problems.map((p) => `<span>${esc(p)}</span>`).join("")
        : `<span>${info.ready ? "מסנן כשר כבר נועל את הטלפון. אפשר לפתוח בו את הרישום." : link ? "מוכן להתקנה." : "מוכן. בחרו מוסד לימודים למעלה."}</span>`), info.problems.length ? "bad" : "ok");
    } catch (e) {
      console.warn("usb", e);
      phone?.close?.(); phone = null;
      usbSay(`<b>לא הצלחנו להתחבר</b><span>${adb.isBusy(e) ? "תוכנה אחרת במחשב משתמשת בטלפון. סוגרים את Android Studio או מריצים adb kill-server, ומנסים שוב."
        : e.name === "SecurityError" ? "Windows לא מאפשר גישה לטלפון. צריך להתקין את מנהל ההתקן (USB Driver) של היצרן."
        : "מנתקים ומחברים את הכבל, מאשרים בטלפון ומנסים שוב."}</span>`, "bad");
    } finally { busy = false; usbDraw(); }
  };
  const findPhone = async () => {
    try {
      adb ||= await import("../vendor/adb.js" + BUILD);
      const [first] = await adb.connected();
      if (first) await connectTo(first);
      else if (!phone && !busy) usbSay("<b>אין טלפון מחובר</b><span>מחברים בכבל ולוחצים \"חיבור טלפון\".</span>");
    } catch (e) { console.warn("usb", e); usbSay("<b>החיבור בכבל לא נטען</b><span>רעננו את העמוד.</span>", "bad"); }
  };
  if (canUsb) {
    const plugged = () => { if (!$("wayUsb").hidden) setTimeout(findPhone, 500); };
    navigator.usb.addEventListener("connect", plugged);
    S.subs.push(() => { stopped = true; navigator.usb.removeEventListener("connect", plugged); phone?.close?.(); phone = null; });
    $("usbConnect").onclick = async () => {
      try {
        if (!adb) return findPhone();
        const old = phone; phone = null; old?.close?.();
        const device = await adb.choose();
        if (device) await connectTo(device); else if (old) findPhone();
      } catch (e) { fail(e); }
    };
    $("usbGo").onclick = async () => {
      const steps = [...$("usbSteps").children], names = steps.map((li) => li.textContent);
      busy = true; usbDraw(); $("usbConnect").disabled = $("kpInst").disabled = true;
      let at = 0;
      try {
        // Over USB the phone learns the account from the institution once it registers.
        if (!await saveFrp()) return;
        $("usbSteps").hidden = false;
        steps.forEach((li) => { li.className = ""; });
        await preparePhone(phone, info, link, (n, text) => {
          at = n;
          steps.forEach((li, i) => { li.className = i < n ? "done" : i === n ? "now" : ""; li.textContent = i === n ? text : names[i]; });
        });
        steps.forEach((li, i) => { li.className = "done"; li.textContent = names[i]; });
        info.ready = true;
        usbSay(`<b>${esc(info.name)} מוכן</b><span>ממשיכים בטלפון: שם, כיתה והרשאות.</span>`, "ok");
      } catch (e) {
        console.warn("prepare", e);
        steps[at].className = "bad";
        usbSay(`<b>ההכנה נעצרה</b><span>${esc(e.message || String(e))}</span>`, "bad");
      } finally { busy = false; usbDraw(); if ($("usbConnect")) $("usbConnect").disabled = $("kpInst").disabled = false; }
    };
  }

  const ways = document.querySelectorAll("[data-way]");
  const show = (way) => {
    ways.forEach((b) => { b.classList.toggle("on", b.dataset.way === way); b.setAttribute("aria-selected", b.dataset.way === way); });
    $("wayQr").hidden = way !== "qr"; $("wayUsb").hidden = way !== "usb";
    if (way === "usb" && canUsb && !phone) findPhone();
  };
  ways.forEach((b) => (b.onclick = () => show(b.dataset.way)));
  show("qr");
  draw();
  const start = insts.length === 1 ? insts[0].id : instId;
  if (start && insts.some((i) => i.id === start)) { $("kpInst").value = start; await choose(start); }
}

// ---------------------------------------------------------------------------
// Institution workspace
// ---------------------------------------------------------------------------
const INST_TABS = [
  { id: "home", icon: "home", label: "סקירה" },
  { id: "devices", icon: "phone", label: "תלמידים ומכשירים" },
  { id: "time", icon: "clock", label: "זמני מסך" },
  { id: "game", icon: "trophy", label: "מצב משחק" },
  { id: "policy", icon: "sliders", label: "מה חסום" },
  { id: "web", icon: "globe", label: "סינון אתרים" },
  { id: "store", icon: "store", label: "החנות הכשרה" },
  { id: "enroll", icon: "qr", label: "רישום מכשיר" },
  { id: "codes", icon: "key", label: "קודי שחרור" },
  { id: "staff", icon: "users", label: "צוות", perm: "manageStaff" },
  { id: "info", icon: "info", label: "פרטי מוסד הלימודים" },
];

function renderInstitution(instId, tab, arg) {
  main(loadingHtml);
  let first = true;
  $("btnPalette").hidden = false;
  // Kept for every tab: the overview, the devices list and the search all read S.devices.
  S.subs.push(onSnapshot(query(collection(db, "devices"), where("instId", "==", instId)), (snap) => {
    S.devices = markReRegistered(snap.docs.map((d) => demoView({ id: d.id, ...d.data() }))).sort((a, b) => ms(b.lastSeen) - ms(a.lastSeen));
    S.onDevices?.();
  }, fail));
  S.subs.push(onSnapshot(doc(db, "institutions", instId), (snap) => {
    if (!snap.exists()) { toast("מוסד הלימודים לא נמצא", true); return go(S.isSuper ? "institutions" : ""); }
    S.inst = { id: snap.id, ...snap.data() };
    ensureSlotKeys(S.inst);
    const tabs = INST_TABS.filter((t) => !t.perm || can(t.perm));
    renderSide([
      ...(S.isSuper ? [{ href: "institutions", icon: "back", label: "כל המוסדות" }, "-"] : []),
      ...tabs.map((t) => ({ href: `inst/${instId}/${t.id}`, icon: t.icon, label: t.label, on: t.id === tab })),
    ], { label: S.isSuper ? "מוסד" : (S.manager.role === "owner" ? "מנהל מוסד" : "צוות"), title: S.inst.name });
    if (first) { first = false; (TAB_RENDER[tab] || TAB_RENDER.home)(arg); }
  }, fail));
}

const TAB_RENDER = {
  home: renderHome,
  devices: renderDevices,
  time: renderTime,
  game: renderGame,
  enroll: renderEnroll,
  policy: renderPolicy,
  store: renderStore,
  web: renderWeb,
  codes: renderCodes,
  staff: renderStaff,
  info: renderInfo,
};

// The first name for "שלום, …" — with a title in front (ר' יוסי, הרב כהן) keep the name after it too.
const TITLES = new Set(["ר'", "ר׳", "הרב", "רב", "מר", "גב'", "גב׳", "גברת", 'ד"ר', "ד״ר", "פרופ'", "הרבנית"]);
function greetName(full) {
  const w = String(full || "").trim().split(/\s+/);
  return TITLES.has(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}

function head(title, sub, actions = "") {
  return `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="actions">${actions}</div></div>`;
}

// ----- Devices ------------------------------------------------------------
function renderDevices(preset) {
  const inst = S.inst;
  main(head("תלמידים ומכשירים", `${esc(inst.name)} · מצב כל מכשירי התלמידים בזמן אמת`,
    `${can("remoteCommands") ? `<button class="btn ghost" id="btnRefreshAll">${ic("sync")}רענון</button>
      <button class="btn ghost" id="btnMessageAll">${ic("msg")}הודעה</button>
      <button class="btn ghost" id="btnLockAll">${ic("lock")}נעילת מכשירים</button>` : ""}
     ${can("editPolicy") ? `<button class="btn ghost" id="btnPushUpdate" disabled>${ic("download")}עדכון אפליקציה</button>` : ""}
     <a class="btn" href="#/inst/${inst.id}/enroll">${ic("plus")}רישום מכשיר</a>`) + `
    <div class="grid-4" style="margin-bottom:22px" id="devStats"></div>
    <div class="panel"><div class="panel-head"><div class="toolbar">
        <input class="input" id="devSearch" placeholder="חיפוש תלמיד, כיתה או דגם">
        <select class="input" id="devFilter" style="min-width:150px">
          <option value="all">כל המכשירים</option><option value="online">מחוברים</option>
          <option value="offline">לא מחוברים</option><option value="issues">צריכים טיפול</option></select></div>
      </div><div class="class-chips" id="devClasses"></div><div class="rows" id="devRows">${loadingHtml}</div></div>
    <div class="save-bar" id="devBulk" hidden><span id="devBulkN"></span><span class="row-actions">
      ${can("remoteCommands") ? `<button class="btn sm ghost light" data-bulk="message">${ic("msg")}הודעה</button>
      <button class="btn sm ghost light" data-bulk="syncPolicy">${ic("sync")}סנכרון</button>
      <button class="btn sm ghost light" data-bulk="deviceLock">${ic("lock")}נעילת המכשיר</button>
      <button class="btn sm ghost light" data-bulk="deviceUnlock">${ic("unlock")}פתיחת המכשיר</button>
      <button class="btn sm ghost light" data-bulk="lockNow">${ic("lock")}נעילת הגדרות</button>` : ""}
      <button class="btn sm ghost light" data-bulk="class">${ic("users")}העברה לכיתה</button>
      <button class="btn sm ghost light" data-bulk="clear">ביטול</button></span></div>`);
  S.selected = new Set();
  S.classFilter = "";
  if (preset === "issues") $("devFilter").value = "issues";
  const draw = () => drawDevices();
  $("devSearch").oninput = draw;
  $("devFilter").onchange = draw;
  $("devClasses").onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) { S.classFilter = b.dataset.c; draw(); } };
  $("devBulk").onclick = async (e) => {
    const b = e.target.closest("[data-bulk]");
    if (!b) return;
    const list = S.devices.filter((d) => S.selected.has(d.id));
    const what = b.dataset.bulk;
    if (what === "clear") { S.selected.clear(); return draw(); }
    if (what === "message") return messageModal(list);
    if (what === "class") return moveClassModal(list);
    if (what === "deviceLock" || what === "deviceUnlock") return lockModal(list, what);
    if (what === "lockNow" && !confirm(`לנעול את ההגדרות ב-${list.length} טלפונים?`)) return;
    try { await sendToDevices(list, what, {}); toast(`נשלח ל-${list.length} טלפונים`); } catch (err) { fail(err); }
  };
  S.onDevices = draw;
  latestRelease().then(() => draw());
  draw();
  // Re-draw every 30s so "online"/"ago" labels stay accurate without new snapshots.
  const t = setInterval(draw, 30000);
  S.subs.push(() => clearInterval(t));
}

function drawDevices() {
  if (!$("devRows")) return;
  const all = S.devices, max = S.inst.maxStudents || 0;
  const online = all.filter(isOnline).length;
  const issues = all.filter((d) => deviceIssues(d).length).length;
  $("devStats").innerHTML = `
    <div class="card stat"><small>רשומים</small><b>${all.length}<span class="muted" style="font-size:16px"> / ${max}</span></b>
      <div class="bar"><i style="width:${max ? Math.min(100, (all.length / max) * 100) : 0}%"></i></div></div>
    <div class="card stat"><small>מחוברים עכשיו</small><b style="color:var(--accent)">${online}</b></div>
    <div class="card stat"><small>לא מחוברים</small><b>${all.length - online}</b></div>
    <div class="card stat"><small>צריכים טיפול</small><b style="color:${issues ? "var(--danger)" : "inherit"}">${issues}</b></div>`;
  const q = $("devSearch").value.trim().toLowerCase(), f = $("devFilter").value;
  const list = all.filter((d) => {
    if (f === "online" && !isOnline(d)) return false;
    if (f === "offline" && isOnline(d)) return false;
    if (f === "issues" && !deviceIssues(d).length) return false;
    if (S.classFilter && (d.className || "").trim() !== S.classFilter) return false;
    return !q || [d.studentName, d.className, d.model, d.label].some((v) => (v || "").toLowerCase().includes(q));
  });
  const classes = [...new Set(all.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  $("devClasses").innerHTML = classes.length ? [["", "כל הכיתות"], ...classes.map((c) => [c, c])].map(([v, t]) =>
    `<button type="button" data-c="${esc(v)}" class="${S.classFilter === v ? "on" : ""}">${esc(t)}<small>${v ? all.filter((d) => (d.className || "").trim() === v).length : all.length}</small></button>`).join("") : "";
  if (!all.length) {
    $("devRows").innerHTML = emptyHtml("phone", "עדיין לא נרשמו מכשירים", "בלשונית \"רישום מכשיר\" יש ברקוד שסורקים באפליקציה בטלפון של התלמיד");
    return;
  }
  $("devRows").innerHTML = list.length ? list.map((d) => {
    const iss = deviceIssues(d);
    return `<div class="row sel" data-dev="${esc(d.id)}">
      <input type="checkbox" class="pick" data-pick="${esc(d.id)}" ${S.selected?.has(d.id) ? "checked" : ""} aria-label="בחירה">
      <div class="dev-ic">${ic("phone")}<span class="st ${isLive(d) ? "live" : isOnline(d) ? "on" : ""}"></span></div>
      <div class="t"><b>${esc(d.studentName || d.label || "ללא שם")}</b>
        <small>${esc([d.className, [d.manufacturer, d.model].filter(Boolean).join(" ")].filter(Boolean).join(" · "))} · ${isOnline(d) ? (d.currentAppName ? "עכשיו ב" + esc(d.currentAppName) : "מחובר") : ago(d.lastSeen)}</small></div>
      <div class="r">${demoPill(d)}${d.manualLock === true ? `<span class="pill red">${ic("lock", 'style="width:13px;height:13px"')}נעול</span>` : ""}${iss.length ? `<span class="pill red" title="${esc(iss.join(", "))}">${esc(iss[0])}${iss.length > 1 ? " +" + (iss.length - 1) : ""}</span>` : ""}
        ${isOutdated(d) ? '<span class="pill warn">גרסה ישנה</span>' : ""}
        ${d.usageToday ? `<span class="pill" title="זמן מסך היום">${ic("clock", 'style="width:13px;height:13px"')}${fmtMinutes(d.usageToday.minutes || 0)}</span>` : ""}
        ${d.battery != null ? `<span class="pill">${d.charging ? "⚡" : ""}${d.battery}%</span>` : ""}</div></div>`;
  }).join("") : emptyHtml("phone", "אין תוצאות", "נסו חיפוש או סינון אחר");
  document.querySelectorAll("#devRows [data-dev]").forEach((r) => (r.onclick = (e) => {
    if (e.target.dataset.pick) return;
    openDevice(r.dataset.dev);
  }));
  document.querySelectorAll("#devRows [data-pick]").forEach((c) => (c.onchange = () => {
    if (c.checked) S.selected.add(c.dataset.pick); else S.selected.delete(c.dataset.pick);
    updateBulk();
  }));
  updateBulk();

  const refresh = $("btnRefreshAll");
  if (refresh) refresh.onclick = () => refreshAll(refresh);
  const msgAll = $("btnMessageAll");
  if (msgAll) msgAll.onclick = () => messageModal(S.devices);
  const lockAll = $("btnLockAll");
  if (lockAll) lockAll.onclick = () => lockModal(S.devices, "deviceLock");

  const upd = $("btnPushUpdate");
  if (upd) {
    const outdated = all.filter(isOutdated).length;
    upd.disabled = !RELEASE || !outdated;
    upd.title = !RELEASE ? "אין מידע על גרסה חדשה" : outdated ? `${outdated} מכשירים בגרסה ישנה` : "כל המכשירים מעודכנים";
    upd.onclick = () => pushUpdate();
  }
}

function updateBulk() {
  const bar = $("devBulk");
  if (!bar) return;
  bar.hidden = !S.selected.size;
  $("devBulkN").textContent = `${S.selected.size} נבחרו`;
}

/**
 * "רענון": a "ping" command to every device of the institution — each connected phone sends a
 * fresh report within seconds (the list updates live). Offline phones report when they reconnect.
 */
async function refreshAll(button) {
  const devices = S.devices;
  if (!devices.length) return toast("אין מכשירים לרענן");
  button.disabled = true;
  try {
    for (let i = 0; i < devices.length; i += 400) {
      const b = writeBatch(db);
      devices.slice(i, i + 400).forEach((d) => b.set(doc(collection(db, "devices", d.id, "commands")), {
        type: "ping", payload: {}, status: "pending", createdAt: serverTimestamp(), createdBy: S.email,
      }));
      await b.commit();
    }
    toast(`נשלחה בקשת דיווח ל-${devices.length} מכשירים. מכשירים מחוברים יתעדכנו תוך שניות`);
  } catch (e) { fail(e); }
  // A short pause stops repeated clicks from piling up commands.
  setTimeout(() => { button.disabled = false; }, 10_000);
}

// ----- App updates -----------------------------------------------------------
// The newest APK is described by downloads/version.json on this site. A manager's request is an
// `update` field on a policy layer doc (public/policy, class-…, device-…); phones read the highest
// one and show the mandatory-update screen (app update/AppUpdater.kt).
let RELEASE = null;

async function latestRelease() {
  try {
    // The unique query skips the CDN's cached copy (it keeps files for hours).
    const res = await fetch("../downloads/version.json?t=" + Date.now(), { cache: "no-store" });
    if (res.ok) RELEASE = await res.json();
  } catch { RELEASE = null; }
  return RELEASE;
}

const isOutdated = (d) => !!RELEASE && (d.appVersionCode || 0) < RELEASE.versionCode;

function pushUpdate() {
  const devices = S.devices;
  const classes = [...new Set(devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  openModal(`עדכון לגרסה ${RELEASE.versionName}`, `
    <p class="muted" style="margin:0">${devices.filter(isOutdated).length} מכשירים עדיין בגרסה ישנה. בטלפונים שנבחרו יופיע מסך עדכון שאי אפשר לדלג עליו (אפשר לדחות פעם אחת ב-10 דקות).</p>
    <div class="field"><label>למי לשלוח</label>
      <label class="check"><input type="radio" name="scope" value="school" checked><span><b>כל התלמידים</b></span></label>
      <label class="check"><input type="radio" name="scope" value="class"><span><b>כיתה</b>
        <select class="input" name="className" style="margin-top:6px">${classes.map((c) => `<option>${esc(c)}</option>`).join("")}</select></span></label>
      <label class="check"><input type="radio" name="scope" value="device"><span><b>תלמיד</b>
        <select class="input" name="deviceId" style="margin-top:6px">${devices.filter(isOutdated).map((d) => `<option value="${esc(d.id)}">${esc(d.studentName || d.label)}${d.className ? " · " + esc(d.className) : ""}</option>`).join("")}</select></span></label>
    </div>`,
  async (f) => {
    const scope = f.scope.value;
    const docId = scope === "class" ? classDocId(f.className.value) : scope === "device" ? deviceDocId(policyIdOf(f.deviceId.value)) : "policy";
    if ((scope === "class" && !f.className.value) || (scope === "device" && !f.deviceId.value)) throw new Error("בחרו למי לשלוח");
    await setDoc(doc(db, "institutions", S.inst.id, "public", docId), {
      update: {
        versionCode: RELEASE.versionCode,
        versionName: RELEASE.versionName,
        apkUrl: new URL("../downloads/" + (RELEASE.apk || "KosherGuard.apk"), location.href).href,
        requestedAt: serverTimestamp(),
        requestedBy: S.email,
      },
    }, { merge: true });
    toast("בקשת העדכון נשלחה. הטלפונים יציגו אותה תוך שניות");
  });
}

// ----- Device drawer ------------------------------------------------------
function closeDrawer() {
  clearSubs("drawerSubs");
  $("drawer").classList.remove("open");
  $("drawerBg").classList.remove("open");
  $("drawer").setAttribute("aria-hidden", "true");
}
$("drawerBg").onclick = closeDrawer;
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("drawer").classList.contains("open")) closeDrawer(); });

function openDevice(id) {
  clearSubs("drawerSubs");
  const dr = $("drawer");
  dr.innerHTML = loadingHtml;
  dr.classList.add("open"); $("drawerBg").classList.add("open"); dr.setAttribute("aria-hidden", "false");
  let built = false;
  S.drawerSubs.push(onSnapshot(doc(db, "devices", id), (snap) => {
    if (!snap.exists()) { closeDrawer(); return; }
    const d = demoView({ id, ...snap.data() });
    if (!built) { buildDrawer(d); built = true; }
    updateDrawer(d);
  }, fail));
}

function buildDrawer(d) {
  const dr = $("drawer");
  dr.innerHTML = `
    <div class="d-head"><div class="dev-ic">${ic("phone")}<span class="st" id="dSt"></span></div>
      <h2 id="dTitle"></h2><button class="icon-btn" id="dClose" aria-label="סגירה">${ic("close")}</button></div>
    <div class="d-body">
      <div id="dIssues"></div>
      <div class="panel" id="dUsageP" hidden><div class="panel-head"><h2>זמן מסך היום</h2><b id="dUsageT"></b></div><div class="panel-body" id="dUsage"></div></div>
      <div class="kv" id="dKv"></div>
      <details class="faq" style="margin:0"><summary>פרטים טכניים</summary><div class="kv" id="dKv2" style="margin-bottom:12px"></div></details>

      ${can("liveView") ? `<div class="panel"><div class="panel-head"><h2>צפייה חיה</h2><span id="dLiveState" class="pill"></span></div>
        <div class="panel-body stack" style="gap:10px"><p class="muted small" style="margin:0">המכשיר ידווח כל כמה שניות במשך 10 דקות (כשהוא מחובר לאינטרנט).</p>
        <div class="row-actions"><button class="btn sm" id="dLiveOn">${ic("eye")}הפעלה ל-10 דקות</button><button class="btn sm ghost" id="dLiveOff">הפסקה</button></div></div></div>` : ""}

      ${can("remoteCommands") ? `<div class="panel"><div class="panel-head"><h2>פקודות מרחוק</h2></div><div class="panel-body stack" style="gap:12px">
        <div class="row-actions">
          <button class="btn sm ghost" data-cmd="ping">${ic("bolt")}דיווח עכשיו</button>
          <button class="btn sm ghost" data-cmd="syncPolicy">${ic("sync")}סנכרון מדיניות</button>
          <button class="btn sm ghost" data-cmd="adminUnlock">${ic("unlock")}פתיחת הגדרות ל-15 דק'</button>
          <button class="btn sm ghost" data-cmd="lockNow">${ic("lock")}נעילת הגדרות</button></div>
        <div class="row-actions">
          <button class="btn sm danger" data-cmd="deviceLock">${ic("lock")}נעילת המכשיר</button>
          <button class="btn sm ghost" data-cmd="deviceUnlock">${ic("unlock")}פתיחת המכשיר</button>
          <button class="btn sm ghost" type="button" id="dFsMsg">${ic("msg")}הודעה על כל המסך</button></div>
        <form id="dUnlockApp" class="form-grid" style="align-items:end">
          <div class="field"><label>שחרור אפליקציה</label><input class="input ltr" name="pkg" list="dPkgList" placeholder="com.whatsapp" required></div>
          <div class="field"><label>לכמה זמן</label><select class="input" name="minutes"><option>15</option><option>30</option><option>60</option><option value="180">3 שעות</option></select></div>
          <datalist id="dPkgList">${Object.keys(APP_NAMES).map((p) => `<option value="${esc(p)}" label="${esc(appLabel(p))}">`).join("")}</datalist>
          <button class="btn sm full" type="submit">${ic("unlock")}שחרור</button></form>
        <form id="dMsg" style="display:flex;gap:8px"><input class="input" name="text" placeholder="הודעה שתופיע בטלפון" required><button class="btn sm">${ic("msg")}שליחה</button></form>
        <div><small class="muted">פקודות אחרונות</small><div class="log" id="dCmds" style="max-height:180px"></div></div>
      </div></div>` : ""}

      ${S.isSuper ? `<div class="panel"><div class="panel-head"><h2>ניהול הטלפון (מנהל מערכת בלבד)</h2></div><div class="panel-body stack" style="gap:10px">
        <p class="muted small" style="margin:0" id="dSysState"></p>
        <div class="row-actions">
          <button class="btn sm ghost" type="button" id="dResetLock">${ic("key")}איפוס נעילת המסך</button>
          <button class="btn sm danger" type="button" id="dWipe">${ic("trash")}מחיקת הטלפון (איפוס יצרן)</button></div>
        <p class="muted small" style="margin:0">איפוס הנעילה מסיר את הקוד / הסיסמה / התבנית, והתלמיד בוחר חדשה. מחיקה מחזירה את הטלפון להגדרות יצרן: כל המידע בו נמחק, והוא נשאר ברשימת המכשירים עד שתסירו אותו.</p>
      </div></div>` : ""}

      <div class="panel"><div class="panel-head"><h2>קוד שחרור בלי אינטרנט</h2></div><div class="panel-body stack" style="gap:10px">
        <p class="muted small" style="margin:0">כשהטלפון מציג "קוד אתגר" בן 6 ספרות, הקלידו אותו כאן ומסרו לתלמיד את הקוד שיתקבל.</p>
        <input class="input ltr mono" id="dChallenge" inputmode="numeric" maxlength="6" placeholder="קוד אתגר מהמכשיר">
        <div class="code-out" id="dCode" hidden></div></div></div>

      ${can("monitoring") ? `<div class="panel"><div class="panel-head"><h2>פעילות</h2>
        <div class="seg" id="dLogSeg" style="box-shadow:none;padding:3px">
          <button data-k="all" class="on">הכל</button><button data-k="dns">אתרים</button><button data-k="app">אפליקציות</button><button data-k="block">חסימות</button></div></div>
        <div class="panel-body stack" style="gap:12px"><div id="dTop"></div><div class="log" id="dLog"></div></div></div>` : ""}

      <div class="panel"><div class="panel-head"><h2>פרטי תלמיד</h2></div><form class="panel-body form-grid" id="dEdit">
        <div class="field"><label>שם התלמיד</label><input class="input" name="studentName"></div>
        <div class="field"><label>כיתה</label><input class="input" name="className"></div>
        <div class="field full"><label>הערות</label><textarea class="input" name="notes" rows="2"></textarea></div>
        <div class="full row-actions"><button class="btn sm" type="submit">שמירה</button>
          <button class="btn sm ghost" type="button" id="dPolicy">${ic("sliders")}מה חסום לתלמיד</button>
          <button class="btn sm ghost" type="button" id="dTime">${ic("clock")}זמני מסך לתלמיד</button>
          <button class="btn sm ghost" type="button" id="dReconnect">${ic("qr")}חיבור מחדש</button>
          <button class="btn sm danger" type="button" id="dRemove">${ic("trash")}הסרת המכשיר ממוסד הלימודים</button></div></form></div>
    </div>`;

  $("dClose").onclick = closeDrawer;
  const f = $("dEdit");
  f.studentName.value = d.studentName || ""; f.className.value = d.className || ""; f.notes.value = d.notes || "";
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      // A demo phone (see lockDemoForm) keeps its fixed demo details: only the notes are saved.
      await updateDoc(doc(db, "devices", d.id), f.dataset.demo ? { notes: f.notes.value.trim() }
        : { studentName: f.studentName.value.trim(), className: f.className.value.trim(), notes: f.notes.value.trim() });
      toast("נשמר");
    } catch (err) { fail(err); }
  };
  $("dRemove").onclick = () => removeDevice(d);
  $("dReconnect").onclick = () => reconnectDevice(d);
  $("dPolicy").onclick = () => go(`inst/${S.inst.id}/policy/${encodeURIComponent("device:" + d.id)}`);
  $("dTime").onclick = () => go(`inst/${S.inst.id}/time/${encodeURIComponent("device:" + d.id)}`);

  $("dChallenge").oninput = async (e) => {
    const ch = e.target.value.replace(/\D/g, "");
    e.target.value = ch;
    const out = $("dCode");
    if (ch.length !== 6) { out.hidden = true; return; }
    if (!d.label) { out.textContent = "הטלפון עוד לא קיבל מפתח שחרור. חברו אותו לאינטרנט ונסו שוב."; out.hidden = false; return; }
    const keys = await getKeys();
    if (!keys) return;
    out.textContent = await computeUnlockCode(keys.masterSecret, d.label, ch);
    out.hidden = false;
  };

  if (S.isSuper) wireSystemAdminPanel(d);

  if (can("liveView")) {
    $("dLiveOn").onclick = () => updateDoc(doc(db, "devices", d.id), { liveUntil: Timestamp.fromMillis(now() + 10 * 60 * 1000) }).then(() => toast("צפייה חיה הופעלה"), fail);
    $("dLiveOff").onclick = () => updateDoc(doc(db, "devices", d.id), { liveUntil: Timestamp.fromMillis(0) }).then(() => toast("צפייה חיה הופסקה"), fail);
  }

  if (can("remoteCommands")) {
    const send = (type, payload = {}) => addDoc(collection(db, "devices", d.id, "commands"), {
      type, payload, status: "pending", createdAt: serverTimestamp(), createdBy: S.email,
    }).then(() => toast("הפקודה נשלחה"), fail);
    document.querySelectorAll("[data-cmd]").forEach((b) => (b.onclick = () => {
      const c = b.dataset.cmd;
      if (c === "deviceLock" || c === "deviceUnlock") return lockModal([d], c);
      send(c, c === "adminUnlock" ? { minutes: 15 } : {});
    }));
    $("dFsMsg").onclick = () => messageModal([d]);
    $("dUnlockApp").onsubmit = (e) => {
      e.preventDefault();
      const fm = e.target;
      send("unlockApp", { pkg: fm.pkg.value.trim(), minutes: parseInt(fm.minutes.value, 10) });
      fm.reset();
    };
    $("dMsg").onsubmit = (e) => { e.preventDefault(); send("message", { text: e.target.text.value.trim() }); e.target.reset(); };
    S.drawerSubs.push(onSnapshot(query(collection(db, "devices", d.id, "commands"), orderBy("createdAt", "desc"), limit(8)), (snap) => {
      const names = { ping: "דיווח עכשיו", syncPolicy: "סנכרון מדיניות", adminUnlock: "פתיחת הגדרות", lockNow: "נעילת הגדרות", unlockApp: "שחרור אפליקציה", message: "הודעה",
        fullscreen: "הודעה על כל המסך", deviceLock: "נעילת המכשיר", deviceUnlock: "פתיחת המכשיר",
        resetLock: "איפוס נעילת מסך", wipe: "מחיקת הטלפון" };
      const st = { pending: ["ממתין", "warn"], done: ["בוצע", "green"], failed: ["נכשל", "red"] };
      $("dCmds").innerHTML = snap.docs.map((c) => {
        const x = c.data(), [label, cls] = st[x.status] || [x.status, ""];
        const extra = x.type === "unlockApp" ? ` · ${appLabel(x.payload?.pkg)}` : x.type === "message" ? ` · ${x.payload?.text}`
          : x.type === "fullscreen" ? ` · ${x.payload?.title || x.payload?.text || ""}${x.result === "read" ? " (נקראה)" : ""}` : "";
        return `<div style="grid-template-columns:52px 1fr auto"><time>${ms(x.createdAt) ? fmtTime(ms(x.createdAt)) : "…"}</time>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(names[x.type] || x.type)}${esc(extra)}</span><span class="pill ${cls}">${label}</span></div>`;
      }).join("") || '<span class="muted small">עדיין לא נשלחו פקודות</span>';
    }, fail));
  }

  if (can("monitoring")) {
    let kind = "all", entries = [];
    const drawLog = () => {
      const list = entries.filter((x) => kind === "all" || x.k === kind).slice(0, 300);
      const icons = { dns: "🌐", app: "📱", block: "⛔", unlock: "🔓", alert: "⚠️", event: "•" };
      $("dLog").innerHTML = list.length ? list.map((x) => `<div class="${x.k === "block" ? "blocked" : ""}"><time>${fmtTime(x.t)}</time><i>${icons[x.k] || "•"}</i>
        <span class="v" title="${esc(x.v)}">${esc(x.k === "app" || x.k === "block" ? appLabel(x.v) : x.v)}${x.n > 1 ? ` <span class="muted">×${x.n}</span>` : ""}</span></div>`).join("")
        : '<span class="muted small">אין פעילות מדווחת עדיין</span>';
      const counts = {};
      entries.filter((x) => x.k === "dns").forEach((x) => { counts[x.v] = (counts[x.v] || 0) + (x.n || 1); });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
      $("dTop").innerHTML = kind !== "app" && kind !== "block" && top.length
        ? `<small class="muted">האתרים הנפוצים</small><div class="chips" style="margin-top:6px">${top.map(([h, n]) => `<span class="chip mono" style="padding-left:10px">${esc(h)} <b>${n}</b></span>`).join("")}</div>` : "";
    };
    $("dLogSeg").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      kind = b.dataset.k;
      $("dLogSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      drawLog();
    };
    S.drawerSubs.push(onSnapshot(query(collection(db, "devices", d.id, "logs"), orderBy("to", "desc"), limit(30)), (snap) => {
      entries = snap.docs.flatMap((b) => b.data().entries || []).sort((a, b) => b.t - a.t);
      drawLog();
    }, fail));
  }
}

/**
 * A phone that became a demo phone (even while its drawer is open): its name and class show the
 * fixed demo details and can't be edited any more. One way only, like on the phone.
 */
function lockDemoForm(d) {
  const f = $("dEdit");
  if (!f || d.demo !== true || f.dataset.demo) return;
  f.dataset.demo = "1";
  f.studentName.value = d.studentName; f.className.value = d.className;
  f.studentName.disabled = f.className.disabled = true;
  f.notes.insertAdjacentHTML("afterend", '<small class="muted">מכשיר דמו: השם והכיתה קבועים, והוא פועל לפי הגדרות דמו קבועות (לא לפי מה שחסום במוסד הלימודים). כדי להחזיר אותו למכשיר רגיל צריך להסיר אותו ממוסד הלימודים ולרשום מחדש.</small>');
}

function updateDrawer(d) {
  lockDemoForm(d);
  $("dTitle").textContent = d.studentName || d.label || "מכשיר";
  $("dSt").className = "st " + (isLive(d) ? "live" : isOnline(d) ? "on" : "");
  const p = d.protection || {};
  const skipped = d.protectionSkipped || [];
  const perm = (key) => skipped.includes(key) ? '<span class="muted">לא נדרש</span>' : yes(p[key]);
  const yes = (v) => v === true ? '<span class="yes">פעיל</span>' : v === false ? '<span style="color:var(--danger);font-weight:700">כבוי</span>' : "—";
  const iss = deviceIssues(d);
  // The local changes and the phone's alert get boxes of their own below, each with its button.
  const others = iss.filter((x) => !x.startsWith("שונה ידנית") && !(openAlert(d) && (x.startsWith(d.lastAlert.text) || d.lastAlert.text.startsWith(x))));
  $("dIssues").innerHTML = (d.manualLock === true ? `<div class="callout danger" style="margin-bottom:10px">${ic("lock")}<div style="flex:1"><b>המכשיר נעול ידנית.</b>
      <span class="small muted">הוא יישאר נעול עד שתפתחו אותו ("פתיחת המכשיר" בפקודות מרחוק).</span></div></div>` : "") + (others.length ? `<div class="callout danger">${ic("shield")}<div><b>בעיות הגנה:</b> ${esc(others.join(" · "))}</div></div>` : "") +
    (d.localChanges?.length ? `<div class="callout warn">${ic("sliders")}<div style="flex:1"><b>הגדרות ששונו ידנית בטלפון:</b> ${esc(localChangesText(d))}.
      <br><span class="small muted">הטלפון לא פועל כרגע לפי מדיניות מוסד הלימודים בנושאים האלה.</span>
      ${can("remoteCommands") ? `<div style="margin-top:10px"><button class="btn sm" id="dRestorePolicy">${ic("sync")}החזרה למדיניות מוסד הלימודים</button></div>` : ""}</div></div>` : "") +
    (openAlert(d) ? `<div class="callout warn" style="margin-top:10px">${ic("info")}<div style="flex:1"><b>${esc(d.lastAlert.text)}</b> <span class="small muted">${esc(ago(d.lastAlert.at))}</span>
      ${alertPermission(d.lastAlert) ? '<br><span class="small muted">ההתראה תיעלם לבד ברגע שההרשאה תופעל שוב בטלפון.</span>'
        : '<div style="margin-top:10px"><button class="btn sm ghost" id="dAlertDone">טופל, להסיר את ההתראה</button></div>'}</div></div>` : "");
  const alertDone = $("dAlertDone");
  if (alertDone) alertDone.onclick = () => updateDoc(doc(db, "devices", d.id), { alertHandledAt: serverTimestamp() }).then(() => toast("ההתראה הוסרה"), fail);
  const restore = $("dRestorePolicy");
  if (restore) restore.onclick = () => addDoc(collection(db, "devices", d.id, "commands"), {
    type: "syncPolicy", payload: {}, status: "pending", createdAt: serverTimestamp(), createdBy: S.email,
  }).then(() => toast("נשלח. הטלפון יחזור למדיניות מוסד הלימודים תוך שניות"), fail);
  const kvHtml = (rows) => rows.map(([k, v]) => `<div><small>${k}</small><span>${typeof v === "string" && v.startsWith("<") ? v : esc(v)}</span></div>`).join("");
  const usage = d.usageToday;
  $("dUsageP").hidden = !usage;
  if (usage) {
    $("dUsageT").textContent = fmtMinutes(usage.minutes || 0);
    appIndex().then(() => { if ($("dUsage")) $("dUsage").innerHTML = usageBars((usage.top || []).map((a) => [a.p, a.m])) || '<span class="muted small">אין עדיין שימוש היום</span>'; });
  }
  $("dKv").innerHTML = kvHtml([
    ["מצב", isLive(d) ? "צפייה חיה" : isOnline(d) ? "מחובר" : "לא מחובר · " + ago(d.lastSeen)],
    ["אפליקציה פתוחה", d.currentAppName || (d.currentApp ? appLabel(d.currentApp) : "—")],
    ["סוללה", d.battery != null ? `${d.battery}%${d.charging ? " · בטעינה" : ""}` : "—"],
    ["חבילת סינון", CATALOG.profiles.find((p) => p.id === d.profileId)?.title || "—"],
  ]);
  $("dKv2").innerHTML = kvHtml([
    ["עדכון אחרון", fmtDateTime(d.lastSeen)],
    ["רשת", { wifi: "Wi-Fi", cell: "סלולר", none: "ללא" }[d.network] || "—"],
    ["דגם", [d.manufacturer, d.model].filter(Boolean).join(" ") || "—"],
    ["אנדרואיד / גרסה", `${d.androidVersion || "?"} / ${d.appVersion || "?"}`],
    ["סינון", d.filteringEnabled === false ? '<span style="color:var(--danger);font-weight:700">כבוי</span>' : '<span class="yes">פעיל</span>'],
    ["נגישות", perm("accessibility")],
    ["VPN תוכן", perm("vpn")],
    ["מנהל מכשיר", perm("deviceAdmin")],
    ["הצגה מעל אפליקציות", perm("overlay")],
    ["נתוני שימוש", perm("usage")],
    ["התראות", perm("notifications")],
    ["שעון", p.clock === false ? '<span style="color:var(--danger);font-weight:700">שונה ידנית</span>' : p.clock === true ? '<span class="yes">תקין</span>' : "—"],
    ["תווית מכשיר", `<span class="mono">${esc(d.label || "—")}</span>`],
    ["נרשם", fmtDateTime(d.enrolledAt)],
  ]);
  if ($("dLiveState")) {
    $("dLiveState").className = "pill " + (isLive(d) ? "red" : "");
    $("dLiveState").textContent = isLive(d) ? `פעיל עד ${fmtTime(ms(d.liveUntil))}` : "כבוי";
  }
}

// Erase / reset the screen lock: system admin only (also enforced by the Firestore rules).
// What each phone can do comes from its own report (app cloud/DeviceStatus: canWipe, canResetLock).
function wireSystemAdminPanel(d) {
  const name = d.studentName || d.label || "הטלפון";
  const state = d.deviceOwner ? "טלפון כשר (בעלים של המכשיר)."
    : d.canWipe ? "טלפון רגיל עם הרשאת מנהל: אפשר למחוק, אי אפשר לאפס נעילה."
    : "טלפון רגיל: אין לאפליקציה הרשאה למחוק אותו או לאפס את הנעילה (נדרשת הפעלה מחדש של הרשאת מנהל המכשיר בגרסה 3.24 ומעלה).";
  const lockNote = d.deviceOwner && !d.canResetLock ? " איפוס נעילה יהיה זמין אחרי שהתלמיד יפתח את הטלפון פעם אחת עם הקוד שלו." : "";
  $("dSysState").textContent = state + lockNote;
  $("dResetLock").disabled = !d.canResetLock;
  $("dWipe").disabled = !d.canWipe;
  const send = (type) => addDoc(collection(db, "devices", d.id, "commands"), {
    type, payload: {}, status: "pending", createdAt: serverTimestamp(), createdBy: S.email,
  });
  $("dResetLock").onclick = () => {
    if (!confirm(`להסיר את נעילת המסך של "${name}"?

הטלפון ייפתח בלי קוד, והתלמיד יוכל לבחור קוד חדש.`)) return;
    send("resetLock").then(() => toast("הפקודה נשלחה"), fail);
  };
  $("dWipe").onclick = () => {
    const typed = prompt(`מחיקת "${name}" מחזירה אותו להגדרות יצרן. כל המידע בטלפון יימחק, ואין דרך לבטל.

לאישור, הקלידו: מחיקה`);
    if (typed?.trim() !== "מחיקה") { if (typed != null) toast("לא נמחק: המילה לא הוקלדה נכון", true); return; }
    send("wipe").then(() => toast("פקודת המחיקה נשלחה. הטלפון יימחק כשיהיה מחובר לאינטרנט"), fail);
  };
}

async function removeDevice(d) {
  if (!confirm(`להסיר את "${d.studentName || d.label}" ממוסד הלימודים?\n\nהסינון יוסר מהטלפון (מיד, או כשיתחבר לאינטרנט) והאפליקציה תחזור למסך הפתיחה. המקום שלו במכסה יתפנה.`)) return;
  try {
    const refs = [];
    for (const sub of ["logs", "commands"]) (await getDocs(collection(db, "devices", d.id, sub))).forEach((x) => refs.push(x.ref));
    if (d.slot != null) refs.push(doc(db, "institutions", d.instId, "slots", String(d.slot)));
    refs.push(doc(db, "devices", d.id));
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => b.delete(r));
      await b.commit();
    }
    // The next student in this slot gets a fresh key, so this phone's codes never open theirs.
    const keys = d.slot != null && await getKeys();
    if (keys) setDoc(doc(db, "institutions", d.instId, "slotKeys", String(d.slot)),
      { ...(await makeSlotKey(keys.masterSecret, d.slot)), at: serverTimestamp() }).catch(() => {});
    // The student's own policy layer, if any (needs the editPolicy permission, so not in the batch).
    deleteDoc(doc(db, "institutions", d.instId, "public", deviceDocId(d.policyId || d.id))).catch(() => {});
    closeDrawer();
    toast("המכשיר הוסר. הסינון יוסר מהטלפון");
  } catch (e) { fail(e); }
}

// ----- Home ---------------------------------------------------------------
// The first thing a manager sees: what needs attention, and the things done most often.
function renderHome() {
  const inst = S.inst;
  // head() escapes the title itself: escaping the name here too turned ' into &#39; on screen.
  main(head(`שלום${S.user.displayName ? ", " + greetName(S.user.displayName) : ""}`, esc(inst.name)) + `
    <div class="grid-4" style="margin-bottom:22px" id="hStats"></div>
    <div id="hSteps"></div>
    <div class="home-grid">
      <div class="panel"><div class="panel-head"><h2>צריך טיפול</h2><a class="btn sm ghost" href="#/inst/${inst.id}/devices">כל המכשירים</a></div>
        <div class="rows" id="hIssues">${loadingHtml}</div></div>
      <div class="stack">
        <div class="panel"><div class="panel-head"><h2>פעולות מהירות</h2></div><div class="panel-body quick">
          <a href="#/inst/${inst.id}/enroll">${ic("qr")}<span>רישום מכשיר</span></a>
          <a href="#/inst/${inst.id}/time">${ic("clock")}<span>זמני מסך</span></a>
          <a href="#/inst/${inst.id}/policy">${ic("sliders")}<span>מה חסום</span></a>
          <a href="#/inst/${inst.id}/web">${ic("globe")}<span>סינון אתרים</span></a>
          <a href="#/inst/${inst.id}/store">${ic("store")}<span>החנות הכשרה</span></a>
          ${can("remoteCommands") ? `<button id="hMsgAll">${ic("msg")}<span>הודעה לתלמידים</span></button>` : ""}
          <a href="#/inst/${inst.id}/codes">${ic("key")}<span>קוד שחרור</span></a>
        </div></div>
        <div class="panel"><div class="panel-head"><h2>זמן מסך היום</h2><a class="btn sm ghost" href="#/inst/${inst.id}/time">הגדרה</a></div>
          <div class="panel-body" id="hUsage"></div></div>
      </div>
    </div>`);
  const msg = $("hMsgAll");
  if (msg) msg.onclick = () => messageModal(S.devices);
  const draw = () => {
    if (!$("hStats")) return;
    const all = S.devices, max = inst.maxStudents || 0;
    const online = all.filter(isOnline).length;
    const withIssues = all.filter((d) => deviceIssues(d).length);
    const outdated = all.filter(isOutdated);
    $("hStats").innerHTML = `
      <a class="card stat link" href="#/inst/${inst.id}/devices"><small>תלמידים רשומים</small><b>${all.length}<span class="muted" style="font-size:16px"> / ${max}</span></b>
        <div class="bar"><i style="width:${max ? Math.min(100, (all.length / max) * 100) : 0}%"></i></div></a>
      <a class="card stat link" href="#/inst/${inst.id}/devices"><small>מחוברים עכשיו</small><b style="color:var(--accent)">${online}</b></a>
      <a class="card stat link" href="#/inst/${inst.id}/devices/issues"><small>צריכים טיפול</small><b style="color:${withIssues.length ? "var(--danger)" : "inherit"}">${withIssues.length}</b></a>
      <a class="card stat link" href="#/inst/${inst.id}/devices"><small>בגרסה ישנה</small><b>${outdated.length}</b></a>`;
    $("hSteps").innerHTML = all.length ? "" : `<div class="panel" style="margin-bottom:22px"><div class="panel-head"><h2>שלושה צעדים ואתם מוכנים</h2></div><div class="panel-body">
      <ol class="steps" style="gap:10px">
        <li><h4>קובעים מה חסום</h4><p><a href="#/inst/${inst.id}/policy">בוחרים חבילת סינון</a> ו<a href="#/inst/${inst.id}/web">סינון אתרים</a>, ואם רוצים גם <a href="#/inst/${inst.id}/time">זמני מסך</a>.</p></li>
        <li><h4>בוחרים מה בחנות</h4><p><a href="#/inst/${inst.id}/store">החנות הכשרה</a> כבר מלאה. אפשר לכבות מה שלא מתאים.</p></li>
        <li><h4>רושמים טלפון ראשון</h4><p>שולחים לתלמידים את <a href="#/inst/${inst.id}/enroll">קישור הרישום</a>, או שהם סורקים את הברקוד במצלמה.</p></li>
      </ol></div></div>`;
    $("hIssues").innerHTML = withIssues.length ? withIssues.slice(0, 8).map((d) => {
      const iss = deviceIssues(d);
      return `<div class="row" data-dev="${esc(d.id)}"><div class="dev-ic">${ic("phone")}<span class="st ${isOnline(d) ? "on" : ""}"></span></div>
        <div class="t"><b>${esc(d.studentName || d.label || "ללא שם")}</b><small>${esc(d.className || "")}</small></div>
        <div class="r"><span class="pill red" title="${esc(iss.join(", "))}">${esc(iss[0])}${iss.length > 1 ? " +" + (iss.length - 1) : ""}</span></div></div>`;
    }).join("") : all.length ? emptyHtml("shield", "הכל תקין", "כל המכשירים מוגנים") : emptyHtml("phone", "עדיין אין מכשירים", "כשיירשמו מכשירים, כאן יופיע מה דורש טיפול");
    document.querySelectorAll("#hIssues [data-dev]").forEach((r) => (r.onclick = () => openDevice(r.dataset.dev)));
    const reported = all.filter((d) => d.usageToday);
    const perApp = {};
    reported.forEach((d) => (d.usageToday.top || []).forEach((a) => { perApp[a.p] = (perApp[a.p] || 0) + a.m; }));
    const top = Object.entries(perApp).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const avg = reported.length ? Math.round(reported.reduce((n, d) => n + (d.usageToday.minutes || 0), 0) / reported.length) : 0;
    if (reported.length && !APP_INDEX) appIndex().then(draw);
    $("hUsage").innerHTML = reported.length ? `<div class="muted small" style="margin-bottom:10px">בממוצע <b>${fmtMinutes(avg)}</b> לתלמיד</div>${usageBars(top)}`
      : '<span class="muted small">יופיע כאן אחרי שמכשירים ידווחו</span>';
  };
  S.onDevices = draw;
  latestRelease().then(draw);
  draw();
}

const fmtMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)} שע'${m % 60 ? ` ${m % 60} דק'` : ""}` : `${m} דק'`);
function usageBars(entries) {
  const max = Math.max(1, ...entries.map(([, m]) => m));
  return entries.map(([p, m]) => `<div class="ubar"><span class="n">${appIconHtml(p, 24)}${esc(pkgName(p))}</span><span class="m">${fmtMinutes(m)}</span>
    <div class="bar"><i style="width:${(m / max) * 100}%"></i></div></div>`).join("");
}

// ----- Commands to several phones ---------------------------------------------
async function sendToDevices(devices, type, payload = {}) {
  for (let i = 0; i < devices.length; i += 400) {
    const b = writeBatch(db);
    devices.slice(i, i + 400).forEach((d) => b.set(doc(collection(db, "devices", d.id, "commands")), {
      type, payload, status: "pending", createdAt: serverTimestamp(), createdBy: S.email,
    }));
    await b.commit();
  }
}

// Full-screen message colors (keep in sync with the app's notif/MessageOverlay.PALETTE).
const MSG_COLORS = {
  blue: ["#3b6bff", "#12c597", "כחול"], navy: ["#0b1630", "#2c4a8c", "כהה"], green: ["#0ea47a", "#7dd3a8", "ירוק"],
  red: ["#e5484d", "#ff9b4a", "אדום"], purple: ["#7c3aed", "#db6bf0", "סגול"], orange: ["#f97316", "#fbbf24", "כתום"],
};

/**
 * A message to students: a regular notification, or full screen — covering the phone until the
 * student taps its button (the app reports the tap back as the command's result "read").
 */
function messageModal(devices) {
  const one = devices.length === 1 ? devices[0] : null;
  const oneName = one ? esc(one.studentName || one.label || "התלמיד") : "";
  const classes = one ? [] : [...new Set(devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  openModal(one ? `הודעה ל${one.studentName || one.label || "תלמיד"}` : "הודעה לתלמידים", `
    <div class="grid-2" style="gap:10px">
      <label class="check"><input type="radio" name="kind" value="fullscreen" checked><span><b>על כל המסך</b><small>נשארת על המסך עד שהתלמיד לוחץ על הכפתור</small></span></label>
      <label class="check"><input type="radio" name="kind" value="message"><span><b>התראה רגילה</b><small>התראה בשורת ההתראות</small></span></label>
    </div>
    ${classes.length ? `<div class="field"><label>למי</label><select class="input" name="cls"><option value="">כל ${devices.length} הטלפונים</option>
      ${classes.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>` : `<p class="muted" style="margin:0">${one ? `יישלח רק לטלפון של ${oneName}` : `יישלח ל-${devices.length} טלפונים`}</p>`}
    <div class="msg-edit" style="display:grid;grid-template-columns:1fr 190px;gap:16px;align-items:start">
      <div class="stack" style="gap:10px">
        <div class="field fs-only"><label>כותרת</label><input class="input" name="title" maxlength="80" placeholder="למשל: תזכורת חשובה"></div>
        <div class="field"><label>ההודעה</label><textarea class="input" name="text" rows="4" required maxlength="1200" placeholder="מה התלמידים יראו"></textarea></div>
        <div class="grid-2 fs-only" style="gap:10px">
          <div class="field"><label>הכפתור</label><input class="input" name="button" maxlength="30" value="הבנתי"></div>
          <div class="field"><label>אפשר ללחוץ אחרי</label><select class="input" name="wait">
            <option value="0">מיד</option><option value="3">3 שניות</option><option value="5">5 שניות</option><option value="10">10 שניות</option>
            <option value="15">15 שניות</option><option value="30">30 שניות</option><option value="60">דקה</option></select></div></div>
        <div class="field fs-only"><label>צבע</label><div id="msgColors" style="display:flex;gap:8px;flex-wrap:wrap">
          ${Object.entries(MSG_COLORS).map(([k, [a, b, n]], i) => `<label title="${n}" style="cursor:pointer"><input type="radio" name="color" value="${k}" ${i ? "" : "checked"} style="display:none">
            <span style="display:block;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,${a},${b});box-shadow:0 0 0 2px #fff,0 0 0 4px transparent" data-sw="${k}"></span></label>`).join("")}</div></div>
      </div>
      <div class="fs-only" id="msgPreview" style="border-radius:26px;padding:8px;background:#111;box-shadow:0 14px 30px -12px #0007">
        <div id="msgScreen" style="border-radius:20px;height:330px;color:#fff;display:flex;flex-direction:column;align-items:center;padding:22px 14px 14px;text-align:center;overflow:hidden">
          <span id="pvFrom" style="font-size:9.5px;font-weight:700;background:#ffffff33;padding:3px 9px;border-radius:99px"></span>
          <span style="width:52px;height:52px;border-radius:50%;background:#ffffff2e;display:grid;place-items:center;font-size:24px;margin-top:16px">📢</span>
          <b id="pvTitle" style="font-size:15px;margin-top:12px;line-height:1.3"></b>
          <span id="pvText" style="font-size:11px;opacity:.95;margin-top:8px;line-height:1.45;flex:1;overflow:hidden;white-space:pre-wrap;word-break:break-word"></span>
          <span id="pvBtn" style="background:#fff;border-radius:11px;width:100%;padding:9px 0;font-weight:800;font-size:12px;margin-top:10px"></span>
        </div>
      </div>
    </div>`,
  async (f) => {
    const list = f.cls?.value ? devices.filter((d) => (d.className || "").trim() === f.cls.value) : devices;
    if (!list.length) throw new Error("אין טלפונים לשליחה");
    const text = f.text.value.trim();
    if (f.kind.value === "fullscreen") {
      await sendToDevices(list, "fullscreen", { title: f.title.value.trim(), text, button: f.button.value.trim() || "הבנתי", color: f.color.value,
        waitSeconds: parseInt(f.wait.value, 10) || 0 });
    } else {
      await sendToDevices(list, "message", { text });
    }
    toast(one ? `נשלח ל${one.studentName || one.label || "תלמיד"}` : `נשלח ל-${list.length} טלפונים`);
  }, "שליחה");

  const f = $("modal").querySelector("form");
  const draw = () => {
    const fs = f.kind.value === "fullscreen";
    f.querySelectorAll(".fs-only").forEach((el) => (el.style.display = fs ? "" : "none"));
    f.querySelector(".msg-edit").style.gridTemplateColumns = fs ? "1fr 190px" : "1fr";
    const [a, b] = MSG_COLORS[f.color.value] || MSG_COLORS.blue;
    $("msgScreen").style.background = `linear-gradient(135deg,${a},${b})`;
    $("pvFrom").textContent = "הודעה מ" + (S.inst?.name || "מוסד הלימודים");
    $("pvTitle").textContent = f.title.value || "";
    $("pvText").textContent = f.text.value || "כאן יופיע הטקסט של ההודעה";
    const wait = parseInt(f.wait.value, 10) || 0;
    $("pvBtn").textContent = (f.button.value || "הבנתי") + (wait ? ` (${wait})` : "");
    $("pvBtn").style.opacity = wait ? ".6" : "1";
    $("pvBtn").style.color = a;
    f.querySelectorAll("[data-sw]").forEach((s) => (s.style.boxShadow = `0 0 0 2px #fff,0 0 0 4px ${s.dataset.sw === f.color.value ? "#3b6bff" : "transparent"}`));
  };
  f.addEventListener("input", draw);
  f.addEventListener("change", draw);
  draw();
}

/**
 * "נעילת המכשיר" / "פתיחת המכשיר": the whole phone locked by hand (like Family Link), for one
 * student, the chosen students, a class or everyone, until it's opened again. A deviceLock or
 * deviceUnlock command each; `at` lets the phone ignore an older one that arrives late.
 */
function lockModal(devices, action) {
  const one = devices.length === 1 ? devices[0] : null;
  const who = one ? esc(one.studentName || one.label || "התלמיד") : "";
  const classes = one ? [] : [...new Set(devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  openModal(one ? `נעילה ופתיחה · ${one.studentName || one.label || "תלמיד"}` : "נעילת מכשירים", `
    <div class="grid-2" style="gap:10px">
      <label class="check"><input type="radio" name="act" value="deviceLock" ${action !== "deviceUnlock" ? "checked" : ""}><span><b>נעילת המכשיר</b><small>כל הטלפון נעול, חוץ משיחות טלפון, עד שתפתחו אותו</small></span></label>
      <label class="check"><input type="radio" name="act" value="deviceUnlock" ${action === "deviceUnlock" ? "checked" : ""}><span><b>פתיחת המכשיר</b><small>הטלפון חוזר לפעול כרגיל</small></span></label>
    </div>
    ${one ? `<p class="muted" style="margin:0">רק הטלפון של ${who}</p>` : classes.length ? `<div class="field"><label>למי</label><select class="input" name="cls"><option value="">כל ${devices.length} הטלפונים</option>
      ${classes.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>` : `<p class="muted" style="margin:0">${devices.length} טלפונים</p>`}
    <div class="field lock-only"><label>הודעה במסך הנעילה (לא חובה)</label><input class="input" name="text" maxlength="300" placeholder="למשל: הטלפון נעול עד סוף השיעור"></div>
    <p class="muted small" style="margin:0">טלפון שלא מחובר לאינטרנט יינעל או ייפתח כשיתחבר. קוד שחרור של מנהל (בלי אינטרנט) פותח אותו זמנית.</p>`,
  async (f) => {
    const list = f.cls?.value ? devices.filter((d) => (d.className || "").trim() === f.cls.value) : devices;
    if (!list.length) throw new Error("אין טלפונים");
    const lock = f.act.value === "deviceLock";
    await sendToDevices(list, f.act.value, lock ? { at: Date.now(), text: f.text.value.trim() } : { at: Date.now() });
    toast(`${lock ? "נשלחה נעילה" : "נשלחה פתיחה"} ${one ? "ל" + (one.studentName || one.label || "תלמיד") : `ל-${list.length} טלפונים`}`);
  }, "שליחה");
  const f = $("modal").querySelector("form");
  const draw = () => { f.querySelector(".lock-only").style.display = f.act.value === "deviceLock" ? "" : "none"; };
  f.addEventListener("change", draw);
  draw();
}

function moveClassModal(devices) {
  openModal(`העברה לכיתה · ${devices.length} תלמידים`, `
    <div class="field"><label>שם הכיתה</label><input class="input" name="cls" list="classList" required>
      <datalist id="classList">${[...new Set(S.devices.map((d) => d.className).filter(Boolean))].map((c) => `<option>${esc(c)}</option>`).join("")}</datalist></div>`,
  async (f) => {
    const b = writeBatch(db);
    devices.forEach((d) => b.update(doc(db, "devices", d.id), { className: f.cls.value.trim() }));
    await b.commit();
    toast("הועברו");
  });
}

// ----- Search everywhere (Ctrl+K) ----------------------------------------------
function openSearch() {
  if (!S.inst) return;
  const m = $("palette");
  m.innerHTML = `<input class="input" id="palIn" placeholder="חיפוש תלמיד, כיתה או מסך…" autocomplete="off"><div id="palOut"></div>`;
  const pages = [...INST_TABS.filter((t) => !t.perm || can(t.perm)).map((t) => ({ icon: t.icon, title: t.label, sub: "מסך", go: () => go(`inst/${S.inst.id}/${t.id}`) }))];
  const classes = [...new Set(S.devices.map((d) => (d.className || "").trim()).filter(Boolean))];
  const draw = () => {
    const q = $("palIn").value.trim().toLowerCase();
    const hit = (s) => (s || "").toLowerCase().includes(q);
    const out = [
      ...S.devices.filter((d) => q && [d.studentName, d.label, d.className, d.model].some(hit)).slice(0, 8)
        .map((d) => ({ icon: "phone", title: d.studentName || d.label, sub: d.className || "תלמיד", go: () => openDevice(d.id) })),
      ...classes.filter((c) => q && hit(c)).slice(0, 4).flatMap((c) => [
        { icon: "clock", title: `זמני מסך · ${c}`, sub: "כיתה", go: () => go(`inst/${S.inst.id}/time/${encodeURIComponent("class:" + c)}`) },
        { icon: "sliders", title: `מה חסום · ${c}`, sub: "כיתה", go: () => go(`inst/${S.inst.id}/policy/${encodeURIComponent("class:" + c)}`) },
      ]),
      ...pages.filter((p) => !q || hit(p.title)),
    ];
    $("palOut").innerHTML = out.map((o, i) => `<button type="button" data-i="${i}" class="${i === sel ? "on" : ""}">${ic(o.icon)}<b>${esc(o.title)}</b><small>${esc(o.sub)}</small></button>`).join("")
      || '<div class="empty" style="padding:24px">לא נמצא</div>';
    current = out;
  };
  let sel = 0, current = [];
  const pick = (o) => { if (o) { m.close(); o.go(); } };
  $("palIn").oninput = () => { sel = 0; draw(); };
  $("palIn").onkeydown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(current.length - 1, sel + 1); draw(); }
    if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    if (e.key === "Enter") { e.preventDefault(); pick(current[sel]); }
  };
  $("palOut").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) pick(current[+b.dataset.i]); };
  m.onclick = (e) => { if (e.target === m) m.close(); };
  m.showModal();
  draw();
  $("palIn").focus();
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
});

// ----- App picker -----------------------------------------------------------
// Everything a manager picks apps with: type a name in Hebrew or English and click it, or paste a
// Google Play link. Names and icons come from the store catalog.
let APP_INDEX = null;
async function appIndex() {
  if (APP_INDEX) return APP_INDEX;
  const map = new Map(Object.entries(APP_NAMES).map(([p, n]) => [p, { p, n }]));
  try { (await storeCatalog()).apps.forEach((a) => map.set(a.p, { p: a.p, n: a.n, i: a.i })); } catch { /* names only */ }
  APP_INDEX = map;
  return map;
}
function appIconHtml(pkg, size = 28) {
  const a = APP_INDEX?.get(pkg);
  const style = `width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.26)}px`;
  return a?.i ? `<img class="aic" src="${esc(playIcon(a.i))}" alt="" loading="lazy" style="${style}">`
    : `<span class="aic ph" style="${style};font-size:${Math.round(size * 0.45)}px">${esc((a?.n || pkg)[0].toUpperCase())}</span>`;
}
const pkgName = (pkg) => APP_INDEX?.get(pkg)?.n || appLabel(pkg);

/** Returns a getter for the current list; getter.add(packages) adds more from outside. */
function appPicker(container, initial, readOnly, onChange = () => {}) {
  const list = [...initial];
  const id = "ap" + Math.random().toString(36).slice(2, 8);
  container.innerHTML = `<div class="chips" id="${id}_chips"></div>
    ${readOnly ? "" : `<div class="picker"><input class="input" id="${id}_in" placeholder="הקלידו שם אפליקציה, או הדביקו קישור מ-Google Play" autocomplete="off">
      <div class="picker-menu" id="${id}_menu" hidden></div></div>`}`;
  const drawChips = () => {
    $(id + "_chips").innerHTML = list.map((p, i) => `<span class="chip app" title="${esc(p)}">${appIconHtml(p, 22)}${esc(pkgName(p))}${readOnly ? "" : `<button type="button" data-i="${i}" aria-label="הסרה">×</button>`}</span>`).join("")
      || '<span class="muted small">עדיין אין אפליקציות</span>';
  };
  const addOne = (p) => { if (!list.includes(p)) list.push(p); };
  appIndex().then(() => { if ($(id + "_chips")) drawChips(); });
  drawChips();
  const getter = () => list;
  getter.add = (pkgs) => { pkgs.forEach(addOne); drawChips(); onChange(); };
  if (readOnly) return getter;
  const inp = $(id + "_in"), menu = $(id + "_menu");
  let results = [];
  const drawMenu = async () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { menu.hidden = true; return; }
    const map = await appIndex();
    const pasted = (inp.value.match(/[?&]id=([A-Za-z0-9._]+)/) || [])[1] || (PKG_RE.test(inp.value.trim()) ? inp.value.trim() : null);
    results = [...map.values()].filter((a) => !list.includes(a.p) && (a.n.toLowerCase().includes(q) || a.p.toLowerCase().includes(q))).slice(0, 8);
    if (pasted && !results.some((a) => a.p === pasted) && !list.includes(pasted)) results.unshift({ p: pasted, n: map.get(pasted)?.n || pasted });
    menu.innerHTML = results.map((a, i) => `<button type="button" data-r="${i}">${appIconHtml(a.p, 30)}<b>${esc(a.n)}</b><small>${esc(a.p)}</small></button>`).join("")
      || '<div class="muted small" style="padding:10px">לא נמצאה אפליקציה בשם הזה. אפשר להדביק קישור מ-Google Play.</div>';
    menu.hidden = false;
  };
  const choose = (a) => { addOne(a.p); inp.value = ""; menu.hidden = true; drawChips(); onChange(); inp.focus(); };
  inp.oninput = drawMenu;
  inp.onfocus = drawMenu;
  inp.onblur = () => setTimeout(() => { menu.hidden = true; }, 150);
  inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); if (results[0] && !menu.hidden) choose(results[0]); } };
  menu.onmousedown = (e) => { const b = e.target.closest("[data-r]"); if (b) { e.preventDefault(); choose(results[+b.dataset.r]); } };
  $(id + "_chips").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { list.splice(+b.dataset.i, 1); drawChips(); onChange(); } };
  return getter;
}

// ----- Unsaved changes ------------------------------------------------------
function saveBar(onSave) {
  const bar = document.createElement("div");
  bar.className = "save-bar";
  bar.hidden = true;
  bar.innerHTML = `<span>יש שינויים שלא נשמרו</span><span class="row-actions"><button type="button" class="btn sm ghost light" data-undo>ביטול</button><button type="button" class="btn green sm" data-save>שמירה ושליחה לטלפונים</button></span>`;
  $("main").appendChild(bar);
  const mark = () => { S.dirty = true; bar.hidden = false; };
  const clear = () => { S.dirty = false; bar.hidden = true; };
  bar.querySelector("[data-save]").onclick = async (e) => {
    e.target.disabled = true;
    try { if (await onSave() !== false) clear(); } catch (err) { fail(err); }
    e.target.disabled = false;
  };
  bar.querySelector("[data-undo]").onclick = () => { clear(); route(); };
  window.onbeforeunload = () => (S.dirty ? true : undefined);
  return mark;
}

// ----- Screen time ------------------------------------------------------------
// Same three layers as the policy: settings.appGroups (matched by id between layers),
// settings.appTimeLimits (package → minutes), the daily limit and the sleep hours.
const MINUTE_PRESETS = [15, 30, 60, 120];

async function renderTime(scopeParam) {
  main(loadingHtml);
  const scope = decodeURIComponent(scopeParam || "school");
  const devSnap = await getDocs(query(collection(db, "devices"), where("instId", "==", S.inst.id)));
  const devices = devSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.studentName || a.label || "").localeCompare(b.studentName || b.label || "", "he"));
  const classes = [...new Set(devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  let kind = "school", docId = "policy", title = "כל מוסד הלימודים", target = "", classOfDevice = "";
  if (scope.startsWith("class:")) { kind = "class"; target = scope.slice(6); docId = classDocId(target); title = "כיתה " + target; }
  if (scope.startsWith("device:")) {
    kind = "device"; target = scope.slice(7);
    const d = devices.find((x) => x.id === target);
    docId = deviceDocId(d?.policyId || target);
    classOfDevice = (d?.className || "").trim();
    title = d ? (d.studentName || d.label) + (d.className ? " · " + d.className : "") : "תלמיד";
  }
  const ref = (id) => doc(db, "institutions", S.inst.id, "public", id);
  const [own, school, cls] = await Promise.all([
    getDoc(ref(docId)),
    kind === "school" ? null : getDoc(ref("policy")),
    classOfDevice ? getDoc(ref(classDocId(classOfDevice))) : null,
  ]);
  const data = own.exists() ? own.data() : {};
  const s = data.settings || {};
  const upper = { ...DEFAULT_SETTINGS, ...(school?.data()?.settings || {}), ...(cls?.data()?.settings || {}) };
  const inheritedGroups = kind === "school" ? [] : [
    ...((school?.data()?.settings || {}).appGroups || []).map((g) => ({ ...g, from: "כל מוסד הלימודים" })),
    ...((cls?.data()?.settings || {}).appGroups || []).map((g) => ({ ...g, from: "הכיתה" })),
  ];
  const inheritedApps = kind === "school" ? {} : { ...(school?.data()?.settings || {}).appTimeLimits, ...(cls?.data()?.settings || {}).appTimeLimits };
  await appIndex();
  const catalog = await storeCatalog().catch(() => ({ categories: [], apps: [] }));
  const ro = !can("editPolicy");
  const go2 = (x) => go(`inst/${S.inst.id}/time/${encodeURIComponent(x)}`);

  const groups = (s.appGroups || []).map((g) => ({ ...g }));
  const appLimits = Object.entries(s.appTimeLimits || {}).map(([p, m]) => ({ p, m }));
  const hasOwnDaily = s.dailyDeviceLimitEnabled !== undefined;
  const hasOwnSleep = s.downtimeEnabled !== undefined;
  const eff = { ...upper, ...s };

  main(head("זמני מסך", `${esc(title)}${kind === "school" ? "" : " · נוסף על מה שנקבע למעלה"}`, ro ? '<span class="pill warn">צפייה בלבד</span>' : "") +
    scopeBarHtml(kind, target, classes, devices) + `
    <div class="stack">
      <div class="callout" style="margin:0">${ic("info")}<div>לכל קבוצה או אפליקציה יש זמן משלה ליום. כשהוא נגמר, הן נחסמות עד מחר. מה שיש לו זמן משלו <b>לא נספר</b> במגבלה היומית של כל הטלפון, ואפליקציות חיוניות לא נחסמות לעולם.</div></div>

      <div class="panel"><div class="panel-head"><div><h2>קבוצות אפליקציות</h2><small class="muted">זמן אחד משותף לכל האפליקציות בקבוצה</small></div>
        ${ro ? "" : `<button type="button" class="btn sm" id="tAddGroup">${ic("plus")}קבוצה חדשה</button>`}</div>
        <div class="panel-body stack" id="tGroups"></div></div>

      <div class="panel"><div class="panel-head"><div><h2>אפליקציה עם זמן משלה</h2><small class="muted">למשל WhatsApp, חצי שעה ביום</small></div></div>
        <div class="panel-body stack" style="gap:10px"><div id="tApps"></div>${ro ? "" : '<div id="tAddApp"></div>'}</div></div>

      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h2>מגבלה יומית לכל הטלפון</h2></div><div class="panel-body stack" style="gap:10px">
          ${kind === "school" ? "" : `<label class="check"><input type="checkbox" id="tOwnDaily" ${hasOwnDaily ? "checked" : ""}><span><b>הגדרה מיוחדת ל${esc(title)}</b><small>בלי זה: ${upper.dailyDeviceLimitEnabled ? fmtMinutes(upper.dailyDeviceLimitMinutes) + " ביום" : "אין מגבלה"}</small></span></label>`}
          <div id="tDailyBox" class="stack" style="gap:10px">
            <label class="check"><input type="checkbox" id="tDailyOn" ${eff.dailyDeviceLimitEnabled ? "checked" : ""}><span><b>הגבלת שימוש יומי</b><small>אחרי המכסה הטלפון ננעל, חוץ מאפליקציות חיוניות</small></span></label>
            <div class="mins" id="tDailyMins"></div>
            ${kind === "school" ? `<label class="check"><input type="checkbox" id="tEssCount" ${s.essentialCountsTowardTime ? "checked" : ""}><span><b>אפליקציות חיוניות נספרות בזמן</b><small>הן לא נחסמות, אבל הזמן בהן יורד מהמכסה</small></span></label>` : ""}
          </div></div></div>
        <div class="panel"><div class="panel-head"><h2>שעות שינה</h2></div><div class="panel-body stack" style="gap:10px">
          ${kind === "school" ? "" : `<label class="check"><input type="checkbox" id="tOwnSleep" ${hasOwnSleep ? "checked" : ""}><span><b>הגדרה מיוחדת ל${esc(title)}</b><small>בלי זה: ${upper.downtimeEnabled ? `${minutesToTime(upper.downtimeStartMinutes)} עד ${minutesToTime(upper.downtimeEndMinutes)}` : "אין שעות שינה"}</small></span></label>`}
          <div id="tSleepBox" class="stack" style="gap:10px">
            <label class="check"><input type="checkbox" id="tSleepOn" ${eff.downtimeEnabled ? "checked" : ""}><span><b>נעילה בשעות קבועות</b><small>רק האפליקציות החיוניות זמינות</small></span></label>
            <div class="form-grid"><div class="field"><label>מ-</label><input class="input" type="time" id="tFrom" value="${minutesToTime(eff.downtimeStartMinutes)}"></div>
              <div class="field"><label>עד</label><input class="input" type="time" id="tTo" value="${minutesToTime(eff.downtimeEndMinutes)}"></div></div>
          </div></div></div>
      </div>
    </div>`);

  bindScopeBar(go2);
  let mark = () => {};
  const minutesControl = (container, value, onSet, { allowZero = false } = {}) => {
    const draw = (v) => {
      container.innerHTML = `${MINUTE_PRESETS.map((m) => `<button type="button" class="${v === m ? "on" : ""}" data-m="${m}" ${ro ? "disabled" : ""}>${fmtMinutes(m)}</button>`).join("")}
        <span class="own"><input class="input" type="number" min="${allowZero ? 0 : 1}" max="1440" value="${v}" ${ro ? "disabled" : ""}> דק'</span>`;
    };
    draw(value);
    container.onclick = (e) => { const b = e.target.closest("[data-m]"); if (b) { const v = +b.dataset.m; draw(v); onSet(v); mark(); } };
    container.onchange = (e) => {
      if (e.target.tagName !== "INPUT") return;
      const v = Math.max(allowZero ? 0 : 1, Math.min(1440, parseInt(e.target.value, 10) || 0));
      draw(v); onSet(v); mark();
    };
  };

  const drawGroups = () => {
    const box = $("tGroups");
    const inheritedHtml = inheritedGroups.filter((g) => !groups.some((o) => o.id === g.id)).map((g) => `
      <div class="group-card inh"><div class="g-top"><b>${esc(g.name)}</b><span class="pill">${fmtMinutes(g.minutes)} ביום</span><span class="muted small" style="flex:1">מ${esc(g.from)}</span>
        ${ro ? "" : `<button type="button" class="btn sm ghost" data-over="${esc(g.id)}">שינוי ל${esc(title)}</button>`}</div>
        <div class="chips">${(g.packages || []).map((p) => `<span class="chip app">${appIconHtml(p, 22)}${esc(pkgName(p))}</span>`).join("")}</div></div>`).join("");
    box.innerHTML = inheritedHtml + groups.map((g, i) => `
      <div class="group-card"><div class="g-top"><input class="input g-name" data-name="${i}" placeholder="שם הקבוצה, למשל משחקים" value="${esc(g.name)}" ${ro ? "disabled" : ""}>
        ${ro ? "" : `<button type="button" class="icon-btn" data-rm="${i}" title="מחיקת הקבוצה">${ic("trash")}</button>`}</div>
        <div class="mins" id="gMins${i}"></div>
        <div id="gApps${i}"></div>
        ${ro || !catalog.categories.length ? "" : `<select class="input g-cat" data-cat="${i}"><option value="">הוספת כל האפליקציות מקטגוריה בחנות…</option>
          ${catalog.categories.map((c) => `<option value="${c.id}">${c.emoji || ""} ${esc(c.title)}</option>`).join("")}</select>`}
      </div>`).join("");
    if (!inheritedHtml && !groups.length) box.innerHTML = emptyHtml("grid", "עדיין אין קבוצות", "למשל: \"משחקים\", 30 דקות ביום לכל המשחקים יחד");
    groups.forEach((g, i) => {
      minutesControl($("gMins" + i), g.minutes, (v) => { g.minutes = v; }, { allowZero: kind !== "school" });
      g._get = appPicker($("gApps" + i), g._get ? g._get() : g.packages || [], ro, () => mark());
    });
  };
  $("tGroups").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { groups.splice(+rm.dataset.rm, 1); drawGroups(); mark(); }
    const over = e.target.closest("[data-over]");
    if (over) { const g = inheritedGroups.find((x) => x.id === over.dataset.over); groups.push({ id: g.id, name: g.name, minutes: g.minutes, packages: [...(g.packages || [])] }); drawGroups(); mark(); }
  });
  $("tGroups").addEventListener("input", (e) => { const i = e.target.dataset.name; if (i !== undefined) { groups[+i].name = e.target.value; mark(); } });
  $("tGroups").addEventListener("change", (e) => {
    const i = e.target.dataset.cat;
    if (i === undefined || !e.target.value) return;
    groups[+i]._get.add(catalog.apps.filter((a) => a.c === e.target.value).map((a) => a.p));
    e.target.value = "";
  });
  const add = $("tAddGroup");
  if (add) add.onclick = () => { groups.push({ id: "g" + randomToken(4), name: "", minutes: 30, packages: [] }); drawGroups(); mark(); document.querySelector(`[data-name="${groups.length - 1}"]`)?.focus(); };

  const drawApps = () => {
    const inh = Object.entries(inheritedApps).filter(([p]) => !appLimits.some((a) => a.p === p));
    $("tApps").innerHTML = inh.map(([p, m]) => `<div class="limit-row inh">${appIconHtml(p, 34)}<b>${esc(pkgName(p))}</b><span class="pill">${fmtMinutes(m)} ביום</span>
        ${ro ? "" : `<button type="button" class="btn sm ghost" data-overapp="${esc(p)}">שינוי</button>`}</div>`).join("") +
      appLimits.map((a, i) => `<div class="limit-row">${appIconHtml(a.p, 34)}<b title="${esc(a.p)}">${esc(pkgName(a.p))}</b>
        <div class="mins" id="aMins${i}"></div>${ro ? "" : `<button type="button" class="icon-btn" data-rmapp="${i}" title="הסרה">${ic("trash")}</button>`}</div>`).join("") ||
      '<span class="muted small">עדיין אין. הוסיפו אפליקציה למטה.</span>';
    appLimits.forEach((a, i) => minutesControl($("aMins" + i), a.m, (v) => { a.m = v; }, { allowZero: kind !== "school" }));
  };
  $("tApps").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rmapp]");
    if (rm) { appLimits.splice(+rm.dataset.rmapp, 1); drawApps(); mark(); }
    const over = e.target.closest("[data-overapp]");
    if (over) { appLimits.push({ p: over.dataset.overapp, m: inheritedApps[over.dataset.overapp] }); drawApps(); mark(); }
  });
  if (!ro) {
    // The picker here only feeds the rows above: pick an app, and it becomes a row of its own.
    const adder = appPicker($("tAddApp"), [], false, () => {
      const list = adder();
      while (list.length) { const p = list.pop(); if (!appLimits.some((a) => a.p === p)) appLimits.push({ p, m: 30 }); }
      $("tAddApp").querySelector(".chips").innerHTML = "";
      drawApps(); mark();
    });
    $("tAddApp").querySelector(".chips").innerHTML = "";
  }

  let dailyMinutes = eff.dailyDeviceLimitMinutes;
  minutesControl($("tDailyMins"), dailyMinutes, (v) => { dailyMinutes = v; });
  const syncOwn = () => {
    const d = $("tOwnDaily"), n = $("tOwnSleep");
    $("tDailyBox").hidden = d ? !d.checked : false;
    $("tSleepBox").hidden = n ? !n.checked : false;
    $("tDailyMins").hidden = !$("tDailyOn").checked;
    $("tSleepBox").querySelector(".form-grid").hidden = !$("tSleepOn").checked;
  };
  syncOwn();
  document.querySelectorAll("#tOwnDaily,#tOwnSleep,#tDailyOn,#tSleepOn,#tEssCount,#tFrom,#tTo").forEach((x) => x.addEventListener("change", () => { syncOwn(); mark(); }));
  drawGroups();
  drawApps();
  if (ro) { document.querySelectorAll("#main input,#main select").forEach((x) => { if (!x.closest(".scope-bar")) x.disabled = true; }); return; }

  mark = saveBar(async () => {
    const outGroups = groups.map((g) => ({ id: g.id, name: g.name.trim(), minutes: g.minutes, packages: g._get() }));
    const bad = outGroups.find((g) => !g.name || (!g.packages.length && g.minutes > 0));
    if (bad) { toast(bad.name ? `בקבוצה "${bad.name}" אין עדיין אפליקציות` : "תנו שם לכל קבוצה", true); return false; }
    const settings = { ...s, appGroups: outGroups, appTimeLimits: Object.fromEntries(appLimits.map((a) => [a.p, a.m])) };
    const own = (box, keys, values) => { if (box && !box.checked) keys.forEach((k) => delete settings[k]); else Object.assign(settings, values); };
    own($("tOwnDaily"), ["dailyDeviceLimitEnabled", "dailyDeviceLimitMinutes"], { dailyDeviceLimitEnabled: $("tDailyOn").checked, dailyDeviceLimitMinutes: dailyMinutes });
    own($("tOwnSleep"), ["downtimeEnabled", "downtimeStartMinutes", "downtimeEndMinutes"], { downtimeEnabled: $("tSleepOn").checked, downtimeStartMinutes: timeToMinutes($("tFrom").value), downtimeEndMinutes: timeToMinutes($("tTo").value) });
    if ($("tEssCount")) settings.essentialCountsTowardTime = $("tEssCount").checked;
    const fields = kind === "school" ? { settings, version: (data.version || 0) + 1 } : { scope: kind, target, settings };
    await setDoc(ref(docId), { ...fields, updatedAt: serverTimestamp(), updatedBy: S.email }, { mergeFields: [...Object.keys(fields), "updatedAt", "updatedBy"] });
    toast("נשמר. הטלפונים יתעדכנו תוך שניות");
    S.dirty = false;
    renderTime(scopeParam);
  });
}

function scopeBarHtml(kind, target, classes, devices) {
  return `<div class="panel scope-bar" style="margin-bottom:18px"><div class="panel-body" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
    <span class="muted small" style="font-weight:600">חל על:</span>
    <button type="button" class="btn sm ${kind === "school" ? "" : "ghost"}" id="scSchool">${ic("building")}כל מוסד הלימודים</button>
    <select class="input" id="scClass" style="width:auto;min-width:150px;padding:8px 12px"><option value="">כיתה…</option>
      ${classes.map((c) => `<option ${kind === "class" && target === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <select class="input" id="scDevice" style="width:auto;min-width:170px;padding:8px 12px"><option value="">תלמיד…</option>
      ${devices.map((d) => `<option value="${esc(d.id)}" ${kind === "device" && target === d.id ? "selected" : ""}>${esc(d.studentName || d.label || d.id)}${d.className ? " · " + esc(d.className) : ""}</option>`).join("")}</select>
    ${classes.length ? "" : '<span class="muted small">כיתות מופיעות כאן אחרי שמכשירים נרשמים עם שם כיתה</span>'}
  </div></div>`;
}

// ----- Game mode ------------------------------------------------------------
// public/game: { enabled, achievements[], prizes[], lockedThemes[] }, read by the phones
// (app game/Game.kt), which work out the goals themselves and report wins in institutions/{i}/awards.
// Off means the phones show and lock nothing at all.
const WIDGET_THEMES = [
  ["navy", "לילה", "#14254D"], ["emerald", "יער", "#0EA47A"], ["sunset", "שקיעה", "#F0623E"], ["lavender", "לבנדר", "#7C5CE0"],
  ["ocean", "ים", "#1693C9"], ["light", "בהיר", "#E9EFFF"], ["gold", "זהב", "#FFC93C"], ["rainbow", "קשת", "#B04FA8"], ["galaxy", "גלקסיה", "#2B1466"],
];
const PRIZE_KINDS = {
  physical: ["פרס אמיתי", "טופי, ממתק, הפתעה… אתם מביאים לתלמיד"],
  bonusTime: ["תוספת זמן מסך", "נוסף אוטומטית למגבלה היומית"],
  widgetTheme: ["עיצוב לווידג'ט", "נפתח אוטומטית בטלפון"],
};
const GOAL_TEMPLATES = [
  { emoji: "🔥", title: "שלושה ימים רגועים", description: "פחות משעה מסך ביום, שלושה ימים ברצף", kind: "screen", minutes: 60, days: 3 },
  { emoji: "🌟", title: "שבוע מושלם", description: "פחות משעתיים ביום, שבוע שלם", kind: "screen", minutes: 120, days: 7 },
  { emoji: "🌱", title: "יום אחד טוב", description: "פחות מחצי שעה מסך היום", kind: "screen", minutes: 30, days: 1 },
  { emoji: "📵", title: "פחות רשתות", description: "פחות מרבע שעה באפליקציות שתבחרו, שלושה ימים", kind: "apps", minutes: 15, days: 3 },
];
const prizeSummary = (p) => p.kind === "bonusTime" ? `+${p.minutes} דק' ל${p.days > 1 ? `-${p.days} ימים` : "יום אחד"}`
  : p.kind === "widgetTheme" ? `עיצוב "${(WIDGET_THEMES.find((t) => t[0] === p.themeId) || [])[1] || p.themeId}"` : "אתם מביאים";
const studentOf = (a) => S.devices.find((d) => (d.policyId || d.id) === a.policyId);

async function renderGame() {
  main(loadingHtml);
  const ref = doc(db, "institutions", S.inst.id, "public", "game");
  const snap = await getDoc(ref);
  const game = { enabled: false, achievements: [], prizes: [], lockedThemes: [], ...(snap.exists() ? snap.data() : {}) };
  const ro = !can("editPolicy");
  await appIndex();
  const save = async (msg) => {
    await setDoc(ref, { enabled: game.enabled, achievements: game.achievements, prizes: game.prizes, lockedThemes: game.lockedThemes, updatedAt: serverTimestamp(), updatedBy: S.email });
    toast(msg || "נשמר. הטלפונים יתעדכנו תוך שניות");
  };

  main(`<div class="game-hero"><div class="gh-emo">🏆</div><div style="flex:1;min-width:220px"><h1>מצב משחק</h1>
      <p>הופכים את זמן המסך למשחק: יעדים, רצפים ופרסים. כשמצב משחק כבוי, התלמידים לא רואים ממנו כלום.</p></div>
      <label class="switch big" title="הפעלה וכיבוי"><input type="checkbox" id="gOn" ${game.enabled ? "checked" : ""} ${ro ? "disabled" : ""}><span></span></label></div>
    <div id="gBody" ${game.enabled ? "" : "hidden"} class="stack">
      <div class="panel"><div class="panel-head"><div><h2>🎁 פרסים למסירה</h2><small class="muted">למי מגיע מה. סמנו "הבאתי" כשמסרתם</small></div>
        <div class="row-actions"><select class="input" id="gAwardFilter" style="width:auto;padding:8px 12px"><option value="open">מחכים למסירה</option><option value="all">הכל</option></select>
          ${can("editPolicy") ? `<button class="btn sm" id="gGive">${ic("plus")}מתן פרס ידני</button>` : ""}</div></div>
        <div class="rows" id="gAwards">${loadingHtml}</div></div>

      <div class="panel"><div class="panel-head"><div><h2>🎯 יעדים והישגים</h2><small class="muted">מה התלמידים צריכים להשיג</small></div>
        ${ro ? "" : `<button class="btn sm" id="gAddGoal">${ic("plus")}יעד חדש</button>`}</div>
        <div class="panel-body game-grid" id="gGoals"></div></div>

      <div class="panel"><div class="panel-head"><div><h2>🍬 רשימת הפרסים</h2><small class="muted">פרסים אמיתיים ופרסים אוטומטיים</small></div>
        ${ro ? "" : `<button class="btn sm" id="gAddPrize">${ic("plus")}פרס חדש</button>`}</div>
        <div class="panel-body game-grid" id="gPrizes"></div></div>

      <div class="panel"><div class="panel-head"><div><h2>🎨 עיצובים נעולים לווידג'ט</h2><small class="muted">מה שמסומן נעול עד שהתלמיד זוכה בו כפרס</small></div></div>
        <div class="panel-body theme-pick" id="gThemes"></div></div>
    </div>`);

  const drawGoals = () => {
    $("gGoals").innerHTML = game.achievements.map((a, i) => {
      const scope = a.scopeType === "class" ? `כיתות: ${(a.scopeTargets || []).join(", ")}`
        : a.scopeType === "device" ? `${(a.scopeTargets || []).length} תלמידים` : "כל התלמידים";
      const rule = a.kind === "manual" ? "ניתן ידנית" : `${a.kind === "apps" ? "באפליקציות שנבחרו " : ""}פחות מ-${fmtMinutes(a.minutes)}${a.days > 1 ? `, ${a.days} ימים ברצף` : " ביום"}`;
      const reward = a.rewardMode === "none" ? "בלי פרס" : a.rewardMode === "randomAll" ? "פרס אקראי מכל הרשימה"
        : a.rewardMode === "randomFrom" ? `אקראי מבין ${(a.prizeIds || []).length} פרסים` : (game.prizes.find((p) => p.id === a.prizeIds?.[0])?.title || "לא נבחר פרס");
      return `<div class="game-card" data-goal="${i}"><div class="gc-emo">${esc(a.emoji)}</div><b>${esc(a.title)}</b>
        <small>${esc(rule)}</small><div class="chips"><span class="pill">${esc(scope)}</span><span class="pill blue">🎁 ${esc(reward)}</span>${a.repeat ? '<span class="pill">חוזר</span>' : ""}</div></div>`;
    }).join("") || emptyHtml("grid", "עדיין אין יעדים", "למשל: שלושה ימים ברצף מתחת לשעה");
  };
  const drawPrizes = () => {
    $("gPrizes").innerHTML = game.prizes.map((p, i) => `<div class="game-card" data-prize="${i}"><div class="gc-emo">${esc(p.emoji)}</div><b>${esc(p.title)}</b><small>${esc(PRIZE_KINDS[p.kind]?.[0] || "")} · ${esc(prizeSummary(p))}</small></div>`).join("")
      || emptyHtml("grid", "עדיין אין פרסים", "למשל: טופי, או 10 דקות נוספות");
  };
  const drawThemes = () => {
    $("gThemes").innerHTML = WIDGET_THEMES.map(([id, t, color]) => `<label class="theme-chip"><input type="checkbox" data-theme="${id}" ${game.lockedThemes.includes(id) ? "checked" : ""} ${ro ? "disabled" : ""}>
      <i style="background:${color}"></i><span>${esc(t)}</span><em>🔒</em></label>`).join("");
  };
  drawGoals(); drawPrizes(); drawThemes();

  $("gOn").onchange = async (e) => {
    game.enabled = e.target.checked;
    $("gBody").hidden = !game.enabled;
    try { await save(game.enabled ? "מצב משחק הופעל 🎉" : "מצב משחק כובה. הוא נעלם מכל הטלפונים"); } catch (err) { fail(err); }
  };

  // ---- Awards ----
  let awards = [];
  const drawAwards = () => {
    if (!$("gAwards")) return;
    const f = $("gAwardFilter").value;
    const list = awards.filter((a) => f === "all" || a.status === "earned").sort((x, y) => (y.atMs || 0) - (x.atMs || 0));
    $("gAwards").innerHTML = list.map((a) => {
      const d = studentOf(a);
      const delivered = a.status === "delivered";
      return `<div class="row award"><div class="gc-emo small">${esc(a.emoji)}</div>
        <div class="t"><b>${esc(d?.studentName || a.studentName || a.label || "תלמיד")} · ${esc(a.title)}</b>
          <small>${esc([d?.className, a.achievementTitle, a.atMs ? fmtDateTime(a.atMs) : ""].filter(Boolean).join(" · "))}</small></div>
        <div class="r">${a.status === "earned" ? `<button class="btn sm green" data-deliver="${esc(a.id)}">הבאתי ✓</button>`
          : delivered ? `<span class="pill green">נמסר</span><button class="btn sm ghost" data-undeliver="${esc(a.id)}">החזרה</button>` : '<span class="pill blue">אוטומטי</span>'}</div></div>`;
    }).join("") || emptyHtml("grid", f === "open" ? "אין פרסים שמחכים למסירה" : "עדיין לא זכו בפרסים", "כשתלמיד ישיג יעד, הוא יופיע כאן");
  };
  $("gAwardFilter").onchange = drawAwards;
  const awardsCol = collection(db, "institutions", S.inst.id, "awards");
  S.subs.push(onSnapshot(awardsCol, (s) => { awards = s.docs.map((x) => ({ ...x.data(), id: x.id })); drawAwards(); }, fail));
  S.onDevices = drawAwards;
  $("gAwards").onclick = async (e) => {
    const on = e.target.closest("[data-deliver]"), off = e.target.closest("[data-undeliver]");
    if (!on && !off) return;
    const id = (on || off).dataset.deliver || (on || off).dataset.undeliver;
    try { await updateDoc(doc(awardsCol, id), on ? { status: "delivered", deliveredAt: serverTimestamp(), deliveredBy: S.email } : { status: "earned" }); } catch (err) { fail(err); }
  };
  if (ro) return;

  const give = $("gGive");
  if (give) give.onclick = () => {
    if (!game.prizes.length) return toast("הוסיפו קודם פרס לרשימה", true);
    openModal("מתן פרס ידני", `
      <div class="field"><label>למי</label><select class="input" name="who" required><option value="">בחרו תלמיד…</option>
        ${S.devices.map((d) => `<option value="${esc(d.id)}">${esc(d.studentName || d.label)}${d.className ? " · " + esc(d.className) : ""}</option>`).join("")}</select></div>
      <div class="field"><label>איזה פרס</label><select class="input" name="prize">${game.prizes.map((p, i) => `<option value="${i}">${esc(p.emoji)} ${esc(p.title)}</option>`).join("")}</select></div>
      <div class="field"><label>על מה (לא חובה)</label><input class="input" name="why" placeholder="למשל: התנהגות למופת"></div>`,
    async (f) => {
      const d = S.devices.find((x) => x.id === f.who.value);
      if (!d) throw new Error("בחרו תלמיד");
      const p = game.prizes[+f.prize.value];
      const policyId = d.policyId || d.id;
      const id = `${policyId}_manual_${randomToken(5)}`;
      await setDoc(doc(awardsCol, id), {
        id, policyId, label: d.label || "", studentName: d.studentName || "", achievementId: "", achievementTitle: f.why.value.trim(),
        prizeId: p.id, title: p.title, emoji: p.emoji, kind: p.kind, minutes: p.minutes || 0, days: p.days || 1, themeId: p.themeId || "",
        status: p.kind === "physical" ? "earned" : "auto", source: "manual", atMs: Date.now(), createdAt: serverTimestamp(), createdBy: S.email,
      });
      toast(`${p.emoji} נשלח ל${d.studentName || d.label}`);
    }, "מתן הפרס");
  };

  // ---- Prizes ----
  const editPrize = (i) => {
    const p = i == null ? { emoji: "🍬", title: "", kind: "physical", minutes: 10, days: 1, themeId: "gold" } : game.prizes[i];
    openModal(i == null ? "פרס חדש" : "עריכת פרס", `
      <div class="field"><label>סוג הפרס</label><div class="grid-3" style="gap:8px">
        ${Object.entries(PRIZE_KINDS).map(([k, [t, d]]) => `<label class="check"><input type="radio" name="kind" value="${k}" ${p.kind === k ? "checked" : ""}><span><b>${t}</b><small>${d}</small></span></label>`).join("")}</div></div>
      <div class="form-grid"><div class="field" style="max-width:90px"><label>סמל</label><input class="input" name="emoji" value="${esc(p.emoji)}" style="text-align:center;font-size:22px"></div>
        <div class="field"><label>שם הפרס</label><input class="input" name="title" required value="${esc(p.title)}" placeholder="למשל: טופי"></div></div>
      <div class="emoji-row">${["🍬", "🍭", "🍫", "🍦", "🎁", "📚", "⚽", "🎈", "⏰", "🎨", "🌟", "👑"].map((e) => `<button type="button" data-e="${e}">${e}</button>`).join("")}</div>
      <div class="form-grid" id="pBonus"><div class="field"><label>כמה דקות</label><input class="input" type="number" min="1" max="600" name="minutes" value="${p.minutes || 10}"></div>
        <div class="field"><label>לכמה ימים</label><input class="input" type="number" min="1" max="30" name="days" value="${p.days || 1}"></div></div>
      <div class="field" id="pTheme"><label>איזה עיצוב נפתח</label><select class="input" name="themeId">${WIDGET_THEMES.map(([id, t]) => `<option value="${id}" ${p.themeId === id ? "selected" : ""}>${t}</option>`).join("")}</select>
        <span class="hint">סמנו את העיצוב כנעול למטה, אחרת הוא פתוח לכולם ממילא</span></div>
      ${i == null ? "" : `<button type="button" class="btn danger sm" id="pDel" style="justify-self:start">${ic("trash")}מחיקת הפרס</button>`}`,
    async (f) => {
      const next = { id: p.id || "p" + randomToken(4), emoji: f.emoji.value.trim() || "🎁", title: f.title.value.trim(), kind: f.kind.value,
        minutes: Math.max(1, parseInt(f.minutes.value, 10) || 10), days: Math.max(1, parseInt(f.days.value, 10) || 1), themeId: f.themeId.value };
      if (i == null) game.prizes.push(next); else game.prizes[i] = next;
      if (next.kind === "widgetTheme" && !game.lockedThemes.includes(next.themeId)) game.lockedThemes.push(next.themeId);
      await save();
      drawPrizes(); drawThemes(); drawGoals();
    });
    const m = $("modal");
    const sync = () => { const k = m.querySelector('[name="kind"]:checked').value; $("pBonus").hidden = k !== "bonusTime"; $("pTheme").hidden = k !== "widgetTheme"; };
    m.querySelectorAll('[name="kind"]').forEach((r) => (r.onchange = sync)); sync();
    m.querySelector(".emoji-row").onclick = (e) => { const b = e.target.closest("[data-e]"); if (b) m.querySelector('[name="emoji"]').value = b.dataset.e; };
    const del = $("pDel");
    if (del) del.onclick = async () => {
      if (!confirm(`למחוק את "${p.title}"?`)) return;
      game.prizes.splice(i, 1);
      game.achievements.forEach((a) => { a.prizeIds = (a.prizeIds || []).filter((x) => x !== p.id); });
      try { await save("נמחק"); m.close(); drawPrizes(); drawGoals(); } catch (err) { fail(err); }
    };
  };
  $("gAddPrize").onclick = () => editPrize(null);
  $("gPrizes").onclick = (e) => { const c = e.target.closest("[data-prize]"); if (c) editPrize(+c.dataset.prize); };

  $("gThemes").onchange = async (e) => {
    const id = e.target.dataset.theme;
    if (!id) return;
    game.lockedThemes = e.target.checked ? [...game.lockedThemes, id] : game.lockedThemes.filter((x) => x !== id);
    try { await save(); } catch (err) { fail(err); }
  };

  // ---- Goals ----
  const editGoal = (i, template) => {
    const a = i == null ? { emoji: "🏆", title: "", description: "", kind: "screen", minutes: 60, days: 3, packages: [], repeat: false, scopeType: "all", scopeTargets: [], rewardMode: "specific", prizeIds: [], ...template } : game.achievements[i];
    const classes = [...new Set(S.devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, "he"));
    openModal(i == null ? "יעד חדש" : "עריכת יעד", `
      ${i == null ? `<div class="field"><label>התחלה מהירה</label><div class="emoji-row tpl">${GOAL_TEMPLATES.map((t, n) => `<button type="button" data-tpl="${n}">${t.emoji} ${esc(t.title)}</button>`).join("")}</div></div>` : ""}
      <div class="form-grid"><div class="field" style="max-width:90px"><label>סמל</label><input class="input" name="emoji" value="${esc(a.emoji)}" style="text-align:center;font-size:22px"></div>
        <div class="field"><label>שם היעד</label><input class="input" name="title" required value="${esc(a.title)}" placeholder="למשל: שלושה ימים רגועים"></div></div>
      <div class="field"><label>הסבר לתלמיד (לא חובה)</label><input class="input" name="description" value="${esc(a.description)}"></div>
      <div class="field"><label>מה צריך לעשות</label><div class="grid-3" style="gap:8px">
        ${[["screen", "פחות זמן מסך", "בכל הטלפון"], ["apps", "פחות זמן באפליקציות", "שתבחרו"], ["manual", "ידני", "אתם מעניקים אותו"]].map(([k, t, d]) => `<label class="check"><input type="radio" name="kind" value="${k}" ${a.kind === k ? "checked" : ""}><span><b>${t}</b><small>${d}</small></span></label>`).join("")}</div></div>
      <div id="gRule" class="stack" style="gap:12px"><div class="form-grid">
        <div class="field"><label>פחות מכמה דקות ביום</label><input class="input" type="number" min="1" max="1440" name="minutes" value="${a.minutes}"></div>
        <div class="field"><label>כמה ימים ברצף</label><input class="input" type="number" min="1" max="30" name="days" value="${a.days}"></div></div>
        <div id="gApps"></div>
        <label class="check"><input type="checkbox" name="repeat" ${a.repeat ? "checked" : ""}><span><b>אפשר לזכות שוב ושוב</b><small>אחרי כל זכייה הרצף מתחיל מחדש</small></span></label></div>
      <div class="field"><label>למי היעד</label><select class="input" name="scopeType"><option value="all" ${a.scopeType === "all" ? "selected" : ""}>כל התלמידים</option><option value="class" ${a.scopeType === "class" ? "selected" : ""}>כיתות מסוימות</option><option value="device" ${a.scopeType === "device" ? "selected" : ""}>תלמידים מסוימים</option></select>
        <div class="check-list" id="gScopeClass">${classes.map((c) => `<label><input type="checkbox" name="cls" value="${esc(c)}" ${a.scopeType === "class" && a.scopeTargets?.includes(c) ? "checked" : ""}> ${esc(c)}</label>`).join("") || '<span class="muted small">עדיין אין כיתות</span>'}</div>
        <div class="check-list" id="gScopeDev">${S.devices.map((d) => { const pid = d.policyId || d.id; return `<label><input type="checkbox" name="dev" value="${esc(pid)}" ${a.scopeType === "device" && a.scopeTargets?.includes(pid) ? "checked" : ""}> ${esc(d.studentName || d.label)}</label>`; }).join("") || '<span class="muted small">עדיין אין תלמידים</span>'}</div></div>
      <div class="field"><label>מה הפרס</label><select class="input" name="rewardMode">
        <option value="specific" ${a.rewardMode === "specific" ? "selected" : ""}>פרס מסוים</option><option value="randomFrom" ${a.rewardMode === "randomFrom" ? "selected" : ""}>אקראי מבין כמה</option>
        <option value="randomAll" ${a.rewardMode === "randomAll" ? "selected" : ""}>אקראי מכל הרשימה</option><option value="none" ${a.rewardMode === "none" ? "selected" : ""}>בלי פרס, רק הישג</option></select>
        <div class="check-list" id="gPrizePick">${game.prizes.map((p) => `<label><input type="checkbox" name="pz" value="${esc(p.id)}" ${a.prizeIds?.includes(p.id) ? "checked" : ""}> ${esc(p.emoji)} ${esc(p.title)}</label>`).join("") || '<span class="muted small">הוסיפו קודם פרסים לרשימה</span>'}</div></div>
      ${i == null ? "" : `<button type="button" class="btn danger sm" id="gDel" style="justify-self:start">${ic("trash")}מחיקת היעד</button>`}`,
    async (f) => {
      const checked = (n) => [...f.querySelectorAll(`[name="${n}"]:checked`)].map((x) => x.value);
      const mode = f.rewardMode.value;
      const prizeIds = mode === "specific" || mode === "randomFrom" ? checked("pz") : [];
      if ((mode === "specific" || mode === "randomFrom") && !prizeIds.length) throw new Error("בחרו פרס ליעד");
      if (mode === "specific" && prizeIds.length > 1) throw new Error("בפרס מסוים בוחרים פרס אחד. לכמה פרסים בחרו \"אקראי מבין כמה\"");
      const packages = getApps ? getApps() : [];
      if (f.kind.value === "apps" && !packages.length) throw new Error("בחרו אפליקציות ליעד");
      const scopeType = f.scopeType.value;
      const next = { id: a.id || "g" + randomToken(4), emoji: f.emoji.value.trim() || "🏆", title: f.title.value.trim(), description: f.description.value.trim(), kind: f.kind.value,
        minutes: Math.max(1, parseInt(f.minutes.value, 10) || 60), days: Math.max(1, parseInt(f.days.value, 10) || 1), packages, repeat: f.repeat.checked,
        scopeType, scopeTargets: scopeType === "class" ? checked("cls") : scopeType === "device" ? checked("dev") : [], rewardMode: mode, prizeIds };
      if (i == null) game.achievements.push(next); else game.achievements[i] = next;
      await save();
      drawGoals();
    });
    const m = $("modal");
    let getApps = appPicker($("gApps"), a.packages || [], false);
    const sync = () => {
      const k = m.querySelector('[name="kind"]:checked').value;
      $("gRule").hidden = k === "manual"; $("gApps").hidden = k !== "apps";
      const sc = m.querySelector('[name="scopeType"]').value;
      $("gScopeClass").hidden = sc !== "class"; $("gScopeDev").hidden = sc !== "device";
      const r = m.querySelector('[name="rewardMode"]').value;
      $("gPrizePick").hidden = r === "none" || r === "randomAll";
    };
    m.querySelector("form").addEventListener("change", sync); sync();
    const tpl = m.querySelector(".tpl");
    if (tpl) tpl.onclick = (e) => { const b = e.target.closest("[data-tpl]"); if (b) { m.close(); editGoal(null, GOAL_TEMPLATES[+b.dataset.tpl]); } };
    const del = $("gDel");
    if (del) del.onclick = async () => {
      if (!confirm(`למחוק את היעד "${a.title}"?`)) return;
      game.achievements.splice(i, 1);
      try { await save("נמחק"); m.close(); drawGoals(); } catch (err) { fail(err); }
    };
  };
  $("gAddGoal").onclick = () => editGoal(null);
  $("gGoals").onclick = (e) => { const c = e.target.closest("[data-goal]"); if (c) editGoal(+c.dataset.goal); };
}

// ----- Keys / policy cache -----------------------------------------------
async function getKeys() {
  if (S.keys?.instId === S.inst.id) return S.keys;
  try {
    const k = await getDoc(doc(db, "institutions", S.inst.id, "private", "keys"));
    if (!k.exists()) { toast("למוסד הלימודים אין מפתח עדיין", true); return null; }
    S.keys = { instId: S.inst.id, ...k.data() };
    return S.keys;
  } catch (e) { fail(e); return null; }
}
async function getPolicy() {
  const p = await getDoc(doc(db, "institutions", S.inst.id, "public", "policy"));
  return p.exists() ? p.data() : { settings: DEFAULT_SETTINGS, telemetry: DEFAULT_TELEMETRY, version: 0 };
}

// ----- Enroll -------------------------------------------------------------
// Every quota slot needs its offline-unlock key ready before a phone takes it (makeSlotKey):
// the phone registering through the link reads its slot's key right after claiming the slot.
const SITE_URL = "https://kosher.reembir.com";
const joinLink = (inst, keys) => `${SITE_URL}/join/?i=${encodeURIComponent(inst.id)}&t=${encodeURIComponent(keys.enrollToken)}`;
const slotKeysDone = new Set();
async function ensureSlotKeys(inst) {
  const max = inst.maxStudents || 0, mark = `${inst.id}:${max}`;
  if (!max || slotKeysDone.has(mark)) return;
  slotKeysDone.add(mark);
  try {
    const col = collection(db, "institutions", inst.id, "slotKeys");
    if ((await getCountFromServer(col)).data().count >= max) return;
    const keys = await getDoc(doc(db, "institutions", inst.id, "private", "keys"));
    const master = keys.exists() && keys.data().masterSecret;
    if (!master) return;
    const have = new Set((await getDocs(col)).docs.map((d) => d.id));
    const missing = [];
    for (let n = 0; n < max; n++) if (!have.has(String(n))) missing.push(n);
    for (let i = 0; i < missing.length; i += 400) {
      const b = writeBatch(db);
      for (const n of missing.slice(i, i + 400)) b.set(doc(col, String(n)), { ...(await makeSlotKey(master, n)), at: serverTimestamp() });
      await b.commit();
    }
  } catch (e) { slotKeysDone.delete(mark); console.warn("slot keys", e); }
}

async function renderEnroll() {
  const inst = S.inst;
  main(loadingHtml);
  const [keys, policy, used] = await Promise.all([getKeys(), getPolicy(), slotCount(inst.id)]);
  if (!keys) return main(head("רישום מכשיר", "") + emptyHtml("key", "אין מפתח למוסד הלימודים", "פנו למנהל המערכת"));
  ensureSlotKeys(inst);
  const link = joinLink(inst, keys);
  const left = Math.max(0, (inst.maxStudents || 0) - used);
  main(head("רישום מכשיר", "קישור קבוע אחד לכל התלמידים: סורקים את הברקוד במצלמה של הטלפון, או שולחים את הקישור",
    `<button class="btn ghost" id="btnDlQr">${ic("download")}הורדת ברקוד</button><button class="btn ghost" onclick="print()">${ic("print")}הדפסה</button>`) + `
    <div class="grid-2" style="align-items:start">
      <div class="panel"><div class="panel-body stack">
        <div class="qr-box" id="enrollQr"></div>
        <div class="field"><label>קישור הרישום</label>
          <div style="display:flex;gap:8px"><input class="input ltr mono" id="joinLink" readonly value="${esc(link)}" style="flex:1;min-width:0;font-size:13px">
          <button class="btn" id="btnCopyLink">${ic("copy")}העתקה</button></div></div>
        ${navigator.share ? `<button class="btn ghost" id="btnShareLink">${ic("msg")}שיתוף הקישור</button>` : ""}
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="pill ${left ? "green" : "red"}">${left ? `נותרו ${left} מקומות מתוך ${inst.maxStudents}` : "המכסה מלאה"}</span>
          <span class="pill">מדיניות גרסה ${policy.version || 0}</span></div>
        <div class="callout">${ic("shield")}<div>אפשר לשלוח את הקישור ולתלות את הברקוד בגלוי: אין בו מפתח שחרור. כל טלפון מקבל מפתח משלו מהשרת, וקודי השחרור של תלמיד אחד לא פותחים טלפון של תלמיד אחר. כל טלפון שנרשם תופס מקום במכסה ומופיע ברשימת המכשירים, ושם אפשר להסיר אותו.</div></div>
      </div></div>
      <div class="stack">
        <div class="panel"><div class="panel-head"><h2>איך רושמים טלפון</h2></div><div class="panel-body">
          <ol class="steps" style="gap:10px">
            <li><h4>סורקים או פותחים את הקישור</h4><p>במצלמה של הטלפון של התלמיד, או בלחיצה על הקישור שנשלח אליו.</p></li>
            <li><h4>האפליקציה לא מותקנת?</h4><p>נפתח דף שמוריד אותה. אחרי ההתקנה פותחים את הקישור שוב (או לוחצים "הדבקת קישור" באפליקציה). <a href="../install.html" target="_blank">מדריך ההתקנה</a></p></li>
            <li><h4>שם וכיתה</h4><p>האפליקציה נפתחת ישר למסך הרישום. מקלידים שם וכיתה, והטלפון מופיע מיד ברשימת המכשירים.</p></li>
            <li><h4>הרשאות</h4><p>מאשרים את ההרשאות שהאפליקציה מבקשת, וזהו.</p></li>
          </ol></div></div>
      </div></div>`);
  try { $("enrollQr").innerHTML = makeQr(link).createSvgTag({ cellSize: 6, margin: 6 }); }
  catch { $("enrollQr").innerHTML = '<span class="muted">לא ניתן ליצור ברקוד</span>'; }
  $("btnDlQr").onclick = () => downloadQr(link, `kosherguard-${inst.id}.png`);
  $("btnCopyLink").onclick = () => copy(link);
  $("joinLink").onclick = (e) => e.target.select();
  const sh = $("btnShareLink");
  if (sh) sh.onclick = () => navigator.share({ title: `רישום ל${inst.name ? "מסנן כשר · " + inst.name : "מסנן כשר"}`, text: "קישור להתקנת מסנן כשר ולרישום הטלפון:", url: link }).catch(() => {});
}

// ----- Policy -------------------------------------------------------------
// Three layers, merged on the phone (app cloud/PolicyMerge.kt): the whole institution
// (public/policy), a class (public/class-<name>) and a student (public/device-<uid>). Class and
// student layers ADD blocked apps/sites and may switch the ad blocker on or off.
const classDocId = (name) => "class-" + name.trim().replace(/\//g, "_");
const deviceDocId = (id) => "device-" + id;

function normalizeDomains(text) {
  const good = [], bad = [];
  text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).forEach((raw) => {
    const host = raw.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^www\./, "").replace(/\.$/, "");
    if (/^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(host)) good.push(host); else bad.push(raw);
  });
  return { good, bad };
}

/** Chip list editor for apps ("apps") or websites ("sites"); returns a getter for the current list. */
function chipEditor(container, kind, initial, readOnly, onChange = () => {}) {
  if (kind === "apps") return appPicker(container, initial, readOnly, onChange);
  const list = [...initial];
  const id = "ce" + Math.random().toString(36).slice(2, 8);
  container.innerHTML = `<div class="chips" id="${id}_chips"></div>
    ${readOnly ? "" : `<div style="display:flex;gap:8px;margin-top:10px">
      <input class="input${kind === "sites" ? " ltr" : ""}" id="${id}_in" ${kind === "apps" ? 'list="pkgList" placeholder="שם אפליקציה או חבילה"' : 'placeholder="example.com"'}>
      <button type="button" class="btn sm ghost" id="${id}_add">${ic("plus")}</button></div>`}`;
  const draw = () => {
    $(id + "_chips").innerHTML = list.map((v, i) => `<span class="chip${kind === "sites" ? " mono" : ""}" title="${esc(v)}">${esc(kind === "apps" ? appLabel(v) : v)}${readOnly ? "" : `<button type="button" data-i="${i}">×</button>`}</span>`).join("")
      || '<span class="muted small">אין</span>';
  };
  draw();
  if (!readOnly) {
    $(id + "_chips").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { list.splice(+b.dataset.i, 1); draw(); onChange(); } };
    const add = () => {
      const inp = $(id + "_in");
      const { good, bad } = kind === "apps" ? resolveApps(inp.value, CATALOG) : normalizeDomains(inp.value);
      good.forEach((v) => { if (!list.includes(v)) list.push(v); });
      inp.value = bad.join(", ");
      if (bad.length) toast("לא זוהו: " + bad.join(", "), true);
      draw();
      onChange();
    };
    $(id + "_add").onclick = add;
    $(id + "_in").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    // Typing a site counts as a change, and saving takes what's still in the box (people type
    // an address and press save without "+" or Enter).
    $(id + "_in").oninput = () => onChange();
    return () => { if ($(id + "_in")?.value.trim()) add(); return list; };
  }
  return () => list;
}

async function renderPolicy(scopeParam) {
  main(loadingHtml);
  const scope = decodeURIComponent(scopeParam || "school");
  const devSnap = await getDocs(query(collection(db, "devices"), where("instId", "==", S.inst.id)));
  const devices = devSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.studentName || a.label || "").localeCompare(b.studentName || b.label || "", "he"));
  const classes = [...new Set(devices.map((d) => (d.className || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));

  let kind = "school", docId = "policy", title = "כל מוסד הלימודים", target = "";
  if (scope.startsWith("class:")) { kind = "class"; target = scope.slice(6); docId = classDocId(target); title = "כיתה " + target; }
  if (scope.startsWith("device:")) {
    kind = "device"; target = scope.slice(7);
    const d = devices.find((x) => x.id === target);
    docId = deviceDocId(d?.policyId || target); // a reconnected phone keeps its old layer
    title = d ? (d.studentName || d.label) + (d.className ? " · " + d.className : "") : "תלמיד";
  }
  const ro = !can("editPolicy");
  const snap = await getDoc(doc(db, "institutions", S.inst.id, "public", docId));
  const data = snap.exists() ? snap.data() : {};
  const go2 = (s) => go(`inst/${S.inst.id}/policy/${encodeURIComponent(s)}`);

  const scopeBar = scopeBarHtml(kind, target, classes, devices);
  let mark = () => {};
  const changed = () => mark();

  const sitesPanel = (titleText, hint) => `<div class="panel"><div class="panel-head"><h2>${titleText}</h2></div><div class="panel-body">
    <p class="muted small" style="margin:0 0 10px">${hint}</p><div id="sitesBox"></div></div></div>`;
  const appsPanel = (titleText) => `<div class="panel"><div class="panel-head"><h2>${titleText}</h2></div><div class="panel-body"><div id="appsBox"></div></div></div>`;
  const datalist = "";

  if (kind !== "school") {
    const s = data.settings || {};
    main(head("מה חסום", `${esc(title)} · נוסף על המדיניות של כל מוסד הלימודים`,
      ro ? '<span class="pill warn">צפייה בלבד</span>'
        : `${snap.exists() ? `<button class="btn ghost" id="btnClearScope">${ic("trash")}ביטול ההגדרות האלה</button>` : ""}`) + scopeBar + `
      <form id="pol" class="stack">
        <div class="callout">${ic("info")}<div>מה שמוגדר כאן <b>נוסף</b> על החסימות של כל מוסד הלימודים${kind === "device" ? " ושל הכיתה" : ""}. אי אפשר לפתוח כאן משהו שמוסד הלימודים חסם.</div></div>
        <div class="grid-2">
          ${appsPanel("אפליקציות חסומות נוספות")}
          ${sitesPanel("אתרים חסומים נוספים", "כתובת אתר, למשל youtube.com. נחסמים גם כל תתי-האתרים שלו.")}
        </div>
        ${datalist}
      </form>`);
    const getApps = chipEditor($("appsBox"), "apps", s.customAppPackages || [], ro, changed);
    const getSites = chipEditor($("sitesBox"), "sites", s.blockedDomains || [], ro, changed);
    bindScopeBar(go2);
    if (ro) { $("pol").querySelectorAll("input").forEach((x) => (x.disabled = true)); return; }
    mark = saveBar(async () => {
      // Starts from what's there: the screen-time settings of this layer live in the same map.
      const settings = { ...s, customAppPackages: getApps(), blockedDomains: getSites() };
      delete settings.adBlock; // chosen once, for everybody (tab "סינון אתרים")
      delete settings.aiStrict;
      await setDoc(doc(db, "institutions", S.inst.id, "public", docId), {
        scope: kind, target, settings, updatedAt: serverTimestamp(), updatedBy: S.email,
      }, { mergeFields: ["scope", "target", "settings", "updatedAt", "updatedBy"] }); // keeps a pending "update" request
      toast("נשמר. המכשירים יתעדכנו תוך שניות");
      S.dirty = false;
      renderPolicy(scopeParam);
    });
    $("pol").addEventListener("change", changed);
    const clr = $("btnClearScope");
    if (clr) clr.onclick = async () => {
      if (!confirm(`לבטל את כל ההגדרות המיוחדות של ${title}?`)) return;
      try { await deleteDoc(doc(db, "institutions", S.inst.id, "public", docId)); toast("בוטל"); renderPolicy(scopeParam); } catch (e) { fail(e); }
    };
    return;
  }

  // ---- Whole institution ----
  const policy = snap.exists() ? data : { settings: DEFAULT_SETTINGS, telemetry: DEFAULT_TELEMETRY, version: 0 };
  const s = { ...DEFAULT_SETTINGS, ...policy.settings };
  const tel = { ...DEFAULT_TELEMETRY, ...policy.telemetry };
  main(head("מה חסום", `כל מוסד הלימודים · גרסה ${policy.version || 0}${policy.updatedBy ? " · עודכנה על ידי " + esc(policy.updatedBy) : ""}`,
    ro ? '<span class="pill warn">צפייה בלבד</span>' : "") + scopeBar + `
    <div class="sec-nav"><a href="#" data-sec="secProfile">חבילת סינון</a><a href="#" data-sec="secApps">אפליקציות</a><a href="#" data-sec="secStores">חנויות</a><a href="#" data-sec="secPerms">הרשאות</a><a href="#" data-sec="secMore">עדכונים ודיווח</a>
      <a href="#/inst/${S.inst.id}/web">${ic("globe", 'style="width:15px;height:15px"')}סינון אתרים</a>
      <a href="#/inst/${S.inst.id}/time">${ic("clock", 'style="width:15px;height:15px"')}זמני מסך</a></div>
    <form id="pol" class="stack">
      <label class="check"><input type="checkbox" name="filteringEnabled" ${s.filteringEnabled ? "checked" : ""}><span><b>הסינון פעיל</b><small>כיבוי משבית את כל החסימות בכל המכשירים</small></span></label>
      <div class="panel" id="secProfile"><div class="panel-head"><h2>חבילת סינון</h2></div><div class="panel-body grid-2" style="gap:10px">
        ${CATALOG.profiles.map((p) => `<label class="check"><input type="radio" name="profileId" value="${p.id}" ${s.profileId === p.id ? "checked" : ""}><span><b>${esc(p.title)}</b><small>${esc(p.subtitle)}</small></span></label>`).join("")}
      </div>
      <div class="panel-body" id="customCats" style="padding-top:0"><div class="field"><label>קטגוריות לחסימה</label><div class="grid-3" style="gap:8px">
        ${CATALOG.categories.map((c) => `<label class="check"><input type="checkbox" name="cat" value="${c.id}" ${s.customCategoryIds.includes(c.id) ? "checked" : ""}><span><b>${esc(c.title)}</b></span></label>`).join("")}
      </div></div></div></div>
      <div class="grid-2" id="secApps">
        ${appsPanel("אפליקציות חסומות נוספות")}
        <div class="panel"><div class="panel-head"><h2>אפליקציות חיוניות (תמיד מותרות)</h2></div><div class="panel-body"><div id="essBox"></div></div></div>
      </div>
      <div class="panel" id="secStores"><div class="panel-head"><h2>חנויות אפליקציות</h2><a class="btn sm ghost" href="#/inst/${S.inst.id}/store">${ic("store")}ניהול החנות הכשרה</a></div><div class="panel-body grid-3" style="gap:10px">
        <label class="check"><input type="radio" name="playStore" value="open" ${s.playStore !== "blocked" ? "checked" : ""}><span><b>Google Play פתוחה</b><small>אפשר להתקין כל אפליקציה (אפליקציות חסומות עדיין ייחסמו)</small></span></label>
        <label class="check"><input type="radio" name="playStore" value="blocked" ${s.playStore === "blocked" ? "checked" : ""}><span><b>Google Play חסומה</b><small>מתקינים רק מהחנות הכשרה</small></span></label>
        <label class="check"><input type="checkbox" name="kosherStore" ${s.kosherStore !== false ? "checked" : ""}><span><b>החנות הכשרה פעילה</b><small>אייקון "החנות הכשרה" בטלפונים, עם האפליקציות שאישרתם</small></span></label>
        <label class="check"><input type="checkbox" name="blockApkInstall" ${s.blockApkInstall ? "checked" : ""}><span><b>חסימת התקנות מקובצי APK</b><small>כל התקנה מקובץ מתבטלת מיד. עדכוני מסנן כשר והחנות הכשרה ממשיכים לעבוד</small></span></label>
      </div></div>
      <div class="panel" id="secPerms"><div class="panel-head"><h2>הרשאות בטלפון</h2></div><div class="panel-body">
        <p class="muted small" style="margin:0 0 12px">הורידו את הסימון מהרשאה שלא תרצו לדרוש. הטלפונים לא יבקשו אותה, לא יינעלו כשהיא כבויה ולא תגיע עליה התראה.</p>
        <div class="grid-3" style="gap:8px">${PERMISSIONS.map(([id, name, lost]) => `<label class="check"><input type="checkbox" name="perm" value="${id}" ${(s.skipPermissions || []).includes(id) ? "" : "checked"}><span><b>${name}</b><small>${lost}</small></span></label>`).join("")}</div>
      </div></div>
      <div class="panel" id="secMore"><div class="panel-head"><h2>עדכוני אפליקציה</h2></div><div class="panel-body">
        <label class="check"><input type="checkbox" name="autoUpdate" ${s.autoUpdate ? "checked" : ""}><span><b>עדכון אוטומטי</b><small>כשיוצאת גרסה חדשה, כל הטלפונים מתבקשים מיד להתעדכן, בלי ללחוץ על "עדכון אפליקציה"</small></span></label>
      </div></div>
      <div class="panel"><div class="panel-head"><h2>דיווח למערכת</h2></div><div class="panel-body grid-3" style="gap:10px">
        <label class="check"><input type="checkbox" name="reportDomains" ${tel.reportDomains ? "checked" : ""}><span><b>דיווח אתרים</b><small>שמות האתרים בלבד, בלי תוכן</small></span></label>
        <label class="check"><input type="checkbox" name="reportApps" ${tel.reportApps ? "checked" : ""}><span><b>דיווח אפליקציות</b><small>איזו אפליקציה נפתחה ומתי</small></span></label>
        <div class="field"><label>תדירות דיווח</label><select class="input" name="intervalMinutes">
          ${[5, 10, 15, 30].map((m) => `<option value="${m}" ${tel.intervalMinutes === m ? "selected" : ""}>כל ${m} דקות</option>`).join("")}</select></div>
      </div></div>
      ${datalist}
    </form>`);
  const f = $("pol");
  const syncCats = () => { $("customCats").hidden = f.profileId.value !== "custom"; };
  f.addEventListener("change", syncCats); syncCats();
  const getApps = chipEditor($("appsBox"), "apps", s.customAppPackages || [], ro, changed);
  const getEssential = chipEditor($("essBox"), "apps", s.essentialAppPackages || [], ro, changed);
  document.querySelector(".sec-nav").addEventListener("click", (e) => {
    const a = e.target.closest("[data-sec]");
    if (a) { e.preventDefault(); $(a.dataset.sec).scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
  bindScopeBar(go2);
  if (ro) { f.querySelectorAll("input,select").forEach((x) => (x.disabled = true)); return; }
  f.addEventListener("input", changed);
  f.addEventListener("change", changed);
  mark = saveBar(async () => {
    const settings = {
      ...policy.settings,
      filteringEnabled: f.filteringEnabled.checked,
      profileId: f.profileId.value,
      customCategoryIds: [...f.querySelectorAll('input[name="cat"]:checked')].map((x) => x.value),
      customAppPackages: getApps(),
      essentialAppPackages: getEssential(),
      vpnEnabled: true,
      autoUpdate: f.autoUpdate.checked,
      playStore: f.playStore.value,
      kosherStore: f.kosherStore.checked,
      blockApkInstall: f.blockApkInstall.checked,
      skipPermissions: [...f.querySelectorAll('input[name="perm"]:not(:checked)')].map((x) => x.value),
    };
    const telemetry = { reportDomains: f.reportDomains.checked, reportApps: f.reportApps.checked, intervalMinutes: parseInt(f.intervalMinutes.value, 10) };
    await setDoc(doc(db, "institutions", S.inst.id, "public", "policy"), {
      settings, telemetry, version: (policy.version || 0) + 1, updatedAt: serverTimestamp(), updatedBy: S.email,
    }, { mergeFields: ["settings", "telemetry", "version", "updatedAt", "updatedBy"] }); // keeps a pending "update" request
    toast("נשמר. מכשירים מחוברים יתעדכנו תוך שניות");
    S.dirty = false;
    renderPolicy(scopeParam);
  });
}

function bindScopeBar(go2) {
  $("scSchool").onclick = () => go2("school");
  $("scClass").onchange = (e) => { if (e.target.value) go2("class:" + e.target.value); };
  $("scDevice").onchange = (e) => { if (e.target.value) go2("device:" + e.target.value); };
}

// ----- Website filtering ----------------------------------------------------
// One choice for the whole institution: standard (AdGuard, plus a DNS server of its own if wanted)
// or smart (the same, and an AI checks every new site through our gateway, folder gateway/).
// Saved in public/policy (filterMode, dnsServer, aiBlocked, aiOffline, allowedDomains,
// blockedDomains); the loading screen and the ad replacement in public/screens, drawn on the
// phones by the same assets/kgscreens.js as the previews here.
/** Kinds of sites smart filtering can block. Same ids as gateway/src/sites.js; the locked ones are always blocked (AiGate.kt). */
const SITE_KINDS = [
  ["adult", "תוכן לא צנוע", true], ["scam", "הונאות ותוכנות מזיקות", true], ["proxy", "עקיפת סינון", true],
  ["dating", "היכרויות"], ["gambling", "הימורים"], ["violence", "אלימות"], ["drugs", "סמים ואלכוהול"],
  ["social", "רשתות חברתיות"], ["video", "סרטונים וסדרות"], ["games", "משחקים"], ["music", "מוזיקה"],
  ["entertainment", "בידור ורכילות"], ["news", "חדשות"], ["sports", "ספורט"], ["shopping", "קניות"],
  ["forums", "פורומים וצ'אטים"], ["ai_chat", "צ'אט עם AI"], ["unknown", "אתרים שלא זוהו"],
];
const OTHER_KINDS = { education: "לימודים", religion: "יהדות ודת", reference: "מידע ועיון", business: "עסקים", government: "ממשל",
  health: "בריאות", technology: "טכנולוגיה", finance: "כספים", travel: "נסיעות", other: "אחר" };
const DEFAULT_AI_BLOCKED = ["dating", "gambling", "violence", "drugs", "social"]; // same as PolicyMerge.kt

/** A picture small enough to sit inside a settings document: shrunk until it fits [maxChars]. */
async function pictureData(file, maxSide, maxChars) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (let side = maxSide; side >= 80; side = Math.round(side * 0.75)) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.65]) {
        const data = c.toDataURL("image/webp", q); // a browser without WebP gives PNG, also fine
        if (data.length <= maxChars) return data;
      }
    }
  } finally { URL.revokeObjectURL(url); }
  throw new Error("too big");
}

/**
 * The visual editor of one screen ("loading" or "ad"): pick a template, type straight into the
 * preview, change colours and picture. Returns a getter for what to save.
 */
function screenEditor(box, kind, saved, ro, onChange) {
  const K = window.KGScreens, list = kind === "ad" ? K.ADS : K.LOADING;
  const COLORS = [["bg1", "רקע"], ["bg2", "רקע שני"], ["accent", "צבע מוביל"], ["accent2", "צבע נוסף"], ["text", "טקסט"]];
  const KEYS = ["template", "title", "subtitle", "image", "steps", ...COLORS.map((c) => c[0])];
  let cfg = Object.fromEntries(KEYS.filter((k) => saved?.[k] != null).map((k) => [k, saved[k]]));
  const host = kind === "ad" ? "" : "example.co.il";
  box.innerHTML = `
    <div class="scr-list">${list.map((t) => `<button type="button" class="scr-t" data-t="${t.id}" ${ro ? "disabled" : ""}><iframe tabindex="-1" sandbox="" title="${esc(t.name)}"></iframe><span>${esc(t.name)}</span></button>`).join("")}</div>
    <div class="scr-edit ${kind}">
      <iframe class="scr-view" sandbox="allow-same-origin" title="תצוגה מקדימה"></iframe>
      <div class="stack" style="gap:12px">
        <p class="muted small" data-tip style="margin:0"></p>
        <div class="scr-colors">${COLORS.map(([k, l]) => `<label><input type="color" data-c="${k}" ${ro ? "disabled" : ""}><span>${l}</span></label>`).join("")}</div>
        ${kind === "loading" ? `<label class="check"><input type="checkbox" data-steps ${ro ? "disabled" : ""}><span><b>פס התקדמות</b><small>מראה לתלמיד באיזה שלב הבדיקה</small></span></label>` : ""}
        ${ro ? "" : `<div class="row-actions"><label class="btn sm ghost">${ic("plus")}<span data-pic></span><input type="file" accept="image/*" hidden></label>
          <button type="button" class="btn sm ghost" data-nopic>${ic("trash")}הסרת התמונה</button>
          <button type="button" class="btn sm ghost" data-reset>${ic("sync")}איפוס העיצוב</button></div>`}
      </div>
    </div>`;
  const q = (s) => box.querySelector(s), view = q(".scr-view");
  const thumbs = () => box.querySelectorAll(".scr-t").forEach((b) => {
    b.classList.toggle("on", b.dataset.t === K.full(kind, cfg).template);
    b.querySelector("iframe").srcdoc = K.doc(kind, { template: b.dataset.t, image: cfg.image, steps: false }, {});
  });
  const draw = () => {
    const full = K.full(kind, cfg), pictureOnly = full.template === "image" && !!full.image;
    view.srcdoc = K.doc(kind, cfg, { host, edit: !ro });
    COLORS.forEach(([k]) => { q(`[data-c="${k}"]`).value = full[k]; });
    q(".scr-colors").hidden = pictureOnly;
    q("[data-tip]").textContent = ro ? "" : pictureOnly ? "התמונה ממלאת את מקום הפרסומת."
      : full.template === "image" ? "העלו תמונה, והיא תוצג במקום הפרסומות." : "לוחצים על הטקסט בתצוגה וכותבים ישר עליו.";
    if (q("[data-steps]")) q("[data-steps]").checked = full.steps;
    if (!ro) { q("[data-pic]").textContent = full.image ? "החלפת תמונה" : kind === "ad" ? "העלאת תמונה" : "העלאת לוגו"; q("[data-nopic]").hidden = !full.image; }
  };
  // The preview runs no scripts of its own (sandbox); its text is read from here as it's typed.
  view.onload = () => view.contentDocument?.querySelectorAll("[data-edit]").forEach((el) => {
    el.oninput = () => { cfg[el.dataset.edit] = el.textContent.replace(/\s+/g, " ").trim().slice(0, el.dataset.edit === "title" ? 80 : 160); onChange(); };
    el.onkeydown = (e) => { if (e.key === "Enter") e.preventDefault(); };
  });
  if (!ro) {
    box.querySelectorAll(".scr-t").forEach((b) => (b.onclick = () => {
      COLORS.forEach(([k]) => delete cfg[k]); // every template opens in its own colours
      cfg.template = b.dataset.t; thumbs(); draw(); onChange();
    }));
    box.querySelectorAll("[data-c]").forEach((i) => (i.oninput = () => { cfg[i.dataset.c] = i.value; draw(); onChange(); }));
    if (q("[data-steps]")) q("[data-steps]").onchange = (e) => { cfg.steps = e.target.checked; draw(); onChange(); };
    q("input[type=file]").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try { cfg.image = await pictureData(file, kind === "ad" ? 900 : 360, kind === "ad" ? 110_000 : 40_000); }
      catch { return toast("לא הצלחנו לקרוא את התמונה. נסו קובץ PNG או JPG", true); }
      thumbs(); draw(); onChange();
    };
    q("[data-nopic]").onclick = () => { delete cfg.image; thumbs(); draw(); onChange(); };
    q("[data-reset]").onclick = () => { cfg = { template: K.full(kind, cfg).template, ...(cfg.image ? { image: cfg.image } : {}) }; thumbs(); draw(); onChange(); };
  }
  thumbs(); draw();
  return () => ({ ...cfg, template: K.full(kind, cfg).template });
}

async function renderWeb() {
  main(loadingHtml);
  const ref = (id) => doc(db, "institutions", S.inst.id, "public", id);
  const [polSnap, scrSnap] = await Promise.all([getDoc(ref("policy")), getDoc(ref("screens"))]);
  const raw = polSnap.exists() ? polSnap.data().settings || {} : {};
  const s = { ...DEFAULT_SETTINGS, ...raw };
  const mode = raw.filterMode || (raw.aiStrict ? "ai" : "standard");
  const kinds = new Set(raw.aiBlocked || DEFAULT_AI_BLOCKED);
  const screens = scrSnap.exists() ? scrSnap.data() : {};
  const ro = !can("editPolicy"), dis = ro ? "disabled" : "";
  const sites = (title, hint, id) => `<div class="panel"><div class="panel-head"><h2>${title}</h2></div><div class="panel-body"><p class="muted small" style="margin:0 0 10px">${hint}</p><div id="${id}"></div></div></div>`;

  main(head("סינון אתרים", "בכל הטלפונים של מוסד הלימודים", ro ? '<span class="pill warn">צפייה בלבד</span>' : "") + `
    <form id="web" class="stack">
      ${s.filteringEnabled === false ? `<div class="callout">${ic("info")}<div>הסינון כולו כבוי כרגע. <a href="#/inst/${S.inst.id}/policy">להפעלה</a></div></div>` : ""}
      <div class="grid-2 modes">
        <label class="check mode"><input type="radio" name="mode" value="standard" ${mode === "ai" ? "" : "checked"} ${dis}><span>${ic("shield")}<b>סינון רגיל</b><small>חוסם פרסומות ואתרים לא צנועים. מהיר, בלי המתנה.</small></span></label>
        <label class="check mode"><input type="radio" name="mode" value="ai" ${mode === "ai" ? "checked" : ""} ${dis}><span>${ic("spark")}<b>סינון חכם (AI)</b><small>כל מה שבסינון הרגיל, ובנוסף בינה מלאכותית בודקת כל אתר חדש, עם מסך טעינה בכניסה לאתר.</small></span></label>
      </div>

      <div class="panel" id="aiPanel"><div class="panel-head"><h2>מה הסינון החכם חוסם</h2></div><div class="panel-body stack" style="gap:16px">
        <div class="kinds">${SITE_KINDS.map(([id, name, locked]) => `<label class="kind${locked ? " locked" : ""}" ${locked ? 'title="חסום תמיד"' : ""}><input type="checkbox" name="kind" value="${id}" ${locked || kinds.has(id) ? "checked" : ""} ${locked ? "disabled" : dis}><span>${locked ? ic("lock") : ""}${esc(name)}</span></label>`).join("")}</div>
        <div class="field"><label>כשהבדיקה לא זמינה</label><select class="input" name="offline" ${dis}>
          <option value="dns">אתר חדש נפתח עם הסינון הרגיל (מומלץ)</option>
          <option value="block" ${s.aiOffline === "block" ? "selected" : ""}>אתר חדש מחכה עד שייבדק</option></select></div>
        <div class="field"><label>בדיקת אתר</label><div style="display:flex;gap:8px"><input class="input ltr" id="tryHost" placeholder="example.com"><button type="button" class="btn sm ghost" id="tryBtn">בדיקה</button></div>
          <div id="tryOut" class="small" style="margin-top:8px" aria-live="polite"></div></div>
      </div></div>

      <div class="grid-2">
        ${sites("אתרים חסומים", "למשל youtube.com. נחסמים גם כל תתי-האתרים שלו. אפשר להוסיף חסימות לכיתה או לתלמיד ב\"מה חסום\".", "blockBox")}
        ${sites("אתרים שתמיד פתוחים", "נפתחים תמיד, גם אם הסינון היה חוסם אותם.", "allowBox")}
      </div>

      <div class="panel"><div class="panel-head"><h2>שרת DNS</h2></div><div class="panel-body grid-2" style="gap:10px">
        <label class="check"><input type="radio" name="dns" value="none" ${s.dnsServer ? "" : "checked"} ${dis}><span><b>ללא (מומלץ)</b><small>רק חוסם הפרסומות המובנה</small></span></label>
        <label class="check"><input type="radio" name="dns" value="own" ${s.dnsServer ? "checked" : ""} ${dis}><span><b>שרת משלכם</b><small>נוסף על חוסם הפרסומות</small></span></label>
        <div class="field" id="dnsField" style="grid-column:1/-1"><label>כתובת DNS-over-HTTPS</label><input class="input ltr" name="dnsServer" placeholder="https://dns.example.com/dns-query" value="${esc(s.dnsServer || "")}" ${dis}></div>
      </div></div>

      <div class="panel"><div class="panel-head"><h2>מסך טעינה</h2><label class="check slim" id="loadSwitch"><input type="checkbox" name="loadingOn" ${screens.loading?.enabled ? "checked" : ""} ${dis}><span><b>להציג בכניסה לכל אתר</b></span></label></div>
        <div class="panel-body" id="loadBody"></div></div>
      <div class="panel"><div class="panel-head"><h2>במקום פרסומות</h2><label class="check slim"><input type="checkbox" name="adsOn" ${screens.ads?.enabled ? "checked" : ""} ${dis}><span><b>להציג תוכן במקום פרסומת שנחסמה</b></span></label></div>
        <div class="panel-body" id="adBody"></div></div>
      <p class="muted small" style="margin:0">מסך הטעינה והתוכן שבמקום פרסומות מוצגים בטלפונים שבהם הותקן אישור דף החסימה, בדפדפנים כמו Chrome. פרסומת שהאתר לא השאיר לה מקום בדף פשוט נעלמת.</p>
    </form>`);

  const f = $("web");
  let mark = () => {};
  const changed = () => mark();
  const getBlocked = chipEditor($("blockBox"), "sites", s.blockedDomains || [], ro, changed);
  const getAllowed = chipEditor($("allowBox"), "sites", s.allowedDomains || [], ro, changed);
  const getLoading = screenEditor($("loadBody"), "loading", screens.loading, ro, changed);
  const getAd = screenEditor($("adBody"), "ad", screens.ads, ro, changed);
  const sync = () => {
    const ai = f.mode.value === "ai";
    $("aiPanel").hidden = !ai;
    $("dnsField").hidden = f.dns.value !== "own";
    $("loadSwitch").hidden = ai; // smart filtering always has a loading screen
    $("loadBody").hidden = !ai && !f.loadingOn.checked;
    $("adBody").hidden = !f.adsOn.checked;
  };
  f.addEventListener("change", sync);
  f.onsubmit = (e) => e.preventDefault();
  sync();

  const tryIt = async () => {
    const { good } = normalizeDomains($("tryHost").value);
    if (!good.length) return toast("כתבו כתובת אתר, למשל example.com", true);
    const out = $("tryOut"), btn = $("tryBtn");
    btn.disabled = true;
    out.textContent = "בודק את " + good[0] + "…";
    try {
      const token = await auth.currentUser.getIdToken();
      let res;
      for (let i = 0; i < 15; i++) {
        res = await fetch(GATEWAY_URL + "/check", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ host: good[0] }) });
        if (res.status !== 202) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (res.status === 429) out.textContent = "מכסת הבדיקות של היום נוצלה. הבדיקות יתחדשו מחר.";
      else if (res.status !== 200) throw new Error("gateway " + res.status);
      else {
        const r = await res.json();
        const kind = SITE_KINDS.find((k) => k[0] === r.category);
        const blocked = !!kind && f.querySelector(`input[name="kind"][value="${r.category}"]`).checked;
        out.innerHTML = `<span class="pill ${blocked ? "warn" : "green"}">${blocked ? "ייחסם" : "ייפתח"}</span> <b>${esc(kind?.[1] || OTHER_KINDS[r.category] || "אחר")}</b> · ${esc(r.reason)}`;
      }
    } catch { out.textContent = "שירות הבדיקה לא זמין כרגע. נסו שוב בעוד כמה דקות."; }
    btn.disabled = false;
  };
  $("tryBtn").onclick = tryIt;
  $("tryHost").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); tryIt(); } };
  if (ro) return;

  const save = saveBar(async () => {
    const own = f.dns.value === "own" ? f.dnsServer.value.trim() : "";
    if (f.dns.value === "own" && !/^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(own)) { toast("כתובת שרת ה-DNS צריכה להתחיל ב-https:// ולכלול נתיב", true); return false; }
    // Read again: the rest of the policy is edited in "מה חסום" and "זמני מסך".
    const fresh = await getDoc(ref("policy"));
    const data = fresh.exists() ? fresh.data() : { settings: DEFAULT_SETTINGS, telemetry: DEFAULT_TELEMETRY, version: 0 };
    const { aiPolicy, ...rest } = data.settings || {};
    const settings = {
      ...rest,
      filterMode: f.mode.value,
      dnsServer: own,
      aiBlocked: [...f.querySelectorAll('input[name="kind"]:checked:not(:disabled)')].map((x) => x.value),
      aiOffline: f.offline.value,
      blockedDomains: getBlocked(),
      allowedDomains: getAllowed(),
      vpnEnabled: true,
      // For phones still on a version before 4.1: the same ad blocker, without the old AI.
      adBlock: true, aiStrict: false,
    };
    const stamp = { updatedAt: serverTimestamp(), updatedBy: S.email };
    const b = writeBatch(db);
    b.set(ref("policy"), { settings, telemetry: data.telemetry || DEFAULT_TELEMETRY, version: (data.version || 0) + 1, ...stamp },
      { mergeFields: ["settings", "telemetry", "version", "updatedAt", "updatedBy"] }); // keeps a pending "update" request
    b.set(ref("screens"), { loading: { ...getLoading(), enabled: f.loadingOn.checked }, ads: { ...getAd(), enabled: f.adsOn.checked }, ...stamp });
    await b.commit();
    toast("נשמר. מכשירים מחוברים יתעדכנו תוך שניות");
    S.dirty = false;
    renderWeb();
  });
  mark = save;
  // The site-check box isn't a setting.
  const touched = (e) => { if (e.target.id !== "tryHost") mark(); };
  f.addEventListener("input", touched);
  f.addEventListener("change", touched);
}

// ----- Kosher store ---------------------------------------------------------
// The store on the phones = the shared catalog (../store/catalog.json, ~900 Google Play apps in
// categories) minus what this institution switched off, plus the apps it added — saved in
// public/store and read by the app (store/InstitutionStore.kt). Whether the store is on at all,
// and whether Google Play is blocked, are part of the filtering policy.
let STORE_CATALOG = null;

async function storeCatalog() {
  if (!STORE_CATALOG) {
    const res = await fetch("../store/catalog-v2.json", { cache: "no-cache" });
    STORE_CATALOG = await res.json();
  }
  return STORE_CATALOG;
}

const playIcon = (url) => (url ? url + "=s96" : "");
const PKG_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;

async function renderStore() {
  main(loadingHtml);
  let catalog;
  try { catalog = await storeCatalog(); }
  catch { return main(head("החנות הכשרה", "") + emptyHtml("store", "לא ניתן לטעון את רשימת האפליקציות", "נסו לרענן את הדף")); }
  const [cfgSnap, polSnap] = await Promise.all([
    getDoc(doc(db, "institutions", S.inst.id, "public", "store")),
    getDoc(doc(db, "institutions", S.inst.id, "public", "policy")),
  ]);
  const cfg = cfgSnap.exists() ? cfgSnap.data() : {};
  const pol = { ...DEFAULT_SETTINGS, ...(polSnap.exists() ? polSnap.data().settings : {}) };
  // Until the institution saves its own choice, categories marked defaultOff (news) start off.
  const offCats = new Set(cfg.disabledCategories ?? catalog.categories.filter((c) => c.defaultOff).map((c) => c.id));
  // An opt-in category (games) is off until a manager turns it on, also where choices were already saved.
  catalog.categories.filter((c) => c.optIn && !(cfg.enabledOptIn || []).includes(c.id)).forEach((c) => offCats.add(c.id));
  const offApps = new Set(cfg.disabledApps || []);
  const extra = [...(cfg.extraApps || [])];
  const extraCats = [...(cfg.extraCategories || [])];
  const ro = !can("editPolicy");
  const catTitle = Object.fromEntries(catalog.categories.map((c) => [c.id, c.title]));
  let current = "all", q = "", filter = "all", limit = 120, dirty = false;

  const isOn = (a) => !offCats.has(a.c) && !offApps.has(a.p);
  const countIn = (id) => catalog.apps.filter((a) => a.c === id).length + extra.filter((a) => a.c === id).length;
  const isOwnCat = (id) => extraCats.some((c) => c.id === id);
  const allCats = () => [...extraCats, ...catalog.categories];
  const enabledTotal = () => catalog.apps.filter(isOn).length + extra.length;

  main(head("החנות הכשרה", `<span id="stTotal"></span>`,
    ro ? '<span class="pill warn">צפייה בלבד</span>' : `<button class="btn ghost" id="stAddCat">${ic("plus")}קטגוריה חדשה</button><button class="btn" id="stAdd">${ic("plus")}הוספת אפליקציה</button>`) + `
    <div class="callout" style="margin-top:0">${ic("info")}<div>
      החנות הכשרה ${pol.kosherStore !== false ? '<b style="color:var(--accent)">פעילה</b>' : '<b style="color:var(--danger)">כבויה</b>'} ·
      Google Play ${pol.playStore === "blocked" ? "<b>חסומה</b> — מתקינים רק מכאן" : "<b>פתוחה</b>"}.
      <a href="#/inst/${S.inst.id}/policy">לשינוי בהגדרות הסינון</a></div></div>
    <div class="store-layout">
      <div class="panel store-cats" id="stCats"></div>
      <div class="stack" style="gap:14px">
        <div class="panel"><div class="panel-body" style="display:flex;gap:10px;flex-wrap:wrap">
          <input class="input" id="stSearch" placeholder="חיפוש לפי שם או חבילה" style="flex:1;min-width:200px">
          <select class="input" id="stFilter" style="width:auto"><option value="all">כל האפליקציות</option><option value="on">מופעלות</option><option value="off">כבויות</option></select>
        </div></div>
        <div id="stExtra"></div>
        <div class="app-grid" id="stGrid"></div>
        <button class="btn ghost" id="stMore" hidden>הצגת עוד</button>
      </div>
    </div>
    <div class="save-bar" id="stSave" hidden><span>יש שינויים שלא נשמרו</span>
      <button class="btn green sm" id="stSaveBtn">שמירה ושליחה לטלפונים</button></div>`);

  const markDirty = () => { dirty = true; $("stSave").hidden = false; $("stTotal").textContent = `${enabledTotal()} אפליקציות זמינות לתלמידים · מתוך ${catalog.apps.length + extra.length}`; };

  const drawCats = () => {
    const rows = [`<div class="cat-row ${current === "all" ? "on" : ""}" data-cat="all"><span class="emo">🗂️</span><span class="nm">כל הקטגוריות<small>${catalog.apps.length} אפליקציות</small></span></div>`];
    for (const c of allCats()) {
      const on = !offCats.has(c.id);
      rows.push(`<div class="cat-row ${current === c.id ? "on" : ""} ${on ? "" : "off"}" data-cat="${c.id}">
        <span class="emo">${c.emoji || "📦"}</span><span class="nm">${esc(c.title)}<small>${countIn(c.id)} אפליקציות${isOwnCat(c.id) ? " · שלכם" : ""}</small></span>
        ${isOwnCat(c.id) && !ro ? `<button class="icon-btn mini" data-delcat="${esc(c.id)}" title="מחיקת הקטגוריה">${ic("trash")}</button>` : ""}
        <label class="switch" title="${on ? "כיבוי הקטגוריה" : "הפעלת הקטגוריה"}"><input type="checkbox" data-cattoggle="${c.id}" ${on ? "checked" : ""} ${ro ? "disabled" : ""}><span></span></label></div>`);
    }
    $("stCats").innerHTML = rows.join("");
  };

  const appCard = (a, extraApp = false) => {
    const catOff = !extraApp && offCats.has(a.c);
    const on = extraApp || isOn(a);
    return `<div class="app-card ${on ? "" : "off"}" title="${esc(a.p)}">
      ${a.i ? `<img src="${esc(playIcon(a.i))}" alt="" loading="lazy">` : `<div class="ph">${esc((a.n || a.p)[0])}</div>`}
      <div class="t"><b>${esc(a.n || a.p)}</b><small>${esc(a.p)}</small></div>
      ${extraApp ? (ro ? "" : `<button class="icon-btn" data-rmextra="${esc(a.p)}" title="הסרה">${ic("trash")}</button>`)
        : `<label class="switch" title="${catOff ? "הקטגוריה כבויה" : ""}"><input type="checkbox" data-apptoggle="${esc(a.p)}" ${on ? "checked" : ""} ${ro || catOff ? "disabled" : ""}><span></span></label>`}
    </div>`;
  };

  const drawGrid = () => {
    const needle = q.trim().toLowerCase();
    let list = catalog.apps.filter((a) => (current === "all" || a.c === current) &&
      (!needle || a.n.toLowerCase().includes(needle) || a.p.toLowerCase().includes(needle)));
    if (filter === "on") list = list.filter(isOn);
    if (filter === "off") list = list.filter((a) => !isOn(a));
    $("stGrid").innerHTML = list.slice(0, limit).map((a) => appCard(a)).join("") ||
      `<div class="empty" style="grid-column:1/-1">${ic("search")}<b>לא נמצאו אפליקציות</b></div>`;
    $("stMore").hidden = list.length <= limit;
    $("stMore").textContent = `הצגת עוד (${list.length - limit})`;
    const extraShown = extra.filter((a) => (current === "all" || a.c === current) && (!needle || (a.n || "").toLowerCase().includes(needle) || a.p.includes(needle)));
    $("stExtra").innerHTML = extraShown.length ? `<div class="panel"><div class="panel-head"><h2>נוספו על ידכם</h2><span class="pill blue">${extra.length}</span></div>
      <div class="panel-body"><div class="app-grid">${extraShown.map((a) => appCard({ ...a, i: "" }, true)).join("")}</div></div></div>` : "";
    $("stTotal").textContent = `${enabledTotal()} אפליקציות זמינות לתלמידים · מתוך ${catalog.apps.length + extra.length}`;
  };

  drawCats();
  drawGrid();

  $("stCats").addEventListener("click", (e) => {
    if (e.target.closest(".switch")) return;
    const del = e.target.closest("[data-delcat]");
    if (del) {
      const c = extraCats.find((x) => x.id === del.dataset.delcat);
      const inside = extra.filter((a) => a.c === c.id).length;
      if (!confirm(`למחוק את הקטגוריה "${c.title}"?${inside ? ` ${inside} האפליקציות שבה יישארו בחנות תחת "נוספו על ידי מוסד הלימודים".` : ""}`)) return;
      extraCats.splice(extraCats.indexOf(c), 1);
      extra.forEach((a) => { if (a.c === c.id) delete a.c; });
      offCats.delete(c.id);
      if (current === c.id) current = "all";
      drawCats(); drawGrid(); markDirty();
      return;
    }
    const row = e.target.closest("[data-cat]");
    if (!row) return;
    current = row.dataset.cat;
    limit = 120;
    drawCats();
    drawGrid();
  });
  $("stCats").addEventListener("change", (e) => {
    const id = e.target.dataset.cattoggle;
    if (!id) return;
    if (e.target.checked) offCats.delete(id); else offCats.add(id);
    drawCats(); drawGrid(); markDirty();
  });
  $("stGrid").addEventListener("change", (e) => {
    const p = e.target.dataset.apptoggle;
    if (!p) return;
    if (e.target.checked) offApps.delete(p); else offApps.add(p);
    e.target.closest(".app-card").classList.toggle("off", !e.target.checked);
    markDirty();
  });
  $("stExtra").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rmextra]");
    if (!b) return;
    const i = extra.findIndex((a) => a.p === b.dataset.rmextra);
    if (i >= 0) extra.splice(i, 1);
    drawGrid(); markDirty();
  });
  $("stSearch").oninput = (e) => { q = e.target.value; limit = 120; drawGrid(); };
  $("stFilter").onchange = (e) => { filter = e.target.value; limit = 120; drawGrid(); };
  $("stMore").onclick = () => { limit += 240; drawGrid(); };
  window.onbeforeunload = () => (dirty ? true : undefined);

  if (ro) return;
  $("stSaveBtn").onclick = async () => {
    try {
      await setDoc(doc(db, "institutions", S.inst.id, "public", "store"), {
        disabledCategories: [...offCats], disabledApps: [...offApps], extraApps: extra, extraCategories: extraCats,
        enabledOptIn: catalog.categories.filter((c) => c.optIn && !offCats.has(c.id)).map((c) => c.id),
        catalogVersion: catalog.version, updatedAt: serverTimestamp(), updatedBy: S.email,
      });
      dirty = false;
      window.onbeforeunload = null;
      $("stSave").hidden = true;
      toast("החנות נשמרה. הטלפונים יתעדכנו תוך דקות");
    } catch (err) { fail(err); }
  };
  $("stAddCat").onclick = () => openModal("קטגוריה חדשה", `
    <div class="form-grid"><div class="field" style="max-width:90px"><label>סמל</label><input class="input" name="emoji" value="📁" style="text-align:center;font-size:22px"></div>
      <div class="field"><label>שם הקטגוריה</label><input class="input" name="title" required placeholder="למשל: לימודי קודש"></div></div>
    <div class="emoji-row">${["📁", "📚", "✡️", "🎓", "🎮", "🎵", "🧮", "🗺️", "💬", "🛠️", "🏫", "⭐"].map((e) => `<button type="button" data-e="${e}">${e}</button>`).join("")}</div>
    <p class="muted small" style="margin:0">אחר כך מוסיפים אליה אפליקציות דרך "הוספת אפליקציה".</p>`,
  async (f) => {
    const title = f.title.value.trim();
    if (allCats().some((c) => c.title === title)) throw new Error("כבר יש קטגוריה בשם הזה");
    const c = { id: "c" + randomToken(4), title, emoji: f.emoji.value.trim() || "📁" };
    extraCats.push(c);
    current = c.id;
    drawCats(); drawGrid(); markDirty();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".emoji-row [data-e]");
    if (b) { const input = $("modal").querySelector('[name="emoji"]'); if (input) input.value = b.dataset.e; }
  });
  $("stAdd").onclick = () => openModal("הוספת אפליקציה לחנות", `
    <div class="field"><label>קישור ל-Google Play או שם החבילה</label>
      <input class="input ltr" name="pkg" placeholder="https://play.google.com/store/apps/details?id=…" required>
      <span class="hint">פתחו את האפליקציה ב-Google Play במחשב והעתיקו את הכתובת</span></div>
    <div class="form-grid">
      <div class="field"><label>שם להצגה</label><input class="input" name="name" placeholder="כפי שיופיע בחנות"></div>
      <div class="field"><label>קטגוריה</label><select class="input" name="cat">
        ${allCats().map((c) => `<option value="${c.id}" ${current === c.id ? "selected" : ""}>${c.emoji || ""} ${esc(c.title)}</option>`).join("")}</select></div>
    </div>`,
  async (f) => {
    const raw = f.pkg.value.trim();
    const pkg = (raw.match(/[?&]id=([A-Za-z0-9._]+)/) || [])[1] || raw;
    if (!PKG_RE.test(pkg)) throw new Error("לא זוהתה חבילה. הדביקו קישור מ-Google Play או שם חבילה כמו com.example.app");
    if (catalog.apps.some((a) => a.p === pkg) && isOwnCat(f.cat.value)) {
      // A catalog app moved into a category of the institution's: its own entry wins on the phone.
      offApps.delete(pkg);
      if (!extra.some((a) => a.p === pkg)) extra.push({ p: pkg, n: f.name.value.trim() || catalog.apps.find((a) => a.p === pkg).n, c: f.cat.value });
      current = f.cat.value;
    } else if (catalog.apps.some((a) => a.p === pkg)) {
      offApps.delete(pkg);
      toast(`"${catalog.apps.find((a) => a.p === pkg).n}" כבר ברשימה, והיא הופעלה`);
    } else if (!extra.some((a) => a.p === pkg)) {
      await appIndex();
      extra.push({ p: pkg, n: f.name.value.trim() || pkgName(pkg), c: f.cat.value });
    }
    drawCats(); drawGrid(); markDirty();
  });
}

// ----- Unlock codes -------------------------------------------------------
async function renderCodes() {
  main(loadingHtml);
  const [keys, devSnap] = await Promise.all([getKeys(), getDocs(query(collection(db, "devices"), where("instId", "==", S.inst.id)))]);
  if (!keys) return;
  const devices = devSnap.docs.map((d) => demoView(d.data())).filter((d) => d.label).sort((a, b) => (a.studentName || a.label || "").localeCompare(b.studentName || b.label || "", "he"));
  main(head("קודי שחרור", "עובד גם כשהטלפון לא מחובר לאינטרנט") + `
    <div class="grid-2" style="align-items:start">
      <div class="panel"><div class="panel-body stack">
        <div class="field"><label>מכשיר</label><select class="input" id="cDev">
          ${devices.map((d) => `<option value="${esc(d.label)}">${esc(d.studentName || d.label)}${d.className ? " · " + esc(d.className) : ""}</option>`).join("")}
          <option value="__manual">מכשיר שלא ברשימה (הקלדת תווית)…</option></select></div>
        <div class="field" id="cManualWrap" hidden><label>תווית המכשיר</label><input class="input ltr mono" id="cManual" placeholder="כפי שמופיעה במסך השחרור בטלפון"></div>
        <div class="field"><label>קוד אתגר מהטלפון</label><input class="input ltr mono" id="cChallenge" inputmode="numeric" maxlength="6" placeholder="6 ספרות" style="font-size:22px;letter-spacing:.2em;text-align:center"></div>
        <div class="code-out" id="cOut" hidden></div>
        <button class="btn ghost" id="cCopy" hidden>${ic("copy")}העתקת הקוד</button>
      </div></div>
      <div class="panel"><div class="panel-head"><h2>איך זה עובד</h2></div><div class="panel-body">
        <ol class="steps" style="gap:10px">
          <li><h4>התלמיד מבקש</h4><p>בטלפון לוחצים "בקשת שחרור", ומופיע קוד אתגר בן 6 ספרות.</p></li>
          <li><h4>אתם מחשבים</h4><p>בוחרים את המכשיר ומקלידים את הקוד. הקוד מחושב כאן בדפדפן ולא נשלח לשום שרת.</p></li>
          <li><h4>מוסרים את התשובה</h4><p>8 ספרות, בטלפון, בהודעה או בעל פה. הקוד טוב פעם אחת ורק למכשיר הזה.</p></li>
        </ol></div></div>
    </div>`);
  const calc = async () => {
    const manual = $("cDev").value === "__manual";
    $("cManualWrap").hidden = !manual;
    const label = manual ? $("cManual").value.trim() : $("cDev").value;
    const ch = $("cChallenge").value.replace(/\D/g, "");
    $("cChallenge").value = ch;
    const ok = label && ch.length === 6;
    $("cOut").hidden = $("cCopy").hidden = !ok;
    if (ok) $("cOut").textContent = await computeUnlockCode(keys.masterSecret, label, ch);
  };
  ["cDev", "cManual", "cChallenge"].forEach((id) => $(id).addEventListener("input", calc));
  $("cDev").addEventListener("change", calc);
  calc();
  $("cCopy").onclick = () => copy($("cOut").textContent);
}

// ----- Staff --------------------------------------------------------------
async function renderStaff() {
  main(loadingHtml);
  try {
    const snap = await getDocs(query(collection(db, "managers"), where("instId", "==", S.inst.id)));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    main(head("צוות", "מי יכול להיכנס לפורטל של מוסד הלימודים",
      `<button class="btn" id="btnAddStaff">${ic("plus")}${S.isSuper ? "הוספת מנהל או איש צוות" : "הוספת איש צוות"}</button>`) + `
      ${S.isSuper && !list.some((m) => m.role === "owner") ? `<div class="callout warn">${ic("info")}<div>למוסד הלימודים עדיין אין מנהל. הוסיפו את המייל של מנהל מוסד הלימודים כדי שיוכל להיכנס.</div></div>` : ""}
      <div class="panel"><div class="rows">${list.length ? list.map((m) => managerRow(m)).join("") : emptyHtml("users", "אין עדיין צוות", "")}</div></div>
      <div class="callout" style="margin-top:16px">${ic("info")}<div>המשתמש נכנס עם חשבון Google של המייל הזה. אם אין לו Google, הוא בוחר "פעם ראשונה? יצירת סיסמה" במסך הכניסה, ומאמת את המייל.</div></div>`);
    $("btnAddStaff").onclick = () => editManager(null, [], S.inst.id);
    document.querySelectorAll("[data-mgr]").forEach((r) => (r.onclick = () => {
      const m = list.find((x) => x.id === r.dataset.mgr);
      if (!S.isSuper && m.role === "owner") return toast("רק מנהל המערכת יכול לערוך מנהל מוסד", true);
      editManager(m, [], S.inst.id);
    }));
  } catch (e) { fail(e); }
}

// ----- Info ---------------------------------------------------------------
async function renderInfo() {
  const i = S.inst;
  const used = await slotCount(i.id);
  main(head(i.name, esc([i.city, i.contactName, i.contactPhone].filter(Boolean).join(" · ")),
    S.isSuper ? `<button class="btn ghost" id="btnEditInst">${ic("edit")}עריכה</button>` : "") + `
    <div class="grid-3" style="margin-bottom:20px">
      <div class="card stat"><small>מכסת תלמידים</small><b>${used} / ${i.maxStudents || 0}</b><div class="bar"><i style="width:${i.maxStudents ? Math.min(100, (used / i.maxStudents) * 100) : 0}%"></i></div></div>
      <div class="card stat"><small>סטטוס</small><b style="color:${i.active ? "var(--accent)" : "var(--danger)"}">${i.active ? "פעיל" : "מושבת"}</b></div>
      <div class="card stat"><small>נוצר</small><b style="font-size:20px">${fmtDateTime(i.createdAt)}</b></div>
    </div>
    <div class="panel"><div class="panel-head"><h2>הרשאות</h2><a href="../install.html" target="_blank" class="btn sm ghost">מדריך ההתקנה</a></div><div class="panel-body stack" style="gap:8px">
      ${Object.entries(PERMS).map(([k, [t, d]]) => `<div style="display:flex;justify-content:space-between;gap:10px"><span><b>${t}</b><br><small class="muted">${d}</small></span>
        <span class="pill ${i.permissions?.[k] ? "green" : ""}">${i.permissions?.[k] ? "מותר" : "חסום"}</span></div>`).join("")}</div></div>`);
  const ed = $("btnEditInst");
  if (ed) ed.onclick = () => editInstitution(i);
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------
function openModal(title, bodyHtml, onSubmit, submitLabel = "שמירה") {
  const m = $("modal");
  m.innerHTML = `<form><div class="m-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="סגירה">${ic("close")}</button></div>
    <div class="m-body">${bodyHtml}</div>
    <div class="m-foot"><button class="btn" type="submit">${esc(submitLabel)}</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`;
  const form = m.querySelector("form");
  m.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => m.close()));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try { await onSubmit(form); m.close(); } catch (err) { fail(err); } finally { btn.disabled = false; }
  };
  m.showModal();
}
