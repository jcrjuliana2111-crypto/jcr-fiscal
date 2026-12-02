// node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const P = require('../passivo/passivo-core.js');

const HOJE = '2026-12-01';

test('triagem: passivo abaixo de R$ 100 mil não é viável (modelo Save)', () => {
  const t = P.triagem({ passivo_estimado: 80000 }, []);
  assert.strictEqual(t.resultado, 'nao_viavel');
  assert.ok(t.motivos[0].includes('100.000'));
});

test('triagem: falta de acesso vira pendência, não recusa', () => {
  const t = P.triagem({ passivo_estimado: 500000, sem_acesso_estadual: true, edital_simples: true }, []);
  assert.strictEqual(t.resultado, 'pendencia');
  assert.strictEqual(t.pendencias.length, 1);
  assert.strictEqual(t.observacoes.length, 1);
});

test('triagem usa a soma dos itens quando não há estimativa', () => {
  const t = P.triagem({}, [{ orgao: 'PGFN', situacao: 'inscrito', valor: 150000 }]);
  assert.strictEqual(t.resultado, 'viavel');
  assert.strictEqual(t.passivo, 150000);
});

test('CAPAG: prazo de 30 dias da ciência e sugestão de revisão só para A/B no prazo', () => {
  const c = P.capag({ classe: 'B', ciencia: '2026-11-20' }, HOJE);
  assert.strictEqual(c.prazo, '2026-12-20');
  assert.strictEqual(c.diasRestantes, 19);
  assert.strictEqual(c.sugerirRevisao, true);
  assert.strictEqual(P.capag({ classe: 'B', ciencia: '2026-10-01' }, HOJE).sugerirRevisao, false);
  assert.strictEqual(P.capag({ classe: 'D', ciencia: '2026-11-20' }, HOJE).sugerirRevisao, false);
});

test('totais por órgão, esfera e em aberto (parcelado e suspenso fora)', () => {
  const t = P.totais([
    { orgao: 'RFB', situacao: 'devedor', valor: 100 }, { orgao: 'PGFN', situacao: 'parcelado', valor: 50 },
    { orgao: 'SEFAZ', situacao: 'devedor', valor: 30 }, { orgao: 'MUN', situacao: 'suspenso', valor: 20 }]);
  assert.strictEqual(t.total, 200);
  assert.strictEqual(t.emAberto, 130);
  assert.deepStrictEqual(t.porEsfera, { federal: 150, estadual: 30, municipal: 20 });
});

test('estratégias: transferência para a PGFN, revisão de CAPAG e bloco jurídico', () => {
  const e = P.estrategias({
    capag: { classe: 'A', ciencia: '2026-11-25' },
    itens: [
      { orgao: 'RFB', situacao: 'devedor', competencia: '2024-03', valor: 200000 },
      { orgao: 'PGFN', situacao: 'execucao', competencia: '2019-05', valor: 300000 },
    ] }, HOJE);
  assert.ok(e.administrativo.some(s => s.includes('DL 147/1967')));
  assert.ok(e.administrativo.some(s => s.includes('CAPAG A') && s.includes('25/12/2026')));
  assert.ok(e.juridico.some(s => s.includes('execução')));
  assert.ok(e.juridico.some(s => s.includes('análise jurídica')));
});

test('proposta: dois contratos e jurídico só quando há tema jurídico', () => {
  const sem = P.proposta({ itens: [{ orgao: 'RFB', situacao: 'devedor', valor: 150000 }] }, { adm_fixo: 3000, adm_exito_pct: 10 }, HOJE);
  assert.strictEqual(sem.juridico, null);
  assert.strictEqual(sem.referencia_exito, 15000);
  const com = P.proposta({ itens: [{ orgao: 'PGFN', situacao: 'execucao', valor: 150000 }] }, { parceiro: 'Escritório X' }, HOJE);
  assert.strictEqual(com.juridico.contratada, 'Escritório X');
  assert.ok(com.juridico.observacao.includes('não participa'));
});

test('colar do Excel: reconhece órgão, situação, competência e valor', () => {
  const r = P.lerColado('Órgão\tDescrição\tSituação\tCompetência\tValor\nPGFN\tSIMPLES\tInscrita em dívida ativa\t03/2021\t12.345,67\nPrefeitura\tISS\tem aberto\t2023-08\t500');
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual(r[0], { orgao: 'PGFN', descricao: 'SIMPLES', situacao: 'inscrito', competencia: '2021-03', valor: 12345.67 });
  assert.strictEqual(r[1].orgao, 'MUN');
});

