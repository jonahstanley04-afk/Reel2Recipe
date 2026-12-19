/**
 * Reel to Recipe — Main Application Controller
 * Manages mobile navigation, state, Share Sheet params, Interactive Cook Mode timers/wake-lock,
 * AI extraction, thumbnails, Crave AI matcher, and custom categories.
 */

import { autoCategorizeRecipe } from './categories.js';
import {
  compressDataUrl,
  detectSource,
  enrichCategoriesWithGemini,
  extractRecipe,
  fetchUrlFromServer,
  generateRecipeThumbnail,
  matchCravingWithRecipes,
  suggestRecipePairings,
  testGeminiApiKey,
} from './extractor.js';
import { formatAmountWithMetric, parseBaseServings, parseIngredientLine, scaleAmount } from './scaler.js';
import {
  loadAppData,
  SAMPLE_IMPORTS,
  saveCustomCategories,
  saveRecipes,
  saveSettings,
  saveStash,
} from './storage.js';
import {
  formatCountdown,
  renderActiveFilterBannerHtml,
  renderActiveSheet,
  renderBottomNav,
  renderCategoriesView,
  renderCookModeOverlay,
  renderCraveView,
  renderExtractionLoader,
  renderFavoritesView,
  renderImportView,
  renderRecipeDetailView,
  renderSourceBadge,
  renderStashView,
  renderTopHeader,
  renderVaultFeedHtml,
  renderVaultView,
} from './ui.js';

const initial = loadAppData();

const state = {
  recipes: initial.recipes,
  customCategories: initial.customCategories,
  stash: initial.stash,
  settings: initial.settings,

  // Navigation
  activeTab: 'vault', // 'vault' | 'categories' | 'import' | 'crave' | 'favorites' | 'stash'
  selectedRecipeId: null,

  // Virtual Fridge & Freezer
  stashFilter: 'all', // 'all' | 'fridge' | 'freezer'
  stashSort: 'priority', // 'priority' | 'newest' | 'servings'
  stashDraft: {
    recipeId: '',
    title: '',
    location: 'freezer',
    servings: 2,
    daysAgo: 0,
    note: '',
  },

  // Vault Filters
  searchQuery: '',
  sourceFilter: 'All',
  activeAutoCat: '',
  activeCustomCatId: '',

  // Import Form
  importUrl: '',
  importCaption: '',
  importScreenshots: [],
  importVideo: null, // { file, name, sizeMB }
  fromShareSheet: false,
  isExtracting: false,
  extractStatus: '',
  importError: '',

  // Recipe Detail
  targetServings: 2,
  showServingPanel: false,
  showExportMenu: false,
  checkedIngredients: {},
  completedSteps: {},
  deleteConfirmId: null,
  recipePairings: {},
  isPairingsLoading: false,

  // Interactive Cook Mode
  cookMode: {
    active: false,
    stepIndex: 0,
    showIngredients: false,
    wakeLockActive: false,
    timer: null, // { label, total, remaining, running }
  },

  // Crave AI ("I don't know what I feel like")
  craveAnswers: {
    mood: 'Cozy & Warm',
    temperature: 'Either',
    time: 'Any time',
    protein: 'Anything',
    note: '',
  },
  isCraveLoading: false,
  craveResult: null,

  // Bottom Sheets
  activeSheet: null, // 'welcome-name' | 'settings' | 'new-category' | 'assign-categories' | 'photo' | 'edit' | 'log-stash'
  draftApiKey: initial.settings.apiKey || '',
  draftUserName: initial.settings.userName || '',
  discoveredModels: [],
  showApiKeyText: false,
  isTestingKey: false,
  keyTestStatus: null,
  newCatName: '',
  newCatEmoji: '🔥',
  isGeneratingPhoto: false,
  bgThumbIds: {},
};

let timerInterval = null;
let alarmRepeatInterval = null;
let sharedAudioCtx = null;
let wakeLockSentinel = null;

/* ============================================================================
   Helpers: Toast, Chime, Wake Lock, Speech
   ============================================================================ */
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function unlockTimerAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    // Play silent 1-sample buffer to unlock audio on iOS Safari during user tap
    const buf = sharedAudioCtx.createBuffer(1, 1, 22050);
    const src = sharedAudioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(sharedAudioCtx.destination);
    src.start(0);
  } catch {
    // Ignore audio context block
  }
}

function playTimerChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const now = sharedAudioCtx.currentTime;
    // Warm, audible 3-note kitchen timer bell chime with gentle overtone
    [880, 1108.73, 1318.51].forEach((freq, i) => {
      const start = now + i * 0.17;
      const osc = sharedAudioCtx.createOscillator();
      const harmonic = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.24, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain);
      harmonic.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 0.58);
      harmonic.stop(start + 0.58);
    });
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch {
    // Ignore audio context block
  }
}

function stopAlarmRepeat() {
  if (alarmRepeatInterval) {
    clearInterval(alarmRepeatInterval);
    alarmRepeatInterval = null;
  }
}

function startAlarmRepeat() {
  stopAlarmRepeat();
  playTimerChime();
  let count = 1;
  alarmRepeatInterval = setInterval(() => {
    if (!state.cookMode.active || !state.cookMode.timer || state.cookMode.timer.remaining > 0 || count >= 12) {
      stopAlarmRepeat();
      return;
    }
    count += 1;
    playTimerChime();
  }, 2400);
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    state.cookMode.wakeLockActive = true;
    wakeLockSentinel.addEventListener('release', () => {
      state.cookMode.wakeLockActive = false;
    });
  } catch {
    state.cookMode.wakeLockActive = false;
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {
      // ignore
    }
    wakeLockSentinel = null;
  }
  state.cookMode.wakeLockActive = false;
}

function stopTimerInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startCookTimer(seconds, label) {
  unlockTimerAudio();
  stopTimerInterval();
  stopAlarmRepeat();
  state.cookMode.timer = { label, total: seconds, remaining: seconds, running: true };
  timerInterval = setInterval(() => {
    const t = state.cookMode.timer;
    if (!t || !t.running) return;
    t.remaining = Math.max(0, t.remaining - 1);
    if (t.remaining === 0) {
      t.running = false;
      stopTimerInterval();
      startAlarmRepeat();
      showToast(`Timer done: ${t.label}!`);
      renderCookLayer();
      return;
    }
    // Zero-flicker in-place timer text update (avoids rebuilding Cook Mode DOM every second!)
    const disp = document.getElementById('cook-timer-display');
    if (disp) {
      disp.textContent = formatCountdown(t.remaining);
    } else {
      renderCookLayer();
    }
  }, 1000);
  renderCookLayer();
}

function getSelectedRecipe() {
  return state.recipes.find((r) => r.id === state.selectedRecipeId) || null;
}

function openRecipe(id, launchCook = false) {
  const found = state.recipes.find((r) => r.id === id);
  if (!found) return;
  state.selectedRecipeId = id;
  state.targetServings = parseBaseServings(found.servings);
  state.showServingPanel = false;
  state.showExportMenu = false;
  state.checkedIngredients = {};
  state.completedSteps = {};
  state.deleteConfirmId = null;
  state.activeSheet = null;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (launchCook) {
    enterCookMode();
  } else {
    render();
  }
}

async function enterCookMode() {
  state.cookMode.active = true;
  state.cookMode.stepIndex = 0;
  state.cookMode.showIngredients = false;
  await acquireWakeLock();
  render();
}

async function exitCookMode() {
  state.cookMode.active = false;
  state.cookMode.showIngredients = false;
  stopTimerInterval();
  stopAlarmRepeat();
  state.cookMode.timer = null;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  await releaseWakeLock();
  render();
}

