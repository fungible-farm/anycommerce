# Multi-stage build for AnyCommerce Vue3 + Rust/WASM

# Stage 1: Build Rust/WASM module
FROM rust:1.91 AS wasm-builder

# Install wasm-pack
RUN cargo install wasm-pack

# Set working directory
WORKDIR /build

# Copy WASM source
COPY wasm-api /build/wasm-api

# Build WASM module
WORKDIR /build/wasm-api
RUN rustup target add wasm32-unknown-unknown && \
    wasm-pack build --target bundler --out-dir pkg

# Stage 2: Build Vue3 frontend
FROM node:22-alpine AS frontend-builder

# Set working directory (vite alias @wasm -> ../wasm-api/pkg)
WORKDIR /build/frontend-v3

# Copy package files
COPY frontend-v3/package*.json ./

# Install dependencies
RUN npm ci

# Copy frontend source and WASM output
COPY frontend-v3 ./
COPY --from=wasm-builder /build/wasm-api/pkg /build/wasm-api/pkg

# Build frontend
RUN npm run build

# Stage 3: Production nginx server
FROM nginx:alpine

# Copy built frontend
COPY --from=frontend-builder /build/frontend-v3/dist /usr/share/nginx/html

# Copy nginx configuration (official image runs envsubst on /etc/nginx/templates/*.template;
# only defined env vars are substituted, nginx $vars are left intact)
ENV BACKEND_URL=http://backend:8080 NGINX_RESOLVER=127.0.0.11
COPY <<'EOF' /etc/nginx/templates/default.conf.template
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json application/wasm;

    # MIME types: http{} already includes /etc/nginx/mime.types (has application/wasm).
    # A server-level types{} block would REPLACE that map, serving .js/.css as octet-stream.

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy (configure based on your backend)
    location /jsonapi/ {
        # Variable + resolver: upstream resolved per request, so the image starts
        # without a reachable backend (static proxy_pass aborts at boot: host not found).
        resolver ${NGINX_RESOLVER} valid=30s ipv6=off;
        set $backend_upstream ${BACKEND_URL};
        proxy_pass $backend_upstream;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Health check
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
}
EOF

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
