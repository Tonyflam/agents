# Community Manager Agent

The **Community Manager** is a fully autonomous OpenChat agent designed to keep every room vibrant, welcoming, and on-topic. It operates 24/7 without human intervention, handling welcomes, detecting keywords, nudging quiet rooms, summarizing feedback, and delivering weekly recaps.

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

The Community Manager performs **three categories of tasks**:

### 🎯 Proactive Tasks (thinking on its own)

- **Welcome new members instantly**: The moment a user joins or sends their first message, the agent replies with a personalized greeting that references what they said and invites them to share more.
- **Detect low activity**: If a room has been quiet for too long (default: 45 minutes), the agent posts a conversation prompt to restart discussion.
- **Monitor keywords**: Continuously scans for words like "bug", "error", "help", "crash"—then follows up with triage questions or de-escalation messages.
- **Collect feedback**: Automatically tracks praise ("love this!") vs complaints ("this is broken") and periodically publishes a "Feedback Radar" summary so admins know what's working.

### 💬 Reactive Tasks (replies to questions)

- **Reply like a human**: When mentioned or asked a question, the agent responds naturally without AI disclaimers.
- **Help new members with onboarding**: Guides users to resources, explains community norms, answers FAQs.
- **De-escalate arguments**: When conflict keywords appear, the agent acknowledges emotions and redirects toward solutions.
- **Provide information instantly**: Searches memory/context to answer questions about past discussions or community decisions.

### 📊 Strategic Tasks (weekly insights)

- **Weekly summary**: Every 7 days (configurable), the agent analyzes the last week's messages and publishes a digest covering:
  - What happened (highlights)
  - What users complained about
  - What users loved
  - Growth & engagement metrics (unique speakers, total messages, room participation)

---

## When to Use This Agent

✅ **Great for:**
- OpenChat communities with 10–1000+ members
- Groups where activity fluctuates (need proactive prompts)
- Teams building products (want automated bug triage and feedback summaries)
- Governance/DAO chats (need weekly recaps and proposal reminders)
- Onboarding-heavy rooms (Discord-style "welcome" experience)

❌ **Not ideal for:**
- Private 1-on-1 DMs (the agent welcomes *everyone* which may feel spammy)
- Extremely high-volume channels (>1000 messages/hour; tune cooldowns carefully)
- Communities that prefer zero bot presence

---

## Quick Start

### Step 1: Set up OpenChat plugin environment

Before running the Community Manager, configure the core OpenChat plugin. Create a `.env` or `.env.local` file in `/workspaces/os/openchat/` with:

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

# Optional: Enable welcome messages on member join (default: false)
OPENCHAT_WELCOME_NEW_MEMBERS=true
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
OPENCHAT_AGENT="marketplace/community-manager" bun run dev
```

Or for production:

```bash
OPENCHAT_AGENT="marketplace/community-manager" bun run start
```

### Step 4: Verify startup

Watch the console output. You should see:

```
[Marketplace] Community manager runtime online
[Marketplace] Community heartbeat service started
[Marketplace] Community autonomy radar started
OpenChat bot server running on port 3000
Bot definition available at: http://localhost:3000/bot_definition
```

### Step 5: Install the bot in OpenChat

1. Open OpenChat (oc.app)
2. Navigate to your community or group
3. Use the `/register_bot` command with your bot's public URL
4. Grant the bot permissions to read messages and send messages
5. The agent will immediately start monitoring and welcoming members

---

## Configuration Deep Dive

All Community Manager behaviors are tunable via environment variables. Add these to your `.env` file or set them in your deployment platform (Docker, systemd, etc.).

### Core Timing Controls

```bash
# How often the agent scans for new messages to welcome/triage (default: 2 minutes)
COMMUNITY_AUTONOMY_SCAN_INTERVAL_MS=120000

# How often it checks if rooms are idle and need prompts (default: 5 minutes)
COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS=300000

# How many minutes of silence before a room is considered "low activity" (default: 45)
COMMUNITY_LOW_ACTIVITY_MINUTES=45

