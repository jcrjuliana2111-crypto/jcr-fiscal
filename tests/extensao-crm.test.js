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

test('script em passos, repetição e público do envio', () => {
  assert.deepEqual(P.passos('Oi\n---\nTudo bem?\nSim'), ['Oi', 'Tudo bem?\nSim']);
  assert.equal(P.proxima('2027-01-31', 'mes'), '2027-02-28'); assert.equal(P.proxima('2026-12-29', 'mes'), '2027-01-29'); assert.equal(P.proxima('2026-12-29', 'semana'), '2027-01-05');
  const c = [{ id: 1, whatsapp: '19987654321', etiquetas: ['VIP'] }, { id: 2, whatsapp: '5519987654321', etiquetas: ['VIP'] }, { id: 3, whatsapp: '19911112222', etiquetas: ['VIP', 'Não enviar'] }, { id: 4, etiquetas: ['VIP'] }];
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
