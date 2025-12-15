import type { IAgentRuntime } from '@elizaos/core';

export interface MarketplaceInstallation {
  location: {
    kind: string;
    [key: string]: unknown;
  };
  scope: unknown;
  record: {
    apiGateway: string;
    grantedAutonomousPermissions?: unknown;
  };
}

export interface OpenChatLikeService {
  getInstallations(): Map<string, MarketplaceInstallation>;
  createClientForScope(scope: unknown, apiGateway: string, permissions?: unknown): {
    createTextMessage(content: string): Promise<{ setFinalised(isFinal: boolean): any }>;
    sendMessage(message: any): Promise<void>;
    addReaction?(messageId: bigint, reaction: string, thread?: number): Promise<unknown>;
    chatSummary?(): Promise<any>;
    communitySummary?(identifier: any): Promise<any>;
  };
  createClientForLocation?(
    location: MarketplaceInstallation['location'],
  ): {
    createTextMessage(content: string): Promise<{ setFinalised(isFinal: boolean): any }>;
    sendMessage(message: any): Promise<void>;
    addReaction?(messageId: bigint, reaction: string, thread?: number): Promise<unknown>;
    chatSummary?(): Promise<any>;
    communitySummary?(identifier: any): Promise<any>;
  } | undefined;
}

export function getOpenChatService(runtime: IAgentRuntime): OpenChatLikeService | null {
  return runtime.getService('openchat') as OpenChatLikeService | null;
}

export type InstallationBroadcastBuilder = (params: {
  installation: MarketplaceInstallation;
  runtime: IAgentRuntime;
}) => Promise<string> | string;

/**
 * Broadcast a message (or dynamically generated messages) to every OpenChat installation
 * currently connected to the runtime. Falls back gracefully when the OpenChat plugin
 * is not yet connected or no installations exist.
 */
export async function broadcastToInstallations(
  runtime: IAgentRuntime,
  builder: InstallationBroadcastBuilder | string,
): Promise<void> {
  const service = getOpenChatService(runtime);
  if (!service) {
    runtime.logger?.warn('[Marketplace] OpenChat service is not registered yet; skipping broadcast.');
    return;
  }

  const installations = service.getInstallations();
  if (!installations?.size) {
    runtime.logger?.warn('[Marketplace] No OpenChat installations detected. Invite the bot to a chat first.');
    return;
  }

  for (const installation of installations.values()) {
    const message =
      typeof builder === 'string'
        ? builder
        : await builder({ installation, runtime });

    if (!message || !message.trim()) {
      continue;
    }

    try {
      const client = service.createClientForScope(
        installation.scope,
        installation.record.apiGateway,
        installation.record.grantedAutonomousPermissions,
      );
      const draft = (await client.createTextMessage(message)).setFinalised(true);
      await client.sendMessage(draft);
      runtime.logger?.info('[Marketplace] Broadcast sent to OpenChat installation.');
    } catch (error) {
      runtime.logger?.error({ error }, '[Marketplace] Failed to broadcast to an installation');
    }
  }
}

type InstallationMessageBuilderResult = string | { text: string } | null | undefined;

export type InstallationMessageBuilder = (params: {
  installation: MarketplaceInstallation;
  runtime: IAgentRuntime;
}) => Promise<InstallationMessageBuilderResult> | InstallationMessageBuilderResult;

/**
 * Send a targeted message to a specific installation by its location key.
 * Returns true when a message was sent, false otherwise.
 */
export async function sendMessageToInstallation(
  runtime: IAgentRuntime,
  locationKey: string,
  builder: InstallationMessageBuilder | string,
): Promise<boolean> {
  const service = getOpenChatService(runtime);
  if (!service) {
    runtime.logger?.warn('[Marketplace] OpenChat service is not registered yet; skipping targeted message.');
    return false;
  }

  const installations = service.getInstallations();
  const installation = installations?.get(locationKey);
  if (!installation) {
    runtime.logger?.warn({ locationKey }, '[Marketplace] No installation found for targeted message');
    return false;
  }

  const payload =
    typeof builder === 'string'
      ? builder
      : await builder({ installation, runtime });

  const text = typeof payload === 'string' ? payload : payload?.text;
  if (!text || !text.trim()) {
    return false;
  }

  try {
    const client = service.createClientForScope(
      installation.scope,
      installation.record.apiGateway,
      installation.record.grantedAutonomousPermissions,
    );
    const draft = (await client.createTextMessage(text)).setFinalised(true);
    await client.sendMessage(draft);
    return true;
  } catch (error) {
    runtime.logger?.error({ error }, '[Marketplace] Failed to deliver targeted message');
    return false;
  }
}

