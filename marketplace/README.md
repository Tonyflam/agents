# OpenChat Agent Marketplace

The marketplace packages purpose-built OpenChat agents that you can run alongside the default project agent. Each marketplace agent ships with its own character, plugins, and autonomous services so they can operate with minimal supervision.

## Available Agents

| Key (for `OPENCHAT_AGENT`)         | Role                   | Autonomous Behaviors |
|------------------------------------|------------------------|----------------------|
| `marketplace/community-manager`    | Community Manager      | Real-time welcomes, keyword follow-ups, low-activity prompts, weekly summaries |
| `marketplace/moderator`            | Safety + Moderation    | Continuous rule scans, auto reactions/warnings, guideline reminders, offender digests |

You can discover the registry programmatically via `availableOpenChatAgents` exported from `src/index.ts`.

## Prerequisites

1. Configure the OpenChat plugin in your `.env` file (see `plugin-openchat/README.md`). Required env vars:
   - `OPENCHAT_BOT_IDENTITY_PRIVATE_KEY`
   - `OPENCHAT_PUBLIC_KEY`
   - `OPENCHAT_IC_HOST`
   - `OPENCHAT_STORAGE_INDEX_CANISTER`
   - Optional: `OPENCHAT_BOT_PORT`
2. Install the bot into the OpenChat rooms/communities you want the agents to serve. The marketplace services will only broadcast when installations exist.

## Running a Marketplace Agent

The project entry still lives at `src/index.ts`. Set the `OPENCHAT_AGENT` environment variable to choose which agents boot:

```bash
# Community manager only
OPENCHAT_AGENT="marketplace/community-manager" bun run dev

# Moderator only
OPENCHAT_AGENT="marketplace/moderator" bun run dev

# Run both marketplace agents together (two runtimes)
OPENCHAT_AGENT="marketplace/community-manager,marketplace/moderator" bun run dev
```

Omit `OPENCHAT_AGENT` to keep using the original starter agent. The env var supports comma-separated values; unknown keys are ignored with a warning.

## Autonomy ControlsOPENCHAT_AGENT="marketplace/community-manager" bun run dev

Both agents expose granular environment variables so you can dial in cadence and strictness. All intervals are expressed in milliseconds unless noted otherwise.

### Community Manager knobs

| Variable | Default | Purpose |
|----------|---------|---------|
| `COMMUNITY_HEARTBEAT_INTERVAL_MS` | 4h | Broadcasts global “Community Pulse” digests |
| `COMMUNITY_WELCOME_INTERVAL_MS` | 90m | Scheduled “Welcome Wave” nudges |
| `COMMUNITY_AUTONOMY_SCAN_INTERVAL_MS` | 2m | Polls fresh OpenChat messages for welcomes/keyword detection |
| `COMMUNITY_ACTIVITY_SWEEP_INTERVAL_MS` | 5m | Checks for idle rooms and posts prompts |
| `COMMUNITY_LOW_ACTIVITY_MINUTES` | 45 | Minutes of silence before a nudge triggers |
| `COMMUNITY_LOW_ACTIVITY_COOLDOWN_MS` | 1h | Minimum time between nudges per room |
| `COMMUNITY_KEYWORD_COOLDOWN_MS` | 5m | Cooldown per room for bug/help/conflict replies |
| `COMMUNITY_FEEDBACK_INTERVAL_MS` | 4h | Minimum delay between “Feedback Radar” summaries |
| `COMMUNITY_FEEDBACK_MIN_BATCH` | 4 | How many signals to batch before summarizing |
| `COMMUNITY_WEEKLY_INTERVAL_MS` | 7d | Cadence for the “Weekly Pulse” recap |
| `COMMUNITY_WEEKLY_SAMPLE_DEPTH` | 240 | Max memories sampled for the recap |

### Moderator knobs

| Variable | Default | Purpose |
|----------|---------|---------|
| `MODERATION_AUDIT_INTERVAL_MS` | 2h | Long-form audit sweep |
| `MODERATION_TIP_INTERVAL_MS` | 6h | Policy reminder cadence |
| `MODERATION_SCAN_INTERVAL_MS` | 1m | How often the sentinel inspects new messages |
| `MODERATION_SCAN_BATCH_SIZE` | 80 | Recent memories fetched per pass |
| `MODERATION_RULE_CACHE_TTL_MS` | 30m | Cache freshness for room/community rules |
| `MODERATION_USER_COOLDOWN_MS` | 10m | Cooldown per user per room before re-warnings |
| `MODERATION_OFFENDER_DIGEST_INTERVAL_MS` | 6h | Frequency of “Moderation Heatmap” digests |openchat/marketplace/shared/messaging.ts
| `MODERATION_OFFENSE_DECAY_MS` | 24h | When historical offenses fall out of reports |
| `MODERATION_REACTION_EMOJI` | ⚠️ | Emoji applied when reacting to violator messages |

Set any of the above in `.env` (or your process manager) to make the automation more or less active.

## Testing a Marketplace Agent

### Community Manager checklist

1. **Configure environment:** ensure the OpenChat plugin env vars plus any `COMMUNITY_*` overrides are present in `.env.local` or your shell.
2. **Launch the agent runtime:** `OPENCHAT_AGENT="marketplace/community-manager" bun run dev` (or `bun run start` inside your deploy target). Wait for the logs to show `Community heartbeat service started` and `Community autonomy radar started`.
3. **Invite the bot:** install it into a staging OpenChat room. The runtime log should confirm an installation under `[OpenChat] Bot installed…`.
4. **Simulate events:**
  - Send a message from a new account → the agent should reply instantly with a personalized welcome.
  - Post something containing “bug” or “help” → expect a follow-up triage message.
  - Let the room go quiet beyond `COMMUNITY_LOW_ACTIVITY_MINUTES` → a proactive prompt should appear.
5. **Verify broadcasts:** check that global “Community Pulse”, “Welcome Wave”, and weekly recaps arrive in every installation (or temporarily reduce their intervals to observe faster).
6. **Review logs:** tail the process to confirm services report `delivered` messages and no warnings are emitted.

Repeat the same pattern for the moderator agent using `OPENCHAT_AGENT="marketplace/moderator"` and look for reaction emojis, warning replies, and “Moderation Heatmap” digests.

## Agent-Specific Documentation

Each marketplace agent has a dedicated README with deep customization guides:

- **[Community Manager README](agents/community-manager/README.md)**: Detailed configuration, use cases (governance, support, social), testing, and advanced customization
- **[Moderator README](agents/moderator/README.md)**: Rule enforcement strategies, severity tuning, offender tracking, and integration guides

These agent-specific docs include:
- Step-by-step setup for non-technical users
- Real-world customization scenarios
- Troubleshooting tables
- Cost estimates
- FAQ sections

## Folder Layout

```
marketplace/
  README.md                      # You are here (quick start + env vars)
  index.ts                       # Bundles marketplace project (optional entry)
  shared/                        # Re-usable helpers (plugin list, messaging, digests)
  agents/
    community-manager/
      README.md                  # 📖 Detailed guide for Community Manager
      character.ts
      plugin.ts                  # Providers, actions, heartbeat + autonomy services
      index.ts                   # ProjectAgent export
    moderator/
      README.md                  # 📖 Detailed guide for Moderator
      character.ts
      plugin.ts                  # Providers, actions, watchtower + sentinel services
      index.ts                   # ProjectAgent export
```

Feel free to add new agents under `marketplace/agents/<your-agent>` and register them inside `src/index.ts` the same way the existing marketplace personas are wired up.
