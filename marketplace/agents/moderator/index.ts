import { logger, type IAgentRuntime, type Plugin, type ProjectAgent } from '@elizaos/core';
import starterPlugin from '../../../src/plugin.ts';
import openChatPlugin from '../../../plugin-openchat/dist/index.js';
import { moderatorCharacter } from './character.ts';
import { moderatorPlugin } from './plugin.ts';

const initModerator = async (runtime: IAgentRuntime) => {
  logger.info('[Marketplace] Moderator runtime initialized');
  runtime.logger?.info('OpenChat Moderator standing by to keep channels safe.');
};

export const moderatorAgent: ProjectAgent = {
  character: moderatorCharacter,
  plugins: [starterPlugin, openChatPlugin as Plugin, moderatorPlugin],
  init: initModerator,
};

export default moderatorAgent;
