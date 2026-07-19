FROM node:18-alpine

WORKDIR /app

# 先安装依赖，利用 Docker 层缓存
COPY package.json ./
RUN npm install --omit=dev

# 拷贝源码（node_modules 已在上方安装）
COPY . .

EXPOSE 3000

CMD ["npm", "start"]
