# notification-service - production image
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first: this layer is cached until package*.json changes
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Run as the unprivileged "node" user instead of root
USER node
EXPOSE 4004
CMD ["node", "src/index.js"]
