"""Réception guidée (retour du pilote de Plaisir : « trop de boutons ») : une question par écran."""
from conftest import URL, connecter, png


def taper(pg, valeur):
    """Tape `valeur` dans le pavé déjà ouvert (la réception l'ouvre toute seule) et valide."""
    pg.wait_for_selector(".pad")
    for k in valeur.lstrip("-"):
        pg.click('.pad button:has-text("virgule")' if k == "." else f'.pad .keys button:text-is("{k}")')
    if valeur.startswith("-"):
        pg.click('.pad button[aria-label="Changer le signe"]')
    pg.click(".pad button.k-ok")
    pg.wait_for_timeout(250)


def ouvrir(pg, fournisseur):
    pg.click(".act:has-text('Livraison')")
    pg.wait_for_selector("h1:has-text('Livraisons du jour')")
    pg.click(f".liv-four:has-text('{fournisseur}')")
    pg.wait_for_selector("h1:has-text(\"Qu'est-ce qui est livré\")")


def continuer(pg):
    pg.click("button.bigbtn:has-text('Continuer')")


def photo_bl(pg, n=1):
    for _ in range(n):
        avant = pg.locator(".liv-pages .liv-page:not(.ajout)").count()
        pg.locator('.liv-pages input[type="file"]').first.set_input_files({"name": "bl.png", "mimeType": "image/png", "buffer": png()})
        pg.wait_for_function(f"document.querySelectorAll('.liv-pages .liv-page:not(.ajout)').length > {avant}")


def selection(pg):
    return [t.strip() for t in pg.locator(".rg-tuile.sel b").all_inner_texts()]


def test_reception_conforme_pas_a_pas(page):
    connecter(page)
    ouvrir(page, "Transgourmet")
    assert selection(page) == ["Viande", "Produits laitiers", "Surgelés"], "ce que livre d'habitude le fournisseur est coché d'avance"
    page.click(".rg-tuile:has-text('Surgelés')")               # pas de surgelés aujourd'hui
    continuer(page)
    # Le pavé s'ouvre tout seul, mesure après mesure : camion, laitiers, viande.
    assert "Camion" in page.locator(".pad").inner_text()
    taper(page, "2.5")
    assert "Produits laitiers" in page.locator(".pad").inner_text()
    taper(page, "3")
    taper(page, "2.5")
    assert page.locator(".rg-mesure.ok").count() == 3
    continuer(page)
    photo_bl(page, 2)
    continuer(page)
    page.click(".rg-question:has-text('origine') button:has-text('Oui')")
    page.click("text=Oui, tout est bon")
    continuer(page)
    page.wait_for_selector(".liv-verdict.ok:has-text('Livraison conforme')")
    assert "Étape 5 sur 5" in page.locator(".rg-etape").inner_text(), "pas d'étape « décision » quand tout est conforme"
    page.click("button.bigbtn:has-text('Valider la réception')")
    page.wait_for_selector(".liv-ligne:has-text('Transgourmet'):has-text('Conforme')")
    assert "BL 2 pages" in page.locator(".liv-ligne:has-text('Transgourmet')").inner_text()


def test_reception_hors_temperature_refus_partiel(page):
    connecter(page)
    ouvrir(page, "Pomona")
    assert selection(page) == ["Fruits et légumes"]
    continuer(page)
    taper(page, "9")      # camion trop chaud
    taper(page, "6")      # légumes : +6 °C dans la plage +1/+8
    assert page.locator(".rg-mesure.bad").count() == 1 and page.locator(".rg-mesure.ok").count() == 1
    page.wait_for_selector(".rg-alerte:has-text('camion')")
    continuer(page)
    photo_bl(page)
    continuer(page)
    page.click("text=Oui, tout est bon")
    continuer(page)
    page.wait_for_selector("h1:has-text('Livraison non conforme')")
    bouton = page.locator("button.bigbtn")
    assert bouton.is_disabled()
    page.click(".liv-dec:has-text('Une partie refusée')")
    assert bouton.is_disabled(), "produits refusés obligatoires"
    page.fill("input.champ", "Salade, herbes fraîches")
    continuer(page)
    page.click("button.bigbtn:has-text('Valider la réception')")
    page.wait_for_selector(".liv-ligne:has-text('Pomona'):has-text('Refus partiel')")
    assert "refusé : Salade, herbes fraîches" in page.locator(".liv-ligne:has-text('Pomona')").inner_text()
    page.click("text=← Retour")
    page.wait_for_selector(".act:has-text('Anomalies du site') .badge:text-is('3')", timeout=5000)


def test_reception_poisson_seuil_strict(page):
    """Classeur du groupe : poisson 0/+2 °C. À +3 °C, non conforme."""
    connecter(page)
    ouvrir(page, "Marée du port")
    continuer(page)
    taper(page, "2")
    taper(page, "3")
    assert page.locator(".rg-mesure.bad:has-text('Poisson')").count() == 1


def test_reception_tout_refusee_probleme_signale(page):
    connecter(page)
    ouvrir(page, "Brake")
    continuer(page)
    taper(page, "2")
    taper(page, "-19")
    continuer(page)
    photo_bl(page)
    continuer(page)
    page.click("text=Non, il y a un problème")
    page.click("button.opt:has-text('DLC trop courte')")
    continuer(page)
    page.click(".liv-dec:has-text('Tout refusé')")
    continuer(page)
    page.click("button.bigbtn:has-text('Valider le refus')")
    page.wait_for_selector(".liv-ligne:has-text('Brake'):has-text('Tout refusé')")


def test_reception_reprise_apres_rechargement(page):
    """La page se recharge au milieu (appareil photo, batterie…) : la réception reprend, photo comprise."""
    connecter(page)
    ouvrir(page, "Pomona")
    continuer(page)
    taper(page, "3")
    taper(page, "5")
    continuer(page)
    photo_bl(page)
    page.wait_for_timeout(500)
    page.reload()
    connecter(page)
    page.click(".act:has-text('Livraison')")
    page.wait_for_selector(".rg-reprise:has-text('Réception Pomona en cours')")
    page.click(".rg-reprise button:has-text('Reprendre')")
    page.wait_for_selector("h1:has-text('Photo du bon de livraison')")
    page.wait_for_selector(".liv-pages .liv-page:not(.ajout)")   # la photo du BL est gardée
    assert page.locator(".liv-pages .liv-page:not(.ajout)").count() == 1
    continuer(page)
    page.click("text=Oui, tout est bon")
    continuer(page)
    page.click("button.bigbtn:has-text('Valider la réception')")
    page.wait_for_selector(".liv-ligne:has-text('Pomona'):has-text('Conforme')")
    page.click("text=← Retour")
    page.click(".act:has-text('Livraison')")
    page.wait_for_selector("h1:has-text('Livraisons du jour')")
    assert page.locator(".rg-reprise").count() == 0, "brouillon effacé après validation"
