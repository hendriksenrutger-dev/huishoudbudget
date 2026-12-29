// Test de voorstellen bij het indelen. Alles is verzonnen en bestaat alleen in het geheugen: zet nooit een CSV in deze repo.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert');
const MAP = path.join(__dirname, '..');
const kop = ['Datum', 'Naam / Omschrijving', 'Rekening', 'Tegenrekening', 'Code', 'Af Bij', 'Bedrag (EUR)', 'Mutatiesoort', 'Mededelingen'];
const rijen = []; const zet = (m, dag, naam, ab, bedrag, tegen = '') => rijen.push([`2025${String(m).padStart(2, '0')}${String(dag).padStart(2, '0')}`, naam, 'NL00TEST0000000001', tegen, 'XX', ab, bedrag, 'Verzonnen', '']);
for (let m = 1; m <= 4; m++) {
  zet(m, 1, 'Verzonnen Werkgever BV', 'Bij', m === 4 ? '3000,00' : '2050,00', 'NL00TEST0000000050'); zet(m, 2, 'Verzonnen Baas BV', 'Bij', '1480,00', 'NL00TEST0000000051');
  zet(m, 3, 'Fantasielease Nergens BV', 'Af', '333,00', 'NL00TEST0000000052'); zet(m, 4, 'Verzin Energie NV', 'Af', '140,00', 'NL00TEST0000000053'); zet(m, 5, 'Verzonnen Verhuurder', 'Af', '901,00', 'NL00TEST0000000054');
  zet(m, 6, 'Buurt Supermarkt', 'Af', '80,00'); zet(m, 7, 'Verzonnen Kennis', 'Af', '250,00', 'NL00TEST0000000055');
}
for (let i = 0; i < 40; i++) zet(1 + i % 4, 8 + i % 18, 'Winkeltje ' + String.fromCharCode(65 + i % 26) + (i > 25 ? 'x' : ''), 'Af', '7,50');
zet(2, 9, 'Verzin Spaarpot', 'Bij', '100,00'); zet(3, 9, 'Dienst Toeslagen', 'Bij', '90,00');
const csv = [kop, ...rijen].map(r => r.map(c => `"${c}"`).join(';')).join('\n'), post = (naam, bedrag) => ({ naam, bedrag });
const BUDGET = { versie: 1, secties: [{ type: 'inkomen', groepen: [{ naam: 'Loon', posten: [post('Salaris 1', 2000), post('Salaris 2', 1500), post('Teruggaaf', 50)] }] },
  { type: 'vast', groepen: [{ naam: 'Wonen', posten: [post('Woonkosten', 900), post('Energie', 150)] }, { naam: 'Vervoer', posten: [post('Fantasielease', 330)] }] }, { type: 'flexibel', groepen: [{ naam: 'Dagelijks', posten: [post('Boodschappen', 300), post('Overig', 100)] }] }] };
