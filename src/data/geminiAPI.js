const SYSTEM_PROMPT = `You are a precise nutrition expert specializing in Indian and international foods.
The user will describe what they ate in natural language.
You must return ONLY a valid JSON array — no explanation, no markdown, no code blocks, just the raw JSON array.
Each item in the array must have exactly these fields:
  - name: string (food item name, be specific)
  - calories: number (kcal, integer)
  - protein: number (grams, one decimal)
  - carbs: number (grams, one decimal)  
  - fat: number (grams, one decimal)
  - quantity: string (e.g. "100g", "1 cup", "2 pieces")

Rules:
- Split combo meals into individual components (e.g. "dal rice" → dal + rice separately)
- Use standard Indian portion sizes if not specified
- Be conservative and accurate — do not overestimate
- If you genuinely cannot identify a food, still return your best estimate
- Never return anything except the JSON array`;

export async function analyzeMeal(description) {
    const key = process.env.REACT_APP_GEMINI_API_KEY || localStorage.getItem('gemini_api_key');
    const modelId = localStorage.getItem('gemini_model_id') || 'gemini-2.0-flash';
    if (!key) throw new Error('REACT_APP_GEMINI_API_KEY not set. Please add to .env or Settings.');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${key}`;

    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{
                parts: [{
                    text: `${SYSTEM_PROMPT}\n\nUser ate: ${description}`
                }]
            }],
            generationConfig: {
                temperature: 0.1,      // Low temperature = consistent, accurate outputs
                maxOutputTokens: 1024,
            }
        })
    });

    if (!response.ok) {
        const err = await response.json();
        throw new Error(err?.error?.message || 'Gemini API error');
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

    // Strip any accidental markdown code fences
    const clean = text.replace(/```json|```/gi, '').trim();

    try {
        const parsed = JSON.parse(clean);
        if (!Array.isArray(parsed)) throw new Error('Not an array');
        return parsed;
    } catch {
        throw new Error('Could not parse Gemini response as JSON');
    }
}
