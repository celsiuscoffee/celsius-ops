// Legal identity of each outlet, as printed on the POS tax receipt
// (Outlet.companyName / Outlet.regNo in the DB). Keep in step with that data.
export type OutletCompany = {
  outlet: string;
  company: string;
  regNo: string;
  address: string;
};

export const OUTLET_COMPANIES: OutletCompany[] = [
  {
    outlet: "Celsius Coffee Shah Alam",
    company: "Celsius Coffee Sdn. Bhd.",
    regNo: "202101024485 (1424785-A)",
    address: "58, Jalan Renang 13/26, Tadisma Business Park, 40100 Shah Alam, Selangor",
  },
  {
    outlet: "Celsius Coffee Putrajaya (IOI City Resort)",
    company: "Celsius Coffee Conezion Sdn. Bhd.",
    regNo: "202501044958 (1646366-U)",
    address: "M-G-06 Persiaran IRC3, IOI City Resort, 62502 Putrajaya",
  },
  {
    outlet: "Celsius Coffee Tamarind (Cyberjaya)",
    company: "Celsius Coffee Tamarind Sdn. Bhd.",
    regNo: "202501036872 (1638282-K)",
    address: "K-05, Level 3m, Tamarind Square, Persiaran Multimedia, 63000 Cyberjaya, Selangor",
  },
];

export const CONTACT_EMAIL = "barista@celsiuscoffee.com";
export const CONTACT_PHONE = "+60 17-209 6058";
export const CONTACT_PHONE_TEL = "+60172096058";
