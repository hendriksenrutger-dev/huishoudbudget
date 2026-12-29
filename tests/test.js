// Test de app in een echte browser, in een submap zoals op GitHub Pages. Alle gegevens zijn verzonnen.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const MAP = path.join(__dirname, '..'), SUB = '/huishoudbudget/';
const vervang = {}; let stil = false, traag = false;
const server = http.createServer((q, a) => {
  if (stil) return q.socket.destroy();
  if (traag) return; // antwoordt nooit
  const u = new URL(q.url, 'http://x').pathname;
  if (u === '/andere-app/') { a.setHeader('content-type', 'text/html'); return a.end('<title>andere app</title>'); }
  const f = u.startsWith(SUB) ? u.slice(SUB.length) || 'index.html' : '';
  if (!f || !fs.existsSync(path.join(MAP, f))) { a.statusCode = 404; return a.end('nee'); }
  a.setHeader('content-type', { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'text/plain');
  a.setHeader('cache-control', 'max-age=600'); // zoals GitHub Pages
  a.end(vervang[f] || fs.readFileSync(path.join(MAP, f)));
});
const VOORBEELD = { versie: 1, secties: [
  { type: 'inkomen', groepen: [{ naam: 'Loon', posten: [{ naam: 'Voorbeeldbaan', bedrag: 1000.10 }] }] },
  { type: 'vast', groepen: [{ naam: 'Wonen', posten: [{ naam: 'Voorbeeldhuur', bedrag: 400.20 }, { naam: 'Voorbeeldstroom', bedrag: 0.1 }] }, { naam: 'Polissen', posten: [{ naam: 'Voorbeeldpolis', bedrag: 50 }] }] },
  { type: 'flexibel', groepen: [{ naam: 'Boodschappen', posten: [{ naam: 'Voorbeeldwinkel', bedrag: 200.3 }] }] }] };
let ok = 0, mis = 0;
(async () => {
  await new Promise(r => server.listen(0, r));
  const basis = `http://localhost:${server.address().port}`, URL_ = basis + SUB;
  const browser = await chromium.launch();
  const fouten = [];
  const ctx = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'nl-NL', permissions: ['clipboard-read', 'clipboard-write'], ...o });
    c.setDefaultTimeout(9000);
    c.on('weberror', e => fouten.push(e.error().message));
    c.on('request', r => { if (!r.url().startsWith(basis) && !r.url().startsWith('blob:')) fouten.push('extern: ' + r.url()); });
    return c;
  };
  const pagina = async (o) => { const p = await (await ctx(o)).newPage(); await p.goto(URL_); return p; };
  const importeer = async (p, j) => {
    if (await p.locator('#startImport').isVisible()) await p.click('#startImport');
    else { await p.click('#menu'); await p.click('dialog >> text=Back-up terugzetten'); }
    await p.fill('#json', typeof j === 'string' ? j : JSON.stringify(j)); await p.click('text=Controleren');
  };
  const vol = async (o) => { const p = await pagina(o); await importeer(p, VOORBEELD); await p.locator('dialog .hoofd').click(); return p; };
  // Controlegetal: wat er bewaard is. De bedragen uit een oude begroting staan niet op het scherm, maar mogen nooit kwijtraken.
  const over = async p => (await p.evaluate(() => { const s = t => data[t].flatMap(g => g.posten).reduce((n, q) => n + q.centen, 0); return euro(s('inkomen') - s('vast') - s('flexibel')); })).replace(/\u00a0/g, ' ');
  const beheer = async p => { await p.click('#menu'); await p.click('dialog >> text=Posten beheren'); };
  const swKlaar = p => p.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 20)); });
  const test = async (naam, f) => { try { await f(); ok++; console.log('goed  ' + naam); } catch (e) { mis++; console.log('FOUT  ' + naam + '\n      ' + e.message.split('\n').slice(0, 12).join('\n      ')); } };

  await test('bedragen lezen', async () => {
    const p = await pagina();
    const goed = { '1.234,56': 123456, '1234,56': 123456, '1234.56': 123456, '1,234.56': 123456, '1.234': 123400, '€ 12,5': 1250, '12.50': 1250, '0': 0, '0,07': 7, '1.234.567,89': 123456789, ' 100 ': 10000, '19,99': 1999, '1.1': 110 };
    for (const [s, c] of Object.entries(goed)) assert.strictEqual(await p.evaluate(x => leesBedrag(x).centen, s), c, s);
    for (const s of ['', 'abc', '12,3,4', '-5', '1,234', '1.23,4', '1.2345', '0.500', '12,345', '1.2.3', '1e5', '12,', ',5', '9999999999999']) assert.ok(await p.evaluate(x => leesBedrag(x).fout, s), 'moet fout zijn: ' + s);
    assert.strictEqual(await p.evaluate(() => euro(-123456789)), '-€\u00a01.234.567,89');
    assert.strictEqual(await p.evaluate(() => euro(5)), '€\u00a00,05');
  });
  await test('zonder begroting beginnen: post en groep maken en bewaren na herladen', async () => {
    const p = await pagina(); assert.ok(await p.isVisible('#start') && !await p.isVisible('#app'));
    await p.click('#startIng'); await p.waitForSelector('dialog'); await p.click('dialog >> text=/^(Sluiten|Annuleren)$/'); assert.match(await p.textContent('#werkelijk'), /Zie waar je geld blijft/); assert.ok(!await p.isVisible('#delen')); assert.doesNotMatch(await p.textContent('#app'), /Begroting/);
    await beheer(p); await p.click('[aria-label="Groep toevoegen aan Inkomen"]'); await p.fill('#naam', 'Testgroep'); await p.click('text=Bewaren');
    await p.click('text=+ Post'); await p.fill('#naam', 'Testpost'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-groep=Testgroep] >> text=Testpost');
    await p.reload(); assert.deepStrictEqual(await p.evaluate(() => data.inkomen.map(g => [g.naam, g.posten.map(q => q.naam)])), [['Testgroep', ['Testpost']]]);
  });
  await test('lege naam staat bij het veld en wordt niet bewaard; naam wijzigen houdt het bedrag', async () => {
    const p = await vol(); await beheer(p); await p.click('[data-groep=Wonen] summary'); await p.click('dialog >> text=Voorbeeldhuur');
    await p.fill('#naam', '  '); await p.click('text=Bewaren'); assert.match(await p.textContent('#naamFout'), /naam/); assert.ok(await p.isVisible('#naam'));
    await p.fill('#naam', 'Nieuwe naam'); await p.click('text=Bewaren'); await p.reload(); assert.strictEqual(await over(p), '€ 349,50'); assert.deepStrictEqual(await p.evaluate(() => data.vast[0].posten[0].naam), 'Nieuwe naam');
  });
  await test('terugzetten vraagt bevestiging en vervangt pas daarna', async () => {
    const p = await vol(); assert.strictEqual(await over(p), '€ 349,50'); // 1000,10 - 450,30 - 200,30
    await importeer(p, { versie: 1, secties: [{ type: 'inkomen', groepen: [{ naam: 'Voorbeeld', posten: [{ naam: 'Voorbeeldpost', bedrag: 100.50 }] }] }] });
    const t = await p.textContent('dialog'); assert.match(t, /1 groep en 1 post/); assert.match(t, /vervangt alle posten/);
    await p.keyboard.press('Escape'); assert.strictEqual(await over(p), '€ 349,50');
    await p.click('#menu'); await p.click('dialog >> text=Back-up terugzetten');
    await p.setInputFiles('#bestand', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('\ufeff{"versie":1,"secties":[{"type":"vast","groepen":[]}]}') });
    await p.click('dialog >> text=Vervangen'); assert.strictEqual(await over(p), '€ 0,00');
  });
  await test('foute import wordt geweigerd', async () => {
    const p = await pagina(), s = (...x) => JSON.stringify({ versie: 1, secties: x }), post = b => s({ type: 'vast', groepen: [{ naam: 'G', posten: [{ naam: 'P', bedrag: b }] }] });
    const slecht = ['', '{', 'null', '[]', '{"versie":2,"secties":[]}', '{"versie":1}', s({ type: 'sparen', groepen: [] }), s({ type: 'vast', groepen: [] }, { type: 'vast', groepen: [] }), s({ type: 'vast' }), s(null),
      s({ type: 'vast', groepen: [{ naam: '', posten: [] }] }), s({ type: 'vast', groepen: [{ naam: 'G' }] }), s({ type: '__proto__', groepen: [] }), post(-1), post('12'), post(1.005), post(null), post(1e12), post(0.001)];
    for (const x of slecht) assert.ok(await p.evaluate(j => { try { controleer(j); return ''; } catch (e) { return e.message; } }, x), x);
    await importeer(p, '{'); assert.match(await p.textContent('#jsonFout'), /geldige JSON/);
  });
  await test('alle centen overleven export en import', async () => {
    const p = await pagina();
    assert.ok(await p.evaluate(() => {
      const c = [...Array(20001).keys(), 99999999999, 99999999998, 12345678901], d = leeg();
      d.vast = [{ naam: 'x', posten: c.map(n => ({ naam: 'p', centen: n })) }];
      return controleer(naarJson(d)).vast[0].posten.every((q, i) => q.centen === c[i]);
    }));
  });
  await test('back-up downloaden geeft het importformaat', async () => {
    const p = await vol(); await p.click('#menu');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Back-up maken')]);
    assert.match(d.suggestedFilename(), /^huishoudbudget-back-up-\d{4}-\d\d-\d\d\.json$/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(await d.path(), 'utf8')), VOORBEELD);
  });
  await test('verwijderen en ongedaan maken, post en groep', async () => {
    const p = await vol(), staat = () => p.evaluate(() => naarJson(data)), voor = await staat();
    await beheer(p); await p.click('[data-groep=Wonen] summary'); await p.click('dialog >> text=Voorbeeldhuur'); await p.click('dialog >> text=Verwijderen');
    assert.strictEqual(await over(p), '€ 749,70'); await p.click('text=Ongedaan maken'); assert.strictEqual(await staat(), voor);
    await beheer(p); await p.click('[aria-label="Groep Wonen wijzigen"]'); await p.click('dialog >> text=Verwijderen');
    assert.strictEqual(await over(p), '€ 749,80'); await p.click('text=Ongedaan maken'); assert.strictEqual(await staat(), voor);
    await p.reload(); assert.strictEqual(await staat(), voor);
  });
  await test('verplaatsen van posten en groepen, en volgorde van groepen', async () => {
    const p = await vol(); await beheer(p); await p.click('[data-groep=Wonen] summary'); await p.click('dialog >> text=Voorbeeldhuur');
    await p.selectOption('#groep', { label: 'Flexibele lasten: Boodschappen' }); await p.click('text=Bewaren'); assert.deepStrictEqual(await p.evaluate(() => data.flexibel[0].posten.map(x => x.naam)), ['Voorbeeldwinkel', 'Voorbeeldhuur']);
    await p.click('[aria-label="Groep Wonen wijzigen"]'); await p.fill('#naam', 'Hernoemd'); await p.selectOption('#kaart', 'flexibel'); await p.click('text=Omhoog'); await p.click('text=Bewaren');
    assert.deepStrictEqual(await p.evaluate(() => [data.vast.map(g => g.naam), data.flexibel.map(g => g.naam)]), [['Polissen'], ['Hernoemd', 'Boodschappen']]); assert.strictEqual(await over(p), '€ 349,50');
  });
  // Verzonnen betalingen, rechtstreeks in de app gezet.
  const metIng = p => p.evaluate(() => { const post = n => alleGroepen().flatMap(g => g.groep.posten).find(q => q.naam === n).id, b = leegIng(); [['Voorbeeldbaan', 100000], ['Voorbeeldhuur', -40000], ['Voorbeeldwinkel', -90000]].forEach(([n, c], i) => { b.partijen.push({ id: 'p' + i, naam: 'Verzonnen naam ' + i, sleutel: '|p' + i, doel: post(n), twijfel: false }); b.tx.push({ d: '2025-01-0' + (i + 1), c, p: 'p' + i, r: 'r', h: 'h' + i }); }); b.periodes = [['r', '2025-01-01', '2025-01-31']]; bewaarIng(b); });
  await test('delen via het deelmenu en kopiëren', async () => {
    const c = await ctx(); await c.addInitScript(() => { navigator.share = async x => { window.gedeeld = x.text; }; });
    const p = await c.newPage(); await p.goto(URL_); await importeer(p, VOORBEELD); await p.locator('dialog .hoofd').click(); await metIng(p);
    await p.click('#delen'); await p.click('text=Kopiëren'); await p.waitForSelector('text=Gekopieerd');
    const k = await p.evaluate(() => navigator.clipboard.readText());
    await p.click('text=Delen via'); assert.strictEqual(await p.evaluate(() => window.gedeeld), k);
    for (const r of ['Inkomen: € 1.000,00', 'Uitgaven: € 1.300,00', '*Tekort: € 300,00*', '• Voorbeeldwinkel: € 900,00\n• Voorbeeldhuur: € 400,00']) assert.ok(k.includes(r), r + '\n' + k); assert.doesNotMatch(k, /Verzonnen naam/);
  });
  await test('wissen raakt alleen eigen opslag', async () => {
    const p = await vol(); await p.evaluate(() => localStorage.setItem('andere-app', 'blijft'));
    await p.click('#menu'); await p.click('text=Alle gegevens wissen'); await p.click('text=Alles wissen');
    assert.ok(await p.isVisible('#start')); assert.deepStrictEqual(await p.evaluate(() => Object.keys(localStorage)), ['andere-app']);
  });
  await test('HTML in een naam blijft gewone tekst', async () => {
    const p = await pagina(), n = '<img src=x onerror=window.mis=1>';
    await importeer(p, { versie: 1, secties: [{ type: 'vast', groepen: [{ naam: n, posten: [{ naam: n, bedrag: 1 }] }] }] }); await p.locator('dialog .hoofd').click(); await beheer(p);
    assert.ok((await p.textContent('dialog')).includes(n)); await p.evaluate(n => { sluit(); const b = leegIng(); b.partijen.push({ id: 'p', naam: n, sleutel: '|p', doel: data.vast[0].posten[0].id, twijfel: false }); b.tx.push({ d: '2025-01-01', c: -100, p: 'p', r: 'r', h: 'h' }); b.periodes = [['r', '2025-01-01', '2025-01-31']]; bewaarIng(b); }, n); assert.ok((await p.textContent('#werkelijk')).includes(n)); await p.click('[data-lijst=Uitgaven] .rij'); await p.click('.naamrij'); assert.ok((await p.textContent('[data-vraag]')).includes(n)); assert.strictEqual(await p.evaluate(() => window.mis), undefined);
  });
  await test('beschadigde of geweigerde opslag geeft een melding', async () => {
    const p = await pagina(); await p.evaluate(() => localStorage.setItem('huishoudbudget-gegevens', '{kapot')); await p.reload();
    assert.match(await p.textContent('#opslagfout'), /onleesbaar/); assert.strictEqual(await p.evaluate(() => localStorage.getItem('huishoudbudget-onleesbaar')), '{kapot');
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('vol'); }; }); await p.click('#startIng');
    assert.match(await p.textContent('#opslagfout'), /niet gelukt/);
  });
  await test('twee tabbladen blijven gelijk', async () => {
    const p = await vol(), q = await p.context().newPage(); await q.goto(URL_);
    await metIng(p); await q.waitForFunction(() => document.querySelector('#werkelijk').textContent.includes('Voorbeeldwinkel'));
  });
  await test('offline openen, ook als het netwerk hangt', async () => {
    const p = await vol(); await swKlaar(p);
    stil = true; try { await p.reload(); assert.strictEqual(await over(p), '€ 349,50'); const q = await p.context().newPage(); await q.goto(URL_ + 'index.html'); assert.strictEqual(await over(q), '€ 349,50'); } finally { stil = false; }
    traag = true; try { await p.reload({ waitUntil: 'domcontentloaded' }); assert.strictEqual(await over(p), '€ 349,50'); } finally { traag = false; server.closeAllConnections(); }
  });
  await test('andere app wist onze cache: herstelt na online openen; wij wissen niets van anderen', async () => {
    const p = await vol(); await swKlaar(p);
    await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); await caches.open('andere-app-v1'); await caches.open('huishoudbudget-oud'); });
    await p.reload(); await p.waitForFunction(async () => await caches.has('huishoudbudget-v1') && (await (await caches.open('huishoudbudget-v1')).keys()).length === 5);
    stil = true; try { await p.reload(); assert.strictEqual(await over(p), '€ 349,50'); } finally { stil = false; }
    vervang['sw.js'] = fs.readFileSync(path.join(MAP, 'sw.js'), 'utf8').replace("PREFIX + 'v1'", "PREFIX + 'v2'");
    try { await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
      await p.waitForFunction(async () => { const k = (await caches.keys()).sort(); return k.join() === 'andere-app-v1,huishoudbudget-v2'; });
    } finally { delete vervang['sw.js']; }
  });
  await test('nieuwe versie direct bij openen en bij terugkeren, gegevens blijven', async () => {
    const p = await vol(); await swKlaar(p); await p.reload();
    const bron = fs.readFileSync(path.join(MAP, 'index.html'), 'utf8'), v = n => bron.replace(/const VERSIE = '[^']+'/, `const VERSIE = '${n}'`);
    try {
      vervang['index.html'] = v('9.9.8'); await p.reload(); assert.strictEqual(await p.evaluate(() => VERSIE), '9.9.8'); assert.strictEqual(await over(p), '€ 349,50');
      vervang['index.html'] = v('9.9.9');
      await Promise.all([p.waitForNavigation(), p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]);
      assert.strictEqual(await p.evaluate(() => VERSIE), '9.9.9'); assert.strictEqual(await over(p), '€ 349,50');
    } finally { delete vervang['index.html']; }
  });
  await test('knoppen minstens 44 px en niets valt buiten beeld', async () => {
    for (const width of [320, 390, 768, 1180]) for (const colorScheme of ['light', 'dark']) {
      const p = await vol({ viewport: { width, height: 800 }, colorScheme });
      await p.evaluate(() => { data.vast[0].posten[0].naam = data.vast[0].naam = 'Heellangenaamzonderspaties'.repeat(3); bewaar(); const b = leegIng(); b.partijen.push({ id: 'p', naam: 'Heellangenaamzonderspaties'.repeat(3), sleutel: '|p', doel: data.vast[0].posten[0].id, twijfel: false }); b.tx.push({ d: '2025-01-01', c: -99999999999, p: 'p', r: 'r', h: 'h' }); b.periodes = [['r', '2025-01-01', '2025-01-31']]; bewaarIng(b); });
      const kijk = () => p.evaluate(() => ({ breed: document.documentElement.scrollWidth - innerWidth, uit: [...document.querySelectorAll('.bedrag')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth).length, klein: [...document.querySelectorAll('button,select,input')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43.9).map(b => b.textContent) }));
      assert.deepStrictEqual(await kijk(), { breed: 0, uit: 0, klein: [] }, width);
      for (const f of ['postenVenster()', 'postVenster(data.vast[0].id, data.vast[0].posten[0].id)', 'doelVenster(data.vast[0].posten[0].id)', "kiesNaam('p', sluit)"]) { await p.evaluate(f => { data.vast.forEach(g => open.add(g.id)); (0, eval)(f); }, f); assert.deepStrictEqual(await kijk(), { breed: 0, uit: 0, klein: [] }, f + width); assert.strictEqual(await p.evaluate(() => venster.scrollWidth - venster.clientWidth), 0, f + width); }
      await p.context().close();
    }
  });
  await test('geen scriptfouten en geen extern verkeer', async () => assert.deepStrictEqual(fouten, []));
  if (process.env.FOTO) { const p = await vol({ viewport: { width: 390, height: 900 } }); await beheer(p); await p.click('[data-groep=Wonen] summary'); await p.screenshot({ path: `${process.env.FOTO}/posten.png` }); }
  await browser.close(); server.closeAllConnections(); server.close();
  console.log(`\n${ok} goed, ${mis} fout`); process.exitCode = mis ? 1 : 0;
})();
