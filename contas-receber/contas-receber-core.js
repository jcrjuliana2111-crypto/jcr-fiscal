// Regras do "Contas a receber" (sem tela): leitura das notas emitidas (XML de NFS-e/NF-e e planilhas)
// e conciliação com as contas a receber do Conta Azul. Usado pela página (window.ContasReceber) e pelos testes.
(function (root) {
  const CP = root.ContasPagar || (typeof require !== 'undefined' ? require('../contas-pagar/contas-pagar-core.js') : null);
  const { norm, valor, data, dias, mesmoCredor } = CP;
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const soDig = s => String(s ?? '').replace(/\D/g, '');

  // ---------- XML (sem depender do navegador): pega o texto da 1ª tag com um dos nomes, ignorando prefixo ----------
  const semCdata = t => String(t ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  const desfazEnt = t => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  function tag(xml, ...nomes) {
    for (const n of nomes) {
      const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`).exec(xml || '');
      if (m && !/<\w/.test(semCdata(m[1]))) return desfazEnt(semCdata(m[1]));
    }
    return '';
  }
  function bloco(xml, ...nomes) {
    for (const n of nomes) {
      const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`).exec(xml || '');
      if (m) return m[1];
    }
    return '';
  }
  function blocos(xml, nome) {
    // XML diferencia maiúsculas: "infNFSe" (nacional) ≠ "InfNfse" (prefeituras)
    const re = new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>[\\s\\S]*?</(?:\\w+:)?${nome}>`, 'g');
    return String(xml || '').match(re) || [];
  }
  const nota = o => ({ tipo: o.tipo, numero: String(o.numero || '').replace(/^0+(?=\d)/, ''), emissao: data(String(o.emissao || '').slice(0, 10)),
    tomador: String(o.tomador || '').trim(), documento: soDig(o.documento), valor: r2(valor(o.valor)), liquido: r2(valor(o.liquido || o.valor)),
    descricao: String(o.descricao || '').trim().slice(0, 300), cancelada: !!o.cancelada, chave: o.chave || '' });

  // Um arquivo XML pode ter uma nota (NF-e, NFS-e Nacional) ou várias (lote ABRASF das prefeituras)
  function lerXML(xml) {
    const t = String(xml || '');
    const notas = [];
    // NF-e (modelo 55/65)
    for (const b of blocos(t, 'infNFe')) {
      const dest = bloco(b, 'dest'), tot = bloco(b, 'ICMSTot');
      notas.push(nota({ tipo: 'NF-e', numero: tag(b, 'nNF'), emissao: tag(b, 'dhEmi', 'dEmi'), tomador: tag(dest, 'xNome'), documento: tag(dest, 'CNPJ', 'CPF'),
        valor: tag(tot, 'vNF'), descricao: tag(bloco(b, 'det'), 'xProd'), chave: (/Id="NFe(\d{44})"/.exec(b) || [])[1] || '' }));
    }
    if (notas.length) return notas;
    // NFS-e do Emissor Nacional (padrão nacional)
    for (const b of blocos(t, 'infNFSe')) {
      const dps = bloco(b, 'infDPS') || b, toma = bloco(dps, 'toma'), vals = bloco(b, 'valores');
      notas.push(nota({ tipo: 'NFS-e Nacional', numero: tag(b, 'nNFSe'), emissao: tag(dps, 'dhEmi') || tag(b, 'dhProc'), tomador: tag(toma, 'xNome'),
        documento: tag(toma, 'CNPJ', 'CPF'), valor: tag(bloco(dps, 'vServPrest') || dps, 'vServ') || tag(vals, 'vBC'), liquido: tag(vals, 'vLiq'),
        descricao: tag(dps, 'xDescServ') }));
    }
    if (notas.length) return notas;
    // NFS-e das prefeituras (ABRASF e variações): uma por <InfNfse>
    const cancelados = new Set(blocos(t, 'NfseCancelamento').concat(blocos(t, 'CancelamentoNfse')).map(c => tag(c, 'Numero')));
    for (const b of blocos(t, 'InfNfse').concat(blocos(t, 'infNfse'))) {
      const toma = bloco(b, 'TomadorServico', 'Tomador', 'DadosTomador'), vals = bloco(b, 'ValoresNfse') + bloco(b, 'Valores');
      const numero = tag(b, 'Numero');
      notas.push(nota({ tipo: 'NFS-e', numero, emissao: tag(b, 'DataEmissao', 'DataEmissaoNfse', 'Competencia'), tomador: tag(toma, 'RazaoSocial', 'NomeRazaoSocial', 'Nome'),
        documento: tag(bloco(toma, 'CpfCnpj', 'IdentificacaoTomador') || toma, 'Cnpj', 'Cpf'), valor: tag(vals, 'ValorServicos', 'BaseCalculo'),
        liquido: tag(vals, 'ValorLiquidoNfse'), descricao: tag(b, 'Discriminacao'), cancelada: cancelados.has(numero) || /<(?:\w+:)?(SituacaoNfse|Situacao)>\s*2\s*</i.test(b) }));
    }
    return notas;
  }

  // ---------- planilha / relatório da prefeitura ou do Emissor Nacional (linhas = array de arrays) ----------
  const COLUNAS = [
    ['numero', /^(n[uú]mero|n[º°o]\.?)\s*(da\s*)?(nota|nfs-?e|nf)?$|n[uú]mero\s*(da\s*)?(nota|nfs-?e|nf)|^nota$|^nfs-?e$|^n[º°o]\.?\s*nfs/],
    ['emissao', /emiss[aã]o|emitid|data\s*(da\s*)?(nota|nfs)|^data$|compet[eê]ncia/],
    ['documento', /cpf.?\/?.?cnpj|cnpj|cpf|documento/],
    ['tomador', /tomador|cliente|raz[aã]o\s*social|^nome|destinat/],
    ['liquido', /l[ií]quid/],
    ['valor', /valor\s*(dos?\s*)?(servi[cç]os?|total|bruto|da nota|nf)|^valor$|^total$/],
    ['situacao', /situa[cç][aã]o|status|cancel/],
    ['descricao', /discrimina|descri[cç][aã]o|servi[cç]o prestado/],
  ];
  function lerPlanilha(linhas) {
    const rows = (linhas || []).map(l => (l || []).map(c => (c instanceof Date ? c : c == null ? '' : String(c).trim())));
    const n0 = c => norm(c instanceof Date ? '' : c);
    const iTit = rows.findIndex(l => l.filter(c => c !== '').length >= 3 && l.some(c => /nota|nfs|n[uú]mero|n[º°o]/i.test(n0(c))) && l.some(c => /valor|total/i.test(n0(c))));
    if (iTit < 0) return { notas: [], colunas: {}, avisos: ['Não achei a linha de títulos (precisa ter número da nota e valor).'] };
    const tit = rows[iTit].map(n0), col = {};
    for (const [k, re] of COLUNAS) {
      const i = tit.findIndex((t, j) => t && re.test(t) && !Object.values(col).includes(j));
      if (i >= 0) col[k] = i;
    }
    const avisos = [];
    if (col.valor == null && col.liquido == null) avisos.push('Coluna de valor não encontrada.');
    if (col.tomador == null && col.documento == null) avisos.push('Coluna do tomador (cliente) não encontrada.');
    const notas = [];
    for (const l of rows.slice(iTit + 1)) {
      const g = k => (col[k] != null ? l[col[k]] : '');
      const num = String(g('numero') || '').trim();
      if (!num || /^total/i.test(num)) continue;
      const em = g('emissao');
      notas.push(nota({ tipo: 'planilha', numero: num, emissao: em instanceof Date ? data(em) : data(String(em).slice(0, 10)), tomador: g('tomador'), documento: g('documento'),
        valor: g('valor') !== '' ? g('valor') : g('liquido'), liquido: g('liquido') || g('valor'), descricao: g('descricao'), cancelada: /cancel/i.test(String(g('situacao'))) }));
    }
    const colunas = Object.fromEntries(Object.entries(col).map(([k, i]) => [k, rows[iTit][i]]));
    return { notas, colunas, avisos };
  }

  // ---------- conciliação ----------
  // contas: as do Conta Azul { id, cliente, documento, valor (em aberto), total, vencimento, competencia, descricao, criado_em, status }
  // Cada nota casa com no máximo uma conta: mesmo cliente (nome parecido ou mesmo CNPJ/CPF), valor bruto ou líquido igual
  // e datas próximas (competência no mês da emissão ou vencimento até 120 dias depois). O número da nota na descrição desempata.
  const JANELA = 120;
  function conciliar(notas, contas, vinculos = {}) {
    const usadas = new Set(), linhas = [];
    const validas = (notas || []).filter(n => !n.cancelada);
    const chave = n => `${n.documento || norm(n.tomador)}|${n.numero}`;
    const mesmoCliente = (n, c) => (n.documento && c.documento && soDig(c.documento) === n.documento) || mesmoCredor(c.cliente, n.tomador);
    const temNumero = (n, c) => n.numero && new RegExp(`(^|\\D)0*${n.numero}(\\D|$)`).test(String(c.descricao || ''));
    const pontos = (n, c) => {
      if (!mesmoCliente(n, c)) return -1;
      const v = r2(c.total || c.valor), okValor = v === n.valor || v === n.liquido;
      const doc = c.competencia || c.vencimento, d = n.emissao && doc ? dias(n.emissao, doc) : 0;
      const mesmoMes = n.emissao && c.competencia && n.emissao.slice(0, 7) === c.competencia.slice(0, 7);
      const perto = mesmoMes || (n.emissao && c.vencimento && dias(n.emissao, c.vencimento) >= -15 && dias(n.emissao, c.vencimento) <= JANELA);
      if (okValor && (perto || temNumero(n, c))) return 100 + (temNumero(n, c) ? 50 : 0) - Math.min(Math.abs(d), 99);
      if (temNumero(n, c)) return 40;                                     // número da nota na descrição, valor diferente
      return -1;
    };
    // vínculos feitos à mão (nota → conta) primeiro
    const porChave = new Map(validas.map(n => [chave(n), n]));
    for (const [k, id] of Object.entries(vinculos || {})) {
      const n = porChave.get(k), c = (contas || []).find(x => x.id === id);
      if (n && c && !usadas.has(c.id)) { usadas.add(c.id); linhas.push({ tipo: 'conciliada', nota: n, conta: c, manual: true }); porChave.delete(k); }
    }
    const resto = [...porChave.values()].sort((a, b) => String(a.emissao).localeCompare(String(b.emissao)));
    for (const n of resto) {
      let melhor = null, mp = -1;
      for (const c of contas || []) { if (usadas.has(c.id)) continue; const p = pontos(n, c); if (p > mp) { mp = p; melhor = c; } }
      if (melhor && mp >= 0) {
        usadas.add(melhor.id);
        const dif = r2(r2(melhor.total || melhor.valor) - n.valor);
        linhas.push({ tipo: 'conciliada', nota: n, conta: melhor, aviso: mp < 100 ? `valor diferente: nota ${n.valor.toFixed(2)} × Conta Azul ${r2(melhor.total || melhor.valor).toFixed(2)}` : (dif && r2(melhor.total || melhor.valor) === n.liquido ? 'Conta Azul com o valor líquido (retenções)' : '') });
      } else linhas.push({ tipo: 'faltante', nota: n });
    }
    for (const c of contas || []) if (!usadas.has(c.id)) linhas.push({ tipo: 'sem_nota', conta: c });
    const canceladas = (notas || []).filter(n => n.cancelada).length;
    const soma = t => r2(linhas.filter(l => l.tipo === t).reduce((s, l) => s + (l.nota ? l.nota.valor : r2(l.conta.total || l.conta.valor)), 0));
    return { linhas, resumo: { notas: validas.length, canceladas, conciliadas: linhas.filter(l => l.tipo === 'conciliada').length,
      faltantes: linhas.filter(l => l.tipo === 'faltante').length, semNota: linhas.filter(l => l.tipo === 'sem_nota').length,
      valorFaltantes: soma('faltante'), valorSemNota: soma('sem_nota') }, chave };
  }

  // junta notas novas às já importadas (sem duplicar a mesma nota do mesmo tomador)
  function juntarNotas(antigas, novas) {
    const k = n => `${n.tipo === 'NF-e' ? 'nfe' : 'nfs'}|${n.documento || norm(n.tomador)}|${n.numero}`;
    const m = new Map((antigas || []).map(n => [k(n), n]));
    let novasQtd = 0;
    for (const n of novas || []) { if (!m.has(k(n))) novasQtd++; m.set(k(n), { ...m.get(k(n)), ...n }); }
    return { notas: [...m.values()], novas: novasQtd };
  }

  // sugestão para lançar a nota faltante no Conta Azul
  function sugestao(n, prazoDias = 30) {
    const venc = n.emissao ? CP.data(new Date(Date.parse(n.emissao + 'T12:00:00') + prazoDias * 864e5)) : '';
    return { descricao: `${n.tipo === 'NF-e' ? 'NF-e' : 'NFS-e'} ${n.numero} - ${n.tomador}`.slice(0, 200), valor: n.liquido || n.valor,
      competencia: n.emissao, vencimento: venc, observacao: n.descricao ? `Nota ${n.numero}: ${n.descricao}`.slice(0, 200) : '' };
  }

  const api = { lerXML, lerPlanilha, conciliar, juntarNotas, sugestao, tag };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ContasReceber = api;
})(typeof window !== 'undefined' ? window : globalThis);
