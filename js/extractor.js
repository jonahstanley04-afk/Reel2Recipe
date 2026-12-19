/**
 * Multi-source recipe extraction, URL fetching, Google AI Studio Gemini API,
 * and automatic AI dish thumbnail generation.
 */

import { autoCategorizeRecipe, CATEGORY_GROUPS, matchCuratedPhoto, normalizeCategories } from './categories.js';
import { parseIngredientLine } from './scaler.js';

function findExternalUrlInText(text) {
  if (!text) return '';
  const matches = String(text).match(/(?:https?:\/\/|www\.)[^\s<>"')\]\}]+/gi) || [];
  const socialHosts = [
    'instagram.com',
    'instagr.am',
    'facebook.com',
    'fb.watch',
    'fb.com',
    'tiktok.com',
    'youtube.com',
    'youtu.be',
  ];
  for (const raw of matches) {
    let clean = raw.replace(/[.,;:!?]+$/, '');
    if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
    try {
      const host = new URL(clean).hostname.toLowerCase();
      if (host && !socialHosts.some((d) => host.includes(d))) return clean;
    } catch {
      // ignore invalid URL
    }
  }
  return '';
}

function hasActualRecipeContent(text) {
  if (!text || text.length < 160) return false;
  const hasMeasurements =
    /\b(\d+\s*(?:tbsp|tsp|cups?|g|kg|ml|oz|lbs?|cloves?)|ingredients?|instructions?|directions?|steps?)\b/i.test(
      text
    );
  const lineCount = text.split('\n').filter((l) => l.trim().length > 4).length;
  return hasMeasurements && lineCount >= 5;
}

export function detectSource(url) {
  if (!url || !url.trim()) return { platform: 'Note', host: '' };
  const lower = url.toLowerCase();
  let host = '';
  try {
    host = new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    host = '';
  }
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) {
    return { platform: 'Instagram', host: host || 'instagram.com' };
  }
  if (lower.includes('facebook.com') || lower.includes('fb.watch') || lower.includes('fb.com')) {
    return { platform: 'Facebook', host: host || 'facebook.com' };
  }
  return { platform: 'Web', host: host || 'Online Recipe' };
}

/**
 * Fetch metadata / JSON-LD structured recipe via our local Python server endpoint.
 * Skips immediately on static hosts (like GitHub Pages) to avoid wasted round-trips.
 */
export async function fetchUrlFromServer(url) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const isLocalHost =
    location.hostname === '127.0.0.1' ||
    location.hostname === 'localhost' ||
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
  if (!isLocalHost) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch('/api/fetch-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Fetch helper with AbortController timeout so Gemini API calls (Test Key, Crave AI, Extract)
 * never hang indefinitely on slow/unreachable networks.
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out — check your internet connection or API key.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeRecipeTitle(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Saved Recipe';
  // Convert shouting ALL-CAPS titles to clean Title Case
  if (s.length >= 6 && s === s.toUpperCase() && /[A-Z]/.test(s)) {
    return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return s;
}

/**
 * Cached live model discovery per API key so we NEVER fail on deprecated/retired model IDs.
 * Also tracks temporarily rate-limited (HTTP 429) models so we automatically roll over to Flash-Lite.
 */
const discoveredModelsCache = new Map();
const rateLimitedUntil = new Map(); // modelId -> timestamp ms

export async function discoverGeminiModels(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) return { textModels: [], imageModels: [] };
  if (discoveredModelsCache.has(key)) return discoveredModelsCache.get(key);

  const sessKey = `r2r_models_${key.slice(-8)}`;
  try {
    const cached = sessionStorage.getItem(sessKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.textModels?.length) {
        discoveredModelsCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  try {
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=100`,
      {},
      10000
    );
    if (!res.ok) return { textModels: [], imageModels: [] };
    const data = await res.json();
    const all = Array.isArray(data.models) ? data.models : [];

    const textModels = [];
    const imageModels = [];

    for (const m of all) {
      const id = String(m.name || '').replace(/^models\//, '');
      const methods = m.supportedGenerationMethods || [];
      if (!methods.includes('generateContent')) continue;
      const lower = id.toLowerCase();

      if (lower.includes('image') || lower.includes('nano-banana')) {
        imageModels.push({ id, displayName: m.displayName || id });
      } else if (
        lower.startsWith('gemini-') &&
        !lower.includes('embedding') &&
        !lower.includes('tts') &&
        !lower.includes('audio') &&
        !lower.includes('aqa') &&
        !lower.includes('vision-only')
      ) {
        textModels.push({ id, displayName: m.displayName || id });
      }
    }

    // Score text models: prefer newest active flash / non-deprecated models first
    const scoreText = (id) => {
      const l = id.toLowerCase();
      let s = 0;
      if (l === 'gemini-flash-latest') s += 100;
      if (l.includes('flash')) s += 40;
      if (l.includes('pro')) s += 20;
      const ver = l.match(/gemini-(\d+(?:\.\d+)?)/);
      if (ver) s += parseFloat(ver[1]) * 15;
      if (l.includes('lite')) s -= 6;
      if (l.includes('exp') || l.includes('preview')) s -= 4;
      if (l.includes('1.0') || l.includes('1.5') || l.includes('2.0')) s -= 50;
      return s;
    };

    const scoreImage = (id) => {
      const l = id.toLowerCase();
      let s = 0;
      if (l.includes('nano-banana-3')) s += 120;
      else if (l.includes('nano-banana')) s += 90;
      if (l.includes('flash-image')) s += 70;
      const ver = l.match(/(\d+(?:\.\d+)?)/);
      if (ver) s += parseFloat(ver[1]) * 10;
      return s;
    };

    textModels.sort((a, b) => scoreText(b.id) - scoreText(a.id));
    imageModels.sort((a, b) => scoreImage(b.id) - scoreImage(a.id));

    const result = { textModels, imageModels };
    discoveredModelsCache.set(key, result);
    try {
      sessionStorage.setItem(sessKey, JSON.stringify(result));
    } catch {
      // ignore
    }
    return result;
  } catch {
    return { textModels: [], imageModels: [] };
  }
}

/**
 * Resolve an ordered list of candidate Gemini text model IDs to try for this API key.
 * - 'auto': Standard Flash first -> automatically rolls over to Flash-Lite if quota/limit is hit
 * - 'auto-lite' (or preferLite): Flash-Lite first for maximum free token quota & speed -> Flash fallback
 */
async function resolveTextModelCandidates(apiKey, preferredModel = 'auto', { preferLite = false } = {}) {
  const { textModels } = await discoverGeminiModels(apiKey);
  const discoveredIds = textModels.map((m) => m.id);
  const liteIds = discoveredIds.filter((id) => id.toLowerCase().includes('lite'));
  const standardIds = discoveredIds.filter((id) => !id.toLowerCase().includes('lite'));
  const candidates = [];

  const useLiteFirst = preferLite || preferredModel === 'auto-lite';

  if (preferredModel && preferredModel !== 'auto' && preferredModel !== 'auto-lite') {
    if (!discoveredIds.length || discoveredIds.includes(preferredModel)) {
      candidates.push(preferredModel);
    }
  }

  const ordered = useLiteFirst
    ? [...liteIds, 'gemini-flash-lite-latest', ...standardIds]
    : [...standardIds, ...liteIds, 'gemini-flash-lite-latest'];

  for (const id of ordered) {
    if (id && !candidates.includes(id)) candidates.push(id);
  }

  // Safe static fallbacks if list endpoint was blocked
  for (const fb of [
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-3-flash-preview',
    'gemini-pro-latest',
  ]) {
    if (!candidates.includes(fb)) candidates.push(fb);
  }

  // Push any currently rate-limited models to the back so we skip straight to Flash-Lite
  const now = Date.now();
  const ready = candidates.filter((id) => (rateLimitedUntil.get(id) || 0) <= now);
  const cooling = candidates.filter((id) => (rateLimitedUntil.get(id) || 0) > now);
  return [...ready, ...cooling].slice(0, 6);
}

/**
 * Call Gemini generateContent with automatic model discovery, low-latency thinkingBudget:0,
 * and automatic rollover to Flash-Lite on 429 quota/rate limits or 404 deprecated model errors.
 */
async function callGeminiGenerate({ apiKey, preferredModel = 'auto', body, fastMode = true, preferLite = false }) {
  const candidates = await resolveTextModelCandidates(apiKey, preferredModel, { preferLite });
  let lastErr = new Error('No Gemini model available');

  const withFastThinking = (rawBody) => {
    if (!fastMode) return rawBody;
    return {
      ...rawBody,
      generationConfig: {
        ...(rawBody.generationConfig || {}),
        thinkingConfig: { thinkingBudget: 0 },
      },
    };
  };

  for (const modelId of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelId
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    // Try fast low-latency config first; if model rejects thinkingConfig, retry cleanly without it
    const attempts = fastMode ? [withFastThinking(body), body] : [body];
    for (let a = 0; a < attempts.length; a++) {
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(attempts[a]),
          },
          22000
        );
        if (res.ok) {
          return { data: await res.json(), modelUsed: modelId };
        }
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.error?.message || `HTTP ${res.status}`;
        lastErr = new Error(msg);
        // If thinkingConfig wasn't supported on this model, try attempt 2 (without thinkingConfig)
        if (a === 0 && /thinking|budget|unknown name/i.test(msg)) continue;
        const isQuotaOrOverload =
          res.status === 429 ||
          res.status === 503 ||
          /quota|rate.?limit|resource.?exhausted|too many requests|overloaded/i.test(msg);
        if (isQuotaOrOverload) {
          // Put this model on a 5-min cooldown and automatically roll over to Flash-Lite
          rateLimitedUntil.set(modelId, Date.now() + 5 * 60 * 1000);
          break;
        }
        const isModelIssue =
          res.status === 404 ||
          res.status === 400 ||
          /no longer available|not found|deprecated|not supported/i.test(msg);
        if (!isModelIssue) throw lastErr;
        break;
      } catch (err) {
        lastErr = err;
        break;
      }
    }
  }
  throw lastErr;
}

/**
 * Verify a Google AI Studio API key against Gemini & auto-discover active models.
 */
export async function testGeminiApiKey(apiKey, model = 'auto') {
  const key = String(apiKey || '').trim();
  if (!key) return { ok: false, message: 'Enter a Google AI Studio API key first.', models: [] };

  discoveredModelsCache.delete(key);
  const discovered = await discoverGeminiModels(key);
  try {
    const { modelUsed } = await callGeminiGenerate({
      apiKey: key,
      preferredModel: model,
      body: {
        contents: [{ parts: [{ text: 'Reply with just the word OK.' }] }],
        generationConfig: { maxOutputTokens: 8 },
      },
    });
    return {
      ok: true,
      message: `Connected! Using active model: ${modelUsed}`,
      modelUsed,
      models: discovered.textModels,
    };
  } catch (err) {
    return {
      ok: false,
      message: err.message || 'Could not connect with this API key.',
      models: discovered.textModels,
    };
  }
}

/**
 * Compress an image (Blob / base64 data URL) via canvas so it fits comfortably in localStorage.
 */
export function compressDataUrl(dataUrl, maxWidth = 640, quality = 0.78) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / (img.width || maxWidth));
      const w = Math.max(1, Math.round((img.width || maxWidth) * scale));
      const h = Math.max(1, Math.round((img.height || 400) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      try {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Generate an appetizing food photograph thumbnail using the user's Google AI Studio API key.
 * Tries Gemini native image generation (`gemini-2.5-flash-image`), then falls back to Imagen 3.
 */
export async function generateRecipeThumbnail({ title, ingredients = [], imagePrompt = '', apiKey }) {
  const key = String(apiKey || '').trim();
  if (!key) return null;

  const topIngs = (ingredients || [])
    .slice(0, 5)
    .map((i) => (typeof i === 'string' ? i : i.item))
    .filter(Boolean)
    .join(', ');

  const prompt =
    imagePrompt?.trim() ||
    `Appetizing overhead food photography of "${title}"${
      topIngs ? ` featuring ${topIngs}` : ''
    }, served on dark matte ceramic plate on a warm dark wooden table, moody soft restaurant lighting, crisp editorial cookbook shot, no text, no watermark.`;

  // Attempt 1: Dynamically discovered active image models + safe fallbacks
  const { imageModels } = await discoverGeminiModels(key);
  const geminiModels = [
    ...imageModels.map((m) => m.id),
    'gemini-nano-banana-3',
    'gemini-nano-banana-2.1',
    'gemini-3.1-flash-image',
    'gemini-2.5-flash-image',
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);

  for (const model of geminiModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        key
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
      const inline = imgPart?.inlineData || imgPart?.inline_data;
      if (inline?.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return await compressDataUrl(`data:${mime};base64,${inline.data}`);
      }
    } catch {
      // Try next fallback
    }
  }

  // Attempt 2: Imagen 3 via Google AI Studio
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(
      key
    )}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: '4:3' },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      if (b64) {
        return await compressDataUrl(`data:image/jpeg;base64,${b64}`);
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * Local fallback parser (works offline or without an API key)
 */
export function parseRecipeLocally({ url, caption, sourceInfo, fetchedMeta }) {
  const { platform, host } = sourceInfo || detectSource(url);
  const structured = fetchedMeta?.structuredRecipe;

  // If server extracted schema.org/Recipe JSON-LD directly from an online recipe site
  if (structured && structured.ingredients?.length) {
    const ingredients = structured.ingredients.map(parseIngredientLine);
    const steps = structured.steps?.length
      ? structured.steps
      : ['Follow the steps on the original recipe page or edit to customize.'];
    const categories = autoCategorizeRecipe({
      title: structured.title,
      ingredients,
      steps,
      tags: structured.keywords || [],
    });
    const base = {
      id: 'r-' + Date.now(),
      title: structured.title || 'Online Recipe',
      sourcePlatform: platform,
      sourceHost: host,
      sourceUrl: url || '',
      prepTime: structured.prepTime || '10m',
      cookTime: structured.cookTime || '20m',
      servings: String(structured.servings || '2'),
      categories,
      customCategoryIds: [],
      tags: (structured.keywords || []).slice(0, 5),
      ingredients,
      steps,
      tips: structured.description ? structured.description.slice(0, 180) : '',
      thumbnailUrl: structured.image || fetchedMeta?.image || '',
      thumbnailSource: structured.image || fetchedMeta?.image ? 'extracted' : 'curated',
      isFavorite: false,
      createdAt: Date.now(),
    };
    if (!base.thumbnailUrl) {
      base.thumbnailUrl = matchCuratedPhoto(base);
    }
    return base;
  }

  const combinedText = [caption, fetchedMeta?.title, fetchedMeta?.description, fetchedMeta?.textSnippet]
    .filter(Boolean)
    .join('\n')
    .trim();

  if (!combinedText) {
    const base = {
      id: 'r-' + Date.now(),
      title: `Saved ${platform === 'Web' ? host || 'Web' : platform} Recipe`,
      sourcePlatform: platform,
      sourceHost: host,
      sourceUrl: url || '',
      prepTime: '10m',
      cookTime: '15m',
      servings: '2',
      categories: autoCategorizeRecipe({ title: 'Quick Meal', ingredients: [], steps: [] }),
      customCategoryIds: [],
      tags: [platform, 'Draft'],
      ingredients: [
        { amount: '', item: 'Paste the Reel caption or tap Edit to fill in ingredients' },
      ],
      steps: [
        'Open the original link, copy the caption or recipe notes, and tap Edit to save them here.',
      ],
      tips: 'Instagram & Facebook restrict direct scraping. Paste the Reel caption or add your Google AI Studio key in Settings for automatic formatting and photo generation.',
      thumbnailUrl: fetchedMeta?.image || '',
      thumbnailSource: fetchedMeta?.image ? 'extracted' : 'curated',
      isFavorite: false,
      isDraftOnly: true,
      createdAt: Date.now(),
    };
    if (!base.thumbnailUrl) base.thumbnailUrl = matchCuratedPhoto(base);
    return base;
  }

  const lines = combinedText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const tags = [];
  const tagMatches = combinedText.match(/#[a-zA-Z0-9_]+/g) || [];
  tagMatches.slice(0, 6).forEach((t) => {
    const clean = t.replace('#', '');
    if (!tags.includes(clean)) tags.push(clean);
  });

  let servings = '2';
  const servingsMatch = combinedText.match(/(?:serves|servings|yield|makes)[:\s]*(\d+)/i);
  if (servingsMatch) servings = servingsMatch[1];

  let prepTime = '10m';
  let cookTime = '15m';
  const prepMatch = combinedText.match(/prep(?:\s*time)?[:\s]*(\d+\s*(?:mins?|minutes?|m|hrs?|hours?|h))/i);
  const cookMatch = combinedText.match(/cook(?:\s*time)?[:\s]*(\d+\s*(?:mins?|minutes?|m|hrs?|hours?|h))/i);
  const totalMatch = combinedText.match(/(\d+)\s*mins?\b/i);
  if (prepMatch) prepTime = prepMatch[1].replace(/minutes?/i, 'm').replace(/mins?/i, 'm').replace(/\s+/g, '');
  if (cookMatch) cookTime = cookMatch[1].replace(/minutes?/i, 'm').replace(/mins?/i, 'm').replace(/\s+/g, '');
  else if (!prepMatch && totalMatch) cookTime = `${totalMatch[1]}m`;

  const title =
    (lines[0] || 'Saved Recipe')
      .replace(/[#]+/g, '')
      .replace(/\(\d+\s*mins?!?\)/i, '')
      .trim()
      .slice(0, 80) || 'Saved Recipe';

  const ingredients = [];
  const steps = [];
  let tips = '';
  let mode = 'intro';

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^#\w+/.test(line) && line.split(/\s+/).every((w) => w.startsWith('#'))) continue;
    if (/^(serves|servings|yield|prep time|cook time)[:\s]/i.test(line)) continue;

    if (/^(ingredients|what you need|you'll need|shopping list)\b/i.test(line)) {
      mode = 'ingredients';
      continue;
    }
    if (/^(instructions|steps|directions|method|how to make|preparation)\b/i.test(line)) {
      mode = 'steps';
      continue;
    }
    if (/^(tip|chef'?s tip|note):/i.test(line)) {
      tips = line.replace(/^(tip|chef'?s tip|note):\s*/i, '');
      continue;
    }

    if (mode === 'ingredients' || (mode === 'intro' && /^[-•*]\s+/.test(line))) {
      ingredients.push(parseIngredientLine(line));
    } else if (mode === 'steps' || /^\d+[.)]\s+/.test(line)) {
      steps.push(line.replace(/^\d+[.)]\s+/, '').trim());
    }
  }

  if (ingredients.length === 0) {
    ingredients.push({ amount: '', item: 'Review notes and edit ingredients as needed.' });
  }
  if (steps.length === 0) {
    steps.push('Follow the steps from the original post or tap Edit to add directions.');
  }

  const categories = autoCategorizeRecipe({ title, ingredients, steps, tags });
  const recipe = {
    id: 'r-' + Date.now(),
    title,
    sourcePlatform: platform,
    sourceHost: host,
    sourceUrl: url || '',
    prepTime,
    cookTime,
    servings,
    categories,
    customCategoryIds: [],
    tags: tags.length ? tags : [platform],
    ingredients,
    steps,
    tips,
    thumbnailUrl: fetchedMeta?.image || '',
    thumbnailSource: fetchedMeta?.image ? 'extracted' : 'curated',
    isFavorite: false,
    createdAt: Date.now(),
  };
  if (!recipe.thumbnailUrl) recipe.thumbnailUrl = matchCuratedPhoto(recipe);
  return recipe;
}

/**
 * Prepare a user-selected Reel video / screen recording for Gemini Multimodal.
 * - <= 12 MB: fast base64 inlineData
 * - > 12 MB (up to 50 MB): Gemini Files API resumable upload + poll until ACTIVE
 */
async function prepareVideoPartForGemini(file, apiKey, onStatus = () => {}) {
  const mimeType = file.type && file.type.startsWith('video/') ? file.type : 'video/mp4';
  const sizeMB = file.size / (1024 * 1024);

  if (sizeMB > 55) {
    const e = new Error('Video is over 55 MB. Trim the screen recording to the recipe portion and try again.');
    e.isUnreadable = true;
    throw e;
  }

  // Fast inline path for short Reels (<= 12 MB)
  if (sizeMB <= 12) {
    onStatus('Sending video to Gemini to watch & transcribe...');
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const res = String(r.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      r.onerror = () => reject(new Error('Could not read video file.'));
      r.readAsDataURL(file);
    });
    return { inlineData: { mimeType, data: base64 } };
  }

  // Gemini Files API resumable upload for larger Reels (12–55 MB)
  onStatus('Uploading Reel video to Gemini...');
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(file.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: file.name || 'reel-video' } }),
    }
  );
  if (!startRes.ok) {
    throw new Error(`Video upload init failed (${startRes.status})`);
  }
  const uploadUrl = startRes.headers.get('X-Goog-Upload-URL') || startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Could not start Gemini video upload.');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(file.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: file,
  });
  if (!uploadRes.ok) {
    throw new Error(`Video upload failed (${uploadRes.status})`);
  }
  const uploaded = await uploadRes.json();
  let fileInfo = uploaded.file || uploaded;
  const fileName = fileInfo.name;
  let fileUri = fileInfo.uri;

  // Poll until Gemini finishes processing video frames & audio
  onStatus('Gemini is processing video & audio...');
  for (let i = 0; i < 20; i++) {
    if (fileInfo.state === 'ACTIVE') break;
    if (fileInfo.state === 'FAILED') {
      throw new Error('Gemini could not process this video format. Try MP4 or a shorter clip.');
    }
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`
    );
    if (pollRes.ok) {
      fileInfo = await pollRes.json();
      if (fileInfo.uri) fileUri = fileInfo.uri;
    }
  }
  if (!fileUri) throw new Error('Uploaded video URI missing.');
  return { fileData: { mimeType, fileUri } };
}

/**
 * Fast extraction: gets ingredients, steps & instant local categories first so the user
 * sees their recipe right away! Supports URLs, pasted captions, screenshots, AND Reel video uploads (Gemini Multimodal).
 */
export async function extractRecipe({
  url,
  caption,
  screenshots = [],
  videoFile = null,
  fetchedMeta: preFetchedMeta = null,
  apiKey,
  model = 'auto',
  autoGenThumb = true,
  onStatus = () => {},
}) {
  const sourceInfo = detectSource(url);
  let fetchedMeta = preFetchedMeta;

  if (!fetchedMeta && !videoFile && url && /^https?:\/\//i.test(url)) {
    const isLocalHost =
      location.hostname === '127.0.0.1' ||
      location.hostname === 'localhost' ||
      /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
    if (isLocalHost) {
      onStatus('Checking link...');
      fetchedMeta = await fetchUrlFromServer(url);
    }
  }

  const key = String(apiKey || '').trim();
  let recipe;

  // Instant fast-path: if the server already extracted complete schema.org/Recipe JSON-LD
  // (ingredients + steps) and the user didn't attach a video/screenshot, use it directly!
  // Zero latency and saves Gemini API tokens for Reels, videos, screenshots & Crave AI.
  const hasCompleteStructured = Boolean(
    !videoFile &&
      !screenshots.length &&
      fetchedMeta?.structuredRecipe?.ingredients?.length >= 2 &&
      fetchedMeta?.structuredRecipe?.steps?.length >= 2
  );

  if (hasCompleteStructured) {
    onStatus('Loaded structured recipe!');
    recipe = parseRecipeLocally({ url, caption, sourceInfo, fetchedMeta });
  } else if (key) {
    onStatus(
      videoFile
        ? 'Watching & transcribing video with Gemini AI...'
        : screenshots.length
        ? 'Reading screenshot(s) with Gemini Vision...'
        : 'Extracting recipe with Gemini AI...'
    );
    try {
      recipe = await extractWithGemini({
        url,
        caption,
        screenshots,
        videoFile,
        sourceInfo,
        fetchedMeta,
        apiKey: key,
        model,
        onStatus,
      });
    } catch (err) {
      if (err?.isUnreadable) throw err;
      const hasLocalText = Boolean(caption || fetchedMeta?.structuredRecipe || fetchedMeta?.textSnippet);
      if (!hasLocalText) {
        const e = new Error(
          `Could not extract from that link (${err.message || 'network/bot block'}). Paste the recipe text or add a screenshot below!`
        );
        e.isUnreadable = true;
        throw e;
      }
      console.warn('Gemini extraction failed, falling back to local parser:', err);
      recipe = parseRecipeLocally({ url, caption, sourceInfo, fetchedMeta });
      recipe._fallbackNotice = `Gemini error (${err.message}) — parsed locally instead.`;
    }
  } else {
    if ((screenshots.length || videoFile) && !caption) {
      const e = new Error('Add your Google AI Studio API key in Settings so Gemini can watch videos or read screenshots.');
      e.isUnreadable = true;
      throw e;
    }
    onStatus('Structuring recipe...');
    recipe = parseRecipeLocally({ url, caption, sourceInfo, fetchedMeta });
  }

  // Show recipe IMMEDIATELY with extracted or dish-matched photo; flag background AI thumbnail if enabled
  const hasRealImage = recipe.thumbnailUrl && recipe.thumbnailSource === 'extracted';
  if (!recipe.thumbnailUrl) {
    recipe.thumbnailUrl = matchCuratedPhoto(recipe);
    recipe.thumbnailSource = 'curated';
  }
  recipe._needsBgThumb = Boolean(!hasRealImage && key && autoGenThumb);

  return recipe;
}

/**
 * Safely extract the first valid JSON object from a Gemini text response
 * (handles ```json fences and surrounding commentary from grounded tool calls).
 */
function parseJsonFromAiText(rawText) {
  const cleaned = String(rawText || '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    // Scan for balanced JSON object
    let depth = 0;
    let start = -1;
    let inStr = false;
    let escNext = false;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (escNext) {
        escNext = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        escNext = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (inStr) continue;
      if (ch === '{') {
        if (depth === 0) start = i;
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          try {
            return JSON.parse(cleaned.slice(start, i + 1));
          } catch {
            start = -1;
          }
        }
      }
    }
    return null;
  }
}

async function extractWithGemini({ url, caption, screenshots = [], videoFile = null, sourceInfo, fetchedMeta, apiKey, model, onStatus = () => {} }) {
  const sourcePayload = [];
  if (caption) sourcePayload.push(`User Caption / Notes:\n${caption}`);
  if (fetchedMeta?.structuredRecipe) {
    sourcePayload.push(`Extracted Page JSON-LD:\n${JSON.stringify(fetchedMeta.structuredRecipe)}`);
  } else if (fetchedMeta?.textSnippet || fetchedMeta?.description) {
    sourcePayload.push(
      `Fetched Page Title: ${fetchedMeta.title || ''}\nDescription: ${fetchedMeta.description || ''}\nPage Excerpt:\n${(
        fetchedMeta.textSnippet || ''
      ).slice(0, 5000)}`
    );
  }

  const externalInCaption = findExternalUrlInText(
    [caption, fetchedMeta?.description, fetchedMeta?.textSnippet].filter(Boolean).join('\n')
  );
  const linkedUrl = fetchedMeta?.linkedRecipeUrl || externalInCaption || '';
  const combinedScraped = [caption, fetchedMeta?.description, fetchedMeta?.textSnippet].filter(Boolean).join('\n');

  const hasDirectContent = Boolean(
    videoFile ||
      screenshots.length ||
      fetchedMeta?.structuredRecipe ||
      hasActualRecipeContent(combinedScraped)
  );
  const needsWebGrounding = Boolean((linkedUrl || url) && !hasDirectContent);
  const isSocial = !linkedUrl && (sourceInfo.platform === 'Instagram' || sourceInfo.platform === 'Facebook');

  const prompt = `Extract this recipe quickly and accurately as compact JSON (no markdown fences).
${
  videoFile
    ? 'WATCH AND LISTEN closely to the attached cooking video / Reel. Transcribe ALL spoken voiceover instructions, ingredients, quantities, cooking temperatures, and times, AND read ALL on-screen text overlays or captions shown throughout the video. Consolidate everything into a complete, clean, step-by-step recipe.'
    : ''
}
${
  screenshots.length
    ? 'Read ALL visible recipe text, ingredients, quantities, and steps from the attached screenshot(s).'
    : ''
}
${
  linkedUrl
    ? `IMPORTANT: The Reel caption links to an external recipe website (${linkedUrl}). Open and read THAT external recipe website to extract the full ingredients, quantities, and cooking steps!`
    : needsWebGrounding
    ? isSocial
      ? 'Search Google for this exact social media Reel URL or shortcode (and follow any external recipe blog link mentioned by the creator in its caption) to find the real ingredients and instructions. If the Reel is login-walled or not indexed and you CANNOT find its real recipe, DO NOT invent a recipe—return {"unreadable":true,"reason":"Instagram/Facebook blocked direct access to this Reel."}.'
      : 'Read the recipe webpage at the URL below and extract its real ingredients, quantities, and steps. If you cannot access the page, return {"unreadable":true,"reason":"Could not read this webpage directly."}.'
    : ''
}
Platform: ${sourceInfo.platform} | Reel/Source URL: ${url || 'None'}${linkedUrl ? ` | Linked Recipe Website: ${linkedUrl}` : ''}
${sourcePayload.join('\n\n') || (videoFile ? '(Watch and transcribe the attached cooking video.)' : screenshots.length ? '(Use the attached screenshot image(s).)' : '(No caption scraped — look up the URL above.)')}

Return ONLY valid JSON with keys:
{"unreadable":false,"reason":"","title":"","prepTime":"10m","cookTime":"15m","servings":"2","tags":[],"ingredients":[{"amount":"","item":""}],"steps":[""],"tips":""}`;

  // Build multimodal parts (text + optional Reel video + any attached screenshots)
  const parts = [{ text: prompt }];
  if (videoFile) {
    const videoPart = await prepareVideoPartForGemini(videoFile, apiKey, onStatus);
    parts.push(videoPart);
  }
  for (const dataUrl of screenshots.slice(0, 3)) {
    const m = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (m) {
      parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
    }
  }

  // Grounding strategy:
  // - Social Reels (IG/FB): use google_search directly (url_context is blocked by IG login walls)
  // - Online web recipes: try combined url_context + google_search first, then pure google_search
  //   if the site's bot/Cloudflare protection blocked url_context or returned empty ingredients/steps.
  let parsed = null;
  let lastReason = '';

  if (needsWebGrounding) {
    const targetUrl = linkedUrl || url;
    const slugHint = (() => {
      try {
        const u = new URL(targetUrl);
        return `${u.hostname.replace(/^www\./, '')} ${u.pathname.replace(/[-_/]+/g, ' ').trim()}`.trim();
      } catch {
        return targetUrl;
      }
    })();

    const toolSequence = isSocial
      ? [{ tools: [{ google_search: {} }], extraPrompt: '' }]
      : [
          { tools: [{ url_context: {} }, { google_search: {} }], extraPrompt: '' },
          {
            tools: [{ google_search: {} }],
            extraPrompt: `\n\nNOTE: Direct URL fetch was blocked by the website's bot filter. Use Google Search to look up "${slugHint}" (${targetUrl}) and extract its complete real ingredients with quantities and step-by-step cooking instructions.`,
          },
        ];

    for (const attempt of toolSequence) {
      try {
        const attemptParts = attempt.extraPrompt
          ? [{ text: prompt + attempt.extraPrompt }, ...parts.slice(1)]
          : parts;
        const res = await callGeminiGenerate({
          apiKey,
          preferredModel: model,
          body: { contents: [{ parts: attemptParts }], tools: attempt.tools },
        });
        const rawText = (res.data?.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join('\n')
          .trim();
        const candidate = parseJsonFromAiText(rawText);
        if (candidate && !candidate.unreadable && (candidate.ingredients?.length || candidate.steps?.length)) {
          parsed = candidate;
          break;
        }
        if (candidate?.reason) lastReason = candidate.reason;
      } catch (err) {
        lastReason = err?.message || lastReason;
      }
    }

    if (!parsed) {
      const e = new Error(
        isSocial
          ? "Instagram/Facebook hid this Reel behind a login wall. Tap 🎥 Upload Reel Video (a quick screen recording works!) so Gemini can watch & transcribe it, or tap Add Screenshot of the caption!"
          : lastReason ||
            'This recipe website blocked automated reading (Cloudflare / bot protection). Copy & paste the recipe text or add a screenshot below — Gemini will format it in seconds!'
      );
      e.isUnreadable = true;
      throw e;
    }
  } else {
    const standard = await callGeminiGenerate({
      apiKey,
      preferredModel: model,
      body: {
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json' },
      },
    });
    const rawText = (standard.data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('\n')
      .trim();
    if (!rawText) throw new Error('Empty AI response');
    parsed = parseJsonFromAiText(rawText);
    if (!parsed || parsed.unreadable || (!parsed.ingredients?.length && !parsed.steps?.length)) {
      const e = new Error(
        isSocial
          ? "Instagram/Facebook blocked direct reading of this Reel (it isn't publicly indexed). Tap 🎥 Upload Reel Video (e.g. a quick screen recording) so Gemini can watch & transcribe it, or tap Add Screenshot of the caption!"
          : parsed?.reason || 'Could not find recipe details on that link. Try uploading a video/screenshot or pasting the recipe text!'
      );
      e.isUnreadable = true;
      throw e;
    }
  }
  const ingredients = Array.isArray(parsed.ingredients)
    ? parsed.ingredients.map((i) => ({ amount: String(i.amount || '').trim(), item: String(i.item || '').trim() })).filter((i) => i.item)
    : [];
  const steps = Array.isArray(parsed.steps) ? parsed.steps.map((s) => String(s || '').trim()).filter(Boolean) : [];
  const categories = autoCategorizeRecipe({
    title: parsed.title,
    ingredients,
    steps,
    tags: parsed.tags || [],
    existing: normalizeCategories(parsed.categories || {}),
  });

  const extractedImg = fetchedMeta?.structuredRecipe?.image || fetchedMeta?.image || '';

  return {
    id: 'r-' + Date.now(),
    title: normalizeRecipeTitle(parsed.title || 'Saved Recipe'),
    sourcePlatform: sourceInfo.platform,
    sourceHost: sourceInfo.host,
    sourceUrl: url || '',
    prepTime: String(parsed.prepTime || '10m').trim(),
    cookTime: String(parsed.cookTime || '15m').trim(),
    servings: String(parsed.servings || '2').trim(),
    categories,
    customCategoryIds: [],
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 6) : [sourceInfo.platform],
    ingredients,
    steps,
    tips: String(parsed.tips || '').trim(),
    imagePrompt: String(parsed.imagePrompt || '').trim(),
    thumbnailUrl: extractedImg,
    thumbnailSource: extractedImg ? 'extracted' : 'curated',
    isFavorite: false,
    isDraftOnly: !caption && !fetchedMeta?.structuredRecipe,
    createdAt: Date.now(),
  };
}

/**
 * Background AI categorization pass — refines Protein, Dish/Base, Meal, Season,
 * Served Hot/Cold, and tags silently while the user is already viewing the recipe!
 */
export async function enrichCategoriesWithGemini({ recipe, apiKey, model = 'auto' }) {
  const key = String(apiKey || '').trim();
  if (!key || !recipe) return null;

  const taxonomySpec = CATEGORY_GROUPS.map((g) => `${g.key}: [${g.options.join(', ')}]`).join('\n');
  const prompt = `Classify this recipe into the exact categories below. Return ONLY valid JSON:
{"categories":{"protein":[],"dish":[],"meal":[],"season":[],"temperature":[]},"tags":[]}

Title: ${recipe.title}
Ingredients: ${(recipe.ingredients || []).map((i) => i.item).slice(0, 12).join(', ')}
Options:
${taxonomySpec}`;

  try {
    const { data } = await callGeminiGenerate({
      apiKey: key,
      preferredModel: model,
      preferLite: true,
      body: {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      },
    });
    const raw = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n');
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    const merged = autoCategorizeRecipe({
      title: recipe.title,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      tags: Array.isArray(parsed.tags) ? parsed.tags : recipe.tags,
      existing: normalizeCategories(parsed.categories || {}),
    });
    return {
      categories: merged,
      tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags.slice(0, 6) : recipe.tags,
    };
  } catch {
    return null;
  }
}

/**
 * Parse total minutes from prep + cook strings for time filtering.
 */
function parseMinutes(str) {
  if (!str) return 0;
  let total = 0;
  const h = String(str).match(/(\d+)\s*h/i);
  const m = String(str).match(/(\d+)\s*m/i);
  if (h) total += parseInt(h[1], 10) * 60;
  if (m) total += parseInt(m[1], 10);
  if (!h && !m) {
    const n = String(str).match(/(\d+)/);
    if (n) total += parseInt(n[1], 10);
  }
  return total;
}

/**
 * Local fallback drink & side pairings based on recipe categories.
 */
function localPairingsFor(recipe) {
  const cats = recipe?.categories || {};
  const proteins = (cats.protein || []).map((x) => x.toLowerCase());
  const meals = (cats.meal || []).map((x) => x.toLowerCase());
  const dishes = (cats.dish || []).map((x) => x.toLowerCase());
  const title = (recipe?.title || '').toLowerCase();

  if (meals.includes('dessert') || /tiramisu|cake|chocolate|sweet|cookie|brownie/.test(title)) {
    return {
      drinks: [
        { name: 'Espresso Martini or Amaro', type: 'Alcoholic', note: 'Echoes roasted coffee and balances sweetness.' },
        { name: 'Iced Vanilla Cold Brew or Mint Tea', type: 'Non-Alcoholic', note: 'Crisp finish that cuts through rich cream.' },
      ],
      sides: ['Fresh macerated berries', 'Crisp biscotti or toasted hazelnuts'],
    };
  }
  if (proteins.includes('seafood') || /salmon|shrimp|fish|prawn/.test(title)) {
    return {
      drinks: [
        { name: 'Crisp Sauvignon Blanc or Dry Riesling', type: 'Alcoholic', note: 'Bright citrus acidity lifts savory-sweet glazes.' },
        { name: 'Sparkling Yuzu or Ginger Lime Soda', type: 'Non-Alcoholic', note: 'Zesty bubbles refresh the palate between bites.' },
      ],
      sides: ['Smashed cucumber sesame salad', 'Charred broccolini with chili oil'],
    };
  }
  if (dishes.includes('pasta dish') || /pasta|tuscan|creamy|alfredo|penne/.test(title)) {
    return {
      drinks: [
        { name: 'Pinot Grigio or Light Chianti', type: 'Alcoholic', note: 'Cuts through rich cream and complements herbs & garlic.' },
        { name: 'Blood Orange Pellegrino with Rosemary', type: 'Non-Alcoholic', note: 'Bright citrus bitterness pairs cleanly with creamy sauces.' },
      ],
      sides: ['Warm crusty garlic bread', 'Simple rocket & shaved parmesan salad with lemon'],
    };
  }
  if (proteins.includes('beef') || proteins.includes('lamb')) {
    return {
      drinks: [
        { name: 'Medium-Bodied Shiraz or Malbec', type: 'Alcoholic', note: 'Rich dark fruit stands up to seared savory flavors.' },
        { name: 'Spiced Pomegranate & Rosemary Fizz', type: 'Non-Alcoholic', note: 'Tannic fruit depth mimics red wine.' },
      ],
      sides: ['Crispy herb roasted potatoes', 'Charred green beans with garlic'],
    };
  }
  return {
    drinks: [
      { name: 'Chilled Dry Rosé or Crisp Lager', type: 'Alcoholic', note: 'Versatile, refreshing, and food-friendly.' },
      { name: 'Cucumber Mint Sparkling Water with Lime', type: 'Non-Alcoholic', note: 'Clean, bright contrast for any weeknight meal.' },
    ],
    sides: ['Warm toasted flatbread', 'Crisp garden salad with lemon vinaigrette'],
  };
}

/**
 * "I Don't Know What I Feel Like" — matches user's mood & constraints against their saved recipes,
 * plus generates tailored drink & side pairings using the user's Google AI Studio API key
 * (or smart local matching if no API key is saved yet).
 */
export async function matchCravingWithRecipes({
  recipes = [],
  answers = {},
  apiKey = '',
  model = 'gemini-2.5-flash',
}) {
  if (!recipes.length) {
    return {
      summary: 'Your vault is empty right now — import a Reel or recipe first and I can match your cravings!',
      recommendations: [],
      usedAi: false,
    };
  }

  const key = String(apiKey || '').trim();
  const compactRecipes = recipes.map((r) => ({
    id: r.id,
    title: r.title,
    prepTime: r.prepTime,
    cookTime: r.cookTime,
    servings: r.servings,
    isFavorite: !!r.isFavorite,
    categories: r.categories,
    tags: r.tags,
    keyIngredients: (r.ingredients || []).slice(0, 6).map((i) => i.item),
  }));

  if (key) {
    try {
      const prompt = `You are a warm, helpful personal chef inside the "Reel to Recipe" mobile app.
The user isn't sure what they feel like eating. Help them pick from their SAVED RECIPES below, and suggest great drink pairings (1 alcoholic + 1 non-alcoholic) and side dish pairings for each recommended recipe.

User's current mood & preferences:
- Mood / Vibe: ${answers.mood || 'Any'}
- Temperature: ${answers.temperature || 'Either'}
- Time available: ${answers.time || 'Any'}
- Protein / Craving: ${answers.protein || 'Anything'}
- Extra note: ${answers.note || 'None'}

Saved recipes JSON:
${JSON.stringify(compactRecipes)}

Return ONLY valid JSON in this exact format:
{
  "summary": "A friendly 1-2 sentence response directly addressing their mood.",
  "recommendations": [
    {
      "recipeId": "exact id from saved recipes",
      "reason": "1-2 sentences explaining why this saved recipe hits the spot right now.",
      "drinks": [
        { "name": "Drink name", "type": "Alcoholic", "note": "Short pairing reason" },
        { "name": "Mocktail / drink name", "type": "Non-Alcoholic", "note": "Short pairing reason" }
      ],
      "sides": ["Side dish idea 1", "Side dish idea 2"]
    }
  ]
}
Pick 1 to 2 best-matching recipes from their saved list (always use exact recipeId values).`;

      const { data } = await callGeminiGenerate({
        apiKey: key,
        preferredModel: model,
        body: {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        },
      });
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = JSON.parse(text);
      const validRecs = (parsed.recommendations || []).filter((rec) =>
        recipes.some((r) => r.id === rec.recipeId)
      );
      if (validRecs.length > 0) {
        return {
          summary: parsed.summary || 'Here is what fits your mood best from your vault:',
          recommendations: validRecs.slice(0, 2),
          usedAi: true,
        };
      }
    } catch (err) {
      console.warn('Gemini mood match fallback:', err);
    }
  }

  // Smart local scoring fallback (works without an API key)
  const scored = recipes.map((r) => {
    let score = r.isFavorite ? 1.5 : 0;
    const cats = r.categories || {};
    const allVals = Object.values(cats).flat().map((v) => v.toLowerCase());
    const text = `${r.title} ${(r.tags || []).join(' ')} ${(r.ingredients || []).map((i) => i.item).join(' ')}`.toLowerCase();
    const totalMins = parseMinutes(r.prepTime) + parseMinutes(r.cookTime);

    if (answers.temperature && answers.temperature !== 'Either') {
      if (allVals.includes(answers.temperature.toLowerCase())) score += 4;
    }
    if (answers.protein && answers.protein !== 'Anything') {
      if (answers.protein === 'Dessert / Sweet') {
        if (allVals.includes('dessert')) score += 6;
      } else if (allVals.includes(answers.protein.toLowerCase()) || text.includes(answers.protein.toLowerCase())) {
        score += 5;
      }
    }
    if (answers.time === 'Under 20m' && totalMins > 0 && totalMins <= 20) score += 3.5;
    if (answers.time === 'Under 35m' && totalMins > 0 && totalMins <= 35) score += 2;
    if (answers.mood === 'Cozy & Warm' && (allVals.includes('winter') || allVals.includes('hot') || /creamy|pasta|soup|warm/.test(text))) score += 3;
    if (answers.mood === 'Light & Fresh' && (allVals.includes('summer') || allVals.includes('salad') || allVals.includes('seafood') || allVals.includes('cold'))) score += 3;
    if (answers.mood === 'Quick & Easy' && totalMins <= 25) score += 3.5;
    if (answers.mood === 'Sweet Treat' && allVals.includes('dessert')) score += 6;
    if (answers.mood === 'High-Protein' && (allVals.includes('chicken') || allVals.includes('seafood') || allVals.includes('beef') || /protein/.test(text))) score += 3.5;

    if (answers.note) {
      const words = answers.note.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      for (const w of words) {
        if (text.includes(w) || allVals.some((v) => v.includes(w))) score += 2;
      }
    }
    if (answers.mood === 'Surprise Me') score += Math.random() * 4;
    return { recipe: r, score };
  });

  scored.sort((a, b) => b.score - a.score);
  // Deduplicate by title so duplicate imports don't appear twice
  const seenTitles = new Set();
  const uniqueScored = scored.filter(({ recipe }) => {
    const k = (recipe.title || '').toLowerCase().trim();
    if (seenTitles.has(k)) return false;
    seenTitles.add(k);
    return true;
  });
  const picks = uniqueScored.slice(0, Math.min(2, uniqueScored.length)).map(({ recipe }) => {
    const pairings = localPairingsFor(recipe);
    const totalMins = parseMinutes(recipe.prepTime) + parseMinutes(recipe.cookTime);
    return {
      recipeId: recipe.id,
      reason: `Matches your ${answers.mood ? answers.mood.toLowerCase() : 'current'} mood${
        totalMins ? ` and takes around ${totalMins} mins` : ''
      } — ready in your saved vault.`,
      drinks: pairings.drinks,
      sides: pairings.sides,
    };
  });

  return {
    summary: key
      ? 'Here are the top matches from your saved recipes:'
      : 'Matched locally from your saved vault (add your Google AI Studio key in Settings for personalized Gemini chef notes & custom pairings):',
    recommendations: picks,
    usedAi: false,
  };
}

/**
 * Generate drink & side pairings for a single recipe detail view.
 */
export async function suggestRecipePairings({ recipe, apiKey = '', model = 'gemini-2.5-flash' }) {
  const key = String(apiKey || '').trim();
  if (key && recipe) {
    try {
      const prompt = `Suggest ideal drink pairings (1 alcoholic, 1 non-alcoholic) and 2 side dish ideas for this recipe:
Title: ${recipe.title}
Ingredients: ${(recipe.ingredients || []).map((i) => `${i.amount} ${i.item}`).join(', ')}
Categories: ${JSON.stringify(recipe.categories || {})}

Return ONLY valid JSON:
{
  "drinks": [
    { "name": "Specific wine, cocktail, or beer", "type": "Alcoholic", "note": "Short reason why it pairs well" },
    { "name": "Specific mocktail or drink", "type": "Non-Alcoholic", "note": "Short reason why it pairs well" }
  ],
  "sides": ["Side dish 1", "Side dish 2"]
}`;
      const { data } = await callGeminiGenerate({
        apiKey: key,
        preferredModel: model,
        body: {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        },
      });
      const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
      if (Array.isArray(parsed.drinks) && parsed.drinks.length) {
        return { drinks: parsed.drinks, sides: parsed.sides || [], usedAi: true };
      }
    } catch {
      // Fallback below
    }
  }
  return { ...localPairingsFor(recipe), usedAi: false };
}
