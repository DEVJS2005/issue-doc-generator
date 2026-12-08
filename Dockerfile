# Imagem única: o servidor Fastify entrega a API e o build do web/.

FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
# Depois de instalar as dependências, o npm, o npx, o corepack e o yarn da imagem base saem: o
# container só roda `node`, e eles traziam pacotes próprios (com vulnerabilidades apontadas pelo
# Trivy) que nunca são usados aqui. O `apk upgrade` traz as correções do Alpine publicadas depois
# da imagem base (o Trivy do CI barra CVE HIGH/CRITICAL que já tem correção).
RUN apk upgrade --no-cache \
  && npm ci --omit=dev --workspace server && npm cache clean --force \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    /root/.npm
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/prompts server/prompts
COPY --from=build /app/web/dist web/dist
# Banco SQLite (usuários, configuração e histórico). Monte um volume aqui para não perder os
# dados ao recriar o container: docker run -v issue-doc-generator-dados:/app/data ...
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME ["/app/data"]
ENV ARQUIVO_BANCO=/app/data/issue-doc-generator.db
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/api/saude || exit 1
CMD ["node", "server/dist/index.js"]
