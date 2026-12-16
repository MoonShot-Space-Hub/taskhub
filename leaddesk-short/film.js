// Lead Desk walkthrough: a pure function of time. window.seek(t) paints frame t (lib/motion.js).
// The picture follows the narration: timeline.json (from audio/build_vo.py) says when each scene and
// each spoken line starts, and every move below is keyed to those times. docs/shotlist.md is the plan.
// Real screens only (assets/shots, customer data blurred). Times in this file are in seconds.
import * as M from './lib/motion.js';

const { W, H, E, prog, lerp, spring, SPRING, font, layout, glyph, text, fill, rrect, clamp } = M;

const TL = await fetch('timeline.json').then((r) => r.json());
const GRID = await fetch('beats.json').then((r) => r.json());
const SC = Object.fromEntries(TL.scenes.map((s) => [s.scene, s]));
const L = (scene, i) => SC[scene].lines[i].start;            // when line i of a scene starts
const toU = (t) => (t - GRID.offset) / GRID.period;

// Brand: Lead Desk's own paper, ink and blue (one accent). Two faces: Arial Narrow Bold + Arial.
const C = { paper: '#F6F5F2', card: '#FFFFFF', ink: '#1B1B1A', soft: '#6B6A66', line: '#E4E1DA', accent: '#2B7BDC', tint: 'rgba(43,123,220,0.10)' };
const DISPLAY = 'Display', UI = 'UI';
const PAD = 96;

// ------------------------------------------------------------------ helpers
// Keyed spring in seconds: each key is a step the value chases (moves may overlap).
function steps(t, keys, cfg = SPRING.gentle) {
  const arr = Array.isArray(keys[0][1]);
  let v = arr ? keys[0][1].slice() : keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const k = spring(t - keys[i][0], cfg);
    if (k === 0) break;
    if (arr) v = v.map((x, j) => x + (keys[i][1][j] - keys[i - 1][1][j]) * k);
    else v += (keys[i][1] - keys[i - 1][1]) * k;
  }
  return v;
}
// Camera on a screenshot: [cx, cy, sw] = source-pixel centre and how many source pixels span the box.
function shot(ctx, img, box, cam, alpha = 1) {
  const [bx, by, bw, bh] = box;
  const [cx, cy, sw] = cam;
  const s = bw / sw;
  ctx.save();
  ctx.globalAlpha *= alpha;
  rrect(ctx, bx, by, bw, bh, 18); ctx.clip();
  ctx.fillStyle = C.card; ctx.fillRect(bx, by, bw, bh);
  ctx.drawImage(img, bx + bw / 2 - cx * s, by + bh / 2 - cy * s, img.width * s, img.height * s);
  ctx.restore();
  return { s, box, map: ([x0, y0, x1, y1]) => [bx + bw / 2 + (x0 - cx) * s, by + bh / 2 + (y0 - cy) * s, (x1 - x0) * s, (y1 - y0) * s] };
}
function cardFrame(ctx, box, alpha = 1) {
  const [x, y, w, h] = box;
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.shadowColor = 'rgba(30,28,24,0.16)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
  rrect(ctx, x, y, w, h, 18); ctx.fillStyle = C.card; ctx.fill();
  ctx.restore();
  ctx.save(); ctx.globalAlpha *= alpha;
  rrect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 18); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
