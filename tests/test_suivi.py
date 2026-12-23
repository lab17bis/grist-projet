"""Tests de bout en bout du widget suivi-projets (mode démo + mode Grist simulé)."""
import os
import json
import sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8765"
OUT = sys.argv[1]
resultats = []
erreurs = []


def ok(nom, cond, detail=""):
    resultats.append(("OK " if cond else "ÉCHEC ") + nom + (" — " + str(detail) if detail else ""))


def suivre(pg, nom):
    pg.on("pageerror", lambda e: erreurs.append("%s pageerror: %s" % (nom, e)))
    pg.on("console", lambda m: erreurs.append("%s console: %s" % (nom, m.text))
          if m.type == "error" and "ERR_TUNNEL" not in m.text and "favicon" not in m.text and "404" not in m.text else None)


STUB_GRIST = """
window.grist = (function () {
  var tables = window.parent.__TABLES__;
  var refus = window.parent.__REFUS__ || [];
  function cols(rows) {
    var c = { id: [] };
    var keys = {};
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) { if (k !== 'id') c[k] = []; });
    rows.forEach(function (r) {
      c.id.push(r.id);
      Object.keys(c).forEach(function (k) {
        if (k === 'id') return;
        var v = r[k];
        if (Array.isArray(v)) v = ['L'].concat(v);
        c[k].push(v === undefined ? null : v);
      });
    });
    return c;
  }
  var abonnes = [];
  return {
    ready: function (o) { window.parent.__READY__ = o; },
    onRecords: function (f) { abonnes.push(f); setTimeout(function () { f([]); }, 50); },
    docApi: {
      fetchTable: function (t) { return Promise.resolve(cols(tables[t] || [])); },
      applyUserActions: function (actions) {
        window.parent.__ACTIONS__ = (window.parent.__ACTIONS__ || []).concat(actions);
        for (var i = 0; i < actions.length; i++) {
          var a = actions[i];
          if (refus.indexOf(a[1] + ':' + a[2]) !== -1 || refus.indexOf(a[1]) !== -1) {
            return Promise.reject(new Error('Blocked by table update access rules'));
          }
        }
        var ret = actions.map(function (a) {
          var t = tables[a[1]];
          var champs = {};
          Object.keys(a[3] || {}).forEach(function (k) {
            var v = a[3][k]; champs[k] = Array.isArray(v) && v[0] === 'L' ? v.slice(1) : v;
          });
          if (a[0] === 'AddRecord') {
            var id = t.reduce(function (m, l) { return Math.max(m, l.id); }, 0) + 1;
            if (a[1] === 'Comptes' && !champs.Email) champs.Email = window.parent.__MOI__ || 'moi@exemple.fr';
            champs.id = id; t.push(champs); return id;
          }
          if (a[0] === 'UpdateRecord') { Object.assign(t.find(function (l) { return l.id === a[2]; }), champs); }
          if (a[0] === 'RemoveRecord') { tables[a[1]] = t.filter(function (l) { return l.id !== a[2]; }); }
          return null;
        });
        setTimeout(function () { abonnes.forEach(function (f) { f([]); }); }, 20);
        return Promise.resolve({ retValues: ret });
      }
    }
  };
})();
"""


