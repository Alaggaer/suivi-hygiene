"""Pilote de Plaisir : test de l'huile à la languette (pratique en place), photo conseillée."""
from conftest import URL, connecter


def test_huile_languette(page):
    connecter(page)
    page.click(".act:has-text('Huile')")
    page.click("button.opt:text-is('Languette')")
    page.wait_for_selector("text=Languette bonne")
    lignes = page.locator(".row:not(.fait)")
    n = lignes.count()
    assert n >= 2
    # 1re friteuse : languette bonne, photo, huile changée (réponse toujours valable)
    l1 = lignes.nth(0)
    l1.locator("text=Languette bonne").click()
    l1.locator("button.sim").click()
    l1.locator("text=Huile changée").click()
    # 2e friteuse : languette « à changer » → changement obligatoire (plus de « filtrée » possible)
    l2 = lignes.nth(1)
    l2.locator("text=Languette : à changer").click()
    assert l2.locator("text=Changement obligatoire").count() == 1
    assert l2.locator("text=Huile filtrée").count() == 0
    l2.locator("text=Huile changée").click()
    page.click("button.bigbtn")
    page.wait_for_selector(".home")
    # La méthode est mémorisée sur la tablette
    page.click(".act:has-text('Huile')")
    assert "sel" in page.locator("button.opt:text-is('Languette')").get_attribute("class")
