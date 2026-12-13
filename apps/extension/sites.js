export const CHAT_SITES = [
  { id: 'chatgpt', label: 'ChatGPT', origins: ['https://chatgpt.com', 'https://chat.openai.com'] },
  { id: 'deepseek', label: 'DeepSeek', origins: ['https://chat.deepseek.com'] },
  { id: 'qwen', label: '千问 / Qwen Chat', origins: ['https://www.qianwen.com', 'https://qianwen.com', 'https://chat.qwen.ai'] },
  { id: 'gemini', label: 'Gemini', origins: ['https://gemini.google.com'] },
].map((site) => ({ ...site, matches: site.origins.map((origin) => `${origin}/*`) }));

export const OPTIONAL_SITES = CHAT_SITES.filter((site) => site.id !== 'chatgpt');

export function siteForOrigin(origin) {
  return CHAT_SITES.find((site) => site.origins.includes(origin));
}
