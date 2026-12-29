/*
 * JCR — proteção de acesso das páginas internas.
 *
 * Incluir no <head> de cada página interna:
 *   <script src="../assets/jcr-guard.js"></script>   (páginas em subpastas)
 *   <script src="assets/jcr-guard.js"></script>      (páginas na raiz)
 *
 * Também aplica o visual padrão do Portal (cores e logo da JCR, topo comum, modo claro/escuro).
 *
 * Usa a mesma sessão do Supabase Auth do portal e do Gestão Fiscal
 * (projeto onecnoicxqjhgolqncjj). Sem sessão, manda para o login do portal
 * e volta para a página depois de entrar.
 *
 * Atenção: isto bloqueia o acesso pela navegação, mas os arquivos continuam
 * públicos enquanto o repositório for público. Os dados ficam protegidos de
 * verdade apenas pelas regras do Supabase (RLS / Edge Functions com login).
 */
(function () {
  var STORAGE_KEY = 'sb-onecnoicxqjhgolqncjj-auth-token';
  var script = document.currentScript;
  var ROOT = new URL('../', script.src).href; // raiz do site (este arquivo fica em assets/)

  function sessao() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (s && s.currentSession) s = s.currentSession;
      return s && s.access_token ? s : null;
    } catch (e) { return null; }
  }

  var s = sessao();
  var expirada = s && s.expires_at && s.expires_at * 1000 < Date.now();
  if (!s || expirada) {
    // O portal renova a sessão (se ainda for válida) ou pede login, e volta para cá.
    var next = encodeURIComponent(location.href);
    location.replace(ROOT + 'index.html?next=' + next);
    document.documentElement.style.display = 'none';
    return;
  }

  // ── Visual padrão do Portal (identidade JCR) em todas as ferramentas ──
  // jcr-ui.css (cores e fontes da marca) + jcr-legado.css (troca as cores antigas de cada página pelas da marca)
  // + jcr-tema.js (modo claro/escuro). Escritos aqui, no <head>, para a página já abrir com o visual certo.
  if (document.readyState === 'loading') {
    document.write(
      '<link rel="icon" type="image/png" href="' + ROOT + 'assets/favicon-jcr.png">' +
      '<link rel="stylesheet" href="' + ROOT + 'assets/jcr-ui.css">' +
      '<link rel="stylesheet" href="' + ROOT + 'assets/jcr-legado.css">' +
      '<script src="' + ROOT + 'assets/jcr-tema.js"><\/script>'
    );
  }

  // Topo comum (logo JCR, nome da ferramenta, atalhos, tema e Sair) nas páginas que não têm o topo da marca.
  // Páginas com topo próprio marcam o elemento com o atributo data-jcr-topo.
  function barra() {
    if (document.getElementById('jcr-barra') || document.querySelector('[data-jcr-topo]')) return;
    var pagina = (document.title || '').split(' · ')[0].trim();
    var b = document.createElement('div');
    b.id = 'jcr-barra';
    b.innerHTML =
      '<div class="jb-in">' +
        '<a class="jb-marca" href="' + ROOT + 'index.html" title="Voltar ao Portal JCR">' +
          '<img class="jb-hz" src="' + ROOT + 'assets/logo-jcr-horizontal.png" alt="JCR Consultoria e Serviços Tributários">' +
          '<img class="jb-simb" src="' + ROOT + 'assets/logo-jcr-simbolo.png" alt="JCR"></a>' +
        '<span class="jb-sep"></span><span class="jb-pag"></span>' +
        '<nav aria-label="Atalhos do Portal"><a href="' + ROOT + 'index.html">Início</a><a href="' + ROOT + 'crm/">CRM</a>' +
          '<a href="' + ROOT + 'painel/">Painel</a><a href="' + ROOT + 'entregas/">Entregas</a></nav>' +
        '<button type="button" class="jb-btn" data-jcr-tema></button>' +
        '<button type="button" class="jb-sair">Sair</button>' +
      '</div>';
    b.querySelector('.jb-pag').textContent = pagina && pagina !== 'Portal JCR' ? pagina : '';
    b.querySelector('.jb-sair').addEventListener('click', function () {
      try { localStorage.removeItem(STORAGE_KEY); sessionStorage.clear(); } catch (e) {}
      location.href = ROOT + 'index.html';
    });
    document.body.insertBefore(b, document.body.firstChild);
    if (window.jcrPintarTema) window.jcrPintarTema();
  }

  // Botão flutuante "Maju" (chat com a assistente) em todas as ferramentas, menos na própria página dela.
  function botaoMaju() {
    if (document.getElementById('jcr-maju-pill') || /\/maju\/?(index\.html)?$/.test(location.pathname)) return;
    var st = document.createElement('style');
    st.textContent =
      '#jcr-maju-pill{position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:8px;' +
      'padding:8px 14px 8px 10px;border-radius:999px;background:#212839;color:#FDFDFD;' +
      'border:1px solid #3B4459;font:600 12.5px/1 "IBM Plex Sans","DM Sans",system-ui,sans-serif;text-decoration:none;' +
      'box-shadow:0 4px 18px rgba(33,40,57,.28);transition:transform .15s,border-color .15s}' +
      '#jcr-maju-pill:hover{transform:translateY(-1px);border-color:#EFCF86}' +
      '#jcr-maju-pill b{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;' +
      'border:1.5px solid #EFCF86;color:#EFCF86;background:rgba(239,207,134,.12);font-size:12px}' +
      '@media print{#jcr-maju-pill{display:none}}';
    document.head.appendChild(st);
    var a = document.createElement('a');
    a.id = 'jcr-maju-pill';
    a.href = ROOT + 'maju/';
    a.title = 'Conversar com a Maju';
    a.innerHTML = '<b>✦</b>Maju';
    document.body.appendChild(a);
  }
  function montar() { barra(); botaoMaju(); }
  if (document.body && document.readyState !== 'loading') montar();
  else document.addEventListener('DOMContentLoaded', montar);
})();
