# Small production image for one Tickr microservice.
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first (cached until package*.json changes)
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Run as the unprivileged "node" user, not root
USER node
CMD ["node", "src/index.js"]
