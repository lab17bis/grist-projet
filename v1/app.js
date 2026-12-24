/*
 * grist-projet – espace d'équipe pour gérer des projets, widget-outil Grist au DSFR.
 *
 * Le widget lit et écrit dans le document Grist avec les droits de la personne
 * connectée. Il ne contourne aucune règle d'accès : si Grist refuse une écriture,
 * le widget affiche le refus.
 *
 * Hors de Grist (page ouverte directement), il charge des données fictives
 * et simule les écritures en mémoire.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Référentiels (identiques aux listes de choix du document Grist)
  // ---------------------------------------------------------------------------

  var PHASES = ['Idée', 'Cadrage', 'Construction', 'Expérimentation', 'Déploiement', 'Bilan', 'Clos'];
  var ETATS = ['En cours', 'En pause', 'Bloqué', 'Terminé', 'Abandonné'];
  var ORIGINES = ['Initiative de la structure', 'Commande de la hiérarchie', "Feuille de route de l'organisation",
    'Plan ou réforme nationale', 'Appel à projets', "Demande d'un partenaire", "Idée issue d'une consultation", 'Autre'];
  var THEMATIQUES = ['Organisation', 'Ressources humaines', 'Formation', 'Qualité de vie au travail', 'Numérique',
    'Données', 'Communication', 'Pilotage', 'Moyens et finances', 'Immobilier', "Relation à l'usager", 'Inclusion',
    'Transformation', 'Partenariats', 'Sécurité', 'Transition écologique', 'Autre'];
  var ETATS_ACTION = ['À faire', 'En cours', 'Fait', 'Abandonné'];
  var TYPES_JOURNAL = ['Avancement', 'Décision', 'Difficulté', 'Information'];
  var TYPES_DOCUMENT = ['Note de cadrage', 'Lettre de mission', 'Compte rendu', 'Livrable', 'Présentation', 'Autre'];

  var COULEUR_PHASE = {
    'Idée': 'purple-glycine', 'Cadrage': 'blue-cumulus', 'Construction': 'blue-ecume',
    'Expérimentation': 'green-emeraude', 'Déploiement': 'green-bourgeon', 'Bilan': 'yellow-tournesol', 'Clos': ''
  };
  var COULEUR_ETAT = {
    'En cours': 'success', 'En pause': 'warning', 'Bloqué': 'error', 'Terminé': 'info', 'Abandonné': ''
  };
  var COULEUR_JOURNAL = {
    'Avancement': 'success', 'Décision': 'info', 'Difficulté': 'warning', 'Information': ''
  };

  var JOURS_ALERTE = 60;
  var DOMAINE_COURRIEL = '';
  var NOM_COLONNE_CONFIG = 'Config_suivi';
  var reglages = {};     // réglages lus dans la description de la colonne Projets.Config_suivi

  // Valeurs par défaut, reprises si les réglages ne les remplacent pas.
  var DEFAUTS = {
    phases: PHASES, etats: ETATS, origines: ORIGINES, thematiques: THEMATIQUES,
    etatsAction: ETATS_ACTION, typesJournal: TYPES_JOURNAL, typesDocument: TYPES_DOCUMENT,
    couleursPhase: COULEUR_PHASE, couleursEtat: COULEUR_ETAT, couleursJournal: COULEUR_JOURNAL
  };

  function appliquerReglages(r) {
    reglages = r || {};
    var l = reglages.listes || {};
    function liste(cle) { return Array.isArray(l[cle]) && l[cle].length ? l[cle] : DEFAUTS[cle]; }
    PHASES = liste('phases'); ETATS = liste('etats'); ORIGINES = liste('origines'); THEMATIQUES = liste('thematiques');
    ETATS_ACTION = liste('etatsAction'); TYPES_JOURNAL = liste('typesJournal'); TYPES_DOCUMENT = liste('typesDocument');
    var c = reglages.couleurs || {};
    COULEUR_PHASE = Object.assign({}, DEFAUTS.couleursPhase, c.phases || {});
    COULEUR_ETAT = Object.assign({}, DEFAUTS.couleursEtat, c.etats || {});
    COULEUR_JOURNAL = Object.assign({}, DEFAUTS.couleursJournal, c.typesJournal || {});
    JOURS_ALERTE = Number(reglages.joursAlerte) > 0 ? Number(reglages.joursAlerte) : 60;
    DOMAINE_COURRIEL = String(reglages.domaineCourriel || '').replace(/^@/, '').trim();
    var page = Object.assign({ marque: 'République\nfrançaise', titre: 'Suivi des projets', pied: { accessibilite: '' } }, reglages.page || {});
    if (window.PageDSFR) {
      var cible = window.PageDSFR.appliquer(page, { entete: document.getElementById('entete'), pied: document.getElementById('pied'), accueil: '#/' });
      cible.entete.id = 'entete';
      cible.pied.id = 'pied';
    }
  }
  var TABLES = ['Structures', 'Personnes', 'Comptes', 'Parametres', 'Projets', 'Actions', 'Journal', 'Documents', 'Volets'];
  // Table ajoutée après coup, facultative : son absence ne gêne rien, elle est seulement proposée au propriétaire.
  var FACULTATIVES = ['Indicateurs'];
  // Reunions est la table de l'outil Réunions (grist-reunion), partagée : lue si elle existe, jamais créée ici.
  // Decisions et Actions_reunion (grist-reunion) sont lues si elles existent : les décisions et actions des réunions
  // rattachées à un projet s'affichent dans sa fiche, sans être recopiées.
  // Budgets est la table du suivi budgétaire (grist-budget), partagée : lue si elle existe, jamais créée ni modifiée ici.
  // Les règles d'accès de grist-budget décident de ce qui arrive : le détail pour l'équipe d'un budget, les colonnes
  // publiques des budgets communiqués pour les autres.
  var TABLES_LUES = TABLES.concat(FACULTATIVES, ['Reunions', 'Decisions', 'Actions_reunion', 'Budgets']);

  // ---------------------------------------------------------------------------
  // État de l'application
  // ---------------------------------------------------------------------------

  var PUBLIC = !!(window.GristPublic && window.GristPublic.actif);
  var DEMO = window.self === window.top && !PUBLIC;
  var meta = { colonnes: [], tables: [], colConfig: false };
  var data = {};      // table -> tableau de lignes
  var idx = {};       // table -> { id: ligne }
  var enfants = {};   // id de structure -> [ids enfants]
  var etat = {
    filtres: { q: '', structure: '', phase: '', etat: '', archives: false, tri: 'activite' },
    onglet: 'presentation',
    modePlan: 'liste',   // affichage du plan d'action : liste | kanban | chronologie
    editionAction: null, // action dont le formulaire de modification est ouvert
    editionVolet: null,  // { projet, id } : volet en cours d'ajout (id nul) ou de modification
    filtreVolet: {},     // projet -> volet affiché dans le plan d'action ('' tous, 'aucun' hors volet)
    editionRdv: null,    // rendez-vous dont le formulaire de modification est ouvert
    pilotage: { structure: '', archives: false, kanban: 'Phase', ouverts: {} },
    form: null,          // valeurs du formulaire projet en cours d'édition
    formCle: null,       // route qui a initialisé le formulaire
    brouillons: {},      // saisies des petits formulaires (action, journal, document)
    alerte: null,        // { type: 'error'|'success', texte }
    suppression: null,   // 'Table:id' en attente de confirmation
    // Personne connectée. Grist ne donne pas son email au widget : on le lit dans
    // sa ligne de la table Comptes, la seule que les règles d'accès lui montrent.
    moi: { email: '', compte: null, profil: null, lecture: false },
    accueilVu: false,    // redirection vers « Mon profil » déjà faite
    profilForm: null,    // saisie du formulaire « Mon profil »
    ajout: null,         // { champ, Nom, Email, Structure } : ajout d'une personne depuis le formulaire projet
    pasMoi: null,        // projet pour lequel « Ce n'est pas moi » attend confirmation
    vus: null,           // projets attribués déjà signalés à la personne
    doublon: null        // nom déjà signalé comme proche d'un profil existant
  };

  var app = document.getElementById('sp-app');

  // ---------------------------------------------------------------------------
  // Utilitaires
  // ---------------------------------------------------------------------------

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function liste(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v[0] === 'L' ? v.slice(1) : v;
    if (typeof v === 'string' && v.charAt(0) === '[') {
      try { return liste(JSON.parse(v)); } catch (e) { return []; }
    }
    return [];
  }

  function versListe(arr) { return ['L'].concat(arr || []); }

  function num(v) { var n = parseInt(v, 10); return isNaN(n) ? 0 : n; }

  // Les colonnes Date de Grist sont des secondes depuis 1970, à minuit UTC.
  function dateTexte(sec) {
    if (!sec) return '';
    return new Date(sec * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  }
  function dateHeureTexte(sec) {
    if (!sec) return '';
    var d = new Date(sec * 1000);
    return d.toLocaleDateString('fr-FR') + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function dateVersSaisie(sec) {
    if (!sec) return '';
    return new Date(sec * 1000).toISOString().slice(0, 10);
  }
  function saisieVersDate(txt) {
    if (!txt) return null;
    var p = txt.split('-');
    if (p.length !== 3) return null;
    return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 1000;
  }

  function lienSur(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function badge(texte, couleur, petit) {
    if (!texte) return '';
    var hexa = /^#[0-9a-f]{6}$/i.test(couleur || '');
    var cls = 'fr-badge fr-badge--no-icon' + (petit === false ? '' : ' fr-badge--sm') + (couleur && !hexa ? ' fr-badge--' + couleur : '');
    var style = '';
    if (hexa) {
      // Texte clair ou foncé selon la luminosité du fond.
      var n = parseInt(couleur.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      style = ' style="background-color:' + couleur + ';color:' + (lum > 0.6 ? '#161616' : '#ffffff') + '"';
    }
    return '<p class="' + cls + '"' + style + '>' + esc(texte) + '</p>';
  }

  // Fond réel d'une étiquette du DSFR, au format #rrggbb, pour que la pastille du réglage montre la couleur en place.
  function fondEtiquette(couleur) {
    var e = document.createElement('p');
    e.className = 'fr-badge' + (couleur ? ' fr-badge--' + couleur : '');
    document.body.appendChild(e);
    var c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || [238, 238, 238]).slice(0, 3);
    e.remove();
    return '#' + c.map(function (n) { return ('0' + Math.round(Number(n)).toString(16)).slice(-2); }).join('');
  }

  function resumeCourt(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    return t.length > 140 ? t.slice(0, 137).replace(/\s+\S*$/, '') + '…' : t;
  }

  function sansAccent(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  // ---------------------------------------------------------------------------
  // Données
  // ---------------------------------------------------------------------------

  function lignesDepuisColonnes(cols) {
    var ids = cols.id || [];
    var cles = Object.keys(cols);
    var lignes = [];
    for (var i = 0; i < ids.length; i++) {
      var l = {};
      for (var k = 0; k < cles.length; k++) l[cles[k]] = cols[cles[k]][i];
      lignes.push(l);
    }
    return lignes;
  }

  function chargerDemo() {
    appliquerReglages({ domaineCourriel: 'exemple.fr', page: { titre: 'Suivi des projets', sousTitre: 'Démonstration' } });
    return fetch('donnees-fictives/exemple.json')
      .then(function (r) { return r.json(); })
      .then(function (json) {
        var champsDate = ['Echeance', 'Debut', 'Fin', 'Date_debut', 'Date', 'Releve_le'];
        TABLES_LUES.forEach(function (t) {
          data[t] = (json[t] || []).map(function (l) {
            var copie = Object.assign({}, l);
            champsDate.forEach(function (c) {
              if (typeof copie[c] === 'string') copie[c] = saisieVersDate(copie[c]);
            });
            return copie;
          });
        });
        var maintenant = Date.now() / 1000;
        data.Journal.forEach(function (j) { if (!j.Cree_le) j.Cree_le = maintenant - 86400 * 3; if (!j.Auteur) j.Auteur = 'Camille Exemple'; });
      });
  }

  function chargerGrist() {
    var config = Promise.all([grist.docApi.fetchTable('_grist_Tables'), grist.docApi.fetchTable('_grist_Tables_column')])
      .then(function (m) {
        var tables = lignesDepuisColonnes(m[0]), cols = lignesDepuisColonnes(m[1]);
        var projets = tables.filter(function (t) { return t.tableId === 'Projets'; })[0];
        meta.colonnes = cols;
        meta.tables = tables;
        meta.lu = tables.length > 0;
        var c = projets && cols.filter(function (x) { return x.parentId === projets.id && x.colId === NOM_COLONNE_CONFIG; })[0];
        meta.colConfig = !!c;
        var r = {};
        try { r = c && c.description ? JSON.parse(c.description) : {}; } catch (e) { r = {}; }
        appliquerReglages(r);
      }).catch(function () { appliquerReglages({}); });
    // Le schéma sert à repérer les colonnes manquantes d'une table déjà présente.
    var schema = !PUBLIC ? chargerSchema().catch(function () { return null; }) : null;
    // Règles d'accès : lisibles par les propriétaires seulement ; sert à repérer les règles de sécurité à ajouter.
    var aclTables = !PUBLIC ? grist.docApi.fetchTable('_grist_ACLResources').then(function (c) { meta.tablesReglees = c.tableId || []; }).catch(function () { meta.tablesReglees = null; }) : null;
    var acl = !PUBLIC ? grist.docApi.fetchTable('_grist_ACLRules').then(function (c) { meta.memosACL = c.id && c.id.length ? lignesDepuisColonnes(c).map(function (r) { return r.memo || ''; }) : null; }) // vide : la personne n'est pas propriétaire
      .catch(function () { meta.memosACL = null; }) : null;
    return Promise.all([config, schema, acl, aclTables].concat(TABLES_LUES.map(function (t) {
      // Page publique : ni personnes, ni comptes, ni journal, ni documents, ni actions ne sont lus.
      if (PUBLIC && t !== 'Structures' && t !== 'Projets') { data[t] = []; return Promise.resolve(); }
      return grist.docApi.fetchTable(t)
        .then(function (cols) {
          data[t] = lignesDepuisColonnes(cols);
          if (PUBLIC && t === 'Projets') {
            var ph = String((reglages.publication && reglages.publication.phases) || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
            data[t] = data[t].filter(function (x) { return x.Visibilite !== 'Restreint' && (!ph.length || ph.indexOf(x.Phase) >= 0); });
          }
        })
        .catch(function () { data[t] = []; });
    })));
  }

  function charger() {
    return (DEMO ? chargerDemo() : chargerGrist()).then(indexer);
  }

  function indexer() {
    idx = {};
    TABLES_LUES.forEach(function (t) {
      idx[t] = {};
      (data[t] || []).forEach(function (l) { idx[t][l.id] = l; });
    });
    enfants = {};
    data.Structures.forEach(function (s) {
      var p = num(s.Parent);
      (enfants[p] = enfants[p] || []).push(s.id);
    });
    data.Structures.forEach(function (s) {
      if (!s.Chemin) s.Chemin = cheminStructure(s);
      if (s.Active === undefined || s.Active === null) s.Active = true;
    });
    data.Projets.forEach(completerProjet);
    if (DEMO) calculerEmailsDemo();
    identifierMoi();
  }

  // En mode démo, refait le calcul de la colonne Personnes.Email de Grist.
  function calculerEmailsDemo() {
    data.Personnes.forEach(function (p) {
      var emails = data.Comptes.filter(function (c) { return num(c.Profil) === p.id && c.Email; })
        .map(function (c) { return c.Email; });
      p.Email = p.Email_saisi || (emails.length && emails.every(function (e) { return e === emails[0]; }) ? emails[0] : '');
      p.Compte_lie = !!p.Email;
      p.Connecte = !!p.Email && data.Comptes.some(function (c) { return c.Email === p.Email; });
    });
  }

  // Grist renvoie ['C'] pour une cellule masquée par les règles d'accès.
  // Les règles d'accès de Grist comparent les emails en minuscules : on fait de même.
  function emailDe(ligne) { return ligne && typeof ligne.Email === 'string' ? ligne.Email.trim().toLowerCase() : ''; }

  // Document de démonstration (réglage) : personne n'y est reconnu ni enregistré. On voit l'outil comme une personne
  // fictive de l'annuaire, sans ligne Comptes ni fiche créée pour la personne connectée.
  function modeDemonstration() { return !DEMO && !PUBLIC && reglages.demonstration === true; }
  function profilDemonstration() {
    var ps = (data.Personnes || []).filter(function (p) { return !p.Archive; });
    var choisi = ps.filter(function (p) { return p.id === num(reglages.profilDemonstration); })[0];
    return (choisi || ps[0] || {}).id || null;
  }
  // Écritures en document de démonstration : l'auteur enregistré est fictif, jamais l'adresse ni le nom du compte Grist.
  var AUTEUR_DEMO = 'demonstration@exemple.fr';
  function anonymiser(actions) {
    if (!modeDemonstration()) return actions;
    var nom = etat.moi.profil ? nomPersonne(etat.moi.profil) : 'Démonstration';
    return actions.map(function (a) {
      if (a[0] !== 'AddRecord' && a[0] !== 'BulkAddRecord') return a;
      var t = a[1], n = a[0] === 'BulkAddRecord' ? a[2].length : 0, v = Object.assign({}, a[3]);
      [['Cree_par', AUTEUR_DEMO], ['Auteur', nom]].forEach(function (c) {
        if (v[c[0]] !== undefined || !aColonne(t, c[0])) return;
        v[c[0]] = a[0] === 'BulkAddRecord' ? a[2].map(function () { return c[1]; }) : c[1];
      });
      return [a[0], t, a[2], v];
    });
  }

  function identifierMoi() {
    var m = etat.moi;
    var avant = m.email;
    if (modeDemonstration()) {
      m.compte = null; m.email = ''; m.lecture = false; m.profil = profilDemonstration();
      return;
    }
    var comptes = (data.Comptes || []).filter(function (c) { return emailDe(c); })
      .sort(function (a, b) { return a.id - b.id; });
    m.compte = comptes[0] || null;
    m.email = m.compte ? emailDe(m.compte) : '';
    if (m.email !== avant) etat.vus = null;
    m.profil = null;
    if (!m.email) return;
    var lie = idx.Personnes[num(m.compte.Profil)];
    if (lie && (!emailDe(lie) || emailDe(lie) === m.email)) { m.profil = lie.id; return; }
    var trouve = data.Personnes.filter(function (x) { return emailDe(x) === m.email; })[0];
    if (trouve) m.profil = trouve.id;
  }

  // Clé de comparaison des noms : sans accents, sans ponctuation, mots triés.
  function cleNom(nom) {
    return sansAccent(nom).replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  }

  function personneParEmail(email) {
    email = String(email || '').trim().toLowerCase();
    if (!email) return null;
    return data.Personnes.filter(function (p) { return emailDe(p) === email; })[0] || null;
  }

  function emailValide(email) { return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(email || '').trim()); }

  // « MARTIN Claire » ou « Claire Martin » -> claire.martin@<domaine réglé> (simple suggestion, modifiable).
  function emailSuggere(nom) {
    if (!DOMAINE_COURRIEL) return '';
    var mots = String(nom || '').trim().split(/\s+/).filter(Boolean);
    if (mots.length < 2) return '';
    var majuscules = mots.filter(function (m) { return m.length > 1 && m === m.toUpperCase(); });
    var famille = majuscules.length && majuscules.length < mots.length ? majuscules : [mots[mots.length - 1]];
    var prenoms = mots.filter(function (m) { return famille.indexOf(m) === -1; });
    function net(l) { return sansAccent(l.join('-')).replace(/[^a-z-]/g, ''); }
    return net(prenoms) + '.' + net(famille) + '@' + DOMAINE_COURRIEL;
  }

  function libellePersonne(x) {
    var e = emailDe(x);
    return x.Nom + (e ? ' — ' + e : ' — sans email');
  }

  function contactAdmin() {
    var l = (data.Parametres || []).filter(function (r) { return r.Cle === 'Contact_admin'; })[0];
    return l && emailValide(l.Valeur) ? String(l.Valeur).trim() : '';
  }

  function lienContact(sujet, texte) {
    var mail = contactAdmin();
    if (!mail) return '';
    return '<a href="mailto:' + esc(mail) + '?subject=' + encodeURIComponent(sujet) + '">' + esc(texte) + '</a>';
  }

  function personneProche(nom) {
    var cle = cleNom(nom);
    if (!cle) return null;
    return data.Personnes.filter(function (p) { return cleNom(p.Nom) === cle; })[0] || null;
  }

  function cheminStructure(s) {
    var parts = [];
    var n = s;
    var garde = 0;
    while (n && garde++ < 8) {
      parts.unshift(n.Sigle || n.Nom);
      n = idx.Structures[num(n.Parent)];
    }
    return parts.join(' › ');
  }

  // Calculs faits par Grist ; refaits ici seulement s'ils manquent (mode démo).
  function completerProjet(p) {
    var tous = actionsDu(p.id);
    var acts = tous.filter(function (a) {
      return a.Etat !== 'Abandonné' && a.Type !== 'Jalon' && !tous.some(function (x) { return num(x.Parent) === a.id; });
    });
    if (p.Avancement === undefined) {
      p.Avancement = acts.length ? Math.round(100 * acts.filter(function (a) { return a.Etat === 'Fait'; }).length / acts.length) : null;
    }
    if (p.Archive === undefined) {
      p.Archive = p.Phase === 'Clos' || p.Etat === 'Terminé' || p.Etat === 'Abandonné';
    }
    if (p.Derniere_activite === undefined) {
      var dates = [p.Maj_le].concat(journalDu(p.id).map(function (j) { return j.Cree_le; }))
        .concat(actionsDu(p.id).map(function (a) { return a.Maj_le; })).filter(Boolean);
      p.Derniere_activite = dates.length ? Math.max.apply(null, dates) : null;
    }
    if (p.Jours_sans_activite === undefined) {
      p.Jours_sans_activite = p.Derniere_activite ? Math.floor((Date.now() / 1000 - p.Derniere_activite) / 86400) : null;
    }
  }

  function actionsDu(id) { return (data.Actions || []).filter(function (a) { return num(a.Projet) === id; }); }
  // Volets (dimensions) d'un projet : chacun a ses responsables, ses membres et ses actions.
  function voletsDu(id) {
    return (data.Volets || []).filter(function (v) { return num(v.Projet) === id; })
      .sort(function (a, b) { return (Number(a.Ordre) || a.id) - (Number(b.Ordre) || b.id); });
  }
  function nomVolet(id) { var v = idx.Volets && idx.Volets[num(id)]; return v ? (v.Nom || 'Volet sans nom') : ''; }
  function voletsActifs() { return aTable('Volets') && aColonne('Actions', 'Volet'); }
  // « Fiche seule » n'est proposée que si le document a les règles d'accès qui l'appliquent (version à jour) :
  // sans elles, le plan d'action resterait lisible par tous malgré le choix affiché.
  function visibiliteFicheSeule() {
    if (DEMO) return true;
    if (!meta.memosACL) return aTable('Volets');
    return meta.memosACL.some(function (m) { return /^Projet en fiche seule/.test(m); });
  }
  function membreVolet(v, pers) { return liste(v.Responsables).map(num).indexOf(pers) !== -1 || liste(v.Membres).map(num).indexOf(pers) !== -1; }
  // Peut modifier l'action d'un volet réservé : porteur, membre du volet, Administration ou propriétaire. Grist décide ;
  // le widget l'indique seulement, pour ne pas proposer un geste qui sera refusé.
  function actionReservee(a) {
    var v = idx.Volets && idx.Volets[num(a.Volet)];
    if (!v || !v.Ecriture_reservee || DEMO) return false;
    var p = idx.Projets[num(a.Projet)], moi = etat.moi.profil;
    if (meta.memosACL && meta.memosACL.length) return false; // règles lisibles : propriétaire du document
    if (!moi) return true;
    if (p && liste(p.Porteurs).map(num).indexOf(moi) !== -1) return false;
    if (idx.Personnes[moi] && idx.Personnes[moi].Role === 'Administration') return false;
    return !membreVolet(v, moi);
  }
  function journalDu(id) { return (data.Journal || []).filter(function (j) { return num(j.Projet) === id; }); }
  function documentsDu(id) { return (data.Documents || []).filter(function (d) { return num(d.Projet) === id; }); }

  function nomPersonne(id) { var p = idx.Personnes[num(id)]; return p ? p.Nom : ''; }
  function nomsPersonnes(ids) { return liste(ids).map(nomPersonne).filter(Boolean).join(', '); }
  function libelleStructure(id) { var s = idx.Structures[num(id)]; return s ? (s.Sigle || s.Nom) : ''; }
  function cheminDe(id) { var s = idx.Structures[num(id)]; return s ? s.Chemin : ''; }

  function descendants(id) {
    var res = [id];
    var file = [id];
    while (file.length) {
      var e = enfants[file.shift()] || [];
      e.forEach(function (c) { res.push(c); file.push(c); });
    }
    return res;
  }

  function structuresTriees() {
    return data.Structures.filter(function (s) { return s.Active !== false; })
      .sort(function (a, b) { return String(a.Chemin).localeCompare(String(b.Chemin), 'fr'); });
  }

  function personnesTriees() {
    return data.Personnes.slice().sort(function (a, b) { return String(a.Nom).localeCompare(String(b.Nom), 'fr'); });
  }

  // ---------------------------------------------------------------------------
  // Écritures
  // ---------------------------------------------------------------------------

  function ecrire(actions) {
    if (DEMO) return Promise.resolve(ecrireDemo(actions));
    return grist.docApi.applyUserActions(anonymiser(actions));
  }

  function ecrireDemo(actions) {
    var retValues = [];
    actions.forEach(function (a) {
      var t = a[1];
      if (a[0] === 'AddRecord') {
        var id = (data[t].reduce(function (m, l) { return Math.max(m, l.id); }, 0)) + 1;
        var l = Object.assign({ id: id }, a[3]);
        var maintenant = Date.now() / 1000;
        if (t === 'Journal') { l.Cree_le = maintenant; l.Auteur = 'Vous (démonstration)'; }
        if (t === 'Actions') { l.Maj_le = maintenant; }
        if (t === 'Projets') { l.Maj_le = maintenant; }
        if (t === 'Comptes' && !l.Email) { l.Email = 'vous@exemple.fr'; }
        data[t].push(l);
        retValues.push(id);
      } else if (a[0] === 'UpdateRecord') {
        Object.assign(idx[t][a[2]], a[3], t === 'Projets' || t === 'Actions' ? { Maj_le: Date.now() / 1000 } : {});
        retValues.push(null);
      } else if (a[0] === 'BulkUpdateRecord') {
        a[2].forEach(function (rid, k) {
          var maj = {};
          Object.keys(a[3]).forEach(function (c) { maj[c] = a[3][c][k]; });
          if (idx[t][rid]) Object.assign(idx[t][rid], maj);
        });
        retValues.push(null);
      } else if (a[0] === 'RemoveRecord') {
        data[t] = data[t].filter(function (l) { return l.id !== a[2]; });
        retValues.push(null);
      }
    });
    data.Projets.forEach(function (p) {
      delete p.Avancement; delete p.Archive; delete p.Derniere_activite; delete p.Jours_sans_activite;
    });
    indexer();
    return { retValues: retValues };
  }

  function messageErreur(err, refus) {
    var m = String((err && err.message) || err || '');
    if (/access|denied|blocked|permission|refus/i.test(m)) {
      if (refus) return refus;
      return "Grist a refusé l'enregistrement : vous n'avez pas les droits pour modifier cet élément. Seuls les porteurs du projet, son équipe (pour le plan d'action, le journal et les documents) et les administrateurs peuvent écrire.";
    }
    return "L'enregistrement a échoué. Détail technique : " + m;
  }

  function executer(actions, succes, apres, refus) {
    etat.alerte = null;
    return ecrire(actions)
      .then(function (res) {
        return (DEMO ? Promise.resolve() : charger()).then(function () {
          if (succes) etat.alerte = { type: 'success', texte: succes };
          if (apres) apres(res);
          rendre();
        });
      })
      .catch(function (err) {
        etat.alerte = { type: 'error', texte: messageErreur(err, refus) };
        rendre();
      });
  }

  // Première ouverture : crée la ligne Comptes de la personne connectée.
  // Grist y inscrit lui-même son email. Un lecteur ne peut pas écrire : refus attendu.
  var compteDemande = false;
  function assurerCompte() {
    if (etat.moi.compte || compteDemande || modeDemonstration()) return Promise.resolve();
    compteDemande = true;
    return ecrire([['AddRecord', 'Comptes', null, {}]])
      .then(function () { return DEMO ? null : charger(); })
      .catch(function () { etat.moi.lecture = true; });
  }

  var REFUS_PERSONNE = "Grist a refusé l'enregistrement. Une adresse email ne peut servir qu'à un seul profil, " +
    "et un profil ne peut plus être modifié que par son titulaire dès qu'il s'est connecté.";

  // « claire.martin@domaine » devient « MARTIN Claire ». Sans prénom.nom dans l'adresse : pas de profil automatique.
  function nomDepuisEmail(email) {
    var m = /^([a-zà-ÿ]+(?:[-'][a-zà-ÿ]+)*)\.([a-zà-ÿ]+(?:[-'][a-zà-ÿ]+)*)@/i.exec(email || '');
    if (!m) return '';
    var prenom = m[1].toLowerCase().replace(/(^|[-'])([a-zà-ÿ])/g, function (x, a, b) { return a + b.toUpperCase(); });
    return m[2].toUpperCase() + ' ' + prenom;
  }

  function creerProfilAuto() {
    if (modeDemonstration()) { rendre(); return; }
    var nom = nomDepuisEmail(etat.moi.email);
    if (!nom || personneProche(nom) || personneParEmail(etat.moi.email)) { rendre(); return; }
    ecrire([['AddRecord', 'Personnes', null, { Nom: nom }]])
      .then(function (res) { return ecrire([['UpdateRecord', 'Comptes', etat.moi.compte.id, { Profil: res.retValues[0] }]]); })
      .then(function () { return DEMO ? null : charger(); })
      .then(function () {
        etat.alerte = { type: 'success', texte: 'Votre profil a été créé à partir de votre adresse : « ' + nom + ' ». Corrigez-le si besoin dans « Mon profil ».' };
        rendre();
      })
      .catch(function () { rendre(); });
  }

  function creerMonProfil(nom, structure) {
    etat.alerte = null;
    ecrire([['AddRecord', 'Personnes', null, { Nom: nom, Structure: structure }]])
      .then(function (res) {
        return ecrire([['UpdateRecord', 'Comptes', etat.moi.compte.id, { Profil: res.retValues[0] }]]);
      })
      .then(function () { return DEMO ? null : charger(); })
      .then(function () {
        etat.profilForm = null; etat.doublon = null;
        etat.alerte = { type: 'success', texte: 'Profil créé. Vous pouvez être désigné porteur et déclarer vos projets.' };
        rendre();
      })
      .catch(function (err) {
        etat.alerte = { type: 'error', texte: messageErreur(err, REFUS_PERSONNE) };
        rendre();
      });
  }

  // ---------------------------------------------------------------------------
  // Routage (ancre de l'adresse)
  // ---------------------------------------------------------------------------

  function route() {
    var r = routeBrute();
    return PUBLIC && r.vue !== 'banque' && r.vue !== 'fiche' ? { vue: 'banque' } : r;
  }
  function routeBrute() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var m;
    if (h === 'nouveau') return { vue: 'form', id: null };
    if (h === 'pilotage') return { vue: 'pilotage' };
    if (h === 'profil') return { vue: 'profil' };
    if (h === 'travail') return { vue: 'travail' };
    if (h === 'reglages') return { vue: 'reglages' };
    if ((m = h.match(/^projet\/(\d+)\/modifier$/))) return { vue: 'form', id: +m[1] };
    if ((m = h.match(/^projet\/(\d+)$/))) return { vue: 'fiche', id: +m[1] };
    return { vue: 'banque' };
  }

  function aller(h) {
    if (location.hash === h) rendre(); else location.hash = h;
  }

  // ---------------------------------------------------------------------------
  // Rendu
  // ---------------------------------------------------------------------------


  // ---------------------------------------------------------------------------
  // Installation dans un document vide : tables, formules et règles d'accès
  // ---------------------------------------------------------------------------
  // Le schéma (schema.json) est celui du modèle : tables, colonnes, formules,
  // et règles d'accès qui protègent les projets « Restreint ».

  // Sans métadonnées lisibles, on suppose l'outil installé (rien n'est proposé à tort).
  function aTable(t) { return !meta.lu || (meta.tables || []).some(function (x) { return x.tableId === t; }); }

  function vueInstallation() {
    return '<h1 class="fr-h3">Installer l\'espace projets dans ce document</h1>' + blocAlerte() +
      '<p>Le widget va créer ses tables (Projets, Actions, Journal, Documents, Personnes, Structures, Comptes, Parametres), leurs formules et les <strong>règles d\'accès</strong> qui protègent les projets restreints. Si le document contient déjà certaines de ces tables (créées à la main ou par un autre outil), le widget les reprend et leur ajoute seulement les colonnes qui leur manquent : rien n\'est supprimé ni renommé.</p>' +
      '<p class="fr-text--sm">' + CONSEIL_RENOMMER + '</p>' +
      '<p class="fr-text--sm">À faire par un propriétaire du document. Le widget doit avoir l\'accès complet au document. Si ce document a déjà des règles d\'accès, vérifiez-les ensuite dans <em>Permissions avancées</em>.</p>' +
      '<ul class="fr-btns-group fr-btns-group--inline-md"><li><button type="button" class="fr-btn" data-installer="vide">Créer les tables</button></li>' +
      '<li><button type="button" class="fr-btn fr-btn--secondary" data-installer="exemple">Créer les tables avec un exemple fictif</button></li></ul>';
  }

  // Toutes les règles d'accès du modèle, en un seul lot. Sert à l'installation et à la réparation d'un document où elles manquent.
  // Une table partagée peut déjà avoir ses règles, posées par un autre outil (Personnes, Structures et Comptes par grist-annuaire) :
  // elles sont gardées, et seules les protections qui manquent (règles qui retirent un droit) y sont ajoutées.
  function poserRegles(sch) {
    return Promise.all(['_grist_ACLResources', '_grist_ACLRules', '_grist_Tables', '_grist_Tables_column'].map(function (t) { return grist.docApi.fetchTable(t); })).then(function (m) {
      var ressources = lignesDepuisColonnes(m[0]), regles = lignesDepuisColonnes(m[1]), tables = lignesDepuisColonnes(m[2]), cols = lignesDepuisColonnes(m[3]);
      function existe(r) {
        var t = tables.filter(function (x) { return x.tableId === r.tableId; })[0];
        return !!t && r.colIds.split(',').every(function (c) { return c === '*' || cols.some(function (x) { return x.parentId === t.id && x.colId === c; }); });
      }
      function dansDoc(r) { return ressources.filter(function (y) { return y.tableId === r.tableId && y.colIds === r.colIds; })[0]; }
      var res = sch.acl.resources.filter(function (r) { return r.tableId && r.tableId !== '*' && existe(r); });
      var neuves = res.filter(function (r) { return !dansDoc(r); }), carte = {}, ajouts = [];
      neuves.forEach(function (r, i) { carte[r.id] = -(i + 1); });
      var maxPos = regles.reduce(function (n, r) { return Math.max(n, r.rulePos || 0); }, 0);
      // Les règles par défaut du modèle (ressource « toutes les tables ») ne s'appliquent ici
      // qu'aux tables de l'outil : les autres outils du document gardent leurs propres droits.
      var globale = sch.acl.resources.filter(function (r) { return r.tableId === '*'; }).map(function (r) { return r.id; });
      var parTable = neuves.filter(function (r) { return r.colIds === '*'; });
      sch.acl.rules.filter(function (r) { return r.aclFormula || r.permissionsText || r.userAttributes; }).forEach(function (r) {
        if (carte[r.resource]) ajouts.push(Object.assign({}, r, { resource: carte[r.resource], rulePos: maxPos + (r.rulePos || 0) }));
        else if (globale.indexOf(r.resource) >= 0) parTable.forEach(function (t) { ajouts.push(Object.assign({}, r, { resource: carte[t.id], rulePos: maxPos + 1000 + (r.rulePos || 0) })); });
      });
      // Gestionnaires de l'annuaire : gardent la main sur les courriels, que l'outil réserve à la personne qui a créé la fiche.
      var gest = regles.filter(function (r) { return /\.Gestion_annuaire\b/.test(r.aclFormula || '') && /^\+/.test(r.permissionsText || ''); })[0];
      var courriels = neuves.filter(function (r) { return r.tableId === 'Personnes' && /(^|,)Email/.test(r.colIds); })[0];
      if (gest && courriels) ajouts.push({ resource: carte[courriels.id], aclFormula: gest.aclFormula, permissionsText: '+RU', rulePos: maxPos + 4.95, memo: 'Gestionnaires de l’annuaire : corrigent les courriels' });
      // Ressources déjà réglées par un autre outil.
      res.filter(dansDoc).forEach(function (r) {
        var la = regles.filter(function (y) { return y.resource === dansDoc(r).id; }).sort(function (a, b) { return (a.rulePos || 0) - (b.rulePos || 0); });
        var manque = sch.acl.rules.filter(function (n) {
          return n.resource === r.id && /^-/.test(n.permissionsText || '') && n.aclFormula !== 'True' && !la.some(function (y) { return y.aclFormula === n.aclFormula && y.permissionsText === n.permissionsText; });
        }).sort(function (a, b) { return a.rulePos - b.rulePos; });
        // Avant toute règle qui accorde un droit ; celles qui visent les seuls éditeurs, juste avant ce qui est accordé aux éditeurs.
        [true, false].forEach(function (tous) {
          var l = manque.filter(function (n) { return /^user\.Access in \[EDITOR\]/.test(n.aclFormula) !== tous; });
          var k = la.findIndex(function (y) { return /^\+/.test(y.permissionsText || '') && (tous || (/^user\.Access in \[EDITOR/.test(y.aclFormula || '') && !/\.Gestion_annuaire\b/.test(y.aclFormula))); });
          if (k < 0) k = Math.max(0, la.length - 1);
          var fin = la[k] ? la[k].rulePos || 0 : maxPos + 1, debut = k > 0 ? la[k - 1].rulePos || 0 : fin - 1;
          l.forEach(function (n, x) { ajouts.push(Object.assign({}, n, { resource: dansDoc(r).id, rulePos: debut + (fin - debut) * (x + 1) / (l.length + 1) })); });
        });
      });
      var a = [];
      if (neuves.length) a.push(['BulkAddRecord', '_grist_ACLResources', neuves.map(function (r) { return carte[r.id]; }), { tableId: neuves.map(function (r) { return r.tableId; }), colIds: neuves.map(function (r) { return r.colIds; }) }]);
      if (ajouts.length) a.push(['BulkAddRecord', '_grist_ACLRules', ajouts.map(function () { return null; }), {
        resource: ajouts.map(function (r) { return r.resource; }), aclFormula: ajouts.map(function (r) { return r.aclFormula || ''; }),
        aclFormulaParsed: ajouts.map(function (r) { return r.aclFormulaParsed || ''; }), permissionsText: ajouts.map(function (r) { return r.permissionsText || ''; }),
        rulePos: ajouts.map(function (r) { return r.rulePos; }), memo: ajouts.map(function (r) { return r.memo || ''; }), userAttributes: ajouts.map(function (r) { return r.userAttributes || ''; })
      }]);
      return a.length ? grist.docApi.applyUserActions(a).catch(function (err) {
        // Le rechargement du document coupe la connexion : ce n'est pas un échec.
        if (/disposed|closed|disconnect/i.test(String((err && err.message) || err))) return null;
        throw err;
      }) : null;
    });
  }

  function installer(exemple) {
    var sch, ordre, complements = [];
    function metaFraiche() {
      return Promise.all([grist.docApi.fetchTable('_grist_Tables'), grist.docApi.fetchTable('_grist_Tables_column')]).then(function (m) {
        return { tables: lignesDepuisColonnes(m[0]), cols: lignesDepuisColonnes(m[1]) };
      });
    }
    function opts(c) { return c.widgetOptions ? JSON.stringify(c.widgetOptions) : ''; }
    function estRef(c) { return /^Ref(List)?:/.test(c.type); }
    return fetch('schema.json').then(function (r) { return r.json(); }).then(function (j) {
      sch = sansTablesAutres(j); ordre = Object.keys(sch.tables).filter(function (t) { return !aTable(t); });
      // Tables partagées déjà présentes (Personnes, Structures… créées par un autre outil) :
      // on les garde telles quelles et on ajoute seulement les colonnes qui leur manquent.
      complements = colonnesManquantes(sch);
      // 1. Tables avec leurs colonnes simples (ni référence, ni formule).
      var a1 = ordre.map(function (t) {
        return ['AddTable', t, sch.tables[t].filter(function (c) { return !estRef(c) && !c.isFormula; }).map(function (c) {
          var o = { id: c.id, type: c.type, isFormula: false };
          if (c.label) o.label = c.label;
          if (c.formula) o.formula = c.formula;
          if (c.widgetOptions) o.widgetOptions = opts(c);
          return o;
        })];
      });
      complements.filter(function (m) { return !estRef(m.c) && !m.c.isFormula; }).forEach(function (m) {
        a1.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: false, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      return a1.length ? grist.docApi.applyUserActions(a1) : null;
    }).then(function () {
      // 2. Références, puis formules : toutes les tables existent désormais.
      var a = [];
      ordre.forEach(function (t) { sch.tables[t].filter(estRef).forEach(function (c) {
        a.push(['AddColumn', t, c.id, { type: c.type, isFormula: !!c.isFormula, formula: c.formula || '', label: c.label || c.id, widgetOptions: opts(c) }]);
      }); });
      complements.filter(function (m) { return estRef(m.c); }).forEach(function (m) {
        a.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: !!m.c.isFormula, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      ordre.forEach(function (t) { sch.tables[t].filter(function (c) { return !estRef(c) && c.isFormula; }).forEach(function (c) {
        a.push(['AddColumn', t, c.id, { type: c.type, isFormula: true, formula: c.formula || '', label: c.label || c.id, widgetOptions: opts(c) }]);
      }); });
      complements.filter(function (m) { return !estRef(m.c) && m.c.isFormula; }).forEach(function (m) {
        a.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: true, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      return a.length ? grist.docApi.applyUserActions(a) : null;
    }).then(function () {
      // Colonnes ajoutées à une table existante : sa valeur par défaut (« Membre », vrai…)
      // ne vaut que pour les nouvelles lignes. On la donne aussi aux lignes déjà présentes.
      var parTable = {};
      complements.forEach(function (m) {
        if (m.c.isFormula || !m.c.formula) return;
        var f = String(m.c.formula).trim(), v;
        if (f === 'True') v = true; else if (f === 'False') v = false;
        else if (/^"[^"]*"$/.test(f)) v = f.slice(1, -1); else return;
        (parTable[m.table] = parTable[m.table] || {})[m.c.id] = v;
      });
      return Promise.all(Object.keys(parTable).map(function (t) {
        return grist.docApi.fetchTable(t).then(function (c) {
          var ids = c.id || [];
          if (!ids.length) return null;
          var champs = {};
          Object.keys(parTable[t]).forEach(function (k) { champs[k] = ids.map(function () { return parTable[t][k]; }); });
          return grist.docApi.applyUserActions([['BulkUpdateRecord', t, ids, champs]]);
        });
      }));
    }).then(metaFraiche).then(function (m) {
      // 3. Libellés affichés des références et dépendances des formules de déclenchement.
      function col(t, c) { var tb = m.tables.filter(function (x) { return x.tableId === t; })[0]; return tb && m.cols.filter(function (x) { return x.parentId === tb.id && x.colId === c; })[0]; }
      var a = [];
      var ajoutees = {};
      complements.forEach(function (m) { (ajoutees[m.table] = ajoutees[m.table] || {})[m.c.id] = 1; });
      Object.keys(sch.tables).forEach(function (t) { sch.tables[t].forEach(function (c) {
        if (ordre.indexOf(t) < 0 && !(ajoutees[t] && ajoutees[t][c.id])) return;
        var moi = col(t, c.id);
        if (!moi) return;
        if (c.visibleCol && estRef(c)) {
          var cible = c.type.split(':')[1], v = col(cible, c.visibleCol);
          if (v) { a.push(['ModifyColumn', t, c.id, { visibleCol: v.id }]); a.push(['SetDisplayFormula', t, null, moi.id, '$' + c.id + '.' + c.visibleCol]); }
        }
        if (c.recalcWhen || (c.recalcDeps && c.recalcDeps.length)) {
          var deps = (c.recalcDeps || []).map(function (d) { var x = col(t, d); return x && x.id; }).filter(Boolean);
          a.push(['ModifyColumn', t, c.id, { recalcWhen: c.recalcWhen || 0, recalcDeps: deps.length ? ['L'].concat(deps) : null }]);
        }
      }); });
      return a.length ? grist.docApi.applyUserActions(a) : null;
    }).then(function () {
      // 4. Exemple fictif (avant les règles d'accès, qui rechargent le document).
      if (!exemple) return null;
      return fetch('donnees-fictives/exemple.json').then(function (r) { return r.json(); }).then(function (ex) {
        var a = [];
        Object.keys(sch.tables).forEach(function (t) {
          var lignes = ex[t]; if (!lignes || !lignes.length) return;
          var modifiables = sch.tables[t].filter(function (c) { return !c.isFormula; }).map(function (c) { return c.id; });
          var cles = []; lignes.forEach(function (l) { Object.keys(l).forEach(function (k) { if (k !== 'id' && modifiables.indexOf(k) >= 0 && cles.indexOf(k) < 0) cles.push(k); }); });
          var cols = {};
          cles.forEach(function (k) {
            var type = (sch.tables[t].filter(function (c) { return c.id === k; })[0] || {}).type || '';
            cols[k] = lignes.map(function (l) {
              var v = l[k] === undefined ? null : l[k];
              if (typeof v === 'string' && /^Date/.test(type)) v = saisieVersDate(v);
              if (Array.isArray(v) && v[0] !== 'L') v = ['L'].concat(v);
              return v;
            });
          });
          a.push(['BulkAddRecord', t, lignes.map(function (l) { return l.id; }), cols]);
        });
        return grist.docApi.applyUserActions(a);
      });
    }).then(function () {
      // 5. Règles d'accès du modèle, en dernier et en un seul lot : Grist recharge le document
      //    (et ce widget) dès que les règles changent. Les identifiants négatifs relient
      //    les règles aux ressources créées dans le même lot.
      return poserRegles(sch);
    }).then(function () {
      etat.alerte = { type: 'success', texte: 'Espace projets installé, avec ses règles d\'accès.' + (exemple ? ' L\'exemple fictif est chargé.' : '') + ' Créez maintenant votre profil.' };
      return charger();
    }).then(assurerCompte).then(function () { location.hash = '#/profil'; rendre(); }).catch(function (err) {
      etat.alerte = { type: 'error', texte: 'Installation impossible ou incomplète : seuls les propriétaires du document peuvent créer des tables et des règles. (' + ((err && err.message) || err) + ')' };
      rendre();
    });
  }

  function rendre() {
    var r = route();
    var html;
    monterCoque();
    if (configLab && etat.alerte && configLab.ongletActif() !== 'vue') { configLab.message(etat.alerte.type, etat.alerte.texte); etat.alerte = null; }
    if (configLab) configLab.rafraichir('roles');
    if (!DEMO && !aTable('Projets')) { app.innerHTML = vueInstallation(); return; }
    if (r.vue === 'fiche') html = vueFiche(r.id);
    else if (r.vue === 'form') html = vueFormulaire(r.id);
    else if (r.vue === 'pilotage') html = vuePilotage();
    else if (r.vue === 'profil') html = vueProfil();
    else if (r.vue === 'travail') html = vueTravail();
    else html = vueBanque();
    app.innerHTML = bandeauMiseAJour() + html + piedContact(r);
  }

  // --- Champs de la fiche projet : masquer ceux d'origine, ajouter les siens ------

  var CHAMPS_MASQUABLES = [
    ['Resume', 'En bref'], ['Origine', 'Origine du projet'], ['Structures_associees', 'Structures associées'],
    ['Commanditaire', 'Mission confiée par'], ['Mission', 'Mission confiée'], ['Objectifs', 'Objectifs attendus'],
    ['Date_debut', 'Début'], ['Echeance', 'Échéance prévisionnelle'], ['Thematiques', 'Thématiques']
  ];
  var TYPES_CHAMP = [['court', 'Texte court', 'Text'], ['long', 'Texte long', 'Text'], ['choix', 'Choix dans une liste', 'Choice'],
    ['date', 'Date', 'Date'], ['nombre', 'Nombre', 'Numeric']];

  // Champs d'origine que les réglages peuvent ajouter à la carte de projet.
  var CHAMPS_CARTE = [['Thematiques', 'Thématiques'], ['Origine', 'Origine du projet'], ['Commanditaire', 'Mission confiée par'], ['Mission', 'Mission confiée'],
    ['Objectifs', 'Objectifs attendus'], ['Structures_associees', 'Structures associées'], ['Date_debut', 'Début']];
  // Filtres de la banque : structure, phase et état par défaut ; les autres se choisissent dans les réglages.
  var FILTRES_DEFAUT = ['structure', 'phase', 'etat'];
  // Colonnes que l'application gère déjà dans la table Projets : elles ne se proposent pas comme champ supplémentaire.
  var COLONNES_NATIVES = ['Titre', 'Resume', 'Structure_porteuse', 'Porteurs', 'Equipe', 'Structures_associees', 'Phase', 'Etat', 'Origine', 'Commanditaire', 'Mission', 'Objectifs',
    'Thematiques', 'Date_debut', 'Echeance', 'Visibilite', 'Cree_par', 'Cree_le', 'Maj_le', 'Acces', 'Lecteurs', 'Avancement', 'Derniere_activite', 'Jours_sans_activite', 'Archive',
    'Contributeurs', 'Admins', 'Config_suivi', 'manualSort'];

  function masque(champ) { return (reglages.champsMasques || []).indexOf(champ) !== -1; }

  // Champs personnalisés dont la colonne existe dans la table Projets.
  function champsPerso() {
    return (Array.isArray(reglages.champsPerso) ? reglages.champsPerso : []).filter(function (c) {
      return c && /^[A-Za-z][A-Za-z0-9_]*$/.test(c.id || '') && c.label && aColonne('Projets', c.id);
    });
  }

  function valeurPerso(c, p) {
    var v = p[c.id];
    if (v === null || v === undefined || v === '') return '';
    return c.type === 'date' ? dateTexte(v) : String(v);
  }

  function identifiantChamp(libelle) {
    var id = sansAccent(libelle).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!id) return '';
    id = id.charAt(0).toUpperCase() + id.slice(1);
    return /^[0-9]/.test(id) ? 'C_' + id : id;
  }

  function colonneProjetsPrise(id) {
    if (DEMO) return Object.keys((data.Projets || [])[0] || {}).indexOf(id) !== -1;
    return aColonne('Projets', id);
  }

  // Colonnes de Projets que l'on peut reprendre comme champ de la fiche : données (pas de formule), de type simple, pas encore utilisées.
  function colonnesExistantes(b) {
    var prises = (b.champsPerso || []).map(function (c) { return c.id; });
    function libre(id) { return COLONNES_NATIVES.indexOf(id) === -1 && prises.indexOf(id) === -1 && !/^gristHelper_/.test(id) && /^[A-Za-z][A-Za-z0-9_]*$/.test(id); }
    var res = [];
    if (DEMO) {
      var premiere = (data.Projets || [])[0] || {};
      Object.keys(premiere).forEach(function (k) {
        if (!libre(k) || k === 'id') return;
        res.push({ id: k, label: k.replace(/_/g, ' '), type: typeof premiere[k] === 'number' ? 'nombre' : 'court', choix: [] });
      });
      return res;
    }
    // Une colonne vide créée dans Grist est une « colonne de formule sans formule » : elle devient colonne de données dès la première saisie.
    var t = (meta.tables || []).filter(function (x) { return x.tableId === 'Projets'; })[0];
    (meta.colonnes || []).filter(function (c) { return t && c.parentId === t.id && (!c.isFormula || !String(c.formula || '').trim()) && libre(c.colId); }).forEach(function (c) {
      var o = {};
      try { o = JSON.parse(c.widgetOptions || '{}'); } catch (e) { o = {}; }
      var type = c.type === 'Text' ? (o.wrap ? 'long' : 'court') : c.type === 'Choice' ? 'choix' : c.type === 'Date' ? 'date' : (c.type === 'Numeric' || c.type === 'Int') ? 'nombre' : '';
      if (type) res.push({ id: c.colId, label: c.label || c.colId, type: type, choix: type === 'choix' && Array.isArray(o.choices) ? o.choices : [] });
    });
    return res;
  }

  // Valeur d'un champ d'origine, en texte, pour la carte.
  function valeurNative(id, p) {
    if (id === 'Thematiques') return liste(p.Thematiques).join(', ');
    if (id === 'Structures_associees') return liste(p.Structures_associees).map(libelleStructure).filter(Boolean).join(', ');
    if (id === 'Commanditaire') return nomPersonne(p.Commanditaire);
    if (id === 'Date_debut') return p.Date_debut ? dateTexte(p.Date_debut) : '';
    if (id === 'Mission' || id === 'Objectifs') return resumeCourt(p[id]);
    return p[id] ? String(p[id]) : '';
  }
  function carteChamps() {
    var choisis = Array.isArray(reglages.carteChamps) ? reglages.carteChamps : [];
    return CHAMPS_CARTE.filter(function (c) { return choisis.indexOf(c[0]) !== -1 && !masque(c[0]); });
  }

  // Filtres proposés dans la banque : [clé, libellé, options]. Les clés d'origine, ou l'identifiant d'un champ à choix.
  function filtresDisponibles(persoChoix) {
    var l = [['structure', 'Structure'], ['phase', 'Phase'], ['etat', 'État'], ['Thematiques', 'Thématiques'], ['Origine', 'Origine du projet']];
    (persoChoix || []).forEach(function (c) { l.push([c.id, c.label]); });
    return l;
  }
  function filtresActifs() {
    var choisis = Array.isArray(reglages.filtres) ? reglages.filtres : FILTRES_DEFAUT;
    var perso = champsPerso().filter(function (c) { return c.type === 'choix'; });
    return filtresDisponibles(perso).filter(function (f) { return choisis.indexOf(f[0]) !== -1; });
  }
  function optionsFiltre(cle) {
    if (cle === 'phase') return PHASES;
    if (cle === 'etat') return ETATS;
    if (cle === 'Thematiques') return THEMATIQUES;
    if (cle === 'Origine') return ORIGINES;
    var c = champsPerso().filter(function (x) { return x.id === cle; })[0];
    return c ? (c.choix || []) : [];
  }

  var nouveauChamp = { label: '', type: 'court', choix: '', aide: '', requis: false, carte: false };

  function sectionCarte(b) {
    var choisis = Array.isArray(b.carteChamps) ? b.carteChamps : [];
    var h = '<section><h2 class="fr-h5">Carte de projet</h2><p class="fr-text--sm">Champs d\'origine affichés sur les cartes de la banque, en plus du titre, des étiquettes, de la structure et des porteurs. Pour vos propres champs, cochez « Afficher sur la carte » ci-dessus.</p>' +
      '<fieldset class="fr-fieldset" aria-labelledby="rg-carte-leg"><legend class="fr-fieldset__legend fr-sr-only" id="rg-carte-leg">Champs affichés sur la carte</legend>';
    CHAMPS_CARTE.forEach(function (c) {
      h += '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-carte-' + c[0] + '" data-carte-natif="' + c[0] + '"' +
        (choisis.indexOf(c[0]) !== -1 ? ' checked' : '') + '><label class="fr-label" for="rg-carte-' + c[0] + '">' + esc(c[1]) + '</label></div></div>';
    });
    return h + '</fieldset></section>';
  }

  function sectionFiltres(b) {
    var choisis = Array.isArray(b.filtres) ? b.filtres : FILTRES_DEFAUT;
    var perso = (b.champsPerso || []).filter(function (c) { return c.type === 'choix'; });
    var h = '<section><h2 class="fr-h5">Filtres de la banque</h2><p class="fr-text--sm">La recherche, le tri et « Inclure les projets terminés » restent toujours là. Cochez les filtres à proposer en plus. Vos champs « Choix dans une liste » sont proposés aussi.</p>' +
      '<fieldset class="fr-fieldset" aria-labelledby="rg-filtres-leg"><legend class="fr-fieldset__legend fr-sr-only" id="rg-filtres-leg">Filtres affichés</legend>';
    filtresDisponibles(perso).forEach(function (f) {
      h += '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-filtre-' + esc(f[0]) + '" data-filtre-banque="' + esc(f[0]) + '"' +
        (choisis.indexOf(f[0]) !== -1 ? ' checked' : '') + '><label class="fr-label" for="rg-filtre-' + esc(f[0]) + '">' + esc(f[1]) + '</label></div></div>';
    });
    return h + '</fieldset></section>';
  }

  function sectionBento(b) {
    var actif = Array.isArray(b.bento) && b.bento.length > 0;
    var h = '<section><h2 class="fr-h5">Agencement de la fiche projet</h2>' +
      '<p class="fr-text--sm">Par défaut, la fiche garde sa présentation d\'origine. Activez l\'agencement libre pour choisir l\'ordre, la largeur et la présence de chaque bloc. Les blocs vides ne s\'affichent pas. L\'onglet Aperçu montre le résultat.</p>' +
      '<div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-bento-actif" data-bento="actif"' + (actif ? ' checked' : '') + '><label class="fr-label" for="rg-bento-actif">Agencement libre de la fiche</label></div>';
    if (actif) {
      var l = bentoComplet(b.bento);
      h += '<div class="sp-bento-reglage">';
      l.forEach(function (x, i) {
        var nom = BLOCS_FICHE.filter(function (d) { return d[0] === x.id; })[0][1];
        h += '<div class="sp-bento-ligne"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-bl-' + x.id + '" data-bento="visible" data-id="' + x.id + '"' + (x.visible ? ' checked' : '') + '><label class="fr-label" for="rg-bl-' + x.id + '">' + esc(nom) + '</label></div>' +
          '<div class="fr-select-group"><label class="fr-label fr-sr-only" for="rg-bt-' + x.id + '">Largeur du bloc ' + esc(nom) + '</label><select class="fr-select" id="rg-bt-' + x.id + '" data-bento="taille" data-id="' + x.id + '">' +
          TAILLES_BLOC.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === x.taille ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select></div>' +
          '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline" data-bento-deplacer="-1" data-id="' + x.id + '"' + (i === 0 ? ' disabled' : '') + ' title="Monter ' + esc(nom) + '">Monter</button>' +
          '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline" data-bento-deplacer="1" data-id="' + x.id + '"' + (i === l.length - 1 ? ' disabled' : '') + ' title="Descendre ' + esc(nom) + '">Descendre</button></div>';
      });
      h += '</div>';
    }
    return h + '</section>';
  }

  function sectionChamps(b) {
    b.champsMasques = b.champsMasques || [];
    b.champsPerso = b.champsPerso || [];
    var h = '<section><h2 class="fr-h5">Champs de la fiche projet</h2>' +
      '<p class="fr-text--sm">Décochez un champ d\'origine pour le masquer partout (formulaire, fiche, carte). Ses données restent dans Grist : rien n\'est supprimé.</p>' +
      '<fieldset class="fr-fieldset" aria-labelledby="rg-masques-leg"><legend class="fr-fieldset__legend fr-sr-only" id="rg-masques-leg">Champs d\'origine affichés</legend>';
    CHAMPS_MASQUABLES.forEach(function (c) {
      h += '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-masque-' + c[0] + '" data-champ-masque="' + c[0] + '"' +
        (b.champsMasques.indexOf(c[0]) === -1 ? ' checked' : '') + '><label class="fr-label" for="rg-masque-' + c[0] + '">' + esc(c[1]) + '</label></div></div>';
    });
    h += '</fieldset><h3 class="fr-h6">Vos champs</h3>';
    if (!b.champsPerso.length) h += '<p class="sp-vide">Aucun champ personnalisé.</p>';
    b.champsPerso.forEach(function (c) {
      var type = TYPES_CHAMP.filter(function (t) { return t[0] === c.type; })[0];
      h += '<div class="sp-champ-perso"><p class="fr-mb-1v"><strong>' + esc(c.label) + '</strong> · ' + esc(type ? type[1] : c.type) +
        ' · colonne <code>' + esc(c.id) + '</code>' + (aColonne('Projets', c.id) && !DEMO ? '' : ' <span class="fr-badge fr-badge--sm fr-badge--info">Créée à l\'enregistrement</span>') + '</p>' +
        '<div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-req-' + c.id + '" data-perso="' + esc(c.id) + '" data-drapeau="requis"' + (c.requis ? ' checked' : '') + '><label class="fr-label" for="rg-req-' + c.id + '">Obligatoire</label></div>' +
        '<div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-car-' + c.id + '" data-perso="' + esc(c.id) + '" data-drapeau="carte"' + (c.carte ? ' checked' : '') + '><label class="fr-label" for="rg-car-' + c.id + '">Afficher sur la carte</label></div>' +
        '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary" data-action="retirer-champ-perso" data-id="' + esc(c.id) + '">Retirer des réglages</button></div>';
    });
    var exist = colonnesExistantes(b);
    h += '<h3 class="fr-h6 fr-mt-2w">Utiliser une colonne existante</h3>';
    if (!exist.length) h += '<p class="fr-text--sm">Aucune autre colonne de données dans la table <code>Projets</code> : toutes sont déjà gérées par l\'application ou reprises ci-dessus.</p>';
    else {
      h += '<p class="fr-text--sm">Colonnes de la table <code>Projets</code> que vous avez ajoutées dans Grist : choisissez-en une pour l\'afficher et la saisir dans la fiche. Aucune colonne n\'est créée ni modifiée.</p>' +
        '<div class="sp-champ-perso"><div class="fr-select-group"><label class="fr-label" for="nc-existante">Colonne</label><select class="fr-select" id="nc-existante">' +
        exist.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.label) + (c.label !== c.id ? ' (' + esc(c.id) + ')' : '') + ' · ' + esc((TYPES_CHAMP.filter(function (t) { return t[0] === c.type; })[0] || [0, c.type])[1]) + '</option>'; }).join('') +
        '</select></div><button type="button" class="fr-btn fr-btn--sm fr-mt-1w" data-action="utiliser-colonne">Ajouter à la fiche</button></div>';
    }
    var n = nouveauChamp;
    h += '<h3 class="fr-h6 fr-mt-2w">Ajouter un champ</h3><div class="sp-champ-perso">' +
      '<div class="fr-input-group"><label class="fr-label" for="nc-label">Libellé</label><input class="fr-input" id="nc-label" data-nouveau="label" value="' + esc(n.label) + '"></div>' +
      '<div class="fr-select-group"><label class="fr-label" for="nc-type">Type</label><select class="fr-select" id="nc-type" data-nouveau="type">' +
      TYPES_CHAMP.map(function (t) { return '<option value="' + t[0] + '"' + (n.type === t[0] ? ' selected' : '') + '>' + esc(t[1]) + '</option>'; }).join('') + '</select></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="nc-choix">Valeurs possibles<span class="fr-hint-text">Pour le type « Choix » : une valeur par ligne.</span></label><textarea class="fr-input" rows="3" id="nc-choix" data-nouveau="choix">' + esc(n.choix) + '</textarea></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="nc-aide">Aide sous le champ (facultatif)</label><input class="fr-input" id="nc-aide" data-nouveau="aide" value="' + esc(n.aide) + '"></div>' +
      '<div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="nc-requis" data-nouveau="requis"' + (n.requis ? ' checked' : '') + '><label class="fr-label" for="nc-requis">Obligatoire à la saisie</label></div>' +
      '<div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="nc-carte" data-nouveau="carte"' + (n.carte ? ' checked' : '') + '><label class="fr-label" for="nc-carte">Afficher sur la carte</label></div>' +
      '<button type="button" class="fr-btn fr-btn--sm fr-mt-1w" data-action="ajouter-champ-perso">Ajouter le champ</button></div></section>';
    return h;
  }

  function ajouterChampPerso() {
    var n = nouveauChamp, b = brouillonReglages;
    var label = String(n.label || '').trim();
    function refus(t) { if (configLab) configLab.message('error', t); }
    if (!label) { refus('Indiquez le libellé du champ.'); return; }
    var id = identifiantChamp(label);
    if (!id) { refus('Le libellé doit contenir au moins une lettre ou un chiffre.'); return; }
    if (colonneProjetsPrise(id) || b.champsPerso.some(function (c) { return c.id === id; })) {
      refus(colonneProjetsPrise(id) ? 'La colonne « ' + id + ' » existe déjà dans la table Projets : choisissez-la dans « Utiliser une colonne existante » plus haut.' : 'Le nom de colonne « ' + id + ' » est déjà pris : choisissez un autre libellé.'); return;
    }
    var choix = String(n.choix || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    if (n.type === 'choix' && !choix.length) { refus('Indiquez au moins une valeur possible pour un champ « Choix ».'); return; }
    b.champsPerso.push({ id: id, label: label, type: n.type, aide: String(n.aide || '').trim(), requis: !!n.requis, carte: !!n.carte, choix: n.type === 'choix' ? choix : [] });
    nouveauChamp = { label: '', type: 'court', choix: '', aide: '', requis: false, carte: false };
    if (configLab) { rafraichirReglages(); configLab.modifie(true); configLab.message('info', 'Champ « ' + label + ' » ajouté. Enregistrez les réglages pour créer la colonne dans Grist.'); }
  }

  // --- Réglages (propriétaires du document) ---------------------------------

  var brouillonReglages = null;
  var LISTES_REGLABLES = [
    ['phases', 'Phases du projet (colonnes du kanban)', 'Projets', 'Phase'],
    ['etats', 'États du projet', 'Projets', 'Etat'],
    ['origines', 'Origines du projet', 'Projets', 'Origine'],
    ['thematiques', 'Thématiques', 'Projets', 'Thematiques'],
    ['etatsAction', 'États des actions du plan', 'Actions', 'Etat'],
    ['typesJournal', 'Types de messages du journal', 'Journal', 'Type'],
    ['typesDocument', 'Types de documents', 'Documents', 'Type']
  ];
  var COULEURS_REGLABLES = [['phases', 'phases', 'Couleur des phases'], ['etats', 'etats', 'Couleur des états'], ['typesJournal', 'typesJournal', 'Couleur des types de messages']];

  var configLab = null;
  // Les réglages sont répartis en sous-onglets : une modification peut toucher plusieurs d'entre eux.
  function rafraichirReglages() { if (configLab) ['reglages', 'banque', 'fiche', 'listes'].forEach(function (i) { configLab.rafraichir(i); }); }
  function reglagesPropres() {
    var b = brouillonReglages;
    b.listes = b.listes || {}; b.couleurs = b.couleurs || {};
    return '<div class="cl-panneau"><p class="fr-text--sm">Réservé aux propriétaires du document. Les réglages sont enregistrés dans la description de la colonne <code>' + NOM_COLONNE_CONFIG + '</code> de la table Projets. Les autres sous-onglets règlent la banque, la fiche projet, les listes et les rôles.</p><div class="sp-reglages">' +
      sectionUsage(b) + sectionAutres(b) + sectionDemonstration(b) + '</div></div>';
  }
  // Sous-onglets des réglages : chacun reçoit le même cadre que l'onglet Général.
  function cadreReglages(contenu) { return '<div class="cl-panneau"><div class="sp-reglages">' + contenu + '</div></div>'; }
  function reglagesBanque() { var b = brouillonReglages; return cadreReglages(sectionCarte(b) + sectionFiltres(b)); }
  function reglagesFiche() { var b = brouillonReglages; return cadreReglages(sectionBento(b) + sectionChamps(b) + sectionRdv()); }
  function reglagesListes() {
    var b = brouillonReglages;
    b.listes = b.listes || {}; b.couleurs = b.couleurs || {};
    var h = '<section><h2 class="fr-h5">Listes de valeurs</h2><p class="fr-text--sm">Une valeur par ligne. À l\'enregistrement, les listes de choix des colonnes Grist sont mises à jour. Renommer une valeur ne modifie pas les projets existants.</p>';
    LISTES_REGLABLES.forEach(function (l) {
      var val = (b.listes[l[0]] && b.listes[l[0]].length ? b.listes[l[0]] : DEFAUTS[l[0]]).join('\n');
      h += '<div class="fr-input-group"><label class="fr-label" for="rg-' + l[0] + '">' + esc(l[1]) + '<span class="fr-hint-text">Colonne ' + l[2] + '.' + l[3] + '</span></label>' +
        '<textarea class="fr-input" rows="4" id="rg-' + l[0] + '" data-reglage-liste="' + l[0] + '">' + esc(val) + '</textarea></div>';
    });
    h += '</section><section><h2 class="fr-h5">Couleurs des étiquettes</h2>';
    COULEURS_REGLABLES.forEach(function (cr) {
      var valeurs = (b.listes[cr[0]] && b.listes[cr[0]].length ? b.listes[cr[0]] : DEFAUTS[cr[0]]);
      var perso = b.couleurs[cr[1]] || {};
      h += '<h3 class="fr-h6">' + esc(cr[2]) + '</h3><div class="sp-reglages__couleurs">';
      valeurs.forEach(function (v, i) {
        var actuelle = perso[v] || '';
        var montree = actuelle || (cr[1] === 'phases' ? COULEUR_PHASE[v] : cr[1] === 'etats' ? COULEUR_ETAT[v] : COULEUR_JOURNAL[v]);
        h += '<div class="sp-reglages__couleur">' + badge(v, montree, false) +
          '<label class="fr-sr-only" for="rgc-' + cr[1] + i + '">Couleur de ' + esc(v) + '</label>' +
          '<input type="color" id="rgc-' + cr[1] + i + '" data-reglage-couleur="' + cr[1] + '" data-valeur="' + esc(v) + '" value="' + esc(/^#/.test(montree || '') ? montree : fondEtiquette(montree)) + '">' +
          (actuelle ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline" data-reglage-couleur-defaut="' + cr[1] + '" data-valeur="' + esc(v) + '">Par défaut</button>' : '') + '</div>';
      });
      h += '</div>';
    });
    return cadreReglages(h + '</section>');
  }
  function sectionAutres(b) {
    return '<section><h2 class="fr-h5">Autres réglages</h2>' +
      '<div class="fr-input-group"><label class="fr-label" for="rg-domaine">Domaine des adresses électroniques<span class="fr-hint-text">Sert à suggérer l\'adresse d\'un collègue (prénom.nom@domaine). Exemple : mon-administration.fr. Vide : pas de suggestion.</span></label>' +
      '<input class="fr-input" id="rg-domaine" data-reglage="domaineCourriel" value="' + esc(b.domaineCourriel || '') + '"></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="rg-jours">Alerte « projet à relancer » après (jours sans activité)</label>' +
      '<input class="fr-input" type="number" min="1" id="rg-jours" data-reglage="joursAlerte" value="' + esc(b.joursAlerte || 60) + '"></div>' +
      '<div class="fr-select-group"><label class="fr-label" for="rg-charge">Tableau « Actions par responsable » de la vue d\'ensemble<span class="fr-hint-text">Il montre qui porte le plus d\'actions, et les retards de chacun. À ouvrir à tous seulement si l\'équipe en est d\'accord.</span></label>' +
      '<select class="fr-select" id="rg-charge" data-reglage="chargeVisible">' + [['', 'Visible des personnes qui administrent le suivi'], ['tous', 'Visible de tous'], ['non', 'Masqué']].map(function (o) { return '<option value="' + o[0] + '"' + ((b.chargeVisible || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '</section>';
  }
  // Usage : catalogue (vitrine des projets, fiche seule) ou gestion de projet (plan d'action, volets, journal, documents).
  function sectionUsage(b) {
    var u = b.usage === 'catalogue' ? 'catalogue' : 'gestion';
    var choix = [['gestion', 'Gestion de projet', 'Banque des projets, fiches avec plan d\'action, volets, journal, documents, Mon travail et vue d\'ensemble.'],
      ['catalogue', 'Catalogue de projets', 'Banque des projets et fiches de présentation seulement : pour faire connaître les projets, sans les piloter ici. Les données déjà saisies sont gardées.']];
    return '<section><h2 class="fr-h5">Usage de l\'outil</h2><fieldset class="fr-fieldset"><legend class="fr-sr-only">Usage de l\'outil</legend>' + choix.map(function (c) {
      return '<div class="fr-fieldset__element"><div class="fr-radio-group"><input type="radio" id="rg-usage-' + c[0] + '" name="rg-usage" value="' + c[0] + '" data-reglage-usage' + (u === c[0] ? ' checked' : '') + '>' +
        '<label class="fr-label" for="rg-usage-' + c[0] + '">' + c[1] + '<span class="fr-hint-text">' + c[2] + '</span></label></div></div>';
    }).join('') + '</fieldset></section>';
  }
  function modeCatalogue() { return reglages.usage === 'catalogue'; }
  // Document de démonstration : aucune ligne Comptes ni fiche créée pour qui l'ouvre ; auteur fictif sur ce qui est créé.
  function sectionDemonstration(b) {
    var ps = (data.Personnes || []).filter(function (p) { return !p.Archive; });
    return '<section><h2 class="fr-h5">Document de démonstration</h2>' +
      '<div class="fr-checkbox-group fr-mb-2w"><input type="checkbox" id="rg-demo" data-reglage-demo' + (b.demonstration === true ? ' checked' : '') + '>' +
      '<label class="fr-label" for="rg-demo">Ce document sert de démonstration<span class="fr-hint-text">Personne n\'y est reconnu : aucune ligne n\'est ajoutée à Comptes, aucune fiche n\'est créée à partir de l\'adresse de la personne connectée, ' +
      'et ce qui est créé porte un auteur fictif au lieu de son adresse et de son nom. À réserver à un document de données fictives : les droits par personne ne s\'y appliquent plus dans l\'outil.</span></label></div>' +
      '<div class="fr-select-group"><label class="fr-label" for="rg-demo-profil">Profil affiché dans la démonstration<span class="fr-hint-text">La personne fictive dont on voit « Mon travail ».</span></label>' +
      '<select class="fr-select" id="rg-demo-profil" data-reglage-demo-profil><option value="">Première personne de l\'annuaire</option>' +
      ps.map(function (p) { return '<option value="' + p.id + '"' + (num(b.profilDemonstration) === p.id ? ' selected' : '') + '>' + esc(p.Nom || '') + '</option>'; }).join('') + '</select></div></section>';
  }
  function reglagesRoles() { return '<div class="cl-panneau sp-reglages">' + sectionRoles() + '</div>'; }

  // Rôle « Administration » : voit et gère tous les projets, y compris restreints. Attribué par les propriétaires.
  var rolesBrouillon = {};
  function sectionRoles() {
    if (!aColonne('Personnes', 'Role')) {
      return '<section><h2 class="fr-h5">Rôle « Administration »</h2><p class="fr-text--sm">Mettez d\'abord le document à jour (bandeau en haut de page).</p></section>';
    }
    var personnes = personnesTriees();
    var h = '<section><h2 class="fr-h5">Rôle « Administration »</h2>' +
      '<p class="fr-text--sm">Les personnes cochées voient et gèrent tous les projets, y compris les projets restreints. Les autres voient les projets ouverts et ceux où elles sont désignées. ' +
      'La personne est reconnue par l\'adresse électronique de sa fiche, qui doit être celle de son compte Grist.</p>';
    if (!personnes.length) return h + '<p class="sp-vide">Aucune personne dans l\'annuaire.</p></section>';
    h += '<fieldset class="fr-fieldset" aria-labelledby="rg-roles-leg"><legend class="fr-fieldset__legend fr-sr-only" id="rg-roles-leg">Personnes en Administration</legend>';
    personnes.forEach(function (x) {
      var coche = (rolesBrouillon[x.id] || x.Role) === 'Administration';
      h += '<div class="fr-fieldset__element"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="rg-role-' + x.id + '" data-role="' + x.id + '"' + (coche ? ' checked' : '') + '>' +
        '<label class="fr-label" for="rg-role-' + x.id + '">' + esc(x.Nom || 'Sans nom') + (emailDe(x) ? '<span class="fr-hint-text">' + esc(emailDe(x)) + '</span>' : '<span class="fr-hint-text">Sans adresse : ne peut pas être reconnue</span>') + '</label></div></div>';
    });
    return h + '</fieldset><button type="button" class="fr-btn fr-btn--secondary fr-btn--sm" data-action="enregistrer-roles">Enregistrer les rôles</button></section>';
  }
  function enregistrerRoles() {
    var ids = Object.keys(rolesBrouillon).map(num).filter(function (id) { return idx.Personnes[id] && (idx.Personnes[id].Role || 'Membre') !== rolesBrouillon[id]; });
    if (!ids.length) { etat.alerte = { type: 'info', texte: 'Aucun rôle modifié.' }; rendre(); return; }
    executer([['BulkUpdateRecord', 'Personnes', ids, { Role: ids.map(function (id) { return rolesBrouillon[id]; }) }]], 'Rôles enregistrés.', function () { rolesBrouillon = {}; },
      'Grist a refusé l\'enregistrement : seuls les propriétaires du document attribuent le rôle « Administration ».');
  }

  function monterCoque() {
    var z = document.getElementById('sp-coque');
    if (configLab || !z || !window.ConfigLab) return;
    brouillonReglages = JSON.parse(JSON.stringify(reglages || {}));
    brouillonReglages.page = brouillonReglages.page || { marque: 'République\nfrançaise', titre: 'Suivi des projets', pied: { accessibilite: '' } };
    configLab = window.ConfigLab.monter(z, {
      nom: 'Widget projet',
      vue: { libelle: 'Projets', element: app },
      ongletInitial: route().vue === 'reglages' ? 'reglages' : 'vue',
      page: brouillonReglages.page,
      onglets: [
        { id: 'reglages', libelle: 'Général', rendre: function (zone) { zone.innerHTML = reglagesPropres(); } },
        { id: 'banque', libelle: 'Banque', rendre: function (zone) { zone.innerHTML = reglagesBanque(); } },
        { id: 'fiche', libelle: 'Fiche projet', rendre: function (zone) { zone.innerHTML = reglagesFiche(); } },
        { id: 'listes', libelle: 'Listes et couleurs', rendre: function (zone) { zone.innerHTML = reglagesListes(); } },
        { id: 'roles', libelle: 'Rôles', rendre: function (zone) { zone.innerHTML = reglagesRoles(); } }
      ],
      // Aperçu réel : l'outil lui-même, avec les réglages en cours de saisie (même non enregistrés).
      surApercu: function (ouvert) {
        if (ouvert && configLab && configLab.estModifie() && brouillonReglages) { avantApercu = reglages; reglages = brouillonReglages; rendre(); }
        else if (!ouvert && avantApercu) { reglages = avantApercu; avantApercu = null; rendre(); }
      },
      publication: { mode: 'connecte', adresseWidget: location.href.split('#')[0].split('?')[0], texte: 'Les projets restreints ne sont visibles que des personnes désignées et du rôle Administration (onglet Rôles).',
        publier: {
          lienDoc: (brouillonReglages.publication && brouillonReglages.publication.lienDoc) || '',
          texte: 'La banque des projets s\'affiche en page complète, sans compte Grist, en lecture seule : liste, recherche et fiche de présentation. Les projets « Restreint » ne sont jamais publiés. Ni les personnes, ni le plan d\'action, ni le journal, ni les documents ne sont lus par la page publique.',
          champs: [{ libelle: 'Phases publiées (facultatif)', aide: 'Noms de phases séparés par des virgules. Vide : toutes les phases des projets non restreints.', exemple: 'Réalisation, Clôture', valeur: (brouillonReglages.publication && brouillonReglages.publication.phases) || '' }],
          construire: function (l) { return window.GristPublic ? window.GristPublic.lien(location.href.split('#')[0].split('?')[0], { doc: l, table: 'Projets' }) : null; },
          surChangement: function (l, champs) { brouillonReglages.publication = { lienDoc: l, phases: (champs && champs[0] && champs[0].valeur) || '' }; }
        } },
      surEnregistrer: enregistrerReglages
    });
  }

  // Aperçu : la vraie page (banque et fiche d'un projet) avec les réglages en cours, non interactive.
  var avantApercu = null;
  function apercuReel() {
    var sauve = reglages;
    reglages = brouillonReglages || reglages;
    try {
      var projets = projetsFiltres();
      var html = '<div inert>' + vueBanque();
      if (projets.length) html += '<hr><h2 class="fr-h4">Fiche d\'un projet</h2><h3 class="fr-h5">' + esc(projets[0].Titre || '') + '</h3>' + ongletPresentation(projets[0]);
      return html + '</div>';
    } catch (e) {
      return '<p>Aperçu indisponible : ' + esc((e && e.message) || e) + '</p>';
    } finally { reglages = sauve; }
  }

  function enregistrerReglages() {
    var b = brouillonReglages;
    if (DEMO) {
      appliquerReglages(JSON.parse(JSON.stringify(b)));
      rendre();
      if (configLab) { configLab.enregistre(); configLab.message('info', 'Mode démonstration : appliqué à l\'écran, rien n\'est enregistré. Dans Grist, les réglages sont enregistrés dans le document.'); }
      return;
    }
    LISTES_REGLABLES.forEach(function (l) {
      var champ = document.getElementById('rg-' + l[0]);
      if (!champ) return;
      var valeurs = champ.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      var defaut = DEFAUTS[l[0]];
      if (valeurs.join('|') === defaut.join('|')) delete b.listes[l[0]]; else b.listes[l[0]] = valeurs;
    });
    b.majLe = new Date().toISOString();
    var actions = [];
    if (!meta.colConfig) actions.push(['AddColumn', 'Projets', NOM_COLONNE_CONFIG, { type: 'Text', label: NOM_COLONNE_CONFIG }]);
    actions.push(['ModifyColumn', 'Projets', NOM_COLONNE_CONFIG, { description: JSON.stringify(b) }]);
    // Champs personnalisés : une colonne Grist par champ, créée si elle manque. Jamais supprimée.
    (b.champsPerso || []).forEach(function (c) {
      if (aColonne('Projets', c.id)) return;
      var type = TYPES_CHAMP.filter(function (t) { return t[0] === c.type; })[0];
      var def = { type: type ? type[2] : 'Text', isFormula: false, formula: '', label: c.label };
      if (c.type === 'choix') def.widgetOptions = JSON.stringify({ choices: c.choix || [] });
      if (c.type === 'long') def.widgetOptions = JSON.stringify({ widget: 'TextBox', wrap: true });
      actions.push(['AddColumn', 'Projets', c.id, def]);
    });
    // Listes de choix des colonnes Grist alignées sur les réglages.
    LISTES_REGLABLES.forEach(function (l) {
      if (!b.listes[l[0]]) return;
      var table = meta.tables.filter(function (t) { return t.tableId === l[2]; })[0];
      var col = table && meta.colonnes.filter(function (c) { return c.parentId === table.id && c.colId === l[3]; })[0];
      if (!col || !/^Choice/.test(col.type)) return;
      var opts = {};
      try { opts = JSON.parse(col.widgetOptions || '{}'); } catch (e) { opts = {}; }
      opts.choices = b.listes[l[0]];
      actions.push(['ModifyColumn', l[2], l[3], { widgetOptions: JSON.stringify(opts) }]);
    });
    // Le domaine est aussi recopié dans Parametres (Domaine_courriel), lu par la formule Personnes.A_verifier.
    var ligneDomaine = (data.Parametres || []).filter(function (r) { return r.Cle === 'Domaine_courriel'; })[0];
    var domaine = String(b.domaineCourriel || '').replace(/^@/, '').trim();
    if (data.Parametres) {
      if (ligneDomaine) actions.push(['UpdateRecord', 'Parametres', ligneDomaine.id, { Valeur: domaine }]);
      else actions.push(['AddRecord', 'Parametres', null, { Cle: 'Domaine_courriel', Valeur: domaine }]);
    }
    return grist.docApi.applyUserActions(actions).then(function () {
      meta.colConfig = true;
      return charger();
    }).then(function () {
      appliquerReglages(b);
      if (configLab) { configLab.enregistre(); configLab.message('success', 'Réglages enregistrés.'); }
      rendre();
    }).catch(function (err) {
      if (configLab) configLab.message('error', 'Enregistrement impossible : seuls les propriétaires du document peuvent modifier les réglages. (' + ((err && err.message) || err) + ')');
    });
  }

  function piedContact(r) {
    var p = r.vue === 'fiche' || (r.vue === 'form' && r.id) ? idx.Projets[r.id] : null;
    var lien = lienContact('Suivi des projets – signalement' + (p ? ' – ' + (p.Titre || 'projet ' + p.id) : ''),
      "Contacter l'administrateur du suivi");
    return lien ? '<p class="sp-contact fr-text--sm">Une erreur, une personne désignée par erreur, une question ? ' + lien + '</p>' : '';
  }

  function blocAlerte() {
    if (!etat.alerte) return '';
    return '<div class="fr-alert fr-alert--sm fr-alert--' + etat.alerte.type + ' sp-alerte">' +
      '<p>' + esc(etat.alerte.texte) + '</p></div>';
  }

  function champSelect(id, libelle, valeur, options, attrs, vide) {
    var html = '<div class="fr-select-group"><label class="fr-label" for="' + id + '">' + esc(libelle) + '</label>' +
      '<select class="fr-select" id="' + id + '" ' + (attrs || '') + '>';
    if (vide !== false) html += '<option value="">' + esc(vide || 'Tous') + '</option>';
    options.forEach(function (o) {
      var v = typeof o === 'object' ? o.v : o;
      var t = typeof o === 'object' ? o.t : o;
      html += '<option value="' + esc(v) + '"' + (String(v) === String(valeur) ? ' selected' : '') + '>' + esc(t) + '</option>';
    });
    return html + '</select></div>';
  }

  // --- Banque des projets ----------------------------------------------------

  function projetsFiltres() {
    var f = etat.filtres;
    var q = sansAccent(f.q.trim());
    var filtres = filtresActifs();
    var structs = f.structure && filtres.some(function (x) { return x[0] === 'structure'; }) ? descendants(num(f.structure)) : null;
    var liste_ = data.Projets.filter(function (p) {
      if (!f.archives && p.Archive) return false;
      for (var i = 0; i < filtres.length; i++) {
        var k = filtres[i][0], v = f[k];
        if (!v || k === 'structure') continue;
        if (k === 'phase') { if (p.Phase !== v) return false; }
        else if (k === 'etat') { if (p.Etat !== v) return false; }
        else if (k === 'Thematiques') { if (liste(p.Thematiques).indexOf(v) === -1) return false; }
        else if (String(p[k] === undefined || p[k] === null ? '' : p[k]) !== v) return false;
      }
      if (structs && structs.indexOf(num(p.Structure_porteuse)) === -1) return false;
      if (q) {
        var texte = sansAccent([p.Titre, p.Resume, p.Mission, cheminDe(p.Structure_porteuse),
          nomsPersonnes(p.Porteurs), liste(p.Thematiques).join(' ')].join(' '));
        if (texte.indexOf(q) === -1) return false;
      }
      return true;
    });
    liste_.sort(function (a, b) {
      if (f.tri === 'echeance') return (a.Echeance || 9e12) - (b.Echeance || 9e12);
      if (f.tri === 'titre') return String(a.Titre).localeCompare(String(b.Titre), 'fr');
      return (b.Derniere_activite || 0) - (a.Derniere_activite || 0);
    });
    return liste_;
  }

  function vueBanque() {
    var f = etat.filtres;
    var projets = projetsFiltres();
    var html = navigation('banque') + blocAlerte();
    html += '<div class="sp-titre-ligne"><div><h1 class="fr-h3">Banque des projets</h1>' +
      '<p class="fr-mb-0">' + projets.length + ' projet' + (projets.length > 1 ? 's' : '') + ' affiché' + (projets.length > 1 ? 's' : '') + '</p></div>' +
      '<div class="lab-gestes">' + (projets.length ? window.ExportLab.bouton('projets', { csv: true, imprimer: true }) : '') +
      (PUBLIC ? '' : '<button class="fr-btn fr-icon-add-line fr-btn--icon-left" data-action="nouveau">Déclarer un projet</button>') + '</div></div>';

    html += '<div class="sp-filtres">' +
      '<div class="fr-input-group"><label class="fr-label" for="f-q">Rechercher</label>' +
      '<input class="fr-input" id="f-q" type="search" data-filtre="q" value="' + esc(f.q) + '" placeholder="Titre, structure, porteur…"></div>' +
      filtresActifs().map(function (fl) {
        var k = fl[0];
        if (k === 'structure') return champSelect('f-structure', 'Structure (et ses services)', f.structure, structuresTriees().map(function (s) { return { v: s.id, t: s.Chemin }; }), 'data-filtre="structure"', 'Toutes');
        return champSelect('f-' + k, fl[1], f[k] || '', optionsFiltre(k), 'data-filtre="' + esc(k) + '"', k === 'phase' ? 'Toutes' : undefined);
      }).join('') +
      champSelect('f-tri', 'Trier par', f.tri, [
        { v: 'activite', t: 'Activité la plus récente' }, { v: 'echeance', t: 'Échéance la plus proche' }, { v: 'titre', t: 'Titre' }
      ], 'data-filtre="tri"', false) +
      '<div class="fr-checkbox-group"><input type="checkbox" id="f-archives" data-filtre="archives"' + (f.archives ? ' checked' : '') + '>' +
      '<label class="fr-label" for="f-archives">Inclure les projets terminés et archivés</label></div>' +
      '</div>';

    if (!projets.length) {
      html += data.Projets.length
        ? '<p class="sp-vide">Aucun projet ne correspond à ces critères.</p>'
        : '<div class="fr-callout"><h2 class="fr-callout__title fr-h5">Aucun projet déclaré pour l\'instant</h2>' +
          '<p class="fr-callout__text">' + (PUBLIC ? 'Aucun projet n\'est publié pour l\'instant.' : 'La banque se remplit au fil des déclarations. Commencez par « Déclarer un projet ».') + '</p></div>';
      return html;
    }

    html += '<div class="sp-cartes">' + projets.map(carteProjet).join('') + '</div>';
    return html;
  }

  // Export de la liste affichée : mêmes filtres, et seulement les informations visibles sur les cartes.
  window.ExportLab.definir('projets', {
    imprimer: function () { window.print(); },
    csv: function () {
      var natifs = carteChamps(), perso = champsPerso().filter(function (c) { return c.carte; });
      return window.ExportLab.csv('projets', [['Projet', 'Phase', 'État', 'Structure', 'Porteurs', 'Échéance', 'Actions faites (%)'].concat(natifs.map(function (c) { return c[1]; }), perso.map(function (c) { return c.label; }))].concat(projetsFiltres().map(function (p) {
        return [p.Titre || 'Projet sans titre', p.Phase || '', p.Etat || '', cheminDe(p.Structure_porteuse) || '', nomsPersonnes(p.Porteurs) || '', p.Echeance && !masque('Echeance') ? dateTexte(p.Echeance) : '', p.Avancement === null || p.Avancement === undefined ? '' : p.Avancement]
          .concat(natifs.map(function (c) { return valeurNative(c[0], p) || ''; }), perso.map(function (c) { return valeurPerso(c, p) || ''; }));
      })));
    }
  });

  function carteProjet(p) {
    var badges = '<li>' + badge(p.Phase, COULEUR_PHASE[p.Phase]) + '</li><li>' + badge(p.Etat, COULEUR_ETAT[p.Etat]) + '</li>';
    if (p.Visibilite === 'Restreint') badges += '<li>' + badge('Restreint', 'orange-terre-battue') + '</li>';
    if (p.Visibilite === 'Fiche seule') badges += '<li>' + badge('Fiche seule', 'beige-gris-galet') + '</li>';
    if (!p.Archive && p.Jours_sans_activite !== null && p.Jours_sans_activite >= JOURS_ALERTE) {
      badges += '<li>' + badge('Sans activité depuis ' + p.Jours_sans_activite + ' j', 'error') + '</li>';
    }
    var details = [];
    if (p.Echeance && !masque('Echeance')) details.push('Échéance : ' + dateTexte(p.Echeance));
    carteChamps().forEach(function (c) { var v = valeurNative(c[0], p); if (v) details.push(c[1] + ' : ' + v); });
    champsPerso().forEach(function (c) { var v = c.carte ? valeurPerso(c, p) : ''; if (v) details.push(c.label + ' : ' + v); });
    if (p.Avancement !== null && p.Avancement !== undefined) details.push(p.Avancement + ' % des actions faites');

    return '<div class="fr-card fr-enlarge-link">' +
      '<div class="fr-card__body"><div class="fr-card__content">' +
      '<h2 class="fr-card__title"><a href="#/projet/' + p.id + '">' + esc(p.Titre || 'Projet sans titre') + '</a></h2>' +
      (p.Resume && !masque('Resume') ? '<p class="fr-card__desc">' + esc(resumeCourt(p.Resume)) + '</p>' : '') +
      '<div class="fr-card__start"><ul class="sp-badges">' + badges + '</ul>' +
      '<p class="fr-card__detail fr-icon-building-line">' + esc(libelleStructure(p.Structure_porteuse) || 'Structure non renseignée') + '</p></div>' +
      '<div class="fr-card__end">' +
      (nomsPersonnes(p.Porteurs) ? '<p class="fr-card__detail fr-icon-user-line">' + esc(nomsPersonnes(p.Porteurs)) + '</p>' : '') +
      (details.length ? '<p class="fr-card__detail">' + esc(details.join(' · ')) + '</p>' : '') +
      '</div></div></div></div>';
  }

  // --- Fiche projet ----------------------------------------------------------

  function vueFiche(id) {
    var p = idx.Projets[id];
    if (!p) {
      return '<p><a class="fr-link fr-icon-arrow-left-line fr-link--icon-left" href="#/">Banque des projets</a></p>' +
        '<p>Ce projet n\'existe pas, ou vous n\'avez pas le droit de le consulter.</p>';
    }
    var acts = actionsDu(id), jour = journalDu(id), docs = documentsDu(id);
    var html = '<p><a class="fr-link fr-icon-arrow-left-line fr-link--icon-left" href="#/">Banque des projets</a></p>' + blocAlerte();

    html += '<div class="sp-titre-ligne"><div>' +
      '<ul class="sp-badges"><li>' + badge(p.Phase, COULEUR_PHASE[p.Phase], false) + '</li><li>' + badge(p.Etat, COULEUR_ETAT[p.Etat], false) + '</li>' +
      (p.Visibilite === 'Restreint' ? '<li>' + badge('Restreint', 'orange-terre-battue', false) + '</li>' : '') +
      (p.Visibilite === 'Fiche seule' ? '<li>' + badge('Fiche seule', 'beige-gris-galet', false) + '</li>' : '') + '</ul>' +
      '<h1 class="fr-h2">' + esc(p.Titre || 'Projet sans titre') + '</h1>' +
      '<p class="sp-fiche-meta fr-mb-0">' + esc(cheminDe(p.Structure_porteuse) || 'Structure non renseignée') + '</p></div>' +
      (PUBLIC ? '' : '<div class="lab-gestes">' + (modeCatalogue() ? '' : window.ExportLab.bouton('projet', { csv: acts.length ? 'Plan d\'action (CSV)' : false, imprimer: 'Fiche d\'une page (PDF)' })) +
        '<button type="button" class="fr-btn fr-btn--tertiary" data-action="dupliquer" data-id="' + id + '">Dupliquer</button>') +
      '<a class="fr-btn fr-btn--secondary fr-icon-edit-line fr-btn--icon-left" href="#/projet/' + id + '/modifier">Modifier la fiche</a>' + (PUBLIC ? '' : '</div>') + '</div>' +
      (PUBLIC || modeCatalogue() ? '' : fichePapier(p, acts, jour));

    if (PUBLIC || modeCatalogue()) etat.onglet = 'presentation';
    var onglets = PUBLIC || modeCatalogue() ? [['presentation', 'Présentation']] : [
      ['presentation', 'Synthèse'],
      ['plan', "Plan d'action (" + acts.length + ')'],
      ['journal', 'Journal et notes (' + jour.length + ')'],
      ['documents', 'Documents (' + docs.length + ')']
    ].concat(rdvActif() ? [['rendezvous', 'Rendez-vous (' + rdvDu(id).length + ')']] : []);
    var liens = onglets.map(function (o) { return { libelle: o[1], attributs: 'data-action="onglet" data-cible="' + o[0] + '"', actif: etat.onglet === o[0] }; });
    html += window.NavLab.onglets(liens, { libelle: 'Sections de la fiche', id: 'sp-o', classe: 'sp-onglets' });
    var contenu;
    if (etat.onglet === 'plan') contenu = ongletPlan(p, acts);
    else if (etat.onglet === 'journal') contenu = ongletJournal(p, jour);
    else if (etat.onglet === 'documents') contenu = ongletDocuments(p, docs);
    else if (etat.onglet === 'rendezvous' && rdvActif()) contenu = ongletRendezVous(p, rdvDu(id));
    else contenu = blocBilan(p) + (PUBLIC || modeCatalogue() ? '' : syntheseProjet(p, acts, jour, docs)) + ongletPresentation(p);
    return html + window.NavLab.panneau('sp-o', liens, contenu);
  }

  // Fiche d'une page, pour un comité de pilotage : avancement, dernière nouvelle et ce qui reste à faire. Imprimée seulement.
  var LIGNES_PAPIER = 14;
  function fichePapier(p, acts, jour) {
    var fin = function (a) { return estJalon(a) ? dateJalon(a) : a.Fin; };
    var ouvertes = acts.filter(function (a) { return !actionFinie(a); }).sort(function (a, b) { return (fin(a) || 9e12) - (fin(b) || 9e12); });
    var faites = acts.filter(actionFinie).length, retard = ouvertes.filter(actionEnRetard).length, auj = aujourdhuiSec();
    var prochaine = ouvertes.filter(function (a) { return fin(a) && fin(a) >= auj; })[0];
    var dernier = jour.slice().sort(function (a, b) { return (b.Cree_le || 0) - (a.Cree_le || 0); })[0];
    var texte = dernier ? String(dernier.Message || '') : '';
    function chiffre(n, lib, rouge) { return '<li class="' + (rouge ? 'sp-papier__retard' : '') + '"><strong>' + n + '</strong><span>' + lib + '</span></li>'; }
    return '<section class="sp-papier" aria-hidden="true"><p class="sp-papier__meta">Fiche éditée le ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) +
      (cheminDe(p.Structure_porteuse) ? ' · ' + esc(cheminDe(p.Structure_porteuse)) : '') + '</p>' +
      '<p class="fr-h3 fr-mb-1w">' + esc(p.Titre || 'Projet sans titre') + '</p><ul class="sp-badges"><li>' + badge(p.Phase, COULEUR_PHASE[p.Phase]) + '</li><li>' + badge(p.Etat, COULEUR_ETAT[p.Etat]) + '</li></ul>' +
      '<p class="fr-h6">Où en est-on</p><ul class="sp-papier__chiffres">' + chiffre(acts.length ? Math.round(100 * faites / acts.length) + ' %' : '—', 'du plan d\'action fait') +
      chiffre(retard, retard > 1 ? 'actions en retard' : 'action en retard', retard > 0) + chiffre(prochaine ? esc(dateTexte(fin(prochaine))) : '—', 'prochaine échéance') + '</ul>' +
      '<p class="fr-h6">Dernière nouvelle</p><p>' + (dernier ? esc(dateTexte(dernier.Cree_le)) + (dernier.Type ? ', ' + esc(dernier.Type.toLowerCase()) : '') + ' : ' + esc(texte.slice(0, 400)) + (texte.length > 400 ? '…' : '') : 'Aucune nouvelle au journal.') + '</p>' +
      '<p class="fr-h6">Ce qui reste à faire</p>' + (ouvertes.length ? '<table class="sp-table"><thead><tr><th>Action</th><th>Responsable</th><th>Fin prévue</th><th>État</th></tr></thead><tbody>' +
        ouvertes.slice(0, LIGNES_PAPIER).map(function (a) {
          return '<tr><td>' + (estJalon(a) ? '<strong>Jalon</strong> : ' : '') + esc(a.Intitule || '') + '</td><td>' + esc(nomPersonne(a.Responsable)) + '</td><td>' + esc(dateTexte(fin(a))) + '</td><td>' + (actionEnRetard(a) ? badge('En retard', 'error') : esc(a.Etat || ETATS_ACTION[0])) + '</td></tr>';
        }).join('') + '</tbody></table>' + (ouvertes.length > LIGNES_PAPIER ? '<p class="sp-papier__meta">Et ' + (ouvertes.length - LIGNES_PAPIER) + ' autre(s), dans le plan d\'action.</p>' : '') : '<p>' + (acts.length ? 'Tout le plan d\'action est fait.' : 'Aucune action au plan d\'action.') + '</p>') + '</section>';
  }
  window.ExportLab.definir('projet', {
    // La classe n'est posée que le temps de cette impression : imprimer un autre onglet depuis le navigateur reste possible.
    imprimer: function () {
      document.body.classList.add('sp-imprime-fiche');
      window.addEventListener('afterprint', function fin() { window.removeEventListener('afterprint', fin); document.body.classList.remove('sp-imprime-fiche'); });
      window.print();
    },
    csv: function () {
      var p = idx.Projets[route().id];
      return window.ExportLab.csv('plan ' + (p.Titre || 'projet'), [['Action', 'Type', 'Volet', 'Responsable', 'Début', 'Fin', 'État', 'En retard']].concat(arbreActions(actionsDu(p.id)).map(function (x) {
        var a = x.a; return [a.Intitule || '', a.Type || 'Action', num(a.Volet) ? nomVolet(a.Volet) : '', nomPersonne(a.Responsable), estJalon(a) ? '' : dateTexte(a.Debut), dateTexte(estJalon(a) ? dateJalon(a) : a.Fin), a.Etat || ETATS_ACTION[0], actionEnRetard(a) ? 'oui' : ''];
      })));
    }
  });

  // Dupliquer un projet : la fiche, les volets et le plan d'action, dates décalées. Journal, documents et avancement restent à l'original.
  function dupliquerProjet(id) {
    var p = idx.Projets[id];
    if (!p) return;
    var acts = arbreActions(actionsDu(id)).map(function (x) { return x.a; }), volets = voletsActifs() ? voletsDu(id) : [];
    var dates = acts.reduce(function (l, a) { return l.concat([a.Debut, a.Fin]); }, [p.Date_debut]).filter(Boolean), origine = p.Date_debut || (dates.length ? Math.min.apply(null, dates) : null);
    window.ErgoLab.modale({
      titre: 'Dupliquer ce projet', valider: 'Créer le projet',
      corps: '<div class="fr-input-group"><label class="fr-label" for="du-titre">Titre du nouveau projet</label><input class="fr-input" id="du-titre" name="titre" required value="' + esc((p.Titre || 'Projet') + ' (copie)') + '"></div>' +
        (origine ? '<div class="fr-input-group"><label class="fr-label" for="du-debut">Date de début<span class="fr-hint-text">' + (acts.length ? (acts.length > 1 ? 'Les ' + acts.length + ' actions et leurs échéances sont décalées' : 'L\'action et son échéance sont décalées') : 'L\'échéance du projet est décalée') + ' d\'autant : l\'original commence le ' + esc(dateTexte(origine)) + '.</span></label>' +
          '<input class="fr-input" type="date" id="du-debut" name="debut" required value="' + dateVersSaisie(aujourdhuiSec()) + '"></div>' : '') +
        '<p class="fr-text--sm">Les porteurs, l\'équipe et la visibilité sont repris. Le journal, les documents et l\'avancement ne le sont pas.</p>',
      surValider: function (f) {
        var titre = f.elements.titre.value.trim();
        if (!titre) { window.ErgoLab.erreurs([[f.elements.titre, 'Donnez un titre au projet.']]); return false; }
        copierProjet(p, titre, origine ? saisieVersDate(f.elements.debut.value) - origine : 0, acts, volets);
      }
    });
  }
  function copierProjet(p, titre, ecart, acts, volets) {
    var decale = function (d) { return d ? d + ecart : null; }, nouveau = null, nv = {}, na = {};
    var tete = {};
    ['Resume', 'Structure_porteuse', 'Porteurs', 'Equipe', 'Structures_associees', 'Origine', 'Commanditaire', 'Mission', 'Objectifs', 'Thematiques', 'Visibilite'].concat(champsPerso().map(function (c) { return c.id; })).forEach(function (c) { if (p[c] !== undefined) tete[c] = p[c]; });
    Object.assign(tete, { Titre: titre, Phase: PHASES[0], Etat: ETATS[0], Date_debut: decale(p.Date_debut), Echeance: decale(p.Echeance) });
    var refs = function (res) { return (res && res.retValues) || []; };
    etat.alerte = null;
    ecrire([['AddRecord', 'Projets', null, seulementColonnes('Projets', tete)]]).then(function (res) {
      nouveau = refs(res)[0];
      if (!volets.length) return null;
      return ecrire(volets.map(function (v) {
        return ['AddRecord', 'Volets', null, seulementColonnes('Volets', { Projet: nouveau, Nom: v.Nom || '', Description: v.Description || '', Responsables: v.Responsables || null, Membres: v.Membres || null, Ecriture_reservee: !!v.Ecriture_reservee, Ordre: v.Ordre || 0 })];
      })).then(function (r) { refs(r).forEach(function (i, k) { nv[volets[k].id] = i; }); });
    }).then(function () {
      if (!acts.length) return null;
      return ecrire(acts.map(function (a) {
        return ['AddRecord', 'Actions', null, seulementColonnes('Actions', { Projet: nouveau, Intitule: a.Intitule || '', Type: a.Type || 'Action', Volet: nv[num(a.Volet)] || 0, Responsable: num(a.Responsable), Debut: decale(a.Debut), Fin: decale(a.Fin), Etat: ETATS_ACTION[0], Notes: a.Notes || '' })];
      })).then(function (r) {
        refs(r).forEach(function (i, k) { na[acts[k].id] = i; });
        // Rattachements et dépendances : posés une fois toutes les actions créées.
        var liens = acts.map(function (a) {
          var c = {}, deps = liste(a.Depend_de).map(function (d) { return na[num(d)]; }).filter(Boolean);
          if (na[num(a.Parent)]) c.Parent = na[num(a.Parent)];
          if (deps.length) c.Depend_de = versListe(deps);
          c = seulementColonnes('Actions', c);
          return Object.keys(c).length ? ['UpdateRecord', 'Actions', na[a.id], c] : null;
        }).filter(Boolean);
        return liens.length ? ecrire(liens) : null;
      });
    }).then(function () {
      return { type: 'success', texte: 'Projet dupliqué' + (acts.length ? ', avec ' + acts.length + ' action' + (acts.length > 1 ? 's' : '') + ' à faire' : '') + '. Vérifiez les responsables et les dates.' };
    }, function (err) {
      return { type: 'error', texte: (nouveau ? 'Le projet est créé, mais son plan d\'action n\'est pas repris en entier. ' : '') + messageErreur(err) };
    }).then(function (alerte) {
      return (DEMO ? Promise.resolve() : charger()).then(function () {
        if (nouveau) { marquerVu(nouveau); etat.onglet = 'presentation'; ficheCourante = nouveau; etat.garderAlerte = location.hash !== '#/projet/' + nouveau; etat.alerte = alerte; aller('#/projet/' + nouveau); } else { etat.alerte = alerte; rendre(); }
      });
    }).catch(function (err) { etat.alerte = { type: 'error', texte: messageErreur(err) }; rendre(); });
  }

  // Volet Synthèse : où en est le projet, en un coup d'œil, avec un accès direct aux autres volets.
  // Rien de nouveau n'est calculé ou saisi : ce sont les actions, le journal, les documents et les rendez-vous du projet.
  function syntheseProjet(p, acts, jour, docs) {
    var auj = aujourdhuiSec();
    var faites = acts.filter(actionFinie).length, retard = acts.filter(actionEnRetard).length;
    var attente = acts.filter(function (a) { return bloqueePar(a).length; }).length;
    var aVenir = acts.filter(function (a) { var f = estJalon(a) ? dateJalon(a) : a.Fin; return !actionFinie(a) && f && f >= auj; })
      .sort(function (a, b) { return (estJalon(a) ? dateJalon(a) : a.Fin) - (estJalon(b) ? dateJalon(b) : b.Fin); });
    var prochain = aVenir[0];
    var dernier = jour.slice().sort(function (a, b) { return (b.Cree_le || 0) - (a.Cree_le || 0); })[0];
    var rdv = rdvActif() ? rdvDu(p.id).filter(function (r) { return r.Date && r.Date >= auj; }).sort(function (a, b) { return a.Date - b.Date; })[0] : null;
    function carte(titre, valeur, detail, onglet, lien, alerte) {
      return '<div class="sp-synthese__carte' + (alerte ? ' sp-synthese__carte--alerte' : '') + '"><p class="sp-synthese__titre">' + esc(titre) + '</p>' +
        '<p class="sp-synthese__valeur">' + valeur + '</p>' + (detail ? '<p class="sp-synthese__detail">' + detail + '</p>' : '') +
        '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-arrow-right-line fr-btn--icon-right" data-action="aller-onglet" data-cible="' + onglet + '">' + esc(lien) + '</button></div>';
    }
    var h = '<section class="sp-synthese" aria-label="Synthèse du projet">';
    h += carte('Plan d\'action', acts.length ? Math.round(100 * faites / acts.length) + ' %' : '—',
      acts.length ? faites + ' fait' + (faites > 1 ? 's' : '') + ' sur ' + acts.length + (retard ? ' · <strong>' + retard + ' en retard</strong>' : '') + (attente ? ' · ' + attente + ' en attente' : '') : 'Aucune action pour l\'instant.',
      'plan', 'Voir le plan d\'action', retard > 0);
    h += carte('Prochaine échéance', prochain ? esc(dateTexte(estJalon(prochain) ? dateJalon(prochain) : prochain.Fin)) : '—',
      prochain ? (estJalon(prochain) ? 'Jalon : ' : '') + esc(prochain.Intitule || '') : 'Aucune échéance à venir.', 'plan', 'Liste, Kanban ou Chronologie');
    h += carte('Dernière nouvelle', dernier ? esc(dateTexte(dernier.Cree_le)) : '—',
      dernier ? esc((dernier.Type ? dernier.Type + ' : ' : '') + String(dernier.Message || '').slice(0, 120) + (String(dernier.Message || '').length > 120 ? '…' : '')) : 'Le journal est vide.', 'journal', 'Journal et notes');
    h += rdv ? carte('Prochain rendez-vous', esc(dateTexte(rdv.Date)), esc(rdv.Titre || ''), 'rendezvous', 'Rendez-vous')
      : carte('Documents', String(docs.length), docs.length ? 'document' + (docs.length > 1 ? 's' : '') + ' rattaché' + (docs.length > 1 ? 's' : '') + ' au projet' : 'Aucun document.', 'documents', 'Voir les documents');
    h += '</section>';
    // Qui fait quoi : un volet par ligne, ses responsables et son avancement.
    var volets = voletsActifs() ? voletsDu(p.id) : [];
    if (volets.length) {
      h += '<section class="sp-synthese-volets" aria-label="Volets du projet"><h3 class="fr-h6">Volets du projet</h3><ul class="sp-volets__resume">' + volets.map(function (v) {
        var av = acts.filter(function (a) { return num(a.Volet) === v.id && !estJalon(a) && a.Etat !== 'Abandonné'; });
        var f = av.filter(function (a) { return a.Etat === 'Fait'; }).length, r = av.filter(actionEnRetard).length, pc = av.length ? Math.round(100 * f / av.length) : 0;
        return '<li><span class="sp-volet__nom">' + esc(v.Nom || 'Volet sans nom') + '</span><span class="fr-text--xs">' + esc(nomsPersonnes(v.Responsables) || 'Sans responsable') + '</span>' +
          '<span class="sp-jauge" aria-hidden="true"><span style="width:' + pc + '%"></span></span><span class="fr-text--xs">' + (av.length ? pc + ' %' + (r ? ' · <strong>' + r + ' en retard</strong>' : '') : 'Aucune action') + '</span></li>';
      }).join('') + '</ul></section>';
    }
    return h + blocIndicateurs(p) + blocBudgets(p);
  }

  // --- Bilan : quatre questions courtes quand le projet se termine ---------------
  var QUESTIONS_BILAN = [['Reussites', 'Ce qui a marché', 'Qu\'est-ce qui a marché ?', 'Ce que vous referiez à l\'identique.'], ['Difficultes', 'Ce qui a été difficile', 'Qu\'est-ce qui a été difficile ?', ''],
    ['A_refaire', 'À refaire autrement', 'Que faudrait-il refaire autrement ?', ''], ['Reutilisable', 'Réutilisable par d\'autres', 'Qu\'est-ce que d\'autres peuvent réutiliser ?', 'Un élément par ligne. Pour un lien : « Livret d\'accueil : https://… ».']];
  function bilanActif() { return DEMO || aColonne('Projets', 'Bilan'); }
  function bilanRempli(p) { return [p.Bilan].concat(QUESTIONS_BILAN.map(function (q) { return p[q[0]]; })).some(function (v) { return typeof v === 'string' && v.trim(); }); }
  // Texte saisi, avec ses liens cliquables : « Titre : https://… » devient un lien portant ce titre.
  function texteAvecLiens(t) {
    var l = String(t || '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    var h = l.map(function (x) {
      var m = /^(.*?)[\s:–-]*\b(https?:\/\/[^\s<>"']+)\s*$/.exec(x);
      return m && lienSur(m[2]) ? '<a class="fr-link" href="' + esc(m[2]) + '" target="_blank" rel="noopener noreferrer">' + esc(m[1].trim() || m[2]) + '</a>' : esc(x);
    });
    return h.length > 1 ? '<ul class="sp-bilan__liste"><li>' + h.join('</li><li>') + '</li></ul>' : '<p class="sp-texte fr-mb-0">' + (h[0] || '') + '</p>';
  }
  function blocBilan(p) {
    if (!bilanActif()) return '';
    if (PUBLIC && !p.Bilan_catalogue) return '';
    if (etat.editionBilan === p.id && !PUBLIC) return formulaireBilan(p);
    var plein = bilanRempli(p), finit = p.Phase === 'Bilan' || p.Phase === 'Clos' || p.Etat === 'Terminé';
    if (!plein) {
      if (!finit || PUBLIC || modeCatalogue()) return '';
      return '<div class="fr-callout sp-bilan-invite"><h2 class="fr-callout__title fr-h5">Ce projet se termine : que faut-il en retenir ?</h2>' +
        '<p class="fr-callout__text">Quatre questions courtes, toutes facultatives. Le bilan sert à l\'équipe suivante.</p>' +
        '<button type="button" class="fr-btn" data-action="editer-bilan" data-id="' + p.id + '">Écrire le bilan</button></div>';
    }
    var h = '<section class="sp-bilan" aria-labelledby="sp-bilan-titre"><h2 class="fr-h4" id="sp-bilan-titre">Bilan du projet</h2>' +
      (p.Bilan ? '<p class="sp-texte sp-bilan__resume">' + esc(p.Bilan) + '</p>' : '') + '<div class="sp-bilan__grille">' + QUESTIONS_BILAN.filter(function (q) { return String(p[q[0]] || '').trim(); }).map(function (q) {
        return '<div class="sp-bilan__case"><h3 class="fr-h6">' + esc(q[1]) + '</h3>' + texteAvecLiens(p[q[0]]) + '</div>';
      }).join('') + '</div>';
    if (!PUBLIC && !modeCatalogue()) h += '<div class="sp-actions-ligne"><button type="button" class="fr-btn fr-btn--sm fr-btn--secondary fr-icon-edit-line fr-btn--icon-left" data-action="editer-bilan" data-id="' + p.id + '">Modifier le bilan</button>' +
      '<span class="fr-text--sm fr-mb-0">' + (p.Bilan_catalogue ? 'Montré dans le catalogue des projets.' : 'Visible dans cette fiche seulement.') + '</span></div>';
    return h + '</section>';
  }
  function formulaireBilan(p) {
    var cle = 'bilan-' + p.id, b = brouillon(cle);
    if (!b._init) { b._init = true; ['Bilan'].concat(QUESTIONS_BILAN.map(function (q) { return q[0]; })).forEach(function (c) { b[c] = p[c] || ''; }); b.Bilan_catalogue = !!p.Bilan_catalogue; }
    function zone(c, lib, aide, n) {
      return '<div class="fr-input-group"><label class="fr-label" for="bi-' + c + '">' + esc(lib) + (aide ? '<span class="fr-hint-text">' + esc(aide) + '</span>' : '') + '</label>' +
        '<textarea class="fr-input" id="bi-' + c + '" rows="' + n + '" data-brouillon="' + cle + '" data-champ="' + c + '">' + esc(b[c]) + '</textarea></div>';
    }
    return '<form class="sp-ajout sp-ajout--large" data-form="bilan" data-projet="' + p.id + '"><h2 class="fr-h5 fr-mb-1w">Bilan du projet</h2><p class="fr-hint-text fr-mb-2w">Tout est facultatif. Quelques phrases suffisent.</p>' +
      zone('Bilan', 'En résumé, qu\'est-ce que le projet a changé ?', '', 2) + '<div class="sp-bilan__grille">' + QUESTIONS_BILAN.map(function (q) { return zone(q[0], q[2], q[3], 3); }).join('') + '</div>' +
      '<div class="fr-checkbox-group fr-mb-3w"><input type="checkbox" id="bi-catalogue" data-brouillon-case="' + cle + '" data-champ="Bilan_catalogue"' + (b.Bilan_catalogue ? ' checked' : '') + '><label class="fr-label" for="bi-catalogue">Montrer ce bilan dans le catalogue<span class="fr-hint-text">' +
        (p.Visibilite === 'Restreint' ? 'Ce projet est restreint : son bilan restera réservé aux personnes qui voient le projet.' : 'Le widget Catalogue lit directement ce projet : rien n\'est recopié. Ne citez pas de personne.') + '</span></label></div>' +
      '<div class="sp-actions-ligne"><button class="fr-btn" type="submit">Enregistrer le bilan</button><button class="fr-btn fr-btn--tertiary" type="button" data-action="annuler-bilan">Annuler</button></div></form>';
  }

  // --- Ce que le projet change : trois indicateurs au plus -------------------------
  var MAX_INDICATEURS = 3;
  function indicateursActifs() { return DEMO || aTable('Indicateurs') && aColonne('Indicateurs', 'Nom') && !tableAutre('Indicateurs'); }
  function indicateursDu(id) { return (data.Indicateurs || []).filter(function (i) { return num(i.Projet) === id; }).sort(function (a, b) { return a.id - b.id; }); }
  function nombreLu(v) { if (v === null || v === undefined || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')); return isFinite(n) ? n : null; }
  function mesureTexte(v, u) { return v === null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + (u ? '\u00a0' + u : ''); }
  // Part du chemin entre le point de départ et la cible ; une cible plus basse que le départ (un délai à réduire) compte de la même façon.
  function cheminParcouru(i) {
    var d = nombreLu(i.Depart), c = nombreLu(i.Cible), v = nombreLu(i.Valeur);
    if (d === null || c === null || v === null || d === c) return null;
    return Math.round(100 * (v - d) / (c - d));
  }
  function blocIndicateurs(p) {
    if (!indicateursActifs() || PUBLIC || modeCatalogue()) return '';
    var l = indicateursDu(p.id), ed = etat.editionIndicateur && etat.editionIndicateur.projet === p.id ? etat.editionIndicateur : null;
    var dernier = l.reduce(function (m, i) { return Math.max(m, i.Releve_le || 0); }, 0);
    var h = '<section class="sp-synthese-volets sp-indicateurs" aria-labelledby="sp-ind-titre"><div class="sp-indicateurs__tete"><div><h3 class="fr-h6 fr-mb-0" id="sp-ind-titre">Ce que le projet change</h3>' +
      '<p class="fr-text--xs fr-mb-0">' + (l.length ? (dernier ? 'Dernier relevé le ' + esc(dateTexte(dernier)) : 'Aucun relevé daté') : 'Un à trois résultats à suivre : ce qui change pour les usagers ou les agents, pas le nombre d\'actions faites.') + '</p></div>' +
      (l.length < MAX_INDICATEURS && !(ed && !ed.id) ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--secondary fr-icon-add-line fr-btn--icon-left" data-action="nouvel-indicateur" data-projet="' + p.id + '">Ajouter un indicateur</button>' : '') + '</div>';
    if (l.length) h += '<ul class="sp-indicateurs__liste">' + l.map(function (i) {
      if (ed && ed.id === i.id) return '<li>' + formulaireIndicateur(p, i) + '</li>';
      var pc = cheminParcouru(i), borne = pc === null ? 0 : Math.max(0, Math.min(100, pc)), u = String(i.Unite || '');
      return '<li><div class="sp-indicateur__ligne"><strong>' + esc(i.Nom || 'Indicateur sans nom') + '</strong><span class="sp-indicateur__valeur">' + esc(mesureTexte(nombreLu(i.Valeur), u)) + '</span></div>' +
        '<span class="sp-jauge" aria-hidden="true"><span style="width:' + borne + '%"></span></span>' +
        '<div class="sp-indicateur__ligne fr-text--xs fr-mb-0"><span>Départ : ' + esc(mesureTexte(nombreLu(i.Depart), u)) + '</span><span>' + (pc === null ? '' : pc < 0 ? 'En recul par rapport au départ' : pc >= 100 ? 'Cible atteinte' : pc + '\u00a0% du chemin parcouru') + '</span><span>Cible : ' + esc(mesureTexte(nombreLu(i.Cible), u)) + '</span></div>' +
        '<div class="sp-actions-ligne"><button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-edit-line fr-btn--icon-left" data-action="editer-indicateur" data-id="' + i.id + '" data-projet="' + p.id + '" aria-label="Mettre à jour : ' + esc(i.Nom || '') + '">Mettre à jour</button>' + boutonSuppression('Indicateurs', i.id) + '</div></li>';
    }).join('') + '</ul>';
    if (ed && !ed.id) h += formulaireIndicateur(p, null);
    return h + '</section>';
  }
  function formulaireIndicateur(p, i) {
    var cle = 'indicateur-' + (i ? i.id : 'n' + p.id), b = brouillon(cle);
    if (!b._init) { b._init = true; ['Nom', 'Unite', 'Depart', 'Cible', 'Valeur'].forEach(function (c) { b[c] = i && i[c] !== null && i[c] !== undefined ? String(i[c]).replace('.', c === 'Nom' || c === 'Unite' ? '.' : ',') : ''; }); }
    function champ(c, lib, aide, large) {
      return '<div class="fr-input-group"><label class="fr-label" for="in-' + c + '">' + esc(lib) + (aide ? '<span class="fr-hint-text">' + esc(aide) + '</span>' : '') + '</label><input class="fr-input" id="in-' + c + '"' + (large ? '' : c === 'Unite' ? '' : ' inputmode="decimal"') + ' data-brouillon="' + cle + '" data-champ="' + c + '" value="' + esc(b[c]) + '"></div>';
    }
    return '<form class="sp-ajout sp-ajout--large" novalidate data-form="indicateur" data-projet="' + p.id + '" data-id="' + (i ? i.id : '') + '">' + champ('Nom', 'Ce qui est mesuré', 'Par exemple : délai avant l\'ouverture des accès', true) +
      '<div class="sp-indicateurs__champs">' + champ('Depart', 'Point de départ', '') + champ('Cible', 'Cible', '') + champ('Valeur', 'Valeur du jour', '') + champ('Unite', 'Unité', '') + '</div>' +
      '<div class="sp-actions-ligne"><button class="fr-btn" type="submit">' + (i ? 'Enregistrer' : 'Ajouter l\'indicateur') + '</button><button class="fr-btn fr-btn--tertiary" type="button" data-action="annuler-indicateur">Annuler</button></div></form>';
  }

  // --- Budget du projet (lecture seule, depuis grist-budget) ---------------------
  function censure(v) { return Array.isArray(v) && v[0] === 'C'; }
  function chiffre(v) { var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : 0; }
  function euros(n) {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: Math.round(n) === n ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  }
  function blocBudgets(p) {
    var bs = (data.Budgets || []).filter(function (b) { return num(b.Projet) === p.id; });
    var lignes = [], tot = { alloue: 0, engage: 0, paye: 0 }, detail = 0;
    bs.forEach(function (b) {
      var volet = b.Volet && idx.Volets && idx.Volets[num(b.Volet)] ? idx.Volets[num(b.Volet)].Nom : '';
      var nom = esc(b.Intitule || 'Budget sans intitulé') + (volet ? ' <span class="fr-text--xs">· volet ' + esc(volet) + '</span>' : '') + (b.Exercice ? ' <span class="fr-text--xs">· ' + esc(b.Exercice) + '</span>' : '');
      if (b.Montant_alloue !== undefined && b.Montant_alloue !== null && !censure(b.Montant_alloue)) {
        // Équipe du budget : montants détaillés, calculés par Grist.
        var a = chiffre(b.Montant_alloue), e = chiffre(b.Engage), pa = chiffre(b.Paye), pc = a > 0 ? Math.min(100, Math.round(100 * pa / a)) : 0;
        tot.alloue += a; tot.engage += e; tot.paye += pa; detail++;
        lignes.push('<li><span class="sp-volet__nom">' + nom + '</span><span class="fr-text--xs">' + euros(a) + ' alloués · ' + euros(e) + ' engagés' + (a > 0 && e > a ? ' · <strong>au-delà de l\'enveloppe</strong>' : '') + '</span>' +
          '<span class="sp-jauge" aria-hidden="true"><span style="width:' + pc + '%"></span></span><span class="fr-text--xs">' + (a > 0 ? pc + ' % payé' : 'Sans enveloppe') + '</span></li>');
      } else if (b.Public_montant !== undefined && b.Public_montant !== null && !censure(b.Public_montant)) {
        // Hors de l'équipe : seulement ce que le budget communique.
        var m = chiffre(b.Public_montant), r = chiffre(b.Public_realise), pr = m > 0 ? Math.min(100, Math.round(100 * r / m)) : 0;
        lignes.push('<li><span class="sp-volet__nom">' + nom + '</span><span class="fr-text--xs">' + euros(m) + ' mobilisés (montant communiqué)</span>' +
          '<span class="sp-jauge" aria-hidden="true"><span style="width:' + pr + '%"></span></span><span class="fr-text--xs">' + (m > 0 ? pr + ' % réalisé' : '') + '</span></li>');
      }
    });
    if (!lignes.length) return '';
    return '<section class="sp-synthese-volets sp-synthese-budget" aria-label="Budget du projet"><h3 class="fr-h6">Budget du projet</h3>' +
      (detail > 1 ? '<p class="fr-text--sm">' + euros(tot.alloue) + ' alloués, ' + euros(tot.engage) + ' engagés, ' + euros(tot.paye) + ' payés sur les ' + detail + ' budgets dont vous faites partie de l\'équipe.</p>' : '') +
      '<ul class="sp-budgets__resume">' + lignes.join('') + '</ul>' +
      '<p class="fr-text--xs">Lecture seule. Le détail et la saisie se font dans le suivi budgétaire (widget grist-budget).</p></section>';
  }

  function info(titre, valeur) {
    return '<div><dt>' + esc(titre) + '</dt><dd>' + (valeur ? valeur : '<span class="sp-vide">Non renseigné</span>') + '</dd></div>';
  }

  // Agencement libre de la fiche (« bento ») : blocs ordonnés, de largeur choisie, sur une grille de 6 colonnes.
  // Sans réglage, la fiche garde sa présentation d'origine.
  var BLOCS_FICHE = [['resume', 'En bref'], ['mission', 'Mission confiée'], ['objectifs', 'Objectifs attendus'], ['equipe', 'Porteurs et équipe projet'],
    ['calendrier', 'Calendrier et avancement'], ['details', 'Structures, origine, thématiques'], ['perso', 'Champs personnalisés']];
  var TAILLES_BLOC = [['6', 'Pleine largeur'], ['4', 'Deux tiers'], ['3', 'Moitié'], ['2', 'Un tiers']];
  var BENTO_DEFAUT = [['resume', '6'], ['mission', '4'], ['equipe', '2'], ['objectifs', '3'], ['calendrier', '3'], ['details', '3'], ['perso', '3']];
  function bentoActif() { return Array.isArray(reglages.bento) && reglages.bento.length > 0; }
  function bentoComplet(l) {
    var vus = {}, res = [];
    (Array.isArray(l) ? l : []).forEach(function (x) {
      if (x && BLOCS_FICHE.some(function (d) { return d[0] === x.id; }) && !vus[x.id]) { vus[x.id] = 1; res.push({ id: x.id, taille: ['2', '3', '4', '6'].indexOf(String(x.taille)) !== -1 ? String(x.taille) : '6', visible: x.visible !== false }); }
    });
    BLOCS_FICHE.forEach(function (d) { if (!vus[d[0]]) res.push({ id: d[0], taille: '6', visible: true }); });
    return res;
  }
  function blocFiche(id, p) {
    var themes = liste(p.Thematiques).map(function (t) { return '<li><p class="fr-tag fr-tag--sm">' + esc(t) + '</p></li>'; }).join('');
    var associees = liste(p.Structures_associees).map(libelleStructure).filter(Boolean).join(', ');
    switch (id) {
      case 'resume': return p.Resume && !masque('Resume') ? '<div class="sp-section"><h3>En bref</h3><p class="sp-texte">' + esc(p.Resume) + '</p></div>' : '';
      case 'mission':
        return (p.Mission || p.Commanditaire) && !(masque('Mission') && masque('Commanditaire')) ?
          '<div class="fr-callout sp-section"><h3 class="fr-callout__title">Mission confiée' + (nomPersonne(p.Commanditaire) ? ' par ' + esc(nomPersonne(p.Commanditaire)) : '') + '</h3>' +
          '<p class="fr-callout__text sp-texte">' + esc(p.Mission || 'Consigne non renseignée.') + '</p></div>' : '';
      case 'objectifs': return p.Objectifs && !masque('Objectifs') ? '<div class="sp-section"><h3>Objectifs attendus</h3><p class="sp-texte">' + esc(p.Objectifs) + '</p></div>' : '';
      case 'equipe': return '<dl class="sp-infos">' + info('Porteurs', esc(nomsPersonnes(p.Porteurs))) + info('Équipe projet', esc(nomsPersonnes(p.Equipe))) + '</dl>';
      case 'calendrier':
        return '<dl class="sp-infos">' + (masque('Date_debut') ? '' : info('Début', esc(dateTexte(p.Date_debut)))) +
          (masque('Echeance') ? '' : info('Échéance prévisionnelle', esc(dateTexte(p.Echeance)))) +
          info('Avancement', p.Avancement !== null && p.Avancement !== undefined ? esc(p.Avancement + ' % des actions faites') : '') +
          info('Dernière activité', esc(dateHeureTexte(p.Derniere_activite))) + '</dl>';
      case 'details':
        return '<dl class="sp-infos">' + (masque('Structures_associees') ? '' : info('Structures associées', esc(associees))) + (masque('Origine') ? '' : info('Origine', esc(p.Origine))) +
          (masque('Thematiques') ? '' : info('Thématiques', themes ? '<ul class="fr-tags-group">' + themes + '</ul>' : '')) + '</dl>';
      case 'perso': return champsPerso().length ? '<dl class="sp-infos">' + champsPerso().map(function (c) { return info(c.label, esc(valeurPerso(c, p))); }).join('') + '</dl>' : '';
    }
    return '';
  }
  function ficheBento(p) {
    var h = '<div class="sp-bento">';
    bentoComplet(reglages.bento).forEach(function (x) {
      if (!x.visible) return;
      var c = blocFiche(x.id, p);
      if (c) h += '<div class="sp-bloc sp-bloc--' + x.taille + '">' + c + '</div>';
    });
    return h + '</div>' + blocPasMoi(p);
  }

  function ongletPresentation(p) {
    if (bentoActif()) return ficheBento(p);
    var html = '';
    if (p.Resume && !masque('Resume')) html += '<div class="sp-section"><h3>En bref</h3><p class="sp-texte">' + esc(p.Resume) + '</p></div>';

    if ((p.Mission || p.Commanditaire) && !(masque('Mission') && masque('Commanditaire'))) {
      html += '<div class="fr-callout sp-section"><h3 class="fr-callout__title">Mission confiée' +
        (nomPersonne(p.Commanditaire) ? ' par ' + esc(nomPersonne(p.Commanditaire)) : '') + '</h3>' +
        '<p class="fr-callout__text sp-texte">' + esc(p.Mission || 'Consigne non renseignée.') + '</p></div>';
    }
    if (p.Objectifs && !masque('Objectifs')) html += '<div class="sp-section"><h3>Objectifs attendus</h3><p class="sp-texte">' + esc(p.Objectifs) + '</p></div>';

    var themes = liste(p.Thematiques).map(function (t) { return '<li><p class="fr-tag fr-tag--sm">' + esc(t) + '</p></li>'; }).join('');
    var associees = liste(p.Structures_associees).map(libelleStructure).filter(Boolean).join(', ');

    html += '<dl class="sp-infos">' +
      info('Porteurs', esc(nomsPersonnes(p.Porteurs))) +
      info('Équipe projet', esc(nomsPersonnes(p.Equipe))) +
      (masque('Structures_associees') ? '' : info('Structures associées', esc(associees))) +
      (masque('Origine') ? '' : info('Origine', esc(p.Origine))) +
      (masque('Date_debut') ? '' : info('Début', esc(dateTexte(p.Date_debut)))) +
      (masque('Echeance') ? '' : info('Échéance prévisionnelle', esc(dateTexte(p.Echeance)))) +
      champsPerso().map(function (c) { return info(c.label, esc(valeurPerso(c, p))); }).join('') +
      info('Avancement', p.Avancement !== null && p.Avancement !== undefined ? esc(p.Avancement + ' % des actions faites') : '') +
      info('Dernière activité', esc(dateHeureTexte(p.Derniere_activite))) +
      (masque('Thematiques') ? '' : info('Thématiques', themes ? '<ul class="fr-tags-group">' + themes + '</ul>' : '')) +
      '</dl>' + blocPasMoi(p);
    return html;
  }

  // « Ce n'est pas moi » : pour une personne désignée par erreur (souvent une faute dans l'email).
  function blocPasMoi(p) {
    var moi = etat.moi.profil;
    if (!moi) return '';
    var porteurs = liste(p.Porteurs).map(num), equipe = liste(p.Equipe).map(num);
    var estPorteur = porteurs.indexOf(moi) !== -1;
    if (!estPorteur && equipe.indexOf(moi) === -1) return '';
    if (etat.pasMoi !== p.id) {
      return '<p class="fr-text--sm sp-pas-moi">Vous figurez dans ce projet (' + esc(monRole(p)) + '). Ce n\'est pas vous ? ' +
        '<button type="button" class="fr-link fr-text--sm" data-action="pas-moi" data-id="' + p.id + '">Ce n\'est pas moi</button></p>';
    }
    var seul = estPorteur && porteurs.length === 1;
    var texte = estPorteur && !seul
      ? 'Votre nom sera retiré des porteurs et de l\'équipe. Un message sera laissé au journal du projet.'
      : 'Un message sera laissé au journal pour que ' + (seul ? 'l\'administrateur' : 'un porteur') + ' vous retire du projet.';
    return '<div class="fr-alert fr-alert--warning sp-alerte"><h3 class="fr-alert__title">Ce projet ne vous concerne pas ?</h3>' +
      '<p>' + texte + '</p><ul class="fr-btns-group fr-btns-group--inline-sm fr-btns-group--sm fr-mt-1w">' +
      '<li><button class="fr-btn fr-btn--sm" data-action="confirmer-pas-moi" data-id="' + p.id + '">Confirmer</button></li>' +
      '<li><button class="fr-btn fr-btn--sm fr-btn--tertiary" data-action="annuler-pas-moi">Annuler</button></li></ul></div>';
  }

  function pasMoi(id) {
    var p = idx.Projets[id];
    var moi = etat.moi.profil;
    if (!p || !moi) return;
    var nom = nomPersonne(moi);
    var porteurs = liste(p.Porteurs).map(num);
    var retrait = porteurs.indexOf(moi) !== -1 && porteurs.length > 1;
    var message = retrait
      ? nom + ' a quitté le projet : ajout fait par erreur.'
      : nom + ' signale un ajout fait par erreur dans ce projet. Merci de retirer ce nom de la fiche.';
    etat.pasMoi = null;
    etat.alerte = null;
    // Le message d'abord : une fois retirée, la personne n'a plus le droit d'écrire au journal.
    ecrire([['AddRecord', 'Journal', null, { Projet: id, Type: 'Information', Message: message }]])
      .then(function () {
        if (!retrait) return null;
        var sans = function (ids) { return versListe(liste(ids).map(num).filter(function (x) { return x !== moi; })); };
        return ecrire([['UpdateRecord', 'Projets', id, { Porteurs: sans(p.Porteurs), Equipe: sans(p.Equipe) }]]);
      })
      .then(function () { return DEMO ? null : charger(); })
      .then(function () {
        etat.alerte = { type: 'success', texte: retrait ? 'Votre nom a été retiré du projet.' :
          'Votre signalement est inscrit au journal du projet.' + (contactAdmin() ? ' Vous pouvez aussi écrire à ' + contactAdmin() + '.' : '') };
        if (!idx.Projets[id]) location.hash = '#/'; else rendre();
      })
      .catch(function (err) { etat.alerte = { type: 'error', texte: messageErreur(err) }; rendre(); });
  }

  function optionsPersonnes(valeur, projet) {
    // Les membres du projet d'abord, puis le reste de l'annuaire.
    var membres = liste(projet.Porteurs).concat(liste(projet.Equipe)).map(num);
    var tri = personnesTriees();
    var dedans = tri.filter(function (x) { return membres.indexOf(x.id) !== -1; });
    var dehors = tri.filter(function (x) { return membres.indexOf(x.id) === -1; });
    return dedans.concat(dehors).map(function (x) { return { v: x.id, t: x.Nom }; });
  }

  function brouillon(cle) { return (etat.brouillons[cle] = etat.brouillons[cle] || {}); }

  function boutonSuppression(table, id) {
    var cle = table + ':' + id;
    if (etat.suppression === cle) {
      return '<span class="sp-actions-ligne">' +
        '<button class="fr-btn fr-btn--sm fr-btn--secondary" data-action="supprimer" data-table="' + table + '" data-id="' + id + '">Confirmer la suppression</button>' +
        '<button class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline" data-action="annuler-suppression">Annuler</button></span>';
    }
    return '<button class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-delete-line" title="Supprimer" ' +
      'data-action="demander-suppression" data-table="' + table + '" data-id="' + id + '">Supprimer</button>';
  }

  // --- Plan d'action : arborescence, jalons, dépendances ----------------------

  function actionFinie(a) { return ETATS_ACTION.slice(-2).indexOf(a.Etat) !== -1; }
  function estJalon(a) { return a.Type === 'Jalon'; }
  function dateJalon(a) { return a.Fin || a.Debut || null; }
  function dependances(a) {
    return liste(a.Depend_de).map(num).map(function (i) { return idx.Actions[i]; }).filter(Boolean);
  }
  function bloqueePar(a) {
    if (actionFinie(a)) return [];
    return dependances(a).filter(function (d) { return !actionFinie(d); });
  }
  function actionEnRetard(a) {
    var f = estJalon(a) ? dateJalon(a) : a.Fin;
    return !actionFinie(a) && !!f && f < aujourdhuiSec();
  }
  function sousActions(id) { return (data.Actions || []).filter(function (a) { return num(a.Parent) === id; }); }
  function descendantsAction(id, vus) {
    vus = vus || {};
    var r = [];
    sousActions(id).forEach(function (a) {
      if (vus[a.id]) return;
      vus[a.id] = true;
      r.push(a.id);
      r = r.concat(descendantsAction(a.id, vus));
    });
    return r;
  }
  // Actions qui attendent (directement ou en chaîne) celle-ci : elles ne peuvent pas devenir ses prérequis.
  function attendentAction(id) {
    var r = [], file = [id];
    while (file.length) {
      var x = file.shift();
      (data.Actions || []).forEach(function (a) {
        if (liste(a.Depend_de).map(num).indexOf(x) !== -1 && r.indexOf(a.id) === -1 && a.id !== id) { r.push(a.id); file.push(a.id); }
      });
    }
    return r;
  }
  function cleTriAction(a) { return a.Debut || a.Fin || 9e12; }
  // Ordre d'affichage : chaque action suivie de ses sous-actions, à tout niveau.
  function arbreActions(acts) {
    var ids = acts.map(function (a) { return a.id; });
    var parParent = {};
    acts.forEach(function (a) {
      var k = ids.indexOf(num(a.Parent)) !== -1 ? num(a.Parent) : 0;
      (parParent[k] = parParent[k] || []).push(a);
    });
    var sortie = [], vus = {};
    (function parcourir(k, niveau) {
      (parParent[k] || []).slice().sort(function (a, b) { return (cleTriAction(a) - cleTriAction(b)) || (a.id - b.id); })
        .forEach(function (a) {
          if (vus[a.id]) return;
          vus[a.id] = true;
          sortie.push({ a: a, niveau: niveau });
          parcourir(a.id, niveau + 1);
        });
    })(0, 0);
    acts.forEach(function (a) { if (!vus[a.id]) sortie.push({ a: a, niveau: 0 }); });
    return sortie;
  }
  function progresSousActions(a) {
    var s = sousActions(a.id).filter(function (x) { return x.Etat !== 'Abandonné'; });
    if (!s.length) return null;
    return { faites: s.filter(function (x) { return x.Etat === 'Fait'; }).length, total: s.length };
  }
  function badgesAction(a) {
    var b = [];
    if (estJalon(a)) b.push(badge('Jalon', 'purple-glycine', true));
    var bl = bloqueePar(a);
    if (bl.length) b.push(badge('En attente de : ' + bl.map(function (d) { return d.Intitule || 'sans titre'; }).join(', '), 'warning', true));
    if (actionEnRetard(a)) b.push(badge('En retard', 'error', true));
    var pr = progresSousActions(a);
    if (pr) b.push(badge(pr.faites + '/' + pr.total + ' sous-action' + (pr.total > 1 ? 's' : '') + ' faite' + (pr.faites > 1 ? 's' : ''), pr.faites === pr.total ? 'success' : 'info', true));
    return b.length ? '<span class="sp-badges-ligne">' + b.join(' ') + '</span>' : '';
  }
  function datesAction(a) { return estJalon(a) ? dateTexte(dateJalon(a)) : periodeTexte(a.Debut, a.Fin); }
  // Colonnes présentes dans le document (un document pas encore mis à jour n'a pas les nouvelles).
  function aColonne(table, col) {
    if (DEMO || !meta.lu) return true;
    var t = (meta.tables || []).filter(function (x) { return x.tableId === table; })[0];
    return !!t && (meta.colonnes || []).some(function (c) { return c.parentId === t.id && c.colId === col; });
  }
  // Colonne où écrire le courriel d'une personne, comme l'annuaire (grist-annuaire) : Email_saisi quand Email est
  // une formule (schéma de cet outil), Email quand c'est une donnée (document où l'annuaire a créé Personnes).
  // Sans cela, une personne ajoutée ici n'aurait pas d'adresse pour l'annuaire ni pour ses règles d'accès.
  function colonneCourriel() {
    if (DEMO || !meta.lu) return 'Email_saisi';
    var t = (meta.tables || []).filter(function (x) { return x.tableId === 'Personnes'; })[0];
    var c = t && (meta.colonnes || []).filter(function (x) { return x.parentId === t.id && x.colId === 'Email'; })[0];
    if (c && !(c.isFormula && String(c.formula || '').trim())) return 'Email';
    return 'Email_saisi';
  }
  function seulementColonnes(table, champs) {
    Object.keys(champs).forEach(function (k) { if (!aColonne(table, k)) delete champs[k]; });
    return champs;
  }
  function champDate(id, libelle, valeur, attrs) {
    return '<div class="fr-input-group"><label class="fr-label" for="' + id + '">' + esc(libelle) + '</label>' +
      '<input class="fr-input" type="date" id="' + id + '" value="' + esc(valeur || '') + '" ' + (attrs || '') + '></div>';
  }
  function optionsActions(lignes) {
    return lignes.map(function (x) { return { v: x.a.id, t: new Array(x.niveau + 1).join('— ') + (x.a.Intitule || 'Sans titre') }; });
  }
  var TYPES_ACTION = [{ v: 'Action', t: 'Action' }, { v: 'Jalon', t: 'Jalon (une date clé)' }];

  function ongletPlan(p, actsTous) {
    var cle = 'action-' + p.id, b = brouillon(cle);
    var volets = voletsActifs() ? voletsDu(p.id) : [];
    var fv = volets.length ? (etat.filtreVolet[p.id] || '') : '';
    var acts = !fv ? actsTous : actsTous.filter(function (a) { return fv === 'aucun' ? !num(a.Volet) : num(a.Volet) === num(fv); });
    var jalon = b.Type === 'Jalon';
    var parents = arbreActions(acts).filter(function (x) { return !estJalon(x.a); });
    var attrs = function (c) { return 'data-brouillon="' + cle + '" data-champ="' + c + '"'; };
    // Affichage (Liste, Kanban, Chronologie) en tête du volet, avant le formulaire d'ajout : il se voit sans faire défiler.
    var html = voletsActifs() ? blocVolets(p, actsTous, volets) : '';
    html += actsTous.length ? '<div class="sp-plan__modes">' + selecteurMode('plan', etat.modePlan === 'calendrier' ? 'chronologie' : etat.modePlan, [['liste', 'Liste'], ['kanban', 'Kanban'], ['chronologie', 'Chronologie']], "Affichage du plan d'action") +
      (volets.length ? champSelect('f-volet-' + p.id, 'Volet', fv, [{ v: '', t: 'Tous les volets' }].concat(volets.map(function (v) { return { v: String(v.id), t: v.Nom || 'Volet sans nom' }; })).concat([{ v: 'aucun', t: 'Hors volet' }]), 'data-filtre-volet="' + p.id + '"', false) : '') + '</div>' : '';
    html += '<form class="sp-ajout sp-ajout--plan" data-form="action" data-projet="' + p.id + '" id="sp-ajout-action">' +
      '<div class="fr-input-group sp-ajout__titre"><label class="fr-label" for="a-intitule">' +
      (num(b.Parent) ? 'Nouvelle sous-action de « ' + esc((idx.Actions[num(b.Parent)] || {}).Intitule || '') + ' »' : 'Nouvelle action ou nouveau jalon') + '</label>' +
      '<input class="fr-input" id="a-intitule" ' + attrs('Intitule') + ' value="' + esc(b.Intitule || '') + '" required></div>' +
      champSelect('a-type', 'Type', b.Type || 'Action', TYPES_ACTION, attrs('Type') + ' data-rafraichir', false) +
      (parents.length ? champSelect('a-parent', 'Rattachée à', b.Parent || '', optionsActions(parents), attrs('Parent') + ' data-rafraichir', 'Aucune (action principale)') : '') +
      (volets.length ? champSelect('a-volet', 'Volet', b.Volet || (fv && fv !== 'aucun' ? fv : ''), volets.map(function (v) { return { v: String(v.id), t: v.Nom || 'Volet sans nom' }; }), attrs('Volet'), 'Hors volet') : '') +
      champSelect('a-resp', 'Responsable', b.Responsable || '', optionsPersonnes(b.Responsable, p), attrs('Responsable'), 'Non attribuée') +
      (jalon ? '' : champDate('a-debut', 'Début', b.Debut, attrs('Debut'))) +
      champDate('a-fin', jalon ? 'Date du jalon' : 'Fin', b.Fin, attrs('Fin')) +
      '<button class="fr-btn fr-icon-add-line fr-btn--icon-left" type="submit">Ajouter</button></form>';

    if (!acts.length) {
      return html + '<p class="sp-vide">' + (fv ? 'Aucune action dans ce volet.' : 'Aucune action pour l\'instant. Découpez le projet en actions, puis en sous-actions, et posez des jalons pour les dates clés.') + '</p>';
    }
    var faites = acts.filter(function (a) { return a.Etat === 'Fait'; }).length;
    var attente = acts.filter(function (a) { return bloqueePar(a).length; }).length;
    var retard = acts.filter(actionEnRetard).length;
    html += '<div class="sp-plan__entete"><p class="fr-text--sm fr-mb-0">' + acts.length + ' élément' + (acts.length > 1 ? 's' : '') + ' · ' + faites + ' fait' + (faites > 1 ? 's' : '') +
      (attente ? ' · <strong>' + attente + ' en attente</strong>' : '') + (retard ? ' · <strong>' + retard + ' en retard</strong>' : '') + '</p></div>';
    if (etat.retro && idx.Actions[etat.retro] && num(idx.Actions[etat.retro].Projet) === p.id) html += panneauRetro();
    if (etat.modePlan === 'kanban') return html + kanbanActions(acts);
    if (etat.modePlan === 'chronologie' || etat.modePlan === 'calendrier') return html + chronologieActions(acts);
    return html + listeActions(p, acts, volets.length && !fv ? volets : null);
  }

  // --- Volets du projet : dimensions avec leurs responsables et leurs membres -----

  function blocVolets(p, acts, volets) {
    var ouvert = etat.editionVolet && etat.editionVolet.projet === p.id;
    var h = '<section class="sp-volets" aria-labelledby="sp-volets-titre-' + p.id + '"><div class="sp-volets__entete"><h3 class="fr-h6 fr-mb-0" id="sp-volets-titre-' + p.id + '">Volets du projet</h3>' +
      (ouvert && !etat.editionVolet.id ? '' : '<button type="button" class="fr-btn fr-btn--sm fr-btn--secondary fr-icon-add-line fr-btn--icon-left" data-action="nouveau-volet" data-projet="' + p.id + '">Ajouter un volet</button>') + '</div>';
    if (!volets.length && !ouvert) {
      return h + '<p class="fr-text--sm sp-vide">Découpez le projet en volets (axes, chantiers, dimensions) : chacun a ses responsables, ses membres et ses actions. Tout le monde voit l\'ensemble ; vous pouvez réserver la modification des actions d\'un volet à ses membres.</p></section>';
    }
    h += '<ul class="sp-volets__liste">' + volets.map(function (v) {
      if (ouvert && etat.editionVolet.id === v.id) return '<li class="sp-volet sp-volet--edition">' + formulaireVolet(p, v) + '</li>';
      var av = acts.filter(function (a) { return num(a.Volet) === v.id && !estJalon(a) && a.Etat !== 'Abandonné'; });
      var faites = av.filter(function (a) { return a.Etat === 'Fait'; }).length, pc = av.length ? Math.round(100 * faites / av.length) : null;
      return '<li class="sp-volet"><div class="sp-volet__tete"><p class="sp-volet__nom">' + esc(v.Nom || 'Volet sans nom') + '</p>' +
        (v.Ecriture_reservee ? badge('Modifiable par ses membres', 'orange-terre-battue', true) : '') + '</div>' +
        (v.Description ? '<p class="fr-text--sm sp-volet__desc">' + esc(v.Description) + '</p>' : '') +
        '<p class="fr-text--xs sp-volet__meta">' + (liste(v.Responsables).length ? 'Responsable' + (liste(v.Responsables).length > 1 ? 's' : '') + ' : ' + esc(nomsPersonnes(v.Responsables)) : 'Sans responsable') +
        (liste(v.Membres).length ? ' · Membres : ' + esc(nomsPersonnes(v.Membres)) : '') + '</p>' +
        '<div class="sp-volet__avancement"><span class="sp-jauge" aria-hidden="true"><span style="width:' + (pc || 0) + '%"></span></span><span class="fr-text--xs">' +
        (pc === null ? 'Aucune action' : pc + ' % · ' + faites + ' action' + (faites > 1 ? 's' : '') + ' faite' + (faites > 1 ? 's' : '') + ' sur ' + av.length) + '</span></div>' +
        '<p class="sp-actions-ligne"><button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline" data-action="filtrer-volet" data-projet="' + p.id + '" data-id="' + v.id + '">Voir ses actions</button>' +
        '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-edit-line" data-action="editer-volet" data-projet="' + p.id + '" data-id="' + v.id + '">Modifier</button>' +
        boutonSuppression('Volets', v.id) + '</p></li>';
    }).join('') + (ouvert && !etat.editionVolet.id ? '<li class="sp-volet sp-volet--edition">' + formulaireVolet(p, null) + '</li>' : '') + '</ul></section>';
    return h;
  }

  // Personnes proposées pour un volet : porteurs et équipe du projet (elles lisent ses actions, même en fiche seule).
  function personnesDuProjet(p) {
    var ids = liste(p.Porteurs).concat(liste(p.Equipe)).map(num).filter(function (x, i, l) { return x && l.indexOf(x) === i && idx.Personnes[x]; });
    return ids.sort(function (a, b) { return nomPersonne(a).localeCompare(nomPersonne(b), 'fr'); });
  }
  function formulaireVolet(p, v) {
    var cle = 'volet-' + (v ? v.id : 'n' + p.id);
    var b = etat.brouillons[cle] || (etat.brouillons[cle] = {
      Nom: v ? v.Nom || '' : '', Description: v ? v.Description || '' : '', Responsables: v ? liste(v.Responsables).map(num) : [],
      Membres: v ? liste(v.Membres).map(num) : [], Ecriture_reservee: v ? !!v.Ecriture_reservee : false
    });
    var attrs = function (c) { return 'data-brouillon="' + cle + '" data-champ="' + c + '"'; };
    var gens = personnesDuProjet(p);
    var cases = function (champ, leg, aide) {
      return '<fieldset class="fr-fieldset" id="' + cle + '-' + champ + '"><legend class="fr-fieldset__legend fr-text--regular">' + leg + '<span class="fr-hint-text">' + aide + '</span></legend>' +
        (gens.length ? gens.map(function (id) {
          var i = cle + '-' + champ + '-' + id;
          return '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-checkbox-group fr-checkbox-group--sm"><input type="checkbox" id="' + i + '" data-volet-personne="' + cle + '" data-champ="' + champ + '" value="' + id + '"' +
            (b[champ].indexOf(id) !== -1 ? ' checked' : '') + '><label class="fr-label" for="' + i + '">' + esc(nomPersonne(id)) + '</label></div></div>';
        }).join('') : '<p class="fr-text--sm">Ajoutez d\'abord des porteurs ou des membres à l\'équipe du projet (Modifier la fiche).</p>') + '</fieldset>';
    };
    return '<form class="sp-edition" data-form="volet" data-id="' + (v ? v.id : '') + '" data-projet="' + p.id + '"><h4 class="fr-h6 fr-mb-2w">' + (v ? 'Modifier le volet' : 'Nouveau volet') + '</h4>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-nom">Nom du volet</label><input class="fr-input" id="' + cle + '-nom" ' + attrs('Nom') + ' value="' + esc(b.Nom) + '" required></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-desc">Description<span class="fr-hint-text">Facultatif : périmètre, objectif du volet.</span></label>' +
      '<textarea class="fr-input" rows="2" id="' + cle + '-desc" ' + attrs('Description') + '>' + esc(b.Description) + '</textarea></div>' +
      cases('Responsables', 'Responsables', 'Ils mettent à jour la fiche du volet.') +
      cases('Membres', 'Membres', 'Ils travaillent sur les actions du volet.') +
      '<div class="fr-checkbox-group fr-checkbox-group--sm sp-volet__reserve"><input type="checkbox" id="' + cle + '-res" data-volet-reserve="' + cle + '"' + (b.Ecriture_reservee ? ' checked' : '') + '>' +
      '<label class="fr-label" for="' + cle + '-res">Seuls les responsables et les membres du volet modifient ses actions<span class="fr-hint-text">Les porteurs du projet gardent la main. Tout le monde continue de voir les actions du volet. Appliqué par Grist (règles d\'accès), pas seulement par l\'affichage.</span></label></div>' +
      '<ul class="fr-btns-group fr-btns-group--inline-sm fr-btns-group--sm fr-mt-2w"><li><button class="fr-btn" type="submit">' + (v ? 'Enregistrer' : 'Ajouter le volet') + '</button></li>' +
      '<li><button type="button" class="fr-btn fr-btn--secondary" data-action="annuler-volet">Annuler</button></li></ul></form>';
  }
  function enregistrerVolet(vid, pid) {
    var cle = 'volet-' + (vid || 'n' + pid), b = etat.brouillons[cle] || {};
    if (!String(b.Nom || '').trim()) { window.ErgoLab.erreurs([[document.getElementById(cle + '-nom'), 'Donnez un nom au volet.']]); return; }
    var champs = {
      Nom: String(b.Nom).trim(), Description: String(b.Description || '').trim(),
      Responsables: b.Responsables && b.Responsables.length ? versListe(b.Responsables) : null,
      Membres: b.Membres && b.Membres.length ? versListe(b.Membres) : null, Ecriture_reservee: !!b.Ecriture_reservee
    };
    var a = vid ? [['UpdateRecord', 'Volets', vid, champs]]
      : [['AddRecord', 'Volets', null, Object.assign({ Projet: pid, Ordre: voletsDu(pid).length + 1 }, champs)]];
    executer(a, vid ? 'Volet enregistré.' : 'Volet ajouté.', function () { delete etat.brouillons[cle]; etat.editionVolet = null; });
  }
  // Supprimer un volet : ses actions restent dans le projet, hors volet.
  function actionsSuppressionVolet(id) {
    var ids = (data.Actions || []).filter(function (a) { return num(a.Volet) === id; }).map(function (a) { return a.id; });
    return (ids.length ? [['BulkUpdateRecord', 'Actions', ids, { Volet: ids.map(function () { return 0; }) }]] : []).concat([['RemoveRecord', 'Volets', id]]);
  }

  function listeActions(p, acts, groupes) {
    var html = '<div class="sp-defile"><table class="sp-table sp-plan"><thead><tr><th scope="col">Action</th><th scope="col">Responsable</th>' +
      '<th scope="col">Dates</th><th scope="col">État</th><th scope="col"><span class="fr-sr-only">Gérer</span></th></tr></thead><tbody>';
    // Avec des volets : une rubrique par volet, puis les actions hors volet. Une sous-action suit le volet de son action principale.
    var arbre = arbreActions(acts), sections = [{ id: null, lignes: arbre }];
    if (groupes) {
      var voletRacine = {};
      arbre.forEach(function (x) { if (!x.niveau) voletRacine.courant = num(x.a.Volet); x.volet = x.niveau ? voletRacine.courant : num(x.a.Volet); });
      sections = groupes.map(function (v) { return { id: v.id, nom: v.Nom || 'Volet sans nom', lignes: arbre.filter(function (x) { return x.volet === v.id; }) }; })
        .concat([{ id: 0, nom: 'Hors volet', lignes: arbre.filter(function (x) { return !groupes.some(function (v) { return v.id === x.volet; }); }) }])
        .filter(function (sct) { return sct.lignes.length; });
    }
    sections.forEach(function (sct) {
      if (groupes) html += '<tr class="sp-plan__groupe"><th scope="rowgroup" colspan="5">' + esc(sct.nom) + ' <span class="fr-text--xs">(' + sct.lignes.length + ')</span></th></tr>';
      sct.lignes.forEach(function (x) { html += ligneAction(p, acts, x); });
    });
    return html + '</tbody></table></div>';
  }
  function ligneAction(p, acts, x) {
      var html = '', a = x.a, verrou = actionReservee(a);
      html += '<tr class="' + (actionFinie(a) ? 'sp-table--fait' : '') + (estJalon(a) ? ' sp-plan__ligne-jalon' : '') + '">' +
        '<td><div class="sp-plan__titre" style="--sp-niveau:' + x.niveau + '">' +
        (estJalon(a) ? '<span class="sp-losange" aria-hidden="true"></span>' : (x.niveau ? '<span class="sp-plan__branche" aria-hidden="true">↳</span>' : '')) +
        '<span><span class="sp-plan__intitule">' + esc(a.Intitule || 'Sans titre') + '</span>' + badgesAction(a) +
        (a.Notes ? '<span class="sp-plan__notes">' + esc(resumeCourt(a.Notes)) + '</span>' : '') + '</span></div></td>' +
        '<td>' + esc(nomPersonne(a.Responsable)) + '</td><td class="sp-plan__dates">' + esc(datesAction(a)) + '</td>' +
        (verrou ? '<td>' + esc(a.Etat || ETATS_ACTION[0]) + '</td><td><span class="fr-text--xs sp-verrou">Modifiable par les membres du volet</span></td></tr>' :
        '<td><label class="fr-sr-only" for="e-' + a.id + '">État de « ' + esc(a.Intitule) + ' »</label>' +
        '<select class="fr-select sp-plan__etat" id="e-' + a.id + '" data-etat-action="' + a.id + '">' +
        ETATS_ACTION.map(function (e) { return '<option' + ((a.Etat || ETATS_ACTION[0]) === e ? ' selected' : '') + '>' + esc(e) + '</option>'; }).join('') + '</select></td>' +
        '<td><span class="sp-actions-ligne">' +
        '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-edit-line" title="Modifier « ' + esc(a.Intitule) + ' »" data-action="editer-action" data-id="' + a.id + '"' + (etat.editionAction === a.id ? ' aria-expanded="true"' : '') + '>Modifier</button>' +
        (dependances(a).length ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-calendar-line" title="Rétroplanning depuis « ' + esc(a.Intitule) + ' »" data-action="retro" data-id="' + a.id + '">Rétroplanning</button>' : '') +
        (estJalon(a) ? '' : '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-add-line" title="Ajouter une sous-action à « ' + esc(a.Intitule) + ' »" data-action="sous-action" data-id="' + a.id + '" data-projet="' + p.id + '">Ajouter une sous-action</button>') +
        boutonSuppression('Actions', a.id) + '</span></td></tr>');
      if (etat.editionAction === a.id && !verrou) html += '<tr class="sp-plan__edition"><td colspan="5">' + formulaireAction(p, a, acts) + '</td></tr>';
      return html;
  }

  function formulaireAction(p, a, acts) {
    var cle = 'edit-' + a.id;
    var b = etat.brouillons[cle] || (etat.brouillons[cle] = {
      Intitule: a.Intitule || '', Type: a.Type || 'Action', Parent: num(a.Parent) || '', Volet: num(a.Volet) || '', Responsable: num(a.Responsable) || '',
      Debut: dateVersSaisie(a.Debut), Fin: dateVersSaisie(a.Fin), Etat: a.Etat || ETATS_ACTION[0], Notes: a.Notes || '',
      Depend_de: liste(a.Depend_de).map(num)
    });
    var exclus = [a.id].concat(descendantsAction(a.id));
    var autres = acts.filter(function (x) { return exclus.indexOf(x.id) === -1; });
    var nonPrerequis = attendentAction(a.id);
    var prerequis = arbreActions(autres).filter(function (x) { return nonPrerequis.indexOf(x.a.id) === -1; });
    var attrs = function (c) { return 'data-brouillon="' + cle + '" data-champ="' + c + '"'; };
    var jalon = b.Type === 'Jalon';
    var h = '<form class="sp-edition" data-form="edit-action" data-id="' + a.id + '" data-projet="' + p.id + '">' +
      '<h4 class="fr-h6 fr-mb-2w">Modifier « ' + esc(a.Intitule || 'Sans titre') + ' »</h4><div class="sp-edition__grille">' +
      '<div class="fr-input-group sp-edition__large"><label class="fr-label" for="ed-int-' + a.id + '">Intitulé</label>' +
      '<input class="fr-input" id="ed-int-' + a.id + '" ' + attrs('Intitule') + ' value="' + esc(b.Intitule) + '" required></div>' +
      champSelect('ed-type-' + a.id, 'Type', b.Type, TYPES_ACTION, attrs('Type') + ' data-rafraichir', false) +
      champSelect('ed-par-' + a.id, 'Rattachée à', b.Parent, optionsActions(arbreActions(autres).filter(function (x) { return !estJalon(x.a); })), attrs('Parent'), 'Aucune (action principale)') +
      (voletsActifs() && voletsDu(p.id).length ? champSelect('ed-volet-' + a.id, 'Volet', b.Volet ? String(b.Volet) : '', voletsDu(p.id).map(function (v) { return { v: String(v.id), t: v.Nom || 'Volet sans nom' }; }), attrs('Volet'), 'Hors volet') : '') +
      champSelect('ed-resp-' + a.id, 'Responsable', b.Responsable, optionsPersonnes(b.Responsable, p), attrs('Responsable'), 'Non attribuée') +
      champSelect('ed-etat-' + a.id, 'État', b.Etat, ETATS_ACTION, attrs('Etat'), false) +
      (jalon ? '' : champDate('ed-deb-' + a.id, 'Début', b.Debut, attrs('Debut') + ' data-rafraichir')) +
      champDate('ed-fin-' + a.id, jalon ? 'Date du jalon' : 'Fin', b.Fin, attrs('Fin') + ' data-rafraichir') + blocDecalage(a, b, cle) + '</div>';
    if (prerequis.length) {
      h += '<fieldset class="fr-fieldset sp-edition__deps" id="ed-deps-' + a.id + '" aria-labelledby="ed-deps-leg-' + a.id + '">' +
        '<legend class="fr-fieldset__legend fr-text--regular" id="ed-deps-leg-' + a.id + '">Dépend de' +
        '<span class="fr-hint-text">Cochez ce qui doit être fait avant. Tant que ce n\'est pas fait, l\'action est signalée « en attente ».</span></legend>' +
        prerequis.map(function (x) {
          var id = 'ed-dep-' + a.id + '-' + x.a.id;
          return '<div class="fr-fieldset__element"><div class="fr-checkbox-group fr-checkbox-group--sm">' +
            '<input type="checkbox" id="' + id + '" data-dep="' + cle + '" value="' + x.a.id + '"' + (b.Depend_de.indexOf(x.a.id) !== -1 ? ' checked' : '') + '>' +
            '<label class="fr-label" for="' + id + '">' + esc(new Array(x.niveau + 1).join('— ') + (x.a.Intitule || 'Sans titre')) + (estJalon(x.a) ? ' (jalon)' : '') + '</label></div></div>';
        }).join('') + '</fieldset>';
    }
    h += '<div class="fr-input-group"><label class="fr-label" for="ed-notes-' + a.id + '">Notes<span class="fr-hint-text">Précisions, liens, critères de réussite…</span></label>' +
      '<textarea class="fr-input" rows="3" id="ed-notes-' + a.id + '" ' + attrs('Notes') + '>' + esc(b.Notes) + '</textarea></div>' +
      '<ul class="fr-btns-group fr-btns-group--inline-sm fr-btns-group--sm"><li><button class="fr-btn" type="submit">Enregistrer</button></li>' +
      '<li><button type="button" class="fr-btn fr-btn--secondary" data-action="annuler-edition">Annuler</button></li></ul></form>';
    return h;
  }

  function enregistrerAction(aid) {
    var b = etat.brouillons['edit-' + aid] || {};
    if (!String(b.Intitule || '').trim()) { window.ErgoLab.erreurs([[document.getElementById('ed-int-' + aid), 'Donnez un intitulé à l\'action.']]); return; }
    var jalon = b.Type === 'Jalon';
    var deps = (b.Depend_de || []).filter(function (x) { return x !== aid; });
    var champs = seulementColonnes('Actions', {
      Intitule: String(b.Intitule).trim(), Type: b.Type || 'Action', Parent: num(b.Parent), Volet: num(b.Volet), Responsable: num(b.Responsable),
      Debut: jalon ? null : saisieVersDate(b.Debut), Fin: saisieVersDate(b.Fin), Etat: b.Etat || ETATS_ACTION[0],
      Notes: b.Notes || '', Depend_de: deps.length ? versListe(deps) : null
    });
    var a0 = idx.Actions[aid] || {};
    var ecart = b.Decaler === false ? 0 : ecartEdition(a0, b);
    var suite = ecart ? actionsDecalage(aid, ecart) : [];
    var nb = suite.length ? suite[0][2].length : 0;
    executer([['UpdateRecord', 'Actions', aid, champs]].concat(suite),
      nb ? 'Action enregistrée. ' + nb + ' action' + (nb > 1 ? 's' : '') + ' qui sui' + (nb > 1 ? 'vent' : 't') + ' ' + (nb > 1 ? 'ont' : 'a') + ' été ' + (ecart > 0 ? 'repoussée' : 'avancée') + (nb > 1 ? 's' : '') + ' de ' + joursTexte(ecart) + '.' : 'Action enregistrée.', function () {
      delete etat.brouillons['edit-' + aid];
      etat.editionAction = null;
    });
  }

  // Supprimer une action : ses sous-actions remontent d'un niveau, les dépendances vers elle sont retirées.
  function actionsSuppressionAction(id) {
    var a = idx.Actions[id];
    var res = [];
    if (a && aColonne('Actions', 'Parent')) {
      sousActions(id).forEach(function (s) { res.push(['UpdateRecord', 'Actions', s.id, { Parent: num(a.Parent) }]); });
    }
    if (aColonne('Actions', 'Depend_de')) {
      (data.Actions || []).forEach(function (x) {
        var d = liste(x.Depend_de).map(num);
        if (d.indexOf(id) !== -1) {
          var reste = d.filter(function (y) { return y !== id; });
          res.push(['UpdateRecord', 'Actions', x.id, { Depend_de: reste.length ? versListe(reste) : null }]);
        }
      });
    }
    res.push(['RemoveRecord', 'Actions', id]);
    return res;
  }

  // --- Décalage en chaîne et rétroplanning -----------------------------------

  var JOUR = 86400;
  function dependantsDirects(id) {
    return (data.Actions || []).filter(function (a) { return liste(a.Depend_de).map(num).indexOf(id) !== -1; });
  }
  // Ce qui suit une action : ses sous-actions et les actions qui l'attendent, en chaîne. Les actions finies ne bougent pas.
  function suiteAction(id) {
    var vus = {}, file = [id], r = [];
    vus[id] = true;
    while (file.length) {
      var x = file.shift();
      sousActions(x).concat(dependantsDirects(x)).forEach(function (a) {
        if (vus[a.id]) return;
        vus[a.id] = true;
        file.push(a.id);
        if (!actionFinie(a) && (a.Debut || a.Fin)) r.push(a);
      });
    }
    return r;
  }
  function ecartEdition(a, b) {
    var nf = saisieVersDate(b.Fin), nd = saisieVersDate(b.Debut);
    if (a.Fin && nf && nf !== a.Fin) return Math.round((nf - a.Fin) / JOUR);
    if (a.Debut && nd && nd !== a.Debut) return Math.round((nd - a.Debut) / JOUR);
    return 0;
  }
  function joursTexte(n) { var v = Math.abs(n); return v + ' jour' + (v > 1 ? 's' : ''); }
  function blocDecalage(a, b, cle) {
    var ecart = ecartEdition(a, b);
    if (!ecart) return '';
    var suite = suiteAction(a.id);
    if (!suite.length) return '';
    var noms = suite.slice(0, 5).map(function (x) { return x.Intitule || 'Sans titre'; }).join(', ') + (suite.length > 5 ? '…' : '');
    return '<div class="fr-checkbox-group sp-edition__large sp-decalage"><input type="checkbox" id="ed-dec-' + a.id + '" data-decaler="' + cle + '"' + (b.Decaler === false ? '' : ' checked') + '>' +
      '<label class="fr-label" for="ed-dec-' + a.id + '">' + (ecart > 0 ? 'Repousser' : 'Avancer') + ' aussi de ' + joursTexte(ecart) + ' ce qui suit (' + suite.length + ' action' + (suite.length > 1 ? 's' : '') + ')' +
      '<span class="fr-hint-text">' + esc(noms) + '. Les actions faites ou abandonnées ne bougent pas.</span></label></div>';
  }
  function actionsDecalage(aid, ecart) {
    var suite = suiteAction(aid);
    if (!ecart || !suite.length) return [];
    return [['BulkUpdateRecord', 'Actions', suite.map(function (x) { return x.id; }), {
      Debut: suite.map(function (x) { return x.Debut ? x.Debut + ecart * JOUR : null; }),
      Fin: suite.map(function (x) { return x.Fin ? x.Fin + ecart * JOUR : null; })
    }]];
  }

  // Rétroplanning : à partir d'une échéance (un jalon ou une action datée), dates au plus tard de tout ce qui y mène.
  function calculRetro(cibleId) {
    var cible = idx.Actions[cibleId];
    if (!cible) return null;
    var t = estJalon(cible) ? dateJalon(cible) : (cible.Debut || cible.Fin);
    if (!t) return { cible: cible, lignes: [], sansDate: true };
    var ens = {}, file = [cibleId];
    while (file.length) {
      var x = file.shift();
      dependances(idx.Actions[x]).concat(x !== cibleId ? sousActions(x) : []).forEach(function (d) {
        if (!ens[d.id] && d.id !== cibleId) { ens[d.id] = d; file.push(d.id); }
      });
    }
    var duree = function (a) { return a.Debut && a.Fin && !estJalon(a) ? a.Fin - a.Debut : 0; };
    var memo = {};
    function finAuPlusTard(id, pile) {
      if (memo[id] !== undefined) return memo[id];
      var bornes = [];
      dependantsDirects(id).forEach(function (d) {
        if (d.id === cibleId) bornes.push(t);
        else if (ens[d.id] && !pile[d.id]) {
          var p2 = Object.assign({}, pile); p2[d.id] = 1;
          var lfd = finAuPlusTard(d.id, p2);
          // Un jalon intermédiaire garde sa date : il borne ce qui le précède.
          bornes.push(estJalon(d) && dateJalon(d) ? Math.min(lfd, dateJalon(d)) : lfd - duree(d));
        }
      });
      // Une sous-action se termine au plus tard avec son action parente.
      var par = num(ens[id].Parent);
      if (ens[par] && !pile[par]) { var p3 = Object.assign({}, pile); p3[par] = 1; bornes.push(finAuPlusTard(par, p3)); }
      memo[id] = bornes.length ? Math.min.apply(null, bornes) : t;
      return memo[id];
    }
    var lignes = Object.keys(ens).map(num).map(function (id) {
      var a = ens[id], f = finAuPlusTard(id, {}), d = duree(a);
      return { a: a, fin: f, debut: a.Debut && a.Fin && !estJalon(a) ? f - d : null,
        ecart: (estJalon(a) ? dateJalon(a) : a.Fin) ? Math.round((f - (estJalon(a) ? dateJalon(a) : a.Fin)) / JOUR) : null };
    }).sort(function (u, v) { return (u.fin - v.fin) || (u.a.id - v.a.id); });
    return { cible: cible, date: t, lignes: lignes };
  }
  function panneauRetro() {
    var r = calculRetro(etat.retro);
    if (!r) return '';
    var titre = '<h3 class="fr-h6 fr-mb-1w">Rétroplanning depuis « ' + esc(r.cible.Intitule || 'Sans titre') + ' »' + (r.date ? ' (' + esc(dateTexte(r.date)) + ')' : '') + '</h3>';
    var fermer = '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary" data-action="fermer-retro">Fermer</button>';
    if (r.sansDate) return '<section class="sp-retro">' + titre + '<p class="fr-text--sm">Donnez d\'abord une date à cette échéance.</p>' + fermer + '</section>';
    if (!r.lignes.length) {
      return '<section class="sp-retro">' + titre + '<p class="fr-text--sm">Cette échéance ne dépend d\'aucune action. Ouvrez « Modifier », puis cochez dans « Dépend de » ce qui doit être fait avant.</p>' + fermer + '</section>';
    }
    var aChanger = r.lignes.filter(function (l) { return !actionFinie(l.a) && !estJalon(l.a) && (l.fin !== (estJalon(l.a) ? dateJalon(l.a) : l.a.Fin) || (l.debut && l.debut !== l.a.Debut)); }).length;
    var tard = r.lignes.filter(function (l) { return !actionFinie(l.a) && l.ecart !== null && l.ecart < 0; }).length;
    var h = '<section class="sp-retro">' + titre +
      '<p class="fr-text--sm">Dates au plus tard pour tenir l\'échéance, en remontant les dépendances et les sous-actions, en gardant la durée de chaque action (jours calendaires). Les jalons intermédiaires gardent leur date. ' +
      (tard ? '<strong>' + tard + ' action' + (tard > 1 ? 's' : '') + ' finissent trop tard.</strong>' : 'Le planning actuel tient l\'échéance.') + '</p>' +
      '<div class="sp-defile"><table class="sp-table"><thead><tr><th scope="col">Action</th><th scope="col">Dates actuelles</th><th scope="col">Au plus tard</th><th scope="col">Écart</th></tr></thead><tbody>';
    r.lignes.forEach(function (l) {
      var a = l.a, ecart = '';
      if (actionFinie(a)) ecart = badge(a.Etat, 'success', true);
      else if (l.ecart === null) ecart = badge('Sans date', 'info', true);
      else if (l.ecart < 0) ecart = badge('Trop tard de ' + joursTexte(l.ecart), 'error', true);
      else if (l.ecart > 0) ecart = badge('Marge de ' + joursTexte(l.ecart), 'success', true);
      else ecart = badge('Juste à temps', 'warning', true);
      h += '<tr><td>' + (estJalon(a) ? '<span class="sp-losange" aria-hidden="true"></span>' : '') + esc(a.Intitule || 'Sans titre') + '</td>' +
        '<td>' + esc(datesAction(a) || '—') + '</td><td>' + esc(l.debut ? periodeTexte(l.debut, l.fin) : dateTexte(l.fin)) + '</td><td>' + ecart + '</td></tr>';
    });
    return h + '</tbody></table></div><ul class="fr-btns-group fr-btns-group--inline-sm fr-btns-group--sm fr-mt-2w">' +
      (aChanger ? '<li><button type="button" class="fr-btn" data-action="appliquer-retro">Caler les ' + aChanger + ' action' + (aChanger > 1 ? 's' : '') + ' au plus tard</button></li>' : '') +
      '<li>' + fermer + '</li></ul></section>';
  }
  function appliquerRetro() {
    var r = calculRetro(etat.retro);
    if (!r || !r.lignes.length) return;
    var l = r.lignes.filter(function (x) { return !actionFinie(x.a) && !estJalon(x.a); });
    executer([['BulkUpdateRecord', 'Actions', l.map(function (x) { return x.a.id; }), {
      Debut: l.map(function (x) { return estJalon(x.a) ? null : (x.debut || x.a.Debut || null); }),
      Fin: l.map(function (x) { return x.fin; })
    }]], 'Rétroplanning appliqué : ' + l.length + ' action' + (l.length > 1 ? 's' : '') + ' calée' + (l.length > 1 ? 's' : '') + ' au plus tard.', function () { etat.retro = null; });
  }

  function kanbanActions(acts) {
    var cartes = acts.map(function (a) { return Object.assign({ _colonne: a.Etat || ETATS_ACTION[0] }, a); });
    return kanban(ETATS_ACTION, cartes, 'Actions', 'Etat', function (a) {
      var parent = idx.Actions[num(a.Parent)];
      var meta = [nomVolet(a.Volet), nomPersonne(a.Responsable), datesAction(a)].filter(Boolean).join(' · ');
      return (parent ? '<p class="sp-ticket__parent">↳ ' + esc(parent.Intitule) + '</p>' : '') +
        '<p class="sp-ticket__titre">' + (estJalon(a) ? '<span class="sp-losange" aria-hidden="true"></span>' : '') + esc(a.Intitule) + '</p>' +
        (meta ? '<p class="sp-ticket__meta">' + esc(meta) + '</p>' : '') + badgesAction(a);
    });
  }

  function chronologieActions(acts) {
    return gantt(arbreActions(acts).map(function (x) {
      var a = x.a, deps = dependances(a);
      return {
        libelle: a.Intitule || 'Sans titre', niveau: x.niveau, jalon: estJalon(a),
        meta: [nomPersonne(a.Responsable), deps.length ? 'après : ' + deps.map(function (d) { return d.Intitule; }).join(', ') : ''].filter(Boolean).join(' · '),
        debut: estJalon(a) ? null : a.Debut, fin: estJalon(a) ? dateJalon(a) : a.Fin,
        classe: 'sp-barre--' + (bloqueePar(a).length ? 'attente' : classeEtat(a.Etat || ETATS_ACTION[0]))
      };
    }), "Chronologie du plan d'action", true);
  }

  function ongletJournal(p, jour) {
    var b = brouillon('journal-' + p.id);
    var html = '<form class="sp-ajout sp-ajout--large" data-form="journal" data-projet="' + p.id + '">' +
      champSelect('j-type', 'Type', b.Type || 'Avancement', TYPES_JOURNAL, 'data-brouillon="journal-' + p.id + '" data-champ="Type"', false) +
      '<div class="fr-input-group"><label class="fr-label" for="j-message">Où en est le projet ?' +
      '<span class="fr-hint-text">Quelques lignes suffisent : ce qui avance, ce qui bloque, ce qui a été décidé, ou une note à garder (type « Information »).</span></label>' +
      '<textarea class="fr-input" id="j-message" rows="3" data-brouillon="journal-' + p.id + '" data-champ="Message" required>' + esc(b.Message || '') + '</textarea></div>' +
      '<div><button class="fr-btn fr-icon-send-plane-line fr-btn--icon-left" type="submit">Publier dans le journal</button></div></form>';

    if (!jour.length) return html + '<p class="sp-vide">Le journal est vide.</p>';

    jour = jour.slice().sort(function (a, c) { return (c.Cree_le || 0) - (a.Cree_le || 0); });
    html += '<ol class="sp-journal">' + jour.map(function (j) {
      return '<li><p class="sp-journal__meta">' + badge(j.Type, COULEUR_JOURNAL[j.Type]) + ' ' +
        esc(dateHeureTexte(j.Cree_le)) + (j.Auteur ? ' · ' + esc(j.Auteur) : '') + '</p>' +
        '<p class="sp-texte fr-mb-1v">' + esc(j.Message) + '</p>' + boutonSuppression('Journal', j.id) + '</li>';
    }).join('') + '</ol>';
    return html;
  }

  // --- Rendez-vous : lignes de la table Reunions de l'outil Réunions, rattachées au projet par la colonne Projet ---

  function rdvActif() {
    return DEMO || (aColonne('Reunions', 'Titre') && aColonne('Reunions', 'Date') && aColonne('Reunions', 'Projet') && aColonne('Reunions', 'Notes'));
  }
  function rdvDu(id) {
    return (data.Reunions || []).filter(function (r) { return num(r.Projet) === id; })
      .sort(function (a, b) { return (b.Date || 0) - (a.Date || 0); });
  }
  function champsRdv(b) {
    return seulementColonnes('Reunions', { Titre: String(b.Titre || '').trim(), Date: saisieVersDate(b.Date), Heure: String(b.Heure || '').trim(),
      Participants: String(b.Participants || '').trim(), Notes: String(b.Notes || '').trim() });
  }
  function formulaireRdv(cle, b, attrsForm, bouton, annuler) {
    var a = function (c) { return 'data-brouillon="' + cle + '" data-champ="' + c + '"'; };
    return '<form class="sp-ajout sp-ajout--large" ' + attrsForm + '>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-titre">Objet du rendez-vous</label><input class="fr-input" id="' + cle + '-titre" ' + a('Titre') + ' value="' + esc(b.Titre || '') + '" required></div>' +
      '<div class="sp-ligne-champs"><div class="fr-input-group"><label class="fr-label" for="' + cle + '-date">Date</label><input class="fr-input" type="date" id="' + cle + '-date" ' + a('Date') + ' value="' + esc(b.Date || '') + '" required></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-heure">Heure<span class="fr-hint-text">Facultatif</span></label><input class="fr-input" type="time" id="' + cle + '-heure" ' + a('Heure') + ' value="' + esc(b.Heure || '') + '"></div></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-part">Participants<span class="fr-hint-text">Facultatif</span></label><input class="fr-input" id="' + cle + '-part" ' + a('Participants') + ' value="' + esc(b.Participants || '') + '"></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="' + cle + '-notes">Notes<span class="fr-hint-text">Ce qui a été dit, décidé, à retenir.</span></label><textarea class="fr-input" rows="4" id="' + cle + '-notes" ' + a('Notes') + '>' + esc(b.Notes || '') + '</textarea></div>' +
      '<div class="sp-actions-ligne"><button class="fr-btn" type="submit">' + bouton + '</button>' + (annuler ? '<button class="fr-btn fr-btn--tertiary" type="button" data-action="annuler-edition-rdv">Annuler</button>' : '') + '</div></form>';
  }
  // Décisions et actions prises dans l'outil Réunions pour ce rendez-vous (tables Decisions et Actions_reunion, facultatives).
  function suitesReunion(r) {
    var dec = (data.Decisions || []).filter(function (d) { return num(d.Reunion) === r.id && String(d.Texte || '').trim(); });
    var act = (data.Actions_reunion || []).filter(function (a) { return num(a.Reunion) === r.id && String(a.Intitule || '').trim(); });
    if (!dec.length && !act.length) return '';
    var h = '<div class="fr-text--sm fr-mb-1v">';
    if (dec.length) h += '<p class="fr-mb-0"><strong>Décisions de la réunion</strong></p><ul class="fr-mb-1v">' + dec.map(function (d) { return '<li>' + esc(d.Texte) + '</li>'; }).join('') + '</ul>';
    if (act.length) h += '<p class="fr-mb-0"><strong>Actions décidées</strong></p><ul class="fr-mb-1v">' + act.map(function (a) {
      var auPlan = a.Action_projet && idx.Actions && idx.Actions[num(a.Action_projet)];
      return '<li>' + esc(a.Intitule) + (a.Responsable ? ' · ' + esc(a.Responsable) : '') + (a.Etat ? ' · ' + esc(a.Etat) : '') + (auPlan ? ' ' + badge('Au plan d\'action', 'info') : '') + '</li>';
    }).join('') + '</ul>';
    return h + '</div>';
  }
  function ongletRendezVous(p, rdvs) {
    var b = brouillon('rdv-' + p.id);
    var html = formulaireRdv('rdv-' + p.id, b, 'data-form="rdv" data-projet="' + p.id + '"', 'Ajouter le rendez-vous', false);
    if (!rdvs.length) return html + '<p class="sp-vide">Aucun rendez-vous noté pour ce projet.</p>';
    var aujourdhui = Date.now() / 1000 - 86400;
    html += '<p class="fr-text--sm fr-mt-2w">Ces rendez-vous sont aussi dans l\'outil Réunions du document. Supprimer un rendez-vous supprime son ordre du jour et son compte rendu s\'il en a.</p><ol class="sp-journal">';
    rdvs.forEach(function (r) {
      if (etat.editionRdv === r.id) {
        var e = brouillon('edit-rdv-' + r.id);
        if (!e._init) Object.assign(e, { _init: true, Titre: r.Titre || '', Date: dateVersSaisie(r.Date), Heure: r.Heure || '', Participants: r.Participants || '', Notes: r.Notes || '' });
        html += '<li>' + formulaireRdv('edit-rdv-' + r.id, e, 'data-form="edit-rdv" data-id="' + r.id + '" data-projet="' + p.id + '"', 'Enregistrer', true) + '</li>';
        return;
      }
      html += '<li><p class="sp-journal__meta">' + (r.Date && r.Date > aujourdhui ? badge('À venir', 'info') + ' ' : '') + esc(dateTexte(r.Date)) + (r.Heure ? ' à ' + esc(r.Heure) : '') +
        (r.Participants ? ' · ' + esc(r.Participants) : '') + '</p>' +
        '<p class="fr-mb-1v"><strong>' + esc(r.Titre || 'Rendez-vous sans objet') + '</strong></p>' +
        (r.Notes ? '<p class="sp-texte fr-mb-1v">' + esc(r.Notes) + '</p>' : '') + suitesReunion(r) +
        '<span class="sp-actions-ligne"><button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-edit-line" data-action="editer-rdv" data-id="' + r.id + '">Modifier</button>' +
        boutonSuppression('Reunions', r.id) + '</span></li>';
    });
    return html + '</ol>';
  }
  function enregistrerRdv(id, pid) {
    var e = brouillon('edit-rdv-' + id);
    if (!String(e.Titre || '').trim()) return;
    executer([['UpdateRecord', 'Reunions', id, champsRdv(e)]], 'Rendez-vous enregistré.', function () { etat.editionRdv = null; delete etat.brouillons['edit-rdv-' + id]; });
  }
  // Supprime la réunion et, si l'outil Réunions l'a enrichie, son ordre du jour, ses décisions et ses actions.
  function actionsSuppressionRdv(id) {
    var liees = ['Points', 'Decisions', 'Actions_reunion'].filter(function (t) { return !DEMO && (meta.tables || []).some(function (x) { return x.tableId === t; }); });
    return Promise.all(liees.map(function (t) {
      return grist.docApi.fetchTable(t).then(function (c) {
        var ids = lignesDepuisColonnes(c).filter(function (x) { return num(x.Reunion) === id; }).map(function (x) { return x.id; });
        return ids.length ? ['BulkRemoveRecord', t, ids] : null;
      }).catch(function () { return null; });
    })).then(function (a) { return a.filter(Boolean).concat([['RemoveRecord', 'Reunions', id]]); });
  }
  // Branche l'onglet : ajoute à la table Reunions les colonnes Projet et Notes. La table elle-même vient de l'outil Réunions.
  function activerRdv() {
    var acts = [];
    if (!aColonne('Reunions', 'Projet')) acts.push(['AddColumn', 'Reunions', 'Projet', { type: 'Ref:Projets', label: 'Projet' }]);
    if (!aColonne('Reunions', 'Notes')) acts.push(['AddColumn', 'Reunions', 'Notes', { type: 'Text', label: 'Notes', widgetOptions: JSON.stringify({ widget: 'TextBox', wrap: true }) }]);
    if (!acts.length) return Promise.resolve();
    return grist.docApi.applyUserActions(acts).then(function () {
      return Promise.all([grist.docApi.fetchTable('_grist_Tables'), grist.docApi.fetchTable('_grist_Tables_column')]);
    }).then(function (m) {
      var tabs = lignesDepuisColonnes(m[0]), cols = lignesDepuisColonnes(m[1]);
      function col(t, c) { var tb = tabs.filter(function (x) { return x.tableId === t; })[0]; return tb && cols.filter(function (x) { return x.parentId === tb.id && x.colId === c; })[0]; }
      var moi = col('Reunions', 'Projet'), titre = col('Projets', 'Titre');
      if (!moi || !titre || moi.visibleCol) return null;
      return grist.docApi.applyUserActions([['ModifyColumn', 'Reunions', 'Projet', { visibleCol: titre.id }], ['SetDisplayFormula', 'Reunions', null, moi.id, '$Projet.Titre']]);
    }).then(function () { return charger(); });
  }
  function sectionRdv() {
    var h = '<section><h2 class="fr-h5">Rendez-vous</h2><p class="fr-text--sm">Un onglet « Rendez-vous » dans la fiche d\'un projet, pour noter les rencontres ponctuelles (date, participants, notes). Il utilise la table <code>Reunions</code> de l\'outil Réunions : les deux outils affichent les mêmes réunions, sans doublon.</p>';
    if (rdvActif()) return h + '<p class="fr-text--sm">' + (DEMO ? 'Démonstration : l\'onglet est actif.' : 'Onglet actif : la table <code>Reunions</code> a les colonnes <code>Projet</code> et <code>Notes</code>.') + '</p></section>';
    if (!aColonne('Reunions', 'Titre') || !aColonne('Reunions', 'Date')) {
      return h + '<p class="fr-text--sm">La table <code>Reunions</code> est absente de ce document. Installez d\'abord l\'outil Réunions (widget grist-reunion) dans le même document, puis revenez ici.</p></section>';
    }
    return h + '<button type="button" class="fr-btn fr-btn--sm fr-btn--secondary" data-action="activer-rdv">Activer l\'onglet Rendez-vous</button>' +
      '<p class="fr-text--sm fr-mt-1w">Ajoute deux colonnes à la table <code>Reunions</code> : <code>Projet</code> et <code>Notes</code>. Rien d\'autre n\'est modifié.</p></section>';
  }

  function ongletDocuments(p, docs) {
    var b = brouillon('document-' + p.id);
    var html = '<form class="sp-ajout" data-form="document" data-projet="' + p.id + '">' +
      '<div class="fr-input-group"><label class="fr-label" for="d-titre">Titre du document</label>' +
      '<input class="fr-input" id="d-titre" data-brouillon="document-' + p.id + '" data-champ="Titre" value="' + esc(b.Titre || '') + '" required></div>' +
      champSelect('d-type', 'Type', b.Type || '', TYPES_DOCUMENT, 'data-brouillon="document-' + p.id + '" data-champ="Type"', 'Choisir') +
      '<div class="fr-input-group"><label class="fr-label" for="d-lien">Lien<span class="fr-hint-text">Adresse Nextcloud, Docs… commençant par https://</span></label>' +
      '<input class="fr-input" type="url" id="d-lien" data-brouillon="document-' + p.id + '" data-champ="Lien" value="' + esc(b.Lien || '') + '" required></div>' +
      '<button class="fr-btn fr-icon-add-line fr-btn--icon-left" type="submit">Ajouter</button></form>';

    if (!docs.length) return html + '<p class="sp-vide">Aucun document lié.</p>';

    html += '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Document</th><th>Type</th><th><span class="fr-sr-only">Supprimer</span></th></tr></thead><tbody>';
    docs.forEach(function (d) {
      var titre = esc(d.Titre || d.Lien);
      var lien = lienSur(d.Lien)
        ? '<a class="fr-link" href="' + esc(d.Lien) + '" target="_blank" rel="noopener noreferrer">' + titre + '</a>'
        : titre;
      html += '<tr><td>' + lien + '</td><td>' + esc(d.Type) + '</td><td>' + boutonSuppression('Documents', d.id) + '</td></tr>';
    });
    return html + '</tbody></table></div>';
  }

  // --- Composants partagés : navigation, sélecteur de mode, kanban, calendrier --

  function navigation(active) {
    if (PUBLIC) return '';
    var liens = [['banque', '#/', 'Banque des projets']];
    if (etat.moi.profil && !modeCatalogue()) liens.push(['travail', '#/travail', 'Mon travail']);
    liens.push(['pilotage', '#/pilotage', "Vue d'ensemble"]);
    if (etat.moi.email && !etat.moi.lecture) {
      liens.push(['profil', '#/profil', etat.moi.profil ? 'Mon profil : ' + nomPersonne(etat.moi.profil) : 'Mon profil']);
    }
    return window.NavLab.nav(liens.map(function (l) {
      return { libelle: l[2], href: l[1], actif: l[0] === active, classe: l[0] === 'profil' ? 'sp-nav__profil' : '' };
    }), { libelle: 'Navigation des projets', classe: 'sp-nav' }) + blocDemonstration() + (active === 'profil' ? '' : blocProfilManquant()) + (active === 'banque' ? blocAttributions() : '');
  }

  // Projets où la personne connectée a été désignée et qu'on ne lui a pas encore signalés.
  function cleVus() { return 'sp-vus:' + etat.moi.email; }
  function projetsVus() {
    if (etat.vus) return etat.vus;
    var v = [];
    try { v = JSON.parse(localStorage.getItem(cleVus()) || '[]'); } catch (e) { v = []; }
    etat.vus = Array.isArray(v) ? v : [];
    return etat.vus;
  }
  function mesProjets() {
    var moi = etat.moi.profil;
    if (!moi) return [];
    return data.Projets.filter(function (p) {
      return !p.Archive && (liste(p.Porteurs).map(num).indexOf(moi) !== -1 || liste(p.Equipe).map(num).indexOf(moi) !== -1); });
  }
  function blocAttributions() {
    if (!etat.moi.profil) return '';
    var vus = projetsVus();
    var nouveaux = mesProjets().filter(function (p) { return vus.indexOf(p.id) === -1; });
    if (!nouveaux.length) return '';
    return '<div class="fr-alert fr-alert--info sp-alerte"><h2 class="fr-alert__title">Vous faites désormais partie de ' +
      (nouveaux.length > 1 ? nouveaux.length + ' projets' : 'ce projet') + '</h2><ul>' +
      nouveaux.map(function (p) { return '<li><a href="#/projet/' + p.id + '">' + esc(p.Titre || 'Projet sans titre') + '</a> – ' + esc(monRole(p)) + '</li>'; }).join('') +
      '</ul><p>Si ce n\'est pas vous, ouvrez le projet et cliquez sur « Ce n\'est pas moi ».</p>' +
      '<button class="fr-btn fr-btn--sm fr-btn--secondary fr-mt-1w" data-action="vu-attributions">Compris</button></div>';
  }
  function marquerVu(id) {
    if (!etat.moi.email || !id) return;
    var vus = projetsVus();
    if (vus.indexOf(id) === -1) vus.push(id);
    try { localStorage.setItem(cleVus(), JSON.stringify(vus)); } catch (e) { /* stockage indisponible */ }
  }

  function monRole(p) {
    return liste(p.Porteurs).map(num).indexOf(etat.moi.profil) !== -1 ? 'porteur' : 'équipe projet';
  }

  function blocDemonstration() {
    if (!modeDemonstration()) return '';
    var nom = etat.moi.profil ? nomPersonne(etat.moi.profil) : '';
    return '<div class="fr-notice fr-notice--info sp-notice"><div class="fr-container"><div class="fr-notice__body"><p class="fr-notice__title">Document de démonstration : ' +
      'aucun compte ni profil n\'est enregistré pour vous.' + (nom ? ' Vous voyez l\'outil comme « ' + esc(nom) + ' », personne fictive.' : '') + '</p></div></div></div>';
  }

  function profilManquant() { return !!(etat.moi.email && !etat.moi.profil && !etat.moi.lecture); }

  function blocProfilManquant() {
    if (!profilManquant()) return '';
    return '<div class="fr-notice fr-notice--info sp-notice"><div class="fr-container"><div class="fr-notice__body">' +
      '<p class="fr-notice__title">Vous n\'avez pas encore de profil dans l\'annuaire. ' +
      '<a href="#/profil">Créer mon profil</a> pour être désigné porteur ou membre d\'une équipe.</p></div></div></div>';
  }

  // --- Mon profil -----------------------------------------------------------

  // --- Mon travail : actions confiées, projets suivis, activité récente -------

  function vueTravail() {
    var moi = etat.moi.profil;
    var html = navigation('travail') + blocAlerte() + '<h1 class="fr-h3">Mon travail</h1>';
    if (!moi) return html + '<p><a href="#/profil">Créez votre profil</a> pour retrouver ici les actions qui vous sont confiées.</p>';
    var fini = ETATS_ACTION.slice(-2);
    var auj = aujourdhuiSec(), semaine = auj + 7 * 86400;
    var actions = (data.Actions || []).filter(function (a) {
      var p = idx.Projets[num(a.Projet)];
      return num(a.Responsable) === moi && fini.indexOf(a.Etat) === -1 && p && !p.Archive;
    });
    var groupes = [
      ['En retard', function (a) { return a.Fin && a.Fin < auj; }, 'error'],
      ['Dans les 7 jours', function (a) { return a.Fin && a.Fin >= auj && a.Fin < semaine; }, 'warning'],
      ['Plus tard', function (a) { return a.Fin && a.Fin >= semaine; }, 'info'],
      ['Sans date de fin', function (a) { return !a.Fin; }, '']
    ];
    html += '<section class="sp-bloc"><h2 class="fr-h5">Actions qui me sont confiées (' + actions.length + ')</h2>';
    if (!actions.length) html += '<p class="sp-vide">Aucune action en cours ne vous est confiée.</p>';
    groupes.forEach(function (g) {
      var l = actions.filter(g[1]).sort(function (a, c) { return (a.Fin || 9e12) - (c.Fin || 9e12); });
      if (!l.length) return;
      html += '<h3 class="fr-h6 fr-mt-3w">' + badge(g[0] + ' (' + l.length + ')', g[2]) + '</h3>' +
        '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Action</th><th>Projet</th><th>Période</th><th>État</th></tr></thead><tbody>' +
        l.map(function (a) {
          var p = idx.Projets[num(a.Projet)];
          var par = idx.Actions[num(a.Parent)];
          return '<tr><td>' + (par ? '<span class="sp-ticket__parent">↳ ' + esc(par.Intitule) + '</span> ' : '') + esc(a.Intitule) + badgesAction(a) + '</td><td><a href="#/projet/' + p.id + '">' + esc(p.Titre) + '</a></td>' +
            '<td>' + esc(periodeTexte(a.Debut, a.Fin)) + '</td>' +
            '<td><label class="fr-sr-only" for="mt-' + a.id + '">État de l\'action</label><select class="fr-select" id="mt-' + a.id + '" data-etat-action="' + a.id + '">' +
            ETATS_ACTION.map(function (e) { return '<option' + (e === (a.Etat || ETATS_ACTION[0]) ? ' selected' : '') + '>' + esc(e) + '</option>'; }).join('') + '</select></td></tr>';
        }).join('') + '</tbody></table></div>';
    });
    html += '</section>';

    var projets = mesProjets().sort(function (a, c) { return (c.Maj_le || 0) - (a.Maj_le || 0); });
    html += '<section class="sp-bloc"><h2 class="fr-h5">Mes projets (' + projets.length + ')</h2>';
    if (!projets.length) html += '<p class="sp-vide">Vous n\'êtes porteur ou membre d\'aucun projet en cours.</p>';
    else html += '<ul class="sp-liste-simple">' + projets.map(function (p) {
      var ouvertes = actionsDu(p.id).filter(function (a) { return fini.indexOf(a.Etat) === -1; }).length;
      return '<li><a href="#/projet/' + p.id + '">' + esc(p.Titre) + '</a> ' + badge(p.Phase, COULEUR_PHASE[p.Phase], true) + ' ' + badge(p.Etat, COULEUR_ETAT[p.Etat], true) +
        ' <span class="fr-text--xs">' + esc(monRole(p)) + ' · ' + ouvertes + ' action' + (ouvertes > 1 ? 's' : '') + ' ouverte' + (ouvertes > 1 ? 's' : '') + '</span></li>';
    }).join('') + '</ul>';
    html += '</section>';

    var ids = projets.map(function (p) { return p.id; });
    var recents = (data.Journal || []).filter(function (j) { return ids.indexOf(num(j.Projet)) !== -1 && (j.Cree_le || 0) > auj - 30 * 86400; })
      .sort(function (a, c) { return (c.Cree_le || 0) - (a.Cree_le || 0); }).slice(0, 15);
    html += '<section class="sp-bloc"><h2 class="fr-h5">Activité récente dans mes projets</h2>';
    if (!recents.length) html += '<p class="sp-vide">Aucun message au journal de vos projets depuis 30 jours.</p>';
    else html += '<ol class="sp-journal">' + recents.map(function (j) {
      var p = idx.Projets[num(j.Projet)];
      return '<li><p class="sp-journal__meta">' + badge(j.Type, COULEUR_JOURNAL[j.Type]) + ' ' + esc(dateHeureTexte(j.Cree_le)) +
        (j.Auteur ? ' · ' + esc(j.Auteur) : '') + ' · <a href="#/projet/' + p.id + '">' + esc(p.Titre) + '</a></p>' +
        '<p class="sp-texte fr-mb-1v">' + esc(j.Message) + '</p></li>';
    }).join('') + '</ol>';
    return html + '</section>';
  }

  function vueProfil() {
    var m = etat.moi;
    var structures = structuresTriees().map(function (s) { return { v: s.id, t: s.Chemin }; });
    var html = navigation('profil') + blocAlerte();
    if (!m.email) {
      return html + '<h1 class="fr-h3">Mon profil</h1><p>' + (m.lecture
        ? 'Vous consultez le suivi en lecture seule : vous ne pouvez pas créer de profil. Demandez un accès en écriture à un administrateur.'
        : 'Identification en cours…') + '</p>';
    }
    if (m.profil) {
      var moi = idx.Personnes[m.profil];
      var f = etat.profilForm || (etat.profilForm = { Nom: moi.Nom || '', Structure: num(moi.Structure) || '' });
      return html + '<h1 class="fr-h3">Mon profil</h1>' +
        (moi.Role === 'Administration' ? '<p>' + badge('Administration', 'purple-glycine') + ' Vous voyez et gérez tous les projets, y compris les projets restreints.</p>' : '') +
        '<p>Ce profil est lié à votre adresse <strong>' + esc(m.email) + '</strong>. Vos collègues le choisissent pour vous désigner porteur ou membre d\'une équipe : ' +
        'vous obtenez alors les droits correspondants sur le projet.</p>' +
        '<form novalidate data-form="mon-profil" class="sp-form-court">' +
        champProfil('pr-nom', 'Nom', 'Nom et prénom', 'Écrivez votre nom de famille en majuscules, par exemple : MARTIN Claire.', f.Nom) +
        champSelect('pr-structure', 'Structure de rattachement (facultatif)', f.Structure, structures, 'data-profil="Structure"', 'Choisir une structure') +
        '<button class="fr-btn" type="submit">Enregistrer</button></form>';
    }
    var g = etat.profilForm || (etat.profilForm = { Nom: '', Structure: '' });
    html += '<h1 class="fr-h3">Qui êtes-vous ?</h1>' +
      '<p>Indiquez votre nom une seule fois. Votre profil est lié à l\'adresse de votre compte Grist, <strong>' + esc(m.email) + '</strong> : ' +
      'c\'est elle qui vous donne vos droits sur les projets.</p>';
    html += '<section class="sp-bloc"><h2 class="fr-h5">Créez votre profil</h2>' +
      '<form novalidate data-form="mon-profil" class="sp-form-court">' +
      champProfil('pr-nom', 'Nom', 'Nom et prénom', 'Écrivez votre nom de famille en majuscules, par exemple : MARTIN Claire.', g.Nom) +
      champSelect('pr-structure', 'Structure de rattachement (facultatif)', g.Structure, structures, 'data-profil="Structure"', 'Choisir une structure') +
      '<ul class="fr-btns-group fr-btns-group--inline-md"><li><button class="fr-btn" type="submit">Créer mon profil</button></li>' +
      '<li><a class="fr-btn fr-btn--tertiary" href="#/">Plus tard</a></li></ul></form></section>';
    return html;
  }

  function lienContactTexte() {
    return contactAdmin() ? 'écrivez à ' + contactAdmin() : 'contactez un administrateur du suivi';
  }

  function champProfil(id, champ, libelle, aide, valeur) {
    return '<div class="fr-input-group"><label class="fr-label" for="' + id + '">' + esc(libelle) +
      '<span class="fr-hint-text">' + esc(aide) + '</span></label>' +
      '<input class="fr-input" id="' + id + '" data-profil="' + champ + '" value="' + esc(valeur) + '" autocomplete="name"></div>';
  }

  function enregistrerMonProfil() {
    var f = etat.profilForm || {};
    var nom = String(f.Nom || '').trim();
    var structure = num(f.Structure);
    if (!nom) { window.ErgoLab.erreurs([[document.getElementById('pr-nom'), 'Indiquez votre nom.']]); return; }
    if (etat.moi.profil) {
      executer([['UpdateRecord', 'Personnes', etat.moi.profil, { Nom: nom, Structure: structure }]], 'Profil enregistré.', function () {
        etat.profilForm = null;
      }, REFUS_PERSONNE);
      return;
    }
    var proche = personneProche(nom);
    if (proche && etat.doublon !== cleNom(nom)) {
      etat.doublon = cleNom(nom);
      etat.alerte = { type: 'warning', texte: 'Un profil « ' + proche.Nom + ' » existe déjà' +
        (emailDe(proche) ? ' (' + emailDe(proche) + ')' : '') + '. Si c\'est vous avec une autre adresse, ' +
        lienContactTexte() + '. S\'il s\'agit d\'une autre personne, cliquez à nouveau sur « Créer mon profil ».' };
      rendre();
      return;
    }
    creerMonProfil(nom, structure);
  }

  function selecteurMode(nom, valeur, modes, legende) {
    return '<fieldset class="fr-segmented fr-segmented--sm sp-mode"><legend class="fr-segmented__legend fr-segmented__legend--inline">' +
      esc(legende) + '</legend><div class="fr-segmented__elements">' + modes.map(function (m) {
        return '<div class="fr-segmented__element"><input type="radio" name="sp-mode-' + nom + '" id="m-' + nom + '-' + m[0] +
          '" value="' + m[0] + '" data-mode="' + nom + '"' + (valeur === m[0] ? ' checked' : '') + '>' +
          '<label class="fr-label" for="m-' + nom + '-' + m[0] + '">' + esc(m[1]) + '</label></div>';
      }).join('') + '</div></fieldset>';
  }

  function classeEtat(e) {
    return ({ 'À faire': 'afaire', 'En cours': 'encours', 'Fait': 'fait', 'Abandonné': 'abandon',
      'En pause': 'pause', 'Bloqué': 'bloque', 'Terminé': 'fait' })[e] || 'afaire';
  }

  function periodeTexte(debut, fin) {
    if (debut && fin) return dateTexte(debut) + ' → ' + dateTexte(fin);
    if (fin) return "Jusqu'au " + dateTexte(fin);
    if (debut) return 'À partir du ' + dateTexte(debut);
    return '';
  }

  // Colonnes génériques : chaque carte se déplace par glisser-déposer
  // ou avec les boutons (accessibles au clavier).
  function kanban(colonnes, cartes, table, champ, rendreCarte) {
    return '<div class="sp-kanban" style="--sp-colonnes:' + colonnes.length + '">' + colonnes.map(function (col, i) {
      var items = cartes.filter(function (c) { return c._colonne === col; });
      return '<section class="sp-colonne" data-drop-table="' + table + '" data-drop-champ="' + champ + '" data-drop-valeur="' + esc(col) + '">' +
        '<h3 class="sp-colonne__titre">' + esc(col) + ' <span class="sp-colonne__nombre">' + items.length + '</span></h3>' +
        items.map(function (c) {
          var prec = i > 0 ? colonnes[i - 1] : null;
          var suiv = i < colonnes.length - 1 ? colonnes[i + 1] : null;
          return '<div class="sp-ticket" draggable="true" data-drag="' + table + ':' + c.id + '">' + rendreCarte(c) +
            '<div class="sp-ticket__boutons">' +
            (prec ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-arrow-left-s-line" ' +
              'title="Passer en « ' + esc(prec) + ' »" data-action="deplacer" data-table="' + table + '" data-champ="' + champ +
              '" data-id="' + c.id + '" data-valeur="' + esc(prec) + '">Vers « ' + esc(prec) + ' »</button>' : '<span></span>') +
            (suiv ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-arrow-right-s-line" ' +
              'title="Passer en « ' + esc(suiv) + ' »" data-action="deplacer" data-table="' + table + '" data-champ="' + champ +
              '" data-id="' + c.id + '" data-valeur="' + esc(suiv) + '">Vers « ' + esc(suiv) + ' »</button>' : '') +
            '</div></div>';
        }).join('') +
        (items.length ? '' : '<p class="sp-colonne__vide">Déposez une carte ici</p>') +
        '</section>';
    }).join('') + '</div>';
  }

  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  // Calendrier (diagramme de Gantt) : items = { libelle, lien?, meta?, debut, fin, classe }
  function gantt(items, titre, garderOrdre) {
    var dates = [];
    items.forEach(function (it) { if (it.debut) dates.push(it.debut); if (it.fin) dates.push(it.fin); });
    var sansDate = items.filter(function (it) { return !it.debut && !it.fin; });
    if (!dates.length) {
      return '<p class="sp-vide">Aucune date renseignée : ajoutez un début ou une fin pour afficher le calendrier.</p>';
    }
    var aujourdHui = Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 1000;
    var min = Math.min.apply(null, dates.concat([aujourdHui]));
    var max = Math.max.apply(null, dates.concat([aujourdHui]));
    var d0 = new Date(min * 1000);
    var d1 = new Date(max * 1000);
    var debut = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 1000;
    var fin = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 1) / 1000;
    var duree = fin - debut;
    var pct = function (s) { return (100 * (s - debut) / duree).toFixed(3); };

    var mois = [];
    var y = d0.getUTCFullYear(), m = d0.getUTCMonth();
    while (Date.UTC(y, m, 1) / 1000 < fin) {
      mois.push({ s: Date.UTC(y, m, 1) / 1000, t: MOIS[m] + (m === 0 || !mois.length ? ' ' + y : '') });
      m++; if (m > 11) { m = 0; y++; }
    }
    var pas = mois.length > 18 ? 3 : (mois.length > 9 ? 2 : 1);
    var graduation = mois.map(function (mo, i) {
      return '<span class="sp-gantt__mois" style="left:' + pct(mo.s) + '%">' + (i % pas === 0 ? esc(mo.t) : '') + '</span>';
    }).join('');
    var repere = '<span class="sp-gantt__jour" style="left:' + pct(aujourdHui) + '%" title="Aujourd\'hui"></span>';

    var avecDate = items.filter(function (it) { return it.debut || it.fin; });
    if (!garderOrdre) avecDate.sort(function (a, b) { return (a.debut || a.fin) - (b.debut || b.fin); });
    var lignes = avecDate.map(function (it) {
      var a = it.debut || it.fin, b = it.fin || it.debut;
      if (b < a) { var t = a; a = b; b = t; }
      var jalon = it.jalon || !it.debut || !it.fin;
      var periode = it.jalon ? dateTexte(it.fin || it.debut) : periodeTexte(it.debut, it.fin);
      var forme = jalon
        ? '<span class="sp-gantt__jalon ' + (it.classe || '') + (it.jalon ? ' sp-gantt__jalon--cle' : '') + '" style="left:' + pct(a) + '%"></span>'
        : '<span class="sp-gantt__barre ' + (it.classe || '') + '" style="left:' + pct(a) + '%;width:' +
          Math.max(0.8, 100 * (b - a + 86400) / duree).toFixed(3) + '%"></span>';
      var lib = it.lien ? '<a href="' + esc(it.lien) + '">' + esc(it.libelle) + '</a>' : esc(it.libelle);
      var ouvert = !!(it.cle && etat.pilotage.ouverts[it.cle]);
      var bouton = it.detail ? '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline sp-gantt__phases" data-action="calendrier-phases" data-cle="' + esc(it.cle) +
        '" aria-expanded="' + (ouvert ? 'true' : 'false') + '">' + (ouvert ? 'Masquer les phases' : 'Voir les phases') + '</button>' : '';
      var detail = it.detail && ouvert ? '<div class="sp-gantt__detail" role="row"><div role="cell">' + it.detail() + '</div></div>' : '';
      return '<div class="sp-gantt__ligne" role="row">' +
        '<div class="sp-gantt__libelle" role="rowheader"' + (it.niveau ? ' style="--sp-niveau:' + it.niveau + '"' : '') + '>' + (it.jalon ? '<span class="sp-losange" aria-hidden="true"></span>' : '') + lib +
        '<span class="sp-gantt__meta">' + esc([it.meta, periode].filter(Boolean).join(' · ')) + '</span>' + bouton + '</div>' +
        '<div class="sp-gantt__piste" role="cell" title="' + esc(periode) + '">' + repere + forme +
        '<span class="fr-sr-only">' + esc(periode) + '</span></div></div>' + detail;
    }).join('');

    return '<div class="sp-defile"><div class="sp-gantt" role="table" aria-label="' + esc(titre) + '">' +
      '<div class="sp-gantt__ligne sp-gantt__entete" role="row"><div role="columnheader"><span class="fr-sr-only">Élément</span></div>' +
      '<div class="sp-gantt__piste" role="columnheader">' + graduation + repere + '</div></div>' +
      lignes + '</div></div>' +
      '<p class="sp-gantt__legende"><span class="sp-gantt__jour-legende"></span> Aujourd\'hui' +
      (sansDate.length ? ' · ' + sansDate.length + ' élément' + (sansDate.length > 1 ? 's' : '') + ' sans date non affiché' + (sansDate.length > 1 ? 's' : '') : '') +
      '</p>';
  }

  // --- Vue d'ensemble (pilotage) ---------------------------------------------

  function aujourdhuiSec() {
    var n = new Date();
    return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 1000;
  }

  function enRetard(p) { return !p.Archive && p.Echeance && p.Echeance < aujourdhuiSec(); }
  function endormi(p) { return !p.Archive && p.Jours_sans_activite !== null && p.Jours_sans_activite !== undefined && p.Jours_sans_activite >= JOURS_ALERTE; }

  // Rattache une structure à son niveau « direction » (2e niveau de l'arborescence).
  function niveauDirection(id) {
    var chaine = [];
    var s = idx.Structures[num(id)];
    var garde = 0;
    while (s && garde++ < 8) { chaine.unshift(s); s = idx.Structures[num(s.Parent)]; }
    var cible = chaine[1] || chaine[0];
    return cible ? cible.id : 0;
  }

  function signaux(p) {
    var s = '';
    if (p.Etat === 'Bloqué') s += '<li>' + badge('Bloqué', 'error') + '</li>';
    if (endormi(p)) s += '<li>' + badge('Sans activité depuis ' + p.Jours_sans_activite + ' j', 'warning') + '</li>';
    if (enRetard(p)) s += '<li>' + badge('Échéance dépassée', 'orange-terre-battue') + '</li>';
    return s ? '<ul class="sp-badges">' + s + '</ul>' : '';
  }

  // Actions par responsable : qui porte combien d'actions, et combien en retard. Sensible en équipe : par défaut, seules les
  // personnes qui administrent le suivi le voient (Réglages › Général). C'est un choix d'affichage : les actions elles-mêmes
  // restent visibles dans chaque plan d'action selon les règles d'accès du document.
  function administre() {
    var moi = etat.moi.profil && idx.Personnes[etat.moi.profil];
    return DEMO || !!(meta.memosACL && meta.memosACL.length) || !!(moi && moi.Role === 'Administration');
  }
  function chargeVisible() { return reglages.chargeVisible === 'tous' || (reglages.chargeVisible !== 'non' && administre()); }
  function blocResponsables(actifs) {
    var ids = actifs.map(function (p) { return p.id; }), par = {};
    (data.Actions || []).forEach(function (a) {
      if (ids.indexOf(num(a.Projet)) === -1 || actionFinie(a) || estJalon(a)) return;
      var k = num(a.Responsable), g = par[k] = par[k] || { id: k, n: 0, r: 0 };
      g.n++; if (actionEnRetard(a)) g.r++;
    });
    var l = Object.keys(par).map(function (k) { return par[k]; }).sort(function (a, b) { return (!a.id - !b.id) || b.n - a.n || b.r - a.r; });
    var max = l.reduce(function (m, g) { return Math.max(m, g.n); }, 0);
    var html = '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-responsables">Actions par responsable</h2>';
    if (!l.length) return html + '<p class="sp-vide">Aucune action ouverte.</p>';
    return html + '<div class="sp-defile"><table class="sp-table sp-charge"><thead><tr><th>Responsable</th><th>Actions ouvertes</th><th>En retard</th><th aria-hidden="true">Charge</th></tr></thead><tbody>' + l.map(function (g) {
      return '<tr><td>' + (g.id ? esc(nomPersonne(g.id) || 'Personne retirée') : '<em>Non attribuées</em>') + '</td><td>' + g.n + '</td><td>' + g.r + '</td><td aria-hidden="true"><span class="sp-charge__piste"><span class="sp-charge__retard" style="width:' + (100 * g.r / max) + '%"></span><span class="sp-charge__reste" style="width:' + (100 * (g.n - g.r) / max) + '%"></span></span></td></tr>';
    }).join('') + '</tbody></table></div><p class="fr-text--xs">Rouge : en retard. Bleu : dans les temps.' + (reglages.chargeVisible === 'tous' ? '' : ' Tableau visible des personnes qui administrent le suivi.') + '</p>';
  }

  // Jalons proches et actions qui coincent, pour la vue d'ensemble.
  function blocJalonsEtAlertes(actifs) {
    var ids = actifs.map(function (p) { return p.id; });
    var acts = (data.Actions || []).filter(function (a) { return ids.indexOf(num(a.Projet)) !== -1 && !actionFinie(a); });
    var horizon = aujourdhuiSec() + 30 * 86400;
    var jalons = acts.filter(function (a) { return estJalon(a) && dateJalon(a) && dateJalon(a) <= horizon; })
      .sort(function (a, b) { return dateJalon(a) - dateJalon(b); });
    var alertes = acts.filter(function (a) { return !estJalon(a) && (actionEnRetard(a) || bloqueePar(a).length); })
      .sort(function (a, b) { return (a.Fin || 9e12) - (b.Fin || 9e12); });
    var lienProjet = function (a) { var p = idx.Projets[num(a.Projet)]; return p ? '<a class="fr-link" href="#/projet/' + p.id + '">' + esc(p.Titre || 'Projet sans titre') + '</a>' : ''; };
    var depasses = jalons.filter(actionEnRetard), aVenir = jalons.filter(function (a) { return !actionEnRetard(a); });
    var tableauJalons = function (l) {
      return '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Date</th><th>Jalon</th><th>Projet</th><th>Responsable</th></tr></thead><tbody>' + l.map(function (a) {
        return '<tr><td>' + esc(dateTexte(dateJalon(a))) + (actionEnRetard(a) ? ' ' + badge('Dépassé', 'error', true) : '') + '</td>' +
          '<td><span class="sp-losange" aria-hidden="true"></span>' + esc(a.Intitule) + '</td><td>' + lienProjet(a) + '</td><td>' + esc(nomPersonne(a.Responsable)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    };
    var html = depasses.length ? '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-depasses">Jalons dépassés (' + depasses.length + ')</h2>' + tableauJalons(depasses) : '';
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-jalons">Jalons des 30 prochains jours' + (aVenir.length ? ' (' + aVenir.length + ')' : '') + '</h2>' +
      (aVenir.length ? tableauJalons(aVenir) : '<p class="sp-vide">Aucun jalon prévu avant le ' + new Date(horizon * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) + '.</p>');
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-actions">Actions en retard ou en attente (' + alertes.length + ')</h2>';
    if (!alertes.length) html += '<p class="sp-vide">Aucune action en retard ni en attente d\'une autre.</p>';
    else html += '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Action</th><th>Projet</th><th>Responsable</th><th>Fin prévue</th></tr></thead><tbody>' +
      alertes.slice(0, 30).map(function (a) {
        return '<tr><td>' + esc(a.Intitule) + badgesAction(a) + '</td><td>' + lienProjet(a) + '</td><td>' + esc(nomPersonne(a.Responsable)) + '</td><td>' + esc(dateTexte(a.Fin)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (alertes.length > 30 ? '<p class="fr-text--xs">30 premières actions affichées.</p>' : '');
    return html;
  }

  // --- Mise à jour d'un document installé avec une version précédente --------

  function colonnesManquantes(sch) {
    var r = [];
    Object.keys(sch.tables).forEach(function (t) {
      if (!aTable(t)) return;
      sch.tables[t].forEach(function (c) { if (!aColonne(t, c.id)) r.push({ table: t, c: c }); });
    });
    return r;
  }
  var schemaCache = null;
  // Table facultative du même nom, créée dans le document pour autre chose : l'outil n'y ajoute ni colonne ni règle d'accès.
  function tableAutre(t) { return FACULTATIVES.indexOf(t) >= 0 && meta.lu && aTable(t) && !(aColonne(t, 'Projet') && aColonne(t, 'Cible')); }
  function sansTablesAutres(sch) {
    var autres = FACULTATIVES.filter(tableAutre);
    if (!autres.length) return sch;
    var tables = {}, res = {};
    Object.keys(sch.tables).forEach(function (t) { if (autres.indexOf(t) < 0) tables[t] = sch.tables[t]; });
    var ressources = sch.acl.resources.filter(function (r) { if (autres.indexOf(r.tableId) >= 0) return false; res[r.id] = true; return true; });
    return Object.assign({}, sch, { tables: tables, acl: Object.assign({}, sch.acl, { resources: ressources, rules: sch.acl.rules.filter(function (r) { return res[r.resource]; }) }) });
  }
  function chargerSchema() {
    if (schemaCache) return Promise.resolve(schemaCache);
    return fetch('schema.json').then(function (r) { return r.json(); }).then(function (j) { schemaCache = j; return j; });
  }
  // Grist masque la description des colonnes que la personne n'a pas le droit de lire (identifiant vide) : dans ce cas on ne peut pas
  // savoir s'il en manque, et seul un propriétaire, qui voit tout, pourrait les ajouter.
  function colonnesMasquees() { return (meta.colonnes || []).some(function (c) { return !c.colId; }); }
  // Tables créées sans leurs règles d'accès : installation interrompue, ou faite après un autre outil dans une ancienne version.
  function reglesAbsentes() { return !DEMO && !PUBLIC && !!meta.memosACL && !!meta.tablesReglees && meta.lu && aTable('Projets') && aTable('Actions') && aTable('Personnes') && meta.tablesReglees.indexOf('Projets') < 0; }
  function miseAJourNecessaire() {
    return reglesAbsentes() || !DEMO && !PUBLIC && meta.lu && !colonnesMasquees() && aTable('Actions') && aTable('Personnes') && (!aColonne('Actions', 'Parent') || !aColonne('Personnes', 'Role') || !aColonne('Projets', 'Admins') ||
      !aTable('Volets') || !aColonne('Actions', 'Volet') || reglesSecuriteManquantes() || reglesVoletsManquantes());
  }
  // Bilan et indicateurs : facultatifs. Proposés à un propriétaire seulement (lui seul lit les règles d'accès), sans rien annoncer aux autres.
  function nouveautesFacultatives() { return !DEMO && !PUBLIC && meta.lu && !!meta.memosACL && !colonnesMasquees() && aTable('Projets') && aTable('Personnes') && (!aColonne('Projets', 'Bilan') || !aTable('Indicateurs')); }
  // Volets et « Fiche seule » : règles d'accès propres à cette version (lisibles par les propriétaires seulement).
  function colonneDoc(table, col) {
    var t = (meta.tables || []).filter(function (x) { return x.tableId === table; })[0];
    return t ? (meta.colonnes || []).filter(function (c) { return c.parentId === t.id && c.colId === col; })[0] || null : null;
  }
  // Ressources dont toutes les règles arrivent avec cette version : celles des tables ajoutées après coup.
  function nouvellesRegles(r) { return r.tableId === 'Volets' || FACULTATIVES.indexOf(r.tableId) >= 0; }
  function reglesVoletsManquantes() {
    if (!meta.memosACL || !aTable('Volets')) return false;
    return !meta.memosACL.some(function (m) { return /^Projet en fiche seule/.test(m); }) ||
      !meta.memosACL.some(function (m) { return m === 'Co-porteurs : gèrent les volets de leur projet'; });
  }
  // Règles ajoutées après coup (rule.avant du schéma) absentes d'un document : visible seulement par un propriétaire,
  // seul à lire les règles. Ne compte que les règles dont la table et les colonnes existent dans le document.
  function reglesSecuriteManquantes() {
    if (!meta.memosACL || !schemaCache) return false;
    var sch = sansTablesAutres(schemaCache), res = {}; sch.acl.resources.forEach(function (r) { res[r.id] = r; });
    return sch.acl.rules.some(function (r) {
      var rs = res[r.resource];
      return r.avant && /jamais lisibles? sans compte/.test(r.memo || '') && rs && aTable(rs.tableId) &&
        rs.colIds.split(',').every(function (c) { return c === '*' || aColonne(rs.tableId, c); }) && meta.memosACL.indexOf(r.memo) < 0;
    });
  }
  // Document où Projets existe déjà (créée à la main ou par une version ancienne) mais
  // où il manque des tables ou des colonnes : le widget le signale au lieu de se taire.
  function manquesDocument() {
    if (DEMO || PUBLIC || !meta.lu || !aTable('Projets') || !schemaCache || colonnesMasquees()) return null;
    var tables = TABLES.filter(function (t) { return !aTable(t); });
    // La colonne des réglages est créée au premier enregistrement : elle ne manque pas.
    var cols = colonnesManquantes(sansTablesAutres(schemaCache)).filter(function (m) { return m.c.id !== NOM_COLONNE_CONFIG && !m.c.facultatif; });
    return tables.length || cols.length ? { tables: tables, cols: cols } : null;
  }
  var CONSEIL_RENOMMER = 'Si l\'une de vos colonnes contient déjà cette information sous un autre nom (par exemple <code>Nom</code> au lieu de <code>Titre</code>), renommez-la d\'abord dans Grist avec le nom attendu : ses données seront reprises.';
  function bandeauComplement() {
    var m = manquesDocument();
    if (!m) return '';
    // Une ligne par table : d'abord les tables absentes, puis les colonnes manquantes de chaque table présente.
    var parTable = {};
    m.cols.forEach(function (x) { (parTable[x.table] = parTable[x.table] || []).push(x.c.id); });
    var liste = [];
    if (m.tables.length) liste.push('<li>Tables à créer : ' + m.tables.map(function (t) { return '<code>' + esc(t) + '</code>'; }).join(', ') + '</li>');
    Object.keys(parTable).forEach(function (t) {
      var c = parTable[t];
      liste.push('<li><code>' + esc(t) + '</code> : ' + c.slice(0, 8).map(function (x) { return '<code>' + esc(x) + '</code>'; }).join(', ') + (c.length > 8 ? ' et ' + (c.length - 8) + ' autres colonnes' : '') + '</li>');
    });
    return '<div class="fr-container fr-mt-2w"><div class="fr-alert fr-alert--warning"><h2 class="fr-alert__title">Ce document ne contient pas tout ce dont le widget a besoin</h2>' +
      '<p>Sans les éléments ci-dessous, certaines informations ne s\'affichent pas et certains enregistrements échouent.</p><ul class="fr-text--sm">' + liste.join('') + '</ul>' +
      '<p class="fr-text--sm">' + CONSEIL_RENOMMER + ' Sinon, complétez le document : les tables et colonnes présentes sont gardées, rien n\'est renommé ni supprimé. À faire par un propriétaire du document.</p>' +
      '<button type="button" class="fr-btn fr-btn--sm" data-action="completer-document">Compléter le document</button></div></div>';
  }
  function bandeauMiseAJour() {
    if (!miseAJourNecessaire()) return bandeauComplement() || (nouveautesFacultatives() ? '<div class="fr-notice fr-notice--info sp-notice"><div class="fr-container"><div class="fr-notice__body"><p class="fr-notice__title">Nouveau, facultatif : un bilan à la clôture d\'un projet, ' + (tableAutre('Indicateurs') ? 'ajouté dans <code>Projets</code> en six colonnes. Votre table <code>Indicateurs</code>, faite pour autre chose, n\'est pas touchée : renommez-la d\'abord dans Grist si vous voulez aussi les indicateurs de projet. ' : 'et jusqu\'à trois indicateurs par projet. L\'ajout crée six colonnes dans <code>Projets</code> et une table <code>Indicateurs</code>, avec les mêmes règles d\'accès que le projet. ') + 'Rien n\'est supprimé ni renommé. <button type="button" class="fr-link" data-action="mettre-a-jour">Ajouter au document</button></p></div></div></div>' : '');
    var seulesRegles = aColonne('Actions', 'Parent') && aColonne('Personnes', 'Role') && aColonne('Projets', 'Admins') && aTable('Volets') && aColonne('Actions', 'Volet') && !reglesVoletsManquantes();
    var volets = !aTable('Volets') || !aColonne('Actions', 'Volet') || reglesVoletsManquantes();
    return '<div class="fr-notice fr-notice--info sp-notice"><div class="fr-container"><div class="fr-notice__body">' +
      '<p class="fr-notice__title">' + (reglesAbsentes() ? 'À faire sans attendre : les projets de ce document n\'ont pas de règles d\'accès, un projet « Restreint » y est donc visible de toutes les personnes invitées. La mise à jour pose ces règles, sans toucher à vos données. '
        : seulesRegles ? 'Mise à jour de sécurité : si le document est rendu public, les actions, le journal, les documents des projets et les adresses des personnes ne seront plus lisibles sans compte. ' :
        volets ? 'Nouvelle version : volets dans les projets (qui fait quoi, actions modifiables par les seuls membres d\'un volet) et visibilité « Fiche seule ». Rien n\'est supprimé ni renommé. '
          : 'Nouvelle version : sous-actions, jalons, dépendances entre actions et rôle « Administration ». ') +
      (reglesAbsentes() ? '' : 'Un propriétaire du document doit la mettre à jour. ') +
      '<button type="button" class="fr-link" data-action="mettre-a-jour">Mettre à jour le document</button></p></div></div></div>';
  }
  function mettreAJour() {
    var sch;
    var opts = function (c) { return c.widgetOptions ? JSON.stringify(c.widgetOptions) : ''; };
    var estRef = function (c) { return /^Ref(List)?:/.test(c.type); };
    etat.alerte = { type: 'info', texte: 'Mise à jour en cours…' };
    rendre();
    var nouvelles = [];
    return chargerSchema().then(function (j) {
      sch = sansTablesAutres(j);
      // Tables de l'outil absentes (Volets, ajoutée après coup) : créées avec leurs colonnes simples,
      // puis traitées comme des colonnes manquantes pour les références et les formules.
      nouvelles = TABLES.concat(FACULTATIVES).filter(function (t) { return sch.tables[t] && !aTable(t); });
      if (!nouvelles.length) return null;
      return grist.docApi.applyUserActions(nouvelles.map(function (t) {
        return ['AddTable', t, sch.tables[t].filter(function (c) { return !estRef(c) && !c.isFormula; }).map(function (c) {
          var o = { id: c.id, type: c.type, isFormula: false };
          if (c.label) o.label = c.label;
          if (c.formula) o.formula = c.formula;
          if (c.widgetOptions) o.widgetOptions = opts(c);
          return o;
        })];
      }));
    }).then(function () {
      var manque = colonnesManquantes(sch);
      nouvelles.forEach(function (t) { sch.tables[t].forEach(function (c) { if (estRef(c) || c.isFormula) manque.push({ table: t, c: c }); }); });
      var a = [];
      // Colonnes simples, puis références, puis formules.
      manque.filter(function (m) { return !estRef(m.c) && !m.c.isFormula; }).forEach(function (m) {
        a.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: false, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      manque.filter(function (m) { return estRef(m.c); }).forEach(function (m) {
        a.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: !!m.c.isFormula, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      manque.filter(function (m) { return !estRef(m.c) && m.c.isFormula; }).forEach(function (m) {
        a.push(['AddColumn', m.table, m.c.id, { type: m.c.type, isFormula: true, formula: m.c.formula || '', label: m.c.label || m.c.id, widgetOptions: opts(m.c) }]);
      });
      // Avancement : calculé désormais sur les actions sans sous-action, hors jalons.
      var av = (sch.tables.Projets || []).filter(function (c) { return c.id === 'Avancement'; })[0];
      if (av && aColonne('Projets', 'Avancement')) a.push(['ModifyColumn', 'Projets', 'Avancement', { formula: av.formula }]);
      // Droits de contribution d'une action : désormais selon son volet. Remplacé seulement si la formule est
      // encore celle d'origine (une formule modifiée à la main est gardée).
      var contrib = colonneDoc('Actions', 'Contributeurs'), nouvelleContrib = (sch.tables.Actions || []).filter(function (c) { return c.id === 'Contributeurs'; })[0];
      // Formule seulement : changer le libellé ferait renommer la colonne par Grist (colonne liée à son libellé).
      if (contrib && nouvelleContrib && String(contrib.formula || '').trim() === 'list($Projet.Contributeurs)') a.push(['ModifyColumn', 'Actions', 'Contributeurs', { formula: nouvelleContrib.formula }]);
      // Visibilité : ajoute « Fiche seule » à la liste de choix si elle est encore celle d'origine.
      var vis = colonneDoc('Projets', 'Visibilite'), choixVis = [];
      try { choixVis = JSON.parse((vis && vis.widgetOptions) || '{}').choices || []; } catch (e) { choixVis = []; }
      if (vis && choixVis.join('|') === 'Ouvert|Restreint') a.push(['ModifyColumn', 'Projets', 'Visibilite', { widgetOptions: JSON.stringify(Object.assign(JSON.parse(vis.widgetOptions || '{}'), { choices: ['Ouvert', 'Fiche seule', 'Restreint'] })) }]);
      // Rôle « Membre » pour les personnes existantes (la formule de déclenchement ne vaut que pour les nouvelles).
      return (a.length ? grist.docApi.applyUserActions(a) : Promise.resolve()).then(function () {
        if (!manque.some(function (m) { return m.table === 'Personnes' && m.c.id === 'Role'; })) return null;
        var ids = (data.Personnes || []).map(function (p) { return p.id; });
        return ids.length ? grist.docApi.applyUserActions([['BulkUpdateRecord', 'Personnes', ids, { Role: ids.map(function () { return 'Membre'; }) }]]) : null;
      }).then(function () {
        return Promise.all([grist.docApi.fetchTable('_grist_Tables'), grist.docApi.fetchTable('_grist_Tables_column')]);
      }).then(function (m) {
        var tables = lignesDepuisColonnes(m[0]), cols = lignesDepuisColonnes(m[1]);
        var col = function (t, c) { var tb = tables.filter(function (x) { return x.tableId === t; })[0]; return tb && cols.filter(function (x) { return x.parentId === tb.id && x.colId === c; })[0]; };
        var b = [];
        manque.filter(function (x) { return estRef(x.c) && x.c.visibleCol; }).forEach(function (x) {
          var moi = col(x.table, x.c.id), v = col(x.c.type.split(':')[1], x.c.visibleCol);
          if (moi && v) { b.push(['ModifyColumn', x.table, x.c.id, { visibleCol: v.id }]); b.push(['SetDisplayFormula', x.table, null, moi.id, '$' + x.c.id + '.' + x.c.visibleCol]); }
        });
        return b.length ? grist.docApi.applyUserActions(b) : null;
      });
    }).then(function () {
      return Promise.all([grist.docApi.fetchTable('_grist_ACLResources'), grist.docApi.fetchTable('_grist_ACLRules')]);
    }).then(function (x) {
      // Règles d'accès : en dernier et en un seul lot (Grist recharge le document quand elles changent).
      if ((x[0].tableId || []).indexOf('Projets') < 0) return poserRegles(sch);
      var ressources = lignesDepuisColonnes(x[0]), regles = lignesDepuisColonnes(x[1]);
      var resSchema = {};
      sch.acl.resources.forEach(function (r) { resSchema[r.id] = r; });
      var resDoc = function (r) { return ressources.filter(function (y) { return y.tableId === r.tableId && y.colIds === r.colIds; })[0]; };
      var a = [];
      // Colonnes techniques : la nouvelle colonne Admins est masquée comme les autres.
      ressources.forEach(function (r) {
        if (r.colIds === 'Acces,Lecteurs,Cree_par,Contributeurs') a.push(['UpdateRecord', '_grist_ACLResources', r.id, { colIds: r.colIds + ',Admins' }]);
      });
      // Tables arrivées avec cette version (Volets) : leurs ressources et toutes leurs règles du modèle.
      var resNeuves = sch.acl.resources.filter(function (r) { return nouvellesRegles(r) && !resDoc(r); }), carteNeuve = {};
      if (resNeuves.length) {
        a.push(['BulkAddRecord', '_grist_ACLResources', resNeuves.map(function (r, i) { carteNeuve[r.id] = -(i + 1); return -(i + 1); }),
          { tableId: resNeuves.map(function (r) { return r.tableId; }), colIds: resNeuves.map(function (r) { return r.colIds; }) }]);
        var maxPos = regles.reduce(function (m, y) { return Math.max(m, y.rulePos || 0); }, 0);
        var rn = sch.acl.rules.filter(function (r) { return carteNeuve[r.resource]; });
        if (rn.length) a.push(['BulkAddRecord', '_grist_ACLRules', rn.map(function () { return null; }), {
          resource: rn.map(function (r) { return carteNeuve[r.resource]; }), aclFormula: rn.map(function (r) { return r.aclFormula || ''; }),
          permissionsText: rn.map(function (r) { return r.permissionsText || ''; }), rulePos: rn.map(function (r) { return maxPos + (r.rulePos || 0); }),
          memo: rn.map(function (r) { return r.memo || ''; }), userAttributes: rn.map(function () { return ''; }) }]);
      }
      sch.acl.rules.filter(function (r) { return r.apres || r.avant; }).forEach(function (r) {
        var rs = resSchema[r.resource], rd = rs && resDoc(rs);
        if (!rd) return;
        var dela = regles.filter(function (y) { return y.resource === rd.id; }).sort(function (u, v) { return u.rulePos - v.rulePos; });
        if (dela.some(function (y) { return y.memo === r.memo; })) return;
        var pos;
        if (r.avant) pos = (dela.length ? dela[0].rulePos : 1) - (r.rulePos % 1 === 0.5 ? 0.5 : 0.25);
        else {
          var i = -1;
          dela.forEach(function (y, k) { if (i < 0 && y.memo === r.apres) i = k; });
          if (i < 0) return;
          pos = dela[i + 1] ? (dela[i].rulePos + dela[i + 1].rulePos) / 2 : dela[i].rulePos + 0.5;
        }
        a.push(['AddRecord', '_grist_ACLRules', null, { resource: rd.id, aclFormula: r.aclFormula, aclFormulaParsed: r.aclFormulaParsed,
          permissionsText: r.permissionsText, rulePos: pos, memo: r.memo, userAttributes: '' }]);
      });
      if (!a.length) return null;
      return grist.docApi.applyUserActions(a).catch(function (err) {
        if (/disposed|closed|disconnect/i.test(String((err && err.message) || err))) return null;
        throw err;
      });
    }).then(function () {
      etat.alerte = { type: 'success', texte: 'Document mis à jour. ' + (nouvelles.indexOf('Indicateurs') >= 0 ? 'Le bilan et les indicateurs sont disponibles dans la fiche de chaque projet.' : 'Les propriétaires attribuent le rôle « Administration » dans les réglages.') };
      return charger().then(rendre);
    }).catch(function (err) {
      etat.alerte = { type: 'error', texte: 'Mise à jour impossible : seuls les propriétaires du document peuvent ajouter des colonnes et des règles. (' + ((err && err.message) || err) + ')' };
      rendre();
    });
  }

  function vuePilotage() {
    var f = etat.pilotage;
    var structs = f.structure ? descendants(num(f.structure)) : null;
    var projets = data.Projets.filter(function (p) {
      if (!f.archives && p.Archive) return false;
      if (structs && structs.indexOf(num(p.Structure_porteuse)) === -1) return false;
      return true;
    });
    var actifs = projets.filter(function (p) { return !p.Archive; });

    var html = navigation('pilotage') + blocAlerte() +
      '<div class="sp-titre-ligne"><div><h1 class="fr-h3">Vue d\'ensemble</h1>' +
      '<p class="fr-mb-0">Où en sont les projets, et lesquels demandent une relance.</p></div></div>' +
      '<div class="sp-filtres">' +
      champSelect('pf-structure', 'Structure (et ses services)', f.structure,
        structuresTriees().map(function (s) { return { v: s.id, t: s.Chemin }; }), 'data-pilotage="structure"', 'Toutes') +
      '<div class="fr-checkbox-group"><input type="checkbox" id="pf-archives" data-pilotage="archives"' + (f.archives ? ' checked' : '') + '>' +
      '<label class="fr-label" for="pf-archives">Inclure les projets terminés et archivés</label></div></div>';

    if (!data.Projets.length) {
      return html + '<div class="fr-callout"><h2 class="fr-callout__title fr-h5">Aucun projet déclaré pour l\'instant</h2>' +
        '<p class="fr-callout__text">La vue d\'ensemble s\'alimente à partir des projets déclarés dans la banque.</p></div>';
    }

    var chiffres = [
      [actifs.length, 'projets en cours de vie', ''],
      [actifs.filter(function (p) { return p.Etat === 'Bloqué'; }).length, 'projets bloqués', 'error'],
      [actifs.filter(endormi).length, 'sans activité depuis ' + JOURS_ALERTE + ' jours ou plus', 'warning'],
      [actifs.filter(enRetard).length, 'à échéance dépassée', 'warning']
    ];
    html += window.NavLab.chiffres(chiffres.map(function (c) { return { n: c[0], lib: c[1], etat: c[0] ? { error: 'rouge', warning: 'orange' }[c[2]] : '' }; }));
    // Sommaire : la vue est longue, on va directement à la rubrique voulue (boutons, pour ne pas changer d'écran).
    html += '<nav class="sp-pil-sommaire" aria-label="Rubriques de la vue d\'ensemble"><span class="fr-text--sm fr-mb-0">Aller à\u00a0:</span>' +
      (chargeVisible() ? [['responsables', 'Par responsable']] : []).concat([['relancer', 'Projets à relancer'], ['jalons', 'Jalons'], ['actions', 'Actions en retard'], ['phases', 'Par phase'], ['calendrier', 'Calendrier'], ['structures', 'Par structure']]).map(function (x) {
        return '<button type="button" class="fr-tag fr-tag--sm" data-action="aller-section" data-cible="sp-pil-' + x[0] + '">' + x[1] + '</button>';
      }).join('') + '</nav>';

    if (chargeVisible()) html += blocResponsables(actifs);

    // Projets à relancer
    var aRelancer = actifs.filter(function (p) { return p.Etat === 'Bloqué' || endormi(p) || enRetard(p); })
      .sort(function (a, b) { return (b.Jours_sans_activite || 0) - (a.Jours_sans_activite || 0); });
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-relancer">Projets à relancer (' + aRelancer.length + ')</h2>';
    if (!aRelancer.length) {
      html += '<p class="sp-vide">Aucun projet bloqué, endormi ou en retard.</p>';
    } else {
      html += '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Projet</th><th>Structure</th><th>Porteurs</th>' +
        '<th>Signaux</th><th>Dernière activité</th></tr></thead><tbody>' + aRelancer.map(function (p) {
          return '<tr><td><a class="fr-link" href="#/projet/' + p.id + '">' + esc(p.Titre || 'Projet sans titre') + '</a></td>' +
            '<td>' + esc(libelleStructure(p.Structure_porteuse)) + '</td>' +
            '<td>' + esc(nomsPersonnes(p.Porteurs)) + '</td>' +
            '<td>' + signaux(p) + '</td>' +
            '<td>' + esc(dateTexte(p.Derniere_activite)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    html += blocJalonsEtAlertes(actifs);

    // Projets par phase ou par état, au choix
    var parEtat = f.kanban === 'Etat';
    var colonnes = parEtat ? ETATS.filter(function (e) { return f.archives || (e !== 'Terminé' && e !== 'Abandonné'); }) : (f.archives ? PHASES : PHASES.filter(function (ph) { return ph !== 'Clos'; }));
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-phases">Projets par ' + (parEtat ? 'état' : 'phase') + '</h2>' +
      selecteurMode('kanban-projets', parEtat ? 'Etat' : 'Phase', [['Phase', 'Par phase'], ['Etat', 'Par état']], 'Colonnes du kanban') +
      '<p class="fr-hint-text">Déplacer une carte change ' + (parEtat ? "l'état" : 'la phase') + ' du projet. Seuls ses porteurs et les administrateurs peuvent le faire.</p>' +
      kanban(colonnes, projets.map(function (p) { return Object.assign({ _colonne: (parEtat ? p.Etat || 'En cours' : p.Phase || 'Idée') }, p); }), 'Projets', parEtat ? 'Etat' : 'Phase', function (p) {
        return '<p class="sp-ticket__titre"><a href="#/projet/' + p.id + '">' + esc(p.Titre || 'Projet sans titre') + '</a></p>' +
          '<p class="sp-ticket__meta">' + esc(libelleStructure(p.Structure_porteuse)) + '</p>' +
          '<ul class="sp-badges">' + '<li>' + (parEtat ? badge(p.Phase || 'Idée', 'blue-ecume') : badge(p.Etat, COULEUR_ETAT[p.Etat])) + '</li>' +
          (p.Visibilite === 'Restreint' ? '<li>' + badge('Restreint', 'orange-terre-battue') + '</li>' : '') +
          (p.Visibilite === 'Fiche seule' ? '<li>' + badge('Fiche seule', 'beige-gris-galet') + '</li>' : '') + '</ul>';
      });

    // Calendrier des projets
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-calendrier">Calendrier des projets</h2>' +
      gantt(projets.map(function (p) {
        return {
          libelle: p.Titre || 'Projet sans titre', lien: '#/projet/' + p.id, meta: libelleStructure(p.Structure_porteuse),
          debut: p.Date_debut, fin: p.Echeance, classe: 'sp-barre--' + classeEtat(p.Etat),
          cle: 'p' + p.id,
          detail: function () {
            var as = actionsDu(p.id);
            return as.length ? chronologieActions(as) : '<p class="sp-vide">Aucune action planifiée dans ce projet.</p>';
          }
        };
      }), 'Calendrier des projets');

    // Répartition par structure
    var groupes = {};
    projets.forEach(function (p) {
      var k = niveauDirection(p.Structure_porteuse);
      var g = groupes[k] = groupes[k] || { total: 0, actifs: 0, bloques: 0, relance: 0 };
      g.total++;
      if (!p.Archive) g.actifs++;
      if (!p.Archive && p.Etat === 'Bloqué') g.bloques++;
      if (endormi(p) || enRetard(p)) g.relance++;
    });
    var cles = Object.keys(groupes).sort(function (a, b) { return groupes[b].total - groupes[a].total; });
    html += '<h2 class="fr-h5 sp-pil-titre" id="sp-pil-structures">Répartition par structure</h2>' +
      '<div class="sp-defile"><table class="sp-table"><thead><tr><th>Structure</th><th>Projets</th><th>En cours de vie</th>' +
      '<th>Bloqués</th><th>À relancer</th></tr></thead><tbody>' + cles.map(function (k) {
        var g = groupes[k];
        var nom = num(k) ? cheminDe(k) : 'Structure non renseignée';
        var lien = num(k) ? '<button type="button" class="fr-link" data-action="filtrer-structure" data-id="' + k + '">' + esc(nom) + '</button>' : esc(nom);
        return '<tr><td>' + lien + '</td><td>' + g.total + '</td><td>' + g.actifs + '</td><td>' + g.bloques + '</td><td>' + g.relance + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    return html;
  }

  // --- Formulaire de déclaration / modification -------------------------------

  function initialiserFormulaire(id) {
    var cle = id ? 'm' + id : 'nouveau';
    if (etat.formCle === cle && etat.form) return;
    var p = id ? idx.Projets[id] : null;
    etat.formCle = cle;
    etat.form = p ? {
      Titre: p.Titre || '', Resume: p.Resume || '', Structure_porteuse: num(p.Structure_porteuse) || '',
      Porteurs: liste(p.Porteurs).map(num), Equipe: liste(p.Equipe).map(num),
      Structures_associees: liste(p.Structures_associees).map(num),
      Phase: p.Phase || 'Idée', Etat: p.Etat || 'En cours', Origine: p.Origine || '',
      Commanditaire: num(p.Commanditaire) || '', Mission: p.Mission || '', Objectifs: p.Objectifs || '',
      Thematiques: liste(p.Thematiques), Date_debut: dateVersSaisie(p.Date_debut), Echeance: dateVersSaisie(p.Echeance),
      Visibilite: p.Visibilite === 'Restreint' || p.Visibilite === 'Fiche seule' ? p.Visibilite : 'Ouvert'
    } : {
      Titre: '', Resume: '', Structure_porteuse: num(etat.moi.profil && idx.Personnes[etat.moi.profil].Structure) || '',
      Porteurs: etat.moi.profil ? [etat.moi.profil] : [], Equipe: [], Structures_associees: [],
      Phase: 'Idée', Etat: 'En cours', Origine: '', Commanditaire: '', Mission: '', Objectifs: '',
      Thematiques: [], Date_debut: '', Echeance: '', Visibilite: 'Ouvert'
    };
    champsPerso().forEach(function (c) {
      var v = p ? p[c.id] : '';
      etat.form[c.id] = v === null || v === undefined ? '' : (c.type === 'date' ? dateVersSaisie(v) : v);
    });
  }

  function champTexte(id, champ, libelle, aide, requis, multi) {
    var v = etat.form[champ];
    var lab = '<label class="fr-label" for="' + id + '">' + esc(libelle) + (requis ? ' <span aria-hidden="true">*</span>' : '') +
      (aide ? '<span class="fr-hint-text">' + esc(aide) + '</span>' : '') + '</label>';
    var input = multi
      ? '<textarea class="fr-input" id="' + id + '" rows="4" data-champ-form="' + champ + '">' + esc(v) + '</textarea>'
      : '<input class="fr-input" id="' + id + '" data-champ-form="' + champ + '" value="' + esc(v) + '"' + (requis ? ' required' : '') + '>';
    return '<div class="fr-input-group">' + lab + input + '</div>';
  }

  function selecteurMultiple(id, champ, libelle, aide, options, nomDe) {
    var choisis = etat.form[champ];
    var puces = choisis.map(function (v) {
      return '<li><button type="button" class="fr-tag fr-tag--dismiss" aria-label="Retirer ' + esc(nomDe(v)) + '" ' +
        'data-action="retirer" data-champ="' + champ + '" data-id="' + v + '">' + esc(nomDe(v)) + '</button></li>';
    }).join('');
    var restants = options.filter(function (o) { return choisis.indexOf(o.v) === -1; });
    return '<div class="fr-select-group"><label class="fr-label" for="' + id + '">' + esc(libelle) +
      (aide ? '<span class="fr-hint-text">' + esc(aide) + '</span>' : '') + '</label>' +
      (puces ? '<ul class="sp-puces">' + puces + '</ul>' : '') +
      '<select class="fr-select" id="' + id + '" data-ajout-multiple="' + champ + '"><option value="">Ajouter…</option>' +
      restants.map(function (o) { return '<option value="' + o.v + '">' + esc(o.t) + '</option>'; }).join('') +
      '</select>' + (nomDe === nomPuce ? blocAjoutPersonne(champ) : '') + '</div>';
  }

  function nomPuce(id) {
    var x = idx.Personnes[num(id)];
    if (!x) return '';
    return x.Nom + (!emailDe(x) ? ' (sans email)' : (x.Connecte === false ? ' (pas encore connecté)' : ''));
  }

  // Ajout d'une personne absente de l'annuaire, sans quitter le formulaire projet.
  function blocAjoutPersonne(champ) {
    if (etat.moi.lecture) return '';
    var a = etat.ajout;
    if (!a || a.champ !== champ) {
      return '<button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-user-add-line fr-btn--icon-left sp-ajout-personne" ' +
        'data-action="ouvrir-ajout" data-champ="' + champ + '">Ajouter une personne absente de la liste</button>';
    }
    var structures = structuresTriees().map(function (s) { return { v: s.id, t: s.Chemin }; });
    var proche = a.proche ? idx.Personnes[a.proche] : null;
    var memeEmail = a.memeEmail ? idx.Personnes[a.memeEmail] : null;
    return '<div class="sp-nouvelle-personne" role="group" aria-label="Nouvelle personne">' +
      '<p class="fr-text--sm fr-mb-1w">C\'est l\'adresse email qui donne les droits : la personne sera reconnue à sa première connexion avec cette adresse.</p>' +
      '<div class="fr-input-group"><label class="fr-label" for="aj-nom-' + champ + '">Nom et prénom' +
      '<span class="fr-hint-text">Par exemple : MARTIN Claire.</span></label>' +
      '<input class="fr-input" id="aj-nom-' + champ + '" data-ajout="Nom" value="' + esc(a.Nom) + '"></div>' +
      '<div class="fr-input-group"><label class="fr-label" for="aj-email-' + champ + '">Adresse email professionnelle' +
      '<span class="fr-hint-text">Proposée à partir du nom : vérifiez-la, surtout pour les homonymes et les partenaires.</span></label>' +
      '<input class="fr-input" type="email" id="aj-email-' + champ + '" data-ajout="Email" value="' + esc(a.Email) + '"></div>' +
      champSelect('aj-structure-' + champ, 'Structure', a.Structure, structures, 'data-ajout="Structure"', 'Je ne sais pas') +
      (memeEmail ? '<div class="fr-alert fr-alert--warning fr-alert--sm sp-alerte"><p>Cette adresse est déjà celle de « ' + esc(memeEmail.Nom) + ' ». ' +
        '<button type="button" class="fr-link" data-action="choisir-proche" data-champ="' + champ + '" data-id="' + memeEmail.id + '">Choisir cette personne</button></p></div>' : '') +
      (proche && !memeEmail ? '<div class="fr-alert fr-alert--warning fr-alert--sm sp-alerte"><p>« ' + esc(proche.Nom) + ' »' +
        (emailDe(proche) ? ' (' + esc(emailDe(proche)) + ')' : '') +
        ' est déjà dans l\'annuaire. <button type="button" class="fr-link" data-action="choisir-proche" data-champ="' + champ + '" data-id="' + proche.id + '">Choisir cette personne</button>' +
        ' ou cliquez à nouveau sur « Ajouter » s\'il s\'agit de quelqu\'un d\'autre.</p></div>' : '') +
      '<ul class="fr-btns-group fr-btns-group--inline-sm fr-btns-group--sm">' +
      '<li><button type="button" class="fr-btn fr-btn--sm" data-action="creer-personne" data-champ="' + champ + '">Ajouter</button></li>' +
      '<li><button type="button" class="fr-btn fr-btn--sm fr-btn--tertiary" data-action="fermer-ajout">Annuler</button></li></ul></div>';
  }

  function creerPersonne(champ) {
    var a = etat.ajout;
    var nom = String(a.Nom || '').trim();
    var email = String(a.Email || '').trim().toLowerCase();
    var fautes = [];
    if (!nom) fautes.push([document.getElementById('aj-nom-' + champ), 'Indiquez le nom de la personne.']);
    if (!emailValide(email)) fautes.push([document.getElementById('aj-email-' + champ), 'Saisissez une adresse électronique complète, par exemple nom@exemple.fr.']);
    if (window.ErgoLab.erreurs(fautes)) return;
    etat.alerte = null;
    var meme = personneParEmail(email);
    if (meme) { a.memeEmail = meme.id; rendre(); return; }
    var proche = personneProche(nom);
    if (proche && a.proche !== proche.id) { a.proche = proche.id; rendre(); return; }
    var fiche = { Nom: nom, Structure: num(a.Structure) }; fiche[colonneCourriel()] = email;
    executer([['AddRecord', 'Personnes', null, fiche]], '« ' + nom + ' » ajouté à l\'annuaire.', function (res) {
      var id = res && res.retValues && res.retValues[0];
      if (id && etat.form && etat.form[champ].indexOf(id) === -1) etat.form[champ].push(id);
      etat.ajout = null;
    }, REFUS_PERSONNE);
  }

  function champPersoForm(c, f) {
    var id = 'pp-' + c.id, v = f[c.id] === undefined || f[c.id] === null ? '' : f[c.id];
    var attr = 'data-champ-form="' + esc(c.id) + '"' + (c.requis ? ' required' : '');
    var lab = '<label class="fr-label" for="' + id + '">' + esc(c.label) + (c.requis ? ' <span aria-hidden="true">*</span>' : '') +
      (c.aide ? '<span class="fr-hint-text">' + esc(c.aide) + '</span>' : '') + '</label>';
    if (c.type === 'long') return '<div class="fr-input-group">' + lab + '<textarea class="fr-input" id="' + id + '" rows="4" ' + attr + '>' + esc(v) + '</textarea></div>';
    if (c.type === 'choix') {
      return '<div class="fr-select-group">' + lab + '<select class="fr-select" id="' + id + '" ' + attr + '><option value="">Choisir</option>' +
        (c.choix || []).map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></div>';
    }
    var type = c.type === 'date' ? 'date' : c.type === 'nombre' ? 'number" step="any' : 'text';
    return '<div class="fr-input-group">' + lab + '<input class="fr-input" type="' + type + '" id="' + id + '" ' + attr + ' value="' + esc(v) + '"></div>';
  }

  function vueFormulaire(id) {
    if (id && !idx.Projets[id]) {
      return '<p><a class="fr-link fr-icon-arrow-left-line fr-link--icon-left" href="#/">Banque des projets</a></p>' +
        '<p>Ce projet n\'existe pas, ou vous n\'avez pas le droit de le consulter.</p>';
    }
    initialiserFormulaire(id);
    var f = etat.form;
    var personnes = personnesTriees().map(function (x) { return { v: x.id, t: libellePersonne(x) }; });
    var structures = structuresTriees().map(function (s) { return { v: s.id, t: s.Chemin }; });
    var retour = id ? '#/projet/' + id : '#/';
    // Déclaration : quatre champs (et ceux que les réglages rendent obligatoires) ; le reste se complète ensuite dans la fiche.
    var court = !id && !etat.formComplet;
    function si(c, h) { return masque(c) || (court && c !== 'Resume') ? '' : h; }
    var perso = champsPerso().filter(function (c) { return !court || c.requis; });

    var html = '<p><a class="fr-link fr-icon-arrow-left-line fr-link--icon-left" href="' + retour + '">' +
      (id ? 'Retour à la fiche' : 'Banque des projets') + '</a></p>' + blocAlerte() + blocProfilManquant() +
      '<h1 class="fr-h3">' + (id ? 'Modifier la fiche projet' : 'Déclarer un projet') + '</h1>' +
      '<p class="fr-hint-text fr-mb-3w">Les champs marqués d\'un astérisque (*) sont obligatoires. ' +
      'Les porteurs pourront ensuite mettre à jour la fiche ; l\'équipe pourra compléter le plan d\'action, le journal et les documents.</p>' +
      '<form novalidate data-form="projet" data-projet="' + (id || '') + '">' +

      '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">Le projet</legend>' +
      '<div class="fr-fieldset__element">' + champTexte('p-titre', 'Titre', 'Titre du projet', '', true) + '</div>' +
      si('Resume', '<div class="fr-fieldset__element">' + champTexte('p-resume', 'Resume', 'En bref', 'Deux ou trois phrases pour comprendre le projet.', false, true) + '</div>') +
      '<div class="fr-fieldset__element">' + champSelect('p-structure', 'Structure porteuse *', f.Structure_porteuse, structures, 'data-champ-form="Structure_porteuse" required', 'Choisir une structure') + '</div>' +
      si('Origine', '<div class="fr-fieldset__element">' + champSelect('p-origine', 'Origine du projet', f.Origine, ORIGINES, 'data-champ-form="Origine"', 'Choisir') + '</div>') +
      '</fieldset>' +

      '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">Les personnes</legend>' +
      '<div class="fr-fieldset__element">' + selecteurMultiple('p-porteurs', 'Porteurs', 'Porteurs du projet *',
        'Les porteurs peuvent modifier toute la fiche.', personnes, nomPuce) + '</div>' +
      (court ? '' : '<div class="fr-fieldset__element">' + selecteurMultiple('p-equipe', 'Equipe', 'Équipe projet',
        "L'équipe peut compléter le plan d'action, le journal et les documents.", personnes, nomPuce) + '</div>') +
      si('Structures_associees', '<div class="fr-fieldset__element">' + selecteurMultiple('p-associees', 'Structures_associees', 'Structures associées', '', structures,
        function (v) { return cheminDe(v); }) + '</div>') +
      '</fieldset>' +

      (court || ['Commanditaire', 'Mission', 'Objectifs'].every(masque) ? '' : '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">La mission</legend>' +
      si('Commanditaire', '<div class="fr-fieldset__element">' + champSelect('p-commanditaire', 'Mission confiée par', f.Commanditaire, personnes, 'data-champ-form="Commanditaire"', 'Personne (initiative propre)') + '</div>') +
      si('Mission', '<div class="fr-fieldset__element">' + champTexte('p-mission', 'Mission', 'Mission confiée', 'La consigne ou la lettre de mission, telle qu\'elle a été donnée.', false, true) + '</div>') +
      si('Objectifs', '<div class="fr-fieldset__element">' + champTexte('p-objectifs', 'Objectifs', 'Objectifs attendus', '', false, true) + '</div>') +
      '</fieldset>') +

      (perso.length ? '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">Informations complémentaires</legend>' +
        perso.map(function (c) { return '<div class="fr-fieldset__element">' + champPersoForm(c, f) + '</div>'; }).join('') + '</fieldset>' : '') +

      (court ? '' : '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">Avancement et calendrier</legend>' +
      '<div class="fr-fieldset__element fr-fieldset__element--inline">' + champSelect('p-phase', 'Phase', f.Phase, PHASES, 'data-champ-form="Phase"', false) + '</div>' +
      '<div class="fr-fieldset__element fr-fieldset__element--inline">' + champSelect('p-etat', 'État', f.Etat, ETATS, 'data-champ-form="Etat"', false) + '</div>' +
      si('Date_debut', '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-input-group"><label class="fr-label" for="p-debut">Début</label>' +
      '<input class="fr-input" type="date" id="p-debut" data-champ-form="Date_debut" value="' + esc(f.Date_debut) + '"></div></div>') +
      si('Echeance', '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-input-group"><label class="fr-label" for="p-echeance">Échéance prévisionnelle</label>' +
      '<input class="fr-input" type="date" id="p-echeance" data-champ-form="Echeance" value="' + esc(f.Echeance) + '"></div></div>') +
      '</fieldset>') +

      si('Thematiques', '<fieldset class="fr-fieldset" id="p-themes"><legend class="fr-fieldset__legend fr-h5">Thématiques</legend>' +
      THEMATIQUES.map(function (t, i) {
        return '<div class="fr-fieldset__element fr-fieldset__element--inline"><div class="fr-checkbox-group fr-checkbox-group--sm">' +
          '<input type="checkbox" id="t-' + i + '" data-theme="' + esc(t) + '"' + (f.Thematiques.indexOf(t) !== -1 ? ' checked' : '') + '>' +
          '<label class="fr-label" for="t-' + i + '">' + esc(t) + '</label></div></div>';
      }).join('') + '</fieldset>') +

      (court ? '<div class="fr-alert fr-alert--info fr-alert--sm fr-mb-3w"><p>Le reste de la fiche (équipe, calendrier, mission, thématiques) se complète après, à votre rythme. ' +
        'Le projet est visible par toutes les personnes qui ont accès à cet espace. Pour le restreindre dès maintenant, <button type="button" class="fr-link" data-action="fiche-complete">remplissez toute la fiche</button>.</p></div>' :
      '<fieldset class="fr-fieldset"><legend class="fr-fieldset__legend fr-h5">Visibilité</legend>' +
      ['Ouvert'].concat(visibiliteFicheSeule() ? ['Fiche seule'] : []).concat(['Restreint']).map(function (v) {
        var aide = v === 'Ouvert' ? "Tout est visible par les personnes qui ont accès à l'espace : fiche, plan d'action, journal, documents."
          : v === 'Fiche seule' ? "La fiche est visible par tous ; le plan d'action, les volets, le journal et les documents sont réservés aux porteurs, à l'équipe, à la personne qui a confié la mission et aux administrateurs."
          : "Tout le projet est visible seulement par les porteurs, l'équipe, la personne qui a confié la mission et les administrateurs.";
        var iv = 'v-' + v.replace(/\s/g, '-');
        return '<div class="fr-fieldset__element"><div class="fr-radio-group"><input type="radio" id="' + iv + '" name="p-visibilite" value="' + v + '" data-champ-form="Visibilite"' +
          (f.Visibilite === v ? ' checked' : '') + '><label class="fr-label" for="' + iv + '">' + v + '<span class="fr-hint-text">' + aide + '</span></label></div></div>';
      }).join('') + '</fieldset>') +

      '<ul class="fr-btns-group fr-btns-group--inline-md">' +
      '<li><button class="fr-btn" type="submit">' + (id ? 'Enregistrer les modifications' : 'Déclarer le projet') + '</button></li>' +
      (court ? '<li><button class="fr-btn fr-btn--secondary" type="submit" value="completer">Déclarer et compléter la fiche</button></li>' : '') +
      '<li><a class="fr-btn ' + (court ? 'fr-btn--tertiary' : 'fr-btn--secondary') + '" href="' + retour + '" data-action="annuler-form">Annuler</a></li></ul>' +
      '</form>';
    return html;
  }

  function enregistrerProjet(id, completer) {
    var f = etat.form;
    var champ = function (i) { return document.getElementById(i); };
    var manques = [];
    if (!String(f.Titre).trim()) manques.push([champ('p-titre'), 'Donnez un titre au projet.']);
    if (!num(f.Structure_porteuse)) manques.push([champ('p-structure'), 'Choisissez la structure porteuse.']);
    if (!f.Porteurs.length) manques.push([champ('p-porteurs'), 'Ajoutez au moins un porteur.']);
    champsPerso().forEach(function (c) { if (c.requis && !String(f[c.id] === undefined || f[c.id] === null ? '' : f[c.id]).trim()) manques.push([champ('pp-' + c.id), 'Renseignez « ' + c.label + ' ».']); });
    if (window.ErgoLab.erreurs(manques)) return;
    var champs = {
      Titre: String(f.Titre).trim(), Resume: f.Resume, Structure_porteuse: num(f.Structure_porteuse),
      Porteurs: versListe(f.Porteurs), Equipe: versListe(f.Equipe), Structures_associees: versListe(f.Structures_associees),
      Phase: f.Phase, Etat: f.Etat, Origine: f.Origine, Commanditaire: num(f.Commanditaire),
      Mission: f.Mission, Objectifs: f.Objectifs, Thematiques: versListe(f.Thematiques),
      Date_debut: saisieVersDate(f.Date_debut), Echeance: saisieVersDate(f.Echeance), Visibilite: f.Visibilite
    };
    // Un champ masqué n'est pas envoyé ; un champ perso est converti selon son type.
    CHAMPS_MASQUABLES.forEach(function (c) { if (masque(c[0])) delete champs[c[0]]; });
    champsPerso().forEach(function (c) {
      var v = f[c.id];
      champs[c.id] = c.type === 'date' ? saisieVersDate(v) : c.type === 'nombre' ? (String(v).trim() === '' ? null : Number(v)) : (v === undefined ? '' : String(v));
    });
    // Une colonne supprimée à la main dans Grist ne doit pas bloquer l'enregistrement.
    seulementColonnes('Projets', champs);
    var action = id ? ['UpdateRecord', 'Projets', id, champs] : ['AddRecord', 'Projets', null, champs];
    executer([action], id ? 'Fiche enregistrée.' : 'Projet déclaré.', function (res) {
      var nouvelId = id || (res && res.retValues && res.retValues[0]);
      marquerVu(nouvelId);
      etat.form = null; etat.formCle = null; etat.formComplet = false; etat.onglet = 'presentation';
      location.hash = nouvelId ? '#/projet/' + nouvelId + (completer ? '/modifier' : '') : '#/';
    });
  }

  // ---------------------------------------------------------------------------
  // Événements
  // ---------------------------------------------------------------------------

  // Les réglages et les rôles sont dans la coque à onglets, hors de #sp-app, et en page d'usage l'outil sort de la coque : on écoute le document entier.
  var ecoute = document;
  ecoute.addEventListener('click', function (e) {
    var inst = e.target.closest('[data-installer]');
    if (inst) { inst.disabled = true; installer(inst.getAttribute('data-installer') === 'exemple'); return; }
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'aller-section') { var cible = document.getElementById(el.getAttribute('data-cible')); if (cible) { cible.setAttribute('tabindex', '-1'); cible.scrollIntoView({ block: 'start' }); cible.focus({ preventScroll: true }); } return; }
    if (a === 'onglet') { etat.onglet = el.getAttribute('data-cible'); etat.alerte = null; etat.suppression = null; rendre(); return; }
    if (a === 'aller-onglet') { etat.onglet = el.getAttribute('data-cible'); etat.alerte = null; etat.suppression = null; rendre(); window.scrollTo(0, 0); return; }
    if (a === 'ajouter-champ-perso') { ajouterChampPerso(); return; }
    if (a === 'utiliser-colonne' && brouillonReglages) {
      var sel = document.getElementById('nc-existante');
      var choisie = sel && colonnesExistantes(brouillonReglages).filter(function (c) { return c.id === sel.value; })[0];
      if (choisie) {
        brouillonReglages.champsPerso = (brouillonReglages.champsPerso || []).concat([{ id: choisie.id, label: choisie.label, type: choisie.type, aide: '', requis: false, carte: false, choix: choisie.choix }]);
        if (configLab) { rafraichirReglages(); configLab.modifie(true); configLab.message('info', 'Colonne « ' + choisie.label + ' » ajoutée à la fiche. Enregistrez les réglages.'); }
      }
      return;
    }
    if (a === 'activer-rdv') {
      el.disabled = true;
      activerRdv().then(function () {
        if (configLab) { rafraichirReglages(); configLab.message('success', 'Onglet Rendez-vous activé.'); }
        rendre();
      }).catch(function (err) { el.disabled = false; if (configLab) configLab.message('error', messageErreur(err)); });
      return;
    }
    if (a === 'retirer-champ-perso' && brouillonReglages) {
      var rid = el.getAttribute('data-id');
      brouillonReglages.champsPerso = (brouillonReglages.champsPerso || []).filter(function (c) { return c.id !== rid; });
      if (configLab) { rafraichirReglages(); configLab.modifie(true); configLab.message('info', 'Champ retiré des réglages. Sa colonne et ses données restent dans Grist.'); }
      return;
    }
    if (a === 'enregistrer-reglages') { enregistrerReglages(); return; }
    if (a === 'annuler-reglages') { brouillonReglages = null; etat.alerte = null; rendre(); return; }
    if (a === 'fiche-complete') { etat.formComplet = true; rendre(); return; }
    if (a === 'dupliquer') { dupliquerProjet(num(el.getAttribute('data-id'))); return; }
    if (a === 'nouveau') { etat.form = null; etat.formCle = null; etat.formComplet = false; etat.alerte = null; aller('#/nouveau'); }
    else if (a === 'annuler-form') { etat.form = null; etat.formCle = null; etat.alerte = null; }
    else if (a === 'retirer') {
      var champ = el.getAttribute('data-champ');
      var vid = num(el.getAttribute('data-id'));
      etat.form[champ] = etat.form[champ].filter(function (x) { return x !== vid; });
      rendre();
    }
    else if (a === 'demander-suppression') {
      etat.suppression = el.getAttribute('data-table') + ':' + el.getAttribute('data-id'); rendre();
    }
    else if (a === 'annuler-suppression') { etat.suppression = null; rendre(); }
    else if (a === 'supprimer') {
      etat.suppression = null;
      var tSup = el.getAttribute('data-table'), idSup = num(el.getAttribute('data-id'));
      if (etat.editionAction === idSup) etat.editionAction = null;
      if (tSup === 'Reunions') { actionsSuppressionRdv(idSup).then(function (acts) { executer(acts, 'Rendez-vous supprimé.'); }); return; }
      if (tSup === 'Volets') { executer(actionsSuppressionVolet(idSup), 'Volet supprimé. Ses actions restent dans le projet, hors volet.'); return; }
      executer(tSup === 'Actions' ? actionsSuppressionAction(idSup) : [['RemoveRecord', tSup, idSup]], 'Élément supprimé.');
    }
    else if (a === 'editer-action') {
      var idEd = num(el.getAttribute('data-id'));
      etat.editionAction = etat.editionAction === idEd ? null : idEd;
      delete etat.brouillons['edit-' + idEd];
      etat.alerte = null; rendre();
      var champEd = document.getElementById('ed-int-' + idEd);
      if (champEd) champEd.focus();
    }
    else if (a === 'annuler-edition') { etat.editionAction = null; rendre(); }
    else if (a === 'editer-rdv') {
      var idR = num(el.getAttribute('data-id'));
      etat.editionRdv = etat.editionRdv === idR ? null : idR;
      delete etat.brouillons['edit-rdv-' + idR];
      etat.alerte = null; rendre();
    }
    else if (a === 'annuler-edition-rdv') { etat.editionRdv = null; rendre(); }
    else if (a === 'sous-action') {
      var bs = brouillon('action-' + num(el.getAttribute('data-projet')));
      bs.Parent = num(el.getAttribute('data-id')); bs.Type = 'Action';
      etat.modePlan = 'liste'; etat.alerte = null; rendre();
      var champSa = document.getElementById('a-intitule');
      if (champSa) { champSa.scrollIntoView({ block: 'center' }); champSa.focus(); }
    }
    else if (a === 'nouveau-volet') { etat.editionVolet = { projet: num(el.getAttribute('data-projet')), id: null }; etat.alerte = null; rendre(); var nv = document.querySelector('[data-form="volet"] input'); if (nv) nv.focus(); }
    else if (a === 'editer-volet') { etat.editionVolet = { projet: num(el.getAttribute('data-projet')), id: num(el.getAttribute('data-id')) }; etat.alerte = null; rendre(); var ev = document.querySelector('[data-form="volet"] input'); if (ev) ev.focus(); }
    else if (a === 'annuler-volet') { if (etat.editionVolet) delete etat.brouillons['volet-' + (etat.editionVolet.id || 'n' + etat.editionVolet.projet)]; etat.editionVolet = null; rendre(); }
    else if (a === 'filtrer-volet') { etat.filtreVolet[num(el.getAttribute('data-projet'))] = el.getAttribute('data-id'); rendre(); var fl = document.getElementById('f-volet-' + el.getAttribute('data-projet')); if (fl) fl.focus(); }
    else if (a === 'editer-bilan') { etat.editionBilan = num(el.getAttribute('data-id')); delete etat.brouillons['bilan-' + etat.editionBilan]; etat.alerte = null; rendre(); var zb = document.getElementById('bi-Bilan'); if (zb) zb.focus(); }
    else if (a === 'annuler-bilan') { etat.editionBilan = null; rendre(); var bb = document.querySelector('[data-action="editer-bilan"]'); if (bb) bb.focus(); }
    else if (a === 'nouvel-indicateur' || a === 'editer-indicateur') { etat.editionIndicateur = { projet: num(el.getAttribute('data-projet')), id: num(el.getAttribute('data-id')) || null }; delete etat.brouillons['indicateur-' + (etat.editionIndicateur.id || 'n' + etat.editionIndicateur.projet)]; etat.alerte = null; rendre(); var zi = document.getElementById(etat.editionIndicateur.id ? 'in-Valeur' : 'in-Nom'); if (zi) zi.focus(); }
    else if (a === 'annuler-indicateur') { etat.editionIndicateur = null; rendre(); var bi = document.getElementById('sp-ind-titre'); if (bi) { bi.setAttribute('tabindex', '-1'); bi.focus(); } }
    else if (a === 'mettre-a-jour') { mettreAJour(); }
    else if (a === 'completer-document') { el.disabled = true; installer(false); }
    else if (a === 'retro') { var idr = num(el.getAttribute('data-id')); etat.retro = etat.retro === idr ? null : idr; etat.alerte = null; rendre(); var pr = document.querySelector('.sp-retro'); if (pr) pr.scrollIntoView({ block: 'nearest' }); }
    else if (a === 'fermer-retro') { etat.retro = null; rendre(); }
    else if (a === 'appliquer-retro') { appliquerRetro(); }
    else if (a === 'enregistrer-roles') { enregistrerRoles(); }
    else if (a === 'deplacer') {
      deplacer(el.getAttribute('data-table'), num(el.getAttribute('data-id')), el.getAttribute('data-champ'), el.getAttribute('data-valeur'));
    }
    else if (a === 'ouvrir-ajout') {
      etat.ajout = { champ: el.getAttribute('data-champ'), Nom: '', Email: '', Structure: '', proche: null, memeEmail: null, emailAuto: true };
      etat.alerte = null; rendre();
      var champNom = document.getElementById('aj-nom-' + etat.ajout.champ);
      if (champNom) champNom.focus();
    }
    else if (a === 'fermer-ajout') { etat.ajout = null; rendre(); }
    else if (a === 'creer-personne') { creerPersonne(el.getAttribute('data-champ')); }
    else if (a === 'choisir-proche') {
      var ch = el.getAttribute('data-champ');
      var pid = num(el.getAttribute('data-id'));
      if (etat.form && etat.form[ch].indexOf(pid) === -1) etat.form[ch].push(pid);
      etat.ajout = null; rendre();
    }
    else if (a === 'vu-attributions') {
      var vus = projetsVus().concat(mesProjets().map(function (p) { return p.id; }));
      etat.vus = vus.filter(function (v, i) { return vus.indexOf(v) === i; });
      try { localStorage.setItem(cleVus(), JSON.stringify(etat.vus)); } catch (err) { /* stockage indisponible */ }
      rendre();
    }
    else if (a === 'calendrier-phases') {
      var cph = el.getAttribute('data-cle');
      if (etat.pilotage.ouverts[cph]) delete etat.pilotage.ouverts[cph]; else etat.pilotage.ouverts[cph] = true;
      rendre();
      var bph = app.querySelector('[data-action="calendrier-phases"][data-cle="' + cph + '"]'); if (bph) bph.focus();
    }
    else if (a === 'pas-moi') { etat.pasMoi = num(el.getAttribute('data-id')); rendre(); }
    else if (a === 'annuler-pas-moi') { etat.pasMoi = null; rendre(); }
    else if (a === 'confirmer-pas-moi') { pasMoi(num(el.getAttribute('data-id'))); }
    else if (a === 'filtrer-structure') {
      etat.pilotage.structure = el.getAttribute('data-id'); rendre(); window.scrollTo(0, 0);
    }
  });

  // Tables et champs qu'un déplacement de carte a le droit de modifier.
  var DEPLACEMENTS = { 'Actions': ['Etat'], 'Projets': ['Phase', 'Etat'] };

  function deplacer(table, id, champ, valeur) {
    if (!DEPLACEMENTS[table] || DEPLACEMENTS[table].indexOf(champ) < 0 || !id) return;
    var ligne = idx[table] && idx[table][id];
    if (!ligne || ligne[champ] === valeur) return;
    var champs = {};
    champs[champ] = valeur;
    executer([['UpdateRecord', table, id, champs]], (champ === 'Phase' ? 'Phase' : 'État') + ' mis à jour : ' + valeur + '.');
  }

  // Glisser-déposer des cartes de kanban
  // Réglages : champs simples et couleurs des étiquettes.
  ecoute.addEventListener('input', function (e) {
    var t = e.target;
    if (!brouillonReglages) return;
    if (t.hasAttribute('data-reglage')) {
      var k = t.getAttribute('data-reglage');
      brouillonReglages[k] = t.type === 'number' ? Number(t.value) : t.value;
    }
  });
  ecoute.addEventListener('input', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-nouveau') && t.type !== 'checkbox' && t.tagName !== 'SELECT') nouveauChamp[t.getAttribute('data-nouveau')] = t.value;
  });
  ecoute.addEventListener('change', function (e) {
    var t = e.target;
    if (!brouillonReglages) return;
    if (t.hasAttribute('data-nouveau')) { nouveauChamp[t.getAttribute('data-nouveau')] = t.type === 'checkbox' ? t.checked : t.value; return; }
    if (t.getAttribute('data-bento')) {
      var k = t.getAttribute('data-bento'), idb = t.getAttribute('data-id');
      if (k === 'actif') {
        brouillonReglages.bento = t.checked ? BENTO_DEFAUT.map(function (d) { return { id: d[0], taille: d[1], visible: true }; }) : [];
      } else {
        var lb = bentoComplet(brouillonReglages.bento), x = lb.filter(function (y) { return y.id === idb; })[0];
        if (x) { if (k === 'visible') x.visible = t.checked; else x.taille = t.value; }
        brouillonReglages.bento = lb;
      }
      if (configLab) { rafraichirReglages(); configLab.modifie(true); }
      return;
    }
    if (t.hasAttribute('data-carte-natif')) {
      var cn = t.getAttribute('data-carte-natif');
      var lc = (brouillonReglages.carteChamps || []).filter(function (x) { return x !== cn; });
      if (t.checked) lc.push(cn);
      brouillonReglages.carteChamps = lc;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-reglage-demo')) {
      if (t.checked) brouillonReglages.demonstration = true; else delete brouillonReglages.demonstration;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-reglage-demo-profil')) {
      if (t.value) brouillonReglages.profilDemonstration = num(t.value); else delete brouillonReglages.profilDemonstration;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-reglage-usage')) {
      brouillonReglages.usage = t.value === 'catalogue' ? 'catalogue' : undefined;
      if (brouillonReglages.usage === undefined) delete brouillonReglages.usage;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-filtre-banque')) {
      var cf = t.getAttribute('data-filtre-banque');
      var lf = (Array.isArray(brouillonReglages.filtres) ? brouillonReglages.filtres : FILTRES_DEFAUT).filter(function (x) { return x !== cf; });
      if (t.checked) lf.push(cf);
      brouillonReglages.filtres = lf;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-champ-masque')) {
      var cm = t.getAttribute('data-champ-masque');
      var l = (brouillonReglages.champsMasques || []).filter(function (x) { return x !== cm; });
      if (!t.checked) l.push(cm);
      brouillonReglages.champsMasques = l;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (t.hasAttribute('data-perso')) {
      var cp = (brouillonReglages.champsPerso || []).filter(function (x) { return x.id === t.getAttribute('data-perso'); })[0];
      if (cp) cp[t.getAttribute('data-drapeau')] = t.checked;
      if (configLab) configLab.modifie(true);
      return;
    }
    if (!t.hasAttribute('data-reglage-couleur')) return;
    var g = t.getAttribute('data-reglage-couleur');
    brouillonReglages.couleurs[g] = brouillonReglages.couleurs[g] || {};
    brouillonReglages.couleurs[g][t.getAttribute('data-valeur')] = t.value;
    if (configLab) { rafraichirReglages(); configLab.modifie(true); }
  });
  ecoute.addEventListener('click', function (e) {
    var d = e.target.closest('[data-bento-deplacer]');
    if (!d || !brouillonReglages || d.disabled) return;
    var lb = bentoComplet(brouillonReglages.bento), i = lb.map(function (y) { return y.id; }).indexOf(d.getAttribute('data-id')), j = i + Number(d.getAttribute('data-bento-deplacer'));
    if (i < 0 || j < 0 || j >= lb.length) return;
    var tmp = lb[i]; lb[i] = lb[j]; lb[j] = tmp;
    brouillonReglages.bento = lb;
    if (configLab) { rafraichirReglages(); configLab.modifie(true); }
  });
  ecoute.addEventListener('click', function (e) {
    var b = e.target.closest('[data-reglage-couleur-defaut]');
    if (!b || !brouillonReglages) return;
    var g = b.getAttribute('data-reglage-couleur-defaut');
    if (brouillonReglages.couleurs[g]) delete brouillonReglages.couleurs[g][b.getAttribute('data-valeur')];
    if (configLab) { rafraichirReglages(); configLab.modifie(true); }
  });

  app.addEventListener('dragstart', function (e) {
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (!el) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', el.getAttribute('data-drag'));
    el.classList.add('sp-ticket--glisse');
  });
  app.addEventListener('dragend', function (e) {
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (el) el.classList.remove('sp-ticket--glisse');
    Array.prototype.forEach.call(app.querySelectorAll('.sp-colonne--survol'), function (c) { c.classList.remove('sp-colonne--survol'); });
  });
  app.addEventListener('dragover', function (e) {
    var col = e.target.closest && e.target.closest('[data-drop-table]');
    if (!col) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    col.classList.add('sp-colonne--survol');
  });
  app.addEventListener('dragleave', function (e) {
    var col = e.target.closest && e.target.closest('[data-drop-table]');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('sp-colonne--survol');
  });
  app.addEventListener('drop', function (e) {
    var col = e.target.closest && e.target.closest('[data-drop-table]');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('sp-colonne--survol');
    var source = String(e.dataTransfer.getData('text/plain') || '').split(':');
    if (source[0] !== col.getAttribute('data-drop-table')) return;
    deplacer(source[0], num(source[1]), col.getAttribute('data-drop-champ'), col.getAttribute('data-drop-valeur'));
  });

  ecoute.addEventListener('input', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-filtre') && el.type === 'search') {
      etat.filtres.q = el.value;
      var pos = el.selectionStart;
      rendre();
      var nouveau = document.getElementById('f-q');
      if (nouveau) { nouveau.focus(); try { nouveau.setSelectionRange(pos, pos); } catch (err) { /* ignore */ } }
      return;
    }
    if (el.hasAttribute('data-champ-form') && etat.form && el.type !== 'radio') {
      etat.form[el.getAttribute('data-champ-form')] = el.value;
    }
    if (el.hasAttribute('data-brouillon')) {
      brouillon(el.getAttribute('data-brouillon'))[el.getAttribute('data-champ')] = el.value;
    }
    if (el.hasAttribute('data-ajout') && etat.ajout) {
      var cleA = el.getAttribute('data-ajout');
      etat.ajout[cleA] = el.value;
      if (cleA === 'Nom') {
        etat.ajout.proche = null;
        if (etat.ajout.emailAuto) {
          etat.ajout.Email = emailSuggere(el.value);
          var champEmail = document.getElementById('aj-email-' + etat.ajout.champ);
          if (champEmail) champEmail.value = etat.ajout.Email;
        }
      }
      if (cleA === 'Email') { etat.ajout.emailAuto = false; etat.ajout.memeEmail = null; }
    }
    if (el.hasAttribute('data-profil') && etat.profilForm) etat.profilForm[el.getAttribute('data-profil')] = el.value;
  });

  ecoute.addEventListener('change', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-filtre') && el.type !== 'search') {
      var cle = el.getAttribute('data-filtre');
      etat.filtres[cle] = el.type === 'checkbox' ? el.checked : el.value;
      rendre();
    } else if (el.hasAttribute('data-pilotage')) {
      var cleP = el.getAttribute('data-pilotage');
      etat.pilotage[cleP] = el.type === 'checkbox' ? el.checked : el.value;
      rendre();
    } else if (el.hasAttribute('data-filtre-volet')) {
      etat.filtreVolet[num(el.getAttribute('data-filtre-volet'))] = el.value; rendre();
    } else if (el.hasAttribute('data-volet-personne')) {
      var bv = brouillon(el.getAttribute('data-volet-personne')), chv = el.getAttribute('data-champ'), idv = num(el.value);
      bv[chv] = (bv[chv] || []).filter(function (x) { return x !== idv; });
      if (el.checked) bv[chv].push(idv);
    } else if (el.hasAttribute('data-volet-reserve')) {
      brouillon(el.getAttribute('data-volet-reserve')).Ecriture_reservee = el.checked;
    } else if (el.hasAttribute('data-mode')) {
      if (el.getAttribute('data-mode') === 'kanban-projets') { etat.pilotage.kanban = el.value === 'Etat' ? 'Etat' : 'Phase'; rendre(); }
      else { etat.modePlan = el.value; etat.suppression = null; rendre(); }
    } else if (el.hasAttribute('data-ajout-multiple') && el.value) {
      etat.form[el.getAttribute('data-ajout-multiple')].push(num(el.value));
      rendre();
    } else if (el.hasAttribute('data-theme') && etat.form) {
      var t = el.getAttribute('data-theme');
      etat.form.Thematiques = etat.form.Thematiques.filter(function (x) { return x !== t; });
      if (el.checked) etat.form.Thematiques.push(t);
    } else if (el.hasAttribute('data-champ-form') && etat.form) {
      etat.form[el.getAttribute('data-champ-form')] = el.value;
    } else if (el.hasAttribute('data-brouillon-case')) {
      brouillon(el.getAttribute('data-brouillon-case'))[el.getAttribute('data-champ')] = el.checked;
    } else if (el.hasAttribute('data-brouillon')) {
      brouillon(el.getAttribute('data-brouillon'))[el.getAttribute('data-champ')] = el.value;
      if (el.hasAttribute('data-rafraichir')) rendre();
    } else if (el.hasAttribute('data-decaler')) {
      brouillon(el.getAttribute('data-decaler')).Decaler = el.checked;
    } else if (el.hasAttribute('data-dep')) {
      var bd = brouillon(el.getAttribute('data-dep'));
      var vd = num(el.value);
      bd.Depend_de = (bd.Depend_de || []).filter(function (x) { return x !== vd; });
      if (el.checked) bd.Depend_de.push(vd);
    } else if (el.hasAttribute('data-role')) {
      rolesBrouillon[num(el.getAttribute('data-role'))] = el.checked ? 'Administration' : 'Membre';
    } else if (el.hasAttribute('data-ajout') && etat.ajout) {
      etat.ajout[el.getAttribute('data-ajout')] = el.value;
    } else if (el.hasAttribute('data-profil') && etat.profilForm) {
      etat.profilForm[el.getAttribute('data-profil')] = el.value;
    } else if (el.hasAttribute('data-etat-action')) {
      executer([['UpdateRecord', 'Actions', num(el.getAttribute('data-etat-action')), { Etat: el.value }]]);
    }
  });

  app.addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.target;
    var type = form.getAttribute('data-form');
    var pid = num(form.getAttribute('data-projet'));
    if (type === 'projet') { enregistrerProjet(pid || null, !!(e.submitter && e.submitter.value === 'completer')); return; }
    if (type === 'mon-profil') { enregistrerMonProfil(); return; }
    if (type === 'edit-action') { enregistrerAction(num(form.getAttribute('data-id'))); return; }
    if (type === 'volet') { enregistrerVolet(num(form.getAttribute('data-id')), pid); return; }
    if (type === 'bilan') {
      var bb = brouillon('bilan-' + pid), cb = {};
      ['Bilan'].concat(QUESTIONS_BILAN.map(function (q) { return q[0]; })).forEach(function (c) { cb[c] = String(bb[c] || '').trim(); });
      cb.Bilan_catalogue = !!bb.Bilan_catalogue;
      executer([['UpdateRecord', 'Projets', pid, seulementColonnes('Projets', cb)]], 'Bilan enregistré.', function () { etat.editionBilan = null; delete etat.brouillons['bilan-' + pid]; });
      return;
    }
    if (type === 'indicateur') {
      var idI = num(form.getAttribute('data-id')), cleI = 'indicateur-' + (idI || 'n' + pid), bi = brouillon(cleI), mq = [];
      if (!String(bi.Nom || '').trim()) mq.push([document.getElementById('in-Nom'), 'Dites ce qui est mesuré.']);
      [['Depart', 'Donnez un nombre pour le point de départ.'], ['Cible', 'Donnez un nombre pour la cible.'], ['Valeur', 'Donnez un nombre pour la valeur du jour.']].forEach(function (c) { if (nombreLu(bi[c[0]]) === null) mq.push([document.getElementById('in-' + c[0]), c[1]]); });
      if (!mq.length && nombreLu(bi.Depart) === nombreLu(bi.Cible)) mq.push([document.getElementById('in-Cible'), 'La cible doit être différente du point de départ.']);
      if (window.ErgoLab.erreurs(mq)) return;
      var ci = { Nom: String(bi.Nom).trim(), Unite: String(bi.Unite || '').trim(), Depart: nombreLu(bi.Depart), Cible: nombreLu(bi.Cible), Valeur: nombreLu(bi.Valeur), Releve_le: Math.floor(aujourdhuiSec() / 86400) * 86400 };
      if (!idI) ci.Projet = pid;
      executer([idI ? ['UpdateRecord', 'Indicateurs', idI, ci] : ['AddRecord', 'Indicateurs', null, ci]], idI ? 'Indicateur mis à jour.' : 'Indicateur ajouté.', function () { etat.editionIndicateur = null; delete etat.brouillons[cleI]; });
      return;
    }
    if (type === 'edit-rdv') { enregistrerRdv(num(form.getAttribute('data-id')), pid); return; }

    var cle = type + '-' + pid;
    var b = brouillon(cle);
    var champs;
    if (type === 'action') {
      if (!String(b.Intitule || '').trim()) return;
      var jalonAjout = b.Type === 'Jalon';
      // Volet : celui choisi, sinon celui de l'action principale, sinon le volet affiché.
      var fvA = etat.filtreVolet[pid], par = idx.Actions[num(b.Parent)];
      var volA = num(b.Volet) || (par ? num(par.Volet) : 0) || (fvA && fvA !== 'aucun' && b.Volet === undefined ? num(fvA) : 0);
      champs = seulementColonnes('Actions', { Projet: pid, Intitule: String(b.Intitule).trim(), Type: b.Type || 'Action', Parent: num(b.Parent), Volet: volA,
        Responsable: num(b.Responsable), Debut: jalonAjout ? null : saisieVersDate(b.Debut), Fin: saisieVersDate(b.Fin), Etat: ETATS_ACTION[0] });
      executer([['AddRecord', 'Actions', null, champs]], jalonAjout ? 'Jalon ajouté.' : (num(b.Parent) ? 'Sous-action ajoutée.' : 'Action ajoutée.'), function () {
        var garder = { Parent: b.Parent, Responsable: b.Responsable, Volet: b.Volet };
        etat.brouillons[cle] = num(b.Parent) ? garder : {};
      });
    } else if (type === 'journal') {
      if (!String(b.Message || '').trim()) return;
      champs = { Projet: pid, Type: b.Type || 'Avancement', Message: String(b.Message).trim() };
      executer([['AddRecord', 'Journal', null, champs]], 'Message publié.', function () { delete etat.brouillons[cle]; });
    } else if (type === 'rdv') {
      if (!String(b.Titre || '').trim() || !saisieVersDate(b.Date)) {
        etat.alerte = { type: 'error', texte: 'Indiquez l\'objet et la date du rendez-vous.' };
        rendre();
        return;
      }
      champs = Object.assign({ Projet: pid }, champsRdv(b));
      executer([['AddRecord', 'Reunions', null, champs]], 'Rendez-vous ajouté.', function () { delete etat.brouillons[cle]; });
    } else if (type === 'document') {
      if (!String(b.Titre || '').trim() || !lienSur(b.Lien)) {
        window.ErgoLab.erreurs([String(b.Titre || '').trim() ? null : [document.getElementById('d-titre'), 'Donnez un titre au document.'], lienSur(b.Lien) ? null : [document.getElementById('d-lien'), 'Saisissez une adresse web complète, qui commence par https://.']].filter(Boolean));
        return;
      }
      champs = { Projet: pid, Titre: String(b.Titre).trim(), Type: b.Type || '', Lien: String(b.Lien).trim() };
      executer([['AddRecord', 'Documents', null, champs]], 'Document ajouté.', function () { delete etat.brouillons[cle]; });
    }
  });

  var ficheCourante = null;
  window.addEventListener('hashchange', function () {
    if (etat.garderAlerte) etat.garderAlerte = false; else etat.alerte = null;
    etat.suppression = null; etat.ajout = null; etat.doublon = null; etat.pasMoi = null; etat.editionAction = null; etat.editionRdv = null; etat.retro = null; etat.editionVolet = null; etat.editionBilan = null; etat.editionIndicateur = null;
    var r = route();
    if (r.vue !== 'profil') etat.profilForm = null;
    if (r.vue !== 'form') etat.formComplet = false;
    if (r.vue === 'fiche' && r.id !== ficheCourante) { etat.onglet = 'presentation'; ficheCourante = r.id; }
    if (configLab) configLab.onglet(r.vue === 'reglages' ? 'reglages' : 'vue');
    rendre();
    window.scrollTo(0, 0);
  });

  // ---------------------------------------------------------------------------
  // Thème clair / sombre
  // ---------------------------------------------------------------------------

  // Commun à tous les widgets (commun/theme.js) ; le choix est dans le pied de page.
  function appliquerTheme() { window.ThemeLab.appliquer(); }

  // ---------------------------------------------------------------------------
  // Démarrage
  // ---------------------------------------------------------------------------

  appliquerTheme();

  function erreurChargement(err) {
    app.innerHTML = '<div class="fr-alert fr-alert--error"><h2 class="fr-alert__title">Chargement impossible</h2>' +
      '<p>Vérifiez que le widget a l\'accès « Accès complet au document ». Détail : ' + esc((err && err.message) || err) + '</p></div>';
  }

  if (DEMO) {
    document.getElementById('sp-demo').hidden = false;
    charger().then(assurerCompte).then(rendre).catch(erreurChargement);
  } else {
    grist.ready({ requiredAccess: 'full', allowSelectBy: false });
    var attente = null;
    // Grist prévient quand la table liée change : on recharge tout, sans perdre la saisie en cours.
    grist.onRecords(function () {
      clearTimeout(attente);
      attente = setTimeout(function () {
        charger().then(function () { return aTable('Projets') && !PUBLIC ? assurerCompte() : null; }).then(function () {
          appliquerTheme();
          if (!aTable('Projets')) { rendre(); return; }
          // Première visite sans profil : il est créé à partir de l'adresse du compte (prénom.nom@…).
          if (!etat.accueilVu && profilManquant()) { etat.accueilVu = true; creerProfilAuto(); return; }
          etat.accueilVu = true;
          rendre();
        }).catch(erreurChargement);
      }, 150);
    });
  }
})();
