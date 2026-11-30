# Segurança

O que este projeto protege, o que foi corrigido na revisão de 30/11/2026 e
o que ainda falta. Atualize este arquivo junto com cada mudança que toque em
chave, frase de recuperação, build ou deploy.

## Modelo de ameaça

**O segredo:** a frase de recuperação de 24 palavras. Quem a tiver controla
os fundos. A UFVK (chave de visualização) não move fundos, mas revela todo o
histórico da carteira.

**Onde o segredo existe:**

| Lugar | Por quanto tempo |
|---|---|
| Memória da aba do navegador (estado do React e memória do WASM) | Até a aba fechar |
| Página impressa | Para sempre: é o único armazenamento previsto |
| Arquivo `.pdf` ou `.json` do CLI | Até o usuário apagar |
| Terminal, quando o CLI imprime na tela | Até o histórico do terminal ser limpo |

**Onde o segredo não existe:** no servidor. A carteira é gerada no
navegador, pelo WASM. A CSP (`connect-src 'self'`) e os testes de ponta a
ponta garantem que a página não faz nenhuma requisição depois de carregada.
O servidor e os caches dele (nginx, CDN, cache do navegador) guardam só
arquivos estáticos: HTML, JavaScript, WASM e imagens. Nenhum deles contém
dados de carteira.

**Quem pode atacar, e por onde:**

1. **Quem controla o servidor ou o caminho de deploy.** É o risco maior.
   Pode servir um gerador adulterado que produz frases previsíveis, ou que
   envia a frase para fora. O visitante não teria como perceber.
2. **Software na máquina do usuário:** extensões do navegador, malware,
   gravadores de tela. Leem o DOM e a tela. O projeto não tem como se
   defender deles, só reduzir o tempo de exposição.
3. **Quem encontra o papel ou o arquivo.** Com o papel, leva os fundos.
4. **Outros usuários da mesma máquina** (CLI): leem arquivos com permissão
   aberta.
5. **A cadeia de suprimentos:** dependências npm e crates, actions do
   GitHub, toolchain.

## O que foi corrigido (v1 a v3, 30/11/2026)

| Id | Severidade | Problema | Correção | Onde |
|---|---|---|---|---|
| A1 | Alta | Os cabeçalhos de segurança só existiam no `vercel.json`; na VPS o site subiria sem CSP e sem HSTS | Config nginx com os mesmos cabeçalhos mais HSTS; teste de paridade; o deploy confere os cabeçalhos no ar | `deploy/nginx/`, `web/react-app/e2e/headers.spec.js` |
| A2 | Alta | O servidor decide o código que gera as carteiras | VPS endurecida, arquivos só leitura para o nginx, SHA-256 por arquivo conferido no servidor, troca atômica, rollback (parcial: ver "Próximos passos") | `deploy/deploy.sh`, `deploy/README.md` |
| A3 | Alta | Release com actions sem pin e abandonadas, sem `permissions`, binários sem checksum, toolchain fixado ignorado, macOS ARM rotulado x86_64 | Actions fixadas por commit, permissões mínimas, `--locked`, SHA256SUMS e proveniência assinada | `.github/workflows/release.yml` |
| M2 | Média | O CLI gravava a frase em arquivo legível por outros usuários, sobrescrevia e seguia link simbólico | `create_secret_file`: modo 0600, `create_new` (O_EXCL) | `lib/src/secure_file.rs`, `json.rs`, `pdf.rs` |
| M3 | Média | O PDF do CLI trazia a frase em QR code | QR removido, aviso no lugar | `lib/src/pdf.rs` |
| M4 | Média | Create React App descontinuado: 1361 pacotes, 68 vulnerabilidades conhecidas (4 críticas), webpack-dev-server vulnerável em 0.0.0.0, TypeScript 7 quebrando o build | Migração para Vite 8, Vitest e ESLint 10 (v3): 238 pacotes, 0 vulnerabilidades, dev server só em 127.0.0.1, `npm audit` bloqueante no CI | `web/react-app/package.json`, `vite.config.mjs`, `eslint.config.mjs` |
| M5 | Média | Falha do gerador virava uma "carteira" com textos `Error:` e birthday 0 | A página valida a carteira e mostra um aviso | `web/react-app/src/pages/Home.js` |
| B1 | Baixa | `serve.js` caía com URL malformada e conferia caminho por prefixo | 400, `path.relative`, testes | `web/react-app/e2e/serve.js` |
| B3 | Baixa | O CLI saía com código 0 em falha; README com flag inexistente | Erros no stderr com código 1, limite de carteiras, README corrigido | `cli/src/main.rs`, `README.md` |
| I1 | Info | Nenhum teste rodava sozinho | CI e Dependabot | `.github/` |

