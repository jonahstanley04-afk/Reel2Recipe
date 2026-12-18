/**
 * Auto-generated structured category taxonomy & smart local classifier
 * Covers: Protein, Dish / Base, Meal Type, Season, and Temperature.
 */

export const CATEGORY_GROUPS = [
  {
    key: 'protein',
    label: 'Protein',
    icon: '🍖',
    options: ['Chicken', 'Beef', 'Seafood', 'Pork', 'Lamb', 'Vegetarian', 'Vegan', 'Egg', 'Tofu'],
  },
  {
    key: 'dish',
    label: 'Dish / Base',
    icon: '🍜',
    options: [
      'Rice Dish',
      'Pasta Dish',
      'Noodles',
      'Salad',
      'Soup & Stew',
      'Stir-Fry',
      'Bowl',
      'Wrap & Sandwich',
      'Baked',
      'One-Pan',
    ],
  },
  {
    key: 'meal',
    label: 'Meal',
    icon: '🍽️',
    options: ['Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Snack', 'Side'],
  },
  {
    key: 'season',
    label: 'Season',
    icon: '☀️',
    options: ['Summer', 'Winter', 'Spring', 'Autumn', 'All-Season'],
  },
  {
    key: 'temperature',
    label: 'Served',
    icon: '🔥',
    options: ['Hot', 'Cold'],
  },
];

export const DEFAULT_CUSTOM_CATEGORIES = [
  { id: 'cat-weeknight', name: 'Weeknight Quick', emoji: '⚡' },
  { id: 'cat-mealprep', name: 'Meal Prep', emoji: '🥡' },
  { id: 'cat-datenight', name: 'Date Night', emoji: '🍷' },
];

const RULES = {
  protein: [
    ['Chicken', /\b(chicken|poultry|thighs?|breasts?|drumsticks?|wings?|rotisserie)\b/i],
    ['Beef', /\b(beef|steak|sirloin|ribeye|brisket|mince|ground beef|bolognese|burger|veal|short rib)\b/i],
    ['Seafood', /\b(salmon|shrimp|prawn|tuna|cod|fish|crab|lobster|scallop|mussel|clam|calamari|squid|tilapia|barramundi|snapper|seafood)\b/i],
    ['Pork', /\b(pork|bacon|ham|prosciutto|chorizo|sausage|pancetta|ribs|pulled pork)\b/i],
    ['Lamb', /\b(lamb|mutton|kofta)\b/i],
    ['Tofu', /\b(tofu|tempeh|edamame|seitan)\b/i],
    ['Egg', /\b(eggs?|omelette|frittata|shakshuka|poached|scrambled)\b/i],
    ['Vegan', /\b(vegan|plant-based|dairy-free)\b/i],
    ['Vegetarian', /\b(vegetarian|veggie|paneer|halloumi|chickpea|lentil|black bean)\b/i],
  ],
  dish: [
    ['Pasta Dish', /\b(pasta|penne|spaghetti|fettuccine|rigatoni|macaroni|lasagn[ae]|gnocchi|ravioli|tagliatelle|linguine|orzo|carbonara|alfredo)\b/i],
    ['Rice Dish', /\b(rice|risotto|biryani|fried rice|paella|pilaf|sushi|poke|donburi|jasmine rice|basmati)\b/i],
    ['Noodles', /\b(noodles?|ramen|udon|soba|pad thai|pho|chow mein|lo mein|vermicelli|laksa)\b/i],
    ['Salad', /\b(salad|slaw|caesar|greens|vinaigrette|arugula|rocket|kale salad)\b/i],
    ['Soup & Stew', /\b(soup|stew|chili|broth|chowder|bisque|curry|gumbo|minestrone)\b/i],
    ['Stir-Fry', /\b(stir[- ]?fry|wok|teriyaki|kung pao)\b/i],
    ['Bowl', /\b(bowl|grain bowl|buddha bowl|acai|smoothie bowl|burrito bowl)\b/i],
    ['Wrap & Sandwich', /\b(wrap|sandwich|burger|taco|burrito|quesadilla|panini|toast|bagel|sub|slider)\b/i],
    ['Baked', /\b(bake[ds]?|roast(?:ed)?|casserole|pie|cake|brownie|cookie|muffin|tart|pastry|bread|crumble)\b/i],
    ['One-Pan', /\b(one[- ]pan|skillet|sheet[- ]pan|one[- ]pot)\b/i],
  ],
  meal: [
    ['Dessert', /\b(dessert|cake|brownie|cookie|ice cream|tiramisu|pudding|tart|cheesecake|chocolate|sweet|sorbet|mousse|crumble|pastry)\b/i],
    ['Breakfast', /\b(breakfast|brunch|pancake|waffle|oatmeal|oats|overnight oats|chia|granola|omelette|french toast|smoothie|eggs benedict)\b/i],
    ['Snack', /\b(snack|dip|hummus|bites|energy ball|popcorn|nachos|wings|bruschetta|appetizer)\b/i],
    ['Side', /\b(side dish|fries|wedges|garlic bread|mashed potato|coleslaw)\b/i],
    ['Lunch', /\b(lunch|salad|sandwich|wrap|bowl|bento|meal prep)\b/i],
    ['Dinner', /\b(dinner|main|supper|feast|roast|pasta|curry|steak|salmon|chicken)\b/i],
  ],
  season: [
    ['Summer', /\b(summer|bbq|grill(?:ed)?|salad|mango|berry|berries|peach|watermelon|iced|cold|chilled|ceviche|gazpacho|smoothie|fresh|citrus|lime)\b/i],
    ['Winter', /\b(winter|soup|stew|chili|roast|creamy|comfort|bake|casserole|braise|curry|mash|ramen|warm|hearty|tuscan|pie)\b/i],
    ['Autumn', /\b(autumn|fall|pumpkin|squash|butternut|maple|cinnamon|apple crisp|sage)\b/i],
    ['Spring', /\b(spring|asparagus|pea|herb|lemon|artichoke|radish)\b/i],
  ],
  temperature: [
    ['Cold', /\b(cold|chilled|iced|ice cream|sorbet|overnight|no-bake|salad|smoothie|ceviche|gazpacho|acai|poke|tiramisu|cheesecake|coleslaw)\b/i],
    ['Hot', /\b(hot|warm|sear|fry|bake|roast|simmer|boil|saut[eé]|grill|skillet|oven|pan-fry|soup|stew|pasta|curry|stir-fry|ramen)\b/i],
  ],
};

