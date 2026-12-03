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
  assert.strictEqual(por('conciliada')[1].valorStatus, 'ok');   // Conta Azul com o líquido = certo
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
  assert.deepStrictEqual([s.descricao, s.valor, s.competencia, s.vencimento], [s.descricao.startsWith('NFS 45') ? s.descricao : 'x', 2000, '2026-11-20', '2026-12-20']);
});

test('concilia pelo Código de referência do Conta Azul (nº da nota), mesmo sem cliente e com data distante', () => {
  const notas = R.lerXML(NACIONAL);   // nota 45, R$ 2.000, emitida em 20/11/2026
  const contas = [
    { id: 'z1', cliente: '—', referencia: '045', valor: 2000, total: 2000, vencimento: '2027-06-01', competencia: '2027-06-01', descricao: 'Plantão' },
    { id: 'z2', cliente: 'HOSPITAL MODELO S.A.', referencia: '', valor: 2000, total: 2000, vencimento: '2026-12-20', competencia: '2026-11-20', descricao: 'outro' },
  ];
  const r = R.conciliar(notas, contas);
  const c = r.linhas.find(l => l.tipo === 'conciliada');
  assert.strictEqual(c.conta.id, 'z1'); assert.ok(c.pelaRef);
  const r2 = R.conciliar(notas, [{ ...contas[0], total: 1900, valor: 1900 }]);
  assert.match(r2.linhas.find(l => l.tipo === 'conciliada').aviso, /valor diverge/);
});

test('valor: Conta Azul deve ter o líquido; bruto lançado e divergência aparecem', () => {
  const n = R.lerXML(ABRASF)[0];   // nota 123: bruto 1000, líquido 950
  assert.strictEqual(R.conferirValor(n, { total: 950 }).valorStatus, 'ok');
  const b = R.conferirValor(n, { total: 1000 });
  assert.deepStrictEqual([b.valorStatus, b.diferenca], ['bruto', 50]); assert.match(b.aviso, /BRUTO/);
  assert.deepStrictEqual(R.conferirValor(n, { total: 900 }).valorStatus, 'diverge');
  const r = R.conciliar([n], [{ id: 'a', cliente: 'CLINICA EXEMPLO', valor: 1000, total: 1000, competencia: '2026-11-10', vencimento: '2026-12-10' }]);
  assert.deepStrictEqual([r.resumo.conciliadas, r.resumo.divergentes, r.resumo.valorDivergente], [1, 1, 50]);
});

test('nota cancelada lançada no Conta Azul é apontada', () => {
  const notas = R.lerXML(ABRASF);   // 124 cancelada
  const r = R.conciliar(notas, [{ id: 'k', cliente: '—', referencia: '124', valor: 300, total: 300, vencimento: '2026-12-12' }]);
  const l = r.linhas.find(x => x.tipo === 'cancelada');
  assert.strictEqual(l.conta.id, 'k'); assert.match(l.aviso, /CANCELADA/); assert.strictEqual(r.resumo.canceladasLancadas, 1);
});

test('sugestão pelo CNPJ (data longe) e provisão (valor estimado, sem referência)', () => {
  const n = R.lerXML(NACIONAL)[0];   // 45, CNPJ 99888777000166, líquido 2000, 20/11/2026
  const sug = R.conciliar([n], [{ id: 's', cliente: 'Outro nome', documento: '99.888.777/0001-66', valor: 2000, total: 2000, vencimento: '2027-08-01', competencia: '2027-08-01' }]);
  assert.deepStrictEqual(sug.linhas.map(l => [l.tipo, l.pelo]), [['sugestao', 'CNPJ']]);
  // provisão: mesmo cliente, sem código de referência, valor estimado
  const prov = R.conciliar([n], [
    { id: 'p', cliente: 'HOSPITAL MODELO', valor: 1800, total: 1800, vencimento: '2026-12-10', competencia: '2026-11-01', descricao: 'Provisão plantões novembro' },
    { id: 'o', cliente: 'HOSPITAL MODELO', referencia: '44', valor: 2000, total: 2000, vencimento: '2026-12-10', competencia: '2026-11-01' },   // é de outra nota
  ]);
  const p = prov.linhas.find(l => l.tipo === 'provisao');
  assert.strictEqual(p.conta.id, 'p'); assert.strictEqual(p.diferenca, -200);
  assert.ok(prov.linhas.some(l => l.tipo === 'sem_nota' && l.conta.id === 'o'));   // referência de outra nota não casa por valor
});

