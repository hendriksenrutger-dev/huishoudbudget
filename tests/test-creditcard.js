// Test creditcard, spaardoelen en jaaroverzicht. Alles is verzonnen en bestaat alleen in het geheugen: zet nooit een CSV in deze repo.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const MAP = path.join(__dirname, '..');
const server = http.createServer((q, a) => {
  const f = new URL(q.url, 'http://x').pathname.replace('/huishoudbudget/', '') || 'index.html', p = path.join(MAP, f);
  if (!fs.existsSync(p)) { a.statusCode = 404; return a.end(); }
  a.setHeader('content-type', { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)]); a.end(fs.readFileSync(p));
});
const rij = (d, naam, af, bedrag, med = '', tegen = '') => [d, naam, 'NL00TEST0000000001', tegen, 'XX', af, bedrag, 'Verzonnen', med];
const csv = rijen => [['Datum', 'Naam / Omschrijving', 'Rekening', 'Tegenrekening', 'Code', 'Af Bij', 'Bedrag (EUR)', 'Mutatiesoort', 'Mededelingen'], ...rijen].map(r => r.map(c => `"${c}"`).join(';')).join('\n');
const BUDGET = { versie: 1, secties: [
  { type: 'inkomen', groepen: [{ naam: 'Loon', posten: [{ naam: 'Voorbeeldbaan', bedrag: 2000 }] }] }, { type: 'vast', groepen: [] },
  { type: 'flexibel', groepen: [{ naam: 'Vrije tijd', posten: [{ naam: 'Kleding', bedrag: 100 }, { naam: 'Vakantie', bedrag: 200 }] }] }] };
// Januari en februari 2025: twee volledige maanden.
const RIJEN = [
  rij('20250105', 'Verzinkledingzaak', 'Af', '75,00', 'Pinnen'), rij('20250110', 'Oranje Spaarrekening', 'Af', '300,00', 'Naar Oranje spaarrekening'),
  rij('20250128', 'ING Creditcard', 'Af', '640,00', 'Aflossing'), rij('20250131', 'Verzinbank', 'Af', '2,50', 'Kosten creditcard januari'),
  rij('20250203', 'Oranje Spaarrekening', 'Bij', '500,00', 'Van Oranje spaarrekening'), rij('20250210', 'Verzincamping', 'Af', '260,00', 'Boeking'),
  rij('20250227', 'ING Creditcard', 'Af', '275,00', 'Aflossing')];
