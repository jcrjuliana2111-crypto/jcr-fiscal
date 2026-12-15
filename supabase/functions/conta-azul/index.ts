// Edge Function: ponte entre a página conciliacao/ (Portal JCR) e a API v2 do Conta Azul.
//
// Secrets (supabase secrets set ...):
//   CONTA_AZUL_CLIENT_ID, CONTA_AZUL_CLIENT_SECRET  – app do Portal do Desenvolvedor
//   CONTA_AZUL_REDIRECT_URI – URL desta função (…/functions/v1/conta-azul)
//   CONTA_AZUL_AUTH_URL, CONTA_AZUL_TOKEN_URL       – (opcionais) endereços de login/token
//   APP_URL                 – URL da página do robô (volta após o login)
//   ROBO_KEY                – senha que a página envia no header x-robo-key
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
//
// Vários clientes: a página envia o header x-cliente (padrão "principal"); cada
// cliente tem a sua conexão em conta_azul_conexoes e o seu histórico no log.
//
// Comprovantes NÃO são enviados: a API pública do Conta Azul não tem rota para
// anexar arquivo a parcela/baixa (conferido em out/2026). O robô só os identifica.
//
// Deploy: supabase functions deploy conta-azul --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const AUTH_URL = Deno.env.get('CONTA_AZUL_AUTH_URL') ?? 'https://auth.contaazul.com/login';
const TOKEN_URL = Deno.env.get('CONTA_AZUL_TOKEN_URL') ?? 'https://auth.contaazul.com/oauth2/token';
const API = Deno.env.get('CONTA_AZUL_API_URL') ?? 'https://api-v2.contaazul.com';
const SCOPE = 'openid profile aws.cognito.signin.user.admin';

const CLIENT_ID = Deno.env.get('CONTA_AZUL_CLIENT_ID') ?? '';
const CLIENT_SECRET = Deno.env.get('CONTA_AZUL_CLIENT_SECRET') ?? '';
const REDIRECT_URI = Deno.env.get('CONTA_AZUL_REDIRECT_URI') ?? '';
const APP_URL = Deno.env.get('APP_URL') ?? '';
const ROBO_KEY = Deno.env.get('ROBO_KEY') ?? '';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-action, x-robo-key, x-cliente, authorization, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const slug = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// ---------- tokens (por cliente) ----------
async function trocarToken(cliente: string, params: Record<string, string>) {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + btoa(`${CLIENT_ID}:${CLIENT_SECRET}`),
    },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  if (!r.ok) throw new Error(`Token Conta Azul ${r.status}: ${await r.text()}`);
  const t = await r.json();
  const row: Record<string, unknown> = {
    access_token: t.access_token,
    expires_at: new Date(Date.now() + (t.expires_in ?? 3600) * 1000 - 60_000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  // o refresh pode não vir de novo na renovação — mantém o anterior
  if (t.refresh_token) row.refresh_token = t.refresh_token;
  const { error } = await db.from('conta_azul_conexoes').update(row).eq('cliente', cliente);
  if (error) throw error;
  return t.access_token as string;
}

// O Conta Azul troca o refresh token a cada renovação: se duas chamadas renovam ao mesmo tempo
// (a página pede contas e bancos juntas), a segunda recebe erro. Por isso: uma renovação por vez
// neste servidor e, se mesmo assim falhar, relê a conexão e usa o token que a outra chamada gravou.
const renovando = new Map<string, Promise<string>>();
const tokenValido = (d: any) => d?.access_token && new Date(d.expires_at) > new Date();
async function lerConexao(cliente: string) {
  const { data, error } = await db.from('conta_azul_conexoes').select('*').eq('cliente', cliente).maybeSingle();
  if (error) throw error;
  return data;
}
async function accessToken(cliente: string): Promise<string> {
  const data = await lerConexao(cliente);
  if (!data) throw new Error('Cliente não encontrado. Selecione ou cadastre o cliente.');
  if (!data.refresh_token) throw new Error('Conta Azul não conectado para este cliente. Clique em "Conectar Conta Azul".');
  if (tokenValido(data)) return data.access_token;
  if (!renovando.has(cliente)) {
    const p = (async () => {
      try { return await trocarToken(cliente, { grant_type: 'refresh_token', refresh_token: data.refresh_token }); }
      catch (e) {
        await new Promise((r) => setTimeout(r, 1500));
        const d2 = await lerConexao(cliente);
        if (tokenValido(d2)) return d2.access_token as string;               // outra chamada já renovou
        if (d2?.refresh_token && d2.refresh_token !== data.refresh_token)     // refresh novo gravado: tenta com ele
          return trocarToken(cliente, { grant_type: 'refresh_token', refresh_token: d2.refresh_token });
        throw e;
      } finally { renovando.delete(cliente); }
    })();
    renovando.set(cliente, p);
  }
  return renovando.get(cliente)!;
}

async function caRaw(cliente: string, path: string, init: RequestInit = {}) {
  return fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken(cliente)}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}
