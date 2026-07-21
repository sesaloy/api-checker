import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeCacheSamples, createCacheTestPrompts } from '../src/core/cache';
import { CacheSample } from '../src/domain/types';

test('缓存探针生成稳定前缀和仅开头不同的控制组', () => {
  const prompts = createCacheTestPrompts(1234);
  assert.equal(prompts.stablePrefix.length, prompts.controlPrefix.length);
  assert.notEqual(prompts.stablePrefix, prompts.controlPrefix);
  assert.equal(prompts.stablePrefix.slice(30), prompts.controlPrefix.slice(30));
  assert.ok(prompts.stablePrefix.length > 30000);
});

test('识别热请求缓存命中和加速率', () => {
  const samples: CacheSample[] = [
    {
      phase: 'cold',
      usage: { inputTokens: 5000, cachedInputTokens: 0, cacheWriteInputTokens: 4800 },
      metrics: { ttfbMs: 100, ttftMs: 2000, totalMs: 2500 },
    },
    {
      phase: 'warm',
      usage: { inputTokens: 5000, cachedInputTokens: 4800, cacheWriteInputTokens: 0 },
      metrics: { ttfbMs: 80, ttftMs: 1000, totalMs: 1500 },
    },
    {
      phase: 'control',
      usage: { inputTokens: 5000, cachedInputTokens: 0, cacheWriteInputTokens: 4700 },
      metrics: { ttfbMs: 100, ttftMs: 2100, totalMs: 2600 },
    },
  ];
  const result = analyzeCacheSamples('openai', 35000, samples);
  assert.equal(result.status, 'hit');
  assert.equal(result.cacheHitRate, 0.96);
  assert.equal(result.ttftAcceleration, 0.5);
  assert.equal(result.totalAcceleration, 0.4);
});

test('缺失缓存字段时只标记无法验证', () => {
  const samples: CacheSample[] = ['cold', 'warm', 'control'].map((phase) => ({
    phase: phase as CacheSample['phase'],
    usage: { inputTokens: 5000, outputTokens: 2 },
    metrics: { ttfbMs: 100, ttftMs: 1000, totalMs: 1200 },
  }));
  assert.equal(analyzeCacheSamples('openai', 35000, samples).status, 'not_exposed');
});

test('Anthropic 命中率使用输入、缓存读取和缓存写入总和', () => {
  const samples: CacheSample[] = [
    {
      phase: 'cold',
      usage: { inputTokens: 20, cachedInputTokens: 0, cacheWriteInputTokens: 4980 },
      metrics: { ttfbMs: 100, ttftMs: 1800, totalMs: 2200 },
    },
    {
      phase: 'warm',
      usage: { inputTokens: 20, cachedInputTokens: 4980, cacheWriteInputTokens: 0 },
      metrics: { ttfbMs: 80, ttftMs: 900, totalMs: 1300 },
    },
    {
      phase: 'control',
      usage: { inputTokens: 20, cachedInputTokens: 0, cacheWriteInputTokens: 4980 },
      metrics: { ttfbMs: 100, ttftMs: 1800, totalMs: 2200 },
    },
  ];
  const result = analyzeCacheSamples('anthropic', 35000, samples);
  assert.equal(result.status, 'hit');
  assert.equal(result.cacheHitRate, 0.996);
});
