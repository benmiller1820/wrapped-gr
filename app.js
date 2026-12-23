/* Shared logic: identical in both repos. Everything personal lives in config.js. */
'use strict';

// ---------- Tuning ----------
const LOOP_PULLS = [4, 4, 3];     // good drags per bow loop (the last loop needs its count twice)
const WRONG_WAY_COST = 0.5;       // how much a wrong-way drag undoes
const TAPE_PULLS = 4;             // taps per piece of tape (a drag counts as two)
const PAPER_STEP = 0.25;          // how far one pull or tap peels the paper
const PAPER_DONE = 0.7;           // past this, the rest tears off by itself
const PUZZLE_SIZE = 3;            // 3 = 3x3, 4 = 4x4
const PUZZLE_SHUFFLE = 10;        // random moves used to scramble the puzzle
const MOVES_BEFORE_OFFER = 50;    // then a button offers to solve the puzzle
const GUESSES_BEFORE_REVEAL = 3;
const COMPUTER_WAIT = 10;         // seconds before the button shows on the computer screen
const REVEAL_WAIT = 20;           // the same on the last screen, for a site that has an extra one
const MUSIC_VOLUME = 0.7;         // during the challenges; 0 turns the music off

const $ = (sel) => document.querySelector(sel);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = $('#stage');

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

// ---------- Saved progress ----------
// Both sites can share one github.io origin, so the key includes the name.
const SAVE_KEY = 'unwrap:' + CONFIG.name;
const FRESH = {
  phase: 'ready',
  loop: 0, pulls: 0, retied: false,
  tapes: [0, 0, 0, 0, 0, 0],
  panel: 0, peel: 0,
  challenge: 0, tiles: null, moves: 0, guesses: 0,
};
let S = { ...FRESH };
try { S = { ...FRESH, ...JSON.parse(sessionStorage.getItem(SAVE_KEY)) }; } catch { /* start fresh */ }
function save() {
  try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* private mode */ }
}

// ---------- Answers ----------
// Case, punctuation and spacing never matter: "Knock, knock!" equals "knockknock".
const normalize = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// cyrb53: a small checksum, enough to keep answers out of view-source. Unlike
// crypto.subtle it also works over plain http when testing on a phone.
function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
// For editing config.js: run hashAnswer("new answer") in the browser console.
window.hashAnswer = (text) => hash(normalize(text));
const isRight = (text, hashes) => hashes.includes(hash(normalize(text)));
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

// ---------- Sound (all synthesised, no files) ----------
let audio = null;
function unlockAudio() {
  try {
    if (!audio) {
      // Lets sound play on iPhones even with the side switch on silent.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      audio = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
    updateMusic();
  } catch { /* no audio, carry on silently */ }
}
// Re-unlock after a reload or a locked phone: any touch will do.
for (const type of ['pointerdown', 'pointerup', 'keydown']) {
  addEventListener(type, () => { if (S.phase !== 'ready') unlockAudio(); }, true);
}

function tone(from, to, length, { type = 'triangle', gain = 0.2, at = 0, out = audio?.destination } = {}) {
  if (!audio) return;
  const t = audio.currentTime + at;
  const osc = audio.createOscillator(), amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.02);
}
function rip(length, pitch, gain = 0.35) {
  if (!audio) return;
  const size = Math.ceil(audio.sampleRate * length);
  const buffer = audio.createBuffer(1, size, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let crackle = 1;
  for (let i = 0; i < size; i++) {
    if (i % 90 === 0) crackle = 0.25 + Math.random() * 0.75;
    data[i] = (Math.random() * 2 - 1) * crackle * (1 - i / size);
  }
  const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), amp = audio.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = 0.7;
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(audio.destination);
  src.start();
}
const chord = (notes, gap) => notes.forEach((n, i) => tone(n, n, 0.45, { at: i * gap, gain: 0.18 }));
const sound = {
  pull: () => tone(260, 420, 0.16),
  wrong: () => tone(300, 130, 0.3, { type: 'sawtooth', gain: 0.1 }),
  pop: () => { tone(200, 900, 0.12, { gain: 0.3 }); chord([523, 784], 0.08); },
  cheer: () => chord([523, 659, 784, 1047, 1319], 0.09),
  joke: () => {
    tone(220, 200, 0.25, { type: 'square', gain: 0.07 });
    tone(165, 110, 0.6, { type: 'square', gain: 0.07, at: 0.28 });
  },
  tape: () => rip(0.16, 3600),
  tapeOff: () => rip(0.35, 4200, 0.45),
  peel: () => rip(0.35, 1700),
  tear: () => rip(0.8, 1300, 0.6),
  slide: () => tone(170, 120, 0.07, { gain: 0.25 }),
  thud: () => tone(130, 50, 0.16, { type: 'sine', gain: 0.5 }),
};

