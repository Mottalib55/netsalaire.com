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

if (!process.exitCode) console.log(`OK : ${n} vérifications IR Maroc (réduction pour charges de famille 600 / 3 600 MAD)`);
