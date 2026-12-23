# grist-projet

> **Widget-outil pour Grist, clé en main.** Il transforme un document Grist en espace d'équipe pour gérer des projets ensemble, au Système de design de l'État (DSFR) : base des projets de l'équipe, page de chaque projet (plan d'action avec sous-actions, jalons et dépendances, en liste, kanban ou chronologie ; journal ; documents), travail de chacun, vue d'ensemble pour l'encadrement.

Tout se règle dans Grist, sans toucher au code : en-tête et pied de page, listes de valeurs (phases, états, origines, thématiques…), couleurs des étiquettes, délai d'alerte. Le dépôt ne contient que le code : aucune donnée, aucun projet réel.

## À quoi ça sert

Un document Grist devient l'**espace commun d'une équipe** (un service, une direction, un réseau, un groupe de travail). On y crée des projets, on les partage, on y travaille à plusieurs. L'espace sert à la fois de base de projets (qui porte quoi, où en est chaque projet) et d'outil de travail au quotidien. Il répond à quatre besoins :

| Pour qui | Ce que l'outil permet |
| --- | --- |
| **Porteurs et équipes projet** | Créer un projet, le mettre à jour, tenir un plan d'action, un journal et une liste de documents, sans reporting imposé |
| **Chaque membre** | *Mon travail* : les actions qui lui sont confiées (en retard, dans les 7 jours, plus tard), ses projets, l'activité récente de ses projets |
| **Encadrement** | Une vue d'ensemble : chiffres clés, projets à relancer, jalons des 30 prochains jours, actions en retard ou en attente, kanban des projets (par phase ou par état), calendrier dont chaque projet déplie ses phases, répartition par structure |
| **Toutes les personnes de l'espace** | Une banque des projets consultable : qui porte quoi, où en est chaque projet. Elle sert aussi d'archive |

### La fiche d'un projet

Quatre volets, visibles en tête de la fiche (cinq avec les rendez-vous) :

- **Synthèse** : où en est le projet en un coup d'œil (part des actions faites, retards et attentes, prochaine échéance, dernière nouvelle du journal, prochain rendez-vous ou nombre de documents), chacun avec un lien vers son volet ; puis la présentation du projet (en bref, mission, objectifs, équipe, dates, champs personnalisés).
- **Plan d'action** : les volets du projet, puis le choix de l'affichage (*Liste*, *Kanban*, *Chronologie*) et du volet, au-dessus du formulaire d'ajout.
- **Journal et notes** : les nouvelles datées du projet (avancement, décisions, difficultés) et les notes à garder (type « Information »).
- **Documents**, et **Rendez-vous** quand l'outil Réunions est branché.

La page publique n'affiche que la présentation, sans la synthèse.

La **vue d'ensemble** commence par les chiffres clés, puis un sommaire « Aller à » mène directement à chaque rubrique (projets à relancer, jalons, actions en retard, projets par phase, calendrier, répartition par structure).

### Le plan d'action

- **Actions et sous-actions**, sur autant de niveaux que nécessaire. Une action parente affiche la progression de ses sous-actions (« 2/3 faites »).
- **Jalons** : des dates clés (une validation, un lancement, un comité), signalés par un losange.
- **Dépendances** : une action peut dépendre d'une ou plusieurs autres. Tant que celles-ci ne sont pas faites, elle est signalée « en attente de… ». Une action ne peut pas dépendre d'elle-même ni d'une action qui l'attend déjà.
- **Trois affichages** : *Liste* (arborescence, modification en place), *Kanban* (par état, glisser-déposer ou boutons) et *Chronologie* (barres et jalons dans le temps, repère du jour).
- **Décalage en chaîne** : quand on repousse ou avance la date d'une action, l'outil propose de décaler d'autant ses sous-actions et tout ce qui en dépend. Les actions faites ne bougent pas.
- **Rétroplanning** : depuis un jalon ou une action qui a des prérequis, l'outil remonte les dépendances et les sous-actions et calcule pour chacune la date au plus tard qui permet de tenir l'échéance, en gardant sa durée. Il signale ce qui finit trop tard, la marge des autres, et peut caler toutes les actions au plus tard en un clic. Les jalons intermédiaires gardent leur date. Le calcul se fait en jours calendaires.
- **Pour chaque action** : volet, responsable, dates, état, notes. L'avancement du projet est calculé sur les actions sans sous-action, hors jalons.

