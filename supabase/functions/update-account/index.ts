import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Server account-edit configuration is missing." }, 500);
  }

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return jsonResponse({ error: "Sign in is required." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userResult, error: authError } = await admin.auth.getUser(token);
  if (authError || !userResult.user) {
    return jsonResponse({ error: "Your session is invalid or expired." }, 401);
  }

  const { data: organizer, error: organizerError } = await admin
    .from("profiles")
    .select("status,is_owner")
    .eq("id", userResult.user.id)
    .maybeSingle();
  if (organizerError) {
    return jsonResponse({ error: "Could not verify organizer access." }, 500);
  }
  if (organizer?.status !== "approved" || organizer.is_owner !== true) {
    return jsonResponse({ error: "Only the approved organizer can edit accounts." }, 403);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return jsonResponse({ error: "Valid account details are required." }, 400);
  }
  if (!isRecord(parsedBody)) {
    return jsonResponse({ error: "Valid account details are required." }, 400);
  }
  const body = parsedBody;

  if (typeof body.userId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId)) {
    return jsonResponse({ error: "A valid account ID is required." }, 400);
  }
  const userId = body.userId;
  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const requestedYear = body.requestedYear;
  if (!displayName || displayName.length > 60) {
    return jsonResponse({ error: "Enter a name between 1 and 60 characters." }, 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: "Enter a valid email address." }, 400);
  }
  if (typeof requestedYear !== "number" || !Number.isInteger(requestedYear) ||
      requestedYear < 2026 || requestedYear > 2100) {
    return jsonResponse({ error: "Choose a Christmas year between 2026 and 2100." }, 400);
  }
  if (typeof body.status !== "string" || !["pending", "approved", "rejected"].includes(body.status)) {
    return jsonResponse({ error: "Choose a valid approval status." }, 400);
  }
  const status = body.status;

  const { data: account, error: accountError } = await admin
    .from("profiles")
    .select("id,is_owner")
    .eq("id", userId)
    .maybeSingle();
  if (accountError) {
    return jsonResponse({ error: "Could not load the account to edit." }, 500);
  }
  if (!account) {
    return jsonResponse({ error: "That account no longer exists." }, 404);
  }
  if (account.id === userResult.user.id || account.is_owner) {
    return jsonResponse({ error: "Organizer accounts cannot be edited here." }, 403);
  }

  const { data: authAccount, error: authAccountError } = await admin.auth.admin.getUserById(account.id);
  if (authAccountError || !authAccount.user?.email) {
    return jsonResponse({ error: "Could not load the account sign-in email." }, 500);
  }

  const previousEmail = authAccount.user.email;
  const emailChanged = previousEmail.toLowerCase() !== email;
  if (emailChanged) {
    const { error: emailError } = await admin.auth.admin.updateUserById(account.id, {
      email,
      email_confirm: true,
    });
    if (emailError) {
      return jsonResponse({ error: "Could not update the sign-in email: " + emailError.message }, 400);
    }
  }

  const { data: updatedProfile, error: profileError } = await admin
    .from("profiles")
    .update({
      display_name: displayName,
      email,
      requested_year: requestedYear,
      status,
    })
    .eq("id", account.id)
    .select("id")
    .maybeSingle();

  if (profileError || !updatedProfile) {
    if (emailChanged) {
      const { error: rollbackError } = await admin.auth.admin.updateUserById(account.id, {
        email: previousEmail,
        email_confirm: true,
      });
      if (rollbackError) {
        return jsonResponse({
          error: "Profile changes failed and the sign-in email could not be restored: " + rollbackError.message,
        }, 500);
      }
    }
    return jsonResponse({
      error: "Could not save the profile changes" + (profileError ? ": " + profileError.message : "."),
    }, 500);
  }

  return jsonResponse({ updated: true });
});