function openSettingsSheet() {
  state.draftApiKey = state.settings.apiKey || '';
  state.draftUserName = state.settings.userName || '';
  state.keyTestStatus = null;
  state.showApiKeyText = false;
  state.activeSheet = 'settings';
  renderSheetLayer();
}

function openLogStashSheet(recipe = null, defaultServings = 2) {
  state.stashDraft = {
    recipeId: recipe ? recipe.id : '',
    title: recipe ? recipe.title : '',
    location: 'freezer',
    servings: Math.max(1, Math.min(24, defaultServings || 2)),
    daysAgo: 0,
    note: '',
  };
  state.activeSheet = 'log-stash';
  renderSheetLayer();
}

/* ============================================================================
   Render Orchestration
   ============================================================================ */
function syncBodyScrollLock() {
  const locked = Boolean(state.activeSheet || state.cookMode.active || state.isExtracting);
  document.body.classList.toggle('modal-open', locked);
}

function renderLoaderLayer() {
  const root = document.getElementById('loader-root');
  if (!root) return;
  if (state.isExtracting) {
    const statusEl = document.getElementById('extract-loader-status');
    if (statusEl) {
      statusEl.textContent = state.extractStatus || 'Extracting & categorizing with Gemini AI...';
    } else {
      root.innerHTML = renderExtractionLoader(state);
    }
  } else {
    root.innerHTML = '';
  }
  syncBodyScrollLock();
}

function render() {
  const app = document.getElementById('app');
  const selected = getSelectedRecipe();

  if (selected) {
    app.innerHTML = renderRecipeDetailView(state, selected);
  } else {
    let body = '';
    if (state.activeTab === 'vault') body = renderVaultView(state);
    else if (state.activeTab === 'categories') body = renderCategoriesView(state);
    else if (state.activeTab === 'import') body = renderImportView(state);
    else if (state.activeTab === 'crave') body = renderCraveView(state);
    else if (state.activeTab === 'favorites') body = renderFavoritesView(state);
    else if (state.activeTab === 'stash') body = renderStashView(state);

    app.innerHTML = renderTopHeader(state) + body + renderBottomNav(state);
  }

  renderSheetLayer();
  renderCookLayer();
  renderLoaderLayer();
  bindMainEvents();
}

function renderSheetLayer() {
  const root = document.getElementById('sheet-root');
  root.innerHTML = renderActiveSheet(state, getSelectedRecipe());
  syncBodyScrollLock();
  bindSheetEvents();
}

function renderCookLayer() {
  const root = document.getElementById('cook-root');
  root.innerHTML = renderCookModeOverlay(state, getSelectedRecipe());
  syncBodyScrollLock();
  bindCookEvents();
}

/* ============================================================================
   Event Binding — Main App Views
   ============================================================================ */
