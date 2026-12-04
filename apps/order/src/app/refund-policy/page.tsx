import type { Metadata } from "next";
import { LegalPage, Section, P, B, Bullet, PolicyLink } from "../_LegalPage";
import { CONTACT_EMAIL } from "@/lib/legal/companies";

export const metadata: Metadata = { title: "Refund & cancellation policy · Celsius Coffee" };

export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund & cancellation policy">
      <Section title="1. Orders we cancel or cannot fulfil">
        <P>
          If your order is cancelled by us, or we cannot prepare it (for example, an item is sold
          out or the outlet has closed), you will receive a <B>full refund</B> to the original
          payment method. Refunds normally reach you within <B>7–14 working days</B>, depending on
          your bank, card issuer or e-wallet.
        </P>
      </Section>

      <Section title="2. Cancelling your order">
        <P>
          Food and drinks are made to order. Once an order has been paid and sent to the outlet,
          preparation starts straight away, so it cannot be cancelled or refunded once preparation
          has begun. If you need help, contact the outlet or a barista as soon as possible.
        </P>
      </Section>

      <Section title="3. Wrong items or quality issues">
        <P>
          If you receive the wrong item, an item is missing, or the quality is not acceptable,
          tell a barista at the counter or contact us <B>within 24 hours</B> with your order number.
          We will replace the item or refund it.
        </P>
      </Section>

      <Section title="4. Payment charged but no order">
        <P>
          If you were charged but your order did not appear, do not pay again. Show your bank or
          e-wallet notification to a barista, or email us with the date, time and amount. If the
          payment is not matched to an order, it is refunded in full to the original payment method.
        </P>
      </Section>

      <Section title="5. What we do not refund">
        <Bullet>Orders not collected (see the <PolicyLink href="/pickup-policy">pickup policy</PolicyLink>)</Bullet>
        <Bullet>Items prepared correctly that you no longer want</Bullet>
        <Bullet>Loyalty points or rewards, which have no cash value</Bullet>
      </Section>

      <Section title="6. Contact">
        <P>
          Email <B>{CONTACT_EMAIL}</B> or see <PolicyLink href="/contact">Contact us</PolicyLink>.
        </P>
      </Section>
    </LegalPage>
  );
}
