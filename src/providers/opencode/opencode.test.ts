import { Context, Hono } from 'hono';
import { OPENCODE, VALID_PROVIDERS } from '../../globals';
import { Params } from '../../types/requestBody';
import { endpointStrings, ParameterConfig } from '../types';
import OpencodeAPIConfig from './api';
import { OpencodeChatCompleteStreamChunkTransform } from './chatComplete';
import OpencodeConfig from './index';

const API_KEY = 'test-api-key';
const BASE_URL = 'https://opencode.ai/inference/openai/v1';

const createContext = async (headers: Record<string, string> = {}) => {
  const app = new Hono();
  let context: Context | null = null;
  app.get('/', (c) => {
    context = c;
    return c.text('ok');
  });
  await app.request('/', { headers });
  if (!context) {
    throw new Error('Failed to create Hono context');
  }
  return context;
};

const getEndpoint = (
  fn: endpointStrings,
  gatewayRequestURL = 'http://localhost/v1/responses'
) =>
  OpencodeAPIConfig.getEndpoint({
    c: {} as Context,
    providerOptions: { provider: OPENCODE },
    fn,
    gatewayRequestBodyJSON: {},
    gatewayRequestBody: {},
    gatewayRequestURL,
  });

const getFullUrl = (fn: endpointStrings, gatewayRequestURL?: string) =>
  `${OpencodeAPIConfig.getBaseURL({
    providerOptions: { provider: OPENCODE },
    c: {} as Context,
    gatewayRequestURL: gatewayRequestURL ?? 'http://localhost/v1/responses',
  })}${getEndpoint(fn, gatewayRequestURL)}`;

const headersFor = async (
  fn: endpointStrings,
  headers: Record<string, string> = {}
) => {
  const c = await createContext(headers);
  return await OpencodeAPIConfig.headers({
    c,
    providerOptions: { provider: OPENCODE, apiKey: API_KEY },
    fn,
    transformedRequestBody: {},
    transformedRequestUrl: `${BASE_URL}${getEndpoint(fn)}`,
    gatewayRequestBody: {},
  });
};