let ok = 0, mis = 0;
(async () => {
  const browser = await chromium.launch(), fouten = [];
  const vol = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', ...o }); c.setDefaultTimeout(5000); c.on('weberror', e => fouten.push(e.error().stack));
    await c.route('**/*', r => { const f = new URL(r.request().url()).pathname.slice(1) || 'index.html'; fs.existsSync(path.join(MAP, f)) ? r.fulfill({ body: fs.readFileSync(path.join(MAP, f)), contentType: f.endsWith('html') ? 'text/html' : undefined }) : r.fulfill({ status: 404 }); });
    const p = await c.newPage(); await p.goto('http://localhost/'); await p.evaluate(j => { data = controleer(j); bewaar(); teken(); }, JSON.stringify(BUDGET));
    await p.click('#menu'); await p.click('dialog >> text=ING-bestand importeren'); await p.setInputFiles('#csv', { name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await p.fill('#van', '2025-01-01'); await p.fill('#tot', '2025-04-30'); await p.locator('dialog .rijknop .hoofd').click(); await p.waitForSelector('dialog', { state: 'hidden' }); return p;
  };
  const kaart = async (p, sel) => (await p.textContent(sel)).replace(/\u00a0/g, ' ');
  const raad = p => p.evaluate(() => Object.fromEntries([...voorstellen(werkelijk()).values()].map(v => [ing.partijen.find(q => q.id === v.id).naam, naamVan(v.post)])));
  const test = async (naam, f) => { try { await f(); ok++; console.log('goed  ' + naam); } catch (e) { mis++; console.log('FOUT  ' + naam + '\n      ' + e.message.split('\n').slice(0, 14).join('\n      ')); } };

  await test('direct na import: geen misleidende nullen, wel uitleg', async () => {
    const p = await vol(), t = await kaart(p, '#werkelijk'); assert.match(t, /Nog indelen: 49 namen/); assert.match(t, /ingelezen: 70 transacties/); assert.match(t, /voorstel/); assert.match(t, /InkomenGemiddeld per maand–Loon–/); assert.doesNotMatch(t, /Begroot|Verschil/); assert.doesNotMatch(await p.evaluate(() => { const q = alleGroepen()[0].groep.posten[0]; doelVenster(q.id, q.naam); return venster.textContent; }), /Begroot|Verschil/);
  });
  await test('voorstellen op naam, bekende soort en bedrag; twijfel krijgt geen voorstel', async () => {
    const p = await vol(); assert.deepStrictEqual(await raad(p), { 'Verzonnen Werkgever BV': 'Salaris 1', 'Verzonnen Baas BV': 'Salaris 2', 'Fantasielease Nergens BV': 'Fantasielease', 'Verzin Energie NV': 'Energie', 'Verzonnen Verhuurder': 'Woonkosten', 'Buurt Supermarkt': 'Boodschappen', 'Dienst Toeslagen': 'Teruggaaf' });
  });
  await test('uitvinken, alles overnemen, kleine uitgaven in één keer en ongedaan maken', async () => {
    const p = await vol(); await p.click('#werkelijk >> text="Indelen"'); await p.click('[data-voorstel="Boodschappen"] summary'); await p.uncheck('[data-voorstel="Boodschappen"] input'); await p.click('text=Alles overnemen (6)');
    assert.match(await kaart(p, 'dialog'), /6 namen ingedeeld/); assert.strictEqual(await p.locator('[data-voorstel]').count(), 0); assert.ok(await p.locator('[data-partij="Buurt Supermarkt"]').count());
    const k = p.locator('[data-klein]'); assert.ok(await k.locator('button').isDisabled()); await k.locator('select').nth(1).selectOption({ label: 'Dagelijks: Overig' }); assert.match(await k.textContent(), /Samen €\s75,00 per maand/); await k.locator('text=40 namen koppelen').click();
    assert.deepStrictEqual(await p.evaluate(() => { const w = werkelijk(), g = n => w.gem(alleGroepen().flatMap(x => x.groep.posten).find(x => x.naam === n).id); return [w.indelen.map(i => i.partij.naam).sort(), g('Overig'), g('Salaris 2'), g('Woonkosten')]; }), [['Buurt Supermarkt', 'Verzin Spaarpot', 'Verzonnen Kennis'], 7500, 148000, 90100]);
    await p.click('dialog >> text=Ongedaan maken'); assert.strictEqual(await p.evaluate(() => werkelijk().indelen.length), 43); await p.reload(); assert.strictEqual(await p.evaluate(() => werkelijk().indelen.length), 43);
  });
  await test('leert van je eigen keuze bij namen die hetzelfde beginnen', async () => {
    const p = await vol(); const r = await p.evaluate(() => { const b = structuredClone(ing); b.partijen.push({ id: 'a1', naam: 'Verzin Bloemen Oost', sleutel: '|a1', doel: alleGroepen().flatMap(x => x.groep.posten).find(x => x.naam === 'Overig').id, twijfel: false }, { id: 'a2', naam: 'Verzin Bloemen West', sleutel: '|a2', doel: null, twijfel: false }); b.tx.push({ d: '2025-04-02', c: -1500, p: 'a2', r: b.tx[0].r, h: 'zz' }); bewaarIng(b); return naamVan(voorstellen(werkelijk()).get('a2').post); }); assert.strictEqual(r, 'Overig');
  });
  await test('lijst met bekende namen herkent winkels en geen gewone namen', async () => {
    const p = await vol(), k = n => p.evaluate(n => SOORTEN.findIndex(([w]) => w.test(plat(n))), n);
    const past = (n, post) => p.evaluate(([n, q]) => { const s = SOORTEN.find(([w]) => w.test(plat(n))); return !!s && s[1].test(q); }, [n, post]);
    for (const [n, q] of [['JUMBO Nergenshuizen', 'boodschappen'], ['Verzin Energie NV', 'energie'], ['Albert Heijn 1234', 'boodschappen'], ['CZ Groep Zorgverzekeraar', 'zorgverzekering'], ['Voogd en Voogd', 'autoverzekering'], ['Ayvens Nederland BV', 'leaseauto'], ['Leaseplan', 'auto'], ['Ziggo Services BV', 'internet'], ['Bol.com', 'winkels']]) assert.ok(await past(n, q), n); for (const n of ['Dirk Verzonnen', 'J. Bakkers', 'J. Bakker', 'J. Burgers', 'M. de Voogd', 'Autorijschool Verzin', 'Plusminus', 'Verzonnen Shellfish', 'Essentie']) assert.strictEqual(await k(n), -1, n);
  });
  await test('korte postnaam en één flexibele post werken ook', async () => {
    const p = await vol(); assert.deepStrictEqual(await p.evaluate(() => { data = controleer(JSON.stringify({ versie: 1, secties: [{ type: 'vast', groepen: [{ naam: 'Zorg', posten: [{ naam: 'QZ', bedrag: 1 }] }] }, { type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [{ naam: 'Alles', bedrag: 500 }] }] }] }));
      const b = structuredClone(ing); b.partijen.push({ id: 'a1', naam: 'QZ Groep', sleutel: '|a1', doel: null, twijfel: false }); b.tx.push({ d: '2025-04-02', c: -1500, p: 'a1', r: b.tx[0].r, h: 'zz' }); ing = b;
      const v = voorstellen(werkelijk()), n = x => naamVan(v.get(ing.partijen.find(q => q.naam === x).id)?.post); return [n('QZ Groep'), n('Buurt Supermarkt')]; }), ['QZ', 'Alles']);
  });
  // Verzonnen: een bank waar ook de hypotheek loopt, en een familielid dat huur betaalt en tikkies stuurt.
  const B2 = { versie: 1, secties: [{ type: 'inkomen', groepen: [{ naam: 'Loon', posten: [post('Fien huur', 200)] }] }, { type: 'vast', groepen: [{ naam: 'Wonen', posten: [post('Hypotheek', 900), post('Fantasiebank', 5), post('Huur', 50)] }] }] };
  const r2 = (d, n, ab, b, med = '', tegen = 'NL00TEST0000000060') => [d, n, 'NL00TEST0000000001', tegen, 'XX', ab, b, 'Verzonnen', med];
  const CSV2 = [kop, r2('20250103', 'Fantasiebank NV', 'Af', '900,00', 'Hypotheek 12 termijn januari'), r2('20250104', 'Fantasiebank NV', 'Af', '5,00', 'Kosten pakket'), r2('20250105', 'Fien Verzonnen', 'Bij', '200,00', 'huur januari'), r2('20250106', 'Fien Verzonnen', 'Bij', '12,00', 'pizza'),
    r2('20250107', 'Tikkie Fien Verzonnen', 'Bij', '9,00', 'Tikkie huur fiets'), r2('20250108', 'Tikkie Fien Verzonnen', 'Bij', '8,00', 'etentje'), r2('20250109', 'Verzonnen Beheer', 'Af', '50,00', 'Huur berging')].map(r => r.map(c => `"${c}"`).join(';')).join('\n');
  const laad2 = async p => { await p.click('#menu'); await p.click('dialog >> text=ING-bestand importeren'); await p.setInputFiles('#csv', { name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV2) }); await p.fill('#van', '2025-01-01'); await p.fill('#tot', '2025-01-31'); await p.locator('dialog .rijknop .hoofd').click(); await p.waitForSelector('dialog', { state: 'hidden' }); };
  const nieuw2 = async () => { const p = await vol(); await p.evaluate(j => { data = controleer(j); bewaar(); bewaarIng({ ...structuredClone(ing), partijen: [], tx: [], periodes: [], keuzes: {} }); }, JSON.stringify(B2)); return p; };
  const APART2 = { 'Fantasiebank NV, hypotheek': 'Hypotheek', 'Fantasiebank NV': 'Fantasiebank', 'Fien Verzonnen, huur': 'Fien huur', 'Verzonnen Beheer, huur': 'Huur' };
  await test('hypotheek en huur staan apart; een tikkie of andere betaling van dezelfde persoon is geen huur', async () => {
    const p = await nieuw2(); await laad2(p); assert.deepStrictEqual(await raad(p), APART2);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.ok(!/termijn|pizza|berging/.test(b)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
  });
  await test('eerder verkeerd gekoppeld: opnieuw importeren zet hypotheek en huur apart, zonder dubbele', async () => {
    const p = await nieuw2(); await laad2(p); await p.evaluate(() => { const b = structuredClone(ing), id = n => alleGroepen().flatMap(g => g.groep.posten).find(q => q.naam === n).id; // zoals versie 1.4.0 het bewaarde
      for (const q of b.partijen.filter(q => q.tip || !q.sleutel.startsWith('|'))) { const n = q.sleutel.split('|')[1]; let o = b.partijen.find(z => z.sleutel === '|' + n); if (!o) { q.sleutel = '|' + n; q.naam = q.naam.split(',')[0]; delete q.tip; o = q; } else { for (const x of b.tx) if (x.p === q.id) x.p = o.id; b.partijen.splice(b.partijen.indexOf(q), 1); } }
      for (const q of b.partijen) q.doel = /bank/.test(q.sleutel) ? id('Fantasiebank') : /fien/.test(q.sleutel) ? id('Fien huur') : id('Huur'); bewaarIng(b); });
    const stand = () => p.evaluate(() => { const w = werkelijk(), g = n => w.gem(alleGroepen().flatMap(x => x.groep.posten).find(x => x.naam === n).id); return [ing.tx.length, g('Fantasiebank'), g('Fien huur'), g('Huur'), w.indelen.map(i => i.partij.naam).join()]; });
    assert.deepStrictEqual(await stand(), [7, 90500, 22900, 5000, '']); await laad2(p); assert.match(await p.textContent('body'), /3 eerdere betalingen staan nu apart/);
    assert.deepStrictEqual(await stand(), [7, 500, 22900, 5000, 'Fantasiebank NV, hypotheek']); assert.deepStrictEqual(await raad(p), { 'Fantasiebank NV, hypotheek': 'Hypotheek' });
  });
  await test('hypotheken in de naam van de bank en een tankstation met energie in de naam', async () => {
    const p = await nieuw2(), kies = (posten, namen) => p.evaluate(([j, namen]) => { data = controleer(j); const b = structuredClone(ing); b.partijen = namen.map((n, i) => ({ id: 'p' + i, naam: n, sleutel: '|' + plat(n), doel: null, twijfel: false })); b.tx = namen.map((n, i) => ({ d: '2025-01-05', c: -4000, p: 'p' + i, r: 'r', h: 'h' + i })); ing = b; const v = voorstellen(werkelijk()); return namen.map((n, i) => v.has('p' + i) ? naamVan(v.get('p' + i).post) : ''); }, [JSON.stringify({ versie: 1, secties: [{ type: 'vast', groepen: posten }] }), namen]);
    const N = ['Fantasiebank N.V. hypotheken incasso', 'Fantasiebank N.V. hypothekenincasso', 'Kosten Fantasiebank', 'Tankstation Verzin Energie Serv', 'Verzin Energie B.V.'], g = (naam, ...n) => ({ naam, posten: n.map(x => post(x, 40)) });
    assert.deepStrictEqual(await kies([g('Wonen', 'Hypotheek', 'Energie'), g('Overig', 'Fantasiebank'), g('Auto', 'Fantasielease', 'Tanken')], N), ['Hypotheek', 'Hypotheek', 'Fantasiebank', 'Tanken', 'Energie']);
    // Zonder passende post liever geen voorstel dan een verkeerd voorstel.
    assert.deepStrictEqual(await kies([g('Wonen', 'Energie'), g('Overig', 'Fantasiebank'), g('Auto', 'Fantasielease')], N), ['', '', 'Fantasiebank', '', 'Energie']);
  });
  await test('elke soort heeft een post die de app daarna ook zelf herkent', async () => {
    const p = await vol(); assert.deepStrictEqual(await p.evaluate(() => [...SOORTEN, ...BIJ].filter(s => { const [t, n] = (s[4] || '').split('|'); return !n || !data[t] || !s[1].test(plat(n)); }).map(s => String(s[0]))), []);
  });
  const zetNamen = (p, begroting, namen) => p.evaluate(([j, namen]) => { data = controleer(j); bewaar(); const b = structuredClone(ing); b.partijen = namen.map((n, i) => ({ id: 'p' + i, naam: n, sleutel: '|' + plat(n), doel: null, twijfel: false })); b.tx = namen.map((n, i) => ({ d: '2025-01-05', c: -4000, p: 'p' + i, r: 'r', h: 'h' + i })); bewaarIng(b); weergave = 'werkelijk'; teken(); }, [JSON.stringify(begroting), namen]);
  const MB = { versie: 1, secties: [{ type: 'vast', groepen: [{ naam: 'Auto en meer', posten: [post('Fantasielease', 300)] }] }, { type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [post('Boodschappen', 300), post('Overig', 100)] }] }] };
  const MN = ['Tankstation Verzin', 'Verzin Kleding', 'Kleding Nergens', 'Fantasiebank hypotheken', 'Camping Verzin', 'Onbekend Iets'];
  await test('ontbrekende posten: tonen, één maken met uitvinken, ongedaan maken', async () => {
    const p = await vol(); await zetNamen(p, MB, MN); await p.click('#werkelijk >> text="Indelen"');
    const t = await kaart(p, 'dialog'); assert.match(t, /Posten die je nog mist/); assert.match(t, /Komt bij: Vaste lasten, Auto en meer/); assert.match(t, /Komt bij: Vaste lasten, Wonen \(nieuwe groep\)/); assert.match(t, /Komt bij: Flexibele lasten, Flexibel/); assert.match(t, /Vakantie1 naam, € 40,00 per maandKomt bij: Flexibele lasten, Flexibel/); assert.doesNotMatch(t, /paargeld betaald/);
    const voor = await p.evaluate(() => [localStorage['huishoudbudget-gegevens'], localStorage['huishoudbudget-ing']]);
    const k = p.locator('[data-mist="Kleding"]'); await k.locator('summary').click(); await k.locator('label', { hasText: 'Nergens' }).locator('input').uncheck(); await k.locator('text=Post maken').click();
    assert.match(await kaart(p, 'dialog'), /1 post gemaakt en 1 naam ingedeeld/); assert.strictEqual(await p.locator('[data-mist="Kleding"]').count(), 0); assert.strictEqual(await p.evaluate(() => naamVan(ing.partijen[1].doel) + '|' + ing.partijen[2].doel + '|' + data.flexibel[0].posten.map(q => q.naam)), 'Kleding|null|Boodschappen,Overig,Kleding');
    await p.click('dialog >> text=Ongedaan maken'); assert.deepStrictEqual(await p.evaluate(() => [localStorage['huishoudbudget-gegevens'], localStorage['huishoudbudget-ing']]), voor);
  });
  await test('alle ontbrekende posten in één keer; begroting blijft gelijk en back-up werkt', async () => {
    const p = await vol(); await zetNamen(p, MB, MN); const over = () => p.evaluate(() => totalen(data)), voor = await over(); await p.click('#werkelijk >> text="Indelen"'); await p.click('text=Alle 4 posten maken');
    assert.match(await kaart(p, 'dialog'), /4 posten gemaakt en 5 namen ingedeeld/); assert.deepStrictEqual(await over(), voor); await p.reload();
    assert.deepStrictEqual(await p.evaluate(() => ing.partijen.map(q => q.doel ? naamVan(q.doel) : '')), ['Tanken', 'Kleding', 'Kleding', 'Hypotheek', 'Vakantie', '']);
    assert.deepStrictEqual(await p.evaluate(() => [data.doelen.posten.length, document.querySelectorAll('[data-type=doelen]').length]), [0, 0]);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
  });
  await test('lukt bewaren niet, dan verandert er niets', async () => {
    const p = await vol(); await zetNamen(p, MB, MN); const r = await p.evaluate(() => { const a = JSON.stringify([data, ing]), echt = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === SLEUTEL_ING) throw new Error('vol'); echt.call(this, k, v); }; maakPosten([...voorstellen(werkelijk()).mist]); Storage.prototype.setItem = echt; return a === JSON.stringify([data, ing]) && localStorage[SLEUTEL] === JSON.stringify(data); }); assert.ok(r);
  });
  // Verzonnen: Boodschappen is de enige flexibele post en is door een oudere versie een vergaarbak geworden.
  const BB = { versie: 1, secties: [{ type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [post('Boodschappen', 300)] }] }] };
  const BN = ['Buurt Supermarkt', 'Restaurant Verzin', 'Pizzeria Nergens', 'Verzin Fashion', 'Camping Verzin', 'Winkeltje Q', 'Tikkie Restaurant', 'Fantasiebank hypotheken'];
  const waarIs = p => p.evaluate(() => Object.fromEntries(ing.partijen.map(q => [q.naam, q.doel ? naamVan(q.doel) : ''])));
  const vergaar = async (o) => { const p = await vol(o); await zetNamen(p, BB, BN); await p.evaluate(() => { const b = structuredClone(ing); for (const q of b.partijen) q.doel = data.flexibel[0].posten[0].id; bewaarIng(b); }); return p; };
  await test('Boodschappen als enige flexibele post krijgt alleen boodschappen', async () => {
    const p = await vol(); await zetNamen(p, BB, BN); assert.deepStrictEqual(await raad(p), { 'Buurt Supermarkt': 'Boodschappen' });
    assert.deepStrictEqual(await p.evaluate(() => [...voorstellen(werkelijk()).mist.keys()].map(k => k.split('|')[1])), ['Uit eten', 'Kleding', 'Vakantie', 'Hypotheek']);
  });
  await test('verkeerd ingedeelde namen worden gevonden en verplaatst; uitgevinkt blijft staan en komt niet terug', async () => {
    const p = await vergaar(), voor = await waarIs(p); assert.match(await kaart(p, '#werkelijk'), /Mogelijk verkeerd ingedeeld: 5 namen/); await p.click('#werkelijk >> text="Bekijken"');
    await p.locator('[data-anders="Uit eten"]').evaluate(d => { d.open = true; }); await p.getByLabel('Post voor Pizzeria Nergens').selectOption({ label: 'Zo laten: Boodschappen' }); await p.click('text=Alles bewaren');
    assert.match(await kaart(p, 'dialog'), /4 posten gemaakt en 4 namen ingedeeld.*Alles staat goed/); await p.reload();
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Restaurant Verzin': 'Uit eten', 'Verzin Fashion': 'Kleding', 'Camping Verzin': 'Vakantie', 'Fantasiebank hypotheken': 'Hypotheek' }); assert.strictEqual(await p.evaluate(() => andersIngedeeld(werkelijk()).length), 0);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
  });
  await test('energie van de ANWB is Energie; per naam is een andere of nieuwe post te kiezen', async () => {
    const AB = { versie: 1, secties: [{ type: 'vast', groepen: [{ naam: 'Lasten', posten: [post('Energie', 100), post('Onderhoud auto', 20)] }] }, { type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [post('Boodschappen', 300)] }] }] };
    const p = await vol(); await zetNamen(p, AB, ['ANWB Energie B.V.', 'ANWB B.V.', 'ANWB B.V. - Parkeren', 'Restaurant Verzin']); assert.strictEqual((await raad(p))['ANWB Energie B.V.'], 'Energie');
    const zet = naam => p.evaluate(naam => { const b = structuredClone(ing), v = n => alleGroepen().flatMap(g => g.groep.posten).find(q => q.naam === n).id; for (const q of b.partijen) q.doel = v(q.naam.includes('Energie') ? naam : 'Boodschappen'); bewaarIng(b); }, naam);
    const fout = () => p.evaluate(() => andersIngedeeld(werkelijk()).map(a => a.naam + '>' + naarNaam(a.naar)).sort());
    await zet('Onderhoud auto'); assert.ok((await fout()).includes('ANWB Energie B.V.>Energie'));
    await zet('Energie'); assert.deepStrictEqual(await fout(), ['ANWB B.V. - Parkeren>Parkeren', 'ANWB B.V.>Onderhoud auto', 'Restaurant Verzin>Uit eten']);
    await p.evaluate(() => { andersVenster(); document.querySelectorAll('[data-anders]').forEach(d => { d.open = true; }); }); const kies = (n, label) => p.getByLabel('Post voor ' + n, { exact: true }).selectOption({ label });
    await kies('ANWB B.V.', 'Lasten: Energie'); await kies('Restaurant Verzin', 'Nieuw: Vakantie'); await p.click('text=Alles bewaren');
    assert.deepStrictEqual(await waarIs(p), { 'ANWB Energie B.V.': 'Energie', 'ANWB B.V.': 'Energie', 'ANWB B.V. - Parkeren': 'Parkeren', 'Restaurant Verzin': 'Vakantie' });
    assert.deepStrictEqual(await fout(), []); // een eigen keuze komt niet terug
  });
  await test('zelf meer namen tegelijk verplaatsen vanuit een post, ook naar een nieuwe post, en ongedaan maken', async () => {
    const p = await vergaar(), voor = await waarIs(p); await p.evaluate(() => { const q = data.flexibel[0].posten[0]; doelVenster(q.id, q.naam); });
    const k = p.locator('[data-namen]'); assert.ok(await k.locator('.hoofd').isDisabled()); await k.locator('label', { hasText: 'Winkeltje Q' }).locator('input').check(); await k.locator('label', { hasText: 'Restaurant Verzin' }).locator('input').check(); await k.locator('select').selectOption({ label: 'Nieuw: Uit eten' }); await k.locator('text=2 namen verplaatsen').click();
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Winkeltje Q': 'Uit eten', 'Restaurant Verzin': 'Uit eten' }); await p.click('dialog >> text=Ongedaan maken'); assert.deepStrictEqual(await waarIs(p), voor); assert.strictEqual(await p.evaluate(() => data.flexibel[0].posten.length), 1);
  });
  await test('scherm: 44 px en niets buiten beeld', async () => {
    await Promise.all([320, 390, 1180].map(async (width, n) => {
      const p = await vol({ viewport: { width, height: 844 }, colorScheme: n % 2 ? 'light' : 'dark' }); const foto = f => process.env.FOTO && p.screenshot({ path: `${process.env.FOTO}/v-${width}-${f}.png` });
      const kijk = async () => assert.deepStrictEqual(await p.evaluate(() => { const d = document.querySelector('dialog'); return [document.documentElement.scrollWidth - innerWidth, d.open ? d.scrollWidth - d.clientWidth : 0, [...document.querySelectorAll('button,select,summary,.vink')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43.9).map(b => b.textContent)]; }), [0, 0, []]);
      await kijk(); await foto('werkelijk'); await p.click('#werkelijk >> text="Indelen"'); await p.click('[data-voorstel="Boodschappen"] summary'); await kijk(); await foto('indelen'); await p.locator('[data-klein]').scrollIntoViewIfNeeded(); await foto('klein'); await p.click('text=Alles overnemen'); await p.evaluate(() => { sluit(); open.add(data.inkomen[0].id); open.add(data.vast[0].id); open.add(data.flexibel[0].id); teken(); }); await kijk(); await foto('na'); await zetNamen(p, MB, MN); await p.click('#werkelijk >> text="Indelen"'); await p.click('[data-mist="Kleding"] summary'); await kijk(); await foto('mist'); await p.evaluate(() => { sluit(); const b = structuredClone(ing); for (const q of b.partijen) q.doel = data.flexibel[0].posten[0].id; bewaarIng(b); }); await kijk(); await foto('anders0'); await p.evaluate(() => { andersVenster(); document.querySelector('[data-anders]').open = true; }); await kijk(); await foto('anders'); await p.evaluate(() => { const q = data.flexibel[0].posten[0]; doelVenster(q.id, q.naam); document.querySelector('[data-namen]').scrollIntoView(); }); await kijk(); await foto('namen');
    }));
  });
  await test('geen scriptfouten', async () => assert.deepStrictEqual(fouten, []));
  await browser.close(); console.log(`\n${ok} goed, ${mis} fout`); process.exitCode = mis ? 1 : 0;
})();
