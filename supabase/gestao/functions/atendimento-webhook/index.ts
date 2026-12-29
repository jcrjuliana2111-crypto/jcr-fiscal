// Edge Function atendimento-webhook — projeto onecnoicxqjhgolqncjj. Publicar SEM verificação de JWT (verify_jwt = false):
// quem chama é a Evolution API (WhatsApp) e o Telegram, não o portal.
//
// Segurança: toda chamada precisa do segredo ATD_WEBHOOK_SEGREDO (secrets do Supabase):
//   - Evolution API: na URL do webhook, ...?canal=<id do canal>&segredo=<ATD_WEBHOOK_SEGREDO>
//   - Telegram: no cabeçalho X-Telegram-Bot-Api-Secret-Token (definido pelo setWebhook)
// Os dois webhooks são configurados pelo próprio portal (aba Conversas → Canais), pela função atendimento-enviar.
//
// O que faz: grava cada mensagem (recebida ou enviada pelo celular) em atd_mensagens pela função atd_registrar,
// e mantém o estado da conexão do WhatsApp em atd_canais. Grupos e status do WhatsApp são ignorados.
import { createClient } from "npm:@supabase/supabase-js@2";

const ok = (body: unknown = { ok: true }) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const igual = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

// deno-lint-ignore no-explicit-any
type Any = any;