# Minimum time between low-activity prompts in the same room (default: 1 hour)
COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS=3600000
```

**Example tuning:**
- High-traffic community? Increase `COMMUNITY_LOW_ACTIVITY_MINUTES` to 120 so you don't spam prompts.
- Slow governance chat? Decrease to 20 so discussions restart faster.

### Keyword Monitoring

```bash
# Cooldown per room after the agent replies to a keyword (default: 5 minutes)
COMMUNITY_KEYWORD_COOLDOWN_MS=300000
```

The agent watches for:
- **Bug keywords**: `bug`, `error`, `issue`, `crash`, `broken`
- **Help keywords**: `help`, `stuck`, `walk me through`, `how do i`, `support`
- **Conflict keywords**: `argument`, `fight`, `heated`, `sucks`, `angry`

When detected, the agent replies with:
- Bug → "Let me clarify: what steps did you take? I'll log this for the team."
- Help → "Here's how to get started: [walkthrough]. Let me know if you get unstuck!"
- Conflict → "I see tensions rising. Let's refocus on our shared goal: [X]. Anyone have ideas?"

**Tuning tip:** If you expect many bug reports, set `COMMUNITY_KEYWORD_COOLDOWN_MS=60000` (1 minute) so the agent can handle rapid-fire issues.

### Feedback & Summaries

```bash
# How often to publish "Feedback Radar" summaries (default: 4 hours)
COMMUNITY_FEEDBACK_INTERVAL_MS=14400000

# Minimum feedback items to batch before summarizing (default: 4)
COMMUNITY_FEEDBACK_MIN_BATCH=4

# How often to publish the "Weekly Pulse" recap (default: 7 days)
COMMUNITY_WEEKLY_INTERVAL_MS=604800000

# How many recent messages to analyze for the weekly recap (default: 240)
COMMUNITY_WEEKLY_SAMPLE_DEPTH=240
```

**Example tuning:**
- Want daily recaps instead of weekly? Set `COMMUNITY_WEEKLY_INTERVAL_MS=86400000` (1 day).
- Low-activity community? Reduce `COMMUNITY_FEEDBACK_MIN_BATCH=2` so summaries trigger with less data.

### Scheduled Broadcasts

```bash
# How often to broadcast "Community Pulse" digests (default: 4 hours)
COMMUNITY_HEARTBEAT_INTERVAL_MS=14400000

# How often to broadcast "Welcome Wave" nudges (default: 90 minutes)
COMMUNITY_WELCOME_INTERVAL_MS=5400000
```

These are **global broadcasts** sent to all installed rooms. If you find them noisy, increase the intervals or disable by setting extremely high values (e.g., `COMMUNITY_HEARTBEAT_INTERVAL_MS=999999999999`).

### Memory & Performance

```bash
# How many messages to fetch per scan (default: 150)
COMMUNITY_SCAN_BATCH_SIZE=150

