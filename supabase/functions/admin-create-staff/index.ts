import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const response = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization) return response({ error: 'You must be signed in.' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const callerClient = createClient(url, publishableKey, { global: { headers: { Authorization: authorization } } });
  const adminClient = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) return response({ error: 'Your session is invalid.' }, 401);

  const { data: caller, error: callerError } = await adminClient
    .from('profiles')
    .select('role,status')
    .eq('id', user.id)
    .single();
  if (callerError || caller?.role !== 'admin' || caller.status !== 'active') return response({ error: 'Administrator access is required.' }, 403);

  const payload = await request.json().catch(() => ({}));
  const firstName = String(payload.first_name || '').trim();
  const lastName = String(payload.last_name || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const phoneNumber = String(payload.phone_number || '').trim();
  const address = String(payload.address || '').trim();
  const password = String(payload.password || '');
  const serviceIds = Array.isArray(payload.service_ids) ? [...new Set(payload.service_ids.map(Number).filter(Number.isFinite))] : [];

  if (!firstName || !lastName || !email || password.length < 8) return response({ error: 'Enter first name, last name, email, and a password with at least 8 characters.' }, 400);
  if (!serviceIds.length) return response({ error: 'Assign at least one available service to the new staff member.' }, 400);

  const { data: availableServices, error: serviceError } = await adminClient.from('services').select('id').in('id', serviceIds).eq('is_active', true).eq('is_available', true);
  if (serviceError || availableServices?.length !== serviceIds.length) return response({ error: 'One or more selected services are unavailable.' }, 400);

  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: lastName, phone_number: phoneNumber, address, account_type: 'staff' },
  });
  if (createError || !created.user) return response({ error: createError?.message || 'The staff account could not be created.' }, 400);

  const { error: profileError } = await adminClient.from('profiles').update({ status: 'active', updated_at: new Date().toISOString() }).eq('id', created.user.id).eq('role', 'staff');
  if (profileError) return response({ error: profileError.message }, 500);

  const { error: assignmentError } = await adminClient.from('staff_service_assignments').insert(serviceIds.map((serviceId) => ({ staff_id: created.user.id, service_id: serviceId })));
  if (assignmentError) return response({ error: assignmentError.message }, 500);

  return response({ id: created.user.id, message: `${firstName} ${lastName} was added as an active staff member.` }, 201);
});