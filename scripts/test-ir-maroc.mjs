#!/usr/bin/env node
// Réduction pour charges de famille au Maroc : CGI 2026, art. 74-I (600 MAD par personne à charge, plafond 3 600 MAD,
// revenus acquis à compter du 1er janvier 2026). Les quatre moteurs sont dans les pages : on contrôle leurs constantes
// et les exemples chiffrés avec un calcul de référence (art. 59-I-A et 73-I).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8').replace(/&nbsp;|[\u00a0\u202f]/g, ' ');
let n = 0;
const verifier = (ok, texte) => { n++; if (!ok) { console.error('ÉCHEC : ' + texte); process.exitCode = 1; } };

function ir(brutAnnuel, personnes) {
  const cotisations = Math.min(brutAnnuel, 72000) * 0.0448 + brutAnnuel * 0.0226;
  const frais = Math.min(brutAnnuel * (brutAnnuel <= 78000 ? 0.35 : 0.25), 35000);
  const imposable = Math.max(0, brutAnnuel - cotisations - frais);
  let impot = 0, bas = 0;
  for (const [haut, taux] of [[40000, 0], [60000, 0.10], [80000, 0.20], [100000, 0.30], [180000, 0.34], [Infinity, 0.37]]) {
    if (imposable > bas) impot += (Math.min(imposable, haut) - bas) * taux;
    bas = haut;
  }
  const net = Math.max(0, impot - Math.min(personnes * 600, 3600));
  return { cotisations, impot: net, netMensuel: (brutAnnuel - cotisations - net) / 12 };
}

// 10 000 MAD par mois, marié, 2 enfants : 5 419 MAD d'impôt (5 719 avec l'ancienne réduction de 500 MAD), net 9 054 MAD
const r = ir(120000, 3);
verifier(Math.round(r.impot) === 5419 && Math.round(r.netMensuel) === 9054, `10 000 MAD marié 2 enfants : impôt ${r.impot.toFixed(2)}, net ${r.netMensuel.toFixed(2)}`);
verifier(Math.min(7 * 600, 3600) === 3600 && ir(120000, 7).impot === ir(120000, 6).impot, 'plafond de 3 600 MAD à partir de 6 personnes');

const impot = lire('fr/maroc/simulateur-impot-revenu/index.html');
verifier(/DEDUCTION_KID = 600;/.test(impot) && /DEDUCTION_SPOUSE = 600;/.test(impot) && /MAX_FAMILY_DEDUCTION = 3600;/.test(impot), 'impôt Maroc : constantes 600 / 3 600');
const fmt = (x) => Math.round(x).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ');
const ex2 = ir(180000, 1), ex3 = ir(420000, 4);
verifier(impot.includes(`-${fmt(ex2.impot)} MAD`) && impot.includes(`${fmt(ex2.netMensuel)} MAD`), `impôt Maroc, exemple 2 : ${fmt(ex2.impot)} / ${fmt(ex2.netMensuel)}`);
verifier(impot.includes(`-${fmt(ex3.impot)} MAD`) && impot.includes(`${fmt(ex3.netMensuel)} MAD`), `impôt Maroc, exemple 3 : ${fmt(ex3.impot)} / ${fmt(ex3.netMensuel)}`);
verifier(!/21 ans/.test(impot), 'impôt Maroc : âge limite de 21 ans encore cité (27 ans, art. 74-II)');

for (const f of ['fr/maroc/simulateur-salaire-brut-net/index.html', 'en/morocco/gross-to-net/index.html'])
  verifier(/FAMILY_DEDUCTION = 600;/.test(lire(f)) && /FAMILY_DEDUCTION_CAP = 3600;/.test(lire(f)), f + ' : constantes 600 / 3 600');
const comparateur = lire('fr/comparateur-salaire-france-maroc/index.html');
verifier(/family_deduction: 600,/.test(comparateur) && /family_deduction_cap: 3600/.test(comparateur), 'comparateur : constantes 600 / 3 600');

const guide = lire('fr/maroc/guide/index.html');
const g = ir(180000, 3);
verifier(!guide.includes('12 449'), 'guide : ancien net 12 449 MAD encore cité');
verifier(guide.includes(`${fmt(g.netMensuel)} MAD`) && guide.includes('+ 150 MAD'), `guide : exemple 15 000 MAD marié 2 enfants, net ${fmt(g.netMensuel)}`);

