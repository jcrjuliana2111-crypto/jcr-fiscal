/*
 * JCR Entregas — telas que vieram do antigo Gestão Fiscal (gclik.html):
 * escritórios, cadastro de clientes, tarefas, serviço avulso, histórico, planilhas Excel e ficha de fechamento.
 *
 * Usa as mesmas tabelas de sempre (gclik_*): Maju, Financeiro, Societário e Comercial continuam lendo delas.
 * Carregado antes do script do entregas/index.html; S, sb, E, esc, modal… são usados só quando as funções rodam.
 */

// ════════════ ESCRITÓRIOS (filtro geral e cadastro) ════════════
const nomeEsc = id => (S.escritorios.find(e => e.id === id) || {}).nome || '';
// Sem filtro mostra tudo; com filtro, só os clientes do escritório. Item sem cliente aparece sempre.
function noEsc(clienteId) {
  if (!S.esc || !clienteId) return true;
  const c = S.cliPorId.get(clienteId);
  return !!c && c.escritorio_id === S.esc;
}
const clientesDoEsc = () => S.clientes.filter(c => noEsc(c.id));
const entregasDoEsc = () => S.esc ? S.entregas.filter(e => noEsc(e.cliente_id)) : S.entregas;
const tarefasDoEsc = () => S.tarefas.filter(t => noEsc(t.cliente_id));
function trocarEsc(id) {
  S.esc = id; S.sel.clear(); S.filtro.cli = ''; tarF.cli = '';
  try { sessionStorage.setItem('ent-escritorio', id); } catch (e) {}
  if (S.pagina === 'fechamento' && !temFechamento()) S.pagina = 'painel';
  render();
}
function seletorEsc() {
  return `<div style="padding:0 4px 12px"><select aria-label="Escritório" onchange="trocarEsc(this.value)">${opts(S.escritorios.map(e => [e.id, e.nome]), S.esc, 'Todos os escritórios')}</select></div>`;
}
function mEscritorios() {
  modal('Escritórios', `${S.escritorios.map(e => {
    const n = S.clientes.filter(c => c.escritorio_id === e.id).length;
    const t = S.tarefas.filter(x => tarefaAberta(x) && (S.cliPorId.get(x.cliente_id) || {}).escritorio_id === e.id).length;
    return `<div class="row-flex step"><span style="width:12px;height:12px;border-radius:4px;flex:none;background:${esc(e.cor || '#A37929')}"></span>
      <div><b>${esc(e.nome)}</b><div class="muted">${esc([e.cnpj, e.responsavel, `${n} cliente(s)`, `${t} tarefa(s) em aberto`].filter(Boolean).join(' · '))}</div></div>
      <button class="btn sec sm" style="margin-left:auto" onclick="mEscritorio('${e.id}')">Editar</button></div>`;
  }).join('') || '<div class="empty">Nenhum escritório cadastrado.</div>'}`,
    `<button class="btn sec" onclick="fechar()">Fechar</button><button class="btn" onclick="mEscritorio()">+ Novo escritório</button>`);
}
function mEscritorio(id) {
  const e = S.escritorios.find(x => x.id === id) || { cor: '#A37929' };
  modal(id ? 'Editar escritório' : 'Novo escritório', `
    <div class="f2"><div><label>Nome</label><input id="e-nome" value="${esc(e.nome || '')}"></div><div><label>CNPJ</label><input id="e-cnpj" maxlength="18" oninput="this.value=mascaraCNPJ(this.value)" value="${esc(e.cnpj || '')}"></div></div>
    <div class="f2"><div><label>Responsável</label><input id="e-resp" value="${esc(e.responsavel || '')}"></div><div><label>Cor</label><input type="color" id="e-cor" value="${esc(e.cor || '#A37929')}" style="height:38px;padding:4px"></div></div>
    <div><label>Observações</label><textarea id="e-obs">${esc(e.observacoes || '')}</textarea></div>`,
    `${id ? `<button class="btn danger" style="margin-right:auto" onclick="excluirEscritorio('${id}')">Excluir</button>` : ''}<button class="btn sec" onclick="mEscritorios()">Voltar</button><button class="btn" onclick="salvarEscritorio('${id || ''}')">Salvar</button>`);
}
async function salvarEscritorio(id) {
  const row = { nome: $('e-nome').value.trim(), cnpj: $('e-cnpj').value.trim(), responsavel: $('e-resp').value.trim(), cor: $('e-cor').value, observacoes: $('e-obs').value.trim() };
  if (!row.nome) return toast('Informe o nome do escritório.', true);
  const q = id ? sb.from('gclik_escritorios').update(row).eq('id', id) : sb.from('gclik_escritorios').insert({ ...row, user_id: S.user.id });
  const { data, error } = await q.select().single();
  chk(error);
  S.escritorios = S.escritorios.filter(e => e.id !== data.id).concat(data).sort((a, b) => a.nome.localeCompare(b.nome));
  toast('Escritório salvo.'); render(); mEscritorios();
}
async function excluirEscritorio(id) {
  const n = S.clientes.filter(c => c.escritorio_id === id).length;
  if (n) return toast(`Este escritório tem ${n} cliente(s). Mude o escritório deles antes de excluir.`, true);
  if (!confirm(`Excluir o escritório "${nomeEsc(id)}"?`)) return;
  chk((await sb.from('gclik_escritorios').delete().eq('id', id)).error);
  S.escritorios = S.escritorios.filter(e => e.id !== id);
  if (S.esc === id) trocarEsc('');
  render(); mEscritorios();
}

// ════════════ CADASTRO DE CLIENTE (gclik_clientes) ════════════
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const TIPOS_EMPRESA = ['Comércio', 'Serviços', 'Indústria', 'Transportadora', 'Importação/Exportação', 'Construção Civil', 'Rural/Agro'];
function mascaraCNPJ(v) {
  v = v.replace(/\D/g, '').slice(0, 14);
  return v.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}
