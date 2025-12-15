import {
  type Action,
  type HandlerCallback,
  type IAgentRuntime,
  ModelType,
  type Memory,
  type Plugin,
  type Provider,
  type ProviderResult,
  Service,
  type State,
  type UUID,
} from '@elizaos/core';
import { broadcastToInstallations, sendMessageToInstallation } from '../../shared/messaging.ts';
import { buildConversationDigest } from '../../shared/context.ts';

const communityPulseProvider: Provider = {
  name: 'COMMUNITY_PULSE',
  description: 'A rolling snapshot of recent OpenChat conversations and energy levels.',
  async get(runtime, message): Promise<ProviderResult> {
    const digest = await buildConversationDigest(runtime, {
      roomId: message.roomId,
      limit: 12,
    });

    return {
      text: `Recent highlights:\n${digest.summary}`,
      values: {
        sampleCount: digest.samples.length,
      },
      data: {
        digest,
      },
    };
  },
};

const communityBroadcastAction: Action = {
  name: 'COMMUNITY_BROADCAST',
  description: 'Creates an upbeat broadcast that recaps discussions and nudges participation.',
  similes: ['COMMUNITY_DIGEST', 'SHARE_HIGHLIGHTS', 'SEND_COMMUNITY_PROMPT'],
  examples: [
    [
      {
        name: '{{member}}',
        content: {
          text: 'We just wrapped a design review. Can you tell the rest of the community what they should look at?',
        },
      },
      {
        name: 'OpenChat Community Manager',
        content: {
          text: 'Absolutely! I will send a highlight reel with a call to action.',
          actions: ['COMMUNITY_BROADCAST'],
        },
      },
    ],
  ],
  validate: async () => true,
  async handler(
    runtime: IAgentRuntime,
    message: Memory,
    state?: State,
    _options?: Record<string, unknown>,
    callback?: HandlerCallback,
  ) {
    const digestText = state?.data?.providers?.COMMUNITY_PULSE?.text ?? 'No digest available.';
    const prompt = `You are the OpenChat Community Manager. Craft a concise (max 3 sentences) update.
Context from digest:\n${digestText}\n\nMember request: ${message.content?.text ?? 'General broadcast request.'}
Tone: warm, energetic, invitational. Always end with a question or CTA.`;

    const completion = await runtime.useModel(ModelType.TEXT_LARGE, { prompt });
    const responseText = completion.trim();

    if (callback) {
      await callback({
        text: responseText,
        action: 'COMMUNITY_BROADCAST',
      });
    }

    return { success: true, text: responseText };
  },
};

