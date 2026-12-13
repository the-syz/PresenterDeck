'use strict';
const canvas = document.getElementById('ink');
const ctx = canvas.getContext('2d');
let dpr = window.devicePixelRatio || 1;
let color = '#ff3b30';
let width = 4;
let drawing = false;
let last = null;

function resize() {
  dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth, h = window.innerHeight;
  const snapshot = w > 0 && h > 0 ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (snapshot) { try { ctx.putImageData(snapshot, 0, 0); } catch { } }
}

function setMode(mode) {
  if (mode === 'black' || mode === 'white' || mode === 'clear') {
    // never show leftovers from an earlier stroke while covering the screen
    clearInk();
    laserAt = null;
  }
  document.body.className = 'mode-' + (mode || 'clear');
  if (mode === 'clear') clearInk();
}

function clearInk() {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function pos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (document.body.className !== 'mode-ink') return;
  drawing = true;
  last = pos(e);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const p = pos(e);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  last = p;
});
canvas.addEventListener('pointerup', () => { drawing = false; last = null; });
canvas.addEventListener('pointercancel', () => { drawing = false; last = null; });

window.addEventListener('resize', resize);
resize();


/* ---------- remote ink & laser driven from the presenter window ---------- */

const laserCanvas = document.getElementById('laser');
const lctx = laserCanvas.getContext('2d');
let lcDpr = window.devicePixelRatio || 1;
let laserAt = null;
let laserSeen = 0;

function sizeLaser() {
  lcDpr = window.devicePixelRatio || 1;
  const w = window.innerWidth, h = window.innerHeight;
  laserCanvas.width = Math.max(1, Math.round(w * lcDpr));
  laserCanvas.height = Math.max(1, Math.round(h * lcDpr));
  laserCanvas.style.width = w + 'px';
  laserCanvas.style.height = h + 'px';
  lctx.setTransform(lcDpr, 0, 0, lcDpr, 0, 0);
}
sizeLaser();
window.addEventListener('resize', sizeLaser);

function drawLaser() {
  const w = window.innerWidth, h = window.innerHeight;
  lctx.clearRect(0, 0, w, h);
  if (!laserAt) return;
  const age = Date.now() - laserSeen;
  const alpha = Math.max(0, 1 - age / 1600);
  if (alpha <= 0) { laserAt = null; return; }
  const x = laserAt.x * w, y = laserAt.y * h;
  const g = lctx.createRadialGradient(x, y, 0, x, y, 26);
  g.addColorStop(0, 'rgba(255,70,70,' + (0.95 * alpha).toFixed(3) + ')');
  g.addColorStop(0.35, 'rgba(255,40,40,' + (0.45 * alpha).toFixed(3) + ')');
  g.addColorStop(1, 'rgba(255,0,0,0)');
  lctx.fillStyle = g;
  lctx.beginPath();
  lctx.arc(x, y, 26, 0, Math.PI * 2);
  lctx.fill();
  lctx.fillStyle = 'rgba(255,235,235,' + alpha.toFixed(3) + ')';
  lctx.beginPath();
  lctx.arc(x, y, 4, 0, Math.PI * 2);
  lctx.fill();
  requestAnimationFrame(drawLaser);
}

let remoteDown = false;
let remoteLast = null;
function remotePoint(m) {
  const w = window.innerWidth, h = window.innerHeight;
  return { x: (m.x || 0) * w, y: (m.y || 0) * h };
}

function validPoint(m) {
  return m && Number.isFinite(m.x) && Number.isFinite(m.y) && m.x >= -0.02 && m.x <= 1.02 && m.y >= -0.02 && m.y <= 1.02;
}

pd.onInk((m) => {
  if (!m) return;
  if (m.type === 'clear') { clearInk(); laserAt = null; return; }
  if (m.mode === 'laser') {
    if (!validPoint(m)) return;
    laserAt = { x: m.x, y: m.y };
    laserSeen = Date.now();
    requestAnimationFrame(drawLaser);
    return;
  }
  if (m.type === 'end') { remoteDown = false; remoteLast = null; return; }
  if (!validPoint(m)) return;
  const pt = remotePoint(m);
  if (m.type === 'start') {
    remoteDown = true;
    remoteLast = pt;
    return;
  }
  if (!remoteDown || !remoteLast) { remoteLast = pt; return; }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(remoteLast.x, remoteLast.y);
  ctx.lineTo(pt.x, pt.y);
  ctx.stroke();
  remoteLast = pt;
  if (m.type === 'end') { remoteDown = false; remoteLast = null; }
});

pd.onOverlay((cfg) => {
  if (cfg && cfg.color) color = cfg.color;
  if (cfg && cfg.width) width = cfg.width;
  setMode(cfg && cfg.mode);
});
