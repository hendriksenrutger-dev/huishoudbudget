// Test de ING-import. De CSV's zijn verzonnen en bestaan alleen in het geheugen: zet nooit een CSV in deze repo.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const MAP = path.join(__dirname, '..');
const server = http.createServer((q, a) => {
  const f = new URL(q.url, 'http://x').pathname.replace('/huishoudbudget/', '') || 'index.html', p = path.join(MAP, f);
  if (!fs.existsSync(p)) { a.statusCode = 404; return a.end(); }
  a.setHeader('content-type', { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)]); a.end(fs.readFileSync(p));
});
const REK = 'NL00TEST0000000001', REK2 = 'NL00TEST0000000002', WINKEL = 'NL00TEST0000000077';
const KOP = ['Datum', 'Naam / Omschrijving', 'Rekening', 'Tegenrekening', 'Code', 'Af Bij', 'Bedrag (EUR)', 'Mutatiesoort', 'Mededelingen', 'Saldo na mutatie', 'Tag'];
const rij = (d, naam, af, bedrag, o = {}) => [d, naam, o.rek || REK, o.tegen || '', 'XX', af, bedrag, 'Verzonnen', o.med || '', o.saldo || '', ''];
const csv = (rijen, { s = ';', kolommen = KOP } = {}) => [KOP, ...rijen].map(r => r.filter((_, i) => kolommen.includes(KOP[i])).map(c => `"${c.replace(/"/g, '""')}"`).join(s)).join('\r\n') + '\r\n';
const ZONDER = KOP.slice(0, 9); // de komma-variant heeft geen saldo en tag
const BUDGET = { versie: 1, secties: [
  { type: 'inkomen', groepen: [{ naam: 'Loon', posten: [{ naam: 'Voorbeeldbaan', bedrag: 2000 }] }] },
  { type: 'vast', groepen: [{ naam: 'Wonen', posten: [{ naam: 'Voorbeeldhuur', bedrag: 800 }] }] },
  { type: 'flexibel', groepen: [{ naam: 'Eten', posten: [{ naam: 'Voorbeeldwinkel', bedrag: 100 }] }] }] };
const Q1 = [
  rij('20250102', 'Verzonnen Werkgever BV', 'Bij', '2.000,00', { tegen: 'NL00TEST0000000050', med: 'Loon, "januari"; IBAN: NL00TEST0000000050' }),
  rij('20250103', 'VERZINMARKT 1234 NERGENSHUIZEN NLD', 'Af', '60,10', { med: 'Pasvolgnr: 001 03-01-2025 10:00', saldo: '1.939,90' }),
  rij('20250120', 'VERZINMARKT 5678 ELDERS NLD', 'Af', '59,90', { med: 'Pasvolgnr: 001 20-01-2025 10:00' }),
  rij('20250205', 'VERZINMARKT 1234 NERGENSHUIZEN NLD', 'Af', '90,00', { med: 'Pasvolgnr: 001 05-02-2025 10:00' }),
  rij('20250210', 'VERZINMARKT 1234 NERGENSHUIZEN NLD', 'Bij', '10,00', { med: 'Retour' }),
  rij('20250212', 'Verzinbakker', 'Af', '4,50', { med: 'Broodje', saldo: '100,00' }),
  rij('20250212', 'Verzinbakker', 'Af', '4,50', { med: 'Broodje', saldo: '95,50' }),
  rij('20250115', 'Oranje Spaarrekening', 'Af', '100,00', { med: 'Naar Oranje spaarrekening V00000001' }),
  rij('20250215', 'Oranje Spaarrekening', 'Bij', '30,00', { med: 'Van Oranje spaarrekening V00000001' }),
  rij('20250216', 'Verzonnen Persoon', 'Af', '25,00', { tegen: 'NL00TEST0000000060', med: 'sparen vakantie' }),
  rij('20250217', 'Verzonnen Persoon', 'Af', '12,00', { tegen: 'NL00TEST0000000060', med: 'etentje' }),
  rij('20250305', 'VERZINMARKT 1234 NERGENSHUIZEN NLD', 'Af', '999,00', { med: 'Pasvolgnr: 001 05-03-2025' })];
