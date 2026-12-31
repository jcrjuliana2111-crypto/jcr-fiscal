// Liga o painel da JCR ao WhatsApp Web. Só lê o nome/telefone da conversa aberta e escreve na caixa de texto.
// Não lê nem guarda as mensagens. Só clica em enviar no "Envio automático" e nas mensagens agendadas com "Enviar sozinho", que a pessoa liga e pode parar.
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
  const caixa = () => document.querySelector('#main footer [contenteditable="true"]');
  const b64 = arq => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => erro(new Error('Não consegui ler o arquivo.')); r.readAsDataURL(arq); });
  async function inserirMidia(m) {
    const cx = caixa(); if (!cx) return 'Abra uma conversa para colocar o arquivo.';
    const d = await pedir({ acao: 'lerMidia', caminho: m.caminho }), bytes = Uint8Array.from(atob(d), c => c.charCodeAt(0));
    if (caixa() !== cx) return 'A conversa mudou. Clique de novo para colocar o arquivo.';
    const dt = new DataTransfer(); dt.items.add(new File([bytes], m.nome, { type: m.tipo }));
    cx.focus();
    const usou = !cx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return usou ? 'Arquivo na conversa. Confira e envie.' : 'O WhatsApp não aceitou o arquivo. Anexe pelo clipe.';
  }

  // ---------- envio automático: um contato por vez, só na aba em que foi ligado ----------
  const P = globalThis.JCRPainel, dorme = ms => new Promise(r => setTimeout(r, ms));
  const ligado = () => sessionStorage.getItem('jcr_envio') === '1';
  let ocupado = false, faixa = null, aoParar = null, dispositivo = '', agendada = null, espera = null;
  const aba = sessionStorage.jcr_aba || (sessionStorage.jcr_aba = crypto.randomUUID());
  function mostrar(t, parar) {
    aoParar = parar || null;
    if (!t) { if (faixa) faixa.remove(); faixa = null; return; }
    if (!faixa) {
      faixa = document.createElement('div'); faixa.id = 'jcr-envio'; const b = document.createElement('button');
      b.textContent = 'Parar'; b.onclick = () => aoParar ? aoParar() : pararEnvio(); faixa.append(document.createElement('span'), b); document.body.append(faixa);
    }
    faixa.firstChild.textContent = t;
  }
  async function pararEnvio(aviso) {
    sessionStorage.removeItem('jcr_envio'); mostrar('');
    const c = await pedir({ acao: 'pref', chave: 'campanha' });
    if (aviso && c && c.auto) { c.auto.aviso = aviso; await pedir({ acao: 'setPref', chave: 'campanha', valor: c }); }
    if (painel) painel.revisar();
  }
  // Clica em enviar uma vez, só se a caixa tem exatamente o texto preparado e o contato não é outro. Devolve ok, duvida ou null (ainda não)
  async function tentar(x, gravar, pode) {
    const cx = caixa(), k = contato(), igual = () => caixa() === cx && P.letras(cx.textContent) === P.letras(x.texto);
    if (!cx || !igual() || (k && k.tel && P.chaveTel(k.tel) !== P.chaveTel(x.tel))) return null;
    await dorme(1500);
    const i = document.querySelector('#main footer [data-icon="send"], #main footer [data-icon="wds-ic-send-filled"]'), b = (i && i.closest('button,[role="button"]')) || document.querySelector('#main footer button[aria-label="Enviar"], #main footer button[aria-label="Send"]');
    if (!b || !pode() || !igual()) return null;
    x.feito = 'enviando'; await gravar();
    if (!pode()) { x.feito = ''; await gravar(); return null; }
    b.click();
    for (let n = 0; n < 20; n++) { await dorme(400); const z = caixa(); if (z && !P.letras(z.textContent)) return 'ok'; }
    return 'duvida';
  }
  const abrirCom = x => { location.href = 'https://web.whatsapp.com/send?phone=' + x.tel + '&text=' + encodeURIComponent(x.texto); };
  // Mensagens agendadas com "Enviar sozinho". Devolve true enquanto está cuidando de uma
  async function passoAgendada() {
    const guardar = v => pedir({ acao: 'setPref', chave: 'agenda_envio', valor: v });
    if (agendada) {
      const x = agendada; mostrar(`Enviando a mensagem agendada para ${x.nome}…`, () => { x.parou = true; });
      const r = x.feito === 'enviando' ? 'duvida' : x.parou || Date.now() - x.abertoEm > 75000 ? 'falhou' : await tentar(x, () => guardar(x), () => !x.parou);
      if (!r) return true;
      if (r === 'ok') await painel.concluir(x.tarefa);
      else await pedir({ acao: 'salvar', tabela: 'crm_tarefas', id: x.tarefa, mudancas: { auto: '', titulo: (r === 'duvida' ? 'Confira se foi enviada: ' : 'Não foi enviada: ') + x.nome } });
      agendada = null; await guardar(null); mostrar(''); painel.revisar(); return true;
    }
    let t = P.agendadaVez(painel.tarefas(), dispositivo, Date.now()); if (!t) { if (espera) { espera = null; mostrar(''); } return false; }
    const nome = t.titulo.replace(/^Mensagem para /, ''), cancelar = async () => { espera = null; mostrar(''); await pedir({ acao: 'salvar', tabela: 'crm_tarefas', id: t.id, mudancas: { auto: '' } }); await painel.revisar(); };
    if (!espera || espera.id !== t.id) espera = { id: t.id, ate: Date.now() + 15000 };
    const cx = caixa(); if (cx && cx.innerText.trim()) { espera.ate = Date.now() + 15000; mostrar(`Mensagem agendada para ${nome}: termine ou apague o que está escrito para ela sair.`, cancelar); return true; }
    if (Date.now() < espera.ate) { mostrar(`Mensagem agendada para ${nome} sai em ${Math.ceil((espera.ate - Date.now()) / 1000)} s.`, cancelar); return true; }
    await painel.revisar(); if (!espera) return true; // cancelaram enquanto relia
    t = painel.tarefas().find(y => y.id === t.id); if (!t || t.feita || t.auto !== dispositivo) { espera = null; mostrar(''); return true; }
    const outra = await pedir({ acao: 'pref', chave: 'agenda_envio' }); if (outra && outra.aba !== aba && Date.now() - outra.abertoEm < 120000) return true; // outra aba já está enviando
    agendada = { tarefa: t.id, nome, tel: t.telefone, texto: painel.textoDe(t), abertoEm: Date.now(), aba }; espera = null;
    await guardar(agendada); abrirCom(agendada); return true;
  }
  async function passo() {
    if (ocupado || !painel) return; ocupado = true;
    try {
      const atualC = ligado() ? await pedir({ acao: 'pref', chave: 'campanha' }) : null;
      if (!(atualC && atualC.itens.some(y => (!y.feito && y.abertoEm) || y.feito === 'enviando')) && await passoAgendada()) return;
      if (!ligado()) return;
      const c = await pedir({ acao: 'pref', chave: 'campanha' }), d = new Date(), dia = d.toDateString();
      let cont = await pedir({ acao: 'pref', chave: 'envio_dia' }); if (!cont || cont.dia !== dia) cont = { dia, n: 0 };
      const p = P.passoEnvio(c, Date.now(), cont.n), salvar = () => pedir({ acao: 'setPref', chave: 'campanha', valor: c });
      if (p === 'nada') return pararEnvio();
      if (p === 'fim') { c.auto = null; await salvar(); await pararEnvio(); return; }
      if (p === 'pausar') return pararEnvio('Parei: 3 mensagens seguidas não saíram. Confira o WhatsApp antes de continuar.');
      const x = c.itens.find(y => !y.feito || y.feito === 'enviando'), feitas = c.itens.filter(y => y.feito === 'ok').length, base = `Envio automático: ${feitas} de ${c.itens.length}`;
      const fechar = async r => { x.feito = r; delete x.abertoEm; c.auto.proximo = Date.now() + c.auto.intervalo * 1000; await salvar(); if (painel) painel.revisar(); };
      if (p === 'duvida' || p === 'falhou') return fechar(p);
      if (p === 'horario') return mostrar(base + '. Volta a enviar às 8h (segunda a sábado).');
      if (p === 'limite') return mostrar(base + '. Limite de hoje atingido, continua amanhã.');
      if (p === 'esperar') return mostrar(`${base}. Próxima em ${Math.ceil((c.auto.proximo - Date.now()) / 1000)} s.`);
      if (p === 'abrir') { x.abertoEm = Date.now(); await salvar(); if (ligado()) abrirCom(x); return; }
      mostrar(`${base}. Enviando para ${x.nome}…`);
      const r = await tentar(x, salvar, ligado); if (!r) return;
      cont.n++; await pedir({ acao: 'setPref', chave: 'envio_dia', valor: cont });
      await fechar(r);
      if (r === 'ok') await pedir({ acao: 'salvar', tabela: 'crm_atividades', id: crypto.randomUUID(), mudancas: { clienteId: x.id, tipo: 'whatsapp', texto: 'Enviado pela lista (automático): ' + x.texto, data: Date.now(), responsavel: '' } });
    } catch (e) { mostrar('Envio automático: ' + e.message); } finally { ocupado = false; }
  }

  async function inserir(texto, trocar) {
    const cx = document.querySelector('#main footer [contenteditable="true"]'); if (!cx) return false;
    cx.focus();
    if (trocar && cx.textContent) { document.execCommand('selectAll'); await new Promise(r => setTimeout(r, 50)); }
    // Colar mantém as quebras de linha sem disparar o envio
    const dt = new DataTransfer(); dt.setData('text/plain', texto);
    const antes = cx.textContent;
    cx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 150));
    if (cx.textContent === antes) document.execCommand('insertText', false, texto.replace(/\n+/g, ' '));
    await new Promise(r => setTimeout(r, 50));
    return cx.textContent !== antes;
  }

  // Lê contatos, etiquetas e listas de transmissão que o WhatsApp Web guarda neste navegador (não lê mensagens)
  async function lerAgenda() {
    const db = await new Promise((ok, erro) => { const r = indexedDB.open('model-storage'); r.onsuccess = () => ok(r.result); r.onupgradeneeded = () => { r.transaction.abort(); }; r.onerror = () => erro(new Error('Não encontrei os dados do WhatsApp. Espere as conversas carregarem e tente de novo.')); });
    try {
      const nomes = [...db.objectStoreNames];
      const tudo = n => !nomes.includes(n) ? [] : new Promise((ok, erro) => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => erro(new Error('Não consegui ler ' + n + '.')); });
      const listas = nomes.filter(n => /broadcast/i.test(n));
      const [contatos, etiquetas, ligacoes, ...ls] = await Promise.all([tudo('contact'), tudo('label'), tudo('label-association'), ...listas.map(tudo)]);
      return globalThis.JCRPainel.montarAgenda(contatos, etiquetas, ligacoes, ls.flat());
    } finally { db.close(); }
  }

  let painel = null, chave = '', tempo = null;
  const classe = (c, l) => document.documentElement.classList.toggle(c, l);
  async function iniciar() {
    const s = await pedir({ acao: 'quem' }).catch(() => null);
    if (painel) { painel.remover(); painel = null; }
    clearInterval(tempo); classe('jcr-crm', !!(s && s.email)); classe('jcr-crm-aberto', false);
    if (!s || !s.email) { sessionStorage.removeItem('jcr_envio'); mostrar(''); return; }
    dispositivo = await pedir({ acao: 'pref', chave: 'dispositivo' }) || '';
    if (!dispositivo) { dispositivo = crypto.randomUUID(); await pedir({ acao: 'setPref', chave: 'dispositivo', valor: dispositivo }); }
    const ae = await pedir({ acao: 'pref', chave: 'agenda_envio' }); agendada = ae && (ae.aba === aba || Date.now() - ae.abertoEm > 120000) ? ae : null;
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
      agenda: lerAgenda,
      envio: { comecar: () => { sessionStorage.setItem('jcr_envio', '1'); passo(); }, parar: () => pararEnvio(), rodando: ligado },
      guardarMidia: async f => ({ caminho: await pedir({ acao: 'guardarMidia', tipo: f.type, dados: await b64(f) }), nome: f.name, tipo: f.type }),
      inserirMidia,
      canais: () => pedir({ acao: 'canais' }),
      semRetorno: () => pedir({ acao: 'semRetorno' }), dispositivo,
      melhorar: (texto, estilo) => pedir({ acao: 'melhorar', texto, estilo }),
      rascunho: () => { const c = caixa(); return c ? c.innerText.trim() : ''; },
      privacidade: p => { for (const k of ['fotos', 'nomes', 'midia', 'ultima', 'msgs']) document.documentElement.classList.toggle('jcr-p-' + k, !!p[k]); },
      privado: () => document.documentElement.classList.toggle('jcr-crm-privado'),
      nomesConversas: apelidos => pedir({ acao: 'nomesConversas', apelidos }),
      salvarLote: linhas => pedir({ acao: 'salvarLote', tabela: 'crm_clientes', linhas }),
      sair: () => pedir({ acao: 'sair' }),
      aoAbrir: l => classe('jcr-crm-aberto', l),
    });
    await painel.iniciar();
    let n = 0;
    tempo = setInterval(() => {
      passo();
      const c = contato(), k = c ? c.nome + '|' + c.tel : '';
      if (k !== chave) { chave = k; painel.trocouConversa(); }
      if (++n % 60 === 0 && document.visibilityState === 'visible') painel.revisar();
    }, 1000);
  }
  // Atalhos: "/pix" + espaço vira o texto pronto (só escreve, não envia)
  document.addEventListener('keydown', async e => {
    if (e.key !== ' ' || e.isComposing || !painel) return;
    const cx = caixa(), s = getSelection(), no = s && s.anchorNode; if (!cx || !s.isCollapsed || !no || no.nodeType !== 3 || !cx.contains(no)) return;
    const m = no.data.slice(0, s.anchorOffset).match(/(?:^|\s)(\/[\p{L}\d-]+)$/u), t = m && painel.atalho(m[1]); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    s.setBaseAndExtent(no, s.anchorOffset - m[1].length, no, s.anchorOffset); await dorme(40);
    const dt = new DataTransfer(); dt.setData('text/plain', t); cx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, true);
  chrome.runtime.onMessage.addListener(m => { if (m && m.tipo === 'login') iniciar(); });
  iniciar();
})();