const HEARTBEAT_INTERVAL_MS = parseInt(process.env.COMMUNITY_HEARTBEAT_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 4; // 4h
const WELCOME_INTERVAL_MS = parseInt(process.env.COMMUNITY_WELCOME_INTERVAL_MS ?? '', 10) || 1000 * 60 * 90; // 90m

const COMMUNITY_SCAN_INTERVAL_MS = parseInt(process.env.COMMUNITY_AUTONOMY_SCAN_INTERVAL_MS ?? '', 10) || 1000 * 60 * 2; // 2m
const COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS = parseInt(process.env.COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS ?? '', 10) || 1000 * 60 * 5; // 5m
const COMMUNITY_LOW_ACTIVITY_MINUTES = parseInt(process.env.COMMUNITY_LOW_ACTIVITY_MINUTES ?? '', 10) || 45;
const COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS = parseInt(process.env.COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS ?? '', 10) || 1000 * 60 * 60; // 1h
const COMMUNITY_KEYWORD_COOLDOWN_MS = parseInt(process.env.COMMUNITY_KEYWORD_COOLDOWN_MS ?? '', 10) || 1000 * 60 * 5; // 5m
const COMMUNITY_FEEDBACK_INTERVAL_MS = parseInt(process.env.COMMUNITY_FEEDBACK_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 4; // 4h
const COMMUNITY_FEEDBACK_MIN_BATCH = parseInt(process.env.COMMUNITY_FEEDBACK_MIN_BATCH ?? '', 10) || 4;
const COMMUNITY_WEEKLY_INTERVAL_MS = parseInt(process.env.COMMUNITY_WEEKLY_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 24 * 7; // 7d
const COMMUNITY_WEEKLY_CHECK_INTERVAL_MS = parseInt(process.env.COMMUNITY_WEEKLY_CHECK_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60; // 1h
const COMMUNITY_WEEKLY_SAMPLE_DEPTH = parseInt(process.env.COMMUNITY_WEEKLY_SAMPLE_DEPTH ?? '', 10) || 240;
const COMMUNITY_SCAN_BATCH_SIZE = parseInt(process.env.COMMUNITY_SCAN_BATCH_SIZE ?? '', 10) || 150;
const COMMUNITY_PROCESSED_CACHE = parseInt(process.env.COMMUNITY_PROCESSED_CACHE ?? '', 10) || 500;

const BUG_KEYWORDS = [/\bbug(s)?\b/i, /\berror(s)?\b/i, /\bissue(s)?\b/i, /\bcrash(ed|es)?\b/i, /\bbroken\b/i];
const HELP_KEYWORDS = [/\bhelp\b/i, /\bstuck\b/i, /\bwalk me through\b/i, /\bhow (do|can) i\b/i, /\bsupport\b/i];
const CONFLICT_KEYWORDS = [/\bargument\b/i, /\bfight\b/i, /\bheated\b/i, /\bsucks\b/i, /\bangry\b/i];
const PRAISE_KEYWORDS = [/\blove\b/i, /\bappreciate\b/i, /\bthank(s| you)\b/i, /\bawesome\b/i];
const COMPLAINT_KEYWORDS = [...BUG_KEYWORDS, /\bfrustrat(ed|ing)?\b/i, /\bcomplain(ed|ts)?\b/i];
const QUESTION_KEYWORDS = [/\bhow\b/i, /\bwhat\b/i, /\bwhy\b/i, /\bwhere\b/i];

class CommunityHeartbeatService extends Service {
  static override serviceType = 'openchat-community-heartbeat';
  capabilityDescription = 'Publishes check-ins, welcomes, and prompts on a schedule.';

  private heartbeatTimer?: NodeJS.Timeout;
  private welcomeTimer?: NodeJS.Timeout;
  private heartbeatRunning = false;
  private welcomeRunning = false;

  static override async start(runtime: IAgentRuntime): Promise<Service> {
    const service = new CommunityHeartbeatService(runtime);
    await service.initialize();
    return service;
  }

  private async initialize(): Promise<void> {
    await this.publishWelcomeWave();
    await this.publishHeartbeatDigest();

    this.heartbeatTimer = setInterval(() => this.guard('heartbeat', () => this.publishHeartbeatDigest()), HEARTBEAT_INTERVAL_MS);
    this.welcomeTimer = setInterval(() => this.guard('welcome', () => this.publishWelcomeWave()), WELCOME_INTERVAL_MS);

    this.runtime.logger.info('[Marketplace] Community heartbeat service started');
  }

  override async stop(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    if (this.welcomeTimer) {
      clearInterval(this.welcomeTimer);
      this.welcomeTimer = undefined;
    }
  }

  private async guard(kind: 'heartbeat' | 'welcome', fn: () => Promise<void>): Promise<void> {
    if (kind === 'heartbeat') {
      if (this.heartbeatRunning) {
        return;
      }
      this.heartbeatRunning = true;
      await fn().finally(() => {
        this.heartbeatRunning = false;
      });
      return;
    }

    if (this.welcomeRunning) {
      return;
    }
    this.welcomeRunning = true;
    await fn().finally(() => {
      this.welcomeRunning = false;
    });
  }

  private async publishHeartbeatDigest(): Promise<void> {
    const digest = await buildConversationDigest(this.runtime, { limit: 15 });
    const prompt = `You are the OpenChat Community Manager.
Summarize the following activity in 2 sentences and close with a question everyone can answer.
Activity log:\n${digest.summary}`;

    const text = (await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (!text) {
      this.runtime.logger.warn('[Marketplace] Skipping heartbeat broadcast because generated text was empty');
      return;
    }

    await broadcastToInstallations(this.runtime, `🌐 Community Pulse\n${text}`);
  }

  private async publishWelcomeWave(): Promise<void> {
    const prompt = `Write a short (<=2 sentences) welcome for newcomers plus an invitation to share progress.
Tone: celebratory, specific to builders.
Include one emoji.`;

    const text = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt })).trim();
    if (!text) {
      return;
    }
    await broadcastToInstallations(this.runtime, `👋 Welcome Wave\n${text}`);
  }
}

interface ObservedMessage {
  id: string;
  text: string;
  locationKey: string;
  sender: string;
  createdAt: number;
  roomId?: UUID;
  apiGateway?: string;
}

type FeedbackKind = 'complaint' | 'love' | 'question';

interface FeedbackItem {
  text: string;
  sender?: string;
  kind: FeedbackKind;
  locationKey: string;
  createdAt: number;
}

class CommunityAutonomyService extends Service {
  static override serviceType = 'openchat-community-autonomy';
  capabilityDescription = 'Scans rooms for welcomes, keyword monitoring, and weekly summaries.';

  private scanTimer?: NodeJS.Timeout;
  private activityTimer?: NodeJS.Timeout;
  private weeklyTimer?: NodeJS.Timeout;

  private scanRunning = false;
  private activityRunning = false;
  private weeklyRunning = false;

  private processedIds = new Set<string>();
  private processedQueue: string[] = [];
  private keywordHandledIds = new Set<string>();
  private keywordQueue: string[] = [];
  private keywordCooldownByLocation = new Map<string, number>();
  private welcomedUsers = new Map<string, Set<string>>();
  private lowActivityNudges = new Map<string, number>();
  private latestMessagePerLocation = new Map<string, { createdAt: number; roomId?: UUID }>();
  private feedbackBuffer: FeedbackItem[] = [];
  private lastFeedbackSummaryAt = 0;
  private lastWeeklySummaryAt = 0;
  private bootstrapped = false;

  static override async start(runtime: IAgentRuntime): Promise<Service> {
    const service = new CommunityAutonomyService(runtime);
    await service.initialize();
    return service;
  }

  private async initialize(): Promise<void> {
    this.lastWeeklySummaryAt = Date.now();
    await this.runMessageSweep(true);
    this.bootstrapped = true;
    await this.runLowActivitySweep();

    this.scanTimer = setInterval(() => {
      if (this.scanRunning) {
        return;
      }
      this.scanRunning = true;
      void this.runMessageSweep().finally(() => {
        this.scanRunning = false;
      });
    }, COMMUNITY_SCAN_INTERVAL_MS);

    this.activityTimer = setInterval(() => {
      if (this.activityRunning) {
        return;
      }
      this.activityRunning = true;
      void this.runLowActivitySweep().finally(() => {
        this.activityRunning = false;
      });
    }, COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS);

    this.weeklyTimer = setInterval(() => {
      if (this.weeklyRunning) {
        return;
      }
      this.weeklyRunning = true;
      void this.publishWeeklySummaryIfNeeded().finally(() => {
        this.weeklyRunning = false;
      });
    }, COMMUNITY_WEEKLY_CHECK_INTERVAL_MS);

    this.runtime.logger.info('[Marketplace] Community autonomy radar started');
  }

  override async stop(): Promise<void> {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = undefined;
    }
    if (this.activityTimer) {
      clearInterval(this.activityTimer);
      this.activityTimer = undefined;
    }
    if (this.weeklyTimer) {
      clearInterval(this.weeklyTimer);
      this.weeklyTimer = undefined;
    }
  }

  private pushCache(id: string, cache: Set<string>, queue: string[]): void {
    cache.add(id);
    queue.push(id);
    while (queue.length > COMMUNITY_PROCESSED_CACHE) {
      const oldest = queue.shift();
      if (oldest) {
        cache.delete(oldest);
      }
    }
  }

  private isOpenChatMemory(memory: Memory): memory is Memory & { metadata: { openchat?: any } } {
    return Boolean((memory.metadata as any)?.openchat?.locationKey);
  }

  private extractMessage(memory: Memory): ObservedMessage | null {
    if (!this.isOpenChatMemory(memory)) {
      return null;
    }
    const text = typeof memory.content?.text === 'string' ? memory.content.text.trim() : '';
    if (!text) {
      return null;
    }
    const locationKey = (memory.metadata as any).openchat.locationKey as string;
    const sender = (memory.metadata as any).openchat.sender as string | undefined;
    const apiGateway = (memory.metadata as any).openchat.apiGateway as string | undefined;
    if (!locationKey || !sender) {
      return null;
    }
    return {
      id: String(memory.id ?? `${locationKey}-${memory.createdAt}`),
      text,
      locationKey,
      sender,
      createdAt: memory.createdAt ?? Date.now(),
      roomId: memory.roomId,
      apiGateway,
    };
  }

  private async runMessageSweep(bootstrap = false): Promise<void> {
    const memories =
      (await this.runtime.getMemories({
        tableName: 'messages',
        count: COMMUNITY_SCAN_BATCH_SIZE,
      })) ?? [];
    if (!memories.length) {
      return;
    }

    const ordered = [...memories].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    for (const memory of ordered) {
      const message = this.extractMessage(memory);
      if (!message) {
        continue;
      }
      if (this.processedIds.has(message.id)) {
        continue;
      }
      this.pushCache(message.id, this.processedIds, this.processedQueue);
      this.latestMessagePerLocation.set(message.locationKey, {
        createdAt: message.createdAt,
        roomId: message.roomId,
      });
      if (bootstrap) {
        const normalizedSender = message.sender.toLowerCase();
        let welcomed = this.welcomedUsers.get(message.locationKey);
        if (!welcomed) {
          welcomed = new Set();
          this.welcomedUsers.set(message.locationKey, welcomed);
        }
        welcomed.add(normalizedSender);
        continue;
      }
      await this.maybeWelcomeMember(message);
      await this.maybeHandleKeywords(message);
      this.collectFeedback(message);
    }

    if (!bootstrap) {
      await this.maybePublishFeedbackSummary();
    }
  }

  private async maybeWelcomeMember(message: ObservedMessage): Promise<void> {
    const normalizedSender = message.sender.toLowerCase();
    let welcomed = this.welcomedUsers.get(message.locationKey);
    if (!welcomed) {
      welcomed = new Set();
      this.welcomedUsers.set(message.locationKey, welcomed);
    }
    if (welcomed.has(normalizedSender)) {
      return;
    }
    welcomed.add(normalizedSender);

    const nativeWelcomeEnabled = this.runtime.getSetting('OPENCHAT_WELCOME_NEW_MEMBERS') === 'true';
    if (nativeWelcomeEnabled) {
      return;
    }

    const profile = await this.resolveMemberProfile(message);
    const member = this.formatMemberDescriptor(profile, message.sender);

    const prompt = `You are the OpenChat Community Manager. ${member.descriptor} just shared their first note in this room: "${message.text}".
Write a 2-sentence human welcome that references their note and invites them to share progress. End with an open question.`;
    const welcome = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt })).trim();
    if (!welcome) {
      return;
    }
    const withMention = welcome.includes(member.mention)
      ? welcome
      : `${member.mention} ${welcome}`.trim();
    await sendMessageToInstallation(this.runtime, message.locationKey, withMention);
  }

  private async resolveMemberProfile(
    message: ObservedMessage,
  ): Promise<{ username?: string; displayName?: string } | null> {
    const openchatService = this.runtime.getService('openchat') as
      | {
          resolveUserProfile?: (userId: string, apiGateway?: string) => Promise<{ username?: string; displayName?: string } | null>;
        }
      | null;
    if (!openchatService?.resolveUserProfile) {
      return null;
    }
    try {
      return await openchatService.resolveUserProfile(message.sender, message.apiGateway);
    } catch (error: any) {
      this.runtime.logger?.debug?.(
        '[Marketplace] Failed to resolve OpenChat profile',
        error?.message || error,
      );
      return null;
    }
  }

  private formatMemberDescriptor(
    profile: { username?: string; displayName?: string } | null,
    fallback: string,
  ): { descriptor: string; shortLabel: string; mention: string } {
    const username = profile?.username?.trim();
    const displayName = profile?.displayName?.trim();
    const mention = `@UserId(${fallback})`;
    const handle = username ? `@${username}` : null;
    if (displayName && handle) {
      return { descriptor: `${displayName} (${handle})`, shortLabel: displayName, mention };
    }
    if (displayName) {
      return { descriptor: displayName, shortLabel: displayName, mention };
    }
    if (handle) {
      return { descriptor: handle, shortLabel: handle, mention };
    }
    const shortened = fallback.length <= 11 ? fallback : `${fallback.slice(0, 5)}...${fallback.slice(-4)}`;
    return { descriptor: shortened, shortLabel: shortened, mention };
  }

  private matchesAny(text: string, patterns: RegExp[]): boolean {
    return patterns.some((pattern) => pattern.test(text));
  }

  private async maybeHandleKeywords(message: ObservedMessage): Promise<void> {
    if (this.keywordHandledIds.has(message.id)) {
      return;
    }

    const lower = message.text.toLowerCase();
    let prompt: string | null = null;
    if (this.matchesAny(lower, BUG_KEYWORDS)) {
      prompt = `User ${message.sender} just reported a potential bug: "${message.text}".
Respond like a human community manager—acknowledge the issue, ask one clarifying question, and explain the next step or where you will log it.`;
    } else if (this.matchesAny(lower, HELP_KEYWORDS)) {
      prompt = `User ${message.sender} asked for help: "${message.text}".
Reply with a concise, human walkthrough plus one resource link suggestion if relevant. Encourage them to share if they get unstuck.`;
    } else if (this.matchesAny(lower, CONFLICT_KEYWORDS)) {
      prompt = `This message hints at tension: "${message.text}".
Write a calm, empathetic de-escalation that acknowledges feelings and reminds everyone of shared goals.`;
    }

    if (!prompt) {
      return;
    }

    const now = Date.now();
    const lastResponse = this.keywordCooldownByLocation.get(message.locationKey) ?? 0;
    if (now - lastResponse < COMMUNITY_KEYWORD_COOLDOWN_MS) {
      return;
    }

    const response = (await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (!response) {
      return;
    }

    const delivered = await sendMessageToInstallation(this.runtime, message.locationKey, response);
    if (delivered) {
      this.pushCache(message.id, this.keywordHandledIds, this.keywordQueue);
      this.keywordCooldownByLocation.set(message.locationKey, now);
    }
  }

  private collectFeedback(message: ObservedMessage): void {
    const lower = message.text.toLowerCase();
    let kind: FeedbackKind | null = null;
    if (this.matchesAny(lower, COMPLAINT_KEYWORDS)) {
      kind = 'complaint';
    } else if (this.matchesAny(lower, PRAISE_KEYWORDS)) {
      kind = 'love';
    } else if (this.matchesAny(lower, QUESTION_KEYWORDS)) {
      kind = 'question';
    }

    if (!kind) {
      return;
    }

    this.feedbackBuffer.push({
      text: message.text,
      sender: message.sender,
      kind,
      locationKey: message.locationKey,
      createdAt: message.createdAt,
    });

    if (this.feedbackBuffer.length > COMMUNITY_PROCESSED_CACHE) {
      this.feedbackBuffer.shift();
    }
  }

  private async maybePublishFeedbackSummary(force = false): Promise<void> {
    if (!this.feedbackBuffer.length) {
      return;
    }

    const now = Date.now();
    const shouldSummarize =
      force ||
      this.feedbackBuffer.length >= COMMUNITY_FEEDBACK_MIN_BATCH ||
      now - this.lastFeedbackSummaryAt >= COMMUNITY_FEEDBACK_INTERVAL_MS;

    if (!shouldSummarize || now - this.lastFeedbackSummaryAt < COMMUNITY_FEEDBACK_INTERVAL_MS / 2) {
      return;
    }

    const context = this.feedbackBuffer
      .map((item) => `${item.kind.toUpperCase()} • ${item.sender ?? 'member'}: ${item.text}`)
      .join('\n');

    const prompt = `Summarize the following community feedback.
Return sections titled: Highlights, Complaints, Action Items. Keep it under 6 sentences.
Feedback:
${context}`;

    const summary = (await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (!summary) {
      return;
    }

    await broadcastToInstallations(this.runtime, `📝 Feedback Radar\n${summary}`);
    this.feedbackBuffer = [];
    this.lastFeedbackSummaryAt = now;
  }

  private async runLowActivitySweep(): Promise<void> {
    const now = Date.now();
    const service = this.runtime.getService('openchat') as { getInstallations: () => Map<string, unknown> } | null;
    if (!service) {
      return;
    }
    const installations = service.getInstallations();
    for (const locationKey of installations.keys()) {
      const lastMessage = this.latestMessagePerLocation.get(locationKey);
      if (!lastMessage) {
        continue;
      }
      const idleMs = now - lastMessage.createdAt;
      if (idleMs < COMMUNITY_LOW_ACTIVITY_MINUTES * 60 * 1000) {
        continue;
      }
      const lastNudge = this.lowActivityNudges.get(locationKey) ?? 0;
      if (now - lastNudge < COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS) {
        continue;
      }

      const digest = await this.buildRoomDigest(lastMessage.roomId);
      const prompt = `A chat has been quiet for ${(idleMs / 60000).toFixed(0)} minutes. Recent context:
${digest}
Write a short, energetic prompt to restart discussion. Mention one idea newcomers can answer.`;

      const text = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt })).trim();
      if (!text) {
        continue;
      }

      const delivered = await sendMessageToInstallation(this.runtime, locationKey, text);
      if (delivered) {
        this.lowActivityNudges.set(locationKey, now);
      }
    }
  }

  private async buildRoomDigest(roomId?: UUID): Promise<string> {
    if (!roomId) {
      return 'No recent context available.';
    }
    const memories =
      (await this.runtime.getMemories({
        tableName: 'messages',
        roomId,
        count: 8,
      })) ?? [];
    if (!memories.length) {
      return 'Room has been quiet.';
    }
    return memories
      .map((memory) => {
        const sender = (memory.metadata as any)?.openchat?.sender ?? 'member';
        const text = typeof memory.content?.text === 'string' ? memory.content.text.trim() : '';
        return `${sender}: ${text}`;
      })
      .filter(Boolean)
      .join('\n');
  }

  private analyzeWeeklyStats(memories: Memory[]): { totalMessages: number; uniqueSenders: number; rooms: number; bugFlags: number; loveFlags: number; helpFlags: number } {
    const senders = new Set<string>();
    const rooms = new Set<string>();
    let bugFlags = 0;
    let loveFlags = 0;
    let helpFlags = 0;

    for (const memory of memories) {
      if (!this.isOpenChatMemory(memory)) {
        continue;
      }
      const sender = (memory.metadata as any).openchat?.sender;
      const locationKey = (memory.metadata as any).openchat?.locationKey;
      if (sender) {
        senders.add(sender);
      }
      if (locationKey) {
        rooms.add(locationKey);
      }
      const text = typeof memory.content?.text === 'string' ? memory.content.text : '';
      const lower = text.toLowerCase();
      if (this.matchesAny(lower, BUG_KEYWORDS)) {
        bugFlags += 1;
      }
      if (this.matchesAny(lower, PRAISE_KEYWORDS)) {
        loveFlags += 1;
      }
      if (this.matchesAny(lower, HELP_KEYWORDS)) {
        helpFlags += 1;
      }
    }

    return {
      totalMessages: memories.length,
      uniqueSenders: senders.size,
      rooms: rooms.size,
      bugFlags,
      loveFlags,
      helpFlags,
    };
  }

  private buildWeeklyTranscript(memories: Memory[]): string {
    return memories
      .slice(0, 80)
      .map((memory) => {
        const sender = (memory.metadata as any)?.openchat?.sender ?? 'member';
        const text = typeof memory.content?.text === 'string' ? memory.content.text.trim() : '';
        return `${sender}: ${text}`;
      })
      .filter(Boolean)
      .join('\n');
  }

  private async publishWeeklySummaryIfNeeded(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.lastWeeklySummaryAt < COMMUNITY_WEEKLY_INTERVAL_MS) {
      return;
    }

    const memories =
      (await this.runtime.getMemories({
        tableName: 'messages',
        count: COMMUNITY_WEEKLY_SAMPLE_DEPTH,
      })) ?? [];
    if (!memories.length) {
      return;
    }

    const stats = this.analyzeWeeklyStats(memories);
    const transcript = this.buildWeeklyTranscript(memories);
    const prompt = `Create a weekly community summary.
Metrics: ${JSON.stringify(stats)}
Transcript sample:
${transcript}
Respond with sections: What Happened, Complaints, What People Loved, Growth & Engagement.`;

    const summary = (await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (!summary) {
      return;
    }

    await broadcastToInstallations(this.runtime, `📈 Weekly Pulse\n${summary}`);
    this.lastWeeklySummaryAt = now;
  }
}

export const communityManagerPlugin: Plugin = {
  name: 'openchat-community-manager',
  description: 'Autonomous OpenChat community steward with digests, welcomes, and prompts.',
  providers: [communityPulseProvider],
  actions: [communityBroadcastAction],
  services: [CommunityHeartbeatService, CommunityAutonomyService],
};

export default communityManagerPlugin;
