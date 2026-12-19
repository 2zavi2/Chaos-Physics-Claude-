'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 3000, W = 1600, H = 900, MAXP = 10, DT = 1 / 60;
const HUES = [190, 330, 50, 130, 270, 20, 95, 230, 0, 300];
const MODE_TIME = 10;          // Sekunden pro Physik-Modus
const MODE_WARN = 3;           // Sekunden vor dem Wechsel wird der neue Modus angekündigt
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

const srv = http.createServer((q, s) => {
  if (q.url === '/health') return s.end('ok');
  s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  s.end(html);
});
const wss = new WebSocketServer({ server: srv, maxPayload: 2048 });

// ---------- Physik-Modi (alle MODE_TIME s wechselt einer) ----------
const D = [0, 1500];
const MODES = [
  { id: 'normal', name: 'Normale Physik', sub: 'Ruhe vor dem Sturm', col: '#4cc9f0', g: D, fric: 7, rest: .45, drag: .12, jump: 740 },
  { id: 'moon', name: 'Mondgravitation', sub: 'Hüpf so hoch du kannst', col: '#b8c0ff', g: [0, 380], fric: 6, rest: .65, drag: .05, jump: 560 },
  { id: 'ice', name: 'Eisplatz', sub: 'Bremsen ist überbewertet', col: '#9ef0ff', g: D, fric: .25, rest: .5, drag: .04, jump: 740 },
  { id: 'invert', name: 'Verkehrte Welt', sub: 'Die Decke ist jetzt der Boden', col: '#c77dff', g: [0, -1500], fric: 7, rest: .45, drag: .12, jump: 740 },
  { id: 'zero', name: 'Schwerelosigkeit', sub: 'WASD steuert in alle Richtungen', col: '#7bf1a8', g: [0, 0], fric: 0, rest: .85, drag: .35, jump: 0, free: 1 },
  { id: 'bounce', name: 'Gummi-Chaos', sub: 'Alles federt zurück', col: '#ff70a6', g: [0, 1100], fric: 3, rest: 1, drag: .02, jump: 780 },
  { id: 'heavy', name: 'Schwerlast', sub: 'Jeder Sprung kostet Kraft', col: '#ff9770', g: [0, 3400], fric: 12, rest: .1, drag: .2, jump: 1100 },
  { id: 'wind', name: 'Sturmböen', sub: 'Der Wind schiebt dich weg', col: '#e9ff70', g: D, fric: 7, rest: .45, drag: .1, jump: 740, wind: 1 },
  { id: 'side', name: 'Wandlauf', sub: 'Unten ist jetzt seitlich', col: '#ffd166', g: 'side', fric: 7, rest: .45, drag: .12, jump: 740 },
  { id: 'hole', name: 'Schwarzes Loch', sub: 'Alles stürzt zur Mitte', col: '#9d4edd', g: 'hole', fric: 2, rest: .5, drag: .15, jump: 0, free: 1 },
  { id: 'spin', name: 'Kreisel-Schwerkraft', sub: 'Die Schwerkraft dreht sich', col: '#06d6a0', g: 'spin', fric: 7, rest: .45, drag: .12, jump: 740 },
  { id: 'lava', name: 'Heißer Boden', sub: 'Stehenbleiben tut weh!', col: '#ff5a1f', g: D, fric: 7, rest: .45, drag: .12, jump: 740, lava: 1 },
  { id: 'sticky', name: 'Klebstoff', sub: 'Der Boden lässt dich nicht los', col: '#7cf5c4', g: D, fric: 17, rest: .12, drag: .3, jump: 820 },
  { id: 'rocket', name: 'Raketensprung', sub: 'Ein Sprung bis an den Himmel', col: '#ffb703', g: [0, 640], fric: 5, rest: .5, drag: .04, jump: 1380 },
  { id: 'meteor', name: 'Meteoritensturm', sub: 'Der Himmel fällt auf dich herab', col: '#ff6b6b', g: D, fric: 7, rest: .45, drag: .12, jump: 740, meteors: 1 },
  { id: 'quake', name: 'Erdbeben', sub: 'Der Boden kippt hin und her', col: '#f4a261', g: 'quake', fric: 7, rest: .45, drag: .12, jump: 740 },
];
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), rd = v => Math.round(v * 10) / 10;

