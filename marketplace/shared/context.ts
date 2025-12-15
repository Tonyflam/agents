import type { IAgentRuntime, Memory, UUID } from '@elizaos/core';

export interface DigestOptions {
  limit?: number;
  roomId?: UUID;
}

/**
 * Fetch a lightweight digest of recent messages so LLM prompts can stay focused.
 */
export async function buildConversationDigest(
  runtime: IAgentRuntime,
  options: DigestOptions = {},
): Promise<{ summary: string; samples: Memory[] }> {
  const limit = options.limit ?? 10;
  try {
    const recentMessages =
      (await runtime.getMemories({
        tableName: 'messages',
        roomId: options.roomId,
        count: limit,
      })) ?? [];

    const summary = recentMessages
      .map((memory) => sanitizeText(memory.content?.text))
      .filter(Boolean)
      .map((text, index) => `${index + 1}. ${text}`)
      .join('\n');

    return {
      summary: summary || 'No recent community messages available.',
      samples: recentMessages,
    };
  } catch (error) {
    runtime.logger?.warn({ error }, '[Marketplace] Failed to build conversation digest');
    return { summary: 'Unable to read recent activity. Will fallback to generic messaging.', samples: [] };
  }
}

function sanitizeText(text?: string | null): string {
  return text?.trim().replace(/\s+/g, ' ') ?? '';
}
