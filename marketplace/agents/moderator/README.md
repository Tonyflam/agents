# Moderator Agent

The **Moderator** is a fully autonomous OpenChat agent that continuously monitors messages for policy violations, reacts to problematic content, issues warnings, tracks repeat offenders, and broadcasts periodic safety reminders—all without human intervention.

---

## Table of Contents

1. [What This Agent Does](#what-this-agent-does)
2. [When to Use This Agent](#when-to-use-this-agent)
3. [Quick Start](#quick-start)
4. [Configuration Deep Dive](#configuration-deep-dive)
5. [Customizing for Your Community](#customizing-for-your-community)
6. [Testing & Troubleshooting](#testing--troubleshooting)
7. [Advanced Customization](#advanced-customization)
8. [FAQ](#faq)

---

## What This Agent Does

The Moderator performs **continuous automated safety enforcement**:

### 🛡️ Real-Time Rule Enforcement

- **Message scanning**: Every message is evaluated against your community/room rules (fetched automatically from OpenChat).
- **Violation detection**: Uses an LLM to decide if content breaks rules, classifying severity as `low`, `medium`, or `high`.
- **Automated responses**:
  - **React** to flagged messages with a warning emoji (default: ⚠️)
  - **Reply** with a context-aware reminder referencing the specific rule violated
  - **Tag offenders** using `@UserId(...)` so they see the warning
- **Cooldown enforcement**: Won't spam the same user repeatedly—enforces a 10-minute cooldown per user per room (configurable).

### 📊 Offender Tracking

- **Local ledger**: Tracks how many times each user has been flagged, what rules they violated, and when.
- **Heatmap digests**: Every 6 hours (configurable), publishes a "Moderation Heatmap" showing top offenders in each room.
- **Decay logic**: Old offenses automatically expire after 24 hours so users aren't penalized forever.

### 📢 Proactive Safety

- **Audit sweeps**: Every 2 hours (configurable), reviews recent conversations and posts a summary of observations with recommended actions (✅ approve, ⚠️ review, 🚨 escalate).
- **Guideline reminders**: Every 6 hours, broadcasts a friendly policy tip (anti-spam, respectful disagreement, attribution, security) to keep rules top-of-mind.

---

## When to Use This Agent

✅ **Great for:**
- Public OpenChat communities with 50+ members
- Groups where rule enforcement is critical (DAOs, professional communities, gaming clans)
- Communities with custom rules (fetches them automatically from OpenChat)
- Rooms where human moderators are in different timezones (24/7 coverage)
- High-volume channels that need automated first-pass triage

❌ **Not ideal for:**
- Private 1-on-1 DMs (no rules to enforce)
- Communities with zero-tolerance policies (agent warns but doesn't auto-ban)
- Extremely permissive groups (if anything goes, you don't need this)

---

## Quick Start

### Step 1: Set up OpenChat plugin environment

Before running the Moderator, configure the core OpenChat plugin. Create a `.env` or `.env.local` file in `/workspaces/os/openchat/` with:

```bash
# Required: Bot identity (generate with: openssl ecparam -genkey -name secp256k1 -out private_key.pem)
OPENCHAT_BOT_IDENTITY_PRIVATE_KEY="-----BEGIN EC PRIVATE KEY-----\n...\n-----END EC PRIVATE KEY-----"

# Required: OpenChat public key for JWT verification
OPENCHAT_PUBLIC_KEY="your_openchat_public_key_here"

# Required: Internet Computer host
OPENCHAT_IC_HOST="https://icp0.io"

# Required: Storage index canister ID
OPENCHAT_STORAGE_INDEX_CANISTER="your_storage_canister_id"

# Optional: Port for bot server (default: 3000)
OPENCHAT_BOT_PORT=3000
```

**Where to get these values:**
- Generate bot identity: `openssl ecparam -genkey -name secp256k1 -out private_key.pem && cat private_key.pem`
- Get OpenChat public key: provided by OpenChat team or in their docs
- IC host: typically `https://icp0.io` or your local replica URL
- Storage canister: find in OpenChat documentation or community resources

### Step 2: Install dependencies

```bash
cd /workspaces/os/openchat
bun install  # or npm install
```

### Step 3: Launch the agent

```bash
OPENCHAT_AGENT="marketplace/moderator" bun run dev
```

Or for production:

```bash
OPENCHAT_AGENT="marketplace/moderator" bun run start
```

### Step 4: Verify startup

Watch the console output. You should see:

```
[Marketplace] Moderation watchtower service started
[Marketplace] Moderation sentinel online
OpenChat bot server running on port 3000
```

### Step 5: Install the bot in OpenChat

1. Open OpenChat (oc.app)
2. Navigate to your community or group
3. **Set room rules** (critical!):
   - Go to room settings
   - Enable "Rules" and write your community guidelines
   - Example: "No spam, no hate speech, no sharing private info, stay on-topic"
4. Use the `/register_bot` command with your bot's public URL
5. Grant the bot permissions to:
   - Read messages
   - Send messages
   - React to messages (for emoji warnings)
6. The agent will immediately start scanning messages

---

## Configuration Deep Dive

All Moderator behaviors are tunable via environment variables. Add these to your `.env` file or set them in your deployment platform.

### Core Scanning Controls

```bash
# How often the sentinel scans for new messages (default: 1 minute)
MODERATION_SCAN_INTERVAL_MS=60000

# How many recent messages to fetch per scan (default: 80)
MODERATION_SCAN_BATCH_SIZE=80

# How many message IDs to cache (prevents re-processing, default: 500)
MODERATION_SCAN_CACHE=500
```

**Example tuning:**
- High-volume channel (500+ messages/hour)? Increase `MODERATION_SCAN_BATCH_SIZE` to 200.
- Low-volume? Increase `MODERATION_SCAN_INTERVAL_MS` to 300000 (5 minutes) to save LLM costs.

### Rule Fetching

```bash
# How long to cache room/community rules before re-fetching (default: 30 minutes)
MODERATION_RULE_CACHE_TTL_MS=1800000
```

The agent fetches rules from:
1. **Channel rules** (if in a community channel)
2. **Community rules** (parent community)
3. **Group rules** (if in a group chat)
4. **Fallback**: "Default to OpenChat's global code of conduct: respect others, avoid harassment, hate, spam, or sharing private material."

If you update rules in OpenChat, the agent will pick them up within 30 minutes (or sooner if you restart it).

### Enforcement Behavior

```bash
# Cooldown per user per room before re-warning (default: 10 minutes)
MODERATION_USER_COOLDOWN_MS=600000

# Emoji to react with when flagging a message (default: ⚠️)
MODERATION_REACTION_EMOJI="⚠️"
```

**Example tuning:**
- Strict community? Lower `MODERATION_USER_COOLDOWN_MS` to 300000 (5 minutes).
- Lenient community? Increase to 1800000 (30 minutes) to give users more leeway.
- Custom branding? Set `MODERATION_REACTION_EMOJI="🚨"` or `"🛑"`.

### Offender Tracking

```bash
# How often to publish "Moderation Heatmap" digests (default: 6 hours)
MODERATION_OFFENDER_DIGEST_INTERVAL_MS=21600000

# When to remove old offenses from stats (default: 24 hours)
MODERATION_OFFENSE_DECAY_MS=86400000
```

The heatmap shows:
- Top 3 repeat offenders in each room
- Their flag count
- Most recent violation reason

**Example tuning:**
- Want hourly heatmaps? Set `MODERATION_OFFENDER_DIGEST_INTERVAL_MS=3600000`.
- Longer "record"? Set `MODERATION_OFFENSE_DECAY_MS=604800000` (7 days).

### Proactive Safety Broadcasts

```bash
# How often to run audit sweeps (default: 2 hours)
MODERATION_AUDIT_INTERVAL_MS=7200000

# How often to broadcast guideline reminders (default: 6 hours)
MODERATION_TIP_INTERVAL_MS=21600000
```

**Example tuning:**
- High-risk community? Increase audit frequency: `MODERATION_AUDIT_INTERVAL_MS=1800000` (30 minutes).
- Quiet community? Reduce reminders: `MODERATION_TIP_INTERVAL_MS=43200000` (12 hours).

---

## Customizing for Your Community

### Scenario 1: Professional Workspace (Zero Tolerance)

**Goal**: Immediate escalation for harassment, auto-delete spam, strict enforcement.

**Changes:**

1. **Edit character** (`character.ts`):
   ```typescript
   system: `You are the [Company] Workspace Moderator.
   Zero-tolerance policy for:
   - Harassment, discrimination, or hate speech → ALWAYS severity=high
   - Spam or promotional content → severity=medium
   - Off-topic in #work channels → severity=low
   When in doubt about severity, escalate to high.
   Reference the Employee Code of Conduct in all warnings.`,
   ```

2. **Tune env**:
   ```bash
   # Very aggressive scanning (every 30 seconds)
   MODERATION_SCAN_INTERVAL_MS=30000
   
   # Short cooldown (don't let repeat offenses slide)
   MODERATION_USER_COOLDOWN_MS=180000
   
   # Immediate heatmaps (hourly)
   MODERATION_OFFENDER_DIGEST_INTERVAL_MS=3600000
   
   # Use red stop sign for high severity
   MODERATION_REACTION_EMOJI="🛑"
   ```

3. **Add auto-escalation** (in `plugin.ts`, line ~420):
   ```typescript
   if (decision.severity === 'high') {
     const escalation = `🚨 @AdminTeam High-severity violation detected by @UserId(${message.sender}). Manual review required.`;
     await sendMessageToInstallation(this.runtime, message.locationKey, escalation);
   }
   ```

### Scenario 2: Gaming Community (Lenient, Educate First)

**Goal**: Warn users gently, focus on education, only escalate repeat offenders.

**Changes:**

1. **Edit character** (`character.ts`):
   ```typescript
   system: `You are the [GameName] Community Moderator.
   Focus on education, not punishment:
   - First violation → friendly reminder with a link to rules
   - Use casual gaming language ("Hey friend, quick heads-up...")
   - Only escalate to severity=high for extreme cases (doxxing, threats)
   Most gaming banter is acceptable—only flag clear rule breaks.`,
   ```

2. **Tune env**:
   ```bash
   # Slower scanning (save costs, less urgent)
   MODERATION_SCAN_INTERVAL_MS=300000
   
   # Long cooldown (give users space)
   MODERATION_USER_COOLDOWN_MS=1800000
   
   # Daily heatmaps instead of every 6h
   MODERATION_OFFENDER_DIGEST_INTERVAL_MS=86400000
   
   # Longer decay (track patterns over days)
   MODERATION_OFFENSE_DECAY_MS=259200000
   ```

3. **Soften the reaction** (in `plugin.ts`, line ~451):
   ```bash
   MODERATION_REACTION_EMOJI="👀"
   ```

### Scenario 3: DAO Governance (Context-Aware, Proposal-Focused)

**Goal**: Allow robust debate, only flag off-topic spam or personal attacks.

**Changes:**

1. **Edit character** (`character.ts`):
   ```typescript
   system: `You are the [DAO] Governance Moderator.
   Allow:
   - Strong opinions and passionate debate (not violations)
   - Criticism of proposals (not harassment)
   Flag:
   - Personal attacks or ad hominem (severity=medium)
   - Spam unrelated to governance (severity=low)
   - Coordinated manipulation attempts (severity=high)
   Reference the DAO Charter in warnings.`,
   ```

2. **Tune env**:
   ```bash
   # Moderate scanning (governance is async)
   MODERATION_SCAN_INTERVAL_MS=120000
   
   # Very long cooldown (don't chill debate)
   MODERATION_USER_COOLDOWN_MS=3600000
   
   # Weekly heatmaps (low urgency)
   MODERATION_OFFENDER_DIGEST_INTERVAL_MS=604800000
   ```

3. **Add proposal-context awareness** (in `getModerationDecision`, line ~367):
   Before the LLM call, fetch recent proposal IDs:
   ```typescript
   const recentProposals = await this.getActiveProposals(); // your custom function
   const ruleText = rules.length 
     ? `${rules.join('\n\n')}\n\nActive proposals: ${recentProposals.join(', ')}`
     : DEFAULT_RULES;
   ```

---

## Testing & Troubleshooting

### Verify the agent is running

```bash
# Check the bot definition endpoint
curl http://localhost:3000/bot_definition

# Should return JSON with commands and bot metadata
```

### Test rule violation detection

1. **Set up test rules** in your OpenChat room:
   - Example rule: "No promotional links"
2. **Send a test message**: "Check out my new product at example.com!"
3. **Expected result**:
   - Within 1 minute (default `MODERATION_SCAN_INTERVAL_MS`), the message gets a ⚠️ reaction
   - Agent replies with: "⚠️ @UserId(yourname) This appears to violate our anti-spam rule. Please keep promotional content out of the main chat."

**If no reaction appears:**
- Check logs for `[Marketplace] Moderation sentinel online`
- Verify the bot has `react_to_message` permission
- Confirm rules are enabled in the OpenChat room settings
- Try a more obvious violation (e.g., "I hate everyone here")

### Test cooldown behavior

1. Send a violation message
2. Wait for the agent to react
3. Immediately send another violation
4. **Expected result**: No reaction (cooldown in effect)
5. Wait 10 minutes (default `MODERATION_USER_COOLDOWN_MS`)
6. Send another violation → reaction should appear again

### Test heatmap digest

By default, heatmaps publish every 6 hours. To test faster:

```bash
# Set to 1 minute for testing
MODERATION_OFFENDER_DIGEST_INTERVAL_MS=60000
```

Send 3-4 violations from different accounts, wait 1 minute. Check for a message like:

```
📋 Moderation Heatmap
1. @UserId(user1) • 3 flags (spam links)
2. @UserId(user2) • 2 flags (off-topic)
3. @UserId(user3) • 1 flag (hostile language)
```

### Test audit sweeps

Default: every 2 hours. To test faster:

```bash
MODERATION_AUDIT_INTERVAL_MS=60000  # 1 minute
```

Wait 1 minute, then check for a message like:

```
⚠️ Moderation Sweep
Observation: High activity in #general with 2 potential spam messages.
✅ Most discussions on-topic
⚠️ Remove link from @UserId(user1), warn user
```

### Common issues

| Problem | Cause | Fix |
|---------|-------|-----|
| No reactions on any messages | Bot lacks reaction permissions | Grant `react_to_message` in OpenChat room settings |
| Agent reacts to every message | Rules are too strict or undefined | Define clear rules in OpenChat; check LLM is parsing correctly |
| Heatmap is always empty | No violations detected OR offense decay too short | Lower `MODERATION_OFFENSE_DECAY_MS` or check rule definitions |
| "Failed to fetch chat rules" error | Bot doesn't have read permissions | Grant `read_group_details` or `read_community_details` |
| Duplicate reactions | Cache overflow | Increase `MODERATION_SCAN_CACHE` to 1000 |
| Agent replies to itself | Message sender filtering broken | Check `extractOpenChatMessage` filters out bot's own user ID |

---

## Advanced Customization

### Changing severity thresholds

By default, the LLM decides severity (`low`, `medium`, `high`). You can override:

1. Open `plugin.ts`, find `getModerationDecision` (line ~367)
2. After the LLM call, add logic:
   ```typescript
   // Force high severity for specific keywords
   if (message.text.toLowerCase().includes('dox') || message.text.toLowerCase().includes('kys')) {
     decision.severity = 'high';
     decision.action = 'escalate';
   }
   ```

### Adding custom violation categories

The LLM already classifies violations into categories (e.g., "spam", "harassment", "off-topic"). To enforce custom categories:

1. Update the prompt in `getModerationDecision` (line ~380):
   ```typescript
   const prompt = `You are an OpenChat moderation assistant.
   Rules:\n${ruleText}
   Message (user ${message.sender}):\n"""${message.text}"""
   
   Decide if the message violates the rules.
   Valid categories: spam, harassment, hate-speech, off-topic, nsfw, doxxing, impersonation
   Respond with valid JSON only:
   { ... }`;
   ```

2. Use the categories in `applyModerationDecision` (line ~420):
   ```typescript
   if (decision.categories.includes('doxxing')) {
     // Auto-escalate to admins
     await sendMessageToInstallation(this.runtime, message.locationKey, `🚨 URGENT: Doxxing detected. @AdminTeam`);
   }
   ```

### Integrating with external moderation APIs

Example: Use OpenAI's Moderation API for additional safety checks.

1. **Install OpenAI SDK**:
   ```bash
   bun add openai
   ```

2. **Add to service** (in `ModerationSentinelService`):
   ```typescript
   import OpenAI from 'openai';
   const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
   
   private async checkOpenAIModeration(text: string): Promise<boolean> {
     const result = await openai.moderations.create({ input: text });
     return result.results[0].flagged;
   }
   ```

3. **Use in `evaluateMessage`** (line ~313):
   ```typescript
   const openAIFlagged = await this.checkOpenAIModeration(message.text);
   if (openAIFlagged) {
     await this.applyModerationDecision(message, {
       violation: true,
       categories: ['openai-flagged'],
       summary: 'Flagged by OpenAI moderation API',
       severity: 'high',
       action: 'escalate',
     });
     return; // Skip LLM check
   }
   ```

### Sending reports to admins

To notify admins of high-severity violations:

1. **Add admin notification** (in `applyModerationDecision`, line ~445):
   ```typescript
   if (decision.severity === 'high') {
     const adminMessage = `🚨 High-severity violation in this room
   User: @UserId(${message.sender})
   Violation: ${decision.summary}
   Rule: ${decision.referenceRule ?? 'general conduct'}
   Message: "${message.text}"
   Action needed: Review and decide if ban is warranted.`;
     
     // Send to a dedicated admin channel
     await sendMessageToInstallation(this.runtime, 'admin-alerts-location-key', adminMessage);
   }
   ```

2. **Get the admin channel location key**:
   - Check logs when the bot is installed in your admin-only room
   - Look for `Bot installed in ... locationKey=group:xyz`

### Creating a moderation dashboard

The agent tracks offenders in memory. To export to a dashboard:

1. **Add HTTP endpoint** (in `openchat/src/index.ts`):
   ```typescript
   app.get('/moderation/stats', (req, res) => {
     const service = runtime.getService('openchat-moderation-sentinel') as ModerationSentinelService;
     const stats = Array.from(service.offenderStats.entries()).map(([key, record]) => ({
       locationAndUser: key,
       count: record.count,
       lastReason: record.lastReason,
       lastSeen: new Date(record.lastSeen).toISOString(),
     }));
     res.json(stats);
   });
   ```

2. **Make `offenderStats` public** (in `plugin.ts`, line ~289):
   ```typescript
   public offenderStats = new Map<string, OffenderRecord>();
   ```

3. **Fetch from dashboard**:
   ```bash
   curl http://localhost:3000/moderation/stats
   ```

---

## FAQ

### Does this agent auto-ban users?

**No.** The agent only:
- Reacts to messages with emojis
- Replies with warnings
- Tracks offenses in memory
- Reports to admins (if configured)

Banning requires manual action from human moderators or custom code you add.

### Can I use this with custom OpenAI moderation?

Yes! See [Integrating with external moderation APIs](#integrating-with-external-moderation-apis) above.

### How much does this cost to run?

**Compute**: Minimal—runs on a single Node.js process. Can handle 10k messages/day on a $5/month VPS.

**LLM costs**: Depends on your provider and message volume. Rough estimates:
- OpenAI GPT-4o-mini: ~$0.20–1.00/day for a 1000-message community
- Anthropic Claude Haiku: ~$0.10–0.50/day
- Local Ollama: Free (if self-hosted)

The agent only calls the LLM for messages that *might* violate rules (not every message).

### Can I run this with the Community Manager?

**Yes!** They complement each other:

```bash
OPENCHAT_AGENT="marketplace/community-manager,marketplace/moderator" bun run dev
```

The Community Manager handles welcomes/engagement, the Moderator handles safety.

### What if my community has no rules set?

The agent falls back to:
> "Default to OpenChat's global code of conduct: respect others, avoid harassment, hate, spam, or sharing private material."

But you'll get better results by defining specific rules in OpenChat room settings.

### How do I appeal a false positive?

Currently, the agent has no appeal mechanism. Options:
1. Manually unreact to the message (human moderators can remove reactions)
2. Adjust the character/prompt to be more lenient
3. Increase `MODERATION_USER_COOLDOWN_MS` so mistakes don't compound

### Can I customize the warning message format?

Yes! Edit `applyModerationDecision` (line ~420) to change the template:

```typescript
const payload = `⚠️ Hey @UserId(${message.sender}), just a friendly heads-up:
${moderatorMessage}

If you have questions, DM a moderator!`.trim();
```

### Does this work with threads?

Yes! The agent tracks `message.threadId` and reacts/replies in the correct thread context.

### How do I disable heatmaps but keep reactions?

Set an extremely high interval:

```bash
MODERATION_OFFENDER_DIGEST_INTERVAL_MS=999999999999
```

Or comment out the digest timer in `initialize()` (line ~310).

---

## Summary

The Moderator agent is a tireless safety enforcer that applies your community rules consistently, educates users with context-aware warnings, and surfaces patterns so human moderators can focus on edge cases.

**Next steps:**
1. Define clear, specific rules in your OpenChat room settings
2. Customize `character.ts` to match your community's tone (strict vs lenient)
3. Tune env vars based on message volume and desired strictness
4. Run the Quick Start steps
5. Monitor the first 24 hours and adjust cooldowns/severity logic as needed
6. Iterate based on false positive/negative rates

For support, open an issue in the repo or ask in the OpenChat dev community. Keep your communities safe! 🛡️