async function ca(cliente: string, path: string, init: RequestInit = {}) {
  let r = await caRaw(cliente, path, init);
  for (let t = 1; r.status === 429 && t <= 4; t++) {           // limite de requisições: espera e tenta de novo
    await new Promise((ok) => setTimeout(ok, 800 * t));
    r = await caRaw(cliente, path, init);
  }
  const txt = await r.text();
  const body = txt ? (() => { try { return JSON.parse(txt); } catch { return txt; } })() : null;
  if (!r.ok) throw new Error(`Conta Azul ${r.status} em ${path.split('?')[0]}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
  return body;
}
// executa fn em até n itens ao mesmo tempo, mantendo a ordem do resultado
async function emParalelo<T, R>(itens: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => { while (i < itens.length) { const k = i++; out[k] = await fn(itens[k]); } }));
  return out;
}
const itensDe = (r: any) => r?.itens ?? r?.items ?? (Array.isArray(r) ? r : []);
// "Código de referência" do lançamento, em qualquer dos nomes que a API usa (na parcela ou no evento)
// (na parcela, "referencia" é um OBJETO {id, revisao, origem}: só valem textos/números; o código fica em evento.codigo_referencia)
const txtRef = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : null;
const refDe = (o: any) => [o?.codigo_referencia, o?.evento?.codigo_referencia, o?.codigo_de_referencia, o?.evento?.codigo_de_referencia,
  o?.referencia, o?.evento?.referencia, o?.numero_documento, o?.numero_referencia, o?.evento?.numero_documento].map(txtRef).find(Boolean) ?? null;

// ---------- consultas ----------
// todos=true: inclui as já pagas/renegociadas/perdidas (usado na conferência do DDA)
const STATUS_ABERTOS = ['EM_ABERTO', 'ATRASADO', 'RECEBIDO_PARCIAL'];
const STATUS_TODOS = [...STATUS_ABERTOS, 'RECEBIDO', 'RENEGOCIADO', 'PERDIDO'];
async function listarParcelas(cliente: string, tipo: 'receber' | 'pagar', de: string, ate: string, todos = false) {
  const out: unknown[] = [];
  for (let pagina = 1; pagina <= 50; pagina++) {
    const q = new URLSearchParams({
      pagina: String(pagina), tamanho_pagina: '100',
      data_vencimento_de: de, data_vencimento_ate: ate,
    });
    for (const s of todos ? STATUS_TODOS : STATUS_ABERTOS) q.append('status', s);
    const itens = itensDe(await ca(cliente, `/v1/financeiro/eventos-financeiros/contas-a-${tipo}/buscar?${q}`));
    for (const i of itens) {
      out.push({
        id: i.id,
        tipo,
        vencimento: String(i.data_vencimento ?? i.vencimento ?? '').slice(0, 10),
        valor: Number(i.nao_pago ?? i.valor_em_aberto ?? i.total ?? i.valor ?? 0),
        total: Number(i.total ?? i.valor ?? i.nao_pago ?? 0),
        nome: i.cliente?.nome ?? i.fornecedor?.nome ?? i.contato?.nome ?? '',
        descricao: i.descricao ?? '',
        competencia: String(i.data_competencia ?? i.competencia ?? '').slice(0, 10),
        previsao: String(i.data_pagamento_previsto ?? i.data_previsao_pagamento ?? i.data_prevista ?? '').slice(0, 10),
        status: i.status,
        // data em que a conta foi lançada no Conta Azul (o nome do campo varia; '' se a API não informar)
        criado_em: String(i.data_criacao ?? i.data_cadastro ?? i.criado_em ?? i.created_at ?? i.data_lancamento ?? i.evento?.data_criacao ?? '').slice(0, 10),
        // "Código de referência" do lançamento (onde o escritório põe o nº da nota); o nome do campo varia
        referencia: String(refDe(i) ?? ''),
        id_cliente: i.cliente?.id ?? i.contato?.id ?? '',
        documento: i.cliente?.documento ?? i.contato?.documento ?? '',
        pago: Number(i.pago ?? i.valor_pago ?? 0),
      });
    }
    if (itens.length < 100) break;
  }
  return out;
}

// ---------- relatórios (DRE, fluxo de caixa, balanço) ----------
// nome da categoria em qualquer um dos formatos que a API devolve (lista, objeto ou rateio)
const nomeCategoria = (o: any): string => {
  const c = o?.categorias ?? o?.categoria ?? o?.rateio ?? o?.evento?.rateio ?? o?.evento?.categorias;
  const lista = Array.isArray(c) ? c : c ? [c] : [];
  return lista.map((x: any) => x?.nome ?? x?.nome_categoria ?? x?.categoria?.nome ?? x?.descricao ?? '').filter(Boolean).join(' / ');
};
const dia10 = (v: unknown) => String(v ?? '').slice(0, 10);
async function listarEventos(cliente: string, tipo: 'receber' | 'pagar', de: string, ate: string) {
  const out: unknown[] = [];
  let chaves: string[] | null = null, amostra = '', amostraPaga = false;
  const porStatus: Record<string, number> = {};
  let cortado = false;
  for (let pagina = 1; pagina <= 150; pagina++) {
    const q = new URLSearchParams({ pagina: String(pagina), tamanho_pagina: '100', data_vencimento_de: de, data_vencimento_ate: ate });
    for (const s of STATUS_TODOS) q.append('status', s);
    const itens = itensDe(await ca(cliente, `/v1/financeiro/eventos-financeiros/contas-a-${tipo}/buscar?${q}`));
    for (const i of itens) {
      if (!chaves) chaves = Object.keys(i);
      porStatus[String(i.status)] = (porStatus[String(i.status)] ?? 0) + 1;
      // exemplo de um lançamento já pago (ou o primeiro), para conferir os campos
      const paga = Number(i.pago ?? 0) > 0 || !['EM_ABERTO', 'ATRASADO'].includes(String(i.status));
      if (!amostra || (!amostraPaga && paga)) { amostra = JSON.stringify(i).slice(0, 1800); amostraPaga = paga; }
      const total = Number(i.total ?? i.valor ?? 0), aberto = Number(i.nao_pago ?? i.valor_em_aberto ?? 0);
      out.push({
        id: i.id, tipo, descricao: i.descricao ?? '',
        contato: i.cliente?.nome ?? i.fornecedor?.nome ?? i.contato?.nome ?? '',
        categoria: nomeCategoria(i),
        vencimento: dia10(i.data_vencimento ?? i.vencimento),
        competencia: dia10(i.data_competencia ?? i.competencia ?? i.evento?.data_competencia),
        dataPagamento: dia10(i.data_pagamento ?? i.data_ultimo_pagamento ?? i.data_quitacao ?? i.baixas?.[0]?.data_pagamento),
        total, aberto, pago: Number(i.pago ?? i.valor_pago ?? Math.max(0, total - aberto)), status: i.status,
      });
    }
    if (itens.length < 100) break;
    if (pagina === 150) cortado = true;
  }
  return { itens: out, chaves: chaves ?? [], porStatus, amostra, cortado };
}
// detalhe da parcela: categoria (rateio), data do pagamento (baixas) e competência
async function detalheParcela(cliente: string, id: string) {
  const p = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${id}`);
  const baixas = (p?.baixas ?? []) as any[];
  const datas = baixas.map((b) => dia10(b?.data_pagamento)).filter(Boolean).sort();
  return { id, categoria: nomeCategoria(p), dataPagamento: datas.pop() ?? '', competencia: dia10(p?.evento?.data_competencia ?? p?.data_competencia),
    chaves: Object.keys(p ?? {}), chavesEvento: Object.keys(p?.evento ?? {}) };
}
// saldo atual das contas financeiras (o caminho exato não é documentado: tenta os prováveis)
async function saldos(cliente: string) {
  const out = [];
  for (const c of await contasFinanceiras(cliente)) {
    let saldo: number | null = null, erro = '';
    for (const path of [`/v1/conta-financeira/${c.id}/saldo-atual`, `/v1/conta-financeira/${c.id}/saldo`]) {
      try {
        const r = await ca(cliente, path);
        const v = typeof r === 'number' ? r : r?.saldo_atual ?? r?.saldo ?? r?.valor ?? r?.saldoAtual;
        if (v != null && !isNaN(Number(v))) { saldo = Number(v); break; }
        erro = `resposta sem saldo: ${JSON.stringify(r).slice(0, 120)}`;
      } catch (e) { erro = String((e as Error).message).slice(0, 160); }
    }
    out.push({ ...c, saldo, erro: saldo == null ? erro : '' });
  }
  return out;
}

