// Confeti dorado en canvas, sin dependencias.
const COLORS = ['#d4af37', '#f6e3a1', '#fff8de', '#b8860b', '#ffffff', '#e9c46a', '#c9a227'];
let canvas, ctx, parts = [], raf = null, rainUntil = 0;

function ensure() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); canvas.width = innerWidth * d; canvas.height = innerHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  fit(); addEventListener('resize', fit);
}

function make(x, y, angle, speed) {
  return {
    x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    w: 5 + Math.random() * 7, h: 8 + Math.random() * 10, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    c: COLORS[(Math.random() * COLORS.length) | 0], life: 0, max: 220 + Math.random() * 120, star: Math.random() < 0.15,
  };
}

function loop() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (Date.now() < rainUntil) for (let k = 0; k < 3; k++) parts.push(make(Math.random() * innerWidth, -20, Math.PI / 2, 2 + Math.random() * 2));
  parts = parts.filter((p) => p.life < p.max && p.y < innerHeight + 40);
  for (const p of parts) {
    p.life++; p.vy += 0.12; p.vx *= 0.99; p.vy *= 0.99; p.x += p.vx + Math.sin(p.life / 12); p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
    ctx.fillStyle = p.c;
    if (p.star) { ctx.font = '14px serif'; ctx.fillText('✦', -6, 6); }
    else ctx.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.life / 8)), p.w, p.h * Math.abs(Math.cos(p.life / 8)) + 1);
    ctx.restore();
  }
  if (parts.length || Date.now() < rainUntil) raf = requestAnimationFrame(loop);
  else { raf = null; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}
const run = () => { if (!raf) raf = requestAnimationFrame(loop); };

export function confettiBurst(power = 1) {
  ensure();
  const n = Math.round(160 * power);
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0;
    const x = left ? 0 : innerWidth, y = innerHeight * 0.7;
    const a = left ? -Math.PI / 2 + 0.25 + Math.random() * 0.7 : -Math.PI / 2 - 0.25 - Math.random() * 0.7;
    parts.push(make(x, y, a, 9 + Math.random() * 10));
  }
  for (let i = 0; i < n / 2; i++) parts.push(make(innerWidth / 2, innerHeight * 0.4, Math.random() * Math.PI * 2, 3 + Math.random() * 8));
  run();
}

export function confettiRain(ms = 4000) { ensure(); rainUntil = Date.now() + ms; confettiBurst(0.8); run(); }
