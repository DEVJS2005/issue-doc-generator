categoria: Corrigido
pr: 65
decisao: sem `SEGREDO_SESSAO`, o segredo é gerado uma vez e guardado no arquivo `segredo-sessao` ao lado do banco (fora dele, para um backup só do banco não abrir os segredos do MFA)
---
- **Verificação em duas etapas sem `SEGREDO_SESSAO`:** com o segredo vazio, o servidor sorteava
  um novo a cada reinício, e os segredos do MFA deixavam de abrir: quem tinha o código do aplicativo
  só entrava com um código de recuperação. Agora, sem `SEGREDO_SESSAO` no `.env`, o segredo é
  gerado na 1ª subida e guardado no arquivo `segredo-sessao`, ao lado do banco (no Docker, dentro
  do volume), só com leitura para o dono. Um arquivo vazio ou estragado para a subida, com a
  explicação no log, em vez de trocar o segredo em silêncio. Quem já ligou o MFA com o segredo
  vazio precisa ligá-lo de novo uma vez depois de atualizar.
