// Regras do "Contas a receber" (sem tela): leitura das notas emitidas (XML de NFS-e/NF-e e planilhas)
// e conciliação com as contas a receber do Conta Azul. Usado pela página (window.ContasReceber) e pelos testes.
(function (root) {
  const CP = root.ContasPagar || (typeof require !== 'undefined' ? require('../contas-pagar/contas-pagar-core.js') : null);
  const { norm, valor, data, dias, mesmoCredor } = CP;
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const soDig = s => String(s ?? '').replace(/\D/g, '');

  // ---------- XML (sem depender do navegador): pega o texto da 1ª tag com um dos nomes, ignorando prefixo ----------
  const semCdata = t => String(t ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  const desfazEnt = t => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  function tag(xml, ...nomes) {
    for (const n of nomes) {
      const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`).exec(xml || '');
      if (m && !/<\w/.test(semCdata(m[1]))) return desfazEnt(semCdata(m[1]));
    }
    return '';
  }
  function bloco(xml, ...nomes) {
    for (const n of nomes) {
      const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`).exec(xml || '');
      if (m) return m[1];
    }
    return '';
  }
  function blocos(xml, nome) {
    // XML diferencia maiúsculas: "infNFSe" (nacional) ≠ "InfNfse" (prefeituras)
    const re = new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>[\\s\\S]*?</(?:\\w+:)?${nome}>`, 'g');
    return String(xml || '').match(re) || [];
  }
  const nota = o => ({ tipo: o.tipo, numero: String(o.numero || '').replace(/^0+(?=\d)/, ''), emissao: data(String(o.emissao || '').slice(0, 10)),
    tomador: String(o.tomador || '').trim(), documento: soDig(o.documento), valor: r2(valor(o.valor)), liquido: r2(valor(o.liquido || o.valor)),
    descricao: String(o.descricao || '').trim().slice(0, 300), cancelada: !!o.cancelada, chave: o.chave || '',
    nbs: soDig(o.nbs), codServico: String(o.codServico || '').trim() });   // NBS e código do serviço: centro de custo

  // Um arquivo XML pode ter uma nota (NF-e, NFS-e Nacional) ou várias (lote ABRASF das prefeituras)
  function lerXML(xml) {
    const t = String(xml || '');
    const notas = [];
    // NF-e (modelo 55/65)
    for (const b of blocos(t, 'infNFe')) {
      const dest = bloco(b, 'dest'), tot = bloco(b, 'ICMSTot');
      notas.push(nota({ tipo: 'NF-e', numero: tag(b, 'nNF'), emissao: tag(b, 'dhEmi', 'dEmi'), tomador: tag(dest, 'xNome'), documento: tag(dest, 'CNPJ', 'CPF'),
        valor: tag(tot, 'vNF'), descricao: tag(bloco(b, 'det'), 'xProd'), chave: (/Id="NFe(\d{44})"/.exec(b) || [])[1] || '' }));
    }
    if (notas.length) return notas;
    // NFS-e do Emissor Nacional (padrão nacional)
    const chavesNac = [...t.matchAll(/<(?:\w+:)?infNFSe[^>]*\bId="NFS(\d{50})"/g)].map(m => m[1]);
    for (const [i, b] of blocos(t, 'infNFSe').entries()) {
      const dps = bloco(b, 'infDPS') || b, toma = bloco(dps, 'toma'), vals = bloco(b, 'valores');
      notas.push(nota({ tipo: 'NFS-e Nacional', numero: tag(b, 'nNFSe'), emissao: tag(dps, 'dhEmi') || tag(b, 'dhProc'), tomador: tag(toma, 'xNome'),
        documento: tag(toma, 'CNPJ', 'CPF'), valor: tag(bloco(dps, 'vServPrest') || dps, 'vServ') || tag(vals, 'vBC'), liquido: tag(vals, 'vLiq'),
        descricao: tag(dps, 'xDescServ'), nbs: tag(bloco(dps, 'cServ') || dps, 'cNBS'), codServico: tag(bloco(dps, 'cServ') || dps, 'cTribNac'), chave: chavesNac[i] || '' }));
    }
    if (notas.length) return notas;
    // NFS-e das prefeituras (ABRASF e variações): uma por <InfNfse>
    const cancelados = new Set(blocos(t, 'NfseCancelamento').concat(blocos(t, 'CancelamentoNfse')).map(c => tag(c, 'Numero')));
    for (const b of blocos(t, 'InfNfse').concat(blocos(t, 'infNfse'))) {
      const toma = bloco(b, 'TomadorServico', 'Tomador', 'DadosTomador'), vals = bloco(b, 'ValoresNfse') + bloco(b, 'Valores');
      const numero = tag(b, 'Numero');
      notas.push(nota({ tipo: 'NFS-e', numero, emissao: tag(b, 'DataEmissao', 'DataEmissaoNfse', 'Competencia'), tomador: tag(toma, 'RazaoSocial', 'NomeRazaoSocial', 'Nome'),
        documento: tag(bloco(toma, 'CpfCnpj', 'IdentificacaoTomador') || toma, 'Cnpj', 'Cpf'), valor: tag(vals, 'ValorServicos', 'BaseCalculo'),
        liquido: tag(vals, 'ValorLiquidoNfse'), descricao: tag(b, 'Discriminacao'), nbs: tag(b, 'CodigoNbs', 'CodigoNBS', 'cNBS'),
        codServico: tag(b, 'ItemListaServico') || tag(b, 'CodigoTributacaoMunicipio', 'CodigoServico'), cancelada: cancelados.has(numero) || /<(?:\w+:)?(SituacaoNfse|Situacao)>\s*2\s*</i.test(b) }));
    }
    return notas;
  }

  // ---------- planilha / relatório da prefeitura ou do Emissor Nacional (linhas = array de arrays) ----------
  // [campo, regex do título, regex que exclui] — inclui os nomes técnicos do Emissor Nacional (nNFSe, dhEmi, toma_xNome, vServ, vLiq…)
  const NAO_PRESTADOR = /emit|prestador/;
  const COLUNAS = [
    ['numero', /^(n[uú]mero|n[º°o]\.?)\s*(da\s*)?(nota|nfs-?e|nf)?$|n[uú]mero\s*(da\s*)?(nota|nfs-?e|nf)|^nota$|^nfs-?e$|^n[º°o]\.?\s*nfs|^nnfse$|^nnf$/],
    ['emissao', /^dhemi$|^demi$|emiss[aã]o|emitid|data\s*(da\s*)?(nota|nfs)|^data$|compet[eê]ncia|^dcompet$/],
    ['documento', /toma.*(cnpj|cpf)|(cnpj|cpf).*toma|cpf.?\/?.?cnpj|cnpj|cpf|documento/, NAO_PRESTADOR],
    ['tomador', /tomador|toma.?x?nome|cliente|raz[aã]o\s*social|^nome|destinat/, NAO_PRESTADOR],
    ['liquido', /l[ií]quid|^vliq$/],
    ['valor', /valor\s*(dos?\s*)?(servi[cç]os?|total|bruto|da nota|nf)|^valor$|^total$|^vserv$|^vnf$/],
    ['situacao', /situa[cç][aã]o|status|cancel/],
    ['nbs', /\bnbs\b|^cnbs$/],
    ['codServico', /c[oó]d(igo)?\.?\s*(do\s*)?servi[cç]o|item\s*(da\s*)?lista|c[oó]d(igo)?\.?\s*tribut|^ctribnac$/],
    ['descricao', /discrimina|descri[cç][aã]o|servi[cç]o prestado|^xdescserv$/],
  ];
  function lerPlanilha(linhas) {
    const rows = (linhas || []).map(l => (l || []).map(c => (c instanceof Date ? c : c == null ? '' : String(c).trim())));
    const n0 = c => norm(c instanceof Date ? '' : c);
    const iTit = rows.findIndex(l => l.filter(c => c !== '').length >= 3 && l.some(c => /nota|nfs|n[uú]mero|n[º°o]/i.test(n0(c))) && l.some(c => /valor|total|^vserv$|^vliq$/i.test(n0(c))));
    if (iTit < 0) return { notas: [], colunas: {}, avisos: ['Não achei a linha de títulos (precisa ter número da nota e valor).'] };
    const tit = rows[iTit].map(n0), col = {};
    for (const [k, re, nao] of COLUNAS) {
      const i = tit.findIndex((t, j) => t && re.test(t) && !(nao && nao.test(t)) && !Object.values(col).includes(j));
      if (i >= 0) col[k] = i;
    }
    const avisos = [];
    if (col.valor == null && col.liquido == null) avisos.push('Coluna de valor não encontrada.');
    if (col.tomador == null && col.documento == null) avisos.push('Coluna do tomador (cliente) não encontrada.');
    const notas = [];
    for (const l of rows.slice(iTit + 1)) {
      const g = k => (col[k] != null ? l[col[k]] : '');
      const num = String(g('numero') || '').trim();
      if (!num || /^total/i.test(num)) continue;
      const em = g('emissao');
      notas.push(nota({ tipo: 'planilha', numero: num, emissao: em instanceof Date ? data(em) : data(String(em).slice(0, 10)), tomador: g('tomador'), documento: g('documento'),
        valor: g('valor') !== '' ? g('valor') : g('liquido'), liquido: g('liquido') || g('valor'), descricao: g('descricao'), nbs: g('nbs'), codServico: g('codServico'), cancelada: /cancel/i.test(String(g('situacao'))) }));
    }
    const colunas = Object.fromEntries(Object.entries(col).map(([k, i]) => [k, rows[iTit][i]]));
    return { notas, colunas, avisos };
  }

  // ---------- conciliação ----------
  // contas: as do Conta Azul { id, cliente, documento, referencia, valor (em aberto), total, vencimento, competencia, descricao, criado_em, status }
  // No Conta Azul o escritório lança o VALOR LÍQUIDO da nota e põe o nº da nota no "Código de referência".
  // Ordem: vínculo manual → código de referência → cliente (CNPJ ou nome) + valor + data → sugestões (CNPJ + valor, data longe)
  // → provisão (conta do mesmo cliente, sem código de referência, perto da emissão: atualizar valor e referência em vez de criar outra).
  // Contas com código de referência de OUTRA nota nunca casam por valor (são de outra nota).
  const JANELA = 120;
  const ehProvisaoTexto = c => /provis|previs|estimad|a faturar|sem nota/i.test(norm(`${c.descricao || ''} ${c.categoria || ''}`));
  // confere o valor lançado (deve ser o líquido da nota)
  function conferirValor(n, c) {
    const v = r2(c.total || c.valor), liq = n.liquido || n.valor, dif = r2(v - liq);
    if (v === liq) return { valorStatus: 'ok', diferenca: 0, aviso: '' };
    if (v === n.valor && n.valor !== liq)
      return { valorStatus: 'bruto', diferenca: dif, aviso: `lançado pelo valor BRUTO ${n.valor.toFixed(2)}; o certo é o líquido ${liq.toFixed(2)} (diferença ${dif.toFixed(2)})` };
    // já tem recebimento e o total ficou menor: o Conta Azul desconta da conta o desconto/tarifa informado na baixa
    const naBaixa = c.pago > 0 && dif < 0 ? ` — provável desconto/tarifa lançado na baixa do recebimento (${(-dif).toFixed(2)}): confira as baixas no Conta Azul` : '';
    return { valorStatus: 'diverge', diferenca: dif, naBaixa: !!naBaixa, aviso: `valor diverge: líquido da nota ${liq.toFixed(2)} × Conta Azul ${v.toFixed(2)} (diferença ${dif.toFixed(2)})${naBaixa}` };
  }
  // ---------- PDF da nota (DANFSe / nota da prefeitura) ----------
  // Descobre de qual nota é o PDF pelo nome do arquivo e/ou pelo texto da 1ª página:
  // chave de acesso da NFS-e Nacional (50 dígitos; o nº da nota fica nas posições 24–36), "Número da NFS-e 201", "NFS 201" no nome.
  const numDaChave = ch => String(+ch.slice(23, 36) || '');
  function infoPdf(nomeArquivo, texto = '') {
    const nome = String(nomeArquivo || '').replace(/\.pdf$/i, ''), t = String(texto || '');
    const chave = (nome.match(/\d{50}/) || t.replace(/[\s.]/g, '').match(/(?<!\d)\d{50}(?!\d)/) || [])[0] || '';
    if (chave) return { chave, numero: numDaChave(chave) };
    const tn = norm(t);
    const m = tn.match(/numero d[ao] (?:nfs-?e|nota(?: fiscal)?)(?: de servicos?)?\s*[:\-]?\s*(\d{1,9})\b/) || tn.match(/\bnfs-?e\s*n[º°o.]*\s*[:\-]?\s*(\d{1,9})\b/);
    if (m) return { chave: '', numero: String(+m[1]) };
    const c = citacoes(nome).map(x => x.num);
    return { chave: '', numero: c.length === 1 ? c[0] : '' };
  }
  // nota do PDF: pela chave, ou pelo número (se houver uma só nota com esse número)
  function notaDoPdf(info, notas) {
    if (info.chave) { const n = (notas || []).find(n => n.chave === info.chave); if (n) return n; }
    if (!info.numero) return null;
    const l = (notas || []).filter(n => String(n.numero).replace(/^0+/, '') === info.numero && n.tipo !== 'NF-e');
    return l.length === 1 ? l[0] : null;
  }

  // ---------- números de nota citados num texto (código de referência ou descrição) ----------
  // Aceita NFS / NFS-e / NFSe (serviço), NF-e / NFe / DANFE (produto), NF / Nota / nº (qualquer uma);
  // listas e faixas: "NFs 450 A 452", "NF 450, 451 e 452", "NFS 450/451", "NFS-e 450-452".
  // Ignora: ano depois de barra ("417/2026"), série/parcela menor depois de hífen ("201-1"), números de
  // contrato/pedido/parcela/boleto/OS/CPF/CNPJ e, na descrição (exigePrefixo), números soltos sem NF antes.
  const IGNORAR = /^(contratos?|pedidos?|parcelas?|boletos?|os|o\.s|faturas?|propostas?|cpf|cnpj|tel|fone|cep|rps|lotes?|processos?|guias?|matriculas?|cod|codigo|ref)$/;
  const tipoDoPrefixo = w => /^nfs/.test(w) ? 'nfs' : /^(nf-?e|danfe)$/.test(w) ? 'nfe' : /^(nf|nfs?|notas?|n|no|nº|n°|numero|numeros)$/.test(w) ? '' : null;
  function citacoes(txt, exigePrefixo = false) {
    const s = norm(txt).replace(/n\s*[º°]/g, ' nº ').replace(/\bnotas?\s+fisca(l|is)\b/g, ' nota ');
    const out = [], re = /(nfs-?e|nf-?e|[a-zº°]+)|(\d+)|([,;\/&–-])/g;
    let tipo = null, bloq = false, ult = null, faixa = false, barra = false, hifen = false, m;
    const add = (num, t) => { const z = String(num); if (z !== '0' && z.length <= 7 && !out.some(o => o.num === z && o.tipo === t)) out.push({ num: z, tipo: t }); };
    while ((m = re.exec(s))) {
      if (m[1]) {
        const w = m[1], t = tipoDoPrefixo(w);
        if (t !== null && !(t === '' && (w === 'n' || w === 'no') && tipo !== null)) { tipo = t === '' && tipo ? tipo : t; bloq = false; ult = null; faixa = false; continue; }
        if (/^(a|ate|ao|à)$/.test(w) && ult != null) { faixa = true; continue; }
        if (w === 'e' || w === 's') continue;
        if (IGNORAR.test(w)) { bloq = true; tipo = null; ult = null; continue; }
        tipo = null; ult = null; bloq = false;                                                             // outra palavra encerra a citação
        faixa = false; continue;
      }
      if (m[3]) { if (m[3] === '/') barra = true; else if (/[-–]/.test(m[3])) { if (ult != null) faixa = true; hifen = true; } continue; }
      const n = +m[2], antes = s[m.index - 1] || '', antes2 = s[m.index - 2] || '';
      const eraBarra = barra, eraHifen = hifen; barra = hifen = false;
      const depois = s.slice(m.index + m[2].length, m.index + m[2].length + 2);
      if (((antes === '.' || antes === ',') && /\d/.test(antes2)) || /^[.,]\d/.test(depois)) { ult = null; continue; } // 8.728,05: valor, não nota
      if (bloq || (exigePrefixo && tipo === null)) { ult = n; faixa = false; continue; }
      if (eraBarra && /^(19|20)\d\d$/.test(m[2])) { faixa = false; continue; }                              // 417/2026
      if (faixa && ult != null && n > ult && n - ult <= 60) { for (let i = ult + 1; i <= n; i++) add(i, tipo || ''); ult = n; faixa = false; continue; }
      if (eraHifen && ult != null && n < ult) { faixa = false; continue; }                                    // 201-1: série/parcela
      if (eraBarra && ult != null && n <= 12 && /^(0?[1-9]|1[0-2])$/.test(m[2]) && s[m.index + m[2].length] === '/') { faixa = false; continue; } // 10/11/2026
      faixa = false; add(n, tipo || ''); ult = n;
    }
    return out;
  }
  const numerosRef = txt => [...new Set(citacoes(txt).map(c => c.num))];
  const tipoNota = n => (n.tipo === 'NF-e' ? 'nfe' : n.tipo === 'manual' ? '' : 'nfs');
  const compat = (t, n) => !t || !tipoNota(n) || t === tipoNota(n);
  // código de referência no padrão do escritório: "NFS 201", "NFe 1234", "NFS 450 A 452"
  function refPadrao(lista) {
    const ns = lista.map(n => +String(n.numero).replace(/\D/g, '')).filter(Boolean).sort((a, b) => a - b), nfe = lista.some(n => tipoNota(n) === 'nfe'), pre = nfe ? 'NFe' : 'NFS', pl = nfe ? 'NFes' : 'NFs';
    if (!ns.length) return '';
    const seguidos = ns.every((v, i) => !i || v === ns[i - 1] + 1);
    return ns.length === 1 ? `${pre} ${ns[0]}` : seguidos ? `${pl} ${ns[0]} A ${ns[ns.length - 1]}` : `${pl} ${ns.join(', ')}`;
  }
  // opts.de / opts.ate (AAAA-MM-DD): só as notas emitidas no período entram na lista e nos totais
  // (as de fora continuam valendo para achar a conta, para o recebimento delas não virar "sem nota")
  function conciliar(notas, contas, vinculos = {}, opts = {}) {
    contas = contas || [];
    const usadas = new Set(); let linhas = [];
    let validas = (notas || []).filter(n => !n.cancelada);
    const chave = n => `${n.tipo === 'NF-e' ? 'nfe|' : ''}${n.documento || norm(n.tomador)}|${n.numero}`;   // NF-e e NFS-e podem ter o mesmo número
    // caches: a comparação de nomes é cara e se repete (mesmo cliente × mesmo tomador em muitas contas)
    const semZero = s => soDig(s).replace(/^0+/, '');
    const docC = new Map(contas.map(c => [c.id, soDig(c.documento)]));
    // referência antiga gravada pelo robô ("receber:NFS-e Nacional:CNPJ:448"): só o último pedaço é o nº da nota
    const refRobo = c => /^(receber|conciliacao):/i.test(String(c.referencia || '').trim());
    const refLimpa = c => refRobo(c) ? String(c.referencia).trim().split(':').pop() : c.referencia;
    const citRef = new Map(contas.map(c => [c.id, citacoes(refLimpa(c))]));             // nº(s) de nota do código de referência (com o tipo)
    const refsC = new Map(contas.map(c => [c.id, [...new Set(citRef.get(c.id).map(x => x.num))]]));
    const refC = new Map(contas.map(c => [c.id, refsC.get(c.id).join(',')]));
    const citDesc = new Map(contas.map(c => [c.id, citacoes(c.descricao, true)]));       // notas citadas na descrição ("NFS 201 ...")
    // empresa sem NF-e (só serviço): NF / NFS / NFe na referência valem igual — conta só o número
    const temNFe = (notas || []).some(n => tipoNota(n) === 'nfe');
    const compatL = (t, n) => !temNFe || compat(t, n);
    const existeNota = new Set((notas || []).map(n => `${tipoNota(n)}|${semZero(n.numero)}`));
    // a referência serve para a nota? mesmo número e tipo compatível; tipo trocado ("NFe" numa NFS-e) só vale se não existir nota do outro tipo com o número
    const refServe = (n, c) => { const z = semZero(n.numero), l = citRef.get(c.id).filter(x => x.num === z);
      if (l.some(x => compatL(x.tipo, n))) return 'ok';
      return l.some(x => !existeNota.has(`${x.tipo}|${z}`)) ? 'tipo' : null; };
    const vC = new Map(contas.map(c => [c.id, r2(c.total || c.valor)]));
    const nomes = new Map(), reNum = new Map();
    const mesmoDoc = (n, c) => !!(n.documento && docC.get(c.id) && docC.get(c.id) === n.documento);
    const mesmoNome = (a, b) => { const k = `${a}\u0000${b}`; let r = nomes.get(k); if (r === undefined) { r = !!mesmoCredor(a, b); nomes.set(k, r); } return r; };
    const mesmoCliente = (n, c) => mesmoDoc(n, c) || mesmoNome(c.cliente, n.tomador);
    const temNumero = (n, c) => citDesc.get(c.id).some(x => x.num === semZero(n.numero) && compatL(x.tipo, n));
    const mesmaRef = (n, c) => refServe(n, c) != null;
    const valorOk = (n, c) => { const v = vC.get(c.id); return v === n.valor || v === n.liquido; };
    const diaN = new Map(), dia = d => { let v = diaN.get(d); if (v === undefined) { v = Math.round(Date.parse(d + 'T12:00:00') / 864e5); diaN.set(d, v); } return v; };
    const dd = (a, b) => dia(b) - dia(a);                                   // = dias(a, b), com cache
    const perto = (n, c, ant = 15, dep = JANELA) => {
      if (n.emissao && c.competencia && n.emissao.slice(0, 7) === c.competencia.slice(0, 7)) return true;
      if (!n.emissao || !c.vencimento) return false;
      const d = dd(n.emissao, c.vencimento); return d >= -ant && d <= dep;
    };
    const distancia = (n, c) => { const d = c.competencia || c.vencimento; return n.emissao && d ? Math.abs(dd(n.emissao, d)) : 99; };
    const conc = (n, c, extra) => { usadas.add(c.id); linhas.push({ tipo: 'conciliada', nota: n, conta: c, ...conferirValor(n, c), ...extra }); };
    const melhor = (n, nota) => { let m = null, mp = -Infinity; for (const c of contas) { if (usadas.has(c.id)) continue; const p = nota(c); if (p != null && p > mp) { mp = p; m = c; } } return m; };

    // 1. vínculos feitos à mão (nota → conta)
    const porChave = new Map(validas.map(n => [chave(n), n]));
    for (const [k, id] of Object.entries(vinculos || {})) {
      const n = porChave.get(k), c = contas.find(x => x.id === id);
      if (n && c && !usadas.has(c.id)) { conc(n, c, { manual: true }); porChave.delete(k); }
    }
    let resto = [...porChave.values()].sort((a, b) => String(a.emissao).localeCompare(String(b.emissao)));
    const tirar = n => { resto = resto.filter(x => x !== n); };
    // 2. código de referência = nº da nota (vale mesmo sem cliente na conta)
    const porRef = new Map(); for (const c of contas) for (const r of refsC.get(c.id)) (porRef.get(r) || porRef.set(r, []).get(r)).push(c);
    // 2a. um lançamento para várias notas ("NFs 450 A 452"): concilia todas e confere a soma dos líquidos
    const porNum = new Map(); for (const n of resto) { const z = semZero(n.numero); (porNum.get(z) || porNum.set(z, []).get(z)).push(n); }
    const canceladaNum = new Map((notas || []).filter(n => n.cancelada).map(n => [semZero(n.numero), n]));
    for (const c of contas) {
      const nums = refsC.get(c.id); if (nums.length < 2 || usadas.has(c.id)) continue;
      let doGrupo = nums.map(z => (porNum.get(z) || []).filter(n => resto.includes(n) && mesmaRef(n, c))).map(l => l.find(n => mesmoCliente(n, c)) || l[0]).filter(Boolean);
      if (doGrupo.some(n => mesmoCliente(n, c))) doGrupo = doGrupo.filter(n => mesmoCliente(n, c));   // números iguais de outro cliente ficam fora
      if (!doGrupo.length) continue;
      const achados = new Set(doGrupo.map(n => semZero(n.numero)));
      const canc = nums.filter(z => !achados.has(z) && canceladaNum.has(z)), faltam = nums.filter(z => !achados.has(z) && !canceladaNum.has(z));
      const liquido = r2(doGrupo.reduce((t, n) => t + (n.liquido || n.valor), 0)), bruto = r2(doGrupo.reduce((t, n) => t + n.valor, 0));
      const cv = conferirValor({ valor: bruto, liquido }, c);
      const lista = doGrupo.map(n => n.numero).join(', ');
      let st = cv.valorStatus, aviso = `um lançamento para ${nums.length} notas (${lista}) — soma dos líquidos ${liquido.toFixed(2)}`;
      if (faltam.length) { st = 'incompleto'; aviso += `; nota(s) ${faltam.join(', ')} não estão na importação — importe-as para conferir o valor`; }
      else if (cv.valorStatus !== 'ok') aviso += `: ${cv.aviso}`;
      if (canc.length) { st = st === 'ok' ? 'diverge' : st; aviso += `; a nota ${canc.join(', ')} está CANCELADA — retire-a do lançamento`; }
      const grupo = { numeros: nums, notas: doGrupo.map(n => n.numero), faltam, canceladas: canc, liquido };
      usadas.add(c.id);
      doGrupo.forEach((n, i) => {
        linhas.push({ tipo: 'conciliada', nota: n, conta: c, pelaRef: true, grupo, aviso,
          ...(i === 0 ? { valorStatus: st, diferenca: faltam.length ? 0 : cv.diferenca, naBaixa: cv.naBaixa } : { valorStatus: 'ok', diferenca: 0, grupoSeguinte: true }) });
        tirar(n);
      });
    }
    const melhorEm = (lista, nota) => { let m = null, mp = -Infinity; for (const c of lista || []) { if (usadas.has(c.id)) continue; const p = nota(c); if (p != null && p > mp) { mp = p; m = c; } } return m; };
    for (const n of [...resto]) {
      const c = melhorEm((porRef.get(semZero(n.numero)) || []).filter(c => refsC.get(c.id).length === 1 && mesmaRef(n, c)),
        c => (refServe(n, c) === 'ok' ? 40 : 0) + (mesmoCliente(n, c) ? 20 : 0) + (valorOk(n, c) ? 10 : 0));
      if (c) { conc(n, c, { pelaRef: true, tipoTrocado: refServe(n, c) === 'tipo' }); tirar(n); }
    }
    // notas canceladas que estão lançadas no Conta Azul (pelo código de referência ou nº na descrição do mesmo cliente)
    for (const n of (notas || []).filter(n => n.cancelada)) {
      const c = melhor(n, c => (mesmaRef(n, c) ? 2 : mesmoCliente(n, c) && temNumero(n, c) ? 1 : null));
      if (c) { usadas.add(c.id); linhas.push({ tipo: 'cancelada', nota: n, conta: c, aviso: `a nota ${n.numero} foi CANCELADA, mas está lançada no Conta Azul — exclua ou ajuste o lançamento` }); }
    }
    const provTxt = new Map(contas.map(c => [c.id, ehProvisaoTexto(c)]));
    // descrição que cita OUTRA nota ("NFS 201 ...") não é desta nota
    const outraNota = (n, c) => { const l = citDesc.get(c.id); return l.length > 0 && !temNumero(n, c); };
    // conta que vence antes da emissão da nota não é dela (a conta nasce da nota)
    const venceAntes = (n, c, folga = 5) => !!(n.emissao && c.vencimento && dd(n.emissao, c.vencimento) < -folga);
    const livre = c => !usadas.has(c.id) && !refC.get(c.id);    // sem código de referência de outra nota
    // 3. automático: mesmo cliente (CNPJ ou nome) + valor + data perto (ou nº da nota na descrição)
    for (const n of [...resto]) {
      const c = melhor(n, c => (livre(c) && valorOk(n, c) && (temNumero(n, c) || (perto(n, c) && !outraNota(n, c))) && mesmoCliente(n, c) ? (temNumero(n, c) ? 200 : 100) + (mesmoDoc(n, c) ? 20 : 0) - Math.min(distancia(n, c), 99) : null));
      if (c) { conc(n, c, { pelo: mesmoDoc(n, c) ? 'CNPJ' : 'nome' }); tirar(n); }
    }
    // 4. nº da nota na descrição com valor diferente
    for (const n of [...resto]) {
      const c = melhor(n, c => (livre(c) && temNumero(n, c) && mesmoCliente(n, c) ? 1 : null));
      if (c) { conc(n, c, { pelo: 'número na descrição' }); tirar(n); }
    }
    // 5. sugestões (confirmar à mão): mesmo CNPJ/cliente e mesmo valor, mas data longe
    for (const n of [...resto]) {
      const c = melhor(n, c => (livre(c) && valorOk(n, c) && !venceAntes(n, c) && !outraNota(n, c) && mesmoCliente(n, c) ? (mesmoDoc(n, c) ? 1000 : 0) - distancia(n, c) : null));
      if (c) { usadas.add(c.id); tirar(n); linhas.push({ tipo: 'sugestao', nota: n, conta: c, pelo: mesmoDoc(n, c) ? 'CNPJ' : 'nome', ...conferirValor(n, c),
        aviso: `sugestão pelo ${mesmoDoc(n, c) ? 'CNPJ' : 'nome do cliente'} e valor (datas distantes) — confira e aceite` }); }
    }
    // 6. provisão: conta do mesmo cliente, sem código de referência, perto da emissão (ou com "provisão" na descrição) e valor diferente
    for (const n of [...resto]) {
      const c = melhor(n, c => (livre(c) && !outraNota(n, c) && !venceAntes(n, c, 15) && (perto(n, c, 45, 75) || (provTxt.get(c.id) && perto(n, c, 90, 150))) && mesmoCliente(n, c) ? (provTxt.get(c.id) ? 500 : 0) + (mesmoDoc(n, c) ? 50 : 0) - distancia(n, c) : null));
      if (c) { usadas.add(c.id); tirar(n); const liq = n.liquido || n.valor;
        linhas.push({ tipo: 'provisao', nota: n, conta: c, pelo: mesmoDoc(n, c) ? 'CNPJ' : 'nome', diferenca: r2(r2(c.total || c.valor) - liq),
          aviso: `provisão do Conta Azul (${r2(c.total || c.valor).toFixed(2)}) para esta nota: atualizar para o líquido ${liq.toFixed(2)} e pôr o nº ${n.numero} no código de referência — não criar outro lançamento` }); }
    }
    for (const n of resto) linhas.push({ tipo: 'faltante', nota: n });
    for (const c of contas) if (!usadas.has(c.id)) linhas.push({ tipo: 'sem_nota', conta: c, provisao: !refC.get(c.id) && ehProvisaoTexto(c) });
    // ajustes a fazer no Conta Azul para deixar o lançamento no padrão (referência = nº da nota; descrição sem nota errada)
    const porConta = new Map(); for (const l of linhas) if (l.conta && l.nota && l.tipo !== 'cancelada') (porConta.get(l.conta.id) || porConta.set(l.conta.id, []).get(l.conta.id)).push(l);
    for (const [, ls] of porConta) {
      const c = ls[0].conta, notasL = ls.map(l => l.nota), ajustes = [];
      const padrao = refPadrao(notasL), cit = citRef.get(c.id);
      if (refRobo(c)) ajustes.push({ campo: 'referencia', de: c.referencia, para: padrao, motivo: 'código gerado pelo robô fora do padrão' });
      else if (!String(c.referencia || '').trim()) ajustes.push({ campo: 'referencia', para: padrao, motivo: 'código de referência vazio' });
      else if (ls.some(l => l.tipoTrocado)) ajustes.push({ campo: 'referencia', de: c.referencia, para: padrao, motivo: `a referência indica ${cit.some(x => x.tipo === 'nfe') ? 'NF-e (produto)' : 'NFS-e (serviço)'}, mas a nota é ${tipoNota(notasL[0]) === 'nfe' ? 'NF-e' : 'NFS-e'}` });
      else if (!notasL.every(n => refsC.get(c.id).includes(semZero(n.numero)))) ajustes.push({ campo: 'referencia', de: c.referencia, para: padrao, motivo: 'a referência não traz o número desta nota' });
      else if (!cit.length) ajustes.push({ campo: 'referencia', de: c.referencia, para: padrao, motivo: 'referência sem número de nota' });
      const erradas = citDesc.get(c.id).filter(x => !notasL.some(n => semZero(n.numero) === x.num));
      // cliente do lançamento diferente do tomador da nota (pelo CNPJ/CPF; sem documento no Conta Azul, pelo nome)
      const fmtDoc = d => d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d;
      const outros = notasL.filter(n => !mesmoCliente(n, c));
      if (outros.length) {
        const n = outros[0], semCli = !c.cliente || c.cliente === '—', dc = docC.get(c.id);
        ajustes.push({ campo: 'cliente', de: semCli ? '' : `${c.cliente}${dc ? ` (${fmtDoc(dc)})` : ''}`, para: `${n.tomador}${n.documento ? ` (${fmtDoc(n.documento)})` : ''}`,
          motivo: semCli ? 'lançamento sem cliente' : dc && n.documento ? 'CNPJ/CPF do cliente diferente do tomador da nota' : 'nome do cliente diferente do tomador da nota — confira' });
      }
      // descrição do lançamento deve seguir a da nota ("NFS 430 - <discriminação>"); lançamento de várias notas fica como está
      const esperada = ls.length === 1 && notasL[0].descricao ? descricaoLancamento(notasL[0]).texto : '';
      const motivos = [];
      if (erradas.length && ls[0].tipo === 'conciliada') motivos.push(`a descrição cita a nota ${erradas.map(x => x.num).join(', ')}, mas o lançamento é da nota ${notasL.map(n => n.numero).join(', ')}`);
      const nd = x => norm(x).replace(/[^a-z0-9]+/g, ' ').trim();
      if (esperada && ['conciliada', 'provisao'].includes(ls[0].tipo) && nd(c.descricao) !== nd(esperada)) motivos.push('descrição diferente da descrição da nota');
      if (motivos.length) ajustes.push({ campo: 'descricao', de: c.descricao || '', para: esperada, motivo: motivos.join('; ') });
      if (ajustes.length) for (const l of ls) l.ajustes = ajustes;
    }
    const noPeriodo = n => !n.emissao || ((!opts.de || n.emissao >= opts.de) && (!opts.ate || n.emissao <= opts.ate));
    const foraPeriodo = (notas || []).filter(n => !noPeriodo(n)).length;
    if (foraPeriodo) { linhas = linhas.filter(l => !l.nota || noPeriodo(l.nota)); notas = notas.filter(noPeriodo); validas = validas.filter(noPeriodo); }
    const conta = t => linhas.filter(l => l.tipo === t).length;
    const soma = t => r2(linhas.filter(l => l.tipo === t).reduce((s, l) => s + (l.nota ? (l.nota.liquido || l.nota.valor) : r2(l.conta.total || l.conta.valor)), 0));
    const divergentes = linhas.filter(l => l.tipo === 'conciliada' && l.valorStatus !== 'ok');
    return { linhas, resumo: { notas: validas.length, canceladas: (notas || []).length - validas.length, canceladasLancadas: conta('cancelada'),
      conciliadas: conta('conciliada'), divergentes: divergentes.length, valorDivergente: r2(divergentes.reduce((s, l) => s + l.diferenca, 0)),
      sugestoes: conta('sugestao'), ajustes: new Set(linhas.filter(l => l.ajustes).map(l => l.conta.id)).size, provisoes: conta('provisao'), faltantes: conta('faltante'), semNota: conta('sem_nota'),
      valorFaltantes: soma('faltante'), valorSemNota: soma('sem_nota'), foraPeriodo }, chave };
  }

  // junta notas novas às já importadas (sem duplicar a mesma nota do mesmo tomador)
  function juntarNotas(antigas, novas) {
    // mesma nota = mesmo tipo e número (sem zeros à esquerda), salvo se os CNPJs/CPFs dos tomadores forem diferentes
    // (XML e planilha da mesma nota, ou planilha sem o documento do tomador, não duplicam)
    const num = n => `${n.tipo === 'NF-e' ? 'nfe' : 'nfs'}|${soDig(n.numero).replace(/^0+/, '') || norm(n.numero)}`;
    const porNum = new Map(), lista = [];
    const achar = n => (porNum.get(num(n)) || []).find(a => !a.documento || !n.documento || a.documento === n.documento);
    const por = n => { const a = achar(n); if (a) { Object.assign(a, Object.fromEntries(Object.entries(n).filter(([, v]) => v !== '' && v != null))); return false; }
      const o = { ...n }; lista.push(o); (porNum.get(num(o)) || porNum.set(num(o), []).get(num(o))).push(o); return true; };
    for (const n of antigas || []) por(n);
    let novasQtd = 0;
    for (const n of novas || []) if (por(n)) novasQtd++;
    return { notas: lista, novas: novasQtd };
  }

  // nome do paciente na discriminação da nota: "... da paciente ZAE DA SILVA QUEIROZ", "Paciente: Fulano, relativo ..."
  function pacienteDe(texto) {
    const t = String(texto || '').replace(/\s+/g, ' ');
    const m = t.match(/\bpaciente\b\s*[:\-–]?\s*(?:sr\.?a?\s+|sra\.?\s+)?([A-Za-zÀ-ÿ'][A-Za-zÀ-ÿ' ]{2,80}?)(?=\s*[,.;:()\/]|\s+-\s|\s+(?:relativ|referent|ref\b|no m[eê]s|do m[eê]s|m[eê]s\b|per[ií]odo|compet|cpf|nf|nota|atendid|internad|em\s+\d|de\s+\d|\d)|$)/i);
    if (!m || /^(diversos|varios|vários|conforme|atendid|internad|em|do|da|de|no|na)\b/i.test(m[1].trim())) return '';
    return m[1].trim().split(' ').filter(Boolean).slice(0, 8).join(' ');
  }
  // sugestão para lançar a nota faltante no Conta Azul
  // descrição do lançamento = nº da nota + a discriminação da nota como está (paciente, protocolo, mês… do jeito que a nota traz);
  // o cliente já fica no campo Cliente do Conta Azul. Corta em 200 caracteres sem partir palavra.
  function descricaoLancamento(n) {
    const ini = `${n.tipo === 'NF-e' ? 'NF-e' : 'NFS'} ${n.numero}`, disc = String(n.descricao || '').replace(/\s+/g, ' ').trim();
    let t = disc ? `${ini} - ${disc}` : ini;
    if (t.length > 200) t = t.slice(0, 199).replace(/\s+\S*$/, '') + '…';
    return { texto: t, paciente: pacienteDe(n.descricao) };
  }
  function sugestao(n, prazoDias = 30) {
    const venc = n.emissao ? CP.data(new Date(Date.parse(n.emissao + 'T12:00:00') + prazoDias * 864e5)) : '';
    const d = descricaoLancamento(n);
    return { descricao: d.texto, valor: n.liquido || n.valor, paciente: d.paciente,
      competencia: n.emissao, vencimento: venc, observacao: n.descricao ? `Nota ${n.numero}: ${n.descricao}`.slice(0, 200) : '' };
  }

  const api = { lerXML, lerPlanilha, conciliar, conferirValor, numerosRef, citacoes, refPadrao, infoPdf, notaDoPdf, pacienteDe, descricaoLancamento, juntarNotas, sugestao, tag };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ContasReceber = api;
})(typeof window !== 'undefined' ? window : globalThis);
