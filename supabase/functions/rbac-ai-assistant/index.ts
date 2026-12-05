import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { generateGeminiText, response } from '../_shared/gemini.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const instructions = `You are a private writing assistant for authorized Dolce Vita Salon and Spa staff and administrators. Draft a concise, warm, professional proposed reply based only on the supplied conversation and staff instruction. Do not claim that an appointment is confirmed, a payment is received, a price is final, or an action has been completed unless supplied context explicitly says so. Do not expose internal notes, unrelated customer data, secrets, analytics, or access-control details. This is a draft for a human staff member to review before sending. Return the draft only, with no heading or quotation marks, and no more than 150 words.`;
const text = (value: unknown) => String(value ?? '').trim();

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405, corsHeaders);
  try {
    const authorization = request.headers.get('Authorization');
    if (!authorization) return response({ error: 'You must be signed in.' }, 401, corsHeaders);

    const callerClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: userError } = await callerClient.auth.getUser();
    if (userError || !user) return response({ error: 'Your session is invalid.' }, 401, corsHeaders);
    const { data: profile, error: profileError } = await adminClient.from('profiles').select('role,status').eq('id', user.id).single();
    if (profileError || profile?.status !== 'active' || !['staff', 'admin'].includes(profile?.role || '')) return response({ error: 'Staff or administrator access is required.' }, 403, corsHeaders);

    const payload = await request.json().catch(() => ({}));
    const instruction = text(payload.instruction);
    const conversation = Array.isArray(payload.conversation) ? payload.conversation.slice(-12).map((item: Record<string, unknown>) => ({ sender: text(item.sender).slice(0, 30), message: text(item.message).slice(0, 1500) })).filter((item: { message: string }) => item.message) : [];
    if (instruction.length < 2 || instruction.length > 1000) return response({ error: 'Enter an instruction between 2 and 1,000 characters.' }, 400, corsHeaders);
    if (!conversation.length) return response({ error: 'A customer conversation is required to draft a reply.' }, 400, corsHeaders);

    const result = await generateGeminiText({
      apiKey: Deno.env.get('GEMINI_RBAC_API_KEY') || '',
      model: Deno.env.get('GEMINI_RBAC_MODEL') || 'gemini-3.5-flash-lite',
      systemInstruction: instructions,
      contents: [{ role: 'user', parts: [{ text: `STAFF INSTRUCTION:\n${instruction}\n\nCUSTOMER CONVERSATION:\n${JSON.stringify(conversation)}` }] }],
      maxOutputTokens: 280,
    });
    return response({ ...result, requires_human_review: true }, 200, corsHeaders);
  } catch (error) {
    console.error('rbac-ai-assistant error:', error instanceof Error ? error.message : error);
    return response({ error: error instanceof Error ? error.message : 'The staff assistant is temporarily unavailable.' }, 502, corsHeaders);
  }
});