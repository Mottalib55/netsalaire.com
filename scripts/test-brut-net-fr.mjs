#!/usr/bin/env node
/**
 * Tests du moteur brut → net France (assets/js/brut-net-fr.js) et des chiffres cités dans les pages
 * (RECETTE §17.4 et §22). Lancement : npm test.
 *
 * Cas chiffrés (sources relevées le 2026-10-31) :
 *  - SMIC 1 897,35 € brut → 1 501,94 € net : service-public.gouv.fr F2300 (net indicatif, 1er décembre 2026) ;
 *  - taux salariaux 2026 : service-public.gouv.fr F2302 ; 2 500 € brut non-cadre →
 *    2 500 × (1 − 11,31 % − 9,70 % × 98,25 %) = 1 978,99 € ; même résultat que salairebrutonet.com ;
 *  - 5 000 € brut : tranche 2 (8,64 % + 1,08 %) et CET 0,14 % au-delà de 4 005 €.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const M = require(join(racine, 'assets/js/brut-net-fr.js'));
const echecs = [];
const verifier = (ok, msg) => { if (!ok) echecs.push(msg); };
const netMensuel = (brut, statut) => M.brutVersNet(brut * 12, statut) / 12;
const proche = (a, b, tol = 0.005) => Math.abs(a - b) < tol;

// 1. Moteur
const CAS = [
  [1897.35, 'noncadre', 1501.94],
  [2500, 'noncadre', 1978.99],
  [2500, 'cadre', 1978.39],
  [3000, 'noncadre', 2374.79],
  [3000, 'cadre', 2374.07],
  [5000, 'noncadre', 3962.83],
  [5000, 'cadre', 3961.63],
];
for (const [brut, statut, attendu] of CAS) {
  const net = netMensuel(brut, statut);
  verifier(proche(net, attendu), `moteur : ${brut} € ${statut} → ${net.toFixed(2)} (attendu ${attendu})`);
}
verifier(proche(M.netVersBrut(1978.99 * 12, 'noncadre') / 12, 2500, 0.01), 'moteur : net → brut ne retrouve pas 2 500 €');
verifier(M.P.SMIC_MENSUEL_BRUT === 1897.35, 'paramètres : SMIC mensuel brut différent de 1 897,35 €');
// Impôt d'une personne seule (exemples de la page) : 2 500 € brut → 66 €/mois (même résultat que salairebrutonet.com)
verifier(Math.round(M.impotAnnuelUnePart(30000, 'noncadre') / 12) === 66, 'impôt : 2 500 € brut non-cadre devrait donner 66 €/mois');

// 2. Chiffres cités par la page du simulateur France
const page = readFileSync(join(racine, 'fr/france/simulateur-salaire-brut-net/index.html'), 'utf8').replace(/ |&nbsp;/g, ' ');
const arr = (x) => Math.round(x).toLocaleString('fr-FR').replace(/ | /g, ' ');
const cites = [
  [`2 770 EUR nets à un cadre`, netMensuel(3500, 'cadre')],
  [`près de 1 502 EUR nets`, netMensuel(1897.35, 'noncadre')],
  [`<strong>3 165 € net</strong>`, netMensuel(4000, 'cadre')],
  [`environ 2 968 € net mensuel pour un cadre`, netMensuel(3750, 'cadre')],
  [`>2 770 €</span>`, netMensuel(3500, 'cadre')],
  [`>3 962 €</span>`, netMensuel(5000, 'cadre')],
  [`>1 502 €</span>`, netMensuel(1897.35, 'noncadre')],
  [`>≈ 2 570 €</span>`, netMensuel(3500, 'cadre') - M.impotAnnuelUnePart(42000, 'cadre') / 12],
  [`>≈ 3 428 €</span>`, netMensuel(5000, 'cadre') - M.impotAnnuelUnePart(60000, 'cadre') / 12],
];
for (const [texte, valeur] of cites) {
  const chiffre = texte.match(/\d[\d ]*\d/)[0];
  verifier(page.includes(texte), `page : texte introuvable « ${texte} »`);
  verifier(chiffre === arr(valeur), `page : « ${texte} » alors que le moteur donne ${arr(valeur)}`);
}
verifier(!/COTIS_RATES|0\.22\b/.test(page), 'page : taux forfaitaire encore présent');
verifier(!/detail-chomage/.test(page), 'page : ligne de cotisation chômage salariale encore présente');

// 2 bis. Plafond de la Sécurité sociale 2027 (48 900 € par an, 4 075 € par mois : arrêté du 18 novembre 2026,
// JO du 28 novembre 2026, service-public.gouv.fr/entreprendre/actualites/A15386 lu le 2026-12-23).
// Le plafond 2027 ne sert que s'il est passé en argument ; les cas 2026 ci-dessus restent le comportement par défaut.
// À la main, 5 000 € brut : 70 € passent de la tranche 2 à la tranche 1, soit + 70 × 6,90 % (vieillesse plafonnée)
// + 70 × 4,01 % − 70 × 9,72 % (complémentaire) = + 0,833 € de cotisations, net − 0,83 €.
// 4 075 € : plus de tranche 2 ni de CET, soit 4,83 + 2,807 − 6,804 − 4 075 × 0,14 % = − 4,872 €, net + 4,87 €.
{
  const P27 = M.P.PSS_ANNUEL_2027;
  verifier(M.P.PSS_ANNUEL === 48060 && P27 === 48900 && P27 / 12 === 4075, 'paramètres : plafonds 2026 (48 060) et 2027 (48 900)');
  const net27 = (brut, statut) => M.brutVersNet(brut * 12, statut, P27) / 12;
  const e = (x) => x.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  verifier(proche(net27(5000, 'cadre') - netMensuel(5000, 'cadre'), -(70 * 0.069 + 70 * 0.0401 - 70 * 0.0972), 1e-6), 'plafond 2027 : écart à 5 000 € ≠ calcul à la main');
  verifier(proche(net27(4075, 'cadre') - netMensuel(4075, 'cadre'), -(70 * 0.069 + 70 * 0.0401 - 70 * 0.0972 - 4075 * 0.0014), 1e-6), 'plafond 2027 : écart à 4 075 € ≠ calcul à la main');
  for (const b of [1897.35, 2500, 4005]) verifier(net27(b, 'cadre') === netMensuel(b, 'cadre'), `plafond 2027 : ${b} € ne devrait pas changer`);
  verifier(M.brutVersNet(60000, 'cadre', undefined) === M.brutVersNet(60000, 'cadre') && M.cotisations(60000, 'cadre', M.P.PSS_ANNUEL).total === M.cotisations(60000, 'cadre').total, 'plafond absent = plafond 2026');
  const bloc = page.slice(page.indexOf('id="plafond-2027"'), page.indexOf('<!-- Pourquoi utiliser notre simulateur -->'));
  verifier(bloc.length > 500 && /4 005 € à <strong[^>]*>4 075 € au 1er janvier 2027<\/strong> \(48 900 € par an, 224 € par jour\)/.test(bloc) && bloc.includes('arrêté du 18 novembre 2026') && bloc.includes('Journal officiel du 28 novembre 2026'), 'page : bloc plafond 2027 absent ou valeurs différentes de l\'arrêté');
  for (const [brut, statut] of [[3000, 'noncadre'], [4075, 'cadre'], [5000, 'cadre'], [8000, 'cadre']]) {
    const a = netMensuel(brut, statut), z = net27(brut, statut), d = Math.round((z - a) * 100) / 100;
    const ecart = (d > 0 ? '+' : d < 0 ? '−' : '') + e(Math.abs(d));
    verifier(bloc.includes(`>${e(a)} €</td>`) && bloc.includes(`>${e(z)} €</td>`) && bloc.includes(`>${ecart} €</td>`), `page : ligne ${brut} € du tableau 2027 (${e(a)} / ${e(z)} / ${ecart})`);
  }
}

// 3. Plus aucune mention « sans pub » tant qu'AdSense est chargé
for (const f of ['fr/index.html', 'fr/faq/index.html']) {
  const s = readFileSync(join(racine, f), 'utf8');
  verifier(!/sans pub/i.test(s), `${f} : mention « sans pub » alors qu'AdSense est chargé`);
}

if (echecs.length) {
  console.log(echecs.map((e) => 'ÉCHEC ' + e).join('\n'));
  process.exit(1);
}
console.log(`OK : ${CAS.length} cas du moteur, ${cites.length} chiffres cités, plafond 2027, mentions publicitaires`);
