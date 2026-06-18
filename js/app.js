// ============================================================
// 聊天助手 — 主逻辑
// ============================================================

const $ = s => document.querySelector(s);

const dom = {
  toneChips: $("#tone-chips"),
  contextInput: $("#context-input"),
  clearBtn: $("#clear-btn"),
  sceneHint: $("#scene-hint"),
  analyzeBtn: $("#analyze-btn"),
  loading: $("#loading"),
  results: $("#results"),
  emptyState: $("#empty-state"),
  analysisBody: $("#analysis-body"),
  suggestionsList: $("#suggestions-list"),
  toast: $("#toast"),
  // Settings
  settingsToggle: $("#settings-toggle"),
  settingsPanel: $("#settings-panel"),
  apiKeyInput: $("#api-key-input"),
  apiEndpointInput: $("#api-endpoint-input"),
  apiModelInput: $("#api-model-input"),
  apiSaveBtn: $("#api-save-btn"),
  apiDisableBtn: $("#api-disable-btn"),
  apiStatus: $("#api-status"),
  engineStatus: $("#engine-status"),
};

let currentTone = "warm";
let currentAnalysis = null;

// ---- Init settings ----
const cfg = getConfig();
if (cfg.apiKey) dom.apiKeyInput.value = cfg.apiKey;
dom.apiEndpointInput.value = cfg.endpoint || "https://api.deepseek.com/v1/chat/completions";
dom.apiModelInput.value = cfg.model || "deepseek-chat";
updateEngineStatus();

// ---- Tone selection ----
dom.toneChips.addEventListener("click", e => {
  const chip = e.target.closest(".tone-chip");
  if (!chip) return;
  dom.toneChips.querySelectorAll(".tone-chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  currentTone = chip.dataset.tone;
  // Regenerate if already have analysis
  if (currentAnalysis) {
    renderSuggestions(currentAnalysis, currentTone);
  }
});

// ---- Input events ----
dom.contextInput.addEventListener("input", () => {
  const val = dom.contextInput.value.trim();
  dom.clearBtn.style.display = val ? "flex" : "none";

  if (val) {
    const detection = analyze(val);
    if (detection && !detection.isUnknown) {
      const s = SCENARIOS.find(s => s.id === detection.scenarioId);
      dom.sceneHint.textContent = "检测到: " + (SCENARIOS.find(s => s.id === detection.scenarioId)?.keywords.slice(0,3).join(" · ") || "");
    } else if (val.length > 5) {
      dom.sceneHint.textContent = "将根据对话内容综合建议";
    } else {
      dom.sceneHint.textContent = "";
    }
  } else {
    dom.sceneHint.textContent = "";
  }
});

dom.clearBtn.addEventListener("click", () => {
  dom.contextInput.value = "";
  dom.clearBtn.style.display = "none";
  dom.sceneHint.textContent = "";
  dom.results.style.display = "none";
  dom.emptyState.style.display = "block";
  currentAnalysis = null;
});

// ---- Analyze ----
dom.analyzeBtn.addEventListener("click", async () => {
  const text = dom.contextInput.value.trim();
  if (!text) {
    shakeInput();
    return;
  }

  currentAnalysis = null;

  // Show loading
  dom.loading.style.display = "block";
  dom.results.style.display = "none";
  dom.emptyState.style.display = "none";
  dom.analyzeBtn.disabled = true;

  // Use smart engine (AI if available, local fallback)
  const result = await smartAnalyze(text, currentTone);

  dom.loading.style.display = "none";
  dom.results.style.display = "block";
  dom.analyzeBtn.disabled = false;

  if (!result || result.suggestions.length === 0) {
    dom.analysisBody.textContent = "未能生成建议，请换个说法试试。";
    dom.suggestionsList.innerHTML = "";
    dom.results.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  currentAnalysis = result;

  // Render
  dom.analysisBody.textContent = result.analysis;
  renderSuggestionCards(result.suggestions, currentTone);
  updateEngineStatus(result.source);

  // Scroll to results
  dom.results.scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---- Render suggestions ----
function renderSuggestionCards(suggestions, tone) {
  dom.suggestionsList.innerHTML = "";
  suggestions.forEach((text, i) => {
    if (!text || !text.trim()) return;
    const card = document.createElement("div");
    card.className = "suggestion-card";
    card.innerHTML = `
      <div class="sugg-text">${escapeHTML(text)}</div>
      <div class="sugg-meta">
        <span class="sugg-tag">${TONES[tone].emoji} ${TONES[tone].name}</span>
        <button class="copy-btn" data-text="${escapeAttr(text)}">📋 复制</button>
      </div>
    `;
    dom.suggestionsList.appendChild(card);
  });

  // Copy button events
  dom.suggestionsList.querySelectorAll(".copy-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      copyToClipboard(btn.dataset.text);
      showToast("已复制到剪贴板");
    });
  });
}

// ---- Examples ----
document.querySelectorAll(".example-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    dom.contextInput.value = btn.dataset.text;
    dom.clearBtn.style.display = "flex";
    dom.emptyState.style.display = "none";
    dom.contextInput.focus();
    // Trigger input event
    dom.contextInput.dispatchEvent(new Event("input"));
  });
});

// ---- Utilities ----
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function copyToClipboard(text) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.remove("hidden");
  clearTimeout(dom.toast._timeout);
  dom.toast._timeout = setTimeout(() => dom.toast.classList.add("hidden"), 2000);
}

function shakeInput() {
  dom.contextInput.style.borderColor = "#ef4444";
  setTimeout(() => { dom.contextInput.style.borderColor = ""; }, 600);
  dom.contextInput.focus();
}

// ---- Settings ----
dom.settingsToggle.addEventListener("click", () => {
  dom.settingsPanel.classList.toggle("hidden");
});

dom.apiSaveBtn.addEventListener("click", () => {
  const key = dom.apiKeyInput.value.trim();
  if (!key) {
    dom.apiStatus.textContent = "请填入 API Key";
    dom.apiStatus.style.color = "#ef4444";
    return;
  }
  updateConfig({
    apiKey: key,
    endpoint: dom.apiEndpointInput.value.trim() || "https://api.deepseek.com/v1/chat/completions",
    model: dom.apiModelInput.value.trim() || "deepseek-chat",
    enabled: true,
  });
  dom.apiStatus.textContent = "AI 引擎已启用 🧠 分析更精准";
  dom.apiStatus.style.color = "#10b981";
  updateEngineStatus();
  dom.settingsPanel.classList.add("hidden");
});

dom.apiDisableBtn.addEventListener("click", () => {
  updateConfig({ enabled: false });
  dom.apiStatus.textContent = "已切回本地引擎";
  dom.apiStatus.style.color = "#94a3b8";
  updateEngineStatus();
});

function updateEngineStatus(source) {
  if (isApiEnabled()) {
    const label = source === "ai" ? "🤖 AI 引擎 · DeepSeek" : "📦 本地引擎 (AI 可用但本次未调用)";
    dom.engineStatus.textContent = label;
  } else {
    dom.engineStatus.textContent = "📦 本地引擎 · 可离线使用 · 点上方设置接入 AI";
  }
}

// ---- Init ----
dom.clearBtn.style.display = "none";
// Restore API config display
const savedCfg = getConfig();
if (savedCfg.enabled) {
  dom.apiStatus.textContent = savedCfg.apiKey ? "AI 引擎已配置 🧠" : "";
  dom.apiStatus.style.color = "#10b981";
}

// Register service worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
