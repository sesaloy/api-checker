export interface SseEvent {
  event?: string;
  data: string;
  id?: string;
  retry?: number;
}
function parseEventBlock(block: string): SseEvent | null {
  const dataLines: string[] = [];
  let event: string | undefined;
  let id: string | undefined;
  let retry: number | undefined;

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) {
      continue;
    }

    const separatorIndex = line.indexOf(':');
    const field = separatorIndex === -1 ? line : line.slice(0, separatorIndex);
    let value = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'data') {
      dataLines.push(value);
    } else if (field === 'event') {
      event = value;
    } else if (field === 'id') {
      id = value;
    } else if (field === 'retry') {
      const parsedRetry = Number(value);
      if (Number.isInteger(parsedRetry) && parsedRetry >= 0) {
        retry = parsedRetry;
      }
    }
  }

  if (dataLines.length === 0 && event === undefined && id === undefined) {
    return null;
  }

  return {
    event,
    data: dataLines.join('\n'),
    id,
    retry,
  };
}

export class SseParser {
  private readonly decoder = new TextDecoder();
  private buffer = '';

  push(chunk: Uint8Array | string): SseEvent[] {
    this.buffer +=
      typeof chunk === 'string'
        ? chunk
        : this.decoder.decode(chunk, { stream: true });
    return this.drainCompleteEvents();
  }

  finish(): SseEvent[] {
    this.buffer += this.decoder.decode();
    const events = this.drainCompleteEvents();
    const remaining = this.buffer.trim();
    this.buffer = '';

    if (remaining) {
      const finalEvent = parseEventBlock(remaining);
      if (finalEvent) {
        events.push(finalEvent);
      }
    }

    return events;
  }

  private drainCompleteEvents(): SseEvent[] {
    const events: SseEvent[] = [];

    while (true) {
      const separator = this.buffer.match(/\r?\n\r?\n/);
      if (!separator || separator.index === undefined) {
        break;
      }

      const block = this.buffer.slice(0, separator.index);
      this.buffer = this.buffer.slice(separator.index + separator[0].length);
      const event = parseEventBlock(block);
      if (event) {
        events.push(event);
      }
    }

    return events;
  }
}