/**
 * Normalize & fill structured categories object:
 * { protein: [], dish: [], meal: [], season: [], temperature: [] }
 */
export function normalizeCategories(raw = {}) {
  const result = {};
  for (const group of CATEGORY_GROUPS) {
    const val = raw[group.key];
    const arr = Array.isArray(val) ? val : val ? [val] : [];
    const cleaned = [];
    for (const item of arr) {
      const s = String(item || '').trim();
      if (!s) continue;
      // Match canonical casing if close
      const canonical = group.options.find((o) => o.toLowerCase() === s.toLowerCase()) || s;
      if (!cleaned.includes(canonical)) cleaned.push(canonical);
    }
    result[group.key] = cleaned;
  }
  return result;
}

/**
 * Automatically classify a recipe into structured categories based on its text.
 */
export function autoCategorizeRecipe({ title = '', ingredients = [], steps = [], tags = [], existing = null }) {
  const ingText = (ingredients || [])
    .map((i) => (typeof i === 'string' ? i : `${i.amount || ''} ${i.item || ''}`))
    .join(' ');
  const corpus = [title, ingText, (steps || []).join(' '), (tags || []).join(' ')].join('\n');

  const out = normalizeCategories(existing || {});

  for (const [groupKey, patterns] of Object.entries(RULES)) {
    for (const [label, regex] of patterns) {
      if (regex.test(corpus) && !out[groupKey].includes(label)) {
        out[groupKey].push(label);
      }
    }
  }

  // Prevent contradictory or noisy false-positive tags
  const meatProteins = ['Chicken', 'Beef', 'Pork', 'Seafood', 'Lamb'];
  if (out.protein.some((p) => meatProteins.includes(p))) {
    out.protein = out.protein.filter((p) => p !== 'Vegetarian' && p !== 'Vegan');
  }
  if (out.dish.includes('Pasta') && out.dish.includes('Stir-Fry') && !/stir[- ]?fry/i.test(title)) {
    out.dish = out.dish.filter((d) => d !== 'Stir-Fry');
  }

  // Smart defaults when nothing matched
  if (out.protein.length === 0) {
    const hasMeat = /\b(chicken|beef|pork|lamb|fish|salmon|shrimp|bacon|pancetta|turkey|duck|sausage|meat)\b/i.test(corpus);
    if (!hasMeat) out.protein.push('Vegetarian');
  }
  if (out.meal.length === 0) {
    out.meal.push('Dinner');
  } else if (out.meal.includes('Dinner') && !out.meal.includes('Lunch') && /\b(quick|15 ?min|20 ?min|bowl|pasta|rice)\b/i.test(corpus)) {
    out.meal.push('Lunch');
  }
  if (out.season.length === 0) {
    out.season.push('All-Season');
  }
  if (out.temperature.length === 0) {
    out.temperature.push(out.meal.includes('Dessert') && /\b(cold|chill|fridge|ice)\b/i.test(corpus) ? 'Cold' : 'Hot');
  }

  // Trim noisy lists
  out.protein = out.protein.slice(0, 2);
  out.dish = out.dish.slice(0, 2);
  out.meal = out.meal.slice(0, 2);
  out.season = out.season.slice(0, 2);
  out.temperature = out.temperature.slice(0, 1);

  return out;
}