function bindMainEvents() {
  // Bottom Nav & Header Tab Switches
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => {
      state.activeTab = btn.dataset.nav;
      state.selectedRecipeId = null;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      render();
    };
  });

  const openSettingsBtn = document.getElementById('open-settings-btn');
  if (openSettingsBtn) openSettingsBtn.onclick = openSettingsSheet;

  const bannerKeyBtn = document.getElementById('banner-setup-key');
  if (bannerKeyBtn) bannerKeyBtn.onclick = openSettingsSheet;

  const dismissApiBanner = document.getElementById('dismiss-api-banner');
  if (dismissApiBanner) {
    dismissApiBanner.onclick = () => {
      state.settings.hideApiBanner = true;
      saveSettings(state.settings);
      render();
    };
  }

  // Favorite heart toggle (cards + detail)
  document.querySelectorAll('[data-toggle-fav]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.toggleFav;
      const recipe = state.recipes.find((r) => r.id === id);
      if (!recipe) return;
      recipe.isFavorite = !recipe.isFavorite;
      saveRecipes(state.recipes);
      showToast(recipe.isFavorite ? 'Added to Favorites ❤️' : 'Removed from Favorites');
      render();
    };
  });

  // Open recipe card
  document.querySelectorAll('[data-open-recipe]').forEach((el) => {
    el.onclick = () => openRecipe(el.dataset.openRecipe, false);
  });

  document.querySelectorAll('[data-quick-cook]').forEach((el) => {
    el.onclick = () => openRecipe(el.dataset.quickCook, true);
  });

  // Vault Search (zero-flicker in-place feed update!)
  const bindVaultFeedCardClicks = (container) => {
    container.querySelectorAll('[data-toggle-fav]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.toggleFav;
        const recipe = state.recipes.find((r) => r.id === id);
        if (!recipe) return;
        recipe.isFavorite = !recipe.isFavorite;
        saveRecipes(state.recipes);
        showToast(recipe.isFavorite ? 'Added to Favorites ❤️' : 'Removed from Favorites');
        render();
      };
    });
    container.querySelectorAll('[data-open-recipe]').forEach((el) => {
      el.onclick = () => openRecipe(el.dataset.openRecipe, false);
    });
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.onclick = () => {
        state.activeTab = btn.dataset.nav;
        state.selectedRecipeId = null;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        render();
      };
    });
  };

  const searchInput = document.getElementById('vault-search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');
  if (searchInput) {
    searchInput.oninput = (e) => {
      state.searchQuery = e.target.value;
      const hasQ = Boolean(state.searchQuery.trim());
      if (clearSearchBtn) clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
      document.getElementById('vault-hero-section')?.classList.toggle('hidden', hasQ);
      document.getElementById('vault-recent-section')?.classList.toggle('hidden', hasQ);
      const feed = document.getElementById('vault-feed-container');
      if (feed) {
        feed.innerHTML = renderVaultFeedHtml(state);
        bindVaultFeedCardClicks(feed);
      } else {
        render();
      }
    };
  }
  if (clearSearchBtn) {
    clearSearchBtn.onclick = () => {
      state.searchQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      clearSearchBtn.classList.add('hidden');
      document.getElementById('vault-hero-section')?.classList.remove('hidden');
      document.getElementById('vault-recent-section')?.classList.remove('hidden');
      const feed = document.getElementById('vault-feed-container');
      if (feed) {
        feed.innerHTML = renderVaultFeedHtml(state);
        bindVaultFeedCardClicks(feed);
      } else {
        render();
      }
    };
  }

  // In-place zero-jump filter updater for Vault category & source chips
  const updateVaultFiltersInPlace = () => {
    document.querySelectorAll('[data-filter-source]').forEach((el) => {
      el.classList.toggle('active', el.dataset.filterSource === state.sourceFilter);
    });
    document.querySelectorAll('[data-filter-autocat]').forEach((el) => {
      el.classList.toggle('active', el.dataset.filterAutocat === state.activeAutoCat);
    });
    const bannerSlot = document.getElementById('vault-active-filter-slot');
    if (bannerSlot) {
      bannerSlot.innerHTML = renderActiveFilterBannerHtml(state);
      const clearBtn = document.getElementById('clear-vault-filters');
      if (clearBtn) {
        clearBtn.onclick = () => {
          state.activeAutoCat = '';
          state.activeCustomCatId = '';
          state.sourceFilter = 'All';
          updateVaultFiltersInPlace();
        };
      }
    }
    const feed = document.getElementById('vault-feed-container');
    if (feed) {
      feed.innerHTML = renderVaultFeedHtml(state);
      bindVaultFeedCardClicks(feed);
    } else {
      render();
    }
  };

  document.querySelectorAll('[data-filter-source]').forEach((btn) => {
    btn.onclick = () => {
      state.sourceFilter = btn.dataset.filterSource;
      if (state.sourceFilter === 'All') {
        state.activeAutoCat = '';
        state.activeCustomCatId = '';
      }
      updateVaultFiltersInPlace();
    };
  });

  document.querySelectorAll('[data-filter-autocat]').forEach((btn) => {
    btn.onclick = () => {
      const val = btn.dataset.filterAutocat;
      state.activeAutoCat = state.activeAutoCat === val ? '' : val;
      state.activeCustomCatId = '';
      updateVaultFiltersInPlace();
    };
  });

  const clearVaultFilters = document.getElementById('clear-vault-filters');
  if (clearVaultFilters) {
    clearVaultFilters.onclick = () => {
      state.activeAutoCat = '';
      state.activeCustomCatId = '';
      state.sourceFilter = 'All';
      updateVaultFiltersInPlace();
    };
  }

  // Categories Tab
  const openNewCatBtn = document.getElementById('open-new-cat-btn');
  if (openNewCatBtn) {
    openNewCatBtn.onclick = () => {
      state.newCatName = '';
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }
  const openNewCatEmpty = document.getElementById('open-new-cat-empty');
  if (openNewCatEmpty) {
    openNewCatEmpty.onclick = () => {
      state.newCatName = '';
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }

  // Virtual Fridge & Freezer Controls
  const openLogStashBtn = document.getElementById('open-log-stash-btn');
  if (openLogStashBtn) openLogStashBtn.onclick = () => openLogStashSheet();
  const openLogStashEmpty = document.getElementById('open-log-stash-empty');
  if (openLogStashEmpty) openLogStashEmpty.onclick = () => openLogStashSheet();

  document.querySelectorAll('[data-stash-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.stashFilter = btn.dataset.stashFilter;
      render();
    };
  });

  document.querySelectorAll('[data-stash-sort]').forEach((btn) => {
    btn.onclick = () => {
      state.stashSort = btn.dataset.stashSort;
      render();
    };
  });

  document.querySelectorAll('[data-stash-delta]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.stashDelta;
      const delta = parseInt(btn.dataset.delta, 10) || 0;
      const item = state.stash.find((s) => s.id === id);
      if (!item) return;
      item.servings = Math.max(0, (item.servings || 0) + delta);
      if (item.servings === 0) {
        state.stash = state.stash.filter((s) => s.id !== id);
        showToast(`Finished last serving of ${item.title}!`);
      } else {
        showToast(delta < 0 ? `Ate 1 serving (${item.servings} left)` : `Updated to ${item.servings} servings`);
      }
      saveStash(state.stash);
      render();
    };
  });

  document.querySelectorAll('[data-stash-move]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.stashMove;
      const item = state.stash.find((s) => s.id === id);
      if (!item) return;
      item.location = item.location === 'fridge' ? 'freezer' : 'fridge';
      // Reset timer when moved to fridge to thaw or frozen fresh
      item.storedAt = Date.now();
      saveStash(state.stash);
      showToast(`Moved to ${item.location === 'fridge' ? '🧊 Fridge' : '❄️ Freezer'}!`);
      render();
    };
  });

  document.querySelectorAll('[data-browse-autocat]').forEach((btn) => {
    btn.onclick = () => {
      state.activeAutoCat = btn.dataset.browseAutocat;
      state.activeCustomCatId = '';
      state.sourceFilter = 'All';
      state.activeTab = 'vault';
      render();
    };
  });

  document.querySelectorAll('[data-browse-custom]').forEach((btn) => {
    btn.onclick = () => {
      state.activeCustomCatId = btn.dataset.browseCustom;
      state.activeAutoCat = '';
      state.sourceFilter = 'All';
      state.activeTab = 'vault';
      render();
    };
  });

  document.querySelectorAll('[data-delete-custom-cat]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteCustomCat;
      const cat = state.customCategories.find((c) => c.id === id);
      if (cat && !window.confirm(`Delete custom category "${cat.name}"? Recipes inside it will stay in your Vault.`)) {
        return;
      }
      state.customCategories = state.customCategories.filter((c) => c.id !== id);
      if (state.activeCustomCatId === id) {
        state.activeCustomCatId = '';
      }
      state.recipes.forEach((r) => {
        if (Array.isArray(r.customCategoryIds)) {
          r.customCategoryIds = r.customCategoryIds.filter((cid) => cid !== id);
        }
      });
      saveCustomCategories(state.customCategories);
      saveRecipes(state.recipes);
      showToast('Custom category removed.');
      render();
    };
  });

  // Import Tab
  const pasteClipBtn = document.getElementById('paste-clipboard-btn');
  if (pasteClipBtn) {
    pasteClipBtn.onclick = async () => {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (!text) {
          showToast('Clipboard is empty.');
          return;
        }
        const urlMatch = text.match(/https?:\/\/\S+/i);
        if (urlMatch) {
          state.importUrl = urlMatch[0];
          const remainder = text.replace(urlMatch[0], '').trim();
          if (remainder && !state.importCaption) state.importCaption = remainder;
        } else {
          state.importCaption = text;
        }
        state.importError = '';
        showToast('Pasted from clipboard!');
        render();
      } catch {
        showToast('Tap the URL field and press Paste (browser blocked clipboard read).');
      }
    };
  }

  const importUrl = document.getElementById('import-url');
  if (importUrl) {
    importUrl.oninput = (e) => {
      state.importUrl = e.target.value;
      const slot = document.getElementById('import-source-slot');
      if (slot) {
        const hasVal = Boolean(state.importUrl.trim());
        const d = detectSource(state.importUrl);
        slot.innerHTML = hasVal
          ? `${renderSourceBadge(d.platform, d.host)}<button type="button" id="clear-import-url" aria-label="Clear URL" class="w-5 h-5 rounded-full bg-white/10 text-[#b7a8ab] hover:text-white flex items-center justify-center text-[10px] font-bold">✕</button>`
          : '';
        const dynClear = document.getElementById('clear-import-url');
        if (dynClear) {
          dynClear.onclick = () => {
            state.importUrl = '';
            state.importError = '';
            render();
          };
        }
      }
    };
  }

  const clearImportUrlBtn = document.getElementById('clear-import-url');
  if (clearImportUrlBtn) {
    clearImportUrlBtn.onclick = () => {
      state.importUrl = '';
      state.importError = '';
      render();
    };
  }

  const importCaption = document.getElementById('import-caption');
  if (importCaption) {
    importCaption.oninput = (e) => {
      state.importCaption = e.target.value;
    };
  }

  const videoInput = document.getElementById('import-video-input');
  if (videoInput) {
    videoInput.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
      if (file.size > 55 * 1024 * 1024) {
        state.importError = `Video is ${sizeMB} MB (max 55 MB). Trim the clip to just the recipe steps and try again.`;
        render();
        return;
      }
      state.importVideo = { file, name: file.name || 'Reel Video', sizeMB };
      state.importError = '';
      showToast('Video attached — Gemini will watch & transcribe it! 🎥');
      render();
    };
  }

  const removeVideoBtn = document.getElementById('remove-import-video');
  if (removeVideoBtn) {
    removeVideoBtn.onclick = () => {
      state.importVideo = null;
      render();
    };
  }

  const shotsInput = document.getElementById('import-screenshots-input');
  if (shotsInput) {
    shotsInput.onchange = async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 3);
      if (!files.length) return;
      for (const file of files) {
        const dataUrl = await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.onerror = () => resolve('');
          r.readAsDataURL(file);
        });
        if (dataUrl) {
          const compressed = await compressDataUrl(dataUrl, 1080, 0.82);
          if (state.importScreenshots.length < 3) state.importScreenshots.push(compressed);
        }
      }
      state.importError = '';
      showToast(`${state.importScreenshots.length} screenshot(s) ready for Gemini Vision!`);
      render();
    };
  }

  document.querySelectorAll('[data-remove-shot]').forEach((btn) => {
    btn.onclick = () => {
      const idx = parseInt(btn.dataset.removeShot, 10);
      if (!isNaN(idx)) state.importScreenshots.splice(idx, 1);
      render();
    };
  });

  const toggleAutoThumb = document.getElementById('toggle-autogen-thumb');
  if (toggleAutoThumb) {
    toggleAutoThumb.onchange = (e) => {
      state.settings.autoGenerateThumbnail = e.target.checked;
      saveSettings(state.settings);
    };
  }

  document.querySelectorAll('[data-sample-id]').forEach((btn) => {
    btn.onclick = () => {
      const sample = SAMPLE_IMPORTS.find((s) => s.id === btn.dataset.sampleId);
      if (!sample) return;
      state.importUrl = sample.url;
      state.importCaption = sample.caption;
      state.importError = '';
      render();
      showToast('Sample loaded — tap Extract & Save!');
    };
  });

  const importForm = document.getElementById('import-form');
  if (importForm) {
    importForm.onsubmit = async (e) => {
      e.preventDefault();
      state.importError = '';
      const url = state.importUrl.trim();
      const caption = state.importCaption.trim();
      const screenshots = [...(state.importScreenshots || [])];
      const videoFile = state.importVideo?.file || null;
      if (!url && !caption && !screenshots.length && !videoFile) {
        state.importError = 'Paste a Reel/recipe URL, upload a Reel video/screenshot, or paste recipe notes.';
        render();
        return;
      }

      // Stage 1 (Fast 1-2s): Grab Reel title & thumbnail, then open Recipe view immediately so user watches it build!
      state.isExtracting = true;
      state.extractStatus = videoFile
        ? 'Preparing video for Gemini to watch & transcribe...'
        : screenshots.length
        ? 'Reading screenshot(s)...'
        : 'Fetching Reel title & thumbnail...';
      renderLoaderLayer();

      const sourceInfo = detectSource(url);
      let preFetchedMeta = null;
      if (!videoFile && url && /^https?:\/\//i.test(url)) {
        preFetchedMeta = await fetchUrlFromServer(url);
      }

      // Create an instant live-building preview card with Reel title & thumbnail
      const draftId = 'r-' + Date.now();
      const previewTitle =
        preFetchedMeta?.structuredRecipe?.title ||
        preFetchedMeta?.title ||
        (caption ? caption.split('\n')[0].replace(/[#]+/g, '').trim().slice(0, 72) : '') ||
        (videoFile ? 'Watching & Transcribing Video...' : `${sourceInfo.platform === 'Web' ? sourceInfo.host || 'Web' : sourceInfo.platform} Recipe`);
      const previewThumb =
        preFetchedMeta?.structuredRecipe?.image ||
        preFetchedMeta?.image ||
        screenshots[0] ||
        '';

      const draftRecipe = {
        id: draftId,
        title: previewTitle,
        sourcePlatform: sourceInfo.platform,
        sourceHost: sourceInfo.host,
        sourceUrl: url || '',
        prepTime: preFetchedMeta?.structuredRecipe?.prepTime || '...',
        cookTime: preFetchedMeta?.structuredRecipe?.cookTime || '...',
        servings: String(preFetchedMeta?.structuredRecipe?.servings || '2'),
        categories: {},
        customCategoryIds: [],
        tags: [],
        ingredients: [],
        steps: [],
        tips: '',
        thumbnailUrl: previewThumb,
        thumbnailSource: previewThumb ? 'extracted' : 'curated',
        isFavorite: false,
        _isBuilding: true,
        createdAt: Date.now(),
      };

      // Dismiss the full-screen loader right away and open the live-building recipe page!
      state.recipes.unshift(draftRecipe);
      state.isExtracting = false;
      state.extractStatus = '';
      renderLoaderLayer();
      openRecipe(draftId, false);

      try {
        const recipe = await extractRecipe({
          url,
          caption,
          screenshots,
          videoFile,
          fetchedMeta: preFetchedMeta,
          apiKey: state.settings.apiKey,
          model: state.settings.model,
          autoGenThumb: state.settings.autoGenerateThumbnail,
          onStatus: (msg) => {
            if (msg) showToast(msg);
          },
        });

        const notice = recipe._fallbackNotice;
        const needsBgThumb = Boolean(recipe._needsBgThumb);
        delete recipe._fallbackNotice;
        delete recipe._needsBgThumb;

        // Remove temporary building placeholder first
        state.recipes = state.recipes.filter((r) => r.id !== draftId);

        // Deduplicate: if same URL or exact title already exists, update & bump to top of Recently Added
        const normUrl = (recipe.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
        const normTitle = (recipe.title || '').trim().toLowerCase();
        const existingIdx = state.recipes.findIndex((r) => {
          const rUrl = (r.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
          const rTitle = (r.title || '').trim().toLowerCase();
          return (normUrl && rUrl === normUrl) || (normTitle && rTitle === normTitle);
        });

        let savedId = recipe.id;
        let toastMsg = notice || 'Recipe ready!';
        if (existingIdx !== -1) {
          const prev = state.recipes[existingIdx];
          const updated = {
            ...recipe,
            id: prev.id,
            isFavorite: prev.isFavorite,
            customCategoryIds: prev.customCategoryIds || [],
            createdAt: Date.now(),
          };
          state.recipes.splice(existingIdx, 1);
          state.recipes.unshift(updated);
          savedId = updated.id;
          toastMsg = notice || 'Updated recipe & moved to Recently Added!';
        } else {
          state.recipes.unshift(recipe);
        }

        saveRecipes(state.recipes);
        state.importUrl = '';
        state.importCaption = '';
        state.importScreenshots = [];
        state.importVideo = null;
        state.fromShareSheet = false;
        if (state.selectedRecipeId === draftId) {
          state.selectedRecipeId = savedId;
          state.targetServings = parseBaseServings(recipe.servings);
        }
        render();
        showToast(toastMsg);

        // Non-blocking background AI categorization + AI thumbnail (only if Reel didn't already have its own photo!)
        if (state.settings.apiKey?.trim()) {
          const targetId = savedId;
          enrichCategoriesWithGemini({
            recipe,
            apiKey: state.settings.apiKey,
            model: state.settings.model,
          }).then((enriched) => {
            if (!enriched) return;
            const target = state.recipes.find((r) => r.id === targetId);
            if (!target) return;
            target.categories = enriched.categories;
            target.tags = enriched.tags;
            saveRecipes(state.recipes);
            if (state.selectedRecipeId === targetId) render();
          });

          if (needsBgThumb) {
            state.bgThumbIds[targetId] = true;
            render();
            generateRecipeThumbnail({
              title: recipe.title,
              ingredients: recipe.ingredients,
              apiKey: state.settings.apiKey,
            })
              .then((imgData) => {
                delete state.bgThumbIds[targetId];
                if (imgData) {
                  const target = state.recipes.find((r) => r.id === targetId);
                  if (target) {
                    target.thumbnailUrl = imgData;
                    target.thumbnailSource = 'ai';
                    saveRecipes(state.recipes);
                    showToast('Custom AI dish photo added! ✨');
                  }
                }
                render();
              })
              .catch(() => {
                delete state.bgThumbIds[targetId];
                render();
              });
          }
        }
      } catch (err) {
        // Remove temporary building draft and bring user back to Import with clear actionable message
        state.recipes = state.recipes.filter((r) => r.id !== draftId);
        if (state.selectedRecipeId === draftId) {
          state.selectedRecipeId = null;
          state.activeTab = 'import';
        }
        state.isExtracting = false;
        state.extractStatus = '';
        state.importError = err.message || 'Could not extract recipe.';
        render();
      }
    };
  }

  // Crave AI Tab ("I don't know what I feel like")
  document.querySelectorAll('[data-crave-field]').forEach((btn) => {
    btn.onclick = () => {
      state.craveAnswers[btn.dataset.craveField] = btn.dataset.craveVal;
      render();
    };
  });

  const craveNote = document.getElementById('crave-note');
  if (craveNote) {
    craveNote.oninput = (e) => {
      state.craveAnswers.note = e.target.value;
    };
  }

  const runCraveBtn = document.getElementById('run-crave-btn');
  if (runCraveBtn) {
    runCraveBtn.onclick = async () => {
      state.isCraveLoading = true;
      render();
      state.craveResult = await matchCravingWithRecipes({
        recipes: state.recipes,
        answers: state.craveAnswers,
        apiKey: state.settings.apiKey,
        model: state.settings.model,
      });
      state.isCraveLoading = false;
      render();
    };
  }

  // Detail View Events
  const backBtn = document.getElementById('detail-back-btn');
  if (backBtn) {
    backBtn.onclick = () => {
      state.selectedRecipeId = null;
      render();
    };
  }

  const launchCookBtn = document.getElementById('launch-cook-mode-btn');
  if (launchCookBtn) launchCookBtn.onclick = () => enterCookMode();

  const stashThisBtn = document.getElementById('stash-this-recipe-btn');
  if (stashThisBtn) {
    stashThisBtn.onclick = () => {
      const r = getSelectedRecipe();
      openLogStashSheet(r, state.targetServings);
    };
  }

  const toggleServingsPanel = document.getElementById('toggle-servings-panel');
  if (toggleServingsPanel) {
    toggleServingsPanel.onclick = () => {
      state.showServingPanel = !state.showServingPanel;
      render();
    };
  }

  const sMinus = document.getElementById('servings-minus');
  if (sMinus) {
    sMinus.onclick = () => {
      state.targetServings = Math.max(1, state.targetServings - 1);
      render();
    };
  }
  const sPlus = document.getElementById('servings-plus');
  if (sPlus) {
    sPlus.onclick = () => {
      state.targetServings = Math.min(24, state.targetServings + 1);
      render();
    };
  }
  const sReset = document.getElementById('servings-reset');
  if (sReset) {
    sReset.onclick = () => {
      const r = getSelectedRecipe();
      if (r) state.targetServings = parseBaseServings(r.servings);
      render();
    };
  }

  document.querySelectorAll('[data-set-servings]').forEach((btn) => {
    btn.onclick = () => {
      state.targetServings = parseInt(btn.dataset.setServings, 10) || 2;
      render();
    };
  });

  document.querySelectorAll('[data-toggle-ing]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleIng;
      state.checkedIngredients[i] = !state.checkedIngredients[i];
      render();
    };
  });

  // Export Ingredients Dropdown (Google Keep, Google Tasks, Native Share, Copy)
  const toggleExportBtn = document.getElementById('toggle-export-ing-btn');
  if (toggleExportBtn) {
    toggleExportBtn.onclick = () => {
      state.showExportMenu = !state.showExportMenu;
      render();
    };
  }

  document.querySelectorAll('[data-export-ing]').forEach((btn) => {
    btn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const mode = btn.dataset.exportIng;
      const baseServings = parseBaseServings(recipe.servings);
      const factor = baseServings > 0 ? state.targetServings / baseServings : 1;

      const allItems = recipe.ingredients || [];
      const unchecked = allItems.filter((_, i) => !state.checkedIngredients[i]);
      const toExport = unchecked.length > 0 ? unchecked : allItems;

      const lines = toExport.map((ing) => {
        const amt = ing.amount ? formatAmountWithMetric(scaleAmount(ing.amount, factor)) : '';
        return amt ? `${amt} ${ing.item}` : ing.item;
      });
      const header = `${recipe.title} (${state.targetServings} ${state.targetServings === 1 ? 'serving' : 'servings'})`;
      const keepReadyText = lines.join('\n');
      const fullShareText = `${header}\n\n${lines.map((l) => `• ${l}`).join('\n')}`;

      const copyText = async (txt) => {
        try {
          await navigator.clipboard.writeText(txt);
          return true;
        } catch {
          const ta = document.createElement('textarea');
          ta.value = txt;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          return true;
        }
      };

      state.showExportMenu = false;
      render();

      if (mode === 'copy') {
        await copyText(fullShareText);
        showToast(`Copied ${lines.length} ingredients to clipboard!`);
        return;
      }

      if (mode === 'share') {
        if (navigator.share) {
          try {
            await navigator.share({ title: `${recipe.title} — Shopping List`, text: fullShareText });
            showToast('Shared ingredient list!');
            return;
          } catch {
            // User cancelled or unsupported; fall back to clipboard
          }
        }
        await copyText(fullShareText);
        showToast(`Copied ${lines.length} items — paste into your notes/shopping app!`);
        return;
      }

      if (mode === 'keep') {
        await copyText(keepReadyText);
        showToast(`Copied ${lines.length} items — paste into Google Keep checklist!`);
        window.open('https://keep.google.com/#create', '_blank', 'noopener,noreferrer');
        return;
      }

      if (mode === 'tasks') {
        await copyText(keepReadyText);
        showToast(`Copied ${lines.length} items — paste into Google Tasks!`);
        window.open('https://tasks.google.com/embed/?origin=https://calendar.google.com', '_blank', 'noopener,noreferrer');
      }
    };
  });

  document.querySelectorAll('[data-toggle-step]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleStep;
      state.completedSteps[i] = !state.completedSteps[i];
      render();
    };
  });

  const openPhotoBtn = document.getElementById('open-photo-sheet-btn');
  if (openPhotoBtn) {
    openPhotoBtn.onclick = () => {
      state.activeSheet = 'photo';
      renderSheetLayer();
    };
  }

  const openEditBtn = document.getElementById('open-edit-sheet-btn');
  if (openEditBtn) {
    openEditBtn.onclick = () => {
      state.activeSheet = 'edit';
      renderSheetLayer();
    };
  }

  const openAssignCatBtn = document.getElementById('open-assign-cat-btn');
  if (openAssignCatBtn) {
    openAssignCatBtn.onclick = () => {
      state.activeSheet = 'assign-categories';
      renderSheetLayer();
    };
  }

  const suggestPairingsBtn = document.getElementById('suggest-pairings-btn');
  if (suggestPairingsBtn) {
    suggestPairingsBtn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      state.isPairingsLoading = true;
      render();
      const result = await suggestRecipePairings({
        recipe,
        apiKey: state.settings.apiKey,
        model: state.settings.model,
      });
      state.recipePairings[recipe.id] = result;
      state.isPairingsLoading = false;
      render();
    };
  }

  const askDel = document.getElementById('ask-delete-recipe');
  if (askDel) {
    askDel.onclick = () => {
      state.deleteConfirmId = state.selectedRecipeId;
      render();
    };
  }
  const cancelDel = document.getElementById('cancel-delete-recipe');
  if (cancelDel) {
    cancelDel.onclick = () => {
      state.deleteConfirmId = null;
      render();
    };
  }
  const confirmDel = document.getElementById('confirm-delete-recipe');
  if (confirmDel) {
    confirmDel.onclick = () => {
      state.recipes = state.recipes.filter((r) => r.id !== state.selectedRecipeId);
      saveRecipes(state.recipes);
      state.selectedRecipeId = null;
      state.deleteConfirmId = null;
      showToast('Recipe deleted.');
      render();
    };
  }
}