// ---------- Atombombe, Coins & Skins ----------
const NUKE_CD = 30, NUKE_FUSE = 1.4, NUKE_R = 420;
const SKINS = [
  { id: 'blob', name: 'Blobby', price: 0, desc: 'Der Klassiker. Ausgewogen und fair.', r: 18, spd: 1, jmp: 1, kb: 1 },
  { id: 'turbo', name: 'Turbo-Toni', price: 4, desc: '+18% Tempo, etwas kleiner.', r: 17, spd: 1.18, jmp: 1, kb: 1 },
  { id: 'spring', name: 'Hüpf-Hannes', price: 6, desc: '+15% Sprungkraft, etwas kleiner.', r: 17, spd: 1, jmp: 1.15, kb: 1 },
  { id: 'tank', name: 'Beton-Bernd', price: 9, desc: '40% weniger Rückstoß, aber größer und langsamer.', r: 23, spd: .9, jmp: .95, kb: .6 },
  { id: 'ghost', name: 'Spuki', price: 12, desc: 'Kleine Hitbox und +6% Tempo.', r: 13, spd: 1.06, jmp: 1, kb: 1 },
  { id: 'goofy', name: 'Goofy Zauberer', price: 20, desc: 'Verrückter Zauberer! Riesig, Zufallssprünge, Chaos.', r: 21, spd: 1.05, jmp: 1, kb: 1.2, goofy: 1 },
];
const COIN_FILE = path.join(__dirname, 'coins.json');
let accounts = {};
try { accounts = JSON.parse(fs.readFileSync(COIN_FILE, 'utf8')) || {}; } catch (e) { accounts = {}; }
let saveT = 0;
function saveAcc() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(COIN_FILE, JSON.stringify(accounts)); } catch (e) { } }, 150); }
function getAcc(key) {
  let a = accounts[key];
  if (!a || typeof a !== 'object') a = accounts[key] = { c: 0, o: ['blob'], s: 'blob' };
  if (!Array.isArray(a.o)) a.o = ['blob'];
  if (!a.o.includes('blob')) a.o.push('blob');
  if (!a.o.includes(a.s)) a.s = 'blob';
  if (typeof a.c !== 'number' || !(a.c >= 0)) a.c = 0;
  return a;
}
const skinOf = id => SKINS.find(s => s.id === id) || SKINS[0];
function applySkin(p) { p.skin = skinOf(p.skin).id; p.sk = skinOf(p.skin); p.r = p.sk.r; }
const skinList = () => SKINS.map(s => ({ id: s.id, name: s.name, price: s.price, desc: s.desc, r: s.r }));

function grav(r, m, x, y) {
  if (m.g === 'side') return [r.dir * 1500, 0];
  if (m.g === 'hole') { const dx = W / 2 - x, dy = H / 2 - y, d = Math.hypot(dx, dy) || 1, k = d < 40 ? d / 40 : 1; return [dx / d * 1300 * k, dy / d * 1300 * k]; }
  if (m.g === 'spin') { const a = Math.PI / 2 + r.mt * 1.1 * r.dir; return [Math.cos(a) * 1500, Math.sin(a) * 1500]; }
  if (m.g === 'quake') { const a = Math.PI / 2 + Math.sin(r.mt * 2.4) * 1.0; return [Math.cos(a) * 1500, Math.sin(a) * 1500]; }
  return m.g;
}

