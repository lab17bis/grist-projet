"""Vue d'ensemble : phases d'un projet dépliées dans le calendrier ; kanban des projets par phase ou par état (démonstration).
Lancer un serveur à la racine (python3 -m http.server 8766), puis : python3 tests/test_pilotage_phases.py"""
import os
from playwright.sync_api import sync_playwright
BASE = "http://localhost:" + os.environ.get("PORT", "8766")
res, err = [], []
def ok(nom, cond, detail=""): res.append(("OK " if cond else "ÉCHEC ") + nom + (" — " + str(detail) if detail else ""))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(viewport={"width": 1300, "height": 1000})
    pg.on("pageerror", lambda e: err.append(str(e)))
    pg.goto(BASE + "/#/pilotage"); pg.wait_for_selector("#sp-pil-calendrier", timeout=15000)
    # Kanban : par phase par défaut, puis par état
    ok("kanban par phase par défaut", "Projets par phase" in pg.inner_text("#sp-pil-phases") and pg.locator(".sp-colonne[data-drop-champ=Phase]").count() > 0)
    pg.locator("label[for=m-kanban-projets-Etat]").click(); pg.wait_for_timeout(300)
    ok("kanban par état : colonnes d'état", pg.locator(".sp-colonne[data-drop-champ=Etat]").count() >= 3 and "En cours" in pg.inner_text(".sp-kanban"))
    ok("titre suit le choix", "Projets par état" in pg.inner_text("#sp-pil-phases"))
    ok("sélecteur conservé après rendu", pg.locator("#m-kanban-projets-Etat").is_checked())
    pg.locator("label[for=m-kanban-projets-Phase]").click(); pg.wait_for_timeout(300)
    ok("retour par phase", pg.locator(".sp-colonne[data-drop-champ=Phase]").count() > 0)
    # Calendrier : phases dépliables
    n = pg.locator("[data-action=calendrier-phases]").count()
    ok("bouton « Voir les phases » sur les projets du calendrier", n > 0, n)
    ok("rien de déplié au départ", pg.locator(".sp-gantt__detail").count() == 0)
    pg.locator("[data-action=calendrier-phases]").first.click(); pg.wait_for_timeout(300)
    ok("une chronologie s'ouvre sous le projet", pg.locator(".sp-gantt__detail").count() == 1)
    ok("bouton devient « Masquer les phases » (aria-expanded)", pg.locator("[data-action=calendrier-phases]").first.get_attribute("aria-expanded") == "true")
    ok("détail : chronologie ou message vide", pg.locator(".sp-gantt__detail .sp-gantt, .sp-gantt__detail .sp-vide").count() >= 1)
    pg.locator("[data-action=calendrier-phases]").first.click(); pg.wait_for_timeout(300)
    ok("masqué au second clic", pg.locator(".sp-gantt__detail").count() == 0)
    ok("aucune erreur JavaScript", not err, err)
    b.close()
print("\n".join(res)); print(sum(r.startswith("OK") for r in res), "OK,", sum(r.startswith("ÉCHEC") for r in res), "échec(s)")
