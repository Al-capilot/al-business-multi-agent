# Multi-agent app with validation library

This project prevents unsafe generated code from being accepted by validating generated output before it is written.

## How it works

- Agent generates JavaScript code.
- `validateGeneratedCode()` runs syntax checks.
- It checks required functions and imports.
- It rejects forbidden patterns like `eval(`, `innerHTML =`, and `while(true)`.
- Only validated code is accepted.

## Install

```bash
npm install
cp .env.example .env
# add your Gemini key to .env
npm start
```

## High-school tutor API

The Al-Capilot site uses `POST /api/chat` with a JSON body containing `message`, plus optional `history`, `grade`, and `state`. The response is `{ "answer": "..." }`. Each message is limited to 3,000 characters, and the in-memory limiter allows 12 requests per client IP per minute.

Set `GEMINI_API_KEY` as a server-side environment secret on Render; never put it in the GitHub Pages HTML. The default tutor model is `gemini-3.8-flash`, with `gemini-3.6-flash` as the quota/rate-limit fallback. Override these with `GEMINI_MODEL` and comma-separated `GEMINI_FALLBACK_MODELS` environment variables if needed. If Gemini returns a quota/rate-limit error, the backend tries the configured fallback models in order. A fallback may still fail when the Google project or API key has exhausted its shared quota; this does not add quota or billing. Tutor requests use Gemini Google Search grounding and prioritize open textbook libraries and official state education sources; returned links are shown in the answer. This is web-grounded search, not a complete or privately indexed textbook collection, and the app does not verify each source's license. Student questions are sent to the configured AI provider, so students should not submit personal or sensitive information. The tutor can make mistakes and does not guarantee answers to every question.
