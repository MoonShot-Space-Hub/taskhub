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
  // 1. Hook: the name lands, the real dashboard slides in under it.
  hook(ctx, t, IMG) {
    const s = SC.hook;
    kicker(ctx, 'For the sales & support team', LEFT.x, 300, t, s.start);
    headline(ctx, ['Lead Desk'], LEFT.x, 420, 128, t, s.start + 0.15);
    para(ctx, 'Every WhatsApp lead, in one place – automatically.', LEFT.x, 500, 520, 38, C.soft, t, L('hook', 1));
    const k = spring(t - (L('hook', 1) - 0.3), SPRING.gentle);
    if (k > 0) {
      const box = [CARD[0] + (1 - k) * 900, CARD[1], CARD[2], CARD[3]];
      cardFrame(ctx, box);
      shot(ctx, IMG.dashboard, box, steps(t, [[0, [535, 360, 1070]], [L('hook', 1) + 0.6, [520, 330, 1000]]]));
    }
  },

  // 2. The problem: drawn as a flow that breaks (no product screen for "before").
  problem(ctx, t) {
    const s = SC.problem;
    kicker(ctx, 'Before', LEFT.x, 250, t, s.start);
    headline(ctx, ['We had a', 'problem'], LEFT.x, 360, 112, t, s.start + 0.1);
    const pts = ['WhatsApp chats stayed inside WATI, not tracked anywhere.', 'No central database: leads never reached one place for the team.', 'No view of who was interested, who paid, or who wanted a call.'];
    let y = 540;
    pts.forEach((p, i) => {
      const t0 = L('problem', i + 1);
      const a = E.outCubic(prog(t, t0, t0 + 0.4));
      if (a > 0) { ctx.save(); ctx.globalAlpha = a; text(ctx, String(i + 1), LEFT.x, y + 30, font(44, 700, DISPLAY), C.accent); ctx.restore(); }
      y += para(ctx, p, LEFT.x + 44, y + 28, 500, 30, C.ink, t, t0) + 22;
    });
    // flow on the right: WhatsApp chats -> WATI only -> Dashboard; the link to a central place breaks on line 2
    const yN = 470, w = 290, h = 110, xs = [760, 1100, 1440];
    const t2 = L('problem', 2), tBreak = t2 + 2.6;
    const br = E.outCubic(prog(t, tBreak, tBreak + 0.6));
    const app = (i) => spring(t - (s.start + 0.5 + i * 0.25), SPRING.snappy);
    [['WhatsApp chats', 0], ['WATI only', 1], ['Dashboard', 2]].forEach(([lab, i]) => {
      const k = app(i); if (k <= 0) return;
      ctx.save(); ctx.globalAlpha = clamp(k); ctx.translate(0, (1 - k) * 40);
      node(ctx, lab, xs[i], yN, w - (i === 1 ? 70 : 0), h, 0, i === 2 ? br : 0);
      ctx.restore();
    });
    arrow(ctx, xs[0] + w + 14, yN + h / 2, xs[1] - 14, E.inOutCubic(prog(t, s.start + 1.2, s.start + 1.8)));
    arrow(ctx, xs[1] + w - 70 + 14, yN + h / 2, xs[2] - 14, E.inOutCubic(prog(t, s.start + 1.6, s.start + 2.2)), br);
    if (br > 0) { ctx.save(); ctx.globalAlpha = br; text(ctx, 'No central database  =  no lead tracking', 1240, yN + h + 70, font(30, 700, UI), C.soft, 'center'); ctx.restore(); }
    const q = E.outCubic(prog(t, L('problem', 3), L('problem', 3) + 0.5));
    if (q > 0) {
      ['Interested?', 'Already paid?', 'Wants a call?'].forEach((str, i) => {
        chip(ctx, str, 820 + i * 330, 720, t, L('problem', 3) + 0.4 + i * 0.5, { size: 30 });
      });
    }
  },

  // 3. The fix: WhatsApp -> WATI -> our database -> Lead Desk lights up, step by step.
  fix(ctx, t) {
    const s = SC.fix;
    kicker(ctx, 'Now', LEFT.x, 250, t, s.start);
    headline(ctx, ['Every chat', 'is saved'], LEFT.x, 360, 112, t, s.start + 0.1);
    para(ctx, 'Every message goes through WATI straight into our own central database.', LEFT.x, 520, 500, 32, C.soft, t, L('fix', 0) + 1.2);
    const labs = ['WhatsApp', 'WATI', 'Central database', 'Lead Desk'];
    const ws = [210, 170, 320, 230], h = 104, gap = 62, y = 430;
    const xs = ws.reduce((a, w, i) => (a.push(i ? a[i - 1] + ws[i - 1] + gap : 712), a), []);
    labs.forEach((lab, i) => {
      const k = spring(t - (s.start + 0.3 + i * 0.18), SPRING.snappy); if (k <= 0) return;
      const lit = E.outCubic(prog(t, L('fix', 0) + 0.8 + i * 0.7, L('fix', 0) + 1.2 + i * 0.7));
      ctx.save(); ctx.globalAlpha = clamp(k); ctx.translate(0, (1 - k) * 40);
      node(ctx, lab, xs[i], y, ws[i], h, lit);
      ctx.restore();
      if (i < 3) arrow(ctx, xs[i] + ws[i] + 10, y + h / 2, xs[i + 1] - 10, E.inOutCubic(prog(t, L('fix', 0) + 1.0 + i * 0.7, L('fix', 0) + 1.4 + i * 0.7)));
    });
    chip(ctx, 'One place for the whole team', 940, 610, t, L('fix', 1), { size: 30, solid: true });
    chip(ctx, 'New leads every minute', 760, 720, t, L('fix', 2) + 0.2, { size: 30 });
    chip(ctx, 'Past chats back to 13 Nov', 1210, 720, t, L('fix', 2) + 2.6, { size: 30 });
  },

  // 4. Dashboard: camera visits the totals, the hot/warm/cold bar, then the charts.
  dashboard(ctx, t, IMG) {
    const s = SC.dashboard;
    kicker(ctx, 'Dashboard', LEFT.x, 250, t, s.start);
    headline(ctx, ['The big', 'picture'], LEFT.x, 360, 112, t, s.start + 0.1);
    const notes = [['WhatsApp users, students,', 'prospects, conversions'], ['Hot, warm or cold'], ['New leads per day', 'and by program']];
    notes.forEach((n, i) => {
      const t0 = L('dashboard', i), t1 = i < 2 ? L('dashboard', i + 1) : 1e9;
      const a = E.outCubic(prog(t, t0 + 0.2, t0 + 0.6)) * (1 - E.inCubic(prog(t, t1 - 0.2, t1)));
      if (a > 0) { ctx.save(); ctx.globalAlpha = a; n.forEach((ln, j) => text(ctx, ln, LEFT.x, 560 + j * 46 + (1 - a) * 16, font(36, 400, UI), C.soft)); ctx.restore(); }
    });
    cardFrame(ctx, CARD);
    const cam = steps(t, [[0, [535, 370, 1070]], [L('dashboard', 0) + 0.3, [540, 110, 1090]], [L('dashboard', 1), [365, 290, 760]], [L('dashboard', 2), [540, 555, 1080]]]);
    const v = shot(ctx, IMG.dashboard, CARD, cam);
    highlight(ctx, v, [17, 60, 1062, 153], t, L('dashboard', 0) + 0.9, L('dashboard', 1));
    highlight(ctx, v, [26, 205, 704, 300], t, L('dashboard', 1) + 0.9, L('dashboard', 2));
  },

  // 5. Only real leads: what gets filtered out, over the real (blurred) leads list.
  filter(ctx, t, IMG) {
    const s = SC.filter;
    kicker(ctx, 'Leads', LEFT.x, 250, t, s.start);
    headline(ctx, ['Only real', 'leads'], LEFT.x, 360, 112, t, s.start + 0.1);
    const t1 = L('filter', 1);
    ['Paid students', 'Payment receipts', 'Support questions'].forEach((str, i) => {
      const t0 = t1 + 0.4 + i * 1.2;
      chip(ctx, str, LEFT.x, 520 + i * 82, t, t0, { size: 30, strike: E.inOutCubic(prog(t, t0 + 0.5, t0 + 0.9)) });
    });
    chip(ctx, 'People still deciding', LEFT.x, 520 + 3 * 82 + 20, t, t1 + 4.6, { size: 30, solid: true });
    cardFrame(ctx, CARD);
    const v = shot(ctx, IMG.leads, CARD, steps(t, [[0, [730, 400, 1100]], [t1 + 4.2, [700, 330, 1000]]]));
    highlight(ctx, v, [244, 84, 320, 114], t, t1 + 4.6);
  },

  // 6. AI: NLP tags, the ML model, score + temperature, sorting.
  ai(ctx, t, IMG) {
    const s = SC.ai;
    kicker(ctx, 'Machine learning + NLP', LEFT.x, 250, t, s.start);
    headline(ctx, ['The AI', 'reads every', 'chat'], LEFT.x, 360, 104, t, s.start + 0.1);
    const steps4 = [
      [1, 'NLP tags each chat: sales enquiry, support, refund, complaint, program'],
      [2, 'An ML model predicts how likely they are to buy'],
      [3, 'Score 0–100 and hot / warm / cold'],
      [4, 'Sort by date, score or temperature'],
    ];
    steps4.forEach(([li, str]) => {
      const t0 = L('ai', li), t1 = li < 4 ? L('ai', li + 1) : 1e9;
      const a = E.outCubic(prog(t, t0 + 0.1, t0 + 0.5)) * (1 - E.inCubic(prog(t, t1 - 0.25, t1)));
      if (a <= 0) return;
      ctx.save(); ctx.globalAlpha = a; para(ctx, str, LEFT.x, 690 + (1 - a) * 10, 520, 32, C.ink, 99, 0); ctx.restore();
    });
    const tModel0 = L('ai', 2), tModel1 = L('ai', 3);
    const mA = E.inOutCubic(prog(t, tModel0 - 0.1, tModel0 + 0.25)) * (1 - E.inOutCubic(prog(t, tModel1 - 0.3, tModel1 + 0.05)));
    cardFrame(ctx, CARD);
    const cam = steps(t, [[0, [730, 400, 1100]], [L('ai', 1), [765, 420, 560]], [L('ai', 3), [610, 420, 560]], [L('ai', 4), [420, 190, 700]]]);
    const v = shot(ctx, IMG.leads, CARD, cam);
    if (mA < 0.5) {
      highlight(ctx, v, [728, 272, 905, 772], t, L('ai', 1) + 0.6, L('ai', 2) - 0.2);
      highlight(ctx, v, [530, 272, 670, 772], t, L('ai', 3) + 0.6, L('ai', 4));
      highlight(ctx, v, [220, 205, 384, 244], t, L('ai', 4) + 0.6);
    }
    if (mA > 0) {
      const vm = shot(ctx, IMG.model, CARD, steps(t, [[0, [575, 270, 760]], [tModel0 + 1.5, [575, 300, 700]]]), mA);
      highlight(ctx, vm, [216, 296, 932, 400], t, tModel0 + 0.9, tModel1 - 0.4);
    }
    if (t > L('ai', 2) - 1) {    // AI % column during the ML line, on the leads list
      if (mA === 0 && t < L('ai', 3)) highlight(ctx, v, [674, 272, 720, 772], t, L('ai', 2) + 0.3, L('ai', 3));
    }
  },

  // 7. One lead up close: why this score, and the thumbs that teach the model.
  drawer(ctx, t, IMG) {
    const s = SC.drawer;
    kicker(ctx, 'One lead', LEFT.x, 250, t, s.start);
    headline(ctx, ['Why this', 'score?'], LEFT.x, 360, 112, t, s.start + 0.1);
    para(ctx, 'Every signal, with the words from the chat that triggered it.', LEFT.x, 520, 500, 32, C.soft, t, s.start + 2.2);
    para(ctx, 'Real lead or not a lead: one tap teaches the model.', LEFT.x, 660, 500, 32, C.ink, t, L('drawer', 1));
    cardFrame(ctx, CARD);
    const cam = steps(t, [[0, [780, 363, 1568]], [s.start + 0.8, [1312, 420, 560]], [L('drawer', 1), [1312, 330, 560]]]);
    const v = shot(ctx, IMG.drawer, CARD, cam);
    highlight(ctx, v, [1104, 562, 1526, 726], t, s.start + 2.4, L('drawer', 1));
    highlight(ctx, v, [1212, 310, 1406, 342], t, L('drawer', 1) + 0.5);
  },

  // 8. Book a call: the real WATI test chat scrolls through the bot's questions.
  bot(ctx, t, IMG) {
    const s = SC.bot;
    kicker(ctx, 'On WhatsApp', LEFT.x, 250, t, s.start);
    headline(ctx, ['Book a call'], LEFT.x, 360, 112, t, s.start + 0.1);
    const qs = ['Name', 'Topic', 'Program', 'What they do', 'Trading experience', 'Day', 'Time'];
    const t2 = L('bot', 2);
    qs.forEach((q, i) => {
      const t0 = t2 + 0.5 + i * 0.75;
      const k = spring(t - t0, SPRING.snappy); if (k <= 0) return;
      const y = 440 + i * 52;
      ctx.save(); ctx.globalAlpha = clamp(k);
      ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(LEFT.x + 10, y - 10, 7, 0, M.TAU); ctx.fill();
      text(ctx, q, LEFT.x + 34, y + (1 - k) * 12, font(34, 400, UI), C.ink);
      ctx.restore();
    });
    chip(ctx, 'From tomorrow onwards', LEFT.x, 830, t, L('bot', 3) + 0.3, { size: 28, solid: true });
    chip(ctx, 'Team decides who calls', LEFT.x + 0, 900, t, L('bot', 3) + 2.2, { size: 28 });
    // chat panel: the three crops stacked like one conversation
    const box = [880, 96, 880, 840];
    const k = spring(t - (s.start + 0.2), SPRING.gentle);
    const bx = [box[0] + (1 - k) * 700, box[1], box[2], box[3]];
    cardFrame(ctx, bx);
    const sc = box[2] / 634, hh = 430 * sc;
    const scroll = steps(t, [[0, 0], [L('bot', 1) + 0.4, 0.15], [t2 + 0.6, 1.05], [t2 + 4.2, 1.95]]);
    ctx.save(); rrect(ctx, bx[0], bx[1], bx[2], bx[3], 18); ctx.clip();
    [IMG.wati_q0, IMG.wati_q1, IMG.wati_q2].forEach((im, i) => ctx.drawImage(im, bx[0], bx[1] + 20 + (i - scroll) * hh, bx[2], hh));
    ctx.restore();
    // the tapped option, at the top of the first crop
    const hk = E.outCubic(prog(t, L('bot', 1) + 0.5, L('bot', 1) + 1.0)) * (1 - prog(t, t2 + 0.4, t2 + 0.8));
    if (hk > 0) {
      const y0 = bx[1] + 20 + (0 - scroll) * hh;
      ctx.save(); ctx.globalAlpha = hk; ctx.strokeStyle = C.accent; ctx.lineWidth = 4;
      rrect(ctx, bx[0] + 6 * sc, y0 + 12 * sc, 330 * sc, 52 * sc, 12); ctx.stroke(); ctx.restore();
    }
  },

  // 9. Calls page: the booking lands with team, time and the unfinished ones.
  calls(ctx, t, IMG) {
    const s = SC.calls;
    kicker(ctx, 'Calls page', LEFT.x, 250, t, s.start);
    headline(ctx, ['Every booking', 'lands here'], LEFT.x, 360, 104, t, s.start + 0.1);
    chip(ctx, 'Right team', LEFT.x, 520, t, s.start + 2.4, { size: 28 });
    chip(ctx, 'Preferred time', LEFT.x + 190, 520, t, s.start + 3.4, { size: 28 });
    chip(ctx, 'Student / working professional', LEFT.x, 600, t, s.start + 5.2, { size: 28 });
    chip(ctx, 'Nobody is missed', LEFT.x, 700, t, L('calls', 1) + 1.4, { size: 28, solid: true });
    cardFrame(ctx, CARD);
    const cam = steps(t, [[0, [730, 363, 1100]], [s.start + 2.0, [560, 470, 700]], [L('calls', 1), [640, 360, 700]]]);
    const v = shot(ctx, IMG.calls, CARD, cam);
    highlight(ctx, v, [368, 360, 436, 576], t, s.start + 2.4, L('calls', 1));
    highlight(ctx, v, [440, 530, 676, 548], t, s.start + 3.4, L('calls', 1));
    highlight(ctx, v, [688, 330, 800, 416], t, L('calls', 1) + 0.6);
  },

  // 10. Routine: 7 AM + Refresh, daily Excel sheets, roles.
  routine(ctx, t, IMG) {
    const s = SC.routine;
    kicker(ctx, 'Every day', LEFT.x, 250, t, s.start);
    headline(ctx, ['Always up', 'to date'], LEFT.x, 360, 112, t, s.start + 0.1);
    chip(ctx, '7:00 AM daily update', LEFT.x, 520, t, s.start + 1.6, { size: 28 });
    chip(ctx, 'Refresh any time', LEFT.x, 600, t, s.start + 3.6, { size: 28 });
    chip(ctx, 'Daily Excel sheets', LEFT.x, 680, t, L('routine', 1), { size: 28 });
    chip(ctx, 'Super admin manages the team', LEFT.x, 760, t, L('routine', 2) + 0.2, { size: 28, solid: true });
    cardFrame(ctx, CARD);
    const t1 = L('routine', 1), t2 = L('routine', 2);
    const a1 = E.inOutCubic(prog(t, t1 - 0.3, t1 + 0.2)), a2 = E.inOutCubic(prog(t, t2 - 0.3, t2 + 0.2));
    if (a1 < 1) { const v = shot(ctx, IMG.dashboard, CARD, steps(t, [[0, [535, 330, 1070]], [s.start + 1.0, [640, 250, 760]]]), 1); highlight(ctx, v, [17, 20, 330, 42], t, s.start + 1.6, t1); highlight(ctx, v, [985, 8, 1064, 44], t, s.start + 3.6, t1); }
    if (a1 > 0 && a2 < 1) { const v = shot(ctx, IMG.daily, CARD, steps(t, [[0, [640, 380, 1000]], [t1 + 0.8, [640, 420, 900]]]), a1); highlight(ctx, v, [966, 300, 1026, 726], t, t1 + 1.0, t2); }
    if (a2 > 0) { const v = shot(ctx, IMG.team, CARD, steps(t, [[0, [627, 380, 900]], [t2 + 0.6, [627, 360, 860]]]), a2); highlight(ctx, v, [550, 318, 1032, 348], t, t2 + 1.2); }
  },

  // 11. Close.
  close(ctx, t, IMG) {
    const s = SC.close;
    kicker(ctx, 'Start every day here', LEFT.x, 330, t, s.start + 0.2);
    headline(ctx, ['Hot leads first.', 'Then the Calls page.'], LEFT.x, 450, 104, t, s.start + 0.3);
    const t1 = L('close', 1);
    ['Every chat', 'Every lead', 'Every call'].forEach((str, i) => chip(ctx, str, LEFT.x + i * 250, 640, t, t1 + 0.1 + i * 0.55, { size: 32, solid: i === 2 }));
    const p = E.outCubic(prog(t, t1 + 2.0, t1 + 2.6));
    if (p > 0) { ctx.save(); ctx.globalAlpha = p; text(ctx, 'wp-ai-lead-dashboard.vercel.app', LEFT.x, 820, font(40, 700, UI), C.accent); text(ctx, 'Lead Desk', LEFT.x, 880, font(32, 400, UI), C.soft); ctx.restore(); }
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
HITS.push([toU(SC.close.lines[1].start + 1.75), 'last chip', 'blip', { pitch: 'A5' }]);
HITS.push([toU(SC.close.lines[1].start + 2.0), 'address', 'bell', { pitch: 'D6' }]);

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
