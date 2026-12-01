/*
 * Planejamento tributário anual: Simples (IBS/CBS no DAS ou por fora) x Lucro Presumido x Lucro Real.
 * Funções puras (sem tela), testadas em tests/planejamento.test.js.
 *
 * Base legal usada (conferir antes de entregar ao cliente):
 *  - LC 214/2025: CBS/IBS. Em 2027–2028 PIS/COFINS extintos, CBS = referência − 0,1 ponto; IBS 0,1%.
 *    ICMS e ISS seguem até 2028. Não cumulatividade ampla: crédito do que foi cobrado nas compras.
 *  - Simples: fora do DAS (regime regular) o cliente B2B credita a CBS/IBS cheia; dentro do DAS só o valor
 *    pago no DAS. Opção/desistência para 2027: Resolução CGSN 194/2026 (desistência até 20/12/2026).
 *  - Lucro Presumido: IRPJ 15% + adicional 10% sobre a base acima de R$ 240 mil/ano; CSLL 9%.
 *    LC 224/2025: +10% nos percentuais de presunção sobre a parcela da receita acima de R$ 5 milhões no ano.
 *  - Lucro Real: IRPJ 15% + adicional 10%; CSLL 9% sobre o lucro ajustado. JCP dedutível; IRRF do JCP 17,5% (LC 224/2025).
 *  - Lei 15.270/2025: IRRF de 10% sobre o total de lucros pagos pela mesma empresa à mesma pessoa física
 *    acima de R$ 50 mil no mês (a partir de 2026); IRPF mínimo para rendas acima de R$ 600 mil/ano.
 * As alíquotas de referência de CBS/IBS ainda são estimativas (editáveis), como no simulador da Reforma.
 */
