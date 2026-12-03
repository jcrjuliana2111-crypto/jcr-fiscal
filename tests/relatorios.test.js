// node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const R = require('../relatorios/relatorios-core.js');

const ev = (id, tipo, categoria, o) => ({ id, tipo, categoria, descricao: '', contato: '', vencimento: '2026-09-10', competencia: '', dataPagamento: '', total: 0, aberto: 0, pago: 0, ...o });
const base = [
  ev('r1', 'receber', 'Vendas de serviços', { competencia: '2026-09-05', total: 10000, pago: 10000, dataPagamento: '2026-09-12' }),
  ev('r2', 'receber', 'Vendas de serviços', { competencia: '2026-09-20', vencimento: '2026-10-20', total: 5000, aberto: 5000 }),
  ev('d1', 'pagar', 'Simples Nacional', { competencia: '2026-09-30', vencimento: '2026-10-20', total: 900, aberto: 900 }),
  ev('d2', 'pagar', 'Medicamentos', { competencia: '2026-09-10', total: 3000, pago: 3000, dataPagamento: '2026-09-15' }),
  ev('d3', 'pagar', 'Folha de pagamento', { competencia: '2026-09-30', vencimento: '2026-10-05', total: 4000, pago: 4000, dataPagamento: '2026-10-05' }),
  ev('d4', 'pagar', 'Tarifas bancárias', { competencia: '2026-09-02', total: 100, pago: 100, dataPagamento: '2026-09-02' }),
  ev('d5', 'pagar', 'Empréstimo capital de giro', { competencia: '2026-09-21', total: 2000, pago: 2000, dataPagamento: '2026-09-21' })
];

test('períodos: anterior e ano anterior', () => {
  assert.deepStrictEqual(R.periodoAnterior('2026-09-01', '2026-09-30'), { de: '2026-08-01', ate: '2026-08-31' });
  assert.deepStrictEqual(R.periodoAnterior('2026-07-01', '2026-09-30'), { de: '2026-04-01', ate: '2026-06-30' });
  assert.deepStrictEqual(R.periodoAnterior('2026-09-10', '2026-09-19'), { de: '2026-08-31', ate: '2026-09-09' });
  assert.deepStrictEqual(R.anoAnterior('2024-02-01', '2024-02-29'), { de: '2023-02-01', ate: '2023-02-28' });
  assert.deepStrictEqual(R.presetPeriodo('trimestre', '2026-10-26'), { de: '2026-10-01', ate: '2026-12-31' });
});

test('palpite de grupo pela categoria', () => {
  assert.strictEqual(R.palpiteGrupo('Simples Nacional', 'pagar'), 'deducoes');
  assert.strictEqual(R.palpiteGrupo('Folha de pagamento', 'pagar'), 'pessoal');
  assert.strictEqual(R.palpiteGrupo('Medicamentos', 'pagar'), 'custos');
  assert.strictEqual(R.palpiteGrupo('Tarifas bancárias', 'pagar'), 'despFinanceiras');
  assert.strictEqual(R.palpiteGrupo('Empréstimo capital de giro', 'pagar'), 'fora');
  assert.strictEqual(R.palpiteGrupo('Aluguel', 'pagar'), 'administrativas');
  assert.strictEqual(R.palpiteGrupo('Rendimentos de aplicação', 'receber'), 'recFinanceiras');
  assert.strictEqual(R.palpiteGrupo('Resgate de aplicação', 'receber'), 'fora');
  assert.strictEqual(R.palpiteGrupo('Juros recebidos', 'receber'), 'recFinanceiras');
});

test('DRE por competência e por caixa', () => {
  const c = R.montarDRE(base, {}, '2026-09-01', '2026-09-30', 'competencia');
  assert.deepStrictEqual([c.receitaBruta, c.receitaLiquida, c.lucroBruto, c.resultadoOperacional, c.resultadoFinanceiro, c.resultadoLiquido],
    [15000, 14100, 11100, 7100, -100, 7000]);
  assert.strictEqual(c.grupos.fora.total, 2000); // empréstimo não entra no resultado
  const k = R.montarDRE(base, {}, '2026-09-01', '2026-09-30', 'caixa');
  assert.deepStrictEqual([k.receitaBruta, k.lucroBruto, k.resultadoLiquido], [10000, 7000, 6900]); // folha paga em outubro
  // mapa manual muda o grupo
  const m = R.montarDRE(base, { 'pagar|Medicamentos': 'administrativas' }, '2026-09-01', '2026-09-30', 'competencia');
  assert.deepStrictEqual([m.lucroBruto, m.resultadoLiquido], [14100, 7000]);
});

