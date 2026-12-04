import type { Metadata } from "next";
import { LegalPage, Section, P, B, Bullet, PolicyLink } from "../_LegalPage";
import { OUTLET_COMPANIES, CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_TEL } from "@/lib/legal/companies";

export const metadata: Metadata = { title: "Contact us · Celsius Coffee" };

export default function ContactPage() {
  return (
    <LegalPage title="Contact us">
      <Section title="Get in touch">
        <Bullet>
          Email: <a className="underline" style={{ fontWeight: 700 }} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </Bullet>
        <Bullet>
          Phone / WhatsApp: <a className="underline" style={{ fontWeight: 700 }} href={`tel:${CONTACT_PHONE_TEL}`}>{CONTACT_PHONE}</a>
        </Bullet>
        <Bullet>Instagram: <B>@celsiuscoffeemy</B></Bullet>
        <P>
          For help with an order, have your order number ready (shown on the order page and your
          receipt). You can also speak to a barista at any outlet.
        </P>
      </Section>

      <Section title="Who we are">
        <P>
          The Celsius Coffee app and order.celsiuscoffee.com are operated by <B>Celsius Coffee Sdn. Bhd.</B>{" "}
          Each outlet is run by the company below, which is the seller for orders placed at that
          outlet and is named on your receipt.
        </P>
      </Section>

      {OUTLET_COMPANIES.map((c) => (
        <Section key={c.regNo} title={c.outlet}>
          <P>
            <B>{c.company}</B>
            <br />
            Registration no.: {c.regNo}
            <br />
            {c.address}
          </P>
        </Section>
      ))}

      <Section title="Policies">
        <Bullet><PolicyLink href="/terms">Terms &amp; conditions</PolicyLink></Bullet>
        <Bullet><PolicyLink href="/refund-policy">Refund &amp; cancellation policy</PolicyLink></Bullet>
        <Bullet><PolicyLink href="/pickup-policy">Pickup &amp; delivery policy</PolicyLink></Bullet>
        <Bullet><PolicyLink href="/privacy">Privacy policy</PolicyLink></Bullet>
      </Section>
    </LegalPage>
  );
}