let ok = 0, mis = 0;
(async () => {
  await new Promise(r => server.listen(0, r));
  const basis = `http://localhost:${server.address().port}`, browser = await chromium.launch(), fouten = [];
  const leeg = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', ...o }); c.setDefaultTimeout(5000);
    c.on('weberror', e => fouten.push(e.error().stack)); c.on('request', r => { if (!r.url().startsWith(basis) && !r.url().startsWith('blob:')) fouten.push('extern ' + r.url()); });
    const p = await c.newPage(); await p.goto(basis + '/huishoudbudget/'); return p;
  };
  const json = async (p, t) => {
    if (await p.locator('#startImport').isVisible()) await p.click('#startImport'); else { await p.click('#menu'); await p.click('dialog >> text=Gegevens importeren'); }
    await p.setInputFiles('#bestand', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof t === 'string' ? t : JSON.stringify(t)) }); await p.waitForSelector('text=Klopt dit?'); const s = await p.textContent('dialog'); await p.locator('dialog .hoofd').click(); return s;
  };
  const laad = async (p, rijen, van, tot) => { await p.click('#menu'); await p.click('dialog >> text=ING-bestand importeren'); await p.setInputFiles('#csv', { name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(rijen)) }); await p.fill('#van', van); await p.fill('#tot', tot); await p.locator('dialog .rijknop .hoofd').click(); await p.waitForSelector('dialog', { state: 'hidden' }); };
  const vol = async (o) => { const p = await leeg(o); await json(p, BUDGET); await laad(p, RIJEN, '2025-01-01', '2025-02-28'); return p; };
  const gem = (p, n) => p.evaluate(n => werkelijk().gem(id(n)), n);
  const hulp = p => p.evaluate(() => { window.id = n => n.startsWith('~') ? n : alleGroepen().flatMap(g => g.groep.posten).find(x => x.naam === n).id; window.link = (naam, doel) => koppel(ing.partijen.find(q => q.naam === naam).id, id(doel)); });
  const totaal = async p => (await p.textContent('#werkelijk [data-type=flexibel] h2')).replace(/\u00a0/g, ' ');
  const naarDoel = async p => { await p.click('#tabB'); await p.click('#begroting >> text=Vrije tijd'); await p.click('.post >> text=Vakantie'); await p.selectOption('#groep', '~doelen'); await p.click('dialog >> text=Per jaar'); await p.click('text=Bewaren'); await p.click('#tabW'); };
  const test = async (naam, f) => { try { await f(); ok++; console.log('goed  ' + naam); } catch (e) { mis++; console.log('FOUT  ' + naam + '\n      ' + e.message.split('\n').slice(0, 14).join('\n      ')); } };
  const T = p => p.textContent('dialog').then(t => t.replace(/\u00a0/g, ' '));

  await test('herkenning: aflossing, rente en kosten, twijfel en gewone betaling', async () => {
    const p = await leeg(), k = (naam, med = '', tegen = '') => p.evaluate(r => { const q = tegenpartij(r, () => false); return q.doel || q.twijfel; }, { naam, med, tegen });
    for (const [a, w] of [[['ING Creditcard', 'x'], '~creditcard'], [['INCASSO CREDITCARD'], '~creditcard'], [['International Card Services BV', '', 'NL00TEST0000000090'], '~creditcard'], [['ING Bank', 'Kosten creditcard'], '~rente'], [['Creditcard rente', ''], '~rente'],
      [['Verzinzaak', 'betaald met creditcard'], 'creditcard'], [['Kosten Verzinpakket', 'met creditcard'], 'creditcard'], [['Basics Kleding', ''], false], [['SPAR Nergenshuizen', ''], false]]) assert.strictEqual(await k(...a), w, a.join());
  });
  await test('onverdeelde aflossing is zichtbaar en telt mee in het totaal', async () => {
    const p = await vol(); await hulp(p); assert.strictEqual(await gem(p, '~kaartrest'), 45750); assert.strictEqual(await gem(p, '~rente'), 125);
    assert.match(await totaal(p), /€ 458,75/); assert.match(await p.textContent('#werkelijk'), /Creditcard, nog verdelen/); assert.ok(!(await p.evaluate(() => werkelijk().indelen.some(i => /Creditcard/.test(i.partij.naam)))));
  });
  await test('aflossing verdelen via het scherm; het totaal verandert niet; te veel verdelen kan niet', async () => {
    const p = await vol(); await hulp(p); await p.click('text=Creditcard, nog verdelen'); await p.locator('[data-aflossing="2025-01-28"] button').click();
    const r = p.locator('.deel'); await r.nth(0).locator('select').selectOption({ label: 'Vakantie (Vrije tijd)' }); await r.nth(0).locator('input').fill('400'); await p.click('dialog >> text=+ Post'); await r.nth(1).locator('input').fill('300');
    await p.click('text=Bewaren'); assert.match(await T(p), /Kies een post bij dit bedrag/); await r.nth(1).locator('select').selectOption({ label: 'Kleding (Vrije tijd)' }); await p.click('text=Bewaren'); assert.match(await T(p), /meer dan het bedrag/);
    await r.nth(1).locator('input').fill('120,00'); assert.match(await T(p), /nog verdelen€ 120,00/); await p.click('text=Bewaren'); await p.waitForSelector('[data-aflossing]'); await p.click('dialog >> text=Sluiten');
    assert.deepStrictEqual([await gem(p, 'Vakantie'), await gem(p, 'Kleding'), await gem(p, '~kaartrest')], [20000, 6000, 19750]); assert.match(await totaal(p), /€ 458,75/);
    await p.reload(); await hulp(p); assert.strictEqual(await gem(p, 'Vakantie'), 20000);
  });
  await test('losse aankopen vervangen de aflossing en tellen in de maand van aankoop; dubbel wordt gemeld', async () => {
    const p = await vol(); await hulp(p); await p.evaluate(() => link('Verzinkledingzaak', 'Kleding'));
    const koop = async (d, n, b, post) => { await p.click('dialog >> text=+ Aankoop'); await p.fill('#datum', d); await p.fill('#naam', n); await p.fill('#bedrag', b); await p.selectOption('#post', { label: post }); await p.click('text=Bewaren'); };
    await p.click('text=Creditcard, nog verdelen'); await p.locator('[data-aflossing="2025-02-27"] button').click(); await p.click('text=Aankopen invoeren');
    await koop('2025-03-01', 'Te laat', '1', 'Kleding (Vrije tijd)'); assert.match(await T(p), /ligt na de aflossing/); await p.fill('#datum', '2025-01-20'); await p.fill('#naam', 'Verzinhotel'); await p.fill('#bedrag', '180'); await p.selectOption('#post', { label: 'Vakantie (Vrije tijd)' }); await p.click('text=Bewaren');
    await koop('2025-01-06', 'Verzinjas', '75,00', 'Kleding (Vrije tijd)'); let t = await T(p); assert.match(t, /Mogelijk dubbel/); assert.match(t, /gewone betaling van je betaalrekening: Verzinkledingzaak/); assert.match(t, /nog verdelen€ 20,00/);
    assert.deepStrictEqual(await p.evaluate(() => { const w = werkelijk(); return [w.maand(id('Vakantie'), '2025-01'), w.maand(id('Kleding'), '2025-01'), w.maand('~kaartrest', '2025-02')]; }), [18000, 15000, 2000]);
    await p.click('text=Eén keer tellen'); t = await T(p); assert.doesNotMatch(t, /Mogelijk dubbel/); assert.match(t, /nog verdelen€ 95,00/);
    await koop('2025-01-06', 'Verzinjas', '75,00', 'Kleding (Vrije tijd)'); await p.click('text=Allebei tellen'); assert.doesNotMatch(await T(p), /Mogelijk dubbel/);
    await koop('2025-01-20', 'Verzinhotel', '180', 'Vakantie (Vrije tijd)'); t = await T(p); assert.match(t, /twee keer als aankoop/); assert.match(t, /Meer aankopen dan aflossing/);
  });
  await test('gespreid betalen: te veel aankopen worden verrekend met de volgende aflossing', async () => {
    const p = await vol(); await hulp(p); const r = await p.evaluate(() => { const i = ing.tx.findIndex(x => x.d === '2025-01-28'); wijzigTx(i, ing.tx[i].h, t => { t.a = [{ d: '2025-01-02', n: 'Groot', c: 80000, p: id('Kleding') }]; }); const w = werkelijk(); return [w.maand(id('Kleding'), '2025-01'), w.maand('~kaartrest', '2025-01'), w.maand('~kaartrest', '2025-02'), w.kaart[1].eerder]; });
    assert.deepStrictEqual(r, [80000, 0, 11500, 16000]); // 800 - 640 = 160 al geteld, dus van 275 blijft 115 over
  });
  await test('verdeling en aankopen kunnen niet allebei tellen', async () => {
    const p = await vol(); await hulp(p); await p.evaluate(() => { const i = ing.tx.findIndex(x => x.d === '2025-02-27'); wijzigTx(i, ing.tx[i].h, t => { t.v = [[id('Kleding'), 20000]]; }); });
    await p.click('text=Creditcard, nog verdelen'); await p.locator('[data-aflossing="2025-02-27"] button').click(); await p.click('text=Aankopen invoeren'); assert.match(await T(p), /verdeling vervalt/);
    await p.click('dialog >> text=+ Aankoop'); await p.fill('#datum', '2025-02-01'); await p.fill('#naam', 'X'); await p.fill('#bedrag', '30'); await p.check('input[type=checkbox]'); await p.selectOption('#post', '~rente'); await p.click('text=Bewaren');
    assert.deepStrictEqual(await p.evaluate(() => { const t = ing.tx.find(x => x.a), w = werkelijk(); return [t.v === undefined, t.a[0].c, w.maand('~rente', '2025-02'), w.maand('~kaartrest', '2025-02')]; }), [true, -3000, -3000, 30500]);
  });
  await test('jaarbedrag: omrekenen, bewaren en als spaardoel buiten "Nog niet bestemd"', async () => {
    const p = await leeg(); await json(p, BUDGET); assert.match(await p.textContent('#over'), /1\.700,00/); await p.click('text=Vrije tijd'); await p.click('.post >> text=Vakantie');
    await p.click('dialog >> text=Per jaar'); assert.strictEqual(await p.inputValue('#bedrag'), '2.400,00'); await p.fill('#bedrag', '1000'); assert.match(await T(p), /€ 83,33 per maand/); await p.click('text=Bewaren'); assert.match(await p.textContent('#over'), /1\.816,67/);
    await p.click('.post >> text=Vakantie'); assert.strictEqual(await p.inputValue('#bedrag'), '1.000,00'); await p.selectOption('#groep', '~doelen'); assert.match(await T(p), /telt niet mee in je maandbudget/); await p.click('text=Bewaren');
    assert.match(await p.textContent('#over'), /1\.900,00/); assert.match((await p.textContent('#begroting [data-type=doelen]')).replace(/\u00a0/g, ' '), /VakantiePer jaar€ 1\.000,00Dat is per maand€ 83,33/);
    const j = await p.evaluate(() => naarJson(data)); assert.deepStrictEqual(JSON.parse(j).spaardoelen, [{ naam: 'Vakantie', jaarbedrag: 1000 }]);
    const q = await leeg(); assert.match(await json(q, j), /1 spaardoel buiten/); assert.strictEqual(await q.evaluate(() => naarJson(data)), j); assert.match(await q.evaluate(() => deelTekst(data)), /Van spaargeld, buiten het maandbudget\*\n• Vakantie: € 1\.000,00 per jaar/);
    assert.match(await json(q, BUDGET), /Je spaardoelen blijven staan/); assert.strictEqual(await q.evaluate(() => data.doelen.posten.length), 1);
    await q.click('#begroting [data-type=doelen] button >> text=Vakantie'); await q.click('dialog >> text=Verwijderen'); assert.strictEqual(await q.evaluate(() => data.doelen.posten.length), 0); await q.click('text=Ongedaan maken'); assert.strictEqual(await q.evaluate(() => data.doelen.posten.length), 1);
  });
  await test('vakantie van spaargeld: opname is geen inkomen, tekort komt uit het maandbudget', async () => {
    const p = await vol(); await hulp(p); await p.evaluate(() => link('Verzincamping', 'Vakantie')); assert.strictEqual(await gem(p, 'Vakantie'), 13000);
    await naarDoel(p); await hulp(p); assert.strictEqual(await gem(p, 'Vakantie'), 13000); // de koppeling blijft na verplaatsen
    const tekort = () => p.evaluate(() => { const w = werkelijk(), j = w.jaar(id('Vakantie'), 2025); return [j.uit, j.spaargeld, j.tekort, w.maand('~tekort|' + id('Vakantie'), '2025-01'), w.maand('~tekort|' + id('Vakantie'), '2025-02')]; });
    assert.deepStrictEqual(await tekort(), [26000, 0, 26000, 0, 26000]); assert.match(await p.textContent('#werkelijk [data-type=flexibel]'), /Vakantie, niet uit spaargeld/);
    await p.evaluate(() => { const i = ing.tx.findIndex(x => x.d === '2025-01-28'); wijzigTx(i, ing.tx[i].h, t => { t.v = [[id('Vakantie'), 40000]]; }); });
    await p.click('text=Opnames koppelen (1)'); const o = p.locator('[data-opname]'); assert.strictEqual(await o.count(), 1); await o.locator('select').first().selectOption({ label: 'Vakantie' }); await o.locator('text=Koppelen').click(); await p.click('dialog >> text=Sluiten');
    assert.deepStrictEqual(await tekort(), [66000, 50000, 16000, 0, 16000]); // 400 en 260 uitgegeven, 500 opgenomen
    assert.strictEqual(await p.evaluate(() => werkelijk().regels.filter(r => r.doel && data.inkomen[0].posten.some(q => q.id === r.doel)).length), 0);
    assert.match(await totaal(p), /€ 338,75/); // (240 + 2,50 onverdeeld en kosten in januari, 160 tekort + 275 onverdeeld in februari) / 2
  });
  await test('opname voor een ander jaar, te veel opgenomen en teruggave', async () => {
    const p = await vol(); await hulp(p); await p.evaluate(() => link('Verzincamping', 'Vakantie')); await naarDoel(p); await hulp(p);
    const r = await p.evaluate(() => { const i = ing.tx.findIndex(x => x.c === 50000), zet = f => { wijzigTx(i, ing.tx[i].h, f); const w = werkelijk(), v = id('Vakantie'); return [w.jaar(v, 2024).spaargeld, w.jaar(v, 2025).spaargeld, w.jaar(v, 2025).tekort]; }; return [zet(t => { t.s = id('Vakantie'); }), zet(t => { t.j = 2024; }), zet(t => { t.s = '~geen'; delete t.j; })]; });
    assert.deepStrictEqual(r, [[0, 50000, 0], [50000, 0, 26000], [0, 0, 26000]]);
    await laad(p, [...RIJEN, rij('20250215', 'Verzincamping', 'Bij', '60,00', 'Teruggave')], '2025-01-01', '2025-02-28'); assert.strictEqual(await p.evaluate(() => werkelijk().jaar(id('Vakantie'), 2025).tekort), 20000);
  });
  await test('sparen per jaar: gespaard, opgenomen en netto', async () => {
    const p = await vol(); await laad(p, [rij('20241220', 'Oranje Spaarrekening', 'Af', '50,00', 'Naar Oranje spaarrekening')], '2024-12-01', '2024-12-31');
    assert.deepStrictEqual(await p.evaluate(() => [spaarJaar(2025), spaarJaar(2024)]), [{ gespaard: 30000, opgenomen: 50000, netto: -20000 }, { gespaard: 5000, opgenomen: 0, netto: 5000 }]);
    await p.click('text=Bekijk per jaar'); const t = (await p.textContent('[data-jaar="2025"]')).replace(/\u00a0/g, ' '); assert.match(t, /01-01-2025 t\/m 28-02-2025, 2 van 12/); assert.match(t, /Gespaard€ 300,00Van spaargeld opgenomen€ 500,00Netto gespaard-€ 200,00/);
  });
  await test('back-up met verdeling, aankopen en opnames gaat heen en terug', async () => {
    const p = await vol(); await naarDoel(p); await hulp(p); const b = await p.evaluate(() => {
      const z = (d, f) => { const i = ing.tx.findIndex(x => x.d === d); wijzigTx(i, ing.tx[i].h, f); };
      z('2025-01-28', t => { t.v = [[id('Vakantie'), 40000], ['~rente', 850]]; }); z('2025-02-27', t => { t.a = [{ d: '2025-02-01', n: 'Verzinjas', c: 7500, p: id('Kleding'), ok: 1 }]; }); z('2025-02-03', t => { t.s = id('Vakantie'); t.j = 2024; }); return naarJson(data, ing); });
    const q = await leeg(); await json(q, b); assert.strictEqual(await q.evaluate(() => naarJson(data, ing)), b); await hulp(q); assert.strictEqual(await gem(q, 'Vakantie'), 20000);
    await json(p, BUDGET); assert.strictEqual(await gem(p, 'Kleding'), 3750); // ook aankopen volgen de post met dezelfde naam
    const kapot = JSON.parse(b); kapot.ing.transacties.find(t => t[6]?.a)[6].a[0].c = 'x'; assert.ok(await q.evaluate(j => { try { controleerIng(j, controleer(JSON.stringify(j))); return false; } catch { return true; } }, kapot));
  });
  await test('bijwerken vanaf 1.1.0: gegevens blijven, oude creditcardpartij wordt een vraag', async () => {
    const p = await vol(); await p.evaluate(() => {
      const d = JSON.parse(localStorage['huishoudbudget-gegevens']); delete d.doelen; localStorage['huishoudbudget-gegevens'] = JSON.stringify(d);
      const b = JSON.parse(localStorage['huishoudbudget-ing']); for (const q of b.partijen) if (/Creditcard/.test(q.naam)) { q.sleutel = '|ing creditcard'; q.doel = null; } for (const q of b.partijen) q.twijfel = false; localStorage['huishoudbudget-ing'] = JSON.stringify(b); });
    await p.reload(); await p.click('#tabW'); await hulp(p); assert.strictEqual(await p.evaluate(() => ing.tx.length + '|' + data.doelen.posten.length), '7|0');
    await p.click('#werkelijk >> text=Indelen >> nth=-1'); await p.locator('.blok:has-text("aflossing van je creditcard?") >> text=Ja, aflossing').click(); assert.strictEqual(await gem(p, '~kaartrest'), 45750); await p.click('dialog >> text=Sluiten');
    await laad(p, [rij('20250328', 'ING Creditcard', 'Af', '10,00', 'Aflossing')], '2025-03-01', '2025-03-31'); assert.strictEqual(await p.evaluate(() => ing.partijen.filter(q => /Creditcard/.test(q.naam)).length), 1);
  });
  const ZONDER = structuredClone(BUDGET); ZONDER.secties[2].groepen[0].posten.pop();
  const opties = p => p.locator('dialog select').first().locator('option', { hasText: 'Vakantie' }).allTextContents();
  await test('Vakantie staat altijd bij de creditcard; de post ontstaat pas bij bewaren', async () => {
    const p = await leeg(); await json(p, ZONDER); await laad(p, RIJEN, '2025-01-01', '2025-02-28'); await hulp(p);
    const namen = () => p.evaluate(() => alleGroepen().flatMap(g => g.groep.posten.map(q => q.naam)).join());
    await p.click('text=Creditcard, nog verdelen'); await p.locator('[data-aflossing="2025-01-28"] button').click(); assert.deepStrictEqual(await opties(p), ['Vakantie']);
    const r = p.locator('.deel').first(); await r.locator('select').selectOption({ label: 'Vakantie' }); await r.locator('input').fill('400'); assert.strictEqual(await namen(), 'Voorbeeldbaan,Kleding');
    await p.evaluate(() => { window.echt = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === SLEUTEL_ING) throw new Error('vol'); window.echt.call(this, k, v); }; }); await p.click('text=Bewaren'); assert.match(await T(p), /Bewaren is niet gelukt/); assert.strictEqual(await namen(), 'Voorbeeldbaan,Kleding');
    await p.evaluate(() => { Storage.prototype.setItem = window.echt; }); await p.click('dialog .rijknop .hoofd'); await p.waitForSelector('[data-aflossing]'); assert.strictEqual(await namen(), 'Voorbeeldbaan,Kleding,Vakantie'); assert.strictEqual(await gem(p, 'Vakantie'), 20000);
    await p.locator('[data-aflossing="2025-02-27"] button').click(); await p.click('text=Aankopen invoeren'); await p.click('dialog >> text=+ Aankoop'); assert.deepStrictEqual(await opties(p), ['Vakantie (Vrije tijd)']); // niet nog een keer
  });
  await test('Vakantie bij een losse aankoop; leeg spaardoel uit 1.5.0 wordt een gewone post', async () => {
    const p = await leeg(); await json(p, ZONDER); await laad(p, RIJEN, '2025-01-01', '2025-02-28'); await hulp(p);
    await p.click('text=Creditcard, nog verdelen'); await p.locator('[data-aflossing="2025-02-27"] button').click(); await p.click('text=Aankopen invoeren'); await p.click('dialog >> text=+ Aankoop'); await p.fill('#datum', '2025-02-01'); await p.fill('#naam', 'Verzinhotel'); await p.fill('#bedrag', '80'); await p.selectOption('#post', { label: 'Vakantie' }); await p.click('text=Bewaren'); assert.match(await T(p), /VerzinhotelVakantie/); assert.strictEqual(await gem(p, 'Vakantie'), 4000);
    await p.evaluate(() => { const g = data.flexibel[0], q = g.posten.pop(); data.doelen.posten.push({ ...q, jaar: 0 }); bewaar(); }); await p.reload(); await hulp(p);
    assert.deepStrictEqual(await p.evaluate(() => [data.doelen.posten.length, data.flexibel[0].posten.map(q => q.naam).join(), JSON.parse(localStorage[SLEUTEL]).doelen.posten.length]), [0, 'Kleding,Vakantie', 0]); assert.strictEqual(await gem(p, 'Vakantie'), 4000);
  });
  await test('overzicht: inkomen, uitgaven en over; sparen is geen uitgave en telt niet als inkomen', async () => {
    const p = await vol(); await hulp(p); await laad(p, [...RIJEN, rij('20250125', 'Verzonnen Werkgever BV', 'Bij', '2000,00'), rij('20250225', 'Verzonnen Werkgever BV', 'Bij', '1000,00')], '2025-01-01', '2025-02-28'); await p.evaluate(() => { link('Verzonnen Werkgever BV', 'Voorbeeldbaan'); link('Verzinkledingzaak', 'Kleding'); });
    let t = (await p.textContent('[data-overzicht]')).replace(/\u00a0/g, ' '); // uitgaven: (75 + 640 + 2,50 + 275) / 2; netto sparen: (300 - 500) / 2
    assert.match(t, /Inkomen€ 1\.500,00Uitgaven€ 496,25Over€ 1\.003,75Van spaarrekening gehaald€ 100,00Blijft over na sparen€ 1\.103,75Nog niet compleet: 1 naam telt nog niet mee/);
    await p.evaluate(() => link('Verzincamping', 'Vakantie')); t = (await p.textContent('[data-overzicht]')).replace(/\u00a0/g, ' '); assert.match(t, /Uitgaven€ 626,25Over€ 873,75/); assert.doesNotMatch(t, /Nog niet compleet/);
    await p.click('[data-overzicht] >> text=Bekijk per maand'); t = (await p.textContent('[data-maand="2025-01"]')).replace(/\u00a0/g, ' '); assert.match(t, /Inkomen€ 2\.000,00Uitgaven€ 717,50Over€ 1\.282,50Naar spaarrekening€ 300,00Blijft over na sparen€ 982,50/);
    // Wat overblijft na sparen is precies wat er op de betaalrekening bij kwam, ook met een spaardoel.
    const klopt = () => p.evaluate(() => ['2025-01', '2025-02'].map(m => { const w = werkelijk(); return overzicht(w, d => w.maand(d, m)).rest - ing.tx.filter(x => x.d.startsWith(m)).reduce((s, x) => s + x.c, 0); })); assert.deepStrictEqual(await klopt(), [0, 0]);
    await p.evaluate(() => { sluit(); }); await naarDoel(p); await hulp(p); await p.evaluate(() => { const i = ing.tx.findIndex(x => x.c === 50000); wijzigTx(i, ing.tx[i].h, t => { t.s = id('Vakantie'); }); }); assert.deepStrictEqual(await klopt(), [0, 0]); assert.match(await p.textContent('[data-overzicht]'), /Betaald van spaardoelen/);
  });
  await test('scherm: knoppen 44 px en niets buiten beeld', async () => {
    await Promise.all([320, 390, 800, 1180].map(async (width, n) => {
      const p = await vol({ viewport: { width, height: 900 }, colorScheme: n % 2 ? 'light' : 'dark' }); await hulp(p); await p.evaluate(() => link('Verzincamping', 'Vakantie')); await naarDoel(p); await hulp(p);
      await p.evaluate(() => { const z = (d, f) => { const i = ing.tx.findIndex(x => x.d === d); wijzigTx(i, ing.tx[i].h, f); }; z('2025-01-28', t => { t.v = [[id('Vakantie'), 40000], [id('Kleding'), 12000]]; }); z('2025-02-27', t => { t.a = [{ d: '2025-01-06', n: 'Verzinjas', c: 7500, p: id('Kleding') }]; }); verbergToast(); });
      const kijk = async waar => { assert.deepStrictEqual(await p.evaluate(() => { const d = document.querySelector('dialog'); return { breed: document.documentElement.scrollWidth - innerWidth, dialoog: d.open ? d.scrollWidth - d.clientWidth : 0, klein: [...document.querySelectorAll('button,select,input:not([type=checkbox])')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43.9).map(b => b.textContent) }; }), { breed: 0, dialoog: 0, klein: [] }, waar + width); if (process.env.FOTO && (width === 390 || width === 1180)) await p.screenshot({ path: `${process.env.FOTO}/cc-${width}-${waar}.png`, fullPage: waar === 'werkelijk' }); };
      const dicht = () => p.evaluate(() => sluit());
      await kijk('werkelijk'); for (const [w, f] of [['kaart', () => creditcardVenster()], ['verdelen', () => { const i = ing.tx.findIndex(x => x.v); aflossingVenster(i, ing.tx[i].h); }], ['aankopen', () => { const i = ing.tx.findIndex(x => x.a); aflossingVenster(i, ing.tx[i].h); }], ['aankoop', () => { const i = ing.tx.findIndex(x => x.a); aankoopVenster(i, ing.tx[i].h, 0); }], ['doel', () => spaardoelVenster(id('Vakantie'))], ['opname', () => opnameVenster()], ['sparen', () => sparenVenster()], ['overzicht', () => overzichtVenster()], ['post', () => postVenster('~doelen', id('Vakantie'))]]) { await p.evaluate(f); await p.waitForTimeout(60); assert.ok((await T(p)).length > 30, 'leeg venster: ' + w); await kijk(w); await p.evaluate(() => { sluit(); menuVenster(); }); await p.waitForTimeout(30); assert.match(await T(p), /^Menu/); await dicht(); }
      await p.click('#tabB'); await kijk('begroting');
    }));
  });
  await test('geen scriptfouten en geen extern verkeer', async () => assert.deepStrictEqual(fouten, []));
  await browser.close(); server.closeAllConnections(); server.close();
  console.log(`\n${ok} goed, ${mis} fout`); process.exitCode = mis ? 1 : 0;
})();
