FROM node:22-alpine
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @handylink/shared build && pnpm --filter @handylink/api build
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/src/server.js"]
