import type { Metadata } from "next";
import { LegalPage, Section, P, B, Bullet, PolicyLink } from "../_LegalPage";

export const metadata: Metadata = { title: "Pickup & delivery policy · Celsius Coffee" };

export default function PickupPolicyPage() {
  return (
    <LegalPage title="Pickup & delivery policy">
      <Section title="1. Pickup only, no delivery">
        <P>
          Orders placed in the Celsius Coffee app and on order.celsiuscoffee.com are for{" "}
          <B>pickup at the outlet you choose</B>, or for your table when you order by scanning a
          table QR code. We do not deliver orders.
        </P>
      </Section>

      <Section title="2. When your order is ready">
        <P>
          Most orders are ready in about <B>10–20 minutes</B> after payment. The estimated ready
          time is shown at checkout and on your order page, and we notify you when your order is
          ready. Busy periods may take longer.
        </P>
      </Section>

      <Section title="3. Collecting your order">
        <Bullet>Collect at the counter of the outlet shown on your order.</Bullet>
        <Bullet>Show your order number or the order page to the barista.</Bullet>
        <Bullet>Table QR orders are brought to, or collected for, the table you ordered from.</Bullet>
        <P>Opening hours for each outlet are shown in the app when you choose an outlet.</P>
      </Section>

      <Section title="4. Uncollected orders">
        <P>
          Orders are held until the outlet closes on the day of the order. Orders not collected by
          closing time are not refunded, because they were prepared as ordered.
        </P>
      </Section>

      <Section title="5. More information">
        <P>
          See our <PolicyLink href="/refund-policy">refund &amp; cancellation policy</PolicyLink>,{" "}
          <PolicyLink href="/terms">terms &amp; conditions</PolicyLink> and{" "}
          <PolicyLink href="/contact">contact details</PolicyLink>.
        </P>
      </Section>
    </LegalPage>
  );
}
