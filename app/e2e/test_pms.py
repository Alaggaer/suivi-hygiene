from playwright.sync_api import expect
from conftest import connecter, photographier

def ouvrir_pms(page, nom="Karim", pin="1234"):
    connecter(page, nom, pin)
    page.click(".act:has-text('Espace PMS')")
    page.wait_for_selector("h1:has-text('Espace PMS')")

def test_equipier_refuse(page):
    ouvrir_pms(page, "Julie", "1111")
    assert "Réservé au chef et au responsable" in page.locator(".screen").inner_text()

def test_plan_action_prevoir_corriger_clore(page):
    ouvrir_pms(page)
    tuile = page.locator(".act:has-text(\"Plan d'action\")")
    tuile.wait_for()
    page.wait_for_selector(".act:has-text(\"Plan d'action\"):has-text('en retard')")
    assert "2 en cours · 1 en retard" in tuile.inner_text()
    tuile.click()
    moustiquaire = page.locator(".pa-carte:has-text('Moustiquaires')")
    assert "en retard" in moustiquaire.inner_text() and "Thomas" in moustiquaire.inner_text()
    joint = page.locator(".pa-carte:has-text('Joint de porte abîmé')")
    assert "Action pas encore prévue" in joint.inner_text()
    joint.locator("button:has-text(\"Prévoir l'action\")").click()
    valider = page.locator("#sheet button.bigbtn.ok")
    expect(valider).to_have_text("Décrivez l'action")
    page.fill("#sheet input[placeholder^='Ex. faire changer']", "Commander un joint neuf")
    page.fill("#sheet input[type=date]", "2099-01-15")
    page.select_option("#sheet select", label="Thomas")
    valider.click()
    page.wait_for_selector(".pa-carte:has-text('Joint de porte abîmé'):has-text('Commander un joint neuf')")
    assert "Thomas" in joint.inner_text() and "15 janv. 2099" in joint.inner_text()
    # Correction avec preuve, puis clôture par le chef (mineure)
    joint.locator("button:text-is('Corrigé')").click()
    page.fill("#sheet textarea", "Joint changé par le frigoriste")
    photographier(page)
    page.click("#sheet button:has-text('Corrigé')")
    page.wait_for_selector(".pa-carte:has-text('Joint de porte abîmé') .pill:has-text('Corrigée')")
    joint.locator("button:text-is('Clore')").click()
    page.wait_for_selector(".pa-carte:has-text('Joint de porte abîmé')", state="detached")
    # Majeure : corrigée par le chef, mais close par le siège seulement
    moustiquaire.locator("button:text-is('Corrigé')").click()
    page.fill("#sheet textarea", "Moustiquaire remplacée")
    page.click("#sheet button:has-text('Corrigé (sans photo)')")
    page.wait_for_selector(".pa-carte:has-text('Moustiquaires'):has-text('À valider par le siège')")
    assert moustiquaire.locator("button:text-is('Clore')").count() == 0