### Les volets d'un projet

Un projet se découpe en **volets** (axes, chantiers, dimensions), utiles quand plusieurs personnes ou sous-équipes avancent en parallèle :

- Chaque volet a un nom, une description, des **responsables** et des **membres**, choisis parmi les porteurs et l'équipe du projet.
- Les actions se rattachent à un volet ; une sous-action suit le volet de son action principale à l'affichage. La liste se range par volet, le kanban et la chronologie indiquent le volet, un filtre n'affiche qu'un volet.
- La **Synthèse** montre qui fait quoi : chaque volet, ses responsables, son avancement et ses retards.
- **Écriture réservée** (case à cocher par volet) : seuls les responsables et les membres du volet modifient ses actions ; les porteurs du projet gardent la main. Tout le monde continue de **voir** l'ensemble du projet. C'est une règle d'accès de Grist (colonne calculée `Actions.Contributeurs`), pas un simple affichage.
- Les porteurs créent, modifient et suppriment les volets ; les responsables d'un volet le mettent à jour. Supprimer un volet garde ses actions, hors volet.

### Le bilan et les indicateurs

- **Bilan** : quatre questions courtes à la fin d'un projet (ce qui a marché, ce qui a été difficile, à refaire autrement, réutilisable par d'autres). Il reste dans la fiche, sauf si la case *Montrer ce bilan dans le catalogue* est cochée : [grist-catalogue](https://github.com/lab17bis/grist-catalogue), posé sur la table `Projets`, prépare alors un catalogue des bilans.
- **Indicateurs** : ce que le projet mesure, avec un départ, une cible, une valeur et la date du relevé.

Un document installé avant le 24 décembre 2026 n'a ni la table `Indicateurs` ni les colonnes du bilan : le widget propose aux propriétaires de les ajouter, avec leurs règles d'accès.

### Les droits

- L'annuaire se construit à l'usage : une personne qui déclare un projet ou y est ajoutée rejoint l'annuaire.
- Les droits sont appliqués par les **règles d'accès de Grist**, pas par le widget.
- Chaque projet est **ouvert** (visible par tout l'espace : la transparence par défaut d'une équipe), en **fiche seule** (la fiche est visible par tout l'espace ; le plan d'action, les volets, le journal et les documents sont réservés à ses porteurs, à son équipe, à la personne qui l'a confié et au rôle Administration) ou **restreint** (tout le projet n'est visible que par ces personnes).
- Les porteurs (et la personne qui a déclaré le projet) le modifient ; l'équipe projet tient le plan d'action, le journal et les documents.
- Le **rôle « Administration »**, attribué par personne dans *Réglages du suivi*, voit et gère tous les projets, y compris restreints. Seuls les propriétaires du document l'attribuent.
- Chaque personne est reconnue par l'adresse de son compte Grist : il suffit que sa fiche de l'annuaire porte cette adresse. Sinon, elle indique son nom une seule fois.

L'outil s'utilise **dans Grist**, et chaque personne doit y être connectée : le document Grist est l'espace, on y invite les membres de l'équipe. Il peut en plus publier une **banque des projets en lecture seule** sur une page publique (voir « Page publique » plus bas) : seuls les projets non restreints y figurent.

Démonstration avec des données fictives (rien n'est enregistré) : <https://lab17bis.github.io/grist-projet/v1/>

## Le brancher en 3 minutes

1. **Ajouter le widget** : dans un document Grist, même vide, ajoutez une page *Personnalisé* sur n'importe quelle table, avec l'adresse `https://lab17bis.github.io/grist-projet/v1/` et l'**accès complet au document**.
2. **Installer** : le widget propose *Créer les tables*, ou *avec un exemple fictif*. Il crée les tables, leurs formules et les **règles d'accès** qui protègent les projets restreints (schéma : [`schema.json`](schema.json)). À faire par un propriétaire du document. Les tables existantes ne sont pas modifiées ; si le document a déjà des règles pour ces tables, elles ne sont pas remplacées.
3. **Régler** : dans la barre de l'éditeur, en haut du widget, ouvrez *Réglages*, puis enregistrez.
4. **Inviter** les personnes dans le document (*Partager*), en éditeur pour les contributeurs, en lecteur pour la consultation.

Pour plus de clarté, rattachez ensuite la vue personnalisée à la table `Projets` et supprimez la table de départ. Le modèle [`modele/modele-grist-projet.grist`](modele/modele-grist-projet.grist) reste disponible, pages comprises.

## Mettre à jour un document existant

Un document installé avec une version précédente continue de fonctionner. Un bandeau propose alors *Mettre à jour le document* : à faire une fois, par un propriétaire. Le widget ajoute ce qui manque, sans modifier les données ni les autres règles :

- les colonnes nouvelles (sous-actions, jalons, dépendances, notes, rôle) et les règles d'accès du rôle « Administration » ;
- la table `Volets`, la colonne `Actions.Volet` et leurs règles d'accès ; la formule des droits `Actions.Contributeurs` passe à la version qui tient compte des volets, **seulement si elle n'a pas été modifiée à la main** ;
- la visibilité « Fiche seule » (choix ajouté si la liste est encore celle d'origine) et ses règles, placées après la règle « Projet restreint ».

Tant que la mise à jour n'est pas faite, les volets ne s'affichent pas et « Fiche seule » n'est pas proposée.

## Le régler

**Usage de l'outil** (premier réglage) : *Gestion de projet* (par défaut : tout l'outil) ou *Catalogue de projets* (banque et fiches de présentation seulement, pour faire connaître des projets sans les piloter ici ; les données déjà saisies sont gardées).

La barre de l'éditeur est commune à tous les widgets : nom du widget et statut d'enregistrement à gauche, onglets *Réglages*, *En-tête et pied*, *Aperçu*, *Publication* et *Statistiques* au centre, bouton *Enregistrer* à droite. *Réglages* a deux sous-onglets, *Général* et *Rôles*. Le suivi s'utilise dans l'onglet *Aperçu*, ouvert par défaut : c'est la vraie page, banque et fiches, avec les réglages en cours, même non enregistrés.

**Éditeur du widget ou page d'usage, avec le même lien.** Chaque vue Grist choisit ce qu'elle affiche (onglet *Publication*, rubrique *Affichage de cette vue Grist*) : l'**éditeur du widget** (affichage par défaut) ou la **page d'usage** (l'outil avec son en-tête et son pied de page, sans barre de réglages ; un lien *Éditer le widget*, en bas de page, rouvre l'éditeur). Après *Appliquer à cette vue*, cliquez sur *Enregistrer* en haut à droite de la vue Grist pour garder le choix. Pour avoir les deux dans un document, ajoutez deux vues Personnalisées avec la même adresse. Ce choix n'est pas une protection : les droits restent ceux du document (Partager, Permissions avancées).

Le sous-onglet *Général* regroupe :

| Rubrique | Ce qu'on y règle |
| --- | --- |
| En-tête et pied de page | Logo, bloc-marque, titre, sous-titre, boutons, pied de page, mention d'accessibilité |
| Champs de la fiche projet | Masquer les champs d'origine (mission, objectifs, origine, dates, thématiques…) et ajouter ses propres champs : texte court ou long, choix dans une liste, date, nombre. Chaque champ ajouté devient une colonne de la table `Projets`, affichée dans le formulaire, la fiche et, au choix, sur la carte. Une colonne déjà créée dans Grist (texte, choix, date, nombre) se reprend telle quelle avec « Utiliser une colonne existante » : aucune colonne n'est créée ni modifiée. Un champ masqué n'est jamais supprimé : ses données restent dans Grist |
| Carte de projet | Champs d'origine à afficher sur les cartes de la banque (thématiques, origine, mission, objectifs, structures associées, début…), en plus de ceux que l'on coche sur ses propres champs |
| Filtres de la banque | Filtres proposés en plus de la recherche, du tri et de l'inclusion des projets terminés : structure, phase et état par défaut, thématiques, origine et chaque champ « Choix dans une liste » au choix |
| Rendez-vous | Active l'onglet « Rendez-vous » des fiches (voir ci-dessous) |
| Agencement de la fiche projet | Agencement libre façon « bento » : ordre, largeur (pleine, deux tiers, moitié, un tiers) et présence de chaque bloc de la fiche (en bref, mission, objectifs, porteurs et équipe, calendrier, structures et thématiques, champs personnalisés). Désactivé par défaut : la fiche garde alors sa présentation d'origine |
| Listes de valeurs | Phases, états, origines, thématiques, états des actions, types d'entrées du journal, types de documents. Les choix des colonnes Grist sont mis à jour en même temps |
| Couleurs des étiquettes | Une couleur par valeur |
| Rôle « Administration » | Les personnes qui voient et gèrent tous les projets |
| Autres réglages | Domaine des adresses électroniques (suggestion d'adresse et contrôle des profils), délai avant l'alerte « projet à relancer » |

**Profil.** La personne connectée est reconnue par l'adresse de son compte Grist, sans écran de connexion. Si son adresse est de la forme `prenom.nom@domaine`, son profil est créé automatiquement (« NOM Prénom »), modifiable ensuite dans *Mon profil*. Sinon, un bandeau l'invite à créer son profil, sans l'y forcer. Sur la page publique, aucun profil ni identification n'est demandé.

**Colonne supprimée à la main.** Le widget n'envoie que les champs dont la colonne existe : supprimer une colonne dans Grist ne bloque plus l'enregistrement d'un projet.

Les réglages sont enregistrés en JSON dans la **description de la colonne `Config_suivi`** de la table `Projets`. Ne supprimez pas cette colonne. Son nom vient de l'ancien nom de l'outil (suivi de projets) : il est gardé tel quel pour ne pas casser les documents déjà installés.

## Le reprendre et l'adapter

- **L'utiliser tel quel** : importez le modèle. Aucune installation n'est nécessaire.
- **L'héberger chez vous** : copiez le dépôt (*Fork*), activez GitHub Pages ou déposez les fichiers sur n'importe quel serveur web statique, puis changez l'adresse du widget dans Grist. Aucune compilation n'est nécessaire.
- **Modifier le code** :

| Dossier ou fichier | Rôle |
| --- | --- |
| `v1/` | Version stable figée, servie à l'adresse `…/v1/`. Ne pas modifier à la main. |
| `outils/figer-version.sh` | Copie la version en cours dans `vN/`. |
| `index.html`, `app.js`, `app.css` | L'application : banque des projets, fiche projet, mon travail, déclaration, vue d'ensemble, réglages |
| `commun/` | En-tête et pied de page configurables, communs aux outils `grist-*` |
| `docs/modele-de-donnees.md` | Tables, valeurs de référence et règles d'accès attendues |
| `donnees-fictives/` | Jeu d'exemple inventé, utilisé par la démonstration |
| `modele/` | Modèle de document Grist sans données, à importer |
| `widget-test/` | Page qui vérifie qu'une instance Grist accepte un widget hébergé sur GitHub Pages |
| `tests/` | Tests automatisés de l'interface |
| `vendor/dsfr/` | DSFR 1.15.4, embarqué pour ne dépendre d'aucun service externe |

## Fonctionnement et sécurité

- Le widget n'affiche rien seul : il lit les données du document Grist dans lequel il est intégré, avec les droits de la personne connectée.
- Les droits sont appliqués par les **règles d'accès** du document : le widget ne les contourne jamais. Voir [`docs/modele-de-donnees.md`](docs/modele-de-donnees.md).
- Le dépôt ne contient jamais d'export de données réelles, de clé API, de jeton, d'adresse de document Grist, de nom ni d'adresse électronique réelle. Le modèle `.grist` ne contient que la structure.

## Statistiques de visite

L'onglet *Statistiques* de l'éditeur compte les affichages des pages du document : pages publiques et vues dans Grist. Il donne le nombre de visites par jour (ou par mois), les heures les plus fréquentées, le détail par page, et permet de filtrer par page et par type d'affichage.

- **Mise en route, une fois par document** : *Créer le compteur de visites* ajoute une table `Visites` (moment, outil, page, contexte) et une page « Formulaire des visites », publiée ; il reste à copier le lien de ce formulaire (bouton *Copier le lien* de la page) et à le coller dans l'onglet. Tous les widgets du document partagent ensuite ce compteur.
- **Rien d'identifiant** : ni adresse IP, ni cookie, ni identifiant, rien n'est gardé dans le navigateur. Le moment de la visite est posé par Grist à l'arrivée de la ligne. Chaque affichage passe par le formulaire publié (droit d'ajout seul) : il n'apparaît pas dans l'historique d'annulation des personnes connectées, et une personne en lecture seule est comptée.
- **Ce qui n'est pas compté** : les robots qui se déclarent, les navigateurs pilotés par un programme, les pages jamais affichées à l'écran (onglet en arrière-plan, préchargement) et celles restées moins de 3 secondes sans aucune action. Une page compte une fois par chargement ; une personne qui revient trois fois compte trois fois.
- **Réglages** : compter ou non les vues dans Grist ; effacer les visites de plus de 13 mois.
- C'est un indicateur, pas une mesure exacte : un robot qui imite un navigateur peut être compté, et une ligne peut être ajoutée à la main par le lien du formulaire. Le code est commun à tous les widgets (`commun/visites.js`).

## Limites

- L'outil de travail fonctionne uniquement dans Grist, avec des personnes connectées. Seule la banque des projets peut être publiée (lecture seule, sans plan d'action, journal ni documents).
- Aucun audit RGAA n'a été mené.

## Version stable et version en cours

Dans Grist, utilisez l'adresse de la **version stable** : `https://lab17bis.github.io/grist-projet/v1/`. Elle ne change que pour corriger un défaut, sans toucher aux tables ni aux réglages. Une évolution qui les modifie paraît sous une nouvelle adresse (`v2/`) : les documents déjà en service restent sur `v1/` tant que vous ne changez pas l'adresse du widget.

### Annoncer une nouvelle version

Le fichier `versions.json`, à la racine du dépôt, permet d'annoncer une future version (`v2/`) aux documents en service. Tant que `proposer` vaut `false`, rien ne s'affiche. Une fois à `true`, les propriétaires d'un document voient un bandeau dans l'éditeur du widget : ils lisent les nouveautés, puis changent de version d'un clic, pour ce widget ou pour tous ceux du document. Seule l'adresse du widget change dans les vues ; les données, les tables, les réglages et les règles d'accès restent en place, et le retour en arrière est possible. Le format du fichier est décrit au début de `commun/migration.js`.

L'adresse sans numéro (`https://lab17bis.github.io/grist-projet/`) suit la version en cours de développement. Elle sert à essayer les nouveautés ; ne l'utilisez pas pour un document en service.

Pour publier une nouvelle version stable : essayez d'abord à l'adresse sans numéro, puis lancez `sh outils/publier-version.sh 1` (ou `2` pour une version qui change les tables). Le script contrôle les pages, copie la version, pose une étiquette et publie. En cas de problème, `sh outils/revenir-version.sh <étiquette>` (ou `<commit> 1`) remet la version stable dans un état antérieur.

## Données partagées avec les autres outils

Plusieurs outils de la même famille peuvent travailler dans un même document Grist. Ils suivent une règle commune pour ne pas dupliquer les données :

- **Une seule table `Personnes`** par document. Colonne commune : `Nom`. Colonnes facultatives reconnues par tous : `Email` et `Structure` (référence à `Structures`). Un outil lit cette table si elle existe et la crée seulement si elle manque. Il n'y ajoute que ses propres colonnes.
- **Une seule table `Structures`** pour les équipes, services ou établissements : `Nom`, `Sigle`, `Type`, `Parent` (structure de rattachement).
- **Une seule table `Reunions`**, celle de grist-reunion. Un outil de suivi de projets s'y branche en ajoutant deux colonnes facultatives : `Projet` (référence à `Projets`) et `Notes`. Les réunions rattachées à un projet sont alors les mêmes dans les deux outils.
- **Aucun outil ne supprime ni ne renomme** une table ou une colonne qu'il n'a pas créée.
- **Seul ou relié** : chaque outil fonctionne seul. Quand les tables d'un autre outil sont présentes dans le document, il propose des liens facultatifs (colonnes `…_fiche` calculées par Grist, passerelles d'un outil à l'autre) ; rien n'est ajouté sans un clic d'un propriétaire, et retirer un lien ne perd aucune donnée.
- **Les autres tables portent des noms propres à chaque outil**, pour éviter les collisions (par exemple `Actions` pour grist-projet, `Actions_reunion` pour grist-reunion). Les réglages sont rangés dans la description d'une colonne technique propre à l'outil (`Config_…`).
- **Identifier la personne connectée** : un widget ne connaît pas l'adresse de la personne connectée. Les colonnes « créé par » utilisent une formule `user.Email` calculée à la création. Seul un outil qui doit relier la personne connectée à sa fiche crée la table `Comptes`.

Ce que fait cet outil : Il crée `Personnes`, `Structures` et `Comptes` si elles manquent. Si `Personnes` ou `Structures` existent déjà, il les reprend et leur ajoute seulement ses colonnes (`Role`, `Email_saisi`…). Si `Email` est une colonne saisie et non une formule, il la garde telle quelle. Une personne ajoutée depuis le formulaire projet reçoit alors son adresse dans `Email`, comme dans l'annuaire. Il ne crée jamais la table `Reunions` : s'il la trouve (créée par grist-reunion), Réglages > Rendez-vous propose d'y ajouter les colonnes `Projet` et `Notes`, puis la fiche d'un projet gagne un onglet « Rendez-vous » (objet, date, heure, participants, notes ; ajout, modification, suppression). Supprimer un rendez-vous supprime aussi, s'ils existent, l'ordre du jour, les décisions et les actions de cette réunion.

**Document de démonstration** (réglage, *Réglages › Autres réglages*) : pour un document de données fictives montré à d'autres. Personne n'y est reconnu : aucune ligne n'est ajoutée à `Comptes`, aucune fiche n'est créée à partir de l'adresse de la personne connectée, et ce qui est créé porte un auteur fictif (`demonstration@exemple.fr`) au lieu de son adresse et de son nom. On voit l'outil comme une personne fictive de l'annuaire, choisie dans le réglage. À ne pas activer sur un document réel : les droits par personne ne s'y appliquent plus dans l'outil.

**Budget** (facultatif) : si le document contient la table `Budgets` de [grist-budget](https://github.com/lab17bis/grist-budget), la synthèse d'un projet gagne un bloc « Budget du projet », en lecture seule : pour chaque budget rattaché au projet, le montant alloué, l'engagé et la part payée quand la personne fait partie de l'équipe du budget, sinon seulement le montant que le budget communique. Ce sont les règles d'accès de grist-budget qui en décident ; cet outil ne crée ni ne modifie jamais la table `Budgets`. Les porteurs d'un projet et les responsables d'un volet font partie de l'équipe des budgets qui y sont rattachés.

**Passerelles** (facultatives) : dans l'onglet *Rendez-vous*, les décisions et les actions prises dans l'outil Réunions s'affichent sous chaque réunion rattachée au projet, sans être recopiées. Une action de réunion reportée dans le plan d'action (depuis grist-reunion) y porte la mention de la réunion. Une proposition retenue dans grist-consultation peut créer un projet : l'origine « Idée issue d'une consultation » est proposée par défaut.

## Espaces clés en main

Ce widget est déjà assemblé, avec d'autres, dans des **espaces** : des documents Grist complets à importer en une fois, vides ou avec un exemple fictif.

- [espace-pilotage](https://github.com/lab17bis/espace-pilotage) : piloter une équipe : management visuel, réunions, projets et indicateurs.
- [espace-collaboratif](https://github.com/lab17bis/espace-collaboratif) : travailler ensemble : réunions, projets partagés et ressources communes.

## Autres outils de la même famille

- [grist-questionnaire](https://github.com/lab17bis/grist-questionnaire) : questionnaires au DSFR avec logique conditionnelle.
- [grist-catalogue](https://github.com/lab17bis/grist-catalogue) : catalogue public de fiches au DSFR.
- [grist-graphique](https://github.com/lab17bis/grist-graphique) : tableaux de bord et graphiques au DSFR.
- [grist-reunion](https://github.com/lab17bis/grist-reunion) : réunions : ordre du jour, séance, compte rendu et suivi des actions.
- [grist-management](https://github.com/lab17bis/grist-management) : écran de management visuel d'équipe.
- [grist-consultation](https://github.com/lab17bis/grist-consultation) : consultations : boîte à idées, valorisation des réalisations, votes et suites données.
- [grist-annuaire](https://github.com/lab17bis/grist-annuaire) : annuaire des personnes et des structures d'un document : recherche, fiches, doublons, import, protection des données.
- [grist-carte](https://github.com/lab17bis/grist-carte) : carte interactive des lignes d'une table, au fond de l'IGN.
- [grist-graphe](https://github.com/lab17bis/grist-graphe) : cartographie des acteurs et de leurs liens.
- [grist-budget](https://github.com/lab17bis/grist-budget) : suivi budgétaire d'un projet ou d'un volet, avec une communication publique sans le détail.
- [grist-acces](https://github.com/lab17bis/grist-acces) : qui peut lire quoi dans un document, gestion des règles d'accès et des rôles.

Les widgets qui ont un en-tête et un pied de page partagent les mêmes réglages.

## Écosystème

- **[Grist](https://grist.numerique.gouv.fr)** : tableur-base de données libre ([gristlabs/grist-core](https://github.com/gristlabs/grist-core)), proposé aux agents publics par la [DINUM](https://www.numerique.gouv.fr/) dans [La Suite numérique](https://lasuite.numerique.gouv.fr/).
- **[Système de design de l'État (DSFR)](https://www.systeme-de-design.gouv.fr/)** ([GouvernementFR/dsfr](https://github.com/GouvernementFR/dsfr)). Son usage est réservé aux sites des services de l'État.
- **[Communauté Grist francophone](https://forum.grist.libre.sh/)**.

## Mots-clés

Grist, widget Grist, widget-outil, gestion de projet en équipe, espace d'équipe, travail collaboratif, suivi de projets, gestion de projet, portefeuille de projets, pilotage, kanban, plan d'action, banque de projets, annuaire, DSFR, Système de design de l'État, La Suite numérique, DINUM, service public, administration, transformation publique, clé en main, logiciel libre.

## Page publique

Paramètres de l'adresse : `public=1&doc=<lien>` sur la page de l’outil. Seules les tables `Structures` et `Projets` sont lues. Les projets de visibilité « Restreint » sont exclus, et l'onglet Publication permet de ne publier que certaines phases ; la visibilité « Ouvert » ne veut pas dire public. Seule la présentation des fiches est affichée (ni synthèse, ni plan d'action, ni journal).

L'onglet **Publication** construit le lien d'une page publique : collez le lien du document Grist partagé en lecture publique (*Partager › Accès public : Lecteur*), puis copiez ou ouvrez le lien obtenu. La page est en lecture seule, sans compte, et n'écrit jamais dans le document. Rendre le document public le rend lisible par l'API de Grist à toute personne qui a son lien : les règles d'accès de l'outil gardent hors de portée des visiteurs sans compte les projets restreints, les actions, le journal, les documents et les adresses des personnes. Les autres colonnes des projets non restreints restent lisibles. L'option `integre=1` retire l'en-tête et le pied de page pour intégrer la page dans un autre site ou dans le [portail](https://github.com/lab17bis/grist-portail).

Le partage en lecture publique rend lisibles **toutes** les tables du document, pas seulement celles que la page affiche. Pour masquer une table ou une colonne au public, utilisez les règles d'accès de Grist, par exemple avec la condition `not user.IsLoggedIn` (lecture refusée). La page tolère une table masquée. Testez en navigation privée avant de diffuser le lien.

## Licence

Code sous licence MIT (voir `LICENSE`). Le DSFR embarqué dans `vendor/dsfr/` conserve sa propre licence. Réutilisation, adaptation et contributions bienvenues.

Conçu par le Lab 17 bis, laboratoire d'innovation publique de l'académie de Reims. Contact : <lab17bis@ac-reims.fr>

Widget conçu par le Lab 17 bis, le laboratoire d'innovation publique de l'académie de Reims.