for (const [f, page] of [['impôt', impot], ['guide', guide], ['comparateur', comparateur], ['brut-net', lire('fr/maroc/simulateur-salaire-brut-net/index.html')], ['en', lire('en/morocco/gross-to-net/index.html')]])
  verifier(!/\b500 ?(MAD|DH)[^.<]{0,40}(personne|charge|dependent|enfant|pers\b)/i.test(page) && !/(charge|dependent|enfants?)[^.<]{0,40}3[ ,]?000 MAD/i.test(page), f + ' : ancienne réduction (500 / 3 000 MAD) encore citée');

// Seuils du barème (CGI 2026, art. 73-I) : un revenu imposable juste sous, sur et juste au-dessus de chaque seuil.
// Le brut qui donne un imposable voulu est cherché par dichotomie ; l'impôt doit être continu au seuil et
// croître au taux de la tranche de part et d'autre. Puis rapprochement de 12 paies identiques et du calcul annuel.
{
  const imposable = (b) => b - (Math.min(b, 72000) * 0.0448 + b * 0.0226) - Math.min(b * (b <= 78000 ? 0.35 : 0.25), 35000);
  const brutPour = (cible) => { let a = 0, z = 2e6; for (let i = 0; i < 80; i++) { const m = (a + z) / 2; if (imposable(m) < cible) a = m; else z = m; } return z; };
  const cumul = { 40000: 0, 60000: 2000, 80000: 6000, 100000: 12000, 180000: 39200 };
  const taux = [[40000, 0, 0.10], [60000, 0.10, 0.20], [80000, 0.20, 0.30], [100000, 0.30, 0.34], [180000, 0.34, 0.37]];
  for (const [seuil, dessous, dessus] of taux) {
    const [moins, pile, plus] = [seuil - 100, seuil, seuil + 100].map((x) => ir(brutPour(x), 0).impot);
    verifier(Math.abs(pile - cumul[seuil]) < 0.01, `seuil ${seuil} : impôt ${pile.toFixed(2)} (attendu ${cumul[seuil]})`);
    verifier(Math.abs(pile - moins - 100 * dessous) < 0.01 && Math.abs(plus - pile - 100 * dessus) < 0.01, `seuil ${seuil} : ${dessous * 100} % en dessous, ${dessus * 100} % au-dessus`);
  }
  verifier(/max: 40000, rate: 0 \}[\s\S]{0,40}max: 60000, rate: 0\.10[\s\S]{0,40}max: 80000, rate: 0\.20[\s\S]{0,40}max: 100000, rate: 0\.30[\s\S]{0,40}max: 180000, rate: 0\.34[\s\S]{0,40}max: Infinity, rate: 0\.37/.test(impot), 'impôt Maroc : barème de la page ≠ barème de référence');
  // 10 000 MAD par mois : 13 156 MAD prélevés, 106 844 MAD nets par an, 8 904 MAD par mois ; 12 × 8 904 = 106 848 (4 MAD d'arrondi)
  const a = ir(120000, 0), annuel = 120000 - a.cotisations - a.impot;
  verifier(Math.round(annuel) === 106844 && Math.round(a.netMensuel) === 8904 && Math.round(a.cotisations + a.impot) === 13156, `10 000 MAD : net annuel ${annuel.toFixed(2)}`);
  for (const b of [36000, 68658, 120000, 120001, 180000, 420000, 1200000]) {
    const x = ir(b, 0), net = b - x.cotisations - x.impot;
    verifier(Math.abs(12 * Math.round(x.netMensuel) - Math.round(net)) <= 6, `${b} MAD : 12 mensualités arrondies s'écartent de plus de 6 MAD du net annuel`);
  }
  verifier(impot.includes('douze mensualités affichées peuvent s\'écarter du net annuel de quelques dirhams'), 'impôt Maroc : explication d\'arrondi absente');
}

