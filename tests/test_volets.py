"""Volets d'un projet, visibilité « Fiche seule », usage « Catalogue », et mise à jour d'un document d'une version précédente.
Serveur attendu : la racine du dépôt sur PORT (par défaut 8766). API Grist simulée : tests/grist-mock.js.
Lancer : PORT=8766 python3 tests/test_volets.py"""
import os, sys, json, copy
from playwright.sync_api import sync_playwright
PORT = os.environ.get('PORT', '8766')
BASE = f'http://localhost:{PORT}'
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + (' — ' + str(detail) if detail and not cond else '')); ok += bool(cond); ko += (not cond)
MOCK = open(os.environ.get('MOCK', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grist-mock.js'))).read()
HOTE = '<!DOCTYPE html><html><body style="margin:0"><iframe id="w" style="width:100%;height:100vh;border:0"></iframe><script>window.charger=function(u){document.getElementById("w").src=u;};</script></body></html>'
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = json.load(open(os.path.join(RACINE, 'schema.json')))

def ancien_document():
    """Document installé par une version précédente : sans Volets, sans Actions.Volet, anciennes formules et règles."""
    tables = {}
    for t, cols in SCHEMA['tables'].items():
        if t in ('Volets', 'Indicateurs'): continue
        c = {}
        for x in cols:
            if t == 'Actions' and x['id'] == 'Volet': continue
            d = {'type': x['type'], 'isFormula': bool(x.get('isFormula')), 'formula': x.get('formula', ''), 'label': x.get('label', x['id'])}
            if x.get('widgetOptions'): d['widgetOptions'] = json.dumps(x['widgetOptions'])
            c[x['id']] = d
        tables[t] = {'colonnes': c, 'lignes': []}
    tables['Actions']['colonnes']['Contributeurs']['formula'] = 'list($Projet.Contributeurs)'
    tables['Actions']['colonnes']['Contributeurs']['label'] = 'Droits de contribution (calculé)'
    tables['Projets']['colonnes']['Visibilite']['widgetOptions'] = json.dumps({'choices': ['Ouvert', 'Restreint']})
    tables['Projets']['lignes'] = [{'id': 1, 'Titre': 'Projet A', 'Phase': 'Cadrage', 'Etat': 'En cours', 'Visibilite': 'Ouvert'}]
    tables['Actions']['lignes'] = [{'id': 1, 'Projet': 1, 'Intitule': 'Action 1', 'Etat': 'À faire', 'Type': 'Action'}]
    res = [r for r in SCHEMA['acl']['resources'] if r['tableId'] not in ('Volets', 'Indicateurs')]
    ids = {r['id'] for r in res}
    regles = []
    for i, r in enumerate(SCHEMA['acl']['rules']):
        if r['resource'] not in ids or str(r.get('memo', '')).startswith('Projet en fiche seule'): continue
        if not (r.get('aclFormula') or r.get('permissionsText')): continue
        regles.append({'id': i + 1, 'resource': r['resource'], 'aclFormula': r.get('aclFormula', ''), 'permissionsText': r.get('permissionsText', ''),
                       'rulePos': r.get('rulePos', 0), 'memo': r.get('memo', ''), 'userAttributes': ''})
    return tables, {'res': copy.deepcopy(res), 'regles': regles}

def ouvrir(b, tables, acl):
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.route('**/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg.route(f'{BASE}/__hote.html', lambda r: r.fulfill(status=200, content_type='text/html', body=HOTE))
    pg.goto(f'{BASE}/__hote.html')
    pg.evaluate('([m,u]) => { window.MOCK = m; charger(u); }', [{'tables': tables, 'acl': acl, 'table': 'Projets', 'utilisateur': {'email': 'test@exemple.fr', 'nom': 'Test'}}, '/index.html'])
    pg.wait_for_timeout(1500)
    return pg, pg.frame_locator('#w'), err

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    erreurs = []

    # --- Démonstration : volets d'un projet
    pg = b.new_page(viewport={'width': 1280, 'height': 900})
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.goto(BASE + '/#/projet/1'); pg.wait_for_selector('.sp-infos')
    verifier('synthèse : volets du projet avec avancement', pg.locator('.sp-volets__resume li').count() == 3)
    pg.locator("[data-action=onglet][data-cible=plan]").click(); pg.wait_for_timeout(200)
    verifier('plan : trois volets affichés', pg.locator('.sp-volets__liste .sp-volet').count() == 3)
    verifier('plan : volet à écriture réservée signalé', 'modifiable par ses membres' in pg.locator('.sp-volets__liste').inner_text().lower())
    verifier('liste : une rubrique par volet', pg.locator('.sp-plan__groupe').count() == 3, pg.locator('.sp-plan__groupe').all_inner_texts())
    pg.select_option('#f-volet-1', '2'); pg.wait_for_timeout(150)
    verifier('filtre : actions du volet « Livret d\'accueil » seulement', pg.locator('.sp-plan tbody tr').count() == 5 and pg.locator('.sp-plan__groupe').count() == 0, pg.locator('.sp-plan tbody tr').count())
    # Ajout d'une action : rattachée au volet affiché
    pg.fill('#a-intitule', 'Imprimer le livret'); pg.locator('#sp-ajout-action button[type=submit]').click(); pg.wait_for_timeout(200)
    verifier('ajout : nouvelle action rattachée au volet affiché', 'Imprimer le livret' in pg.locator('.sp-plan').inner_text())
    # Nouveau volet
    pg.select_option('#f-volet-1', ''); pg.wait_for_timeout(100)
    pg.locator('[data-action=nouveau-volet]').click(); pg.wait_for_timeout(100)
    pg.fill('[data-form=volet] input.fr-input', 'Communication')
    pg.locator('[data-form=volet] label', has_text='Camille').first.click()
    pg.locator('[data-form=volet] button[type=submit]').click(); pg.wait_for_timeout(200)
    verifier('nouveau volet ajouté', pg.locator('.sp-volets__liste .sp-volet').count() == 4 and 'Communication' in pg.locator('.sp-volets__liste').inner_text())
    # Supprimer un volet : ses actions restent, hors volet
    n_avant = pg.locator('.sp-plan tbody tr:not(.sp-plan__groupe)').count()
    v1 = pg.locator('.sp-volet', has_text='Connaître les besoins')
    v1.locator('[data-action=demander-suppression]').click(); pg.wait_for_timeout(100)
    pg.locator('.sp-volet', has_text='Connaître les besoins').locator('[data-action=supprimer]').click(); pg.wait_for_timeout(200)
    verifier('volet supprimé, actions gardées hors volet', pg.locator('.sp-plan tbody tr:not(.sp-plan__groupe)').count() == n_avant and 'Hors volet' in pg.locator('.sp-plan').inner_text())
    # Kanban : le volet apparaît sur la carte
    pg.locator("label[for='m-plan-kanban']").click(); pg.wait_for_timeout(200)
    verifier('kanban : volet indiqué sur les cartes', "Livret d'accueil" in pg.locator('.sp-kanban').inner_text())
    # Banque : visibilité « Fiche seule »
    pg.goto(BASE + '/#/'); pg.wait_for_selector('.sp-cartes')
    verifier('banque : badge « Fiche seule »', 'fiche seule' in pg.locator('.sp-cartes').inner_text().lower())
    pg.goto(BASE + '/#/projet/3/modifier'); pg.wait_for_timeout(300)
    verifier('formulaire : trois visibilités, « Fiche seule » cochée', pg.locator("input[name=p-visibilite]").count() == 3 and pg.locator('#v-Fiche-seule').is_checked())
    # Usage « Catalogue »
    pg.goto(BASE + '/#/'); pg.wait_for_selector('.sp-cartes')
    pg.locator('.cl-onglets button', has_text='Réglages').click(); pg.wait_for_selector('#rg-usage-catalogue')
    pg.click('label[for=rg-usage-catalogue]'); pg.get_by_role('button', name='Enregistrer').first.click(); pg.wait_for_timeout(200)
    pg.locator('.cl-onglets button', has_text='Aperçu').click(); pg.wait_for_timeout(200)
    pg.goto(BASE + '/#/projet/1'); pg.wait_for_timeout(300)
    verifier('catalogue : fiche de présentation seule', pg.locator(".sp-onglets [role=tab]").count() == 1 and pg.locator('.sp-synthese').count() == 0)
    pg.goto(BASE + '/#/'); pg.wait_for_selector('.sp-cartes')
    verifier('catalogue : pas de « Mon travail »', 'Mon travail' not in pg.locator('.sp-nav').inner_text())
    pg.close()

    # --- Dans Grist : mise à jour d'un document d'une version précédente
    tables, acl = ancien_document()
    nb_regles = len(acl['regles'])
    pg, f, err = ouvrir(b, tables, acl)
    verifier('ancien document : bandeau de nouvelle version (volets)', 'volets dans les projets' in f.locator('body').inner_text())
    f.get_by_role('button', name='Mettre à jour le document').click(); pg.wait_for_timeout(3000)
    M = pg.evaluate('window.MOCK')
    d, a = M['tables'], M['acl']
    verifier('table Volets créée avec ses colonnes et formules', 'Volets' in d and all(c in d['Volets']['colonnes'] for c in ['Projet', 'Nom', 'Responsables', 'Membres', 'Ecriture_reservee', 'Acces', 'Lecteurs', 'Equipe_volet']))
    verifier('Actions.Volet ajoutée, données gardées', 'Volet' in d['Actions']['colonnes'] and d['Actions']['lignes'][0]['Intitule'] == 'Action 1')
    verifier('droits des actions : selon le volet, colonne non renommée', 'Contributeurs' in d['Actions']['colonnes'] and 'Ecriture_reservee' in d['Actions']['colonnes']['Contributeurs']['formula'])
    verifier('visibilité : « Fiche seule » ajoutée aux choix', 'Fiche seule' in json.loads(d['Projets']['colonnes']['Visibilite']['widgetOptions'])['choices'])
    rv = [r for r in a['res'] if r['tableId'] == 'Volets']
    regv = [r for r in a['regles'] if any(x['id'] == r['resource'] for x in rv)]
    verifier('règles d\'accès des volets posées', len(rv) == 2 and len(regv) == len([r for r in SCHEMA['acl']['rules'] if r['resource'] in (20, 21)]), (len(rv), len(regv)))
    fs = [r for r in a['regles'] if str(r.get('memo', '')).startswith('Projet en fiche seule')]
    verifier('règles « Fiche seule » sur actions, journal, documents (et volets)', len(fs) == (5 if 'Indicateurs' in d else 4), (len(fs), 'Indicateurs' in d))
    def pos(memo, table):
        rid = [x['id'] for x in a['res'] if x['tableId'] == table and x['colIds'] == '*'][0]
        return [r['rulePos'] for r in a['regles'] if r['resource'] == rid and r['memo'].startswith(memo)][0]
    verifier('« Fiche seule » placée après « Projet restreint », avant « Consultation »', pos('Projet restreint', 'Actions') < pos('Projet en fiche seule', 'Actions') < pos('Consultation', 'Actions'))
    verifier('règles existantes intactes', len([r for r in a['regles'] if r['id'] <= nb_regles + 5]) >= nb_regles)
    verifier('aucune erreur dans Grist', not err, err)
    pg.close()

    # Mise à jour : la formule modifiée à la main est gardée
    tables, acl = ancien_document()
    tables['Actions']['colonnes']['Contributeurs']['formula'] = 'list($Projet.Acces)'
    pg, f, err = ouvrir(b, tables, acl)
    f.get_by_role('button', name='Mettre à jour le document').click(); pg.wait_for_timeout(3000)
    verifier('formule personnalisée des droits gardée', pg.evaluate('window.MOCK')['tables']['Actions']['colonnes']['Contributeurs']['formula'] == 'list($Projet.Acces)')
    pg.close()

    verifier('aucune erreur JavaScript (démonstration)', not erreurs, erreurs)
    b.close()
print(f'{ok} OK, {ko} échec(s)'); sys.exit(1 if ko else 0)