def test_controle_non_conforme_cree_une_action(page):
    ouvrir_pms(page)
    page.wait_for_selector(".act:has-text('Entretien technique') .badge")
    page.click(".act:has-text('Entretien technique')")
    cond = page.locator(".pa-carte:has-text('condenseurs')")
    assert "En retard" in cond.inner_text()
    hotte = page.locator(".pa-carte:has-text('Hotte et conduits')")
    assert "À jour" in hotte.inner_text() and "Hotte Service" not in hotte.inner_text()
    page.locator(".pa-carte:has-text('Joints des portes') button:has-text('Enregistrer un contrôle')").click()
    bouton = page.locator(".sm-form button.bigbtn")
    expect(bouton).to_have_text("Conforme ou non ?")
    page.click("button:text-is('Pas conforme')")
    expect(bouton).to_have_text("Décrivez le problème")
    page.fill("input[placeholder^='Ex. joint de la CF']", "Joint du frigo desserts décollé")
    expect(bouton).to_have_text("Prenez la photo")
    photographier(page)
    bouton.click()
    page.wait_for_selector("h1:has-text('Entretien technique')")
    assert "Non conforme" not in page.locator(".pa-carte:has-text('Joints des portes')").inner_text()
    page.click("text=← Espace PMS")
    page.click(".act:has-text(\"Plan d'action\")")
    page.wait_for_selector(".pa-carte:has-text('Joint du frigo desserts décollé')")
    # Contrôle par prestataire : photo du rapport obligatoire
    page.click("text=← Espace PMS")
    page.click(".act:has-text('Nuisibles')")
    page.locator(".pa-carte:has-text('Passage du prestataire') button:has-text('Enregistrer un contrôle')").click()
    page.fill("input[placeholder='Nom du prestataire']", "Rentokil")
    page.click("button:text-is('Conforme')")
    assert page.locator(".sm-form button.bigbtn").inner_text() == "Photographiez le rapport ou le certificat"
    photographier(page)
    page.click(".sm-form button.bigbtn")
    page.wait_for_selector(".pa-carte:has-text('Passage du prestataire') .pill:has-text('À jour')")

def test_sondes_verification_et_ajout(page):
    ouvrir_pms(page)
    page.click(".act:has-text(\"Thermomètres et testeur d'huile\")")
    ir = page.locator(".pa-carte:has-text('infrarouge')")
    assert "Jamais fait" in ir.inner_text()
    ir.locator("button:text-is('Vérifier')").click()
    page.fill("input[inputmode=decimal]", "1,2")
    page.wait_for_selector(".pill.bad:has-text('Hors tolérance')")
    page.fill("input[inputmode=decimal]", "0,3")
    page.wait_for_selector(".pill.ok:has-text('Dans la tolérance')")
    page.fill("input[inputmode=decimal]", "1,2")
    photographier(page)
    page.click(".sm-form button.bigbtn")
    page.wait_for_selector(".pa-carte.hs:has-text('infrarouge'):has-text('Hors service')")
    page.click("text=+ Ajouter un appareil")
    page.fill("input[placeholder^='Ex. Sonde piquante']", "Sonde réserve")
    page.click(".sm-form button:has-text('Ajouter')")
    page.wait_for_selector(".pa-carte:has-text('Sonde réserve'):has-text('Jamais fait')")


def test_testeur_huile_verification_annuelle(page):
    """Retour d'Eurofins : le testeur d'huile se vérifie chaque année (huile de référence ± 2 points, ou certificat)."""
    ouvrir_pms(page)
    page.click(".act:has-text(\"Thermomètres et testeur d'huile\")")
    page.wait_for_selector(".pill.warn:has-text('testeur')")
    page.click("text=+ Ajouter un appareil")
    page.click(".sm-form .opt:has-text(\"Testeur d'huile\")")
    page.fill("input[placeholder='Ex. Testo 270']", "Testo 270")
    page.click(".sm-form button:has-text('Ajouter')")
    carte = page.locator(".pa-carte:has-text('Testo 270')")
    carte.wait_for()
    assert "Testeur d'huile" in carte.inner_text() and page.locator(".pill.warn:has-text('testeur')").count() == 0
    carte.locator("button:text-is('Vérifier')").click()
    methodes = page.locator(".screen > .opts .opt").all_inner_texts()
    assert methodes == ["Huile de référence", "Certificat d'étalonnage"], "pas de glace fondante pour un testeur d'huile"
    page.fill("input[placeholder='Ex. 25']", "25")
    page.fill("input[placeholder='Ex. 24,5']", "27,5")
    page.wait_for_selector(".pill.bad:has-text('Hors tolérance')")
    page.fill("input[placeholder='Ex. 24,5']", "26")
    page.wait_for_selector(".pill.ok:has-text('Dans la tolérance')")
    photographier(page)
    page.click(".sm-form button.bigbtn")
    page.wait_for_selector(".pa-carte:has-text('Testo 270'):has-text('lu 26 % pour 25 %')")

