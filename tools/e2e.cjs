const { chromium } = require('playwright');
const SHOTS = '/tmp/claude-0/s/007245284580/scratchpad/shots/';
const URL = process.env.BASE || 'http://localhost:5173/';
const PROD = !!process.env.PROD; // contra el Firebase real
const Q1 = PROD && !process.env.BASE ? '?prod' : '', Q2 = PROD && !process.env.BASE ? '&prod' : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let errors = [];
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); console.log('  ✓', m); }

(async () => {
  const b = await chromium.launch(PROD ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {});
  const mk = async (name) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
    return p;
  };
  const A = await mk('santino'), B = await mk('ines');
  const ok = async (p) => { await p.click('#modal [data-r="1"]'); };
  const dismissIntro = async (p) => { await sleep(300); if (await p.$('#intro.show')) await p.click('#intro'); await sleep(600); };

  console.log('1. Crear gala');
  await A.goto(URL + Q1); await A.screenshot({ path: SHOTS + '01-home.png' });
  await A.click('[data-act="home-create"]'); await A.click('[data-act="create-as"][data-id="santino"]');
  await A.waitForSelector('.code-big');
  const code = (await A.textContent('.code-big')).trim();
  assert(/^[A-Z0-9]{5}$/.test(code), 'código generado ' + code);
  assert(await A.$('.qr svg'), 'QR visible');

  console.log('2. Inés entra con el link');
  await B.goto(URL + '?g=' + code + Q2);
  await B.waitForSelector('[data-act="pick"]'); await B.screenshot({ path: SHOTS + '02-pick.png' });
  await B.click('[data-act="pick"][data-id="ines"]');
  await B.waitForSelector('.lobby');
  await A.waitForFunction(() => document.querySelectorAll('.lobby .vs.yes').length === 2);
  assert(true, 'admin ve a ambos en la sala');
  assert(!(await B.$('[data-act="start"]')), 'Inés no tiene botón de iniciar');
  await A.screenshot({ path: SHOTS + '03-lobby.png' });

  if (!process.env.SKIP_PHOTOS) {
  console.log('3. Foto');
  await A.click('[data-act="nav"][data-view="photos"]');
  await A.setInputFiles('input[data-id="ines"]', '/home/user/ines-santino-awards/private/ines.jpg');
  await A.waitForSelector('.photo-slot img');
  await A.setInputFiles('input[data-id="santino"]', '/home/user/ines-santino-awards/private/santino.jpg');
  await A.waitForFunction(() => document.querySelectorAll('.photo-slot img').length === 2);
  await A.screenshot({ path: SHOTS + '03b-photos.png' });
  await B.waitForSelector('.ph img', { timeout: 10000 });
  assert(true, 'la foto llega al otro celular');
  await A.click('[data-act="nav"][data-view="live"]');
  }

  console.log('4. Iniciar y votar unánime (cat 1)');
  await A.click('[data-act="start"]');
  await B.waitForSelector('#intro.show'); assert(true, 'intro de categoría en el otro celular');
  await B.screenshot({ path: SHOTS + '04-intro.png' });
  await dismissIntro(A); await dismissIntro(B);
  assert((await A.textContent('.cat-name')).includes('Más gracioso'), 'categoría 1 visible');
  assert((await A.textContent('.prog-lbl')).includes('CATEGORÍA 1 DE 15'), 'indicador de progreso');
  await B.screenshot({ path: SHOTS + '05-vote.png' });
  await B.click('[data-act="vote"][data-id="ines"]'); await ok(B);
  await B.waitForSelector('.voted-card');
  await A.waitForFunction(() => document.querySelectorAll('.vs.yes').length === 1);
  assert((await A.textContent('.vstatus')).includes('Ya votó'), 'Santino ve que Inés ya votó');
  assert(await A.$('[data-act="close"][disabled]'), 'cerrar deshabilitado hasta que voten los dos');
  await A.click('[data-act="vote"][data-id="ines"]'); await ok(A);
  await A.waitForSelector('[data-act="close"]:not([disabled])');
  await A.screenshot({ path: SHOTS + '06-both-voted.png' });
  await A.click('[data-act="close"]');
  await B.waitForSelector('.ready-card');
  assert(!(await B.textContent('main')).match(/GANADOR/), 'no se muestra el ganador antes de revelar');
  await A.click('[data-act="reveal"]');
  await B.waitForSelector('#reveal.show'); await A.waitForSelector('#reveal.show');
  assert(true, 'revelación sincronizada en los dos');
  await sleep(3200); await B.screenshot({ path: SHOTS + '07-awt.png' });
  await B.waitForSelector('#reveal.s4', { timeout: 9000 }); await sleep(1500);
  await B.screenshot({ path: SHOTS + '08-winner.png' });
  assert((await B.textContent('.rv-name')).includes('Inés'), 'ganadora Inés 2-0');
  assert((await B.textContent('#reveal .score-big')).includes('2 – 0'), 'resultado 2-0');
  await A.click('.rv-close'); await B.click('.rv-close');

  console.log('5. Recargar no repite ni pierde');
  await B.reload(); await B.waitForSelector('.winner-card'); await sleep(800);
  assert(!(await B.$('#reveal.show')), 'no repite la revelación al recargar');
  assert((await B.textContent('.w-name')).includes('Inés'), 'resultado persiste');

  console.log('6. Empate (cat 2)');
  await A.click('[data-act="next"]'); await dismissIntro(A); await dismissIntro(B);
  await A.click('[data-act="vote"][data-id="ines"]'); await ok(A);
  await B.click('[data-act="vote"][data-id="santino"]'); await ok(B);
  await A.waitForSelector('[data-act="close"]:not([disabled])'); await A.click('[data-act="close"]');
  await B.waitForSelector('.tie-banner'); await A.waitForSelector('.tie-banner');
  assert((await B.textContent('.tie-banner')).includes('¡TENEMOS UN EMPATE!'), 'pantalla de empate');
  await B.screenshot({ path: SHOTS + '09-tie.png', fullPage: true });
  const ctxText = await A.evaluate(() => 1);
  await A.fill('[data-draft="paste1"]', 'GANADOR: Santino\nJUSTIFICACIÓN: El 12/3 Santino cocinó unos ñoquis épicos según Inés.\nEVIDENCIA: "qué rico lo que hiciste" (12/03)');
  await sleep(300);
  assert(await A.$eval('input[name="jw"][value="santino"]', (e) => e.checked), 'parser marca ganador');
  assert((await A.inputValue('[data-draft="just1"]')).includes('ñoquis'), 'parser completa justificación');
  await A.screenshot({ path: SHOTS + '10-tie-admin.png', fullPage: true });
  await A.click('[data-act="verdict"]'); await ok(A);
  await B.waitForSelector('.ready-card');
  await A.click('[data-act="reveal"]');
  await B.waitForSelector('#reveal.s4', { timeout: 12000 }); await sleep(1500);
  await B.screenshot({ path: SHOTS + '11-tie-winner.png' });
  assert((await B.textContent('.rv-just')).includes('ñoquis'), 'justificación del jurado en la revelación');
  await A.click('.rv-close'); await B.click('.rv-close');

  console.log('7. Resto de categorías');
  for (let i = 2; i < 15; i++) {
    await A.click('[data-act="next"]'); await dismissIntro(A); await dismissIntro(B);
    const w = i % 3 === 0 ? 'santino' : 'ines';
    await A.click(`[data-act="vote"][data-id="${w}"]`); await ok(A);
    await B.click(`[data-act="vote"][data-id="${w}"]`); await ok(B);
    await A.waitForSelector('[data-act="close"]:not([disabled])'); await A.click('[data-act="close"]');
    await A.waitForSelector('[data-act="reveal"]'); await A.click('[data-act="reveal"]');
    await B.waitForSelector('#reveal.show'); await A.click('.rv-close'); await B.click('.rv-close');
    await A.waitForSelector('[data-act="next"]');
  }
  assert((await A.textContent('[data-act="next"]')).includes('ceremonia de cierre'), 'botón a ceremonia de cierre');
  await A.click('[data-act="next"]');
  await B.waitForSelector('.final'); await sleep(2500);
  await B.screenshot({ path: SHOTS + '12-final.png' }); await B.screenshot({ path: SHOTS + '13-final-full.png', fullPage: true });
  // Inés: c0, c2? i%3: i=3,6,9 santino → ines: 0,2,4,5,7,8,10,11 = 8; santino: 1,3,6,9 = 4
  const counts = await B.$$eval('.pod-count b', (els) => els.map((e) => e.textContent));
  assert(counts[0] === '10' && counts[1] === '5', 'conteo final 10 vs 5: ' + counts);
  assert(await B.$$eval('.wcell', (e) => e.length) === 15, '15 ganadores');

  console.log('8. Historial y admin');
  await B.click('[data-act="nav"][data-view="history"]'); await B.screenshot({ path: SHOTS + '14-history.png', fullPage: true });
  await B.click('[data-act="nav"][data-view="admin"]');
  assert(await B.$('[data-act="unlock"]'), 'Inés no accede al panel sin PIN');
  await A.click('[data-act="nav"][data-view="admin"]'); await A.screenshot({ path: SHOTS + '15-admin.png', fullPage: true });
  await A.click('[data-act="reset-cat"][data-i="4"]'); await ok(A);
  await B.click('[data-act="nav"][data-view="live"]');
  await B.waitForFunction(() => document.querySelector('.cat-name')?.textContent.includes('levantarse'));
  assert(true, 'reiniciar categoría 5 vuelve a esa categoría en ambos');
  await dismissIntro(B);
  await A.click('[data-act="nav"][data-view="admin"]');
  await A.click('[data-act="reset-gala"]'); await ok(A); await sleep(300); await ok(A);
  await B.waitForSelector('.lobby'); assert(true, 'reiniciar gala vuelve a la sala de espera');

  console.log('errores JS:', errors.length ? errors : 'ninguno');
  await b.close();
})().catch(async (e) => { console.error('FAIL', e.message); console.log('errores JS:', errors); process.exit(1); });