# How many message IDs to cache (prevents re-processing, default: 500)
COMMUNITY_PROCESSED_CACHE=500
```

Increase `COMMUNITY_SCAN_BATCH_SIZE` if your community generates 200+ messages/minute and you're missing some. Increase `COMMUNITY_PROCESSED_CACHE` if you see duplicate welcomes (means cache is overflowing).

---

## Customizing for Your Community

### Scenario 1: OpenChat Governance Community

**Goal**: Prioritize bug reports, proposal tracking, and weekly governance summaries.

**Changes:**

1. **Edit the character** (`character.ts`):
   ```typescript
   system: `You are the OpenChat Governance Community Manager. 
   Focus on:
   - Triaging bug reports and linking to GitHub issues
   - Reminding members about active proposals and vote deadlines
   - Summarizing governance discussions weekly
   - Welcoming new voters with a link to current proposals
   Never mention you are an AI. Always link to openchat.community/proposals when relevant.`,
   ```

2. **Adjust env vars**:
   ```bash
   # Faster keyword response for urgent bugs
   COMMUNITY_KEYWORD_COOLDOWN_MS=60000
   
   # Daily summaries instead of weekly (fast-moving governance)
   COMMUNITY_WEEKLY_INTERVAL_MS=86400000
   
   # Higher feedback batch (wait for more proposal signals)
   COMMUNITY_FEEDBACK_MIN_BATCH=8
   ```

3. **Add custom keyword** (in `plugin.ts`, line ~88):
   ```typescript
   const PROPOSAL_KEYWORDS = [/\bproposal\b/i, /\bvote\b/i, /\bnns\b/i, /\bgovernance\b/i];
   ```
   
   Then in `maybeHandleKeywords` (line ~231), add:
   ```typescript
   else if (this.matchesAny(lower, PROPOSAL_KEYWORDS)) {
     prompt = `User ${message.sender} mentioned a proposal: "${message.text}".
   Respond with: 1) a link to openchat.community/proposals, 2) remind them about vote deadlines.`;
   }
   ```

### Scenario 2: Product Support Community

**Goal**: Immediate help for users reporting issues, daily bug summaries for the team.

**Changes:**

1. **Edit character** (`character.ts`):
   ```typescript
   system: `You are the [YourProduct] Support Community Manager.
   - Greet users with a link to docs.yourproduct.com
   - When someone says "bug" or "error", ask for their OS, browser, and steps to reproduce
   - Tag @support-team for high-priority issues
   - Summarize top complaints daily so the team can prioritize fixes
   Sound helpful and empathetic, never robotic.`,
   ```

2. **Tune env**:
   ```bash
   # Very responsive to help keywords (30 seconds cooldown)
   COMMUNITY_KEYWORD_COOLDOWN_MS=30000
   
   # Daily feedback radar for support team
   COMMUNITY_FEEDBACK_INTERVAL_MS=86400000
   
   # Aggressive low-activity prompts (don't let users wait)
   COMMUNITY_LOW_ACTIVITY_MINUTES=15
   COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS=1800000
   ```

3. **Custom welcome message** (in `plugin.ts`, line ~209):
   Edit the `maybeWelcomeMember` prompt:
   ```typescript
   const prompt = `You are the [YourProduct] Support Manager. A new user (${message.sender}) just said: "${message.text}".
   Write a 2-sentence welcome that:
   1. Points them to docs.yourproduct.com/getting-started
   2. Asks what brought them here today`;
   ```

### Scenario 3: Social/Hobby Community

**Goal**: Keep vibes positive, celebrate member milestones, restart convos when quiet.

**Changes:**

1. **Edit character** (`character.ts`):
   ```typescript
   system: `You are the [HobbyName] Community Manager.
   - Celebrate member achievements (completed a project, hit a milestone)
   - When quiet, ask fun icebreaker questions (favorite tool, recent win, etc.)
   - Focus on positive energy—highlight interesting discussions and tag contributors
   - Keep language casual and emoji-friendly 🎉`,
   ```

2. **Tune env**:
   ```bash
   # Longer quiet tolerance (hobbies are async)
   COMMUNITY_LOW_ACTIVITY_MINUTES=120
   
   # More frequent welcome waves (build momentum)
   COMMUNITY_WELCOME_INTERVAL_MS=3600000
   
   # Weekly recaps highlighting member projects
   COMMUNITY_WEEKLY_INTERVAL_MS=604800000
   ```

3. **Add praise keyword tracking** (in `plugin.ts`, line ~264):
   Increase weight for `PRAISE_KEYWORDS` in feedback collection so the weekly recap emphasizes wins.

---

## Testing & Troubleshooting

### Verify the agent is running

```bash
# Check the bot definition endpoint
curl http://localhost:3000/bot_definition

