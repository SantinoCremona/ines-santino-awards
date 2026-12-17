const { chromium } = require('playwright');
const path = require('path');
const html = (pad) => `<html><body style="margin:0"><div style="width:512px;height:512px;background:radial-gradient(circle at 50% 30%,#1a3170,#040a18 70%);display:flex;align-items:center;justify-content:center">
<svg viewBox="0 0 120 150" width="${512 - pad * 2 - 140}" style="filter:drop-shadow(0 0 30px rgba(140,175,255,.6))">
<defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#7d93c8"/><stop offset=".35" stop-color="#ffffff"/><stop offset=".6" stop-color="#c9d7f7"/><stop offset="1" stop-color="#6f86bd"/></linearGradient></defs>
<path d="M30 14h60v30c0 22-13 38-30 38S30 66 30 44z" fill="url(#tg)"/><path d="M30 22H14c0 18 8 28 20 30M90 22h16c0 18-8 28-20 30" fill="none" stroke="url(#tg)" stroke-width="6" stroke-linecap="round"/>
<path d="M52 80h16v22H52z" fill="url(#tg)"/><path d="M38 102h44l6 14H32z" fill="url(#tg)"/><rect x="26" y="116" width="68" height="18" rx="3" fill="url(#tg)"/>
<path d="M60 30l4.5 9.2 10.1 1.5-7.3 7.1 1.7 10-9-4.7-9 4.7 1.7-10-7.3-7.1 10.1-1.5z" fill="#2b4da3"/></svg></div></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  const out = (f) => path.join(__dirname, '..', 'src', 'icons', f);
  await p.setContent(html(0)); await p.screenshot({ path: out('icon-512.png') });
  await p.setContent(html(60)); await p.screenshot({ path: out('icon-512-maskable.png') });
  await p.setViewportSize({ width: 512, height: 512 }); await p.setContent(html(0));
  const buf = await p.screenshot();
  for (const [s, f] of [[192, 'icon-192.png'], [180, 'apple-touch-icon.png']]) {
    const q = await b.newPage({ viewport: { width: s, height: s } });
    await q.setContent(`<img src="data:image/png;base64,${buf.toString('base64')}" style="width:${s}px;height:${s}px;display:block">`);
    await q.screenshot({ path: out(f) });
  }
  await b.close();
})();