// ---------- Music: a slapstick oom-pah "Three Blind Mice" (public domain) ----------
// One entry per 6/8 bar: [semitones above the key note, length in eighths]
const MICE = [[4, 3], [2, 3]], HOME = [[0, 6]], RUN = [[7, 3], [5, 2], [5, 1]];
const CHASE = [[12, 2], [12, 1], [11, 1], [9, 1], [11, 1]], WIFE = [[12, 2], [7, 1], [7, 2], [7, 1]];
const TUNE = [
  MICE, HOME, MICE, HOME, RUN, [[4, 6]], RUN, [[4, 5], [7, 1]],
  CHASE, WIFE, CHASE, WIFE,
  [[12, 1], [12, 1], [12, 1], [11, 1], [9, 1], [11, 1]], [[12, 1], [7, 1], [7, 1], [7, 2], [5, 1]],
  MICE, HOME,
];
const PASSES = [ // each time round it gets sillier, then starts over
  { key: 0, beat: 0.165 }, { key: 2, beat: 0.15 }, { key: 4, beat: 0.135 }, { key: -3, beat: 0.2 },
];
let band = null; // { out, timer, bar, next } while playing

function playBar(bar, start, out) {
  const { key, beat } = PASSES[Math.floor(bar / TUNE.length) % PASSES.length];
  const i = bar % TUNE.length, notes = TUNE[i];
  const pitch = (semitones) => 440 * 2 ** ((semitones + key) / 12);
  const play = (from, to, eighth, length, type, gain) =>
    tone(from, to, length, { type, gain, out, at: start + eighth * beat - audio.currentTime });

  let at = 0;
  for (const [note, length] of notes) {
    play(pitch(note) * 0.96, pitch(note), at, Math.min(length, 3) * beat * 0.95, 'square', 0.16);
    at += length;
  }
  for (const half of [0, 3]) {
    const tense = half === 3 && (notes === MICE || notes === RUN); // the V7 chord
    const bass = pitch(tense ? -17 : half ? -17 : -12);
    play(bass, bass * 0.97, half, beat * 1.5, 'sawtooth', 0.3);
    for (const n of tense ? [-1, 2, 5] : [0, 4, 7]) play(pitch(n - 12), pitch(n - 12), half + 2, beat * 0.7, 'triangle', 0.12);
  }
  // Silly noises while the tune holds a long note
  if (i === 1 || i === 5) for (const e of [3, 4, 5]) play(1100 - e * 90, 600, e, 0.06, 'sine', 0.5);
  if (i === 3) play(450, 1700, 3, beat * 2.6, 'sine', 0.22);
  if (i === 7) play(1600, 350, 2, beat * 2.6, 'sine', 0.22);
  if (i === 15) [[3, 180], [4, 150], [5, 110]].forEach(([e, hz]) => play(hz * 1.3, hz, e, beat, 'sawtooth', 0.3));
  return start + 6 * beat;
}
function updateMusic() {
  const wanted = audio && MUSIC_VOLUME > 0 && S.phase === 'challenges';
  if (wanted && !band) {
    const out = audio.createGain(), soft = audio.createBiquadFilter();
    out.gain.value = MUSIC_VOLUME;
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    out.connect(soft).connect(audio.destination);
    band = { out, bar: 0, next: audio.currentTime + 0.4 };
    const queue = () => {
      if (band.next < audio.currentTime) band.next = audio.currentTime + 0.05; // timers were paused
      while (band.next < audio.currentTime + 0.6) band.next = playBar(band.bar++, band.next, band.out);
    };
    queue();
    band.timer = setInterval(queue, 150);
  } else if (!wanted && band) {
    clearInterval(band.timer);
    band.out.gain.setTargetAtTime(0, audio.currentTime, 0.08);
    band = null;
  }
}
// Go quiet when the phone is locked or she switches apps
document.addEventListener('visibilitychange', () => {
  if (!audio) return;
  (document.hidden ? audio.suspend() : audio.resume()).catch(() => {});
});

// ---------- Confetti ----------
const canvas = $('#confetti');
let bits = [], confettiOn = false;
function confetti(count = 130, x = 0.5, y = 0.45) {
  if (calm) return;
  const w = canvas.width = stage.clientWidth, h = canvas.height = stage.clientHeight;
  const colours = ['#f0b93a', '#ffffff', CONFIG.themeColor, '#ff8fa3', '#7fd1c7'];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, speed = (0.3 + Math.random()) * w * 0.022;
    bits.push({
      x: x * w, y: y * h, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - w * 0.016,
      size: 5 + Math.random() * 7, spin: Math.random() * 6, turn: (Math.random() - 0.5) * 0.4,
      colour: colours[i % colours.length],
    });
  }
  if (confettiOn) return;
  confettiOn = true;
  const ctx = canvas.getContext('2d');
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 16.7, 3));
    last = now;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    bits = bits.filter((b) => b.y < canvas.height + 20);
    for (const b of bits) {
      b.vy += 0.28 * dt;
      b.vx *= 0.985 ** dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.spin += b.turn * dt;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin);
      ctx.scale(1, Math.cos(b.spin * 2));
      ctx.fillStyle = b.colour;
      ctx.fillRect(-b.size / 2, -b.size / 3, b.size, b.size / 1.5);
      ctx.restore();
    }
    confettiOn = bits.length > 0;
    if (confettiOn) requestAnimationFrame(frame);
  });
}

// ---------- Small helpers ----------
function say(text) {
  const label = $('#say');
  label.textContent = text;
  label.classList.remove('pop');
  void label.offsetWidth; // restart the animation
  label.classList.add('pop');
}

