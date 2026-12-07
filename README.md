# SIDHESHWAR JEWELLERS — Gold Finance & Girvi Khata

Standalone **Gold & Silver Mortgage Finance (Girvi)** management application extracted from Siddheshwar Jewellers ERP with exact UI/UX, interest engine, customer khata, passbook history, vouchers, Excel exports, and delete controls.

## Features
- **Mortgage Interest Engine (`lib/mortgage-engine.ts`)**: Exact daily pro-rata interest (365/366 leap-year aware) within 1 year, automatic yearly compounding across years, and **Interest-First Waterfall** settlement (100% of accrued interest must be recovered before principal is reduced).
- **Customer Directory & Registration**: Add customers, search by name/mobile/ID, filter tabs (`All Customers`, `Overdue`, `Due in 3 Days`, `Gold`, `Silver`, `Cleared`), and delete customer profiles with cascade cleanup.
- **Loan Issuance & Rate Cards**: Issue Gold/Silver mortgage loans with `2%`, `2.5%`, `3%` / month rate selector cards, promised dates, and item weights.
- **Customer Khata Ledger & Passbook History**: Interactive Khata statement modal (`FinanceKhataModal`), chronological loan & receipt ledger, Print Voucher & Item Details (`तपशील`), WhatsApp reminder links, Excel exports (`.xlsx`), and individual Delete controls for loans and payments.
- **Security & UX**: JWT HTTP-only cookie login, Day/Night mode, Privacy **Hide Numbers Mode** (including Excel exports), and rapid Enter-key form navigation.

## Setup
1. Copy `.env.example` to `.env.local` and set `MONGODB_URI` and `JWT_SECRET`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Seed the initial admin user & app settings:
   ```bash
   npm run seed
   ```
4. Run locally or build for production:
   ```bash
   npm run dev
   # or
   npm run build && npm start
   ```
