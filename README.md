# Rose Auto Detailing & Light Auto Care — Kingsport, TN

A dark-charcoal & champagne-gold automotive detailing and light maintenance web application featuring an **interactive whole-car estimate diagram**, **kintsugi gold-crack hover animations**, **real before/after Challenger transformation slider**, **booking system with private owner inbox**, and **Cerberus Blacksite™ v9.4** defense layers.

## Features

- **Kintsugi Gold-Crack Hover UI**: Custom animated SVG gold fractures trace across buttons, cards, and quick-social CTAs on hover and focus.
- **Interactive Whole-Car Estimate Diagram**: Clickable SVG vehicle blueprint (`Interior`, `Exterior / Clay Bar`, `Wax / Sealant`, `Engine Bay`, `Headlights`, `Oil & Light Maintenance`, and `Full Package`) synced with vehicle size, condition selectors, and a live quote tray.
- **Honest Job-Based Pricing**: No rigid flat prices — clear realistic starting prices with disclaimers noting final pricing depends on job scope and condition.
  - **Interior Detailing**: Vacuuming (including under seats & rails), brushing, shampooing, and trash removal.
  - **Exterior Detailing**: Hand wash, wax, clay bar, and paint decontamination.
- **Separate Light Maintenance Box**: Dedicated panel highlighting oil & filter changes (**roughly ~$50**), headlight bulb/assembly changes, fluid changes/top-offs, and other basic accessible auto care.
- **Matched Before/After Slider & 10-Photo Real Work Gallery**: Category filtering (`All Work`, `Interior`, `Deep Detail`, `Exterior`) with keyboard-accessible lightbox preview.
- **Quick Socials & Direct Contact**: Sticky header icons, floating quick-action rail, booking sidebar, and footer links for Instagram (`@mkclangy`), Facebook, call/text `(423) 863-6491`, and email `masonwaynerose@gmail.com`.
- **Booking System + Private Owner Inbox**:
  - Guest and signed-in customer booking requests flow through a CSRF-protected, rate-limited Express API into Firestore Enterprise (`rose-detailing-db`).
  - Owner inbox locked strictly to verified Google Sign-In (`masonwaynerose@gmail.com`) with real-time booking management, status workflow, quoted price/private notes, live catalog pricing editor, and blocked-probe security audit feed.
- **Active Security Shield — Cerberus Blacksite™ v9.4**:
  - Strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
  - Signed HMAC-SHA256 double-submit CSRF cookie (`HttpOnly`, `SameSite=Strict`) + `Origin`/`Referer` verification + JSON-only `Content-Type` enforcement.
  - Raw JSON & raw query-string prototype pollution defense (`__proto__`, `constructor`, `prototype`, `$`-prefixed operators).
  - Strict allowlist field validation blocking mass assignment, price tampering, stored XSS, script/event-handler/template injection, and bot honeypot traps.
  - Path traversal, dotfile, sensitive file exfiltration, and static defacement guards (`TRACE`/`PUT`/`DELETE`/`PATCH`).
  - Per-IP sliding-window rate limiting with `Retry-After` and hashed IP logging.
  - Zero dangerous DOM sinks (`innerHTML`, `outerHTML`, `eval`, `document.write`) in client code.

## Project Structure

```text
rose-auto-detailing/
├── server.js                    # Express API, static server, security pipeline & entrypoint
├── src/
│   ├── security.js              # Cerberus Blacksite headers, CSRF, rate-limit & traversal guards
│   ├── validation.js            # Strict allowlist schema, XSS, honeypot & authoritative estimator
│   ├── catalogSeed.js           # Detailing & light maintenance catalog seed items
│   ├── firestoreStore.js        # Firebase Admin SDK store (named Firestore Enterprise DB)
│   └── client/
│       ├── firebase.js          # Web SDK init & structured FirestoreErrorInfo handler
│       └── main.js              # UI logic, gold-crack SVG, estimator, lightbox & Owner Inbox
├── public/
│   ├── index.html               # Semantic HTML5 markup (zero inline scripts/handlers)
│   ├── styles.css               # Deep-grey & champagne-gold Vanilla CSS design system
│   ├── app.bundle.js            # Minified esbuild client bundle
│   └── assets/                  # Real detailing photos + moody studio hero backdrop
├── tests/
│   └── security.pentest.js      # Automated red-team penetration test suite
├── firestore.rules              # Least-privilege Firestore Security Rules
└── firebase-blueprint.json      # Schema blueprint synced with firestore.rules
```

## Commands

```bash
# Install dependencies
npm install

# Build client bundle
npm run build

# Run red-team penetration test suite
npm run test:security

# Start server (PORT defaults to 8080)
npm start
```

## Security Notice

Review `firestore.rules` before broad production expansion or adding additional team accounts. All admin privileges are currently bound exclusively to `masonwaynerose@gmail.com` with `email_verified == true`.
