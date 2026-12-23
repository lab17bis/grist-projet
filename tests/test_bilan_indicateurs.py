"""Bilan de clôture et indicateurs d'un projet ; ajout à un document de la version précédente.
PORT=… python3 tests/test_bilan_indicateurs.py"""
import os, json
from playwright.sync_api import sync_playwright
PORT = os.environ.get('PORT', '8793'); U = f'http://localhost:{PORT}/'
ICI = os.path.dirname(os.path.abspath(__file__))
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
S = json.load(open(os.path.join(ICI, '..', 'schema.json')))
# Règles : la table Indicateurs a les mêmes protections que les autres éléments d'un projet.
res = {r['id']: r for r in S['acl']['resources']}
regles = [r for r in S['acl']['rules'] if res[r['resource']]['tableId'] == 'Indicateurs' and res[r['resource']]['colIds'] == '*']
f = ' ; '.join(r['aclFormula'] + ' → ' + r['permissionsText'] for r in sorted(regles, key=lambda r: r['rulePos']))
verifier('règles : fermé par défaut, sans compte, projet restreint, fiche seule', regles and sorted(regles, key=lambda r: r['rulePos'])[-1]['permissionsText'] == '-CRUDS' and 'not user.IsLoggedIn → -R' in f and '"Restreint"' in f and '"Fiche seule"' in f and 'newRec.Projet != rec.Projet → -U' in f, f)
verifier('nouveautés marquées facultatives', S['facultatives'] == ['Indicateurs'] and all(c.get('facultatif') for c in S['tables']['Projets'] if c['id'] in ('Bilan', 'Reussites', 'Difficultes', 'A_refaire', 'Reutilisable', 'Bilan_catalogue')))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1200, 'height': 900}); erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.goto(U + 'index.html#/projet/4'); pg.wait_for_selector('.sp-bilan'); pg.wait_for_timeout(300)
    t = pg.locator('.sp-bilan').inner_text()
    verifier('bilan : résumé et quatre rubriques', all(x in t for x in ['Le guide est utilisé', 'Ce qui a marché', 'Ce qui a été difficile', 'À refaire autrement', 'Réutilisable']))
    verifier('liens réutilisables nommés et cliquables', pg.locator('.sp-bilan__liste a').all_inner_texts() == ['Guide des écrits', 'Grille de relecture'] and pg.locator('.sp-bilan__liste a').first.get_attribute('rel') == 'noopener noreferrer')
    pg.locator('[data-action=editer-bilan]').click()
    pg.fill('#bi-Reutilisable', 'Piège : javascript:alert(1)\n<b>gras</b>'); pg.fill('#bi-A_refaire', '')
    pg.locator('[for=bi-catalogue]').click(); pg.locator('[data-form=bilan] [type=submit]').click(); pg.wait_for_timeout(400)
    t = pg.locator('.sp-bilan').inner_text()
    verifier('bilan modifié : rubrique vide masquée, texte non interprété, aucun lien dangereux', 'À refaire autrement' not in t and '<b>gras</b>' in t and pg.locator('.sp-bilan__liste a').count() == 0 and 'cette fiche seulement' in t, t)
    pg.goto(U + 'index.html#/projet/1'); pg.wait_for_timeout(500)
    verifier('projet en cours : aucun bilan demandé', pg.locator('.sp-bilan, .sp-bilan-invite').count() == 0)
    # Indicateurs
    ind = pg.locator('.sp-indicateurs')
    t = ind.inner_text().replace('\u00a0', ' ')
    verifier('chemin parcouru, y compris quand la cible est plus basse', '76 % du chemin parcouru' in t and '78 % du chemin parcouru' in t, t)
    pg.locator('[data-action=nouvel-indicateur]').click(); pg.locator('[data-form=indicateur] [type=submit]').click(); pg.wait_for_timeout(200)
    verifier('champs vides signalés sous chaque champ', ind.locator('.fr-error-text, .fr-message--error').count() >= 4, ind.inner_text())
    pg.fill('#in-Nom', 'Agents satisfaits'); pg.fill('#in-Depart', '55'); pg.fill('#in-Cible', '85'); pg.fill('#in-Valeur', '70,9'); pg.fill('#in-Unite', '%')
    pg.locator('[data-form=indicateur] [type=submit]').click(); pg.wait_for_timeout(400)
    verifier('indicateur ajouté, trois au plus', '53 % du chemin parcouru' in ind.inner_text().replace('\u00a0', ' ') and pg.locator('[data-action=nouvel-indicateur]').count() == 0, ind.inner_text())
    pg.locator('[data-action=editer-indicateur]').nth(2).click(); pg.fill('#in-Valeur', '40'); pg.locator('[data-form=indicateur] [type=submit]').click(); pg.wait_for_timeout(400)
    verifier('recul dit en toutes lettres', 'En recul par rapport au départ' in ind.inner_text())
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'\n{ok} OK, {ko} échec(s)')
raise SystemExit(1 if ko else 0)
