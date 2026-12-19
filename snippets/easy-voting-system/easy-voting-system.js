// Easy Voting System — AltspaceVR snippet (slug: vote)
// by Vanquish3r · https://github.com/vanquish3r/altspace
//
// The page script is the brain: it keeps the questions, runs polls, counts votes, decides who is an admin and draws
// the admin panel (UI Kit panel). The asset bundle holds the look: the pop-up vote HUD (YES/NO hologram buttons,
// custom answers, animated result bars), the admin stand and the info page. The page drives the HUD with
// scene.SendToVisualScripting(key, value); the HUD's graphs listen for those keys (EVS_PopupSinks).
//
// Shared state (space state, JSON values, prefix evs_):
//   evs_q       questions list (JSON text)            evs_set   settings (JSON text)
//   evs_poll    the poll being asked (JSON text)      evs_hist  past results (JSON text)
//   evs_v.<poll>.<user>  one vote (JSON text)         evs_g.<user>  admin access granted by a space admin
//   evs_x.<user>  access taken away by a space admin (admin-panel="everyone" only; lasts like room state, rejoining keeps it)
// Questions that must last longer than space state's 24 hours: the world owner's edits are saved to a world file
// (evs_questions), and the snippet tag can carry them too (questions="..." or questions-url="...").
(() => {
  "use strict";

  const DEFAULT_NAMES = ["vote", "easy-voting-system"];
  const FALLBACK_SCRIPT_URL = "https://vanquish3r.github.io/altspace/snippets/easy-voting-system/easy-voting-system.js";
  const scriptSrc = (document.currentScript && document.currentScript.src) || FALLBACK_SCRIPT_URL;
  const baseUrl = new URL("./", scriptSrc).href;
  const windowsBundleUrl = new URL("easy-voting-system-windows.bundle", baseUrl).href;
  const androidBundleUrl = new URL("easy-voting-system-android.bundle", baseUrl).href;
  const LOG = "[easy-voting-system]";
  const LAST_CLOSE_MS = 30000; // the last question's results stay up this long, then the vote closes

  const shadeHex = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.substr(i, 2), 16) * k).toString(16).padStart(2, "0")).join("").toUpperCase();

  // ------------------------------------------------------------------------------------------------ constants
  const DURATIONS = [
    { s: 15, label: "15 s" }, { s: 30, label: "30 s" }, { s: 60, label: "1 min" },
    { s: 120, label: "2 min" }, { s: 300, label: "5 min" }, { s: 0, label: "No limit" },
  ];
  const THEMES = [
    { id: "cyan", name: "Cyan", hex: "#00D9FF" },
    { id: "blue", name: "Blue", hex: "#4A8DFF" },
    { id: "violet", name: "Violet", hex: "#A47CFF" },
    { id: "pink", name: "Pink", hex: "#FF5FAE" },
    { id: "orange", name: "Orange", hex: "#FF8C42" },
    { id: "gold", name: "Gold", hex: "#FFC940" },
    { id: "green", name: "Green", hex: "#3DEB86" },
    { id: "silver", name: "Silver", hex: "#C9D6E8" },
  ];
  // Survey mode: open for hours, everyone answers at their own pace (space state keeps things for 24 hours at most)
  const SURVEY_HOURS = [1, 6, 12, 24];
  const MODE_NAMES = { live: "Live", survey: "Survey" };
  const KOFI_URL = "https://ko-fi.com/vanquish3r";
  const THANKS_MS = 15000;
  const HIST_MAX = 100;        // results kept in HISTORY
  const PART_CHARS = 5000;     // a space state value is capped at 16 KB: longer JSON goes in parts (3 bytes a character at most) // the survey's thank-you page, after the last answer
  const MAX_CHOICES = 6;
  const MAX_QUESTIONS = 100;
  const WORLD_FILE = "evs_questions";
  const SAMPLE_QUESTIONS = [
    { text: "Are you having a good time?", choices: [] },
    { text: "What should we do next?", choices: ["Explore", "Play a game", "Watch a show", "Hang out"] },
  ];

  // WSL palette (World Space Locator HUD)
  const C = {
    page: "rgba(6, 10, 20, 0.94)",
    card: "rgb(15, 24, 44)",
    row: "rgb(19, 29, 52)",
    rowLive: "rgb(18, 44, 56)",
    chip: "rgb(8, 14, 28)",
    text: "rgb(232, 242, 255)",
    muted: "rgb(140, 166, 200)",
    faint: "rgb(96, 116, 146)",
    danger: "rgb(255, 107, 122)",
    good: "rgb(90, 235, 150)",
    warn: "rgb(255, 190, 70)",
  };

  // ------------------------------------------------------------------------------------------------ guide (info page)
  // The same text is on the guide wall: the Unity builder (EVSGuideWall) reads it from between these markers.
  /*EVS-GUIDE-START*/
  const GUIDE = [
    { h: "WHAT IT'S FOR", b: "Ask everyone in the room a question and see the answer in seconds. A vote pops up in front of every player, they tap an answer, and the results grow as bars. YES / NO questions or up to 6 answers of your own." },
    { h: "RUN A VOTE", b: "• The <b>admin panel</b> stands where the snippet is placed. Only space admins, and people they give access to, can see it (or everyone, with <b>admin-panel=\"everyone\"</b>).\n• Press <b>ASK</b> next to a question, or <b>START NEXT</b> to go down the list. After the last question, START NEXT becomes RESTART ALL, which asks before starting again from question 1. When START NEXT gets to the last question, its results close by themselves 30 seconds after they show.\n• <b>END VOTE</b> stops voting early. <b>SHOW RESULT</b> shows the bars to everyone (with <b>Auto result</b> on, they show by themselves when the timer runs out). <b>CLOSE</b> fades the vote away." },
    { h: "VOTING", b: "• Tap <b>YES</b> or <b>NO</b>, or one of the answers. Everyone gets one vote per question.\n• Then you'll see <b>Vote received</b> and <b>Waiting for results...</b> until the results are shown.\n• Admins vote too, and can <b>SKIP</b> on their own pop-up.\n• Joined late? You get the vote that's running, with the time that's left.\n• On a flat screen the pop-up sits in the bottom-right corner; in VR it follows you, and waits beside the admin panel while an admin stands there." },
    { h: "SURVEY MODE", b: "• Pick <b>Survey</b> in <b>Settings</b> to leave the questions open for 1, 6, 12 or 24 hours. Everyone sees the stand and answers at their own pace: <b>START ALL</b>, or <b>ANSWER</b> next to one question.\n• Admins press <b>OPEN SURVEY</b>. The countdown is on the stand; at 0:00:00 the survey closes and its results go to <b>HISTORY</b>. <b>CLOSE SURVEY</b> ends it early.\n• The questions are locked while it's open. One answer per question (or <b>SKIP</b>), and you can come back to finish before it closes. The countdown turns amber in the last hour.\n• Admins see each person's answers on <b>VOTERS</b> (the arrows) and copy them with <b>EXPORT ANSWERS</b>.\n• Admins always see the results. <b>Show results after voting</b> and <b>Show results when the survey closes</b> let everyone see them too." },
    { h: "QUESTIONS", b: "• <b>+ ADD QUESTION</b>, then type it in. Pick <b>YES / NO</b> or <b>CUSTOM</b> with 2 to 6 answers.\n• Move questions up and down, edit them or delete them. The one being asked is locked until it's closed.\n• Each question's badge shows the votes it got last time it was asked. <b>CLEAR HISTORY</b> resets them.\n• <b>CLEAR ALL</b> removes every question but the live one. <b>FROM TAG</b> loads the questions in the snippet tag again." },
    { h: "KEEP YOUR QUESTIONS", b: "• The <b>world owner</b>'s questions and settings are saved with the world for good.\n• Anyone else's edits last 24 hours, like all room state.\n• <b>EXPORT</b> gives you a code with all your questions. Paste it in <b>IMPORT</b>, or put it in the snippet tag: <b>questions=\"...\"</b>.\n• Or keep them online: <b>questions-url=\"...\"</b> takes a link to a text file, a JSON file or a Google Sheet published as CSV (question in column A, answers in B to G)." },
    { h: "SETTINGS", b: "• <b>Vote length:</b> 15 s, 30 s, 1 min, 2 min, 5 min or no limit.\n• <b>Theme colour:</b> 8 colours for the pop-up and the panel, the same for everyone.\n• Rules, all on to start: <b>Auto result</b>, <b>End when everyone has voted</b>, <b>Admins see who voted what</b>.\n• <b>ACCESS</b> lists everyone here. Space admins can give or take admin access; it ends when that person leaves. With <b>admin-panel=\"everyone\"</b>, space admins can <b>REMOVE</b> anyone's access instead; it stays off if they rejoin.\n• <b>VOTERS</b> shows who has voted. <b>HISTORY</b> keeps the results of this session; <b>EXPORT RESULTS</b> gives them as CSV for a spreadsheet." },
    { h: "ADD IT TO YOUR WORLD", b: "• <b>Unity:</b> make an empty GameObject at 0, 0, 0, choose <b>Add Component > BS > Snippet</b>, type <b>vote</b> in the <b>Slug</b> field and press Enter. Then set <b>Position</b> and <b>Rotation</b>.\n• <b>HTML:</b> copy the <noparse><bs-snippet></noparse> tag from <b>altvr.app/api/snippets/vote</b> (or <b>github.com/vanquish3r/altspace</b>) into the <noparse><body></noparse> of Assets/WebRoot/index.html." },
    { h: "SNIPPET TAG SETTINGS", b: "• <b>position</b>, <b>rotation</b>: where the admin stand goes (x y z).\n• <b>questions</b>, <b>questions-url</b>: the questions to start with.\n• <b>duration</b>: vote length in seconds, 0 for no limit (30).\n• <b>theme</b>: cyan, blue, violet, pink, orange, gold, green or silver (cyan).\n• <b>auto-result</b>, <b>auto-end</b>, <b>show-choices</b>: the three rules, on or off (on).\n• <b>admin-panel</b>: admins or everyone (admins).\n• <b>mode</b>: live or survey (live). <b>survey-length</b>: 1, 6, 12 or 24 hours (24). <b>results-after-vote</b>, <b>results-at-close</b>: on or off (on).\n• Admins can change the rules, length and theme in <b>Settings</b>; the world owner's choices are saved with the world. <b>RESET TO TAG</b> goes back to the tag's." },
  ];
  /*EVS-GUIDE-END*/
  // the info page: two sections a page when they fit the card, else one (size ~ characters, plus a line per bullet)
  const GUIDE_PAGE_BUDGET = 1600; // SETTINGS + ADD IT (1626) pushed the Ko-fi footer; QUESTIONS + KEEP (1510) fits
  const guideSize = (g) => g.h.length + g.b.length + 60 * (g.b.split("\n").length + 1);
  const guidePages = () => {
    const pages = [];
    for (let i = 0; i < GUIDE.length; i++) {
      if (i + 1 < GUIDE.length && guideSize(GUIDE[i]) + guideSize(GUIDE[i + 1]) <= GUIDE_PAGE_BUDGET) { pages.push([i, i + 1]); i++; }
      else pages.push([i]);
    }
    return pages;
  };

  // ------------------------------------------------------------------------------------------------ small helpers
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const safeKey = (s) => String(s || "x").replace(/[^A-Za-z0-9_-]/g, (c) => "@" + c.charCodeAt(0).toString(16)).slice(0, 60);
  const parseJson = (t, fb) => { try { return t == null || t === "" ? fb : (typeof t === "string" ? JSON.parse(t) : t); } catch (_) { return fb; } };
  const fmtLong = (sec) => { sec = Math.max(0, Math.ceil(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return h + ":" + String(m).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0"); };
  const fmtTime = (sec) => { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };
  const durLabel = (s) => (DURATIONS.find((d) => d.s === s) || { label: s ? s + " s" : "No limit" }).label;
  const cleanText = (t, max) => String(t == null ? "" : t).replace(/[\u0000-\u001f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 160);
  // Text for TextMeshPro on the HUD: no JSON escapes (the graph only strips the quotes), no TMP tags from players.
  const tmpSafe = (t) => "<noparse>" + String(t).replace(/\\/g, "/").replace(/"/g, "”").replace(/<\/?noparse>/gi, "") + "</noparse>";
  const isOn = (v, fb) => { if (v == null || v === "") return fb; return !["off", "false", "0", "no"].includes(String(v).trim().toLowerCase()); };

  function normQuestion(q) {
    if (!q) return null;
    const text = cleanText(q.text != null ? q.text : q.q, 140);
    if (!text) return null;
    let choices = Array.isArray(q.choices) ? q.choices : (Array.isArray(q.answers) ? q.answers : []);
    choices = choices.map((c) => cleanText(c, 40)).filter(Boolean).slice(0, MAX_CHOICES);
    if (choices.length === 1) choices = [];
    return { id: q.id || newId("q"), text, choices };
  }
  const isYesNo = (q) => !q.choices || q.choices.length < 2;
  const choicesOf = (q) => (isYesNo(q) ? ["YES", "NO"] : q.choices);

  // Questions as text: one per line (or ";" between them), answers after "|" with "," between them.
  //   Do you like pizza?; Best map? | Beach, Forest, City
  // "\;" "\|" "\," keep those characters. JSON (an array of strings or {text, choices}) works too.
  function splitEsc(s, sep) {
    const out = []; let cur = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "\\" && i + 1 < s.length && (s[i + 1] === ";" || s[i + 1] === "|" || s[i + 1] === ",")) {
        // an escape for this split is resolved; others are kept for the next split
        cur += sep.includes(s[i + 1]) ? s[i + 1] : ch + s[i + 1]; i++; continue;
      }
      if (sep.includes(ch)) { out.push(cur); cur = ""; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  function parseQuestionText(raw) {
    if (raw == null) return [];
    const s = String(raw).trim();
    if (!s) return [];
    if (s[0] === "[" || s[0] === "{") {
      const j = parseJson(s, null);
      const arr = Array.isArray(j) ? j : (j && Array.isArray(j.questions) ? j.questions : null);
      if (arr) return arr.map((x) => normQuestion(typeof x === "string" ? { text: x } : x)).filter(Boolean);
    }
    return splitEsc(s, ";\n\r").map((line) => {
      const [q, a] = splitEsc(line, "|");
      const unesc = (x) => String(x).replace(/\\([;|,])/g, "$1");
      return normQuestion({ text: unesc(q), choices: a ? splitEsc(a, ",").map(unesc) : [] });
    }).filter(Boolean);
  }
  function parseCsv(text) {
    const rows = []; let row = [], cur = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    row.push(cur); rows.push(row);
    return rows;
  }
  function parseQuestionsUrlBody(text, contentType) {
    const t = (text || "").trim();
    if (!t) return [];
    if (t[0] === "[" || t[0] === "{") return parseQuestionText(t);
    const looksCsv = /csv/i.test(contentType || "") || /^[^\n|;]*,[^\n]*\n/.test(t);
    if (looksCsv) {
      const rows = parseCsv(t).filter((r) => r.some((c) => c.trim()));
      if (rows.length && /^(question|questions|q)$/i.test((rows[0][0] || "").trim())) rows.shift(); // header row
      return rows.map((r) => normQuestion({ text: r[0], choices: r.slice(1) })).filter(Boolean);
    }
    return parseQuestionText(t);
  }
  function exportQuestions(list) {
    const esc = (s) => String(s).replace(/[;|,\\]/g, (c) => "\\" + c).replace(/"/g, "”");
    return list.map((q) => esc(q.text) + (isYesNo(q) ? "" : " | " + q.choices.map(esc).join(", "))).join("; ");
  }

  // ------------------------------------------------------------------------------------------------ the app
  class VotingApp {
    constructor(el, root) {
      this.el = el;
      this.root = root;
      this.scene = BS.Scene.GetInstance();
      this.attr = (n) => (el && el.getAttribute ? el.getAttribute(n) : null);
      this.sent = new Map();        // VS key -> last value sent (only changes are sent)
      this.seenOpen = new Set();    // poll ids this player saw while voting was open (late joiners skip the rest)
      this.objs = {};               // kit objects found by name
      this.local = { skipped: new Set(), dismissed: new Set(), voted: new Map(), pollSeenAt: new Map(), pollLive: new Set(), sa: new Map() };
      this.flow = null;             // survey: this player's own run through the questions in the pop-up
      this.ui = null;               // admin panel
      this.renderQueued = false;
      this.stateReady = false;
      this.worldInfo = null;
      this.saveTimer = null;
      this.lastWorldSave = "";
      this.adminTab = "questions";
      this.pages = { questions: 0, access: 0, voters: 0, history: 0, info: 0 };
      this.editing = null;          // question editor draft
      this.modal = null;
    }

    // ---------- shared state readers
    get pub() { return (this.scene.spaceStateJson && this.scene.spaceStateJson.public) || {}; }
    // A long value is kept in parts: <key> holds the first, <key>_p1, _p2 ... the rest, <key>_n how many there are.
    readBig(key, fb) {
      const n = parseInt(this.pub[key + "_n"], 10);
      if (!(n > 1)) return parseJson(this.pub[key], fb);
      let text = "";
      for (let i = 0; i < n; i++) {
        const part = this.pub[i ? key + "_p" + i : key];
        if (typeof part !== "string") return fb; // still arriving
        text += part;
      }
      return parseJson(text, fb);
    }
    async writeBig(key, value) {
      const text = JSON.stringify(value), parts = [];
      for (let i = 0; i < text.length; i += PART_CHARS) parts.push(text.slice(i, i + PART_CHARS));
      if (!parts.length) parts.push("");
      const old = parseInt(this.pub[key + "_n"], 10) || 1;
      let ok = true;
      for (let i = parts.length - 1; i >= 0; i--) ok = (await this.set(i ? key + "_p" + i : key, parts[i])) && ok;
      if (parts.length > 1) await this.set(key + "_n", String(parts.length)); else if (this.pub[key + "_n"] != null) this.del(key + "_n");
      for (let i = parts.length; i < old; i++) this.del(key + "_p" + i);
      return ok;
    }
    get questions() { return this.readBig("evs_q", null) || this.fallbackQuestions || []; }
    get settings() {
      const s = parseJson(this.pub.evs_set, {}) || {};
      return {
        theme: THEMES.some((t) => t.id === s.theme) ? s.theme : this.defaults.theme,
        dur: Number.isFinite(s.dur) ? s.dur : this.defaults.dur,
        autoResult: typeof s.autoResult === "boolean" ? s.autoResult : this.defaults.autoResult,
        autoEnd: typeof s.autoEnd === "boolean" ? s.autoEnd : this.defaults.autoEnd,
        showChoices: typeof s.showChoices === "boolean" ? s.showChoices : this.defaults.showChoices,
        mode: s.mode === "survey" || s.mode === "live" ? s.mode : this.defaults.mode,
        hours: SURVEY_HOURS.includes(s.hours) ? s.hours : this.defaults.hours,
        resAfter: typeof s.resAfter === "boolean" ? s.resAfter : this.defaults.resAfter,
        resClose: typeof s.resClose === "boolean" ? s.resClose : this.defaults.resClose,
      };
    }
    get surveyMode() { return this.settings.mode === "survey"; }
    get poll() { return parseJson(this.pub.evs_poll, null); }
    get history() { return this.readBig("evs_hist", []) || []; }
    get grants() {
      const g = {};
      for (const [k, v] of Object.entries(this.pub)) {
        if (!k.startsWith("evs_g.")) continue;
        const o = parseJson(v, null);
        if (o && o.u) g[o.u] = o.n || "";
      }
      return g;
    }
    get revoked() {
      const g = {};
      for (const [k, v] of Object.entries(this.pub)) {
        if (!k.startsWith("evs_x.")) continue;
        const o = parseJson(v, null);
        if (o && o.u) g[o.u] = o.n || "";
      }
      return g;
    }
    votesFor(pollId) {
      const out = [];
      if (!pollId) return out;
      const pre = "evs_v." + pollId + ".";
      for (const [k, v] of Object.entries(this.pub)) {
        if (!k.startsWith(pre)) continue;
        const o = parseJson(v, null);
        if (o && Number.isInteger(o.c)) out.push(o);
      }
      return out;
    }
    // ---------- survey (evs_sv: the open survey, with a copy of its questions; evs_s.<survey>.<user>: that person's answers)
    get survey() {
      const sv = parseJson(this.pub.evs_sv, null);
      if (!sv) return null;
      if (!sv.qs) { const qs = this.readBig("evs_svq", null); if (!qs || qs.id !== sv.id) return null; sv.qs = qs.qs; }
      return sv;
    }
    // Clocks differ between devices: a device that saw the survey open counts from then; one that joined later uses
    // the opener's end time as it is.
    clockOffset(sv) {
      if (!sv) return 0;
      const m = this.local.svOffset || (this.local.svOffset = new Map());
      if (!m.has(sv.id)) { const d = Date.now() - sv.startedAt; m.set(sv.id, this.stateReady && Math.abs(d) < 120000 ? d : 0); }
      return m.get(sv.id);
    }
    toOpener(t) { return t - this.clockOffset(this.survey); }
    surveyEnd(sv) { return sv.endsAt + this.clockOffset(sv); }
    surveyOpen(sv) { return !!sv && !sv.closed && Date.now() < this.surveyEnd(sv); }
    surveyLeft(sv) { return sv && !sv.closed ? Math.max(0, (this.surveyEnd(sv) - Date.now()) / 1000) : 0; }
    surveyAnswers(sv) {
      const out = [];
      if (!sv) return out;
      const pre = "evs_s." + sv.id + ".";
      for (const [k, v] of Object.entries(this.pub)) {
        if (!k.startsWith(pre)) continue;
        const o = parseJson(v, null);
        if (o && o.u && o.a && typeof o.a === "object") out.push(o);
      }
      return out;
    }
    // mine: what the room has, plus answers given on this device that haven't come back from the room yet
    myAnswers(sv) {
      const a = {};
      if (!sv || !this.me) return a;
      const row = this.surveyAnswers(sv).find((x) => x.u === this.me.uid);
      if (row) Object.assign(a, row.a);
      for (const [k, c] of this.local.sa) if (k.startsWith(sv.id + ".")) a[k.slice(sv.id.length + 1)] = c;
      return a;
    }
    surveyResults(sv, qid) {
      const q = sv && sv.qs.find((x) => x.id === qid);
      const choices = q ? (q.choices && q.choices.length >= 2 ? q.choices : ["YES", "NO"]) : [];
      const counts = choices.map(() => 0);
      for (const row of this.surveyAnswers(sv)) { const c = row.a[qid]; if (Number.isInteger(c) && c >= 0 && c < counts.length) counts[c]++; }
      const total = counts.reduce((x, y) => x + y, 0);
      return { choices, counts, total, max: Math.max(0, ...counts) };
    }
    // admins always; everyone else once they've answered (Show results after voting) or once it's closed (... when it closes)
    canSeeSurveyResults(sv, qid) {
      if (!sv) return false;
      if (this.amAdmin) return true;
      const s = this.settings;
      if (!this.surveyOpen(sv) && s.resClose) return true;
      const c = this.myAnswers(sv)[qid];
      return s.resAfter && c != null && c >= 0;
    }
    get users() { return Object.values(this.scene.users || {}).filter((u) => u && u.uid); }
    get me() { return this.scene.localUser; }
    isSpaceAdmin(u) { return !!(u && (u.isSpaceAdmin || this.debugAdmin)); }
    // admin-panel="everyone" in the tag: everyone gets the panel and can run votes (default "admins")
    // a space admin can take it away from anyone else in that mode (evs_x.<user>)
    isAdmin(u) {
      if (!u) return false;
      if (this.isSpaceAdmin(u)) return true;
      if (this.panelForAll) return this.revoked[u.uid] == null;
      return this.grants[u.uid] != null;
    }
    get amAdmin() { return this.isAdmin(this.me); }
    get amSpaceAdmin() { return this.isSpaceAdmin(this.me); }

    // ---------- writes
    async set(path, value) {
      // right after joining the room isn't connected yet: wait for it (up to 20 s) instead of losing the write
      for (let tries = 0; ; tries++) {
        try { await this.scene.SpaceStateSet(path, value); return true; }
        catch (e) {
          const code = e && (e.code || e.message);
          if (code === "not_connected" && tries < 20) { await sleep(1000); continue; }
          console.warn(LOG, "write refused", path, code); this.toast("Couldn't save that change (" + ((e && e.code) || "error") + ")");
          return false;
        }
      }
    }
    async del(path) {
      try { await this.scene.SpaceStateDelete(path); } catch (e) { console.warn(LOG, "delete refused", path, e && e.code); }
    }
    setQuestions(list) { list = list.slice(0, MAX_QUESTIONS); this.fallbackQuestions = list; this.writeBig("evs_q", list); this.queueWorldSave(); }
    // only what an admin chose is stored: everything else follows the snippet tag (and its defaults)
    resetSettings() { if (this.amAdmin) { this.set("evs_set", "{}"); this.queueWorldSave(); this.toast("Settings are back to the snippet tag's"); } }
    setSettings(patch) { this.set("evs_set", JSON.stringify(Object.assign({}, parseJson(this.pub.evs_set, {}) || {}, patch))); this.queueWorldSave(); }
    toast(msg) { try { if (this.scene.ShowToast) this.scene.ShowToast(msg, { timeout: 3 }); } catch (_) {} console.log(LOG, msg); }

    // ---------- start
    async start() {
      const theme = (this.attr("theme") || "").trim().toLowerCase();
      const dur = parseInt(this.attr("duration"), 10);
      this.defaults = {
        theme: THEMES.some((t) => t.id === theme) ? theme : "cyan",
        dur: Number.isFinite(dur) && dur >= 0 ? dur : 30,
        // every rule is on unless the snippet tag turns it off: auto-result / auto-end / show-choices="off"
        autoResult: isOn(this.attr("auto-result"), true),
        autoEnd: isOn(this.attr("auto-end"), true),
        showChoices: isOn(this.attr("show-choices"), true),
        // survey mode: mode="survey", survey-length="1|6|12|24" (hours), results-after-vote / results-at-close="on"
        mode: /^survey$/i.test((this.attr("mode") || "").trim()) ? "survey" : "live",
        hours: SURVEY_HOURS.includes(parseInt(this.attr("survey-length"), 10)) ? parseInt(this.attr("survey-length"), 10) : 24,
        resAfter: isOn(this.attr("results-after-vote"), true),
        resClose: isOn(this.attr("results-at-close"), true),
      };
      this.debugAdmin = !!window.EVS_DEV_ALL_ADMINS;
      this.panelForAll = /^(everyone|all|everybody|on|true)$/i.test((this.attr("admin-panel") || "").trim());
      const sc = this.scene;
      sc.On("space-state", (e) => {
        if (e && e.detail && e.detail.full) this.stateReady = true;
        this.queueRender();
      });
      sc.On("user-joined", () => this.queueRender());
      sc.On("user-left", (e) => this.onUserLeft(e && e.detail));
      setInterval(() => this.tick(), 200);
      await this.findKit();
      // give the room's state a moment to arrive before deciding the questions are missing
      for (let i = 0; i < 30 && !this.stateReady; i++) await sleep(100);
      this.startedAt = Date.now();
      this.stateReady = true;
      try { this.worldInfo = BS.PersistFileBridge ? await BS.PersistFileBridge.info(sc) : null; } catch (_) { this.worldInfo = null; }
      await this.ensureQuestions(false);
      this.queueRender();
    }

    async findKit() {
      const names = ["EVS_Btn_Yes", "EVS_Btn_No", "EVS_Btn_Skip", "EVS_Btn_Close", "EVS_Btn_HitRoot", "EVS_AdminMount", "EVS_AdminStand"];
      for (const g of [2, 4, 6]) for (let i = 0; i < g; i++) names.push("EVS_Btn_C" + g + "_" + i);
      for (let tries = 0; tries < 180; tries++) {
        try { await this.scene.WaitForUnityLoaded(); } catch (_) {}
        const mount = await this.scene.Find("EVS_AdminMount").catch(() => null);
        if (mount) break;
        await sleep(1000);
      }
      for (const n of names) {
        try { const o = await this.scene.Find(n); if (o) this.objs[n] = o; } catch (_) {}
      }
      this.buttonNames = names.filter((n) => n.startsWith("EVS_Btn_"));
      this.hookButtons();
      if (!this.objs.EVS_AdminMount) console.warn(LOG, "kit not found: the admin panel and pop-up won't work");
      await sleep(500); // the HUD graphs are listening once the kit has started
      this.sent.clear();
    }

    // The pop-up's buttons sit on pages that are switched off until a vote shows them, and the page may not see an
    // object that has never been on: any button not found yet is looked for again while the pop-up is up.
    clickAction(name) {
      if (name === "EVS_Btn_Yes") return () => this.vote(0);
      if (name === "EVS_Btn_No") return () => this.vote(1);
      if (name === "EVS_Btn_Skip") return () => this.skip();
      if (name === "EVS_Btn_Close") return () => {
        if (this.surveyMode) { this.flow = null; this.queueRender(); return; }
        const p = this.poll; if (p) this.local.dismissed.add(p.id); this.queueRender();
      };
      const m = /^EVS_Btn_C\d_(\d)$/.exec(name);
      return m ? () => this.vote(parseInt(m[1], 10)) : null;
    }
    hookButtons() {
      this.hooked = this.hooked || new Set();
      for (const n of this.buttonNames || []) {
        const o = this.objs[n];
        if (!o || this.hooked.has(n)) continue;
        if (n === "EVS_Btn_HitRoot") { this.hooked.add(n); this.makeHitPanel(o); }
      }
    }
    // The pop-up's buttons are only the look: what the pointer presses is ONE invisible UI Toolkit panel the size of
    // the pop-up, just in front of the buttons, with a transparent button over each 3D one. Why:
    // - the app's laser tries UI panels before 3D colliders, so a 3D button in front of other UI lost its clicks;
    // - one panel per button didn't work on a flat screen (the pointer stayed on the first panel it touched, so the
    //   other answers lit up with it and couldn't be clicked), and the 3D colliders fought the panels for the hover.
    // The 3D buttons have no colliders any more; their hover look and click sound come from this panel.
    // Rects in pop-up units (centre origin, y up), the same numbers EVSBuilder uses.
    hitRects() {
      const r = { EVS_Btn_Yes: [-122, -40, 232, 150], EVS_Btn_No: [122, -40, 232, 150], EVS_Btn_Skip: [180, -164, 120, 36], EVS_Btn_Close: [226, 167, 40, 30] };
      for (let i = 0; i < 2; i++) r["EVS_Btn_C2_" + i] = [0, 2 - 88 * i, 480, 76];
      for (let i = 0; i < 4; i++) r["EVS_Btn_C4_" + i] = [0, 24 - 46 * i, 480, 40];
      for (let i = 0; i < 6; i++) r["EVS_Btn_C6_" + i] = [i % 2 === 0 ? -122 : 122, 20 - 60 * Math.floor(i / 2), 232, 52];
      return r;
    }
    async makeHitPanel(root) {
      if (!BS.UIPanel || this.hitPanel) return;
      this.hitRoot = root;
      try {
        // 1 UI pixel = 1 pop-up unit: 520 x 380 px at 100 px per metre, on an object scaled by 100
        const panel = await root.AddComponent(new BS.UIPanel({ resolution: new BS.Vector2(520, 380), enableHaptics: true }));
        this.hitPanel = panel;
        try { panel.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0)); } catch (_) {}
        this.hitBtns = {};
        for (const [name, [x, y, w, h]] of Object.entries(this.hitRects())) {
          const fn = this.clickAction(name);
          if (!fn) continue;
          const b = new BS.UIKitButton(panel, null);
          b.text = ""; b.variant = "ghost"; b.size = "sm";
          b.SetStyles({ position: "absolute", left: (x - w / 2 + 260) + "px", top: (190 - (y + h / 2)) + "px", width: w + "px", height: h + "px",
            backgroundColor: "rgba(0,0,0,0)", borderTopWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px", borderRightWidth: "0px",
            marginLeft: "0px", marginTop: "0px", marginRight: "0px", marginBottom: "0px", paddingLeft: "0px", paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px",
            minWidth: "0px", minHeight: "0px", display: "none" });
          b.OnClick(() => {
            this.vs("evs.tap", String(++this.taps));
            console.log(LOG, "click sent", name, this.taps); // a press with no click sound: this line says whether the page sent it
            try { fn(); } catch (e) { console.error(LOG, e); }
          });
          try {
            b.OnMouseEnter(() => this.hover(name, true));
            b.OnMouseLeave(() => this.hover(name, false));
          } catch (_) {}
          this.hitBtns[name] = { b, on: null };
        }
      } catch (e) { console.warn(LOG, "hit panel", e); }
      this.hitsOn(this.hitState || null);
    }
    hover(name, on) {
      if (on) { if (this.hovered && this.hovered !== name) this.vs("evs.hv." + this.hovered, false); this.hovered = name; }
      else if (this.hovered === name) this.hovered = null;
      this.vs("evs.hv." + name, on);
    }
    // only the buttons that show are live: a hidden one would still catch the pointer
    hitsOn(st) {
      this.hitState = st;
      this.taps = this.taps || 0;
      // never switch the panel's object off: that throws away the buttons built in it (the popup graph shrinks it instead)
      const g = st && !st.yn ? (st.n <= 2 ? 2 : st.n <= 4 ? 4 : 6) : 0;
      for (const [n, rec] of Object.entries(this.hitBtns || {})) {
        let on = false;
        if (st) {
          if (n === "EVS_Btn_Yes" || n === "EVS_Btn_No") on = st.page === "vote" && st.yn;
          else if (n === "EVS_Btn_Skip") on = st.page === "vote" && st.admin;
          else if (n === "EVS_Btn_Close") on = st.page === "res" || !!st.close;
          else { const m = /^EVS_Btn_C(\d)_(\d)$/.exec(n); on = st.page === "vote" && !st.yn && m && +m[1] === g && +m[2] < st.n; }
        }
        if (rec.on === on) continue;
        rec.on = on;
        try { rec.b.SetStyles({ display: on ? "flex" : "none" }); } catch (_) {}
        if (!on) this.hover(n, false);
      }
    }
    async refindButtons() {
      if (this.refinding || !this.buttonNames || Date.now() - (this.lastRefind || 0) < 1000) return;
      if (this.buttonNames.every((n) => this.objs[n])) return;
      this.refinding = true; this.lastRefind = Date.now();
      try {
        for (const n of this.buttonNames) {
          if (this.objs[n]) continue;
          try { const o = await this.scene.Find(n); if (o) this.objs[n] = o; } catch (_) {}
        }
        this.hookButtons();
      } finally { this.refinding = false; }
    }

    // Questions come from (first that has any): the room's state, the world file, questions-url, questions="", samples.
    async ensureQuestions(force) {
      if (!force && this.readBig("evs_q", null)) return;
      let list = [], from = "";
      if (!force) {
        const saved = await this.loadWorldFile();
        if (saved && Array.isArray(saved.questions) && saved.questions.length) {
          list = saved.questions.map(normQuestion).filter(Boolean); from = "world file";
          if (saved.settings && !this.pub.evs_set && this.amAdmin) this.set("evs_set", JSON.stringify(saved.settings));
        }
      }
      const url = (this.attr("questions-url") || "").trim();
      if (!list.length && url) {
        try {
          const r = await fetch(url, { cache: "no-store" });
          if (r.ok) { list = parseQuestionsUrlBody(await r.text(), r.headers.get("content-type")); from = "questions-url"; }
          else console.warn(LOG, "questions-url answered", r.status);
        } catch (e) { console.warn(LOG, "questions-url failed", e); }
      }
      if (!list.length) { list = parseQuestionText(this.attr("questions")); if (list.length) from = "questions attribute"; }
      if (!list.length && !force) { list = SAMPLE_QUESTIONS.map(normQuestion); from = "samples"; }
      if (force && !list.length) { this.toast("The snippet tag has no questions or questions-url"); return; }
      this.fallbackQuestions = list;
      if (this.amAdmin && (force || !this.readBig("evs_q", null))) {
        if (force) { const live = this.liveQuestionId(); const keep = this.questions.find((q) => q.id === live); if (keep && !list.some((q) => q.text === keep.text)) list.unshift(keep); }
        this.writeBig("evs_q", list.slice(0, MAX_QUESTIONS));
        if (force) this.toast("Loaded " + list.length + " questions from the " + from);
      }
      console.log(LOG, "questions from", from, list.length);
    }

    async loadWorldFile() {
      try {
        if (!BS.PersistFileBridge || !this.worldInfo || !this.worldInfo.url) return null;
        const text = await BS.PersistFileBridge.get(this.scene, WORLD_FILE);
        return parseJson(text, null);
      } catch (_) { return null; }
    }
    get canSaveWorld() { return !!(this.worldInfo && this.worldInfo.canWrite); }
    queueWorldSave() {
      if (!this.canSaveWorld) return;
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(async () => {
        const data = JSON.stringify({ v: 1, questions: this.questions, settings: parseJson(this.pub.evs_set, {}) || {} });
        if (data === this.lastWorldSave) return;
        try { await BS.PersistFileBridge.set(this.scene, WORLD_FILE, data); this.lastWorldSave = data; this.savedAt = Date.now(); this.queueRender(); }
        catch (e) { console.warn(LOG, "world file save failed", e); this.toast("Couldn't save the questions to the world: " + (e && e.message)); }
      }, 2500);
    }

    onUserLeft(u) {
      // admin access ends when that person leaves (whoever sees it first tidies up; deleting twice is harmless)
      if (u && u.uid && this.grants[u.uid] != null && this.users.length) this.del("evs_g." + safeKey(u.uid));
      this.queueRender();
    }

    // ---------- poll timing
    pollTiming(p) {
      if (!p) return { timed: false, left: Infinity, expired: false, frac: 1 };
      const now = Date.now();
      if (p.ended) return { timed: !!p.dur, left: 0, expired: true, frac: 0 };
      if (!p.dur) return { timed: false, left: Infinity, expired: false, frac: 1 };
      // a vote seen starting live counts from when we saw it (clocks differ between devices); late joiners use endsAt.
      // A vote that arrived live always counts from then: a device whose clock ran 35 s or more ahead of the admin's
      // saw every vote as already over, so its pop-up never showed (a player on a flat-screen PC, 2026-12-18).
      const seen = this.local.pollSeenAt.get(p.id);
      let end = p.endsAt;
      if (seen && this.local.pollLive.has(p.id) && Math.abs(seen - p.startedAt) >= 5000) end = seen + p.dur * 1000;
      else if (seen && Math.abs(now - p.startedAt) < 5000 + p.dur * 1000) end = Math.min(p.endsAt + 1500, seen + p.dur * 1000);
      const left = (end - now) / 1000;
      return { timed: true, left: Math.max(0, left), expired: left <= 0, frac: clamp(left / p.dur, 0, 1) };
    }
    liveQuestionId() { const p = this.poll; return p && p.phase !== "closed" ? p.qid : null; }
    results(p) {
      const choices = p ? (p.choices && p.choices.length >= 2 ? p.choices : ["YES", "NO"]) : [];
      const counts = choices.map(() => 0);
      const votes = p ? this.votesFor(p.id) : [];
      for (const v of votes) if (v.c >= 0 && v.c < counts.length) counts[v.c]++;
      const total = counts.reduce((a, b) => a + b, 0);
      const max = Math.max(0, ...counts);
      return { choices, counts, total, max, votes };
    }
    doneCount(p) {
      if (!p) return { done: 0, here: this.users.length };
      const here = new Set(this.users.map((u) => u.uid));
      const done = this.votesFor(p.id).filter((v) => here.has(v.u)).length;
      return { done, here: here.size };
    }

    // ---------- voting (any player)
    vote(choice) {
      if (this.surveyMode) return this.flowVote(choice);
      const p = this.poll, me = this.me;
      if (!p || !me || p.phase !== "vote") return;
      if (this.pollTiming(p).expired) return;
      if (this.myVote(p) != null) return; // one vote per question
      const n = (p.choices && p.choices.length >= 2) ? p.choices.length : 2;
      if (choice < 0 || choice >= n) return;
      this.local.voted.set(p.id, choice);
      this.set("evs_v." + p.id + "." + safeKey(me.uid), JSON.stringify({ c: choice, u: me.uid, n: me.name || "" }));
      this.queueRender();
    }
    skip() {
      if (this.surveyMode) return this.flowSkip();
      const p = this.poll, me = this.me;
      if (!p || !me || !this.amAdmin || this.myVote(p) != null) return;
      this.local.skipped.add(p.id);
      this.local.voted.set(p.id, -1);
      this.set("evs_v." + p.id + "." + safeKey(me.uid), JSON.stringify({ c: -1, u: me.uid, n: me.name || "" }));
      this.queueRender();
    }
    myVote(p) {
      if (!p) return null;
      if (this.local.voted.has(p.id)) return this.local.voted.get(p.id);
      const v = this.votesFor(p.id).find((x) => this.me && x.u === this.me.uid);
      return v ? v.c : null;
    }

    // ---------- admin actions
    async askQuestion(q, seq) {
      if (!this.amAdmin || !q) return;
      const prev = this.poll;
      if (prev) this.pushHistory(prev);
      const s = this.settings, now = Date.now();
      const poll = {
        id: newId("p"), qid: q.id, q: q.text, choices: isYesNo(q) ? [] : q.choices.slice(),
        dur: s.dur, startedAt: now, endsAt: s.dur ? now + s.dur * 1000 : 0, ended: false, phase: "vote",
        num: this.questions.findIndex((x) => x.id === q.id) + 1, of: this.questions.length, seq: !!seq,
      };
      this.set("evs_poll", JSON.stringify(poll));
      this.purgeVotes(poll.id);
    }
    // where START NEXT goes: the question after the one asked last (the live or last poll, or else the newest
    // history entry, so clearing the poll still remembers how far the list got). atEnd: every question has been asked.
    nextInfo() {
      const list = this.questions, p = this.poll;
      const last = p ? { qid: p.qid, q: p.q } : (this.history[0] || null);
      let at = last ? list.findIndex((q) => q.id === last.qid) : -1;
      if (last && at < 0) at = list.findIndex((q) => q.text === last.q);
      const atEnd = list.length > 0 && at === list.length - 1;
      return { list, i: atEnd ? 0 : at + 1, atEnd };
    }
    askNext(confirmRestart) {
      const n = this.nextInfo();
      if (!n.list.length) return this.toast("Add a question first");
      // after the last question, START NEXT (now RESTART ALL) asks before going round again from the first
      if (n.atEnd) {
        const restart = () => this.askQuestion(n.list[0], true);
        return confirmRestart ? confirmRestart(restart) : restart();
      }
      this.askQuestion(n.list[Math.min(n.i, n.list.length - 1)], true);
    }
    patchPoll(patch) { const p = this.poll; if (p) this.set("evs_poll", JSON.stringify(Object.assign({}, p, patch))); }
    endVote() { const p = this.poll; if (p && p.phase === "vote" && !p.ended) this.patchPoll({ ended: true, endsAt: Date.now() }); }
    showResult() { const p = this.poll; if (p && p.phase !== "closed") this.patchPoll({ phase: "result", ended: true, endsAt: Math.min(p.endsAt || Date.now(), Date.now()) }); }
    closePoll() { const p = this.poll; if (p && p.phase !== "closed") { this.pushHistory(p); this.patchPoll({ phase: "closed", ended: true }); } }
    pushHistory(p) {
      if (!p || !p.id) return;
      const h = this.history;
      if (h.some((x) => x.id === p.id)) return;
      const r = this.results(p);
      h.unshift({ id: p.id, qid: p.qid, q: p.q, choices: r.choices, counts: r.counts, total: r.total, at: Date.now() });
      this.writeBig("evs_hist", h.slice(0, HIST_MAX));
    }
    // Votes are one key each (evs_v.<poll>.<user>); a prefix delete is refused, so old polls' votes go one by one and
    // the room's state doesn't keep growing through an event.
    purgeVotes(keepId) {
      const keep = keepId ? "evs_v." + keepId + "." : null;
      for (const k of Object.keys(this.pub)) if (k.startsWith("evs_v.") && !(keep && k.startsWith(keep))) this.del(k);
    }
    // CLEAR HISTORY: the results list, and with it the last closed vote (its "Last vote" line, its stored votes, and
    // START NEXT begins at the first question again)
    clearHistory() {
      this.writeBig("evs_hist", []);
      const p = this.poll;
      if (p && p.phase === "closed") { this.del("evs_poll"); this.purgeVotes(null); }
    }
    grant(u, on) {
      if (!this.amSpaceAdmin || !u) return;
      if (on) this.set("evs_g." + safeKey(u.uid), JSON.stringify({ u: u.uid, n: u.name || "" }));
      else this.del("evs_g." + safeKey(u.uid));
    }
    // admin-panel="everyone": take the panel away from someone, or give it back
    revoke(u, on) {
      if (!this.amSpaceAdmin || !u || this.isSpaceAdmin(u)) return;
      if (on) this.set("evs_x." + safeKey(u.uid), JSON.stringify({ u: u.uid, n: u.name || "" }));
      else this.del("evs_x." + safeKey(u.uid));
    }
    moveQuestion(id, dir) {
      const list = this.questions.slice(), i = list.findIndex((q) => q.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      this.setQuestions(list);
    }
    deleteQuestion(id) {
      if (id === this.liveQuestionId()) return this.toast("That question is being asked right now");
      this.setQuestions(this.questions.filter((q) => q.id !== id));
    }
    clearQuestions() {
      const live = this.liveQuestionId();
      this.setQuestions(this.questions.filter((q) => q.id === live));
    }

    // ---------- survey actions
    setMode(mode) {
      if (!this.amAdmin || mode === this.settings.mode) return;
      const p = this.poll;
      if (p && p.phase !== "closed") return this.toast("Close the vote first");
      if (this.surveyOpen(this.survey)) return this.toast("Close the survey first");
      this.setSettings({ mode });
      return true;
    }
    openSurvey() {
      if (!this.amAdmin) return;
      const list = this.questions;
      if (!list.length) return this.toast("Add a question first");
      const old = this.survey;
      if (old && !old.closed) this.closeSurvey();
      const now = Date.now(), hours = this.settings.hours;
      const sv = { id: newId("s"), startedAt: now, endsAt: now + hours * 3600000, hours, closed: false,
        qs: list.map((q) => ({ id: q.id, q: q.text, choices: isYesNo(q) ? [] : q.choices.slice() })) };
      for (const k of Object.keys(this.pub)) if (k.startsWith("evs_s.")) this.del(k); // the last survey's answers
      this.flow = null;
      const { qs, ...meta } = sv;
      this.writeBig("evs_svq", { id: sv.id, qs }).then(() => this.set("evs_sv", JSON.stringify(meta)));
    }
    // CLOSE SURVEY, or the countdown reaching 0 (whichever admin client sees it first; closing twice is harmless)
    // CLOSE SURVEY (admins), or the countdown reaching 0 (anyone here: an admin's client at once, everyone else's after a
    // few seconds, so it closes and its results reach HISTORY with no admin in the room; doing it twice is harmless)
    closeSurvey(auto) {
      const sv = this.survey;
      if (!sv || sv.closed) return;
      if (auto ? Date.now() < this.surveyEnd(sv) : !this.amAdmin) return;
      this.pushSurveyHistory(sv);
      const { qs, ...meta } = sv;
      if (!this.readBig("evs_svq", null)) meta.qs = qs; // a survey opened before the questions had their own value
      this.set("evs_sv", JSON.stringify(Object.assign(meta, { closed: true, endsAt: Math.min(sv.endsAt, this.toOpener(Date.now())) })));
    }
    pushSurveyHistory(sv) {
      const h = this.history, at = Date.now();
      for (const q of sv.qs) {
        const id = sv.id + "." + q.id;
        if (h.some((x) => x.id === id)) continue;
        const r = this.surveyResults(sv, q.id);
        h.unshift({ id, qid: q.id, q: q.q, choices: r.choices, counts: r.counts, total: r.total, at });
      }
      this.writeBig("evs_hist", h.slice(0, Math.max(HIST_MAX, sv.qs.length)));
    }
    // the pop-up, for this player only: START ALL (every question not answered yet), ANSWER (one), RESULTS (one)
    startAll() {
      const sv = this.survey;
      if (!this.surveyOpen(sv)) return this.toast("The survey isn't open");
      const mine = this.myAnswers(sv);
      const left = sv.qs.filter((q) => mine[q.id] == null).map((q) => q.id);
      if (!left.length) return this.toast("You've answered every question");
      this.flow = { svid: sv.id, queue: left, i: 0, stage: "vote", at: Date.now() };
      this.queueRender();
    }
    answerOne(qid) {
      const sv = this.survey;
      if (!this.surveyOpen(sv)) return this.toast("The survey isn't open");
      if (this.myAnswers(sv)[qid] != null) return this.toast("You've answered that one");
      this.flow = { svid: sv.id, queue: [qid], i: 0, stage: "vote", at: Date.now() };
      this.queueRender();
    }
    showSurveyResult(qid) {
      const sv = this.survey;
      if (!this.canSeeSurveyResults(sv, qid)) return;
      this.flow = { svid: sv.id, queue: [qid], i: 0, stage: "res", at: Date.now() };
      this.queueRender();
    }
    flowQuestion() {
      const sv = this.survey, f = this.flow;
      if (!sv || !f || f.svid !== sv.id || f.i >= f.queue.length) return null;
      return sv.qs.find((q) => q.id === f.queue[f.i]) || null;
    }
    flowVote(choice) {
      const sv = this.survey, f = this.flow, q = this.flowQuestion(), me = this.me;
      if (!q || !me || f.stage !== "vote" || !this.surveyOpen(sv)) return;
      const n = q.choices && q.choices.length >= 2 ? q.choices.length : 2;
      if (choice < -1 || choice >= n) return;
      const mine = this.myAnswers(sv);
      if (mine[q.id] != null) return; // one answer per question
      mine[q.id] = choice;
      this.local.sa.set(sv.id + "." + q.id, choice);
      // not saved (the room refused it): the answer is taken back so it can be given again
      this.set("evs_s." + sv.id + "." + safeKey(me.uid), JSON.stringify({ u: me.uid, n: me.name || "", a: mine })).then((ok) => {
        if (ok) return;
        this.local.sa.delete(sv.id + "." + q.id);
        if (this.flow === f && f.queue[f.i] === q.id) { f.stage = "vote"; f.at = Date.now(); }
        this.toast("Your answer wasn't saved. Please answer again.");
        this.queueRender();
      });
      f.stage = "after"; f.at = Date.now();
      this.queueRender();
    }
    flowSkip() { this.flowVote(-1); } // in a survey anyone can skip a question
    // after an answer: "Vote received" for a moment (or the results, if this player may see them), then the next one
    flowTick() {
      const f = this.flow, sv = this.survey;
      if (!f) return;
      if (!sv || f.svid !== sv.id) { this.flow = null; return; }
      if (f.stage === "done") { if (Date.now() - f.at >= THANKS_MS) this.flow = null; return; }
      if (f.stage !== "after") return;
      const q = this.flowQuestion();
      const showRes = q && this.canSeeSurveyResults(sv, q.id) && this.myAnswers(sv)[q.id] >= 0;
      const last = f.i >= f.queue.length - 1;
      if (Date.now() - f.at < (showRes ? 4000 : 1500)) return;
      if (last) {
        // every question answered: a thank-you for a few seconds
        const mine = this.myAnswers(sv);
        if (sv.qs.every((x) => mine[x.id] != null)) { f.stage = "done"; f.at = Date.now(); } else this.flow = null;
        return;
      }
      f.i++; f.stage = "vote"; f.at = Date.now();
      const mine = this.myAnswers(sv);
      while (f.i < f.queue.length && mine[f.queue[f.i]] != null) f.i++; // answered somewhere else meanwhile
      if (f.i >= f.queue.length || !this.surveyOpen(sv)) this.flow = null;
    }
    autoCloseSurvey(sv) {
      if (!sv || sv.closed || this.surveyClosing || Date.now() < this.surveyEnd(sv)) return;
      if (this.closeWait == null) this.closeWait = 2000 + Math.random() * 6000;
      if (!this.amAdmin && Date.now() - this.surveyEnd(sv) < this.closeWait) return;
      this.surveyClosing = true;
      setTimeout(() => { this.surveyClosing = false; }, 5000);
      this.closeSurvey(true);
    }
    surveyTick() {
      const sv = this.survey;
      this.flowTick();
      this.surveyNotices(sv);
      this.renderHud();
      if (this.ui) this.renderLive();
    }
    surveyNotices(sv) {
      if (!sv || !this.me) return;
      const seen = this.local.notices || (this.local.notices = new Set());
      // a soft chime and a note when there are questions waiting for you (once per survey)
      if (this.surveyOpen(sv) && !this.flow && !seen.has("w." + sv.id) && Date.now() - (this.startedAt || 0) > 4000) {
        seen.add("w." + sv.id);
        const mine = this.myAnswers(sv), left = sv.qs.filter((q) => mine[q.id] == null).length;
        if (left) {
          this.toast(left + (left === 1 ? " survey question is" : " survey questions are") + " waiting for you: press START ALL on the stand");
          this.vs("evs.chime", "w." + sv.id);
        }
      }
      // admins: the results only last as long as the room's state (24 hours), so export them
      if (!this.surveyOpen(sv) && this.amAdmin && !seen.has("x." + sv.id)) {
        seen.add("x." + sv.id);
        if (Date.now() - this.surveyEnd(sv) < 60000) this.toast("The survey has closed. Export the results from HISTORY: the room keeps them for 24 hours.");
      }
    }

    // auto end: everyone here has voted (or skipped)
    autoRules() {
      const p = this.poll;
      if (!p || p.phase !== "vote" || p.ended || !this.amAdmin) return;
      if (!this.settings.autoEnd) return;
      const { done, here } = this.doneCount(p);
      if (here > 0 && done >= here && !this.autoEnding) {
        this.autoEnding = true;
        setTimeout(() => { this.autoEnding = false; }, 3000);
        this.endVote();
      }
    }

    // ---------- render loop
    queueRender() {
      if (this.renderQueued) return;
      this.renderQueued = true;
      setTimeout(() => { this.renderQueued = false; try { this.render(); } catch (e) { console.error(LOG, e); } }, 30);
    }
    tick() {
      // a survey that ran out is closed whichever mode the panel is in now (its results go to HISTORY)
      if (this.stateReady) this.autoCloseSurvey(this.survey);
      if (this.surveyMode) { if (this.stateReady) this.surveyTick(); return; }
      const p = this.poll;
      if (p && !this.local.pollSeenAt.has(p.id) && this.stateReady) {
        this.local.pollSeenAt.set(p.id, Date.now() - Math.max(0, Math.min(Date.now() - p.startedAt, 1500)));
        // a poll that turns up a while after this player's room state arrived was asked while they were here: it is
        // timed from when it arrived, whatever this device's clock says (late joiners get the opener's end time)
        if (p.phase === "vote" && !p.ended && this.startedAt && Date.now() - this.startedAt > 2500) this.local.pollLive.add(p.id);
      }
      if (p && p.phase !== "closed") { this.renderHud(); if (this.ui) this.renderLive(); }
      this.autoCloseLast(p);
    }
    // the last question's results close by themselves 30 s after they show (timed on this device, by whichever admin
    // client gets there first; closing twice is harmless)
    autoCloseLast(p) {
      if (!p || p.phase === "closed" || !p.seq || !this.amAdmin || !this.nextInfo().atEnd) return; // asked with START NEXT
      const showing = p.phase === "result" || (this.pollTiming(p).expired && this.settings.autoResult);
      if (!showing) return;
      const seen = this.local.resultsSeenAt || (this.local.resultsSeenAt = new Map());
      if (!seen.has(p.id)) seen.set(p.id, Date.now());
      if (Date.now() - seen.get(p.id) >= LAST_CLOSE_MS) this.closePoll();
    }
    render() {
      if (!this.stateReady) return;
      this.autoRules();
      this.renderHud();
      this.renderAdmin();
    }

    // ---------- HUD (pop-up) — every value goes to the graphs, only when it changes
    vs(key, value) {
      if (this.sent.get(key) === value) return;
      this.sent.set(key, value);
      try { this.scene.SendToVisualScripting(key, value); } catch (e) { console.warn(LOG, "SendToVisualScripting", e); }
    }
    vsText(key, text) { this.vs(key, tmpSafe(text)); }
    renderHud() {
      const p = this.poll, s = this.settings;
      const theme = THEMES.find((t) => t.id === s.theme) || THEMES[0];
      this.vs("evs.accent", theme.hex);
      this.vs("evs.edge", shadeHex(theme.hex, 0.7) + "99"); // admin panel border: the theme, a little darker
      this.vs("evs.park", !!this.amAdmin || s.mode === "survey"); // VR: at the stand the pop-up waits beside the panel, not over it
      if (s.mode === "survey") return this.renderSurveyHud();
      let visible = !!p && p.phase !== "closed" && !this.local.dismissed.has(p.id);
      const t = visible ? this.pollTiming(p) : null;
      const mine = visible ? this.myVote(p) : null;
      const showRes = visible && (p.phase === "result" || (t.expired && s.autoResult));
      if (visible) {
        // someone who didn't see this vote open in this visit (joined or rejoined while its results or "time's up"
        // were showing) doesn't get that pop-up, even if they voted on an earlier visit: theirs starts with the next
        // question. A vote still open pops up as usual, with the time left.
        const over = showRes || t.expired || !!p.ended;
        if (!over) this.seenOpen.add(p.id);
        else if (!this.seenOpen.has(p.id)) visible = false;
      }
      if (!visible) { this.vs("evs.show", false); this.hitsOn(null); return; }
      const r = this.results(p);
      const yn = !(p.choices && p.choices.length >= 2);
      const { done, here } = this.doneCount(p);

      let page = "vote";
      if (showRes) page = "res";
      else if (mine != null || t.expired) page = "wait";
      this.vsText("evs.title", p.num ? "QUESTION " + p.num + (p.of ? " OF " + p.of : "") : "VOTE");
      this.vsText("evs.q", p.q);
      this.vs("evs.timeron", t.timed && page !== "res");
      this.vsText("evs.timer", t.timed ? (t.expired ? "0:00" : fmtTime(t.left)) : "");
      this.vs("evs.timerfill", Math.round(t.frac * 200) / 200);
      this.vsText("evs.count", showRes ? r.total + (r.total === 1 ? " vote" : " votes") : done + " of " + here + " voted");
      this.vs("evs.skip", page === "vote" && this.amAdmin);
      this.vs("evs.close", page === "res");

      // answers
      if (!yn) {
        const n = p.choices.length, g = n <= 2 ? 2 : n <= 4 ? 4 : 6;
        for (const gg of [2, 4, 6]) this.vs("evs.cg." + gg, gg === g);
        for (let i = 0; i < g; i++) {
          this.vs("evs.c" + g + "." + i + ".on", i < n);
          if (i < n) this.vsText("evs.c" + g + "." + i + ".t", p.choices[i]);
        }
      }
      // waiting
      if (page === "wait") {
        let t1 = "VOTE RECEIVED", ok = true;
        if (mine === -1) { t1 = "YOU SKIPPED THIS ONE"; ok = false; }
        else if (mine == null) { t1 = p.ended && (!p.dur || p.endsAt < p.startedAt + p.dur * 1000 - 500) ? "VOTING CLOSED" : "TIME'S UP"; ok = false; }
        else t1 = "VOTE RECEIVED  •  " + (r.choices[mine] || "").toUpperCase();
        this.vsText("evs.wait.t1", t1);
        this.vsText("evs.wait.t2", "Waiting for results...");
        this.vs("evs.wait.ok", ok);
      }
      // results: values first, then the page (the bars grow from zero when their page turns on)
      if (page === "res") {
        const group = yn ? "yn" : String(clamp(r.choices.length, 2, 6));
        for (const gg of ["yn", "2", "3", "4", "5", "6"]) this.vs("evs.rg." + gg, gg === group);
        for (let i = 0; i < r.choices.length; i++) {
          const k = "evs.r" + group + "." + i;
          const frac = r.total ? r.counts[i] / r.total : 0;
          // bar height: share of the top answer's votes (the winner fills the chart); the label gives the real share
          this.vs(k + ".f", r.max ? Math.round(r.counts[i] / r.max * 1000) / 1000 : 0);
          this.vsText(k + ".t", yn ? r.choices[i] : r.choices[i]);
          this.vsText(k + ".v", Math.round(frac * 100) + "%  (" + r.counts[i] + ")");
          this.vs(k + ".w", r.total > 0 && r.counts[i] === r.max);
        }
      }
      this.vs("evs.pg.yn", page === "vote" && yn);
      this.vs("evs.pg.cu", page === "vote" && !yn);
      this.vs("evs.pg.wait", page === "wait");
      this.vs("evs.pg.res", page === "res");
      this.vs("evs.show", true);
      // chime once for each new vote, also when it replaces one still on screen (the pop-up never hid in between)
      if (this.chimed !== p.id) { this.chimed = p.id; this.vs("evs.chime", p.id); }
      this.hitsOn({ page, yn, admin: this.amAdmin, n: yn ? 2 : p.choices.length });
      this.refindButtons();
    }

    // the survey pop-up: this player's own run through the questions (no timer per question)
    renderSurveyHud() {
      const sv = this.survey, f = this.flow, q = this.flowQuestion();
      if (!q) { this.vs("evs.show", false); this.hitsOn(null); return; }
      const open = this.surveyOpen(sv);
      const yn = !(q.choices && q.choices.length >= 2);
      const mine = this.myAnswers(sv)[q.id];
      const r = this.surveyResults(sv, q.id);
      let page = "vote";
      if (f.stage === "res") page = "res";
      else if (mine != null || !open) page = mine != null && mine >= 0 && this.canSeeSurveyResults(sv, q.id) ? "res" : "wait";
      const num = sv.qs.findIndex((x) => x.id === q.id) + 1;
      this.vsText("evs.title", "QUESTION " + num + " OF " + sv.qs.length);
      this.vsText("evs.q", f.stage === "done" ? "" : q.q); // the thank-you page has no question on it
      this.vs("evs.timeron", false);
      this.vsText("evs.timer", "");
      this.vs("evs.timerfill", 1);
      this.vsText("evs.count", page === "res" ? r.total + (r.total === 1 ? " vote" : " votes") : open ? "Survey closes in " + fmtLong(this.surveyLeft(sv)) : "Survey closed");
      this.vs("evs.skip", page === "vote");
      this.vs("evs.close", true);
      if (!yn) {
        const n = q.choices.length, g = n <= 2 ? 2 : n <= 4 ? 4 : 6;
        for (const gg of [2, 4, 6]) this.vs("evs.cg." + gg, gg === g);
        for (let i = 0; i < g; i++) {
          this.vs("evs.c" + g + "." + i + ".on", i < n);
          if (i < n) this.vsText("evs.c" + g + "." + i + ".t", q.choices[i]);
        }
      }
      if (f.stage === "done") page = "wait";
      if (f.stage === "done") {
        this.vsText("evs.title", "ALL DONE");
        this.vsText("evs.count", "");
        this.vsText("evs.wait.t1", "THANK YOU!  •  ALL " + sv.qs.length + " ANSWERED");
        this.vsText("evs.wait.t2", this.settings.resAfter ? "Press RESULTS on the stand to see the votes" : this.settings.resClose ? "Results show when the survey closes" : "Your answers are in");
        this.vs("evs.wait.ok", true);
      } else if (page === "wait") {
        const more = f.i < f.queue.length - 1;
        let t1 = "VOTE RECEIVED  •  " + (r.choices[mine] || "").toUpperCase(), ok = true;
        if (mine === -1) { t1 = "YOU SKIPPED THIS ONE"; ok = false; }
        else if (mine == null) { t1 = "SURVEY CLOSED"; ok = false; }
        this.vsText("evs.wait.t1", t1);
        this.vsText("evs.wait.t2", more ? "Next question..." : this.settings.resClose ? "Results show when the survey closes" : "Thanks for answering!");
        this.vs("evs.wait.ok", ok);
      }
      if (page === "res") {
        const group = yn ? "yn" : String(clamp(r.choices.length, 2, 6));
        for (const gg of ["yn", "2", "3", "4", "5", "6"]) this.vs("evs.rg." + gg, gg === group);
        for (let i = 0; i < r.choices.length; i++) {
          const k = "evs.r" + group + "." + i;
          this.vs(k + ".f", r.max ? Math.round(r.counts[i] / r.max * 1000) / 1000 : 0);
          this.vsText(k + ".t", r.choices[i]);
          this.vsText(k + ".v", Math.round((r.total ? r.counts[i] / r.total : 0) * 100) + "%  (" + r.counts[i] + ")");
          this.vs(k + ".w", r.total > 0 && r.counts[i] === r.max);
        }
      }
      this.vs("evs.pg.yn", page === "vote" && yn);
      this.vs("evs.pg.cu", page === "vote" && !yn);
      this.vs("evs.pg.wait", page === "wait");
      this.vs("evs.pg.res", page === "res");
      this.vs("evs.show", true);
      const ck = sv.id + "." + q.id + "." + (f.stage === "res" ? "r" : "v");
      if (this.chimed !== ck) { this.chimed = ck; this.vs("evs.chime", ck); }
      this.hitsOn({ page, yn, admin: true, n: yn ? 2 : q.choices.length, close: true });
      this.refindButtons();
    }

    // ---------- admin panel
    // admins get the whole panel; in survey mode everyone else gets the stand too, with the questions and info only
    get panelRole() { return this.amAdmin ? "admin" : this.surveyMode ? "player" : null; }
    renderAdmin() {
      const role = this.panelRole, show = !!role;
      if (this.ui && this.ui.role !== role) { const o = this.ui.obj; this.ui = null; try { o.Destroy(); } catch (_) {} }
      if (this.objs.EVS_AdminStand) this.setActive(this.objs.EVS_AdminStand, show);
      // Switching a UI panel's object off throws away everything built in it, so a panel that goes away (the stand is
      // switched off when admin access ends) is destroyed, and built again if access comes back.
      if (!show) { if (this.ui) { const o = this.ui.obj; this.ui = null; try { o.Destroy(); } catch (_) {} } return; }
      if (!this.ui) { this.buildAdmin(); return; }
      this.paintAdmin();
    }
    setActive(obj, on) { if (!obj || obj.__evsActive === on) return; obj.__evsActive = on; try { obj.SetActive(on); } catch (_) {} }

    async buildAdmin() {
      if (this.building || !this.objs.EVS_AdminMount) return;
      this.building = true;
      try {
        const role = this.panelRole;
        const ui = role ? await new AdminPanel(this, role).build(this.objs.EVS_AdminMount) : null;
        if (ui && this.panelRole === ui.role) this.ui = ui; else if (ui) try { ui.obj.Destroy(); } catch (_) {} // access changed while it was building
      }
      catch (e) { console.error(LOG, "admin panel", e); }
      this.building = false;
      this.queueRender();
    }
    paintAdmin() { if (this.ui) this.ui.paint(); }
    renderLive() { if (this.ui) this.ui.paintLive(); }
    copyToClipboard(text) { this.sent.delete("evs.copy"); this.vs("evs.copy", String(text)); this.toast("Copied to your clipboard"); }
  }

  // ================================================================================================ admin panel (UI Kit)
  const W = 1100, H = 700; // admin panel size in UI pixels (100 px per metre, shown at 0.1 scale: 1.1 x 0.7 m)
  class AdminPanel {
    constructor(app, role) { this.app = app; this.role = role || "admin"; this.c = new Map(); }
    get isPlayer() { return this.role === "player"; }
    // property writes only when they change
    p(el, prop, v) {
      if (!el) return;
      let m = this.c.get(el); if (!m) { m = {}; this.c.set(el, m); }
      if (m[prop] === v) return;
      m[prop] = v;
      if (prop.startsWith("style.")) el.style[prop.slice(6)] = v; else el[prop] = v;
    }
    ve(parent, styles) { const e = new BS.UIVisualElement(this.panel, parent); if (styles) e.SetStyles(styles); return e; }
    label(parent, text, styles) { const e = new BS.UILabel(this.panel, parent); e.text = text || ""; e.SetStyles(Object.assign({ color: C.text, fontSize: "18px" }, styles || {})); return e; }
    button(parent, text, variant, size, onClick, icon) {
      const b = new BS.UIKitButton(this.panel, parent);
      b.text = text; b.variant = variant || "secondary"; b.size = size || "sm";
      if (icon) b.icon = icon;
      b.OnClick(() => { try { onClick(); } catch (e) { console.error(LOG, e); } });
      return b;
    }
    iconBtn(parent, icon, onClick, variant) {
      const b = new BS.UIKitIconButton(this.panel, parent);
      b.icon = icon; b.size = "sm"; b.variant = variant || "ghost";
      b.OnClick(() => { try { onClick(); } catch (e) { console.error(LOG, e); } });
      return b;
    }
    row(parent, styles) { return this.ve(parent, Object.assign({ flexDirection: "row", alignItems: "center" }, styles || {})); }

    async build(mount) {
      const app = this.app;
      // 1100 x 700 px at 100 px per metre = 11 x 7 m; scaled by 0.1 = 1.1 x 0.7 m on the stand
      this.obj = new BS.GameObject({ name: "EVS_AdminUI", parent: mount, localPosition: new BS.Vector3(0, 0, 0), localScale: new BS.Vector3(0.1, 0.1, 0.1) });
      await this.obj.Async();
      this.panel = await this.obj.AddComponent(new BS.UIPanel({ resolution: new BS.Vector2(W, H), enableHaptics: true }));
      try { this.panel.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0)); } catch (_) {}

      const root = this.root = this.ve(null, { width: W + "px", height: H + "px", backgroundColor: C.page, borderRadius: "22px", flexDirection: "column", paddingBottom: "14px", overflow: "hidden" });
      this.accentBar = this.ve(root, { height: "6px", backgroundColor: "#00D9FF" });

      // header
      const head = this.row(root, { paddingLeft: "24px", paddingRight: "24px", paddingTop: "14px", paddingBottom: "6px", height: "78px", justifyContent: "space-between", flexShrink: 0 });
      const titles = this.ve(head, { flexDirection: "column" });
      this.title = this.label(titles, "EASY VOTING SYSTEM", { fontSize: "28px", fontWeight: "bold", color: "#00D9FF" });
      this.subTitle = this.label(titles, "", { fontSize: "13px", color: C.muted, marginTop: "0px" });
      this.roleBadge = new BS.UIKitBadge(this.panel, head);
      this.roleBadge.size = "md"; this.roleBadge.tone = "accent"; this.roleBadge.text = "ADMIN";

      // tabs
      const tabRow = this.row(root, { paddingLeft: "20px", paddingRight: "20px", height: "52px", flexShrink: 0 });
      this.tabs = new BS.UIKitTabs(this.panel, tabRow);
      this.tabs.choices = this.isPlayer ? "questions:Questions;info:Info" : "questions:Questions;settings:Settings;access:Access;voters:Voters;history:History;info:Info";
      if (this.isPlayer && app.adminTab !== "info") app.adminTab = "questions";
      this.tabs.value = app.adminTab;
      this.tabs.OnChange((e) => { if (e && e.value && !String(e.value).includes(":")) { app.adminTab = e.value; app.editing = null; this.paint(); } });

      // live strip
      const live = this.live = this.row(root, { marginLeft: "20px", marginRight: "20px", marginTop: "12px", paddingTop: "12px", paddingBottom: "12px", paddingLeft: "18px", paddingRight: "16px", backgroundColor: C.card, borderRadius: "14px", borderLeftWidth: "5px", borderLeftColor: "#00D9FF", height: "88px", flexShrink: 0 });
      const liveText = this.ve(live, { flexGrow: 1, flexShrink: 1, minWidth: "0px", flexDirection: "column", justifyContent: "center", marginRight: "28px", overflow: "hidden" });
      this.liveTitle = this.label(liveText, "", { fontSize: "18px", fontWeight: "bold", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
      this.liveSub = this.label(liveText, "", { fontSize: "14px", color: C.muted, marginTop: "4px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
      this.liveBar = new BS.UIKitProgressBar(this.panel, liveText);
      this.liveBar.size = "sm"; this.liveBar.value = 0; this.liveBar.style.marginTop = "8px";
      const lb = this.row(live, { flexShrink: 0 });
      this.bNext = this.button(lb, "START NEXT", "primary", "md", () => app.askNext((go) => this.showModal({
        title: "Start over?", message: "Every question has been asked. Start again from question 1?", okText: "Yes", altText: "No", ok: go })), "play");
      this.bEnd = this.button(lb, "END VOTE", "secondary", "md", () => app.endVote(), "stop");
      this.bResult = this.button(lb, "SHOW RESULT", "primary", "md", () => app.showResult(), "trophy");
      this.bClose = this.button(lb, "CLOSE", "outline", "md", () => app.closePoll(), "close");
      // survey mode
      this.bOpenSv = this.button(lb, "OPEN SURVEY", "primary", "md", () => {
        const sv = app.survey;
        if (sv) this.confirm("Open a new survey?", app.surveyOpen(sv) ? "The open survey closes now, and its results go to HISTORY." : "The last survey's answers are cleared. Its results stay in HISTORY.", "Open", () => app.openSurvey());
        else app.openSurvey();
      }, "play");
      this.bStartAll = this.button(lb, "START ALL", "primary", "md", () => app.startAll(), "play");
      this.bCloseSv = this.button(lb, "CLOSE SURVEY", "outline", "md", () => this.confirm("Close the survey now?", "Nobody can answer after this. The results go to HISTORY.", "Close", () => app.closeSurvey()), "stop");
      this.bExportSv = this.button(lb, "EXPORT", "secondary", "md", () => this.openResultsExport(), "upload");
      for (const b of [this.bNext, this.bEnd, this.bResult, this.bClose, this.bOpenSv, this.bStartAll, this.bCloseSv, this.bExportSv]) b.SetStyles({ marginLeft: "8px", alignSelf: "center", marginTop: "0px", marginBottom: "0px", flexShrink: 0 });

      // content
      this.body = this.ve(root, { flexGrow: 1, marginLeft: "20px", marginRight: "20px", marginTop: "12px", marginBottom: "4px", flexDirection: "column" });
      this.views = {
        questions: this.buildQuestions(), editor: this.buildEditor(), settings: this.buildSettings(),
        access: this.buildAccess(), voters: this.buildVoters(), history: this.buildHistory(), info: this.buildInfo(),
      };
      this.buildModal();
      this.paint();
      return this;
    }

    pager(parent, key, onChange) {
      const r = this.row(parent, { justifyContent: "flex-end", alignItems: "center", marginTop: "6px", height: "44px", flexShrink: 0 });
      const prev = this.iconBtn(r, "chevron-left", () => { this.app.pages[key] = Math.max(0, this.app.pages[key] - 1); onChange(); }, "secondary");
      const lbl = this.label(r, "", { fontSize: "15px", color: C.muted, marginLeft: "10px", marginRight: "10px", minWidth: "110px", textAlign: "center" });
      const next = this.iconBtn(r, "chevron-right", () => { this.app.pages[key] = this.app.pages[key] + 1; onChange(); }, "secondary");
      return { r, prev, next, lbl };
    }
    paintPager(pg, key, count, per) {
      const pages = Math.max(1, Math.ceil(count / per));
      this.app.pages[key] = clamp(this.app.pages[key], 0, pages - 1);
      const n = this.app.pages[key];
      this.p(pg.lbl, "text", "Page " + (n + 1) + " of " + pages);
      this.p(pg.prev, "enabled", n > 0);
      this.p(pg.next, "enabled", n < pages - 1);
      this.p(pg.r, "visible", pages > 1);
      return n * per;
    }

    // ---- questions list
    buildQuestions() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      const list = this.ve(v, { flexDirection: "column", flexGrow: 1 });
      this.qRows = [];
      for (let i = 0; i < 6; i++) {
        const r = this.row(list, { height: "54px", marginBottom: "8px", paddingLeft: "18px", paddingRight: "10px", backgroundColor: C.row, borderRadius: "12px", flexShrink: 0 });
        const num = this.label(r, "", { width: "40px", flexShrink: 0, fontSize: "18px", fontWeight: "bold", color: C.muted });
        const text = this.label(r, "", { flexGrow: 1, flexShrink: 1, minWidth: "0px", fontSize: "18px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginRight: "12px" });
        // the badge sits in a fixed-width slot so the buttons line up from row to row
        const slot = this.row(r, { width: "128px", flexShrink: 0, justifyContent: "flex-end", marginRight: "12px" });
        const badge = new BS.UIKitBadge(this.panel, slot); badge.size = "sm"; badge.variant = "outline";
        const row = { r, num, text, badge, id: null };
        row.up = this.iconBtn(r, "chevron-up", () => this.app.moveQuestion(row.id, -1));
        row.down = this.iconBtn(r, "chevron-down", () => this.app.moveQuestion(row.id, 1));
        row.edit = this.iconBtn(r, "edit", () => this.openEditor(row.id));
        row.del = this.iconBtn(r, "delete", () => this.confirm("Delete this question?", "“" + (this.app.questions.find((q) => q.id === row.id) || {}).text + "”", "Delete", () => this.app.deleteQuestion(row.id)));
        row.ask = this.button(r, "ASK", "primary", "sm", () => this.app.askQuestion(this.app.questions.find((q) => q.id === row.id)), "play");
        row.ask.SetStyles({ marginLeft: "10px", width: "124px" });
        row.ans = this.button(r, "ANSWER", "primary", "sm", () => this.app.answerOne(row.id), "play");
        row.res = this.button(r, "RESULTS", "secondary", "sm", () => this.app.showSurveyResult(row.id), "trophy");
        row.ans.SetStyles({ marginLeft: "10px", width: "124px" });
        row.res.SetStyles({ marginLeft: "10px", width: "124px" });
        for (const b of [row.up, row.down, row.edit, row.del, row.ask, row.ans, row.res]) b.SetStyles({ flexShrink: 0, alignSelf: "center", marginTop: "0px", marginBottom: "0px" });
        this.qRows.push(row);
      }
      this.qEmpty = this.label(list, "No questions yet. Press + ADD QUESTION, or IMPORT a list.", { color: C.muted, fontSize: "18px", marginTop: "40px", textAlign: "center" });
      const bottom = this.row(v, { justifyContent: "space-between", marginTop: "8px", flexShrink: 0 });
      const acts = this.qActs = this.row(bottom, {});
      const add = this.qAdd = this.button(acts, "ADD QUESTION", "primary", "sm", () => this.openEditor(null), "add");
      const clear = this.qClear = this.button(acts, "CLEAR ALL", "danger", "sm", () => this.confirm("Clear all questions?", "Every question goes, except the one being asked right now.", "Clear all", () => this.app.clearQuestions()), "delete");
      const exp = this.button(acts, "EXPORT", "secondary", "sm", () => this.openExport(), "upload");
      const imp = this.qImp = this.button(acts, "IMPORT", "secondary", "sm", () => this.openImport(), "download");
      this.qReload = this.button(acts, "FROM TAG", "ghost", "sm", () => this.confirm("Load the snippet's questions?", "Replaces the list with the questions in the snippet tag (questions-url or questions).", "Load", () => this.app.ensureQuestions(true)), "refresh");
      for (const b of [clear, exp, imp, this.qReload]) b.style.marginLeft = "8px";
      this.qPager = this.pager(bottom, "questions", () => this.paint());
      return v;
    }
    // show/hide that takes the space too (a hidden button would still hold its place in the row)
    d(el, on) { this.p(el, "style.display", on ? "flex" : "none"); }
    paintQuestions() {
      const app = this.app;
      if (app.surveyMode) return this.paintSurveyQuestions();
      this.d(this.qActs, true);
      for (const b of [this.qAdd, this.qClear, this.qImp, this.qReload]) this.p(b, "enabled", true);
      const list = app.questions, live = app.liveQuestionId();
      // votes each question got the last time it was asked (from the history, so CLEAR HISTORY resets them)
      const asked = new Map();
      for (const x of app.history.slice().reverse()) asked.set(x.qid || x.q, x.total);
      const start = this.paintPager(this.qPager, "questions", list.length, 6);
      this.p(this.qEmpty, "visible", list.length === 0);
      this.p(this.qReload, "visible", !!((app.attr("questions") || "").trim() || (app.attr("questions-url") || "").trim()));
      this.qRows.forEach((row, i) => {
        const q = list[start + i];
        this.p(row.r, "visible", !!q);
        if (!q) return;
        const isLive = q.id === live;
        row.id = q.id;
        this.p(row.num, "text", String(start + i + 1));
        this.p(row.text, "text", q.text);
        const got = asked.has(q.id) ? asked.get(q.id) : asked.get(q.text);
        this.p(row.badge, "text", isLive ? "LIVE" : got != null ? got + (got === 1 ? " VOTE" : " VOTES") : (isYesNo(q) ? "YES / NO" : q.choices.length + " CHOICES"));
        this.p(row.badge, "tone", isLive ? "success" : "accent");
        this.p(row.r, "style.backgroundColor", isLive ? C.rowLive : C.row);
        this.p(row.up, "enabled", start + i > 0);
        this.p(row.down, "enabled", start + i < list.length - 1);
        this.p(row.edit, "enabled", !isLive);
        this.p(row.del, "enabled", !isLive);
        this.p(row.ask, "text", isLive ? "AGAIN" : "ASK");
        for (const b of [row.up, row.down, row.edit, row.del, row.ask]) this.d(b, true);
        this.d(row.ans, false); this.d(row.res, false);
      });
    }
    // survey mode: while a survey is open (or for players, once there is one) the list is the survey's own copy, locked
    paintSurveyQuestions() {
      const app = this.app, sv = app.survey, open = app.surveyOpen(sv), player = this.isPlayer;
      const fromSurvey = !!sv && (open || player);
      const list = fromSurvey ? sv.qs.map((q) => ({ id: q.id, text: q.q, choices: q.choices })) : app.questions;
      const mine = sv ? app.myAnswers(sv) : {};
      this.d(this.qActs, !player);
      for (const b of [this.qAdd, this.qClear, this.qImp, this.qReload]) this.p(b, "enabled", !open);
      this.p(this.qReload, "visible", !!((app.attr("questions") || "").trim() || (app.attr("questions-url") || "").trim()));
      const start = this.paintPager(this.qPager, "questions", list.length, 6);
      this.p(this.qEmpty, "visible", list.length === 0);
      this.p(this.qEmpty, "text", player ? "No survey right now. Come back when an admin opens one." : "No questions yet. Press + ADD QUESTION, or IMPORT a list.");
      this.qRows.forEach((row, i) => {
        const q = list[start + i];
        this.p(row.r, "visible", !!q);
        if (!q) return;
        row.id = q.id;
        const answered = fromSurvey && mine[q.id] != null;
        this.p(row.num, "text", String(start + i + 1));
        this.p(row.text, "text", q.text);
        let badge = isYesNo(q) ? "YES / NO" : q.choices.length + " CHOICES", tone = "accent";
        if (fromSurvey && !player) { const t = app.surveyResults(sv, q.id).total; badge = t + (t === 1 ? " VOTE" : " VOTES"); }
        if (answered && player) { badge = mine[q.id] === -1 ? "SKIPPED" : "ANSWERED"; tone = "success"; }
        this.p(row.badge, "text", badge);
        this.p(row.badge, "tone", tone);
        this.p(row.r, "style.backgroundColor", answered ? C.rowLive : C.row);
        for (const b of [row.up, row.down, row.edit, row.del]) { this.d(b, !player); this.p(b, "enabled", !open); }
        if (!player && !open) { this.p(row.up, "enabled", start + i > 0); this.p(row.down, "enabled", start + i < list.length - 1); }
        this.d(row.ask, false);
        this.d(row.ans, open && !answered);
        this.d(row.res, fromSurvey && !(open && !answered) && app.canSeeSurveyResults(sv, q.id));
      });
    }

    // ---- question editor
    buildEditor() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      this.edTitle = this.label(v, "NEW QUESTION", { fontSize: "16px", fontWeight: "bold", color: "#00D9FF", marginBottom: "10px" });
      this.edQ = new BS.UIKitTextField(this.panel, v);
      this.edQ.placeholder = "Type your question...";
      this.edQ.maxLength = 140; this.edQ.size = "lg";
      this.edQ.OnChange((e) => { if (this.app.editing && typeof e.value === "string") this.app.editing.text = e.value; });
      const modeRow = this.row(v, { marginTop: "16px", marginBottom: "10px" });
      this.label(modeRow, "ANSWERS", { fontSize: "14px", color: C.muted, marginRight: "14px" });
      this.edMode = new BS.UIKitTabs(this.panel, modeRow);
      this.edMode.variant = "pill";
      this.edMode.choices = "yesno:YES / NO;custom:Custom answers";
      this.edMode.OnChange((e) => { if (this.app.editing && (e.value === "yesno" || e.value === "custom")) { this.app.editing.mode = e.value; this.paintEditor(); } });
      this.edGrid = this.ve(v, { flexDirection: "row", flexWrap: "wrap", marginTop: "6px" });
      this.edA = [];
      for (let i = 0; i < MAX_CHOICES; i++) {
        const cell = this.ve(this.edGrid, { width: "50%", paddingRight: i % 2 === 0 ? "8px" : "0px", paddingLeft: i % 2 === 1 ? "8px" : "0px", marginBottom: "10px" });
        const f = new BS.UIKitTextField(this.panel, cell);
        f.placeholder = "Answer " + (i + 1) + (i < 2 ? "" : " (optional)"); f.maxLength = 40; f.size = "md";
        f.OnChange((e) => { if (this.app.editing && typeof e.value === "string") this.app.editing.choices[i] = e.value; });
        this.edA.push(f);
      }
      this.edYn = this.label(v, "Everyone gets two big buttons: YES (green) and NO (red).", { fontSize: "16px", color: C.muted, marginTop: "10px" });
      this.edErr = this.label(v, "", { fontSize: "15px", color: C.danger, marginTop: "4px" });
      const b = this.row(v, { marginTop: "auto", paddingTop: "10px", justifyContent: "flex-end" });
      this.button(b, "CANCEL", "secondary", "md", () => { this.app.editing = null; this.paint(); });
      const save = this.button(b, "SAVE", "primary", "md", () => this.saveEditor(), "check");
      save.style.marginLeft = "10px";
      return v;
    }
    openEditor(id) {
      const q = id ? this.app.questions.find((x) => x.id === id) : null;
      if (id && id === this.app.liveQuestionId()) return this.app.toast("Close the vote first to edit it");
      if (this.app.surveyMode && this.app.surveyOpen(this.app.survey)) return this.app.toast("The questions are locked while the survey is open");
      const choices = q ? q.choices.slice() : [];
      while (choices.length < MAX_CHOICES) choices.push("");
      this.app.editing = { id: q ? q.id : null, text: q ? q.text : "", mode: q && !isYesNo(q) ? "custom" : "yesno", choices };
      this.edQ.value = this.app.editing.text;
      this.edMode.value = this.app.editing.mode;
      this.edA.forEach((f, i) => { f.value = choices[i]; });
      this.p(this.edErr, "text", "");
      this.paint();
    }
    paintEditor() {
      const ed = this.app.editing; if (!ed) return;
      this.p(this.edTitle, "text", ed.id ? "EDIT QUESTION" : "NEW QUESTION");
      this.p(this.edGrid, "visible", ed.mode === "custom");
      this.p(this.edYn, "visible", ed.mode !== "custom");
    }
    saveEditor() {
      const app = this.app, ed = app.editing; if (!ed) return;
      const text = cleanText(ed.text, 140);
      if (!text) { this.p(this.edErr, "text", "Type a question first."); this.edQ.invalid = true; return; }
      this.edQ.invalid = false;
      let choices = [];
      if (ed.mode === "custom") {
        choices = ed.choices.map((c) => cleanText(c, 40)).filter(Boolean);
        if (choices.length < 2) { this.p(this.edErr, "text", "Custom questions need at least 2 answers."); return; }
      }
      const list = app.questions.slice();
      if (ed.id) {
        if (ed.id === app.liveQuestionId()) { this.p(this.edErr, "text", "That question is being asked right now."); return; }
        const i = list.findIndex((q) => q.id === ed.id);
        if (i >= 0) list[i] = { id: ed.id, text, choices };
      } else {
        if (list.length >= MAX_QUESTIONS) { this.p(this.edErr, "text", "That's the most questions a list can hold (" + MAX_QUESTIONS + ")."); return; }
        list.push({ id: newId("q"), text, choices });
        app.pages.questions = Math.floor((list.length - 1) / 6);
      }
      app.setQuestions(list);
      app.editing = null;
      this.paint();
    }

    // ---- settings
    buildSettings() {
      // two columns: vote length and theme on the left, the rule toggles on the right, the storage note under both
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      const cols = this.ve(v, { flexDirection: "row", flexGrow: 1 });
      const left = this.ve(cols, { flexDirection: "column", width: "500px", flexShrink: 0, marginRight: "28px" });
      const right = this.ve(cols, { flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: "0px" });
      const sec = (parent, t, first) => this.label(parent, t, { fontSize: "14px", fontWeight: "bold", color: C.muted, marginTop: first ? "6px" : "22px", marginBottom: "10px", flexShrink: 0 });
      sec(left, "MODE", true);
      const modeRow = this.row(left, { flexShrink: 0 });
      this.modeTabs = new BS.UIKitTabs(this.panel, modeRow);
      this.modeTabs.variant = "pill";
      this.modeTabs.choices = "live:" + MODE_NAMES.live + ";survey:" + MODE_NAMES.survey;
      // the room takes a moment to send the new mode back: until then the tabs keep showing the one picked, instead of
      // flipping back to the old one and then forward again
      this.modeTabs.OnChange((e) => {
        if (!e || (e.value !== "live" && e.value !== "survey") || e.value === this.app.settings.mode) return;
        this.modePending = this.app.setMode(e.value) ? { v: e.value, at: Date.now() } : null;
        this.c.delete(this.modeTabs); this.app.queueRender();
      });
      this.modeNote = this.label(left, "", { fontSize: "13px", color: C.muted, marginTop: "6px", flexShrink: 0 });
      this.durTitle = sec(left, "VOTE LENGTH");
      const durRow = this.durRow = this.row(left, { flexWrap: "wrap", flexShrink: 0 });
      this.durBtns = DURATIONS.map((d) => { const b = this.button(durRow, d.label, "secondary", "sm", () => this.app.setSettings({ dur: d.s })); b.SetStyles({ marginRight: "8px", marginBottom: "8px", flexShrink: 0 }); return { b, s: d.s }; });
      const hrRow = this.hrRow = this.row(left, { flexWrap: "wrap", flexShrink: 0 });
      this.hrBtns = SURVEY_HOURS.map((h) => { const b = this.button(hrRow, h + (h === 1 ? " hour" : " hours"), "secondary", "sm", () => this.app.setSettings({ hours: h })); b.SetStyles({ marginRight: "8px", marginBottom: "8px", flexShrink: 0 }); return { b, h }; });
      sec(left, "THEME COLOUR  ·  pop-up and panel, for everyone");
      const thRow = this.row(left, { flexWrap: "wrap", flexShrink: 0, alignItems: "flex-start" });
      this.themeBtns = THEMES.map((t) => {
        const cell = this.ve(thRow, { flexDirection: "column", alignItems: "center", width: "62px", flexShrink: 0, marginBottom: "6px" });
        const b = new BS.UIButton(this.panel, cell);
        b.text = "";
        b.SetStyles({ width: "46px", height: "46px", borderRadius: "23px", backgroundColor: t.hex, borderWidth: "3px", borderColor: "rgba(0,0,0,0)", flexShrink: 0 });
        b.OnClick(() => this.app.setSettings({ theme: t.id }));
        this.label(cell, t.name, { fontSize: "13px", color: C.muted, marginTop: "6px" });
        return { b, id: t.id };
      });
      sec(right, "RULES", true);
      const opt = (label, desc, key) => {
        const r = new BS.UIKitOptionRow(this.panel, right);
        r.label = label; r.description = desc;
        r.style.flexShrink = 0;
        const t = new BS.UIKitToggle(this.panel, r);
        t.size = "sm";
        t.OnChange((e) => this.app.setSettings({ [key]: !!e.value }));
        t.row = r;
        return t;
      };
      this.tAuto = opt("Auto result", "Show the bars when the timer runs out.", "autoResult");
      this.tEnd = opt("End when everyone has voted", "Stop the timer once everyone has voted.", "autoEnd");
      this.tShow = opt("Admins see who voted what", "Off: VOTERS only shows who voted.", "showChoices");
      this.tAfter = opt("Show results after voting", "Off: only admins see them.", "resAfter");
      this.tClose = opt("Show results when it closes", "Off: only admins see them.", "resClose");
      const foot = this.row(v, { marginTop: "10px", flexShrink: 0 });
      this.storeLine = this.label(foot, "", { fontSize: "14px", color: C.muted, flexShrink: 1, minWidth: "0px", whiteSpace: "normal" });
      // RESET TO TAG under the theme colours (in the footer it ran into the third rule)
      const resetRow = this.row(left, { marginTop: "14px", flexShrink: 0 });
      const reset = this.button(resetRow, "RESET TO TAG", "ghost", "sm", () => this.confirm("Reset the settings?", "Mode, lengths, theme and rules go back to what the snippet tag says. Questions stay.", "Reset", () => this.app.resetSettings()), "refresh");
      reset.SetStyles({ flexShrink: 0 });
      return v;
    }
    paintSettings() {
      const s = this.app.settings;
      const sm = s.mode === "survey", busy = sm ? this.app.surveyOpen(this.app.survey) : !!(this.app.poll && this.app.poll.phase !== "closed");
      const mp = this.modePending;
      if (mp && (mp.v === s.mode || Date.now() - mp.at > 5000)) this.modePending = null;
      this.p(this.modeTabs, "value", this.modePending ? this.modePending.v : s.mode);
      this.p(this.modeNote, "text", busy ? (sm ? "Close the survey to switch mode." : "Close the vote to switch mode.")
        : sm ? "Survey: open for hours, everyone answers at their own pace." : "Live: one question at a time, everyone together.");
      this.p(this.durTitle, "text", sm ? "SURVEY STAYS OPEN FOR" : "VOTE LENGTH");
      this.d(this.durRow, !sm); this.d(this.hrRow, sm);
      this.hrBtns.forEach((h) => this.p(h.b, "selected", h.h === s.hours));
      this.d(this.tAuto.row, !sm); this.d(this.tEnd.row, !sm); this.d(this.tShow.row, true);
      this.d(this.tAfter.row, sm); this.d(this.tClose.row, sm);
      this.p(this.tAfter, "checked", s.resAfter);
      this.p(this.tClose, "checked", s.resClose);
      this.durBtns.forEach((d) => this.p(d.b, "selected", d.s === s.dur));
      this.themeBtns.forEach((t) => this.p(t.b, "style.borderColor", t.id === s.theme ? "#FFFFFF" : "rgba(0,0,0,0)"));
      this.p(this.tAuto, "checked", s.autoResult);
      this.p(this.tEnd, "checked", s.autoEnd);
      this.p(this.tShow, "checked", s.showChoices);
      const app = this.app;
      this.p(this.storeLine, "text", app.canSaveWorld
        ? "✔ You own this world: questions and settings are saved for good" + (app.savedAt ? " (saved " + new Date(app.savedAt).toLocaleTimeString() + ")." : ".")
        : "Your changes last 24 hours. Only the world owner's edits are saved for good. Use EXPORT to keep a copy.");
    }

    // ---- access
    buildAccess() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      this.accNote = this.label(v, "", { fontSize: "14px", color: C.muted, marginBottom: "10px" });
      this.accRows = [];
      for (let i = 0; i < 6; i++) {
        const r = this.row(v, { height: "52px", marginBottom: "8px", paddingLeft: "18px", paddingRight: "10px", backgroundColor: C.row, borderRadius: "12px", flexShrink: 0 });
        const name = this.label(r, "", { flexGrow: 1, flexShrink: 1, minWidth: "0px", marginRight: "12px", fontSize: "18px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
        const role = new BS.UIKitBadge(this.panel, r); role.size = "sm"; role.SetStyles({ marginRight: "12px", alignSelf: "center", flexShrink: 0 });
        const row = { r, name, role, uid: null };
        row.btn = this.button(r, "GIVE ACCESS", "secondary", "sm", () => {
          const u = this.app.users.find((x) => x.uid === row.uid);
          if (!u) return;
          if (this.app.panelForAll) this.app.revoke(u, this.app.revoked[u.uid] == null);
          else this.app.grant(u, this.app.grants[u.uid] == null);
        });
        row.btn.SetStyles({ flexShrink: 0, alignSelf: "center", marginTop: "0px", marginBottom: "0px", width: "170px" });
        this.accRows.push(row);
      }
      this.accPager = this.pager(v, "access", () => this.paint());
      return v;
    }
    paintAccess() {
      const app = this.app;
      const users = app.users.slice().sort((a, b) => (app.isSpaceAdmin(b) - app.isSpaceAdmin(a)) || String(a.name).localeCompare(String(b.name)));
      this.p(this.accNote, "text", app.panelForAll
        ? (app.amSpaceAdmin ? "Everyone here can use this panel. Take access away from anyone who misuses it; it stays off if they rejoin."
                            : "Everyone here can use this panel. Only space admins can take access away.")
        : app.amSpaceAdmin
        ? "Everyone in the world right now. Give admin access to run votes; it ends when they leave."
        : "Everyone in the world right now. Only space admins can give or take admin access.");
      const start = this.paintPager(this.accPager, "access", users.length, 6);
      this.accRows.forEach((row, i) => {
        const u = users[start + i];
        this.p(row.r, "visible", !!u);
        if (!u) return;
        row.uid = u.uid;
        const sa = app.isSpaceAdmin(u), all = app.panelForAll, rv = all && app.revoked[u.uid] != null;
        const gr = all ? !rv : app.grants[u.uid] != null;
        this.p(row.name, "text", (u.name || "Someone") + (u.uid === (app.me && app.me.uid) ? "  (you)" : ""));
        this.p(row.role, "text", sa ? "SPACE ADMIN" : rv ? "NO ACCESS" : gr ? "ADMIN ACCESS" : "GUEST");
        this.p(row.role, "tone", sa ? "gold" : rv ? "danger" : gr ? "accent" : "neutral");
        this.p(row.btn, "visible", app.amSpaceAdmin && !sa);
        this.p(row.btn, "text", gr ? "REMOVE" : "GIVE ACCESS");
        this.p(row.btn, "variant", gr ? "danger" : "secondary");
      });
    }

    // ---- voters
    buildVoters() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      this.vtHead = this.label(v, "", { fontSize: "15px", color: C.muted, marginBottom: "10px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
      // survey: one question at a time (or all of them), and the answers person by person as CSV
      const vq = this.vtQ = this.row(v, { marginBottom: "10px", flexShrink: 0 });
      this.iconBtn(vq, "chevron-left", () => { this.app.pages.vq = (this.app.pages.vq || 0) - 1; this.paint(); }, "secondary");
      this.vtQLabel = this.label(vq, "", { flexGrow: 1, flexShrink: 1, minWidth: "0px", fontSize: "16px", fontWeight: "bold", marginLeft: "10px", marginRight: "10px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
      this.iconBtn(vq, "chevron-right", () => { this.app.pages.vq = (this.app.pages.vq || 0) + 1; this.paint(); }, "secondary");
      this.vtExport = this.button(vq, "EXPORT ANSWERS", "secondary", "sm", () => this.openAnswersExport(), "upload");
      this.vtExport.SetStyles({ marginLeft: "10px", flexShrink: 0 });
      const grid = this.ve(v, { flexDirection: "row", flexWrap: "wrap" });
      this.vtRows = [];
      for (let i = 0; i < 10; i++) {
        const cell = this.ve(grid, { width: "50%", paddingRight: i % 2 === 0 ? "6px" : "0px", paddingLeft: i % 2 ? "6px" : "0px", marginBottom: "8px" });
        const r = this.row(cell, { height: "46px", paddingLeft: "18px", paddingRight: "14px", backgroundColor: C.row, borderRadius: "12px" });
        const name = this.label(r, "", { flexGrow: 1, fontSize: "17px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
        const st = this.label(r, "", { fontSize: "15px", color: C.muted, marginLeft: "8px" });
        this.vtRows.push({ cell, name, st });
      }
      this.vtPager = this.pager(v, "voters", () => this.paint());
      return v;
    }
    paintVoters() {
      this.d(this.vtQ, this.app.surveyMode);
      if (this.app.surveyMode) return this.paintSurveyVoters();
      const app = this.app, p = app.poll, show = app.settings.showChoices;
      const votes = p ? app.votesFor(p.id) : [];
      const byUid = new Map(votes.map((x) => [x.u, x]));
      const people = app.users.map((u) => ({ name: u.name || "Someone", v: byUid.get(u.uid) }));
      for (const x of votes) if (!app.users.some((u) => u.uid === x.u)) people.push({ name: (x.n || "Someone") + " (left)", v: x });
      people.sort((a, b) => (!!b.v - !!a.v) || a.name.localeCompare(b.name));
      const r = p ? app.results(p) : null;
      this.p(this.vtHead, "text", p ? "“" + p.q + "”  ·  " + votes.filter((x) => x.c >= 0).length + " votes" + (show ? "" : "  ·  answers hidden (Settings)") : "No vote yet. Start one from QUESTIONS.");
      const start = this.paintPager(this.vtPager, "voters", p ? people.length : 0, 10);
      this.vtRows.forEach((row, i) => {
        const x = p ? people[start + i] : null;
        this.p(row.cell, "visible", !!x);
        if (!x) return;
        this.p(row.name, "text", x.name);
        let st = "waiting", col = C.faint;
        if (x.v && x.v.c === -1) { st = "skipped"; col = C.muted; }
        else if (x.v) { st = show && r ? "✔ " + (r.choices[x.v.c] || "?") : "✔ voted"; col = C.good; }
        this.p(row.st, "text", st);
        this.p(row.st, "style.color", col);
      });
    }

    // survey: everyone who has answered so far, with how many questions each ("All questions"), or one question's
    // answers person by person (the arrows; only "answered" when Admins see who voted what is off)
    paintSurveyVoters() {
      const app = this.app, sv = app.survey, show = app.settings.showChoices;
      const rows = sv ? app.surveyAnswers(sv) : [];
      const here = new Set(app.users.map((u) => u.uid));
      const nq = sv ? sv.qs.length : 0;
      app.pages.vq = clamp(app.pages.vq || 0, 0, nq); // 0: all questions, 1..n: that question
      const q = app.pages.vq > 0 ? sv.qs[app.pages.vq - 1] : null;
      const r = q ? app.surveyResults(sv, q.id) : null;
      this.p(this.vtQLabel, "text", !sv ? "" : q ? "Q" + app.pages.vq + " of " + nq + ":  " + q.q : "All questions  ·  use the arrows to see each one");
      this.p(this.vtExport, "visible", !!sv && rows.length > 0 && show);
      const people = rows.map((x) => {
        const c = q ? x.a[q.id] : null;
        return { name: (x.n || "Someone") + (here.has(x.u) ? "" : " (left)"), n: Object.values(x.a).filter((v) => v != null).length, c };
      }).filter((x) => !q || x.c != null);
      people.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
      if (q) {
        this.p(this.vtHead, "text", people.length + (people.length === 1 ? " answer" : " answers") + (show ? "" : "  ·  answers hidden (Settings)"));
        const start = this.paintPager(this.vtPager, "voters", people.length, 10);
        this.vtRows.forEach((row, i) => {
          const x = people[start + i];
          this.p(row.cell, "visible", !!x);
          if (!x) return;
          this.p(row.name, "text", x.name);
          this.p(row.st, "text", x.c === -1 ? "skipped" : show ? "✔ " + (r.choices[x.c] || "?") : "✔ answered");
          this.p(row.st, "style.color", x.c === -1 ? C.muted : C.good);
        });
        return;
      }
      this.p(this.vtHead, "text", sv ? "Survey  ·  " + people.length + (people.length === 1 ? " person has" : " people have") + " answered" + (app.surveyOpen(sv) ? "" : "  ·  closed") : "No survey yet. Open one from the top bar.");
      const start = this.paintPager(this.vtPager, "voters", people.length, 10);
      this.vtRows.forEach((row, i) => {
        const x = people[start + i];
        this.p(row.cell, "visible", !!x);
        if (!x) return;
        const all = x.n >= sv.qs.length;
        this.p(row.name, "text", x.name);
        this.p(row.st, "text", (all ? "✔ " : "") + x.n + " of " + sv.qs.length);
        this.p(row.st, "style.color", all ? C.good : C.muted);
      });
    }

    // ---- history
    buildHistory() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      this.hRows = [];
      for (let i = 0; i < 5; i++) {
        const r = this.ve(v, { flexDirection: "column", justifyContent: "center", height: "64px", marginBottom: "8px", paddingLeft: "18px", paddingRight: "18px", backgroundColor: C.row, borderRadius: "12px", flexShrink: 0 });
        const q = this.label(r, "", { fontSize: "17px", fontWeight: "bold", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
        const s = this.label(r, "", { fontSize: "15px", color: C.muted, marginTop: "4px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
        this.hRows.push({ r, q, s });
      }
      this.hEmpty = this.label(v, "Results of the votes you close show up here (kept with the room for 24 hours).", { color: C.muted, fontSize: "17px", marginTop: "40px", textAlign: "center" });
      const b = this.row(v, { justifyContent: "space-between", alignItems: "center", marginTop: "auto", flexShrink: 0 });
      const hb = this.row(b, {});
      this.hClear = this.button(hb, "CLEAR HISTORY", "ghost", "sm", () => this.confirm("Clear the history?", "The results list is emptied for every admin.", "Clear", () => this.app.clearHistory()), "delete");
      this.hExport = this.button(hb, "EXPORT RESULTS", "secondary", "sm", () => this.openResultsExport(), "upload");
      this.hExport.SetStyles({ marginLeft: "8px" });
      this.hPager = this.pager(b, "history", () => this.paint());
      return v;
    }
    paintHistory() {
      const h = this.app.history;
      this.p(this.hEmpty, "visible", h.length === 0);
      this.p(this.hClear, "visible", h.length > 0);
      this.p(this.hExport, "visible", h.length > 0);
      const start = this.paintPager(this.hPager, "history", h.length, 5);
      this.hRows.forEach((row, i) => {
        const x = h[start + i];
        this.p(row.r, "visible", !!x);
        if (!x) return;
        const max = Math.max(0, ...x.counts);
        const parts = x.choices.map((c, k) => (x.counts[k] === max && x.total ? "★ " : "") + c + " " + x.counts[k] + (x.total ? " (" + Math.round(x.counts[k] * 100 / x.total) + "%)" : ""));
        this.p(row.q, "text", x.q);
        this.p(row.s, "text", new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "  ·  " + x.total + " votes  ·  " + parts.join("   "));
      });
    }

    // ---- info (same text as the guide wall)
    buildInfo() {
      const v = this.ve(this.body, { flexDirection: "column", flexGrow: 1 });
      const card = this.ve(v, { flexDirection: "column", flexGrow: 1, backgroundColor: C.card, borderRadius: "14px", paddingTop: "18px", paddingBottom: "18px", paddingLeft: "24px", paddingRight: "24px" });
      this.infoTitle = this.label(card, "HOW TO USE IT", { fontSize: "22px", fontWeight: "bold", color: "#00D9FF" });
      this.label(card, "Snippet slug:  vote   ·   altvr.app/api/snippets/vote", { fontSize: "14px", color: C.muted, marginBottom: "8px" });
      this.infoA = this.label(card, "", { fontSize: "16px", whiteSpace: "normal" });
      this.infoB = this.label(card, "", { fontSize: "16px", whiteSpace: "normal", marginTop: "10px" });
      const b = this.row(v, { justifyContent: "space-between" });
      const credit = this.row(b, {});
      this.label(credit, "Snippet created by Vanquish3r with ♥  ·", { fontSize: "14px", color: C.muted });
      // opens the in-game browser on the Ko-fi page, like the Ko-fi logo on the guide wall
      const kofi = this.button(credit, "ko-fi.com/vanquish3r", "ghost", "sm", () => { try { this.app.scene.OpenPage(KOFI_URL); } catch (e) { console.warn(LOG, "OpenPage", e); } }, "open-in-new");
      kofi.SetStyles({ marginLeft: "4px", flexShrink: 0 });
      this.infoPager = this.pager(b, "info", () => this.paint());
      return v;
    }
    paintInfo() {
      const theme = (THEMES.find((t) => t.id === this.app.settings.theme) || THEMES[0]).hex;
      const pages = guidePages();
      const pg = pages[this.paintPager(this.infoPager, "info", pages.length, 1)] || [];
      const sec = (g) => g ? "<b><color=" + theme + ">" + g.h + "</color></b>\n" + g.b : "";
      this.p(this.infoA, "text", sec(GUIDE[pg[0]]));
      this.p(this.infoB, "text", sec(GUIDE[pg[1]]));
      this.p(this.infoB, "visible", pg.length > 1);
    }

    // ---- modal: confirm / export / import
    buildModal() {
      const m = this.modalEl = new BS.UIKitModal(this.panel, this.root);
      m.open = false;
      m.SetStyles({ position: "absolute", left: "0px", top: "0px", width: W + "px", height: H + "px" });
      this.modalField = new BS.UIKitTextField(this.panel, m);
      this.modalField.multiline = true;
      this.modalField.style.height = "200px";
      this.modalField.OnChange((e) => { if (typeof e.value === "string") this.modalText = e.value; });
      m.OnChange((e) => {
        const v = e && e.value;
        if (v === "modal:primary") { const f = this.modalOk; this.closeModal(); if (f) f(); }
        else if (v === "modal:secondary") { const f = this.modalAlt; this.closeModal(); if (f) f(); }
        else if (v === "modal:close") this.closeModal(true);
      });
    }
    showModal(o) {
      const m = this.modalEl;
      this.modalOk = o.ok; this.modalAlt = o.alt || null;
      m.title = o.title || ""; m.message = o.message || "";
      m.primaryText = o.okText || "OK"; m.secondaryText = o.altText || "Cancel";
      m.primaryVariant = o.danger ? "danger" : "primary";
      m.variant = o.field ? "wide" : "standard";
      this.modalField.visible = !!o.field;
      if (o.field) { this.modalText = o.value || ""; this.modalField.value = o.value || ""; this.modalField.isReadOnly = !!o.readOnly; this.modalField.placeholder = o.placeholder || ""; }
      m.open = true;
    }
    closeModal(already) { if (!already) this.modalEl.open = false; this.modalOk = this.modalAlt = null; }
    confirm(title, message, okText, ok) { this.showModal({ title, message, okText, ok, danger: true, altText: "Cancel" }); }
    openExport() {
      const code = exportQuestions(this.app.questions);
      this.showModal({
        title: "Export questions", message: "Paste this code in IMPORT, or put it in the snippet tag as questions=\"...\" to keep it for good.",
        field: true, value: code, readOnly: true, okText: "COPY", altText: "Close", ok: () => this.app.copyToClipboard(code),
      });
    }
    // the results in HISTORY as CSV (oldest first): paste into a spreadsheet, or save as a .csv file
    openResultsExport() {
      const h = this.app.history.slice().reverse();
      if (!h.length) return this.app.toast("No results to export yet");
      const cell = (v) => { const t = String(v == null ? "" : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const most = Math.max(...h.map((x) => x.choices.length));
      const head = ["Date", "Time", "Question", "Total votes"];
      for (let k = 1; k <= most; k++) head.push("Answer " + k, "Votes " + k, "% " + k);
      const lines = [head.map(cell).join(",")];
      for (const x of h) {
        const d = new Date(x.at);
        const row = [d.toLocaleDateString(), d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), x.q, x.total];
        x.choices.forEach((c, k) => row.push(c, x.counts[k], x.total ? Math.round(x.counts[k] * 100 / x.total) + "%" : "0%"));
        lines.push(row.map(cell).join(","));
      }
      const csv = lines.join("\n");
      this.showModal({
        title: "Export results", message: h.length + " results, oldest first, as CSV. Copy it and paste it into a spreadsheet, or save it as a .csv file.",
        field: true, value: csv, readOnly: true, okText: "COPY", altText: "Close", ok: () => this.app.copyToClipboard(csv),
      });
    }
    // survey answers person by person: one row each, one column a question
    openAnswersExport() {
      const app = this.app, sv = app.survey;
      if (!sv || !app.settings.showChoices) return;
      const cell = (v) => { const t = String(v == null ? "" : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const lines = [["Name"].concat(sv.qs.map((q) => q.q)).map(cell).join(",")];
      for (const x of app.surveyAnswers(sv)) {
        lines.push([x.n || "Someone"].concat(sv.qs.map((q) => {
          const c = x.a[q.id], ch = q.choices && q.choices.length >= 2 ? q.choices : ["YES", "NO"];
          return c == null ? "" : c === -1 ? "(skipped)" : ch[c] || "";
        })).map(cell).join(","));
      }
      const csv = lines.join("\n");
      this.showModal({
        title: "Export answers", message: (lines.length - 1) + " people, one row each, as CSV. Copy it and paste it into a spreadsheet.",
        field: true, value: csv, readOnly: true, okText: "COPY", altText: "Close", ok: () => app.copyToClipboard(csv),
      });
    }
    openImport() {
      this.showModal({
        title: "Import questions", message: "Paste an EXPORT code, JSON, or one question per line (answers after |, split by commas).",
        field: true, value: "", placeholder: "Pizza tonight?; Best map? | Beach, Forest, City", okText: "REPLACE LIST", altText: "ADD TO LIST",
        ok: () => this.doImport(true), alt: () => this.doImport(false),
      });
    }
    doImport(replace) {
      const list = parseQuestionText(this.modalText || "");
      if (!list.length) return this.app.toast("No questions found in that text");
      const app = this.app, live = app.liveQuestionId();
      let next = replace ? app.questions.filter((q) => q.id === live) : app.questions.slice();
      next = next.concat(list).slice(0, MAX_QUESTIONS);
      app.setQuestions(next);
      app.toast((replace ? "Replaced with " : "Added ") + list.length + " questions");
    }

    // ---- paint
    paint() {
      const app = this.app;
      const theme = (THEMES.find((t) => t.id === app.settings.theme) || THEMES[0]).hex;
      this.p(this.accentBar, "style.backgroundColor", theme);
      this.p(this.title, "style.color", theme);
      this.p(this.live, "style.borderLeftColor", theme);
      this.p(this.edTitle, "style.color", theme);
      this.p(this.infoTitle, "style.color", theme);
      this.p(this.subTitle, "text", this.isPlayer ? "SURVEY  ·  answer at your own pace"
        : (app.panelForAll ? "ADMIN PANEL  ·  everyone here can use this" : "ADMIN PANEL  ·  only admins can see this") + (app.surveyMode ? "  ·  SURVEY MODE" : ""));
      this.p(this.roleBadge, "text", this.isPlayer ? "GUEST" : app.amSpaceAdmin ? "SPACE ADMIN" : app.panelForAll && app.grants[app.me && app.me.uid] == null ? "EVERYONE" : "ADMIN ACCESS");
      this.p(this.roleBadge, "tone", this.isPlayer ? "neutral" : app.amSpaceAdmin ? "gold" : "accent");
      const tab = app.editing ? "editor" : app.adminTab;
      this.p(this.tabs, "value", app.adminTab);
      for (const [k, v] of Object.entries(this.views)) this.p(v, "visible", k === tab);
      if (tab === "questions") this.paintQuestions();
      else if (tab === "editor") this.paintEditor();
      else if (tab === "settings") this.paintSettings();
      else if (tab === "access") this.paintAccess();
      else if (tab === "voters") this.paintVoters();
      else if (tab === "history") this.paintHistory();
      else if (tab === "info") this.paintInfo();
      this.paintLive();
    }
    paintLive() {
      const app = this.app;
      if (app.surveyMode) return this.paintSurveyLive();
      for (const b of [this.bOpenSv, this.bStartAll, this.bCloseSv, this.bExportSv]) this.p(b, "visible", false);
      this.d(this.liveBar, true);
      this.p(this.liveSub, "style.whiteSpace", "nowrap");
      const p = app.poll;
      const open = p && p.phase !== "closed";
      if (!open) {
        // stopped part-way through the list: show the question START NEXT will ask (after the last one, as before)
        const n = app.nextInfo(), nq = p && !n.atEnd ? n.list[n.i] : null;
        this.p(this.liveTitle, "text", nq ? "Next vote: “" + nq.text + "”" : p ? "Last vote: “" + p.q + "”" : "No vote running");
        this.p(this.liveSub, "text", app.questions.length ? app.questions.length + " questions ready  ·  " + durLabel(app.settings.dur) + " per vote  ·  press ASK or START NEXT" : "Add a question to start");
        this.p(this.liveBar, "value", 0);
      } else {
        const t = app.pollTiming(p), r = app.results(p), d = app.doneCount(p);
        const showing = p.phase === "result" || (t.expired && app.settings.autoResult);
        this.p(this.liveTitle, "text", (showing ? "RESULTS: " : t.expired ? "VOTING CLOSED: " : "LIVE: ") + "“" + p.q + "”");
        const early = p.ended && (!p.dur || p.endsAt < p.startedAt + p.dur * 1000 - 500);
        const time = t.expired ? (early ? (d.here && d.done >= d.here ? "everyone has voted" : "voting ended") : "time's up") : (t.timed ? fmtTime(t.left) + " left" : "no time limit");
        this.p(this.liveSub, "text", time + "  ·  " + d.done + " of " + d.here + " voted  ·  " + r.total + " votes");
        this.p(this.liveBar, "value", showing ? 1 : (t.timed ? Math.round(t.frac * 100) / 100 : (d.here ? d.done / d.here : 0)));
        this.p(this.liveBar, "tone", showing ? "success" : t.expired ? "warning" : "accent");
      }
      const voting = open && p.phase === "vote" && !app.pollTiming(p).expired;
      this.p(this.bEnd, "visible", !!voting);
      // results already on screen (SHOW RESULT pressed, or Auto result after the timer): no SHOW RESULT button
      const resultsUp = open && (p.phase === "result" || (app.pollTiming(p).expired && app.settings.autoResult));
      this.p(this.bResult, "visible", !!open && !resultsUp);
      this.p(this.bClose, "visible", !!open);
      this.p(this.bNext, "visible", !voting);
      this.p(this.bNext, "text", app.nextInfo().atEnd ? "RESTART ALL" : "START NEXT");
    }
    // survey: the countdown, and for admins how many have answered
    paintSurveyLive() {
      const app = this.app, sv = app.survey, open = app.surveyOpen(sv), player = this.isPlayer;
      if (!(sv && open)) this.p(this.liveSub, "style.color", C.muted);
      // closed: no countdown bar, so the line underneath may take two lines and is shown in full
      const wrap = !!sv && !open;
      this.d(this.liveBar, !wrap);
      this.p(this.liveSub, "style.whiteSpace", wrap ? "normal" : "nowrap");
      for (const b of [this.bNext, this.bEnd, this.bResult, this.bClose]) this.p(b, "visible", false);
      const mine = sv ? app.myAnswers(sv) : {};
      const todo = open ? sv.qs.filter((q) => mine[q.id] == null).length : 0;
      const people = sv ? app.surveyAnswers(sv).length : 0;
      const n = app.questions.length, hrs = app.settings.hours;
      if (open) {
        this.p(this.liveTitle, "text", "SURVEY OPEN  ·  " + sv.qs.length + (sv.qs.length === 1 ? " question" : " questions"));
        const done = sv.qs.length - todo, lastHour = app.surveyLeft(sv) < 3600;
        this.p(this.liveSub, "text", "Closes in " + fmtLong(app.surveyLeft(sv)) + "  ·  " + (todo ? "you've answered " + done + " of " + sv.qs.length : "you've answered all " + sv.qs.length + ", thanks!")
          + (player ? "" : "  ·  " + people + (people === 1 ? " person has" : " people have") + " answered"));
        this.p(this.liveSub, "style.color", lastHour ? C.warn : C.muted);
        this.p(this.liveBar, "value", Math.round(clamp(app.surveyLeft(sv) / (sv.hours * 3600), 0, 1) * 1000) / 1000);
        this.p(this.liveBar, "tone", lastHour ? "warning" : "accent");
      } else if (sv) {
        this.p(this.liveTitle, "text", "SURVEY CLOSED");
        this.p(this.liveSub, "text", player ? (app.settings.resClose ? "Press RESULTS next to a question to see how everyone voted." : "Thanks for taking part.")
          : "Closed " + new Date(sv.endsAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) + "  ·  " + people + " answered  ·  export the results: the room keeps them for 24 hours");
        this.p(this.liveBar, "value", 0);
      } else {
        this.p(this.liveTitle, "text", player ? "No survey right now" : "SURVEY MODE  ·  " + n + (n === 1 ? " question" : " questions") + " ready");
        this.p(this.liveSub, "text", player ? "Come back when an admin opens one." : "Stays open for " + hrs + (hrs === 1 ? " hour" : " hours") + "  ·  everyone answers at their own pace  ·  press OPEN SURVEY");
        this.p(this.liveBar, "value", 0);
      }
      this.p(this.bOpenSv, "visible", !player && !open);
      this.p(this.bStartAll, "visible", open && todo > 0);
      this.p(this.bCloseSv, "visible", !player && open);
      this.p(this.bExportSv, "visible", !player && !!sv && !open && app.history.length > 0);
    }
  }

  // ================================================================================================ boot
  const apps = new Set();
  const handler = {
    async mount(el, ctx) {
      const parseVec3 = (raw, fb) => {
        const parts = typeof raw === "string" ? raw.trim().split(/\s+/).map(Number) : [];
        return parts.length === 3 && parts.every(Number.isFinite) ? new BS.Vector3(parts[0], parts[1], parts[2]) : new BS.Vector3(fb[0], fb[1], fb[2]);
      };
      await ctx.root.SetTransform({
        localPosition: parseVec3(el.getAttribute("position"), [0, 0, 0]),
        localEulerAngles: parseVec3(el.getAttribute("rotation"), [0, 0, 0]),
      });
      await ctx.root.AddComponent(new BS.AssetBundle(windowsBundleUrl, "", "", androidBundleUrl, "", "", false, false));
      await ctx.root.AddComponent(new BS.KitItem("*"));
      const app = new VotingApp(el, ctx.root);
      apps.add(app);
      app.start().catch((e) => console.error(LOG, e));
    },
  };

  function collectSnippetNames() {
    const names = new Set(DEFAULT_NAMES);
    const self = new URL(scriptSrc, document.baseURI).href;
    document.querySelectorAll("bs-snippet[script]").forEach((el) => {
      try {
        const s = new URL(el.getAttribute("script"), document.baseURI).href;
        const n = (el.getAttribute("name") || "").trim();
        if (n && s === self) names.add(n);
      } catch (_) {}
    });
    return names;
  }
  function register() {
    // Editor testing: the prefab is already in the scene, so run against it without a snippet element.
    if (window.EVS_DEV_LOCAL) {
      const devEl = document.querySelector("[data-evs-dev]") || document.createElement("div");
      const app = new VotingApp(devEl, null);
      apps.add(app);
      app.start().catch((e) => console.error(LOG, e));
      return;
    }
    if (!window.BS || !BS.snippets || typeof BS.snippets.register !== "function") {
      console.error(LOG, "BS.snippets.register is not available.");
      return;
    }
    for (const name of collectSnippetNames()) {
      if (!BS.snippets.isRegistered || !BS.snippets.isRegistered(name)) BS.snippets.register(name, handler);
    }
  }
  window.EVS = { apps, parseQuestionText, exportQuestions, parseQuestionsUrlBody };
  if (window.BS && (BS.snippets || window.EVS_DEV_LOCAL) && BS.Scene) register();
  else window.addEventListener("bs-loaded", register, { once: true });
})();
