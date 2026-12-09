import { supabase } from './supabase.js';

const fail = (error, fallback = 'The server could not complete this request.') => {
  if (error) throw new Error(error.message || fallback);
};

const rpc = async (name, args = {}) => {
  const { data, error } = await supabase.rpc(name, args);
  fail(error);
  return data;
};

const configuredFunctionUrl = (name) => {
  const url = import.meta.env[name];
  if (!url) throw new Error(`${name} is not configured. Add it to .env.local and restart Vite.`);
  return url;
};

async function callAiFunction(environmentName, body, requiresSession = false) {
  const headers = { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY };
  if (requiresSession) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('You must be signed in to use the staff AI assistant.');
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  let result;
  try {
    result = await fetch(configuredFunctionUrl(environmentName), { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (error) {
    if (error instanceof TypeError) throw new Error(`The AI service is unreachable. Confirm the Edge Function is deployed and ${environmentName} is configured correctly.`);
    throw error;
  }
  const data = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(data.error || 'The AI assistant could not complete this request.');
  return data;
}

const publicUser = (profile) => profile && ({
  id: profile.id,
  first_name: profile.first_name,
  last_name: profile.last_name,
  name: profile.name,
  email: profile.email,
  phone_number: profile.phone_number,
  address: profile.address,
  role: profile.role,
  status: profile.status,
});

export async function apiCatalogue() {
  const { data, error } = await supabase.rpc('public_catalogue');
  fail(error);
  return data;
}

export const apiPublicCompletedReviews = () => rpc('public_completed_reviews');

export async function apiBootstrap() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return apiCatalogue();
  return rpc('app_bootstrap');
}

export async function apiLogin({ email, password, account_type }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  fail(error, 'The provided credentials do not match our records.');
  const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', data.user.id).single();
  fail(profileError);
  if (profile.status !== 'active') {
    await supabase.auth.signOut();
    throw new Error(profile.status === 'inactive' ? 'Your Staff Personnel / Receptionist registration was not approved. Please contact the salon administrator.' : 'Your Staff Personnel / Receptionist account is awaiting administrator approval.');
  }
  if ((account_type === 'customer' && profile.role !== 'customer') || (account_type === 'staff' && !['staff', 'admin'].includes(profile.role))) {
    await supabase.auth.signOut();
    throw new Error('Please select the account type assigned to this account.');
  }
  return { user: publicUser(profile), redirect: profile.role === 'admin' ? '/admin' : profile.role === 'staff' ? '/staff' : '/dashboard' };
}

export async function apiRequestPasswordReset(email) {
  const redirectTo = `${window.location.origin}${window.location.pathname}?recovery=1`;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  fail(error, 'We could not send the password reset email. Please try again.');
}

export async function apiUpdatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  fail(error, 'We could not update your password. Please request a new reset link and try again.');
}

export async function apiRegister(details) {
  const { first_name, last_name, email, phone_number, address, password, password_confirmation, account_type } = details;
  if (password !== password_confirmation || password.length < 8) throw new Error('Passwords must match and contain at least 8 characters.');
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { first_name, last_name, phone_number, address, account_type } } });
  fail(error);
  if (account_type === 'staff') {
    await supabase.auth.signOut();
    return { message: 'Staff Personnel / Receptionist registration submitted. An administrator must approve the account before sign-in.' };
  }
  if (!data.session) return { message: 'Account created. Check your email to confirm your account, then sign in.' };
  const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', data.user.id).single();
  fail(profileError);
  return { user: publicUser(profile), redirect: '/book' };
}

