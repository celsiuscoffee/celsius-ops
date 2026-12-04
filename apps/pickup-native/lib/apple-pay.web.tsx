// Web build has no native Apple Pay sheet — checkout keeps using the
// Stripe Elements overlay (lib/stripe-shim.web.tsx).
export async function directApplePayAvailable(): Promise<boolean> {
  return false;
}

export async function payWithApplePay(
  _clientSecret: string,
  _amountSen: number,
): Promise<{ error?: { code: string; message: string } }> {
  return { error: { code: "Failed", message: "Apple Pay is not available here" } };
}