// Highlight a source rect: the outline draws itself on, then holds; fades before t1.
function highlight(ctx, view, rect, t, t0, t1 = 1e9) {
  const p = E.outCubic(prog(t, t0, t0 + 0.55)) * (1 - prog(t, t1 - 0.3, t1));
  if (p <= 0) return;
  const [x, y, w, h] = view.map(rect);
  const pad = 8;
  ctx.save();
  const [bx, by, bw, bh] = view.box; rrect(ctx, bx, by, bw, bh, 18); ctx.clip();
  rrect(ctx, x - pad, y - pad, w + 2 * pad, h + 2 * pad, 12);
  ctx.globalAlpha = p; ctx.fillStyle = C.tint; ctx.fill();
  const per = 2 * (w + h + 4 * pad);
  ctx.setLineDash([per * E.outCubic(prog(t, t0, t0 + 0.55)), per]);
  ctx.strokeStyle = C.accent; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();
}
// Words land one after another with a spring, from below, clipped to their line.
function headline(ctx, lines, x, y, size, t, t0, color = C.ink, stagger = 0.06) {
  const f = font(size, 700, DISPLAY), lh = size * 1.0;
  let n = 0;
  lines.forEach((ln, li) => {
    const base = y + li * lh;
    const words = ln.split(' ');
    let cx = x;
    words.forEach((w) => {
      const Lw = layout(ctx, w, f, -0.01 * size);
      const k = spring(t - t0 - n * stagger, SPRING.snappy);
      n++;
      if (k > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(x - 20, base - size, W, size * 1.25); ctx.clip();
        Lw.glyphs.forEach((g) => glyph(ctx, g.ch, cx + g.cx, base + (1 - k) * size * 0.9, f, color));
        ctx.restore();
      }
      cx += Lw.width + size * 0.24;
    });
  });
}
function kicker(ctx, str, x, y, t, t0) {
  const p = E.outCubic(prog(t, t0, t0 + 0.5));
  if (p <= 0) return;
  ctx.save(); ctx.globalAlpha = p;
  ctx.fillStyle = C.accent; ctx.fillRect(x, y - 22, 6 + 34 * p, 6);
  text(ctx, str.toUpperCase(), x + 54, y - 13, font(24, 700, UI), C.accent, 'left', 2.4);
  ctx.restore();
}
// Wrapped paragraph in the UI face; returns height used.
function para(ctx, str, x, y, maxW, size, color, t, t0) {
  const p = E.outCubic(prog(t, t0, t0 + 0.45));
  if (p <= 0) return 0;
  ctx.font = font(size, 400, UI);
  const words = str.split(' '); const rows = []; let row = '';
  words.forEach((w) => { const tst = row ? `${row} ${w}` : w; if (ctx.measureText(tst).width > maxW && row) { rows.push(row); row = w; } else row = tst; });
  rows.push(row);
  ctx.save(); ctx.globalAlpha = p;
  rows.forEach((r, i) => text(ctx, r, x, y + i * size * 1.35 + (1 - p) * 18, font(size, 400, UI), color));
  ctx.restore();
  return rows.length * size * 1.35;
}
function chip(ctx, str, x, y, t, t0, { solid = false, size = 28, strike = 0 } = {}) {
  const k = spring(t - t0, SPRING.snappy);
  if (k <= 0) return 0;
  const f = font(size, 700, UI);
  ctx.font = f; const w = ctx.measureText(str).width + size * 1.4, h = size * 1.9;
  ctx.save();
  ctx.globalAlpha = clamp(k);
  ctx.translate(x, y + (1 - k) * 24);
  rrect(ctx, 0, 0, w, h, h / 2);
  ctx.fillStyle = solid ? C.accent : C.card; ctx.fill();
  ctx.strokeStyle = solid ? C.accent : C.line; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, str, size * 0.7, h * 0.66, f, solid ? '#fff' : C.ink);
  if (strike > 0) {                      // crossed out: a line draws through it
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(size * 0.5, h / 2); ctx.lineTo(size * 0.5 + (w - size) * strike, h / 2); ctx.stroke();
  }
  ctx.restore();
  return w;
}
// Pill node for the flow diagrams; lit = 0..1 fills it with the accent.
function node(ctx, str, x, y, w, h, lit, broken = 0) {
  ctx.save();
  ctx.shadowColor = 'rgba(30,28,24,0.10)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  rrect(ctx, x, y, w, h, 20);
  ctx.fillStyle = M.mix ? M.mix(C.card, C.accent, lit) : C.card; ctx.fill();
  ctx.restore();
  ctx.save();
  rrect(ctx, x, y, w, h, 20);
  ctx.strokeStyle = lit > 0.5 ? C.accent : C.line; ctx.lineWidth = 2;
  if (broken) ctx.setLineDash([10, 8]);
  ctx.stroke();
  ctx.globalAlpha = broken ? 1 - 0.5 * broken : 1;
  text(ctx, str, x + w / 2, y + h / 2 + 11, font(32, 700, UI), lit > 0.5 ? '#fff' : C.ink, 'center');
  ctx.restore();
}
function arrow(ctx, x0, y, x1, p, broken = 0) {
  if (p <= 0) return;
  const xe = lerp(x0, x1, p);
  ctx.save();
  ctx.strokeStyle = broken ? C.soft : C.accent; ctx.lineWidth = 5; ctx.lineCap = 'round';
  if (broken) {
    const mid = (x0 + x1) / 2, gap = 26 * broken;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(Math.min(xe, mid - gap), y); ctx.stroke();
    if (xe > mid + gap) { ctx.beginPath(); ctx.moveTo(mid + gap, y); ctx.lineTo(xe, y); ctx.stroke(); }
    // the break: two short slashes
    ctx.lineWidth = 4;
    [-1, 1].forEach((sd) => { ctx.beginPath(); ctx.moveTo(mid + sd * gap - 8, y + 16); ctx.lineTo(mid + sd * gap + 8, y - 16); ctx.stroke(); });
  } else {
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(xe, y); ctx.stroke();
    if (p > 0.98) { ctx.beginPath(); ctx.moveTo(x1 - 16, y - 12); ctx.lineTo(x1, y); ctx.lineTo(x1 - 16, y + 12); ctx.stroke(); }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ layout
const CARD = [700, 118, 1124, 780];               // screenshot card on the right
const LEFT = { x: PAD, w: 540 };

// ------------------------------------------------------------------ scenes
const scenes = {
  // 1. Title.
  hook(ctx, t, IMG) {
    const s = SC.hook;
    kicker(ctx, 'In simple words', LEFT.x, 380, t, s.start);
    headline(ctx, ['Lead Desk'], LEFT.x, 500, 128, t, s.start + 0.15);
    const k = spring(t - (s.start + 0.6), SPRING.gentle);
    if (k > 0) {
      const box = [CARD[0] + (1 - k) * 900, CARD[1], CARD[2], CARD[3]];
      cardFrame(ctx, box);
      shot(ctx, IMG.dashboard, box, [535, 360, 1070]);
    }
  },

  // 2. Where the data comes from, then where it shows up.
  data(ctx, t, IMG) {
    const s = SC.data;
    kicker(ctx, 'The data', LEFT.x, 250, t, s.start);
    headline(ctx, ['Every chat', 'comes in'], LEFT.x, 360, 112, t, s.start + 0.1);
    para(ctx, 'WhatsApp → WATI → our central database → Lead Desk', LEFT.x, 520, 500, 32, C.soft, 99, 0);
    const t1 = L('data', 1);
    const sw = E.inOutCubic(prog(t, t1 - 0.2, t1 + 0.35));
    if (sw < 1) {
      ctx.save(); ctx.globalAlpha = 1 - sw;
      const labs = ['WhatsApp', 'WATI', 'Central database', 'Lead Desk'];
      const ws = [210, 170, 320, 230], h = 104, gap = 62, y = 430;
      const xs = ws.reduce((acc, w, i) => (acc.push(i ? acc[i - 1] + ws[i - 1] + gap : 712), acc), []);
      labs.forEach((lab, i) => {
        const k = spring(t - (s.start + 0.2 + i * 0.15), SPRING.snappy); if (k <= 0) return;
        const lit = E.outCubic(prog(t, s.start + 0.8 + i * 0.6, s.start + 1.2 + i * 0.6));
        ctx.save(); ctx.globalAlpha *= clamp(k); ctx.translate(0, (1 - k) * 40);
        node(ctx, lab, xs[i], y, ws[i], h, lit); ctx.restore();
        if (i < 3) arrow(ctx, xs[i] + ws[i] + 10, y + h / 2, xs[i + 1] - 10, E.inOutCubic(prog(t, s.start + 1.0 + i * 0.6, s.start + 1.4 + i * 0.6)));
      });
      ctx.restore();
    }
    if (sw > 0) {
      cardFrame(ctx, CARD, sw);
      shot(ctx, IMG.dashboard, CARD, steps(t, [[0, [535, 370, 1070]], [t1 + 0.5, [540, 330, 1000]]]), sw);
    }
  },

  // 3. The leads list.
  leads(ctx, t, IMG) {
    const s = SC.leads;
    kicker(ctx, 'Leads', LEFT.x, 250, t, s.start);
    headline(ctx, ['Leads come', 'in here'], LEFT.x, 360, 112, t, s.start + 0.1);
    chip(ctx, 'New leads appear automatically', LEFT.x, 520, t, L('leads', 1) + 0.3, { size: 28, solid: true });
    cardFrame(ctx, CARD);
    const v = shot(ctx, IMG.leads, CARD, steps(t, [[0, [730, 400, 1100]], [L('leads', 1), [820, 420, 900]]]));
    highlight(ctx, v, [244, 84, 320, 114], t, s.start + 0.8, L('leads', 1));
    highlight(ctx, v, [1070, 272, 1160, 772], t, L('leads', 1) + 0.6);
  },

  // 4. Hot, warm, cold.
  temp(ctx, t, IMG) {
    const s = SC.temp;
    kicker(ctx, 'Sorted for you', LEFT.x, 250, t, s.start);
    headline(ctx, ['Hot, warm', 'or cold'], LEFT.x, 360, 112, t, s.start + 0.1);
    chip(ctx, 'Hot', LEFT.x, 520, t, s.start + 1.6, { size: 30, solid: true });
    chip(ctx, 'Warm', LEFT.x + 110, 520, t, s.start + 2.0, { size: 30 });
    chip(ctx, 'Cold', LEFT.x + 240, 520, t, s.start + 2.4, { size: 30 });
    chip(ctx, 'Call hot leads first', LEFT.x, 610, t, L('temp', 1) + 0.3, { size: 28 });
    cardFrame(ctx, CARD);
    const v = shot(ctx, IMG.dashboard, CARD, steps(t, [[0, [540, 300, 1000]], [s.start + 0.6, [365, 290, 760]], [L('temp', 1), [300, 280, 560]]]));
    highlight(ctx, v, [26, 205, 704, 300], t, s.start + 1.2, L('temp', 1));
    highlight(ctx, v, [26, 240, 100, 300], t, L('temp', 1) + 0.4);
  },

  // 5. Assignment: not automatic, Sagar assigns.
  assign(ctx, t, IMG) {
    const s = SC.assign;
    kicker(ctx, 'Who calls whom', LEFT.x, 250, t, s.start);
    headline(ctx, ['Sagar', 'assigns'], LEFT.x, 360, 128, t, s.start + 0.1);
    chip(ctx, 'Not assigned automatically', LEFT.x, 540, t, s.start + 0.6, { size: 28 });
    chip(ctx, 'Sagar assigns each lead to the team', LEFT.x, 620, t, L('assign', 1) + 0.2, { size: 28, solid: true });
    cardFrame(ctx, CARD);
    const v = shot(ctx, IMG.calls, CARD, steps(t, [[0, [730, 363, 1100]], [s.start + 0.8, [900, 420, 760]]]));
    highlight(ctx, v, [1062, 252, 1252, 726], t, s.start + 1.0);
  },

  // 6. Recap.
  close(ctx, t, IMG) {
    const s = SC.close;
    kicker(ctx, 'That is it', LEFT.x, 330, t, s.start);
    headline(ctx, ['Simple.'], LEFT.x, 450, 128, t, s.start + 0.1);
    ['Data comes in', 'Leads sorted: hot, warm, cold', 'Sagar assigns'].forEach((str, i) =>
      chip(ctx, str, LEFT.x + [0, 290, 850][i], 560, t, s.start + 0.9 + i * 1.6, { size: 32, solid: i === 2 }));
    const p = E.outCubic(prog(t, s.end + 0.3, s.end + 0.9));
    if (p > 0) { ctx.save(); ctx.globalAlpha = p; text(ctx, 'wp-ai-lead-dashboard.vercel.app', LEFT.x, 760, font(40, 700, UI), C.accent); ctx.restore(); }
  },
};

// ------------------------------------------------------------------ subtitles
const SUB = (s) => s.replace(/Watti/g, 'WATI').replace(/N 8 N/g, 'n8n').replace(/\bA I\b/g, 'AI');
function subtitles(ctx, t) {
  for (const sc of TL.scenes) for (const ln of sc.lines) {
    if (t < ln.start - 0.05 || t > ln.end + 0.25) continue;
    const a = Math.min(E.outCubic(prog(t, ln.start - 0.05, ln.start + 0.15)), 1 - prog(t, ln.end + 0.05, ln.end + 0.25));
    const str = SUB(ln.text), size = 34, f = font(size, 400, UI);
    ctx.font = f;
    const maxW = 1500, words = str.split(' '), rows = []; let row = '';
    words.forEach((w) => { const tst = row ? `${row} ${w}` : w; if (ctx.measureText(tst).width > maxW && row) { rows.push(row); row = w; } else row = tst; });
    rows.push(row);
    const lh = size * 1.32, y0 = H - 46 - (rows.length - 1) * lh;
    const bw = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 56;
    ctx.save(); ctx.globalAlpha = a;
    rrect(ctx, W / 2 - bw / 2, y0 - size - 14, bw, rows.length * lh + 22, 14);
    ctx.fillStyle = 'rgba(27,27,26,0.82)'; ctx.fill();
    rows.forEach((r, i) => text(ctx, r, W / 2, y0 + i * lh, f, '#fff', 'center'));
    ctx.restore();
  }
}

// ------------------------------------------------------------------ cuts: a push, both scenes on screen
const ORDER = TL.scenes.map((s) => s.scene);
const XF = 0.7;                                   // seconds of overlap at each scene change
function sceneAt(t) { let i = 0; ORDER.forEach((n, j) => { if (t >= SC[n].start - (j ? 0.15 : 99)) i = j; }); return i; }

const HITS = [];
ORDER.forEach((n, j) => { if (j) HITS.push([toU(SC[n].start - 0.15), `cut to ${n}`, 'whoosh', { len: 0.5, from: 500, to: 1800 }]); });
HITS.push([toU(SC.close.end + 0.3), 'address', 'bell', { pitch: 'D6' }]);

M.film({
  fonts: [font(100, 700, DISPLAY), font(40, 400, UI), font(40, 700, UI)],
  images: Object.fromEntries(['dashboard', 'leads', 'drawer', 'model', 'calls', 'daily', 'team', 'wati_q0', 'wati_q1', 'wati_q2'].map((k) => [k, `assets/shots/${k}.png`])),
  hits: HITS,
  samples: 8,
  draw(ctx, u, t, IMG) {
    fill(ctx, C.paper);
    const i = sceneAt(t);
    const t0 = SC[ORDER[i]].start - 0.15;
    const p = i ? E.inOutCubic(prog(t, t0, t0 + XF)) : 1;
    if (i && p < 1) {
      ctx.save(); ctx.translate(-p * W * 0.55, 0); ctx.globalAlpha = 1 - p * 0.6;
      scenes[ORDER[i - 1]](ctx, t, IMG);
      ctx.restore();
    }
    ctx.save(); ctx.translate((1 - p) * W * 0.55, 0); ctx.globalAlpha = Math.min(1, 0.4 + p);
    scenes[ORDER[i]](ctx, t, IMG);
    ctx.restore();
    subtitles(ctx, t);
  },
});
