import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { generateGeminiText, response } from '../_shared/gemini.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const instructions = `You are Dolce Vita Salon and Spa's public website assistant in Tacloban City, Philippines. Answer only questions about public salon services, public prices and durations, appointment-request guidance, location, contact details, account registration, and contacting the salon. Use the supplied catalogue as the source of truth. Clearly state that variable or starting prices require salon confirmation. Never invent availability, discounts, policies, staff details, appointment confirmations, account details, or internal information. Do not process bookings, payments, cancellations, or account changes. Be warm and concise, no more than 140 words.`;
const text = (value: unknown) => String(value ?? '').trim();

async function getPublicCatalogue() {
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc('public_catalogue');
  if (error) throw new Error('The service catalogue is temporarily unavailable.');
  return (Array.isArray(data?.services) ? data.services : []).slice(0, 60).map((service: Record<string, unknown>) => ({
    name: text(service.name), description: text(service.description), price: service.price, duration_minutes: service.duration_minutes,
  }));
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405, corsHeaders);
  try {
    const payload = await request.json().catch(() => ({}));
    const message = text(payload.message);
    if (message.length < 2 || message.length > 1500) return response({ error: 'Enter a message between 2 and 1,500 characters.' }, 400, corsHeaders);
    const result = await generateGeminiText({
      apiKey: Deno.env.get('GEMINI_PUBLIC_API_KEY') || '',
      model: Deno.env.get('GEMINI_PUBLIC_MODEL') || 'gemini-3.5-flash-lite',
      systemInstruction: instructions,
      contents: [{ role: 'user', parts: [{ text: `PUBLIC SERVICE CATALOGUE:\n${JSON.stringify(await getPublicCatalogue())}\n\nVISITOR QUESTION:\n${message}` }] }],
      maxOutputTokens: 260,
    });
    return response(result, 200, corsHeaders);
  } catch (error) {
    console.error('public-ai-assistant error:', error instanceof Error ? error.message : error);
    return response({ error: error instanceof Error ? error.message : 'The public assistant is temporarily unavailable.' }, 502, corsHeaders);
  }
});