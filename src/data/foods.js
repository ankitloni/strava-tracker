const FOOD_DB = [
  // Proteins
  { name: 'Chicken Breast (100g)', cal: 165, p: 31, c: 0, f: 3.6 },
  { name: 'Chicken Thigh (100g)', cal: 209, p: 26, c: 0, f: 11 },
  { name: 'Salmon (100g)', cal: 208, p: 20, c: 0, f: 13 },
  { name: 'Tuna canned (100g)', cal: 116, p: 26, c: 0, f: 1 },
  { name: 'Whole Eggs (1 large)', cal: 78, p: 6, c: 0.6, f: 5 },
  { name: 'Egg Whites (100g)', cal: 52, p: 11, c: 0.7, f: 0.2 },
  { name: 'Greek Yogurt (100g)', cal: 97, p: 10, c: 4, f: 5 },
  { name: 'Cottage Cheese (100g)', cal: 98, p: 11, c: 3.4, f: 4.3 },
  { name: 'Whey Protein (30g scoop)', cal: 120, p: 24, c: 3, f: 2 },
  { name: 'Paneer (100g)', cal: 265, p: 18, c: 1.2, f: 21 },
  // Carbs
  { name: 'White Rice (100g cooked)', cal: 130, p: 2.7, c: 28, f: 0.3 },
  { name: 'Brown Rice (100g cooked)', cal: 112, p: 2.6, c: 23, f: 0.9 },
  { name: 'Oats (100g dry)', cal: 379, p: 13, c: 67, f: 7 },
  { name: 'Sweet Potato (100g)', cal: 86, p: 1.6, c: 20, f: 0.1 },
  { name: 'Pasta (100g dry)', cal: 371, p: 13, c: 74, f: 1.5 },
  { name: 'Bread white (1 slice)', cal: 79, p: 2.7, c: 15, f: 1 },
  { name: 'Bread brown (1 slice)', cal: 69, p: 3.6, c: 12, f: 1 },
  { name: 'Banana (medium)', cal: 105, p: 1.3, c: 27, f: 0.4 },
  { name: 'Apple (medium)', cal: 95, p: 0.5, c: 25, f: 0.3 },
  { name: 'Orange (medium)', cal: 62, p: 1.2, c: 15, f: 0.2 },
  { name: 'Roti (1 medium)', cal: 120, p: 3, c: 22, f: 3 },
  { name: 'Idli (1 piece)', cal: 58, p: 2, c: 12, f: 0.3 },
  { name: 'Dosa (1 medium)', cal: 168, p: 4, c: 30, f: 4 },
  { name: 'Dahl / Lentils (100g cooked)', cal: 116, p: 9, c: 20, f: 0.4 },
  // Fats
  { name: 'Almonds (30g)', cal: 174, p: 6, c: 6, f: 15 },
  { name: 'Peanut Butter (2 tbsp)', cal: 188, p: 8, c: 6, f: 16 },
  { name: 'Avocado (100g)', cal: 160, p: 2, c: 9, f: 15 },
  { name: 'Olive Oil (1 tbsp)', cal: 119, p: 0, c: 0, f: 14 },
  { name: 'Whole Milk (250ml)', cal: 149, p: 8, c: 12, f: 8 },
  { name: 'Cashews (30g)', cal: 163, p: 5, c: 9, f: 13 },
  // Extras
  { name: 'Spinach (100g)', cal: 23, p: 2.9, c: 3.6, f: 0.4 },
  { name: 'Broccoli (100g)', cal: 34, p: 2.8, c: 7, f: 0.4 },
  { name: 'Sambar (200ml)', cal: 80, p: 4, c: 12, f: 1.5 },
  { name: 'Curd / Yogurt (100g)', cal: 61, p: 3.5, c: 4.7, f: 3.3 },
  { name: 'Protein Bar (avg)', cal: 210, p: 20, c: 22, f: 7 },
  { name: 'Sports Drink (500ml)', cal: 140, p: 0, c: 35, f: 0 },
];

// Athlete Profile Defaults (Persistent storage will override these)
export const DEFAULT_PROFILE = {
  gender: 'male',
  weight: 72,
  height: 175,
  age: 23,
  activity: 1.55, // Moderate: 3-5 days/week
  deficit: 350
};

/**
 * Mifflin-St Jeor Equation
 * BMR = 10*weight + 6.25*height - 5*age + s
 * s is +5 for male, -161 for female
 */
export const calculateMetrics = (p = DEFAULT_PROFILE) => {
  const s = p.gender === 'male' ? 5 : -161;
  const bmr = (10 * p.weight) + (6.25 * p.height) - (5 * p.age) + s;
  const maintenance = Math.round(bmr * p.activity);
  const target = maintenance - p.deficit;
  const protein = Math.round(p.weight * 1.9);

  return { bmr, maintenance, target, protein };
};

export const MEALS = ['Breakfast', 'Pre-Workout', 'Post-Workout', 'Lunch', 'Dinner', 'Snacks'];

export default FOOD_DB;
