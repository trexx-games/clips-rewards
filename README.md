# Trexx — Clip Rewards (Solana)

Sistema em três camadas: **contrato Anchor** para registro de clipes, atualização de métricas com verificação **Ed25519** + sysvar Instructions, distribuição de recompensas SPL; **frontend Next.js** com carteira (Phantom/Solflare) para criadores e painel admin; **oracle-service** que busca métricas nas APIs sociais e envia transações `update_views` compatíveis com o programa atual.

---

## Repositório

| Pasta | Descrição |
|-------|-----------|
| [`clip-rewards`](./clip-rewards/) | Programa Anchor Rust (`programs/clip-rewards`), testes TS e tooling. |
| [`clip-rewards-frontend`](./clip-rewards-frontend/) | App Next.js 14 — landing, dashboard, admin, integração SPL + wallet. |
| [`oracle-service`](./oracle-service/) | Node/TS — digest SHA-256 alinhado ao on-chain, ix nativa Ed25519 + Anchor, Gelato Web3 Function opcional, Switchboard. |

Variáveis de exemplo: `clip-rewards-frontend/.env.local.example`, `oracle-service/.env.example`.

---

## Pré-requisitos

- **Rust**, **Solana CLI** e **Anchor** (para compilar/deploy do programa): ver [Solana toolchain](https://docs.solanalabs.com/cli/install) e [Anchor](https://www.anchor-lang.com/docs/installation).
- **Node.js 20+** e npm nos pacotes JS/TS.

---

## Contrato Anchor (`clip-rewards`)

```bash
cd clip-rewards
anchor build
anchor test    # opcional; requer localnet-validator conforme Anchor.toml
```

O `declare_id!` em `programs/clip-rewards/src/lib.rs` aponta o ID esperado pelo workspace; para **deploy em devnet/mainnet**, alinhar `programs/...` + `Anchor.toml` com o pubkey real e **regenerar/copiar o IDL** para `clip-rewards-frontend/lib/idl/clip_rewards.json` e `oracle-service/idl/clip_rewards.json`.

Fluxos principais expostos pelo programa:

- `initialize` — singleton `Config` (authority, oracle, mint, vaults, rates).
- `register_clip` — PDA clip por criador + hash do `video_id`.
- `update_views` — oracle assina pré-imagem compatível com o Rust; primeira instrução da tx = programa nativo Ed25519; conta `instructions` = sysvar Instructions.
- `distribute_reward` / `set_clip_active` — recompensa e moderação (authority).

Licença do pacote NPM do workspace: MIT (ver [`clip-rewards/package.json`](./clip-rewards/package.json)).

---

## Frontend (`clip-rewards-frontend`)

Guia rápido local e deploy: **[`clip-rewards-frontend/README.md`](./clip-rewards-frontend/README.md)**.

Resumo:

```bash
cd clip-rewards-frontend
cp .env.local.example .env.local   # preencher program id, mint, RPC, rede
npm install
npm run dev
```

Build de produção: `npm run build`. Deploy estático hospedável (por exemplo **Vercel**) com as mesmas variáveis **`NEXT_PUBLIC_*`**.

---

## Oracle (`oracle-service`)

Guia rápido local e detalhes: **[`oracle-service/README.md`](./oracle-service/README.md)**.

```bash
cd oracle-service
cp .env.example .env               # não commitar; ver .gitignore
npm install
npm run build                       # compilador TypeScript → dist/
```

O serviço monta uma transação com **duas instruções**: Ed25519 (mensagem de 32 bytes = `SHA256` do pré-agregado igual ao programa) + `update_views`. A pubkey do oracle **deve** coincidir com `oraclePubkey` na `Config` on-chain.

Scripts opcionais: `npm run create:feed`, `npm run deploy:gelato` (credenciais Gelato/social no `.env` ou secrets).

---

## Variáveis de ambiente (resumo)

| Onde | Obrigatórias típicas |
|------|----------------------|
| Frontend | `NEXT_PUBLIC_PROGRAM_ID`, `NEXT_PUBLIC_SOLANA_RPC_URL`, `NEXT_PUBLIC_REWARD_MINT`, `NEXT_PUBLIC_NETWORK` |
| Oracle | `PROGRAM_ID`, `ORACLE_PRIVATE_KEY` (base58), `SOLANA_RPC_URL`; tokens TikTok/Instagram quando for buscar redes |
| Produção | RPC com quota adequada (Helius, Quicknode, etc.); não usar só RPC público em demo |

---

## Segurança

- **Nunca** commitar `.env`, chaves nem tokens. O repositório inclui `.gitignore` na raiz e em cada pacote relevante.
- O README **não** substitui auditoria formal do programa em produção.

---

## Para submissões (hackathon / demo)

- URL do frontend + vídeo/demo curto na descrição do projeto.
- **Program ID** e **rede** (devnet/mainnet) explícitos onde os juízes forem reproduzir.
- Estado on-chain demonstrável: programa inicializado, vault abastecida (se distribuir rewards), carteira oracle = `oraclePubkey`.

---

### Links externos

- [Documentação Next.js](https://nextjs.org/docs) — apenas referência técnica do framework do frontend.
- [Anchor](https://www.anchor-lang.com/docs), [Solana Developers](https://solana.com/docs)