def test_siege_vue_groupe_fiche_et_modeles(page):
    page.goto("http://localhost:4173/#siege")
    page.wait_for_selector(".s3-carte")
    page.click("button.s3-retour:text-is('PMS')")
    page.wait_for_selector(".pms-groupe")
    dallas = page.locator(".pms-groupe tr:has-text('DALLAS')")
    assert "1 en retard" in dallas.inner_text()
    dallas.click()
    page.wait_for_selector("h2.pms-nom:has-text('DALLAS')")
    ligne = page.locator("tr:has-text('Moustiquaires : moustiquaire')")
    ligne.locator("button:text-is('modifier')").click()
    page.fill("input[aria-label='Action prévue']", "Poser une moustiquaire neuve")
    page.fill("input[aria-label='Échéance']", "2099-02-01")
    ligne.locator("button:text-is('Enregistrer')").click()
    page.wait_for_selector("tr:has-text('Poser une moustiquaire neuve')")
    presta = page.locator("tr:has-text('Passage du prestataire')")
    presta.locator("text=Déposer un rapport").click()
    enr = page.locator("[aria-label=Rapport] button.s3-verifier")
    page.click("[aria-label=Rapport] button:text-is('Conforme')")
    expect(enr).to_have_text("Joignez le rapport (PDF)")
    page.set_input_files("input[aria-label='Rapport PDF']", files=[{"name": "r.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"}])
    enr.click()
    page.wait_for_selector(".pill.ok:has-text('Contrôle enregistré')")
    page.wait_for_selector("tr:has-text('Passage du prestataire'):has-text('À jour')")
    page.click("text=← PMS de tous les restaurants")
    page.click("button[role=tab]:has-text('Contrôles à faire')")
    page.click("text=+ Ajouter un contrôle")
    page.fill("[aria-label=Contrôle] input[placeholder^='Ex. Nettoyage']", "Contrôle des extincteurs")
    page.click("[aria-label=Contrôle] .g-jour:has-text('chaque année')")
    page.click("[aria-label=Contrôle] button:has-text('Rapport ou certificat')")
    page.click("[aria-label=Contrôle] button.s3-verifier")
    page.wait_for_selector("tr:has-text('Contrôle des extincteurs'):has-text('chaque année')")

def test_visites_eurofins_ecarts_et_analyses(page):
    ouvrir_pms(page)
    page.wait_for_selector(".act:has-text('Visites et analyses') .badge")
    page.click(".act:has-text('Visites et analyses')")
    assert "En retard" in page.locator(".vi-eurofins").inner_text(), "dernière Eurofins il y a 75 jours, tous les 2 mois"
    assert page.locator(".vi-carte").count() == 2
    page.click("text=+ Enregistrer une visite")
    page.fill("[aria-label='Nouvelle visite'] label:has-text('Note') input", "120")
    bouton = page.locator("[aria-label='Nouvelle visite'] button.bigbtn")
    expect(bouton).to_have_text("Note entre 0 et 100")
    page.fill("[aria-label='Nouvelle visite'] label:has-text('Note') input", "78,5")
    page.click("[aria-label='Nouvelle visite'] button:text-is('Satisfaisant')")
    page.click("text=+ Ajouter un écart")
    expect(bouton).to_have_text("Décrivez chaque écart (ou retirez-le)")
    page.fill("input[aria-label='Écart']", "Absence de thermomètre dans la CF négative")
    page.click("text=+ Ajouter une analyse")
    expect(bouton).to_have_text("Précisez l'objet de chaque analyse")
    page.select_option("select[aria-label=\"Type d'analyse\"]", "produit")
    page.fill("input[aria-label='Objet analysé']", "Salade César")
    page.click(".vi-analyse button:text-is('Non satisfaisant')")
    page.fill("input[aria-label='Détail']", "E. coli > critère")
    bouton.click()
    page.wait_for_selector(".vi-eurofins .pill:has-text('À jour')")
    carte = page.locator(".vi-carte").first
    assert "78.5 %" in carte.inner_text() and "Salade César" in carte.inner_text() and "Absence de thermomètre" in carte.inner_text()
    # Résultats arrivés plus tard, sur l'ancienne visite
    page.locator(".vi-carte:has-text('Coleslaw') button:has-text(\"+ Ajouter des résultats d'analyses\")").click()
    page.fill("input[aria-label='Objet analysé']", "Eau du robinet")
    page.select_option("select[aria-label=\"Type d'analyse\"]", "eau")
    page.click("[aria-label=\"Résultats d'analyses\"] button.bigbtn")
    page.wait_for_selector(".vi-carte:has-text('Coleslaw'):has-text('Eau du robinet')")
    # Les écarts et l'analyse non satisfaisante sont dans le plan d'action
    page.click("text=← Espace PMS")
    page.click(".act:has-text(\"Plan d'action\")")
    page.wait_for_selector(".pa-carte:has-text('Absence de thermomètre dans la CF négative')")
    page.wait_for_selector(".pa-carte:has-text('Analyse non satisfaisante : Salade César (E. coli > critère)')")

