import type { Project } from '@elizaos/core';
import { communityManagerAgent } from './agents/community-manager/index.ts';
import { moderatorAgent } from './agents/moderator/index.ts';

export const marketplaceProject: Project = {
  agents: [communityManagerAgent, moderatorAgent],
};

export default marketplaceProject;