async function contasFinanceiras(cliente: string) {
  const r = await ca(cliente, '/v1/conta-financeira?pagina=1&tamanho_pagina=100&apenas_ativo=true');
  return itensDe(r).map((c: any) => ({ id: c.id, nome: c.nome, banco: c.banco, tipo: c.tipo }));
}

async function categorias(cliente: string, tipo: string) {
  // todas as categorias (o filtro permite_apenas_filhos=true devolvia só os grupos "pai"); marca o grupo de cada uma
  const brutos: any[] = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const q = new URLSearchParams({ pagina: String(pagina), tamanho_pagina: '100', campo_ordenado_ascendente: 'NOME' });
    if (tipo) q.set('tipo', tipo);
    const itens = itensDe(await ca(cliente, `/v1/categorias?${q}`));
    brutos.push(...itens);
    if (itens.length < 100) break;
  }
  const paiDe = (c: any) => c?.categoria_pai?.id ?? c?.id_categoria_pai ?? c?.id_pai ?? c?.pai?.id ?? c?.categoria_superior?.id ?? c?.parent_id ?? null;
  const porId = new Map(brutos.map((c: any) => [c.id, c]));
  const temFilho = new Set(brutos.map(paiDe).filter(Boolean));
  const vistos = new Set<string>();
  return brutos.filter((c: any) => !vistos.has(c.id) && vistos.add(c.id)).map((c: any) => {
    const pai = paiDe(c);
    return { id: c.id, nome: c.nome, tipo: c.tipo, grupo: (pai && porId.get(pai)?.nome) || c?.categoria_pai?.nome || '', ehGrupo: temFilho.has(c.id) };
  });
}

async function pessoas(cliente: string, perfil: string, busca: string) {
  const q = new URLSearchParams({ pagina: '1', tamanho_pagina: '50', tipo_ordenacao: 'NOME', ordem_ordenacao: 'ASC' });
  if (perfil) q.set('tipo_perfil', perfil);           // Cliente | Fornecedor
  if (busca) q.set('busca', busca);
  return itensDe(await ca(cliente, `/v1/pessoas?${q}`)).map((p: any) => ({ id: p.id, nome: p.nome, documento: p.documento }));
}

// ---------- baixa ----------
type Ajuste = { tipo: 'juros' | 'multa' | 'desconto'; valor: number } | null;
type Baixa = {
  fitid: string; parcela_id: string; tipo: string; data: string; valor: number;
  conta_financeira: string; metodo_pagamento?: string; historico?: string;
  comprovante?: { nome: string }; ajuste?: Ajuste; valor_parcela?: number;
};

const temAnexo = (parcela: any) =>
  (parcela?.anexos?.length ?? 0) > 0 ||
  (parcela?.baixas ?? []).some((b: any) => (b?.anexos?.length ?? 0) > 0);

// composição da baixa: valor da parcela + juros/multa − desconto = o que caiu no banco
function composicao(b: Baixa) {
  const aj = b.ajuste;
  if (!aj || !(aj.valor > 0)) return { valor_bruto: b.valor };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const bruto = b.valor_parcela ?? r2(aj.tipo === 'desconto' ? b.valor + aj.valor : b.valor - aj.valor);
  return { valor_bruto: r2(bruto), [aj.tipo]: r2(aj.valor) };
}

async function registrarBaixa(cliente: string, b: Baixa) {
  const parcela = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${b.parcela_id}`);
  // Observação: mantém o que já estiver escrito e acrescenta a marca da baixa automática.
  const obsAnterior = String(parcela?.nota ?? parcela?.observacao ?? '').trim(); // "nota" = observação da parcela na API v2
  const marca = `Baixa automática (conciliação bancária): ${b.historico ?? ''}`.trim().slice(0, 150);
  const body: Record<string, unknown> = {
    data_pagamento: b.data,
    composicao_valor: composicao(b),
    conta_financeira: b.conta_financeira,
    metodo_pagamento: b.metodo_pagamento || 'TRANSFERENCIA_BANCARIA',
    observacao: obsAnterior ? `${obsAnterior}\n${marca}` : marca,
  };
  if (parcela?.versao != null) body.versao = parcela.versao;
  const r = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${b.parcela_id}/baixa`, {
    method: 'POST', body: JSON.stringify(body),
  });
  // comprovante: só identificado na tela (anexar à mão no Conta Azul)
  const anexo = b.comprovante ? 'manual' : temAnexo(parcela) ? 'ja_tinha' : 'falta';
  return { baixa_id: r?.id ?? null, anexo };
}

async function jaConciliado(cliente: string, fitid: string) {
  const { data } = await db.from('conciliacao_log').select('id').eq('cliente', cliente).eq('fitid', fitid).eq('status', 'ok').maybeSingle();
  return !!data;
}

const logRow = (cliente: string, b: Baixa) => ({
  cliente, fitid: b.fitid, parcela_id: b.parcela_id, tipo: b.tipo, data: b.data, valor: b.valor,
  conta_financeira: b.conta_financeira, historico: b.historico ?? null, ajuste: b.ajuste ?? null,
});

async function baixar(cliente: string, b: Baixa) {
  if (await jaConciliado(cliente, b.fitid)) return { fitid: b.fitid, status: 'ignorado', erro: 'Movimento já conciliado anteriormente' };
  try {
    const { baixa_id, anexo } = await registrarBaixa(cliente, b);
    await db.from('conciliacao_log').insert({ ...logRow(cliente, b), status: 'ok', baixa_id, anexo });
    return { fitid: b.fitid, status: 'ok', baixa_id, anexo };
  } catch (e) {
    const erro = String((e as Error).message ?? e);
    await db.from('conciliacao_log').insert({ ...logRow(cliente, b), status: 'erro', erro });
    return { fitid: b.fitid, status: 'erro', erro };
  }
}

