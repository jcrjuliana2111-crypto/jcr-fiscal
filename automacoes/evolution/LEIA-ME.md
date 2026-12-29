# Central de Conversas (2 WhatsApp + Telegram) — instalação

A aba **Conversas** do CRM (`crm/#conversas`) junta os números de WhatsApp do escritório e um bot do
Telegram em uma só tela. Toda a equipe logada no Portal vê e responde.

```
WhatsApp (celular) ⇄ Evolution API (VPS) ─webhook→ Supabase: atendimento-webhook → tabelas atd_*  → CRM (ao vivo)
Telegram (bot)     ─────────────────────── webhook→ Supabase: atendimento-webhook ↗
CRM (Enviar) → Supabase: atendimento-enviar → Evolution API / Telegram
```

> **Atenção — WhatsApp não oficial.** A Evolution API se conecta como o WhatsApp Web (QR Code). Funciona bem para
> atendimento normal, mas o WhatsApp pode bloquear números que mandam muitas mensagens para quem não salvou o
> contato. Evite envio em massa por esses números.

## Situação atual (29/12/2026)

Os dois números do escritório **já estão na Evolution que a JCR usa com a Maju** (`jcr-wpp` e `jcr-novo`) e foram
cadastrados direto em `atd_canais`: não precisam de QR Code nem de nova instalação. O Portal **nunca troca o webhook
deles**, para não desligar a Maju; as mensagens recebidas chegam à central repassadas pelo n8n.
Os passos 1 e 4 abaixo só valem para uma instalação nova ou para conectar **outro** número por QR Code.

## 1. Instalar a Evolution API na VPS (quem cuida da VPS, ~20 minutos)

Requisitos: Docker e Docker Compose na VPS (a mesma do n8n), cerca de 1 GB de memória livre.

1. Copie a pasta `automacoes/evolution/` para a VPS (por exemplo, `/opt/evolution`).
2. Na pasta, crie o `.env` a partir do `.env.exemplo` e preencha `SERVER_URL`, `AUTHENTICATION_API_KEY` e
   `POSTGRES_PASSWORD` (gere as chaves com `openssl rand -hex 32`).
3. Suba: `docker compose up -d`. Confira com `docker compose logs -f evolution` (deve aparecer que o servidor
   iniciou na porta 8080).
4. **HTTPS:** crie o subdomínio `whats.jcrconsultoriatributaria.com.br` (registro DNS tipo A apontando para o IP
   da VPS) e publique-o no mesmo proxy que hoje serve o n8n (Traefik, Caddy, Nginx, Easypanel…), encaminhando
   para `http://127.0.0.1:8080`. Exemplo com Caddy:
   ```
   whats.jcrconsultoriatributaria.com.br {
       reverse_proxy 127.0.0.1:8080
   }
   ```
5. Teste: abrir `https://whats.jcrconsultoriatributaria.com.br` no navegador deve mostrar uma mensagem de boas-vindas
   da Evolution API.

## 2. Criar o bot do Telegram (2 minutos)

1. No Telegram, abra o **@BotFather** → `/newbot` → escolha o nome (ex.: "JCR Consultoria") e o usuário
   (ex.: `jcr_atendimento_bot`).
2. Guarde o **token** que ele mostra.
3. **Não use o bot da Maju:** um bot só pode mandar as mensagens para um lugar. Se ligar o bot da Maju aqui, a
   Maju para de funcionar no Telegram.

## 3. Guardar as chaves no Supabase (5 minutos)

Supabase → projeto do Portal (`onecnoicxqjhgolqncjj`) → **Edge Functions → Secrets** → adicionar:

| Secret | Valor |
|---|---|
| `EVOLUTION_URL` | `https://whats.jcrconsultoriatributaria.com.br` |
| `EVOLUTION_APIKEY` | o `AUTHENTICATION_API_KEY` do `.env` |
| `TELEGRAM_BOT_TOKEN` | o token do @BotFather |
| `ATD_WEBHOOK_SEGREDO` | um texto aleatório **só com letras e números** (ex.: `openssl rand -hex 32`) |

Essas chaves ficam só no Supabase e na VPS. Nunca coloque no site, no GitHub ou em mensagens.

## 4. Conectar os canais pelo Portal (administrador)

1. Abra o CRM → aba **Conversas** → botão **Canais**.
2. **WhatsApp:** digite o nome do número (ex.: "WhatsApp Comercial") e clique em **Gerar QR Code**. No celular
   desse número: WhatsApp → Configurações → **Aparelhos conectados** → **Conectar aparelho** → leia o QR Code.
   Repita para o segundo número com outro nome.
3. **Telegram:** clique em **Ligar bot**.
4. Mande uma mensagem de outro celular para cada canal: ela aparece na aba Conversas em poucos segundos.

## Como funciona no dia a dia

- Mensagens recebidas, e também as que alguém enviar pelo celular, aparecem na conversa.
- Responder pelo Portal envia pelo mesmo número/bot. A mensagem mostra "você", "pelo portal" ou "pelo celular".
- Cada conversa pode ter **responsável**, ser **resolvida** e ser **vinculada** a um cliente do CRM (ou virar
  **lead** com um clique). Conversas de números já cadastrados no CRM são reconhecidas automaticamente.
- **Fotos, áudios e documentos** aparecem como aviso ("📷 Imagem", "🎤 Áudio"…) com a legenda; para ver o arquivo,
  abra no celular. Enviar arquivos pelo Portal ainda não é possível (só texto).
- Grupos do WhatsApp são ignorados.

## Se algo parar

| Sintoma | O que fazer |
|---|---|
| Aviso "WhatsApp … está desconectado" | Canais → **Mostrar QR Code** e ler de novo no celular. Acontece se o celular ficar muito tempo sem internet ou se alguém desconectar o aparelho. |
| Mensagens não chegam | Na VPS: `docker compose ps` (os 3 serviços devem estar "running") e `docker compose logs --tail 100 evolution`. No Supabase: Edge Functions → `atendimento-webhook` → Logs. |
| "Evolution API respondeu 401" | O `EVOLUTION_APIKEY` do Supabase não é igual ao `AUTHENTICATION_API_KEY` do `.env`. |
| Telegram não chega | Canais → **Ligar bot** de novo. Confira se não é o bot da Maju. |

## Arquivos

| Arquivo | O que é |
|---|---|
| `automacoes/evolution/docker-compose.yml` | Evolution API + banco + cache, para a VPS |
| `supabase/gestao/20261229120000_atendimento.sql` | Tabelas `atd_canais`, `atd_conversas`, `atd_mensagens` e a função `atd_registrar` |
| `supabase/gestao/functions/atendimento-webhook/` | Recebe da Evolution e do Telegram (publicada **sem** verificação de JWT; protegida pelo `ATD_WEBHOOK_SEGREDO`) |
| `supabase/gestao/functions/atendimento-enviar/` | Envia mensagens e conecta os canais (usuário logado; conectar canais só para administrador) |
