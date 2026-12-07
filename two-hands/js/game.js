/*
 * 두 손 용사 대작전 · 마을 축제 지도판
 * 초등 1학년 PC실 마우스+키보드 종합 연습 웹앱
 *
 * 구조
 *  1. 기본 도구 · 선생님 설정
 *  2. 진행 저장 (역 · 칸 · 주문 단위, 현재 탭 sessionStorage)
 *  3. 무대(1672×941) · 소리
 *  4. 장면 실행기(떠나면 타이머·입력 모두 정리) · 그림 · 움직임 · 힌트 손
 *  5. 조작 부품: 안내 문구, 한글 입력 카드, 자모 키 판정, 끌어 놓기, 자판·마우스 그림
 *  6. 마을 지도 · 역 실행기 · 칸 완료 도장
 *  7. 미션: 출발역 2 · 경적 언덕 4 · 빵집 4 · 구름 세탁소 4 · 축제 광장 3 (+ 특급 주문)
 *  8. 축제 · 기차표 · 비밀 차고
 *  9. 상단 표시 · 선생님 메뉴 · 시작
 */
'use strict';
(() => {
  /* ============================================================
   * 1. 기본 도구 · 선생님 설정
   * ============================================================ */
  const W = 1672, H = 941;
  const CFG = window.TWOHANDS_CONFIG;
  const LAYOUTS = Object.fromEntries(window.SCENE_LAYOUTS.map(s => [s.id, s]));
  const $ = (s, r = document) => r.querySelector(s);

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') Object.assign(e.style, v);
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
    return e;
  }
  const rand = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const words = s => String(s || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
  const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const inRect = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
  const CIRC = ['①', '②', '③', '④', '⑤'];

  function L(sceneId, asset, nth = 0) {
    const l = LAYOUTS[sceneId].layers.filter(x => x.asset === asset)[nth];
    if (!l) throw new Error(`좌표 없음: ${sceneId} ${asset}`);
    return { x: l.x, y: l.y, w: l.width, h: l.height };
  }

  // 선생님 설정 (이 브라우저 localStorage. 학생 진행과 분리)
  const STORE = 'twohands-teacher-v1';
  const DEFAULTS = {
    reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    jamoMode: 'key', shift: false, hanyeongLabel: CFG.hanyeongLabel,
    jamo: CFG.jamo.join(' '), trackWords: CFG.trackWords.join(' ')
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { saved = {}; }
  const SET = Object.assign({}, DEFAULTS, saved, { sound: false }); // 소리는 늘 꺼진 채 시작
  function saveSettings() { try { const { sound, ...rest } = SET; localStorage.setItem(STORE, JSON.stringify(rest)); } catch (e) { /* 저장 불가 */ } }

  /* ============================================================
   * 2. 진행 저장 — 역 · 칸 · 주문
   * ============================================================ */
  // missions: 칸마다 주문 수. 학생 화면 '빵집 ②/④'
  const ST = {
    start: { name: '출발역', bg: 'bg/station.jpg', missions: [1, 1], icon: 'sprites/locomotive.png' },
    horn: { name: '경적 언덕', bg: 'bg/horn.jpg', missions: [3, 2, 2, 2], icon: 'sprites/horn.png' },
    bakery: { name: '빵집', bg: 'bg/bakery.jpg', missions: [1, 3, 2, 1], icon: 'sprites/bug-bun.png' },
    laundry: { name: '구름 세탁소', bg: 'bg/laundry.jpg', missions: [2, 3, 2, 1], icon: 'sprites/cloud.png' },
    boss: { name: '축제 광장', bg: 'bg/boss.jpg', missions: [1, 1, 1], icon: 'fx/star-firework.png' }
  };
  const ORDER = ['start', 'horn', 'bakery', 'laundry', 'boss'];
  const MID = ['horn', 'bakery', 'laundry'];
  const COLLECT = { horn: { item: 'horn', name: '경적', img: 'sprites/horn.png' }, bakery: { item: 'bun', name: '빵', img: 'sprites/bug-bun.png' }, laundry: { item: 'cloud', name: '구름', img: 'sprites/cloud.png' } };

  const RUN_KEY = 'twohands-run-v2';
  function freshP() {
    return {
      v: 3,
      sub: {},             // 칸 안 세부 진행 (예: 광장 ③ 문장 완료)
      records: { ice: { best: 0, bestHelp: 0, plays: 0 }, thief: { best: null, bestHelp: null, plays: 0 }, turbo: { best: 0, bestHelp: 0, plays: 0 } }, // 이번 탭 개인 기록
      prog: Object.fromEntries(ORDER.map(k => [k, { m: 0, o: 0, st: 'todo' }])), // st: todo | doing | done | skipped
      plan: {},            // 역마다 미리 뽑아 둔 문제(자모·낱말·순서) → 돌아와도 같은 문제
      items: [],           // 받은 보상 (한 번씩)
      ribbons: [],         // 특급 주문 리본 (한 번씩)
      shown: [],           // 지도에서 붙는 순간을 이미 보여 준 보상
      here: null,          // 현재 위치 핀 (하나)
      ending: null,
      challenge: { car: false, track: false },
      stats: { first: {}, jamo: { t: 0, ok: 0 }, word: { t: 0, ok: 0 }, fix: 0, phrase: false, phraseHelped: false, hanyeong: 0, hints: {}, del: { drag: 0, click: 0 }, special: 0,
        skill: { dbl: { self: 0, help: 0 }, right: { self: 0, help: 0 }, wheel: { self: 0, help: 0 }, drag: { self: 0, help: 0 } } }
    };
  }
  /** v2 진행을 열 때: 칸 진행·보상은 그대로 두고 없는 필드만 기본값으로 (옛 완료 표시는 기록 0으로 바꾸지 않음) */
  function upgradeP(o) {
    const f = freshP();
    o.v = 3;
    o.sub = o.sub || {};
    o.records = o.records || {};
    for (const k of Object.keys(f.records)) o.records[k] = Object.assign({}, f.records[k], o.records[k] || {});
    o.stats = Object.assign({}, f.stats, o.stats || {});
    o.stats.skill = Object.assign({}, f.stats.skill, o.stats.skill || {});
    for (const k of ['prog', 'plan', 'items', 'ribbons', 'shown', 'challenge']) if (o[k] == null) o[k] = f[k];
    for (const id of Object.keys(f.prog)) if (!o.prog[id]) o.prog[id] = f.prog[id];
    // 칸 안 물건 수가 늘어난 칸: 저장된 주문 수가 범위를 넘지 않게만 확인
    return o;
  }
  let memOnly = false;
  function loadP() {
    try {
      const s = sessionStorage.getItem(RUN_KEY);
      if (s) { const o = JSON.parse(s); if (o && (o.v === 2 || o.v === 3)) return upgradeP(o); }
    } catch (e) { memOnly = true; }
    return freshP();
  }
  let P = loadP();
  function save() {
    if (memOnly) return;
    try { sessionStorage.setItem(RUN_KEY, JSON.stringify(P)); } catch (e) { memOnly = true; }
  }
  const has = id => P.items.includes(id);
  const isDone = id => P.prog[id].st === 'done';
  const resolved = id => P.prog[id].st === 'done' || P.prog[id].st === 'skipped';
  const midDone = () => MID.filter(isDone).length;
  function unlocked(id) {
    if (id === 'start') return true;
    if (MID.includes(id)) return resolved('start');
    if (id === 'boss') return MID.every(resolved);
    return false;
  }
  /** 보상은 한 번만. 다시 놀기·특급·교사 건너뜀 중에는 주지 않음 */
  function grant(c, id) {
    if (c && (c.replay || c.special)) return false;
    if (has(id)) return false;
    P.items.push(id); save();
    return true;
  }
  /** 정답 직후 주문 단위 저장. 이미 지난 주문이면(연속 Enter·지연 콜백) 무시 */
  function commitOrder(c, id, m, o) {
    if (c.replay || c.special) return false;
    const p = P.prog[id];
    if (p.st === 'done' || p.m !== m || p.o !== o) return false;
    p.o++;
    if (p.o >= ST[id].missions[m]) { p.m++; p.o = 0; }
    p.st = p.m >= ST[id].missions.length ? 'done' : 'doing';
    save();
    return true;
  }
  function firstResult(c, key, ok, kind) {
    if (c && (c.replay || c.special)) return;
    const S = P.stats;
    if (key in S.first) return;
    S.first[key] = ok;
    const b = kind === 'jamo' ? S.jamo : S.word;
    b.t++; if (ok) b.ok++;
    save();
  }
  function jamoPool() { return words(SET.jamo).concat(SET.shift ? CFG.jamoShift : []); }
  /** 목록을 돌려 가며 n개 (바로 앞과 같은 글자는 피함) */
  function draw(pool, n) {
    const out = [];
    while (out.length < n) {
      let s = shuffle(pool);
      if (out.length && s[0] === out[out.length - 1] && s.length > 1) s.push(s.shift());
      out.push(...s);
    }
    return out.slice(0, n);
  }
  function makePlan(id) {
    if (id === 'horn') { const j = draw(jamoPool().length ? jamoPool() : CFG.jamo, 8); return { j, holes: shuffle([0, 1, 2]).slice(0, 2), seats: shuffle([0, 2]) }; }
    if (id === 'bakery') return { m2: shuffle(['milk', 'grape']), recipe: shuffle(['milk', 'grape']), parcels: shuffle(['milk', 'train', 'cloud']).slice(0, 2).concat('grape') };
    if (id === 'laundry') { const w = shuffle(CFG.pictures.map(p => p.word)); return { m0: w.slice(0, 2), m1: w.slice(2, 4), fix: CFG.fixPairs.slice(0, 2), wheel: ['우산'].concat(shuffle(CFG.pictures.map(p => p.word)).slice(0, 2)) }; }
    return {};
  }
  function planFor(c, id) {
    if (c.replay || c.special) return c.plan || (c.plan = makePlan(id));
    if (!P.plan[id]) { P.plan[id] = makePlan(id); save(); }
    else { const f = makePlan(id); let ch = false; for (const k of Object.keys(f)) if (!(k in P.plan[id])) { P.plan[id][k] = f[k]; ch = true; } if (ch) save(); }
    return P.plan[id];
  }

  /* ============================================================
   * 3. 무대 · 소리
   * ============================================================ */
  const stage = $('#stage'), world = $('#world'), fxLayer = $('#fx'), ui = $('#ui');
  const bgImg = $('#bg'), hand = $('#hand'), curtain = $('#curtain'), teacherDlg = $('#teacher');
  let SCALE = 1;
  function fit() {
    SCALE = Math.min(innerWidth / W, innerHeight / H);
    const ox = (innerWidth - W * SCALE) / 2, oy = (innerHeight - H * SCALE) / 2;
    stage.style.transform = `translate(${ox}px, ${oy}px) scale(${SCALE})`;
  }
  addEventListener('resize', fit);
  fit();
  function toStage(e) {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left) / SCALE, y: (e.clientY - r.top) / SCALE };
  }

  const Snd = { ac: null, master: null };
  function audio() {
    if (!SET.sound) return null;
    try {
      if (!Snd.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        Snd.ac = new AC();
        Snd.master = Snd.ac.createGain(); Snd.master.gain.value = 0.5;
        Snd.master.connect(Snd.ac.destination);
      }
      if (Snd.ac.state === 'suspended') Snd.ac.resume();
      return Snd.ac;
    } catch (e) { return null; }
  }
  function tone({ f = 440, f2, d = 0.2, type = 'sine', v = 0.22, t = 0, attack = 0.01 }) {
    const ac = audio(); if (!ac) return;
    const t0 = ac.currentTime + t;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(Snd.master);
    o.start(t0); o.stop(t0 + d + 0.05);
  }
  function noise({ d = 0.35, v = 0.12, t = 0, f = 1200 }) {
    const ac = audio(); if (!ac) return;
    const t0 = ac.currentTime + t;
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * d), ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const src = ac.createBufferSource(); src.buffer = buf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f;
    const g = ac.createGain(); g.gain.value = v;
    src.connect(bp).connect(g).connect(Snd.master); src.start(t0);
  }
  const sfx = {
    pop() { tone({ f: 520, f2: 900, d: 0.12, type: 'triangle', v: 0.25 }); },
    ok() { [660, 880, 1175].forEach((f, i) => tone({ f, d: 0.18, type: 'triangle', v: 0.2, t: i * 0.09 })); },
    no() { tone({ f: 300, f2: 220, d: 0.22, v: 0.16 }); },
    horn(t = 0) { tone({ f: 233, d: 0.4, type: 'sawtooth', v: 0.14, attack: 0.03, t }); tone({ f: 350, d: 0.4, type: 'square', v: 0.05, attack: 0.03, t }); },
    horn2() { sfx.horn(0); tone({ f: 196, d: 0.7, type: 'sawtooth', v: 0.14, attack: 0.05, t: 0.5 }); }, // 뿍–뿌욱
    whistle() { tone({ f: 880, d: 0.6, type: 'square', v: 0.07, attack: 0.05 }); tone({ f: 1108, d: 0.6, type: 'square', v: 0.05, attack: 0.05 }); },
    bell() { [1320, 1980, 2640].forEach((f, i) => tone({ f, d: 1.1 - i * 0.3, v: 0.18 / (i + 1) })); },
    drop() { tone({ f: 1500, f2: 420, d: 0.16, v: 0.22 }); },
    whoosh() { noise({ d: 0.45, v: 0.12, f: 900 }); },
    steam() { noise({ d: 0.55, v: 0.1, f: 2600 }); },
    thud() { tone({ f: 150, f2: 60, d: 0.22, v: 0.3 }); },
    stamp() { tone({ f: 200, f2: 90, d: 0.15, v: 0.3 }); tone({ f: 880, d: 0.25, type: 'triangle', v: 0.15, t: 0.1 }); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone({ f, d: 0.3, type: 'triangle', v: 0.2, t: i * 0.13 })); }
  };

  /* ============================================================
   * 4. 장면 실행기 · 그림 · 움직임 · 힌트 손
   * ============================================================ */
  class Abort extends Error {}
  window.addEventListener('unhandledrejection', e => { if (e.reason instanceof Abort) e.preventDefault(); }); // 장면 전환 중단은 오류 아님
  let ctx = null, goSeq = 0;
  const ACTIVE = { input: null };
  const SCENES = {};

  function newCtx(id) {
    const ac = new AbortController();
    const c = { id, ac, signal: ac.signal, timers: new Set(), cleanups: [], replay: false, special: false, station: id, hintNow: null };
    c.alive = () => !ac.signal.aborted;
    // 장면을 떠날 때 생기는 Abort는 정상 종료: 기다리는 쪽이 없어도 콘솔 오류로 남지 않게 함
    const quiet = pr => { pr.catch(() => {}); return pr; };
    c.wait = ms => quiet(new Promise((res, rej) => {
      if (ac.signal.aborted) return rej(new Abort());
      const t = setTimeout(() => { c.timers.delete(t); res(); }, ms);
      c.timers.add(t);
      ac.signal.addEventListener('abort', () => { clearTimeout(t); rej(new Abort()); }, { once: true });
    }));
    c.later = (fn, ms) => { const t = setTimeout(() => { c.timers.delete(t); if (c.alive()) fn(); }, ms); c.timers.add(t); };
    c.on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
    c.promise = exec => quiet(new Promise((res, rej) => {
      if (ac.signal.aborted) return rej(new Abort());
      ac.signal.addEventListener('abort', () => rej(new Abort()), { once: true });
      exec(res, rej);
    }));
    c.cleanup = fn => c.cleanups.push(fn);
    return c;
  }
  function endCtx() {
    if (!ctx) return;
    ctx.ac.abort();
    ctx.timers.forEach(clearTimeout);
    ctx.cleanups.forEach(f => { try { f(); } catch (e) { /* 무시 */ } });
    ctx = null;
    ACTIVE.input = null;
  }
  function clearStage() {
    world.innerHTML = ''; fxLayer.innerHTML = ''; ui.innerHTML = '';
    world.classList.remove('typing');
    hideHand();
    ACTIVE.input = null;
  }

  async function go(id, opts = {}) {
    const seq = ++goSeq;
    endCtx();
    hideHand();
    if (!opts.instant) { curtain.classList.add('on'); await sleep(SET.reduceMotion ? 0 : 320); }
    if (seq !== goSeq) return;
    clearStage();
    document.documentElement.classList.toggle('reduce', !!SET.reduceMotion);
    const sc = SCENES[id];
    const c = ctx = newCtx(id);
    c.station = sc.station || opts.id || null;
    if (sc.bg) await setBg(typeof sc.bg === 'function' ? sc.bg(opts) : sc.bg);
    if (seq !== goSeq) return;
    preload(typeof sc.next === 'function' ? sc.next(opts) : sc.next);
    try {
      const p = sc.run(c, opts);
      curtain.classList.remove('on');
      await p;
    } catch (e) {
      if (!(e instanceof Abort)) console.error(e);
    }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function setBg(src) {
    return new Promise(res => {
      if (bgImg.getAttribute('src') === src && bgImg.complete) return res();
      bgImg.onload = () => res(); bgImg.onerror = () => res();
      bgImg.src = src;
    });
  }
  const loaded = new Set();
  function preload(list) { (list || []).forEach(src => { if (loaded.has(src)) return; loaded.add(src); const i = new Image(); i.src = src; }); }

  function place(e, r) {
    e.style.left = r.x + 'px'; e.style.top = r.y + 'px';
    e.style.width = r.w + 'px'; e.style.height = r.h + 'px';
    e._r = { x: r.x, y: r.y, w: r.w, h: r.h };
    return e;
  }
  function spr(asset, r, o = {}) {
    const e = new Image();
    e.src = asset; e.alt = o.alt || ''; e.draggable = false;
    e.className = 'spr ' + (o.cls || '');
    if (o.flip) e.style.scale = '-1 1';
    if (o.z != null) e.style.zIndex = o.z;
    place(e, r);
    (o.parent || world).appendChild(e);
    return e;
  }
  function group(r, o = {}) {
    const e = el('div', { class: 'spr ' + (o.cls || '') });
    if (o.z != null) e.style.zIndex = o.z;
    place(e, r);
    (o.parent || world).appendChild(e);
    return e;
  }
  const footRect = (r, w, h) => ({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h - h, w, h });
  const scaleRect = (r, s) => { const c = center(r); return { x: c.x - r.w * s / 2, y: c.y - r.h * s / 2, w: r.w * s, h: r.h * s }; };
  const rectAt = (cx, cy, w, h) => ({ x: cx - w / 2, y: cy - h / 2, w, h });
  function makeClickable(e, label) {
    e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', label);
    e.style.cursor = 'pointer';
    e.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); e.click(); } });
    return e;
  }
  function unClickable(e) { e.removeAttribute('role'); e.removeAttribute('aria-label'); e.removeAttribute('tabindex'); e.style.cursor = 'default'; }
  function waitClick(c, e, label) {
    if (label) makeClickable(e, label);
    return c.promise(res => c.on(e, 'click', ev => res(ev), { once: true }));
  }

  const D = ms => (SET.reduceMotion ? 1 : ms);
  const rc = r => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  function anim(e, kf, o = {}) {
    const a = e.animate(kf, { duration: D(o.d ?? 400), easing: o.ease || 'ease', fill: o.fill || 'none', delay: SET.reduceMotion ? 0 : (o.delay || 0), iterations: o.iter || 1 });
    return a.finished.catch(() => {});
  }
  async function moveTo(e, r, o = {}) {
    const kf = [rc(e._r)];
    (o.via || []).forEach(v => kf.push({ ...rc(v), offset: v.offset }));
    kf.push(rc(r));
    const a = e.animate(kf, { duration: D(o.d ?? 600), easing: o.ease || 'ease-in-out', fill: 'forwards', delay: SET.reduceMotion ? 0 : (o.delay || 0) });
    await a.finished.catch(() => {});
    place(e, r);
    try { a.cancel(); } catch (err) { /* 무시 */ }
  }
  function fadeOut(e, d = 300) { return anim(e, [{ opacity: 1 }, { opacity: 0 }], { d, fill: 'forwards' }).then(() => e.remove()); }
  function fadeIn(e, d = 300) { return anim(e, [{ opacity: 0 }, { opacity: 1 }], { d }); }
  function popIn(e, d = 420) {
    if (SET.reduceMotion) return fadeIn(e, 1);
    return anim(e, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { d, ease: 'ease-out' });
  }
  function wiggle(e) { if (SET.reduceMotion || !e) return Promise.resolve(); return anim(e, [{ transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(7deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(0)' }], { d: 500 }); }
  function hop(e, hgt = 40, d = 420) {
    if (SET.reduceMotion) return Promise.resolve();
    return anim(e, [{ transform: 'translateY(0) scale(1,1)' }, { transform: `translateY(${-hgt}px) scale(.96,1.05)`, offset: 0.4 }, { transform: 'translateY(0) scale(1.06,.94)', offset: 0.8 }, { transform: 'translateY(0) scale(1,1)' }], { d });
  }
  function burst(asset, r, o = {}) {
    const e = spr(asset, r, { parent: fxLayer });
    e.style.transformOrigin = '50% 50%';
    const kf = SET.reduceMotion
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [{ transform: `scale(${o.from ?? 0.4})`, opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.35 }, { transform: `scale(${o.to ?? 1.25})`, opacity: 0 }];
    const a = e.animate(kf, { duration: SET.reduceMotion ? 900 : (o.d || 700), easing: 'ease-out', delay: SET.reduceMotion ? 0 : (o.delay || 0), fill: 'backwards' });
    return a.finished.catch(() => {}).then(() => e.remove());
  }
  const sparkleAt = (p, size = 150, delay = 0) => burst('fx/sparkles.png', { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size * 414 / 406 }, { delay });
  const waveAt = (p, size = 120, delay = 0) => burst('fx/sound-wave.png', { x: p.x - size * 0.4, y: p.y - size * 0.6, w: size, h: size * 420 / 345 }, { d: 380, from: 0.6, to: 1.3, delay });
  function glowSpot(x, y, w, h, parent = world) {
    const g = el('div', { class: 'window-glow', style: { left: x - w / 2 + 'px', top: y - h / 2 + 'px', width: w + 'px', height: h + 'px' } });
    parent.appendChild(g);
    return g;
  }

  // 힌트 손
  const HAND = { tx: 7, ty: 6 };
  function hideHand() { hand.getAnimations().forEach(a => a.cancel()); hand.style.opacity = 0; }
  function handPoint(p) {
    hideHand();
    hand.style.left = (p.x - HAND.tx) + 'px'; hand.style.top = (p.y - HAND.ty) + 'px';
    const kf = SET.reduceMotion
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
      : [{ opacity: 0, transform: 'translate(90px,110px) scale(1)' },
         { opacity: 1, transform: 'translate(0,0) scale(1)', offset: 0.4 },
         { opacity: 1, transform: 'translate(0,0) scale(.88)', offset: 0.52 },
         { opacity: 1, transform: 'translate(0,0) scale(1)', offset: 0.64 },
         { opacity: 1, transform: 'translate(0,0) scale(.88)', offset: 0.74 },
         { opacity: 1, transform: 'translate(0,0) scale(1)', offset: 0.86 },
         { opacity: 0, transform: 'translate(0,0) scale(1)' }];
    return hand.animate(kf, { duration: 2200, easing: 'ease-out' }).finished.catch(() => {});
  }
  function handDrag(a, b) {
    hideHand();
    hand.style.left = (a.x - HAND.tx) + 'px'; hand.style.top = (a.y - HAND.ty) + 'px';
    const dx = b.x - a.x, dy = b.y - a.y;
    const kf = SET.reduceMotion
      ? [{ opacity: 0, transform: 'translate(0,0)' }, { opacity: 1, transform: 'translate(0,0)', offset: 0.2 }, { opacity: 1, transform: 'translate(0,0)', offset: 0.45 },
         { opacity: 1, transform: `translate(${dx}px,${dy}px)`, offset: 0.55 }, { opacity: 1, transform: `translate(${dx}px,${dy}px)`, offset: 0.9 }, { opacity: 0, transform: `translate(${dx}px,${dy}px)` }]
      : [{ opacity: 0, transform: 'translate(0,0) scale(1)' }, { opacity: 1, transform: 'translate(0,0) scale(1)', offset: 0.15 },
         { opacity: 1, transform: 'translate(0,0) scale(.88)', offset: 0.25 },
         { opacity: 1, transform: `translate(${dx}px,${dy}px) scale(.88)`, offset: 0.78 },
         { opacity: 1, transform: `translate(${dx}px,${dy}px) scale(1)`, offset: 0.88 },
         { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(1)` }];
    return hand.animate(kf, { duration: 2800, easing: 'ease-in-out' }).finished.catch(() => {});
  }
  /** 멈춰 있으면(클릭·키·휠 없음) 5초 뒤 손 시범 한 번, 이후 8초마다 */
  function idle(c, hintFn, { first = 5000, again = 8000 } = {}) {
    let t = null, stopped = false;
    const fire = async () => {
      if (stopped || !c.alive() || teacherDlg.open) return arm(again);
      if (!c.replay && !c.special) { const k = c.station || c.id; P.stats.hints[k] = (P.stats.hints[k] || 0) + 1; save(); }
      try { await hintFn(); } catch (e) { /* 무시 */ }
      arm(again);
    };
    const arm = ms => { clearTimeout(t); if (!stopped) t = setTimeout(fire, ms); };
    const reset = () => arm(first);
    ['pointerdown', 'keydown', 'wheel'].forEach(tp => c.on(window, tp, reset, { passive: true, capture: true }));
    arm(first);
    c.hintNow = () => { fire(); };
    const stop = () => { stopped = true; clearTimeout(t); hideHand(); c.hintNow = null; };
    c.cleanup(stop);
    return stop;
  }

  /* ============================================================
   * 5. 조작 부품
   * ============================================================ */
  function banner(text, { x = W / 2, y = 104, small = false } = {}) {
    const b = el('div', { class: 'banner pop' + (small ? ' small' : ''), style: { left: x + 'px', top: y + 'px' }, text });
    ui.appendChild(b);
    return b;
  }
  function toast(text, { x = W / 2, y = 860 } = {}) {
    const t = el('div', { class: 'banner small toast', role: 'status', style: { left: x + 'px', top: y + 'px', fontSize: '34px' }, text });
    ui.appendChild(t);
    setTimeout(() => fadeOut(t, 300), 2200);
    return t;
  }

  // 두벌식
  const CODE_JAMO = {
    KeyQ: 'ㅂ', KeyW: 'ㅈ', KeyE: 'ㄷ', KeyR: 'ㄱ', KeyT: 'ㅅ', KeyY: 'ㅛ', KeyU: 'ㅕ', KeyI: 'ㅑ', KeyO: 'ㅐ', KeyP: 'ㅔ',
    KeyA: 'ㅁ', KeyS: 'ㄴ', KeyD: 'ㅇ', KeyF: 'ㄹ', KeyG: 'ㅎ', KeyH: 'ㅗ', KeyJ: 'ㅓ', KeyK: 'ㅏ', KeyL: 'ㅣ',
    KeyZ: 'ㅋ', KeyX: 'ㅌ', KeyC: 'ㅊ', KeyV: 'ㅍ', KeyB: 'ㅠ', KeyN: 'ㅜ', KeyM: 'ㅡ'
  };
  const SHIFT_JAMO = { KeyQ: 'ㅃ', KeyW: 'ㅉ', KeyE: 'ㄸ', KeyR: 'ㄲ', KeyT: 'ㅆ', KeyO: 'ㅒ', KeyP: 'ㅖ' };
  const codeToJamo = (code, shift) => (shift && SHIFT_JAMO[code]) || CODE_JAMO[code] || null;
  const KB_ROWS = [['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
    ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'],
    ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM']];
  function jamoCode(j) {
    for (const [k, v] of Object.entries(CODE_JAMO)) if (v === j) return { code: k, shift: false };
    for (const [k, v] of Object.entries(SHIFT_JAMO)) if (v === j) return { code: k, shift: true };
    return null;
  }
  // 한글 음절 → 실제로 누르는 자모 순서 (겹받침·겹모음은 나눔)
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const SPLIT = { 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ', 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' };
  function jamoSeq(s) {
    const out = [];
    for (const ch of s) {
      const k = ch.charCodeAt(0) - 0xAC00;
      if (k >= 0 && k < 11172) [CHO[Math.floor(k / 588)], JUNG[Math.floor((k % 588) / 28)], JONG[k % 28]].forEach(p => { if (p) out.push(...(SPLIT[p] || p)); });
      else if (ch !== ' ') out.push(...(SPLIT[ch] || ch));
    }
    return out;
  }
  function miniKeyboard(target, { x, y }) {
    const t = jamoCode(target) || {};
    const box = el('div', { class: 'minikb', style: { left: x + 'px', top: y + 'px' }, 'aria-label': `${target} 자리는 반짝이는 키` },
      KB_ROWS.map(row => el('div', { class: 'r' }, row.map(code => el('div', {
        class: 'k' + (code === t.code ? ' on' : '') + (code === 'KeyF' || code === 'KeyJ' ? ' bump' : ''),
        text: (t.shift && code === t.code) ? SHIFT_JAMO[code] : CODE_JAMO[code]
      })))));
    if (t.shift) box.append(el('div', { style: { fontSize: '26px', marginTop: '4px' }, html: '<span class="keycap" style="min-width:120px;height:52px;font-size:24px">Shift</span> 를 누른 채로' }));
    ui.appendChild(box);
    return box;
  }
  /** 마우스 그림: left · right · wheel(dir up/down) · dbl(왼쪽 두 번 깜빡) · drag(누른 채 이동) */
  function mouseDiagram(part, { x, y, label, dir }) {
    const wrap = el('div', { class: 'mouse-wrap md-' + part, style: { position: 'absolute', left: x + 'px', top: y + 'px', width: '200px', textAlign: 'center' }, 'aria-hidden': 'true' });
    const lp = part === 'left' || part === 'dbl' || part === 'drag';
    const f = on => (on ? '#ffc94a' : '#fff');
    const wheelArrow = part === 'wheel' ? (dir === 'up' ? '<path d="M60 0 l-11 13 h22z" fill="#c2552f"/>' : dir === 'down' ? '<path d="M60 82 l-11 -13 h22z" fill="#c2552f"/>' : '<path d="M60 0 l-8 10 h16z M60 80 l-8 -10 h16z" fill="#c2552f"/>') : '';
    wrap.innerHTML = `<svg viewBox="0 0 120 170" width="120" height="170" style="display:block;margin:0 auto;overflow:visible">
      <g stroke="#8b6f60" stroke-width="5">
      <path class="${lp ? 'lbtn' : ''}" fill="${f(lp)}" d="M58 8 C26 8 8 30 8 62 L8 74 L58 74 Z"/>
      <path fill="${f(part === 'right')}" d="M62 8 C94 8 112 30 112 62 L112 74 L62 74 Z"/>
      <path fill="#fff" d="M8 78 L112 78 L112 112 C112 146 90 164 60 164 C30 164 8 146 8 112 Z"/>
      <rect fill="${f(part === 'wheel')}" x="50" y="20" width="20" height="40" rx="10"/></g>
      ${wheelArrow}
      ${part === 'drag' ? '<path d="M126 90 h44 m-12 -12 l12 12 l-12 12" stroke="#c2552f" stroke-width="7" fill="none" stroke-linecap="round"/>' : ''}
    </svg><div style="font-size:30px;margin-top:6px;background:#fffaf0;border-radius:16px;padding:4px 10px">${label}</div>`;
    ui.appendChild(wrap);
    return wrap;
  }
  function hanyeongGuide(typedLatin) {
    const lab = SET.hanyeongLabel || '한/영';
    return el('div', { class: 'hy' },
      el('div', { class: 'typed', html: `영어로 써졌어요: <b>${typedLatin.replace(/[<>&]/g, '')}</b>` }),
      el('div', { class: 'kbrow', 'aria-hidden': 'true' },
        ['Ctrl', '⊞', 'Alt'].map(t => el('div', { class: 'k', text: t })),
        el('div', { class: 'k space', text: '' }),
        el('div', { class: 'k on', text: lab }),
        ['한자', 'Ctrl'].map(t => el('div', { class: 'k', text: t }))),
      el('div', { style: { fontSize: '30px' }, text: `${lab} 키를 한 번 누르고 다시 써요` }));
  }
  function renderSample(box, text) {
    box.textContent = '';
    for (const ch of text) box.append(ch === ' ' ? el('span', { class: 'sp', title: '띄어쓰기' }) : ch);
  }
  const norm = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();

  /**
   * 한글 입력 카드 (원본 재사용)
   * - 조합 중(isComposing) Enter는 조합이 끝난 뒤 한 번만 제출
   * - Enter 길게 누르기(repeat)·연타는 무시, 정답 뒤에는 잠금
   * - 영문이 들어오면 한/영 안내를 띄우고 영문만 지움
   * - 같은 문제에서 두 번 틀리면 처음 어긋난 자모의 자리를 보여 줌
   */
  function askType(c, o) {
    const {
      x, y, sample, answer = sample, prefill = '', variant = '', stack = false,
      enterText = '', key, kind = 'word', label = '', fix = false, phrase = false, onInput, width, picture
    } = o;
    const input = el('input', { type: 'text', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'ko', 'aria-label': `${sample} 따라 쓰기` });
    input.style.width = (width || Math.max(260, [...answer].length * 92 + 70)) + 'px';
    const sampleEl = el('div', { class: 'sample', 'aria-hidden': 'true' });
    renderSample(sampleEl, sample);
    const msg = el('div', { class: 'msg', role: 'status' });
    const enter = el('div', { class: 'enter' }, el('span', { class: 'keycap', text: 'Enter ↵' }), enterText ? el('span', { text: enterText }) : null);
    const top = label ? el('div', { style: { fontSize: '34px', color: '#7a5a48', whiteSpace: 'nowrap' }, text: label }) : null;
    const fixHint = fix ? el('div', { style: { fontSize: '30px', display: 'flex', alignItems: 'center', gap: '10px', whiteSpace: 'nowrap' } }, el('span', { class: 'keycap', style: { minWidth: '210px' }, text: '← Backspace' }), el('span', { text: '로 고쳐요' })) : null;
    const pic = picture ? el('img', { src: picture, alt: '', style: { height: '96px', objectFit: 'contain' } }) : null;
    const body = stack ? [pic, sampleEl, input] : [el('div', { class: 'row' }, pic, sampleEl, input)];
    const card = el('div', { class: `typecard ${variant} focus-dim`, style: { left: x + 'px', top: y + 'px', translate: '-50% 0' } }, top, fixHint, ...body, enter, msg);
    ui.appendChild(card);
    world.classList.add('typing');
    input.value = prefill;
    if (!SET.reduceMotion) popIn(card, 380);

    let locked = false, pending = false, lastAt = 0, usedBack = false, hyOn = false, latinBuf = '', latinAt = 0, wrongs = 0, kb = null;
    const showHy = latin => {
      const now = performance.now();
      latinBuf = (now - latinAt < 2500 ? latinBuf : '') + latin; latinAt = now;
      if (!hyOn && !c.replay && !c.special) { P.stats.hanyeong++; save(); }
      hyOn = true; msg.replaceChildren(hanyeongGuide(latinBuf.slice(-8))); sfx.no();
    };
    const hideHy = () => { if (hyOn) { hyOn = false; latinBuf = ''; msg.replaceChildren(); } };
    const focusIt = () => { if (!c.alive() || locked || teacherDlg.open) return; if (document.activeElement !== input) input.focus({ preventScroll: true }); };
    ACTIVE.input = input;
    c.later(() => { focusIt(); if (prefill) input.setSelectionRange(input.value.length, input.value.length); }, 60);
    c.on(input, 'blur', () => c.later(() => { if (!locked && document.activeElement !== input) focusIt(); }, 50));

    return c.promise(resolve => {
      c.on(input, 'input', () => {
        const v = input.value;
        if (/[A-Za-z]/.test(v)) { showHy((v.match(/[A-Za-z]+/g) || []).join('')); input.value = v.replace(/[A-Za-z]/g, ''); return; }
        if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(v)) hideHy();
        if (onInput) onInput(v);
      });
      c.on(input, 'keydown', e => {
        if (e.code === 'Backspace' || e.key === 'Backspace') usedBack = true;
        if (e.key === 'HangulMode' || e.code === 'Lang1' || e.key === 'Lang1') hideHy();
        const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.keyCode === 13;
        if (!isEnter) return;
        e.preventDefault();
        if (e.repeat || locked) return;
        if (e.isComposing || e.keyCode === 229) { pending = true; c.later(() => { if (pending) { pending = false; submit(); } }, 90); return; }
        submit();
      });
      c.on(input, 'compositionend', () => { if (pending) { pending = false; c.later(submit, 0); } });

      function submit() {
        if (locked || !c.alive()) return;
        const now = performance.now();
        if (now - lastAt < 300) return;
        lastAt = now;
        const v = norm(input.value);
        if (!v) { msg.textContent = '먼저 글자를 써요'; return; }
        const ok = v === norm(answer);
        if (key && kind !== 'none') firstResult(c, key, ok, kind);
        if (ok) {
          locked = true;
          card.classList.add('ok'); msg.replaceChildren(); if (kb) kb.remove();
          sfx.ok();
          ACTIVE.input = null;
          world.classList.remove('typing'); card.classList.remove('focus-dim');
          input.blur();
          resolve({ value: v, usedBack, card });
          return;
        }
        sfx.no();
        wrongs++;
        card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        if (phrase && v.replace(/ /g, '') === norm(answer).replace(/ /g, '')) {
          if (!c.replay && !c.special) { P.stats.phraseHelped = true; save(); }
          msg.replaceChildren(el('div', { text: '두 낱말 사이를 띄어 써요' }),
            el('div', { class: 'kbrow', style: { justifyContent: 'center', marginTop: '6px' } },
              el('div', { class: 'k', text: 'Alt' }), el('div', { class: 'k space on', text: '스페이스 바' }), el('div', { class: 'k', text: SET.hanyeongLabel })));
        } else if (fix) {
          msg.replaceChildren(el('span', { text: `‘${[...answer].pop()}’로 고쳐 써요  ` }), el('span', { class: 'keycap hot', style: { minWidth: '210px' }, text: '← Backspace' }));
        } else {
          msg.textContent = '회색 글자를 보고 다시 써 봐요';
        }
        // 두 번 막히면 처음 어긋난 자모의 자리
        if (wrongs >= 2 && !phrase) {
          const a = jamoSeq(norm(answer)), b = jamoSeq(v);
          let i = 0; while (i < a.length && a[i] === b[i]) i++;
          const tj = a[Math.min(i, a.length - 1)];
          if (kb) kb.remove();
          if (jamoCode(tj)) {
            const r = card.getBoundingClientRect(), sr = stage.getBoundingClientRect();
            const cy = (r.bottom - sr.top) / SCALE + 12;
            kb = miniKeyboard(tj, { x: clamp((r.left - sr.left) / SCALE, 20, W - 640), y: cy > H - 240 ? Math.max(120, (r.top - sr.top) / SCALE - 240) : cy });
          }
        }
        input.select();
      }
    });
  }

  /** 자모 한 개: 기본은 누른 키 위치(event.code) → 한/영 상태와 상관없음. 교사가 '자모 입력칸' 선택 가능 */
  function waitJamo(c, target, { key, onWrong, at }) {
    return c.promise(resolve => {
      let tried = false;
      const wrong = j => { if (!tried) firstResult(c, key, false, 'jamo'); tried = true; sfx.no(); onWrong && onWrong(j); };
      let off = () => {};
      const right = () => { if (!tried) firstResult(c, key, true, 'jamo'); off(); resolve(true); };
      if (SET.jamoMode !== 'input') {
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        off = onLocal(c, document, 'keydown', e => {
          if (teacherDlg.open) return;
          const j = codeToJamo(e.code, e.shiftKey);
          if (!j) return;
          e.preventDefault();
          if (e.repeat) return;
          if (j === target) right(); else wrong(j);
        });
      } else {
        const inp = el('input', { type: 'text', lang: 'ko', autocomplete: 'off', 'aria-label': `${target} 누르기`,
          style: { position: 'absolute', left: at.x - 80 + 'px', top: at.y + 'px', width: '160px', height: '90px', font: '64px/1 var(--font)', textAlign: 'center', border: '6px solid #7fd1b9', borderRadius: '18px', userSelect: 'text' } });
        ui.appendChild(inp);
        ACTIVE.input = inp;
        const focusIt = () => { if (c.alive() && !teacherDlg.open) inp.focus({ preventScroll: true }); };
        c.later(focusIt, 50);
        c.on(inp, 'blur', () => c.later(focusIt, 50));
        c.on(inp, 'input', () => {
          const v = inp.value.normalize('NFC');
          if (/[A-Za-z]/.test(v)) { onWrong && onWrong(null, (v.match(/[A-Za-z]+/g) || []).join('')); c.later(() => { inp.value = ''; }, 0); return; }
          const last = [...v].pop();
          if (!last) return;
          c.later(() => { inp.value = ''; }, 0);
          if (last === target) { ACTIVE.input = null; inp.remove(); right(); } else wrong(last);
        });
      }
    });
  }

  /** 이 문제에만 쓰는 이벤트: 끝나면 off()로 해제 (장면이 끝나도 자동 해제) */
  function onLocal(c, target, type, fn, opts = {}) {
    target.addEventListener(type, fn, { ...opts, signal: c.signal });
    let on = true;
    return () => { if (on) { on = false; target.removeEventListener(type, fn, opts); } };
  }

  /** 자모 과제 한 번: 큰 키캡 + 키 누르기 + 두 번 틀리면 자리 보여 주기 + 5초 멈추면 손 */
  async function jamoTask(c, { target, key, kx, ky = 210, onWrongExtra, capText }) {
    const cap = el('div', { class: 'keycap big hot', style: { position: 'absolute', left: kx + 'px', top: ky + 'px', translate: '-50% 0' }, 'aria-label': `${target} 키를 누르세요`, text: capText || target });
    ui.appendChild(cap);
    popIn(cap);
    const b = banner('키보드에서 찾아 눌러!', { small: true });
    const note = el('div', { class: 'banner small', style: { left: kx + 'px', top: ky + 145 + 'px', fontSize: '32px', borderColor: '#7fd1b9', display: 'none' } });
    ui.appendChild(note);
    let kb = null, wrongs = 0, done = false;
    const showKb = () => { if (!kb && !done) kb = miniKeyboard(target, { x: kx < 836 ? kx + 150 : kx - 830, y: ky + 40 }); };
    const stop = idle(c, () => { showKb(); return handPoint({ x: kx, y: ky + 60 }); });
    await waitJamo(c, target, {
      key, at: { x: kx, y: ky + 150 },
      onWrong: (j, latin) => {
        wrongs++;
        if (onWrongExtra) onWrongExtra();
        note.style.display = '';
        note.textContent = latin ? `영어로 써졌어요. ${SET.hanyeongLabel} 키!` : `누른 글자: ${j}`;
        if (wrongs >= 2) showKb();
      }
    });
    stop();
    cap.remove(); b.remove(); note.remove(); if (kb) kb.remove();
    done = true;
    sfx.ok();
  }

  /** 끌어 놓기 (원본 재사용). 끌기가 어려우면 '물건 클릭 → 목적지 클릭'. 두 번 틀리면 목적지를 보여 줌 */
  function dragDeliver(c, item, { zones, home, onWrong, glowEl, label = '끌어서 옮기기 (또는 클릭한 뒤 목적지 클릭)' }) {
    return c.promise(resolve => {
      makeClickable(item, label);
      item.classList.add('grab');
      const zoneEls = zones.map(z => {
        const d = el('div', { class: 'zone', style: { left: z.rect.x + 'px', top: z.rect.y + 'px', width: z.rect.w + 'px', height: z.rect.h + 'px', pointerEvents: 'none' } });
        world.insertBefore(d, world.firstChild);
        return d;
      });
      let wrongs = 0;
      const showZones = on => {
        zoneEls.forEach((d, i) => d.classList.toggle('show', on || (wrongs >= 2 && zones[i].correct)));
        if (glowEl) glowEl.classList.toggle('target-glow', on || wrongs >= 2);
      };
      const hitZone = p => zones.find(z => inRect(p, z.rect));
      let sel = false, drag = null, finished = false;
      const z0 = item.style.zIndex;
      c.on(item, 'pointerdown', e => {
        if (e.button !== 0 || finished) return;
        e.preventDefault();
        try { item.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
        const p = toStage(e);
        drag = { id: e.pointerId, sx: p.x, sy: p.y, ox: p.x - item._r.x, oy: p.y - item._r.y, moved: false };
      });
      c.on(item, 'pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const p = toStage(e);
        if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 8) {
          drag.moved = true; item.classList.add('grabbing'); item.style.zIndex = 60; showZones(true);
          sel = false; item.classList.remove('selected');
        }
        if (drag.moved) place(item, { ...item._r, x: clamp(p.x - drag.ox, -item._r.w / 2, W - item._r.w / 2), y: clamp(p.y - drag.oy, -item._r.h / 2, H - item._r.h / 2) });
      });
      c.on(item, 'pointerup', async e => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag; drag = null;
        item.classList.remove('grabbing');
        if (!d.moved) { sel = !sel; item.classList.toggle('selected', sel); showZones(sel); if (sel) sfx.pop(); return; }
        showZones(false);
        const p = toStage(e);
        await finish(hitZone(p) || hitZone(center(item._r)), 'drag');
      });
      c.on(item, 'pointercancel', async () => { if (drag) { drag = null; showZones(false); await moveTo(item, home, { d: 400 }); item.style.zIndex = z0; } });
      c.on(item, 'keydown', e => { if (e.key === 'Enter' || e.key === ' ') { sel = !sel; item.classList.toggle('selected', sel); showZones(sel); } });
      c.on(stage, 'pointerdown', async e => {
        if (!sel || finished || e.target === item || !item.isConnected) return;
        const z = hitZone(toStage(e));
        if (!z) return;
        e.preventDefault();
        await finish(z, 'click');
      });
      async function finish(z, method) {
        if (finished) return;
        if (z && z.correct) {
          finished = true;
          sel = false; item.classList.remove('selected', 'grab'); unClickable(item);
          showZones(false); zoneEls.forEach(d => d.remove());
          if (glowEl) glowEl.classList.remove('target-glow');
          item.style.zIndex = z0;
          resolve({ zone: z, method });
          return;
        }
        sfx.no();
        wrongs++;
        if (z && onWrong) onWrong(z);
        if (method === 'drag' || !z) { await moveTo(item, home, { d: 450, ease: 'cubic-bezier(.3,1.4,.5,1)' }); item.style.zIndex = z0; }
        if (wrongs >= 2) {
          showZones(false);
          const cz = zones.find(q => q.correct);
          if (cz) handDrag(center(item._r), center(cz.rect));
        }
      }
    });
  }

  function pill(text, { x, y, cls = '', icon, label } = {}) {
    const b = el('button', { type: 'button', class: 'pill ' + cls, style: { left: x + 'px', top: y + 'px' }, 'aria-label': label || text },
      icon ? el('img', { src: icon, alt: '' }) : null, el('span', { text }));
    ui.appendChild(b);
    return b;
  }

  /** 내 기차 (받은 보상에 따라 객차·장식이 붙음) */
  function trainGroup(parent, x, y, h, { parts } = {}) {
    const p = parts || {
      light: has('car-light'), horn: has('horn'), breadcar: has('bun'), hat: P.challenge.car, bunDeco: P.challenge.track, flag: has('train')
    };
    const g = el('div', { class: 'train', style: { position: 'absolute', left: x + 'px', top: y + 'px', height: h + 'px' } });
    parent.appendChild(g);
    let cx = 0;
    const add = (src, ratio, alt) => {
      const w = h * ratio;
      const e = spr(src, { x: cx, y: 0, w, h }, { parent: g, alt });
      cx += w - h * 0.06;
      return e;
    };
    let bread = null;
    if (p.breadcar) bread = add('sprites/bread-car.png', 510 / 369, '빵 객차');
    const carX = cx;
    const car = add('sprites/plain-car.png', 498 / 376, '객차');
    const locoX = cx;
    const loco = add('sprites/locomotive.png', 489 / 379, '기관차');
    g.style.width = cx + 'px';
    const carW = h * 498 / 376;
    if (p.light) [0.25, 0.5, 0.75].forEach(f => glowSpot(carX + carW * f, h * 0.42, h * 0.4, h * 0.42, g).style.opacity = 0.95);
    if (p.hat) spr('sprites/detective-hat.png', { x: carX + carW * 0.32, y: -h * 0.36, w: h * 0.52, h: h * 0.42 }, { parent: g, alt: '탐정 모자' });
    if (p.bunDeco) spr('sprites/turbo-gear.png', { x: (bread ? h * 0.45 : carX + carW * 0.7), y: -h * 0.34, w: h * 0.4, h: h * 0.42 }, { parent: g, alt: '번개 톱니' });
    if (p.flag) spr('ui/flag.png', { x: locoX + h * 0.1, y: -h * 0.32, w: h * 0.32, h: h * 0.34 }, { parent: g, alt: '출발 깃발' });
    let hornEl = null;
    if (p.horn) hornEl = spr('sprites/horn.png', { x: locoX + h * 0.62, y: -h * 0.2, w: h * 0.42, h: h * 0.38 }, { parent: g, alt: '경적' });
    return { g, loco, car, bread, hornEl, width: cx };
  }

  /* ============================================================
   * 6. 마을 지도 · 역 실행기 · 칸 완료 도장
   * ============================================================ */
  // ART.md 좌표 (x%, y% → 무대 px)
  const pct = (x, y) => ({ x: x / 100 * W, y: y / 100 * H });
  const MAP = {
    start: { plate: pct(16, 82), bld: pct(16, 66), badge: { x: 258, y: 520 } },
    horn: { plate: pct(26, 47), bld: pct(26, 30), badge: { x: 432, y: 276 } },
    bakery: { plate: pct(47.5, 80), bld: pct(47.5, 61), badge: { x: 794, y: 546 } },
    laundry: { plate: pct(69, 47), bld: pct(69, 30), badge: { x: 1153, y: 276 } },
    boss: { plate: pct(85.5, 78), bld: pct(85.5, 60), badge: { x: 1430, y: 524 } }
  };
  function stationState(id) {
    const p = P.prog[id];
    if (p.st === 'done') return 'done';
    if (p.st === 'skipped') return 'skipped';
    if (!unlocked(id)) return 'locked';
    if (id === 'start' && p.st === 'todo') return 'first';
    if (p.st === 'doing') return 'doing';
    return 'open';
  }
  const STATE_TEXT = { done: '완료', skipped: '선생님과 건너뜀', locked: '잠김', first: '여기서 시작', doing: '이어 하기', open: '열림' };

  SCENES.map = {
    bg: 'bg/village-map.jpg',
    next: () => ['bg/station.jpg', 'sprites/locomotive.png', 'sprites/plain-car.png', 'sprites/conductor.png', 'ui/ticket.png'],
    async run(c) {
      showPlayHud(null);
      ui.appendChild(el('div', { class: 'map-title', text: '두 손 용사 · 축제 마을' }));
      // 축제 준비: 경적 · 빵 · 구름 세 칸만 (출발역과 광장은 제외)
      const got = MID.filter(s => has(COLLECT[s].item)).length;
      const col = el('div', { class: 'collect', role: 'group', 'aria-label': `축제 준비 ${got}/3` },
        el('span', { class: 'ctitle', text: '축제 준비' }),
        MID.map(s => {
          const it = COLLECT[s];
          const on = has(it.item);
          return el('span', { class: 'cslot' + (on ? ' on' : ''), title: it.name, 'aria-label': `${it.name} ${on ? '모음' : '아직'}` },
            el('img', { src: it.img, alt: '' }), P.ribbons.includes(s) ? el('i', { class: 'ribbon', 'aria-label': '특급 리본' }) : null);
        }),
        el('span', { class: 'ccount', text: `${got} / 3` }));
      ui.appendChild(col);

      // 복구된 마을 표시
      if (has('cloud')) { const g = glowSpot(1162, 160, 260, 200); g.style.opacity = 0.9; g.classList.add('lantern'); }
      if (has('bun')) { const g = glowSpot(800, 650, 300, 110); g.style.opacity = 0.75; }
      if (got === 3) { const g = glowSpot(1436, 395, 130, 130); g.style.opacity = 1; g.classList.add('lantern'); }
      if (isDone('boss')) {
        spr('ui/villagers.png', { x: 1290, y: 560, w: 128, h: 118 }, { cls: 'bob', alt: '모인 마을 주민들' });
        spr(P.ending === 'crumb' ? 'fx/crumb-snow.png' : 'fx/star-firework.png', { x: 1345, y: 250, w: 120, h: 120 }, { cls: 'float', alt: '' });
      }
      // 내 기차: 출발역을 마치면 선로 위에 등장
      if (has('train')) {
        const t = trainGroup(world, 556, 292, 74);
        t.g.setAttribute('aria-label', '내 기차');
        if (t.hornEl) {
          makeClickable(t.hornEl, '내 기차 경적 울리기');
          c.on(t.hornEl, 'click', () => { sfx.horn2(); const r = t.hornEl.getBoundingClientRect(), s = stage.getBoundingClientRect(); waveAt({ x: (r.right - s.left) / SCALE, y: (r.top - s.top) / SCALE + 10 }, 90); waveAt({ x: (r.right - s.left) / SCALE + 20, y: (r.top - s.top) / SCALE }, 110, 420); });
        }
        if (!P.shown.includes('train')) { popIn(t.g, 600); sparkleAt({ x: 556 + t.width / 2, y: 320 }, 200); }
      }

      // 역 버튼: 건물 + 명패가 하나의 버튼
      const btns = {};
      for (const id of ORDER) {
        const m = MAP[id], s = stationState(id), p = P.prog[id];
        const top = m.bld.y - 150, bottom = m.plate.y + 44;
        const total = ST[id].missions.length;
        const status = s === 'doing' ? `이어 하기 ${p.m}/${total}` : STATE_TEXT[s];
        const b = el('button', { type: 'button', class: `map-bld st-${s}`, style: { left: m.bld.x - 145 + 'px', top: top + 'px', width: '290px', height: bottom - top + 'px' }, 'aria-label': `${ST[id].name}: ${status}` });
        world.appendChild(b);
        btns[id] = b;
        const plate = el('div', { class: `plate st-${s}`, style: { left: m.plate.x + 'px', top: m.plate.y + 'px' }, 'aria-hidden': 'true', text: ST[id].name });
        ui.appendChild(plate);
        if (id === 'boss') ui.appendChild(el('div', { class: 'plate-sub', style: { left: m.plate.x + 'px', top: m.plate.y + 40 + 'px' }, 'aria-hidden': 'true', text: '얼음별 축제' }));
        let badge = null;
        if (s === 'first') badge = el('div', { class: 'badge first', text: '여기서 시작!' });
        else if (s === 'locked') badge = el('div', { class: 'badge locked', html: '<span class="lock" aria-hidden="true"></span>잠김' });
        else if (s === 'doing') badge = el('div', { class: 'badge doing', html: `<img src="sprites/locomotive.png" alt="">이어 하기 <b>${p.m}/${total}</b>` });
        else if (s === 'done') badge = el('div', { class: 'badge done', html: '<b>✓</b> 완료' });
        else if (s === 'skipped') badge = el('div', { class: 'badge skipped', text: '건너뜀' });
        if (badge) { badge.setAttribute('aria-hidden', 'true'); badge.style.left = m.badge.x + 'px'; badge.style.top = m.badge.y + 'px'; ui.appendChild(badge); }
        if (s === 'done') { const f = spr('ui/flag.png', { x: m.badge.x + 70, y: m.badge.y - 92, w: 74, h: 78 }, { cls: 'gold-flag sway', alt: '' }); f.style.transformOrigin = '10% 100%'; }
        c.on(b, 'click', () => onStation(c, id, s, b));
      }
      // 현재 위치 핀 (하나만)
      if (P.here && MAP[P.here]) {
        const m = MAP[P.here];
        ui.appendChild(el('div', { class: 'here-pin', style: { left: m.badge.x - 150 + 'px', top: m.badge.y - 40 + 'px' }, 'aria-label': `지금 위치: ${ST[P.here].name}` }, el('img', { src: 'sprites/locomotive.png', alt: '' })));
      }
      // 비밀 차고 · 기차표
      if (midDone() >= 1) {
        const g = el('button', { type: 'button', class: 'map-cta', style: { left: '1388px', top: '852px' }, text: '비밀 차고 ›', 'aria-label': '비밀 차고' });
        ui.appendChild(g);
        c.on(g, 'click', () => go('garagePick'));
      }
      if (isDone('boss')) {
        const t = el('button', { type: 'button', class: 'map-cta', style: { left: '1110px', top: '852px' }, text: '내 기차표 ›' });
        ui.appendChild(t);
        c.on(t, 'click', () => go('result'));
      }
      // 첫 접속
      if (stationState('start') === 'first') {
        banner('잠든 축제 기차를 깨워 줘!', { y: 128, small: true });
        const cd = spr('sprites/conductor.png', { x: 392, y: 470, w: 150, h: 135 }, { cls: 'hopper', alt: '' });
        cd.style.pointerEvents = 'none';
        idle(c, () => handPoint({ x: MAP.start.bld.x + 30, y: MAP.start.bld.y + 30 }), { first: 4000 });
      } else {
        const sug = ['doing', 'open'].map(s => ORDER.find(id => stationState(id) === s)).find(Boolean);
        if (sug) idle(c, () => handPoint({ x: MAP[sug].bld.x + 30, y: MAP[sug].bld.y + 30 }), { first: 7000, again: 12000 });
      }
      // 새로 붙은 보상은 지도에서 짧게 한 번만
      const fresh = P.items.filter(i => !P.shown.includes(i));
      if (fresh.length) {
        fresh.forEach(i => {
          const at = { horn: MAP.horn.bld, bun: MAP.bakery.bld, cloud: MAP.laundry.bld, festival: MAP.boss.bld }[i];
          if (at) sparkleAt({ x: at.x, y: at.y }, 230);
        });
        const slots = col.querySelectorAll('.cslot');
        MID.forEach((s, i) => { if (fresh.includes(COLLECT[s].item)) popIn(slots[i], 600); });
        P.shown.push(...fresh); save();
        sfx.fanfare();
      }
      await c.promise(() => {});
    }
  };

  function onStation(c, id, s, btn) {
    if (s === 'locked') {
      sfx.no(); wiggle(btn);
      toast(id === 'boss' ? '경적·빵·구름을 모아!' : '출발역에서 기차를 먼저 깨워요', { x: MAP[id].plate.x, y: MAP[id].plate.y - 230 });
      return;
    }
    if (s === 'done') {
      ui.querySelectorAll('.map-pop').forEach(p => p.remove());
      const m = MAP[id];
      const pop = el('div', { class: 'map-pop', role: 'dialog', 'aria-label': `${ST[id].name} 다시 하기`, style: { left: clamp(m.bld.x, 230, W - 230) + 'px', top: Math.max(120, m.bld.y - 120) + 'px' } });
      const add = (t, fn, cls = '') => { const b = el('button', { type: 'button', class: cls, text: t }); c.on(b, 'click', fn); pop.append(b); return b; };
      const first = add('다시 놀기', () => go('station', { id, replay: true }), 'main');
      if (MID.includes(id)) add(P.ribbons.includes(id) ? '특급 주문 🎀' : '특급 주문', () => go('station', { id, special: true }));
      if (id === 'boss') add('얼음별 축제 한 판', () => go('ice', { replay: true }));
      add('지도', () => pop.remove());
      ui.appendChild(pop);
      first.focus({ preventScroll: true });
      return;
    }
    go('station', { id });
  }

  // 플레이 중 상단: 왼쪽 '← 지도', 오른쪽 '빵집 ②/④' + 주문 도장
  const mapBtn = $('#mapBtn'), tag = $('#missionTag');
  function showPlayHud(text) {
    mapBtn.hidden = text === null;
    tag.hidden = text === null;
    if (text !== null && text !== undefined) tag.innerHTML = text;
  }
  function setTag(c, id, m, done, n) {
    const total = ST[id].missions.length;
    const name = c.special ? `${ST[id].name} 특급` : ST[id].name;
    const head = c.special ? `${done}/${n}` : `${CIRC[m]}/${CIRC[total - 1]}`;
    const stamps = n > 1 ? `<span class="stamps" aria-label="주문 ${done}/${n}">${Array.from({ length: n }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</span>` : '';
    const more = n > 1 && n - done === 1 ? '<em>한 개 더!</em>' : '';
    showPlayHud(`<b>${name}</b> ${head}${stamps}${more}`);
    tag.setAttribute('aria-label', `${name} ${c.special ? '' : `${m + 1}번째 칸, 모두 ${total}칸`}`);
  }
  mapBtn.addEventListener('click', () => go('map'));

  SCENES.station = {
    bg: o => ST[o.id].bg,
    next: o => STATION_ASSETS[o.id] || [],
    async run(c, o) {
      const id = o.id;
      c.station = id;
      c.replay = !!o.replay || (P.prog[id].st === 'done' && !o.special);
      c.special = !!o.special;
      if (!c.replay && !c.special && P.prog[id].st === 'todo') P.prog[id].st = 'doing';
      P.here = id; save();
      if (c.special) return runSpecial(c, id);
      const ms = ST[id].missions;
      let m = c.replay ? 0 : P.prog[id].m;
      let o0 = c.replay ? 0 : P.prog[id].o;
      const plan = planFor(c, id);
      while (m < ms.length) {
        clearStage();
        setTag(c, id, m, o0, ms[m]);
        const mm = m;
        await MISSIONS[id][m](c, {
          start: o0, plan, m,
          done: async k => {
            commitOrder(c, id, mm, k);
            setTag(c, id, mm, k + 1, ms[mm]);
            const left = ms[mm] - (k + 1);
            if (left > 0) { const b = banner(left === 1 ? '한 개 더!' : `좋아요! ${left}개 남았어요`, { y: 104 }); sfx.stamp(); await c.wait(left === 1 ? 900 : 700); b.remove(); }
          }
        });
        const last = m === ms.length - 1;
        const choice = await missionStamp(c, id, m, last);
        if (choice === 'map') return go('map');
        m++; o0 = 0;
      }
      go('map');
    }
  };

  /** 칸 완료 도장 + '다음 미션'과 '지도' (역 마지막은 '지도로!' 하나) */
  async function missionStamp(c, id, m, last) {
    hideHand();
    world.classList.remove('typing');
    const dim = el('div', { class: 'dim' });
    ui.appendChild(dim);
    const st = el('div', { class: 'stamp', role: 'img', 'aria-label': `${ST[id].name} ${m + 1}번째 칸 완료` },
      el('div', { class: 'num', text: c.special ? '특급' : CIRC[m] }), el('div', { class: 'ok', text: last ? (c.special ? '리본!' : '역 완성!') : '완료!' }));
    ui.appendChild(st);
    sfx.stamp();
    if (!SET.reduceMotion) anim(st, [{ transform: 'translate(-50%,-50%) scale(2.2) rotate(-18deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-8deg)', opacity: 1 }], { d: 420, ease: 'cubic-bezier(.3,1.5,.5,1)', fill: 'forwards' });
    await c.wait(500);
    if (last) {
      const b = pill('지도로!', { x: 836, y: 640, icon: 'ui/flag.png' });
      b.classList.add('big');
      b.focus({ preventScroll: true });
      await waitClick(c, b);
      return 'map';
    }
    const n = pill('다음 미션', { x: 700, y: 640, icon: ST[id].icon });
    const mp = pill('지도', { x: 1010, y: 652, cls: 'ghost', icon: 'ui/flag.png' });
    n.focus({ preventScroll: true });
    return c.promise(res => { c.on(n, 'click', () => res('next')); c.on(mp, 'click', () => res('map')); });
  }

  /* ============================================================
   * 7. 미션
   * ============================================================ */
  const MISSIONS = {};
  const STATION_ASSETS = {
    start: ['sprites/locomotive.png', 'sprites/plain-car.png', 'sprites/conductor.png', 'ui/ticket.png', 'ui/flag.png', 'fx/steam.png'],
    horn: ['sprites/burrow.png', 'sprites/bug-horn-cap.png', 'sprites/bug-horn.png', 'sprites/cap.png', 'fx/sound-wave.png', 'ui/keycap.png'],
    bakery: ['sprites/box-milk.png', 'sprites/box-grape.png', 'sprites/milk.png', 'sprites/grape.png', 'sprites/gold-bug.png', 'sprites/gold-cart.png', 'fx/oven-flame.png', 'sprites/bug-bun.png'],
    laundry: ['sprites/cloud.png', 'sprites/drop.png', 'sprites/net.png', 'sprites/basket.png', 'sprites/umbrella.png', 'sprites/umbrella-bug.png', 'sprites/thief-run.png'],
    boss: ['sprites/king.png', 'sprites/king-startled.png', 'sprites/sack-tied.png', 'sprites/sack-loose.png', 'sprites/sack-open.png', 'ui/villagers.png', 'sprites/horn.png']
  };

  // ---------------- 출발역 (2칸) ----------------
  const LOCO = L('01-ticket', 'sprites/locomotive.png');          // 686,390 468×363
  const CAR = { x: LOCO.x - 372, y: LOCO.y + 80, w: 375, h: 283 };   // 기관차 뒤 객차
  function stationBase(withFlag) {
    const car = spr('sprites/plain-car.png', CAR, { alt: '잠든 객차' });
    const loco = spr('sprites/locomotive.png', LOCO, { alt: '기관차' });
    const cond = spr('sprites/conductor.png', L('01-ticket', 'sprites/conductor.png'), { cls: 'sway', alt: '쥐 기관사' });
    let flag = null;
    if (withFlag) { flag = spr('ui/flag.png', { x: 1290, y: 470, w: 96, h: 100 }, { alt: '출발 깃발', z: 5 }); }
    return { car, loco, cond, flag };
  }
  function lightCar(on = true) {
    return [0.27, 0.5, 0.73].map(f => { const g = glowSpot(CAR.x + CAR.w * f, CAR.y + CAR.h * 0.42, 120, 130); g.style.opacity = on ? 0.95 : 0; return g; });
  }
  MISSIONS.start = [
    // ① 승차권을 눌러 '가' 입력 · Enter → 객차에 첫 불
    async (c, { done }) => {
      stationBase(true);
      const tk = spr('ui/ticket.png', { x: 270, y: 170, w: 330, h: 199 }, { cls: 'target-glow float', alt: '빈 승차권' });
      const b = banner('승차권을 눌러!');
      const stop = idle(c, () => handPoint({ x: 435, y: 270 }));
      await waitClick(c, tk, '빈 승차권');
      stop(); b.remove(); tk.remove();
      sfx.pop();
      const stop2 = idle(c, () => handPoint({ x: 520, y: 240 }));
      const res = await askType(c, { x: 450, y: 150, sample: '가', variant: 'ticket', enterText: '불 켜기', key: 'start:0:0', kind: 'none', width: 220 });
      stop2();
      fadeOut(res.card, 250);
      const glows = lightCar(false);
      glows.forEach((g, i) => anim(g, [{ opacity: 0 }, { opacity: 0.95 }], { d: 400, delay: i * 180, fill: 'forwards' }));
      grant(c, 'car-light');
      sparkleAt(center(CAR), 220);
      await done(0);
      await c.wait(700);
    },
    // ② 기관사 깃발을 기차 꽂이에 끌어 놓고, 실물 Space로 출발
    async (c, { done }) => {
      const { car, loco, cond, flag } = stationBase(true);
      lightCar(true);
      const socket = { x: LOCO.x + LOCO.w * 0.12, y: LOCO.y - 60, w: 90, h: 80 };
      const ring = el('div', { class: 'glow-ring', style: { left: socket.x - 10 + 'px', top: socket.y + 'px', width: '110px', height: '80px' } });
      world.appendChild(ring);
      const b = banner('깃발을 기차 꽂이에 끌어 놔!', { small: true });
      const home = { ...flag._r };
      const stop = idle(c, () => handDrag(center(flag._r), center(socket)));
      flag.classList.add('pair-glow');
      const dd = mouseDiagram('drag', { x: 1430, y: 640, label: '누른 채 끌기' });
      const got = await dragDeliver(c, flag, { zones: [{ id: 'socket', rect: { x: socket.x - 70, y: socket.y - 70, w: socket.w + 140, h: socket.h + 140 }, correct: true }], home });
      stop(); b.remove(); ring.remove(); dd.remove(); flag.classList.remove('pair-glow');
      skill(c, 'drag', got.method === 'click');
      if (!c.replay) { P.stats.del[got.method]++; save(); }
      await moveTo(flag, { x: socket.x, y: socket.y - 40, w: 90, h: 94 }, { d: 300 });
      sfx.pop();
      // Space
      const b2 = banner('스페이스 바를 눌러 기차를 출발시켜!', { small: true });
      const sp = el('div', { class: 'keycap big hot', style: { position: 'absolute', left: '836px', top: '785px', translate: '-50% 0', minWidth: '520px', fontSize: '48px' }, 'aria-label': '스페이스 바', text: 'Space' });
      ui.appendChild(sp);
      let wrongs = 0, kbr = null;
      const stop2 = idle(c, () => handPoint({ x: 836, y: 840 }));
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      let offSpace = () => {};
      await c.promise(res => { offSpace = onLocal(c, document, 'keydown', e => {
        if (teacherDlg.open) return;
        if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { offSpace(); res(); } return; }
        if (e.key.length === 1 || /^Key/.test(e.code)) {
          wrongs++; sfx.no();
          if (wrongs >= 2 && !kbr) {
            kbr = el('div', { class: 'kbrow', style: { position: 'absolute', left: '836px', top: '200px', translate: '-50% 0' } },
              ['Ctrl', '⊞', 'Alt'].map(t => el('div', { class: 'k', text: t })), el('div', { class: 'k space on', text: '스페이스 바' }), el('div', { class: 'k', text: SET.hanyeongLabel }));
            ui.appendChild(kbr);
          }
        }
      }); });
      stop2(); sp.remove(); b2.remove(); if (kbr) kbr.remove();
      sfx.whistle(); sfx.steam();
      grant(c, 'train');
      await done(0);
      cond.classList.remove('sway'); hop(cond, 30);
      const st = L('02-depart', 'fx/steam.png'), l2 = L('02-depart', 'sprites/locomotive.png');
      burst('fx/steam.png', { ...st, x: LOCO.x + (st.x - l2.x), y: LOCO.y + (st.y - l2.y) }, { d: 900, to: 1.4 });
      const dx = W + 80 - CAR.x;
      await Promise.all([
        moveTo(loco, { ...loco._r, x: loco._r.x + dx }, { d: 2000, ease: 'ease-in' }),
        moveTo(car, { ...car._r, x: car._r.x + dx }, { d: 2000, ease: 'ease-in' }),
        moveTo(flag, { ...flag._r, x: flag._r.x + dx }, { d: 2000, ease: 'ease-in' }),
        ...world.querySelectorAll('.window-glow').length ? [...world.querySelectorAll('.window-glow')].map(g => anim(g, [{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { d: 2000, ease: 'ease-in', fill: 'forwards' })) : []
      ]);
      banner('새 손기술로 축제를 준비하자!');
      await c.wait(700);
    }
  ];

  // ---------------- 경적 언덕 (4칸 × 2) ----------------
  function hornBase() {
    const bugL = L('03-find-horn', 'sprites/bug-horn-cap.png');
    const burL = L('03-find-horn', 'sprites/burrow.png', 0);
    const slots = [burL.x + burL.w / 2, bugL.x + bugL.w / 2, L('03-find-horn', 'sprites/burrow.png', 1).x + burL.w / 2];
    const burrowAt = i => ({ x: slots[i] - burL.w / 2, y: burL.y, w: burL.w, h: burL.h });
    const bugAt = i => ({ x: slots[i] - bugL.w / 2, y: bugL.y, w: bugL.w, h: bugL.h });
    const burrows = slots.map((_, i) => spr('sprites/burrow.png', burrowAt(i), { alt: '구멍' }));
    return { slots, burrowAt, bugAt, burrows };
  }
  const hornMouth = r => ({ x: r.x + r.w * 0.86, y: r.y + r.h * 0.14 });
  MISSIONS.horn = [
    // ① 쉬고 있는 버그를 깨우고 자모 (2마리)
    async (c, { start, plan, m, done }) => {
      const hb = hornBase();
      for (let k = start; k < 2; k++) {
        const s = [1, 0][k];
        hb.burrows[s].style.opacity = 0;
        const bug = spr('sprites/bug-horn-cap.png', hb.bugAt(s), { alt: '쉬고 있는 버그' });
        bug.style.filter = 'saturate(.75) brightness(.92)';
        const z = el('div', { class: 'zzz', style: { left: hb.slots[s] + 70 + 'px', top: '420px' }, text: 'Z z z' });
        world.appendChild(z);
        const b = banner('쉬고 있는 버그를 눌러 깨워!', { small: true });
        const stop = idle(c, () => handPoint({ x: hb.slots[s], y: 560 }));
        await waitClick(c, bug, '쉬고 있는 버그');
        stop(); b.remove(); z.remove(); unClickable(bug);
        bug.style.filter = ''; sfx.pop(); await hop(bug, 30);
        await jamoTask(c, { target: plan.j[m * 2 + k], key: `horn:${m}:${k}`, kx: hb.slots[s], onWrongExtra: () => wiggle(bug) });
        sfx.horn(); waveAt(hornMouth(bug._r));
        await done(k);
        await c.wait(400);
        bug.remove(); hb.burrows[s].style.opacity = 1;
      }
    },
    // ② 구멍 3곳 중 경적을 든 버그 찾기 (2마리) → 2칸째 끝에 모자가 튄다
    async (c, { start, plan, m, done }) => {
      const hb = hornBase();
      const bug = spr('sprites/bug-horn-cap.png', hb.bugAt(1), { alt: '경적을 든 버그' });
      bug.style.opacity = 0;
      let slot = -1;
      for (let k = start; k < 2; k++) {
        const b = banner('경적 버그를 찾아 눌러!', { small: true });
        let hovering = false;
        const en = () => { hovering = true; }, lv = () => { hovering = false; };
        bug.addEventListener('pointerenter', en); bug.addEventListener('pointerleave', lv);
        let caught = false;
        const clicked = waitClick(c, bug, '경적 버그').then(() => { caught = true; });
        const popTo = async i => {
          if (caught) return;
          if (slot >= 0) {
            if (!SET.reduceMotion) await anim(bug, [{ transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(.3)', opacity: 0 }], { d: 220, fill: 'forwards' });
            if (caught) { bug.getAnimations().forEach(a => a.cancel()); bug.style.opacity = 1; return; }
            bug.style.opacity = 0; hb.burrows[slot].style.opacity = 1;
          }
          slot = i; place(bug, hb.bugAt(i)); hb.burrows[i].style.opacity = 0;
          bug.getAnimations().forEach(a => a.cancel()); bug.style.opacity = 1;
          if (!SET.reduceMotion) await anim(bug, [{ transform: 'scaleY(.3)', opacity: 0 }, { transform: 'scaleY(1.06)', opacity: 1, offset: 0.7 }, { transform: 'scaleY(1)', opacity: 1 }], { d: 300 });
        };
        await popTo(slot < 0 ? Math.floor(Math.random() * 3) : (slot + 1 + Math.floor(Math.random() * 2)) % 3);
        const mover = (async () => {
          while (!caught && c.alive()) {
            await c.wait(SET.reduceMotion ? 3600 : 2600);
            if (caught || hovering || teacherDlg.open) continue;
            await popTo((slot + 1 + Math.floor(Math.random() * 2)) % 3);
          }
        })().catch(() => {});
        const stop = idle(c, () => handPoint({ x: bug._r.x + bug._r.w * 0.5, y: bug._r.y + bug._r.h * 0.45 }));
        await clicked;
        stop(); b.remove();
        bug.removeEventListener('pointerenter', en); bug.removeEventListener('pointerleave', lv);
        unClickable(bug);
        sfx.pop();
        await mover;
        await jamoTask(c, { target: plan.j[m * 2 + k], key: `horn:${m}:${k}`, kx: hb.slots[slot], onWrongExtra: () => wiggle(bug) });
        sfx.horn(); waveAt(hornMouth(bug._r));
        await done(k);
        if (k === 1) {
          // 모자가 튄다
          bug.src = 'sprites/bug-horn.png';
          const br = bug._r;
          const cap = spr('sprites/cap.png', { x: br.x + br.w * 0.06, y: br.y + br.h * 0.04, w: br.w * 0.44, h: br.w * 0.44 * 322 / 421 }, { alt: '모자' });
          sfx.whoosh();
          await moveTo(cap, { x: br.x + 30, y: 790, w: 150, h: 115 }, { d: 800, via: [{ x: br.x - 40, y: 160, w: 160, h: 122, offset: 0.45 }], ease: 'ease-in' });
          sfx.thud();
          banner('모자가 튀었어요!');
          await c.wait(900);
        } else {
          if (!SET.reduceMotion) await anim(bug, [{ transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(.3)', opacity: 0 }], { d: 250, fill: 'forwards' });
          bug.style.opacity = 0; hb.burrows[slot].style.opacity = 1;
          bug.getAnimations().forEach(a => a.cancel());
          await c.wait(250);
        }
      }
    },
    // ③ 떨어진 모자를 주인에게 끌고, 모자 속 자모 (2개)
    async (c, { start, plan, m, done }) => {
      const hb = hornBase();
      const seats = plan.seats || [0, 2];
      const bugs = {};
      [0, 2].forEach(s => { hb.burrows[s].style.opacity = 0; bugs[s] = spr('sprites/bug-horn.png', hb.bugAt(s), { alt: '모자를 잃은 버그' }); });
      for (let k = 0; k < start; k++) bugs[seats[k]].src = 'sprites/bug-horn-cap.png';
      for (let k = start; k < 2; k++) {
        const s = seats[k], owner = bugs[s];
        const j = plan.j[m * 2 + k];
        const capR = { x: 853 - 100, y: 760, w: 200, h: 153 };
        const cap = group(capR, { z: 6 });
        cap.append(el('img', { src: 'sprites/cap.png', alt: '', draggable: 'false', style: { width: '100%', height: '100%', display: 'block' } }),
          el('div', { class: 'cap-letter', text: j }));
        const ask = el('div', { class: 'think', style: { left: hb.slots[s] + 'px', top: '330px' } }, el('img', { src: 'sprites/cap.png', alt: '' }), el('span', { text: '?' }));
        ui.appendChild(ask);
        owner.classList.add('target-glow');
        const b = banner('모자를 주인에게 끌어 줘!', { small: true });
        const zone = { x: hb.slots[s] - 200, y: 380, w: 400, h: 420 };
        const other = 2 - s;
        const stop = idle(c, () => handDrag(center(cap._r), { x: hb.slots[s], y: 520 }));
        const got = await dragDeliver(c, cap, { zones: [{ id: 'own', rect: zone, correct: true }, { id: 'other', rect: { x: hb.slots[other] - 200, y: 380, w: 400, h: 420 }, correct: false }], home: capR, onWrong: () => wiggle(bugs[other]) });
        stop(); b.remove(); ask.remove(); owner.classList.remove('target-glow');
        if (!c.replay) { P.stats.del[got.method]++; save(); }
        const br = owner._r;
        await moveTo(cap, { x: br.x + br.w * 0.06, y: br.y + br.h * 0.04, w: br.w * 0.44, h: br.w * 0.44 * 322 / 421 }, { d: 350 });
        await jamoTask(c, { target: j, key: `horn:${m}:${k}`, kx: hb.slots[s], capText: j, onWrongExtra: () => wiggle(owner) });
        cap.remove(); owner.src = 'sprites/bug-horn-cap.png';
        sfx.pop(); hop(owner, 30);
        await done(k);
        await c.wait(400);
      }
    },
    // ④ 경적이 울리는 빛나는 구멍을 하나씩 눌러 자모 (2번) → '뿍–뿌욱' 경적 받기
    async (c, { start, plan, m, done }) => {
      const hb = hornBase();
      for (let k = start; k < 2; k++) {
        const s = plan.holes[k];
        const ring = el('div', { class: 'glow-ring', style: { left: hb.slots[s] - 170 + 'px', top: '600px', width: '340px', height: '160px' } });
        world.appendChild(ring);
        let ringOn = true;
        (async () => { while (c.alive() && ringOn) { sfx.horn(); await waveAt({ x: hb.slots[s] + 60, y: 640 }, 110); await c.wait(1100); } })().catch(() => {});
        const b = banner('경적이 울리는 구멍을 눌러!', { small: true });
        const stop = idle(c, () => handPoint({ x: hb.slots[s], y: 680 }));
        // 다른 구멍을 누르면 살짝 흔들림
        const offs = hb.burrows.map((bu, i) => (i !== s ? onLocal(c, bu, 'click', () => { sfx.no(); wiggle(bu); }) : () => {}));
        await waitClick(c, hb.burrows[s], '경적이 울리는 구멍');
        offs.forEach(f => f()); ringOn = false;
        stop(); b.remove(); ring.remove(); unClickable(hb.burrows[s]);
        hb.burrows[s].style.opacity = 0;
        const bug = spr('sprites/bug-horn.png', hb.bugAt(s), { alt: '경적 버그' });
        await popIn(bug, 300);
        await jamoTask(c, { target: plan.j[m * 2 + k], key: `horn:${m}:${k}`, kx: hb.slots[s], onWrongExtra: () => wiggle(bug) });
        await done(k);
        if (k === 1) {
          // 보상: 뿍–뿌욱 경적
          grant(c, 'horn');
          sfx.horn2();
          waveAt(hornMouth(bug._r), 130); waveAt(hornMouth(bug._r), 150, 520);
          const hr = { x: bug._r.x + bug._r.w * 0.62, y: bug._r.y + bug._r.h * 0.02, w: 150, h: 136 };
          const horn = spr('sprites/horn.png', hr, { alt: '경적', z: 8 });
          await c.wait(700);
          await moveTo(horn, { x: 836 - 120, y: 300, w: 240, h: 217 }, { d: 700, ease: 'ease-out' });
          sparkleAt({ x: 836, y: 400 }, 300);
          banner('뿍–뿌욱! 경적을 받았어요!');
          sfx.fanfare();
          await c.wait(1200);
        } else {
          sfx.horn(); waveAt(hornMouth(bug._r));
          await c.wait(500);
          bug.remove(); hb.burrows[s].style.opacity = 1;
        }
      }
    }
  ];

  // ---------------- 빵집 (1·1·2·1) ----------------
  const STALL = {
    milk: { zone: { x: 8, y: 200, w: 452, h: 470 }, counter: { x: 158, y: 398, w: 150, h: 154 } },
    grape: { zone: { x: 1218, y: 200, w: 446, h: 470 }, counter: { x: 1369, y: 398, w: 150, h: 154 } }
  };
  const BOX_HOME = L('04-delivery', 'sprites/box-milk.png');
  const ITEM = id => CFG.bakery.find(b => b.id === id);
  function bakeryBase() {
    const signs = {
      milk: spr('sprites/milk.png', L('04-delivery', 'sprites/milk.png'), { alt: '우유 가게 간판' }),
      grape: spr('sprites/grape.png', L('04-delivery', 'sprites/grape.png'), { alt: '포도 가게 간판' })
    };
    Object.values(signs).forEach(s => { s.style.pointerEvents = 'none'; });
    return { signs };
  }
  /** 상자 하나 배달 + 낱말 */
  async function deliver(c, { box, it, home, signs, key, others = [], dragSkill = false }) {
    const zc = center(STALL[it.id].zone);
    let dd = null;
    if (dragSkill) { box.classList.add('pair-glow'); signs[it.id].classList.add('pair-glow'); dd = mouseDiagram('drag', { x: 1430, y: 690, label: '누른 채 끌기' }); }
    const b = banner('같은 그림 가게로 끌어 놔!', { x: (center(home).x + zc.x) / 2, y: 470, small: true });
    const stop = idle(c, () => handDrag(center(box._r), { x: zc.x, y: zc.y + 40 }));
    const zones = Object.entries(STALL).map(([id, s]) => ({ id, rect: s.zone, correct: id === it.id }));
    // 고르지 않은 상자를 끌면 다시 제자리로
    others.forEach(o => dragDeliver(c, o.el, { zones: zones.map(z => ({ ...z, correct: false })), home: o.home, onWrong: () => { toast('주문표와 같은 상자를 골라요', { y: 380 }); } }).catch(() => {}));
    const got = await dragDeliver(c, box, { zones, home, onWrong: z => wiggle(signs[z.id]) });
    stop(); b.remove();
    if (dd) { dd.remove(); box.classList.remove('pair-glow'); signs[it.id].classList.remove('pair-glow'); skill(c, 'drag', got.method === 'click'); }
    if (!c.replay && !c.special) { P.stats.del[got.method]++; save(); }
    others.forEach(o => { o.el.style.pointerEvents = 'none'; fadeOut(o.el, 300); });
    sfx.pop();
    await moveTo(box, STALL[it.id].counter, { d: 350, ease: 'ease-out' });
    wiggle(signs[it.id]);
    const cardX = it.id === 'milk' ? 640 : 1030;
    const stop2 = idle(c, () => handPoint({ x: cardX, y: 330 }));
    const res = await askType(c, { x: cardX, y: 150, sample: it.word, stack: true, key, kind: 'word', enterText: '배달!' });
    stop2();
    fadeOut(res.card, 250);
    sparkleAt(center(box._r), 190);
    await c.wait(400);
    fadeOut(box, 400);
  }
  async function goldRide(c) {
    // 입력이 끝난 뒤에만 등장. 소리를 꺼도 보이는 움직임.
    const gbR = { x: -380, y: 500, w: 330, h: 272 };
    const gold = spr('sprites/gold-bug.png', gbR, { alt: '황금 버그', z: 5 });
    sfx.pop();
    await moveTo(gold, { ...gbR, x: 690 }, { d: 900, ease: 'ease-out' });
    gold.classList.add('bob');
    const b = banner('황금 버그를 눌러 타 봐!', { small: true });
    const stop = idle(c, () => handPoint({ x: 855, y: 600 }));
    await waitClick(c, gold, '황금 버그 타기');
    stop(); b.remove();
    gold.classList.remove('bob'); unClickable(gold);
    sparkleAt(center(gold._r), 260); sfx.fanfare();
    const cartR = L('05-gold-ride', 'sprites/gold-cart.png');
    gold.src = 'sprites/gold-cart.png'; gold.alt = '황금 배달 수레';
    place(gold, cartR);
    await popIn(gold, 350);
    const bell = spr('sprites/bell.png', L('05-gold-ride', 'sprites/bell.png'), { alt: '커다란 종' });
    makeClickable(bell, '종 울리기');
    const flag = spr('ui/flag.png', { x: cartR.x + cartR.w * 0.72, y: cartR.y - 70, w: 100, h: 105 }, { alt: '깃발', z: 7 });
    flag.style.transformOrigin = '10% 100%'; flag.style.transform = 'scaleX(0)';
    let up = false;
    c.on(bell, 'click', () => { sfx.bell(); wiggle(bell); if (!up) { up = true; flag.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1.1)', offset: 0.7 }, { transform: 'scaleX(1)' }], { duration: D(500), fill: 'forwards' }); } });
    await c.wait(SET.reduceMotion ? 1200 : 700);
    const glows = [glowSpot(555, 400, 170, 200), glowSpot(836, 470, 330, 260), glowSpot(1117, 400, 170, 200)];
    const cw = cartR.w, ch = cartR.h;
    const ride = (r, d, via) => Promise.all([
      moveTo(gold, r, { d, via }),
      moveTo(flag, { x: r.x + r.w * 0.72, y: r.y - 70, w: 100, h: 105 }, { d, via: via && via.map(v => ({ x: v.x + v.w * 0.72, y: v.y - 70, w: 100, h: 105, offset: v.offset })) })
    ]);
    sfx.whoosh();
    glows.forEach((g, i) => anim(g, [{ opacity: 0 }, { opacity: 0.9 }], { d: 350, delay: 400 + i * 450, fill: 'forwards' }));
    if (!SET.reduceMotion) {
      await ride({ x: 1150, y: 470, w: cw, h: ch }, 1300);
      await ride({ x: 300, y: 520, w: cw, h: ch }, 1600, [{ x: 760, y: 560, w: cw, h: ch, offset: 0.5 }]);
      await ride({ x: -420, y: 520, w: cw, h: ch }, 1000);
    } else {
      glows.forEach(g => { g.style.opacity = 0.9; });
      await c.wait(1200);
    }
    gold.remove(); flag.remove(); fadeOut(bell, 400);
    glows.forEach(g => fadeOut(g, 700));
  }
  MISSIONS.bakery = [
    // ① 우유 1건 → 황금 수레
    async (c, { m, done }) => {
      const { signs } = bakeryBase();
      const it = ITEM('milk');
      const box = spr(it.box, BOX_HOME, { alt: '우유 상자', z: 4 });
      await deliver(c, { box, it, home: BOX_HOME, signs, key: `bakery:${m}:0`, dragSkill: true });
      await done(0);
      await goldRide(c);
    },
    // ② 포도 1건
    async (c, { m, done }) => {
      const { signs } = bakeryBase();
      const it = ITEM('grape');
      const box = spr(it.box, BOX_HOME, { alt: '포도 상자', z: 4 });
      await deliver(c, { box, it, home: BOX_HOME, signs, key: `bakery:${m}:0` });
      await done(0);
    },
    // ③ 두 상자 중 주문표와 같은 것 골라 배달 (서로 다른 2건)
    async (c, { start, plan, m, done }) => {
      const { signs } = bakeryBase();
      for (let k = start; k < 2; k++) {
        await orderSlipDelivery(c, { signs, want: plan.m2[k], key: `bakery:${m}:${k}` });
        await done(k);
      }
    },
    // ④ 그림 순서대로 오븐에 넣고 '빵' → 오븐 문 열기
    async (c, { plan, done }) => {
      const { signs } = bakeryBase();
      void signs;
      const oven = { x: 690, y: 330, w: 300, h: 270 };
      const ovenRing = el('div', { class: 'zone', style: { left: oven.x + 'px', top: oven.y + 'px', width: oven.w + 'px', height: oven.h + 'px', pointerEvents: 'none' } });
      world.appendChild(ovenRing);
      const recipe = el('div', { class: 'slip', 'aria-label': '빵 만들기 순서: ' + plan.recipe.map(id => ITEM(id).word).join(', ') },
        el('div', { class: 'slip-title', text: '빵 만들기' }),
        el('div', { class: 'slip-row' }, plan.recipe.map((id, i) => el('span', { class: 'step', 'data-i': i }, el('b', { text: CIRC[i] }), el('img', { src: ITEM(id).sign, alt: '' })))));
      recipe.style.left = '836px'; recipe.style.top = '118px';
      ui.appendChild(recipe);
      const ing = {
        milk: spr('sprites/milk.png', { x: 470, y: 690, w: 92, h: 157 }, { alt: '우유', z: 4 }),
        grape: spr('sprites/grape.png', { x: 1100, y: 700, w: 150, h: 154 }, { alt: '포도', z: 4 })
      };
      const homes = { milk: { ...ing.milk._r }, grape: { ...ing.grape._r } };
      for (let i = 0; i < 2; i++) {
        const want = plan.recipe[i];
        recipe.querySelectorAll('.step').forEach(s => s.classList.toggle('now', +s.dataset.i === i));
        const b = banner(`${CIRC[i]} 그림을 오븐에 넣어!`, { small: true, y: 270 });
        const stop = idle(c, () => handDrag(center(ing[want]._r), center(oven)));
        const otherId = want === 'milk' ? 'grape' : 'milk';
        if (ing[otherId].isConnected) dragDeliver(c, ing[otherId], { zones: [{ id: 'oven', rect: oven, correct: false }], home: homes[otherId], onWrong: () => { wiggle(recipe); toast('순서표를 봐요', { y: 400 }); } }).catch(() => {});
        await dragDeliver(c, ing[want], { zones: [{ id: 'oven', rect: oven, correct: true }], home: homes[want] });
        stop(); b.remove();
        sfx.pop();
        await moveTo(ing[want], scaleRect(center(oven) && { x: oven.x + 100, y: oven.y + 120, w: ing[want]._r.w * 0.6, h: ing[want]._r.h * 0.6 }, 1), { d: 300 });
        await fadeOut(ing[want], 250);
      }
      recipe.remove(); ovenRing.remove();
      const res = await askType(c, { x: 836, y: 130, sample: CFG.bakeWord, stack: true, key: 'bakery:3:0', kind: 'word', enterText: '굽기!' });
      fadeOut(res.card, 250);
      // 저장·보상 먼저 (문을 안 열고 나가도 빵은 받은 것)
      grant(c, 'bun');
      await done(0);
      const flame = spr('fx/oven-flame.png', L('06-bakery-restored', 'fx/oven-flame.png'), { alt: '오븐 불' });
      flame.style.transformOrigin = '50% 100%';
      sfx.whoosh();
      const g = glowSpot(836, 470, 330, 260); anim(g, [{ opacity: 0 }, { opacity: 1 }], { d: 600, fill: 'forwards' });
      await popIn(flame, 600);
      // 오븐 문을 아이가 연다
      const door = el('button', { type: 'button', class: 'oven-door', style: { left: '700px', top: '330px', width: '272px', height: '255px' }, 'aria-label': '오븐 문 열기' }, el('span', { text: '문 열기' }));
      world.appendChild(door);
      const b = banner('오븐 문을 눌러 열어!', { small: true });
      const stop = idle(c, () => handPoint({ x: 836, y: 480 }));
      await waitClick(c, door);
      stop(); b.remove();
      if (!SET.reduceMotion) await anim(door, [{ transform: 'perspective(600px) rotateY(0)' }, { transform: 'perspective(600px) rotateY(-80deg)', opacity: 0 }], { d: 500, fill: 'forwards' });
      door.remove();
      const bunR = L('06-bakery-restored', 'sprites/bug-bun.png');
      const bun = spr('sprites/bug-bun.png', bunR, { alt: '버그 얼굴 빵' });
      if (!SET.reduceMotion) await anim(bun, [{ transform: 'scale(.35)', opacity: 0 }, { transform: 'scale(.6)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.18,1.08)', offset: 0.8 }, { transform: 'scale(1)' }], { d: 1300, ease: 'ease-out' });
      sfx.pop();
      const bk = L('06-bakery-restored', 'sprites/baker.png');
      const baker = spr('sprites/baker.png', { ...bk, x: W + 30 }, { alt: '빵집 토끼' });
      await moveTo(baker, bk, { d: 700, ease: 'ease-out' });
      baker.classList.add('sway');
      banner('빵 객차가 기차 뒤에 붙어요!');
      sfx.fanfare();
      await c.wait(1000);
    }
  ];
  async function orderSlipDelivery(c, { signs, want, key }) {
    const it = ITEM(want);
    const slip = el('div', { class: 'slip', 'aria-label': `주문표: ${it.word}` }, el('div', { class: 'slip-title', text: '주문표' }), el('img', { src: it.sign, alt: '', style: { height: '120px' } }));
    slip.style.left = '836px'; slip.style.top = '110px';
    ui.appendChild(slip);
    popIn(slip);
    const homeA = { x: 430, y: 640, w: 200, h: 206 }, homeB = { x: 1040, y: 640, w: 200, h: 206 };
    const order = shuffle(['milk', 'grape']);
    const boxes = order.map((id, i) => ({ id, home: i ? homeB : homeA, el: spr(ITEM(id).box, i ? homeB : homeA, { alt: `${ITEM(id).word} 상자`, z: 4 }) }));
    const mine = boxes.find(b => b.id === want), other = boxes.find(b => b.id !== want);
    await deliver(c, { box: mine.el, it, home: mine.home, signs, key, others: [other] });
    slip.remove();
  }

  // ---------------- 구름 세탁소 (2·2·2·1) ----------------
  const PIC = w => (CFG.pictures.find(p => p.word === w) || {}).img;
  function laundryBase(cloudStep = 0) {
    const c7 = L('07-rain', 'sprites/cloud.png'), c8 = L('08-umbrella', 'sprites/cloud.png');
    const t = clamp(cloudStep / 4, 0, 1);
    const cr = { x: c7.x + (c8.x - c7.x) * t, y: c7.y + (c8.y - c7.y) * t, w: c7.w + (c8.w - c7.w) * t, h: c7.h + (c8.h - c7.h) * t };
    const cloud = spr('sprites/cloud.png', cr, { cls: 'float', alt: '비구름' });
    const netR = L('07-rain', 'sprites/net.png');
    const net = spr('sprites/net.png', netR, { alt: '그물' });
    const basketR = { x: 420, y: 650, w: 236, h: 200 };
    const basket = spr('sprites/basket.png', basketR, { alt: '바구니' });
    return { cloud, net, netR, basket, basketR, c7, c8 };
  }
  function makeDrop(word, r) {
    const g = group(r, { z: 3 });
    g.append(el('img', { src: 'sprites/drop.png', alt: '', draggable: 'false', style: { width: '100%', height: '100%', display: 'block' } }),
      el('img', { class: 'drop-pic', src: PIC(word), alt: '', draggable: 'false' }));
    makeClickable(g, `물방울 속 ${word}`);
    return g;
  }
  async function shrinkCloud(cloud, step, base) {
    const t = clamp(step / 4, 0, 1);
    const r = { x: base.c7.x + (base.c8.x - base.c7.x) * t, y: base.c7.y + (base.c8.y - base.c7.y) * t, w: base.c7.w + (base.c8.w - base.c7.w) * t, h: base.c7.h + (base.c8.h - base.c7.h) * t };
    await moveTo(cloud, r, { d: 600 });
  }
  MISSIONS.laundry = [
    // ① 물방울을 잡고 그림 낱말 (2개). 웅덩이에 떨어져도 계속 잡을 수 있다
    async (c, { start, plan, m, done }) => {
      const base = laundryBase(0);
      const dr = L('07-rain', 'sprites/drop.png');
      for (let k = start; k < 2; k++) {
        const w = plan.m0[k];
        const startR = { x: base.c7.x + base.c7.w / 2 - dr.w / 2, y: base.c7.y + base.c7.h * 0.62, w: dr.w, h: dr.h };
        const g = makeDrop(w, startR);
        sfx.drop();
        let fall = null;
        if (!SET.reduceMotion) {
          fall = g.animate([{ top: startR.y + 'px' }, { top: '610px' }], { duration: 6500, easing: 'cubic-bezier(.45,0,.9,.6)', fill: 'forwards' });
          fall.finished.then(() => { if (g.isConnected) { place(g, { ...startR, y: 610 }); g.classList.add('sway'); sfx.drop(); } }).catch(() => {});
        } else place(g, { ...startR, y: dr.y });
        const b = banner('물방울을 눌러 잡아!', { small: true });
        const stop = idle(c, () => handPoint({ x: g._r.x + g._r.w / 2, y: (fall ? parseFloat(getComputedStyle(g).top) : g._r.y) + g._r.h * 0.55 }));
        await waitClick(c, g);
        stop(); b.remove();
        if (fall) { const t = parseFloat(getComputedStyle(g).top); fall.cancel(); place(g, { ...startR, y: t }); }
        g.classList.remove('sway'); unClickable(g);
        sfx.drop();
        await moveTo(g, { x: base.netR.x + base.netR.w * 0.42, y: base.netR.y + base.netR.h * 0.14, w: 82, h: 95 }, { d: 650 });
        wiggle(base.net);
        const res = await askType(c, { x: 1290, y: 120, sample: w, stack: true, key: `laundry:${m}:${k}`, kind: 'word', picture: PIC(w) });
        fadeOut(res.card, 250); fadeOut(g, 300);
        sparkleAt(center(base.netR), 170);
        await done(k);
        await shrinkCloud(base.cloud, m + (k + 1) / 2, base);
      }
    },
    // ② 떨어진 두 물방울 중 주문 그림 고르기 (2개)
    async (c, { start, plan, m, done }) => {
      const base = laundryBase(1);
      for (let k = start; k < 2; k++) {
        const w = plan.m1[k];
        const others = CFG.pictures.map(p => p.word).filter(x => x !== w);
        const decoy = others[(k * 3 + 1) % others.length];
        const spots = shuffle([{ x: 640, y: 600 }, { x: 1000, y: 610 }]);
        const dropW = (L('07-rain', 'sprites/drop.png').w), dropH = L('07-rain', 'sprites/drop.png').h;
        const mineEl = makeDrop(w, { x: spots[0].x, y: spots[0].y, w: dropW, h: dropH }); mineEl.classList.add('sway');
        const decoyEl = makeDrop(decoy, { x: spots[1].x, y: spots[1].y, w: dropW, h: dropH }); decoyEl.classList.add('sway');
        const slip = el('div', { class: 'slip', 'aria-label': `주문표: ${w}` }, el('div', { class: 'slip-title', text: '주문표' }), el('img', { src: PIC(w), alt: '', style: { height: '110px' } }));
        slip.style.left = '836px'; slip.style.top = '118px';
        ui.appendChild(slip); popIn(slip);
        c.on(decoyEl, 'click', () => { sfx.no(); wiggle(decoyEl); wiggle(slip); });
        const b = banner('주문표와 같은 물방울을 눌러!', { small: true, y: 340 });
        const stop = idle(c, () => handPoint({ x: spots[0].x + dropW / 2, y: spots[0].y + dropH * 0.55 }));
        await waitClick(c, mineEl);
        stop(); b.remove(); slip.remove(); unClickable(mineEl);
        mineEl.classList.remove('sway'); fadeOut(decoyEl, 300);
        sfx.drop();
        await moveTo(mineEl, { x: base.basketR.x + base.basketR.w * 0.32, y: base.basketR.y + base.basketR.h * 0.05, w: 82, h: 95 }, { d: 650 });
        wiggle(base.basket);
        const res = await askType(c, { x: 1290, y: 120, sample: w, stack: true, key: `laundry:${m}:${k}`, kind: 'word', picture: PIC(w) });
        fadeOut(res.card, 250); fadeOut(mineEl, 300);
        sparkleAt(center(base.basketR), 170);
        await done(k);
        await shrinkCloud(base.cloud, m + (k + 1) / 2, base);
      }
    },
    // ③ 도둑이 바꾼 글자를 Backspace로 고치기 (2건)
    async (c, { start, plan, m, done }) => {
      const base = laundryBase(2);
      for (let k = start; k < 2; k++) {
        const [bad, good] = plan.fix[k];
        const thief = spr('sprites/thief-run.png', { x: 150, y: 560, w: 251, h: 216 }, { cls: 'trot', alt: '글자를 바꾼 도둑 버그' });
        const res = await askType(c, { x: 1150, y: 112, sample: good, prefill: bad, stack: true, fix: true, kind: 'none', key: `laundry:${m}:${k}`, label: '도둑이 글자를 바꿨어요!', picture: PIC(good) });
        fadeOut(res.card, 250);
        if (!c.replay) { P.stats.fix++; save(); }
        await moveTo(thief, { ...thief._r, x: -300 }, { d: 700, ease: 'ease-in' });
        thief.remove();
        await done(k);
        await shrinkCloud(base.cloud, m + (k + 1) / 2, base);
      }
    },
    // ④ 고친 우산을 비 맞는 버그에게 끌어 주고 '비' → 물고기 우산이 펴짐
    async (c, { done }) => {
      const base = laundryBase(3);
      const bugR = L('08-umbrella', 'sprites/umbrella-bug.png');
      const wet = spr('sprites/thief-run.png', footRect(bugR, 251, 216), { cls: 'trot', alt: '비 맞는 버그' });
      const drops = [0, 1, 2].map(i => { const d = spr('sprites/drop.png', { x: bugR.x + 60 + i * 70, y: bugR.y + 60, w: 34, h: 39 }, { cls: 'rain', alt: '' }); d.style.animationDelay = i * 0.3 + 's'; return d; });
      const umbHome = { x: 1150, y: 600, w: 230, h: 220 };
      const umb = spr('sprites/umbrella.png', umbHome, { alt: '고친 물고기 우산', z: 6 });
      sparkleAt(center(umbHome), 160);
      const b = banner('우산을 버그에게 끌어 줘!', { small: true });
      const stop = idle(c, () => handDrag(center(umb._r), center(wet._r)));
      umb.classList.add('pair-glow'); wet.classList.add('pair-glow');
      const dd = mouseDiagram('drag', { x: 1430, y: 690, label: '누른 채 끌기' });
      const got = await dragDeliver(c, umb, { zones: [{ id: 'bug', rect: { x: bugR.x - 60, y: bugR.y - 40, w: bugR.w + 120, h: bugR.h + 80 }, correct: true }], home: umbHome });
      stop(); b.remove(); dd.remove(); wet.classList.remove('pair-glow');
      skill(c, 'drag', got.method === 'click');
      if (!c.replay) { P.stats.del[got.method]++; save(); }
      umb.remove();
      wet.classList.remove('trot');
      wet.src = 'sprites/umbrella-bug.png'; wet.alt = '물고기 우산 버그';
      place(wet, bugR);
      drops.forEach(d => d.remove());
      await popIn(wet, 400);
      const res = await askType(c, { x: 1290, y: 140, sample: CFG.rainWord, stack: true, key: 'laundry:3:0', kind: 'word', enterText: '' });
      fadeOut(res.card, 250);
      grant(c, 'cloud');
      await done(0);
      await shrinkCloud(base.cloud, 4, base);
      await hop(wet, 30, 400);
      const lamp = glowSpot(center(base.cloud._r).x, center(base.cloud._r).y, 260, 220);
      anim(lamp, [{ opacity: 0 }, { opacity: 0.9 }], { d: 700, fill: 'forwards' });
      banner('물고기 우산이 펴졌어요! 지도에 구름 등불이 켜져요');
      sfx.fanfare();
      await c.wait(1300);
    }
  ];

  // ---------------- 축제 광장 (3칸) ----------------
  const LOOSE = L('10-loose-knot', 'sprites/sack-loose.png');
  const TIED = footRect(LOOSE, 262, 320);
  function bossBase(stage) {
    const o = {};
    if (stage === 0) {
      o.king = spr('sprites/king.png', L('09-king', 'sprites/king.png'), { cls: 'bob', alt: '대왕 글자 도둑' });
      o.sack = spr('sprites/sack-tied.png', L('09-king', 'sprites/sack-tied.png'), { alt: '묶인 자루' });
    } else {
      o.king = spr('sprites/king-startled.png', L('10-loose-knot', 'sprites/king-startled.png'), { alt: '깜짝 놀란 대왕' });
      o.sack = stage === 1 ? spr('sprites/sack-tied.png', TIED, { alt: '묶인 자루' }) : spr('sprites/sack-loose.png', LOOSE, { alt: '느슨해진 자루' });
    }
    return o;
  }
  const LANTERN = { x: 1413, y: 405 };
  MISSIONS.boss = [
    // ① 내가 모은 경적을 눌러 대왕 놀래키기
    async (c, { done }) => {
      const o = bossBase(0);
      const hornR = L('09-king', 'sprites/horn.png');
      const horn = spr('sprites/horn.png', hornR, { cls: 'target-glow', alt: '내가 모은 경적' });
      const b = banner('내 경적을 눌러!');
      const stop = idle(c, () => handPoint(center(hornR)));
      await waitClick(c, horn, '경적 울리기');
      stop(); b.remove(); horn.classList.remove('target-glow'); unClickable(horn);
      sfx.horn2();
      waveAt({ x: hornR.x + hornR.w * 0.86, y: hornR.y + 20 }, 130); waveAt({ x: hornR.x + hornR.w * 0.86, y: hornR.y + 20 }, 150, 450);
      await done(0);
      o.king.classList.remove('bob');
      o.king.src = 'sprites/king-startled.png';
      const ks = L('10-loose-knot', 'sprites/king-startled.png');
      place(o.king, footRect(o.king._r, ks.w, ks.h));
      await moveTo(o.king, ks, { d: 600, via: [{ x: (o.king._r.x + ks.x) / 2, y: ks.y - 90, w: ks.w, h: ks.h, offset: 0.5 }], ease: 'ease-out' });
      sfx.whoosh();
      await moveTo(o.sack, TIED, { d: 650, via: [{ x: (o.sack._r.x + TIED.x) / 2, y: 330, w: 262, h: 320, offset: 0.45 }], ease: 'ease-in' });
      sfx.thud();
      banner('대왕이 자루를 놓쳤어요!');
      await c.wait(1000);
    },
    // ② 내가 구운 빵을 자루에 넣고, 등불을 눌러 주민 깨우기
    async (c, { done }) => {
      const o = bossBase(1);
      const bunR = L('10-loose-knot', 'sprites/bug-bun.png');
      const bun = spr('sprites/bug-bun.png', bunR, { alt: '내가 구운 빵', z: 5 });
      popIn(bun);
      const shadow = spr('sprites/sack-tied.png', { x: TIED.x + 14, y: TIED.y + 22, w: TIED.w, h: TIED.h }, { cls: 'silhouette' });
      world.insertBefore(shadow, o.sack);
      const zone = { x: TIED.x - 90, y: TIED.y - 70, w: TIED.w + 180, h: TIED.h + 140 };
      const b = banner('내 빵을 자루에 넣어!', { small: true, x: 600, y: 440 });
      const stop = idle(c, () => handDrag(center(bun._r), center(TIED)));
      const got = await dragDeliver(c, bun, { zones: [{ id: 'sack', rect: zone, correct: true }], home: bunR, glowEl: o.sack });
      stop(); b.remove(); shadow.remove();
      if (!c.replay) { P.stats.del[got.method]++; save(); }
      await moveTo(bun, { x: TIED.x + 60, y: TIED.y + 40, w: 140, h: 131 }, { d: 300 });
      await fadeOut(bun, 250);
      await wiggle(o.sack);
      o.sack.src = 'sprites/sack-loose.png'; o.sack.alt = '느슨해진 자루';
      place(o.sack, LOOSE); popIn(o.sack, 300);
      // 등불
      const lamp = el('button', { type: 'button', class: 'lamp-btn', style: { left: LANTERN.x - 60 + 'px', top: LANTERN.y - 70 + 'px' }, 'aria-label': '등불 켜기' });
      world.appendChild(lamp);
      const b2 = banner('등불을 눌러 주민을 깨워!', { small: true });
      const stop2 = idle(c, () => handPoint(LANTERN));
      await waitClick(c, lamp);
      stop2(); b2.remove();
      lamp.classList.add('on');
      sfx.bell();
      await done(0);
      const vil = spr('ui/villagers.png', { x: LOOSE.x + 80, y: LOOSE.y + 120, w: 170, h: 156 }, { alt: '깨어난 마을 주민들', z: 6 });
      await moveTo(vil, { x: 300, y: 430, w: 300, h: 276 }, { d: 700, via: [{ x: 420, y: 300, w: 260, h: 239, offset: 0.5 }], ease: 'ease-out' });
      vil.classList.add('bob');
      banner('주민들이 깨어났어요!');
      await c.wait(1000);
    },
    // ③ '모두 모여' → 60초 얼음별 축제 → 효과 골라 발사
    async (c) => {
      if (c.replay || !P.sub['boss:2:phrase']) {
        bossBase(2);
        spr('ui/villagers.png', { x: 300, y: 430, w: 300, h: 276 }, { cls: 'bob', alt: '마을 주민들' });
        world.appendChild(el('div', { class: 'lamp-btn on', style: { left: LANTERN.x - 60 + 'px', top: LANTERN.y - 70 + 'px' } }));
        const fR = L('10-loose-knot', 'ui/flag.png');
        const flag = spr('ui/flag.png', fR, { alt: '깃발' });
        flag.style.transformOrigin = '10% 100%';
        if (!SET.reduceMotion) await anim(flag, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1.1)', offset: 0.7 }, { transform: 'scaleX(1)' }], { d: 500 });
        const flagText = el('div', { style: { position: 'absolute', left: fR.x + fR.w * 0.14 + 'px', top: fR.y + fR.h * 0.16 + 'px', width: fR.w * 0.76 + 'px', height: fR.h * 0.38 + 'px', display: 'grid', placeItems: 'center', fontSize: '34px', color: '#7a3b2a', textAlign: 'center', lineHeight: 1 }, 'aria-hidden': 'true' });
        world.appendChild(flagText);
        const stop = idle(c, () => handPoint({ x: 1280, y: 330 }));
        const res = await askType(c, { x: 1280, y: 120, sample: CFG.phrase, stack: true, phrase: true, kind: 'none', key: 'boss:2:0', label: '깃발에 써요', onInput: v => { flagText.textContent = v; } });
        stop();
        flagText.textContent = CFG.phrase;
        fadeOut(res.card, 250);
        if (!c.replay) { P.stats.phrase = true; P.sub['boss:2:phrase'] = true; save(); }
        sfx.fanfare();
        banner('얼음별 축제를 열어요!');
        await c.wait(900);
      }
      go('ice', { replay: c.replay });
      await c.promise(() => {});
    }
  ];

  // ---------------- 특급 주문 (다 한 역에서, 3회) ----------------
  async function runSpecial(c, id) {
    const n = 3;
    const plan = makePlan(id);
    for (let k = 0; k < n; k++) {
      clearStage();
      setTag(c, id, 0, k, n);
      if (id === 'horn') {
        const hb = hornBase();
        const seq = draw(jamoPool().length ? jamoPool() : CFG.jamo, 2);
        const s = k % 3;
        hb.burrows[s].style.opacity = 0;
        const bug = spr('sprites/bug-horn-cap.png', hb.bugAt(s), { alt: '경적 버그' });
        // 경적 순서 따라 치기: 두 글자를 차례로
        const row = el('div', { class: 'seq', style: { left: hb.slots[s] + 'px' } }, seq.map((j, i) => el('span', { class: 'keycap', 'data-i': i, text: j })));
        ui.appendChild(row);
        for (let i = 0; i < 2; i++) {
          sfx.horn(); waveAt(hornMouth(bug._r));
          row.querySelectorAll('.keycap').forEach(e => e.classList.toggle('hot', +e.dataset.i === i));
          await jamoTask(c, { target: seq[i], key: `sp:horn:${k}:${i}`, kx: hb.slots[s], ky: 330, onWrongExtra: () => wiggle(bug) });
          row.querySelector(`[data-i="${i}"]`).classList.add('done');
        }
        row.remove();
      } else if (id === 'bakery') {
        const { signs } = bakeryBase();
        await orderSlipDelivery(c, { signs, want: rand(['milk', 'grape']), key: `sp:bakery:${k}` });
      } else {
        laundryBase(4);
        const pairs = shuffle(CFG.fixPairsSpecial);
        const [bad, good] = pairs[k % pairs.length];
        const res = await askType(c, { x: 1150, y: 112, sample: good, prefill: bad, stack: true, fix: true, kind: 'none', key: `sp:laundry:${k}`, label: '오타 수리!', picture: PIC(good) });
        fadeOut(res.card, 250);
      }
      setTag(c, id, 0, k + 1, n);
      sfx.stamp();
      await c.wait(600);
    }
    // 리본은 한 번
    if (!P.ribbons.includes(id)) { P.ribbons.push(id); P.stats.special++; save(); }
    clearStage();
    const r = await missionStamp(c, id, 0, true);
    void r;
    go('map');
  }

  /* ============================================================
   * 8. 축제 · 기차표 · 비밀 차고
   * ============================================================ */
  SCENES.finale = {
    bg: 'bg/festival.jpg',
    async run(c, o) {
      showPlayHud(`<b>축제 광장</b> 축제!`);
      const kind = o.pick || P.ending || 'star';
      const id = kind === 'star' ? '11-star-finale' : '12-crumb-finale';
      const asset = kind === 'star' ? 'fx/star-firework.png' : 'fx/crumb-snow.png';
      const base = LAYOUTS[id].layers.filter(l => l.asset === asset).map(l => ({ x: l.x, y: l.y, w: l.width, h: l.height }));
      const extra = kind === 'star'
        ? [{ x: 120, y: 120, w: 140, h: 143 }, { x: 1330, y: 96, w: 150, h: 154 }, { x: 700, y: 150, w: 110, h: 113 }, { x: 1180, y: 230, w: 110, h: 113 }]
        : [{ x: 120, y: 90, w: 170, h: 148 }, { x: 1300, y: 60, w: 190, h: 166 }, { x: 680, y: 130, w: 150, h: 131 }, { x: 1180, y: 220, w: 140, h: 122 }];
      const spots = base.concat(extra).slice(0, o.stars != null ? clamp(1 + Math.ceil(o.stars / 2), 1, 6) : 6);
      // 주민과 내 기차가 한 화면에
      spr('ui/villagers.png', { x: 560, y: 420, w: 330, h: 304 }, { cls: 'bob', alt: '마을 주민들' });
      spr('sprites/conductor.png', { x: 360, y: 520, w: 200, h: 180 }, { cls: 'sway', alt: '쥐 기관사' });
      spr('sprites/baker.png', { x: 930, y: 470, w: 150, h: 228 }, { cls: 'sway', alt: '빵집 토끼' });
      const t = trainGroup(world, 0, 740, 150);
      t.g.style.left = (W - t.width) / 2 + 'px';
      banner('축제가 시작됐어요!', { y: 300 });
      sfx.fanfare();
      if (SET.reduceMotion) spots.forEach(r => spr(asset, r, { parent: fxLayer }));
      else {
        const playOnce = (r, i) => {
          const e = spr(asset, r, { parent: fxLayer });
          e.style.transformOrigin = '50% 50%';
          const kf = kind === 'star'
            ? [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.4 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.8 }, { transform: 'scale(1.3)', opacity: 0 }]
            : [{ transform: 'translateY(-80px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.3 }, { transform: 'translateY(160px)', opacity: 0 }];
          const a = e.animate(kf, { duration: kind === 'star' ? 1500 : 3200, delay: i * 260, easing: kind === 'star' ? 'ease-out' : 'linear' });
          a.finished.then(() => e.remove()).catch(() => e.remove());
        };
        for (let loop = 0; loop < 2; loop++) { spots.forEach((r, i) => playOnce(r, i)); if (kind === 'star') sfx.pop(); await c.wait(kind === 'star' ? 1700 : 2600); }
        spots.slice(0, 2).forEach(r => { const e = spr(asset, r, { parent: fxLayer }); fadeIn(e, 500); });
      }
      if (o.stars != null) ui.appendChild(el('div', { class: 'star-count', style: { left: '836px', top: '230px', translate: '-50% 0' }, html: `별 <b>${o.stars}</b>개로 연 축제` }));
      const again = pill('한 번 더', { x: 560, y: 120, icon: 'sprites/ice-star.png' });
      const b = pill('지도로', { x: 860, y: 120, icon: 'ui/flag.png' });
      const tk = pill('내 기차표', { x: 1140, y: 132, cls: 'ghost', icon: 'ui/ticket.png' });
      b.focus({ preventScroll: true });
      const ch = await c.promise(r => { c.on(again, 'click', () => r('again')); c.on(b, 'click', () => r('map')); c.on(tk, 'click', () => r('result')); });
      if (ch === 'again') go('ice', { replay: true }); else go(ch);
    }
  };

  SCENES.result = {
    bg: 'bg/festival.jpg',
    async run(c) {
      showPlayHud('<b>내 기차표</b>');
      world.appendChild(el('div', { style: { position: 'absolute', inset: 0, background: 'rgba(40,25,60,.35)' } }));
      spr('ui/ticket.png', L('15-result-ticket', 'ui/ticket.png'), { alt: '' });
      const d = new Date();
      const slot = (got, img, name) => el('div', { class: 'slot ' + (got ? 'got' : 'empty'), title: name }, el('img', { src: img, alt: got ? name : `${name} (빈 칸)` }), el('span', { text: got ? name : '빈 칸' }));
      const endImg = P.ending === 'crumb' ? 'fx/crumb-snow.png' : 'fx/star-firework.png';
      const endName = P.ending === 'crumb' ? '빵가루 눈' : (P.ending === 'star' ? '별 폭죽' : '축제');
      const box = el('div', { class: 'result', role: 'region', 'aria-label': '내 기차표' },
        el('h2', { text: '두 손 용사 승차권' }),
        el('div', { class: 'sub', text: `${d.getMonth() + 1}월 ${d.getDate()}일 · 축제 마을` }),
        el('div', { class: 'line' }, el('div', { class: 'label', text: '축제 준비' }), MID.map(s => slot(has(COLLECT[s].item), COLLECT[s].img, COLLECT[s].name + (P.ribbons.includes(s) ? ' 🎀' : '')))),
        el('div', { class: 'line' }, el('div', { class: 'label', text: '내가 고른 축제' }), slot(!!P.ending && has('festival'), endImg, endName)),
        el('div', { class: 'line' }, el('div', { class: 'label', text: '비밀 차고' }),
          P.challenge.car ? slot(true, 'sprites/detective-hat.png', '탐정 모자') : null,
          P.challenge.track ? slot(true, 'sprites/turbo-gear.png', '번개 톱니') : null,
          (!P.challenge.car && !P.challenge.track) ? el('div', { style: { fontSize: '26px', color: '#9a8577' }, text: '지도에서 도전할 수 있어요' }) : null));
      ui.appendChild(box);
      if (P.stats.fix > 0) {
        spr('ui/repair-stamp.png', L('15-result-ticket', 'ui/repair-stamp.png'), { alt: '글자 수리공 도장', parent: ui });
        ui.appendChild(el('div', { style: { position: 'absolute', left: '1154px', top: '684px', translate: '-50% 0', fontSize: '28px', color: '#1f6b5b', background: '#fffaf0', borderRadius: '12px', padding: '2px 10px' }, text: '글자 수리공' }));
      }
      const b = pill('지도로', { x: 836, y: 822, icon: 'ui/flag.png' });
      b.focus({ preventScroll: true });
      await waitClick(c, b);
      go('map');
    }
  };

  // (예전 차고 게임 "수상한 객차"·"방향키 배송"은 왕관 도둑·번개 정비소로 바뀌어 삭제)

  /* ============================================================
   * 8-B. 마우스 실습 · 얼음별 축제 · 비밀 차고 아케이드 (개정)
   * ============================================================ */
  // ---- 마우스 기술 기록 (기본 코스만, 혼자 / 도움 구분) ----
  function skill(c, kind, help) {
    if (!c || c.replay || c.special) return;
    const s = P.stats.skill[kind];
    if (!s) return;
    if (help) s.help++; else s.self++;
    save();
  }
  const eul = w => (((w.charCodeAt(w.length - 1) - 0xAC00) % 28) ? '을' : '를');
  const PIC2 = w => (w === '우산' ? 'sprites/umbrella.png' : PIC(w));
  const fmtTime = s => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`; };

  /** '도움으로 하기' 버튼 (두 번 막히면 등장) */
  function helpButton(c, { x, y, onOn, text = '도움으로 하기' }) {
    const b = el('button', { type: 'button', class: 'help-btn', style: { left: x + 'px', top: y + 'px' }, text });
    ui.appendChild(b);
    let on = false;
    c.on(b, 'click', () => { if (on) return; on = true; b.classList.add('on'); b.textContent = '도움 켜짐: 천천히 해도 돼요'; onOn && onOn(); });
    return b;
  }

  /**
   * 같은 대상의 더블클릭. 기본 dblclick 한 번으로 확정(혼자), click은 흔들림만.
   * 두 번 막히면 '도움으로 하기' → 같은 대상을 2.5초 안에 천천히 두 번(도움).
   */
  function waitDouble(c, target, { onSingle, helpAt, demoAt, helpOn } = {}) {
    return c.promise(resolve => {
      let done = false, help = !!helpOn, last = 0, singleT = 0, helpT = 0, fails = 0, hb = null;
      const finish = h => { if (done) return; done = true; clearTimeout(singleT); clearTimeout(helpT); if (hb) hb.remove(); resolve({ help: h }); };
      c.on(target, 'click', () => {
        if (done || !c.alive()) return;
        const now = performance.now();
        if (help && last && now - last < 2500) {
          // 빠른 더블클릭이면 dblclick이 곧 온다 → 잠깐 기다렸다가 도움으로 확정
          clearTimeout(helpT);
          helpT = setTimeout(() => { if (c.alive()) finish(true); }, 300);
          last = 0;
          return;
        }
        last = now;
        onSingle && onSingle();
        clearTimeout(singleT);
        singleT = setTimeout(() => {
          if (done || !c.alive()) return;
          fails++;
          if (fails >= 2 && !hb && helpAt) {
            hb = helpButton(c, { x: helpAt.x, y: helpAt.y, onOn: () => { help = true; } });
            if (demoAt) handPoint(demoAt);
          }
        }, 450);
      });
      c.on(target, 'dblclick', e => { e.preventDefault(); if (done) return; finish(false); });
    });
  }

  /**
   * 오른쪽 버튼: 대상의 contextmenu에서만 브라우저 메뉴를 막고 한 번만 처리.
   * (pointerdown은 쓰지 않음 → 이중 지급 없음. 왼손잡이 OS 설정의 보조 버튼도 그대로 contextmenu)
   * 왼쪽 클릭은 안내만, 두 번 막히면 '도움으로 하기' → 왼쪽 클릭으로도 처리(도움).
   */
  function waitRight(c, target, { onLeft, helpAt, helpOn } = {}) {
    return c.promise(resolve => {
      let done = false, help = !!helpOn, fails = 0, hb = null;
      const finish = h => { if (done) return; done = true; if (hb) hb.remove(); resolve({ help: h }); };
      c.on(target, 'contextmenu', e => { e.preventDefault(); e.stopPropagation(); finish(false); });
      c.on(target, 'click', e => {
        if (done || e.button !== 0) return;
        if (help) { finish(true); return; }
        fails++;
        onLeft && onLeft(fails);
        if (fails >= 2 && !hb && helpAt) hb = helpButton(c, { x: helpAt.x, y: helpAt.y, onOn: () => { help = true; } });
      });
    });
  }

  /** 휠: 게임 영역에서만, 한 번 굴릴 때 한 칸만(이동 중 잠금) */
  function wheelStepper(c, { onStep, lock = 320 }) {
    let lockedUntil = 0;
    return onLocal(c, stage, 'wheel', e => {
      if (teacherDlg.open) return;
      e.preventDefault();
      const now = performance.now();
      if (now < lockedUntil) return;
      const dv = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!dv) return;
      lockedUntil = now + lock;
      onStep(dv > 0 ? 1 : -1);
    }, { passive: false });
  }

  /**
   * 활성 플레이 시계: 탭 비활성·선생님 메뉴 중에는 멈추고 '계속'을 눌러야 다시 감.
   * limit 초가 지나면 onEnd 한 번.
   */
  function makeClock(c, { limit = 0, onTick, onEnd } = {}) {
    const G = { t: 0, running: false, paused: false, hold: false, ended: false, last: 0, overlay: null };
    const showPause = () => {
      if (G.overlay) return;
      G.overlay = el('div', { class: 'pause-over' }, el('div', { class: 'pause-box' }, el('div', { text: '잠깐 멈췄어요' }), el('button', { type: 'button', class: 'pill', style: { position: 'static', transform: 'none' }, text: '계속' })));
      ui.appendChild(G.overlay);
      c.on(G.overlay.querySelector('button'), 'click', () => { G.overlay.remove(); G.overlay = null; G.paused = false; G.last = 0; });
    };
    G.pause = () => { if (!G.running || G.ended || G.paused) return; G.paused = true; showPause(); };
    G.start = () => { G.running = true; G.last = 0; };
    G.stop = () => { G.running = false; G.ended = true; if (G.overlay) { G.overlay.remove(); G.overlay = null; } };
    G.left = () => Math.max(0, limit - G.t);
    c.on(document, 'visibilitychange', () => { if (document.hidden) G.pause(); });
    let raf = 0;
    const frame = now => {
      if (!c.alive()) return;
      const dt = G.last ? Math.min(0.25, (now - G.last) / 1000) : 0;
      G.last = now;
      if (G.running && !G.ended) {
        if (teacherDlg.open) G.pause();
        if (!G.paused && !G.hold) {
          G.t += dt;
          onTick && onTick(G.t, dt);
          if (limit && G.t >= limit) { G.t = limit; G.ended = true; G.running = false; onEnd && onEnd(); }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    c.cleanup(() => cancelAnimationFrame(raf));
    return G;
  }

  // ---------------- 경적 언덕 ① 닫힌 창문 더블클릭 3회 + 자모 ----------------
  const HORN_CARS = [0, 1, 2].map(i => ({ x: 60 + i * 525, y: 330, w: 480, h: 362 }));
  const carWin = (r, j = 1) => ({ x: r.x + [0.14, 0.39, 0.63][j] * r.w, y: r.y + 0.25 * r.h, w: 0.23 * r.w, h: 0.32 * r.h });
  function fillWindow(k, box, wr) {
    let img;
    if (k === 0) { // 버그의 눈
      const iw = wr.w * 3.2;
      img = el('img', { src: 'sprites/bug-horn-cap.png', alt: '창문 속 버그의 눈', style: { position: 'absolute', width: iw + 'px', left: wr.w / 2 - 0.47 * iw + 'px', top: wr.h / 2 - 0.36 * iw * 394 / 454 + 'px' } });
    } else if (k === 1) { // 웃긴 모자
      img = el('img', { src: 'sprites/detective-hat.png', alt: '창문 속 웃긴 모자', style: { position: 'absolute', width: '96%', left: '2%', top: '18%' } });
    } else { // 경적 든 버그
      img = el('img', { src: 'sprites/bug-horn.png', alt: '창문 속 경적 버그', style: { position: 'absolute', width: '150%', left: '-25%', top: '-8%' } });
    }
    box.append(img);
    return img;
  }
  async function hornWindows(c, { start, plan, done }) {
    const boxes = HORN_CARS.map((r, i) => {
      spr('sprites/plain-car.png', r, { alt: `객차 ${i + 1}` });
      const wr = carWin(r);
      const box = el('div', { class: 'win-box', style: { left: wr.x + 'px', top: wr.y + 'px', width: wr.w + 'px', height: wr.h + 'px' } });
      world.appendChild(box);
      let sh = null;
      if (i < start) fillWindow(i, box, wr);
      else { sh = el('button', { type: 'button', class: 'shutter idle', tabindex: '-1', 'aria-hidden': 'true' }); box.append(sh); } // 아직 차례가 아닌 창도 닫힌 채로
      return { box, wr, sh };
    });
    for (let k = start; k < 3; k++) {
      const { box, wr, sh } = boxes[k];
      sh.classList.remove('idle'); sh.removeAttribute('tabindex'); sh.removeAttribute('aria-hidden');
      sh.setAttribute('aria-label', `닫힌 창문 ${k + 1}: 왼쪽 버튼 두 번`);
      box.classList.add('target-box');
      const b = banner('창문을 두 번 톡톡!');
      const dia = mouseDiagram('dbl', { x: wr.x + wr.w / 2 - 100, y: 712, label: '왼쪽 두 번' });
      const stop = idle(c, () => handPoint(center(wr)));
      const r = await waitDouble(c, sh, {
        onSingle: () => { sfx.pop(); if (!SET.reduceMotion) box.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 220 }); },
        helpAt: { x: 836, y: 220 }, demoAt: center(wr)
      });
      stop(); b.remove(); dia.remove(); box.classList.remove('target-box');
      skill(c, 'dbl', r.help);
      sfx.pop();
      if (!SET.reduceMotion) await anim(sh, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { d: 380, fill: 'forwards' });
      sh.remove();
      const img = fillWindow(k, box, wr);
      popIn(img, 350);
      sparkleAt(center(wr), 140);
      if (k === 2) {
        sfx.horn(); waveAt({ x: wr.x + wr.w, y: wr.y + 10 }, 110);
        await jamoTask(c, { target: plan.j[0], key: 'horn:0:2', kx: wr.x + wr.w / 2, ky: 140 });
      }
      await done(k);
      await c.wait(300);
    }
  }

  // ---------------- 빵집 ② 소포 우클릭 3회 → 그림 도장 → 포도 배달 ----------------
  const PARCEL_X = [400, 760, 1120];
  const PARCEL_PIC = { milk: ['sprites/milk.png', '우유'], grape: ['sprites/grape.png', '포도'], train: ['sprites/locomotive.png', '기차'], cloud: ['sprites/cloud.png', '구름'] };
  async function bakeryParcels(c, { start, plan, m, done }) {
    const { signs } = bakeryBase();
    const contents = plan.parcels;
    const parcels = contents.map((id, i) => {
      const r = { x: PARCEL_X[i], y: 640, w: 180, h: 186 };
      const g = group(r, { z: 4 });
      g.classList.add('parcel');
      g.append(el('img', { src: id === 'grape' ? 'sprites/box-grape.png' : 'sprites/box-milk.png', alt: '', draggable: 'false', style: { width: '100%', height: '100%', display: 'block' } }),
        el('div', { class: 'parcel-label', text: '소포' }));
      g.setAttribute('aria-label', `소포 ${i + 1}`);
      return g;
    });
    const showPic = (g, id) => { const lab = g.querySelector('.parcel-label'); lab.className = 'parcel-label checked'; lab.replaceChildren(el('img', { src: PARCEL_PIC[id][0], alt: PARCEL_PIC[id][1] }), el('b', { text: '✓' })); };
    for (let i = 0; i < start; i++) { showPic(parcels[i], contents[i]); if (contents[i] === 'grape') parcels[i].remove(); }
    for (let k = start; k < 3; k++) {
      const g = parcels[k], id = contents[k];
      g.classList.add('target-glow');
      g.setAttribute('role', 'button'); g.tabIndex = 0;
      g.setAttribute('aria-label', `소포 ${k + 1}: 오른쪽 버튼으로 메뉴 열기`);
      const b = banner('상자에 오른쪽 톡!');
      let dia = mouseDiagram('right', { x: 1400, y: 640, label: '오른쪽 한 번' });
      const stop = idle(c, () => handPoint(center(g._r)));
      const r = await waitRight(c, g, {
        onLeft: () => { wiggle(g); dia.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: D(400) }); },
        helpAt: { x: 836, y: 200 }
      });
      stop(); b.remove(); dia.remove(); g.classList.remove('target-glow');
      skill(c, 'right', r.help);
      sfx.pop();
      // 상자 바로 옆에 그림 도장 메뉴
      const menu = el('div', { class: 'ctx-menu', role: 'menu', style: { left: g._r.x + g._r.w + 12 + 'px', top: g._r.y + 10 + 'px' } },
        el('div', { class: 'ctx-title', text: '검사 메뉴' }),
        el('button', { type: 'button', class: 'stamp-btn', role: 'menuitem', 'aria-label': '그림 도장 찍기' }, el('img', { src: 'ui/repair-stamp.png', alt: '' }), el('span', { text: '그림 도장' })));
      ui.appendChild(menu);
      c.on(menu, 'contextmenu', e => e.preventDefault());
      popIn(menu, 250);
      const b2 = banner('도장을 왼쪽으로 눌러!', { small: true });
      dia = mouseDiagram('left', { x: 1400, y: 640, label: '왼쪽 한 번' });
      const stop2 = idle(c, () => handPoint(center({ x: g._r.x + g._r.w + 12, y: g._r.y + 10, w: 200, h: 120 })));
      await waitClick(c, menu.querySelector('.stamp-btn'));
      stop2(); b2.remove(); dia.remove(); menu.remove();
      sfx.stamp();
      showPic(g, id);
      unClickable(g); g.setAttribute('aria-label', `소포 ${k + 1}: ${PARCEL_PIC[id][1]} 검사 완료`);
      if (id === 'grape') {
        // 포도가 나왔다 → 가게로 끌고 '포도'
        g.querySelector('.parcel-label').remove();
        await deliver(c, { box: g, it: ITEM('grape'), home: { ...g._r }, signs, key: `bakery:${m}:2` });
      } else {
        await c.wait(500);
      }
      await done(k);
    }
  }

  // ---------------- 구름 세탁소 ② 휠로 그림 빨래 찾기 3회 ----------------
  const ROPE = { top: 300, gap: 240, n: 11, card: 170 };
  async function laundryWheel(c, { start, plan, m, done }) {
    const base = laundryBase(1);
    const view = el('div', { class: 'rope-view', style: { top: ROPE.top + 'px' } });
    const track = el('div', { class: 'rope-track' });
    view.append(el('div', { class: 'rope-line' }), track);
    world.appendChild(view);
    const cloths = [];
    for (let i = 0; i < ROPE.n; i++) {
      const cl = el('div', { class: `cloth c${i % 4}`, style: { left: i * ROPE.gap + 'px', width: ROPE.card + 'px' } }, el('i', { class: 'peg' }));
      track.append(cl); cloths.push(cl);
    }
    const frame = el('div', { class: 'rope-frame', style: { left: W / 2 - ROPE.card / 2 - 14 + 'px', width: ROPE.card + 28 + 'px' } });
    view.append(frame);
    let pos = 5;
    const setPos = p => { track.style.transform = `translateX(${W / 2 - ROPE.card / 2 - p * ROPE.gap}px)`; };
    track.style.transition = SET.reduceMotion ? 'none' : 'transform .26s ease-out';
    setPos(pos);
    for (let k = start; k < 3; k++) {
      const w = plan.wheel[k];
      const dir = [1, -1, 1][k];
      const tgt = clamp(pos + 3 * dir, 0, ROPE.n - 1);
      const cl = cloths[tgt];
      const pic = el('img', { src: PIC2(w), alt: w, class: 'cloth-pic' });
      cl.append(pic); cl.classList.add('target');
      const slip = el('div', { class: 'slip', 'aria-label': `찾을 그림: ${w}` }, el('div', { class: 'slip-title', text: '찾을 그림' }), el('img', { src: PIC2(w), alt: '', style: { height: '90px' } }));
      slip.style.left = '1420px'; slip.style.top = '110px';
      ui.appendChild(slip);
      const b = banner(`바퀴를 굴려 ${w}${eul(w)} 찾아!`, { small: true, x: 700 });
      const dia = mouseDiagram('wheel', { x: 736, y: 690, label: dir > 0 ? '아래로 굴려요' : '위로 굴려요', dir: dir > 0 ? 'down' : 'up' });
      let help = false, hb = null, arrows = null, hints = 0;
      const pin = el('button', { type: 'button', class: 'pin-btn', 'aria-label': `집게로 ${w} 집기`, hidden: true }, el('i', { class: 'peg big' }), el('span', { text: '집게' }));
      pin.style.left = W / 2 + 'px'; pin.style.top = ROPE.top + 250 + 'px';
      ui.appendChild(pin);
      const check = () => { const on = pos === tgt; frame.classList.toggle('on', on); pin.hidden = !on; if (on) { sfx.pop(); pin.focus({ preventScroll: true }); } };
      const step = d => { pos = clamp(pos + d, 0, ROPE.n - 1); setPos(pos); check(); };
      const offWheel = wheelStepper(c, { onStep: step, lock: 260 });
      check();
      const stop = idle(c, () => {
        hints++;
        if (hints >= 2 && !hb) hb = helpButton(c, { x: 836, y: 620, onOn: () => {
          help = true;
          arrows = el('div', { class: 'help-arrows' },
            el('button', { type: 'button', class: 'keycap big', 'aria-label': '뒤로 한 칸', text: '◀' }),
            el('button', { type: 'button', class: 'keycap big', 'aria-label': '앞으로 한 칸', text: '▶' }));
          ui.appendChild(arrows);
          const bs = arrows.querySelectorAll('button');
          c.on(bs[0], 'click', () => step(-1)); c.on(bs[1], 'click', () => step(1));
        } });
        return handPoint({ x: 836, y: 740 });
      });
      await waitClick(c, pin);
      // 휠을 실제로 굴려 도착했는지(도움 화살표만 썼는지) 구분
      stop(); offWheel(); b.remove(); dia.remove(); slip.remove(); pin.remove(); if (hb) hb.remove(); if (arrows) arrows.remove();
      frame.classList.remove('on');
      skill(c, 'wheel', help);
      sfx.drop();
      // 빨래가 바구니로
      const fly = spr(PIC2(w), { x: W / 2 - 60, y: ROPE.top + 40, w: 120, h: 120 }, { z: 8 });
      pic.remove(); cl.classList.remove('target');
      await moveTo(fly, { x: base.basketR.x + base.basketR.w * 0.3, y: base.basketR.y + 10, w: 90, h: 90 }, { d: 600 });
      wiggle(base.basket); fadeOut(fly, 300);
      if (k === 2) {
        const res = await askType(c, { x: 1290, y: 120, sample: w, stack: true, key: `laundry:${m}:2`, kind: 'word', picture: PIC2(w) });
        fadeOut(res.card, 250);
      }
      await done(k);
      await shrinkCloud(base.cloud, m + (k + 1) / 3, base);
    }
  }

  // ---------------- 축제 광장 · 60초 얼음별 깨기 ----------------
  const ICE_SLOTS = [[630, 470], [970, 470], [1310, 470], [630, 770], [970, 770], [1310, 770]];
  const ICE_W = 205;
  SCENES.ice = {
    bg: 'bg/festival.jpg',
    next: ['fx/star-firework.png', 'fx/crumb-snow.png'],
    async run(c, o) {
      c.station = 'boss';
      const replay = !!o.replay;
      const tagText = t => showPlayHud(`<b>얼음별 축제</b> ${t}`);
      tagText('');
      ICE_SLOTS.forEach(([x, y]) => world.appendChild(el('div', { class: 'pedestal', style: { left: x - 120 + 'px', top: y - 24 + 'px' } })));
      const lampR = { x: 112, y: 300, w: 220, h: 262 };
      const lampGlow = glowSpot(222, 440, 300, 300); lampGlow.style.opacity = 0;
      const lamp = spr('sprites/star-lantern.png', lampR, { alt: '별 램프' });
      const count = el('div', { class: 'star-count', role: 'status' });
      ui.appendChild(count);
      const mini = trainGroup(world, 40, 740, 72, { parts: { light: false } });
      let villagers = null;
      const G = { stars: 0, broken: 0, ices: [], bonusQ: 0, bonusFor: new Set(), help: false, ended: false, nextAt: 0, lastFree: -1, lit5: false, lit10: false, playing: false };
      const setCount = () => { count.innerHTML = G.stars < 10 ? `별 <b>${G.stars}</b> / 10` : `별 <b>${G.stars}</b>개`; };
      setCount();
      const lampAt = () => center(lampR);
      function milestones() {
        if (G.stars >= 1) { lampGlow.style.opacity = 1; if (!SET.reduceMotion) hop(lamp, 12, 300); }
        if (G.stars >= 5 && !G.lit5) { G.lit5 = true; [0.25, 0.5, 0.75].forEach(f => { const gl = glowSpot(mini.width * 0.18 + 95 * f, 30, 30, 34, mini.g); gl.style.opacity = 1; }); sfx.bell(); }
        if (G.stars >= 10 && !G.lit10) { G.lit10 = true; villagers = spr('ui/villagers.png', { x: 345, y: 590, w: 190, h: 175 }, { cls: 'bob', alt: '모여든 주민들' }); popIn(villagers, 500); sfx.fanfare(); }
      }
      /** 얼음 하나: 같은 버튼 안에서 img.src만 바꿈 (첫 클릭 금, dblclick 깨기) */
      function makeIce(rect, kind, { onBreak, untimed = false, label } = {}) {
        const b = el('button', { type: 'button', class: 'ice', 'aria-label': label || (kind === 'rainbow' ? '무지개 얼음: 왼쪽 두 번' : '얼음: 왼쪽 두 번') });
        place(b, rect);
        const img = el('img', { src: kind === 'rainbow' ? 'sprites/ice-rainbow.png' : 'sprites/ice-star.png', alt: '', draggable: 'false' });
        b.append(img);
        world.appendChild(b);
        popIn(b, 260);
        const ice = { b, img, kind, cracked: false, broken: false, born: clock ? clock.t : 0, crackedAt: 0, last: 0, helpT: 0, untimed };
        c.on(b, 'click', () => {
          if (ice.broken || (G.ended && !ice.untimed)) return;
          const now = performance.now();
          if (!ice.cracked) {
            ice.cracked = true; ice.crackedAt = clock ? clock.t : 0;
            if (kind === 'rainbow') b.classList.add('cracked'); else img.src = 'sprites/ice-cracked.png';
            sfx.pop();
          } else if (G.help && ice.last && now - ice.last < 2500) {
            clearTimeout(ice.helpT);
            ice.helpT = setTimeout(() => { if (c.alive()) breakIce(ice, true); }, 300);
          }
          ice.last = now;
        });
        c.on(b, 'dblclick', e => { e.preventDefault(); if (ice.broken || (G.ended && !ice.untimed)) return; clearTimeout(ice.helpT); breakIce(ice, false); });
        ice.onBreak = onBreak;
        return ice;
      }
      function breakIce(ice, help) {
        if (ice.broken) return;          // 빠른 3연타·늦은 콜백에도 한 번만
        ice.broken = true;
        clearTimeout(ice.helpT);
        const p = center(ice.b._r);
        ice.b.disabled = true;
        ice.img.style.visibility = 'hidden';
        burst('sprites/ice-burst.png', { x: p.x - 130, y: p.y - 115, w: 260, h: 227 }, { d: 500, to: 1.4 });
        sfx.ok();
        const star = spr('sprites/star.png', { x: p.x - 55, y: p.y - 60, w: 110, h: 119 }, { z: 9, alt: '' });
        moveTo(star, { x: lampAt().x - 35, y: lampAt().y - 30, w: 70, h: 76 }, { d: 600, ease: 'ease-in' }).then(() => { star.remove(); if (!SET.reduceMotion) hop(lamp, 10, 250); });
        c.later(() => ice.b.remove(), 520);
        ice.onBreak && ice.onBreak(ice, help);
      }
      function melt(ice) {
        if (ice.broken) return;
        ice.broken = true;
        ice.b.disabled = true;
        anim(ice.b, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.85,.6) translateY(30px)' }], { d: 350, fill: 'forwards' }).then(() => ice.b.remove());
      }
      const slotRect = (s, w = ICE_W) => ({ x: ICE_SLOTS[s][0] - w / 2, y: ICE_SLOTS[s][1] - w * 0.98, w, h: w });

      // ---- 1. 무료 연습 얼음 (기록 제외) ----
      let clock = null;
      const title = banner('얼음을 두 번 톡톡! 별 10개를 구해!', { small: true });
      const cond = spr('sprites/conductor.png', { x: 700, y: 330, w: 190, h: 171 }, { cls: 'sway', alt: '얼음을 내미는 기관사' });
      const dia = mouseDiagram('dbl', { x: 1450, y: 640, label: '왼쪽 두 번' });
      let practiceHelp = null, stopPractice = () => {};
      await c.promise(res => {
        let fails = 0;
        const pi = makeIce(slotRect(1), 'normal', { label: '연습 얼음: 왼쪽 두 번', onBreak: () => res() });
        c.on(pi.b, 'click', () => {
          c.later(() => { if (!pi.broken) { fails++; if (fails >= 2 && !practiceHelp) practiceHelp = helpButton(c, { x: 970, y: 860, onOn: () => { G.help = true; } }); } }, 600);
        });
        stopPractice = idle(c, () => handPoint(center(pi.b._r)), { first: 3000 });
      });
      stopPractice();
      hideHand();
      fadeOut(cond, 300);
      if (practiceHelp) practiceHelp.remove();
      title.textContent = '연습 성공! 이제 60초 동안 별을 모아요';
      await c.wait(700);

      // ---- 2. 시작 화면: 명시적으로 눌러야 시계가 돈다 ----
      for (;;) {
        const startBtn = pill('60초 시작', { x: 970, y: 330 });
        startBtn.classList.add('big');
        const prac = pill('시계 없이 연습', { x: 760, y: 500, cls: 'ghost' });
        const helpT = pill(G.help ? '도움 모드 켜짐' : '천천히 두 번(도움)', { x: 1180, y: 500, cls: 'ghost' });
        startBtn.focus({ preventScroll: true });
        const pick = await c.promise(r => { c.on(startBtn, 'click', () => r('go')); c.on(prac, 'click', () => r('practice')); c.on(helpT, 'click', () => r('help')); });
        startBtn.remove(); prac.remove(); helpT.remove();
        if (pick === 'help') { G.help = !G.help; continue; }
        if (pick === 'go') break;
        // 시계 없는 연습: 기록 제외
        title.textContent = '연습: 얼음을 두 번 톡톡!';
        const stopBtn = pill('연습 그만', { x: 1430, y: 860, cls: 'ghost' });
        let stopP = false;
        c.on(stopBtn, 'click', () => { stopP = true; });
        while (!stopP) {
          await c.promise(r => {
            const s = Math.floor(Math.random() * 6);
            const pi = makeIce(slotRect(s), Math.random() < 0.25 ? 'rainbow' : 'normal', { onBreak: () => r() });
            const t = setInterval(() => { if (stopP || !c.alive()) { clearInterval(t); if (!pi.broken) melt(pi); r(); } }, 200);
            c.cleanup(() => clearInterval(t));
          });
          await c.wait(250);
        }
        stopBtn.remove();
        title.textContent = '얼음을 두 번 톡톡! 별 10개를 구해!';
      }
      dia.remove();

      // ---- 3. 60초 수집 ----
      title.textContent = '얼음을 두 번 톡톡!';
      G.playing = true;
      const free = () => [0, 1, 2, 3, 4, 5].filter(s => !G.ices.some(i => i.slot === s && !i.broken));
      const spawn = t => {
        const f = free().filter(s => s !== G.lastFree);
        const pool = f.length ? f : free();
        if (!pool.length) return;
        const s = rand(pool);
        const kind = G.bonusQ > 0 ? 'rainbow' : 'normal';
        if (kind === 'rainbow') G.bonusQ--;
        const ice = makeIce(slotRect(s), kind, { onBreak: (ic) => {
          G.broken++;
          G.stars += ic.kind === 'rainbow' ? 2 : 1;
          if ([3, 6, 9].includes(G.broken) && !G.bonusFor.has(G.broken)) { G.bonusFor.add(G.broken); G.bonusQ++; } // 같은 사건으로 두 번 생기지 않음
          setCount(); milestones();
          G.lastFree = s; G.nextAt = clock.t + 0.45; // 다음 얼음은 잠깐 뒤에
        } });
        ice.slot = s; ice.born = t; ice.first = G.ices.length === 0 && G.broken === 0;
        G.ices.push(ice);
      };
      const timeUp = new Promise(r => { G.end = r; });
      clock = makeClock(c, {
        limit: 60,
        onTick: t => {
          const max = t < 20 ? 1 : t < 40 ? 2 : 3;
          for (const ice of G.ices) {
            if (ice.broken || ice.first) continue;
            const hold = ice.cracked && t - ice.crackedAt < 2.5; // 깨는 중에는 소멸 보류
            if (!hold && t - ice.born > 4) { melt(ice); G.lastFree = ice.slot; G.nextAt = t + 0.15; }
          }
          G.ices = G.ices.filter(i => !i.broken);
          if (G.ices.length < max && t >= G.nextAt) { spawn(t); G.nextAt = t + (G.ices.length < max ? 0.12 : 0); }
          tagText(`남은 시간 <b>${Math.ceil(60 - t)}</b>초`);
        },
        onEnd: () => { G.ended = true; G.end(); }
      });
      // 첫 얼음 이후 녹는 규칙 적용
      const firstWatch = setInterval(() => { G.ices.forEach(i => { if (i.first && i.broken) i.first = false; }); }, 200);
      c.cleanup(() => clearInterval(firstWatch));
      clock.start();
      await timeUp;
      G.ices.forEach(i => { if (!i.broken) melt(i); });
      tagText('끝!');
      const timedStars = G.stars;
      // 기록: 일반/도움 분리, 판마다
      const rec = P.records.ice;
      rec.plays++;
      if (G.help) rec.bestHelp = Math.max(rec.bestHelp || 0, timedStars); else rec.best = Math.max(rec.best || 0, timedStars);
      save();

      // ---- 4. 결과 ----
      await c.wait(450);
      const dim = el('div', { class: 'dim' }); ui.appendChild(dim);
      const box = el('div', { class: 'result-pop', role: 'status' },
        el('div', { class: 'big', text: `별 ${timedStars}개 구출!` }),
        el('div', { text: `깬 얼음 ${G.broken}개 · 내 최고 ${G.help ? `${rec.bestHelp}개 (도움)` : `${rec.best}개`}` }));
      ui.appendChild(box);
      let showStars = timedStars;
      if (timedStars === 0) {
        // 0개: 시간 없는 큰 얼음 하나로 첫 별을 직접
        box.querySelector('.big').textContent = '큰 얼음을 두 번 톡톡!';
        dim.style.background = 'rgba(40,25,50,.25)';
        await c.promise(r => { makeIce({ x: 836 - 170, y: 260, w: 340, h: 340 }, 'normal', { untimed: true, label: '큰 얼음: 왼쪽 두 번', onBreak: () => r() }); });
        showStars = 1;
        box.querySelector('.big').textContent = '첫 별 구출!';
        G.stars = Math.max(G.stars, 1); setCount(); milestones();
      }
      await c.wait(1800); // 결과를 읽을 시간
      box.remove();
      // ---- 5. 효과 고르기 → 발사 (Space도 가능) ----
      const bn = banner(`별 ${showStars}개 구출! 효과를 골라 발사!`);
      let choice = null;
      const b1 = el('button', { type: 'button', class: 'choice', style: { left: '640px', top: '260px' }, 'aria-label': '별 폭죽', 'aria-pressed': 'false' }, el('img', { src: 'fx/star-firework.png', alt: '' }), el('span', { text: '별 폭죽' }));
      const b3 = el('button', { type: 'button', class: 'choice', style: { left: '1030px', top: '260px' }, 'aria-label': '빵가루 눈', 'aria-pressed': 'false' }, el('img', { src: 'fx/crumb-snow.png', alt: '' }), el('span', { text: '빵가루 눈' }));
      const fire = pill('발사! (Space)', { x: 836, y: 620 });
      fire.classList.add('big'); fire.disabled = true; fire.style.opacity = 0.5;
      ui.append(b1, b3);
      const choose = (v, btn) => { choice = v; [b1, b3].forEach(x => { x.classList.toggle('picked', x === btn); x.setAttribute('aria-pressed', String(x === btn)); }); fire.disabled = false; fire.style.opacity = 1; sfx.pop(); };
      c.on(b1, 'click', () => choose('star', b1)); c.on(b3, 'click', () => choose('crumb', b3));
      await c.promise(r => {
        c.on(fire, 'click', () => { if (choice) r(); });
        onLocal(c, document, 'keydown', e => { if ((e.code === 'Space' || e.key === ' ') && choice && !e.repeat && !teacherDlg.open) { e.preventDefault(); r(); } });
      });
      bn.remove(); b1.remove(); b3.remove(); fire.remove(); dim.remove();
      // 첫 완주만 지도 보상·칸 완료 (판별 ID당 1회, 재도전은 보상 없음)
      if (!replay && P.prog.boss.st !== 'done') {
        P.ending = choice;
        commitOrder({ replay: false, special: false }, 'boss', 2, 0);
        grant(null, 'festival');
      }
      go('finale', { pick: choice, stars: showStars });
      await c.promise(() => {});
    }
  };

  // ---------------- 비밀 차고 메뉴: 행동 그림 + 이번 탭 개인 기록 ----------------
  SCENES.garagePick = {
    bg: 'bg/garage.jpg',
    next: ['sprites/king-bug.png', 'sprites/rabbit-window.png', 'sprites/royal-car.png', 'sprites/turbo-engine.png', 'sprites/turbo-gear.png', 'sprites/finish-flag.png', 'bg/junction.jpg'],
    async run(c) {
      showPlayHud('<b>비밀 차고</b>');
      banner('비밀 차고 도전!');
      const th = P.records.thief, tu = P.records.turbo;
      const thRec = th.best != null ? `내 최고 ${fmtTime(th.best)}` : th.bestHelp != null ? `도움 완주 ${fmtTime(th.bestHelp)}` : '첫 도전';
      const tuRec = tu.plays ? `내 최고 ${tu.best}건` : '첫 도전';
      const mk = (x, img, name, act, rec, open, hint) => {
        const b = el('button', { type: 'button', class: 'choice game-card' + (open ? '' : ' locked'), style: { left: x + 'px', top: '230px', height: '380px', width: '360px' }, 'aria-label': `${name}, ${act}, ${open ? rec : '잠김'}` },
          el('img', { src: img, alt: '' }), el('span', { text: name }), el('em', { text: act }), el('strong', { text: open ? rec : hint }));
        ui.appendChild(b);
        return b;
      };
      const open1 = midDone() >= 1, open2 = midDone() >= 2;
      const b1 = mk(620, 'sprites/king-bug.png', '왕관 도둑 급행열차', '휠 + 오른쪽 버튼', thRec, open1, '역 1곳 마치면 열림');
      const b2 = mk(1052, 'sprites/turbo-engine.png', '번개 정비소', '끌기 + 방향키', tuRec, open2, '역 2곳 마치면 열림');
      const choice = await c.promise(res => {
        c.on(b1, 'click', () => (open1 ? res('thief') : (sfx.no(), toast('경적·빵집·세탁소 중 한 곳을 마치면 열려요'))));
        c.on(b2, 'click', () => (open2 ? res('turbo') : (sfx.no(), toast('경적·빵집·세탁소 중 두 곳을 마치면 열려요'))));
      });
      go(choice);
    }
  };

  // ---------------- 차고 ① 왕관 도둑 급행열차 ----------------
  const PLAIN_WIN = j => ({ fx: [0.14, 0.39, 0.63][j], fy: 0.25, fw: 0.23, fh: 0.32 });
  const ROYAL_WIN = j => ({ fx: [0.27, 0.5, 0.72][j] - 0.085, fy: 0.46, fw: 0.17, fh: 0.22 });
  SCENES.thief = {
    bg: 'bg/garage.jpg',
    async run(c) {
      c.station = 'car';
      const hud = t => showPlayHud(`<b>왕관 도둑</b> ${t}`);
      hud('');
      // 시범: 시작 전 동작을 한 번
      const b0 = banner('바퀴로 찾고, 도둑에 오른쪽 톡!');
      const d1 = mouseDiagram('wheel', { x: 520, y: 300, label: '바퀴로 찾고', dir: 'down' });
      const d2 = mouseDiagram('right', { x: 950, y: 300, label: '도둑에 오른쪽' });
      const ex = el('div', { class: 'demo-win' }, el('img', { src: 'sprites/king-bug.png', alt: '' }));
      ex.style.left = '1180px'; ex.style.top = '330px';
      ui.appendChild(ex);
      handPoint({ x: 1050, y: 360 });
      const go1 = pill('출발!', { x: 836, y: 640 }); go1.classList.add('big'); go1.focus({ preventScroll: true });
      await waitClick(c, go1);
      b0.remove(); d1.remove(); d2.remove(); ex.remove(); go1.remove(); hideHand();

      const clock = makeClock(c, { onTick: t => hud(`정거장 <b>${Math.min(st + 1, 5)}</b>/5 · ${fmtTime(t)}`) });
      let st = 0, help = false, hb = null, streak = 0, bowed = false, arrows = null;
      const row = el('div', { class: 'caught-row', 'aria-label': '붙인 포획 객차' }, el('span', { text: '포획' }));
      ui.appendChild(row);
      const enableHelp = () => {
        if (hb) return;
        hb = helpButton(c, { x: 1450, y: 860, onOn: () => { help = true; } });
      };
      clock.start();
      const CAR_W = 560, PITCH = 620, CAR_Y = 250;
      for (st = 0; st < 5; st++) {
        const n = st < 2 ? 2 : 3;
        const royal = st === 4;
        const thiefCar = royal ? n - 1 : 1 + Math.floor(Math.random() * (n - 1)); // 처음 보이는 객차에는 없음 → 휠을 실제로
        const thiefWin = Math.floor(Math.random() * 3);
        const train = el('div', { class: 'thief-train' });
        world.appendChild(train);
        const wins = [];
        for (let i = 0; i < n; i++) {
          const isRoyal = royal && i === n - 1;
          const r = isRoyal ? { x: i * PITCH + 40, y: CAR_Y - 40, w: 470, h: 473 } : { x: i * PITCH, y: CAR_Y, w: CAR_W, h: CAR_W * 376 / 498 };
          spr(isRoyal ? 'sprites/royal-car.png' : 'sprites/plain-car.png', r, { parent: train, alt: isRoyal ? '왕실 객차' : `객차 ${i + 1}` });
          const rabbits = shuffle([0, 1, 2]).slice(0, 1 + Math.floor(Math.random() * 2));
          for (let j = 0; j < 3; j++) {
            const f = isRoyal ? ROYAL_WIN(j) : PLAIN_WIN(j);
            const wr = { x: r.x + f.fx * r.w, y: r.y + f.fy * r.h, w: f.fw * r.w, h: f.fh * r.h };
            const isThief = i === thiefCar && j === thiefWin;
            const who = isThief ? 'thief' : (!isRoyal && rabbits.includes(j)) ? 'rabbit' : 'empty';
            const w = el('div', { class: `tw ${who}`, style: { left: wr.x + 'px', top: wr.y + 'px', width: wr.w + 'px', height: wr.h + 'px' }, 'aria-label': who === 'thief' ? '왕관 도둑 창문' : who === 'rabbit' ? '토끼 손님 창문' : '빈 창문' });
            if (who === 'thief') w.append(el('img', { src: 'sprites/king-bug.png', alt: '' }));
            if (who === 'rabbit') w.append(el('img', { src: 'sprites/rabbit-window.png', alt: '' }));
            train.append(w);
            wins.push({ w, who, car: i });
          }
        }
        let v = 0;
        const viewX = () => W / 2 - (v * PITCH + CAR_W / 2);
        train.style.transform = `translateX(${W + 200}px)`;
        if (!SET.reduceMotion) { await c.wait(30); train.style.transition = 'transform .6s ease-out'; }
        train.style.transform = `translateX(${viewX()}px)`;
        await c.wait(SET.reduceMotion ? 50 : 650);
        train.style.transition = SET.reduceMotion ? 'none' : 'transform .42s ease-in-out';
        const step = d => { const nv = clamp(v + d, 0, n - 1); if (nv === v) return; v = nv; train.style.transform = `translateX(${viewX()}px)`; };
        const offWheel = wheelStepper(c, { onStep: step, lock: 450 });
        const bn = banner(royal ? '왕실 객차가 왔어요! 도둑을 찾아 오른쪽 톡!' : '바퀴로 찾고, 도둑에 오른쪽 톡!', { small: true });
        if (help && !arrows) {
          arrows = el('div', { class: 'help-arrows', style: { top: '720px' } },
            el('button', { type: 'button', class: 'keycap big', 'aria-label': '앞 객차', text: '◀' }), el('button', { type: 'button', class: 'keycap big', 'aria-label': '뒤 객차', text: '▶' }));
          ui.appendChild(arrows);
        }
        const offArrows = arrows ? (() => { const bs = arrows.querySelectorAll('button'); const f1 = () => step(-1), f2 = () => step(1); bs[0].addEventListener('click', f1); bs[1].addEventListener('click', f2); return () => { bs[0].removeEventListener('click', f1); bs[1].removeEventListener('click', f2); }; })() : () => {};
        let wrong = 0, leftTries = 0;
        const thiefW = wins.find(x => x.who === 'thief');
        const stopIdle = idle(c, () => (v === thiefCar ? handPoint(center(thiefW.w.getBoundingClientRect && { x: viewX() + parseFloat(thiefW.w.style.left), y: parseFloat(thiefW.w.style.top), w: parseFloat(thiefW.w.style.width), h: parseFloat(thiefW.w.style.height) })) : handPoint({ x: 836, y: 760 })));
        const offs = [];
        await c.promise(res => {
          wins.forEach(x => {
            offs.push(onLocal(c, x.w, 'contextmenu', e => {
              e.preventDefault();
              if (x.who === 'thief') { res(); return; }
              wrong++;
              sfx.no();
              if (x.who === 'rabbit') { x.w.classList.remove('shake'); void x.w.offsetWidth; x.w.classList.add('shake'); toast('토끼 손님이에요. 왕관을 찾아요!', { y: 160 }); }
              else toast('빈 창문이에요', { y: 160 });
            }));
            offs.push(onLocal(c, x.w, 'click', () => {
              if (x.who !== 'thief') return;
              if (help) { res(); return; }
              leftTries++; toast('오른쪽 버튼이에요!', { y: 160 });
              if (leftTries >= 2) enableHelp();
            }));
          });
        });
        offs.forEach(f => f()); offWheel(); offArrows(); stopIdle(); bn.remove();
        // 찰칵! 창살이 내려오고 포획 객차가 붙는다
        sfx.stamp();
        const bars = el('div', { class: 'bars' });
        thiefW.w.append(bars);
        if (!SET.reduceMotion) bars.animate([{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }], { duration: 300, easing: 'ease-in' });
        streak = wrong === 0 ? streak + 1 : 0;
        row.append(el('img', { src: 'sprites/plain-car.png', alt: '포획 객차' }));
        if (streak >= 3 && !bowed) {
          bowed = true;
          wins.filter(x => x.car === v).forEach((x, i) => c.later(() => x.w.classList.add('gold-lamp'), i * 250));
          const kb = thiefW.w.querySelector('img');
          if (kb && !SET.reduceMotion) kb.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(18deg) translateY(6px)' }, { transform: 'rotate(0)' }], { duration: 900 });
          toast('3번 연속 첫 시도! 도둑이 인사해요', { y: 160 });
        }
        await c.wait(700);
        if (royal) {
          // 왕관이 금고로 → 금고를 두 번 톡톡
          const tr = thiefW.w.getBoundingClientRect(), sr = stage.getBoundingClientRect();
          const from = { x: (tr.left - sr.left) / SCALE, y: (tr.top - sr.top) / SCALE - 40, w: 140, h: 75 };
          const crown = spr('sprites/crown.png', from, { z: 20, alt: '왕관' });
          const safe = el('button', { type: 'button', class: 'safe', 'aria-label': '금고: 왼쪽 두 번' }, el('i', { class: 'dial' }));
          safe.style.left = '736px'; safe.style.top = '700px';
          ui.appendChild(safe);
          await moveTo(crown, { x: 776, y: 690, w: 120, h: 64 }, { d: 700, via: [{ x: 800, y: 420, w: 140, h: 75, offset: 0.5 }], ease: 'ease-in' });
          sfx.thud(); crown.remove();
          const b2 = banner('금고를 두 번 톡톡!', { small: true });
          const d3 = mouseDiagram('dbl', { x: 1000, y: 700, label: '왼쪽 두 번' });
          const r = await waitDouble(c, safe, { onSingle: () => wiggle(safe), helpAt: { x: 836, y: 640 }, demoAt: { x: 836, y: 770 }, helpOn: help });
          if (r.help) help = true;
          b2.remove(); d3.remove();
          safe.classList.add('open'); sfx.fanfare();
          clock.stop();
          break;
        }
        train.style.transition = SET.reduceMotion ? 'none' : 'transform .7s ease-in';
        train.style.transform = `translateX(${-PITCH * n - 200}px)`;
        await c.wait(SET.reduceMotion ? 50 : 720);
        train.remove();
      }
      // 기록: 최단 완주 시간 (도움 완주는 따로)
      const t = clock.t, rec = P.records.thief;
      rec.plays++;
      if (help) rec.bestHelp = rec.bestHelp == null ? t : Math.min(rec.bestHelp, t);
      else rec.best = rec.best == null ? t : Math.min(rec.best, t);
      const firstReward = !P.challenge.car;
      P.challenge.car = true;
      save();
      const dim = el('div', { class: 'dim' }); ui.appendChild(dim);
      ui.appendChild(el('div', { class: 'result-pop', role: 'status' },
        el('div', { class: 'big', text: `${help ? '도움 ' : ''}완주 ${fmtTime(t)}` }),
        el('div', { text: help ? `도움 완주 최고 ${fmtTime(rec.bestHelp)}` : `내 최고 ${fmtTime(rec.best)}` }),
        firstReward ? el('div', { text: '탐정 모자가 내 기차에 걸려요!' }) : null));
      const again = pill('다시 하기', { x: 700, y: 640 });
      const mp = pill('지도로', { x: 980, y: 652, cls: 'ghost', icon: 'ui/flag.png' });
      again.focus({ preventScroll: true });
      const ch = await c.promise(r => { c.on(again, 'click', () => r('thief')); c.on(mp, 'click', () => r('map')); });
      go(ch);
    }
  };

  // ---------------- 차고 ② 번개 정비소 (45초) ----------------
  const PARTS = { horn: { img: 'sprites/horn.png', name: '경적', ratio: 377 / 416 }, bell: { img: 'sprites/bell.png', name: '종', ratio: 474 / 462 }, gear: { img: 'sprites/turbo-gear.png', name: '톱니', ratio: 448 / 428 } };
  SCENES.turbo = {
    bg: 'bg/junction.jpg',
    async run(c, o) {
      c.station = 'track';
      const practice = !!o.practice;
      const hud = t => showPlayHud(`<b>번개 정비소</b> ${t}`);
      hud(practice ? '시계 없는 연습' : '');
      const ENG = { x: 836 - 190, y: 640, w: 380, h: 276 };
      const SLOT = { x: ENG.x - 175, y: ENG.y + 40, w: 150, h: 150 };
      const signL = L('14-switch-track', 'sprites/bug-bun.png');
      const flagPos = { L: { x: signL.x - 10, y: signL.y - 40, w: 150, h: 153 }, R: { x: W - signL.x - signL.w - 80, y: signL.y - 40, w: 150, h: 153 } };
      // 시범
      const b0 = banner('톱니를 끌어 기차를 고쳐!');
      const d0 = mouseDiagram('drag', { x: 1420, y: 640, label: '누른 채 끌기' });
      let eng = spr('sprites/turbo-engine.png', ENG, { alt: '번개 기관차' });
      handDrag({ x: 400, y: 760 }, center(SLOT));
      const go1 = pill(practice ? '연습 시작' : '45초 시작', { x: 836, y: 300 }); go1.classList.add('big'); go1.focus({ preventScroll: true });
      await waitClick(c, go1);
      go1.remove(); b0.remove(); hideHand();
      const G = { n: 0, help: false, keyTurbo: 0, ended: false };
      const timeUp = new Promise(r => { G.end = r; });
      const clock = makeClock(c, { limit: practice ? 0 : 45, onTick: t => { if (!practice) hud(`이번 <b>${G.n}</b>건 · 남은 <b>${Math.ceil(45 - t)}</b>초`); }, onEnd: () => { G.ended = true; G.end('time'); } });
      clock.start();
      const order = shuffle(['gear', 'horn', 'bell']);
      const sides = shuffle(['L', 'R', 'L', 'R', 'R', 'L']);
      const race = p => Promise.race([p, timeUp]);
      let k = 0;
      while (!G.ended && !(practice && G.n >= 3)) {
        // ---- 수리: 같은 그림 부품을 빈자리로 ----
        const need = order[k % 3];
        const sil = spr(PARTS[need].img, { ...SLOT, h: SLOT.w * PARTS[need].ratio }, { cls: 'silhouette', alt: '' });
        sil.style.zIndex = 2;
        const cands = k === 0 ? [need] : shuffle([need, rand(Object.keys(PARTS).filter(x => x !== need))]);
        const homes = cands.length === 1 ? [{ x: 330, y: 700, w: 190, h: 190 }] : [{ x: 300, y: 720, w: 150, h: 150 }, { x: 1230, y: 720, w: 150, h: 150 }];
        const items = cands.map((id, i) => {
          const h = { ...homes[i], h: homes[i].w * PARTS[id].ratio };
          const e = spr(PARTS[id].img, h, { alt: PARTS[id].name + ' 부품', z: 6 });
          return { id, e, home: h };
        });
        const bn = banner('같은 그림 부품을 끌어 고쳐!', { small: true });
        const zone = { x: SLOT.x - 70, y: SLOT.y - 70, w: SLOT.w + 140, h: SLOT.h + 140 };
        items.filter(x => x.id !== need).forEach(x => dragDeliver(c, x.e, { zones: [{ id: 'slot', rect: zone, correct: false }], home: x.home }).catch(() => {}));
        const mine = items.find(x => x.id === need);
        const got = await race(dragDeliver(c, mine.e, { zones: [{ id: 'slot', rect: zone, correct: true }], home: mine.home, glowEl: sil }));
        bn.remove();
        if (G.ended) { items.forEach(x => x.e.remove()); sil.remove(); break; }
        if (got.method === 'click') G.help = true;
        await moveTo(mine.e, { ...SLOT, h: SLOT.w * PARTS[need].ratio }, { d: 250 });
        sil.remove();
        items.filter(x => x !== mine).forEach(x => fadeOut(x.e, 250));
        sfx.ok(); sparkleAt(center(SLOT), 150);
        await hop(eng, 18, 300);
        // ---- 운전: 깃발 쪽 화살표 (끌기와 같은 순간에 요구하지 않음) ----
        const side = sides[k % sides.length];
        const flag = spr('sprites/finish-flag.png', flagPos[side], { cls: 'float', alt: `결승 깃발 (${side === 'L' ? '왼쪽' : '오른쪽'})` });
        const bn2 = banner('깃발 쪽 화살표!', { small: true });
        const keys = el('div', { class: 'help-arrows', style: { top: '235px' }, 'aria-hidden': 'true' }, el('span', { class: 'keycap big', text: '←' }), el('span', { class: 'keycap big', text: '→' }));
        ui.appendChild(keys);
        let off = () => {};
        const pickP = c.promise(res => {
          off = onLocal(c, document, 'keydown', e => {
            if (teacherDlg.open || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            e.preventDefault(); if (e.repeat) return;
            const s = e.key === 'ArrowLeft' ? 'L' : 'R';
            if (s === side) res(); else { sfx.no(); wiggle(eng); wiggle(flag); }
          });
        });
        await race(pickP);
        off(); bn2.remove(); keys.remove();
        if (G.ended) { flag.remove(); mine.e.remove(); break; }
        sfx.steam();
        mine.e.remove();
        const tgt = side === 'L' ? { x: 300, y: 270, w: 110, h: 80 } : { x: 1260, y: 270, w: 110, h: 80 };
        if (side === 'L') eng.style.scale = '-1 1';
        await race(moveTo(eng, tgt, { d: 900, via: [{ x: 776, y: 470, w: 200, h: 145, offset: 0.5 }], ease: 'ease-in' }));
        flag.remove();
        G.n++;
        if (!practice) hud(`이번 <b>${G.n}</b>건 · 남은 <b>${Math.ceil(45 - clock.t)}</b>초`);
        eng.remove();
        if (G.ended) break;
        eng = spr('sprites/turbo-engine.png', ENG, { alt: '번개 기관차' });
        popIn(eng, 300);
        // ---- 3건마다 Space 터보 (시계 잠시 멈춤, 3초 뒤 자동 출발) ----
        if (G.n % 3 === 0) {
          clock.hold = true;
          const bn3 = banner('Space로 터보!');
          const sp = el('div', { class: 'keycap big hot', style: { position: 'absolute', left: '836px', top: '250px', translate: '-50% 0', minWidth: '420px', fontSize: '46px' }, text: 'Space' });
          ui.appendChild(sp);
          let offS = () => {};
          const how = await c.promise(res => {
            offS = onLocal(c, document, 'keydown', e => { if ((e.code === 'Space' || e.key === ' ') && !e.repeat && !teacherDlg.open) { e.preventDefault(); res('key'); } });
            c.later(() => res('auto'), 3000);
          });
          offS(); bn3.remove(); sp.remove();
          if (how === 'key') G.keyTurbo++; // 자동 출발은 키보드 성공으로 세지 않음
          const gear = spr('sprites/turbo-gear.png', { x: 760, y: 160, w: 150, h: 157 }, { z: 9, alt: '' });
          if (!SET.reduceMotion) gear.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(720deg)' }], { duration: 1100 });
          await moveTo(eng, { ...ENG, x: W + 50 }, { d: 700, ease: 'ease-in' });
          gear.remove();
          place(eng, { ...ENG, x: -420 }); await moveTo(eng, ENG, { d: 500, ease: 'ease-out' });
          clock.hold = false;
        }
        k++;
      }
      clock.stop();
      d0.remove();
      const rec = P.records.turbo;
      if (!practice) {
        rec.plays++;
        if (G.help) rec.bestHelp = Math.max(rec.bestHelp || 0, G.n); else rec.best = Math.max(rec.best || 0, G.n);
      }
      const firstReward = !P.challenge.track && !practice && G.n > 0;
      if (firstReward) P.challenge.track = true;
      save();
      const dim = el('div', { class: 'dim' }); ui.appendChild(dim);
      ui.appendChild(el('div', { class: 'result-pop', role: 'status' },
        el('div', { class: 'big', text: practice ? `연습 ${G.n}건 완료!` : `이번 ${G.n}건 · 내 최고 ${G.help ? `${rec.bestHelp}건(도움)` : `${rec.best}건`}` }),
        firstReward ? el('div', { text: '번개 톱니가 내 기차에 붙어요!' }) : null,
        G.keyTurbo ? el('div', { text: `Space 터보 ${G.keyTurbo}번` }) : null));
      const btns = [];
      if (!practice && G.n === 0) btns.push(['시간 없이 연습', 'practice']);
      btns.push(['다시 하기', 'again'], ['지도로', 'map']);
      const els = btns.map(([t, v], i) => [pill(t, { x: 836 + (i - (btns.length - 1) / 2) * 300, y: 640, cls: v === 'map' ? 'ghost' : '' }), v]);
      els[0][0].focus({ preventScroll: true });
      const ch = await c.promise(r => els.forEach(([b, v]) => c.on(b, 'click', () => r(v))));
      if (ch === 'map') go('map'); else go('turbo', { practice: ch === 'practice' });
    }
  };

  // 기본 코스 마우스 실습으로 칸 교체 (칸 수는 그대로)
  MISSIONS.horn[0] = hornWindows;
  MISSIONS.bakery[1] = bakeryParcels;
  MISSIONS.laundry[1] = laundryWheel;

  /* ============================================================
   * 9. 상단 표시 · 선생님 메뉴 · 시작
   * ============================================================ */
  const soundBtn = $('#soundBtn');
  function setSound(on) {
    SET.sound = on;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    $('#soundIcon').textContent = on ? '🔊' : '🔇';
    if (on) { audio(); sfx.pop(); }
  }
  soundBtn.addEventListener('click', () => setSound(!SET.sound));
  stage.addEventListener('mousedown', e => {
    const inp = ACTIVE.input;
    if (inp && document.contains(inp) && e.target !== inp && !e.target.closest('button')) e.preventDefault();
  });

  // 선생님 메뉴: 1초 길게 누르기 또는 Shift+Enter
  const tBtn = $('#teacherBtn'), tFill = tBtn.querySelector('.fill');
  let pressT = null, pressA = null;
  const pressStart = e => {
    if (e.button !== undefined && e.button !== 0) return;
    pressA = tFill.animate([{ height: '0%' }, { height: '100%' }], { duration: 900, fill: 'forwards' });
    pressT = setTimeout(() => { pressCancel(); openTeacher(); }, 900);
  };
  const pressCancel = () => { clearTimeout(pressT); pressT = null; if (pressA) { pressA.cancel(); pressA = null; } };
  tBtn.addEventListener('pointerdown', pressStart);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => tBtn.addEventListener(t, pressCancel));
  tBtn.addEventListener('keydown', e => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); openTeacher(); } });
  teacherDlg.addEventListener('close', () => {
    document.documentElement.classList.toggle('reduce', !!SET.reduceMotion);
    if (ACTIVE.input && document.contains(ACTIVE.input)) setTimeout(() => ACTIVE.input && ACTIVE.input.focus({ preventScroll: true }), 30);
  });

  function statsText() {
    const S = P.stats;
    const st = ORDER.map(id => {
      const p = P.prog[id];
      const s = p.st === 'done' ? '✓' : p.st === 'skipped' ? '(교사 건너뜀)' : p.st === 'doing' ? `${p.m}/${ST[id].missions.length}칸` : '–';
      return `${ST[id].name} ${s}`;
    }).join(' · ');
    const hints = Object.entries(S.hints).map(([k, v]) => `${(ST[k] && ST[k].name) || { car: '수상한 객차', track: '방향키 배송' }[k] || k} ${v}`).join(', ') || '없음';
    return [
      `진행: ${st}`,
      `축제 준비: ${MID.filter(s => has(COLLECT[s].item)).map(s => COLLECT[s].name).join('·') || '없음'} · 특급 리본 ${P.ribbons.length}`,
      `자모 첫 시도 성공: ${S.jamo.ok}/${S.jamo.t}`,
      `낱말 첫 제출 정답: ${S.word.ok}/${S.word.t}  (출발역 '가'·고쳐 쓰기·'모두 모여' 제외)`,
      `고쳐 쓰기 완료: ${S.fix}건`,
      `띄어쓰기 구절: ${S.phrase ? '완료' : '아직'}${S.phraseHelped ? ' · 띄어쓰기 도움받음' : ''}`,
      `한/영 안내 표시: ${S.hanyeong}회`,
      `옮기기 조작: 끌기 ${S.del.drag} · 클릭해서 옮기기 ${S.del.click}`,
      `힌트 손 그림: ${hints}`,
      `마우스 기술(기본 코스) — 왼쪽 두 번: 혼자 ${S.skill.dbl.self} · 도움 ${S.skill.dbl.help} / 오른쪽: 혼자 ${S.skill.right.self} · 도움 ${S.skill.right.help} / 휠: 혼자 ${S.skill.wheel.self} · 도움 ${S.skill.wheel.help} / 끌어 놓기: 혼자 ${S.skill.drag.self} · 클릭 대체 ${S.skill.drag.help}`,
      `얼음별 축제: ${P.records.ice.plays}판 · 최고 ${P.records.ice.best}개${P.records.ice.bestHelp ? ` · 도움 최고 ${P.records.ice.bestHelp}개` : ''}`,
      `왕관 도둑: ${P.records.thief.plays}판${P.records.thief.best != null ? ` · 최단 ${fmtTime(P.records.thief.best)}` : ''}${P.records.thief.bestHelp != null ? ` · 도움 완주 ${fmtTime(P.records.thief.bestHelp)}` : ''} / 번개 정비소: ${P.records.turbo.plays}판 · 최고 ${P.records.turbo.best}건${P.records.turbo.bestHelp ? ` · 도움 ${P.records.turbo.bestHelp}건` : ''}`,
      `저장: ${memOnly ? '이 실행 중 메모리 (탭 저장 불가)' : '이 탭 sessionStorage'}`
    ].join('\n');
  }

  function openTeacher() {
    if (teacherDlg.open) return;
    const chk = (label, val, on) => el('label', {}, el('input', { type: 'checkbox', checked: val, onchange: e => on(e.target.checked) }), label);
    const radio = (name, label, val, cur, on) => el('label', {}, el('input', { type: 'radio', name, checked: val === cur, onchange: () => on(val) }), label);
    const txt = (label, val, on) => el('label', { style: { display: 'block' } }, el('div', { text: label }), el('input', { type: 'text', value: val, oninput: e => on(e.target.value) }));
    const rows = ORDER.map(id => el('div', { class: 'trow' },
      el('span', { text: `${ST[id].name} (${P.prog[id].st === 'done' ? '완료' : P.prog[id].st === 'skipped' ? '건너뜀' : `${P.prog[id].m}/${ST[id].missions.length}`})` }),
      el('button', { type: 'button', text: '들어가기', onclick: () => { teacherDlg.close(); go('station', { id }); } }),
      el('button', { type: 'button', text: '건너뜀 처리', disabled: P.prog[id].st === 'done' ? true : undefined, onclick: () => { if (P.prog[id].st !== 'done') { P.prog[id].st = 'skipped'; save(); } teacherDlg.close(); go('map'); } })));
    teacherDlg.replaceChildren(
      el('h2', { id: 'teacherTitle', text: '선생님 메뉴' }),
      el('div', { class: 'note', text: '학생 진행은 이 탭(sessionStorage)에만 익명으로 저장되어, 같은 탭 새로고침은 지도에서 이어 합니다. 건너뜀 처리한 역은 다음 역을 열지만 완료 통계와 보상에서 빠집니다.' }),
      el('h3', { text: '역' }),
      ...rows,
      el('div', { class: 'grid', style: { marginTop: '8px' } },
        el('button', { type: 'button', text: '지도', onclick: () => { teacherDlg.close(); go('map'); } }),
        el('button', { type: 'button', text: '얼음별 축제', onclick: () => { teacherDlg.close(); go('ice', { replay: P.prog.boss.st === 'done' }); } }),
        el('button', { type: 'button', text: '왕관 도둑', onclick: () => { teacherDlg.close(); go('thief'); } }),
        el('button', { type: 'button', text: '번개 정비소', onclick: () => { teacherDlg.close(); go('turbo'); } }),
        el('button', { type: 'button', text: '기차표', onclick: () => { teacherDlg.close(); go('result'); } })),
      el('h3', { text: '도움' }),
      el('div', { class: 'grid' },
        el('button', { type: 'button', text: '지금 손 그림 힌트 보여 주기', onclick: () => { teacherDlg.close(); setTimeout(() => ctx && ctx.hintNow && ctx.hintNow(), 200); } }),
        el('button', { type: 'button', class: 'danger', text: '새 모험 (학생 상태 초기화)', onclick: () => {
          if (!confirm('이 탭의 학생 진행·보상·기록을 모두 지우고 처음 지도부터 시작할까요? (선생님 설정은 남습니다)')) return;
          P = freshP();
          try { sessionStorage.removeItem(RUN_KEY); } catch (e) { /* 무시 */ }
          teacherDlg.close(); go('map');
        } })),
      el('h3', { text: '이 판의 결과 (교사용)' }),
      el('div', { class: 'stats', text: statsText() }),
      el('h3', { text: '소리 · 효과' }),
      chk('소리 켜기', SET.sound, v => setSound(v)),
      chk('움직임 줄이기 (정지 장면으로 전환)', SET.reduceMotion, v => { SET.reduceMotion = v; saveSettings(); }),
      el('h3', { text: '입력 판정' }),
      el('div', { text: '경적 언덕 자모 판정 방식' }),
      radio('jm', '키 위치로 판정 (한/영 상태와 상관없음)', 'key', SET.jamoMode, v => { SET.jamoMode = v; saveSettings(); }),
      radio('jm', '자모 입력칸으로 판정 (학교 입력기에서 키 위치 판정이 불안정할 때)', 'input', SET.jamoMode, v => { SET.jamoMode = v; saveSettings(); }),
      chk('Shift 글자 사용 (ㄲ ㄸ ㅃ ㅆ ㅉ, 도전 낱말 토끼·꼬리)', SET.shift, v => { SET.shift = v; saveSettings(); }),
      txt('한/영 키 이름 (PC실 키보드 표기)', SET.hanyeongLabel, v => { SET.hanyeongLabel = v || '한/영'; saveSettings(); }),
      el('h3', { text: '낱말 (띄어쓰기로 구분, 이 브라우저에 저장)' }),
      txt('경적 언덕 자모 (새 모험부터 적용)', SET.jamo, v => { SET.jamo = v; saveSettings(); }),
      txt('방향키 배송 낱말 (Shift 끔일 때)', SET.trackWords, v => { SET.trackWords = v; saveSettings(); }),
      el('div', { class: 'note', text: `고정: 출발역 '가', 빵집 '우유'·'포도'·'${CFG.bakeWord}', 세탁소 그림 낱말·고쳐 쓰기·'${CFG.rainWord}', 광장 '${CFG.phrase}'. 바꾸려면 js/config.js를 고치세요.` }),
      el('div', { style: { marginTop: '18px', textAlign: 'right' } }, el('button', { type: 'button', class: 'primary', text: '닫기', onclick: () => teacherDlg.close() }))
    );
    teacherDlg.showModal();
  }

  // ---- 시작: 늘 마을 지도부터 (같은 탭 새로고침이면 이어 하기) ----
  document.documentElement.classList.toggle('reduce', !!SET.reduceMotion);
  bgImg.addEventListener('dragstart', e => e.preventDefault());
  window.TWOHANDS = { go, get P() { return P; }, SET, ST };
  go('map', { instant: true });
})();
