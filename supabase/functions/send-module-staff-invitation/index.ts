import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const INVITE_REDIRECT = APP_ORIGIN + "/slfa_league_app/reset-password.html";
const ROLE_KEYS: Record<string, string[]> = {
  NATIONAL_TEAMS: [
    "NT_SYSTEM_ADMIN",
    "NT_TEAM_MANAGER",
    "NT_COACH",
    "NT_MEDICAL_OFFICER",
    "NT_LOGISTICS_OFFICER",
    "NT_EQUIPMENT_OFFICER",
  ],
  FINANCE: [
    "FINANCE_ADMIN",
    "ACCOUNTANT",
    "PROCUREMENT_OFFICER",
    "PROJECT_MANAGER",
    "INTERNAL_AUDITOR",
    "EXECUTIVE_APPROVER",
  ],
};

const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
};

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "POST required." }, 405);
  if (origin && origin !== APP_ORIGIN) return reply({ error: "Origin not allowed." }, 403);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) {
    return reply({ error: "The secure module invitation service is not fully configured." }, 500);
  }

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Super Admin sign-in is required." }, 401);

  const caller = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) {
    return reply({ error: "Your session is invalid or has expired. Sign in again." }, 401);
  }

  const admin = createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: callerProfile, error: callerProfileError } = await admin
      .from("user_profiles")
      .select("system_role,status")
      .eq("id", authData.user.id)
      .maybeSingle();

    const callerRole = String(callerProfile?.system_role || "").toUpperCase();
    if (callerProfileError || !callerProfile ||
        !["SUPER_ADMIN", "LEAGUE_ADMIN"].includes(callerRole) ||
        String(callerProfile.status).toLowerCase() !== "active") {
      return reply({ error: "Only an active SLFA Super Admin can invite module-only staff." }, 403);
    }

    const body = await req.json();
    const email = String(body?.email || "").trim().toLowerCase();
    const fullName = String(body?.fullName || "").trim();
    const applicationKey = String(body?.applicationKey || "").trim().toUpperCase();
    const roleKey = String(body?.roleKey || "").trim().toUpperCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply({ error: "Enter a valid email address." }, 400);
    }
    if (fullName.length < 2 || fullName.length > 160) {
      return reply({ error: "Enter the staff member's full name (2–160 characters)." }, 400);
    }
    if (!ROLE_KEYS[applicationKey] || !ROLE_KEYS[applicationKey].includes(roleKey)) {
      return reply({ error: "The selected role is not valid for this application." }, 400);
    }
    if (email === String(authData.user.email || "").toLowerCase()) {
      return reply({ error: "You cannot invite your own account as module staff." }, 400);
    }

    const { data: existingProfile, error: profileError } = await admin
      .from("user_profiles")
      .select("id,status,system_role")
      .eq("email", email)
      .maybeSingle();
    if (profileError) throw profileError;

    const { data: leagueInvite, error: leagueInviteError } = await admin
      .from("role_invitations")
      .select("email,system_role,invitation_status")
      .eq("email", email)
      .in("invitation_status", ["PENDING", "ACCOUNT_CREATED"])
      .maybeSingle();
    if (leagueInviteError) throw leagueInviteError;
    if (leagueInvite) {
      return reply({
        error: "This email already has a League staff invitation. Resolve it first, or use an existing active account to assign module access.",
      }, 409);
    }

    if (existingProfile && String(existingProfile.status).toLowerCase() === "active") {
      return reply({
        error: "This person already has an active SLFA account. Select that account in the existing-user access assignment instead of sending another invitation.",
        existing_account: true,
      }, 409);
    }

    const { data: prior, error: priorError } = await admin
      .from("slfa_module_invitations")
      .select("id,user_id,invitation_status,email_delivery_status,email_attempts,role_key")
      .eq("email", email)
      .eq("application_key", applicationKey)
      .maybeSingle();
    if (priorError) throw priorError;

    if (prior?.invitation_status === "ACCEPTED") {
      return reply({
        error: "This person has already accepted a module invitation. Select their active account to change or revoke access.",
        existing_account: true,
      }, 409);
    }
    if (prior?.email_delivery_status === "SENT") {
      return reply({
        ok: true,
        already_sent: true,
        message: "The invitation email has already been sent. If the link expires, the invitee should use Forgot password on the SLFA sign-in page.",
      });
    }
    if (prior?.invitation_status === "CANCELLED") {
      return reply({ error: "This invitation was cancelled. Ask the Developer to review the account before re-inviting it." }, 409);
    }
    if (Number(prior?.email_attempts || 0) >= 5) {
      return reply({ error: "The invitation has reached its five-attempt limit. Check Auth email delivery before retrying." }, 429);
    }

    const attempt = Number(prior?.email_attempts || 0) + 1;
    let invitationId = prior?.id || null;
    if (invitationId) {
      const { error } = await admin.from("slfa_module_invitations").update({
        full_name: fullName,
        role_key: roleKey,
        invited_by: authData.user.id,
        email_attempts: attempt,
        email_delivery_status: "SENDING",
        email_delivery_error: null,
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
      if (error) throw error;
    } else {
      const { data, error } = await admin.from("slfa_module_invitations").insert({
        email,
        full_name: fullName,
        application_key: applicationKey,
        role_key: roleKey,
        invited_by: authData.user.id,
        invitation_status: "PENDING",
        email_delivery_status: "SENDING",
        email_attempts: attempt,
      }).select("id").single();
      if (error) throw error;
      invitationId = data.id;
    }

    let userId = prior?.user_id || null;
    let deliveryError: { message?: string } | null = null;

    if (userId) {
      const { error } = await admin.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: INVITE_REDIRECT },
      });
      deliveryError = error;
    } else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo: INVITE_REDIRECT,
      });
      deliveryError = error;
      userId = data?.user?.id || null;
    }

    if (deliveryError) {
      const safeError = String(deliveryError.message || "Auth invitation email could not be sent.").slice(0, 500);
      await admin.from("slfa_module_invitations").update({
        email_delivery_status: "FAILED",
        email_delivery_error: safeError,
        user_id: userId,
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
      return reply({ error: safeError, retryable: true }, 502);
    }

    // The auth.users AFTER INSERT trigger links the invitation and provisions the module role.
    // Upsert again here so an interrupted trigger/response cannot leave an invited user without access.
    if (userId) {
      const { error: accessError } = await admin.from("slfa_module_access").upsert({
        user_id: userId,
        application_key: applicationKey,
        role_key: roleKey,
        access_status: "ACTIVE",
        assigned_by: authData.user.id,
      }, { onConflict: "user_id,application_key" });
      if (accessError) throw accessError;

      await admin.from("slfa_module_invitations").update({
        user_id: userId,
        invitation_status: "ACCOUNT_CREATED",
        account_created_at: new Date().toISOString(),
        email_delivery_status: "SENT",
        email_sent_at: new Date().toISOString(),
        email_delivery_error: null,
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
    } else {
      await admin.from("slfa_module_invitations").update({
        email_delivery_status: "SENT",
        email_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
    }

    return reply({
      ok: true,
      message: "Module invitation sent to " + email + ". The new staff member must confirm the email before the account becomes active.",
    });
  } catch (error) {
    const message = String((error as Error)?.message || "Module invitation failed.").slice(0, 500);
    return reply({ error: message }, 400);
  }
});
