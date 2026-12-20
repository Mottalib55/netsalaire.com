/*
 * Moteur de l'allocation d'aide au retour à l'emploi (ARE), fins de contrat à compter du 1er avril 2025.
 * Utilisé par /fr/france/simulateur-chomage-are/ et vérifié par scripts/test-are-fr.mjs.
 *
 * Sources (relevées le 2026-12-18) :
 *  - service-public.gouv.fr F38881 (vérifié le 23 juillet 2026) : 40,4 % du SJR + partie fixe ou 57 % du SJR,
 *    allocation minimale, 130 jours ou 910 heures sur 24 mois (36 mois dès 55 ans),
 *    durées maximales 548 / 685 / 822 jours, 30 jours payés par mois, dégressivité de 30 % au 7e mois ;
 *  - unedic.org, fiche « Allocation d'aide au retour à l'emploi » (mise à jour le 5 octobre 2026) : durée =
 *    jours calendaires du premier au dernier contrat, jours non travaillés retenus dans la limite de 70 %
 *    des jours travaillés, coefficient 0,75, minimum 182 jours (152 pour les saisonniers), âges appréciés à
 *    la fin du contrat, dégressivité au-delà de 92,57 € par jour avant 55 ans, temps partiel = heures
 *    travaillées / heures d'un temps plein ;
 *  - unedic.org, « Paramètres utiles avril 2026 » p. 5 et 23, et francetravail.fr (relus le 2026-12-19) : allocation
 *    « dans la limite de 75 % du SJR ». La fiche service-public F38881 écrit 70 % : elle n'est pas suivie ;
 *  - unedic.org, communiqué du 30 juin 2026 : pas de revalorisation au 1er juillet 2026, donc allocation
 *    minimale 32,13 € et partie fixe 13,18 € (montants du 1er juillet 2025) ;
 *  - unedic.org, « Une condition d'accès assouplie pour les primo-entrants » (1er avril 2026) : 108 jours ou
 *    758 heures et 152 jours d'indemnisation au minimum, fins de contrat à compter du 1er avril 2026 ;
 *  - unedic.org, fiche « Retenues sociales sur les allocations » (mise à jour le 13 octobre 2026) : retraite
 *    complémentaire 3 % du SJR sans descendre sous 32,13 €, CSG 6,2 % et CRDS 0,5 % sur 98,25 % de
 *    l'allocation après retraite, pas de CSG ni de CRDS sous le SMIC journalier ;
 *  - francetravail.fr, « Comment est calculé le montant de mon allocation ? » : partie fixe et allocation
 *    minimale proratisées en cas de temps partiel.
 *
 * shortcut: le seuil d'exonération CSG/CRDS est déduit du SMIC horaire du 1er décembre 2026 (12,51 € × 35 / 7) ;
 * l'Unédic publiait 61 € au 1er janvier 2026. À remplacer par le chiffre publié dès qu'il paraît.
 * Le simulateur France Travail, le 2026-12-18, ne retient ni CSG ni CRDS sur 62,14 € par jour : le seuil dépasse bien 62,14 €.
 */