## Controles que já existiam e devem ser mantidos

- CSP sem `unsafe-inline`, `connect-src 'self'`, `frame-ancestors 'none'`.
- A frase nunca vira QR code na web, fica oculta na tela e só entra na
  página durante a impressão (`beforeprint`/`afterprint`).
- Nada vai para o console do navegador, e a biblioteca e o crate web não
  escrevem em stdout nem stderr: `#![deny(clippy::print_stdout, ...)]`.
- `translate="no"`: a página não é enviada a serviços de tradução.
- Entropia: 32 bytes de `crypto.getRandomValues` misturados por SHA-256 aos
  movimentos do mouse.
- Birthday tirado de um checkpoint da chain, nunca do relógio.
- Build do WASM com caminhos remapeados e testado contra os vetores do Rust.
- O `.wasm` sai sempre como arquivo próprio em `/static`, nunca embutido
  como `data:` (`vite.config.mjs`; a CSP recusaria o `fetch`). Um teste de
  ponta a ponta confere.

Qualquer mudança que enfraqueça um desses itens precisa de motivo escrito
neste arquivo.

## Próximos passos

Em ordem de prioridade.

1. **Tirar o servidor da posição de confiança (A2).** Build reproduzível,
   com o SHA-256 de cada release publicado fora da VPS (release no GitHub,
   assinado). Um pacote offline (zip com o build e o hash) para quem guarda
   valor alto gerar a carteira sem rede. Uma página "como verificar".
2. **Atualizar as crates Zcash (M1).** `orchard` 0.10, `zcash_primitives` 0.20
   e `zcash_client_backend` 0.15 são anteriores à correção da
   CVE-2026-54496 (`orchard` 0.14) e foram retiradas do crates.io. A falha
   está na verificação de provas, que o gerador não executa, mas o build só
   funciona com o `Cargo.lock` atual. Migrar, recompilar o WASM, rodar
   `build-wasm.sh --check` e então tornar o `cargo audit` do CI bloqueante.
3. **Erros do gerador no Rust (M5).** `generate_wallet_from_entropy` deve
   devolver `Result<JsValue, JsError>` em vez de textos `Error:`. Junto:
   exportar só `generate_wallet_with_salt` e mover `wasm-bindgen-test` para
   `[dev-dependencies]` (I4). Tudo isso exige recompilar o WASM.
4. **Encurtar a vida do segredo na memória (B2).** Botão "Limpar carteiras"
   que esvazia o estado e volta ao coletor; `zeroize` para semente e frase no
   Rust.
5. **Tratar a UFVK como sensível (B5).** Ocultá-la na tela como a frase e
   imprimir ao lado dela "não compartilhe: revela todo o histórico".
6. **Carteira de exemplo (B4).** Trocar `example.json` e `example.pdf` por
   uma carteira de testnet.
7. **Entropia (I2).** Mostrar só uma barra de progresso, não os bytes, e
   incluir `event.timeStamp` nas amostras. Defesa em profundidade: a
   entropia do navegador já garante a segurança.
8. **Política de divulgação.** Ativar o "private vulnerability reporting" do
   GitHub e dizer aqui como reportar uma falha.


## Checklist de release

- [ ] `node scripts/update-checkpoint.mjs`, depois `cargo test --locked`.
- [ ] WASM recompilado no WSL (`npm run build:wasm`) e
      `bash scripts/build-wasm.sh --check` passando.
- [ ] CI verde: clippy, testes Rust, Vitest, Playwright, `npm audit`.
- [ ] `npm run build` e `bash deploy/deploy.sh ...`; anotar o SHA-256 do
      `index.html` que o script imprime.
- [ ] Conferir de fora: cabeçalhos (`curl -sI`), securityheaders.com,
      ssllabs.com.
- [ ] Atualizar este arquivo.
