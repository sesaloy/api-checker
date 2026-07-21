import { SseParser } from '../core/sse';
import { AdapterResponse, ApiProtocol } from '../domain/types';
import { ProviderStreamAccumulator } from './streamProtocol';

export type Clock = () => number;

function calculateIntervalMetrics(times: number[]): {
  average?: number;
  jitter?: number;
} {
  if (times.length < 2) return {};
  const intervals = times.slice(1).map((value, index) => value - times[index]);
  const average =
    intervals.reduce((total, value) => total + value, 0) / intervals.length;
  const variance =
    intervals.reduce((total, value) => total + (value - average) ** 2, 0) /
    intervals.length;
  return { average, jitter: Math.sqrt(variance) };
}

export async function readProviderStream(
  protocol: ApiProtocol,
  body: ReadableStream<Uint8Array>,
  startedAt: number,
  receivedHeadersAt: number,
  clock: Clock,
): Promise<AdapterResponse> {
  const parser = new SseParser();
  const accumulator = new ProviderStreamAccumulator(protocol);
  const reader = body.getReader();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const elapsedMs = clock() - startedAt;
    for (const event of parser.push(value)) {
      accumulator.consume(event, elapsedMs);
    }
  }

  const finalElapsedMs = clock() - startedAt;
  for (const event of parser.finish()) {
    accumulator.consume(event, finalElapsedMs);
  }

  const finishedAt = clock();
  const snapshot = accumulator.snapshot();
  const generationMs =
    snapshot.firstTextAtMs !== undefined && snapshot.lastTextAtMs !== undefined
      ? Math.max(0, snapshot.lastTextAtMs - snapshot.firstTextAtMs)
      : undefined;
  const outputTokens = snapshot.usage?.outputTokens;
  const intervalMetrics = calculateIntervalMetrics(snapshot.contentEventTimes);

  if (!snapshot.text) {
    throw new Error('流式响应结束，但没有收到可识别的文本内容');
  }

  return {
    text: snapshot.text,
    responseModel: snapshot.responseModel,
    usage: snapshot.usage,
    metrics: {
      ttfbMs: receivedHeadersAt - startedAt,
      ttftMs: snapshot.firstTextAtMs,
      totalMs: finishedAt - startedAt,
      generationMs,
      endToEndTokensPerSecond:
        outputTokens && generationMs && generationMs > 0
          ? outputTokens / (generationMs / 1000)
          : undefined,
      averageChunkIntervalMs: intervalMetrics.average,
      chunkIntervalJitterMs: intervalMetrics.jitter,
      streamEventCount: snapshot.eventCount,
      streamCompleted: snapshot.completed,
    },
  };
}
