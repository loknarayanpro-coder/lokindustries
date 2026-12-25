# JARVIS Project Status

Last updated: **Phase 1 Complete**

## Current Phase
- **Phase 1 + Client Lead Discovery & Outreach Engine** — **Complete & Verified**

## Completed Features
- [x] **Core JARVIS (Phase 1):** Modular React/Vite/Tailwind + Express/Prisma/SQLite foundation, single-user scrypt auth with revocable HTTP-only sessions, AES-256-GCM encrypted AI provider config, real SSE streaming chat, edit/regenerate/stop controls, Markdown + syntax highlighting, JSON export.
- [x] **Client Lead Discovery & Automated Outreach Engine:**
  - Prisma migration `20261225173758_outreach_engine` adding `OutreachSettings`, `Lead`, `OutreachMessage`, and `LeadSearchLog`
  - Official **Google Places API (New)** business discovery (`places:searchText`) with automatic deduplication and `onlyNoWebsite` filtering
  - Manual lead entry & RFC-4180 CSV bulk import with automatic deduplication and CSV export
  - Automatic 0–100 lead priority scoring (missing website + contact info + ratings/reviews)
  - AI-powered personalized website-building outreach generator (Initial Pitch + Follow-Up) for **Email** and **WhatsApp**
  - Approval-first **Outreach Queue** with inline editing, batch approve, copy, and one-click `wa.me` links for WhatsApp drafts
  - Official compliant senders: **Resend API**, **Custom SMTP (nodemailer)**, and **Meta WhatsApp Business Cloud API**
  - Hard safety guards: global sending kill-switch (off by default), daily per-channel send caps, inter-send delay, and automatic opt-out cancellation
  - All Google, Resend, SMTP, and WhatsApp credentials encrypted at rest with AES-256-GCM
  - Dedicated **Client Leads** (`/leads`) and **Outreach Queue** (`/outreach`) UI pages + live Home Dashboard KPIs
- [x] **Free OpenStreetMap Discovery & Fast Gemini Pipeline:**
  - Free no-API-key Nominatim + Overpass API business search (`POST /api/leads/discover-free`)
  - Instant template drafts (`mode: "template"`) + 4× parallel AI batch drafting + `reasoning_effort: "low"` Gemini TTFT tuning (`~660ms` first token)
- [x] **Voice Assistant (Phase 3):**
  - Free browser Web Speech API (`SpeechRecognition` + `SpeechSynthesis`) via reusable `useVoice` hook
  - Dedicated **Voice Assistant** page (`/voice`) with live transcript, reactive 3D gold gyroscope, equalizer waveform, voice/speed selector, auto-speak, interrupt, continuous hands-free loop, and text fallback
  - Live microphone dictation + per-message **Speak / Stop** buttons enabled inside **AI Chat** (`/chat`)

## Remaining Work
- **Phase 2:** Long-term memory CRUD, rules engine, duplicate detection, embedding generation, semantic retrieval injected into chat context, Memory Dashboard UI.
- **Phase 3:** Voice input (SpeechRecognition), TTS playback (SpeechSynthesis), voice/speed settings, interruption control, reactive listening/speaking orb state.
- **Phase 4:** Web search API tool with verified source links & citations; document upload/parsing/summarization/Q&A (PDF, DOCX, TXT, CSV, images).
- **Phase 5:** Tasks, Notes, natural-language Reminders with verified scheduling/notifications, Projects workspace UI.
- **Phase 6:** Dedicated Developer Mode enhancements, Python local automation service (`automation/`), Windows allowlist actions with confirmation & audit logs, Android companion integration.
- **Phase 7:** Security audit, expanded E2E testing, performance tuning, optional Docker deployment docs.

## Known Notes / Constraints
- Drive `E:` is not mounted on this machine; project was created inside the active workspace `f:\LOK MOVING FORWARD`.
- `AI_API_KEY` is intentionally blank by default — configure a cloud API key or local Ollama/LM Studio server in **Settings** before sending live chat messages.
- Voice and attachment buttons in the chat composer are intentionally disabled until Phases 3 and 4 so no fake controls exist.

## Next Steps
1. Run JARVIS locally, complete first-launch setup, and connect an AI provider (or local Ollama).
2. Begin **Phase 2**: Memory API routes, context retrieval injection, and interactive Memory Dashboard.
