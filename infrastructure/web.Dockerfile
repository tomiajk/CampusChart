# Root context includes the shared portrait sheet. Keep the allowlist adjacent.
FROM node:24-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /src/apps/web
COPY apps/web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY artists.png /src/artists.png
COPY apps/web/postcss.config.mjs apps/web/tsconfig.json ./
COPY apps/web/src ./src
COPY apps/web/public ./public
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /src/apps/web/package.json ./
COPY --from=build /src/apps/web/node_modules ./node_modules
COPY --from=build /src/apps/web/public ./public
COPY --from=build /src/apps/web/.next ./.next
COPY infrastructure/ready.mjs ./
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
