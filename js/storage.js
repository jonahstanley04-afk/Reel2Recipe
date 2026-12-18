/**
 * Local persistence, starter sample recipes (IG Reel, FB Reel, Online Recipe),
 * custom categories, and API settings.
 */

import { autoCategorizeRecipe, DEFAULT_CUSTOM_CATEGORIES } from './categories.js';

const KEY_RECIPES = 'r2r_v2_recipes';
const KEY_CUSTOM_CATS = 'r2r_v2_custom_categories';
const KEY_SETTINGS = 'r2r_v2_settings';
const KEY_STASH = 'r2r_v2_stash';

export const SAMPLE_IMPORTS = [
  {
    id: 'ig-salmon',
    platform: 'Instagram',
    label: 'IG: Honey Garlic Salmon',
    url: 'https://www.instagram.com/reel/C8xSampleIG123/',
    thumbnail:
      'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80',
    caption: `Crispy Honey Garlic Salmon Rice Bowl (15 mins!)
Serves 2
Prep time: 5m
Cook time: 10m

Ingredients:
- 500g salmon fillet, cubed
- 1 tbsp olive oil
- 1 tsp garlic powder
- 1/2 tsp smoked paprika
- 3 tbsp honey
- 2 tbsp soy sauce
- 3 cloves garlic, minced
- 1 tbsp rice vinegar
- 1/2 tsp chili flakes
- 2 cups steamed jasmine rice
- 1 tbsp sesame seeds & green onions

Instructions:
1. Toss cubed salmon with olive oil, garlic powder, smoked paprika, salt, and black pepper.
2. Sear in a hot skillet for 2-3 minutes per side until crisp and caramelized. Transfer to a plate.
3. Lower heat, add minced garlic and cook 30 seconds until fragrant.
4. Whisk in honey, soy sauce, rice vinegar, and chili flakes. Simmer 2 minutes until glossy.
5. Toss salmon back into the glaze for 1 minute and serve warm over jasmine rice with sesame seeds.
Tip: Pat salmon completely dry with paper towels before seasoning for the crispiest sear.
#highprotein #dinner #quickmeals #salmon #ricebowl`,
  },
  {
    id: 'fb-tuscan',
    platform: 'Facebook',
    label: 'FB: Creamy Tuscan Chicken',
    url: 'https://www.facebook.com/reel/987654321SampleFB/',
    thumbnail:
      'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
    caption: `One-Pan Creamy Tuscan Chicken Pasta
Serves 4
Prep time: 10m
Cook time: 20m

What you need:
- 2 chicken breasts, sliced thin
- 250g penne pasta
- 1 tbsp butter
- 1 1/2 cups heavy cream
- 1/2 cup chicken broth
- 1/2 cup grated parmesan cheese
- 1/2 cup sun-dried tomatoes, chopped
- 2 cups baby spinach
- 3 cloves garlic, minced
- 1 tsp Italian seasoning

Steps:
1. Boil penne pasta in salted water until al dente, reserving 1/2 cup pasta water before draining.
2. Season chicken with salt, pepper, and Italian seasoning. Sear in butter until golden and cooked through, then remove.
3. In the same skillet, sauté garlic and sun-dried tomatoes for 1 minute.
4. Pour in chicken broth, heavy cream, and parmesan. Simmer gently until velvety and thickened.
5. Fold in spinach until wilted, return chicken and pasta, toss well, and serve hot!
Tip: Use a splash of reserved pasta water if you want a silkier sauce.
#comfortfood #winter #pasta #chicken #dinner`,
  },
  {
    id: 'web-tiramisu',
    platform: 'Web',
    label: 'Web: Cold Espresso Tiramisu',
    url: 'https://www.seriouseats.com/classic-espresso-tiramisu-recipe',
    thumbnail:
      'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=80',
    caption: `Chilled Classic Espresso Tiramisu
Serves 6
Prep time: 20m
Cook time: 0m

Ingredients:
- 500g mascarpone cheese, chilled
- 1 1/2 cups heavy whipping cream
- 1/2 cup granulated sugar
- 1 tsp vanilla extract
- 1 1/2 cups strong brewed espresso, cooled
- 2 tbsp coffee liqueur (optional)
- 24 ladyfinger biscuits
- 2 tbsp unsweetened cocoa powder

Instructions:
1. Whip heavy cream, sugar, and vanilla until medium-stiff peaks form.
2. Gently fold chilled mascarpone into the whipped cream until smooth and airy.
3. Mix cooled espresso with coffee liqueur in a shallow dish.
4. Quickly dip each ladyfinger for 1 second into espresso and line the bottom of an 8x8 dish.
5. Spread half the mascarpone cream over top, repeat with a second layer, dust generously with cocoa powder, and chill at least 4 hours.
Tip: Don't soak the ladyfingers for more than a second or the dessert will turn soggy.
#dessert #cold #summer #italian #coffee`,
  },
];

