// Funções puras do painel da extensão JCR CRM no WhatsApp (extensao-crm/painel.js)
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const P = require('../extensao-crm/painel.js');

test('telefone: 55 e nono dígito não atrapalham a comparação', () => {
  assert.equal(P.chaveTel('5519987654321'), P.chaveTel('(19) 98765-4321'));
  assert.equal(P.chaveTel('551987654321'), P.chaveTel('(19) 98765-4321'));
  assert.equal(P.chaveTel('123'), '');
  assert.equal(P.waNum('(19) 98765-4321'), '5519987654321');
});
test('cliente da conversa: telefone primeiro; nome repetido não decide', () => {
  const l = [{ id: 'a', nome: 'Ana', whatsapp: '19987654321' }, { id: 'b', nome: 'José' }, { id: 'c', contato: 'Jose' }, { id: 'd', nome: 'Única Ltda' }, { id: 'e', nome: 'X', nomeWhats: 'Beto Zap' }];
  assert.equal(P.acharCliente({ nome: 'Outro', tel: '5519987654321' }, l).id, 'a');
  assert.equal(P.acharCliente({ nome: 'Ana', tel: '5511911112222' }, l), null);
  assert.equal(P.acharCliente({ nome: 'José', tel: '' }, l), null);
  assert.equal(P.acharCliente({ nome: 'unica ltda', tel: '' }, l).id, 'd');
  assert.equal(P.acharCliente({ nome: 'Beto Zap', tel: '' }, l).id, 'e');
  assert.equal(P.acharCliente(null, l), null);
});
test('texto pronto: preenche os campos e não deixa vírgula sobrando', () => {
  assert.equal(P.preencher('Olá, {contato}! Da {empresa}', { contato: 'Ana Maria', empresa: 'Padaria' }), 'Olá, Ana! Da Padaria');
  assert.equal(P.preencher('Olá, {contato}! Tudo bem?', {}), 'Olá! Tudo bem?');
  assert.equal(P.preencher('{contato}, me envie', {}), 'me envie');
});
test('o zip para baixar no portal tem todos os arquivos do manifesto', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '../extensao-crm/manifest.json'), 'utf8'));
  const zip = fs.readFileSync(path.join(__dirname, '../crm/jcr-crm-whatsapp.zip')).toString('latin1');
  for (const f of [m.background.service_worker, m.action.default_popup, 'popup.js', 'manifest.json', ...m.content_scripts[0].js, ...m.content_scripts[0].css, ...Object.values(m.icons)]) assert.ok(zip.includes('jcr-crm-whatsapp/' + f), f);
});

test('agenda do WhatsApp: etiquetas, número escondido (lid) e listas; reimportar não duplica', () => {
  const g = P.montarAgenda(
    [{ id: '5519987654321@c.us', name: 'Ana' }, { id: '99@lid', phoneNumber: '5511988887777@c.us', name: 'Beto' }, { id: '77@lid', name: 'Oculto' }, { id: '5511900001111@c.us', pushname: 'Zé' }, { id: '1@g.us', name: 'Grupo' }],
    [{ id: 1, name: 'VIP' }], [{ labelId: '1', associationId: '99@lid' }, { labelId: '1', associationId: '1@g.us' }],
    [{ id: 'x@broadcast', name: 'Avisos', participants: ['5519987654321@c.us', { id: '99@lid' }] }]);
  assert.equal(g.semTel, 1); assert.deepEqual(g.listas, [{ nome: 'Avisos', total: 2 }]);
  assert.deepEqual(g.contatos.find(c => c.nome === 'Beto').etiquetas, ['VIP', 'Lista: Avisos']);
  let n = 0; const base = [{ id: 'c1', nome: 'Ana Ltda', obs: 'manter', whatsapp: '(19) 98765-4321', etiquetas: ['ANTT'] }];
  const p = P.planoImportacao(g, base, 'todos', () => 'n' + ++n);
  assert.equal(p.novos, 1); assert.equal(p.atualizados, 1);
  const a = p.linhas.find(l => l.id === 'c1').dados; assert.equal(a.nome, 'Ana Ltda'); assert.equal(a.obs, 'manter'); assert.deepEqual(a.etiquetas, ['ANTT', 'Lista: Avisos']);
  assert.equal(P.planoImportacao(g, p.linhas.map(l => ({ ...l.dados, id: l.id })), 'todos', () => 'z').linhas.length, 0);
});