def test_siege_visite_officielle_avec_rapport(page):
    page.goto("http://localhost:4173/#siege")
    page.wait_for_selector(".s3-carte")
    page.click("button.s3-retour:text-is('PMS')")
    page.wait_for_selector(".pms-groupe")
    assert "Eurofins : en retard" in page.locator(".pms-groupe tr:has-text('DALLAS')").inner_text()
    page.locator(".pms-groupe tr:has-text('DALLAS')").click()
    page.click("text=+ Enregistrer une visite")
    page.click("[aria-label='Nouvelle visite'] button:has-text('Visite officielle')")
    assert page.locator("[aria-label='Nouvelle visite'] label:has-text('Organisme') input").input_value() == "DDPP"
    page.click("[aria-label='Nouvelle visite'] button:text-is('À améliorer')")
    page.set_input_files("input[aria-label='Rapport (fichier)']", files=[{"name": "ddpp.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"}])
    page.click("[aria-label='Nouvelle visite'] button.bigbtn")
    page.wait_for_selector(".pill.ok:has-text('Visite enregistrée')")
    page.wait_for_selector(".vi-carte:has-text('Visite officielle (DDPP)'):has-text('À améliorer'):has-text('rapport')")

def test_classeur_tablette(page):
    ouvrir_pms(page)
    page.wait_for_selector(".act:has-text('Documents du PMS') .badge")
    page.click(".act:has-text('Documents du PMS')")
    attendus = page.locator(".cl-attendus")
    assert "manquant" in attendus.inner_text() and "Plan de positionnement des appâts" in attendus.inner_text()
    assert "fourni par le siège" in attendus.inner_text()   # procédures du groupe pas encore déposées
    doc_groupe = page.locator(".cl-doc:has-text('Plan HACCP groupe 2026')")
    assert "groupe" in doc_groupe.inner_text() and doc_groupe.locator("button:has-text('Remplacer')").count() == 0
    contrat = page.locator(".cl-doc:has-text('Contrat Rentokil')")
    assert "expire bientôt" in contrat.inner_text()
    # Remplacer le contrat 3D : l'ancien est archivé
    contrat.locator("button:has-text('Remplacer')").click()
    bouton = page.locator("[aria-label=Document] button.bigbtn")
    page.fill("input[aria-label='Titre du document']", "Contrat Rentokil 2027")
    expect(bouton).to_have_text("Date de fin de validité")
    page.fill("input[aria-label='Fin de validité']", "2027-12-31")
    expect(bouton).to_have_text("Joignez le document")
    photographier(page)
    bouton.click()
    page.wait_for_selector(".cl-doc:has-text('Contrat Rentokil 2027'):has-text('valide')")
    assert page.locator(".cl-doc:text-is('Contrat Rentokil')").count() == 0
    # Ajouter le plan des appâts (PDF)
    page.click("text=+ Ajouter un document")
    page.select_option("select[aria-label='Type de document']", label="Plan de positionnement des appâts")
    assert page.locator("input[aria-label='Titre du document']").input_value() == "Plan de positionnement des appâts"
    page.set_input_files("input[aria-label='Fichier du document']", files=[{"name": "plan.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"}])
    page.click("[aria-label=Document] button.bigbtn")
    page.wait_for_selector(".cl-doc:has-text('Plan de positionnement des appâts')")
    assert "Plan de positionnement des appâts" not in page.locator(".cl-attendus").inner_text()
    page.click("text=Voir les anciennes versions")
    page.wait_for_selector("table.tbl:has-text('Contrat Rentokil')")