// One-finger drags. end(dx, dy) also fires for taps, with a tiny distance.
function onDrag(node, { start, move, end, cancel }) {
  let id = null, x0 = 0, y0 = 0;
  node.addEventListener('pointerdown', (e) => {
    if (id !== null || e.button > 0 || start?.() === false) return;
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    node.setPointerCapture(id);
  });
  node.addEventListener('pointermove', (e) => {
    if (e.pointerId === id) move?.(e.clientX - x0, e.clientY - y0);
  });
  node.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    end?.(e.clientX - x0, e.clientY - y0);
  });
  node.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    cancel?.();
  });
}

function onEnter(node, action) {
  node.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    action();
  });
}

// ---------- Phases ----------
const PHASES = {
  ready: showReady, bow: showBow, paper: showPaper,
  challenges: showChallenge, gate: showGate, reveal: showReveal, extra: showExtra,
};
function go(phase) {
  S.phase = phase;
  save();
  render();
}
function render() {
  const at = Object.keys(PHASES).indexOf(S.phase);
  $('#screen').hidden = !['ready', 'gate', 'reveal', 'extra'].includes(S.phase);
  $('#ribbon').hidden = at > 1;
  $('#bow').style.display = at > 1 ? 'none' : '';
  $('#paper').style.display = at > 2 ? 'none' : '';
  $('#tapes').hidden = $('#corners').hidden = S.phase !== 'paper';
  $('#lid').hidden = at > 2;
  $('#inside').hidden = at < 2 || at > 3;
  $('#say').textContent = '';
  updateMusic();
  PHASES[S.phase]();
}

const fullScreen = (...content) => $('#screen').replaceChildren(...content);

// ---------- 0. Volume ----------
function showReady() {
  fullScreen(
    el('h1', { textContent: 'Turn your volume up 🔊' }),
    el('button', {
      className: 'btn', textContent: 'Ready', onclick() {
        unlockAudio();
        sound.cheer();
        go('bow');
      },
    }),
  );
}

// ---------- 1. Bow ----------
// Each loop sits at `angle`; its loose end points along `pull`, the way to drag it.
const LOOPS = [
  { angle: -90, pull: -40, scale: 0.92 },
  { angle: -10, pull: 125, scale: 1 },
  { angle: 190, pull: 55, scale: 1, flip: true },
];
let bowBusy = false;

function showBow() {
  const bow = $('#bow');
  const petal = `
    <path d="M0 0C28-62 120-98 168-66C196-46 196 26 164 46C118 72 36 42 0 0Z" fill="url(#satin)" stroke="#a86d10" stroke-width="1.5"/>
    <path d="M30-12C62-52 122-70 152-50C170-36 168 4 148 12C112 18 62 6 30-12Z" fill="url(#under)"/>
    <path d="M10 4C50 34 110 58 160 42M12-8C36-50 90-76 140-72" fill="none" stroke="#fff6" stroke-width="3" stroke-linecap="round"/>`;
  const loops = LOOPS.map((l, i) => `
    <g class="loop" data-i="${i}">
      <g transform="rotate(${l.pull})"><g class="wag"><g class="tail">
        <path d="M0-15C60-30 110-4 182-24L166 1L184 24C110 34 60 6 0 15Z" fill="url(#satin)" stroke="#a86d10" stroke-width="1.5"/>
      </g></g></g>
      <g transform="rotate(${l.angle}) scale(${l.scale} ${l.flip ? -l.scale : l.scale})"><g class="petal">${petal}</g></g>
    </g>`);
  bow.innerHTML = `
    <defs>
      <linearGradient id="satin" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#d4951f"/><stop offset=".35" stop-color="#ffdc7c"/>
        <stop offset=".65" stop-color="#f0b93a"/><stop offset="1" stop-color="#c98a1b"/>
      </linearGradient>
      <linearGradient id="under"><stop offset="0" stop-color="#6f4407"/><stop offset="1" stop-color="#b87a17"/></linearGradient>
    </defs>
    <g transform="translate(200 220)"><g id="knotted">
      ${loops.reverse().join('')}
      <g id="knot"><rect x="-27" y="-25" width="54" height="50" rx="15" fill="url(#satin)" stroke="#a86d10" stroke-width="1.5"/>
      <path d="M-12-18Q-4 0-12 18M9-18Q3 0 10 18" fill="none" stroke="#a86d1088" stroke-width="3" stroke-linecap="round"/></g>
    </g></g>`;
  bow.querySelectorAll('.loop').forEach((node) => {
    const i = +node.dataset.i;
    onDrag(node, {
      start: () => !bowBusy && S.phase === 'bow',
      move: (dx, dy) => {
        if (i !== S.loop) return;
        const k = 400 / bow.clientWidth * 0.4; // it resists: follows the finger at 40%
        node.classList.add('dragging');
        node.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      },
      end: (dx, dy) => { settle(node); pullLoop(i, dx, dy); },
      cancel: () => settle(node),
    });
  });
  drawBow();
  if (S.phase === 'bow') say('Untie the bow. Drag the bright loop the way its loose end points.');
}
function settle(node) {
  node.classList.remove('dragging');
  node.style.transform = '';
}
function drawBow() {
  document.querySelectorAll('#bow .loop').forEach((node) => {
    const i = +node.dataset.i, active = i === S.loop;
    const loose = active ? S.pulls / LOOP_PULLS[i] : 0;
    node.style.display = i < S.loop ? 'none' : '';
    node.classList.toggle('active', active);
    node.classList.toggle('idle', i > S.loop);
    node.querySelector('.petal').style.transform = `scale(${1 - 0.42 * loose}, ${1 + 0.1 * loose})`;
    node.querySelector('.tail').style.transform = `scaleX(${1 + 0.35 * loose})`;
  });
}
function shake(node) {
  node.classList.remove('shake');
  void node.getBoundingClientRect();
  node.classList.add('shake');
}

