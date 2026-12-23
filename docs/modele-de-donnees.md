# Modèle de données attendu

Le widget s'appuie sur un document Grist qui contient les tables suivantes.

| Table | Rôle |
|---|---|
| `Structures` | Arborescence des sites, directions, divisions, bureaux et services. |
| `Personnes` | Annuaire : nom, structure de rattachement, rôle (`Membre` ou `Administration`). L'email est calculé : saisi par un administrateur (`Email_saisi`) ou repris du compte rattaché. |
| `Parametres` | Réglages modifiables par l'administrateur : `Contact_admin`, `Domaine_courriel` (recopié depuis l'écran Réglages du widget). |
| `Comptes` | Une ligne par personne qui a ouvert le suivi. Grist y inscrit lui-même l'email du compte connecté. `Profil` relie le compte à sa ligne de l'annuaire. |
| `Projets` | Fiche projet : structure porteuse, porteurs, équipe, mission confiée, phase, état, visibilité, échéance. |
| `Actions` | Plan d'action du projet : intitulé, type (`Action` ou `Jalon`), action parente (`Parent`, pour les sous-actions), responsable, début, fin, état, dépendances (`Depend_de`), notes. `Bloquee` est calculée : vraie tant qu'une dépendance n'est pas faite. Sert à la liste, au kanban et à la chronologie. |
| `Journal` | Commentaires datés laissés au fil du projet. |
| `Documents` | Liens vers les documents du projet (Nextcloud, Docs). |
| `Volets` | Volets (axes, dimensions) d'un projet : nom, description, responsables, membres, `Ecriture_reservee`. Une action se rattache à un volet par `Actions.Volet`. |
| `Indicateurs` | Facultative. Ce qu'un projet mesure : nom, unité, départ, cible, valeur, date du relevé. Mêmes droits que les actions du projet. |

Colonnes facultatives de `Projets` : `Bilan`, `Reussites`, `Difficultes`, `A_refaire`, `Reutilisable` et `Bilan_catalogue` (case : le bilan peut être montré dans le catalogue). Un document installé avant leur arrivée fonctionne sans elles ; le widget propose de les ajouter.

## Valeurs de référence

- Valeurs par défaut, modifiables dans l'écran *Réglages du suivi* du widget.
- **Phase** : Idée, Cadrage, Construction, Expérimentation, Déploiement, Bilan, Clos.
- **État** : En cours, En pause, Bloqué, Terminé, Abandonné.
- **Visibilité** : Ouvert (visible par tout l'espace, par défaut), Fiche seule (fiche visible par tout l'espace, plan d'action, volets, journal et documents réservés) ou Restreint.

## Droits (appliqués dans Grist, pas dans le widget)

| Rôle Grist | Droits |
|---|---|
| Propriétaire (administrateur) | Tout, y compris l'attribution du rôle « Administration ». |
| Rôle « Administration » (colonne `Personnes.Role`) | Voit et gère tous les projets, y compris restreints, avec leur plan d'action, leur journal et leurs documents. Une fiche en Administration n'est modifiable que par les propriétaires. |
| Éditeur (contributeur) | Consulte les projets, en déclare. Modifie les projets dont il est porteur ou créateur. Contribue au plan d'action, au journal et aux documents des projets dont il est membre de l'équipe. |
| Lecteur | Consultation. |

## Annuaire ouvert : l'email fait foi

- À la première ouverture, le widget crée la ligne `Comptes` de la personne connectée : Grist y inscrit l'email du compte, en minuscules.
- Une personne déjà présente dans l'annuaire avec cet email est reconnue automatiquement. Sinon, elle crée son profil (« Qui êtes-vous ? »).
- Pour ajouter un collègue, on saisit son nom et son email professionnel (proposé à partir du nom). Une adresse ne peut servir qu'à un seul profil.
- Le créateur peut corriger le profil tant que la personne ne s'est pas connectée ; ensuite, seul son titulaire (et un administrateur) le modifie.
- Les emails sont visibles par toutes les personnes qui ont accès au suivi.
- « Ce n'est pas moi » sur une fiche : un porteur se retire (s'il reste un autre porteur) ; un membre de l'équipe laisse un signalement au journal.
- La table `Parametres` contient l'adresse de contact de l'administrateur (`Contact_admin`), affichée en bas du widget.
- La page Grist « Profils à vérifier » liste les profils sans email, en double, hors du domaine réglé (Parametres › Domaine_courriel) ou jamais connectés depuis 30 jours.
- Les règles d'accès comparent les emails en minuscules des deux côtés (`user.Email.lower()`).

Un projet **restreint** n'est visible que par ses porteurs, son équipe, la personne qui a confié la mission et les administrateurs. Un projet en **fiche seule** est visible par tous, mais son plan d'action, ses volets, son journal et ses documents ne le sont que par ces personnes.

Les actions d'un volet à **écriture réservée** ne sont modifiables que par les porteurs, les responsables et les membres du volet (colonne calculée `Actions.Contributeurs`) ; elles restent lisibles comme les autres.

Le widget ne doit jamais contourner ces règles : il agit avec les droits de la personne connectée.
