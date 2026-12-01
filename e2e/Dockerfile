FROM mcr.microsoft.com/playwright:v1.65.1-noble
RUN npm install --global pnpm@12.23.0
WORKDIR /e2e
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
CMD ["pnpm", "test"]
