# iPay88 / ADAPTIS — API Specification: Error Code

**Source:** https://ndes-my.atlassian.net/wiki/spaces/iPay88/pages/2057962004/API+Specification+-+Error+Code
**Space:** iPay88 (Confluence — ndes-my.atlassian.net)
**Author:** Angelika Heriyanto · **Last updated:** Jul 29
**Retrieved:** 4 December 2026

> Below is a list of error codes returned by ADAPTIS when an error occurs.

**Note on completeness:** the page was read with anonymous access, and Confluence displayed the banner *"You're viewing this with anonymous access, so some content might be blocked."* The two tables below appear complete (header groups 1–9, mapping rows 1–77), but restricted macros or child pages may not have rendered.

**Glossary**
- **ADAPTIS** — iPay88's payment platform (the gateway itself)
- **FP** — Financial Provider (acquirer, issuing bank, eWallet provider)
- **Input** — error originates from the merchant's request
- **MID** — Merchant ID
- **EPP** — Easy Payment Plan (instalments)
- **MPI** — Merchant Plug-In (3DS)

---

## 1. Error Code Header (first 2 digits)

| # | Header | Related to | Examples |
|---|---|---|---|
| 1 | `10xxxx` | Parameter issue, data send-over issue, authentication issue | Invalid Parameter, Hash invalid, Parameter not complete, invalid Key, MID Error |
| 2 | `20xxxx` | Payer/Customer account issue, and fund issue (not credit/debit card) | eWallet account suspend, insufficient fund, DuitNow exceed limit |
| 3 | `21xxxx` | Specific to credit/debit card issue, fund issue | Credit Card Amex not supported, Credit Card Visa not supported |
| 4 | `22xxxx` | Merchant account issue (if any) | Merchant account disabled |
| 5 | `30xxxx` | Risk, fraud issue | Do Not Honor |
| 6 | `40xxxx` | Transaction-related issue, amount related due to transaction | Duplicate Ref Number, transaction exceed approve amount, exceed merchant daily limit |
| 7 | `50xxxx` | Post-payment issue | Failed to Void, Failed to refund, Refund exceed transaction amount |
| 8 | `80xxxx` | Tokenization-related issue | All possible errors for the tokenization process |
| 9 | `999999` | All uncovered errors | Unknown error, or newly added FP error code not yet defined in ADAPTIS |

---

## 2. Full Error Code Mapping