// Lista de opções que nunca perde o valor já gravado, mesmo que ele não esteja na lista
const comAtual = (lista, v) => v && !lista.includes(v) ? [v, ...lista] : lista;
function mCadastro(id) {
  const c = S.cliPorId.get(id) || { status: 'Ativo', regime: 'Simples Nacional', escritorio_id: S.esc || '' };
  const campo = (k, rot, attrs = '') => `<div><label>${rot}</label><input id="k-${k}" value="${esc(c[k] ?? '')}" ${attrs}></div>`;
  modal(id ? 'Cadastro do cliente' : 'Novo cliente', `
    <div class="card" id="k-drop" ondragover="event.preventDefault()" ondrop="event.preventDefault();lerCartaoCNPJ(event.dataTransfer.files[0])" style="border-style:dashed">
      <label style="cursor:pointer;margin:0;color:var(--text)">📄 Preencher pelo cartão CNPJ (PDF): clique ou arraste aqui
        <input type="file" accept=".pdf,application/pdf" style="display:none" onchange="lerCartaoCNPJ(this.files[0]);this.value=''"></label>
      <div class="help" id="k-ia">A leitura preenche os campos abaixo. Confira antes de salvar.</div></div>
    <div class="f2">${campo('razao_social', 'Razão social *')}${campo('nome_fantasia', 'Nome fantasia')}</div>
    <div class="f3">${campo('cnpj', 'CNPJ', 'maxlength="18" oninput="this.value=mascaraCNPJ(this.value)"')}${campo('ie', 'Inscrição estadual')}
      <div><label>Escritório</label><select id="k-escritorio_id">${opts(S.escritorios.map(e => [e.id, e.nome]), c.escritorio_id, 'Sem escritório')}</select></div></div>
    <div class="f3"><div><label>Regime tributário</label><select id="k-regime">${opts(comAtual(REGIMES, c.regime), c.regime)}</select></div>
      <div><label>Tipo de empresa</label><select id="k-tipo_empresa">${opts(comAtual(TIPOS_EMPRESA, c.tipo_empresa), c.tipo_empresa, 'Não informado')}</select></div>
      <div><label>Situação</label><select id="k-status">${opts(['Ativo', 'Inativo'], c.status || 'Ativo')}</select></div></div>
    <div class="f3">${campo('responsavel', 'Responsável')}${campo('email', 'E-mail', 'type="email"')}${campo('telefone', 'Telefone')}</div>
    <div class="f3">${campo('cidade', 'Cidade')}<div><label>Estado</label><select id="k-estado">${opts(comAtual(UFS, c.estado), c.estado, 'Não informado')}</select></div><div></div></div>
    <div class="f3">${campo('honor_mensal', 'Honorário mensal (R$)', 'type="number" step="0.01" min="0"')}${campo('dia_vencimento', 'Dia de vencimento', 'type="number" min="1" max="31"')}<div></div></div>
    <div><label>Observações</label><textarea id="k-observacoes">${esc(c.observacoes || '')}</textarea></div>`,
    `${id ? `<button class="btn danger" style="margin-right:auto" onclick="excluirCadastro('${id}')">Excluir</button>` : ''}
     <button class="btn sec" onclick="${id ? `mCliente('${id}')` : 'fechar()'}">${id ? 'Voltar' : 'Cancelar'}</button><button class="btn" id="k-ok" onclick="salvarCadastro('${id || ''}')">Salvar</button>`, true);
}
async function salvarCadastro(id) {
  const row = {};
  ['razao_social', 'nome_fantasia', 'cnpj', 'ie', 'regime', 'tipo_empresa', 'status', 'responsavel', 'email', 'telefone', 'cidade', 'estado', 'observacoes'].forEach(k => row[k] = $('k-' + k).value.trim());
  row.escritorio_id = $('k-escritorio_id').value || null;
  row.honor_mensal = parseFloat($('k-honor_mensal').value) || 0;
  row.dia_vencimento = parseInt($('k-dia_vencimento').value, 10) || null;
  if (!row.razao_social) return toast('Informe a razão social.', true);
  const so = s => String(s || '').replace(/\D/g, '');
  const igual = so(row.cnpj) && S.clientes.find(c => c.id !== id && so(c.cnpj) === so(row.cnpj));
  if (igual && !confirm(`Já existe um cliente com este CNPJ: ${igual.razao_social}. Salvar mesmo assim?`)) return;
  $('k-ok').disabled = true;
  try {
    const q = id ? sb.from('gclik_clientes').update(row).eq('id', id) : sb.from('gclik_clientes').insert({ ...row, user_id: S.user.id });
    const { data, error } = await q.select().single();
    chk(error);
    S.clientes = S.clientes.filter(c => c.id !== data.id).concat(data).sort((a, b) => a.razao_social.localeCompare(b.razao_social));
    S.cliPorId.set(data.id, data);
    toast(id ? 'Cadastro salvo.' : 'Cliente cadastrado. Agora marque as obrigações dele.');
    render();
    mCliente(data.id);
  } finally { const b = $('k-ok'); if (b) b.disabled = false; }
}
async function excluirCadastro(id) {
  // Apagar o cliente apagaria junto as entregas e os processos dele no banco: nesses casos, só inativar.
  const usos = await Promise.all(['ent_entregas', 'ent_processos'].map(t => sb.from(t).select('id', { count: 'exact', head: true }).eq('cliente_id', id)));
  usos.forEach(u => chk(u.error));
  const [nEnt, nProc] = usos.map(u => u.count || 0);
  if (nEnt || nProc) return toast(`Este cliente tem ${nEnt} entrega(s) e ${nProc} processo(s), que seriam apagados junto. Mude a situação para Inativo.`, true);
  if (!confirm(`Excluir ${nomeCli(id)}? O cadastro, os responsáveis e as obrigações marcadas são apagados. Tarefas e honorários ficam, sem cliente ligado.`)) return;
  chk((await sb.from('gclik_clientes').delete().eq('id', id)).error);
  S.clientes = S.clientes.filter(c => c.id !== id); S.cliPorId.delete(id); S.entCli.delete(id);
  S.vinculos = S.vinculos.filter(v => v.cliente_id !== id);
  S.tarefas.forEach(t => { if (t.cliente_id === id) t.cliente_id = null; });
  S.antigas.forEach(o => { if (o.cliente_id === id) o.cliente_id = null; });
  toast('Cliente excluído.'); fechar(); render();
}
async function lerCartaoCNPJ(file) {
  if (!file) return;
  if (!/pdf$/i.test(file.type || file.name)) return toast('Envie o cartão CNPJ em PDF.', true);
  const aviso = $('k-ia');
  aviso.textContent = 'Lendo o cartão CNPJ…';
  try {
    const pdfBase64 = await new Promise((ok, ruim) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = ruim; r.readAsDataURL(file); });
    const { data, error } = await sb.functions.invoke('extrair-cnpj', { body: { pdfBase64 } });
    if (error) throw error;
    if (!data || !data.success) throw new Error((data && data.error) || 'não foi possível ler o arquivo');
    if (!$('k-razao_social')) return; // a janela foi fechada durante a leitura
    let n = 0;
    ['razao_social', 'nome_fantasia', 'cnpj', 'ie', 'email', 'telefone', 'cidade', 'estado'].forEach(k => {
      const v = data.dados[k];
      if (!v) return;
      $('k-' + k).value = k === 'cnpj' ? mascaraCNPJ(String(v)) : v; n++;
    });
    aviso.textContent = `✅ ${n} campo(s) preenchido(s). Confira e salve.`;
  } catch (e) {
    if ($('k-ia')) $('k-ia').textContent = 'Não consegui ler: ' + e.message + '. Preencha os campos à mão.';
  }
}

