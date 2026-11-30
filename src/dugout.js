"use strict";
/* ============ dugout.js: DUGOUT, the card game (30/11/2026) ============
   A roguelike deck-builder. Your deck is 52 real players: four clubs (yours + three drawn at random), thirteen players
   each, numbered 2–14 by how well known they are (14 = the club's biggest name in data.js). Play up to five a go to make
   football "hands" (Partnership, Hat-trick, Passing Move...), score Attack × Form, and beat the target to win the fixture.
   Three fixtures a matchday (Cup Tie, League, Derby with a twist), eight matchdays from Sunday League to The Final.
   Win money, sign backroom staff in the transfer window (they bend the scoring), run drills to level your hands up.
   Standalone page: reads only window.BD (data.js) and window.BOFFIN_KITS (kits.js). Saves to localStorage, this device only.
   Balance numbers are all in DG (top). Player numbers are a game value from fame, not a real stat, and are never shown as one. */

const DG = {
  targets: [250, 700, 1800, 4500, 10000, 19000, 33000, 52000], // matchday base target; fixtures are ×1, ×1.5, ×2
  fixMult: [1, 1.5, 2],
  reward: [3, 4, 5],
  plays: 4,
  subs: 3,
  hand: 8,
  startMoney: 4,
  interestPer: 5,
  interestMax: 5,
  staffSlots: 5,
  tacticSlots: 2,
  reroll: 5,
  drillCost: 3,
  tacticCost: 3,
  packCost: 4
};
const DIVS = ["Sunday League", "Non-League", "League Two", "League One", "Championship", "Top Flight", "European Nights", "The Final"];
const FIXN = ["Cup Tie", "League Match", "Derby Day"];
const POS = ["GK", "DEF", "MID", "FWD"];

/* ---------- hands: [name, Attack, Form, +Attack per level, +Form per level] ---------- */
const HANDS = {
  high: ["Solo Run", 5, 1, 10, 1],
  pair: ["Partnership", 10, 2, 15, 1],
  two: ["Double Act", 20, 2, 20, 1],
  trips: ["Hat-trick", 30, 3, 20, 2],
  straight: ["Passing Move", 35, 4, 30, 3],
  flush: ["Club Colours", 35, 4, 15, 2],
  full: ["Sell-Out", 45, 4, 25, 2],
  quads: ["Four-Goal Haul", 60, 7, 30, 3],
  sf: ["Tiki-Taka", 100, 8, 40, 4],
  five: ["Galácticos", 120, 12, 35, 3]
};
const HAND_ORDER = ["five", "sf", "quads", "full", "flush", "straight", "trips", "two", "pair", "high"];
const HAND_HELP = {
  high: "Your best single player",
  pair: "Two with the same number",
  two: "Two different pairs",
  trips: "Three with the same number",
  straight: "Five numbers in a row",
  flush: "Five from the same club",
  full: "Three of one number, two of another",
  quads: "Four with the same number",
  sf: "Five in a row, all one club",
  five: "Five with the same number"
};
const DRILL = { high: "Shooting Drill", pair: "Rondo", two: "Small-Sided Game", trips: "Finishing School", straight: "Pattern Play", flush: "Team Bonding", full: "Open Training", quads: "Double Session", sf: "Total Football", five: "Galáctico Policy" };
const CONTAINS = {
  pair: ["pair", "two", "trips", "full", "quads", "five"],
  trips: ["trips", "full", "quads", "five"],
  straight: ["straight", "sf"],
  flush: ["flush", "sf"]
};
const has = (key, kind) => CONTAINS[kind].includes(key);

/* ---------- backroom staff: card() runs per scored card, hand() once after, mods change the fixture ---------- */
const STAFF = [
  { k: "hairdryer", n: "Hairdryer Gaffer", c: 4, d: "+4 Form", hand: () => ({ form: 4 }) },
  { k: "terrace", n: "Terrace Chant", c: 4, d: "+40 Attack, +2 Form", hand: () => ({ att: 40, form: 2 }) },
  { k: "target", n: "Target Man", c: 5, d: "Every FWD scored: +3 Form", card: x => x.p === 3 && { form: 3 } },
  { k: "wall", n: "Brick Wall", c: 5, d: "Every DEF scored: +25 Attack", card: x => x.p === 1 && { att: 25 } },
  { k: "maestro", n: "Midfield Maestro", c: 5, d: "Every MID scored: +2 Form", card: x => x.p === 2 && { form: 2 } },
  { k: "keeper", n: "Sweeper Keeper", c: 5, d: "Every GK scored: ×1.5 Form", card: x => x.p === 0 && { mult: 1.5 } },
  { k: "captain", n: "Club Captain", c: 6, d: "×2 Form if a 14 is scored", hand: c => c.sc.some(x => x.r === 14) && { mult: 2 } },
  { k: "duo", n: "Strike Partnership", c: 4, d: "+8 Form if the hand has a Partnership", hand: c => has(c.key, "pair") && { form: 8 } },
  { k: "setpiece", n: "Set-Piece Coach", c: 5, d: "+14 Form if the hand has a Hat-trick", hand: c => has(c.key, "trips") && { form: 14 } },
  { k: "passer", n: "Passing Coach", c: 6, d: "×2.5 Form on a Passing Move", hand: c => has(c.key, "straight") && { mult: 2.5 } },
  { k: "possession", n: "Possession Coach", c: 6, d: "×2 Form on Club Colours", hand: c => has(c.key, "flush") && { mult: 2 } },
  { k: "kitman", n: "Loyal Kit Man", c: 5, d: "Every player from your club scored: +3 Form", card: (x, c) => x.c === c.R.clubs[0] && { form: 3 } },
  { k: "ultras", n: "The Ultras", c: 6, d: "×2 Form on Derby Day", hand: c => c.R.fx === 2 && { mult: 2 } },
  { k: "scout", n: "Chief Scout", c: 5, d: "+£2 for every fixture you win", win: () => 2 },
  { k: "physio", n: "Physio", c: 5, d: "+1 sub every fixture", mods: { subs: 1 } },
  { k: "assistant", n: "Assistant Manager", c: 7, d: "+1 play every fixture", mods: { plays: 1 } },
  { k: "academy", n: "Academy Coach", c: 4, d: "Numbers 2–6 scored: +20 Attack each", card: x => x.r <= 6 && { att: 20 } },
  { k: "oldhead", n: "Old Head", c: 5, d: "Numbers 11–14 scored: +3 Form each", card: x => x.r >= 11 && { form: 3 } },
  { k: "supersub", n: "Super Sub", c: 5, d: "+4 Form for every sub left", hand: c => c.F.subs > 0 && { form: 4 * c.F.subs } },
  { k: "bus", n: "Park the Bus", c: 4, d: "+20 Attack for every sub left", hand: c => c.F.subs > 0 && { att: 20 * c.F.subs } },
  { k: "rotation", n: "Rotation Policy", c: 5, d: "+2 Form for every sub used this fixture", hand: c => c.F.subsUsed > 0 && { form: 2 * c.F.subsUsed } },
  { k: "icecold", n: "Ice in the Veins", c: 6, d: "×3 Form on your last play of a fixture", hand: c => c.F.plays === 1 && { mult: 3 } },
  { k: "moneyball", n: "Moneyball", c: 6, d: "+1 Form for every £4 you hold", hand: c => c.R.money >= 4 && { form: Math.floor(c.R.money / 4) } },
  { k: "favourite", n: "Crowd Favourite", c: 6, d: "Gains +1 Form every fixture you win", grow: 1, hand: (c, s) => s.x > 0 && { form: s.x } },
  { k: "longball", n: "Long-Ball Merchant", c: 5, d: "×2 Form if you play 3 cards or fewer", hand: c => c.played.length <= 3 && { mult: 2 } },
  { k: "flair", n: "Continental Flair", c: 6, d: "+3 Form for every different nation scored", hand: c => ({ form: 3 * new Set(c.sc.map(x => x.nat)).size }) },
  { k: "wonderkid", n: "Wonderkid Hunter", c: 5, d: "Players born 2000 or later: +40 Attack when scored", card: x => x.by >= 2000 && { att: 40 } },
  { k: "oldies", n: "Golden Oldies", c: 5, d: "Players born before 1980: +4 Form when scored", card: x => x.by && x.by < 1980 && { form: 4 } },
  { k: "nine", n: "Classic No. 9", c: 5, d: "Every 9 scored: ×1.5 Form", card: x => x.r === 9 && { mult: 1.5 } },
  { k: "tifo", n: "Tifo Display", c: 4, d: "+80 Attack if you play 5 cards", hand: c => c.played.length === 5 && { att: 80 } },
  { k: "var", n: "VAR Lottery", c: 5, d: "1 in 3 chance of ×4 Form", hand: c => c.rnd() < 1 / 3 && { mult: 4 } }
];
const STAFF_BY = Object.fromEntries(STAFF.map(s => [s.k, s]));

