FROM node:22-slim
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
EXPOSE 4000
# Create tables, add demo data only when the database is empty, then start
CMD ["sh", "-c", "npx prisma db push --skip-generate && node scripts/seed-if-empty.mjs && node dist/index.js"]