let ok = 0, mis = 0;
(async () => {
  await new Promise(r => server.listen(0, r));
  const basis = `http://localhost:${server.address().port}`, browser = await chromium.launch(), fouten = [];
  const pagina = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', ...o }); c.setDefaultTimeout(6000);
    c.on('weberror', e => fouten.push(e.error().stack)); c.on('request', r => { if (!r.url().startsWith(basis) && !r.url().startsWith('blob:')) fouten.push('extern ' + r.url()); });
    const p = await c.newPage(); await p.goto(basis + '/huishoudbudget/'); await json(p, JSON.stringify(BUDGET)); return p;
  };
  const json = async (p, t) => {
    if (await p.locator('#startImport').isVisible()) await p.click('#startImport'); else { await p.click('#menu'); await p.click('dialog >> text=Back-up terugzetten'); }
    await p.setInputFiles('#bestand', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(t) }); await p.waitForSelector('text=Klopt dit?'); const s = await p.textContent('dialog'); await p.locator('dialog .hoofd').click(); return s;
  };
  const kies = async (p, inhoud, name = 'verzonnen.csv') => { await p.click('#menu'); await p.click('dialog >> text=ING-bestand importeren'); await p.setInputFiles('#csv', { name, mimeType: 'text/csv', buffer: Buffer.from(inhoud) }); };
  const laad = async (p, inhoud, van, tot, naam) => { await kies(p, inhoud, naam); await p.waitForSelector('text=ING-bestand controleren'); if (van) { await p.fill('#van', van); await p.fill('#tot', tot); } await p.locator('dialog .rijknop .hoofd').click(); await p.waitForSelector('dialog', { state: 'hidden' }); };
  const vol = async (o) => { const p = await pagina(o); await laad(p, csv(Q1), '2025-01-01', '2025-03-05'); return p; };
  const koppel = (p, naam, label) => p.evaluate(([n, l]) => { const id = l.startsWith('~') ? l : Object.values(data).flat().flatMap(g => g.posten).find(x => x.naam === l).id; koppel_(n, id); function koppel_(n, id) { for (const q of ing.partijen.filter(x => x.naam === n)) koppel(q.id, id); } }, [naam, label]);
  const gem = (p, naam) => p.evaluate(n => { const x = Object.values(data).flat().flatMap(g => g.posten).find(x => x.naam === n); return werkelijk().gem(x ? x.id : n); }, naam);
  const lees = (p, t) => p.evaluate(x => { try { return leesIng(x).map(r => [r.d, r.c, r.naam]); } catch (e) { return e.message; } }, t);
  const test = async (naam, f) => { try { await f(); ok++; console.log('goed  ' + naam); } catch (e) { mis++; console.log('FOUT  ' + naam + '\n      ' + e.message.split('\n').slice(0, 14).join('\n      ')); } };

  await test('CSV lezen: puntkomma, komma, volgorde, datums en aanhalingstekens', async () => {
    const p = await pagina(), a = await lees(p, csv(Q1)), b = await lees(p, csv(Q1, { s: ',', kolommen: ZONDER }));
    assert.strictEqual(a.length, 12); assert.deepStrictEqual(a, b); assert.deepStrictEqual(a[0], ['2025-01-02', 200000, 'Verzonnen Werkgever BV']); assert.strictEqual(a[1][1], -6010);
    assert.deepStrictEqual(await lees(p, '\ufeffBedrag (EUR);Af Bij;Mededelingen;Datum;Omschrijving\n12.50;af;"regel 1\nregel 2";31-12-2024;"Verzin ""Zaak"""\n\n1.234,5;Bij;;2025-01-01;B'), [['2024-12-31', -1250, 'Verzin "Zaak"'], ['2025-01-01', 123450, 'B']]);
  });
  await test('ontbrekende kolommen, foute regels en verkeerde bestanden worden gemeld', async () => {
    const p = await pagina();
    assert.match(await lees(p, csv(Q1, { kolommen: KOP.filter(k => k !== 'Af Bij' && k !== 'Datum') })), /kolommen ontbreken: "Datum", "Af Bij"/);
    assert.match(await lees(p, csv(Q1, { kolommen: KOP.filter(k => k !== 'Mededelingen') })), /kolom ontbreekt: "Mededelingen"/);
    assert.match(await lees(p, 'hallo\n1'), /geen CSV-bestand van ING/); assert.match(await lees(p, ''), /leeg/); assert.match(await lees(p, csv([])), /geen transacties/);
    assert.match(await lees(p, csv([Q1[0], rij('20250230', 'A', 'Af', '1,00'), rij('20250201', 'A', 'Af', '1,2,3'), rij('20250201', 'A', '?', '1,00')])), /3 regels.*regel 3 \(datum\), regel 4 \(bedrag\), regel 5 \(af of bij\)/);
    assert.match(await lees(p, csv(Q1).slice(0, -3)), /niet compleet/); assert.match(await lees(p, csv(Q1).replace('"Tag"', '"Rekening naam"')), /spaarrekening/);
    await kies(p, 'PK\u0003\u0004xx'); await p.waitForSelector('text=Excel- of zip-bestand'); assert.strictEqual(await p.evaluate(() => ing.tx.length), 0);
  });
  await test('oude tekencodering (windows-1252) wordt goed gelezen', async () => {
    const p = await pagina(); await kies(p, Buffer.from(csv([rij('20250101', 'Verzincaf\u00e9', 'Af', '3,00')]), 'latin1')); await p.locator('dialog .rijknop .hoofd').click();
    await p.waitForSelector('text=1 naam nakijken'); assert.strictEqual(await p.evaluate(() => ing.partijen[0].naam), 'Verzincafé');
  });
  await test('controlescherm toont aantal, periode en totalen; annuleren bewaart niets', async () => {
    const p = await pagina(); await kies(p, csv(Q1), 'verzonnen_01-01-2025_31-03-2025.csv'); await p.waitForSelector('text=ING-bestand controleren');
    const t = (await p.textContent('dialog')).replace(/\u00a0/g, ' ');
    for (const s of ['Transacties12', '02-01-2025 en 05-03-2025', 'Totaal bij€ 2.040,00', 'Totaal af€ 1.355,00', 'Mogelijk dubbel: 1', '3, van januari 2025 t/m maart 2025']) assert.ok(t.includes(s), s + ' in ' + t);
    assert.strictEqual(await p.inputValue('#tot'), '2025-03-31');
    await p.fill('#van', '2025-01-15'); await p.locator('dialog .rijknop .hoofd').click(); assert.match(await p.textContent('#vanFout'), /02-01-2025 of eerder/);
    await p.click('text=Annuleren'); assert.strictEqual(await p.evaluate(() => localStorage.getItem('huishoudbudget-ing')), null);
  });
  await test('dubbel: opnieuw importeren, ook in het andere formaat, voegt niets toe', async () => {
    const p = await vol(); assert.strictEqual(await p.evaluate(() => ing.tx.length), 12);
    await kies(p, csv(Q1)); await p.waitForSelector('text=12 transacties worden overgeslagen'); await p.locator('dialog .rijknop .hoofd').click();
    await laad(p, csv([...Q1].reverse(), { s: ',', kolommen: ZONDER })); assert.strictEqual(await p.evaluate(() => ing.tx.length), 12);
    await laad(p, csv([...Q1, rij('20250306', 'Verzinbakker', 'Af', '1,00')])); assert.strictEqual(await p.evaluate(() => ing.tx.length), 13);
  });
  await test('dubbel: gelijke betalingen blijven, tenzij ik er één kies; die keuze wordt onthouden', async () => {
    const p = await pagina(); await kies(p, csv(Q1)); await p.click('text=Eén bewaren'); assert.match(await p.textContent('dialog .rijknop .hoofd'), /11 transacties/); await p.locator('dialog .rijknop .hoofd').click();
    await kies(p, csv(Q1)); await p.waitForSelector('text=ING-bestand controleren'); assert.ok(!await p.isVisible('text=Mogelijk dubbel')); assert.match(await p.textContent('dialog .rijknop .hoofd'), /Niets nieuws/); await p.locator('dialog .rijknop .hoofd').click();
    await kies(p, csv([...Q1, Q1[5]])); await p.waitForSelector('text=Mogelijk dubbel: 1'); await p.click('text=Alle 3 bewaren'); await p.locator('dialog .rijknop .hoofd').click();
    assert.strictEqual(await p.evaluate(() => ing.tx.filter(x => x.c === -450).length), 3);
  });
  await test('dubbel: zelfde betaling met een andere omschrijving wordt gemeld en standaard bewaard', async () => {
    const p = await vol(), anders = Q1.map(r => r === Q1[1] ? r.map((c, i) => i === 8 ? 'Andere tekst' : c) : r);
    await kies(p, csv(anders)); await p.waitForSelector('text=met een andere omschrijving'); assert.match(await p.textContent('dialog .rijknop .hoofd'), /^1 transactie importeren/);
    await p.click('dialog >> text=Overslaan'); await p.locator('dialog .rijknop .hoofd').click(); assert.strictEqual(await p.evaluate(() => ing.tx.length), 12);
    await kies(p, csv(anders)); await p.waitForSelector('text=Niets nieuws');
  });
  await test('koppelen via het scherm, onthouden bij een volgende import, gemiddelde alleen over volledige maanden', async () => {
    const p = await vol(); await p.click('text=/^Nakijken$/'); assert.match(await p.textContent('[data-vraag]'), /Verzonnen Werkgever/); await p.click('[data-kies=Voorbeeldbaan]');
    await p.waitForSelector('[data-vraag=VERZINMARKT]'); assert.match(await p.textContent('[data-vraag]'), /5 keer/); await p.click('[data-kies=Voorbeeldwinkel]'); await p.waitForSelector('[data-vraag=VERZINMARKT]', { state: 'detached' }); await p.click('dialog >> text=Sluiten');
    assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 10000); // jan 120, feb 90 - 10 retour; maart is niet volledig
    await p.reload(); await laad(p, csv([...Q1, rij('20250320', 'VERZINMARKT 9999 ERGENS NLD', 'Af', '1,00')]), '2025-01-01', '2025-03-31');
    assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 40000); // (120 + 80 + 1000) / 3
    const t = (await p.textContent('[data-lijst=Uitgaven] .rij')).replace(/\u00a0/g, ' ');
    assert.strictEqual(t, 'Voorbeeldwinkel€ 400,00');
    await p.click('[data-lijst=Uitgaven] .rij'); assert.match((await p.textContent('table')).replace(/\u00a0/g, ' '), /maart 2025€ 1\.000,00/);
  });
  await test('nieuwste maand telt mee vanaf de 20e, of als ik dat kies', async () => {
    const R = [rij('20250110', 'Verzinzaak', 'Af', '100,00'), rij('20250210', 'Verzinzaak', 'Af', '50,00')], zaak = async tot => { const p = await pagina(); await laad(p, csv(R), '2025-01-01', tot); await koppel(p, 'Verzinzaak', 'Voorbeeldwinkel'); return p; };
    let p = await zaak('2025-02-20'); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 7500); assert.match(await p.textContent('#werkelijk'), /Gemiddelde van 2 maanden.*Februari 2025 is nog niet compleet, maar telt al mee/);
    p = await zaak('2025-02-19'); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 10000); await p.click('text=Februari 2025 ook laten meetellen'); await p.reload(); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 7500); assert.strictEqual(await p.locator('text=ook laten meetellen').count(), 0);
    const b = await p.evaluate(() => naarJson(data, ing)); assert.strictEqual(await p.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
    await laad(p, csv([rij('20250111', 'Verzinzaak', 'Af', '10,00', { rek: REK2 })]), '2025-01-01', '2025-01-31'); assert.deepStrictEqual(await p.evaluate(() => werkelijk().vol), ['2025-01', '2025-02']); // zelf gekozen blijft, ook als een andere rekening minder ver loopt
    p = await zaak('2025-02-25'); await laad(p, csv([rij('20250111', 'Verzinzaak', 'Af', '10,00', { rek: REK2 })]), '2025-01-01', '2025-01-31'); assert.deepStrictEqual(await p.evaluate(() => werkelijk().vol), ['2025-01']);
  });
  await test('sparen telt apart, opname gaat eraf, twijfel vraagt de app', async () => {
    const p = await vol(); assert.strictEqual(await gem(p, '~sparen'), 3500); // (100 - 30) / 2
    await p.click('text=/^Nakijken$/'); while (!/verwijst naar sparen/.test(await p.textContent('[data-vraag]'))) await p.click('text=Overslaan'); assert.match(await p.textContent('[data-vraag]'), /Verzonnen Persoon.*in 1 keer/);
    await p.click('[data-kies=Sparen].hoofd'); await p.click('dialog >> text=Sluiten'); assert.strictEqual(await gem(p, '~sparen'), 4750);
    assert.strictEqual(await p.evaluate(() => werkelijk().indelen.filter(i => i.partij.naam === 'Verzonnen Persoon').length), 1); // het etentje blijft een gewone betaling
  });
  await test('inkomen, uitzondering per transactie en verwijderde post', async () => {
    const p = await vol(); await koppel(p, 'Verzonnen Werkgever BV', 'Voorbeeldbaan'); assert.strictEqual(await gem(p, 'Voorbeeldbaan'), 100000);
    await koppel(p, 'VERZINMARKT', 'Voorbeeldwinkel'); await p.click('[data-lijst=Uitgaven] .rij'); await p.click('.naamrij'); await p.click('text=Bekijk betalingen');
    await p.locator('.vraag select').last().selectOption({ label: 'Wonen: Voorbeeldhuur' }); await p.click('dialog >> text=/^Terug$/'); await p.click('dialog >> text=Sluiten');
    assert.deepStrictEqual([await gem(p, 'Voorbeeldhuur'), await gem(p, 'Voorbeeldwinkel')], [3005, 6995]);
    await p.click('[data-lijst=Uitgaven] >> text=Voorbeeldwinkel'); await p.click('text=Post wijzigen'); await p.click('dialog >> text=Verwijderen'); assert.ok(await p.evaluate(() => werkelijk().indelen.some(i => i.partij.naam === 'VERZINMARKT' && i.n === 4)));
    await p.click('text=Ongedaan maken'); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 6995);
  });
  await test('twee eigen rekeningen: onderling telt niet mee, maand pas volledig als beide er zijn', async () => {
    const p = await vol(); await koppel(p, 'Verzinzaak', 'Voorbeeldwinkel').catch(() => {});
    await laad(p, csv([rij('20250110', 'Verzonnen Persoon', 'Bij', '500,00', { rek: REK2, tegen: REK }), rij('20250111', 'Verzinzaak', 'Af', '20,00', { rek: REK2, tegen: WINKEL })]), '2025-01-01', '2025-01-31');
    assert.strictEqual(await gem(p, '~eigen'), -50000); assert.deepStrictEqual(await p.evaluate(() => werkelijk().vol), ['2025-01']);
  });
  // Drie verzonnen rekeningen op dezelfde naam, plus een spaarrekening bij een andere bank met en zonder het woord sparen.
  const REK3 = 'NL00TEST0000000003', SPAAR = 'NL00TEST0000000088', IK = 'Verzonnen Persoon', o = (rek, tegen, med = '') => ({ rek, tegen, med });
  const DRIE = [
    [rij('20250105', IK, 'Af', '100,00', o(REK, REK2)), rij('20250106', IK, 'Af', '200,00', o(REK, REK3)), rij('20250107', 'Verzonnen Werkgever BV', 'Bij', '2.000,00', o(REK, 'NL00TEST0000000050')), rij('20250108', 'Oranje Spaarrekening', 'Af', '300,00', o(REK, '', 'Naar Oranje spaarrekening'))],
    [rij('20250105', IK, 'Bij', '100,00', o(REK2, REK)), rij('20250109', IK, 'Bij', '50,00', o(REK2, REK3)), rij('20250110', 'Oranje Spaarrekening', 'Bij', '120,00', o(REK2, '', 'Van Oranje spaarrekening'))],
    [rij('20250106', IK, 'Bij', '200,00', o(REK3, REK)), rij('20250109', IK, 'Af', '50,00', o(REK3, REK2)), rij('20250111', IK, 'Bij', '75,00', o(REK3, SPAAR)), rij('20250112', IK, 'Bij', '25,00', o(REK3, SPAAR, 'Van sparen'))]];
  const stand = p => p.evaluate(() => { const w = werkelijk(), n = data.inkomen[0].posten[0].id; return { eigen: ing.tx.filter(x => w.doelVan(x) === EIGEN).length, saldo: w.maand(EIGEN, '2025-01') || 0, inkomen: w.maand(n, '2025-01'), sparen: spaarJaar(2025), open: w.indelen.map(i => i.c).sort(), vol: w.vol, n: ing.tx.length }; });
  const GOED = { eigen: 6, saldo: 0, inkomen: 200000, sparen: { gespaard: 30000, opgenomen: 12000, netto: 18000 }, open: [2500, 7500], vol: ['2025-01'], n: 11 };
  await test('drie eigen rekeningen in elke volgorde: onderling telt niet mee, spaargeld is nooit inkomen', async () => {
    await Promise.all([[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(async volgorde => {
      const p = await pagina(); for (const i of volgorde) await laad(p, csv(DRIE[i]), '2025-01-01', '2025-01-31');
      await koppel(p, 'Verzonnen Werkgever BV', 'Voorbeeldbaan'); assert.deepStrictEqual(await stand(p), GOED, volgorde.join());
      await p.evaluate(() => { for (const q of ing.partijen.filter(q => q.sleutel.startsWith('twijfel|'))) koppel(q.id, SPAREN); });
      const s = await stand(p); assert.strictEqual(s.sparen.opgenomen, 14500); assert.strictEqual(s.inkomen, 200000);
      const b = await p.evaluate(() => naarJson(data, ing)); assert.ok(!/NL00TEST/.test(b)); const q = await pagina(); assert.strictEqual(await q.evaluate(j => { const d = controleer(j); return naarJson(d, controleerIng(JSON.parse(j), d)); }, b), b);
    }));
  });
  await test('al gekoppeld aan een post: overboeking wordt alsnog eigen rekening, andere betalingen blijven', async () => {
    const p = await pagina(); await laad(p, csv([...DRIE[0], rij('20250115', IK, 'Af', '10,00', o(REK, WINKEL))]), '2025-01-01', '2025-01-31'); await koppel(p, IK, 'Voorbeeldwinkel');
    assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 31000); await laad(p, csv(DRIE[1]), '2025-01-01', '2025-01-31'); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 21000 - 5000 /* van de derde rekening, nog onbekend */); assert.match(await p.textContent('body'), /1 eerdere overboeking telt nu als eigen rekening/);
    await laad(p, csv(DRIE[2]), '2025-01-01', '2025-01-31'); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 1000 - 7500);
  });
  await test('gegevens van voor 1.3: opnieuw importeren herkent eigen rekeningen zonder dubbele transacties', async () => {
    const p = await pagina(); await laad(p, csv(DRIE[0]), '2025-01-01', '2025-01-31'); await p.evaluate(() => { const b = structuredClone(ing); for (const x of b.tx) delete x.t; bewaarIng(b); });
    await laad(p, csv(DRIE[1]), '2025-01-01', '2025-01-31'); await laad(p, csv(DRIE[2]), '2025-01-01', '2025-01-31'); assert.strictEqual((await stand(p)).eigen, 4);
    await laad(p, csv(DRIE[0]), '2025-01-01', '2025-01-31'); await koppel(p, 'Verzonnen Werkgever BV', 'Voorbeeldbaan'); assert.deepStrictEqual(await stand(p), GOED);
  });
  await test('geen rekeningnummers of mededelingen in opslag, back-up of deeltekst', async () => {
    const p = await vol(); await laad(p, csv([rij('20250228', 'Persoon NL00 TEST 0000 0000 88', 'Af', '7,00', { tegen: 'NL00TEST0000000088', med: 'GEHEIMETEKST' })]));
    const alles = await p.evaluate(() => JSON.stringify({ ...localStorage }) + naarJson(data, ing) + deelTekst());
    for (const x of [/NL\d\d\s?TEST/, /V0000/, /GEHEIMETEKST/, /Pasvolgnr/, /\d{8,}(?=\D{0,3}(TEST|$))/]) assert.doesNotMatch(alles, x); assert.doesNotMatch(await p.evaluate(() => deelTekst()), /VERZIN/);
  });
  await test('back-up met transacties terugzetten op een leeg toestel; oude back-up behoudt koppelingen', async () => {
    const p = await vol(); await koppel(p, 'VERZINMARKT', 'Voorbeeldwinkel'); const b = await p.evaluate(() => { ing.tx[0].o = data.vast[0].posten[0].id; bewaarIng(); return naarJson(data, ing); });
    const q = await pagina(); assert.match(await json(q, b), /Ook 12 ING-transacties/); assert.strictEqual(await gem(q, 'Voorbeeldwinkel'), 10000); assert.strictEqual(await q.evaluate(() => naarJson(data, ing)), b);
    await laad(q, csv(Q1)); assert.strictEqual(await q.evaluate(() => ing.tx.length), 12);
    assert.match(await json(p, JSON.stringify(BUDGET)), /ING-transacties blijven staan/); assert.strictEqual(await gem(p, 'Voorbeeldwinkel'), 10000);
    const kapot = JSON.parse(b); kapot.ing.transacties[0][2] = 999; assert.match(await p.evaluate(j => { try { controleerIng(j, controleer(JSON.stringify(j))); return ''; } catch (e) { return e.message; } }, kapot), /beschadigd/);
  });
  await test('volle opslag: niets half bewaard; wissen raakt alleen eigen opslag', async () => {
    const p = await pagina(); await p.evaluate(() => { localStorage.setItem('andere-app', 'x'); window.echt = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('vol'); }; });
    await kies(p, csv(Q1)); await p.locator('dialog .rijknop .hoofd').click(); await p.waitForSelector('dialog >> text=Er is niets geïmporteerd'); assert.strictEqual(await p.evaluate(() => ing.tx.length), 0);
    await p.evaluate(() => { Storage.prototype.setItem = window.echt; }); await p.locator('dialog .rijknop .hoofd').click(); assert.strictEqual(await p.evaluate(() => ing.tx.length), 12);
    await p.click('#menu'); await p.click('text=Alleen ING-transacties wissen'); await p.click('text=Transacties wissen >> nth=-1'); assert.deepStrictEqual(await p.evaluate(() => Object.keys(localStorage).sort()), ['andere-app', 'huishoudbudget-gegevens']);
    await laad(p, csv(Q1)); await p.click('#menu'); await p.click('text=Alle gegevens wissen'); await p.click('text=Alles wissen'); assert.deepStrictEqual(await p.evaluate(() => Object.keys(localStorage)), ['andere-app']);
  });
  await test('groot bestand: 20.000 transacties', async () => {
    const p = await pagina(), n = Array.from({ length: 20000 }, (_, i) => rij(new Date(Date.UTC(2020, 0, 1 + i % 1800)).toISOString().slice(0, 10).replace(/-/g, ''), 'Verzinzaak ' + 'abcdefghij'[i % 10], 'Af', '1,00', { med: 'nr ' + i }));
    const t = Date.now(); await laad(p, csv(n)); const ms = Date.now() - t, tekens = await p.evaluate(() => localStorage.getItem('huishoudbudget-ing').length);
    console.log(`      ${ms} ms, ${tekens} tekens opslag`); assert.ok(ms < 8000); assert.ok(tekens < 2.5e6);
  });
  await test('scherm: knoppen 44 px en niets buiten beeld', async () => {
    await Promise.all([320, 390, 800, 1180].map(async (width, i) => {
      const p = await vol({ viewport: { width, height: 900 }, colorScheme: i % 2 ? 'dark' : 'light' }); await koppel(p, 'VERZINMARKT', 'Voorbeeldwinkel');
      const kijk = async waar => assert.deepStrictEqual(await p.evaluate(() => { const d = document.querySelector('dialog'); return { breed: document.documentElement.scrollWidth - innerWidth, dialoog: d.open ? d.scrollWidth - d.clientWidth : 0, klein: [...document.querySelectorAll('button,select,input')].filter(b => b.getClientRects().length && (b.closest('.vink') || b).getBoundingClientRect().height < 43.9).map(b => b.textContent) }; }), { breed: 0, dialoog: 0, klein: [] }, waar + width);
      const foto = n => process.env.FOTO && width !== 320 && width !== 800 && p.screenshot({ path: `${process.env.FOTO}/ing-${width}-${n}.png` });
      await kijk('werkelijk'); await foto('werkelijk'); await p.click('[data-lijst=Uitgaven] .rij'); await kijk('post'); await foto('post'); await p.click('.naamrij'); await p.click('text=Bekijk betalingen'); await kijk('partij'); await p.click('dialog >> text=Sluiten >> nth=0').catch(() => {});
      if (await p.isVisible('dialog')) await p.keyboard.press('Escape');
      await p.click('text=/^Nakijken$/'); await kijk('indelen'); await foto('indelen'); await p.click('dialog >> text=Sluiten'); await kies(p, csv([...Q1, Q1[6], rij('20250401', 'Verzinbakker', 'Af', '2,00')])); await p.waitForSelector('text=ING-bestand controleren'); await kijk('controle'); await foto('controle');
    }));
  });
  await test('geen scriptfouten en geen extern verkeer', async () => assert.deepStrictEqual(fouten, []));
  await browser.close(); server.closeAllConnections(); server.close();
  console.log(`\n${ok} goed, ${mis} fout`); process.exitCode = mis ? 1 : 0;
})();
