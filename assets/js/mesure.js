/*
 * Mesure d'usage des simulateurs. Aucune saisie n'est transmise : ni montant, ni âge, ni statut, ni situation.
 * Trois événements, au plus une fois chacun par page vue, et jamais avant une action du visiteur :
 *  - calc_start : première saisie ou premier choix dans le simulateur ;
 *  - calculation (ou le nom historique de la page) : résultat valide resté affiché 1,5 s après une action ;
 *  - calc_error : saisie invalide restée affichée 1,5 s, avec le nom du champ en cause (jamais sa valeur) ;
 *  - official_exit : clic vers un site officiel (France Travail, Unédic, service-public...), avec son nom de domaine.
 * Le calcul fait au chargement de la page et les frappes successives ne comptent donc pas.
 */
(function () {
    'use strict';
    var agi = false, envoyes = {}, minuterie = null;

    function envoyer(nom, params) {
        if (envoyes[nom] || typeof gtag !== 'function') return;
        envoyes[nom] = true;
        gtag('event', nom, params || {});
    }

    function apresPause(nom, params) {
        clearTimeout(minuterie);
        if (agi) minuterie = setTimeout(function () { envoyer(nom, params); }, 1500);
    }

    // Sortie vers un site officiel : seul le nom du site est transmis.
    document.addEventListener('click', function (e) {
        var a = e.isTrusted && e.target.closest && e.target.closest('a[href^="http"]');
        if (a && /(francetravail\.fr|unedic\.org|service-public\.gouv\.fr|urssaf\.fr|caf\.fr|impots\.gouv\.fr)$/.test(a.hostname)) {
            envoyer('official_exit', { link_domain: a.hostname });
        }
    }, true);

    ['input', 'change', 'click'].forEach(function (type) {
        document.addEventListener(type, function (e) {
            if (agi || !e.isTrusted) return;
            if (!e.target.closest || !e.target.closest('main input, main select, main button')) return;
            agi = true;
            envoyer('calc_start');
        }, true);
    });

    window.nsMesure = {
        resultat: function (nom) { apresPause(nom || 'calculation'); },
        erreur: function (champ) { apresPause('calc_error', champ ? { field: champ } : null); },
        action: function (nom) { if (agi) envoyer(nom); }
    };
})();
