# Mobile Member Experience and Installable PWA

## Goal

Make every signed-in member route usable on phones and let members install SubTrack from the mobile browser as an app-like PWA. Preserve the existing SubTrack identity and desktop experience.

## Current context

- The member shell already has a four-item mobile bottom navigation, a separate hamburger drawer, and a floating Add expense control.
- The floating control is not wired to an action and can overlap page content; fixed navigation can cover content at the bottom of the viewport.
- Member pages use shared desktop spacing and some fixed-width or dense layouts that need phone-specific treatment.
- The app has no web app manifest or service worker.

## Design direction

**Pocket Utility** — a thumb-first expense tool that keeps SubTrack's existing dark/light surfaces, typography, and lime accent. The reference is a focused mobile banking app: clear balances, contextual actions, compact navigation, and no decorative redesign.

## Member mobile experience

- Cover all signed-in member routes: home, groups, group detail, add expense, expense detail, settlements, activity, and profile.
- Keep the four primary bottom destinations: Home, Groups, Activity, and Profile.
- Remove the redundant member hamburger navigation on phones. Keep the existing desktop sidebar and retain mobile drawer navigation for admin routes.
- Remove the inert floating Add expense control. Keep actions on the relevant page, where the destination and group context are known.
- Respect device safe areas at the top and bottom. Page content must remain scrollable and must not sit behind fixed navigation.
- Adapt cards, forms, group tabs, settlement/activity rows, and page actions to narrow widths. No horizontal scrolling at 360 CSS pixels or wider.
- Preserve the current desktop layout and account-wide light/dark theme behavior.

## Installable PWA

- Use a Vite PWA plugin to generate the manifest and service worker.
- Include SubTrack's full app name, short name, theme/background colors, and valid launcher icons for Android and iOS.
- Precache versioned application assets only. Authenticated API requests and account data must always use the network and must never be cached.
- Offer a user-triggered **Install SubTrack** action in Profile. Use the browser install prompt when available; on iPhone/iPad, show concise Safari **Add to Home Screen** instructions.
- Reflect the installed state and avoid showing an install action where installation is unsupported.
- The PWA is online-only for live account data. If offline, show an explicit connection-required state; do not display stale account data, accept offline writes, or sync background changes.
- Production installation requires a secure HTTPS origin.

## States and accessibility

- Preserve existing loading, empty, and error states while making each fit mobile viewports.
- Keep install action states clear: installable, iOS instructions, installed, and unsupported.
- Keep native links and buttons, visible keyboard focus, labeled inputs, and error/status announcements.
- Touch controls should target at least 44 by 44 CSS pixels where practical.
- Respect reduced motion and both light and dark themes.

## Acceptance criteria

- Every member route fits at 360, 390, and 768 CSS pixel widths without horizontal overflow or content hidden by fixed navigation.
- The four bottom navigation destinations remain operable and clearly indicate the current route.
- Every visible Add expense control has a working destination; no floating control obscures content.
- The manifest and icons load successfully; Android/Chromium can offer installation and iOS users receive accurate Add to Home Screen guidance.
- Service-worker caching is limited to application assets; API requests remain network-only.
- Offline states explain that live account data needs a connection, without presenting cached private data.
- Existing desktop routes and theme preferences continue to work.

## Verification

- Run the frontend build and lint.
- Add focused Playwright coverage for representative member routes, mobile navigation, safe-area/content spacing, install states, manifest loading, and API network-only behavior.
- At 360, 390, 768, and 1440 CSS pixels, verify layout, no horizontal overflow, and no content obscured by navigation.
- Run axe on affected member screens and perform a keyboard pass through navigation and forms.
- Final iOS and Android home-screen installation must be confirmed on physical devices; browser automation can validate manifest, service-worker, and prompt behavior but cannot complete OS-level installation.

## Out of scope

- A separate native iOS or Android application or app-store submission.
- Offline access to balances, expenses, or other account data; offline writes and background synchronization.
- Changes to backend APIs, authentication, or data models.
- A desktop visual redesign.
