# Changelog

All notable changes to this project will be documented in this file.

---

## [1.0.0] - 2026 — Initial Release

### 🚀 Added
- AI-powered chat using **Google Gemini 2.5 Flash**
- **Create** — generate complete HTML + CSS + JS projects using natural language
- **Scan** — detect bugs, security issues, and code quality problems with file name + line number
- **Fix** — auto-fix all issues in a folder with before/after diff preview in VS Code
- **Delete** — remove files or folders instantly using natural language commands
- **Chat** — ask anything about code with persistent conversation history
- Secure API key storage using VS Code encrypted secrets
- Sidebar UI with real-time progress tracking
- Stop button to cancel any running task
- API key validation on first setup

### ⚡ Features
- Folder-level operations — scan, fix, and create entire projects at once
- Line-by-line issue reporting with severity levels (`SEC`, `BUG`, `STYLE`, `HTML`)
- Diff view for safe code review before saving any changes
- Natural language command support — no syntax to learn
- Chat history persisted across VS Code sessions and restarts
- Live progress streaming during long operations

### 🔒 Security
- Encrypted API key storage via VS Code Secrets API
- API key never written to any file on disk
- No telemetry, no analytics, no data collection

---

