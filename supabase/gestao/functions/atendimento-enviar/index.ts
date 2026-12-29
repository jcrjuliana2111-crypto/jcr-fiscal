// Edge Function atendimento-enviar — projeto onecnoicxqjhgolqncjj (verify_jwt = true).
// Usada pela aba "Conversas" do CRM (usuário logado no Portal).
//
// Secrets necessários (Supabase → Edge Functions → Secrets):
//   EVOLUTION_URL        endereço da Evolution API na VPS (ex.: https://whats.jcrconsultoriatributaria.com.br)
//   EVOLUTION_APIKEY     chave global da Evolution API (AUTHENTICATION_API_KEY do docker-compose)
//   TELEGRAM_BOT_TOKEN   token do bot de atendimento (@BotFather) — NÃO use o bot da Maju
//   ATD_WEBHOOK_SEGREDO  texto aleatório longo; protege a função atendimento-webhook
//
// Entrada (POST): { acao, ... }
//   enviar          { conversa_id, texto }        → manda a mensagem pelo canal da conversa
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

const EVO = (Deno.env.get("EVOLUTION_URL") || "").replace(/\/+$/, "");
const EVO_KEY = Deno.env.get("EVOLUTION_APIKEY") || "";
const TG = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const SEGREDO = Deno.env.get("ATD_WEBHOOK_SEGREDO") || "";
const PROTEGIDAS = ["jcr-wpp", "jcr-novo"]; // conexões da Maju na Evolution: o Portal nunca troca o webhook delas
const WEBHOOK = `${(Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "")}/functions/v1/atendimento-webhook`;

// deno-lint-ignore no-explicit-any
type Any = any;
async function evo(caminho: string, metodo = "GET", corpo?: unknown): Promise<Any> {
  if (!EVO || !EVO_KEY) throw new Error("A Evolution API ainda não foi configurada (secrets EVOLUTION_URL e EVOLUTION_APIKEY).");
  const r = await fetch(`${EVO}${caminho}`, {
    method: metodo, headers: { apikey: EVO_KEY, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(30_000),
  });
  const t = await r.text(); let j: Any = null; try { j = JSON.parse(t); } catch { j = { texto: t }; }
  if (!r.ok) throw new Error(`Evolution API respondeu ${r.status}: ${JSON.stringify(j?.response?.message || j?.message || j).slice(0, 300)}`);
  return j;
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

      case "canais": {
        const { data: canais } = await sb.from("atd_canais").select("*").order("criado_em");
        const out = [];
        for (const c of canais || []) {
          let estado = c.estado;
          try {
            if (c.tipo === "whatsapp" && EVO) {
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
        return json({ canais: out, admin, evolution: !!(EVO && EVO_KEY), telegram: !!TG, segredo: !!SEGREDO });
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
