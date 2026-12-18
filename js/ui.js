/**
 * Mobile-first dark mode + crimson red UI views, bottom sheets, and interactive Cook Mode.
 */

import {
  buildFallbackThumbnailSvg,
  CATEGORY_GROUPS,
  flattenCategories,
  normalizeCategories,
} from './categories.js';
import { Icons } from './icons.js';
import { formatAmountWithMetric, formatTextWithMetric, parseBaseServings, scaleAmount } from './scaler.js';
import { detectSource } from './extractor.js';
import { SAMPLE_IMPORTS } from './storage.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderSourceBadge(platform, host = '') {
  if (platform === 'Instagram') {
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pink-500/20 text-pink-200 border border-pink-400/30 backdrop-blur-md">${Icons.ig}Instagram</span>`;
  }
  if (platform === 'Facebook') {
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/20 text-blue-200 border border-blue-400/30 backdrop-blur-md">${Icons.fb}Facebook</span>`;
  }
  if (platform === 'Web') {
    const label = host ? host.replace(/^www\./, '').slice(0, 22) : 'Web Recipe';
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 backdrop-blur-md">${Icons.globe}${esc(label)}</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-neutral-200 border border-white/15 backdrop-blur-md">${Icons.link}Recipe</span>`;
}

function getThumbSrc(recipe) {
  if (recipe.thumbnailUrl) return recipe.thumbnailUrl;
  return buildFallbackThumbnailSvg(recipe.title, '🍽️');
}

function getFallbackSvgAttr(recipe) {
  const flat = flattenCategories(recipe.categories);
  const emoji = flat[0]?.icon || '🍽️';
  return esc(buildFallbackThumbnailSvg(recipe.title, emoji));
}

/**
 * Handcrafted dark-crimson empty state illustrations so blank screens always feel welcoming.
 */
function renderEmptyIllustration(kind = 'vault') {
  const artwork = {
    vault: `<svg class="w-28 h-24 mx-auto" viewBox="0 0 140 110" fill="none">
      <ellipse cx="70" cy="95" rx="46" ry="8" fill="#E53946" fill-opacity="0.14"/>
      <rect x="28" y="24" width="84" height="62" rx="16" fill="#23191C" stroke="#E53946" stroke-opacity="0.38" stroke-width="2"/>
      <path d="M58 43l24 12-24 12V43z" fill="#E53946"/>
      <circle cx="106" cy="28" r="12" fill="#2B181C" stroke="#FF7A85" stroke-width="1.8"/>
      <path d="M106 23v10M101 28h10" stroke="#FF7A85" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
    favorites: `<svg class="w-28 h-24 mx-auto" viewBox="0 0 140 110" fill="none">
      <ellipse cx="70" cy="94" rx="42" ry="8" fill="#E53946" fill-opacity="0.16"/>
      <circle cx="70" cy="52" r="32" fill="#23181B" stroke="#E53946" stroke-opacity="0.35" stroke-width="2"/>
      <path d="M70 67.5l-1.8-1.6C56.5 55.6 50 49.7 50 42.6 50 37 54.4 33 59.8 33c3.2 0 6.2 1.5 8.2 3.9 2-2.4 5-3.9 8.2-3.9 5.4 0 9.8 4 9.8 9.6 0 7.1-6.5 13-18.2 23.3L70 67.5z" fill="#E53946"/>
      <circle cx="103" cy="30" r="4" fill="#FF8790"/>
      <circle cx="36" cy="34" r="3" fill="#FF8790" fill-opacity="0.6"/>
    </svg>`,
    stash: `<svg class="w-28 h-24 mx-auto" viewBox="0 0 140 110" fill="none">
      <ellipse cx="70" cy="96" rx="44" ry="8" fill="#38BDF8" fill-opacity="0.14"/>
      <rect x="44" y="16" width="52" height="76" rx="14" fill="#201A1D" stroke="#38BDF8" stroke-opacity="0.45" stroke-width="2"/>
      <line x1="44" y1="46" x2="96" y2="46" stroke="#38BDF8" stroke-opacity="0.35" stroke-width="2"/>
      <line x1="54" y1="28" x2="54" y2="38" stroke="#7DD3FC" stroke-width="3" stroke-linecap="round"/>
      <line x1="54" y1="56" x2="54" y2="70" stroke="#E53946" stroke-width="3" stroke-linecap="round"/>
      <circle cx="105" cy="28" r="9" fill="#1D2630" stroke="#7DD3FC" stroke-width="1.6"/>
      <path d="M105 23v10M100 28h10" stroke="#7DD3FC" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
    categories: `<svg class="w-28 h-24 mx-auto" viewBox="0 0 140 110" fill="none">
      <ellipse cx="70" cy="94" rx="44" ry="8" fill="#E53946" fill-opacity="0.14"/>
      <rect x="26" y="28" width="40" height="40" rx="12" fill="#24191D" stroke="#E53946" stroke-opacity="0.45" stroke-width="2"/>
      <rect x="74" y="28" width="40" height="40" rx="12" fill="#24191D" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
      <rect x="50" y="48" width="40" height="36" rx="12" fill="#2E1B20" stroke="#FF7A85" stroke-width="2"/>
    </svg>`,
  };
  return artwork[kind] || artwork.vault;
}

/**
 * Full-screen R2R -> Reel2Recipe spring loader shown while extracting / generating thumbnails.
 */
export function renderExtractionLoader(state) {
  if (!state.isExtracting) return '';
  return `
    <div class="r2r-splash is-loader" role="status" aria-live="polite">
      <div class="r2r-emblem">
        <span class="text-[22px] font-black tracking-tighter leading-none select-none"><span class="text-white">R</span><span class="text-[#ff5260]">2</span><span class="text-white">R</span></span>
      </div>
      <div class="r2r-wordmark" aria-label="Reel2Recipe">
        <span class="r2r-anchor">R</span><span class="r2r-reveal"><span>eel</span></span><span class="r2r-two">2</span><span class="r2r-anchor">R</span><span class="r2r-reveal r2r-reveal-recipe"><span>ecipe</span></span>
      </div>
      <div id="extract-loader-status" class="text-sm font-semibold text-[#e8dadc] text-center max-w-[280px]">
        ${esc(state.extractStatus || 'Extracting & categorizing with Gemini AI...')}
      </div>
      <div class="r2r-loader-bar">
        <div class="r2r-loader-bar-fill"></div>
      </div>
    </div>
  `;
}

/**
 * Parse durations from a step string for 1-tap timers in Cook Mode
 */
export function detectStepTimers(stepText) {
  const timers = [];
  const regex = /(\d+(?:\.\d+)?)(?:\s*[-–to]+\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  let m;
  while ((m = regex.exec(stepText)) !== null) {
    const num = parseFloat(m[2] || m[1]);
    const unit = m[3].toLowerCase();
    let seconds = 0;
    if (unit.startsWith('h')) seconds = Math.round(num * 3600);
    else if (unit.startsWith('m')) seconds = Math.round(num * 60);
    else if (unit.startsWith('s')) seconds = Math.round(num);
    if (seconds > 0 && seconds <= 14400) {
      const label = m[0].replace(/\s+/g, ' ').trim();
      if (!timers.some((t) => t.seconds === seconds)) {
        timers.push({ label, seconds });
      }
    }
  }
  return timers.slice(0, 3);
}

export function formatCountdown(sec) {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/* ============================================================================
   Virtual Fridge & Freezer Freshness / Priority Helpers
   ============================================================================ */
export function getStashMetrics(item) {
  const dayMs = 86_400_000;
  const days = Math.max(0, Math.floor((Date.now() - (item.storedAt || Date.now())) / dayMs));
  const isFridge = item.location === 'fridge';
  const maxDays = isFridge ? 4 : 60;
  const urgency = Math.min(1.5, days / maxDays);

  let level = 'fresh'; // 'fresh' | 'soon' | 'urgent'
  let statusText = isFridge ? 'Fresh' : 'Frozen fresh';
  let badgeCls = isFridge
    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
    : 'bg-sky-500/15 text-sky-300 border-sky-400/30';

  if (isFridge) {
    if (days >= 4) {
      level = 'urgent';
      statusText = 'Eat today!';
      badgeCls = 'bg-[#e53946]/25 text-[#ff9aa2] border-[#e53946]/55';
    } else if (days >= 3) {
      level = 'soon';
      statusText = 'Eat soon';
      badgeCls = 'bg-amber-500/20 text-amber-200 border-amber-400/40';
    }
  } else {
    if (days >= 60) {
      level = 'urgent';
      statusText = 'Use soon!';
      badgeCls = 'bg-[#e53946]/25 text-[#ff9aa2] border-[#e53946]/55';
    } else if (days >= 40) {
      level = 'soon';
      statusText = 'Rotate soon';
      badgeCls = 'bg-amber-500/20 text-amber-200 border-amber-400/40';
    }
  }

  const ageLabel =
    days === 0
      ? `Stored today`
      : days === 1
      ? `1 day in ${isFridge ? 'fridge' : 'freezer'}`
      : `${days} days in ${isFridge ? 'fridge' : 'freezer'}`;

  return { days, maxDays, urgency, level, statusText, badgeCls, ageLabel };
}

export function getSortedStash(stash = [], sortMode = 'priority') {
  const list = (stash || []).filter((i) => (i.servings || 0) > 0);
  return [...list].sort((a, b) => {
    const ma = getStashMetrics(a);
    const mb = getStashMetrics(b);
    if (sortMode === 'newest') return (b.storedAt || 0) - (a.storedAt || 0);
    if (sortMode === 'servings') return (b.servings || 0) - (a.servings || 0);
    // Default: Eat-First Priority (highest urgency ratio first, then oldest)
    if (mb.urgency !== ma.urgency) return mb.urgency - ma.urgency;
    return mb.days - ma.days;
  });
}

export function getEatSoonSuggestion(stash = []) {
  const sorted = getSortedStash(stash, 'priority');
  if (!sorted.length) return null;
  const top = sorted[0];
  const m = getStashMetrics(top);
  if (m.level === 'urgent' || m.level === 'soon') {
    return { item: top, metrics: m };
  }
  return null;
}

export function formatTimeAgo(ts) {
  if (!ts) return 'Recent';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

/* ============================================================================
   Top Header & Bottom Nav
   ============================================================================ */
export function renderTopHeader(state) {
  const hasKey = Boolean(state.settings.apiKey?.trim());
  const totalServings = (state.stash || []).reduce((sum, i) => sum + (i.servings || 0), 0);
  const urgent = Boolean(getEatSoonSuggestion(state.stash));
  const isStashActive = state.activeTab === 'stash';

  return `
    <header class="top-header flex items-center justify-between gap-2">
      <button data-nav="vault" class="flex items-center gap-2.5 text-left">
        <div class="w-9 h-9 rounded-2xl btn-red flex items-center justify-center shrink-0">
          ${Icons.logo}
        </div>
        <div>
          <div class="text-[16px] font-extrabold tracking-tight text-white leading-none">
            Reel<span class="text-[#ff6470]">2</span>Recipe
          </div>
          <div class="text-[10.5px] font-medium text-[#9f8f92] mt-0.5">Reels &amp; Web → Kitchen</div>
        </div>
      </button>

      <div class="flex items-center gap-1.5">
        <button
          data-nav="stash"
          title="Virtual Fridge & Freezer"
          class="relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold transition ${
            isStashActive
              ? 'bg-[#e53946] text-white border border-[#e53946]'
              : 'bg-white/[0.06] text-[#e8dadc] border border-white/10 hover:border-[#e53946]/45'
          }"
        >
          <span class="${isStashActive ? 'text-white' : 'text-sky-300'}">${Icons.snowflake}</span>
          <span>${totalServings}</span>
          ${
            urgent
              ? `<span class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#e53946] ring-2 ring-[#110e0f]"></span>`
              : ''
          }
        </button>

        <button
          id="open-settings-btn"
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold transition ${
            hasKey
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
              : 'bg-[#e53946]/15 text-[#ff8790] border border-[#e53946]/35 hover:bg-[#e53946]/25'
          }"
        >
          ${Icons.key}
          <span>${hasKey ? 'AI On' : 'API Key'}</span>
        </button>
      </div>
    </header>
  `;
}

export function renderBottomNav(state) {
  const favCount = state.recipes.filter((r) => r.isFavorite).length;
  const active = state.activeTab;
  return `
    <nav class="bottom-nav grid grid-cols-5 items-center">
      <button data-nav="vault" class="nav-item ${active === 'vault' ? 'active' : ''}">
        ${Icons.home}
        <span>Vault</span>
      </button>
      <button data-nav="categories" class="nav-item ${active === 'categories' ? 'active' : ''}">
        ${Icons.grid}
        <span>Categories</span>
      </button>
      <div class="flex justify-center">
        <button data-nav="import" aria-label="Import Recipe" class="nav-fab">
          ${Icons.plus}
        </button>
      </div>
      <button data-nav="crave" class="nav-item ${active === 'crave' ? 'active' : ''}">
        ${Icons.wand}
        <span>Crave AI</span>
      </button>
      <button data-nav="favorites" class="nav-item relative ${active === 'favorites' ? 'active' : ''}">
        ${active === 'favorites' ? Icons.heartFilled : Icons.heart}
        <span>Favorites</span>
        ${
          favCount > 0
            ? `<span class="absolute top-0.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-[#e53946] text-white text-[9.5px] font-bold flex items-center justify-center">${favCount}</span>`
            : ''
        }
      </button>
    </nav>
  `;
}

/* ============================================================================
   Recipe Card Component (with Real Dish Thumbnail & Favorite Heart)
   ============================================================================ */
function renderRecipeCard(r, customCategories) {
  const flatCats = flattenCategories(r.categories).slice(0, 3);
  const customTags = (r.customCategoryIds || [])
    .map((id) => customCategories.find((c) => c.id === id))
    .filter(Boolean)
    .slice(0, 1);

  return `
    <article class="recipe-card surface-card overflow-hidden transition hover:border-[#e53946]/45">
      <div class="recipe-thumb-wrap cursor-pointer" data-open-recipe="${esc(r.id)}">
        <img
          src="${esc(getThumbSrc(r))}"
          alt="${esc(r.title)}"
          loading="lazy"
          onerror="this.onerror=null;this.src='${getFallbackSvgAttr(r)}';"
        />
        <div class="recipe-thumb-gradient"></div>
        <div class="absolute top-2.5 left-2.5 flex items-center gap-1.5">
          ${renderSourceBadge(r.sourcePlatform, r.sourceHost)}
          ${
            r.thumbnailSource === 'ai'
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/55 text-[#ff8a93] border border-[#e53946]/40 backdrop-blur-md">✨ AI Photo</span>`
              : ''
          }
        </div>
        <button
          type="button"
          data-toggle-fav="${esc(r.id)}"
          aria-label="${r.isFavorite ? 'Remove from favorites' : 'Save to favorites'}"
          class="absolute top-2.5 right-2.5 w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition ${
            r.isFavorite
              ? 'bg-[#e53946] text-white shadow-lg'
              : 'bg-black/45 text-white/85 border border-white/15 hover:bg-black/65'
          }"
        >
          ${r.isFavorite ? Icons.heartFilled : Icons.heart}
        </button>
        <div class="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
          <h3 class="text-[16px] font-bold text-white leading-snug line-clamp-2 drop-shadow">
            ${esc(r.title)}
          </h3>
        </div>
      </div>

      <div class="p-3.5 space-y-2.5 cursor-pointer" data-open-recipe="${esc(r.id)}">
        <div class="flex items-center justify-between text-xs text-[#b7a8ab] font-medium">
          <div class="flex items-center gap-3">
            <span class="inline-flex items-center gap-1"><span class="text-[#ff6b76]">${Icons.clock}</span>${esc(r.prepTime || '10m')}</span>
            <span class="inline-flex items-center gap-1"><span class="text-[#ff6b76]">${Icons.flame}</span>${esc(r.cookTime || '15m')}</span>
            <span class="inline-flex items-center gap-1"><span class="text-[#ff6b76]">${Icons.users}</span>${esc(parseBaseServings(r.servings))}</span>
          </div>
          <span class="text-[11px] text-[#8d7d80]">${(r.ingredients || []).length} items</span>
        </div>

        <div class="flex flex-wrap gap-1.5">
          ${flatCats
            .map(
              (c) =>
                `<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.05] text-[#d5c7ca] border border-white/[0.06]">${c.icon} ${esc(c.value)}</span>`
            )
            .join('')}
          ${customTags
            .map(
              (c) =>
                `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#e53946]/15 text-[#ff8a93] border border-[#e53946]/30">${esc(c.emoji)} ${esc(c.name)}</span>`
            )
            .join('')}
        </div>
      </div>
    </article>
  `;
}

export function getFilteredVaultRecipes(state) {
  const q = state.searchQuery.toLowerCase().trim();
  const validCustomCatId =
    state.activeCustomCatId && state.customCategories.some((c) => c.id === state.activeCustomCatId)
      ? state.activeCustomCatId
      : '';
  return state.recipes.filter((r) => {
    const matchSource = state.sourceFilter === 'All' || r.sourcePlatform === state.sourceFilter;
    const flatVals = flattenCategories(r.categories).map((c) => c.value);
    const matchAutoCat = !state.activeAutoCat || flatVals.includes(state.activeAutoCat);
    const matchCustomCat = !validCustomCatId || (r.customCategoryIds || []).includes(validCustomCatId);
    const customNames = (r.customCategoryIds || [])
      .map((id) => state.customCategories.find((c) => c.id === id)?.name || '')
      .join(' ');
    const matchSearch =
      !q ||
      (r.title || '').toLowerCase().includes(q) ||
      flatVals.some((v) => v.toLowerCase().includes(q)) ||
      customNames.toLowerCase().includes(q) ||
      (r.tags || []).some((t) => t.toLowerCase().includes(q)) ||
      (r.ingredients || []).some((i) => (i.item || '').toLowerCase().includes(q));
    return matchSource && matchAutoCat && matchCustomCat && matchSearch;
  });
}

export function renderVaultFeedHtml(state) {
  const filtered = getFilteredVaultRecipes(state);
  return `
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-bold uppercase tracking-wider text-[#9f8f92]">
        Saved Recipes (${filtered.length})
      </h2>
      <button data-nav="categories" class="text-xs font-semibold text-[#ff7a85] hover:underline">
        All Categories →
      </button>
    </div>

    ${
      filtered.length === 0
        ? `<div class="surface-card p-8 text-center space-y-3 border-dashed">
            ${renderEmptyIllustration('vault')}
            <div class="text-sm font-bold text-white">No matching recipes yet</div>
            <p class="text-xs text-[#9f8f92]">Try clearing your search or share an Instagram Reel, Facebook Reel, or online recipe.</p>
            <button data-nav="import" class="btn-red px-4 py-2.5 rounded-2xl text-xs inline-flex items-center gap-1.5">${Icons.plus} Import Recipe</button>
          </div>`
        : `<div class="space-y-4">
            ${filtered.map((r) => renderRecipeCard(r, state.customCategories)).join('')}
          </div>`
    }
  `;
}

export function renderActiveFilterBannerHtml(state) {
  const activeCustomObj = state.customCategories.find((c) => c.id === state.activeCustomCatId);
  if (!state.activeAutoCat && !activeCustomObj) return '';
  return `
    <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-[#e53946]/12 border border-[#e53946]/30 text-xs">
      <span class="text-[#ffb3b9] font-semibold">
        Filtering: ${
          activeCustomObj
            ? `${esc(activeCustomObj.emoji)} ${esc(activeCustomObj.name)}`
            : esc(state.activeAutoCat)
        }
      </span>
      <button id="clear-vault-filters" class="text-[#ff7a85] font-bold hover:underline">Clear</button>
    </div>
  `;
}

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return { greeting: 'Good morning', period: 'today' };
  if (h < 17) return { greeting: 'Good afternoon', period: 'today' };
  return { greeting: 'Good evening', period: 'tonight' };
}

/* ============================================================================
   TAB 1: Vault (Home)
   ============================================================================ */
export function renderVaultView(state) {
  const hasKey = Boolean(state.settings.apiKey?.trim());
  const q = state.searchQuery.toLowerCase().trim();
  const userName = String(state.settings.userName || '').trim();
  const { greeting, period } = getTimeGreeting();

  // Top popular auto-categories present in vault
  const catCounts = new Map();
  state.recipes.forEach((r) => {
    flattenCategories(r.categories).forEach((c) => {
      catCounts.set(c.value, (catCounts.get(c.value) || 0) + 1);
    });
  });
  const quickCats = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([v]) => v);

  const fridgeCount = (state.stash || [])
    .filter((i) => i.location === 'fridge')
    .reduce((s, i) => s + (i.servings || 0), 0);
  const freezerCount = (state.stash || [])
    .filter((i) => i.location === 'freezer')
    .reduce((s, i) => s + (i.servings || 0), 0);
  const eatSoon = getEatSoonSuggestion(state.stash);
  // Only collapse top sections during active text search (never when tapping category chips!)
  const isSearching = Boolean(q);
  const recentlyAdded = [...state.recipes]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 6);

  const greetingEyebrow = userName ? `${greeting}, ${userName}` : greeting;
  const storageLabel = eatSoon?.item?.location === 'fridge' ? 'fridge' : 'freezer';

  return `
    <main class="px-4 pt-4 space-y-5">
      ${
        state.fromShareSheet
          ? `<div class="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-medium">
              <span>Shared link detected! Tap <strong>+</strong> below to extract it.</span>
              <button data-nav="import" class="px-2.5 py-1 rounded-full bg-emerald-500 text-black font-bold shrink-0">Open</button>
            </div>`
          : ''
      }

      <!-- Unified, Warm & Welcoming Kitchen Card (combines Greeting + Fridge Suggestion + Crave AI) -->
      <section id="vault-hero-section" class="hero-crave-card p-5 space-y-3.5 ${isSearching ? 'hidden' : ''}">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-[11px] font-bold uppercase tracking-[0.14em] text-[#ff9aa2]">
              ${esc(greetingEyebrow)}
            </div>
            <h1 class="text-[21px] font-extrabold text-white mt-1 leading-snug tracking-tight">
              ${
                eatSoon
                  ? userName
                    ? `Before you cook ${period}, ${esc(userName)}...`
                    : `Before you cook ${period}...`
                  : userName
                  ? `What do you feel like ${period}, ${esc(userName)}?`
                  : `What do you feel like ${period}?`
              }
            </h1>
          </div>
          <button
            data-nav="import"
            class="btn-red px-3.5 py-2 rounded-2xl text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            ${Icons.plus} Add Reel
          </button>
        </div>

        ${
          eatSoon
            ? `<div class="p-3.5 rounded-2xl bg-black/30 border border-amber-300/25 space-y-3">
                <p class="text-[13px] text-[#f4e9ec] leading-relaxed">
                  You still have <strong class="text-white">${eatSoon.item.servings} ${
                eatSoon.item.servings === 1 ? 'serving' : 'servings'
              }</strong> of <strong class="text-[#ffd29d]">${esc(eatSoon.item.title)}</strong> waiting in your ${storageLabel} <span class="text-[#b7a8ab]">(${esc(
                eatSoon.metrics.ageLabel
              )})</span> — I'd recommend enjoying that ${period} while it's at its best.
                </p>
                <div class="grid grid-cols-2 gap-2">
                  <button data-stash-delta="${esc(eatSoon.item.id)}" data-delta="-1" class="btn-red py-2.5 rounded-xl text-xs font-bold">
                    Enjoy 1 Serving (-1)
                  </button>
                  <button data-nav="stash" class="btn-ghost py-2.5 rounded-xl text-xs font-bold">
                    View Fridge &amp; Freezer
                  </button>
                </div>
              </div>`
            : ''
        }

        <div class="space-y-2">
          <button
            data-nav="crave"
            class="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-black/30 border border-white/10 hover:border-[#e53946]/50 transition text-left"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-xl bg-[#e53946]/20 text-[#ff7a85] flex items-center justify-center shrink-0">
                ${Icons.wand}
              </div>
              <div class="min-w-0">
                <div class="text-sm font-bold text-white truncate">I don't know what I feel like</div>
                <div class="text-[11.5px] text-[#b7a8ab] truncate">Get AI recipe picks + drink pairings</div>
              </div>
            </div>
            <span class="text-[#ff7a85] shrink-0">${Icons.chevronRight}</span>
          </button>

          ${
            !eatSoon
              ? `<button
                  data-nav="stash"
                  class="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-black/22 border border-white/10 hover:border-sky-400/45 transition text-left"
                >
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
                      ${Icons.fridge}
                    </div>
                    <div class="min-w-0">
                      <div class="text-sm font-bold text-white truncate">Virtual Fridge &amp; Freezer</div>
                      <div class="text-[11.5px] text-[#b7a8ab] truncate">
                        🧊 Fridge: ${fridgeCount} • ❄️ Freezer: ${freezerCount} ${
                  fridgeCount + freezerCount === 1 ? 'serving' : 'servings'
                }
                      </div>
                    </div>
                  </div>
                  <span class="text-sky-300 shrink-0">${Icons.chevronRight}</span>
                </button>`
              : ''
          }
        </div>
      </section>

      ${
        !hasKey && !state.settings.hideApiBanner
          ? `<section class="surface-card p-3.5 flex items-center justify-between gap-3 border-[#e53946]/30">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-xl bg-[#e53946]/15 text-[#ff7a85] flex items-center justify-center shrink-0">${Icons.key}</div>
                <div class="text-xs leading-snug">
                  <div class="font-bold text-white">Connect Google AI Studio</div>
                  <div class="text-[#a49598]">Unlock smart Reel extraction, AI food photos &amp; pairings.</div>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button id="banner-setup-key" class="px-3 py-1.5 rounded-xl bg-[#e53946] text-white text-xs font-bold">Add Key</button>
                <button id="dismiss-api-banner" class="p-1.5 text-[#7f7073] hover:text-white" aria-label="Dismiss">${Icons.close}</button>
              </div>
            </section>`
          : ''
      }

      <!-- Recently Added Strip -->
      ${
        recentlyAdded.length > 0
          ? `<section id="vault-recent-section" class="space-y-2.5 ${isSearching ? 'hidden' : ''}">
              <div class="flex items-center justify-between">
                <h2 class="text-xs font-bold uppercase tracking-wider text-[#ff8790]">Recently Added</h2>
                <span class="text-[11px] text-[#8d7d80]">Newest first</span>
              </div>
              <div class="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4">
                ${recentlyAdded
                  .map(
                    (r) => `
                      <button
                        data-open-recipe="${esc(r.id)}"
                        class="w-[162px] shrink-0 text-left surface-card overflow-hidden hover:border-[#e53946]/50 transition group"
                      >
                        <div class="relative w-full h-[96px] bg-[#241b1e] overflow-hidden">
                          <img
                            src="${esc(getThumbSrc(r))}"
                            alt="${esc(r.title)}"
                            loading="lazy"
                            class="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            onerror="this.onerror=null;this.src='${getFallbackSvgAttr(r)}';"
                          />
                          <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"></div>
                          <span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-black/60 text-white/90 backdrop-blur-sm">
                            ${esc(formatTimeAgo(r.createdAt))}
                          </span>
                        </div>
                        <div class="p-2.5 space-y-1">
                          <div class="text-xs font-bold text-white leading-snug line-clamp-2">${esc(r.title)}</div>
                          <div class="text-[10.5px] text-[#9f8f92]">${esc(r.sourcePlatform)} • ${esc(r.cookTime || '15m')}</div>
                        </div>
                      </button>
                    `
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <!-- Search & Filters -->
      <section class="space-y-3">
        <div class="relative">
          <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8d7d80]">${Icons.search}</span>
          <input
            id="vault-search-input"
            type="text"
            value="${esc(state.searchQuery)}"
            placeholder="Search recipes, chicken, pasta, winter..."
            class="input-dark w-full pl-10 pr-10 py-3 rounded-2xl text-sm"
          />
          <button
            id="clear-search-btn"
            type="button"
            aria-label="Clear search"
            class="${state.searchQuery ? '' : 'hidden '}absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#8d7d80] hover:text-white"
          >
            ${Icons.close}
          </button>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          ${['All', 'Instagram', 'Facebook', 'Web']
            .map(
              (src) =>
                `<button data-filter-source="${src}" class="chip ${
                  state.sourceFilter === src ? 'active' : ''
                }">${src === 'Web' ? 'Online Web' : src}</button>`
            )
            .join('')}
          ${quickCats
            .map(
              (cat) =>
                `<button data-filter-autocat="${esc(cat)}" class="chip ${
                  state.activeAutoCat === cat ? 'active' : ''
                }">${esc(cat)}</button>`
            )
            .join('')}
        </div>

        <div id="vault-active-filter-slot">${renderActiveFilterBannerHtml(state)}</div>
      </section>

      <!-- Recipe Feed (updated in-place during search for zero flicker) -->
      <section id="vault-feed-container" class="space-y-3.5">
        ${renderVaultFeedHtml(state)}
      </section>
    </main>
  `;
}

/* ============================================================================
   TAB 2: Categories (Auto-Generated + Custom User Categories)
   ============================================================================ */
export function renderCategoriesView(state) {
  // Count occurrences for every auto-category value
  const counts = {};
  state.recipes.forEach((r) => {
    flattenCategories(r.categories).forEach((c) => {
      const k = `${c.group}::${c.value}`;
      counts[k] = (counts[k] || 0) + 1;
    });
  });

  return `
    <main class="px-4 pt-4 space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-extrabold text-white">Categories</h1>
          <p class="text-xs text-[#9f8f92] mt-0.5">Auto-organized + your custom collections</p>
        </div>
        <button id="open-new-cat-btn" class="btn-red px-3.5 py-2 rounded-2xl text-xs inline-flex items-center gap-1">
          ${Icons.plus} New Category
        </button>
      </div>

      <!-- Custom User Categories -->
      <section class="space-y-2.5">
        <div class="flex items-center justify-between">
          <h2 class="text-xs font-bold uppercase tracking-wider text-[#ff8790]">Your Custom Categories</h2>
          <span class="text-[11px] text-[#8d7d80]">${state.customCategories.length} created</span>
        </div>

        ${
          state.customCategories.length === 0
            ? `<div class="surface-card p-6 text-center space-y-2.5 border-dashed">
                ${renderEmptyIllustration('categories')}
                <p class="text-xs text-[#a49598]">Create custom categories like "Meal Prep", "BBQ", or "Family Favorites".</p>
                <button id="open-new-cat-empty" class="text-xs font-bold text-[#ff7a85] hover:underline">+ Create your first category</button>
              </div>`
            : `<div class="grid grid-cols-2 gap-2.5">
                ${state.customCategories
                  .map((cat) => {
                    const count = state.recipes.filter((r) =>
                      (r.customCategoryIds || []).includes(cat.id)
                    ).length;
                    return `
                      <div class="surface-elevated p-3.5 flex flex-col justify-between gap-2.5 relative group">
                        <button data-browse-custom="${esc(cat.id)}" class="text-left space-y-1.5">
                          <div class="text-2xl">${esc(cat.emoji || '📁')}</div>
                          <div class="text-sm font-bold text-white leading-tight">${esc(cat.name)}</div>
                          <div class="text-[11px] text-[#9f8f92]">${count} ${count === 1 ? 'recipe' : 'recipes'}</div>
                        </button>
                        <button
                          data-delete-custom-cat="${esc(cat.id)}"
                          title="Delete category"
                          class="absolute top-2.5 right-2.5 p-1.5 rounded-lg text-[#7f7073] hover:text-[#ff7a85] hover:bg-white/5 transition"
                        >
                          ${Icons.trash}
                        </button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </section>

      <!-- Auto-Generated Sections -->
      <section class="space-y-4">
        <div>
          <h2 class="text-xs font-bold uppercase tracking-wider text-[#9f8f92]">Auto-Generated Sections</h2>
          <p class="text-[11px] text-[#7f7073] mt-0.5">Every imported Reel or web recipe is automatically sorted here.</p>
        </div>

        ${CATEGORY_GROUPS.map((group) => {
          // Include any extra AI-generated values from recipes in this group
          const dynamicOpts = new Set(group.options);
          state.recipes.forEach((r) => {
            (normalizeCategories(r.categories)[group.key] || []).forEach((v) => dynamicOpts.add(v));
          });
          const items = Array.from(dynamicOpts);

          return `
            <div class="surface-card p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2 text-sm font-bold text-white">
                  <span>${group.icon}</span>
                  <span>${esc(group.label)}</span>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${items
                  .map((opt) => {
                    const c = counts[`${group.key}::${opt}`] || 0;
                    return `
                      <button
                        data-browse-autocat="${esc(opt)}"
                        class="chip ${c > 0 ? 'chip-soft' : 'opacity-65'}"
                      >
                        <span>${esc(opt)}</span>
                        ${c > 0 ? `<span class="px-1.5 py-0.2 rounded-full bg-[#e53946] text-white text-[10px]">${c}</span>` : ''}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `;
        }).join('')}
      </section>
    </main>
  `;
}

/* ============================================================================
   TAB 3: Import (IG Reels, FB Reels, Online Recipes + Auto Thumbnail)
   ============================================================================ */
export function renderImportView(state) {
  const detected = detectSource(state.importUrl);
  const hasKey = Boolean(state.settings.apiKey?.trim());

  return `
    <main class="px-4 pt-4 space-y-5">
      <div>
        <h1 class="text-xl font-extrabold text-white">Import a Recipe</h1>
        <p class="text-xs text-[#a49598] mt-1">
          Share an Instagram Reel, Facebook Reel, or online recipe link — we'll pull the ingredients, steps, categories &amp; dish photo.
        </p>
      </div>

      <form id="import-form" class="surface-elevated p-4 space-y-4">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label for="import-url" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
              Reel or Recipe Link
            </label>
            <button
              type="button"
              id="paste-clipboard-btn"
              class="px-2.5 py-1 rounded-full bg-[#e53946]/18 border border-[#e53946]/35 text-[#ff8a93] text-[11px] font-bold hover:bg-[#e53946]/28 transition"
            >
              Paste Link
            </button>
          </div>
          <div class="relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8d7d80]">${Icons.link}</span>
            <input
              id="import-url"
              type="url"
              value="${esc(state.importUrl)}"
              placeholder="Paste IG Reel, FB Reel, or recipe URL..."
              class="input-dark w-full pl-10 pr-24 py-3.5 rounded-2xl text-sm"
            />
            <div id="import-source-slot" class="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              ${state.importUrl.trim() ? renderSourceBadge(detected.platform, detected.host) : ''}
              ${
                state.importUrl.trim()
                  ? `<button type="button" id="clear-import-url" aria-label="Clear URL" class="w-5 h-5 rounded-full bg-white/10 text-[#b7a8ab] hover:text-white flex items-center justify-center text-[10px] font-bold">✕</button>`
                  : ''
              }
            </div>
          </div>
        </div>

        <!-- Visual & Video Import (Gemini Multimodal — bypasses Instagram/Facebook login walls!) -->
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
              Video or Screenshot <span class="text-[#ff8790] font-semibold normal-case">(Bypasses Login Walls)</span>
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <label class="py-2.5 px-3 rounded-xl bg-[#e53946]/18 border border-[#e53946]/40 text-[#ff9aa2] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#e53946]/28 transition">
              <span>🎥</span> Upload Reel Video
              <input id="import-video-input" type="file" accept="video/*" class="hidden" />
            </label>
            <label class="py-2.5 px-3 rounded-xl bg-white/[0.05] border border-white/15 text-[#e8dadc] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/[0.1] transition">
              ${Icons.camera} Add Screenshot
              <input id="import-screenshots-input" type="file" accept="image/*" multiple class="hidden" />
            </label>
          </div>
          ${
            state.importVideo
              ? `<div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#e53946]/15 border border-[#e53946]/40">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="text-base shrink-0">🎬</span>
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-white truncate">${esc(state.importVideo.name)}</div>
                      <div class="text-[10.5px] text-[#ffb3b9]">${esc(state.importVideo.sizeMB)} MB • Gemini will watch &amp; transcribe</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    id="remove-import-video"
                    class="w-6 h-6 rounded-full bg-black/45 text-white flex items-center justify-center text-[11px] font-bold shrink-0"
                    aria-label="Remove video"
                  >✕</button>
                </div>`
              : ''
          }
          ${
            (state.importScreenshots || []).length
              ? `<div class="flex gap-2 overflow-x-auto no-scrollbar py-1">
                  ${state.importScreenshots
                    .map(
                      (src, idx) => `
                        <div class="relative w-16 h-20 rounded-xl overflow-hidden border border-white/15 shrink-0 bg-[#1a1517]">
                          <img src="${esc(src)}" alt="Screenshot ${idx + 1}" class="w-full h-full object-cover" />
                          <button
                            type="button"
                            data-remove-shot="${idx}"
                            class="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center text-[10px] font-bold"
                            aria-label="Remove screenshot"
                          >✕</button>
                        </div>
                      `
                    )
                    .join('')}
                </div>`
              : ''
          }
          ${
            !state.importVideo && !(state.importScreenshots || []).length
              ? `<p class="text-[11px] text-[#8d7d80]">Hit an Instagram/Facebook login wall? Upload a screen recording or saved Reel video (up to 50MB) and Gemini will watch, listen &amp; transcribe the whole recipe — or add a caption screenshot.</p>`
              : ''
          }
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label for="import-caption" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
              Caption or Recipe Notes <span class="text-[#7f7073] font-normal normal-case">(optional)</span>
            </label>
          </div>
          <textarea
            id="import-caption"
            rows="4"
            placeholder="Or paste the Reel caption, ingredients list, or spoken notes here..."
            class="input-dark w-full p-3.5 rounded-2xl text-sm resize-y"
          >${esc(state.importCaption)}</textarea>
        </div>

        <!-- Thumbnail Option -->
        <div class="flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="text-[#ff7a85] shrink-0">${Icons.camera}</span>
            <div class="min-w-0">
              <div class="text-xs font-bold text-white">Auto Dish Thumbnail</div>
              <div class="text-[11px] text-[#9f8f92]">
                ${
                  hasKey
                    ? 'Extracts link photo or generates one with Gemini AI'
                    : 'Extracts link photo or matches a dish photo (add API key for AI art)'
                }
              </div>
            </div>
          </div>
          <label class="inline-flex items-center cursor-pointer shrink-0">
            <input
              id="toggle-autogen-thumb"
              type="checkbox"
              ${state.settings.autoGenerateThumbnail ? 'checked' : ''}
              class="accent-[#e53946] w-4 h-4 rounded"
            />
          </label>
        </div>

        ${
          state.importError
            ? `<div class="p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-200">${esc(state.importError)}</div>`
            : ''
        }

        <button
          type="submit"
          ${state.isExtracting ? 'disabled' : ''}
          class="btn-red w-full py-3.5 rounded-2xl text-sm inline-flex items-center justify-center gap-2"
        >
          ${
            state.isExtracting
              ? `${Icons.spinner}<span>${esc(state.extractStatus || 'Extracting recipe...')}</span>`
              : `${Icons.sparkles}<span>Extract &amp; Save Recipe</span>`
          }
        </button>
      </form>

      <!-- Try Sample Imports -->
      <section class="space-y-2.5">
        <div class="text-xs font-bold uppercase tracking-wider text-[#9f8f92]">Try a Sample Import</div>
        <div class="space-y-2">
          ${SAMPLE_IMPORTS.map(
            (s) => `
              <button
                type="button"
                data-sample-id="${esc(s.id)}"
                class="w-full surface-card p-3 flex items-center justify-between gap-3 hover:border-[#e53946]/45 transition text-left"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <img src="${esc(s.thumbnail)}" alt="" class="w-11 h-11 rounded-xl object-cover shrink-0 bg-[#261e20]" />
                  <div class="min-w-0">
                    <div class="text-sm font-bold text-white truncate">${esc(s.label)}</div>
                    <div class="text-[11px] text-[#9f8f92] truncate">${esc(s.url)}</div>
                  </div>
                </div>
                <span class="text-xs font-bold text-[#ff7a85] shrink-0">Fill →</span>
              </button>
            `
          ).join('')}
        </div>
      </section>
    </main>
  `;
}

/* ============================================================================
   TAB 4: "I Don't Know What I Feel Like" — Craving Matchmaker + Pairings
   ============================================================================ */
export function renderCraveView(state) {
  const hasKey = Boolean(state.settings.apiKey?.trim());
  const a = state.craveAnswers;
  const res = state.craveResult;

  const moods = ['Cozy & Warm', 'Light & Fresh', 'Quick & Easy', 'High-Protein', 'Sweet Treat', 'Surprise Me'];
  const temps = ['Either', 'Hot', 'Cold'];
  const times = ['Any time', 'Under 20m', 'Under 35m'];
  const proteins = ['Anything', 'Chicken', 'Beef', 'Seafood', 'Vegetarian', 'Dessert / Sweet'];

  return `
    <main class="px-4 pt-4 space-y-5">
      <div class="hero-crave-card p-4 space-y-1.5">
        <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#e53946]/25 text-[#ff9aa2] border border-[#e53946]/40">
          ${Icons.sparkles} ${hasKey ? 'Powered by your Gemini API Key' : 'Smart Vault Matcher'}
        </div>
        <h1 class="text-xl font-extrabold text-white pt-1">Don't know what you feel like?</h1>
        <p class="text-xs text-[#cbbcc0] leading-relaxed">
          Tap a few quick vibes below and I'll pick the best match from your saved recipes — complete with drink &amp; side pairings.
        </p>
      </div>

      <section class="surface-card p-4 space-y-4">
        <div class="space-y-2">
          <div class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">1. What's the mood?</div>
          <div class="flex flex-wrap gap-1.5">
            ${moods
              .map(
                (m) =>
                  `<button type="button" data-crave-field="mood" data-crave-val="${esc(m)}" class="chip ${
                    a.mood === m ? 'active' : ''
                  }">${esc(m)}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="space-y-3.5">
          <div class="space-y-2">
            <div class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">2. Hot or Cold?</div>
            <div class="flex flex-wrap gap-1.5">
              ${temps
                .map(
                  (t) =>
                    `<button type="button" data-crave-field="temperature" data-crave-val="${esc(t)}" class="chip ${
                      a.temperature === t ? 'active' : ''
                    }">${esc(t)}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">3. Time?</div>
            <div class="flex flex-wrap gap-1.5">
              ${times
                .map(
                  (t) =>
                    `<button type="button" data-crave-field="time" data-crave-val="${esc(t)}" class="chip ${
                      a.time === t ? 'active' : ''
                    }">${esc(t)}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">4. Leaning toward...</div>
          <div class="flex flex-wrap gap-1.5">
            ${proteins
              .map(
                (p) =>
                  `<button type="button" data-crave-field="protein" data-crave-val="${esc(p)}" class="chip ${
                    a.protein === p ? 'active' : ''
                  }">${esc(p)}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="space-y-1.5">
          <label for="crave-note" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
            Anything else? <span class="font-normal normal-case text-[#7f7073]">(optional)</span>
          </label>
          <input
            id="crave-note"
            type="text"
            value="${esc(a.note)}"
            placeholder="e.g. creamy, spicy, date night with red wine..."
            class="input-dark w-full px-3.5 py-2.5 rounded-2xl text-sm"
          />
        </div>

        <button
          id="run-crave-btn"
          ${state.isCraveLoading ? 'disabled' : ''}
          class="btn-red w-full py-3.5 rounded-2xl text-sm inline-flex items-center justify-center gap-2"
        >
          ${
            state.isCraveLoading
              ? `${Icons.spinner}<span>Finding your perfect match...</span>`
              : `${Icons.wand}<span>Find What I Feel Like</span>`
          }
        </button>
      </section>

      ${
        res
          ? `<section class="space-y-3.5">
              <div class="surface-elevated p-4 border-[#e53946]/35 space-y-1">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-[#ff8790]">
                    ${res.usedAi ? '✨ Gemini Chef Recommendation' : '🍽️ Vault Match'}
                  </span>
                </div>
                <p class="text-sm text-[#f2e8ea] leading-relaxed">${esc(res.summary)}</p>
              </div>

              ${(res.recommendations || [])
                .map((rec) => {
                  const recipe = state.recipes.find((r) => r.id === rec.recipeId);
                  if (!recipe) return '';
                  return `
                    <div class="surface-card overflow-hidden border-[#e53946]/35 space-y-0">
                      <div class="recipe-thumb-wrap cursor-pointer" data-open-recipe="${esc(recipe.id)}">
                        <img
                          src="${esc(getThumbSrc(recipe))}"
                          alt="${esc(recipe.title)}"
                          onerror="this.onerror=null;this.src='${getFallbackSvgAttr(recipe)}';"
                        />
                        <div class="recipe-thumb-gradient"></div>
                        <div class="absolute bottom-3 left-3.5 right-3.5">
                          <h3 class="text-lg font-extrabold text-white leading-snug drop-shadow">${esc(recipe.title)}</h3>
                        </div>
                      </div>

                      <div class="p-4 space-y-3.5">
                        <p class="text-xs text-[#d7c8cb] leading-relaxed">${esc(rec.reason)}</p>

                        ${
                          rec.drinks?.length
                            ? `<div class="space-y-2 pt-1">
                                <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#ff8790]">
                                  ${Icons.wine} Drink Pairings
                                </div>
                                <div class="space-y-1.5">
                                  ${rec.drinks
                                    .map(
                                      (d) => `
                                        <div class="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                                          <div class="flex items-center justify-between gap-2">
                                            <span class="text-xs font-bold text-white">${esc(d.name)}</span>
                                            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                              /non/i.test(d.type)
                                                ? 'bg-emerald-500/15 text-emerald-300'
                                                : 'bg-[#e53946]/20 text-[#ff9aa2]'
                                            }">${esc(d.type)}</span>
                                          </div>
                                          <p class="text-[11px] text-[#a49598] mt-0.5">${esc(d.note)}</p>
                                        </div>
                                      `
                                    )
                                    .join('')}
                                </div>
                              </div>`
                            : ''
                        }

                        ${
                          rec.sides?.length
                            ? `<div class="space-y-1.5">
                                <div class="text-[11px] font-bold uppercase tracking-wider text-[#b7a8ab]">Great Sides</div>
                                <div class="flex flex-wrap gap-1.5">
                                  ${rec.sides
                                    .map(
                                      (s) =>
                                        `<span class="px-2.5 py-1 rounded-full text-xs bg-white/[0.05] text-[#e8dcdf] border border-white/[0.07]">${esc(s)}</span>`
                                    )
                                    .join('')}
                                </div>
                              </div>`
                            : ''
                        }

                        <div class="grid grid-cols-2 gap-2 pt-1">
                          <button data-open-recipe="${esc(recipe.id)}" class="btn-ghost py-2.5 rounded-xl text-xs font-bold">
                            View Recipe
                          </button>
                          <button data-quick-cook="${esc(recipe.id)}" class="btn-red py-2.5 rounded-xl text-xs font-bold">
                            Start Cooking
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </section>`
          : ''
      }
    </main>
  `;
}

/* ============================================================================
   TAB 5: Favorites
   ============================================================================ */
export function renderFavoritesView(state) {
  const favs = state.recipes.filter((r) => r.isFavorite);
  return `
    <main class="px-4 pt-4 space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-extrabold text-white">Favorites</h1>
          <p class="text-xs text-[#9f8f92] mt-0.5">${favs.length} go-to ${favs.length === 1 ? 'recipe' : 'recipes'} saved</p>
        </div>
        <span class="w-10 h-10 rounded-2xl bg-[#e53946]/15 text-[#ff6b76] flex items-center justify-center">
          ${Icons.heartFilled}
        </span>
      </div>

      ${
        favs.length === 0
          ? `<div class="surface-card p-8 text-center space-y-3 border-dashed">
              ${renderEmptyIllustration('favorites')}
              <div class="text-sm font-bold text-white">No favorites yet</div>
              <p class="text-xs text-[#9f8f92]">Tap the heart icon on any recipe to keep your favorites right here.</p>
              <button data-nav="vault" class="btn-ghost px-4 py-2 rounded-xl text-xs font-bold">Browse Vault</button>
            </div>`
          : `<div class="space-y-4">
              ${favs.map((r) => renderRecipeCard(r, state.customCategories)).join('')}
            </div>`
      }
    </main>
  `;
}

/* ============================================================================
   VIRTUAL FRIDGE & FREEZER VIEW (Meal Prep Inventory + Eat-First Priority)
   ============================================================================ */
export function renderStashView(state) {
  const allSorted = getSortedStash(state.stash, state.stashSort);
  const filtered = allSorted.filter((item) =>
    state.stashFilter === 'all' ? true : item.location === state.stashFilter
  );

  const fridgeServings = allSorted
    .filter((i) => i.location === 'fridge')
    .reduce((sum, i) => sum + i.servings, 0);
  const freezerServings = allSorted
    .filter((i) => i.location === 'freezer')
    .reduce((sum, i) => sum + i.servings, 0);
  const eatSoonCount = allSorted.filter((i) => {
    const lvl = getStashMetrics(i).level;
    return lvl === 'soon' || lvl === 'urgent';
  }).length;

  const topNudge = getEatSoonSuggestion(state.stash);

  return `
    <main class="px-4 pt-4 space-y-5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h1 class="text-xl font-extrabold text-white">Fridge &amp; Freezer</h1>
          <p class="text-xs text-[#9f8f92] mt-0.5">Track meal prep servings &amp; eat oldest first</p>
        </div>
        <button id="open-log-stash-btn" class="btn-red px-3.5 py-2 rounded-2xl text-xs inline-flex items-center gap-1 shrink-0">
          ${Icons.plus} Log Prep
        </button>
      </div>

      <!-- Inventory Summary Tiles -->
      <div class="grid grid-cols-3 gap-2.5">
        <button data-stash-filter="fridge" class="surface-card p-3 text-center transition ${
          state.stashFilter === 'fridge' ? 'border-sky-400/60 bg-sky-500/10' : ''
        }">
          <div class="text-lg">🧊</div>
          <div class="text-lg font-extrabold text-white leading-none mt-1">${fridgeServings}</div>
          <div class="text-[10.5px] font-semibold text-[#9f8f92] mt-1">In Fridge</div>
        </button>
        <button data-stash-filter="freezer" class="surface-card p-3 text-center transition ${
          state.stashFilter === 'freezer' ? 'border-sky-400/60 bg-sky-500/10' : ''
        }">
          <div class="text-lg">❄️</div>
          <div class="text-lg font-extrabold text-white leading-none mt-1">${freezerServings}</div>
          <div class="text-[10.5px] font-semibold text-[#9f8f92] mt-1">In Freezer</div>
        </button>
        <button data-stash-filter="all" class="surface-card p-3 text-center transition ${
          eatSoonCount > 0 ? 'border-amber-400/45 bg-amber-500/10' : ''
        }">
          <div class="text-lg">${eatSoonCount > 0 ? '⏰' : '✅'}</div>
          <div class="text-lg font-extrabold ${eatSoonCount > 0 ? 'text-amber-300' : 'text-emerald-300'} leading-none mt-1">${eatSoonCount}</div>
          <div class="text-[10.5px] font-semibold text-[#9f8f92] mt-1">Eat Soon</div>
        </button>
      </div>

      ${
        topNudge
          ? `<section class="surface-elevated p-4 border-[#e53946]/45 space-y-2.5">
              <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                ${Icons.bell} Tonight's Eat-First Suggestion
              </div>
              <p class="text-xs text-[#f2e8ea] leading-relaxed">
                Instead of cooking tonight, grab <strong>${esc(topNudge.item.title)}</strong> — you have <strong>${
              topNudge.item.servings
            } ${topNudge.item.servings === 1 ? 'serving' : 'servings'}</strong> left and it's been <strong>${esc(
              topNudge.metrics.ageLabel
            )}</strong>.
              </p>
            </section>`
          : ''
      }

      <!-- Filter & Priority Sort Controls -->
      <div class="space-y-2">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${[
            { k: 'all', lbl: 'All Stash' },
            { k: 'fridge', lbl: '🧊 Fridge' },
            { k: 'freezer', lbl: '❄️ Freezer' },
          ]
            .map(
              (f) =>
                `<button data-stash-filter="${f.k}" class="chip ${
                  state.stashFilter === f.k ? 'active' : ''
                }">${f.lbl}</button>`
            )
            .join('')}
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span class="text-[11px] font-bold text-[#7f7073] uppercase tracking-wider mr-1">Order:</span>
          ${[
            { k: 'priority', lbl: '🔥 Eat First' },
            { k: 'newest', lbl: '🕒 Newest' },
            { k: 'servings', lbl: '🍽️ Most Servings' },
          ]
            .map(
              (s) =>
                `<button data-stash-sort="${s.k}" class="chip ${
                  state.stashSort === s.k ? 'chip-soft' : ''
                }">${s.lbl}</button>`
            )
            .join('')}
        </div>
      </div>

      <!-- Stashed Meals List -->
      ${
        filtered.length === 0
          ? `<div class="surface-card p-8 text-center space-y-3 border-dashed">
              ${renderEmptyIllustration('stash')}
              <div class="text-sm font-bold text-white">No stored servings here yet</div>
              <p class="text-xs text-[#9f8f92]">Log a batch of Butter Chicken, pasta, or rice bowls to track servings and freshness days.</p>
              <button id="open-log-stash-empty" class="btn-red px-4 py-2.5 rounded-2xl text-xs inline-flex items-center gap-1.5">${Icons.plus} Log Meal Prep</button>
            </div>`
          : `<div class="space-y-3">
              ${filtered
                .map((item, idx) => {
                  const m = getStashMetrics(item);
                  const linkedRecipe = state.recipes.find((r) => r.id === item.recipeId);
                  const thumb = linkedRecipe
                    ? getThumbSrc(linkedRecipe)
                    : buildFallbackThumbnailSvg(item.title, item.location === 'fridge' ? '🧊' : '❄️');
                  const barPct = Math.min(100, Math.round((m.days / m.maxDays) * 100));
                  const barColor =
                    m.level === 'urgent'
                      ? 'bg-[#e53946]'
                      : m.level === 'soon'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400';

                  return `
                    <article class="surface-card p-3.5 space-y-3 ${
                      m.level === 'urgent'
                        ? 'border-[#e53946]/50'
                        : m.level === 'soon'
                        ? 'border-amber-400/35'
                        : ''
                    }">
                      <div class="flex items-start gap-3">
                        <div class="relative w-16 h-16 rounded-2xl overflow-hidden bg-[#241b1e] shrink-0 ${
                          linkedRecipe ? 'cursor-pointer' : ''
                        }" ${linkedRecipe ? `data-open-recipe="${esc(linkedRecipe.id)}"` : ''}>
                          <img src="${esc(thumb)}" alt="" class="w-full h-full object-cover" />
                          ${
                            state.stashSort === 'priority' && idx === 0
                              ? `<span class="absolute top-1 left-1 px-1.5 py-0.2 rounded-md bg-[#e53946] text-white text-[9px] font-extrabold">#1</span>`
                              : ''
                          }
                        </div>

                        <div class="flex-1 min-w-0 space-y-1">
                          <div class="flex items-start justify-between gap-2">
                            <h3 class="text-sm font-bold text-white leading-snug ${
                              linkedRecipe ? 'cursor-pointer hover:text-[#ff8790]' : ''
                            }" ${linkedRecipe ? `data-open-recipe="${esc(linkedRecipe.id)}"` : ''}>
                              ${esc(item.title)}
                            </h3>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${m.badgeCls}">
                              ${esc(m.statusText)}
                            </span>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-[#b7a8ab]">
                            <span>${item.location === 'fridge' ? '🧊 Fridge' : '❄️ Freezer'}</span>
                            <span>•</span>
                            <span class="font-semibold text-white">${esc(m.ageLabel)}</span>
                          </div>

                          ${
                            item.note
                              ? `<div class="text-[11px] text-[#8d7d80] truncate">${esc(item.note)}</div>`
                              : ''
                          }
                        </div>
                      </div>

                      <!-- Freshness Bar -->
                      <div class="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div class="h-full rounded-full ${barColor}" style="width:${Math.max(8, barPct)}%"></div>
                      </div>

                      <!-- Serving Stepper + Move Location -->
                      <div class="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          data-stash-move="${esc(item.id)}"
                          class="px-2.5 py-1.5 rounded-xl btn-ghost text-[11px] font-semibold text-[#cfc0c3]"
                        >
                          Move to ${item.location === 'fridge' ? '❄️ Freezer' : '🧊 Fridge'}
                        </button>

                        <div class="flex items-center gap-2">
                          <button
                            data-stash-delta="${esc(item.id)}"
                            data-delta="-1"
                            class="px-3 py-1.5 rounded-xl bg-[#e53946]/18 border border-[#e53946]/40 text-[#ff9aa2] text-xs font-bold hover:bg-[#e53946] hover:text-white transition"
                          >
                            −1 Eat
                          </button>
                          <span class="min-w-[54px] text-center text-xs font-extrabold text-white tabular-nums">
                            ${item.servings} left
                          </span>
                          <button
                            data-stash-delta="${esc(item.id)}"
                            data-delta="1"
                            class="w-8 h-8 rounded-xl btn-ghost flex items-center justify-center text-xs font-bold"
                            aria-label="Add 1 serving"
                          >
                            ${Icons.plus}
                          </button>
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>`
      }
    </main>
  `;
}

/* ============================================================================
   Recipe Detail Screen
   ============================================================================ */
export function renderRecipeDetailView(state, recipe) {
  const baseServings = parseBaseServings(recipe.servings);
  const target = state.targetServings;
  const factor = baseServings > 0 ? target / baseServings : 1;
  const isScaled = target !== baseServings;
  const flatCats = flattenCategories(recipe.categories);
  const pairings = state.recipePairings[recipe.id];

  return `
    <div class="pb-10">
      <!-- Hero Thumbnail -->
      <div class="relative w-full aspect-[16/11] bg-[#21181a] overflow-hidden">
        <img
          src="${esc(getThumbSrc(recipe))}"
          alt="${esc(recipe.title)}"
          class="w-full h-full object-cover"
          onerror="this.onerror=null;this.src='${getFallbackSvgAttr(recipe)}';"
        />
        <div class="absolute inset-0 bg-gradient-to-b from-black/60 via-black/15 to-[#110e0f]"></div>

        <!-- Floating Top Controls (respects iPhone notch / Dynamic Island safe area) -->
        <div class="absolute left-3 right-3 flex items-center justify-between gap-2" style="top: calc(12px + env(safe-area-inset-top, 0px));">
          <button
            id="detail-back-btn"
            class="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
            aria-label="Back"
          >
            ${Icons.back}
          </button>

          <div class="flex items-center gap-2">
            <button
              id="open-photo-sheet-btn"
              class="px-3 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              ${Icons.camera} Photo
            </button>
            <button
              id="open-edit-sheet-btn"
              class="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
              aria-label="Edit Recipe"
            >
              ${Icons.edit}
            </button>
            <button
              data-toggle-fav="${esc(recipe.id)}"
              class="w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center transition ${
                recipe.isFavorite
                  ? 'bg-[#e53946] text-white shadow-lg'
                  : 'bg-black/55 border border-white/15 text-white'
              }"
              aria-label="Toggle Favorite"
            >
              ${recipe.isFavorite ? Icons.heartFilled : Icons.heart}
            </button>
          </div>
        </div>

        <!-- Title & Source Over Hero Bottom -->
        <div class="absolute bottom-3 left-4 right-4 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              ${renderSourceBadge(recipe.sourcePlatform, recipe.sourceHost)}
              ${
                state.bgThumbIds?.[recipe.id]
                  ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-black/60 text-[#ff9aa2] border border-[#e53946]/45 backdrop-blur-md">${Icons.spinner} Generating AI photo...</span>`
                  : ''
              }
            </div>
            ${
              recipe.sourceUrl
                ? `<a href="${esc(recipe.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/50 text-[#ff9aa2] border border-white/15 backdrop-blur-md">Original ${Icons.ext}</a>`
                : ''
            }
          </div>
          <h1 class="text-2xl font-extrabold text-white leading-tight drop-shadow">${esc(recipe.title)}</h1>
        </div>
      </div>

      <main class="px-4 pt-3 space-y-5">
        <!-- Prep, Cook, & Interactive Servings Row -->
        <div class="grid grid-cols-3 gap-2.5">
          <div class="surface-card p-3 text-center">
            <div class="flex justify-center text-[#ff6b76] mb-1">${Icons.clock}</div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#8d7d80]">Prep</div>
            <div class="text-sm font-extrabold text-white mt-0.5">${esc(recipe.prepTime || '10m')}</div>
          </div>

          <div class="surface-card p-3 text-center">
            <div class="flex justify-center text-[#ff6b76] mb-1">${Icons.flame}</div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#8d7d80]">Cook</div>
            <div class="text-sm font-extrabold text-white mt-0.5">${esc(recipe.cookTime || '15m')}</div>
          </div>

          <button
            id="toggle-servings-panel"
            type="button"
            class="rounded-[22px] p-3 text-center transition border ${
              state.showServingPanel || isScaled
                ? 'bg-[#e53946]/18 border-[#e53946]/60'
                : 'bg-[#1d181a] border-white/[0.08] hover:border-[#e53946]/45'
            }"
          >
            <div class="flex justify-center text-[#ff6b76] mb-1">${Icons.users}</div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#b7a8ab]">Serves</div>
            <div class="text-sm font-extrabold text-white mt-0.5">${target}</div>
            <div class="text-[9.5px] font-semibold text-[#ff8790]">Tap to scale</div>
          </button>
        </div>

        ${
          state.showServingPanel
            ? `<div class="surface-elevated p-4 border-[#e53946]/40 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <div class="text-xs font-bold uppercase tracking-wider text-white">Scale Servings</div>
                    <div class="text-[11px] text-[#9f8f92]">Original: ${baseServings} • Prep &amp; cook times stay fixed</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <button id="servings-minus" ${target <= 1 ? 'disabled' : ''} class="w-9 h-9 rounded-xl btn-ghost flex items-center justify-center disabled:opacity-40">${Icons.minus}</button>
                    <span class="w-9 text-center text-lg font-extrabold text-white tabular-nums">${target}</span>
                    <button id="servings-plus" ${target >= 24 ? 'disabled' : ''} class="w-9 h-9 rounded-xl btn-ghost flex items-center justify-center disabled:opacity-40">${Icons.plus}</button>
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                  <div class="flex flex-wrap gap-1.5">
                    ${[
                      { m: 0.5, lbl: '½×' },
                      { m: 1, lbl: '1×' },
                      { m: 2, lbl: '2×' },
                      { m: 3, lbl: '3×' },
                    ]
                      .map(({ m, lbl }) => {
                        const v = Math.max(1, Math.min(24, Math.round(baseServings * m)));
                        return `<button data-set-servings="${v}" class="chip ${target === v ? 'active' : ''}">${lbl} (${v})</button>`;
                      })
                      .join('')}
                  </div>
                  ${
                    isScaled
                      ? `<button id="servings-reset" class="inline-flex items-center gap-1 text-xs font-bold text-[#ff7a85]">${Icons.reset} Reset</button>`
                      : ''
                  }
                </div>
              </div>`
            : ''
        }

        <!-- Launch Interactive Cook Mode + Stash Meal Prep -->
        <div class="space-y-2.5">
          <button
            id="launch-cook-mode-btn"
            class="btn-red w-full py-4 rounded-2xl text-sm flex items-center justify-center gap-2.5"
          >
            ${Icons.flame}
            <span>Start Interactive Cook Mode</span>
            <span class="text-[11px] font-semibold bg-black/25 px-2 py-0.5 rounded-full">Step-by-Step + Timers</span>
          </button>

          <button
            id="stash-this-recipe-btn"
            class="btn-ghost w-full py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 text-sky-200 border-sky-400/25 hover:border-sky-400/50"
          >
            <span class="text-sky-300">${Icons.snowflake}</span>
            <span>Log ${target} ${target === 1 ? 'Serving' : 'Servings'} to Fridge / Freezer</span>
          </button>
        </div>

        <!-- Auto Categories & Custom Collections -->
        <section class="surface-card p-4 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-[#9f8f92]">Categories</span>
            <button id="open-assign-cat-btn" class="text-xs font-bold text-[#ff7a85] hover:underline">+ Custom Category</button>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${flatCats
              .map(
                (c) =>
                  `<span class="px-2.5 py-1 rounded-full text-xs font-medium bg-white/[0.05] text-[#e4d7da] border border-white/[0.07]">${c.icon} ${esc(c.value)}</span>`
              )
              .join('')}
            ${(recipe.customCategoryIds || [])
              .map((id) => state.customCategories.find((c) => c.id === id))
              .filter(Boolean)
              .map(
                (c) =>
                  `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-[#e53946]/18 text-[#ff9aa2] border border-[#e53946]/35">${esc(c.emoji)} ${esc(c.name)}</span>`
              )
              .join('')}
          </div>
        </section>

        <!-- Ingredients -->
        <section class="surface-card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-base font-extrabold text-white">Ingredients</h2>
              ${
                recipe._isBuilding
                  ? `<div class="text-[11px] font-semibold text-[#ff8790] inline-flex items-center gap-1.5 mt-0.5">${Icons.spinner} Building ingredients live with Gemini...</div>`
                  : isScaled
                  ? `<div class="text-[11px] font-semibold text-[#ff8790]">Scaled from ${baseServings} → ${target} servings</div>`
                  : ''
              }
            </div>
            <div class="inline-flex bg-[#130f10] p-1 rounded-xl border border-white/[0.06]">
              ${[0.5, 1, 2, 3]
                .map((m) => {
                  const v = Math.max(1, Math.min(24, Math.round(baseServings * m)));
                  return `<button data-set-servings="${v}" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    target === v ? 'bg-[#e53946] text-white' : 'text-[#9f8f92] hover:text-white'
                  }">${m === 0.5 ? '½×' : `${m}×`}</button>`;
                })
                .join('')}
            </div>
          </div>

          ${
            recipe._isBuilding
              ? `<div class="space-y-3 py-2">
                  ${[78, 62, 85, 55, 72]
                    .map(
                      (w) => `
                        <div class="flex items-center gap-3 animate-pulse">
                          <div class="w-5 h-5 rounded-md bg-white/10 shrink-0"></div>
                          <div class="h-3.5 rounded-full bg-white/10" style="width:${w}%"></div>
                        </div>
                      `
                    )
                    .join('')}
                </div>`
              : `<ul class="divide-y divide-white/[0.06]">`
          }
            ${(recipe.ingredients || [])
              .map((ing, idx) => {
                const checked = !!state.checkedIngredients[idx];
                const scaled = scaleAmount(ing.amount, factor);
                const displayAmt = formatAmountWithMetric(scaled);
                const changed = isScaled && ing.amount && scaled !== ing.amount;
                return `
                  <li>
                    <button data-toggle-ing="${idx}" class="w-full py-3 flex items-start gap-3 text-left group">
                      <span class="mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? 'bg-[#e53946] border-[#e53946] text-white'
                          : 'border-white/25 group-hover:border-[#e53946]'
                      }">${checked ? Icons.check : ''}</span>
                      <span class="text-sm leading-snug ${checked ? 'line-through text-[#6e5f62]' : 'text-[#f2e8ea]'}">
                        ${
                          ing.amount
                            ? `<strong class="font-bold mr-1.5 ${
                                checked
                                  ? 'line-through text-[#6e5f62]'
                                  : changed
                                  ? 'text-[#ff8790] bg-[#e53946]/18 px-1.5 py-0.5 rounded-md'
                                  : 'text-white'
                              }">${esc(displayAmt)}</strong>`
                            : ''
                        }
                        ${esc(formatTextWithMetric(ing.item))}
                      </span>
                    </button>
                  </li>
                `;
              })
              .join('')}
          ${recipe._isBuilding ? '' : '</ul>'}

          <!-- Export Ingredients Dropdown -->
          ${(() => {
            const totalCount = (recipe.ingredients || []).length;
            const uncheckedCount = (recipe.ingredients || []).filter((_, i) => !state.checkedIngredients[i]).length;
            const exportLabel =
              uncheckedCount > 0 && uncheckedCount < totalCount
                ? `Export ${uncheckedCount} Unchecked`
                : `Export Ingredients (${totalCount})`;
            return `
              <div class="pt-3 border-t border-white/[0.07] relative">
                <button
                  id="toggle-export-ing-btn"
                  type="button"
                  class="w-full py-2.5 px-3.5 rounded-2xl bg-[#e53946]/14 border border-[#e53946]/35 text-[#ff9aa2] hover:bg-[#e53946]/22 transition text-xs font-bold flex items-center justify-between gap-2"
                >
                  <span class="inline-flex items-center gap-2">${Icons.share}<span>${exportLabel}</span></span>
                  <span class="transition-transform ${state.showExportMenu ? 'rotate-180' : ''}">${Icons.chevronDown}</span>
                </button>

                ${
                  state.showExportMenu
                    ? `<div class="mt-2 p-1.5 rounded-2xl bg-[#151113] border border-white/15 shadow-xl space-y-1">
                        <button
                          type="button"
                          data-export-ing="keep"
                          class="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] transition flex items-center justify-between text-left"
                        >
                          <span class="flex items-center gap-2.5">
                            <span class="text-base">📝</span>
                            <span>
                              <span class="block text-xs font-bold text-white">Google Keep</span>
                              <span class="block text-[10.5px] text-[#9f8f92]">Best for checkable grocery lists</span>
                            </span>
                          </span>
                          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200">Recommended</span>
                        </button>

                        <button
                          type="button"
                          data-export-ing="tasks"
                          class="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] transition flex items-center justify-between text-left"
                        >
                          <span class="flex items-center gap-2.5">
                            <span class="text-base">✅</span>
                            <span>
                              <span class="block text-xs font-bold text-white">Google Tasks</span>
                              <span class="block text-[10.5px] text-[#9f8f92]">Copy formatted list &amp; open Tasks</span>
                            </span>
                          </span>
                          <span class="text-[#8d7d80]">${Icons.ext}</span>
                        </button>

                        <button
                          type="button"
                          data-export-ing="share"
                          class="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] transition flex items-center justify-between text-left"
                        >
                          <span class="flex items-center gap-2.5">
                            <span class="text-base">📤</span>
                            <span>
                              <span class="block text-xs font-bold text-white">Share to Phone App</span>
                              <span class="block text-[10.5px] text-[#9f8f92]">Keep, Apple Reminders, Notes, Messages</span>
                            </span>
                          </span>
                          <span class="text-[#8d7d80]">${Icons.share}</span>
                        </button>

                        <button
                          type="button"
                          data-export-ing="copy"
                          class="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] transition flex items-center justify-between text-left"
                        >
                          <span class="flex items-center gap-2.5">
                            <span class="text-base">📋</span>
                            <span>
                              <span class="block text-xs font-bold text-white">Copy Shopping List</span>
                              <span class="block text-[10.5px] text-[#9f8f92]">Scaled for ${target} ${target === 1 ? 'serving' : 'servings'}</span>
                            </span>
                          </span>
                          <span class="text-[#8d7d80]">${Icons.copy}</span>
                        </button>
                      </div>`
                    : ''
                }
              </div>
            `;
          })()}
        </section>

        <!-- Instructions -->
        <section class="surface-card p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-base font-extrabold text-white">Instructions</h2>
            ${
              recipe._isBuilding
                ? `<span class="text-[11px] font-semibold text-[#ff8790] inline-flex items-center gap-1">${Icons.spinner} Writing steps...</span>`
                : ''
            }
          </div>
          ${
            recipe._isBuilding
              ? `<div class="space-y-2.5">
                  ${[92, 84, 76]
                    .map(
                      (w) => `
                        <div class="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-start gap-3 animate-pulse">
                          <div class="w-7 h-7 rounded-full bg-[#e53946]/30 shrink-0"></div>
                          <div class="flex-1 space-y-2 pt-1">
                            <div class="h-3 rounded-full bg-white/10" style="width:${w}%"></div>
                            <div class="h-3 rounded-full bg-white/10" style="width:${Math.max(40, w - 28)}%"></div>
                          </div>
                        </div>
                      `
                    )
                    .join('')}
                </div>`
              : `<ol class="space-y-2.5">
            ${(recipe.steps || [])
              .map((step, idx) => {
                const done = !!state.completedSteps[idx];
                return `
                  <li>
                    <button data-toggle-step="${idx}" class="w-full text-left p-3.5 rounded-2xl border transition flex items-start gap-3 ${
                      done
                        ? 'bg-white/[0.02] border-white/[0.04] text-[#6e5f62]'
                        : 'bg-white/[0.04] border-white/[0.07] text-[#efe5e7] hover:border-[#e53946]/45'
                    }">
                      <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        done ? 'bg-white/10 text-[#7f7073]' : 'bg-[#e53946] text-white'
                      }">${done ? Icons.check : idx + 1}</span>
                      <span class="text-sm leading-relaxed ${done ? 'line-through' : ''}">${esc(formatTextWithMetric(step))}</span>
                    </button>
                  </li>
                `;
              })
              .join('')}
          </ol>`
          }
        </section>

        ${
          recipe.tips
            ? `<div class="p-4 rounded-2xl bg-[#e53946]/10 border border-[#e53946]/30 flex items-start gap-3">
                <span class="text-[#ff7a85] shrink-0 mt-0.5">${Icons.bulb}</span>
                <div>
                  <div class="text-[11px] font-bold uppercase tracking-wider text-[#ff8790]">Chef's Tip</div>
                  <p class="text-sm text-[#e8dadc] leading-relaxed mt-0.5">${esc(recipe.tips)}</p>
                </div>
              </div>`
            : ''
        }

        <!-- Drink & Side Pairings Card -->
        <section class="surface-elevated p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="text-[#ff7a85]">${Icons.wine}</span>
              <h2 class="text-sm font-extrabold text-white">Drink &amp; Side Pairings</h2>
            </div>
            <button
              id="suggest-pairings-btn"
              ${state.isPairingsLoading ? 'disabled' : ''}
              class="px-3 py-1.5 rounded-xl bg-[#e53946]/18 border border-[#e53946]/35 text-[#ff8a93] text-xs font-bold inline-flex items-center gap-1"
            >
              ${state.isPairingsLoading ? `${Icons.spinner} Thinking...` : `${Icons.sparkles} ${pairings ? 'Refresh' : 'Suggest'}`}
            </button>
          </div>

          ${
            pairings
              ? `<div class="space-y-2">
                  ${(pairings.drinks || [])
                    .map(
                      (d) => `
                        <div class="p-3 rounded-xl bg-black/25 border border-white/[0.06]">
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-bold text-white">${esc(d.name)}</span>
                            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              /non/i.test(d.type)
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-[#e53946]/20 text-[#ff9aa2]'
                            }">${esc(d.type)}</span>
                          </div>
                          <p class="text-[11px] text-[#a49598] mt-0.5">${esc(d.note)}</p>
                        </div>
                      `
                    )
                    .join('')}
                  ${
                    pairings.sides?.length
                      ? `<div class="flex flex-wrap gap-1.5 pt-1">
                          ${pairings.sides
                            .map((s) => `<span class="px-2.5 py-1 rounded-full text-xs bg-white/[0.05] text-[#e5d8db]">🍽️ ${esc(s)}</span>`)
                            .join('')}
                        </div>`
                      : ''
                  }
                </div>`
              : `<p class="text-xs text-[#9f8f92]">Tap <strong>Suggest</strong> for wine, cocktail, mocktail &amp; side dish ideas tailored to this recipe.</p>`
          }
        </section>

        <!-- Delete Recipe -->
        <div class="pt-2 flex justify-center">
          ${
            state.deleteConfirmId === recipe.id
              ? `<div class="surface-card px-4 py-3 flex items-center gap-3 border-red-500/40">
                  <span class="text-xs font-semibold text-white">Delete recipe?</span>
                  <button id="confirm-delete-recipe" class="px-3 py-1.5 rounded-xl bg-[#e53946] text-white text-xs font-bold">Yes, Delete</button>
                  <button id="cancel-delete-recipe" class="px-3 py-1.5 rounded-xl btn-ghost text-xs font-semibold">Cancel</button>
                </div>`
              : `<button id="ask-delete-recipe" class="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8d7d80] hover:text-[#ff7a85] py-2">${Icons.trash} Delete Recipe</button>`
          }
        </div>
      </main>
    </div>
  `;
}

/* ============================================================================
   INTERACTIVE FULL-SCREEN COOK MODE OVERLAY
   ============================================================================ */
export function renderCookModeOverlay(state, recipe) {
  if (!state.cookMode.active || !recipe) return '';

  const steps = recipe.steps?.length ? recipe.steps : ['Follow the recipe instructions.'];
  const idx = Math.max(0, Math.min(steps.length - 1, state.cookMode.stepIndex));
  const currentStep = steps[idx];
  const progress = Math.round(((idx + 1) / steps.length) * 100);
  const stepTimers = detectStepTimers(currentStep);
  const activeTimer = state.cookMode.timer;

  const baseServings = parseBaseServings(recipe.servings);
  const factor = baseServings > 0 ? state.targetServings / baseServings : 1;

  const isTimerDone = Boolean(activeTimer && activeTimer.remaining <= 0);

  return `
    <div class="cook-overlay ${isTimerDone ? 'cook-timer-done-pulse' : ''}">
      <!-- Cook Mode Top Bar (respects iPhone notch / Dynamic Island safe area) -->
      <div class="px-4 pb-3 flex items-center justify-between gap-2 border-b border-white/[0.08]" style="padding-top: calc(14px + env(safe-area-inset-top, 0px));">
        <button id="exit-cook-mode" class="px-3 py-2 rounded-xl btn-ghost text-xs font-bold inline-flex items-center gap-1.5">
          ${Icons.close} Exit
        </button>

        <div class="text-center min-w-0">
          <div class="text-[11px] font-bold uppercase tracking-wider text-[#ff8790]">
            Step ${idx + 1} of ${steps.length}
          </div>
          <div class="text-xs font-semibold text-[#b7a8ab] truncate max-w-[160px]">${esc(recipe.title)}</div>
        </div>

        <button id="toggle-cook-ingredients" class="px-3 py-2 rounded-xl bg-[#e53946]/18 border border-[#e53946]/40 text-[#ff9aa2] text-xs font-bold inline-flex items-center gap-1.5">
          ${Icons.list} Items
        </button>
      </div>

      <!-- Progress Bar -->
      <div class="h-1.5 w-full bg-white/[0.06]">
        <div class="h-full bg-gradient-to-r from-[#e53946] to-[#ff6b76] transition-all duration-300" style="width:${progress}%"></div>
      </div>

      <!-- Active Running Timer Card (Large Kitchen-Friendly Display & Controls) -->
      ${
        activeTimer
          ? `<div class="mx-4 mt-3 p-4 rounded-2xl space-y-3 ${
              isTimerDone
                ? 'bg-[#e53946] text-white timer-ringing'
                : 'bg-[#25181b] border border-[#e53946]/45 text-white'
            }">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isTimerDone ? 'bg-white/20 text-white' : 'bg-[#e53946]/20 text-[#ff7a85]'
                  }">${Icons.timer}</span>
                  <div class="min-w-0">
                    <div class="text-[11px] font-bold uppercase tracking-wider opacity-85 truncate">
                      ${isTimerDone ? 'Timer Finished!' : esc(activeTimer.label)}
                    </div>
                    <div id="cook-timer-display" class="text-4xl font-black tabular-nums tracking-tight leading-none mt-1">
                      ${formatCountdown(activeTimer.remaining)}
                    </div>
                  </div>
                </div>
                <button id="cook-timer-clear" class="w-10 h-10 rounded-xl bg-black/25 hover:bg-black/40 text-white flex items-center justify-center shrink-0 transition" aria-label="Clear timer">${Icons.close}</button>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                ${
                  activeTimer.remaining > 0
                    ? `<button id="cook-timer-toggle" class="py-3.5 px-4 rounded-xl bg-white/15 hover:bg-white/25 active:scale-[0.98] text-sm font-extrabold text-white transition">
                        ${activeTimer.running ? '⏸ Pause' : '▶ Resume'}
                      </button>
                      <button id="cook-timer-add1" class="py-3.5 px-4 rounded-xl bg-white/[0.12] hover:bg-white/[0.22] active:scale-[0.98] text-sm font-extrabold text-white transition">
                        + 1 min
                      </button>`
                    : `<button id="cook-timer-dismiss" class="py-3.5 px-4 rounded-xl bg-white text-[#b91c28] hover:bg-white/90 active:scale-[0.98] text-sm font-extrabold transition">
                        ✓ Stop Alarm
                      </button>
                      <button id="cook-timer-add1" class="py-3.5 px-4 rounded-xl bg-black/25 hover:bg-black/35 active:scale-[0.98] text-sm font-extrabold text-white transition">
                        + 1 min
                      </button>`
                }
              </div>
            </div>`
          : ''
      }

      <!-- Main Step Focus Card -->
      <div class="flex-1 overflow-y-auto px-4 py-5 flex flex-col justify-between gap-4">
        <div class="cook-step-card p-6 space-y-5">
          <div class="flex items-center justify-between">
            <span class="w-11 h-11 rounded-2xl btn-red text-lg font-extrabold flex items-center justify-center">
              ${idx + 1}
            </span>
            <div class="flex items-center gap-2">
              ${
                state.cookMode.wakeLockActive
                  ? `<span class="text-[10.5px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">Screen Awake</span>`
                  : ''
              }
              <button id="cook-read-aloud" class="px-3 py-2 rounded-xl btn-ghost text-xs font-bold inline-flex items-center gap-1.5">
                ${Icons.speaker} Read
              </button>
            </div>
          </div>

          <p class="text-[22px] sm:text-[24px] font-semibold text-white leading-[1.5]">
            ${esc(formatTextWithMetric(currentStep))}
          </p>

          <!-- Auto-detected Timers for this Step -->
          <div class="pt-2 border-t border-white/[0.08] space-y-2.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-[#9f8f92]">
              ${stepTimers.length ? 'Detected Step Timers' : 'Quick Kitchen Timer'}
            </div>
            <div class="flex flex-wrap gap-2">
              ${stepTimers
                .map(
                  (t) => `
                    <button
                      data-start-timer="${t.seconds}"
                      data-timer-label="${esc(t.label)}"
                      class="px-3.5 py-2 rounded-xl bg-[#e53946]/20 border border-[#e53946]/45 text-[#ff9aa2] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#e53946] hover:text-white transition"
                    >
                      ${Icons.timer} Start ${esc(t.label)}
                    </button>
                  `
                )
                .join('')}
              ${[
                { lbl: '1m', sec: 60 },
                { lbl: '3m', sec: 180 },
                { lbl: '5m', sec: 300 },
                { lbl: '10m', sec: 600 },
              ]
                .map(
                  (q) => `
                    <button
                      data-start-timer="${q.sec}"
                      data-timer-label="${q.lbl} timer"
                      class="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.08] text-[#d5c7ca] text-xs font-semibold hover:border-[#e53946]/45 transition"
                    >
                      +${q.lbl}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>
        </div>

        <!-- Step Dot Selector -->
        <div class="flex items-center justify-center gap-1.5">
          ${steps
            .map(
              (_, i) =>
                `<button data-cook-goto="${i}" aria-label="Go to step ${i + 1}" class="h-2 rounded-full transition-all ${
                  i === idx ? 'w-7 bg-[#e53946]' : i < idx ? 'w-2 bg-[#e53946]/45' : 'w-2 bg-white/20'
                }"></button>`
            )
            .join('')}
        </div>
      </div>

      <!-- Thumb-Friendly Bottom Controls -->
      <div class="px-4 pb-5 pt-3 border-t border-white/[0.08] space-y-2 bg-[#120e10]">
        ${
          idx === steps.length - 1
            ? `<button id="cook-finish-stash-btn" class="w-full py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-xs font-bold inline-flex items-center justify-center gap-1.5">
                ${Icons.snowflake} Finish &amp; Stash Leftovers in Fridge / Freezer
              </button>`
            : ''
        }
        <div class="grid grid-cols-2 gap-3">
          <button
            id="cook-prev-step"
            ${idx === 0 ? 'disabled' : ''}
            class="btn-ghost py-4 rounded-2xl text-sm font-bold disabled:opacity-35"
          >
            ← Previous
          </button>
          ${
            idx === steps.length - 1
              ? `<button id="cook-finish-btn" class="btn-red py-4 rounded-2xl text-sm font-extrabold">Finish Dish 🎉</button>`
              : `<button id="cook-next-step" class="btn-red py-4 rounded-2xl text-sm font-extrabold">Next Step →</button>`
          }
        </div>
      </div>

      <!-- Slide-up Ingredients Drawer inside Cook Mode -->
      ${
        state.cookMode.showIngredients
          ? `<div class="sheet-backdrop" id="cook-ing-backdrop">
              <div class="sheet-panel space-y-4">
                <div class="sheet-handle"></div>
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="text-base font-extrabold text-white">Ingredients</h3>
                    <p class="text-xs text-[#9f8f92]">Scaled for ${state.targetServings} servings</p>
                  </div>
                  <button id="close-cook-ingredients" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
                </div>
                <ul class="divide-y divide-white/[0.06] max-h-[55dvh] overflow-y-auto">
                  ${(recipe.ingredients || [])
                    .map((ing, i) => {
                      const checked = !!state.checkedIngredients[i];
                      const scaled = scaleAmount(ing.amount, factor);
                      return `
                        <li>
                          <button data-toggle-ing="${i}" class="w-full py-3 flex items-start gap-3 text-left">
                            <span class="mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              checked ? 'bg-[#e53946] border-[#e53946] text-white' : 'border-white/25'
                            }">${checked ? Icons.check : ''}</span>
                            <span class="text-sm ${checked ? 'line-through text-[#6e5f62]' : 'text-white'}">
                              ${ing.amount ? `<strong class="text-[#ff9aa2] mr-1.5">${esc(formatAmountWithMetric(scaled))}</strong>` : ''}
                              ${esc(formatTextWithMetric(ing.item))}
                            </span>
                          </button>
                        </li>
                      `;
                    })
                    .join('')}
                </ul>
              </div>
            </div>`
          : ''
      }
    </div>
  `;
}

/* ============================================================================
   BOTTOM SHEETS (Settings / API Key, Photo Manager, New Category, Assign Cat, Edit)
   ============================================================================ */
export function renderActiveSheet(state, selectedRecipe) {
  const sheet = state.activeSheet;
  if (!sheet) return '';

  if (sheet === 'welcome-name') {
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-5">
          <div class="sheet-handle"></div>
          <div class="text-center space-y-2 pt-1">
            <div class="w-12 h-12 rounded-2xl mx-auto bg-gradient-to-br from-[#2b1519] to-[#140e10] border border-[#e53946]/45 flex items-center justify-center text-sm font-black tracking-tighter">
              <span class="text-white">R</span><span class="text-[#ff5260]">2</span><span class="text-white">R</span>
            </div>
            <h2 class="text-xl font-extrabold text-white">Welcome to your kitchen</h2>
            <p class="text-xs text-[#b7a8ab] leading-relaxed max-w-[280px] mx-auto">
              What should we call you? We'll greet you warmly every time you open your recipe vault.
            </p>
          </div>
          <form id="welcome-name-form" class="space-y-3.5">
            <input
              id="welcome-name-input"
              type="text"
              autocomplete="given-name"
              placeholder="Your first name (e.g. Jonah)"
              value="${esc(state.settings.userName || '')}"
              class="input-dark w-full px-4 py-3.5 rounded-2xl text-sm text-center font-semibold"
              maxlength="32"
            />
            <button type="submit" class="btn-red w-full py-3.5 rounded-2xl text-sm font-extrabold">
              Let's Cook ✨
            </button>
            <button type="button" id="skip-welcome-name" class="w-full py-2 text-xs font-semibold text-[#8d7d80] hover:text-white transition">
              Maybe later
            </button>
          </form>
        </div>
      </div>
    `;
  }

  if (sheet === 'settings') {
    const s = state.settings;
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-5">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-lg font-extrabold text-white">Kitchen &amp; AI Settings</h2>
              <p class="text-xs text-[#9f8f92]">Stored only on your device. Never sent anywhere else.</p>
            </div>
            <button data-close-sheet="btn" aria-label="Close settings" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <div class="space-y-1.5">
            <label for="settings-user-name" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
              Your Name
            </label>
            <input
              id="settings-user-name"
              type="text"
              value="${esc(state.draftUserName ?? s.userName ?? '')}"
              placeholder="e.g. Jonah"
              maxlength="32"
              class="input-dark w-full px-3.5 py-3 rounded-2xl text-sm"
            />
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label for="settings-api-key" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">
                Google AI Studio API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-bold text-[#ff7a85] inline-flex items-center gap-1 hover:underline"
              >
                Get free key ${Icons.ext}
              </a>
            </div>
            <div class="relative">
              <input
                id="settings-api-key"
                type="${state.showApiKeyText ? 'text' : 'password'}"
                value="${esc(state.draftApiKey)}"
                placeholder="AIzaSy..."
                class="input-dark w-full pl-3.5 pr-11 py-3 rounded-2xl text-sm"
              />
              <button
                type="button"
                id="toggle-show-key"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-[#9f8f92] hover:text-white"
                aria-label="Show or hide key"
              >
                ${Icons.eye}
              </button>
            </div>
            <p class="text-[11px] text-[#8d7d80] leading-relaxed">
              This single key powers smart Reel/URL extraction, auto-categorization, AI food thumbnails, Crave AI matching, and drink pairings — no personal Gemini login needed.
            </p>
          </div>

          <div class="space-y-1.5">
            <label for="settings-model" class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Gemini Model</label>
            <select id="settings-model" class="input-dark w-full px-3.5 py-3 rounded-2xl text-sm">
              <option value="auto" ${!s.model || s.model === 'auto' ? 'selected' : ''}>Auto — Flash → Flash-Lite on limit (Recommended)</option>
              <option value="auto-lite" ${s.model === 'auto-lite' ? 'selected' : ''}>Flash-Lite First — Max Free Quota &amp; Speed</option>
              ${(state.discoveredModels || [])
                .slice(0, 8)
                .map(
                  (m) =>
                    `<option value="${esc(m.id)}" ${s.model === m.id ? 'selected' : ''}>${esc(m.displayName || m.id)} (${esc(m.id)})</option>`
                )
                .join('')}
              ${
                !(state.discoveredModels || []).length
                  ? `<option value="gemini-flash-latest" ${s.model === 'gemini-flash-latest' ? 'selected' : ''}>gemini-flash-latest</option>
                     <option value="gemini-flash-lite-latest" ${s.model === 'gemini-flash-lite-latest' ? 'selected' : ''}>gemini-flash-lite-latest</option>
                     <option value="gemini-pro-latest" ${s.model === 'gemini-pro-latest' ? 'selected' : ''}>gemini-pro-latest</option>`
                  : ''
              }
            </select>
          </div>

          ${
            state.keyTestStatus
              ? `<div class="p-3 rounded-xl text-xs font-semibold ${
                  state.keyTestStatus.ok
                    ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200'
                    : 'bg-red-500/15 border border-red-400/35 text-red-200'
                }">${esc(state.keyTestStatus.message)}</div>`
              : ''
          }

          <div class="grid grid-cols-2 gap-2.5">
            <button id="test-api-key-btn" type="button" ${state.isTestingKey ? 'disabled' : ''} class="btn-ghost py-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5">
              ${state.isTestingKey ? `${Icons.spinner} Testing...` : 'Test Key'}
            </button>
            <button id="save-api-settings-btn" type="button" class="btn-red py-3 rounded-2xl text-xs font-extrabold">
              Save Key
            </button>
          </div>

          <div class="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <button id="clear-api-key-btn" type="button" class="text-xs font-semibold text-[#9f8f92] hover:text-[#ff7a85]">Clear Key</button>
            <div class="flex items-center gap-2">
              <button id="export-vault-btn" type="button" class="px-3 py-1.5 rounded-xl btn-ghost text-[11px] font-semibold">Export Backup</button>
              <label class="px-3 py-1.5 rounded-xl btn-ghost text-[11px] font-semibold cursor-pointer">
                Import Backup
                <input id="import-vault-file" type="file" accept="application/json" class="hidden" />
              </label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (sheet === 'new-category') {
    const emojis = ['🔥', '⚡', '🥡', '🍷', '🥗', '🍝', '🌶️', '🍰', '🎉', '❤️', '🍳', '🥩'];
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-4">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-extrabold text-white">Create Custom Category</h2>
            <button data-close-sheet="btn" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <form id="create-cat-form" class="space-y-4">
            <div class="space-y-1.5">
              <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Category Name</label>
              <input id="new-cat-name" required value="${esc(state.newCatName || '')}" placeholder="e.g. Friday Fakeaways, Summer BBQ..." class="input-dark w-full px-3.5 py-3 rounded-2xl text-sm" />
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Pick an Icon</label>
              <div class="flex flex-wrap gap-2">
                ${emojis
                  .map(
                    (em) => `
                      <button
                        type="button"
                        data-pick-emoji="${em}"
                        class="w-10 h-10 rounded-xl text-lg flex items-center justify-center border transition ${
                          state.newCatEmoji === em
                            ? 'bg-[#e53946]/25 border-[#e53946]'
                            : 'bg-white/[0.04] border-white/[0.08]'
                        }"
                      >${em}</button>
                    `
                  )
                  .join('')}
              </div>
            </div>

            <button type="submit" class="btn-red w-full py-3.5 rounded-2xl text-sm font-extrabold">Create Category</button>
          </form>
        </div>
      </div>
    `;
  }

  if (sheet === 'assign-categories' && selectedRecipe) {
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-4">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-extrabold text-white">Custom Categories</h2>
            <button data-close-sheet="btn" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <div class="space-y-2">
            ${state.customCategories
              .map((cat) => {
                const assigned = (selectedRecipe.customCategoryIds || []).includes(cat.id);
                return `
                  <button
                    data-toggle-recipe-cat="${esc(cat.id)}"
                    class="w-full p-3.5 rounded-2xl border flex items-center justify-between transition ${
                      assigned
                        ? 'bg-[#e53946]/18 border-[#e53946]/55 text-white'
                        : 'bg-white/[0.03] border-white/[0.07] text-[#cfc0c3]'
                    }"
                  >
                    <span class="flex items-center gap-2.5 text-sm font-bold">
                      <span class="text-lg">${esc(cat.emoji)}</span>
                      <span>${esc(cat.name)}</span>
                    </span>
                    <span class="w-6 h-6 rounded-full flex items-center justify-center ${
                      assigned ? 'bg-[#e53946] text-white' : 'border border-white/25'
                    }">${assigned ? Icons.check : ''}</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <button id="open-new-cat-from-assign" class="btn-ghost w-full py-3 rounded-2xl text-xs font-bold text-[#ff8790]">
            + Create Another Custom Category
          </button>
        </div>
      </div>
    `;
  }

  if (sheet === 'photo' && selectedRecipe) {
    const hasKey = Boolean(state.settings.apiKey?.trim());
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-4">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-extrabold text-white">Recipe Thumbnail</h2>
            <button data-close-sheet="btn" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <div class="w-full aspect-[16/10] rounded-2xl overflow-hidden bg-[#130f10] border border-white/10">
            <img
              src="${esc(getThumbSrc(selectedRecipe))}"
              alt="${esc(selectedRecipe.title)}"
              class="w-full h-full object-cover"
              onerror="this.onerror=null;this.src='${getFallbackSvgAttr(selectedRecipe)}';"
            />
          </div>

          <button
            id="generate-ai-photo-btn"
            ${state.isGeneratingPhoto ? 'disabled' : ''}
            class="btn-red w-full py-3.5 rounded-2xl text-sm inline-flex items-center justify-center gap-2"
          >
            ${
              state.isGeneratingPhoto
                ? `${Icons.spinner}<span>Generating food photo with AI...</span>`
                : `${Icons.sparkles}<span>${hasKey ? 'Generate Fresh AI Photo' : 'Add API Key to Generate AI Photo'}</span>`
            }
          </button>

          <label class="btn-ghost w-full py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
            ${Icons.camera}
            <span>Upload Screenshot or Photo</span>
            <input id="upload-recipe-photo" type="file" accept="image/*" class="hidden" />
          </label>

          <form id="photo-url-form" class="flex gap-2">
            <input
              id="custom-photo-url"
              type="url"
              placeholder="Or paste an image URL..."
              class="input-dark flex-1 px-3 py-2.5 rounded-xl text-xs"
            />
            <button type="submit" class="px-4 py-2.5 rounded-xl btn-ghost text-xs font-bold">Use</button>
          </form>
        </div>
      </div>
    `;
  }

  if (sheet === 'edit' && selectedRecipe) {
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-4">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-extrabold text-white">Edit Recipe</h2>
            <button data-close-sheet="btn" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <form id="edit-recipe-form" class="space-y-3.5">
            <div class="space-y-1">
              <label class="text-xs font-bold text-[#b7a8ab]">Title</label>
              <input name="title" value="${esc(selectedRecipe.title)}" class="input-dark w-full px-3 py-2.5 rounded-xl text-sm" />
            </div>
            <div class="grid grid-cols-3 gap-2">
              <div class="space-y-1">
                <label class="text-xs font-bold text-[#b7a8ab]">Prep</label>
                <input name="prepTime" value="${esc(selectedRecipe.prepTime)}" class="input-dark w-full px-3 py-2 rounded-xl text-sm" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-[#b7a8ab]">Cook</label>
                <input name="cookTime" value="${esc(selectedRecipe.cookTime)}" class="input-dark w-full px-3 py-2 rounded-xl text-sm" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-[#b7a8ab]">Serves</label>
                <input name="servings" value="${esc(selectedRecipe.servings)}" class="input-dark w-full px-3 py-2 rounded-xl text-sm" />
              </div>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-[#b7a8ab]">Ingredients (one per line)</label>
              <textarea name="ingredients" rows="5" class="input-dark w-full p-3 rounded-xl text-sm">${esc(
                (selectedRecipe.ingredients || []).map((i) => (i.amount ? `${i.amount} ${i.item}` : i.item)).join('\n')
              )}</textarea>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-[#b7a8ab]">Steps (one per line)</label>
              <textarea name="steps" rows="5" class="input-dark w-full p-3 rounded-xl text-sm">${esc(
                (selectedRecipe.steps || []).join('\n')
              )}</textarea>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-[#b7a8ab]">Chef's Tip</label>
              <input name="tips" value="${esc(selectedRecipe.tips || '')}" class="input-dark w-full px-3 py-2 rounded-xl text-sm" />
            </div>
            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <button type="button" data-close-sheet="btn" class="btn-ghost py-3 rounded-2xl text-xs font-bold">Cancel</button>
              <button type="submit" class="btn-red py-3 rounded-2xl text-xs font-extrabold">Save Changes</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (sheet === 'log-stash') {
    const d = state.stashDraft;
    return `
      <div class="sheet-backdrop" data-close-sheet="backdrop">
        <div class="sheet-panel space-y-4">
          <div class="sheet-handle"></div>
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-lg font-extrabold text-white">Log to Fridge / Freezer</h2>
              <p class="text-xs text-[#9f8f92]">Track meal prep servings &amp; freshness days</p>
            </div>
            <button data-close-sheet="btn" class="p-2 rounded-xl btn-ghost">${Icons.close}</button>
          </div>

          <form id="log-stash-form" class="space-y-4">
            <div class="space-y-1.5">
              <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Pick a Saved Recipe</label>
              <select id="stash-recipe-select" class="input-dark w-full px-3.5 py-3 rounded-2xl text-sm">
                <option value="">Custom meal (type name below)...</option>
                ${state.recipes
                  .map(
                    (r) =>
                      `<option value="${esc(r.id)}" ${d.recipeId === r.id ? 'selected' : ''}>${esc(r.title)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Meal Name</label>
              <input
                id="stash-title-input"
                required
                value="${esc(d.title)}"
                placeholder="e.g. Butter Chicken, Beef Bolognese..."
                class="input-dark w-full px-3.5 py-3 rounded-2xl text-sm"
              />
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-draft-loc="fridge"
                class="py-3 rounded-2xl text-xs font-bold border transition ${
                  d.location === 'fridge'
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#b7a8ab]'
                }"
              >
                🧊 Fridge (3–4 days)
              </button>
              <button
                type="button"
                data-draft-loc="freezer"
                class="py-3 rounded-2xl text-xs font-bold border transition ${
                  d.location === 'freezer'
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#b7a8ab]'
                }"
              >
                ❄️ Freezer (2 months)
              </button>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Servings</label>
                <div class="flex items-center gap-2">
                  <button type="button" id="draft-serv-minus" class="w-10 h-10 rounded-xl btn-ghost flex items-center justify-center">${Icons.minus}</button>
                  <span class="flex-1 text-center text-lg font-extrabold text-white tabular-nums">${d.servings}</span>
                  <button type="button" id="draft-serv-plus" class="w-10 h-10 rounded-xl btn-ghost flex items-center justify-center">${Icons.plus}</button>
                </div>
              </div>

              <div class="space-y-1.5">
                <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Days Already Stored</label>
                <input
                  id="stash-days-input"
                  type="number"
                  min="0"
                  max="180"
                  value="${d.daysAgo}"
                  class="input-dark w-full px-3.5 py-2.5 rounded-xl text-sm text-center font-bold"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-bold uppercase tracking-wider text-[#b7a8ab]">Container / Reheat Note (optional)</label>
              <input
                id="stash-note-input"
                value="${esc(d.note)}"
                placeholder="e.g. Glass container, microwave 2m 30s..."
                class="input-dark w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>

            <button type="submit" class="btn-red w-full py-3.5 rounded-2xl text-sm font-extrabold">
              Save to ${d.location === 'fridge' ? 'Virtual Fridge' : 'Virtual Freezer'}
            </button>
          </form>
        </div>
      </div>
    `;
  }

  return '';
}
