// Liga o painel da JCR ao WhatsApp Web. Só lê o nome/telefone da conversa aberta e escreve na caixa de texto.
// Não lê nem guarda as mensagens, e nunca clica em enviar.
(function () {
  'use strict';
  const pedir = m => new Promise((ok, erro) => {
    try {
      chrome.runtime.sendMessage(m, r => {
        if (chrome.runtime.lastError || !r) return erro(new Error('A extensão foi atualizada. Recarregue o WhatsApp (F5).'));
        if (r.erro) return erro(new Error(r.erro));
        ok(r.dados);
      });
    } catch (_) { erro(new Error('A extensão foi atualizada. Recarregue o WhatsApp (F5).')); }
  });

  function contato() {
    const main = document.querySelector('#main'); if (!main) return null;
    const cab = main.querySelector('header'); if (!cab) return null;
    const el = cab.querySelector('span[dir="auto"][title]') || cab.querySelector('span[dir="auto"]');
    const nome = (el && (el.getAttribute('title') || el.textContent) || '').trim();
    let tel = '', grupo = false;
    // O código das mensagens traz o telefone em parte das contas (…_5519999999999@c.us_…)
    for (const x of main.querySelectorAll('[data-id]')) {
      const id = x.getAttribute('data-id') || '';
      if (/@g\.us/.test(id)) { grupo = true; break; }
      const m = id.match(/^(?:true|false)_(\d{10,15})@c\.us/); if (m) { tel = m[1]; break; }
    }
    if (grupo) return { nome: nome + ' (grupo)', tel: '' };
    if (!tel && /^\+?[\d\s()-]{10,}$/.test(nome)) tel = nome.replace(/\D/g, '');
    return nome || tel ? { nome, tel } : null;
  }
  async function inserir(texto) {
    const cx = document.querySelector('#main footer [contenteditable="true"]'); if (!cx) return false;
    cx.focus();
    // Colar mantém as quebras de linha sem disparar o envio
    const dt = new DataTransfer(); dt.setData('text/plain', texto);
    const antes = cx.textContent;
    cx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 150));
    if (cx.textContent === antes) document.execCommand('insertText', false, texto.replace(/\n+/g, ' '));
    await new Promise(r => setTimeout(r, 50));
    return cx.textContent !== antes;
  }

  let painel = null, chave = '', tempo = null;
  const classe = (c, l) => document.documentElement.classList.toggle(c, l);
  async function iniciar() {
    const s = await pedir({ acao: 'quem' }).catch(() => null);
    if (painel) { painel.remover(); painel = null; }
    clearInterval(tempo); classe('jcr-crm', !!(s && s.email)); classe('jcr-crm-aberto', false);
    if (!s || !s.email) return;
    painel = globalThis.JCRPainel.montar({
      email: s.email, avisa: true, contato, inserir,
      ler: (tabela, clienteId) => pedir({ acao: 'ler', tabela, clienteId }),
      salvar: (tabela, id, mudancas) => pedir({ acao: 'salvar', tabela, id, mudancas }),
      apagar: (tabela, id) => pedir({ acao: 'apagar', tabela, id }),
      honorarios: () => pedir({ acao: 'honorarios' }),
      cnpj: numero => pedir({ acao: 'cnpj', numero }),
      pref: chave => pedir({ acao: 'pref', chave }),
      setPref: (chave, valor) => pedir({ acao: 'setPref', chave, valor }),
      abrir: (tel, texto) => { location.href = 'https://web.whatsapp.com/send?phone=' + tel + (texto ? '&text=' + encodeURIComponent(texto) : ''); },
      sair: () => pedir({ acao: 'sair' }),
      aoAbrir: l => classe('jcr-crm-aberto', l),
    });
    await painel.iniciar();
    let n = 0;
    tempo = setInterval(() => {
      const c = contato(), k = c ? c.nome + '|' + c.tel : '';
      if (k !== chave) { chave = k; painel.trocouConversa(); }
      if (++n % 60 === 0 && document.visibilityState === 'visible') painel.revisar();
    }, 1000);
  }
  chrome.runtime.onMessage.addListener(m => { if (m && m.tipo === 'login') iniciar(); });
  iniciar();
})();
