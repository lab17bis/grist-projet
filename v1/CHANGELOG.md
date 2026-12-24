# Journal des modifications

## 2026-12-24

- **Correction importante, règles d'accès** : installé dans un document où grist-annuaire avait déjà posé ses règles, l'outil créait ses tables sans leurs règles, et un projet « Restreint » restait visible de toutes les personnes invitées. Les règles sont maintenant posées dans tous les cas, sans toucher à celles de l'annuaire. Un document déjà concerné affiche un message à ses propriétaires, qui le corrigent d'un clic.
- Une table `Indicateurs` que vous avez créée pour autre chose n'est jamais modifiée.
- Prêt pour une future version : quand le dépôt en annonce une, les propriétaires du document peuvent changer de version depuis l'éditeur, sans rien recopier. Rien ne s'affiche pour l'instant.
- Bilan d'un projet : ce qui a marché, ce qui a été difficile, à refaire autrement, réutilisable. Une case décide s'il est montré dans le catalogue.
- Indicateurs d'un projet : départ, cible, valeur et date du relevé.
- Table `Indicateurs` et colonnes de bilan facultatives : proposées aux propriétaires, jamais réclamées.
- Bandeau de chiffres harmonisé dans tous les widgets : même présentation, mêmes repères au téléphone et en thème sombre.

## 2026-12-23

- Les personnes qui ne sont pas propriétaires ne voient plus d'avertissement à tort (document à mettre à jour, colonnes manquantes, règles à installer) : Grist leur masque ces informations, le widget ne peut pas conclure.
- Tableau plus large que l'écran : il défile aussi au clavier dans Safari.
- Déclaration courte : titre, présentation, structure, porteurs et champs personnalisés obligatoires. La fiche complète reste à un clic, sans perdre la saisie.
- Dupliquer un projet : plan d'action, volets et dépendances, dates décalées, états remis à zéro.
- Vue d'ensemble : actions par responsable, visibles par défaut des seules personnes qui administrent (réglage).
- Jalons dépassés affichés à part.
- Fiche imprimée sur une page.
- Téléphone : « Mon travail » ne déborde plus en largeur.
- Un champ obligatoire vide ou mal rempli est signalé sous le champ, et le curseur s'y place.
- Clavier et lecteurs d'écran : à chaque changement d'écran, le titre reçoit le focus ; il est repris dans le titre de l'onglet du navigateur. Seuls les messages courts sont annoncés, pas la page entière.
- Thème clair, sombre ou automatique : un seul choix dans le pied de page, commun à tous les widgets.
- Bouton « Exporter », le même dans tous les widgets : tableau (CSV), image, impression ou PDF, copie. Les fichiers sont fabriqués dans le navigateur, avec les filtres en cours.
- Pied de page : liens obligatoires (mentions légales, données personnelles, cookies) et déclaration d'accessibilité à renseigner dans « En-tête et pied » ; la déclaration suit le modèle officiel et s'affiche depuis la mention du pied de page. L'onglet Publication signale ce qui manque pour une page publique.
- Volets dépliants : présentation de l'accordéon du DSFR.
- Navigation principale et onglets du DSFR, sur une seule ligne, y compris sur téléphone ; les onglets s'utilisent avec les flèches du clavier et commencent sur la même ligne gauche que le titre.
- Éditeur : la barre et ses rubriques suivent le DSFR (navigation principale, puis onglets posés sur le panneau) ; « Enregistrer » est centré dans sa ligne ; sur un écran étroit, la navigation passe dessous et défile.
- Téléphone : les sections d'une fiche défilent sur place, sans élargir la page.
- Réglages : la pastille montre la couleur de fond réelle de l'étiquette.
- Champs d'une même rangée alignés, quelle que soit la longueur des libellés et des aides.

