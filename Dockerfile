FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production COOKIE_SECURE=true DB_PATH=/data/inventory.db UPLOAD_DIR=/data/uploads BACKUP_DIR=/data/backups
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir -p /data
COPY server ./server
COPY scripts ./scripts
COPY --from=build /app/dist ./dist
CMD ["node", "server/server.js"]
