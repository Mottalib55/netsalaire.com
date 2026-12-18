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
  verifier(proche(bas.are, 1000 * 12 / 365 * 0.70), '1 000 € : plafond de 70 % du SJR');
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
  verifier(proche(m.minimum, 16.065) && proche(m.are, 14), 'minimum proratisé (16,07 €) puis plafond de 70 % du SJR');
}

// 5. Dégressivité : moins de 55 ans, au-delà de 92,57 € par jour, −30 % après 182 jours, plancher 92,57 €
{
  const r = calc({ salaireMensuel: 8000 });
  const are = 8000 * 12 / 365 * 0.57;
  verifier(proche(r.are, are) && proche(r.areDegressive, are * 0.7), '8 000 € : allocation réduite de 30 % au 7e mois');
  verifier(proche(r.total, are * 182 + are * 0.7 * (548 - 182), 0.5), '8 000 € : total avec dégressivité');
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

// 8. Page : plus de durée forcée, de promesse de délai de carence ni de montant envoyé aux mesures d'audience
{
  const page = readFileSync(join(racine, 'fr/france/simulateur-chomage-are/index.html'), 'utf8');
  verifier(!/Math\.max\(6/.test(page), 'page : la durée de travail est encore forcée à 6');
  verifier(!/carence\./.test(page.slice(0, 3000)), 'page : la description promet encore un délai de carence');
  verifier(!/75(\s|&nbsp;)?% du (SJR|salaire journalier)/.test(page), 'page : plafond de 75 % encore cité (70 % depuis le 1er avril 2025)');
  verifier(page.includes('/assets/js/are-fr.js'), 'page : moteur are-fr.js non chargé');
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

if (echecs.length) {
  console.log(echecs.map((e) => 'ÉCHEC ' + e).join('\n'));
  process.exit(1);
}
console.log(`OK : ${n} vérifications ARE (durée, montant, temps partiel, dégressivité, net, mode détaillé, page)`);