## 2026-12-22 (corrections issues de l'audit)
- Textes : les formulations avec parenthèses (« désigné(e) ») sont remplacées par des tournures neutres.
- Réglages : fermer ou recharger la page avec des réglages non enregistrés demande une confirmation. (Changer de page dans Grist retire le widget sans prévenir : aucun widget ne peut l'empêcher.)
- Accessibilité des réglages : la rubrique ouverte est annoncée comme titre et comme zone principale de la page.
- Téléphone : les sous-rubriques des réglages s'affichent sous les onglets, et non plus au-dessus ; plus de débordement en largeur.
- Pages publiques : un bandeau prévient quand le document affiché est hébergé sur un serveur qui n'est pas reconnu comme un serveur de l'administration (`commun/instances.js`). Rien n'est bloqué. Copie hébergée ailleurs : ajoutez votre serveur à la liste.
- Politique de sécurité : jsDelivr n'est plus autorisé.
- Publication : contrôle rapide des pages (`tests/test_fumee.py`), étiquette à chaque version stable (`outils/publier-version.sh`) et retour arrière (`outils/revenir-version.sh`).

## 2026-12-18 (détail du compteur de visites)
- `commun/configuration.js` recopié (option facultative `detail` de l'onglet Statistiques, sans effet sur cet outil).
- Compteur de visites : `commun/visites.js` recopié (nouvel appel facultatif `VisitesLab.evenement()` pour compter une action sur un élément ; colonnes `Action` et `Element` de la table `Visites`, ajoutées par le bouton *Activer le suivi détaillé* de l'onglet Statistiques ; un document sans ces colonnes continue de fonctionner tel quel). Cet outil ne compte aucun élément : rien ne change pour lui ; la case du détail se règle dans l'onglet Statistiques quand il en a un.

## 2026-12-16 (vue d'ensemble)
- Calendrier des projets : un bouton *Voir les phases* déplie, sous le projet, sa chronologie du plan d'action (même présentation que l'onglet *Plan d'action › Chronologie*).
- Kanban des projets : choix des colonnes *Par phase* ou *Par état*. Le glisser-déposer et les boutons modifient la colonne choisie (phase ou état), avec les mêmes droits qu'avant.
- Nouveau test : `tests/test_pilotage_phases.py`.

## 2026-12-15 (Correctif éditeur de page)
- Éditeur de page (bloc-marque, boutons, pied) : un clic sur un bouton n'est plus perdu quand un champ de saisie d'image vient de perdre le focus

## 2026-12-15 (réglages en sous-onglets)
- Réglages répartis en sous-onglets pour trouver la bonne rubrique plus vite. *Général* regroupe l'essentiel et le réglage *Document de démonstration* ; les autres sous-onglets portent chacun une famille de réglages. Aucun réglage n'est retiré ni renommé : les documents existants gardent leurs valeurs.

## 2026-12-15 (modèle)
- Modèle `modele/modele-grist-projet.grist` corrigé : il ouvrait encore l'ancienne adresse `…/grist-projet/suivi-projets/`, qui ne répond plus ; il pointe maintenant vers `…/grist-projet/v1/`. Sa page s'appelle *Éditeur des projets* et le bloc-marque « République française » y est posé.

## 2026-12-15 (bloc-marque par défaut)
- Bloc-marque « République française » affiché par défaut dès l'installation (en-tête et pied de page). Il se modifie ou se retire dans *En-tête et pied*. Un bloc-marque déjà vidé volontairement reste vide.

## 2026-12-15 (document de démonstration)
- Réglage « Document de démonstration » : aucune ligne Comptes ni fiche créée pour la personne qui ouvre le document, auteur fictif sur ce qui est créé, profil fictif choisi pour « Mon travail ». Désactivé par défaut : rien ne change pour les documents existants.

Les adresses `/v1/` ne changent pas : chaque version ajoute ou corrige, sans retirer ce qui existe.

## 2026-12-14 (budget du projet)
- Modèle téléchargeable `modele/modele-grist-projet.grist` régénéré par la migration du widget : il contient désormais la table `Volets` et les règles « Fiche seule ».
- **Budget du projet** : si le document contient la table `Budgets` de grist-budget, la synthèse d'un projet affiche ses budgets en lecture seule (alloué, engagé, part payée pour l'équipe du budget ; montant communiqué seulement pour les autres). La table n'est jamais créée ni modifiée par cet outil. Sans elle, rien ne change.

## 2026-12-14 (volets, fiche seule, catalogue)
- **Volets d'un projet** : nouvelle table `Volets` (nom, description, responsables, membres) et colonne `Actions.Volet`. Dans le plan d'action : volets avec leur avancement, ajout et modification, filtre par volet, liste rangée par volet, volet indiqué au kanban ; dans la Synthèse : qui fait quoi, avancement et retards par volet. Supprimer un volet garde ses actions.
- **Écriture réservée par volet** : seuls les responsables et les membres d'un volet (et les porteurs) modifient ses actions ; tout le monde les voit. Appliqué par Grist (formule `Actions.Contributeurs`) ; le widget l'indique sur les actions concernées.
- **Visibilité « Fiche seule »** : la fiche du projet reste visible par tous ; plan d'action, volets, journal et documents sont réservés à l'équipe. Nouvelles règles d'accès, placées après « Projet restreint ».
- **Usage « Catalogue de projets »** (Réglages) : banque et fiches de présentation seulement. Par défaut, rien ne change (*Gestion de projet*).
- Document d'une version précédente : *Mettre à jour le document* crée la table, la colonne et les règles ; la formule des droits et la liste des visibilités ne sont remplacées que si elles sont encore celles d'origine. Données et autres règles intactes.

## 2026-12-09 (espacement et débordements)
- Mise en page : correction d'un défaut qui collait ou faisait chevaucher les champs, cases à cocher et boutons. Dans un volet repliable (`<details>`), Chrome récent faisait déborder chaque champ de 2 rem sur son voisin ; les champs gardent maintenant leur largeur. Les cases à cocher qui se suivent, un champ suivi d'un bouton et les grilles de champs ont un espacement régulier (fichier partagé `commun/espacement.css`).
- Écrans étroits (520 px et moins) : plus de défilement horizontal de la page ; les onglets de la barre passent sur leur propre ligne et défilent, les tableaux défilent dans leur cadre.


## 2026-12-03 (statistiques de visite)
- Onglet *Statistiques* dans l'éditeur : visites des pages du document (pages publiques et vues dans Grist) par jour ou par mois, par heure et par page. Compteur commun à tous les widgets (`commun/visites.js`) : une table `Visites` et un formulaire publié (droit d'ajout seul), créés d'un clic ; rien qui identifie une personne (ni adresse, ni cookie) ; robots déclarés, navigateurs pilotés et pages restées moins de 3 secondes sans action non comptés. Facultatif : sans mise en route, rien ne change. Le formulaire technique créé porte un titre explicite (« Compteur de visites », à ne pas remplir).

## 2026-12-02 (passerelles entre outils)
- Onglet Rendez-vous : les décisions et actions prises dans l'outil Réunions s'affichent sous chaque réunion rattachée, sans recopie (tables `Decisions` et `Actions_reunion` lues si elles existent).
- Nouvelle origine par défaut : « Idée issue d'une consultation » (utilisée par le bouton « Lancer un projet » de grist-consultation). Les documents existants gardent leur liste.

## 2026-11-30 (page d'usage)
- Correction : en page d'usage, tous les boutons étaient sans effet (déclarer un projet, modifier un projet…). Les clics sont maintenant écoutés sur tout le document, car l'outil sort de la coque des réglages. Dans l'éditeur, rien ne changeait.

## 2026-11-30 (adresse)
- L'outil est désormais directement à l'adresse `https://lab17bis.github.io/grist-projet/v1/`, comme les autres widgets `grist-*`. Le dossier `suivi-projets/` et la page de renvoi disparaissent : l'ancienne adresse `…/v1/suivi-projets/` ne répond plus (l'outil était encore en développement). Dans un document Grist déjà branché dessus, remplacer l'adresse du widget par la nouvelle.

