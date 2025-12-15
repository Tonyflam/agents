import { logger, type IAgentRuntime, type Plugin, type ProjectAgent } from '@elizaos/core';
import starterPlugin from '../../../src/plugin.ts';
import openChatPlugin from '../../../plugin-openchat/dist/index.js';
import { communityManagerCharacter } from './character.ts';
import { communityManagerPlugin } from './plugin.ts';

const initCommunityManager = async (runtime: IAgentRuntime) => {
  logger.info('[Marketplace] Community manager runtime online');
  runtime.logger?.info('OpenChat Community Manager ready to steward your rooms.');
};

export const communityManagerAgent: ProjectAgent = {
  character: communityManagerCharacter,
  plugins: [starterPlugin, openChatPlugin as Plugin, communityManagerPlugin],
  init: initCommunityManager,
};

export default communityManagerAgent;
