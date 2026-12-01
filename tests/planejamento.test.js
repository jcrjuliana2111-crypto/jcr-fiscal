// node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const P = require('../reforma/planejamento-core.js');

const ref = { cbs: 8.8, ibs_uf: 17.7, ibs_mun: 0 };

test('presunção com o acréscimo da LC 224/2025 só sobre o que passa de R$ 5 milhões', () => {
  assert.strictEqual(P.basePresumida(1000000, 32), 320000);
  // 5 mi × 32% + 1 mi × 35,2%
  assert.strictEqual(Math.round(P.basePresumida(6000000, 32)), 1600000 + 352000);
  assert.strictEqual(P.basePresumida(6000000, 32, false), 1920000);
});

test('IRPJ com adicional acima de R$ 240 mil e CSLL de 9%', () => {
  assert.strictEqual(P.irpj(200000), 30000);
  assert.strictEqual(P.irpj(340000), 51000 + 10000);
  assert.strictEqual(P.csll(100000), 9000);
});

test('IBS/CBS de 2027: CBS referência − 0,1 e IBS 0,1%', () => {
  const a = P.aliquotaIbsCbs(2027, ref);
  assert.strictEqual(a.cbs, 8.7);
  assert.strictEqual(a.ibs, 0.1);
  assert.strictEqual(a.total, 8.8);
});

test('regime regular: débito menos crédito, exportação fora da base', () => {
  const r = P.ibsCbsRegular({ receita: 1000000, exportacao_pct: 10, compras_regular: 400000 }, { total: 10 });
  assert.strictEqual(r.debito, 90000);
  assert.strictEqual(r.credito, 40000);
  assert.strictEqual(r.liquido, 50000);
});

test('retenção de 10% nos dividendos só acima de R$ 50 mil por sócio no mês', () => {
  assert.strictEqual(P.retencaoDividendos(1200000, 2).retem, false); // 50 mil/mês cada
  const d = P.retencaoDividendos(1300000, 2);
  assert.strictEqual(d.retem, true);
  assert.strictEqual(d.irrf, 130000);
});

test('comparação completa: Simples no DAS e por fora, Presumido e Real', () => {
  const e = { receita: 1200000, atividade: 'comercio', anexo: 'I', b2b_pct: 80, compras_regular: 700000, compras_simples: 50000,
    das_12m: 110000, pis_cofins_das: 44000, folha: 120000, encargos_pct: 28.8, prolabore: 60000, outras_despesas: 100000,
    icms_iss_pct: 4, socios: 2, patrimonio_liquido: 500000, tjlp_pct: 6 };
  const c = P.comparar(e, { ano: 2027, ref });
  assert.deepStrictEqual(c.regimes.map(r => r.regime), ['Simples — IBS/CBS no DAS', 'Simples — IBS/CBS por fora (híbrido)', 'Lucro Presumido', 'Lucro Real']);
  const das = c.regimes[0], hib = c.regimes[1];
  assert.strictEqual(das.total, 110000);
  // por fora: DAS sem PIS/COFINS (66 mil) + CBS/IBS líquido (1,2 mi × 8,8% − 700 mil × 8,8%)
  assert.strictEqual(hib.total, 66000 + 44000);
  assert.ok(c.estrategias.length >= 3);
  assert.ok(c.regimes.every(r => Number.isFinite(r.total)));
});

test('sem DAS informado, compara só Presumido e Real', () => {
  const c = P.comparar({ receita: 500000, atividade: 'servicos', folha: 0, socios: 1 }, { ano: 2027, ref });
  assert.deepStrictEqual(c.regimes.map(r => r.regime), ['Lucro Presumido', 'Lucro Real']);
});
