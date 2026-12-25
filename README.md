# JARVIS — Private Personal AI Assistant

Local-first, single-user AI assistant built with React, Vite, Tailwind CSS, Express.js, Prisma, and SQLite.

## Quick Start

### 1. Backend
```powershell
cd backend
npm install
# Copy .env.example to .env if needed (already generated locally with random secrets)
npx prisma migrate dev
npm run dev
```
Runs at `http://localhost:4000` (WebSocket at `ws://localhost:4000/ws`).

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```
Runs at `http://localhost:5173` (automatically proxies `/api` and `/ws` to port `4000`).

### 3. First-Time Setup
1. Open `http://localhost:5173`.
2. Create your private owner account (name, assistant name, email, password).
3. Go to **Settings → AI Provider**:
   - Choose a preset (**OpenAI**, **OpenRouter**, **Groq**, **Gemini**, **Ollama**, **LM Studio**, or **Custom**).
   - Enter your API key (encrypted at rest with AES-256-GCM) or point to a local Ollama/LM Studio instance.
   - Click **Test Connection**, then **Save Settings**.
4. Open **AI Chat** and start conversing with real streaming responses.

## Run Tests & Build
```powershell
npm run test:backend
npm run build
```

## Documentation
See [PROJECT_STATUS.md](PROJECT_STATUS.md) for current phase progress, completed features, and roadmap.
