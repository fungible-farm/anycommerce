# syntax=docker/dockerfile:1
# Storefront image: Rust domain core → wasm (wasm-pack, bundler target) → Vite build → nginx.
# nginx proxies /storefront, /media, /webhooks (+ /healthz) to API_UPSTREAM; never the admin API.
# `--target admin`: the staff admin instead, for the local demo (compose.demo.yaml).

FROM rust:1-bookworm AS wasm
RUN rustup target add wasm32-unknown-unknown \
 && curl -sSfL https://github.com/rustwasm/wasm-pack/releases/download/v0.13.1/wasm-pack-v0.13.1-$(uname -m)-unknown-linux-musl.tar.gz \
    | tar -xz --strip-components=1 -C /usr/local/bin wasm-pack-v0.13.1-$(uname -m)-unknown-linux-musl/wasm-pack
WORKDIR /build/wasm-api
COPY wasm-api/Cargo.toml wasm-api/Cargo.lock ./
COPY wasm-api/src src
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/build/wasm-api/target \
    wasm-pack build --target bundler --release --out-dir pkg

FROM node:22-alpine AS web
WORKDIR /build/frontend-v3
COPY frontend-v3/package.json frontend-v3/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend-v3 ./
COPY --from=wasm /build/wasm-api/pkg /build/wasm-api/pkg
ARG VITE_SHOP_DOMAIN=localhost
ARG VITE_STRIPE_PUBLISHABLE_KEY=
ARG VITE_PAYPAL_CLIENT_ID=
ARG VITE_PAYPAL_ENV=
# Zitadel SSO (docs/sso.md); empty = sign-in hidden
ARG VITE_OIDC_ISSUER=
ARG VITE_OIDC_CLIENT_ID=
ARG VITE_OIDC_PROJECT_ID=
# Brand and optional banner (e.g. "Demo store: test payments only")
ARG VITE_SHOP_NAME=
ARG VITE_SHOP_NOTICE=
ARG VITE_SHOP_TAGLINE=
ARG VITE_SHOP_COUNTRY=
ENV VITE_SHOP_DOMAIN=$VITE_SHOP_DOMAIN VITE_STRIPE_PUBLISHABLE_KEY=$VITE_STRIPE_PUBLISHABLE_KEY \
    VITE_PAYPAL_CLIENT_ID=$VITE_PAYPAL_CLIENT_ID VITE_PAYPAL_ENV=$VITE_PAYPAL_ENV \
    VITE_OIDC_ISSUER=$VITE_OIDC_ISSUER VITE_OIDC_CLIENT_ID=$VITE_OIDC_CLIENT_ID VITE_OIDC_PROJECT_ID=$VITE_OIDC_PROJECT_ID \
    VITE_SHOP_NAME=$VITE_SHOP_NAME VITE_SHOP_NOTICE=$VITE_SHOP_NOTICE \
    VITE_SHOP_TAGLINE=$VITE_SHOP_TAGLINE VITE_SHOP_COUNTRY=$VITE_SHOP_COUNTRY
RUN npx vite build

FROM node:22-alpine AS web-admin
WORKDIR /build/admin
COPY admin/package.json admin/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY admin ./
COPY --from=wasm /build/wasm-api/pkg /build/wasm-api/pkg
RUN npx vite build

FROM nginx:alpine AS admin
COPY --from=web-admin /build/admin/dist /usr/share/nginx/html/admin
COPY deploy/nginx-admin.conf.template /etc/nginx/templates/default.conf.template
ENV API_UPSTREAM=http://api:8080
EXPOSE 80

# keep last: `docker build .` = the storefront
FROM nginx:alpine AS storefront
COPY --from=web / /build/frontend-v3/dist /usr/share/nginx/html
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
ENV API_UPSTREAM=http://api:8080
EXPOSE 80
HEALTHCHECK --interval=5s --timeout=3s CMD wget -qO- http://127.0.0.1/health || exit 1
