// Monta o relatório do perdão do MEI (LC 238/2026, Portaria Conjunta RFB/PGFN 740/2026). Sem banco e sem dados de clientes.
(function (raiz) {
  const FIXO = { iss: 5, icms: 1, ambos: 6 }; // parte de ISS/ICMS dentro de cada DAS, que não entra no perdão
  const num = v => { const s = String(v ?? '').replace(/[^\d.,-]/g, ''); const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isFinite(n) && n > 0 ? n : 0; };
  const real = n => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const br = iso => String(iso).split('-').reverse().join('/');
  function calcular(d) {
    const meses = Math.floor(num(d.meses)), total = num(d.total), fora = num(d.fora);
    const fixo = Math.min(meses * (FIXO[d.imposto] || 0), total);
    return { meses, inss: total - fixo, fixo, fora, pagar: fixo + fora };
  }
  function acoes(d) {
    const c = calcular(d), a = [], anos = String(d.declaracoes || '').trim();
    if (anos) a.push(`Entregar a declaração anual de ${anos}.`);
    if (Math.floor(num(d.naoApurados))) a.push('Registrar no sistema os meses que ainda não foram apurados.');
    if (c.pagar) a.push('Pagar o que ficou fora do perdão.');
    if (d.situacao !== 'baixado') a.push('Pagar em dia as guias de janeiro a junho de 2027. A primeira vence em 20/02/2027.');
    a.push(d.data < '2027-01-10' ? 'Conferir a partir de 10/01/2027 se a dívida saiu do sistema.' : 'Conferir se a dívida saiu do sistema.');
    return a;
  }
  function relatorio(d) {
    const c = calcular(d), nome = String(d.nome || '').trim(), pend = Math.floor(num(d.naoApurados)), l = [];
    l.push(`Oi${nome ? ', ' + nome : ''}! Verifiquei o seu MEI em ${br(d.data)}. Veja como está:`, '');
    l.push(`*Situação:* ${d.situacao === 'baixado' ? 'baixado' : 'ativo'}`);
    l.push(`*Declarações anuais que faltam:* ${String(d.declaracoes || '').trim() || 'nenhuma'}`);
    l.push(`*Meses em aberto, vencidos até 13/10/2026:* ${c.meses || 'nenhum'}`);
    if (pend) l.push(`*Meses ainda não apurados:* ${pend}`);
    if (c.inss) l.push(`*INSS que pode entrar no perdão:* cerca de ${real(c.inss)}`);
    if (c.pagar) l.push(`*O que continua para pagar:* cerca de ${real(c.pagar)} (ISS, ICMS e meses fora do perdão)`);
    l.push('', '*O que precisa ser feito:*', ...acoes(d).map((x, i) => `${i + 1}. ${x}`));
    if (pend) l.push('', '*Importante:* os meses não apurados ainda não aparecem como dívida. Vou registrar e acompanhar, mas o perdão deles precisa ser confirmado.');
    if (d.situacao !== 'baixado') l.push('', '*Atenção:* se atrasar as guias de janeiro a junho de 2027, você pode perder o perdão.');
    l.push('', 'Quer que eu cuide disso para você?');
    return l.join('\n');
  }
  const api = { calcular, acoes, relatorio };
  if (typeof module !== 'undefined') module.exports = api; else raiz.MEI = api;
})(this);