// ════════════ PLANILHAS EXCEL ════════════
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((ok, ruim) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = ok; s.onerror = () => { toast('Não foi possível carregar o leitor de Excel. Confira a internet.', true); ruim(new Error('xlsx')); };
    document.head.appendChild(s);
  });
}
async function lerPlanilha(file) {
  await carregarXLSX();
  const wb = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}
async function baixarPlanilha(nome, aba, linhas) {
  await carregarXLSX();
  const ws = XLSX.utils.aoa_to_sheet(linhas), wb = XLSX.utils.book_new();
  ws['!cols'] = linhas[0].map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(wb, ws, aba);
  XLSX.writeFile(wb, nome);
}
const COL_CLIENTES = ['razao_social', 'nome_fantasia', 'cnpj', 'ie', 'regime', 'tipo_empresa', 'estado', 'cidade', 'responsavel', 'email', 'telefone', 'status', 'observacoes', 'escritorio'];
function mExcelClientes() {
  modal('Clientes por Excel', `<div class="help">Baixe o modelo, preencha uma linha por cliente e importe. Clientes com CNPJ já cadastrado são pulados.</div>
    <div class="row-flex" style="flex-wrap:wrap"><button class="btn sec" onclick="modeloClientes()">⬇ Baixar modelo</button>
    <label class="btn" style="margin:0;cursor:pointer;color:#fff">📥 Importar planilha<input type="file" accept=".xlsx,.xls" style="display:none" onchange="importarClientes(this)"></label></div>`,
    `<button class="btn sec" onclick="fechar()">Fechar</button>`);
}
function modeloClientes() {
  return baixarPlanilha('modelo_clientes_JCR.xlsx', 'Clientes', [COL_CLIENTES,
    ['Empresa Exemplo Ltda', 'Exemplo', '12.345.678/0001-99', '123.456.789', 'Simples Nacional', 'Comércio', 'SC', 'Florianópolis', 'João Silva', 'joao@empresa.com', '(48) 99999-9999', 'Ativo', 'Cliente modelo', (S.escritorios[0] || {}).nome || '']]);
}
async function importarClientes(input) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  const linhas = await lerPlanilha(file);
  if (!linhas.length) return toast('Planilha vazia.', true);
  const sem = linhas.filter(r => !String(r.razao_social || '').trim()).length;
  if (sem) return toast(`${sem} linha(s) sem razão social. Corrija e importe de novo.`, true);
  const so = s => String(s || '').replace(/\D/g, '');
  const ja = new Set(S.clientes.map(c => so(c.cnpj)).filter(Boolean));
  let pulados = 0;
  const rows = [];
  for (const r of linhas) {
    const doc = so(r.cnpj);
    if (doc && ja.has(doc)) { pulados++; continue; }
    if (doc) ja.add(doc);
    const row = { user_id: S.user.id };
    COL_CLIENTES.filter(k => k !== 'escritorio').forEach(k => row[k] = String(r[k] ?? '').trim());
    row.regime = row.regime || 'Simples Nacional'; row.status = row.status || 'Ativo';
    const nome = semAcento(String(r.escritorio || '').trim());
    row.escritorio_id = (S.escritorios.find(e => semAcento(e.nome) === nome) || {}).id || S.esc || null;
    rows.push(row);
  }
  if (!rows.length) return toast(`Nada a importar: ${pulados} cliente(s) já cadastrado(s).`);
  if (!confirm(`Cadastrar ${rows.length} cliente(s)?${pulados ? ` ${pulados} já cadastrado(s) serão pulados.` : ''}`)) return;
  const { data, error } = await sb.from('gclik_clientes').insert(rows).select();
  chk(error);
  S.clientes = S.clientes.concat(data).sort((a, b) => a.razao_social.localeCompare(b.razao_social));
  data.forEach(c => S.cliPorId.set(c.id, c));
  toast(`${data.length} cliente(s) importado(s).`); fechar(); render();
}
// Mesmo formato da planilha de "templates" do Gestão Fiscal, agora virando obrigação do Entregas.
const COL_OBRIGACOES = ['nome', 'esfera', 'regime', 'tipo_empresa', 'estado', 'recorrencia', 'dia_vencimento', 'mes_vencimento', 'observacoes'];
function mExcelObrigacoes() {
  modal('Obrigações por Excel', `<div class="help">Aceita também a planilha antiga de templates. Nomes já cadastrados são pulados. Depois de importar, confira o departamento, o prazo e a meta de cada uma.</div>
    <div class="row-flex" style="flex-wrap:wrap"><button class="btn sec" onclick="modeloObrigacoes()">⬇ Baixar modelo</button>
    <label class="btn" style="margin:0;cursor:pointer;color:#fff">📥 Importar planilha<input type="file" accept=".xlsx,.xls" style="display:none" onchange="importarObrigacoes(this)"></label></div>`,
    `<button class="btn sec" onclick="fechar()">Fechar</button>`);
}
function modeloObrigacoes() {
  return baixarPlanilha('modelo_obrigacoes_JCR.xlsx', 'Obrigações', [COL_OBRIGACOES,
    ['DIME', 'Estadual', 'Todos', 'Comércio', 'SC', 'mensal', 10, '', 'Declaração ICMS SC'],
    ['ISS Fixo', 'Municipal', 'Simples Nacional', 'Serviços', 'Todos', 'mensal', 10, '', 'ISS fixo mensal']]);
}
function linhaParaObrigacao(r) {
  const t = k => String(r[k] ?? '').trim();
  const esfera = t('esfera') || 'Federal', pessoal = ['Trabalhista', 'Previdenciário'].includes(esfera);
  const rec = semAcento(t('recorrencia')) || 'mensal', regime = t('regime');
  const extra = [['Tipo de empresa', t('tipo_empresa')], ['Estado', t('estado')]].filter(([, v]) => v && v !== 'Todos').map(([k, v]) => `${k}: ${v}`);
  return {
    nome: t('nome'), esfera: pessoal ? 'Federal' : ['Federal', 'Estadual', 'Municipal', 'Interna'].includes(esfera) ? esfera : 'Federal',
    departamento: pessoal ? 'Pessoal' : 'Fiscal', recorrencia: ['mensal', 'bimestral', 'trimestral', 'semestral', 'anual'].includes(rec) ? rec : 'mensal',
    dia_vencimento: parseInt(r.dia_vencimento, 10) || 0, tipo_dia: 'corridos', ajuste: 'antecipa', competencia_meses: 1,
    mes_vencimento: rec === 'anual' ? (parseInt(r.mes_vencimento, 10) || null) : null, meta_dias: 2,
    regimes: !regime || regime === 'Todos' ? [] : [regime], observacoes: [t('observacoes'), ...extra].filter(Boolean).join(' · ') || null,
  };
}
async function importarObrigacoes(input) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  const ja = new Set(S.obrigacoes.map(o => semAcento(o.nome)));
  const linhas = (await lerPlanilha(file)).map(linhaParaObrigacao).filter(o => o.nome);
  const rows = linhas.filter(o => !ja.has(semAcento(o.nome)));
  if (!rows.length) return toast('Nada a importar: planilha vazia ou obrigações já cadastradas.', true);
  if (!confirm(`Cadastrar ${rows.length} obrigação(ões)?`)) return;
  const { data, error } = await sb.from('ent_obrigacoes').insert(rows).select();
  chk(error);
  S.obrigacoes = S.obrigacoes.concat(data).sort((a, b) => a.departamento.localeCompare(b.departamento) || a.nome.localeCompare(b.nome));
  data.forEach(o => S.obPorId.set(o.id, o));
  toast(`${data.length} obrigação(ões) importada(s).`); fechar(); vObrigacoes();
}

