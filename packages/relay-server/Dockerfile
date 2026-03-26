# ---- Build stage ----
FROM node:20-slim AS builder

WORKDIR /app

# Install openssl for Prisma
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

# Copy package files
COPY package.json tsconfig.json ./
COPY prisma ./prisma/

# Remove workspace dependency that isn't used at runtime
RUN sed -i '/"@vibe-mobile\/wire"/d' package.json

# Install dependencies
RUN npm install

# Generate Prisma client
RUN npx prisma generate

# Copy source and build
COPY src ./src/
RUN npx tsc

# ---- Production stage ----
FROM node:20-slim

WORKDIR /app

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

# Copy built output and dependencies
COPY --from=builder /app/dist ./dist/
COPY --from=builder /app/node_modules ./node_modules/
COPY --from=builder /app/package.json ./
COPY --from=builder /app/prisma ./prisma/

EXPOSE 3001

ENV NODE_ENV=production
ENV PORT=3001

# Run migrations then start server
CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist/index.js"]