/* ---------- tactics: one-off cards, used on the players you've selected ---------- */
const TACTICS = [
  { k: "loan", n: "Loan Deal", d: "Up to 3 selected players join the club of the leftmost one", min: 2, max: 3 },
  { k: "train", n: "Extra Training", d: "Up to 2 selected players go up one number", min: 1, max: 2 },
  { k: "free", n: "Free Transfer", d: "Release up to 2 selected players from your deck for good", min: 1, max: 2 },
  { k: "twin", n: "Like-for-Like", d: "Sign a copy of 1 selected player", min: 1, max: 1 },
  { k: "arm", n: "The Armband", d: "1 selected player becomes captain: +30 Attack when scored", min: 1, max: 1 },
  { k: "boot", n: "Golden Boot", d: "1 selected player: ×1.5 Form when scored", min: 1, max: 1 },
  { k: "star", n: "Star Man", d: "Up to 2 selected players: +4 Form when scored", min: 1, max: 2 },
  { k: "sponsor", n: "Sponsorship Deal", d: "Doubles your money (up to +£15)", min: 0, max: 0 }
];
const TAC_BY = Object.fromEntries(TACTICS.map(t => [t.k, t]));
const ENH = { arm: ["C", "Captain: +30 Attack"], boot: ["GB", "Golden Boot: ×1.5 Form"], star: ["★", "Star Man: +4 Form"] };

/* ---------- derby twists ---------- */
const TWISTS = [
  { k: "ref", n: "Hostile Ref", d: "Defenders don't score", deb: x => x.p === 1 },
  { k: "mark", n: "Man-Marking", d: "Forwards don't score", deb: x => x.p === 3 },
  { k: "overrun", n: "Midfield Overrun", d: "Midfielders don't score", deb: x => x.p === 2 },
  { k: "away", n: "Away End", d: "Players from your club don't score", deb: (x, R) => x.c === R.clubs[0] },
  { k: "rested", n: "Big Names Rested", d: "Numbers 12–14 don't score", deb: x => x.r >= 12 },
  { k: "bus", n: "They Park the Bus", d: "You must play 5 cards", min5: true },
  { k: "early", n: "Early Kick-Off", d: "One fewer play", plays: -1 },
  { k: "injury", n: "Injury Crisis", d: "Hand size down by one", hand: -1 },
  { k: "waste", n: "Time-Wasting", d: "Only one sub", subsSet: 1 },
  { k: "var", n: "VAR Review", d: "Each hand type only scores once", noRepeat: true },
  { k: "mud", n: "Mud Bath", d: "Every hand's base Attack is halved", halfAtt: true }
];
const TW_BY = Object.fromEntries(TWISTS.map(t => [t.k, t]));

/* ============ data: players by club ============ */
const BD = window.BD,
  KITS = window.BOFFIN_KITS || {};
const SQUADS = (() => {
  const by = {};
  BD.players.forEach((p, i) => {
    const seen = new Set(),
      ss = p[6] || [],
      cs = p[5] || [];
    for (let j = 0; j < ss.length; j += 3) seen.add(ss[j]);
    for (let j = 0; j < cs.length; j += 2) seen.add(cs[j]);
    seen.forEach(c => (by[c] = by[c] || []).push(i));
  });
  const out = {};
  Object.keys(by).forEach(c => {
    if (by[c].length < 13) return;
    out[c] = by[c].sort((a, b) => BD.players[b][4] - BD.players[a][4]);
  });
  return out;
})();
const POOL = Object.keys(SQUADS)
  .map(Number)
  .filter(c => SQUADS[c].length >= 40 && BD.players[SQUADS[c][12]][4] >= 25)
  .sort((a, b) => SQUADS[b].length - SQUADS[a].length);
// kits.js lists the best-known clubs first (Premier League, then Europe), so its order makes a sensible pick list
const KNOWN = Object.keys(KITS)
  .map(n => BD.clubs.indexOf(n))
  .filter(c => POOL.includes(c));
const PICKABLE = KNOWN.slice(0, 20);

/* ============ helpers ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
const fmt = n => Math.round(n).toLocaleString("en-GB");
const hashS = s => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const surname = n => {
  const p = n.split(" ");
  if (p.length === 1) return n;
  const l = p[p.length - 1];
  return p.length > 2 && /^(de|da|van|von|di|le|el|dos|der|ter)$/i.test(p[p.length - 2]) ? p[p.length - 2] + " " + l : l;
};
const initials = n =>
  n
    .replace(/[^A-Za-zÀ-ÿ ]/g, "")
    .split(" ")
    .filter(w => w && !/^(FC|AC|CF|SC|de|of)$/i.test(w))
    .slice(0, 3)
    .map(w => w[0].toUpperCase())
    .join("");
const PAL = [["#1d3fa0", "#f4f4f1"], ["#c8102e", "#f4f4f1"], ["#151515", "#f4f4f1"], ["#0b7a3b", "#f4f4f1"], ["#6b1e7a", "#f4f4f1"], ["#f4f4f1", "#1d3fa0"], ["#f2c230", "#151515"], ["#6cabdd", "#f4f4f1"], ["#7b1f32", "#7fb1e0"], ["#e8721c", "#151515"]];
const kitOf = club => {
  const k = KITS[club];
  if (k) return k;
  const p = PAL[hashS(club) % PAL.length];
  return { b: p[0], t: p[1] };
};
const lum = hex => {
  const n = parseInt((hex || "#888").slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
const pts = r => (r <= 10 ? r : r === 14 ? 11 : 10);
const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  }
};

/* ---------- sound: tiny synthesised blips, off if the browser says no ---------- */
let AC = null,
  muted = !!store.get("dugout.mute");
function beep(f, d = 0.07, type = "square", vol = 0.05) {
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(),
      g = AC.createGain(),
      t = AC.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(AC.destination);
    o.start(t);
    o.stop(t + d + 0.02);
  } catch (e) {}
}
const buzz = ms => {
  try {
    navigator.vibrate && navigator.vibrate(ms);
  } catch (e) {}
};

