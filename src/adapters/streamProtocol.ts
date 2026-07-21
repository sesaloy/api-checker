import { SseEvent } from '../core/sse';
import { ApiProtocol, TokenUsage } from '../domain/types';

interface StreamSnapshot {
  text: string;
  responseModel?: string;
  usage?: TokenUsage;
  firstTextAtMs?: number;
  lastTextAtMs?: number;
  contentEventTimes: number[];
  completed: boolean;
  eventCount: number;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function mergeUsage(
  current: TokenUsage | undefined,
  incoming: TokenUsage | undefined,
): TokenUsage | undefined {
  if (!current) return incoming;
  if (!incoming) return current;
  return {
    inputTokens: incoming.inputTokens ?? current.inputTokens,
    outputTokens: incoming.outputTokens ?? current.outputTokens,
    totalTokens: incoming.totalTokens ?? current.totalTokens,
    cachedInputTokens: incoming.cachedInputTokens ?? current.cachedInputTokens,
    cacheWriteInputTokens:
      incoming.cacheWriteInputTokens ?? current.cacheWriteInputTokens,
    reasoningTokens: incoming.reasoningTokens ?? current.reasoningTokens,
  };
}

function parseOpenAiUsage(value: unknown): TokenUsage | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const usage = value as Record<string, unknown>;
  const promptDetails = usage.prompt_tokens_details as
    | Record<string, unknown>
    | undefined;
  const completionDetails = usage.completion_tokens_details as
    | Record<string, unknown>
    | undefined;
  return {
    inputTokens: optionalNumber(usage.prompt_tokens),
    outputTokens: optionalNumber(usage.completion_tokens),
    totalTokens: optionalNumber(usage.total_tokens),
    cachedInputTokens: optionalNumber(promptDetails?.cached_tokens),
    cacheWriteInputTokens: optionalNumber(promptDetails?.cache_write_tokens),
    reasoningTokens: optionalNumber(completionDetails?.reasoning_tokens),
  };
}

function parseAnthropicUsage(value: unknown): TokenUsage | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const usage = value as Record<string, unknown>;
  const inputTokens = optionalNumber(usage.input_tokens);
  const outputTokens = optionalNumber(usage.output_tokens);
  const cachedInputTokens = optionalNumber(usage.cache_read_input_tokens);
  const cacheWriteInputTokens = optionalNumber(usage.cache_creation_input_tokens);
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens,
    cacheWriteInputTokens,
  };
}

function mergeAnthropicUsage(
  current: TokenUsage | undefined,
  incoming: TokenUsage | undefined,
): TokenUsage | undefined {
  const merged = mergeUsage(current, incoming);
  if (!merged) return undefined;
  const totalParts = [
    merged.inputTokens,
    merged.outputTokens,
    merged.cachedInputTokens,
    merged.cacheWriteInputTokens,
  ].filter((value): value is number => value !== undefined);
  return {
    ...merged,
    totalTokens:
      totalParts.length > 0
        ? totalParts.reduce((total, value) => total + value, 0)
        : undefined,
  };
}

function parseJson(data: string): Record<string, unknown> {
  try {
    return JSON.parse(data) as Record<string, unknown>;
  } catch {
    throw new Error(`SSE 事件包含无效 JSON：${data.slice(0, 160)}`);
  }
}

function extractErrorMessage(payload: Record<string, unknown>): string | undefined {
  const error = payload.error;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string') return message;
  }
  return undefined;
}

export class ProviderStreamAccumulator {
  private readonly textParts: string[] = [];
  private responseModel?: string;
  private usage?: TokenUsage;
  private firstTextAtMs?: number;
  private lastTextAtMs?: number;
  private readonly contentEventTimes: number[] = [];
  private completed = false;
  private eventCount = 0;

  constructor(private readonly protocol: ApiProtocol) {}

  consume(event: SseEvent, elapsedMs: number): void {
    this.eventCount += 1;
    if (this.protocol === 'anthropic') {
      this.consumeAnthropic(event, elapsedMs);
    } else {
      this.consumeOpenAi(event, elapsedMs);
    }
  }

  snapshot(): StreamSnapshot {
    return {
      text: this.textParts.join(''),
      responseModel: this.responseModel,
      usage: this.usage,
      firstTextAtMs: this.firstTextAtMs,
      lastTextAtMs: this.lastTextAtMs,
      contentEventTimes: [...this.contentEventTimes],
      completed: this.completed,
      eventCount: this.eventCount,
    };
  }

  private addText(text: string, elapsedMs: number): void {
    if (!text) return;
    this.textParts.push(text);
    this.firstTextAtMs ??= elapsedMs;
    this.lastTextAtMs = elapsedMs;
    this.contentEventTimes.push(elapsedMs);
  }

  private consumeOpenAi(event: SseEvent, elapsedMs: number): void {
    if (event.data.trim() === '[DONE]') {
      this.completed = true;
      return;
    }
    if (!event.data.trim()) return;

    const payload = parseJson(event.data);
    const errorMessage = extractErrorMessage(payload);
    if (errorMessage) {
      throw new Error(`流式接口错误：${errorMessage}`);
    }

    if (typeof payload.model === 'string') {
      this.responseModel = payload.model;
    }
    this.usage = mergeUsage(this.usage, parseOpenAiUsage(payload.usage));

    const choices = payload.choices;
    if (!Array.isArray(choices)) return;
    for (const choice of choices) {
      if (!choice || typeof choice !== 'object') continue;
      const delta = (choice as Record<string, unknown>).delta;
      if (!delta || typeof delta !== 'object') continue;
      const content = (delta as Record<string, unknown>).content;
      if (typeof content === 'string') {
        this.addText(content, elapsedMs);
      }
    }
  }

  private consumeAnthropic(event: SseEvent, elapsedMs: number): void {
    if (!event.data.trim()) return;
    const payload = parseJson(event.data);
    const eventType =
      event.event ?? (typeof payload.type === 'string' ? payload.type : undefined);

    if (eventType === 'error') {
      const errorMessage = extractErrorMessage(payload) ?? 'Anthropic 返回流式错误事件';
      throw new Error(`流式接口错误：${errorMessage}`);
    }

    if (eventType === 'message_start') {
      const message = payload.message;
      if (message && typeof message === 'object') {
        const messageRecord = message as Record<string, unknown>;
        if (typeof messageRecord.model === 'string') {
          this.responseModel = messageRecord.model;
        }
        this.usage = mergeAnthropicUsage(
          this.usage,
          parseAnthropicUsage(messageRecord.usage),
        );
      }
      return;
    }

    if (eventType === 'content_block_delta') {
      const delta = payload.delta;
      if (delta && typeof delta === 'object') {
        const deltaRecord = delta as Record<string, unknown>;
        if (
          deltaRecord.type === 'text_delta' &&
          typeof deltaRecord.text === 'string'
        ) {
          this.addText(deltaRecord.text, elapsedMs);
        }
      }
      return;
    }

    if (eventType === 'message_delta') {
      this.usage = mergeAnthropicUsage(
        this.usage,
        parseAnthropicUsage(payload.usage),
      );
      return;
    }

    if (eventType === 'message_stop') {
      this.completed = true;
    }
  }
}
