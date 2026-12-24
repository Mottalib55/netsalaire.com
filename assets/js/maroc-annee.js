/*
 * Millésime des simulateurs Maroc : barème de l'impôt sur le revenu 2026 ou 2027, au choix du visiteur,
 * 2027 par défaut à partir du 1er janvier 2027 (date de l'appareil du visiteur, aucune intervention à faire).
 * Utilisé par /fr/maroc/simulateur-impot-revenu/, /fr/maroc/simulateur-salaire-brut-net/,
 * /en/morocco/gross-to-net/ et /fr/comparateur-salaire-france-maroc/. Vérifié par scripts/test-ir-maroc.mjs.
 *
 * Les constantes 2026 restent écrites dans chaque page : sans ce fichier, ou avec « 2026 », le calcul est
 * exactement celui d'avant. Ce fichier ne porte que ce qui change avec l'année.
 *
 * Sources lues le 2026-12-24 :
 *  - 2027 : loi de finances n° 60-26 pour 2027, dahir n° 1-26-95 du 10 décembre 2026, Bulletin officiel
 *    n° 7568 bis du 11 décembre 2026, édition de traduction officielle
 *    (sgg.gov.ma/BO/FR/2873/2026/BO_7568-bis_fr.pdf) :
 *      CGI art. 247-XXXXVII-1 (page 2021), barème du 1er janvier au 31 décembre 2027 : exonération jusqu'à
 *      60 000 MAD, 10 % de 60 001 à 80 000, 20 % de 80 001 à 100 000, 34 % de 100 001 à 180 000, 37 % au-delà ;
 *      art. 59-I-A (page 2013) : frais professionnels 45 %, plafond 35 000 MAD (B abrogé) ;
 *      art. 74-I (page 2013) : 700 MAD par personne à charge, plafond 4 200 MAD ;
 *      art. 7-IV-11° et 14° de la loi (page 2033) : revenus acquis à compter du 1er janvier 2027.
 *  - 2026 : valeurs des pages (barème LF 2025, 600 / 3 600 MAD LF 2026), non modifiées ici.
 *  - CNSS et AMO (4,48 % jusqu'à 6 000 MAD par mois, 2,26 %) : la loi de finances 2027 ne les modifie pas ;
 *    ils restent dans les pages, identiques les deux années. ACAPS, lu le 2026-12-24 : prestations à court
 *    terme 1,57 % et à long terme 11,89 % du salaire plafonné à 6 000 dirhams, un tiers à la charge du salarié ;
 *    AMO 4,52 % « réparti à part égale ». cnss.ma était injoignable ce jour-là (voir echeances.json).
 *
 * shortcut: seuls 2026 et 2027 sont connus ici ; le barème change encore au 1er janvier 2028 (même article
 * 247-XXXXVII) : ajouter 2028 avant cette date (ligne dans echeances.json).
 */
(function (racine) {
    'use strict';

    // tranches : [plafond de la tranche, taux]
    var B = {
        2026: {
            tranches: [[40000, 0], [60000, 0.10], [80000, 0.20], [100000, 0.30], [180000, 0.34], [Infinity, 0.37]],
            fraisBas: 0.35, fraisHaut: 0.25, fraisSeuil: 78000, fraisPlafond: 35000,
            famille: 600, famillePlafond: 3600
        },
        2027: {
            tranches: [[60000, 0], [80000, 0.10], [100000, 0.20], [180000, 0.34], [Infinity, 0.37]],
            fraisBas: 0.45, fraisHaut: 0.45, fraisSeuil: 78000, fraisPlafond: 35000,
            famille: 700, famillePlafond: 4200
        }
    };

    function annee(date) {
        return (date || new Date()) >= new Date(2027, 0, 1) ? 2027 : 2026;
    }

    // Même barème avec la « somme à déduire » (impôt = revenu × taux − somme), forme utilisée par trois pages.
    function avecSommeADeduire(tranches) {
        var somme = 0;
        return tranches.map(function (t, i) {
            // arrondi au dirham : 60 000 × (0,20 − 0,10) donne 6 000,000000000001 en virgule flottante
            if (i > 0) somme = Math.round(somme + tranches[i - 1][0] * (t[1] - tranches[i - 1][1]));
            return { limit: t[0], rate: t[1], deduct: somme };
        });
    }

    var NOTES = {
        fr: {
            2026: 'Calcul avec le barème 2026 (revenus de 2026). Pour les revenus acquis à partir du 1er janvier 2027, choisissez 2027.',
            2027: 'Calcul avec le barème 2027 (loi de finances n°\u00a060-26, Bulletin officiel du 11\u00a0décembre 2026), pour les revenus acquis à partir du 1er janvier 2027. CNSS et AMO : taux en vigueur. Les textes de cette page décrivent 2026.'
        },
        en: {
            2026: 'Calculated with the 2026 brackets (income earned in 2026). For income earned from 1 January 2027, choose 2027.',
            2027: 'Calculated with the 2027 brackets (Finance Law no.\u00a060-26, Official Bulletin of 11 December 2026), for income earned from 1 January 2027. CNSS and AMO: rates in force. The text on this page describes 2026.'
        }
    };

    // Relie le choix d'année de la page (#ns-annee, note #ns-annee-note) au simulateur.
    // appliquer(parametres, annee) pose les valeurs de l'année dans la page puis relance son calcul.
    // Année 2026 au chargement : rien n'est appelé, la page garde ses constantes.
    function brancher(appliquer) {
        var choix = document.getElementById('ns-annee'), note = document.getElementById('ns-annee-note');
        if (!choix) return;
        var langue = (document.documentElement.lang || 'fr').slice(0, 2) === 'en' ? 'en' : 'fr';
        function poser(a) {
            choix.value = String(a);
            if (note) note.textContent = NOTES[langue][a];
            appliquer(B[a], a);
        }
        choix.addEventListener('change', function () { poser(choix.value === '2027' ? 2027 : 2026); });
        if (annee() === 2027) poser(2027);
    }

    var api = { B: B, annee: annee, avecSommeADeduire: avecSommeADeduire, brancher: brancher };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    racine.NS_MAROC = api;
})(typeof window !== 'undefined' ? window : globalThis);
