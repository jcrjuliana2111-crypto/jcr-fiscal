// Edge Function atendimento-enviar — projeto onecnoicxqjhgolqncjj (verify_jwt = true).
// Usada pela aba "Conversas" do CRM (usuário logado no Portal).
//
// Secrets necessários (Supabase → Edge Functions → Secrets):
//   (EVOLUTION_URL e EVOLUTION_APIKEY não são mais usados: o envio passa pelo n8n)
//   TELEGRAM_BOT_TOKEN   token do bot de atendimento (@BotFather) — NÃO use o bot da Maju
//   ATD_WEBHOOK_SEGREDO  texto aleatório longo; protege a função atendimento-webhook
//
// Entrada (POST): { acao, ... }
//   enviar          { conversa_id, texto }        → manda a mensagem pelo canal da conversa
//   iniciar         { canal_id, telefone, texto, nome, cliente_id } → primeira mensagem, pelo número escolhido
//   canais                                         → canais com o estado da conexão
//   criar_whatsapp  { id, nome }                   → (admin) cria a instância na Evolution, liga o webhook e devolve o QR Code
//   qrcode          { canal_id }                   → (admin) novo QR Code para conectar/reconectar
//   ligar_telegram  { nome }                       → (admin) liga o webhook do bot
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const TG = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const SEGREDO = Deno.env.get("ATD_WEBHOOK_SEGREDO") || "";
const PROTEGIDAS = ["jcr-wpp", "jcr-novo"]; // conexões da Maju na Evolution: o Portal nunca troca o webhook delas
const WEBHOOK = `${(Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "")}/functions/v1/atendimento-webhook`;

