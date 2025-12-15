import { logger, type IAgentRuntime, type Project, type ProjectAgent, type Plugin } from '@elizaos/core';
import starterPlugin from './plugin.ts';
import openChatPlugin from '../plugin-openchat/dist/index.js';
import { character } from './character.ts';
import { communityManagerAgent } from '../marketplace/agents/community-manager/index.ts';
import { moderatorAgent } from '../marketplace/agents/moderator/index.ts';

const initCharacter = ({ runtime }: { runtime: IAgentRuntime }) => {
  logger.info('Initializing character');
  logger.info({ name: character.name }, 'Name:');
};

export const projectAgent: ProjectAgent = {
  character,
  init: async (runtime: IAgentRuntime) => await initCharacter({ runtime }),
  // plugins: [starterPlugin], <-- Import custom plugins here
  plugins: [starterPlugin, openChatPlugin as Plugin],
};

const agentRegistry: Record<string, ProjectAgent> = {
  default: projectAgent,
  'marketplace/community-manager': communityManagerAgent,
  'marketplace/moderator': moderatorAgent,
};

export const availableOpenChatAgents = Object.freeze({ ...agentRegistry });

const resolveAgents = (): ProjectAgent[] => {
  const raw = process.env.OPENCHAT_AGENT;
  if (!raw?.trim()) {
    return [projectAgent];
  }

  const requestedKeys = raw
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);

  const resolved = requestedKeys
    .map((key) => {
      const agent = agentRegistry[key];
      if (!agent) {
        const availableKeys = Object.keys(agentRegistry).join(', ');
        logger.warn(`Unknown OPENCHAT_AGENT entry "${key}". Available keys: ${availableKeys}`);
      }
      return agent;
    })
    .filter(Boolean) as ProjectAgent[];

  return resolved.length ? resolved : [projectAgent];
};

const project: Project = {
  agents: resolveAgents(),
};

export { character } from './character.ts';

export default project;