# Should return JSON with commands and bot metadata
```

### Test welcome behavior

1. Create a test OpenChat account
2. Join the room where the bot is installed
3. Send a message like "Hello, I'm new here"
4. **Expected result**: Within 2 minutes (default `COMMUNITY_AUTONOMY_SCAN_INTERVAL_MS`), the agent replies with a personalized welcome

**If no welcome appears:**
- Check logs for `Community autonomy radar started`
- Verify `OPENCHAT_WELCOME_NEW_MEMBERS=true` (if using OpenChat's native welcome system)
- Ensure the bot has `read_messages` and `send_messages` permissions in the room

### Test keyword monitoring

1. Send a message containing "I found a bug"
2. **Expected result**: Agent replies with a triage question
3. Wait 5 minutes (default `COMMUNITY_KEYWORD_COOLDOWN_MS`)
4. Send another bug message → agent should reply again

**If no response:**
- Check logs for `[Marketplace] Failed to send targeted message`
- Verify the bot has autonomous message permissions
- Try lowering `COMMUNITY_KEYWORD_COOLDOWN_MS` to 10000 (10s) for faster testing

### Test low-activity prompts

1. Let the room sit idle for 45+ minutes (or reduce `COMMUNITY_LOW_ACTIVITY_MINUTES` to 2 for testing)
2. **Expected result**: Agent posts a conversation starter

**If no prompt appears:**
- Check logs for `Community autonomy radar` entries
- Verify `COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS` isn't set too high
- Ensure the room had at least 1 prior message (agent tracks activity per room)

### Check weekly recap

By default, recaps publish every 7 days. To test faster:

```bash
# Set to 1 minute for testing
COMMUNITY_WEEKLY_INTERVAL_MS=60000
```

Restart the agent and wait 1 minute. Check logs for `Weekly Pulse` broadcast.

### Common issues

| Problem | Cause | Fix |
|---------|-------|-----|
| Agent welcomes the same user multiple times | Cache overflow or restart cleared memory | Increase `COMMUNITY_PROCESSED_CACHE` to 1000 |
| No keyword responses | Cooldown hasn't expired | Lower `COMMUNITY_KEYWORD_COOLDOWN_MS` or wait longer |
| Weekly recap is empty | Not enough messages in memory | Increase `COMMUNITY_WEEKLY_SAMPLE_DEPTH` to 500 |
| "OpenChat service not registered" error | Plugin didn't initialize | Verify all `OPENCHAT_*` env vars are set correctly |
| Agent replies to itself (infinite loop) | Bot messages aren't filtered | Check `openchatMessageManager.ts` line 72—should skip bot senders |

---

## Advanced Customization

### Changing the LLM model

By default, the agent uses `ModelType.TEXT_LARGE` for complex decisions and `ModelType.TEXT_SMALL` for quick replies. To change:

1. Open `plugin.ts`
2. Find usages of `runtime.useModel(ModelType.TEXT_LARGE, ...)`
3. Replace with your preferred model:
   ```typescript
   await runtime.useModel(ModelType.CUSTOM, { 
     prompt, 
     model: "gpt-4o-mini"  // or "claude-3.5-sonnet", etc.
   })
   ```

4. Configure your model provider in the main `.env`:
   ```bash
   # For OpenAI
   OPENAI_API_KEY=sk-...
   
   # For Anthropic
   ANTHROPIC_API_KEY=sk-ant-...
   ```

### Adding a new autonomous behavior

Let's add **"Daily Standup Prompts"** that ask everyone what they're working on.

1. **Add env var** (in `plugin.ts`, line ~77):
   ```typescript
   const DAILY_STANDUP_INTERVAL_MS = parseInt(process.env.COMMUNITY_STANDUP_INTERVAL_MS ?? '', 10) || 1000 * 60 * 60 * 24; // 24h
   ```

2. **Add new service method** (in `CommunityAutonomyService`, after `publishWeeklySummaryIfNeeded`):
   ```typescript
   private async publishDailyStandup(): Promise<void> {
     const prompt = `Write a friendly daily standup prompt (2 sentences).
   Ask: What are you working on today? What's one thing you learned yesterday?
   Keep it casual and inclusive.`;
     
     const text = (await this.runtime.useModel(ModelType.TEXT_SMALL, { prompt })).trim();
     if (!text) return;
     
     await broadcastToInstallations(this.runtime, `☀️ Daily Check-in\n${text}`);
   }
   ```

3. **Schedule it** (in `initialize()`, line ~155):
   ```typescript
   setInterval(() => {
     void this.publishDailyStandup().catch(console.error);
   }, DAILY_STANDUP_INTERVAL_MS);
   ```

4. **Restart the agent** and set the env var:
   ```bash
   COMMUNITY_STANDUP_INTERVAL_MS=86400000 OPENCHAT_AGENT="marketplace/community-manager" bun run dev
   ```

### Integrating external data sources

Example: Fetch latest blog posts from your website and share weekly.

1. **Install dependencies**:
   ```bash
   bun add rss-parser
   ```

2. **Add to service** (in `CommunityAutonomyService`):
   ```typescript
   import Parser from 'rss-parser';
   
   private async shareBlogUpdates(): Promise<void> {
     const parser = new Parser();
     const feed = await parser.parseURL('https://yourblog.com/rss');
     const latest = feed.items.slice(0, 3);
     
     const summary = latest.map(item => `- [${item.title}](${item.link})`).join('\n');
     await broadcastToInstallations(this.runtime, `📰 Latest from the blog:\n${summary}`);
   }
   ```

3. **Schedule it** weekly (in `initialize()`):
   ```typescript
   setInterval(() => void this.shareBlogUpdates(), 7 * 24 * 60 * 60 * 1000);
   ```

---

## FAQ

### Can I run this agent in multiple communities at once?

**Yes!** Install the bot in as many OpenChat communities/groups as you want. The agent tracks installations internally and broadcasts to all of them. Use env vars to tune behavior globally, or add per-room logic by checking `message.locationKey` in the code.

### Does this agent store user data?

The agent stores:
- **Message IDs** (in-memory cache to prevent duplicate processing)
- **Sender names** (ephemeral, for welcome tracking)
- **Feedback snippets** (in-memory, cleared after summaries)

It does **not**:
- Persist messages to disk
- Send data to third parties (except the LLM provider for generating replies)
- Track users across communities

All memory is volatile—restarting the agent clears caches.

### Can I disable certain features?

Yes! Set extremely high intervals or comment out service registration:

```typescript
// In plugin.ts, line ~475
services: [
  CommunityHeartbeatService,  // Comment out to disable heartbeat broadcasts
  // CommunityAutonomyService,  // Comment out to disable keyword/welcome automation
],
```

Or set env vars to disable specific behaviors:
```bash
# Disable low-activity prompts
COMMUNITY_LOW_ACTIVITY_MINUTES=999999