/* ============================================================================
   Event Binding — Interactive Cook Mode
   ============================================================================ */
function bindCookEvents() {
  if (!state.cookMode.active) return;
  const recipe = getSelectedRecipe();
  if (!recipe) return;
  const steps = recipe.steps?.length ? recipe.steps : ['Follow the recipe instructions.'];

  const exitBtn = document.getElementById('exit-cook-mode');
  if (exitBtn) exitBtn.onclick = () => exitCookMode();

  const finishBtn = document.getElementById('cook-finish-btn');
  if (finishBtn) {
    finishBtn.onclick = () => {
      showToast('Bon appétit! Dish completed 🎉');
      exitCookMode();
    };
  }

  const finishStashBtn = document.getElementById('cook-finish-stash-btn');
  if (finishStashBtn) {
    finishStashBtn.onclick = async () => {
      const current = getSelectedRecipe();
      await exitCookMode();
      if (current) openLogStashSheet(current, state.targetServings);
    };
  }

  const prevBtn = document.getElementById('cook-prev-step');
  if (prevBtn) {
    prevBtn.onclick = () => {
      state.cookMode.stepIndex = Math.max(0, state.cookMode.stepIndex - 1);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      renderCookLayer();
    };
  }

  const nextBtn = document.getElementById('cook-next-step');
  if (nextBtn) {
    nextBtn.onclick = () => {
      state.completedSteps[state.cookMode.stepIndex] = true;
      state.cookMode.stepIndex = Math.min(steps.length - 1, state.cookMode.stepIndex + 1);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      renderCookLayer();
    };
  }

  document.querySelectorAll('[data-cook-goto]').forEach((btn) => {
    btn.onclick = () => {
      state.cookMode.stepIndex = parseInt(btn.dataset.cookGoto, 10) || 0;
      renderCookLayer();
    };
  });

  const readBtn = document.getElementById('cook-read-aloud');
  if (readBtn) {
    readBtn.onclick = () => {
      if (!('speechSynthesis' in window)) {
        showToast('Voice read-aloud is not supported in this browser.');
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(`Step ${state.cookMode.stepIndex + 1}. ${steps[state.cookMode.stepIndex]}`);
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    };
  }

  document.querySelectorAll('[data-start-timer]').forEach((btn) => {
    btn.onclick = () => {
      const sec = parseInt(btn.dataset.startTimer, 10) || 60;
      const lbl = btn.dataset.timerLabel || 'Kitchen Timer';
      startCookTimer(sec, lbl);
    };
  });

  const tToggle = document.getElementById('cook-timer-toggle');
  if (tToggle) {
    tToggle.onclick = () => {
      if (state.cookMode.timer) {
        state.cookMode.timer.running = !state.cookMode.timer.running;
        renderCookLayer();
      }
    };
  }

  const tAdd1 = document.getElementById('cook-timer-add1');
  if (tAdd1) {
    tAdd1.onclick = () => {
      if (state.cookMode.timer) {
        const wasDone = state.cookMode.timer.remaining <= 0;
        const label = state.cookMode.timer.label;
        if (wasDone) {
          startCookTimer(60, label);
        } else {
          state.cookMode.timer.remaining += 60;
          renderCookLayer();
        }
      }
    };
  }

  const clearTimerAction = () => {
    stopTimerInterval();
    stopAlarmRepeat();
    state.cookMode.timer = null;
    renderCookLayer();
  };
  const tClear = document.getElementById('cook-timer-clear');
  if (tClear) tClear.onclick = clearTimerAction;
  const tDismiss = document.getElementById('cook-timer-dismiss');
  if (tDismiss) tDismiss.onclick = clearTimerAction;

  const toggleIng = document.getElementById('toggle-cook-ingredients');
  if (toggleIng) {
    toggleIng.onclick = () => {
      state.cookMode.showIngredients = !state.cookMode.showIngredients;
      renderCookLayer();
    };
  }
  const closeIng = document.getElementById('close-cook-ingredients');
  if (closeIng) {
    closeIng.onclick = () => {
      state.cookMode.showIngredients = false;
      renderCookLayer();
    };
  }
  const ingBackdrop = document.getElementById('cook-ing-backdrop');
  if (ingBackdrop) {
    ingBackdrop.onclick = (e) => {
      if (e.target === ingBackdrop) {
        state.cookMode.showIngredients = false;
        renderCookLayer();
      }
    };
  }

  // Allow checking off ingredients right inside Cook Mode drawer
  document.querySelectorAll('#cook-root [data-toggle-ing]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleIng;
      state.checkedIngredients[i] = !state.checkedIngredients[i];
      renderCookLayer();
    };
  });
}