test('fluxo de caixa: realizado, previsto, atraso e saldo', () => {
  const f = R.fluxoCaixa(base, '2026-09-01', '2026-10-31', 1000, '2026-10-26', false);
  assert.deepStrictEqual(f.linhas.map(l => [l.periodo, l.entradas, l.saidas, l.entradasPrev, l.saidasPrev, l.saldoFinal]), [
    ['2026-09', 10000, 5100, 0, 0, 5900],
    ['2026-10', 0, 4000, 5000, 900, 6000]]);
  assert.deepStrictEqual([f.atrasoReceber, f.atrasoPagar], [5000, 900]);
});

test('saldo numa data e balanço gerencial', () => {
  // saldo hoje 7000: em 30/09 era 7000 + 4000 (folha paga em 05/10) = 11000
  assert.strictEqual(R.saldoEm(base, 7000, '2026-09-30', '2026-10-26'), 11000);
  const b = R.balanco(base, 7000, '2026-09-30', '2026-10-26');
  assert.deepStrictEqual([b.disponivel, b.receberAVencer, b.pagarAVencer, b.pagarVencido, b.ativo, b.passivo, b.pl],
    [11000, 5000, 4900, 0, 16000, 4900, 11100]);
  assert.deepStrictEqual(R.variacao(120, 100), { valor: 20, pct: 20 });
});

test('despesas mês a mês por grupo e categoria', () => {
  const evs = [
    ev('a', 'pagar', 'Folha de pagamento', { competencia: '2026-08-30', total: 4000 }),
    ev('b', 'pagar', 'Folha de pagamento', { competencia: '2026-09-30', total: 4200 }),
    ev('c', 'pagar', 'Aluguel', { competencia: '2026-09-05', total: 1000 }),
    ev('d', 'pagar', 'Empréstimo capital de giro', { competencia: '2026-09-21', total: 2000 }),
    ev('e', 'receber', 'Vendas', { competencia: '2026-09-21', total: 9000 })
  ];
  const d = R.despesasMensais(evs, {}, '2026-08-01', '2026-09-30', 'competencia');
  assert.deepStrictEqual(d.meses, ['2026-08', '2026-09']);
  assert.deepStrictEqual(d.grupos.pessoal.porMes, [4000, 4200]);
  assert.deepStrictEqual(d.grupos.administrativas.categorias.Aluguel, [0, 1000]);
  assert.deepStrictEqual(d.totalPorMes, [4000, 5200]); // empréstimo (fora da DRE) não soma
  assert.deepStrictEqual(d.grupos.fora.porMes, [0, 2000]);
});

