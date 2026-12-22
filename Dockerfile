FROM node:20-alpine

WORKDIR /app

COPY . .

# Also installs the backend's packages, through the postinstall script
RUN npm install --omit=dev

# Vercel/Docker will map this port
ENV PORT=3000
EXPOSE 3000

# Start the backend server
CMD ["node", "backend/server.js"]