// deno-lint-ignore no-explicit-any
type Any = any;
// 29/12/2026: o Portal não fala direto com a Evolution (a chave dela fica só no n8n).
// Os pedidos vão para o fluxo "Portal JCR — Enviar WhatsApp (Central de Conversas)" no n8n, protegido pelo ATD_WEBHOOK_SEGREDO,
// que só aceita enviar texto e consultar o estado da conexão dos números jcr-wpp e jcr-novo.
const N8N_WHATS = "https://n8n.jcrconsultoriatributaria.com.br/webhook/portal-whatsapp";
async function evo(caminho: string, metodo = "GET", corpo?: unknown): Promise<Any> {
  if (!SEGREDO) throw new Error("Falta o secret ATD_WEBHOOK_SEGREDO no Supabase.");
  const r = await fetch(N8N_WHATS, {
    method: "POST", headers: { "x-atd-segredo": SEGREDO, "Content-Type": "application/json" },
    body: JSON.stringify({ caminho, metodo, corpo }), signal: AbortSignal.timeout(30_000),
  });
  const t = await r.text(); let j: Any = null; try { j = JSON.parse(t); } catch { j = { status: r.status, dados: { texto: t } }; }
  const st = Number(j?.status || r.status);
  const d = j?.dados;
  if (!r.ok || st >= 300) {
    if (r.status === 403 && !d) throw new Error("O n8n recusou o pedido: confira se o segredo no n8n é igual ao ATD_WEBHOOK_SEGREDO do Supabase.");
    throw new Error(`WhatsApp (via n8n) respondeu ${st}: ${JSON.stringify(d?.response?.message || d?.message || d).slice(0, 300)}`);
  }
  return d;
}
async function tg(metodo: string, corpo: unknown): Promise<Any> {
  if (!TG) throw new Error("O bot do Telegram ainda não foi configurado (secret TELEGRAM_BOT_TOKEN).");
  const r = await fetch(`https://api.telegram.org/bot${TG}/${metodo}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram: ${j.description || r.status}`);
  return j.result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer /i, "");
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ erro: "Login necessário." }, 401);
  const admin = user.app_metadata?.papel === "admin";

  let p: Any;
  try { p = await req.json(); } catch { return json({ erro: "JSON inválido." }, 400); }

  try {
    switch (p.acao) {
      case "enviar": {
        const texto = String(p.texto || "").trim();
        if (!texto) return json({ erro: "Escreva a mensagem." }, 400);
        if (texto.length > 4000) return json({ erro: "Mensagem muito longa (máximo 4.000 caracteres)." }, 400);
        const { data: conv } = await sb.from("atd_conversas").select("id, canal_id, externo, atd_canais(tipo, instancia)").eq("id", p.conversa_id).maybeSingle();
        if (!conv) return json({ erro: "Conversa não encontrada." }, 404);
        const canal = (conv as Any).atd_canais;
        let externoId = "";
        if (canal.tipo === "telegram") {
          const r = await tg("sendMessage", { chat_id: conv.externo, text: texto });
          externoId = `tg-${conv.externo}-${r.message_id}`;
        } else {
          const r = await evo(`/message/sendText/${encodeURIComponent(canal.instancia)}`, "POST", { number: conv.externo, text: texto });
          externoId = r?.key?.id || `portal-${crypto.randomUUID()}`;
        }
        const { error } = await sb.rpc("atd_registrar", {
          p_canal: conv.canal_id, p_externo: conv.externo, p_nome: null, p_telefone: null, p_usuario_tg: null,
          p_externo_id: externoId, p_direcao: "saida", p_tipo: "texto", p_texto: texto, p_arquivo: null,
          p_enviado_por: user.id, p_em: new Date().toISOString(),
        });
        if (error) return json({ erro: "Mensagem enviada, mas não foi registrada: " + error.message }, 500);
        return json({ ok: true });
      }

      // Primeira mensagem para quem ainda não tem conversa: a pessoa escolhe o número (canal) na tela
      case "iniciar": {
        const texto = String(p.texto || "").trim();
        if (!texto) return json({ erro: "Escreva a mensagem." }, 400);
        if (texto.length > 4000) return json({ erro: "Mensagem muito longa (máximo 4.000 caracteres)." }, 400);
        const numero = String(p.telefone || "").replace(/\D/g, "");
        if (!/^55\d{10,11}$/.test(numero)) return json({ erro: "Número de WhatsApp inválido. Confira o DDD na ficha." }, 400);
        const { data: canal } = await sb.from("atd_canais").select("id, tipo, nome, instancia").eq("id", String(p.canal_id || "")).maybeSingle();
        if (!canal || canal.tipo !== "whatsapp") return json({ erro: "Número de envio não encontrado." }, 404);
        const est = await evo(`/instance/connectionState/${encodeURIComponent(canal.instancia)}`);
        if ((est?.instance?.state || est?.state) !== "open") return json({ erro: `O ${canal.nome} está desconectado. Nada foi enviado.` }, 409);
        let r: Any;
        try {
          r = await evo(`/message/sendText/${encodeURIComponent(canal.instancia)}`, "POST", { number: numero, text: texto });
        } catch (e) {
          if (/"exists":\s*false/.test(String(e))) return json({ erro: "Este número não tem WhatsApp. Nada foi enviado." }, 422);
          throw e;
        }
        // O WhatsApp pode guardar o número sem o 9: usa o que ele devolveu, para a resposta cair na mesma conversa
        const jid = [r?.key?.remoteJid, r?.key?.remoteJidAlt].map((j) => String(j || "")).find((j) => j.endsWith("@s.whatsapp.net")) || "";
        const externo = jid.split("@")[0].split(":")[0] || numero;
        const { data: conversa, error } = await sb.rpc("atd_registrar", {
          p_canal: canal.id, p_externo: externo, p_nome: String(p.nome || "").slice(0, 200) || null, p_telefone: externo, p_usuario_tg: null,
          p_externo_id: r?.key?.id || `portal-${crypto.randomUUID()}`, p_direcao: "saida", p_tipo: "texto", p_texto: texto, p_arquivo: null,
          p_enviado_por: user.id, p_em: new Date().toISOString(),
        });
        // Já saiu: devolve ok com aviso, para ninguém mandar de novo
        if (error) return json({ ok: true, aviso: "Mensagem enviada, mas não foi registrada: " + error.message });
        if (p.cliente_id) await sb.from("atd_conversas").update({ cliente_id: String(p.cliente_id) }).eq("id", conversa).is("cliente_id", null);
        return json({ ok: true, conversa_id: conversa });
      }

      case "canais": {
        const { data: canais } = await sb.from("atd_canais").select("*").order("criado_em");
        const out = [];
        for (const c of canais || []) {
          let estado = c.estado;
          try {
            if (c.tipo === "whatsapp" && SEGREDO) {
              const r = await evo(`/instance/connectionState/${encodeURIComponent(c.instancia)}`);
              estado = r?.instance?.state || r?.state || estado;
            } else if (c.tipo === "telegram" && TG) {
              const r = await tg("getWebhookInfo", {});
              estado = r.url && r.url.startsWith(WEBHOOK) ? "open" : "close";
            }
          } catch (_) { estado = "erro"; }
          if (estado !== c.estado) await sb.from("atd_canais").update({ estado }).eq("id", c.id);
          out.push({ ...c, estado });
        }
        return json({ canais: out, admin, evolution: !!SEGREDO, telegram: !!TG, segredo: !!SEGREDO });
      }

      case "criar_whatsapp": {
        if (!admin) return json({ erro: "Só administradores conectam números." }, 403);
        if (!SEGREDO) return json({ erro: "Falta o secret ATD_WEBHOOK_SEGREDO." }, 503);
        const id = String(p.id || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
        const nome = String(p.nome || "").trim();
        if (!id || !nome) return json({ erro: "Informe o nome do número." }, 400);
        const instancia = "jcr-" + id;
        // Proteção (29/12/2026): os números que já estão na Evolution e recebem a Maju não podem ser tocados pelo Portal.
        // Eles entram na Central pelo cadastro direto em atd_canais e o n8n repassa as mensagens.
        const { data: existente } = await sb.from("atd_canais").select("id, nome").eq("instancia", instancia).maybeSingle();
        if (PROTEGIDAS.includes(instancia) || existente) {
          return json({ erro: "Esse número já está conectado e ligado à Maju. Não é preciso gerar QR Code para ele." }, 409);
        }
        try {
          await evo("/instance/create", "POST", { instanceName: instancia, integration: "WHATSAPP-BAILEYS", qrcode: true });
        } catch (e) {
          if (/already|exist|in use/i.test(String(e))) {
            return json({ erro: `Já existe na Evolution uma conexão chamada ${instancia}, criada fora do Portal (pode ser da Maju). Para não desligar nada, o Portal não mexe nela. Use outro nome.` }, 409);
          }
          throw e;
        }
        await evo(`/webhook/set/${encodeURIComponent(instancia)}`, "POST", {
          webhook: {
            enabled: true, url: `${WEBHOOK}?canal=${encodeURIComponent(id)}&segredo=${encodeURIComponent(SEGREDO)}`,
            byEvents: false, base64: false, events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"],
          },
        });
        const { error } = await sb.from("atd_canais").upsert({ id, tipo: "whatsapp", nome, instancia, estado: "connecting" });
        if (error) return json({ erro: error.message }, 500);
        const qr = await evo(`/instance/connect/${encodeURIComponent(instancia)}`);
        return json({ ok: true, id, qrcode: qr?.base64 || null, codigo: qr?.pairingCode || null });
      }

      case "qrcode": {
        if (!admin) return json({ erro: "Só administradores conectam números." }, 403);
        const { data: c } = await sb.from("atd_canais").select("*").eq("id", p.canal_id).maybeSingle();
        if (!c || c.tipo !== "whatsapp") return json({ erro: "Canal não encontrado." }, 404);
        if (PROTEGIDAS.includes(c.instancia) && (c.estado === "open")) return json({ erro: "Este número já está conectado. Não é preciso ler o QR Code." }, 409);
        const qr = await evo(`/instance/connect/${encodeURIComponent(c.instancia)}`);
        return json({ ok: true, qrcode: qr?.base64 || null, codigo: qr?.pairingCode || null, estado: qr?.instance?.state || null });
      }

      case "ligar_telegram": {
        if (!admin) return json({ erro: "Só administradores conectam canais." }, 403);
        if (!SEGREDO) return json({ erro: "Falta o secret ATD_WEBHOOK_SEGREDO." }, 503);
        const bot = await tg("getMe", {});
        await tg("setWebhook", { url: WEBHOOK, secret_token: SEGREDO, allowed_updates: ["message", "edited_message"], drop_pending_updates: false });
        const nome = String(p.nome || "").trim() || "Telegram @" + bot.username;
        const { error } = await sb.from("atd_canais").upsert({ id: "telegram", tipo: "telegram", nome, instancia: "@" + bot.username, estado: "open" });
        if (error) return json({ erro: error.message }, 500);
        return json({ ok: true, bot: "@" + bot.username });
      }

      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  } catch (e) {
    return json({ erro: String((e as Error)?.message || e) }, 502);
  }
});