// ---------- lançar a partir do extrato (tarifa, juros, IOF…) ----------
type Lancamento = {
  fitid: string; data: string; valor: number;            // valor com sinal do extrato
  historico?: string; descricao?: string;
  conta_financeira: string; metodo_pagamento?: string;
  id_categoria: string; id_contato: string;
};

async function lancar(cliente: string, l: Lancamento) {
  if (await jaConciliado(cliente, l.fitid)) return { fitid: l.fitid, status: 'ignorado', erro: 'Movimento já conciliado anteriormente' };
  const tipo = l.valor < 0 ? 'pagar' : 'receber';
  const valor = Math.round(Math.abs(l.valor) * 100) / 100;
  const base = { fitid: l.fitid, parcela_id: '', tipo, data: l.data, valor, conta_financeira: l.conta_financeira, historico: l.historico };
  let evento_id: string | null = null;
  try {
    const metodo = l.metodo_pagamento || 'TRANSFERENCIA_BANCARIA';
    const desc = (l.descricao || l.historico || 'Lançamento do extrato').slice(0, 200);
    const corpo: Record<string, unknown> = {
      descricao: desc,
      data_competencia: l.data,
      valor,
      conta_financeira: l.conta_financeira,
      observacao: `Lançado pela conciliação bancária: ${l.historico ?? ''}`.slice(0, 200),
      referencia_externa: `conciliacao:${l.fitid}`.slice(0, 100),
      rateio: [{ id_categoria: l.id_categoria, valor }],
      condicao_pagamento: { parcelas: [{
        descricao: desc, data_vencimento: l.data, conta_financeira: l.conta_financeira,
        metodo_pagamento: metodo, detalhe_valor: { valor_bruto: valor },
      }] },
    };
    corpo[tipo === 'pagar' ? 'id_fornecedor' : 'id_cliente'] = l.id_contato;
    const ev = await ca(cliente, `/v1/financeiro/contas-a-${tipo}`, { method: 'POST', body: JSON.stringify(corpo) });
    evento_id = ev?.id ?? null;
    const parcelaId = ev?.condicao_pagamento?.parcelas?.[0]?.id;
    if (!parcelaId) throw new Error('Lançamento criado, mas o Conta Azul não devolveu a parcela para dar baixa. Baixe à mão.');
    const b: Baixa = { ...base, parcela_id: parcelaId, metodo_pagamento: metodo };
    const { baixa_id } = await registrarBaixa(cliente, b);
    await db.from('conciliacao_log').insert({ ...logRow(cliente, b), registro: 'lancamento', evento_id, status: 'ok', baixa_id });
    return { fitid: l.fitid, status: 'ok', baixa_id, evento_id };
  } catch (e) {
    const erro = String((e as Error).message ?? e);
    await db.from('conciliacao_log').insert({ ...logRow(cliente, base as Baixa), registro: 'lancamento', evento_id, status: 'erro', erro });
    return { fitid: l.fitid, status: 'erro', erro, evento_id };
  }
}

