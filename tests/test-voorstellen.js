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
    const p = await vol(), t = await kaart(p, '#werkelijk'); assert.match(t, /49 namen nakijken/); assert.match(t, /af telt nog niet mee/); assert.match(t, /Nog niets ingedeeld/); assert.doesNotMatch(await p.textContent('#app'), /Begro/);
  });
  await test('voorstellen op naam, bekende soort en bedrag; twijfel krijgt geen voorstel', async () => {
    const p = await vol(); assert.deepStrictEqual(await raad(p), { 'Verzonnen Werkgever BV': 'Salaris 1', 'Verzonnen Baas BV': 'Salaris 2', 'Fantasielease Nergens BV': 'Fantasielease', 'Verzin Energie NV': 'Energie', 'Verzonnen Verhuurder': 'Woonkosten', 'Buurt Supermarkt': 'Boodschappen', 'Dienst Toeslagen': 'Teruggaaf' });
  });
  await test('nakijken: herkende namen in één keer, daarna één vraag per naam, kleine namen samen, en steeds terug kunnen', async () => {
    const p = await vol(), stand = () => p.evaluate(() => localStorage['huishoudbudget-ing'] + localStorage['huishoudbudget-gegevens']), voor = await stand(), vraag = n => p.waitForSelector(`[data-vraag="${n}"]`);
    await p.click('text=/^Nakijken$/'); assert.match(await kaart(p, 'dialog'), /De app herkent 7 namen/);
    await p.click('[data-voorstel="Boodschappen"] summary'); await p.click('[data-naam="Buurt Supermarkt"]'); await vraag('Buurt Supermarkt'); await p.click('[data-kies=Overig]'); assert.match(await kaart(p, 'dialog'), /De app herkent 6 namen/); // een fout voorstel verbeteren
    await p.click('text=Ja, neem alles over'); await vraag('Verzonnen Kennis'); assert.match(await kaart(p, 'dialog'), /Nog 42 namen.*€ 1.000,00 af in 4 keer/); assert.strictEqual(await p.evaluate(() => werkelijk().indelen.length), 42);
    await p.click('text=Overslaan'); await vraag('Verzin Spaarpot'); await p.click('text=Vorige'); await vraag('Verzonnen Kennis'); await p.click('text=Andere post'); await p.fill('#nieuwepost', 'Klussen'); await p.click('text=Post maken'); await vraag('Verzin Spaarpot');
    assert.strictEqual(await p.evaluate(() => naamVan(ing.partijen.find(q => q.naam === 'Verzonnen Kennis').doel)), 'Klussen'); await p.click('text=Overslaan');
    assert.match(await kaart(p, '[data-klein]'), /40 kleine namen in één keer.*samen € 75,00 per maand/); await p.click('text=Zet ze allemaal bij Overig'); assert.match(await kaart(p, 'dialog'), /Klaar.*1 naam overgeslagen/);
    assert.deepStrictEqual(await p.evaluate(() => { const w = werkelijk(), g = n => w.gem(alleGroepen().flatMap(x => x.groep.posten).find(x => x.naam === n).id); return [w.indelen.map(i => i.partij.naam), g('Overig'), g('Salaris 2'), g('Woonkosten'), g('Klussen')]; }), [['Verzin Spaarpot'], 15500, 148000, 90100, 25000]);
    for (let i = 0; i < 5; i++) await p.click('dialog >> text=Vorige'); assert.strictEqual(await stand().then(x => x.replace(/,"m":1/g, '')), voor.replace(/,"m":1/g, '')); assert.ok(!await p.locator('dialog >> text=Vorige').count());
  });
  await test('eigen naam voor een post die al bestaat maakt geen tweede; sparen en eigen rekening zijn te kiezen', async () => {
    const p = await vol(), id = n => p.evaluate(n => ing.partijen.find(q => q.naam === n).id, n), kies = async n => { const i = await id(n); await p.evaluate(i => kiesNaam(i, sluit), i); await p.click('text=Andere post'); }, bij = n => p.evaluate(n => naamVan(ing.partijen.find(q => q.naam === n).doel), n);
    await kies('Verzonnen Kennis'); await p.fill('#nieuwepost', ' '); await p.click('text=Post maken'); assert.match(await p.textContent('#nieuwepostFout'), /naam/); await p.fill('#nieuwepost', 'boodschappen'); await p.keyboard.press('Enter'); assert.strictEqual(await bij('Verzonnen Kennis'), 'Boodschappen'); assert.strictEqual(await p.evaluate(() => alleGroepen().flatMap(g => g.groep.posten).length), 8);
    await kies('Verzin Spaarpot'); await p.click('[data-kies=Sparen]'); assert.strictEqual(await bij('Verzin Spaarpot'), 'Sparen'); await kies('Verzonnen Kennis'); await p.click('[data-kies="Eigen rekening"]'); assert.strictEqual(await bij('Verzonnen Kennis'), 'Eigen rekening');
  });
  await test('leert van je eigen keuze bij namen die hetzelfde beginnen', async () => {
    const p = await vol(); const r = await p.evaluate(() => { const b = structuredClone(ing); b.partijen.push({ id: 'a1', naam: 'Verzin Bloemen Oost', sleutel: '|a1', doel: alleGroepen().flatMap(x => x.groep.posten).find(x => x.naam === 'Overig').id, twijfel: false }, { id: 'a2', naam: 'Verzin Bloemen West', sleutel: '|a2', doel: null, twijfel: false }); b.tx.push({ d: '2025-04-02', c: -1500, p: 'a2', r: b.tx[0].r, h: 'zz' }); bewaarIng(b); return naamVan(voorstellen(werkelijk()).get('a2').post); }); assert.strictEqual(r, 'Overig');
  });
  await test('lijst met bekende namen herkent winkels en geen gewone namen', async () => {
    const p = await vol(), k = n => p.evaluate(n => SOORTEN.findIndex(([w]) => w.test(plat(n))), n);
    const past = (n, post) => p.evaluate(([n, q]) => { const s = SOORTEN.find(([w]) => w.test(plat(n))); return !!s && s[1].test(q); }, [n, post]);
    for (const [n, q] of [['JUMBO Nergenshuizen', 'boodschappen'], ['Verzin Energie NV', 'energie'], ['Albert Heijn 1234', 'boodschappen'], ['CZ Groep Zorgverzekeraar', 'zorgverzekering'], ['Voogd en Voogd', 'autoverzekering'], ['Ayvens Nederland BV', 'leaseauto'], ['Leaseplan', 'auto'], ['Ziggo Services BV', 'internet'], ['Verzin Bedrijfsfitness BV', 'sport'], ['Sportclub Nergens', 'sport'], ['JD Sports', 'kleding'], ['AH 1234 Nergens', 'boodschappen'], ['PLUS Verzin', 'boodschappen'], ['Slagerij Nergens', 'boodschappen'], ['Bol.com', 'winkels']]) assert.ok(await past(n, q), n); for (const n of ['Dirk Verzonnen', 'J. Bakkers', 'J. Bakker', 'J. Burgers', 'M. de Voogd', 'Autorijschool Verzin', 'Plusminus', 'Verzonnen Shellfish', 'Essentie', 'Transport Verzin', 'Verzin Plus']) assert.strictEqual(await k(n), -1, n);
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
  const zetNamen = (p, begroting, namen) => p.evaluate(([j, namen]) => { data = controleer(j); bewaar(); const b = structuredClone(ing); b.partijen = namen.map((n, i) => ({ id: 'p' + i, naam: n, sleutel: '|' + plat(n), doel: null, twijfel: false })); b.tx = namen.map((n, i) => ({ d: '2025-01-05', c: -4000, p: 'p' + i, r: 'r', h: 'h' + i })); bewaarIng(b); }, [JSON.stringify(begroting), namen]);
  const MB = { versie: 1, secties: [{ type: 'vast', groepen: [{ naam: 'Auto en meer', posten: [post('Fantasielease', 300)] }] }, { type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [post('Boodschappen', 300), post('Overig', 100)] }] }] };
  const MN = ['Tankstation Verzin', 'Verzin Kleding', 'Kleding Nergens', 'Fantasiebank hypotheken', 'Camping Verzin', 'Onbekend Iets'];
  await test('ontbrekende posten maakt de app zelf; bewaarde bedragen blijven gelijk, back-up werkt en Vorige draait alles terug', async () => {
    const p = await vol(); await zetNamen(p, MB, MN); const over = () => p.evaluate(() => alleGroepen().flatMap(g => g.groep.posten).reduce((n, q) => n + q.centen, 0)), voor = await over(), opslag = () => p.evaluate(() => [localStorage[SLEUTEL], localStorage[SLEUTEL_ING]]), oud = await opslag();
    await p.click('text=/^Nakijken$/'); assert.match(await kaart(p, '[data-voorstel=Kleding]'), /2 namen, samen € 80,00 per maand, nieuwe post/); await p.click('text=Ja, neem alles over'); await p.waitForSelector('[data-vraag="Onbekend Iets"]');
    assert.strictEqual(await over(), voor); assert.deepStrictEqual(await p.evaluate(() => ing.partijen.map(q => q.doel ? naamVan(q.doel) : '')), ['Tanken', 'Kleding', 'Kleding', 'Hypotheek', 'Vakantie', '']); assert.strictEqual(await p.evaluate(() => data.doelen.posten.length), 0);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
    await p.click('dialog >> text=Vorige'); assert.deepStrictEqual(await opslag(), oud);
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
  await test('verkeerd ingedeelde namen worden gevonden en verplaatst; wat ik zo laat komt niet terug', async () => {
    const p = await vergaar(), voor = await waarIs(p); assert.match(await kaart(p, '#werkelijk'), /7 namen nakijken.*bij Boodschappen die geen supermarkt lijken/); await p.click('text=/^Nakijken$/');
    await p.click('[data-voorstel="Uit eten"] summary'); assert.match(await kaart(p, '[data-naam="Pizzeria Nergens"]'), /nu bij Boodschappen/); await p.click('[data-naam="Pizzeria Nergens"]'); assert.match(await kaart(p, '[data-kies=Boodschappen]'), /staat nu hier/); await p.click('[data-kies=Boodschappen]');
    await p.click('text=Ja, neem alles over'); for (const n of ['Tikkie Restaurant', 'Winkeltje Q']) { await p.waitForSelector(`[data-vraag="${n}"]`).catch(() => {}); await p.click('[data-kies=Boodschappen]'); } assert.match(await kaart(p, 'dialog'), /Alles is ingedeeld/); await p.reload();
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Restaurant Verzin': 'Uit eten', 'Verzin Fashion': 'Kleding', 'Camping Verzin': 'Vakantie', 'Fantasiebank hypotheken': 'Hypotheek' }); assert.strictEqual(await p.evaluate(() => nakijkLijst(werkelijk()).length), 0);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
  });
  await test('energie van de ANWB is Energie; per naam is een andere of nieuwe post te kiezen', async () => {
    const AB = { versie: 1, secties: [{ type: 'vast', groepen: [{ naam: 'Lasten', posten: [post('Energie', 100), post('Onderhoud auto', 20)] }] }, { type: 'flexibel', groepen: [{ naam: 'Flexibel', posten: [post('Boodschappen', 300)] }] }] };
    const p = await vol(); await zetNamen(p, AB, ['ANWB Energie B.V.', 'ANWB B.V.', 'ANWB B.V. - Parkeren', 'Restaurant Verzin']); assert.strictEqual((await raad(p))['ANWB Energie B.V.'], 'Energie');
    const zet = naam => p.evaluate(naam => { const b = structuredClone(ing), v = n => alleGroepen().flatMap(g => g.groep.posten).find(q => q.naam === n).id; for (const q of b.partijen) q.doel = v(q.naam.includes('Energie') ? naam : 'Boodschappen'); bewaarIng(b); }, naam);
    const fout = () => p.evaluate(() => andersIngedeeld(werkelijk()).map(a => a.naam + '>' + naarNaam(a.naar)).sort());
    await zet('Onderhoud auto'); assert.ok((await fout()).includes('ANWB Energie B.V.>Energie'));
    await zet('Energie'); assert.deepStrictEqual(await fout(), ['ANWB B.V. - Parkeren>Parkeren', 'ANWB B.V.>Onderhoud auto', 'Restaurant Verzin>Uit eten']);
    await p.click('text=/^Nakijken$/'); const kies = async (n, naar) => { await p.waitForSelector(`[data-vraag="${n}"]`); if (!await p.isVisible(`[data-kies="${naar}"]`)) await p.click('text=Andere post'); await p.locator(`[data-kies="${naar}"]:visible`).first().click(); }; // drie namen: meteen één voor één
    await kies('ANWB B.V.', 'Energie'); await kies('ANWB B.V. - Parkeren', 'Parkeren'); await kies('Restaurant Verzin', 'Vakantie');
    assert.deepStrictEqual(await waarIs(p), { 'ANWB Energie B.V.': 'Energie', 'ANWB B.V.': 'Energie', 'ANWB B.V. - Parkeren': 'Parkeren', 'Restaurant Verzin': 'Vakantie' });
    assert.deepStrictEqual(await fout(), []); // een eigen keuze komt niet terug
  });
  await test('verbeteren vanuit een post: één naam, of meer namen tegelijk, en ongedaan maken', async () => {
    const p = await vergaar(), voor = await waarIs(p); await p.click('[data-lijst=Uitgaven] .rij'); await p.click('[data-naam="Winkeltje Q"]'); await p.click('text=Andere post'); await p.locator('[data-kies=Sport]').last().click();
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Winkeltje Q': 'Sport' }); await p.click('dialog >> text=Ongedaan maken'); assert.deepStrictEqual(await waarIs(p), voor);
    await p.click('text=Meer namen tegelijk verplaatsen'); assert.ok(await p.locator('dialog .hoofd').isDisabled()); for (const n of ['Winkeltje Q', 'Restaurant Verzin']) await p.locator('label', { hasText: new RegExp('^' + n) }).locator('input').check(); await p.locator('dialog select').selectOption({ label: 'Nieuw: Uit eten' }); await p.click('text=2 namen verplaatsen');
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Winkeltje Q': 'Uit eten', 'Restaurant Verzin': 'Uit eten' }); await p.click('dialog >> text=Ongedaan maken'); assert.deepStrictEqual(await waarIs(p), voor); assert.strictEqual(await p.evaluate(() => data.flexibel[0].posten.length), 1);
  });
  await test('Boodschappen opruimen: alleen supermarkten en verszaken blijven, de rest in één keer weg', async () => {
    const N = ['Buurt Supermarkt', 'Ambachtelijke Bakkerij Verzin', 'Verzin Bedrijfsfitness', 'Verzonnen Handel', 'Firma Nergens', 'Stichting Verzin', 'Zaak X', 'Zaak Y'];
    const p = await vol(); await zetNamen(p, BB, N); await p.evaluate(() => { const b = structuredClone(ing); for (const q of b.partijen) q.doel = data.flexibel[0].posten[0].id; bewaarIng(b); }); const voor = await waarIs(p);
    assert.deepStrictEqual(await p.evaluate(() => andersIngedeeld(werkelijk()).map(a => a.naam + '>' + naarNaam(a.naar))), ['Verzin Bedrijfsfitness>Sport']);
    await p.click('text=/^Nakijken$/'); assert.match(await kaart(p, 'dialog'), /Boodschappen opruimen.*5 namen lijken geen supermarkt/); assert.strictEqual(await p.locator('[data-raar] .naamrij').count(), 5);
    await p.click('[data-naam="Zaak X"]'); await p.click('[data-kies=Boodschappen]'); assert.match(await kaart(p, 'dialog'), /4 namen lijken geen/); await p.click('text=Zet deze 4 bij Overig'); await p.waitForSelector('[data-vraag="Verzin Bedrijfsfitness"]'); await p.click('[data-kies=Sport]');
    assert.deepStrictEqual(await waarIs(p), { ...voor, 'Verzin Bedrijfsfitness': 'Sport', 'Verzonnen Handel': 'Overig', 'Firma Nergens': 'Overig', 'Stichting Verzin': 'Overig', 'Zaak Y': 'Overig' }); await p.reload(); assert.strictEqual(await p.evaluate(() => nakijkLijst(werkelijk()).length), 0);
    const q = await vol(); await zetNamen(q, BB, N); await q.evaluate(() => { const b = structuredClone(ing); for (const z of b.partijen) z.doel = data.flexibel[0].posten[0].id; bewaarIng(b); }); await q.click('text=/^Nakijken$/'); await q.click('text=Dit zijn wel boodschappen'); await q.click('dialog >> text=Vorige'); assert.match(await kaart(q, 'dialog'), /5 namen lijken geen/); await q.click('text=Dit zijn wel boodschappen'); assert.strictEqual(await q.evaluate(() => nakijkLijst(werkelijk()).length), 1);
  });
  await test('opgenomen spaargeld: één tik, geen vraag waarvoor', async () => {
    const p = await vol(); await p.evaluate(() => kiesNaam(ing.partijen.find(q => q.naam === 'Verzin Spaarpot').id, sluit)); await p.click('text=Opgenomen spaargeld'); assert.strictEqual(await p.evaluate(() => naamVan(ing.partijen.find(q => q.naam === 'Verzin Spaarpot').doel)), 'Sparen');
    await p.click('text=/^Sparen$/'); const t = await kaart(p, 'dialog'); assert.match(t, /opgenomen€ 100,00/); assert.match(t, /hoeft niet aan te geven/); assert.doesNotMatch(t, /Waarvoor opgenomen|geen doel|Opnames koppelen/);
  });
  await test('zelf kiezen welke uitgaven ik zie, met eigen totaal; Over blijft kloppen', async () => {
    const p = await vol(); await p.click('text=/^Nakijken$/'); await p.click('text=Ja, neem alles over'); await p.click('dialog >> text=Sluiten'); const over = async () => /Over€ [\d.,]+/.exec(await kaart(p, '[data-overzicht]'))[0], voor = await over();
    await p.click('text=Kies welke uitgaven'); await p.click('text=Alles uit'); assert.ok(await p.locator('text=Toon deze').isDisabled()); for (const n of ['Energie', 'Boodschappen']) await p.locator('dialog label', { hasText: n }).locator('input').check(); assert.match(await kaart(p, 'dialog'), /Samen per maand€ 220,00/); await p.click('text=Toon deze');
    const klopt = async () => { assert.strictEqual(await p.locator('[data-lijst=Uitgaven] .rij').count(), 2); assert.match(await kaart(p, '[data-lijst=Uitgaven]'), /Samen, 2 van 4 posten€ 220,00/); assert.match(await kaart(p, '[data-overzicht]'), /Gekozen uitgaven€ 220,00Andere uitgaven€ 1\.234,00/); assert.strictEqual(await over(), voor); };
    await klopt(); await p.reload(); await klopt(); assert.match(await p.evaluate(() => deelTekst()), /Gekozen uitgaven: € 220,00/); await p.click('text=Bekijk per maand'); assert.match(await kaart(p, '[data-maand="2025-01"]'), /Gekozen uitgaven€ 220,00/); await p.click('dialog >> text=Sluiten');
    await p.click('text=Toon alles'); assert.strictEqual(await p.locator('[data-lijst=Uitgaven] .rij').count(), 4); assert.match(await kaart(p, '[data-overzicht]'), /Uitgaven€ 1\.454,00/); assert.strictEqual(await p.evaluate(() => localStorage['huishoudbudget-keuze']), undefined);
  });
  const zetTx = (p, rijen) => p.evaluate(rijen => { data = controleer(JSON.stringify({ versie: 1, secties: [{ type: 'flexibel', groepen: [{ naam: 'Dagelijks', posten: ['Boodschappen', 'Vervoer', 'Vakantie', 'Verzekering'].map(naam => ({ naam, bedrag: 100 })) }] }, { type: 'inkomen', groepen: [{ naam: 'Loon', posten: [{ naam: 'Voorbeeldbaan', bedrag: 100 }] }] }] })); bewaar();
    const b = leegIng(), id = n => n && alleGroepen().flatMap(g => g.groep.posten).find(q => q.naam === n).id; b.periodes = [['r', '2025-01-01', '2025-04-30']];
    for (const [d, naam, c, post] of rijen) { let q = b.partijen.find(q => q.naam === naam); if (!q) b.partijen.push(q = { id: 'p' + (++b.n), naam, sleutel: '|' + plat(naam), doel: id(post) || null, twijfel: false, ok: 1 }); b.tx.push({ d, c, p: q.id, r: 'r', h: 'h' + b.tx.length }); } bewaarIng(b); }, rijen);
  const EEN = [['2025-01-05', 'Fietsenmaker Verzin', -120000, 'Vervoer'], ['2025-01-06', 'Verzin Vervoer', -4000, 'Vervoer'], ['2025-02-06', 'Verzin Verhuizing', -40000, 'Vakantie'], ['2025-02-07', 'Verzin Verhuur B.V. DE NERGENS', -30000, 'Vakantie'], ['2025-02-14', 'Verzin Verhuur B.V.', 30000, 'Vakantie'],
    ['2025-03-01', 'Verzin Verzekeringen', -90000, 'Verzekering'], ['2025-03-02', 'Buurt Supermarkt', -28000, 'Boodschappen'], ['2025-01-10', 'Verzin Termijn', -50000, 'Vakantie'], ['2025-03-10', 'Verzin Termijn', -45000, 'Vakantie']];
  await test('eenmalige uitgave: zelf herkend, telt niet mee in het gemiddelde, wel in zijn maand', async () => {
    const p = await vol(); await zetTx(p, EEN); const gem = () => p.evaluate(() => { const w = werkelijk(); return [lijsten(w).uit.find(x => x.naam === 'Vervoer').c, overzicht(w, w.gem).uitgaven]; }), voor = await gem(); assert.deepStrictEqual(voor, [31000, (120000 + 4000 + 40000 + 90000 + 28000 + 95000) / 4]);
    assert.match(await kaart(p, '[data-groot]'), /2 grote uitgaven lijken eenmalig.*€ 1\.600,00/); await p.click('[data-groot] button'); assert.deepStrictEqual(await p.locator('[data-een]').evaluateAll(l => l.map(e => e.dataset.een)), ['Fietsenmaker Verzin', 'Verzin Verhuizing']);
    assert.strictEqual(await p.locator('text=Allemaal eenmalig').count(), 1); await p.locator('[data-een="Verzin Verhuizing"] input').uncheck(); await p.click('text=Deze 1 eenmalig'); await p.reload();
    assert.deepStrictEqual(await gem(), [1000, voor[1] - 30000]); assert.strictEqual(await p.locator('[data-groot]').count(), 0); assert.match(await kaart(p, '[data-lijst=Eenmalig]'), /Samen in 2025€ 1\.200,00Fietsenmaker Verzin05-01-2025, Vervoer€ 1\.200,00/);
    assert.match(await p.evaluate(() => deelTekst()), /Fietsenmaker Verzin, 05-01-2025: € 1\.200,00/); await p.click('text=Bekijk per maand'); assert.match(await kaart(p, '[data-maand="2025-01"]'), /Uitgaven€ 1\.740,00.*Waarvan eenmalig: € 1\.200,00/); await p.click('dialog >> text=Sluiten');
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b); await assert.rejects(p.evaluate(j => { const o = JSON.parse(j); o.ing.transacties[0][6].e = 7; controleerIng(o, controleer(j)); }, b), /beschadigd/);
    await p.click('[data-lijst=Eenmalig] .rij'); await p.click('text=Toch gewoon laten meetellen'); assert.deepStrictEqual(await gem(), voor); assert.strictEqual(await p.locator('[data-groot], [data-lijst=Eenmalig]').count(), 0);
    await p.evaluate(() => partijVenster('p1', sluit)); await p.locator('dialog .vink input').check(); assert.deepStrictEqual(await gem(), [1000, voor[1] - 30000]); await p.locator('dialog .vink input').uncheck(); assert.deepStrictEqual(await gem(), voor);
    await p.evaluate(() => partijVenster('p5', sluit)); assert.strictEqual(await p.locator('dialog .vink').count(), 0);
  });
  await test('teruggave krijgt als voorstel de post van de betaling, nooit meer dan betaald en alleen bij dezelfde naam', async () => {
    const p = await vol(); await zetTx(p, [['2025-02-07', 'Verzin Verhuur B.V. DE NERGENS', -15000, null], ['2025-02-14', 'Verzin Verhuur B.V.', 15000, null], ['2025-02-15', 'Ander Bedrijf', 15000, null], ['2025-02-15', 'Klein Hotel', -5000, 'Vakantie'], ['2025-02-15', 'Klein Hotel BV', 9000, null]]);
    const naar = n => p.evaluate(n => { const a = nakijkLijst(werkelijk()).find(a => a.naam === n); return a.naar && naamVan(a.naar); }, n); assert.strictEqual(await naar('Verzin Verhuur B.V.'), null); assert.strictEqual(await naar('Klein Hotel BV'), null);
    await p.click('text=/^Nakijken$/'); await p.waitForSelector('[data-vraag="Verzin Verhuur B.V. DE NERGENS"]'); await p.click('text=Andere post'); await p.locator('[data-kies=Vakantie]').first().click(); await p.waitForSelector('[data-vraag="Verzin Verhuur B.V."]'); assert.strictEqual(await naar('Verzin Verhuur B.V.'), 'Vakantie'); assert.strictEqual(await naar('Ander Bedrijf'), null);
    await p.locator('.knop.hoofd[data-kies=Vakantie]').first().click(); assert.strictEqual(await p.evaluate(() => { const w = werkelijk(); return w.maand(ing.partijen[0].doel, '2025-02'); }), 5000);
  });
  await test('scherm: 44 px en niets buiten beeld', async () => {
    await Promise.all([320, 390, 1180].map(async (width, n) => {
      const p = await vol({ viewport: { width, height: 844 }, colorScheme: n % 2 ? 'light' : 'dark' }); const foto = f => process.env.FOTO && p.screenshot({ path: `${process.env.FOTO}/v-${width}-${f}.png` });
      const kijk = async () => assert.deepStrictEqual(await p.evaluate(() => { const d = document.querySelector('dialog'); return [document.documentElement.scrollWidth - innerWidth, d.open ? d.scrollWidth - d.clientWidth : 0, [...document.querySelectorAll('button,select,summary,.vink')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43.9).map(b => b.textContent)]; }), [0, 0, []]);
      const open_ = async (f, naam) => { await p.evaluate(f); await kijk(); await foto(naam); };
      await kijk(); await foto('begin'); await p.click('text=/^Nakijken$/'); await p.click('[data-voorstel="Boodschappen"] summary'); await kijk(); await foto('herkend'); await p.click('text=Ja, neem alles over'); await p.waitForSelector('[data-vraag]'); await kijk(); await foto('vraag'); await p.click('text=Andere post'); await kijk(); await foto('andere');
      await p.evaluate(() => { sluit(); verbergToast(); }); await kijk(); await foto('hoofd'); await open_(() => keuzeUitgaven(), 'kiezen'); await p.evaluate(() => { sluit(); zetKeuze(lijsten(werkelijk()).uit.slice(1, 3).map(x => x.id)); document.querySelector('[data-overzicht]').scrollIntoView(); }); await kijk(); await foto('gekozen'); await open_(() => doelVenster(data.flexibel[0].posten[0].id), 'post'); await open_(() => verplaatsVenster(data.flexibel[0].posten[0].id, sluit), 'meer'); await open_(() => { overgeslagen = new Set(ing.partijen.map(q => q.id)); nakijkVenster(); }, 'klaar'); await p.evaluate(() => { overgeslagen.clear(); losseBood = false; sluit(); }); await zetNamen(p, BB, ['Verzonnen Handel', 'Firma Nergens', 'Stichting Verzin', 'Zaak X']); await open_(() => { const b = structuredClone(ing); for (const q of b.partijen) q.doel = data.flexibel[0].posten[0].id; bewaarIng(b); nakijkVenster(); }, 'opruimen'); await p.evaluate(() => sluit()); await zetTx(p, EEN); await open_(() => eenmaligKiezen(), 'eenmalig'); await p.click('text=Allemaal eenmalig'); await p.evaluate(() => { verbergToast(); document.querySelector('[data-lijst=Eenmalig]').scrollIntoView(); }); await kijk(); await foto('eenmaligkaart'); await open_(() => eenmaligVenster(0, 'h0'), 'eenmaligeen');
    }));
  });
  await test('geen scriptfouten', async () => assert.deepStrictEqual(fouten, []));
  await browser.close(); console.log(`\n${ok} goed, ${mis} fout`); process.exitCode = mis ? 1 : 0;
})();
