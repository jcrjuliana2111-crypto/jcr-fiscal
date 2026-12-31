/*
 * JCR CRM — painel de ferramentas (ícones na lateral).
 * O MESMO arquivo roda em dois lugares:
 *   - no WhatsApp Web, pela extensão (whatsapp.js faz a ligação com a página);
 *   - no CRM do Portal (crm/index.html).
 * Cada lugar entrega um "adaptador" A:
 *   ler(tabela, clienteId?) · salvar(tabela, id, mudancas) · apagar(tabela, id) · honorarios() · cnpj(numero)
 *   contato() → {nome, tel} | null · inserir(texto) → bool · abrir(tel, texto) · pref(k) / setPref(k, v) · email · ferramentas (lista opcional)
 * O texto entra na caixa da conversa e a pessoa clica em enviar. Só o "Envio automático" (ligado pela pessoa) envia sozinho.
 *   Opcionais: envio {comecar, parar, rodando} · guardarMidia(arquivo) / inserirMidia(midia) · melhorar(texto, estilo) · rascunho() · canais() · semRetorno() · dispositivo
 */
(function (raiz) {
  'use strict';
  const ETAPAS = [['novo', 'Novo lead'], ['qualificacao', 'Qualificação'], ['diagnostico', 'Diagnóstico'], ['proposta', 'Proposta enviada'], ['negociacao', 'Negociação'], ['ganho', 'Fechado'], ['perdido', 'Perdido']];
  const ABERTAS = ETAPAS.slice(0, 5).map(e => e[0]);
  const SERVICOS = [['contabil', 'Contabilidade mensal', 'mensal'], ['passivo', 'Gestão de passivo', 'unico'], ['rectrib', 'Recuperação tributária', 'exito'], ['certificado', 'Certificado digital', 'unico'], ['antt', 'Registro ANTT', 'unico'], ['outro', 'Outro serviço', 'unico']];
  const STATUS = [['lead', 'Lead'], ['cliente', 'Cliente ativo'], ['contato', 'Contato'], ['inativo', 'Inativo']];
  const MOTIVOS = ['Preço', 'Escolheu concorrente', 'Sem retorno', 'Sem orçamento agora', 'Não era o perfil', 'Resolveu sozinho', 'Outro'];
  const TIPOS_VENC = { cert_a1: 'Certificado digital A1', cert_a3: 'Certificado digital A3', rntrc: 'RNTRC / ANTT', contrato: 'Contrato de serviço', procuracao: 'Procuração e-CAC', alvara: 'Alvará / licença', parcelamento: 'Parcela de parcelamento', outro: 'Outro' };
  const RAPIDAS = [
    ['Primeiro contato', 'Olá, {contato}! Tudo bem? Aqui é {responsavel}, da JCR Consultoria. Para eu te ajudar da melhor forma, me conta: qual é a sua necessidade hoje?'],
    ['Qualificação', '{contato}, para eu preparar uma análise certinha, pode me confirmar:\n1. CNPJ da empresa\n2. Regime tributário atual (Simples, Presumido ou Real)\n3. Quem decide sobre a contratação\n4. Para quando você precisa resolver?'],
    ['Follow-up de proposta', 'Oi, {contato}! Passando para saber se conseguiu avaliar a nossa proposta. Ficou alguma dúvida que eu possa esclarecer?'],
    ['Recebi, vou verificar', 'Recebido, {contato}! Vou verificar e te dou um retorno ainda hoje.'],
    ['Fora do horário', 'Olá, {contato}! Recebemos sua mensagem fora do nosso horário de atendimento. Respondemos no próximo dia útil.'],
    ['Pedido de indicação', '{contato}, que bom ter a {empresa} com a gente! Se conhecer algum empresário que precise de contabilidade, certificado digital ou regularização de dívidas, pode me indicar?'],
  ];
  const DOCS = {
    'Contabilidade mensal': ['Contrato social e última alteração', 'Cartão CNPJ', 'RG e CPF dos sócios', 'Comprovante de endereço da empresa e dos sócios', 'Certificado digital A1', 'Última declaração do Simples ou ECF', 'Relação de funcionários e folha do último mês', 'Contato do contador anterior'],
    'Gestão de passivo': ['Cartão CNPJ', 'Procuração no e-CAC', 'Relatório de situação fiscal', 'Faturamento dos últimos 12 meses', 'Balanço e DRE do último ano', 'Intimações ou notificações recebidas'],
    'Recuperação tributária': ['XML das notas dos últimos 5 anos', 'PGDAS-D ou EFD-Contribuições do período', 'Guias pagas (DAS, DARF, GARE)', 'Contrato social', 'Certificado digital ou procuração no e-CAC'],
    'Certificado digital': ['RG ou CNH do titular', 'CPF do titular', 'Contrato social ou requerimento de empresário', 'Comprovante de endereço', 'E-mail e celular do titular'],
    'Registro ANTT': ['CRLV do veículo atualizado', 'CNH do responsável', 'Cartão CNPJ ou CPF', 'Comprovante de endereço', 'Contrato de arrendamento, se o veículo não for próprio'],
    'Imposto de renda (IRPF)': ['Declaração do ano anterior', 'Informe de rendimentos', 'Informes dos bancos', 'Recibos médicos e de escola', 'CPF dos dependentes', 'Documentos de compra ou venda de bens'],
  };
  // [id, nome, desenho do ícone]
  const FERR = [
    ['hoje', 'Meu dia', '<path d="M4 12l8-8 8 8M6 10v10h12V10"/>'],
    ['ficha', 'Ficha do cliente', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'],
    ['rapidas', 'Respostas rápidas', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
    ['notas', 'Anotações', '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>'],
    ['funil', 'Funil de vendas', '<path d="M3 4h18l-7 9v7l-4-2v-5z"/>'],
    ['tarefas', 'Lembretes e tarefas', '<path d="M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4"/>'],
    ['agendar', 'Mensagens agendadas', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>'],
    ['followup', 'Follow up: quem não respondeu', '<path d="M4 5h16v11H9l-5 4zM12 8v3l2 1"/>'],
    ['campanha', 'Envio para lista', '<path d="M3 10v4h4l8 5V5L7 10zM18 9a4 4 0 010 6"/>'],
    ['robo', 'Robô de respostas', '<path d="M5 8h14v11H5zM12 8V4M9 13v1M15 13v1M2 12v3M22 12v3"/>'],
    ['ia', 'Melhorar texto com IA', '<path d="M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.5 18.5h5"/>'],
    ['aniversarios', 'Aniversariantes', '<path d="M4 21V12h16v9zM4 16h16M12 12V8M12 5v.5"/>'],
    ['etiquetas', 'Etiquetas', '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'],
    ['docs', 'Pedir documentos', '<path d="M14 3H6v18h12V7zM14 3v4h4M9 14l2 2 4-4"/>'],
    ['cobranca', 'Honorários em aberto', '<circle cx="12" cy="12" r="9"/><path d="M15 9c-1-2-6-2-6 0 0 3 6 2 6 5 0 2-5 2-6 0M12 6v12"/>'],
    ['vencimentos', 'Vencimentos', '<path d="M4 5h16v16H4zM4 10h16M8 2v5M16 2v5"/>'],
    ['cnpj', 'Consultar CNPJ', '<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>'],
    ['link', 'Iniciar conversa e gerar link', '<path d="M10 14l4-4M8 11l-3 3a4 4 0 006 6l3-3M16 13l3-3a4 4 0 00-6-6l-3 3"/>'],
    ['google', 'Agenda e Contatos do Google', '<path d="M4 5h16v16H4zM4 9h16M9 15h6M12 12v6"/>'],
    ['importar', 'Importar contatos e etiquetas', '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'],
    ['privado', 'Modo privado (desfoca a tela)', '<path d="M3 3l18 18M10 6a9 9 0 0111 6 12 12 0 01-3 4M6 8a12 12 0 00-3 4c2 4 5 6 9 6l3-.5"/>'],
    ['config', 'Assinatura e PIX', '<path d="M4 20l4-1L20 7l-3-3L5 16zM14 21h7"/>'],
  ];

  // ---------- funções puras (testadas em tests/extensao-crm.test.js) ----------
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dig = s => String(s || '').replace(/\D/g, '');
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // Compara telefones com ou sem 55 e com ou sem o 9 do celular
  function chaveTel(t) {
    let d = dig(t);
    if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
    if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3);
    return d.length === 10 ? d : '';
  }
  const waNum = t => { const d = dig(t); return !d ? '' : d.length <= 11 ? '55' + d : d; };
  function acharCliente(contato, clientes) {
    if (!contato) return null;
    if (contato.clienteId) return clientes.find(c => c.id === contato.clienteId) || null;
    const k = chaveTel(contato.tel);
    if (k) return clientes.find(c => chaveTel(c.whatsapp) === k) || null;
    // Sem telefone visível: só aceita o nome se ele identificar um cliente só
    const n = semAcento(contato.nome);
    if (!n) return null;
    const porVinculo = clientes.filter(c => semAcento(c.nomeWhats) === n);
    if (porVinculo.length) return porVinculo.length === 1 ? porVinculo[0] : null;
    const l = clientes.filter(c => [c.nome, c.fantasia, c.contato].some(x => semAcento(x) === n));
    return l.length === 1 ? l[0] : null;
  }
  const brl = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const isoLocal = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hoje = () => isoLocal(new Date());
  const mais = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
  const br = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';
  const nomeCli = c => c ? (c.fantasia || c.nome || 'Sem nome') : '';
  const valorNeg = n => n.cobranca === 'exito' ? (Number(n.valor) || (Number(n.creditoEstimado) || 0) * (Number(n.percentualExito) || 0) / 100) : Number(n.valor) || 0;
  function preencher(texto, x) {
    const v = { contato: String(x.contato || '').split(' ')[0], empresa: x.empresa || 'sua empresa', responsavel: x.responsavel || 'nossa equipe', valor: x.valor || '', vencimento: x.vencimento || '', pix: x.pix || '', servico: x.servico || 'nossos serviços' };
    return String(texto).replace(/\{(contato|empresa|responsavel|valor|vencimento|pix|servico)\}/g, (_, k) => v[k]).replace(/, *([!.?])/g, '$1').replace(/ ,/g, ',').replace(/^, */, '').replace(/ {2,}/g, ' ');
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const vencida = t => !t.feita && t.vencimento && (t.vencimento < hoje() || (t.vencimento === hoje() && t.hora && t.hora <= new Date().toTimeString().slice(0, 5)));

  function resumoCnpj(j) {
    const sn = x => x === true ? 'Sim' : x === false ? 'Não' : 'Não informado';
    return { cnpj: String(j.cnpj).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'), nome: j.razao_social || '', fantasia: j.nome_fantasia || '', situacao: j.descricao_situacao_cadastral || '', abertura: j.data_inicio_atividade || '', atividade: j.cnae_fiscal_descricao || '', porte: j.porte || '', simples: sn(j.opcao_pelo_simples), mei: sn(j.opcao_pelo_mei), cidade: j.municipio || '', uf: j.uf || '', socios: (j.qsa || []).map(s => s.nome_socio).filter(Boolean).join(', ') };
  }

  const passos = t => String(t || '').split(/\n\s*---\s*(?:\n|$)/).map(x => x.trim()).filter(Boolean);
  // Próxima data: no fim do mês fica no último dia (31/01 → 28/02)
  function proxima(iso, rep) {
    const [a, m, d] = iso.split('-').map(Number);
    if (rep === 'semana') return isoLocal(new Date(a, m - 1, d + 7));
    return isoLocal(new Date(a, m, Math.min(d, new Date(a, m + 1, 0).getDate())));
  }
  // Mensagem agendada para sair sozinha agora: só no computador em que foi marcada e até 1 hora de atraso
  function agendadaVez(tarefas, dispositivo, agora) {
    const d = new Date(agora), dia = isoLocal(d), min = d.getHours() * 60 + d.getMinutes(), m = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    return tarefas.filter(t => !t.feita && t.mensagem && t.telefone && t.auto && t.auto === dispositivo && t.vencimento === dia && t.hora && min >= m(t.hora) && min - m(t.hora) <= 60).sort((a, b) => a.hora.localeCompare(b.hora))[0] || null;
  }
  // Contatos de um arquivo do celular (.vcf) ou do Google/planilha (.csv)
  function lerContatos(texto) {
    const porTel = new Map(); let semTel = 0;
    const por = (nome, tels, ets) => {
      const t = tels.map(x => dig(x).replace(/^0+/, '')).filter(chaveTel); nome = String(nome || '').trim(); if (!t.length) { if (nome) semTel++; return; }
      const tel = waNum(t.find(x => x.replace(/^55(?=\d{10,11}$)/, '').length === 11) || t[0]), k = chaveTel(tel), p = porTel.get(k) || { tel, nome: '', salvo: true, etiquetas: [] };
      p.nome = p.nome || nome; ets.map(e => e.trim()).filter(e => e && !/^\*|^mycontacts$/i.test(e)).forEach(e => { if (!p.etiquetas.includes(e)) p.etiquetas.push(e); }); porTel.set(k, p);
    };
    texto = String(texto).replace(/^\ufeff/, '');
    if (/BEGIN:VCARD/i.test(texto)) {
      const qp = s => { try { return decodeURIComponent(s.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1')); } catch (_) { return s; } };
      texto.replace(/=\r?\n/g, '').replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).forEach(c => {
        const v = { FN: [], N: [], TEL: [], CATEGORIES: [] };
        c.split(/\r?\n/).forEach(l => { const m = l.match(/^(?:item\d+\.)?(FN|N|TEL|CATEGORIES)((?:;[^:]*)?):(.*)$/i); if (m) v[m[1].toUpperCase()].push((/QUOTED-PRINTABLE/i.test(m[2]) ? qp(m[3]) : m[3]).replace(/\\([,;])/g, '$1').replace(/^tel:/i, '')); });
        por(v.FN[0] || (v.N[0] || '').split(';').slice(0, 2).reverse().join(' '), v.TEL, v.CATEGORIES.join(',').split(','));
      });
    } else {
      const cab = texto.split(/\r?\n/)[0], sep = [',', ';', '\t'].sort((a, b) => cab.split(b).length - cab.split(a).length)[0], ls = [[]]; let x = '', asp = false;
      for (let i = 0; i < texto.length; i++) { const ch = texto[i]; if (asp) { if (ch === '"') { if (texto[i + 1] === '"') { x += '"'; i++; } else asp = false; } else x += ch; } else if (ch === '"') asp = true; else if (ch === sep) { ls.at(-1).push(x); x = ''; } else if (ch === '\n') { ls.at(-1).push(x.replace(/\r$/, '')); x = ''; ls.push([]); } else x += ch; }
      ls.at(-1).push(x);
      const h = ls.shift().map(c => semAcento(c).trim()), col = r => h.map((c, i) => r.test(c) ? i : -1).filter(i => i >= 0);
      const cn = col(/^(name|nome|nome completo|contato|razao social)$/), cp = col(/^(first name|given name|middle name|last name|family name|sobrenome)$/), ct = col(/phone.*value|^(phone|mobile|telefone|celular|whatsapp|numero|fone)/), ce = col(/^(labels|group membership|etiquetas?|marcadores)$/);
      if (!ct.length) throw new Error('Não achei a coluna de telefone neste arquivo.');
      ls.forEach(l => { if (l.join('').trim()) por(cn.map(i => l[i]).find(Boolean) || cp.map(i => l[i]).filter(Boolean).join(' '), ct.flatMap(i => String(l[i] || '').split(':::')), ce.flatMap(i => String(l[i] || '').split(/ ::: |[,;]/))); });
    }
    const contatos = [...porTel.values()]; if (!contatos.length) throw new Error('Não encontrei contatos com telefone neste arquivo.');
    return { contatos, etiquetas: [...new Set(contatos.flatMap(p => p.etiquetas))], listas: [], semTel };
  }
  // Próximo passo do envio automático. Cada item: feito = ok | pulou | falhou | duvida | enviando
  const letras = t => semAcento(t).replace(/[^a-z0-9]/g, '');
  function passoEnvio(camp, agora, enviadasHoje) {
    if (!camp || !camp.auto || !camp.auto.ativo) return 'nada';
    const x = camp.itens.find(y => !y.feito || y.feito === 'enviando'); if (!x) return 'fim';
    if (x.feito === 'enviando') return 'duvida'; // a página fechou no meio: não repete, para não mandar duas vezes
    if (x.abertoEm) return agora - x.abertoEm < 75000 ? 'enviar' : 'falhou';
    const u = camp.itens.slice(camp.auto.desde || 0).filter(y => y.feito && y.feito !== 'pulou').slice(-3); if (u.length === 3 && u.every(y => y.feito !== 'ok')) return 'pausar';
    const d = new Date(agora); if (d.getDay() === 0 || d.getHours() < 8 || d.getHours() >= 18) return 'horario';
    if (enviadasHoje >= camp.auto.limite) return 'limite';
    return agora < (camp.auto.proximo || 0) ? 'esperar' : 'abrir';
  }
  // Quem entra no envio para lista: com WhatsApp, sem repetir número e sem etiqueta que contenha "Não enviar"
  function publico(clientes, negocios, filtro) {
    const [t, ...r] = String(filtro).split(':'), x = r.join(':'), vistos = new Set();
    return clientes.filter(c => {
      const k = chaveTel(c.whatsapp) || dig(c.whatsapp); if (!k || vistos.has(k) || (c.etiquetas || []).some(e => semAcento(e).includes('nao enviar'))) return false;
      const ok = t === 'tag' ? (c.etiquetas || []).includes(x) : t === 'status' ? (c.status || 'lead') === x : t === 'etapa' ? negocios.some(n => n.clienteId === c.id && n.etapa === x) : false;
      if (ok) vistos.add(k); return ok;
    });
  }
  const jid = x => String((x && (x._serialized || x)) || '');
  // Junta contatos, etiquetas e listas do WhatsApp Web. Contato sem telefone conhecido é contado, não importado.
  function montarAgenda(contatos, etiquetas, ligacoes, listas) {
    const fone = {}, porTel = new Map(); let semTel = 0;
    const num = x => { const m = jid(x).match(/^(\d{8,15})(?::\d+)?@(c\.us|s\.whatsapp\.net)$/); return m ? m[1] : ''; };
    contatos.forEach(c => { const t = num(c.id) || num(c.phoneNumber); if (t) fone[jid(c.id)] = t; });
    const achar = x => num(x) || fone[jid(x)] || '';
    const pegar = t => { if (!porTel.has(t)) porTel.set(t, { tel: t, nome: '', salvo: false, etiquetas: [] }); return porTel.get(t); };
    contatos.forEach(c => { const id = jid(c.id); if (!/@(c\.us|lid|s\.whatsapp\.net)$/.test(id)) return; const t = achar(id); if (!t) { if (c.name) semTel++; return; } const p = pegar(t), l = [id, jid(c.lid)].find(x => /^\d+@lid$/.test(x)); if (l) p.lid = dig(l); if (c.name) { p.nome = c.name; p.salvo = true; } else if (!p.nome) p.nome = c.verifiedName || c.pushname || ''; });
    // Nome de cada número ou código: o salvo na agenda ou, sem ele, o que a pessoa colocou no próprio WhatsApp
    const apelidos = {};
    contatos.forEach(c => { const id = jid(c.id), n = String(c.name || c.verifiedName || c.pushname || '').trim(); if (!n || semNome({ nome: n }) || !/@(c\.us|lid|s\.whatsapp\.net)$/.test(id)) return; [chaveTel(achar(id)), ...[id, jid(c.lid)].filter(x => /^\d+@lid$/.test(x)).map(dig)].forEach(k => { if (k && (c.name || !apelidos[k])) apelidos[k] = n.slice(0, 120); }); });
    const por = (p, e) => { if (e && !p.etiquetas.includes(e)) p.etiquetas.push(e); };
    const nomeEt = Object.fromEntries(etiquetas.map(e => [String(e.id), String(e.name || '').trim()]));
    ligacoes.forEach(l => { const t = achar(l.associationId), n = nomeEt[String(l.labelId)]; if (t && n) por(pegar(t), n); });
    const ls = [];
    listas.forEach(l => { const nome = String(l.name || l.listName || l.subject || '').trim(), m = (l.participants || l.recipients || l.audience || []).map(x => achar(x && typeof x === 'object' && !x._serialized ? x.id || x.wid || x.jid : x)).filter(Boolean); if (!nome || !m.length) return; ls.push({ nome, total: m.length }); m.forEach(t => por(pegar(t), 'Lista: ' + nome)); });
    return { contatos: [...porTel.values()], etiquetas: [...new Set(Object.values(nomeEt).filter(Boolean))], listas: ls, semTel, apelidos };
  }
  // Conversas sem nome (ou só com número) que podem ganhar um; nome já preenchido não é trocado
  function nomesQueFaltam(conversas, apelidos) {
    return conversas.filter(c => semNome(c)).map(c => ({ id: c.id, nome: [c.telefone, c.externo].map(t => apelidos[chaveTel(t)] || apelidos[dig(t)]).find(Boolean) })).filter(x => x.nome);
  }
  const semNome = c => /^[\d\s()+.-]*$/.test(String(c.nome || ''));
  // Decide o que gravar: quem já está no CRM só ganha etiquetas, e o nome se a ficha só tinha o número; nada preenchido é trocado
  function planoImportacao(ag, clientes, so, novoId) {
    const chave = t => chaveTel(t) || dig(t), porTel = new Map(clientes.filter(c => chave(c.whatsapp)).map(c => [chave(c.whatsapp), c])), linhas = []; let novos = 0, atualizados = 0;
    ag.contatos.filter(p => p.etiquetas.length || (so !== 'etiquetas' && p.salvo) || ((p.nome || p.lid) && porTel.has(chave(p.tel)))).forEach(p => {
      const k = chave(p.tel), c = porTel.get(k);
      if (c) {
        const et = [...new Set([...(c.etiquetas || []), ...p.etiquetas])], muda = {};
        if (et.length !== (c.etiquetas || []).length) muda.etiquetas = et;
        if (p.nome && !semNome(p) && semNome(c)) { muda.nome = p.nome; if (semNome({ nome: c.contato })) muda.contato = p.nome; if (!c.nomeWhats) muda.nomeWhats = p.nome; }
        // Nome que veio da importação e ninguém editou: vale o que está salvo na agenda do WhatsApp (só na leitura do WhatsApp Web)
        else if (ag.apelidos && p.salvo && p.nome && !semNome(p) && c.importado && c.nome === c.nomeWhats && c.nome !== p.nome) { if (!c.contato || c.contato === c.nome) muda.contato = p.nome; muda.nome = muda.nomeWhats = p.nome; }
        if (p.lid && c.lid !== p.lid) muda.lid = p.lid; // código interno do WhatsApp: liga a conversa que chega sem telefone
        if (!Object.keys(muda).length) return;
        const { id, ...d } = c, j = linhas.find(l => l.id === id); Object.assign(c, muda);
        if (j) Object.assign(j.dados, muda); else { linhas.push({ id, dados: { ...d, ...muda, atualizadoEm: Date.now() } }); atualizados++; }
        return;
      }
      const d = { tipo: 'PF', status: 'contato', nome: p.nome || p.tel, contato: p.nome, whatsapp: p.tel, nomeWhats: p.nome, origem: 'WhatsApp', regime: 'Não informado', etiquetas: p.etiquetas.slice(), servicosAtivos: [], importado: true, ...(p.lid ? { lid: p.lid } : {}), criadoEm: Date.now(), atualizadoEm: Date.now() }, id = novoId(p);
      linhas.push({ id, dados: d }); porTel.set(k, { ...d, id }); novos++;
    });
    return { linhas, novos, atualizados };
  }

  const CSS = `
:host{all:initial;--m:#212839;--o:#A37929;--oc:#EFCF86;--l:#D9DCE3;--t:#161B27;--s:#5B616D;--f:#FDFDFD;--f2:#ECEDF1;font:14px/1.45 "IBM Plex Sans","Segoe UI",system-ui,sans-serif;color:var(--t)}
*{box-sizing:border-box}[hidden]{display:none!important}
.barra{position:fixed;top:var(--topo,0);right:0;bottom:0;width:52px;background:var(--m);border-left:2px solid var(--o);display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 0;overflow-y:auto;z-index:9001;scrollbar-width:none}
.barra button{all:unset;box-sizing:border-box;cursor:pointer;width:40px;height:40px;flex:none;border-radius:8px;display:grid;place-items:center;color:#DfE2EA;position:relative}
.barra button:hover{background:#343d54}.barra button.on{background:var(--oc);color:var(--m)}.barra button:focus-visible,.p button:focus-visible{outline:2px solid var(--oc);outline-offset:1px}
svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.n{position:absolute;top:1px;right:1px;background:#B23A3A;color:#fff;border-radius:9px;font-size:10px;font-weight:700;min-width:16px;padding:0 4px;text-align:center}
.p{position:fixed;top:var(--topo,0);right:52px;bottom:0;width:360px;max-width:calc(100vw - 52px);background:#F3F4F6;border-left:1px solid var(--l);box-shadow:-6px 0 20px rgba(33,40,57,.14);display:flex;flex-direction:column;z-index:9000}
.c{display:flex;align-items:center;gap:8px;padding:12px 14px;background:var(--f);border-bottom:1px solid var(--l)}.c h2{margin:0;font-size:16px;flex:1}
.q{padding:8px 14px;background:#F6ECD6;font-size:13px}.b{padding:12px 14px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:10px}
.k{background:var(--f);border:1px solid var(--l);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}.k.al{border-left:3px solid #B23A3A}
.k b{font-size:14px}.k p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.d{color:var(--s);font-size:12.5px}h3{margin:6px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--s)}
.r{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.r>input,.r>select{flex:1;min-width:0}
input,select,textarea{font:inherit;color:var(--t);background:var(--f);border:1px solid #C4C8D1;border-radius:6px;padding:7px 9px;width:100%}input[type=checkbox]{width:auto;flex:none!important}textarea{min-height:76px;resize:vertical}
label{display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:var(--s)}label.ck{flex-direction:row;align-items:center;gap:8px;font-size:14px;color:var(--t)}
.bt{all:unset;box-sizing:border-box;cursor:pointer;font-weight:600;font-size:13px;padding:6px 11px;border-radius:6px;background:var(--f2);border:1px solid #C4C8D1}.bt:hover{border-color:var(--o)}.bt.pr{background:var(--m);color:#fff;border-color:var(--m)}.bt.x{color:#B23A3A;background:none;border-color:transparent;padding:6px}.bt[disabled]{opacity:.5}
.tg{display:inline-flex;gap:4px;align-items:center;background:#F6ECD6;border:1px solid var(--oc);border-radius:12px;padding:1px 9px;font-size:12.5px;cursor:pointer}.tg.off{background:var(--f);border-color:#C4C8D1}
.av{position:absolute;left:14px;right:14px;bottom:14px;background:var(--m);color:#fff;padding:10px 12px;border-radius:8px}`;

  function montar(A) {
    const host = document.createElement('div'); host.id = 'jcr-crm-painel';
    const sh = host.attachShadow({ mode: 'open' });
    const st = new CSSStyleSheet(); st.replaceSync(CSS); sh.adoptedStyleSheets = [st];
    const lista = FERR.filter(f => (!A.ferramentas || A.ferramentas.includes(f[0])) && (f[0] !== 'importar' || A.agenda) && (f[0] !== 'privado' || A.privado));
    const cx = document.createElement('div'); sh.append(cx);
    cx.innerHTML = `<nav class="barra" aria-label="Ferramentas JCR">${lista.map(f => `<button data-f="${f[0]}" title="${f[1]}" aria-label="${f[1]}"><svg viewBox="0 0 24 24" aria-hidden="true">${f[2]}</svg>${f[0] === 'hoje' || f[0] === 'agendar' ? '<span class="n" hidden></span>' : ''}</button>`).join('')}</nav>
      <section class="p" hidden><div class="c"><h2></h2><button class="bt" data-a="atualizar" title="Atualizar">Atualizar</button><button class="bt" data-a="fechar" aria-label="Fechar">✕</button></div><div class="q" hidden></div><div class="b"></div><div class="av" role="status" hidden></div></section>`;
    // As teclas digitadas aqui não podem chegar ao WhatsApp (ele rouba o foco)
    ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut', 'input', 'beforeinput'].forEach(ev => host.addEventListener(ev, e => e.stopPropagation()));
    const $ = s => sh.querySelector(s), corpo = $('.b');
    const v = id => { const e = sh.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value.trim()) : ''; };
    const D = { clientes: [], negocios: [], tarefas: [], vencimentos: [], equipe: [], rapidas: null, modelos: {}, pronto: false };
    let atual = '', escolhido = '', busca = '', filtroTag = '', filtroCat = '', camp = null, pref = { nome: '', assinar: false, pix: '' }, armado = null, sujo = false, tAv, ultimoCnpj = null, seq = 0;

    const avisar = m => { const a = $('.av'); a.textContent = m; a.hidden = false; clearTimeout(tAv); tAv = setTimeout(() => { a.hidden = true; }, 4000); };
    const lin = l => l.map(r => Object.assign({}, r.dados, { id: r.id }));
    async function carregar() {
      const [c, n, t, w, cfg, p] = await Promise.all([A.ler('crm_clientes'), A.ler('crm_negocios'), A.ler('crm_tarefas'), A.ler('crm_vencimentos'), A.ler('crm_config'), A.pref('painel')]); camp = await A.pref('campanha') || null;
      D.clientes = lin(c).sort((a, b) => nomeCli(a).localeCompare(nomeCli(b), 'pt-BR')); D.negocios = lin(n); D.tarefas = lin(t); D.vencimentos = lin(w);
      const g = id => (cfg.find(x => x.id === id) || {}).dados || {};
      D.equipe = g('equipe').membros || []; D.rapidas = g('rapidas').itens || null; D.robo = g('chatbot'); pref = Object.assign(pref, p || {}); D.pronto = true; selos(); if (A.privacidade) A.privacidade(pref.priv || {});
    }
    const eu = () => { const m = D.equipe.find(x => (x.email || '').toLowerCase() === (A.email || '').toLowerCase()) || (D.equipe.length === 1 ? D.equipe[0] : null); return m ? m.id : ''; };
    const minhas = l => l.filter(t => !t.responsavel || !eu() || t.responsavel === eu());
    const cli = () => (escolhido && D.clientes.find(c => c.id === escolhido)) || acharCliente(A.contato(), D.clientes);
    const porId = id => D.clientes.find(c => c.id === id);
    const rapidas = () => D.rapidas || RAPIDAS.map((r, i) => ({ id: 'p' + i, titulo: r[0], texto: r[1] }));
    const ctx = (c, x) => { const k = A.contato(); return Object.assign({ contato: (c && (c.contato || (c.tipo === 'PF' ? c.nome : ''))) || (k && !dig(k.nome).length ? k.nome : ''), empresa: nomeCli(c), responsavel: pref.nome || (D.equipe.find(m => m.id === eu()) || {}).nome, pix: pref.pix }, x || {}); };
    const assinar = t => pref.assinar && pref.nome ? `*${pref.nome}:*\n${t}` : t;
    function selos() {
      const a = minhas(D.tarefas.filter(vencida)), s = (f, n) => { const e = $(`[data-f=${f}] .n`); if (e) { e.textContent = n; e.hidden = !n; } };
      s('hoje', a.filter(t => !t.mensagem).length); s('agendar', a.filter(t => t.mensagem).length);
    }
    const opc = (l, s, vazio) => (vazio != null ? `<option value="">${esc(vazio)}</option>` : '') + l.map(o => `<option value="${esc(o[0])}"${o[0] === s ? ' selected' : ''}>${esc(o[1])}</option>`).join('');
    const optCli = s => opc(D.clientes.map(c => [c.id, nomeCli(c)]), s, 'Escolha o cliente');
    const vazio = t => `<div class="k"><p class="d">${esc(t)}</p></div>`;
    const bt = (a, txt, id, cls) => `<button class="bt ${cls || ''}" data-a="${a}" data-id="${esc(id || '')}">${esc(txt)}</button>`;
    const cardTarefa = t => `<div class="k ${vencida(t) ? 'al' : ''}"><b>${esc(t.titulo)}</b><span class="d">${br(t.vencimento)} ${esc(t.hora || '')}${t.repetir ? (t.repetir === 'mes' ? ' · todo mês' : ' · toda semana') : ''}${t.auto ? ' · envia sozinho' : ''}${porId(t.clienteId) ? ' · ' + esc(nomeCli(porId(t.clienteId))) : ''}</span>${t.mensagem ? `<p>${esc(t.mensagem)}</p>` : ''}<div class="r">${t.mensagem ? bt('mandar', 'Abrir com o texto', t.id, 'pr') : ''}${bt('feita', t.mensagem ? 'Já enviei' : 'Concluir', t.id)}${bt('del-tarefa', 'Excluir', t.id, 'x')}</div></div>`;
    const ordT = (a, b) => ((a.vencimento || '9') + (a.hora || '99')).localeCompare((b.vencimento || '9') + (b.hora || '99'));

    const TELAS = {
      hoje() {
        const t = minhas(D.tarefas.filter(x => !x.feita && x.vencimento && x.vencimento <= hoje())).sort(ordT);
        const par = D.negocios.filter(n => ABERTAS.includes(n.etapa) && Date.now() - (n.etapaDesde || n.criadoEm || Date.now()) > 7 * 864e5);
        const ve = D.vencimentos.filter(x => (x.status || 'pendente') === 'pendente' && x.data && x.data <= mais(15));
        return `<h3>Tarefas e mensagens de hoje (${t.length})</h3>${t.map(cardTarefa).join('') || vazio('Nada para hoje.')}
          <h3>Negócios parados há mais de 7 dias (${par.length})</h3>${par.map(cardNeg).join('') || vazio('Nenhum negócio parado.')}
          <h3>Vencem em até 15 dias (${ve.length})</h3>${ve.map(cardVenc).join('') || vazio('Nenhum vencimento próximo.')}`;
      },
      ficha() {
        const c = cli(), k = A.contato();
        if (!c) return `${k ? `<div class="k"><b>${esc(k.nome || k.tel)}</b><span class="d">Este contato ainda não está no CRM.</span></div>` : vazio('Abra uma conversa para ver a ficha do cliente.')}
          <h3>Cadastrar como lead</h3><div class="k"><label>Nome ou empresa<input id="nc-nome" value="${esc(k && !chaveTel(k.nome) ? k.nome : '')}"></label><label>WhatsApp<input id="nc-tel" value="${esc(k ? k.tel : '')}" placeholder="(19) 99999-9999"></label><label>Interesse<select id="nc-serv">${opc(SERVICOS, '', 'Ainda não sei')}</select></label>${bt('novo-lead', 'Cadastrar', '', 'pr')}</div>
          ${k && D.clientes.length ? `<h3>Já é cliente?</h3><div class="k"><select id="vc-cli" aria-label="Cliente">${optCli('')}</select>${bt('vincular', 'Ligar esta conversa ao cliente')}</div>` : ''}`;
        const ns = D.negocios.filter(n => n.clienteId === c.id), ts = D.tarefas.filter(t => t.clienteId === c.id && !t.feita).sort(ordT), ve = D.vencimentos.filter(x => x.clienteId === c.id && (x.status || 'pendente') === 'pendente');
        return `<div class="k"><b>${esc(nomeCli(c))}</b><span class="d">${esc([c.nome !== nomeCli(c) && c.nome, c.documento, c.regime, c.cidade].filter(Boolean).join(' · '))}</span>${c.mensalidade ? `<span class="d">Mensalidade: ${brl(c.mensalidade)}</span>` : ''}${c.obs ? `<p>${esc(c.obs)}</p>` : ''}<div class="r">${(c.etiquetas || []).map(e => `<span class="tg">${esc(e)}</span>`).join('')}</div></div>
          <div class="k"><label>Situação<select id="fc-status">${opc(STATUS, c.status || 'lead')}</select></label><label>Responsável<select id="fc-resp">${opc(D.equipe.map(m => [m.id, m.nome]), c.responsavel, 'Sem responsável')}</select></label><label>Nome do contato<input id="fc-contato" value="${esc(c.contato)}"></label><label>WhatsApp<input id="fc-tel" value="${esc(c.whatsapp)}"></label><label>E-mail<input id="fc-email" value="${esc(c.email)}"></label>${bt('salvar-ficha', 'Salvar ficha', c.id, 'pr')}</div>
          <div class="k"><b>Atendimento</b><div class="r"><select id="tr-para" aria-label="Transferir para">${opc(D.equipe.map(m => [m.id, m.nome]), '', 'Transferir para…')}</select>${bt('transferir', 'Transferir', c.id)}</div><input id="tr-obs" placeholder="Recado ou resumo (opcional)" aria-label="Recado">${bt('finalizar', 'Finalizar atendimento', c.id)}</div>
          <h3>Negócios</h3>${ns.map(cardNeg).join('') || vazio('Nenhum negócio.')}<h3>Tarefas</h3>${ts.map(cardTarefa).join('') || vazio('Nenhuma tarefa aberta.')}${ve.length ? '<h3>Vencimentos</h3>' + ve.map(cardVenc).join('') : ''}`;
      },
      rapidas() {
        const q = semAcento(busca), cats = [...new Set(rapidas().map(r => r.categoria).filter(Boolean))].sort(), l = rapidas().filter(r => (!filtroCat || r.categoria === filtroCat) && (!q || semAcento(r.titulo + ' ' + r.texto).includes(q))), c = cli();
        return `<input id="busca" type="search" placeholder="Buscar resposta" aria-label="Buscar resposta" value="${esc(busca)}">${cats.length ? `<select id="rp-filtro" aria-label="Categoria">${opc(cats.map(x => [x, x]), filtroCat, 'Todas as categorias')}</select>` : ''}${l.map(r => `<div class="k"><b>${esc(r.titulo)}</b>${r.categoria ? `<span class="d">${esc(r.categoria)}</span>` : ''}${r.atalho ? `<span class="d">Atalho: ${esc(r.atalho)}</span>` : ''}${r.midia ? `<span class="d">Arquivo: ${esc(r.midia.nome)}</span>` : ''}${passos(r.texto).map((p, i, t) => `<p>${t.length > 1 ? `<b>${i + 1}.</b> ` : ''}${esc(preencher(p, ctx(c)))}</p>`).join('')}<div class="r">${passos(r.texto).map((_, i, t) => `<button class="bt pr" data-a="usar-rapida" data-id="${esc(r.id)}" data-p="${i}">${t.length > 1 ? 'Usar ' + (i + 1) : 'Usar'}</button>`).join('')}${r.midia ? bt('usar-midia', 'Colocar arquivo', r.id, 'pr') : ''}${bt('ed-rapida', 'Editar', r.id)}${bt('del-rapida', 'Excluir', r.id, 'x')}</div></div>`).join('') || vazio('Nenhuma resposta encontrada.')}
          <h3 id="rp-t">Nova resposta</h3><div class="k"><input id="rp-id" type="hidden"><label>Título<input id="rp-tit"></label><label>Categoria (opcional)<input id="rp-cat" placeholder="Ex.: Vendas, Fiscal, Cobrança"></label><label>Atalho (opcional)<input id="rp-atl" placeholder="/boleto"></label><label>Texto<textarea id="rp-txt"></textarea></label>${A.guardarMidia ? `<label>Foto, áudio, vídeo, figurinha ou PDF (até 15 MB)<input id="rp-arq" type="file" accept="image/*,audio/*,video/mp4,application/pdf"></label><label class="ck"><input type="checkbox" id="rp-semarq">Tirar o arquivo atual ao salvar</label>` : ''}<span class="d">Com o atalho, digite /boleto e um espaço na conversa e o texto entra. Já vêm prontos: /pix e /nome. Preenche sozinho: {contato} {empresa} {responsavel} {pix}. Para um script com várias mensagens, separe cada uma com uma linha só com ---</span>${bt('salvar-rapida', 'Salvar para a equipe', '', 'pr')}</div>`;
      },
      async notas() {
        const c = cli(); if (!c) return seletor('Escolha de quem é a anotação.');
        const l = lin(await A.ler('crm_atividades', c.id)).sort((a, b) => (b.data || 0) - (a.data || 0));
        return `<div class="k"><label>Anotação sobre ${esc(nomeCli(c))}<textarea id="nt-txt"></textarea></label><div class="r"><select id="nt-tipo" aria-label="Tipo">${opc([['nota', 'Anotação'], ['whatsapp', 'WhatsApp'], ['ligacao', 'Ligação'], ['email', 'E-mail'], ['reuniao', 'Reunião']], 'nota')}</select>${bt('salvar-nota', 'Salvar', c.id, 'pr')}</div></div>
          <h3>Histórico</h3>${l.slice(0, 60).map(a => `<div class="k"><p>${esc(a.texto)}</p><span class="d">${new Date(a.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></div>`).join('') || vazio('Nenhum registro ainda.')}`;
      },
      funil() {
        const c = cli();
        return `<div class="k"><b>Novo negócio</b><select id="ng-cli" aria-label="Cliente">${optCli(c && c.id)}</select><div class="r"><select id="ng-serv" aria-label="Serviço">${opc(SERVICOS, 'contabil')}</select><input id="ng-valor" type="number" min="0" step="0.01" placeholder="Valor R$" aria-label="Valor"></div>${bt('novo-neg', 'Criar', '', 'pr')}</div>
          ${ETAPAS.slice(0, 5).map(e => { const l = D.negocios.filter(n => n.etapa === e[0]); return `<h3>${e[1]} (${l.length}) · ${brl(l.reduce((s, n) => s + valorNeg(n), 0))}</h3>${l.map(cardNeg).join('')}`; }).join('')}`;
      },
      tarefas() {
        const c = cli(), l = D.tarefas.filter(t => !t.feita && !t.mensagem).sort(ordT);
        return `<div class="k"><b>Novo lembrete</b><input id="tf-tit" placeholder="O que fazer" aria-label="O que fazer"><select id="tf-cli" aria-label="Cliente">${optCli(c && c.id)}</select><div class="r"><input id="tf-dia" type="date" value="${hoje()}" aria-label="Dia"><input id="tf-hora" type="time" aria-label="Hora"></div><select id="tf-resp" aria-label="Responsável">${opc(D.equipe.map(m => [m.id, m.nome]), eu(), 'Toda a equipe')}</select>${bt('nova-tarefa', 'Criar lembrete', '', 'pr')}</div>${l.map(cardTarefa).join('') || vazio('Nenhuma tarefa em aberto.')}`;
      },
      agendar() {
        const c = cli(), k = A.contato(), l = D.tarefas.filter(t => !t.feita && t.mensagem).sort(ordT);
        return `<div class="k"><b>Agendar mensagem</b><label>WhatsApp<input id="ag-tel" value="${esc((c && c.whatsapp) || (k && k.tel) || '')}" placeholder="(19) 99999-9999"></label><div class="r"><input id="ag-dia" type="date" value="${hoje()}" aria-label="Dia"><input id="ag-hora" type="time" value="09:00" aria-label="Hora"></div><label>Repetir<select id="ag-rep">${opc([['semana', 'Toda semana'], ['mes', 'Todo mês']], '', 'Não repetir')}</select></label><label>Mensagem<textarea id="ag-txt"></textarea></label>${A.dispositivo ? '<label class="ck"><input type="checkbox" id="ag-auto">Enviar sozinho na hora (este computador precisa estar com o WhatsApp Web aberto)</label>' : ''}${bt('agendar', 'Agendar', c && c.id, 'pr')}<span class="d">${A.dispositivo ? 'Sem essa opção, na' : 'Na'} hora marcada você recebe um aviso${A.avisa ? ' do Chrome' : ' neste painel e, com a extensão instalada, também no Chrome'}. A conversa abre com o texto pronto e você envia.</span></div>${l.map(cardTarefa).join('') || vazio('Nenhuma mensagem agendada.')}`;
      },
      async campanha() {
        camp = await A.pref('campanha') || null;
        if (camp && camp.auto && camp.auto.ativo) {
          const n = f => camp.itens.filter(x => x.feito === f).length, on = A.envio && A.envio.rodando();
          return `<div class="k"><b>Envio automático ${on ? 'em andamento' : 'parado'}</b><p>${n('ok')} de ${camp.itens.length} enviadas</p>${n('falhou') + n('duvida') + n('pulou') ? `<span class="d">${n('falhou')} não enviadas, ${n('duvida')} para conferir, ${n('pulou')} puladas</span>` : ''}${camp.auto.aviso ? `<span class="d">${esc(camp.auto.aviso)}</span>` : ''}<div class="r">${on ? bt('au-parar', 'Parar envio', '', 'pr') : (A.envio ? bt('au-continuar', 'Continuar nesta aba', '', 'pr') : '') + bt('au-parar', 'Passar para manual')}</div><span class="d">Deixe esta aba do WhatsApp aberta e não use outras conversas nela enquanto envia.</span></div>${camp.itens.filter(x => ['falhou', 'duvida'].includes(x.feito)).map(x => `<div class="k"><b>${esc(x.nome)}</b><span class="d">${x.feito === 'duvida' ? 'Confira na conversa se foi enviada' : 'Não enviada: confira o número'}</span></div>`).join('')}`;
        }
        if (camp) {
          const i = camp.itens.findIndex(x => !x.feito), f = camp.itens.filter(x => x.feito === 'ok').length, x = camp.itens[i];
          return `<div class="k"><b>${f} de ${camp.itens.length} enviadas</b><span class="d">${camp.itens.filter(y => y.feito === 'pulou').length} puladas</span></div>${x ? `<div class="k"><b>Agora: ${esc(x.nome)}</b><p>${esc(x.texto)}</p>${bt('cp-abrir', '1. Abrir conversa com o texto', '', 'pr')}<div class="r">${bt('cp-ok', '2. Enviei, próximo')}${bt('cp-pular', 'Pular')}</div><span class="d">Dê um intervalo entre os envios. Muitas mensagens iguais em sequência podem bloquear o número.</span></div>` : '<div class="k"><b>Lista concluída!</b></div>'}${x && A.envio ? `<div class="k"><b>Enviar automaticamente</b><label>Uma mensagem a cada<select id="au-int">${opc([['60', '1 minuto'], ['120', '2 minutos'], ['300', '5 minutos']], '120')}</select></label><label>Máximo por dia<select id="au-lim">${opc([['20', '20'], ['40', '40'], ['80', '80']], '20')}</select></label><label class="ck"><input type="checkbox" id="au-ok">Todos desta lista são clientes ou já falaram com a JCR</label>${bt('au-comecar', 'Começar envio automático', '', 'pr')}<span class="d">Envia de segunda a sábado, das 8h às 18h. O WhatsApp pode bloquear números que fazem envio em massa: comece com poucas.</span></div>` : ''}${bt('del-campanha', 'Excluir', '', 'x')}`;
        }
        const tags = [...new Set(D.clientes.flatMap(x => x.etiquetas || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const g = [...tags.map(e => ['tag:' + e, 'Etiqueta: ' + e]), ...STATUS.map(s => ['status:' + s[0], 'Situação: ' + s[1]]), ...ETAPAS.map(e => ['etapa:' + e[0], 'Funil: ' + e[1]])].map(o => [o[0], `${o[1]} (${publico(D.clientes, D.negocios, o[0]).length})`]);
        return `<div class="k"><label>Para quem<select id="cp-pub">${opc(g, '', 'Escolha o grupo')}</select></label><label>Mensagem<textarea id="cp-txt" placeholder="Olá, {contato}!"></textarea></label><span class="d">Preenche sozinho: {contato} {empresa} {responsavel} {pix}. Quem tem a etiqueta "Não enviar" fica de fora.</span>${bt('cp-criar', 'Preparar envio', '', 'pr')}</div><p class="d">As conversas abrem uma por uma, com o texto pronto. Você confere e envia${A.envio ? ', ou liga o envio automático no próximo passo' : '. O envio automático fica na extensão do WhatsApp'}.</p>`;
      },
      async robo() {
        const r = Object.assign({ canais: [], dias: [1, 2, 3, 4, 5], inicio: '08:00', fim: '18:00', pausaHoras: 12, regras: [] }, D.robo), cs = (await A.canais()).filter(c => c.tipo === 'whatsapp');
        return `<div class="k ${r.ativo ? '' : 'al'}"><b>Robô ${r.ativo ? 'ligado' : 'desligado'}</b><span class="d">Responde sozinho, mesmo com o computador desligado. Fica quieto quando alguém da equipe já respondeu e nas conversas marcadas como pessoal, equipe ou fornecedor.</span><p>Atenção: se a Maju também responde neste número, o cliente pode receber as duas respostas.</p>${bt('ro-liga', r.ativo ? 'Desligar robô' : 'Ligar robô', '', 'pr')}</div>
          <div class="k"><b>Em quais números</b>${cs.map(c => `<label class="ck"><input type="checkbox" class="ro-canal" value="${esc(c.id)}"${r.canais.includes(c.id) ? ' checked' : ''}>${esc(c.nome)}</label>`).join('')}<label>Saudação (primeira mensagem)<textarea id="ro-sau">${esc(r.saudacao)}</textarea></label><label>Fora do horário<textarea id="ro-fora">${esc(r.foraHorario)}</textarea></label><b>Atendimento</b>${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d, i) => `<label class="ck"><input type="checkbox" class="ro-dia" value="${i}"${r.dias.includes(i) ? ' checked' : ''}>${d}</label>`).join('')}<label>Das<input id="ro-ini" type="time" value="${esc(r.inicio)}"></label><label>Até<input id="ro-fim" type="time" value="${esc(r.fim)}"></label><label>Ficar quieto depois que uma pessoa responde<select id="ro-pausa">${opc([['2', '2 horas'], ['12', '12 horas'], ['24', '1 dia'], ['72', '3 dias']], String(r.pausaHoras))}</select></label>${bt('ro-salvar', 'Salvar', '', 'pr')}</div>
          <h3>Menu de opções</h3>${opcoesRobo(r).map(([o, n, nivel]) => `<div class="k"><b>${'↳ '.repeat(nivel)}${n} - ${esc(o.titulo)}</b><p>${esc(o.resposta)}</p>${o.humano ? '<span class="d">Depois passa para uma pessoa</span>' : ''}${bt('del-opcao', 'Excluir', o.id, 'x')}</div>`).join('') || vazio('Sem menu. As opções entram numeradas depois da saudação.')}
          <div class="k"><label>Opção<input id="op-tit" placeholder="Segunda via de boleto"></label><label>Dentro de<select id="op-pai">${opc(opcoesRobo(r).map(([o, n, nivel]) => [o.id, '↳ '.repeat(nivel) + o.titulo]), '', 'Menu principal')}</select></label><label>Resposta (ou a pergunta, se tiver opções dentro)<textarea id="op-res"></textarea></label><label class="ck"><input type="checkbox" id="op-hum">Depois desta resposta, deixar com uma pessoa</label>${bt('ro-opcao', 'Adicionar opção', '', 'pr')}</div>
          <h3>Respostas por palavra (${r.regras.length})</h3>${r.regras.map(x => `<div class="k"><b>${esc(x.palavras)}</b><p>${esc(x.resposta)}</p>${x.humano ? '<span class="d">Depois passa para uma pessoa</span>' : ''}${bt('del-regra', 'Excluir', x.id, 'x')}</div>`).join('')}
          <div class="k"><label>Palavras, separadas por vírgula<input id="ro-pal" placeholder="boleto, segunda via"></label><label>Resposta<textarea id="ro-res"></textarea></label><label class="ck"><input type="checkbox" id="ro-hum">Depois desta resposta, deixar com uma pessoa</label>${bt('ro-regra', 'Adicionar resposta', '', 'pr')}</div>`;
      },
      ia() {
        return `<div class="k"><label>Texto<textarea id="ia-txt" rows="7">${esc(A.rascunho ? A.rascunho() : '')}</textarea></label><label>O que fazer<select id="ia-est">${opc([['corrigir', 'Corrigir o português'], ['cordial', 'Mais cordial'], ['curto', 'Mais curto'], ['formal', 'Mais formal'], ['vendas', 'Mais convincente para vender'], ['portugues', 'Traduzir para português'], ['ingles', 'Traduzir para inglês'], ['espanhol', 'Traduzir para espanhol']], 'corrigir')}</select></label><div class="r">${bt('ia-melhorar', 'Melhorar', '', 'pr')}${bt('ia-usar', 'Colocar na conversa')}</div><span class="d">Só o texto acima vai para a IA. Confira valores e datas antes de enviar.</span></div>`;
      },
      aniversarios() {
        const m = hoje().slice(5, 7), l = D.clientes.filter(c => String(c.nascimento || '').slice(5, 7) === m).sort((a, b) => a.nascimento.slice(8).localeCompare(b.nascimento.slice(8))), c = cli();
        return `${c ? `<div class="k"><label>Nascimento de ${esc(c.contato || nomeCli(c))}<input id="an-data" type="date" value="${esc(c.nascimento)}"></label>${bt('salvar-nasc', 'Salvar', c.id, 'pr')}</div>` : seletor('Escolha o cliente para informar a data.')}<h3>Aniversariantes do mês (${l.length})</h3>${l.map(x => `<div class="k ${x.nascimento.slice(5) === hoje().slice(5) ? 'al' : ''}"><b>${esc(x.contato || nomeCli(x))}</b><span class="d">${br(x.nascimento).slice(0, 5)}${x.contato ? ' · ' + esc(nomeCli(x)) : ''}</span>${x.whatsapp ? bt('parabens', 'Abrir com parabéns', x.id) : ''}</div>`).join('') || vazio('Nenhum aniversariante cadastrado neste mês.')}`;
      },
      etiquetas() {
        const c = cli(), todas = [...new Set(D.clientes.flatMap(x => x.etiquetas || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const l = filtroTag ? D.clientes.filter(x => (x.etiquetas || []).includes(filtroTag)) : [];
        return `${c ? `<div class="k"><b>${esc(nomeCli(c))}</b><div class="r">${todas.map(e => `<button class="bt tg ${(c.etiquetas || []).includes(e) ? '' : 'off'}" data-a="tag" data-id="${esc(e)}">${(c.etiquetas || []).includes(e) ? '✓ ' : ''}${esc(e)}</button>`).join('')}</div><div class="r"><input id="et-nova" placeholder="Nova etiqueta" aria-label="Nova etiqueta">${bt('nova-tag', 'Adicionar', c.id, 'pr')}</div></div>` : seletor('Escolha o cliente para etiquetar.')}
          ${bt('exportar', 'Exportar contatos (Excel)')}<h3>Ver clientes por etiqueta</h3><select id="et-filtro" aria-label="Etiqueta">${opc(todas.map(e => [e, e]), filtroTag, todas.length ? 'Escolha a etiqueta' : 'Nenhuma etiqueta criada')}</select>${l.map(x => `<div class="k"><b>${esc(nomeCli(x))}</b><div class="r">${x.whatsapp ? bt('conversar', 'Abrir conversa', x.id) : '<span class="d">Sem WhatsApp</span>'}</div></div>`).join('')}`;
      },
      docs() {
        const s = Object.keys(DOCS), a = s.includes(busca) ? busca : s[0];
        return `<label>Serviço<select id="dc-serv">${opc(s.map(x => [x, x]), a)}</select></label><div class="k">${DOCS[a].map(d => `<label class="ck"><input type="checkbox" class="dc" value="${esc(d)}" checked>${esc(d)}</label>`).join('')}<label>Outro documento<input id="dc-outro"></label><label>Prazo<input id="dc-prazo" type="date" value="${mais(3)}"></label>${bt('usar-docs', 'Montar mensagem', '', 'pr')}<label class="ck"><input type="checkbox" id="dc-lemb" checked>Criar lembrete para cobrar no prazo</label></div>`;
      },
      async cobranca() {
        const l = (await A.honorarios()).sort((a, b) => String(a.vencimento || '9').localeCompare(String(b.vencimento || '9'))), c = cli(), q = semAcento(busca || '');
        const f = l.filter(h => !q || semAcento(h.nome_cliente).includes(q));
        D.hon = l;
        return `<input id="busca" type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" value="${esc(busca)}"><p class="d">Total em aberto: ${brl(f.reduce((s, h) => s + Number(h.valor || 0), 0))}${c ? ' · conversa: ' + esc(nomeCli(c)) : ''}</p>${f.map(h => `<div class="k ${h.vencimento && h.vencimento < hoje() ? 'al' : ''}"><b>${esc(h.nome_cliente || 'Sem nome')}</b><span class="d">${esc(h.servico || 'Honorário')} · ${brl(h.valor)}${h.vencimento ? ' · vence ' + br(h.vencimento) : ''}</span>${bt('cobrar', 'Montar lembrete nesta conversa', h.id)}</div>`).join('') || vazio('Nenhum honorário em aberto para o seu usuário.')}`;
      },
      vencimentos() {
        const l = D.vencimentos.filter(x => (x.status || 'pendente') === 'pendente').sort((a, b) => (a.data || '9').localeCompare(b.data || '9')), c = cli();
        return `<div class="k"><b>Novo vencimento</b><select id="vn-cli" aria-label="Cliente">${optCli(c && c.id)}</select><select id="vn-tipo" aria-label="Tipo">${opc(Object.entries(TIPOS_VENC), 'cert_a1')}</select><input id="vn-data" type="date" aria-label="Data">${bt('novo-venc', 'Salvar', '', 'pr')}</div>${l.map(cardVenc).join('') || vazio('Nenhum vencimento cadastrado.')}`;
      },
      cnpj() {
        const e = ultimoCnpj, c = cli();
        return `<div class="r"><input id="cj" placeholder="CNPJ" aria-label="CNPJ" value="${esc((e && e.cnpj) || (c && c.documento) || '')}">${bt('cnpj', 'Consultar', '', 'pr')}</div>${e ? `<div class="k"><b>${esc(e.nome)}</b><span class="d">${esc(e.fantasia)}</span><p>${esc([`Situação: ${e.situacao}`, `Abertura: ${br(e.abertura)}`, `Atividade: ${e.atividade}`, `Porte: ${e.porte}`, `Simples: ${e.simples}`, `MEI: ${e.mei}`, `Cidade: ${e.cidade}/${e.uf}`, e.socios && `Sócios: ${e.socios}`].filter(Boolean).join('\n'))}</p>${bt('cnpj-ficha', c ? 'Completar a ficha de ' + nomeCli(c) : 'Cadastrar como lead', '', 'pr')}</div>` : '<p class="d">Dados públicos da Receita Federal, pela BrasilAPI.</p>'}`;
      },
      link() {
        return `<div class="k"><b>Conversar sem salvar o contato</b><label>Número com DDD<input id="lk-tel" placeholder="(19) 99999-9999"></label><label>Mensagem (opcional)<textarea id="lk-txt"></textarea></label><div class="r">${bt('lk-abrir', 'Abrir conversa', '', 'pr')}${bt('lk-copiar', 'Copiar link')}</div></div><p class="d">O link serve para o Instagram, o site ou a assinatura do e-mail: quem clica já cai na conversa.</p>`;
      },
      async followup() {
        const disp = await A.pref('fu_disp') || {}, l = D.semRetorno = (await A.semRetorno()).filter(x => disp[x.id] !== x.ultima_em).map(x => ({ ...x, dias: Math.floor((Date.now() - Date.parse(x.ultima_em)) / 864e5), nome: nomeCli(porId(x.cliente_id)) || x.nome || x.telefone }));
        return FU.map((f, i) => { const g = l.filter(x => x.dias >= f[0] && (!FU[i + 1] || x.dias < FU[i + 1][0])); return `<h3>${f[1]} (${g.length})</h3>${g.slice(0, 40).map(x => `<div class="k"><b>${esc(x.nome)}</b><span class="d">${x.dias} dias · sua última mensagem: ${esc(String(x.ultima_msg || '').slice(0, 90))}</span><p>${esc(textoFu(x, f))}</p><div class="r"><button class="bt pr" data-a="fu-abrir" data-id="${esc(x.id)}" data-i="${i}">Abrir com o texto</button>${bt('fu-tirar', 'Tirar da lista', x.id)}</div></div>`).join('') || vazio('Ninguém.')}${g.length > 40 ? vazio(`Mostrando 40 de ${g.length}.`) : ''}`; }).join('') + '<p class="d">Conversas dos últimos 30 dias em que a última mensagem foi sua. As pessoais, de equipe e de fornecedores e as resolvidas ficam de fora.</p>';
      },
      google() {
        const c = cli(), k = A.contato(), nome = c ? (c.contato || nomeCli(c)) : (k && k.nome) || '';
        return `<div class="k"><b>Marcar na Agenda do Google</b><label>Assunto<input id="gg-tit" value="${esc(nome ? 'Reunião com ' + nome : 'Reunião')}"></label><div class="r"><input id="gg-dia" type="date" value="${mais(1)}" aria-label="Dia"><input id="gg-hora" type="time" value="10:00" aria-label="Hora"></div><label>Duração<select id="gg-dur">${opc([['30', '30 minutos'], ['60', '1 hora'], ['90', '1 hora e meia']], '60')}</select></label>${bt('gg-agenda', 'Abrir na Agenda', '', 'pr')}</div><div class="k"><b>Salvar nos Contatos do Google</b><span class="d">Copia o nome e o telefone e abre a tela de novo contato: é só colar.</span>${bt('gg-contato', 'Copiar e abrir Contatos', '', 'pr')}</div>`;
      },
      async importar() {
        if (D.arquivo) D.agenda = D.arquivo.agenda; else D.agenda = await A.agenda();
        const g = D.agenda, n = f => g.contatos.filter(f).length;
        return `<div class="k"><b>Encontrei ${esc(D.arquivo ? 'no arquivo ' + D.arquivo.nome : A.fonteAgenda || 'neste WhatsApp')}</b><p>${esc([`${n(p => p.salvo)} contatos salvos na agenda`, `${g.etiquetas.length} etiquetas${g.etiquetas.length ? ': ' + g.etiquetas.join(', ') : ''}`, `${n(p => p.etiquetas.length)} contatos com etiqueta ou lista`, g.listas.length ? 'Listas de transmissão: ' + g.listas.map(l => `${l.nome} (${l.total})`).join(', ') : A.fonteAgenda || D.arquivo ? '' : 'Nenhuma lista de transmissão disponível no WhatsApp Web', g.semTel ? `${g.semTel} contatos sem número visível (não entram)` : ''].filter(Boolean).join('\n'))}</p></div>
          <div class="k"><label>O que importar<select id="im-so">${opc([['etiquetas', 'Só quem tem etiqueta ou lista'], ['todos', 'Todos os contatos']], (!D.arquivo && pref.sinc) || (g.etiquetas.length ? 'etiquetas' : 'todos'))}</select></label>${bt('importar', 'Conferir e importar', '', 'pr')}<span class="d">Entram no CRM como "Contato". Quem já está no CRM só ganha as etiquetas, e o nome da sua agenda se ninguém editou a ficha. Toda a equipe com login vê estes contatos.</span></div>${D.arquivo ? '' : `<div class="k"><b>Sincronizar contatos</b><label class="ck"><input type="checkbox" id="im-sinc"${pref.sinc ? ' checked' : ''}>Trazer sozinho os contatos e etiquetas novos</label><span class="d">Usa a escolha de "O que importar", a cada 6 horas, com esta tela aberta neste computador.${pref.sincEm ? ' Última vez: ' + new Date(pref.sincEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.' : ''}</span>${bt('sincronizar', 'Salvar e sincronizar agora')}</div>`}<div class="k"><label>Ou traga um arquivo de contatos (.vcf do celular ou .csv do Google)<input id="im-arq" type="file" accept=".vcf,.csv,text/vcard,text/csv"></label>${A.fonteAgenda ? '<span class="d">As etiquetas do WhatsApp só vêm pela extensão, neste mesmo ícone.</span>' : ''}</div>`;
      },
      config() {
        return `<div class="k"><label>Seu nome nas mensagens<input id="cf-nome" value="${esc(pref.nome)}"></label><label class="ck"><input type="checkbox" id="cf-ass"${pref.assinar ? ' checked' : ''}>Assinar as mensagens montadas aqui</label><label>Chave PIX ({pix})<input id="cf-pix" value="${esc(pref.pix)}"></label><div class="r">${bt('salvar-cfg', 'Salvar', '', 'pr')}${bt('usar-pix', 'Colocar PIX na conversa')}</div><span class="d">Vale só para este computador.</span></div>
          ${A.privacidade ? `<div class="k"><b>Privacidade na tela</b>${PRIV.map(([k, t]) => `<label class="ck"><input type="checkbox" id="pv-${k}"${(pref.priv || {})[k] ? ' checked' : ''}>${t}</label>`).join('')}${bt('salvar-priv', 'Aplicar')}<span class="d">Fica desfocado até você passar o mouse por cima.</span></div>` : ''}
          <div class="k"><b>Backup e planilha</b><div class="r">${bt('backup', 'Baixar backup')}${bt('planilha', 'Planilha de contatos')}</div><label>Restaurar um backup<input id="bk-arq" type="file" accept=".json,application/json"></label><span class="d">Restaurar só traz de volta o que não existe mais. Nada do que está aqui é trocado.</span></div>
          <div class="k"><label>Rastrear encomenda dos Correios<input id="en-cod" placeholder="AA123456789BR"></label>${bt('rastrear', 'Copiar código e abrir Correios')}</div>${A.sair ? `<div class="k"><span class="d">Conectado como ${esc(A.email)}</span>${bt('sair', 'Sair da extensão')}</div>` : ''}`;
      },
    };
    // Sincronização: só acrescenta contatos e etiquetas; não apaga nem troca dados. O id sai do telefone, para duas abas não duplicarem
    let sincronizando = false;
    async function sincronizar(ja) {
      if (sincronizando || !A.agenda || !D.pronto || !pref.sinc || (!ja && Date.now() - (pref.sincEm || 0) < 6 * 36e5)) return null;
      sincronizando = true;
      try {
        const ag = await A.agenda(); if (!ag.contatos.length) return null;
        await carregar(); if (!pref.sinc) return null;
        const ids = new Set(D.clientes.map(c => c.id)), pl = planoImportacao(ag, D.clientes, pref.sinc, p => { const i = 'wa' + (chaveTel(p.tel) || dig(p.tel)); return ids.has(i) || i === 'wa' ? uid() : i; });
        for (let i = 0; i < pl.linhas.length; i += 200) await A.salvarLote(pl.linhas.slice(i, i + 200));
        if (A.nomesConversas && ag.apelidos) await A.nomesConversas(ag.apelidos);
        pref = { ...pref, sincEm: Date.now() }; await A.setPref('painel', pref); if (pl.linhas.length) await carregar();
        return pl;
      } finally { sincronizando = false; }
    }
    const PRIV = [['fotos', 'Fotos de perfil'], ['nomes', 'Nomes dos contatos'], ['midia', 'Fotos e vídeos das conversas'], ['ultima', 'Última mensagem na lista'], ['msgs', 'Todas as mensagens da conversa']];
    const TB_BK = ['crm_clientes', 'crm_negocios', 'crm_atividades', 'crm_tarefas', 'crm_vencimentos', 'crm_config'];
    const baixar = (nome, texto, tipo) => { const u = URL.createObjectURL(new Blob([texto], { type: tipo })), a = document.createElement('a'); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 3000); };
    async function restaurar(texto) {
      let j; try { j = JSON.parse(texto); } catch (_) { j = null; } if (!j || j.tipo !== 'backup-crm-jcr' || !j.tabelas) return avisar('Este arquivo não é um backup do CRM.');
      let n = 0; for (const t of TB_BK) { const tem = new Set((await A.ler(t)).map(x => x.id)); for (const x of j.tabelas[t] || []) if (x && typeof x.id === 'string' && x.dados && typeof x.dados === 'object' && !tem.has(x.id)) { await A.salvar(t, x.id, x.dados); n++; } }
      await recarregar(n ? n + ' itens recuperados.' : 'Nada faltando: já está tudo aqui.');
    }
    const seletor = t => `<div class="k"><span class="d">${esc(t)}</span><select id="sel-cli" aria-label="Cliente">${optCli('')}</select></div>`;
    const opcoesRobo = (r, pai = '', nivel = 0) => nivel > 5 ? [] : (r.opcoes || []).filter(o => (o.pai || '') === pai).flatMap((o, i) => [[o, i + 1, nivel], ...opcoesRobo(r, o.id, nivel + 1)]);
    const FU = [[2, 'De 2 a 4 dias sem resposta', 'Oi, {contato}, tudo bem? Conseguiu ver a minha última mensagem? Se ficou alguma dúvida, me conta que eu te ajudo.'], [5, 'De 5 a 8 dias sem resposta', 'Oi, {contato}! Passando para saber se ainda faz sentido seguirmos com esse assunto. Posso te ligar rapidinho para resolver?'], [9, '9 dias ou mais sem resposta', 'Oi, {contato}! Como não tive retorno, vou encerrar este atendimento por enquanto. Se quiser retomar, é só me chamar por aqui.']];
    const textoFu = (x, f) => preencher(f[2], { contato: chaveTel(x.nome) ? '' : x.nome });
    function cardNeg(n) { const c = porId(n.clienteId), s = SERVICOS.find(x => x[0] === n.servico) || SERVICOS[5]; return `<div class="k"><b>${esc(nomeCli(c) || 'Cliente removido')}</b><span class="d">${esc(s[1])} · ${brl(valorNeg(n))}${n.titulo ? ' · ' + esc(n.titulo) : ''}</span><div class="r"><select class="mv" data-id="${esc(n.id)}" aria-label="Etapa">${opc(ETAPAS, n.etapa)}</select>${c && c.whatsapp ? bt('conversar', 'Conversa', c.id) : ''}</div></div>`; }
    function cardVenc(x) { const c = porId(x.clienteId); return `<div class="k ${x.data < hoje() ? 'al' : ''}"><b>${esc(nomeCli(c) || 'Cliente removido')}</b><span class="d">${esc(TIPOS_VENC[x.tipo] || 'Vencimento')} · ${br(x.data)}</span>${c && c.whatsapp ? bt('avisar-venc', 'Avisar o cliente', x.id) : ''}</div>`; }

    async function pintar() {
      const f = FERR.find(x => x[0] === atual); if (!f) return;
      const minha = ++seq;
      $('.p h2').textContent = f[1];
      const c = D.pronto && cli(), q = $('.q'); q.hidden = !c; q.textContent = c ? 'Cliente: ' + nomeCli(c) : '';
      if (!D.pronto) { corpo.innerHTML = vazio('Carregando…'); return; }
      try { const h = await TELAS[atual](); if (minha === seq) { corpo.innerHTML = h; sujo = false; } } catch (e) { if (minha === seq) corpo.innerHTML = vazio(e.message || 'Não foi possível carregar.'); }
    }
    async function abrir(f) { D.arquivo = null;
      if (f === 'privado') { $('[data-f=privado]').classList.toggle('on', A.privado()); return; }
      atual = atual === f ? '' : f; busca = '';
      sh.querySelectorAll('.barra button').forEach(b => b.classList.toggle('on', b.dataset.f === 'privado' ? b.classList.contains('on') : b.dataset.f === atual));
      $('.p').hidden = !atual; if (A.aoAbrir) A.aoAbrir(!!atual);
      if (atual) { await pintar(); if (await atualizar()) await pintar(); }
    }
    async function atualizar() {
      try { await carregar(); return true; } catch (e) { corpo.innerHTML = vazio(e.message || 'Sem conexão com o CRM.'); return false; }
    }
    const recarregar = async m => { await carregar(); await pintar(); if (m) avisar(m); };
    async function usar(texto) {
      if (await A.inserir(assinar(texto))) return avisar('Texto na conversa. Confira e envie.');
      try { await navigator.clipboard.writeText(assinar(texto)); avisar('Nenhuma conversa aberta: copiei o texto. É só colar.'); } catch (_) { avisar('Abra uma conversa para usar o texto.'); }
    }
    const nota = (clienteId, texto, tipo) => A.salvar('crm_atividades', uid(), { clienteId, tipo: tipo || 'nota', texto, data: Date.now(), responsavel: eu() });
    const novaTarefa = d => A.salvar('crm_tarefas', uid(), Object.assign({ feita: false, criadoEm: Date.now(), responsavel: eu() }, d));

    // Mesmas regras do CRM do Portal ao mudar de etapa
    async function mover(id, para) {
      const n = D.negocios.find(x => x.id === id); if (!n || n.etapa === para) return;
      const m = { etapa: para, etapaDesde: Date.now(), atualizadoEm: Date.now() }, c = porId(n.clienteId), nm = l => (ETAPAS.find(e => e[0] === l) || [])[1];
      if (para === 'perdido') { corpo.innerHTML = `<div class="k"><b>Por que ${esc(nomeCli(c))} foi perdido?</b>${MOTIVOS.map(x => `<button class="bt" data-a="perder" data-id="${esc(id)}" data-m="${esc(x)}">${esc(x)}</button>`).join('')}${bt('cancelar', 'Cancelar')}</div>`; return; }
      if (para === 'ganho') m.fechadoEm = Date.now();
      await A.salvar('crm_negocios', id, m); await nota(n.clienteId, `Etapa: ${nm(n.etapa)} → ${nm(para)}`);
      if (para === 'proposta') for (const d of [2, 5, 9]) await novaTarefa({ titulo: `Follow-up D+${d} da proposta: ${nomeCli(c)}`, clienteId: n.clienteId, negocioId: id, responsavel: n.responsavel || '', vencimento: mais(d) });
      if (para === 'ganho' && c) {
        const u = { status: 'cliente', servicosAtivos: [...new Set([...(c.servicosAtivos || []), n.servico])], atualizadoEm: Date.now() };
        if (n.servico === 'contabil' && n.cobranca === 'mensal' && valorNeg(n)) u.mensalidade = valorNeg(n);
        await A.salvar('crm_clientes', c.id, u);
        if (n.servico === 'certificado') { const d = new Date(); d.setMonth(d.getMonth() + 12); await A.salvar('crm_vencimentos', uid(), { clienteId: c.id, tipo: 'cert_a1', descricao: 'Emitido no fechamento — confira a validade', data: isoLocal(d), status: 'pendente', criadoEm: Date.now() }); }
        if (n.servico === 'antt') await novaTarefa({ titulo: `Cadastrar a validade do RNTRC de ${nomeCli(c)} em Vencimentos`, clienteId: c.id, responsavel: n.responsavel || '', vencimento: mais(3) });
        await novaTarefa({ titulo: `Enviar boas-vindas para ${nomeCli(c)}`, clienteId: c.id, responsavel: n.responsavel || '', vencimento: hoje() });
      }
      await recarregar(para === 'proposta' ? 'Etapa mudada. Criei 3 follow-ups (D+2, D+5 e D+9).' : para === 'ganho' ? 'Negócio fechado! Cliente marcado como ativo.' : 'Etapa mudada.');
    }
    async function criarLead(d) {
      const id = uid(), k = A.contato();
      await A.salvar('crm_clientes', id, Object.assign({ tipo: 'PJ', status: 'lead', origem: 'WhatsApp', responsavel: eu(), servicosAtivos: [], criadoEm: Date.now(), atualizadoEm: Date.now(), nomeWhats: k ? k.nome : '' }, d));
      if (!k) escolhido = id; return id;
    }
    const salvarRapidas = itens => A.salvar('crm_config', 'rapidas', { itens });

    const ACOES = {
      fechar: () => abrir(atual), cancelar: () => pintar(), atualizar: () => recarregar('Atualizado.'),
      async 'novo-lead'() { const nome = v('nc-nome'); if (!nome) return avisar('Informe o nome.'); const s = SERVICOS.find(x => x[0] === v('nc-serv')); const id = await criarLead({ nome, contato: nome, whatsapp: v('nc-tel') }); if (s) await A.salvar('crm_negocios', uid(), { clienteId: id, etapa: 'novo', servico: s[0], cobranca: s[2], origem: 'WhatsApp', bant: {}, responsavel: eu(), previsao: mais(30), criadoEm: Date.now(), etapaDesde: Date.now(), atualizadoEm: Date.now() }); await recarregar('Lead cadastrado no CRM.'); },
      async vincular() { const c = porId(v('vc-cli')), k = A.contato(); if (!c || !k) return avisar('Escolha o cliente.'); const m = { nomeWhats: k.nome }; if (k.tel && !c.whatsapp) m.whatsapp = k.tel; if (k.tel && c.whatsapp && chaveTel(c.whatsapp) !== chaveTel(k.tel)) return avisar('Este cliente já tem outro WhatsApp na ficha. Mude o número na ficha dele.'); await A.salvar('crm_clientes', c.id, m); await recarregar('Conversa ligada ao cliente.'); },
      async 'salvar-ficha'(id) { await A.salvar('crm_clientes', id, { status: v('fc-status'), responsavel: v('fc-resp'), contato: v('fc-contato'), whatsapp: v('fc-tel'), email: v('fc-email'), atualizadoEm: Date.now() }); await recarregar('Ficha salva.'); },
      'usar-rapida': (id, b) => usar(preencher(passos(rapidas().find(r => r.id === id).texto)[Number(b.dataset.p) || 0], ctx(cli()))),
      async 'usar-midia'(id) { avisar('Buscando o arquivo…'); avisar(await A.inserirMidia(rapidas().find(r => r.id === id).midia)); },
      'ed-rapida'(id) { const r = rapidas().find(x => x.id === id); sh.getElementById('rp-id').value = r.id; sh.getElementById('rp-tit').value = r.titulo; sh.getElementById('rp-txt').value = r.texto; sh.getElementById('rp-cat').value = r.categoria || ''; sh.getElementById('rp-atl').value = r.atalho || ''; sh.getElementById('rp-t').textContent = 'Editar resposta'; sh.getElementById('rp-tit').focus(); },
      async 'salvar-rapida'() { const titulo = v('rp-tit'), texto = v('rp-txt'), id = v('rp-id'), categoria = v('rp-cat'), arq = (sh.getElementById('rp-arq') || {}).files; if (!titulo || (!texto && !(arq && arq[0]) && !(rapidas().find(r => r.id === id) || {}).midia)) return avisar('Preencha o título e o texto (ou escolha um arquivo).'); let midia; if (arq && arq[0]) { if (arq[0].size > 15 * 1048576) return avisar('Arquivo muito grande (máximo 15 MB).'); avisar('Guardando o arquivo…'); midia = await A.guardarMidia(arq[0]); } await carregarSo(); if (!midia && !v('rp-semarq')) midia = (rapidas().find(r => r.id === id) || {}).midia; const ext = midia ? { midia } : {}; let atl = semAcento(v('rp-atl')).replace(/[^a-z0-9-]/g, ''); if (atl) { atl = '/' + atl; if (['/pix', '/nome'].includes(atl) || rapidas().some(r => r.id !== id && r.atalho === atl)) return avisar('O atalho ' + atl + ' já existe.'); ext.atalho = atl; } const l = rapidas().slice(), i = l.findIndex(r => r.id === id); if (i >= 0) l[i] = { id, titulo, texto, categoria, ...ext }; else l.push({ id: uid(), titulo, texto, categoria, ...ext }); await salvarRapidas(l); await recarregar('Resposta salva.'); },
      async 'del-rapida'(id) { await carregarSo(); await salvarRapidas(rapidas().filter(r => r.id !== id)); await recarregar('Resposta excluída.'); },
      async 'salvar-nota'(id) { const t = v('nt-txt'); if (!t) return avisar('Escreva a anotação.'); await nota(id, t, v('nt-tipo')); await recarregar('Anotação salva.'); },
      async 'novo-neg'() { const c = v('ng-cli'), s = SERVICOS.find(x => x[0] === v('ng-serv')); if (!c) return avisar('Escolha o cliente.'); await A.salvar('crm_negocios', uid(), { clienteId: c, etapa: 'novo', servico: s[0], cobranca: s[2], valor: Number(v('ng-valor')) || 0, bant: {}, origem: 'WhatsApp', responsavel: eu(), previsao: mais(30), criadoEm: Date.now(), etapaDesde: Date.now(), atualizadoEm: Date.now() }); await nota(c, 'Negócio criado: ' + s[1]); await recarregar('Negócio criado.'); },
      async perder(id, b) { const n = D.negocios.find(x => x.id === id); await A.salvar('crm_negocios', id, { etapa: 'perdido', motivoPerda: b.dataset.m, etapaDesde: Date.now(), fechadoEm: Date.now(), atualizadoEm: Date.now() }); await nota(n.clienteId, `Etapa: Perdido (motivo: ${b.dataset.m})`); await recarregar('Negócio marcado como perdido.'); },
      conversar: id => A.abrir(waNum(porId(id).whatsapp), ''),
      async 'nova-tarefa'() { const t = v('tf-tit'); if (!t) return avisar('Escreva o que fazer.'); await novaTarefa({ titulo: t, clienteId: v('tf-cli'), vencimento: v('tf-dia'), hora: v('tf-hora'), responsavel: v('tf-resp') }); await recarregar('Lembrete criado.'); },
      async feita(id) { const t = D.tarefas.find(x => x.id === id); await A.salvar('crm_tarefas', id, { feita: true, feitaEm: Date.now() }); if (t.repetir) await novaTarefa({ titulo: t.titulo, clienteId: t.clienteId, vencimento: proxima(t.vencimento, t.repetir), hora: t.hora, telefone: t.telefone, mensagem: t.mensagem, repetir: t.repetir, auto: t.auto || '', responsavel: t.responsavel || '' }); if (t.clienteId) await nota(t.clienteId, (t.mensagem ? 'Mensagem agendada enviada: ' + t.mensagem : 'Tarefa concluída: ' + t.titulo), t.mensagem ? 'whatsapp' : 'nota'); await recarregar('Concluído.'); },
      async 'del-tarefa'(id) { await A.apagar('crm_tarefas', id); await recarregar('Excluído.'); },
      async agendar(id) { const tel = waNum(v('ag-tel')), txt = v('ag-txt'), dia = v('ag-dia'), hora = v('ag-hora'); if (tel.length < 12) return avisar('Informe o número com DDD.'); if (!txt || !dia || !hora) return avisar('Preencha a mensagem, o dia e a hora.'); if (dia + hora <= hoje() + new Date().toTimeString().slice(0, 5)) return avisar('Escolha um horário que ainda não passou.'); const c = porId(id); await novaTarefa({ titulo: 'Mensagem para ' + (c && chaveTel(c.whatsapp) === chaveTel(tel) ? nomeCli(c) : tel), clienteId: c && chaveTel(c.whatsapp) === chaveTel(tel) ? c.id : '', vencimento: dia, hora, telefone: tel, mensagem: txt, repetir: v('ag-rep'), auto: v('ag-auto') ? A.dispositivo : '' }); await recarregar('Mensagem agendada.'); },
      mandar(id) { const t = D.tarefas.find(x => x.id === id); A.abrir(t.telefone, assinar(t.mensagem)); },
      async tag(e) { const c = cli(), s = new Set(c.etiquetas || []); if (s.has(e)) s.delete(e); else s.add(e); await A.salvar('crm_clientes', c.id, { etiquetas: [...s] }); await recarregar(); },
      async 'nova-tag'(id) { const e = v('et-nova'); if (!e) return; const c = porId(id); await A.salvar('crm_clientes', id, { etiquetas: [...new Set([...(c.etiquetas || []), e])] }); await recarregar('Etiqueta adicionada.'); },
      async 'usar-docs'() { const l = [...sh.querySelectorAll('.dc:checked')].map(x => x.value); if (v('dc-outro')) l.push(v('dc-outro')); if (!l.length) return avisar('Marque os documentos.'); const c = cli(), p = v('dc-prazo'), lem = v('dc-lemb'), s = v('dc-serv'); await usar(preencher(`{contato}, para seguirmos com ${s}, preciso destes documentos:\n${l.map(d => '- ' + d).join('\n')}\n\nPode me enviar por aqui mesmo${p ? ' até ' + br(p) : ''}. Fico no aguardo.`, ctx(c))); if (lem && p && c) { await novaTarefa({ titulo: `Conferir documentos de ${nomeCli(c)} (${s})`, clienteId: c.id, vencimento: p }); await carregar(); } },
      cobrar(id, b) { const h = D.hon.find(x => String(x.id) === id), c = cli(), n = semAcento(h.nome_cliente);
        if (!(c && [c.nome, c.fantasia].some(x => semAcento(x) === n)) && b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confira se a conversa é deste cliente e clique de novo'; return; }
        return usar(preencher(`Oi, {contato}, tudo bem? Passando para lembrar do honorário de {valor}${h.vencimento ? ', com vencimento em ' + br(h.vencimento) : ''}, que está em aberto. Se já pagou, desconsidere.${pref.pix ? '\nChave PIX: {pix}' : ' Precisa que eu reenvie o boleto ou a chave PIX?'}`, ctx(cli(), { valor: brl(h.valor) }))); },
      async 'novo-venc'() { const c = v('vn-cli'), d = v('vn-data'); if (!c || !d) return avisar('Escolha o cliente e a data.'); await A.salvar('crm_vencimentos', uid(), { clienteId: c, tipo: v('vn-tipo'), data: d, status: 'pendente', criadoEm: Date.now() }); await recarregar('Vencimento salvo.'); },
      'avisar-venc'(id) { const x = D.vencimentos.find(y => y.id === id), c = porId(x.clienteId); A.abrir(waNum(c.whatsapp), assinar(preencher(`Olá, {contato}! O vencimento de ${TIPOS_VENC[x.tipo] || 'seu documento'} da {empresa} é em ${br(x.data)}. Podemos cuidar da renovação para você. Qual o melhor dia e horário?`, { contato: c.contato, empresa: nomeCli(c) }))); },
      async cnpj() { const d = dig(v('cj')); if (d.length !== 14) return avisar('O CNPJ precisa ter 14 números.'); avisar('Consultando…'); ultimoCnpj = await A.cnpj(d); await pintar(); },
      async 'cnpj-ficha'() { const e = ultimoCnpj, c = cli(), d = { nome: e.nome, fantasia: e.fantasia, documento: e.cnpj, cidade: e.cidade, uf: e.uf, tipo: 'PJ', regime: e.mei === 'Sim' ? 'MEI' : e.simples === 'Sim' ? 'Simples Nacional' : '' };
        if (c) { if (dig(c.documento) && dig(c.documento) !== dig(e.cnpj)) return avisar('A ficha deste cliente já tem outro CNPJ. Não alterei nada.'); const m = {}; Object.keys(d).forEach(k => { if (d[k] && (!c[k] || k === 'nome' || (k === 'regime' && c[k] === 'Não informado'))) m[k] = d[k]; }); await A.salvar('crm_clientes', c.id, m); } else { const k = A.contato(); await criarLead(Object.assign(d, { regime: d.regime || 'Não informado', whatsapp: k ? k.tel : '', contato: k && !chaveTel(k.nome) ? k.nome : '' })); }
        await recarregar(c ? 'Ficha completada.' : 'Lead cadastrado.'); },
      'lk-abrir'() { const t = waNum(v('lk-tel')); if (t.length < 12) return avisar('Informe o número com DDD.'); A.abrir(t, v('lk-txt')); },
      async 'lk-copiar'() { const t = waNum(v('lk-tel')); if (t.length < 12) return avisar('Informe o número com DDD.'); await navigator.clipboard.writeText('https://wa.me/' + t + (v('lk-txt') ? '?text=' + encodeURIComponent(v('lk-txt')) : '')); avisar('Link copiado.'); },
      async importar(_, b) {
        const so = v('im-so'); await carregar();
        const p = planoImportacao(D.agenda, D.clientes.map(c => ({ ...c })), so, uid);
        const nomear = async () => { const n = A.nomesConversas && D.agenda.apelidos ? await A.nomesConversas(D.agenda.apelidos) : 0; return n ? ` ${n} conversas ganharam nome.` : ''; };
        if (!p.linhas.length) return avisar('Nada novo para importar.' + await nomear());
        const r = so + p.linhas.length; if (b.dataset.ok !== r) { b.dataset.ok = r; b.textContent = `Importar: ${p.novos} novos e ${p.atualizados} atualizados. Clique para confirmar`; return; }
        for (let i = 0; i < p.linhas.length; i += 200) { avisar(`Gravando ${Math.min(i + 200, p.linhas.length)} de ${p.linhas.length}…`); await A.salvarLote(p.linhas.slice(i, i + 200)); }
        await recarregar(`Pronto: ${p.novos} novos e ${p.atualizados} atualizados.` + await nomear());
      },
      async 'cp-criar'() {
        const f = v('cp-pub'), t = v('cp-txt'); if (!f || !t) return avisar('Escolha o grupo e escreva a mensagem.');
        const l = publico(D.clientes, D.negocios, f); if (!l.length) return avisar('Ninguém com WhatsApp neste grupo.');
        const resp = ctx(null).responsavel;
        camp = { itens: l.map(c => ({ id: c.id, nome: nomeCli(c), tel: waNum(c.whatsapp), texto: assinar(preencher(t, { contato: c.contato || (c.tipo === 'PF' && !chaveTel(c.nome) ? c.nome : ''), empresa: nomeCli(c), responsavel: resp, pix: pref.pix })) })) };
        await A.setPref('campanha', camp); await pintar();
      },
      async 'au-comecar'() {
        if (!v('au-ok')) return avisar('Confirme que todos são clientes ou já falaram com a JCR.');
        camp.auto = { ativo: true, intervalo: Number(v('au-int')), limite: Number(v('au-lim')), desde: camp.itens.filter(x => x.feito).length };
        await A.setPref('campanha', camp); A.envio.comecar(); await pintar();
      },
      async 'au-continuar'() { camp = await A.pref('campanha'); camp.auto.desde = camp.itens.filter(x => x.feito && x.feito !== 'enviando').length; camp.auto.aviso = ''; await A.setPref('campanha', camp); A.envio.comecar(); await pintar(); },
      async 'au-parar'() { if (A.envio) await A.envio.parar(); camp = await A.pref('campanha'); if (camp) { camp.auto = null; camp.itens.forEach(x => { delete x.abertoEm; if (x.feito === 'enviando') x.feito = 'duvida'; }); await A.setPref('campanha', camp); } await pintar(); },
      async 'ro-liga'() { await carregar(); const r = D.robo || {}; if (!r.ativo && !(r.canais || []).length) return avisar('Escolha o número e salve antes de ligar.'); if (!r.ativo && !r.saudacao && !r.foraHorario && !(r.regras || []).length && !(r.opcoes || []).length) return avisar('Escreva pelo menos uma resposta e salve antes de ligar.'); await A.salvar('crm_config', 'chatbot', { ativo: !r.ativo }); await recarregar(r.ativo ? 'Robô desligado.' : 'Robô ligado.'); },
      async 'ro-salvar'() { const m = c => [...sh.querySelectorAll(c)].filter(x => x.checked).map(x => x.value); if (v('ro-ini') >= v('ro-fim')) return avisar('Confira o horário de atendimento.'); await A.salvar('crm_config', 'chatbot', { canais: m('.ro-canal'), dias: m('.ro-dia').map(Number), saudacao: v('ro-sau'), foraHorario: v('ro-fora'), inicio: v('ro-ini'), fim: v('ro-fim'), pausaHoras: Number(v('ro-pausa')) }); await recarregar('Robô salvo.'); },
      async 'ro-opcao'() { const titulo = v('op-tit'), resposta = v('op-res'), pai = v('op-pai'), humano = v('op-hum'); if (!titulo || !resposta) return avisar('Preencha a opção e a resposta.'); await carregar(); const l = (D.robo || {}).opcoes || []; if (l.filter(o => (o.pai || '') === pai).length >= 9) return avisar('Máximo de 9 opções em cada menu.'); await A.salvar('crm_config', 'chatbot', { opcoes: [...l, { id: uid(), pai, titulo, resposta, humano }] }); await recarregar('Opção adicionada.'); },
      async 'del-opcao'(id) { await carregar(); const l = (D.robo || {}).opcoes || [], fora = new Set([id]); for (let n = -1; n !== fora.size;) { n = fora.size; l.forEach(o => { if (fora.has(o.pai)) fora.add(o.id); }); } await A.salvar('crm_config', 'chatbot', { opcoes: l.filter(o => !fora.has(o.id)) }); await recarregar('Opção excluída.'); },
      async 'ro-regra'() { const palavras = v('ro-pal'), resposta = v('ro-res'), humano = v('ro-hum'); if (!palavras || !resposta) return avisar('Preencha as palavras e a resposta.'); await carregar(); await A.salvar('crm_config', 'chatbot', { regras: [...((D.robo || {}).regras || []), { id: uid(), palavras, resposta, humano }] }); await recarregar('Resposta adicionada.'); },
      async 'del-regra'(id) { await carregar(); await A.salvar('crm_config', 'chatbot', { regras: ((D.robo || {}).regras || []).filter(x => x.id !== id) }); await recarregar('Resposta excluída.'); },
      'fu-abrir'(id, b) { const x = D.semRetorno.find(y => y.id === id); return A.abrir(waNum(x.telefone), assinar(textoFu(x, FU[Number(b.dataset.i)]))); },
      async 'fu-tirar'(id) { const d = await A.pref('fu_disp') || {}; d[id] = D.semRetorno.find(y => y.id === id).ultima_em; await A.setPref('fu_disp', d); await pintar(); },
      'gg-agenda'() { const d = v('gg-dia'), h = v('gg-hora'); if (!d || !h) return avisar('Informe o dia e a hora.'); const f = x => isoLocal(x).replace(/-/g, '') + 'T' + x.toTimeString().slice(0, 8).replace(/:/g, ''), i = new Date(d + 'T' + h), k = A.contato(), c = cli(); window.open('https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: v('gg-tit'), dates: f(i) + '/' + f(new Date(i.getTime() + Number(v('gg-dur')) * 60000)), ctz: 'America/Sao_Paulo', details: ['WhatsApp', (c && c.whatsapp) || (k && k.tel)].filter(Boolean).join(': ') }), '_blank', 'noopener'); },
      async 'gg-contato'() { const c = cli(), k = A.contato(); if (!c && !k) return avisar('Abra uma conversa primeiro.'); await navigator.clipboard.writeText([c ? c.contato || nomeCli(c) : k.nome, '+' + waNum((c && c.whatsapp) || k.tel)].join('\n')); window.open('https://contacts.google.com/new', '_blank', 'noopener'); avisar('Nome e telefone copiados.'); },
      async 'ia-melhorar'(_, b) { const t = v('ia-txt'); if (!t) return avisar('Escreva o texto primeiro.'); b.textContent = 'Melhorando…'; try { const n = await A.melhorar(t, v('ia-est')), e = sh.getElementById('ia-txt'); if (e) e.value = n; } finally { b.textContent = 'Melhorar'; } },
      async 'ia-usar'() { const t = v('ia-txt'); if (!t) return avisar('Escreva o texto primeiro.'); if (await A.inserir(t, true)) avisar('Texto na conversa. Confira e envie.'); else avisar('Abra uma conversa para usar o texto.'); },
      'cp-abrir'() { const x = camp.itens.find(y => !y.feito); return A.abrir(x.tel, x.texto); },
      async 'cp-ok'() { const x = camp.itens.find(y => !y.feito); x.feito = 'ok'; await A.setPref('campanha', camp); await nota(x.id, 'Enviado pela lista: ' + x.texto, 'whatsapp'); await pintar(); },
      async 'cp-pular'() { camp.itens.find(y => !y.feito).feito = 'pulou'; await A.setPref('campanha', camp); await pintar(); },
      async 'del-campanha'() { camp = null; await A.setPref('campanha', null); await pintar(); },
      async 'salvar-nasc'(id) { await A.salvar('crm_clientes', id, { nascimento: v('an-data') }); await recarregar('Data salva.'); },
      parabens(id) { const c = porId(id); A.abrir(waNum(c.whatsapp), assinar(preencher('Olá, {contato}! Feliz aniversário! 🎉 Toda a equipe da JCR deseja um ano de muita saúde e conquistas.', { contato: c.contato || (c.tipo === 'PF' ? c.nome : '') }))); },
      async transferir(id) { const p = v('tr-para'), m = D.equipe.find(x => x.id === p), o = v('tr-obs'), c = porId(id); if (!m) return avisar('Escolha a pessoa.'); await A.salvar('crm_clientes', id, { responsavel: p }); await novaTarefa({ titulo: `Assumir atendimento de ${nomeCli(c)}${o ? ': ' + o : ''}`, clienteId: id, vencimento: hoje(), responsavel: p }); await nota(id, `Atendimento transferido para ${m.nome}${o ? '. ' + o : ''}`); await recarregar('Transferido para ' + m.nome + '.'); },
      async finalizar(id) { const o = v('tr-obs'); await nota(id, 'Atendimento finalizado' + (o ? ': ' + o : ''), 'whatsapp'); await recarregar('Atendimento finalizado e registrado.'); },
      exportar() { const q = x => '"' + String(x == null ? '' : x).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"', a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [['Nome', 'Contato', 'WhatsApp', 'E-mail', 'CPF/CNPJ', 'Situação', 'Etiquetas'], ...D.clientes.map(c => [nomeCli(c), c.contato, c.whatsapp, c.email, c.documento, (STATUS.find(s => s[0] === c.status) || [])[1], (c.etiquetas || []).join(', ')])].map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = 'contatos-jcr.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); avisar('Arquivo baixado.'); },
      'usar-pix'() { if (!pref.pix) return avisar('Salve a chave PIX primeiro.'); return usar('Segue a nossa chave PIX: ' + pref.pix); },
      async 'salvar-cfg'() { pref = { ...pref, nome: v('cf-nome'), assinar: v('cf-ass'), pix: v('cf-pix') }; await A.setPref('painel', pref); avisar('Salvo.'); },
      async sincronizar() {
        const liga = v('im-sinc'); pref = { ...pref, sinc: liga ? v('im-so') : '' }; await A.setPref('painel', pref); if (!liga) return avisar('Sincronização desligada.');
        const pl = await sincronizar(true); await pintar(); avisar(pl ? `Sincronizado: ${pl.novos} novos e ${pl.atualizados} atualizados.` : 'Nada para sincronizar agora.');
      },
      async 'salvar-priv'() { pref = { ...pref, priv: Object.fromEntries(PRIV.map(([k]) => [k, v('pv-' + k)])) }; await A.setPref('painel', pref); A.privacidade(pref.priv); avisar('Privacidade aplicada.'); },
      async backup() { const tabelas = {}; for (const t of TB_BK) tabelas[t] = (await A.ler(t)).map(x => ({ id: x.id, dados: x.dados })); baixar(`backup-crm-${hoje()}.json`, JSON.stringify({ tipo: 'backup-crm-jcr', feitoEm: new Date().toISOString(), tabelas }), 'application/json'); avisar('Backup baixado. Guarde em lugar seguro: tem dados dos clientes.'); },
      async planilha() {
        const at = lin(await A.ler('crm_atividades')), q = s => { s = String(s == null ? '' : s); return '"' + (/^[=+@-]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
        const l = D.clientes.map(c => [nomeCli(c), c.contato, c.whatsapp, c.email, c.documento, c.status, (c.tags || []).join(', '), at.filter(a => a.clienteId === c.id && a.tipo === 'nota').map(a => a.texto).join(' | ')]);
        if (!l.length) return avisar('Ainda não há contatos no CRM.');
        baixar(`contatos-${hoje()}.csv`, '\ufeff' + [['Nome', 'Contato', 'WhatsApp', 'E-mail', 'CNPJ/CPF', 'Situação', 'Etiquetas', 'Anotações'], ...l].map(r => r.map(q).join(';')).join('\r\n'), 'text/csv;charset=utf-8'); avisar('Planilha baixada.');
      },
      async rastrear() { const c = v('en-cod').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(c)) return avisar('Confira o código: são 2 letras, 9 números e 2 letras.'); await navigator.clipboard.writeText(c); window.open('https://rastreamento.correios.com.br/app/index.php', '_blank', 'noopener'); avisar('Código copiado. É só colar.'); },
      sair: () => A.sair(),
    };
    const carregarSo = carregar; // relê antes de gravar listas da equipe, para não apagar o que outra pessoa salvou

    sh.addEventListener('click', async e => {
      const f = e.target.closest('[data-f]'); if (f) return abrir(f.dataset.f);
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
      if (/^del-/.test(b.dataset.a) && armado !== b) { armado = b; b.textContent = 'Clique de novo para excluir'; setTimeout(() => { if (armado === b) armado = null; if (b.isConnected) b.textContent = 'Excluir'; }, 4000); return; }
      armado = null; b.disabled = true;
      try { await ACOES[b.dataset.a](b.dataset.id, b); } catch (x) { avisar(x.message || 'Não foi possível concluir.'); }
      b.disabled = false;
    });
    sh.addEventListener('change', async e => {
      const t = e.target;
      try {
        if (t.classList.contains('mv')) await mover(t.dataset.id, t.value);
        else if (t.id === 'sel-cli') { escolhido = t.value; await pintar(); }
        else if (t.id === 'bk-arq' && t.files[0]) await restaurar(await t.files[0].text());
        else if (t.id === 'im-arq' && t.files[0]) { const a = t.files[0]; D.arquivo = { nome: a.name, agenda: lerContatos(await a.text()) }; await pintar(); }
        else if (t.id === 'rp-filtro') { filtroCat = t.value; await pintar(); }
        else if (t.id === 'et-filtro') { filtroTag = t.value; await pintar(); }
        else if (t.id === 'dc-serv') { busca = t.value; await pintar(); }
      } catch (x) { avisar(x.message || 'Não foi possível salvar.'); await pintar(); }
    });
    let tB; sh.addEventListener('input', e => { if (e.target.id !== 'busca') { sujo = true; return; } busca = e.target.value; clearTimeout(tB); tB = setTimeout(async () => { await pintar(); const i = sh.getElementById('busca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });

    document.body.append(host);
    const digitando = () => { const a = sh.activeElement; return a && /INPUT|TEXTAREA|SELECT/.test(a.tagName); };
    return {
      host, abrir, raiz: sh,
      iniciar: () => {
        const rel = setInterval(() => { if (!host.isConnected) return clearInterval(rel); if (!sujo) sincronizar().catch(() => {}); }, 60000);
        return carregar().then(() => pintar(), () => {});
      },
      // chamado quando a conversa aberta muda: nunca mantém o cliente anterior nem o texto dele
      trocouConversa() { escolhido = ''; ultimoCnpj = null; if (atual) pintar(); },
      async revisar() { try { await carregar(); if (atual && !sujo && !digitando()) await pintar(); } catch (_) { /* tenta de novo depois */ } },
      remover() { host.remove(); },
      // usados pelo envio agendado da extensão
      // texto do atalho digitado na conversa (/pix, /nome ou os das respostas rápidas); '' se não existir
      atalho(a) { a = semAcento(a); const x = ctx(cli()); if (a === '/pix') return pref.pix || ''; if (a === '/nome') return String(x.contato || '').split(' ')[0]; const r = rapidas().find(y => y.atalho === a); return r && r.texto ? preencher(passos(r.texto)[0], x) : ''; },
      tarefas: () => D.tarefas, textoDe: t => assinar(t.mensagem), concluir: id => ACOES.feita(id),
    };
  }

  const api = { montar, chaveTel, acharCliente, preencher, waNum, esc, vencida, resumoCnpj, agendadaVez, lerContatos, letras, passoEnvio, passos, proxima, publico, montarAgenda, planoImportacao, nomesQueFaltam };
  raiz.JCRPainel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