// ---------- contas a receber: criar (nota emitida sem lançamento) e editar ----------
type NovaReceber = {
  ref: string; id_cliente: string; descricao: string; valor: number; vencimento: string; competencia?: string;
  conta_financeira: string; id_categoria: string; observacao?: string; metodo_pagamento?: string; referencia?: string;
};
async function criarReceber(cliente: string, n: NovaReceber) {
  const fitid = `receber:${n.ref}`;                                   // nota já lançada pelo robô? não lança de novo
  if (await jaConciliado(cliente, fitid)) return { ref: n.ref, status: 'ignorado', erro: 'Esta nota já foi lançada pelo robô.' };
  const valor = Math.round(Number(n.valor) * 100) / 100;
  const base = { fitid, parcela_id: '', tipo: 'receber', data: n.vencimento, valor, conta_financeira: n.conta_financeira, historico: n.descricao };
  let evento_id: string | null = null;
  try {
    if (!n.id_cliente || !n.id_categoria || !n.conta_financeira) throw new Error('Informe cliente, categoria e conta financeira.');
    if (!(valor > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(n.vencimento || '')) throw new Error('Valor e vencimento são obrigatórios.');
    const desc = String(n.descricao || 'Nota emitida').slice(0, 200);
    const corpo: Record<string, unknown> = {
      descricao: desc, data_competencia: n.competencia || n.vencimento, valor, conta_financeira: n.conta_financeira,
      observacao: String(n.observacao || `Lançado pelo Portal JCR (contas a receber) — ${n.ref}`).slice(0, 200),
      referencia_externa: String(n.referencia || fitid).slice(0, 100), rateio: [{ id_categoria: n.id_categoria, valor }], id_cliente: n.id_cliente,
      condicao_pagamento: { parcelas: [{ descricao: desc, data_vencimento: n.vencimento, conta_financeira: n.conta_financeira,
        metodo_pagamento: n.metodo_pagamento || 'TRANSFERENCIA_BANCARIA', detalhe_valor: { valor_bruto: valor } }] },
    };
    const ev = await ca(cliente, '/v1/financeiro/contas-a-receber', { method: 'POST', body: JSON.stringify(corpo) });
    evento_id = ev?.id ?? null;
    const parcela_id = ev?.condicao_pagamento?.parcelas?.[0]?.id ?? '';
    await db.from('conciliacao_log').insert({ ...logRow(cliente, { ...base, parcela_id } as Baixa), registro: 'lancamento', evento_id, status: 'ok' });
    return { ref: n.ref, status: 'ok', evento_id, parcela_id };
  } catch (e) {
    const erro = String((e as Error).message ?? e);
    await db.from('conciliacao_log').insert({ ...logRow(cliente, base as Baixa), registro: 'lancamento', evento_id, status: 'erro', erro });
    return { ref: n.ref, status: 'erro', erro };
  }
}
// edita a parcela (descrição, vencimento, observação) e confere relendo o que o Conta Azul gravou
async function editarReceber(cliente: string, x: { parcela_id: string; descricao?: string; vencimento?: string; observacao?: string }) {
  const path = `/v1/financeiro/eventos-financeiros/parcelas/${x.parcela_id}`;
  const antes = await ca(cliente, path);
  const body: Record<string, unknown> = {};
  if (x.descricao != null) body.descricao = String(x.descricao).slice(0, 200);
  if (x.vencimento) body.data_vencimento = x.vencimento;
  if (x.observacao != null) body.nota = String(x.observacao).slice(0, 500);
  if (!Object.keys(body).length) throw new Error('Nada para alterar.');
  if (antes?.versao != null) body.versao = antes.versao;
  await ca(cliente, path, { method: 'PATCH', body: JSON.stringify(body) });
  const depois = await ca(cliente, path);
  const conferir: Record<string, [unknown, unknown]> = {
    descricao: [x.descricao, depois?.descricao], vencimento: [x.vencimento, String(depois?.data_vencimento ?? '').slice(0, 10)], observacao: [x.observacao, depois?.nota ?? depois?.observacao],
  };
  const naoGravou = Object.entries(conferir).filter(([, [pedido, ficou]]) => pedido != null && pedido !== '' && String(pedido) !== String(ficou ?? '')).map(([k]) => k);
  return { parcela_id: x.parcela_id, status: naoGravou.length ? 'parcial' : 'ok', nao_gravou: naoGravou,
    descricao: depois?.descricao ?? '', vencimento: String(depois?.data_vencimento ?? '').slice(0, 10), observacao: depois?.nota ?? depois?.observacao ?? '' };
}
// campos que a API devolve para uma conta a receber (para descobrir onde está a data de lançamento)
async function camposReceber(cliente: string, id: string) {
  const p = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${id}`);
  const simples = (o: any, pre = '') => Object.entries(o ?? {}).filter(([, v]) => v == null || typeof v !== 'object').map(([k, v]) => `${pre}${k}=${String(v ?? '—').slice(0, 40)}`);
  return { chaves: Object.keys(p ?? {}), campos: [...simples(p), ...simples(p?.evento, 'evento.')], referencia: refDe(p) };
}
// quantos anexos o lançamento tem: procura, em qualquer nível do objeto, listas com "anexo/arquivo/attach" no nome
// e contadores ("quantidade_anexos", "possui_anexo"...). O "Anexo do lançamento" fica no evento, não na parcela.
const ANEXO_RE = /anexo|attach|arquivo/i;
function contaAnexos(o: any, prof = 0): number {
  if (!o || typeof o !== 'object' || prof > 4) return 0;
  let t = 0;
  for (const [k, v] of Object.entries(o)) {
    if (ANEXO_RE.test(k)) {
      if (Array.isArray(v)) { t += v.length; continue; }
      if (typeof v === 'number' && /qtd|quant|total|count|numero/i.test(k)) { t += v; continue; }
      if (v === true && /possui|tem|has/i.test(k)) { t += 1; continue; }
    }
    if (Array.isArray(v)) v.forEach((x) => { t += contaAnexos(x, prof + 1); });
    else if (v && typeof v === 'object') t += contaAnexos(v, prof + 1);
  }
  return t;
}
const qtdAnexos = (p: any) => contaAnexos(p);
// a parcela não traz o anexo do lançamento: descobre (uma vez) em qual rota do evento ele aparece
const ROTAS_ANEXO = [
  (ev: string, id: string) => `/v1/financeiro/eventos-financeiros/${ev}/anexos`,
  (ev: string, id: string) => `/v1/financeiro/eventos-financeiros/parcelas/${id}/anexos`,
  (ev: string) => `/v1/financeiro/eventos-financeiros/${ev}`,
  (ev: string) => `/v1/financeiro/contas-a-receber/${ev}`,
  (ev: string) => `/v1/financeiro/eventos-financeiros/contas-a-receber/${ev}`,
  (ev: string) => `/v1/financeiro/eventos-financeiros/${ev}/arquivos`,
  (ev: string) => `/v1/anexos?id_evento=${ev}`,
];
let rotaAnexo: number | null | undefined;          // undefined = ainda não testou; null = nenhuma serve
let testando: Promise<void> | null = null;
async function anexosEvento(cliente: string, p: any, id: string): Promise<number | null> {
  const ev = p?.evento?.id ?? p?.id_evento ?? null;
  if (!ev) return null;
  if (rotaAnexo === undefined) { testando ??= descobrirRotaAnexo(cliente, ev, id); await testando; }
  if (rotaAnexo == null) return null;
  try { const r = await caRaw(cliente, ROTAS_ANEXO[rotaAnexo](ev, id)); if (!r.ok) return null; const b = await r.json().catch(() => null);
    return Array.isArray(b) ? b.length : contaAnexos(b); } catch { return null; }
}
async function descobrirRotaAnexo(cliente: string, ev: string, id: string) {
  const diag: string[] = [];
  for (let i = 0; i < ROTAS_ANEXO.length; i++) {
    const path = ROTAS_ANEXO[i](ev, id);
    try {
      const r = await caRaw(cliente, path); const txt = await r.text();
      let b: any = null; try { b = JSON.parse(txt); } catch { /* texto */ }
      const n = r.ok ? (Array.isArray(b) ? b.length : contaAnexos(b)) : 0;
      const temCampo = r.ok && (Array.isArray(b) || ANEXO_RE.test(txt));
      diag.push(`${r.status} ${path.replace(ev, '{ev}').replace(id, '{id}')} anexos=${n} chaves=${b && typeof b === 'object' ? Object.keys(b).slice(0, 25).join(',') : ''} ${txt.slice(0, 300)}`);
      if (temCampo && rotaAnexo === undefined) rotaAnexo = i;
    } catch (e) { diag.push(`ERRO ${path}: ${String((e as Error).message).slice(0, 120)}`); }
  }
  if (rotaAnexo === undefined) rotaAnexo = null;
  await db.from('tela_erros').insert({ cliente, pagina: 'diagnostico', acao: 'rota-anexos', mensagem: `rota escolhida: ${rotaAnexo}`, detalhe: diag.join('\n').slice(0, 2000) }).then(() => {}, () => {});
}
// "Código de referência" e anexos de várias contas (a lista não traz): lê a parcela de cada uma
// anexos_evento: null = não foi possível conferir o "Anexo do lançamento"
async function referencias(cliente: string, ids: string[]) {
  return emParalelo(ids.slice(0, 60), 8, async (id) => {
    try {
      const p = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${id}`);
      let anexos = qtdAnexos(p), conferido = true;
      if (!anexos) { const e = await anexosEvento(cliente, p, id); if (e == null) conferido = false; else anexos = e; }
      return { id, referencia: String(refDe(p) ?? ''), anexos, conferido };
    }
    catch (e) { return { id, referencia: '', erro: String((e as Error).message).slice(0, 160) }; }
  });
}

