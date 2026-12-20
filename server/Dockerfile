FROM node:24
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline

COPY . .

RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build

EXPOSE 3000
CMD ["npm", "start"]
