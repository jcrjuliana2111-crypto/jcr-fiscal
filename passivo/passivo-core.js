/*
 * Gestão de passivo tributário: triagem, diagnóstico, estratégias e proposta.
 * Funções puras (sem tela), testadas em tests/passivo.test.js.
 *
 * Fontes conferidas em 01/12/2026 (gov.br):
 *  - Revisão da CAPAG: PGFN, pelo Regularize, em até 30 dias da ciência; Portaria PGFN 6.757/2022,
 *    arts. 30 a 33 (laudo técnico, BP, DRE e DFC dos 2 últimos exercícios e do corrente, bens, credores,
 *    extratos, operações de crédito). https://www.gov.br/pt-br/servicos/pedir-revisao-de-capacidade-pagamento
 *  - Classes A/B: negociação praticamente sem desconto; C/D: desconto e/ou prazo maior (não automático).
 *  - Encaminhamento à PGFN: Decreto-Lei 147/1967, art. 22 (90 dias após findo o processo administrativo;
 *    sanção só administrativa, para o servidor).
 *  - Triagem: modelo da análise preliminar da Save (passivo abaixo de R$ 100 mil = sem viabilidade).
 * Prescrição e decadência NUNCA são decididas aqui: o sistema só marca "para análise jurídica".
 */
