// ==========================================
// WhatsApp delivery for login / redeem codes
// ==========================================
//
// Sends the one-time code through the Meta WhatsApp Cloud API using an
// AUTHENTICATION-category template with a "Copy code" button. Meta only lets
// business-initiated messages out through an approved template, and an
// authentication template's body is fixed by Meta ("<code> is your
// verification code. For your security, do not share this code."), so the
// only variable is the code itself.
//
// The channel is chosen at runtime from `app_settings.otp_channel`
// ('sms' | 'whatsapp', set in Office › Settings › Integrations), so it can be
// switched on and off without a redeploy. SMS stays the fallback: see
// sendOTP in ./otp.ts.

import type { SupabaseClient } from '@supabase/supabase-js';

export type OtpChannel = 'sms' | 'whatsapp';

const GRAPH_API_VERSION = 'v23.0';

/** Template name in WhatsApp Manager. Override with WHATSAPP_OTP_TEMPLATE. */
export const DEFAULT_OTP_TEMPLATE = 'celsius_login_code';

export function otpTemplateName(): string {
  return (process.env.WHATSAPP_OTP_TEMPLATE || DEFAULT_OTP_TEMPLATE).trim();
}

export function isWhatsAppOtpConfigured(): boolean {
  return !!(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN);
}

/** The template definition submitted to Meta for approval (Office › Integrations). */
export function otpTemplateDefinition(name = otpTemplateName()) {
  return {
    name,
    language: 'en',
    category: 'AUTHENTICATION',
    components: [
      { type: 'BODY', add_security_recommendation: true },
      { type: 'FOOTER', code_expiration_minutes: 5 },
      { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'Copy code' }] },
    ],
  };
}

/** The Cloud API message body for one code. Exported for tests. */
export function buildOtpMessage(to: string, code: string, template = otpTemplateName()) {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: to.replace(/[^0-9]/g, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: 'en' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        // The copy-code button carries the code too (Meta sends it as a URL
        // button parameter at index 0).
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  };
}

export interface WhatsAppOtpResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Send a code by WhatsApp. Never throws. `success: true` means Meta accepted
 * the message; a number with no WhatsApp can still fail later (Meta reports
 * that by webhook only), which is why a resend falls back to SMS.
 */
export async function sendWhatsAppOtp(phone: string, code: string): Promise<WhatsAppOtpResult> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!phoneNumberId || !token) {
    return { success: false, error: 'WhatsApp not configured' };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildOtpMessage(phone, code)),
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };
    if (!res.ok) return { success: false, error: json.error?.message || `HTTP ${res.status}` };
    return { success: true, messageId: json.messages?.[0]?.id };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Active channel from `app_settings.otp_channel`; anything else means SMS. */
export async function resolveOtpChannel(supabase: SupabaseClient): Promise<OtpChannel> {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'otp_channel')
      .maybeSingle();
    if (error) console.warn('[otp] otp_channel read failed:', error.message);
    const v = (data?.value ?? '').toString().trim().toLowerCase();
    if (v === 'whatsapp') return 'whatsapp';
  } catch (e) {
    console.warn('[otp] otp_channel read threw:', e instanceof Error ? e.message : String(e));
  }
  return 'sms';
}
