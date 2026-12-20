/*
 * Lecture des montants saisis, commune à tous les simulateurs (avis du testeur du 2026-12-20).
 * - espaces normales, insécables (U+00A0), fines (U+202F, U+2009) acceptées entre les milliers ;
 * - séparateur décimal : virgule en français et en espagnol, point en anglais ; l'autre signe est accepté
 *   comme décimal s'il est suivi d'un ou deux chiffres (« 2500.50 » en français), comme séparateur de milliers
 *   s'il découpe des groupes de trois chiffres (« 2,500 » en anglais, « 2.500 » en espagnol) ;
 *   « 2.500 » en français est ambigu (2,5 ou 2 500 ?) : refusé avec un message, jamais deviné ;
 * - signe moins refusé avec un message lié au champ, jamais retourné en positif ;
 * - les centimes sont gardés ; l'arrondi se fait à l'affichage.
 * Un champ vide ou invalide rend la page « périmée » : les blocs [data-resultat] et [data-depend] sont masqués
 * (classe ns-perime) jusqu'à une nouvelle valeur valide, et mesure.js n'envoie pas d'événement de réussite.
 * Aucune valeur saisie n'est envoyée nulle part ni écrite dans l'adresse.
 * Testé par scripts/test-saisie.mjs.
 */
(function (racine) {
    'use strict';

    var MSG = {
        fr: { negatif: 'Saisissez un montant positif, sans signe moins.', format: 'Montant non reconnu : chiffres, espaces et une virgule pour les centimes (ex. 2 500,50).', ambigu: 'Séparateur ambigu : écrivez 2500 ou 2,5.', vide: 'Saisissez un montant pour voir le résultat.' },
        en: { negatif: 'Enter a positive amount, without a minus sign.', format: 'Amount not recognised: digits, commas for thousands and a point for cents (e.g. 2,500.50).', ambigu: 'Ambiguous separator: write 2500 or 2.5.', vide: 'Enter an amount to see the result.' },
        es: { negatif: 'Introduzca un importe positivo, sin signo menos.', format: 'Importe no reconocido: cifras, puntos para los miles y una coma para los céntimos (ej. 2.500,50).', ambigu: 'Separador ambiguo: escriba 2500 o 2,5.', vide: 'Introduzca un importe para ver el resultado.' }
    };

    function langue(l) {
        l = String(l || (racine.document && racine.document.documentElement.lang) || 'fr').slice(0, 2);
        return MSG[l] ? l : 'fr';
    }

    // Groupes de milliers valides : 1 à 3 chiffres puis des groupes de 3.
    function groupes(ent, sep) {
        return new RegExp('^\\d{1,3}(\\' + sep + '\\d{3})+$').test(ent);
    }

    /** Lit une chaîne. Retourne { etat: 'vide' | 'ok' | 'invalide', valeur, code }. */
    function lire(texte, lang) {
        var l = langue(lang), dec = l === 'en' ? '.' : ',', autre = dec === '.' ? ',' : '.';
        var s = String(texte == null ? '' : texte).replace(/[\s\u00a0\u202f\u2009\u2007]/g, '')
            .replace(/[€$£¥₩]/g, '').replace(/(MAD|DH|EUR|USD)$/i, '');
        if (s === '') return { etat: 'vide', valeur: null, code: 'vide' };
        if (/^[-−‐–]/.test(s)) return { etat: 'invalide', valeur: null, code: 'negatif' };
        if (!/^\d[\d.,]*$/.test(s)) return { etat: 'invalide', valeur: null, code: 'format' };
        s = s.replace(/[.,]$/, ''); // séparateur tapé en dernier : saisie en cours, on lit ce qui précède
        var aPoint = s.indexOf('.') >= 0, aVirgule = s.indexOf(',') >= 0, ent, frac = '';
        if (aPoint && aVirgule) {
            var d = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',', m = d === '.' ? ',' : '.';
            var parts = s.split(d);
            if (parts.length !== 2 || !groupes(parts[0], m)) return { etat: 'invalide', valeur: null, code: 'format' };
            ent = parts[0].split(m).join(''); frac = parts[1];
        } else if (aPoint || aVirgule) {
            var c = aPoint ? '.' : ',', morceaux = s.split(c);
            if (morceaux.length > 2) {
                if (!groupes(s, c)) return { etat: 'invalide', valeur: null, code: 'format' };
                ent = morceaux.join('');
            } else if (c === dec || morceaux[1].length <= 2) {
                ent = morceaux[0]; frac = morceaux[1];
            } else if (morceaux[1].length === 3 && l !== 'fr' && groupes(s, c)) {
                ent = morceaux.join(''); // « 2,500 » en anglais, « 2.500 » en espagnol
            } else if (morceaux[1].length === 3) {
                return { etat: 'invalide', valeur: null, code: 'ambigu' };
            } else {
                return { etat: 'invalide', valeur: null, code: 'format' };
            }
        } else {
            ent = s;
        }
        var v = Number(ent + (frac ? '.' + frac : ''));
        if (!isFinite(v)) return { etat: 'invalide', valeur: null, code: 'format' };
        return { etat: 'ok', valeur: v, code: 'ok' };
    }

    /** Écrit un nombre pour un champ : milliers groupés, centimes seulement s'il y en a. */
    function ecrire(v, lang, decimales) {
        var l = langue(lang), d = decimales == null ? 2 : decimales;
        var t = Math.abs(v).toFixed(d).split('.');
        var ent = t[0].replace(/\B(?=(\d{3})+(?!\d))/g, l === 'en' ? ',' : l === 'es' ? '.' : ' ');
        var frac = t[1] && /[1-9]/.test(t[1]) ? (l === 'en' ? '.' : ',') + t[1] : '';
        return (v < 0 ? '-' : '') + ent + frac;
    }

    // ---- Interface : erreur liée au champ, état périmé de la page ----
    var enErreur = {};

    function messageEl(champ) {
        var id = (champ.id || 'champ') + '-erreur', p = document.getElementById(id);
        if (!p) {
            p = document.createElement('p');
            p.id = id;
            p.className = 'ns-erreur text-sm text-red-700 mt-1';
            p.setAttribute('aria-live', 'polite');
            var apres = champ.closest('.relative') || champ;
            apres.parentNode.insertBefore(p, apres.nextSibling);
            var db = (champ.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
            if (db.indexOf(id) < 0) { db.push(id); champ.setAttribute('aria-describedby', db.join(' ')); }
        }
        return p;
    }

    function perime() {
        var oui = Object.keys(enErreur).length > 0;
        document.querySelectorAll('main [data-resultat], main [data-depend]').forEach(function (b) {
            if (b.querySelector('input, select, textarea')) return; // bloc qui contient des champs : on ne cache pas la saisie
            b.classList.toggle('ns-perime', oui);
            if (oui) b.setAttribute('data-perime-msg', MSG[langue()].vide); else b.removeAttribute('data-perime-msg');
        });
        return oui;
    }

    /**
     * Lit un champ, signale l'erreur près de lui, met la page à jour.
     * options.facultatif : un champ vide vaut « absent » (retourne null) sans rendre la page périmée.
     * Retourne le nombre (0 compris) ou null (vide ou invalide).
     */
    function champ(el, options) {
        options = options || {};
        var r = lire(el.value, options.lang), cle = el.id || el.name;
        var msg = r.etat === 'invalide' || (r.etat === 'vide' && !options.facultatif) ? MSG[langue(options.lang)][r.code] : '';
        if (r.etat === 'invalide' || (r.etat === 'vide' && !options.facultatif)) enErreur[cle] = true; else delete enErreur[cle];
        if (r.etat === 'invalide') el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
        if (msg) messageEl(el).textContent = msg;
        else { var p = document.getElementById((el.id || 'champ') + '-erreur'); if (p) p.textContent = ''; }
        perime();
        return r.etat === 'ok' ? r.valeur : null;
    }

    /** Remet un champ en forme à la sortie, sans perdre les centimes ; ne touche pas à une saisie invalide. */
    function formater(el, decimales) {
        var r = lire(el.value);
        if (r.etat === 'ok') el.value = ecrire(r.valeur, null, decimales);
    }

    /** Oublie l'état d'un champ que le script vient de remplir lui-même (curseur, préréglage). */
    function valide(el) {
        delete enErreur[el.id || el.name];
        el.removeAttribute('aria-invalid');
        var p = document.getElementById((el.id || 'champ') + '-erreur'); if (p) p.textContent = '';
        perime();
    }

    /**
     * Branche la lecture sur des champs liés (ex. [['income-monthly', 'income-annual']]) sans réécrire le script
     * de la page : une saisie vide ou invalide est arrêtée avant lui (le champ lié est vidé, le résultat masqué),
     * la mise en forme à la sortie garde les centimes, et un curseur ou un choix qui remplit les champs les revalide.
     */
    function brancher(paires, options) {
        var role = {};
        paires.forEach(function (p) { p.forEach(function (id) { role[id] = p; }); });
        document.addEventListener('input', function (e) {
            var p = role[e.target.id];
            if (!p) return;
            if (champ(e.target, options) === null) {
                if (options && options.facultatif && lire(e.target.value).etat === 'vide') return; // champ facultatif vidé : vaut zéro
                p.forEach(function (id) { var x = document.getElementById(id); if (x && id !== e.target.id) x.value = ''; });
                e.stopImmediatePropagation();
            } else {
                p.forEach(function (id) { var x = document.getElementById(id); if (x && id !== e.target.id) valide(x); });
            }
        }, true);
        document.addEventListener('blur', function (e) {
            if (!role[e.target.id]) return;
            formater(e.target);
            e.stopImmediatePropagation(); // l'ancienne mise en forme arrondissait à l'unité
        }, true);
        ['input', 'change', 'click'].forEach(function (t) {
            document.addEventListener(t, function (e) {
                if (role[e.target.id]) return;
                Object.keys(role).forEach(function (id) { var el = document.getElementById(id); if (el && el.value !== '') champ(el, options); });
            });
        });
    }

    racine.NSSaisie = { lire: lire, ecrire: ecrire, messages: MSG, champ: champ, formater: formater, valide: valide, brancher: brancher, estPerime: function () { return Object.keys(enErreur).length > 0; } };
})(typeof window !== 'undefined' ? window : globalThis);
