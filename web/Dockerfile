# Web app Nazarick — paket deploy siap (belum online; lihat web/README.md).
# Tahap 1: bangun jembatan protocol Rust (sidecar Muse direct).
FROM rust:1.85-alpine AS bridge
RUN apk add --no-cache musl-dev perl make
WORKDIR /build
COPY web/protocol-bridge ./web/protocol-bridge
COPY src-tauri/src/protocol_muse.rs ./src-tauri/src/protocol_muse.rs
RUN cargo build --release --manifest-path web/protocol-bridge/Cargo.toml

# Tahap 2: server Node + frontend.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run web:build && npm prune --omit=dev
COPY --from=bridge /build/web/protocol-bridge/target/release/nazarick-protocol-bridge /usr/local/bin/nazarick-protocol-bridge
ENV PORT=8787 NAZARICK_WEB_DATA=/data NAZARICK_PROTOCOL_BRIDGE=/usr/local/bin/nazarick-protocol-bridge
VOLUME /data
EXPOSE 8787
# NAZARICK_WEB_PASSWORD wajib diisi lewat environment host, jangan di image.
CMD ["node", "web/server.mjs"]
