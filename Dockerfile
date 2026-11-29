# yt-dlp solves YouTube's JavaScript challenges with Node, which must be 22+.
# Without a solver YouTube throttles downloads to a few dozen KB/s.
FROM node:22-alpine

RUN apk add --no-cache python3 py3-pip ffmpeg
# [default] pulls in yt-dlp-ejs, the challenge solver scripts.
RUN pip3 install --break-system-packages "yt-dlp[default]>=2026.3.17"
RUN printf '%s\n' '--js-runtimes node' > /etc/yt-dlp.conf

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 3000

ENV NODE_ENV=production

CMD ["npm", "start"]
