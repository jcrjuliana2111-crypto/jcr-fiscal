/*
 * JCR — modo claro / escuro.
 * Incluir no <head>, logo depois de jcr-ui.css (antes do corpo, para não piscar):
 *   <script src="assets/jcr-tema.js"></script>      (raiz)
 *   <script src="../assets/jcr-tema.js"></script>   (subpastas)
 * Qualquer botão com o atributo data-jcr-tema vira o botão de alternar.
 * A escolha fica salva no navegador (localStorage "jcr-tema": "claro" ou "escuro").
 * Padrão: claro.
 */
(function () {
  if (window.jcrAlternarTema) return; // já carregado (o jcr-guard.js também inclui este arquivo)
  var K = 'jcr-tema', root = document.documentElement;
  function ler() { try { return localStorage.getItem(K); } catch (e) { return null; } }
  function aplicar(t) { root.setAttribute('data-theme', t === 'escuro' ? 'dark' : 'light'); }
  function atual() { return root.getAttribute('data-theme') === 'light' ? 'claro' : 'escuro'; }
  aplicar(ler());

  var SOL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var LUA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  function pintar() {
    var claro = atual() === 'claro';
    var titulo = claro ? 'Mudar para o modo escuro' : 'Mudar para o modo claro';
    document.querySelectorAll('[data-jcr-tema]').forEach(function (b) {
      b.innerHTML = claro ? LUA : SOL; b.title = titulo; b.setAttribute('aria-label', titulo);
    });
  }
  window.jcrPintarTema = pintar;
  window.jcrAlternarTema = function () {
    var novo = atual() === 'claro' ? 'escuro' : 'claro';
    try { localStorage.setItem(K, novo); } catch (e) {}
    aplicar(novo); pintar();
  };
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-jcr-tema]')) window.jcrAlternarTema();
  });
  // Outra aba mudou o tema: acompanha
  window.addEventListener('storage', function (e) { if (e.key === K) { aplicar(e.newValue); pintar(); } });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pintar); else pintar();
})();
