// Decisão do robô de respostas (supabase/gestao/functions/atendimento-webhook/robo.mjs)
const test = require('node:test'), assert = require('node:assert');
const seg = Date.parse('2026-12-28T10:00:00-03:00'), dom = Date.parse('2026-12-27T10:00:00-03:00'); // segunda e domingo
const cfg = { ativo: true, canais: ['jcr'], saudacao: 'Olá', foraHorario: 'Fechado', dias: [1, 2, 3, 4, 5], inicio: '08:00', fim: '18:00', pausaHoras: 12, regras: [{ palavras: 'boleto, segunda via', resposta: 'Já envio' }, { palavras: 'atendente', resposta: 'Vou chamar', humano: true }] };
const c = (o = {}) => ({ canal: 'jcr', tipo: 'texto', texto: 'oi', em: (o.agora || seg) - 1000, agora: seg, envios: [], ...o });
test('robô: só responde ligado, no número escolhido e a mensagem nova', async () => {
  const { decidir } = await import('../supabase/gestao/functions/atendimento-webhook/robo.mjs');
  assert.equal(decidir(null, c()), null); assert.equal(decidir({ ...cfg, ativo: false }, c()), null);
  assert.equal(decidir(cfg, c({ canal: 'outro' })), null); assert.equal(decidir(cfg, c({ em: seg - 600e3 })), null);
  assert.equal(decidir(cfg, c({ classificacao: 'pessoal' })), null);
  assert.equal(decidir(cfg, c()).motivo, 'saudacao'); assert.equal(decidir(cfg, c({ agora: dom })).motivo, 'fora');
});
test('robô: palavra inteira, com ou sem acento, e passa para pessoa', async () => {
  const { decidir } = await import('../supabase/gestao/functions/atendimento-webhook/robo.mjs');
  assert.equal(decidir(cfg, c({ texto: 'Me manda a SEGUNDA VIA?' })).texto, 'Já envio');
  assert.equal(decidir(cfg, c({ texto: 'boletos' })).motivo, 'saudacao');
  assert.equal(decidir(cfg, c({ texto: 'quero um atendente' })).motivo, 'humano');
});
test('robô: fica quieto quando há gente atendendo, já passou adiante ou repetiria', async () => {
  const { decidir } = await import('../supabase/gestao/functions/atendimento-webhook/robo.mjs');
  assert.equal(decidir(cfg, c({ texto: 'boleto', ultimaPessoa: seg - 3600e3 })), null);
  assert.equal(decidir(cfg, c({ texto: 'boleto', ultimaPessoa: seg - 13 * 3600e3 })).motivo, 'regra');
  assert.equal(decidir(cfg, c({ texto: 'boleto', envios: [{ motivo: 'humano', em: seg - 3600e3 }] })), null);
  assert.equal(decidir(cfg, c({ envios: [{ motivo: 'saudacao', em: seg - 3600e3 }] })), null);
  assert.equal(decidir(cfg, c({ texto: 'boleto', envios: Array(5).fill({ motivo: 'regra', em: seg - 60e3 }) })), null);
});
