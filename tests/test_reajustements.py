"""Projets : déclaration courte, duplication, charge par responsable.
Lancer un serveur à la racine (python3 -m http.server 8843), puis : python3 tests/test_reajustements.py"""
import os, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom); ok += bool(cond); ko += (not cond)
PORT = os.environ.get('PORT', 8843); BASE = f'http://localhost:{PORT}/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    erreurs = []
    def page(suite='index.html?demo', l=1200, prep=None):
        pg = b.new_page(viewport={'width': l, 'height': 900}, locale='fr-FR'); pg.on('pageerror', lambda e: erreurs.append(str(e)))
        pg.route('https://**', lambda r: r.fulfill(status=200, body='', content_type='application/javascript'))
        if prep: prep(pg)
        pg.goto(BASE + suite); pg.wait_for_timeout(1800); return pg
    actif = lambda pg, k='id': pg.evaluate('k => document.activeElement[k]', k)
    pg = page('index.html?demo#/nouveau')
    verifier('déclaration courte', pg.locator('form[data-form=projet] input:visible, form[data-form=projet] textarea:visible, form[data-form=projet] select:visible').count() <= 10)
    pg.click('form[data-form=projet] [type=submit]'); pg.wait_for_timeout(300)
    verifier('titre obligatoire signalé sous le champ', pg.locator('.fr-error-text').count() >= 1 and actif(pg) == 'p-titre')
    pg.fill('#p-titre', 'Essai'); pg.select_option('#p-structure', index=2)
    if not pg.locator('.sp-puces button').count(): pg.select_option('#p-porteurs', index=1); pg.wait_for_timeout(200)
    pg.click('[value=completer]'); pg.wait_for_timeout(500)
    verifier('déclarer et compléter : fiche entière, titre repris', pg.input_value('#p-titre') == 'Essai' and pg.locator('[data-action=fiche-complete]').count() == 0)
    pg = page('index.html?demo#/projet/1'); titre = pg.locator('h1').inner_text()
    pg.click('[data-action=dupliquer]'); pg.wait_for_timeout(300); pg.click('dialog [type=submit]'); pg.wait_for_timeout(600)
    verifier('duplication : autre fiche, autre titre', '#/projet/1' != pg.url.split('demo')[1] and '#/projet/' in pg.url and pg.locator('h1').inner_text() != titre)
    pg = page('index.html?demo#/pilotage')
    verifier('pilotage : actions par responsable', 'Actions par responsable' in pg.locator('#sp-app').inner_text())
    verifier('aucune erreur JavaScript', not erreurs)
    if erreurs: print(erreurs[:3])
    b.close()
print(f'{ok} OK, {ko} échec(s)'); raise SystemExit(1 if ko else 0)
