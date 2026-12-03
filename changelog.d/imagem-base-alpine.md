categoria: Segurança
pr: 65
decisao: a imagem final roda `apk upgrade` na construção, para levar as correções do Alpine publicadas depois da imagem base fixada por digest
---
- **Imagem Docker:** base `node:26-alpine` atualizada e `apk upgrade` na imagem final, com as
  correções do busybox (CVE-2026-140044) e do OpenSSL (CVE-2026-107494 e CVE-2026-124709).