async function pullLoop(i, dx, dy) {
  if (i !== S.loop) {
    sound.wrong();
    return say('That one is stuck under the bright loop.');
  }
  if (Math.hypot(dx, dy) < stage.clientWidth * 0.12) return say('Give it a proper pull.');

  const a = LOOPS[i].pull * Math.PI / 180;
  if (Math.cos(Math.atan2(dy, dx) - a) < 0.6) {
    S.pulls = Math.max(0, S.pulls - WRONG_WAY_COST);
    save();
    sound.wrong();
    shake($('#knotted'));
    drawBow();
    return say('Wrong way. You tightened it.');
  }

  S.pulls += 1;
  if (S.pulls < LOOP_PULLS[i]) {
    save();
    sound.pull();
    drawBow();
    return say(LOOP_PULLS[i] - S.pulls <= 1 ? 'Almost.' : S.pulls < 2 ? 'That loosened it.' : 'Keep going.');
  }

  const last = i === LOOPS.length - 1;
  if (last && !S.retied) {
    S.retied = true;
    S.pulls = 0;
    save();
    sound.joke();
    shake($('#knotted'));
    drawBow();
    return say('Nope. Tighter now.');
  }

  // Released: the loop slides out along its loose end.
  bowBusy = true;
  const node = $(`#bow .loop[data-i="${i}"]`);
  S.loop += 1;
  S.pulls = 0;
  if (last) S.phase = 'paper';
  save();
  node.querySelector('.petal').style.transform = 'scale(.05, .4)';
  node.style.transform = `translate(${Math.cos(a) * 330}px, ${Math.sin(a) * 330}px)`;
  node.style.opacity = 0;
  sound.pop();
  if (last) {
    setTimeout(sound.cheer, 150);
    confetti(180, 0.5, 0.5);
    say('It’s off!');
    $('#knot').style.transform = 'scale(0)';
    await wait(350);
    $('#ribbon').classList.add('off');
    await wait(1250);
    render();
  } else {
    confetti(35, 0.5, 0.5);
    say(i === 0 ? 'One loop down. Next one.' : 'Last loop.');
    await wait(450);
    drawBow();
  }
  bowBusy = false;
}

// ---------- 2. Paper ----------
const SEAM = 0.42;
const TAPES = [ // x%, y%, rotation
  [17, 42, 84], [50, 42, -93], [83, 42, 97], [50, 57, 5], [50, 72, -7], [50, 87, 3],
];
// Panels in tearing order. `corner` peels toward `to` (fractions of the stage).
const PANELS = [
  { name: 'bottom left', corner: [0, 1], to: [0.5, SEAM], hint: 'Tape’s gone. Find a loose corner and pull it across.' },
  { name: 'bottom right', corner: [1, 1], to: [0.5, SEAM], hint: 'Next corner.' },
  { name: 'top right', corner: [1, 0], to: [0, SEAM], hint: 'One more piece.' },
];
const FAKE = { corner: [0, 0], to: [1, SEAM] };
const NICE_TRY = ['Nice try.', 'Still nice try.', 'That corner is glued down.', 'It’s a decoy. Try another corner.'];
let geo = null, paperBusy = false, fakeTries = 0, fakePull = 0, lidOpening = false;

// Cheap repeatable wobble, so torn edges look the same after a reload
const wobble = (i) => ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 6;

function measurePaper() {
  const w = stage.clientWidth, h = stage.clientHeight, y = h * SEAM;
  const across = [], down = [];
  for (let i = 0; i <= 28; i++) across.push([w * i / 28, y + wobble(i + 1)]);
  for (let i = 1; i <= 28; i++) down.push([w / 2 + wobble(i + 50), y + (h - y) * i / 28]);
  geo = {
    w, h,
    polys: [
      [...across.slice(0, 15), ...down, [0, h]],
      [...across.slice(14), [w, h], ...down.slice().reverse()],
      [[0, 0], [w, 0], ...across.slice().reverse()],
    ],
  };
}

// Fold the paper so corner c lands on p. Returns what stays flat and the turned-over flap.
function fold(poly, c, p) {
  const len = Math.hypot(p[0] - c[0], p[1] - c[1]);
  if (len < 1) return { flat: poly, flap: [] };
  const n = [(p[0] - c[0]) / len, (p[1] - c[1]) / len];
  const mid = [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2];
  const side = (q) => (q[0] - mid[0]) * n[0] + (q[1] - mid[1]) * n[1];
  const flat = [], flap = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = side(a), db = side(b);
    if (da >= 0) flat.push(a);
    else flap.push([a[0] - 2 * da * n[0], a[1] - 2 * da * n[1]]);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db), cut = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      flat.push(cut);
      flap.push(cut);
    }
  });
  return { flat, flap, mid, tip: p };
}