// gemeinsame Bewegung für Spieler (P=true) und Bälle
function phys(e, r, m, dt, P) {
  const [gx, gy] = grav(r, m, e.x, e.y), gl = Math.hypot(gx, gy), nx = gl ? gx / gl : 0, ny = gl ? gy / gl : 0, was = e.gr;
  let ax = gx + (m.wind ? r.dir * 850 : 0), ay = gy;
  if (P) {
    let ix = e.in.x, iy = e.in.y;
    if (gl > 50 && !m.free) { const d = ix * nx + iy * ny; ix -= d * nx; iy -= d * ny; }
    const spd = e.sk ? e.sk.spd : 1;
    const M = (was ? 900 + 1700 * Math.min(1, m.fric / 7) : (m.free ? 1500 : 1300)) * spd;
    ax += ix * M; ay += iy * M;
    if (e.in.j && was && gl > 50 && m.jump) { const jf = e.sk ? (e.sk.goofy ? [.55, 1, 1, 1.75][Math.random() * 4 | 0] : e.sk.jmp) : 1; e.vx -= nx * m.jump * jf; e.vy -= ny * m.jump * jf; }
  }
  e.vx += ax * dt; e.vy += ay * dt;
  if (was && gl > 50) { const f = Math.exp(-Math.min(m.fric, 20) * dt), d = e.vx * nx + e.vy * ny; e.vx = d * nx + (e.vx - d * nx) * f; e.vy = d * ny + (e.vy - d * ny) * f; }
  const dr = Math.exp(-m.drag * dt); e.vx *= dr; e.vy *= dr;
  const sp = Math.hypot(e.vx, e.vy), mx = P ? 1000 * (e.sk ? e.sk.spd : 1) : 1200;
  if (sp > mx) { e.vx *= mx / sp; e.vy *= mx / sp; }
  e.x += e.vx * dt; e.y += e.vy * dt; e.gr = false;
  const R = e.r, rs = m.rest * (P ? 1 : 1.1);
  const wall = (wx, wy) => {
    const vn = e.vx * wx + e.vy * wy;
    if (vn < 0) { const k = -vn < 160 ? 0 : rs; e.vx -= (1 + k) * vn * wx; e.vy -= (1 + k) * vn * wy; }
    if (gl > 50 && -(wx * nx + wy * ny) > .7) e.gr = true;
  };
  if (e.x < R) { e.x = R; wall(1, 0); } if (e.x > W - R) { e.x = W - R; wall(-1, 0); }
  if (e.y < R) { e.y = R; wall(0, 1); } if (e.y > H - R) { e.y = H - R; wall(0, -1); }
}

// ---------- Räume ----------
const rooms = new Map();
function room(name) {
  let r = rooms.get(name);
  if (!r) { r = { name, ps: new Map(), ph: 'lobby', pt: 0, rt: 0, mi: 0, mt: 0, nx: -1, dir: 1, hz: [], hid: 0, sp: 0, ev: [], host: 0, startN: 0, nid: 0, tick: 0, rounds: 3, rn: 0 }; rooms.set(name, r); }
  return r;
}
const send = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
function roster(r) {
  const o = { t: 'roster', host: r.host, rounds: r.rounds, rn: r.rn, l: [...r.ps.values()].map(p => [p.id, p.name, p.hue, p.wins, p.skin]) };
  for (const p of r.ps.values()) send(p.ws, o);
}

function startRound(r) {
  const ps = [...r.ps.values()];
  if (r.ph === 'lobby') { r.rn = 0; ps.forEach(p => { p.wins = 0; }); }
  r.rn++;
  ps.forEach((p, i) => { applySkin(p); Object.assign(p, { x: W * (i + 1) / (ps.length + 1), y: H - 40, vx: 0, vy: 0, lives: 3, inv: 0, alive: true, pl: true, t: 0, gr: false, lv: 0, ncd: 0 }); });
  Object.assign(r, { hz: [], mi: 0, mt: 0, rt: 0, nx: -1, dir: 1, sp: 2, ph: 'count', pt: 4, startN: ps.length, ev: [] });
  roster(r);
}

function goLobby(r) {
  for (const p of r.ps.values()) Object.assign(p, { x: 200 + Math.random() * (W - 400), y: H - 40, vx: 0, vy: 0, lives: 3, inv: 0, alive: true, pl: false, t: 0, gr: false, lv: 0, wins: 0, ncd: 0 });
  Object.assign(r, { ph: 'lobby', pt: 0, hz: [], ev: [], rn: 0, mi: 0, mt: 0, nx: -1 });
  roster(r);
}

function endRound(r) {
  const all = [...r.ps.values()].filter(p => p.pl);
  all.forEach(p => { if (p.alive) p.t = r.rt; });
  all.sort((a, b) => b.t - a.t || b.lives - a.lives);
  const w = r.startN > 1 ? all.find(p => p.alive) : null;
  if (w) {
    w.wins++;
    const a = getAcc(w.key); a.c += 2; saveAcc();
    send(w.ws, { t: 'prof', c: a.c, o: a.o, s: a.s, gain: 2 });
  }
  r.ph = 'over'; r.pt = 6; r.ev = [];
  const final = r.rounds > 0 && r.rn >= r.rounds;
  const o = { t: 'over', w: w ? [w.name, w.hue] : null, solo: r.startN === 1, final, rn: r.rn, rounds: r.rounds, b: all.map(p => [p.name, p.hue, +p.t.toFixed(1), p.alive ? p.lives : 0]) };
  for (const p of r.ps.values()) send(p.ws, o);
  roster(r);
}

