// Regras dos relatórios financeiros (DRE, fluxo de caixa, balanço gerencial) a partir das
// parcelas do Conta Azul. Sem tela: usado pela página (window.Relatorios) e pelos testes.
//
// Evento (parcela): { id, tipo: 'receber'|'pagar', descricao, contato, categoria, vencimento,
//   competencia, dataPagamento, total, aberto, pago, status } — datas "aaaa-mm-dd".
(function (root) {
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const dt = s => s ? s.split('-').reverse().join('/') : '';
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const somarDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const fimDoMes = (a, m) => iso(new Date(a, m, 0)); // m = 1..12
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nomeMes = ym => `${MES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

  // ---------- períodos ----------
  function meses(de, ate) {
    const out = []; let a = Number(de.slice(0, 4)), m = Number(de.slice(5, 7));
    const fa = Number(ate.slice(0, 4)), fm = Number(ate.slice(5, 7));
    while (a < fa || (a === fa && m <= fm)) { out.push(`${a}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; a++; } }
    return out;
  }
  const mesInteiro = (de, ate) => de.slice(8) === '01' && ate === fimDoMes(Number(ate.slice(0, 4)), Number(ate.slice(5, 7)));
  // período imediatamente anterior, do mesmo tamanho (em meses, se forem meses inteiros)
  function periodoAnterior(de, ate) {
    if (mesInteiro(de, ate)) {
      const n = meses(de, ate).length;
      const d = new Date(Number(de.slice(0, 4)), Number(de.slice(5, 7)) - 1 - n, 1);
      const f = new Date(d.getFullYear(), d.getMonth() + n, 0);
      return { de: iso(d), ate: iso(f) };
    }
    const dias = Math.round((Date.parse(ate) - Date.parse(de)) / 864e5) + 1;
    return { de: somarDias(de, -dias), ate: somarDias(de, -1) };
  }
  function anoAnterior(de, ate) {
    const menos = s => { const a = Number(s.slice(0, 4)) - 1, m = Number(s.slice(5, 7)), d = Number(s.slice(8)); return iso(new Date(a, m - 1, Math.min(d, new Date(a, m, 0).getDate()))); };
    return { de: menos(de), ate: menos(ate) };
  }
  function presetPeriodo(tipo, hoje) {
    const a = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
    switch (tipo) {
      case 'mes': return { de: `${hoje.slice(0, 7)}-01`, ate: fimDoMes(a, m) };
      case 'mesAnterior': { const d = new Date(a, m - 2, 1); return { de: iso(d), ate: fimDoMes(d.getFullYear(), d.getMonth() + 1) }; }
      case 'trimestre': { const t = Math.floor((m - 1) / 3) * 3; return { de: iso(new Date(a, t, 1)), ate: fimDoMes(a, t + 3) }; }
      case 'ano': return { de: `${a}-01-01`, ate: `${a}-12-31` };
      case '12meses': { const d = new Date(a, m - 12, 1); return { de: iso(d), ate: fimDoMes(a, m) }; }
    }
    return null;
  }

  // ---------- DRE ----------
  // grupos da DRE (despesas guardadas positivas; o sinal entra na conta)
  const GRUPOS = [
    { id: 'receita', nome: 'Receita bruta', tipo: 'receber' },
    { id: 'deducoes', nome: '(−) Deduções e impostos sobre vendas', tipo: 'pagar' },
    { id: 'custos', nome: '(−) Custos (CMV / CSP)', tipo: 'pagar' },
    { id: 'pessoal', nome: '(−) Despesas com pessoal', tipo: 'pagar' },
    { id: 'administrativas', nome: '(−) Despesas administrativas', tipo: 'pagar' },
    { id: 'comerciais', nome: '(−) Despesas comerciais', tipo: 'pagar' },
    { id: 'recFinanceiras', nome: '(+) Receitas financeiras', tipo: 'receber' },
    { id: 'despFinanceiras', nome: '(−) Despesas financeiras', tipo: 'pagar' },
    { id: 'outrasRec', nome: '(+) Outras receitas', tipo: 'receber' },
    { id: 'outrasDesp', nome: '(−) Outras despesas', tipo: 'pagar' },
    { id: 'impostosLucro', nome: '(−) IRPJ / CSLL', tipo: 'pagar' },
    { id: 'fora', nome: 'Fora da DRE (empréstimos, transferências, aportes, distribuição de lucros)', tipo: '' }
  ];
  // palpite do grupo pela categoria (a pessoa ajusta no "Mapa de categorias")
  function palpiteGrupo(categoria, tipo) {
    const c = norm(categoria);
    const tem = (...p) => p.some(x => c.includes(x));
    if (tipo === 'receber' && tem('rendimento', 'juros recebidos')) return 'recFinanceiras';
    if (tem('transferencia', 'emprestimo', 'financiamento', 'aporte', 'distribuicao', 'lucros distribu', 'aplicacao', 'resgate', 'socio', 'capital de giro', 'consorcio', 'investimento')) return 'fora';
    if (tipo === 'receber') {
      if (tem('rendimento', 'juros', 'financeir', 'desconto obtido')) return 'recFinanceiras';
      if (tem('outras receitas', 'reembolso', 'venda de ativo', 'nao operacional')) return 'outrasRec';
      return 'receita';
    }
    if (tem('irpj', 'csll', 'imposto de renda', 'contribuicao social')) return 'impostosLucro';
    if (tem('simples', 'das ', 'iss', 'pis', 'cofins', 'icms', 'imposto sobre', 'deducao', 'devoluc', 'impostos sobre')) return 'deducoes';
    if (tem('tarifa', 'juros', 'iof', 'multa', 'despesa bancaria', 'despesas bancarias', 'financeir', 'cartao de credito taxa')) return 'despFinanceiras';
    if (tem('salario', 'folha', 'pro-labore', 'pro labore', 'prolabore', 'inss', 'fgts', 'ferias', '13', 'rescis', 'vale', 'beneficio', 'plano de saude', 'equipe', 'plantao', 'plantonista', 'pessoal', 'funcionario', 'estagi', 'seguro de vida')) return 'pessoal';
    if (tem('custo', 'mercadoria', 'material', 'medicamento', 'insumo', 'compra', 'materia', 'locacao de equipamento', 'servicos medicos', 'terceirizad', 'cmv', 'csp')) return 'custos';
    if (tem('marketing', 'publicidade', 'propaganda', 'comiss', 'comercial', 'brinde', 'evento')) return 'comerciais';
    if (tem('outras despesas', 'nao operacional', 'perda')) return 'outrasDesp';
    return 'administrativas';
  }
  const palpites = new Map(); // o palpite só depende do tipo e da categoria: calcula uma vez
  const palpiteMemo = (cat, tipo) => { const k = tipo + '|' + cat; let g = palpites.get(k); if (!g) palpites.set(k, g = palpiteGrupo(cat, tipo)); return g; };
  const grupoDe = (ev, mapa) => (mapa && mapa[chaveCat(ev)]) || palpiteMemo(ev.categoria, ev.tipo);
  const chaveCat = ev => `${ev.tipo}|${ev.categoria || '(sem categoria)'}`;

  // valor e data do evento na DRE: competência (valor total na data de competência) ou caixa (pago na data do pagamento)
  function naDRE(ev, regime) {
    if (regime === 'caixa') return ev.pago > 0 ? { data: ev.dataPagamento || ev.vencimento, valor: ev.pago } : null;
    return { data: ev.competencia || ev.vencimento, valor: ev.total };
  }
  function montarDRE(eventos, mapa, de, ate, regime) {
    const g = Object.fromEntries(GRUPOS.map(x => [x.id, { total: 0, categorias: {} }]));
    for (const ev of eventos) {
      const v = naDRE(ev, regime);
      if (!v || !v.data || v.data < de || v.data > ate || !v.valor) continue;
      const id = grupoDe(ev, mapa), cat = ev.categoria || '(sem categoria)';
      g[id].total = r2(g[id].total + v.valor);
      g[id].categorias[cat] = r2((g[id].categorias[cat] || 0) + v.valor);
    }
    const t = id => g[id].total;
    const receitaLiquida = r2(t('receita') - t('deducoes'));
    const lucroBruto = r2(receitaLiquida - t('custos'));
    const despesasOperacionais = r2(t('pessoal') + t('administrativas') + t('comerciais'));
    const resultadoOperacional = r2(lucroBruto - despesasOperacionais);
    const resultadoFinanceiro = r2(t('recFinanceiras') - t('despFinanceiras'));
    const outras = r2(t('outrasRec') - t('outrasDesp'));
    const antesIR = r2(resultadoOperacional + resultadoFinanceiro + outras);
    const resultadoLiquido = r2(antesIR - t('impostosLucro'));
    return { grupos: g, receitaBruta: t('receita'), receitaLiquida, lucroBruto, despesasOperacionais, resultadoOperacional,
      resultadoFinanceiro, outras, antesIR, resultadoLiquido };
  }
  // linhas da DRE na ordem de exibição: {id, nome, campo|grupo, total?, nivel}
  const LINHAS_DRE = [
    { grupo: 'receita' }, { grupo: 'deducoes' }, { total: 'receitaLiquida', nome: '= Receita líquida' },
    { grupo: 'custos' }, { total: 'lucroBruto', nome: '= Lucro bruto' },
    { grupo: 'pessoal' }, { grupo: 'administrativas' }, { grupo: 'comerciais' },
    { total: 'resultadoOperacional', nome: '= Resultado operacional' },
    { grupo: 'recFinanceiras' }, { grupo: 'despFinanceiras' }, { grupo: 'outrasRec' }, { grupo: 'outrasDesp' },
    { total: 'antesIR', nome: '= Resultado antes do IR/CSLL' }, { grupo: 'impostosLucro' },
    { total: 'resultadoLiquido', nome: '= Resultado líquido' }
  ];
  function dreMensal(eventos, mapa, de, ate, regime) {
    return meses(de, ate).map(ym => {
      const a = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
      const ini = ym + '-01' < de ? de : ym + '-01', fim = fimDoMes(a, m) > ate ? ate : fimDoMes(a, m);
      const d = montarDRE(eventos, mapa, ini, fim, regime);
      return { mes: ym, rotulo: nomeMes(ym), receitaLiquida: d.receitaLiquida, despesas: r2(d.receitaLiquida - d.resultadoLiquido), resultado: d.resultadoLiquido };
    });
  }

  // ---------- fluxo de caixa ----------
  // realizado = pago na data do pagamento; previsto = em aberto no vencimento (vencidos em aberto vão para "hoje")
  function fluxoCaixa(eventos, de, ate, saldoInicial, hoje, porDia) {
    const chave = d => porDia ? d : d.slice(0, 7);
    const baldes = porDia ? (() => { const out = []; for (let d = de; d <= ate; d = somarDias(d, 1)) out.push(d); return out; })() : meses(de, ate);
    const linhas = Object.fromEntries(baldes.map(b => [b, { periodo: b, rotulo: porDia ? dt(b).slice(0, 5) : nomeMes(b), entradas: 0, saidas: 0, entradasPrev: 0, saidasPrev: 0 }]));
    let atrasoReceber = 0, atrasoPagar = 0;
    for (const ev of eventos) {
      const ent = ev.tipo === 'receber';
      if (ev.pago > 0) {
        const d = ev.dataPagamento || ev.vencimento;
        if (d >= de && d <= ate && linhas[chave(d)]) linhas[chave(d)][ent ? 'entradas' : 'saidas'] += ev.pago;
      }
      if (ev.aberto > 0 && ev.vencimento) {
        let d = ev.vencimento;
        if (d < hoje) { if (ent) atrasoReceber += ev.aberto; else atrasoPagar += ev.aberto; d = hoje; }
        if (d >= de && d <= ate && linhas[chave(d)]) linhas[chave(d)][ent ? 'entradasPrev' : 'saidasPrev'] += ev.aberto;
      }
    }
    let saldo = r2(saldoInicial);
    const out = baldes.map(b => {
      const l = linhas[b];
      for (const k of ['entradas', 'saidas', 'entradasPrev', 'saidasPrev']) l[k] = r2(l[k]);
      l.saldoInicial = saldo;
      saldo = r2(saldo + l.entradas - l.saidas + l.entradasPrev - l.saidasPrev);
      l.saldoFinal = saldo;
      return l;
    });
    const soma = k => r2(out.reduce((t, l) => t + l[k], 0));
    return { linhas: out, entradas: soma('entradas'), saidas: soma('saidas'), entradasPrev: soma('entradasPrev'), saidasPrev: soma('saidasPrev'),
      saldoInicial: r2(saldoInicial), saldoFinal: saldo, atrasoReceber: r2(atrasoReceber), atrasoPagar: r2(atrasoPagar) };
  }
  // saldo das contas numa data, voltando do saldo de hoje pelos pagamentos feitos depois dela
  function saldoEm(eventos, saldoAtual, data, hoje) {
    let s = Number(saldoAtual) || 0;
    for (const ev of eventos) {
      if (!(ev.pago > 0)) continue;
      const d = ev.dataPagamento || ev.vencimento;
      if (d > data && d <= hoje) s += ev.tipo === 'receber' ? -ev.pago : ev.pago;
    }
    return r2(s);
  }

  // ---------- balanço gerencial ----------
  // na data: disponível (bancos) + a receber em aberto | a pagar em aberto | PL gerencial = diferença
  function balanco(eventos, saldoAtual, data, hoje) {
    const b = { data, disponivel: saldoEm(eventos, saldoAtual, data, hoje), receberAVencer: 0, receberVencido: 0, pagarAVencer: 0, pagarVencido: 0 };
    for (const ev of eventos) {
      const reconhecido = ev.competencia || ev.vencimento;
      if (!reconhecido || reconhecido > data) continue;
      const pagoAte = ev.pago > 0 && (ev.dataPagamento || ev.vencimento) <= data ? ev.pago : 0;
      const aberto = r2(ev.total - pagoAte);
      if (aberto <= 0.005) continue;
      const vencido = ev.vencimento && ev.vencimento < data;
      const k = (ev.tipo === 'receber' ? 'receber' : 'pagar') + (vencido ? 'Vencido' : 'AVencer');
      b[k] += aberto;
    }
    for (const k of ['receberAVencer', 'receberVencido', 'pagarAVencer', 'pagarVencido']) b[k] = r2(b[k]);
    b.ativo = r2(b.disponivel + b.receberAVencer + b.receberVencido);
    b.passivo = r2(b.pagarAVencer + b.pagarVencido);
    b.pl = r2(b.ativo - b.passivo);
    b.liquidezCorrente = b.passivo ? r2(b.ativo / b.passivo) : null;
    return b;
  }

  // despesas mês a mês por grupo da DRE e por categoria (só contas a pagar; "fora da DRE" à parte)
  function despesasMensais(eventos, mapa, de, ate, regime) {
    const ms = meses(de, ate), idx = Object.fromEntries(ms.map((m, k) => [m, k]));
    const vazio = () => ms.map(() => 0);
    const grupos = {};
    for (const ev of eventos) {
      if (ev.tipo !== 'pagar') continue;
      const v = naDRE(ev, regime);
      if (!v || !v.data || v.data < de || v.data > ate || !v.valor) continue;
      const k = idx[v.data.slice(0, 7)]; if (k == null) continue;
      const id = grupoDe(ev, mapa), cat = ev.categoria || '(sem categoria)';
      const g = grupos[id] || (grupos[id] = { porMes: vazio(), categorias: {} });
      g.porMes[k] += v.valor;
      (g.categorias[cat] || (g.categorias[cat] = vazio()))[k] += v.valor;
    }
    const arred = l => l.map(r2);
    const totalPorMes = vazio();
    for (const [id, g] of Object.entries(grupos)) {
      g.porMes = arred(g.porMes);
      for (const c in g.categorias) g.categorias[c] = arred(g.categorias[c]);
      if (id !== 'fora') g.porMes.forEach((v, k) => { totalPorMes[k] += v; });
    }
    return { meses: ms, rotulos: ms.map(nomeMes), grupos, totalPorMes: arred(totalPorMes) };
  }


  // ---------- centro de custo (ex.: Ambulância × Home Care) ----------
  // Receita: herda o centro do NBS (ou código de serviço) da nota emitida ligada ao lançamento
  // (conciliação do Contas a receber ou nº da nota no código de referência). Sem nota: regra por cliente
  // ou categoria. Despesa: regra por fornecedor, depois por categoria. Por fim, palpite pelo texto.
  // regras = { nbs: {codigo: centro}, contato: {nomeNormalizado: centro}, categoria: {categoria: centro} }
  const CENTROS = { ambulancia: 'Ambulância', homecare: 'Home Care' };
  function palpiteCentro(texto) {
    const t = norm(texto);
    if (/ambulan|remoc|resgate|uti movel|transporte (de |inter)?(pacient|hospital|sanit)|socorr|simples remocao|area protegida|\barp\b|\balta\b|evento|transferencia|\baph\b|pre.?hospitalar|transporte de /.test(t)) return 'ambulancia';
    if (/home ?care|domicil|atendimento em casa|internacao domiciliar|cuidador|enfermagem|fisioterap|fonoaud/.test(t)) return 'homecare';
    return '';
  }
  const codigoServico = n => (n && (n.nbs || n.codServico)) || '';
  const soNum = s => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  function centroDe(ev, ctx = {}) {
    const rg = ctx.regras || {}, R0 = { nbs: rg.nbs || {}, contato: rg.contato || {}, categoria: rg.categoria || {} };
    if (ev.tipo === 'receber') {
      let nota = ctx.notaDaConta && ctx.notaDaConta.get(ev.id);
      if (!nota && ctx.notasPorNumero) {
        const ref = soNum((String(ev.referencia ?? '').match(/\d+/) || [''])[0]), m = /\b(?:nfs-?e|nf-?e|nf|nota)\s*(?:n[º°o.]*\s*)?(\d+)/i.exec(ev.descricao || '');
        nota = (ref && ctx.notasPorNumero.get(ref)) || (m && ctx.notasPorNumero.get(soNum(m[1]))) || null;
      }
      if (nota) {
        const cod = codigoServico(nota);
        if (cod && R0.nbs[cod]) return { centro: R0.nbs[cod], origem: 'NBS', codigo: cod, nota };
        // mesmo código para os dois serviços (ex.: 04.21.01): separa pela discriminação da nota
        const p = palpiteCentro(nota.descricao);
        if (p) return { centro: p, origem: 'discriminação', codigo: cod, nota };
        const cn = R0.contato[norm(ev.contato)];
        if (cn) return { centro: cn, origem: 'cliente', codigo: cod, nota };
        return { centro: '', origem: '', codigo: cod, nota };
      }
    }
    const c = R0.contato[norm(ev.contato)] || R0.categoria[ev.categoria || ''];
    if (c) return { centro: c, origem: R0.contato[norm(ev.contato)] ? (ev.tipo === 'receber' ? 'cliente' : 'fornecedor') : 'categoria' };
    const p = palpiteCentro(`${ev.descricao || ''} ${ev.categoria || ''} ${ev.contato || ''}`);
    return { centro: p, origem: p ? 'palpite' : '' };
  }
  // fluxo de caixa (pago na data do pagamento + em aberto no vencimento) e resultado por competência, por centro e mês
  function centroCusto(eventos, ctx, de, ate, hoje) {
    const ms = meses(de, ate), vazio = () => ({ entradas: 0, saidas: 0, entradasPrev: 0, saidasPrev: 0, receita: 0, despesa: 0 });
    const por = {}; for (const k of [...Object.keys(CENTROS), '']) por[k] = { total: vazio(), meses: Object.fromEntries(ms.map(m => [m, vazio()])) };
    const classificados = [];
    for (const ev of eventos) {
      const cc = centroDe(ev, ctx), alvo = por[cc.centro] || por[''], ent = ev.tipo === 'receber';
      const soma = (campo, data, v) => { if (!(v > 0) || !data || data < de || data > ate) return false; const m = alvo.meses[data.slice(0, 7)]; if (!m) return false; m[campo] += v; alvo.total[campo] += v; return true; };
      let entrou = false;
      if (ev.pago > 0) entrou = soma(ent ? 'entradas' : 'saidas', ev.dataPagamento || ev.vencimento, ev.pago) || entrou;
      if (ev.aberto > 0 && ev.vencimento) entrou = soma(ent ? 'entradasPrev' : 'saidasPrev', ev.vencimento < hoje ? hoje : ev.vencimento, ev.aberto) || entrou;
      entrou = soma(ent ? 'receita' : 'despesa', ev.competencia || ev.vencimento, ev.total) || entrou;
      if (entrou) classificados.push({ ev, ...cc });
    }
    const fecha = o => { for (const k in o) o[k] = r2(o[k]); o.geracao = r2(o.entradas + o.entradasPrev - o.saidas - o.saidasPrev); o.resultado = r2(o.receita - o.despesa);
      o.margem = o.receita ? r2(o.resultado / o.receita * 100) : null; return o; };
    for (const k in por) { fecha(por[k].total); for (const m in por[k].meses) fecha(por[k].meses[m]); }
    return { meses: ms, rotulos: ms.map(nomeMes), centros: por, classificados };
  }

  // cruza o centro (NBS da nota / fornecedor) com a CATEGORIA do Conta Azul e sugere a troca quando não batem
  // (categoria de outro centro, ou genérica quando existe uma categoria específica do centro).
  function sugestoesCategoria(classificados, regras = {}) {
    const rc = regras.categoria || {};
    const centroCat = cat => rc[cat] || palpiteCentro(cat);
    const usos = {};                                              // tipo|centro → {categoria: n}
    for (const x of classificados) {
      const cat = x.ev.categoria; if (!cat) continue;
      const cc = centroCat(cat); if (!cc) continue;
      const k = `${x.ev.tipo}|${cc}`; (usos[k] = usos[k] || {})[cat] = (usos[k][cat] || 0) + 1;
    }
    const melhor = (tipo, centro) => Object.entries(usos[`${tipo}|${centro}`] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const out = [];
    for (const x of classificados) {
      if (!x.centro || x.origem === 'categoria' || (x.origem === 'palpite' && !x.nota)) continue;   // centro sem base firme: não sugere
      const cat = x.ev.categoria || '', cc = centroCat(cat);
      if (cc === x.centro) continue;
      const sug = melhor(x.ev.tipo, x.centro);
      if (!sug && cc === '') continue;                              // genérica e não há categoria do centro: nada a sugerir
      out.push({ ev: x.ev, centro: x.centro, origem: x.origem, codigo: x.codigo || '', categoriaAtual: cat, centroCategoria: cc, sugerida: sug,
        motivo: cc ? `categoria é de ${CENTROS[cc]}, mas ${x.origem === 'NBS' ? `o NBS ${x.codigo} da nota` : x.nota ? `a ${x.origem} da nota ${x.nota.numero}` : `o ${x.origem}`} indica ${CENTROS[x.centro]}`
          : `categoria genérica; ${x.origem === 'NBS' ? `NBS ${x.codigo}` : x.nota ? `a ${x.origem} da nota ${x.nota.numero}` : x.origem} indica ${CENTROS[x.centro]}` });
    }
    return out;
  }

  const variacao = (a, b) => ({ valor: r2(a - b), pct: b ? r2((a - b) / Math.abs(b) * 100) : null });

  const api = { norm, dt, meses, nomeMes, periodoAnterior, anoAnterior, presetPeriodo, GRUPOS, LINHAS_DRE, palpiteGrupo, grupoDe, chaveCat,
    naDRE, montarDRE, dreMensal, despesasMensais, fluxoCaixa, saldoEm, balanco, variacao, somarDias,
    CENTROS, palpiteCentro, centroDe, centroCusto, sugestoesCategoria };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Relatorios = api;
})(this);
