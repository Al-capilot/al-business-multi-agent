"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { generateWithModelFallback } = require("../src/model-fallback");

test("tries the next model after a quota error", async () => {
  const tried = [];
  const result = await generateWithModelFallback(async request => {
    tried.push(request.model);
    if (request.model === "primary") {
      const error = new Error("quota exceeded");
      error.status = 429;
      throw error;
    }
    return { text: "answer" };
  }, ["primary", "fallback"], "question", { temperature: 0.4 });

  assert.deepEqual(tried, ["primary", "fallback"]);
  assert.equal(result.model, "fallback");
  assert.equal(result.response.text, "answer");
});

test("does not fall back for non-quota errors", async () => {
  const tried = [];
  await assert.rejects(() => generateWithModelFallback(async request => {
    tried.push(request.model);
    throw new Error("invalid API key");
  }, ["primary", "fallback"], "question", {}), /invalid API key/);

  assert.deepEqual(tried, ["primary"]);
});

test("propagates the final error after all models hit quota", async () => {
  const tried = [];
  await assert.rejects(() => generateWithModelFallback(async request => {
    tried.push(request.model);
    const error = new Error("rate limit exceeded");
    error.status = 429;
    throw error;
  }, ["primary", "fallback"], "question", {}), /rate limit exceeded/);

  assert.deepEqual(tried, ["primary", "fallback"]);
});