test('centro de custo: receita pelo NBS da nota, despesa por fornecedor/categoria, palpite e "a classificar"', () => {
  const R = require('../relatorios/relatorios-core.js');
  const notas = [{ numero: '30', nbs: '123012100', descricao: 'Serviço' }, { numero: '31', nbs: '', codServico: '04.03', descricao: 'Atendimento domiciliar' }];
  const ctx = { notasPorNumero: new Map(notas.map(n => [n.numero, n])), notaDaConta: new Map(),
    regras: { nbs: { '123012100': 'ambulancia' }, contato: { 'posto shell': 'ambulancia' }, categoria: { 'Material médico': 'homecare' } } };
  const ev = [
    { id: 'r1', tipo: 'receber', referencia: '030', descricao: '', contato: 'Hospital', categoria: 'Receita', competencia: '2026-11-05', vencimento: '2026-11-20', dataPagamento: '2026-11-20', total: 1000, pago: 1000, aberto: 0 },
    { id: 'r2', tipo: 'receber', referencia: '', descricao: 'NFS-e 31 - Fulano', contato: 'Fulano', categoria: 'Receita', competencia: '2026-11-06', vencimento: '2026-12-06', total: 500, pago: 0, aberto: 500 },
    { id: 'p1', tipo: 'pagar', descricao: 'Combustível', contato: 'Posto Shell', categoria: 'Combustível', competencia: '2026-11-10', vencimento: '2026-11-10', dataPagamento: '2026-11-10', total: 300, pago: 300, aberto: 0 },
    { id: 'p2', tipo: 'pagar', descricao: 'Luvas', contato: 'Dental X', categoria: 'Material médico', competencia: '2026-11-11', vencimento: '2026-11-11', dataPagamento: '2026-11-11', total: 200, pago: 200, aberto: 0 },
    { id: 'p3', tipo: 'pagar', descricao: 'Aluguel', contato: 'Imobiliária', categoria: 'Aluguel', competencia: '2026-11-01', vencimento: '2026-11-05', dataPagamento: '2026-11-05', total: 900, pago: 900, aberto: 0 },
  ];
  assert.deepStrictEqual(ev.map(e => [R.centroDe(e, ctx).centro, R.centroDe(e, ctx).origem]),
    [['ambulancia', 'NBS'], ['homecare', 'discriminação'], ['ambulancia', 'fornecedor'], ['homecare', 'categoria'], ['', '']]);
  const c = R.centroCusto(ev, ctx, '2026-11-01', '2026-12-31', '2026-11-30');
  assert.deepStrictEqual([c.centros.ambulancia.total.entradas, c.centros.ambulancia.total.saidas, c.centros.ambulancia.total.resultado], [1000, 300, 700]);
  assert.deepStrictEqual([c.centros.homecare.total.entradasPrev, c.centros.homecare.total.despesa, c.centros.homecare.meses['2026-12'].entradasPrev], [500, 200, 500]);
  assert.strictEqual(c.centros[''].total.saidas, 900);   // a classificar
});

test('cruza centro do NBS com a categoria do Conta Azul e sugere a troca', () => {
  const R = require('../relatorios/relatorios-core.js');
  const notas = new Map([['1', { numero: '1', nbs: '111' }], ['2', { numero: '2', nbs: '111' }], ['3', { numero: '3', nbs: '222' }]]);
  const ctx = { notasPorNumero: notas, regras: { nbs: { '111': 'ambulancia', '222': 'homecare' } } };
  const base = { tipo: 'receber', competencia: '2026-11-05', vencimento: '2026-11-05', total: 100, pago: 0, aberto: 100, contato: 'X' };
  const ev = [{ ...base, id: 'a', referencia: '1', categoria: 'Receita Remoções' }, { ...base, id: 'b', referencia: '2', categoria: 'Receita Home Care' },
    { ...base, id: 'c', referencia: '3', categoria: 'Receita de serviços' }, { ...base, id: 'd', referencia: '3', categoria: 'Receita Home Care' }];
  const c = R.centroCusto(ev, ctx, '2026-11-01', '2026-11-30', '2026-11-01');
  const s = R.sugestoesCategoria(c.classificados, ctx.regras);
  assert.deepStrictEqual(s.map(x => [x.ev.id, x.categoriaAtual, x.sugerida]), [['b', 'Receita Home Care', 'Receita Remoções'], ['c', 'Receita de serviços', 'Receita Home Care']]);
  assert.match(s[0].motivo, /NBS 111/);
});

test('mesmo código para os dois serviços: separa pela discriminação da nota', () => {
  const R = require('../relatorios/relatorios-core.js');
  assert.deepStrictEqual(['Prestação de Serviços de Ambulância Unimed', 'Serviços Prestados de Home Care - Protocolo 1', 'Serviço de área protegida (ARP) - Dezembro',
    'Prestação de Serviço referente a ALTA realizada saindo do HSL para RESIDÊNCIA', 'atendimento médico pediatra'].map(R.palpiteCentro),
    ['ambulancia', 'homecare', 'ambulancia', 'ambulancia', '']);
  const nota = { numero: '9', codServico: '04.21.01', descricao: 'atendimento médico pediatra' };
  const ctx = { notasPorNumero: new Map([['9', nota]]), regras: { contato: { 'pronto senior': 'homecare' } } };
  const ev = { id: 'x', tipo: 'receber', referencia: '9', contato: 'Pronto Senior', categoria: '', total: 1 };
  assert.deepStrictEqual([R.centroDe(ev, ctx).centro, R.centroDe(ev, ctx).origem], ['homecare', 'cliente']);
});
