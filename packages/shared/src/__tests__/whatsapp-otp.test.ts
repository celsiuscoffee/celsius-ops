import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildOtpMessage, otpTemplateDefinition } from "../whatsapp-otp";
import { sendOTP } from "../otp";

// Minimal chainable stand-in for the Supabase query builder: every filter
// returns the builder, awaiting it (or maybeSingle) yields the table's result.
function fakeSupabase(opts: { otpChannel?: string; recentCodes?: number }) {
  const inserts: unknown[] = [];
  const client = {
    from(table: string) {
      let op = "select";
      const result = () => {
        if (table === "app_settings") return { data: null, error: null };
        if (table === "otp_codes" && op === "select") {
          return { data: Array.from({ length: opts.recentCodes ?? 0 }, (_, i) => ({ id: i })), error: null };
        }
        return { data: null, error: null };
      };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "order", "limit"]) b[m] = () => b;
      b.delete = () => { op = "delete"; return b; };
      b.insert = (row: unknown) => { op = "insert"; inserts.push(row); return b; };
      b.maybeSingle = (async () => {
        if (table === "app_settings") return { data: opts.otpChannel ? { value: opts.otpChannel } : null, error: null };
        return result();
      });
      b.then = (resolve: (v: unknown) => void) => resolve(result());
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, inserts };
}

describe("WhatsApp login codes", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "tok");
    vi.stubEnv("SMS_PROVIDER", "console");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("builds a copy-code authentication message", () => {
    const msg = buildOtpMessage("+60 12-345 6789", "482913", "celsius_login_code");
    expect(msg.to).toBe("60123456789");
    expect(msg.template.name).toBe("celsius_login_code");
    expect(msg.template.components[0].parameters[0].text).toBe("482913");
    expect(msg.template.components[1]).toMatchObject({ type: "button", sub_type: "url", index: "0" });
    expect(otpTemplateDefinition().category).toBe("AUTHENTICATION");
  });

  it("stays on SMS when the switch is off", async () => {
    const { client } = fakeSupabase({});
    const r = await sendOTP(client, "0123456789");
    expect(r.success).toBe(true);
    expect((r as { channel?: string }).channel).toBe("sms");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends by WhatsApp when switched on", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) });
    const { client } = fakeSupabase({ otpChannel: "whatsapp" });
    const r = await sendOTP(client, "0123456789");
    expect((r as { channel?: string }).channel).toBe("whatsapp");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/123/messages");
  });

  it("falls back to SMS when WhatsApp refuses", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { message: "bad" } }) });
    const { client } = fakeSupabase({ otpChannel: "whatsapp" });
    const r = await sendOTP(client, "0123456789");
    expect(r.success).toBe(true);
    expect((r as { channel?: string }).channel).toBe("sms");
  });

  it("sends a resend by SMS", async () => {
    const { client } = fakeSupabase({ otpChannel: "whatsapp", recentCodes: 1 });
    const r = await sendOTP(client, "0123456789");
    expect((r as { channel?: string }).channel).toBe("sms");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never messages the store reviewer number", async () => {
    const { client } = fakeSupabase({ otpChannel: "whatsapp" });
    const r = await sendOTP(client, "60111111111");
    expect(r.success).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
