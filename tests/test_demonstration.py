"""Réglage « Document de démonstration » : aucune ligne Comptes ni fiche créée pour la personne connectée,
auteur fictif sur ce qui est créé. API Grist simulée (tests/grist-mock.js).
Lancer : PORT=8766 python3 tests/test_demonstration.py"""
import os, sys, json
from playwright.sync_api import sync_playwright
PORT = os.environ.get('PORT', '8766')
BASE = f'http://localhost:{PORT}'
ICI = os.path.dirname(os.path.abspath(__file__))
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + (' — ' + str(detail) if detail and not cond else '')); ok += bool(cond); ko += (not cond)
MOCK = open(os.path.join(ICI, 'grist-mock.js')).read()
HOTE = '<!DOCTYPE html><html><body style="margin:0"><iframe id="w" style="width:100%;height:100vh;border:0"></iframe><script>window.charger=function(u){document.getElementById("w").src=u;};</script></body></html>'
SCHEMA = json.load(open(os.path.join(os.path.dirname(ICI), 'schema.json')))

def document(reglages):
    t = {}
    for nom, cols in SCHEMA['tables'].items():
        t[nom] = {'colonnes': {x['id']: {'type': x['type'], 'isFormula': bool(x.get('isFormula')), 'formula': x.get('formula', '')} for x in cols}, 'lignes': []}
    t['Projets']['colonnes'].setdefault('Config_suivi', {'type': 'Text'})['description'] = json.dumps(reglages)
    t['Projets']['lignes'] = [{'id': 1, 'Titre': 'Projet A', 'Etat': 'En cours', 'Visibilite': 'Ouvert', 'Porteurs': ['L', 2]}]
    t['Personnes']['lignes'] = [{'id': 1, 'Nom': 'Camille Exemple'}, {'id': 2, 'Nom': 'Dominique Exemple'}]
    return t

def ouvrir(b, reglages, page='/index.html'):
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.route('**/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg.route(f'{BASE}/__hote.html', lambda r: r.fulfill(status=200, content_type='text/html', body=HOTE))
    pg.goto(f'{BASE}/__hote.html')
    pg.evaluate('([m,u]) => { window.MOCK = m; charger(u); }', [{'tables': document(reglages), 'table': 'Projets', 'utilisateur': {'email': 'prenom.nom@exemple.fr', 'nom': 'Prénom Nom'}}, page])
    pg.wait_for_timeout(2500)
    return pg, pg.frame_locator('#w'), err
def lignes(pg, t): return pg.evaluate('window.MOCK')['tables'][t]['lignes']

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])

    # Sans le réglage : comportement inchangé (compte et fiche créés)
    pg, f, err = ouvrir(b, {})
    verifier('sans réglage : ligne Comptes créée (comportement inchangé)', len(lignes(pg, 'Comptes')) == 1)
    verifier('sans réglage : aucune erreur', not err, err); pg.close()

    # Document de démonstration
    pg, f, err = ouvrir(b, {'demonstration': True, 'profilDemonstration': 2})
    x = f.locator('body').inner_text()
    verifier('démonstration : aucune ligne Comptes', lignes(pg, 'Comptes') == [])
    verifier('démonstration : aucune fiche créée', len(lignes(pg, 'Personnes')) == 2)
    verifier('démonstration : bandeau explicite, profil fictif choisi', 'Document de démonstration' in x and 'Dominique Exemple' in x)
    verifier('démonstration : « Mon travail » de la personne fictive', f.locator('nav.sp-nav a', has_text='Mon travail').count() == 1)
    verifier('démonstration : pas de lien « Mon profil »', f.locator('.sp-nav__profil').count() == 0)
    pg.close()

    # Création en démonstration : auteur fictif, jamais l'adresse du compte
    pg, f, err = ouvrir(b, {'demonstration': True}, '/index.html#/nouveau')
    f.locator('.sp-ajout-personne').first.click()
    f.locator('[data-ajout=Nom]').first.fill('MARTIN Claire')
    f.locator('[data-ajout=Email]').first.fill('claire.martin@exemple.fr')
    f.locator('[data-action=creer-personne]').first.click(); pg.wait_for_timeout(1500)
    l = [x for x in lignes(pg, 'Personnes') if x.get('Nom') == 'MARTIN Claire']
    if not l: print(lignes(pg, 'Personnes'), f.locator('#sp-app, main').first.inner_text()[:300])
    verifier('démonstration : fiche ajoutée avec un auteur fictif', len(l) == 1 and l[0].get('Cree_par') == 'demonstration@exemple.fr', l)
    verifier('démonstration : l\'adresse du compte n\'apparaît nulle part', 'prenom.nom' not in json.dumps(pg.evaluate('window.MOCK')['tables']))
    verifier('démonstration : profil par défaut = première personne', 'Camille Exemple' in f.locator('body').inner_text())
    verifier('démonstration : aucune erreur', not err, err); pg.close()

    # Réglage dans l'éditeur
    pg, f, err = ouvrir(b, {}, '/index.html#reglages')
    pg.wait_for_timeout(500)
    verifier('réglages : case « Ce document sert de démonstration »', f.locator('#rg-demo').count() == 1 and f.locator('#rg-demo-profil option').count() == 3)
    pg.close()
    b.close()
print(f'{ok} OK, {ko} échec(s)'); sys.exit(1 if ko else 0)