/* ============ run state ============ */
let R = null; // the run (saved)
let ui = { sel: [], sort: "num", busy: false, shown: null, anim: null };
const save = () => R && store.set("dugout.run", R);

function rnd() {
  // mulberry32 on the run's own state, so a reloaded run carries on the same way
  let t = (R.rs = (R.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = a => a[Math.floor(rnd() * a.length)];
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function mkCard(pi, club, r) {
  const p = BD.players[pi];
  return { id: R.nid++, pi, n: p[0], c: club, r, p: p[2], nat: p[1], by: p[3] ? 1900 + p[3] : 0, e: null };
}

function newRun(myClub) {
  const seed = (Date.now() ^ (Math.random() * 4294967296)) >>> 0;
  R = { v: 1, rs: seed, nid: 1, clubs: [], deck: [], md: 1, fx: 0, money: DG.startMoney, staff: [], tactics: [], lv: {}, used: {}, twists: [], phase: "preview", f: null, shop: null, stats: { best: 0, bestHand: "", won: 0, plays: 0 }, endless: false };
  const others = shuffle(KNOWN.slice(0, 36).filter(c => c !== myClub)).slice(0, 3);
  R.clubs = [myClub, ...others].map(c => BD.clubs[c]);
  [myClub, ...others].forEach(c => {
    SQUADS[c].slice(0, 13).forEach((pi, j) => R.deck.push(mkCard(pi, BD.clubs[c], 14 - j)));
  });
  HAND_ORDER.forEach(k => (R.lv[k] = 1));
  rollTwists();
  save();
  go();
}
function rollTwists() {
  R.twists = [];
  for (let i = 0; i < 8; i++) R.twists.push(pick(TWISTS).k);
}
const card = id => R.deck.find(c => c.id === id);
const twist = () => (R.fx === 2 ? TW_BY[R.twists[(R.md - 1) % 8]] : null);
const target = (md = R.md, fx = R.fx) => {
  const base = md <= 8 ? DG.targets[md - 1] : DG.targets[7] * Math.pow(1.6, md - 8);
  return Math.round((base * DG.fixMult[fx]) / 10) * 10;
};
const divName = (md = R.md) => (md <= 8 ? DIVS[md - 1] : "Endless · Season " + (md - 7));
const opp = (md, fx) => {
  const ids = POOL.filter(c => !R.clubs.includes(BD.clubs[c]));
  return BD.clubs[ids[hashS(R.clubs[0] + md + "/" + fx) % ids.length]];
};
const staffMod = k => R.staff.reduce((a, s) => a + ((STAFF_BY[s.k].mods || {})[k] || 0), 0);

function startFixture() {
  const tw = twist();
  let plays = DG.plays + staffMod("plays") + (tw && tw.plays ? tw.plays : 0),
    subs = tw && tw.subsSet ? tw.subsSet : DG.subs + staffMod("subs"),
    hand = DG.hand + (tw && tw.hand ? tw.hand : 0);
  R.f = { target: target(), score: 0, plays: Math.max(1, plays), subs, subsUsed: 0, handSize: hand, draw: shuffle(R.deck.map(c => c.id)), hand: [], types: [], best: 0 };
  R.phase = "play";
  ui.sel = [];
  drawUp();
  save();
  go();
}
function drawUp() {
  const F = R.f;
  while (F.hand.length < F.handSize && F.draw.length) F.hand.push(F.draw.pop());
}

/* ============ hand evaluation ============ */
function evaluate(cards) {
  const n = cards.length;
  if (!n) return null;
  const byR = {};
  cards.forEach(c => (byR[c.r] = byR[c.r] || []).push(c));
  const groups = Object.values(byR).sort((a, b) => b.length - a.length || b[0].r - a[0].r);
  const flush = n === 5 && cards.every(c => c.c === cards[0].c);
  const rs = cards.map(c => c.r).sort((a, b) => a - b);
  const straight = n === 5 && new Set(rs).size === 5 && rs[4] - rs[0] === 4;
  const g0 = groups[0].length,
    g1 = groups[1] ? groups[1].length : 0;
  if (g0 === 5) return { key: "five", sc: cards };
  if (straight && flush) return { key: "sf", sc: cards };
  if (g0 === 4) return { key: "quads", sc: groups[0] };
  if (g0 === 3 && g1 === 2) return { key: "full", sc: cards };
  if (flush) return { key: "flush", sc: cards };
  if (straight) return { key: "straight", sc: cards };
  if (g0 === 3) return { key: "trips", sc: groups[0] };
  if (g0 === 2 && g1 === 2) return { key: "two", sc: groups[0].concat(groups[1]) };
  if (g0 === 2) return { key: "pair", sc: groups[0] };
  const top = cards.slice().sort((a, b) => b.r - a.r)[0];
  return { key: "high", sc: [top] };
}
const handBase = key => {
  const h = HANDS[key],
    l = R.lv[key] || 1;
  return { att: h[1] + (l - 1) * h[3], form: h[2] + (l - 1) * h[4], lv: l };
};

/* Works out a play step by step, so the scoreboard can tick through it. Uses rnd() (VAR Lottery), so call once per play. */
function scorePlay(played) {
  const F = R.f,
    tw = twist(),
    ev = evaluate(played),
    b = handBase(ev.key);
  let att = tw && tw.halfAtt ? Math.floor(b.att / 2) : b.att,
    form = b.form;
  const steps = [];
  const repeat = tw && tw.noRepeat && F.types.includes(ev.key);
  const ctx = { key: ev.key, sc: ev.sc, played, R, F, rnd };
  const apply = (r, st) => {
    if (!r) return;
    if (r.att) att += r.att;
    if (r.form) form += r.form;
    if (r.mult) form *= r.mult;
    steps.push(Object.assign(st, r, { A: att, M: form }));
  };
  if (!repeat) {
    ev.sc.forEach(x => {
      if (tw && tw.deb && tw.deb(x, R)) return steps.push({ t: "deb", id: x.id, A: att, M: form });
      apply({ att: pts(x.r) }, { t: "card", id: x.id });
      if (x.e === "arm") apply({ att: 30 }, { t: "enh", id: x.id });
      if (x.e === "star") apply({ form: 4 }, { t: "enh", id: x.id });
      if (x.e === "boot") apply({ mult: 1.5 }, { t: "enh", id: x.id });
      R.staff.forEach((s, i) => {
        const S = STAFF_BY[s.k];
        if (S.card) apply(S.card(x, ctx, s), { t: "staff", i, id: x.id });
      });
    });
    R.staff.forEach((s, i) => {
      const S = STAFF_BY[s.k];
      if (S.hand) apply(S.hand(ctx, s), { t: "staff", i });
    });
  }
  const total = repeat ? 0 : Math.floor(att * form);
  return { key: ev.key, sc: ev.sc, base: { att: tw && tw.halfAtt ? Math.floor(b.att / 2) : b.att, form: b.form }, steps, total, repeat };
}

/* ============ rendering ============ */
const SH_BODY = "M34 14 L43 11 Q50 19 57 11 L66 14 L68 40 L70 90 Q50 94 30 90 L32 40 Z",
  SH_SL = "M34 14 L20 21 L10 38 L22 45 L32 34 Z M66 14 L80 21 L90 38 L78 45 L68 34 Z";
let svgN = 0;
function shirt(club, num) {
  const k = kitOf(club),
    id = "s" + ++svgN,
    b = k.b,
    c = k.c || "#f4f4f1",
    pats = [];
  if (k.p === "stripes") for (let x = 6; x < 100; x += 14) pats.push(`<rect x="${x}" width="7" height="100" fill="${c}"/>`);
  else if (k.p === "hoops") for (let y = 22; y < 100; y += 14) pats.push(`<rect y="${y}" width="100" height="7" fill="${c}"/>`);
  else if (k.p === "halves") pats.push(`<rect width="50" height="100" fill="${c}"/>`);
  else if (k.p === "band" || k.p === "hechter") pats.push(`<rect x="38" width="24" height="100" fill="${c}"/>`);
  else if (k.p === "diag") pats.push(`<path d="M0 100 L100 0 L100 100 Z" fill="${c}"/>`);
  const plate = k.p && k.p !== "diag",
    ink = lum(plate ? b : b) > 0.6 ? "#16181b" : "#f6f4ee";
  return `<svg class="kit" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${SH_BODY} ${SH_SL}"/></clipPath></defs><g clip-path="url(#${id})"><rect width="100" height="100" fill="${b}"/>${pats.join("")}${k.s ? `<path d="${SH_SL}" fill="${k.s}"/>` : ""}</g>${plate ? `<rect x="35" y="36" width="30" height="34" rx="4" fill="${b}"/>` : ""}<text x="50" y="66" text-anchor="middle" font-family="'Big Shoulders Display',Impact,sans-serif" font-weight="900" font-size="34" fill="${ink}">${num}</text><path d="${SH_BODY} ${SH_SL}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/></svg>`;
}
function cardHTML(x, cls = "", extra = "") {
  const k = kitOf(x.c),
    tw = R.phase === "play" ? twist() : null,
    deb = tw && tw.deb && tw.deb(x, R);
  return `<div class="pc ${cls}${deb ? " deb" : ""}" data-id="${x.id}" style="--kb:${k.b};--kt:${k.s || k.c || k.t || "#f4f4f1"}" ${extra}>
<div class="pc-top"><b>${x.r}</b><span>${POS[x.p]}</span></div>${shirt(x.c, x.r)}
<div class="pc-nm">${esc(surname(x.n))}</div><div class="pc-cl">${esc(initials(x.c))}</div>${x.e ? `<i class="enh e-${x.e}">${ENH[x.e][0]}</i>` : ""}</div>`;
}
function staffHTML(s, i, cls = "") {
  const S = STAFF_BY[s.k];
  return `<button class="st ${cls}" data-act="staff" data-v="${i}"><b>${esc(S.n)}</b>${S.grow ? `<em>+${s.x}</em>` : ""}</button>`;
}
function led(v, cls = "") {
  return `<span class="led ${cls}">${v}</span>`;
}

function go() {
  closeSheet();
  if (!R) return renderTitle();
  ({ preview: renderPreview, play: renderPlay, cash: renderCash, shop: renderShop, over: renderOver, champs: renderChamps })[R.phase]();
}

/* ---------- title ---------- */
function renderTitle() {
  const saved = store.get("dugout.run"),
    best = store.get("dugout.best");
  $("#app").innerHTML = `<div class="ti">
<a class="back" href="./">‹ Boffin Matchday</a>
<div class="ti-logo"><small>THE CARD GAME</small><h1>DUG<i>OUT</i></h1><p>Fifty-two real players. Eight matchdays. One gaffer.</p></div>
<div class="ti-fan">${[0, 1, 2, 3, 4].map(i => `<div class="fan f${i}"></div>`).join("")}</div>
${saved && saved.phase !== "over" ? `<button class="btn" data-act="cont">Carry on<small>${esc(saved.clubs[0])} · ${esc(divName(saved.md))} · ${FIXN[saved.fx]}</small></button>` : ""}
<button class="btn ${saved && saved.phase !== "over" ? "line" : ""}" data-act="new">New season</button>
<button class="btn line sm" data-act="how">How it works</button>
${best ? `<p class="ti-best mono">BEST: ${esc(best.div)} · TOP PLAY ${fmt(best.top)}</p>` : ""}
<button class="mute mono" data-act="mute">${muted ? "SOUND OFF" : "SOUND ON"}</button>
</div>`;
  // the fan of cards on the title uses five real players from the biggest club
  const fans = document.querySelectorAll(".fan");
  const tmp = R;
  R = { phase: "title", clubs: [] };
  const c0 = PICKABLE[0];
  fans.forEach((f, i) => {
    const pi = SQUADS[c0][i * 2];
    const p = BD.players[pi];
    f.innerHTML = cardHTML({ id: 0, n: p[0], c: BD.clubs[c0], r: 14 - i * 2, p: p[2], e: null });
  });
  R = tmp;
}
function renderClubPick() {
  $("#app").innerHTML = `<div class="pick"><div class="hdr"><button class="back" data-act="home">‹</button><h2>Pick your club</h2></div>
<p class="note">Your club's top thirteen go in the deck, plus three other clubs drawn at random. Numbers 2–14 go by how well known each player is: 14 is the biggest name.</p>
<div class="clubs">${PICKABLE.map(c => {
    const n = BD.clubs[c],
      k = kitOf(n);
    return `<button class="club" data-act="club" data-v="${c}" style="--kb:${k.b};--kt:${k.s || k.c || k.t || "#f4f4f1"}"><span class="sw"></span>${esc(n)}</button>`;
  }).join("")}</div></div>`;
}

/* ---------- fixture preview ---------- */
function renderPreview() {
  const tw = TW_BY[R.twists[(R.md - 1) % 8]];
  $("#app").innerHTML = `<div class="pv">${topBar()}
<div class="pv-hd"><span class="eyebrow">Matchday ${R.md}</span><h1>${esc(divName())}</h1></div>
<div class="fixes">${[0, 1, 2]
    .map(fx => {
      const st = fx < R.fx ? "done" : fx === R.fx ? "on" : "";
      return `<div class="fx panel ${st}"><div class="fx-l"><span class="eyebrow">${FIXN[fx]}</span><b>v ${esc(opp(R.md, fx))}</b>${fx === 2 ? `<p class="tw"><i>${esc(tw.n)}</i> ${esc(tw.d)}</p>` : ""}</div><div class="fx-r">${st === "done" ? `<span class="mono won">WON</span>` : `${led(fmt(target(R.md, fx)), "sm")}<small class="mono">+£${DG.reward[fx]}</small>`}</div></div>`;
    })
    .join("")}</div>
<button class="btn" data-act="kick">Kick off<small>${FIXN[R.fx]} · beat ${fmt(target())}</small></button></div>`;
}
function topBar() {
  return `<div class="tb"><button class="back" data-act="home" aria-label="Menu">‹</button><span class="mono tb-m">£${R.money}</span><span class="sp"></span><span class="mono tb-d">MD ${R.md} · ${esc(R.clubs[0])}</span><button class="tb-i" data-act="info" aria-label="Your hands">≡</button></div>`;
}

/* ---------- the match ---------- */
function sortedHand() {
  const h = R.f.hand.map(card);
  if (ui.sort === "num") h.sort((a, b) => b.r - a.r || R.clubs.indexOf(a.c) - R.clubs.indexOf(b.c));
  else h.sort((a, b) => (R.clubs.indexOf(a.c) + 9) % 99 - (R.clubs.indexOf(b.c) + 9) % 99 || a.c.localeCompare(b.c) || b.r - a.r);
  return h;
}
function renderPlay() {
  const F = R.f,
    tw = twist();
  $("#app").innerHTML = `<div class="pl">
<div class="sb"><button class="back" data-act="home" aria-label="Menu">‹</button>
<div class="sb-fx"><span class="eyebrow">${FIXN[R.fx]} · ${esc(divName())}</span><b>v ${esc(opp(R.md, R.fx))}</b></div>
<div class="sb-n"><span class="eyebrow">TARGET</span>${led(fmt(F.target), "sm dim")}</div><div class="sb-n"><span class="eyebrow">SCORE</span>${led(fmt(F.score), "sm")}</div></div>
${tw ? `<div class="twb"><i>${esc(tw.n)}</i> ${esc(tw.d)}</div>` : ""}
<div class="stat"><span>PLAYS <b class="mono" id="plays">${F.plays}</b></span><span>SUBS <b class="mono" id="subs">${F.subs}</b></span><span>£<b class="mono">${R.money}</b></span><span class="sp"></span><span>DECK <b class="mono">${F.draw.length}</b>/${R.deck.length}</span><button class="tb-i" data-act="info" aria-label="Your hands">≡</button></div>
<div class="staff">${slotsHTML()}</div>
<button class="ro" data-act="info" id="ro"></button>
<div class="zone" id="zone"><p class="zone-t">${F.score >= F.target ? "" : "Pick up to five players"}</p></div>
<div class="hand" id="hand"></div>
<div class="acts"><button class="btn line sm" data-act="sort">${ui.sort === "num" ? "BY CLUB" : "BY NUMBER"}</button><button class="btn sm sub" data-act="sub" id="bsub">SUB</button><button class="btn sm play" data-act="play" id="bplay">PLAY</button></div>
</div>`;
  renderHand();
  renderReadout();
}
function slotsHTML() {
  const s = [];
  for (let i = 0; i < DG.staffSlots; i++) s.push(R.staff[i] ? staffHTML(R.staff[i], i) : `<span class="st empty">STAFF</span>`);
  const t = [];
  for (let i = 0; i < DG.tacticSlots; i++) t.push(R.tactics[i] ? `<button class="tc" data-act="tac" data-v="${i}"><b>${esc(TAC_BY[R.tactics[i]].n)}</b></button>` : `<span class="tc empty">TACTIC</span>`);
  return `<div class="st-row">${s.join("")}</div><div class="tc-row">${t.join("")}</div>`;
}
function renderHand() {
  const el = $("#hand");
  if (!el) return;
  const h = sortedHand(),
    W = el.clientWidth || 340,
    cw = Math.min(86, W / 4.4),
    step = h.length > 1 ? Math.min(cw + 4, (W - cw) / (h.length - 1)) : 0,
    off = (W - (cw + step * (h.length - 1))) / 2;
  el.style.setProperty("--cw", cw + "px");
  el.innerHTML = h.map(x => cardHTML(x, ui.sel.includes(x.id) ? "sel" : "", `data-act="card" data-v="${x.id}"`)).join("");
  // fan them out: position, a slight tilt and an arc
  const mid = (h.length - 1) / 2;
  el.querySelectorAll(".pc").forEach((c, i) => {
    c.style.left = off + i * step + "px";
    c.style.setProperty("--rot", (i - mid) * 2.2 + "deg");
    c.style.setProperty("--dy", (i - mid) * (i - mid) * 0.9 + "px");
    c.style.zIndex = i + 1;
  });
  const bp = $("#bplay"),
    bs = $("#bsub"),
    tw = twist();
  if (bp) bp.disabled = ui.busy || !ui.sel.length || (tw && tw.min5 && ui.sel.length !== 5 && R.f.hand.length >= 5);
  if (bs) bs.disabled = ui.busy || !ui.sel.length || R.f.subs < 1;
}
function renderReadout(over) {
  const el = $("#ro");
  if (!el) return;
  if (over) return (el.innerHTML = over);
  const sel = ui.sel.map(card);
  if (!sel.length) {
    el.innerHTML = `<span class="ro-h">—</span><span class="ro-s">${led("0")}<i>×</i>${led("0", "fm")}</span>`;
    return;
  }
  const ev = evaluate(sel),
    b = handBase(ev.key),
    tw = twist();
  const rep = tw && tw.noRepeat && R.f.types.includes(ev.key);
  el.innerHTML = `<span class="ro-h">${esc(HANDS[ev.key][0])}<small>LVL ${b.lv}${rep ? " · ALREADY USED" : ""}</small></span><span class="ro-s">${led(tw && tw.halfAtt ? Math.floor(b.att / 2) : b.att)}<i>×</i>${led(b.form, "fm")}</span>`;
}

function toggleCard(id) {
  if (ui.busy) return;
  const i = ui.sel.indexOf(id);
  if (i >= 0) ui.sel.splice(i, 1);
  else if (ui.sel.length < 5) ui.sel.push(id);
  else return buzz(20);
  beep(i >= 0 ? 420 : 620, 0.04, "triangle", 0.04);
  renderHand();
  renderReadout();
}

function doSub() {
  const F = R.f;
  if (ui.busy || !ui.sel.length || F.subs < 1) return;
  F.subs--;
  F.subsUsed++;
  F.hand = F.hand.filter(id => !ui.sel.includes(id));
  ui.sel = [];
  drawUp();
  beep(300, 0.08, "sawtooth", 0.03);
  save();
  renderPlay();
}

const wait = ms => new Promise(r => setTimeout(r, ms));
async function doPlay() {
  const F = R.f,
    tw = twist();
  if (ui.busy || !ui.sel.length) return;
  if (tw && tw.min5 && ui.sel.length !== 5 && F.hand.length >= 5) return buzz(30);
  ui.busy = true;
  const handOrder = sortedHand().map(c => c.id);
  const played = handOrder.filter(id => ui.sel.includes(id)).map(card);
  const res = scorePlay(played);
  F.hand = F.hand.filter(id => !ui.sel.includes(id));
  ui.sel = [];
  F.plays--;
  F.types.push(res.key);
  R.stats.plays++;
  // show the played cards in the zone
  renderHand();
  const zone = $("#zone");
  zone.innerHTML = `<div class="played">${played.map(x => cardHTML(x, res.sc.includes(x) ? "in" : "out")).join("")}</div>`;
  $("#plays").textContent = F.plays;
  renderReadout(`<span class="ro-h">${esc(HANDS[res.key][0])}<small>LVL ${R.lv[res.key]}${res.repeat ? " · ALREADY USED: SCORES 0" : ""}</small></span><span class="ro-s">${led(res.base.att, "")}<i>×</i>${led(res.base.form, "fm")}</span>`);
  const leds = () => $("#ro").querySelectorAll(".led");
  await wait(380);
  for (const st of res.steps) {
    const tgt = st.id ? zone.querySelector(`.pc[data-id="${st.id}"]`) : null;
    const stEl = st.t === "staff" ? document.querySelectorAll(".st-row .st")[st.i] : null;
    let label = "",
      cls = "";
    if (st.t === "deb") (label = "NO GOAL"), (cls = "bad");
    else if (st.mult) (label = "×" + st.mult), (cls = "x");
    else if (st.form) (label = "+" + st.form + " FORM"), (cls = "f");
    else if (st.att) (label = "+" + st.att), (cls = "a");
    if (stEl) {
      stEl.classList.remove("hit");
      void stEl.offsetWidth;
      stEl.classList.add("hit");
    }
    const host = tgt || stEl;
    if (host) {
      if (tgt) {
        tgt.classList.remove("pop");
        void tgt.offsetWidth;
        tgt.classList.add("pop");
      }
      const f = document.createElement("span");
      f.className = "float " + cls;
      f.textContent = label;
      host.appendChild(f);
      setTimeout(() => f.remove(), 900);
    }
    const L = leds();
    L[0].textContent = fmt(st.A);
    L[1].textContent = fmt(Math.round(st.M * 10) / 10);
    beep(st.t === "deb" ? 160 : st.mult ? 880 : st.form ? 720 : 520 + Math.min(st.A, 400), 0.06, st.mult ? "square" : "triangle", 0.05);
    await wait(st.t === "staff" ? 330 : 260);
  }
  // the total
  await wait(200);
  const before = F.score;
  F.score += res.total;
  if (res.total > R.stats.best) (R.stats.best = res.total), (R.stats.bestHand = HANDS[res.key][0]);
  if (res.total > F.best) F.best = res.total;
  renderReadout(`<span class="ro-h tot">${res.repeat ? "VAR: NO GOAL" : esc(HANDS[res.key][0])}</span><span class="ro-s">${led(fmt(res.total), "big")}</span>`);
  beep(res.total > 0 ? 990 : 140, 0.18, "square", 0.06);
  buzz(res.total >= F.target / 2 ? 60 : 25);
  const sc = document.querySelector(".sb-n:last-of-type .led");
  const t0 = performance.now();
  await new Promise(done => {
    const tick = t => {
      const k = Math.min(1, (t - t0) / 500);
      sc.textContent = fmt(before + res.total * k);
      k < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
  await wait(450);
  ui.busy = false;
  if (F.score >= F.target) return winFixture();
  if (F.plays <= 0) return loseRun();
  drawUp();
  save();
  renderPlay();
}

function winFixture() {
  const F = R.f;
  R.stats.won++;
  R.staff.forEach(s => {
    if (STAFF_BY[s.k].grow) s.x = (s.x || 0) + STAFF_BY[s.k].grow;
  });
  const lines = [[`${FIXN[R.fx]} won`, DG.reward[R.fx]]];
  if (F.plays > 0) lines.push([`${F.plays} play${F.plays > 1 ? "s" : ""} to spare`, F.plays]);
  const extra = R.staff.reduce((a, s) => a + (STAFF_BY[s.k].win ? STAFF_BY[s.k].win() : 0), 0);
  if (extra) lines.push(["Chief Scout", extra]);
  const intr = Math.min(DG.interestMax, Math.floor(R.money / DG.interestPer));
  if (intr) lines.push([`Interest (£1 per £${DG.interestPer} held, up to £${DG.interestMax})`, intr]);
  R.cash = { lines, score: F.score, target: F.target, best: F.best };
  R.phase = "cash";
  beep(660, 0.1);
  setTimeout(() => beep(880, 0.1), 110);
  setTimeout(() => beep(1320, 0.2), 220);
  save();
  go();
}
function renderCash() {
  const c = R.cash,
    tot = c.lines.reduce((a, l) => a + l[1], 0);
  const last = R.fx === 2 && R.md === 8 && !R.endless;
  $("#app").innerHTML = `<div class="cash">${topBar()}
<div class="ft"><span class="eyebrow">Full time · ${FIXN[R.fx]}</span><h1>WON</h1><p class="mono">${fmt(c.score)} <span>v</span> ${fmt(c.target)}</p></div>
<div class="panel pad lines">${c.lines.map(l => `<div><span>${esc(l[0])}</span><b class="mono">+£${l[1]}</b></div>`).join("")}<div class="totl"><span>Into the kitty</span><b class="mono">+£${tot}</b></div></div>
<button class="btn" data-act="collect">${last ? "Lift the trophy" : "Transfer window"}<small>Collect £${tot}</small></button></div>`;
}
function collect() {
  const tot = R.cash.lines.reduce((a, l) => a + l[1], 0);
  R.money += tot;
  R.cash = null;
  if (R.fx === 2 && R.md === 8 && !R.endless) {
    R.phase = "champs";
    saveBest();
    save();
    return go();
  }
  R.phase = "shop";
  R.shop = null;
  save();
  go();
}

function loseRun() {
  R.phase = "over";
  saveBest();
  save();
  beep(220, 0.25, "sawtooth", 0.05);
  setTimeout(() => beep(150, 0.4, "sawtooth", 0.05), 260);
  buzz([80, 60, 120]);
  go();
}
function saveBest() {
  const b = store.get("dugout.best") || { md: 0, top: 0, div: "" };
  const reached = R.md + (R.phase === "champs" ? 1 : 0);
  if (reached > b.md || (reached === b.md && R.stats.best > b.top)) store.set("dugout.best", { md: reached, top: Math.max(b.top, R.stats.best), div: R.phase === "champs" ? "Champions" : divName() });
  else if (R.stats.best > b.top) store.set("dugout.best", Object.assign(b, { top: R.stats.best }));
}
function renderOver() {
  const F = R.f || { score: 0, target: 0 };
  $("#app").innerHTML = `<div class="over"><div class="ft bad"><span class="eyebrow">${FIXN[R.fx]} · ${esc(divName())}</span><h1>SACKED</h1><p class="mono">${fmt(F.score)} <span>v</span> ${fmt(F.target)}</p></div>
<p class="note big">${esc(sackLine())}</p>
<div class="panel pad lines"><div><span>Reached</span><b class="mono">MD ${R.md} · ${esc(divName())}</b></div><div><span>Fixtures won</span><b class="mono">${R.stats.won}</b></div><div><span>Best play</span><b class="mono">${fmt(R.stats.best)}${R.stats.bestHand ? " · " + esc(R.stats.bestHand) : ""}</b></div><div><span>Staff</span><b>${R.staff.map(s => esc(STAFF_BY[s.k].n)).join(", ") || "None"}</b></div></div>
<button class="btn" data-act="new">New season</button><a class="btn line" href="./">Back to Boffin Matchday</a></div>`;
}
const SACK = ["The board's statement thanked you for your efforts. Nobody read past that line.", "Vote of confidence on Tuesday. Gone by Friday. Football.", "The fans had a banner made. It wasn't a nice one.", "Mutual consent, apparently. It wasn't very mutual.", "You'll be on the telly by Sunday, explaining what went wrong."];
const sackLine = () => SACK[(R.md + R.stats.plays) % SACK.length];
function renderChamps() {
  $("#app").innerHTML = `<div class="over"><div class="ft"><span class="eyebrow">The Final · ${esc(R.clubs[0])}</span><h1>CHAMPIONS</h1><p class="mono">EIGHT MATCHDAYS · ${R.stats.won} WINS</p></div>
<p class="note big">From Sunday League to lifting it. They'll name a stand after you. Probably the away end, but still.</p>
<div class="panel pad lines"><div><span>Best play</span><b class="mono">${fmt(R.stats.best)}${R.stats.bestHand ? " · " + esc(R.stats.bestHand) : ""}</b></div><div><span>Staff</span><b>${R.staff.map(s => esc(STAFF_BY[s.k].n)).join(", ") || "None"}</b></div></div>
<button class="btn" data-act="endless">Keep going<small>Endless mode: the targets keep climbing</small></button><button class="btn line" data-act="new">New season</button></div>`;
}

/* ---------- transfer window ---------- */
function rollShop(keepPack) {
  const owned = new Set(R.staff.map(s => s.k));
  const pool = STAFF.filter(s => !owned.has(s.k));
  const staff = shuffle(pool.slice()).slice(0, 2).map(s => ({ t: "staff", k: s.k, c: s.c }));
  const items = [0, 1].map(() => {
    if (rnd() < 0.55) {
      const k = pick(HAND_ORDER.filter(h => h !== "five" || R.lv.five > 1 || rnd() < 0.15));
      return { t: "drill", k, c: DG.drillCost };
    }
    return { t: "tac", k: pick(TACTICS).k, c: DG.tacticCost };
  });
  const old = R.shop;
  R.shop = { items: staff.concat(items), rr: old ? old.rr : DG.reroll, pack: keepPack && old ? old.pack : { c: DG.packCost, bought: false } };
}
function renderShop() {
  if (!R.shop) rollShop();
  const sh = R.shop;
  const next = R.fx === 2 ? `Matchday ${R.md + 1}` : FIXN[R.fx + 1];
  $("#app").innerHTML = `<div class="shop">${topBar()}
<div class="pv-hd"><span class="eyebrow">Between fixtures</span><h1>Transfer window</h1></div>
<div class="staff">${slotsHTML()}</div>
<div class="items">${sh.items
    .map((it, i) => {
      if (!it) return `<div class="item gone panel"><span class="mono">SOLD</span></div>`;
      let nm, d, tag;
      if (it.t === "staff") (nm = STAFF_BY[it.k].n), (d = STAFF_BY[it.k].d), (tag = "STAFF");
      else if (it.t === "drill") {
        const b = handBase(it.k),
          h = HANDS[it.k];
        (nm = DRILL[it.k]), (d = `Levels up ${h[0]} to ${b.lv + 1}: ${b.att}×${b.form} → ${b.att + h[3]}×${b.form + h[4]}`), (tag = "DRILL");
      } else (nm = TAC_BY[it.k].n), (d = TAC_BY[it.k].d), (tag = "TACTIC");
      const can = R.money >= it.c && !(it.t === "staff" && R.staff.length >= DG.staffSlots) && !(it.t === "tac" && R.tactics.length >= DG.tacticSlots);
      return `<button class="item panel t-${it.t}" data-act="buy" data-v="${i}" ${can ? "" : "disabled"}><span class="eyebrow">${tag}</span><b>${esc(nm)}</b><span class="d">${esc(d)}</span><span class="pr mono">£${it.c}</span></button>`;
    })
    .join("")}
<button class="item panel t-pack" data-act="pack" ${sh.pack.bought || R.money < sh.pack.c ? "disabled" : ""}><span class="eyebrow">SCOUTING TRIP</span><b>${sh.pack.bought ? "Done" : "Pick 1 of 3"}</b><span class="d">Sign one of three players for your deck</span><span class="pr mono">£${sh.pack.c}</span></button></div>
${R.staff.length >= DG.staffSlots ? `<p class="note">Staff room's full. Tap one of your staff to sell them and make room.</p>` : ""}
<div class="row2"><button class="btn line sm" data-act="reroll" ${R.money < sh.rr ? "disabled" : ""}>New faces · £${sh.rr}</button><button class="btn line sm" data-act="deck">Squad (${R.deck.length})</button></div>
<button class="btn" data-act="next">Next fixture<small>${esc(next)}</small></button></div>`;
}
function buy(i) {
  const it = R.shop.items[i];
  if (!it || R.money < it.c) return;
  if (it.t === "staff") {
    if (R.staff.length >= DG.staffSlots) return;
    R.staff.push({ k: it.k, x: 0 });
  } else if (it.t === "tac") {
    if (R.tactics.length >= DG.tacticSlots) return;
    R.tactics.push(it.k);
  } else if (it.t === "drill") R.lv[it.k]++;
  R.money -= it.c;
  R.shop.items[i] = null;
  beep(780, 0.08);
  buzz(15);
  save();
  renderShop();
  if (it.t === "drill") toast(`${HANDS[it.k][0]} is now level ${R.lv[it.k]}`);
}
function openPack() {
  const sh = R.shop;
  if (sh.pack.bought || R.money < sh.pack.c) return;
  R.money -= sh.pack.c;
  sh.pack.bought = true;
  // three real players: mostly from your four clubs, sometimes from elsewhere; number weighted to the middle
  const offers = [];
  const usedPi = new Set(R.deck.map(c => c.pi));
  let guard = 0;
  while (offers.length < 3 && guard++ < 200) {
    const own = rnd() < 0.7;
    const ci = own ? BD.clubs.indexOf(pick(R.clubs)) : pick(POOL);
    const sq = SQUADS[ci].slice(0, 60);
    const pi = pick(sq);
    if (usedPi.has(pi) || offers.some(o => o.pi === pi)) continue;
    const r = 2 + Math.floor(((rnd() + rnd()) / 2) * 13);
    const x = mkCard(pi, BD.clubs[ci], Math.min(14, r));
    if (rnd() < 0.15) x.e = pick(["arm", "star", "boot"]);
    offers.push(x);
  }
  R.offers = offers;
  save();
  sheet(`<h3>Scouting trip</h3><p class="note">Sign one. The others go elsewhere.</p><div class="offers">${offers.map(x => `<button class="offer" data-act="sign" data-v="${x.id}">${cardHTML(x)}<span class="mono">${esc(x.c)}</span></button>`).join("")}</div><button class="btn line sm" data-act="skip">Pass on all three</button>`);
}
function sign(id) {
  const x = (R.offers || []).find(o => o.id === id);
  if (x) R.deck.push(x);
  R.offers = null;
  save();
  closeSheet();
  renderShop();
  if (x) toast(`${x.n} signs`);
}
function nextFixture() {
  R.shop = null;
  if (R.fx === 2) {
    R.md++;
    R.fx = 0;
    if (R.md > 8 && (R.md - 1) % 8 === 0) rollTwists();
  } else R.fx++;
  R.phase = "preview";
  save();
  go();
}

/* ---------- sheets: staff, tactics, hand levels, squad ---------- */
function sheet(html) {
  const s = $("#sheet");
  s.innerHTML = `<div class="sh-bg" data-act="close"></div><div class="sh-in">${html}</div>`;
  s.hidden = false;
}
function closeSheet() {
  const s = $("#sheet");
  if (s) (s.hidden = true), (s.innerHTML = "");
}
let toastT;
function toast(t) {
  let el = $(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = t;
  el.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("on"), 1800);
}
function showStaff(i) {
  const s = R.staff[i],
    S = STAFF_BY[s.k],
    val = Math.floor(S.c / 2);
  sheet(`<span class="eyebrow">Backroom staff · slot ${i + 1}</span><h3>${esc(S.n)}</h3><p class="note big">${esc(S.d)}${S.grow ? ` <b>(now +${s.x})</b>` : ""}</p><p class="note">Staff work left to right, so order matters for the × ones.</p>
<div class="row2">${i > 0 ? `<button class="btn line sm" data-act="mvl" data-v="${i}">‹ Move left</button>` : ""}${R.phase !== "play" || !ui.busy ? `<button class="btn line sm" data-act="sell" data-v="${i}">Sell · £${val}</button>` : ""}</div><button class="btn sm" data-act="close">Done</button>`);
}
function showTactic(i) {
  const t = TAC_BY[R.tactics[i]],
    n = ui.sel.length,
    canUse = R.phase === "play" && !ui.busy && (t.max === 0 || (n >= t.min && n <= t.max));
  const why = R.phase !== "play" ? "Use it during a match." : t.max === 0 ? "" : `Select ${t.min === t.max ? t.min : t.min + "–" + t.max} player${t.max > 1 ? "s" : ""} in your hand first (you have ${n}).`;
  sheet(`<span class="eyebrow">Tactic</span><h3>${esc(t.n)}</h3><p class="note big">${esc(t.d)}</p>${canUse ? "" : `<p class="note">${esc(why)}</p>`}
<div class="row2"><button class="btn line sm" data-act="dropt" data-v="${i}">Sell · £1</button><button class="btn sm" data-act="uset" data-v="${i}" ${canUse ? "" : "disabled"}>Use it</button></div>`);
}
function useTactic(i) {
  const k = R.tactics[i],
    t = TAC_BY[k];
  const sel = sortedHand().filter(c => ui.sel.includes(c.id));
  if (t.max && (sel.length < t.min || sel.length > t.max)) return;
  let msg = "";
  if (k === "loan") {
    const club = sel[0].c;
    sel.slice(1).forEach(c => (c.c = club));
    msg = `On loan at ${club}`;
  } else if (k === "train") {
    sel.forEach(c => (c.r = Math.min(14, c.r + 1)));
    msg = "Sharper in training";
  } else if (k === "free") {
    const ids = sel.map(c => c.id);
    R.deck = R.deck.filter(c => !ids.includes(c.id));
    R.f.hand = R.f.hand.filter(id => !ids.includes(id));
    msg = `Released ${sel.map(c => surname(c.n)).join(" and ")}`;
  } else if (k === "twin") {
    const c = Object.assign({}, sel[0], { id: R.nid++ });
    R.deck.push(c);
    R.f.draw.splice(Math.floor(rnd() * (R.f.draw.length + 1)), 0, c.id);
    msg = `Another ${surname(c.n)} in the deck`;
  } else if (k === "arm" || k === "boot" || k === "star") {
    sel.forEach(c => (c.e = k));
    msg = ENH[k][1];
  } else if (k === "sponsor") {
    const add = Math.min(15, R.money);
    R.money += add;
    msg = `+£${add} from the sponsor`;
  }
  R.tactics.splice(i, 1);
  ui.sel = ui.sel.filter(id => R.deck.some(c => c.id === id));
  if (k === "free") ui.sel = [];
  if (k === "free") drawUp();
  beep(880, 0.1);
  save();
  closeSheet();
  renderPlay();
  toast(msg);
}
function showInfo() {
  sheet(`<span class="eyebrow">${esc(R.clubs.join(" · "))}</span><h3>Your hands</h3><table class="hl"><tr><th>Hand</th><th>LVL</th><th>ATT × FORM</th></tr>${HAND_ORDER.map(k => {
    const b = handBase(k);
    return `<tr><td><b>${esc(HANDS[k][0])}</b><small>${esc(HAND_HELP[k])}</small></td><td class="mono">${b.lv}</td><td class="mono">${b.att} × ${b.form}</td></tr>`;
  }).join("")}</table><p class="note">Score = Attack × Form. Each scored player adds their number to Attack (11–13 add 10, a 14 adds 11). Only the players that make the hand score.</p><button class="btn sm" data-act="close">Done</button>`);
}
function showDeck() {
  const by = {};
  R.deck.forEach(c => (by[c.c] = by[c.c] || []).push(c));
  sheet(`<h3>Squad · ${R.deck.length}</h3><div class="deckv">${Object.keys(by)
    .map(cl => `<div class="dk-cl"><span class="eyebrow">${esc(cl)} · ${by[cl].length}</span><div class="dk-row">${by[cl]
      .sort((a, b) => b.r - a.r)
      .map(c => `<span class="dk" style="--kb:${kitOf(c.c).b}"><b>${c.r}</b>${esc(surname(c.n))}${c.e ? ` <i>${ENH[c.e][0]}</i>` : ""}</span>`)
      .join("")}</div></div>`)
    .join("")}</div><button class="btn sm" data-act="close">Done</button>`);
}
function showHow() {
  sheet(`<h3>How it works</h3><div class="how">
<p><b>Your deck</b> is 52 real players: thirteen from your club and thirteen from each of three others. Each has a number 2–14 (14 is the club's biggest name) and a position.</p>
<p><b>Play</b> up to five at a time to make a hand: a Partnership (pair), Hat-trick (three the same), Passing Move (five in a row), Club Colours (five from one club) and so on.</p>
<p><b>Score</b> = Attack × Form. The hand sets the base; every scored player adds their number to Attack; your staff add more.</p>
<p><b>Beat the target</b> before you run out of plays. Subs swap unwanted players for new ones.</p>
<p><b>Three fixtures a matchday</b>: Cup Tie, League Match, then a Derby with a twist. Eight matchdays from Sunday League to The Final. Lose one and you're sacked.</p>
<p><b>Transfer window</b> after every win: hire backroom staff (up to five), run drills to level up hands, buy tactics, go scouting for new players. Money left in the bank earns interest.</p></div><button class="btn sm" data-act="close">Got it</button>`);
}

/* ============ events ============ */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (!b || b.disabled) return;
  const a = b.dataset.act,
    v = b.dataset.v;
  if (a === "new") return renderClubPick();
  if (a === "club") return newRun(+v);
  if (a === "cont") {
    R = store.get("dugout.run");
    return go();
  }
  if (a === "home") {
    save();
    R = null;
    return renderTitle();
  }
  if (a === "how") return showHow();
  if (a === "mute") {
    muted = !muted;
    store.set("dugout.mute", muted);
    b.textContent = muted ? "SOUND OFF" : "SOUND ON";
    return;
  }
  if (!R) return;
  if (a === "kick") return startFixture();
  if (a === "card") return toggleCard(+v);
  if (a === "play") return doPlay();
  if (a === "sub") return doSub();
  if (a === "sort") {
    ui.sort = ui.sort === "num" ? "club" : "num";
    b.textContent = ui.sort === "num" ? "BY CLUB" : "BY NUMBER";
    return renderHand();
  }
  if (a === "info") return showInfo();
  if (a === "staff") return showStaff(+v);
  if (a === "tac") return showTactic(+v);
  if (a === "uset") return useTactic(+v);
  if (a === "dropt") {
    R.tactics.splice(+v, 1);
    R.money += 1;
    save();
    return go();
  }
  if (a === "sell") {
    const s = R.staff.splice(+v, 1)[0];
    R.money += Math.floor(STAFF_BY[s.k].c / 2);
    save();
    return go();
  }
  if (a === "mvl") {
    const i = +v;
    [R.staff[i - 1], R.staff[i]] = [R.staff[i], R.staff[i - 1]];
    save();
    go();
    return showStaff(i - 1);
  }
  if (a === "close") return closeSheet();
  if (a === "collect") return collect();
  if (a === "buy") return buy(+v);
  if (a === "pack") return openPack();
  if (a === "sign") return sign(+v);
  if (a === "skip") return sign(-1);
  if (a === "reroll") {
    if (R.money < R.shop.rr) return;
    R.money -= R.shop.rr;
    const rr = R.shop.rr + 1;
    rollShop(true);
    R.shop.rr = rr;
    save();
    return renderShop();
  }
  if (a === "deck") return showDeck();
  if (a === "next") return nextFixture();
  if (a === "endless") {
    R.endless = true;
    R.phase = "shop";
    R.shop = null;
    save();
    return go();
  }
});
window.addEventListener("resize", () => R && R.phase === "play" && !ui.busy && renderHand());

/* ---------- start ---------- */
(function boot() {
  const s = store.get("dugout.run");
  if (s && s.v === 1 && s.phase === "play" && location.hash === "#resume") {
    R = s;
    return go();
  }
  renderTitle();
})();
// for tests
window.DUGOUT = { evaluate, HANDS, STAFF, TACTICS, TWISTS, SQUADS, POOL, PICKABLE, get R() { return R; } };