// Observação das contas (onde o escritório anota a chave PIX): a lista não traz, lê a parcela de cada uma.
// Junta a observação da parcela ("nota") e a do lançamento (evento), sem repetir.
async function observacoes(cliente: string, ids: string[]) {
  return emParalelo([...new Set(ids)].slice(0, 80), 6, async (id) => {
    try {
      const p = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${id}`);
      const textos = [p?.nota, p?.observacao, p?.observacoes, p?.evento?.observacao, p?.evento?.observacoes, p?.evento?.nota]
        .filter((t) => typeof t === 'string' && t.trim()).map((t) => String(t).trim());
      return { id, observacao: [...new Set(textos)].join('\n') };
    } catch (e) { return { id, observacao: '', erro: String((e as Error).message).slice(0, 160) }; }
  });
}

// ---------- provisão → nota: atualiza valor (líquido da nota) e código de referência (nº da nota) ----------
// A API não documenta quais campos o PATCH da parcela aceita para valor e referência: tenta os nomes
// possíveis, confere relendo a parcela e guarda o que funcionou (como na previsão).
const semZero = (v: unknown) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
const numeros = (o: any): number[] => [o, o?.detalhe_valor, o?.composicao_valor, o?.evento]
  .flatMap((x) => Object.values(x ?? {})).filter((v) => typeof v === 'number' || (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v))).map(Number);
const VARIANTES_VALOR: ((v: number) => Record<string, unknown>)[] = [
  (v) => ({ valor: v }), (v) => ({ valor_bruto: v }), (v) => ({ composicao_valor: { valor_bruto: v } }), (v) => ({ detalhe_valor: { valor_bruto: v } }), (v) => ({ total: v }),
];
const CAMPOS_REF = ['codigo_referencia', 'referencia', 'numero_documento', 'codigo_de_referencia'];
let variValor: number | null | undefined, campoRef: string | null | undefined;
async function atualizarProvisao(cliente: string, x: { parcela_id: string; valor?: number; referencia?: string; descricao?: string }) {
  const path = `/v1/financeiro/eventos-financeiros/parcelas/${x.parcela_id}`;
  let p = await ca(cliente, path);
  const patch = async (body: Record<string, unknown>) => {
    if (p?.versao != null) body.versao = p.versao;
    await ca(cliente, path, { method: 'PATCH', body: JSON.stringify(body) });
    p = await ca(cliente, path);
  };
  const feito: string[] = [], falhou: string[] = [], recusas: string[] = [];
  const valor = x.valor != null ? Math.round(Number(x.valor) * 100) / 100 : null;
  if (valor != null && !(valor > 0)) throw new Error('Valor inválido.');
  if (valor != null && !numeros(p).includes(valor)) {
    let ok = false;
    const ordem = variValor != null ? [variValor] : VARIANTES_VALOR.map((_, i) => i);
    for (const i of ordem) {
      try { await patch(VARIANTES_VALOR[i](valor)); } catch (e) { recusas.push(`valor#${i}: ${String((e as Error).message).slice(0, 140)}`); continue; }
      if (numeros(p).includes(valor)) { variValor = i; ok = true; break; }
    }
    if (ok) feito.push('valor'); else { if (variValor === undefined) variValor = null; falhou.push('valor'); }
  } else if (valor != null) feito.push('valor');
  if (x.referencia && semZero(refDe(p)) !== semZero(x.referencia)) {
    let ok = false;
    for (const campo of campoRef ? [campoRef] : CAMPOS_REF) {
      try { await patch({ [campo]: x.referencia }); } catch (e) { recusas.push(`${campo}: ${String((e as Error).message).slice(0, 140)}`); continue; }
      if (semZero(refDe(p)) === semZero(x.referencia)) { campoRef = campo; ok = true; break; }
    }
    if (ok) feito.push('referencia'); else falhou.push('referencia');
  } else if (x.referencia) feito.push('referencia');
  // descrição (com o nº da nota): também serve de vínculo quando a referência não grava pela API
  if (x.descricao && p?.descricao !== x.descricao) {
    try { await patch({ descricao: String(x.descricao).slice(0, 200) }); feito.push('descricao'); }
    catch (e) { falhou.push('descricao'); recusas.push(`descricao: ${String((e as Error).message).slice(0, 140)}`); }
  }
  const campos = Object.entries(p ?? {}).filter(([, v]) => v == null || typeof v !== 'object').map(([k, v]) => `${k}=${String(v ?? '—').slice(0, 30)}`).join(', ');
  return { parcela_id: x.parcela_id, status: falhou.length ? (feito.length ? 'parcial' : 'erro') : 'ok', feito, falhou,
    referencia: String(refDe(p) ?? ''), descricao: p?.descricao ?? '', detalhe: falhou.length ? `Campos da parcela: ${campos}${recusas.length ? ` · Recusas: ${recusas.join(' | ')}` : ''}`.slice(0, 1800) : '' };
}
// CNPJ/CPF dos clientes (a lista de contas a receber nem sempre traz)
async function documentos(cliente: string, ids: string[]) {
  return emParalelo([...new Set(ids)].slice(0, 80), 8, async (id) => {
    try { const p = await ca(cliente, `/v1/pessoas/${id}`); return { id, documento: String(p?.documento ?? p?.cnpj ?? p?.cpf ?? '').replace(/\D/g, ''), nome: p?.nome ?? '' }; }
    catch (e) { return { id, documento: '', erro: String((e as Error).message).slice(0, 160) }; }
  });
}

// ---------- previsão de pagamento (contas a pagar do dia) ----------
// A API não documenta qual campo o PATCH da parcela aceita para a previsão: tenta os nomes
// possíveis, confere relendo a parcela e guarda o que funcionou. Se nenhum funcionar, devolve
// os campos de data da parcela para descobrirmos o certo.
const CAMPOS_PREVISAO = ['data_pagamento_previsto', 'data_pagamento_prevista', 'data_previsao_pagamento', 'data_previsao', 'data_prevista', 'previsao_pagamento'];
let campoPrevisao: string | null | undefined; // undefined = ainda não descoberto; null = nenhum funcionou
const camposData = (o: any) => Object.entries(o ?? {}).filter(([k, v]) => /data|prev|venc/i.test(k) && (typeof v === 'string' || v == null))
  .map(([k, v]) => `${k}=${v ?? '—'}`).join(', ');
async function alterarPrevisao(cliente: string, parcelaId: string, data: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) throw new Error('Data de previsão inválida.');
  const path = `/v1/financeiro/eventos-financeiros/parcelas/${parcelaId}`;
  let parcela = await ca(cliente, path);
  const lida = (p: any) => String(p?.data_pagamento_previsto ?? p?.[campoPrevisao ?? ''] ?? '').slice(0, 10);
  if (lida(parcela) === data) return { parcela_id: parcelaId, status: 'ok', previsao: data };
  if (campoPrevisao === null) throw new Error(`O Conta Azul não aceita alterar a previsão por esta API. Campos de data da parcela: ${camposData(parcela)}`);
  const tentar = campoPrevisao ? [campoPrevisao] : CAMPOS_PREVISAO;
  const erros: string[] = [];
  for (const campo of tentar) {
    const body: Record<string, unknown> = { [campo]: data };
    if (parcela?.versao != null) body.versao = parcela.versao;
    try { await ca(cliente, path, { method: 'PATCH', body: JSON.stringify(body) }); }
    catch (e) { erros.push(`${campo}: ${String((e as Error).message).slice(0, 160)}`); continue; }
    parcela = await ca(cliente, path);
    const mudou = Object.entries(parcela ?? {}).some(([k, v]) => /prev|pagamento/i.test(k) && String(v ?? '').slice(0, 10) === data);
    if (mudou) { campoPrevisao = campo; return { parcela_id: parcelaId, status: 'ok', previsao: data, campo }; }
  }
  if (!campoPrevisao) campoPrevisao = null;
  throw new Error(`O Conta Azul aceitou, mas não gravou a previsão (testei: ${tentar.join(', ')}). ` +
    `Campos de data da parcela: ${camposData(parcela)}${erros.length ? ` · Recusas: ${erros.join(' | ')}` : ''}`);
}

