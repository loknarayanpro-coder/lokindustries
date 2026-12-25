# JARVIS Local Automation Service (Phase 6)

This directory is reserved for the Python-based local automation service introduced in **Phase 6**.

Planned responsibilities:
- Explicit allowlist of approved Windows actions (open apps, open websites, launch approved files, read system info, manage approved folders).
- Strict validation and confirmation gate before any sensitive or destructive action.
- Zero arbitrary shell execution from model output.
- Structured execution audit logs reported back to the Node.js backend (`ToolExecution` model).
- Local-only binding (`127.0.0.1:8765`) with shared secret authentication.
