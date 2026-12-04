// Web build has no native wallet sheet — checkout keeps using the Stripe
// Elements overlay (lib/stripe-shim.web.tsx).
export async function directWalletAvailable(_methodId: string | null | undefined): Promise<boolean> {
  return false;
}

export async function payWithWallet(
  _clientSecret: string,
  _amountSen: number,
): Promise<{ error?: { code: string; message: string } }> {
  return { error: { code: "Failed", message: "Wallet payments are not available here" } };
}