def test_classeur_siege(page):
    page.goto("http://localhost:4173/#siege")
    page.wait_for_selector(".s3-carte")
    page.click("button.s3-retour:text-is('PMS')")
    page.wait_for_selector(".pms-groupe")
    assert "manquant" in page.locator(".pms-groupe tr:has-text('DALLAS')").inner_text()
    page.click("button[role=tab]:has-text('Documents du groupe')")
    page.wait_for_selector(".cl-doc:has-text('Plan HACCP groupe 2026')")
    page.click("text=+ Ajouter un document")
    page.select_option("select[aria-label='Type de document']", label="Procédures et bonnes pratiques d'hygiène")
    page.set_input_files("input[aria-label='Fichier du document']", files=[{"name": "proc.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"}])
    page.click("[aria-label=Document] button.bigbtn")
    page.wait_for_selector(".cl-doc:has-text(\"Procédures et bonnes pratiques d'hygiène\")")
    eur = page.locator(".cl-doc:has-text('Contrat Eurofins 2026')")
    eur.locator("text=Retirer").click()
    eur.locator("text=Confirmer le retrait").click()
    page.wait_for_selector(".cl-doc:has-text('Contrat Eurofins 2026')", state="detached")


def test_saisies_equipe_vues_par_le_chef(page):
    """Retour du pilote de Plaisir : le chef relit les saisies de son équipe (lecture seule, 7 jours)."""
    ouvrir_pms(page)
    page.click(".act:has-text(\"Saisies de l'équipe\")")
    page.wait_for_selector("h1:has-text(\"Saisies de l'équipe\")")
    page.wait_for_selector(".se-journal li")
    assert "Aujourd'hui" in page.locator(".se-jours").inner_text()
    assert page.locator(".se-oubli:has-text('Relevé températures du soir')").count() in (0, 1)
    hors = page.locator(".se-journal li.bad")
    assert hors.count() >= 3, "chambre négative, livraison Pomona, remise en température"
    assert "Chambre froide négative" in hors.first.inner_text() or page.locator(".se-journal li.bad:has-text('Chambre froide négative')").count() == 1
    assert page.locator(".se-rubrique:has(h3:has-text('Nettoyage')) li").count() == 2
    assert page.locator(".se-journal li:has-text('Refroidissement')").count() == 1
    # Une rubrique par type de saisie (retour de Plaisir), et on peut n'en afficher qu'une
    for t in ["Températures", "Réceptions", "Traçabilité", "Huile", "Refroidissement et remise en T°", "Nettoyage"]:
        assert page.locator(f".se-rubrique h3:has-text('{t}')").count() == 1, t
    page.click(".se-cats button:has-text('Températures')")
    assert page.locator(".se-rubrique").count() == 1
    assert page.locator(".se-rubrique li.bad:has-text('Chambre froide négative')").count() == 1
    page.click(".se-cats button:has-text('Toutes')")
    # Filtre par personne
    page.click(".se-qui button:has-text('Julie')")
    assert all("Julie" in t for t in page.locator(".se-journal li").all_inner_texts())
    # Pas de bouton de correction sur la tablette
    assert page.locator(".screen button:has-text('Corriger')").count() == 0
    # Navigation : 7 jours en arrière, pas plus, jamais dans le futur
    assert page.locator(".se-jours button[aria-label='Jour suivant']").is_disabled()
    for _ in range(7):
        page.click(".se-jours button[aria-label='Jour précédent']")
    page.wait_for_selector(".se-journal li")
    assert page.locator(".se-jours button[aria-label='Jour précédent']").is_disabled()


