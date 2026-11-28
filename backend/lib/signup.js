import { adminSupabase, authSupabase } from './supabase.js';
import { HttpError } from './http-error.js';

export async function createAuthUserAndProfile({ email, password, saveProfile }) {
  const { data, error } = await authSupabase.auth.signUp({ email, password });
  if (error) {
    console.error('Supabase Auth signup failed:', {
      code: error.code || 'unknown',
      status: error.status || 'unknown',
      message: error.message || 'No error message returned'
    });
    if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
      throw new HttpError(429, 'Unable to register right now. Please try again later.');
    }
    throw new HttpError(400, 'Unable to register with these details. Check the email address and try again.');
  }

  const user = data.user;
  if (!user?.id) {
    throw new HttpError(502, 'Supabase Auth did not return a user ID.');
  }

  if (Array.isArray(user.identities) && user.identities.length === 0) {
    return {
      status: 202,
      message: 'If this email can be registered, a confirmation message will be sent.'
    };
  }

  let profile;
  try {
    profile = await saveProfile(user.id);
  } catch (error) {
    const { error: cleanupError } = await adminSupabase.auth.admin.deleteUser(user.id);
    if (cleanupError) {
      console.error('Could not roll back an Auth user after profile creation failed:', cleanupError.code || cleanupError.name);
    }
    throw error;
  }

  return {
    status: 201,
    message: data.session
      ? 'Account created successfully.'
      : 'Account created. Check your email to confirm your address.',
    profile
  };
}

export async function insertProfile(table, profile) {
  const { data, error } = await adminSupabase
    .from(table)
    .insert(profile)
    .select('id')
    .single();

  if (error) throw error;
  return data;
}

export function throwIfUniqueConflict(error, message) {
  if (error?.code === '23505') {
    throw new HttpError(409, message);
  }
  throw error;
}
