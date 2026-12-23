FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
# Compiler TypeScript untuk Linux adalah paket opsional: kalau unduhannya gagal, npm diam saja dan pemasangan yang kurang
# itu tersimpan di cache Docker. Periksa di langkah yang sama, dan ulangi sekali.
RUN npm ci && npx --no-install tsc --version || { npm ci && npx --no-install tsc --version; }

COPY . .
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
