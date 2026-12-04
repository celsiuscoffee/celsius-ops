// Direct Apple Pay: opens the native Apple Pay sheet straight away instead
// of Stripe's PaymentSheet (which made the customer tap Apple Pay twice).
// Payment still runs through Stripe — same PaymentIntent, same webhook and
// confirm-stripe — only the screen in front of the customer changes.
import { Platform } from "react-native";
import {
  confirmPlatformPayPayment,
  isPlatformPaySupported,
  PlatformPay,
} from "@stripe/stripe-react-native";

export async function directApplePayAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try {
    return await isPlatformPaySupported();
  } catch {
    return false;
  }
}

/** Resolves with `error.code === "Canceled"` when the customer dismisses the sheet. */
export async function payWithApplePay(
  clientSecret: string,
  amountSen: number,
): Promise<{ error?: { code: string; message: string } }> {
  const { error } = await confirmPlatformPayPayment(clientSecret, {
    applePay: {
      cartItems: [
        {
          label: "Celsius Coffee",
          amount: (amountSen / 100).toFixed(2),
          paymentType: PlatformPay.PaymentType.Immediate,
        },
      ],
      merchantCountryCode: "MY",
      currencyCode: "MYR",
    },
  });
  return error ? { error: { code: String(error.code), message: error.message } } : {};
}
