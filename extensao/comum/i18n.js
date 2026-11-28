// Tradução das páginas da extensão (popup, opções, boas-vindas).
// Os textos ficam em _locales/<idioma>/messages.json; o Chrome escolhe o idioma do navegador.

export function t(chave, subs) {
  try {
    return chrome.i18n.getMessage(chave, subs) || chave;
  } catch {
    return chave;
  }
}

/**
 * Preenche os elementos marcados:
 *   data-i18n="nomeDaChave"        → texto
 *   data-i18n-html="nomeDaChave"   → HTML (só para textos nossos com <b>, <kbd>…)
 *   data-i18n-title / -aria / -placeholder → atributos
 */
export function traduzirPagina(raiz = document) {
  for (const el of raiz.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of raiz.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of raiz.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of raiz.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of raiz.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  try {
    document.documentElement.lang = chrome.i18n.getUILanguage();
  } catch {
    /* ok */
  }
}

/** Texto amigável para cada código de erro que o motor/ajudante pode devolver. */
export function textoDoErro(codigo) {
  const mapa = {
    'ajudante-ausente': 'errHelperMissing',
    'ajudante-sem-permissao': 'errHelperForbidden',
    'ajudante-encerrou': 'errHelperExited',
    'ajudante-falhou': 'errHelperFailed',
    'ajudante-desconectou': 'errHelperFailed',
    'ajudante-demorou': 'errHelperSlow',
    'app-nao-encontrado': 'errAppNotFound',
    'automacao-negada': 'errAutomationDenied',
    'autoplay-bloqueado': 'errAutoplay',
    'nada-tocando': 'errNothingPlaying',
    'pagina-nao-respondeu': 'errPageSilent',
    'aba-proibida': 'errTabForbidden',
  };
  return t(mapa[codigo] ?? 'errGeneric');
}
