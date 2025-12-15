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
import { buildConversationDigest } from '../../shared/context.ts';
import { broadcastToInstallations, getOpenChatService, sendMessageToInstallation } from '../../shared/messaging.ts';

const moderationQueueProvider: Provider = {
  name: 'MODERATION_QUEUE',
  description: 'Summaries of potentially risky or notable conversations awaiting review.',
  async get(runtime, message): Promise<ProviderResult> {
    const digest = await buildConversationDigest(runtime, {
      roomId: message.roomId,
      limit: 10,
    });

    return {
      text: `Items to review:\n${digest.summary}`,
      data: {
        digest,
      },
    };
  },
};

const moderationDecisionAction: Action = {
  name: 'MODERATION_DECISION',
  description: 'Produces a structured moderation ruling referencing guidelines and next steps.',
  similes: ['ISSUE_MODERATION_DECISION', 'CREATE_MODERATION_REPORT'],
  examples: [
    [
      {
        name: '{{reporter}}',
        content: {
          text: 'Member repeatedly pinged everyone with a referral link.',
        },
      },
      {
        name: 'OpenChat Moderator',
        content: {
          text: 'Decision: remove the link, issue a warning citing anti-spam rule 2.3.',
          actions: ['MODERATION_DECISION'],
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
    const queueText = state?.data?.providers?.MODERATION_QUEUE?.text ?? 'No queue context provided.';
    const prompt = `You are the OpenChat Moderator. Issue a concise moderation ruling.
Guidance queue:\n${queueText}\n\nIncident to resolve: ${message.content?.text ?? 'No incident text.'}
Respond with:
1. Summary (1 sentence)
2. Policy reference (if known)
3. Recommended action (delete/warn/escalate/celebrate)
4. Follow-up instructions.`;

    const text = (await runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (callback) {
      await callback({ text, action: 'MODERATION_DECISION' });
    }
    return { success: true, text };
  },
};

const AUDIT_INTERVAL_MS = parseInt(process.env.MODERATION_AUDIT_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 2; // 2h
const TIP_INTERVAL_MS = parseInt(process.env.MODERATION_TIP_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 6; // 6h
const MODERATION_SCAN_INTERVAL_MS = parseInt(process.env.MODERATION_SCAN_INTERVAL_MS ?? '', 10) || 1000 * 60; // 1m
const MODERATION_SCAN_BATCH_SIZE = parseInt(process.env.MODERATION_SCAN_BATCH_SIZE ?? '', 10) || 80;
const MODERATION_SCAN_CACHE = parseInt(process.env.MODERATION_SCAN_CACHE ?? '', 10) || 500;
const MODERATION_RULE_CACHE_TTL_MS = parseInt(process.env.MODERATION_RULE_CACHE_TTL_MS ?? '', 10) || 1000 * 60 * 30; // 30m
const MODERATION_USER_COOLDOWN_MS = parseInt(process.env.MODERATION_USER_COOLDOWN_MS ?? '', 10) || 1000 * 60 * 10; // 10m
const MODERATION_OFFENDER_DIGEST_INTERVAL_MS = parseInt(process.env.MODERATION_OFFENDER_DIGEST_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 6; // 6h
const MODERATION_OFFENSE_DECAY_MS = parseInt(process.env.MODERATION_OFFENSE_DECAY_MS ?? '', 10) || 1000 * 60 * 60 * 24; // 24h
const MODERATION_REACTION_EMOJI = process.env.MODERATION_REACTION_EMOJI ?? '⚠️';

class ModerationWatchtowerService extends Service {
  static override serviceType = 'openchat-moderation-watchtower';
  capabilityDescription = 'Runs automated sweeps and broadcasts policy tips.';

  private auditTimer?: NodeJS.Timeout;
  private reminderTimer?: NodeJS.Timeout;
  private auditRunning = false;
  private reminderRunning = false;

  static override async start(runtime: IAgentRuntime): Promise<Service> {
    const service = new ModerationWatchtowerService(runtime);
    await service.initialize();
    return service;
  }

  private async initialize(): Promise<void> {
    await this.publishGuidelineReminder();
    this.auditTimer = setInterval(() => this.guard('audit', () => this.publishAuditSummary()), AUDIT_INTERVAL_MS);
    this.reminderTimer = setInterval(() => this.guard('reminder', () => this.publishGuidelineReminder()), TIP_INTERVAL_MS);
    this.runtime.logger.info('[Marketplace] Moderation watchtower service started');
  }

  override async stop(): Promise<void> {
    if (this.auditTimer) {
      clearInterval(this.auditTimer);
      this.auditTimer = undefined;
    }
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = undefined;
    }
  }

  private async guard(kind: 'audit' | 'reminder', fn: () => Promise<void>): Promise<void> {
    if (kind === 'audit') {
      if (this.auditRunning) {
        return;
      }
      this.auditRunning = true;
      await fn().finally(() => {
        this.auditRunning = false;
      });
      return;
    }

    if (this.reminderRunning) {
      return;
    }
    this.reminderRunning = true;
    await fn().finally(() => {
      this.reminderRunning = false;
    });
  }

  private async publishAuditSummary(): Promise<void> {
    const digest = await buildConversationDigest(this.runtime, { limit: 12 });
    const prompt = `You are the enforcement lead. Review the transcript below and produce a short audit report.
Include:
- Observation (<=1 sentence)
- 2 action bullets prefixed with ✅ or ⚠️ (ex: ⚠️ Remove link, warn @user)
Transcript:\n${digest.summary}`;

    const text = (await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt })).trim();
    if (!text) {
      return;
    }

    await broadcastToInstallations(this.runtime, `⚠️ Moderation Sweep\n${text}`);
  }

  private async publishGuidelineReminder(): Promise<void> {
    const prompt = `Draft a quick OpenChat policy reminder (<=3 sentences).
Pick one of: anti-spam, respectful disagreements, attribution, or security.
Tone: firm but encouraging.`;

    const text = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt })).trim();
    if (!text) {
      return;
    }
    await broadcastToInstallations(this.runtime, `✅ Guideline Reminder\n${text}`);
  }
}

interface ObservedModerationMessage {
  id: string;
  text: string;
  sender: string;
  locationKey: string;
  messageId?: string;
  threadId?: number;
  roomId?: UUID;
  createdAt: number;
}

type ModerationSeverity = 'low' | 'medium' | 'high';
type ModerationAction = 'react' | 'warn' | 'escalate';

interface ModerationDecision {
  violation: boolean;
  categories: string[];
  summary: string;
  severity: ModerationSeverity;
  action: ModerationAction;
  referenceRule?: string;
  guidance?: string;
}

interface RuleCacheEntry {
  rules: string[];
  fetchedAt: number;
}

interface OffenderRecord {
  count: number;
  lastReason: string;
  lastSeen: number;
}

const DEFAULT_RULES = 'Default to OpenChat’s global code of conduct: respect others, avoid harassment, hate, spam, or sharing private material.';

function sanitizeText(text?: string | null): string {
  return text?.replace(/\u0000/g, '').trim() ?? '';
}

function extractJsonBlock(text: string): string {
  const match = text.match(/\{[\s\S]*\}/);
  return match ? match[0] : text;
}

class ModerationSentinelService extends Service {
  static override serviceType = 'openchat-moderation-sentinel';
  capabilityDescription = 'Scans chats for violations, reacts, and keeps a local offender ledger.';

  private scanTimer?: NodeJS.Timeout;
  private digestTimer?: NodeJS.Timeout;
  private scanRunning = false;
  private digestRunning = false;
  private processed = new Set<string>();
  private processedQueue: string[] = [];
  private ruleCache = new Map<string, RuleCacheEntry>();
  private offenderStats = new Map<string, OffenderRecord>();
  private userCooldown = new Map<string, number>();
  private lastDigestAt = 0;

  static override async start(runtime: IAgentRuntime): Promise<Service> {
    const service = new ModerationSentinelService(runtime);
    await service.initialize();
    return service;
  }

  private async initialize(): Promise<void> {
    await this.runScan(true);
    this.scanTimer = setInterval(() => {
      if (this.scanRunning) {
        return;
      }
      this.scanRunning = true;
      void this.runScan().finally(() => {
        this.scanRunning = false;
      });
    }, MODERATION_SCAN_INTERVAL_MS);

    this.digestTimer = setInterval(() => {
      if (this.digestRunning) {
        return;
      }
      this.digestRunning = true;
      void this.publishOffenderDigest().finally(() => {
        this.digestRunning = false;
      });
    }, MODERATION_OFFENDER_DIGEST_INTERVAL_MS);

    this.runtime.logger.info('[Marketplace] Moderation sentinel online');
  }

  override async stop(): Promise<void> {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = undefined;
    }
    if (this.digestTimer) {
      clearInterval(this.digestTimer);
      this.digestTimer = undefined;
    }
  }

  private async runScan(bootstrap = false): Promise<void> {
    const memories =
      (await this.runtime.getMemories({
        tableName: 'messages',
        count: MODERATION_SCAN_BATCH_SIZE,
      })) ?? [];
    if (!memories.length) {
      return;
    }

    const ordered = [...memories].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    for (const memory of ordered) {
      const message = this.extractOpenChatMessage(memory);
      if (!message) {
        continue;
      }
      if (this.processed.has(message.id)) {
        continue;
      }
      this.pushProcessed(message.id);
      if (bootstrap) {
        continue;
      }
      await this.evaluateMessage(message);
    }
  }

  private extractOpenChatMessage(memory: Memory): ObservedModerationMessage | null {
    const meta = (memory.metadata as any)?.openchat;
    if (!meta?.locationKey) {
      return null;
    }
    const text = sanitizeText(memory.content?.text);
    if (!text) {
      return null;
    }
    const id = String(memory.id ?? `${meta.locationKey}-${memory.createdAt ?? Date.now()}`);
    const sender = meta.sender ?? memory.entityId ?? 'unknown';
    return {
      id,
      text,
      sender,
      locationKey: meta.locationKey,
      messageId: meta.messageId,
      threadId: meta.threadId,
      roomId: memory.roomId as UUID,
      createdAt: memory.createdAt ?? Date.now(),
    };
  }

  private pushProcessed(id: string): void {
    this.processed.add(id);
    this.processedQueue.push(id);
    while (this.processedQueue.length > MODERATION_SCAN_CACHE) {
      const oldest = this.processedQueue.shift();
      if (oldest) {
        this.processed.delete(oldest);
      }
    }
  }

  private async evaluateMessage(message: ObservedModerationMessage): Promise<void> {
    const cooldownKey = `${message.locationKey}:${message.sender}`;
    const lastHandled = this.userCooldown.get(cooldownKey) ?? 0;
    if (Date.now() - lastHandled < MODERATION_USER_COOLDOWN_MS) {
      return;
    }

    const rules = await this.getRulesForLocation(message.locationKey);
    const decision = await this.getModerationDecision(message, rules);
    if (!decision || !decision.violation) {
      return;
    }

    await this.applyModerationDecision(message, decision);
    this.userCooldown.set(cooldownKey, Date.now());
    this.recordOffense(message.locationKey, message.sender, decision.summary);
  }

  private async getRulesForLocation(locationKey: string): Promise<string[]> {
    const cached = this.ruleCache.get(locationKey);
    if (cached && Date.now() - cached.fetchedAt < MODERATION_RULE_CACHE_TTL_MS) {
      return cached.rules;
    }

    const service = getOpenChatService(this.runtime);
    if (!service) {
      return [];
    }

    const installation = service.getInstallations().get(locationKey);
    if (!installation) {
      return [];
    }

    const client =
      service.createClientForLocation?.(installation.location) ??
      service.createClientForScope(
        installation.scope,
        installation.record.apiGateway,
        installation.record.grantedAutonomousPermissions,
      );
    if (!client) {
      return [];
    }

    const rules: string[] = [];
    try {
      const chatSummary = await client.chatSummary?.();
      if (chatSummary?.rules?.enabled && chatSummary.rules.text) {
        rules.push(chatSummary.rules.text as string);
      }
    } catch (error) {
      this.runtime.logger?.debug?.('[Marketplace] Failed to fetch chat rules', error);
    }

    this.ruleCache.set(locationKey, { rules, fetchedAt: Date.now() });
    return rules;
  }

  private async getModerationDecision(
    message: ObservedModerationMessage,
    rules: string[],
  ): Promise<ModerationDecision | null> {
    const ruleText = rules.length ? rules.join('\n\n') : DEFAULT_RULES;
    const prompt = `You are an OpenChat moderation assistant.
Rules:\n${ruleText}
Message (user ${message.sender}):\n"""${message.text}"""

Decide if the message violates the rules.
Respond with valid JSON only:
{
  "violation": true | false,
  "categories": ["short labels"],
  "summary": "<=20 words describing the issue",
  "severity": "low" | "medium" | "high",
  "action": "react" | "warn" | "escalate",
  "referenceRule": "rule number or title if relevant",
  "guidance": "short remediation suggestion"
}`;

    try {
      const completion = await this.runtime.useModel(ModelType.TEXT_LARGE, { prompt });
      const jsonText = extractJsonBlock(completion.trim());
      const decision = JSON.parse(jsonText) as ModerationDecision;
      if (typeof decision.violation !== 'boolean') {
        return null;
      }
      if (!decision.violation) {
        return { ...decision, violation: false };
      }
      decision.categories = Array.isArray(decision.categories) ? decision.categories : [];
      decision.summary = decision.summary?.trim() || 'Potential policy violation detected.';
      decision.severity = ['low', 'medium', 'high'].includes(decision.severity)
        ? decision.severity
        : 'low';
      decision.action = ['react', 'warn', 'escalate'].includes(decision.action)
        ? decision.action
        : 'warn';
      return decision;
    } catch (error) {
      this.runtime.logger?.warn?.('[Marketplace] Moderation decision parse failed', error);
      return null;
    }
  }

  private async applyModerationDecision(
    message: ObservedModerationMessage,
    decision: ModerationDecision,
  ): Promise<void> {
    if (decision.action === 'react' && message.messageId) {
      await this.reactToMessage(message, decision);
    }

    const mention = `@UserId(${message.sender})`;
    const severityLabel = decision.severity === 'high' ? '🚨' : decision.severity === 'medium' ? '⚠️' : MODERATION_REACTION_EMOJI;
    const categories = decision.categories.length ? `Categories: ${decision.categories.join(', ')}` : '';
    const reference = decision.referenceRule ? `Rule: ${decision.referenceRule}` : '';

    const followUpPrompt = `Craft a ${decision.severity} severity moderation reminder for OpenChat.
Context: ${decision.summary}
Guidance: ${decision.guidance ?? ''}
Rules: ${decision.referenceRule ?? 'general conduct'}
Tone: firm, calming, <=2 sentences.`;

    let moderatorMessage = '';
    try {
      moderatorMessage = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt: followUpPrompt })).trim();
    } catch (error) {
      this.runtime.logger?.debug?.('[Marketplace] Failed to craft moderator reminder', error);
    }

    if (!moderatorMessage) {
      moderatorMessage = `${decision.summary} Please keep our guidelines in mind.`;
    }

    const payload = `${severityLabel} ${mention} ${moderatorMessage}
${[reference, categories].filter(Boolean).join(' • ')}`.trim();
    await sendMessageToInstallation(this.runtime, message.locationKey, payload);
  }

  private async reactToMessage(message: ObservedModerationMessage, decision: ModerationDecision): Promise<void> {
    const service = getOpenChatService(this.runtime);
    if (!service || !message.messageId) {
      return;
    }
    const installation = service.getInstallations().get(message.locationKey);
    if (!installation) {
      return;
    }
    const client =
      service.createClientForLocation?.(installation.location) ??
      service.createClientForScope(
        installation.scope,
        installation.record.apiGateway,
        installation.record.grantedAutonomousPermissions,
      );
    try {
      await client?.addReaction?.(BigInt(message.messageId), decision.severity === 'high' ? '🚨' : MODERATION_REACTION_EMOJI, message.threadId);
    } catch (error) {
      this.runtime.logger?.debug?.('[Marketplace] Failed to react to message', error);
    }
  }

  private recordOffense(locationKey: string, senderId: string, reason: string): void {
    const key = `${locationKey}::${senderId}`;
    const existing = this.offenderStats.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastReason = reason;
      existing.lastSeen = Date.now();
      return;
    }
    this.offenderStats.set(key, {
      count: 1,
      lastReason: reason,
      lastSeen: Date.now(),
    });
  }

  private async publishOffenderDigest(): Promise<void> {
    if (!this.offenderStats.size) {
      return;
    }
    if (Date.now() - this.lastDigestAt < MODERATION_OFFENDER_DIGEST_INTERVAL_MS) {
      return;
    }

    const perLocation = new Map<string, Array<{ sender: string; count: number; lastReason: string; lastSeen: number }>>();
    for (const [key, record] of this.offenderStats) {
      if (Date.now() - record.lastSeen > MODERATION_OFFENSE_DECAY_MS) {
        this.offenderStats.delete(key);
        continue;
      }
      const [locationKey, sender] = key.split('::');
      const bucket = perLocation.get(locationKey) ?? [];
      bucket.push({ sender, count: record.count, lastReason: record.lastReason, lastSeen: record.lastSeen });
      perLocation.set(locationKey, bucket);
    }

    for (const [locationKey, offenders] of perLocation) {
      const top = offenders.sort((a, b) => b.count - a.count).slice(0, 3);
      if (!top.length) {
        continue;
      }
      const summary = top
        .map(
          (entry, index) =>
            `${index + 1}. @UserId(${entry.sender}) • ${entry.count} flags (${entry.lastReason})`,
        )
        .join('\n');
      await sendMessageToInstallation(this.runtime, locationKey, `📋 Moderation Heatmap\n${summary}`);
    }

    this.lastDigestAt = Date.now();
  }
}

export const moderatorPlugin: Plugin = {
  name: 'openchat-moderator',
  description: 'Autonomous OpenChat moderator focused on safety, compliance, and escalation.',
  providers: [moderationQueueProvider],
  actions: [moderationDecisionAction],
  services: [ModerationWatchtowerService, ModerationSentinelService],
};

export default moderatorPlugin;
