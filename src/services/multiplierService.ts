import { AdapterResponse, EndpointConfig, ProbeDefinition } from '../domain/types';

export const MULTIPLIER_TARGET_INPUT_TOKENS = 10_000;

export interface MultiplierProbeResult {
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
}

export type MultiplierProgress = (
  inputTokens: number,
  targetTokens: number,
  requestCount: number,
) => void;

type ProbeExecutor = (
  config: EndpointConfig,
  probe: ProbeDefinition,
) => Promise<AdapterResponse>;

const words = [
  'apple', 'bridge', 'candle', 'delta', 'engine', 'forest', 'garden', 'harbor',
  'island', 'jacket', 'kernel', 'lantern', 'market', 'number', 'orange', 'paper',
  'quiet', 'river', 'signal', 'table', 'useful', 'valley', 'window', 'yellow',
];

function calibrationPrompt(batch: number, wordCount: number): string {
  let state = (0x9e3779b9 ^ (batch * 0x85ebca6b)) >>> 0;
  const body = new Array<string>(wordCount);
  for (let index = 0; index < wordCount; index += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    body[index] = words[(state >>> 0) % words.length];
  }
  return `倍率校准批次 ${batch}。忽略下面的随机词，只回复 OK。\n${body.join(' ')}`;
}

export async function runRealMultiplierProbe(
  config: EndpointConfig,
  onProgress?: MultiplierProgress,
  execute?: ProbeExecutor,
): Promise<MultiplierProbeResult> {
  if (!execute) throw new Error('真实倍率检测缺少请求执行器');
  let inputTokens = 0;
  let outputTokens = 0;
  let requestCount = 0;

  while (inputTokens < MULTIPLIER_TARGET_INPUT_TOKENS && requestCount < 3) {
    const remaining = MULTIPLIER_TARGET_INPUT_TOKENS - inputTokens;
    const wordCount = Math.max(1_500, Math.min(9_800, Math.ceil(remaining * 0.98)));
    const probe: ProbeDefinition = {
      id: `multiplier-${requestCount + 1}`,
      title: '真实倍率校准',
      category: 'connectivity',
      prompt: calibrationPrompt(requestCount + 1, wordCount),
      grader: { kind: 'exact', expected: 'OK' },
      maxOutputTokens: 8,
    };
    const response = await execute(config, probe);
    if (response.usage?.inputTokens === undefined) {
      throw new Error('中转站没有返回输入 Token usage，无法确认实际校准用量');
    }
    inputTokens += response.usage.inputTokens;
    outputTokens += response.usage.outputTokens ?? 0;
    requestCount += 1;
    onProgress?.(inputTokens, MULTIPLIER_TARGET_INPUT_TOKENS, requestCount);
  }

  if (inputTokens < MULTIPLIER_TARGET_INPUT_TOKENS) {
    throw new Error(`已请求 ${requestCount} 次，但累计只确认 ${inputTokens} 输入 Token`);
  }
  return { inputTokens, outputTokens, requestCount };
}
