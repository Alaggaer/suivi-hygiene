from conftest import connecter, saisir, photographier, png

def page_bl(page, n=1):
    for _ in range(n):
        avant = page.locator(".liv-pages .liv-page:not(.ajout)").count()
        page.locator('.liv-pages input[type="file"]').first.set_input_files({"name": "bl.png", "mimeType": "image/png", "buffer": png()})
        page.wait_for_function(f"document.querySelectorAll('.liv-pages .liv-page:not(.ajout)').length > {avant}")

def test_produit_utilise_photo_puis_famille(page):
    connecter(page)
    page.click(".act:has-text('Traçabilité produits')")
    assert page.locator("button.opt.big:has-text('Viande')").is_disabled()
    photographier(page)
    page.click("button.opt.big:has-text('Viande')")
    page.wait_for_selector("text=Viande enregistré")
    assert page.locator(".photo.done").count() == 0, "Prêt pour le produit suivant"
    page.wait_for_selector("text=1 produit photographié")
    photographier(page)
    page.click("button.opt.big:has-text('Poisson')")
    page.wait_for_selector("text=2 produits photographiés")

def test_hors_ligne_puis_retour_du_reseau(page):
    connecter(page)
    page.evaluate("window.__demoHorsLigne = true")
    page.click("text=Relevé températures du matin")
    for i, v in enumerate(["2", "-20", "4", "3", "3", "-19"]):
        saisir(page, page.locator("button.val").nth(i), v)
    page.click(".screen button.bigbtn:text-is('Valider le relevé')")
    page.wait_for_selector(".home")
    # la tâche est cochée tout de suite, même sans réseau
    page.wait_for_selector(".task.faite:has-text('Relevé températures du matin')", timeout=3000)
    page.wait_for_selector(".sync.warn:has-text('1 en attente')", timeout=3000)
    page.evaluate("window.__demoHorsLigne = false; window.dispatchEvent(new Event('online'))")
    page.wait_for_selector(".sync.ok:has-text('Tout est envoyé')", timeout=5000)
    page.wait_for_selector(".task.faite:has-text('Relevé températures du matin')")
