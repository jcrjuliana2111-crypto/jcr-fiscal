// Decide o que o robô de respostas do CRM diz (sem acesso ao banco; testado em tests/robo-atendimento.test.js).
// cfg vem de crm_config "chatbot": { ativo, canais[], saudacao, foraHorario, dias[0-6], inicio "08:00", fim "18:00", pausaHoras,
//   regras: [{ palavras: "boleto, segunda via", resposta, humano }] }
export const normal = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const HORA = 3600e3;

export function noHorario(cfg, agora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(agora)).map((x) => [x.type, x.value]));
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), h = `${p.hour}:${p.minute}`;
  return (cfg.dias || [1, 2, 3, 4, 5]).includes(dia) && h >= (cfg.inicio || "08:00") && h < (cfg.fim || "18:00");
}

// c: { canal, tipo, texto, em, agora, classificacao, ultimaPessoa (ms), envios: [{ motivo, em (ms) }] }
export function decidir(cfg, c) {
  if (!cfg || !cfg.ativo || !(cfg.canais || []).includes(c.canal)) return null;
  if (c.agora - c.em > 3 * 60e3) return null; // mensagem antiga (importação de histórico ou reenvio)
  if (["pessoal", "equipe", "fornecedor"].includes(c.classificacao)) return null;
  const pausa = Math.max(1, Number(cfg.pausaHoras) || 12) * HORA, envios = c.envios || [];
  if (c.ultimaPessoa && c.agora - c.ultimaPessoa < pausa) return null; // alguém da equipe (ou a Maju) já está atendendo
  if (envios.some((e) => e.motivo === "humano" && c.agora - e.em < pausa)) return null; // já passou para uma pessoa
  if (envios.filter((e) => c.agora - e.em < HORA).length >= 5) return null; // evita conversa sem fim com outro robô
  const t = ` ${normal(c.texto)} `;
  for (const r of c.tipo === "texto" ? cfg.regras || [] : []) {
    const achou = String(r.palavras || "").split(",").map(normal).filter(Boolean).some((p) => t.includes(` ${p} `));
    if (achou && String(r.resposta || "").trim()) return { texto: r.resposta.trim(), motivo: r.humano ? "humano" : "regra" };
  }
  const recente = envios.some((e) => ["saudacao", "fora"].includes(e.motivo) && c.agora - e.em < 12 * HORA);
  if (recente) return null;
  if (!noHorario(cfg, c.agora)) return String(cfg.foraHorario || "").trim() ? { texto: cfg.foraHorario.trim(), motivo: "fora" } : null;
  return String(cfg.saudacao || "").trim() ? { texto: cfg.saudacao.trim(), motivo: "saudacao" } : null;
}
