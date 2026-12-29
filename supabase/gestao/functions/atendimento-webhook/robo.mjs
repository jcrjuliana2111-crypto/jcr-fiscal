// Decide o que o robô de respostas do CRM diz (sem acesso ao banco; testado em tests/robo-atendimento.test.js).
// cfg vem de crm_config "chatbot": { ativo, canais[], saudacao, foraHorario, dias[0-6], inicio "08:00", fim "18:00", pausaHoras,
//   regras: [{ palavras: "boleto, segunda via", resposta, humano }],
//   opcoes: [{ id, pai: "" | id da opção de cima, titulo, resposta, humano }] }  (menu numerado, em etapas)
export const normal = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const HORA = 3600e3;

export function noHorario(cfg, agora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(agora)).map((x) => [x.type, x.value]));
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), h = `${p.hour}:${p.minute}`;
  return (cfg.dias || [1, 2, 3, 4, 5]).includes(dia) && h >= (cfg.inicio || "08:00") && h < (cfg.fim || "18:00");
}

const filhas = (cfg, pai) => (cfg.opcoes || []).filter((o) => (o.pai || "") === pai);
const lista = (cfg, pai) => filhas(cfg, pai).map((o, i) => `${i + 1} - ${o.titulo}`).join("\n") + (pai ? "\n0 - Voltar ao início" : "");
const comMenu = (cfg, texto, pai = "") => filhas(cfg, pai).length ? [String(texto || "").trim(), lista(cfg, pai)].filter(Boolean).join("\n\n") : String(texto || "").trim();

// c: { canal, tipo, texto, em, agora, classificacao, ultimaPessoa (ms), envios: [{ motivo, em (ms) }] }
export function decidir(cfg, c) {
  if (!cfg || !cfg.ativo || !(cfg.canais || []).includes(c.canal)) return null;
  if (c.agora - c.em > 3 * 60e3) return null; // mensagem antiga (importação de histórico ou reenvio)
  if (["pessoal", "equipe", "fornecedor"].includes(c.classificacao)) return null;
  const pausa = Math.max(1, Number(cfg.pausaHoras) || 12) * HORA, envios = c.envios || [];
  if (c.ultimaPessoa && c.agora - c.ultimaPessoa < pausa) return null; // alguém da equipe (ou a Maju) já está atendendo
  if (envios.some((e) => e.motivo === "humano" && c.agora - e.em < pausa)) return null; // já passou para uma pessoa
  if (envios.filter((e) => c.agora - e.em < HORA).length >= 10) return null; // evita conversa sem fim com outro robô
  const t = ` ${normal(c.texto)} `;
  // Número digitado: vale para o último menu enviado nas últimas 24 horas
  const menu = envios.filter((e) => /^(menu:|saudacao$|fora$)/.test(e.motivo) && c.agora - e.em < 24 * HORA).sort((a, b) => b.em - a.em)[0];
  if (c.tipo === "texto" && menu && filhas(cfg, "").length && /^\s*\d{1,2}\s*$/.test(c.texto)) {
    const n = Number(c.texto), pai = menu.motivo.startsWith("menu:") ? menu.motivo.slice(5) : "";
    if (n === 0) return { texto: comMenu(cfg, "Escolha uma opção:"), motivo: "menu:" };
    const o = filhas(cfg, pai)[n - 1];
    if (!o) return { texto: comMenu(cfg, "Não encontrei essa opção. Escolha um número:", pai), motivo: "menu:" + pai };
    if (filhas(cfg, o.id).length) return { texto: comMenu(cfg, o.resposta || o.titulo, o.id), motivo: "menu:" + o.id };
    return String(o.resposta || "").trim() ? { texto: o.resposta.trim(), motivo: o.humano ? "humano" : "regra" } : null;
  }
  for (const r of c.tipo === "texto" ? cfg.regras || [] : []) {
    const achou = String(r.palavras || "").split(",").map(normal).filter(Boolean).some((p) => t.includes(` ${p} `));
    if (achou && String(r.resposta || "").trim()) return { texto: r.resposta.trim(), motivo: r.humano ? "humano" : "regra" };
  }
  const recente = envios.some((e) => ["saudacao", "fora"].includes(e.motivo) && c.agora - e.em < 12 * HORA);
  if (recente) return null;
  if (!noHorario(cfg, c.agora)) return String(cfg.foraHorario || "").trim() ? { texto: comMenu(cfg, cfg.foraHorario), motivo: "fora" } : null;
  const s = comMenu(cfg, cfg.saudacao);
  return s ? { texto: s, motivo: "saudacao" } : null;
}
