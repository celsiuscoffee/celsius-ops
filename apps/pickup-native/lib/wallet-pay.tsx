// Direct Apple Pay / Google Pay: opens the phone's own wallet sheet straight
// away instead of Stripe's PaymentSheet (which made the customer tap the
// wallet a second time). Payment still runs through Stripe — same
// PaymentIntent, same webhook and confirm-stripe — only the screen changes.
import { Platform } from "react-native";
import {
  confirmPlatformPayPayment,
  isPlatformPaySupported,
  PlatformPay,
} from "@stripe/stripe-react-native";

// Google Pay's live mode only works for apps installed from the public Play
// Store; a pk_test_ key means test money, so use Google's test wallet.
const GOOGLE_PAY_TEST_ENV = (process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").startsWith("pk_test_");

/** True when this phone can show the wallet sheet for `methodId` directly. */
export async function directWalletAvailable(methodId: string | null | undefined): Promise<boolean> {
  const ios = Platform.OS === "ios" && methodId === "apple_pay";
  const android = Platform.OS === "android" && methodId === "google_pay";
  if (!ios && !android) return false;
  try {
    return await isPlatformPaySupported(android ? { googlePay: { testEnv: GOOGLE_PAY_TEST_ENV } } : undefined);
  } catch {
    return false;
  }
}

/** Resolves with `error.code === "Canceled"` when the customer dismisses the sheet. */
export async function payWithWallet(
  clientSecret: string,
  amountSen: number,
): Promise<{ error?: { code: string; message: string } }> {
  const { error } = await confirmPlatformPayPayment(
    clientSecret,
    Platform.OS === "android"
      ? {
          googlePay: {
            testEnv: GOOGLE_PAY_TEST_ENV,
            merchantCountryCode: "MY",
            currencyCode: "MYR",
            merchantName: "Celsius Coffee",
          },
        }
      : {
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
        },
  );
  return error ? { error: { code: String(error.code), message: error.message } } : {};
}
