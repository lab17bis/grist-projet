"""Document où un autre outil (grist-annuaire) a déjà posé ses règles sur Personnes, Structures et Comptes, et où les règles de
grist-projet manquent : le widget le signale aux propriétaires et pose les siennes sans toucher aux autres.
Table « Indicateurs » créée par quelqu'un d'autre : laissée telle quelle.
Lancer : PORT=8766 python3 tests/test_regles_partagees.py"""
import os
PORT = os.environ.get('PORT', '8766')
SOURCE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test_volets.py'), encoding='utf-8').read()
exec(SOURCE.split('with sync_playwright() as p:')[0])

GEST = 'user.Access in [EDITOR] and user.Annuaire.Gestion_annuaire'
AUTRES = {'Personnes': [('user.Access in [OWNER]', '+CRUDS', 'Propriétaires : tout'), (GEST, '+CRUD', 'Gestionnaires de l’annuaire : toutes les fiches'),
                        ('user.Access in [EDITOR]', '+RC', 'Éditeurs : consultent et créent des fiches'), ('True', '-CRUDS', 'Refus')],
          'Structures': [('user.Access in [OWNER]', '+CRUDS', 'Propriétaires : tout'), ('True', '-CRUDS', 'Refus')],
          'Comptes': [('user.Access in [OWNER]', '+CRUD', 'Propriétaires'), ('user.Access in [EDITOR]', '+CRU', 'Éditeurs'), ('True', '-CRUD', 'Refus')]}

def document():
    tables, _ = ancien_document()
    acl = {'res': [{'id': 1, 'tableId': '', 'colIds': ''}], 'regles': [{'id': 1, 'resource': 1, 'aclFormula': '', 'permissionsText': '', 'rulePos': 1, 'memo': '', 'userAttributes': ''}]}
    for t, l in AUTRES.items():
        r = len(acl['res']) + 1; acl['res'].append({'id': r, 'tableId': t, 'colIds': '*'})
        for f, d, m in l:
            n = len(acl['regles']) + 1; acl['regles'].append({'id': n, 'resource': r, 'aclFormula': f, 'permissionsText': d, 'rulePos': n, 'memo': m, 'userAttributes': ''})
    tables['Indicateurs'] = {'colonnes': {'Nom': {'type': 'Text', 'isFormula': False, 'formula': '', 'label': 'Nom'}}, 'lignes': [{'id': 1, 'Nom': 'À moi'}]}
    return tables, acl

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    tables, acl = document(); avant = copy.deepcopy(acl['regles'])
    pg, f, err = ouvrir(b, tables, acl)
    f.locator('[data-action="mettre-a-jour"]').first.wait_for(timeout=20000)
    verifier('règles absentes : signalées', 'À faire sans attendre' in f.locator('body').inner_text(), f.locator('body').inner_text()[:300])
    f.locator('[data-action="mettre-a-jour"]').first.click(); pg.wait_for_timeout(2500)
    etat = pg.evaluate('JSON.parse(JSON.stringify(window.MOCK))'); res = {r['id']: r for r in etat['acl']['res']}; regles = etat['acl']['regles']
    def de(t, c='*'): return sorted([r for r in regles if res[r['resource']]['tableId'] == t and res[r['resource']]['colIds'] == c], key=lambda r: r['rulePos'])
    cles = [(r['tableId'], r['colIds']) for r in etat['acl']['res']]
    verifier('aucune ressource en double', len(cles) == len(set(cles)), cles)
    for t in ('Projets', 'Actions', 'Journal', 'Documents', 'Parametres', 'Volets'):
        l = de(t); verifier(f'{t} : règles posées, refus par défaut en dernier', l and l[-1]['aclFormula'] == 'True' and l[-1]['permissionsText'].startswith('-'), l[-1:])
    verifier('projet restreint : invisible', any('Restreint' in r['aclFormula'] and r['permissionsText'].startswith('-') for r in de('Projets')))
    verifier('règles de l\'autre outil gardées', all(any(r['id'] == a['id'] and r['aclFormula'] == a['aclFormula'] and r['permissionsText'] == a['permissionsText'] for r in regles) for a in avant))
    pers = de('Personnes'); i = next(k for k, r in enumerate(pers) if r['permissionsText'].startswith('+')); ed = next(k for k, r in enumerate(pers) if r['permissionsText'] == '+RC')
    verifier('rôle Administration protégé avant tout droit accordé', sum('Administration' in r['aclFormula'] for r in pers[:i]) == 2, [r['aclFormula'] for r in pers])
    verifier('doublon de courriel refusé avant ce qui est accordé aux éditeurs, après les gestionnaires', any('Doublon_email' in r['aclFormula'] for r in pers[i:ed]), [r['aclFormula'] for r in pers])
    verifier('gestionnaires : corrigent toujours les courriels', any(r['aclFormula'] == GEST and r['permissionsText'] == '+RU' for r in de('Personnes', 'Email,Email_saisi')))
    verifier('Structures : règles de l\'autre outil seules', len(de('Structures')) == 2)
    verifier('table Indicateurs d\'un autre usage : ni colonne ni règle', list(etat['tables']['Indicateurs']['colonnes']) == ['Nom'] and not any(c[0] == 'Indicateurs' for c in cles), list(etat['tables']['Indicateurs']['colonnes']))
    t = f.locator('body').inner_text(); verifier('plus rien à faire ensuite', 'À faire sans attendre' not in t and 'Mise à jour de sécurité' not in t, t[:300])
    verifier('aucune erreur JavaScript', not err, err)
    b.close()
print(f'{ok} réussis, {ko} échecs'); raise SystemExit(1 if ko else 0)
