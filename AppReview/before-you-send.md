# Before you send the reply to Apple

`reply.md` describes the app as it will be once these changes are live. Don't send it before then.

## 1. Release

- [ ] Check that migrations 031 and 032 have run on production. These changes add no new migration.
- [ ] In Firebase, under Authentication > Settings > User actions, check that account creation and account deletion are both allowed.
- [ ] Deploy the API first, then the website. "Remove and block" needs the new API.
- [ ] If the release date isn't 31 December 2026, update `effectiveDate` in `src/components/privacy/content.ts`.
- [ ] Make a new iOS build, install it from TestFlight, check that the name under the icon is Book Club Paradise, and choose it for the submission in App Store Connect.

## 2. Things only you can confirm

- [ ] **ISBNdb:** read your plan's terms and check they allow covers and descriptions in a public app. Save an invoice or a screenshot of the subscription to attach. If they don't allow it, change answer 6 before sending.
- [ ] **Reports inbox:** the app now promises a response within 2 business days at the contact address in the privacy policy. Make sure someone reads it.
- [ ] **Free:** answer 7 says nobody pays, inside or outside the app. Change it if that stops being true.

## 3. Reviewer account

- [ ] In the released app, create an account just for Apple and open its demo library.
- [ ] Put its email and password into App Store Connect: in the reply, and in the Sign-In Information fields. Don't save the password in this folder.
- [ ] Sign in with it once on another device to check it works.

## 4. Recording

- [ ] Film it on the iPad by following `recording-guide.md`, using a different account, because the recording deletes it.
- [ ] Don't send `draft-recording.mp4`. It shows the web version on a computer, and Apple asks for a physical device.

## 5. Send

- [ ] Fill in every `[BRACKET]` in `reply.md`.
- [ ] Paste it as the reply in App Store Connect, with the recording and the ISBNdb proof attached.
- [ ] Paste the same text into App Review Information > Notes. It fits the 4,000-character limit.

## Also worth fixing

- **Hume Libraries logo in videos:** the app and its PDFs no longer use it, but these files in `public/media` still show it on the sample PDFs:
  - `promo-hero.mp4` and `promo-hero.webm`, about 1:08 to 1:12. This one plays at the top of the About page.
  - `Book Club Paradise promo.mp4`, at the same point. Not used by a page, but it is published with the site.
  - `promo.mp4` and `promo.webm`, around 1:52. Also published but not used by a page.
