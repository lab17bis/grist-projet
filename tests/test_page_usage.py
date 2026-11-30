"""Page d'usage : l'outil sort de la coque des réglages ; ses boutons doivent rester actifs.
Serveur : python3 -m http.server 8766 à la racine du dépôt."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8766"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1200, 'height': 900})
    pg.goto(BASE + "/")
    pg.wait_for_selector("#sp-app")
    pg.wait_for_timeout(1500)
    pg.evaluate("document.body.appendChild(document.getElementById('sp-app'))")  # comme la page d'usage
    pg.get_by_text('Déclarer un projet').first.click()
    pg.wait_for_timeout(600)
    h = pg.evaluate("location.hash")
    ok = h == "#/nouveau"
    print(("OK" if ok else "ÉCHEC") + " page d'usage : « Déclarer un projet » répond (hash %r)" % h)
    b.close()
    raise SystemExit(0 if ok else 1)
