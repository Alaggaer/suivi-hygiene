"""Mise à jour : bandeau « Mettre à jour » sur l'accueil, puis « Quoi de neuf » une fois par personne."""
from conftest import URL, connecter

CLE = "suivi-hygiene:nouveautes-vues"


def test_quoi_de_neuf_une_fois_par_personne(page):
    page.evaluate(f"localStorage.setItem('{CLE}', '{{}}')")
    page.reload()
    connecter(page)
    page.wait_for_selector(".nv-boite:has-text('Merci à l\\'équipe de Plaisir')")
    page.click(".nv-boite button:has-text(\"J'ai compris\")")
    assert page.locator(".nv-boite").count() == 0
    # Karim ne la revoit pas ; Julie, si.
    page.click("text=Changer d'utilisateur")
    connecter(page)
    page.wait_for_timeout(300)
    assert page.locator(".nv-boite").count() == 0
    page.click("text=Changer d'utilisateur")
    connecter(page, "Julie", "1111")
    page.wait_for_selector(".nv-boite")


def test_bandeau_mise_a_jour_seulement_sur_l_accueil(page):
    connecter(page)
    page.evaluate("window.simulerMiseAJour()")
    page.wait_for_selector(".maj:has-text('Nouvelle version')")
    page.click(".act:has-text('Livraison')")
    page.wait_for_selector("h1:has-text('Livraisons du jour')")
    assert page.locator(".maj").count() == 0, "jamais pendant une saisie"
    page.click("text=← Retour")
    page.click(".maj button:has-text('Mettre à jour')")
    page.wait_for_selector(".users")   # rechargé : retour à « Qui êtes-vous ? »