test('divergência por desconto/tarifa na baixa é explicada', () => {
  const n = { valor: 105251.32, liquido: 105251.32 };
  const r = R.conferirValor(n, { total: 55194.42, pago: 49943.10 });
  assert.strictEqual(r.diferenca, -50056.9); assert.ok(r.naBaixa); assert.match(r.aviso, /baixa do recebimento \(50056\.90\)/);
});

test('lê a planilha "emitidas" do Emissor Nacional (nomes técnicos das colunas)', () => {
  const r = R.lerPlanilha([['situacao', 'serie', 'nDPS', 'nNFSe', 'dhEmi', 'dCompet', 'emit_CNPJ/CPF', 'emit_xNome', 'toma_CNPJ/CPF/NIF', 'toma_xNome', 'cTribNac', 'xTribNac', 'xDescServ', 'vServ', 'vLiq'],
    ['REGULAR', 900, 3, 2, new Date(2026, 0, 6, 10), new Date(2026, 0, 6), '11.111.111/0001-11', 'PRESTADORA LTDA', '22.222.222/0001-22', 'CLIENTE TESTE', '04.21.01', 'Unidade móvel', 'Serviços de Home Care', 1000, 900],
    ['CANCELADA', 900, 1, 1, new Date(2026, 0, 5, 10), new Date(2026, 0, 5), '11.111.111/0001-11', 'PRESTADORA LTDA', '22.222.222/0001-22', 'CLIENTE TESTE', '04.21.01', 'Unidade móvel', 'Ambulância', 500, 500]]);
  assert.deepStrictEqual(r.avisos, []);
  assert.deepStrictEqual(r.notas.map(n => [n.numero, n.emissao, n.documento, n.tomador, n.valor, n.liquido, n.cancelada, n.codServico, n.descricao]),
    [['2', '2026-01-06', '22222222000122', 'CLIENTE TESTE', 1000, 900, false, '04.21.01', 'Serviços de Home Care'], ['1', '2026-01-05', '22222222000122', 'CLIENTE TESTE', 500, 500, true, '04.21.01', 'Ambulância']]);
});

test('código de referência com várias notas ("NFs 450 A 452") concilia todas e confere a soma', () => {
  assert.deepEqual(R.numerosRef('NFs 450 A 452'), ['450', '451', '452']);
  assert.deepEqual(R.numerosRef('450, 451 e 452'), ['450', '451', '452']);
  assert.deepEqual(R.numerosRef('NF 417/2026'), ['417']);
  const n = (numero, liq) => ({ numero, valor: liq, liquido: liq, emissao: '2026-11-02', tomador: 'CLIENTE TESTE', documento: '11222333000181', descricao: 'enfermagem' });
  const conta = v => ({ id: 'c1', cliente: 'CLIENTE TESTE', documento: '11222333000181', referencia: 'NFs 450 A 452', total: v, valor: v, vencimento: '2026-12-15', competencia: '2026-11-02' });
  let r = R.conciliar([n('450', 500), n('451', 580), n('452', 600)], [conta(1680)]);
  assert.equal(r.resumo.conciliadas, 3); assert.equal(r.resumo.divergentes, 0); assert.equal(r.resumo.semNota, 0);
  r = R.conciliar([n('450', 500), n('451', 580), n('452', 650)], [conta(1680)]);
  assert.equal(r.resumo.divergentes, 1); assert.equal(r.linhas[0].diferenca, -50);
  r = R.conciliar([n('450', 500), n('452', 600)], [conta(1680)]);
  assert.equal(r.linhas[0].valorStatus, 'incompleto'); assert.match(r.linhas[0].aviso, /451/);
});

test('período: só as notas emitidas no período contam; duplicada (XML + planilha sem CNPJ) não repete', () => {
  const n = (numero, emissao, documento = '11222333000181') => ({ tipo: 'NFS-e', numero, emissao, valor: 100, liquido: 100, tomador: 'CLIENTE TESTE', documento });
  const j = R.juntarNotas([n('0057', '2026-11-05')], [n('57', '2026-11-05', ''), n('58', '2026-10-30'), n('59', '2026-12-01')]);
  assert.equal(j.notas.length, 3); assert.equal(j.novas, 2);
  const r = R.conciliar(j.notas, [], {}, { de: '2026-11-01', ate: '2026-11-30' });
  assert.equal(r.resumo.notas, 1); assert.equal(r.resumo.foraPeriodo, 2); assert.equal(r.linhas.length, 1);
});

