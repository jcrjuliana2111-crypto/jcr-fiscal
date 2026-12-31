// Conversa com o banco do Portal usando o login de quem está usando a extensão (as regras de acesso do banco continuam valendo).
importScripts('painel.js'); // usa só o resumo do CNPJ
const URL_SB = 'https://onecnoicxqjhgolqncjj.supabase.co';
const CHAVE = 'sb_publishable_paOFHdYEcMr7MZdOFx16Lw_sXt0n0-9'; // chave pública, a mesma do site
const TABELAS = ['crm_clientes', 'crm_negocios', 'crm_atividades', 'crm_tarefas', 'crm_vencimentos', 'crm_config'];
const guarda = chrome.storage.local;
// O login só pode ser lido por este arquivo e pelo popup, nunca pela parte que roda dentro do WhatsApp
guarda.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
async function avisarAbas() { for (const a of await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' })) chrome.tabs.sendMessage(a.id, { tipo: 'login' }).catch(() => {}); }
const ler1 = async k => (await guarda.get(k))[k];

async function entrar(corpo, tipo) {
  const r = await fetch(`${URL_SB}/auth/v1/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(tipo === 'password' ? 'E-mail ou senha incorretos.' : 'Sua sessão expirou. Entre de novo no ícone da extensão.'); e.status = r.status; throw e; }
  const s = { access: j.access_token, refresh: j.refresh_token, expira: Date.now() + j.expires_in * 1000, email: j.user.email };
  await guarda.set({ sessao: s }); return s;
}
let renovando = null;
async function sessao() {
  const s = await ler1('sessao'); if (!s) throw new Error('Entre com seu login do Portal no ícone da extensão.');
  if (s.expira - Date.now() > 60000) return s;
  renovando = renovando || entrar({ refresh_token: s.refresh }, 'refresh_token').catch(async e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) { await guarda.remove('sessao'); avisarAbas(); } throw e; }).finally(() => { renovando = null; });
  return renovando;
}
async function banco(caminho, op = {}) {
  const s = await sessao();
  const r = await fetch(`${URL_SB}/rest/v1/${caminho}`, { ...op, headers: { apikey: CHAVE, Authorization: 'Bearer ' + s.access, 'Content-Type': 'application/json', ...(op.headers || {}) } });
  if (!r.ok) throw new Error(r.status === 401 ? 'Sua sessão expirou. Entre de novo no ícone da extensão.' : 'O banco não aceitou a operação (' + r.status + '). Tente de novo.');
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const chamar = async (caminho, op = {}) => { const s = await sessao(); return fetch(`${URL_SB}/${caminho}`, { ...op, headers: { apikey: CHAVE, Authorization: 'Bearer ' + s.access, ...(op.headers || {}) } }); };
const certa = t => { if (!TABELAS.includes(t)) throw new Error('Tabela não permitida.'); return t; };
async function lerTudo(caminho) {
  const out = [];
  for (let de = 0; ; de += 1000) { const l = await banco(`${caminho}&order=id&limit=1000&offset=${de}`); out.push(...l); if (l.length < 1000) return out; }
}
const ACOES = {
  async quem() { const s = await ler1('sessao'); return { email: s ? s.email : '' }; },
  async entrar(m) { const s = await entrar({ email: m.email, password: m.senha }, 'password'); avisarAbas(); return { email: s.email }; },
  async sair() { const s = await ler1('sessao'); await guarda.remove('sessao'); avisarAbas(); if (s) fetch(`${URL_SB}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: CHAVE, Authorization: 'Bearer ' + s.access } }).catch(() => {}); return true; },
  pref: m => ler1('pref_' + m.chave),
  async setPref(m) { await guarda.set({ ['pref_' + m.chave]: m.valor }); return true; },
  ler: m => lerTudo(`${certa(m.tabela)}?select=id,dados${m.clienteId ? '&dados->>clienteId=eq.' + encodeURIComponent(m.clienteId) : ''}`),
  // Junta as mudanças ao registro atual, para não apagar o que outra pessoa preencheu
  async salvar(m) {
    const t = certa(m.tabela), a = await banco(`${t}?select=dados&id=eq.${encodeURIComponent(m.id)}`);
    await banco(`${t}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: m.id, dados: { ...((a[0] || {}).dados || {}), ...m.mudancas }, atualizado_em: new Date().toISOString() }) });
    return true;
  },
  // Importação: grava vários clientes de uma vez (a lista já vem conferida pelo painel)
  async salvarLote(m) {
    const t = certa(m.tabela); if (t !== 'crm_clientes') throw new Error('Importação não permitida aqui.');
    const agora = new Date().toISOString();
    await banco(`${t}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(m.linhas.slice(0, 300).map(l => ({ id: l.id, dados: l.dados, atualizado_em: agora }))) });
    return true;
  },
  // Dá nome às conversas que só têm número ou código; nunca troca um nome que já existe
  async nomesConversas(m) {
    const l = JCRPainel.nomesQueFaltam(await lerTudo('atd_conversas?select=id,nome,telefone,externo'), m.apelidos || {});
    for (let i = 0; i < l.length; i += 8) await Promise.all(l.slice(i, i + 8).map(x => banco(`atd_conversas?id=eq.${encodeURIComponent(x.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ nome: x.nome }) })));
    return l.length;
  },
  semRetorno: () => banco('rpc/atd_sem_retorno', { method: 'POST', body: '{}' }),
  canais: () => banco('atd_canais?select=id,nome,tipo&order=criado_em'),
  async melhorar(m) { const r = await chamar('functions/v1/melhorar-texto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: m.texto, estilo: m.estilo }) }), j = await r.json().catch(() => ({})); if (!r.ok || !j.texto) throw new Error(j.erro || 'A IA não respondeu. Tente de novo.'); return j.texto; },
  // Arquivos das respostas rápidas: só na pasta crm-midias
  async guardarMidia(m) {
    if (!/^(image|audio|video)\/[\w.+-]+$|^application\/pdf$/.test(m.tipo)) throw new Error('Tipo de arquivo não aceito.');
    const caminho = 'crm-midias/' + crypto.randomUUID(), r = await chamar('storage/v1/object/materiais/' + caminho, { method: 'POST', headers: { 'Content-Type': m.tipo }, body: Uint8Array.from(atob(m.dados), c => c.charCodeAt(0)) });
    if (!r.ok) throw new Error('Não consegui guardar o arquivo (' + r.status + ').'); return caminho;
  },
  async lerMidia(m) {
    if (!/^crm-midias\/[0-9a-f-]{36}$/.test(m.caminho)) throw new Error('Arquivo inválido.');
    const r = await chamar('storage/v1/object/authenticated/materiais/' + m.caminho); if (!r.ok) throw new Error('Não encontrei o arquivo.');
    const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
  },
  async apagar(m) { if (m.tabela !== 'crm_tarefas') throw new Error('Exclusão não permitida aqui.'); await banco(`crm_tarefas?id=eq.${encodeURIComponent(m.id)}`, { method: 'DELETE' }); return true; },
  honorarios: () => lerTudo('gclik_honorarios?select=id,nome_cliente,servico,valor,vencimento,status&status=not.in.(Pago,Cancelado)'),
  async cnpj(m) {
    const n = String(m.numero).replace(/\D/g, ''); if (n.length !== 14) throw new Error('CNPJ inválido.');
    const r = await fetch('https://brasilapi.com.br/api/cnpj/v1/' + n);
    if (!r.ok) throw new Error(r.status === 404 ? 'CNPJ não encontrado.' : 'A consulta está fora do ar. Tente daqui a pouco.');
    return JCRPainel.resumoCnpj(await r.json());
  },
};
chrome.runtime.onMessage.addListener((m, de, responder) => {
  if (de.id !== chrome.runtime.id || !m || !Object.hasOwn(ACOES, m.acao)) return false;
  Promise.resolve().then(() => ACOES[m.acao](m)).then(dados => responder({ dados }), e => responder({ erro: /fetch/i.test(e.message) ? 'Sem conexão com a internet.' : e.message }));
  return true;
});

// Avisos de lembretes e mensagens agendadas, a cada minuto
const pad = n => String(n).padStart(2, '0');
async function conferir() {
  if (!(await ler1('sessao'))) return;
  const d = new Date(), dia = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hora = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const [l, cfg, s] = [await banco(`crm_tarefas?select=id,dados&dados->>vencimento=eq.${dia}`), await banco('crm_config?select=dados&id=eq.equipe'), await ler1('sessao')];
  const eq = ((cfg[0] || {}).dados || {}).membros || [], eu = (eq.find(m => (m.email || '').toLowerCase() === s.email.toLowerCase()) || {}).id;
  let av = (await ler1('avisados')) || {}; if (av.dia !== dia) av = { dia, ids: [] };
  for (const { id, dados: t } of l) {
    // as que saem sozinhas só viram aviso se passarem 10 minutos sem sair
    const lim = t.auto && t.hora ? new Date(new Date(dia + 'T' + t.hora).getTime() + 6e5) : null;
    if (t.feita || !t.hora || t.hora > hora || (lim && lim > d) || av.ids.includes(id + t.hora) || (t.responsavel && eu && t.responsavel !== eu)) continue;
    await chrome.notifications.create('t:' + id, { type: 'basic', iconUrl: 'icone128.png', title: t.mensagem ? 'Hora de enviar uma mensagem' : 'Lembrete do CRM', message: t.titulo + (t.mensagem ? '\nClique para abrir a conversa com o texto pronto.' : ''), requireInteraction: true });
    av.ids.push(id + t.hora);
  }
  await guarda.set({ avisados: av });
}
chrome.alarms.create('lembretes', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => conferir().catch(() => {}));
chrome.notifications.onClicked.addListener(async n => {
  chrome.notifications.clear(n);
  let url = 'https://web.whatsapp.com/';
  try { const r = await banco('crm_tarefas?select=dados&id=eq.' + encodeURIComponent(n.slice(2))), t = r[0] && r[0].dados; if (t && t.mensagem) url += 'send?phone=' + encodeURIComponent(t.telefone) + '&text=' + encodeURIComponent(t.mensagem); } catch (_) { /* abre só o WhatsApp */ }
  const [aba] = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
  if (aba) { await chrome.tabs.update(aba.id, url.includes('send?') ? { url, active: true } : { active: true }); await chrome.windows.update(aba.windowId, { focused: true }); } else await chrome.tabs.create({ url });
});