test('robô do Regularize: inscrições viram débitos PGFN, CAPAG e modalidades', () => {
  const r = P.deRegularize({ consultado_em: '2026-12-02T10:00', inscricoes: [
    { numero: '80 4 23 001234-56', natureza: 'Simples Nacional', situacao: 'Ativa em cobrança', data_inscricao: '10/05/2023', valor: '12.345,67' },
    { numero: '80 6 21 000001-00', natureza: 'Demais', situacao: 'Ajuizada', processo: '5001234-00.2022.4.03.6105', valor: 50000 },
    { numero: '80 2 20 000002-00', situacao: 'Parcelada (transação)', valor: 1000 }],
    capag: { classe: 'b', valor: '120.000,00', ciencia: '20/11/2026' },
    modalidades: [{ nome: 'Transação por capacidade de pagamento', entrada: '6%', prazo: '114 meses', desconto: 'até 65%' }, { nome: '' }] });
  assert.strictEqual(r.itens.length, 3);
  assert.deepStrictEqual(r.itens.map(i => i.situacao), ['inscrito', 'execucao', 'parcelado']);
  assert.strictEqual(r.itens[0].valor, 12345.67);
  assert.strictEqual(r.itens[0].competencia, '2023-05');
  assert.ok(r.itens[1].descricao.includes('processo 5001234'));
  assert.deepStrictEqual(r.capag, { classe: 'B', valor: 120000, ciencia: '2026-11-20' });
  assert.strictEqual(r.modalidades.length, 1);
  assert.strictEqual(r.erros.length, 0);
});

test('robô do Regularize: aponta resultado incompleto', () => {
  const r = P.deRegularize('{"inscricoes":[{"numero":"1"}],"capag":{"classe":"X"}}');
  assert.strictEqual(r.erros.length, 2);
  assert.strictEqual(P.deRegularize({}).erros[0].includes('inscricoes'), true);
});

test('planilha do Regularize: colunas pelo título, linha de total ignorada, valores BR e número', () => {
  const P = require('../passivo/passivo-core.js');
  const linhas = [['Relação de inscrições'], [], ['Nº da Inscrição', 'Situação', 'Natureza da Dívida', 'Receita', 'Data de Inscrição', 'Valor Consolidado (R$)', 'Ajuizada', 'Processo'],
    ['80 6 24 012345-67', 'Ativa em cobrança', 'Não Previdenciária', 'IRPJ', '15/03/2024', '12.345,67', 'Não', ''],
    ['80 2 23 000111-22', 'Ativa', 'Previdenciária', 'CP', '10/01/2023', 98000, 'Sim', '5001234-11.2023.4.03.6105'],
    ['Total', '', '', '', '', '110.345,67', '', '']];
  const r = P.daPlanilhaRegularize(linhas);
  assert.strictEqual(r.inscricoes.length, 2);
  const itens = P.deRegularize({ inscricoes: r.inscricoes }).itens;
  assert.deepStrictEqual(itens.map(i => [i.orgao, i.valor, i.competencia, i.situacao]), [['PGFN', 12345.67, '2024-03', 'inscrito'], ['PGFN', 98000, '2023-01', 'execucao']]);
  // dados abertos da PGFN (títulos em maiúsculas, valor com ponto)
  const d = P.daPlanilhaRegularize([['NUMERO_INSCRICAO', 'SITUACAO_INSCRICAO', 'DATA_INSCRICAO', 'VALOR_CONSOLIDADO'], ['FGSP1', 'ATIVA', '2020-05-02', '1500.5']]);
  assert.strictEqual(P.deRegularize({ inscricoes: d.inscricoes }).itens[0].valor, 1500.5);
  assert.ok(P.daPlanilhaRegularize([['a', 'b'], ['1', '2']]).avisos.length, 'planilha sem títulos avisa');
});