// Texto e tipo de uma mensagem do WhatsApp (formato Baileys, usado pela Evolution API)
function lerWhatsApp(m: Any): { tipo: string; texto: string; arquivo: string } {
  if (!m) return { tipo: "outro", texto: "", arquivo: "" };
  if (m.ephemeralMessage) return lerWhatsApp(m.ephemeralMessage.message);
  if (m.viewOnceMessage) return lerWhatsApp(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2) return lerWhatsApp(m.viewOnceMessageV2.message);
  if (m.documentWithCaptionMessage) return lerWhatsApp(m.documentWithCaptionMessage.message);
  if (m.editedMessage) return lerWhatsApp(m.editedMessage.message?.protocolMessage?.editedMessage || m.editedMessage.message);
  if (typeof m.conversation === "string") return { tipo: "texto", texto: m.conversation, arquivo: "" };
  if (m.extendedTextMessage) return { tipo: "texto", texto: m.extendedTextMessage.text || "", arquivo: "" };
  if (m.imageMessage) return { tipo: "imagem", texto: m.imageMessage.caption || "", arquivo: "" };
  if (m.videoMessage) return { tipo: "video", texto: m.videoMessage.caption || "", arquivo: "" };
  if (m.audioMessage) return { tipo: "audio", texto: "", arquivo: "" };
  if (m.documentMessage) return { tipo: "documento", texto: m.documentMessage.caption || "", arquivo: m.documentMessage.fileName || m.documentMessage.title || "" };
  if (m.stickerMessage) return { tipo: "figurinha", texto: "", arquivo: "" };
  if (m.locationMessage) return { tipo: "localizacao", texto: [m.locationMessage.name, m.locationMessage.address].filter(Boolean).join(" — "), arquivo: "" };
  if (m.contactMessage) return { tipo: "contato", texto: m.contactMessage.displayName || "", arquivo: "" };
  if (m.buttonsResponseMessage) return { tipo: "texto", texto: m.buttonsResponseMessage.selectedDisplayText || "", arquivo: "" };
  if (m.listResponseMessage) return { tipo: "texto", texto: m.listResponseMessage.title || "", arquivo: "" };
  return { tipo: "outro", texto: "", arquivo: "" };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return ok({ ok: true, info: "atendimento-webhook" });
  const segredo = Deno.env.get("ATD_WEBHOOK_SEGREDO") || "";
  const url = new URL(req.url);
  const veioTelegram = req.headers.has("x-telegram-bot-api-secret-token");
  const recebido = veioTelegram ? (req.headers.get("x-telegram-bot-api-secret-token") || "") : (url.searchParams.get("segredo") || "");
  if (!igual(recebido, segredo)) return new Response("não autorizado", { status: 401 });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let corpo: Any;
  try { corpo = await req.json(); } catch { return ok({ ok: false, erro: "json" }); }

  const registrar = (p: Record<string, unknown>) => sb.rpc("atd_registrar", {
    p_canal: p.canal, p_externo: p.externo, p_nome: p.nome ?? null, p_telefone: p.telefone ?? null, p_usuario_tg: p.usuario_tg ?? null,
    p_externo_id: p.externo_id, p_direcao: p.direcao, p_tipo: p.tipo, p_texto: p.texto ?? null, p_arquivo: p.arquivo ?? null,
    p_enviado_por: null, p_em: p.em ?? null,
  });

  // ── Telegram (bot) ──
  if (veioTelegram) {
    const msg = corpo.message || corpo.edited_message;
    if (!msg || msg.chat?.type !== "private") return ok();
    const de = msg.from || {};
    let tipo = "texto", texto = msg.text || msg.caption || "", arquivo = "";
    if (msg.photo) tipo = "imagem";
    else if (msg.voice || msg.audio) tipo = "audio";
    else if (msg.video || msg.video_note) tipo = "video";
    else if (msg.document) { tipo = "documento"; arquivo = msg.document.file_name || ""; }
    else if (msg.sticker) tipo = "figurinha";
    else if (msg.location) tipo = "localizacao";
    else if (msg.contact) { tipo = "contato"; texto = [msg.contact.first_name, msg.contact.phone_number].filter(Boolean).join(" "); }
    else if (!msg.text) tipo = "outro";
    const { error } = await registrar({
      canal: "telegram", externo: String(msg.chat.id), nome: [de.first_name, de.last_name].filter(Boolean).join(" "),
      usuario_tg: de.username ? "@" + de.username : null, externo_id: "tg-" + msg.chat.id + "-" + msg.message_id + (corpo.edited_message ? "-e" : ""),
      direcao: "entrada", tipo, texto, arquivo, em: new Date((msg.date || Date.now() / 1000) * 1000).toISOString(),
    });
    if (error) console.error("telegram", error);
    return ok();
  }

  // ── WhatsApp (Evolution API) ──
  const canal = url.searchParams.get("canal") || "";
  if (!canal) return ok({ ok: false, erro: "canal" });
  const evento = String(corpo.event || "").toLowerCase().replace(/_/g, ".");

  if (evento === "connection.update") {
    const estado = corpo.data?.state || corpo.data?.connection || null;
    if (estado) await sb.from("atd_canais").update({ estado }).eq("id", canal);
    return ok();
  }
  if (evento !== "messages.upsert") return ok();

  const lista: Any[] = Array.isArray(corpo.data) ? corpo.data : (corpo.data?.messages || [corpo.data]);
  for (const d of lista) {
    const key = d?.key || {};
    let jid: string = key.remoteJid || "";
    if (!jid || jid.endsWith("@g.us") || jid === "status@broadcast" || jid.endsWith("@newsletter") || jid.endsWith("@broadcast")) continue;
    // Contas novas do WhatsApp podem vir com id "@lid": usa o número real quando a Evolution informar
    if (jid.endsWith("@lid")) jid = key.remoteJidAlt || key.senderPn || d.senderPn || jid;
    const numero = jid.split("@")[0].split(":")[0];
    const { tipo, texto, arquivo } = lerWhatsApp(d.message);
    if (d.message?.protocolMessage || d.message?.reactionMessage) continue; // apagadas, reações etc.
    const ts = Number(d.messageTimestamp || 0);
    const { error } = await registrar({
      canal, externo: numero, nome: key.fromMe ? null : (d.pushName || null), telefone: /^\d{8,15}$/.test(numero) ? numero : null,
      externo_id: key.id || null, direcao: key.fromMe ? "saida" : "entrada", tipo, texto, arquivo,
      em: ts ? new Date(ts * 1000).toISOString() : null,
    });
    if (error) console.error("whatsapp", error);
  }
  return ok();
});