// ════════════ TAREFAS (gclik_tarefas) ════════════
const TAR_STATUS = { 'Pendente': 'var(--warn)', 'Em andamento': 'var(--accent)', 'Concluída': 'var(--ok)', 'Cancelada': 'var(--text3)' };
const TAR_PRIO = { 'Alta': 'var(--danger)', 'Média': 'var(--warn)', 'Baixa': 'var(--text3)' };
let tarF = { busca: '', status: 'abertas', prio: '', cli: '', dia: '' };
const tarefaAberta = t => !['Concluída', 'concluida', 'feito', 'Cancelada'].includes(t.status || 'Pendente');
const tarefaVencida = t => tarefaAberta(t) && !!t.prazo && t.prazo < hojeISO();
const ordemTarefa = (a, b) => (a.prazo || '9').localeCompare(b.prazo || '9') || a.titulo.localeCompare(b.titulo);
function tarefasUrgentes(n) {
  const p = t => ({ 'Alta': 0, 'Média': 1 }[t.prioridade] ?? 2);
  return tarefasDoEsc().filter(tarefaAberta).sort((a, b) => p(a) - p(b) || ordemTarefa(a, b)).slice(0, n);
}
function selo(nome, cor) { return `<span class="badge" style="--c:${cor || 'var(--text3)'}">${esc(nome)}</span>`; }
function irTarefas(f) { tarF = { busca: '', status: 'abertas', prio: '', cli: '', dia: '', ...f }; ir('tarefas'); }
function vTarefas() {
  $('view').innerHTML = `<div class="head"><div><h1>Tarefas</h1><p>O que a equipe precisa fazer além das entregas do mês.</p></div>
    <div class="acts"><button class="btn sec" onclick="mAvulso()">💼 Serviço avulso</button><button class="btn" onclick="mTarefa()">+ Nova tarefa</button></div></div>
    <div class="filters"><input class="grow" type="search" placeholder="Buscar tarefa…" value="${esc(tarF.busca)}" oninput="tarF.busca=this.value;vTarefasTabela()">
      <select onchange="tarF.status=this.value;vTarefasTabela()">${opts([['abertas', 'Em aberto'], ['vencidas', 'Vencidas'], ...Object.keys(TAR_STATUS)], tarF.status, 'Todas as situações')}</select>
      <select onchange="tarF.prio=this.value;vTarefasTabela()">${opts(Object.keys(TAR_PRIO), tarF.prio, 'Toda prioridade')}</select>
      <select onchange="tarF.cli=this.value;vTarefasTabela()">${opts(clientesDoEsc().map(c => [c.id, c.nome_fantasia || c.razao_social]), tarF.cli, 'Todos os clientes')}</select></div>
    <div id="tabela"></div>`;
  vTarefasTabela();
}
function vTarefasTabela() {
  const b = semAcento(tarF.busca);
  const lista = tarefasDoEsc().filter(t => (!tarF.status || (tarF.status === 'abertas' ? tarefaAberta(t) : tarF.status === 'vencidas' ? tarefaVencida(t) : (t.status || 'Pendente') === tarF.status))
    && (!tarF.prio || t.prioridade === tarF.prio) && (!tarF.cli || t.cliente_id === tarF.cli) && (!tarF.dia || t.prazo === tarF.dia)
    && (!b || semAcento(`${t.titulo} ${t.descricao || ''} ${t.responsavel || ''}`).includes(b))).sort(ordemTarefa);
  $('tabela').innerHTML = `<div class="muted" style="margin-bottom:6px">${lista.length} tarefa(s)</div><div class="tbl"><table><thead><tr><th>Tarefa</th><th>Cliente</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th>Situação</th><th></th></tr></thead><tbody>
    ${lista.map(t => `<tr style="cursor:pointer" onclick="mTarefa('${t.id}')">
      <td><b>${esc(t.titulo)}</b>${t.descricao ? `<div class="muted">${esc(t.descricao.slice(0, 90))}${t.descricao.length > 90 ? '…' : ''}</div>` : ''}</td>
      <td>${esc(t.cliente_id ? nomeCli(t.cliente_id) : '—')}</td><td>${esc(t.responsavel || '—')}</td>
      <td class="nowrap" style="${tarefaVencida(t) ? 'color:var(--danger);font-weight:700' : ''}">${E.fmtData(t.prazo)}</td>
      <td>${selo(t.prioridade || 'Média', TAR_PRIO[t.prioridade || 'Média'])}</td><td>${selo(t.status || 'Pendente', TAR_STATUS[t.status || 'Pendente'])}</td>
      <td class="nowrap">${tarefaAberta(t) ? `<button class="btn ok sm" onclick="event.stopPropagation();concluirTarefa('${t.id}')">Concluir</button>` : ''}</td></tr>`).join('')}
    </tbody></table>${lista.length ? '' : '<div class="empty">Nenhuma tarefa com esses filtros.</div>'}</div>`;
}
function mTarefa(id, inicial) {
  const t = S.tarefas.find(x => x.id === id) || { prioridade: 'Média', status: 'Pendente', ...inicial };
  modal(id ? 'Editar tarefa' : 'Nova tarefa', `
    <div><label>Tarefa</label><input id="t-titulo" value="${esc(t.titulo || '')}"></div>
    <div><label>Descrição</label><textarea id="t-desc">${esc(t.descricao || '')}</textarea></div>
    <div class="f2"><div><label>Cliente</label><select id="t-cli">${opts(S.clientes.filter(c => noEsc(c.id) || c.id === t.cliente_id).map(c => [c.id, c.nome_fantasia || c.razao_social]), t.cliente_id, 'Sem cliente')}</select></div>
      <div><label>Responsável</label><input id="t-resp" list="dl-resp" value="${esc(t.responsavel || '')}">${datalistResp()}</div></div>
    <div class="f3"><div><label>Prazo</label><input type="date" id="t-prazo" value="${esc(t.prazo || '')}"></div>
      <div><label>Prioridade</label><select id="t-prio">${opts(Object.keys(TAR_PRIO), t.prioridade || 'Média')}</select></div>
      <div><label>Situação</label><select id="t-status">${opts(comAtual(Object.keys(TAR_STATUS), t.status), t.status || 'Pendente')}</select></div></div>`,
    `${id ? `<button class="btn danger" style="margin-right:auto" onclick="excluirTarefa('${id}')">Excluir</button>` : ''}<button class="btn sec" onclick="fechar()">Cancelar</button><button class="btn" id="t-ok" onclick="salvarTarefa('${id || ''}')">Salvar</button>`);
}
async function salvarTarefa(id) {
  const row = { titulo: $('t-titulo').value.trim(), descricao: $('t-desc').value.trim(), cliente_id: $('t-cli').value || null, responsavel: $('t-resp').value.trim(),
    prazo: $('t-prazo').value || null, prioridade: $('t-prio').value, status: $('t-status').value };
  if (!row.titulo) return toast('Informe a tarefa.', true);
  $('t-ok').disabled = true;
  try {
    const q = id ? sb.from('gclik_tarefas').update(row).eq('id', id) : sb.from('gclik_tarefas').insert({ ...row, user_id: S.user.id });
    const { data, error } = await q.select().single();
    chk(error);
    S.tarefas = S.tarefas.filter(t => t.id !== data.id).concat(data);
    toast('Tarefa salva.'); fechar(); render();
  } finally { const b = $('t-ok'); if (b) b.disabled = false; }
}
async function concluirTarefa(id) {
  chk((await sb.from('gclik_tarefas').update({ status: 'Concluída' }).eq('id', id)).error);
  S.tarefas.find(t => t.id === id).status = 'Concluída';
  toast('Tarefa concluída.'); render();
}
async function excluirTarefa(id) {
  if (!confirm('Excluir esta tarefa?')) return;
  chk((await sb.from('gclik_tarefas').delete().eq('id', id)).error);
  S.tarefas = S.tarefas.filter(t => t.id !== id);
  fechar(); render();
}

