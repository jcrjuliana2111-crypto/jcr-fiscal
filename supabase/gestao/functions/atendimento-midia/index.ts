// Edge Function atendimento-midia — projeto onecnoicxqjhgolqncjj (verify_jwt = true).
// Mostra no CRM a imagem, o áudio, o vídeo ou o documento de uma mensagem. O arquivo vem da Evolution pelo n8n
// (fluxo automacoes/n8n/midias-whatsapp.json) e vai direto para quem pediu: nada fica guardado.
// Entrada (POST): { mensagem_id }  Saída: o arquivo, ou { erro, codigo }
import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeBase64 } from "jsr:@std/encoding@1/base64";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const N8N_MIDIA = "https://n8n.jcrconsultoriatributaria.com.br/webhook/portal-whatsapp-midia";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await sb.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer /i, ""));
  if (!user) return json({ erro: "Login necessário." }, 401);
  const p = await req.json().catch(() => null), segredo = Deno.env.get("ATD_WEBHOOK_SEGREDO") || "";
  if (!segredo) return json({ erro: "Falta o secret ATD_WEBHOOK_SEGREDO.", codigo: "sem_fluxo" }, 503);
  if (!/^[0-9a-f-]{36}$/i.test(String(p?.mensagem_id || ""))) return json({ erro: "Mensagem inválida." }, 400);
  const { data: m } = await sb.from("atd_mensagens").select("canal_id, externo_id, tipo").eq("id", p.mensagem_id).maybeSingle();
  if (!m?.externo_id || !["imagem", "audio", "video", "documento", "figurinha"].includes(m.tipo)) return json({ erro: "Esta mensagem não tem arquivo." }, 404);
  const { data: c } = await sb.from("atd_canais").select("tipo, instancia").eq("id", m.canal_id).maybeSingle();
  if (c?.tipo !== "whatsapp") return json({ erro: "Arquivos do Telegram ainda não abrem aqui." }, 422);
  try {
    const r = await fetch(N8N_MIDIA, {
      method: "POST", headers: { "x-atd-segredo": segredo, "Content-Type": "application/json" },
      body: JSON.stringify({ instancia: c.instancia, id: m.externo_id }), signal: AbortSignal.timeout(60_000),
    });
    if (r.status === 404) return json({ erro: "O fluxo de mídias ainda não está ligado no n8n.", codigo: "sem_fluxo" }, 503);
    if (r.status === 403) return json({ erro: "O segredo do fluxo de mídias está diferente do Supabase.", codigo: "sem_fluxo" }, 503);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.base64) return json({ erro: "O WhatsApp não tem mais este arquivo." }, 410);
    const mime = /^[\w.+-]+\/[\w.+-]+/.exec(String(j.mimetype || ""))?.[0] || "application/octet-stream";
    return new Response(decodeBase64(String(j.base64).replace(/^data:[^,]*,/, "")), { headers: { ...cors, "Content-Type": mime, "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("midia", String(e));
    return json({ erro: "O arquivo demorou demais. Tente de novo." }, 504);
  }
});