function nextMode(r) {
  r.mi = r.nx >= 0 ? r.nx : (r.mi + 1 + (Math.random() * (MODES.length - 1) | 0)) % MODES.length;
  r.nx = -1; r.mt = 0; r.dir = Math.random() < .5 ? -1 : 1;
}

function spawn(r) {
  const m = MODES[r.mi], rock = Math.random() < (m.meteors ? .78 : .4), id = ++r.hid, side = Math.random() * 4 | 0, u = Math.random();
  let x, y;
  if (side === 0) { x = u * W; y = rock ? -40 : 30; } else if (side === 1) { x = u * W; y = rock ? H + 40 : H - 30; }
  else if (side === 2) { x = rock ? -40 : 30; y = u * H; } else { x = rock ? W + 40 : W - 30; y = u * H; }
  const a = Math.atan2(H * (.2 + Math.random() * .6) - y, W * (.2 + Math.random() * .6) - x);
  if (rock) { const s = 480 + Math.random() * 320 + r.rt * 3 + (m.meteors ? 180 : 0); r.hz.push({ id, k: 'rock', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 10 + Math.random() * 9, age: 0 }); }
  else {
    if (r.hz.filter(h => h.k === 'ball').length >= 4 + Math.min(12, r.rt / 12 | 0)) return;
    const s = 200 + Math.random() * 250;
    r.hz.push({ id, k: 'ball', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 15 + Math.random() * 16, age: 0, ttl: 22, gr: false });
  }
}

function hurt(r, p, nx, ny, n) {
  n = n || 1; p.lives -= n; p.inv = 1.6;
  const kb = (p.sk ? p.sk.kb : 1) * (1 + (n - 1) * .4);
  p.vx += nx * 650 * kb; p.vy += ny * 650 * kb;
  r.ev.push(['hit', rd(p.x), rd(p.y), p.id, n]);
  if (p.lives <= 0) { p.alive = false; p.t = r.rt; r.ev.push(['die', rd(p.x), rd(p.y), p.hue]); }
}

function detonate(r, h) {
  const R = h.rad; h.age = 999;
  r.ev.push(['nuke', rd(h.x), rd(h.y), R]);
  for (const o of r.hz) {
    if (o === h || o.k === 'ball' && o.age >= o.ttl) continue;
    if (o.k === 'nuke') { if (o.age < 900 && Math.hypot(o.x - h.x, o.y - h.y) <= R) o.age = Math.max(o.age, o.fuse); continue; }
    if (Math.hypot(o.x - h.x, o.y - h.y) <= R + o.r) { o.age = 999; r.ev.push(['boom', rd(o.x), rd(o.y), rd(o.r || 20)]); }
  }
  for (const p of r.ps.values()) {
    if (!p.alive || !p.pl) continue;
    const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy);
    if (d <= R + p.r && p.inv <= 0) hurt(r, p, dx / (d || 1), dy / (d || 1), 2);
  }
}