test('código interno do WhatsApp (lid) vai para a ficha certa e não repete', () => {
  const g = P.montarAgenda([{ id: '123456789012345@lid', phoneNumber: '5511988887777@c.us', name: 'Beto' }, { id: '5519987654321@c.us', lid: '222222222222222@lid' }, { id: '333333333333333@lid', name: 'Oculto' }], [], [], []);
  const base = [{ id: 'b', nome: 'Beto Ltda', whatsapp: '11988887777', obs: 'manter' }, { id: 'c', nome: 'Caio', whatsapp: '19987654321' }];
  const p = P.planoImportacao(g, base, 'etiquetas', () => 'n'); assert.equal(p.novos, 0); assert.equal(p.atualizados, 2);
  const b = p.linhas.find(l => l.id === 'b').dados; assert.equal(b.lid, '123456789012345'); assert.equal(b.nome, 'Beto Ltda'); assert.equal(b.obs, 'manter');
  assert.equal(p.linhas.find(l => l.id === 'c').dados.lid, '222222222222222');
  assert.equal(P.planoImportacao(g, p.linhas.map(l => ({ ...l.dados, id: l.id })), 'todos', () => 'z').linhas.length, 0);
});

test('conversa sem nome ganha o nome do WhatsApp e nome existente fica', () => {
  const g = P.montarAgenda([{ id: '5519987654321@c.us', pushname: 'Zé' }, { id: '333333333333333@lid', pushname: 'Lia' }, { id: '5519911112222@c.us', pushname: '+55 19' }, { id: '5519922223333@c.us', name: 'Salvo', pushname: 'Apelido' }, { id: '1@g.us', name: 'Grupo' }], [], [], []);
  const l = P.nomesQueFaltam([{ id: 1, nome: null, telefone: '551987654321' }, { id: 2, nome: '333333333333333', externo: '333333333333333' }, { id: 3, nome: null, telefone: '5519911112222' }, { id: 4, nome: '', telefone: '5519922223333' }, { id: 5, nome: 'Já tem', telefone: '5519987654321' }], g.apelidos);
  assert.deepEqual(l, [{ id: 1, nome: 'Zé' }, { id: 2, nome: 'Lia' }, { id: 4, nome: 'Salvo' }]);
});

test('número de fora do país não entra de novo', () => {
  const ag = { contatos: [{ tel: '447710173736', nome: 'Tom', salvo: true, etiquetas: [] }, { tel: '08001234567', nome: 'Central', salvo: true, etiquetas: [] }] };
  const p = P.planoImportacao(ag, [], 'todos', x => 'n' + x.tel); assert.equal(p.novos, 2);
  assert.equal(P.planoImportacao(ag, p.linhas.map(l => ({ ...l.dados, id: l.id })), 'todos', () => 'z').linhas.length, 0);
});

test('nome salvo na agenda vale mais que o apelido importado, mas não troca o que foi editado', () => {
  const g = P.montarAgenda([{ id: '5519987654321@c.us', name: 'Martinho', pushname: 'Neto' }, { id: '5519911112222@c.us', name: 'Agenda', pushname: 'X' }, { id: '5519922223333@c.us', pushname: 'Só apelido' }], [], [], []);
  const base = () => [{ id: 'a', nome: 'Neto', contato: 'Neto', nomeWhats: 'Neto', importado: true, whatsapp: '19987654321', obs: 'manter' }, { id: 'b', nome: 'Editado à mão', contato: 'X', nomeWhats: 'X', importado: true, whatsapp: '19911112222' }, { id: 'c', nome: 'Zé', nomeWhats: 'Zé', importado: true, whatsapp: '19922223333' }];
  const p = P.planoImportacao(g, base(), 'todos', () => 'n'); assert.equal(p.linhas.length, 1);
  const a = p.linhas[0].dados; assert.equal(p.linhas[0].id, 'a'); assert.equal(a.nome, 'Martinho'); assert.equal(a.contato, 'Martinho'); assert.equal(a.obs, 'manter');
  assert.equal(P.planoImportacao({ contatos: [{ tel: '5519987654321', nome: 'Outro', salvo: true, etiquetas: [] }] }, base(), 'todos', () => 'n').linhas.length, 0);
});

test('importação dá nome a quem só tem número e não troca nome preenchido', () => {
  const ag = { contatos: [{ tel: '5519987654321', nome: 'Bia', salvo: true, etiquetas: [] }, { tel: '5519911112222', nome: 'Outro', salvo: true, etiquetas: ['VIP'] }, { tel: '5519933334444', nome: 'Fora', salvo: true, etiquetas: [] }] };
  const base = () => [{ id: 'a', nome: '+55 19 98765-4321', whatsapp: '19987654321', obs: 'manter' }, { id: 'b', nome: 'Ana Ltda', contato: 'Ana', whatsapp: '19911112222' }];
  const p = P.planoImportacao(ag, base(), 'etiquetas', () => 'n'); assert.equal(p.novos, 0); assert.equal(p.atualizados, 2);
  const a = p.linhas.find(l => l.id === 'a').dados, b = p.linhas.find(l => l.id === 'b').dados;
  assert.equal(a.nome, 'Bia'); assert.equal(a.contato, 'Bia'); assert.equal(a.obs, 'manter'); assert.equal(b.nome, 'Ana Ltda'); assert.equal(b.contato, 'Ana'); assert.deepEqual(b.etiquetas, ['VIP']);
  assert.equal(P.planoImportacao({ contatos: [{ tel: '5519987654321', nome: '+55 19 98765-4321', salvo: true, etiquetas: [] }] }, base(), 'todos', () => 'n').linhas.length, 0);
});

