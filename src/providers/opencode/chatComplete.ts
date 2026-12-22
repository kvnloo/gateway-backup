import { OPENCODE } from '../../globals';

interface OpencodeStreamChunk {
  id: string;
  object: string;
  created: number;
  model: string;
  choices?: unknown[];
  usage?: Record<string, unknown>;
  [key: string]: unknown;
}

export const OpencodeChatCompleteStreamChunkTransform: (
  responseChunk: string
) => string = (responseChunk) => {
  let chunk = responseChunk.trim();

  if (!chunk) {
    return '';
  }

  if (chunk.startsWith('data:')) {
    chunk = chunk.slice(5).trim();
  }

  if (!chunk) {
    return '';
  }

  if (chunk === '[DONE]') {
    return `data: ${chunk}\n\n`;
  }

  const parsedChunk = JSON.parse(chunk) as OpencodeStreamChunk;

  return `data: ${JSON.stringify({
    ...parsedChunk,
    provider: OPENCODE,
  })}\n\n`;
};