def dates_en_secondes(json_data):
    import datetime
    def conv(v):
        d = datetime.date.fromisoformat(v)
        return int(datetime.datetime(d.year, d.month, d.day, tzinfo=datetime.timezone.utc).timestamp())
    for t, rows in json_data.items():
        if not isinstance(rows, list):
            continue
        for r in rows:
            for k in ("Echeance", "Debut", "Fin", "Date_debut"):
                if isinstance(r.get(k), str):
                    r[k] = conv(r[k])
    return json_data


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"], executable_path=os.environ.get("CHROME") or None)

    # ------------------------------------------------------------------ mode démo
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    suivre(pg, "démo")
    pg.goto(BASE + "/#/travail", wait_until="networkidle")
    pg.wait_for_timeout(800)
    ok("mon travail : titre", pg.locator("h1:has-text('Mon travail')").count() == 1)
    ok("mon travail : sections", pg.locator("section.sp-bloc").count() == 3)
    pg.screenshot(path=OUT + "mon-travail.png", full_page=True)
    pg.goto(BASE + "/", wait_until="networkidle")
    pg.wait_for_timeout(800)
    ok("banque : navigation avec « Mon travail » et « Mon profil »", pg.locator(".sp-nav a").count() == 4
       and "Camille Exemple" in pg.locator(".sp-nav__profil").inner_text())
    ok("banque : cartes", pg.locator(".fr-card").count() >= 3, pg.locator(".fr-card").count())
    ok("contact : lien vers l'administrateur", pg.locator(".sp-contact a[href^='mailto:admin@exemple.fr']").count() == 1)
    ok("bandeau : projets attribués", "2 projets" in pg.locator(".fr-alert--info").inner_text())
    pg.click("button[data-action='vu-attributions']")
    pg.wait_for_timeout(100)
    ok("bandeau : masqué après « Compris »", pg.locator("button[data-action='vu-attributions']").count() == 0)

    # Fiche du projet 1, plan d'action
    pg.goto(BASE + "/#/projet/1")
    pg.wait_for_timeout(300)
    pg.locator("[data-action=onglet][data-cible=plan]").click()
    pg.wait_for_timeout(200)
    ok("plan : sélecteur liste/kanban/chronologie", pg.locator("input[data-mode='plan']").count() == 3)
    ok("plan : liste en tableau (actions, sous-actions, jalons)", pg.locator(".sp-plan tbody tr:not(.sp-plan__groupe)").count() == 10, pg.locator(".sp-plan tbody tr:not(.sp-plan__groupe)").count())
    ok("plan : sous-actions en retrait", pg.locator(".sp-plan__branche").count() == 5, pg.locator(".sp-plan__branche").count())
    ok("plan : jalons", pg.locator(".sp-plan .sp-losange").count() == 2)
    ok("plan : actions en attente d'une autre", pg.locator(".sp-plan .fr-badge:has-text('En attente de')").count() == 4,
       pg.locator(".sp-plan .fr-badge:has-text('En attente de')").count())
    ok("plan : progression des sous-actions", pg.locator(".sp-plan .fr-badge:has-text('sous-action')").count() == 2)
    pg.screenshot(path=OUT + "-plan.png", full_page=True)

    # Ajouter une sous-action
    pg.locator("[data-action='sous-action'][data-id='11']").click()
    pg.wait_for_timeout(200)
    ok("sous-action : formulaire prérempli", "Mettre en page" in pg.locator("label[for='a-intitule']").inner_text())
    pg.fill("#a-intitule", "Choisir la police")
    pg.click("#sp-ajout-action button[type='submit']")
    pg.wait_for_timeout(300)
    noms = pg.evaluate("[...document.querySelectorAll('.sp-plan__intitule')].map(e => e.textContent)")
    ok("sous-action : placée sous son parent", noms.index("Choisir la police") == noms.index("Mettre en page") + 1)

    # Ajouter un jalon : pas de date de début
    pg.select_option("#a-parent", "")
    pg.select_option("#a-type", "Jalon")
    pg.wait_for_timeout(200)
    ok("jalon : une seule date", pg.locator("#a-debut").count() == 0 and "jalon" in pg.locator("label[for='a-fin']").inner_text())
    pg.fill("#a-intitule", "Jalon test")
    pg.fill("#a-fin", "2026-12-01")
    pg.click("#sp-ajout-action button[type='submit']")
    pg.wait_for_timeout(300)
    ok("jalon : ajouté", pg.locator(".sp-plan .sp-losange").count() == 3)

    # Modifier une action : dépendance vers le jalon
    jid = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.textContent.includes('Jalon test') && t.querySelector('[data-action=editer-action]')).querySelector('[data-action=editer-action]').dataset.id")
    pg.click("[data-action='editer-action'][data-id='3']")
    pg.wait_for_timeout(200)
    ok("édition : formulaire ouvert", pg.locator("form[data-form='edit-action']").count() == 1)
    ok("édition : une action ne peut pas dépendre d'elle-même", pg.locator("#ed-dep-3-3").count() == 0)
    pg.locator("#ed-dep-3-" + jid).check(force=True)
    pg.click("form[data-form='edit-action'] button[type='submit']")
    pg.wait_for_timeout(300)
    ligne = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.textContent.includes('Organiser la première')).textContent")
    ok("édition : dépendance enregistrée", "Jalon test" in ligne)

    # Supprimer une action parente : ses sous-actions remontent, la dépendance disparaît
    pg.click("[data-action='demander-suppression'][data-table='Actions'][data-id='2']")
    pg.click("[data-action='supprimer'][data-table='Actions'][data-id='2']")
    pg.wait_for_timeout(300)
    ok("suppression : sous-actions conservées", pg.locator(".sp-plan__intitule:has-text('Écrire la première version')").count() == 1)
    ligne = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.textContent.includes('Livret validé')).textContent")
    ok("suppression : dépendance retirée", "attente" not in ligne.lower())

    pg.locator("label[for='m-plan-kanban']").click()
    pg.wait_for_timeout(200)
    ok("kanban : 4 colonnes", pg.locator(".sp-colonne").count() == 4)
    col_a_faire = pg.locator(".sp-colonne[data-drop-valeur='À faire'] .sp-ticket")
    avant_ec = pg.locator(".sp-colonne[data-drop-valeur='En cours'] .sp-ticket").count()
    ok("kanban : sous-actions avec leur parent", pg.locator(".sp-ticket__parent").count() >= 3)
    pg.screenshot(path=OUT + "-kanban.png", full_page=True)
    col_a_faire.first.locator("button[data-valeur='En cours']").click()
    pg.wait_for_timeout(300)
    ok("kanban : bouton déplace la carte",
       pg.locator(".sp-colonne[data-drop-valeur='En cours'] .sp-ticket").count() == avant_ec + 1)
    ok("kanban : alerte de succès", pg.locator(".fr-alert--success").count() == 1)
    src = pg.locator(".sp-colonne[data-drop-valeur='En cours'] .sp-ticket").first
    dst = pg.locator(".sp-colonne[data-drop-valeur='Fait']")
    avant = dst.locator(".sp-ticket").count()
    src.drag_to(dst, target_position={"x": 40, "y": 20})
    pg.wait_for_timeout(300)
    ok("kanban : glisser-déposer", pg.locator(".sp-colonne[data-drop-valeur='Fait'] .sp-ticket").count() == avant + 1)

    pg.locator("label[for='m-plan-chronologie']").click()
    pg.wait_for_timeout(200)
    ok("chronologie : barres", pg.locator(".sp-gantt__barre").count() == 7, pg.locator(".sp-gantt__barre").count())
    ok("chronologie : jalons", pg.locator(".sp-gantt__jalon--cle").count() == 3, pg.locator(".sp-gantt__jalon--cle").count())
    ok("chronologie : repère aujourd'hui", pg.locator(".sp-gantt__jour").count() >= 1)
    ok("chronologie : graduation des mois", pg.locator(".sp-gantt__mois").count() >= 4)
    pg.screenshot(path=OUT + "-gantt.png", full_page=True)

    # Rétroplanning depuis le jalon final, puis décalage en chaîne
    pg.goto(BASE + "/#/projet/1")
    pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_timeout(1000)
    pg.locator("[data-action=onglet][data-cible=plan]").click()
    pg.locator("label[for='m-plan-liste']").click()
    pg.wait_for_timeout(200)
    pg.click("[data-action='retro'][data-id='13']")
    pg.wait_for_timeout(200)
    ok("rétroplanning : panneau", pg.locator(".sp-retro").count() == 1)
    ok("rétroplanning : prérequis et sous-actions remontés", pg.locator(".sp-retro tbody tr").count() >= 8, pg.locator(".sp-retro tbody tr").count())
    ok("rétroplanning : jalon intermédiaire présent", pg.locator(".sp-retro tbody tr:has-text('Livret validé')").count() == 1)
    pg.screenshot(path=OUT + "-retroplanning.png", full_page=True)
    pg.click("[data-action='appliquer-retro']")
    pg.wait_for_timeout(300)
    ok("rétroplanning : appliqué", "Rétroplanning appliqué" in pg.locator(".fr-alert--success").inner_text())
    ligne = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.textContent.includes('Livret validé')).querySelector('.sp-plan__dates').textContent")
    ok("rétroplanning : le jalon intermédiaire garde sa date", ligne.strip() == "15/12/2026", ligne)
    pg.click("[data-action='editer-action'][data-id='10']")
    pg.wait_for_timeout(200)
    fin = pg.input_value("#ed-fin-10")
    import datetime
    nouvelle = (datetime.date.fromisoformat(fin) + datetime.timedelta(days=7)).isoformat()
    pg.fill("#ed-fin-10", nouvelle)
    pg.locator("#ed-fin-10").dispatch_event("change")
    pg.wait_for_timeout(200)
    ok("décalage : proposé", "Repousser aussi de 7 jours" in pg.locator(".sp-decalage").inner_text())
    avant = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.querySelector('.sp-plan__intitule') && t.querySelector('.sp-plan__intitule').textContent === 'Mettre en page').querySelector('.sp-plan__dates').textContent")
    pg.click("form[data-form='edit-action'] button[type='submit']")
    pg.wait_for_timeout(300)
    apres = pg.evaluate("[...document.querySelectorAll('.sp-plan tr')].find(t => t.querySelector('.sp-plan__intitule') && t.querySelector('.sp-plan__intitule').textContent === 'Mettre en page').querySelector('.sp-plan__dates').textContent")
    ok("décalage : l'action suivante repoussée", avant != apres and "repoussée de 7 jours" in pg.locator(".fr-alert--success").inner_text(), (avant, apres))

    # Projet 3 : action avec seulement une date de fin -> losange, plus un vrai jalon
    pg.goto(BASE + "/#/projet/3")
    pg.wait_for_timeout(300)
    pg.locator("[data-action=onglet][data-cible=plan]").click()
    pg.wait_for_timeout(200)
    pg.locator("label[for='m-plan-chronologie']").click()
    pg.wait_for_timeout(200)
    ok("chronologie : losanges du projet 3", pg.locator(".sp-gantt__jalon").count() == 2, pg.locator(".sp-gantt__jalon").count())

    # Journal
    pg.goto(BASE + "/#/projet/1")
    pg.wait_for_timeout(300)
    pg.locator("[data-action=onglet][data-cible=journal]").click()
    nb = pg.locator(".sp-journal li").count()
    pg.fill("#j-message", "Test automatique du journal")
    pg.click("form[data-form='journal'] button[type='submit']")
    pg.wait_for_timeout(300)
    ok("journal : publication", pg.locator(".sp-journal li").count() == nb + 1)

    # Documents
    pg.locator("[data-action=onglet][data-cible=documents]").click()
    pg.fill("#d-titre", "Doc test")
    pg.fill("#d-lien", "javascript:alert(1)")
    pg.click("form[data-form='document'] button[type='submit']")
    pg.wait_for_timeout(200)
    ok("documents : lien non https refusé, sous le champ", pg.locator(".fr-input-group--error #d-lien").count() == 1)
    pg.fill("#d-lien", "https://exemple.fr/doc")
    pg.click("form[data-form='document'] button[type='submit']")
    pg.wait_for_timeout(300)
    ok("documents : ajout", pg.locator("a[href='https://exemple.fr/doc']").count() == 1)
    pg.locator("button[data-action='demander-suppression'][data-table='Documents']").last.click()
    pg.locator("button[data-action='supprimer']").click()
    pg.wait_for_timeout(300)
    ok("documents : suppression avec confirmation", pg.locator("a[href='https://exemple.fr/doc']").count() == 0)

    # Déclaration : porteur pré-rempli, ajout d'une personne absente
    pg.goto(BASE + "/#/nouveau")
    pg.wait_for_timeout(300)
    ok("déclaration : je suis porteur par défaut", pg.locator("#p-porteurs").locator("xpath=..").locator(".fr-tag").count() == 1)
    ok("déclaration : email (ou son absence) dans la liste", "— sans email" in pg.locator("#p-porteurs").inner_text())
    pg.click("button[data-action='ouvrir-ajout'][data-champ='Porteurs']")
    pg.fill("#aj-nom-Porteurs", "Test Doublon")
    pg.fill("#aj-email-Porteurs", "vous@exemple.fr")
    pg.click("button[data-action='creer-personne'][data-champ='Porteurs']")
    pg.wait_for_timeout(200)
    ok("ajout personne : email déjà utilisé signalé", "déjà celle de" in pg.locator(".sp-nouvelle-personne").inner_text())
    pg.click("button[data-action='fermer-ajout']")
    pg.click("button[data-action='ouvrir-ajout'][data-champ='Porteurs']")
    pg.fill("#aj-nom-Porteurs", "EXEMPLE Camille")
    pg.click("button[data-action='creer-personne'][data-champ='Porteurs']")
    pg.wait_for_timeout(200)
    ok("ajout personne : doublon signalé", pg.locator(".sp-nouvelle-personne .fr-alert--warning").count() == 1)
    pg.fill("#aj-nom-Porteurs", "NOUVELLE Personne")
    ok("ajout personne : email proposé", pg.input_value("#aj-email-Porteurs") == "personne.nouvelle@exemple.fr", pg.input_value("#aj-email-Porteurs"))
    pg.click("button[data-action='creer-personne'][data-champ='Porteurs']")
    pg.wait_for_timeout(300)
    ok("ajout personne : créée et ajoutée aux porteurs",
       "NOUVELLE Personne" in pg.locator("#p-porteurs").locator("xpath=..").inner_text())
    pg.click("button[data-action='retirer'][data-champ='Porteurs']:has-text('NOUVELLE Personne')")
    pg.wait_for_timeout(100)
    pg.click("form[data-form='projet'] button[type='submit']")
    pg.wait_for_timeout(200)
    ok("déclaration : champs obligatoires signalés, sous les champs", pg.locator(".fr-error-text").count() >= 1 and pg.evaluate("document.activeElement.id") == "p-titre")
    pg.fill("#p-titre", "Projet de test")
    pg.select_option("#p-structure", index=1)
    pg.select_option("#p-porteurs", index=1)
    pg.wait_for_timeout(100)
    pg.click("[data-action=fiche-complete]"); pg.wait_for_timeout(200)
    ok("fiche complète : saisie de la déclaration courte gardée", pg.input_value("#p-titre") == "Projet de test" and pg.locator("#p-structure").input_value() != "")
    pg.fill("#p-echeance", "2027-03-31")
    pg.click("form[data-form='projet'] button[type='submit']")
    pg.wait_for_timeout(400)
    ok("déclaration : redirige vers la fiche", "#/projet/" in pg.url, pg.url)
    ok("déclaration : titre affiché", pg.locator("h1").inner_text() == "Projet de test")

    # « Ce n'est pas moi » : membre de l'équipe (signalement) puis porteur (retrait)
    pg.goto(BASE + "/#/projet/3")
    pg.wait_for_timeout(300)
    pg.click("button[data-action='pas-moi']")
    pg.click("button[data-action='confirmer-pas-moi']")
    pg.wait_for_timeout(300)
    ok("pas moi (équipe) : signalement confirmé", "journal" in pg.locator(".fr-alert--success").inner_text())
    pg.goto(BASE + "/#/projet/1")
    pg.wait_for_timeout(300)
    pg.click("button[data-action='pas-moi']")
    pg.click("button[data-action='confirmer-pas-moi']")
    pg.wait_for_timeout(300)
    ok("pas moi (porteur) : retiré", "retiré" in pg.locator(".fr-alert--success").inner_text()
       and "Camille" not in pg.locator(".sp-infos").inner_text())
    pg.locator("[data-action=onglet][data-cible=journal]").click()
    ok("pas moi : message au journal", pg.locator(".sp-journal li:has-text('ajout fait par erreur')").count() == 1)

    # Vue d'ensemble
    pg.goto(BASE + "/#/pilotage")
    pg.wait_for_timeout(400)
    ok("pilotage : 4 chiffres clés", pg.locator(".lab-chiffre").count() == 4)
    ok("pilotage : kanban des phases (6 colonnes)", pg.locator(".sp-colonne").count() == 6, pg.locator(".sp-colonne").count())
    ok("pilotage : projets à relancer", pg.locator("h2:has-text('Projets à relancer')").count() == 1)
    ok("pilotage : calendrier", pg.locator(".sp-gantt").count() == 1)
    ok("pilotage : répartition", pg.locator("h2:has-text('Répartition par structure')").count() == 1)
    pg.screenshot(path=OUT + "-pilotage.png", full_page=True)
    nb_cartes = pg.locator(".sp-ticket").count()
    pg.locator("button[data-action='filtrer-structure']").first.click()
    pg.wait_for_timeout(300)
    ok("pilotage : filtre par structure depuis la répartition",
       pg.locator("#pf-structure").input_value() != "" and pg.locator(".sp-ticket").count() <= nb_cartes)
    pg.click("label[for='pf-archives']")
    pg.wait_for_timeout(200)
    ok("pilotage : colonne Clos avec les archives", pg.locator(".sp-colonne[data-drop-valeur='Clos']").count() == 1)

    # Thème sombre
    pg.locator(".pd-theme select:visible").first.select_option("dark")
    pg.wait_for_timeout(200)
    ok("thème sombre appliqué", pg.evaluate("document.documentElement.getAttribute('data-fr-theme')") == "dark")
    pg.screenshot(path=OUT + "-pilotage-sombre.png", full_page=True)
    pg.locator(".pd-theme select:visible").first.select_option("auto")

    # Base vide
    pg2 = b.new_page(viewport={"width": 1280, "height": 800})
    suivre(pg2, "vide")
    pg2.route("**/donnees-fictives/exemple.json", lambda r: r.fulfill(
        status=200, content_type="application/json",
        body=json.dumps({t: [] for t in ["Structures", "Personnes", "Projets", "Actions", "Journal", "Documents"]})))
    pg2.goto(BASE + "/", wait_until="networkidle")
    pg2.wait_for_timeout(300)
    ok("base vide : message adapté", pg2.locator("text=Aucun projet déclaré pour l'instant").count() == 1)
    pg2.goto(BASE + "/#/pilotage")
    pg2.wait_for_timeout(300)
    ok("base vide : vue d'ensemble sans erreur", pg2.locator("text=Aucun projet déclaré pour l'instant").count() == 1)
    pg2.close()

    # ------------------------------------------------- mode Grist simulé (iframe)
    donnees = dates_en_secondes(json.load(open(__import__("os").path.join(__import__("os").path.dirname(__file__), "..", "donnees-fictives", "exemple.json"), encoding="utf-8")))
    donnees.pop("_avertissement", None)
    pg3 = b.new_page(viewport={"width": 1280, "height": 900})
    suivre(pg3, "grist")
    pg3.route("https://docs.getgrist.com/grist-plugin-api.js",
              lambda r: r.fulfill(status=200, content_type="application/javascript", body=STUB_GRIST))
    hote = ("<!DOCTYPE html><html><body style='margin:0'><script>window.__TABLES__=%s;window.__REFUS__=['Projets:2'];</script>"
            "<iframe id='w' src='/' style='width:1260px;height:880px;border:0'></iframe></body></html>") % json.dumps(donnees)
    pg3.route(BASE + "/hote.html", lambda r: r.fulfill(status=200, content_type="text/html", body=hote))
    pg3.goto(BASE + "/hote.html")
    pg3.wait_for_timeout(1500)
    fr = pg3.frame_locator("#w")
    ok("grist : accès complet demandé", pg3.evaluate("window.__READY__ && window.__READY__.requiredAccess") == "full")
    ok("grist : pas de bandeau démo", fr.locator("#sp-demo").is_hidden())
    ok("grist : cartes chargées depuis fetchTable", fr.locator(".fr-card").count() >= 3, fr.locator(".fr-card").count())
    # écriture autorisée : déplacement d'une action
    frame = pg3.frame(url=lambda u: u == BASE + "/" or u.startswith(BASE + "/#"))
    frame.evaluate("location.hash = '#/projet/1'")
    pg3.wait_for_timeout(300)
    fr.locator("[data-action=onglet][data-cible=plan]").click()
    fr.locator("label[for='m-plan-kanban']").click()
    pg3.wait_for_timeout(200)
    fr.locator(".sp-colonne[data-drop-valeur='À faire'] .sp-ticket button[data-valeur='En cours']").first.click()
    pg3.wait_for_timeout(500)
    actions = pg3.evaluate("window.__ACTIONS__ || []")
    ok("grist : UpdateRecord envoyé", any(a[0] == "UpdateRecord" and a[1] == "Actions" and a[3].get("Etat") == "En cours" for a in actions), actions)
    ok("grist : mode kanban conservé après rechargement", fr.locator(".sp-colonne").count() == 4)
    # écriture refusée par les droits
    frame.evaluate("location.hash = '#/pilotage'")
    pg3.wait_for_timeout(300)
    fr.locator(".sp-ticket[data-drag='Projets:2'] button[data-action='deplacer']").last.click()
    pg3.wait_for_timeout(400)
    alerte = fr.locator(".fr-alert--error")
    ok("grist : refus de droits expliqué", alerte.count() == 1 and "droits" in alerte.inner_text(), alerte.count())
    # format des RefList à l'écriture
    frame.evaluate("location.hash = '#/nouveau'")
    pg3.wait_for_timeout(300)
    fr.locator("#p-titre").fill("Projet Grist")
    fr.locator("#p-structure").select_option(index=1)
    fr.locator("#p-porteurs").select_option(index=1)
    pg3.wait_for_timeout(100)
    fr.locator("form[data-form='projet'] button[type='submit']").first.click()
    pg3.wait_for_timeout(500)
    actions = pg3.evaluate("window.__ACTIONS__ || []")
    ajout = [a for a in actions if a[0] == "AddRecord" and a[1] == "Projets"]
    ok("grist : RefList encodée ['L', …]", bool(ajout) and ajout[-1][3]["Porteurs"][0] == "L", ajout[-1][3]["Porteurs"] if ajout else None)
    pg3.screenshot(path=OUT + "-grist.png")

    def ouvrir_grist(nom, tables, refus, moi):
        page = b.new_page(viewport={"width": 1280, "height": 900})
        suivre(page, nom)
        page.route("https://docs.getgrist.com/grist-plugin-api.js",
                   lambda r: r.fulfill(status=200, content_type="application/javascript", body=STUB_GRIST))
        h = ("<!DOCTYPE html><html><body style='margin:0'><script>window.__TABLES__=%s;window.__REFUS__=%s;window.__MOI__=%s;</script>"
             "<iframe id='w' src='/' style='width:1260px;height:880px;border:0'></iframe></body></html>") % (
            json.dumps(tables), json.dumps(refus), json.dumps(moi))
        page.route(BASE + "/hote-" + nom + ".html", lambda r: r.fulfill(status=200, content_type="text/html", body=h))
        page.goto(BASE + "/hote-" + nom + ".html")
        page.wait_for_timeout(1500)
        return page, page.frame_locator("#w")

    import copy
    # Nouvel agent : compte créé, redirection vers « Qui êtes-vous ? », rattachement
    t4 = copy.deepcopy(donnees); t4["Comptes"] = []
    pg4, fr4 = ouvrir_grist("nouveau", t4, [], "nouveau@exemple.fr")
    act4 = pg4.evaluate("window.__ACTIONS__ || []")
    ok("nouvel agent : ligne Comptes créée", any(a[0] == "AddRecord" and a[1] == "Comptes" for a in act4), act4)
    ok("nouvel agent : plus de redirection vers « Qui êtes-vous ? »", fr4.locator("h1:has-text('Qui êtes-vous')").count() == 0)
    ok("nouvel agent : invité à créer son profil, sans y être forcé", fr4.locator("a[href='#/profil']").count() >= 1)
    fr4.locator("a[href='#/profil']").first.click()
    ok("nouvel agent : son adresse affichée sur « Mon profil »", "nouveau@exemple.fr" in fr4.locator("#sp-app").inner_text())
    ok("nouvel agent : plus de rattachement manuel", fr4.locator("button[data-action='rattacher']").count() == 0)
    pg4.screenshot(path=OUT + "-profil.png", full_page=True)
    pg4.close()

    # Agent ajouté par un collègue avec son email : reconnu sans rien faire
    t7 = copy.deepcopy(donnees); t7["Comptes"] = []
    for x in t7["Personnes"]:
        if x["id"] == 2: x["Email"] = "dominique@exemple.fr"
    pg7, fr7 = ouvrir_grist("reconnu", t7, [], "dominique@exemple.fr")
    ok("agent ajouté par email : reconnu à la connexion", "Dominique Exemple" in fr7.locator(".sp-nav__profil").inner_text())
    pg7.close()

    # Nouvel agent qui crée son profil (alerte doublon puis création)
    t5 = copy.deepcopy(donnees); t5["Comptes"] = []
    pg5, fr5 = ouvrir_grist("creation", t5, [], "claire@exemple.fr")
    ok("adresse sans prénom.nom : pas de profil automatique, pas de redirection",
       fr5.locator(".sp-cartes, h1").first.is_visible() and "#/profil" not in pg5.evaluate("location.href") and fr5.locator("#pr-nom").count() == 0)
    fr5.locator("a[href='#/profil']").first.click()
    fr5.locator("#pr-nom").fill("Exemple Camille")
    fr5.locator("#pr-structure").select_option(index=1)
    fr5.locator("form[data-form='mon-profil'] button[type='submit']").click()
    pg5.wait_for_timeout(300)
    ok("création profil : doublon signalé", fr5.locator(".fr-alert--warning").count() == 1)
    fr5.locator("#pr-nom").fill("MARTIN Claire")
    fr5.locator("form[data-form='mon-profil'] button[type='submit']").click()
    pg5.wait_for_timeout(600)
    act5 = pg5.evaluate("window.__ACTIONS__ || []")
    ok("création profil : Personnes puis Comptes",
       any(a[0] == "AddRecord" and a[1] == "Personnes" and a[3].get("Nom") == "MARTIN Claire" for a in act5)
       and any(a[0] == "UpdateRecord" and a[1] == "Comptes" and a[3].get("Profil") for a in act5), act5)
    ok("création profil : confirmation", fr5.locator(".fr-alert--success").count() == 1)
    pg5.close()

    # Adresse prénom.nom : le profil est créé tout seul, sans passer par un écran
    t8 = copy.deepcopy(donnees); t8["Comptes"] = []
    pg8, fr8 = ouvrir_grist("auto", t8, [], "sophie.durand@exemple.fr")
    pg8.wait_for_timeout(900)
    act8 = pg8.evaluate("window.__ACTIONS__ || []")
    ok("profil automatique : Personnes « DURAND Sophie » puis Comptes",
       any(a[0] == "AddRecord" and a[1] == "Personnes" and a[3].get("Nom") == "DURAND Sophie" for a in act8)
       and any(a[0] == "UpdateRecord" and a[1] == "Comptes" and a[3].get("Profil") for a in act8), act8)
    ok("profil automatique : aucun écran « Qui êtes-vous ? »", fr8.locator("#pr-nom").count() == 0 and "#/profil" not in pg8.evaluate("location.href"))
    pg8.close()

    # Lecteur : Grist refuse la ligne Comptes
    t6 = copy.deepcopy(donnees); t6["Comptes"] = []
    pg6, fr6 = ouvrir_grist("lecteur", t6, ["Comptes"], "lecteur@exemple.fr")
    ok("lecteur : pas de redirection", fr6.locator("h1:has-text('Banque des projets')").count() == 1)
    ok("lecteur : pas de lien « Mon profil »", fr6.locator(".sp-nav__profil").count() == 0)
    pg6.frame(url=lambda u: u == BASE + "/" or u.startswith(BASE + "/#")).evaluate("location.hash = '#/nouveau'")
    pg6.wait_for_timeout(300)
    ok("lecteur : pas d'ajout de personne", fr6.locator("button[data-action='ouvrir-ajout']").count() == 0)
    pg6.close()
    b.close()

print("\n".join(resultats))
print("\n%d/%d tests réussis" % (sum(r.startswith("OK") for r in resultats), len(resultats)))
print("\n".join(erreurs) or "aucune erreur JavaScript")