| # | Hdr | Sub | Code | Description | Source | Explanation |
|---|---|---|---|---|---|---|
| 1 | — | — | *(null)* | Approve / Success / No Error | Input, ADAPTIS, FP | No error received, or error is 0 / success |
| 2 | 10 | 0001 | `100001` | Operation Not Allowed | Input, ADAPTIS, FP | Input: transaction not allowed to refund. FP: void not allowed because transaction already posted or past cutoff |
| 3 | 10 | 0002 | `100002` | Invalid Request | Input, ADAPTIS, FP | Merchant sent request in wrong format; or FP returned invalid-request error |
| 4 | 10 | 0003 | `100003` | Authorization failed | Input, ADAPTIS, FP | Authorization key invalid; cert invalid to access API or resources |
| 5 | 10 | 0004 | `100004` | Signature Failed | Input, ADAPTIS, FP | Signature not match or hashing not match |
| 6 | 10 | 0005 | `100005` | Request URL Not Recognized | Input | Request sent from a URL not configured in the Merchant Profile |
| 7 | 10 | 0006 | `100006` | Invalid Response | ADAPTIS, FP | Response invalid |
| 8 | 10 | 0007 | `100007` | Invalid Transaction | FP | Transaction/record not found; invalid transaction date or code; invalid expiration date; transaction not supported |
| 9 | 10 | 0008 | `100008` | Invalid Instalment Plan | Input, iPay, FP | Instalment plan incorrect or unsupported |
| 10 | 20 | 0001 | `200001` | ACCT Invalid | FP | Consumer/payer bank or eWallet account error, not found, not authorized |
| 11 | 20 | 0002 | `200002` | Authentication Failed / Cancelled | FP | Payer failed login at bank/eWallet, or user cancelled authentication |
| 12 | 20 | 0003 | `200003` | Invalid Pin/OTP/PWD/TAC | FP | Invalid OTP, or exceeded OTP retries |
| 13 | 20 | 0004 | `200004` | Pin/OTP/PWD/TAC Required | FP | Payer did not provide required info when prompted |
| 14 | 20 | 0005 | `200005` | ACCT Inactive | FP | Payer bank/eWallet account disabled, expired, suspended |
| 15 | 20 | 0006 | `200006` | ACCT Decline | FP | Bank/eWallet account declined |
| 16 | 20 | 0007 | `200007` | ACCT Exceed Limit | FP | Payer bank/eWallet account exceeded limit |
| 17 | 20 | 0008 | `200008` | ACCT Min Limit Not Reached | FP | Payer account minimum transaction limit not reached |
| 18 | 20 | 0009 | `200009` | Insufficient Fund | FP | Balance insufficient |
| 19 | 20 | 0010 | `200010` | Invalid Payer Name/ID | FP | Payer username used for the transaction is invalid |
| 20 | 20 | 0011 | `200011` | General Account issue | FP | Any issue related to customer/user account |
| 21 | 21 | 0001 | `210001` | Card Not 3DS Secure | ADAPTIS, FP | Card is not 3DS-enabled; transaction required 3DS and FP/MPI check shows card not enrolled |
| 22 | 21 | 0002 | `210002` | Card Authentication Failed | ADAPTIS, FP | ECI value 0 or 7, OTP failed, or FP returned do-not-proceed |
| 23 | 21 | 0003 | `210003` | Card Expired / Invalid | FP | Card expired, inactive, or terminated |
| 24 | 21 | 0004 | `210004` | Card Restricted / Blocked | FP | Card restricted or blocked |
| 25 | 21 | 0005 | `210005` | Card Not Found | FP | Lost card, stolen card, card not found, card not allowed |
| 26 | 21 | 0011 | `210011` | Card CVV Missing | ADAPTIS, FP | Required but not sent |
| 27 | 21 | 0012 | `210012` | Card CVV Invalid | ADAPTIS, FP | Not matched or invalid |
| 28 | 21 | 0013 | `210013` | Card Address Invalid | FP | Address invalid or address verification failed |
| 29 | 21 | 0014 | `210014` | Card Date Invalid | FP | Expiry date invalid, not matching issuer record, or failed expiry verification |
| 30 | 21 | 0015 | `210015` | Card Exceed TRANS Limit | FP | Exceeded the limit set by the cardholder |
| 31 | 21 | 0016 | `210016` | Card Insufficient Fund | FP | *(no explanation given)* |
| 32 | 21 | 0017 | `210017` | Card Below Limit | FP | Minimum limit not reached |
| 33 | 21 | 0030 | `210030` | Card Velocity Exceeded | ADAPTIS, FP | Exceeded limit of attempts to charge payer card |
| 34 | 21 | 0031 | `210031` | Card Not Allowed Instalment | ADAPTIS, FP | Internal check — debit card cannot be used for EPP, or blocked by FP |
| 35 | 21 | 0032 | `210032` | Card Instalment Invalid Tenure | ADAPTIS, FP | EPP month not supported or incorrect |
| 36 | 21 | 0033 | `210033` | Card Issuer Declined TRANS | FP | Card issuer declined the transaction |
| 37 | 21 | 0040 | `210040` | Card / Card Type Not Supported | ADAPTIS, FP | e.g. Amex not supported |
| 38 | 22 | 0001 | `220001` | Merchant ACCT Invalid | Input, FP | Merchant account invalid/disabled/terminated by ADAPTIS or FP. From FP perspective this is the MID |
| 39 | 22 | 0002 | `220002` | Merchant Disabled | Input, FP | Merchant temporarily suspended or not active. From FP perspective this is the MID |
| 40 | 22 | 0003 | `220003` | Merchant Authentication Failed | FP | Merchant/MID failed to log in to FP to initiate transaction — possibly expired cert, disabled account, expired password |
| 41 | 22 | 0004 | `220004` | Payment Not Enabled | Input, FP | Payment ID not enabled or invalid, or all paybanks inactive |
| 42 | 22 | 0005 | `220005` | Pay Channel Not Enabled | Input | Pay channel (Client Initiate or Server Initiate) not enabled for this merchant |
| 43 | 22 | 0006 | `220006` | Financial Provider Under Maintenance | ADAPTIS | FP status is disabled |
| 44 | 30 | 0001 | `300001` | Do Not Honour | ADAPTIS, FP | General block from issuer/bank, no detail provided |
| 45 | 30 | 0002 | `300002` | Suspect Fraud | ADAPTIS, FP | Fraud found |
| 46 | 30 | 0003 | `300003` | Blacklisted | ADAPTIS | Blacklisted — credit card |
| 47 | 30 | 0004 | `300004` | Blacklisted | ADAPTIS | Blacklisted — other than credit card |
| 48 | 30 | 0010 | `300010` | Ban Location | ADAPTIS, FP | Banned address or country |
| 49 | 40 | 0001 | `400001` | TRANS Declined or Blocked | FP | Issuer/FP blocked — transaction flagged as risk, 3DS blocking rules, or generic block without info |
| 50 | 40 | 0002 | `400002` | Timeout from Acquirer | FP | Drop-off and failed to recover from acquirer (ADAPTIS unable to connect to paybank) |
| 51 | 40 | 0003 | `400003` | Currency Not Supported | Input, FP | *(no explanation given)* |
| 52 | 40 | 0004 | `400004` | Duplicate Error | Input, FP | Ref number reused — duplicate in ADAPTIS with same amount, or FP does not support the same ref number |
| 53 | 40 | 0005 | `400005` | Invalid Amount | Input, FP | Amount invalid per FP (not specified whether high or low); could be wrong data or format |
| 54 | 40 | 0006 | `400006` | Exceed TRANS Limit — Single | ADAPTIS, FP | Exceeded merchant acceptable amount for a single transaction |
| 55 | 40 | 0007 | `400007` | Exceed TRANS Limit — Daily | ADAPTIS, FP | Exceeded daily merchant transaction limit |
| 56 | 40 | 0008 | `400008` | Exceed TRANS Limit — Monthly | ADAPTIS, FP | Exceeded monthly merchant transaction limit |
| 57 | 40 | 0009 | `400009` | Below TRANS Amount | Input, FP | Minimum value not reached to allow the transaction |
| 58 | 40 | 0010 | `400010` | Exceed Limit / Amount | Input, FP | FP returned failure due to exceeding total transaction amount or limit (e.g. authorized RM100 but capturing RM110) |
| 59 | 40 | 0011 | `400011` | Payer Cancellation / Abandonment | ADAPTIS, FP | Customer/payer cancels or abandons on their end |
| 60 | 40 | 0012 | `400012` | Landing Page Timeout | ADAPTIS | Customer |
| 61 | 40 | 0013 | `400013` | Payer / Payer Bank Timeout | FP | Customer at FP bank page/app timed out or did not respond |
| 62 | 40 | 0014 | `400014` | Forbidden words found in TRANS | FP | *(no explanation given)* |
| 63 | 40 | 0015 | `400015` | Unresponsive iPay Microservice | ADAPTIS | FP_Microservice unresponsive or timeout at this level |
| 64 | 40 | 0016 | `400016` | Unresponsive FP | FP | FP unreachable, or generic error from FP |
| 65 | 40 | 0017 | `400017` | Merchant Cancellation | Input | Merchant cancels the request |
| 66 | 40 | 0018 | `400018` | FP General Error — Transaction | FP | General transaction-related error from FP |
| 67 | 50 | 0001 | `500001` | Unable to capture Pre-Auth | Input, FP | Pre-Auth transaction not found, not successful, or older than 30 days |
| 68 | 50 | 0002 | `500002` | Capture Amount Not Matched | Input | Capture amount greater than the Pre-Auth transaction amount |
| 69 | 50 | 0003 | `500003` | Capture Already Done | Input | A successful capture transaction already exists |
| 70 | 50 | 0004 | `500004` | Refund Error | FP | All errors related to refund |
| 71 | 50 | 0005 | `500005` | Chargeback Error | FP | All errors related to chargeback |
| 72 | 50 | 0006 | `500006` | FP Error | FP | FP error can be too specific — used as a general error to the merchant |
| 73 | 80 | 0001 | `800001` | Internal Issue | ADAPTIS | Unable to tokenize PAN due to internal issue, e.g. database issue |
| 74 | 80 | 0002 | `800002` | Invalid Token | Input | Token not valid in ADAPTIS — not found in database |
| 75 | 80 | 0003 | `800003` | Expired Token | ADAPTIS | Token expired based on PanExpMonth / PanExpYear check |
| 76 | 80 | 0004 | `800004` | New Card Re-bind required | ADAPTIS | Network token status is not ACTIVE |
| 77 | 99 | 9999 | `999999` | Unknown Error | ADAPTIS, FP | Any unknown error from ADAPTIS or FP that is not mapped properly |

---

## 3. Quick reference — code structure

```
  1 0 0 0 0 1
  └─┬─┘ └─┬─┘
    │     └──── Sub-error (4 digits)
    └────────── Header (2 digits) — error family
```

**Families at a glance**

| Prefix | Family | Who to chase |
|---|---|---|
| `10` | Request / auth / format | Your integration |
| `20` | Payer account & funds (non-card) | Customer |
| `21` | Card-specific | Customer / issuer |
| `22` | Merchant account | iPay88 / your acquirer |
| `30` | Risk & fraud | iPay88 risk team |
| `40` | Transaction & amount | Mixed — check source column |
| `50` | Post-payment (capture, refund, chargeback) | iPay88 / FP |
| `80` | Tokenization | Your integration / iPay88 |
| `999999` | Unmapped | iPay88 support |