// ── serviço avulso: cria a tarefa e o honorário juntos ──
const AVULSOS = {
  declaracao_mei: ['Declaração MEI Anual', 160], irpf: ['Declaração IRPF', 160], abertura: ['Abertura de Empresa'], encerramento: ['Encerramento de Empresa'],
  consultoria: ['Consultoria Tributária'], certidao: ['Certidão/Regularização Fiscal'], parcelamento: ['Parcelamento de Débitos'], outro: ['Outro'],
};
function mAvulso() {
  modal('Serviço avulso', `<div class="help">Cria de uma vez a <b>tarefa</b> e o <b>lançamento de honorário</b>, que aparece no Financeiro.</div>
    <div class="f2"><div><label>Cliente *</label><select id="v-cli" onchange="avulsoSugere()">${opts(clientesDoEsc().map(c => [c.id, c.nome_fantasia || c.razao_social]), '', 'Selecione…')}</select></div>
      <div><label>Tipo de serviço</label><select id="v-tipo" onchange="avulsoSugere()">${opts(Object.entries(AVULSOS).map(([k, v]) => [k, v[0]]), 'declaracao_mei')}</select></div></div>
    <div><label>Título *</label><input id="v-titulo"></div>
    <div class="f3"><div><label>Prazo da tarefa</label><input type="date" id="v-prazo"></div><div><label>Prioridade</label><select id="v-prio">${opts(Object.keys(TAR_PRIO), 'Média')}</select></div>
      <div><label>Responsável</label><input id="v-resp" list="dl-resp">${datalistResp()}</div></div>
    <div class="f2"><div><label>Valor (R$) *</label><input type="number" step="0.01" min="0" id="v-valor"></div><div><label>Vencimento do pagamento</label><input type="date" id="v-venc"></div></div>
    <div class="f2"><div><label>Forma de pagamento</label><select id="v-forma">${opts(['PIX', 'Transferência', 'Dinheiro', 'Boleto', 'Cartão'], 'PIX')}</select></div>
      <div><label>Pagamento</label><select id="v-pg">${opts(['Pendente', 'Pago', 'Parcial'], 'Pendente')}</select></div></div>
    <div><label>Observações</label><textarea id="v-obs"></textarea></div>`,
    `<button class="btn sec" onclick="fechar()">Cancelar</button><button class="btn" id="v-ok" onclick="salvarAvulso()">Criar tarefa e honorário</button>`);
  avulsoSugere();
}
function avulsoSugere() {
  const tipo = $('v-tipo').value, [titulo, valor] = AVULSOS[tipo], cli = $('v-cli').value;
  if (tipo !== 'outro') $('v-titulo').value = titulo + (cli ? ` — ${nomeCli(cli)}` : '');
  if (valor) $('v-valor').value = valor;
}
async function salvarAvulso() {
  const cli = S.cliPorId.get($('v-cli').value), titulo = $('v-titulo').value.trim(), valor = parseFloat($('v-valor').value), obs = $('v-obs').value.trim();
  if (!cli) return toast('Selecione o cliente.', true);
  if (!titulo || !valor) return toast('Informe o título e o valor.', true);
  $('v-ok').disabled = true;
  try {
    const { data: hon, error: e1 } = await sb.from('gclik_honorarios').insert({ user_id: S.user.id, tipo: $('v-tipo').value, servico: titulo, competencia: hojeISO().slice(0, 7), valor,
      vencimento: $('v-venc').value || null, status: $('v-pg').value, forma: $('v-forma').value, obs, cliente_id: cli.id, escritorio_id: cli.escritorio_id || null, nome_cliente: cli.razao_social }).select().single();
    chk(e1);
    const { data, error } = await sb.from('gclik_tarefas').insert({ user_id: S.user.id, titulo, descricao: obs || `Serviço avulso: ${titulo}`, cliente_id: cli.id, prazo: $('v-prazo').value || null,
      prioridade: $('v-prio').value, status: 'Pendente', responsavel: $('v-resp').value.trim() }).select().single();
    if (error) { // não deixa o honorário sozinho se a tarefa falhar
      await sb.from('gclik_honorarios').delete().eq('id', hon.id);
      chk(error);
    }
    S.tarefas.push(data);
    toast('Tarefa e honorário criados.'); fechar(); render();
  } finally { const b = $('v-ok'); if (b) b.disabled = false; }
}

