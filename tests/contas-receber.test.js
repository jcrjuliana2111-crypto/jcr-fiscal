// node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const R = require('../contas-receber/contas-receber-core.js');

const ABRASF = `<?xml version="1.0"?><ConsultarNfseResposta><ListaNfse>
<CompNfse><Nfse><InfNfse Id="n1"><Numero>000123</Numero><DataEmissao>2026-11-10T09:00:00</DataEmissao>
<ValoresNfse><ValorLiquidoNfse>950.00</ValorLiquidoNfse></ValoresNfse>
<Servico><Valores><ValorServicos>1000.00</ValorServicos></Valores><Discriminacao>Consultoria mensal</Discriminacao></Servico>
<TomadorServico><IdentificacaoTomador><CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj></IdentificacaoTomador><RazaoSocial>CLINICA EXEMPLO LTDA</RazaoSocial></TomadorServico>
</InfNfse></Nfse></CompNfse>
<CompNfse><Nfse><InfNfse Id="n2"><Numero>124</Numero><DataEmissao>2026-11-12</DataEmissao>
<Servico><Valores><ValorServicos>300,00</ValorServicos></Valores></Servico>
<TomadorServico><RazaoSocial>PADARIA BOM PAO</RazaoSocial></TomadorServico></InfNfse></Nfse>
<NfseCancelamento><Confirmacao><Pedido><InfPedidoCancelamento><IdentificacaoNfse><Numero>124</Numero></IdentificacaoNfse></InfPedidoCancelamento></Pedido></Confirmacao></NfseCancelamento></CompNfse>
</ListaNfse></ConsultarNfseResposta>`;

const NACIONAL = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS1"><nNFSe>45</nNFSe><dhProc>2026-11-20T10:00:00-03:00</dhProc>
<valores><vLiq>2000.00</vLiq></valores><DPS><infDPS><dhEmi>2026-11-20T09:59:00-03:00</dhEmi>
<toma><CNPJ>99888777000166</CNPJ><xNome>HOSPITAL MODELO S.A.</xNome></toma>
<serv><cServ><xDescServ>Plantão médico</xDescServ></cServ></serv><valores><vServPrest><vServ>2000.00</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`;

const NFE = `<nfeProc><NFe><infNFe Id="NFe35261111222333000181550010000007771000007770"><ide><nNF>777</nNF><dhEmi>2026-11-05T08:00:00-03:00</dhEmi></ide>
<dest><CNPJ>55444333000122</CNPJ><xNome>MERCADO CENTRAL LTDA</xNome></dest><det nItem="1"><prod><xProd>Produto A</xProd></prod></det>
<total><ICMSTot><vNF>1500.50</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

test('lê NFS-e das prefeituras (ABRASF), do Emissor Nacional e NF-e', () => {
  const a = R.lerXML(ABRASF);
  assert.deepStrictEqual(a.map(n => [n.numero, n.emissao, n.tomador, n.documento, n.valor, n.liquido, n.cancelada]),
    [['123', '2026-11-10', 'CLINICA EXEMPLO LTDA', '11222333000181', 1000, 950, false], ['124', '2026-11-12', 'PADARIA BOM PAO', '', 300, 300, true]]);
  const n = R.lerXML(NACIONAL)[0];
  assert.deepStrictEqual([n.tipo, n.numero, n.emissao, n.tomador, n.documento, n.valor, n.liquido], ['NFS-e Nacional', '45', '2026-11-20', 'HOSPITAL MODELO S.A.', '99888777000166', 2000, 2000]);
  const e = R.lerXML(NFE)[0];
  assert.deepStrictEqual([e.tipo, e.numero, e.emissao, e.tomador, e.valor, e.chave.length], ['NF-e', '777', '2026-11-05', 'MERCADO CENTRAL LTDA', 1500.5, 44]);
});

test('lê planilha de notas emitidas (títulos em outra linha, cancelada e total ignorados)', () => {
  const r = R.lerPlanilha([['Relatório de notas emitidas'], [], ['Nº NFS-e', 'Data Emissão', 'CPF/CNPJ Tomador', 'Razão Social Tomador', 'Valor dos Serviços', 'Valor Líquido', 'Situação'],
    ['123', '10/11/2026', '11.222.333/0001-81', 'CLINICA EXEMPLO LTDA', '1.000,00', '950,00', 'Normal'],
    ['124', '12/11/2026', '', 'PADARIA BOM PAO', '300,00', '300,00', 'Cancelada'], ['Total', '', '', '', '1.300,00', '', '']]);
  assert.deepStrictEqual(r.avisos, []);
  assert.deepStrictEqual(r.notas.map(n => [n.numero, n.emissao, n.documento, n.valor, n.liquido, n.cancelada]),
    [['123', '2026-11-10', '11222333000181', 1000, 950, false], ['124', '2026-11-12', '', 300, 300, true]]);
});

test('concilia: nota × conta do Conta Azul, faltante, recebimento sem nota e cancelada fora', () => {
  const notas = [...R.lerXML(ABRASF), ...R.lerXML(NACIONAL), ...R.lerXML(NFE)];
  const contas = [
    { id: 'c1', cliente: 'Clínica Exemplo', valor: 950, total: 950, vencimento: '2026-12-10', competencia: '2026-11-10', descricao: 'Consultoria' },   // valor líquido
    { id: 'c2', cliente: 'MERCADO CENTRAL', valor: 1500.5, total: 1500.5, vencimento: '2026-12-05', competencia: '2026-11-05', descricao: 'NF 777' },
    { id: 'c3', cliente: 'Fulano particular', valor: 200, total: 200, vencimento: '2026-11-15', competencia: '2026-11-15', descricao: 'consulta sem nota' },
  ];
  const r = R.conciliar(notas, contas);
  const por = t => r.linhas.filter(l => l.tipo === t);
  assert.deepStrictEqual(por('conciliada').map(l => [l.nota.numero, l.conta.id]), [['777', 'c2'], ['123', 'c1']]);
  assert.match(por('conciliada')[1].aviso, /líquido/);
  assert.deepStrictEqual(por('faltante').map(l => l.nota.numero), ['45']);
  assert.deepStrictEqual(por('sem_nota').map(l => l.conta.id), ['c3']);
  assert.deepStrictEqual([r.resumo.notas, r.resumo.canceladas, r.resumo.faltantes, r.resumo.semNota, r.resumo.valorFaltantes], [3, 1, 1, 1, 2000]);
  // vínculo manual
  const v = R.conciliar(notas, contas, { [r.chave(R.lerXML(NACIONAL)[0])]: 'c3' });
  assert.ok(v.linhas.some(l => l.tipo === 'conciliada' && l.manual && l.conta.id === 'c3'));
});

test('juntar notas sem duplicar e sugestão de lançamento', () => {
  const a = R.lerXML(ABRASF);
  const j = R.juntarNotas(a, [...a, ...R.lerXML(NACIONAL)]);
  assert.strictEqual(j.notas.length, 3); assert.strictEqual(j.novas, 1);
  const s = R.sugestao(R.lerXML(NACIONAL)[0]);
  assert.deepStrictEqual([s.descricao, s.valor, s.competencia, s.vencimento], ['NFS-e 45 - HOSPITAL MODELO S.A.', 2000, '2026-11-20', '2026-12-20']);
});
