// Parseur partagé des montants (assets/js/saisie.js) : cas paramétrés par langue.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const g = {}; new Function('globalThis', readFileSync(join(racine, 'assets/js/saisie.js'), 'utf8'))(g);
const { lire, ecrire } = g.NSSaisie;
const cas = [
  ['fr', '2 500,50', 2500.5], ['fr', '2\u00a0500,50', 2500.5], ['fr', '2\u202f500,50', 2500.5], ['fr', '2\u2009500,50', 2500.5],
  ['fr', '2500.50', 2500.5], ['fr', '2500', 2500], ['fr', '0', 0], ['fr', '12,50', 12.5], ['fr', '2 500,50 €', 2500.5],
  ['fr', '1.234.567', 1234567], ['fr', '1.234,56', 1234.56], ['fr', '2 500,', 2500], ['fr', '10 000 MAD', 10000],
  ['fr', '2.500', 'ambigu'], ['fr', '-1500', 'negatif'], ['fr', '−1500', 'negatif'], ['fr', '-', 'negatif'], ['fr', 'abc', 'format'],
  ['fr', '1,2,3', 'format'], ['fr', '', 'vide'], ['fr', '   ', 'vide'], ['fr', '2,5,0', 'format'],
  ['en', '2500.50', 2500.5], ['en', '2,500.50', 2500.5], ['en', '2,500', 2500], ['en', '2500,50', 2500.5], ['en', '1,234,567', 1234567],
  ['en', '-1500', 'negatif'], ['en', '2,50,0', 'format'], ['en', '5000000', 5000000],
  ['es', '2.500,50', 2500.5], ['es', '2.500', 2500], ['es', '2500,5', 2500.5], ['es', '-1500', 'negatif'],
];
let echecs = 0;
for (const [l, s, attendu] of cas) {
  const r = lire(s, l);
  const ok = typeof attendu === 'number' ? r.etat === 'ok' && r.valeur === attendu : r.code === attendu && r.valeur === null;
  if (!ok) { echecs++; console.log(`ÉCHEC lire(${JSON.stringify(s)}, ${l}) = ${JSON.stringify(r)}, attendu ${attendu}`); }
}
// 2 500,50 × 12 = 30 006 ; écriture : centimes gardés seulement s'il y en a
const v = lire('2 500,50', 'fr').valeur;
const ecr = [[v * 12, 'fr', '30 006'], [v, 'fr', '2 500,50'], [v, 'en', '2,500.50'], [v, 'es', '2.500,50'], [1234567, 'fr', '1 234 567'], [0, 'fr', '0'], [12.5, 'fr', '12,50']];
for (const [n, l, attendu] of ecr) if (ecrire(n, l) !== attendu) { echecs++; console.log(`ÉCHEC ecrire(${n}, ${l}) = ${ecrire(n, l)}, attendu ${attendu}`); }
// Aller-retour : ce qu'on écrit se relit à l'identique
for (const l of ['fr', 'en', 'es']) for (const n of [0, 12.5, 2500.5, 30006, 1234567.89]) if (lire(ecrire(n, l), l).valeur !== n) { echecs++; console.log(`ÉCHEC aller-retour ${n} ${l}`); }
if (echecs) process.exit(1);
console.log(`Saisie : ${cas.length + ecr.length + 15} vérifications, toutes bonnes.`);
