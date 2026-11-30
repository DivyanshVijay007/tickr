# nginx load balancer + React frontend, in one image.
# Build context is the REPO ROOT (see docker-compose.yml), because the first
# stage needs the frontend folder.

# ---- Stage 1: build the React app -------------------------------------------
FROM node:20-alpine AS frontend
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# The browser talks to nginx itself, which forwards /api to the gateways
ARG VITE_API_URL=http://localhost:8080
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ---- Stage 2: nginx serving the build and load balancing the API ------------
FROM nginx:1.27-alpine
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx/proxy_common.conf /etc/nginx/proxy_common.conf
COPY --from=frontend /app/dist /usr/share/nginx/html
EXPOSE 80
