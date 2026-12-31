const test = require('node:test'), a = require('node:assert/strict');
const M = require('../mei/mei-core.js');
const b = { nome: 'Teste', data: '2026-12-31', situacao: 'ativo', declaracoes: '2024', meses: '10', total: 'R$ 1.234,56', naoApurados: '2', imposto: 'iss', fora: '180,00' };
test('separa INSS do que continua devido', () => { const c = M.calcular(b); a.equal(c.inss.toFixed(2), '1184.56'); a.equal(c.pagar, 230); });
test('relatório mostra valores, pendências e cuidado', () => { const r = M.relatorio(b); for (const t of ['R$ 1.184,56', 'R$ 230,00', '2024', 'não apurados', '10/01/2027', '20/02/2027']) a.ok(r.includes(t), t); });
test('MEI baixado não recebe a condição de 2027', () => a.ok(!M.relatorio({ ...b, situacao: 'baixado' }).includes('junho de 2027')));
test('campos vazios não quebram', () => { const r = M.relatorio({ data: '2027-01-11', situacao: 'ativo' }); a.ok(!/NaN|undefined/.test(r)); a.ok(!r.includes('10/01/2027')); });