/* ============================================================================
   Event Binding — Bottom Sheets
   ============================================================================ */
function bindSheetEvents() {
  if (!state.activeSheet) return;

  document.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.onclick = (e) => {
      if (el.dataset.closeSheet === 'backdrop' && e.target !== el) return;
      state.activeSheet = null;
      renderSheetLayer();
    };
  });

  // Welcome Name Onboarding Sheet
  const welcomeForm = document.getElementById('welcome-name-form');
  if (welcomeForm) {
    welcomeForm.onsubmit = (e) => {
      e.preventDefault();
      const input = document.getElementById('welcome-name-input');
      const name = String(input?.value || '').trim();
      state.settings.userName = name;
      state.settings.hasAskedName = true;
      saveSettings(state.settings);
      state.activeSheet = null;
      showToast(name ? `Welcome to your kitchen, ${name}! ✨` : 'Welcome to Reel2Recipe!');
      render();
    };
  }
  const skipWelcomeBtn = document.getElementById('skip-welcome-name');
  if (skipWelcomeBtn) {
    skipWelcomeBtn.onclick = () => {
      state.settings.hasAskedName = true;
      saveSettings(state.settings);
      state.activeSheet = null;
      renderSheetLayer();
    };
  }

  // Settings Sheet
  const nameInput = document.getElementById('settings-user-name');
  if (nameInput) {
    nameInput.oninput = (e) => {
      state.draftUserName = e.target.value;
    };
  }

  const keyInput = document.getElementById('settings-api-key');
  if (keyInput) {
    keyInput.oninput = (e) => {
      state.draftApiKey = e.target.value;
    };
  }

  const toggleShowKey = document.getElementById('toggle-show-key');
  if (toggleShowKey) {
    toggleShowKey.onclick = () => {
      state.showApiKeyText = !state.showApiKeyText;
      renderSheetLayer();
    };
  }

  const modelSel = document.getElementById('settings-model');
  if (modelSel) {
    modelSel.onchange = (e) => {
      state.settings.model = e.target.value;
    };
  }

  const testBtn = document.getElementById('test-api-key-btn');
  if (testBtn) {
    testBtn.onclick = async () => {
      state.isTestingKey = true;
      state.keyTestStatus = null;
      renderSheetLayer();
      const res = await testGeminiApiKey(state.draftApiKey, state.settings.model || 'auto');
      state.keyTestStatus = res;
      if (Array.isArray(res.models) && res.models.length) {
        state.discoveredModels = res.models;
      }
      state.isTestingKey = false;
      renderSheetLayer();
    };
  }

  const saveSettingsBtn = document.getElementById('save-api-settings-btn');
  if (saveSettingsBtn) {
    saveSettingsBtn.onclick = () => {
      state.settings.apiKey = state.draftApiKey.trim();
      state.settings.userName = String(state.draftUserName ?? state.settings.userName ?? '').trim();
      if (state.settings.userName) state.settings.hasAskedName = true;
      saveSettings(state.settings);
      state.activeSheet = null;
      showToast(state.settings.apiKey ? 'Settings & API key saved!' : 'Settings saved!');
      render();
    };
  }

  const clearKeyBtn = document.getElementById('clear-api-key-btn');
  if (clearKeyBtn) {
    clearKeyBtn.onclick = () => {
      state.draftApiKey = '';
      state.settings.apiKey = '';
      state.keyTestStatus = null;
      saveSettings(state.settings);
      showToast('API key cleared.');
      render();
    };
  }

  const exportBtn = document.getElementById('export-vault-btn');
  if (exportBtn) {
    exportBtn.onclick = () => {
      const payload = JSON.stringify(
        { recipes: state.recipes, customCategories: state.customCategories, exportedAt: new Date().toISOString() },
        null,
        2
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'reel-to-recipe-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded!');
    };
  }

  const importFile = document.getElementById('import-vault-file');
  if (importFile) {
    importFile.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || '{}'));
          if (Array.isArray(data.recipes)) {
            state.recipes = data.recipes;
            saveRecipes(state.recipes);
          }
          if (Array.isArray(data.customCategories)) {
            state.customCategories = data.customCategories;
            saveCustomCategories(state.customCategories);
          }
          state.activeSheet = null;
          showToast('Backup restored!');
          render();
        } catch {
          showToast('Invalid backup JSON file.');
        }
      };
      reader.readAsText(file);
    };
  }

  // New Custom Category Sheet
  const newCatInput = document.getElementById('new-cat-name');
  if (newCatInput) {
    newCatInput.oninput = (e) => {
      state.newCatName = e.target.value;
    };
  }

  document.querySelectorAll('[data-pick-emoji]').forEach((btn) => {
    btn.onclick = () => {
      state.newCatEmoji = btn.dataset.pickEmoji;
      renderSheetLayer();
    };
  });

  const createCatForm = document.getElementById('create-cat-form');
  if (createCatForm) {
    createCatForm.onsubmit = (e) => {
      e.preventDefault();
      const input = document.getElementById('new-cat-name');
      const name = String(input?.value || state.newCatName || '').trim();
      if (!name) return;
      const newCat = { id: 'cat-' + Date.now(), name, emoji: state.newCatEmoji || '🔥' };
      state.customCategories.push(newCat);
      saveCustomCategories(state.customCategories);
      // If a recipe is currently open, auto-assign to it too
      const selected = getSelectedRecipe();
      if (selected) {
        selected.customCategoryIds = Array.from(new Set([...(selected.customCategoryIds || []), newCat.id]));
        saveRecipes(state.recipes);
      }
      state.newCatName = '';
      state.activeSheet = null;
      showToast(`Created "${name}"!`);
      render();
    };
  }

  // Log Meal Prep to Fridge / Freezer Sheet
  const stashRecipeSelect = document.getElementById('stash-recipe-select');
  if (stashRecipeSelect) {
    stashRecipeSelect.onchange = (e) => {
      const rid = e.target.value;
      state.stashDraft.recipeId = rid;
      const found = state.recipes.find((r) => r.id === rid);
      if (found) {
        state.stashDraft.title = found.title;
        state.stashDraft.servings = parseBaseServings(found.servings);
      }
      renderSheetLayer();
    };
  }

  const stashTitleInput = document.getElementById('stash-title-input');
  if (stashTitleInput) {
    stashTitleInput.oninput = (e) => {
      state.stashDraft.title = e.target.value;
    };
  }

  const stashDaysInput = document.getElementById('stash-days-input');
  if (stashDaysInput) {
    stashDaysInput.oninput = (e) => {
      state.stashDraft.daysAgo = Math.max(0, parseInt(e.target.value, 10) || 0);
    };
  }

  const stashNoteInput = document.getElementById('stash-note-input');
  if (stashNoteInput) {
    stashNoteInput.oninput = (e) => {
      state.stashDraft.note = e.target.value;
    };
  }

  document.querySelectorAll('[data-draft-loc]').forEach((btn) => {
    btn.onclick = () => {
      state.stashDraft.location = btn.dataset.draftLoc;
      renderSheetLayer();
    };
  });

  const draftMinus = document.getElementById('draft-serv-minus');
  if (draftMinus) {
    draftMinus.onclick = () => {
      state.stashDraft.servings = Math.max(1, state.stashDraft.servings - 1);
      renderSheetLayer();
    };
  }
  const draftPlus = document.getElementById('draft-serv-plus');
  if (draftPlus) {
    draftPlus.onclick = () => {
      state.stashDraft.servings = Math.min(24, state.stashDraft.servings + 1);
      renderSheetLayer();
    };
  }

  const logStashForm = document.getElementById('log-stash-form');
  if (logStashForm) {
    logStashForm.onsubmit = (e) => {
      e.preventDefault();
      const title = String(state.stashDraft.title || '').trim();
      if (!title) return;
      const dayMs = 86_400_000;
      const entry = {
        id: 'stash-' + Date.now(),
        recipeId: state.stashDraft.recipeId || '',
        title,
        location: state.stashDraft.location || 'freezer',
        servings: Math.max(1, state.stashDraft.servings || 1),
        storedAt: Date.now() - (state.stashDraft.daysAgo || 0) * dayMs,
        note: String(state.stashDraft.note || '').trim(),
      };
      state.stash.unshift(entry);
      saveStash(state.stash);
      state.activeSheet = null;
      showToast(`Saved ${entry.servings} servings to ${entry.location === 'fridge' ? 'Fridge 🧊' : 'Freezer ❄️'}!`);
      render();
    };
  }

  // Assign Custom Categories Sheet
  document.querySelectorAll('[data-toggle-recipe-cat]').forEach((btn) => {
    btn.onclick = () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const cid = btn.dataset.toggleRecipeCat;
      const list = new Set(recipe.customCategoryIds || []);
      if (list.has(cid)) list.delete(cid);
      else list.add(cid);
      recipe.customCategoryIds = Array.from(list);
      saveRecipes(state.recipes);
      render();
    };
  });

  const openNewCatFromAssign = document.getElementById('open-new-cat-from-assign');
  if (openNewCatFromAssign) {
    openNewCatFromAssign.onclick = () => {
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }

  // Photo Manager Sheet
  const genAiPhotoBtn = document.getElementById('generate-ai-photo-btn');
  if (genAiPhotoBtn) {
    genAiPhotoBtn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      if (!state.settings.apiKey?.trim()) {
        openSettingsSheet();
        showToast('Enter your Google AI Studio API key to generate AI dish photos.');
        return;
      }
      state.isGeneratingPhoto = true;
      renderSheetLayer();
      const imgData = await generateRecipeThumbnail({
        title: recipe.title,
        ingredients: recipe.ingredients,
        imagePrompt: recipe.imagePrompt || '',
        apiKey: state.settings.apiKey,
      });
      state.isGeneratingPhoto = false;
      if (imgData) {
        recipe.thumbnailUrl = imgData;
        recipe.thumbnailSource = 'ai';
        saveRecipes(state.recipes);
        showToast('Fresh AI dish photo created! ✨');
        render();
      } else {
        showToast('Could not generate photo — check your API key or image quota.');
        renderSheetLayer();
      }
    };
  }

  const uploadPhoto = document.getElementById('upload-recipe-photo');
  if (uploadPhoto) {
    uploadPhoto.onchange = (e) => {
      const file = e.target.files?.[0];
      const recipe = getSelectedRecipe();
      if (!file || !recipe) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const compressed = await compressDataUrl(String(reader.result || ''), 640, 0.78);
        recipe.thumbnailUrl = compressed;
        recipe.thumbnailSource = 'upload';
        saveRecipes(state.recipes);
        state.activeSheet = null;
        showToast('Recipe photo updated!');
        render();
      };
      reader.readAsDataURL(file);
    };
  }

  const photoUrlForm = document.getElementById('photo-url-form');
  if (photoUrlForm) {
    photoUrlForm.onsubmit = (e) => {
      e.preventDefault();
      const recipe = getSelectedRecipe();
      const val = document.getElementById('custom-photo-url')?.value.trim();
      if (!recipe || !val) return;
      recipe.thumbnailUrl = val;
      recipe.thumbnailSource = 'custom-url';
      saveRecipes(state.recipes);
      state.activeSheet = null;
      showToast('Photo URL saved!');
      render();
    };
  }

  // Edit Recipe Sheet
  const editForm = document.getElementById('edit-recipe-form');
  if (editForm) {
    editForm.onsubmit = (e) => {
      e.preventDefault();
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const fd = new FormData(editForm);
      recipe.title = String(fd.get('title') || '').trim() || recipe.title;
      recipe.prepTime = String(fd.get('prepTime') || '').trim();
      recipe.cookTime = String(fd.get('cookTime') || '').trim();
      recipe.servings = String(fd.get('servings') || '2').trim();
      recipe.ingredients = String(fd.get('ingredients') || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map(parseIngredientLine);
      recipe.steps = String(fd.get('steps') || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      recipe.tips = String(fd.get('tips') || '').trim();
      recipe.categories = autoCategorizeRecipe({
        title: recipe.title,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        tags: recipe.tags,
      });
      saveRecipes(state.recipes);
      state.targetServings = parseBaseServings(recipe.servings);
      state.activeSheet = null;
      showToast('Recipe updated!');
      render();
    };
  }
}

/* ============================================================================
   Pull-to-Refresh (essential for iOS Home Screen PWA — triggers full reload + R2R splash)
   ============================================================================ */
function setupPullToRefresh() {
  const pill = document.getElementById('ptr-indicator');
  const label = document.getElementById('ptr-label');
  const spinner = pill?.querySelector('.ptr-spinner');
  if (!pill || !label) return;

  let startY = 0;
  let startX = 0;
  let pulling = false;
  let ready = false;
  const THRESHOLD = 74;

  const reset = () => {
    pulling = false;
    ready = false;
    pill.classList.remove('pulling', 'ready');
    pill.style.opacity = '0';
    pill.style.transform = 'translate3d(-50%, -80px, 0) scale(0.9)';
  };

  window.addEventListener(
    'touchstart',
    (e) => {
      if (document.body.classList.contains('modal-open') || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      pulling = true;
      ready = false;
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (!pulling || e.touches.length !== 1) return;
      if (window.scrollY > 2) {
        reset();
        return;
      }
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);
      if (dy <= 14 || dx > dy) return;

      const dist = Math.min(110, (dy - 14) * 0.58);
      const progress = Math.min(1, dist / THRESHOLD);
      ready = dist >= THRESHOLD;

      pill.classList.add('pulling');
      pill.classList.toggle('ready', ready);
      pill.style.opacity = String(Math.min(1, progress * 1.15));
      pill.style.transform = `translate3d(-50%, ${Math.round(-36 + dist)}px, 0) scale(${(0.92 + progress * 0.08).toFixed(3)})`;
      if (spinner) spinner.style.transform = `rotate(${Math.round(dist * 4)}deg)`;
      label.textContent = ready ? 'Release to refresh' : 'Pull to refresh';
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    () => {
      if (!pulling) return;
      if (ready) {
        pulling = false;
        pill.classList.remove('pulling');
        pill.classList.add('ready', 'refreshing');
        pill.style.opacity = '1';
        pill.style.transform = 'translate3d(-50%, 16px, 0) scale(1)';
        label.textContent = 'Refreshing...';
        setTimeout(() => window.location.reload(), 220);
      } else {
        reset();
      }
    },
    { passive: true }
  );
}

/* ============================================================================
   Boot & Web Share Target Handling
   ============================================================================ */
function bootApp() {
  setupPullToRefresh();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const isLocalDev = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if (isLocalDev) {
      // Keep local preview 100% synced with disk files by clearing any stale local Service Worker cache
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister().catch(() => {}));
      }).catch(() => {});
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k).catch(() => {}))).catch(() => {});
      }
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  let shouldAutoExtract = false;
  let shouldAutoPaste = false;

  try {
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = params.get('url');
    const sharedText = params.get('text');
    const sharedTitle = params.get('title');
    const autoParam = params.get('auto');
    const pasteParam = params.get('paste');

    // Many mobile apps put the URL inside `text` when sharing
    let extractedUrl = sharedUrl || '';
    let extraText = sharedText || '';
    if (!extractedUrl && extraText) {
      const m = extraText.match(/https?:\/\/\S+/i);
      if (m) extractedUrl = m[0];
    }

    if (extractedUrl || extraText || sharedTitle) {
      state.importUrl = extractedUrl;
      state.importCaption = [sharedTitle, extraText.replace(extractedUrl, '').trim()].filter(Boolean).join('\n');
      state.fromShareSheet = true;
      state.activeTab = 'import';
      shouldAutoExtract = autoParam === '1' || autoParam === 'true';
    } else if (pasteParam === '1' || pasteParam === 'true') {
      state.fromShareSheet = true;
      state.activeTab = 'import';
      shouldAutoPaste = true;
    }

    // Clean query params so refreshing doesn't re-trigger the shortcut/import
    if ((extractedUrl || extraText || sharedTitle || shouldAutoPaste) && window.history?.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch {
    // Ignore param parse errors
  }

  render();

  // If opened by an iOS/Android Shortcut with ?url=...&auto=1, auto-start extraction
  if (shouldAutoExtract) {
    setTimeout(() => {
      const form = document.getElementById('import-form');
      if (form && !state.isExtracting) {
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    }, 350);
  } else if (shouldAutoPaste) {
    // If opened by a clipboard Shortcut (?paste=1), try reading clipboard automatically
    setTimeout(async () => {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          const urlMatch = text.match(/https?:\/\/\S+/i);
          if (urlMatch) {
            state.importUrl = urlMatch[0];
            const rem = text.replace(urlMatch[0], '').trim();
            if (rem) state.importCaption = rem;
          } else {
            state.importCaption = text;
          }
          render();
          showToast('Pasted link from Shortcut! Tap Extract & Save.');
        }
      } catch {
        // iOS Safari requires a direct tap to read clipboard — prompt user cleanly
        showToast('Shortcut opened! Tap "Paste Link" to grab your copied URL.');
      }
    }, 450);
  }

  // Dismiss R2R -> Reel2Recipe spring splash screen smoothly after animation completes (or on tap)
  const splash = document.getElementById('splash-screen');
  if (splash) {
    const dismissSplash = () => {
      if (splash.classList.contains('exit')) return;
      splash.classList.add('exit');
      setTimeout(() => splash.remove(), 450);
    };
    splash.addEventListener('click', dismissSplash, { once: true });
    setTimeout(dismissSplash, 1650);
  }

  // Gently ask for the user's name once on first visit (never interrupts a Share Shortcut)
  if (!state.settings.userName && !state.settings.hasAskedName && !state.fromShareSheet) {
    setTimeout(() => {
      if (!state.activeSheet && !state.selectedRecipeId && !state.cookMode.active) {
        state.activeSheet = 'welcome-name';
        renderSheetLayer();
      }
    }, 1850);
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
