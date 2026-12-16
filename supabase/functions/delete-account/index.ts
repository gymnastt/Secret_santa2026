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
    return jsonResponse({ error: "Server account-deletion configuration is missing." }, 500);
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
    return jsonResponse({ error: "Only the approved organizer can delete accounts." }, 403);
  }

  let body: { userId?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "A valid account ID is required." }, 400);
  }
  if (typeof body.userId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId)) {
    return jsonResponse({ error: "A valid account ID is required." }, 400);
  }

  const { data: account, error: accountError } = await admin
    .from("profiles")
    .select("id,display_name,is_owner")
    .eq("id", body.userId)
    .maybeSingle();
  if (accountError) {
    return jsonResponse({ error: "Could not load the account to delete." }, 500);
  }
  if (!account) {
    return jsonResponse({ error: "That account no longer exists." }, 404);
  }
  if (account.id === userResult.user.id || account.is_owner) {
    return jsonResponse({ error: "Organizer accounts cannot be deleted here." }, 403);
  }

  const { error: prepareError } = await admin.rpc("prepare_account_for_deletion", {
    p_target: account.id,
    p_owner: userResult.user.id,
  });
  if (prepareError) {
    return jsonResponse({ error: "Could not prepare the account for deletion: " + prepareError.message }, 500);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(account.id);
  if (deleteError) {
    return jsonResponse({ error: "Could not delete the account: " + deleteError.message }, 500);
  }

  return jsonResponse({ deleted: true });
});
