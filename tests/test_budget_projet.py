"""Bloc « Budget du projet » dans la synthèse (lecture seule de la table Budgets de grist-budget).
Serveur attendu : la racine du dépôt sur PORT (par défaut 8766). API Grist simulée : tests/grist-mock.js.
Lancer : PORT=8766 python3 tests/test_budget_projet.py"""
import os, sys, json
from playwright.sync_api import sync_playwright
PORT = os.environ.get('PORT', '8766')
BASE = f'http://localhost:{PORT}'
ICI = os.path.dirname(os.path.abspath(__file__))
ok = ko = 0
ESPACES = {0x202f: ' ', 0xa0: ' '}  # espaces insécables du format monétaire
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + (' — ' + str(detail) if detail and not cond else '')); ok += bool(cond); ko += (not cond)
MOCK = open(os.path.join(ICI, 'grist-mock.js')).read()
HOTE = '<!DOCTYPE html><html><body style="margin:0"><iframe id="w" style="width:100%;height:100vh;border:0"></iframe><script>window.charger=function(u){document.getElementById("w").src=u;};</script></body></html>'
SCHEMA = json.load(open(os.path.join(os.path.dirname(ICI), 'schema.json')))

def document(budgets=None):
    t = {}
    for nom, cols in SCHEMA['tables'].items():
        c = {x['id']: {'type': x['type'], 'isFormula': bool(x.get('isFormula')), 'formula': x.get('formula', '')} for x in cols}
        t[nom] = {'colonnes': c, 'lignes': []}
    t['Projets']['lignes'] = [{'id': 1, 'Titre': 'Projet A', 'Phase': 'Cadrage', 'Etat': 'En cours', 'Visibilite': 'Ouvert'}, {'id': 2, 'Titre': 'Projet B', 'Etat': 'En cours', 'Visibilite': 'Ouvert'}]
    if budgets is not None:
        t['Budgets'] = {'colonnes': {k: {'type': 'Any'} for k in ['Intitule', 'Projet', 'Volet', 'Exercice', 'Montant_alloue', 'Engage', 'Paye', 'Public_montant', 'Public_realise']}, 'lignes': budgets}
    return t

def ouvrir(b, tables):
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.route('**/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg.route(f'{BASE}/__hote.html', lambda r: r.fulfill(status=200, content_type='text/html', body=HOTE))
    pg.goto(f'{BASE}/__hote.html')
    pg.evaluate('([m,u]) => { window.MOCK = m; charger(u); }', [{'tables': tables, 'table': 'Projets', 'utilisateur': {'email': 'test@exemple.fr', 'nom': 'Test'}}, '/index.html#/projet/1'])
    pg.wait_for_timeout(1800)
    return pg, pg.frame_locator('#w'), err

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])

    # Démonstration : un budget de l'équipe, un budget communiqué seulement
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto(BASE + '/#/projet/1'); pg.wait_for_selector('.sp-infos')
    bloc = pg.locator('.sp-synthese-budget')
    x = bloc.inner_text().translate(ESPACES) if bloc.count() else ''
    verifier('démonstration : bloc « Budget du projet »', bloc.count() == 1 and bloc.locator('li').count() == 2, x)
    verifier('démonstration : détail pour l\'équipe', '12 000 € alloués' in x and '6 300 € engagés' in x and '29 % payé' in x)
    verifier('démonstration : montant communiqué seulement hors équipe', '4 500 € mobilisés (montant communiqué)' in x)
    verifier('démonstration : volet du budget', 'Livret d\'accueil' in x)
    verifier('démonstration : synthèse des volets inchangée', pg.locator('.sp-volets__resume li').count() == 3)
    pg.goto(BASE + '/#/projet/2'); pg.wait_for_selector('.sp-infos')
    verifier('démonstration : pas de bloc pour un projet sans budget', pg.locator('.sp-synthese-budget').count() == 0)
    verifier('démonstration : aucune erreur', not err, err); pg.close()

    # Document sans grist-budget : aucun bloc, aucune erreur
    pg, f, err = ouvrir(b, document(None))
    verifier('sans table Budgets : pas de bloc', f.locator('.sp-infos').count() == 1 and f.locator('.sp-synthese-budget').count() == 0)
    verifier('sans table Budgets : aucune erreur', not err, err)
    verifier('sans table Budgets : la table n\'est pas créée', 'Budgets' not in pg.evaluate('Object.keys(window.MOCK.tables)')); pg.close()

    # Document avec grist-budget : dépassement, budget d'une autre équipe, budget d'un autre projet
    pg, f, err = ouvrir(b, document([
        {'id': 1, 'Intitule': 'Atelier', 'Projet': 1, 'Exercice': 2026, 'Montant_alloue': 1000, 'Engage': 1200, 'Paye': 500},
        {'id': 2, 'Intitule': 'Impression', 'Projet': 1, 'Exercice': 2026, 'Montant_alloue': 2000, 'Engage': 0, 'Paye': 0},
        {'id': 3, 'Intitule': 'Salle', 'Projet': 1, 'Montant_alloue': ['C'], 'Engage': ['C'], 'Paye': ['C'], 'Public_montant': 800, 'Public_realise': 400},
        {'id': 4, 'Intitule': 'Autre projet', 'Projet': 2, 'Montant_alloue': 9999, 'Engage': 0, 'Paye': 0}]))
    x = f.locator('.sp-synthese-budget').inner_text().translate(ESPACES)
    verifier('Grist : budgets du projet seulement', f.locator('.sp-synthese-budget li').count() == 3 and 'Autre projet' not in x, x)
    verifier('Grist : total des budgets de l\'équipe', '3 000 € alloués, 1 200 € engagés, 500 € payés sur les 2 budgets' in x, x)
    verifier('Grist : dépassement signalé en texte', 'au-delà de l\'enveloppe' in x)
    verifier('Grist : budget d\'une autre équipe, montant communiqué', '800 € mobilisés (montant communiqué)' in x and '50 % réalisé' in x)
    verifier('Grist : lecture seule, aucun bouton dans le bloc', f.locator('.sp-synthese-budget button').count() == 0)
    av = pg.evaluate('window.MOCK.tables.Budgets.lignes')
    verifier('Grist : table Budgets non modifiée', len(av) == 4)
    verifier('Grist : aucune erreur', not err, err); pg.close()
    b.close()
print(f'{ok} OK, {ko} échec(s)'); sys.exit(1 if ko else 0)
