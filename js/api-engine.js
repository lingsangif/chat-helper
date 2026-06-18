// ============================================================
// AI 对话引擎 (API 模式)
// 支持 DeepSeek / OpenAI 兼容接口
// ============================================================

// 内置 DeepSeek 免费 Key (用户可替换)
let API_CONFIG = {
  provider: "deepseek",           // deepseek | openai | custom
  apiKey: "",                     // 用户填入的 Key
  endpoint: "https://api.deepseek.com/v1/chat/completions",
  model: "deepseek-chat",
  enabled: false,
};

// 从 localStorage 读取配置
function loadConfig() {
  try {
    const s = localStorage.getItem("chat_helper_api_config");
    if (s) API_CONFIG = { ...API_CONFIG, ...JSON.parse(s) };
  } catch {}
}
loadConfig();

function saveConfig() {
  localStorage.setItem("chat_helper_api_config", JSON.stringify({
    provider: API_CONFIG.provider,
    apiKey: API_CONFIG.apiKey,
    endpoint: API_CONFIG.endpoint,
    model: API_CONFIG.model,
    enabled: API_CONFIG.enabled,
  }));
}

function isApiEnabled() {
  return API_CONFIG.enabled && API_CONFIG.apiKey.length > 0;
}

function getConfig() { return { ...API_CONFIG }; }

function updateConfig(updates) {
  Object.assign(API_CONFIG, updates);
  saveConfig();
}

// ---- Prompt 构建 ----
function buildPrompt(contextText, tone) {
  const toneInfo = TONES[tone];
  const toneGuide = {
    warm: "温柔体贴——你像一个很在乎对方的人。语气软、包容、给对方安全感。回复里要有温度，让对方感觉到被理解。",
    cool: "高冷傲娇——话少、不主动、不示弱。但每句话里藏着一点在乎。回复要简短有力，让对方感觉到你不好追但不是没兴趣。",
    green: "绿茶风格——表面柔弱无辜，实际上在引导对方。偶尔示弱，偶尔暗示自己在等对方。回复里带一点委屈感，激发对方保护欲。",
    funny: "幽默调侃——用玩笑和调侃化解一切。不要严肃，不要肉麻，但玩笑里能看出你的在意。",
    direct: "直球坦诚——不绕弯子。想说什么就说，喜欢就说喜欢，有意见就说。但不粗鲁。",
    smart: "机智应变——看得透但不说透。给对方台阶，也留自己退路。回复灵活、有分寸、有智慧。",
  };

  return `你是一个对话助手，帮助用户回复微信/聊天消息。用户的回复风格是：${toneInfo.name}（${toneInfo.emoji}）。

风格要求：${toneGuide[tone] || toneGuide.smart}

对方最近的消息是：
---
${contextText}
---

请完成以下两个任务：

1. 【对方可能在想什么】分析这段对话中对方的情绪、意图和潜在心理（不超过80字）。

2. 【回复建议】基于上述风格，给出4条不同的回复建议。每条回复应该：
   - 符合该风格的人设
   - 自然不做作，像真人说出来的话
   - 长短合适（一般1-3句话）

请严格按以下 JSON 格式输出（只输出 JSON，不要其他文字）：
{
  "analysis": "对方的心理分析",
  "suggestions": [
    "建议1",
    "建议2",
    "建议3",
    "建议4"
  ]
}`;
}

// ---- API 调用 ----
async function callAI(contextText, tone) {
  if (!isApiEnabled()) return null;

  const prompt = buildPrompt(contextText, tone);

  try {
    const res = await fetch(API_CONFIG.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${API_CONFIG.apiKey}`,
      },
      body: JSON.stringify({
        model: API_CONFIG.model,
        messages: [
          { role: "system", content: "你是一个精准的对话分析助手。始终用 JSON 格式回答。" },
          { role: "user", content: prompt },
        ],
        temperature: 0.8,
        max_tokens: 800,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("No content in response");

    // 尝试解析 JSON
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        analysis: parsed.analysis || "对方发来了这条消息，需要仔细回应。",
        suggestions: parsed.suggestions || [],
        source: "ai",
      };
    }
    throw new Error("JSON parse failed");
  } catch (e) {
    console.warn("AI API failed:", e.message);
    return null; // 静默失败，回退到本地引擎
  }
}

// ---- 混合引擎 ----
async function smartAnalyze(text, tone) {
  // 先尝试 AI
  if (isApiEnabled()) {
    const aiResult = await callAI(text, tone);
    if (aiResult && aiResult.suggestions.length >= 2) {
      return aiResult;
    }
  }

  // AI 不可用则用本地引擎
  const localA = analyze(text);
  if (!localA) return null;

  const localAnalysis = getAnalysis(localA.scenarioId, tone, localA.isUnknown);
  const localSuggestions = generateSuggestions(localA, tone);

  return {
    analysis: localAnalysis,
    suggestions: localSuggestions,
    source: "local",
  };
}