export function createStarterRecipes() {
  const now = Date.now();
  return [
    {
      id: 'starter-salmon',
      title: 'Crispy Honey Garlic Salmon Rice Bowl',
      sourcePlatform: 'Instagram',
      sourceHost: 'instagram.com',
      sourceUrl: 'https://www.instagram.com/reel/C8xSampleIG123/',
      prepTime: '5m',
      cookTime: '10m',
      servings: '2',
      categories: autoCategorizeRecipe({
        title: 'Crispy Honey Garlic Salmon Rice Bowl',
        ingredients: ['500g salmon fillet', '2 cups jasmine rice', '3 tbsp honey', '2 tbsp soy sauce'],
        steps: ['Sear salmon hot in skillet', 'Serve warm over jasmine rice'],
        tags: ['dinner', 'quickmeals'],
      }),
      customCategoryIds: ['cat-weeknight'],
      tags: ['highprotein', 'quickmeals', 'glazed'],
      ingredients: [
        { amount: '500g', item: 'salmon fillet, cubed' },
        { amount: '1 tbsp', item: 'olive oil' },
        { amount: '1 tsp', item: 'garlic powder' },
        { amount: '1/2 tsp', item: 'smoked paprika' },
        { amount: '3 tbsp', item: 'honey' },
        { amount: '2 tbsp', item: 'soy sauce (low sodium)' },
        { amount: '3 cloves', item: 'garlic, minced' },
        { amount: '1 tbsp', item: 'rice vinegar' },
        { amount: '2 cups', item: 'steamed jasmine rice' },
        { amount: '1 tbsp', item: 'sesame seeds & sliced green onions' },
      ],
      steps: [
        'Pat salmon dry and toss cubes with olive oil, garlic powder, smoked paprika, salt, and pepper.',
        'Sear in a hot skillet for 2–3 minutes per side until crisp and golden. Remove to a plate.',
        'Lower heat and sauté minced garlic for 30 seconds until fragrant.',
        'Stir in honey, soy sauce, and rice vinegar. Simmer 2 minutes until glossy and slightly thick.',
        'Toss salmon back into the glaze for 1 minute and serve over steamed jasmine rice with sesame seeds.',
      ],
      tips: 'Pat the salmon completely dry before seasoning so the edges crisp up fast.',
      thumbnailUrl:
        'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80',
      thumbnailSource: 'curated',
      isFavorite: true,
      createdAt: now - 3600_000,
    },
    {
      id: 'starter-tuscan',
      title: 'One-Pan Creamy Tuscan Chicken Pasta',
      sourcePlatform: 'Facebook',
      sourceHost: 'facebook.com',
      sourceUrl: 'https://www.facebook.com/reel/987654321SampleFB/',
      prepTime: '10m',
      cookTime: '20m',
      servings: '4',
      categories: autoCategorizeRecipe({
        title: 'One-Pan Creamy Tuscan Chicken Pasta',
        ingredients: ['2 chicken breasts', '250g penne pasta', '1 1/2 cups heavy cream', 'sun-dried tomatoes', 'spinach'],
        steps: ['Boil penne pasta', 'Pan-fry chicken in butter', 'Simmer creamy winter comfort sauce'],
        tags: ['comfort', 'winter', 'dinner'],
      }),
      customCategoryIds: ['cat-datenight'],
      tags: ['comfort', 'onepan', 'creamy'],
      ingredients: [
        { amount: '2', item: 'chicken breasts, sliced thin' },
        { amount: '250g', item: 'penne pasta' },
        { amount: '1 tbsp', item: 'butter' },
        { amount: '1 1/2 cups', item: 'heavy cream' },
        { amount: '1/2 cup', item: 'chicken broth' },
        { amount: '1/2 cup', item: 'grated parmesan cheese' },
        { amount: '1/2 cup', item: 'sun-dried tomatoes, chopped' },
        { amount: '2 cups', item: 'baby spinach' },
        { amount: '3 cloves', item: 'garlic, minced' },
        { amount: '1 tsp', item: 'Italian seasoning' },
      ],
      steps: [
        'Boil penne pasta until al dente, saving 1/2 cup pasta water before draining.',
        'Season chicken with salt, pepper, and Italian seasoning. Pan-fry in butter until golden; set aside.',
        'In the same skillet, sauté garlic and sun-dried tomatoes for 1 minute.',
        'Pour in chicken broth, heavy cream, and parmesan. Simmer gently until velvety.',
        'Fold in spinach until wilted, add pasta and chicken back in, toss well, and serve warm.',
      ],
      tips: 'Save a splash of starchy pasta water to loosen the sauce right before serving.',
      thumbnailUrl:
        'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
      thumbnailSource: 'curated',
      isFavorite: false,
      createdAt: now - 7200_000,
    },
    {
      id: 'starter-tiramisu',
      title: 'Chilled Classic Espresso Tiramisu',
      sourcePlatform: 'Web',
      sourceHost: 'seriouseats.com',
      sourceUrl: 'https://www.seriouseats.com/classic-espresso-tiramisu-recipe',
      prepTime: '20m',
      cookTime: '0m',
      servings: '6',
      categories: autoCategorizeRecipe({
        title: 'Chilled Classic Espresso Tiramisu',
        ingredients: ['500g mascarpone', '1 1/2 cups espresso', 'ladyfingers', 'cocoa powder'],
        steps: ['Whip cream and fold mascarpone', 'Chill 4 hours cold dessert'],
        tags: ['dessert', 'cold', 'summer'],
      }),
      customCategoryIds: ['cat-datenight'],
      tags: ['dessert', 'no-bake', 'italian'],
      ingredients: [
        { amount: '500g', item: 'mascarpone cheese, chilled' },
        { amount: '1 1/2 cups', item: 'heavy whipping cream' },
        { amount: '1/2 cup', item: 'granulated sugar' },
        { amount: '1 tsp', item: 'vanilla extract' },
        { amount: '1 1/2 cups', item: 'strong brewed espresso, cooled' },
        { amount: '24', item: 'ladyfinger biscuits' },
        { amount: '2 tbsp', item: 'unsweetened cocoa powder' },
      ],
      steps: [
        'Whip heavy cream, sugar, and vanilla until medium-stiff peaks form.',
        'Gently fold chilled mascarpone into the whipped cream until smooth.',
        'Dip each ladyfinger briefly (1 second) into cooled espresso and line a dish.',
        'Layer half the cream, repeat with a second layer of dipped biscuits and cream.',
        'Dust generously with cocoa powder and chill at least 4 hours before serving cold.',
      ],
      tips: 'A quick 1-second dip keeps the ladyfingers tender without turning soggy.',
      thumbnailUrl:
        'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=80',
      thumbnailSource: 'curated',
      isFavorite: true,
      createdAt: now - 10800_000,
    },
  ];
}

