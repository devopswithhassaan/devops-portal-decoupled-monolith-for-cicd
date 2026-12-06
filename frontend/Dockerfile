# Frontend image, built in two stages.

# ---- Stage 1: build the React app with Node.js ----
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first: this layer is cached until package*.json change.
COPY package.json package-lock.json ./
RUN npm ci

# Then copy the source and build it into plain HTML, CSS and JS in /app/dist.
COPY . .
RUN npm run build

# ---- Stage 2: serve the built files with nginx, as a non-root user ----
# Only dist/ is copied over: Node.js, node_modules and the source stay behind
# in stage 1, so the final image is small.
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# This image runs as the "nginx" user (uid 101), not root. A non-root user
# can't open ports below 1024, so nginx listens on 8080 instead of 80.
USER nginx
EXPOSE 8080
