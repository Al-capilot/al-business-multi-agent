"use strict";

function isQuotaError(error) {
  const status = Number(error?.status || error?.code);
  const message = String(error?.message || "");
  return status === 429 || /RESOURCE_EXHAUSTED|quota exceeded|rate limit/i.test(message);
}

async function generateWithModelFallback(generateContent, models, contents, config) {
  let lastError;
  for (const [index, model] of models.entries()) {
    try {
      return {
        model,
        response: await generateContent({ model, contents, config })
      };
    } catch (error) {
      lastError = error;
      if (!isQuotaError(error) || index === models.length - 1) throw error;
      console.warn(`Gemini quota/rate limit reached for ${model}; trying ${models[index + 1]}.`);
    }
  }
  throw lastError || new Error("No Gemini models are configured.");
}

module.exports = { generateWithModelFallback, isQuotaError };