export function createStarterStash() {
  const dayMs = 86_400_000;
  const now = Date.now();
  return [
    {
      id: 'stash-1',
      recipeId: 'starter-salmon',
      title: 'Crispy Honey Garlic Salmon Rice Bowl',
      location: 'fridge', // 'fridge' | 'freezer'
      servings: 2,
      storedAt: now - 3 * dayMs,
      note: 'Glass lunch containers • reheat 2 mins',
    },
    {
      id: 'stash-2',
      recipeId: 'starter-tuscan',
      title: 'One-Pan Creamy Tuscan Chicken Pasta',
      location: 'freezer',
      servings: 4,
      storedAt: now - 14 * dayMs,
      note: 'Portioned in freezer bags • thaw overnight',
    },
  ];
}

export function loadAppData() {
  let recipes = null;
  let customCategories = null;
  let stash = null;
  let settings = {
    userName: '',
    hasAskedName: false,
    apiKey: '',
    model: 'auto',
    autoGenerateThumbnail: true,
    hideApiBanner: false,
    fridgeAlertDays: 3,
    freezerAlertDays: 60,
  };

  try {
    const rawR = localStorage.getItem(KEY_RECIPES);
    if (rawR) recipes = JSON.parse(rawR);
  } catch {
    recipes = null;
  }

  try {
    const rawC = localStorage.getItem(KEY_CUSTOM_CATS);
    if (rawC) customCategories = JSON.parse(rawC);
  } catch {
    customCategories = null;
  }

  try {
    const rawSt = localStorage.getItem(KEY_STASH);
    if (rawSt) stash = JSON.parse(rawSt);
  } catch {
    stash = null;
  }

  try {
    const rawS = localStorage.getItem(KEY_SETTINGS);
    if (rawS) settings = { ...settings, ...JSON.parse(rawS) };
    // Migrate retired legacy model IDs to Auto live discovery
    if (['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'].includes(settings.model)) {
      settings.model = 'auto';
      saveSettings(settings);
    }
  } catch {
    // Keep defaults
  }

  // First launch seed so the app feels welcoming and immediately browsable
  if (!Array.isArray(recipes)) {
    recipes = createStarterRecipes();
    saveRecipes(recipes);
  } else {
    // Strip any interrupted live-building skeleton drafts from prior sessions
    const cleaned = recipes.filter((r) => r && !r._isBuilding);
    if (cleaned.length !== recipes.length) {
      recipes = cleaned;
      saveRecipes(recipes);
    }
  }
  if (!Array.isArray(customCategories)) {
    customCategories = [...DEFAULT_CUSTOM_CATEGORIES];
    saveCustomCategories(customCategories);
  }
  if (!Array.isArray(stash)) {
    stash = createStarterStash();
    saveStash(stash);
  }

  return { recipes, customCategories, stash, settings };
}

export function saveStash(stash) {
  try {
    localStorage.setItem(KEY_STASH, JSON.stringify(stash));
    return true;
  } catch {
    return false;
  }
}

export function saveRecipes(recipes) {
  try {
    const persistable = (recipes || []).filter((r) => r && !r._isBuilding);
    localStorage.setItem(KEY_RECIPES, JSON.stringify(persistable));
    return true;
  } catch {
    return false;
  }
}

export function saveCustomCategories(categories) {
  try {
    localStorage.setItem(KEY_CUSTOM_CATS, JSON.stringify(categories));
    return true;
  } catch {
    return false;
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