// ════════════ HISTÓRICO (gclik_obrigacoes do antigo Gestão Fiscal) ════════════
const antigaAberta = o => !['Entregue', 'Pago', 'Cancelada'].includes(o.status);
let histF = { busca: '', sit: '' };
function vHistorico() {
  $('view').innerHTML = `<div class="head"><div><h1>Histórico do Gestão Fiscal</h1><p>Obrigações cadastradas no sistema antigo. As novas são geradas em Entregas.</p></div>
    <div class="acts"><button class="btn sec" onclick="ir('entregas')">‹ Voltar para Entregas</button></div></div>
    <div class="filters"><input class="grow" type="search" placeholder="Buscar obrigação ou cliente…" value="${esc(histF.busca)}" oninput="histF.busca=this.value;vHistoricoTabela()">
      <select onchange="histF.sit=this.value;vHistoricoTabela()">${opts([['abertas', 'Em aberto'], ['feitas', 'Concluídas']], histF.sit, 'Todas')}</select></div><div id="tabela"></div>`;
  vHistoricoTabela();
}
function vHistoricoTabela() {
  const b = semAcento(histF.busca);
  const lista = S.antigas.filter(o => noEsc(o.cliente_id) && (!histF.sit || (histF.sit === 'abertas') === antigaAberta(o)) && (!b || semAcento(`${o.titulo} ${nomeCli(o.cliente_id)}`).includes(b)));
  $('tabela').innerHTML = `<div class="muted" style="margin-bottom:6px">${lista.length} obrigação(ões)</div><div class="tbl"><table><thead><tr><th>Obrigação</th><th>Cliente</th><th>Comp.</th><th>Vencimento</th><th>Recorrência</th><th>Situação</th><th></th></tr></thead><tbody>
    ${lista.map(o => `<tr><td><b>${esc(o.titulo)}</b><div class="muted">${esc([o.tipo, o.observacoes].filter(Boolean).join(' · '))}</div></td><td>${esc(nomeCli(o.cliente_id))}</td><td class="nowrap">${E.fmtComp(o.competencia) || '—'}</td>
      <td class="nowrap">${E.fmtData(o.vencimento)}</td><td>${esc(o.recorrencia || '—')}</td><td>${selo(o.status || 'Pendente', antigaAberta(o) ? 'var(--warn)' : 'var(--ok)')}</td>
      <td class="nowrap">${antigaAberta(o) ? `<button class="btn ok sm" onclick="mudarAntiga('${o.id}','Entregue')">Concluir</button>` : `<button class="btn sec sm" onclick="mudarAntiga('${o.id}','Pendente')">Reabrir</button>`}</td></tr>`).join('')}
    </tbody></table>${lista.length ? '' : '<div class="empty">Nada aqui.</div>'}</div>`;
}
async function mudarAntiga(id, status) {
  chk((await sb.from('gclik_obrigacoes').update({ status }).eq('id', id)).error);
  const o = S.antigas.find(x => x.id === id);
  o.status = status;
  // Como no sistema antigo: concluir a obrigação conclui a tarefa gerada junto (mesmo cliente, prazo e nome)
  const t = status === 'Entregue' && S.tarefas.find(x => tarefaAberta(x) && o.cliente_id && x.cliente_id === o.cliente_id && x.prazo === o.vencimento && x.titulo.startsWith(o.titulo));
  if (t) { chk((await sb.from('gclik_tarefas').update({ status: 'Concluída' }).eq('id', t.id)).error); t.status = 'Concluída'; }
  toast(t ? 'Obrigação e tarefa concluídas.' : 'Atualizado.');
  menu(); vHistoricoTabela();
}

