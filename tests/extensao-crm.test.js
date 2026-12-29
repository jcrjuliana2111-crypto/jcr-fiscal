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
