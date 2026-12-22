import { OPENCODE } from '../../globals';
import {
  chatCompleteParams,
  createModelResponseParams,
  createSpeechParams,
  embedParams,
  OpenAICreateModelResponseTransformer,
  OpenAIDeleteModelResponseTransformer,
  OpenAIGetModelResponseTransformer,
  OpenAIListInputItemsResponseTransformer,
  responseTransformers,
} from '../open-ai-base';
import { ProviderConfigs } from '../types';
import OpencodeAPIConfig from './api';
import { OpencodeChatCompleteStreamChunkTransform } from './chatComplete';
import { OpencodeCreateSpeechResponseTransform } from './createSpeech';
import { OpencodeCreateTranscriptionResponseTransform } from './createTranscription';

const OpencodeConfig: ProviderConfigs = {
  api: OpencodeAPIConfig,
  chatComplete: chatCompleteParams([]),
  embed: embedParams([]),
  createTranscription: {},
  createSpeech: createSpeechParams([]),
  createModelResponse: createModelResponseParams([]),
  getModelResponse: {},
  deleteModelResponse: {},
  listResponseInputItems: {},
  responseTransforms: {
    ...responseTransformers(OPENCODE, {
      chatComplete: true,
      embed: true,
    }),
    'stream-chatComplete': OpencodeChatCompleteStreamChunkTransform,
    createSpeech: OpencodeCreateSpeechResponseTransform,
    createTranscription: OpencodeCreateTranscriptionResponseTransform,
    createModelResponse: OpenAICreateModelResponseTransformer(OPENCODE),
    getModelResponse: OpenAIGetModelResponseTransformer(OPENCODE),
    deleteModelResponse: OpenAIDeleteModelResponseTransformer(OPENCODE),
    listResponseInputItems: OpenAIListInputItemsResponseTransformer(OPENCODE),
  },
};

export default OpencodeConfig;
