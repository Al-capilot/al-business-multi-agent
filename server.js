require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const { runMultiAgentWorkflow } = require("./src/orchestrator");
const { askGemini, askGeminiWithSearch } = require("./src/ai");
const { isQuotaError } = require("./src/model-fallback");

const app = express();
const PORT = process.env.PORT || 3000;
const CHAT_WINDOW_MS = 60_000;
const CHAT_MAX_REQUESTS = 12;
const CHAT_MAX_MESSAGE_LENGTH = 3_000;
const chatRequestWindows = new Map();
const allowedOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS || "https://al-capilot.github.io,https://al-business-backend.onrender.com,http://localhost:3000")
    .split(",").map(origin => origin.trim()).filter(Boolean)
);
let lastRateLimitCleanup = 0;

app.set("trust proxy", 1);
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  }
}));
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (req, res) => {
  res.json({ ok: true, status: "running" });
});

app.post("/api/run-workflow", async (req, res) => {
  const { prompt } = req.body || {};
  if (!prompt || !prompt.trim()) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  try {
    const result = await runMultiAgentWorkflow(prompt.trim());
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Workflow failed", detail: error.message });
  }
});

app.post("/api/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message) return res.status(400).json({ error: "Enter a question for the tutor." });
  if (message.length > CHAT_MAX_MESSAGE_LENGTH) {
    return res.status(413).json({ error: `Keep each message under ${CHAT_MAX_MESSAGE_LENGTH} characters.` });
  }

  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";
  let window = chatRequestWindows.get(key);
  if (!window || now - window.startedAt >= CHAT_WINDOW_MS) {
    window = { startedAt: now, count: 0 };
  }
  if (window.count >= CHAT_MAX_REQUESTS) {
    const retryAfter = Math.max(1, Math.ceil((CHAT_WINDOW_MS - (now - window.startedAt)) / 1000));
    res.set("Retry-After", String(retryAfter));
    return res.status(429).json({ error: "Too many tutor questions. Please wait a minute and try again." });
  }
  window.count++;
  chatRequestWindows.set(key, window);
  if (now - lastRateLimitCleanup > CHAT_WINDOW_MS * 5) {
    for (const [ip, entry] of chatRequestWindows) {
      if (now - entry.startedAt >= CHAT_WINDOW_MS) chatRequestWindows.delete(ip);
    }
    lastRateLimitCleanup = now;
  }

  const history = Array.isArray(req.body?.history)
    ? req.body.history.slice(-8).filter(entry =>
        entry && ["user", "assistant"].includes(entry.role) &&
        typeof entry.content === "string" && entry.content.trim()
      ).map(entry => `${entry.role === "assistant" ? "Tutor" : "Student"}: ${entry.content.trim().slice(0, 1_200)}`)
    : [];
  const grade = ["9", "10", "11", "12"].includes(String(req.body?.grade)) ? String(req.body.grade) : "9–12";
  const stateName = ["Texas", "Wyoming"].includes(req.body?.state) ? req.body.state : "U.S.";
  const systemInstruction = [
    "You are Al-Capilot, a patient English-language tutor for U.S. high-school students in grades 9–12.",
    `The learner selected grade ${grade} and the ${stateName} context. Explain concepts at an appropriate level; do not claim exact alignment to state standards.`,
    "Help with school subjects and general questions. Teach step by step, use a small worked example when useful, and check understanding with one brief follow-up question.",
    "When a textbook or factual question needs evidence, use Google Search grounding. Prioritize OpenStax, Open Textbook Library, OER Commons, and official Texas or Wyoming education sources. Show source links, but do not claim a source is openly licensed unless the page says so.",
    "Paraphrase in your own words and never reproduce long passages from a textbook. Be honest when uncertain, distinguish facts from estimates, and recommend checking a teacher or authoritative source for high-stakes or time-sensitive information.",
    "Do not request personal or sensitive information. If asked for unsafe, harmful, or inappropriate instructions, refuse briefly and redirect to safe educational help.",
    "Do not promise that you can answer every question. Keep the answer clear, respectful, and in English."
  ].join(" ");
  const prompt = [
    ...history,
    `Student: ${message}`,
    `Search query guidance: prioritize open textbook chapters and OER libraries; for state-specific topics, prefer official ${stateName} education resources.`,
    "Tutor:"
  ].join("\n\n");

  try {
    const result = await askGeminiWithSearch(prompt, {
      systemInstruction,
      maxOutputTokens: 1_200,
      temperature: 0.45
    });
    res.json({ answer: result.text, sources: result.sources });
  } catch (error) {
    console.error("Tutor request failed:", error.message);
    if (isQuotaError(error)) {
      return res.status(503).json({
        error: "Gemini quota or rate limit was reached for the available Flash models. Check Google AI Studio usage and billing, or try again later."
      });
    }
    res.status(502).json({ error: "The AI tutor is temporarily unavailable. Please try again later." });
  }
});

app.get("/api/memory", (req, res) => {
  const { getMemory } = require("./src/memory");
  res.json({ memory: getMemory() });
});

app.use(express.static(path.join(__dirname)));

app.get("*", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  res.sendFile(indexPath);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
