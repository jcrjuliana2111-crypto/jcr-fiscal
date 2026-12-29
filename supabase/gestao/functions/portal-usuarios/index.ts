// Edge Function portal-usuarios — projeto onecnoicxqjhgolqncjj (verify_jwt = true).
// Página "Usuários e acessos" (usuarios/index.html): só administradores do Portal.
//
// Administrador = usuário com app_metadata.papel = "admin". O app_metadata só pode ser alterado com a
// chave service role (aqui dentro), nunca pelo próprio usuário no navegador.
//
// Entrada (POST): { acao, ... }
//   listar                                   → { usuarios: [...] }
//   criar      { email, nome, papel }        → cria com senha provisória; a pessoa troca no primeiro acesso → { senha }
//   senha      { id }                        → gera nova senha provisória → { senha }
//   papel      { id, papel: admin|equipe }
//   bloquear   { id, bloquear: true|false }
//
// Não há "remover": várias tabelas do Portal apagam em cascata os registros do usuário apagado
// (on delete cascade). Para tirar o acesso de alguém, bloqueie.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Senha provisória legível (sem 0/O, 1/l): 4 blocos, ~60 bits
function senhaProvisoria() {
  const c = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const b = new Uint32Array(12); crypto.getRandomValues(b);
  const s = Array.from(b, (n) => c[n % c.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
const papelDe = (u: { app_metadata?: Record<string, unknown> }) => (u.app_metadata?.papel === "admin" ? "admin" : "equipe");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer /i, "");
  const { data: { user: eu } } = await sb.auth.getUser(jwt);
  if (!eu) return json({ erro: "Login necessário." }, 401);
  if (papelDe(eu) !== "admin") return json({ erro: "Só administradores podem gerenciar usuários." }, 403);

  // deno-lint-ignore no-explicit-any
  let p: any;
  try { p = await req.json(); } catch { return json({ erro: "JSON inválido." }, 400); }

  const todos = async () => {
    const out = [];
    for (let page = 1; page < 50; page++) {
      const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      out.push(...data.users);
      if (data.users.length < 200) break;
    }
    return out;
  };
  const admins = async () => (await todos()).filter((u) => papelDe(u) === "admin" && !u.banned_until);

  try {
    switch (p.acao) {
      case "listar": {
        const us = await todos();
        return json({
          eu: eu.id,
          usuarios: us.map((u) => ({
            id: u.id, email: u.email, nome: (u.user_metadata?.nome as string) || "", papel: papelDe(u),
            criado_em: u.created_at, ultimo_acesso: u.last_sign_in_at || null,
            bloqueado: !!(u.banned_until && new Date(u.banned_until) > new Date()),
            trocar_senha: !!u.user_metadata?.trocar_senha,
          })).sort((a, b) => (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt-BR")),
        });
      }
      case "criar": {
        const email = String(p.email || "").trim().toLowerCase();
        const nome = String(p.nome || "").trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ erro: "E-mail inválido." }, 400);
        const senha = senhaProvisoria();
        const { data, error } = await sb.auth.admin.createUser({
          email, password: senha, email_confirm: true,
          user_metadata: { nome, trocar_senha: true },
          app_metadata: { papel: p.papel === "admin" ? "admin" : "equipe" },
        });
        if (error) return json({ erro: /already|registered|exists/i.test(error.message) ? "Já existe um usuário com esse e-mail." : error.message }, 400);
        return json({ ok: true, id: data.user.id, senha });
      }
      case "senha": {
        const senha = senhaProvisoria();
        const { data: alvo } = await sb.auth.admin.getUserById(String(p.id));
        if (!alvo?.user) return json({ erro: "Usuário não encontrado." }, 404);
        const { error } = await sb.auth.admin.updateUserById(alvo.user.id, {
          password: senha, user_metadata: { ...(alvo.user.user_metadata || {}), trocar_senha: true },
        });
        if (error) return json({ erro: error.message }, 400);
        return json({ ok: true, senha });
      }
      case "papel": {
        const novo = p.papel === "admin" ? "admin" : "equipe";
        if (p.id === eu.id && novo !== "admin" && (await admins()).length <= 1)
          return json({ erro: "Você é o único administrador. Torne outra pessoa administradora antes." }, 400);
        const { data: alvo } = await sb.auth.admin.getUserById(String(p.id));
        if (!alvo?.user) return json({ erro: "Usuário não encontrado." }, 404);
        const { error } = await sb.auth.admin.updateUserById(alvo.user.id, { app_metadata: { ...(alvo.user.app_metadata || {}), papel: novo } });
        if (error) return json({ erro: error.message }, 400);
        return json({ ok: true });
      }
      case "bloquear": {
        if (p.id === eu.id) return json({ erro: "Você não pode bloquear a si mesma." }, 400);
        const { error } = await sb.auth.admin.updateUserById(String(p.id), { ban_duration: p.bloquear ? "876000h" : "none" });
        if (error) return json({ erro: error.message }, 400);
        return json({ ok: true });
      }
      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  } catch (e) {
    return json({ erro: String((e as Error)?.message || e) }, 500);
  }
});
