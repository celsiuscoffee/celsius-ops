import type { Metadata } from "next";
import { LegalPage, Section, P, B, Bullet, PolicyLink } from "../_LegalPage";
import { OUTLET_COMPANIES, CONTACT_EMAIL } from "@/lib/legal/companies";

export const metadata: Metadata = { title: "Terms & conditions · Celsius Coffee" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms & conditions">
      <Section title="1. About these terms">
        <P>
          These terms apply when you order through the Celsius Coffee app for iOS and Android or
          order.celsiuscoffee.com. The service is operated by <B>Celsius Coffee Sdn. Bhd.</B>{" "}
          (registration no. 202101024485 (1424785-A)). By placing an order you agree to these terms.
        </P>
      </Section>

      <Section title="2. Who sells to you">
        <P>Your order is sold by the company that runs the outlet you order from:</P>
        {OUTLET_COMPANIES.map((c) => (
          <Bullet key={c.regNo}>
            {c.outlet}: <B>{c.company}</B> ({c.regNo})
          </Bullet>
        ))}
        <P>That company is named on your receipt.</P>
      </Section>

      <Section title="3. Ordering and prices">
        <Bullet>Prices are in Ringgit Malaysia (RM) and shown on the menu and at checkout, including any applicable tax.</Bullet>
        <Bullet>Your order is confirmed only after payment succeeds. You will see it on your order page.</Bullet>
        <Bullet>We may refuse or cancel an order, for example if an item is sold out or the outlet is closed. If we do, you get a full refund.</Bullet>
        <Bullet>Menu items, prices and availability may change without notice and can differ between outlets.</Bullet>
      </Section>

      <Section title="4. Payment">
        <P>
          You can pay by card, online banking (FPX) or e-wallet. Payments are processed by licensed
          payment providers, including NTT DATA eCommerce Solutions (iPay88 / ADAPTIS) and Stripe.
          We do not see or store your full card details.
        </P>
      </Section>

      <Section title="5. Pickup, refunds and cancellations">
        <P>
          See our <PolicyLink href="/pickup-policy">pickup &amp; delivery policy</PolicyLink> and{" "}
          <PolicyLink href="/refund-policy">refund &amp; cancellation policy</PolicyLink>.
        </P>
      </Section>

      <Section title="6. Loyalty points and rewards">
        <P>
          Points and rewards have no cash value, cannot be exchanged or transferred, and may expire
          as shown in the app. We may change or end the loyalty programme with notice in the app.
        </P>
      </Section>

      <Section title="7. Your account">
        <P>
          Your account is linked to your phone number. Keep access to it secure; orders placed from
          your account are treated as yours. How we handle your data is set out in our{" "}
          <PolicyLink href="/privacy">privacy policy</PolicyLink>.
        </P>
      </Section>

      <Section title="8. Allergens">
        <P>
          Our food and drinks are prepared in kitchens that handle milk, nuts, gluten, soy and other
          allergens. Please ask a barista before ordering if you have an allergy.
        </P>
      </Section>

      <Section title="9. Liability">
        <P>
          To the extent allowed by law, our liability for any order is limited to the amount you
          paid for it. Nothing in these terms limits your rights under the Consumer Protection Act
          1999.
        </P>
      </Section>

      <Section title="10. Changes and governing law">
        <P>
          We may update these terms; the version shown here applies to orders placed after the
          &quot;last updated&quot; date. These terms are governed by the laws of Malaysia.
        </P>
      </Section>

      <Section title="11. Contact">
        <P>
          Email <B>{CONTACT_EMAIL}</B> or see <PolicyLink href="/contact">Contact us</PolicyLink>.
        </P>
      </Section>
    </LegalPage>
  );
}
