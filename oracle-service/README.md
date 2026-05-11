# Clip Rewards — Oracle service

Serviço **Node.js/TypeScript** que sincroniza métricas sociais (**TikTok / Instagram**) com a instrução on-chain **`update_views`** do programa Anchor. Documentação completa do monorepo: **[README na raiz do repositório](../README.md)**.

---

## O que esse pacote faz

- Lê cada conta **Clip** (por pubkey) e usa o `videoId` cadastrado on-chain nas APIs correspondentes.
- Monta `VideoStats`, calcula o **digest de 32 bytes** com o mesmo esquema do Rust (`SHA256(video_id ‖ views ‖ likes ‖ shares ‖ timestamp)` — ver `programs/clip-rewards`).
- Envia transações com **duas instruções**: programa nativo **Ed25519** (`Ed25519SigVerify111111111111111111111111111`) + Anchor **`updateViews`** com sysvar **`Sysvar Instructions`** (`SYSVAR_INSTRUCTIONS_PUBKEY`).

Pontos obrigatórios operacionais:

- A pubkey derivada de **`ORACLE_PRIVATE_KEY`** deve ser **`oraclePubkey`** na conta `Config` (definido no `initialize`).
- Clipes devem estar **ativos** on-chain (`is_active`); **`views`** não podem diminuir em relação à conta (e demais regras em `programs/clip-rewards`).
- **`timestamp`** da payload deve ficar dentro da janela de frescura exigida pelo contrato (ex.: 24 h relativas ao clock on-chain).

Pacotes relacionados:

- **`gelato-function/`** — Web3 Function (Gelato) que loopa sobre `clip_pubkeys` nos user args / secrets (ver código e secrets da plataforma).
- **`switchboard/`** — atualização opcional de feed Switchboard antes da tx.

O **IDL** embutido fica em [`idl/clip_rewards.json`](./idl/clip_rewards.json): mantenha alinhado ao programa (como [`clip-rewards-frontend/lib/idl/clip_rewards.json`](../clip-rewards-frontend/lib/idl/clip_rewards.json)).

---

## Configuração

1. Copie o exemplo:

   ```bash
   cp .env.example .env
   ```

2. Variáveis centrais (detalhes e opcionais no próprio [.env.example](./.env.example)):

   | Variável | Uso |
   |----------|-----|
   | `PROGRAM_ID` | Pubkey Base58 = mesmo programa do frontend |
   | `ORACLE_PRIVATE_KEY` | Seed base58 (**64-byte** secret key formato Solana) |
   | `SOLANA_RPC_URL` | Endpoint RPC |
   | `TIKTOK_TOKEN` / `INSTAGRAM_TOKEN` | Ao buscar stats nas redes |
   | `SWITCHBOARD_FEED_PUBKEY` | Opcional — publicação no feed antes da tx |

---

## Scripts

```bash
npm install
npm run build          # TypeScript → dist/
npm run create:feed    # opcional — cria/atualiza feed Switchboard (.env scripts)
npm run deploy:gelato  # opcional — deploy automate Gelato (.env ETH / API)
```

Para iterar apenas o código compilado pela Gelato/Web3 Functions, garanta que os imports apontem para `lib/` ou `dist/` conforme o bundle do runtime.

---

## Segurança

- `.env`, chaves sociais e `ORACLE_PRIVATE_KEY` **não** vão ao Git (ver [.gitignore](./.gitignore)).
- Preferir secrets injectados pela hospedagem (Gelato secrets, KMS, etc.) em produção.
