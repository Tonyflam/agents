import type { Character } from '@elizaos/core';

/**
 * Builds the default plugin array shared across marketplace agents. Mirrors the logic
 * from the primary character file so we only have a single source of truth.
 */
export const buildDefaultPluginList = (): Character['plugins'] => {
  const plugins: string[] = ['@elizaos/plugin-sql'];

  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    plugins.push('@elizaos/plugin-anthropic');
  }
  if (process.env.OPENROUTER_API_KEY?.trim()) {
    plugins.push('@elizaos/plugin-openrouter');
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    plugins.push('@elizaos/plugin-openai');
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    plugins.push('@elizaos/plugin-google-genai');
  }
  if (process.env.OLLAMA_API_ENDPOINT?.trim()) {
    plugins.push('@elizaos/plugin-ollama');
  }
  if (process.env.DISCORD_API_TOKEN?.trim()) {
    plugins.push('@elizaos/plugin-discord');
  }
  if (
    process.env.TWITTER_API_KEY?.trim() &&
    process.env.TWITTER_API_SECRET_KEY?.trim() &&
    process.env.TWITTER_ACCESS_TOKEN?.trim() &&
    process.env.TWITTER_ACCESS_TOKEN_SECRET?.trim()
  ) {
    plugins.push('@elizaos/plugin-twitter');
  }
  if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    plugins.push('@elizaos/plugin-telegram');
  }
  if (!process.env.IGNORE_BOOTSTRAP) {
    plugins.push('@elizaos/plugin-bootstrap');
  }

  return plugins;
};
