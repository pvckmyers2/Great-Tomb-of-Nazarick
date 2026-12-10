# Web app Nazarick — paket deploy siap (belum online; lihat web/README.md).
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run web:build && npm prune --omit=dev
ENV PORT=8787 NAZARICK_WEB_DATA=/data
VOLUME /data
EXPOSE 8787
# NAZARICK_WEB_PASSWORD wajib diisi lewat environment host, jangan di image.
CMD ["node", "web/server.mjs"]