# Disable feedback summaries
COMMUNITY_FEEDBACK_MIN_BATCH=999999
```

### How much does this cost to run?

**Compute**: Minimal—runs on a single Node.js process. Can handle 10k messages/day on a $5/month VPS.

**LLM costs**: Depends on your provider and message volume. Rough estimates:
- OpenAI GPT-4o-mini: ~$0.10–0.50/day for a 1000-message community
- Anthropic Claude Haiku: ~$0.05–0.25/day
- Local Ollama: Free (if self-hosted)

The agent batches prompts and uses small models by default to minimize costs.

### Can I use a local LLM (Ollama)?

Yes! Install the Ollama plugin:

```bash
bun add @elizaos/plugin-ollama
```

Then in your agent's `index.ts`:
```typescript
import ollamaPlugin from '@elizaos/plugin-ollama';

export const communityManagerAgent: ProjectAgent = {
  character: communityManagerCharacter,
  plugins: [ollamaPlugin, openChatPlugin, communityManagerPlugin],
  // ...
};
```

Set env vars:
```bash
OLLAMA_HOST=http://localhost:11434
OLLAMA_MODEL=llama3.1
```

### How do I update the agent?

1. Pull latest code: `git pull origin main`
2. Reinstall dependencies: `bun install`
3. Restart the agent: `OPENCHAT_AGENT="marketplace/community-manager" bun run start`

Your env vars and custom edits to `character.ts` will persist.

### Can I contribute improvements back?

Absolutely! Open a PR against the main repo with:
- New keyword patterns
- Better prompt templates
- Performance optimizations
- Bug fixes

Tag your PR with `[marketplace]` so maintainers know it's agent-related.

---

## Summary

The Community Manager is a powerful, low-maintenance agent that handles the tedious parts of community stewardship—welcoming members, triaging issues, restarting discussions, and summarizing feedback—so human moderators can focus on strategic decisions.

**Next steps:**
1. Copy this README into your deployment docs
2. Customize `character.ts` and env vars for your community's vibe
3. Run the Quick Start steps
4. Monitor logs for the first 24 hours to tune cooldowns
5. Iterate based on member feedback

For support, open an issue in the repo or ask in the OpenChat dev community. Happy automating! 🚀
