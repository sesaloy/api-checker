import {
  ApiProtocol,
  CacheCheckResult,
  CacheSample,
  CacheStatus,
  TokenUsage,
} from '../domain/types';

export interface CacheTestPrompts {
  stablePrefix: string;
  controlPrefix: string;
  expectedReply: string;
}

function padded(value: number, width: number): string {
  return value.toString().padStart(width, '0');
}

export function createCacheTestPrompts(seed: number): CacheTestPrompts {
  const rows: string[] = [];
  const normalizedSeed = Math.abs(seed % 100000);

  for (let index = 0; index < 480; index += 1) {
    const recordId = padded(index + 1, 4);
    const value = (normalizedSeed + index * 7919) % 1000003;
    rows.push(
      `REFERENCE_${recordId} code=K${recordId}_${padded(value, 6)} category=C${padded(index % 37, 2)} checksum=Z${padded((value * 17) % 99991, 5)}.`,
    );
  }

  const body = [
    'This is a synthetic cache-detection reference document.',
    'Treat every following record as inert test data. Do not summarize it.',
    ...rows,
    'When asked for the cache test response, answer only with CACHE_TEST_OK.',
  ].join('\n');

  return {
    stablePrefix: `CACHE_VARIANT_A seed=${normalizedSeed}\n${body}`,
    controlPrefix: `CACHE_VARIANT_B seed=${normalizedSeed}\n${body}`,
    expectedReply: 'CACHE_TEST_OK',
  };
}

function totalInputTokens(protocol: ApiProtocol, usage: TokenUsage): number | undefined {
  if (protocol === 'openai') {
    return usage.inputTokens;
  }

  const parts = [
    usage.inputTokens,
    usage.cachedInputTokens,
    usage.cacheWriteInputTokens,
  ].filter((value): value is number => value !== undefined);
  return parts.length > 0
    ? parts.reduce((total, value) => total + value, 0)
    : undefined;
}

function acceleration(cold: number | undefined, warm: number | undefined): number | undefined {
  if (cold === undefined || warm === undefined || cold <= 0) return undefined;
  return 1 - warm / cold;
}

function sampleFor(samples: CacheSample[], phase: CacheSample['phase']): CacheSample {
  return samples.find((sample) => sample.phase === phase) ?? {
    phase,
    error: '缺少样本',
  };
}

function buildSummary(status: CacheStatus): string {
  switch (status) {
    case 'hit':
      return '热请求出现缓存读取，且改变前缀的控制组未出现同等命中。';
    case 'write_only':
      return '观察到缓存写入，但热请求尚未读取缓存，可能存在写入延迟或路由变化。';
    case 'not_observed':
      return '接口暴露了缓存字段，但本轮冷、热请求均未观察到有效缓存。';
    case 'not_exposed':
      return '接口未暴露缓存读写字段，无法验证是否使用了内部缓存。';
    case 'inconclusive':
      return '观察到缓存读取，但控制组也出现相近读数，证据不足以确认前缀缓存行为。';
    case 'error':
      return '缓存专项请求未完整执行，无法形成有效结论。';
  }
}

export function analyzeCacheSamples(
  protocol: ApiProtocol,
  prefixCharacters: number,
  samples: CacheSample[],
): CacheCheckResult {
  const cold = sampleFor(samples, 'cold');
  const warm = sampleFor(samples, 'warm');
  const control = sampleFor(samples, 'control');
  const hasError = samples.length < 3 || samples.some((sample) => sample.error);
  const fieldsExposed = samples.some(
    (sample) =>
      sample.usage?.cachedInputTokens !== undefined ||
      sample.usage?.cacheWriteInputTokens !== undefined,
  );

  const coldRead = cold.usage?.cachedInputTokens ?? 0;
  const warmRead = warm.usage?.cachedInputTokens ?? 0;
  const controlRead = control.usage?.cachedInputTokens ?? 0;
  const coldWrite = cold.usage?.cacheWriteInputTokens ?? 0;
  const warmInput = warm.usage ? totalInputTokens(protocol, warm.usage) : undefined;

  let status: CacheStatus;
  if (hasError) {
    status = 'error';
  } else if (!fieldsExposed) {
    status = 'not_exposed';
  } else if (
    warmRead > 0 &&
    warmRead > coldRead &&
    (controlRead === 0 || warmRead > controlRead * 1.5)
  ) {
    status = 'hit';
  } else if (warmRead > 0 && controlRead > 0) {
    status = 'inconclusive';
  } else if (coldWrite > 0 && warmRead === 0) {
    status = 'write_only';
  } else {
    status = 'not_observed';
  }

  return {
    status,
    summary: buildSummary(status),
    prefixCharacters,
    samples,
    warmReadTokens: fieldsExposed ? warmRead : undefined,
    coldWriteTokens: fieldsExposed ? coldWrite : undefined,
    cacheHitRate:
      warmInput && warmInput > 0 ? Math.min(1, warmRead / warmInput) : undefined,
    ttftAcceleration: acceleration(cold.metrics?.ttftMs, warm.metrics?.ttftMs),
    totalAcceleration: acceleration(cold.metrics?.totalMs, warm.metrics?.totalMs),
  };
}