test('não sugere conta que vence antes da emissão nem conta que cita outra nota na descrição', () => {
  const n = { tipo: 'NFS-e', numero: '430', emissao: '2026-11-25', valor: 9300, liquido: 8728.05, tomador: 'CLIENTE TESTE', documento: '11222333000181' };
  const c = (id, venc, descricao) => ({ id, cliente: 'CLIENTE TESTE', documento: '11222333000181', total: 8728.05, valor: 8728.05, vencimento: venc, competencia: venc, descricao });
  let r = R.conciliar([n], [c('a', '2026-07-17', 'Cobrança paciente março')]);
  assert.equal(r.resumo.sugestoes, 0); assert.equal(r.resumo.faltantes, 1);
  r = R.conciliar([n], [c('b', '2027-06-20', 'NFS 201 cobrança administrativa')]);
  assert.equal(r.resumo.sugestoes, 0);
  r = R.conciliar([n], [c('d', '2027-06-20', 'Cobrança administrativa')]);
  assert.equal(r.resumo.sugestoes, 1);
});

test('referência e descrição com NFS / NF / NFe: tipo da nota respeitado e ajustes sugeridos', () => {
  assert.deepEqual(R.citacoes('NFS-e nº 0201'), [{ num: '201', tipo: 'nfs' }]);
  assert.deepEqual(R.citacoes('NFe 1234'), [{ num: '1234', tipo: 'nfe' }]);
  assert.deepEqual(R.citacoes('Contrato 15'), []);
  assert.deepEqual(R.citacoes('Plano 30 dias', true), []);
  assert.equal(R.refPadrao([{ numero: '452' }, { numero: '450' }, { numero: '451' }]), 'NFs 450 A 452');
  const nfs = { tipo: 'NFS-e', numero: '77', emissao: '2026-11-05', valor: 100, liquido: 100, tomador: 'CLIENTE TESTE', documento: '11222333000181' };
  const nfe = { ...nfs, tipo: 'NF-e', valor: 300, liquido: 300 };
  const conta = (id, referencia, total, descricao = 'x') => ({ id, cliente: 'CLIENTE TESTE', documento: '11222333000181', referencia, total, valor: total, vencimento: '2026-12-05', competencia: '2026-11-05', descricao });
  // NFS-e 77 e NF-e 77 do mesmo cliente: cada referência fica com a nota do seu tipo
  let r = R.conciliar([nfs, nfe], [conta('a', 'NFe 77', 300), conta('b', 'NFS 77', 100)]);
  const de = t => r.linhas.find(l => l.nota && l.nota.tipo === t).conta.id;
  assert.equal(de('NFS-e'), 'b'); assert.equal(de('NF-e'), 'a');
  // empresa só de serviço (sem NF-e): "NFe 77" vale só pelo número, sem ajuste
  r = R.conciliar([nfs], [conta('a', 'NFe 77', 100)]);
  assert.equal(r.resumo.conciliadas, 1); assert.equal(r.linhas[0].ajustes, undefined);
  // sem referência: sugere preencher
  r = R.conciliar([nfs], [conta('a', '', 100)]);
  assert.equal(r.linhas[0].ajustes[0].para, 'NFS 77'); assert.equal(r.resumo.ajustes, 1);
  // descrição cita outra nota no lançamento conciliado pela referência
  r = R.conciliar([nfs], [conta('a', 'NFS 77', 100, 'NFS 70 serviço')]);
  assert.ok(r.linhas[0].ajustes.some(a => a.campo === 'descricao'));
});

test('PDF da nota: acha a nota pela chave de acesso, pelo texto ou pelo nome do arquivo', () => {
  const chave = '3304557' + '2' + '2' + '12345678000199' + '0000000000201' + '2611' + '123456789' + '1';
  assert.deepEqual(R.infoPdf(`NFSe_${chave}.pdf`), { chave, numero: '201' });
  assert.equal(R.infoPdf('x.pdf', 'DANFSe  Número da NFS-e 0201  Competência').numero, '201');
  assert.equal(R.infoPdf('NFS 450 - CLIENTE.pdf').numero, '450');
  assert.equal(R.infoPdf('scan.pdf', 'sem dados').numero, '');
  const notas = [{ tipo: 'NFS-e Nacional', numero: '201', chave }, { tipo: 'planilha', numero: '450', chave: '' }];
  assert.equal(R.notaDoPdf({ chave, numero: '201' }, notas), notas[0]);
  assert.equal(R.notaDoPdf({ chave: '', numero: '450' }, notas), notas[1]);
  assert.equal(R.notaDoPdf({ chave: '', numero: '999' }, notas), null);
});

