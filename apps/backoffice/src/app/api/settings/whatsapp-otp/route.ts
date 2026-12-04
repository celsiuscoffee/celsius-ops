import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { otpTemplateDefinition, otpTemplateName } from "@celsius/shared/src/whatsapp-otp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GRAPH = "https://graph.facebook.com/v23.0";

// WhatsApp login codes (Office › Settings › Integrations).
// GET  — is WhatsApp set up here, and what is the login-code template's
//        approval status at Meta?
// POST — submit the login-code template to Meta for approval (an owner's tap).
// The order app sends the codes; it needs WHATSAPP_PHONE_NUMBER_ID and
// WHATSAPP_ACCESS_TOKEN in its own Vercel project.

async function isOwner() {
  const session = await getSession();
  return !!session && (session.role === "OWNER" || session.role === "ADMIN");
}

export async function GET() {
  if (!(await isOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const waba = process.env.WHATSAPP_WABA_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const name = otpTemplateName();
  if (!waba || !token) {
    return NextResponse.json({ configured: false, template: name, status: null });
  }
  try {
    const res = await fetch(
      `${GRAPH}/${waba}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,category,rejected_reason`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
    );
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ name: string; status: string; rejected_reason?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return NextResponse.json({ configured: true, template: name, status: null, error: json.error?.message || `HTTP ${res.status}` });
    }
    const t = (json.data || []).find((x) => x.name === name);
    return NextResponse.json({
      configured: true,
      template: name,
      status: t?.status ?? "NOT_SUBMITTED",
      rejectedReason: t?.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
    });
  } catch (e) {
    return NextResponse.json({ configured: true, template: name, status: null, error: String(e) });
  }
}

export async function POST() {
  if (!(await isOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const waba = process.env.WHATSAPP_WABA_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!waba || !token) return NextResponse.json({ error: "WhatsApp is not set up in Office" }, { status: 400 });
  try {
    const res = await fetch(`${GRAPH}/${waba}/message_templates`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(otpTemplateDefinition()),
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      error?: { message?: string; error_user_msg?: string };
    };
    if (!res.ok) {
      return NextResponse.json(
        { error: json.error?.error_user_msg || json.error?.message || `HTTP ${res.status}` },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, id: json.id ?? null, status: json.status ?? "PENDING" });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