/**
 * Flatten all auto-category labels for search & display badges
 */
export function flattenCategories(categories) {
  const norm = normalizeCategories(categories);
  const all = [];
  for (const g of CATEGORY_GROUPS) {
    for (const v of norm[g.key]) {
      all.push({ group: g.key, groupLabel: g.label, icon: g.icon, value: v });
    }
  }
  return all;
}

/**
 * Build a rich fallback food thumbnail SVG data URI (always works offline, warm dark editorial card)
 * AND curated food photography URLs matched to the recipe's dish/protein.
 */
const CURATED_PHOTOS = [
  { match: /\b(salmon|honey garlic salmon)\b/i, url: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(tuscan|creamy.*chicken|chicken.*pasta|alfredo|penne)\b/i, url: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(ramen|noodle|udon|pho|pad thai)\b/i, url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(fried rice|rice bowl|bibimbap|teriyaki|poke|risotto|rice)\b/i, url: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(pasta|spaghetti|lasagna|bolognese|gnocchi)\b/i, url: 'https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(steak|beef|burger|short rib|brisket)\b/i, url: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(chicken|curry|tikka|butter chicken)\b/i, url: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(shrimp|prawn|seafood|fish|tuna|cod)\b/i, url: 'https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(taco|burrito|quesadilla|wrap|sandwich)\b/i, url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(salad|greens|bowl|avocado|fresh)\b/i, url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(soup|stew|chili|broth)\b/i, url: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(tiramisu|chocolate|cake|brownie|cookie|dessert|sweet|tart|berry|cheesecake)\b/i, url: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80' },
  { match: /\b(pancake|waffle|oats|breakfast|toast|egg|brunch)\b/i, url: 'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=800&q=80' },
];

const DEFAULT_PHOTO =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';

export function matchCuratedPhoto(recipe) {
  const text = [
    recipe.title || '',
    ...(recipe.tags || []),
    ...flattenCategories(recipe.categories || {}).map((c) => c.value),
  ].join(' ');
  for (const entry of CURATED_PHOTOS) {
    if (entry.match.test(text)) return entry.url;
  }
  return DEFAULT_PHOTO;
}

/**
 * Generates an inline SVG placeholder Data URI if remote images fail/offline.
 */
export function buildFallbackThumbnailSvg(title = 'Recipe', emoji = '🍽️') {
  const safeTitle = String(title || 'Recipe')
    .replace(/[<>&"']/g, '')
    .slice(0, 34);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#2B1619"/>
        <stop offset="55%" stop-color="#1A1415"/>
        <stop offset="100%" stop-color="#121010"/>
      </linearGradient>
      <radialGradient id="glow" cx="80%" cy="20%" r="60%">
        <stop offset="0%" stop-color="#E53946" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#E53946" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="400" fill="url(#g)"/>
    <rect width="640" height="400" fill="url(#glow)"/>
    <circle cx="320" cy="170" r="56" fill="rgba(229,57,70,0.16)" stroke="rgba(229,57,70,0.4)" stroke-width="2"/>
    <text x="320" y="190" font-size="48" text-anchor="middle">${emoji}</text>
    <text x="320" y="274" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="700" fill="#F8F4F4" text-anchor="middle">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