// ════════════ FECHAMENTO (ficha da Lewis) ════════════
// Como antes, a ficha não é gravada no banco: preencha e imprima/salve em PDF. Trocar de tela não apaga o que foi digitado.
const temFechamento = () => !S.esc || /lewis/i.test(nomeEsc(S.esc));
let fichaEl = null, ffZona = null;
async function vFechamento() {
  $('view').innerHTML = `<div class="head"><div><h1>Fechamento fiscal</h1><p>Ficha de padronização da Lewis Contábil. Preencha e salve em PDF: a ficha não fica gravada no sistema.</p></div>
    <div class="acts"><button class="btn sec" onclick="ffLimpar()">Limpar</button><button class="btn" onclick="window.print()">🖨️ Imprimir / PDF</button></div></div><div id="ficha"><div class="empty">Carregando…</div></div>`;
  if (!fichaEl) {
    const r = await fetch('fechamento-ficha.html');
    if (!r.ok) { if ($('ficha')) $('ficha').innerHTML = '<div class="card empty">Não foi possível abrir a ficha. Recarregue a página.</div>'; return; }
    fichaEl = document.createElement('div');
    fichaEl.innerHTML = await r.text();
  }
  if (S.pagina === 'fechamento') { $('ficha').replaceChildren(fichaEl); ffUpdateProgress(); }
}
function ffUpdateProgress() {
  const caixas = [...fichaEl.querySelectorAll('.ff-chk-box')], n = caixas.filter(b => b.checked).length, pct = Math.round(n / caixas.length * 100);
  fichaEl.querySelector('#ff-prog-fill').style.width = pct + '%';
  fichaEl.querySelector('#ff-prog-label').textContent = `Progresso do checklist: ${n} de ${caixas.length} itens (${pct}% concluído)`;
}
function ffUpdateComp(inp) { $('ff-comp-disp').textContent = 'Competência: ' + (inp.value ? E.fmtComp(inp.value) : '—'); }
function ffUpdateAvatar(inp) {
  const p = inp.value.trim().split(/\s+/).filter(Boolean);
  inp.closest('.ff-resp-card').querySelector('.ff-avatar').textContent = (p.length > 1 ? p[0][0] + p[p.length - 1][0] : (p[0] || '?').slice(0, 2)).toUpperCase();
}
function ffAddResp() {
  const novo = fichaEl.querySelector('.ff-resp-card').cloneNode(true);
  novo.querySelectorAll('input').forEach(i => i.value = '');
  novo.querySelector('.ff-avatar').textContent = '?'; novo.querySelector('.ff-avatar').removeAttribute('id');
  novo.querySelector('.ff-resp-name').textContent = 'Responsável ' + (fichaEl.querySelectorAll('.ff-resp-card').length + 1);
  $('ff-resps').appendChild(novo);
}
function ffAddPrintSlot() {
  const d = document.createElement('div');
  d.className = 'ff-print-zone'; d.onclick = () => ffAddPrint(d);
  d.innerHTML = `<div class="ff-print-text">Etapa ${fichaEl.querySelectorAll('.ff-print-zone').length + 1} — clique para adicionar</div><div class="ff-print-hint">JPG, PNG até 5MB</div>`;
  $('ff-prints-grid').appendChild(d);
}
function ffAddPrint(el) { ffZona = el; $('ff-file-input').click(); }
function ffHandleFile(ev) {
  const f = ev.target.files[0], zona = ffZona;
  ev.target.value = '';
  if (!f || !zona) return;
  const r = new FileReader();
  r.onload = () => { zona.classList.add('ff-has-img'); zona.innerHTML = `<img src="${r.result}" alt="" style="width:100%;border-radius:4px;display:block"><div class="ff-print-hint">${esc(f.name)}</div>`; };
  r.readAsDataURL(f);
}
function ffLimpar() {
  if (!confirm('Limpar todos os campos da ficha?')) return;
  fichaEl = null; vFechamento();
}

