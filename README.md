# Minimal Agent Chat 🖤

**A minimal, greyscale, beautifully calm LLM chat app — with an agentic twist.** Chat normally, or flip into modes that turn the assistant into a hands-on agent.

## Features

- 🎨 **Minimal greyscale design** — dark background, streaming responses, zero visual noise
- 🧰 **Sandboxed agent tools** — the assistant can work with files in a workspace (create, edit, find/replace content) via structured tool calls parsed client-side
- 🗂️ **Project Mode** — the chat slides into a sidebar while a full project area takes the stage, with smooth ease-in-out transitions
- 🖥️ **Developer Console** — toggle a live console to watch the agent think and act
- 🕘 **Chat history** persisted across sessions
- 🤔 **Thinking/status animations** so you always know what the agent is doing

## Tech stack

- React + TypeScript + Vite
- Google GenAI SDK (Gemini), custom tool-call parser + workspace layer

## Running locally

```bash
npm install
# set GEMINI_API_KEY in .env.local
npm run dev
```