// Page /fr/maroc/impot-2027/ : loi de finances n° 60-26 pour 2027 (dahir n° 1-26-95 du 10 décembre 2026,
// BO n° 7568 bis du 11 décembre 2026, édition de traduction officielle lue le 2026-12-23) :
//  - CGI art. 247-XXXXVII-1, barème du 1er janvier au 31 décembre 2027 : 0 % jusqu'à 60 000, 10 % jusqu'à 80 000,
//    20 % jusqu'à 100 000, 34 % jusqu'à 180 000, 37 % au-delà ;
//  - art. 59-I-A : frais professionnels 45 %, plafond 35 000 MAD (B abrogé) ; art. 74-I : 700 MAD, plafond 4 200 MAD.
// À la main, 10 000 MAD par mois sans charge : cotisations 72 000 × 4,48 % + 120 000 × 2,26 % = 5 937,60 ;
// frais min(54 000 ; 35 000) = 35 000 ; imposable 79 062,40 ; impôt (79 062,40 − 60 000) × 10 % = 1 906,24 ;
// net 120 000 − 5 937,60 − 1 906,24 = 112 156,16, soit 9 346,35 par mois (8 903,64 en 2026 : + 5 312,48 par an).
{
  function ir27(brutAnnuel, personnes) {
    const cotisations = Math.min(brutAnnuel, 72000) * 0.0448 + brutAnnuel * 0.0226;
    const imposable = Math.max(0, brutAnnuel - cotisations - Math.min(brutAnnuel * 0.45, 35000));
    let impot = 0, bas = 0;
    for (const [haut, taux] of [[60000, 0], [80000, 0.10], [100000, 0.20], [180000, 0.34], [Infinity, 0.37]]) {
      if (imposable > bas) impot += (Math.min(imposable, haut) - bas) * taux;
      bas = haut;
    }
    const net = Math.max(0, impot - Math.min(personnes * 700, 4200));
    return { cotisations, impot: net, net: brutAnnuel - cotisations - net };
  }
  const x = ir27(120000, 0);
  verifier(Math.abs(x.impot - 1906.24) < 0.005 && Math.abs(x.net - 112156.16) < 0.005, `2027, 10 000 MAD : impôt ${x.impot.toFixed(2)}, net ${x.net.toFixed(2)}`);
  verifier(ir27(120000, 3).impot === 0 && ir27(420000, 7).impot === ir27(420000, 6).impot && Math.abs(ir27(420000, 0).impot - ir27(420000, 6).impot - 4200) < 0.005, '2027 : réduction 700 MAD, plafond 4 200 MAD');
  // seuils du barème 2027 : impôt cumulé 0 / 2 000 / 6 000 / 33 200 au bout de chaque tranche (frais plafonnés au-delà de 77 778 MAD de brut)
  for (const [imposable, attendu] of [[60000, 0], [80000, 2000], [100000, 6000], [180000, 33200], [280000, 70200]]) {
    const brut = (imposable + 35000 + 72000 * 0.0448) / (1 - 0.0226);
    verifier(Math.abs(ir27(brut, 0).impot - attendu) < 0.01, `2027, imposable ${imposable} : impôt ${ir27(brut, 0).impot.toFixed(2)} (attendu ${attendu})`);
  }
  const p27 = lire('fr/maroc/impot-2027/index.html');
  // le calcul de la page est extrait et comparé aux deux calculs de référence sur une grille de salaires
  const code = p27.match(/function calc\(y, g, k\) \{[\s\S]*?\n        \}\n/)[0] + p27.match(/function brk\(x, lims, rates\) \{[\s\S]*?\n        \}\n/)[0];
  const calc = new Function(code + 'return calc;')();
  let ecarts = 0;
  for (let brut = 0; brut <= 1200000; brut += 1777) for (const k of [0, 1, 3, 6, 9]) {
    const a = calc(2026, brut, k), b = calc(2027, brut, k), r26 = ir(brut, k), r27 = ir27(brut, k);
    if (Math.abs(a.tax - r26.impot) > 1e-6 || Math.abs(a.net - (brut - r26.cotisations - r26.impot)) > 1e-6 || Math.abs(b.tax - r27.impot) > 1e-6 || Math.abs(b.net - r27.net) > 1e-6 || b.net < a.net - 1e-6) ecarts++;
  }
  verifier(ecarts === 0, `page 2027 : ${ecarts} écarts entre le calcul de la page et la référence (2026 et 2027), ou net 2027 inférieur au net 2026`);
  for (const [mensuel, gain] of [[6000, 195], [10000, 5312], [20000, 6000]]) {
    const a = ir(mensuel * 12, 0), b = ir27(mensuel * 12, 0), n26 = (mensuel * 12 - a.cotisations - a.impot) / 12;
    verifier(Math.round(b.net - (mensuel * 12 - a.cotisations - a.impot)) === gain && p27.includes(`>${fmt(n26)} MAD</td>`) && p27.includes(`>${fmt(b.net / 12)} MAD</td>`) && p27.includes(`>+${fmt(gain)} MAD</td>`), `page 2027 : exemple ${mensuel} MAD (${fmt(n26)} / ${fmt(b.net / 12)} / +${gain})`);
  }
  const seuil = (f) => { let a = 0, z = 300000; for (let i = 0; i < 60; i++) { const m = (a + z) / 2; if (f(m) > 0) z = m; else a = m; } return Math.floor(a / 12); };
  verifier(seuil((b) => ir27(b, 0).impot) === 8374 && seuil((b) => ir(b, 0).impot) === 5721 && p27.includes('environ 8 374 MAD brut par mois, contre 5 721 MAD en 2026'), 'page 2027 : seuils de non-imposition 8 374 / 5 721 MAD');
  verifier(p27.includes('7568 bis du 11 décembre 2026') && p27.includes('n° 60-26') && p27.includes('https://www.sgg.gov.ma/BO/FR/2873/2026/BO_7568-bis_fr.pdf'), 'page 2027 : source officielle (BO n° 7568 bis) absente');
  for (const f of ['fr/maroc/simulateur-impot-revenu/index.html', 'fr/maroc/simulateur-salaire-brut-net/index.html', 'fr/maroc/guide/index.html', 'fr/index.html'])
    verifier(lire(f).includes('href="/fr/maroc/impot-2027/"'), f + ' : lien vers la page 2027 absent');
}