function tickRoom(r) {
  const dt = DT, m = MODES[r.mi]; r.tick++;
  const live = [...r.ps.values()].filter(p => p.alive);
  for (const p of live) { phys(p, r, m, dt, true); if (p.inv > 0) p.inv -= dt; }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j]; let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy), mn = a.r + b.r;
    if (d < mn && d > 0) {
      dx /= d; dy /= d; const o = (mn - d) / 2; a.x -= dx * o; a.y -= dy * o; b.x += dx * o; b.y += dy * o;
      const vr = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
      if (vr < 0) { const k = -1.7 * vr / 2; a.vx -= k * dx; a.vy -= k * dy; b.vx += k * dx; b.vy += k * dy; }
    }
  }
  if (r.ph === 'count') { r.pt -= dt; if (r.pt <= 0) r.ph = 'playing'; }
  else if (r.ph === 'over') {
    r.pt -= dt;
    if (r.pt <= 0 && r.ps.size) {
      if (r.rounds > 0 && r.rn >= r.rounds) goLobby(r);
      else startRound(r);
    }
  }
  else if (r.ph === 'playing') {
    r.rt += dt; r.mt += dt;
    if (r.mt >= MODE_TIME - MODE_WARN && r.nx < 0) { do r.nx = Math.random() * MODES.length | 0; while (r.nx === r.mi); }
    if (r.mt >= MODE_TIME) nextMode(r);
    for (const p of r.ps.values()) if (p.ncd > 0) p.ncd = Math.max(0, p.ncd - dt);
    for (const p of live) if (p.sk && p.sk.goofy && Math.random() < dt * 1.3) { p.vx += (Math.random() * 2 - 1) * 320; p.vy += (Math.random() * 2 - 1) * 320; }
    r.sp -= dt; if (r.sp <= 0) { r.sp = Math.max(.45, (m.meteors ? 1.2 : 2.2) - r.rt * .025); spawn(r); }
  }
  for (const h of r.hz) {
    h.age += dt;
    if (h.k === 'ball') phys(h, r, m, dt, false);
    else if (h.k === 'nuke') { if (h.age >= h.fuse && h.age < 900) detonate(r, h); }
    else { h.x += h.vx * dt; h.y += h.vy * dt; }
  }
  r.hz = r.hz.filter(h => h.k === 'ball' ? h.age < h.ttl : h.k === 'nuke' ? h.age < h.fuse : (h.age < 9 && h.x > -120 && h.x < W + 120 && h.y > -120 && h.y < H + 120));
  if (r.ph === 'playing') {
    for (const p of live) {
      if (!p.alive) continue;
      if (p.inv <= 0) for (const h of r.hz) {
        if (h.k === 'nuke') continue;
        const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1;
        if (d < p.r + h.r * .9) {
          hurt(r, p, dx / d, dy / d);
          if (h.k === 'rock') h.age = 99; else { h.vx -= dx / d * 300; h.vy -= dy / d * 300; }
          break;
        }
      }
      if (m.lava && p.gr && p.alive) { p.lv += dt; if (p.lv > .6 && p.inv <= 0) { p.lv = 0; hurt(r, p, 0, 0); } }
      else p.lv = Math.max(0, p.lv - dt * 2);
    }
    const al = [...r.ps.values()].filter(p => p.alive).length;
    if (r.startN > 1 ? al <= 1 : al === 0) endRound(r);
  }
  if (r.tick % 2 === 0) snap(r);
}