export const apiCreateAppointment = async (details) => {
  const result = await rpc('create_appointment', { request: details });
  return { ...result, appointment_id: result.appointment_id || result.id };
};
export const apiCustomerRescheduleAppointment = (id, date, time) => rpc('customer_reschedule_appointment', { appointment: id, new_date: date, new_time: time });
export const apiSpecialistBusyTimes = (specialist, date) => rpc('specialist_busy_times', { specialist, on_date: date });
export const apiCreateInquiry = (message) => rpc('create_inquiry', { body: message, critical: true });
export const apiCreateGuestInquiry = (message) => rpc('create_guest_inquiry', { body: message });
export const apiGuestSupportConversation = (inquiryId, accessToken) => rpc('guest_support_conversation', { inquiry: inquiryId, access_token: accessToken });
export const apiGuestInquiryMessage = (inquiryId, accessToken, message) => rpc('guest_inquiry_message', { inquiry: inquiryId, access_token: accessToken, body: message });
export const apiCustomerSupportConversation = () => rpc('customer_support_conversation');
export const apiCustomerMessage = (id, message) => rpc('customer_inquiry_message', { inquiry: id, body: message });
export const apiStaffAppointmentStatus = (id, details) => rpc('staff_update_appointment', { appointment: id, update_data: details });
export const apiCreateWalkInSale = (details) => rpc('create_walk_in_sale', { request: details });
export const apiStaffInquiryMessage = (id, message, status) => rpc('staff_inquiry_message', { inquiry: id, body: message, next_status: status || 'responded' });
export const apiApproveStaff = (id) => rpc('approve_staff', { staff_id: id });
export const apiRejectStaff = (id) => rpc('reject_staff', { staff_id: id });
export const apiSaveAppointmentReview = (appointmentId, rating, review) => rpc('save_appointment_review', { appointment: appointmentId, score: rating, body: review });
export const apiCreateSpecialist = (name) => rpc('create_specialist', { specialist_name: name });
export const apiSaveSpecialistServices = (specialistId, serviceIds) => rpc('save_specialist_services', { specialist_id: specialistId, service_ids: serviceIds });
export const apiSetSpecialistActive = (specialistId, active) => rpc('set_specialist_active', { specialist_id: specialistId, active });
export const apiSpecialistPhotoUrl = (path) => path ? supabase.storage.from('specialist-photos').getPublicUrl(path).data.publicUrl : null;
export async function apiSaveSpecialistPhoto(specialistId, file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type) || file.size > 50 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG, or WebP photo no larger than 50 MB.');
  }
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  const path = `specialists/${specialistId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from('specialist-photos').upload(path, file, { contentType: file.type, upsert: false });
  fail(uploadError, 'Could not upload the specialist photo.');
  try {
    return await rpc('set_specialist_photo', { specialist_id: specialistId, photo_path: path });
  } catch (error) {
    await supabase.storage.from('specialist-photos').remove([path]).catch(() => {});
    throw error;
  }
}
export const apiCreateExpense = (details) => rpc('create_expense', { request: details });
export const apiCloseCashDrawer = (details) => rpc('close_cash_drawer', { request: details });
export const apiPublicAiAssistant = (message) => callAiFunction('VITE_PUBLIC_AI_FUNCTION_URL', { message });
export const apiRbacAiAssistant = ({ instruction, conversation }) => callAiFunction('VITE_RBAC_AI_FUNCTION_URL', { instruction, conversation }, true);
export const apiPersonnelAiAssistant = (message) => callAiFunction('VITE_RBAC_AI_FUNCTION_URL', { mode: 'assistant', message }, true);
export async function apiCreateStaff(details) {
  const { data, error } = await supabase.functions.invoke('admin-create-staff', { body: details });
  if (error) {
    const message = error.message || '';
    if (/failed to send|fetch|network|function/i.test(message)) {
      throw new Error('The receptionist account service is not available yet. Deploy the Supabase Edge Function named "admin-create-staff", then try again.');
    }
    throw new Error(message || data?.error || 'The receptionist account could not be created.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function apiCreateCategory(name) {
  const { data, error } = await supabase.from('service_categories').insert({ name }).select().single();
  fail(error);
  return data;
}

export async function apiDeleteServices(ids) {
  const { error } = await supabase.from('services').delete().in('id', ids);
  fail(error, 'The selected services could not be removed. Services used by an appointment cannot be removed.');
}

export async function apiDeleteCategories(ids) {
  const { error } = await supabase.from('service_categories').delete().in('id', ids);
  fail(error, 'The selected categories could not be removed. Remove their services first.');
}

export async function apiUpdateCategory(id, name) {
  const { data, error } = await supabase.from('service_categories').update({ name: name.trim() }).eq('id', id).select().single();
  fail(error, 'The category could not be updated.');
  return data;
}

export async function apiSaveService(service) {
  let categoryId = Number(service.category_id);
  const newCategory = service.new_category?.trim();
  if (newCategory) {
    const category = await apiCreateCategory(newCategory);
    categoryId = category.id;
  }
  let image = typeof service.image === 'string' ? service.image : null;
  if (service.image instanceof File) {
    const extension = service.image.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'jpg';
    const path = `services/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('service-images').upload(path, service.image, { upsert: false, contentType: service.image.type });
    fail(uploadError, 'The service image could not be uploaded.');
    const { data } = supabase.storage.from('service-images').getPublicUrl(path);
    image = data.publicUrl;
  }
  const payload = { category_id: categoryId, name: service.name?.trim(), description: service.description?.trim(), price: Number(service.price), duration_minutes: Number(service.duration_minutes), is_active: Boolean(service.is_active), is_available: Boolean(service.is_available), ...(image ? { image } : {}) };
  const query = service.id ? supabase.from('services').update(payload).eq('id', service.id).select().single() : supabase.from('services').insert(payload).select().single();
  const { data, error } = await query;
  fail(error);
  return { ...data, message: service.id ? 'Service updated.' : 'Service created.' };
}

export const signOut = async () => { const { error } = await supabase.auth.signOut(); fail(error); };