test('script em passos, repetição e público do envio', () => {
  assert.deepEqual(P.passos('Oi\n---\nTudo bem?\nSim'), ['Oi', 'Tudo bem?\nSim']);
  assert.equal(P.proxima('2027-01-31', 'mes'), '2027-02-28'); assert.equal(P.proxima('2026-12-29', 'mes'), '2027-01-29'); assert.equal(P.proxima('2026-12-29', 'semana'), '2027-01-05');
  const c = [{ id: 1, whatsapp: '19987654321', etiquetas: ['VIP'] }, { id: 2, whatsapp: '5519987654321', etiquetas: ['VIP'] }, { id: 3, whatsapp: '19911112222', etiquetas: ['VIP', 'Não enviar'] }, { id: 4, etiquetas: ['VIP'] }, { id: 5, whatsapp: '19922223333', etiquetas: ['VIP', 'Não clientes-Nao enviar'] }];
  assert.deepEqual(P.publico(c, [], 'tag:VIP').map(x => x.id), [1]);
});

test('envio automático: horário, limite, espera e nunca repete', () => {
  const seg = new Date(2026, 11, 28, 10).getTime(), c = (itens, a) => ({ itens, auto: { ativo: true, limite: 20, intervalo: 60, ...a } });
  assert.equal(P.passoEnvio({ itens: [{}] }, seg, 0), 'nada'); assert.equal(P.passoEnvio(c([{ feito: 'ok' }]), seg, 0), 'fim');
  assert.equal(P.passoEnvio(c([{}]), seg, 0), 'abrir'); assert.equal(P.passoEnvio(c([{}]), seg, 20), 'limite');
  assert.equal(P.passoEnvio(c([{}], { proximo: seg + 1 }), seg, 0), 'esperar');
  assert.equal(P.passoEnvio(c([{}]), new Date(2026, 11, 28, 19).getTime(), 0), 'horario'); assert.equal(P.passoEnvio(c([{}]), new Date(2026, 11, 27, 10).getTime(), 0), 'horario');
  assert.equal(P.passoEnvio(c([{ feito: 'enviando' }]), seg, 0), 'duvida');
  assert.equal(P.passoEnvio(c([{ abertoEm: seg - 5000 }]), seg, 0), 'enviar'); assert.equal(P.passoEnvio(c([{ abertoEm: seg - 80000 }]), seg, 0), 'falhou');
  const f = { feito: 'falhou' }; assert.equal(P.passoEnvio(c([f, f, f, {}]), seg, 0), 'pausar'); assert.equal(P.passoEnvio(c([f, f, f, {}], { desde: 3 }), seg, 0), 'abrir');
});

test('agendada que sai sozinha: só neste computador, na hora e até 1 hora depois', () => {
  const t = { id: 1, mensagem: 'x', telefone: '55', auto: 'pc', vencimento: '2026-12-28', hora: '09:00' }, em = (h, m) => new Date(2026, 11, 28, h, m).getTime();
  assert.equal(P.agendadaVez([t], 'pc', em(8, 59)), null); assert.equal(P.agendadaVez([t], 'pc', em(9, 0)).id, 1); assert.equal(P.agendadaVez([t], 'pc', em(10, 1)), null);
  assert.equal(P.agendadaVez([t], 'outro', em(9, 0)), null); assert.equal(P.agendadaVez([{ ...t, auto: '' }], '', em(9, 0)), null); assert.equal(P.agendadaVez([{ ...t, feita: true }], 'pc', em(9, 0)), null);
});
test('arquivo de contatos: Google (csv), celular (vcf) e planilha', () => {
  const g = P.lerContatos('\ufeffFirst Name,Last Name,Labels,Phone 1 - Label,Phone 1 - Value\r\n"Ana, a",Lima,* myContacts ::: VIP,Mobile,(19) 3333-4444 ::: +55 19 98765-4321\r\nSem,Fone,,,\r\n');
  assert.deepEqual(g.contatos, [{ tel: '5519987654321', nome: 'Ana, a Lima', salvo: true, etiquetas: ['VIP'] }]); assert.equal(g.semTel, 1);
  const v = P.lerContatos('BEGIN:VCARD\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=4A=6F=C3=A3o;;;\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=4A=6F=\r\n=C3=A3o\r\nTEL;CELL:019987654321\r\nEND:VCARD\r\nBEGIN:VCARD\nFN:Bia\nitem1.TEL;type=CELL:+55 11 97777-6666\nEND:VCARD');
  assert.equal(v.contatos[0].nome, 'João'); assert.equal(v.contatos[1].tel, '5511977776666');
  assert.equal(P.lerContatos('Nome;WhatsApp\nX;11977776666').contatos[0].nome, 'X');
  assert.throws(() => P.lerContatos('a,b\n1,2'), /telefone/);
});