// Année au choix dans les quatre simulateurs (assets/js/maroc-annee.js, 2026-12-24) : 2026 = constantes des pages,
// 2027 = loi de finances n° 60-26 (BO n° 7568 bis du 11 décembre 2026, relu le 2026-12-24), 2027 par défaut à partir
// du 1er janvier 2027. On exécute le calcul de chaque page (constantes, fonction de calcul et réglage d'année
// extraits du HTML) et on le compare aux deux calculs de référence ci-dessus.
{
  const { createRequire } = await import('node:module');
  const NS = createRequire(import.meta.url)(join(racine, 'assets/js/maroc-annee.js'));
  // bascule par la date : 31 décembre 2026 23 h 59 → 2026, 1er janvier 2027 0 h 00 → 2027
  verifier(NS.annee(new Date(2026, 11, 24)) === 2026 && NS.annee(new Date(2026, 11, 31, 23, 59, 59)) === 2026, 'année : 2026 jusqu\'au 31 décembre 2026');
  verifier(NS.annee(new Date(2027, 0, 1, 0, 0, 0)) === 2027 && NS.annee(new Date(2027, 5, 1)) === 2027 && NS.annee(new Date(2028, 0, 1)) === 2027, 'année : 2027 à partir du 1er janvier 2027');
  verifier(JSON.stringify(NS.avecSommeADeduire(NS.B[2026].tranches).map((t) => t.deduct)) === '[0,4000,10000,18000,22000,27400]', 'somme à déduire 2026');
  verifier(JSON.stringify(NS.avecSommeADeduire(NS.B[2027].tranches).map((t) => t.deduct)) === '[0,6000,14000,28000,33400]', 'somme à déduire 2027');
  const ir27 = (brut, k) => {
    const cotisations = Math.min(brut, 72000) * 0.0448 + brut * 0.0226;
    const imposable = Math.max(0, brut - cotisations - Math.min(brut * 0.45, 35000));
    let impot = 0, bas = 0;
    for (const [haut, taux] of [[60000, 0], [80000, 0.10], [100000, 0.20], [180000, 0.34], [Infinity, 0.37]]) { if (imposable > bas) impot += (Math.min(imposable, haut) - bas) * taux; bas = haut; }
    impot = Math.max(0, impot - Math.min(k * 700, 4200));
    return { impot, net: brut - cotisations - impot };
  };
  const ref = (annee, brut, k) => { if (annee === 2027) return ir27(brut, k); const r = ir(brut, k); return { impot: r.impot, net: brut - r.cotisations - r.impot }; };
  const entre = (page, a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error('repère introuvable : ' + a + ' … ' + b); return page.slice(i, j); };
  const reglage = (page) => page.match(/NS_MAROC\.brancher\((function \(p(?:, annee)?\) \{[\s\S]*?\n        \})\);/)[1];
  const faux = 'const document = { querySelectorAll: () => [], querySelector: () => null };';
  const pages = {
    'fr/maroc/simulateur-impot-revenu/index.html': (page) => new Function('NS_MAROC', `${faux}
      const state = { annualGross: 0, status: 'single', kids: 0 }; let sortie; const moneyFmt = { format: String }, formatWithSpaces = String;
      function updateUI(d) { sortie = d; } function trackTaxCalculation() {}
      ${entre(page, 'const CNSS_RATE = 0.0448;', '// State')}
      ${entre(page, 'function calculate() {', 'function updateUI(data) {')}
      const appliquer = ${reglage(page)};
      return (annee, brut, k) => { if (annee) appliquer(NS_MAROC.B[annee], annee); state.annualGross = brut; state.status = k ? 'married' : 'single'; state.kids = Math.max(0, k - 1); calculate(); return { impot: sortie.irNet, net: sortie.netAnnual }; };`)(NS),
    'fr/comparateur-salaire-france-maroc/index.html': (page) => new Function('NS_MAROC', `${faux}
      const state = { salaryInput: 0, salaryCurrency: 'MAD', period: 'annual', exchangeRate: 10.8, status: 'single', children: 0 }; function render() {}
      ${entre(page, 'const TAX_CONFIG = {', '// --- STATE ---')}
      ${entre(page, 'function calculateMorocco() {', '// --- UI UPDATER ---')}
      const appliquer = ${reglage(page)};
      return (annee, brut, k) => { if (annee) appliquer(NS_MAROC.B[annee], annee); state.salaryInput = brut; state.status = k ? 'married' : 'single'; state.children = Math.max(0, k - 1); const r = calculateMorocco(); return { impot: r.tax, net: r.net }; };`)(NS),
  };
  for (const f of ['fr/maroc/simulateur-salaire-brut-net/index.html', 'en/morocco/gross-to-net/index.html'])
    pages[f] = (page) => new Function('NS_MAROC', `${faux}
      let personnes = 0; function getDependents() { return personnes; } function updateFromBrutMensuel() {}
      ${entre(page, 'const CNSS_RATE = 0.0448;', '// === DOM ELEMENTS ===')}
      ${entre(page, 'function calculateNetFromBrut(brutAnnuelVal) {', 'function calculateBrutFromNet(')}
      const appliquer = ${reglage(page)};
      return (annee, brut, k) => { if (annee) appliquer(NS_MAROC.B[annee], annee); personnes = k; const r = calculateNetFromBrut(brut); return { impot: r.ir, net: r.net }; };`)(NS);
  for (const [f, fabriquer] of Object.entries(pages)) {
    const page = lire(f);
    verifier(page.includes('<script src="/assets/js/maroc-annee.js"></script>') && /<select id="ns-annee"[^>]*>\s*<option value="2026" selected>2026<\/option>\s*<option value="2027">2027<\/option>/.test(page) && page.includes('id="ns-annee-note"'), f + ' : choix d\'année absent ou sans 2026 par défaut dans le HTML');
    // null = page telle quelle (2026 sans passer par le réglage), puis 2027, puis retour à 2026 : le retour doit redonner 2026
    for (const [annee, attendu] of [[null, 2026], [2027, 2027], [2026, 2026], [2027, 2027]]) {
      const calcul = fabriquer(page);
      let ecarts = 0, exemple = '';
      for (let brut = 1777; brut <= 1200000; brut += 1777) for (const k of [0, 1, 3, 6, 9]) {
        const a = calcul(annee, brut, k), b = ref(attendu, brut, k);
        if (Math.abs(a.impot - b.impot) > 1e-6 || Math.abs(a.net - b.net) > 1e-6) { ecarts++; exemple = exemple || `${brut} MAD, ${k} pers. : ${a.net} ≠ ${b.net}`; }
      }
      verifier(ecarts === 0, `${f}, année ${annee || '2026 (page telle quelle)'} : ${ecarts} écarts avec la référence ${attendu} (${exemple})`);
    }
    // 10 000 MAD par mois sans charge : 106 843,68 en 2026, 112 156,16 en 2027 (calcul à la main plus haut)
    const c = fabriquer(page);
    verifier(Math.abs(c(null, 120000, 0).net - 106843.68) < 0.005 && Math.abs(c(2027, 120000, 0).net - 112156.16) < 0.005 && Math.abs(c(2026, 120000, 0).net - 106843.68) < 0.005, f + ' : 10 000 MAD par mois, 2026 puis 2027 puis 2026');
  }
}

if (!process.exitCode) console.log(`OK : ${n} vérifications IR Maroc (réduction pour charges de famille 600 / 3 600 MAD)`);
