FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @handylink/shared build && pnpm --filter @handylink/web build

FROM caddy:2-alpine
COPY --from=build /app/apps/web/dist /srv
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":80"]
