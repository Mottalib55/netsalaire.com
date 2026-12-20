#!/usr/bin/env node
/**
 * Tests du moteur ARE (assets/js/are-fr.js) et de la page /fr/france/simulateur-chomage-are/.
 * Lancement : npm test. Entrées fictives. Règles et dates : voir l'en-tête de are-fr.js.
 * Chaque cas : entrées, règle, résultat attendu ; l'écart toléré est d'un centime (arrondi d'affichage).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const A = createRequire(import.meta.url)(join(racine, 'assets/js/are-fr.js'));
const echecs = [];
let n = 0;
const verifier = (ok, msg) => { n++; if (!ok) echecs.push(msg); };
const proche = (a, b, tol = 0.006) => Math.abs(a - b) < tol;
const base = { salaireMensuel: 1500, mois: 24, age: 'moins53', temps: 'plein', quotite: NaN, profil: 'general', detail: null, csg: 'normal', tauxImpot: NaN };
const calc = (e) => A.calculer({ ...base, ...e });
const champs = (r) => r.erreurs.map((e) => e.champ).join(',');

// 1. Durée de travail : la saisie n'est jamais remplacée, l'éligibilité n'est pas supposée
for (const mois of [4, 5]) {
  const r = calc({ mois });
  verifier(r.erreurs.length === 0 && r.eligible === false && r.dureeJours === undefined && r.total === undefined,
    `${mois} mois, cas général : aucun droit ni durée ne doit être annoncé`);
}
verifier(calc({ mois: 6 }).eligible === true && calc({ mois: 6 }).dureeJours === 182, '6 mois : 183 j × 0,75 = 138 j, minimum 182 jours');
verifier(calc({ mois: 5, profil: 'saisonnier' }).dureeJours === 152, 'saisonnier, 5 mois : minimum 152 jours');
verifier(calc({ mois: 5, profil: 'primo' }).dureeJours === 152, 'primo-entrant, 5 mois : minimum 152 jours');
verifier(calc({ mois: 4, profil: 'primo' }).eligible === false, 'primo-entrant, 4 mois : droit non établi');
verifier(champs(calc({ mois: NaN })) === 'mois', 'durée vide : erreur sur le champ, pas de résultat');
verifier(champs(calc({ mois: -3 })) === 'mois', 'durée négative : erreur sur le champ');
verifier(champs(calc({ mois: 0 })) === 'mois', 'durée nulle : erreur sur le champ');
verifier(champs(calc({ mois: 30 })) === 'mois', 'moins de 55 ans, 30 mois : hors période de 24 mois');
verifier(calc({ mois: 30, age: '53-54' }).erreurs.length === 0, '55-56 ans, 30 mois : dans la période de 36 mois');
verifier(champs(calc({ mois: 37, age: '55plus' })) === 'mois', '57 ans et plus, 37 mois : hors période de 36 mois');
verifier(champs(calc({ salaireMensuel: NaN })) === 'salaire', 'salaire vide : erreur sur le champ');
verifier(champs(calc({ salaireMensuel: 0 })) === 'salaire', 'salaire nul : erreur, pas de NaN');

// 2. Durée des droits en jours : jours calendaires × 0,75, bornes par âge (548 / 685 / 822)
const DUREES = [
  ['moins53', 12, 274], ['moins53', 18, 411], ['moins53', 24, 548],
  ['53-54', 24, 548], ['53-54', 30, 685], ['53-54', 36, 685],
  ['55plus', 24, 548], ['55plus', 36, 822],
];
for (const [age, mois, jours] of DUREES) {
  const r = calc({ age, mois });
  verifier(r.dureeJours === jours, `durée : ${age}, ${mois} mois → ${r.dureeJours} j (attendu ${jours})`);
}
verifier(proche(calc({ mois: 12 }).total, 33.10 * 274, 1), 'total : allocation journalière × jours, sans mois arrondis');

// 3. Montant journalier : 1 500 € brut → SJR 49,32 €, 40,4 % + 13,18 € = 33,10 €, soit 993 € par mois
{
  const r = calc({});
  verifier(proche(r.sjr, 49.32) && proche(r.are, 33.10, 0.01) && Math.round(r.areMois) === 993, `1 500 € temps plein : ${r.are.toFixed(2)} €/j`);
  const haut = calc({ salaireMensuel: 3000 });
  verifier(proche(haut.are, 3000 * 12 / 365 * 0.57), '3 000 € : 57 % du SJR');
  const bas = calc({ salaireMensuel: 1000 });
  verifier(proche(bas.are, 1000 * 12 / 365 * 0.75) && Math.round(bas.areMois) === 740, '1 000 € : plafond de 75 % du SJR, 740 € par mois');
  // Tableau Unédic « Paramètres utiles avril 2026 » p. 23 : 75 % sous 1 303,05 €, allocation minimale au-dessus
  verifier(proche(calc({ salaireMensuel: 1303 }).are, 32.13, 0.01) && proche(calc({ salaireMensuel: 1350 }).are, 32.13), '1 303 € et 1 350 € : allocation minimale 32,13 €');
}

// 4. Temps partiel : partie fixe et minimum proratisés, salaire non réduit
{
  const p50 = calc({ temps: 'partiel', quotite: 50, age: '55plus', mois: 36 });
  const p80 = calc({ temps: 'partiel', quotite: 80, age: '55plus', mois: 36 });
  const p100 = calc({ age: '55plus', mois: 36 });
  verifier(proche(p50.sjr, p100.sjr), 'temps partiel : le salaire saisi n\'est pas réduit');
  verifier(proche(p50.are, 28.11, 0.01), `50 % : 57 % du SJR l'emporte, 28,11 € (obtenu ${p50.are.toFixed(2)})`);
  verifier(proche(p80.are, 49.315 * 0.404 + 13.18 * 0.8, 0.01), `80 % : 40,4 % + 10,54 € = 30,47 € (obtenu ${p80.are.toFixed(2)})`);
  verifier(proche(p100.are, 33.10, 0.01), '100 % : 33,10 €');
  verifier(p50.are < p80.are && p80.are < p100.are, 'temps partiel : 50 % < 80 % < 100 % à 1 500 € brut');
  verifier(champs(calc({ temps: 'partiel', quotite: NaN })) === 'quotite', 'temps partiel sans quotité : la quotité est demandée');
  const m = A.montant(20, 0.5);
  verifier(proche(m.minimum, 16.065) && proche(m.are, 15), 'minimum proratisé (16,07 €) puis plafond de 75 % du SJR');
}

// 5. Dégressivité : moins de 55 ans, au-delà de 92,57 € par jour, −30 % après 182 jours, plancher 92,57 €
{
  const r = calc({ salaireMensuel: 8000 });
  const are = 8000 * 12 / 365 * 0.57;
  verifier(proche(r.are, are) && proche(r.areDegressive, are * 0.7), '8 000 € : allocation réduite de 30 % au 7e mois');
  verifier(proche(r.total, are * 182 + are * 0.7 * (548 - 182), 2), '8 000 € : total avec dégressivité');
  verifier(calc({ salaireMensuel: 8000, age: '53-54' }).areDegressive === null, '55 ans et plus : pas de dégressivité');
  verifier(calc({ salaireMensuel: 3000 }).areDegressive === null, '3 000 € : pas de dégressivité');
  const plancher = calc({ salaireMensuel: 5500 });
  verifier(proche(plancher.areDegressive, 92.57), '5 500 € : plancher de 92,57 € par jour');
}

// 6. Net : exemples de la fiche Unédic « Retenues sociales » (à un centime près, la fiche tronque)
{
  // La fiche date d'avant le SMIC du 1er décembre 2026 : ses exemples se vérifient avec le seuil de 61 €.
  const seuil = A.P.SEUIL_CSG;
  A.P.SEUIL_CSG = 61;
  const ex1 = A.net(70.40, 120, 'normal', NaN);
  verifier(proche(ex1.retraite, 3.60) && proche(ex1.csg, 4.07, 0.011) && proche(ex1.crds, 0.33), 'Unédic ex. 1 : 3,60 / 4,06 / 0,33');
  verifier(proche(ex1.avantImpot, 62.41, 0.011), `Unédic ex. 1 : net 62,41 € (obtenu ${ex1.avantImpot.toFixed(2)})`);
  const ex2 = A.net(39.90, 70, 'normal', NaN);
  verifier(proche(ex2.retraite, 2.10) && ex2.csg === 0 && ex2.crds === 0 && proche(ex2.avantImpot, 37.80), 'Unédic ex. 2 : retraite seule, 37,80 €');
  A.P.SEUIL_CSG = seuil;
  const borne = A.net(66, 100, 'normal', NaN);
  verifier(proche(borne.avantImpot, 62.55) && borne.csg > 0, 'CSG écrêtée : le net ne passe pas sous le SMIC journalier (62,55 €)');
  const min = A.net(33.10, 49.315, 'normal', NaN);
  verifier(proche(min.retraite, 0.97) && proche(min.avantImpot, 32.13), 'retraite : ne descend pas sous 32,13 €');
  verifier(A.net(80, 120, 'exonere', NaN).avantImpot > A.net(80, 120, 'normal', NaN).avantImpot, 'exonéré de CSG : net supérieur');
  const pas = A.net(80, 120, 'normal', 0.05);
  verifier(pas.apresImpot < pas.avantImpot && pas.impot > 0, 'prélèvement à la source appliqué au taux saisi');
  verifier(ex1.apresImpot === null, 'sans taux saisi : aucun impôt supposé');
  verifier(calc({ csg: null }).net.length === 2 && calc({ csg: 'reduit' }).net.length === 1, 'CSG inconnue : fourchette, sinon une valeur');
}

// 7. Mode détaillé : contrats discontinus (exemple Unédic : 303 jours sous contrat, 212 sans → 515 jours retenus)
{
  const r = calc({ detail: { salaires: 30000, joursContrat: 303, joursSans: 212 } });
  verifier(proche(r.sjr, 30000 / 515) && r.dureeJours === Math.ceil(515 * 0.75), `détaillé : SJR et durée sur 515 jours (${r.dureeJours} j)`);
  const cap = calc({ detail: { salaires: 30000, joursContrat: 200, joursSans: 400 } });
  verifier(proche(cap.sjr, 30000 / 340), 'détaillé : jours sans contrat retenus dans la limite de 70 %');
  verifier(calc({ detail: { salaires: 9000, joursContrat: 150, joursSans: 0 } }).eligible === false, 'détaillé : 150 jours calendaires ≈ 107 jours travaillés, droit non établi');
  verifier(champs(calc({ detail: { salaires: NaN, joursContrat: NaN, joursSans: NaN } })) === 'detail-salaires,detail-jours,detail-sans', 'détaillé : champs vides signalés');
  verifier(champs(calc({ detail: { salaires: 9000, joursContrat: 700, joursSans: 100 } })) === 'detail-jours', 'détaillé : hors période de référence');
}

// 7 bis. Reprise d'activité : exemple de la fiche Unédic (SJR 100 €, allocation 57 €, salaire repris 2 100 € → 4 jours, 228 €)
{
  const ex = A.reprise(57, 100, 2100);
  verifier(ex.jours === 4 && proche(ex.are, 228) && proche(ex.total, 2328) && !ex.plafonne, `reprise Unédic : ${ex.jours} jours, ${ex.are} €`);
  verifier(A.reprise(57, 100, 0).jours === 30, 'reprise : sans salaire, 30 jours payés');
  verifier(A.reprise(57, 100, 5000).jours === 0, 'reprise : salaire élevé, aucun jour payé, jamais de montant négatif');
  const haut = A.reprise(57, 60, 1500); // cas d'école : le plafond ne joue pas avec les taux habituels
  verifier(haut.total <= haut.plafond + 0.005 && haut.plafonne, 'reprise : salaire + allocation plafonnés au salaire de référence');
}

// 7 ter. Recette : comparaison avec le simulateur France Travail « Perte d'un emploi salarié », relevée le 2026-12-18.
// Entrées fictives : né(e) le 15/06/1990, un seul contrat à 35 h terminé le 30/11/2026 (fin de CDD), sans congés payés
// ni suspension, hors Alsace-Moselle, déjà indemnisé(e) dans les 20 ans. Résultat officiel : net pour 30 jours, durée.
// Écart constaté : 0,00 € et 0 jour sur les six cas. Non comparés : 4 mois de travail, temps partiel à 50 %, 55 ans et plus.
{
  const FT = [
    // [brut mensuel, mois travaillés, quotité, net officiel pour 30 jours, durée officielle]
    [1500, 24, 100, 963.9, 548],
    [1500, 6, 100, 963.9, 182],
    [1500, 24, 80, 914.1, 548],   // 28 h par semaine
    [3500, 24, 100, 1864.2, 548], // sous le SMIC journalier après retenue retraite : ni CSG ni CRDS
    [4000, 24, 100, 1989.9, 548],
    [8000, 24, 100, 3980.4, null], // l'officiel affiche 182 jours à taux plein avant dégressivité
  ];
  for (const [brut, mois, quotite, netOfficiel, dureeOfficielle] of FT) {
    const r = calc({ salaireMensuel: brut, mois, temps: quotite < 100 ? 'partiel' : 'plein', quotite });
    const netMois = Math.round(r.net[0].avantImpot * 30 * 10) / 10;
    verifier(proche(netMois, netOfficiel, 0.051), `France Travail ${brut} €, ${mois} mois, ${quotite} % : net ${netMois} (officiel ${netOfficiel})`);
    if (dureeOfficielle) verifier(r.dureeJours === dureeOfficielle, `France Travail ${brut} €, ${mois} mois : ${r.dureeJours} jours (officiel ${dureeOfficielle})`);
  }
}

// 8. Page : plus de durée forcée, de promesse de délai de carence ni de montant envoyé aux mesures d'audience
{
  const page = readFileSync(join(racine, 'fr/france/simulateur-chomage-are/index.html'), 'utf8');
  verifier(!/Math\.max\(6/.test(page), 'page : la durée de travail est encore forcée à 6');
  verifier(!/carence\./.test(page.slice(0, 3000)), 'page : la description promet encore un délai de carence');
  verifier(!/70(\s|&nbsp;)?% du (SJR|salaire journalier)/.test(page), 'page : plafond de 70 % cité (l\'Unédic et France Travail écrivent 75 %)');
  verifier(page.includes('/assets/js/are-fr.js'), 'page : moteur are-fr.js non chargé');
  verifier(!/salaire-annuel|salaire-slider/.test(page), 'page : il reste plusieurs champs de salaire modifiables');
  verifier(!/\.value = formatNumber\(/.test(page), 'page : un champ est encore réécrit pendant la frappe');
  for (const f of ['fr/france/simulateur-chomage-are', 'fr/france/simulateur-salaire-brut-net', 'fr/france/simulateur-apl',
    'fr/france/simulateur-impot-revenu', 'fr/france/simulateur-indemnite-kilometrique', 'fr/france/creche-tarifs',
    'fr/maroc/simulateur-salaire-brut-net', 'fr/maroc/simulateur-impot-revenu']) {
    const s = readFileSync(join(racine, f, 'index.html'), 'utf8');
    verifier(!/gtag\('event'/.test(s) && !/event_label|'value'\s*:/.test(s), `${f} : un événement transmet encore une saisie`);
    verifier(s.includes('/assets/js/mesure.js') && s.includes('G-Z328SB8DZ8'), `${f} : mesure.js ou GA4 absent`);
  }
  for (const f of ['fr/france/simulateur-impot-revenu', 'en/france/income-tax']) {
    const s = readFileSync(join(racine, f, 'index.html'), 'utf8');
    verifier(!/pathname \+ '\?' \+ params/.test(s), `${f} : les revenus sont encore écrits dans l'adresse`);
  }
}

// Différés et délai d'attente : exemples des fiches Unédic « Différé congés payés » (26 août 2026) et
// « Différé d'indemnisation spécifique » (5 octobre 2026).
{
  const j = (fin, n) => { const d = new Date(fin[0], fin[1] - 1, fin[2] + n); return `${d.getDate()}/${d.getMonth() + 1}`; };
  let d = A.differes(38, 646, 0, false); // ICCP 646 € ÷ SJR 38 € = 17 jours, + 7 = 24 ; 1er décembre + 24 jours = 25 décembre
  verifier(d.conges === 17 && d.specifique === 0 && d.attente === 7 && d.total === 24 && j([2026, 12, 1], d.total) === '25/12', `différé congés payés Unédic : ${JSON.stringify(d)}`);
  d = A.differes(38, 0, 1372, false); // 1 372 ÷ 111,8 = 12 jours ; 1er novembre + 12 + 7 = 20 novembre
  verifier(d.specifique === 12 && d.total === 19 && j([2026, 11, 1], d.total) === '20/11', `différé spécifique Unédic : ${JSON.stringify(d)}`);
  verifier(A.differes(50, 0, 0, false).total === 7, 'sans indemnité : seul le délai d\'attente de 7 jours');
  verifier(A.differes(50, NaN, NaN, false).total === 7 && A.differes(50, -100, -5, true).total === 7, 'champs vides ou négatifs : 7 jours');
  verifier(A.differes(50, 5000, 0, false).conges === 30, 'différé congés payés plafonné à 30 jours');
  verifier(A.differes(50, 0, 50000, false).specifique === 150 && A.differes(50, 0, 50000, true).specifique === 75, 'différé spécifique plafonné à 150 jours, 75 pour motif économique');
  verifier(A.differes(50, 0, 111.8 * 150, false).specifique === 150 && A.differes(50, 0, 111.8 * 149.99, false).specifique === 149, 'bornes du différé spécifique');
  verifier(A.differes(50, 1500, 16770, false).total === 30 + 150 + 7, 'cumul des trois délais : 187 jours');
  verifier(j([2026, 12, 20], 24) === '13/1', 'date : passage d\'année');
  // Avis du 2026-12-20 : dates civiles, délai d'attente seul (7 jours), compté comme les exemples Unédic (fin + total).
  // Le testeur attend fin + 8 (1er jour après les 7 jours) ; les deux fiches Unédic datent l'indemnisation à fin + total
  // (1er décembre + 24 jours = 25 décembre) : on garde la règle de la source, voir le rapport « À décider ».
  const t7 = A.differes(50, 0, 0, false).total;
  verifier(j([2026, 2, 28], t7) === '7/3', 'fin le 28/02/2026 + 7 jours = 7 mars');
  verifier(j([2026, 1, 31], t7) === '7/2', 'fin le 31/01 + 7 jours = 7 février');
  verifier(j([2026, 12, 31], t7) === '7/1', 'fin le 31/12/2026 + 7 jours = 7 janvier 2027');
  verifier(j([2028, 2, 28], t7) === '6/3' && j([2028, 2, 29], t7) === '7/3', 'année bissextile 2028 : 28/02 → 6 mars, 29/02 → 7 mars');
  const page = readFileSync(join(racine, 'fr/france/simulateur-chomage-are/index.html'), 'utf8');
  verifier(page.includes('111,8') && page.includes('id="debut-date"') && !page.includes('Ne sont pas calculés : le délai d\'attente'), 'page ARE : bloc « Quand commence le versement ? » absent ou ancien avertissement resté');
}

// 10. Saisie de la page ARE : même parseur que les autres simulateurs (assets/js/saisie.js)
{
  const page = readFileSync(join(racine, 'fr/france/simulateur-chomage-are/index.html'), 'utf8');
  verifier(page.includes('/assets/js/saisie.js'), 'page ARE : parseur partagé saisie.js non chargé');
  const g = {}; new Function('globalThis', readFileSync(join(racine, 'assets/js/saisie.js'), 'utf8'))(g);
  const code = /function lireSaisie[\s\S]*?function parseNumber[\s\S]*?\n {8}\}/.exec(page);
  verifier(!!code, 'page ARE : fonctions lireSaisie / parseNumber introuvables');
  if (code) {
    const { parseNumber, lireSaisie } = new Function('NSSaisie', code[0] + '; return { parseNumber, lireSaisie };')(g.NSSaisie);
    const CAS = [['1 500', 1500], ['1\u00a0500,50', 1500.5], ['2 500,50 €', 2500.5], ['1500.50', 1500.5], ['1.234,56', 1234.56],
                 ['7,5 %', 7.5], ['7.5', 7.5], ['24', 24], ['0', 0], ['1.500', NaN], ['-1500', NaN], ['−3', NaN], ['', NaN], ['abc', NaN]];
    for (const [s, att] of CAS) {
      const v = parseNumber(s);
      verifier(Number.isNaN(att) ? Number.isNaN(v) : v === att, `page ARE : parseNumber(${JSON.stringify(s)}) = ${v}, attendu ${att}`);
    }
    verifier(lireSaisie('1.500').code === 'ambigu' && g.NSSaisie.messages.fr.ambigu.includes('ambigu'), 'page ARE : « 1.500 » doit être signalé comme ambigu');
    verifier(lireSaisie('-1500').code === 'negatif', 'page ARE : signe moins signalé comme tel');
  }
}

if (echecs.length) {
  console.log(echecs.map((e) => 'ÉCHEC ' + e).join('\n'));
  process.exit(1);
}
console.log(`OK : ${n} vérifications ARE (durée, montant, temps partiel, dégressivité, net, mode détaillé, page)`);