const cornerPoint = (c) => [c.corner[0] * geo.w, c.corner[1] * geo.h];
function direction(c) {
  const [x, y] = cornerPoint(c), dx = c.to[0] * geo.w - x, dy = c.to[1] * geo.h - y;
  const len = Math.hypot(dx, dy);
  return [dx / len, dy / len];
}
// Distance the corner must travel before the whole panel has folded away
function reach(i) {
  const c = cornerPoint(PANELS[i]), d = direction(PANELS[i]);
  return 2 * Math.max(...geo.polys[i].map((q) => (q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1])) + 10;
}
function restPoint(i, peel) {
  const c = cornerPoint(PANELS[i]), d = direction(PANELS[i]), curl = geo.w * 0.14;
  const dist = curl + peel * (reach(i) - curl);
  return [c[0] + d[0] * dist, c[1] + d[1] * dist];
}

const points = (poly) => poly.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
const tapeLeft = () => S.tapes.filter((t) => t < TAPE_PULLS).length;

// tip: where the active corner is right now (defaults to its resting place)
function drawPaper(tip, fade = 1) {
  const { w, h } = geo, y = h * SEAM, taped = S.phase !== 'paper' || tapeLeft() > 0;
  let flats = '', flaps = '';
  const addFlap = (f, id, alpha = 1) => {
    if (f.flap.length < 3) return;
    const dx = f.tip[0] - f.mid[0], dy = f.tip[1] - f.mid[1], len = Math.hypot(dx, dy);
    const shadow = f.flap.map((q) => [q[0] + dx / len * 9, q[1] + dy / len * 9 + 4]);
    flaps += `<g opacity="${alpha}">
      <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f.mid[0]}" y1="${f.mid[1]}" x2="${f.tip[0]}" y2="${f.tip[1]}">
        <stop offset="0" stop-color="#b9b2a6"/><stop offset=".18" stop-color="#fff"/>
        <stop offset=".6" stop-color="#f1ece2"/><stop offset="1" stop-color="#d8d1c3"/></linearGradient>
      <polygon points="${points(shadow)}" fill="#0003"/>
      <polygon points="${points(f.flap)}" fill="url(#${id})"/></g>`;
  };
  for (let i = S.panel; i < PANELS.length; i++) {
    let poly = geo.polys[i];
    if (!taped && i === S.panel) {
      const f = fold(poly, cornerPoint(PANELS[i]), tip || restPoint(i, S.peel));
      poly = f.flat;
      addFlap(f, 'lift', fade);
    }
    // The decoy corner lives on the top panel until that panel starts to move
    if (i === 2 && S.phase === 'paper' && !(S.panel === 2 && (tip || S.peel > 0))) {
      const c = cornerPoint(FAKE), d = direction(FAKE), dist = w * (0.15 + fakePull);
      const f = fold(poly, c, [c[0] + d[0] * dist, c[1] + d[1] * dist]);
      poly = f.flat;
      addFlap(f, 'fake');
    }
    if (poly.length > 2) flats += `<polygon points="${points(poly)}" fill="url(#wrap)" ${taped ? '' : 'stroke="#fff" stroke-width="2.5"'}/>`;
  }
  const seams = taped
    ? `<path d="M0 ${y}H${w}M${w / 2} ${y}V${h}" fill="none" stroke="#0005" stroke-width="3"/>
       <path d="M0 ${y + 2}H${w}M${w / 2 + 2} ${y}V${h}" fill="none" stroke="#fff5" stroke-width="1.5"/>` : '';
  const svg = $('#paper');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<defs><pattern id="wrap" width="84" height="84" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
      <rect width="84" height="84" fill="var(--theme)"/>
      <g fill="#fff" fill-opacity=".9">
        <path d="M22 4L34 22H28L38 38H25V45H19V38H6L16 22H10Z"/>
        <path d="M64 44L76 60H70L80 74H67V80H61V74H48L58 60H52Z"/>
        <circle cx="46" cy="6" r="2"/><circle cx="42" cy="50" r="2"/><circle cx="5" cy="54" r="2"/><circle cx="80" cy="36" r="2"/>
      </g>
      <g fill="#f0b93a"><circle cx="62" cy="20" r="5"/><circle cx="22" cy="66" r="5"/></g>
    </pattern></defs>${flats}${seams}${flaps}`;
}

function showPaper() {
  measurePaper();
  drawPaper();
  $('#inside').replaceChildren();
  if (S.panel >= PANELS.length) return openLid();
  drawTapes();
  drawCorners();
  say(tapeLeft() ? 'Now the tape. Pick at every piece until it peels off.' : PANELS[S.panel].hint);
}

function drawTapes() {
  $('#tapes').replaceChildren(...TAPES.flatMap(([x, y, r], i) => {
    if (S.tapes[i] >= TAPE_PULLS) return [];
    const tape = el('button', { className: 'tape', ariaLabel: 'Tape ' + (i + 1) },
      el('i', { className: 'strip' }), el('i', { className: 'roll' }));
    tape.style.cssText = `left:${x}%;top:${y}%;--r:${r}deg;--p:${S.tapes[i] * 0.2}`;
    const pick = (amount) => {
      if (S.tapes[i] >= TAPE_PULLS) return;
      S.tapes[i] = Math.min(TAPE_PULLS, S.tapes[i] + amount);
      save();
      tape.style.setProperty('--p', S.tapes[i] * 0.2);
      if (S.tapes[i] < TAPE_PULLS) return sound.tape();
      sound.tapeOff();
      tape.classList.add('gone');
      setTimeout(() => tape.remove(), 600);
      const left = tapeLeft();
      if (left) return say(left === 1 ? 'One piece left.' : left + ' pieces left.');
      drawPaper();
      drawCorners();
      say(PANELS[0].hint);
    };
    onDrag(tape, { end: (dx, dy) => pick(Math.hypot(dx, dy) > 45 ? 2 : 1) });
    onEnter(tape, () => pick(1));
    return [tape];
  }));
}

function drawCorners() {
  const layer = $('#corners');
  layer.replaceChildren();
  if (S.panel >= PANELS.length) return;
  const i = S.panel, panel = PANELS[i], corner = cornerPoint(panel), dir = direction(panel);
  const rest = restPoint(i, S.peel), limit = reach(i) * 0.4;
  let tip = rest;
  const place = (node, c, p) => {
    const size = Math.max(geo.w * 0.42, Math.hypot(p[0] - c[0], p[1] - c[1]) + 70);
    node.style.cssText = `width:${size}px;height:${size}px;left:${(c[0] + p[0] - size) / 2}px;top:${(c[1] + p[1] - size) / 2}px`;
  };
  const springBack = () => slideTip(tip, rest, 250).then(() => { drawPaper(); drawCorners(); });

  const real = el('button', { className: 'corner', ariaLabel: 'Loose corner, ' + panel.name });
  place(real, corner, rest);
  onDrag(real, {
    start: () => !paperBusy,
    move: (dx, dy) => {
      const k = Math.min(1, limit / (Math.hypot(dx, dy) || 1));
      tip = [rest[0] + dx * k, rest[1] + dy * k];
      drawPaper(tip);
    },
    end: (dx, dy) => {
      const tap = Math.hypot(dx, dy) < 12, along = dx * dir[0] + dy * dir[1];
      if (tap || along > geo.w * 0.15) return peel(tip);
      say('Pull it across the box.');
      springBack();
    },
    cancel: springBack,
  });
  onEnter(real, () => { if (!paperBusy) peel(rest); });
  if (!tapeLeft()) layer.append(real);

  if (S.panel === 2 && S.peel > 0) return; // the decoy has gone by now
  const fake = el('button', { className: 'corner', ariaLabel: 'Loose corner, top left' });
  place(fake, [0, 0], [geo.w * 0.1, geo.w * 0.1]);
  const nope = async () => {
    if (paperBusy) return;
    paperBusy = true;
    sound.joke();
    say(NICE_TRY[Math.min(fakeTries++, NICE_TRY.length - 1)]);
    for (const bend of [0.07, -0.08, 0.04, -0.03, 0]) {
      fakePull = bend;
      drawPaper();
      await wait(70);
    }
    paperBusy = false;
  };
  onDrag(fake, { end: nope });
  onEnter(fake, nope);
  layer.append(fake);
}

// Animate the active corner between two points
function slideTip(from, to, ms, fadeOut = false) {
  paperBusy = true;
  if (calm) ms = 1;
  return new Promise((done) => {
    const t0 = performance.now();
    requestAnimationFrame(function frame(now) {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - (1 - t) ** 3;
      drawPaper([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e], fadeOut ? Math.min(1, (1 - t) * 2) : 1);
      if (t < 1) return requestAnimationFrame(frame);
      paperBusy = false;
      done();
    });
  });
}

async function peel(from) {
  const i = S.panel;
  S.peel += PAPER_STEP;
  if (S.peel < PAPER_DONE) {
    save();
    sound.peel();
    await slideTip(from, restPoint(i, S.peel), 300);
    return drawCorners();
  }
  // Save the finished state first, then play the tear on the old panel
  const before = { ...S };
  Object.assign(S, { panel: i + 1, peel: 0 });
  save();
  S = before;
  $('#corners').replaceChildren();
  sound.tear();
  await slideTip(from, restPoint(i, 1), 650, true);
  Object.assign(S, { panel: i + 1, peel: 0 });
  drawPaper();
  if (S.panel >= PANELS.length) return openLid();
  drawCorners();
  say(PANELS[S.panel].hint);
}

async function openLid() {
  if (lidOpening) return;
  lidOpening = true;
  $('#say').textContent = '';
  await wait(900);
  $('#lid').classList.add('opening');
  [120, 360, 600].forEach((ms) => setTimeout(sound.thud, ms));
  await wait(920);
  sound.pop();
  confetti(120, 0.5, 0.6);
  await wait(calm ? 100 : 1150);
  go('challenges');
}

// ---------- 3. Challenges ----------
const WRONG = ['Nope.', 'Not that either.', 'Still no.', 'Try again.'];
const CHALLENGES = [showRiddle, showPuzzle, showPigLatin, showUnknowable];

function showChallenge() {
  if (S.challenge >= CHALLENGES.length) return go('gate');
  CHALLENGES[S.challenge]();
  $('#inside').scrollTop = 0;
}
function tag(...content) {
  const card = el('div', { className: 'tag' },
    el('p', { className: 'step', textContent: `${S.challenge + 1} of ${CHALLENGES.length}` }), ...content);
  $('#inside').replaceChildren(card);
  return card;
}
function nextButton() {
  return el('button', {
    className: 'btn', textContent: 'Next', onclick() {
      Object.assign(S, { challenge: S.challenge + 1, guesses: 0 });
      save();
      showChallenge();
    },
  });
}

// `shown` is what the page lists as correct once they get it right (base64)
function answerForm(hashes, shown, onWrong) {
  const input = el('input', {
    type: 'text', placeholder: 'Your answer', ariaLabel: 'Your answer',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterKeyHint: 'go',
  });
  input.setAttribute('autocorrect', 'off');
  const note = el('p', { className: 'note', role: 'status' });
  const form = el('form', {}, input, note, el('button', { className: 'btn', textContent: 'Check' }));
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!normalize(input.value)) return input.focus();
    if (isRight(input.value, hashes)) {
      sound.cheer();
      confetti(80);
      input.blur();
      form.replaceWith(
        el('h2', { textContent: 'Yes!' }),
        el('div', { className: 'correct' },
          el('p', { textContent: shown.length > 1 ? 'Correct answers:' : 'Correct answer:' }),
          ...shown.map((answer) => el('p', { className: 'answer', textContent: decode(answer) }))),
        nextButton(),
      );
      return;
    }
    S.guesses += 1;
    save();
    sound.wrong();
    const card = form.closest('.tag');
    card.classList.remove('wrong');
    void card.offsetWidth;
    card.classList.add('wrong');
    note.textContent = WRONG[(S.guesses - 1) % WRONG.length];
    input.select();
    onWrong?.(form);
  };
  return form;
}

function showRiddle() {
  tag(el('h2', { textContent: CONFIG.riddle.prompt }), answerForm(CONFIG.riddle.answers, CONFIG.riddle.shown));
}

function showPigLatin() {
  tag(
    el('p', { textContent: 'Translate this from Pig Latin:' }),
    el('h2', { textContent: CONFIG.pigLatin.phrase }),
    el('p', { className: 'rule', textContent: 'The rule: leading consonants move to the end + “ay”. A word starting with a vowel just adds “way”.' }),
    answerForm(CONFIG.pigLatin.answers, CONFIG.pigLatin.shown),
  );
}

function showUnknowable() {
  const card = tag(el('h2', { textContent: CONFIG.unknowable.question }));
  const tell = () => [
    el('p', { textContent: 'Okay, we’ll just tell you.' }),
    el('p', { className: 'big-answer', textContent: decode(CONFIG.unknowable.reveal) }),
    nextButton(),
  ];
  if (S.guesses >= GUESSES_BEFORE_REVEAL) return card.append(...tell());
  card.append(answerForm(CONFIG.unknowable.answers, [CONFIG.unknowable.reveal], (form) => {
    if (S.guesses >= GUESSES_BEFORE_REVEAL) form.replaceWith(...tell());
  }));
}

// Stand-in until assets/face.png exists, so the puzzle still works
const STAND_IN = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90" width="900" height="900"><rect width="90" height="90" fill="#f0b93a"/><circle cx="45" cy="45" r="36" fill="#ffe08a"/><circle cx="32" cy="36" r="5"/><circle cx="58" cy="36" r="5"/><path d="M25 53Q45 78 65 53" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"/></svg>');

// S.tiles[position] = which piece is there; CONFIG.puzzleGap is the missing piece
function showPuzzle() {
  const n = PUZZLE_SIZE, gap = CONFIG.puzzleGap;
  // Blank tiles that look the same may sit in each other's places
  const alike = CONFIG.puzzleLookalikes;
  const fits = (t, i) => t === i || (alike.includes(t) && alike.includes(i));
  const isSolved = () => S.tiles.every(fits);
  const neighbours = (p) => [p - n, p + n, p % n ? p - 1 : -1, p % n < n - 1 ? p + 1 : -1].filter((q) => q >= 0 && q < n * n);
  const swap = (a, b) => { [S.tiles[a], S.tiles[b]] = [S.tiles[b], S.tiles[a]]; };

  if (S.tiles?.length !== n * n) {
    // Scrambling with legal moves keeps it solvable
    S.tiles = Array.from({ length: n * n }, (_, i) => i);
    let previous = -1;
    for (let i = 0; i < PUZZLE_SHUFFLE || isSolved(); i++) {
      const at = S.tiles.indexOf(gap), options = neighbours(at).filter((q) => q !== previous);
      const to = options[Math.floor(Math.random() * options.length)];
      swap(at, to);
      previous = at;
    }
    save();
  }

  const board = el('div', { className: 'puzzle' });
  board.style.setProperty('--n', n);
  const pieces = S.tiles.map((_, piece) => {
    const img = el('img', { src: CONFIG.puzzleImage, alt: '', draggable: false });
    img.style.cssText = `left:${-100 * (piece % n)}%;top:${-100 * Math.floor(piece / n)}%`;
    img.onerror = () => {
      img.onerror = null;
      img.src = STAND_IN;
      console.warn('Missing puzzle image:', CONFIG.puzzleImage);
    };
    const tile = el('button', { className: 'tile' + (piece === gap ? ' blank' : ''), ariaLabel: 'Tile ' + (piece + 1) }, img);
    const slide = () => {
      const at = S.tiles.indexOf(piece), hole = S.tiles.indexOf(gap);
      if (solving || isSolved() || !neighbours(hole).includes(at)) return;
      S.moves += 1;
      move(at, hole);
      if (isSolved()) finish();
      else if (S.moves === MOVES_BEFORE_OFFER) showOffer();
    };
    tile.addEventListener('pointerdown', slide);
    onEnter(tile, slide);
    return tile;
  });
  const place = () => S.tiles.forEach((piece, at) => {
    pieces[piece].style.left = 100 * (at % n) / n + '%';
    pieces[piece].style.top = 100 * Math.floor(at / n) / n + '%';
  });
  const move = (at, hole) => {
    swap(at, hole);
    save();
    sound.slide();
    place();
  };

  // Shortest list of squares the gap should move to (searches every 3x3 layout)
  const solution = () => {
    const from = new Map([[S.tiles.join(), null]]), queue = [[...S.tiles]];
    for (const tiles of queue) {
      if (tiles.every(fits)) {
        const steps = [];
        for (let step = from.get(tiles.join()); step; step = from.get(step.before)) steps.unshift(step.to);
        return steps;
      }
      const hole = tiles.indexOf(gap);
      for (const to of neighbours(hole)) {
        const next = [...tiles];
        [next[hole], next[to]] = [next[to], next[hole]];
        if (from.has(next.join())) continue;
        from.set(next.join(), { before: tiles.join(), to });
        queue.push(next);
      }
    }
    return [];
  };
  let solving = false;
  const offer = el('div', { className: 'offer', role: 'status' });
  const showOffer = () => {
    offer.replaceChildren(
      el('p', { textContent: 'Want us to solve it for you?' }),
      el('button', {
        className: 'btn', textContent: 'Solve it', async onclick() {
          solving = true;
          offer.remove();
          // A 4x4 has too many layouts to search, so that one just snaps into place
          for (const to of n === 3 ? solution() : []) {
            move(to, S.tiles.indexOf(gap));
            await wait(230);
          }
          finish();
        },
      }),
    );
    $('#inside').append(offer);
  };

  const title = el('h2', { textContent: 'Put the face back together.' });
  const finish = () => {
    S.tiles.sort((a, b) => a - b); // put any lookalikes in their true places
    save();
    place();
    offer.remove();
    board.classList.add('solved');
    title.textContent = 'Beautiful.';
    board.after(nextButton());
    sound.cheer();
    confetti(120);
  };
  board.append(...pieces);
  place();
  tag(title, board);
  if (isSolved()) finish();
  else if (S.moves >= MOVES_BEFORE_OFFER) showOffer();
}

// ---------- 4. Computer ----------
// Takes up its space from the start, so nothing jumps when it appears
function lateButton(textContent, seconds, onclick) {
  const button = el('button', { className: 'btn late', textContent, onclick });
  setTimeout(() => button.classList.remove('late'), seconds * 1000);
  return button;
}
function showGate() {
  fullScreen(
    el('h1', { textContent: 'Go get your computer.' }),
    lateButton('I’m ready', COMPUTER_WAIT, () => {
      sound.cheer();
      go('reveal');
      confetti(220, 0.5, 0.4);
    }),
  );
}

// ---------- 5. Reveal ----------
function showReveal() {
  fullScreen(
    el('h1', { textContent: `Merry Christmas, ${CONFIG.nickname}.` }),
    el('p', { textContent: 'Type this into your computer:' }),
    el('p', { className: 'url', textContent: decode(CONFIG.finalUrl) }),
    ...(CONFIG.extra ? [lateButton(decode(CONFIG.extra.open), REVEAL_WAIT, () => go('extra'))] : []),
  );
}

// ---------- 6. Extra screen, only if config.js has one ----------
function showExtra() {
  const { title, text, button, url, note } = CONFIG.extra;
  fullScreen(
    el('h1', { textContent: decode(title) }),
    el('p', { textContent: decode(text) }),
    el('div', { className: 'go' },
      el('a', { className: 'btn', href: decode(url), textContent: decode(button) }),
      el('p', { className: 'small', textContent: decode(note) })),
  );
}

// ---------- Start ----------
document.documentElement.style.setProperty('--theme', CONFIG.themeColor);
$('meta[name="theme-color"]').content = CONFIG.themeColor;
$('#lid-name').textContent = CONFIG.nickname;
measurePaper();
drawPaper();
render();

addEventListener('resize', () => {
  measurePaper();
  if (paperBusy) return;
  drawPaper();
  if (S.phase === 'paper') drawCorners();
});