function snap(r) {
  const m = MODES[r.mi], g = grav(r, m, W / 2, H / 2), gl = Math.hypot(g[0], g[1]);
  const o = {
    t: 's', ph: r.ph, pt: +r.pt.toFixed(1), m: r.mi, nx: r.nx, mt: +r.mt.toFixed(2), rt: +r.rt.toFixed(1), dir: r.dir,
    ml: MODE_TIME, mw: MODE_WARN, rn: r.rn, rounds: r.rounds,
    g: gl > 1 ? [+(g[0] / gl).toFixed(2), +(g[1] / gl).toFixed(2)] : [0, 0],
    p: [...r.ps.values()].filter(p => p.alive).map(p => [p.id, rd(p.x), rd(p.y), Math.round(p.vx), Math.round(p.vy), p.lives, (p.inv > 0 ? 2 : 0) | (p.gr ? 4 : 0), Math.ceil(Math.max(0, p.ncd || 0) * 10) / 10]),
    h: r.hz.map(h => [h.id, h.k === 'ball' ? 0 : h.k === 'nuke' ? 2 : 1, rd(h.x), rd(h.y), rd(h.r), Math.round(h.vx), Math.round(h.vy), +(h.age || 0).toFixed(2)]),
    ev: r.ev,
  };
  r.ev = [];
  const s = JSON.stringify(o);
  for (const p of r.ps.values()) if (p.ws.readyState === 1) p.ws.send(s);
}

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[<>&"]/g, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

// ---------- Verbindungen ----------
wss.on('connection', ws => {
  let r = null, p = null;
  ws.on('message', buf => {
    let d; try { d = JSON.parse(buf); } catch (e) { return; }
    if (d.t === 'who') {
      const key = cleanText(d.name, 14).toLowerCase();
      if (!key) { send(ws, { t: 'prof', c: 0, o: ['blob'], s: 'blob' }); return; }
      const a = getAcc(key);
      send(ws, { t: 'prof', c: a.c, o: a.o, s: a.s, skins: skinList() });
    } else if (d.t === 'skin') {
      const key = p ? p.key : cleanText(d.name, 14).toLowerCase();
      const k = SKINS.find(s => s.id === String(d.id));
      if (!key || !k) return;
      const a = getAcc(key);
      if (!a.o.includes(k.id)) {
        if (a.c < k.price) { send(ws, { t: 'prof', c: a.c, o: a.o, s: a.s }); return; }
        a.c -= k.price; a.o.push(k.id);
      }
      a.s = k.id; saveAcc();
      send(ws, { t: 'prof', c: a.c, o: a.o, s: a.s });
      if (p) { p.skin = k.id; applySkin(p); roster(r); }
    } else if (d.t === 'nuke' && p && r && r.ph === 'playing' && p.alive && p.pl && p.ncd <= 0) {
      p.ncd = NUKE_CD;
      r.hz.push({ id: ++r.hid, k: 'nuke', x: p.x, y: p.y, vx: 0, vy: 0, r: 30, rad: NUKE_R, fuse: NUKE_FUSE, age: 0 });
    } else if (d.t === 'join' && !p) {
      const name = cleanText(d.name, 14) || 'Spieler';
      const rn = cleanText(d.room, 20).toLowerCase().replace(/[^a-z0-9äöüß_-]/g, '') || 'klasse';
      const rr = room(rn);
      if (rr.ps.size >= MAXP) { send(ws, { t: 'full' }); ws.close(); return; }
      r = rr;
      const used = new Set([...r.ps.values()].map(q => q.hue)), hue = HUES.find(h => !used.has(h)) ?? 0, lobby = r.ph === 'lobby';
      const key = name.toLowerCase(), a = getAcc(key);
      p = { id: ++r.nid, ws, key, skin: a.s, sk: SKINS[0], name, hue, x: 200 + Math.random() * (W - 400), y: H - 40, vx: 0, vy: 0, r: 18, lives: 3, inv: 0, alive: lobby, pl: false, t: 0, gr: false, lv: 0, wins: 0, ncd: 0, in: { x: 0, y: 0, j: 0 }, chatAt: 0 };
      applySkin(p);
      r.ps.set(p.id, p);
      if (!r.host || !r.ps.has(r.host)) r.host = p.id;
      send(ws, { t: 'welcome', id: p.id, modes: MODES.map(m => ({ id: m.id, name: m.name, sub: m.sub, col: m.col })), skins: skinList() });
      send(ws, { t: 'prof', c: a.c, o: a.o, s: a.s });
      roster(r);
    } else if (d.t === 'in' && p) {
      p.in = { x: cl(+d.x || 0, -1, 1), y: cl(+d.y || 0, -1, 1), j: d.j ? 1 : 0 };
    } else if (d.t === 'start' && p && r.host === p.id && r.ph === 'lobby') startRound(r);
    else if (d.t === 'rounds' && p && r.host === p.id && r.ph === 'lobby') {
      const n = Math.max(0, Math.min(20, parseInt(d.n, 10) || 0));
      if (r.rounds !== n) { r.rounds = n; roster(r); }
    } else if (d.t === 'chat' && p) {
      const text = cleanText(d.text, 140);
      const now = Date.now();
      if (!text || now - p.chatAt < 400) return;
      p.chatAt = now;
      const o = JSON.stringify({ t: 'chat', id: p.id, n: p.name, h: p.hue, x: text });
      for (const q of r.ps.values()) if (q.ws.readyState === 1) q.ws.send(o);
    }
  });
  ws.on('close', () => {
    if (!r || !p) return;
    r.ps.delete(p.id);
    if (r.host === p.id) r.host = r.ps.keys().next().value || 0;
    if (!r.ps.size) rooms.delete(r.name);
    else {
      if (!r.host || !r.ps.has(r.host)) r.host = r.ps.keys().next().value || 0;
      roster(r);
    }
  });
});

let last = Date.now(), acc = 0;
setInterval(() => {
  const n = Date.now(); acc += Math.min(.25, (n - last) / 1000); last = n;
  while (acc >= DT) { acc -= DT; for (const r of rooms.values()) if (r.ps.size) tickRoom(r); }
}, 10);

srv.listen(PORT, () => console.log('Chaos-Physik läuft auf Port ' + PORT));