// ---------- desfazer ----------
async function desfazer(cliente: string, fitid: string) {
  const { data: row } = await db.from('conciliacao_log').select('*')
    .eq('cliente', cliente).eq('fitid', fitid).eq('status', 'ok').maybeSingle();
  if (!row) throw new Error('Baixa não encontrada (já desfeita?).');
  if (!row.baixa_id) throw new Error('Esta baixa não tem identificador no Conta Azul; desfaça à mão.');
  await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/baixa/${row.baixa_id}`, { method: 'DELETE' });
  await db.from('conciliacao_log').update({ status: 'desfeito', desfeito_em: new Date().toISOString() }).eq('id', row.id);
  return {
    fitid, status: 'desfeito',
    aviso: row.registro === 'lancamento'
      ? 'Baixa desfeita. O lançamento criado pelo robô continua no Conta Azul, em aberto — exclua-o lá se não for usar.'
      : 'Baixa desfeita: o lançamento voltou a ficar em aberto.',
  };
}

// ---------- boleto (PDF da cobrança) ----------
async function boletoPdf(cliente: string, parcelaId: string) {
  const parcela = await ca(cliente, `/v1/financeiro/eventos-financeiros/parcelas/${parcelaId}`);
  const ids = new Set<string>();
  for (const s of parcela?.solicitacoes_cobrancas ?? []) {
    for (const k of ['id_cobranca', 'id', 'id_solicitacao_cobranca']) if (typeof s?.[k] === 'string') ids.add(s[k]);
  }
  for (const k of ['id_ultimo_solicitacao_cobranca', 'id_ultima_solicitacao_cobranca', 'id_ultima_solicitacao_pagamento']) {
    if (typeof parcela?.[k] === 'string') ids.add(parcela[k]);
  }
  if (!ids.size) throw new Error('Este lançamento não tem cobrança (boleto) emitida no Conta Azul.');
  let ultimoErro = '';
  for (const id of ids) {
    const r = await caRaw(cliente, `/v1/financeiro/eventos-financeiros/contas-a-receber/cobranca/${id}/imprimir`,
      { headers: { Accept: 'application/pdf' } });
    if (r.ok) {
      const bytes = new Uint8Array(await r.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { nome: `boleto_${(parcela?.descricao || parcelaId).replace(/[^\w.-]+/g, '_').slice(0, 60)}.pdf`, base64: btoa(bin) };
    }
    ultimoErro = `${r.status}: ${(await r.text()).slice(0, 200)}`;
  }
  throw new Error(`Não foi possível obter o PDF (só cobranças do tipo boleto têm PDF). Conta Azul ${ultimoErro}`);
}

// ---------- clientes ----------
async function listarClientes() {
  const { data, error } = await db.from('conta_azul_conexoes').select('cliente, nome, refresh_token, updated_at').order('nome');
  if (error) throw error;
  return (data ?? []).map((c) => ({ cliente: c.cliente, nome: c.nome, conectado: !!c.refresh_token, desde: c.updated_at }));
}

async function salvarCliente(p: { cliente?: string; nome?: string }) {
  const nome = String(p.nome ?? '').trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  if (p.cliente) {
    const { error } = await db.from('conta_azul_conexoes').update({ nome }).eq('cliente', p.cliente);
    if (error) throw error;
    return { cliente: p.cliente, nome };
  }
  let id = slug(nome) || 'cliente';
  for (let n = 2; n < 100; n++) {
    const { data } = await db.from('conta_azul_conexoes').select('cliente').eq('cliente', id).maybeSingle();
    if (!data) break;
    id = `${slug(nome)}-${n}`;
  }
  const { error } = await db.from('conta_azul_conexoes').insert({ cliente: id, nome });
  if (error) throw error;
  return { cliente: id, nome };
}

// ---------- roteamento ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  // retorno do login do Conta Azul (GET ?code=&state=)
  if (req.method === 'GET' && url.searchParams.has('code')) {
    const state = url.searchParams.get('state') ?? '';
    const { data } = await db.from('conta_azul_oauth_state').delete().eq('state', state).select().maybeSingle();
    if (!data || Date.now() - new Date(data.created_at).getTime() > 15 * 60_000) {
      return new Response('Estado inválido ou expirado. Tente conectar de novo.', { status: 400 });
    }
    try {
      await trocarToken(data.cliente, { grant_type: 'authorization_code', code: url.searchParams.get('code')!, redirect_uri: REDIRECT_URI });
    } catch (e) {
      return new Response(String((e as Error).message), { status: 500 });
    }
    const sep = APP_URL.includes('?') ? '&' : '?';
    return Response.redirect(`${APP_URL}${sep}conectado=1&cliente=${encodeURIComponent(data.cliente)}`, 302);
  }

  if (!ROBO_KEY || req.headers.get('x-robo-key') !== ROBO_KEY) return json({ erro: 'Chave do robô inválida' }, 401);

  try {
    const action = req.headers.get('x-action') ?? '';
    const cliente = req.headers.get('x-cliente') || 'principal';
    const p = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    switch (action) {
      case 'clientes':
        return json(await listarClientes());
      case 'erro-tela': {
        // erro mostrado numa tela do BPO: guarda para diagnóstico (nunca falha a tela)
        const t = (v: unknown, n: number) => String(v ?? '').slice(0, n);
        await db.from('tela_erros').insert({ cliente, pagina: t(p.pagina, 60), acao: t(p.acao, 60), mensagem: t(p.mensagem, 1000), detalhe: t(p.detalhe, 2000) });
        return json({ ok: true });
      }
      case 'cliente-salvar':
        return json(await salvarCliente(p));
      case 'auth-url': {
        const { data: c } = await db.from('conta_azul_conexoes').select('cliente').eq('cliente', cliente).maybeSingle();
        if (!c) throw new Error('Cliente não encontrado.');
        const state = crypto.randomUUID();
        await db.from('conta_azul_oauth_state').insert({ state, cliente });
        const q = new URLSearchParams({ response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, state, scope: SCOPE });
        return json({ url: `${AUTH_URL}?${q}` });
      }
      case 'status': {
        const { data } = await db.from('conta_azul_conexoes').select('refresh_token, updated_at').eq('cliente', cliente).maybeSingle();
        return json({ conectado: !!data?.refresh_token, desde: data?.updated_at ?? null });
      }
      case 'contas-financeiras':
        return json(await contasFinanceiras(cliente));
      case 'parcelas': {
        const tipos = (Array.isArray(p.tipos) && p.tipos.length ? p.tipos : ['receber', 'pagar'])
          .filter((t: string) => t === 'receber' || t === 'pagar') as ('receber' | 'pagar')[];
        const listas = await Promise.all(tipos.map((t) => listarParcelas(cliente, t, p.de, p.ate, !!p.todos)));
        return json(listas.flat());
      }
      case 'conciliados': {
        const { data } = await db.from('conciliacao_log').select('fitid').eq('cliente', cliente).eq('status', 'ok').in('fitid', p.fitids ?? []);
        return json((data ?? []).map((r) => r.fitid));
      }
      case 'categorias':
        return json(await categorias(cliente, p.tipo ?? ''));
      case 'eventos': {
        const [r, g] = await Promise.all([listarEventos(cliente, 'receber', p.de, p.ate), listarEventos(cliente, 'pagar', p.de, p.ate)]);
        return json({ itens: [...r.itens, ...g.itens], chaves: { receber: r.chaves, pagar: g.chaves },
          porStatus: { receber: r.porStatus, pagar: g.porStatus }, amostra: { receber: r.amostra, pagar: g.amostra }, cortado: r.cortado || g.cortado });
      }
      case 'detalhes': {
        const out = [];
        for (const id of ((p.ids ?? []) as string[]).slice(0, 40)) {
          try { out.push(await detalheParcela(cliente, id)); } catch (e) { out.push({ id, erro: String((e as Error).message).slice(0, 200) }); }
        }
        return json(out);
      }
      case 'saldos':
        return json(await saldos(cliente));
      case 'pessoas':
        return json(await pessoas(cliente, p.perfil ?? '', p.busca ?? ''));
      case 'baixar': {
        const out = [];
        for (const b of (p.baixas ?? []) as Baixa[]) out.push(await baixar(cliente, b)); // sequencial: evita 429
        return json(out);
      }
      case 'lancar': {
        const out = [];
        for (const l of (p.lancamentos ?? []) as Lancamento[]) out.push(await lancar(cliente, l));
        return json(out);
      }
      case 'desfazer':
        return json(await desfazer(cliente, p.fitid));
      case 'criar-receber': {
        const out = [];
        for (const n of (p.contas ?? []) as NovaReceber[]) out.push(await criarReceber(cliente, n)); // sequencial: evita 429
        return json(out);
      }
      case 'editar-receber':
        return json(await editarReceber(cliente, p));
      case 'campos-receber':
        return json(await camposReceber(cliente, p.parcela_id));
      case 'atualizar-provisao':
        return json(await atualizarProvisao(cliente, p));
      case 'documentos':
        return json(await documentos(cliente, (p.ids ?? []) as string[]));
      case 'observacoes':
        return json(await observacoes(cliente, (p.ids ?? []) as string[]));
      case 'referencias':
        return json(await referencias(cliente, (p.ids ?? []) as string[]));
      case 'previsao': {
        const out = [];
        for (const x of (p.itens ?? []) as { parcela_id: string; data: string }[]) {
          try { out.push(await alterarPrevisao(cliente, x.parcela_id, x.data)); }
          catch (e) { out.push({ parcela_id: x.parcela_id, status: 'erro', erro: String((e as Error).message ?? e) }); }
        }
        return json(out);
      }
      case 'historico': {
        const { data, error } = await db.from('conciliacao_log')
          .select('fitid, registro, tipo, data, valor, historico, status, erro, ajuste, anexo, created_at, desfeito_em')
          .eq('cliente', cliente).order('created_at', { ascending: false }).limit(Math.min(Number(p.limite) || 100, 500));
        if (error) throw error;
        return json(data ?? []);
      }
      case 'boleto-pdf':
        return json(await boletoPdf(cliente, p.parcela_id));
      default:
        return json({ erro: `Ação desconhecida: ${action}` }, 400);
    }
  } catch (e) {
    return json({ erro: String((e as Error).message ?? e) }, 500);
  }
});
