# Backend image, built in two stages.

# ---- Stage 1: install the production dependencies ----
FROM node:22-alpine AS deps
WORKDIR /app

# Copy package*.json before the source: this layer is cached until they change.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- Stage 2: the image that runs, as a non-root user ----
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY data ./data
COPY materials ./materials

# Run as the built-in "node" user (uid 1000), not root. The files above belong
# to root, so the app can read them but can't change them.
USER node

EXPOSE 3000
CMD ["node", "src/server.js"]