test('descrição do lançamento = nº da nota + discriminação da nota', () => {
  assert.equal(R.pacienteDe('Prestação de serviço Home Care Referente ao Mês de SETEMBRO 2026 da paciente ZAE DA SILVA QUEIROZ'), 'ZAE DA SILVA QUEIROZ');
  assert.equal(R.pacienteDe('COBRANÇA ADMINISTRATIVA - Paciente Syene Maria Anthes Monteiro, relativo mês de Março/2026.'), 'Syene Maria Anthes Monteiro');
  assert.equal(R.pacienteDe('Atendimento pacientes diversos'), '');
  const s = R.sugestao({ tipo: 'planilha', numero: '430', tomador: 'CLIENTE TESTE', descricao: 'Home care da paciente MARIA TESTE', emissao: '2026-11-25', valor: 1, liquido: 1 });
  assert.equal(s.descricao, 'NFS 430 - Home care da paciente MARIA TESTE');
  assert.equal(R.sugestao({ tipo: 'planilha', numero: '9', tomador: 'X', descricao: 'a '.repeat(150), emissao: '2026-11-25', valor: 1, liquido: 1 }).descricao.length <= 200, true);
});

test('lançamento com descrição diferente da nota vira ajuste com a descrição da nota', () => {
  const n = { tipo: 'NFS-e', numero: '430', emissao: '2026-11-05', valor: 100, liquido: 100, tomador: 'CLIENTE TESTE', documento: '11222333000181', descricao: 'Home care da paciente MARIA TESTE' };
  const c = d => ({ id: 'a', cliente: 'CLIENTE TESTE', documento: '11222333000181', referencia: 'NFS 430', total: 100, valor: 100, vencimento: '2026-12-05', competencia: '2026-11-05', descricao: d });
  let r = R.conciliar([n], [c('Serviço novembro')]);
  const a = r.linhas[0].ajustes.find(a => a.campo === 'descricao');
  assert.equal(a.para, 'NFS 430 - Home care da paciente MARIA TESTE');
  r = R.conciliar([n], [c('NFS 430 - Home care da paciente Maria Teste')]);
  assert.equal(r.linhas[0].ajustes, undefined);
});

test('cliente do lançamento diferente do tomador da nota vira ajuste', () => {
  const n = { tipo: 'NFS-e', numero: '500', emissao: '2026-11-05', valor: 100, liquido: 100, tomador: 'CLIENTE CERTO LTDA', documento: '11222333000181', descricao: '' };
  const c = (cliente, documento) => ({ id: 'a', cliente, documento, referencia: 'NFS 500', total: 100, valor: 100, vencimento: '2026-12-05', competencia: '2026-11-05', descricao: 'NFS 500' });
  let r = R.conciliar([n], [c('OUTRA EMPRESA SA', '99888777000166')]);
  const a = r.linhas[0].ajustes.find(a => a.campo === 'cliente');
  assert.match(a.para, /CLIENTE CERTO LTDA \(11\.222\.333\/0001-81\)/); assert.match(a.motivo, /CNPJ/);
  r = R.conciliar([n], [c('CLIENTE CERTO LTDA', '11222333000181')]);
  assert.equal(r.linhas[0].ajustes, undefined);
  r = R.conciliar([n], [c('—', '')]);
  assert.match(r.linhas[0].ajustes.find(a => a.campo === 'cliente').motivo, /sem cliente/);
});

test('referência antiga gravada pelo robô ("receber:...:448") vale pelo nº e é sinalizada para o padrão', () => {
  const nota = { tipo: 'NFS-e Nacional', numero: '448', valor: 500, liquido: 500, emissao: '2026-11-02', tomador: 'CLIENTE TESTE', documento: '11222333000181', descricao: 'atendimento' };
  const conta = { id: 'c1', cliente: 'CLIENTE TESTE', documento: '11222333000181', valor: 500, total: 500, vencimento: '2026-12-02', descricao: 'NFS 448 - atendimento', referencia: 'receber:NFS-e Nacional:11222333000181:448' };
  const r = R.conciliar([nota], [conta], {}, { de: '2026-11-01', ate: '2026-11-30' });
  const l = r.linhas.find(x => x.nota && x.conta);
  assert.ok(l, 'casou a conta pela referência');
  const aj = (l.ajustes || []).find(a => a.campo === 'referencia');
  assert.strictEqual(aj.para, 'NFS 448');
  assert.match(aj.motivo, /robô/);
});