test('CSV do Regularize ("Relatório Consolidado da Dívida"): cabeçalho, ";" e situações reais', () => {
  const P = require('../passivo/passivo-core.js');
  const csv = '﻿Relatório Consolidado da Dívida\r\nDevedor: EMPRESA EXEMPLO LTDA.\r\nCPF/CNPJ: 11.222.333/0001-81\r\n\r\nRelatório gerado em 02/12/2026 12:39\r\n' +
    '"Você possui 4 inscrições em Dívida Ativa da União e do FGTS, totalizando R$ 3.400,5."\r\n\r\nQuantidade de inscrições selecionadas*: 3\r\n"Valor das inscrições selecionadas*: R$ 3.400,5"\r\n\r\n' +
    'Inscrição;Valor Total Consolidado;Natureza da Inscrição;Situação da Inscrição;Data da Inscrição;Nome Devedor Principal;CPF/CNPJ Devedor Principal;Processo Administrativo;Número Único do Processo Judicial;PFN Responsável\r\n' +
    '"70 6 20 000001-01";"1.200,5";"Tributária";"ATIVA AJUIZADA NEGOCIADA NO SISPAR";"04/05/2020";"EMPRESA EXEMPLO LTDA.";"11.222.333/0001-81";"19321 000001/2020-23";"5000001-65.2022.4.02.5107";"SEGUNDA REGIAO"\r\n' +
    '"70 6 21 000002-05";"0";"Tributária";"EXTINTA POR PAGAMENTO DEVOLVIDA OU ARQUIVADA";"06/07/2021";"EMPRESA EXEMPLO LTDA.";"11.222.333/0001-81";"19321 000002/2021-30";"-";"SEGUNDA REGIAO"\r\n' +
    '"157000001";"1.200";"Previdenciária";"NEGOCIADO NO SISPAR";"04/05/2019";"EMPRESA EXEMPLO LTDA.";"11.222.333/0001-81";"-";"-";"SEGUNDA REGIÃO"\r\n' +
    '"70 9 25 000003-96";"1.000";"FGTS";"ATIVA EM COBRANCA";"09/07/2025";"EMPRESA EXEMPLO LTDA";"11.222.333/0001-81";"0000 000000/00-00";"-";"-"\r\n';
  const r = P.daPlanilhaRegularize(P.lerCSV(csv));
  assert.deepStrictEqual(r.avisos, []);
  assert.strictEqual(r.extintas, 1);
  assert.deepStrictEqual([r.relatorio.devedor, r.relatorio.cnpj, r.relatorio.quantidade, r.relatorio.total], ['EMPRESA EXEMPLO LTDA.', '11.222.333/0001-81', 3, 3400.5]);
  const itens = P.deRegularize({ inscricoes: r.inscricoes }).itens;
  assert.deepStrictEqual(itens.map(i => [i.orgao, i.situacao, i.competencia, i.valor]),
    [['PGFN', 'parcelado', '2020-05', 1200.5], ['PGFN', 'parcelado', '2019-05', 1200], ['FGTS', 'inscrito', '2025-07', 1000]]);
  assert.ok(itens[0].descricao.includes('processo 5000001-65.2022.4.02.5107') && itens[0].descricao.includes('ajuizada'));
  assert.ok(!itens[2].descricao.includes('processo'), '"0000 000000/00-00" não é processo');
});

test('robô Passivo Tributário: débitos da Receita viram itens RFB e o resto vai para o diagnóstico', () => {
  const r = P.deRegularize({ inscricoes: [{ numero: '80 4 23 001234-56', situacao: 'Ativa em cobrança', valor: '100,00' }],
    rfb: { acesso: 'certificado', certidao: 'Positiva', debitos: [
      { tributo: 'COFINS', periodo: '03/2025', valor: '1.234,56', situacao: 'Devedor' },
      { tributo: 'IRPJ', periodo: '1º trim/2025', valor: 500, situacao: 'Parcelado' }],
      omissoes: [{ declaracao: 'DCTFWeb', periodo: '05/2025' }, {}] },
    arquivos: ['G:\\x\\a.pdf'] });
  assert.strictEqual(r.itens.length, 3);
  const rfb = r.itens.filter(i => i.orgao === 'RFB');
  assert.deepStrictEqual(rfb.map(i => i.situacao), ['devedor', 'parcelado']);
  assert.strictEqual(rfb[0].competencia, '2025-03');
  assert.strictEqual(rfb[0].valor, 1234.56);
  assert.strictEqual(rfb[0].origem, 'regularize-rfb');
  assert.strictEqual(r.rfb.certidao, 'Positiva');
  assert.strictEqual(r.rfb.omissoes.length, 1);
  assert.strictEqual(r.arquivos.length, 1);
  assert.strictEqual(P.deRegularize({ inscricoes: [] }).rfb, null);
});