(function (root) {
  const ORGAOS = {
    RFB: { nome: 'Receita Federal', esfera: 'federal' },
    PGFN: { nome: 'PGFN (dívida ativa da União)', esfera: 'federal' },
    SEFAZ: { nome: 'SEFAZ (não inscrito)', esfera: 'estadual' },
    PGE: { nome: 'PGE (dívida ativa estadual)', esfera: 'estadual' },
    MUN: { nome: 'Município', esfera: 'municipal' },
    FGTS: { nome: 'FGTS', esfera: 'federal' },
  };
  const SITUACOES = {
    devedor: 'Em aberto (sem parcelamento)',
    inscrito: 'Inscrito em dívida ativa',
    parcelado: 'Parcelado / transação ativa',
    suspenso: 'Exigibilidade suspensa (recurso, liminar)',
    execucao: 'Em execução fiscal',
    protesto: 'Protestado',
  };

  const LIMITE_VIABILIDADE = 100000; // modelo Save
  const PRAZO_CAPAG_DIAS = 30;
  const ANOS_ALERTA = 5;

  // Perguntas da triagem (modelo Save, adaptado). efeito: 'impede' | 'pendencia' | 'info'
  const TRIAGEM = [
    { id: 'sem_debitos', texto: 'Não há débitos federais, estaduais nem municipais', efeito: 'impede' },
    { id: 'tudo_parcelado', texto: 'Todos os débitos já estão parcelados e em dia', efeito: 'impede' },
    { id: 'sem_procuracao', texto: 'Sem procuração no e-CAC (ou sem poderes suficientes)', efeito: 'pendencia' },
    { id: 'sem_acesso_estadual', texto: 'Sem acesso para apurar débitos estaduais', efeito: 'pendencia' },
    { id: 'sem_acesso_municipal', texto: 'Sem acesso para apurar débitos municipais', efeito: 'pendencia' },
    { id: 'omissao', texto: 'Há declarações omissas ou em atraso', efeito: 'pendencia' },
    { id: 'edital_simples', texto: 'Há edital vigente que o contador do cliente pode aderir sozinho', efeito: 'info' },
    { id: 'sem_entrada_rfb', texto: 'A Receita não exige entrada de 10% a 20% para parcelar', efeito: 'info' },
    { id: 'sem_processos', texto: 'Não há passivo processual (execuções, ações)', efeito: 'info' },
  ];

  const arred = v => Math.round((+v || 0) * 100) / 100;
  const dataISO = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  function addDias(iso, dias) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + dias); return dataISO(d); }
  function diasEntre(aISO, bISO) { return Math.round((new Date(bISO + 'T12:00:00') - new Date(aISO + 'T12:00:00')) / 864e5); }

  function totais(itens) {
    const t = { total: 0, porOrgao: {}, porEsfera: { federal: 0, estadual: 0, municipal: 0 }, emAberto: 0 };
    (itens || []).forEach(i => {
      const v = +i.valor || 0;
      t.total += v;
      t.porOrgao[i.orgao] = arred((t.porOrgao[i.orgao] || 0) + v);
      const esf = (ORGAOS[i.orgao] || {}).esfera;
      if (esf) t.porEsfera[esf] = arred(t.porEsfera[esf] + v);
      if (i.situacao !== 'parcelado' && i.situacao !== 'suspenso') t.emAberto += v;
    });
    t.total = arred(t.total); t.emAberto = arred(t.emAberto);
    return t;
  }

  // resultado: 'viavel' | 'nao_viavel' | 'pendencia'
  function triagem(respostas, itens) {
    const r = respostas || {};
    const tot = totais(itens);
    const passivo = r.passivo_estimado != null && r.passivo_estimado !== '' ? +r.passivo_estimado : tot.total;
    const motivos = [], pendencias = [], observacoes = [];
    if (passivo < LIMITE_VIABILIDADE) motivos.push('Passivo abaixo de R$ 100.000,00');
    TRIAGEM.forEach(q => {
      if (!r[q.id]) return;
      if (q.efeito === 'impede') motivos.push(q.texto);
      else if (q.efeito === 'pendencia') pendencias.push(q.texto);
      else observacoes.push(q.texto);
    });
    const resultado = motivos.length ? 'nao_viavel' : pendencias.length ? 'pendencia' : 'viavel';
    return { resultado, passivo: arred(passivo), motivos, pendencias, observacoes };
  }

  // CAPAG: prazo de revisão e se vale pedir
  function capag(c, hojeISO) {
    const x = c || {};
    const out = { classe: x.classe || '', prazo: null, diasRestantes: null, situacao: '', sugerirRevisao: false };
    if (x.ciencia) {
      out.prazo = addDias(x.ciencia, PRAZO_CAPAG_DIAS);
      out.diasRestantes = diasEntre(hojeISO || dataISO(new Date()), out.prazo);
    }
    const alta = x.classe === 'A' || x.classe === 'B';
    if (alta && out.prazo && out.diasRestantes >= 0) { out.sugerirRevisao = true; out.situacao = 'Dentro do prazo para pedir revisão'; }
    else if (alta && out.prazo) out.situacao = 'Prazo de revisão vencido: aguardar nova ciência da CAPAG';
    else if (alta) out.situacao = 'Informe a data de ciência para calcular o prazo de revisão';
    else if (x.classe) out.situacao = 'Classe C ou D: já pode haver desconto na transação';
    return out;
  }

  function idadeAnos(competencia, hojeISO) {
    if (!/^\d{4}-\d{2}/.test(competencia || '')) return null;
    const h = hojeISO || dataISO(new Date());
    return (+h.slice(0, 4) - +competencia.slice(0, 4)) + (+h.slice(5, 7) - +competencia.slice(5, 7)) / 12;
  }

  // Estratégias e bloco jurídico a partir dos itens e da CAPAG
  function estrategias(caso, hojeISO) {
    const itens = caso.itens || [];
    const adm = [], jud = [], alertas = [];
    const soma = f => arred(itens.filter(f).reduce((s, i) => s + (+i.valor || 0), 0));
    const brl = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const rfbAberto = soma(i => i.orgao === 'RFB' && i.situacao === 'devedor');
    if (rfbAberto > 0) adm.push(`Débitos na Receita sem inscrição (${brl(rfbAberto)}): simular a transação da PGFN e, se o desconto superar o encargo legal e o risco de protesto, pedir o encaminhamento à PGFN (DL 147/1967, art. 22).`);

    const pgfn = soma(i => i.orgao === 'PGFN' && ['inscrito', 'execucao', 'protesto'].includes(i.situacao));
    const cp = capag(caso.capag, hojeISO);
    if (pgfn > 0) {
      adm.push(`Dívida ativa da União (${brl(pgfn)}): comparar os editais de transação abertos no Regularize com a capacidade de caixa.`);
      if (cp.sugerirRevisao) adm.push(`CAPAG ${cp.classe}: pedir revisão no Regularize até ${cp.prazo.split('-').reverse().join('/')}, com laudo técnico e demonstrações (Portaria PGFN 6.757/2022, arts. 30 a 33).`);
      else if (!caso.capag || !caso.capag.classe) adm.push('Consultar a CAPAG no Regularize antes de escolher o edital.');
    }
    const est = soma(i => ['SEFAZ', 'PGE'].includes(i.orgao) && i.situacao !== 'parcelado' && i.situacao !== 'suspenso');
    if (est > 0) adm.push(`Débitos estaduais (${brl(est)}): verificar programa de parcelamento ou transação vigente no estado (conferir edital oficial).`);
    const mun = soma(i => i.orgao === 'MUN' && i.situacao !== 'parcelado' && i.situacao !== 'suspenso');
    if (mun > 0) adm.push(`Débitos municipais (${brl(mun)}): verificar REFIS ou parcelamento do município (conferir edital oficial).`);
    const fgts = soma(i => i.orgao === 'FGTS');
    if (fgts > 0) adm.push(`FGTS (${brl(fgts)}): regularizar para liberar o CRF; parcelamento pela Caixa/FGTS Digital.`);
    const parc = itens.filter(i => i.situacao === 'parcelado');
    if (parc.length) adm.push('Parcelamentos ativos: conferir se a parcela cabe no caixa e se há edital melhor para migrar.');
    if ((caso.triagem || {}).omissao) adm.push('Entregar as declarações omissas antes de negociar: sem isso, a transação e a CND ficam travadas.');

    const exec = itens.filter(i => i.situacao === 'execucao');
    if (exec.length) jud.push(`${exec.length} execução(ões) fiscal(is) (${brl(soma(i => i.situacao === 'execucao'))}): avaliar defesa, garantia e exceção de pré-executividade.`);
    const prot = itens.filter(i => i.situacao === 'protesto');
    if (prot.length) jud.push(`${prot.length} protesto(s): avaliar sustação e cancelamento.`);
    const antigos = itens.filter(i => { const a = idadeAnos(i.competencia, hojeISO); return a != null && a >= ANOS_ALERTA; });
    if (antigos.length) jud.push(`${antigos.length} débito(s) com competência de ${ANOS_ALERTA} anos ou mais: possível prescrição ou decadência, para análise jurídica.`);
    const susp = itens.filter(i => i.situacao === 'suspenso');
    if (susp.length) alertas.push(`${susp.length} débito(s) com exigibilidade suspensa: acompanhar o processo antes de incluir em acordo.`);

    return { administrativo: adm, juridico: jud, alertas, capag: cp };
  }

  // Proposta em duas partes (dois contratos separados: JCR e escritório parceiro)
  function proposta(caso, h, hojeISO) {
    const e = estrategias(caso, hojeISO);
    const x = h || {};
    const tot = totais(caso.itens);
    const exito = (pct) => arred(tot.emAberto * (+pct || 0) / 100);
    return {
      administrativo: {
        contratada: 'JCR Consultoria e Serviços Tributários',
        escopo: e.administrativo,
        fixo: arred(x.adm_fixo), exito_pct: +x.adm_exito_pct || 0,
        base_exito: 'economia obtida (desconto concedido sobre multas, juros e encargos)',
      },
      juridico: e.juridico.length ? {
        contratada: x.parceiro || 'Escritório de advocacia parceiro',
        escopo: e.juridico,
        fixo: arred(x.jud_fixo), exito_pct: +x.jud_exito_pct || 0,
        observacao: 'Contrato próprio, firmado diretamente entre o cliente e o escritório. A JCR não participa dos honorários advocatícios.',
      } : null,
      referencia_exito: exito(x.adm_exito_pct),
      passivo_em_aberto: tot.emAberto,
    };
  }

  // Colar do Excel: órgão, descrição, situação, competência (AAAA-MM ou MM/AAAA), valor
  function lerColado(texto) {
    const orgaoDe = s => { const u = String(s || '').toUpperCase();
      if (u.includes('PGFN') || u.includes('DÍVIDA ATIVA DA UNI') || u.includes('DIVIDA ATIVA DA UNI')) return 'PGFN';
      if (u.includes('PGE')) return 'PGE'; if (u.includes('SEFAZ') || u.includes('ICMS')) return 'SEFAZ';
      if (u.includes('MUNIC') || u.includes('PREFEIT') || u.includes('ISS') || u.includes('IPTU')) return 'MUN';
      if (u.includes('FGTS')) return 'FGTS'; return 'RFB'; };
    const sitDe = s => { const u = String(s || '').toLowerCase();
      if (u.includes('execu')) return 'execucao'; if (u.includes('protest')) return 'protesto';
      if (u.includes('parcel') || u.includes('transa')) return 'parcelado'; if (u.includes('suspen')) return 'suspenso';
      if (u.includes('inscri') || u.includes('ativa')) return 'inscrito'; return 'devedor'; };
    const compDe = s => { const t = String(s || '').trim(); let m = t.match(/^(\d{1,2})\/(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
      m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}`;
      m = t.match(/^(\d{4})-(\d{2})/); return m ? `${m[1]}-${m[2]}` : ''; };
    const valDe = s => { const t = String(s || '').replace(/\s|R\$/g, ''); if (!t) return 0; return +(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) || 0; };
    return String(texto || '').split(/\r?\n/).map(l => l.split(/\t|;/)).filter(c => c.length >= 2 && c.some(x => x.trim()))
      .filter(c => !/órg|orgao|órgão/i.test(c[0]))
      .map(c => ({ orgao: orgaoDe(c[0]), descricao: (c[1] || '').trim(), situacao: sitDe(c[2]), competencia: compDe(c[3]), valor: valDe(c[4] != null ? c[4] : c[c.length - 1]) }));
  }

  // Resultado do robô do Regularize (consulta somente leitura) -> itens do caso + CAPAG + modalidades.
  // Formato esperado em skills/robo-regularize: { consultado_em, cnpj, inscricoes:[{numero, natureza, receita,
  // situacao, data_inscricao, valor, processo}], capag:{classe, valor, ciencia}, modalidades:[{nome, entrada,
  // prazo, desconto}], observacoes }
  function deRegularize(res) {
    const r = typeof res === 'string' ? JSON.parse(res) : (res || {});
    const erros = [];
    if (!Array.isArray(r.inscricoes)) erros.push('falta a lista "inscricoes" (use [] se não houver)');
    const sitDe = s => { const u = String(s || '').toLowerCase();
      // "ATIVA AJUIZADA NEGOCIADA NO SISPAR": está parcelada (negociada), mesmo ajuizada
      if (u.includes('parcel') || u.includes('transa') || u.includes('negocia')) return 'parcelado';
      if (u.includes('ajuiz') || u.includes('execu')) return 'execucao'; if (u.includes('protest')) return 'protesto';
      if (u.includes('suspen') || u.includes('garanti')) return 'suspenso'; return 'inscrito'; };
    const val = v => typeof v === 'number' ? v : (+(String(v || '').replace(/\s|R\$/g, '').replace(/\./g, '').replace(',', '.')) || 0);
    const comp = d => { const t = String(d || ''); let m = t.match(/^(\d{4})-(\d{2})/); if (m) return `${m[1]}-${m[2]}`;
      m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}` : ''; };
    const itens = (r.inscricoes || []).map(i => ({
      orgao: /fgts/i.test(String(i.natureza || '')) ? 'FGTS' : 'PGFN',
      descricao: [i.numero ? 'Inscrição ' + i.numero : '', i.natureza, i.receita, i.situacao ? String(i.situacao).replace(/^ajuizada\s+/i, '').toLowerCase() : '',
        i.processo ? 'processo ' + i.processo : ''].filter(Boolean).join(' · '),
      situacao: sitDe(i.situacao), competencia: comp(i.data_inscricao), valor: val(i.valor), origem: 'regularize', numero: i.numero || '',
    }));
    itens.forEach((i, n) => { if (!i.valor) erros.push(`inscrição ${n + 1} sem valor`); });
    const c = r.capag || {};
    const ciencia = (() => { const t = String(c.ciencia || ''); const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t.slice(0, 10); })();
    const capag = c.classe ? { classe: String(c.classe).trim().toUpperCase().slice(0, 1), valor: val(c.valor), ciencia } : null;
    if (capag && !/^[A-D]$/.test(capag.classe)) erros.push('classe da CAPAG deve ser A, B, C ou D');
    const modalidades = (r.modalidades || []).map(m => ({ nome: String(m.nome || '').trim(), entrada: String(m.entrada || '').trim(), prazo: String(m.prazo || '').trim(), desconto: String(m.desconto || '').trim() })).filter(m => m.nome);
    // Receita (e-CAC, Relatório de Situação Fiscal): débitos viram itens RFB; o resto fica para o diagnóstico
    const f = r.rfb || null;
    const compRfb = d => { const t = String(d || '').trim(); let m = t.match(/^(\d{1,2})\/(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`; return comp(t); };
    const sitRfb = s => { const u = String(s || '').toLowerCase();
      if (u.includes('parcel')) return 'parcelado'; if (u.includes('suspen') || u.includes('julgamento') || u.includes('impugna') || u.includes('recurso')) return 'suspenso'; return 'devedor'; };
    const itensRfb = f ? (f.debitos || []).map(d => ({ orgao: 'RFB', descricao: [d.tributo, d.periodo ? 'PA ' + d.periodo : '', d.situacao ? String(d.situacao).toLowerCase() : ''].filter(Boolean).join(' · '),
      situacao: sitRfb(d.situacao), competencia: compRfb(d.periodo), valor: val(d.valor), origem: 'regularize-rfb' })) : [];
    const rfb = f ? { acesso: String(f.acesso || ''), certidao: String(f.certidao || ''), omissoes: (f.omissoes || []).filter(o => o && (o.declaracao || o.periodo)),
      parcelamentos: (f.parcelamentos || []).filter(o => o && (o.tipo || o.situacao)), processos: (f.processos || []).filter(o => o && o.numero) } : null;
    const arquivos = (r.arquivos || []).map(String).filter(Boolean);
    return { itens: itens.concat(itensRfb), capag, modalidades, rfb, arquivos, consultado_em: r.consultado_em || '', observacoes: r.observacoes || '', erros };
  }

  // Planilha baixada do Regularize (ou dos dados abertos da PGFN): linhas = array de arrays (1ª planilha do arquivo).
  // As colunas são reconhecidas pelo título, em qualquer ordem; a linha de títulos pode não ser a primeira.
  // Devolve { inscricoes } no formato de deRegularize, mais as colunas reconhecidas e avisos para conferência.
  const COLUNAS_REGULARIZE = [
    ['numero', /(n[uú]mero|n[º°o]\.?|num\.?)\s*(da\s*)?inscri|^inscri[cç][aã]o$|^inscri[cç][aã]o\s*(em d[ií]vida)?$|numero_inscricao/],
    ['situacao', /situa[cç][aã]o|^status$|situacao_inscricao/],
    ['natureza', /natureza|tipo\s*de\s*(d[eé]bito|d[ií]vida)|previdenci|tipo_situacao|sistema/],
    ['receita', /receita|tributo|descri[cç][aã]o|^origem$|receita_principal/],
    ['data_inscricao', /data\s*(d[ae]\s*)?inscri|inscrit[oa]\s*em|data_inscricao|^data$/],
    ['valor', /valor\s*(consolidado|total|atualizado|devido|da d[ií]vida)|saldo\s*(devedor|consolidado|atual)?|valor_consolidado|^valor(\s*\(r\$\))?$|^total$/],
    ['ajuizado', /ajuiz|indicador_ajuizado|execu[cç][aã]o fiscal/],
    ['processo_judicial', /judicial|n[uú]mero\s*[uú]nico/],
    ['processo', /processo|n[uú]mero\s*(do\s*)?(processo|execu)/],
  ];
  // CSV do Regularize: separador ";" (ou "," / TAB), campos entre aspas, linhas de cabeçalho antes da tabela
  function lerCSV(texto) {
    const t = String(texto || '').replace(/^\uFEFF/, '');
    const linhas = t.split(/\r?\n/);
    // separador: o que mais divide a linha mais "larga" do arquivo (as frases do cabeçalho têm vírgula nos valores)
    const conta = c => Math.max(...linhas.map(l => l.split(c).length));
    const sep = [';', '\t', ','].sort((a, b) => conta(b) - conta(a))[0];
    return linhas.map(l => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
      }
      out.push(cur); return out;
    });
  }
  function daPlanilhaRegularize(linhas) {
    const norm = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    const rows = (linhas || []).map(l => (l || []).map(norm));
    // linha de títulos: várias colunas preenchidas, uma de inscrição e outra de valor (não a frase "Você possui N inscrições… totalizando")
    const ehTitulo = l => l.filter(Boolean).length >= 3 && l.some(c => /inscri/i.test(c) && c.length <= 40) && l.some(c => /valor|saldo|total/i.test(c) && c.length <= 40);
    const iTit = rows.findIndex(ehTitulo);
    if (iTit < 0) return { inscricoes: [], colunas: {}, avisos: ['Não achei a linha de títulos (precisa ter uma coluna de inscrição e uma de valor). Confira se é a planilha do Regularize.'] };
    const tit = rows[iTit].map(c => c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[º°]/g, 'o'));
    const col = {};
    COLUNAS_REGULARIZE.forEach(([k, re]) => {
      const reN = new RegExp(re.source.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), 'i');
      const i = tit.findIndex((t, j) => t && reN.test(t) && !Object.values(col).includes(j));
      if (i >= 0) col[k] = i;
    });
    // "valor": prefere o consolidado/total quando houver mais de uma coluna de valor
    const iCons = tit.findIndex(t => /consolidad|total|saldo/.test(t));
    if (iCons >= 0 && !Object.entries(col).some(([k, j]) => j === iCons && k !== 'valor')) col.valor = iCons;
    const avisos = [];
    if (col.numero == null) avisos.push('Coluna do número da inscrição não encontrada.');
    if (col.valor == null) avisos.push('Coluna de valor não encontrada.');
    const inscricoes = []; let extintas = 0;
    rows.slice(iTit + 1).forEach(l => {
      const pega = k => (col[k] != null ? l[col[k]] || '' : '');
      const numero = pega('numero'), valorTxt = pega('valor');
      if (!numero && !valorTxt) return;                               // linha vazia
      if (/^(sub)?total/i.test(numero) || (!numero && /^(sub)?total/i.test(l.find(c => c) || ''))) return; // linha de total
      // valor: "12.345,67" (BR), "12345.67" ou número da planilha
      const t = valorTxt.replace(/\s|R\$/g, '');
      const valor = /,/.test(t) ? +(t.replace(/\./g, '').replace(',', '.')) || 0
        : /^\d{1,3}(\.\d{3})+$/.test(t) ? +t.replace(/\./g, '') : +t || 0;   // "1.200" = mil e duzentos
      if (/extint/i.test(pega('situacao'))) { extintas++; return; }   // extinta: o próprio relatório não soma
      const ajuiz = /^(s|sim|true|1)$/i.test(pega('ajuizado')) || /ajuiz/i.test(pega('situacao'));
      const sem = v => (/^[-\s0/.]*$/.test(v) ? '' : v);            // "-" e "0000 000000/00-00" = sem processo
      inscricoes.push({ numero, natureza: pega('natureza'), receita: pega('receita'),
        situacao: ajuiz && !/ajuiz/i.test(pega('situacao')) ? 'ajuizada ' + pega('situacao') : pega('situacao'), data_inscricao: pega('data_inscricao'), valor,
        processo: sem(pega('processo_judicial')) || sem(pega('processo')) });
    });
    if (!inscricoes.length) avisos.push('Nenhuma inscrição encontrada abaixo da linha de títulos.');
    const titulos = rows[iTit];
    const colunas = Object.fromEntries(Object.entries(col).map(([k, i]) => [k, titulos[i]]));
    // cabeçalho do relatório (antes da tabela): devedor, CNPJ, quantidade e valor informados pelo Regularize
    const topo = rows.slice(0, iTit).map(l => l.filter(Boolean).join(' '));
    const achar = re => { for (const l of topo) { const m = l.match(re); if (m) return m[1].trim(); } return ''; };
    const brl = v => (v ? +v.replace(/\./g, '').replace(',', '.') : null);
    const relatorio = {
      devedor: achar(/devedor:\s*(.+)/i), cnpj: achar(/cpf\/cnpj:\s*([\d./-]+)/i),
      quantidade: +achar(/quantidade de inscri[cç][oõ]es selecionadas\*?:\s*(\d+)/i) || null,
      total: brl(achar(/valor das inscri[cç][oõ]es selecionadas\*?:\s*R\$\s*([\d.,]+)/i) || achar(/totalizando\s*R\$\s*([\d.,]+)/i)),
      gerado_em: achar(/gerado em\s*([\d/]+\s*[\d:]*)/i),
    };
    const soma = Math.round(inscricoes.reduce((t, i) => t + i.valor, 0) * 100) / 100;
    if (relatorio.total != null && Math.abs(soma - relatorio.total) > 0.05) avisos.push(`A soma lida (R$ ${soma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) não bate com o total do relatório (R$ ${relatorio.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}).`);
    if (relatorio.quantidade != null && relatorio.quantidade !== inscricoes.length) avisos.push(`O relatório diz ${relatorio.quantidade} inscrição(ões) e foram lidas ${inscricoes.length}.`);
    return { inscricoes, colunas, avisos, extintas, relatorio, soma };
  }

  const api = { ORGAOS, SITUACOES, TRIAGEM, LIMITE_VIABILIDADE, PRAZO_CAPAG_DIAS, totais, triagem, capag, estrategias, proposta, lerColado, addDias, deRegularize, daPlanilhaRegularize, lerCSV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Passivo = api;
})(typeof window !== 'undefined' ? window : globalThis);