## 2026-11-28 (document public)
- Sécurité : un document rendu public pour la page publique laissait un visiteur sans compte lire, par l'API de Grist, les actions, le journal et les documents des projets non restreints, et les adresses des personnes. Nouvelles règles d'accès : ces données ne sont jamais lisibles sans compte. La page publique n'en a pas besoin et reste inchangée.
- Posées à l'installation des tables. Dans un document existant, un bandeau « Mise à jour de sécurité » s'affiche pour les propriétaires (seuls à lire les règles) ; le bouton *Mettre à jour le document* les ajoute en tête des règles de chaque table, sans toucher aux autres.
- Vérifié dans Grist réel : installation, puis retrait des règles, bandeau et remise en place par le bouton, ordre des règles. Non vérifié : un accès anonyme réel au document public (la même règle est vérifiée en accès anonyme dans grist-consultation).

## 2026-11-28 (statut de l'éditeur)
- Barre de l'éditeur : le statut affiche « Non enregistré » (au lieu de « Modifications non enregistrées »), plus court ; la barre ne passe plus sur deux lignes sur un écran étroit.

## 2026-11-27 (accès au document)
- Barre de l'éditeur : le nom du widget et son statut restent sur une ligne ; la barre ne change plus de hauteur quand le statut passe à « non enregistré ».
- Dans Grist, quand le widget ne peut pas lire le document (accès complet non accordé, ou compte sans droit de lecture), un message le dit et indique quoi faire, au lieu d'un outil vide ou d'un écran d'installation. Contrôle commun, dans `commun/barre.js`.