(function (root) {
  const Reforma = (typeof module !== 'undefined' && module.exports) ? require('./reforma-core.js') : root.Reforma;

  // Percentuais de presunção (IRPJ / CSLL) por atividade — art. 15 e 20 da Lei 9.249/1995
  const ATIVIDADES = {
    comercio:     { nome: 'Comércio ou indústria', irpj: 8, csll: 12 },
    transp_carga: { nome: 'Transporte de cargas', irpj: 8, csll: 12 },
    transp_pass:  { nome: 'Transporte de passageiros', irpj: 16, csll: 12 },
    hospitalar:   { nome: 'Serviços hospitalares (com requisitos)', irpj: 8, csll: 12 },
    revenda_comb: { nome: 'Revenda de combustíveis', irpj: 1.6, csll: 12 },
    servicos:     { nome: 'Prestação de serviços em geral', irpj: 32, csll: 32 },
    servicos_ate120: { nome: 'Serviços (exceto profissão regulamentada) com receita até R$ 120 mil/ano', irpj: 16, csll: 32 },
  };

  const LIMITE_LC224 = 5000000;       // receita anual acima da qual a presunção sobe 10%
  const ADICIONAL_LIMITE_ANO = 240000; // base do IRPJ acima disso paga adicional de 10%
  const LIMITE_DIVIDENDO_MES = 50000;  // Lei 15.270/2025: por empresa e por sócio, no mês

  const arred = (v, c = 2) => { const m = 10 ** c; return Math.round((+v || 0) * m + Number.EPSILON * m) / m; };
  const pos = v => Math.max(0, +v || 0);

  // Presunção com o acréscimo da LC 224/2025 sobre a parcela da receita acima de R$ 5 milhões
  function basePresumida(receita, percentual, aplicarLc224 = true) {
    const r = pos(receita);
    if (!aplicarLc224 || r <= LIMITE_LC224) return r * percentual / 100;
    return LIMITE_LC224 * percentual / 100 + (r - LIMITE_LC224) * percentual * 1.1 / 100;
  }

  const irpj = base => pos(base) * 0.15 + pos(base - ADICIONAL_LIMITE_ANO) * 0.10;
  const csll = base => pos(base) * 0.09;

  // CBS + IBS do ano em % (alíquota nominal, antes de redução da atividade)
  function aliquotaIbsCbs(ano, ref) {
    const a = Reforma.aliquotasAno(ano, ref);
    return { cbs: a.cbs, ibs: arred(a.ibs_uf + a.ibs_mun, 4), total: arred(a.cbs + a.ibs_uf + a.ibs_mun, 4), regras: a.regras };
  }

  // CBS/IBS no regime regular: débito sobre receita tributada − crédito das compras
  function ibsCbsRegular(e, aliq) {
    const red = pos(e.reducao_pct) / 100;
    const base = pos(e.receita) * (1 - pos(e.exportacao_pct) / 100);
    const debito = base * aliq.total / 100 * (1 - red);
    const credito = pos(e.compras_regular) * aliq.total / 100 + pos(e.compras_simples) * pos(e.credito_simples_pct) / 100;
    return { debito, credito, liquido: pos(debito - credito), saldo_credor: pos(credito - debito) };
  }

  // Encargos da folha fora do Simples (INSS patronal + RAT + terceiros) e INSS patronal do pró-labore (20%)
  const encargosFolha = e => pos(e.folha) * pos(e.encargos_pct) / 100 + pos(e.prolabore) * 0.20;

  // Lucro antes de IRPJ/CSLL, igual nos três regimes exceto pelos tributos que cada um paga
  function lucroOperacional(e, tributosSobreReceita, encargos) {
    return pos(e.receita) - pos(e.compras_regular) - pos(e.compras_simples) - pos(e.outras_despesas)
      - pos(e.folha) - pos(e.prolabore) - encargos - tributosSobreReceita;
  }

  // IRRF da Lei 15.270/2025 se a distribuição mensal por sócio passar de R$ 50 mil (10% sobre o total)
  function retencaoDividendos(lucroDistribuivel, socios) {
    const n = Math.max(1, Math.round(+socios || 1));
    const porSocioMes = pos(lucroDistribuivel) / 12 / n;
    const retem = porSocioMes > LIMITE_DIVIDENDO_MES;
    return { por_socio_mes: porSocioMes, retem, irrf: retem ? pos(lucroDistribuivel) * 0.10 : 0 };
  }

  function montar(nome, e, p) {
    const tributos = p.sobre_receita + p.irpj + p.csll + p.encargos + (p.das || 0);
    const lucro = lucroOperacional(e, p.sobre_receita + (p.das || 0), p.encargos);
    const lucroLiquido = lucro - p.irpj - p.csll;
    const div = retencaoDividendos(lucroLiquido, e.socios);
    return {
      regime: nome, ...p, total: tributos,
      carga_pct: e.receita ? tributos / e.receita * 100 : 0,
      lucro_antes_ir: lucro, lucro_liquido: lucroLiquido, dividendos: div,
    };
  }

  function comparar(e, opts = {}) {
    const ano = opts.ano || 2027;
    const aliq = aliquotaIbsCbs(ano, opts.ref);
    const ativ = ATIVIDADES[e.atividade] || ATIVIDADES.servicos;
    const icmsIss = pos(e.receita) * pos(e.icms_iss_pct) / 100;
    const reg = ibsCbsRegular(e, aliq);
    const encFora = encargosFolha(e);
    const out = [];

    // Simples: DAS real dos últimos 12 meses (PGDAS-D). CPP já está no DAS, exceto Anexo IV.
    if (pos(e.das_12m) > 0) {
      const encSimples = e.anexo === 'IV' ? encFora : 0;
      const parcelaCbs = Math.min(pos(e.pis_cofins_das), pos(e.das_12m));
      out.push(montar('Simples — IBS/CBS no DAS', e, { das: pos(e.das_12m), sobre_receita: 0, irpj: 0, csll: 0, encargos: encSimples,
        credito_cliente: parcelaCbs * pos(e.b2b_pct) / 100 }));
      out.push(montar('Simples — IBS/CBS por fora (híbrido)', e, { das: pos(e.das_12m) - parcelaCbs, sobre_receita: reg.liquido, irpj: 0, csll: 0, encargos: encSimples,
        credito_cliente: reg.debito * pos(e.b2b_pct) / 100 }));
    }

    // Lucro Presumido
    const bIr = basePresumida(e.receita, ativ.irpj, opts.lc224 !== false);
    const bCs = basePresumida(e.receita, ativ.csll, opts.lc224 !== false);
    out.push(montar('Lucro Presumido', e, { sobre_receita: reg.liquido + icmsIss, irpj: irpj(bIr), csll: csll(bCs), encargos: encFora,
      credito_cliente: reg.debito * pos(e.b2b_pct) / 100, base_irpj: bIr, base_csll: bCs }));

    // Lucro Real (sem JCP; o JCP aparece como estratégia)
    const lucroReal = lucroOperacional(e, reg.liquido + icmsIss, encFora);
    out.push(montar('Lucro Real', e, { sobre_receita: reg.liquido + icmsIss, irpj: irpj(lucroReal), csll: csll(lucroReal), encargos: encFora,
      credito_cliente: reg.debito * pos(e.b2b_pct) / 100, base_irpj: pos(lucroReal) }));

    out.forEach(r => { r.total = arred(r.total); r.carga_pct = arred(r.carga_pct, 2); });
    const melhor = out.reduce((a, b) => (b.total < a.total ? b : a), out[0]);
    return { ano, aliquotas: aliq, regimes: out, melhor: melhor.regime, estrategias: estrategias(e, out, aliq) };
  }

  // Juros sobre capital próprio no Lucro Real: dedutível (34%) com IRRF de 17,5% no sócio
  function jcp(e, lucroReal) {
    const limiteTjlp = pos(e.patrimonio_liquido) * pos(e.tjlp_pct) / 100;
    const valor = Math.min(limiteTjlp, pos(lucroReal) * 0.5);
    return { valor, economia: valor * 0.34 - valor * 0.175 };
  }

  function estrategias(e, regimes, aliq) {
    const s = [];
    const por = n => regimes.find(r => r.regime === n);
    const das = por('Simples — IBS/CBS no DAS'), hib = por('Simples — IBS/CBS por fora (híbrido)');
    const pres = por('Lucro Presumido'), real = por('Lucro Real');
    const ordem = [...regimes].sort((a, b) => a.total - b.total);
    if (ordem.length > 1) s.push(`Menor carga estimada: ${ordem[0].regime}, ${fmt(ordem[1].total - ordem[0].total)} a menos por ano que ${ordem[1].regime}.`);
    if (das && hib) {
      const dif = hib.total - das.total;
      if (dif <= 0) s.push('Simples: pagar IBS/CBS por fora sai igual ou mais barato que no DAS, e os clientes que são empresas passam a aproveitar o crédito cheio.');
      else if (pos(e.b2b_pct) >= 60 && hib.credito_cliente - das.credito_cliente >= dif) s.push(`Simples: por fora custa ${fmt(dif)} a mais, mas os clientes empresas ganham ${fmt(hib.credito_cliente - das.credito_cliente)} de crédito. Compensa se a diferença couber no preço.`);
      else s.push(`Simples: manter IBS/CBS dentro do DAS. Por fora custaria ${fmt(dif)} a mais por ano.`);
    }
    if (e.anexo === 'V' && pos(e.receita) > 0) {
      const fator = (pos(e.folha) + pos(e.prolabore) + encargosFolha(e)) / pos(e.receita) * 100;
      if (fator < 28) s.push(`Fator R em ${fator.toFixed(1).replace('.', ',')}%: com folha e pró-labore somando 28% da receita, a atividade passa do Anexo V para o III. Simular o aumento do pró-labore.`);
    }
    if (pres && pos(e.receita) > LIMITE_LC224) s.push('Receita acima de R$ 5 milhões: no Presumido, a presunção sobe 10% sobre o excedente (LC 224/2025). Comparar com o Real com mais atenção.');
    if (real && pres && real.total < pres.total && pos(e.receita) > 0) s.push('Margem baixa ou muita despesa: o Lucro Real tende a ser melhor porque o IRPJ/CSLL incide sobre o lucro efetivo.');
    if (real) {
      const j = jcp(e, real.base_irpj);
      if (j.valor > 0) s.push(`Juros sobre capital próprio (só no Real): até ${fmt(j.valor)} no ano, economia líquida estimada de ${fmt(j.economia)} (dedução de 34% menos IRRF de 17,5%).`);
    }
    const melhor = ordem[0];
    if (melhor && melhor.dividendos.retem) s.push(`Distribuição de lucros: cerca de ${fmt(melhor.dividendos.por_socio_mes)} por sócio/mês passa de R$ 50 mil e gera IRRF de 10% sobre o total. Planejar o calendário de distribuição e o pró-labore; conferir o IRPF mínimo (rendas acima de R$ 600 mil/ano).`);
    if (pos(e.st_monofasico_pct) > 0) s.push('Receitas com ICMS-ST ou PIS/COFINS monofásico: no Simples, segregar no PGDAS-D para não pagar de novo dentro do DAS.');
    if (pos(e.exportacao_pct) > 0) s.push('Exportação não paga CBS/IBS e mantém o crédito das compras: no regime regular o crédito acumulado pode ser ressarcido.');
    if (pos(e.reducao_pct) > 0) s.push(`Atividade com redução de ${e.reducao_pct}% de CBS/IBS: conferir a cClassTrib na aba de tabelas da Reforma.`);
    s.push('ICMS: verificar benefícios fiscais do estado (crédito presumido, redução de base) para a atividade e as operações interestaduais.');
    return s;
  }

  const fmt = v => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');

  const api = { ATIVIDADES, LIMITE_LC224, basePresumida, irpj, csll, aliquotaIbsCbs, ibsCbsRegular, retencaoDividendos, jcp, comparar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planejamento = api;
})(typeof window !== 'undefined' ? window : globalThis);