describe('opencode provider', () => {
  it('is included in the valid providers list', () => {
    expect(VALID_PROVIDERS).toContain(OPENCODE);
  });

  describe('api config', () => {
    it('uses the OpenCode OpenAI-compatible base URL', () => {
      expect(getFullUrl('chatComplete')).toBe(
        'https://opencode.ai/inference/openai/v1/chat/completions'
      );
    });

    it.each([
      ['chatComplete', '/chat/completions'],
      ['embed', '/embeddings'],
      ['createModelResponse', '/responses'],
      ['createTranscription', '/audio/transcriptions'],
      ['createSpeech', '/audio/speech'],
    ] as const)('builds the %s endpoint', (fn, endpoint) => {
      expect(getEndpoint(fn)).toBe(endpoint);
    });

    it('builds response resource paths from the gateway request URL', () => {
      expect(
        getEndpoint('getModelResponse', 'http://localhost/v1/responses/resp_1')
      ).toBe('/responses/resp_1');
      expect(
        getEndpoint(
          'deleteModelResponse',
          'http://localhost/v1/responses/resp_1'
        )
      ).toBe('/responses/resp_1');
      expect(
        getEndpoint(
          'listResponseInputItems',
          'http://localhost/v1/responses/resp_1/input_items'
        )
      ).toBe('/responses/resp_1/input_items');
    });

    it('sets bearer auth and omits the session header when absent', async () => {
      const headers = await headersFor('chatComplete');
      expect(headers).toEqual({ Authorization: `Bearer ${API_KEY}` });
    });

    it('forwards x-opencode-session when present', async () => {
      const headers = await headersFor('chatComplete', {
        'x-opencode-session': 'ses_abc123',
      });
      expect(headers).toEqual({
        Authorization: `Bearer ${API_KEY}`,
        'x-opencode-session': 'ses_abc123',
      });
    });

    it('uses multipart content type for transcription uploads', async () => {
      const headers = await headersFor('createTranscription');
      expect(headers).toEqual({
        Authorization: `Bearer ${API_KEY}`,
        'Content-Type': 'multipart/form-data',
      });
    });
  });

  describe('request transforms', () => {
    it('maps developer messages to system for chat completions', () => {
      const params: Params = {
        messages: [
          { role: 'developer', content: 'Be concise' },
          { role: 'user', content: 'Hello' },
        ],
      };
      const messagesConfig = OpencodeConfig.chatComplete
        .messages as ParameterConfig;

      expect(
        messagesConfig.transform?.(params, { provider: OPENCODE })
      ).toEqual([
        { role: 'system', content: 'Be concise' },
        { role: 'user', content: 'Hello' },
      ]);
    });

    it('configures embeddings, speech, transcription, and responses', () => {
      expect(Object.keys(OpencodeConfig.chatComplete)).toEqual(
        expect.arrayContaining([
          'model',
          'messages',
          'max_tokens',
          'temperature',
          'stream',
          'tools',
          'response_format',
        ])
      );
      expect(Object.keys(OpencodeConfig.embed)).toEqual(
        expect.arrayContaining([
          'model',
          'input',
          'encoding_format',
          'dimensions',
          'user',
        ])
      );
      expect(OpencodeConfig.createModelResponse).toMatchObject({
        model: { param: 'model', required: true },
        input: { param: 'input', required: true },
        stream: { param: 'stream' },
      });
      expect(OpencodeConfig.createSpeech).toMatchObject({
        model: { param: 'model', required: true },
        input: { param: 'input', required: true },
        voice: { param: 'voice', required: true },
      });
      expect(OpencodeConfig.createTranscription).toEqual({});
    });
  });

  describe('response transforms', () => {
    const responseTransforms = OpencodeConfig.responseTransforms;

    it('adds the provider to chat completion responses', () => {
      const response = {
        id: 'chatcmpl-1',
        object: 'chat.completion',
        created: 1,
        model: 'gpt-5',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'Hello' },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 1,
          completion_tokens: 1,
          total_tokens: 2,
        },
      };

      expect(
        responseTransforms.chatComplete(
          response,
          200,
          new Headers(),
          true,
          '',
          {}
        )
      ).toEqual({ ...response, provider: OPENCODE });
    });

    it('transforms chat completion error responses', () => {
      expect(
        responseTransforms.chatComplete(
          {
            error: {
              message: 'Invalid API key',
              type: 'invalid_request_error',
              param: null,
              code: 'invalid_api_key',
            },
          },
          401,
          new Headers(),
          true,
          '',
          {}
        )
      ).toEqual({
        error: {
          message: 'opencode error: Invalid API key',
          type: 'invalid_request_error',
          param: null,
          code: 'invalid_api_key',
        },
        provider: OPENCODE,
      });
    });

    it('adds the provider to chat completion stream chunks', () => {
      const chunk = {
        id: 'chatcmpl-1',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-5',
        choices: [
          {
            index: 0,
            delta: { content: 'Hello' },
            finish_reason: null,
          },
        ],
      };

      expect(
        OpencodeChatCompleteStreamChunkTransform(
          `data: ${JSON.stringify(chunk)}`
        )
      ).toBe(`data: ${JSON.stringify({ ...chunk, provider: OPENCODE })}\n\n`);
      expect(OpencodeChatCompleteStreamChunkTransform('data: [DONE]')).toBe(
        'data: [DONE]\n\n'
      );
      expect(OpencodeChatCompleteStreamChunkTransform('')).toBe('');
    });

    it('adds the provider to embedding responses', () => {
      const response = {
        object: 'list',
        data: [
          {
            object: 'embedding',
            embedding: [0.1, 0.2],
            index: 0,
          },
        ],
        model: 'text-embedding-3-small',
        usage: { prompt_tokens: 1, total_tokens: 1 },
      };

      expect(responseTransforms.embed(response, 200)).toEqual({
        ...response,
        provider: OPENCODE,
      });
    });

    it('adds the provider to model responses', () => {
      const response = {
        id: 'resp_1',
        object: 'response',
        created_at: 1,
        status: 'completed',
        model: 'gpt-5',
      };

      expect(responseTransforms.createModelResponse(response, 200)).toEqual({
        ...response,
        provider: OPENCODE,
      });
    });

    it('handles transcription successes and errors', () => {
      const successResponse = new Response(JSON.stringify({ text: 'Hello' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
      expect(responseTransforms.createTranscription(successResponse, 200)).toBe(
        successResponse
      );

      expect(
        responseTransforms.createTranscription(
          {
            error: {
              message: 'Audio file is too large',
              type: 'invalid_request_error',
              param: null,
              code: 'file_too_large',
            },
          },
          400
        )
      ).toEqual({
        error: {
          message: 'opencode error: Audio file is too large',
          type: 'invalid_request_error',
          param: null,
          code: 'file_too_large',
        },
        provider: OPENCODE,
      });
    });

    it('transforms speech error responses', () => {
      expect(
        responseTransforms.createSpeech(
          {
            error: {
              message: 'Unsupported voice',
              type: 'invalid_request_error',
              param: 'voice',
              code: null,
            },
          },
          400
        )
      ).toEqual({
        error: {
          message: 'opencode error: Unsupported voice',
          type: 'invalid_request_error',
          param: 'voice',
          code: null,
        },
        provider: OPENCODE,
      });
    });
  });
});
