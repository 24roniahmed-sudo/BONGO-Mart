# BONGO Mart: Product Specification

Bangladesh grocery POS app.

## 1. Platform
- Mobile-first PWA prototype first (no computer available), later APK build.

## 2. Currency
- Never show .00 on prices/totals/dues (e.g., 100 টাকা, 15 টাকা, 7 টাকা).

## 3. Onboarding & Settings
- Owner account via email.
- Separate Owner profile (name, DOB) and Shop profile (name, address, phone, editable later).
- Optional shop logo strictly PNG (extension + magic bytes).
- Reference logo: `1000045536.png`.

## 4. Roles
- Manager added by Gmail in Account > Settings > Manager.
- Manager can do: basic billing, baki, baki payment, return only.
- Manager cannot edit: product, discount, payment method or settings.

## 5. Multi-counter

| Counter | Receipt shows | Memo prefix |
|---|---|---|
| Counter 1 | 1 | `BM-C1-` |
| Counter 2 | 2 | `BM-C2-` |

## 6. Billing
- Barcode packaged items.
- Open-weight items (kg/gm/pcs/amount).
- Owner product-level discount showing % and discounted price.

## 7. Payment Button

| Method | Details |
|---|---|
| Cash | |
| Barcode/MFS | bKash, Nagad, Rocket, Upay logos |
| Bank Transfer | BRAC, Agrani, Krishi, Pubali, Sonali, City Bank, Bank Asia logos |
| Credit Card | Visible but disabled |
| Baki | Customer select, today's due + separate bottom total due |

## 8. Hamburger Menu (☰)

### Baki Payment
- Only Cash active; other methods dimmed/disabled.
- Shows previous due, paid, remaining due.

### Return
- Cash refund or due adjustment.

## 9. Receipt
- Bangla layout inspired by the reference receipt.
- PNG logo at top.
- Counter 1/2.
- Centered title "বিবরণ".
- Items/discounts.
- Payment method (e.g., bKash).

## 10. Open Questions (not yet decided)
- **Fractional amounts:** weight or discount math can give values like 12.50. Should these round to whole taka, or show the decimals?
- **Offline use:** must billing work without internet?
- **Shared data:** how should the two counters sync products, baki and memo numbers?