def test_mode_controle_periode_et_pdf(page):
    """Contrôle DDPP : le chef affiche une période, chapitre par chapitre, les écarts d'abord ; lecture seule."""
    ouvrir_pms(page)
    page.click(".act:has-text('Contrôle (DDPP, audit)')")
    page.wait_for_selector("h1:has-text('Contrôle')")
    page.click(".ctl-periode button:has-text('7 derniers jours')")
    page.wait_for_selector(".ctl-entete:has-text('7 jours')")
    temp = page.locator(".ctl-chap:has(h3:text-is('Températures des enceintes'))")
    assert "écart" in temp.inner_text()
    assert temp.locator(".ctl-table tr.bad").count() >= 7, "l'écart de chaque jour"
    temp.locator("button:has-text('Voir toutes les saisies')").click()
    assert temp.locator(".ctl-table tr").count() > temp.locator(".ctl-table tr.bad").count()
    for t in ["Réception des marchandises", "Lutte contre les nuisibles", "Thermomètres, sondes et testeur d'huile", "Documents du PMS", "Traçabilité des modifications", "Tâches non faites"]:
        assert page.locator(f'.ctl-chap h3:text-is("{t}")').count() == 1, t
    assert page.locator(".screen button:has-text('Corriger')").count() == 0
    # Plus de 3 mois : refusé avant même d'appeler le serveur
    page.fill(".ctl-dates input >> nth=0", "2026-01-01")
    page.wait_for_selector(".ctl-periode .pill:has-text('3 mois au plus')")
    assert page.locator(".ctl-dates button:has-text('Afficher')").is_disabled()
    # PDF : la mise en page d'impression garde le dossier, sans les boutons
    page.emulate_media(media="print")
    assert page.locator(".ctl-pdf").is_hidden() and page.locator(".ctl-entete").is_visible()


def test_deconnecter_cet_appareil(page):
    """Déconnexion manuelle : chef seulement, confirmée, refusée tant qu'une saisie attend d'être envoyée."""
    from test_semaine2 import saisir
    connecter(page)
    page.evaluate("window.__demoHorsLigne = true")
    page.click("text=Relevé températures du matin")
    for i, v in enumerate(["2", "-20", "4", "3", "3", "-19"]):
        saisir(page, page.locator("button.val").nth(i), v)
    page.click(".screen button.bigbtn:text-is('Valider le relevé')")
    page.wait_for_selector(".sync.warn:has-text('1 en attente')", timeout=3000)
    page.click(".act:has-text('Espace PMS')")
    page.click(".deco button:has-text('Déconnecter cet appareil')")
    page.wait_for_selector(".deco .pill.bad:has-text('pas encore envoyée')")
    assert page.locator(".deco button.danger").is_disabled(), "jamais de saisie perdue"
    page.evaluate("window.__demoHorsLigne = false; window.dispatchEvent(new Event('online'))")
    page.wait_for_selector(".sync.ok:has-text('Tout est envoyé')", timeout=5000)
    page.click(".deco button.danger")
    page.wait_for_selector("h1:has-text('Activer la tablette')")


def test_siege_se_deconnecter(page):
    page.goto("http://localhost:4173/#siege")
    page.wait_for_selector(".s3-carte")
    page.click(".top button:has-text('Se déconnecter')")
    page.wait_for_selector("h1:has-text('Activer la tablette')")