## 2026-11-27 (fiche en volets)
- Vue d'ensemble aérée : sommaire « Aller à » sous les chiffres clés (projets à relancer, jalons, actions en retard, par phase, calendrier, par structure) et rubriques séparées par un filet.
- Le premier volet de la fiche devient **Synthèse** : quatre cartes en tête (plan d'action, prochaine échéance, dernière nouvelle, prochain rendez-vous ou documents), chacune avec un lien vers son volet, puis la présentation habituelle. Rien de nouveau n'est saisi ni calculé dans Grist.
- **Plan d'action** : le choix *Liste*, *Kanban*, *Chronologie* passe en tête du volet, au-dessus du formulaire d'ajout.
- Le volet *Journal* s'appelle **Journal et notes** ; l'aide du formulaire mentionne les notes à garder.
- Page publique inchangée : présentation seule.

## 2026-11-27 (courriel d'une personne ajoutée)
- Correction : dans un document où l'annuaire a créé la table `Personnes` (colonne `Email` saisie, et non calculée), une personne ajoutée depuis le formulaire projet reçoit son adresse dans `Email`. Auparavant elle allait dans `Email_saisi`, invisible pour l'annuaire et pour ses règles d'accès. Dans un document installé par cet outil (`Email` calculée), rien ne change.

## 2026-11-27 (barre commune de l'éditeur)
- Barre commune à tous les widgets (fichier partagé `commun/barre.js` et `commun/barre.css`) : nom du widget et statut à gauche, onglets Réglages, En-tête et pied, Aperçu, Publication au centre, Enregistrer à droite ; barre collante en haut de l'écran.
- L'outil n'a plus d'onglet à son nom : il s'utilise dans l'Aperçu, ouvert par défaut, avec l'en-tête et le pied de page (affichés une seule fois). Les rubriques propres à l'outil sont des sous-onglets de Réglages quand il y en a plusieurs.
- Liens et boutons « Réglages » ou « Configurer » de l'outil masqués : la barre suffit.
- Même lien, deux affichages : chaque vue Grist choisit, dans Publication, l'éditeur du widget ou la page d'usage (l'outil avec son en-tête et son pied, sans barre, avec un lien « Éditer le widget »). Le choix est une option de la vue Grist ; par défaut, l'éditeur s'affiche comme avant.
- Aperçu réel : la vraie banque des projets et les vraies fiches, avec les réglages en cours, au lieu d'un échantillon figé.
- Affichage de la vue : après « Appliquer à cette vue », un texte rappelle de cliquer sur Enregistrer en haut de la vue Grist pour garder le choix (vérifié dans Grist).

## 2026-11-27 (adresse refusée)
- Publication : une adresse de page contenant l'identifiant long du document est refusée avec un message qui explique quoi copier (Grist ignore la page dans ce cas).

## 2026-11-27 (barre stable)
- Barre de réglages : la place du bouton Enregistrer est réservée sur l'onglet de la vue, la barre ne saute plus d'un onglet à l'autre.

## 2026-11-27 (publication réservée)

### Ajouté

- Onglet Publication : section « Lien réservé aux personnes invitées » (collez l'adresse de la page Grist, le lien plein écran se construit, au choix en consultation seule ou avec saisie) et rappel de la différence entre page publique et lien réservé.

## 2026-11-27 (cohérence de la barre de réglages)

### Corrigé

- Le bouton Enregistrer est aligné sur la barre d'onglets, les onglets sont centrés et la pastille « Enregistré / Non enregistré » reste visible sur toutes les pages.

## 2026-11-26 (tables déjà présentes dans le document)

### Corrigé
- Si le document contenait déjà une table `Projets` (créée à la main), le widget n'installait rien et ne disait rien : les autres tables manquaient, les colonnes attendues aussi (« Projet sans titre »). Il affiche maintenant ce qui manque et propose « Compléter le document » : les tables absentes sont créées, les tables présentes reçoivent seulement leurs colonnes manquantes. Rien n'est renommé ni supprimé.

### Ajouté
- Conseil affiché : si une de vos colonnes contient déjà l'information sous un autre nom (par exemple `Nom` au lieu de `Titre`), renommez-la dans Grist avec le nom attendu, ses données seront reprises.

## 2026-11-26 (style commun de configuration)

### Corrigé
- Configuration : sur l'onglet de l'outil, le style commun masquait par erreur tout champ dont l'identifiant finit par « -etat » (dans grist-projet : le filtre « État » de la banque et la liste « État » du formulaire de projet). Seul le badge « Enregistré » de la barre est maintenant masqué. Rien à refaire : rechargez la page.

## 2026-11-26 (adresse courte)

### Ajouté
- Les adresses `lab17bis.github.io/grist-projet/` et `lab17bis.github.io/grist-projet/v1/` renvoient vers l'outil (`…/suivi-projets/`) au lieu d'une erreur 404. L'adresse à mettre dans Grist reste `https://lab17bis.github.io/grist-projet/v1/suivi-projets/`.

## 2026-11-26 (carte, filtres, colonnes existantes, rendez-vous)

### Corrigé
- « Utiliser une colonne existante » ne proposait pas une colonne tout juste créée et encore vide (Grist la compte comme une colonne de formule sans formule). Elle est maintenant proposée ; elle devient une colonne de données à la première saisie.

### Ajouté
- Réglages > « Utiliser une colonne existante » : les colonnes de données de la table `Projets` ajoutées dans Grist (texte, choix, date, nombre) se reprennent comme champ de la fiche, sans création de colonne. Avant, une colonne qui existait déjà était refusée.
- Réglages > « Carte de projet » : choix des champs d'origine affichés sur les cartes de la banque (thématiques, origine, mission confiée par, mission, objectifs, structures associées, début).
- Réglages > « Filtres de la banque » : choix des filtres proposés (structure, phase, état par défaut ; thématiques, origine et champs « Choix dans une liste » en option).
- Onglet « Rendez-vous » dans la fiche d'un projet, branché sur la table `Reunions` de grist-reunion (colonnes `Projet` et `Notes`, ajoutées par Réglages > Rendez-vous). Objet, date, heure, participants, notes ; ajout, modification, suppression en cascade de l'ordre du jour s'il existe. L'outil ne crée jamais la table `Reunions`.

### Inchangé
- Sans réglage, la banque garde ses trois filtres et ses cartes d'origine ; sans table `Reunions` branchée, la fiche n'a pas d'onglet Rendez-vous.

## 2026-11-26 (agencement libre de la fiche)

### Ajouté
- Réglages > « Agencement de la fiche projet » : agencement libre façon bento. On choisit l'ordre, la largeur (pleine, deux tiers, moitié, un tiers) et la présence de chaque bloc de la fiche ; les blocs vides ne s'affichent pas ; l'onglet Aperçu montre le résultat. Valable aussi sur la page publique.
- Désactivé par défaut : une fiche sans réglage garde exactement sa présentation d'origine.

### Corrigé
- Page publique : le bandeau « Nouvelle version… Mettre à jour le document » et le bouton « Déclarer un projet » ne s'affichent plus aux visiteurs.
- README : la page publique de la banque des projets est désormais indiquée (elle existe depuis le 24/11) ; la mention « pas de page publique » était périmée.

## 2026-11-25 (mention de conception)

### Ajouté
- Mention discrète en pied de page, sur l'outil comme sur ses pages publiques : « Widget conçu par le Lab 17 bis, le laboratoire d'innovation publique de l'académie de Reims ».

## 2026-11-25 (page de configuration commune)

### Amélioré
- Mise à jour de la coque de configuration commune aux widgets du Lab (nouvelle option d'aperçu réel, sans effet ici : l'aperçu de ce widget garde son rendu propre).

## 2026-11-25 (champs personnalisables)

### Ajouts
- Réglages > « Champs de la fiche projet » : masquer les champs d'origine (mission, objectifs, origine, structures associées, dates, thématiques) et ajouter ses propres champs (texte court ou long, choix, date, nombre, obligatoire ou non, affiché ou non sur la carte). Chaque champ ajouté crée une colonne de la table `Projets` et apparaît dans le formulaire, la fiche et la carte.
- L'onglet Aperçu montre la vraie page (banque des projets et fiche d'un projet) avec les réglages en cours, au lieu d'un exemple fixe.

### Changements
- Le profil de la personne connectée est créé automatiquement quand son adresse est de la forme prénom.nom@domaine. Plus de redirection forcée vers « Qui êtes-vous ? » : un simple bandeau invite à créer son profil si l'adresse ne le permet pas.

### Corrections
- Enregistrer un projet n'échoue plus quand une colonne a été supprimée à la main dans Grist (erreur « KeyError 'Mission' ») : le widget n'envoie que les colonnes qui existent.

## 2026-11-25 (audit de sécurité)

### Sécurité
- Les liens venant des données ou des réglages sont vérifiés par le navigateur lui-même : une adresse déguisée (« java⇥script: » avec tabulation, retour à la ligne ou caractère de contrôle) n'est plus acceptée. Elle permettait, sur le portail, d'exécuter du script au clic depuis une adresse fabriquée.
- Politique de sécurité de contenu stricte : seuls les scripts du site, l'API Grist et les scripts de la page connus par leur empreinte peuvent s'exécuter. L'évaluation de texte (« unsafe-eval ») reste permise : l'API officielle de Grist en a besoin (sans elle, les widgets restaient bloqués sur « Chargement… » dans Grist le 25/11 au matin). Un script injecté (lien javascript:, attribut onerror…) est bloqué même si un filtre le laissait passer.
- Page publique : message clair si le document Grist est injoignable (au lieu de « Failed to fetch »).

## 2026-11-24 (durcissement)

### Sécurité
- Les pages ajoutent une politique de sécurité de contenu minimale (pas d'objets embarqués, pas de balise base).
- Les pages publiques n'acceptent plus qu'un lien de document Grist en https (http seulement pour localhost, en développement).

## 2026-11-24 (message de lecture publique)

### Corrigé
- Page publique : quand une table est masquée par les règles d'accès du document, le message nomme la table et explique la cause (erreur 403), au lieu de demander si le document est partagé. Comportement vérifié sur un vrai document Grist : une table refusée au public répond 403, une colonne refusée disparaît des lignes, les personnes connectées gardent leurs droits.

## 2026-11-24 (règles d'accès)

### Corrigé
- Page publique : une table ou une colonne masquée par les règles d'accès du document (par exemple les adresses de courriel) n'empêche plus d'afficher le reste de la page.

### Ajouté
- Documentation de la page publique (README) : réglages, ce qui est lu, ce qui reste caché, règles d'accès à poser.

## 2026-11-24 (page publique)

### Ajouté
- Page publique en lecture seule : banque des projets (liste, recherche, fiche de présentation). Les projets « Restreint » ne sont jamais publiés ; un réglage facultatif limite la publication à certaines phases.
- La page publique ne lit ni les personnes, ni les comptes, ni le plan d'action, ni le journal, ni les documents : l'écran « Qui êtes-vous ? », le profil et la création de compte n'existent pas en public.
- Module commun `commun/grist-public.js` (et `.css`) : lit le document par l'API REST de Grist, en lecture seule, sans compte.
- Onglet Publication : saisissez le lien du document Grist partagé en lecture publique, l'outil construit le lien de la page publique, à copier ou à ouvrir ; le lien est enregistré avec les réglages.
- Option `integre=1` : page sans en-tête ni pied propres, pour l'intégrer dans un autre site.

## 2026-11-24 (documentation)

### Modifié
- Documentation : l'outil de consultation s'appelle désormais `grist-consultation` (ancien nom `grist-decision`).

## 2026-11-24 (barre d'onglets permanente)

### Modifié
- Le widget s'ouvre désormais sur une barre d'onglets, comme le catalogue et le questionnaire : *Projets*, puis les onglets de réglages, En-tête et pied, Aperçu, Publication. L'outil lui-même est le premier onglet.
- Le bouton « Configurer » laisse la place à la barre d'onglets ; les anciens liens et boutons « Réglages » restent actifs et ouvrent l'onglet Réglages.
- L'enregistrement des réglages reste dans la colonne de configuration existante : rien à migrer.

## 2026-11-24

### Ajouté
- Bouton « Configurer » en haut de l'outil : ouvre une page de configuration unique en cinq onglets (Réglages, Rôles, En-tête et pied, Aperçu, Publication). L'ancien lien « Réglages du suivi » en bas de page reste actif.
- Onglet Aperçu : l'en-tête et le pied de page tels qu'ils seront affichés, avec les réglages en cours, même non enregistrés.
- Onglet Publication : explique que l'outil est réservé aux personnes connectées, comment inviter l'équipe, et donne l'adresse du widget à copier.
- Module commun `commun/configuration.js` et `commun/configuration.css`, partagé avec les autres widgets de la famille.

### Modifié
- Les réglages existants (listes de valeurs, couleurs, rôle Administration, domaine des adresses, alerte de relance, en-tête et pied) sont conservés tels quels, dans la colonne `Config_suivi`.
- Le rôle Administration a son propre onglet ; il garde son bouton « Enregistrer les rôles ».
- En mode démonstration, la page de configuration est visible mais n'enregistre rien.

## Versions antérieures

Voir l'historique des commits.
