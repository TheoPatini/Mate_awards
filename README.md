# Turma do Mate Awards

Jogo responsivo para celular, com votação da turma e visual Traço de roda. A versão publicada é estática: o arquivo principal é `index.html`.

## Rodar localmente

Abra `index.html` no navegador para testar a demo. Para testar como site em desenvolvimento, abra um terminal nesta pasta e rode:

`python -m http.server 8000`

Depois visite `http://localhost:8000`. A demo simula os outros participantes no mesmo aparelho.

## Partida ao vivo entre celulares

O modo ao vivo usa Supabase Realtime. O projeto ainda está sem URL e chave pública configuradas; sem isso, cada aparelho não entra na mesma sala.

1. Crie um projeto Supabase.
2. Copie a Project URL e a chave pública `publishableKey` no painel de API.
3. Em `index.html`, procure `window.MATE_CONFIG.supabase` e preencha `url` e `publishableKey`.
4. Nunca coloque uma chave `service_role` ou uma chave secreta no site.
5. Publique em HTTPS e abra o mesmo link em cada celular. O anfitrião compartilha o código da sala pelo lobby.

A chave pública `publishableKey` aparece no código do navegador por natureza. Não use essa chave como substituto de regras de segurança em bancos ou armazenamento. O app atual usa canais Realtime públicos (Presence e Broadcast), sem tabelas. O código da sala organiza a partida, mas não funciona como autenticação nem proteção de dados. Evite enviar informações privadas pelo app.

## Opções da rodada de rolê

Antes de jogar a categoria “melhor rolê”, cadastre as opções no painel de regras do anfitrião ou na configuração `roles2026` em `index.html`.

## Publicar pelo GitHub Pages

1. Crie um repositório para este app no GitHub.
2. Envie o conteúdo desta pasta para a branch `main`, mantendo `index.html` na raiz do repositório.
3. No GitHub, abra **Settings → Pages** e escolha publicação a partir da branch `main` e da pasta raiz `/`.
4. Aguarde o endereço aparecer nessa tela e abra-o no celular.

GitHub Pages publica um site acessível pela internet. Marcar o repositório como privado não torna o site nem as fotos privadas; qualquer pessoa com o endereço dos arquivos pode acessá-los. Combine com os amigos antes de publicar os retratos.

## Arquivos

- `index.html`: app autocontido, incluindo perguntas, lógica, estilos e configuração.
- `Fotos/Retratos-web/`: retratos otimizados usados pelo app. Os originais em `Fotos/Retratos/` ficam só no computador e não entram no Git.
- `assets/`: ilustrações SVG exportadas do Figma.
- `app.js`, `styles.css`, `config.js`: cópias de trabalho; o app publicado carrega a versão autocontida em `index.html`.
