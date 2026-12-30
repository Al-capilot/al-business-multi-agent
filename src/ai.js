const { GoogleGenAI } = require("@google/genai");

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error("GEMINI_API_KEY environment variable is required.");
}

const ai = new GoogleGenAI({ apiKey });
const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

async function askGemini(prompt, config) {
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    ...(config ? { config } : {})
  });
  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }
  return text;
}

async function askGeminiWithSearch(prompt, config = {}) {
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: { ...config, tools: [{ googleSearch: {} }] }
  });
  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }
  const seen = new Set();
  const sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
    .map(chunk => chunk.web)
    .filter(source => source && typeof source.uri === "string")
    .flatMap(source => {
      try {
        const url = new URL(source.uri);
        if (url.protocol !== "https:" || seen.has(url.href)) return [];
        seen.add(url.href);
        return [{ title: source.title || url.hostname, url: url.href }];
      } catch {
        return [];
      }
    })
    .slice(0, 5);
  return { text, sources };
}

module.exports = { askGemini, askGeminiWithSearch };