(function (racine) {
    'use strict';

    var P = {
        ARE_MIN: 32.13,
        PARTIE_FIXE: 13.18,
        TAUX_1: 0.57,
        TAUX_2: 0.404,
        PLAFOND: 0.75,
        COEFF_DUREE: 0.75,
        NON_TRAVAILLES_MAX: 0.70,
        DUREE_MIN: 182,
        DUREE_MIN_REDUITE: 152,
        MOIS_MIN: 6,
        MOIS_MIN_REDUIT: 5,
        JOURS_MIN: 130,
        JOURS_MIN_REDUIT: 108,
        // Identifiants d'âge historiques de la page : moins53 = moins de 55 ans, 53-54 = 55-56 ans, 55plus = 57 ans et plus.
        DUREE_MAX: { 'moins53': 548, '53-54': 685, '55plus': 822 },
        REF_MOIS: { 'moins53': 24, '53-54': 36, '55plus': 36 },
        DEGRESSIVITE_SEUIL: 92.57,
        DEGRESSIVITE_TAUX: 0.30,
        DEGRESSIVITE_APRES: 182,
        RETRAITE: 0.03,
        CSG: { normal: 0.062, reduit: 0.038, exonere: 0 },
        CSG_DEDUCTIBLE: 0.038,
        CRDS: 0.005,
        ASSIETTE: 0.9825,
        SEUIL_CSG: 62.55,
        JOURS_PAR_MOIS: 30,
        DIVISEUR_SPECIFIQUE: 111.8, // 2026 ; revu chaque année avec le plafond de la Sécurité sociale
        DIFFERE_SPECIFIQUE_MAX: 150,
        DIFFERE_SPECIFIQUE_MAX_ECO: 75,
        DIFFERE_CONGES_MAX: 30,
        DELAI_ATTENTE: 7
    };

    function fini(x) { return typeof x === 'number' && isFinite(x); }
    // France Travail arrondit au centime l'allocation journalière et chaque retenue (recette du 2026-12-18).
    function centime(x) { return Math.round(x * 100 + 1e-9) / 100; }

    // Montant journalier brut. quotite = heures travaillées / heures d'un temps plein (1 pour un temps plein).
    function montant(sjr, quotite) {
        var m1 = sjr * P.TAUX_1;
        var m2 = sjr * P.TAUX_2 + P.PARTIE_FIXE * quotite;
        var minimum = P.ARE_MIN * quotite;
        var plafond = sjr * P.PLAFOND;
        var are = centime(Math.min(Math.max(m1, m2, minimum), plafond));
        return { m1: m1, m2: m2, minimum: minimum, plafond: plafond, are: are };
    }

    // Durée des droits en jours calendaires, à partir des jours retenus sur la période de référence.
    function duree(joursRetenus, age, reduit) {
        var d = Math.ceil(joursRetenus * P.COEFF_DUREE - 1e-9);
        d = Math.max(d, reduit ? P.DUREE_MIN_REDUITE : P.DUREE_MIN);
        return Math.min(d, P.DUREE_MAX[age]);
    }

    // Retenues sur une journée d'allocation. csg : 'normal', 'reduit' ou 'exonere'.
    function net(are, sjr, csg, tauxImpot) {
        var retraite = centime(Math.min(sjr * P.RETRAITE, Math.max(0, are - P.ARE_MIN)));
        var apres = are - retraite;
        var assiette = apres * P.ASSIETTE;
        // Les contributions ne peuvent pas faire passer l'allocation sous le SMIC journalier.
        var marge = Math.max(0, apres - P.SEUIL_CSG);
        var csgJour = centime(Math.min(assiette * P.CSG[csg], marge));
        var crds = csg === 'exonere' ? 0 : centime(Math.min(assiette * P.CRDS, marge - csgJour));
        var avantImpot = apres - csgJour - crds;
        var imposable = apres - Math.min(csgJour, assiette * P.CSG_DEDUCTIBLE);
        var impot = fini(tauxImpot) ? imposable * tauxImpot : null;
        return { retraite: retraite, csg: csgJour, crds: crds, avantImpot: avantImpot,
                 impot: impot, apresImpot: impot === null ? null : avantImpot - impot };
    }

    /*
     * e = { salaireMensuel, mois, age, temps: 'plein'|'partiel', quotite (en %), profil: 'general'|'saisonnier'|'primo',
     *       detail: null | { salaires, joursContrat, joursSans }, csg: null|'normal'|'reduit'|'exonere', tauxImpot (en %) }
     * Retour : { erreurs: [{ champ, message }], eligible: true|false, ... }. Aucune saisie n'est corrigée.
     */
    function calculer(e) {
        var erreurs = [];
        var err = function (champ, message) { erreurs.push({ champ: champ, message: message }); };
        var refMois = P.REF_MOIS[e.age];
        var reduit = e.profil === 'saisonnier' || e.profil === 'primo';
        var quotite = 1;
        var sjr, joursRetenus, moisTravailles, joursTravailles = null;

        if (e.temps === 'partiel') {
            if (!fini(e.quotite) || e.quotite <= 0 || e.quotite > 100) {
                err('quotite', 'Indiquez votre temps de travail en pourcentage d\'un temps plein, entre 1 et 100 (28 h sur 35 h = 80).');
            } else {
                quotite = e.quotite / 100;
            }
        }

        if (e.detail) {
            var d = e.detail;
            var refJours = Math.round(refMois * 365 / 12);
            if (!fini(d.salaires) || d.salaires <= 0) err('detail-salaires', 'Indiquez le total des salaires bruts de la période, primes comprises.');
            if (!fini(d.joursContrat) || d.joursContrat <= 0) err('detail-jours', 'Indiquez le nombre de jours calendaires couverts par vos contrats.');
            if (!fini(d.joursSans) || d.joursSans < 0) err('detail-sans', 'Indiquez les jours sans contrat entre le premier et le dernier contrat (0 s\'il n\'y en a pas).');
            if (!erreurs.length && d.joursContrat + d.joursSans > refJours) {
                err('detail-jours', 'La période de référence compte ' + refJours + ' jours (' + refMois + ' mois) : le total des jours saisis la dépasse.');
            }
            if (!erreurs.length) {
                joursRetenus = d.joursContrat + Math.min(d.joursSans, d.joursContrat * P.NON_TRAVAILLES_MAX);
                sjr = d.salaires / joursRetenus;
                // 5 jours travaillés au plus par semaine civile : approximation à partir des jours calendaires sous contrat.
                joursTravailles = Math.floor(d.joursContrat * 5 / 7);
            }
        } else {
            if (!fini(e.salaireMensuel) || e.salaireMensuel <= 0) err('salaire', 'Indiquez votre salaire brut mensuel moyen.');
            if (!fini(e.mois)) err('mois', 'Indiquez le nombre de mois travaillés.');
            else if (e.mois <= 0) err('mois', 'Le nombre de mois travaillés doit être supérieur à zéro.');
            else if (e.mois > refMois) err('mois', 'Seuls les ' + refMois + ' derniers mois comptent : indiquez ' + refMois + ' mois au plus.');
            if (!erreurs.length) {
                moisTravailles = e.mois;
                joursRetenus = Math.round(e.mois * 365 / 12);
                sjr = e.salaireMensuel * 12 / 365;
            }
        }

        if (erreurs.length) return { erreurs: erreurs };

        var m = montant(sjr, quotite);
        var r = { erreurs: [], sjr: sjr, m1: m.m1, m2: m.m2, minimum: m.minimum, plafond: m.plafond, are: m.are,
                  areMois: m.are * P.JOURS_PAR_MOIS, quotite: quotite, refMois: refMois, reduit: reduit };

        r.eligible = e.detail
            ? joursTravailles >= (reduit ? P.JOURS_MIN_REDUIT : P.JOURS_MIN)
            : moisTravailles >= (reduit ? P.MOIS_MIN_REDUIT : P.MOIS_MIN);
        r.seuilMois = reduit ? P.MOIS_MIN_REDUIT : P.MOIS_MIN;
        r.seuilJours = reduit ? P.JOURS_MIN_REDUIT : P.JOURS_MIN;
        if (!r.eligible) return r;

        r.dureeJours = duree(joursRetenus, e.age, reduit);
        r.dureeMinimaleAppliquee = r.dureeJours > Math.ceil(joursRetenus * P.COEFF_DUREE - 1e-9);
        r.dureeMaximaleAppliquee = r.dureeJours === P.DUREE_MAX[e.age];

        var degressif = e.age === 'moins53' && m.are > P.DEGRESSIVITE_SEUIL;
        r.areDegressive = degressif ? Math.max(m.are * (1 - P.DEGRESSIVITE_TAUX), P.DEGRESSIVITE_SEUIL) : null;
        var joursPleins = Math.min(r.dureeJours, P.DEGRESSIVITE_APRES);
        r.total = m.are * joursPleins + (degressif ? r.areDegressive : m.are) * (r.dureeJours - joursPleins);

        var taux = fini(e.tauxImpot) && e.tauxImpot >= 0 && e.tauxImpot <= 100 ? e.tauxImpot / 100 : NaN;
        // Sans situation fiscale connue : fourchette entre le taux normal et l'exonération, aucun taux supposé.
        r.net = e.csg ? [net(m.are, sjr, e.csg, taux)] : [net(m.are, sjr, 'normal', taux), net(m.are, sjr, 'exonere', taux)];
        return r;
    }

    /*
     * Mois avec un emploi salarié repris (unedic.org, « Cumul ARE-Rémunération », mise à jour le 5 octobre 2026) :
     * jours payés = (allocation × 30 − 70 % du salaire brut) / allocation, arrondi à l'entier le plus proche ;
     * salaire + allocation ne dépasse pas le salaire de référence, SJR × 30,42.
     * shortcut: au plafond, la fiche ne donne pas l'arrondi ; les jours sont arrondis vers le bas pour ne pas le dépasser.
     */
    function reprise(are, sjr, salaire) {
        var jours = Math.max(0, Math.min(30, Math.round((are * 30 - salaire * 0.70) / are)));
        var plafond = sjr * 30.42;
        var plafonne = salaire + jours * are > plafond;
        if (plafonne) jours = Math.max(0, Math.floor((plafond - salaire) / are));
        return { jours: jours, are: jours * are, total: salaire + jours * are, plafond: plafond, plafonne: plafonne };
    }

    /*
     * Point de départ de l'indemnisation (unedic.org, fiches « Différé d'indemnisation spécifique en cas d'indemnités
     * supra-légales », mise à jour le 5 octobre 2026, et « Différé congés payés », mise à jour le 26 août 2026) :
     * différé spécifique = indemnités de rupture au-dessus du minimum légal ÷ 111,8 (2026), 150 jours au plus,
     * 75 en cas de motif économique ; différé congés payés = indemnités compensatrices ÷ SJR, 30 jours au plus ;
     * puis délai d'attente de 7 jours. Premier jour indemnisé = fin de contrat + total, comme les exemples des fiches
     * (1er décembre + 24 jours = 25 décembre), pour une inscription faite avant la fin des différés.
     * shortcut: aucune règle d'arrondi n'est écrite dans les fiches ; partie entière retenue, comme l'exemple
     * 1 372 ÷ 111,8 = 12 jours. À revoir si le règlement dit autre chose.
     */
    function differes(sjr, conges, supra, economique) {
        var entier = function (x) { return fini(x) && x > 0 ? Math.floor(x + 1e-9) : 0; };
        var specifique = Math.min(entier(supra / P.DIVISEUR_SPECIFIQUE), economique ? P.DIFFERE_SPECIFIQUE_MAX_ECO : P.DIFFERE_SPECIFIQUE_MAX);
        var cp = Math.min(entier(conges / sjr), P.DIFFERE_CONGES_MAX);
        return { specifique: specifique, conges: cp, attente: P.DELAI_ATTENTE, total: specifique + cp + P.DELAI_ATTENTE };
    }

    var api = { P: P, montant: montant, duree: duree, net: net, reprise: reprise, differes: differes, calculer: calculer };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    racine.ARE_FR = api;
})(typeof window !== 'undefined' ? window : globalThis);
