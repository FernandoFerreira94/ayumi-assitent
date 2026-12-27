# Nuvem e PC

**Onde rodar:** híbrido. Código, bug, testes e PR na nuvem; o PC só para teste em aparelho, o que precisa de `.env.local`/produção e vídeos.

**Na nuvem** (sem Docker):

- `bash scripts/test-db-nuvem.sh` sobe o Postgres `_test` e aplica as migrations.
- e2e com `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium` e `--trace off`.
- O Graphify é instalado ao abrir a sessão.
- Não há `.env.local` e o app em produção é bloqueado pela rede.

**Trava de produção** (`.claude/hooks/guarda-producao.mjs`): merge ou push na main com migration, e migrate fora do banco `_test` local, pedem a confirmação do Fernando. Não contornar.
