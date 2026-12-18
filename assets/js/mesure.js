/*
 * Mesure d'usage des simulateurs. Aucune saisie n'est transmise : ni montant, ni âge, ni statut, ni situation.
 * Trois événements, au plus une fois chacun par page vue, et jamais avant une action du visiteur :
 *  - calc_start : première saisie ou premier choix dans le simulateur ;
 *  - calculation (ou le nom historique de la page) : résultat valide resté affiché 1,5 s après une action ;
 *  - calc_error : saisie invalide restée affichée 1,5 s.
 * Le calcul fait au chargement de la page et les frappes successives ne comptent donc pas.
 */
(function () {
    'use strict';
    var agi = false, envoyes = {}, minuterie = null;

    function envoyer(nom) {
        if (envoyes[nom] || typeof gtag !== 'function') return;
        envoyes[nom] = true;
        gtag('event', nom);
    }

    function apresPause(nom) {
        clearTimeout(minuterie);
        if (agi) minuterie = setTimeout(function () { envoyer(nom); }, 1500);
    }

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
        erreur: function () { apresPause('calc_error'); },
        action: function (nom) { if (agi) envoyer(nom); }
    };
})();