// ════════════ PRAZOS DAS OUTRAS ÁREAS (calendário único do Painel) ════════════
// Só leitura: cada item abre a ferramenta de origem, onde ele é baixado ou editado.
const FONTES = {
  entrega:   { nome: 'Entregas', um: 'entrega', cor: 'var(--accent)' },
  tarefa:    { nome: 'Tarefas', um: 'tarefa', cor: 'var(--accent2)' },
  processo:  { nome: 'Processos', um: 'processo', cor: '#8B6FC9' },
  notificacao: { nome: 'Notificações fiscais', um: 'notificação', cor: '#D9534F' },
  pagar:     { nome: 'Contas a pagar', um: 'a pagar', cor: '#C9772B' },
  receber:   { nome: 'Honorários e a receber', um: 'a receber', cor: '#2E9E68' },
  societario:{ nome: 'Societário e certificados', um: 'societário', cor: '#2F8F9D' },
  crm:       { nome: 'CRM', um: 'CRM', cor: '#C2548F' },
};
let calOcultas = new Set();
try { calOcultas = new Set(JSON.parse(localStorage.getItem('ent-cal-ocultas') || '[]')); } catch (e) {}
function alternarFonte(k) {
  calOcultas.has(k) ? calOcultas.delete(k) : calOcultas.add(k);
  try { localStorage.setItem('ent-cal-ocultas', JSON.stringify([...calOcultas])); } catch (e) {}
  vCalendario();
}
async function lerNotificacoes() {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch('https://qftusjwnlyjokilcjuzb.supabase.co/functions/v1/smart-handler', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-action': 'get', Authorization: 'Bearer ' + session.access_token }, body: '{}' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// Itens: { fonte, data, titulo, sub, href, cliente_id?, escritorio_id?, jcr? }
async function carregarPrazos() {
  const q = (tab, f = x => x) => tudo(() => f(sb.from(tab).select('*')).order('id'));
  const planos = [
    ['Contas a pagar e a receber', async () => (await q('fin_lancamentos', x => x.eq('status', 'aberto'))).map(l => ({ fonte: l.tipo === 'receber' ? 'receber' : 'pagar', data: l.vencimento, titulo: l.descricao || l.fornecedor || 'Conta', sub: [l.fornecedor, brl(l.valor)].filter(Boolean).join(' · '), href: '../financeiro/', jcr: true }))],
    ['Honorários', async () => (await q('gclik_honorarios')).filter(h => !['Pago', 'Recebido', 'Cancelado'].includes(h.status)).map(h => ({ fonte: 'receber', data: h.vencimento, titulo: h.nome_cliente || nomeCli(h.cliente_id), sub: [h.servico, brl(h.valor)].filter(Boolean).join(' · '), href: '../financeiro/', escritorio_id: h.escritorio_id }))],
    ['Notificações fiscais', async () => (await lerNotificacoes()).filter(n => n.status !== 'Concluído').map(n => ({ fonte: 'notificacao', data: n.prazo_prorrogado || n.prazo, titulo: n.empresa || n.numero || 'Notificação', sub: [n.orgao, n.tipo, n.responsavel].filter(Boolean).join(' · '), href: '../notificacoes/', jcr: true }))],
    ['Vencimentos do Societário', async () => (await q('soc_vencimentos')).map(v => ({ fonte: 'societario', data: v.vencimento, titulo: v.descricao || v.tipo, sub: v.empresa || nomeCli(v.cliente_id), href: '../societario/vencimentos.html', cliente_id: v.cliente_id }))],
    ['Exigências do Societário', async () => (await q('soc_processos', x => x.eq('status', 'exigencia'))).filter(p => p.exigencia_em).map(p => ({ fonte: 'societario', data: E.addDias(p.exigencia_em, 30), titulo: 'Cumprir exigência', sub: p.empresa, href: '../societario/', cliente_id: p.cliente_id }))],
    ['Tarefas do CRM', async () => (await q('crm_tarefas')).map(r => r.dados).filter(t => !t.feita).map(t => ({ fonte: 'crm', data: t.vencimento, titulo: t.titulo || 'Tarefa', sub: 'Tarefa do CRM', href: '../crm/#tarefas', jcr: true }))],
    ['Vencimentos do CRM', async () => (await q('crm_vencimentos')).map(r => r.dados).filter(v => (v.status || 'pendente') === 'pendente').map(v => ({ fonte: 'crm', data: v.data, titulo: v.descricao || 'Vencimento', sub: 'Vencimento do CRM', href: '../crm/#vencimentos', jcr: true }))],
  ];
  const res = await Promise.allSettled(planos.map(([, f]) => f()));
  S.prazos = res.flatMap(r => r.status === 'fulfilled' ? r.value : []).filter(p => p.data).map(p => ({ ...p, data: String(p.data).slice(0, 10) }));
  S.prazosFalha = planos.filter((_, i) => res[i].status === 'rejected').map(([n]) => n);
  res.forEach((r, i) => { if (r.status === 'rejected') console.warn('Calendário:', planos[i][0], r.reason); });
  S.prazosProntos = true;
  if (S.pagina === 'painel') vCalendario();
}
function prazosVisiveis() {
  const jcr = !S.esc || /jcr/i.test(nomeEsc(S.esc));
  return S.prazos.filter(p => p.jcr ? jcr : p.escritorio_id ? !S.esc || p.escritorio_id === S.esc : noEsc(p.cliente_id));
}
// Tudo o que vai para o calendário, no mesmo formato. "aberto" = ainda precisa de ação.
function itensCalendario() {
  const hoje = hojeISO();
  return [
    ...entregasDoEsc().map(e => ({ fonte: 'entrega', data: e.vencimento, aberto: e.status === 'pendente', titulo: e.nome, sub: [nomeCli(e.cliente_id), e.responsavel].filter(Boolean).join(' · '), abrir: `mEntregar('${e.id}')`, selo: badge(E.situacao(e, hoje)) })),
    ...tarefasDoEsc().filter(t => t.prazo && t.status !== 'Cancelada').map(t => ({ fonte: 'tarefa', data: t.prazo, aberto: tarefaAberta(t), titulo: t.titulo, sub: [t.cliente_id ? nomeCli(t.cliente_id) : '', t.responsavel].filter(Boolean).join(' · '), abrir: `mTarefa('${t.id}')` })),
    ...S.processos.filter(p => p.status === 'andamento' && noEsc(p.cliente_id)).flatMap(p => (p.passos || []).filter(s => s.prazo).map(s => ({ fonte: 'processo', data: s.prazo, aberto: !s.feito, titulo: s.titulo, sub: p.nome, abrir: `mProcesso('${p.id}')` }))),
    ...prazosVisiveis().map(p => ({ ...p, aberto: true })),
  ];
}
function itemDia(i, hoje, comData) {
  const f = FONTES[i.fonte];
  const s = i.selo || (!i.aberto ? selo('Feito', 'var(--ok)') : i.data < hoje ? selo('Atrasado', 'var(--danger)') : selo(f.um, f.cor));
  const dentro = `<span class="dia-cor" style="background:${f.cor}" title="${esc(f.nome)}"></span><div style="flex:1;min-width:0"><b>${esc(i.titulo)}</b><div class="muted">${esc([comData ? E.fmtData(i.data) : '', i.sub].filter(Boolean).join(' · '))}</div></div>${s}`;
  return i.href ? `<a class="dia-item" href="${esc(i.href)}">${dentro}</a>` : `<div class="dia-item" onclick="${esc(i.abrir)}">${dentro}</div>`;
}
