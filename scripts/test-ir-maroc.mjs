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
verifier(guide.includes(`${fmt(g.netMensuel)} MAD`) && guide.includes('+ 150 MAD'), `guide : exemple 15 000 MAD marié 2 enfants, net ${fmt(g.netMensuel)}`);

for (const [f, page] of [['impôt', impot], ['guide', guide], ['comparateur', comparateur], ['brut-net', lire('fr/maroc/simulateur-salaire-brut-net/index.html')], ['en', lire('en/morocco/gross-to-net/index.html')]])
  verifier(!/\b500 ?(MAD|DH)[^.<]{0,40}(personne|charge|dependent|enfant|pers\b)/i.test(page) && !/(charge|dependent|enfants?)[^.<]{0,40}3[ ,]?000 MAD/i.test(page), f + ' : ancienne réduction (500 / 3 000 MAD) encore citée');

if (!process.exitCode) console.log(`OK : ${n} vérifications IR Maroc (réduction pour charges de famille 600 / 3 600 MAD)`);
