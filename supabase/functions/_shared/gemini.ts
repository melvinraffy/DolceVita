const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

type GeminiPart = { text: string };
type GeminiContent = { role?: 'user' | 'model'; parts: GeminiPart[] };

export type GeminiRequest = {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: GeminiContent[];
  maxOutputTokens?: number;
};

const cleanText = (value: unknown) => String(value ?? '').trim();

export async function generateGeminiText({ apiKey, model, systemInstruction, contents, maxOutputTokens = 300 }: GeminiRequest) {
  if (!apiKey) throw new Error('The Gemini API key has not been configured for this assistant.');

  const result = await fetch(`${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.45, maxOutputTokens },
    }),
  });
  const payload = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(cleanText(payload?.error?.message) || 'Gemini could not complete this request.');

  const text = cleanText(payload?.candidates?.[0]?.content?.parts?.map((part: GeminiPart) => part.text).join(''));
  if (!text) throw new Error('Gemini returned an empty response. Please try again.');
  return { text, model };
}

export const response = (body: Record<string, unknown>, status = 200, corsHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});