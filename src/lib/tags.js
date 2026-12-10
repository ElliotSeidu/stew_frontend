// Dish tags declared by the kitchen. Keys match the backend (api/views.py ALLERGENS / DIETS).
export const ALLERGENS = [
  ['fish', 'Fish'],
  ['shellfish', 'Shellfish'],
  ['groundnuts', 'Groundnuts'],
  ['tree_nuts', 'Tree nuts'],
  ['eggs', 'Eggs'],
  ['milk', 'Milk'],
  ['gluten', 'Gluten (wheat)'],
  ['soy', 'Soy'],
]
export const DIETS = [
  ['vegetarian', 'Vegetarian'],
  ['vegan', 'Vegan'],
  ['spicy', 'Spicy'],
]
const LABEL = Object.fromEntries([...ALLERGENS, ...DIETS])
export const tagLabel = (k) => LABEL[k] || k
